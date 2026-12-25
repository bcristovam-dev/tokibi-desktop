//! Janela do visual Tokibi que ocupa a faixa do Explorer sem substituir seus controles.

use std::{
    cell::{Cell, RefCell},
    collections::HashMap,
    ptr::{null, null_mut},
    sync::{mpsc, Mutex},
    time::{Duration, Instant},
};

use crate::taskbar_shell::{window_region_matches, NativeGeometry, Replacement};
use serde::{Deserialize, Serialize};
use tauri::{
    AppHandle, Emitter, EventTarget, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, WindowEvent, Wry,
};
use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON, VK_RBUTTON};
use windows_sys::Win32::{
    Foundation::{HWND, POINT as WinPoint, RECT as WinRect},
    Graphics::Gdi::{
        CombineRgn, CreateRectRgn, DeleteObject, GetMonitorInfoW, MonitorFromWindow,
        SetWindowRgn, MONITORINFO, MONITOR_DEFAULTTOPRIMARY, RGN_OR,
    },
    System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_DWORD},
    UI::{
        Accessibility::{SetWinEventHook, UnhookWinEvent, HWINEVENTHOOK},
        Shell::{SHAppBarMessage, ABM_GETSTATE, ABS_AUTOHIDE, APPBARDATA, ShellExecuteW},
        WindowsAndMessaging::{
            FindWindowW, GetCursorPos, GetWindow, GetWindowLongPtrW, GetWindowRect, GetWindowThreadProcessId,
            IsWindow, IsWindowVisible, KillTimer, SetTimer, SetWindowLongPtrW,
            SetWindowPos, ShowWindow, EVENT_OBJECT_HIDE, EVENT_SYSTEM_FOREGROUND, GWL_EXSTYLE, GWL_STYLE, GW_HWNDPREV,
            SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOOWNERZORDER, SWP_NOSIZE,
            SWP_NOZORDER, SW_HIDE, SW_SHOWNOACTIVATE, SW_SHOWNORMAL, WINEVENT_OUTOFCONTEXT,
            WS_EX_APPWINDOW, WS_EX_CLIENTEDGE, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
            WS_EX_TOPMOST, WS_EX_WINDOWEDGE, WS_OVERLAPPEDWINDOW, WS_POPUP,
        },
    },
};

const TASKBAR_ADVANCED_KEY: &str = "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced";

/// Preferências efetivas do Explorer que influenciam a disposição da barra Tokibi.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowsTaskbarPreferences {
    position: String,
    alignment: String,
    icon_size: String,
    auto_hide: bool,
    apps_on_monitors: String,
    combine_labels: String,
    combine_labels_secondary: String,
}

/// Detecta a borda que contém a barra principal do Explorer no monitor principal.
///
/// # Retorno
/// Nome da borda observada ou `Desconhecida` se o Explorer ou a geometria não estiverem disponíveis.
fn windows_taskbar_position() -> String {
    let class: Vec<u16> = "Shell_TrayWnd".encode_utf16().chain([0]).collect();
    let hwnd = unsafe { FindWindowW(class.as_ptr(), std::ptr::null()) };
    if hwnd.is_null() {
        return "Desconhecida".into();
    }
    let mut bar = WinRect::default();
    if unsafe { GetWindowRect(hwnd, &mut bar) } == 0 {
        return "Desconhecida".into();
    }
    let monitor_handle = unsafe { MonitorFromWindow(hwnd, MONITOR_DEFAULTTOPRIMARY) };
    let mut monitor = MONITORINFO {
        cbSize: std::mem::size_of::<MONITORINFO>() as u32,
        ..Default::default()
    };
    if unsafe { GetMonitorInfoW(monitor_handle, &mut monitor) } == 0 {
        return "Desconhecida".into();
    }
    let screen = monitor.rcMonitor;
    let is_vertical = bar.bottom - bar.top > bar.right - bar.left;
    let position = if is_vertical && (bar.left - screen.left).abs() <= 2 { "Esquerda" }
    else if is_vertical && (bar.right - screen.right).abs() <= 2 { "Direita" }
    else if !is_vertical && (bar.bottom - screen.bottom).abs() <= 2 { "Inferior" }
    else if !is_vertical && (bar.top - screen.top).abs() <= 2 { "Superior" }
    else { "Desconhecida" };
    position.into()
}

/// Lê um valor DWORD opcional das preferências do Explorer sem criar nem alterar chaves.
///
/// # Parâmetros
/// - `name`: nome fixo do valor solicitado na chave de configurações da barra.
///
/// # Retorno
/// O número salvo pelo Windows ou `None` quando a configuração ainda não existe ou não pode ser lida.
fn windows_taskbar_dword(name: &str) -> Option<u32> {
    let key: Vec<u16> = TASKBAR_ADVANCED_KEY.encode_utf16().chain([0]).collect();
    let value: Vec<u16> = name.encode_utf16().chain([0]).collect();
    let mut result = 0u32;
    let mut size = std::mem::size_of::<u32>() as u32;
    let status = unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            key.as_ptr(),
            value.as_ptr(),
            RRF_RT_REG_DWORD,
            std::ptr::null_mut(),
            (&mut result as *mut u32).cast(),
            &mut size,
        )
    };
    (status == 0 && size == std::mem::size_of::<u32>() as u32).then_some(result)
}

/// Converte as opções atuais do Explorer em rótulos simples para a configuração da barra.
///
/// # Retorno
/// Preferências conhecidas da barra. Valores ausentes usam o padrão atual do Windows.
pub fn taskbar_windows_preferences() -> WindowsTaskbarPreferences {
    let alignment = match windows_taskbar_dword("TaskbarAl").unwrap_or(1) {
        0 => "Esquerda",
        _ => "Centro",
    };
    let icon_size = match windows_taskbar_dword("TaskbarSi").unwrap_or(1) {
        0 => "Pequenos",
        2 => "Grandes",
        _ => "Padrão",
    };
    let combine_labels = match windows_taskbar_dword("TaskbarGlomLevel").unwrap_or(0) {
        1 => "Quando a barra estiver cheia",
        2 => "Nunca",
        _ => "Sempre",
    };
    let combine_labels_secondary = match windows_taskbar_dword("MMTaskbarGlomLevel")
        .or_else(|| windows_taskbar_dword("TaskbarGlomLevel"))
        .unwrap_or(0)
    {
        1 => "Quando a barra estiver cheia",
        2 => "Nunca",
        _ => "Sempre",
    };
    let apps_on_monitors = match windows_taskbar_dword("MMTaskbarMode").unwrap_or(0) {
        1 => "Barra principal e barra da janela",
        2 => "Barra da janela",
        _ => "Todas as barras",
    };
    let mut appbar = APPBARDATA {
        cbSize: std::mem::size_of::<APPBARDATA>() as u32,
        ..Default::default()
    };
    let auto_hide = unsafe {
        SHAppBarMessage(ABM_GETSTATE, &mut appbar) & ABS_AUTOHIDE as usize != 0
    };
    WindowsTaskbarPreferences {
        position: windows_taskbar_position(),
        alignment: alignment.into(),
        icon_size: icon_size.into(),
        auto_hide,
        apps_on_monitors: if windows_taskbar_dword("MMTaskbarEnabled").unwrap_or(1) == 0 {
            "Somente monitor principal".into()
        } else {
            apps_on_monitors.into()
        },
        combine_labels: combine_labels.into(),
        combine_labels_secondary: combine_labels_secondary.into(),
    }
}

/// Devolve as opções efetivas de alinhamento, tamanho, rótulos e múltiplos monitores do Explorer.
#[tauri::command]
pub fn taskbar_windows_preferences_command(
    window: WebviewWindow,
) -> Result<WindowsTaskbarPreferences, String> {
    require_label(&window, "main")?;
    Ok(taskbar_windows_preferences())
}

const LABEL: &str = "tokibi-taskbar";
const SECONDARY_PREFIX: &str = "tokibi-taskbar-secondary-";

