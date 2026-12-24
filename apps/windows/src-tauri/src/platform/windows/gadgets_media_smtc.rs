//! Adaptador nativo Windows SMTC (`GlobalSystemMediaTransportControls`) para capturar e controlar mídia global.
//!
//! Escuta eventos WinRT de sessões de mídia ativas no sistema (Tokibi Music, Google Chrome, Microsoft Edge,
//! Firefox, Prime Video, Spotify, VLC, Apple Music, etc.) em thread COM MTA dedicada, redimensiona miniaturas
//! para data URLs JPEG compactas (`<= 16 KiB`) com cache resiliente à corrida de atualização do Chromium e
//! executa controles fechados (`playpause`, `next`, `prev`, `seek`) com fallback em teclas virtuais de mídia.

use crate::operational_logging::{LogEvent, LogSeverity, OperationalLogger};
use std::sync::{Arc, Mutex};
use tokibi_contracts::gadgets_hub::GadgetsMediaSessionInfoV1;

#[cfg(windows)]
use base64::engine::general_purpose::STANDARD as BASE64_STANDARD;
#[cfg(windows)]
use base64::Engine as _;
#[cfg(windows)]
use std::collections::hash_map::DefaultHasher;
#[cfg(windows)]
use std::hash::{Hash, Hasher};
#[cfg(windows)]
use std::sync::atomic::{AtomicU64, Ordering};
#[cfg(windows)]
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
#[cfg(windows)]
use std::time::{Duration, Instant};
#[cfg(windows)]
use tokibi_core::gadgets_hub::{sanitize_plain_text, slugify_shortcut_id};
#[cfg(windows)]
use windows::core::Interface;
#[cfg(windows)]
use windows::Foundation::TypedEventHandler;
#[cfg(windows)]
use windows::Graphics::Imaging::{
    BitmapAlphaMode, BitmapDecoder, BitmapEncoder, BitmapInterpolationMode, BitmapPixelFormat,
    BitmapTransform, ColorManagementMode, ExifOrientationMode,
};
#[cfg(windows)]
use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSession, GlobalSystemMediaTransportControlsSessionManager,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus,
};
#[cfg(windows)]
use windows::Media::MediaPlaybackAutoRepeatMode;
#[cfg(windows)]
use windows::Storage::Streams::{
    DataReader, DataWriter, IRandomAccessStream, InMemoryRandomAccessStream,
};
#[cfg(windows)]
use windows::Win32::Foundation::FILETIME;
#[cfg(windows)]
use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_MULTITHREADED};
#[cfg(windows)]
use windows::Win32::System::SystemInformation::GetSystemTimeAsFileTime;
#[cfg(windows)]
use windows::Win32::UI::Input::KeyboardAndMouse::{
    SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, VIRTUAL_KEY,
    VK_MEDIA_NEXT_TRACK, VK_MEDIA_PLAY_PAUSE, VK_MEDIA_PREV_TRACK,
};

/// Intervalo padrão de repouso quando nenhuma sessão de mídia está em reprodução (`5 s`).
#[cfg(windows)]
const SMTC_IDLE_POLL: Duration = Duration::from_millis(5_000);
/// Intervalo reduzido enquanto há reprodução ativa ou tentativa pendente de miniatura (`2 s`; eventos WinRT acordam antes).
#[cfg(windows)]
const SMTC_ACTIVE_POLL: Duration = Duration::from_millis(2_000);
/// Atraso para tentar novamente caso `RequestAsync` falhe na partida inicial (`5 s`).
#[cfg(windows)]
const SMTC_RETRY_MANAGER_DELAY: Duration = Duration::from_secs(5);
/// Timeout máximo aguardando execução síncrona de um comando de mídia no worker (`2.5 s`).
#[cfg(windows)]
const SMTC_CONTROL_TIMEOUT: Duration = Duration::from_millis(2_500);
/// Teto máximo de stream bruto aceito de `props.Thumbnail()` antes de decodificação (`8 MiB`).
#[cfg(windows)]
const MAX_SMTC_RAW_THUMB_BYTES: u64 = 8 * 1024 * 1024;
/// Lado máximo em pixels da miniatura reamostrada para o preview/mobile (`112×112`).
#[cfg(windows)]
const SMTC_THUMB_EDGE_PX: u32 = 112;
/// Escala WinRT de `TimeSpan` em ticks de `100 ns` por segundo.
const WINRT_TICKS_PER_SEC: i64 = 10_000_000;

/// Estado sanitizado e pronto para consumo em Desktop Preview e Mobile sobre a sessão SMTC ativa no Windows.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub(crate) struct SmtcMediaSnapshot {
    /// `true` quando há sessão Windows SMTC detectada com metadados válidos.
    pub has_session: bool,
    /// `true` quando a sessão selecionada está em estado `Playing`.
    pub playing: bool,
    /// Identificador curto da sessão selecionada (`media-sources`).
    pub selected_source_id: String,
    /// `true` quando a sessão foi escolhida pelo usuário, e não por estar tocando.
    pub pinned: bool,
    /// Lista sanitizada das sessões de mídia atualmente abertas no Windows.
    pub media_sessions: Vec<GadgetsMediaSessionInfoV1>,
    /// Identificador curto normalizado da origem (`spotify`, `edge`, `chrome`, `firefox`, `prime_video`, `tokibi`, ...).
    pub provider: String,
    /// Título sanitizado da faixa, filme ou vídeo (`<= 64` caracteres).
    pub title: String,
    /// Artista, canal ou subtítulo sanitizado (`<= 48` caracteres).
    pub artist: String,
    /// Miniatura segura validada em `data:image/jpeg|png;base64,...` (`<= 16 KiB`) ou `None`.
    pub artwork_data_url: Option<String>,
    /// Posição aproximada atual em segundos (`0..=86400`), interpolada pelo `LastUpdatedTime` enquanto tocando.
    pub pos_sec: Option<u32>,
    /// Duração total em segundos (`0..=86400`) quando reportada pela timeline SMTC.
    pub dur_sec: Option<u32>,
    /// `true` quando play/pause é suportado pelo player ou por tecla de mídia.
    pub can_play_pause: bool,
    /// `true` quando avançar faixa/episódio está habilitado na sessão SMTC.
    pub can_next: bool,
    /// `true` quando retroceder faixa/episódio está habilitado na sessão SMTC.
    pub can_prev: bool,
    /// `true` quando o player aceita busca na barra de progresso via SMTC.
    pub can_seek: bool,
    /// Estado aleatório reportado pela sessão SMTC (`None` quando não suportado).
    pub shuffle_active: Option<bool>,
    /// Modo de repetição reportado pela sessão SMTC (`"none"`, `"track"` ou `"list"`).
    pub repeat_mode: String,
}

/// Comandos fechados aceitos pelo canal de controle SMTC na thread COM MTA.
#[cfg(windows)]
enum SmtcWorkerMsg {
    /// Despertado pelos eventos WinRT (`CurrentSessionChanged`, `MediaPropertiesChanged`, `PlaybackInfoChanged`, `TimelinePropertiesChanged`).
    WakeFromEvent,
    /// Executa ação de transporte (`playpause`, `pause`, `next`, `prev`, `seek`, `shuffle_toggle`, `repeat_cycle`, `source_next`) e devolve confirmação booleana.
    Control {
        /// Player pelo ID; `None` usa a sessão selecionada.
        target: Option<String>,
        action: String,
        position_sec: Option<u32>,
        reply: Sender<Result<bool, &'static str>>,
    },
    /// Seleciona manualmente pelo `source_id` qual sessão SMTC passa a ser o alvo do Control Deck.
    SelectSource {
        source_id: String,
        reply: Sender<Result<(), &'static str>>,
    },
    /// Encerra ordenadamente a thread SMTC no fechamento da aplicação.
    Shutdown,
}

/// Guarda RAII garantindo equilíbrio de `CoInitializeEx(COINIT_MULTITHREADED)` / `CoUninitialize` na thread SMTC.
#[cfg(windows)]
struct SmtcComGuard(bool);

