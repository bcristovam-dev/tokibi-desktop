//! Janela flutuante do Top Notch, reaproveitando o painel aprovado e isolando o redimensionamento.

use std::{
    cell::RefCell,
    collections::BTreeMap,
    ptr::null_mut,
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
};

use crate::notch_cards::{normalize_options, valid_card_id, CardOptions};
use serde::{Deserialize, Serialize};
use tauri::{
    Emitter, EventTarget, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
};
use windows_sys::Win32::{
    Foundation::{HWND, POINT, RECT},
    UI::WindowsAndMessaging::{
        GetCursorPos, GetWindowRect, KillTimer, SetTimer, SetWindowPos, SWP_NOACTIVATE,
        SWP_NOOWNERZORDER, SWP_NOZORDER,
    },
};

const LABEL: &str = "tokibi-top-notch";
// Área máxima, em pixels CSS. O cursor atravessa a parte ociosa da janela.
const SURFACE_WIDTH: u32 = 1_004;
const SURFACE_HEIGHT: u32 = 800;
const CURSOR_TIMER: usize = 0x544F_4B49;

/// Área clicável em pixels físicos do desktop e último modo de entrada aplicado pelo Tauri.
struct CursorArea {
    window: WebviewWindow,
    bounds: RECT,
    ignores_cursor: Option<bool>,
}

// O IPC síncrono e o temporizador do HWND usam a mesma thread da janela.
thread_local! {
    static CURSOR_AREA: RefCell<Option<CursorArea>> = const { RefCell::new(None) };
}

/// Encaminha os cliques de fora da área de interação ao desktop sem alterar a pintura da WebView.
/// Retorna um erro se o Tauri não aceitar a mudança. O próximo tick pode tentar novamente.
fn sync_cursor_area() -> Result<(), String> {
    let update = CURSOR_AREA.with_borrow(|area| {
        let area = area.as_ref()?;
        let mut cursor = POINT::default();
        let cursor_found = unsafe { GetCursorPos(&mut cursor) } != 0;
        let inside = cursor_found
            && (area.bounds.left..area.bounds.right).contains(&cursor.x)
            && (area.bounds.top..area.bounds.bottom).contains(&cursor.y);
        let ignores_cursor = !inside;
        (area.ignores_cursor != Some(ignores_cursor)).then(|| (area.window.clone(), ignores_cursor))
    });
    if let Some((window, ignores_cursor)) = update {
        window
            .set_ignore_cursor_events(ignores_cursor)
            .map_err(|error| error.to_string())?;
        CURSOR_AREA.with_borrow_mut(|area| {
            if let Some(area) = area {
                area.ignores_cursor = Some(ignores_cursor);
            }
        });
    }
    Ok(())
}

/// Reavalia a entrada enquanto o Top Notch está ativo, inclusive quando o ponteiro está fora da WebView.
///
/// # Parâmetros
/// - `_hwnd`: janela proprietária do temporizador, garantida pelo Windows.
/// - `_message`: código da mensagem de timer, sem participação no cálculo.
/// - `_id`: identificador fixo registrado para a janela do Top Notch.
/// - `_time`: instante da mensagem, sem participação no cálculo.
unsafe extern "system" fn cursor_tick(_hwnd: HWND, _message: u32, _id: usize, _time: u32) {
    let _ = sync_cursor_area();
}

/// Remove o temporizador da janela e libera a referência usada pelo rastreamento do ponteiro.
///
/// # Parâmetros
/// - `window`: janela flutuante, já oculta ou prestes a fechar na thread principal.
pub(crate) fn stop_cursor_tracking(window: &WebviewWindow) {
    if let Ok(handle) = window.hwnd() {
        unsafe { KillTimer(handle.0, CURSOR_TIMER) };
    }
    CURSOR_AREA.with_borrow_mut(|area| *area = None);
}

/// Estados iniciais aceitos pela superfície, incluindo a interação automática.
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Presentation {
    Auto,
    Compact,
    Hover,
    Open,
}

/// Módulos compartilhados pela navegação visual do Top Notch.
#[derive(Clone, Copy, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Module {
    Music,
    Calendar,
    Developer,
    Skills,
    Ritual,
    Focus,
    Routines,
    Widgets,
}

const DEFAULT_TABS: [Module; 7] = [
    Module::Music,
    Module::Calendar,
    Module::Developer,
    Module::Skills,
    Module::Ritual,
    Module::Focus,
    Module::Routines,
];

/// Identificadores de cartões compactos do catálogo. Nenhum representa uma ação do Hub.
#[derive(Clone, Copy, Deserialize, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Widget {
    Clock,
    Analog,
    Worldclock,
    Calendar,
    Progress,
    Weather,
    Forecast,
    Sun,
    Media,
    StatCpu,
    StatGpu,
    StatRam,
    StatNetwork,
}

/// Remove duplicatas e limita a composição ao número de cartões compatíveis.
///
/// # Parâmetros
/// - `widgets`: lista ordenada submetida pela janela principal.
pub(crate) fn normalize_widgets(widgets: Vec<Widget>) -> Vec<Widget> {
    let mut normalized = Vec::new();
    // Percorre no máximo os treze cartões aceitos, preservando a primeira posição de cada um.
    for widget in widgets.into_iter().take(13) {
        if !normalized.contains(&widget) {
            normalized.push(widget);
        }
    }
    normalized
}

/// Mantém as opções só dos cartões presentes na aba Widgets, com cada valor conferido.
///
/// # Parâmetros
/// - `options`: opções por cartão enviadas pela janela principal.
/// - `widgets`: cartões já normalizados da mesma superfície.
pub(crate) fn normalize_widget_options(
    options: BTreeMap<Widget, CardOptions>,
    widgets: &[Widget],
) -> BTreeMap<Widget, CardOptions> {
    options
        .into_iter()
        .filter(|(widget, _)| widgets.contains(widget))
        .map(|(widget, options)| (widget, normalize_options(options)))
        .collect()
}

const MAX_PAGES: usize = 12;
const MAX_PAGE_WIDGETS: usize = 24;

/// Espaço reservado para uma página personalizada. O fio usa a forma canônica page-N.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(try_from = "String", into = "String")]
pub struct PageId(u8);

impl TryFrom<String> for PageId {
    type Error = &'static str;

    /// Valida a grafia canônica do identificador recebido antes de aceitar seu número.
    ///
    /// # Parâmetros
    /// - `value`: texto de identificação recebido pelo IPC.
    fn try_from(value: String) -> Result<Self, Self::Error> {
        let number = value.strip_prefix("page-").and_then(|id| id.parse::<u8>().ok())
            .filter(|&id| (1..=MAX_PAGES).contains(&usize::from(id)))
            .ok_or("invalid_notch_page_id")?;
        let id = PageId(number);
        if String::from(id) != value {
            return Err("invalid_notch_page_id");
        }
        Ok(id)
    }
}

impl From<PageId> for String {
    /// Serializa o número do espaço no mesmo formato usado pela janela principal.
    ///
    /// # Parâmetros
    /// - `id`: identificador validado da página.
    fn from(id: PageId) -> Self {
        format!("page-{}", id.0)
    }
}

/// Chave de navegação que preserva os identificadores integrados já salvos.
#[derive(Clone, Copy, Deserialize, PartialEq, Eq, Serialize)]
#[serde(untagged)]
pub enum TabId {
    BuiltIn(Module),
    Page(PageId),
}

/// Uma instância de cartão e sua área, em células inteiras da grade 12×6.
#[derive(Clone, Deserialize, Serialize)]
pub struct PageWidget {
    id: String,
    widget: Widget,
    col: u8,
    row: u8,
    w: u8,
    h: u8,
    /// O que a pessoa mudou neste cartão. Sem mudanças, vale o padrão da tela.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    options: CardOptions,
}

/// Símbolos Material embalados para a navegação. Ícones antigos ou desconhecidos usam Painel.
#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
enum PageIcon {
    Home,
    Event,
    Schedule,
    Check,
    FlashOn,
    Star,
    MusicNote,
    Headset,
    Pets,
    SportsEsports,
    WbSunny,
    DesktopWindows,
    Memory,
    Code,
    Terminal,
    Notes,
    Folder,
    BarChart,
    Collections,
    Settings,
    Favorite,
    Notifications,
    #[default]
    #[serde(other)]
    Dashboard,
}

/// Aba personalizável renderizada pelo documento isolado do Notch.
#[derive(Clone, Deserialize, Serialize)]
pub struct Page {
    id: PageId,
    title: String,
    #[serde(default)]
    icon: PageIcon,
    widgets: Vec<PageWidget>,
}

