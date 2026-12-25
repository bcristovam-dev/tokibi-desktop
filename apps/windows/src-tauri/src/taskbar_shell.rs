//! Recorta as superfícies do Explorer para manter os botões reais sobre o visual do Tokibi.

use std::{
    collections::HashMap,
    env,
    ffi::c_void,
    fs,
    io::{self, BufRead, BufReader, Write},
    mem::{size_of, transmute},
    os::windows::{ffi::OsStrExt, fs::MetadataExt, process::CommandExt},
    path::{Path, PathBuf},
    process::{ChildStdin, Command, Stdio},
    ptr::{null, null_mut},
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc, Arc, Mutex,
    },
    thread,
    time::{Duration, Instant},
};

use serde::{Deserialize, Serialize};
use windows::Win32::{
    Foundation::HWND as AutomationHwnd,
    System::Com::{
        CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_INPROC_SERVER,
        COINIT_MULTITHREADED,
    },
    UI::Accessibility::{
        CUIAutomation, IUIAutomation, IUIAutomationElement, TreeScope_Descendants,
        UIA_ButtonControlTypeId, UIA_ComboBoxControlTypeId, UIA_EditControlTypeId,
        UIA_ListItemControlTypeId, UIA_MenuItemControlTypeId, UIA_TextControlTypeId,
    },
};
use windows_sys::Win32::{
    Foundation::{CloseHandle, GetLastError, ERROR_ALREADY_EXISTS, HANDLE, HWND, RECT},
    Graphics::Gdi::{
        CombineRgn, CreateRectRgn, DeleteObject, EqualRgn, GetMonitorInfoW, GetRgnBox, GetWindowRgn,
        MonitorFromWindow, OffsetRgn, SetWindowRgn, HRGN, MONITORINFO, MONITOR_DEFAULTTOPRIMARY, NULLREGION, RGN_AND,
        RGN_COPY, RGN_DIFF, RGN_OR,
    },
    System::Threading::{CreateMutexW, CREATE_NO_WINDOW},
    UI::{
            Shell::{SHAppBarMessage, ABM_GETSTATE, ABS_AUTOHIDE, APPBARDATA},
        HiDpi::{SetThreadDpiAwarenessContext, DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2},
        WindowsAndMessaging::{
            FindWindowExW, FindWindowW, GetShellWindow, GetWindowRect, GetWindowThreadProcessId,
            IsWindowVisible, SetProcessDPIAware,
        },
    },
};

const HELPER_ARG: &str = "--taskbar-shell-session";
const WCA_ACCENT_POLICY: i32 = 19;
const ACCENT_ENABLE_TRANSPARENTGRADIENT: i32 = 2;
const DEFAULT_TRAY_ACCENT_FLAGS: u32 = 0x13;
const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x0400;
const LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR: u32 = 0x0100;
const LOAD_LIBRARY_SEARCH_SYSTEM32: u32 = 0x0800;
const TAP_DLL_NAME: &str = "Tokibi.TaskbarTap.V8.dll";

#[repr(C)]
#[derive(Clone, Copy, Default)]
/// Política de composição DWM aplicada temporariamente à `Shell_TrayWnd`.
struct AccentPolicy {
    /// Estado de composição do DWM (ex.: `0` desativado ou `2` transparente).
    accent_state: i32,
    /// Flags de acabamento e borda consumidos pela API interna do compositor.
    accent_flags: u32,
    /// Cor ABGR associada ao acento; zerada para transparência neutra.
    gradient_color: u32,
    /// Identificador de animação da transição do acento.
    animation_id: i32,
}

#[repr(C)]
/// Pacote passado a `GetWindowCompositionAttribute` / `SetWindowCompositionAttribute`.
struct WindowCompositionAttrData {
    /// Código do atributo consultado ou aplicado (como `WCA_ACCENT_POLICY`).
    attribute: i32,
    /// Ponteiro bruto para a estrutura do atributo na memória do auxiliar.
    data: *mut c_void,
    /// Tamanho em bytes da estrutura apontada por `data`.
    size_of_data: usize,
}

#[link(name = "kernel32")]
extern "system" {
    fn FreeLibrary(h_lib_module: *mut c_void) -> i32;
    fn GetModuleHandleW(lp_module_name: *const u16) -> *mut c_void;
    fn GetProcAddress(h_module: *mut c_void, lp_proc_name: *const u8) -> *const c_void;
    fn LoadLibraryExW(
        lp_lib_file_name: *const u16,
        h_file: *mut c_void,
        dw_flags: u32,
    ) -> *mut c_void;
}

type WindowCompAttrFn = unsafe extern "system" fn(HWND, *mut WindowCompositionAttrData) -> i32;
type TapActivateFn = unsafe extern "system" fn(u32, i32, i32, i32, i32, *mut HANDLE) -> i32;
type TapUpdateSplitFn = unsafe extern "system" fn(HANDLE, i32, i32) -> i32;
type TapDeactivateFn = unsafe extern "system" fn(HANDLE);

/// Verifica que o caminho da DLL e sua pasta pai são reais e não usam link simbólico ou junction.
///
/// # Parâmetros
/// - `path`: caminho absoluto candidato da DLL nativa do TAP XAML.
///
/// # Retorno
/// `true` somente quando o arquivo regular e seu diretório pai não possuem `REPARSE_POINT`.
fn is_safe_tap_file(path: &Path) -> bool {
    let Ok(file_meta) = fs::symlink_metadata(path) else {
        return false;
    };
    if !file_meta.is_file() || (file_meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
        return false;
    }
    let Some(parent) = path.parent() else {
        return false;
    };
    fs::symlink_metadata(parent)
        .is_ok_and(|dir_meta| (dir_meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) == 0)
}

/// Localiza a DLL do TAP empacotada junto ao app ou compilada no workspace.
///
/// # Retorno
/// Caminho validado da DLL ou `None` se nenhum artefato confiável existir.
fn tap_dll_path() -> Option<PathBuf> {
    let exe_dir = env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(Path::to_path_buf));
    let bundled_direct = exe_dir
        .as_ref()
        .map(|dir| dir.join("TokibiTaskbarTap").join(TAP_DLL_NAME));
    let bundled_resources = exe_dir.as_ref().map(|dir| {
        dir.join("resources")
            .join("TokibiTaskbarTap")
            .join(TAP_DLL_NAME)
    });
    let debug = cfg!(debug_assertions).then(|| {
        Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap_or_else(|| Path::new(env!("CARGO_MANIFEST_DIR")))
            .join("platform")
            .join("windows")
            .join("TokibiTaskbarTap")
            .join("bin")
            .join(TAP_DLL_NAME)
    });
    [bundled_direct, bundled_resources, debug]
        .into_iter()
        .flatten()
        .find(|candidate| is_safe_tap_file(candidate))
}

/// Mantém a sessão ativa com o TAP XAML dentro do Explorer para ocultar o `BackgroundFill` e dividir ícones.
struct TapSession {
    /// Módulo local carregado no processo auxiliar para chamar `TokibiDeactivateTaskbarTap`.
    module: *mut c_void,
    /// Pipe da sessão; fechá-lo dispara restauração imediata da árvore XAML no Explorer.
    session: HANDLE,
    /// Função exportada que atualiza a divisão dos ícones na sessão ativa.
    update_split: TapUpdateSplitFn,
    /// Função exportada que solicita e aguarda a restauração XAML antes de fechar o pipe.
    deactivate: TapDeactivateFn,
}

