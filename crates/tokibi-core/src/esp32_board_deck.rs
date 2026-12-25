//! Cartões da placa `ESP32-S3` para os widgets do Control Deck e demais widgets do Mapa que o celular já mostra.
//!
//! Há três famílias: teclas (`keys`: cada toque roda um comando fixo do PC), barras (`levels`: arrastar muda
//! um volume, brilho ou posição) e cartões só de leitura. Quem decide o que cada toque faz é o PC: a placa só
//! diz a posição tocada, e o mesmo vetor que desenha o cartão é usado para achar o comando.

use tokibi_contracts::gadgets_hub::{
    GadgetsAudioControlCommandV1, GadgetsAudioEndpointV1, GadgetsDeckCommandV1, GadgetsLiveSignalsV1,
    GadgetsSystemTelemetryV1, GadgetsWidgetPlacementV1,
};

use crate::pc_cards::{chosen_ids, chosen_services, pc_board_keys, pc_note, script_status, service_status};
use crate::obs_cards::{obs_activity, obs_board_keys, obs_note};
use crate::calendar_feeds::{card_events, event_countdown, next_event};
use crate::call_cards::{call_board_keys, discord_note};
use crate::tool_cards::{card_containers, chosen_workflows, tool_board_keys, tool_note, workflow_status};
use crate::deck_lists::{brightness_level, deck_items};
use crate::device_cards::{chosen_entities, device_board_keys, device_note, ha_text};
use crate::music_cards::{card_playlists, card_tracks, music_board_keys, music_note, track_text};
use crate::steam_friends::{card_events as steam_events, card_friends, event_text as steam_event_text, friend_text, steam_note};
use crate::card_choices::{card_battery, card_pulls, notice_shown, CardPulls};
use crate::card_images::{image_art_id, image_for, image_note};
use crate::deck_board_link::BoardFeed;
use crate::esp32_board::{
    BoardCard, MAX_ROWS, Row, WEEKDAYS, board_metric, clamp_text, days_in_month, metric_card, parse_date, percent_of, samples_of,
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
    /// Marcar ou desmarcar uma tarefa do próprio cartão.
    Task { id: String, done: bool },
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
    /// Posição da música; guarda a duração em segundos e o player fixado no cartão.
    Seek { dur: u32, source: Option<String> },
    /// Entrada de áudio do OBS, com o cartão que autoriza o comando.
    Obs { widget_id: String, name: String },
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
    if w.widget_type == "checklist" {
        return task_keys(w, signals);
    }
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

/// Quantas tarefas do cartão estão feitas e quantas ele tem. `None` nos outros widgets.
pub(crate) fn task_count(w: &GadgetsWidgetPlacementV1, signals: &GadgetsLiveSignalsV1) -> Option<(usize, usize)> {
    let tasks = signals.board_checklists.get(&w.id).filter(|_| w.widget_type == "checklist")?;
    Some((tasks.iter().filter(|task| task.done).count(), tasks.len()))
}

/// Teclas de uma Lista de tarefas: tocar marca ou desmarca. `None` no bloco de uma célula, que mostra só a contagem.
///
/// Quando nem todas cabem, as pendentes têm preferência e a ordem da lista é mantida.
fn task_keys(w: &GadgetsWidgetPlacementV1, signals: &GadgetsLiveSignalsV1) -> Option<Vec<BoardKey>> {
    let (_, capacity) = crate::esp32_board::esp32_key_layout(w.w, w.h);
    let tasks = signals.board_checklists.get(&w.id)?;
    if capacity < 2 || tasks.is_empty() {
        return None;
    }
    let pending = tasks.iter().filter(|task| !task.done).count();
    let mut free = capacity.saturating_sub(pending);
    let visible = tasks.iter().filter(|task| {
        let shown = !task.done || free > 0;
        free -= usize::from(task.done && free > 0);
        shown
    });
    Some(
        visible
            .take(capacity)
            .map(|task| BoardKey {
                label: clamp_text(&task.title, 20),
                on: task.done,
                color: GREEN,
                cmd: BoardCmd::Task { id: task.id.clone(), done: !task.done },
            })
            .collect(),
    )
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
            let current = audio.active_profile_id.as_str();
            deck_items(w)?
                .into_iter()
                .map(|(name, id)| {
                    key(&name, id == current, BLUE, BoardCmd::Audio(GadgetsAudioControlCommandV1::ApplyAudioProfile { profile_id: id }))
                })
                .collect()
        }
        "display-profiles" => {
            let mut usable = system.displays.iter().filter(|item| item.supports_control).peekable();
            let first = usable.peek().map(|item| item.brightness_percent);
            // Só há uma cena em uso quando todas as telas estão no mesmo brilho.
            let current = first.filter(|level| usable.all(|item| item.brightness_percent == *level));
            deck_items(w)?
                .into_iter()
                .map(|(name, id)| {
                    let level = brightness_level(&id);
                    let on = current.is_some() && level == current;
                    // O nome é cortado antes do brilho, que diz o que a tecla faz.
                    let label = format!("{} {}%", clamp_text(&name, 9), level.unwrap_or_default());
                    key(&label, on, AMBER, BoardCmd::Deck(GadgetsDeckCommandV1::DisplayScene { scene_id: id }))
                })
                .collect()
        }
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
                ("bottom_left", "Inf. esq."),
                ("bottom_right", "Inf. dir."),
            ],
            MINT,
            &|id| GadgetsDeckCommandV1::WindowLayout { preset: id.to_owned() },
        ),
        "presentation" => fixed(
            &[("prev", "Slide ant."), ("next", "Próximo"), ("start", "Iniciar"), ("blank", "Tela escura"), ("end", "Sair"), ("current", "Slide atual")],
            AMBER,
            &|id| GadgetsDeckCommandV1::Presentation { action: id.to_owned() },
        ),
        "soundboard" => deck_items(w)?.into_iter().map(|(name, id)| deck(&name, VIOLET, GadgetsDeckCommandV1::SoundCue { cue_id: id })).collect(),
        "app-console" => {
            if option_text(w, "control") == "false" {
                return Some(Vec::new());
            }
            // Conjunto fixo: o toque é achado pela posição, que não pode mudar com o aplicativo em foco.
            let keys = [
                ("palette", "Paleta"),
                ("save", "Salvar"),
                ("find", "Buscar"),
                ("term", "Terminal"),
                ("prev_tab", "Aba ant."),
                ("next_tab", "Próx. aba"),
                ("zoom_out", "Zoom -"),
                ("zoom_in", "Zoom +"),
            ];
            let shown = if option_text(w, "dial") == "false" { &keys[..6] } else { &keys[..] };
            fixed(shown, BLUE, &|id| GadgetsDeckCommandV1::AppConsoleKey { action_id: id.to_owned() })
        }
        "media-modes" => {
            let Some(player) = media_player(w, signals) else {
                return Some(Vec::new());
            };
            let mut keys = Vec::new();
            if player.can_shuffle {
                keys.push(key("Aleatório", player.shuffle, VIOLET, media_cmd(&player, "shuffle_toggle")));
            }
            if player.can_repeat {
                let label = if player.repeat == "track" { "Repetir uma" } else { "Repetir" };
                keys.push(key(label, matches!(player.repeat.as_str(), "track" | "list"), VIOLET, media_cmd(&player, "repeat_cycle")));
            }
            keys
        }
        "media-sleep" => {
            let source = media_player(w, signals).and_then(|p| p.source);
            let sleep = |minutes: u16| {
                BoardCmd::Deck(GadgetsDeckCommandV1::MediaSleepTimer { minutes, source_id: source.clone() })
            };
            let mut keys = Vec::new();
            // Com o timer ligado, cancelar vem primeiro para caber também no cartão pequeno.
            if let Some(left) = signals.music_sleep_remaining_sec {
                keys.push(key(&format!("Parar {}m", left.div_ceil(60)), true, RED, sleep(0)));
            }
            keys.extend(sleep_minutes(w).into_iter().map(|m| key(&format!("{m} min"), false, VIOLET, sleep(m))));
            keys
        }
        "media-sources" => {
            let select = |id: &str| BoardCmd::Deck(GadgetsDeckCommandV1::MediaSelectSource { source_id: id.to_owned() });
            let mut keys: Vec<BoardKey> = signals
                .media_sessions
                .iter()
                .map(|s| {
                    let name = if s.app_name.is_empty() { &s.provider } else { &s.app_name };
                    key(name, s.selected, VIOLET, select(&s.id))
                })
                .collect();
            if signals.media_source_pinned {
                keys.push(key("Automático", false, VIOLET, select("auto")));
            }
            keys
        }
        "media-remote" => {
            let Some(player) = media_player(w, signals) else {
                return Some(Vec::new());
            };
            vec![
                key("Anterior", false, VIOLET, media_cmd(&player, "prev")),
                key(if player.playing { "Pausar" } else { "Tocar" }, player.playing, VIOLET, media_cmd(&player, "playpause")),
                key("Próxima", false, VIOLET, media_cmd(&player, "next")),
            ]
        }
        "task-runner" | "dev-servers" => {
            let servers = w.widget_type == "dev-servers";
            system
                .dev_tasks
                .iter()
                // O acesso local do Hub não pode ser desligado, então não vira tecla.
                .filter(|t| (t.kind == "server") == servers && t.id != "tokibi_hub_http")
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
        "push-to-talk" => {
            let device = endpoint_by_option(w, &audio.inputs);
            // Com o microfone escolhido ausente, a tecla só serve para encerrar uma fala em andamento.
            if device.is_none() && !option_text(w, "device").is_empty() && !audio.push_to_talk_active {
                return Some(Vec::new());
            }
            vec![key(
                if audio.push_to_talk_active { "Falando" } else { "Falar" },
                audio.push_to_talk_active,
                RED,
                BoardCmd::Audio(GadgetsAudioControlCommandV1::PushToTalk {
                    active: !audio.push_to_talk_active,
                    device_id: device.map(|d| d.id.clone()),
                    // A placa alterna com um toque e não renova o comando.
                    hold: false,
                }),
            )]
        }
        "audio-outputs" | "audio-inputs" => {
            let list = if w.widget_type == "audio-outputs" { &audio.outputs } else { &audio.inputs };
            let role = match w.options.get("role").map(String::as_str) {
                Some("console") => "console",
                Some("communications") => "communications",
                _ => "all",
            };
            list.iter()
                .map(|d| {
                    let on = if role == "communications" { d.is_default_communications } else { d.is_default };
                    key(&device_label(w, &d.name), on, MINT, BoardCmd::Audio(GadgetsAudioControlCommandV1::SetDefaultDevice {
                        device_id: d.id.clone(),
                        role: role.to_owned(),
                    }))
                })
                .collect()
        }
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
        "system-keys" | "snippets" | "script-pad" | "dictate" => {
            let color = match w.widget_type.as_str() {
                "system-keys" => AMBER,
                "snippets" | "dictate" => MINT,
                _ => VIOLET,
            };
            pc_board_keys(w, &signals.pc)?.into_iter().map(|(label, on, cmd)| key(&label, on, color, BoardCmd::Deck(cmd))).collect()
        }
        "meeting-controls" | "discord-controls" | "meeting-profile" => {
            let color = match w.widget_type.as_str() {
                "meeting-controls" => BLUE,
                "discord-controls" => VIOLET,
                _ => MINT,
            };
            call_board_keys(w, &signals.calls)?.into_iter().map(|(label, on, cmd)| key(&label, on, color, BoardCmd::Deck(cmd))).collect()
        }
        "midi-pad" | "osc-pad" | "ha" => {
            let color = match w.widget_type.as_str() {
                "midi-pad" => VIOLET,
                "osc-pad" => BLUE,
                _ => AMBER,
            };
            device_board_keys(w, &signals.devices)?.into_iter().map(|(label, on, cmd)| key(&label, on, color, BoardCmd::Deck(cmd))).collect()
        }
        "radio" | "media-favorites" | "plex-playlists" => {
            let color = if w.widget_type == "media-favorites" { MINT } else { AMBER };
            music_board_keys(w, &signals.music)?.into_iter().map(|(label, on, cmd)| key(&label, on, color, BoardCmd::Deck(cmd))).collect()
        }
        "apps" => tool_board_keys(w, &signals.tools)?.into_iter().map(|(label, cmd)| key(&label, false, MINT, BoardCmd::Deck(cmd))).collect(),
        kind if kind.starts_with("obs-") => {
            let keys = obs_board_keys(w, &signals.obs)?;
            keys.into_iter().map(|item| key(&item.label, item.on, if kind == "obs-recording" { RED } else { BLUE }, BoardCmd::Deck(item.cmd))).collect()
        }
        _ => return None,
    })
}

