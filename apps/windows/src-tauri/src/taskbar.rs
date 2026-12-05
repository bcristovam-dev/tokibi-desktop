//! Janela do visual Tokibi que ocupa a faixa do Explorer sem substituir seus controles.

use std::{
    cell::Cell,
    ptr::{null, null_mut},
    sync::{mpsc, Mutex},
    time::{Duration, Instant},
};

use crate::taskbar_shell::{window_region_matches, NativeGeometry, Replacement};
use serde::{Deserialize, Serialize};
use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, WindowEvent, Wry,
};
use windows_sys::Win32::{
    Foundation::{HWND, RECT as WinRect},
    Graphics::Gdi::{CombineRgn, CreateRectRgn, DeleteObject, SetWindowRgn, RGN_OR},
    UI::{
        Accessibility::{SetWinEventHook, UnhookWinEvent, HWINEVENTHOOK},
        Shell::ShellExecuteW,
        WindowsAndMessaging::{
            GetWindow, GetWindowLongPtrW, IsWindow, KillTimer, SetTimer, SetWindowLongPtrW,
            SetWindowPos, EVENT_SYSTEM_FOREGROUND, GWL_EXSTYLE, GWL_STYLE, GW_HWNDPREV,
            SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOOWNERZORDER, SWP_NOSIZE,
            SWP_NOZORDER, SW_SHOWNORMAL, WINEVENT_OUTOFCONTEXT,
            WS_EX_APPWINDOW, WS_EX_CLIENTEDGE, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
            WS_EX_TOPMOST, WS_EX_WINDOWEDGE, WS_OVERLAPPEDWINDOW, WS_POPUP,
        },
    },
};

const LABEL: &str = "tokibi-taskbar";
const WINDOW_HEIGHT: f64 = 116.0;
const FOREGROUND_SETTLE: Duration = Duration::from_millis(650);

/// Acompanha mudanças da janela ativa na mesma thread que controla a barra.
#[derive(Clone, Copy)]
struct StackWatch {
    hwnd: HWND,
    shell: HWND,
    hook: HWINEVENTHOOK,
    timer: usize,
    settle_until: Instant,
}