impl TapSession {
    /// Conecta ao Explorer validado, oculta `BackgroundFill` e aplica a divisão inicial de ícones.
    ///
    /// # Parâmetros
    /// - `explorer_pid`: PID proprietário da `Shell_TrayWnd`.
    /// - `width`: largura física da barra principal.
    /// - `height`: altura física da barra principal.
    /// - `split`: par `(split_mode, gap_dip)` para separar os ícones quando habilitado.
    ///
    /// # Retorno
    /// Sessão ativa com o TAP XAML ou `None` se a conexão ou a ocultação falhar.
    fn activate(explorer_pid: u32, width: i32, height: i32, split: (i32, i32)) -> Option<Self> {
        let dll_path = tap_dll_path()?;
        let wide_path: Vec<u16> = dll_path.as_os_str().encode_wide().chain([0]).collect();
        unsafe {
            let module = LoadLibraryExW(
                wide_path.as_ptr(),
                null_mut(),
                LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR | LOAD_LIBRARY_SEARCH_SYSTEM32,
            );
            if module.is_null() {
                return None;
            }
            let activate_ptr = GetProcAddress(module, b"TokibiActivateTaskbarTap\0".as_ptr());
            let update_ptr = GetProcAddress(module, b"TokibiUpdateTaskbarSplit\0".as_ptr());
            let deactivate_ptr = GetProcAddress(module, b"TokibiDeactivateTaskbarTap\0".as_ptr());
            if activate_ptr.is_null() || update_ptr.is_null() || deactivate_ptr.is_null() {
                FreeLibrary(module);
                return None;
            }
            let activate = transmute::<*const c_void, TapActivateFn>(activate_ptr);
            let update_split = transmute::<*const c_void, TapUpdateSplitFn>(update_ptr);
            let deactivate = transmute::<*const c_void, TapDeactivateFn>(deactivate_ptr);
            let mut session: HANDLE = null_mut();
            let hr = activate(explorer_pid, width, height, split.0, split.1, &mut session);
            if hr < 0 || session.is_null() {
                FreeLibrary(module);
                return None;
            }
            Some(Self {
                module,
                session,
                update_split,
                deactivate,
            })
        }
    }

    /// Atualiza o modo e a folga da divisão de ícones na sessão TAP já conectada.
    ///
    /// # Parâmetros
    /// - `split_mode`: `0` desativa, `-1` divide ao meio, `1..=4` divide após N ícones.
    /// - `gap_dip`: largura do vão em DIPs.
    ///
    /// # Retorno
    /// `true` quando o Explorer confirmou a atualização sem erro de canal.
    fn set_split(&self, split_mode: i32, gap_dip: i32) -> bool {
        if self.session.is_null() {
            return false;
        }
        unsafe { (self.update_split)(self.session, split_mode, gap_dip) >= 0 }
    }
}

impl Drop for TapSession {
    /// Solicita a restauração do fundo XAML no Explorer e libera a referência local da DLL.
    fn drop(&mut self) {
        unsafe {
            if !self.session.is_null() {
                (self.deactivate)(self.session);
                self.session = null_mut();
            }
            if !self.module.is_null() {
                FreeLibrary(self.module);
                self.module = null_mut();
            }
        }
    }
}

/// Localiza em `user32.dll` uma função opcional de composição de janela pelo nome ASCII.
///
/// # Parâmetros
/// - `name`: nome exportado terminado em nulo (`\0`).
///
/// # Retorno
/// Ponteiro tipado para a função exportada, ou `None` se não estiver disponível.
unsafe fn user32_composition_fn(name: &[u8]) -> Option<WindowCompAttrFn> {
    let module_name: Vec<u16> = "user32.dll".encode_utf16().chain([0]).collect();
    let module = GetModuleHandleW(module_name.as_ptr());
    if module.is_null() {
        return None;
    }
    let proc = GetProcAddress(module, name.as_ptr());
    if proc.is_null() {
        None
    } else {
        Some(transmute::<*const c_void, WindowCompAttrFn>(proc))
    }
}

/// Lê a política de acento atual de `hwnd` para restauração posterior quando disponível.
///
/// # Parâmetros
/// - `hwnd`: janela `Shell_TrayWnd` pertencente ao Explorer validado.
///
/// # Retorno
/// Política atual lida do DWM ou valores padrão quando a consulta não estiver disponível.
unsafe fn read_accent_policy(hwnd: HWND) -> AccentPolicy {
    let mut policy = AccentPolicy::default();
    if let Some(get_attr) = user32_composition_fn(b"GetWindowCompositionAttribute\0") {
        let mut data = WindowCompositionAttrData {
            attribute: WCA_ACCENT_POLICY,
            data: (&mut policy as *mut AccentPolicy).cast(),
            size_of_data: size_of::<AccentPolicy>(),
        };
        if get_attr(hwnd, &mut data) == 0 {
            return AccentPolicy::default();
        }
    }
    policy
}

/// Aplica `policy` à janela `hwnd` somente quando ela ainda pertence a `expected_pid`.
///
/// # Parâmetros
/// - `hwnd`: janela `Shell_TrayWnd` do Explorer.
/// - `expected_pid`: PID do Explorer capturado no início para evitar gravar em outro processo.
/// - `policy`: estado de transparência ou política original a restaurar.
unsafe fn apply_accent_policy(hwnd: HWND, expected_pid: u32, policy: AccentPolicy) {
    let mut pid = 0;
    GetWindowThreadProcessId(hwnd, &mut pid);
    if pid != expected_pid {
        return;
    }
    if let Some(set_attr) = user32_composition_fn(b"SetWindowCompositionAttribute\0") {
        let mut copy = policy;
        let mut data = WindowCompositionAttrData {
            attribute: WCA_ACCENT_POLICY,
            data: (&mut copy as *mut AccentPolicy).cast(),
            size_of_data: size_of::<AccentPolicy>(),
        };
        let _ = set_attr(hwnd, &mut data);
    }
}

/// Faixa física medida no eixo dos ícones. Em barras verticais, os eixos X e Y são trocados.
#[derive(Clone, Deserialize, PartialEq, Serialize)]
pub struct NativeGeometry {
    /// Identificador nativo da barra do Explorer usado para alinhar a ordem Z.
    pub shell_hwnd: isize,
    /// Ilha do Explorer que fica invisível durante o recolhimento.
    pub content_hwnd: isize,
    pub left: i32,
    pub top: i32,
    pub bottom: i32,
    pub top_edge: bool,
    pub vertical: bool,
    pub width: i32,
    pub height: i32,
    /// Controles originais mensurados no host de aplicativos e na bandeja.
    pub controls: Vec<[i32; 2]>,
    /// Posição inicial do HWND de bandeja em relação ao início da barra, em pixels físicos.
    pub tray_offset: i32,
    /// Altura física do HWND de bandeja, usada para criar regiões em coordenadas locais.
    pub tray_height: i32,
    /// Controles da bandeja, relativos ao início de `TrayNotifyWnd`.
    pub tray_controls: Vec<[i32; 2]>,
    /// Limites dos grupos que recebem as molduras visuais do Tokibi.
    pub intervals: Vec<[i32; 2]>,
    /// Retângulo de cada botão de aplicativo (sem a bandeja), para os formatos que desenham um bloco por ícone.
    #[serde(default)]
    pub buttons: Vec<[i32; 2]>,
    /// Fim, relativo ao início da barra, do botão de Widgets do Windows quando ele fica antes dos ícones; 0 se não há.
    #[serde(default)]
    pub left_limit: i32,
}

impl NativeGeometry {
    /// Identifica a borda física para alinhar a janela e validar o recorte do renderer.
    pub fn edge(&self) -> &'static str {
        match (self.vertical, self.top_edge) {
            (false, false) => "bottom",
            (false, true) => "top",
            (true, false) => "right",
            (true, true) => "left",
        }
    }
}

/// Geometria validada do monitor principal e das barras complementares do mesmo Explorer.
#[derive(Clone, Deserialize, PartialEq, Serialize)]
struct TaskbarTopology {
    // Ausente enquanto o Explorer mantém a barra principal recolhida.
    primary: Option<NativeGeometry>,
    secondary: Vec<NativeGeometry>,
    // HWNDs ainda presentes no Explorer, inclusive os de barras recolhidas.
    secondary_windows: Vec<isize>,
}

/// Intervalo mínimo entre consultas locais de geometria ao Explorer.
const GEOMETRY_SAMPLE_INTERVAL: Duration = Duration::from_millis(125);
/// Amostra a posição com maior frequência enquanto o Explorer anima a ocultação.
const AUTO_HIDE_SAMPLE_INTERVAL: Duration = Duration::from_millis(40);
/// Tempo mínimo para aceitar uma medição que possa conter a animação da setinha.
const OVERFLOW_LAYOUT_SETTLE: Duration = Duration::from_millis(400);
/// Intervalo entre as conferências do recorte real quando os controles não mudaram.
const REGION_CHECK_INTERVAL: Duration = Duration::from_secs(1);
/// Diferença, em pixels físicos, aceita entre o recorte de fábrica e a janela.
const REGION_TOLERANCE: i32 = 3;

