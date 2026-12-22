//! Leitor do conteúdo de mídia que aplicativos publicam na sessão global do Windows.

use std::{
    collections::HashMap,
    sync::{
        mpsc::{self, Sender},
        Arc, RwLock,
    },
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde::Serialize;
use tauri::{AppHandle, Emitter, EventTarget, Manager};
use windows::{
    Graphics::Imaging::{
        BitmapAlphaMode, BitmapDecoder, BitmapEncoder, BitmapInterpolationMode, BitmapPixelFormat,
        BitmapTransform, ColorManagementMode, ExifOrientationMode,
    },
    Media::Control::{
        GlobalSystemMediaTransportControlsSession,
        GlobalSystemMediaTransportControlsSessionManager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus,
    },
    Storage::Streams::{DataReader, InMemoryRandomAccessStream},
    Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_MULTITHREADED},
};

use crate::{
    media_browser::BrowserBridge,
    media_icon,
    media_local::{self, LocalMediaAction, LocalMediaSession, LocalMediaTarget},
    top_notch::TopNotchState,
};

const EVENT: &str = "top-notch-media";
const MAX_SOURCE_IMAGE_BYTES: u64 = 8 * 1024 * 1024;
const MAX_INLINE_ARTWORK_BYTES: u64 = 16 * 1024;
const ARTWORK_EDGE: u32 = 112;
const WINRT_TICKS_PER_SECOND: i64 = 10_000_000;
const FILETIME_TO_UNIX_EPOCH_TICKS: i64 = 116_444_736_000_000_000;
const DAW_SOUND_HOLD: Duration = Duration::from_millis(2_500);

/// Mídia atual para o iframe, publicada pelo Windows ou confirmada pela extensão pareada.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct MediaSnapshot {
    pub revision: u64,
    pub available: bool,
    pub playing: bool,
    /// Categoria semântica do card exibido no Notch (`"media"` para áudio/vídeo ou `"game"` para jogo Steam).
    pub activity_kind: String,
    pub provider: String,
    pub title: String,
    pub artist: String,
    pub artwork_data_url: Option<String>,
    pub favicon_data_url: Option<String>,
    pub position_seconds: Option<u32>,
    pub duration_seconds: Option<u32>,
    pub can_play_pause: bool,
    pub can_previous: bool,
    pub can_next: bool,
}

impl Default for MediaSnapshot {
    fn default() -> Self {
        Self {
            revision: 0,
            available: false,
            playing: false,
            activity_kind: "media".to_owned(),
            provider: String::new(),
            title: String::new(),
            artist: String::new(),
            artwork_data_url: None,
            favicon_data_url: None,
            position_seconds: None,
            duration_seconds: None,
            can_play_pause: false,
            can_previous: false,
            can_next: false,
        }
    }
}

/// Ação de transporte validada antes de chegar à sessão do Windows.
enum MediaAction {
    PlayPause,
    Previous,
    Next,
}

/// Destino ativo para encaminhar comandos de mídia (sessão SMTC ou player local Win32).
enum ActiveTarget {
    None,
    Smtc(GlobalSystemMediaTransportControlsSession),
    Local(LocalMediaTarget),
}
/// Pedido fechado e canal opcional de resposta para comandos ou despertares sob demanda.
struct MediaRequest {
    action: Option<MediaAction>,
    reply: Option<Sender<Result<(), &'static str>>>,
}

/// Canal de controles e último snapshot entre o Core e a thread que mantém as interfaces WinRT.
pub(crate) struct MediaHandle {
    sender: Sender<MediaRequest>,
    current: Arc<RwLock<MediaSnapshot>>,
}

impl MediaHandle {
    /// Envia somente uma ação enumerada e aguarda a confirmação do worker por até dois segundos.
    ///
    /// # Parâmetros
    /// - `action`: texto IPC comparado com as três operações de transporte permitidas.
    ///
    /// # Retorno
    /// `Ok(())` se a sessão aceitou a operação; caso contrário, erro curto sem metadados da mídia.
    pub(crate) fn control(&self, action: &str) -> Result<(), &'static str> {
        let action = match action {
            "play_pause" => MediaAction::PlayPause,
            "previous" => MediaAction::Previous,
            "next" => MediaAction::Next,
            _ => return Err("media_action_invalid"),
        };
        let (reply, response) = mpsc::channel();
        self.sender
            .send(MediaRequest {
                action: Some(action),
                reply: Some(reply),
            })
            .map_err(|_| "media_worker_unavailable")?;
        response
            .recv_timeout(Duration::from_secs(2))
            .map_err(|_| "media_control_timeout")?
    }

    /// Acorda imediatamente o worker de mídia quando uma superfície (Notch ou Barra) passa a ficar visível.
    pub(crate) fn wake(&self) {
        let _ = self.sender.send(MediaRequest {
            action: None,
            reply: None,
        });
    }

    /// Retorna uma cópia do estado atual para janelas que assinam o evento depois da primeira publicação.
    pub(crate) fn snapshot(&self) -> MediaSnapshot {
        self.current.read().map(|snapshot| snapshot.clone()).unwrap_or_default()
    }
}

