//! Arquivos da Prateleira e pastas das Pastas favoritas escolhidos no próprio widget.
//!
//! A escolha vem da janela de arquivos do Windows ou de itens soltos em cima do cartão. O widget nunca informa um
//! caminho: ele só pede a janela ou diz a posição do item a tirar. O Core confere o que foi escolhido e entrega à
//! janela principal, que valida de novo e guarda na configuração do cartão.

use std::{
    path::PathBuf,
    sync::atomic::{AtomicBool, Ordering},
};

use tauri::{AppHandle, Emitter, WebviewWindow};

/// Evento enviado à janela principal com itens a guardar ou a tirar.
const CHANGED_EVENT: &str = "widget-paths-changed";
/// Evento enviado à janela de widgets com um aviso curto para um cartão.
const NOTICE_EVENT: &str = "widget-paths-notice";
/// Itens aceitos por widget.
const MAX_ITEMS: usize = 5;
/// `true` enquanto uma janela de arquivos pedida por um widget está aberta.
static PICKING: AtomicBool = AtomicBool::new(false);

/// Libera o pedido seguinte ao terminar, mesmo se a escolha falhar.
struct PickGuard;

impl Drop for PickGuard {
    fn drop(&mut self) {
        PICKING.store(false, Ordering::Release);
    }
}

/// Widget que guarda caminhos.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Kind {
    Shelf,
    Folders,
}

impl Kind {
    /// Reconhece o widget pelo id do catálogo.
    fn from_id(id: &str) -> Option<Self> {
        match id {
            "shelf" => Some(Self::Shelf),
            "favs" => Some(Self::Folders),
            _ => None,
        }
    }

    /// Id do widget no catálogo.
    fn id(self) -> &'static str {
        match self {
            Self::Shelf => "shelf",
            Self::Folders => "favs",
        }
    }

    /// Aviso de lista cheia.
    fn full(self) -> &'static str {
        match self {
            Self::Shelf => "A Prateleira já tem 5 arquivos.",
            Self::Folders => "Já há 5 pastas favoritas.",
        }
    }
}

/// Lugar do widget: cartão de um monitor ou item da barra.
struct Target {
    kind: Kind,
    /// Monitor do cartão ou da barra complementar; vazio na barra principal.
    monitor: Option<String>,
    /// Cartão da área; vazio na barra.
    uid: Option<String>,
    /// Quantos itens ele já guarda.
    saved: usize,
}

/// Descobre o widget que fez o pedido. O lugar vem do rótulo nativo da janela, nunca do que ela enviar.
///
/// # Parâmetros
/// - `app`: estado da área e da barra.
/// - `label`: rótulo da janela solicitante.
/// - `id`: widget no catálogo.
/// - `uid`: cartão, quando o pedido vem da área.
fn target(app: &AppHandle, label: &str, id: &str, uid: Option<&str>) -> Result<Target, String> {
    let kind = Kind::from_id(id).ok_or("Widget inválido.")?;
    if crate::desktop_area::is_area_label(label) {
        let uid = uid.filter(|uid| crate::desktop_area::valid_uid(uid)).ok_or("Cartão não informado.")?;
        let monitor = crate::desktop_area::card_monitor(app, label, uid, id).ok_or("Cartão indisponível.")?;
        let config = crate::desktop_area::card_config(app, label, uid, id);
        let saved = crate::widget_launch::saved_paths(config.as_deref());
        return Ok(Target { kind, monitor: Some(monitor), uid: Some(uid.to_owned()), saved });
    }
    // O painel de opções escolhe os arquivos do cartão que está mostrando.
    if crate::desktop_area::is_options_label(label) {
        let uid = uid.ok_or("Cartão não informado.")?;
        let (monitor, config) = crate::desktop_area::options_card(app, uid, id).ok_or("Cartão indisponível.")?;
        let saved = crate::widget_launch::saved_paths(config.as_deref());
        // Na barra não há cartão, e o monitor vazio é o da principal.
        if uid.starts_with(crate::desktop_area::BAR_UID) {
            return Ok(Target { kind, monitor: (!monitor.is_empty()).then_some(monitor), uid: None, saved });
        }
        return Ok(Target { kind, monitor: Some(monitor), uid: Some(uid.to_owned()), saved });
    }
    if crate::taskbar::is_surface_label(label) && crate::taskbar::has_bar_widget(app, label, id) {
        let config = crate::taskbar::bar_widget_config(app, label, id);
        let monitor = crate::taskbar::surface_monitor(app, label);
        return Ok(Target { kind, monitor, uid: None, saved: crate::widget_launch::saved_paths(config.as_deref()) });
    }
    Err("Superfície não autorizada.".into())
}

/// Separa os caminhos aceitos, até o número de vagas.
///
/// # Parâmetros
/// - `kind`: widget de destino.
/// - `paths`: caminhos escolhidos ou soltos pela pessoa.
/// - `free`: vagas livres na lista.
///
/// # Retorno
/// Os caminhos aceitos, ou o motivo do primeiro recusado quando nenhum serve.
fn accepted(kind: Kind, paths: &[PathBuf], free: usize) -> Result<Vec<String>, &'static str> {
    if free == 0 {
        return Err(kind.full());
    }
    let mut kept: Vec<String> = Vec::new();
    let mut refused = "Nada para guardar aqui.";
    // Confere cada caminho uma vez; para quando as vagas acabam.
    for path in paths {
        let Some(text) = path.to_str() else {
            refused = "Esse nome não pode ser lido.";
            continue;
        };
        let checked = match kind {
            Kind::Shelf => crate::widget_launch::shelf_path_check(text),
            Kind::Folders => crate::widget_launch::folder_path_check(text),
        };
        match checked {
            Ok(()) if kept.iter().any(|other| other == text) => {}
            Ok(()) => kept.push(text.to_owned()),
            Err(reason) => refused = reason,
        }
        if kept.len() >= free {
            break;
        }
    }
    if kept.is_empty() { Err(refused) } else { Ok(kept) }
}

