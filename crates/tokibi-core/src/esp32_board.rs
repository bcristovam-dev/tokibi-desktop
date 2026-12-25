//! Conteúdo dos cartões da placa `ESP32-S3`: o que cada bloco do layout mostra, e a capa do álbum.
//!
//! O visual segue o Mapa de widgets do app; quem desenha é `firmware/.../deck_board.cpp`.

use std::fmt::Write as _;

use tokibi_contracts::gadgets_hub::{
    GadgetsCompanionModeV1, GadgetsLiveSignalsV1, GadgetsPageV1, GadgetsPersistedConfigV1,
    GadgetsShortcutActionV1, GadgetsShortcutV1, GadgetsSystemTelemetryV1, GadgetsWidgetPlacementV1,
};

use crate::card_choices::{card_games, card_gpu, card_meters, card_sessions, CardGpu};
use crate::card_images::image_for;
use crate::weather::temperature_in_unit;
use crate::esp32_rgb565::{
    ESP32_SCREEN_HEIGHT, ESP32_SCREEN_WIDTH, ESP32_WIRE_MAGIC, crc32_ieee, esp32_page_widgets,
    push_json_string,
};

/// Tipo do pacote `TKB1` que leva a capa do álbum.
pub const ESP32_PKT_ART: u8 = 0x08;
/// Lado, em pixels, da capa quadrada enviada à placa.
pub const ESP32_COVER_EDGE: usize = 112;
/// Linhas de lista (discos, sessões, horas da previsão...) por cartão.
pub(crate) const MAX_ROWS: usize = 5;
/// Amostras do gráfico de barras por cartão.
const MAX_SAMPLES: usize = 24;
/// Teclas de atalho por cartão.
const MAX_KEYS: usize = 8;

/// Uma linha de lista do cartão: rótulo, número e texto curto.
#[derive(Default)]
pub(crate) struct Row {
    pub(crate) label: String,
    pub(crate) value: i32,
    pub(crate) text: String,
    /// Nas linhas de controle: bit 0 = o ícone silencia, bit 1 = está silenciada, bit 2 = sem toque.
    /// No calendário: bit 0 = a semana começa na segunda.
    pub(crate) flags: u8,
}

/// Horas jogadas com uma casa decimal, como `12,5 h`.
fn hours_text(minutes: u32) -> String {
    format!("{:.1} h", f64::from(minutes) / 60.0).replace('.', ",")
}

/// Linha de um jogo com as horas jogadas, quando a Steam informou.
fn game_row(title: &str, minutes: u32) -> Row {
    Row { label: clamp_text(title, 30), text: if minutes > 0 { hours_text(minutes) } else { String::new() }, ..Row::default() }
}

/// Jogo aberto na Steam ou, sem um, o que a opção `idleBehavior` pede.
fn steam_playing_card(card: &mut BoardCard, w: &GadgetsWidgetPlacementV1, signals: &GadgetsLiveSignalsV1) {
    let steam = &signals.steam_runtime;
    let shows = |name: &str| w.options.get(name).is_none_or(|value| value != "false");
    // Nos blocos baixos e estreitos só cabe a primeira parte da frase.
    let roomy = w.w > 2 || (w.w > 1 && w.h > 1);
    let total = |minutes: u32| (roomy && minutes > 0 && shows("showPlaytime")).then(|| format!("{} no total", hours_text(minutes)));
    card.icon = "game".to_owned();
    card.label = "STEAM".to_owned();
    if let Some(game) = &steam.active_game {
        let minutes = game.session_sec / 60;
        let session = if minutes < 60 { format!("{minutes} min") } else { format!("{}h {:02}m", minutes / 60, minutes % 60) };
        let session = shows("showSessionTimer").then(|| format!("Jogando há {session}"));
        let parts: Vec<String> = session.into_iter().chain(total(game.playtime_minutes)).collect();
        card.value = game.title.clone();
        card.sub = if parts.is_empty() { "Jogando agora".to_owned() } else { parts.join(" · ") };
        card.live = true;
        return;
    }
    let idle = w.options.get("idleBehavior").map_or("", |value| value.trim());
    match steam.recent_games.first() {
        _ if idle == "waiting" => {
            card.value = "Nenhum jogo aberto".to_owned();
            card.sub = if w.w == 1 { "Aguardando" } else { "Aguardando a próxima partida" }.to_owned();
        }
        Some(_) if idle == "launcher" && w.h > 1 => {
            card.kind = "list";
            card.value = "Últimos jogos".to_owned();
            card.rows = steam.recent_games.iter().take(3).map(|game| game_row(&game.title, if shows("showPlaytime") { game.playtime_minutes } else { 0 })).collect();
        }
        Some(last) => {
            card.value = last.title.clone();
            card.sub = std::iter::once("Último jogado".to_owned()).chain(total(last.playtime_minutes)).collect::<Vec<_>>().join(" · ");
        }
        None => card.value = "Sem jogo ativo".to_owned(),
    }
}

/// Cartão pronto para a placa.
#[derive(Default)]
pub(crate) struct BoardCard {
    /// Família de desenho (`time`, `weather`, `media`, `chart`...).
    pub(crate) kind: &'static str,
    /// Ícone animado dentro da família.
    pub(crate) icon: String,
    /// Linha pequena de contexto no alto.
    pub(crate) label: String,
    /// Dado principal.
    pub(crate) value: String,
    /// Segunda linha.
    pub(crate) sub: String,
    /// Terceira linha.
    pub(crate) extra: String,
    /// Porcentagem de barra, de 0 a 100.
    pub(crate) percent: Option<u8>,
    /// Indica se algo está acontecendo (tocando, contando...).
    pub(crate) live: bool,
    /// Som do PC silenciado (cartões de música e volume).
    pub(crate) muted: bool,
    /// Cor de destaque `#RRGGBB` quando o cartão não usa a cor padrão da família.
    pub(crate) accent: String,
    pub(crate) rows: Vec<Row>,
    pub(crate) samples: Vec<u8>,
    /// Identificador da capa (`0` = sem capa).
    pub(crate) art: u32,
    /// Posição e duração da mídia em segundos.
    pub(crate) pos: u32,
    pub(crate) dur: u32,
}

/// Identificador estável da capa, para a placa só mostrar a imagem da música atual.
///
/// # Parâmetros
/// - `data_url`: capa em `data:image/...;base64,` (entrada).
#[must_use]
pub fn esp32_art_id(data_url: &str) -> u32 {
    crc32_ieee(data_url.as_bytes()).max(1)
}

/// Página que vai para a placa: a pedida, ou a primeira. Sem nenhuma, uma página vazia
/// para a placa avisar que ainda falta criar.
///
/// # Parâmetros
/// - `config`: configuração com as páginas da placa (entrada).
/// - `wanted`: identificador pedido; desconhecido cai na primeira página (entrada).
#[must_use]
pub fn esp32_board_page(config: &GadgetsPersistedConfigV1, wanted: &str) -> GadgetsPageV1 {
    let found = config
        .board_pages
        .iter()
        .find(|p| p.id == wanted)
        .or_else(|| config.board_pages.first());
    GadgetsPageV1 {
        id: found.map_or_else(|| "placa-vazia".to_owned(), |p| p.id.clone()),
        name: found.map_or_else(|| "Placa".to_owned(), |p| p.name.clone()),
        icon: found.map_or_else(String::new, |p| p.icon.clone()),
        shown: true,
        idle_return: "never".to_owned(),
        companion_mode: GadgetsCompanionModeV1::Anchored,
        widgets: Vec::new(),
        board_widgets: found.map(|p| p.board_widgets.clone()).unwrap_or_default(),
    }
}