/// Inicia a thread COM MTA responsável por consultar SMTC e publicar mudanças para a janela do Top Notch.
///
/// # Parâmetros
/// - `app`: handle clonável do aplicativo, usado somente para enviar o snapshot à janela autorizada.
///
/// # Retorno
/// Handle do canal de controle; a thread continua enquanto o aplicativo Windows estiver ativo.
pub(crate) fn start(app: AppHandle) -> MediaHandle {
    let (sender, receiver) = mpsc::channel::<MediaRequest>();
    let current = Arc::new(RwLock::new(MediaSnapshot::default()));
    let worker_current = Arc::clone(&current);
    let _ = std::thread::Builder::new()
        .name("tokibi-top-notch-media".into())
        .spawn(move || {
            if unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.is_err() {
                return;
            }
            let mut previous: Option<MediaSnapshot> = None;
            let mut revision = 0;
            let mut artwork_key = String::new();
            let mut artwork = None;
            let mut artwork_checked_at: Option<Instant> = None;
            // Releituras já feitas da capa da faixa atual: as primeiras são rápidas, porque o app costuma publicar
            // a miniatura um instante depois do título.
            let mut artwork_retries: u32 = 0;
            let mut icon_cache: HashMap<String, Option<String>> = HashMap::new();
            let wave_handle = crate::media_wave::start(app.clone());
            let manager = loop {
                match GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
                    .and_then(|operation| operation.join())
                {
                    Ok(manager) => break manager,
                    Err(_) => match receiver.recv_timeout(Duration::from_secs(5)) {
                        Ok(request) => {
                            if let Some(reply) = request.reply {
                                let _ = reply.send(Err("media_manager_unavailable"));
                            }
                        }
                        Err(mpsc::RecvTimeoutError::Disconnected) => {
                            unsafe { CoUninitialize() };
                            return;
                        }
                        Err(mpsc::RecvTimeoutError::Timeout) => {}
                    },
                }
            };
            let mut current_target = match select_session(&manager) {
                Some(session) => ActiveTarget::Smtc(session),
                None => ActiveTarget::None,
            };
            let mut last_playing_was_local = false;
            let mut daw_sound_hold: Option<(isize, Instant)> = None;
            let mut fast_poll = false;
            let mut idle_sleep = false;

            // Consulta novamente a sessão, aplica comandos pendentes e encerra quando o canal principal fecha.
            loop {
                let wait = if fast_poll {
                    Duration::from_millis(140)
                } else if idle_sleep {
                    Duration::from_secs(4)
                } else {
                    Duration::from_millis(900)
                };
                fast_poll = false;
                match receiver.recv_timeout(wait) {
                    Ok(request) => {
                        if let Some(action) = request.action {
                            let result = apply_action(&current_target, action);
                            if let Some(reply) = request.reply {
                                let _ = reply.send(result);
                            }
                            fast_poll = result.is_ok();
                        }
                    }
                    Err(mpsc::RecvTimeoutError::Disconnected) => break,
                    Err(mpsc::RecvTimeoutError::Timeout) => {}
                }

                let notch_enabled = app.try_state::<TopNotchState>()
                    .and_then(|state| state.0.lock().ok().map(|settings| settings.enabled))
                    .unwrap_or(false);
                let taskbar_enabled = crate::taskbar::notch_is_enabled(&app);
                // Widgets de mídia na barra também precisam da sessão, mesmo com o Notch inferior desligado.
                let taskbar_data = crate::taskbar::data_surface_enabled(&app);
                // Widgets na área de trabalho que leem mídia também mantêm a sessão ativa.
                let area_data = crate::desktop_area::needs_data(&app);
                let preview_enabled = crate::top_notch::preview_is_active(&app);
                let gadgets_enabled = crate::gadgets_hub_engine::media_bridge_is_needed(&app);
                let any_surface = notch_enabled || taskbar_data || area_data || preview_enabled || gadgets_enabled;
                if let Some(bridge) = app.try_state::<BrowserBridge>() {
                    bridge.set_enabled(any_surface);
                }

                if !any_surface {
                    // Em repouso absoluto sem consumidores, libera caches em RAM e evita varrer COM/WASAPI/Steam.
                    idle_sleep = true;
                    crate::performance_observability::record_smtc_idle_skip();
                    artwork = None;
                    artwork_key.clear();
                    artwork_checked_at = None;
                    artwork_retries = 0;
                    icon_cache.clear();
                    current_target = ActiveTarget::None;
                    last_playing_was_local = false;
                    daw_sound_hold = None;
                    wave_handle.update(crate::media_wave::WaveTarget::default());
                    continue;
                }
                idle_sleep = false;
                crate::performance_observability::record_smtc_poll();

                let session = select_session(&manager);
                let key = session.as_ref().map(media_key).unwrap_or_default();
                if key != artwork_key {
                    artwork = session.as_ref().and_then(read_artwork);
                    artwork_key = key;
                    artwork_checked_at = Some(Instant::now());
                    artwork_retries = 0;
                } else if artwork.is_none()
                    && artwork_checked_at.is_none_or(|last_check| {
                        // Seis tentativas por segundo e depois a cada 5 s (faixas sem capa não ficam sondando).
                        last_check.elapsed() >= Duration::from_secs(if artwork_retries < 6 { 1 } else { 5 })
                    })
                {
                    artwork = session.as_ref().and_then(read_artwork);
                    artwork_checked_at = Some(Instant::now());
                    artwork_retries = artwork_retries.saturating_add(1);
                }
                let mut snapshot = session.as_ref().map(read_session).unwrap_or_default();
                let smtc_source = session
                    .as_ref()
                    .and_then(|value| value.SourceAppUserModelId().ok())
                    .map(|value| value.to_string_lossy())
                    .unwrap_or_default();
                snapshot.artwork_data_url = artwork.clone();
                let mut browser_override = false;
                if any_surface {
                    browser_override = apply_browser_media(&app, &mut snapshot);
                }
                if snapshot.available
                    && snapshot.favicon_data_url.is_none()
                    && !browser_override
                    && !smtc_source.is_empty()
                    && !is_browser_source(&smtc_source)
                {
                    snapshot.favicon_data_url = cached_app_icon(&mut icon_cache, &smtc_source, false);
                }

                let (selected_snapshot, next_target, playing_local) = choose_media_source(
                    snapshot,
                    session,
                    browser_override,
                    any_surface,
                    last_playing_was_local,
                    &mut daw_sound_hold,
                    &mut icon_cache,
                );
                snapshot = selected_snapshot;
                current_target = next_target;
                last_playing_was_local = playing_local;

                if (!snapshot.available || !snapshot.playing)
                    && crate::top_notch::steam_in_media_enabled(&app)
                {
                    if let Some(steam_h) = app.try_state::<crate::steam_telemetry::SteamTelemetryHandle>() {
                        if let Some(active_game) = steam_h.probe().active_game {
                            snapshot = MediaSnapshot {
                                revision: 0,
                                available: true,
                                playing: false,
                                activity_kind: "game".to_owned(),
                                provider: "Steam".to_owned(),
                                title: clean_text(&active_game.title, 96),
                                artist: clean_text(&active_game.state_label, 72),
                                artwork_data_url: active_game.cover_data_url,
                                favicon_data_url: None,
                                position_seconds: Some(active_game.session_sec),
                                duration_seconds: None,
                                can_play_pause: false,
                                can_previous: false,
                                can_next: false,
                            };
                            current_target = ActiveTarget::None;
                        }
                    }
                }

                let wave_pid = match &current_target {
                    ActiveTarget::Local(local) => Some(local.pid),
                    ActiveTarget::Smtc(_) | ActiveTarget::None => None,
                };
                let wave_hint = if wave_pid.is_none() {
                    crate::media_wave::derive_process_hint(&smtc_source, Some(snapshot.provider.as_str()))
                } else {
                    None
                };
                wave_handle.update(crate::media_wave::WaveTarget {
                    active: snapshot.available && snapshot.playing,
                    pid: wave_pid,
                    process_hint: wave_hint,
                    notch_enabled,
                    taskbar_enabled,
                    preview_enabled,
                });

                snapshot.revision = revision;
                if previous.as_ref() != Some(&snapshot) {
                    revision += 1;
                    snapshot.revision = revision;
                    if let Ok(mut current) = worker_current.write() {
                        *current = snapshot.clone();
                    }
                    let _ = app.emit_to(EventTarget::webview_window("tokibi-top-notch"), EVENT, &snapshot);
                    if taskbar_data {
                        // Entrega a sessão de mídia a cada superfície da barra.
                        for label in crate::taskbar::surface_labels(&app) {
                            let _ = app.emit_to(EventTarget::webview_window(label), EVENT, &snapshot);
                        }
                    }
                    if area_data {
                        for label in crate::desktop_area::area_labels(&app) {
                            let _ = app.emit_to(EventTarget::webview_window(label), EVENT, &snapshot);
                        }
                    }
                    if preview_enabled {
                        let _ = app.emit_to(EventTarget::webview_window("main"), EVENT, &snapshot);
                    }
                    if gadgets_enabled {
                        crate::gadgets_hub_engine::notify_desktop_media_changed(&app);
                    }
                    previous = Some(snapshot);
                }
            }
            unsafe { CoUninitialize() };
        });
    MediaHandle { sender, current }
}

