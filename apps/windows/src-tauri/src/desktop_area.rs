//! Janelas dos widgets da área de trabalho: uma por monitor, transparentes, sem foco e clicáveis só sobre os cartões.
//!
//! A janela principal envia o layout de cada monitor (`desktop_area_set`); o Core valida, abre ou fecha uma janela
//! por monitor e a mantém logo acima dos ícones da área de trabalho e abaixo dos demais aplicativos.

use std::{
    collections::HashMap,
    ptr::{null, null_mut},
    sync::{mpsc, Mutex},
    time::Duration,
};

use serde::{Deserialize, Serialize};
use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, WindowEvent, Wry,
};
use windows::Win32::UI::Input::KeyboardAndMouse::{VIRTUAL_KEY, VK_LWIN};
use windows_sys::Win32::{
    Foundation::HWND,
    Graphics::Gdi::{CombineRgn, CreateRectRgn, DeleteObject, SetWindowRgn, RGN_OR},
    UI::WindowsAndMessaging::{
        FindWindowExW, FindWindowW, GetWindow, GetWindowLongPtrW, IsWindow, SetWindowLongPtrW, SetWindowPos,
        ShowWindow, GWL_EXSTYLE, GW_HWNDNEXT, GW_HWNDPREV, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE,
        SW_SHOWNOACTIVATE, WS_EX_APPWINDOW, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_EX_TOPMOST,
    },
};

/// Prefixo do rótulo das janelas de widgets; o sufixo é um número crescente.
const LABEL_PREFIX: &str = "tokibi-area-";
/// Evento enviado à janela quando o layout do monitor muda.
const SETTINGS_EVENT: &str = "desktop-area-settings";
/// Cartões aceitos por monitor.
const MAX_CARDS: usize = 40;
/// Monitores com layout guardado.
const MAX_MONITORS: usize = 8;
/// Tamanho máximo do identificador de monitor (nome do monitor no Windows).
const MAX_MONITOR_ID: usize = 96;
/// Retângulos aceitos no recorte de uma janela (um por cartão, com folga).
const MAX_RECTS: usize = 128;
/// Aparências aceitas para os cartões.
const STYLES: [&str; 4] = ["vidro", "escuro", "claro", "colorido"];
/// Widgets que já têm desenho e dados reais na área de trabalho (os da barra, mais Previsão e Condições).
const READY_IDS: [&str; 39] = [
    "media", "date", "wnow", "sys", "net", "clock", "analog", "pomo", "timer", "stopw", "prog", "water", "wfore", "wcond",
    "claude", "prs", "waiting", "disks", "world", "count", "note", "bat", "cal", "shortcut", "favs", "recent", "apps", "conv", "emoji", "pet", "shots", "shelf", "kbd", "picker", "clip", "nexttask", "tasks", "counter", "contrib",
];
/// Widgets que guardam configuração própria (cidades, data, texto); os demais não aceitam `config`.
const CONFIG_IDS: [&str; 10] = ["world", "count", "note", "shortcut", "favs", "apps", "conv", "emoji", "shelf", "kbd"];
/// Tamanho máximo, em caracteres, da configuração de um cartão (JSON como texto).
const MAX_CONFIG: usize = 1000;
/// Widgets que leem mídia, clima, métricas, cotas de IA, GitHub ou discos do Core.
const DATA_IDS: [&str; 23] = ["media", "wnow", "wfore", "wcond", "sys", "net", "claude", "prs", "waiting", "disks", "bat", "shortcut", "favs", "recent", "apps", "emoji", "shots", "shelf", "kbd", "picker", "clip", "conv", "contrib"];
/// Valor de `HWND_NOTOPMOST` do Windows: acima de todas as janelas comuns e abaixo das sempre-no-topo.
const HWND_NOTOPMOST: isize = -2;
/// Rótulo da janela do modo de edição (uma só, sobre o monitor escolhido).
const EDIT_LABEL: &str = "tokibi-edit";
/// Evento enviado à janela de edição quando ela recebe um estado novo.
const EDIT_STATE_EVENT: &str = "desktop-edit-state";
/// Evento enviado à janela principal com uma mudança feita na edição.
const EDIT_COMMIT_EVENT: &str = "desktop-edit-commit";
/// Evento enviado à janela principal quando a edição termina.
const EDIT_CLOSED_EVENT: &str = "desktop-edit-closed";
/// Evento enviado às janelas de widgets quando a edição abre (`true`) ou fecha (`false`).
const EDITING_EVENT: &str = "desktop-area-editing";
/// Tamanho máximo, em caracteres, do JSON trocado entre a janela principal e a de edição.
const MAX_EDIT_JSON: usize = 262_144;

/// Um cartão colocado na grade: `col` e `row` contam células a partir do canto superior esquerdo.
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Card {
    uid: String,
    id: String,
    col: u32,
    row: u32,
    w: u32,
    h: u32,
    /// Configuração do widget como JSON curto; a interface a interpreta, o Core só limita tamanho e conteúdo.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    config: Option<String>,
}