/// Consulta se o Explorer está configurado para recolher automaticamente suas barras.
fn explorer_auto_hide_enabled() -> bool {
    let mut appbar = APPBARDATA {
        cbSize: size_of::<APPBARDATA>() as u32,
        ..Default::default()
    };
    unsafe { SHAppBarMessage(ABM_GETSTATE, &mut appbar) & ABS_AUTOHIDE as usize != 0 }
}

/// Coloca o eixo de leitura da barra em X. `bounds` é o retângulo físico e `vertical` indica a troca.
fn along_taskbar(bounds: RECT, vertical: bool) -> RECT {
    if vertical {
        RECT { left: bounds.top, top: bounds.left, right: bounds.bottom, bottom: bounds.right }
    } else {
        bounds
    }
}

/// Confirma somente as medições em que um controle da bandeja parece cruzar sua borda.
///
/// # Parâmetros
/// - `applied`: última geometria aplicada à mesma sessão, se existir.
/// - `pending`: medição diferente mais recente e instante em que começou a se repetir.
/// - `next`: nova geometria medida em pixels físicos.
/// - `now`: instante monotônico da medição, usado para confirmar que a mudança persiste.
///
/// Aplicativos novos e mudanças do HWND da bandeja são publicados na primeira medição válida.
fn confirm_control_layout(
    applied: Option<&NativeGeometry>,
    pending: &mut Option<(NativeGeometry, Instant)>,
    next: &NativeGeometry,
    now: Instant,
) -> bool {
    if applied.is_none_or(|current| {
        current == next
            || current.shell_hwnd != next.shell_hwnd
            || current.left != next.left
            || current.top != next.top
            || current.bottom != next.bottom
            || current.top_edge != next.top_edge
            || current.vertical != next.vertical
            || current.width != next.width
            || current.height != next.height
            || current.tray_height != next.tray_height
            || current.tray_offset != next.tray_offset
            || current.tray_controls.first().zip(next.tray_controls.first())
                .is_none_or(|(before, after)| after[0] <= before[0])
            // Durante a animação, a setinha pode aparecer como um grupo estreito antes da bandeja.
            || !next.intervals.iter().any(|&[left, right]| {
                right <= next.tray_offset
                    && right >= next.tray_offset - next.height / 2
                    && left >= next.tray_offset - next.height
            })
    }) {
        *pending = None;
        return true;
    }

    if let Some((candidate, first_seen)) = pending {
        if candidate == next {
            return now.duration_since(*first_seen) >= OVERFLOW_LAYOUT_SETTLE;
        }
    }
    *pending = Some((next.clone(), now));
    false
}

#[cfg(test)]
mod layout_tests {
    use super::*;

    #[test]
    /// Reproduz os recortes transitórios observados ao abrir e fechar os ícones ocultos.
    fn overflow_transition_keeps_the_applied_layout() {
        let now = Instant::now();
        let groups = vec![[1082, 1479], [2314, 2560]];
        let applied = NativeGeometry {
            shell_hwnd: 1,
            content_hwnd: 2,
            left: 0,
            top: 1392,
            bottom: 1440,
            top_edge: false,
            vertical: false,
            width: 2560,
            height: 48,
            controls: groups.clone(),
            tray_offset: 2314,
            tray_height: 48,
            tray_controls: vec![[0, 246]],
            intervals: groups,
            buttons: Vec::new(),
            left_limit: 0,
        };
        let mut pending = None;
        assert!(confirm_control_layout(None, &mut pending, &applied, now));

        // A captura mostra um recorte temporário ao abrir e outro ao fechar o painel.
        for chevron_left in [2303, 2301] {
            let mut transition = applied.clone();
            transition.controls = vec![[1082, 1479], [chevron_left, 2314], [2346, 2560]];
            transition.tray_controls = vec![[32, 246]];
            transition.intervals = transition.controls.clone();
            assert!(!confirm_control_layout(Some(&applied), &mut pending, &transition, now));
            assert!(!confirm_control_layout(
                Some(&applied),
                &mut pending,
                &transition,
                now + Duration::from_millis(280),
            ));
            assert!(confirm_control_layout(
                Some(&applied),
                &mut pending,
                &applied,
                now + Duration::from_millis(315),
            ));
            assert!(pending.is_none());
            assert!(!confirm_control_layout(Some(&applied), &mut pending, &transition, now));
            assert!(confirm_control_layout(
                Some(&applied),
                &mut pending,
                &transition,
                now + OVERFLOW_LAYOUT_SETTLE,
            ));
        }

        let mut opened = applied.clone();
        opened.controls[0] = [1060, 1503];
        opened.intervals = opened.controls.clone();
        assert!(confirm_control_layout(Some(&applied), &mut pending, &opened, now));
        assert!(confirm_control_layout(Some(&opened), &mut pending, &applied, now));

        let mut new_tray_icon = opened.clone();
        new_tray_icon.tray_offset -= 32;
        new_tray_icon.tray_controls = vec![[0, 278]];
        new_tray_icon.controls[1][0] = new_tray_icon.tray_offset;
        new_tray_icon.intervals = new_tray_icon.controls.clone();
        assert!(confirm_control_layout(Some(&opened), &mut pending, &new_tray_icon, now));

        let mut resized = applied.clone();
        resized.width = 1920;
        assert!(confirm_control_layout(Some(&applied), &mut pending, &resized, now));
        assert!(pending.is_none());
    }

    #[test]
    /// Um recorte que esconde meio botão é sobra; beiradas finas e o recorte cheio são aceitos.
    fn leftover_regions_are_recognized() {
        unsafe {
            let row = CreateRectRgn(100, 0, 408, 48);
            let grown = CreateRectRgn(78, 0, 430, 48);
            let full = CreateRectRgn(0, 0, 1920, 48);
            let trimmed = CreateRectRgn(80, 0, 428, 48);
            assert!(region_misses(row, grown));
            assert!(region_misses(row, full));
            assert!(!region_misses(grown, row));
            assert!(!region_misses(full, grown));
            assert!(!region_misses(trimmed, grown));
            for region in [row, grown, full, trimmed] {
                DeleteObject(region);
            }
        }
    }

    #[test]
    fn parse_split_command_validates_bounds() {
        assert_eq!(parse_split_command("R -1 248", 'R'), Some((-1, 248)));
        assert_eq!(parse_split_command("S 4 248\n", 'S'), Some((4, 248)));
        assert_eq!(parse_split_command("S 5 248", 'S'), None);
        assert_eq!(parse_split_command("S -2 248", 'S'), None);
        assert_eq!(parse_split_command("S 2 900", 'S'), None);
        assert_eq!(parse_split_command("X 2 248", 'S'), None);
    }
}

/// Compara o recorte atual de `hwnd` com o recorte proposto em `expected`.
///
/// As duas referências precisam ser válidas durante a chamada. Uma falha de leitura
/// permite que o chamador tente reaplicar o recorte.
pub(crate) unsafe fn window_region_matches(hwnd: HWND, expected: HRGN) -> bool {
    let current = CreateRectRgn(0, 0, 0, 0);
    if current.is_null() {
        return false;
    }
    let matches = GetWindowRgn(hwnd, current) != 0 && EqualRgn(current, expected) != 0;
    DeleteObject(current);
    matches
}

/// Mantém o canal da sessão aberto. O fim do canal dispara a restauração pelo auxiliar.
pub struct Replacement {
    /// Ponta de escrita fechada no descarte para sinalizar restauração imediata ao auxiliar.
    restore_on_drop: Option<ChildStdin>,
    /// Sinaliza quando o auxiliar encerrou e liberou seu mutex após restaurar o Explorer.
    finished: mpsc::Receiver<()>,
    running: Arc<AtomicBool>,
    geometry: Arc<Mutex<Option<TaskbarTopology>>>,
}

