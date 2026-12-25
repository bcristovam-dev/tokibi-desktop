//! O que cada cartão mostra, conforme a escolha da pessoa: discos, placa de vídeo, bateria, jogos, sessões de IA, repositórios e avisos.
//!
//! Sem escolha salva, o cartão mostra tudo. As regras são as mesmas de `panel-choices.ts`.

use std::collections::BTreeMap;

use tokibi_contracts::gadgets_hub::{
    GadgetsAiSessionItemV1, GadgetsDiskTelemetryV1, GadgetsGithubPrItemV1, GadgetsGithubSummaryV1, GadgetsGpuV1, GadgetsSteamGameItemV1,
    GadgetsSystemTelemetryV1,
    GadgetsWidgetPlacementV1,
};

use crate::device_cards::{lines, option};

/// Medidas do cartão Memória & discos.
#[derive(Debug, PartialEq, Eq)]
pub struct CardMeters<'a> {
    pub ram: bool,
    pub vram: bool,
    pub disks: Vec<&'a GadgetsDiskTelemetryV1>,
}

/// Placa de vídeo do cartão Detalhes da GPU.
#[derive(Debug, PartialEq, Eq)]
pub enum CardGpu<'a> {
    /// Sem escolha: a principal, que o coletor já resume.
    Main,
    One(&'a GadgetsGpuV1),
    /// A escolhida não está neste PC.
    Missing(&'a str),
}

/// Bateria do cartão Bateria de um aparelho.
#[derive(Debug, PartialEq, Eq)]
pub struct CardBattery<'a> {
    pub name: &'a str,
    /// Carga de 0 a 100. `None` sem leitura.
    pub percent: Option<u8>,
    /// `None` quando o aparelho não informa se está carregando.
    pub charging: Option<bool>,
}

/// Pull requests do cartão GitHub, já filtrados.
#[derive(Debug, PartialEq, Eq)]
pub struct CardPulls<'a> {
    /// Pedidos de revisão e o total deles. `None` quando a parte não aparece.
    pub review: Option<(Vec<&'a GadgetsGithubPrItemV1>, u32)>,
    /// Pull requests da pessoa e o total deles. `None` quando a parte não aparece.
    pub mine: Option<(Vec<&'a GadgetsGithubPrItemV1>, u32)>,
}

fn same(a: &str, b: &str) -> bool {
    a.to_lowercase() == b.to_lowercase()
}

/// Itens marcados em uma opção de lista.
fn chosen(card: &GadgetsWidgetPlacementV1, key: &str) -> Vec<String> {
    lines(option(card, key)).into_iter().map(|item| item.trim().to_owned()).filter(|item| !item.is_empty()).collect()
}

/// Memória, memória de vídeo e discos escolhidos em `items`. Um disco desconectado fica de fora até voltar.
#[must_use]
pub fn card_meters<'a>(card: &GadgetsWidgetPlacementV1, system: &'a GadgetsSystemTelemetryV1) -> CardMeters<'a> {
    let items = chosen(card, "items");
    let has = |name: &str| items.is_empty() || items.iter().any(|item| same(item, name));
    CardMeters {
        ram: has("ram"),
        vram: has("vram") && system.gpu_vram_total_mb > 0,
        disks: system.disks.iter().filter(|disk| has(&disk.mount)).collect(),
    }
}

/// Placa de vídeo escolhida em `gpu`, pelo nome.
#[must_use]
pub fn card_gpu<'a>(card: &'a GadgetsWidgetPlacementV1, system: &'a GadgetsSystemTelemetryV1) -> CardGpu<'a> {
    let wanted = option(card, "gpu");
    if wanted.is_empty() {
        return CardGpu::Main;
    }
    system.gpus.iter().find(|gpu| same(&gpu.name, wanted)).map_or(CardGpu::Missing(wanted), CardGpu::One)
}

/// Bateria escolhida em `device`: o celular, sem escolha, `Este PC` ou um aparelho pelo nome.
///
/// # Parâmetros
/// - `phone`: carga enviada pelo celular e se ele está carregando (entrada).
#[must_use]
pub fn card_battery<'a>(card: &'a GadgetsWidgetPlacementV1, phone: Option<(u8, bool)>, system: &'a GadgetsSystemTelemetryV1) -> CardBattery<'a> {
    let wanted = option(card, "device");
    let read = |name, reading: Option<(u8, bool)>| CardBattery { name, percent: reading.map(|(percent, _)| percent.min(100)), charging: reading.map(|(_, on)| on) };
    match wanted {
        "" => read("Celular", phone),
        "Este PC" => read(wanted, system.battery_percent.filter(|_| system.battery_present).map(|percent| (percent, system.battery_charging))),
        _ => {
            let found = system.device_batteries.iter().find(|item| same(&item.name, wanted));
            CardBattery { name: found.map_or(wanted, |item| &item.name), percent: found.map(|item| item.percent.min(100)), charging: None }
        }
    }
}

