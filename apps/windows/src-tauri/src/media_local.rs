//! Detecção e controle de players locais do Windows que não publicam sessão SMTC.

use std::{
    collections::HashMap,
    ffi::OsString,
    os::windows::ffi::OsStringExt,
    path::Path,
};

use windows::{
    core::Interface,
    Win32::{
        Media::Audio::{
            eRender, AudioSessionStateActive, Endpoints::IAudioMeterInformation,
            IAudioSessionControl2, IAudioSessionManager2, IMMDeviceEnumerator, MMDeviceEnumerator,
            DEVICE_STATE_ACTIVE,
        },
        System::Com::{CoCreateInstance, CLSCTX_ALL},
    },
};
use windows_sys::{
    core::BOOL,
    Win32::{
        Foundation::{CloseHandle, HWND, LPARAM},
        System::Threading::{
            OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION,
        },
        UI::WindowsAndMessaging::{
            EnumChildWindows, EnumWindows, GetClassNameW, GetForegroundWindow, GetWindow,
            GetWindowTextW, GetWindowThreadProcessId, IsWindow, IsWindowVisible, PostMessageW,
            SendMessageTimeoutW, GW_OWNER, SMTO_ABORTIFHUNG, SMTO_BLOCK, WM_APPCOMMAND, WM_COMMAND,
        },
    },
};

const APPCOMMAND_MEDIA_NEXTTRACK: usize = 11;
const APPCOMMAND_MEDIA_PREVIOUSTRACK: usize = 12;
const APPCOMMAND_MEDIA_PLAY_PAUSE: usize = 14;

const MPC_CMD_PLAY_PAUSE: usize = 889;
const MPC_CMD_PREVIOUS: usize = 921;
const MPC_CMD_NEXT: usize = 922;

const MAX_WINDOWS_SCAN: usize = 512;
const MAX_CHILDREN_SCAN: usize = 96;
const DAW_PEAK_THRESHOLD: f32 = 0.0005;

/// Ação de transporte suportada por players locais via mensagens Win32.
#[derive(Clone, Copy)]
pub(crate) enum LocalMediaAction {
    PlayPause,
    Previous,
    Next,
}

/// Estado explícito de reprodução informado pela barra de status do MPC.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum MpcPlaybackState {
    Playing,
    Paused,
    Stopped,
}

/// Família do player local reconhecido para ajustar leitura de título e comandos.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum PlayerKind {
    MpcHc,
    MpcBe,
    MpcGeneric,
    MpcQt,
    Vlc,
    PotPlayer,
    Mpv,
    MpvNet,
    WindowsMediaPlayer,
    KmPlayer,
    GomPlayer,
    SmPlayer,
    Kodi,
    Aimp,
    Foobar2000,
    MusicBee,
    Winamp,
    FlStudio,
    AbletonLive,
    ProTools,
    Reaper,
    Cubase,
    Nuendo,
    StudioOne,
    BitwigStudio,
    Reason,
    Cakewalk,
    Audacity,
    AdobeAudition,
    Rekordbox,
    SeratoDj,
    VirtualDj,
    Traktor,
}

impl PlayerKind {
    /// Nome legível exibido no Top Notch e no widget da barra.
    pub(crate) fn label(self) -> &'static str {
        match self {
            Self::MpcHc => "MPC-HC",
            Self::MpcBe => "MPC-BE",
            Self::MpcGeneric => "MPC",
            Self::MpcQt => "MPC-QT",
            Self::Vlc => "VLC",
            Self::PotPlayer => "PotPlayer",
            Self::Mpv => "mpv",
            Self::MpvNet => "mpv.net",
            Self::WindowsMediaPlayer => "Windows Media Player",
            Self::KmPlayer => "KMPlayer",
            Self::GomPlayer => "GOM Player",
            Self::SmPlayer => "SMPlayer",
            Self::Kodi => "Kodi",
            Self::Aimp => "AIMP",
            Self::Foobar2000 => "foobar2000",
            Self::MusicBee => "MusicBee",
            Self::Winamp => "Winamp",
            Self::FlStudio => "FL Studio",
            Self::AbletonLive => "Ableton Live",
            Self::ProTools => "Pro Tools",
            Self::Reaper => "REAPER",
            Self::Cubase => "Cubase",
            Self::Nuendo => "Nuendo",
            Self::StudioOne => "Studio One",
            Self::BitwigStudio => "Bitwig Studio",
            Self::Reason => "Reason",
            Self::Cakewalk => "Cakewalk",
            Self::Audacity => "Audacity",
            Self::AdobeAudition => "Adobe Audition",
            Self::Rekordbox => "rekordbox",
            Self::SeratoDj => "Serato DJ",
            Self::VirtualDj => "VirtualDJ",
            Self::Traktor => "TRAKTOR",
        }
    }

    /// Indica se o player usa a janela clássica do Media Player Classic.
    fn is_mpc_classic(self) -> bool {
        matches!(self, Self::MpcHc | Self::MpcBe | Self::MpcGeneric)
    }

    /// Indica se a ferramenta é uma DAW ou software de produção/DJ cuja sessão WASAPI fica ativa mesmo parada.
    pub(crate) fn is_daw(self) -> bool {
        matches!(
            self,
            Self::FlStudio
                | Self::AbletonLive
                | Self::ProTools
                | Self::Reaper
                | Self::Cubase
                | Self::Nuendo
                | Self::StudioOne
                | Self::BitwigStudio
                | Self::Reason
                | Self::Cakewalk
                | Self::Audacity
                | Self::AdobeAudition
                | Self::Rekordbox
                | Self::SeratoDj
                | Self::VirtualDj
                | Self::Traktor
        )
    }

    /// Indica se o programa responde com segurança a comandos `WM_APPCOMMAND` sem roubar foco.
    pub(crate) fn supports_transport(self) -> bool {
        !self.is_daw()
    }
}