/// Filtra páginas e cartões inválidos antes de repassar a composição para a WebView.
///
/// # Parâmetros
/// - `pages`: páginas ordenadas enviadas pela janela principal.
pub(crate) fn normalize_pages(mut pages: Vec<Page>) -> Vec<Page> {
    pages.truncate(MAX_PAGES);
    let mut normalized = Vec::new();
    // Mantém uma composição por espaço de página e delega a validação dos cartões da grade.
    for mut page in pages {
        if normalized.iter().any(|saved: &Page| saved.id == page.id) {
            continue;
        }
        let title: String = page.title.chars().filter(|ch| !ch.is_ascii_control()).take(40).collect();
        let title = title.trim();
        page.title = if title.is_empty() { "Nova aba" } else { title }.to_owned();
        let mut widgets = Vec::new();
        // Preserva o primeiro cartão válido de cada instância e rejeita colisões na área ocupada.
        for mut widget in page.widgets.into_iter().take(MAX_PAGE_WIDGETS) {
            let Some(id) = widget.id.strip_prefix("card-").and_then(|text| text.parse::<usize>().ok()) else {
                continue;
            };
            let (min_w, min_h) = match widget.widget {
                Widget::Clock | Widget::StatCpu | Widget::StatGpu | Widget::StatRam => (3, 2),
                Widget::Analog | Widget::Progress | Widget::StatNetwork => (4, 2),
                Widget::Calendar => (4, 4),
                _ => (4, 3),
            };
            if !(1..=MAX_PAGE_WIDGETS).contains(&id) || widget.id != format!("card-{id}") ||
                widget.w < min_w || widget.h < min_h ||
                widget.col.saturating_add(widget.w) > 12 || widget.row.saturating_add(widget.h) > 6 {
                continue;
            }
            if widgets.iter().any(|other: &PageWidget| {
                other.id == widget.id || (widget.col < other.col + other.w && other.col < widget.col + widget.w &&
                    widget.row < other.row + other.h && other.row < widget.row + widget.h)
            }) {
                continue;
            }
            widget.options = normalize_options(widget.options);
            widgets.push(widget);
        }
        page.widgets = widgets;
        normalized.push(page);
    }
    normalized
}

/// Retorna a ordem das abas usada pelos clientes anteriores à personalização.
pub(crate) fn default_visible_tabs() -> Vec<TabId> {
    DEFAULT_TABS.into_iter().map(TabId::BuiltIn).collect()
}

/// Limita o perfil nativo aos sete módulos únicos e mantém uma aba inicial visível.
/// - `initial`: aba inicial solicitada.
/// - `tabs`: ordem das abas visíveis enviada pela janela principal.
/// - `has_widgets`: permite a aba Widgets quando há conteúdo para exibir.
/// - `pages`: páginas válidas que podem aparecer no menu da mesma superfície.
pub(crate) fn normalize_tabs(initial: TabId, tabs: Vec<TabId>, has_widgets: bool, pages: &[Page]) -> (TabId, Vec<TabId>) {
    let mut visible = Vec::new();
    // Percorre apenas as abas integradas e os espaços de página reservados, na ordem solicitada.
    for tab in tabs.into_iter().take(DEFAULT_TABS.len() + 1 + MAX_PAGES) {
        let exists = match tab {
            TabId::BuiltIn(Module::Widgets) => has_widgets,
            TabId::BuiltIn(_) => true,
            TabId::Page(id) => pages.iter().any(|page| page.id == id),
        };
        if exists && !visible.contains(&tab) {
            visible.push(tab);
        }
    }
    if visible.is_empty() {
        visible = default_visible_tabs();
    }
    let selected = if visible.contains(&initial) {
        initial
    } else {
        visible[0]
    };
    (selected, visible)
}

fn default_true_flag() -> bool {
    true
}

/// Preferências validadas que a janela flutuante consome ao iniciar ou atualizar.
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub enabled: bool,
    pub presentation: Presentation,
    pub initial_module: TabId,
    #[serde(default = "default_visible_tabs")]
    pub visible_tabs: Vec<TabId>,
    #[serde(default)]
    pub widgets: Vec<Widget>,
    /// Opções dos cartões da aba Widgets. Os das abas próprias levam as suas consigo.
    #[serde(default)]
    pub widget_options: BTreeMap<Widget, CardOptions>,
    #[serde(default)]
    pub pages: Vec<Page>,
    /// Navegação de sessão solicitada por atalho ou aprovação.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub requested_module: Option<Module>,
    /// Permite exibir jogo Steam em execução na cápsula quando nenhuma música/vídeo estiver tocando.
    #[serde(default = "default_true_flag")]
    pub show_steam_in_media: bool,
}

/// Define a configuração inicial oculta até o renderer principal aplicar preferências persistidas.
impl Default for Settings {
    fn default() -> Self {
        Self {
            enabled: false,
            presentation: Presentation::Auto,
            initial_module: TabId::BuiltIn(Module::Music),
            visible_tabs: default_visible_tabs(),
            widgets: Vec::new(),
            widget_options: BTreeMap::new(),
            pages: Vec::new(),
            requested_module: None,
            show_steam_in_media: true,
        }
    }
}

/// Informa se a exibição automática de jogos da Steam nas superfícies de mídia do Notch está ligada.
pub(crate) fn steam_in_media_enabled(app: &tauri::AppHandle) -> bool {
    app.try_state::<TopNotchState>()
        .and_then(|s| s.0.lock().ok().map(|cfg| cfg.show_steam_in_media))
        .unwrap_or(true)
}

/// Guarda as preferências de sessão compartilhadas entre a janela principal e o Top Notch.
#[derive(Default)]
pub struct TopNotchState(pub Mutex<Settings>);

/// Confere que comandos de configuração vêm da janela principal.
///
/// # Parâmetros
/// - window: janela Tauri que iniciou a operação; é consultada somente pelo rótulo.
///
/// # Retorno
/// Ok(()) para a janela principal; erro simples para qualquer outra origem.
fn require_main(window: &WebviewWindow) -> Result<(), String> {
    if window.label() == "main" {
        Ok(())
    } else {
        Err("Operação indisponível nesta janela.".into())
    }
}

/// Entrega o código da extensão somente à tela de ajustes do app.
///
/// # Parâmetros
/// - `window`: janela de origem, restrita à janela principal do Tokibi.
/// - `bridge`: canal local que valida os envios da extensão.
/// - `rotate`: invalida o pareamento anterior quando o usuário pede um novo código.
#[tauri::command]
pub fn top_notch_browser_pair(
    window: WebviewWindow,
    bridge: State<'_, crate::media_browser::BrowserBridge>,
    rotate: bool,
) -> Result<String, String> {
    require_main(&window)?;
    bridge.pairing_code(rotate)
}

/// Abre a janela de sincronização de 1 clique por 90 segundos para a próxima extensão solicitante.
///
/// # Parâmetros
/// - `window`: janela de origem, restrita à janela principal do Tokibi.
/// - `bridge`: canal local que autoriza o pareamento rápido.
#[tauri::command]
pub fn top_notch_browser_pair_window(
    window: WebviewWindow,
    bridge: State<'_, crate::media_browser::BrowserBridge>,
) -> Result<(), String> {
    require_main(&window)?;
    bridge.open_pairing_window()
}

/// Aprova ou recusa um pedido de pareamento em espera na tela Notch.
///
/// # Parâmetros
/// - `window`: janela de origem, restrita à janela principal do Tokibi.
/// - `bridge`: canal local que mantém o pedido aguardando decisão.
/// - `approve`: indica se o usuário autorizou o envio do código à extensão.
#[tauri::command]
pub fn top_notch_browser_pair_decision(
    window: WebviewWindow,
    bridge: State<'_, crate::media_browser::BrowserBridge>,
    approve: bool,
) -> Result<(), String> {
    require_main(&window)?;
    bridge.decide_pairing(approve)
}

/// Devolve à janela principal somente a etapa atual de conexão com a extensão.
///
/// # Parâmetros
/// - `window`: origem da consulta, restrita à janela principal.
/// - `bridge`: estado do canal local de mídia.
/// - `media`: snapshot usado pela janela flutuante.
#[tauri::command]
pub fn top_notch_browser_status(
    window: WebviewWindow,
    bridge: State<'_, crate::media_browser::BrowserBridge>,
    media: State<'_, crate::media_smtc::MediaHandle>,
) -> Result<crate::media_browser::BrowserMediaStatus, String> {
    require_main(&window)?;
    Ok(bridge.status(media.snapshot().favicon_data_url.is_some()))
}

