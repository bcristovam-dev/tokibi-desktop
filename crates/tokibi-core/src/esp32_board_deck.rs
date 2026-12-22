//! Cartões da placa `ESP32-S3` para os widgets do Control Deck e demais widgets do Mapa que o celular já mostra.
//!
//! Há três famílias: teclas (`keys`: cada toque roda um comando fixo do PC), barras (`levels`: arrastar muda
//! um volume, brilho ou posição) e cartões só de leitura. Quem decide o que cada toque faz é o PC: a placa só
//! diz a posição tocada, e o mesmo vetor que desenha o cartão é usado para achar o comando.

use tokibi_contracts::gadgets_hub::{
    GadgetsAudioControlCommandV1, GadgetsDeckCommandV1, GadgetsLiveSignalsV1, GadgetsSystemTelemetryV1,
    GadgetsWidgetPlacementV1,
};

use crate::deck_board_link::BoardFeed;
use crate::esp32_board::{
    BoardCard, MAX_ROWS, Row, WEEKDAYS, clamp_text, days_in_month, metric_card, parse_date, percent_of, samples_of,
    weekday,
};

/// Cor padrão das teclas de áudio e energia.
const BLUE: &str = "#58A6FF";
const MINT: &str = "#2EE0B6";
const AMBER: &str = "#F4A83E";
const VIOLET: &str = "#B280FF";
const RED: &str = "#E84A58";
const GREEN: &str = "#40D67E";

/// O que uma tecla faz no PC.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum BoardCmd {
    /// Comando do Control Deck (mesmos do celular).
    Deck(GadgetsDeckCommandV1),
    /// Comando de áudio.
    Audio(GadgetsAudioControlCommandV1),
    /// Trocar o plano de energia (pede a permissão de energia marcada no Painel).
    PowerPlan(String),
    /// Controle de mídia: `prev`, `playpause`, `pause` ou `next`.
    Media(&'static str),
}

/// Uma tecla de um cartão de comandos.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BoardKey {
    /// Nome curto da tecla.
    pub label: String,
    /// Tecla ligada (preenchida na placa).
    pub on: bool,
    /// Cor `#RRGGBB`.
    pub color: &'static str,
    /// Comando.
    pub cmd: BoardCmd,
}

/// O que uma barra deslizante controla.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum LevelTarget {
    /// Volume principal.
    Master,
    /// Microfone padrão.
    Mic,
    /// Dispositivo de áudio pelo identificador.
    Device(String),
    /// Volume de um aplicativo pela chave da sessão.
    App(String),
    /// Brilho de um monitor.
    Display(String),
    /// Ducking: ligado ou desligado e nível.
    Ducking { enabled: bool },
    /// Posição da música; guarda a duração em segundos.
    Seek { dur: u32 },
    /// Só leitura.
    None,
}

/// Uma linha de controle: rótulo, valor, texto e o que ela comanda.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BoardLevel {
    /// Nome da linha.
    pub label: String,
    /// Valor de 0 a 100.
    pub percent: u8,
    /// Texto à direita (`"65%"`, `"Mudo"`...).
    pub text: String,
    /// O ícone da esquerda silencia ou liga.
    pub mutable: bool,
    /// Está silenciada ou desligada.
    pub muted: bool,
    /// O que ela comanda.
    pub target: LevelTarget,
}

/// Linhas de controle que cabem em um cartão deste tamanho.
///
/// # Parâmetros
/// - `h`: linhas ocupadas na grade 4×3 (entrada).
#[must_use]
pub fn esp32_level_capacity(h: u8) -> usize {
    match h {
        0 | 1 => 1,
        2 => 3,
        _ => 5,
    }
}

fn key(label: &str, on: bool, color: &'static str, cmd: BoardCmd) -> BoardKey {
    BoardKey { label: clamp_text(label, 14), on, color, cmd }
}

fn deck(label: &str, color: &'static str, cmd: GadgetsDeckCommandV1) -> BoardKey {
    key(label, false, color, BoardCmd::Deck(cmd))
}

/// Teclas que aparecem no cartão: as que cabem no tamanho do bloco, com a tecla ligada sempre à vista.
///
/// A posição tocada na placa é contada dentro desta lista, por isso o PC usa a mesma função para desenhar e para
/// achar o comando.
///
/// # Parâmetros
/// - `w`: bloco do layout da placa (entrada).
/// - `system`, `signals`: dados ao vivo do PC (entrada).
#[must_use]
pub fn board_keys_for(
    w: &GadgetsWidgetPlacementV1,
    system: &GadgetsSystemTelemetryV1,
    signals: &GadgetsLiveSignalsV1,
) -> Option<Vec<BoardKey>> {
    let mut keys = all_board_keys(w, system, signals)?;
    let (_, capacity) = crate::esp32_board::esp32_key_layout(w.w, w.h);
    if keys.len() > capacity {
        // Sem espaço para todas: começa de modo que a primeira tecla ligada apareça.
        let first_on = keys.iter().position(|k| k.on).unwrap_or(0);
        let start = (first_on + 1).saturating_sub(capacity);
        keys = keys.split_off(start);
        keys.truncate(capacity);
    }
    Some(keys)
}