/// Referência efêmera da janela alvo usada para encaminhar controles de transporte.
#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) struct LocalMediaTarget {
    pub hwnd: isize,
    pub pid: u32,
    pub kind: PlayerKind,
}

/// Snapshot da mídia local encontrada em execução ou pausada na área de trabalho.
pub(crate) struct LocalMediaSession {
    pub target: LocalMediaTarget,
    pub provider: &'static str,
    pub exe_path: Option<String>,
    pub title: String,
    pub playing: bool,
    pub is_daw: bool,
    pub is_foreground: bool,
    pub supports_transport: bool,
    pub position_seconds: Option<u32>,
    pub duration_seconds: Option<u32>,
}

/// Estado agregado das sessões WASAPI pertencentes a um mesmo processo.
#[derive(Default, Clone, Copy)]
struct AudioActivity {
    has_session: bool,
    is_active: bool,
    /// Maior pico instantâneo (`0.0..=1.0`) observado nas sessões WASAPI do processo.
    peak: f32,
}

/// Dados coletados em cada janela de nível superior candidata durante `EnumWindows`.
struct CandidateWindow {
    hwnd: HWND,
    pid: u32,
    kind: PlayerKind,
    exe_path: Option<String>,
    visible: bool,
    is_foreground: bool,
    is_mpc_class: bool,
    is_primary_class: bool,
    raw_title: String,
}

/// Metadados extraídos dos controles filhos da barra de status do MPC.
#[derive(Default)]
struct MpcChildInfo {
    scanned: usize,
    state: Option<MpcPlaybackState>,
    position_seconds: Option<u32>,
    duration_seconds: Option<u32>,
}

/// Contexto mutável passado ao callback de `EnumWindows`.
struct EnumWindowsContext {
    scanned: usize,
    foreground: HWND,
    exe_cache: HashMap<u32, Option<(String, String)>>,
    candidates: Vec<CandidateWindow>,
}

/// Procura o player local em reprodução (ou o mais recente com mídia carregada em pausa).
///
/// # Retorno
/// Sessão local pronta para exibição e controle, ou `None` quando nenhum player compatível possui mídia aberta.
pub(crate) fn find_active_player() -> Option<LocalMediaSession> {
    let audio_map = query_audio_activity();
    let candidates = enumerate_player_windows();
    if candidates.is_empty() {
        return None;
    }

    let mut best_foreground: Option<LocalMediaSession> = None;
    let mut best_paused: Option<LocalMediaSession> = None;
    // Percorre as janelas na ordem Z do Windows; prioriza quem está reproduzindo, depois janela em foco, depois pausada.
    for candidate in candidates {
        let Some(session) = evaluate_candidate(&candidate, &audio_map) else {
            continue;
        };
        if session.playing {
            return Some(session);
        }
        if session.is_foreground && best_foreground.is_none() {
            best_foreground = Some(session);
        } else if best_paused.is_none() {
            best_paused = Some(session);
        }
    }
    best_foreground.or(best_paused)
}

/// Envia uma ação fechada de transporte à janela validada de um player local.
///
/// # Parâmetros
/// - `target`: referência `HWND` e `PID` do player selecionado no último snapshot.
/// - `action`: operação de mídia permitida pelo contrato (`PlayPause`, `Previous` ou `Next`).
///
/// # Retorno
/// `Ok(())` se a janela aceitou a mensagem ou `Err` curto quando o player fechou ou deixou de responder.
pub(crate) fn send_control(
    target: &LocalMediaTarget,
    action: LocalMediaAction,
) -> Result<(), &'static str> {
    let hwnd = target.hwnd as HWND;
    if hwnd.is_null() || unsafe { IsWindow(hwnd) } == 0 {
        return Err("media_session_unavailable");
    }
    let mut current_pid = 0u32;
    unsafe { GetWindowThreadProcessId(hwnd, &mut current_pid) };
    if current_pid == 0 || current_pid != target.pid {
        return Err("media_session_unavailable");
    }
    let class_name = read_window_class(hwnd);
    let exe_stem = query_process_image(current_pid).map(|(_, stem)| stem);
    let Some(kind) = identify_player(exe_stem.as_deref(), &class_name) else {
        return Err("media_session_unavailable");
    };
    if !kind.supports_transport() {
        return Err("media_control_unsupported");
    }

    let app_command = match action {
        LocalMediaAction::PlayPause => APPCOMMAND_MEDIA_PLAY_PAUSE,
        LocalMediaAction::Previous => APPCOMMAND_MEDIA_PREVIOUSTRACK,
        LocalMediaAction::Next => APPCOMMAND_MEDIA_NEXTTRACK,
    };
    let mut result = 0usize;
    let delivered = unsafe {
        SendMessageTimeoutW(
            hwnd,
            WM_APPCOMMAND,
            hwnd as usize,
            ((app_command) << 16) as isize,
            SMTO_ABORTIFHUNG | SMTO_BLOCK,
            250,
            &mut result,
        )
    };
    if delivered != 0 && result != 0 {
        return Ok(());
    }

    if target.kind.is_mpc_classic() || class_name == "MediaPlayerClassicW" {
        let mpc_command = match action {
            LocalMediaAction::PlayPause => MPC_CMD_PLAY_PAUSE,
            LocalMediaAction::Previous => MPC_CMD_PREVIOUS,
            LocalMediaAction::Next => MPC_CMD_NEXT,
        };
        if unsafe { PostMessageW(hwnd, WM_COMMAND, mpc_command, 0) } != 0 {
            return Ok(());
        }
    }

    if delivered != 0 {
        // Alguns players processam `WM_APPCOMMAND` retornando 0 pela `DefWindowProc`.
        return Ok(());
    }
    Err("media_control_failed")
}