#[cfg(windows)]
impl SmtcComGuard {
    /// Inicializa COM em modo MTA nesta thread ou devolve erro HRESULT sem abortar se já inicializada com modo compatível.
    fn init() -> Result<Self, i32> {
        // SAFETY: inicializa COM somente para esta thread dedicada enquanto `SmtcComGuard` estiver vivo.
        let hr = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
        if hr.is_ok() {
            Ok(Self(true))
        } else {
            // S_FALSE (1) significa COM já inicializado no mesmo apartment; RPC_E_CHANGED_MODE não deve chamar CoUninitialize.
            Err(hr.0)
        }
    }
}

#[cfg(windows)]
impl Drop for SmtcComGuard {
    fn drop(&mut self) {
        if self.0 {
            // SAFETY: balanceia exatamente a inicialização MTA bem-sucedida desta thread.
            unsafe { CoUninitialize() };
        }
    }
}

/// Assinatura estrutural usada para notificar o backend instantaneamente em trocas reais sem poluir por avanço de `1s` do relógio.
#[cfg(windows)]
#[derive(Debug, Clone, PartialEq, Eq, Default)]
struct SmtcStructuralSig {
    has_session: bool,
    playing: bool,
    selected_source_id: String,
    pinned: bool,
    /// Resume os outros players abertos, sem a posição, que muda a cada segundo.
    sessions_hash: u64,
    provider: String,
    title: String,
    artist: String,
    artwork_hash: u64,
    dur_sec: Option<u32>,
    can_play_pause: bool,
    can_next: bool,
    can_prev: bool,
    can_seek: bool,
    shuffle_active: Option<bool>,
    repeat_mode: String,
    /// Quantizado a cada 2 s apenas para detectar seeks grandes no estado publicado sem inundar Webhooks/Tauri a cada segundo.
    seek_bucket: u32,
}

#[cfg(windows)]
impl SmtcStructuralSig {
    /// Constrói assinatura comparável a partir do snapshot atual para filtrar emissões redundantes.
    ///
    /// # Parâmetros
    /// - `snap`: snapshot recém-lido da sessão Windows SMTC (entrada).
    fn from_snapshot(snap: &SmtcMediaSnapshot) -> Self {
        let mut h = DefaultHasher::new();
        if let Some(art) = &snap.artwork_data_url {
            art.hash(&mut h);
        }
        let mut sessions = DefaultHasher::new();
        for item in &snap.media_sessions {
            (&item.id, &item.title, item.playing, item.selected, item.dur_sec).hash(&mut sessions);
            (item.can_seek, item.can_next, item.can_prev, item.shuffle, &item.repeat).hash(&mut sessions);
        }
        Self {
            has_session: snap.has_session,
            playing: snap.playing,
            selected_source_id: snap.selected_source_id.clone(),
            pinned: snap.pinned,
            sessions_hash: sessions.finish(),
            provider: snap.provider.clone(),
            title: snap.title.clone(),
            artist: snap.artist.clone(),
            artwork_hash: if snap.artwork_data_url.is_some() { h.finish() } else { 0 },
            dur_sec: snap.dur_sec,
            can_play_pause: snap.can_play_pause,
            can_next: snap.can_next,
            can_prev: snap.can_prev,
            can_seek: snap.can_seek,
            shuffle_active: snap.shuffle_active,
            repeat_mode: snap.repeat_mode.clone(),
            seek_bucket: snap.pos_sec.unwrap_or(0) / 3,
        }
    }
}

/// Cache resiliente de capa por faixa, repetindo leituras nos primeiros `8 s` quando navegadores atualizam a miniatura com atraso.
#[cfg(windows)]
struct SmtcArtworkCache {
    track_key: String,
    revision: u64,
    started_at: Instant,
    last_read_at: Option<Instant>,
    failed_at: Option<Instant>,
    failures: u32,
    raw_hash: u64,
    cached_data_url: Option<String>,
}

#[cfg(windows)]
impl SmtcArtworkCache {
    /// Cria cache inicialmente vazio sem miniaturas armazenadas.
    fn new() -> Self {
        Self {
            track_key: String::new(),
            revision: 0,
            started_at: Instant::now(),
            last_read_at: None,
            failed_at: None,
            failures: 0,
            raw_hash: 0,
            cached_data_url: None,
        }
    }

    /// Remove miniatura atual quando todas as sessões de mídia são fechadas no sistema.
    fn clear(&mut self) {
        self.track_key.clear();
        self.cached_data_url = None;
        self.last_read_at = None;
        self.failed_at = None;
        self.failures = 0;
        self.raw_hash = 0;
    }

    /// Calcula pausa exponencial em falhas repetidas (`0 ms`, `1 s`, `2 s`, ..., até `30 s`) para evitar reabrir imagens ruins em loop.
    fn failure_backoff(failures: u32) -> Duration {
        if failures < 2 {
            Duration::from_millis(0)
        } else {
            let shift = (failures - 2).min(5);
            Duration::from_millis((1_000u64 << shift).min(30_000))
        }
    }

    /// Verifica se convém consultar `Thumbnail` agora considerando mudança de faixa, janela Chromium de `8 s` e backoff.
    fn should_attempt_read(&mut self, track_key: &str, revision: u64, now: Instant) -> bool {
        if self.track_key != track_key || self.revision != revision {
            if self.track_key != track_key {
                self.cached_data_url = None;
                self.raw_hash = 0;
            }
            self.track_key = track_key.to_owned();
            self.revision = revision;
            self.started_at = now;
            self.last_read_at = None;
            self.failed_at = None;
            self.failures = 0;
            return true;
        }
        if let Some(fail_ts) = self.failed_at {
            if now.duration_since(fail_ts) < Self::failure_backoff(self.failures) {
                return false;
            }
        }
        // Nos primeiros 8 s da troca de vídeo/música, Chromium costuma publicar a miniatura da nova mídia após os metadados.
        let refresh_gap = if now.duration_since(self.started_at) <= Duration::from_secs(8) {
            Duration::from_secs(1)
        } else {
            Duration::from_secs(30)
        };
        match self.last_read_at {
            None => true,
            Some(prev) => now.duration_since(prev) >= refresh_gap,
        }
    }

    /// Registra nova miniatura reamostrada se os bytes brutos tiverem mudado desde a última leitura.
    fn record_bytes(&mut self, raw_hash: u64, data_url: Option<String>, now: Instant) {
        if let Some(clean_url) = data_url {
            self.last_read_at = Some(now);
            self.failed_at = None;
            self.failures = 0;
            if self.raw_hash != raw_hash || self.cached_data_url.is_none() {
                self.raw_hash = raw_hash;
                self.cached_data_url = Some(clean_url);
            }
        } else {
            self.failures = self.failures.saturating_add(1);
            self.failed_at = Some(now);
        }
    }
}

/// Registro dos tokens WinRT anexados à sessão atualmente observada para limpeza segura em trocas.
#[cfg(windows)]
struct ObservedSessionTokens {
    session: GlobalSystemMediaTransportControlsSession,
    source_id: String,
    media_token: Option<i64>,
    playback_token: Option<i64>,
    timeline_token: Option<i64>,
}

#[cfg(windows)]
impl ObservedSessionTokens {
    /// Remove todos os callbacks WinRT registrados nesta sessão ao trocar de sessão ou encerrar o monitor.
    fn detach(self) {
        if let Some(tok) = self.media_token {
            let _ = self.session.RemoveMediaPropertiesChanged(tok);
        }
        if let Some(tok) = self.playback_token {
            let _ = self.session.RemovePlaybackInfoChanged(tok);
        }
        if let Some(tok) = self.timeline_token {
            let _ = self.session.RemoveTimelinePropertiesChanged(tok);
        }
    }
}