/// Seleciona primeiro o player em reprodução e usa a sessão corrente como reserva.
///
/// # Parâmetros
/// - `manager`: gerente WinRT da lista de sessões expostas pelo Windows.
///
/// # Retorno
/// Sessão atualmente em uso ou `None` quando nenhum player SMTC está disponível.
fn select_session(
    manager: &GlobalSystemMediaTransportControlsSessionManager,
) -> Option<GlobalSystemMediaTransportControlsSession> {
    let sessions = match manager.GetSessions() {
        Ok(sessions) => sessions,
        Err(_) => return manager.GetCurrentSession().ok(),
    };
    let count = sessions.Size().ok()?.min(8);
    // Examina no máximo oito sessões e encerra no primeiro player que informa reprodução ativa.
    for index in 0..count {
        let Ok(session) = sessions.GetAt(index) else { continue; };
        let playing = session.GetPlaybackInfo().ok()
            .and_then(|info| info.PlaybackStatus().ok())
            == Some(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing);
        if playing {
            return Some(session);
        }
    }
    manager.GetCurrentSession().ok()
}

/// Lê metadados, controles e duração do player SMTC sem acessar páginas ou arquivos do aplicativo.
///
/// # Parâmetros
/// - `session`: sessão selecionada pelo gerente do Windows.
///
/// # Retorno
/// Snapshot com campos de texto sanitizados e valores de tempo limitados.
fn read_session(session: &GlobalSystemMediaTransportControlsSession) -> MediaSnapshot {
    let properties = session.TryGetMediaPropertiesAsync().ok().and_then(|value| value.join().ok());
    let source = session.SourceAppUserModelId().map(|value| value.to_string_lossy()).unwrap_or_default();
    let playback = session.GetPlaybackInfo().ok();
    let controls = playback.as_ref().and_then(|value| value.Controls().ok());
    let timeline = session.GetTimelineProperties().ok();
    let raw_title = properties.as_ref().and_then(|value| value.Title().ok())
        .map(|value| value.to_string_lossy()).unwrap_or_default();
    let title = clean_text(&raw_title, 96);
    let raw_artist = properties.as_ref().and_then(|value| value.Artist().ok())
        .map(|value| value.to_string_lossy()).unwrap_or_default();
    let album = properties.as_ref().and_then(|value| value.AlbumTitle().ok())
        .map(|value| value.to_string_lossy()).unwrap_or_default();
    let subtitle = properties.as_ref().and_then(|value| value.Subtitle().ok())
        .map(|value| value.to_string_lossy()).unwrap_or_default();
    let artist_source = if raw_artist.trim().is_empty() {
        if album.trim().is_empty() { &subtitle } else { &album }
    } else {
        &raw_artist
    };
    let artist = clean_text(artist_source, 72);
    let provider = provider_label(&source);
    let playing = playback.and_then(|value| value.PlaybackStatus().ok())
        == Some(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing);
    let start_ticks = timeline
        .as_ref()
        .and_then(|value| value.StartTime().ok())
        .map_or(0, |value| value.duration);
    let duration_seconds = timeline
        .as_ref()
        .and_then(|value| value.EndTime().ok())
        .map(|end| ticks_to_seconds(end.duration.saturating_sub(start_ticks)));
    let position_seconds = timeline.as_ref().and_then(|value| {
        let position = value.Position().ok()?.duration;
        let updated = value
            .LastUpdatedTime()
            .ok()
            .map_or(0, |time| time.universal_time);
        Some(effective_position_seconds(position, start_ticks, updated, duration_seconds, playing))
    });
    MediaSnapshot {
        revision: 0,
        available: !title.is_empty() || !artist.is_empty(),
        playing,
        activity_kind: "media".to_owned(),
        provider,
        title,
        artist,
        artwork_data_url: None,
        favicon_data_url: None,
        position_seconds,
        duration_seconds,
        can_play_pause: controls.as_ref().is_some_and(|value| {
            value.IsPlayPauseToggleEnabled().unwrap_or(false)
                || value.IsPlayEnabled().unwrap_or(false)
                || value.IsPauseEnabled().unwrap_or(false)
        }),
        can_previous: controls.as_ref().and_then(|value| value.IsPreviousEnabled().ok()).unwrap_or(false),
        can_next: controls.as_ref().and_then(|value| value.IsNextEnabled().ok()).unwrap_or(false),
    }
}