/// Avalia uma janela candidata combinando título, atividade WASAPI e status interno do MPC.
///
/// # Parâmetros
/// - `candidate`: janela de nível superior pertencente a um player conhecido.
/// - `audio_map`: mapa de sessões WASAPI por PID no ciclo atual.
///
/// # Retorno
/// `Some(LocalMediaSession)` se houver mídia ativa ou pausada identificável; caso contrário `None`.
fn evaluate_candidate(
    candidate: &CandidateWindow,
    audio_map: &HashMap<u32, AudioActivity>,
) -> Option<LocalMediaSession> {
    let audio = audio_map.get(&candidate.pid).copied().unwrap_or_default();
    let child_info = if candidate.is_mpc_class || candidate.kind.is_mpc_classic() {
        read_mpc_child_info(candidate.hwnd)
    } else {
        MpcChildInfo::default()
    };

    let cleaned_title = extract_media_title(candidate.kind, &candidate.raw_title);
    let playing = if candidate.kind.is_daw() {
        // DAWs mantêm a sessão WASAPI aberta em espera; usa pico de áudio para saber se há som real.
        audio.is_active && audio.peak > DAW_PEAK_THRESHOLD
    } else {
        match child_info.state {
            Some(MpcPlaybackState::Playing) => true,
            Some(MpcPlaybackState::Paused | MpcPlaybackState::Stopped) => false,
            None => audio.is_active,
        }
    };

    let has_timeline = child_info.duration_seconds.is_some_and(|duration| duration > 0);
    let stopped_explicitly = child_info.state == Some(MpcPlaybackState::Stopped);
    let has_media = if candidate.kind.is_daw() {
        cleaned_title.is_some() || playing || candidate.is_foreground || audio.has_session
    } else {
        cleaned_title.is_some()
            || playing
            || (!stopped_explicitly && (has_timeline || audio.has_session))
    };
    if !has_media {
        return None;
    }

    let title = cleaned_title.unwrap_or_else(|| {
        if candidate.kind.is_daw() {
            if playing {
                String::from("Reproduzindo áudio")
            } else {
                String::from("Sessão de áudio")
            }
        } else if playing {
            String::from("Mídia em reprodução")
        } else {
            candidate.kind.label().to_owned()
        }
    });

    Some(LocalMediaSession {
        target: LocalMediaTarget {
            hwnd: candidate.hwnd as isize,
            pid: candidate.pid,
            kind: candidate.kind,
        },
        provider: candidate.kind.label(),
        exe_path: candidate.exe_path.clone(),
        title,
        playing,
        is_daw: candidate.kind.is_daw(),
        is_foreground: candidate.is_foreground,
        supports_transport: candidate.kind.supports_transport(),
        position_seconds: child_info.position_seconds,
        duration_seconds: child_info.duration_seconds,
    })
}

/// Consulta todas as saídas de áudio ativas via WASAPI e agrupa o estado das sessões por PID.
///
/// # Retorno
/// Mapa `pid -> AudioActivity` indicando se o processo possui sessão aberta e se alguma está ativa.
fn query_audio_activity() -> HashMap<u32, AudioActivity> {
    let mut activity = HashMap::new();
    let enumerator: IMMDeviceEnumerator =
        match unsafe { CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL) } {
            Ok(enumerator) => enumerator,
            Err(_) => return activity,
        };
    let Ok(devices) = (unsafe { enumerator.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE) })
    else {
        return activity;
    };
    let device_count = unsafe { devices.GetCount() }.unwrap_or(0).min(16);
    // Percorre os dispositivos de saída ativos; termina ao examinar todos os dispositivos limitados.
    for device_index in 0..device_count {
        let Ok(device) = (unsafe { devices.Item(device_index) }) else {
            continue;
        };
        let Ok(manager) = (unsafe { device.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None) })
        else {
            continue;
        };
        let Ok(sessions) = (unsafe { manager.GetSessionEnumerator() }) else {
            continue;
        };
        let session_count = unsafe { sessions.GetCount() }.unwrap_or(0).clamp(0, 128);
        // Percorre as sessões de áudio do dispositivo atual e consolida o estado ativo por processo.
        for session_index in 0..session_count {
            let Ok(control) = (unsafe { sessions.GetSession(session_index) }) else {
                continue;
            };
            let Ok(control2) = control.cast::<IAudioSessionControl2>() else {
                continue;
            };
            let Ok(pid) = (unsafe { control2.GetProcessId() }) else {
                continue;
            };
            if pid == 0 {
                continue;
            }
            let is_active =
                unsafe { control.GetState() }.ok() == Some(AudioSessionStateActive);
            let peak = if is_active {
                control
                    .cast::<IAudioMeterInformation>()
                    .ok()
                    .and_then(|meter| unsafe { meter.GetPeakValue() }.ok())
                    .unwrap_or(0.0)
            } else {
                0.0
            };
            let entry = activity.entry(pid).or_insert_with(AudioActivity::default);
            entry.has_session = true;
            entry.is_active |= is_active;
            entry.peak = entry.peak.max(peak);
        }
    }
    activity
}