/// Player que o cartão controla, com o estado já resolvido.
struct MediaPlayer {
    /// ID do player fixado; `None` segue o selecionado em Fontes de mídia.
    source: Option<String>,
    title: String,
    playing: bool,
    pos: u32,
    dur: u32,
    can_seek: bool,
    can_shuffle: bool,
    can_repeat: bool,
    shuffle: bool,
    repeat: String,
}

/// Resolve a opção `player` do cartão, pelo ID ou pelo nome do aplicativo.
///
/// # Retorno
/// `None` quando o player fixado não está aberto, para o cartão não controlar outro.
fn media_player(w: &GadgetsWidgetPlacementV1, signals: &GadgetsLiveSignalsV1) -> Option<MediaPlayer> {
    let wanted = option_text(w, "player");
    if wanted.is_empty() {
        let selected = signals.media_sessions.iter().find(|s| s.selected && s.playing == signals.music_playing);
        return Some(MediaPlayer {
            source: None,
            title: signals.music_title.clone(),
            playing: signals.music_playing,
            pos: signals.music_pos_sec.unwrap_or(0),
            dur: signals.music_dur_sec.unwrap_or(0),
            can_seek: signals.music_can_seek,
            can_shuffle: selected.is_some_and(|s| s.can_shuffle),
            can_repeat: selected.is_some_and(|s| s.can_repeat),
            shuffle: signals.music_shuffle == Some(true),
            repeat: signals.music_repeat.clone(),
        });
    }
    let s = signals.media_sessions.iter().find(|s| s.id == wanted || same_name(&s.app_name, wanted))?;
    Some(MediaPlayer {
        source: Some(s.id.clone()),
        title: s.title.clone(),
        playing: s.playing,
        pos: s.pos_sec.unwrap_or(0),
        dur: s.dur_sec.unwrap_or(0),
        can_seek: s.can_seek,
        can_shuffle: s.can_shuffle,
        can_repeat: s.can_repeat,
        shuffle: s.shuffle == Some(true),
        repeat: s.repeat.clone(),
    })
}

/// Comando de mídia do cartão para o player já resolvido.
fn media_cmd(player: &MediaPlayer, action: &str) -> BoardCmd {
    BoardCmd::Deck(GadgetsDeckCommandV1::MediaControl {
        action: action.to_owned(),
        source_id: player.source.clone(),
        position_sec: None,
    })
}

/// Prazos oferecidos pelo timer para dormir: o da opção `minutes` primeiro, depois os prontos.
fn sleep_minutes(w: &GadgetsWidgetPlacementV1) -> Vec<u16> {
    let chosen = option_text(w, "minutes").parse::<u16>().unwrap_or(30).clamp(1, 180);
    std::iter::once(chosen).chain([15, 30, 60].into_iter().filter(|m| *m != chosen)).collect()
}

/// Valor da opção `name` sem espaços nas pontas, ou texto vazio.
fn option_text<'a>(w: &'a GadgetsWidgetPlacementV1, name: &str) -> &'a str {
    w.options.get(name).map_or("", |v| v.trim())
}

/// Compara nomes sem diferenciar maiúsculas.
fn same_name(a: &str, b: &str) -> bool {
    a.to_lowercase() == b.to_lowercase()
}

/// Dispositivo escolhido na opção `device`, pelo nome ou pelo ID curto das páginas antigas.
///
/// # Retorno
/// `None` quando a opção está vazia ou o dispositivo não está conectado.
fn endpoint_by_option<'a>(
    w: &GadgetsWidgetPlacementV1,
    list: &'a [GadgetsAudioEndpointV1],
) -> Option<&'a GadgetsAudioEndpointV1> {
    let wanted = option_text(w, "device");
    if wanted.is_empty() {
        return None;
    }
    list.iter().find(|d| same_name(&d.name, wanted) || d.id == wanted)
}

/// Rótulo do dispositivo conforme a opção `labels` (`nome = rótulo`, um por linha).
fn device_label(w: &GadgetsWidgetPlacementV1, name: &str) -> String {
    let lowered = name.to_lowercase();
    option_text(w, "labels")
        .lines()
        .filter_map(|line| line.split_once('='))
        .map(|(from, to)| (from.trim().to_lowercase(), to.trim()))
        .find(|(from, to)| !from.is_empty() && !to.is_empty() && lowered.contains(from.as_str()))
        .map_or_else(|| name.to_owned(), |(_, to)| to.to_owned())
}