/// Entrega a mudança à janela principal, que valida e guarda.
///
/// # Parâmetros
/// - `app`: envia o evento.
/// - `target`: widget alterado.
/// - `add`: caminhos já conferidos.
/// - `remove`: posição a tirar da lista.
fn announce(app: &AppHandle, target: &Target, add: &[String], remove: Option<u8>) -> Result<(), String> {
    let change = serde_json::json!({
        "id": target.kind.id(), "monitor": target.monitor, "uid": target.uid, "add": add, "remove": remove,
    });
    app.emit_to("main", CHANGED_EVENT, change).map_err(|error| error.to_string())
}

/// Abre a janela de arquivos do Windows e guarda no widget o que a pessoa escolher.
///
/// # Parâmetros
/// - `window`: barra ou janela de widgets da área.
/// - `id`: `shelf` ou `favs`.
/// - `uid`: cartão da área; vazio na barra.
#[tauri::command]
pub async fn widget_paths_pick(window: WebviewWindow, id: String, uid: Option<String>) -> Result<(), String> {
    let app = tauri::Manager::app_handle(&window).clone();
    let target = target(&app, window.label(), &id, uid.as_deref())?;
    let free = MAX_ITEMS.saturating_sub(target.saved);
    if free == 0 {
        return Err(target.kind.full().into());
    }
    // Uma janela de cada vez: cliques repetidos não abrem várias.
    if PICKING.swap(true, Ordering::AcqRel) {
        return Ok(());
    }
    let folder = target.kind == Kind::Folders;
    // Sem janela dona: a dos widgets fica atrás dos aplicativos e não pode puxar a escolha para baixo. O painel de
    // opções fica na frente de tudo, então a escolha precisa ser dele para não abrir escondida.
    let owner = if crate::desktop_area::is_options_label(window.label()) { window.hwnd().map_or(0, |hwnd| hwnd.0 as isize) } else { 0 };
    let paths = tauri::async_runtime::spawn_blocking(move || {
        let _guard = PickGuard;
        crate::native_dialog::pick_paths(owner, folder, true)
    })
    .await
    .map_err(|_| "Não foi possível abrir a janela de arquivos.".to_owned())?
    .map_err(|_| "Não foi possível abrir a janela de arquivos.".to_owned())?;
    if paths.is_empty() {
        return Ok(());
    }
    let add = accepted(target.kind, &paths, free)?;
    announce(&app, &target, &add, None)
}

/// Tira um item da Prateleira ou das Pastas favoritas. O arquivo em si não é alterado.
///
/// # Parâmetros
/// - `window`: barra ou janela de widgets da área.
/// - `id`: `shelf` ou `favs`.
/// - `uid`: cartão da área; vazio na barra.
/// - `index`: posição do item, a partir de 0.
#[tauri::command]
pub fn widget_paths_remove(window: WebviewWindow, id: String, uid: Option<String>, index: u8) -> Result<(), String> {
    let app = tauri::Manager::app_handle(&window);
    let target = target(app, window.label(), &id, uid.as_deref())?;
    if usize::from(index) >= target.saved {
        return Err("Item não encontrado na lista.".into());
    }
    announce(app, &target, &[], Some(index))
}

/// Guarda os itens soltos em cima de um cartão da área de trabalho.
///
/// # Parâmetros
/// - `app`: estado e janelas.
/// - `label`: janela de widgets que recebeu os itens.
/// - `uid` e `id`: cartão sob o ponteiro.
/// - `paths`: caminhos entregues pelo Windows.
pub(crate) fn dropped(app: &AppHandle, label: &str, uid: &str, id: &str, paths: &[PathBuf]) {
    let outcome = target(app, label, id, Some(uid)).and_then(|target| {
        // Pastas não vão para a Prateleira, e arquivos não vão para as Pastas favoritas.
        let fitting: Vec<PathBuf> = paths.iter().filter(|path| path.is_dir() == (target.kind == Kind::Folders)).cloned().collect();
        let add = accepted(target.kind, &fitting, MAX_ITEMS.saturating_sub(target.saved))?;
        announce(app, &target, &add, None)
    });
    if let Err(text) = outcome {
        let _ = app.emit_to(label, NOTICE_EVENT, serde_json::json!({ "uid": uid, "text": text }));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Só entram itens permitidos, sem repetir e até as vagas livres.
    #[test]
    fn chosen_paths_are_checked_and_limited() {
        let paths = |list: &[&str]| list.iter().map(PathBuf::from).collect::<Vec<_>>();
        let files = paths(&["C:\\Docs\\a.pdf", "C:\\Docs\\a.pdf", "C:\\Docs\\b.exe", "C:\\Docs\\c.docx", "C:\\Docs\\d.png"]);
        assert_eq!(accepted(Kind::Shelf, &files, 2).unwrap(), ["C:\\Docs\\a.pdf", "C:\\Docs\\c.docx"]);
        assert!(accepted(Kind::Shelf, &paths(&["C:\\Docs\\b.exe"]), 5).is_err());
        assert!(accepted(Kind::Shelf, &paths(&["\\\\servidor\\a.pdf"]), 5).is_err());
        assert_eq!(accepted(Kind::Shelf, &files, 0), Err(Kind::Shelf.full()));
        assert_eq!(accepted(Kind::Folders, &paths(&["D:\\Projetos"]), 5).unwrap(), ["D:\\Projetos"]);
        assert!(Kind::from_id("note").is_none());
    }
}