/// Aceita o rótulo principal ou um rótulo gerado a partir de um HWND complementar.
/// `label` vem do registro nativo de janelas do Tauri.
pub(crate) fn is_surface_label(label: &str) -> bool {
    label == LABEL || label.strip_prefix(SECONDARY_PREFIX)
        .is_some_and(|id| id.parse::<usize>().is_ok_and(|hwnd| hwnd != 0))
}

/// Lista os rótulos nativos que podem receber atualizações do Notch.
/// `app` fornece as WebViews ainda registradas.
pub(crate) fn surface_labels(app: &AppHandle) -> Vec<String> {
    app.webview_windows().into_keys().filter(|label| is_surface_label(label)).collect()
}

/// Gera um rótulo estável enquanto `hwnd` identificar a mesma barra complementar.
fn secondary_label(hwnd: isize) -> String {
    format!("{SECONDARY_PREFIX}{}", hwnd as usize)
}
// Reserva altura para abrir o Notch acima da barra. A região Win32 recorta a área ociosa.
const WINDOW_HEIGHT: f64 = 800.0;
const FOREGROUND_SETTLE: Duration = Duration::from_millis(650);

/// Acompanha mudanças da janela ativa na mesma thread que controla a barra.
#[derive(Clone, Copy)]
struct StackWatch {
    hook: HWINEVENTHOOK,
    hide_hook: HWINEVENTHOOK,
    timer: usize,
    visibility_timer: usize,
    settle_until: Instant,
}

/// Janelas nativas observadas sem consultar a UI Automation, para ocultar o Tokibi durante a animação.
#[derive(Clone, Copy)]
struct StackSurface {
    shell: HWND,
    content: HWND,
    /// Última faixa física que recebeu um recorte do Tokibi.
    bounds: WinRect,
    /// Indica que a mesma superfície pode voltar assim que o Explorer terminar a animação.
    retracted: bool,
}

impl StackSurface {
    /// Verifica se a ilha voltou à mesma faixa física antes de reaproveitar o desenho anterior.
    unsafe fn is_exposed(self) -> bool {
        let mut rect = WinRect::default();
        IsWindowVisible(self.content) != 0
            && GetWindowRect(self.shell, &mut rect) != 0
            && rect.left == self.bounds.left && rect.right == self.bounds.right
            && rect.top == self.bounds.top && rect.bottom == self.bounds.bottom
    }
}

/// Limites físicos em tela usados para fechar o Notch da barra ao clicar fora dele.
struct NotchOutsideWatch {
    window: WebviewWindow,
    panel: WinRect,
    trigger: WinRect,
    prev_buttons_down: bool,
}

thread_local! {
    static STACK_WATCH: Cell<Option<StackWatch>> = const { Cell::new(None) };
    static STACK_SURFACES: RefCell<HashMap<HWND, StackSurface>> = RefCell::new(HashMap::new());
    static NOTCH_OUTSIDE_WATCH: RefCell<Option<NotchOutsideWatch>> = const { RefCell::new(None) };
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
    Mosaico,
}

/// Tom dos blocos de ícone do formato Mosaico, escolhido pelo usuário.
#[derive(Clone, Copy, Default, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
enum TileTone {
    Branco,
    Claro,
    #[default]
    Azulado,
    Grafite,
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

/// Limite de widgets na lista da barra; o mesmo número vale na interface (`MAX_TASKBAR_WIDGETS`).
const MAX_BAR_WIDGETS: usize = 24;
/// Monitores complementares com lista própria; o mesmo número vale na interface (`MAX_BAR_MONITORS`).
const MAX_BAR_MONITORS: usize = 8;
/// Tamanho máximo do identificador de monitor (nome do monitor no Windows).
const MAX_BAR_MONITOR_ID: usize = 96;

/// Widgets da barra que leem mídia, clima ou métricas do Core e, por isso, liberam a superfície de dados.
const DATA_WIDGET_IDS: [&str; 19] = ["media", "wnow", "sys", "net", "claude", "prs", "waiting", "disks", "bat", "shortcut", "favs", "recent", "emoji", "shots", "shelf", "kbd", "picker", "clip", "conv"];

/// Um widget da barra de tarefas escolhido na aba Área de Trabalho; a posição na lista é a ordem na barra.
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BarWidget {
    /// Identificador do catálogo: 1 a 16 caracteres `a-z` ou `0-9`.
    id: String,
    /// Largura de 1× a 4×.
    size: u8,
    /// `false` mantém o item na lista, mas fora da barra.
    enabled: bool,
    /// Configuração do widget (JSON curto como texto); só vale em widgets configuráveis.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    config: Option<String>,
    /// `"left"` fixa o widget à esquerda dos ícones do Windows; ausente vale direita.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    side: Option<String>,
}

/// Widgets da barra que guardam configuração própria (cidades, data, texto).
const BAR_CONFIG_IDS: [&str; 9] = ["world", "count", "note", "shortcut", "favs", "conv", "emoji", "shelf", "kbd"];
/// Tamanho máximo, em caracteres, da configuração de um widget da barra.
const MAX_BAR_CONFIG: usize = 2000;

/// Decide se a configuração de um widget da barra pode ser guardada: só widgets configuráveis,
/// até `MAX_BAR_CONFIG` caracteres e sem caracteres de controle. `widget` vem da janela principal.
fn bar_config_allowed(widget: &BarWidget) -> bool {
    match &widget.config {
        Some(config) => {
            BAR_CONFIG_IDS.contains(&widget.id.as_str())
                && config.chars().count() <= MAX_BAR_CONFIG
                && !config.chars().any(char::is_control)
        }
        None => true,
    }
}

/// Valida a lista de widgets recebida da janela principal antes de guardá-la.
///
/// # Parâmetros
/// - `widgets`: lista enviada pela interface, que pode vir adulterada ou de outra versão.
///
/// # Retorno
/// A lista sem itens com id inválido, tamanho fora de 1..=4 ou repetidos, limitada a `MAX_BAR_WIDGETS`.
fn normalize_bar_widgets(widgets: Vec<BarWidget>) -> Vec<BarWidget> {
    let mut seen = std::collections::HashSet::new();
    widgets
        .into_iter()
        // Configuração recusada some, mas o widget continua valendo.
        .map(|mut widget| {
            if !bar_config_allowed(&widget) {
                widget.config = None;
            }
            // Só "left" tem sentido; qualquer outro valor volta ao padrão (direita).
            widget.side = widget.side.filter(|side| side == "left");
            widget
        })
        .filter(|widget| {
            (1..=16).contains(&widget.id.len())
                && widget.id.bytes().all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit())
                && (1..=4).contains(&widget.size)
        })
        // O primeiro item de cada id vale; repetições seguintes são descartadas.
        .filter(|widget| seen.insert(widget.id.clone()))
        .take(MAX_BAR_WIDGETS)
        .collect()
}

/// Valida as listas dos monitores complementares: nome plausível, no máximo `MAX_BAR_MONITORS` e cada lista
/// com as mesmas regras da principal. `lists` vem da janela principal e não é confiável.
fn normalize_monitor_widgets(lists: HashMap<String, Vec<BarWidget>>) -> HashMap<String, Vec<BarWidget>> {
    lists
        .into_iter()
        .filter(|(monitor, _)| {
            !monitor.is_empty() && monitor.len() <= MAX_BAR_MONITOR_ID && !monitor.chars().any(char::is_control)
        })
        .take(MAX_BAR_MONITORS)
        .map(|(monitor, widgets)| (monitor, normalize_bar_widgets(widgets)))
        .collect()
}

/// Diz se `widgets` tem algum item ligado que precisa de mídia, clima ou métricas.
fn list_needs_data(widgets: &[BarWidget]) -> bool {
    widgets
        .iter()
        .any(|widget| widget.enabled && DATA_WIDGET_IDS.contains(&widget.id.as_str()))
}

/// Abertura do painel inferior solicitada pela janela principal.
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
enum NotchOpenMode {
    Click,
    Hover,
}

