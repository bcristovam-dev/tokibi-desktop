//! Câmbio, cripto e notícias dos cartões salvos.
//!
//! Regras de segurança:
//! - nada é consultado sem um cartão salvo que use o dado;
//! - câmbio, cripto e Hacker News usam domínios fixos; os feeds aceitam só endereços `https` públicos;
//! - cada resposta tem tamanho máximo, tempo limite e validação antes de chegar às telas;
//! - um artigo só é aberto no PC se o cartão permitir e o endereço estiver entre os recebidos por ele.

use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde_json::Value;
use tokibi_contracts::gadgets_hub::{
    GadgetsPersistedConfigV1, GadgetsWebArticleV1, GadgetsWebCoinV1, GadgetsWebDataV1, GadgetsWebFeedV1,
    GadgetsWidgetPlacementV1,
};
use tokibi_core::gadgets_hub::sanitize_plain_text;
use tokibi_core::web_feeds::{civil_date, openable_url, parse_feed, public_https_url};

use crate::panel_widgets::{option_lines, saved_cards};
use crate::weather_engine::https_get_public;

const MAX_FEEDS: usize = 12;
const MAX_COINS: usize = 25;
const MAX_BODY: usize = 1024 * 1024;
/// Dias pedidos ao BCE. Fins de semana e feriados não têm cotação.
const RATE_DAYS: i64 = 30;
/// Pontos da tendência de cripto enviados às telas.
const COIN_POINTS: usize = 28;

/// Consultas que os cartões salvos precisam.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(crate) struct WebNeeds {
    rates: bool,
    coins: BTreeMap<String, BTreeSet<String>>,
    stories: bool,
    feeds: Vec<String>,
}

/// Uma consulta e a chave do resultado guardado.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
enum Job {
    Rates,
    Coins { currency: String, ids: String },
    Stories,
    Feed(String),
}

impl Job {
    /// Validade de um resultado bom. Depois de uma falha, a nova tentativa espera cinco minutos.
    fn ttl(&self, ok: bool) -> Duration {
        Duration::from_secs(60 * match (ok, self) {
            (false, _) | (true, Job::Coins { .. }) => 5,
            (true, Job::Rates) => 60,
            (true, Job::Stories) => 15,
            (true, Job::Feed(_)) => 30,
        })
    }
}

/// Resultado de uma consulta.
#[derive(Debug, Clone, PartialEq)]
enum Payload {
    Rates { date: String, table: BTreeMap<String, Vec<f64>> },
    Coins(Vec<GadgetsWebCoinV1>),
    Stories(Vec<GadgetsWebArticleV1>),
    Feed { title: String, items: Vec<GadgetsWebArticleV1> },
}

/// Último resultado de uma consulta.
#[derive(Default)]
struct Entry {
    at: Option<Instant>,
    ok: bool,
    loading: bool,
    data: Option<Payload>,
}

impl Entry {
    fn status(&self) -> &'static str {
        match (&self.data, self.at) {
            (Some(_), _) if self.ok => "ready",
            (_, Some(_)) => "error",
            _ => "loading",
        }
    }
}

static STORE: Mutex<Option<HashMap<Job, Entry>>> = Mutex::new(None);

fn store() -> MutexGuard<'static, Option<HashMap<Job, Entry>>> {
    STORE.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// Endereço de cada linha de feed (`Nome | https://...` ou só o endereço).
fn card_feeds(card: &GadgetsWidgetPlacementV1) -> Vec<String> {
    option_lines(card, "feeds")
        .iter()
        .map(|line| line.rsplit('|').next().unwrap_or("").trim().to_owned())
        .filter(|url| public_https_url(url).is_some())
        .collect()
}

/// Reúne o que os cartões salvos precisam consultar.
pub(crate) fn web_needs(config: &GadgetsPersistedConfigV1) -> WebNeeds {
    let mut needs = WebNeeds::default();
    for card in saved_cards(config) {
        match card.widget_type.as_str() {
            "exchange" => needs.rates = true,
            "hackernews" => needs.stories = true,
            "crypto" => {
                let currency = match card.options.get("currency").map(String::as_str) {
                    Some("usd") => "usd",
                    Some("eur") => "eur",
                    _ => "brl",
                };
                let mut ids = option_lines(&card, "coins");
                if !card.options.contains_key("coins") {
                    ids = ["bitcoin", "ethereum", "solana"].map(str::to_owned).into();
                }
                let set = needs.coins.entry(currency.to_owned()).or_default();
                for id in ids {
                    let id = id.to_ascii_lowercase();
                    let valid = id.len() <= 60 && id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-');
                    if valid && set.len() < MAX_COINS {
                        set.insert(id);
                    }
                }
            }
            "feeds" => {
                for url in card_feeds(&card) {
                    if needs.feeds.len() < MAX_FEEDS && !needs.feeds.contains(&url) {
                        needs.feeds.push(url);
                    }
                }
            }
            _ => {}
        }
    }
    needs.coins.retain(|_, ids| !ids.is_empty());
    needs
}