/// Todas as teclas de um widget de comandos, sem corte por tamanho.
fn all_board_keys(
    w: &GadgetsWidgetPlacementV1,
    system: &GadgetsSystemTelemetryV1,
    signals: &GadgetsLiveSignalsV1,
) -> Option<Vec<BoardKey>> {
    let audio = &system.audio;
    let fixed = |list: &[(&str, &str)], color: &'static str, make: &dyn Fn(&str) -> GadgetsDeckCommandV1| {
        list.iter().map(|(id, label)| deck(label, color, make(id))).collect::<Vec<_>>()
    };
    Some(match w.widget_type.as_str() {
        "power-plans" => system
            .power_plans
            .iter()
            .map(|p| key(&p.name, p.active, AMBER, BoardCmd::PowerPlan(p.guid.clone())))
            .collect(),
        "audio-profiles" => {
            let current = if audio.active_profile_id.is_empty() { "balanced" } else { audio.active_profile_id.as_str() };
            [("balanced", "Equilibrado"), ("call_focus", "Chamadas"), ("music_hi", "Música"), ("silent_night", "Noturno")]
                .iter()
                .map(|(id, label)| {
                    key(label, *id == current, BLUE, BoardCmd::Audio(GadgetsAudioControlCommandV1::ApplyAudioProfile {
                        profile_id: (*id).to_owned(),
                    }))
                })
                .collect()
        }
        "display-profiles" => fixed(
            &[("night", "Noite 25%"), ("reading", "Leitura 50%"), ("work", "Trabalho 80%"), ("bright", "Claro 100%")],
            AMBER,
            &|id| GadgetsDeckCommandV1::DisplayScene { scene_id: id.to_owned() },
        ),
        "desktops" => fixed(
            &[("prev", "Anterior"), ("next", "Próxima"), ("new", "Nova área"), ("taskview", "Visão geral")],
            BLUE,
            &|id| GadgetsDeckCommandV1::DesktopAction { action: id.to_owned() },
        ),
        "window-layouts" => fixed(
            &[
                ("left", "Esq. 50%"),
                ("right", "Dir. 50%"),
                ("max", "Maximizar"),
                ("center", "Centro"),
                ("top_left", "Sup. esq."),
                ("top_right", "Sup. dir."),
            ],
            MINT,
            &|id| GadgetsDeckCommandV1::WindowLayout { preset: id.to_owned() },
        ),
        "presentation" => fixed(
            &[("prev", "Slide ant."), ("next", "Próximo"), ("start", "Iniciar"), ("blank", "Tela escura"), ("end", "Sair")],
            AMBER,
            &|id| GadgetsDeckCommandV1::Presentation { action: id.to_owned() },
        ),
        "soundboard" => fixed(
            &[
                ("chime", "Sino"),
                ("bell", "Chamada"),
                ("success", "Vitória"),
                ("alert", "Alerta"),
                ("fanfare", "Fanfarra"),
                ("click", "Clique"),
            ],
            VIOLET,
            &|id| GadgetsDeckCommandV1::SoundCue { cue_id: id.to_owned() },
        ),
        "app-console" => fixed(
            &[
                ("palette", "Paleta"),
                ("save", "Salvar"),
                ("find", "Buscar"),
                ("term", "Terminal"),
                ("prev_tab", "Aba ant."),
                ("next_tab", "Próx. aba"),
                ("zoom_out", "Zoom -"),
                ("zoom_in", "Zoom +"),
            ],
            BLUE,
            &|id| GadgetsDeckCommandV1::AppConsoleKey { action_id: id.to_owned() },
        ),
        "media-modes" => {
            let mode = |id: &str| BoardCmd::Deck(GadgetsDeckCommandV1::MediaMode { mode: id.to_owned() });
            vec![
                key("Aleatório", signals.music_shuffle == Some(true), VIOLET, mode("shuffle_toggle")),
                key("Repetir", !matches!(signals.music_repeat.as_str(), "" | "none"), VIOLET, mode("repeat_cycle")),
                key("Player", false, VIOLET, mode("source_next")),
            ]
        }
        "media-sleep" => {
            let sleep = |minutes: u16| BoardCmd::Deck(GadgetsDeckCommandV1::MediaSleepTimer { minutes });
            let active = signals.music_sleep_remaining_sec.is_some();
            vec![
                key("15 min", false, VIOLET, sleep(15)),
                key("30 min", false, VIOLET, sleep(30)),
                key("60 min", false, VIOLET, sleep(60)),
                key("Parar", active, RED, sleep(0)),
            ]
        }
        "media-sources" => signals
            .media_sessions
            .iter()
            .map(|s| {
                let name = if s.app_name.is_empty() { &s.provider } else { &s.app_name };
                key(name, s.selected, VIOLET, BoardCmd::Deck(GadgetsDeckCommandV1::MediaSelectSource {
                    source_id: s.id.clone(),
                }))
            })
            .collect(),
        "media-remote" => vec![
            key("Anterior", false, VIOLET, BoardCmd::Media("prev")),
            key(
                if signals.music_playing { "Pausar" } else { "Tocar" },
                signals.music_playing,
                VIOLET,
                BoardCmd::Media("playpause"),
            ),
            key("Parar", false, VIOLET, BoardCmd::Media("pause")),
            key("Próxima", false, VIOLET, BoardCmd::Media("next")),
        ],
        "task-runner" | "dev-servers" => {
            let servers = w.widget_type == "dev-servers";
            system
                .dev_tasks
                .iter()
                .filter(|t| (t.kind == "server") == servers)
                .map(|t| {
                    let running = t.active || t.status == "running";
                    let op = if servers { if running { "stop" } else { "start" } } else { "run" };
                    key(&t.label, running, if servers { GREEN } else { BLUE }, BoardCmd::Deck(
                        GadgetsDeckCommandV1::DevTaskAction { task_id: t.id.clone(), op: op.to_owned() },
                    ))
                })
                .collect()
        }
        "panic-mute" => {
            let both = audio.master_muted && (!audio.mic_available || audio.mic_muted);
            vec![key(
                if both { "Restaurar som" } else { "Silenciar tudo" },
                both,
                RED,
                BoardCmd::Audio(GadgetsAudioControlCommandV1::PanicMute { muted: !both }),
            )]
        }
        "push-to-talk" => vec![key(
            if audio.push_to_talk_active { "Falando" } else { "Falar" },
            audio.push_to_talk_active,
            RED,
            BoardCmd::Audio(GadgetsAudioControlCommandV1::PushToTalk { active: !audio.push_to_talk_active }),
        )],
        "audio-routing" => {
            let route = |mode: &str, session: Option<&str>| {
                BoardCmd::Audio(GadgetsAudioControlCommandV1::SetAppRouting {
                    mode: mode.to_owned(),
                    session_key: session.map(str::to_owned),
                })
            };
            let mut keys = vec![key("Normal", audio.app_routing_mode == "normal" || audio.app_routing_mode.is_empty(), BLUE, route("normal", None))];
            keys.extend(audio.app_sessions.iter().take(7).map(|s| {
                let solo = audio.app_routing_mode == "solo" && audio.app_routing_target_key.as_deref() == Some(s.session_key.as_str());
                key(&s.app_name, solo, BLUE, route("solo", Some(&s.session_key)))
            }));
            keys
        }
        _ => return None,
    })
}