/// Posicionamento do widget do Notch entre os ícones da barra nos formatos Enseada, Obsidiana e Mosaico.
#[derive(Clone, Copy, Default, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
enum BottomPosition {
    #[default]
    Side,
    Balanced,
    #[serde(rename = "after-1")]
    After1,
    #[serde(rename = "after-2")]
    After2,
    #[serde(rename = "after-3")]
    After3,
    #[serde(rename = "after-4")]
    After4,
}

/// Preferências da aba Notch que afetam o atalho e o painel da barra.
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct NotchSettings {
    bottom_enabled: bool,
    bottom_mode: NotchOpenMode,
    #[serde(default)]
    bottom_position: BottomPosition,
    initial_module: crate::top_notch::TabId,
    #[serde(default = "crate::top_notch::default_visible_tabs")]
    visible_tabs: Vec<crate::top_notch::TabId>,
    #[serde(default)]
    widgets: Vec<crate::top_notch::Widget>,
    /// Opções dos cartões da aba Widgets deste Notch.
    #[serde(default)]
    widget_options: std::collections::BTreeMap<crate::top_notch::Widget, crate::notch_cards::CardOptions>,
    #[serde(default)]
    pages: Vec<crate::top_notch::Page>,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    taskbar_style: Style,
    taskbar_format: Format,
    taskbar_height: Height,
    /// Tom dos blocos do Mosaico; versões antigas das preferências não têm o campo.
    #[serde(default)]
    taskbar_tile_tone: TileTone,
    /// Barra de ponta a ponta. Só o Core liga, nas barras dos outros monitores; o valor vindo da página é trocado.
    #[serde(default)]
    taskbar_fill: bool,
    widgets: Widgets,
    /// Lista de widgets da barra; ausente em preferências antigas, que migram de `widgets` na interface.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    taskbar_widgets: Option<Vec<BarWidget>>,
    /// Widgets das barras dos outros monitores, pelo nome do monitor no Windows. Quem não está aqui fica sem widgets.
    #[serde(default, skip_serializing_if = "HashMap::is_empty")]
    taskbar_monitor_widgets: HashMap<String, Vec<BarWidget>>,
    /// Succubus passeando em cima da barra (ligada por padrão para quem ainda não tinha a opção).
    #[serde(default = "default_true")]
    taskbar_pet: bool,
    notch: Option<NotchSettings>,
}

fn default_true() -> bool {
    true
}

impl Settings {
    /// Calcula modo e largura em DIPs para dividir os ícones somente nos formatos suportados.
    ///
    /// # Retorno
    /// Tupla `(split_mode, gap_dip)`, onde `0` desativa a divisão, `-1` divide ao meio e `1..=4` divide após N ícones.
    fn split_params(&self) -> (i32, i32) {
        if !matches!(self.taskbar_format, Format::Enseada | Format::Obsidiana | Format::Mosaico) {
            return (0, 0);
        }
        let Some(notch) = self.notch.as_ref() else {
            return (0, 0);
        };
        if !notch.bottom_enabled {
            return (0, 0);
        }
        let mode = match notch.bottom_position {
            BottomPosition::Side => 0,
            BottomPosition::Balanced => -1,
            BottomPosition::After1 => 1,
            BottomPosition::After2 => 2,
            BottomPosition::After3 => 3,
            BottomPosition::After4 => 4,
        };
        if mode == 0 {
            (0, 0)
        } else {
            (mode, 248)
        }
    }

    /// Widgets da barra `label`: a principal usa a própria lista e as complementares, a do monitor em que estão.
    ///
    /// # Parâmetros
    /// - `label`: rótulo nativo da janela da barra.
    /// - `monitor`: monitor da barra complementar, medido pelo Core; ignorado na principal.
    fn widgets_of(&self, label: &str, monitor: Option<&str>) -> &[BarWidget] {
        if label == LABEL {
            return self.taskbar_widgets.as_deref().unwrap_or_default();
        }
        monitor
            .and_then(|monitor| self.taskbar_monitor_widgets.get(monitor))
            .map(Vec::as_slice)
            .unwrap_or_default()
    }
}

#[derive(Default)]
struct TaskbarSettings(Mutex<Option<Settings>>);

/// Monitor de cada barra complementar aberta, pelo rótulo da janela. Só o Core escreve aqui, a partir da posição medida.
#[derive(Default)]
struct SurfaceMonitors(Mutex<HashMap<String, String>>);

/// Devolve o monitor da barra complementar `label`; a principal não tem entrada.
/// `app` fornece o estado mantido pelo Core.
pub(crate) fn surface_monitor(app: &AppHandle, label: &str) -> Option<String> {
    let state = app.state::<SurfaceMonitors>();
    let monitor = state.0.lock().ok()?.get(label).cloned();
    monitor
}

/// Guarda em que monitor está a barra complementar `label`.
///
/// # Parâmetros
/// - `app`: estado mantido pelo Core.
/// - `label`: rótulo da janela complementar.
/// - `monitor`: nome do monitor medido pela posição da barra.
///
/// # Retorno
/// `true` quando a barra é nova ou mudou de monitor.
fn remember_monitor(app: &AppHandle, label: &str, monitor: &str) -> bool {
    let state = app.state::<SurfaceMonitors>();
    let Ok(mut monitors) = state.0.lock() else { return false };
    let previous = monitors.insert(label.to_owned(), monitor.to_owned());
    previous.as_deref() != Some(monitor)
}

/// Confere se a janela da barra está aberta e se pode receber dados do Notch.
/// `app` fornece o estado aprovado pela janela principal e a janela vinculada a ele.
pub(crate) fn notch_is_enabled(app: &AppHandle) -> bool {
    app.get_webview_window(LABEL).is_some()
        && app.state::<TaskbarSettings>().0.lock().is_ok_and(|settings| {
            settings.as_ref().is_some_and(|settings| {
                settings.notch.as_ref().is_none_or(|notch| notch.bottom_enabled)
            })
        })
}

/// Diz se a barra `label` mostra algum widget que lê mídia, clima ou métricas.
/// `app` fornece o estado aprovado pela janela principal.
fn surface_needs_data(app: &AppHandle, label: &str) -> bool {
    let monitor = surface_monitor(app, label);
    app.state::<TaskbarSettings>().0.lock().is_ok_and(|settings| {
        settings
            .as_ref()
            .is_some_and(|settings| list_needs_data(settings.widgets_of(label, monitor.as_deref())))
    })
}

/// Confere se a barra está aberta e se algum widget ligado, em qualquer monitor presente, lê mídia, clima ou métricas.
/// `app` fornece o estado aprovado pela janela principal.
pub(crate) fn widgets_need_data(app: &AppHandle) -> bool {
    app.get_webview_window(LABEL).is_some()
        && surface_labels(app).iter().any(|label| surface_needs_data(app, label))
}

/// Diz se a janela `label` é uma barra do Tokibi com algum dos widgets `ids` ligado.
/// `app` fornece o estado aprovado pela janela principal.
pub(crate) fn surface_has_widget(app: &AppHandle, label: &str, ids: &[&str]) -> bool {
    is_surface_label(label) && ids.iter().any(|id| bar_widget(app, label, id).is_some())
}

/// Procura o widget `id` ligado na barra `label`. Cada barra só enxerga a própria lista.
/// `app` fornece o estado aprovado pela janela principal.
fn bar_widget(app: &AppHandle, label: &str, id: &str) -> Option<BarWidget> {
    let monitor = surface_monitor(app, label);
    // O estado gerenciado precisa viver até o fim da função, senão o `lock` aponta para um temporário.
    let state = app.state::<TaskbarSettings>();
    let guard = state.0.lock().ok()?;
    let found = guard
        .as_ref()?
        .widgets_of(label, monitor.as_deref())
        .iter()
        .find(|widget| widget.enabled && widget.id == id)
        .cloned();
    found
}

/// Diz se o widget `id` está ligado na barra `label`.
/// `app` fornece o estado aprovado pela janela principal.
pub(crate) fn has_bar_widget(app: &AppHandle, label: &str, id: &str) -> bool {
    bar_widget(app, label, id).is_some()
}