impl Replacement {
    /// Inicia o auxiliar e só devolve a sessão após o Explorer aceitar o recorte.
    ///
    /// `on_geometry_changed` avisa o renderer após uma atualização posterior à ativação.
    pub fn start(
        initial_split: (i32, i32),
        on_geometry_changed: impl Fn() + Send + 'static,
    ) -> Result<Self, String> {
        let executable = env::current_exe().map_err(|error| error.to_string())?;
        let mut child = Command::new(executable)
            .arg(HELPER_ARG)
            .creation_flags(CREATE_NO_WINDOW)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|error| error.to_string())?;
        let mut input = child
            .stdin
            .take()
            .ok_or("Canal do auxiliar indisponível.")?;
        let handshake = format!("R {} {}\n", initial_split.0, initial_split.1);
        input
            .write_all(handshake.as_bytes())
            .and_then(|_| input.flush())
            .map_err(|error| error.to_string())?;
        let stdout = child
            .stdout
            .take()
            .ok_or("Resposta do auxiliar indisponível.")?;
        let (sender, receiver) = mpsc::sync_channel(1);
        let (done_tx, finished) = mpsc::sync_channel(1);
        let running = Arc::new(AtomicBool::new(true));
        let child_running = Arc::clone(&running);
        let geometry = Arc::new(Mutex::new(None));
        let child_geometry = Arc::clone(&geometry);
        // Consome as medidas até o auxiliar sair. Apenas a primeira medida libera a ativação.
        thread::spawn(move || {
            let mut first = Some(sender);
            // Lê cada linha JSON publicada pelo auxiliar enquanto a sessão permanecer ativa.
            for line in BufReader::new(stdout).lines().map_while(Result::ok) {
                let Ok(frame) = serde_json::from_str::<TaskbarTopology>(&line) else {
                    break;
                };
                if let Ok(mut current) = child_geometry.lock() {
                    *current = Some(frame);
                }
                if let Some(sender) = first.take() {
                    let _ = sender.send(());
                } else {
                    on_geometry_changed();
                }
            }
            drop(first);
            let _ = child.wait();
            child_running.store(false, Ordering::Release);
            let _ = done_tx.send(());
        });
        // A primeira carga pode conectar mais de uma ilha XAML antes de publicar a topologia.
        match receiver.recv_timeout(Duration::from_secs(10)) {
            Ok(()) => Ok(Self {
                restore_on_drop: Some(input),
                finished,
                running,
                geometry,
            }),
            _ => Err("Não foi possível medir os botões originais da barra do Windows.".into()),
        }
    }

    /// Indica se o auxiliar de `self` ainda mantém o recorte da barra do Explorer.
    pub fn is_running(&self) -> bool {
        self.running.load(Ordering::Acquire)
    }

    /// Devolve uma cópia da última geometria válida recebida pelo canal de `self`.
    pub fn geometry(&self) -> Option<NativeGeometry> {
        self.geometry.lock().ok()?.as_ref()?.primary.clone()
    }

    /// Retorna as barras complementares com recorte ativo no auxiliar.
    pub fn secondary_geometries(&self) -> Vec<NativeGeometry> {
        self.geometry.lock().ok()
            .and_then(|topology| topology.as_ref().map(|item| item.secondary.clone()))
            .unwrap_or_default()
    }

    /// Devolve os identificadores complementares para manter as WebViews enquanto recolhidas.
    pub fn secondary_windows(&self) -> Vec<isize> {
        self.geometry.lock().ok()
            .and_then(|topology| topology.as_ref().map(|item| item.secondary_windows.clone()))
            .unwrap_or_default()
    }

    /// Atualiza em tempo real o modo e a folga de divisão enviados ao processo auxiliar.
    ///
    /// # Parâmetros
    /// - `split`: tupla `(split_mode, gap_dip)` calculada pelas preferências atuais.
    pub fn set_split(&mut self, split: (i32, i32)) {
        if let Some(input) = self.restore_on_drop.as_mut() {
            let line = format!("S {} {}\n", split.0, split.1);
            let _ = input.write_all(line.as_bytes()).and_then(|_| input.flush());
        }
    }
}

impl Drop for Replacement {
    /// Fecha o canal com o auxiliar e aguarda brevemente a restauração antes de liberar o mutex.
    fn drop(&mut self) {
        drop(self.restore_on_drop.take());
        let _ = self.finished.recv_timeout(Duration::from_millis(1500));
    }
}

/// Descreve uma barra do Explorer, suas janelas filhas e seus limites físicos.
struct ShellBar {
    /// A barra principal possui bandeja própria e controla a sessão XAML compartilhada.
    primary: bool,
    /// Janela externa do Explorer que mantém a faixa inferior reservada.
    hwnd: HWND,
    /// Ilha XAML que desenha os botões modernos e a bandeja sobre o fundo do shell.
    content: HWND,
    /// PID validado do Explorer que possui as três superfícies.
    pid: u32,
    /// Retângulo físico da barra principal neste monitor.
    bounds: RECT,
    /// Indica que os ícones são distribuídos ao longo do eixo Y.
    vertical: bool,
    /// Janela nativa que delimita a bandeja principal. É nula nas barras complementares.
    tray: HWND,
    /// Retângulo físico da bandeja nativa, dentro de `bounds`.
    tray_bounds: RECT,
}

/// Guarda a região original de uma janela do Explorer para devolvê-la no fim da sessão.
struct SavedWindowRegion {
    /// Janela cuja região original foi copiada.
    hwnd: HWND,
    /// PID usado para impedir restauração em um Explorer diferente.
    pid: u32,
    /// Região original pertencente ao auxiliar; nula quando a janela não tinha recorte.
    region: HRGN,
}

/// Guarda as regiões originais do Explorer e acompanha as três superfícies recortadas.
struct OriginalRegion {
    /// Orientação original dos recortes e da sessão XAML.
    vertical: bool,
    /// A barra principal usa a política de restauração específica da bandeja.
    primary: bool,
    /// Processo do Explorer capturado no início da sessão.
    pid: u32,
    /// Regiões externas e XAML que serão restauradas ao encerrar a sessão.
    windows: Vec<SavedWindowRegion>,
    /// Sessão com o TAP XAML que oculta `BackgroundFill` e `BackgroundStroke` na ilha XAML.
    tap_session: Option<TapSession>,
    /// Política de acento original de `Shell_TrayWnd`, devolvida no encerramento.
    original_accent: AccentPolicy,
    /// Indica se a sessão alterou a política de acento da `Shell_TrayWnd`.
    accent_changed: bool,
    /// Guarda se houve alterações de região mesmo quando a medição em cache é invalidada.
    regions_changed: bool,
    /// Última divisão de ícones aplicada pela sessão TAP.
    split: (i32, i32),
    /// Última geometria aplicada; evita atualizar regiões sem mudança.
    applied: Option<NativeGeometry>,
    /// Última vez em que o recorte real das janelas foi conferido.
    checked: Instant,
}

/// Copia uma região Win32 sem transferir a propriedade do identificador original.
///
/// # Parâmetros
/// - `source`: região salva que continua pertencendo ao auxiliar durante a cópia.
fn duplicate_region(source: HRGN) -> Option<HRGN> {
    if source.is_null() {
        return None;
    }
    let copy = unsafe { CreateRectRgn(0, 0, 0, 0) };
    if copy.is_null() || unsafe { CombineRgn(copy, source, source, RGN_COPY) } == 0 {
        if !copy.is_null() {
            unsafe { DeleteObject(copy) };
        }
        return None;
    }
    Some(copy)
}

/// Confere se `region`, em coordenadas locais, cabe nas dimensões físicas de `bounds`.
/// Um recorte vazio ou deslocado pode ter ficado preso à orientação anterior do Explorer.
fn region_fits_window(region: HRGN, bounds: RECT) -> bool {
    let mut rect = RECT::default();
    let kind = unsafe { GetRgnBox(region, &mut rect) };
    let width = bounds.right - bounds.left;
    let height = bounds.bottom - bounds.top;
    kind > NULLREGION
        && rect.left >= -2 && rect.top >= -2
        && rect.right <= width + 2 && rect.bottom <= height + 2
        && rect.right > 0 && rect.bottom > 0 && rect.left < width && rect.top < height
}

/// Diz se `region` deixa de fora um pedaço de `area` maior que `REGION_TOLERANCE` nos dois sentidos.
///
/// Serve para reconhecer sobras de uma sessão interrompida: o recorte de fábrica do Explorer cobre a janela inteira.
/// Uma falha de leitura conta como região correta, para não mexer no que não se conhece.
///
/// # Parâmetros
/// - `region`: recorte guardado, em coordenadas locais da janela.
/// - `area`: parte da janela que precisa aparecer.
fn region_misses(region: HRGN, area: HRGN) -> bool {
    let missing = unsafe { CreateRectRgn(0, 0, 0, 0) };
    if missing.is_null() {
        return false;
    }
    let found = unsafe { CombineRgn(missing, area, region, RGN_DIFF) } > NULLREGION;
    // Um pedaço só se sobrepõe à própria cópia deslocada se for mais largo e mais alto que o deslocamento.
    // Medir a caixa em volta juntaria duas beiradas finas, uma em cada ponta, como se fossem uma falta grande.
    let misses = found
        && duplicate_region(missing).is_some_and(|shifted| unsafe {
            let thick = OffsetRgn(shifted, REGION_TOLERANCE, REGION_TOLERANCE) != 0
                && CombineRgn(missing, missing, shifted, RGN_AND) > NULLREGION;
            DeleteObject(shifted);
            thick
        });
    unsafe { DeleteObject(missing) };
    misses
}