/// Enumera janelas principais de players locais em ordem Z, priorizando janelas visíveis e classes dedicadas.
///
/// # Retorno
/// Lista ordenada de janelas candidatas pronta para avaliação.
fn enumerate_player_windows() -> Vec<CandidateWindow> {
    let mut context = EnumWindowsContext {
        scanned: 0,
        foreground: unsafe { GetForegroundWindow() },
        exe_cache: HashMap::new(),
        candidates: Vec::new(),
    };
    let pointer = (&mut context as *mut EnumWindowsContext) as LPARAM;
    unsafe {
        let _ = EnumWindows(Some(enum_window_callback), pointer);
    }
    // Prioriza janelas visíveis e janelas com classe principal do programa antes de janelas auxiliares.
    context.candidates.sort_by_key(|item| {
        (
            !item.visible,
            !item.is_primary_class,
            item.raw_title.is_empty(),
        )
    });
    context.candidates
}

/// Callback de `EnumWindows` que filtra janelas principais pertencentes a players de mídia conhecidos.
///
/// # Parâmetros
/// - `hwnd`: janela de nível superior visitada pelo Windows.
/// - `lparam`: ponteiro para `EnumWindowsContext` válido durante toda a chamada síncrona de `EnumWindows`.
///
/// # Retorno
/// `1` para continuar a enumeração ou `0` quando o limite de segurança de janelas é atingido.
unsafe extern "system" fn enum_window_callback(hwnd: HWND, lparam: LPARAM) -> BOOL {
    if lparam == 0 {
        return 0;
    }
    let context = &mut *(lparam as *mut EnumWindowsContext);
    context.scanned += 1;
    if context.scanned > MAX_WINDOWS_SCAN {
        return 0;
    }
    if !GetWindow(hwnd, GW_OWNER).is_null() {
        return 1;
    }

    let mut pid = 0u32;
    GetWindowThreadProcessId(hwnd, &mut pid);
    if pid == 0 {
        return 1;
    }

    let class_name = read_window_class(hwnd);
    let raw_title = read_window_text(hwnd, 256);
    let visible = IsWindowVisible(hwnd) != 0;
    let is_primary_class = matches!(
        class_name.as_str(),
        "MediaPlayerClassicW" | "WMPlayerApp" | "TFruityLoopsMainForm" | "REAPERwnd"
    );
    if !visible && !is_primary_class {
        return 1;
    }
    if raw_title.is_empty() && !is_primary_class {
        return 1;
    }

    let exe_info = context
        .exe_cache
        .entry(pid)
        .or_insert_with(|| query_process_image(pid))
        .clone();
    let exe_stem = exe_info.as_ref().map(|(_, stem)| stem.as_str());
    if let Some(kind) = identify_player(exe_stem, &class_name) {
        context.candidates.push(CandidateWindow {
            hwnd,
            pid,
            kind,
            exe_path: exe_info.map(|(path, _)| path),
            visible,
            is_foreground: hwnd == context.foreground,
            is_mpc_class: class_name == "MediaPlayerClassicW",
            is_primary_class,
            raw_title,
        });
    }
    1
}

/// Lê os controles filhos da janela do MPC para extrair estado (tocando/pausado) e linha do tempo.
///
/// # Parâmetros
/// - `hwnd`: janela principal `MediaPlayerClassicW` já validada.
///
/// # Retorno
/// Estrutura com estado e tempos encontrados nos rótulos filhos, quando disponíveis.
fn read_mpc_child_info(hwnd: HWND) -> MpcChildInfo {
    let mut info = MpcChildInfo::default();
    let pointer = (&mut info as *mut MpcChildInfo) as LPARAM;
    unsafe {
        let _ = EnumChildWindows(hwnd, Some(enum_mpc_child_callback), pointer);
    }
    info
}

/// Callback de `EnumChildWindows` que examina textos da barra de status do MPC sem alterar o controle.
///
/// # Parâmetros
/// - `hwnd`: controle filho da janela do MPC.
/// - `lparam`: ponteiro para `MpcChildInfo` válido durante a chamada síncrona de `EnumChildWindows`.
///
/// # Retorno
/// `1` para continuar até encontrar estado e tempo ou atingir `MAX_CHILDREN_SCAN`.
unsafe extern "system" fn enum_mpc_child_callback(hwnd: HWND, lparam: LPARAM) -> BOOL {
    if lparam == 0 {
        return 0;
    }
    let info = &mut *(lparam as *mut MpcChildInfo);
    info.scanned += 1;
    if info.scanned > MAX_CHILDREN_SCAN {
        return 0;
    }
    let text = read_window_text(hwnd, 128);
    if text.is_empty() {
        return 1;
    }
    if info.state.is_none() {
        info.state = parse_mpc_status(&text);
    }
    if info.duration_seconds.is_none() {
        if let Some((position, duration)) = parse_time_pair(&text) {
            info.position_seconds = Some(position);
            info.duration_seconds = Some(duration);
        }
    }
    if info.state.is_some() && info.duration_seconds.is_some() {
        return 0;
    }
    1
}

/// Obtém o caminho do executável e o nome base (em minúsculas) a partir do PID com acesso limitado.
///
/// # Parâmetros
/// - `pid`: identificador do processo proprietário da janela consultada.
///
/// # Retorno
/// Tupla `(caminho_completo, stem_minúsculo)` ou `None` quando o sistema recusa a consulta do processo.
/// Consulta apenas o stem em minúsculas do executável de um processo pelo PID.
///
/// # Parâmetros
/// - `pid`: identificador numérico do processo no Windows.
///
/// # Retorno
/// Retorna o nome-base do executável em minúsculas quando o processo está acessível.
pub(crate) fn process_stem(pid: u32) -> Option<String> {
    query_process_image(pid).map(|(_, stem)| stem)
}