/// Abre o gerenciador de extensões pelo botão da janela principal.
///
/// # Parâmetros
/// - `window`: origem do comando, restrita à janela de ajustes do Tokibi.
#[tauri::command]
pub fn top_notch_browser_setup(
    window: WebviewWindow,
) -> Result<crate::browser_setup::BrowserSetup, String> {
    require_main(&window)?;
    crate::browser_setup::open_extensions(window.app_handle())
}

/// Confere que consultas e limites pertencem à janela flutuante do Top Notch.
///
/// # Parâmetros
/// - window: janela Tauri que iniciou a operação; é consultada somente pelo rótulo.
///
/// # Retorno
/// Ok(()) para o Top Notch; erro simples para qualquer outra origem.
fn require_surface(window: &WebviewWindow) -> Result<(), String> {
    if window.label() == LABEL {
        Ok(())
    } else {
        Err("Operação indisponível nesta janela.".into())
    }
}

/// Indica se a aba Notch da janela principal está aberta exibindo a prévia ao vivo.
#[derive(Default)]
pub(crate) struct NotchPreviewActive(AtomicBool);

/// Informa ao runtime se a janela principal está exibindo a prévia do Notch.
///
/// # Parâmetros
/// - `app`: instância da aplicação usada para consultar o estado gerenciado.
///
/// # Retorno
/// Retorna `true` somente enquanto a aba Notch de `main` estiver visível.
pub(crate) fn preview_is_active(app: &tauri::AppHandle) -> bool {
    app.try_state::<NotchPreviewActive>()
        .is_some_and(|state| state.0.load(Ordering::Relaxed))
}

/// Autoriza ou encerra o envio em tempo real de mídia e ondas para a prévia em `main`.
///
/// # Parâmetros
/// - `window`: janela solicitante, restrita à janela principal `main`.
/// - `preview`: sinalizador compartilhado de visibilidade da aba Notch.
/// - `active`: indica se a aba Notch está aberta neste momento.
///
/// # Retorno
/// `Ok(())` quando atualizado pela janela `main`.
#[tauri::command]
pub fn top_notch_preview_active(
    window: WebviewWindow,
    preview: State<'_, NotchPreviewActive>,
    active: bool,
) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Operação indisponível nesta janela.".into());
    }
    preview.0.store(active, Ordering::Relaxed);
    if active {
        wake_media_worker(window.app_handle());
    }
    Ok(())
}

/// Acorda o worker de mídia imediatamente quando uma superfície do Notch passa a precisar de snapshot.
///
/// # Parâmetros
/// - `app`: instância da aplicação usada para alcançar `MediaHandle` sem duplicar estado.
fn wake_media_worker(app: &tauri::AppHandle) {
    if let Some(media) = app.try_state::<crate::media_smtc::MediaHandle>() {
        media.wake();
    }
}

/// Autoriza apenas as superfícies que exibem mídia, clima e métricas.
/// `window` identifica o remetente nativo. A barra precisa ter o Notch habilitado ou, na lista do próprio monitor, um widget que leia esses dados; uma janela de widgets da área de trabalho só acessa com um widget desses ligado, e `main` só acessa enquanto a prévia está aberta.
fn require_data_surface(window: &WebviewWindow) -> Result<(), String> {
    if (crate::taskbar::is_surface_label(window.label())
        && crate::taskbar::surface_reads_data(window.app_handle(), window.label()))
        || (crate::desktop_area::is_area_label(window.label())
            && crate::desktop_area::needs_data(window.app_handle()))
        || (window.label() == "main" && preview_is_active(window.app_handle()))
        || crate::desktop_area::is_options_label(window.label())
    {
        Ok(())
    } else {
        require_surface(window)
    }
}

/// Consulta clima ou cidades na thread de trabalho, sem bloquear a janela flutuante.
///
/// # Parâmetros
/// - `window`: origem da solicitação, restrita à janela nativa do Top Notch.
/// - `query`: seleção validada entre previsão, pesquisa, cidade em vigor, troca de cidade e localização aproximada.
#[tauri::command]
pub async fn top_notch_weather(
    window: WebviewWindow,
    query: crate::notch_weather::Query,
) -> Result<crate::notch_weather::Reply, String> {
    require_data_surface(&window)?;
    let app = window.app_handle().clone();
    tauri::async_runtime::spawn_blocking(move || crate::notch_weather::query(&app, query))
        .await
        .map_err(|_| "weather_unavailable".to_owned())?
        .map_err(str::to_owned)
}

/// Entrega à janela principal as opções que a pessoa mudou em um cartão, no próprio Notch. Só ela confere o cartão e grava.
///
/// # Parâmetros
/// - `window`: Top Notch ou uma barra com o Notch ligado. A origem define qual dos dois Notches muda.
/// - `page`: aba própria do cartão; ausente na aba Widgets.
/// - `card`: `card-N` em uma aba própria ou o nome do cartão na aba Widgets.
/// - `options`: conjunto completo de opções do cartão.
#[tauri::command]
pub fn notch_card_options(
    window: WebviewWindow,
    page: Option<PageId>,
    card: String,
    options: CardOptions,
) -> Result<(), String> {
    let app = window.app_handle();
    let surface = if window.label() == LABEL {
        "top"
    } else if crate::taskbar::is_surface_label(window.label()) && crate::taskbar::notch_is_enabled(app) {
        "bottom"
    } else {
        return Err("Operação indisponível nesta janela.".into());
    };
    if !valid_card_id(&card) {
        return Err("Cartão inválido.".into());
    }
    let change = serde_json::json!({
        "surface": surface, "page": page, "card": card, "options": normalize_options(options),
    });
    app.emit_to(EventTarget::webview_window("main"), "notch-card-options", change)
        .map_err(|error| error.to_string())
}

/// Garante que a janela flutuante do Top Notch seja instanciada apenas enquanto estiver habilitada.
/// Deve rodar fora da thread de UI (comando `async` ou thread auxiliar) para não travar o `WebviewWindowBuilder::build`.
///
/// # Parâmetros
/// - `app`: instância da aplicação usada para recuperar ou construir a WebView sob demanda.
fn ensure_surface(app: &tauri::AppHandle) -> Result<WebviewWindow, String> {
    if let Some(surface) = app.get_webview_window(LABEL) {
        return Ok(surface);
    }
    let surface = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("top-notch.html".into()))
        .title("Tokibi Top Notch")
        .inner_size(f64::from(SURFACE_WIDTH), f64::from(SURFACE_HEIGHT))
        .resizable(false)
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .skip_taskbar(true)
        .focused(false)
        .center()
        .shadow(false)
        .visible(false)
        .disable_drag_drop_handler()
        .build()
        .map_err(|error| error.to_string())?;
    let _ = surface.set_ignore_cursor_events(true);
    let app_handle = app.clone();
    surface.on_window_event(move |event| {
        if matches!(event, tauri::WindowEvent::Destroyed) {
            if let Some(closing) = app_handle.get_webview_window(LABEL) {
                stop_cursor_tracking(&closing);
            } else {
                CURSOR_AREA.with_borrow_mut(|area| *area = None);
            }
        }
    });
    Ok(surface)
}

/// Atualiza o estado do Top Notch, criando a WebView apenas quando ligado e fechando-a ao desativar.
///
/// # Parâmetros
/// - window: janela principal que autoriza a alteração.
/// - state: preferências compartilhadas, atualizadas somente após validar a origem.
/// - enabled: indica se a superfície deve ficar ativa.
/// - presentation: estado inicial entre automático, compacto, hover e aberto.
/// - initial_module: identifica a vista inicial da cápsula.
/// - visible_tabs: abas visíveis na ordem escolhida, ausentes em chamadas legadas.
/// - widgets: composição ordenada de cartões compatíveis do Top Notch.
/// - widget_options: opções dos cartões dessa composição.
/// - pages: páginas personalizadas com retângulos em células da grade.
///
/// # Retorno
/// Ok(()) após guardar a preferência e sincronizar ou encerrar a WebView flutuante.
#[tauri::command]
pub async fn top_notch_set(
    window: WebviewWindow,
    state: State<'_, TopNotchState>,
    enabled: bool,
    presentation: Presentation,
    initial_module: TabId,
    visible_tabs: Option<Vec<TabId>>,
    widgets: Option<Vec<Widget>>,
    widget_options: Option<BTreeMap<Widget, CardOptions>>,
    pages: Option<Vec<Page>>,
    show_steam_in_media: Option<bool>,
) -> Result<(), String> {
    require_main(&window)?;
    let widgets = normalize_widgets(widgets.unwrap_or_default());
    let widget_options = normalize_widget_options(widget_options.unwrap_or_default(), &widgets);
    let pages = normalize_pages(pages.unwrap_or_default());
    let (initial_module, visible_tabs) = normalize_tabs(
        initial_module, visible_tabs.unwrap_or_else(default_visible_tabs), !widgets.is_empty(), &pages,
    );
    let settings = Settings {
        enabled,
        presentation,
        initial_module,
        visible_tabs,
        widgets,
        widget_options,
        pages,
        requested_module: None,
        show_steam_in_media: show_steam_in_media.unwrap_or(true),
    };
    {
        let mut guard = state.0.lock().map_err(|error| error.to_string())?;
        *guard = settings.clone();
    }
    let app = window.app_handle();
    if !enabled {
        if let Some(surface) = app.get_webview_window(LABEL) {
            let surface_for_timer = surface.clone();
            let _ = app.run_on_main_thread(move || stop_cursor_tracking(&surface_for_timer));
            let _ = surface.hide();
            surface.close().map_err(|error| error.to_string())?;
        }
        return Ok(());
    }
    let surface = ensure_surface(app)?;
    surface
        .emit_to(
            EventTarget::webview_window(LABEL),
            "top-notch-settings",
            settings,
        )
        .map_err(|error| error.to_string())?;
    wake_media_worker(app);
    Ok(())
}