/// Usa a origem que o navegador confirmou pela aba audível.
///
/// # Parâmetros
/// - `app`: acesso ao estado efêmero da extensão pareada.
/// - `snapshot`: sessão publicada no SMTC. Preserva progresso e controles quando o título corresponde.
///
/// # Retorno
/// `true` quando uma aba audível substituiu uma sessão SMTC inativa sem correspondência.
fn apply_browser_media(app: &AppHandle, snapshot: &mut MediaSnapshot) -> bool {
    let system_title = if snapshot.playing { snapshot.title.as_str() } else { "" };
    let Some((tab, matched)) = app.try_state::<BrowserBridge>().and_then(|bridge| bridge.audible_tab(system_title)) else {
        return false;
    };
    if !matched {
        *snapshot = MediaSnapshot {
            available: true,
            playing: true,
            title: clean_text(&tab.title, 96),
            ..MediaSnapshot::default()
        };
    }
    snapshot.provider = tab.domain;
    snapshot.favicon_data_url = tab.icon;
    // A miniatura SMTC do navegador pode ser o logo do app. A capa de uma aba vem da própria página.
    snapshot.artwork_data_url = tab.artwork;
    if snapshot.position_seconds.is_none() {
        snapshot.position_seconds = tab.position_seconds;
    }
    if snapshot.duration_seconds.is_none() {
        snapshot.duration_seconds = tab.duration_seconds;
    }
    !matched
}