/// Devolve a configuração do widget `id` quando ele está ligado na barra `label`.
/// `app` fornece o estado aprovado pela janela principal.
pub(crate) fn bar_widget_config(app: &AppHandle, label: &str, id: &str) -> Option<String> {
    bar_widget(app, label, id)?.config
}

/// Largura e configuração do widget `id`, ligado na barra `label`, para o painel de opções.
/// `app` fornece o estado aprovado pela janela principal.
pub(crate) fn bar_widget_options(app: &AppHandle, label: &str, id: &str) -> Option<(u8, Option<String>)> {
    bar_widget(app, label, id).map(|widget| (widget.size, widget.config))
}

/// Confere um widget da barra com as regras da lista guardada e devolve a configuração aceita; `None` recusa o widget.
///
/// # Parâmetros
/// - `id` e `size`: tipo e largura.
/// - `config`: configuração em JSON.
pub(crate) fn checked_bar_widget(id: &str, size: u8, config: Option<String>) -> Option<Option<String>> {
    let widget = BarWidget { id: id.to_owned(), size, enabled: true, config, side: None };
    normalize_bar_widgets(vec![widget]).pop().map(|widget| widget.config)
}

/// Diz se alguma barra pode receber dados de mídia, clima e métricas: pelo Notch inferior ou por widgets ligados.
/// `app` fornece o estado aprovado pela janela principal.
pub(crate) fn data_surface_enabled(app: &AppHandle) -> bool {
    notch_is_enabled(app) || widgets_need_data(app)
}

/// Diz se a barra `label` pode ler dados de mídia, clima e métricas: pelo Notch inferior ou pelos widgets dela.
/// `app` fornece o estado aprovado pela janela principal.
pub(crate) fn surface_reads_data(app: &AppHandle, label: &str) -> bool {
    notch_is_enabled(app) || surface_needs_data(app, label)
}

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

/// Limites em pixels CSS enviados pelo Notch da barra para observar cliques externos no desktop.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NotchOutsideWatchBounds {
    panel: Rect,
    trigger: Rect,
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Action {
    Music,
    Settings,
    Widgets,
    /// Gerenciador de Tarefas, do menu do botão direito.
    TaskManager,
    /// Configurações da barra de tarefas do Windows, do menu do botão direito.
    TaskbarSettings,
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
        .manage(SurfaceMonitors::default())
        .manage(TaskbarReplacement::default())
        .on_window_event(|window, event| {
            if is_surface_label(window.label())
                && matches!(event, WindowEvent::CloseRequested { .. })
            {
                if let Ok(hwnd) = window.hwnd() {
                    STACK_SURFACES.with_borrow_mut(|surfaces| { surfaces.remove(&hwnd.0); });
                }
            }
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
                    close_secondary_surfaces(app);
                    if let Some(bar) = app.get_webview_window(LABEL) { let _ = bar.close(); }
                }
                LABEL => {
                    close_secondary_surfaces(app);
                    let _ = app.emit_to("main", "taskbar-closed", ());
                }
                label if is_surface_label(label) => {
                    if let Ok(mut monitors) = app.state::<SurfaceMonitors>().0.lock() {
                        monitors.remove(label);
                    }
                }
                _ => {}
            }
        })
}

/// Autoriza `window` pelo rótulo previsto em `allowed`. O grupo da barra tem origem nativa.
fn require_label(window: &WebviewWindow, allowed: &str) -> Result<(), String> {
    if window.label() == allowed || (allowed == LABEL && is_surface_label(window.label())) {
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
    mut settings: Settings,
) -> Result<(), String> {
    require_label(&window, "main")?;
    let app = window.app_handle();
    let existing = app.get_webview_window(LABEL);
    if !enabled {
        release_replacement(app, true);
        return existing.map_or(Ok(()), |bar| bar.close().map_err(|error| error.to_string()));
    }
    if let Some(notch) = settings.notch.as_mut() {
        notch.widgets = crate::top_notch::normalize_widgets(std::mem::take(&mut notch.widgets));
        notch.widget_options = crate::top_notch::normalize_widget_options(std::mem::take(&mut notch.widget_options), &notch.widgets);
        notch.pages = crate::top_notch::normalize_pages(std::mem::take(&mut notch.pages));
        (notch.initial_module, notch.visible_tabs) = crate::top_notch::normalize_tabs(
            notch.initial_module,
            std::mem::take(&mut notch.visible_tabs),
            !notch.widgets.is_empty(),
            &notch.pages,
        );
    }

    if let Some(widgets) = settings.taskbar_widgets.take() {
        settings.taskbar_widgets = Some(normalize_bar_widgets(widgets));
    }
    settings.taskbar_monitor_widgets = normalize_monitor_widgets(std::mem::take(&mut settings.taskbar_monitor_widgets));

    *app.state::<TaskbarSettings>()
        .0
        .lock()
        .map_err(|error| error.to_string())? = Some(settings.clone());
    // Um widget de mídia recém-ligado acorda o leitor de mídia sem esperar o próximo ciclo.
    if existing.is_some() && widgets_need_data(app) {
        if let Some(media) = app.try_state::<crate::media_smtc::MediaHandle>() {
            media.wake();
        }
    }
    if let Some(bar) = existing {
        if let Ok(mut replacement) = app.state::<TaskbarReplacement>().0.lock() {
            if let Some(session) = replacement.session.as_mut() {
                session.set_split(settings.split_params());
            }
        }
        // Os monitores complementares acompanham o estilo, cada um com os próprios widgets.
        for label in surface_labels(app).into_iter().filter(|label| label != LABEL) {
            let own = surface_settings(settings.clone(), &label, surface_monitor(app, &label).as_deref());
            let _ = app.emit_to(label, "taskbar-settings", own);
        }
        return bar
            .emit_to(LABEL, "taskbar-settings", surface_settings(settings, LABEL, None))
            .map_err(|error| error.to_string());
    }
    if !activate {
        return Ok(());
    }
    let windows_preferences = taskbar_windows_preferences();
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
    let y = if windows_preferences.position == "Superior" {
        monitor.position().y
    } else {
        work.position.y + (work.size.height - height) as i32
    };
    let position = PhysicalPosition::new(work.position.x, y);

    let created = create_surface(app, LABEL, position, PhysicalSize::new(work.size.width, height), scale);
    if created.is_ok() && data_surface_enabled(app) {
        if let Some(media) = app.try_state::<crate::media_smtc::MediaHandle>() {
            media.wake();
        }
    }
    created
}

/// Abre uma superfície oculta até o renderer aplicar seu recorte.
/// `app` registra a janela. `label` identifica a barra do Explorer. `position` e `size`
/// estão em pixels físicos. `scale` converte essas medidas para a configuração inicial do Tauri.
fn create_surface(
    app: &AppHandle,
    label: &str,
    position: PhysicalPosition<i32>,
    size: PhysicalSize<u32>,
    scale: f64,
) -> Result<(), String> {
    let bar = WebviewWindowBuilder::new(app, label, WebviewUrl::App("index.html".into()))
        .title("Barra do Tokibi")
        .position(f64::from(position.x) / scale, f64::from(position.y) / scale)
        .inner_size(
            f64::from(size.width) / scale,
            f64::from(size.height) / scale,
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
        .and_then(|_| bar.set_size(size))
    {
        let _ = bar.close();
        return Err(error.to_string());
    }
    Ok(())
}

/// Encerra as WebViews complementares do registro de `app`.
fn close_secondary_surfaces(app: &AppHandle) {
    // Cada rótulo complementar corresponde a uma janela criada pelo reconciliador.
    for label in surface_labels(app).into_iter().filter(|label| label != LABEL) {
        if let Some(bar) = app.get_webview_window(&label) { let _ = bar.close(); }
    }
}

/// Prepara as preferências que a barra `label` recebe. O acabamento é o mesmo em todos os monitores e a lista de widgets
/// é só a dela. As barras dos outros monitores preenchem a faixa inteira, com as cores do formato escolhido.
///
/// # Parâmetros
/// - `settings`: preferências completas aprovadas pela janela principal.
/// - `label`: rótulo da barra que vai recebê-las.
/// - `monitor`: monitor da barra complementar; sem ele, a barra fica sem widgets.
fn surface_settings(mut settings: Settings, label: &str, monitor: Option<&str>) -> Settings {
    if label != LABEL {
        settings.taskbar_widgets = Some(settings.widgets_of(label, monitor).to_vec());
        // O Mosaico tem cores e blocos próprios e continua sendo ele, só que de ponta a ponta. Os outros três formatos
        // mudam apenas o contorno, então de ponta a ponta todos viram a Obsidiana.
        if !matches!(settings.taskbar_format, Format::Mosaico) {
            settings.taskbar_format = Format::Obsidiana;
        }
        // O auxiliar só abre espaço entre os ícones na barra principal; nas outras, a cápsula do Notch fica ao lado.
        if let Some(notch) = settings.notch.as_mut() {
            notch.bottom_position = BottomPosition::Side;
        }
    }
    settings.taskbar_fill = label != LABEL;
    settings.taskbar_monitor_widgets.clear();
    settings
}

#[tauri::command]
pub fn taskbar_settings(window: WebviewWindow) -> Result<Settings, String> {
    require_label(&window, LABEL)?;
    let monitor = surface_monitor(window.app_handle(), window.label());
    window
        .state::<TaskbarSettings>()
        .0
        .lock()
        .map_err(|error| error.to_string())?
        .clone()
        .map(|settings| surface_settings(settings, window.label(), monitor.as_deref()))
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
        sync_all_stacks();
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
        sync_all_stacks();
    }
}

/// Registra o aviso de troca de aplicativo na thread principal enquanto o visual estiver ativo.
///
/// # Parâmetros
/// - `hwnd`: janela do Tokibi que receberá o ajuste de ordem.
/// - `geometry`: janelas do Explorer e faixa física que recebeu o recorte.
unsafe fn watch_stack(hwnd: HWND, geometry: &NativeGeometry) {
    let shell = geometry.shell_hwnd as HWND;
    let bounds = if geometry.vertical {
        WinRect { left: geometry.top, top: geometry.left, right: geometry.bottom, bottom: geometry.left + geometry.width }
    } else {
        WinRect { left: geometry.left, top: geometry.top, right: geometry.left + geometry.width, bottom: geometry.bottom }
    };
    STACK_SURFACES.with_borrow_mut(|surfaces| {
        surfaces.insert(hwnd, StackSurface {
            shell,
            content: geometry.content_hwnd as HWND,
            bounds,
            retracted: false,
        });
    });
    if STACK_WATCH.get().is_some() { return; }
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
        let mut pid = 0;
        GetWindowThreadProcessId(shell, &mut pid);
        let hide_hook = if pid != 0 {
            SetWinEventHook(EVENT_OBJECT_HIDE, EVENT_OBJECT_HIDE, null_mut(), Some(shell_surface_hidden),
                pid, 0, WINEVENT_OUTOFCONTEXT)
        } else {
            null_mut()
        };
        STACK_WATCH.set(Some(StackWatch {
            hook,
            hide_hook,
            timer: 0,
            visibility_timer: SetTimer(null_mut(), 0, 16, Some(retract_hidden_surfaces)),
            settle_until: Instant::now(),
        }));
    }
}