fn query_process_image(pid: u32) -> Option<(String, String)> {
    let handle = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid) };
    if handle.is_null() {
        return None;
    }
    let mut buffer = [0u16; 512];
    let mut size = buffer.len() as u32;
    let ok = unsafe { QueryFullProcessImageNameW(handle, 0, buffer.as_mut_ptr(), &mut size) } != 0;
    unsafe { CloseHandle(handle) };
    if !ok || size == 0 {
        return None;
    }
    let full = OsString::from_wide(&buffer[..size as usize]);
    let full_string = full.to_string_lossy().into_owned();
    let stem = Path::new(&full)
        .file_stem()
        .and_then(|stem| stem.to_str())
        .map(|stem| stem.to_ascii_lowercase())?;
    Some((full_string, stem))
}

/// Lê o texto UTF-16 de uma janela ou controle filho e limita o tamanho retornado.
///
/// # Parâmetros
/// - `hwnd`: janela ou controle a consultar.
/// - `capacity`: tamanho máximo do buffer UTF-16 alocado para a leitura.
fn read_window_text(hwnd: HWND, capacity: usize) -> String {
    let mut buffer = vec![0u16; capacity.clamp(16, 512)];
    let length = unsafe { GetWindowTextW(hwnd, buffer.as_mut_ptr(), buffer.len() as i32) };
    if length <= 0 {
        return String::new();
    }
    String::from_utf16_lossy(&buffer[..length as usize])
        .trim()
        .to_owned()
}

/// Lê o nome da classe Win32 de uma janela para identificar `MediaPlayerClassicW` e similares.
///
/// # Parâmetros
/// - `hwnd`: janela consultada.
fn read_window_class(hwnd: HWND) -> String {
    let mut buffer = [0u16; 128];
    let length = unsafe { GetClassNameW(hwnd, buffer.as_mut_ptr(), buffer.len() as i32) };
    if length <= 0 {
        return String::new();
    }
    String::from_utf16_lossy(&buffer[..length as usize])
}

/// Mapeia o nome do executável e a classe da janela para um player local reconhecido.
///
/// # Parâmetros
/// - `exe_stem`: nome base do executável em minúsculas, sem `.exe`.
/// - `class_name`: nome exato da classe Win32 da janela.
///
/// # Retorno
/// `Some(PlayerKind)` quando corresponde a um reprodutor local suportado.
pub(crate) fn identify_player(exe_stem: Option<&str>, class_name: &str) -> Option<PlayerKind> {
    if let Some(stem) = exe_stem {
        let stem = stem.to_ascii_lowercase();
        let kind = match stem.as_str() {
            "mpc-hc64" | "mpc-hc" | "mplayerc64" | "mplayerc" => Some(PlayerKind::MpcHc),
            "mpc-be64" | "mpc-be" => Some(PlayerKind::MpcBe),
            "mpc-qt" => Some(PlayerKind::MpcQt),
            "vlc" => Some(PlayerKind::Vlc),
            "potplayermini64" | "potplayermini" | "potplayer64" | "potplayer" => {
                Some(PlayerKind::PotPlayer)
            }
            "mpv" => Some(PlayerKind::Mpv),
            "mpvnet" => Some(PlayerKind::MpvNet),
            "wmplayer" => Some(PlayerKind::WindowsMediaPlayer),
            "kmplayer" | "kmplayer64" => Some(PlayerKind::KmPlayer),
            "gom" | "gom64" => Some(PlayerKind::GomPlayer),
            "smplayer" => Some(PlayerKind::SmPlayer),
            "kodi" => Some(PlayerKind::Kodi),
            "aimp" => Some(PlayerKind::Aimp),
            "foobar2000" => Some(PlayerKind::Foobar2000),
            "musicbee" => Some(PlayerKind::MusicBee),
            "winamp" => Some(PlayerKind::Winamp),
            "fl64" | "fl" | "fl64 (scaled)" | "fl (scaled)" => Some(PlayerKind::FlStudio),
            "protools" | "pro tools" => Some(PlayerKind::ProTools),
            "reaper" => Some(PlayerKind::Reaper),
            "studio one" => Some(PlayerKind::StudioOne),
            "bitwig studio" => Some(PlayerKind::BitwigStudio),
            "reason" => Some(PlayerKind::Reason),
            "cakewalk" | "sonar" => Some(PlayerKind::Cakewalk),
            "audacity" => Some(PlayerKind::Audacity),
            "adobe audition" => Some(PlayerKind::AdobeAudition),
            "rekordbox" => Some(PlayerKind::Rekordbox),
            _ if stem.starts_with("ableton live") => Some(PlayerKind::AbletonLive),
            _ if stem.starts_with("cubase") => Some(PlayerKind::Cubase),
            _ if stem.starts_with("nuendo") => Some(PlayerKind::Nuendo),
            _ if stem.starts_with("serato dj") => Some(PlayerKind::SeratoDj),
            _ if stem.starts_with("virtualdj") => Some(PlayerKind::VirtualDj),
            _ if stem.starts_with("traktor") => Some(PlayerKind::Traktor),
            _ => None,
        };
        if kind.is_some() {
            return kind;
        }
    }
    match class_name {
        "MediaPlayerClassicW" => Some(PlayerKind::MpcGeneric),
        "WMPlayerApp" => Some(PlayerKind::WindowsMediaPlayer),
        "TFruityLoopsMainForm" => Some(PlayerKind::FlStudio),
        "REAPERwnd" => Some(PlayerKind::Reaper),
        _ => None,
    }
}