/// Identificador da página vizinha na placa, dando a volta nas pontas (arrastar da última leva à primeira).
///
/// # Parâmetros
/// - `config`: configuração com as páginas da placa (entrada).
/// - `current`: página que a placa mostra agora; desconhecida conta como a primeira (entrada).
/// - `step`: `1` para a seguinte, `-1` para a anterior (entrada).
///
/// # Retorno
/// `None` quando há menos de duas páginas, já que não há para onde ir.
#[must_use]
pub fn esp32_neighbor_page(config: &GadgetsPersistedConfigV1, current: &str, step: i32) -> Option<String> {
    let pages = &config.board_pages;
    if pages.len() < 2 {
        return None;
    }
    let at = pages.iter().position(|p| p.id == current).unwrap_or(0);
    let count = i32::try_from(pages.len()).ok()?;
    let next = (i32::try_from(at).ok()? + step).rem_euclid(count);
    pages.get(usize::try_from(next).ok()?).map(|p| p.id.clone())
}

/// Texto do nome da página que a fonte da placa sabe desenhar.
///
/// Tira o emoji do começo (a placa desenha um ícone próprio no lugar) e descarta o que a fonte não tem,
/// em vez de deixar o firmware trocar cada símbolo por "?".
///
/// # Parâmetros
/// - `name`: nome da página como o usuário digitou (entrada).
#[must_use]
pub fn esp32_page_title(name: &str) -> String {
    let (_, rest) = crate::gadgets_hub::split_leading_emoji(name);
    // Mantém ASCII e o bloco Latin-1 (acentos do português); o resto não existe na fonte da placa.
    let kept: String = rest
        .chars()
        .filter(|ch| (' '..='~').contains(ch) || ('\u{A0}'..='\u{FF}').contains(ch))
        .collect();
    let squeezed = kept.split_whitespace().collect::<Vec<_>>().join(" ");
    if squeezed.is_empty() {
        "Página".to_owned()
    } else {
        squeezed
    }
}

/// Nome curto do ícone que a placa desenha para o emoji da página; vazio quando não há desenho parecido.
///
/// # Parâmetros
/// - `icon`: emoji escolhido para a página (entrada).
/// - `name`: nome da página, usado quando o emoji ainda está colado no começo dele (entrada).
#[must_use]
pub fn esp32_page_icon_code(icon: &str, name: &str) -> &'static str {
    let emoji = if icon.trim().is_empty() {
        crate::gadgets_hub::split_leading_emoji(name).0
    } else {
        icon.trim().to_owned()
    };
    let base = emoji.chars().next().map_or(0, |c| c as u32);
    match base {
        0x1F3E0 | 0x1F3E1 => "home",
        0x2B50 | 0x1F31F => "star",
        0x1F4C4 | 0x1F4DA | 0x1F4BC | 0x1F4D6 | 0x1F4C1 | 0x1F5C2 => "library",
        0x1F552 | 0x1F550..=0x1F567 | 0x1F4C5 | 0x1F345 | 0x23F1 | 0x23F0 | 0x231A => "clock",
        0x1F324 | 0x26C5 | 0x2600 | 0x1F326 | 0x1F31E => "clear_day",
        0x1F319 | 0x1F31B | 0x1F31C => "clear_night",
        0x1F327 | 0x2614 => "rain",
        0x1F329 | 0x26A1 => "storm",
        0x1F3B5 | 0x1F3B6 | 0x1F3A7 | 0x1F3BC => "note",
        0x1F3AC | 0x1F4CA | 0x1F4C8 | 0x1F39B | 0x1F39A => "library",
        0x1F3AE | 0x1F579 => "game",
        0x1F399 | 0x1F50A | 0x1F508 | 0x1F4E2 => "volume",
        0x1F4BB | 0x1F5A5 | 0x2328 | 0x2699 | 0x1F527 | 0x1F6E0 => "chip",
        0x1F310 | 0x1F4E1 | 0x1F4F6 => "globe",
        0x1F916 | 0x2733 | 0x1F43E | 0x1F47E => "bot",
        0x1F3AF | 0x1F9E0 | 0x1F9D8 => "focus",
        0x1F514 | 0x1F4E3 => "bell",
        0x1F50B | 0x1F50C => "battery",
        _ => "",
    }
}

/// Imagem que ocupa o único espaço de capa da placa.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BoardArt<'a> {
    /// Capa da faixa, em data URL.
    Track(&'a str),
    /// Código da imagem de um cartão Imagem ou Porta-retrato.
    Picture(&'a str),
}

/// Escolhe a imagem da página: a capa da faixa vem antes da primeira imagem de cartão.
#[must_use]
pub fn esp32_page_art<'a>(page: &GadgetsPageV1, signals: &'a GadgetsLiveSignalsV1) -> Option<BoardArt<'a>> {
    let track = signals.music_artwork_data_url.as_deref();
    if let Some(url) = track.filter(|_| page.board_widgets.iter().any(|w| w.widget_type == "media")) {
        return Some(BoardArt::Track(url));
    }
    page.board_widgets
        .iter()
        .filter_map(|w| image_for(w, &signals.images))
        .find(|image| !image.id.is_empty())
        .map(|image| BoardArt::Picture(&image.id))
}

pub(crate) fn clamp_text(text: &str, max: usize) -> String {
    text.chars().take(max).collect()
}

pub(crate) fn percent_of(used: u64, total: u64) -> u8 {
    if total == 0 {
        return 0;
    }
    u8::try_from((used.saturating_mul(100) / total).min(100)).unwrap_or(100)
}

fn gigabytes(mb: u64) -> String {
    format!("{},{}", mb / 1024, (mb % 1024) * 10 / 1024)
}

/// Dia da semana (0 = domingo) de uma data do calendário gregoriano.
pub(crate) fn weekday(year: i32, month: u32, day: u32) -> u32 {
    const SHIFT: [i32; 12] = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4];
    let y = if month < 3 { year - 1 } else { year };
    let v = y + y / 4 - y / 100 + y / 400 + SHIFT[(month.clamp(1, 12) - 1) as usize] + day as i32;
    v.rem_euclid(7) as u32
}

pub(crate) fn days_in_month(year: i32, month: u32) -> u32 {
    match month {
        4 | 6 | 9 | 11 => 30,
        2 if year % 4 == 0 && (year % 100 != 0 || year % 400 == 0) => 29,
        2 => 28,
        _ => 31,
    }
}

/// Lê `"AAAA-MM-DD"`.
pub(crate) fn parse_date(date: &str) -> Option<(i32, u32, u32)> {
    let mut parts = date.split('-');
    let year = parts.next()?.parse().ok()?;
    let month: u32 = parts.next()?.parse().ok()?;
    let day: u32 = parts.next()?.parse().ok()?;
    ((1..=12).contains(&month) && (1..=31).contains(&day)).then_some((year, month, day))
}

pub(crate) const MONTHS: [&str; 12] = [
    "janeiro",
    "fevereiro",
    "março",
    "abril",
    "maio",
    "junho",
    "julho",
    "agosto",
    "setembro",
    "outubro",
    "novembro",
    "dezembro",
];
pub(crate) const WEEKDAYS: [&str; 7] = [
    "Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado",
];

/// Traduz `name`, já em minúsculas, para uma métrica conhecida da placa.
fn metric_by_option(name: &str) -> Option<&'static str> {
    Some(match name {
        "cpu" => "cpu",
        "gpu" => "gpu",
        "ram" | "mem" | "memory" => "ram",
        "net" | "rede" | "down" | "up" => "net",
        "battery" | "bateria" => "battery",
        // Opção de um modelo antigo, sem leitura no coletor.
        "gputemp" => "gputemp",
        _ => return None,
    })
}