/// Layout de um monitor: aparência dos cartões e a lista de cartões.
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Layout {
    style: String,
    widgets: Vec<Card>,
}

/// Preferências da área enviadas pela janela principal.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AreaInput {
    /// `true` mostra os widgets na área de trabalho.
    visible: bool,
    /// Layout por nome de monitor.
    layouts: HashMap<String, Layout>,
}

/// Estado guardado na sessão.
#[derive(Default)]
struct Config {
    visible: bool,
    layouts: HashMap<String, Layout>,
    /// Rótulo da janela aberta de cada monitor.
    windows: HashMap<String, String>,
    /// Contador dos rótulos: nunca repete um número, para não reaproveitar o nome de uma janela que ainda está fechando.
    next_label: u32,
    /// `true` enquanto a thread que reordena as janelas está rodando.
    watching: bool,
    /// Estado que a janela principal entregou à janela de edição (layout, barra e aparência).
    edit: Option<serde_json::Value>,
}

/// Estado gerenciado do Tauri.
#[derive(Default)]
pub struct DesktopAreaState(Mutex<Config>);

/// Monitor lido do Tauri, com o mesmo nome que o papel de parede usa como identificador.
#[derive(Clone)]
struct Display {
    id: String,
    primary: bool,
    position: PhysicalPosition<i32>,
    size: PhysicalSize<u32>,
    scale: f64,
}

impl Display {
    /// Largura e altura em pixels CSS (físicos divididos pela escala do monitor).
    fn logical_size(&self) -> (u32, u32) {
        (
            (f64::from(self.size.width) / self.scale).round() as u32,
            (f64::from(self.size.height) / self.scale).round() as u32,
        )
    }
}

/// Monitor descrito para a janela principal, em pixels CSS.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MonitorInfo {
    id: String,
    primary: bool,
    width: u32,
    height: u32,
    scale: f64,
}

/// Configuração entregue a uma janela de widgets.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowSettings {
    style: String,
    widgets: Vec<Card>,
    /// Largura do monitor em pixels CSS.
    width: u32,
    /// Altura do monitor em pixels CSS.
    height: u32,
    /// `true` quando a janela de edição já está aberta: a janela de widgets nasce com os cartões escondidos.
    editing: bool,
}

impl WindowSettings {
    /// Junta o layout do monitor com o tamanho dele.
    /// `layout` é o layout já validado e `display` o monitor onde a janela fica.
    fn new(layout: &Layout, display: &Display) -> Self {
        let (width, height) = display.logical_size();
        Self { style: layout.style.clone(), widgets: layout.widgets.clone(), width, height, editing: false }
    }
}

/// Retângulo visível medido em pixels CSS no renderer da janela.
#[derive(Deserialize)]
pub struct Rect {
    left: f64,
    top: f64,
    right: f64,
    bottom: f64,
}

/// Diz se `label` é o rótulo de uma janela de widgets da área de trabalho.
pub(crate) fn is_area_label(label: &str) -> bool {
    label
        .strip_prefix(LABEL_PREFIX)
        .is_some_and(|number| !number.starts_with('0') && number.parse::<u32>().is_ok())
}

/// Lista os rótulos das janelas de widgets abertas.
/// `app` fornece as WebViews registradas.
pub(crate) fn area_labels(app: &AppHandle) -> Vec<String> {
    app.webview_windows().into_keys().filter(|label| is_area_label(label)).collect()
}

/// Diz se alguma janela aberta tem um widget que lê mídia, clima ou métricas.
/// `app` fornece o estado e as janelas.
pub(crate) fn needs_data(app: &AppHandle) -> bool {
    let Some(state) = app.try_state::<DesktopAreaState>() else { return false };
    let Ok(config) = state.0.lock() else { return false };
    config.windows.iter().any(|(monitor, label)| {
        app.get_webview_window(label).is_some()
            && config.layouts.get(monitor).is_some_and(|layout| {
                layout.widgets.iter().any(|card| DATA_IDS.contains(&card.id.as_str()))
            })
    })
}

/// Devolve a configuração do cartão `uid` (widget `id`) da janela de widgets `label`.
/// `app` fornece o estado, `label` é o rótulo da janela que fez o pedido; ninguém mais lê as configurações dos outros monitores.
pub(crate) fn card_config(app: &AppHandle, label: &str, uid: &str, id: &str) -> Option<String> {
    let state = app.try_state::<DesktopAreaState>()?;
    let config = state.0.lock().ok()?;
    let monitor = config.windows.iter().find(|(_, window)| window.as_str() == label).map(|(monitor, _)| monitor)?;
    config.layouts.get(monitor)?.widgets.iter().find(|card| card.uid == uid && card.id == id)?.config.clone()
}

/// Confere se `uid` tem de 1 a 24 caracteres entre `a-z` e `0-9`.
pub(crate) fn valid_uid(uid: &str) -> bool {
    (1..=24).contains(&uid.len()) && uid.bytes().all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit())
}

/// Diz se dois cartões ocupam alguma célula em comum.
fn overlaps(a: &Card, b: &Card) -> bool {
    a.col < b.col + b.w && b.col < a.col + a.w && a.row < b.row + b.h && b.row < a.row + a.h
}