/// Identifica se o `AppUserModelId` pertence a um navegador cujo favicon vem da extensão.
///
/// # Parâmetros
/// - `source`: identificador publicado pela sessão SMTC.
fn is_browser_source(source: &str) -> bool {
    let lower = source.to_ascii_lowercase();
    ["brave", "msedge", "microsoftedge", "firefox", "308046b0af4a39cb", "opera", "chrome", "vivaldi"]
        .iter()
        .any(|needle| lower.contains(needle))
}

/// Consulta ou extrai uma única vez o ícone do aplicativo Windows para o cache em memória da thread de mídia.
///
/// # Parâmetros
/// - `cache`: mapa limitado a 32 origens mantendo `data:image/png;base64,...` já extraído.
/// - `key`: caminho do executável local ou `AppUserModelId` do aplicativo SMTC.
/// - `is_exe`: indica se `key` é um caminho `.exe` (`true`) ou um `AUMID` (`false`).
fn cached_app_icon(
    cache: &mut HashMap<String, Option<String>>,
    key: &str,
    is_exe: bool,
) -> Option<String> {
    if key.is_empty() {
        return None;
    }
    if let Some(cached) = cache.get(key) {
        return cached.clone();
    }
    let extracted = if is_exe {
        media_icon::extract_exe_icon_data_url(key)
    } else {
        media_icon::extract_aumid_icon_data_url(key)
    };
    if cache.len() >= 32 {
        cache.clear();
    }
    cache.insert(key.to_owned(), extracted.clone());
    extracted
}

/// Arbitra entre SMTC/navegador, players locais e DAWs em primeiro plano ou com saída de áudio.
///
/// # Parâmetros
/// - `smtc_snapshot`: leitura atual da sessão SMTC já enriquecida pela extensão do navegador.
/// - `session`: sessão WinRT selecionada no ciclo atual, se houver.
/// - `browser_override`: indica se uma aba audível independente assumiu o snapshot.
/// - `surface_active`: informa se Top Notch ou widget da barra está habilitado antes de varrer janelas locais.
/// - `last_playing_was_local`: preserva um player local pausado quando ele era a mídia ativa mais recente.
/// - `daw_sound_hold`: mantém a indicação de reprodução de uma DAW por breves pausas entre notas ou batidas.
/// - `icon_cache`: cache em memória dos ícones PNG extraídos dos executáveis locais.
///
/// # Retorno
/// Tupla `(snapshot_final, alvo_de_controle, local_em_foco)`.
fn choose_media_source(
    smtc_snapshot: MediaSnapshot,
    session: Option<GlobalSystemMediaTransportControlsSession>,
    browser_override: bool,
    surface_active: bool,
    last_playing_was_local: bool,
    daw_sound_hold: &mut Option<(isize, Instant)>,
    icon_cache: &mut HashMap<String, Option<String>>,
) -> (MediaSnapshot, ActiveTarget, bool) {
    if smtc_snapshot.playing {
        *daw_sound_hold = None;
        let target = if browser_override {
            ActiveTarget::None
        } else {
            session.map(ActiveTarget::Smtc).unwrap_or(ActiveTarget::None)
        };
        return (smtc_snapshot, target, false);
    }

    let local = if surface_active {
        media_local::find_active_player()
    } else {
        None
    };

    if let Some(mut local_session) = local {
        if local_session.is_daw {
            if local_session.playing {
                *daw_sound_hold = Some((local_session.target.hwnd, Instant::now()));
            } else if daw_sound_hold.is_some_and(|(hwnd, at)| {
                hwnd == local_session.target.hwnd && at.elapsed() < DAW_SOUND_HOLD
            }) {
                local_session.playing = true;
            }
        }
        if local_session.playing
            || !smtc_snapshot.available
            || local_session.is_foreground
            || last_playing_was_local
        {
            let target = ActiveTarget::Local(local_session.target);
            let is_playing = local_session.playing;
            let app_icon = local_session
                .exe_path
                .as_deref()
                .and_then(|path| cached_app_icon(icon_cache, path, true));
            return (
                snapshot_from_local(local_session, app_icon),
                target,
                is_playing || last_playing_was_local,
            );
        }
    } else {
        *daw_sound_hold = None;
    }

    let target = session.map(ActiveTarget::Smtc).unwrap_or(ActiveTarget::None);
    (smtc_snapshot, target, false)
}