/// Métrica exibida por um bloco. A opção salva prevalece; o texto atende blocos antigos.
///
/// # Parâmetros
/// - `w`: bloco do layout, com `metric` ou, no Gráfico, a lista `metrics` (entrada).
/// - `fallback`: métrica usada quando nem a opção nem o texto informam uma leitura (entrada).
pub(crate) fn board_metric(w: &GadgetsWidgetPlacementV1, fallback: &'static str) -> &'static str {
    let option = if w.widget_type == "chart" {
        w.options.get("metrics").or_else(|| w.options.get("metric"))
    } else {
        w.options.get("metric")
    };
    let chosen = option.and_then(|raw| {
        raw.to_ascii_lowercase()
            .split(|c: char| !c.is_ascii_alphanumeric())
            .find_map(metric_by_option)
    });
    if let Some(metric) = chosen {
        return metric;
    }
    let text = format!("{} {} {}", w.title, w.sub, w.id).to_lowercase();
    let words: Vec<&str> = text.split(|c: char| !c.is_alphabetic()).collect();
    let groups: [(&'static str, &[&str]); 6] = [
        ("gputemp", &["gputemp"]),
        ("gpu", &["gpu", "vídeo", "video"]),
        ("ram", &["ram", "mem", "memória", "memoria"]),
        ("net", &["rede", "net", "down"]),
        ("battery", &["bateria", "battery", "bat"]),
        ("cpu", &["cpu", "processador"]),
    ];
    groups
        .iter()
        .find(|(_, names)| names.iter().any(|name| words.contains(name)))
        .map_or(fallback, |(metric, _)| *metric)
}

/// Reduz um histórico às últimas amostras, na escala de 0 a 100.
pub(crate) fn samples_of(history: &[u8]) -> Vec<u8> {
    let start = history.len().saturating_sub(MAX_SAMPLES);
    history[start..].iter().map(|v| (*v).min(100)).collect()
}

/// Gráfico de rede: escala pelo maior valor da janela.
fn net_samples(history: &[u32]) -> Vec<u8> {
    let start = history.len().saturating_sub(MAX_SAMPLES);
    let window = &history[start..];
    let peak = window.iter().copied().max().unwrap_or(0).max(1);
    window
        .iter()
        .map(|v| percent_of(u64::from(*v), u64::from(peak)))
        .collect()
}

fn rate(kbps: u32) -> String {
    if kbps >= 1024 {
        format!("{},{} MB/s", kbps / 1024, (kbps % 1024) * 10 / 1024)
    } else {
        format!("{kbps} KB/s")
    }
}

/// Nome da placa de vídeo sem o prefixo do fabricante, para sobrar espaço para o modelo.
fn short_gpu_name(name: &str) -> String {
    clamp_text(name.trim_start_matches("NVIDIA ").trim_start_matches("GeForce "), 40)
}

pub(crate) fn metric_card(card: &mut BoardCard, metric: &str, system: &GadgetsSystemTelemetryV1, width: u8) {
    card.kind = "chart";
    card.live = true;
    // Antes da primeira coleta, ou sem sensor, a placa informa a ausência em vez de mostrar zero.
    if system.collected_at_epoch <= 0 || metric == "gputemp" {
        let (icon, label) = match metric {
            "gpu" => ("gpu", "GPU"),
            "gputemp" => ("gpu", "GPU °C"),
            "ram" => ("ram", "MEMÓRIA"),
            "net" => ("net", "REDE"),
            "battery" => ("battery", "BATERIA"),
            _ => ("cpu", "CPU"),
        };
        card.icon = icon.to_owned();
        card.label = label.to_owned();
        card.value = "--".to_owned();
        card.sub = if metric == "gputemp" { "Leitura indisponível" } else { "Aguardando o PC" }.to_owned();
        card.live = false;
        return;
    }
    match metric {
        "gpu" => {
            card.icon = "gpu".to_owned();
            card.label = "GPU".to_owned();
            card.value = format!("{}%", system.gpu_percent);
            card.percent = Some(system.gpu_percent.min(100));
            card.samples = samples_of(&system.gpu_history);
            card.sub = short_gpu_name(&system.gpu_name);
        }
        "ram" => {
            card.icon = "ram".to_owned();
            card.label = "MEMÓRIA".to_owned();
            card.value = format!("{}%", system.memory_used_percent);
            card.percent = Some(system.memory_used_percent.min(100));
            card.sub = format!(
                "{} de {} GB",
                gigabytes(system.memory_used_mb),
                gigabytes(system.memory_total_mb)
            );
            card.samples = samples_of(&system.memory_history);
        }
        "net" => {
            card.icon = "net".to_owned();
            card.label = "REDE".to_owned();
            card.value = rate(system.net_rx_kbps);
            card.sub = format!("Env. {}", rate(system.net_tx_kbps));
            if let Some(ms) = system.ping_ms.filter(|_| system.ping_ok && width > 1) {
                let _ = write!(card.sub, " · {ms} ms");
            }
            card.samples = net_samples(&system.net_history_kbps);
        }
        "battery" => {
            card.icon = "battery".to_owned();
            card.label = "BATERIA".to_owned();
            card.value = system
                .battery_percent
                .map_or_else(|| "--".to_owned(), |v| format!("{v}%"));
            card.percent = system.battery_percent.map(|v| v.min(100));
            card.live = false;
        }
        _ => {
            card.icon = "cpu".to_owned();
            card.label = "CPU".to_owned();
            card.value = format!("{}%", system.cpu_percent);
            card.percent = Some(system.cpu_percent.min(100));
            card.samples = samples_of(&system.cpu_history);
            if let Some(temp) = system.cpu_temp_c {
                card.sub = format!("{temp}°C");
            }
        }
    }
}

/// Cartão da placa de vídeo escolhida, ou da principal quando não há escolha.
fn gpu_card(card: &mut BoardCard, w: &GadgetsWidgetPlacementV1, system: &GadgetsSystemTelemetryV1) {
    metric_card(card, "gpu", system, w.w);
    if !card.live {
        return;
    }
    match card_gpu(w, system) {
        CardGpu::Main => {}
        CardGpu::One(gpu) => {
            card.value = format!("{}%", gpu.percent);
            card.percent = Some(gpu.percent.min(100));
            card.samples = samples_of(&gpu.history);
            card.sub = short_gpu_name(&gpu.name);
        }
        CardGpu::Missing(name) => {
            card.value = "Ausente".to_owned();
            card.percent = None;
            card.samples.clear();
            card.sub = short_gpu_name(name);
            card.live = false;
        }
    }
}

/// Temperatura na unidade escolhida no Painel, ou `--°` sem leitura.
fn temperature(signals: &GadgetsLiveSignalsV1, celsius: Option<i16>) -> String {
    celsius.map_or_else(|| "--°".to_owned(), |v| format!("{}°", temperature_in_unit(v, &signals.weather_temperature_unit)))
}

/// Cidade no alto dos cartões de clima. Enquanto ela não é conhecida, mostra o nome do cartão.
fn weather_heading(signals: &GadgetsLiveSignalsV1, fallback: &str) -> String {
    if signals.weather_city.is_empty() { fallback.to_owned() } else { signals.weather_city.to_uppercase() }
}

fn condition_slug(kind: tokibi_contracts::weather::WeatherConditionKind) -> String {
    use tokibi_contracts::weather::WeatherConditionKind as K;
    match kind {
        K::ClearDay => "clear_day",
        K::ClearNight => "clear_night",
        K::PartlyCloudy => "partly_cloudy",
        K::NightCloudy => "night_cloudy",
        K::Cloudy => "cloudy",
        K::Rain => "rain",
        K::Storm => "storm",
        K::Snow => "snow",
        K::Wind => "wind",
        K::Fog => "fog",
    }
    .to_owned()
}

/// Colunas e quantidade máxima de teclas que cabem em um cartão de atalhos deste tamanho.
///
/// # Parâmetros
/// - `w`, `h`: colunas e linhas ocupadas na grade 4×3 (entrada).
#[must_use]
pub fn esp32_key_layout(w: u8, h: u8) -> (usize, usize) {
    if h <= 1 {
        let columns = [1, 3, 4, 6][usize::from(w.clamp(1, 4)) - 1];
        return (columns, columns);
    }
    let columns = usize::from(w.clamp(1, 4));
    (columns, (columns * usize::from(h)).min(MAX_KEYS))
}

/// Atalhos que aparecem como teclas em um cartão, na ordem em que a placa os numera.
///
/// O mesmo vetor serve para desenhar e para saber o que foi tocado, com a mesma escolha do celular.
///
/// # Parâmetros
/// - `w`: bloco do layout da placa (entrada).
/// - `shortcuts`: atalhos cadastrados no Painel (entrada).
#[must_use]
pub fn esp32_board_keys<'a>(
    w: &GadgetsWidgetPlacementV1,
    shortcuts: &'a [GadgetsShortcutV1],
) -> Vec<&'a GadgetsShortcutV1> {
    let (_, cap) = esp32_key_layout(w.w, w.h);
    if w.widget_type == "button" {
        let wanted = w.options.get("id").map_or("", |v| v.trim());
        // Um atalho removido não pode dar lugar a outro na mesma tecla.
        let chosen = if wanted.is_empty() { shortcuts.first() } else { shortcuts.iter().find(|s| s.id == wanted) };
        return chosen.into_iter().collect();
    }
    // A opção pode estar em JSON, separada por vírgulas ou com um ID por linha.
    let mut ids: Vec<&str> = Vec::new();
    for id in w.options.get("ids").map_or("", String::as_str).split(|ch: char| !(ch.is_ascii_alphanumeric() || ch == '_' || ch == '-')) {
        if !id.is_empty() && !ids.contains(&id) {
            ids.push(id);
        }
    }
    if !ids.is_empty() {
        return ids.iter().filter_map(|id| shortcuts.iter().find(|s| s.id == *id)).take(cap).collect();
    }
    let fits = |s: &&GadgetsShortcutV1| match w.widget_type.as_str() {
        "shortcuts" => true,
        "app-dock" => matches!(s.action, GadgetsShortcutActionV1::Program | GadgetsShortcutActionV1::Url),
        "hotkeys" | "macro-pad" => matches!(s.action, GadgetsShortcutActionV1::Macro | GadgetsShortcutActionV1::Command),
        _ => {
            let hint = format!("{} {}", s.id, s.label).to_ascii_lowercase();
            s.action == GadgetsShortcutActionV1::Program || ["code", "git", "wt", "proj"].iter().any(|k| hint.contains(k))
        }
    };
    shortcuts.iter().filter(fits).take(cap).collect()
}