/// Decide se a configuração de um cartão pode ser guardada: só widgets configuráveis, até `MAX_CONFIG`
/// caracteres e sem caracteres de controle. `card` vem da janela principal e não é confiável.
/// Configuração recusada some, mas o cartão continua valendo.
fn config_allowed(card: &Card) -> bool {
    match &card.config {
        Some(config) => {
            CONFIG_IDS.contains(&card.id.as_str())
                && config.chars().count() <= MAX_CONFIG
                && !config.chars().any(char::is_control)
        }
        None => true,
    }
}

/// Valida o layout de um monitor: aparência conhecida e cartões com widget pronto, medidas de 1 a 6 células,
/// `uid` único e sem sobreposição. Cartões inválidos são descartados em vez de recusar o layout inteiro.
/// `layout` vem da janela principal e não é confiável.
fn normalize_layout(layout: Layout) -> Layout {
    let style = if STYLES.contains(&layout.style.as_str()) { layout.style } else { "vidro".to_owned() };
    let mut widgets: Vec<Card> = Vec::new();
    // Cada cartão é conferido uma vez; para ao atingir o limite do monitor.
    for mut card in layout.widgets {
        if widgets.len() >= MAX_CARDS {
            break;
        }
        if !config_allowed(&card) {
            card.config = None;
        }
        let valid = valid_uid(&card.uid)
            && READY_IDS.contains(&card.id.as_str())
            && (1..=6).contains(&card.w)
            && (1..=6).contains(&card.h)
            && card.col <= 63
            && card.row <= 63;
        if valid && !widgets.iter().any(|other| other.uid == card.uid || overlaps(other, &card)) {
            widgets.push(card);
        }
    }
    Layout { style, widgets }
}

/// Valida as preferências inteiras: guarda no máximo `MAX_MONITORS` monitores com nome plausível.
/// `input` vem da janela principal e não é confiável.
fn normalize_input(input: AreaInput) -> (bool, HashMap<String, Layout>) {
    let mut layouts = HashMap::new();
    for (monitor, layout) in input.layouts {
        if layouts.len() >= MAX_MONITORS {
            break;
        }
        if !monitor.is_empty() && monitor.len() <= MAX_MONITOR_ID {
            layouts.insert(monitor, normalize_layout(layout));
        }
    }
    (input.visible, layouts)
}

/// Lê os monitores do Tauri, com o principal primeiro e os demais da esquerda para a direita.
/// `app` fornece a enumeração de monitores.
fn displays(app: &AppHandle) -> Result<Vec<Display>, String> {
    let primary_name = app
        .primary_monitor()
        .map_err(|error| error.to_string())?
        .and_then(|monitor| monitor.name().cloned());
    let mut monitors = app.available_monitors().map_err(|error| error.to_string())?;
    monitors.sort_by_key(|monitor| (monitor.name() != primary_name.as_ref(), monitor.position().x, monitor.position().y));
    Ok(monitors
        .iter()
        .filter_map(|monitor| {
            let id = monitor.name()?.clone();
            Some(Display {
                primary: Some(&id) == primary_name.as_ref(),
                id,
                position: *monitor.position(),
                size: *monitor.size(),
                scale: monitor.scale_factor().max(0.5),
            })
        })
        .collect())
}

/// Recusa comandos que não venham da janela principal.
/// `window` identifica o remetente nativo.
fn require_main(window: &WebviewWindow) -> Result<(), String> {
    if window.label() == "main" { Ok(()) } else { Err("Operação indisponível nesta janela.".into()) }
}

/// Recusa comandos que não venham de uma janela de widgets da área de trabalho.
/// `window` identifica o remetente nativo.
fn require_area(window: &WebviewWindow) -> Result<(), String> {
    if is_area_label(window.label()) { Ok(()) } else { Err("Operação indisponível nesta janela.".into()) }
}

/// Lista os monitores em pixels CSS para o editor da área de trabalho.
/// `window` precisa ser a janela principal.
#[tauri::command]
pub fn desktop_area_monitors(window: WebviewWindow) -> Result<Vec<MonitorInfo>, String> {
    require_main(&window)?;
    Ok(displays(window.app_handle())?
        .into_iter()
        .map(|display| {
            let (width, height) = display.logical_size();
            MonitorInfo { id: display.id, primary: display.primary, width, height, scale: display.scale }
        })
        .collect())
}

/// Guarda o layout validado e abre, atualiza ou fecha as janelas dos monitores.
///
/// # Parâmetros
/// - `window`: janela principal.
/// - `area`: visibilidade e layout por monitor; o Core descarta o que não for válido.
#[tauri::command]
pub async fn desktop_area_set(window: WebviewWindow, area: AreaInput) -> Result<(), String> {
    require_main(&window)?;
    let app = window.app_handle().clone();
    let (visible, layouts) = normalize_input(area);
    {
        let state = app.state::<DesktopAreaState>();
        let mut config = state.0.lock().map_err(|error| error.to_string())?;
        config.visible = visible;
        config.layouts = layouts;
    }
    reconcile(&app)
}