/// Devolve o que já foi recebido e atualiza em segundo plano o que venceu.
///
/// # Parâmetros
/// - `needs`: consultas dos cartões salvos (entrada).
/// - `on_loaded`: chamado depois que uma rodada de consultas termina (entrada).
pub(crate) fn web_data(needs: &WebNeeds, on_loaded: impl Fn() + Send + 'static) -> GadgetsWebDataV1 {
    let mut jobs = Vec::new();
    if needs.rates {
        jobs.push(Job::Rates);
    }
    for (currency, ids) in &needs.coins {
        let ids = ids.iter().cloned().collect::<Vec<_>>().join(",");
        jobs.push(Job::Coins { currency: currency.clone(), ids });
    }
    if needs.stories {
        jobs.push(Job::Stories);
    }
    jobs.extend(needs.feeds.iter().cloned().map(Job::Feed));

    let mut out = GadgetsWebDataV1::default();
    let mut due = Vec::new();
    {
        let mut guard = store();
        let map = guard.get_or_insert_with(HashMap::new);
        // Um cartão removido também encerra o que ficou guardado dele.
        map.retain(|job, entry| entry.loading || jobs.contains(job));
        for job in &jobs {
            let entry = map.entry(job.clone()).or_default();
            if !entry.loading && entry.at.is_none_or(|at| at.elapsed() >= job.ttl(entry.ok)) {
                entry.loading = true;
                due.push(job.clone());
            }
            collect(job, entry, &mut out);
        }
    }
    if !due.is_empty() {
        let pending = due.clone();
        let started = std::thread::Builder::new().name("tokibi-web-cards".to_owned()).spawn(move || {
            for job in pending {
                finish(&job, fetch(&job));
            }
            on_loaded();
        });
        if started.is_err() {
            for job in &due {
                finish(job, Err("web_thread_failed"));
            }
        }
    }
    out
}

/// Copia o resultado guardado de `job` para os dados das telas.
fn collect(job: &Job, entry: &Entry, out: &mut GadgetsWebDataV1) {
    let status = entry.status().to_owned();
    match (job, &entry.data) {
        (Job::Rates, data) => {
            out.rates_status = status;
            if let Some(Payload::Rates { date, table }) = data {
                out.rates_date.clone_from(date);
                out.rates.clone_from(table);
            }
        }
        (Job::Coins { .. }, data) => {
            // Com mais de uma moeda de preço, uma falha não esconde o que a outra trouxe.
            if out.coins_status.is_empty() || status == "error" {
                out.coins_status = status;
            }
            if let Some(Payload::Coins(coins)) = data {
                out.coins.extend(coins.iter().cloned());
            }
        }
        (Job::Stories, data) => {
            out.stories_status = status;
            if let Some(Payload::Stories(items)) = data {
                out.stories.clone_from(items);
            }
        }
        (Job::Feed(url), data) => {
            let mut feed = GadgetsWebFeedV1 { url: url.clone(), status, ..GadgetsWebFeedV1::default() };
            if let Some(Payload::Feed { title, items }) = data {
                feed.title.clone_from(title);
                feed.items.clone_from(items);
            }
            out.feeds.push(feed);
        }
    }
}

/// Guarda o resultado. Uma falha mantém os dados anteriores.
fn finish(job: &Job, result: Result<Payload, &'static str>) {
    let mut guard = store();
    let Some(entry) = guard.as_mut().and_then(|map| map.get_mut(job)) else {
        return;
    };
    entry.loading = false;
    entry.at = Some(Instant::now());
    entry.ok = result.is_ok();
    if let Ok(data) = result {
        entry.data = Some(data);
    }
}