/// Recolhe o Tokibi quando o Explorer notifica que ocultou a barra ou a ilha correspondente.
/// `window` identifica a janela do Explorer. Os outros parâmetros descrevem o evento Win32.
unsafe extern "system" fn shell_surface_hidden(
    _hook: HWINEVENTHOOK, _event: u32, window: HWND, object: i32, child: i32, _thread: u32, _time: u32,
) {
    if object == 0 && child == 0 && !window.is_null() && IsWindowVisible(window) == 0 {
        let surface = STACK_SURFACES.with_borrow_mut(|surfaces| surfaces.iter_mut()
            .find(|(_, surface)| surface.shell == window || surface.content == window)
            .map(|(&hwnd, surface)| {
                surface.retracted = true;
                hwnd
            }));
        if let Some(hwnd) = surface {
            ShowWindow(hwnd, SW_HIDE);
        }
    }
}

/// Sincroniza a visibilidade sem esperar a medição dos ícones quando a faixa física segue igual.
/// `_hwnd`, `_message`, `id` e `_time` são os dados do temporizador local do Windows.
unsafe extern "system" fn retract_hidden_surfaces(_hwnd: HWND, _message: u32, id: usize, _time: u32) {
    if !STACK_WATCH.get().is_some_and(|watch| watch.visibility_timer == id) {
        return;
    }
    check_notch_outside_click();
    let changes: Vec<_> = STACK_SURFACES.with_borrow_mut(|surfaces| surfaces.iter_mut()
        .filter_map(|(&hwnd, surface)| {
            if !surface.retracted && IsWindowVisible(hwnd) != 0 && IsWindowVisible(surface.content) == 0 {
                surface.retracted = true;
                Some((hwnd, surface.shell, SW_HIDE))
            } else if surface.retracted && surface.is_exposed() {
                surface.retracted = false;
                Some((hwnd, surface.shell, SW_SHOWNOACTIVATE))
            } else {
                None
            }
        })
        .collect());
    // O Windows pode despachar notificações ao trocar a visibilidade.
    for (hwnd, shell, command) in changes {
        ShowWindow(hwnd, command);
        if command == SW_SHOWNOACTIVATE {
            sync_stack(hwnd, shell);
        }
    }
}

/// Sincroniza cada par de janelas em transições de foco do Explorer.
unsafe fn sync_all_stacks() {
    let surfaces: Vec<_> = STACK_SURFACES.with_borrow_mut(|surfaces| {
        surfaces.retain(|&hwnd, surface| IsWindow(hwnd) != 0 && IsWindow(surface.shell) != 0);
        surfaces.iter().map(|(&hwnd, surface)| (hwnd, surface.shell)).collect()
    });
    // Usa uma cópia local para não manter a coleção emprestada durante chamadas Win32.
    for (hwnd, shell) in surfaces {
        sync_stack(hwnd, shell);
    }
}

/// Informa se botão esquerdo ou direito do mouse está pressionado no estado assíncrono do Windows.
unsafe fn is_mouse_button_down() -> bool {
    let left = (GetAsyncKeyState(i32::from(VK_LBUTTON.0)) as u16 & 0x8000) != 0;
    let right = (GetAsyncKeyState(i32::from(VK_RBUTTON.0)) as u16 & 0x8000) != 0;
    left || right
}

/// Verifica se um ponto físico da tela pertence ao retângulo `rect`.
fn point_in_win_rect(rect: &WinRect, pt: WinPoint) -> bool {
    pt.x >= rect.left && pt.x < rect.right && pt.y >= rect.top && pt.y < rect.bottom
}

/// Detecta clique novo fora do painel e da cápsula do Notch da barra para solicitar seu recolhimento.
unsafe fn check_notch_outside_click() {
    let dismiss_target = NOTCH_OUTSIDE_WATCH.with_borrow_mut(|slot| {
        let Some(watch) = slot.as_mut() else {
            return None;
        };
        let now_down = is_mouse_button_down();
        let new_press = now_down && !watch.prev_buttons_down;
        watch.prev_buttons_down = now_down;
        if !new_press {
            return None;
        }
        let mut pt = WinPoint::default();
        if GetCursorPos(&mut pt) == 0 {
            return None;
        }
        if !point_in_win_rect(&watch.panel, pt) && !point_in_win_rect(&watch.trigger, pt) {
            return slot.take().map(|w| w.window);
        }
        None
    });
    if let Some(target_window) = dismiss_target {
        let _ = target_window.emit_to(
            EventTarget::webview_window(target_window.label()),
            "taskbar-notch-dismiss",
            (),
        );
    }
}