/// Cor `#RRGGBB` do atalho, ou o azul padrão quando o texto não é uma cor.
fn key_color(color: &str) -> String {
    let valid = color.len() == 7 && color.starts_with('#') && color[1..].chars().all(|c| c.is_ascii_hexdigit());
    if valid { color.to_owned() } else { "#7DC8FF".to_owned() }
}

/// Monta o cartão de um bloco com os dados atuais do PC.
///
/// # Parâmetros
/// - `w`: bloco do layout da placa (entrada).
/// - `signals`: sinais ao vivo (entrada).
/// - `system`: telemetria do Windows (entrada).
/// - `hhmm`: hora local `"HH:MM"` (entrada).
/// - `remaining_quota`: cotas de IA mostradas como "restante" em vez de "usado" (entrada).
pub(crate) fn board_card(
    w: &GadgetsWidgetPlacementV1,
    signals: &GadgetsLiveSignalsV1,
    system: &GadgetsSystemTelemetryV1,
    hhmm: &str,
    remaining_quota: bool,
    shortcuts: &[GadgetsShortcutV1],
) -> BoardCard {
    let mut card = BoardCard {
        kind: "info",
        icon: "dot".to_owned(),
        label: clamp_text(&w.title.to_uppercase(), 32),
        value: w.sub.clone(),
        ..BoardCard::default()
    };
    let date = parse_date(&signals.local_date);
    // Opção de ligar ou desligar uma parte do cartão. Sem nada salvo, a parte aparece, como no celular.
    let shows = |name: &str| w.options.get(name).is_none_or(|value| value != "false");
    match w.widget_type.as_str() {
        "stat" => metric_card(&mut card, board_metric(w, "cpu"), system, w.w),
        "gpu" => gpu_card(&mut card, w, system),
        "chart" => metric_card(&mut card, board_metric(w, "net"), system, w.w),
        "clock" => {
            card.kind = "time";
            card.icon = "clock".to_owned();
            card.label = "AGORA".to_owned();
            card.value = hhmm.to_owned();
            if let Some((y, m, d)) = date.filter(|_| shows("date")) {
                let day = WEEKDAYS[weekday(y, m, d) as usize];
                let month = MONTHS[(m - 1) as usize];
                // Numa coluna só cabe a forma curta: "Qui, 17 dez".
                card.sub = if w.w == 1 {
                    format!("{}, {d} {}", clamp_text(day, 3), clamp_text(month, 3))
                } else {
                    format!("{day}, {d} de {month}")
                };
            }
            if signals.weather_temp_c.is_some() && shows("weather") {
                card.extra = format!("{} · {}", signals.weather_city, temperature(signals, signals.weather_temp_c));
            }
            card.live = true;
        }
        "calendar" => {
            card.kind = "calendar";
            card.label = "CALENDÁRIO".to_owned();
            if let Some((y, m, d)) = date {
                let month = MONTHS[(m - 1) as usize];
                let mut chars = month.chars();
                let capital: String = chars
                    .next()
                    .map(|c| c.to_uppercase().chain(chars).collect())
                    .unwrap_or_default();
                card.value = if w.w == 1 {
                    capital
                } else {
                    format!("{capital} {y}")
                };
                // Só o bloco grande desenha o mês; nos outros, o dia da semana é parte da data.
                if shows("showTodayBadge") || w.w == 1 || w.h == 1 {
                    card.sub = WEEKDAYS[weekday(y, m, d) as usize].to_owned();
                }
                // Linha única com o dia de hoje, o dia da semana do dia 1, o total de dias e se a semana começa na segunda.
                card.rows.push(Row {
                    label: weekday(y, m, 1).to_string(),
                    value: d as i32,
                    text: days_in_month(y, m).to_string(),
                    flags: u8::from(w.options.get("startMonday").is_some_and(|value| value == "true")),
                });
            }
        }
        "weather" => {
            card.kind = "weather";
            card.icon = signals.weather_condition.clone();
            card.label = weather_heading(signals, "CLIMA");
            card.value = temperature(signals, signals.weather_temp_c);
            card.sub = signals.weather_label.clone();
            if signals.weather_high_temp_c.is_some() && shows("showHighLow") {
                card.extra = format!(
                    "Máx {} · Mín {}",
                    temperature(signals, signals.weather_high_temp_c),
                    temperature(signals, signals.weather_low_temp_c)
                );
            }
            card.live = true;
        }
        "forecast" => {
            card.kind = "forecast";
            card.icon = signals.weather_condition.clone();
            card.label = weather_heading(signals, "PREVISÃO");
            let row = |label: &str, celsius: i16, condition| Row {
                label: clamp_text(label, 6),
                value: i32::from(temperature_in_unit(celsius, &signals.weather_temperature_unit)),
                text: condition_slug(condition),
                ..Row::default()
            };
            // Na previsão por dia, a temperatura é a máxima.
            let daily = w.options.get("mode").is_some_and(|mode| mode == "daily");
            card.rows = if daily {
                signals.weather_daily.iter().take(MAX_ROWS).map(|day| row(&day.day_label, day.temp_max_c, day.condition)).collect()
            } else {
                signals.weather_hourly.iter().take(MAX_ROWS).map(|hour| row(&hour.time_label, hour.temperature_c, hour.condition)).collect()
            };
            card.value = match (card.rows.is_empty(), daily) {
                (true, _) => signals.weather_label.clone(),
                (false, true) => "Próximos dias".to_owned(),
                (false, false) => "Próximas horas".to_owned(),
            };
            card.live = true;
        }
        "media" => {
            let game = signals.steam_runtime.active_game.as_ref();
            if let Some(game) = game.filter(|_| !signals.music_playing && shows("showSteamGame")) {
                card.icon = "game".to_owned();
                card.label = "STEAM".to_owned();
                card.value = game.title.clone();
                card.sub = format!("Jogando há {} min", game.session_sec / 60);
                card.live = true;
                return card;
            }
            card.kind = "media";
            card.live = signals.music_playing;
            card.icon = if card.live { "eq" } else { "note" }.to_owned();
            card.label = match (card.live, w.w > 2) {
                (true, true) => "TOCANDO AGORA",
                (true, false) => "TOCANDO",
                (false, _) => "MÍDIA",
            }
            .to_owned();
            // Pausada, a faixa continua na tela com a capa.
            let has_track = signals.music_playing || signals.music_dur_sec.is_some();
            card.value = if has_track {
                signals.music_title.clone()
            } else {
                "Nada tocando".to_owned()
            };
            if has_track {
                // O nome do app de onde vem o som, como no cartão do celular.
                if w.w > 1 && !signals.music_provider.trim().is_empty() {
                    card.label = signals.music_provider.trim().to_uppercase();
                }
                card.sub = signals.music_artist.clone();
                card.art = signals
                    .music_artwork_data_url
                    .as_deref()
                    .map_or(0, esp32_art_id);
                card.pos = signals.music_pos_sec.unwrap_or(0);
                card.dur = signals.music_dur_sec.unwrap_or(0);
            }
            // Controle de volume e saída de áudio embaixo do player.
            card.percent = Some(system.audio.master_volume_percent.min(100));
            card.muted = system.audio.master_muted;
            card.extra = system.audio.default_output_name.clone();
        }
        // Com um dispositivo escolhido, o cartão vira a barra dele, no módulo do Controle Deck.
        "volume" if w.options.get("device").is_none_or(|device| device.trim().is_empty()) => {
            card.kind = "volume";
            card.label = if w.w == 1 { "VOLUME" } else { "VOLUME DO PC" }.to_owned();
            let level = system.audio.master_volume_percent.min(100);
            card.percent = Some(level);
            card.muted = system.audio.master_muted;
            if card.muted {
                card.icon = "mute".to_owned();
                card.value = "Mudo".to_owned();
            } else {
                card.icon = "volume".to_owned();
                card.value = format!("{level}%");
                card.live = true;
            }
            card.sub = system.audio.default_output_name.clone();
        }
        "pomodoro" => {
            card.kind = "timer";
            card.icon = "focus".to_owned();
            let left = if signals.focus_phase == "ready" && signals.focus_intention.is_empty() {
                crate::panel_focus::panel_ready_minutes(&w.options) * 60
            } else { signals.focus_remaining_sec };
            card.value = format!("{:02}:{:02}", left / 60, left % 60);
            card.live = signals.focus_deadline_ms.is_some();
            let (label, hint) = match signals.focus_phase.as_str() {
                "focusing" => ("FOCO", "Toque para pausar"),
                "paused" => ("PAUSADO", "Toque para continuar"),
                "break" if card.live => ("PAUSA", "Toque para suspender"),
                "break" => ("PAUSA", "Toque para continuar"),
                "long_break" if card.live => ("PAUSA LONGA", "Toque para suspender"),
                "long_break" => ("PAUSA LONGA", "Toque para continuar"),
                _ if w.w == 1 => ("FOCO", "Toque para começar"),
                _ => ("POMODORO", "Toque para começar"),
            };
            card.label = label.to_owned();
            card.sub = if signals.focus_intention.is_empty() {
                hint.to_owned()
            } else {
                signals.focus_intention.clone()
            };
            if signals.ritual_total > 0 {
                card.extra = format!("{} de {} hoje", signals.ritual_done, signals.ritual_total);
            }
            if signals.focus_phase != "ready" {
                let total = signals.focus_total_sec.max(1);
                card.percent = Some(percent_of(u64::from(total.saturating_sub(left)), u64::from(total)));
            }
        }
        "shortcuts" | "button" | "app-dock" | "hotkeys" | "macro-pad" | "project-launcher" => {
            card.kind = "keys";
            card.icon = "dot".to_owned();
            let keys = esp32_board_keys(w, shortcuts);
            card.value = if keys.is_empty() {
                match (w.w, shortcuts.is_empty()) {
                    (1, _) => "Sem atalhos",
                    (_, true) => "Cadastre em Atalhos, no PC",
                    _ => "Nenhum serve para este cartão",
                }
                .to_owned()
            } else {
                String::new()
            };
            card.rows = keys
                .iter()
                .map(|s| Row {
                    label: clamp_text(&s.label, 20),
                    value: i32::from(s.active),
                    text: key_color(&s.color),
                    ..Row::default()
                })
                .collect();
        }
        "sessions" => {
            card.kind = "list";
            card.icon = "agents".to_owned();
            card.label = if w.w == 1 {
                "AGENTES"
            } else {
                "AGENTES LOCAIS"
            }
            .to_owned();
            let sessions = card_sessions(w, &signals.ai_sessions);
            let total = sessions.len();
            card.value = match total {
                0 => "Nenhuma sessão".to_owned(),
                1 => "1 sessão".to_owned(),
                n => format!("{n} sessões"),
            };
            let count = |state: &str| u32::try_from(sessions.iter().filter(|s| s.state == state).count()).unwrap_or(u32::MAX);
            let (working, waiting) = if total == signals.ai_sessions.len() {
                (signals.dev_working_agents, signals.dev_waiting_agents)
            } else {
                (count("working"), count("waiting"))
            };
            card.sub = if w.w == 1 {
                format!("{working} ativas · {waiting} esp.")
            } else {
                format!("{working} trabalhando · {waiting} esperando")
            };
            card.rows = sessions
                .iter()
                .take(MAX_ROWS)
                .map(|s| Row {
                    label: clamp_text(&format!("{} · {}", s.client_label, s.project_label), 26),
                    value: 0,
                    text: clamp_text(&s.state_label, 14),
                    ..Row::default()
                })
                .collect();
            card.live = signals.dev_working_agents > 0;
        }
        "quotas" | "quotaring" | "codexbar" => {
            card.kind = "quotas";
            card.label = "COTAS DE IA".to_owned();
            card.value = "Uso por provedor".to_owned();
            card.sub = if remaining_quota { "restante" } else { "usado" }.to_owned();
            // Provedores vêm em JSON ou separados por vírgulas. Sem escolha, valem todos.
            let raw = if w.widget_type == "quotaring" { "provider" } else { "providers" };
            let raw = w.options.get(raw).map_or("", String::as_str).to_ascii_lowercase();
            let wanted: Vec<&str> = raw.split(|ch: char| !ch.is_ascii_alphanumeric()).filter(|p| !p.is_empty()).collect();
            let limit = if w.widget_type == "quotaring" {
                w.options.get("limit").and_then(|v| v.trim().parse::<usize>().ok()).unwrap_or(0)
            } else {
                0
            };
            card.rows = signals
                .ai_quotas
                .iter()
                .filter(|q| wanted.is_empty() || wanted.contains(&q.provider.as_str()))
                .filter_map(|q| {
                    q.windows.get(limit).map(|window| Row {
                        label: clamp_text(&q.title, 12),
                        value: i32::from(
                            if remaining_quota {
                                window.remaining_percent
                            } else {
                                window.used_percent
                            }
                            .min(100),
                        ),
                        text: clamp_text(&window.label, 10),
                        ..Row::default()
                    })
                })
                .take(if w.widget_type == "quotaring" { 1 } else { 3 })
                .collect();
            // Sem linhas, a placa escreveria só "Sem cotas"; como informação, cabe dizer onde ajustar.
            if card.rows.is_empty() {
                card.kind = "info";
                card.value = "Sem cotas".to_owned();
                card.sub = "Ajuste em Geral, IA & Hooks".to_owned();
            }
        }
        "meters" => {
            card.kind = "meters";
            card.label = if w.w == 1 { "PC" } else { "COMPUTADOR" }.to_owned();
            card.value = "Memória e discos".to_owned();
            let shown = card_meters(w, system);
            if shown.ram {
                card.rows.push(Row {
                    label: "RAM".to_owned(),
                    value: i32::from(system.memory_used_percent.min(100)),
                    text: String::new(),
                    ..Row::default()
                });
            }
            if shown.vram {
                card.rows.push(Row {
                    label: "VRAM".to_owned(),
                    value: i32::from(percent_of(
                        system.gpu_vram_used_mb,
                        system.gpu_vram_total_mb,
                    )),
                    text: String::new(),
                    ..Row::default()
                });
            }
            let free = MAX_ROWS - card.rows.len();
            card.rows
                .extend(shown.disks.iter().take(free).map(|disk| Row {
                    label: clamp_text(&disk.mount, 8),
                    value: i32::from(disk.used_percent.min(100)),
                    text: String::new(),
                    ..Row::default()
                }));
            if card.rows.is_empty() {
                card.kind = "info";
                card.value = "Sem leitura".to_owned();
                card.sub = "O item escolhido não está conectado".to_owned();
            }
        }
        "steam-playing" => steam_playing_card(&mut card, w, signals),
        "steam-library" => {
            let steam = &signals.steam_runtime;
            card.icon = "library".to_owned();
            card.label = "STEAM".to_owned();
            card.value = format!("{} jogos", steam.installed_count);
            card.sub = if w.w == 1 {
                "Instalados"
            } else {
                "Instalados neste PC"
            }
            .to_owned();
            // Os blocos de duas linhas têm espaço para os nomes.
            if w.h > 1 && steam.installed_count > 0 {
                card.kind = "list";
                card.rows = card_games(w, &steam.recent_games).into_iter().take(MAX_ROWS).map(|game| game_row(&game.title, game.playtime_minutes)).collect();
                if card.rows.is_empty() {
                    card.sub = "Nenhum favorito recente".to_owned();
                }
            }
        }
        // Controle Deck, barras de volume e cartões de leitura ficam em outro módulo.
        _ => {
            let feed = crate::deck_board_link::board_feed();
            crate::esp32_board_deck::deck_card(w, signals, system, &feed, hhmm, &mut card);
        }
    }
    // O título escolhido no Painel vale para qualquer cartão que o ofereça.
    if let Some(title) = w.options.get("title").map(|title| title.trim()).filter(|title| !title.is_empty()) {
        card.label = title.to_uppercase();
        if let Some((done, total)) = crate::esp32_board_deck::task_count(w, signals) {
            card.label = format!("{} {done}/{total}", clamp_text(&card.label, 24));
        }
    }
    card.label = clamp_text(&card.label, 32);
    card.value = clamp_text(&card.value, 48);
    card.sub = clamp_text(&card.sub, 48);
    card.extra = clamp_text(&card.extra, 32);
    card
}

