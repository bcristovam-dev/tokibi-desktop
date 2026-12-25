//! Executores nativos Windows e provedores Onda 2 estritamente allowlisted para o Control Deck (`desktops`,
//! `window-layouts`, `presentation`, `soundboard`, `app-console`, `lyrics`, `shortcuts` e `task-runner`).
//!
//! Nenhuma função aqui abre shell genérico (`cmd.exe`/`powershell.exe`), nenhuma URL fora de `https://`/`http://`
//! passa ao sistema e toda tarefa de desenvolvimento é selecionada exclusivamente por ID pré-registrado no Core.

#[cfg(windows)]
use std::collections::HashMap;
#[cfg(windows)]
use std::os::windows::process::CommandExt;
#[cfg(windows)]
use std::path::PathBuf;
#[cfg(windows)]
use std::process::Command;
use std::sync::{Arc, Mutex};
#[cfg(windows)]
use std::time::Instant;
use tokibi_contracts::gadgets_hub::{
    GadgetsDeckTaskStatusV1, GadgetsDisplayModeV1, GadgetsLyricLineV1, GadgetsShortcutActionV1,
    GadgetsShortcutV1,
};
use tokibi_core::gadgets_hub::{
    parse_lrc_lyrics, parse_safe_macro_keys, sanitize_plain_lyrics, sanitize_plain_text, start_app_code,
    validate_allowlisted_program_target, validate_safe_shortcut_args_and_cwd,
    validate_safe_shortcut_url,
};

#[cfg(windows)]
use windows::core::PCWSTR;
#[cfg(windows)]
use windows::Win32::Foundation::{HWND, LPARAM, RECT, WPARAM};
#[cfg(windows)]
use windows::Win32::Graphics::Gdi::{
    EnumDisplayDevicesW, EnumDisplaySettingsW, GetMonitorInfoW, MonitorFromWindow, DEVMODEW,
    DISPLAY_DEVICEW, DISPLAY_DEVICE_ACTIVE, DISPLAY_DEVICE_PRIMARY_DEVICE, ENUM_CURRENT_SETTINGS,
    MONITORINFO, MONITOR_DEFAULTTONEAREST,
};
#[cfg(windows)]
use windows::Win32::Media::Audio::{PlaySoundW, SND_MEMORY, SND_NODEFAULT, SND_SYNC};
#[cfg(windows)]
use windows::Win32::System::Shutdown::LockWorkStation;
#[cfg(windows)]
use windows::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
    PROCESS_QUERY_LIMITED_INFORMATION,
};
#[cfg(windows)]
use windows::Win32::UI::Input::KeyboardAndMouse::{
    SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_EXTENDEDKEY, KEYEVENTF_KEYUP,
    KEYEVENTF_UNICODE, VIRTUAL_KEY, VK_BACK,
    VK_CONTROL, VK_DELETE, VK_DOWN, VK_END, VK_ESCAPE, VK_F1, VK_F10, VK_F11, VK_F12, VK_F2,
    VK_F3, VK_F4, VK_F5, VK_F6, VK_F7, VK_F8, VK_F9, VK_HOME, VK_LEFT, VK_LWIN, VK_MENU,
    VK_NEXT, VK_OEM_MINUS, VK_OEM_PLUS, VK_PRIOR, VK_RETURN, VK_RIGHT, VK_SHIFT, VK_SPACE, VK_TAB,
    VK_UP,
};
#[cfg(windows)]
use windows::Win32::UI::Shell::ShellExecuteW;
#[cfg(windows)]
use windows::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GetClassNameW, GetForegroundWindow, GetWindowLongW, GetWindowTextW,
    GetWindowThreadProcessId, IsIconic, IsWindowVisible, PostMessageW,
    SetForegroundWindow, SetWindowPos, ShowWindow,
    GWL_EXSTYLE, SC_MONITORPOWER, SWP_NOACTIVATE, SWP_NOZORDER, SW_MAXIMIZE, SW_MINIMIZE,
    SW_RESTORE, SW_SHOWNORMAL, WM_SYSCOMMAND, WS_EX_TOOLWINDOW,
};

/// Flag Win32 evitando janela de console piscando em subprocessos de tarefas/programas silenciosos.
#[cfg(windows)]
const CREATE_NO_WINDOW_FLAG: u32 = 0x0800_0000;

/// Máximo de bytes lidos da API pública LRCLIB para evitar respostas extensas (`64 KiB`).
#[cfg(windows)]
const MAX_LRCLIB_HTTP_BYTES: usize = 65_536;
/// Versos guardados por faixa. Com menos, músicas longas ficavam sem o final.
#[cfg(windows)]
const MAX_LYRIC_LINES: usize = 160;

/// Estado compartilhado de letras sincronizadas em cache RAM (`lyrics` Onda 2).
#[derive(Debug, Clone)]
pub(crate) struct LyricsCacheState {
    /// Chave atual `"Title|Artist"` associada à consulta.
    pub track_key: String,
    /// Estado fechado (`"idle"`, `"off"`, `"loading"`, `"synced"`, `"plain"`, `"instrumental"`, `"unavailable"`).
    pub status: String,
    /// Versos já higienizados prontos para exibição em Desktop Preview e Mobile.
    pub lines: Vec<GadgetsLyricLineV1>,
}

impl Default for LyricsCacheState {
    fn default() -> Self {
        Self {
            track_key: String::new(),
            status: "idle".to_owned(),
            lines: Vec::new(),
        }
    }
}

/// Gerenciador de cache LRU leve e busca em segundo plano no LRCLIB via WinHTTP HTTPS.
#[derive(Clone)]
pub(crate) struct LyricsRuntimeCache {
    inner: Arc<Mutex<LyricsManagerInner>>,
}

struct LyricsManagerInner {
    current: LyricsCacheState,
    in_flight_key: String,
    cache: Vec<(String, LyricsCacheState)>,
}

impl LyricsRuntimeCache {
    /// Inicializa cache vazio de letras sem tráfego de rede inicial.
    pub(crate) fn new() -> Self {
        Self {
            inner: Arc::new(Mutex::new(LyricsManagerInner {
                current: LyricsCacheState::default(),
                in_flight_key: String::new(),
                cache: Vec::new(),
            })),
        }
    }

    /// Retorna estado atual das letras para a faixa em reprodução, disparando busca assíncrona em RAM se inédita.
    ///
    /// # Parâmetros
    /// - `title`: título atual sanitizado da sessão de mídia (entrada).
    /// - `artist`: artista/canal atual sanitizado (entrada).
    /// - `lookup`: algum cartão salvo autoriza a consulta ao LRCLIB; sem isso nada sai do PC (entrada).
    /// - `on_loaded`: callback chamado em segundo plano quando a consulta WinHTTP terminar (entrada).
    ///
    /// # Retorno
    /// Cópia instantânea sem bloqueio do cache mais recente para esta faixa.
    pub(crate) fn resolve_or_fetch<F>(
        &self,
        title: &str,
        artist: &str,
        lookup: bool,
        on_loaded: F,
    ) -> LyricsCacheState
    where
        F: Fn() + Send + 'static,
    {
        let clean_title = sanitize_plain_text(title, 64);
        let clean_artist = sanitize_plain_text(artist, 48);
        if clean_title.is_empty()
            || clean_title.eq_ignore_ascii_case("Nada tocando")
        {
            return LyricsCacheState::default();
        }
        if !lookup {
            return LyricsCacheState { status: "off".to_owned(), ..LyricsCacheState::default() };
        }
        let key = format!("{clean_title}|{clean_artist}");
        {
            let mut guard = match self.inner.lock() {
                Ok(g) => g,
                Err(p) => p.into_inner(),
            };
            if guard.current.track_key == key {
                return guard.current.clone();
            }
            if let Some((_, cached)) = guard.cache.iter().find(|(k, _)| k == &key).cloned() {
                guard.current = cached.clone();
                return cached;
            }
            let loading_state = LyricsCacheState {
                track_key: key.clone(),
                status: "loading".to_owned(),
                lines: Vec::new(),
            };
            guard.current = loading_state.clone();
            if guard.in_flight_key == key {
                return loading_state;
            }
            guard.in_flight_key = key.clone();
        }

        let cache_ref = Arc::clone(&self.inner);
        let title_owned = clean_title;
        let artist_owned = clean_artist;
        let key_owned = key.clone();
        let _ = std::thread::Builder::new()
            .name("tokibi-lyrics-fetch".to_owned())
            .spawn(move || {
                let fetched = fetch_lrclib_state(&title_owned, &artist_owned, &key_owned);
                {
                    let mut guard = match cache_ref.lock() {
                        Ok(g) => g,
                        Err(p) => p.into_inner(),
                    };
                    if guard.in_flight_key == key_owned {
                        guard.in_flight_key.clear();
                    }
                    guard.cache.retain(|(k, _)| k != &key_owned);
                    guard.cache.push((key_owned.clone(), fetched.clone()));
                    if guard.cache.len() > 24 {
                        let excess = guard.cache.len() - 24;
                        guard.cache.drain(0..excess);
                    }
                    if guard.current.track_key == key_owned {
                        guard.current = fetched;
                    }
                }
                on_loaded();
            });

        LyricsCacheState {
            track_key: key,
            status: "loading".to_owned(),
            lines: Vec::new(),
        }
    }
}