/// Compara o estado guardado com os monitores presentes: fecha janelas que sobraram, abre as que faltam
/// e envia o layout atual às que já existem. Deve rodar fora da thread de interface.
/// `app` fornece as janelas e o estado.
fn reconcile(app: &AppHandle) -> Result<(), String> {
    let displays = displays(app)?;
    let mut to_close: Vec<String> = Vec::new();
    let mut to_open: Vec<(Display, String, WindowSettings)> = Vec::new();
    {
        let state = app.state::<DesktopAreaState>();
        let mut guard = state.0.lock().map_err(|error| error.to_string())?;
        let config = &mut *guard;
        // Janelas de monitores sem widgets, desligados ou desconectados saem.
        for (monitor, label) in config.windows.clone() {
            let keep = config.visible
                && displays.iter().any(|display| display.id == monitor)
                && config.layouts.get(&monitor).is_some_and(|layout| !layout.widgets.is_empty());
            if !keep {
                to_close.push(label);
                config.windows.remove(&monitor);
            }
        }
        if config.visible {
            // Cada monitor presente com widgets recebe uma janela (a existente ou um rótulo novo).
            for display in &displays {
                let Some(layout) = config.layouts.get(&display.id).filter(|layout| !layout.widgets.is_empty()).cloned() else {
                    continue;
                };
                let existing = config.windows.get(&display.id).cloned();
                let label = match existing {
                    Some(label) => label,
                    None => {
                        config.next_label += 1;
                        let label = format!("{LABEL_PREFIX}{}", config.next_label);
                        config.windows.insert(display.id.clone(), label.clone());
                        label
                    }
                };
                to_open.push((display.clone(), label, WindowSettings::new(&layout, display)));
            }
        }
    }
    for label in to_close {
        if let Some(window) = app.get_webview_window(&label) {
            let _ = window.close();
        }
    }
    for (display, label, settings) in to_open {
        if let Some(window) = app.get_webview_window(&label) {
            // Resolução ou escala podem ter mudado desde a última vez.
            let _ = window.set_position(display.position);
            let _ = window.set_size(display.size);
            let _ = app.emit_to(label, SETTINGS_EVENT, settings);
        } else if let Err(error) = create_surface(app, &label, &display) {
            // Uma chamada simultânea pode ter aberto a mesma janela; só é falha se ela continua ausente.
            if app.get_webview_window(&label).is_none() {
                return Err(error);
            }
        }
    }
    ensure_watch(app);
    if needs_data(app) {
        if let Some(media) = app.try_state::<crate::media_smtc::MediaHandle>() {
            media.wake();
        }
    }
    Ok(())
}