/// Restaura a região de `saved` somente se a janela ainda pertencer ao Explorer original.
///
/// # Parâmetros
/// - `saved`: HWND, PID e região copiados no início; a cópia guardada continua pertencendo ao auxiliar.
fn restore_window_region(saved: &SavedWindowRegion) {
    let mut pid = 0;
    unsafe { GetWindowThreadProcessId(saved.hwnd, &mut pid) };
    if pid != saved.pid {
        return;
    }
    let Some(bounds) = window_rect(saved.hwnd) else { return; };
    let region = if saved.region.is_null() || !region_fits_window(saved.region, bounds) {
        // O HWND pode ter girado enquanto a sessão possuía a geometria anterior.
        null_mut()
    } else if let Some(copy) = duplicate_region(saved.region) {
        copy
    } else {
        return;
    };
    unsafe {
        if SetWindowRgn(saved.hwnd, region, 1) == 0 && !region.is_null() {
            DeleteObject(region);
        }
    }
}

impl OriginalRegion {
    /// Reabre a região externa para que o Explorer possa receber o mouse em toda a borda.
    fn restore_reveal_edge(&mut self) {
        if self.applied.take().is_some() {
            restore_window_region(&self.windows[0]);
        }
    }
    /// Copia as regiões das três superfícies do Explorer antes da primeira modificação.
    ///
    /// # Parâmetros
    /// - `bar`: janelas `Shell_TrayWnd` e ilha XAML já validadas para o mesmo processo.
    fn capture(bar: &ShellBar) -> Option<Self> {
        let mut windows = Vec::<SavedWindowRegion>::with_capacity(2);
        let mut repair = Vec::new();
        // A janela externa, a ilha XAML e a bandeja desenham superfícies independentes.
        for (hwnd, bounds) in [
            (bar.hwnd, bar.bounds), (bar.content, bar.bounds), (bar.tray, bar.tray_bounds),
        ].into_iter().filter(|(hwnd, _)| !hwnd.is_null()) {
            let mut region = unsafe { CreateRectRgn(0, 0, 0, 0) };
            if region.is_null() {
                // Libera cópias já capturadas quando a região do próximo HWND falha.
                for saved in windows {
                    if !saved.region.is_null() {
                        unsafe { DeleteObject(saved.region) };
                    }
                }
                return None;
            }
            if unsafe { GetWindowRgn(hwnd, region) } == 0 {
                unsafe { DeleteObject(region) };
                region = null_mut();
            } else if !region_fits_window(region, bounds) {
                unsafe { DeleteObject(region) };
                region = null_mut();
                repair.push(windows.len());
            }
            windows.push(SavedWindowRegion {
                hwnd,
                pid: bar.pid,
                region,
            });
        }
        // Se `Shell_TrayWnd` ou a ilha XAML já chegar com um recorte parcial, ele sobrou de uma sessão
        // interrompida à força. Basta uma das duas: a sessão pode ter morrido no meio da restauração.
        // Guardar essa sobra como original cortaria todo ícone que entrasse depois.
        let width = bar.bounds.right - bar.bounds.left;
        let height = bar.bounds.bottom - bar.bounds.top;
        let full_shell = unsafe { CreateRectRgn(0, 0, width, height) };
        let stale_session = !full_shell.is_null()
            && windows[..2].iter().any(|saved| !saved.region.is_null() && region_misses(saved.region, full_shell));
        if stale_session {
            // Recupera o contorno padrão de cada janela para que o encerramento não congele o corte.
            for saved in &mut windows {
                if !saved.region.is_null() {
                    unsafe { DeleteObject(saved.region) };
                }
                saved.region = null_mut();
            }
            repair = (0..windows.len()).collect();
        }
        if !full_shell.is_null() {
            unsafe { DeleteObject(full_shell) };
        }
        // Reabre as janelas afetadas antes da medição UIA, que depende dos controles nativos visíveis.
        for index in repair {
            restore_window_region(&windows[index]);
        }
        let original_accent = unsafe { read_accent_policy(bar.hwnd) };
        Some(Self {
            vertical: bar.vertical,
            primary: bar.primary,
            pid: bar.pid,
            windows,
            tap_session: None,
            original_accent,
            accent_changed: false,
            regions_changed: false,
            split: (0, 0),
            applied: None,
            checked: Instant::now(),
        })
    }

    /// Recorta a faixa XAML mantendo tanto os botões de aplicativos quanto a bandeja reais.
    ///
    /// # Parâmetros
    /// - `next`: intervalos físicos do host de aplicativos e da bandeja nesta tela.
    /// - `split`: configuração `(split_mode, gap_dip)` desejada pela barra do Tokibi.
    /// - `primary`: indica se a barra é dona da sessão compartilhada que trata o fundo XAML.
    fn retain_controls(&mut self, next: &NativeGeometry, split: (i32, i32), primary: bool) -> bool {
        // Sem mudança nos controles, confere o recorte real uma vez por segundo: ele pode ter sido trocado por fora.
        if self.applied.as_ref() == Some(next)
            && (!primary || self.tap_session.is_some())
            && self.split == split
            && self.checked.elapsed() < REGION_CHECK_INTERVAL
        {
            return true;
        }
        if primary && self.tap_session.is_none() {
            let (width, height) = if next.vertical { (next.height, next.width) } else { (next.width, next.height) };
            let Some(tap) = TapSession::activate(self.pid, width, height, split) else {
                return false;
            };
            self.tap_session = Some(tap);
            self.split = split;
        } else if self.split != split {
            if let Some(tap) = self.tap_session.as_ref() {
                let _ = tap.set_split(split.0, split.1);
            }
            self.split = split;
            self.applied = None;
        }
        // No Windows 11, `DesktopWindowContentBridge` renderiza e recebe entrada tanto dos apps
        // quanto da bandeja; restringi-lo a `app_controls` apagava toda a bandeja da tela.
        let retained = [
            &next.controls[..],
            &next.controls[..],
            &next.tray_controls[..],
        ];
        let heights = [next.height, next.height, next.tray_height];
        let mut regions = Vec::<HRGN>::with_capacity(self.windows.len());
        // Prepara os três recortes antes de passá-los ao Explorer, evitando aplicação parcial.
        for (index, (saved, intervals)) in self.windows.iter_mut().zip(retained).enumerate() {
            let region = unsafe { CreateRectRgn(0, 0, 0, 0) };
            if region.is_null() {
                // Descarta os recortes preparados antes da falha de alocação.
                for pending in regions {
                    unsafe { DeleteObject(pending) };
                }
                return false;
            }
            let mut valid = true;
            unsafe {
                // Mantém cada área interativa sem expor o fundo vazio da ilha XAML.
                for &[left, right] in intervals {
                    let part = if next.vertical {
                        CreateRectRgn(0, left, heights[index], right)
                    } else {
                        CreateRectRgn(left, 0, right, heights[index])
                    };
                    if part.is_null() {
                        valid = false;
                        break;
                    }
                    let merged = CombineRgn(region, region, part, RGN_OR);
                    DeleteObject(part);
                    if merged == 0 {
                        valid = false;
                        break;
                    }
                }
                // O recorte original nunca esconde um controle visível. Se esconde, é sobra de outra sessão.
                if valid && !saved.region.is_null() && region_misses(saved.region, region) {
                    DeleteObject(saved.region);
                    saved.region = null_mut();
                }
                if valid && !saved.region.is_null() {
                    valid = CombineRgn(region, region, saved.region, RGN_AND) > NULLREGION;
                }
            }
            if !valid {
                unsafe { DeleteObject(region) };
                // Descarta os recortes preparados antes da falha ao combiná-los.
                for pending in regions {
                    unsafe { DeleteObject(pending) };
                }
                return false;
            }
            regions.push(region);
        }
        // Evita redesenhar janelas cujo recorte já está correto e restaura a sessão se a aplicação falhar.
        for index in 0..self.windows.len() {
            let saved = &self.windows[index];
            if unsafe { window_region_matches(saved.hwnd, regions[index]) } {
                unsafe { DeleteObject(regions[index]) };
                regions[index] = null_mut();
                continue;
            }
            if unsafe { SetWindowRgn(saved.hwnd, regions[index], 1) } == 0 {
                unsafe { DeleteObject(regions[index]) };
                regions[index] = null_mut();
                // Libera regiões ainda não transferidas para o Explorer.
                for pending in &mut regions {
                    if !pending.is_null() {
                        unsafe { DeleteObject(*pending) };
                        *pending = null_mut();
                    }
                }
                // Se uma chamada falhou, restaura todas as janelas e evita um recorte parcial.
                for original in &self.windows {
                    restore_window_region(original);
                }
                self.applied = None;
                return false;
            }
            regions[index] = null_mut();
            self.regions_changed = true;
        }
        if !self.accent_changed {
            unsafe {
                apply_accent_policy(
                    self.windows[0].hwnd,
                    self.pid,
                    AccentPolicy {
                        accent_state: ACCENT_ENABLE_TRANSPARENTGRADIENT,
                        accent_flags: 2,
                        gradient_color: 0,
                        animation_id: 0,
                    },
                );
            }
            self.accent_changed = true;
        }
        self.applied = Some(next.clone());
        self.checked = Instant::now();
        true
    }
}