/// Consulta HTTPS allowlisted em `lrclib.net` retornando LRC sincronizado ou texto plano sanitizado.
#[cfg(windows)]
fn fetch_lrclib_state(title: &str, artist: &str, key: &str) -> LyricsCacheState {
    let encoded_track = url_encode_query(title);
    let encoded_artist = url_encode_query(artist);
    let path = if artist.is_empty() {
        format!("/api/search?track_name={encoded_track}")
    } else {
        format!("/api/get?track_name={encoded_track}&artist_name={encoded_artist}")
    };
    let raw = match https_get_lrclib(&path) {
        Ok(bytes) => bytes,
        Err(_) if !artist.is_empty() => {
            let fallback_path = format!("/api/search?q={}%20{}", encoded_track, encoded_artist);
            match https_get_lrclib(&fallback_path) {
                Ok(b) => b,
                Err(_) => {
                    return LyricsCacheState {
                        track_key: key.to_owned(),
                        status: "unavailable".to_owned(),
                        lines: Vec::new(),
                    };
                }
            }
        }
        Err(_) => {
            return LyricsCacheState {
                track_key: key.to_owned(),
                status: "unavailable".to_owned(),
                lines: Vec::new(),
            };
        }
    };

    let Ok(val) = serde_json::from_slice::<serde_json::Value>(&raw) else {
        return LyricsCacheState {
            track_key: key.to_owned(),
            status: "unavailable".to_owned(),
            lines: Vec::new(),
        };
    };
    let record = if val.is_array() {
        // Entre os resultados da busca, prefere o primeiro que tem letra sincronizada.
        val.as_array().and_then(|arr| {
            arr.iter()
                .find(|item| item.get("syncedLyrics").and_then(|v| v.as_str()).is_some_and(|t| !t.trim().is_empty()))
                .or_else(|| arr.first())
                .cloned()
        })
    } else {
        Some(val)
    };
    let Some(obj) = record else {
        return LyricsCacheState {
            track_key: key.to_owned(),
            status: "unavailable".to_owned(),
            lines: Vec::new(),
        };
    };
    if obj.get("instrumental").and_then(|v| v.as_bool()) == Some(true) {
        return LyricsCacheState {
            track_key: key.to_owned(),
            status: "instrumental".to_owned(),
            lines: Vec::new(),
        };
    }
    if let Some(synced) = obj.get("syncedLyrics").and_then(|v| v.as_str()) {
        let lines = parse_lrc_lyrics(synced, MAX_LYRIC_LINES);
        if !lines.is_empty() {
            return LyricsCacheState {
                track_key: key.to_owned(),
                status: "synced".to_owned(),
                lines,
            };
        }
    }
    if let Some(plain) = obj.get("plainLyrics").and_then(|v| v.as_str()) {
        let lines = sanitize_plain_lyrics(plain, MAX_LYRIC_LINES);
        if !lines.is_empty() {
            return LyricsCacheState {
                track_key: key.to_owned(),
                status: "plain".to_owned(),
                lines,
            };
        }
    }
    LyricsCacheState {
        track_key: key.to_owned(),
        status: "unavailable".to_owned(),
        lines: Vec::new(),
    }
}

#[cfg(not(windows))]
fn fetch_lrclib_state(_title: &str, _artist: &str, key: &str) -> LyricsCacheState {
    LyricsCacheState {
        track_key: key.to_owned(),
        status: "unavailable".to_owned(),
        lines: Vec::new(),
    }
}

/// Codifica parâmetro UTF-8 no formato `application/x-www-form-urlencoded` seguro para WinHTTP.
#[cfg(windows)]
fn url_encode_query(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    // Codifica byte a byte preservando caracteres ASCII não reservados.
    for b in input.as_bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(*b as char);
            }
            b' ' => out.push_str("%20"),
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

/// Realiza requisição HTTPS GET estrita apenas ao domínio `lrclib.net` via WinHTTP sem seguir redirecionamentos arbitrários.
#[cfg(windows)]
fn https_get_lrclib(path_and_query: &str) -> Result<Vec<u8>, &'static str> {
    use windows::Win32::Networking::WinHttp::{
        WinHttpCloseHandle, WinHttpConnect, WinHttpOpen, WinHttpOpenRequest,
        WinHttpQueryDataAvailable, WinHttpQueryHeaders, WinHttpReadData, WinHttpReceiveResponse,
        WinHttpSendRequest, WinHttpSetTimeouts, WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
        WINHTTP_FLAG_SECURE, WINHTTP_QUERY_FLAG_NUMBER, WINHTTP_QUERY_STATUS_CODE,
    };

    if !path_and_query.starts_with('/') {
        return Err("lrclib_invalid_path");
    }

    struct OwnedWinHttp(*mut core::ffi::c_void);
    impl Drop for OwnedWinHttp {
        fn drop(&mut self) {
            if !self.0.is_null() {
                unsafe {
                    let _ = WinHttpCloseHandle(self.0);
                }
            }
        }
    }

    let to_wide = |s: &str| -> Vec<u16> { s.encode_utf16().chain(std::iter::once(0)).collect() };
    let ua_w = to_wide("TokibiDesktop/0.1.5");
    let host_w = to_wide("lrclib.net");
    let get_w = to_wide("GET");
    let path_w = to_wide(path_and_query);

    let session = unsafe {
        WinHttpOpen(
            PCWSTR(ua_w.as_ptr()),
            WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
            PCWSTR::null(),
            PCWSTR::null(),
            0,
        )
    };
    if session.is_null() {
        return Err("lrclib_session_failed");
    }
    let _s_guard = OwnedWinHttp(session);
    unsafe {
        let _ = WinHttpSetTimeouts(session, 2_500, 2_500, 3_000, 3_000);
    }

    let connect = unsafe { WinHttpConnect(session, PCWSTR(host_w.as_ptr()), 443, 0) };
    if connect.is_null() {
        return Err("lrclib_connect_failed");
    }
    let _c_guard = OwnedWinHttp(connect);

    let request = unsafe {
        WinHttpOpenRequest(
            connect,
            PCWSTR(get_w.as_ptr()),
            PCWSTR(path_w.as_ptr()),
            PCWSTR::null(),
            PCWSTR::null(),
            std::ptr::null(),
            WINHTTP_FLAG_SECURE,
        )
    };
    if request.is_null() {
        return Err("lrclib_request_failed");
    }
    let _r_guard = OwnedWinHttp(request);

    unsafe {
        WinHttpSendRequest(request, None, None, 0, 0, 0).map_err(|_| "lrclib_send_failed")?;
        WinHttpReceiveResponse(request, std::ptr::null_mut())
            .map_err(|_| "lrclib_receive_failed")?;
    }

    let mut status_code: u32 = 0;
    let mut status_size: u32 = std::mem::size_of::<u32>() as u32;
    unsafe {
        WinHttpQueryHeaders(
            request,
            WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
            PCWSTR::null(),
            Some((&mut status_code as *mut u32).cast()),
            &mut status_size,
            std::ptr::null_mut(),
        )
        .map_err(|_| "lrclib_status_failed")?;
    }
    if !(200..300).contains(&status_code) {
        return Err("lrclib_not_found");
    }

    let mut buffer = Vec::new();
    // Lê resposta em blocos limitando o corpo máximo a `64 KiB` para proteger memória do processo.
    loop {
        let mut available: u32 = 0;
        unsafe {
            WinHttpQueryDataAvailable(request, &mut available)
                .map_err(|_| "lrclib_read_failed")?;
        }
        if available == 0 {
            break;
        }
        let chunk_len = (available as usize).min(8_192);
        if buffer.len().saturating_add(chunk_len) > MAX_LRCLIB_HTTP_BYTES {
            return Err("lrclib_payload_too_large");
        }
        let mut chunk = vec![0u8; chunk_len];
        let mut read = 0u32;
        unsafe {
            WinHttpReadData(
                request,
                chunk.as_mut_ptr().cast(),
                chunk_len as u32,
                &mut read,
            )
            .map_err(|_| "lrclib_read_failed")?;
        }
        if read == 0 {
            break;
        }
        buffer.extend_from_slice(&chunk[..read as usize]);
    }
    Ok(buffer)
}