fn level(label: &str, percent: u8, text: String, target: LevelTarget, mutable: bool, muted: bool) -> BoardLevel {
    BoardLevel { label: clamp_text(label, 26), percent: percent.min(100), text, mutable, muted, target }
}

fn percent_text(percent: u8, muted: bool) -> String {
    if muted { "Mudo".to_owned() } else { format!("{percent}%") }
}

fn minutes_text(seconds: u32) -> String {
    format!("{}:{:02}", seconds / 60, seconds % 60)
}

/// Linhas de controle de um widget de barras, ou `None` quando o tipo não é desse tipo.
///
/// # Parâmetros
/// - `w`: bloco do layout da placa (entrada).
/// - `system`, `signals`: dados ao vivo do PC (entrada).
#[must_use]
pub fn board_levels_for(
    w: &GadgetsWidgetPlacementV1,
    system: &GadgetsSystemTelemetryV1,
    signals: &GadgetsLiveSignalsV1,
) -> Option<Vec<BoardLevel>> {
    let audio = &system.audio;
    Some(match w.widget_type.as_str() {
        "audio-mixer" | "app-volume" => audio
            .app_sessions
            .iter()
            .map(|s| level(&s.app_name, s.volume_percent, percent_text(s.volume_percent, s.muted),
                LevelTarget::App(s.session_key.clone()), true, s.muted))
            .collect(),
        "audio-outputs" | "audio-inputs" => {
            let list = if w.widget_type == "audio-outputs" { &audio.outputs } else { &audio.inputs };
            list.iter()
                .map(|d| level(&d.name, d.volume_percent, percent_text(d.volume_percent, d.muted),
                    LevelTarget::Device(d.id.clone()), true, d.muted))
                .collect()
        }
        "device-volume" => {
            let wanted = w.options.get("device").map_or("", String::as_str);
            let picked = audio
                .outputs
                .iter()
                .find(|d| !wanted.is_empty() && (d.id == wanted || d.name == wanted))
                .or_else(|| audio.outputs.iter().find(|d| d.is_default))
                .or_else(|| audio.outputs.first());
            match picked {
                Some(d) => vec![level(&d.name, d.volume_percent, percent_text(d.volume_percent, d.muted),
                    LevelTarget::Device(d.id.clone()), true, d.muted)],
                None => vec![level(
                    if audio.default_output_name.is_empty() { "Saída padrão" } else { &audio.default_output_name },
                    audio.master_volume_percent,
                    percent_text(audio.master_volume_percent, audio.master_muted),
                    LevelTarget::Master,
                    true,
                    audio.master_muted,
                )],
            }
        }
        "microphone" => vec![level(
            if audio.default_input_name.is_empty() { "Microfone" } else { &audio.default_input_name },
            audio.mic_volume_percent,
            if audio.mic_in_use && !audio.mic_muted { "Em uso".to_owned() } else { percent_text(audio.mic_volume_percent, audio.mic_muted) },
            if audio.mic_available { LevelTarget::Mic } else { LevelTarget::None },
            audio.mic_available,
            audio.mic_muted,
        )],
        "brightness" => system
            .displays
            .iter()
            .map(|d| level(&d.name, d.brightness_percent,
                if d.supports_control { format!("{}%", d.brightness_percent) } else { "Leitura".to_owned() },
                if d.supports_control { LevelTarget::Display(d.monitor_id.clone()) } else { LevelTarget::None },
                false, false))
            .collect(),
        "audio-ducking" => vec![level(
            "Ducking",
            audio.ducking_level_percent,
            if audio.ducking_enabled { format!("{}%", audio.ducking_level_percent) } else { "Desligado".to_owned() },
            LevelTarget::Ducking { enabled: audio.ducking_enabled },
            true,
            !audio.ducking_enabled,
        )],
        "media-seek" => {
            let dur = signals.music_dur_sec.unwrap_or(0);
            let pos = signals.music_pos_sec.unwrap_or(0).min(dur);
            vec![level(
                if signals.music_title.is_empty() { "Posição" } else { &signals.music_title },
                if dur == 0 { 0 } else { percent_of(u64::from(pos), u64::from(dur)) },
                if dur == 0 { "--".to_owned() } else { format!("{}/{}", minutes_text(pos), minutes_text(dur)) },
                if dur > 0 && signals.music_can_seek { LevelTarget::Seek { dur } } else { LevelTarget::None },
                false,
                false,
            )]
        }
        _ => return None,
    })
}