/// Grava `,"chave":"texto"` quando o texto não está vazio.
fn push_field(out: &mut String, key: &str, text: &str) {
    if !text.is_empty() {
        let _ = write!(out, ",\"{key}\":");
        push_json_string(out, text);
    }
}

fn push_card(out: &mut String, w: &GadgetsWidgetPlacementV1, card: &BoardCard, rich: bool) {
    out.push_str("{\"k\":");
    push_json_string(out, card.kind);
    let _ = write!(
        out,
        ",\"c\":{},\"r\":{},\"w\":{},\"h\":{}",
        w.col, w.row, w.w, w.h
    );
    push_field(out, "t", &card.icon);
    push_field(out, "l", &card.label);
    push_field(out, "v", &card.value);
    push_field(out, "s", &card.sub);
    push_field(out, "e", &card.extra);
    if let Some(p) = card.percent {
        let _ = write!(out, ",\"p\":{p}");
    }
    if card.live {
        out.push_str(",\"a\":true");
    }
    if card.muted {
        out.push_str(",\"u\":true");
    }
    if !card.accent.is_empty() {
        push_field(out, "z", &card.accent);
    }
    if card.art != 0 {
        let _ = write!(out, ",\"g\":{}", card.art);
    }
    if card.dur > 0 {
        let _ = write!(out, ",\"o\":{},\"d\":{}", card.pos.min(card.dur), card.dur);
    }
    // Listas e gráficos são o que mais pesa: saem primeiro se o pacote não couber.
    // Teclas não saem nunca: sem elas o cartão de atalhos não serve para nada.
    if (rich || card.kind == "keys" || card.kind == "levels") && !card.rows.is_empty() {
        out.push_str(",\"x\":[");
        for (i, row) in card.rows.iter().enumerate() {
            if i > 0 {
                out.push(',');
            }
            out.push('[');
            push_json_string(out, &row.label);
            let _ = write!(out, ",{},", row.value);
            push_json_string(out, &row.text);
            if row.flags != 0 {
                let _ = write!(out, ",{}", row.flags);
            }
            out.push(']');
        }
        out.push(']');
    }
    if rich && !card.samples.is_empty() {
        out.push_str(",\"n\":[");
        for (i, v) in card.samples.iter().enumerate() {
            if i > 0 {
                out.push(',');
            }
            let _ = write!(out, "{v}");
        }
        out.push(']');
    }
    out.push('}');
}