/// Lê nome do executável e título curto da janela Windows atualmente em foco (`app-console`).
#[cfg(windows)]
pub(crate) fn read_foreground_window_info(pid_names: &HashMap<u32, String>) -> (String, String) {
    // SAFETY: consulta somente leitura ao handle da janela em primeiro plano atual.
    let hwnd = unsafe { GetForegroundWindow() };
    if hwnd.is_invalid() {
        return (String::new(), String::new());
    }
    let mut pid: u32 = 0;
    // SAFETY: ponteiro válido em stack recebe PID do processo dono da janela.
    let _ = unsafe { GetWindowThreadProcessId(hwnd, Some(&mut pid)) };
    let exe_name = if let Some(cached) = pid_names.get(&pid) {
        cached.clone()
    } else if pid > 0 {
        query_process_short_name(pid)
    } else {
        String::new()
    };

    let mut title_buf = [0u16; 96];
    // SAFETY: preenche buffer fixo na stack com o texto da barra de título limitada.
    let len = unsafe { GetWindowTextW(hwnd, &mut title_buf) };
    let title = if len > 0 {
        let raw = String::from_utf16_lossy(&title_buf[..(len as usize).min(title_buf.len())]);
        sanitize_plain_text(&raw, 48)
    } else {
        String::new()
    };
    (exe_name, title)
}

#[cfg(windows)]
fn query_process_short_name(pid: u32) -> String {
    // SAFETY: abertura restrita somente para leitura básica de nome de imagem pelo PID.
    let Ok(handle) = (unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) })
    else {
        return String::new();
    };
    let mut buf = [0u16; 300];
    let mut cap = buf.len() as u32;
    let ok = unsafe {
        QueryFullProcessImageNameW(
            handle,
            PROCESS_NAME_WIN32,
            windows::core::PWSTR(buf.as_mut_ptr()),
            &mut cap,
        )
    }
    .is_ok();
    unsafe {
        let _ = windows::Win32::Foundation::CloseHandle(handle);
    }
    if !ok || cap == 0 {
        return String::new();
    }
    let full = String::from_utf16_lossy(&buf[..(cap as usize).min(buf.len())]);
    let base = full.rsplit(['\\', '/']).next().unwrap_or("");
    sanitize_plain_text(base, 40)
}

#[cfg(not(windows))]
pub(crate) fn read_foreground_window_info(_pid_names: &()) -> (String, String) {
    (String::new(), String::new())
}

/// Enumera resoluções e taxas de atualização reais dos monitores conectados no Windows (`display-profiles`).
#[cfg(windows)]
pub(crate) fn collect_display_modes() -> Vec<GadgetsDisplayModeV1> {
    let mut out = Vec::new();
    // Itera placas/saídas de vídeo registradas pelo GDI até o teto seguro de 6 monitores.
    for dev_idx in 0..8u32 {
        let mut dd = DISPLAY_DEVICEW::default();
        dd.cb = std::mem::size_of::<DISPLAY_DEVICEW>() as u32;
        // SAFETY: estrutura `DISPLAY_DEVICEW` com `cb` inicializado exatamente.
        let ok = unsafe { EnumDisplayDevicesW(PCWSTR::null(), dev_idx, &mut dd, 0) }.as_bool();
        if !ok {
            break;
        }
        if (dd.StateFlags & DISPLAY_DEVICE_ACTIVE).0 == 0 {
            continue;
        }
        let primary = (dd.StateFlags & DISPLAY_DEVICE_PRIMARY_DEVICE).0 != 0;
        let dev_name_len = dd
            .DeviceName
            .iter()
            .position(|&c| c == 0)
            .unwrap_or(dd.DeviceName.len());
        let dev_name_w = &dd.DeviceName[..dev_name_len];
        let mut dev_z = Vec::with_capacity(dev_name_w.len() + 1);
        dev_z.extend_from_slice(dev_name_w);
        dev_z.push(0);

        let mut dm = DEVMODEW::default();
        dm.dmSize = std::mem::size_of::<DEVMODEW>() as u16;
        // SAFETY: lê modo gráfico atual ativo para este adaptador GDI.
        if unsafe { EnumDisplaySettingsW(PCWSTR(dev_z.as_ptr()), ENUM_CURRENT_SETTINGS, &mut dm) }
            .as_bool()
        {
            let desc_len = dd
                .DeviceString
                .iter()
                .position(|&c| c == 0)
                .unwrap_or(dd.DeviceString.len());
            let raw_desc = String::from_utf16_lossy(&dd.DeviceString[..desc_len]);
            let clean_name = sanitize_plain_text(&raw_desc, 36);
            out.push(GadgetsDisplayModeV1 {
                monitor_id: format!("disp_{}", out.len()),
                name: if clean_name.is_empty() {
                    format!("Monitor {}", out.len() + 1)
                } else {
                    clean_name
                },
                width: dm.dmPelsWidth,
                height: dm.dmPelsHeight,
                refresh_hz: dm.dmDisplayFrequency,
                primary,
            });
            if out.len() >= 6 {
                break;
            }
        }
    }
    out
}

#[cfg(not(windows))]
pub(crate) fn collect_display_modes() -> Vec<GadgetsDisplayModeV1> {
    Vec::new()
}

/// Converte nome normalizado de tecla (`CTRL`, `WIN`, `LEFT`, `F5`, `P`) para `VIRTUAL_KEY` Win32.
#[cfg(windows)]
fn macro_token_to_vk(token: &str) -> Option<VIRTUAL_KEY> {
    match token {
        "CTRL" => Some(VK_CONTROL),
        "ALT" => Some(VK_MENU),
        "SHIFT" => Some(VK_SHIFT),
        "WIN" => Some(VK_LWIN),
        "LEFT" => Some(VK_LEFT),
        "RIGHT" => Some(VK_RIGHT),
        "UP" => Some(VK_UP),
        "DOWN" => Some(VK_DOWN),
        "TAB" => Some(VK_TAB),
        "ESC" => Some(VK_ESCAPE),
        "SPACE" => Some(VK_SPACE),
        "ENTER" => Some(VK_RETURN),
        "BACKSPACE" => Some(VK_BACK),
        "DELETE" => Some(VK_DELETE),
        "HOME" => Some(VK_HOME),
        "END" => Some(VK_END),
        "PAGEUP" => Some(VK_PRIOR),
        "PAGEDOWN" => Some(VK_NEXT),
        "F1" => Some(VK_F1),
        "F2" => Some(VK_F2),
        "F3" => Some(VK_F3),
        "F4" => Some(VK_F4),
        "F5" => Some(VK_F5),
        "F6" => Some(VK_F6),
        "F7" => Some(VK_F7),
        "F8" => Some(VK_F8),
        "F9" => Some(VK_F9),
        "F10" => Some(VK_F10),
        "F11" => Some(VK_F11),
        "F12" => Some(VK_F12),
        "PLUS" => Some(VK_OEM_PLUS),
        "MINUS" => Some(VK_OEM_MINUS),
        other if other.len() == 1 => {
            let b = other.as_bytes()[0];
            if b.is_ascii_uppercase() || b.is_ascii_digit() {
                Some(VIRTUAL_KEY(u16::from(b)))
            } else {
                None
            }
        }
        _ => None,
    }
}