/// Handle thread-safe do monitor global SMTC compartilhado entre coletor, comandos Tauri e servidor HTTP/LAN.
#[derive(Clone)]
pub(crate) struct SmtcMediaHandle {
    /// Último snapshot sanitizado disponível sem bloqueio para o motor `GadgetsHub`.
    latest: Arc<Mutex<SmtcMediaSnapshot>>,
    /// Canal de envio para a thread WinRT COM MTA controladora das sessões SMTC.
    #[cfg(windows)]
    tx: Sender<SmtcWorkerMsg>,
}

impl SmtcMediaHandle {
    /// Inicia a thread COM MTA dedicada de observação SMTC do Windows (`on_change` é chamado fora de locks).
    ///
    /// # Parâmetros
    /// - `diagnostics`: logger operacional local para auditar partida e falhas sem expor títulos/artistas privados (entrada).
    /// - `on_change`: callback executado imediatamente quando reprodução, faixa, capa ou timeline mudam no Windows (entrada).
    ///
    /// # Retorno
    /// Instância clonável `SmtcMediaHandle` pronta para consulta instantânea e envio de controles.
    #[cfg(windows)]
    pub(crate) fn start<F>(diagnostics: OperationalLogger, on_change: F) -> Self
    where
        F: Fn(&SmtcMediaSnapshot) + Send + Sync + 'static,
    {
        let latest = Arc::new(Mutex::new(SmtcMediaSnapshot::default()));
        let (tx, rx) = mpsc::channel::<SmtcWorkerMsg>();
        let latest_worker = Arc::clone(&latest);
        let tx_events = tx.clone();
        let cb: Arc<dyn Fn(&SmtcMediaSnapshot) + Send + Sync> = Arc::new(on_change);
        let diag_worker = diagnostics.clone();

        let spawn_res = std::thread::Builder::new()
            .name("tokibi-media-smtc".to_owned())
            .spawn(move || {
                run_smtc_worker(latest_worker, rx, tx_events, cb, diag_worker);
            });

        if spawn_res.is_err() {
            let op_id = OperationalLogger::new_operation_id();
            let _ = diagnostics.record(LogEvent {
                component: "gadgets_media_smtc",
                event: "gadgets_hub.media_smtc.worker",
                severity: LogSeverity::Warn,
                operation_id: &op_id,
                stage: "startup",
                outcome: "spawn_failed",
                error_code: Some("smtc_thread_spawn_failed"),
                provider_id: None,
                platform_code: None,
                duration_ms: None,
            });
        }

        Self { latest, tx }
    }

    /// Versão neutra para compilação fora do Windows mantendo contrato idêntico.
    #[cfg(not(windows))]
    pub(crate) fn start<F>(_diagnostics: OperationalLogger, _on_change: F) -> Self
    where
        F: Fn(&SmtcMediaSnapshot) + Send + Sync + 'static,
    {
        Self {
            latest: Arc::new(Mutex::new(SmtcMediaSnapshot::default())),
        }
    }

    /// Retorna cópia instantânea da última leitura SMTC sem aguardar WinRT.
    pub(crate) fn current_snapshot(&self) -> SmtcMediaSnapshot {
        match self.latest.lock() {
            Ok(g) => g.clone(),
            Err(poisoned) => poisoned.into_inner().clone(),
        }
    }

    /// Executa ação fechada (`playpause`, `pause`, `next`, `prev`, `seek`, `shuffle_toggle`, `repeat_cycle`, `source_next`) na sessão SMTC ativa.
    ///
    /// # Parâmetros
    /// - `action`: operação de transporte fechada (entrada).
    /// - `position_sec`: posição alvo em segundos quando `action == "seek"` (`0..=86400`, entrada).
    ///
    /// # Retorno
    /// `Ok(true)` quando a ação foi aceita pela sessão ou fallback Win32; erro estável se inválida ou timeout.
    pub(crate) fn control_media(
        &self,
        action: &str,
        position_sec: Option<u32>,
    ) -> Result<bool, &'static str> {
        self.send_control(None, action, position_sec)
    }

    /// Executa a ação em um player específico, sem recorrer às teclas de mídia do Windows.
    ///
    /// # Parâmetros
    /// - `source_id`: ID devolvido em `media_sessions` (entrada).
    /// - `action`, `position_sec`: mesma operação fechada de [`Self::control_media`] (entrada).
    ///
    /// # Retorno
    /// `Ok(false)` quando o player recusa; `unknown_media_source_id` quando ele não está aberto.
    pub(crate) fn control_source(
        &self,
        source_id: &str,
        action: &str,
        position_sec: Option<u32>,
    ) -> Result<bool, &'static str> {
        self.send_control(Some(source_id.chars().take(40).collect()), action, position_sec)
    }

    /// Valida a ação, envia à thread SMTC e aguarda a confirmação por tempo limitado.
    fn send_control(
        &self,
        target: Option<String>,
        action: &str,
        position_sec: Option<u32>,
    ) -> Result<bool, &'static str> {
        let clean_action = match action.trim().to_ascii_lowercase().as_str() {
            "playpause" | "play_pause" => "playpause",
            "pause" => "pause",
            "next" => "next",
            "prev" | "previous" => "prev",
            "seek" => "seek",
            "shuffle_toggle" => "shuffle_toggle",
            "repeat_cycle" => "repeat_cycle",
            "source_next" => "source_next",
            _ => return Err("media_action_invalid"),
        };
        if clean_action == "seek" && position_sec.is_none_or(|s| s > 86_400) {
            return Err("media_seek_position_invalid");
        }
        #[cfg(windows)]
        {
            let (reply_tx, reply_rx) = mpsc::channel();
            if self
                .tx
                .send(SmtcWorkerMsg::Control {
                    target,
                    action: clean_action.to_owned(),
                    position_sec,
                    reply: reply_tx,
                })
                .is_err()
            {
                return Err("smtc_worker_unavailable");
            }
            match reply_rx.recv_timeout(SMTC_CONTROL_TIMEOUT) {
                Ok(res) => res,
                Err(_) => Err("smtc_control_timeout"),
            }
        }
        #[cfg(not(windows))]
        {
            let _ = (target, clean_action, position_sec);
            Err("smtc_windows_only")
        }
    }

    /// Seleciona manualmente pelo `source_id` qual player aberto no Windows passa a ser controlado.
    ///
    /// # Parâmetros
    /// - `source_id`: identificador retornado em `media_sessions`, ou `auto` para seguir o que estiver tocando (entrada).
    pub(crate) fn select_source(&self, source_id: &str) -> Result<(), &'static str> {
        #[cfg(windows)]
        {
            let clean = sanitize_plain_text(source_id, 40);
            if clean.is_empty() {
                return Err("invalid_media_source_id");
            }
            let (reply_tx, reply_rx) = mpsc::channel();
            if self
                .tx
                .send(SmtcWorkerMsg::SelectSource {
                    source_id: clean,
                    reply: reply_tx,
                })
                .is_err()
            {
                return Err("smtc_worker_unavailable");
            }
            match reply_rx.recv_timeout(SMTC_CONTROL_TIMEOUT) {
                Ok(res) => res,
                Err(_) => Err("smtc_control_timeout"),
            }
        }
        #[cfg(not(windows))]
        {
            let _ = source_id;
            Err("smtc_windows_only")
        }
    }

    /// Sinaliza término limpo da thread de monitoramento SMTC durante o encerramento do aplicativo.
    pub(crate) fn shutdown(&self) {
        #[cfg(windows)]
        {
            let _ = self.tx.send(SmtcWorkerMsg::Shutdown);
        }
    }
}