/// Converte uma sessão local detectada no contrato `MediaSnapshot` enviado às WebViews.
///
/// # Parâmetros
/// - `session`: mídia encontrada por `media_local` com título sanitizado e referência de janela.
/// - `favicon_data_url`: ícone PNG do aplicativo instalado no Windows, quando disponível.
fn snapshot_from_local(
    session: LocalMediaSession,
    favicon_data_url: Option<String>,
) -> MediaSnapshot {
    MediaSnapshot {
        revision: 0,
        available: true,
        playing: session.playing,
        activity_kind: "media".to_owned(),
        provider: session.provider.to_owned(),
        title: clean_text(&session.title, 96),
        artist: String::new(),
        artwork_data_url: None,
        favicon_data_url,
        position_seconds: session.position_seconds,
        duration_seconds: session.duration_seconds,
        can_play_pause: session.supports_transport,
        can_previous: session.supports_transport,
        can_next: session.supports_transport,
    }
}

/// Lê a capa da sessão e reduz o bitmap a JPEG para limitar o payload entre Rust e WebView.
///
/// # Parâmetros
/// - `session`: sessão selecionada, proprietária da referência temporária de thumbnail.
///
/// # Retorno
/// Data URL de até 16 KiB ou `None` quando a sessão não oferece uma capa compatível.
fn read_artwork(session: &GlobalSystemMediaTransportControlsSession) -> Option<String> {
    let properties = session.TryGetMediaPropertiesAsync().ok()?.join().ok()?;
    let reference = properties.Thumbnail().ok()?;
    let stream = reference.OpenReadAsync().ok()?.join().ok()?;
    if stream.Size().ok()? > MAX_SOURCE_IMAGE_BYTES { return None; }
    let decoder = BitmapDecoder::CreateAsync(&stream).ok()?.join().ok()?;
    let original_width = decoder.PixelWidth().ok()?.max(1);
    let original_height = decoder.PixelHeight().ok()?.max(1);
    let scale = (original_width.max(original_height) as f64 / f64::from(ARTWORK_EDGE)).max(1.0);
    let transform = BitmapTransform::new().ok()?;
    let _ = transform.SetScaledWidth((f64::from(original_width) / scale).round().max(16.0) as u32);
    let _ = transform.SetScaledHeight((f64::from(original_height) / scale).round().max(16.0) as u32);
    let _ = transform.SetInterpolationMode(BitmapInterpolationMode::Fant);
    let bitmap = decoder.GetSoftwareBitmapTransformedAsync(
        BitmapPixelFormat::Bgra8, BitmapAlphaMode::Premultiplied, &transform,
        ExifOrientationMode::RespectExifOrientation, ColorManagementMode::DoNotColorManage,
    ).ok()?.join().ok()?;
    let output = InMemoryRandomAccessStream::new().ok()?;
    let encoder = BitmapEncoder::CreateAsync(BitmapEncoder::JpegEncoderId().ok()?, &output).ok()?.join().ok()?;
    encoder.SetSoftwareBitmap(&bitmap).ok()?;
    encoder.FlushAsync().ok()?.join().ok()?;
    let size = output.Size().ok()?;
    if size == 0 || size > MAX_INLINE_ARTWORK_BYTES { return None; }
    let input = output.GetInputStreamAt(0).ok()?;
    let reader = DataReader::CreateDataReader(&input).ok()?;
    reader.LoadAsync(size as u32).ok()?.join().ok()?;
    let mut bytes = vec![0u8; size as usize];
    reader.ReadBytes(&mut bytes).ok()?;
    Some(format!("data:image/jpeg;base64,{}", STANDARD.encode(bytes)))
}

/// Gera uma chave de cache curta para não decodificar a capa a cada consulta.
///
/// # Parâmetros
/// - `session`: sessão atual, lida para obter origem e título da mídia.
///
/// # Retorno
/// Identidade textual do item atual, sem reter o identificador em disco.
fn media_key(session: &GlobalSystemMediaTransportControlsSession) -> String {
    let source = session.SourceAppUserModelId().map(|value| value.to_string_lossy()).unwrap_or_default();
    let properties = session.TryGetMediaPropertiesAsync().ok().and_then(|value| value.join().ok());
    let title = properties.as_ref().and_then(|value| value.Title().ok())
        .map(|value| value.to_string_lossy()).unwrap_or_default();
    let artist = properties.and_then(|value| value.Artist().ok())
        .map(|value| value.to_string_lossy()).unwrap_or_default();
    format!("{source}|{title}|{artist}")
}