/// Envia uma sequência simultânea de teclas (keydown em ordem e keyup reverso) via Win32 `SendInput`.
///
/// # Parâmetros
/// - `vks`: lista limitada (`1..=4`) de teclas virtuais Win32 (entrada).
#[cfg(windows)]
pub(crate) fn send_key_chord(vks: &[VIRTUAL_KEY]) -> Result<(), &'static str> {
    if vks.is_empty() || vks.len() > 4 {
        return Err("invalid_macro_sequence");
    }
    let make_input = |vk: VIRTUAL_KEY, up: bool| INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: vk,
                wScan: 0,
                dwFlags: {
                    // Sem esta marca, setas e teclas de navegação chegam como as do teclado numérico.
                    let extended = matches!(
                        vk,
                        VK_LEFT | VK_RIGHT | VK_UP | VK_DOWN | VK_HOME | VK_END | VK_PRIOR | VK_NEXT | VK_DELETE | VK_LWIN
                    );
                    let mut flags = if extended { KEYEVENTF_EXTENDEDKEY } else { Default::default() };
                    if up {
                        flags |= KEYEVENTF_KEYUP;
                    }
                    flags
                },
                time: 0,
                dwExtraInfo: 0,
            },
        },
    };
    let mut seq = Vec::with_capacity(vks.len() * 2);
    for &vk in vks {
        seq.push(make_input(vk, false));
    }
    for &vk in vks.iter().rev() {
        seq.push(make_input(vk, true));
    }
    // SAFETY: array contíguo válido de `INPUT` na heap local durante a chamada síncrona.
    let sent = unsafe { SendInput(&seq, std::mem::size_of::<INPUT>() as i32) };
    if sent == seq.len() as u32 {
        Ok(())
    } else {
        Err("win32_send_input_failed")
    }
}

/// Digita um texto na janela em uso, caractere por caractere. Cada quebra de linha vira a tecla Enter.
///
/// # Parâmetros
/// - `text`: trecho guardado neste PC, já limitado em tamanho (entrada).
#[cfg(windows)]
pub(crate) fn type_text_in_window(text: &str) -> Result<(), &'static str> {
    focus_external_window()?;
    let unit = |code: u16, up: bool| {
        let enter = code == u16::from(b'\n');
        let mut flags = if enter { Default::default() } else { KEYEVENTF_UNICODE };
        if up {
            flags |= KEYEVENTF_KEYUP;
        }
        INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: if enter { VK_RETURN } else { VIRTUAL_KEY(0) },
                    wScan: if enter { 0 } else { code },
                    dwFlags: flags,
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        }
    };
    let units: Vec<u16> = text.encode_utf16().collect();
    // Blocos pequenos com uma pausa: alguns programas perdem teclas quando tudo chega de uma vez.
    for block in units.chunks(32) {
        let keys: Vec<INPUT> = block.iter().flat_map(|code| [unit(*code, false), unit(*code, true)]).collect();
        // SAFETY: vetor contíguo e válido de `INPUT` durante a chamada síncrona.
        let sent = unsafe { SendInput(&keys, std::mem::size_of::<INPUT>() as i32) };
        if sent != keys.len() as u32 {
            return Err("win32_send_input_failed");
        }
        std::thread::sleep(std::time::Duration::from_millis(8));
    }
    Ok(())
}

/// Abre o ditado do Windows (Win + H) na janela em uso.
#[cfg(windows)]
pub(crate) fn open_windows_dictation() -> Result<(), &'static str> {
    focus_external_window()?;
    send_key_chord(&[VK_LWIN, VIRTUAL_KEY(u16::from(b'H'))])
}

/// Envia um atalho à janela de reunião ou de voz aberta e devolve o foco à janela anterior.
///
/// # Parâmetros
/// - `wanted`: aplicativo escolhido no cartão, ou `None` para o que estiver mais à frente (entrada).
/// - `action`: ação de `call_shortcut` (entrada).
///
/// # Retorno
/// Aplicativo que recebeu o atalho.
#[cfg(windows)]
pub(crate) fn send_call_shortcut(wanted: Option<&str>, action: &str) -> Result<&'static str, &'static str> {
    use tokibi_core::call_cards::{call_app, call_shortcut};
    let mut found = None;
    let mut open_app = false;
    for window in windows_in_order() {
        // SAFETY: consultas de leitura à janela enumerada agora.
        if !unsafe { IsWindowVisible(window) }.as_bool() {
            continue;
        }
        let mut pid = 0_u32;
        let mut title = [0_u16; 160];
        // SAFETY: `pid` e `title` são locais e vivem durante as chamadas.
        let size = unsafe {
            let _ = GetWindowThreadProcessId(window, Some(&mut pid));
            GetWindowTextW(window, &mut title)
        };
        // Janelas auxiliares desses programas não têm título.
        if size <= 0 || pid == 0 {
            continue;
        }
        let title = String::from_utf16_lossy(&title[..size as usize]);
        let Some(app) = call_app(&query_process_short_name(pid), &title) else { continue };
        if wanted.is_some_and(|wanted| wanted != app) || call_shortcut(app, "discord_mute").is_some() != action.starts_with("discord_") {
            continue;
        }
        open_app = true;
        if let Some(keys) = call_shortcut(app, action) {
            found = Some((window, app, keys));
            break;
        }
    }
    let (window, app, keys) = found.ok_or(if open_app { "call_key_missing" } else { "call_window_missing" })?;
    // SAFETY: consulta de leitura.
    let previous = unsafe { GetForegroundWindow() };
    bring_forward(window)?;
    execute_macro_expression(keys)?;
    // Compartilhar e sair abrem uma escolha nessa janela, então o foco fica nela.
    if !matches!(action, "share" | "leave") && previous != window && !previous.is_invalid() {
        std::thread::sleep(std::time::Duration::from_millis(80));
        let _ = bring_forward(previous);
    }
    Ok(app)
}

/// Janelas do Windows, da que está mais à frente para a mais ao fundo.
#[cfg(windows)]
fn windows_in_order() -> Vec<HWND> {
    extern "system" fn collect(window: HWND, list: LPARAM) -> windows::core::BOOL {
        // SAFETY: `list` aponta para o vetor local de `windows_in_order`, vivo até o fim de `EnumWindows`.
        unsafe { &mut *(list.0 as *mut Vec<HWND>) }.push(window);
        windows::core::BOOL(1)
    }
    let mut list: Vec<HWND> = Vec::new();
    // SAFETY: o ponteiro vale durante a chamada, que é síncrona.
    let _ = unsafe { EnumWindows(Some(collect), LPARAM((&mut list as *mut Vec<HWND>) as isize)) };
    list
}

/// Traz a janela para a frente e confirma a troca de foco.
#[cfg(windows)]
fn bring_forward(window: HWND) -> Result<(), &'static str> {
    // SAFETY: consultas e pedidos de foco para uma janela obtida agora; `INPUT` zerado é um evento de mouse sem efeito.
    unsafe {
        if IsIconic(window).as_bool() {
            let _ = ShowWindow(window, SW_RESTORE);
        }
        if !SetForegroundWindow(window).as_bool() {
            // O Windows só deixa trocar o foco quem enviou a última entrada, e um evento vazio basta.
            let nothing: INPUT = std::mem::zeroed();
            SendInput(&[nothing], std::mem::size_of::<INPUT>() as i32);
            let _ = SetForegroundWindow(window);
        }
        for _ in 0..12 {
            if GetForegroundWindow() == window {
                // O programa ainda escolhe qual parte da janela recebe as teclas.
                std::thread::sleep(std::time::Duration::from_millis(60));
                return Ok(());
            }
            std::thread::sleep(std::time::Duration::from_millis(25));
        }
    }
    Err("call_focus_refused")
}