thread_local! {
    static STACK_WATCH: Cell<Option<StackWatch>> = const { Cell::new(None) };
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
enum Style {
    Dark,
    Glass,
    Natal,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
enum Format {
    Enseada,
    Obsidiana,
    Prisma,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
enum Height {
    Comfortable,
    Compact,
}

#[derive(Clone, Deserialize, Serialize)]
struct Widgets {
    music: bool,
    focus: bool,
    clock: bool,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    taskbar_style: Style,
    taskbar_format: Format,
    taskbar_height: Height,
    widgets: Widgets,
}

#[derive(Default)]
struct TaskbarSettings(Mutex<Option<Settings>>);

/// Estado da sessão de substituição mantido para evitar corrida entre ativação e fechamento.
#[derive(Default)]
struct ReplacementState {
    /// Sessão ativa com o processo auxiliar que controla as regiões do Explorer.
    session: Option<Replacement>,
    /// Impede que uma inicialização concorrente grave sessão após o fechamento da barra.
    closing: bool,
}

/// Mantém o auxiliar responsável pelo recorte e pela restauração do Explorer.
#[derive(Default)]
struct TaskbarReplacement(Mutex<ReplacementState>);

/// Descreve um retângulo visível medido em pixels CSS no renderer da barra.
#[derive(Deserialize)]
pub struct Rect {
    left: f64,
    top: f64,
    right: f64,
    bottom: f64,
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Action {
    Music,
    Settings,
    Widgets,
    Close,
    Failed,
}

/// Encerra a sessão ativa de substituição de `app` e restaura as regiões originais do Explorer.
///
/// # Parâmetros
/// - `app`: identificador da aplicação Tauri que guarda o estado da sessão.
/// - `closing`: marca se o fechamento já começou, bloqueando novas gravações concorrentes.
fn release_replacement(app: &AppHandle, closing: bool) {
    let session = if let Ok(mut state) = app.state::<TaskbarReplacement>().0.lock() {
        state.closing = closing;
        state.session.take()
    } else {
        None
    };
    drop(session);
}

/// Registra o estado de substituição e restaura o Explorer quando a barra fecha.
///
/// `builder` é o construtor Tauri do aplicativo Windows.
pub fn install(builder: tauri::Builder<Wry>) -> tauri::Builder<Wry> {
    builder
        .manage(TaskbarSettings::default())
        .manage(TaskbarReplacement::default())
        .on_window_event(|window, event| {
            // A sessão solta o auxiliar assim que a barra começa a fechar.
            if window.label() == LABEL
                && matches!(
                    event,
                    WindowEvent::CloseRequested { .. } | WindowEvent::Destroyed
                )
            {
                stop_stack_watch();
                release_replacement(window.app_handle(), true);
            }
            if !matches!(event, WindowEvent::Destroyed) {
                return;
            }
            let app = window.app_handle();
            match window.label() {
                "main" => {
                    release_replacement(app, true);
                    if let Some(bar) = app.get_webview_window(LABEL) {
                        let _ = bar.close();
                    }
                }
                LABEL => {
                    let _ = app.emit_to("main", "taskbar-closed", ());
                }
                _ => {}
            }
        })
}

fn require_label(window: &WebviewWindow, allowed: &str) -> Result<(), String> {
    if window.label() == allowed {
        Ok(())
    } else {
        Err("Operação indisponível nesta janela.".into())
    }
}

#[tauri::command]
pub fn taskbar_status(window: WebviewWindow) -> Result<bool, String> {
    require_label(&window, "main")?;
    Ok(window.app_handle().get_webview_window(LABEL).is_some())
}

#[tauri::command]
/// Abre, atualiza ou fecha a barra do Tokibi a pedido da janela principal.
///
/// # Parâmetros
/// - `window`: janela que enviou o comando, validada pelo rótulo nativo.
/// - `enabled`: estado solicitado para a barra do Tokibi.
/// - `activate`: distingue uma ativação explícita de uma atualização de preferências.
/// - `settings`: aparência e widgets validados pelos tipos do Core.
pub async fn taskbar_set(
    window: WebviewWindow,
    enabled: bool,
    activate: bool,
    settings: Settings,
) -> Result<(), String> {
    require_label(&window, "main")?;
    let app = window.app_handle();
    let existing = app.get_webview_window(LABEL);
    if !enabled {
        release_replacement(app, true);
        return existing.map_or(Ok(()), |bar| bar.close().map_err(|error| error.to_string()));
    }

    *app.state::<TaskbarSettings>()
        .0
        .lock()
        .map_err(|error| error.to_string())? = Some(settings.clone());
    if let Some(bar) = existing {
        return bar
            .emit("taskbar-settings", settings)
            .map_err(|error| error.to_string());
    }
    if !activate {
        return Ok(());
    }
    release_replacement(app, false);

    // A barra do Explorer fica sempre no monitor principal, independente de onde está a janela principal.
    let monitor = window
        .primary_monitor()
        .map_err(|error| error.to_string())?
        .or(window
            .current_monitor()
            .map_err(|error| error.to_string())?)
        .ok_or("Nenhum monitor disponível para a barra do Tokibi.")?;
    let work = monitor.work_area();
    let scale = monitor.scale_factor();
    let height = ((WINDOW_HEIGHT * scale).round() as u32).min(work.size.height);
    let position = PhysicalPosition::new(
        work.position.x,
        work.position.y + (work.size.height - height) as i32,
    );

    // A janela só aparece depois que o renderer mede os blocos e define a região clicável.
    let bar = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("index.html".into()))
        .title("Barra do Tokibi")
        .position(f64::from(position.x) / scale, f64::from(position.y) / scale)
        .inner_size(
            f64::from(work.size.width) / scale,
            f64::from(height) / scale,
        )
        .visible(false)
        .focused(false)
        .focusable(false)
        .decorations(false)
        .maximizable(false)
        .minimizable(false)
        .resizable(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .disable_drag_drop_handler()
        .build()
        .map_err(|error| error.to_string())?;
    if let Err(error) = bar
        .set_position(position)
        .and_then(|_| bar.set_size(PhysicalSize::new(work.size.width, height)))
    {
        let _ = bar.close();
        return Err(error.to_string());
    }
    Ok(())
}

#[tauri::command]
pub fn taskbar_settings(window: WebviewWindow) -> Result<Settings, String> {
    require_label(&window, LABEL)?;
    window
        .state::<TaskbarSettings>()
        .0
        .lock()
        .map_err(|error| error.to_string())?
        .clone()
        .ok_or_else(|| "Preferências da barra indisponíveis.".into())
}

/// Verifica se a barra do Tokibi segue abaixo do Explorer na mesma faixa da ordem Z.
///
/// # Parâmetros
/// - `hwnd`: janela da barra do Tokibi.
/// - `shell_hwnd`: janela `Shell_TrayWnd` do Explorer que deve ficar na frente.
///
/// # Retorno
/// `true` quando o Explorer precede a barra dentro da faixa normal ou prioritária.
unsafe fn shell_is_above(hwnd: HWND, shell_hwnd: HWND) -> bool {
    let ex_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE) as u32;
    let topmost = ex_style & WS_EX_TOPMOST;
    if (GetWindowLongPtrW(shell_hwnd, GWL_EXSTYLE) as u32 & WS_EX_TOPMOST) != topmost {
        return false;
    }
    let mut current = GetWindow(hwnd, GW_HWNDPREV);
    // Sobe na lista Z somente na faixa atual, até encontrar a barra do Explorer ou o limite.
    for _ in 0..512 {
        if current.is_null() {
            return false;
        }
        if current == shell_hwnd {
            return true;
        }
        let ex_style = GetWindowLongPtrW(current, GWL_EXSTYLE) as u32;
        if (ex_style & WS_EX_TOPMOST) != topmost {
            return false;
        }
        current = GetWindow(current, GW_HWNDPREV);
    }
    false
}

/// Recoloca `hwnd` diretamente atrás de `shell` quando sua posição ou faixa muda.
///
/// # Parâmetros
/// - `hwnd`: janela visual do Tokibi, modificada somente se os dois identificadores seguirem válidos.
/// - `shell`: janela principal do Explorer, consultada para definir o nível e a posição.
unsafe fn sync_stack(hwnd: HWND, shell: HWND) {
    if IsWindow(hwnd) != 0 && IsWindow(shell) != 0 && !shell_is_above(hwnd, shell) {
        SetWindowPos(
            hwnd,
            shell,
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER,
        );
    }
}

/// Acompanha a troca de aplicativo por alguns quadros, até o Explorer estabilizar sua faixa.
///
/// # Parâmetros
/// - `_hook`, `_event`, `_window`, `_object`, `_child`, `_thread`, `_time`: dados da notificação do
///   Windows. O observador usa só o aviso de mudança e consulta as duas janelas da barra.
unsafe extern "system" fn foreground_changed(
    _hook: HWINEVENTHOOK,
    _event: u32,
    _window: HWND,
    _object: i32,
    _child: i32,
    _thread: u32,
    _time: u32,
) {
    if let Some(mut watch) = STACK_WATCH.get() {
        watch.settle_until = Instant::now() + FOREGROUND_SETTLE;
        if watch.timer == 0 {
            watch.timer = SetTimer(null_mut(), 0, 16, Some(settle_stack));
        }
        STACK_WATCH.set(Some(watch));
        sync_stack(watch.hwnd, watch.shell);
    }
}

/// Confere a ordem durante a transição e encerra o temporizador ao atingir o limite.
///
/// # Parâmetros
/// - `id`: identificador do temporizador nesta thread.
/// - `_hwnd`, `_message`, `_time`: metadados do temporizador. O prazo usa um relógio monotônico.
unsafe extern "system" fn settle_stack(_hwnd: HWND, _message: u32, id: usize, _time: u32) {
    if let Some(mut watch) = STACK_WATCH.get().filter(|watch| watch.timer == id) {
        if Instant::now() >= watch.settle_until {
            KillTimer(null_mut(), id);
            watch.timer = 0;
            STACK_WATCH.set(Some(watch));
        }
        sync_stack(watch.hwnd, watch.shell);
    }
}

/// Registra o aviso de troca de aplicativo na thread principal enquanto o visual estiver ativo.
///
/// # Parâmetros
/// - `hwnd`: janela do Tokibi que receberá o ajuste de ordem.
/// - `shell`: barra do Explorer usada como referência, atualizada se o Explorer recriar a janela.
unsafe fn watch_stack(hwnd: HWND, shell: HWND) {
    if let Some(watch) = STACK_WATCH.get() {
        STACK_WATCH.set(Some(StackWatch {
            hwnd,
            shell,
            ..watch
        }));
        return;
    }
    let hook = SetWinEventHook(
        EVENT_SYSTEM_FOREGROUND,
        EVENT_SYSTEM_FOREGROUND,
        null_mut(),
        Some(foreground_changed),
        0,
        0,
        WINEVENT_OUTOFCONTEXT,
    );
    if !hook.is_null() {
        STACK_WATCH.set(Some(StackWatch {
            hwnd,
            shell,
            hook,
            timer: 0,
            settle_until: Instant::now(),
        }));
    }
}

/// Libera o observador e o temporizador na thread que controla a janela da barra.
fn stop_stack_watch() {
    if let Some(watch) = STACK_WATCH.take() {
        unsafe {
            if watch.timer != 0 {
                KillTimer(null_mut(), watch.timer);
            }
            UnhookWinEvent(watch.hook);
        }
    }
}

/// Garante estilos sem moldura e mantém a camada do Tokibi logo atrás de `Shell_TrayWnd`.
///
/// # Parâmetros
/// - `hwnd`: identificador da janela do Tokibi; validado com `IsWindow` antes de alterar.
/// - `shell_hwnd`: identificador da barra do Explorer usado como âncora na ordem Z.
unsafe fn sync_bar_chrome_and_zorder(hwnd: HWND, shell_hwnd: HWND) {
    if IsWindow(hwnd) == 0 {
        return;
    }
    let style = GetWindowLongPtrW(hwnd, GWL_STYLE) as u32;
    let frameless = (style & !WS_OVERLAPPEDWINDOW) | WS_POPUP;
    let ex_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE) as u32;
    let tool_ex = (ex_style & !(WS_EX_APPWINDOW | WS_EX_WINDOWEDGE | WS_EX_CLIENTEDGE))
        | WS_EX_TOOLWINDOW
        | WS_EX_NOACTIVATE;
    let mut style_changed = false;
    if style != frameless {
        SetWindowLongPtrW(hwnd, GWL_STYLE, frameless as isize);
        style_changed = true;
    }
    if ex_style != tool_ex {
        SetWindowLongPtrW(hwnd, GWL_EXSTYLE, tool_ex as isize);
        style_changed = true;
    }
    if style_changed {
        SetWindowPos(
            hwnd,
            null_mut(),
            0,
            0,
            0,
            0,
            SWP_FRAMECHANGED | SWP_NOACTIVATE | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER,
        );
    }
    sync_stack(hwnd, shell_hwnd);
}

#[tauri::command]
/// Aplica a região clicável e inaugura a substituição quando a interface está pronta.
///
/// # Parâmetros
/// - `window`: janela da barra do Tokibi. Qualquer outra origem é recusada.
/// - `rects`: abas visíveis medidas em pixels CSS, limitadas ao tamanho da janela.
pub async fn taskbar_layout(window: WebviewWindow, rects: Vec<Rect>) -> Result<(), String> {
    require_label(&window, LABEL)?;
    if rects.is_empty()
        || rects.len() > 64
        || rects.iter().any(|rect| {
            ![rect.left, rect.top, rect.right, rect.bottom]
                .into_iter()
                .all(f64::is_finite)
                || rect.right <= rect.left
                || rect.bottom <= rect.top
        })
    {
        return Err("Região da barra inválida.".into());
    }
    let scale = window.scale_factor().map_err(|error| error.to_string())?;
    let size = window.inner_size().map_err(|error| error.to_string())?;
    let hwnd_raw = window.hwnd().map_err(|error| error.to_string())?.0 as isize;
    let geometry = active_geometry(&window)?;
    let shell_hwnd_raw = geometry.shell_hwnd;
    let max_w = f64::from(size.width);
    let max_h = f64::from(size.height);
    let pixel_rects: Vec<WinRect> = rects
        .into_iter()
        .filter_map(|rect| {
            let left = (rect.left * scale).floor().clamp(0.0, max_w) as i32;
            let top = (rect.top * scale).floor().clamp(0.0, max_h) as i32;
            let right = (rect.right * scale).ceil().clamp(0.0, max_w) as i32;
            let bottom = (rect.bottom * scale).ceil().clamp(0.0, max_h) as i32;
            (right > left && bottom > top).then_some(WinRect {
                left,
                top,
                right,
                bottom,
            })
        })
        .collect();
    if pixel_rects.is_empty() {
        return Err("Região da barra vazia.".into());
    }

    let was_visible = window.is_visible().map_err(|error| error.to_string())?;
    if !was_visible {
        // Posiciona abaixo de `Shell_TrayWnd` ainda oculta para evitar flash sobre os ícones.
        let _ = window.run_on_main_thread(move || unsafe {
            sync_bar_chrome_and_zorder(hwnd_raw as HWND, shell_hwnd_raw as HWND);
        });
        window.show().map_err(|error| error.to_string())?;
    }

    // Executa na thread principal do tao após `window.show()`, evitando que `apply_diff`
    // restaure `WS_CAPTION` ou traga a janela para cima de `Shell_TrayWnd`.
    let (tx, rx) = mpsc::sync_channel::<Result<(), String>>(1);
    window
        .run_on_main_thread(move || {
            let hwnd = hwnd_raw as HWND;
            let shell_hwnd = shell_hwnd_raw as HWND;
            let outcome = unsafe {
                sync_bar_chrome_and_zorder(hwnd, shell_hwnd);
                watch_stack(hwnd, shell_hwnd);
                let region = CreateRectRgn(0, 0, 0, 0);
                if region.is_null() {
                    Err("Não foi possível criar a região da barra.".into())
                } else {
                    let mut combined_ok = true;
                    // Une somente os blocos visíveis do Tokibi; fora deles o clique atravessa.
                    for rect in pixel_rects {
                        let part = CreateRectRgn(rect.left, rect.top, rect.right, rect.bottom);
                        if part.is_null() {
                            combined_ok = false;
                            break;
                        }
                        let merged = CombineRgn(region, region, part, RGN_OR);
                        DeleteObject(part);
                        if merged == 0 {
                            combined_ok = false;
                            break;
                        }
                    }
                    if !combined_ok {
                        DeleteObject(region);
                        Err("Não foi possível combinar as regiões da barra.".into())
                    } else if window_region_matches(hwnd, region) {
                        DeleteObject(region);
                        Ok(())
                    } else if SetWindowRgn(hwnd, region, 1) == 0 {
                        DeleteObject(region);
                        Err("Não foi possível aplicar a região da barra.".into())
                    } else {
                        Ok(())
                    }
                }
            };
            let _ = tx.send(outcome);
        })
        .map_err(|error| error.to_string())?;

    rx.recv_timeout(Duration::from_secs(2))
        .map_err(|_| String::from("Tempo esgotado ao aplicar a região da barra."))??;

    if !was_visible {
        window
            .emit_to("main", "taskbar-ready", ())
            .map_err(|error| error.to_string())?;
    }
    Ok(())
}

/// Lê a última geometria nativa de `window` e recusa uma sessão encerrada.
fn active_geometry(window: &WebviewWindow) -> Result<NativeGeometry, String> {
    let state = window.state::<TaskbarReplacement>();
    let active = state.0.lock().map_err(|error| error.to_string())?;
    if active.closing {
        return Err("A barra do Tokibi está sendo encerrada.".into());
    }
    active
        .session
        .as_ref()
        .filter(|session| session.is_running())
        .and_then(Replacement::geometry)
        .ok_or_else(|| "A barra do Windows está indisponível para aplicar o visual.".into())
}

/// Mede e alinha a camada Tokibi aos controles nativos; a geometria retornada usa pixels CSS.
#[tauri::command]
pub async fn taskbar_geometry(window: WebviewWindow) -> Result<serde_json::Value, String> {
    require_label(&window, LABEL)?;
    let state = window.state::<TaskbarReplacement>();
    let start = {
        let guard = state.0.lock().map_err(|error| error.to_string())?;
        if guard.closing {
            return Err("A barra do Tokibi foi fechada durante a ativação.".into());
        }
        guard.session.is_none()
    };
    if start {
        let surface = window.clone();
        let replacement = Replacement::start(move || {
            let _ = surface.emit_to(LABEL, "taskbar-geometry-changed", ());
        })?;
        let mut guard = state.0.lock().map_err(|error| error.to_string())?;
        if guard.closing || window.app_handle().get_webview_window(LABEL).is_none() {
            drop(guard);
            drop(replacement);
            return Err("A janela da barra foi fechada durante a ativação.".into());
        }
        guard.session = Some(replacement);
    }
    let geometry = active_geometry(&window)?;
    let size = window.inner_size().map_err(|error| error.to_string())?;
    let target = PhysicalPosition::new(geometry.left, geometry.bottom - size.height as i32);
    if window.outer_position().map_err(|error| error.to_string())? != target {
        window
            .set_position(target)
            .map_err(|error| error.to_string())?;
    }
    if size.width != geometry.width as u32 {
        window
            .set_size(PhysicalSize::new(geometry.width as u32, size.height))
            .map_err(|error| error.to_string())?;
    }
    if window.is_visible().unwrap_or(false) {
        let hwnd_raw = window.hwnd().map_err(|error| error.to_string())?.0 as isize;
        let shell_hwnd_raw = geometry.shell_hwnd;
        let _ = window.run_on_main_thread(move || unsafe {
            sync_bar_chrome_and_zorder(hwnd_raw as HWND, shell_hwnd_raw as HWND);
            watch_stack(hwnd_raw as HWND, shell_hwnd_raw as HWND);
        });
    }
    let scale = window.scale_factor().map_err(|error| error.to_string())?;
    Ok(serde_json::json!({
        "width": f64::from(geometry.width) / scale,
        "height": f64::from(geometry.height) / scale,
        "intervals": geometry.intervals.into_iter().map(|[left, right]| [f64::from(left) / scale, f64::from(right) / scale]).collect::<Vec<_>>(),
    }))
}

/// Abre o destino fixo `target` pelo shell do Windows.
fn shell_open(target: &str) -> Result<(), String> {
    let target: Vec<u16> = target.encode_utf16().chain([0]).collect();
    let handle = unsafe {
        ShellExecuteW(
            null_mut(),
            null(),
            target.as_ptr(),
            null(),
            null(),
            SW_SHOWNORMAL,
        )
    };
    if handle as isize <= 32 {
        return Err("O Windows não conseguiu abrir o atalho.".into());
    }
    Ok(())
}

#[tauri::command]
/// Executa somente os atalhos e controles definidos para a barra do Tokibi.
///
/// `window` identifica a origem, `action` é uma ação da lista fechada e `detail` descreve uma falha local.
pub fn taskbar_action(
    window: WebviewWindow,
    action: Action,
    detail: Option<String>,
) -> Result<(), String> {
    require_label(&window, LABEL)?;
    let app: &AppHandle = window.app_handle();
    let error = |error: tauri::Error| error.to_string();
    match action {
        Action::Music => shell_open("shell:My Music"),
        Action::Settings | Action::Widgets => {
            let main = app
                .get_webview_window("main")
                .ok_or("Janela principal indisponível.")?;
            main.show()
                .and_then(|_| main.unminimize())
                .and_then(|_| main.set_focus())
                .map_err(error)?;
            main.emit(
                "taskbar-open-module",
                if matches!(action, Action::Widgets) {
                    "widgets"
                } else {
                    "taskbar"
                },
            )
            .map_err(error)
        }
        Action::Close => window.close().map_err(error),
        Action::Failed => {
            let detail: String = detail
                .unwrap_or_default()
                .chars()
                .filter(|ch| !ch.is_control())
                .take(220)
                .collect();
            let _ = app.emit_to("main", "taskbar-failed", detail);
            window.close().map_err(error)
        }
    }
}