/// Serializa os blocos da página da placa como um vetor JSON.
///
/// # Parâmetros
/// - `page`: página da placa (entrada).
/// - `signals`, `system`, `hhmm`: dados ao vivo (entrada).
/// - `remaining_quota`: cotas mostradas como restante (entrada).
/// - `shortcuts`: atalhos cadastrados, para os cartões de teclas (entrada).
/// - `rich`: inclui listas e gráficos (entrada).
pub(crate) fn board_json_for_esp32(
    page: &GadgetsPageV1,
    signals: &GadgetsLiveSignalsV1,
    system: &GadgetsSystemTelemetryV1,
    hhmm: &str,
    remaining_quota: bool,
    shortcuts: &[GadgetsShortcutV1],
    rich: bool,
) -> String {
    let mut out = String::from("[");
    // Loop sobre os blocos da placa, no máximo o que a grade 4×3 comporta.
    let widgets = if page.board_widgets.is_empty() {
        Vec::new()
    } else {
        esp32_page_widgets(page)
    };
    for (idx, w) in widgets.into_iter().take(12).enumerate() {
        if idx > 0 {
            out.push(',');
        }
        let card = board_card(w, signals, system, hhmm, remaining_quota, shortcuts);
        push_card(&mut out, w, &card, rich);
    }
    out.push(']');
    out
}

/// Recorta o centro de uma imagem `BGRA8` e converte para a capa quadrada `RGB565` (little-endian).
///
/// # Parâmetros
/// - `bgra`: pixels `BGRA8`, linha a linha de cima para baixo (entrada).
/// - `width`, `height`: medidas da imagem; o lado menor precisa ter ao menos [`ESP32_COVER_EDGE`] (entrada).
///
/// # Retorno
/// `ESP32_COVER_EDGE²×2` bytes, ou `None` quando as medidas não batem.
#[must_use]
pub fn bgra_to_cover_rgb565(bgra: &[u8], width: usize, height: usize) -> Option<Vec<u8>> {
    let edge = ESP32_COVER_EDGE;
    if width < edge || height < edge || width > 2_048 || height > 2_048 {
        return None;
    }
    if bgra.len() < width * height * 4 {
        return None;
    }
    let (left, top) = ((width - edge) / 2, (height - edge) / 2);
    let mut out = Vec::with_capacity(edge * edge * 2);
    for y in top..top + edge {
        let start = (y * width + left) * 4;
        for px in bgra[start..start + edge * 4].chunks_exact(4) {
            let (b, g, r) = (px[0], px[1], px[2]);
            let color = (u16::from(r >> 3) << 11) | (u16::from(g >> 2) << 5) | u16::from(b >> 3);
            out.extend_from_slice(&color.to_le_bytes());
        }
    }
    Some(out)
}