/// Normaliza `SourceAppUserModelId` do Windows em rótulo fechado de provedor para UI/paleta.
///
/// # Parâmetros
/// - `raw_app_id`: identificador AUMID reportado pelo Windows SMTC (ex.: `Chrome`, `Spotify.exe`, `AmazonVideo.PrimeVideo...`, entrada).
/// - `title_hint`: título atual opcional para refinar casos conhecidos como YouTube Music ou Prime Video no navegador (entrada).
///
/// # Retorno
/// Slug curto seguro sem caminhos (`spotify`, `prime_video`, `youtube_music`, `chrome`, `edge`, `firefox`, `tokibi`, `vlc`, ...).
pub(crate) fn friendly_media_provider(raw_app_id: &str, title_hint: &str) -> String {
    let lower = raw_app_id.to_ascii_lowercase();
    let title_lower = title_hint.to_ascii_lowercase();
    if lower.contains("tokibimusic") || lower.contains("tokibi") {
        return "tokibi".to_owned();
    }
    if lower.contains("amazonvideo") || lower.contains("primevideo") || title_lower.contains("prime video") {
        return "prime_video".to_owned();
    }
    if lower.contains("spotify") {
        return "spotify".to_owned();
    }
    if lower.contains("youtubemusic") || title_lower.contains("youtube music") {
        return "youtube_music".to_owned();
    }
    if lower.contains("deezer") {
        return "deezer".to_owned();
    }
    if lower.contains("applemusic") || lower.contains("apple.music") || lower.contains("itunes") {
        return "apple_music".to_owned();
    }
    if lower.contains("msedge") {
        return "edge".to_owned();
    }
    if lower.contains("chrome") {
        return "chrome".to_owned();
    }
    if lower.contains("brave") {
        return "brave".to_owned();
    }
    if lower.contains("firefox") || lower.contains("308046b0af4a39cb") {
        return "firefox".to_owned();
    }
    if lower.contains("opera") {
        return "opera".to_owned();
    }
    if lower.contains("vlc") {
        return "vlc".to_owned();
    }
    if lower.contains("zune") || lower.contains("media") {
        return "media_player".to_owned();
    }
    let before_bang = raw_app_id.split('!').next().unwrap_or(raw_app_id);
    let last_segment = before_bang.rsplit(['\\', '/', '.']).find(|seg| {
        !seg.is_empty() && !seg.eq_ignore_ascii_case("exe") && !seg.eq_ignore_ascii_case("app")
    });
    let fallback = last_segment.unwrap_or("midia_pc");
    #[cfg(windows)]
    {
        sanitize_plain_text(fallback, 24)
    }
    #[cfg(not(windows))]
    {
        fallback.chars().take(24).collect()
    }
}

/// Calcula a posição atual aproximada em segundos combinando posição base SMTC e tempo decorrido desde `LastUpdatedTime`.
///
/// # Parâmetros
/// - `pos_ticks`: posição reportada pela sessão em ticks de `100 ns` (entrada).
/// - `start_ticks`: início da timeline SMTC em ticks de `100 ns` (entrada).
/// - `dur_sec`: duração total calculada em segundos quando positiva e limitada (`0..=86400`, entrada).
/// - `last_updated_ticks`: instante UTC `FILETIME` (`UniversalTime`) em que o player publicou `pos_ticks` (entrada).
/// - `now_ticks`: instante UTC `FILETIME` atual do sistema em ticks de `100 ns` (entrada).
/// - `playing`: `true` se o player está reproduzindo neste momento e deve extrapolar o avanço (entrada).
///
/// # Retorno
/// Posição sanitizada em segundos dentro de `[0, dur_sec]` (ou `[0, 86400]` quando duração ausente).
pub(crate) fn compute_effective_position_seconds(
    pos_ticks: i64,
    start_ticks: i64,
    dur_sec: Option<u32>,
    last_updated_ticks: i64,
    now_ticks: i64,
    playing: bool,
) -> Option<u32> {
    let mut rel_ticks = pos_ticks.saturating_sub(start_ticks).max(0);
    if playing && last_updated_ticks > 116_444_736_000_000_000 && now_ticks > last_updated_ticks {
        // Limita extrapolação para evitar saltos caso um player não atualize `LastUpdatedTime` por horas.
        let elapsed = (now_ticks - last_updated_ticks).min(6 * 3_600 * WINRT_TICKS_PER_SEC);
        rel_ticks = rel_ticks.saturating_add(elapsed);
    }
    let mut sec = (rel_ticks / WINRT_TICKS_PER_SEC).clamp(0, 86_400) as u32;
    if let Some(d) = dur_sec {
        sec = sec.min(d);
    }
    Some(sec)
}

/// Lê instante UTC atual em ticks `FILETIME` (`100 ns` desde 1601-01-01) compatível com `DateTime.UniversalTime`.
#[cfg(windows)]
fn current_winrt_utc_ticks() -> i64 {
    // SAFETY: estrutura `FILETIME` simples preenchida diretamente pela API Win32 sem ponteiros dinâmicos.
    let ft: FILETIME = unsafe { GetSystemTimeAsFileTime() };
    ((ft.dwHighDateTime as i64) << 32) | (ft.dwLowDateTime as i64)
}

/// Gera identificador curto único e determinístico por sessão SMTC baseado no provedor/AUMID.
#[cfg(windows)]
fn build_smtc_session_id(raw_app_id: &str, used: &[String]) -> String {
    let base = friendly_media_provider(raw_app_id, "");
    slugify_shortcut_id(&base, used)
}

/// Rótulo curto amigável de aplicativo para exibição na lista de fontes (`media-sources`).
#[cfg(windows)]
fn friendly_session_app_label(provider: &str, raw_app_id: &str) -> String {
    match provider {
        "tokibi" => "Tokibi Música".to_owned(),
        "prime_video" => "Prime Video".to_owned(),
        "spotify" => "Spotify".to_owned(),
        "youtube_music" => "YouTube Music".to_owned(),
        "deezer" => "Deezer".to_owned(),
        "apple_music" => "Apple Music".to_owned(),
        "edge" => "Microsoft Edge".to_owned(),
        "chrome" => "Google Chrome".to_owned(),
        "brave" => "Brave".to_owned(),
        "firefox" => "Firefox".to_owned(),
        "opera" => "Opera".to_owned(),
        "vlc" => "VLC".to_owned(),
        _ => sanitize_plain_text(raw_app_id.split('!').next().unwrap_or(raw_app_id), 24),
    }
}

/// Preenche em `info` posição, duração, modos e comandos aceitos por `session`.
///
/// # Parâmetros
/// - `session`: player SMTC aberto (entrada).
/// - `info`: resumo com `playing` já definido, usado para avançar a posição (entrada/saída).
#[cfg(windows)]
fn fill_session_transport(
    session: &GlobalSystemMediaTransportControlsSession,
    info: &mut GadgetsMediaSessionInfoV1,
) {
    let playback = session.GetPlaybackInfo().ok();
    if let Some(controls) = playback.as_ref().and_then(|p| p.Controls().ok()) {
        info.can_play_pause =
            controls.IsPlayEnabled().unwrap_or(false) || controls.IsPauseEnabled().unwrap_or(false);
        info.can_next = controls.IsNextEnabled().unwrap_or(false);
        info.can_prev = controls.IsPreviousEnabled().unwrap_or(false);
        info.can_seek = controls.IsPlaybackPositionEnabled().unwrap_or(false);
        info.can_shuffle = controls.IsShuffleEnabled().unwrap_or(false);
        info.can_repeat = controls.IsRepeatEnabled().unwrap_or(false);
    }
    info.shuffle = playback
        .as_ref()
        .and_then(|p| p.IsShuffleActive().ok())
        .and_then(|r| r.Value().ok());
    info.repeat = playback
        .as_ref()
        .and_then(|p| p.AutoRepeatMode().ok())
        .and_then(|r| r.Value().ok())
        .map(|mode| match mode {
            MediaPlaybackAutoRepeatMode::Track => "track",
            MediaPlaybackAutoRepeatMode::List => "list",
            _ => "none",
        })
        .unwrap_or("")
        .to_owned();
    let Ok(timeline) = session.GetTimelineProperties() else {
        return;
    };
    let start = timeline.StartTime().map(|t| t.duration).unwrap_or(0);
    let length = timeline.EndTime().map(|t| t.duration).unwrap_or(0).saturating_sub(start);
    info.dur_sec = (length > 0).then(|| (length / WINRT_TICKS_PER_SEC).clamp(1, 86_400) as u32);
    info.pos_sec = compute_effective_position_seconds(
        timeline.Position().map(|t| t.duration).unwrap_or(0),
        start,
        info.dur_sec,
        timeline.LastUpdatedTime().map(|d| d.universal_time).unwrap_or(0),
        current_winrt_utc_ticks(),
        info.playing,
    );
}