/// Devolve o foco à última janela usada quando o próprio Tokibi está em primeiro plano.
///
/// Um clique no Painel coloca o Tokibi em foco, e as teclas enviadas em seguida ficariam nele.
///
/// # Retorno
/// `no_target_window` quando não há outra janela aberta para receber as teclas.
#[cfg(windows)]
fn focus_external_window() -> Result<(), &'static str> {
    let mut pid = 0u32;
    // SAFETY: consulta de leitura à janela em primeiro plano; `pid` vive durante a chamada.
    let _ = unsafe { GetWindowThreadProcessId(GetForegroundWindow(), Some(&mut pid)) };
    if pid != std::process::id() {
        return Ok(());
    }
    let target = resolve_target_window_for_layout().ok_or("no_target_window")?;
    // SAFETY: `target` foi obtida agora e o processo em primeiro plano pode ceder o foco.
    if !unsafe { SetForegroundWindow(target) }.as_bool() {
        return Err("no_target_window");
    }
    // O Windows conclui a troca de foco de forma assíncrona.
    std::thread::sleep(std::time::Duration::from_millis(120));
    Ok(())
}

/// Executa expressão textual de macro validada pelo Core (`Ctrl+Shift+P`, `Win+Ctrl+Left`, `F5`).
#[cfg(windows)]
pub(crate) fn execute_macro_expression(expr: &str) -> Result<(), &'static str> {
    let tokens = parse_safe_macro_keys(expr)?;
    let mut vks = Vec::with_capacity(tokens.len());
    for tok in &tokens {
        let Some(vk) = macro_token_to_vk(tok) else {
            return Err("invalid_macro_sequence");
        };
        vks.push(vk);
    }
    // Combinações com a tecla Windows são do sistema e não dependem da janela em foco.
    if !vks.contains(&VK_LWIN) {
        focus_external_window()?;
    }
    send_key_chord(&vks)
}

#[cfg(not(windows))]
pub(crate) fn execute_macro_expression(_expr: &str) -> Result<(), &'static str> {
    Err("windows_only_action")
}

/// Executa ação nas áreas de trabalho virtuais do Windows (`prev`, `next`, `new`, `close`, `taskview`).
#[cfg(windows)]
pub(crate) fn execute_virtual_desktop_action(action: &str) -> Result<&'static str, &'static str> {
    match action.trim().to_ascii_lowercase().as_str() {
        "prev" => {
            send_key_chord(&[VK_LWIN, VK_CONTROL, VK_LEFT])?;
            Ok("Área de trabalho anterior")
        }
        "next" => {
            send_key_chord(&[VK_LWIN, VK_CONTROL, VK_RIGHT])?;
            Ok("Próxima área de trabalho")
        }
        "new" => {
            send_key_chord(&[VK_LWIN, VK_CONTROL, VIRTUAL_KEY(b'D' as u16)])?;
            Ok("Nova área de trabalho")
        }
        "close" => {
            send_key_chord(&[VK_LWIN, VK_CONTROL, VK_F4])?;
            Ok("Área de trabalho fechada")
        }
        "taskview" => {
            send_key_chord(&[VK_LWIN, VK_TAB])?;
            Ok("Visão de tarefas")
        }
        _ => Err("unknown_desktop_action"),
    }
}

/// Executa controle remoto de slides/apresentação (`start`, `current`, `prev`, `next`, `blank`, `end`).
#[cfg(windows)]
pub(crate) fn execute_presentation_action(action: &str) -> Result<&'static str, &'static str> {
    focus_external_window()?;
    match action.trim().to_ascii_lowercase().as_str() {
        "start" => {
            send_key_chord(&[VK_F5])?;
            Ok("Apresentação iniciada (F5)")
        }
        "current" => {
            send_key_chord(&[VK_SHIFT, VK_F5])?;
            Ok("Slide atual (Shift+F5)")
        }
        "prev" => {
            send_key_chord(&[VK_LEFT])?;
            Ok("Slide anterior")
        }
        "next" => {
            send_key_chord(&[VK_RIGHT])?;
            Ok("Próximo slide")
        }
        "blank" => {
            send_key_chord(&[VIRTUAL_KEY(b'B' as u16)])?;
            Ok("Tela preta (B)")
        }
        "end" => {
            send_key_chord(&[VK_ESCAPE])?;
            Ok("Sair da apresentação (Esc)")
        }
        _ => Err("unknown_presentation_action"),
    }
}

/// Executa macro segura contextual mapeada ao `app-console` sem aceitar strings arbitrárias de teclado.
#[cfg(windows)]
pub(crate) fn execute_app_console_action(action_id: &str) -> Result<&'static str, &'static str> {
    focus_external_window()?;
    match action_id.trim().to_ascii_lowercase().as_str() {
        "save" => {
            send_key_chord(&[VK_CONTROL, VIRTUAL_KEY(b'S' as u16)])?;
            Ok("Salvar (Ctrl+S)")
        }
        "palette" => {
            send_key_chord(&[VK_CONTROL, VK_SHIFT, VIRTUAL_KEY(b'P' as u16)])?;
            Ok("Paleta (Ctrl+Shift+P)")
        }
        "close_tab" => {
            send_key_chord(&[VK_CONTROL, VIRTUAL_KEY(b'W' as u16)])?;
            Ok("Fechar aba (Ctrl+W)")
        }
        "next_tab" => {
            send_key_chord(&[VK_CONTROL, VK_TAB])?;
            Ok("Próxima aba (Ctrl+Tab)")
        }
        "prev_tab" => {
            send_key_chord(&[VK_CONTROL, VK_SHIFT, VK_TAB])?;
            Ok("Aba anterior (Ctrl+Shift+Tab)")
        }
        "find" => {
            send_key_chord(&[VK_CONTROL, VIRTUAL_KEY(b'F' as u16)])?;
            Ok("Localizar (Ctrl+F)")
        }
        "undo" => {
            send_key_chord(&[VK_CONTROL, VIRTUAL_KEY(b'Z' as u16)])?;
            Ok("Desfazer (Ctrl+Z)")
        }
        "reload" => {
            send_key_chord(&[VK_CONTROL, VIRTUAL_KEY(b'R' as u16)])?;
            Ok("Recarregar (Ctrl+R)")
        }
        "zoom_in" => {
            send_key_chord(&[VK_CONTROL, VK_OEM_PLUS])?;
            Ok("Aumentar zoom (Ctrl++)")
        }
        "zoom_out" => {
            send_key_chord(&[VK_CONTROL, VK_OEM_MINUS])?;
            Ok("Reduzir zoom (Ctrl+-)")
        }
        "term" => {
            send_key_chord(&[VK_CONTROL, VK_SHIFT, VIRTUAL_KEY(b'C' as u16)])?;
            Ok("Ação terminal (Ctrl+Shift+C)")
        }
        _ => Err("unknown_app_console_action"),
    }
}