impl Drop for OriginalRegion {
    /// Devolve o fundo XAML, a política DWM e as regiões originais ao Explorer capturado.
    fn drop(&mut self) {
        drop(self.tap_session.take());
        if self.accent_changed {
            if let Some(shell) = self.windows.first() {
                unsafe {
                    let restore_policy = if self.primary && self.original_accent.accent_state == 0 {
                        AccentPolicy {
                            accent_state: ACCENT_ENABLE_TRANSPARENTGRADIENT,
                            accent_flags: DEFAULT_TRAY_ACCENT_FLAGS,
                            gradient_color: 0,
                            animation_id: 0,
                        }
                    } else {
                        self.original_accent
                    };
                    apply_accent_policy(shell.hwnd, self.pid, restore_policy);
                }
            }
        }
        if self.regions_changed {
            // Restaura somente quando a sessão realmente alterou as janelas.
            for saved in &self.windows {
                restore_window_region(saved);
            }
        }
        // Libera as cópias locais; as janelas receberam duplicatas para restauração.
        for saved in &self.windows {
            if !saved.region.is_null() {
                unsafe { DeleteObject(saved.region) };
            }
        }
    }
}

/// Une controles próximos sem incluir os espaços livres entre os grupos da barra.
///
/// # Parâmetros
/// - `intervals`: limites físicos horizontais que serão ordenados e consolidados.
/// - `max_gap`: distância máxima em pixels físicos tolerada entre dois controles contíguos.
///
/// # Retorno
/// Intervalos ordenados; controles separados por até `max_gap` pixels compartilham um recorte.
fn merge_intervals(mut intervals: Vec<[i32; 2]>, max_gap: i32) -> Vec<[i32; 2]> {
    intervals.sort_unstable();
    let mut merged = Vec::<[i32; 2]>::new();
    // Combina retângulos vizinhos para manter uma entrada contínua ao redor de ícones próximos.
    for [left, right] in intervals {
        if let Some(last) = merged.last_mut().filter(|last| left <= last[1] + max_gap) {
            last[1] = last[1].max(right);
        } else {
            merged.push([left, right]);
        }
    }
    merged
}

/// Verifica se o controle UIA é o botão de Widgets/Clima do Windows para excluí-lo do visual.
///
/// # Parâmetros
/// - `element`: elemento UIA da árvore da barra; lê apenas classe e ID fixo de sistema quando `ToggleButton`.
fn is_windows_widgets_button(element: &IUIAutomationElement) -> bool {
    let Ok(class_name) = (unsafe { element.CurrentClassName() }) else {
        return false;
    };
    if class_name != "ToggleButton" {
        return false;
    }
    unsafe { element.CurrentAutomationId() }
        .is_ok_and(|automation_id| automation_id == "WidgetsButton")
}

/// Mede os controles originais do host e da bandeja sem coletar nomes ou títulos.
///
/// # Parâmetros
/// - `automation`: API de acessibilidade criada pelo auxiliar para ler somente tipo e retângulo.
/// - `bar`: janelas e coordenadas já validadas para o Explorer do monitor principal.
///
/// # Retorno
/// Geometria em pixels físicos ou `None` se a UIA não expuser os dois grupos com segurança.
fn native_geometry(automation: &IUIAutomation, bar: &ShellBar) -> Option<NativeGeometry> {
    let bounds = along_taskbar(bar.bounds, bar.vertical);
    let width = bounds.right - bounds.left;
    let height = bounds.bottom - bounds.top;
    let tray = along_taskbar(bar.tray_bounds, bar.vertical);
    let tray_left = if bar.tray.is_null() { bounds.right } else { tray.left };
    let tray_offset = tray_left - bounds.left;
    let tray_height = tray.bottom - tray.top;
    let mut app_controls = Vec::<[i32; 2]>::new();
    let mut tray_controls_in_bar = Vec::<[i32; 2]>::new();
    let mut widgets_bounds = None::<[i32; 2]>;
    unsafe {
        let root = automation
            .ElementFromHandle(AutomationHwnd(bar.hwnd))
            .ok()?;
        let condition = automation.ControlViewCondition().ok()?;
        let elements = root.FindAll(TreeScope_Descendants, &condition).ok()?;
        let count = elements.Length().ok()?;
        if !(1..=512).contains(&count) {
            return None;
        }
        // Examina os controles acessíveis sem ler nome, aplicativo, estado de mídia ou texto.
        for index in 0..count {
            let Ok(element) = elements.GetElement(index) else { continue; };
            if element
                .CurrentIsOffscreen()
                .ok()
                .is_some_and(|off| off.as_bool())
            {
                continue;
            }
            let Ok(kind) = element.CurrentControlType() else { continue; };
            if ![
                UIA_ButtonControlTypeId,
                UIA_ComboBoxControlTypeId,
                UIA_EditControlTypeId,
                UIA_ListItemControlTypeId,
                UIA_MenuItemControlTypeId,
                UIA_TextControlTypeId,
            ]
            .contains(&kind)
            {
                continue;
            }
            let Ok(rect) = element.CurrentBoundingRectangle() else { continue; };
            let rect = along_taskbar(RECT {
                left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom,
            }, bar.vertical);
            if rect.top < bounds.top - 1
                || rect.bottom > bounds.bottom + 1
                || rect.bottom - rect.top < height / 2
            {
                continue;
            }
            if is_windows_widgets_button(&element) {
                widgets_bounds = Some([rect.left - 1, rect.right + 1]);
                continue;
            }
            if widgets_bounds
                .is_some_and(|[w_left, w_right]| rect.left >= w_left && rect.right <= w_right)
            {
                continue;
            }
            // No Windows 11, os botões XAML (`Taskbar.TaskListButtonAutomationPeer`) ultrapassam
            // a largura estática de `ReBarWindow32`, então medimos toda a faixa até `tray_left`.
            if rect.right > bounds.left && rect.left < tray_left {
                let left = rect.left.max(bounds.left);
                let right = rect.right.min(tray_left);
                if right > left {
                    app_controls.push([left - bounds.left, right - bounds.left]);
                }
            } else if rect.right > tray_left && rect.left < bounds.right {
                let left = rect.left.max(tray_left).max(bounds.left);
                let right = rect.right.min(bounds.right);
                if right > left {
                    tray_controls_in_bar.push([left - bounds.left, right - bounds.left]);
                }
            }
        }
    }
    let group_gap = (height / 2).max(16);
    // Guarda cada botão antes de unir os vizinhos em grupos; repetições exatas saem para não gerar dois blocos no mesmo ícone.
    let mut buttons = app_controls.clone();
    buttons.sort_unstable();
    buttons.dedup();
    let app_controls = merge_intervals(app_controls, group_gap);
    let tray_controls_in_bar = merge_intervals(tray_controls_in_bar, group_gap);
    if app_controls.is_empty() || (bar.primary && (tray_controls_in_bar.is_empty() || tray_height <= 0)) {
        return None;
    }
    let mut intervals = Vec::with_capacity(app_controls.len() + tray_controls_in_bar.len());
    intervals.extend_from_slice(&app_controls);
    intervals.extend_from_slice(&tray_controls_in_bar);
    intervals.sort_unstable();
    let controls = merge_intervals(
        app_controls
            .iter()
            .chain(tray_controls_in_bar.iter())
            .copied()
            .collect(),
        4,
    );
    let tray_controls = tray_controls_in_bar
        .into_iter()
        .map(|[left, right]| [left - tray_offset, right - tray_offset])
        .collect();
    // O botão de Widgets do Windows (clima) à esquerda dos ícones: a faixa livre do Tokibi começa depois dele.
    let first_icon = intervals.first().map_or(0, |interval| interval[0]);
    let left_limit = widgets_bounds
        .map(|[_, right]| right - bounds.left)
        .filter(|&right| right > 0 && right <= first_icon)
        .unwrap_or(0);
    let monitor_handle = unsafe { MonitorFromWindow(bar.hwnd, MONITOR_DEFAULTTOPRIMARY) };
    let mut monitor = MONITORINFO {
        cbSize: size_of::<MONITORINFO>() as u32,
        ..Default::default()
    };
    let top_edge = unsafe { GetMonitorInfoW(monitor_handle, &mut monitor) } != 0
        && (bounds.top - along_taskbar(monitor.rcMonitor, bar.vertical).top).abs() <= 2;
    Some(NativeGeometry {
        shell_hwnd: bar.hwnd as isize,
        content_hwnd: bar.content as isize,
        left: bounds.left,
        top: bounds.top,
        bottom: bounds.bottom,
        top_edge,
        vertical: bar.vertical,
        width,
        height,
        controls,
        tray_offset,
        tray_height,
        tray_controls,
        intervals,
        buttons,
        left_limit,
    })
}