/// Envia um controle de reprodução fechado à sessão SMTC atualmente selecionada.
///
/// # Parâmetros
/// - `window`: origem Tauri que precisa ser a superfície do Top Notch.
/// - `media`: worker Windows que escolhe a sessão do sistema e encaminha a ação permitida.
/// - `action`: uma opção entre `play_pause`, `previous` e `next`.
///
/// # Retorno
/// `Ok(())` quando o Windows aceita a ação ou erro estável se não houver sessão compatível.
#[tauri::command]
pub fn top_notch_media_control(
    window: WebviewWindow,
    media: State<'_, crate::media_smtc::MediaHandle>,
    action: String,
) -> Result<(), String> {
    require_data_surface(&window)?;
    media.control(&action).map_err(str::to_owned)
}

/// Devolve a sessão de mídia atual para inicializar a janela sem depender do primeiro evento.
///
/// # Parâmetros
/// - `window`: origem Tauri que precisa ser a superfície do Top Notch.
/// - `media`: estado efêmero mantido pelo worker SMTC do Windows.
///
/// # Retorno
/// Snapshot mais recente, com revisão monotônica para descartar leituras antigas.
#[tauri::command]
pub fn top_notch_media_snapshot(
    window: WebviewWindow,
    media: State<'_, crate::media_smtc::MediaHandle>,
) -> Result<crate::media_smtc::MediaSnapshot, String> {
    require_data_surface(&window)?;
    Ok(media.snapshot())
}

/// Amostra de desempenho que pode ser exibida nos cartões, sem dados de processos ou rede identificável.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WidgetMetrics {
    pub cpu: u8,
    pub gpu: Option<u8>,
    pub ram_mib: u64,
    /// Memória física total, em MiB (o cartão Atividade a usa para calcular a porcentagem da RAM).
    pub ram_total_mib: u64,
    pub rx_kib: u32,
    pub tx_kib: u32,
    /// Carga da bateria de 0 a 100; `None` em desktop sem bateria.
    pub battery_percent: Option<u8>,
    /// `true` enquanto a bateria carrega.
    pub battery_charging: bool,
}

/// Calendário de contribuições do GitHub (só contagens por dia) para o widget Gráfico de contribuições.
/// Só consulta com o monitoramento do GitHub ligado no Painel; usa o `gh` que o usuário já autenticou.
///
/// # Parâmetros
/// - `window`: janela de widgets da área de trabalho autorizada a ler dados.
#[tauri::command]
pub async fn top_notch_widget_contrib(window: WebviewWindow) -> Result<crate::github_contrib::ContribSnapshot, String> {
    require_data_surface(&window)?;
    let enabled = window
        .app_handle()
        .try_state::<crate::gadgets_hub_engine::GadgetsHubRuntimeManager>()
        .is_some_and(|hub| hub.github_monitoring_enabled());
    if !enabled {
        return Ok(crate::github_contrib::ContribSnapshot::empty("disabled"));
    }
    tauri::async_runtime::spawn_blocking(crate::github_contrib::snapshot)
        .await
        .map_err(|_| "Não foi possível ler as contribuições.".to_owned())
}

/// Widgets da barra que mostram compromissos; o de Data os lista no painel que abre.
const BAR_AGENDA_IDS: [&str; 3] = ["next", "dateev", "date"];
/// Cartões da Área de Trabalho que mostram compromissos; o Mês marca os dias.
const AREA_AGENDA_IDS: [&str; 4] = ["next", "dateev", "dateag", "cal"];

/// Só aceita a barra ou a janela de widgets que tenha um widget de agenda à vista.
/// Assim, nenhum calendário é lido sem um lugar onde aparecer.
///
/// # Parâmetros
/// - `window`: janela que fez o pedido.
fn require_agenda_widget(window: &WebviewWindow) -> Result<(), String> {
    let (app, label) = (window.app_handle(), window.label());
    if crate::taskbar::surface_has_widget(app, label, &BAR_AGENDA_IDS)
        || crate::desktop_area::window_has_widget(app, label, &AREA_AGENDA_IDS)
        || crate::desktop_area::is_options_label(label)
    {
        Ok(())
    } else {
        Err("Superfície não autorizada.".into())
    }
}

/// Próximos compromissos dos calendários ligados em Conexões, para a barra e a Área de Trabalho.
/// Devolve o que já foi lido. O endereço do calendário e o da reunião nunca saem do Core.
///
/// # Parâmetros
/// - `window`: barra ou janela de widgets com um widget de agenda.
#[tauri::command]
pub async fn top_notch_widget_agenda(window: WebviewWindow) -> Result<tokibi_contracts::gadgets_hub::GadgetsAgendaStateV1, String> {
    require_agenda_widget(&window)?;
    tauri::async_runtime::spawn_blocking(crate::agenda_feeds::desktop_agenda)
        .await
        .map_err(|_| "Não foi possível ler a agenda.".to_owned())
}

/// Abre no navegador a reunião de um compromisso. A janela só diz o código do evento; o endereço vem da última leitura
/// e precisa ser de um serviço de reunião conhecido.
///
/// # Parâmetros
/// - `window`: barra ou janela de widgets com um widget de agenda.
/// - `id`: código do evento, com 16 algarismos hexadecimais.
#[tauri::command]
pub fn widget_open_event(window: WebviewWindow, id: String) -> Result<(), String> {
    require_agenda_widget(&window)?;
    if id.len() != 16 || !id.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return Err("Compromisso inválido.".into());
    }
    widget_cooldown()?;
    let link = crate::agenda_feeds::event_link(&id).ok_or("Esta reunião não tem mais um link.")?;
    crate::deck_actions::open_meeting_url(&link).map_err(|_| "Não foi possível abrir a reunião.".to_owned())
}

/// Cotações do dia (euro como base) para o Conversor de moedas, de um servidor fixo e com cache de 1 hora.
///
/// # Parâmetros
/// - `window`: barra ou janela de widgets da área de trabalho autorizada a ler dados.
#[tauri::command]
pub async fn widget_currency_rates(window: WebviewWindow) -> Result<crate::currency_rates::RatesSnapshot, String> {
    require_data_surface(&window)?;
    tauri::async_runtime::spawn_blocking(crate::currency_rates::snapshot)
        .await
        .map_err(|_| "Não foi possível ler as cotações.".to_owned())?
        .map_err(str::to_owned)
}

/// Atualiza e devolve o histórico curto da área de transferência (widget Área de transferência): prévias e números
/// de item, nunca o texto inteiro. O histórico só vive na memória e respeita os avisos de "não registrar".
///
/// # Parâmetros
/// - `window`: barra ou janela de widgets da área.
#[tauri::command]
pub fn widget_clipboard_state(window: WebviewWindow) -> Result<crate::clipboard_history::ClipSnapshot, String> {
    require_data_surface(&window)?;
    Ok(crate::clipboard_history::snapshot())
}

/// Copia de volta o item `id` do histórico para a área de transferência; o usuário cola com Ctrl + V.
///
/// # Parâmetros
/// - `window`: barra ou janela de widgets da área.
/// - `id`: número do item, como listado por `widget_clipboard_state`.
#[tauri::command]
pub fn widget_clipboard_paste(window: WebviewWindow, id: u64) -> Result<(), String> {
    require_data_surface(&window)?;
    widget_cooldown()?;
    crate::clipboard_history::copy_back(id)
}