/// Posiciona a janela em foco (ou a primeira janela externa visível se o Tokibi estiver em foco) segundo preset `12×6`/tile.
#[cfg(windows)]
pub(crate) fn execute_window_layout_preset(preset: &str) -> Result<&'static str, &'static str> {
    let clean = preset.trim().to_ascii_lowercase();
    let target_hwnd = resolve_target_window_for_layout().ok_or("no_target_window")?;

    let hmon = unsafe { MonitorFromWindow(target_hwnd, MONITOR_DEFAULTTONEAREST) };
    let mut mi = MONITORINFO {
        cbSize: std::mem::size_of::<MONITORINFO>() as u32,
        ..Default::default()
    };
    if !unsafe { GetMonitorInfoW(hmon, &mut mi) }.as_bool() {
        return Err("monitor_info_unavailable");
    }
    let work = mi.rcWork;
    let w_total = (work.right - work.left).max(400);
    let h_total = (work.bottom - work.top).max(300);
    let half_w = w_total / 2;
    let half_h = h_total / 2;

    match clean.as_str() {
        "max" => {
            unsafe {
                let _ = ShowWindow(target_hwnd, SW_MAXIMIZE);
            }
            Ok("Janela maximizada")
        }
        "restore" => {
            unsafe {
                let _ = ShowWindow(target_hwnd, SW_RESTORE);
            }
            Ok("Janela restaurada")
        }
        "minimize" => {
            unsafe {
                let _ = ShowWindow(target_hwnd, SW_MINIMIZE);
            }
            Ok("Janela minimizada")
        }
        "left" | "right" | "center" | "top_left" | "top_right" | "bottom_left"
        | "bottom_right" => {
            unsafe {
                let _ = ShowWindow(target_hwnd, SW_RESTORE);
            }
            let (x, y, cx, cy) = match clean.as_str() {
                "left" => (work.left, work.top, half_w, h_total),
                "right" => (work.left + half_w, work.top, w_total - half_w, h_total),
                "top_left" => (work.left, work.top, half_w, half_h),
                "top_right" => (work.left + half_w, work.top, w_total - half_w, half_h),
                "bottom_left" => (work.left, work.top + half_h, half_w, h_total - half_h),
                "bottom_right" => (
                    work.left + half_w,
                    work.top + half_h,
                    w_total - half_w,
                    h_total - half_h,
                ),
                _ => {
                    let cw = (w_total * 3) / 4;
                    let ch = (h_total * 4) / 5;
                    (
                        work.left + (w_total - cw) / 2,
                        work.top + (h_total - ch) / 2,
                        cw,
                        ch,
                    )
                }
            };
            let ok = unsafe {
                SetWindowPos(
                    target_hwnd,
                    None,
                    x,
                    y,
                    cx,
                    cy,
                    SWP_NOZORDER | SWP_NOACTIVATE,
                )
            }
            .is_ok();
            if ok {
                Ok("Layout de janela aplicado")
            } else {
                Err("win32_set_window_pos_failed")
            }
        }
        _ => Err("unknown_window_layout_preset"),
    }
}

/// Localiza a janela visível não-shell em foco, evitando mover o próprio processo Tokibi ao testar no Desktop.
#[cfg(windows)]
fn resolve_target_window_for_layout() -> Option<HWND> {
    let self_pid = std::process::id();
    let is_usable = |hwnd: HWND| -> bool {
        if hwnd.is_invalid() || !unsafe { IsWindowVisible(hwnd) }.as_bool() {
            return false;
        }
        if unsafe { IsIconic(hwnd) }.as_bool() {
            return false;
        }
        let mut pid = 0u32;
        let _ = unsafe { GetWindowThreadProcessId(hwnd, Some(&mut pid)) };
        if pid == 0 || pid == self_pid {
            return false;
        }
        let ex = unsafe { GetWindowLongW(hwnd, GWL_EXSTYLE) } as u32;
        if (ex & WS_EX_TOOLWINDOW.0) != 0 {
            return false;
        }
        let mut cls = [0u16; 64];
        let clen = unsafe { GetClassNameW(hwnd, &mut cls) };
        if clen > 0 {
            let cname = String::from_utf16_lossy(&cls[..(clen as usize).min(cls.len())]);
            if matches!(
                cname.as_str(),
                "Shell_TrayWnd" | "Progman" | "WorkerW" | "Windows.UI.Core.CoreWindow"
            ) {
                return false;
            }
        }
        let mut title = [0u16; 32];
        if unsafe { GetWindowTextW(hwnd, &mut title) } <= 0 {
            return false;
        }
        let mut r = RECT::default();
        if unsafe { windows::Win32::UI::WindowsAndMessaging::GetWindowRect(hwnd, &mut r) }.is_err()
        {
            return false;
        }
        (r.right - r.left) >= 160 && (r.bottom - r.top) >= 100
    };

    let fg = unsafe { GetForegroundWindow() };
    if is_usable(fg) {
        return Some(fg);
    }

    // Coleciona janelas em ordem Z para escolher a primeira visível externa abaixo do Tokibi.
    let mut candidates: Vec<HWND> = Vec::with_capacity(24);
    extern "system" fn collect_proc(hwnd: HWND, lparam: LPARAM) -> windows::core::BOOL {
        let list_ptr = lparam.0 as *mut Vec<HWND>;
        if list_ptr.is_null() {
            return windows::core::BOOL(0);
        }
        // SAFETY: vetor vive na stack até o retorno de `EnumWindows`.
        let list = unsafe { &mut *list_ptr };
        if list.len() < 48 {
            list.push(hwnd);
            windows::core::BOOL(1)
        } else {
            windows::core::BOOL(0)
        }
    }
    unsafe {
        let _ = EnumWindows(
            Some(collect_proc),
            LPARAM((&mut candidates as *mut Vec<HWND>) as isize),
        );
    }
    for hwnd in candidates {
        if is_usable(hwnd) {
            return Some(hwnd);
        }
    }
    None
}

/// Bloqueia a estação de trabalho do Windows de forma nativa sem chamar subprocessos externos.
#[cfg(windows)]
pub(crate) fn lock_windows_workstation() -> Result<(), &'static str> {
    // SAFETY: chamada padrão de bloqueio de sessão do usuário atual pela API `user32.dll`.
    unsafe { LockWorkStation() }.map_err(|_| "win32_lock_workstation_failed")
}

/// Solicita economia de energia / desligamento dos monitores sem bloquear a UI.
#[cfg(windows)]
pub(crate) fn turn_off_monitors_safely() -> Result<(), &'static str> {
    // SAFETY: envia `SC_MONITORPOWER(2)` de forma assíncrona à janela ativa sem esperar resposta síncrona.
    let fg = unsafe { GetForegroundWindow() };
    if fg.is_invalid() {
        return Err("no_foreground_window");
    }
    unsafe { PostMessageW(Some(fg), WM_SYSCOMMAND, WPARAM(SC_MONITORPOWER as usize), LPARAM(2)) }
        .map_err(|_| "win32_monitor_power_failed")
}

/// Sintetiza efeito sonoro WAV PCM 16-bit em memória e reproduz no dispositivo padrão sem arquivos no disco.
#[cfg(windows)]
pub(crate) fn play_soundboard_cue(cue_id: &str) -> Result<&'static str, &'static str> {
    let notes: &[(f32, u32)] = match cue_id.trim().to_ascii_lowercase().as_str() {
        "chime" => &[(880.0, 95), (1318.5, 160)],
        "bell" => &[(1046.5, 120), (1567.98, 220)],
        "alert" => &[(660.0, 90), (440.0, 90), (660.0, 110)],
        "fanfare" => &[(523.25, 85), (659.25, 85), (783.99, 85), (1046.5, 190)],
        "click" => &[(1420.0, 35)],
        "success" => &[(587.33, 80), (880.0, 170)],
        _ => return Err("unknown_soundboard_cue"),
    };
    let label = match cue_id.trim().to_ascii_lowercase().as_str() {
        "chime" => "Som: Sino suave",
        "bell" => "Som: Foco / Campainha",
        "alert" => "Som: Alerta",
        "fanfare" => "Som: Conquista",
        "click" => "Som: Clique tátil",
        _ => "Som: Confirmação",
    };
    let wav = build_pcm_wav_bytes(notes);
    let _ = std::thread::Builder::new()
        .name("tokibi-soundboard-cue".to_owned())
        .spawn(move || {
            // SAFETY: `wav` permanece vivo nesta thread durante todo `SND_SYNC` até `PlaySoundW` retornar.
            unsafe {
                let _ = PlaySoundW(
                    PCWSTR(wav.as_ptr() as *const u16),
                    None,
                    SND_MEMORY | SND_NODEFAULT | SND_SYNC,
                );
            }
        });
    Ok(label)
}

#[cfg(not(windows))]
pub(crate) fn play_soundboard_cue(_cue_id: &str) -> Result<&'static str, &'static str> {
    Err("soundboard_windows_only")
}