/// Extrai e limpa o título da mídia a partir do título bruto da janela do player.
///
/// # Parâmetros
/// - `kind`: família do player para aplicar remoção específica de prefixos e sufixos.
/// - `raw_title`: título completo da janela do player.
///
/// # Retorno
/// Título sanitizado e limitado a 96 caracteres ou `None` quando a janela está ociosa sem arquivo aberto.
pub(crate) fn extract_media_title(kind: PlayerKind, raw_title: &str) -> Option<String> {
    let mut text = raw_title
        .chars()
        .filter(|ch| !ch.is_control())
        .collect::<String>()
        .trim()
        .to_owned();
    if text.is_empty() || is_idle_title(kind, &text) {
        return None;
    }

    text = strip_player_affixes(kind, &text);
    let trimmed = text.trim();
    if trimmed.is_empty() || is_idle_title(kind, trimmed) {
        return None;
    }

    let file_or_title = if looks_like_windows_path(trimmed) {
        trimmed
            .rsplit(['\\', '/'])
            .next()
            .unwrap_or(trimmed)
            .trim()
    } else {
        trimmed
    };
    let clean = strip_media_extension(file_or_title).trim();
    if clean.is_empty() || is_idle_title(kind, clean) {
        return None;
    }
    Some(clean.chars().take(96).collect())
}

/// Remove prefixos e sufixos padrão da barra de título de cada player sem cortar o nome do arquivo.
///
/// # Parâmetros
/// - `kind`: família do player.
/// - `title`: título sanitizado sem caracteres de controle.
fn strip_player_affixes(kind: PlayerKind, title: &str) -> String {
    let suffixes: &[&str] = match kind {
        PlayerKind::MpcHc => &[
            " - Media Player Classic Home Cinema",
            " - Media Player Classic",
            " - MPC-HC",
        ],
        PlayerKind::MpcBe => &[" - MPC-BE x64", " - MPC-BE x86", " - MPC-BE"],
        PlayerKind::MpcGeneric => &[
            " - Media Player Classic Home Cinema",
            " - Media Player Classic",
            " - MPC-HC",
            " - MPC-BE x64",
            " - MPC-BE",
        ],
        PlayerKind::MpcQt => &[" - mpc-qt", " - MPC-QT"],
        PlayerKind::Vlc => &[
            " - VLC media player",
            " - Reprodutor de Mídias VLC",
            " - VLC",
        ],
        PlayerKind::PotPlayer => &[" - Daum PotPlayer", " - PotPlayer"],
        PlayerKind::Mpv => &[" - mpv"],
        PlayerKind::MpvNet => &[" - mpv.net", " - mpv"],
        PlayerKind::WindowsMediaPlayer => &[
            " - Windows Media Player",
            " - Reprodutor de Mídia do Windows",
        ],
        PlayerKind::KmPlayer => &[" - The KMPlayer", " - KMPlayer"],
        PlayerKind::GomPlayer => &[" - GOM Player"],
        PlayerKind::SmPlayer => &[" - SMPlayer"],
        PlayerKind::Kodi => &[" - Kodi"],
        PlayerKind::Aimp => &[" - AIMP"],
        PlayerKind::Foobar2000 => &[" [foobar2000]", " - foobar2000"],
        PlayerKind::MusicBee => &[" - MusicBee"],
        PlayerKind::Winamp => &[" - Winamp"],
        PlayerKind::FlStudio => &[" - FL Studio"],
        PlayerKind::AbletonLive => &[" - Ableton Live"],
        PlayerKind::ProTools => &[" - Pro Tools"],
        PlayerKind::Reaper => &[" - REAPER"],
        PlayerKind::Cubase => &[" - Cubase"],
        PlayerKind::Nuendo => &[" - Nuendo"],
        PlayerKind::StudioOne => &[" - Studio One"],
        PlayerKind::BitwigStudio => &[" - Bitwig Studio"],
        PlayerKind::Reason => &[" - Reason"],
        PlayerKind::Cakewalk => &[" - Cakewalk", " - SONAR"],
        PlayerKind::Audacity => &[" - Audacity"],
        PlayerKind::AdobeAudition => &[" - Adobe Audition"],
        PlayerKind::Rekordbox => &[" - rekordbox"],
        PlayerKind::SeratoDj => &[" - Serato DJ"],
        PlayerKind::VirtualDj => &[" - VirtualDJ"],
        PlayerKind::Traktor => &[" - TRAKTOR"],
    };

    let lower = title.to_ascii_lowercase();
    // Verifica os sufixos conhecidos do player em busca de correspondência exata no fim do título.
    for suffix in suffixes {
        let suffix_lower = suffix.to_ascii_lowercase();
        if lower.ends_with(&suffix_lower) && title.len() > suffix.len() {
            return title[..title.len() - suffix.len()].trim().to_owned();
        }
        if kind.is_daw() {
            if let Some(pos) = lower.rfind(&suffix_lower) {
                if pos > 0 {
                    return title[..pos].trim().to_owned();
                }
            }
        }
    }

    if kind == PlayerKind::ProTools {
        if let Some((prefix, rest)) = title.split_once(": ") {
            let prefix_lower = prefix.trim().to_ascii_lowercase();
            if prefix_lower == "edit" || prefix_lower == "mix" {
                return rest.trim().to_owned();
            }
        }
        if let Some((prefix, rest)) = title.split_once(" - ") {
            if prefix.trim().to_ascii_lowercase().starts_with("pro tools") {
                return rest.trim().to_owned();
            }
        }
    }

    if matches!(kind, PlayerKind::MpcBe | PlayerKind::MpcGeneric) {
        if let Some((prefix, rest)) = title.split_once(" - ") {
            let prefix_lower = prefix.trim().to_ascii_lowercase();
            if prefix_lower.starts_with("mpc-be") || prefix_lower.starts_with("mpc-hc") {
                return rest.trim().to_owned();
            }
        }
    }

    if kind == PlayerKind::MpvNet {
        if let Some((prefix, rest)) = title.split_once(" - ") {
            if prefix.trim().eq_ignore_ascii_case("mpv.net") {
                return rest.trim().to_owned();
            }
        }
    }

    title.to_owned()
}