fn key_rows(keys: &[BoardKey], cap: usize) -> Vec<Row> {
    keys.iter()
        .take(cap)
        .map(|k| Row { label: clamp_text(&k.label, 20), value: i32::from(k.on), text: k.color.to_owned(), ..Row::default() })
        .collect()
}

fn level_rows(levels: &[BoardLevel], cap: usize) -> Vec<Row> {
    levels
        .iter()
        .take(cap)
        .map(|l| {
            let flags = u8::from(l.mutable) | (u8::from(l.muted) << 1) | (u8::from(l.target == LevelTarget::None) << 2);
            Row { label: clamp_text(&l.label, 24), value: i32::from(l.percent), text: clamp_text(&l.text, 14), flags }
        })
        .collect()
}

/// Dias desde 1970-01-01 de uma data do calendário gregoriano.
fn days_from_civil(year: i32, month: u32, day: u32) -> i64 {
    let y = i64::from(if month <= 2 { year - 1 } else { year });
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let mp = i64::from((month + 9) % 12);
    let doy = (153 * mp + 2) / 5 + i64::from(day) - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

/// Minutos desde a meia-noite de `"HH:MM"`.
fn minutes_of(hhmm: &str) -> i64 {
    let mut parts = hhmm.split(':');
    let h: i64 = parts.next().and_then(|v| v.parse().ok()).unwrap_or(0);
    let m: i64 = parts.next().and_then(|v| v.parse().ok()).unwrap_or(0);
    h * 60 + m
}

/// Fase da lua: nome, porcentagem iluminada e idade em dias.
fn moon_phase(year: i32, month: u32, day: u32) -> (&'static str, u8, f64) {
    const CYCLE: f64 = 29.530_588;
    // Lua nova de referência: 6 de janeiro de 2000.
    let days = (days_from_civil(year, month, day) - days_from_civil(2000, 1, 6)) as f64;
    let age = days.rem_euclid(CYCLE);
    let lit = (1.0 - (std::f64::consts::TAU * age / CYCLE).cos()) / 2.0;
    let name = match age {
        a if a < 1.85 => "Lua nova",
        a if a < 5.54 => "Crescente",
        a if a < 9.23 => "Quarto cresc.",
        a if a < 12.92 => "Gibosa cresc.",
        a if a < 16.61 => "Lua cheia",
        a if a < 20.30 => "Gibosa ming.",
        a if a < 23.99 => "Quarto ming.",
        a if a < 27.68 => "Minguante",
        _ => "Lua nova",
    };
    (name, (lit * 100.0).round() as u8, age)
}

/// Linha atual da letra sincronizada.
fn current_lyric(signals: &GadgetsLiveSignalsV1) -> Option<&str> {
    let now_ms = u64::from(signals.music_pos_sec.unwrap_or(0)) * 1000;
    signals
        .lyrics_lines
        .iter()
        .rev()
        .find(|l| l.time_ms.is_some_and(|t| u64::from(t) <= now_ms) && !l.text.trim().is_empty())
        .map(|l| l.text.as_str())
}

/// Monta o cartão de um widget do Control Deck ou de leitura. Devolve `false` quando o tipo não é daqui.
///
/// # Parâmetros
/// - `w`: bloco do layout da placa (entrada).
/// - `signals`, `system`: dados ao vivo do PC (entrada).
/// - `feed`: notificações, valor enviado e regras (entrada).
/// - `hhmm`: hora local `"HH:MM"` (entrada).
/// - `card`: cartão a preencher, já com o título do bloco (saída).
pub(crate) fn deck_card(
    w: &GadgetsWidgetPlacementV1,
    signals: &GadgetsLiveSignalsV1,
    system: &GadgetsSystemTelemetryV1,
    feed: &BoardFeed,
    hhmm: &str,
    card: &mut BoardCard,
) -> bool {
    if let Some(keys) = board_keys_for(w, system, signals) {
        card.kind = "keys";
        card.value = if keys.is_empty() { "Nada para mostrar" } else { "" }.to_owned();
        card.rows = key_rows(&keys, keys.len());
        return true;
    }
    if let Some(levels) = board_levels_for(w, system, signals) {
        card.kind = "levels";
        card.accent = match w.widget_type.as_str() {
            "microphone" => RED,
            "brightness" => AMBER,
            "media-seek" | "audio-ducking" => VIOLET,
            _ => MINT,
        };
        card.value = if levels.is_empty() { "Nada para mostrar" } else { "" }.to_owned();
        card.rows = level_rows(&levels, esp32_level_capacity(w.h));
        return true;
    }
    let date = parse_date(&signals.local_date);
    match w.widget_type.as_str() {
        "gauge" => {
            let hint = format!("{} {} {} {}", w.id, w.title, w.sub, w.options.get("metric").map_or("", String::as_str))
                .to_ascii_lowercase();
            let metric = if hint.contains("gpu") { "gpu" } else if hint.contains("ram") || hint.contains("mem") { "ram" }
                else if hint.contains("bat") { "battery" } else { "cpu" };
            metric_card(card, metric, system, w.w);
            card.samples.clear();
        }
        "battery" | "batteries" | "chargecare" => {
            metric_card(card, "battery", system, w.w);
            card.sub = if system.battery_present {
                if system.battery_charging { "Carregando" } else { "Em bateria" }
            } else {
                "Desktop na tomada"
            }
            .to_owned();
        }
        "topprocs" | "processes" => {
            card.kind = "list";
            card.icon = "cpu".to_owned();
            card.label = "PROCESSOS".to_owned();
            card.value = format!("CPU {}%", system.cpu_percent);
            card.sub = format!("Memória {}%", system.memory_used_percent);
            card.rows = system
                .top_processes
                .iter()
                .take(MAX_ROWS)
                .map(|p| Row {
                    label: clamp_text(&p.name, 26),
                    text: format!("{},{}%", p.cpu_percent_tenths / 10, p.cpu_percent_tenths % 10),
                    ..Row::default()
                })
                .collect();
            card.live = true;
        }
        "audio-meter" | "spectrum" => {
            card.kind = "chart";
            card.icon = "eq".to_owned();
            card.label = "ÁUDIO".to_owned();
            card.value = format!("L {} · R {}", system.audio.left_peak_percent, system.audio.right_peak_percent);
            card.sub = clamp_text(&system.audio.default_output_name, 40);
            card.samples = samples_of(&system.audio.peak_history);
            card.live = true;
        }
        "audio-balance" => {
            card.kind = "meters";
            card.label = "BALANÇO".to_owned();
            card.value = "Canais L e R".to_owned();
            card.rows = vec![
                Row { label: "L".to_owned(), value: i32::from(system.audio.left_peak_percent), ..Row::default() },
                Row { label: "R".to_owned(), value: i32::from(system.audio.right_peak_percent), ..Row::default() },
            ];
        }
        "push" => {
            card.kind = "info";
            if let Some((key, value, sub)) = &feed.push {
                card.label = clamp_text(&format!("PUSH · {key}").to_uppercase(), 32);
                card.value = clamp_text(value, 48);
                card.sub = clamp_text(sub, 48);
            } else {
                card.label = "VALOR ENVIADO".to_owned();
                card.value = "--".to_owned();
                card.sub = "Aguardando o envio".to_owned();
            }
        }
        "inbox" => {
            card.kind = "list";
            card.icon = "note".to_owned();
            card.label = "NOTIFICAÇÕES".to_owned();
            card.value = match feed.notifications.len() {
                0 => "Nenhuma".to_owned(),
                1 => "1 aviso".to_owned(),
                n => format!("{n} avisos"),
            };
            card.rows = feed
                .notifications
                .iter()
                .take(MAX_ROWS)
                .map(|(title, text, _)| Row { label: clamp_text(&format!("{title} · {text}"), 30), ..Row::default() })
                .collect();
        }
        "github" => {
            let g = &signals.github_summary;
            card.kind = "list";
            card.icon = "library".to_owned();
            card.label = "GITHUB".to_owned();
            card.value = if g.status == "ready" || g.status == "ok" {
                format!("{} para revisar", g.review_requested_count)
            } else if g.status_note.is_empty() {
                "Sem dados".to_owned()
            } else {
                clamp_text(&g.status_note, 40)
            };
            card.sub = format!("{} PRs abertos · {} avisos", g.open_prs_count, g.unread_notifications);
            card.rows = g
                .review_requests
                .iter()
                .chain(g.my_prs.iter())
                .take(MAX_ROWS)
                .map(|p| Row {
                    label: clamp_text(&format!("#{} {}", p.number, p.title), 28),
                    text: clamp_text(&p.ci_label, 14),
                    ..Row::default()
                })
                .collect();
        }
        "rules" => {
            card.kind = "info";
            card.label = "REGRAS AO VIVO".to_owned();
            card.value = feed.rules_live.to_string();
            card.sub = "Regras valendo agora".to_owned();
        }
        "onair" => {
            let on = system.audio.mic_in_use;
            card.kind = "info";
            card.icon = if on { "eq" } else { "dot" }.to_owned();
            card.label = "NO AR".to_owned();
            card.value = if on { "ON AIR" } else { "LIVRE" }.to_owned();
            card.sub = clamp_text(&system.audio.default_input_name, 40);
            card.live = on;
        }
        "lyrics" => {
            card.kind = "info";
            card.icon = "note".to_owned();
            card.label = clamp_text(&if signals.music_title.is_empty() { "LETRAS".to_owned() } else { signals.music_title.to_uppercase() }, 32);
            card.live = signals.music_playing;
            if let Some(line) = current_lyric(signals) {
                card.value = clamp_text(line, 60);
            } else {
                card.value = match signals.lyrics_status.as_str() {
                    "searching" => "Buscando a letra…",
                    "instrumental" => "Faixa instrumental",
                    "unavailable" => "Letra indisponível",
                    _ => "Toque uma música no PC",
                }
                .to_owned();
            }
        }
        "sun" => {
            card.kind = "info";
            card.icon = "clear_day".to_owned();
            card.label = "SOL E LUA".to_owned();
            card.value = if signals.weather_sunrise_label.is_empty() || signals.weather_sunset_label.is_empty() {
                "Horários indisponíveis".to_owned()
            } else {
                format!("{} – {}", signals.weather_sunrise_label, signals.weather_sunset_label)
            };
            let mut details = Vec::new();
            if w.options.get("showMoon").is_none_or(|v| v != "false") {
                if let Some((y, m, d)) = date {
                    let (name, _, _) = moon_phase(y, m, d);
                    details.push(name.to_owned());
                }
            }
            if let Some(uv) = signals.weather_uv_index_max_tenths {
                details.push(format!("UV {}.{}", uv / 10, uv % 10).replace('.', ","));
            }
            card.sub = details.join(" · ");
            if w.options.get("showDaylight").is_none_or(|v| v != "false")
                && !matches!(signals.weather_daylight_label.as_str(), "" | "—")
            {
                card.extra = format!("Luz do dia {}", signals.weather_daylight_label);
                if card.sub.is_empty() {
                    card.sub = std::mem::take(&mut card.extra);
                }
            }
        }
        "moon" => {
            if let Some((y, m, d)) = date {
                let (name, lit, age) = moon_phase(y, m, d);
                card.kind = "info";
                card.icon = "clear_night".to_owned();
                card.label = "LUA".to_owned();
                card.value = name.to_owned();
                card.sub = format!("{lit}% iluminada · {} dias", age.round() as u32);
            }
        }
        "progress" => {
            if let Some((y, m, d)) = date {
                let now = minutes_of(hhmm);
                let day = now * 100 / 1440;
                let wd = i64::from((weekday(y, m, d) + 6) % 7);
                let week = (wd * 1440 + now) * 100 / (7 * 1440);
                let dim = i64::from(days_in_month(y, m));
                let month = ((i64::from(d) - 1) * 1440 + now) * 100 / (dim * 1440);
                let ordinal = days_from_civil(y, m, d) - days_from_civil(y, 1, 1);
                let leap = days_from_civil(y + 1, 1, 1) - days_from_civil(y, 1, 1);
                let year = (ordinal * 1440 + now) * 100 / (leap * 1440);
                card.kind = "meters";
                card.label = "PROGRESSO".to_owned();
                card.value = "Dia, semana, mês e ano".to_owned();
                let show_year = w.options.get("showYear").map_or(true, |v| v != "false");
                let mut rows = vec![("Dia", day), ("Sem.", week), ("Mês", month)];
                if show_year {
                    rows.push(("Ano", year));
                }
                card.rows = rows
                    .into_iter()
                    .map(|(label, value)| Row { label: label.to_owned(), value: value.clamp(0, 100) as i32, ..Row::default() })
                    .collect();
            }
        }
        "countdown" => {
            card.kind = "info";
            card.icon = "clock".to_owned();
            let label = w.options.get("label").map_or("", String::as_str);
            card.label = clamp_text(&if label.is_empty() { "CONTAGEM".to_owned() } else { label.to_uppercase() }, 32);
            let target = w.options.get("target").map_or("", String::as_str);
            let (day, time) = target.split_once(' ').unwrap_or((target, "00:00"));
            if let (Some((ty, tm, td)), Some((y, m, d))) = (parse_date(day), date) {
                let left = (days_from_civil(ty, tm, td) - days_from_civil(y, m, d)) * 1440 + minutes_of(time) - minutes_of(hhmm);
                if left <= 0 {
                    card.value = "Chegou!".to_owned();
                } else if left >= 1440 {
                    let days = left / 1440;
                    card.value = format!("{days} {}", if days == 1 { "dia" } else { "dias" });
                    card.sub = if w.options.get("showHours").map_or(true, |v| v != "false") {
                        format!("e {}h{:02}", (left % 1440) / 60, left % 60)
                    } else {
                        String::new()
                    };
                } else {
                    card.value = format!("{}h{:02}", left / 60, left % 60);
                    card.live = true;
                }
            } else {
                card.value = "Defina a data".to_owned();
            }
        }
        "note" | "label" => {
            card.kind = "info";
            card.label = if w.widget_type == "note" { "NOTA" } else { "" }.to_owned();
            let text = w.options.get("text").map_or("", String::as_str);
            card.value = clamp_text(&text.replace('\n', " "), 60);
        }
        "checklist" => {
            card.kind = "info";
            card.icon = "focus".to_owned();
            card.label = clamp_text(w.options.get("title").filter(|title| !title.trim().is_empty()).map_or("TAREFAS", String::as_str), 32);
            let (done, total) = signals.board_checklists.get(&w.id).copied().unwrap_or_default();
            card.value = format!("{done}/{total}");
            card.sub = "Acompanhe no Painel".to_owned();
            card.percent = (total > 0).then(|| percent_of(done as u64, total as u64));
        }
        "wordclock" => {
            card.kind = "info";
            card.icon = "clock".to_owned();
            card.label = "HORA POR EXTENSO".to_owned();
            let total = minutes_of(hhmm);
            // Arredonda para o múltiplo de 5 minutos mais próximo, como o catálogo promete.
            let rounded = (total + 2) / 5 * 5 % 1440;
            let (hour, minute) = (rounded / 60, rounded % 60);
            let name_of = |h: i64| match h % 12 {
                0 => if h % 24 == 0 { "meia-noite" } else { "meio-dia" },
                1 => "uma", 2 => "duas", 3 => "três", 4 => "quatro", 5 => "cinco", 6 => "seis",
                7 => "sete", 8 => "oito", 9 => "nove", 10 => "dez", _ => "onze",
            };
            let minutes_of_name = |m: i64| match m {
                5 => "cinco", 10 => "dez", 15 => "quinze", 20 => "vinte", 25 => "vinte e cinco", 30 => "meia",
                _ => "",
            };
            // Até a meia hora: "dez e quinze"; depois: "onze menos vinte" (hora seguinte menos o que falta).
            let spoken = if minute == 0 {
                if hour % 12 == 0 { name_of(hour).to_owned() } else { format!("{} em ponto", name_of(hour)) }
            } else if minute <= 30 {
                format!("{} e {}", name_of(hour), minutes_of_name(minute))
            } else {
                format!("{} menos {}", name_of(hour + 1), minutes_of_name(60 - minute))
            };
            card.value = clamp_text(&spoken, 48);
            if w.options.get("showPeriod").map_or(true, |v| v != "false") {
                let period = match total / 60 { 0..=5 => "Madrugada", 6..=11 => "Manhã", 12..=17 => "Tarde", _ => "Noite" };
                card.sub = period.to_owned();
            }
        }
        "quote" => {
            const DEFAULT_QUOTES: [&str; 3] = [
                "Um passo de cada vez.",
                "Faça espaço para o que importa.",
                "Uma pausa também faz parte.",
            ];
            card.kind = "info";
            card.icon = "dot".to_owned();
            let custom: Vec<&str> = w
                .options
                .get("quotes")
                .map_or("", String::as_str)
                .lines()
                .map(str::trim)
                .filter(|l| !l.is_empty())
                .collect();
            let lines = if custom.is_empty() { &DEFAULT_QUOTES[..] } else { &custom };
            // Usa os minutos da data local para manter a rotação quando o intervalo atravessa a meia-noite.
            let step = w.options.get("minutes").and_then(|v| v.trim().parse::<i64>().ok()).unwrap_or(30).clamp(1, 1440);
            let elapsed = date.map_or(0, |(y, m, d)| days_from_civil(y, m, d)) * 1440 + minutes_of(hhmm);
            let slot = elapsed.div_euclid(step);
            let line = lines[slot.rem_euclid(lines.len() as i64) as usize];
            let (text, author) = line.split_once(" — ").unwrap_or((line, ""));
            card.label = "FRASE".to_owned();
            card.value = clamp_text(text, 60);
            card.sub = clamp_text(author, 48);
        }
        "companion" => {
            card.kind = "info";
            card.icon = "dot".to_owned();
            card.label = "COMPANION TOKIBI".to_owned();
            card.value = if signals.companion_badge.is_empty() { "Pronto".to_owned() } else { clamp_text(&signals.companion_badge, 48) };
            card.sub = format!("Ritual {}/{} · Commits {}", signals.ritual_done, signals.ritual_total, signals.dev_commits_today);
        }
        "analog" => {
            card.kind = "time";
            card.icon = "clock".to_owned();
            let label = w.options.get("label").map_or("", String::as_str);
            card.label = if label.is_empty() { "RELÓGIO".to_owned() } else { clamp_text(&label.to_uppercase(), 32) };
            card.value = hhmm.to_owned();
            if let Some((y, m, d)) = date {
                card.sub = format!("{}, {d}", clamp_text(WEEKDAYS[weekday(y, m, d) as usize], 3));
            }
            card.live = true;
        }
        _ => return false,
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokibi_contracts::gadgets_hub::{GadgetsAudioSessionV1, GadgetsPowerPlanV1};

    fn block(kind: &str, w: u8, h: u8) -> GadgetsWidgetPlacementV1 {
        GadgetsWidgetPlacementV1 {
            id: "b1".to_owned(),
            widget_type: kind.to_owned(),
            title: kind.to_owned(),
            sub: String::new(),
            col: 0,
            row: 0,
            w,
            h,
            options: Default::default(),
        }
    }

    #[test]
    fn data_civil_confere() {
        assert_eq!(days_from_civil(1970, 1, 1), 0);
        assert_eq!(days_from_civil(2000, 1, 6), 10_962);
        assert_eq!(days_from_civil(2026, 12, 17) - days_from_civil(2026, 12, 1), 16);
    }

    #[test]
    fn lua_cheia_de_2000() {
        // A lua cheia de 21 de janeiro de 2000 fica perto de 100% iluminada.
        let (name, lit, _) = moon_phase(2000, 1, 21);
        assert_eq!(name, "Lua cheia");
        assert!(lit >= 97);
        assert_eq!(moon_phase(2000, 1, 6).0, "Lua nova");
    }

    #[test]
    /// Confere a seleção de frases próprias e a lista padrão na leitura da placa.
    fn frase_gira_no_intervalo_e_preserva_autor() {
        let mut w = block("quote", 3, 2);
        let mut signals = GadgetsLiveSignalsV1::default();
        let system = GadgetsSystemTelemetryV1::default();
        let feed = BoardFeed::default();
        let mut card = BoardCard::default();
        assert!(deck_card(&w, &signals, &system, &feed, "00:00", &mut card));
        assert_eq!(card.value, "Um passo de cada vez.");
        w.options.insert("quotes".to_owned(), "Uma\nDuas — Autor".to_owned());
        w.options.insert("minutes".to_owned(), "10".to_owned());
        assert!(deck_card(&w, &signals, &system, &feed, "00:10", &mut card));
        assert_eq!(card.value, "Duas");
        assert_eq!(card.sub, "Autor");
        w.options.insert("minutes".to_owned(), "1440".to_owned());
        signals.local_date = "1970-01-02".to_owned();
        assert!(deck_card(&w, &signals, &system, &feed, "00:00", &mut card));
        assert_eq!(card.value, "Duas");
    }

    #[test]
    fn teclas_de_energia_marcam_o_plano_ativo() {
        let mut system = GadgetsSystemTelemetryV1::default();
        system.power_plans = vec![
            GadgetsPowerPlanV1 { guid: "a".to_owned(), name: "Equilibrado".to_owned(), active: false },
            GadgetsPowerPlanV1 { guid: "b".to_owned(), name: "Alto desempenho".to_owned(), active: true },
        ];
        let keys = board_keys_for(&block("power-plans", 2, 1), &system, &GadgetsLiveSignalsV1::default()).unwrap();
        assert_eq!(keys.len(), 2);
        assert!(!keys[0].on && keys[1].on);
        assert_eq!(keys[1].cmd, BoardCmd::PowerPlan("b".to_owned()));
    }

    #[test]
    fn mixer_vira_linhas_com_mudo() {
        let mut system = GadgetsSystemTelemetryV1::default();
        system.audio.app_sessions = vec![GadgetsAudioSessionV1 {
            session_key: "k1".to_owned(),
            app_name: "Spotify".to_owned(),
            volume_percent: 40,
            muted: true,
            active: true,
            peak_percent: 0,
        }];
        let levels = board_levels_for(&block("audio-mixer", 2, 2), &system, &GadgetsLiveSignalsV1::default()).unwrap();
        assert_eq!(levels[0].target, LevelTarget::App("k1".to_owned()));
        assert!(levels[0].mutable && levels[0].muted);
        assert_eq!(levels[0].text, "Mudo");
        let rows = level_rows(&levels, 3);
        assert_eq!(rows[0].flags, 0b011);
    }

    #[test]
    fn capacidade_de_linhas_cresce_com_a_altura() {
        assert_eq!((esp32_level_capacity(1), esp32_level_capacity(2), esp32_level_capacity(3)), (1, 3, 5));
    }

    #[test]
    fn contagem_regressiva_usa_dias() {
        let mut w = block("countdown", 2, 1);
        w.options.insert("target".to_owned(), "2026-12-25 00:00".to_owned());
        let mut signals = GadgetsLiveSignalsV1::default();
        signals.local_date = "2026-12-17".to_owned();
        let mut card = BoardCard::default();
        assert!(deck_card(&w, &signals, &GadgetsSystemTelemetryV1::default(), &BoardFeed::default(), "12:00", &mut card));
        assert_eq!(card.value, "7 dias");
    }

    #[test]
    fn json_da_placa_leva_teclas_barras_e_cor() {
        let mut system = GadgetsSystemTelemetryV1::default();
        system.audio.app_sessions = vec![GadgetsAudioSessionV1 {
            session_key: "k1".to_owned(),
            app_name: "Spotify".to_owned(),
            volume_percent: 40,
            muted: false,
            active: true,
            peak_percent: 0,
        }];
        system.audio.mic_available = true;
        let mut mixer = block("audio-mixer", 2, 2);
        mixer.col = 0;
        let mut mic = block("microphone", 2, 1);
        mic.col = 2;
        let mut modes = block("media-modes", 2, 1);
        modes.col = 2;
        modes.row = 1;
        let page = tokibi_contracts::gadgets_hub::GadgetsPageV1 {
            id: "p".to_owned(),
            name: "P".to_owned(),
            icon: String::new(),
            shown: true,
            idle_return: "default".to_owned(),
            companion_mode: Default::default(),
            widgets: Vec::new(),
            board_widgets: vec![mixer, mic, modes],
        };
        // Sem os detalhes ricos o JSON ainda leva as teclas e as barras.
        let json = crate::esp32_board::board_json_for_esp32(
            &page,
            &GadgetsLiveSignalsV1::default(),
            &system,
            "12:00",
            false,
            &[],
            false,
        );
        assert!(json.contains("\"k\":\"levels\""), "{json}");
        assert!(json.contains("[\"Spotify\",40,\"40%\",1]"), "{json}");
        assert!(json.contains("\"z\":\"#2EE0B6\""), "{json}");
        assert!(json.contains("[\"Aleatório\",0,\"#B280FF\"]"), "{json}");
        assert!(json.contains("\"z\":\"#E84A58\""), "{json}");
        assert!(json.len() < 8192);
    }

    #[test]
    fn tecla_ligada_aparece_mesmo_sem_espaco() {
        let mut system = GadgetsSystemTelemetryV1::default();
        system.power_plans = ["a", "b", "c"]
            .iter()
            .map(|g| GadgetsPowerPlanV1 { guid: (*g).to_owned(), name: g.to_uppercase(), active: *g == "c" })
            .collect();
        // Cartão 1×1 só tem uma tecla: precisa ser a do plano ativo, e o toque 0 liga esse plano.
        let keys = board_keys_for(&block("power-plans", 1, 1), &system, &GadgetsLiveSignalsV1::default()).unwrap();
        assert_eq!(keys.len(), 1);
        assert!(keys[0].on);
        assert_eq!(keys[0].cmd, BoardCmd::PowerPlan("c".to_owned()));
    }

    fn spoken(hhmm: &str) -> String {
        let mut card = BoardCard::default();
        let mut signals = GadgetsLiveSignalsV1::default();
        signals.local_date = "2026-12-17".to_owned();
        assert!(deck_card(&block("wordclock", 2, 1), &signals, &GadgetsSystemTelemetryV1::default(), &BoardFeed::default(), hhmm, &mut card));
        card.value
    }

    #[test]
    fn hora_por_extenso_em_portugues() {
        assert_eq!(spoken("10:15"), "dez e quinze");
        assert_eq!(spoken("10:30"), "dez e meia");
        assert_eq!(spoken("17:56"), "seis menos cinco");
        assert_eq!(spoken("06:00"), "seis em ponto");
        assert_eq!(spoken("12:02"), "meio-dia");
        assert_eq!(spoken("23:58"), "meia-noite");
        assert_eq!(spoken("23:40"), "meia-noite menos vinte");
    }

    #[test]
    fn tipo_desconhecido_fica_de_fora() {
        let mut card = BoardCard::default();
        assert!(!deck_card(
            &block("obs", 1, 1),
            &GadgetsLiveSignalsV1::default(),
            &GadgetsSystemTelemetryV1::default(),
            &BoardFeed::default(),
            "12:00",
            &mut card
        ));
    }
}