/// Pausa, retoma ou limpa o histórico da área de transferência.
///
/// # Parâmetros
/// - `window`: barra ou janela de widgets da área.
/// - `action`: `pause`, `resume` ou `clear`.
#[tauri::command]
pub fn widget_clipboard_control(window: WebviewWindow, action: String) -> Result<(), String> {
    require_data_surface(&window)?;
    crate::clipboard_history::control(&action).map_err(str::to_owned)
}

/// Indica uma escolha de cor em andamento, para só existir uma espera por vez.
static PICKING_COLOR: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
/// Tempo, em segundos, que o Conta-gotas dá para apontar o cursor antes de ler o pixel.
const PICK_DELAY_SECONDS: u64 = 3;

/// Espera alguns segundos e devolve a cor do pixel sob o cursor (widget Conta-gotas).
/// A espera acontece aqui, no Core: a janela não consegue ler a tela quando quiser, só uma vez por pedido e uma por vez.
///
/// # Parâmetros
/// - `window`: barra ou janela de widgets da área.
///
/// # Retorno
/// A cor em `#RRGGBB`, ou uma frase curta de erro.
#[tauri::command]
pub async fn widget_pick_color(window: WebviewWindow) -> Result<String, String> {
    require_data_surface(&window)?;
    widget_cooldown()?;
    // Só uma escolha de cada vez; a marca é solta ao fim, mesmo com erro.
    if PICKING_COLOR.swap(true, std::sync::atomic::Ordering::SeqCst) {
        return Err("Já estou esperando uma cor.".into());
    }
    let result = tauri::async_runtime::spawn_blocking(|| {
        std::thread::sleep(std::time::Duration::from_secs(PICK_DELAY_SECONDS));
        crate::widget_launch::pick_color_under_cursor()
    })
    .await;
    PICKING_COLOR.store(false, std::sync::atomic::Ordering::SeqCst);
    match result {
        Ok(Ok(color)) => Ok(color),
        Ok(Err(error)) => Err(error.to_owned()),
        Err(_) => Err("Não foi possível ler a cor.".to_owned()),
    }
}

/// Copia para a área de transferência uma cor do histórico do Conta-gotas.
/// Só o formato exato `#RRGGBB` é aceito, então o widget não serve para pôr outro texto na área de transferência.
///
/// # Parâmetros
/// - `window`: barra ou janela de widgets da área.
/// - `hex`: cor no formato `#RRGGBB`.
#[tauri::command]
pub fn widget_copy_color(window: WebviewWindow, hex: String) -> Result<(), String> {
    require_data_surface(&window)?;
    widget_cooldown()?;
    crate::widget_launch::copy_color(&hex)
}

/// Trava ou destrava o teclado (widget Trava do teclado).
/// A duração vem da configuração guardada pelo Core e é limitada a 5 minutos; a janela só diz se quer travar ou destravar.
/// Destravar nunca exige configuração nem espera.
///
/// # Parâmetros
/// - `window`: barra ou janela de widgets da área.
/// - `uid`: identificador do cartão na área; vazio na barra.
/// - `lock`: `true` para travar; `false` para destravar.
///
/// # Retorno
/// Segundos de trava quando travou; `0` quando destravou.
#[tauri::command]
pub fn widget_keyboard_lock(window: WebviewWindow, uid: Option<String>, lock: bool) -> Result<u32, String> {
    require_data_surface(&window)?;
    if !lock {
        crate::keyboard_lock::stop();
        return Ok(0);
    }
    let app = window.app_handle();
    let config = if crate::desktop_area::is_area_label(window.label()) {
        let uid = uid.ok_or("Cartão não informado.")?;
        crate::desktop_area::card_config(app, window.label(), &uid, "kbd")
    } else if crate::taskbar::is_surface_label(window.label()) {
        crate::taskbar::bar_widget_config(app, window.label(), "kbd")
    } else {
        None
    };
    widget_cooldown()?;
    let seconds = crate::keyboard_lock::seconds_from_config(config.as_deref().unwrap_or("{}"));
    crate::keyboard_lock::start(seconds).map_err(str::to_owned)
}

/// Abre o arquivo da posição `index` da Prateleira.
/// O caminho vem da configuração guardada pelo Core e é revalidado (unidade local, sem `..`, sem programas ou scripts);
/// a janela só informa a posição.
///
/// # Parâmetros
/// - `window`: barra ou janela de widgets da área.
/// - `uid`: identificador do cartão na área; vazio na barra.
/// - `index`: posição do arquivo na lista, de 0 a 4.
#[tauri::command]
pub fn widget_open_shelf(window: WebviewWindow, uid: Option<String>, index: u8) -> Result<(), String> {
    require_data_surface(&window)?;
    let app = window.app_handle();
    let config = (if crate::desktop_area::is_area_label(window.label()) {
        let uid = uid.ok_or("Cartão não informado.")?;
        crate::desktop_area::card_config(app, window.label(), &uid, "shelf")
    } else if crate::taskbar::is_surface_label(window.label()) {
        crate::taskbar::bar_widget_config(app, window.label(), "shelf")
    } else {
        None
    })
    .ok_or("Prateleira não configurada.")?;
    widget_cooldown()?;
    crate::widget_launch::open_shelf_file(&config, usize::from(index))
}

/// Lista as capturas de tela mais recentes (só nome e hora) para o widget Capturas de tela.
///
/// # Parâmetros
/// - `window`: barra ou janela de widgets da área.
#[tauri::command]
pub fn top_notch_widget_shots(window: WebviewWindow) -> Result<Vec<crate::widget_launch::RecentFile>, String> {
    require_data_surface(&window)?;
    Ok(crate::widget_launch::list_shots())
}

/// Abre uma captura pelo nome que o próprio Core listou; o nome é revalidado e procurado na pasta de capturas.
///
/// # Parâmetros
/// - `window`: barra ou janela de widgets da área.
/// - `name`: nome do arquivo como mostrado pelo widget.
#[tauri::command]
pub fn widget_open_shot(window: WebviewWindow, name: String) -> Result<(), String> {
    require_data_surface(&window)?;
    widget_cooldown()?;
    crate::widget_launch::open_shot(&name)
}

/// Abre a ferramenta de recorte do Windows; nada vem da janela do widget.
///
/// # Parâmetros
/// - `window`: barra ou janela de widgets da área.
#[tauri::command]
pub fn widget_start_capture(window: WebviewWindow) -> Result<(), String> {
    require_data_surface(&window)?;
    widget_cooldown()?;
    crate::widget_launch::start_capture()
}

/// Copia para a área de transferência o emoji da posição `index` do widget Emoji.
/// O texto vem da configuração guardada pelo Core e é revalidado como emoji; a janela só informa a posição.
///
/// # Parâmetros
/// - `window`: barra ou janela de widgets da área.
/// - `uid`: identificador do cartão na área; vazio na barra.
/// - `index`: posição do emoji na lista, de 0 a 7.
#[tauri::command]
pub fn widget_copy_emoji(window: WebviewWindow, uid: Option<String>, index: u8) -> Result<(), String> {
    require_data_surface(&window)?;
    let app = window.app_handle();
    let config = (if crate::desktop_area::is_area_label(window.label()) {
        let uid = uid.ok_or("Cartão não informado.")?;
        crate::desktop_area::card_config(app, window.label(), &uid, "emoji")
    } else if crate::taskbar::is_surface_label(window.label()) {
        crate::taskbar::bar_widget_config(app, window.label(), "emoji")
    } else {
        None
    })
    .ok_or("Emojis não configurados.")?;
    widget_cooldown()?;
    crate::widget_launch::copy_emoji(&config, usize::from(index))
}

/// Lista os itens abertos recentemente (só nome e hora) para o widget Arquivos recentes.
///
/// # Parâmetros
/// - `window`: barra ou janela de widgets da área; a janela principal usa dados de exemplo.
#[tauri::command]
pub fn top_notch_widget_recent(window: WebviewWindow) -> Result<Vec<crate::widget_launch::RecentFile>, String> {
    require_data_surface(&window)?;
    Ok(crate::widget_launch::list_recent())
}

/// Abre um item recente pelo nome que o próprio Core listou; o nome é revalidado e procurado na pasta Recent.
///
/// # Parâmetros
/// - `window`: barra ou janela de widgets da área.
/// - `name`: nome do item como mostrado pelo widget.
#[tauri::command]
pub fn widget_open_recent(window: WebviewWindow, name: String) -> Result<(), String> {
    require_data_surface(&window)?;
    widget_cooldown()?;
    crate::widget_launch::open_recent(&name)
}

