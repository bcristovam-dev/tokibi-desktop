//! Janelas dos widgets da área de trabalho: uma por monitor, transparentes, sem foco e clicáveis só sobre os cartões.
//!
//! A janela principal envia o layout de cada monitor (`desktop_area_set`); o Core valida, abre ou fecha uma janela
//! por monitor e a mantém logo acima dos ícones da área de trabalho e abaixo dos demais aplicativos.

use std::{
    cell::Cell,
    collections::HashMap,
    ptr::{null, null_mut},
    sync::{mpsc, Mutex},
    time::{Duration, Instant},
};

use serde::{Deserialize, Serialize};
use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, WindowEvent, Wry,
};
use windows::Win32::UI::Input::KeyboardAndMouse::{VIRTUAL_KEY, VK_LWIN};
use windows_sys::Win32::{
    Foundation::{HWND, POINT},
    Graphics::Gdi::{CombineRgn, CreateRectRgn, DeleteObject, SetWindowRgn, RGN_OR},
    UI::Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass},
    UI::WindowsAndMessaging::{
        FindWindowExW, FindWindowW, GetCursorPos, GetWindow, GetWindowLongPtrW, GetWindowThreadProcessId, IsWindow, IsWindowVisible,
        SetWindowLongPtrW, SetWindowPos, WINDOWPOS, WM_NCDESTROY, WM_WINDOWPOSCHANGING,
        ShowWindow, GWL_EXSTYLE, GWL_STYLE, GW_HWNDNEXT, GW_HWNDPREV, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE,
        SWP_NOSIZE, SWP_NOZORDER, SW_SHOWNOACTIVATE, WS_EX_APPWINDOW, WS_EX_CLIENTEDGE, WS_EX_NOACTIVATE,
        WS_EX_TOOLWINDOW, WS_EX_TOPMOST, WS_EX_WINDOWEDGE, WS_OVERLAPPEDWINDOW, WS_POPUP,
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
const READY_IDS: [&str; 42] = [
    "media", "date", "wnow", "sys", "net", "clock", "analog", "pomo", "timer", "stopw", "prog", "water", "wfore", "wcond",
    "claude", "prs", "waiting", "disks", "world", "count", "note", "bat", "cal", "shortcut", "favs", "recent", "apps", "conv", "emoji", "pet", "shots", "shelf", "kbd", "picker", "clip", "nexttask", "tasks", "counter", "contrib",
    "next", "dateev", "dateag",
];
/// Widgets que guardam configuração própria (cidades, data, texto); os demais não aceitam `config`.
const CONFIG_IDS: [&str; 10] = ["world", "count", "note", "shortcut", "favs", "apps", "conv", "emoji", "shelf", "kbd"];
/// Tamanho máximo, em caracteres, da configuração de um cartão (JSON como texto).
const MAX_CONFIG: usize = 2000;
/// Widgets que leem mídia, clima, métricas, cotas de IA, GitHub ou discos do Core.
const DATA_IDS: [&str; 23] = ["media", "wnow", "wfore", "wcond", "sys", "net", "claude", "prs", "waiting", "disks", "bat", "shortcut", "favs", "recent", "apps", "emoji", "shots", "shelf", "kbd", "picker", "clip", "conv", "contrib"];
/// Valor de `HWND_NOTOPMOST` do Windows: acima de todas as janelas comuns e abaixo das sempre-no-topo.
const HWND_NOTOPMOST: isize = -2;
/// Identificador do filtro de mensagens que segura a camada das janelas de widgets.
const LEVEL_SUBCLASS_ID: usize = 0x746B_6177;
/// Medidas da grade em pixels CSS; precisam ser iguais às de `area-model.ts`.
const GRID_CELL: f64 = 116.0;
const GRID_GAP: f64 = 14.0;
const GRID_MARGIN: f64 = 24.0;
/// Faixa de baixo que a grade deixa livre para a barra de tarefas.
const GRID_BOTTOM: f64 = 56.0;

thread_local! {
    /// `true` só enquanto o próprio Tokibi muda a camada de uma janela de widgets.
    static RESTACKING: Cell<bool> = const { Cell::new(false) };
}
/// Evento enviado à janela principal quando um cartão é arrastado na própria área de trabalho.
const MOVED_EVENT: &str = "desktop-area-moved";
/// Evento enviado à janela do monitor sob o ponteiro com o cartão que vem de outro monitor; `null` quando ele sai.
const CARRY_EVENT: &str = "desktop-area-carry";
/// Rótulo da janela do modo de edição (uma só, sobre o monitor escolhido).
const EDIT_LABEL: &str = "tokibi-edit";
/// Rótulo do painel de opções de um cartão. Existe no máximo um, aberto ao lado do widget.
const OPTIONS_LABEL: &str = "tokibi-options";
/// Largura e altura do painel de opções, em pixels CSS. O que sobra em volta do conteúdo é transparente.
const OPTIONS_SIZE: (f64, f64) = (392.0, 620.0);
/// Distância entre o cartão e o painel de opções, em pixels CSS.
const OPTIONS_GAP: f64 = 8.0;
/// Tempo que o painel fica pronto e escondido depois do último uso, antes de devolver a memória.
const OPTIONS_KEEP: Duration = Duration::from_secs(120);
/// Tempo máximo para o painel aparecer depois do clique.
const OPTIONS_WAIT: Duration = Duration::from_secs(8);
/// Começo do identificador de um widget da barra no painel de opções (`bar:clock`). Nenhum cartão usa `:`.
pub(crate) const BAR_UID: &str = "bar:";
/// Evento enviado ao painel com o cartão a mostrar; `null` quando ele é escondido.
const OPTIONS_STATE_EVENT: &str = "desktop-options-state";
/// Evento enviado à janela de edição quando ela recebe um estado novo.
const EDIT_STATE_EVENT: &str = "desktop-edit-state";
/// Evento enviado à janela principal com uma mudança feita na edição.
const EDIT_COMMIT_EVENT: &str = "desktop-edit-commit";
/// Evento que leva à edição um widget ajustado no painel de opções; `card` nulo diz que ele foi removido.
const EDIT_CARD_EVENT: &str = "desktop-edit-card";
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

/// Lugar do painel de opções em um monitor, em pixels CSS.
#[derive(Debug, Default, PartialEq)]
struct OptionsSpot {
    left: f64,
    top: f64,
    /// Distância do topo da janela até o topo do cartão.
    offset: f64,
    /// `true` encosta o painel embaixo da janela, para ele crescer para cima a partir de uma barra no pé da tela.
    end: bool,
}

/// Painel de opções dos cartões. A janela é criada uma vez e fica escondida entre um uso e outro, para abrir na hora.
#[derive(Default)]
struct OptionsPanel {
    /// Cresce a cada abertura. Um aviso de uma abertura antiga não mexe na nova.
    turn: u64,
    /// Monitor e identificador do cartão mostrado; `None` com o painel escondido.
    target: Option<(String, String)>,
    /// Conteúdo que a página desenha.
    state: Option<serde_json::Value>,
    /// Posição e tamanho da janela, em pixels físicos.
    place: Option<(PhysicalPosition<i32>, PhysicalSize<u32>)>,
    /// `true` depois que a página desenhou o cartão atual e a janela apareceu.
    shown: bool,
    /// Último uso, para decidir quando fechar a janela escondida.
    used: Option<Instant>,
    /// `true` enquanto a thread que fecha a janela sem uso está rodando.
    watching: bool,
}

impl OptionsPanel {
    /// Troca o cartão mostrado e devolve o número desta abertura.
    ///
    /// # Parâmetros
    /// - `target`: monitor e identificador do cartão.
    /// - `place`: posição e tamanho da janela, em pixels físicos.
    /// - `spot`: alinhamento do painel dentro da janela.
    /// - `card`: cartão em JSON.
    fn open(&mut self, target: (String, String), place: (PhysicalPosition<i32>, PhysicalSize<u32>), spot: &OptionsSpot, card: serde_json::Value) -> u64 {
        self.turn += 1;
        self.state = Some(serde_json::json!({ "turn": self.turn, "offset": spot.offset, "end": spot.end, "card": card }));
        self.target = Some(target);
        self.place = Some(place);
        self.shown = false;
        self.used = Some(Instant::now());
        self.turn
    }

    /// Troca no conteúdo guardado só os campos que vieram em `card`, já conferido pela janela principal.
    fn refresh(&mut self, card: &serde_json::Value) {
        let shown = self.state.as_mut().and_then(|state| state.get_mut("card")).and_then(serde_json::Value::as_object_mut);
        if let (Some(shown), Some(card)) = (shown, card.as_object()) {
            shown.extend(card.clone());
        }
    }

    /// Monitor e configuração do cartão mostrado, se for o cartão `uid` do tipo `id`.
    fn card(&self, uid: &str, id: &str) -> Option<(String, Option<String>)> {
        let (monitor, shown) = self.target.as_ref()?;
        let card = self.state.as_ref()?.get("card")?;
        let text = |key: &str| card.get(key).and_then(serde_json::Value::as_str);
        (shown == uid && text("id") == Some(id)).then(|| (monitor.clone(), text("config").map(str::to_owned)))
    }

    /// Esquece o cartão mostrado. Devolve `false` se `turn` é de uma abertura anterior; `None` fecha a atual.
    fn close(&mut self, turn: Option<u64>) -> bool {
        if self.target.is_none() || turn.is_some_and(|turn| turn != self.turn) {
            return false;
        }
        self.target = None;
        self.state = None;
        self.shown = false;
        self.used = Some(Instant::now());
        true
    }

    /// Diz se a janela escondida já pode ser fechada no instante `now`.
    fn expired(&self, now: Instant) -> bool {
        self.target.is_none() && self.used.is_none_or(|used| now.saturating_duration_since(used) >= OPTIONS_KEEP)
    }

    /// Diz se quem pediu a abertura `turn` já pode parar de esperar: ela apareceu, foi trocada ou fechada.
    fn settled(&self, turn: u64) -> bool {
        self.shown || self.turn != turn || self.target.is_none()
    }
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
    /// Diz se a janela principal estava à vista quando a edição abriu: só nesse caso ela volta para a frente no fim.
    restore_main: bool,
    /// Painel de opções dos cartões.
    options: OptionsPanel,
    /// Cartão que está sendo levado para outro monitor.
    carry: Option<Carry>,
}

/// Cartão arrastado para fora do próprio monitor, enquanto o botão do mouse está pressionado.
struct Carry {
    /// Rótulo da janela de widgets de onde ele saiu.
    source: String,
    uid: String,
    /// Monitor sob o ponteiro e a célula livre mostrada nele (`None` quando não cabe).
    target: Option<(String, Option<(u32, u32)>)>,
    /// Monitores cuja janela foi aberta só para este arraste.
    opened: Vec<String>,
}

/// Etapa do arraste entre monitores informada pela janela de origem.
#[derive(Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CarryPhase {
    /// O ponteiro andou.
    Move,
    /// O botão foi solto: o cartão fica no monitor sob o ponteiro.
    Drop,
    /// O arraste terminou sem trocar de monitor.
    Cancel,
}