/// Enumera sessões SMTC abertas e escolhe a selecionada (preferência manual > tocando > sessão atual do Windows).
#[cfg(windows)]
fn pick_and_list_smtc_sessions(
    mgr: &GlobalSystemMediaTransportControlsSessionManager,
    preferred_id: Option<&str>,
) -> (
    Option<(String, GlobalSystemMediaTransportControlsSession)>,
    Vec<GadgetsMediaSessionInfoV1>,
) {
    let mut entries: Vec<(String, GlobalSystemMediaTransportControlsSession, GadgetsMediaSessionInfoV1)> =
        Vec::new();
    let mut used_ids: Vec<String> = Vec::new();
    let current_aumid = mgr
        .GetCurrentSession()
        .ok()
        .and_then(|s| s.SourceAppUserModelId().ok())
        .map(|h| h.to_string_lossy());

    if let Ok(all) = mgr.GetSessions() {
        let count = all.Size().unwrap_or(0).min(8);
        // Percorre até 8 players SMTC abertos coletando id, provedor, faixa e estado de reprodução.
        for idx in 0..count {
            let Ok(sess) = all.GetAt(idx) else {
                continue;
            };
            let raw_aumid = sess
                .SourceAppUserModelId()
                .map(|h| h.to_string_lossy())
                .unwrap_or_default();
            let id = build_smtc_session_id(&raw_aumid, &used_ids);
            used_ids.push(id.clone());
            let props = sess.TryGetMediaPropertiesAsync().and_then(|op| op.join()).ok();
            let raw_title = props
                .as_ref()
                .and_then(|p| p.Title().ok())
                .map(|h| h.to_string_lossy())
                .unwrap_or_default();
            let raw_artist = props
                .as_ref()
                .and_then(|p| p.Artist().ok())
                .map(|h| h.to_string_lossy())
                .unwrap_or_default();
            let title = sanitize_plain_text(&raw_title, 48);
            let artist = sanitize_plain_text(&raw_artist, 36);
            let playing = sess
                .GetPlaybackInfo()
                .ok()
                .and_then(|p| p.PlaybackStatus().ok())
                == Some(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing);
            let provider = friendly_media_provider(&raw_aumid, &format!("{title} {artist}"));
            let app_name = friendly_session_app_label(&provider, &raw_aumid);
            let mut info = GadgetsMediaSessionInfoV1 {
                id: id.clone(),
                app_name,
                provider,
                title: if title.is_empty() {
                    "Sessão pronta".to_owned()
                } else {
                    title
                },
                artist,
                playing,
                ..GadgetsMediaSessionInfoV1::default()
            };
            fill_session_transport(&sess, &mut info);
            entries.push((id, sess, info));
        }
    }

    if entries.is_empty() {
        if let Some(cur) = mgr.GetCurrentSession().ok() {
            let raw_aumid = cur
                .SourceAppUserModelId()
                .map(|h| h.to_string_lossy())
                .unwrap_or_default();
            let id = build_smtc_session_id(&raw_aumid, &[]);
            let provider = friendly_media_provider(&raw_aumid, "");
            let mut info = GadgetsMediaSessionInfoV1 {
                id: id.clone(),
                app_name: friendly_session_app_label(&provider, &raw_aumid),
                provider,
                title: "Sessão ativa".to_owned(),
                artist: String::new(),
                selected: true,
                ..GadgetsMediaSessionInfoV1::default()
            };
            fill_session_transport(&cur, &mut info);
            return (Some((id, cur)), vec![info]);
        }
        return (None, Vec::new());
    }

    let selected_idx = preferred_id
        .and_then(|pid| entries.iter().position(|(id, _, _)| id == pid))
        .or_else(|| entries.iter().position(|(_, _, info)| info.playing))
        .or_else(|| {
            current_aumid.as_ref().and_then(|cur| {
                entries.iter().position(|(_, sess, _)| {
                    sess.SourceAppUserModelId()
                        .map(|h| h.to_string_lossy() == *cur)
                        .unwrap_or(false)
                })
            })
        })
        .unwrap_or(0);

    let mut list_out = Vec::with_capacity(entries.len());
    let mut picked: Option<(String, GlobalSystemMediaTransportControlsSession)> = None;
    for (idx, (id, sess, mut info)) in entries.into_iter().enumerate() {
        if idx == selected_idx {
            info.selected = true;
            picked = Some((id, sess));
        }
        list_out.push(info);
    }
    (picked, list_out)
}

/// Lê stream da miniatura WinRT, converte para JPEG compacto `<= 112px` e valida por `sanitize_artwork_data_url`.
#[cfg(windows)]
fn read_and_encode_smtc_thumbnail(
    session: &GlobalSystemMediaTransportControlsSession,
    title: &str,
    artist: &str,
    revision: u64,
    cache: &mut SmtcArtworkCache,
    now: Instant,
) -> Option<String> {
    let source_id = session
        .SourceAppUserModelId()
        .map(|h| h.to_string_lossy())
        .unwrap_or_default();
    let track_key = format!("{source_id}|{title}|{artist}");
    if !cache.should_attempt_read(&track_key, revision, now) {
        return cache.cached_data_url.clone();
    }

    let props = match session.TryGetMediaPropertiesAsync().and_then(|op| op.join()) {
        Ok(p) => p,
        Err(_) => {
            cache.record_bytes(0, None, now);
            return cache.cached_data_url.clone();
        }
    };
    let Ok(thumb_ref) = props.Thumbnail() else {
        cache.cached_data_url = None;
        cache.last_read_at = Some(now);
        return None;
    };
    let Ok(stream) = thumb_ref.OpenReadAsync().and_then(|op| op.join()) else {
        cache.record_bytes(0, None, now);
        return cache.cached_data_url.clone();
    };
    let stream_size = stream.Size().unwrap_or(0);
    if stream_size == 0 || stream_size > MAX_SMTC_RAW_THUMB_BYTES {
        cache.record_bytes(0, None, now);
        return cache.cached_data_url.clone();
    }

    let mut raw_bytes = vec![0u8; stream_size as usize];
    let _ = stream.Seek(0);
    if let Ok(input_stream) = stream.GetInputStreamAt(0) {
        if let Ok(reader) = DataReader::CreateDataReader(&input_stream) {
            if reader
                .LoadAsync(stream_size as u32)
                .and_then(|op| op.join())
                .is_ok()
            {
                let _ = reader.ReadBytes(&mut raw_bytes);
            }
        }
    }
    if raw_bytes.iter().all(|&b| b == 0) {
        cache.record_bytes(0, None, now);
        return cache.cached_data_url.clone();
    }

    let mut raw_hasher = DefaultHasher::new();
    raw_bytes.hash(&mut raw_hasher);
    let raw_hash = raw_hasher.finish();
    if cache.raw_hash == raw_hash && cache.cached_data_url.is_some() {
        cache.last_read_at = Some(now);
        return cache.cached_data_url.clone();
    }

    // Reamostra via WinRT Imaging (`<= 112×112` JPEG) para caber no orçamento compacto de `/api/state` e `DockStateCache`.
    let content_type = stream
        .ContentType()
        .map(|s| s.to_string_lossy().to_ascii_lowercase())
        .unwrap_or_default();
    let _ = stream.Seek(0);
    let encoded_url = stream
        .cast::<windows::Storage::Streams::IRandomAccessStream>()
        .ok()
        .and_then(|ras| transcode_smtc_thumbnail_jpeg(&ras))
        .or_else(|| {
        if raw_bytes.len() <= 11_800 && (content_type.contains("jpeg") || content_type.contains("jpg") || content_type.contains("png")) {
            let prefix = if content_type.contains("png") {
                "data:image/png;base64,"
            } else {
                "data:image/jpeg;base64,"
            };
            let candidate = format!("{prefix}{}", BASE64_STANDARD.encode(&raw_bytes));
            crate::gadgets_compat::sanitize_artwork_data_url(Some(&candidate))
        } else {
            None
        }
    });

    cache.record_bytes(raw_hash, encoded_url, now);
    cache.cached_data_url.clone()
}

