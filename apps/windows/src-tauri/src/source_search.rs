//! Busca, a pedido da pessoa, das estações do cartão Rádio e dos sites do cartão Feeds de notícias.
//!
//! Regras de segurança:
//! - só roda com um clique em Procurar, na janela principal, e uma busca por vez;
//! - a rádio usa só os servidores do Radio Browser, um catálogo público e sem cadastro;
//! - o site precisa ser um endereço `https` público, com as mesmas regras do cartão;
//! - a resposta tem tamanho e tempo máximos, e cada endereço é conferido antes de chegar à tela;
//! - nada é gravado aqui: a pessoa escolhe na lista e salva o cartão.

use std::sync::atomic::{AtomicBool, Ordering};

use serde::Serialize;
use serde_json::Value;
use tauri::{WebviewWindow, Wry};
use tokibi_core::gadgets_hub::sanitize_plain_text;
use tokibi_core::music_cards::radio_station;
use tokibi_core::web_feeds::{page_feeds, parse_feed, public_https_url};

use crate::browser_login::encode;
use crate::weather_engine::https_get_public;

/// Servidores do Radio Browser: o endereço que distribui entre todos e um deles, para quando o primeiro falha.
const RADIO_HOSTS: [&str; 2] = ["all.api.radio-browser.info", "de1.api.radio-browser.info"];
const MAX_RADIOS: usize = 20;
/// A página inicial de um portal passa de 1 MB.
const MAX_PAGE: usize = 4 * 1024 * 1024;
/// Endereços em que os sites costumam publicar o feed, para quando a página não o anuncia.
const USUAL_FEEDS: [&str; 5] = ["/feed/", "/rss", "/rss.xml", "/feed.xml", "/atom.xml"];

static BUSY: AtomicBool = AtomicBool::new(false);

/// Estação ou site encontrado.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub(crate) struct FoundSource {
    name: String,
    url: String,
    /// Formato do som, como `MP3 · 128 kbps`. Vazio nos sites.
    detail: String,
    /// País da estação em duas letras, ou vazio.
    country: String,
}

/// Recusa pedidos de outra janela que não a principal.
fn require_main(window: &WebviewWindow<Wry>) -> Result<(), String> {
    if window.label() == "main" { Ok(()) } else { Err("source_window_forbidden".to_owned()) }
}

/// Executa uma busca fora da linha da interface, sem deixar duas ao mesmo tempo.
async fn search(work: impl FnOnce() -> Result<Vec<FoundSource>, &'static str> + Send + 'static) -> Result<Vec<FoundSource>, String> {
    if BUSY.swap(true, Ordering::AcqRel) {
        return Err("source_busy".to_owned());
    }
    let found = tauri::async_runtime::spawn_blocking(work).await;
    BUSY.store(false, Ordering::Release);
    found.map_err(|_| "source_failed".to_owned())?.map_err(str::to_owned)
}

/// Procura rádios pelo nome.
///
/// # Parâmetros
/// - `window`: precisa ser a janela principal (entrada).
/// - `term`: parte do nome. Vazio traz as mais ouvidas no Brasil (entrada).
#[tauri::command]
pub(crate) async fn search_gadgets_radio(window: WebviewWindow<Wry>, term: String) -> Result<Vec<FoundSource>, String> {
    require_main(&window)?;
    search(move || find_radios(&term)).await
}

/// Procura os feeds de um site.
///
/// # Parâmetros
/// - `window`: precisa ser a janela principal (entrada).
/// - `site`: nome do site, como `tecnoblog.net`, ou o endereço de uma página ou de um feed (entrada).
#[tauri::command]
pub(crate) async fn find_gadgets_feeds(window: WebviewWindow<Wry>, site: String) -> Result<Vec<FoundSource>, String> {
    require_main(&window)?;
    search(move || find_feeds(&site)).await
}

/// Consulta o catálogo de rádios, da mais ouvida à menos ouvida.
fn find_radios(term: &str) -> Result<Vec<FoundSource>, &'static str> {
    let term = sanitize_plain_text(term, 60).replace('\n', " ");
    let filter = if term.is_empty() { "countrycode=BR".to_owned() } else { format!("name={}", encode(&term)) };
    let path = format!("/json/stations/search?{filter}&limit=60&hidebroken=true&order=clickcount&reverse=true");
    let raw = RADIO_HOSTS.iter().find_map(|host| https_get_public(host, &path, MAX_PAGE).ok()).ok_or("source_radio_failed")?;
    parse_radios(&raw)
}