/// Resposta à janela de origem.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CarryReply {
    /// `true` quando o ponteiro está em outro monitor (ou, ao soltar, quando o cartão mudou de monitor).
    away: bool,
}

/// O que a janela do monitor de destino precisa para desenhar o cartão que chega.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct CarryView {
    card: Card,
    style: String,
    /// Canto do cartão sob o ponteiro, em pixels CSS do monitor de destino.
    x: f64,
    y: f64,
    /// Célula onde ele vai ficar; ausente quando não há espaço.
    spot: Option<(u32, u32)>,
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

    /// Diz se o ponto da tela, em pixels físicos, está neste monitor.
    fn contains(&self, x: i32, y: i32) -> bool {
        let inside = |value: i32, start: i32, length: u32| {
            let offset = i64::from(value) - i64::from(start);
            offset >= 0 && offset < i64::from(length)
        };
        inside(x, self.position.x, self.size.width) && inside(y, self.position.y, self.size.height)
    }

    /// Colunas e linhas que cabem no monitor; a conta é a mesma de `gridFor`, em `area-model.ts`.
    fn grid(&self) -> (u32, u32) {
        let (width, height) = self.logical_size();
        let fit = |usable: f64| ((usable + GRID_GAP) / (GRID_CELL + GRID_GAP)).floor().max(1.0) as u32;
        (fit(f64::from(width) - GRID_MARGIN * 2.0), fit(f64::from(height) - GRID_MARGIN - GRID_BOTTOM))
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
#[derive(Clone, Copy, Deserialize, Serialize)]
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

/// Diz se a janela de widgets `label` tem algum cartão dos tipos `ids`.
/// `app` fornece o estado; cada janela só responde pelo próprio monitor.
pub(crate) fn window_has_widget(app: &AppHandle, label: &str, ids: &[&str]) -> bool {
    let Some(state) = app.try_state::<DesktopAreaState>() else { return false };
    let Ok(config) = state.0.lock() else { return false };
    config.windows.iter().any(|(monitor, window)| {
        window.as_str() == label
            && config.layouts.get(monitor).is_some_and(|layout| layout.widgets.iter().any(|card| ids.contains(&card.id.as_str())))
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

/// Configurações dos cartões dos tipos `ids` na janela de widgets `label`.
/// `app` fornece o estado; cada janela só alcança os cartões do próprio monitor.
pub(crate) fn window_configs(app: &AppHandle, label: &str, ids: &[&str]) -> Vec<String> {
    let Some(state) = app.try_state::<DesktopAreaState>() else { return Vec::new() };
    let Ok(config) = state.0.lock() else { return Vec::new() };
    let layout = config.windows.iter().find(|(_, window)| window.as_str() == label).and_then(|(monitor, _)| config.layouts.get(monitor));
    let found = layout.map_or(Vec::new(), |layout| {
        layout.widgets.iter().filter(|card| ids.contains(&card.id.as_str())).filter_map(|card| card.config.clone()).collect()
    });
    found
}

/// Monitor e configuração do cartão aberto no painel de opções, se for o cartão `uid` do tipo `id`.
/// `app` fornece o estado; o painel só alcança o cartão que o Core mostrou nele.
pub(crate) fn options_card(app: &AppHandle, uid: &str, id: &str) -> Option<(String, Option<String>)> {
    let state = app.try_state::<DesktopAreaState>()?;
    let config = state.0.lock().ok()?;
    config.options.card(uid, id)
}

/// Devolve o monitor do cartão `uid` (widget `id`) da janela de widgets `label`, se ele existir.
/// `app` fornece o estado e `label` é o rótulo da janela que fez o pedido.
pub(crate) fn card_monitor(app: &AppHandle, label: &str, uid: &str, id: &str) -> Option<String> {
    let state = app.try_state::<DesktopAreaState>()?;
    let config = state.0.lock().ok()?;
    let monitor = config.windows.iter().find(|(_, window)| window.as_str() == label).map(|(monitor, _)| monitor)?;
    let exists = config.layouts.get(monitor)?.widgets.iter().any(|card| card.uid == uid && card.id == id);
    exists.then(|| monitor.clone())
}

/// Procura o cartão sob um ponto da janela.
///
/// # Parâmetros
/// - `layout`: layout do monitor.
/// - `x` e `y`: ponto em pixels CSS, a partir do canto da janela.
fn card_at(layout: &Layout, x: f64, y: f64) -> Option<&Card> {
    // Um cartão de `count` células ocupa também os espaços entre elas.
    let inside = |value: f64, start: u32, count: u32| {
        let origin = GRID_MARGIN + f64::from(start) * (GRID_CELL + GRID_GAP);
        value >= origin && value < origin + f64::from(count) * (GRID_CELL + GRID_GAP) - GRID_GAP
    };
    layout.widgets.iter().find(|card| inside(x, card.col, card.w) && inside(y, card.row, card.h))
}

/// Entrega ao cartão sob o ponteiro os arquivos ou pastas soltos na janela de widgets.
///
/// # Parâmetros
/// - `window`: janela de widgets que recebeu os itens.
/// - `paths`: caminhos entregues pelo Windows.
/// - `position`: ponto em pixels físicos, a partir do canto da janela.
fn files_dropped(window: &tauri::Window, paths: Vec<std::path::PathBuf>, position: PhysicalPosition<f64>) {
    let app = window.app_handle().clone();
    let label = window.label().to_owned();
    let scale = window.scale_factor().unwrap_or(1.0).max(0.5);
    let found = {
        let state = app.state::<DesktopAreaState>();
        let Ok(config) = state.0.lock() else { return };
        let hit = config
            .windows
            .iter()
            .find(|(_, name)| **name == label)
            .and_then(|(monitor, _)| config.layouts.get(monitor))
            .and_then(|layout| card_at(layout, position.x / scale, position.y / scale))
            .map(|card| (card.uid.clone(), card.id.clone()));
        hit
    };
    let Some((uid, id)) = found else { return };
    // Conferir se cada item é pasta consulta o disco; isso não pode segurar a interface.
    std::thread::spawn(move || crate::widget_paths::dropped(&app, &label, &uid, &id, &paths));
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
        // Uma viagem só vale enquanto a janela de onde o cartão saiu existir.
        if config.carry.as_ref().is_some_and(|carry| !config.windows.values().any(|label| *label == carry.source)) {
            config.carry = None;
        }
        // Janelas de monitores sem widgets, desligados ou desconectados saem.
        for (monitor, label) in config.windows.clone() {
            let visiting = config.carry.as_ref().is_some_and(|carry| carry.opened.contains(&monitor));
            let keep = config.visible
                && displays.iter().any(|display| display.id == monitor)
                && (visiting || config.layouts.get(&monitor).is_some_and(|layout| !layout.widgets.is_empty()));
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
    // O tratamento nativo de arraste fica ligado: é por ele que os arquivos soltos chegam ao Core.
    // `surface.html` não traz a marcação da janela principal, que esta janela não usa.
    let surface = WebviewWindowBuilder::new(app, label, WebviewUrl::App("surface.html".into()))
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
        let layout = match config.layouts.get(&monitor).cloned() {
            Some(layout) => layout,
            // Janela aberta só para receber um cartão que vem de outro monitor.
            None if config.carry.as_ref().is_some_and(|carry| carry.opened.contains(&monitor)) => {
                Layout { style: "vidro".to_owned(), widgets: Vec::new() }
            }
            None => return Err("Layout do monitor indisponível.".into()),
        };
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

/// Move um cartão dentro do layout, se o lugar estiver livre.
///
/// # Parâmetros
/// - `layout`: layout guardado do monitor.
/// - `uid`: cartão arrastado.
/// - `col` e `row`: célula de destino.
///
/// # Retorno
/// O layout novo, ou `None` se o cartão não existe, a célula está fora do limite ou o lugar está ocupado.
fn moved_layout(layout: &Layout, uid: &str, col: u32, row: u32) -> Option<Layout> {
    if col > 63 || row > 63 {
        return None;
    }
    let mut next = layout.clone();
    let index = next.widgets.iter().position(|card| card.uid == uid)?;
    next.widgets[index].col = col;
    next.widgets[index].row = row;
    let free = next
        .widgets
        .iter()
        .enumerate()
        .all(|(other, card)| other == index || !overlaps(card, &next.widgets[index]));
    free.then_some(next)
}

/// Guarda a posição de um cartão arrastado na área de trabalho e avisa a janela principal, que salva as preferências.
///
/// # Parâmetros
/// - `window`: janela de widgets; o monitor é o dela, nunca informado pela página.
/// - `uid`: cartão arrastado.
/// - `col` e `row`: célula de destino, já encaixada na grade pela página.
#[tauri::command]
pub fn desktop_area_move(window: WebviewWindow, uid: String, col: u32, row: u32) -> Result<(), String> {
    require_area(&window)?;
    if !valid_uid(&uid) {
        return Err("Cartão inválido.".into());
    }
    let app = window.app_handle();
    let monitor = {
        let state = app.state::<DesktopAreaState>();
        let mut config = state.0.lock().map_err(|error| error.to_string())?;
        let monitor = config
            .windows
            .iter()
            .find(|(_, label)| label.as_str() == window.label())
            .map(|(monitor, _)| monitor.clone())
            .ok_or("Monitor da janela indisponível.")?;
        let next = config
            .layouts
            .get(&monitor)
            .and_then(|layout| moved_layout(layout, &uid, col, row))
            .ok_or("Lugar indisponível.")?;
        config.layouts.insert(monitor.clone(), next);
        monitor
    };
    app.emit_to("main", MOVED_EVENT, serde_json::json!({ "monitor": monitor, "uid": uid, "col": col, "row": row }))
        .map_err(|error| error.to_string())
}

/// Procura a célula livre mais perto de onde o cartão está sendo segurado; a regra é a mesma de `nearestFreeSpot`.
///
/// # Parâmetros
/// - `layout`: layout do monitor de destino, se ele já tiver um.
/// - `grid`: colunas e linhas do monitor de destino.
/// - `card`: cartão que chega.
/// - `col` e `row`: posição sob o cartão, em células; pode ser fracionária e sair da grade.
///
/// # Retorno
/// A célula de destino, ou `None` se o monitor está cheio.
fn nearest_spot(layout: Option<&Layout>, grid: (u32, u32), card: &Card, col: f64, row: f64) -> Option<(u32, u32)> {
    let widgets = layout.map(|layout| layout.widgets.as_slice()).unwrap_or_default();
    if widgets.len() >= MAX_CARDS || widgets.iter().any(|other| other.uid == card.uid) {
        return None;
    }
    let mut best: Option<((u32, u32), f64)> = None;
    let mut probe = card.clone();
    // Compara todas as células em que o cartão cabe e fica com a mais próxima; em empate, vale a primeira.
    for r in 0..(grid.1 + 1).saturating_sub(card.h).min(64) {
        for c in 0..(grid.0 + 1).saturating_sub(card.w).min(64) {
            let away = (f64::from(c) - col).powi(2) + (f64::from(r) - row).powi(2);
            if best.is_some_and(|(_, distance)| away >= distance) {
                continue;
            }
            probe.col = c;
            probe.row = r;
            if !widgets.iter().any(|other| overlaps(other, &probe)) {
                best = Some(((c, r), away));
            }
        }
    }
    best.map(|(spot, _)| spot)
}

/// Passa um cartão de um monitor para outro, com o tamanho e a configuração que ele já tinha.
///
/// # Parâmetros
/// - `from`: layout de onde o cartão sai.
/// - `to`: layout do destino; sem ele, o monitor novo começa com a aparência do monitor de origem.
/// - `uid`: cartão levado.
/// - `col` e `row`: célula de destino.
///
/// # Retorno
/// Os dois layouts novos (origem e destino), ou `None` se o cartão não existe ou o lugar está ocupado.
fn transferred(from: &Layout, to: Option<&Layout>, uid: &str, col: u32, row: u32) -> Option<(Layout, Layout)> {
    let mut rest = from.clone();
    let index = rest.widgets.iter().position(|card| card.uid == uid)?;
    let mut card = rest.widgets.remove(index);
    card.col = col;
    card.row = row;
    let mut next = to.cloned().unwrap_or_else(|| Layout { style: from.style.clone(), widgets: Vec::new() });
    let fits = col <= 63
        && row <= 63
        && next.widgets.len() < MAX_CARDS
        && !next.widgets.iter().any(|other| other.uid == card.uid || overlaps(other, &card));
    if !fits {
        return None;
    }
    next.widgets.push(card);
    Some((rest, next))
}

/// Encerra a viagem de um cartão: apaga o desenho dele no destino e fecha as janelas abertas só para o arraste.
/// `app` fornece o estado e as janelas.
fn end_carry(app: &AppHandle) {
    let mut to_close: Vec<String> = Vec::new();
    let mut to_clear: Option<String> = None;
    {
        let state = app.state::<DesktopAreaState>();
        let Ok(mut guard) = state.0.lock() else { return };
        let config = &mut *guard;
        let Some(carry) = config.carry.take() else { return };
        // Uma janela aberta para o arraste só continua se o monitor ficou com algum cartão.
        for monitor in carry.opened {
            if config.layouts.get(&monitor).is_none_or(|layout| layout.widgets.is_empty()) {
                to_close.extend(config.windows.remove(&monitor));
            }
        }
        if let Some((monitor, _)) = carry.target {
            to_clear = config.windows.get(&monitor).cloned();
        }
    }
    for label in to_close {
        if let Some(window) = app.get_webview_window(&label) {
            let _ = window.close();
        }
    }
    if let Some(label) = to_clear {
        let _ = app.emit_to(label, CARRY_EVENT, None::<CarryView>);
    }
}

/// Descobre o monitor sob o ponteiro e o lugar do cartão nele, e mostra os dois à pessoa.
///
/// # Parâmetros
/// - `app`: monitores, estado e janelas.
/// - `source`: rótulo da janela de origem.
/// - `uid`: cartão levado.
/// - `grab`: ponto do cartão que a pessoa segurou, em pixels CSS a partir do canto dele.
///
/// # Retorno
/// `true` quando o ponteiro está em outro monitor.
fn follow_carry(app: &AppHandle, source: &str, uid: &str, grab: (f64, f64)) -> Result<bool, String> {
    // Um arraste anterior que não chegou a avisar o fim sai antes de o novo começar.
    let stale = app.state::<DesktopAreaState>().0.lock().is_ok_and(|config| {
        config.carry.as_ref().is_some_and(|carry| carry.source != source || carry.uid != uid)
    });
    if stale {
        end_carry(app);
    }
    let displays = displays(app)?;
    let mut pointer = POINT { x: 0, y: 0 };
    // A posição vem do Windows, não da página: só ela vale entre monitores com escalas diferentes.
    if unsafe { GetCursorPos(&mut pointer) } == 0 {
        return Err("Ponteiro indisponível.".into());
    }
    let mut cleared: Option<String> = None;
    let mut opening: Option<(String, Display)> = None;
    let shown: Option<(String, CarryView)> = {
        let state = app.state::<DesktopAreaState>();
        let mut guard = state.0.lock().map_err(|error| error.to_string())?;
        let config = &mut *guard;
        let home = config
            .windows
            .iter()
            .find(|(_, label)| label.as_str() == source)
            .map(|(monitor, _)| monitor.clone())
            .ok_or("Monitor da janela indisponível.")?;
        let (card, style) = config
            .layouts
            .get(&home)
            .and_then(|layout| layout.widgets.iter().find(|card| card.uid == uid).map(|card| (card.clone(), layout.style.clone())))
            .ok_or("Cartão indisponível.")?;
        if config.edit.is_some() || !config.visible {
            return Err("A área de trabalho está em edição.".into());
        }
        // Um monitor sem layout só entra se ainda houver vaga na lista de monitores guardados.
        let display = displays
            .into_iter()
            .find(|display| display.contains(pointer.x, pointer.y))
            .filter(|display| display.id != home)
            .filter(|display| config.layouts.contains_key(&display.id) || config.layouts.len() < MAX_MONITORS);
        let mut carry = config
            .carry
            .take()
            .unwrap_or_else(|| Carry { source: source.to_owned(), uid: uid.to_owned(), target: None, opened: Vec::new() });
        let before = carry.target.take().map(|(monitor, _)| monitor);
        let shown = display.map(|display| {
            let layout = config.layouts.get(&display.id);
            let max = |cells: u32| f64::from(cells) * (GRID_CELL + GRID_GAP) - GRID_GAP;
            let x = f64::from(pointer.x - display.position.x) / display.scale - grab.0.clamp(0.0, max(card.w));
            let y = f64::from(pointer.y - display.position.y) / display.scale - grab.1.clamp(0.0, max(card.h));
            let step = GRID_CELL + GRID_GAP;
            let spot = nearest_spot(layout, display.grid(), &card, (x - GRID_MARGIN) / step, (y - GRID_MARGIN) / step);
            let style = layout.map_or(style, |layout| layout.style.clone());
            let label = match config.windows.get(&display.id).cloned() {
                Some(label) => label,
                // O destino ainda não tem widgets: a janela dele abre agora e fecha se o cartão não ficar lá.
                None => {
                    config.next_label += 1;
                    let label = format!("{LABEL_PREFIX}{}", config.next_label);
                    config.windows.insert(display.id.clone(), label.clone());
                    carry.opened.push(display.id.clone());
                    opening = Some((label.clone(), display.clone()));
                    label
                }
            };
            carry.target = Some((display.id, spot));
            (label, CarryView { card, style, x, y, spot })
        });
        // O ponteiro saiu do monitor anterior: o desenho some de lá.
        if let Some(monitor) = before.filter(|monitor| carry.target.as_ref().is_none_or(|(now, _)| now != monitor)) {
            cleared = config.windows.get(&monitor).cloned();
        }
        config.carry = Some(carry);
        shown
    };
    if let Some(label) = cleared {
        let _ = app.emit_to(label, CARRY_EVENT, None::<CarryView>);
    }
    if let Some((label, display)) = opening {
        if let Err(error) = create_surface(app, &label, &display) {
            end_carry(app);
            return Err(error);
        }
    }
    let away = shown.is_some();
    if let Some((label, view)) = shown {
        let _ = app.emit_to(label, CARRY_EVENT, view);
    }
    Ok(away)
}

/// Solta o cartão no monitor sob o ponteiro, no lugar que a pessoa viu marcado.
///
/// # Parâmetros
/// - `app`: estado e janelas.
/// - `source`: rótulo da janela de origem.
/// - `uid`: cartão levado.
///
/// # Retorno
/// `true` se o cartão mudou de monitor, `false` se o ponteiro voltou ao monitor de origem.
fn drop_carry(app: &AppHandle, source: &str, uid: &str) -> Result<bool, String> {
    let moved = {
        let state = app.state::<DesktopAreaState>();
        let mut guard = state.0.lock().map_err(|error| error.to_string())?;
        let config = &mut *guard;
        let Some((target, spot)) = config
            .carry
            .as_ref()
            .filter(|carry| carry.source == source && carry.uid == uid)
            .and_then(|carry| carry.target.clone())
        else {
            return Ok(false);
        };
        let (col, row) = spot.ok_or("Sem espaço no outro monitor.")?;
        let home = config
            .windows
            .iter()
            .find(|(_, label)| label.as_str() == source)
            .map(|(monitor, _)| monitor.clone())
            .ok_or("Monitor da janela indisponível.")?;
        let (rest, next) = config
            .layouts
            .get(&home)
            .and_then(|from| transferred(from, config.layouts.get(&target), uid, col, row))
            .ok_or("Sem espaço no outro monitor.")?;
        config.layouts.insert(home.clone(), rest);
        config.layouts.insert(target.clone(), next);
        serde_json::json!({ "monitor": target, "from": home, "uid": uid, "col": col, "row": row })
    };
    app.emit_to("main", MOVED_EVENT, moved).map_err(|error| error.to_string())?;
    Ok(true)
}

/// Leva um cartão para outro monitor enquanto a pessoa o arrasta na área de trabalho.
///
/// # Parâmetros
/// - `window`: janela de widgets de onde o cartão saiu; o monitor de origem é o dela, nunca informado pela página.
/// - `uid`: cartão arrastado.
/// - `grab_x` e `grab_y`: ponto do cartão que a pessoa segurou, em pixels CSS a partir do canto dele.
/// - `phase`: ponteiro em movimento, cartão solto ou arraste encerrado.
#[tauri::command]
pub async fn desktop_area_carry(window: WebviewWindow, uid: String, grab_x: f64, grab_y: f64, phase: CarryPhase) -> Result<CarryReply, String> {
    require_area(&window)?;
    if !valid_uid(&uid) || !grab_x.is_finite() || !grab_y.is_finite() {
        return Err("Cartão inválido.".into());
    }
    let app = window.app_handle().clone();
    let source = window.label();
    match phase {
        CarryPhase::Move => Ok(CarryReply { away: follow_carry(&app, source, &uid, (grab_x, grab_y))? }),
        CarryPhase::Drop => {
            // Um arraste rápido pode ser solto antes do primeiro aviso de movimento.
            let started = app.state::<DesktopAreaState>().0.lock().is_ok_and(|config| {
                config.carry.as_ref().is_some_and(|carry| carry.source == source && carry.uid == uid)
            });
            let reached = if started { Ok(true) } else { follow_carry(&app, source, &uid, (grab_x, grab_y)) };
            let outcome = reached.and_then(|_| drop_carry(&app, source, &uid));
            if matches!(outcome, Ok(true)) {
                // As janelas recebem os layouts novos antes de o desenho do arraste sair do destino, para o cartão não piscar.
                let _ = reconcile(&app);
            }
            end_carry(&app);
            outcome.map(|away| CarryReply { away })
        }
        CarryPhase::Cancel => {
            end_carry(&app);
            Ok(CarryReply { away: false })
        }
    }
}

/// Tira a moldura nativa da janela. Com o recorte aplicado, o Windows pinta a barra de título clássica por cima
/// do conteúdo, e ela aparece como uma faixa no topo dos cartões da primeira linha.
/// `hwnd` precisa ser uma janela de widgets válida.
unsafe fn remove_native_frame(hwnd: HWND) {
    let style = GetWindowLongPtrW(hwnd, GWL_STYLE) as u32;
    let frameless = (style & !WS_OVERLAPPEDWINDOW) | WS_POPUP;
    let ex_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE) as u32;
    let tool = (ex_style & !(WS_EX_APPWINDOW | WS_EX_WINDOWEDGE | WS_EX_CLIENTEDGE)) | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE;
    if style == frameless && ex_style == tool {
        return;
    }
    SetWindowLongPtrW(hwnd, GWL_STYLE, frameless as isize);
    SetWindowLongPtrW(hwnd, GWL_EXSTYLE, tool as isize);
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

/// Filtro de mensagens que impede a janela de widgets de subir na ordem das janelas.
///
/// Um clique em um cartão dá foco ao WebView, e o Windows traria a janela inteira para a frente dos aplicativos.
/// Só `stack_above_desktop` pode mudar a camada.
///
/// # Parâmetros
/// Os de `SUBCLASSPROC`: janela, mensagem, argumentos, identificador do filtro e dado de referência (sem uso).
unsafe extern "system" fn hold_level(hwnd: HWND, message: u32, wparam: usize, lparam: isize, id: usize, _data: usize) -> isize {
    if message == WM_WINDOWPOSCHANGING && lparam != 0 && !RESTACKING.with(Cell::get) {
        // SAFETY: nesta mensagem, `lparam` aponta para um `WINDOWPOS` válido e gravável durante a chamada.
        (*(lparam as *mut WINDOWPOS)).flags |= SWP_NOZORDER;
    }
    if message == WM_NCDESTROY {
        RemoveWindowSubclass(hwnd, Some(hold_level), id);
    }
    DefSubclassProc(hwnd, message, wparam, lparam)
}

/// Tira a janela do Alt+Tab, mostra-a sem ativar (na primeira vez) e a coloca acima da área de trabalho.
///
/// # Parâmetros
/// - `hwnd`: janela de widgets, válida durante a chamada.
/// - `first_time`: `true` quando a janela ainda está oculta.
unsafe fn present(hwnd: HWND, first_time: bool) {
    remove_native_frame(hwnd);
    // Repetir a instalação com o mesmo identificador não cria outro filtro.
    SetWindowSubclass(hwnd, Some(hold_level), LEVEL_SUBCLASS_ID, 0);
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
    let is_topmost = |window: HWND| (GetWindowLongPtrW(window, GWL_EXSTYLE) as u32 & WS_EX_TOPMOST) != 0;
    let above = GetWindow(host, GW_HWNDPREV);
    if above == hwnd && !is_topmost(hwnd) {
        return;
    }
    let flags = SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE;
    RESTACKING.with(|allowed| allowed.set(true));
    if above.is_null() || above == hwnd || is_topmost(above) {
        // Os ícones são a janela comum mais alta (Win+D): sai do nível sempre-no-topo e fica logo acima deles.
        SetWindowPos(hwnd, HWND_NOTOPMOST as HWND, 0, 0, 0, 0, flags);
        SetWindowPos(hwnd, null_mut(), 0, 0, 0, 0, flags);
    } else {
        SetWindowPos(hwnd, above, 0, 0, 0, 0, flags);
    }
    RESTACKING.with(|allowed| allowed.set(false));
}

/// Diz se `window` é um aplicativo que não pode ficar atrás dos widgets: visível e que não seja outra
/// superfície do próprio Tokibi (as de widgets e da barra não recebem ativação).
unsafe fn is_foreign_window(window: HWND) -> bool {
    if IsWindowVisible(window) == 0 {
        return false;
    }
    let mut process = 0;
    GetWindowThreadProcessId(window, &mut process);
    let passive = (GetWindowLongPtrW(window, GWL_EXSTYLE) as u32 & WS_EX_NOACTIVATE) != 0;
    !(process == std::process::id() && passive)
}

/// Confere a moldura e reposiciona `hwnd` se os ícones passaram à frente dela ou se ela subiu acima de um aplicativo.
/// `hwnd` precisa ser uma janela de widgets.
unsafe fn restack_if_needed(hwnd: HWND) {
    if IsWindow(hwnd) == 0 {
        return;
    }
    remove_native_frame(hwnd);
    let host = desktop_icon_host();
    if host.is_null() {
        return;
    }
    let mut current = GetWindow(hwnd, GW_HWNDNEXT);
    // Desce pela ordem Z até os ícones: entre eles e a janela não pode haver nenhum aplicativo.
    for _ in 0..1024 {
        if current.is_null() || (current != host && is_foreign_window(current)) {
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

/// Cria, escondida, a janela que cobre o monitor inteiro para editar os widgets. A página já começa a carregar.
///
/// # Parâmetros
/// - `app`: registra a janela.
/// - `display`: monitor que a janela cobre, em pixels físicos.
fn create_edit_surface(app: &AppHandle, display: &Display) -> Result<WebviewWindow, String> {
    let scale = display.scale;
    let surface = WebviewWindowBuilder::new(app, EDIT_LABEL, WebviewUrl::App("index.html".into()))
        .title("Editar widgets do Tokibi")
        .position(f64::from(display.position.x) / scale, f64::from(display.position.y) / scale)
        .inner_size(f64::from(display.size.width) / scale, f64::from(display.size.height) / scale)
        .visible(false)
        .focused(false)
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
    Ok(surface)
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
        let on_screen = main.is_visible().unwrap_or(false) && !main.is_minimized().unwrap_or(false);
        {
            let shared = app.state::<DesktopAreaState>();
            shared.0.lock().map_err(|error| error.to_string())?.restore_main = on_screen;
        }
        if on_screen {
            let _ = main.minimize();
        }
    }
    let _ = crate::deck_actions::send_key_chord(&[VK_LWIN, VIRTUAL_KEY(u16::from(b'M'))]);
    // A página da edição carrega escondida enquanto o Windows minimiza os programas.
    let started = Instant::now();
    let surface = create_edit_surface(&app, &display)?;
    let rest = Duration::from_millis(400).saturating_sub(started.elapsed());
    let _ = tauri::async_runtime::spawn_blocking(move || std::thread::sleep(rest)).await;
    if let Err(error) = surface.show() {
        let _ = surface.close();
        return Err(error.to_string());
    }
    // Sobe acima dos aplicativos abertos e volta ao nível comum, para não cobrir a barra do Windows nem a do Tokibi.
    let _ = surface.set_always_on_top(true);
    let _ = surface.set_always_on_top(false);
    let _ = surface.set_focus();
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
/// - `change`: mudança em JSON (widgets da área ou da barra).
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
    let mut restore = true;
    if let Some(shared) = app.try_state::<DesktopAreaState>() {
        if let Ok(mut config) = shared.0.lock() {
            config.edit = None;
            restore = config.restore_main;
        }
    }
    announce_editing(app, false);
    let _ = app.emit_to("main", EDIT_CLOSED_EVENT, ());
    // Quem abriu a edição pela área de trabalho, com o Tokibi minimizado ou na bandeja, continua na área de trabalho.
    if !restore {
        settle_main(app);
        return;
    }
    // A janela principal volta pelo Core, sem depender de a página dela estar acordada.
    if let Some(main) = app.get_webview_window("main") {
        crate::main_rest::wake(&main);
        let _ = main.unminimize();
        let _ = main.show();
        let _ = main.set_focus();
    }
}

/// Diz se `label` é o do painel de opções de um widget.
pub(crate) fn is_options_label(label: &str) -> bool {
    label == OPTIONS_LABEL
}

/// Recusa comandos que não venham do painel de opções.
/// `window` identifica o remetente nativo.
fn require_options(window: &WebviewWindow) -> Result<(), String> {
    if is_options_label(window.label()) { Ok(()) } else { Err("Operação indisponível nesta janela.".into()) }
}

/// Diz se um retângulo enviado por uma janela tem medidas possíveis em um monitor de `size` pixels CSS.
fn rect_is_valid(rect: &Rect, size: (u32, u32)) -> bool {
    [rect.left, rect.top, rect.right, rect.bottom].into_iter().all(f64::is_finite)
        && rect.left < rect.right
        && rect.top < rect.bottom
        && rect.left >= 0.0
        && rect.top >= 0.0
        && rect.right <= f64::from(size.0) + 1.0
        && rect.bottom <= f64::from(size.1) + 1.0
}

/// Escolhe onde o painel de opções aparece: à direita do cartão ou, sem espaço, à esquerda.
///
/// # Parâmetros
/// - `card`: retângulo do cartão, em pixels CSS do monitor.
/// - `size`: largura e altura do monitor, em pixels CSS.
///
/// # Retorno
/// O lugar da janela, com o painel alinhado ao topo do cartão.
fn options_place(card: &Rect, size: (u32, u32)) -> OptionsSpot {
    let (width, height) = (f64::from(size.0), f64::from(size.1));
    let right = card.right + OPTIONS_GAP;
    let left = if right + OPTIONS_SIZE.0 <= width { right } else { card.left - OPTIONS_GAP - OPTIONS_SIZE.0 };
    let left = left.clamp(0.0, (width - OPTIONS_SIZE.0).max(0.0));
    let top = card.top.clamp(0.0, (height - OPTIONS_SIZE.1).max(0.0));
    OptionsSpot { left, top, offset: card.top - top, end: false }
}

/// Escolhe onde o painel de opções aparece para um widget da barra de tarefas: do lado de dentro da tela.
///
/// # Parâmetros
/// - `item`: retângulo do widget, em pixels CSS do monitor.
/// - `size`: largura e altura do monitor, em pixels CSS.
/// - `edge`: borda da barra (`top`, `bottom`, `left` ou `right`).
fn bar_options_place(item: &Rect, size: (u32, u32), edge: &str) -> OptionsSpot {
    let (width, height) = (f64::from(size.0), f64::from(size.1));
    let (max_left, max_top) = ((width - OPTIONS_SIZE.0).max(0.0), (height - OPTIONS_SIZE.1).max(0.0));
    if matches!(edge, "left" | "right") {
        let left = if edge == "left" { item.right + OPTIONS_GAP } else { item.left - OPTIONS_GAP - OPTIONS_SIZE.0 };
        let top = item.top.clamp(0.0, max_top);
        return OptionsSpot { left: left.clamp(0.0, max_left), top, offset: item.top - top, end: false };
    }
    let left = ((item.left + item.right - OPTIONS_SIZE.0) / 2.0).clamp(0.0, max_left);
    let end = edge != "top";
    let top = if end { item.top - OPTIONS_GAP - OPTIONS_SIZE.1 } else { item.bottom + OPTIONS_GAP };
    OptionsSpot { left, top: top.clamp(0.0, max_top), offset: 0.0, end }
}

/// Cria a janela do painel de opções, escondida. A página carrega e espera um cartão.
/// `app` registra a janela.
fn create_options_window(app: &AppHandle) -> Result<(), String> {
    WebviewWindowBuilder::new(app, OPTIONS_LABEL, WebviewUrl::App("surface.html".into()))
        .title("Opções do widget")
        .inner_size(OPTIONS_SIZE.0, OPTIONS_SIZE.1)
        .visible(false)
        .focused(false)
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
        .map(|_| ())
        .map_err(|error| error.to_string())
}

/// Garante que a janela do painel existe e que ela será fechada quando ficar sem uso.
/// `app` fornece as janelas e o estado.
fn ensure_options_window(app: &AppHandle) -> Result<(), String> {
    if app.get_webview_window(OPTIONS_LABEL).is_none() {
        if let Err(error) = create_options_window(app) {
            // Dois pedidos simultâneos podem criar a mesma janela; só é falha se ela continua ausente.
            if app.get_webview_window(OPTIONS_LABEL).is_none() {
                return Err(error);
            }
        }
    }
    let shared = app.state::<DesktopAreaState>();
    let mut config = shared.0.lock().map_err(|error| error.to_string())?;
    if config.options.watching {
        return Ok(());
    }
    config.options.watching = true;
    let app = app.clone();
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(10));
        {
            let shared = app.state::<DesktopAreaState>();
            let Ok(mut config) = shared.0.lock() else { return };
            if !config.options.expired(Instant::now()) {
                continue;
            }
            config.options.watching = false;
        }
        if let Some(panel) = app.get_webview_window(OPTIONS_LABEL) {
            let _ = panel.close();
        }
        settle_main(&app);
        return;
    });
    Ok(())
}

/// Devolve a janela principal ao repouso, se ela continua minimizada ou na bandeja.
/// `app` fornece a janela.
fn settle_main(app: &AppHandle) {
    if let Some(main) = app.get_webview_window("main") {
        if main.is_minimized().unwrap_or(false) || !main.is_visible().unwrap_or(true) {
            crate::main_rest::rest(&main);
        }
    }
}

/// Widget escolhido na edição, como ela o mostra. A janela principal ainda pode estar guardando a última mudança dele.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EditPick {
    /// Cartão da área; ausente em um widget da barra.
    uid: Option<String>,
    id: String,
    /// Largura em células ou, na barra, de 1 a 4.
    w: u32,
    h: u32,
    config: Option<String>,
}

impl EditPick {
    /// Confere o widget com as regras das listas guardadas e devolve o identificador e a configuração aceitos.
    fn checked(self) -> Option<(String, String, Option<String>)> {
        if let Some(uid) = self.uid {
            let card = Card { uid, id: self.id, col: 0, row: 0, w: self.w, h: self.h, config: self.config };
            let card = normalize_layout(Layout { style: String::new(), widgets: vec![card] }).widgets.pop()?;
            return Some((card.uid, card.id, card.config));
        }
        let config = crate::taskbar::checked_bar_widget(&self.id, u8::try_from(self.w).ok()?, self.config)?;
        Some((format!("{BAR_UID}{}", self.id), self.id, config))
    }
}

/// Abre o painel de opções de um widget escolhido na edição e termina quando ele aparece.
///
/// # Parâmetros
/// - `window`: janela de edição; o monitor é o que a janela principal mandou editar.
/// - `card`: widget escolhido.
/// - `anchor`: retângulo dele, em pixels CSS da janela, que cobre o monitor inteiro.
#[tauri::command]
pub async fn desktop_edit_options(window: WebviewWindow, card: EditPick, anchor: Rect) -> Result<(), String> {
    require_edit(&window)?;
    let app = window.app_handle().clone();
    let (edited, bar) = {
        let shared = app.state::<DesktopAreaState>();
        let config = shared.0.lock().map_err(|error| error.to_string())?;
        let state = config.edit.as_ref().ok_or("Edição indisponível.")?;
        let text = |value: Option<&serde_json::Value>| value.and_then(serde_json::Value::as_str).unwrap_or_default().to_owned();
        (text(state.pointer("/monitor/id")), text(state.get("barMonitor")))
    };
    let display = displays(&app)?.into_iter().find(|display| display.id == edited).ok_or("Monitor indisponível.")?;
    let size = display.logical_size();
    if !rect_is_valid(&anchor, size) {
        return Err("Widget fora do monitor.".into());
    }
    let (w, h) = (card.w, card.h);
    let (uid, id, config) = card.checked().ok_or("Widget inválido.")?;
    let on_bar = uid.starts_with(BAR_UID);
    let (monitor, spot) = if on_bar { (bar, bar_options_place(&anchor, size, "bottom")) } else { (edited, options_place(&anchor, size)) };
    if let Some(main) = app.get_webview_window("main") {
        crate::main_rest::wake(&main);
    }
    let shortcuts = matches!(id.as_str(), "shortcut" | "apps").then(|| crate::top_notch::widget_shortcut_choices(&app));
    let content = serde_json::json!({
        "monitor": monitor, "uid": uid, "id": id, "w": w, "h": h, "config": config, "shortcuts": shortcuts, "editing": true,
    });
    show_options(&app, (monitor, uid), &display, spot, content).await
}

/// Deixa o painel de opções carregado e escondido, para o clique abri-lo na hora.
/// `window` precisa ser uma janela de widgets, uma barra ou a edição; ela chama isto quando a pessoa chega perto do botão.
#[tauri::command]
pub async fn desktop_options_prepare(window: WebviewWindow) -> Result<(), String> {
    if !crate::taskbar::is_surface_label(window.label()) && !is_edit_label(window.label()) {
        require_area(&window)?;
    }
    let app = window.app_handle().clone();
    {
        let shared = app.state::<DesktopAreaState>();
        shared.0.lock().map_err(|error| error.to_string())?.options.used = Some(Instant::now());
    }
    ensure_options_window(&app)
}

/// Abre o painel de opções ao lado de um cartão e termina quando ele aparece.
///
/// O cartão vem do layout que o Core já guarda, então o painel abre mesmo com a janela principal em repouso.
///
/// # Parâmetros
/// - `window`: janela de widgets; o monitor é o dela, nunca informado pela página.
/// - `uid`: cartão sob o mouse.
/// - `anchor`: retângulo do cartão, em pixels CSS.
/// - `edit`: `true` abre a edição da área inteira no lugar do painel.
#[tauri::command]
pub async fn desktop_options_request(window: WebviewWindow, uid: String, anchor: Rect, edit: bool) -> Result<(), String> {
    require_area(&window)?;
    if !valid_uid(&uid) {
        return Err("Cartão inválido.".into());
    }
    let app = window.app_handle().clone();
    let (monitor, card) = {
        let shared = app.state::<DesktopAreaState>();
        let config = shared.0.lock().map_err(|error| error.to_string())?;
        let monitor = config
            .windows
            .iter()
            .find(|(_, label)| label.as_str() == window.label())
            .map(|(monitor, _)| monitor.clone())
            .ok_or("Cartão indisponível.")?;
        let card = config
            .layouts
            .get(&monitor)
            .and_then(|layout| layout.widgets.iter().find(|card| card.uid == uid))
            .cloned()
            .ok_or("Cartão indisponível.")?;
        (monitor, card)
    };
    // A janela principal guarda as mudanças: acordada, ela responde sem atraso.
    if let Some(main) = app.get_webview_window("main") {
        crate::main_rest::wake(&main);
    }
    if edit {
        return app
            .emit_to("main", "desktop-options-request", serde_json::json!({ "monitor": monitor }))
            .map_err(|error| error.to_string());
    }
    let display = displays(&app)?.into_iter().find(|display| display.id == monitor).ok_or("Monitor indisponível.")?;
    let size = display.logical_size();
    if !rect_is_valid(&anchor, size) {
        return Err("Cartão fora do monitor.".into());
    }
    let spot = options_place(&anchor, size);
    let shortcuts = matches!(card.id.as_str(), "shortcut" | "apps").then(|| crate::top_notch::widget_shortcut_choices(&app));
    let content = serde_json::json!({
        "monitor": monitor, "uid": card.uid, "id": card.id, "w": card.w, "h": card.h, "config": card.config, "shortcuts": shortcuts,
    });
    show_options(&app, (monitor, uid), &display, spot, content).await
}

/// Abre o painel de opções de um widget da barra de tarefas e termina quando ele aparece.
///
/// # Parâmetros
/// - `window`: barra em que o widget está; o monitor é o dela, nunca informado pela página.
/// - `id`: widget no catálogo.
/// - `anchor`: retângulo do widget, em pixels CSS da janela da barra.
/// - `edge`: borda da tela em que a barra está.
#[tauri::command]
pub async fn taskbar_options_request(window: WebviewWindow, id: String, anchor: Rect, edge: String) -> Result<(), String> {
    if !crate::taskbar::is_surface_label(window.label()) {
        return Err("Operação indisponível nesta janela.".into());
    }
    if !matches!(edge.as_str(), "top" | "bottom" | "left" | "right") {
        return Err("Borda inválida.".into());
    }
    let app = window.app_handle().clone();
    let monitor = crate::taskbar::surface_monitor(&app, window.label()).unwrap_or_default();
    let (size, config) = crate::taskbar::bar_widget_options(&app, window.label(), &id).ok_or("Widget indisponível.")?;
    // A página mede dentro da barra; o painel precisa do lugar no monitor.
    let origin = window.outer_position().map_err(|error| error.to_string())?;
    let scale = window.scale_factor().map_err(|error| error.to_string())?.max(0.5);
    let place = |start: i32, value: f64| f64::from(start) + value * scale;
    let middle = (place(origin.x, (anchor.left + anchor.right) / 2.0), place(origin.y, (anchor.top + anchor.bottom) / 2.0));
    let display = displays(&app)?
        .into_iter()
        .find(|display| display.contains(middle.0.round() as i32, middle.1.round() as i32))
        .ok_or("Monitor indisponível.")?;
    let shift = (f64::from(origin.x - display.position.x) / scale, f64::from(origin.y - display.position.y) / scale);
    let item = Rect { left: anchor.left + shift.0, top: anchor.top + shift.1, right: anchor.right + shift.0, bottom: anchor.bottom + shift.1 };
    let logical = display.logical_size();
    if !rect_is_valid(&item, logical) {
        return Err("Widget fora do monitor.".into());
    }
    if let Some(main) = app.get_webview_window("main") {
        crate::main_rest::wake(&main);
    }
    let uid = format!("{BAR_UID}{id}");
    let shortcuts = (id == "shortcut").then(|| crate::top_notch::widget_shortcut_choices(&app));
    let content = serde_json::json!({
        "monitor": monitor, "uid": uid, "id": id, "w": size, "h": 1, "config": config, "shortcuts": shortcuts,
    });
    let spot = bar_options_place(&item, logical, &edge);
    show_options(&app, (monitor, uid), &display, spot, content).await
}

/// Põe um widget no painel de opções e espera ele aparecer.
///
/// # Parâmetros
/// - `app`: janelas e estado.
/// - `target`: monitor e identificador do widget.
/// - `display`: monitor em que o painel abre.
/// - `spot`: lugar da janela nesse monitor.
/// - `content`: widget em JSON.
async fn show_options(app: &AppHandle, target: (String, String), display: &Display, spot: OptionsSpot, content: serde_json::Value) -> Result<(), String> {
    let scale = display.scale;
    let position = PhysicalPosition::new(
        display.position.x + (spot.left * scale).round() as i32,
        display.position.y + (spot.top * scale).round() as i32,
    );
    let physical = PhysicalSize::new((OPTIONS_SIZE.0 * scale).round() as u32, (OPTIONS_SIZE.1 * scale).round() as u32);
    let (turn, state) = {
        let shared = app.state::<DesktopAreaState>();
        let mut config = shared.0.lock().map_err(|error| error.to_string())?;
        let turn = config.options.open(target, (position, physical), &spot, content);
        (turn, config.options.state.clone())
    };
    ensure_options_window(app)?;
    // Uma página que ainda está carregando não ouve este aviso, mas lê o mesmo estado ao terminar.
    let _ = app.emit_to(OPTIONS_LABEL, OPTIONS_STATE_EVENT, state);
    let waiting = app.clone();
    let shown = tauri::async_runtime::spawn_blocking(move || wait_for_options(&waiting, turn))
        .await
        .map_err(|error| error.to_string())?;
    if shown {
        return Ok(());
    }
    // A página não respondeu: fecha a janela para o próximo clique começar de novo.
    {
        let shared = app.state::<DesktopAreaState>();
        shared.0.lock().map_err(|error| error.to_string())?.options.close(Some(turn));
    }
    if let Some(panel) = app.get_webview_window(OPTIONS_LABEL) {
        let _ = panel.close();
    }
    Err("O painel de opções não respondeu.".into())
}

/// Espera a abertura `turn` aparecer e devolve `false` se o tempo acabar.
/// `app` fornece o estado. Roda fora da thread principal.
fn wait_for_options(app: &AppHandle, turn: u64) -> bool {
    let limit = Instant::now() + OPTIONS_WAIT;
    while Instant::now() < limit {
        std::thread::sleep(Duration::from_millis(15));
        {
            let shared = app.state::<DesktopAreaState>();
            let Ok(config) = shared.0.lock() else { return false };
            if config.options.settled(turn) {
                return true;
            }
        }
        // A janela sem uso podia estar fechando no momento do clique.
        if app.get_webview_window(OPTIONS_LABEL).is_none() {
            let _ = create_options_window(app);
        }
    }
    false
}

/// Entrega ao painel o cartão a mostrar, ou nada se ele só está carregado à espera.
/// `window` precisa ser o painel de opções.
#[tauri::command]
pub fn desktop_options_state(window: WebviewWindow) -> Result<Option<serde_json::Value>, String> {
    require_options(&window)?;
    let shared = window.app_handle().state::<DesktopAreaState>();
    let config = shared.0.lock().map_err(|error| error.to_string())?;
    Ok(config.options.state.clone())
}

/// Mostra o painel no lugar certo, depois que a página desenhou o cartão. Assim ele nunca aparece vazio.
///
/// # Parâmetros
/// - `window`: painel de opções.
/// - `turn`: abertura que a página desenhou; uma antiga é ignorada.
#[tauri::command]
pub async fn desktop_options_ready(window: WebviewWindow, turn: u64) -> Result<(), String> {
    require_options(&window)?;
    let app = window.app_handle().clone();
    let (position, size) = {
        let shared = app.state::<DesktopAreaState>();
        let config = shared.0.lock().map_err(|error| error.to_string())?;
        if config.options.settled(turn) {
            return Ok(());
        }
        config.options.place.ok_or("Lugar do painel indisponível.")?
    };
    window
        .set_position(position)
        .and_then(|_| window.set_size(size))
        .and_then(|_| window.show())
        .map_err(|error| error.to_string())?;
    // Precisa do foco para o teclado e para saber quando a pessoa clica fora.
    let _ = window.set_focus();
    let wanted = {
        let shared = app.state::<DesktopAreaState>();
        let mut config = shared.0.lock().map_err(|error| error.to_string())?;
        let wanted = config.options.target.is_some();
        // Se outro cartão foi pedido enquanto este aparecia, a janela continua e espera o desenho dele.
        config.options.shown |= wanted && config.options.turn == turn;
        wanted
    };
    if !wanted {
        // Fechado enquanto aparecia.
        let _ = window.hide();
    }
    Ok(())
}

/// Leva ao painel e à edição abertos o widget que a janela principal acabou de guardar.
///
/// # Parâmetros
/// - `window`: janela principal.
/// - `monitor` e `uid`: widget guardado; se o painel já mostra outro, ele não muda.
/// - `card`: widget em JSON; ausente quando ele foi removido.
#[tauri::command]
pub fn desktop_options_update(window: WebviewWindow, monitor: String, uid: String, card: Option<serde_json::Value>) -> Result<(), String> {
    require_main(&window)?;
    if card.as_ref().is_some_and(|card| !edit_json_fits(card)) {
        return Err("Dados das opções grandes demais.".into());
    }
    let app = window.app_handle();
    // A edição tem a própria cópia das listas: sem este aviso, a próxima mudança dela desfaria a do painel.
    if app.get_webview_window(EDIT_LABEL).is_some() {
        let _ = app.emit_to(EDIT_LABEL, EDIT_CARD_EVENT, serde_json::json!({ "monitor": monitor, "uid": uid, "card": card }));
    }
    let Some(card) = card else { return Ok(()) };
    let turn = {
        let shared = app.state::<DesktopAreaState>();
        let mut config = shared.0.lock().map_err(|error| error.to_string())?;
        if config.options.target != Some((monitor, uid)) {
            return Ok(());
        }
        config.options.refresh(&card);
        config.options.turn
    };
    app.emit_to(OPTIONS_LABEL, OPTIONS_STATE_EVENT, serde_json::json!({ "turn": turn, "card": card })).map_err(|error| error.to_string())
}

/// Leva à janela principal uma mudança feita no painel; ela valida, guarda e reenvia as preferências.
///
/// # Parâmetros
/// - `window`: painel de opções.
/// - `change`: mudança em JSON (configuração, tamanho, remoção ou tela a abrir).
#[tauri::command]
pub fn desktop_options_commit(window: WebviewWindow, change: serde_json::Value) -> Result<(), String> {
    require_options(&window)?;
    if !edit_json_fits(&change) {
        return Err("Mudança grande demais.".into());
    }
    // Abrir uma tela do Tokibi traz a janela principal para a frente, mesmo que ela esteja na bandeja.
    if change.get("kind").and_then(serde_json::Value::as_str) == Some("screen") {
        let app = window.app_handle();
        // Na edição, tudo já está guardado: ela fecha, e a janela principal fica à vista.
        if let Some(surface) = app.get_webview_window(EDIT_LABEL) {
            app.state::<DesktopAreaState>().0.lock().map_err(|error| error.to_string())?.restore_main = true;
            let _ = surface.close();
        }
        if let Some(main) = app.get_webview_window("main") {
            crate::main_rest::wake(&main);
            main.show().and_then(|_| main.unminimize()).and_then(|_| main.set_focus()).map_err(|error| error.to_string())?;
        }
    }
    window.app_handle().emit_to("main", "desktop-options-commit", change).map_err(|error| error.to_string())
}

/// Esconde o painel de opções. A janela continua pronta por um tempo, para a próxima abertura ser imediata.
///
/// # Parâmetros
/// - `window`: janela principal ou o próprio painel.
/// - `turn`: abertura que a página mostrava. Um pedido atrasado não fecha a que veio depois; `None` fecha a atual.
#[tauri::command]
pub async fn desktop_options_close(window: WebviewWindow, turn: Option<u64>) -> Result<(), String> {
    if window.label() != "main" && !is_options_label(window.label()) {
        return Err("Operação indisponível nesta janela.".into());
    }
    let app = window.app_handle();
    let closed = {
        let shared = app.state::<DesktopAreaState>();
        let mut config = shared.0.lock().map_err(|error| error.to_string())?;
        config.options.close(turn)
    };
    if closed {
        if let Some(panel) = app.get_webview_window(OPTIONS_LABEL) {
            let _ = panel.hide();
        }
        let _ = app.emit_to(OPTIONS_LABEL, OPTIONS_STATE_EVENT, serde_json::Value::Null);
    }
    Ok(())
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
            for label in [EDIT_LABEL, OPTIONS_LABEL] {
                if let Some(surface) = app.get_webview_window(label) {
                    let _ = surface.close();
                }
            }
        }
        if is_area_label(window.label()) {
            if let WindowEvent::DragDrop(tauri::DragDropEvent::Drop { paths, position }) = event {
                files_dropped(window, paths.clone(), *position);
            }
        }
        if is_edit_label(window.label()) && matches!(event, WindowEvent::Destroyed) {
            edit_closed(window.app_handle());
        }
        if is_options_label(window.label()) && matches!(event, WindowEvent::Destroyed) {
            // Fechado pelo Windows (Alt+F4), o painel não deixa o cartão na memória. Um cartão ainda não mostrado
            // continua guardado: quem espera por ele cria a janela de novo.
            if let Some(shared) = window.app_handle().try_state::<DesktopAreaState>() {
                if let Ok(mut config) = shared.0.lock() {
                    if config.options.shown {
                        config.options.close(None);
                    }
                }
            }
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn options_ignore_late_messages_and_close_only_when_idle() {
        let mut panel = OptionsPanel::default();
        let place = || (PhysicalPosition::new(0, 0), PhysicalSize::new(10, 10));
        let target = |uid: &str| ("M1".to_owned(), uid.to_owned());
        assert!(!panel.close(None));
        let first = panel.open(target("a1"), place(), &OptionsSpot::default(), serde_json::Value::Null);
        assert!(!panel.settled(first) && !panel.expired(Instant::now()));
        panel.shown = true;
        assert!(panel.settled(first));
        // O pedido de fechar do primeiro cartão chega depois de abrir o segundo.
        let second = panel.open(target("b2"), place(), &OptionsSpot::default(), serde_json::Value::Null);
        assert!(second != first && panel.settled(first) && !panel.settled(second));
        assert!(!panel.close(Some(first)));
        assert!(panel.target == Some(target("b2")));
        assert!(panel.close(Some(second)) && panel.state.is_none() && panel.settled(second));
        // Escondido, continua pronto por um tempo e só então é fechado.
        assert!(!panel.expired(Instant::now()));
        assert!(panel.expired(Instant::now() + OPTIONS_KEEP));
    }

    #[test]
    fn options_open_beside_the_card_and_inside_the_monitor() {
        let size = (1920, 1080);
        let rect = |left: f64, top: f64| Rect { left, top, right: left + 246.0, bottom: top + 116.0 };
        let spot = |left: f64, top: f64, offset: f64, end: bool| OptionsSpot { left, top, offset, end };
        assert_eq!(options_place(&rect(24.0, 24.0), size), spot(278.0, 24.0, 0.0, false));
        // Perto da borda direita, o painel vai para a esquerda; perto da base, sobe e guarda a distância até o cartão.
        assert_eq!(options_place(&rect(1650.0, 900.0), size), spot(1250.0, 460.0, 440.0, false));
        // Um cartão mais largo que o espaço dos dois lados não tira o painel do monitor.
        let wide = options_place(&Rect { left: 10.0, top: 0.0, right: 1000.0, bottom: 100.0 }, (1024, 600));
        assert_eq!(wide, spot(0.0, 0.0, 0.0, false));
        assert!(rect_is_valid(&rect(24.0, 24.0), size));
        for bad in [rect(-5.0, 0.0), rect(1800.0, 0.0), rect(f64::NAN, 0.0), Rect { left: 5.0, top: 5.0, right: 5.0, bottom: 9.0 }] {
            assert!(!rect_is_valid(&bad, size));
        }
        // Barra embaixo: o painel fica centralizado no widget, encosta no pé da janela e cresce para cima.
        let item = |left: f64, top: f64| Rect { left, top, right: left + 60.0, bottom: top + 40.0 };
        assert_eq!(bar_options_place(&item(900.0, 1036.0), size, "bottom"), spot(930.0 - OPTIONS_SIZE.0 / 2.0, 1036.0 - OPTIONS_GAP - OPTIONS_SIZE.1, 0.0, true));
        assert_eq!(bar_options_place(&item(900.0, 4.0), size, "top"), spot(930.0 - OPTIONS_SIZE.0 / 2.0, 44.0 + OPTIONS_GAP, 0.0, false));
        // Barras laterais: ao lado do widget, na altura dele.
        assert_eq!(bar_options_place(&item(4.0, 900.0), size, "left"), spot(64.0 + OPTIONS_GAP, 1080.0 - OPTIONS_SIZE.1, 900.0 - (1080.0 - OPTIONS_SIZE.1), false));
        assert_eq!(bar_options_place(&item(1856.0, 100.0), size, "right"), spot(1856.0 - OPTIONS_GAP - OPTIONS_SIZE.0, 100.0, 0.0, false));
        // No canto da tela e em telas baixas ele continua inteiro dentro do monitor.
        assert_eq!(bar_options_place(&item(1850.0, 1036.0), size, "bottom").left, 1920.0 - OPTIONS_SIZE.0);
        assert_eq!(bar_options_place(&item(10.0, 556.0), (1024, 600), "bottom").top, 0.0);
        // O identificador de um widget da barra nunca vale como o de um cartão.
        assert!(!valid_uid(&format!("{BAR_UID}clock")));
        assert!(is_options_label("tokibi-options") && !is_options_label("tokibi-options-2") && !is_area_label(OPTIONS_LABEL));
    }

    #[test]
    fn the_edition_only_opens_options_of_valid_widgets() {
        let pick = |uid: Option<&str>, id: &str, w: u32, config: Option<&str>| EditPick { uid: uid.map(str::to_owned), id: id.into(), w, h: 1, config: config.map(str::to_owned) };
        let note = Some("{\"text\":\"oi\"}");
        assert_eq!(pick(Some("a1"), "note", 2, note).checked(), Some(("a1".into(), "note".into(), note.map(str::to_owned))));
        // Quem não guarda configuração abre sem ela; identificador, tipo ou tamanho desconhecido não abre.
        assert_eq!(pick(Some("a1"), "date", 1, note).checked(), Some(("a1".into(), "date".into(), None)));
        assert_eq!(pick(Some("bar:note"), "note", 2, None).checked(), None);
        assert_eq!(pick(Some("a1"), "senha", 1, None).checked(), None);
        assert_eq!(pick(Some("a1"), "note", 9, None).checked(), None);
        assert_eq!(pick(None, "note", 3, note).checked(), Some(("bar:note".into(), "note".into(), note.map(str::to_owned))));
        assert_eq!(pick(None, "clock", 5, None).checked(), None);
        assert_eq!(pick(None, "clock", 300, None).checked(), None);
        assert_eq!(pick(None, "../x", 1, None).checked(), None);
    }

    #[test]
    fn the_panel_only_reaches_the_card_it_shows() {
        let mut panel = OptionsPanel::default();
        assert_eq!(panel.card("a1", "shelf"), None);
        let card = serde_json::json!({ "id": "shelf", "w": 2, "config": "{}", "shortcuts": [1] });
        panel.open(("m1".into(), "a1".into()), (PhysicalPosition::new(0, 0), PhysicalSize::new(1, 1)), &OptionsSpot::default(), card);
        assert_eq!(panel.card("a1", "shelf"), Some(("m1".into(), Some("{}".into()))));
        assert_eq!((panel.card("a2", "shelf"), panel.card("a1", "favs")), (None, None));
        // A atualização troca o que veio e mantém o resto.
        panel.refresh(&serde_json::json!({ "config": "{\"items\":[]}" }));
        assert_eq!(panel.card("a1", "shelf"), Some(("m1".into(), Some("{\"items\":[]}".into()))));
        assert_eq!(panel.state.as_ref().unwrap()["card"]["shortcuts"][0], 1);
        panel.close(None);
        assert_eq!(panel.card("a1", "shelf"), None);
    }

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
    fn dropped_files_find_the_card_under_the_pointer() {
        let layout = Layout { style: "vidro".into(), widgets: vec![card("a1", "wnow", 0, 0, 2, 2), card("a2", "shelf", 0, 2, 2, 2)] };
        let uid = |x: f64, y: f64| card_at(&layout, x, y).map(|card| card.uid.as_str());
        assert_eq!(uid(30.0, 30.0), Some("a1"));
        assert_eq!(uid(150.0, 400.0), Some("a2"));
        // Espaço entre os dois cartões, margem e área vazia não pertencem a ninguém.
        assert_eq!(uid(100.0, 276.0), None);
        assert_eq!(uid(10.0, 100.0), None);
        assert_eq!(uid(600.0, 100.0), None);
    }

    #[test]
    fn dragged_cards_only_move_to_free_cells() {
        let layout = Layout { style: "vidro".into(), widgets: vec![card("a1", "wnow", 0, 0, 2, 2), card("a2", "shelf", 0, 2, 2, 2)] };
        let moved = moved_layout(&layout, "a1", 4, 1).unwrap();
        assert_eq!((moved.widgets[0].col, moved.widgets[0].row), (4, 1));
        assert_eq!((moved.widgets[1].col, moved.widgets[1].row), (0, 2));
        // Pode cair em cima do próprio lugar antigo, mas não de outro cartão.
        assert!(moved_layout(&layout, "a1", 1, 0).is_some());
        assert!(moved_layout(&layout, "a1", 1, 1).is_none());
        assert!(moved_layout(&layout, "a9", 4, 1).is_none());
        assert!(moved_layout(&layout, "a1", 64, 0).is_none());
    }

    #[test]
    fn carried_cards_change_monitor_with_size_and_style() {
        let mut note = card("a1", "note", 3, 2, 2, 1);
        note.config = Some("{\"text\":\"oi\"}".into());
        let from = Layout { style: "colorido".into(), widgets: vec![note, card("a2", "clock", 0, 0, 2, 1)] };
        // Monitor ainda sem layout: começa com a aparência do monitor de origem.
        let (rest, next) = transferred(&from, None, "a1", 5, 1).unwrap();
        assert_eq!(rest.widgets.iter().map(|card| card.uid.as_str()).collect::<Vec<_>>(), ["a2"]);
        assert_eq!((next.style.as_str(), next.widgets[0].col, next.widgets[0].row, next.widgets[0].w), ("colorido", 5, 1, 2));
        assert!(next.widgets[0].config.is_some());
        // Com layout, a aparência do destino fica; lugar ocupado, cartão repetido e cartão inexistente são recusados.
        let to = Layout { style: "claro".into(), widgets: vec![card("b1", "date", 5, 1, 1, 1)] };
        assert_eq!(transferred(&from, Some(&to), "a1", 0, 0).unwrap().1.style, "claro");
        assert!(transferred(&from, Some(&to), "a1", 4, 1).is_none());
        assert!(transferred(&from, Some(&to), "a9", 0, 0).is_none());
        let twin = Layout { style: "claro".into(), widgets: vec![card("a1", "date", 5, 1, 1, 1)] };
        assert!(transferred(&from, Some(&twin), "a1", 0, 0).is_none());
    }

    #[test]
    fn carried_cards_land_on_the_nearest_free_cell() {
        let grid = (14, 7);
        let guest = card("a1", "wnow", 0, 0, 2, 2);
        assert_eq!(nearest_spot(None, grid, &guest, 3.2, 1.9), Some((3, 2)));
        // Fora da grade, volta para a borda mais próxima.
        assert_eq!(nearest_spot(None, grid, &guest, 40.0, -3.0), Some((12, 0)));
        let to = Layout { style: "vidro".into(), widgets: vec![card("b1", "wfore", 3, 2, 2, 2)] };
        let spot = nearest_spot(Some(&to), grid, &guest, 3.2, 2.0).unwrap();
        assert!(!overlaps(&to.widgets[0], &card("a1", "wnow", spot.0, spot.1, 2, 2)));
        // Sem espaço para o tamanho dele, não há destino.
        assert_eq!(nearest_spot(None, (1, 1), &guest, 0.0, 0.0), None);
    }

    #[test]
    fn displays_find_the_pointer_and_use_their_own_scale() {
        let display = Display {
            id: "m2".into(),
            primary: false,
            position: PhysicalPosition::new(-2560, 100),
            size: PhysicalSize::new(2560, 1440),
            scale: 1.25,
        };
        assert!(display.contains(-2560, 100) && display.contains(-1, 1539));
        assert!(!display.contains(0, 100) && !display.contains(-2561, 100) && !display.contains(-1, 1540));
        // 2048 × 1152 pixels CSS.
        assert_eq!(display.grid(), (15, 8));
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