/// Executa uma consulta. Bloqueia a thread que chama.
fn fetch(job: &Job) -> Result<Payload, &'static str> {
    match job {
        Job::Rates => {
            let now = SystemTime::now().duration_since(UNIX_EPOCH).map_err(|_| "web_clock_invalid")?.as_secs();
            let start = civil_date(i64::try_from(now).unwrap_or(0) - RATE_DAYS * 86_400);
            let raw = https_get_public("api.frankfurter.dev", &format!("/v1/{start}.."), MAX_BODY)?;
            parse_rates(&raw)
        }
        Job::Coins { currency, ids } => {
            let path = format!("/api/v3/coins/markets?vs_currency={currency}&ids={}&sparkline=true", ids.replace(',', "%2C"));
            let raw = https_get_public("api.coingecko.com", &path, MAX_BODY)?;
            parse_coins(&raw, currency)
        }
        Job::Stories => {
            let raw = https_get_public("hn.algolia.com", "/api/v1/search?tags=front_page&hitsPerPage=20", MAX_BODY)?;
            parse_stories(&raw)
        }
        Job::Feed(url) => {
            let (host, path) = public_https_url(url).ok_or("web_feed_url_invalid")?;
            let raw = https_get_public(&host, &path, MAX_BODY)?;
            let (title, items) = parse_feed(&String::from_utf8_lossy(&raw)).ok_or("web_feed_invalid")?;
            Ok(Payload::Feed { title, items })
        }
    }
}

/// Número finito e positivo.
fn positive(value: &Value) -> Option<f64> {
    value.as_f64().filter(|v| v.is_finite() && *v > 0.0 && *v < 1.0e15)
}

/// Lê a série do BCE e alinha as moedas por dia. Um dia sem valor repete o anterior.
fn parse_rates(raw: &[u8]) -> Result<Payload, &'static str> {
    let root: Value = serde_json::from_slice(raw).map_err(|_| "web_json_invalid")?;
    let days = root.get("rates").and_then(Value::as_object).ok_or("web_rates_missing")?;
    let mut dates: Vec<&String> = days.keys().filter(|day| day.len() == 10).collect();
    dates.sort();
    let date = (*dates.last().ok_or("web_rates_empty")?).clone();
    let mut table = BTreeMap::from([("EUR".to_owned(), vec![1.0; dates.len()])]);
    let codes = days[&date].as_object().ok_or("web_rates_empty")?;
    for code in codes.keys().filter(|code| code.len() == 3 && code.bytes().all(|b| b.is_ascii_uppercase())) {
        let values: Vec<Option<f64>> = dates.iter().map(|day| days[*day].get(code).and_then(positive)).collect();
        let Some(mut last) = values.iter().flatten().next().copied() else {
            continue;
        };
        let series = values.into_iter().map(|value| {
            last = value.unwrap_or(last);
            last
        });
        table.insert(code.clone(), series.collect());
    }
    Ok(Payload::Rates { date, table })
}

/// Lê preços, variação e tendência do CoinGecko.
fn parse_coins(raw: &[u8], currency: &str) -> Result<Payload, &'static str> {
    let root: Value = serde_json::from_slice(raw).map_err(|_| "web_json_invalid")?;
    let coins = root
        .as_array()
        .ok_or("web_coins_missing")?
        .iter()
        .take(MAX_COINS)
        .filter_map(|item| {
            let text = |key: &str, max: usize| item.get(key).and_then(Value::as_str).map(|v| sanitize_plain_text(v, max));
            let points: Vec<f64> = item
                .pointer("/sparkline_in_7d/price")
                .and_then(Value::as_array)
                .map(|list| list.iter().filter_map(positive).collect())
                .unwrap_or_default();
            let step = points.len().div_ceil(COIN_POINTS).max(1);
            Some(GadgetsWebCoinV1 {
                id: text("id", 60)?,
                currency: currency.to_owned(),
                symbol: text("symbol", 10)?.to_uppercase(),
                name: text("name", 32)?,
                price: item.get("current_price").and_then(positive)?,
                change_percent: item.get("price_change_percentage_24h").and_then(Value::as_f64).filter(|v| v.is_finite()),
                history: points.into_iter().step_by(step).collect(),
            })
        })
        .collect();
    Ok(Payload::Coins(coins))
}