/// Jogos da Biblioteca da Steam: os favoritos na frente, na ordem escolhida, e o resto do mais recente ao mais antigo.
/// Cada favorito vale pelo nome ou pelo número do jogo.
#[must_use]
pub fn card_games<'a>(card: &GadgetsWidgetPlacementV1, games: &'a [GadgetsSteamGameItemV1]) -> Vec<&'a GadgetsSteamGameItemV1> {
    let wanted = chosen(card, "favorites");
    let rank = |game: &GadgetsSteamGameItemV1| {
        let id = game.app_id.to_string();
        wanted.iter().position(|name| *name == id || same(name, &game.title)).unwrap_or(wanted.len())
    };
    let only = option(card, "onlyFavorites") == "true";
    let mut rows: Vec<_> = games.iter().filter(|game| !only || rank(game) < wanted.len()).collect();
    rows.sort_by_key(|game| rank(game));
    rows.truncate(option(card, "limit").parse::<usize>().unwrap_or(8).clamp(1, 12));
    rows
}

/// Sessões de IA dos programas marcados em `providers`. Com `hideIdle`, as ociosas ficam de fora.
#[must_use]
pub fn card_sessions<'a>(card: &GadgetsWidgetPlacementV1, sessions: &'a [GadgetsAiSessionItemV1]) -> Vec<&'a GadgetsAiSessionItemV1> {
    let providers = chosen(card, "providers");
    let hide_idle = option(card, "hideIdle") == "true";
    sessions
        .iter()
        .filter(|item| providers.is_empty() || providers.iter().any(|name| same(name, &item.provider)))
        .filter(|item| !hide_idle || item.state != "idle")
        .collect()
}

/// Pull requests dos repositórios marcados em `repos`, na parte escolhida em `show` (`review`, `mine` ou as duas).
///
/// Sem repositório marcado, os totais são os do GitHub, que podem passar da lista recebida.
#[must_use]
pub fn card_pulls<'a>(card: &GadgetsWidgetPlacementV1, summary: &'a GadgetsGithubSummaryV1) -> CardPulls<'a> {
    let repos = chosen(card, "repos");
    let show = option(card, "show");
    let part = |name: &str, list: &'a [GadgetsGithubPrItemV1], total: u32| {
        // Um valor desconhecido mostra as duas partes, como sem escolha.
        let visible = show == name || !matches!(show, "review" | "mine");
        visible.then(|| {
            let kept: Vec<_> = list.iter().filter(|pr| repos.is_empty() || repos.iter().any(|repo| same(repo, &pr.repo))).collect();
            let total = if repos.is_empty() { total } else { u32::try_from(kept.len()).unwrap_or(u32::MAX) };
            (kept, total)
        })
    };
    CardPulls {
        review: part("review", &summary.review_requests, summary.review_requested_count),
        mine: part("mine", &summary.my_prs, summary.open_prs_count),
    }
}

/// Diz se um aviso entra no cartão: o nível em `level` (`warn` ou `error`) e o texto em `match`.
#[must_use]
pub fn notice_shown(card: &GadgetsWidgetPlacementV1, title: &str, text: &str, level: &str) -> bool {
    let grave = match option(card, "level") {
        "error" => level == "error",
        "warn" => matches!(level, "warn" | "error"),
        _ => true,
    };
    let wanted = option(card, "match").to_lowercase();
    grave && (wanted.is_empty() || format!("{title} {text}").to_lowercase().contains(&wanted))
}

/// Identificador de uma placa nos contadores do Windows, como `0x00000000_0x0000abcd`.
#[must_use]
pub fn gpu_key(high: i32, low: u32) -> String {
    format!("0x{:08x}_0x{low:08x}", high as u32)
}

/// Soma os contadores do Windows por placa. O nome de cada um traz `luid_<placa>_phys_…`; os demais ficam de fora.
#[must_use]
pub fn sum_by_gpu(items: &[(String, f64)]) -> BTreeMap<String, f64> {
    let mut sums = BTreeMap::new();
    for (name, value) in items {
        let name = name.to_ascii_lowercase();
        let Some(key) = name.split_once("luid_").and_then(|(_, rest)| rest.split_once("_phys")).map(|(key, _)| key.to_owned()) else {
            continue;
        };
        *sums.entry(key).or_insert(0.0) += value.max(0.0);
    }
    sums
}