/// Libera o observador e o temporizador na thread que controla a janela da barra.
fn stop_stack_watch() {
    STACK_SURFACES.with_borrow_mut(HashMap::clear);
    NOTCH_OUTSIDE_WATCH.with_borrow_mut(|w| *w = None);
    if let Some(watch) = STACK_WATCH.take() {
        unsafe {
            if watch.timer != 0 {
                KillTimer(null_mut(), watch.timer);
            }
            if watch.visibility_timer != 0 {
                KillTimer(null_mut(), watch.visibility_timer);
            }
            if !watch.hide_hook.is_null() {
                UnhookWinEvent(watch.hide_hook);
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

/// Registra ou limpa as coordenadas do Notch da barra para fechá-lo ao clicar fora dele no desktop.
///
/// # Parâmetros
/// - `window`: janela da barra autorizada pelo rótulo nativo (entrada).
/// - `bounds`: retângulos do painel e da cápsula em CSS px ou `None` quando o painel fecha (entrada).
#[tauri::command]
pub async fn taskbar_notch_bounds(
    window: WebviewWindow,
    bounds: Option<NotchOutsideWatchBounds>,
) -> Result<(), String> {
    require_label(&window, LABEL)?;
    let Some(bounds) = bounds else {
        let _ = window.run_on_main_thread(|| {
            NOTCH_OUTSIDE_WATCH.with_borrow_mut(|slot| *slot = None);
        });
        return Ok(());
    };
    let valid_rect = |r: &Rect| {
        [r.left, r.top, r.right, r.bottom]
            .into_iter()
            .all(f64::is_finite)
            && r.right > r.left
            && r.bottom > r.top
    };
    if !valid_rect(&bounds.panel) || !valid_rect(&bounds.trigger) {
        return Err("Limites do Notch inválidos.".into());
    }
    let scale = window.scale_factor().map_err(|e| e.to_string())?;
    let hwnd_raw = window.hwnd().map_err(|e| e.to_string())?.0 as isize;
    let panel_css = bounds.panel;
    let trigger_css = bounds.trigger;
    let surface = window.clone();
    window
        .run_on_main_thread(move || {
            let mut win_rect = WinRect::default();
            if unsafe { GetWindowRect(hwnd_raw as HWND, &mut win_rect) } == 0 {
                return;
            }
            let to_screen_rect = |r: &Rect| WinRect {
                left: win_rect.left + (r.left * scale).floor() as i32,
                top: win_rect.top + (r.top * scale).floor() as i32,
                right: win_rect.left + (r.right * scale).ceil() as i32,
                bottom: win_rect.top + (r.bottom * scale).ceil() as i32,
            };
            let panel = to_screen_rect(&panel_css);
            let trigger = to_screen_rect(&trigger_css);
            let prev_buttons_down = unsafe { is_mouse_button_down() };
            NOTCH_OUTSIDE_WATCH.with_borrow_mut(|slot| {
                *slot = Some(NotchOutsideWatch {
                    window: surface,
                    panel,
                    trigger,
                    prev_buttons_down,
                });
            });
        })
        .map_err(|e| e.to_string())?;
    Ok(())
}

/// Máximo de retângulos aceitos no recorte da barra; os enfeites de Natal seguem o contorno do desenho e usam centenas.
const MAX_LAYOUT_RECTS: usize = 2048;

#[tauri::command]
/// Aplica a região clicável e inaugura a substituição quando a interface está pronta.
///
/// # Parâmetros
/// - `window`: janela da barra do Tokibi. Qualquer outra origem é recusada.
/// - `rects`: abas visíveis medidas em pixels CSS, limitadas ao tamanho da janela.
/// - `edge`: borda usada na medição, comparada à geometria atual antes de aplicar.
pub async fn taskbar_layout(window: WebviewWindow, rects: Vec<Rect>, edge: String) -> Result<bool, String> {
    require_label(&window, LABEL)?;
    if rects.is_empty()
        || rects.len() > MAX_LAYOUT_RECTS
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
    let Some(geometry) = active_geometry(&window)? else {
        return Ok(false);
    };
    if geometry.edge() != edge {
        return Ok(false);
    }
    let shell_hwnd_raw = geometry.shell_hwnd;
    let content_hwnd_raw = geometry.content_hwnd;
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
        return Ok(false);
    }

    let was_visible = window.is_visible().map_err(|error| error.to_string())?;
    // A região precisa estar pronta antes de mostrar a janela sem ativá-la.
    let surface = window.clone();
    let (tx, rx) = mpsc::sync_channel::<Result<bool, String>>(1);
    window
        .run_on_main_thread(move || {
            if !active_geometry(&surface).is_ok_and(|current| {
                current.is_some_and(|bar| bar.shell_hwnd == shell_hwnd_raw
                    && bar.content_hwnd == content_hwnd_raw && bar.edge() == edge)
            }) {
                let _ = tx.send(Ok(false));
                return;
            }
            let hwnd = hwnd_raw as HWND;
            let shell_hwnd = shell_hwnd_raw as HWND;
            let content = content_hwnd_raw as HWND;
            if unsafe { IsWindowVisible(content) } == 0 {
                let _ = tx.send(Ok(false));
                return;
            }
            let outcome = unsafe {
                sync_bar_chrome_and_zorder(hwnd, shell_hwnd);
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
            let _ = tx.send(outcome.map(|()| {
                unsafe { watch_stack(hwnd, &geometry); }
                if !was_visible {
                    unsafe {
                        ShowWindow(hwnd, SW_SHOWNOACTIVATE);
                        sync_bar_chrome_and_zorder(hwnd, shell_hwnd);
                    }
                }
                true
            }));
        })
        .map_err(|error| error.to_string())?;

    let applied = rx.recv_timeout(Duration::from_secs(2))
        .map_err(|_| String::from("Tempo esgotado ao aplicar a região da barra."))??;

    if applied && !was_visible && window.label() == LABEL {
        window
            .emit_to("main", "taskbar-ready", ())
            .map_err(|error| error.to_string())?;
    }
    Ok(applied)
}

/// Lê a geometria de `window`. Uma sessão ativa pode ter a barra recolhida.
fn active_geometry(window: &WebviewWindow) -> Result<Option<NativeGeometry>, String> {
    let state = window.state::<TaskbarReplacement>();
    let active = state.0.lock().map_err(|error| error.to_string())?;
    if active.closing {
        return Err("A barra do Tokibi está sendo encerrada.".into());
    }
    let session = active
        .session
        .as_ref()
        .filter(|session| session.is_running())
        .ok_or("A barra do Windows está indisponível para aplicar o visual.")?;
    Ok(if window.label() == LABEL {
        session.geometry()
    } else {
        session.secondary_geometries().into_iter()
            .find(|bar| secondary_label(bar.shell_hwnd) == window.label())
    })
}

/// Concilia as WebViews com as barras complementares medidas no Explorer.
/// `window` é a barra principal. `geometries` contém as barras expostas e `windows` inclui as recolhidas.
fn reconcile_secondary_surfaces(window: &WebviewWindow, geometries: &[NativeGeometry], windows: &[isize]) {
    let app = window.app_handle();
    // A remoção de um monitor fecha apenas a sua própria WebView.
    for label in surface_labels(app).into_iter().filter(|label| label != LABEL) {
        if !windows.iter().any(|&hwnd| secondary_label(hwnd) == label) {
            if let Some(bar) = app.get_webview_window(&label) { let _ = bar.close(); }
        }
    }
    // O próximo ciclo recupera erros transitórios de criação ou de consulta ao monitor.
    for geometry in geometries {
        if app.state::<TaskbarReplacement>().0.lock().map_or(true, |state| state.closing) {
            break;
        }
        let label = secondary_label(geometry.shell_hwnd);
        if app.get_webview_window(&label).is_some() { continue; }
        let Ok(bounds) = surface_bounds(window, geometry) else { continue; };
        // A lista de widgets depende do monitor, então ele precisa ser conhecido antes de a página pedir as preferências.
        if let Some(monitor) = &bounds.monitor { remember_monitor(app, &label, monitor); }
        if create_surface(app, &label, bounds.position, bounds.size, bounds.scale).is_err() { continue; }
        if app.state::<TaskbarReplacement>().0.lock().map_or(true, |state| state.closing) {
            if let Some(bar) = app.get_webview_window(&label) { let _ = bar.close(); }
            break;
        }
        // O leitor de mídia começa já se a barra nova mostrar algum widget que depende dele.
        if surface_needs_data(app, &label) {
            if let Some(media) = app.try_state::<crate::media_smtc::MediaHandle>() { media.wake(); }
        }
    }
}

/// Lugar da janela de uma barra, em pixels físicos, e o monitor onde ela está.
struct SurfaceBounds {
    position: PhysicalPosition<i32>,
    size: PhysicalSize<u32>,
    scale: f64,
    /// Nome do monitor no Windows, o mesmo identificador usado pelos widgets da área de trabalho.
    monitor: Option<String>,
}

/// Calcula a janela física com espaço para o painel abrir em direção ao centro do monitor.
/// `window` consulta o monitor. `geometry` traz os eixos da barra medidos pelo auxiliar.
fn surface_bounds(window: &WebviewWindow, geometry: &NativeGeometry) -> Result<SurfaceBounds, String> {
    let along = geometry.left + 1;
    let across = geometry.top + geometry.height / 2;
    let (x, y) = if geometry.vertical { (across, along) } else { (along, across) };
    let monitor = window.monitor_from_point(f64::from(x), f64::from(y))
        .map_err(|error| error.to_string())?
        .ok_or("Monitor da barra indisponível.")?;
    let scale = monitor.scale_factor();
    let limit = if geometry.vertical { monitor.size().width } else { monitor.size().height };
    let depth = ((WINDOW_HEIGHT * scale).round() as u32).min(limit);
    let anchor = if geometry.top_edge { geometry.top } else { geometry.bottom - depth as i32 };
    let length = geometry.width as u32;
    let (position, size) = if geometry.vertical {
        (PhysicalPosition::new(anchor, geometry.left), PhysicalSize::new(depth, length))
    } else {
        (PhysicalPosition::new(geometry.left, anchor), PhysicalSize::new(length, depth))
    };
    Ok(SurfaceBounds { position, size, scale, monitor: monitor.name().cloned() })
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
        window.label() == LABEL && guard.session.is_none()
    };
    if start {
        let initial_split = window
            .state::<TaskbarSettings>()
            .0
            .lock()
            .ok()
            .and_then(|guard| guard.as_ref().map(Settings::split_params))
            .unwrap_or((0, 0));
        let app = window.app_handle().clone();
        let replacement = Replacement::start(initial_split, move || {
            let ui = app.clone();
            let _ = app.run_on_main_thread(move || update_surface_visibility(&ui));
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
    if window.label() == LABEL {
        let (complementary, windows) = state.0.lock().ok().and_then(|guard| {
            guard.session.as_ref().map(|session| (session.secondary_geometries(), session.secondary_windows()))
        }).unwrap_or_default();
        reconcile_secondary_surfaces(&window, &complementary, &windows);
    }
    let Some(geometry) = geometry else {
        let surface = window.clone();
        window.run_on_main_thread(move || hide_retracted_surface(&surface))
            .map_err(|error| error.to_string())?;
        return Ok(serde_json::Value::Null);
    };
    let SurfaceBounds { position: target, size: target_size, scale, monitor } = surface_bounds(&window, &geometry)?;
    // O Windows pode trocar a barra complementar de monitor sem recriá-la; ela passa a mostrar a lista do monitor novo.
    if window.label() != LABEL {
        let app = window.app_handle();
        if monitor.is_some_and(|monitor| remember_monitor(app, window.label(), &monitor)) {
            if let Ok(settings) = taskbar_settings(window.clone()) {
                let _ = app.emit_to(window.label(), "taskbar-settings", settings);
            }
        }
    }
    if window.outer_position().map_err(|error| error.to_string())? != target {
        window
            .set_position(target)
            .map_err(|error| error.to_string())?;
    }
    if window.inner_size().map_err(|error| error.to_string())? != target_size {
        window
            .set_size(target_size)
            .map_err(|error| error.to_string())?;
    }
    if window.is_visible().unwrap_or(false) {
        let hwnd_raw = window.hwnd().map_err(|error| error.to_string())?.0 as isize;
        let shell_hwnd_raw = geometry.shell_hwnd;
        let _ = window.run_on_main_thread(move || unsafe {
            sync_bar_chrome_and_zorder(hwnd_raw as HWND, shell_hwnd_raw as HWND);
        });
    }
    let edge = geometry.edge();
    Ok(serde_json::json!({
        "width": f64::from(geometry.width) / scale,
        "height": f64::from(geometry.height) / scale,
        "edge": edge,
        "intervals": geometry.intervals.into_iter().map(|[left, right]| [f64::from(left) / scale, f64::from(right) / scale]).collect::<Vec<_>>(),
        "buttons": geometry.buttons.into_iter().map(|[left, right]| [f64::from(left) / scale, f64::from(right) / scale]).collect::<Vec<_>>(),
        "leftLimit": f64::from(geometry.left_limit) / scale,
    }))
}

/// Recolhe a superfície de `window` na thread principal se sua barra nativa ainda estiver oculta.
fn hide_retracted_surface(window: &WebviewWindow) {
    if active_geometry(window).is_ok_and(|current| current.is_none()) {
        if let Ok(hwnd) = window.hwnd() {
            if STACK_SURFACES.with_borrow_mut(|surfaces| {
                let Some(surface) = surfaces.get_mut(&hwnd.0) else { return false; };
                if unsafe { surface.is_exposed() } {
                    return true;
                }
                surface.retracted = true;
                false
            }) {
                return;
            }
            // Usa a mesma API da reexibição, pois o Tao mantém cache da visibilidade.
            unsafe { ShowWindow(hwnd.0, SW_HIDE); }
        }
    }
}

/// Reflete a nova amostra de `app` na thread principal antes de esperar a WebView redesenhar.
fn update_surface_visibility(app: &AppHandle) {
    // Cada superfície reflete a visibilidade do Explorer no próprio monitor.
    for label in surface_labels(app) {
        if let Some(window) = app.get_webview_window(&label) {
            hide_retracted_surface(&window);
        }
        let _ = app.emit_to(label, "taskbar-geometry-changed", ());
    }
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

/// Um widget na ordem que o usuário escolheu arrastando na barra.
#[derive(Clone, Deserialize, Serialize)]
pub struct MovedWidget {
    /// Identificador do catálogo.
    id: String,
    /// `"left"` fixa o widget à esquerda dos ícones; ausente vale direita.
    #[serde(default)]
    side: Option<String>,
}

#[tauri::command]
/// Leva à janela principal a ordem e o lado dos widgets que o usuário arrastou na barra; ela guarda a lista.
///
/// `window` é a barra de origem (o monitor é o dela, nunca informado pela página) e `widgets` a lista completa na ordem nova.
pub fn taskbar_widgets_move(window: WebviewWindow, widgets: Vec<MovedWidget>) -> Result<(), String> {
    require_label(&window, LABEL)?;
    let widgets: Vec<MovedWidget> = widgets
        .into_iter()
        .filter(|widget| {
            (1..=16).contains(&widget.id.len())
                && widget.id.bytes().all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit())
        })
        .map(|mut widget| {
            widget.side = widget.side.filter(|side| side == "left");
            widget
        })
        .take(MAX_BAR_WIDGETS)
        .collect();
    let app = window.app_handle();
    let monitor = surface_monitor(app, window.label());
    if window.label() != LABEL && monitor.is_none() {
        return Err("Monitor da barra indisponível.".into());
    }
    app.emit_to("main", "taskbar-widgets-moved", serde_json::json!({ "monitor": monitor, "widgets": widgets }))
        .map_err(|error| error.to_string())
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
        // Caminho completo do Windows: um programa com o mesmo nome em outra pasta não é aberto no lugar.
        Action::TaskManager => shell_open(&crate::pc_commands::system32().join("Taskmgr.exe").to_string_lossy()),
        Action::TaskbarSettings => shell_open("ms-settings:taskbar"),
        Action::Settings | Action::Widgets => {
            let main = app
                .get_webview_window("main")
                .ok_or("Janela principal indisponível.")?;
            crate::main_rest::wake(&main);
            main.show()
                .and_then(|_| main.unminimize())
                .and_then(|_| main.set_focus())
                .map_err(error)?;
            main.emit(
                "taskbar-open-module",
                if matches!(action, Action::Widgets) {
                    // Diz também de qual monitor veio o clique, para a lista certa abrir.
                    serde_json::json!({ "module": "widgets", "monitor": surface_monitor(app, window.label()) })
                } else {
                    serde_json::json!("taskbar")
                },
            )
            .map_err(error)
        }
        Action::Close => app.get_webview_window(LABEL)
            .map_or(Ok(()), |primary| primary.close().map_err(error)),
        Action::Failed => {
            let detail: String = detail
                .unwrap_or_default()
                .chars()
                .filter(|ch| !ch.is_control())
                .take(220)
                .collect();
            // Uma WebView pode consultar a geometria no mesmo instante em que o monitor sai.
            if window.label() == LABEL || active_geometry(&window).is_ok_and(|geometry| geometry.is_some()) {
                let _ = app.emit_to("main", "taskbar-failed", detail);
            }
            window.close().map_err(error)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalize_bar_widgets_drops_invalid_and_repeated_items() {
        let item = |id: &str, size: u8| BarWidget { id: id.to_owned(), size, enabled: true, config: None, side: None };
        let widgets = normalize_bar_widgets(vec![
            item("clock", 2),
            item("clock", 3),
            item("Media", 4),
            item("wnow", 0),
            item("sys", 5),
            item("", 1),
            item("a-b", 1),
            item("pomo", 2),
        ]);
        let ids: Vec<&str> = widgets.iter().map(|widget| widget.id.as_str()).collect();
        assert_eq!(ids, ["clock", "pomo"]);

        let many: Vec<BarWidget> = (0..40).map(|index| item(&format!("w{index}"), 1)).collect();
        assert_eq!(normalize_bar_widgets(many).len(), MAX_BAR_WIDGETS);
    }

    #[test]
    fn bar_widget_config_is_kept_only_for_configurable_widgets_within_limits() {
        let item = |id: &str, config: Option<String>| BarWidget { id: id.to_owned(), size: 2, enabled: true, config, side: None };
        let widgets = normalize_bar_widgets(vec![
            item("note", Some("{\"text\":\"oi\"}".to_owned())),
            item("clock", Some("{\"x\":1}".to_owned())),
            item("world", Some("a".repeat(MAX_BAR_CONFIG + 1))),
            item("count", Some("linha\nquebrada".to_owned())),
            item("pomo", None),
        ]);
        let configs: Vec<(&str, bool)> = widgets.iter().map(|widget| (widget.id.as_str(), widget.config.is_some())).collect();
        // Só o Post-it mantém a configuração; os demais continuam na lista, sem ela.
        assert_eq!(configs, [("note", true), ("clock", false), ("world", false), ("count", false), ("pomo", false)]);
    }

    #[test]
    fn split_params_apply_only_to_enseada_and_obsidiana() {
        let base = |format, pos, enabled| Settings {
            taskbar_style: Style::Dark,
            taskbar_format: format,
            taskbar_height: Height::Comfortable,
            taskbar_tile_tone: TileTone::default(),
            taskbar_fill: false,
            widgets: Widgets {
                music: true,
                focus: false,
                clock: false,
            },
            taskbar_widgets: None,
            taskbar_monitor_widgets: HashMap::new(),
            taskbar_pet: true,
            notch: Some(NotchSettings {
                bottom_enabled: enabled,
                bottom_mode: NotchOpenMode::Click,
                bottom_position: pos,
                initial_module: crate::top_notch::TabId::BuiltIn(crate::top_notch::Module::Music),
                visible_tabs: crate::top_notch::default_visible_tabs(),
                widgets: Vec::new(),
                widget_options: Default::default(),
                pages: Vec::new(),
            }),
        };

        assert_eq!(base(Format::Enseada, BottomPosition::Balanced, true).split_params(), (-1, 248));
        assert_eq!(base(Format::Obsidiana, BottomPosition::After2, true).split_params(), (2, 248));
        assert_eq!(base(Format::Prisma, BottomPosition::Balanced, true).split_params(), (0, 0));
        assert_eq!(base(Format::Mosaico, BottomPosition::After2, true).split_params(), (2, 248));
        assert_eq!(base(Format::Enseada, BottomPosition::Side, true).split_params(), (0, 0));
        assert_eq!(base(Format::Obsidiana, BottomPosition::After1, false).split_params(), (0, 0));

        // As barras dos outros monitores preenchem a faixa, sem dividir os ícones, e só levam a lista do próprio monitor.
        let item = |id: &str| BarWidget { id: id.to_owned(), size: 1, enabled: true, config: None, side: None };
        let ids = |settings: &Settings| {
            settings.taskbar_widgets.iter().flatten().map(|widget| widget.id.clone()).collect::<Vec<_>>()
        };
        let mut full = base(Format::Enseada, BottomPosition::Balanced, true);
        full.taskbar_widgets = Some(vec![item("media")]);
        full.taskbar_monitor_widgets.insert("\\\\.\\DISPLAY2".into(), vec![item("clock")]);
        let label = secondary_label(540);
        let second = surface_settings(full.clone(), &label, Some("\\\\.\\DISPLAY2"));
        assert!(matches!(second.taskbar_format, Format::Obsidiana) && second.taskbar_fill);
        // O Mosaico preenche a faixa sem perder as cores e os blocos.
        let mosaic = surface_settings(base(Format::Mosaico, BottomPosition::Balanced, true), &label, None);
        assert!(matches!(mosaic.taskbar_format, Format::Mosaico) && mosaic.taskbar_fill);
        assert_eq!(second.split_params(), (0, 0));
        assert_eq!(ids(&second), ["clock"]);
        assert!(second.taskbar_monitor_widgets.is_empty());
        assert!(ids(&surface_settings(full.clone(), &label, Some("\\\\.\\DISPLAY3"))).is_empty());
        assert!(ids(&surface_settings(full.clone(), &label, None)).is_empty());
        let primary = surface_settings(full, LABEL, None);
        assert!(matches!(primary.taskbar_format, Format::Enseada) && !primary.taskbar_fill);
        assert_eq!(primary.split_params(), (-1, 248));
        assert_eq!(ids(&primary), ["media"]);
        assert!(primary.taskbar_monitor_widgets.is_empty());
    }

    /// Só entram monitores com nome plausível, até o limite, e cada lista passa pela mesma limpeza da principal.
    #[test]
    fn monitor_lists_are_limited_and_cleaned() {
        let item = |id: &str, size: u8| BarWidget { id: id.to_owned(), size, enabled: true, config: None, side: None };
        let mut lists = HashMap::from([
            (String::new(), vec![item("clock", 1)]),
            ("m\n".to_owned(), vec![item("clock", 1)]),
            ("x".repeat(MAX_BAR_MONITOR_ID + 1), vec![item("clock", 1)]),
        ]);
        assert!(normalize_monitor_widgets(lists.clone()).is_empty());
        for index in 0..12 {
            lists.insert(format!("m{index}"), vec![item("clock", 1), item("clock", 2), item("sys", 9)]);
        }
        let kept = normalize_monitor_widgets(lists);
        assert_eq!(kept.len(), MAX_BAR_MONITORS);
        assert!(kept.values().all(|widgets| widgets.len() == 1 && widgets[0].size == 1));
    }

    /// Verifica que os rótulos de duas barras complementares permanecem distintos e autorizáveis.
    #[test]
    fn secondary_surfaces_have_distinct_labels() {
        let second = secondary_label(540);
        let third = secondary_label(912);
        assert_ne!(second, third);
        assert!(is_surface_label(&second) && is_surface_label(&third));
        assert!(!is_surface_label("tokibi-taskbar-secondary-main"));
    }
}