/// Gera bytes de onda senoidal suavizada em formato WAV RIFF 22.05 kHz mono 16-bit alinhado a 2 bytes.
pub(crate) fn build_pcm_wav_bytes(notes: &[(f32, u32)]) -> Vec<u8> {
    let sample_rate = 22_050u32;
    let total_samples: usize = notes
        .iter()
        .map(|(_, ms)| ((sample_rate as usize) * (*ms as usize)) / 1_000)
        .sum();
    let data_bytes = (total_samples * 2) as u32;
    let riff_size = 36u32.saturating_add(data_bytes);
    let mut buf = Vec::with_capacity(44 + data_bytes as usize);
    buf.extend_from_slice(b"RIFF");
    buf.extend_from_slice(&riff_size.to_le_bytes());
    buf.extend_from_slice(b"WAVEfmt ");
    buf.extend_from_slice(&16u32.to_le_bytes()); // PCM chunk
    buf.extend_from_slice(&1u16.to_le_bytes()); // PCM format
    buf.extend_from_slice(&1u16.to_le_bytes()); // mono
    buf.extend_from_slice(&sample_rate.to_le_bytes());
    buf.extend_from_slice(&(sample_rate * 2).to_le_bytes());
    buf.extend_from_slice(&2u16.to_le_bytes());
    buf.extend_from_slice(&16u16.to_le_bytes());
    buf.extend_from_slice(b"data");
    buf.extend_from_slice(&data_bytes.to_le_bytes());

    // Sintetiza cada nota com ataque curto e decaimento exponencial suave evitando estalos.
    for &(freq_hz, ms) in notes {
        let count = ((sample_rate as usize) * (ms as usize)) / 1_000;
        for i in 0..count {
            let t = i as f32 / sample_rate as f32;
            let prog = i as f32 / count.max(1) as f32;
            let attack = (i as f32 / 90.0).min(1.0);
            let decay = (1.0 - prog).powf(1.4);
            let amp = (2.0 * std::f32::consts::PI * freq_hz * t).sin() * attack * decay * 9_500.0;
            let sample = amp.clamp(-32_767.0, 32_767.0) as i16;
            buf.extend_from_slice(&sample.to_le_bytes());
        }
    }
    buf
}

/// Abre URL segura validada (`https://` ou `http://`) no navegador padrão Windows sem invocar shell.
#[cfg(windows)]
pub(crate) fn open_validated_external_url(raw_url: &str) -> Result<(), &'static str> {
    let clean = validate_safe_shortcut_url(raw_url)?;
    if clean.to_ascii_lowercase().starts_with("tokibi://") {
        return Err("internal_tokibi_route");
    }
    open_in_browser(&clean)
}

/// Abre o endereço de uma reunião, que costuma passar do limite dos atalhos.
///
/// # Parâmetros
/// - `url`: endereço escolhido por `meeting_link`, que só aceita `https` e serviços conhecidos (entrada).
#[cfg(windows)]
pub(crate) fn open_meeting_url(url: &str) -> Result<(), &'static str> {
    match tokibi_core::calendar_feeds::meeting_link(url) {
        Some(clean) if clean == url => open_in_browser(&clean),
        _ => Err("event_link_missing"),
    }
}

/// Abre a página em que a pessoa autoriza o Tokibi no Spotify, no Google, na Microsoft ou no GitHub, entra no Plex ou
/// copia o endereço da agenda.
///
/// # Parâmetros
/// - `url`: endereço montado pelo próprio Tokibi (entrada).
#[cfg(windows)]
pub(crate) fn open_account_page(url: &str) -> Result<(), &'static str> {
    let known = [
        "https://accounts.spotify.com/authorize?",
        "https://app.plex.tv/auth#?",
        "https://accounts.google.com/o/oauth2/v2/auth?",
        "https://login.microsoftonline.com/common/oauth2/v2.0/authorize?",
        "https://github.com/login/device",
        "https://calendar.google.com/calendar/u/0/r/settings",
        "https://outlook.live.com/calendar/0/options/calendar/SharedCalendars",
    ]
    .iter()
    .any(|start| url.starts_with(start));
    if known && url.bytes().all(|b| b.is_ascii_graphic() && b != b'"') { open_in_browser(url) } else { Err("account_page_invalid") }
}

/// Abre um aplicativo do menu Iniciar.
///
/// # Parâmetros
/// - `target`: `shell:AppsFolder\\...` montado com um código que o próprio Windows listou (entrada).
#[cfg(windows)]
pub(crate) fn open_start_app(target: &str) -> Result<(), &'static str> {
    if target.starts_with("shell:AppsFolder\\") { open_in_browser(target).map_err(|_| "app_open_failed") } else { Err("app_missing") }
}

/// Entrega ao Windows um endereço já conferido, sem invocar um interpretador de comandos.
#[cfg(windows)]
fn open_in_browser(clean: &str) -> Result<(), &'static str> {
    let op_w: Vec<u16> = "open".encode_utf16().chain(std::iter::once(0)).collect();
    let url_w: Vec<u16> = clean.encode_utf16().chain(std::iter::once(0)).collect();
    // SAFETY: strings terminadas em NUL válidas durante `ShellExecuteW` síncrono.
    let res = unsafe {
        ShellExecuteW(
            None,
            PCWSTR(op_w.as_ptr()),
            PCWSTR(url_w.as_ptr()),
            PCWSTR::null(),
            PCWSTR::null(),
            SW_SHOWNORMAL,
        )
    };
    if (res.0 as isize) > 32 {
        Ok(())
    } else {
        Err("win32_shell_execute_url_failed")
    }
}

/// Inicia um programa do menu Iniciar (`app:código`) ou da permit-list de `GadgetsShortcutV1`, sem invocar shell.
#[cfg(windows)]
pub(crate) fn launch_allowlisted_shortcut_program(
    sc: &GadgetsShortcutV1,
) -> Result<(), &'static str> {
    if sc.action != GadgetsShortcutActionV1::Program {
        return Err("invalid_program_shortcut_kind");
    }
    // Um programa escolhido na lista deste PC abre pelo menu Iniciar, sem argumentos nem pasta.
    if let Some(code) = start_app_code(&sc.target) {
        return open_start_app(&format!(r"shell:AppsFolder\{code}"));
    }
    let canonical = validate_allowlisted_program_target(&sc.target)?;
    let (clean_args, clean_cwd) = validate_safe_shortcut_args_and_cwd(&sc.args, &sc.cwd)?;
    let executable = resolve_allowlisted_binary_path(&canonical);
    let mut cmd = Command::new(executable);
    if !clean_args.is_empty() {
        for part in clean_args.split_whitespace().take(6) {
            cmd.arg(part);
        }
    }
    if !clean_cwd.is_empty() {
        let p = PathBuf::from(&clean_cwd);
        if p.is_dir() {
            cmd.current_dir(p);
        }
    }
    if matches!(canonical.as_str(), "code" | "code.exe") {
        cmd.creation_flags(CREATE_NO_WINDOW_FLAG);
    }
    cmd.spawn().map_err(|_| "program_launch_failed")?;
    Ok(())
}

/// Resolve binários desktop conhecidos como VS Code diretamente sem envolver `cmd.exe`.
#[cfg(windows)]
fn resolve_allowlisted_binary_path(canonical: &str) -> String {
    if canonical == "code" || canonical == "code.exe" {
        if let Ok(local) = std::env::var("LOCALAPPDATA") {
            let candidate = PathBuf::from(local)
                .join("Programs")
                .join("Microsoft VS Code")
                .join("Code.exe");
            if candidate.is_file() {
                return candidate.to_string_lossy().into_owned();
            }
        }
        return "Code.exe".to_owned();
    }
    canonical.to_owned()
}

/// Executor isolado de tarefas e servidores allowlisted locais para os widgets `task-runner` e `dev-servers`.
#[derive(Clone)]
pub(crate) struct DevTaskManager {
    inner: Arc<Mutex<Vec<GadgetsDeckTaskStatusV1>>>,
}