/// Lê a amostra em memória do Hub, sem acionar coleta nem expor a configuração do Painel.
///
/// # Parâmetros
/// - `window`: WebView nativa do Notch habilitado ou janela principal com a bancada ativa.
#[tauri::command]
pub fn top_notch_widget_metrics(window: WebviewWindow) -> Result<Option<WidgetMetrics>, String> {
    require_data_surface(&window)?;
    Ok(window.app_handle().try_state::<crate::gadgets_hub_engine::GadgetsHubRuntimeManager>()
        .and_then(|hub| hub.notch_metrics()))
}

/// Máximo de janelas de cota devolvidas ao widget do Claude.
const GLANCE_MAX_WINDOWS: usize = 4;
/// Máximo de pull requests devolvidos em cada lista do GitHub.
const GLANCE_MAX_PRS: usize = 4;
/// Máximo de discos devolvidos ao widget de armazenamento.
pub(crate) const GLANCE_MAX_DISKS: usize = 8;

/// Janela de consumo do Claude (5 horas, semanal) pronta para o widget.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GlanceWindow {
    pub id: String,
    pub label: String,
    pub used_percent: u8,
    pub resets_at_epoch: Option<i64>,
}

/// Cotas do Claude: estado da leitura, plano e janelas de consumo, sem sessões, modelos ou caminhos.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GlanceClaude {
    pub status: String,
    /// O que falta para a leitura funcionar, em uma frase; vazio quando está tudo certo.
    pub note: String,
    pub plan: String,
    pub session_tokens: u64,
    pub windows: Vec<GlanceWindow>,
}

/// Pull request resumido: repositório, número, título e estado dos checks.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GlancePr {
    pub repo: String,
    pub number: u32,
    pub title: String,
    pub ci_state: String,
}

/// Resumo do GitHub: contagens e as listas curtas de PRs, sem usuário, notificações ou token.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GlanceGithub {
    pub status: String,
    /// O que falta para a leitura funcionar, em uma frase; vazio quando está tudo certo.
    pub note: String,
    pub review_requested: u32,
    pub open_prs: u32,
    pub review_requests: Vec<GlancePr>,
    pub my_prs: Vec<GlancePr>,
}

/// Volume local: letra, nome curto e ocupação.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GlanceDisk {
    pub mount: String,
    pub label: String,
    pub used_gb_tenths: u32,
    pub total_gb_tenths: u32,
    pub used_percent: u8,
}

/// Tudo o que os widgets Limites do Claude, Pull requests, Esperando você e Armazenamento leem do Hub.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WidgetGlance {
    pub claude: Option<GlanceClaude>,
    pub github: GlanceGithub,
    pub disks: Vec<GlanceDisk>,
}

/// Corta um texto no número de caracteres indicado.
///
/// # Parâmetros
/// - `text`: texto de origem (entrada).
/// - `limit`: máximo de caracteres mantidos (entrada).
fn clip(text: &str, limit: usize) -> String {
    text.chars().take(limit).collect()
}

/// Reduz uma lista de PRs do Hub aos campos exibidos e ao limite da interface.
///
/// # Parâmetros
/// - `items`: PRs vindos do coletor de GitHub (entrada).
fn glance_prs(items: &[tokibi_contracts::gadgets_hub::GadgetsGithubPrItemV1]) -> Vec<GlancePr> {
    items
        .iter()
        .take(GLANCE_MAX_PRS)
        .map(|item| GlancePr {
            repo: clip(&item.repo, 40),
            number: item.number,
            title: clip(&item.title, 72),
            ci_state: clip(&item.ci_state, 12),
        })
        .collect()
}

impl WidgetGlance {
    /// Monta o resumo enxuto a partir do que o Hub já guarda em memória.
    ///
    /// # Parâmetros
    /// - `quotas`: cotas atuais por provedor de IA (entrada); só o Claude é usado.
    /// - `github`: resumo do GitHub (entrada).
    /// - `disks`: volumes já reduzidos pelo coletor de telemetria (entrada).
    pub(crate) fn build(
        quotas: &[tokibi_contracts::gadgets_hub::GadgetsAiProviderQuotaV1],
        github: &tokibi_contracts::gadgets_hub::GadgetsGithubSummaryV1,
        disks: Vec<GlanceDisk>,
    ) -> Self {
        let claude = quotas.iter().find(|quota| quota.provider == "claude").map(|quota| GlanceClaude {
            status: clip(&quota.status, 16),
            note: clip(&quota.status_note, 120),
            plan: clip(&quota.plan_label, 16),
            session_tokens: quota.session_total_tokens,
            windows: quota
                .windows
                .iter()
                .take(GLANCE_MAX_WINDOWS)
                .map(|window| GlanceWindow {
                    id: clip(&window.id, 16),
                    label: clip(&window.label, 24),
                    used_percent: window.used_percent.min(100),
                    resets_at_epoch: window.resets_at_epoch,
                })
                .collect(),
        });
        Self {
            claude,
            github: GlanceGithub {
                status: clip(&github.status, 16),
                note: clip(&github.status_note, 120),
                review_requested: github.review_requested_count,
                open_prs: github.open_prs_count,
                review_requests: glance_prs(&github.review_requests),
                my_prs: glance_prs(&github.my_prs),
            },
            disks,
        }
    }
}

/// Lê, do cache do Hub, as cotas do Claude, os PRs do GitHub e os discos, sem acionar coleta nova nem expor a configuração do Painel.
///
/// # Parâmetros
/// - `window`: WebView da barra, da área de trabalho ou do Notch autorizada a ler dados.
///
/// # Retorno
/// Resumo enxuto, ou `None` enquanto o Hub não estiver instalado.
#[tauri::command]
pub fn top_notch_widget_glance(window: WebviewWindow) -> Result<Option<WidgetGlance>, String> {
    require_data_surface(&window)?;
    Ok(window
        .app_handle()
        .try_state::<crate::gadgets_hub_engine::GadgetsHubRuntimeManager>()
        .map(|hub| hub.widget_glance()))
}

/// Intervalo mínimo entre dois atalhos disparados por widgets, para um clique repetido não abrir dezenas de janelas.
const WIDGET_SHORTCUT_COOLDOWN: std::time::Duration = std::time::Duration::from_millis(600);
/// Instante do último atalho disparado por um widget.
static LAST_WIDGET_SHORTCUT: Mutex<Option<std::time::Instant>> = Mutex::new(None);

/// Aplica o intervalo mínimo entre ações de widgets (atalhos e pastas).
/// Devolve erro se a última ação foi há menos de `WIDGET_SHORTCUT_COOLDOWN`.
fn widget_cooldown() -> Result<(), String> {
    let mut last = LAST_WIDGET_SHORTCUT.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    let now = std::time::Instant::now();
    if last.is_some_and(|previous| now.duration_since(previous) < WIDGET_SHORTCUT_COOLDOWN) {
        return Err("Aguarde um instante.".into());
    }
    *last = Some(now);
    Ok(())
}

/// Confere se `id` tem o formato de um id de atalho: 1 a 40 caracteres ASCII entre letras, números, `-` e `_`.
/// `id` vem de uma janela de widgets e não é confiável.
fn shortcut_id_is_valid(id: &str) -> bool {
    (1..=40).contains(&id.len()) && id.bytes().all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
}

/// Executa o atalho cadastrado no Painel que um widget Atalho aponta.
///
/// O widget só envia o `id`; quem decide o que abrir é o Core, que recusa tudo o que não for atalho de
/// programa ou link sem alternância (ver `run_widget_shortcut`).
///
/// # Parâmetros
/// - `window`: barra, janela de widgets da área ou `main` com a prévia ativa.
/// - `id`: identificador do atalho no Painel.
///
/// # Retorno
/// O rótulo do atalho executado, ou uma frase de erro para mostrar ao usuário.
#[tauri::command]
pub fn widget_run_shortcut(window: WebviewWindow, id: String) -> Result<String, String> {
    require_data_surface(&window)?;
    if !shortcut_id_is_valid(&id) {
        return Err("Atalho inválido.".into());
    }
    widget_cooldown()?;
    let app = window.app_handle();
    // Programas e sites escolhidos no próprio widget: o Core lê o que guardou, nunca o que a janela informa.
    if crate::widget_launch::is_saved_link(&id) {
        let label = window.label();
        let configs = if crate::desktop_area::is_area_label(label) {
            crate::desktop_area::window_configs(app, label, &["shortcut", "apps"])
        } else {
            ["shortcut", "apps"].iter().filter_map(|kind| crate::taskbar::bar_widget_config(app, label, kind)).collect()
        };
        let target = configs.iter().find_map(|config| crate::widget_launch::saved_link(config, &id)).ok_or("Escolha de novo o que este widget abre.")?;
        return crate::widget_launch::open_link(&target).map(|()| String::new());
    }
    let hub = app
        .try_state::<crate::gadgets_hub_engine::GadgetsHubRuntimeManager>()
        .ok_or("O Hub ainda não está pronto.")?;
    hub.run_widget_shortcut(app, &id).map_err(|code| match code {
        "unknown_shortcut_id" => "Atalho não encontrado no Painel.".to_owned(),
        "shortcut_not_allowed_for_widgets" => "Só atalhos de programa ou link podem ir para um widget.".to_owned(),
        other => format!("Não foi possível abrir ({other})."),
    })
}