/// Decodifica o stream de thumbnail SMTC e gera JPEG reamostrado (`<= 112px`) em memória compatível com `sanitize_artwork_data_url`.
#[cfg(windows)]
fn transcode_smtc_thumbnail_jpeg(
    stream: &windows::Storage::Streams::IRandomAccessStream,
) -> Option<String> {
    let decoder = BitmapDecoder::CreateAsync(stream).ok()?.join().ok()?;
    let orig_w = decoder.PixelWidth().ok()?.max(1);
    let orig_h = decoder.PixelHeight().ok()?.max(1);
    let max_edge = orig_w.max(orig_h);
    let (target_w, target_h) = if max_edge > SMTC_THUMB_EDGE_PX {
        let scale = SMTC_THUMB_EDGE_PX as f64 / max_edge as f64;
        (
            ((orig_w as f64 * scale).round() as u32).max(16),
            ((orig_h as f64 * scale).round() as u32).max(16),
        )
    } else {
        (orig_w, orig_h)
    };

    let transform = BitmapTransform::new().ok()?;
    let _ = transform.SetScaledWidth(target_w);
    let _ = transform.SetScaledHeight(target_h);
    let _ = transform.SetInterpolationMode(BitmapInterpolationMode::Fant);

    let software_bmp = decoder
        .GetSoftwareBitmapTransformedAsync(
            BitmapPixelFormat::Bgra8,
            BitmapAlphaMode::Premultiplied,
            &transform,
            ExifOrientationMode::RespectExifOrientation,
            ColorManagementMode::DoNotColorManage,
        )
        .ok()?
        .join()
        .ok()?;

    let out_stream = InMemoryRandomAccessStream::new().ok()?;
    let encoder_id = BitmapEncoder::JpegEncoderId().ok()?;
    let encoder = BitmapEncoder::CreateAsync(encoder_id, &out_stream)
        .ok()?
        .join()
        .ok()?;
    encoder.SetSoftwareBitmap(&software_bmp).ok()?;
    encoder.FlushAsync().ok()?.join().ok()?;

    let out_size = out_stream.Size().ok()?;
    if out_size == 0 || out_size > 12_000 {
        return None;
    }
    let input_stream = out_stream.GetInputStreamAt(0).ok()?;
    let reader = DataReader::CreateDataReader(&input_stream).ok()?;
    reader.LoadAsync(out_size as u32).ok()?.join().ok()?;
    let mut jpeg_bytes = vec![0u8; out_size as usize];
    reader.ReadBytes(&mut jpeg_bytes).ok()?;
    let data_url = format!("data:image/jpeg;base64,{}", BASE64_STANDARD.encode(&jpeg_bytes));
    crate::gadgets_compat::sanitize_artwork_data_url(Some(&data_url))
}

/// Reamostra e converte bytes brutos de imagem (`JPEG`/`PNG`) em `data:image/jpeg;base64,...` compacto (`<= 16 KiB`).
///
/// # Parâmetros
/// - `raw_bytes`: conteúdo binário da imagem lida em arquivo local (`<= 8 MiB`, entrada).
///
/// # Retorno
/// `Some(String)` pronta e sanitizada para exibição no Desktop, Notch e Mobile, ou `None` se inválida.
#[cfg(windows)]
pub(crate) fn transcode_image_bytes_to_jpeg_data_url(raw_bytes: &[u8]) -> Option<String> {
    if raw_bytes.is_empty() || raw_bytes.len() as u64 > MAX_SMTC_RAW_THUMB_BYTES {
        return None;
    }
    struct ComInitGuard(bool);
    impl Drop for ComInitGuard {
        fn drop(&mut self) {
            if self.0 {
                // SAFETY: emparelhado somente quando `CoInitializeEx` retornou `Ok` nesta thread.
                unsafe { CoUninitialize() };
            }
        }
    }
    let init_hr = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
    let _com_guard = ComInitGuard(init_hr.is_ok());

    if let Ok(stream) = InMemoryRandomAccessStream::new() {
        if let Ok(writer) = DataWriter::CreateDataWriter(&stream) {
            if writer.WriteBytes(raw_bytes).is_ok()
                && writer.StoreAsync().ok().and_then(|op| op.join().ok()).is_some()
                && stream.Seek(0).is_ok()
            {
                if let Ok(iface) = stream.cast::<IRandomAccessStream>() {
                    if let Some(url) = transcode_smtc_thumbnail_jpeg(&iface) {
                        return Some(url);
                    }
                }
            }
        }
    }

    if raw_bytes.len() <= 12_000 && raw_bytes.starts_with(&[0xFF, 0xD8]) {
        let candidate = format!("data:image/jpeg;base64,{}", BASE64_STANDARD.encode(raw_bytes));
        return crate::gadgets_compat::sanitize_artwork_data_url(Some(&candidate));
    }
    None
}

/// Envia tecla virtual global do Windows quando nenhuma sessão SMTC está registrada (`VK_MEDIA_*`).
#[cfg(windows)]
fn send_virtual_media_key(vk: VIRTUAL_KEY) -> bool {
    let inputs = [
        INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: vk,
                    wScan: 0,
                    dwFlags: Default::default(),
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        },
        INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: vk,
                    wScan: 0,
                    dwFlags: KEYEVENTF_KEYUP,
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        },
    ];
    // SAFETY: array fixo na stack com tamanho e stride exatos de `INPUT`.
    let sent = unsafe { SendInput(&inputs, std::mem::size_of::<INPUT>() as i32) };
    sent == inputs.len() as u32
}

