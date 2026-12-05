//! Leitor do conteúdo de mídia que aplicativos publicam na sessão global do Windows.

use std::{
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

use crate::{media_browser::BrowserBridge, top_notch::TopNotchState};

const EVENT: &str = "top-notch-media";
const MAX_SOURCE_IMAGE_BYTES: u64 = 8 * 1024 * 1024;
const MAX_INLINE_ARTWORK_BYTES: u64 = 16 * 1024;
const ARTWORK_EDGE: u32 = 112;
const WINRT_TICKS_PER_SECOND: i64 = 10_000_000;
const FILETIME_TO_UNIX_EPOCH_TICKS: i64 = 116_444_736_000_000_000;

/// Mídia atual para o iframe, publicada pelo Windows ou confirmada pela extensão pareada.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct MediaSnapshot {
    pub revision: u64,
    pub available: bool,
    pub playing: bool,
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

/// Pedido fechado e canal de resposta para o comando IPC da superfície.
struct MediaRequest {
    action: MediaAction,
    reply: Sender<Result<(), &'static str>>,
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
            .send(MediaRequest { action, reply })
            .map_err(|_| "media_worker_unavailable")?;
        response
            .recv_timeout(Duration::from_secs(2))
            .map_err(|_| "media_control_timeout")?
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
            let manager = loop {
                match GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
                    .and_then(|operation| operation.join())
                {
                    Ok(manager) => break manager,
                    Err(_) => match receiver.recv_timeout(Duration::from_secs(5)) {
                        Ok(request) => {
                            let _ = request.reply.send(Err("media_manager_unavailable"));
                        }
                        Err(mpsc::RecvTimeoutError::Disconnected) => {
                            unsafe { CoUninitialize() };
                            return;
                        }
                        Err(mpsc::RecvTimeoutError::Timeout) => {}
                    },
                }
            };
            let mut current_session = select_session(&manager);

            // Consulta novamente a sessão, aplica comandos pendentes e encerra quando o canal principal fecha.
            loop {
                match receiver.recv_timeout(Duration::from_millis(900)) {
                    Ok(request) => {
                        let result = apply_action(current_session.as_ref(), request.action);
                        let _ = request.reply.send(result);
                    }
                    Err(mpsc::RecvTimeoutError::Disconnected) => break,
                    Err(mpsc::RecvTimeoutError::Timeout) => {}
                }

                let session = select_session(&manager);
                let key = session.as_ref().map(media_key).unwrap_or_default();
                if key != artwork_key {
                    artwork = session.as_ref().and_then(read_artwork);
                    artwork_key = key;
                    artwork_checked_at = Some(Instant::now());
                } else if artwork.is_none()
                    && artwork_checked_at.is_none_or(|last_check| last_check.elapsed() >= Duration::from_secs(5))
                {
                    artwork = session.as_ref().and_then(read_artwork);
                    artwork_checked_at = Some(Instant::now());
                }
                let notch_enabled = app.try_state::<TopNotchState>()
                    .and_then(|state| state.0.lock().ok().map(|settings| settings.enabled))
                    .unwrap_or(false);
                let mut snapshot = session.as_ref().map(read_session).unwrap_or_default();
                current_session = session;
                snapshot.artwork_data_url = artwork.clone();
                if notch_enabled {
                    apply_browser_media(&app, &mut snapshot);
                }
                snapshot.revision = revision;
                if previous.as_ref() != Some(&snapshot) {
                    revision += 1;
                    snapshot.revision = revision;
                    if let Ok(mut current) = worker_current.write() {
                        *current = snapshot.clone();
                    }
                    let _ = app.emit_to(EventTarget::webview_window("tokibi-top-notch"), EVENT, &snapshot);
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
    let duration_seconds = timeline.as_ref().and_then(|value| value.EndTime().ok())
        .zip(timeline.as_ref().and_then(|value| value.StartTime().ok()))
        .map(|(end, start)| ticks_to_seconds(end.Duration.saturating_sub(start.Duration)));
    let position_seconds = timeline.as_ref().and_then(|value| {
        let position = value.Position().ok()?.Duration;
        let start = value.StartTime().ok()?.Duration;
        let updated = value.LastUpdatedTime().ok()?.UniversalTime;
        Some(effective_position_seconds(position, start, updated, duration_seconds, playing))
    });
    MediaSnapshot {
        revision: 0,
        available: !title.is_empty() || !artist.is_empty(),
        playing,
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
fn apply_browser_media(app: &AppHandle, snapshot: &mut MediaSnapshot) {
    let system_title = if snapshot.playing { snapshot.title.as_str() } else { "" };
    let Some((tab, matched)) = app.try_state::<BrowserBridge>().and_then(|bridge| bridge.audible_tab(system_title)) else {
        return;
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

/// Aplica um controle de transporte permitido à sessão selecionada no ciclo atual.
///
/// # Parâmetros
/// - `session`: sessão em foco escolhida pelo gerenciador.
/// - `action`: enum fechado que não contém identificador ou texto fornecido pelo aplicativo.
fn apply_action(
    session: Option<&GlobalSystemMediaTransportControlsSession>,
    action: MediaAction,
) -> Result<(), &'static str> {
    let session = session.ok_or("media_session_unavailable")?;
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