/// Abre uma janela oculta que cobre o monitor inteiro, até o renderer aplicar o recorte.
///
/// # Parâmetros
/// - `app`: registra a janela.
/// - `label`: rótulo único da janela.
/// - `display`: monitor que a janela cobre, em pixels físicos.
fn create_surface(app: &AppHandle, label: &str, display: &Display) -> Result<(), String> {
    let scale = display.scale;
    let surface = WebviewWindowBuilder::new(app, label, WebviewUrl::App("index.html".into()))
        .title("Widgets do Tokibi")
        .position(f64::from(display.position.x) / scale, f64::from(display.position.y) / scale)
        .inner_size(f64::from(display.size.width) / scale, f64::from(display.size.height) / scale)
        .visible(false)
        .focused(false)
        .focusable(false)
        .decorations(false)
        .maximizable(false)
        .minimizable(false)
        .resizable(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(false)
        .skip_taskbar(true)
        .disable_drag_drop_handler()
        .build()
        .map_err(|error| error.to_string())?;
    if let Err(error) = surface.set_position(display.position).and_then(|_| surface.set_size(display.size)) {
        let _ = surface.close();
        return Err(error.to_string());
    }
    Ok(())
}

/// Devolve à janela de widgets o layout do seu monitor.
/// `window` precisa ser uma janela de widgets.
#[tauri::command]
pub fn desktop_area_settings(window: WebviewWindow) -> Result<WindowSettings, String> {
    require_area(&window)?;
    let app = window.app_handle();
    let (monitor, layout, editing) = {
        let state = app.state::<DesktopAreaState>();
        let config = state.0.lock().map_err(|error| error.to_string())?;
        let monitor = config
            .windows
            .iter()
            .find(|(_, label)| label.as_str() == window.label())
            .map(|(monitor, _)| monitor.clone())
            .ok_or("Monitor da janela indisponível.")?;
        let layout = config.layouts.get(&monitor).cloned().ok_or("Layout do monitor indisponível.")?;
        (monitor, layout, config.edit.is_some())
    };
    let display = displays(app)?
        .into_iter()
        .find(|display| display.id == monitor)
        .ok_or("Monitor desconectado.")?;
    let mut settings = WindowSettings::new(&layout, &display);
    settings.editing = editing;
    Ok(settings)
}

/// Aplica o recorte clicável (só os cartões) e mostra a janela na primeira chamada.
///
/// # Parâmetros
/// - `window`: janela de widgets; qualquer outra origem é recusada.
/// - `rects`: retângulos dos cartões em pixels CSS, limitados ao tamanho da janela.
#[tauri::command]
pub async fn desktop_area_layout(window: WebviewWindow, rects: Vec<Rect>) -> Result<bool, String> {
    require_area(&window)?;
    if rects.is_empty()
        || rects.len() > MAX_RECTS
        || rects.iter().any(|rect| {
            ![rect.left, rect.top, rect.right, rect.bottom].into_iter().all(f64::is_finite)
                || rect.right <= rect.left
                || rect.bottom <= rect.top
        })
    {
        return Err("Região dos widgets inválida.".into());
    }
    let scale = window.scale_factor().map_err(|error| error.to_string())?;
    let size = window.inner_size().map_err(|error| error.to_string())?;
    let hwnd_raw = window.hwnd().map_err(|error| error.to_string())?.0 as isize;
    let max_w = f64::from(size.width);
    let max_h = f64::from(size.height);
    // Converte de pixels CSS para pixels físicos e descarta o que ficou fora da janela.
    let pixel_rects: Vec<(i32, i32, i32, i32)> = rects
        .into_iter()
        .filter_map(|rect| {
            let left = (rect.left * scale).floor().clamp(0.0, max_w) as i32;
            let top = (rect.top * scale).floor().clamp(0.0, max_h) as i32;
            let right = (rect.right * scale).ceil().clamp(0.0, max_w) as i32;
            let bottom = (rect.bottom * scale).ceil().clamp(0.0, max_h) as i32;
            (right > left && bottom > top).then_some((left, top, right, bottom))
        })
        .collect();
    if pixel_rects.is_empty() {
        return Ok(false);
    }
    let first_time = !window.is_visible().map_err(|error| error.to_string())?;
    // A região precisa estar pronta antes de mostrar a janela sem ativá-la.
    let (tx, rx) = mpsc::sync_channel::<Result<(), String>>(1);
    window
        .run_on_main_thread(move || {
            let hwnd = hwnd_raw as HWND;
            let outcome = unsafe { apply_region(hwnd, &pixel_rects) }.map(|()| unsafe { present(hwnd, first_time) });
            let _ = tx.send(outcome);
        })
        .map_err(|error| error.to_string())?;
    rx.recv_timeout(Duration::from_secs(2))
        .map_err(|_| String::from("Tempo esgotado ao aplicar a região dos widgets."))??;
    Ok(true)
}

/// Recorta `hwnd` para que só os retângulos recebam o clique; o resto deixa o clique passar.
///
/// # Parâmetros
/// - `hwnd`: janela de widgets, válida durante a chamada.
/// - `rects`: retângulos em pixels físicos (esquerda, cima, direita, baixo).
unsafe fn apply_region(hwnd: HWND, rects: &[(i32, i32, i32, i32)]) -> Result<(), String> {
    let region = CreateRectRgn(0, 0, 0, 0);
    if region.is_null() {
        return Err("Não foi possível criar a região dos widgets.".into());
    }
    // Une os retângulos dos cartões em uma única região.
    for &(left, top, right, bottom) in rects {
        let part = CreateRectRgn(left, top, right, bottom);
        if part.is_null() {
            DeleteObject(region);
            return Err("Não foi possível criar a região dos widgets.".into());
        }
        let merged = CombineRgn(region, region, part, RGN_OR);
        DeleteObject(part);
        if merged == 0 {
            DeleteObject(region);
            return Err("Não foi possível combinar a região dos widgets.".into());
        }
    }
    if crate::taskbar_shell::window_region_matches(hwnd, region) {
        DeleteObject(region);
        Ok(())
    } else if SetWindowRgn(hwnd, region, 1) == 0 {
        DeleteObject(region);
        Err("Não foi possível aplicar a região dos widgets.".into())
    } else {
        Ok(())
    }
}

/// Tira a janela do Alt+Tab, mostra-a sem ativar (na primeira vez) e a coloca acima da área de trabalho.
///
/// # Parâmetros
/// - `hwnd`: janela de widgets, válida durante a chamada.
/// - `first_time`: `true` quando a janela ainda está oculta.
unsafe fn present(hwnd: HWND, first_time: bool) {
    let style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
    let wanted = (style | WS_EX_TOOLWINDOW as isize | WS_EX_NOACTIVATE as isize) & !(WS_EX_APPWINDOW as isize);
    if wanted != style {
        SetWindowLongPtrW(hwnd, GWL_EXSTYLE, wanted);
    }
    if first_time {
        ShowWindow(hwnd, SW_SHOWNOACTIVATE);
    }
    stack_above_desktop(hwnd);
}

/// Encontra a janela do Explorer que guarda os ícones da área de trabalho (`Progman` ou um `WorkerW`).
/// Devolve nulo se não achar nenhuma.
unsafe fn desktop_icon_host() -> HWND {
    let view: Vec<u16> = "SHELLDLL_DefView".encode_utf16().chain([0]).collect();
    let progman_class: Vec<u16> = "Progman".encode_utf16().chain([0]).collect();
    let worker_class: Vec<u16> = "WorkerW".encode_utf16().chain([0]).collect();
    let progman = FindWindowW(progman_class.as_ptr(), null());
    if !progman.is_null() && !FindWindowExW(progman, null_mut(), view.as_ptr(), null()).is_null() {
        return progman;
    }
    let mut current: HWND = null_mut();
    // Com um papel de parede animado, os ícones ficam em um `WorkerW` de nível superior; procura por ele.
    for _ in 0..64 {
        current = FindWindowExW(null_mut(), current, worker_class.as_ptr(), null());
        if current.is_null() {
            break;
        }
        if !FindWindowExW(current, null_mut(), view.as_ptr(), null()).is_null() {
            return current;
        }
    }
    progman
}

/// Coloca `hwnd` logo acima da janela dos ícones e abaixo de qualquer aplicativo, sem torná-la "sempre no topo".
/// `hwnd` precisa ser uma janela de widgets válida.
unsafe fn stack_above_desktop(hwnd: HWND) {
    let host = desktop_icon_host();
    if host.is_null() || IsWindow(hwnd) == 0 {
        return;
    }
    let above = GetWindow(host, GW_HWNDPREV);
    if above == hwnd {
        return;
    }
    let above_is_topmost = !above.is_null() && (GetWindowLongPtrW(above, GWL_EXSTYLE) as u32 & WS_EX_TOPMOST) != 0;
    // Sem janela comum acima dos ícones, `HWND_NOTOPMOST` põe a janela acima deles e abaixo das sempre-no-topo.
    let insert_after: HWND = if above.is_null() || above_is_topmost { HWND_NOTOPMOST as HWND } else { above };
    SetWindowPos(hwnd, insert_after, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
}

/// Reposiciona `hwnd` só se a janela dos ícones tiver passado à frente dela.
/// `hwnd` precisa ser uma janela de widgets.
unsafe fn restack_if_needed(hwnd: HWND) {
    if IsWindow(hwnd) == 0 {
        return;
    }
    let host = desktop_icon_host();
    if host.is_null() {
        return;
    }
    let mut current = GetWindow(hwnd, GW_HWNDNEXT);
    // Desce pela ordem Z: se os ícones aparecem abaixo da janela, ela já está no lugar.
    for _ in 0..1024 {
        if current.is_null() {
            break;
        }
        if current == host {
            return;
        }
        current = GetWindow(current, GW_HWNDNEXT);
    }
    stack_above_desktop(hwnd);
}

/// Liga uma thread que, a cada 3 s, confere a ordem das janelas de widgets. Ela termina sozinha quando
/// não há mais janelas; sem janelas, nada roda.
/// `app` fornece o estado e as janelas.
fn ensure_watch(app: &AppHandle) {
    {
        let state = app.state::<DesktopAreaState>();
        let Ok(mut config) = state.0.lock() else { return };
        if config.watching || config.windows.is_empty() {
            return;
        }
        config.watching = true;
    }
    let app = app.clone();
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(3));
        let labels: Vec<String> = {
            let state = app.state::<DesktopAreaState>();
            let Ok(mut config) = state.0.lock() else { return };
            if config.windows.is_empty() {
                config.watching = false;
                return;
            }
            let found: Vec<String> = config.windows.values().cloned().collect();
            found
        };
        // Cada janela visível é reposicionada na thread principal, e só quando precisa.
        for label in labels {
            let Some(window) = app.get_webview_window(&label) else { continue };
            if !window.is_visible().unwrap_or(false) {
                continue;
            }
            let Ok(hwnd) = window.hwnd() else { continue };
            let raw = hwnd.0 as isize;
            let _ = window.run_on_main_thread(move || unsafe { restack_if_needed(raw as HWND) });
        }
    });
}