/// Aplica um controle de transporte permitido ao alvo ativo (SMTC ou player local Win32).
///
/// # Parâmetros
/// - `target`: sessão SMTC ou janela local em foco escolhida no ciclo atual.
/// - `action`: enum fechado que não contém identificador ou texto fornecido pelo aplicativo.
fn apply_action(target: &ActiveTarget, action: MediaAction) -> Result<(), &'static str> {
    let session = match target {
        ActiveTarget::None => return Err("media_session_unavailable"),
        ActiveTarget::Local(local_target) => {
            let local_action = match action {
                MediaAction::PlayPause => LocalMediaAction::PlayPause,
                MediaAction::Previous => LocalMediaAction::Previous,
                MediaAction::Next => LocalMediaAction::Next,
            };
            return media_local::send_control(local_target, local_action);
        }
        ActiveTarget::Smtc(session) => session,
    };
    let playback = session.GetPlaybackInfo().ok();
    let controls = playback
        .as_ref()
        .and_then(|info| info.Controls().ok())
        .ok_or("media_controls_unavailable")?;
    let status = playback.and_then(|info| info.PlaybackStatus().ok());
    let enabled = match action {
        MediaAction::PlayPause => {
            controls.IsPlayPauseToggleEnabled().unwrap_or(false)
                || controls.IsPlayEnabled().unwrap_or(false)
                || controls.IsPauseEnabled().unwrap_or(false)
        }
        MediaAction::Previous => controls.IsPreviousEnabled().unwrap_or(false),
        MediaAction::Next => controls.IsNextEnabled().unwrap_or(false),
    };
    if !enabled {
        return Err("media_control_unsupported");
    }
    let operation = match action {
        MediaAction::PlayPause => {
            if controls.IsPlayPauseToggleEnabled().unwrap_or(false) {
                session.TryTogglePlayPauseAsync()
            } else if status == Some(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing) {
                session.TryPauseAsync()
            } else {
                session.TryPlayAsync()
            }
        }
        MediaAction::Previous => session.TrySkipPreviousAsync(),
        MediaAction::Next => session.TrySkipNextAsync(),
    }
    .map_err(|_| "media_control_failed")?;
    match operation.join() {
        Ok(true) => Ok(()),
        Ok(false) => Err("media_control_rejected"),
        Err(_) => Err("media_control_failed"),
    }
}

/// Sanitiza texto SMTC e restringe seu comprimento antes de colocá-lo no DOM.
///
/// # Parâmetros
/// - `text`: metadado UTF-16 decodificado pelo Windows.
/// - `limit`: quantidade máxima de caracteres Unicode conservada.
///
/// # Retorno
/// Texto sem caracteres de controle, aparado e limitado.
fn clean_text(text: &str, limit: usize) -> String {
    text.chars().filter(|character| !character.is_control()).take(limit).collect::<String>().trim().to_owned()
}

/// Converte o identificador do aplicativo SMTC em um rótulo legível.
///
/// # Parâmetros
/// - `source`: AppUserModelId publicado pela sessão SMTC.
///
/// # Retorno
/// Nome de produto conhecido ou identificador curto sanitizado.
fn provider_label(source: &str) -> String {
    let source = source.to_ascii_lowercase();
    let known = if source.contains("tokibi") { "Tokibi" }
        else if source.contains("amazonvideo") || source.contains("primevideo") { "Prime Video" }
        else if source.contains("netflix") { "Netflix" }
        else if source.contains("spotify") { "Spotify" }
        else if source.contains("youtubemusic") || source.contains("music.youtube") || source.contains("youtube.music") { "YouTube Music" }
        else if source.contains("youtube") { "YouTube" }
        else if source.contains("deezer") { "Deezer" }
        else if source.contains("applemusic") || source.contains("apple.music") || source.contains("itunes") { "Apple Music" }
        else if source.contains("brave") { "Brave" }
        else if source.contains("msedge") || source.contains("microsoftedge") { "Microsoft Edge" }
        else if source.contains("firefox") || source.contains("308046b0af4a39cb") { "Firefox" }
        else if source.contains("opera") { "Opera" }
        else if source.contains("chrome") { "Google Chrome" }
        else if source.contains("steam") { "Steam" }
        else if source.contains("duckstation") { "DuckStation" }
        else if source.contains("mpc-hc") || source.contains("mplayerc") { "MPC-HC" }
        else if source.contains("mpc-be") { "MPC-BE" }
        else if source.contains("potplayer") { "PotPlayer" }
        else if source.contains("mpv") { "mpv" }
        else if source.contains("microsoft.media.player") || source.contains("zunevideo") || source.contains("zunemusic") { "Media Player" }
        else if source.contains("vlc") { "VLC" }
        else { "" };
    if !known.is_empty() { return known.to_owned(); }
    clean_text(source.split('!').next().unwrap_or(&source), 36)
}

/// Limita os ticks de `TimeSpan` entre zero e 24 horas antes de serializar.
///
/// # Parâmetros
/// - `ticks`: quantidade WinRT de intervalos de 100 nanossegundos.
///
/// # Retorno
/// Segundos inteiros no intervalo suportado pelo controle de mídia.
fn ticks_to_seconds(ticks: i64) -> u32 {
    (ticks.max(0) / 10_000_000).min(86_400) as u32
}