/// Anexa handlers WinRT à sessão selecionada e coleta metadados, timeline, controles, modos e miniatura.
#[cfg(windows)]
fn poll_smtc_once(
    mgr: &GlobalSystemMediaTransportControlsSessionManager,
    preferred_id: &mut Option<String>,
    observed: &mut Option<ObservedSessionTokens>,
    revision: &Arc<AtomicU64>,
    tx_events: &Sender<SmtcWorkerMsg>,
    artwork_cache: &mut SmtcArtworkCache,
) -> SmtcMediaSnapshot {
    let (picked, media_sessions) = pick_and_list_smtc_sessions(mgr, preferred_id.as_deref());
    let Some((selected_source_id, session)) = picked else {
        if let Some(prev) = observed.take() {
            prev.detach();
        }
        *preferred_id = None;
        artwork_cache.clear();
        return SmtcMediaSnapshot::default();
    };
    if preferred_id
        .as_deref()
        .is_some_and(|pref| !media_sessions.iter().any(|s| s.id == pref))
    {
        *preferred_id = None;
    }

    let source_id = session
        .SourceAppUserModelId()
        .map(|h| h.to_string_lossy())
        .unwrap_or_default();

    let need_rebind = observed
        .as_ref()
        .is_none_or(|cur| cur.source_id != source_id);
    if need_rebind {
        if let Some(prev) = observed.take() {
            prev.detach();
        }
        let rev_a = Arc::clone(revision);
        let tx_a = tx_events.clone();
        let media_token = session
            .MediaPropertiesChanged(&TypedEventHandler::new(move |_, _| {
                rev_a.fetch_add(1, Ordering::Relaxed);
                let _ = tx_a.send(SmtcWorkerMsg::WakeFromEvent);
                Ok(())
            }))
            .ok();

        let rev_b = Arc::clone(revision);
        let tx_b = tx_events.clone();
        let playback_token = session
            .PlaybackInfoChanged(&TypedEventHandler::new(move |_, _| {
                rev_b.fetch_add(1, Ordering::Relaxed);
                let _ = tx_b.send(SmtcWorkerMsg::WakeFromEvent);
                Ok(())
            }))
            .ok();

        let rev_c = Arc::clone(revision);
        let tx_c = tx_events.clone();
        let timeline_token = session
            .TimelinePropertiesChanged(&TypedEventHandler::new(move |_, _| {
                rev_c.fetch_add(1, Ordering::Relaxed);
                let _ = tx_c.send(SmtcWorkerMsg::WakeFromEvent);
                Ok(())
            }))
            .ok();

        *observed = Some(ObservedSessionTokens {
            session: session.clone(),
            source_id: source_id.clone(),
            media_token,
            playback_token,
            timeline_token,
        });
    }

    let props = session.TryGetMediaPropertiesAsync().and_then(|op| op.join()).ok();
    let pb = session.GetPlaybackInfo().ok();

    let raw_title = props
        .as_ref()
        .and_then(|p| p.Title().ok())
        .map(|h| h.to_string_lossy())
        .unwrap_or_default();
    let raw_artist = props
        .as_ref()
        .and_then(|p| p.Artist().ok())
        .map(|h| h.to_string_lossy())
        .unwrap_or_default();
    let raw_album = props
        .as_ref()
        .and_then(|p| p.AlbumTitle().ok())
        .map(|h| h.to_string_lossy())
        .unwrap_or_default();
    let raw_sub = props
        .as_ref()
        .and_then(|p| p.Subtitle().ok())
        .map(|h| h.to_string_lossy())
        .unwrap_or_default();

    let title = sanitize_plain_text(&raw_title, 64);
    let artist_src = if !raw_artist.trim().is_empty() {
        raw_artist
    } else if !raw_album.trim().is_empty() {
        raw_album
    } else {
        raw_sub
    };
    let artist = sanitize_plain_text(&artist_src, 48);
    let provider = friendly_media_provider(&source_id, &format!("{title} {artist}"));

    if title.is_empty() {
        artwork_cache.clear();
        return SmtcMediaSnapshot::default();
    }

    let playing = pb
        .as_ref()
        .and_then(|p| p.PlaybackStatus().ok())
        == Some(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing);
    let rev_val = revision.load(Ordering::Relaxed);
    let artwork_data_url =
        read_and_encode_smtc_thumbnail(&session, &title, &artist, rev_val, artwork_cache, Instant::now());

    // A lista já traz posição, modos e comandos de cada player, inclusive do selecionado.
    let transport = media_sessions
        .iter()
        .find(|s| s.id == selected_source_id)
        .cloned()
        .unwrap_or_default();

    SmtcMediaSnapshot {
        has_session: true,
        playing,
        pinned: preferred_id.is_some(),
        selected_source_id,
        media_sessions,
        provider,
        title,
        artist,
        artwork_data_url,
        pos_sec: transport.pos_sec,
        dur_sec: transport.dur_sec,
        can_play_pause: transport.can_play_pause,
        can_next: transport.can_next,
        can_prev: transport.can_prev,
        can_seek: transport.can_seek,
        shuffle_active: transport.shuffle,
        repeat_mode: if transport.repeat.is_empty() { "none".to_owned() } else { transport.repeat },
    }
}

/// Loop principal na thread COM MTA escutando eventos SMTC e comandos fechados até receber `Shutdown`.
#[cfg(windows)]
fn run_smtc_worker(
    latest: Arc<Mutex<SmtcMediaSnapshot>>,
    rx: Receiver<SmtcWorkerMsg>,
    tx_events: Sender<SmtcWorkerMsg>,
    on_change: Arc<dyn Fn(&SmtcMediaSnapshot) + Send + Sync>,
    diagnostics: OperationalLogger,
) {
    let _com_guard = match SmtcComGuard::init() {
        Ok(g) => Some(g),
        Err(hr) => {
            let op_id = OperationalLogger::new_operation_id();
            let _ = diagnostics.record(LogEvent {
                component: "gadgets_media_smtc",
                event: "gadgets_hub.media_smtc.com_init",
                severity: LogSeverity::Warn,
                operation_id: &op_id,
                stage: "startup",
                outcome: "degraded",
                error_code: Some("winrt_com_mta_init_failed"),
                provider_id: None,
                platform_code: Some(hr as i64),
                duration_ms: None,
            });
            None
        }
    };

    let revision = Arc::new(AtomicU64::new(1));
    let mut manager: Option<GlobalSystemMediaTransportControlsSessionManager> = None;
    let mut mgr_cur_tok: Option<i64> = None;
    let mut mgr_sess_tok: Option<i64> = None;
    let mut observed: Option<ObservedSessionTokens> = None;
    let mut preferred_source_id: Option<String> = None;
    let mut artwork_cache = SmtcArtworkCache::new();
    let mut prev_sig = SmtcStructuralSig::default();
    let mut last_mgr_attempt: Option<Instant> = None;

    // Loop contínuo com espera adaptativa entre `1 s` (mídia tocando) e `2 s` (ocioso), interrompido em `Shutdown`.
    loop {
        if manager.is_none()
            && last_mgr_attempt.is_none_or(|t| t.elapsed() >= SMTC_RETRY_MANAGER_DELAY)
        {
            last_mgr_attempt = Some(Instant::now());
            if let Ok(mgr) = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
                .and_then(|op| op.join())
            {
                let rev_1 = Arc::clone(&revision);
                let tx_1 = tx_events.clone();
                mgr_cur_tok = mgr
                    .CurrentSessionChanged(&TypedEventHandler::new(move |_, _| {
                        rev_1.fetch_add(1, Ordering::Relaxed);
                        let _ = tx_1.send(SmtcWorkerMsg::WakeFromEvent);
                        Ok(())
                    }))
                    .ok();

                let rev_2 = Arc::clone(&revision);
                let tx_2 = tx_events.clone();
                mgr_sess_tok = mgr
                    .SessionsChanged(&TypedEventHandler::new(move |_, _| {
                        rev_2.fetch_add(1, Ordering::Relaxed);
                        let _ = tx_2.send(SmtcWorkerMsg::WakeFromEvent);
                        Ok(())
                    }))
                    .ok();

                manager = Some(mgr);
            }
        }

        let snap = if let Some(ref mgr) = manager {
            poll_smtc_once(
                mgr,
                &mut preferred_source_id,
                &mut observed,
                &revision,
                &tx_events,
                &mut artwork_cache,
            )
        } else {
            SmtcMediaSnapshot::default()
        };

        {
            let mut guard = match latest.lock() {
                Ok(g) => g,
                Err(poisoned) => poisoned.into_inner(),
            };
            *guard = snap.clone();
        }
        let next_sig = SmtcStructuralSig::from_snapshot(&snap);
        if next_sig != prev_sig {
            prev_sig = next_sig;
            on_change(&snap);
        }

        let wait = if snap.playing {
            SMTC_ACTIVE_POLL
        } else {
            SMTC_IDLE_POLL
        };
        match rx.recv_timeout(wait) {
            Ok(SmtcWorkerMsg::Shutdown) | Err(RecvTimeoutError::Disconnected) => break,
            Ok(SmtcWorkerMsg::WakeFromEvent) | Err(RecvTimeoutError::Timeout) => {}
            Ok(SmtcWorkerMsg::SelectSource { source_id, reply }) => {
                let res = if source_id == "auto" {
                    preferred_source_id = None;
                    Ok(())
                } else if let Some(ref mgr) = manager {
                    let (_, list) = pick_and_list_smtc_sessions(mgr, None);
                    if list.iter().any(|s| s.id == source_id) {
                        preferred_source_id = Some(source_id);
                        Ok(())
                    } else {
                        Err("unknown_media_source_id")
                    }
                } else {
                    Err("smtc_manager_unavailable")
                };
                let _ = reply.send(res);
                if let Some(ref mgr) = manager {
                    let post_snap = poll_smtc_once(
                        mgr,
                        &mut preferred_source_id,
                        &mut observed,
                        &revision,
                        &tx_events,
                        &mut artwork_cache,
                    );
                    {
                        let mut guard = match latest.lock() {
                            Ok(g) => g,
                            Err(poisoned) => poisoned.into_inner(),
                        };
                        *guard = post_snap.clone();
                    }
                    prev_sig = SmtcStructuralSig::from_snapshot(&post_snap);
                    on_change(&post_snap);
                }
            }
            Ok(SmtcWorkerMsg::Control {
                target,
                action,
                position_sec,
                reply,
            }) => {
                let res = execute_smtc_control(
                    manager.as_ref(),
                    &mut preferred_source_id,
                    target.as_deref(),
                    &action,
                    position_sec,
                );
                let _ = reply.send(res);
                // Reamostra imediatamente para refletir a alteração em Desktop Preview e Mobile no mesmo ciclo.
                if let Some(ref mgr) = manager {
                    let post_snap = poll_smtc_once(
                        mgr,
                        &mut preferred_source_id,
                        &mut observed,
                        &revision,
                        &tx_events,
                        &mut artwork_cache,
                    );
                    {
                        let mut guard = match latest.lock() {
                            Ok(g) => g,
                            Err(poisoned) => poisoned.into_inner(),
                        };
                        *guard = post_snap.clone();
                    }
                    let post_sig = SmtcStructuralSig::from_snapshot(&post_snap);
                    if post_sig != prev_sig {
                        prev_sig = post_sig;
                    }
                    on_change(&post_snap);
                }
            }
        }
    }

    if let Some(prev) = observed.take() {
        prev.detach();
    }
    if let Some(mgr) = manager.take() {
        if let Some(tok) = mgr_cur_tok {
            let _ = mgr.RemoveCurrentSessionChanged(tok);
        }
        if let Some(tok) = mgr_sess_tok {
            let _ = mgr.RemoveSessionsChanged(tok);
        }
    }
}