/// Lê a primeira página do Hacker News.
fn parse_stories(raw: &[u8]) -> Result<Payload, &'static str> {
    let root: Value = serde_json::from_slice(raw).map_err(|_| "web_json_invalid")?;
    let count = |item: &Value, key: &str| item.get(key).and_then(Value::as_u64).and_then(|v| u32::try_from(v).ok());
    let mut stories: Vec<GadgetsWebArticleV1> = root
        .get("hits")
        .and_then(Value::as_array)
        .ok_or("web_stories_missing")?
        .iter()
        .filter_map(|item| {
            let title = sanitize_plain_text(item.get("title")?.as_str()?, 160);
            // Perguntas e textos do próprio site não têm endereço externo.
            let own = item.get("objectID").and_then(Value::as_str).filter(|id| id.bytes().all(|b| b.is_ascii_digit()));
            let url = item.get("url").and_then(Value::as_str).map(openable_url).filter(|url| !url.is_empty());
            Some(GadgetsWebArticleV1 {
                url: url.or_else(|| own.map(|id| format!("https://news.ycombinator.com/item?id={id}"))).unwrap_or_default(),
                epoch: item.get("created_at_i").and_then(Value::as_i64).unwrap_or(0),
                points: count(item, "points"),
                comments: count(item, "num_comments"),
                title,
            })
        })
        .filter(|story| !story.title.is_empty())
        .collect();
    stories.sort_by_key(|story| std::cmp::Reverse(story.points));
    Ok(Payload::Stories(stories))
}

/// Confere se `url` está entre os artigos que o cartão `card` recebeu.
pub(crate) fn article_shown(card: &GadgetsWidgetPlacementV1, url: &str) -> bool {
    let feeds = if card.widget_type == "feeds" { card_feeds(card) } else { Vec::new() };
    let guard = store();
    guard.iter().flatten().any(|(job, entry)| match (job, &entry.data) {
        (Job::Stories, Some(Payload::Stories(items))) if card.widget_type == "hackernews" => items.iter().any(|item| item.url == url),
        (Job::Feed(feed), Some(Payload::Feed { items, .. })) if feeds.contains(feed) => items.iter().any(|item| item.url == url),
        _ => false,
    }) && !url.is_empty()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cambio_alinha_os_dias() {
        let raw = br#"{"base":"EUR","rates":{"2026-12-21":{"BRL":6.0,"USD":1.0},"2026-12-22":{"BRL":6.3},"2026-12-23":{"BRL":6.6,"USD":1.1,"xx":2}}}"#;
        let Ok(Payload::Rates { date, table }) = parse_rates(raw) else { panic!("série válida") };
        assert_eq!(date, "2026-12-23");
        assert_eq!(table["USD"], vec![1.0, 1.0, 1.1]);
        assert_eq!(table["EUR"].len(), 3);
        assert_eq!(table.len(), 3);
        assert!(parse_rates(br#"{"rates":{}}"#).is_err());
    }

    #[test]
    fn cripto_e_noticias_descartam_itens_invalidos() {
        let raw = br#"[{"id":"bitcoin","symbol":"btc","name":"Bitcoin","current_price":500000,"price_change_percentage_24h":-1.5,"sparkline_in_7d":{"price":[1,2,3]}},{"id":"x"}]"#;
        let Ok(Payload::Coins(coins)) = parse_coins(raw, "brl") else { panic!("lista válida") };
        assert_eq!((coins.len(), coins[0].symbol.as_str(), coins[0].history.len()), (1, "BTC", 3));
        let raw = br#"{"hits":[{"title":"Ask HN","objectID":"42","points":5},{"title":"Post","url":"https://a.dev/x","points":90,"num_comments":3},{"title":null}]}"#;
        let Ok(Payload::Stories(stories)) = parse_stories(raw) else { panic!("lista válida") };
        assert_eq!(stories[0].url, "https://a.dev/x");
        assert_eq!(stories[1].url, "https://news.ycombinator.com/item?id=42");
    }

    #[test]
    fn sem_cartao_nada_e_consultado() {
        let mut config = tokibi_core::gadgets_hub::default_gadgets_config();
        config.board_pages.clear();
        config.pages.truncate(1);
        config.pages[0].board_widgets.clear();
        config.pages[0].widgets.truncate(1);
        config.pages[0].widgets[0].widget_type = "clock".into();
        assert_eq!(web_needs(&config), WebNeeds::default());
        let card = &mut config.pages[0].widgets[0];
        card.widget_type = "feeds".into();
        card.options = BTreeMap::from([("feeds".to_owned(), r#"["G1 | https://g1.globo.com/rss","https://192.168.0.1/x","https://g1.globo.com/rss"]"#.to_owned())]);
        assert_eq!(web_needs(&config).feeds, vec!["https://g1.globo.com/rss".to_owned()]);
    }
}