/// Verifica se o título representa apenas a janela vazia do player sem arquivo carregado.
///
/// # Parâmetros
/// - `kind`: família do player consultado.
/// - `title`: texto candidato após aparar espaços.
fn is_idle_title(kind: PlayerKind, title: &str) -> bool {
    let lower = title.trim().to_ascii_lowercase();
    if matches!(
        lower.as_str(),
        "media player classic home cinema"
            | "media player classic"
            | "mpc-hc"
            | "mpc-be"
            | "mpc-be x64"
            | "mpc-be x86"
            | "mpc-qt"
            | "vlc media player"
            | "reprodutor de mídias vlc"
            | "vlc"
            | "potplayer"
            | "daum potplayer"
            | "mpv"
            | "mpv.net"
            | "no file"
            | "sem arquivo"
            | "windows media player"
            | "reprodutor de mídia do windows"
            | "kmplayer"
            | "the kmplayer"
            | "gom player"
            | "smplayer"
            | "kodi"
            | "aimp"
            | "foobar2000"
            | "musicbee"
            | "winamp"
            | "fl studio"
            | "ableton live"
            | "pro tools"
            | "reaper"
            | "cubase"
            | "nuendo"
            | "studio one"
            | "bitwig studio"
            | "reason"
            | "cakewalk"
            | "audacity"
            | "adobe audition"
            | "rekordbox"
            | "serato dj"
            | "virtualdj"
            | "traktor"
            | "untitled"
            | "sem título"
    ) {
        return true;
    }

    if kind.is_daw() {
        let prefix = kind.label().to_ascii_lowercase();
        if (lower == prefix || lower.starts_with(&format!("{prefix} "))) && !lower.contains(" - ")
        {
            return true;
        }
    }

    if matches!(kind, PlayerKind::MpcBe | PlayerKind::MpcHc | PlayerKind::MpcGeneric)
        && (lower.starts_with("mpc-be ") || lower.starts_with("mpc-hc "))
        && !lower.contains(" - ")
    {
        return true;
    }

    false
}

/// Identifica caminhos locais ou UNC para exibir apenas o nome do arquivo em reprodução.
///
/// # Parâmetros
/// - `text`: título já sem sufixo do player.
fn looks_like_windows_path(text: &str) -> bool {
    let bytes = text.as_bytes();
    let drive_path = bytes.len() >= 3
        && bytes[0].is_ascii_alphabetic()
        && bytes[1] == b':'
        && (bytes[2] == b'\\' || bytes[2] == b'/');
    let unc_path = text.starts_with("\\\\");
    drive_path || unc_path
}

/// Remove a extensão final apenas quando ela corresponde a um contêiner comum de áudio ou vídeo.
///
/// # Parâmetros
/// - `name`: nome do arquivo ou título da mídia.
fn strip_media_extension(name: &str) -> &str {
    const EXTENSIONS: &[&str] = &[
        ".mkv", ".mp4", ".avi", ".mov", ".wmv", ".webm", ".flv", ".m4v", ".ts", ".m2ts", ".mpg",
        ".mpeg", ".vob", ".ogv", ".3gp", ".mp3", ".flac", ".wav", ".ogg", ".m4a", ".opus", ".aac",
        ".wma", ".alac", ".ape", ".flp", ".als", ".ptx", ".rpp", ".cpr", ".npr", ".song",
        ".bwproject", ".reason", ".cwp", ".aup3", ".sesx",
    ];
    let lower = name.to_ascii_lowercase();
    // Compara as extensões conhecidas do fim do nome; termina na primeira correspondência válida.
    for ext in EXTENSIONS {
        if lower.ends_with(ext) && name.len() > ext.len() {
            return &name[..name.len() - ext.len()];
        }
    }
    name
}

/// Interpreta o texto de estado exibido pela barra inferior do MPC em português ou inglês.
///
/// # Parâmetros
/// - `text`: texto lido de um controle filho da janela do MPC.
fn parse_mpc_status(text: &str) -> Option<MpcPlaybackState> {
    let lower = text.trim().to_ascii_lowercase();
    match lower.as_str() {
        "playing" | "reproduzindo" | "em reprodução" | "tocando" => Some(MpcPlaybackState::Playing),
        "paused" | "pausado" | "em pausa" => Some(MpcPlaybackState::Paused),
        "stopped" | "parado" | "closed" | "fechado" => Some(MpcPlaybackState::Stopped),
        _ => None,
    }
}

/// Extrai posição e duração de textos no formato `MM:SS / MM:SS` ou `HH:MM:SS / HH:MM:SS`.
///
/// # Parâmetros
/// - `text`: texto lido do controle de tempo da barra de status do MPC.
///
/// # Retorno
/// `(posição, duração)` em segundos quando ambos são válidos e a duração é maior que zero.
fn parse_time_pair(text: &str) -> Option<(u32, u32)> {
    let (left, right) = text.split_once('/')?;
    let position_token = left.split_whitespace().last()?;
    let duration_token = right.split_whitespace().next()?;
    let position = parse_clock_seconds(position_token)?;
    let duration = parse_clock_seconds(duration_token)?;
    if duration == 0 || duration > 86_400 {
        return None;
    }
    Some((position.min(duration), duration))
}