/// Diz se `label` é o rótulo da janela do modo de edição.
pub(crate) fn is_edit_label(label: &str) -> bool {
    label == EDIT_LABEL
}

/// Recusa comandos que não venham da janela de edição.
/// `window` identifica o remetente nativo.
fn require_edit(window: &WebviewWindow) -> Result<(), String> {
    if is_edit_label(window.label()) { Ok(()) } else { Err("Operação indisponível nesta janela.".into()) }
}

/// Diz se o JSON trocado com a janela de edição cabe no limite.
/// `value` vem de uma janela e não é confiável.
fn edit_json_fits(value: &serde_json::Value) -> bool {
    serde_json::to_string(value).is_ok_and(|text| text.len() <= MAX_EDIT_JSON)
}

/// Avisa as janelas de widgets que a edição abriu ou fechou (elas escondem os cartões enquanto a edição os desenha).
/// `app` fornece as janelas e `editing` diz se a edição está aberta.
fn announce_editing(app: &AppHandle, editing: bool) {
    for label in area_labels(app) {
        let _ = app.emit_to(label, EDITING_EVENT, editing);
    }
}

/// Abre uma janela que cobre o monitor inteiro, em primeiro plano e com foco, para editar os widgets.
///
/// # Parâmetros
/// - `app`: registra a janela.
/// - `display`: monitor que a janela cobre, em pixels físicos.
fn create_edit_surface(app: &AppHandle, display: &Display) -> Result<(), String> {
    let scale = display.scale;
    let surface = WebviewWindowBuilder::new(app, EDIT_LABEL, WebviewUrl::App("index.html".into()))
        .title("Editar widgets do Tokibi")
        .position(f64::from(display.position.x) / scale, f64::from(display.position.y) / scale)
        .inner_size(f64::from(display.size.width) / scale, f64::from(display.size.height) / scale)
        .visible(true)
        .focused(true)
        .decorations(false)
        .maximizable(false)
        .minimizable(false)
        .resizable(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(false)
        .skip_taskbar(true)
        .disable_drag_drop_handler()
        .build()
        .map_err(|error| error.to_string())?;
    if let Err(error) = surface.set_position(display.position).and_then(|_| surface.set_size(display.size)) {
        let _ = surface.close();
        return Err(error.to_string());
    }
    // Sobe acima dos aplicativos abertos e volta ao nível comum, para não cobrir a barra do Windows nem a do Tokibi.
    let _ = surface.set_always_on_top(true);
    let _ = surface.set_always_on_top(false);
    let _ = surface.set_focus();
    Ok(())
}

/// Abre (ou atualiza) o modo de edição sobre um monitor.
///
/// # Parâmetros
/// - `window`: janela principal.
/// - `monitor`: nome do monitor a cobrir.
/// - `state`: layout, widgets da barra e aparência, em JSON; a janela de edição só os lê e devolve mudanças pela janela principal.
#[tauri::command]
pub async fn desktop_edit_open(window: WebviewWindow, monitor: String, state: serde_json::Value) -> Result<(), String> {
    require_main(&window)?;
    if !edit_json_fits(&state) {
        return Err("Dados da edição grandes demais.".into());
    }
    let app = window.app_handle().clone();
    let display = displays(&app)?
        .into_iter()
        .find(|display| display.id == monitor)
        .ok_or("Monitor indisponível.")?;
    {
        let shared = app.state::<DesktopAreaState>();
        let mut config = shared.0.lock().map_err(|error| error.to_string())?;
        config.edit = Some(state.clone());
    }
    if let Some(existing) = app.get_webview_window(EDIT_LABEL) {
        let _ = existing.set_position(display.position);
        let _ = existing.set_size(display.size);
        let _ = app.emit_to(EDIT_LABEL, EDIT_STATE_EVENT, state);
        let _ = existing.set_focus();
        return Ok(());
    }
    // Minimiza os programas abertos (a janela principal inclusive) para a edição aparecer sobre a área de trabalho limpa.
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.minimize();
    }
    let _ = crate::deck_actions::send_key_chord(&[VK_LWIN, VIRTUAL_KEY(u16::from(b'M'))]);
    let _ = tauri::async_runtime::spawn_blocking(|| std::thread::sleep(Duration::from_millis(500))).await;
    create_edit_surface(&app, &display)?;
    announce_editing(&app, true);
    Ok(())
}