/// Atalhos que os widgets Atalho e Coleção de apps podem usar, em JSON para o painel de opções.
/// `app` fornece o Hub; sem ele, a lista vem vazia.
pub(crate) fn widget_shortcut_choices(app: &tauri::AppHandle) -> serde_json::Value {
    let choices = app
        .try_state::<crate::gadgets_hub_engine::GadgetsHubRuntimeManager>()
        .map(|hub| hub.widget_shortcut_choices())
        .unwrap_or_default();
    choices
        .into_iter()
        .filter(|(id, _, _)| shortcut_id_is_valid(id))
        .map(|(id, label, color)| serde_json::json!({ "id": id, "label": label, "color": color }))
        .collect()
}

/// Abre no Explorer uma das Pastas favoritas de um widget.
///
/// O widget informa só a posição (`index`) e, na área de trabalho, o `uid` do cartão. O caminho vem da
/// configuração que o Core já guarda (item da barra ou cartão deste monitor), e só pastas locais que existem são abertas.
///
/// # Parâmetros
/// - `window`: barra ou janela de widgets da área; a janela principal não abre pastas por aqui.
/// - `uid`: identificador do cartão na área; vazio na barra.
/// - `index`: posição da pasta na lista, de 0 a 4.
#[tauri::command]
pub fn widget_open_folder(window: WebviewWindow, uid: Option<String>, index: u8) -> Result<(), String> {
    require_data_surface(&window)?;
    let app = window.app_handle();
    let config = (if crate::desktop_area::is_area_label(window.label()) {
        let uid = uid.ok_or("Cartão não informado.")?;
        crate::desktop_area::card_config(app, window.label(), &uid, "favs")
    } else if crate::taskbar::is_surface_label(window.label()) {
        crate::taskbar::bar_widget_config(app, window.label(), "favs")
    } else {
        None
    })
    .ok_or("Pastas favoritas não configuradas.")?;
    widget_cooldown()?;
    crate::widget_launch::open_folder(&config, usize::from(index))
}

/// Devolve as preferências atuais apenas à janela flutuante autorizada.
///
/// # Parâmetros
/// - window: janela solicitante, validada pelo rótulo nativo.
/// - state: configuração de sessão escrita pela janela principal.
///
/// # Retorno
/// Cópia das opções usadas para iniciar ou atualizar o preview isolado.
#[tauri::command]
pub fn top_notch_settings(
    window: WebviewWindow,
    state: State<'_, TopNotchState>,
) -> Result<Settings, String> {
    require_surface(&window)?;
    state
        .0
        .lock()
        .map(|settings| settings.clone())
        .map_err(|error| error.to_string())
}

/// Aplica a área de interação dentro de uma janela com tamanho estável entre os estados.
///
/// # Parâmetros
/// - window: janela flutuante validada pelo rótulo nativo.
/// - state: indica se a janela continua habilitada antes de exibi-la.
/// - width: largura clicável em pixels CSS, de 250 a 1.004, incluindo os cantos.
/// - height: altura clicável em pixels CSS, de 34 a 800, incluindo a cápsula de módulos.
///
/// # Retorno
/// `Ok(())` após sincronizar a janela, ou sem efeito se ela estiver desativada.
/// Se a configuração do cursor falhar na abertura, a janela continua oculta.
#[tauri::command]
pub fn top_notch_layout(
    window: WebviewWindow,
    state: State<'_, TopNotchState>,
    width: u32,
    height: u32,
) -> Result<(), String> {
    require_surface(&window)?;
    if !(250..=SURFACE_WIDTH).contains(&width) || !(34..=SURFACE_HEIGHT).contains(&height) {
        return Err("Dimensões do Top Notch fora do intervalo permitido.".into());
    }
    if !state.0.lock().map_err(|error| error.to_string())?.enabled {
        return Ok(());
    }

    let monitor = window
        .primary_monitor()
        .map_err(|error| error.to_string())?
        .or(window
            .current_monitor()
            .map_err(|error| error.to_string())?)
        .ok_or("Nenhum monitor disponível para o Top Notch.")?;
    let scale = monitor.scale_factor();
    let monitor_size = monitor.size();
    let surface_width = ((f64::from(SURFACE_WIDTH) * scale).round() as u32).min(monitor_size.width);
    let surface_height =
        ((f64::from(SURFACE_HEIGHT) * scale).round() as u32).min(monitor_size.height);
    let requested_width = ((f64::from(width) * scale).round() as u32).min(surface_width);
    let requested_height = ((f64::from(height) * scale).round() as u32).min(surface_height);
    let x = monitor.position().x + ((monitor_size.width - surface_width) / 2) as i32;
    let y = monitor.position().y;

    let hwnd = window.hwnd().map_err(|error| error.to_string())?.0;
    let mut bounds = RECT::default();
    // O comando síncrono roda na thread da janela. O HWND pertence ao Tauri durante a chamada.
    if unsafe { GetWindowRect(hwnd, &mut bounds) } == 0 {
        return Err(std::io::Error::last_os_error().to_string());
    }
    if bounds.left != x
        || bounds.top != y
        || bounds.right - bounds.left != surface_width as i32
        || bounds.bottom - bounds.top != surface_height as i32
    {
        // Aplica posição e tamanho juntos somente na abertura ou quando o monitor muda.
        if unsafe {
            SetWindowPos(
                hwnd,
                null_mut(),
                x,
                y,
                surface_width as i32,
                surface_height as i32,
                SWP_NOACTIVATE | SWP_NOZORDER | SWP_NOOWNERZORDER,
            )
        } == 0
        {
            return Err(std::io::Error::last_os_error().to_string());
        }
    }

    let was_visible = window.is_visible().map_err(|error| error.to_string())?;
    let left = x + ((surface_width - requested_width) / 2) as i32;
    let hitbox = RECT {
        left,
        top: y,
        right: left + requested_width as i32,
        bottom: y + requested_height as i32,
    };
    CURSOR_AREA.with_borrow_mut(|area| {
        if let Some(area) = area {
            area.bounds = hitbox;
        } else {
            // O HWND cancela o timer quando a janela é destruída. Desativar o Top Notch também o cancela.
            if unsafe { SetTimer(hwnd, CURSOR_TIMER, 10, Some(cursor_tick)) } == 0 {
                return Err("Não foi possível acompanhar o ponteiro do Top Notch.");
            }
            *area = Some(CursorArea {
                window: window.clone(),
                bounds: hitbox,
                ignores_cursor: None,
            });
        }
        Ok(())
    })?;
    if let Err(error) = sync_cursor_area() {
        stop_cursor_tracking(&window);
        let _ = window.hide();
        return Err(error);
    }
    if !was_visible {
        if let Err(error) = window.show() {
            stop_cursor_tracking(&window);
            return Err(error.to_string());
        }
        // Reaplica `WS_EX_TRANSPARENT` após `show()` para evitar que a camada invisível `1004x800` capture cliques na moldura abaixo.
        CURSOR_AREA.with_borrow_mut(|area| {
            if let Some(area) = area {
                area.ignores_cursor = None;
            }
        });
        if let Err(error) = sync_cursor_area() {
            stop_cursor_tracking(&window);
            let _ = window.hide();
            return Err(error);
        }
    }
    Ok(())
}

/// Abre o Top Notch diretamente no módulo `routines` com foco de teclado para entrada imediata.
///
/// # Parâmetros
/// - `app`: instância da aplicação Tauri usada para atualizar o estado compartilhado e focar a janela.
pub(crate) fn open_agent_surface(app: &tauri::AppHandle) -> Result<(), String> {
    let state = app.state::<TopNotchState>();
    let settings = {
        let mut guard = state.0.lock().map_err(|error| error.to_string())?;
        guard.enabled = true;
        guard.presentation = Presentation::Open;
        guard.requested_module = Some(Module::Routines);
        guard.clone()
    };
    let surface = ensure_surface(app)?;
    surface
        .emit_to(
            EventTarget::webview_window(LABEL),
            "top-notch-settings",
            settings,
        )
        .map_err(|error| error.to_string())?;
    surface
        .emit_to(EventTarget::webview_window(LABEL), "agent-hotkey-open", ())
        .map_err(|error| error.to_string())?;
    let _ = surface.set_ignore_cursor_events(false);
    let _ = surface.show();
    let _ = surface.set_focus();
    wake_media_worker(app);
    Ok(())
}