/// Despacha comando fechado sobre a sessão SMTC preferida ou usa tecla de mídia virtual quando ausente.
#[cfg(windows)]
fn execute_smtc_control(
    manager: Option<&GlobalSystemMediaTransportControlsSessionManager>,
    preferred_source_id: &mut Option<String>,
    target: Option<&str>,
    action: &str,
    position_sec: Option<u32>,
) -> Result<bool, &'static str> {
    if let Some(mgr) = manager {
        let (picked, list) =
            pick_and_list_smtc_sessions(mgr, target.or(preferred_source_id.as_deref()));
        // Um player fixado que foi fechado não pode repassar o comando a outro.
        if let Some(id) = target {
            if !picked.as_ref().is_some_and(|(sid, _)| sid == id) {
                return Err("unknown_media_source_id");
            }
        }
        if action == "source_next" {
            if list.len() > 1 {
                let cur_idx = picked
                    .as_ref()
                    .and_then(|(sid, _)| list.iter().position(|item| &item.id == sid))
                    .unwrap_or(0);
                let next_idx = (cur_idx + 1) % list.len();
                *preferred_source_id = Some(list[next_idx].id.clone());
                return Ok(true);
            }
            return Ok(false);
        }
        if let Some((_, sess)) = picked {
            let ok = match action {
                "playpause" => sess
                    .TryTogglePlayPauseAsync()
                    .and_then(|op| op.join())
                    .unwrap_or(false),
                "pause" => sess
                    .TryPauseAsync()
                    .and_then(|op| op.join())
                    .unwrap_or(false),
                "next" => sess
                    .TrySkipNextAsync()
                    .and_then(|op| op.join())
                    .unwrap_or(false),
                "prev" => sess
                    .TrySkipPreviousAsync()
                    .and_then(|op| op.join())
                    .unwrap_or(false),
                "seek" => {
                    let sec = position_sec.unwrap_or(0) as i64;
                    let start_ticks = sess
                        .GetTimelineProperties()
                        .and_then(|t| t.StartTime())
                        .map(|t| t.duration)
                        .unwrap_or(0);
                    let target_ticks =
                        start_ticks.saturating_add(sec.saturating_mul(WINRT_TICKS_PER_SEC));
                    sess.TryChangePlaybackPositionAsync(target_ticks)
                        .and_then(|op| op.join())
                        .unwrap_or(false)
                }
                "shuffle_toggle" => {
                    let cur = sess
                        .GetPlaybackInfo()
                        .ok()
                        .and_then(|p| p.IsShuffleActive().ok())
                        .and_then(|r| r.Value().ok())
                        .unwrap_or(false);
                    sess.TryChangeShuffleActiveAsync(!cur)
                        .and_then(|op| op.join())
                        .unwrap_or(false)
                }
                "repeat_cycle" => {
                    let cur = sess
                        .GetPlaybackInfo()
                        .ok()
                        .and_then(|p| p.AutoRepeatMode().ok())
                        .and_then(|r| r.Value().ok())
                        .unwrap_or(MediaPlaybackAutoRepeatMode::None);
                    let next_mode = match cur {
                        MediaPlaybackAutoRepeatMode::None => MediaPlaybackAutoRepeatMode::List,
                        MediaPlaybackAutoRepeatMode::List => MediaPlaybackAutoRepeatMode::Track,
                        _ => MediaPlaybackAutoRepeatMode::None,
                    };
                    sess.TryChangeAutoRepeatModeAsync(next_mode)
                        .and_then(|op| op.join())
                        .unwrap_or(false)
                }
                _ => false,
            };
            if ok || target.is_some() {
                return Ok(ok);
            }
        }
    }
    if target.is_some() {
        return Err("smtc_manager_unavailable");
    }
    let fallback_ok = match action {
        "playpause" => send_virtual_media_key(VK_MEDIA_PLAY_PAUSE),
        "next" => send_virtual_media_key(VK_MEDIA_NEXT_TRACK),
        "prev" => send_virtual_media_key(VK_MEDIA_PREV_TRACK),
        _ => false,
    };
    Ok(fallback_ok)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn provedor_e_timeline_smtc_identificam_navegadores_prime_video_e_interpolam_progresso() {
        assert_eq!(friendly_media_provider("chrome.exe", ""), "chrome");
        assert_eq!(friendly_media_provider("msedge.exe", "The Boys - Prime Video"), "prime_video");
        assert_eq!(
            friendly_media_provider("AmazonVideo.PrimeVideo_pwbj9vvecjh7j!App", ""),
            "prime_video"
        );
        assert_eq!(friendly_media_provider("Spotify.exe", ""), "spotify");
        assert_eq!(friendly_media_provider("308046B0AF4A39CB", ""), "firefox");

        let base_utc = 134_000_000_000_000_000i64;
        let now_utc = base_utc + 15 * WINRT_TICKS_PER_SEC;
        // 30 s base + 15 s decorridos tocando com duração 120 s = 45 s
        let pos_playing = compute_effective_position_seconds(
            30 * WINRT_TICKS_PER_SEC,
            0,
            Some(120),
            base_utc,
            now_utc,
            true,
        );
        assert_eq!(pos_playing, Some(45));

        // Pausado mantém 30 s e não extrapola tempo.
        let pos_paused = compute_effective_position_seconds(
            30 * WINRT_TICKS_PER_SEC,
            0,
            Some(120),
            base_utc,
            now_utc,
            false,
        );
        assert_eq!(pos_paused, Some(30));

        // Não ultrapassa a duração total da mídia.
        let pos_clamped = compute_effective_position_seconds(
            115 * WINRT_TICKS_PER_SEC,
            0,
            Some(120),
            base_utc,
            now_utc,
            true,
        );
        assert_eq!(pos_clamped, Some(120));
    }
}