/// Lê as estações que o reprodutor do Windows toca.
fn parse_radios(raw: &[u8]) -> Result<Vec<FoundSource>, &'static str> {
    let root: Value = serde_json::from_slice(raw).map_err(|_| "source_radio_failed")?;
    let mut found: Vec<FoundSource> = Vec::new();
    for item in root.as_array().ok_or("source_radio_failed")? {
        let text = |key: &str| item.get(key).and_then(Value::as_str).unwrap_or("").trim();
        let codec = text("codec").to_ascii_uppercase();
        // O Windows não toca OGG sem uma extensão da loja.
        if codec.contains("OGG") || codec.contains("OPUS") {
            continue;
        }
        let name = sanitize_plain_text(&text("name").replace(['|', '\n'], " "), 48);
        // O endereço já resolvido evita listas `.m3u` e `.pls`, que o reprodutor não abre.
        let url = if text("url_resolved").is_empty() { text("url") } else { text("url_resolved") };
        let Some((name, url)) = radio_station(&format!("{name}|{url}")) else {
            continue;
        };
        if found.iter().any(|known| known.url == url) {
            continue;
        }
        let rate = item.get("bitrate").and_then(Value::as_u64).filter(|rate| (1..=2_000).contains(rate)).map(|rate| format!("{rate} kbps"));
        let codec = Some(codec).filter(|codec| !codec.is_empty() && codec != "UNKNOWN" && codec.len() <= 10);
        let country = text("countrycode").to_ascii_uppercase();
        found.push(FoundSource {
            name,
            url,
            detail: codec.into_iter().chain(rate).collect::<Vec<_>>().join(" · "),
            country: if country.len() == 2 && country.bytes().all(|b| b.is_ascii_uppercase()) { country } else { String::new() },
        });
        if found.len() >= MAX_RADIOS {
            break;
        }
    }
    Ok(found)
}

/// Endereço `https` do que a pessoa digitou.
fn site_address(typed: &str) -> Option<(String, String)> {
    let typed = typed.trim();
    let bare = typed.get(..7).filter(|start| start.eq_ignore_ascii_case("http://")).map_or(typed, |_| &typed[7..]);
    public_https_url(&if bare.contains("://") { bare.to_owned() } else { format!("https://{bare}") })
}

/// Site encontrado, com um nome limpo.
fn feed_source(title: &str, host: &str, url: String) -> FoundSource {
    let mut name = title.replace('|', " ");
    // Muitos sites chamam o próprio feed de "Nome » Feed".
    for tail in [" » Feed", " - Feed", " Feed", " - RSS", " RSS"] {
        name = name.strip_suffix(tail).unwrap_or(&name).to_owned();
    }
    let name = sanitize_plain_text(&name, 48);
    FoundSource { name: if name.is_empty() { host.trim_start_matches("www.").to_owned() } else { name }, url, detail: String::new(), country: String::new() }
}

/// Lê a página do site e devolve os feeds dela.
fn find_feeds(site: &str) -> Result<Vec<FoundSource>, &'static str> {
    let (mut host, path) = site_address(site).ok_or("source_site_invalid")?;
    let mut page = https_get_public(&host, &path, MAX_PAGE);
    // Alguns sites só atendem com o `www` na frente.
    if page.as_ref().is_err_and(|problem| *problem != "weather_http_status_rejected") && !host.starts_with("www.") {
        host = format!("www.{host}");
        page = https_get_public(&host, &path, MAX_PAGE);
    }
    match page {
        Ok(raw) => {
            let text = String::from_utf8_lossy(&raw);
            if let Some((title, _)) = parse_feed(&text) {
                return Ok(vec![feed_source(&title, &host, format!("https://{host}{path}"))]);
            }
            let found = page_feeds(&text, &host, &path);
            if !found.is_empty() {
                return Ok(found.into_iter().map(|(title, url)| feed_source(&title, &host, url)).collect());
            }
        }
        // O site respondeu, mas recusou a página. O feed ainda pode estar aberto.
        Err("weather_http_status_rejected") => {}
        Err(_) => return Err("source_site_failed"),
    }
    let usual = USUAL_FEEDS.iter().find_map(|path| {
        let raw = https_get_public(&host, path, MAX_PAGE).ok()?;
        let (title, items) = parse_feed(&String::from_utf8_lossy(&raw))?;
        (!items.is_empty()).then(|| feed_source(&title, &host, format!("https://{host}{path}")))
    });
    Ok(usual.into_iter().collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn le_as_radios_e_descarta_o_que_nao_toca() {
        let raw = r#"[{"name":" Antena | 1 ","url":"http://a.fm/x.pls","url_resolved":"https://a.fm/x.mp3","codec":"MP3","bitrate":128,"countrycode":"br"},
          {"name":"Repetida","url_resolved":"https://a.fm/x.mp3"},{"name":"Ogg","url_resolved":"https://b.fm/x.ogg","codec":"OGG"},
          {"name":"","url_resolved":"https://c.fm/"},{"name":"Local","url_resolved":"ftp://d.fm/"},{"name":"Sem dados","url":"http://e.fm/live","codec":"UNKNOWN","bitrate":0}]"#;
        let found = parse_radios(raw.as_bytes()).expect("lista válida");
        assert_eq!(found.len(), 2);
        assert_eq!((found[0].name.as_str(), found[0].detail.as_str(), found[0].country.as_str()), ("Antena   1", "MP3 · 128 kbps", "BR"));
        assert_eq!((found[1].url.as_str(), found[1].detail.as_str()), ("http://e.fm/live", ""));
        assert!(parse_radios(b"{}").is_err());
    }

    #[test]
    fn entende_o_site_digitado() {
        assert_eq!(site_address(" tecnoblog.net "), Some(("tecnoblog.net".to_owned(), "/".to_owned())));
        assert_eq!(site_address("http://a.dev/blog"), Some(("a.dev".to_owned(), "/blog".to_owned())));
        assert!(site_address("192.168.0.1").is_none() && site_address("ftp://a.dev").is_none() && site_address("só texto").is_none());
        assert_eq!(feed_source("Blog » Feed", "www.a.dev", String::new()).name, "Blog");
        assert_eq!(feed_source("", "www.a.dev", String::new()).name, "a.dev");
    }
}