/// Expande o Top Notch para exibir um pedido de aprovação somente quando ele já está habilitado.
///
/// # Parâmetros
/// - `app`: instância da aplicação Tauri usada para atualizar apresentação sem roubar foco para o input.
pub(crate) fn open_approval_surface(app: &tauri::AppHandle) -> Result<(), String> {
    let maybe_settings = if let Some(state) = app.try_state::<TopNotchState>() {
        if let Ok(mut guard) = state.0.lock() {
            if !guard.enabled {
                return Ok(());
            }
            guard.presentation = Presentation::Open;
            guard.requested_module = Some(Module::Routines);
            Some(guard.clone())
        } else {
            None
        }
    } else {
        None
    };

    let Some(settings) = maybe_settings else {
        return Ok(());
    };
    let surface = ensure_surface(app)?;
    surface
        .emit_to(
            EventTarget::webview_window(LABEL),
            "top-notch-settings",
            settings,
        )
        .map_err(|error| error.to_string())?;
    let _ = surface.set_ignore_cursor_events(false);
    let _ = surface.show();
    let _ = surface.set_focus();
    wake_media_worker(app);
    Ok(())
}

/// Concede ou libera foco de teclado para o campo de entrada do agente no Top Notch ou na barra.
///
/// # Parâmetros
/// - `window`: superfície autorizada que solicitou foco para digitação.
/// - `focused`: `true` ao focar o campo de entrada; `false` ao recolher o painel.
#[tauri::command]
pub fn top_notch_agent_focus(window: WebviewWindow, focused: bool) -> Result<(), String> {
    if window.label() != LABEL && !crate::taskbar::is_surface_label(window.label()) {
        return Err("Operação indisponível nesta janela.".into());
    }
    if crate::taskbar::is_surface_label(window.label()) {
        let _ = window.set_focusable(focused);
    }
    if focused {
        let _ = window.set_ignore_cursor_events(false);
        let _ = window.set_focus();
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    #[test]
    fn widget_shortcut_id_accepts_only_safe_identifiers() {
        assert!(super::shortcut_id_is_valid("abrir-vscode_2"));
        assert!(!super::shortcut_id_is_valid(""));
        assert!(!super::shortcut_id_is_valid("a b"));
        assert!(!super::shortcut_id_is_valid("..\\calc"));
        assert!(!super::shortcut_id_is_valid(&"a".repeat(41)));
    }

    use super::*;
    use TabId::BuiltIn;

    /// O resumo dos widgets de IA e GitHub só leva o Claude, corta listas e limita percentuais e textos.
    #[test]
    fn widget_glance_keeps_only_claude_and_limits_lists() {
        use tokibi_contracts::gadgets_hub::{
            GadgetsAiProviderQuotaV1, GadgetsAiQuotaWindowV1, GadgetsGithubPrItemV1, GadgetsGithubSummaryV1,
        };
        let window = |id: &str, used: u8| GadgetsAiQuotaWindowV1 {
            id: id.to_owned(),
            label: "5 horas".to_owned(),
            used_percent: used,
            ..Default::default()
        };
        let quotas = vec![
            GadgetsAiProviderQuotaV1 { provider: "codex".to_owned(), ..Default::default() },
            GadgetsAiProviderQuotaV1 {
                provider: "claude".to_owned(),
                status: "ready".to_owned(),
                windows: vec![window("5h", 40), window("weekly", 250), window("a", 1), window("b", 2), window("c", 3)],
                ..Default::default()
            },
        ];
        let pr = GadgetsGithubPrItemV1 { title: "x".repeat(200), ..Default::default() };
        let github = GadgetsGithubSummaryV1 {
            status: "ready".to_owned(),
            my_prs: vec![pr.clone(), pr.clone(), pr.clone(), pr.clone(), pr.clone(), pr],
            ..Default::default()
        };
        let glance = WidgetGlance::build(&quotas, &github, Vec::new());
        let claude = glance.claude.expect("o Claude deve estar presente");
        assert_eq!(claude.windows.len(), GLANCE_MAX_WINDOWS);
        assert_eq!(claude.windows[1].used_percent, 100);
        assert_eq!(glance.github.my_prs.len(), GLANCE_MAX_PRS);
        assert_eq!(glance.github.my_prs[0].title.chars().count(), 72);
        let none = WidgetGlance::build(&[], &github, Vec::new());
        assert!(none.claude.is_none());
    }

    /// Preserva a aba inicial dos payloads sem perfil.
    #[test]
    fn legacy_settings_preserve_the_initial_tab() {
        let settings: Settings = serde_json::from_value(serde_json::json!({
            "enabled": true,
            "presentation": "open",
            "initialModule": "focus"
        }))
        .unwrap();
        assert!(settings.initial_module == BuiltIn(Module::Focus));
        assert!(settings.visible_tabs == default_visible_tabs());
        assert!(settings.requested_module.is_none());
    }

    /// Exige abas únicas e seleciona a primeira visível quando a inicial estiver oculta.
    #[test]
    fn tab_profile_keeps_a_visible_initial_module() {
        let (initial, tabs) = normalize_tabs(
            BuiltIn(Module::Music),
            vec![BuiltIn(Module::Focus), BuiltIn(Module::Focus), BuiltIn(Module::Calendar)],
            false,
            &[],
        );
        assert!(initial == BuiltIn(Module::Focus));
        assert!(tabs == vec![BuiltIn(Module::Focus), BuiltIn(Module::Calendar)]);
        assert!(normalize_tabs(BuiltIn(Module::Music), Vec::new(), false, &[]).1 == default_visible_tabs());
    }

    /// A aba Widgets opcional depende da composição e mantém a ordem dos cartões aceitos.
    #[test]
    fn widgets_require_content() {
        let widgets = normalize_widgets(vec![Widget::Clock, Widget::Media, Widget::Clock]);
        assert!(widgets == vec![Widget::Clock, Widget::Media]);
        let tabs = vec![BuiltIn(Module::Widgets), BuiltIn(Module::Music)];
        assert!(normalize_tabs(tabs[0], tabs.clone(), true, &[]).0 == tabs[0]);
        assert!(normalize_tabs(tabs[0], tabs.clone(), false, &[]).0 == tabs[1]);
    }

    /// Aceita abas personalizadas no mesmo fio das integradas e descarta colisões e referências órfãs.
    #[test]
    fn custom_tabs_only_use_valid_page_placements() {
        let pages = normalize_pages(serde_json::from_value(serde_json::json!([{
            "id": "page-2", "title": "Minha aba",
            "widgets": [
                { "id": "card-1", "widget": "clock", "col": 0, "row": 0, "w": 4, "h": 2 },
                { "id": "card-2", "widget": "clock", "col": 3, "row": 0, "w": 4, "h": 2 },
                { "id": "card-3", "widget": "stat-cpu", "col": 0, "row": 0, "w": 4, "h": 255 }
            ]
        }])).unwrap());
        let tab = TabId::Page(PageId(2));
        assert_eq!(pages[0].widgets.len(), 1);
        assert!(normalize_tabs(tab, vec![TabId::Page(PageId(1)), tab], false, &pages) == (tab, vec![tab]));
        assert_eq!(serde_json::to_value(tab).unwrap(), serde_json::json!("page-2"));
        assert!(serde_json::from_value::<TabId>(serde_json::json!("page-02")).is_err());
    }

    /// Confere que o ícone escolhido percorre o IPC e que páginas antigas e IDs desconhecidos ganham um símbolo local.
    #[test]
    fn page_icons_round_trip_with_a_safe_default() {
        let pages = normalize_pages(serde_json::from_value(serde_json::json!([
            { "id": "page-1", "title": "Rotina", "icon": "pets", "widgets": [] },
            { "id": "page-2", "title": "Painel antigo", "widgets": [] },
            { "id": "page-3", "title": "Ícone removido", "icon": "https://example.com/custom.svg", "widgets": [] }
        ])).unwrap());
        assert_eq!(pages[0].icon, PageIcon::Pets);
        assert_eq!(pages[1].icon, PageIcon::Dashboard);
        assert_eq!(pages[2].icon, PageIcon::Dashboard);
        let serialized = serde_json::to_value(pages).unwrap();
        assert_eq!(serialized[0]["icon"], "pets");
        assert_eq!(serialized[1]["icon"], "dashboard");
        assert_eq!(serialized[2]["icon"], "dashboard");
    }
}