impl DevTaskManager {
    /// Inicializa o catálogo fechado de tarefas de desenvolvimento e servidores monitorados no Tokibi.
    pub(crate) fn new() -> Self {
        let initial = vec![
            GadgetsDeckTaskStatusV1 {
                id: "tokibi_core_test".to_owned(),
                label: "Testes do Core".to_owned(),
                kind: "task".to_owned(),
                status: "idle".to_owned(),
                summary: "cargo test em crates/tokibi-core".to_owned(),
                port: None,
                active: false,
            },
            GadgetsDeckTaskStatusV1 {
                id: "tokibi_contracts_check".to_owned(),
                label: "Contratos".to_owned(),
                kind: "task".to_owned(),
                status: "idle".to_owned(),
                summary: "cargo check -p tokibi-contracts".to_owned(),
                port: None,
                active: false,
            },
            GadgetsDeckTaskStatusV1 {
                id: "tokibi_frontend_check".to_owned(),
                label: "Tipos da interface".to_owned(),
                kind: "task".to_owned(),
                status: "idle".to_owned(),
                summary: "tsc --noEmit em apps/windows".to_owned(),
                port: None,
                active: false,
            },
            GadgetsDeckTaskStatusV1 {
                id: "tokibi_mobile_bundle".to_owned(),
                label: "Bundle do Companion".to_owned(),
                kind: "task".to_owned(),
                status: "idle".to_owned(),
                summary: "node apps/mobile/build-mobile.mjs".to_owned(),
                port: None,
                active: false,
            },
            GadgetsDeckTaskStatusV1 {
                id: "tokibi_hub_http".to_owned(),
                label: "Neste PC e por cabo USB".to_owned(),
                kind: "server".to_owned(),
                status: "running".to_owned(),
                summary: "127.0.0.1".to_owned(),
                port: Some(9475),
                active: true,
            },
            GadgetsDeckTaskStatusV1 {
                id: "tokibi_hub_lan".to_owned(),
                label: "Rede local (HTTPS)".to_owned(),
                kind: "server".to_owned(),
                status: "idle".to_owned(),
                summary: "Desligada".to_owned(),
                port: Some(9476),
                active: false,
            },
        ];
        Self {
            inner: Arc::new(Mutex::new(initial)),
        }
    }

    /// Atualiza status ao vivo dos dois servidores internos do Hub (Loopback e LAN TLS) sem spawnar processos extras.
    pub(crate) fn sync_server_statuses(
        &self,
        loopback_active: bool,
        loopback_port: u16,
        lan_active: bool,
        lan_port: u16,
        lan_host_ip: &str,
    ) {
        let mut guard = match self.inner.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        for item in guard.iter_mut() {
            if item.id == "tokibi_hub_http" {
                item.active = loopback_active;
                item.port = Some(loopback_port);
                item.status = if loopback_active {
                    "running".to_owned()
                } else {
                    "idle".to_owned()
                };
                item.summary = if loopback_active {
                    format!("127.0.0.1:{loopback_port}")
                } else {
                    "Desligado".to_owned()
                };
            } else if item.id == "tokibi_hub_lan" {
                item.active = lan_active;
                item.port = Some(lan_port);
                item.status = if lan_active {
                    "running".to_owned()
                } else {
                    "idle".to_owned()
                };
                item.summary = if lan_active {
                    format!("{lan_host_ip}:{lan_port}")
                } else {
                    "Desligada".to_owned()
                };
            }
        }
    }

    /// Retorna fotografia atual de todas as tarefas e servidores monitorados.
    pub(crate) fn snapshot(&self) -> Vec<GadgetsDeckTaskStatusV1> {
        match self.inner.lock() {
            Ok(g) => g.clone(),
            Err(p) => p.into_inner().clone(),
        }
    }

    /// Dispara uma tarefa allowlisted em thread separada sem shell e atualiza estado em memória após término.
    #[cfg(windows)]
    pub(crate) fn trigger_task<F>(&self, task_id: &str, on_update: F) -> Result<&'static str, &'static str>
    where
        F: Fn() + Send + 'static,
    {
        let clean_id = task_id.trim();
        let (program, args): (&str, Vec<&str>) = match clean_id {
            "tokibi_core_test" => (
                "cargo.exe",
                vec!["test", "--locked", "--offline", "--manifest-path", "crates/tokibi-core/Cargo.toml"],
            ),
            "tokibi_contracts_check" => (
                "cargo.exe",
                // Os contratos são conferidos pelo lockfile do Core, o único versionado em `crates`.
                vec![
                    "check", "--locked", "--offline", "--manifest-path", "crates/tokibi-core/Cargo.toml", "-p", "tokibi-contracts",
                ],
            ),
            "tokibi_frontend_check" => (
                "node.exe",
                vec!["apps/windows/node_modules/typescript/bin/tsc", "--noEmit", "-p", "apps/windows"],
            ),
            "tokibi_mobile_bundle" => ("node.exe", vec!["apps/mobile/build-mobile.mjs"]),
            _ => return Err("unknown_dev_task_id"),
        };

        let root = detect_tokibi_workspace_root().ok_or("workspace_root_not_found")?;
        {
            let mut guard = match self.inner.lock() {
                Ok(g) => g,
                Err(p) => p.into_inner(),
            };
            let Some(entry) = guard.iter_mut().find(|t| t.id == clean_id) else {
                return Err("unknown_dev_task_id");
            };
            if entry.active {
                return Ok("Tarefa já em execução");
            }
            entry.active = true;
            entry.status = "running".to_owned();
            entry.summary = "Executando...".to_owned();
        }
        on_update();

        let shared = Arc::clone(&self.inner);
        let tid_owned = clean_id.to_owned();
        let args_owned: Vec<String> = args.into_iter().map(str::to_owned).collect();
        let prog_owned = program.to_owned();
        let _ = std::thread::Builder::new()
            .name("tokibi-deck-task".to_owned())
            .spawn(move || {
                let started = Instant::now();
                let mut cmd = Command::new(&prog_owned);
                cmd.args(&args_owned)
                    .current_dir(&root)
                    .creation_flags(CREATE_NO_WINDOW_FLAG);
                let res = cmd.output();
                let elapsed_ms = started.elapsed().as_millis();
                let (status, summary) = match res {
                    Ok(out) if out.status.success() => {
                        ("succeeded".to_owned(), format!("Passou em {} s", elapsed_ms.div_ceil(1000)))
                    }
                    Ok(out) => (
                        "failed".to_owned(),
                        out.status.code().map_or_else(|| "Interrompida".to_owned(), |code| format!("Falhou com código {code}")),
                    ),
                    Err(_) => ("failed".to_owned(), "Ferramenta não encontrada".to_owned()),
                };
                {
                    let mut guard = match shared.lock() {
                        Ok(g) => g,
                        Err(p) => p.into_inner(),
                    };
                    if let Some(entry) = guard.iter_mut().find(|t| t.id == tid_owned) {
                        entry.active = false;
                        entry.status = status;
                        entry.summary = summary;
                    }
                }
                on_update();
            });
        Ok("Tarefa iniciada")
    }

    #[cfg(not(windows))]
    pub(crate) fn trigger_task<F>(&self, _task_id: &str, _on_update: F) -> Result<&'static str, &'static str>
    where
        F: Fn() + Send + 'static,
    {
        Err("windows_only_action")
    }
}

/// Descobre a raiz do workspace Tokibi subindo no máximo `5` diretórios a partir do cwd ou exe sem seguir UNC.
#[cfg(windows)]
fn detect_tokibi_workspace_root() -> Option<PathBuf> {
    let mut seeds = Vec::new();
    if let Ok(cwd) = std::env::current_dir() {
        seeds.push(cwd);
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(p) = exe.parent() {
            seeds.push(p.to_path_buf());
        }
    }
    for seed in seeds {
        let mut cur = Some(seed.as_path());
        // Sobe até 8 níveis buscando as pastas do repositório, que não tem `Cargo.toml` na raiz.
        for _ in 0..8 {
            let Some(dir) = cur else {
                break;
            };
            if dir.join("apps").join("windows").join("package.json").is_file()
                && dir.join("crates").join("tokibi-core").join("Cargo.toml").is_file()
            {
                return Some(dir.to_path_buf());
            }
            cur = dir.parent();
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sintetizador_wav_soundboard_produz_cabecalho_riff_valido() {
        let bytes = build_pcm_wav_bytes(&[(880.0, 50), (1320.0, 50)]);
        assert_eq!(&bytes[0..4], b"RIFF");
        assert_eq!(&bytes[8..12], b"WAVE");
        assert!(bytes.len() > 44);
    }
}