/// Converte uma imagem `BGRA8` de qualquer tamanho na capa quadrada `RGB565`, sem depender de o Windows
/// redimensionar antes: o lado menor vira a capa, o excesso é cortado ao meio e a escala é bilinear.
///
/// # Parâmetros
/// - `bgra`: pixels `BGRA8`, linha a linha de cima para baixo (entrada).
/// - `width`, `height`: medidas da imagem, de 1 a 2048 (entrada).
///
/// # Retorno
/// `ESP32_COVER_EDGE²×2` bytes, ou `None` quando as medidas não batem com os pixels.
#[must_use]
pub fn bgra_fit_to_cover_rgb565(bgra: &[u8], width: usize, height: usize) -> Option<Vec<u8>> {
    if width == 0 || height == 0 || width > 2_048 || height > 2_048 || bgra.len() < width * height * 4 {
        return None;
    }
    let edge = ESP32_COVER_EDGE;
    let scale = edge as f32 / width.min(height) as f32;
    // Quanto do lado maior sobra depois de ajustar o menor: metade de cada lado é cortada.
    let off_x = (width as f32 * scale - edge as f32) / 2.0;
    let off_y = (height as f32 * scale - edge as f32) / 2.0;
    let sample = |x: usize, y: usize, channel: usize| f32::from(bgra[(y * width + x) * 4 + channel]);
    let mut out = Vec::with_capacity(edge * edge * 2);
    for y in 0..edge {
        let src_y = ((y as f32 + off_y + 0.5) / scale - 0.5).clamp(0.0, (height - 1) as f32);
        let (y0, fy) = (src_y.floor() as usize, src_y.fract());
        let y1 = (y0 + 1).min(height - 1);
        for x in 0..edge {
            let src_x = ((x as f32 + off_x + 0.5) / scale - 0.5).clamp(0.0, (width - 1) as f32);
            let (x0, fx) = (src_x.floor() as usize, src_x.fract());
            let x1 = (x0 + 1).min(width - 1);
            let mix = |channel: usize| -> u8 {
                let top = sample(x0, y0, channel) * (1.0 - fx) + sample(x1, y0, channel) * fx;
                let bottom = sample(x0, y1, channel) * (1.0 - fx) + sample(x1, y1, channel) * fx;
                (top * (1.0 - fy) + bottom * fy).round().clamp(0.0, 255.0) as u8
            };
            let (b, g, r) = (mix(0), mix(1), mix(2));
            let color = (u16::from(r >> 3) << 11) | (u16::from(g >> 2) << 5) | u16::from(b >> 3);
            out.extend_from_slice(&color.to_le_bytes());
        }
    }
    Some(out)
}