/// Confere se a barra validada `bar` está totalmente exposta em uma borda do monitor.
fn visible_bar(bar: ShellBar) -> Option<ShellBar> {
    let mut monitor = MONITORINFO {
        cbSize: size_of::<MONITORINFO>() as u32,
        ..Default::default()
    };
    let handle = unsafe { MonitorFromWindow(bar.hwnd, MONITOR_DEFAULTTOPRIMARY) };
    if unsafe { GetMonitorInfoW(handle, &mut monitor) } == 0 {
        return None;
    }
    let bounds = along_taskbar(bar.bounds, bar.vertical);
    let screen = along_taskbar(monitor.rcMonitor, bar.vertical);
    if (bounds.left - screen.left).abs() > 2 || (bounds.right - screen.right).abs() > 2
        || ((bounds.bottom - screen.bottom).abs() > 2 && (bounds.top - screen.top).abs() > 2)
    {
        return None;
    }
    Some(bar)
}

/// Localiza a barra, a ilha XAML e a bandeja no mesmo processo Explorer.
fn shell_bar() -> Option<ShellBar> {
    let bar_class: Vec<_> = "Shell_TrayWnd".encode_utf16().chain([0]).collect();
    read_shell_bar(unsafe { FindWindowW(bar_class.as_ptr(), null()) }, true)
}

/// Enumera os HWNDs complementares, inclusive quando a barra está recolhida.
fn secondary_bar_windows() -> Vec<HWND> {
    let class: Vec<_> = "Shell_SecondaryTrayWnd".encode_utf16().chain([0]).collect();
    let mut bars = Vec::new();
    let mut previous = null_mut();
    // Enumera somente janelas de classe conhecida, limitando o trabalho por amostra.
    for _ in 0..32 {
        let hwnd = unsafe { FindWindowExW(null_mut(), previous, class.as_ptr(), null()) };
        if hwnd.is_null() { break; }
        previous = hwnd;
        bars.push(hwnd);
    }
    bars
}

/// Lê a composição do HWND encontrado pelo seletor de classes do Explorer.
/// `bar` é a janela externa. `primary` exige a bandeja completa quando verdadeiro.
fn read_shell_bar(bar: HWND, primary: bool) -> Option<ShellBar> {
    let tray_class: Vec<_> = "TrayNotifyWnd".encode_utf16().chain([0]).collect();
    if bar.is_null() {
        return None;
    }
    let content = child_window(bar, "Windows.UI.Composition.DesktopWindowContentBridge")?;
    let tray = if primary {
        unsafe { FindWindowExW(bar, null_mut(), tray_class.as_ptr(), null()) }
    } else { null_mut() };
    if primary && tray.is_null() {
        return None;
    }
    let shell = unsafe { GetShellWindow() };
    let mut pid = 0;
    let mut shell_pid = 0;
    let mut content_pid = 0;
    let mut tray_pid = 0;
    unsafe {
        GetWindowThreadProcessId(bar, &mut pid);
        GetWindowThreadProcessId(shell, &mut shell_pid);
        GetWindowThreadProcessId(content, &mut content_pid);
        if primary { GetWindowThreadProcessId(tray, &mut tray_pid); }
    }
    if pid == 0 || pid != shell_pid || content_pid != pid || (primary && tray_pid != pid) {
        return None;
    }
    let bounds = window_rect(bar)?;
    let content_bounds = window_rect(content)?;
    let tray_bounds = if primary { window_rect(tray)? } else { RECT::default() };
    let vertical = bounds.bottom - bounds.top > bounds.right - bounds.left;
    let axis_bounds = along_taskbar(bounds, vertical);
    let axis_tray = along_taskbar(tray_bounds, vertical);
    let bar_width = axis_bounds.right - axis_bounds.left;
    if unsafe { IsWindowVisible(content) } == 0
        || content_bounds.left != bounds.left
        || content_bounds.top != bounds.top
        || content_bounds.right != bounds.right
        || content_bounds.bottom != bounds.bottom
        || bar_width < 480
        || !(24..=256).contains(&(axis_bounds.bottom - axis_bounds.top))
        || (primary && (unsafe { IsWindowVisible(tray) } == 0
        || axis_tray.left - axis_bounds.left < bar_width / 3
        || axis_tray.right > axis_bounds.right
        || axis_bounds.right - axis_tray.left < 48
        || (axis_tray.top - axis_bounds.top).abs() > if vertical { 8 } else { 2 }
        || (axis_tray.bottom - axis_bounds.bottom).abs() > if vertical { 8 } else { 2 }))
    {
        return None;
    }
    Some(ShellBar {
        primary,
        hwnd: bar,
        content,
        pid,
        bounds,
        vertical,
        tray_bounds,
        tray,
    })
}

/// Localiza uma janela filha direta pelo nome de classe Win32.
///
/// # Parâmetros
/// - `parent`: HWND da barra do Explorer que contém a janela pesquisada.
/// - `class`: nome de classe exato, usado para distinguir os componentes do shell.
fn child_window(parent: HWND, class: &str) -> Option<HWND> {
    let class: Vec<_> = class.encode_utf16().chain([0]).collect();
    let child = unsafe { FindWindowExW(parent, null_mut(), class.as_ptr(), null()) };
    (!child.is_null()).then_some(child)
}

/// Lê os limites físicos da janela sem movê-la nem alterar sua visibilidade.
///
/// # Parâmetros
/// - `hwnd`: janela do Explorer já validada pelo processo chamador.
fn window_rect(hwnd: HWND) -> Option<RECT> {
    let mut bounds = RECT::default();
    (unsafe { GetWindowRect(hwnd, &mut bounds) } != 0).then_some(bounds)
}

/// Mensagens de controle recebidas pelo processo auxiliar na entrada padrão.
enum HelperMessage {
    Split(i32, i32),
    Exit,
}

/// Faz o parse seguro de uma linha de comando (`R <mode> <gap>` ou `S <mode> <gap>`).
///
/// # Parâmetros
/// - `line`: texto recebido do processo principal pelo canal `stdin`.
/// - `expected_prefix`: letra inicial esperada (`'R'` ou `'S'`).
///
/// # Retorno
/// Tupla `(split_mode, gap_dip)` limitada aos valores permitidos ou `None` para formato inválido.
fn parse_split_command(line: &str, expected_prefix: char) -> Option<(i32, i32)> {
    let mut parts = line.split_whitespace();
    if parts.next()?.chars().next() != Some(expected_prefix) {
        return None;
    }
    let mode = parts.next()?.parse::<i32>().ok()?;
    let gap = parts.next()?.parse::<i32>().ok()?;
    if parts.next().is_some() || !(-1..=4).contains(&mode) || !(0..=400).contains(&gap) {
        return None;
    }
    Some((mode, gap))
}