/// Avança a posição publicada pelo SMTC pelo tempo decorrido desde a última atualização da timeline.
///
/// # Parâmetros
/// - `position_ticks`: posição mais recente reportada pelo player em ticks de 100 nanossegundos.
/// - `start_ticks`: início da timeline usado como base para a posição.
/// - `updated_ticks`: instante FILETIME em que a posição foi publicada.
/// - `duration_seconds`: duração total conhecida, usada para impedir que o progresso a ultrapasse.
/// - `playing`: indica se a sessão deve avançar durante o intervalo observado.
///
/// # Retorno
/// Posição sanitizada entre zero e a duração conhecida ou 24 horas quando a duração não foi publicada.
fn effective_position_seconds(
    position_ticks: i64,
    start_ticks: i64,
    updated_ticks: i64,
    duration_seconds: Option<u32>,
    playing: bool,
) -> u32 {
    let mut relative_ticks = position_ticks.saturating_sub(start_ticks).max(0);
    let now_ticks = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos()
        / 100;
    let unix_ticks = now_ticks
        .min((i64::MAX - FILETIME_TO_UNIX_EPOCH_TICKS) as u128) as i64;
    let now_ticks = unix_ticks.saturating_add(FILETIME_TO_UNIX_EPOCH_TICKS);
    if playing && updated_ticks > FILETIME_TO_UNIX_EPOCH_TICKS && now_ticks > updated_ticks {
        let elapsed = now_ticks
            .saturating_sub(updated_ticks)
            .min(6 * 3_600 * WINRT_TICKS_PER_SECOND);
        relative_ticks = relative_ticks.saturating_add(elapsed);
    }
    let position = (relative_ticks / WINRT_TICKS_PER_SECOND).clamp(0, 86_400) as u32;
    duration_seconds.map_or(position, |duration| position.min(duration))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_local_media_provider_labels() {
        assert_eq!(provider_label("MPC-HC.exe"), "MPC-HC");
        assert_eq!(provider_label("mpc-be64.exe"), "MPC-BE");
        assert_eq!(provider_label("Microsoft.Media.Player_8wekyb3d8bbwe!App"), "Media Player");
        assert_eq!(provider_label("vlc.exe"), "VLC");
    }

    #[test]
    fn builds_snapshot_from_local_player_session() {
        let session = LocalMediaSession {
            target: LocalMediaTarget {
                hwnd: 42,
                pid: 1234,
                kind: media_local::PlayerKind::MpcHc,
            },
            provider: "MPC-HC",
            exe_path: None,
            title: "Filme Baixado".to_owned(),
            playing: true,
            is_daw: false,
            is_foreground: true,
            supports_transport: true,
            position_seconds: Some(120),
            duration_seconds: Some(3600),
        };
        let snapshot = snapshot_from_local(session, Some("data:image/png;base64,AA==".to_owned()));
        assert!(snapshot.available);
        assert!(snapshot.playing);
        assert_eq!(snapshot.provider, "MPC-HC");
        assert_eq!(snapshot.title, "Filme Baixado");
        assert_eq!(snapshot.favicon_data_url.as_deref(), Some("data:image/png;base64,AA=="));
        assert_eq!(snapshot.position_seconds, Some(120));
        assert_eq!(snapshot.duration_seconds, Some(3600));
        assert!(snapshot.can_play_pause);
        assert!(snapshot.can_previous);
        assert!(snapshot.can_next);
    }

    #[test]
    fn builds_read_only_snapshot_for_daw_session() {
        let session = LocalMediaSession {
            target: LocalMediaTarget {
                hwnd: 99,
                pid: 5678,
                kind: media_local::PlayerKind::FlStudio,
            },
            provider: "FL Studio",
            exe_path: None,
            title: "Canto Hook Vocal".to_owned(),
            playing: true,
            is_daw: true,
            is_foreground: true,
            supports_transport: false,
            position_seconds: None,
            duration_seconds: None,
        };
        let snapshot = snapshot_from_local(session, None);
        assert!(snapshot.available);
        assert!(snapshot.playing);
        assert_eq!(snapshot.provider, "FL Studio");
        assert!(!snapshot.can_play_pause);
        assert!(!snapshot.can_previous);
        assert!(!snapshot.can_next);
    }

    #[test]
    fn keeps_playing_smtc_ahead_of_local_players() {
        let smtc = MediaSnapshot {
            available: true,
            playing: true,
            provider: "Spotify".to_owned(),
            title: "Faixa".to_owned(),
            ..MediaSnapshot::default()
        };
        let mut cache = HashMap::new();
        let mut hold = None;
        let (chosen, target, local_focus) =
            choose_media_source(smtc.clone(), None, true, true, true, &mut hold, &mut cache);
        assert_eq!(chosen, smtc);
        assert!(matches!(target, ActiveTarget::None));
        assert!(!local_focus);
    }
}