/// Monta o pacote `TKB1` da capa: identificador (`u32`) seguido dos pixels.
///
/// # Parâmetros
/// - `art_id`: o mesmo valor do campo `g` do cartão de mídia (entrada).
/// - `pixels`: capa `RGB565` de [`bgra_to_cover_rgb565`] (entrada).
#[must_use]
pub fn build_esp32_art_packet(art_id: u32, pixels: &[u8]) -> Vec<u8> {
    let mut payload = Vec::with_capacity(4 + pixels.len());
    payload.extend_from_slice(&art_id.to_le_bytes());
    payload.extend_from_slice(pixels);
    let len = u32::try_from(payload.len()).unwrap_or(0);
    let mut out = Vec::with_capacity(19 + payload.len());
    out.extend_from_slice(ESP32_WIRE_MAGIC);
    out.push(ESP32_PKT_ART);
    out.extend_from_slice(&ESP32_SCREEN_WIDTH.to_le_bytes());
    out.extend_from_slice(&ESP32_SCREEN_HEIGHT.to_le_bytes());
    out.push(0);
    out.push(0);
    out.extend_from_slice(&len.to_le_bytes());
    out.extend_from_slice(&crc32_ieee(&payload).to_le_bytes());
    out.extend_from_slice(&payload);
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokibi_contracts::gadgets_hub::GadgetsBoardPageV1;

    #[test]
    fn calendario_e_steam_seguem_as_opcoes() {
        let mut signals = GadgetsLiveSignalsV1 { local_date: "2026-12-24".to_owned(), ..Default::default() };
        let system = GadgetsSystemTelemetryV1::default();
        let mut w = crate::gadgets_hub::default_gadgets_config().pages[0].widgets[0].clone();
        let mut draw = |kind: &str, size: (u16, u16), options: &[(&str, &str)], signals: &GadgetsLiveSignalsV1| {
            w.widget_type = kind.to_owned();
            (w.w, w.h) = (size.0.try_into().unwrap(), size.1.try_into().unwrap());
            w.options = options.iter().map(|(key, value)| ((*key).to_owned(), (*value).to_owned())).collect();
            let card = board_card(&w, signals, &system, "12:00", true, &[]);
            (card.kind, card.value.clone(), card.sub.clone(), card.rows.iter().map(|row| format!("{}|{}|{}", row.label, row.text, row.flags)).collect::<Vec<_>>())
        };
        assert_eq!(draw("calendar", (2, 2), &[], &signals), ("calendar", "Dezembro 2026".to_owned(), "Quinta".to_owned(), vec!["2|31|0".to_owned()]));
        let monday = draw("calendar", (2, 2), &[("startMonday", "true"), ("showTodayBadge", "false")], &signals);
        assert_eq!((monday.2.as_str(), monday.3[0].as_str()), ("", "2|31|1"));
        // O bloco pequeno mostra o dia da semana de qualquer jeito.
        assert_eq!(draw("calendar", (1, 1), &[("showTodayBadge", "false")], &signals).2, "Quinta");

        let game = |app_id: u32, title: &str, playtime_minutes: u32| tokibi_contracts::gadgets_hub::GadgetsSteamGameItemV1 { app_id, title: title.to_owned(), playtime_minutes, ..Default::default() };
        signals.steam_runtime.installed_count = 9;
        signals.steam_runtime.recent_games = vec![game(1, "Hades", 750), game(2, "Celeste", 0), game(3, "Tunic", 60), game(4, "Hollow Knight", 90)];
        assert_eq!(draw("steam-playing", (2, 2), &[], &signals).2, "Último jogado · 12,5 h no total");
        assert_eq!(draw("steam-playing", (2, 1), &[], &signals).2, "Último jogado");
        assert_eq!(draw("steam-playing", (2, 2), &[("idleBehavior", "launcher")], &signals).3, ["Hades|12,5 h|0", "Celeste||0", "Tunic|1,0 h|0"]);
        assert_eq!(draw("steam-playing", (2, 1), &[("idleBehavior", "waiting")], &signals).1, "Nenhum jogo aberto");
        assert_eq!(draw("steam-library", (2, 1), &[], &signals).0, "info");
        assert_eq!(draw("steam-library", (2, 2), &[("favorites", r#"["Tunic"]"#)], &signals).3[..2], ["Tunic|1,0 h|0", "Hades|12,5 h|0"]);
        assert_eq!(draw("steam-library", (2, 2), &[("favorites", "[]"), ("onlyFavorites", "true")], &signals).2, "Nenhum favorito recente");
        signals.steam_runtime.active_game = Some(tokibi_contracts::gadgets_hub::GadgetsSteamActiveGameV1 { title: "Hades".to_owned(), session_sec: 3_900, playtime_minutes: 750, ..Default::default() });
        assert_eq!(draw("steam-playing", (3, 1), &[], &signals).2, "Jogando há 1h 05m · 12,5 h no total");
        assert_eq!(draw("steam-playing", (2, 1), &[("showSessionTimer", "false"), ("showPlaytime", "false")], &signals).2, "Jogando agora");
    }

    #[test]
    fn dia_da_semana_confere_com_o_calendario() {
        assert_eq!(weekday(2026, 12, 17), 4);
        assert_eq!(weekday(2026, 12, 1), 2);
        assert_eq!(days_in_month(2028, 2), 29);
    }

    #[test]
    fn capa_de_qualquer_tamanho_vira_quadrado_sem_depender_do_windows() {
        // Imagem pequena e retangular (como as miniaturas de 112 px do SMTC): vermelho à esquerda, azul à direita.
        let (w, h) = (96usize, 64usize);
        let mut bgra = vec![255u8; w * h * 4];
        for y in 0..h {
            for x in 0..w {
                let i = (y * w + x) * 4;
                let left = x < w / 2;
                bgra[i..i + 4].copy_from_slice(&if left { [0, 0, 255, 255] } else { [255, 0, 0, 255] });
            }
        }
        let cover = bgra_fit_to_cover_rgb565(&bgra, w, h).expect("capa");
        assert_eq!(cover.len(), ESP32_COVER_EDGE * ESP32_COVER_EDGE * 2);
        assert_eq!(&cover[0..2], &0xF800u16.to_le_bytes(), "canto esquerdo vermelho");
        let last = (ESP32_COVER_EDGE - 1) * 2;
        assert_eq!(&cover[last..last + 2], &0x001Fu16.to_le_bytes(), "canto direito azul");
        assert_eq!(bgra_fit_to_cover_rgb565(&bgra[..10], w, h), None);
        assert_eq!(bgra_fit_to_cover_rgb565(&bgra, 0, h), None);
    }

    #[test]
    fn capa_quadrada_corta_o_centro() {
        // 224×112: metade esquerda azul, direita vermelha (ordem BGRA).
        let mut bgra = Vec::new();
        for _ in 0..112 {
            for x in 0..224 {
                let px: [u8; 4] = if x < 112 {
                    [255, 0, 0, 255]
                } else {
                    [0, 0, 255, 255]
                };
                bgra.extend_from_slice(&px);
            }
        }
        let cover = bgra_to_cover_rgb565(&bgra, 224, 112).expect("capa");
        assert_eq!(cover.len(), ESP32_COVER_EDGE * ESP32_COVER_EDGE * 2);
        assert_eq!(&cover[0..2], &0x001Fu16.to_le_bytes());
        assert_eq!(
            &cover[(ESP32_COVER_EDGE - 1) * 2..][..2],
            &0xF800u16.to_le_bytes()
        );
        assert_eq!(bgra_to_cover_rgb565(&bgra, 100, 112), None);
    }

    #[test]
    fn titulo_e_partes_do_cartao_seguem_as_opcoes() {
        use tokibi_contracts::weather::{WeatherConditionKind, WeatherDailyPoint};
        let mut w = GadgetsWidgetPlacementV1 {
            id: "b1".to_owned(), widget_type: "clock".to_owned(), title: "Relógio".to_owned(), sub: String::new(),
            col: 0, row: 0, w: 2, h: 1, options: Default::default(),
        };
        let mut signals = GadgetsLiveSignalsV1 { local_date: "2026-12-24".to_owned(), weather_temp_c: Some(21), ..Default::default() };
        signals.weather_daily = vec![WeatherDailyPoint {
            day_label: "Qui".to_owned(), condition: WeatherConditionKind::ClearDay, wind_kmh: 0, temp_min_c: 18, temp_max_c: 27, precipitation_prob: 0,
        }];
        let draw = |w: &GadgetsWidgetPlacementV1| board_card(w, &signals, &GadgetsSystemTelemetryV1::default(), "12:00", true, &[]);
        let card = draw(&w);
        assert!(!card.sub.is_empty() && !card.extra.is_empty());
        w.options.insert("date".to_owned(), "false".to_owned());
        w.options.insert("weather".to_owned(), "false".to_owned());
        let card = draw(&w);
        assert_eq!((card.sub.as_str(), card.extra.as_str()), ("", ""));
        w.widget_type = "forecast".to_owned();
        w.options.insert("mode".to_owned(), "daily".to_owned());
        let card = draw(&w);
        assert_eq!((card.value.as_str(), card.rows[0].label.as_str(), card.rows[0].value), ("Próximos dias", "Qui", 27));
        w.widget_type = "battery".to_owned();
        assert_eq!(draw(&w).label, "CELULAR");
        w.options.insert("title".to_owned(), " Meu telefone ".to_owned());
        assert_eq!(draw(&w).label, "MEU TELEFONE");
        w.options.insert("title".to_owned(), "  ".to_owned());
        assert_eq!(draw(&w).label, "CELULAR");
    }

    #[test]
    fn emoji_do_nome_vira_icone_e_a_placa_recebe_nome_limpo() {
        use crate::gadgets_hub::split_leading_emoji;
        assert_eq!(split_leading_emoji("🎮 Steam"), ("🎮".to_owned(), "Steam".to_owned()));
        assert_eq!(split_leading_emoji("🌤️Clima"), ("🌤️".to_owned(), "Clima".to_owned()));
        assert_eq!(split_leading_emoji("👨\u{200D}💻 Trabalho"), ("👨\u{200D}💻".to_owned(), "Trabalho".to_owned()));
        assert_eq!(split_leading_emoji("Home"), (String::new(), "Home".to_owned()));
        // Só o emoji: o nome fica inteiro para a página não ficar sem nome.
        assert_eq!(split_leading_emoji("🎮"), (String::new(), "🎮".to_owned()));
        assert_eq!(split_leading_emoji("© Loja").0, "");
        assert_eq!(esp32_page_title("🎮 Steam"), "Steam");
        assert_eq!(esp32_page_title("Pão ★ Café"), "Pão Café");
        assert_eq!(esp32_page_title("★"), "Página");
        assert_eq!(esp32_page_icon_code("🎮", "Steam"), "game");
        assert_eq!(esp32_page_icon_code("", "🏠 Início"), "home");
        assert_eq!(esp32_page_icon_code("◻", "Nada"), "");
    }

    #[test]
    fn pagina_da_placa_escolhe_pelo_identificador_ou_a_primeira() {
        let mut cfg = crate::gadgets_hub::default_gadgets_config();
        assert!(esp32_board_page(&cfg, "home").board_widgets.is_empty());
        assert_eq!(esp32_board_page(&cfg, "home").id, "placa-vazia");
        cfg.board_pages = ["a", "b"]
            .iter()
            .map(|id| GadgetsBoardPageV1 {
                id: (*id).to_owned(),
                name: id.to_uppercase(),
                icon: String::new(),
                board_widgets: Vec::new(),
            })
            .collect();
        assert_eq!(esp32_board_page(&cfg, "b").name, "B");
        assert_eq!(esp32_board_page(&cfg, "sumiu").id, "a");
    }

    #[test]
    fn arrastar_a_tela_da_placa_vai_para_a_pagina_vizinha_dando_a_volta() {
        let mut cfg = crate::gadgets_hub::default_gadgets_config();
        assert_eq!(esp32_neighbor_page(&cfg, "a", 1), None);
        cfg.board_pages = ["a", "b", "c"]
            .iter()
            .map(|id| GadgetsBoardPageV1 {
                id: (*id).to_owned(),
                name: id.to_uppercase(),
                icon: String::new(),
                board_widgets: Vec::new(),
            })
            .collect();
        assert_eq!(esp32_neighbor_page(&cfg, "a", 1).as_deref(), Some("b"));
        assert_eq!(esp32_neighbor_page(&cfg, "c", 1).as_deref(), Some("a"));
        assert_eq!(esp32_neighbor_page(&cfg, "a", -1).as_deref(), Some("c"));
        assert_eq!(esp32_neighbor_page(&cfg, "b", -1).as_deref(), Some("a"));
        // Identificador desconhecido conta como a primeira página.
        assert_eq!(esp32_neighbor_page(&cfg, "x", 1).as_deref(), Some("b"));
    }

    #[test]
    fn pacote_da_capa_leva_identificador_e_crc() {
        let pkt = build_esp32_art_packet(7, &[1, 2, 3, 4]);
        assert_eq!(pkt[4], ESP32_PKT_ART);
        assert_eq!(&pkt[19..23], &7u32.to_le_bytes());
        let crc = u32::from_le_bytes([pkt[15], pkt[16], pkt[17], pkt[18]]);
        assert_eq!(crc32_ieee(&pkt[19..]), crc);
    }
}