/// Posição da placa principal: a de maior memória dedicada. Entre iguais, a primeira, que é a do Windows.
#[must_use]
pub fn main_gpu(gpus: &[GadgetsGpuV1]) -> Option<usize> {
    (0..gpus.len()).rev().max_by_key(|index| gpus[*index].vram_total_mb)
}

/// Numera as placas de mesmo nome (`RTX 4070`, `RTX 4070 (2)`), para a escolha distinguir uma da outra.
pub fn number_twins(gpus: &mut [GadgetsGpuV1]) {
    // Só as anteriores contam, então o número segue a ordem do Windows.
    for index in 1..gpus.len() {
        let before = gpus[..index].iter().filter(|gpu| gpu.name == gpus[index].name || gpu.name.starts_with(&format!("{} (", gpus[index].name))).count();
        if before > 0 {
            gpus[index].name = format!("{} ({})", gpus[index].name, before + 1);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn card(options: &[(&str, &str)]) -> GadgetsWidgetPlacementV1 {
        let mut card = crate::gadgets_hub::default_gadgets_config().pages[0].widgets[0].clone();
        card.options = options.iter().map(|(key, value)| ((*key).to_owned(), (*value).to_owned())).collect();
        card
    }

    fn system() -> GadgetsSystemTelemetryV1 {
        let disk = |mount: &str| GadgetsDiskTelemetryV1 { mount: mount.to_owned(), used_percent: 40, ..Default::default() };
        let gpu = |name: &str, total: u64| GadgetsGpuV1 { name: name.to_owned(), vram_total_mb: total, ..Default::default() };
        GadgetsSystemTelemetryV1 {
            disks: vec![disk("C:"), disk("D:"), disk("H:")],
            gpu_vram_total_mb: 8_192,
            gpus: vec![gpu("Intel UHD", 128), gpu("RTX 4070", 12_288)],
            ..Default::default()
        }
    }

    #[test]
    fn meters_show_everything_until_something_is_picked() {
        let system = system();
        let all = card_meters(&card(&[]), &system);
        assert!(all.ram && all.vram && all.disks.len() == 3);
        let some = card_meters(&card(&[("items", r#"["ram","h:","X:"]"#)]), &system);
        assert!(some.ram && !some.vram);
        assert_eq!(some.disks.iter().map(|disk| disk.mount.as_str()).collect::<Vec<_>>(), ["H:"]);
    }

    #[test]
    fn a_missing_gpu_is_told_apart_from_no_choice() {
        let system = system();
        assert_eq!(card_gpu(&card(&[]), &system), CardGpu::Main);
        assert!(matches!(card_gpu(&card(&[("gpu", "intel uhd")]), &system), CardGpu::One(gpu) if gpu.vram_total_mb == 128));
        assert_eq!(card_gpu(&card(&[("gpu", "GTX 1060")]), &system), CardGpu::Missing("GTX 1060"));
        assert_eq!(main_gpu(&system.gpus), Some(1));
        let twins = vec![GadgetsGpuV1::default(), GadgetsGpuV1::default()];
        assert_eq!([main_gpu(&twins), main_gpu(&[])], [Some(0), None]);
    }

    #[test]
    fn equal_gpus_get_a_number() {
        let named = |name: &str| GadgetsGpuV1 { name: name.to_owned(), ..Default::default() };
        let mut gpus = [named("RTX 4070"), named("Intel UHD"), named("RTX 4070"), named("RTX 4070")];
        number_twins(&mut gpus);
        assert_eq!(gpus.map(|gpu| gpu.name), ["RTX 4070", "Intel UHD", "RTX 4070 (2)", "RTX 4070 (3)"]);
    }

    #[test]
    fn sessions_follow_the_program_and_the_state() {
        let session = |provider: &str, state: &str| GadgetsAiSessionItemV1 { provider: provider.to_owned(), state: state.to_owned(), ..Default::default() };
        let all = [session("claude", "working"), session("codex", "idle"), session("claude", "idle"), session("codex", "waiting")];
        assert_eq!(card_sessions(&card(&[]), &all).len(), 4);
        assert_eq!(card_sessions(&card(&[("providers", r#"["claude"]"#)]), &all).len(), 2);
        assert_eq!(card_sessions(&card(&[("hideIdle", "true")]), &all).len(), 2);
        assert_eq!(card_sessions(&card(&[("providers", r#"["codex"]"#), ("hideIdle", "true")]), &all), [&all[3]]);
    }

    #[test]
    fn pulls_count_only_the_chosen_repositories() {
        let pr = |repo: &str, number: u32| GadgetsGithubPrItemV1 { repo: repo.to_owned(), number, ..Default::default() };
        let summary = GadgetsGithubSummaryV1 {
            review_requested_count: 31, open_prs_count: 2, review_requests: vec![pr("Tokibi", 1), pr("blog", 2)], my_prs: vec![pr("blog", 3), pr("blog", 4)],
            ..Default::default()
        };
        let all = card_pulls(&card(&[]), &summary);
        assert_eq!((all.review.unwrap().1, all.mine.unwrap().1), (31, 2));
        let one = card_pulls(&card(&[("repos", r#"["tokibi"]"#)]), &summary);
        assert_eq!((one.review.unwrap().1, one.mine.unwrap().1), (1, 0));
        let mine = card_pulls(&card(&[("show", "mine")]), &summary);
        assert!(mine.review.is_none() && mine.mine.unwrap().0.len() == 2);
    }

    #[test]
    fn notices_follow_level_and_text() {
        let shown = |options: &[(&str, &str)], level: &str| notice_shown(&card(options), "Backup", "Falhou às 3h", level);
        assert!(shown(&[], "info") && shown(&[("level", "warn")], "error") && shown(&[("match", "BACKUP")], "ok"));
        assert!(!shown(&[("level", "warn")], "ok") && !shown(&[("level", "error")], "warn") && !shown(&[("match", "deploy")], "error"));
    }

    #[test]
    fn battery_follows_the_chosen_device() {
        let mouse = tokibi_contracts::gadgets_hub::GadgetsDeviceBatteryV1 { name: "Mouse".to_owned(), percent: 140 };
        let mut system = GadgetsSystemTelemetryV1 { device_batteries: vec![mouse], battery_percent: Some(70), battery_charging: true, ..Default::default() };
        let read = |device: &str, system: &GadgetsSystemTelemetryV1| {
            let card = card(&[("device", device)]);
            let battery = card_battery(&card, Some((25, false)), system);
            (battery.name.to_owned(), battery.percent, battery.charging)
        };
        assert_eq!(read("", &system), ("Celular".to_owned(), Some(25), Some(false)));
        assert_eq!(read("mouse", &system), ("Mouse".to_owned(), Some(100), None));
        assert_eq!(read("Fone", &system), ("Fone".to_owned(), None, None));
        // Um PC de mesa informa uma carga sem ter bateria.
        assert_eq!(read("Este PC", &system).1, None);
        system.battery_present = true;
        assert_eq!(read("Este PC", &system), ("Este PC".to_owned(), Some(70), Some(true)));
    }

    #[test]
    fn games_put_the_favorites_first() {
        let game = |app_id: u32, title: &str| GadgetsSteamGameItemV1 { app_id, title: title.to_owned(), ..Default::default() };
        let all = [game(1, "Hades"), game(2, "Celeste"), game(3, "Tunic")];
        let titles = |options: &[(&str, &str)]| card_games(&card(options), &all).iter().map(|game| game.title.clone()).collect::<Vec<_>>();
        assert_eq!(titles(&[]), ["Hades", "Celeste", "Tunic"]);
        assert_eq!(titles(&[("favorites", r#"["3","celeste"]"#)]), ["Tunic", "Celeste", "Hades"]);
        assert_eq!(titles(&[("favorites", r#"["3"]"#), ("onlyFavorites", "true")]), ["Tunic"]);
        assert_eq!(titles(&[("limit", "2")]).len(), 2);
    }

    #[test]
    fn counters_are_summed_per_gpu() {
        assert_eq!(gpu_key(0, 0xABCD), "0x00000000_0x0000abcd");
        let item = |name: &str, value: f64| (name.to_owned(), value);
        let sums = sum_by_gpu(&[
            item("pid_4_luid_0x00000000_0x0000ABCD_phys_0_eng_0_engtype_3D", 12.5),
            item("pid_9_luid_0x00000000_0x0000abcd_phys_0_eng_0_engtype_3D", 7.5),
            item("luid_0x00000000_0x00000001_phys_0", -3.0),
            item("_Total", 90.0),
        ]);
        assert_eq!(sums.get(&gpu_key(0, 0xABCD)), Some(&20.0));
        assert_eq!((sums.len(), sums.get(&gpu_key(0, 1))), (2, Some(&0.0)));
    }
}