/// Linha de volume do dispositivo escolhido que não está conectado.
fn missing_device(w: &GadgetsWidgetPlacementV1) -> BoardLevel {
    level(option_text(w, "device"), 0, "Ausente".to_owned(), LevelTarget::None, false, false)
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
        "audio-mixer" | "app-volume" => {
            let wanted = option_text(w, "application");
            let mut rows: Vec<BoardLevel> = audio
                .app_sessions
                .iter()
                .filter(|s| wanted.is_empty() || same_name(&s.app_name, wanted))
                .map(|s| level(&s.app_name, s.volume_percent, percent_text(s.volume_percent, s.muted),
                    LevelTarget::App(s.session_key.clone()), true, s.muted))
                .collect();
            if w.widget_type == "app-volume" {
                // Um só aplicativo: o escolhido ou, sem escolha, o primeiro que está tocando.
                let playing = audio.app_sessions.iter().position(|s| s.active && s.session_key != "sys");
                if wanted.is_empty() {
                    rows = playing.map(|index| rows.swap_remove(index)).into_iter().collect();
                }
                rows.truncate(1);
            }
            if rows.is_empty() && !wanted.is_empty() {
                rows.push(level(wanted, 0, "Sem som".to_owned(), LevelTarget::None, false, false));
            }
            rows
        }
        // O cartão Volume só chega aqui com um dispositivo escolhido.
        "device-volume" | "volume" => {
            let picked = endpoint_by_option(w, &audio.outputs);
            if picked.is_none() && !option_text(w, "device").is_empty() {
                return Some(vec![missing_device(w)]);
            }
            match picked.or_else(|| audio.outputs.iter().find(|d| d.is_default)) {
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
        "microphone" => match endpoint_by_option(w, &audio.inputs) {
            Some(d) => vec![level(&d.name, d.volume_percent, percent_text(d.volume_percent, d.muted),
                LevelTarget::Device(d.id.clone()), true, d.muted)],
            None if !option_text(w, "device").is_empty() => vec![missing_device(w)],
            None => vec![level(
                if audio.default_input_name.is_empty() { "Microfone" } else { &audio.default_input_name },
                audio.mic_volume_percent,
                if audio.mic_in_use && !audio.mic_muted { "Em uso".to_owned() } else { percent_text(audio.mic_volume_percent, audio.mic_muted) },
                if audio.mic_available { LevelTarget::Mic } else { LevelTarget::None },
                audio.mic_available,
                audio.mic_muted,
            )],
        },
        "brightness" => {
            let wanted = option_text(w, "device");
            let by_id = system.displays.iter().any(|d| same_name(&d.monitor_id, wanted));
            let rows: Vec<BoardLevel> = system
            .displays
            .iter()
            .filter(|d| wanted.is_empty() || same_name(if by_id { &d.monitor_id } else { &d.name }, wanted))
            .map(|d| level(&d.name, d.brightness_percent,
                if d.supports_control { format!("{}%", d.brightness_percent) } else { "Leitura".to_owned() },
                if d.supports_control { LevelTarget::Display(d.monitor_id.clone()) } else { LevelTarget::None },
                false, false))
            .collect();
            if rows.is_empty() && !wanted.is_empty() { vec![missing_device(w)] } else { rows }
        }
        "audio-ducking" => {
            // Desligado, o cartão mostra o nível que vai aplicar ao ser ligado.
            let saved = option_text(w, "level").parse::<u8>().ok().map(|v| v.clamp(10, 90));
            let percent = if audio.ducking_enabled { audio.ducking_level_percent } else { saved.unwrap_or(audio.ducking_level_percent) };
            vec![level(
                "Ducking",
                percent,
                if audio.ducking_enabled { format!("{percent}%") } else { "Desligado".to_owned() },
                LevelTarget::Ducking { enabled: audio.ducking_enabled },
                true,
                !audio.ducking_enabled,
            )]
        }
        "media-seek" => {
            let Some(player) = media_player(w, signals) else {
                return Some(vec![level(option_text(w, "player"), 0, "Fechado".to_owned(), LevelTarget::None, false, false)]);
            };
            let (dur, pos) = (player.dur, player.pos.min(player.dur));
            vec![level(
                if player.title.is_empty() { "Posição" } else { &player.title },
                if dur == 0 { 0 } else { percent_of(u64::from(pos), u64::from(dur)) },
                if dur == 0 { "--".to_owned() } else { format!("{}/{}", minutes_text(pos), minutes_text(dur)) },
                if dur > 0 && player.can_seek { LevelTarget::Seek { dur, source: player.source } } else { LevelTarget::None },
                false,
                false,
            )]
        }
        "obs-mixer" => {
            // Sem permissão, as barras ficam só para leitura.
            let control = option_text(w, "control") == "true";
            signals
                .obs
                .inputs
                .iter()
                .map(|input| {
                    let target = if control {
                        LevelTarget::Obs { widget_id: w.id.clone(), name: input.name.clone() }
                    } else {
                        LevelTarget::None
                    };
                    level(&input.name, input.percent, percent_text(input.percent, input.muted), target, control, input.muted)
                })
                .collect()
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
///
/// # Parâmetros
/// - `signals`: letra e posição da música (entrada).
/// - `offset_ms`: ajuste do cartão; positivo adianta as linhas (entrada).
fn current_lyric(signals: &GadgetsLiveSignalsV1, offset_ms: i64) -> Option<&str> {
    let now_ms = i64::from(signals.music_pos_sec.unwrap_or(0)) * 1000 + offset_ms;
    signals
        .lyrics_lines
        .iter()
        .rev()
        .find(|l| l.time_ms.is_some_and(|t| i64::from(t) <= now_ms) && !l.text.trim().is_empty())
        .map(|l| l.text.as_str())
}

/// Total de pull requests abertos, no singular quando é um só.
fn open_pulls(total: u32) -> String {
    if total == 1 { "1 PR aberto".to_owned() } else { format!("{total} PRs abertos") }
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
        if let Some((done, total)) = task_count(w, signals) {
            card.label = format!("TAREFAS {done}/{total}");
        }
        card.value = if !keys.is_empty() {
            ""
        } else if w.widget_type.starts_with("obs-") {
            obs_note(&w.widget_type, &signals.obs)
        } else if matches!(w.widget_type.as_str(), "system-keys" | "snippets" | "script-pad" | "dictate") {
            pc_note(w, &signals.pc)
        } else if matches!(w.widget_type.as_str(), "midi-pad" | "osc-pad") {
            device_note(w, &signals.devices)
        } else if matches!(w.widget_type.as_str(), "radio" | "media-favorites" | "plex-playlists") {
            music_note(w, &signals.music)
        } else if w.widget_type == "apps" {
            tool_note(w, &signals.tools)
        } else {
            "Nada para mostrar"
        }
        .to_owned();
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
        }
        .to_owned();
        card.value = if !levels.is_empty() {
            ""
        } else if w.widget_type == "obs-mixer" {
            obs_note(&w.widget_type, &signals.obs)
        } else {
            "Nada para mostrar"
        }
        .to_owned();
        card.rows = level_rows(&levels, esp32_level_capacity(w.h));
        return true;
    }
    let date = parse_date(&signals.local_date);
    match w.widget_type.as_str() {
        "gauge" => {
            metric_card(card, board_metric(w, "cpu"), system, w.w);
            card.samples.clear();
        }
        "battery" => {
            let battery = card_battery(w, feed.phone_battery, system);
            card.kind = "metric";
            card.icon = "battery".to_owned();
            card.label = clamp_text(&battery.name.to_uppercase(), 32);
            card.percent = battery.percent;
            card.value = battery.percent.map_or_else(|| "--".to_owned(), |percent| format!("{percent}%"));
            card.sub = match (battery.percent, battery.charging) {
                (None, _) => "Sem leitura",
                (_, Some(true)) => "Carregando",
                (_, Some(false)) => "Em bateria",
                (_, None) => "Carga agora",
            }
            .to_owned();
        }
        "chargecare" => {
            let phone = feed.phone_battery;
            let pc = system.battery_percent.filter(|_| system.battery_present).map(|v| (v.min(100), system.battery_charging));
            card.kind = "metric";
            card.icon = "battery".to_owned();
            card.label = if phone.is_none() && pc.is_some() { "BATERIA DO PC" } else { "CELULAR" }.to_owned();
            let reading = phone.or(pc);
            let Some((percent, charging)) = reading else {
                card.value = "--".to_owned();
                card.sub = "Sem leitura".to_owned();
                return true;
            };
            card.value = format!("{percent}%");
            card.percent = Some(percent);
            let level = |name: &str, fallback: u8| option_text(w, name).parse::<u8>().map_or(fallback, |v| v.min(100));
            let (a, b) = (level("low", 20), level("high", 80));
            let (low, high) = (a.min(b), a.max(b));
            card.sub = match charging {
                true if percent >= high => "Pode tirar do carregador",
                false if percent <= low => "Hora de carregar",
                _ if percent > high => "Acima da faixa",
                _ if percent < low => "Abaixo da faixa",
                _ => "Na faixa ideal",
            }
            .to_owned();
        }
        "batteries" => {
            card.kind = "meters";
            card.icon = "battery".to_owned();
            card.label = "BATERIAS".to_owned();
            let bar = |name: &str, percent: u8| Row { label: clamp_text(name, 12), value: i32::from(percent.min(100)), ..Row::default() };
            card.rows = system.device_batteries.iter().map(|d| bar(&d.name, d.percent)).collect();
            if let Some(percent) = system.battery_percent.filter(|_| system.battery_present) {
                card.rows.push(bar("Este PC", percent));
            }
            if let Some((percent, _)) = feed.phone_battery.filter(|_| option_text(w, "phone") != "false") {
                card.rows.push(bar("Celular", percent));
            }
            card.rows.truncate(MAX_ROWS);
            card.value = if card.rows.is_empty() { "Sem leitura" } else { "Carga dos aparelhos" }.to_owned();
        }
        "topprocs" | "processes" => {
            card.kind = "list";
            card.icon = "cpu".to_owned();
            card.label = "PROCESSOS".to_owned();
            card.value = format!("CPU {}%", system.cpu_percent);
            card.sub = format!("Memória {}%", system.memory_used_percent);
            let by_memory = match w.options.get("sort").map(|v| v.trim().to_ascii_lowercase()).as_deref() {
                Some("ram") => true,
                Some("cpu") => false,
                _ => w.widget_type == "processes",
            };
            let mut ranked: Vec<_> = system.top_processes.iter().collect();
            // A ordenação estável mantém a ordem do coletor quando as duas medidas empatam.
            ranked.sort_by_key(|p| {
                let (cpu, memory) = (u64::from(p.cpu_percent_tenths), p.memory_mb);
                std::cmp::Reverse(if by_memory { (memory, cpu) } else { (cpu, memory) })
            });
            card.rows = ranked
                .into_iter()
                .take(MAX_ROWS)
                .map(|p| Row {
                    label: clamp_text(&p.name, 26),
                    text: if by_memory {
                        format!("{} MB", p.memory_mb)
                    } else {
                        format!("{},{}%", p.cpu_percent_tenths / 10, p.cpu_percent_tenths % 10)
                    },
                    ..Row::default()
                })
                .collect();
            card.live = true;
        }
        "audio-meter" | "spectrum" => {
            card.kind = "chart";
            card.icon = "eq".to_owned();
            card.label = "ÁUDIO".to_owned();
            let audio = &system.audio;
            let wanted = option_text(w, "device");
            // O histórico existe só para a saída padrão. Outra saída mostra os níveis do momento.
            match endpoint_by_option(w, &audio.outputs) {
                Some(d) if !d.is_default => {
                    card.value = format!("L {} · R {}", d.left_peak_percent, d.right_peak_percent);
                    card.sub = clamp_text(&d.name, 40);
                }
                None if !wanted.is_empty() => {
                    card.value = "--".to_owned();
                    card.sub = clamp_text(&format!("{wanted} ausente"), 40);
                }
                _ => {
                    card.value = format!("L {} · R {}", audio.left_peak_percent, audio.right_peak_percent);
                    card.sub = clamp_text(&audio.default_output_name, 40);
                    card.samples = samples_of(&audio.peak_history);
                }
            }
            card.live = true;
        }
        "audio-balance" => {
            card.kind = "meters";
            card.label = "BALANÇO".to_owned();
            let audio = &system.audio;
            let wanted = option_text(w, "device");
            let picked = endpoint_by_option(w, &audio.outputs);
            let (left, right) = picked.map_or((audio.left_balance_percent, audio.right_balance_percent), |d| {
                (d.left_balance_percent, d.right_balance_percent)
            });
            if picked.is_none() && !wanted.is_empty() {
                card.value = clamp_text(&format!("{wanted} ausente"), 40);
            } else {
                card.value = "Canais L e R".to_owned();
                card.rows = vec![
                    Row { label: "L".to_owned(), value: i32::from(left), ..Row::default() },
                    Row { label: "R".to_owned(), value: i32::from(right), ..Row::default() },
                ];
            }
        }
        "push" => {
            card.kind = "info";
            let key = option_text(w, "key");
            let title = option_text(w, "title");
            // Sem chave, vale o envio mais recente. A bateria que o celular manda sozinho não conta.
            let free = key.is_empty() || key == "my-value";
            let item = feed.pushed.iter().find(|v| v.key == key).or_else(|| feed.pushed.iter().find(|v| free && v.key != "phone_battery"));
            let name = match item {
                _ if !title.is_empty() => title,
                Some(item) => item.key.as_str(),
                None if free => "Valor enviado",
                None => key,
            };
            card.label = clamp_text(&name.to_uppercase(), 32);
            card.value = "--".to_owned();
            card.sub = "Veja como enviar em Webhooks".to_owned();
            if let Some(item) = item {
                let unit = Some(option_text(w, "unit")).filter(|u| !u.is_empty()).unwrap_or(&item.unit);
                let gap = if unit.is_empty() || unit == "%" { "" } else { " " };
                card.value = clamp_text(&format!("{}{gap}{unit}", item.value), 48);
                card.sub = clamp_text(&item.sub, 48);
            }
        }
        "inbox" => {
            card.kind = "list";
            card.icon = "note".to_owned();
            card.label = "NOTIFICAÇÕES".to_owned();
            let notices: Vec<_> = feed.notifications.iter().filter(|(title, text, level)| notice_shown(w, title, text, level)).collect();
            card.value = match notices.len() {
                0 => "Nenhuma".to_owned(),
                1 => "1 aviso".to_owned(),
                n => format!("{n} avisos"),
            };
            card.rows = notices
                .iter()
                .take(MAX_ROWS)
                .map(|(title, text, _)| Row { label: clamp_text(&format!("{title} · {text}"), 30), ..Row::default() })
                .collect();
        }
        "exchange" => {
            card.kind = "list";
            card.icon = "library".to_owned();
            card.label = "CÂMBIO".to_owned();
            let web = &signals.web;
            let base = Some(option_text(w, "base").to_uppercase()).filter(|b| !b.is_empty()).unwrap_or_else(|| "BRL".to_owned());
            let codes = option_codes(w, "symbols", &["USD", "EUR", "GBP"]);
            card.rows = codes
                .iter()
                .map(|code| code.to_uppercase())
                .filter_map(|code| {
                    let (price, change) = quote_in(web.rates.get(&code)?, web.rates.get(&base)?)?;
                    Some(Row { label: clamp_text(&format!("{code} {}", percent_change(change)), 20), text: clamp_text(&money(price, &base), 14), ..Row::default() })
                })
                .take(MAX_ROWS)
                .collect();
            card.value = web_note(&web.rates_status, card.rows.is_empty(), "Referência do BCE");
        }
        "crypto" => {
            card.kind = "list";
            card.icon = "library".to_owned();
            card.label = "CRIPTO".to_owned();
            let web = &signals.web;
            let currency = Some(option_text(w, "currency")).filter(|c| matches!(*c, "usd" | "eur")).unwrap_or("brl");
            card.rows = option_codes(w, "coins", &["bitcoin", "ethereum", "solana"])
                .iter()
                .filter_map(|id| web.coins.iter().find(|coin| coin.id == *id && coin.currency == currency))
                .take(MAX_ROWS)
                .map(|coin| Row {
                    label: clamp_text(&format!("{} {}", coin.symbol, coin.change_percent.map_or_else(String::new, percent_change)), 20),
                    text: clamp_text(&money(coin.price, &currency.to_uppercase()), 14),
                    ..Row::default()
                })
                .collect();
            card.value = web_note(&web.coins_status, card.rows.is_empty(), "Dados do CoinGecko");
        }
        "hackernews" | "feeds" => {
            card.kind = "list";
            card.icon = "note".to_owned();
            let web = &signals.web;
            let news = w.widget_type == "hackernews";
            card.label = if news { "HACKER NEWS" } else { "NOTÍCIAS" }.to_owned();
            let mut items: Vec<&tokibi_contracts::gadgets_hub::GadgetsWebArticleV1> = if news {
                web.stories.iter().collect()
            } else {
                let chosen = option_text(w, "feeds");
                web.feeds.iter().filter(|feed| chosen.contains(&feed.url)).flat_map(|feed| &feed.items).collect()
            };
            // A primeira página já vem da mais votada à menos votada.
            if !news || option_text(w, "order") == "new" {
                items.sort_by_key(|item| std::cmp::Reverse(item.epoch));
            }
            let timed = option_text(w, "showTime") != "false";
            let age = |epoch: i64| if timed { short_age(epoch, feed.now_epoch) } else { String::new() };
            card.rows = items.iter().take(MAX_ROWS).map(|item| Row { label: clamp_text(&item.title, 30), text: age(item.epoch), ..Row::default() }).collect();
            let status = if news { web.stories_status.as_str() } else { web.feeds.first().map_or("", |feed| feed.status.as_str()) };
            card.value = if !news && !option_text(w, "feeds").contains("https://") {
                "Escolha os sites nas opções".to_owned()
            } else {
                web_note(status, card.rows.is_empty(), "Manchetes")
            };
        }
        "command" => {
            card.kind = "info";
            card.icon = "chip".to_owned();
            card.label = clamp_text(&Some(option_text(w, "title")).filter(|t| !t.is_empty()).unwrap_or("COMANDO").to_uppercase(), 32);
            let id = chosen_ids(w).into_iter().next().unwrap_or_default();
            let script = signals.pc.scripts.iter().find(|script| script.id == id).filter(|_| option_text(w, "control") == "true");
            if let Some(script) = script {
                let mut lines = script.output.lines().filter(|line| !line.trim().is_empty());
                card.value = lines.next().map_or_else(|| script_status(script).to_owned(), |line| clamp_text(line.trim(), 60));
                card.sub = lines.next().map_or_else(|| script_status(script).to_owned(), |line| clamp_text(line.trim(), 50));
            } else {
                card.value = pc_note(w, &signals.pc).to_owned();
            }
        }
        "docker" => {
            let list = card_containers(w, &signals.tools);
            card.kind = "list";
            card.icon = "chip".to_owned();
            card.label = "DOCKER".to_owned();
            card.rows = list
                .iter()
                .take(MAX_ROWS)
                .map(|item| Row { label: clamp_text(&format!("{} · {}", clamp_text(&item.name, 20), if item.running { "ativo" } else { "parado" }), 30), ..Row::default() })
                .collect();
            card.value = if list.is_empty() {
                tool_note(w, &signals.tools).to_owned()
            } else {
                format!("{} de {} ativos", list.iter().filter(|item| item.running).count(), list.len())
            };
        }
        "workflow-runner" => {
            let chosen = chosen_workflows(w);
            card.kind = "list";
            card.icon = "library".to_owned();
            card.label = "WORKFLOWS".to_owned();
            card.rows = chosen
                .iter()
                .filter_map(|(id, name)| signals.tools.workflows.iter().find(|item| item.id == *id).map(|item| (item, name)))
                .take(MAX_ROWS)
                .map(|(item, name)| Row { label: clamp_text(&format!("{} · {}", clamp_text(name, 16), workflow_status(item)), 30), ..Row::default() })
                .collect();
            card.value = if card.rows.is_empty() { tool_note(w, &signals.tools).to_owned() } else { "Última execução".to_owned() };
        }
        "agenda" | "nextup" => {
            let agenda = &signals.calls.agenda;
            let events = card_events(w, agenda, feed.now_epoch);
            let when = |event: &tokibi_contracts::gadgets_hub::GadgetsAgendaEventV1| {
                if event.all_day { "Dia inteiro".to_owned() } else { event.time.clone() }
            };
            let list = w.widget_type == "agenda";
            card.icon = "note".to_owned();
            card.label = if list { "AGENDA" } else { "A SEGUIR" }.to_owned();
            card.kind = if list { "list" } else { "info" };
            if list {
                card.rows = events
                    .iter()
                    .take(MAX_ROWS)
                    .map(|event| Row { label: clamp_text(&format!("{} {}", when(event), event.title), 30), ..Row::default() })
                    .collect();
                card.value = if agenda.calendars.is_empty() {
                    "Ligue um calendário no Painel".to_owned()
                } else if events.is_empty() {
                    "Nada nos próximos dias".to_owned()
                } else {
                    format!("{} eventos", events.len())
                };
            } else if let Some(event) = next_event(&events) {
                card.value = clamp_text(&event.title, 48);
                card.sub = format!("{} · {}", when(event), event_countdown(event, feed.now_epoch));
                card.live = !event.all_day && event.start <= feed.now_epoch;
            } else {
                card.value = if agenda.calendars.is_empty() { "Ligue um calendário no Painel" } else { "Nada marcado" }.to_owned();
            }
        }
        "discord" => {
            let discord = &signals.calls.discord;
            card.kind = "info";
            card.icon = "note".to_owned();
            card.label = "DISCORD".to_owned();
            if discord.status == "ready" && !discord.channel_id.is_empty() {
                card.value = clamp_text(&discord.channel, 40);
                let voice = if discord.deafened { "sem áudio" } else if discord.muted { "mudo" } else { "com microfone" };
                card.sub = format!("{} na chamada · {voice}", discord.members.len());
                card.live = !discord.muted;
            } else {
                card.value = discord_note(discord).to_owned();
            }
        }
        "services" => {
            // Até 2 serviços cabem com nome e situação. A placa só mostra; os botões ficam no celular e no PC.
            let names = chosen_services(w);
            let mut lines = names
                .iter()
                .filter_map(|name| signals.pc.services.iter().find(|item| item.id == *name))
                .map(|item| format!("{} · {}", clamp_text(&item.label, 34), service_status(item)));
            card.kind = "info";
            card.icon = "chip".to_owned();
            card.label = "SERVIÇOS".to_owned();
            card.value = lines.next().unwrap_or_else(|| pc_note(w, &signals.pc).to_owned());
            card.sub = lines.next().unwrap_or_default();
        }
        "trackpad" => {
            card.kind = "info";
            card.label = "TRACKPAD".to_owned();
            card.value = pc_note(w, &signals.pc).to_owned();
        }
        "obs" => {
            let obs = &signals.obs;
            card.kind = "info";
            card.icon = "library".to_owned();
            card.label = "OBS".to_owned();
            if obs.status == "ready" {
                card.value = clamp_text(&obs.scene, 40);
                card.sub = obs_activity(obs);
                card.live = obs.stream_sec.is_some() || obs.record_sec.is_some();
                if card.live {
                    card.accent = RED.to_owned();
                }
            } else {
                card.value = obs_note("obs", obs).to_owned();
            }
        }
        "ha" => {
            // Sem o controle, o cartão só mostra a situação de cada entidade.
            card.kind = "list";
            card.icon = "chip".to_owned();
            card.label = "CASA".to_owned();
            card.rows = chosen_entities(w)
                .iter()
                .filter_map(|(id, name)| signals.devices.entities.iter().find(|item| item.id == *id).map(|item| (item, name)))
                .take(MAX_ROWS)
                .map(|(item, name)| Row { label: clamp_text(&format!("{} · {}", clamp_text(name, 16), ha_text(item)), 30), ..Row::default() })
                .collect();
            card.value = if card.rows.is_empty() { device_note(w, &signals.devices) } else { "Casa" }.to_owned();
        }
        "media-queue" | "plex-queue" => {
            card.kind = "list";
            card.icon = "library".to_owned();
            card.label = if w.widget_type == "media-queue" { "FILA DO SPOTIFY" } else { "FILA DO PLEX" }.to_owned();
            let tracks = card_tracks(w, &signals.music);
            card.rows = tracks.iter().take(MAX_ROWS).map(|track| Row { label: clamp_text(&track_text(track), 30), ..Row::default() }).collect();
            card.value = if tracks.is_empty() { music_note(w, &signals.music).to_owned() } else { "Agora e a seguir".to_owned() };
        }
        "plex-playlists" => {
            card.kind = "list";
            card.icon = "library".to_owned();
            card.label = "PLAYLISTS DO PLEX".to_owned();
            let lists = card_playlists(w, &signals.music.plex.playlists);
            card.rows = lists.iter().take(MAX_ROWS).map(|item| Row { label: clamp_text(&item.title, 30), ..Row::default() }).collect();
            card.value = if lists.is_empty() { music_note(w, &signals.music) } else { "Playlists" }.to_owned();
        }
        "media-favorites" => {
            card.kind = "info";
            card.icon = "library".to_owned();
            let track = signals.music.spotify.current.as_ref();
            card.value = track.map_or_else(|| music_note(w, &signals.music).to_owned(), |track| clamp_text(&track_text(track), 40));
            card.sub = match signals.music.spotify.saved.filter(|_| track.is_some()) {
                Some(true) => "Nas suas músicas",
                Some(false) => "Fora das suas músicas",
                None => "",
            }
            .to_owned();
        }
        "steam" | "steam-activity" => {
            card.kind = "list";
            card.icon = "library".to_owned();
            let steam = &signals.steam_friends;
            let row = |label: String| Row { label: clamp_text(&label, 30), ..Row::default() };
            if w.widget_type == "steam" {
                card.label = "AMIGOS DA STEAM".to_owned();
                let friends = card_friends(w, steam).into_iter().take(MAX_ROWS);
                card.rows = friends.map(|friend| row(format!("{} · {}", clamp_text(&friend.name, 14), friend_text(friend)))).collect();
            } else {
                card.label = "ATIVIDADE DA STEAM".to_owned();
                card.rows = steam_events(w, steam).into_iter().take(MAX_ROWS).map(|event| row(format!("{} {}", clamp_text(&event.name, 12), steam_event_text(event)))).collect();
            }
            card.value = match steam.status.as_str() {
                "ready" if !card.rows.is_empty() => format!("{} online", steam.online),
                _ => steam_note(w, steam).to_owned(),
            };
        }
        "pc-listen" => {
            card.kind = "info";
            card.icon = "chip".to_owned();
            card.value = music_note(w, &signals.music).to_owned();
        }
        "external-mixer" | "html" | "pcswitch" => {
            card.kind = "info";
            card.icon = "chip".to_owned();
            card.value = device_note(w, &signals.devices).to_owned();
        }
        "image" | "photos" | "camera" => {
            let image = image_for(w, &signals.images);
            card.kind = "photo";
            card.icon = "library".to_owned();
            let photos = w.widget_type == "photos";
            card.label = if photos { "PORTA-RETRATO" } else if w.widget_type == "camera" { "CÂMERA" } else { "IMAGEM" }.to_owned();
            card.art = image.map_or(0, |image| image_art_id(&image.id));
            card.value = if card.art == 0 { image_note(w, image) } else { option_text(w, "caption") }.to_owned();
        }
        "github" => {
            let g = &signals.github_summary;
            card.kind = "list";
            card.icon = "library".to_owned();
            card.label = "GITHUB".to_owned();
            let CardPulls { review, mine } = card_pulls(w, g);
            card.value = if g.status == "ready" || g.status == "ok" {
                match (&review, &mine) {
                    (Some((_, total)), _) => format!("{total} para revisar"),
                    (None, Some((_, total))) => open_pulls(*total),
                    (None, None) => String::new(),
                }
            } else if g.status_note.is_empty() {
                "Sem dados".to_owned()
            } else {
                clamp_text(&g.status_note, 40)
            };
            card.sub = match (&review, &mine) {
                (Some(_), Some((_, total))) => format!("{} · {} avisos", open_pulls(*total), g.unread_notifications),
                _ => format!("{} avisos", g.unread_notifications),
            };
            card.rows = [review, mine]
                .into_iter()
                .flatten()
                .flat_map(|(pulls, _)| pulls)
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
            card.value = if feed.rules_paused { "Pausadas".to_owned() } else { feed.rules_live.to_string() };
            card.sub = if feed.rules_paused { "Retome no Painel ou no celular" } else { "Regras valendo agora" }.to_owned();
        }
        "onair" => {
            let reason = on_air_reason(w, system, feed);
            let text = Some(option_text(w, "text")).filter(|t| !t.is_empty()).unwrap_or("ON AIR");
            card.kind = "info";
            card.icon = if reason.is_some() { "eq" } else { "dot" }.to_owned();
            card.label = "NO AR".to_owned();
            card.value = if reason.is_some() { clamp_text(text, 24) } else { "Livre".to_owned() };
            card.sub = reason.unwrap_or("Nada em uso").to_owned();
            card.live = reason.is_some();
        }
        "meeting-status" => {
            let audio = &system.audio;
            let mic = if !audio.mic_available {
                "Sem microfone"
            } else if audio.mic_muted {
                "Mudo"
            } else if audio.mic_in_use {
                "Em uso"
            } else {
                "Livre"
            };
            card.kind = "info";
            card.live = audio.mic_in_use || system.camera_in_use;
            card.icon = if card.live { "eq" } else { "dot" }.to_owned();
            card.label = "REUNIÃO".to_owned();
            card.value = if card.live { "Em chamada" } else { "Livre" }.to_owned();
            card.sub = format!("Mic: {mic} · Câmera: {}", if system.camera_in_use { "em uso" } else { "livre" });
        }
        "lyrics" => {
            card.kind = "info";
            card.icon = "note".to_owned();
            card.label = clamp_text(&if signals.music_title.is_empty() { "LETRAS".to_owned() } else { signals.music_title.to_uppercase() }, 32);
            card.live = signals.music_playing;
            let offset = option_text(w, "offset").parse::<i64>().unwrap_or(0).clamp(-10_000, 10_000);
            let status = if option_text(w, "lookup") == "true" { signals.lyrics_status.as_str() } else { "off" };
            card.value = match (status, current_lyric(signals, offset)) {
                ("off", _) => "Ligue a busca nas opções".to_owned(),
                (_, Some(line)) => clamp_text(line, 60),
                ("synced", None) => "♪".to_owned(),
                ("loading", _) => "Buscando a letra…".to_owned(),
                ("instrumental", _) => "Faixa instrumental".to_owned(),
                ("plain", _) => "Letra sem sincronia".to_owned(),
                ("unavailable", _) => "Letra indisponível".to_owned(),
                _ => "Toque uma música no PC".to_owned(),
            };
        }
        "sun" => {
            card.kind = "info";
            card.icon = "clear_day".to_owned();
            card.label = "SOL E LUA".to_owned();
            card.value = if signals.weather_sunrise_label.is_empty() || signals.weather_sunset_label.is_empty() {
                signals.weather_label.clone()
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
                card.sub = format!("{lit}% iluminada");
                if option_text(w, "showAge") != "false" {
                    card.sub.push_str(&format!(" · {} dias", age.round() as u32));
                }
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
            // Sem nada salvo, conta para o próximo Ano-Novo, como no celular.
            let label = w.options.get("label").map_or("Ano Novo", |label| label.trim());
            card.label = clamp_text(&if label.is_empty() { "CONTAGEM".to_owned() } else { label.to_uppercase() }, 32);
            let target = w.options.get("target").map_or("", |target| target.trim());
            let (day, time) = target.split_once([' ', 'T']).unwrap_or((target, "00:00"));
            if let Some((y, m, d)) = date {
                let (ty, tm, td) = parse_date(day).unwrap_or((y + 1, 1, 1));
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
            }
        }
        "note" | "label" => {
            card.kind = "info";
            card.label = if w.widget_type == "note" { "NOTA" } else { "" }.to_owned();
            if w.widget_type == "note" {
                card.accent = Some(option_text(w, "color")).filter(|color| is_hex_color(color)).unwrap_or("#fbbf24").to_owned();
            }
            let text = option_text(w, "text").replace('\n', " ");
            card.value = if text.is_empty() { "Escreva o texto nas opções".to_owned() } else { clamp_text(&text, 60) };
        }
        "checklist" => {
            card.kind = "info";
            card.icon = "focus".to_owned();
            card.label = "TAREFAS".to_owned();
            let (done, total) = task_count(w, signals).unwrap_or_default();
            if total > 0 {
                card.value = format!("{done}/{total}");
                card.sub = if done == total { "Tudo feito" } else { "Aumente o bloco para marcar" }.to_owned();
                card.percent = Some(percent_of(done as u64, total as u64));
            } else if option_text(w, "source") == "routines" {
                card.value = "Nenhuma tarefa".to_owned();
                card.sub = "Crie em Rotinas, no PC".to_owned();
            } else {
                card.value = "Escreva os itens nas opções".to_owned();
            }
        }
        "wordclock" => {
            card.kind = "info";
            card.icon = "clock".to_owned();
            card.label = "HORA POR EXTENSO".to_owned();
            let total = minutes_of(hhmm);
            let spoken = spoken_time(total, option_text(w, "roundFive") != "false");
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
            card.value = if option_text(w, "showStatus") == "false" {
                "Tokibi".to_owned()
            } else if signals.companion_badge.is_empty() {
                "Pronto".to_owned()
            } else {
                clamp_text(&signals.companion_badge, 48)
            };
            let ritual = format!("Ritual {}/{}", signals.ritual_done, signals.ritual_total);
            let commits = format!("Commits {}", signals.dev_commits_today);
            card.sub = match option_text(w, "details") {
                "none" => String::new(),
                "ritual" => ritual,
                "commits" => commits,
                _ => format!("{ritual} · {commits}"),
            };
        }
        "analog" => {
            card.kind = "time";
            card.icon = "clock".to_owned();
            let label = option_text(w, "label");
            card.label = if label.is_empty() { "RELÓGIO".to_owned() } else { clamp_text(&label.to_uppercase(), 32) };
            card.value = hhmm.to_owned();
            if let Some((y, m, d)) = date {
                card.sub = format!("{}, {d}", clamp_text(WEEKDAYS[weekday(y, m, d) as usize], 3));
                let zone = option_text(w, "zone");
                if !zone.is_empty() {
                    let local = days_from_civil(y, m, d) * 1440 + minutes_of(hhmm);
                    let there = feed.zones.get(zone).map(|offset| feed.now_epoch.div_euclid(60) + i64::from(*offset));
                    (card.value, card.sub) = there.map_or_else(|| ("--:--".to_owned(), "Fuso não encontrado".to_owned()), |there| zone_clock(there, local));
                    // Sem rótulo, vale o nome da cidade no fuso.
                    if label.is_empty() {
                        card.label = clamp_text(&zone.rsplit('/').next().unwrap_or(zone).replace('_', " ").to_uppercase(), 32);
                    }
                    // O bloco largo de uma linha não desenha o rótulo: a cidade vai na linha de baixo.
                    if w.h == 1 && w.w > 1 {
                        card.sub = format!("{} · {}", if label.is_empty() { &card.label } else { label }, card.sub);
                    }
                }
            }
            card.live = true;
        }
        _ => return false,
    }
    true
}

/// Diz se `color` tem o formato `#RRGGBB`, o único que a placa lê.
fn is_hex_color(color: &str) -> bool {
    color.len() == 7 && color.starts_with('#') && color[1..].bytes().all(|byte| byte.is_ascii_hexdigit())
}

/// Hora de outra cidade e a diferença para a daqui, como `("03:15", "Amanhã · +12 h")`.
///
/// # Parâmetros
/// - `there` e `local`: minutos desde 1970-01-01 nos dois relógios (entrada).
fn zone_clock(there: i64, local: i64) -> (String, String) {
    let minute = there.rem_euclid(1440);
    let day = match there.div_euclid(1440) - local.div_euclid(1440) {
        0 => "Hoje",
        days if days > 0 => "Amanhã",
        _ => "Ontem",
    };
    // Os dois relógios são lidos em instantes quase iguais; todo fuso é múltiplo de 15 minutos.
    let quarters = (there - local + 7).div_euclid(15);
    let (hours, minutes) = (quarters.abs() / 4, quarters.abs() % 4 * 15);
    let sign = if quarters < 0 { '-' } else { '+' };
    let gap = match (hours, minutes) {
        (0, 0) => "mesma hora".to_owned(),
        (_, 0) => format!("{sign}{hours} h"),
        _ => format!("{sign}{hours}h{minutes:02}"),
    };
    (format!("{:02}:{:02}", minute / 60, minute % 60), format!("{day} · {gap}"))
}

/// Códigos de uma lista gravada em JSON ou por linhas. Sem opção salva, usa `fallback`.
fn option_codes(w: &GadgetsWidgetPlacementV1, name: &str, fallback: &[&str]) -> Vec<String> {
    match w.options.get(name) {
        Some(raw) => raw.split(|ch: char| !ch.is_ascii_alphanumeric() && ch != '-').filter(|code| !code.is_empty()).map(str::to_owned).collect(),
        None => fallback.iter().map(|code| (*code).to_owned()).collect(),
    }
}

/// Preço de uma moeda em outra e a variação desde o dia útil anterior, a partir das séries por euro.
fn quote_in(symbol: &[f64], base: &[f64]) -> Option<(f64, f64)> {
    let at = |back: usize| Some(base.get(base.len().checked_sub(back)?)? / symbol.get(symbol.len().checked_sub(back)?)?);
    let now = at(1)?;
    Some((now, at(2).map_or(0.0, |before| (now / before - 1.0) * 100.0)))
}

/// Escreve um valor em dinheiro, como `money` no Painel: `R$ 1.234,56`.
fn money(value: f64, currency: &str) -> String {
    let sign = match currency {
        "BRL" => "R$",
        "USD" => "US$",
        "EUR" => "€",
        "GBP" => "£",
        code => code,
    };
    let digits = if value < 0.01 { 6 } else if value < 1.0 { 4 } else { 2 };
    let text = format!("{value:.digits$}");
    let (whole, cents) = text.split_once('.').unwrap_or((&text, ""));
    let mut grouped = String::new();
    for (at, ch) in whole.chars().enumerate() {
        if at > 0 && (whole.len() - at) % 3 == 0 {
            grouped.push('.');
        }
        grouped.push(ch);
    }
    format!("{sign} {grouped},{cents}")
}

/// Escreve a variação com sinal: `+1,2%`.
fn percent_change(value: f64) -> String {
    // Uma queda menor que o arredondamento não pode virar "-0,0%".
    let shown = (value * 10.0).round() / 10.0 + 0.0;
    format!("{shown:+.1}%").replace('.', ",")
}

/// Idade de uma notícia em poucas letras, para a coluna estreita da lista. Vazio quando a data não é conhecida.
fn short_age(epoch: i64, now: i64) -> String {
    let minutes = (now - epoch).max(0) / 60;
    match minutes {
        _ if epoch <= 0 || now <= 0 => String::new(),
        0 => "agora".to_owned(),
        1..=59 => format!("{minutes} min"),
        60..=1439 => format!("{} h", minutes / 60),
        _ => format!("{} d", minutes / 1440),
    }
}

/// Texto do cartão conforme o estado da consulta.
fn web_note(status: &str, empty: bool, ready: &str) -> String {
    match (status, empty) {
        (_, false) => ready,
        ("error", _) => "Sem resposta da internet",
        ("ready", _) => "Nada para mostrar",
        _ => "Buscando",
    }
    .to_owned()
}

/// Motivo que acende No ar, conforme a origem e o valor enviado escolhidos no cartão.
fn on_air_reason(w: &GadgetsWidgetPlacementV1, system: &GadgetsSystemTelemetryV1, feed: &BoardFeed) -> Option<&'static str> {
    let source = option_text(w, "source");
    let any = source.is_empty() || source == "both";
    if system.camera_in_use && (any || source == "camera") {
        return Some("Câmera em uso");
    }
    if system.audio.mic_in_use && (any || source == "mic") {
        return Some("Microfone em uso");
    }
    let key = w.options.get("key").map_or("onair", |v| v.trim());
    let pushed = feed.pushed.iter().find(|v| !key.is_empty() && v.key == key)?;
    let value = pushed.value.trim().to_lowercase();
    (!matches!(value.as_str(), "" | "0" | "false" | "off" | "no" | "não" | "nao")).then_some("Valor enviado ativo")
}

/// Escreve um número de 1 a 59.
fn number_words(value: i64) -> String {
    const UNITS: [&str; 20] = [
        "", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze", "catorze",
        "quinze", "dezesseis", "dezessete", "dezoito", "dezenove",
    ];
    const TENS: [&str; 6] = ["", "", "vinte", "trinta", "quarenta", "cinquenta"];
    let (ten, unit) = ((value / 10).clamp(0, 5) as usize, (value % 10) as usize);
    match value {
        0..=19 => UNITS[value as usize].to_owned(),
        _ if unit == 0 => TENS[ten].to_owned(),
        _ => format!("{} e {}", TENS[ten], UNITS[unit]),
    }
}

/// Escreve a hora por extenso, como `spokenTime` no Painel.
///
/// # Parâmetros
/// - `total`: minutos desde a meia-noite (entrada).
/// - `round_five`: arredonda aos cinco minutos mais próximos (entrada).
fn spoken_time(total: i64, round_five: bool) -> String {
    let minutes = if round_five { (total + 2) / 5 * 5 % 1440 } else { total };
    let (hour, minute) = (minutes / 60, minutes % 60);
    let name_of = |h: i64| match h % 12 {
        0 => if h % 24 == 0 { "meia-noite" } else { "meio-dia" },
        1 => "uma", 2 => "duas", 3 => "três", 4 => "quatro", 5 => "cinco", 6 => "seis",
        7 => "sete", 8 => "oito", 9 => "nove", 10 => "dez", _ => "onze",
    };
    match minute {
        0 if hour % 12 == 0 => name_of(hour).to_owned(),
        0 => format!("{} em ponto", name_of(hour)),
        30 => format!("{} e meia", name_of(hour)),
        // Depois da meia hora, o modo arredondado diz quanto falta: "onze menos vinte".
        31..=59 if round_five => format!("{} menos {}", name_of(hour + 1), number_words(60 - minute)),
        _ => format!("{} e {}", name_of(hour), number_words(minute)),
    }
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
    /// Confere que as listas da pessoa viram teclas e que a tecla em uso fica marcada.
    fn listas_do_cartao_viram_teclas() {
        use tokibi_contracts::gadgets_hub::GadgetsMonitorBrightnessV1;
        let signals = GadgetsLiveSignalsV1::default();
        let mut system = GadgetsSystemTelemetryV1::default();
        let screen = |level: u8, control: bool| GadgetsMonitorBrightnessV1 { brightness_percent: level, supports_control: control, ..Default::default() };
        let mut scenes = block("display-profiles", 4, 2);
        scenes.options.insert("scenes".to_owned(), r#"["Cinema em casa | 15","Dia | 90"]"#.to_owned());
        system.displays = vec![screen(90, true), screen(40, false), screen(90, true)];
        let keys = all_board_keys(&scenes, &system, &signals).unwrap();
        assert_eq!(keys.iter().map(|item| (item.label.as_str(), item.on)).collect::<Vec<_>>(), [("Cinema em 15%", false), ("Dia 90%", true)]);
        assert_eq!(keys[1].cmd, BoardCmd::Deck(GadgetsDeckCommandV1::DisplayScene { scene_id: "90".to_owned() }));
        // Com as telas em brilhos diferentes, nenhuma cena está em uso.
        system.displays[2].brightness_percent = 50;
        assert!(all_board_keys(&scenes, &system, &signals).unwrap().iter().all(|item| !item.on));

        let mut profiles = block("audio-profiles", 4, 2);
        profiles.options.insert("profiles".to_owned(), "Reunião | 40 | on | 90 | on | Fone (USB) |".to_owned());
        system.audio.active_profile_id = "40|on|90|on|Fone (USB)|".to_owned();
        let keys = all_board_keys(&profiles, &system, &signals).unwrap();
        assert!(keys.len() == 1 && keys[0].on && keys[0].label == "Reunião");

        let mut sounds = block("soundboard", 4, 2);
        assert_eq!(all_board_keys(&sounds, &system, &signals).unwrap().len(), 6);
        sounds.options.insert("sounds".to_owned(), "Vinheta | file:abc".to_owned());
        let keys = all_board_keys(&sounds, &system, &signals).unwrap();
        assert_eq!(keys[0].cmd, BoardCmd::Deck(GadgetsDeckCommandV1::SoundCue { cue_id: "file:abc".to_owned() }));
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

    /// Confere que a opção salva vence o título e que blocos antigos mantêm a leitura do texto.
    #[test]
    fn metrica_salva_prevalece_e_texto_antigo_continua_valendo() {
        let mut w = block("chart", 2, 1);
        w.id = "b_1".to_owned();
        w.title = "Gráfico".to_owned();
        w.sub = String::new();
        assert_eq!(board_metric(&w, "net"), "net");
        w.title = "Placa de vídeo".to_owned();
        assert_eq!(board_metric(&w, "net"), "gpu");
        w.options.insert("metrics".to_owned(), r#"["ram","cpu"]"#.to_owned());
        assert_eq!(board_metric(&w, "net"), "ram");
        w.options.insert("metrics".to_owned(), r#"["down","up"]"#.to_owned());
        assert_eq!(board_metric(&w, "cpu"), "net");
        // "Programa" contém "ram", mas não é uma leitura de memória.
        let mut old = block("stat", 1, 1);
        old.title = "Programa".to_owned();
        old.sub = String::new();
        assert_eq!(board_metric(&old, "cpu"), "cpu");
    }

    /// Confere a ausência de leitura, o histórico de memória e as duas ordens de processos.
    #[test]
    fn telemetria_da_placa_mostra_ausencia_historico_e_ordem() {
        let mut system = GadgetsSystemTelemetryV1::default();
        let mut card = BoardCard::default();
        metric_card(&mut card, "cpu", &system, 1);
        assert_eq!(card.value, "--");
        assert_eq!(card.percent, None);
        system.collected_at_epoch = 1;
        system.memory_used_percent = 60;
        system.memory_history = vec![50, 60];
        let mut card = BoardCard::default();
        metric_card(&mut card, "ram", &system, 1);
        assert_eq!((card.value.as_str(), card.samples.as_slice()), ("60%", [50u8, 60].as_slice()));
        let process = |name: &str, memory_mb, cpu_percent_tenths| tokibi_contracts::gadgets_hub::GadgetsProcessSampleV1 {
            name: name.to_owned(), memory_mb, cpu_percent_tenths, ..Default::default()
        };
        system.top_processes = vec![process("grande", 900, 5), process("ativo", 100, 321)];
        let mut w = block("topprocs", 2, 2);
        let (signals, feed) = (GadgetsLiveSignalsV1::default(), BoardFeed::default());
        let mut card = BoardCard::default();
        assert!(deck_card(&w, &signals, &system, &feed, "12:00", &mut card));
        assert_eq!((card.rows[0].label.as_str(), card.rows[0].text.as_str()), ("ativo", "32,1%"));
        w.options.insert("sort".to_owned(), "ram".to_owned());
        assert!(deck_card(&w, &signals, &system, &feed, "12:00", &mut card));
        assert_eq!((card.rows[0].label.as_str(), card.rows[0].text.as_str()), ("grande", "900 MB"));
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

    /// Cartão pronto, como vai para a placa.
    fn drawn(w: &GadgetsWidgetPlacementV1, signals: &GadgetsLiveSignalsV1, feed: &BoardFeed) -> BoardCard {
        let mut card = BoardCard::default();
        assert!(deck_card(w, signals, &GadgetsSystemTelemetryV1::default(), feed, "12:00", &mut card));
        card
    }

    #[test]
    fn contagem_nota_e_titulo_usam_as_opcoes() {
        let signals = GadgetsLiveSignalsV1 { local_date: "2026-12-24".to_owned(), ..Default::default() };
        let feed = BoardFeed::default();
        let mut w = block("countdown", 2, 1);
        let card = drawn(&w, &signals, &feed);
        assert_eq!((card.label.as_str(), card.value.as_str(), card.sub.as_str()), ("ANO NOVO", "7 dias", "e 12h00"));
        w.options.insert("target".to_owned(), "2026-12-26T18:30".to_owned());
        w.options.insert("label".to_owned(), "Viagem".to_owned());
        w.options.insert("showHours".to_owned(), "false".to_owned());
        let card = drawn(&w, &signals, &feed);
        assert_eq!((card.label.as_str(), card.value.as_str(), card.sub.as_str()), ("VIAGEM", "2 dias", ""));
        let mut note = block("note", 2, 1);
        assert_eq!(drawn(&note, &signals, &feed).value, "Escreva o texto nas opções");
        note.options.insert("text".to_owned(), " Pagar\nluz ".to_owned());
        note.options.insert("color".to_owned(), "#38bdf8".to_owned());
        let card = drawn(&note, &signals, &feed);
        assert_eq!((card.value.as_str(), card.accent.as_str()), ("Pagar luz", "#38bdf8"));
        for bad in ["azul", "#38bdfé", "#12345"] {
            note.options.insert("color".to_owned(), bad.to_owned());
            assert_eq!(drawn(&note, &signals, &feed).accent, "#fbbf24");
        }
    }

    #[test]
    fn tarefas_viram_teclas_e_a_pendente_aparece() {
        let task = |id: usize, done: bool| tokibi_contracts::gadgets_hub::PanelTaskViewV1 { id: format!("1:t{id}"), title: format!("t{id}"), done };
        let mut signals = GadgetsLiveSignalsV1::default();
        let feed = BoardFeed::default();
        let mut w = block("checklist", 2, 2);
        assert_eq!(drawn(&w, &signals, &feed).value, "Escreva os itens nas opções");
        w.options.insert("source".to_owned(), "routines".to_owned());
        assert_eq!(drawn(&w, &signals, &feed).sub, "Crie em Rotinas, no PC");
        // Seis tarefas em quatro lugares: as quatro pendentes, na ordem da lista.
        signals.board_checklists.insert("b1".to_owned(), (0..6).map(|id| task(id, id < 2)).collect());
        let system = GadgetsSystemTelemetryV1::default();
        let shown = |w: &GadgetsWidgetPlacementV1, signals: &GadgetsLiveSignalsV1| {
            board_keys_for(w, &system, signals).unwrap().iter().map(|key| format!("{}{}", key.label, if key.on { "x" } else { "" })).collect::<Vec<_>>()
        };
        assert_eq!(shown(&w, &signals), ["t2", "t3", "t4", "t5"]);
        let card = drawn(&w, &signals, &feed);
        assert_eq!((card.kind, card.label.as_str(), card.rows.len()), ("keys", "TAREFAS 2/6", 4));
        // Sobrando lugar, as feitas voltam sem mudar de posição.
        signals.board_checklists.insert("b1".to_owned(), (0..6).map(|id| task(id, id != 3 && id != 5)).collect());
        assert_eq!(shown(&w, &signals), ["t0x", "t1x", "t3", "t5"]);
        let keys = board_keys_for(&w, &system, &signals).unwrap();
        assert_eq!(keys[0].cmd, BoardCmd::Task { id: "1:t0".to_owned(), done: false });
        assert_eq!(keys[2].cmd, BoardCmd::Task { id: "1:t3".to_owned(), done: true });
        // Uma célula só mostra a contagem.
        (w.w, w.h) = (1, 1);
        assert!(board_keys_for(&w, &system, &signals).is_none());
        let card = drawn(&w, &signals, &feed);
        assert_eq!((card.kind, card.value.as_str(), card.percent), ("info", "4/6", Some(66)));
    }

    #[test]
    fn relogio_de_outra_cidade_usa_o_fuso() {
        // 2026-12-24 12:00 em São Paulo (UTC-3) são 15:00 UTC.
        let signals = GadgetsLiveSignalsV1 { local_date: "2026-12-24".to_owned(), ..Default::default() };
        let mut feed = BoardFeed { now_epoch: days_from_civil(2026, 12, 24) * 86_400 + 15 * 3600 + 20, ..Default::default() };
        feed.zones = [("Asia/Tokyo", 540), ("America/Los_Angeles", -480), ("Asia/Kolkata", 330), ("America/Sao_Paulo", -180)]
            .map(|(name, offset)| (name.to_owned(), offset))
            .into();
        let mut w = block("analog", 2, 2);
        let mut at = |zone: &str| {
            w.options.insert("zone".to_owned(), zone.to_owned());
            let card = drawn(&w, &signals, &feed);
            (card.value, card.sub)
        };
        let pair = |value: &str, sub: &str| (value.to_owned(), sub.to_owned());
        assert_eq!(at("Asia/Tokyo"), pair("00:00", "Amanhã · +12 h"));
        assert_eq!(at("America/Los_Angeles"), pair("07:00", "Hoje · -5 h"));
        assert_eq!(at("Asia/Kolkata"), pair("20:30", "Hoje · +8h30"));
        assert_eq!(at("America/Sao_Paulo"), pair("12:00", "Hoje · mesma hora"));
        assert_eq!(at("Marte"), pair("--:--", "Fuso não encontrado"));
        assert_eq!(at("").0, "12:00");
        w.options.insert("zone".to_owned(), "America/Los_Angeles".to_owned());
        assert_eq!(drawn(&w, &signals, &feed).label, "LOS ANGELES");
        (w.h, _) = (1, w.options.insert("label".to_owned(), "Ana".to_owned()));
        let card = drawn(&w, &signals, &feed);
        assert_eq!((card.label.as_str(), card.sub.as_str()), ("ANA", "Ana · Hoje · -5 h"));
        assert_eq!(zone_clock(1430, 1450), pair("23:50", "Ontem · -0h15"));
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
        let mut signals = GadgetsLiveSignalsV1::default();
        signals.media_sessions = vec![tokibi_contracts::gadgets_hub::GadgetsMediaSessionInfoV1 {
            id: "spotify".to_owned(), selected: true, can_shuffle: true, can_repeat: true, ..Default::default()
        }];
        // Sem os detalhes ricos o JSON ainda leva as teclas e as barras.
        let json = crate::esp32_board::board_json_for_esp32(
            &page,
            &signals,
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
            &block("nao-existe", 1, 1),
            &GadgetsLiveSignalsV1::default(),
            &GadgetsSystemTelemetryV1::default(),
            &BoardFeed::default(),
            "12:00",
            &mut card
        ));
    }

    /// Saída de áudio de teste.
    fn output(id: &str, name: &str, is_default: bool) -> GadgetsAudioEndpointV1 {
        GadgetsAudioEndpointV1 { id: id.to_owned(), name: name.to_owned(), volume_percent: 40, is_default, ..Default::default() }
    }

    /// A tecla troca a saída na função escolhida e usa o rótulo do usuário.
    #[test]
    fn escolha_da_saida_troca_o_dispositivo_padrao() {
        let mut system = GadgetsSystemTelemetryV1::default();
        system.audio.outputs = vec![output("out_0", "Alto-falantes (Realtek)", true), output("out_1", "Fones (USB)", false)];
        system.audio.outputs[1].is_default_communications = true;
        let mut w = block("audio-outputs", 2, 1);
        w.options.insert("labels".to_owned(), "fones = Headset\nsem rótulo".to_owned());
        let keys = board_keys_for(&w, &system, &GadgetsLiveSignalsV1::default()).unwrap();
        assert_eq!((keys[0].on, keys[1].on, keys[1].label.as_str()), (true, false, "Headset"));
        w.options.insert("role".to_owned(), "communications".to_owned());
        let keys = board_keys_for(&w, &system, &GadgetsLiveSignalsV1::default()).unwrap();
        assert!(keys[1].on);
        assert_eq!(keys[1].cmd, BoardCmd::Audio(GadgetsAudioControlCommandV1::SetDefaultDevice {
            device_id: "out_1".to_owned(),
            role: "communications".to_owned(),
        }));
    }

    /// Aplicativo e dispositivo escolhidos valem mesmo ausentes: o cartão não passa a controlar outro.
    #[test]
    fn cartao_de_audio_respeita_o_alvo_escolhido() {
        let signals = GadgetsLiveSignalsV1::default();
        let mut system = GadgetsSystemTelemetryV1::default();
        system.audio.outputs = vec![output("out_0", "Alto-falantes", true), output("out_1", "Fones", false)];
        system.audio.app_sessions = ["sys", "pid_1", "pid_2"]
            .iter()
            .zip(["Sons do sistema", "Spotify", "Chrome"])
            .map(|(key, name)| GadgetsAudioSessionV1 {
                session_key: (*key).to_owned(),
                app_name: name.to_owned(),
                active: true,
                ..Default::default()
            })
            .collect();
        let mut app = block("app-volume", 2, 2);
        let levels = board_levels_for(&app, &system, &signals).unwrap();
        assert_eq!((levels.len(), &levels[0].target), (1, &LevelTarget::App("pid_1".to_owned())));
        app.options.insert("application".to_owned(), "chrome".to_owned());
        assert_eq!(board_levels_for(&app, &system, &signals).unwrap()[0].target, LevelTarget::App("pid_2".to_owned()));
        app.options.insert("application".to_owned(), "Discord".to_owned());
        assert_eq!(board_levels_for(&app, &system, &signals).unwrap()[0].target, LevelTarget::None);
        let mut device = block("device-volume", 2, 2);
        device.options.insert("device".to_owned(), "fones".to_owned());
        assert_eq!(board_levels_for(&device, &system, &signals).unwrap()[0].target, LevelTarget::Device("out_1".to_owned()));
        device.options.insert("device".to_owned(), "HDMI".to_owned());
        assert_eq!(board_levels_for(&device, &system, &signals).unwrap()[0].target, LevelTarget::None);
    }

    /// As escolhas do cartão valem na placa: disco, placa de vídeo, saída de som, sessões, repositórios e avisos.
    #[test]
    fn cards_show_only_what_was_chosen() {
        use tokibi_contracts::gadgets_hub::{GadgetsAiSessionItemV1, GadgetsDiskTelemetryV1, GadgetsGithubPrItemV1, GadgetsGpuV1};
        let disk = |mount: &str| GadgetsDiskTelemetryV1 { mount: mount.to_owned(), used_percent: 50, ..Default::default() };
        let system = GadgetsSystemTelemetryV1 {
            collected_at_epoch: 1,
            gpu_name: "NVIDIA GeForce RTX 4070".to_owned(),
            gpu_percent: 80,
            gpu_vram_total_mb: 12_288,
            gpus: vec![GadgetsGpuV1 { name: "Intel UHD".to_owned(), percent: 7, ..Default::default() }],
            disks: vec![disk("C:"), disk("D:")],
            ..Default::default()
        };
        let pr = |repo: &str, number: u32| GadgetsGithubPrItemV1 { repo: repo.to_owned(), number, title: repo.to_owned(), ..Default::default() };
        let session = |provider: &str, state: &str| GadgetsAiSessionItemV1 { provider: provider.to_owned(), state: state.to_owned(), ..Default::default() };
        let mut signals = GadgetsLiveSignalsV1 {
            ai_sessions: vec![session("claude", "working"), session("codex", "waiting"), session("codex", "idle")],
            dev_working_agents: 1,
            dev_waiting_agents: 1,
            ..Default::default()
        };
        signals.github_summary.status = "ready".to_owned();
        signals.github_summary.review_requested_count = 9;
        signals.github_summary.review_requests = vec![pr("blog", 1)];
        signals.github_summary.open_prs_count = 2;
        signals.github_summary.my_prs = vec![pr("tokibi", 2), pr("blog", 3)];
        let feed = BoardFeed {
            notifications: vec![("Backup".to_owned(), "ok".to_owned(), "ok".to_owned()), ("Build".to_owned(), "falhou".to_owned(), "error".to_owned())],
            ..Default::default()
        };
        let card = |kind: &str, options: &[(&str, &str)]| {
            let mut w = block(kind, 2, 2);
            w.options = options.iter().map(|(key, value)| ((*key).to_owned(), (*value).to_owned())).collect();
            crate::esp32_board::board_card(&w, &signals, &system, "10:00", true, &[])
        };
        let labels = |card: &BoardCard| card.rows.iter().map(|row| row.label.clone()).collect::<Vec<_>>();
        assert_eq!(labels(&card("meters", &[])), ["RAM", "VRAM", "C:", "D:"]);
        assert_eq!(labels(&card("meters", &[("items", r#"["D:"]"#)])), ["D:"]);
        assert_eq!(card("meters", &[("items", r#"["Z:"]"#)]).kind, "info");
        assert_eq!(card("gpu", &[]).sub, "RTX 4070");
        let intel = card("gpu", &[("gpu", "Intel UHD")]);
        assert_eq!((intel.value.as_str(), intel.percent), ("7%", Some(7)));
        assert_eq!(card("gpu", &[("gpu", "GTX 1060")]).value, "Ausente");
        assert_eq!(card("volume", &[]).kind, "volume");
        assert_eq!(card("volume", &[("device", "Fones")]).kind, "levels");
        let codex = card("sessions", &[("providers", r#"["codex"]"#)]);
        assert_eq!((codex.value.as_str(), codex.sub.as_str()), ("2 sessões", "0 trabalhando · 1 esperando"));
        assert_eq!(card("sessions", &[("hideIdle", "true")]).value, "2 sessões");
        assert_eq!(card("github", &[]).value, "9 para revisar");
        let mine = card("github", &[("show", "mine"), ("repos", r#"["blog"]"#)]);
        assert_eq!((mine.value.as_str(), mine.rows.len()), ("1 PR aberto", 1));
        let mut inbox = BoardCard::default();
        let mut w = block("inbox", 2, 2);
        w.options.insert("level".to_owned(), "error".to_owned());
        deck_card(&w, &signals, &system, &feed, "10:00", &mut inbox);
        assert_eq!((inbox.value.as_str(), inbox.rows.len()), ("1 aviso", 1));
    }

    /// Player de teste com todos os comandos.
    fn player(id: &str, name: &str, playing: bool, selected: bool) -> tokibi_contracts::gadgets_hub::GadgetsMediaSessionInfoV1 {
        tokibi_contracts::gadgets_hub::GadgetsMediaSessionInfoV1 {
            id: id.to_owned(),
            app_name: name.to_owned(),
            title: format!("Faixa {name}"),
            playing,
            selected,
            can_seek: true,
            can_repeat: true,
            pos_sec: Some(30),
            dur_sec: Some(120),
            repeat: "track".to_owned(),
            ..Default::default()
        }
    }

    /// O player fixado recebe o comando, e um player fechado não repassa o toque a outro.
    #[test]
    fn cartao_de_midia_controla_somente_o_player_fixado() {
        let system = GadgetsSystemTelemetryV1::default();
        let mut signals = GadgetsLiveSignalsV1::default();
        signals.media_sessions = vec![player("chrome", "Google Chrome", true, true), player("spotify", "Spotify", false, false)];
        signals.music_playing = true;
        let mut w = block("media-remote", 3, 1);
        let keys = board_keys_for(&w, &system, &signals).unwrap();
        assert_eq!((keys.len(), keys[1].label.as_str()), (3, "Pausar"));
        w.options.insert("player".to_owned(), "spotify".to_owned());
        let keys = board_keys_for(&w, &system, &signals).unwrap();
        assert_eq!(keys[1].label, "Tocar");
        assert_eq!(keys[1].cmd, BoardCmd::Deck(GadgetsDeckCommandV1::MediaControl {
            action: "playpause".to_owned(), source_id: Some("spotify".to_owned()), position_sec: None,
        }));
        let mut modes = block("media-modes", 2, 1);
        modes.options.insert("player".to_owned(), "Spotify".to_owned());
        let keys = board_keys_for(&modes, &system, &signals).unwrap();
        assert_eq!((keys.len(), keys[0].label.as_str(), keys[0].on), (1, "Repetir uma", true));
        w.widget_type = "media-seek".to_owned();
        let bars = board_levels_for(&w, &system, &signals).unwrap();
        assert_eq!(bars[0].target, LevelTarget::Seek { dur: 120, source: Some("spotify".to_owned()) });
        w.options.insert("player".to_owned(), "vlc".to_owned());
        assert_eq!(board_levels_for(&w, &system, &signals).unwrap()[0].target, LevelTarget::None);
        w.widget_type = "media-remote".to_owned();
        assert!(board_keys_for(&w, &system, &signals).unwrap().is_empty());
    }

    /// Prazo do cartão, cancelamento à vista e letra somente com a busca autorizada.
    #[test]
    fn timer_e_letra_respeitam_as_opcoes() {
        let system = GadgetsSystemTelemetryV1::default();
        let mut signals = GadgetsLiveSignalsV1::default();
        let mut w = block("media-sleep", 1, 1);
        w.options.insert("minutes".to_owned(), "45".to_owned());
        assert_eq!(sleep_minutes(&w), vec![45, 15, 30, 60]);
        signals.music_sleep_remaining_sec = Some(61);
        assert_eq!(board_keys_for(&w, &system, &signals).unwrap()[0].label, "Parar 2m");
        signals.lyrics_status = "synced".to_owned();
        signals.lyrics_lines = [(0, "Um"), (5_000, "Dois")]
            .iter()
            .map(|(t, text)| tokibi_contracts::gadgets_hub::GadgetsLyricLineV1 { time_ms: Some(*t), text: (*text).to_owned() })
            .collect();
        signals.music_pos_sec = Some(4);
        let mut w = block("lyrics", 4, 1);
        let value = |w: &GadgetsWidgetPlacementV1, signals: &GadgetsLiveSignalsV1| {
            let mut card = BoardCard::default();
            assert!(deck_card(w, signals, &system, &BoardFeed::default(), "00:00", &mut card));
            card.value
        };
        assert_eq!(value(&w, &signals), "Ligue a busca nas opções");
        w.options.insert("lookup".to_owned(), "true".to_owned());
        assert_eq!(value(&w, &signals), "Um");
        w.options.insert("offset".to_owned(), "1500".to_owned());
        assert_eq!(value(&w, &signals), "Dois");
    }

    /// O volume do player é achado sem confundir o Edge com o WebView de outros aplicativos.
    #[test]
    fn sessao_do_mixer_corresponde_ao_player() {
        let sessions: Vec<_> = [("pid_1", "msedgewebview2"), ("pid_2", "msedge"), ("pid_3", "Spotify")]
            .iter()
            .map(|(key, name)| GadgetsAudioSessionV1 { session_key: (*key).to_owned(), app_name: (*name).to_owned(), ..Default::default() })
            .collect();
        let find = |id: &str| crate::gadgets_hub::media_audio_session_key(id, &sessions);
        assert_eq!(find("edge").as_deref(), Some("pid_2"));
        assert_eq!(find("spotify").as_deref(), Some("pid_3"));
        assert_eq!(find("tokibi"), None);
        assert_eq!(find("chrome_2"), None);
    }

    /// O brilho segue a tela escolhida e o console pode ficar sem enviar teclas.
    #[test]
    fn brilho_e_console_respeitam_as_opcoes() {
        let signals = GadgetsLiveSignalsV1::default();
        let mut system = GadgetsSystemTelemetryV1::default();
        system.displays = [("ddc_0", "LG"), ("ddc_1", "Dell")]
            .iter()
            .map(|(id, name)| tokibi_contracts::gadgets_hub::GadgetsMonitorBrightnessV1 {
                monitor_id: (*id).to_owned(), name: (*name).to_owned(), supports_control: true, ..Default::default()
            })
            .collect();
        let mut w = block("brightness", 2, 2);
        assert_eq!(board_levels_for(&w, &system, &signals).unwrap().len(), 2);
        for wanted in ["dell", "ddc_1"] {
            w.options.insert("device".to_owned(), wanted.to_owned());
            let rows = board_levels_for(&w, &system, &signals).unwrap();
            assert_eq!((rows.len(), &rows[0].target), (1, &LevelTarget::Display("ddc_1".to_owned())));
        }
        w.options.insert("device".to_owned(), "AOC".to_owned());
        assert_eq!(board_levels_for(&w, &system, &signals).unwrap()[0].target, LevelTarget::None);
        let mut w = block("app-console", 4, 2);
        assert_eq!(board_keys_for(&w, &system, &signals).unwrap().len(), 8);
        w.options.insert("dial".to_owned(), "false".to_owned());
        assert_eq!(board_keys_for(&w, &system, &signals).unwrap().len(), 6);
        w.options.insert("control".to_owned(), "false".to_owned());
        assert!(board_keys_for(&w, &system, &signals).unwrap().is_empty());
    }

    /// Os atalhos escolhidos valem na ordem salva, e um atalho removido não vira outra ação.
    #[test]
    fn fala_na_placa_exige_o_microfone_escolhido() {
        let mut system = GadgetsSystemTelemetryV1::default();
        let mut w = block("push-to-talk", 1, 1);
        let keys = |w: &GadgetsWidgetPlacementV1, system: &GadgetsSystemTelemetryV1| {
            board_keys_for(w, system, &GadgetsLiveSignalsV1::default()).unwrap().len()
        };
        assert_eq!(keys(&w, &system), 1);
        w.options.insert("device".to_owned(), "Microfone USB".to_owned());
        assert_eq!(keys(&w, &system), 0);
        system.audio.push_to_talk_active = true;
        assert_eq!(keys(&w, &system), 1);
    }

    #[test]
    fn atalhos_escolhidos_nao_sao_trocados_por_outros() {
        let shortcuts: Vec<_> = ["a-1", "b_2", "c"]
            .iter()
            .map(|id| tokibi_contracts::gadgets_hub::GadgetsShortcutV1 {
                id: (*id).to_owned(), label: (*id).to_owned(), icon: String::new(), color: String::new(),
                action: tokibi_contracts::gadgets_hub::GadgetsShortcutActionV1::Url, target: String::new(), args: String::new(),
                cwd: String::new(), toggle: false, active: false, long_press_id: String::new(),
            })
            .collect();
        let ids = |w: &GadgetsWidgetPlacementV1| {
            crate::esp32_board::esp32_board_keys(w, &shortcuts).iter().map(|s| s.id.clone()).collect::<Vec<_>>()
        };
        let mut w = block("shortcuts", 4, 2);
        assert_eq!(ids(&w).len(), 3);
        for saved in ["[\"c\",\"a-1\"]", "c,a-1", "c\na-1"] {
            w.options.insert("ids".to_owned(), saved.to_owned());
            assert_eq!(ids(&w), ["c", "a-1"]);
        }
        w.options.insert("ids".to_owned(), "[\"sumiu\"]".to_owned());
        assert!(ids(&w).is_empty());
        assert!(ids(&block("hotkeys", 4, 2)).is_empty());
        let mut w = block("button", 1, 1);
        assert_eq!(ids(&w), ["a-1"]);
        w.options.insert("id".to_owned(), "sumiu".to_owned());
        assert!(ids(&w).is_empty());
    }

    /// Bateria do celular, faixa de cuidado e lista de aparelhos usam leituras diferentes.
    #[test]
    fn cartoes_de_bateria_usam_a_leitura_certa() {
        let signals = GadgetsLiveSignalsV1::default();
        let mut system = GadgetsSystemTelemetryV1::default();
        let mut feed = BoardFeed::default();
        let read = |w: &GadgetsWidgetPlacementV1, system: &GadgetsSystemTelemetryV1, feed: &BoardFeed| {
            let mut card = BoardCard::default();
            assert!(deck_card(w, &signals, system, feed, "00:00", &mut card));
            (card.value, card.sub, card.rows.len())
        };
        let mut care = block("chargecare", 2, 1);
        assert_eq!(read(&care, &system, &feed).0, "--");
        system.battery_present = true;
        system.battery_percent = Some(90);
        system.battery_charging = true;
        // Sem o celular, só o cuidado com a bateria passa a usar o PC.
        assert_eq!(read(&block("battery", 2, 1), &system, &feed).0, "--");
        assert_eq!(read(&care, &system, &feed).1, "Pode tirar do carregador");
        feed.phone_battery = Some((25, false));
        assert_eq!(read(&care, &system, &feed).1, "Na faixa ideal");
        care.options.insert("low".to_owned(), "30".to_owned());
        assert_eq!(read(&care, &system, &feed).1, "Hora de carregar");
        system.device_batteries = vec![tokibi_contracts::gadgets_hub::GadgetsDeviceBatteryV1 { name: "Fone".to_owned(), percent: 60 }];
        let mut list = block("batteries", 2, 2);
        assert_eq!(read(&list, &system, &feed).2, 3);
        list.options.insert("phone".to_owned(), "false".to_owned());
        assert_eq!(read(&list, &system, &feed).2, 2);
    }

    #[test]
    fn hora_exata_e_avisos_seguem_as_opcoes() {
        assert_eq!(spoken_time(10 * 60 + 41, false), "dez e quarenta e um");
        assert_eq!(spoken_time(13 * 60 + 17, false), "uma e dezessete");
        let mut feed = BoardFeed::default();
        let mut system = GadgetsSystemTelemetryV1::default();
        let send = |key: &str, value: &str| crate::deck_board_link::PushedValue { key: key.to_owned(), value: value.to_owned(), ..Default::default() };
        feed.pushed = vec![send("phone_battery", "80"), send("sala", "21"), send("onair", "0")];
        let read = |w: &GadgetsWidgetPlacementV1, system: &GadgetsSystemTelemetryV1, feed: &BoardFeed| {
            let mut card = BoardCard::default();
            assert!(deck_card(w, &GadgetsLiveSignalsV1::default(), system, feed, "00:00", &mut card));
            (card.value, card.live)
        };
        let mut push = block("push", 2, 1);
        assert_eq!(read(&push, &system, &feed).0, "21");
        push.options.insert("key".to_owned(), "falta".to_owned());
        assert_eq!(read(&push, &system, &feed).0, "--");
        let mut air = block("onair", 2, 1);
        assert!(!read(&air, &system, &feed).1);
        system.camera_in_use = true;
        assert!(read(&air, &system, &feed).1);
        air.options.insert("source".to_owned(), "mic".to_owned());
        assert!(!read(&air, &system, &feed).1);
        feed.pushed[2].value = "1".to_owned();
        assert!(read(&air, &system, &feed).1);
        assert!(read(&block("meeting-status", 2, 1), &system, &feed).1);
    }

    #[test]
    fn cambio_e_cripto_seguem_as_opcoes() {
        assert_eq!(money(1_234_567.891, "BRL"), "R$ 1.234.567,89");
        assert_eq!(money(0.1723, "USD"), "US$ 0,1723");
        assert_eq!(percent_change(-1.25), "-1,3%");
        assert_eq!(percent_change(-0.01), "+0,0%");
        let mut signals = GadgetsLiveSignalsV1::default();
        signals.web.rates = [("EUR", vec![1.0, 1.0]), ("USD", vec![1.0, 1.1]), ("BRL", vec![6.0, 6.6])].map(|(k, v)| (k.to_owned(), v)).into();
        let read = |w: &GadgetsWidgetPlacementV1, signals: &GadgetsLiveSignalsV1| {
            let mut card = BoardCard::default();
            assert!(deck_card(w, signals, &GadgetsSystemTelemetryV1::default(), &BoardFeed::default(), "00:00", &mut card));
            (card.value, card.rows.iter().map(|r| format!("{}|{}", r.label, r.text)).collect::<Vec<_>>())
        };
        let mut w = block("exchange", 2, 2);
        assert_eq!(read(&w, &signals).1, vec!["USD +0,0%|R$ 6,00", "EUR +10,0%|R$ 6,60"]);
        w.options.insert("symbols".to_owned(), "[\"BRL\"]".to_owned());
        w.options.insert("base".to_owned(), "usd".to_owned());
        assert_eq!(read(&w, &signals).1, vec!["BRL +0,0%|US$ 0,1667"]);
        assert_eq!(read(&block("crypto", 2, 2), &signals).0, "Buscando");
        assert_eq!(read(&block("feeds", 2, 2), &signals).0, "Escolha os sites nas opções");
    }

    #[test]
    fn noticias_e_companion_seguem_as_opcoes() {
        assert_eq!([short_age(0, 100), short_age(100, 130), short_age(100, 2_000), short_age(100, 8_000), short_age(100, 200_000)], ["", "agora", "31 min", "2 h", "2 d"]);
        let story = |title: &str, epoch: i64| tokibi_contracts::gadgets_hub::GadgetsWebArticleV1 { title: title.to_owned(), epoch, ..Default::default() };
        let mut signals = GadgetsLiveSignalsV1 { companion_badge: "Dançando".to_owned(), ritual_done: 2, ritual_total: 5, dev_commits_today: 3, ..Default::default() };
        signals.web.stories = vec![story("Votada", 1_000), story("Nova", 9_000)];
        let feed = BoardFeed { now_epoch: 12_600, ..BoardFeed::default() };
        let read = |kind: &str, options: &[(&str, &str)]| {
            let mut w = block(kind, 2, 2);
            w.options = options.iter().map(|(key, value)| ((*key).to_owned(), (*value).to_owned())).collect();
            let mut card = BoardCard::default();
            assert!(deck_card(&w, &signals, &GadgetsSystemTelemetryV1::default(), &feed, "00:00", &mut card));
            (card.value, card.sub, card.rows.iter().map(|row| format!("{}|{}", row.label, row.text)).collect::<Vec<_>>())
        };
        assert_eq!(read("hackernews", &[]).2, ["Votada|3 h", "Nova|1 h"]);
        assert_eq!(read("hackernews", &[("order", "new"), ("showTime", "false")]).2, ["Nova|", "Votada|"]);
        assert_eq!(read("companion", &[]).1, "Ritual 2/5 · Commits 3");
        let quiet = read("companion", &[("showStatus", "false"), ("details", "none")]);
        assert_eq!((quiet.0.as_str(), quiet.1.as_str()), ("Tokibi", ""));
        assert_eq!(read("companion", &[("details", "ritual")]).1, "Ritual 2/5");
    }

    #[test]
    fn imagem_ocupa_o_espaco_da_capa() {
        use crate::esp32_board::{BoardArt, esp32_page_art};
        let mut signals = GadgetsLiveSignalsV1::default();
        let mut w = block("image", 2, 2);
        w.options = [("url", "https://a.dev/x.png"), ("caption", "Praia")].map(|(k, v)| (k.to_owned(), v.to_owned())).into();
        let read = |signals: &GadgetsLiveSignalsV1| {
            let mut card = BoardCard::default();
            assert!(deck_card(&w, signals, &GadgetsSystemTelemetryV1::default(), &BoardFeed::default(), "00:00", &mut card));
            (card.kind, card.value, card.art)
        };
        assert_eq!(read(&signals), ("photo", "Buscando a imagem".to_owned(), 0));
        let image = tokibi_contracts::gadgets_hub::GadgetsCardImageV1 {
            source: "https://a.dev/x.png|0".to_owned(),
            id: "000000ff".to_owned(),
            status: "ready".to_owned(),
        };
        signals.images = vec![image];
        assert_eq!(read(&signals), ("photo", "Praia".to_owned(), 255));
        let mut page = crate::esp32_board::esp32_board_page(&crate::gadgets_hub::default_gadgets_config(), "");
        page.board_widgets = vec![w.clone()];
        assert_eq!(esp32_page_art(&page, &signals), Some(BoardArt::Picture("000000ff")));
        page.board_widgets.push(block("media", 2, 1));
        signals.music_artwork_data_url = Some("data:".to_owned());
        assert_eq!(esp32_page_art(&page, &signals), Some(BoardArt::Track("data:")));
    }
}