/// Entrega à janela de edição o estado que a janela principal guardou ao abri-la.
/// `window` precisa ser a janela de edição.
#[tauri::command]
pub fn desktop_edit_state(window: WebviewWindow) -> Result<serde_json::Value, String> {
    require_edit(&window)?;
    let app = window.app_handle();
    let shared = app.state::<DesktopAreaState>();
    let config = shared.0.lock().map_err(|error| error.to_string())?;
    config.edit.clone().ok_or_else(|| "Edição indisponível.".to_owned())
}

/// Leva à janela principal uma mudança feita na edição; ela valida, guarda e reenvia as preferências.
///
/// # Parâmetros
/// - `window`: janela de edição.
/// - `change`: mudança em JSON (widgets da área, da barra ou pedido de abrir os ajustes de um widget).
#[tauri::command]
pub fn desktop_edit_commit(window: WebviewWindow, change: serde_json::Value) -> Result<(), String> {
    require_edit(&window)?;
    if !edit_json_fits(&change) {
        return Err("Mudança grande demais.".into());
    }
    window
        .app_handle()
        .emit_to("main", EDIT_COMMIT_EVENT, change)
        .map_err(|error| error.to_string())
}

/// Fecha o modo de edição. Pode vir da janela principal ou da própria janela de edição.
/// `window` identifica o remetente nativo.
#[tauri::command]
pub async fn desktop_edit_close(window: WebviewWindow) -> Result<(), String> {
    if window.label() != "main" && !is_edit_label(window.label()) {
        return Err("Operação indisponível nesta janela.".into());
    }
    if let Some(surface) = window.app_handle().get_webview_window(EDIT_LABEL) {
        let _ = surface.close();
    }
    Ok(())
}