/// Converte um carimbo `MM:SS` ou `HH:MM:SS` em segundos inteiros.
///
/// # Parâmetros
/// - `token`: trecho sem espaços contendo dois ou três componentes numéricos separados por `:`.
fn parse_clock_seconds(token: &str) -> Option<u32> {
    let clean = token.trim_matches(|ch: char| !ch.is_ascii_digit() && ch != ':');
    let parts: Vec<&str> = clean.split(':').collect();
    match parts.as_slice() {
        [minutes, seconds] => {
            let mins = minutes.parse::<u32>().ok()?;
            let secs = seconds.parse::<u32>().ok()?;
            (secs < 60).then(|| mins.saturating_mul(60).saturating_add(secs))
        }
        [hours, minutes, seconds] => {
            let hrs = hours.parse::<u32>().ok()?;
            let mins = minutes.parse::<u32>().ok()?;
            let secs = seconds.parse::<u32>().ok()?;
            (mins < 60 && secs < 60).then(|| {
                hrs.saturating_mul(3600)
                    .saturating_add(mins.saturating_mul(60))
                    .saturating_add(secs)
            })
        }
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn identifies_mpc_and_common_local_players() {
        assert_eq!(identify_player(Some("mpc-hc64"), "MediaPlayerClassicW"), Some(PlayerKind::MpcHc));
        assert_eq!(identify_player(Some("mpc-be64"), "MediaPlayerClassicW"), Some(PlayerKind::MpcBe));
        assert_eq!(identify_player(Some("custom-mpc"), "MediaPlayerClassicW"), Some(PlayerKind::MpcGeneric));
        assert_eq!(identify_player(Some("vlc"), "Qt5QWindowIcon"), Some(PlayerKind::Vlc));
        assert_eq!(identify_player(Some("PotPlayerMini64"), "PotPlayer64"), Some(PlayerKind::PotPlayer));
        assert_eq!(identify_player(Some("mpv"), "mpv"), Some(PlayerKind::Mpv));
        assert_eq!(identify_player(Some("wmplayer"), "WMPlayerApp"), Some(PlayerKind::WindowsMediaPlayer));
        assert_eq!(identify_player(Some("FL64"), "TFruityLoopsMainForm"), Some(PlayerKind::FlStudio));
        assert_eq!(identify_player(Some("Ableton Live 12 Suite"), "Ableton Live Window Class"), Some(PlayerKind::AbletonLive));
        assert_eq!(identify_player(Some("ProTools"), "ProToolsWindow"), Some(PlayerKind::ProTools));
        assert_eq!(identify_player(Some("reaper"), "REAPERwnd"), Some(PlayerKind::Reaper));
        assert_eq!(identify_player(Some("chrome"), "Chrome_WidgetWin_1"), None);
    }

    #[test]
    fn extracts_clean_titles_and_ignores_idle_windows() {
        assert_eq!(
            extract_media_title(PlayerKind::MpcHc, "Meu.Filme.2026.1080p.mkv - Media Player Classic Home Cinema"),
            Some("Meu.Filme.2026.1080p".to_owned())
        );
        assert_eq!(
            extract_media_title(PlayerKind::MpcBe, "MPC-BE x64 1.8.2 - Episódio 04.mp4"),
            Some("Episódio 04".to_owned())
        );
        assert_eq!(
            extract_media_title(PlayerKind::MpcHc, r"D:\Downloads\Anime\Cap 12.mkv"),
            Some("Cap 12".to_owned())
        );
        assert_eq!(
            extract_media_title(PlayerKind::Vlc, "Show Ao Vivo.mp4 - Reprodutor de Mídias VLC"),
            Some("Show Ao Vivo".to_owned())
        );
        assert_eq!(
            extract_media_title(PlayerKind::FlStudio, "Canto Hook Vocal.flp - FL Studio 2024"),
            Some("Canto Hook Vocal".to_owned())
        );
        assert_eq!(
            extract_media_title(PlayerKind::AbletonLive, "Beat Lo-Fi [2026] - Ableton Live 12 Suite"),
            Some("Beat Lo-Fi [2026]".to_owned())
        );
        assert_eq!(
            extract_media_title(PlayerKind::ProTools, "Mix: Voz Principal.ptx"),
            Some("Voz Principal".to_owned())
        );
        assert_eq!(extract_media_title(PlayerKind::FlStudio, "FL Studio 2024"), None);
        assert_eq!(extract_media_title(PlayerKind::AbletonLive, "Untitled - Ableton Live 12 Suite"), None);
        assert_eq!(extract_media_title(PlayerKind::MpcHc, "Media Player Classic Home Cinema"), None);
        assert_eq!(extract_media_title(PlayerKind::MpcBe, "MPC-BE x64 1.8.2"), None);
        assert_eq!(extract_media_title(PlayerKind::Vlc, "Reprodutor de Mídias VLC"), None);
    }

    #[test]
    fn parses_mpc_status_and_timeline_strings() {
        assert_eq!(parse_mpc_status("Playing"), Some(MpcPlaybackState::Playing));
        assert_eq!(parse_mpc_status("Reproduzindo"), Some(MpcPlaybackState::Playing));
        assert_eq!(parse_mpc_status("Pausado"), Some(MpcPlaybackState::Paused));
        assert_eq!(parse_mpc_status("Parado"), Some(MpcPlaybackState::Stopped));
        assert_eq!(parse_time_pair("00:12:34 / 01:45:20"), Some((754, 6320)));
        assert_eq!(parse_time_pair("03:15 / 10:00"), Some((195, 600)));
        assert_eq!(parse_time_pair("00:00 / 00:00"), None);
    }
}