/// Executa o modo auxiliar somente quando o pai envia o sinal de ativação pelo canal local.
pub fn run_helper_if_requested() -> bool {
    if !env::args_os().nth(1).is_some_and(|arg| arg == HELPER_ARG) {
        return false;
    }
    let mut first_line = String::new();
    let initial_split = {
        let stdin = io::stdin();
        if stdin.read_line(&mut first_line).is_err() {
            return true;
        }
        match parse_split_command(&first_line, 'R') {
            Some(split) => split,
            None => return true,
        }
    };
    // A amostragem e os recortes usam pixels físicos mesmo entre monitores com escalas diferentes.
    unsafe {
        if SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2).is_null() {
            SetProcessDPIAware();
        }
    }
    let name: Vec<_> = "Local\\TokibiDesktop.TaskbarReplacement"
        .encode_utf16()
        .chain([0])
        .collect();
    let mutex = unsafe { CreateMutexW(null(), 1, name.as_ptr()) };
    if !mutex.is_null() {
        if unsafe { GetLastError() } != ERROR_ALREADY_EXISTS {
            // A UI Automation roda apenas no auxiliar e lê geometria, sem ler conteúdo dos controles.
            unsafe {
                if CoInitializeEx(None, COINIT_MULTITHREADED).is_ok() {
                    if let Ok(automation) =
                        CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER)
                    {
                        replace_until_parent_exits(&automation, initial_split);
                    }
                    CoUninitialize();
                }
            }
        }
        unsafe { CloseHandle(mutex) };
    }
    true
}

/// Mantém os controles reais e acompanha a geometria do host de aplicativos do Explorer.
///
/// # Parâmetros
/// - `automation`: sessão COM local usada para consultar somente tipo e limites dos controles.
/// - `initial_split`: configuração inicial `(split_mode, gap_dip)` da divisão de ícones.
fn replace_until_parent_exits(automation: &IUIAutomation, initial_split: (i32, i32)) {
    let (tx, parent) = mpsc::sync_channel(8);
    thread::spawn(move || {
        let reader = BufReader::new(io::stdin());
        // Processa atualizações contínuas de divisão e sinaliza saída quando o pai fecha o canal.
        for line in reader.lines().map_while(Result::ok) {
            if let Some((mode, gap)) = parse_split_command(&line, 'S') {
                let _ = tx.send(HelperMessage::Split(mode, gap));
            }
        }
        let _ = tx.send(HelperMessage::Exit);
    });
    let mut native = None::<OriginalRegion>;
    let mut secondary_regions = HashMap::<isize, OriginalRegion>::new();
    let mut desired_split = initial_split;
    let mut published = None;
    let mut pending_layout = None;
    let mut failures = 0;
    // Publica as barras expostas ou recolhidas até o pai encerrar a sessão.
    loop {
        let auto_hide = explorer_auto_hide_enabled();
        let interval = if auto_hide { AUTO_HIDE_SAMPLE_INTERVAL } else { GEOMETRY_SAMPLE_INTERVAL };
        let mut wake_now = false;
        match parent.recv_timeout(interval) {
            Ok(HelperMessage::Exit) | Err(mpsc::RecvTimeoutError::Disconnected) => break,
            Ok(HelperMessage::Split(mode, gap)) => {
                desired_split = (mode, gap);
                wake_now = true;
            }
            Err(mpsc::RecvTimeoutError::Timeout) => {}
        }
        if wake_now {
            // Drena mensagens acumuladas para aplicar sempre a preferência mais recente.
            while let Ok(msg) = parent.try_recv() {
                match msg {
                    HelperMessage::Split(mode, gap) => desired_split = (mode, gap),
                    HelperMessage::Exit => {
                        drop(secondary_regions);
                        drop(native);
                        return;
                    }
                }
            }
        }
        let visible = shell_bar().and_then(visible_bar);
        if auto_hide && visible.is_none() {
            if let Some(region) = native.as_mut() {
                region.restore_reveal_edge();
            }
        }
        let primary = visible.and_then(|bar| {
            if native.as_ref().is_some_and(|old| {
                old.pid != bar.pid
                    || old.vertical != bar.vertical
                    || old
                        .windows
                        .first()
                        .is_none_or(|saved| saved.hwnd != bar.hwnd)
                    || old
                        .windows
                        .get(1)
                        .is_none_or(|saved| saved.hwnd != bar.content)
                    || old
                        .windows
                        .get(2)
                        .is_none_or(|saved| saved.hwnd != bar.tray)
            }) {
                native = None;
            }
            if native.is_none() {
                native = OriginalRegion::capture(&bar);
            }
            let native = native.as_mut()?;
            let desired_split = if bar.vertical { (0, 0) } else { desired_split };
            if native.tap_session.is_some() && native.split != desired_split {
                if let Some(tap) = native.tap_session.as_ref() {
                    let _ = tap.set_split(desired_split.0, desired_split.1);
                }
                native.split = desired_split;
                native.applied = None;
            }
            let frame = native_geometry(automation, &bar)?;
            // Na abertura e no fechamento do painel oculto, a UIA pode medir a setinha fora da posição final.
            if !confirm_control_layout(
                native.applied.as_ref(),
                &mut pending_layout,
                &frame,
                Instant::now(),
            ) {
                return native.applied.clone();
            }
            native.retain_controls(&frame, desired_split, true).then_some(frame)
        });
        if primary.is_some() || auto_hide {
            if primary.is_some() {
                failures = 0;
            } else {
                pending_layout = None;
            }
            let handles = secondary_bar_windows();
            // Restaura as regiões dos monitores desconectados antes de publicar a topologia nova.
            secondary_regions.retain(|&hwnd, region| {
                let hwnd = hwnd as HWND;
                let mut pid = 0;
                handles.contains(&hwnd)
                    && unsafe { GetWindowThreadProcessId(hwnd, &mut pid) } != 0
                    && pid == region.pid
                    && child_window(hwnd, "Windows.UI.Composition.DesktopWindowContentBridge")
                        == Some(region.windows[1].hwnd)
            });
            let mut secondary = Vec::new();
            let mut monitors = std::collections::HashSet::new();
            // Mede cada monitor novamente ao revelar a barra e mantém sua região salva até desconectar.
            for hwnd in handles {
                let Some(bar) = read_shell_bar(hwnd, false).and_then(visible_bar) else {
                    if let Some(region) = secondary_regions.get_mut(&(hwnd as isize)) {
                        region.restore_reveal_edge();
                    }
                    continue;
                };
                if !monitors.insert(unsafe { MonitorFromWindow(hwnd, MONITOR_DEFAULTTOPRIMARY) }) {
                    continue;
                }
                if secondary_regions.get(&(hwnd as isize)).is_some_and(|region| region.vertical != bar.vertical) {
                    secondary_regions.remove(&(hwnd as isize));
                }
                let entry = secondary_regions.entry(bar.hwnd as isize);
                let region = match entry {
                    std::collections::hash_map::Entry::Occupied(entry) => entry.into_mut(),
                    std::collections::hash_map::Entry::Vacant(entry) => {
                        let Some(region) = OriginalRegion::capture(&bar) else { continue; };
                        entry.insert(region)
                    }
                };
                if let Some(frame) = native_geometry(automation, &bar) {
                    if region.retain_controls(&frame, (0, 0), false) { secondary.push(frame); }
                } else if let Some(frame) = region.applied.clone().filter(|_| !auto_hide) {
                    secondary.push(frame);
                }
            }
            secondary.sort_unstable_by_key(|bar| bar.shell_hwnd);
            let mut secondary_windows: Vec<_> = secondary_regions.keys().copied().collect();
            secondary_windows.sort_unstable();
            let frame = TaskbarTopology { primary, secondary, secondary_windows };
            if published.as_ref() != Some(&frame) {
                let mut output = io::stdout().lock();
                if serde_json::to_writer(&mut output, &frame).is_err()
                    || writeln!(output).and_then(|_| output.flush()).is_err()
                {
                    break;
                }
                published = Some(frame);
            }
        } else {
            pending_layout = None;
            failures += 1;
            // Preserva a tolerância de 12 segundos após ativar ou 3 segundos na primeira leitura.
            if failures == if published.is_some() { 96 } else { 24 } {
                break;
            }
        }
    }
    drop(secondary_regions);
    drop(native);
}