/// Limpa o estado da edição e avisa a janela principal e as janelas de widgets que ela terminou.
/// `app` fornece o estado e as janelas.
fn edit_closed(app: &AppHandle) {
    if let Some(shared) = app.try_state::<DesktopAreaState>() {
        if let Ok(mut config) = shared.0.lock() {
            config.edit = None;
        }
    }
    announce_editing(app, false);
    let _ = app.emit_to("main", EDIT_CLOSED_EVENT, ());
    // A janela principal volta pelo Core, sem depender de a página dela estar acordada.
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.unminimize();
        let _ = main.show();
        let _ = main.set_focus();
    }
}

/// Registra o estado e fecha as janelas de widgets (e a de edição) quando a janela principal é destruída.
/// `builder` é o construtor do aplicativo.
pub fn install(builder: tauri::Builder<Wry>) -> tauri::Builder<Wry> {
    builder.manage(DesktopAreaState::default()).on_window_event(|window, event| {
        if window.label() == "main" && matches!(event, WindowEvent::Destroyed) {
            let app = window.app_handle();
            for label in area_labels(app) {
                if let Some(surface) = app.get_webview_window(&label) {
                    let _ = surface.close();
                }
            }
            if let Some(surface) = app.get_webview_window(EDIT_LABEL) {
                let _ = surface.close();
            }
        }
        if is_edit_label(window.label()) && matches!(event, WindowEvent::Destroyed) {
            edit_closed(window.app_handle());
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Monta um cartão de teste.
    fn card(uid: &str, id: &str, col: u32, row: u32, w: u32, h: u32) -> Card {
        Card { uid: uid.into(), id: id.into(), col, row, w, h, config: None }
    }

    #[test]
    fn normalize_layout_drops_invalid_repeated_and_overlapping_cards() {
        let layout = normalize_layout(Layout {
            style: "desconhecido".into(),
            widgets: vec![
                card("a1", "clock", 0, 0, 2, 1),
                card("a2", "clock", 1, 0, 2, 1),
                card("a1", "date", 5, 0, 1, 1),
                card("a3", "agenda", 5, 0, 1, 1),
                card("B4", "date", 5, 0, 1, 1),
                card("a5", "date", 5, 0, 7, 1),
                card("a6", "date", 70, 0, 1, 1),
                card("a7", "date", 5, 0, 1, 1),
            ],
        });
        assert_eq!(layout.style, "vidro");
        let uids: Vec<&str> = layout.widgets.iter().map(|card| card.uid.as_str()).collect();
        assert_eq!(uids, ["a1", "a7"]);
    }

    #[test]
    fn card_config_is_kept_only_for_configurable_widgets_within_limits() {
        let with = |uid: &str, id: &str, col: u32, config: String| {
            let mut item = card(uid, id, col, 0, 1, 1);
            item.config = Some(config);
            item
        };
        let layout = normalize_layout(Layout {
            style: "vidro".into(),
            widgets: vec![
                with("a1", "note", 0, "{\"text\":\"oi\"}".into()),
                with("a2", "date", 1, "{\"text\":\"oi\"}".into()),
                with("a3", "note", 2, "x".repeat(MAX_CONFIG + 1)),
                with("a4", "note", 3, "linha\nquebrada".into()),
            ],
        });
        let kept: Vec<(&str, bool)> = layout.widgets.iter().map(|card| (card.uid.as_str(), card.config.is_some())).collect();
        assert_eq!(kept, [("a1", true), ("a2", false), ("a3", false), ("a4", false)]);
    }

    #[test]
    fn normalize_input_limits_monitors_and_names() {
        let mut layouts = HashMap::new();
        for index in 0..12 {
            layouts.insert(format!("m{index}"), Layout { style: "escuro".into(), widgets: Vec::new() });
        }
        layouts.insert(String::new(), Layout { style: "escuro".into(), widgets: Vec::new() });
        layouts.insert("x".repeat(MAX_MONITOR_ID + 1), Layout { style: "escuro".into(), widgets: Vec::new() });
        let (visible, kept) = normalize_input(AreaInput { visible: true, layouts });
        assert!(visible);
        assert_eq!(kept.len(), MAX_MONITORS);
        assert!(kept.keys().all(|name| !name.is_empty() && name.len() <= MAX_MONITOR_ID));
    }

    #[test]
    fn edit_label_is_only_the_edit_window() {
        assert!(is_edit_label("tokibi-edit"));
        assert!(!is_edit_label("tokibi-edit-1"));
        assert!(!is_edit_label("tokibi-area-1"));
        assert!(!is_edit_label("main"));
    }

    #[test]
    fn edit_json_limit_is_enforced() {
        assert!(edit_json_fits(&serde_json::json!({ "layout": [] })));
        assert!(!edit_json_fits(&serde_json::Value::String("x".repeat(MAX_EDIT_JSON))));
    }

    #[test]
    fn area_labels_are_recognized() {
        assert!(is_area_label("tokibi-area-1"));
        assert!(is_area_label("tokibi-area-12"));
        assert!(!is_area_label("tokibi-area-0"));
        assert!(!is_area_label("tokibi-area-01"));
        assert!(!is_area_label("tokibi-area-"));
        assert!(!is_area_label("tokibi-taskbar"));
        assert!(!is_area_label("main"));
    }
}
