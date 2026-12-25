//! Ações de sistema pedidas por widgets: abrir pastas (Pastas favoritas), abrir arquivos recentes (Arquivos recentes)
//! copiar emojis para a área de transferência (Emoji), listar/abrir capturas de tela (Capturas de tela) e abrir os
//! arquivos guardados na Prateleira.
//!
//! O widget só informa a posição da pasta na lista; o caminho vem da configuração guardada pelo Core
//! (barra ou cartão da área), nunca da janela que fez o pedido. Só pastas locais já existentes são abertas.

use std::{
    path::{Path, PathBuf},
    ptr::{null, null_mut},
    time::UNIX_EPOCH,
};

use serde::{Deserialize, Serialize};
use windows_sys::Win32::{
    Foundation::POINT,
    Graphics::Gdi::{GetDC, GetPixel, ReleaseDC},
    UI::{
        Shell::ShellExecuteW,
        WindowsAndMessaging::{GetCursorPos, SW_SHOWNORMAL},
    },
};

/// Pastas aceitas por widget.
const MAX_FOLDERS: usize = 5;
/// Tamanho máximo, em caracteres, do caminho de uma pasta.
const MAX_PATH_CHARS: usize = 100;

/// Pasta favorita como gravada na configuração do widget.
#[derive(Deserialize)]
struct FolderItem {
    /// Caminho completo digitado pelo usuário.
    #[serde(default)]
    path: String,
}

/// Configuração do widget Pastas favoritas.
#[derive(Deserialize)]
struct FolderConfig {
    #[serde(default)]
    items: Vec<FolderItem>,
}

/// Diz se `path` tem o formato aceito: unidade local com barra (`C:\...`), sem `..`, sem caracteres de
/// controle e dentro do limite de tamanho. Não consulta o disco.
/// `path` vem de uma configuração guardada pelo usuário.
fn folder_path_is_acceptable(path: &str) -> bool {
    path_is_acceptable(path, MAX_PATH_CHARS)
}

/// Mesma regra de `folder_path_is_acceptable`, com o limite de tamanho informado.
///
/// # Parâmetros
/// - `path`: caminho vindo de uma configuração guardada pelo usuário.
/// - `limit`: máximo de caracteres aceito.
fn path_is_acceptable(path: &str, limit: usize) -> bool {
    let bytes = path.as_bytes();
    path.chars().count() <= limit
        && bytes.len() >= 3
        && bytes[0].is_ascii_alphabetic()
        && bytes[1] == b':'
        && (bytes[2] == b'\\' || bytes[2] == b'/')
        && !path.chars().any(char::is_control)
        // Qualquer trecho `..` poderia sair da pasta escolhida.
        && !path.split(['\\', '/']).any(|part| part == "..")
}

/// Escolhe, na configuração JSON do widget, o caminho da pasta na posição `index`.
///
/// # Parâmetros
/// - `config`: JSON guardado no cartão ou no item da barra.
/// - `index`: posição da pasta na lista (a partir de 0).
///
/// # Retorno
/// O caminho, ou um erro curto em português quando a posição ou o caminho não são aceitáveis.
fn folder_at(config: &str, index: usize) -> Result<String, &'static str> {
    let parsed: FolderConfig = serde_json::from_str(config).map_err(|_| "Configuração das pastas inválida.")?;
    let item = parsed.items.into_iter().take(MAX_FOLDERS).nth(index).ok_or("Pasta não encontrada na lista.")?;
    if !folder_path_is_acceptable(&item.path) {
        return Err("Caminho inválido: use o caminho completo, como C:\\Projetos.");
    }
    Ok(item.path)
}

/// Abre no Explorer a pasta `index` da configuração `config`.
///
/// # Parâmetros
/// - `config`: JSON do widget Pastas favoritas, vindo do estado do Core.
/// - `index`: posição da pasta na lista (a partir de 0).
///
/// # Retorno
/// `Ok(())` se o Windows aceitou abrir; senão, uma frase para mostrar ao usuário.
pub(crate) fn open_folder(config: &str, index: usize) -> Result<(), String> {
    let path = folder_at(config, index)?;
    // Só abre se for mesmo uma pasta: arquivos e programas ficam de fora deste widget.
    if !Path::new(&path).is_dir() {
        return Err("Essa pasta não existe mais.".into());
    }
    let target: Vec<u16> = path.encode_utf16().chain([0]).collect();
    // SAFETY: `target` termina em NUL e vive até o fim da chamada síncrona.
    let handle = unsafe { ShellExecuteW(null_mut(), null(), target.as_ptr(), null(), null(), SW_SHOWNORMAL) };
    if handle as isize <= 32 {
        return Err("O Windows não conseguiu abrir a pasta.".into());
    }
    Ok(())
}

/// Diz se `hex` é uma cor no formato exato `#RRGGBB` (6 dígitos hexadecimais).
/// `hex` vem de uma janela de widgets e não é confiável.
fn color_is_valid(hex: &str) -> bool {
    hex.len() == 7 && hex.starts_with('#') && hex[1..].bytes().all(|byte| byte.is_ascii_hexdigit())
}

/// Lê a cor do único pixel sob o cursor, em `#RRGGBB`. Não guarda nem devolve mais nada da tela.
///
/// # Retorno
/// A cor em maiúsculas, ou uma frase curta de erro quando o Windows não informa o pixel.
pub(crate) fn pick_color_under_cursor() -> Result<String, &'static str> {
    let mut point = POINT { x: 0, y: 0 };
    // SAFETY: `point` é válido para escrita durante a chamada.
    if unsafe { GetCursorPos(&mut point) } == 0 {
        return Err("Não foi possível achar o cursor.");
    }
    // SAFETY: `GetDC(NULL)` devolve o contexto da tela inteira; é liberado logo abaixo, sem sair desta função.
    let screen = unsafe { GetDC(null_mut()) };
    if screen.is_null() {
        return Err("Não foi possível ler a tela.");
    }
    // SAFETY: `screen` é um contexto de tela válido neste ponto.
    let color = unsafe { GetPixel(screen, point.x, point.y) };
    // SAFETY: devolve o contexto obtido acima.
    unsafe { ReleaseDC(null_mut(), screen) };
    // `CLR_INVALID` indica pixel fora da tela ou conteúdo que o Windows não deixa ler.
    if color == 0xFFFF_FFFF {
        return Err("Essa parte da tela não pode ser lida.");
    }
    let (red, green, blue) = (color & 0xFF, (color >> 8) & 0xFF, (color >> 16) & 0xFF);
    Ok(format!("#{red:02X}{green:02X}{blue:02X}"))
}

/// Copia para a área de transferência uma cor `#RRGGBB`.
///
/// # Parâmetros
/// - `hex`: cor no formato exato `#RRGGBB`; qualquer outro texto é recusado.
///
/// # Retorno
/// `Ok(())` se copiou; senão, uma frase para mostrar ao usuário.
pub(crate) fn copy_color(hex: &str) -> Result<(), String> {
    if !color_is_valid(hex) {
        return Err("Cor inválida.".into());
    }
    copy_text(&hex.to_ascii_uppercase()).map_err(str::to_owned)
}

/// Arquivos aceitos na Prateleira.
const MAX_SHELF: usize = 5;
/// Tamanho máximo, em caracteres, do caminho de um arquivo da Prateleira.
const MAX_SHELF_PATH: usize = 120;

/// Escolhe, na configuração JSON da Prateleira, o caminho do arquivo na posição `index`.
///
/// # Parâmetros
/// - `config`: JSON guardado no cartão ou no item da barra (mesmo formato das Pastas favoritas).
/// - `index`: posição na lista (a partir de 0).
///
/// # Retorno
/// O caminho, ou um erro curto em português quando a posição, o caminho ou a extensão não são aceitáveis.
fn shelf_file_at(config: &str, index: usize) -> Result<String, &'static str> {
    let parsed: FolderConfig = serde_json::from_str(config).map_err(|_| "Configuração da Prateleira inválida.")?;
    let item = parsed.items.into_iter().take(MAX_SHELF).nth(index).ok_or("Arquivo não encontrado na lista.")?;
    shelf_path_check(&item.path)?;
    Ok(item.path)
}

/// Confere se um arquivo pode ficar na Prateleira, sem consultar o disco.
/// `path` vem da configuração, da janela de arquivos do Windows ou de um arquivo solto no cartão.
pub(crate) fn shelf_path_check(path: &str) -> Result<(), &'static str> {
    if path.chars().count() > MAX_SHELF_PATH {
        return Err("O caminho desse arquivo é longo demais.");
    }
    if !path_is_acceptable(path, MAX_SHELF_PATH) {
        return Err("Caminho inválido: use um arquivo de uma unidade do PC, como C:\\Docs\\arquivo.pdf.");
    }
    // Programas, scripts e atalhos executáveis não abrem pela Prateleira.
    let extension = Path::new(path).extension().and_then(|value| value.to_str()).unwrap_or("").to_ascii_lowercase();
    if extension.is_empty() || BLOCKED_EXTENSIONS.contains(&extension.as_str()) {
        return Err("Esse tipo de arquivo não abre pela Prateleira.");
    }
    Ok(())
}

/// Confere se uma pasta pode ficar nas Pastas favoritas, sem consultar o disco.
/// `path` vem da janela de arquivos do Windows ou de uma pasta solta no cartão.
pub(crate) fn folder_path_check(path: &str) -> Result<(), &'static str> {
    if path.chars().count() > MAX_PATH_CHARS {
        return Err("O caminho dessa pasta é longo demais.");
    }
    folder_path_is_acceptable(path).then_some(()).ok_or("Use uma pasta de uma unidade do PC, como C:\\Projetos.")
}

/// Quantos itens a configuração JSON de um desses widgets já tem.
/// `config` vem do estado do Core; ausente ou ilegível conta como vazia.
pub(crate) fn saved_paths(config: Option<&str>) -> usize {
    config.and_then(|text| serde_json::from_str::<FolderConfig>(text).ok()).map_or(0, |parsed| parsed.items.len())
}

/// Abre no programa padrão o arquivo `index` da Prateleira.
///
/// # Parâmetros
/// - `config`: JSON da Prateleira, vindo do estado do Core.
/// - `index`: posição do arquivo na lista (a partir de 0).
///
/// # Retorno
/// `Ok(())` se o Windows aceitou abrir; senão, uma frase para mostrar ao usuário.
pub(crate) fn open_shelf_file(config: &str, index: usize) -> Result<(), String> {
    let path = shelf_file_at(config, index)?;
    // Só abre se for mesmo um arquivo comum (nem pasta, nem link simbólico).
    let is_plain_file = std::fs::symlink_metadata(&path).is_ok_and(|metadata| metadata.is_file());
    if !is_plain_file {
        return Err("Esse arquivo não existe mais.".into());
    }
    let target: Vec<u16> = path.encode_utf16().chain([0]).collect();
    // SAFETY: `target` termina em NUL e vive até o fim da chamada síncrona.
    let handle = unsafe { ShellExecuteW(null_mut(), null(), target.as_ptr(), null(), null(), SW_SHOWNORMAL) };
    if handle as isize <= 32 {
        return Err("O Windows não conseguiu abrir o arquivo.".into());
    }
    Ok(())
}

/// Emojis aceitos por widget.
const MAX_EMOJIS: usize = 8;
/// Máximo de caracteres (pontos de código) de um emoji, o bastante para sequências com ZWJ como as de família.
const MAX_EMOJI_CHARS: usize = 8;

/// Emojis gravados na configuração do widget Emoji.
#[derive(Deserialize)]
struct EmojiConfig {
    #[serde(default)]
    items: Vec<String>,
}

/// Diz se `c` pertence aos blocos de pictogramas de emoji (aproximação das faixas `Extended_Pictographic`).
fn is_pictograph(c: char) -> bool {
    matches!(
        u32::from(c),
        0x00A9 | 0x00AE | 0x203C | 0x2049 | 0x2122 | 0x2139 | 0x2194..=0x21AA | 0x231A..=0x23FF | 0x24C2
            | 0x25AA..=0x25FE | 0x2600..=0x27BF | 0x2934..=0x2935 | 0x2B05..=0x2B55 | 0x3030 | 0x303D | 0x3297
            | 0x3299 | 0x1F000..=0x1FAFF
    )
}

/// Diz se `text` é um emoji: até `MAX_EMOJI_CHARS` caracteres formados só por pictogramas, ligações (ZWJ),
/// seletor de emoji, aro de tecla, etiquetas de bandeira e a base de teclas (`0-9`, `#`, `*`), com ao menos um
/// pictograma. Texto comum nunca passa, para que o widget não sirva para colocar comandos na área de transferência.
/// `text` vem da configuração do cartão e não é confiável.
fn emoji_is_acceptable(text: &str) -> bool {
    let count = text.chars().count();
    if count == 0 || count > MAX_EMOJI_CHARS {
        return false;
    }
    let only_emoji_parts = text.chars().all(|c| {
        is_pictograph(c) || matches!(u32::from(c), 0x200D | 0xFE0F | 0x20E3 | 0xE0020..=0xE007F) || c.is_ascii_digit() || c == '#' || c == '*'
    });
    // Pictograma de verdade (ou aro de tecla) é o que separa um emoji de uma sequência de dígitos.
    only_emoji_parts && text.chars().any(|c| is_pictograph(c) || c == '\u{20E3}')
}

/// Escolhe, na configuração JSON do widget Emoji, o emoji da posição `index`.
///
/// # Parâmetros
/// - `config`: JSON guardado no cartão ou no item da barra.
/// - `index`: posição na lista (a partir de 0).
///
/// # Retorno
/// O emoji, ou um erro curto em português quando a posição ou o texto não são aceitáveis.
fn emoji_at(config: &str, index: usize) -> Result<String, &'static str> {
    let parsed: EmojiConfig = serde_json::from_str(config).map_err(|_| "Configuração dos emojis inválida.")?;
    let emoji = parsed.items.into_iter().take(MAX_EMOJIS).nth(index).ok_or("Emoji não encontrado na lista.")?;
    if !emoji_is_acceptable(&emoji) {
        return Err("Esse item não é um emoji.");
    }
    Ok(emoji)
}

/// O que um item guardado abre.
#[derive(Debug, PartialEq, Eq)]
pub(crate) enum LinkTarget {
    App(String),
    Site(String),
}

/// Diz se `id` é de um programa ou site guardado no próprio widget, e não de um atalho do Painel.
pub(crate) fn is_saved_link(id: &str) -> bool {
    id.starts_with("app-") || id.starts_with("web-")
}

/// Procura o item `id` na configuração `config`, que vem do estado do Core.
pub(crate) fn saved_link(config: &str, id: &str) -> Option<LinkTarget> {
    // O Atalho guarda um item; a Coleção de apps, uma lista. `open` é o código do programa ou o endereço do site.
    let saved: serde_json::Value = serde_json::from_str(config).ok()?;
    let text = |item: &serde_json::Value, key: &str| item.get(key).and_then(serde_json::Value::as_str).unwrap_or("").to_owned();
    let list = saved.get("items").and_then(serde_json::Value::as_array).cloned().unwrap_or_default();
    let open = std::iter::once(&saved).chain(&list).find(|item| text(item, "id") == id).map(|item| text(item, "open")).filter(|open| !open.is_empty())?;
    if open.len() > 300 || open.chars().any(|c| c.is_control() || c == '"') {
        return None;
    }
    if id.starts_with("app-") {
        return (!open.contains("://")).then_some(LinkTarget::App(open));
    }
    tokibi_core::web_feeds::public_https_url(&open).is_some().then_some(LinkTarget::Site(open))
}

/// Abre o programa ou o site guardado. O endereço já passou por `saved_link`.
pub(crate) fn open_link(target: &LinkTarget) -> Result<(), String> {
    match target {
        LinkTarget::App(code) => crate::deck_actions::open_start_app(&format!(r"shell:AppsFolder\{code}")).map_err(|_| "O Windows não abriu esse programa.".into()),
        LinkTarget::Site(url) => crate::deck_actions::open_validated_external_url(url).map_err(|_| "O Windows não abriu esse site.".into()),
    }
}

/// Abre a tela do Windows em que se ligam os itens abertos recentemente. O endereço é fixo.
pub(crate) fn open_recent_settings() -> Result<(), String> {
    let target: Vec<u16> = "ms-settings:personalization-start".encode_utf16().chain([0]).collect();
    // SAFETY: `target` termina em NUL e vive até o fim da chamada síncrona.
    let handle = unsafe { ShellExecuteW(null_mut(), null(), target.as_ptr(), null(), null(), SW_SHOWNORMAL) };
    if handle as isize <= 32 { Err("O Windows não abriu as Configurações.".into()) } else { Ok(()) }
}

/// Abre um programa de terminal em uma janela própria, sem passar por um interpretador de comandos.
///
/// # Parâmetros
/// - `program`: caminho já localizado pelo Core.
/// - `argument`: argumento fixo, escolhido pelo Core.
/// - `folder`: pasta de trabalho.
pub(crate) fn open_terminal_program(program: &Path, argument: &str, folder: &Path) -> Result<(), String> {
    let wide = |text: &std::ffi::OsStr| -> Vec<u16> {
        use std::os::windows::ffi::OsStrExt;
        text.encode_wide().chain([0]).collect()
    };
    let (program, argument, folder) = (wide(program.as_os_str()), wide(argument.as_ref()), wide(folder.as_os_str()));
    // SAFETY: os três textos terminam em NUL e vivem até o fim da chamada síncrona.
    let handle = unsafe { ShellExecuteW(null_mut(), null(), program.as_ptr(), argument.as_ptr(), folder.as_ptr(), SW_SHOWNORMAL) };
    if handle as isize <= 32 { Err("O Windows não abriu o programa.".into()) } else { Ok(()) }
}

/// Põe `text` na área de transferência do Windows como texto Unicode, substituindo o conteúdo anterior.
///
/// # Parâmetros
/// - `text`: texto já validado pelo chamador.
pub(crate) fn copy_text(text: &str) -> Result<(), &'static str> {
    use crate::credential_vault::{set_clipboard_raw_bytes, ClipboardGuard};
    use windows::Win32::System::{
        DataExchange::{EmptyClipboard, OpenClipboard},
        Ole::CF_UNICODETEXT,
    };
    let bytes: Vec<u8> = text.encode_utf16().chain([0]).flat_map(u16::to_le_bytes).collect();
    let mut opened = false;
    // Outra janela pode estar lendo a área de transferência; tenta algumas vezes antes de desistir.
    for _ in 0..5 {
        // SAFETY: associa a área de transferência à thread atual até o fechamento pela guarda abaixo.
        if unsafe { OpenClipboard(None) }.is_ok() {
            opened = true;
            break;
        }
        std::thread::sleep(std::time::Duration::from_millis(15));
    }
    if !opened {
        return Err("A área de transferência está ocupada.");
    }
    let _guard = ClipboardGuard(true);
    // SAFETY: a área de transferência está aberta por esta thread.
    unsafe { EmptyClipboard() }.map_err(|_| "Não foi possível copiar.")?;
    set_clipboard_raw_bytes(u32::from(CF_UNICODETEXT.0), &bytes).map_err(|_| "Não foi possível copiar.")
}

/// Copia para a área de transferência o emoji `index` da configuração `config`.
///
/// # Parâmetros
/// - `config`: JSON do widget Emoji, vindo do estado do Core.
/// - `index`: posição na lista (a partir de 0).
///
/// # Retorno
/// `Ok(())` se copiou; senão, uma frase para mostrar ao usuário.
pub(crate) fn copy_emoji(config: &str, index: usize) -> Result<(), String> {
    let emoji = emoji_at(config, index)?;
    copy_text(&emoji).map_err(str::to_owned)
}

/// Arquivos recentes devolvidos ao widget.
const MAX_RECENT: usize = 8;
/// Tamanho máximo, em caracteres, do nome de um item recente.
const MAX_RECENT_NAME: usize = 120;
/// Extensões que nunca aparecem nem abrem por este widget: programas, scripts e atalhos que executam código.
const BLOCKED_EXTENSIONS: [&str; 29] = [
    "exe", "bat", "cmd", "com", "msi", "msp", "scr", "pif", "ps1", "psm1", "vbs", "vbe", "js", "jse", "wsf", "wsh", "hta", "cpl", "lnk", "reg",
    "jar", "url", "msc", "py", "pyw", "application", "appx", "msix", "appinstaller",
];

/// Item da lista de recentes mostrada pelo widget: só o nome e a hora, nunca o caminho.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentFile {
    /// Nome mostrado (o do atalho do Windows, sem o `.lnk`).
    pub name: String,
    /// Instante da última abertura, em milissegundos desde 1970.
    pub modified_ms: u64,
}

/// Pasta onde o Windows guarda os atalhos dos itens abertos recentemente (`%APPDATA%\Microsoft\Windows\Recent`).
fn recent_dir() -> Option<PathBuf> {
    let base = std::env::var_os("APPDATA")?;
    Some(PathBuf::from(base).join("Microsoft").join("Windows").join("Recent"))
}

/// Diz se o nome de um item recente é, na verdade, um endereço de protocolo do Windows (`ms-screenclip:...`,
/// `ms-gamingoverlay:...`), que o sistema grava em Recentes trocando `:` e `/` por `-`.
/// Esses itens não são arquivos do usuário e abri-los dispara ferramentas do sistema, então ficam de fora.
///
/// # Parâmetros
/// - `name`: nome do atalho, sem a extensão `.lnk`.
fn looks_like_protocol_link(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    // O esquema vem antes do primeiro "--": começa com letra e só tem letras minúsculas, números, `+`, `.` e `-`.
    let Some((scheme, _)) = lower.split_once("--") else { return false };
    scheme.starts_with(|c: char| c.is_ascii_lowercase()) && scheme.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, '+' | '.' | '-'))
}

/// Diz se `name` pode ser mostrado e aberto: sem separadores de caminho, `:` ou caracteres de controle,
/// dentro do limite e sem extensão de programa ou script.
/// `name` vem de uma janela de widgets e não é confiável.
fn recent_name_is_acceptable(name: &str) -> bool {
    if name.is_empty() || name.chars().count() > MAX_RECENT_NAME || looks_like_protocol_link(name) {
        return false;
    }
    if name.chars().any(|c| c.is_control() || matches!(c, '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|')) {
        return false;
    }
    // Só a parte depois do último ponto conta como extensão; nomes sem ponto (pastas) passam.
    match name.rsplit_once('.') {
        Some((_, extension)) => !BLOCKED_EXTENSIONS.contains(&extension.trim().to_ascii_lowercase().as_str()),
        None => true,
    }
}

/// Lista os itens abertos mais recentemente, do mais novo para o mais antigo.
///
/// # Retorno
/// Até `MAX_RECENT` itens aceitáveis; lista vazia se a pasta do Windows não puder ser lida.
pub(crate) fn list_recent() -> Vec<RecentFile> {
    let Some(dir) = recent_dir() else { return Vec::new() };
    let Ok(entries) = std::fs::read_dir(dir) else { return Vec::new() };
    let mut items: Vec<RecentFile> = Vec::new();
    // Percorre os atalhos da pasta, guardando só os de arquivo `.lnk` com nome aceitável.
    for entry in entries.flatten() {
        let path = entry.path();
        let is_lnk = path.extension().is_some_and(|extension| extension.eq_ignore_ascii_case("lnk"));
        let Some(name) = path.file_stem().and_then(|stem| stem.to_str()) else { continue };
        if !is_lnk || !recent_name_is_acceptable(name) {
            continue;
        }
        let Ok(metadata) = entry.metadata() else { continue };
        if !metadata.is_file() {
            continue;
        }
        let modified_ms = metadata
            .modified()
            .ok()
            .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
            .map_or(0, |elapsed| u64::try_from(elapsed.as_millis()).unwrap_or(0));
        items.push(RecentFile { name: name.to_string(), modified_ms });
    }
    items.sort_by(|a, b| b.modified_ms.cmp(&a.modified_ms));
    items.truncate(MAX_RECENT);
    items
}

/// Abre o item recente chamado `name`, como se o usuário o escolhesse em Itens recentes do Explorer.
///
/// # Parâmetros
/// - `name`: nome mostrado pelo widget; é conferido de novo e procurado na pasta Recent do Windows.
///
/// # Retorno
/// `Ok(())` se o Windows aceitou abrir; senão, uma frase para mostrar ao usuário.
pub(crate) fn open_recent(name: &str) -> Result<(), String> {
    if !recent_name_is_acceptable(name) {
        return Err("Item recente inválido.".into());
    }
    let dir = recent_dir().ok_or("Pasta de recentes indisponível.")?;
    let shortcut = dir.join(format!("{name}.lnk"));
    // O atalho precisa ser um arquivo comum que já exista na pasta Recent; links simbólicos ficam de fora.
    let is_plain_file = std::fs::symlink_metadata(&shortcut).is_ok_and(|metadata| metadata.is_file());
    if !is_plain_file {
        return Err("Esse item não está mais nos recentes.".into());
    }
    let target: Vec<u16> = shortcut.to_string_lossy().encode_utf16().chain([0]).collect();
    // SAFETY: `target` termina em NUL e vive até o fim da chamada síncrona.
    let handle = unsafe { ShellExecuteW(null_mut(), null(), target.as_ptr(), null(), null(), SW_SHOWNORMAL) };
    if handle as isize <= 32 {
        return Err("O Windows não conseguiu abrir o item.".into());
    }
    Ok(())
}

/// Extensões de imagem que o widget Capturas de tela mostra e abre; qualquer outra coisa fica de fora.
const IMAGE_EXTENSIONS: [&str; 6] = ["png", "jpg", "jpeg", "bmp", "gif", "webp"];

/// Pasta onde o Windows salva as capturas de tela (`Imagens\Screenshots`, também na versão do OneDrive).
fn screenshots_dir() -> Option<PathBuf> {
    let mut bases: Vec<PathBuf> = Vec::new();
    if let Some(home) = std::env::var_os("USERPROFILE") {
        bases.push(PathBuf::from(home));
    }
    if let Some(onedrive) = std::env::var_os("OneDrive") {
        bases.push(PathBuf::from(onedrive));
    }
    // Usa a primeira das duas que já tem a pasta de capturas.
    bases.into_iter().map(|base| base.join("Pictures").join("Screenshots")).find(|dir| dir.is_dir())
}

/// Diz se `name` é o nome de um arquivo de imagem aceitável: sem separadores, `:` ou caracteres de controle,
/// dentro do limite e com extensão de imagem conhecida.
/// `name` vem de uma janela de widgets e não é confiável.
fn shot_name_is_acceptable(name: &str) -> bool {
    if name.is_empty() || name.chars().count() > MAX_RECENT_NAME {
        return false;
    }
    if name.chars().any(|c| c.is_control() || matches!(c, '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|')) {
        return false;
    }
    name.rsplit_once('.').is_some_and(|(_, extension)| IMAGE_EXTENSIONS.contains(&extension.trim().to_ascii_lowercase().as_str()))
}

/// Lista as capturas de tela mais recentes (só nome e hora), da mais nova para a mais antiga.
///
/// # Retorno
/// Até `MAX_RECENT` imagens; lista vazia se a pasta de capturas não existir ou não puder ser lida.
pub(crate) fn list_shots() -> Vec<RecentFile> {
    let Some(dir) = screenshots_dir() else { return Vec::new() };
    let Ok(entries) = std::fs::read_dir(dir) else { return Vec::new() };
    let mut items: Vec<RecentFile> = Vec::new();
    // Percorre os arquivos da pasta, guardando só imagens comuns com nome aceitável.
    for entry in entries.flatten() {
        let Some(name) = entry.file_name().to_str().map(str::to_owned) else { continue };
        if !shot_name_is_acceptable(&name) {
            continue;
        }
        let Ok(metadata) = entry.metadata() else { continue };
        if !metadata.is_file() {
            continue;
        }
        let modified_ms = metadata
            .modified()
            .ok()
            .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
            .map_or(0, |elapsed| u64::try_from(elapsed.as_millis()).unwrap_or(0));
        items.push(RecentFile { name, modified_ms });
    }
    items.sort_by(|a, b| b.modified_ms.cmp(&a.modified_ms));
    items.truncate(MAX_RECENT);
    items
}

/// Abre no visualizador padrão a captura chamada `name`.
///
/// # Parâmetros
/// - `name`: nome do arquivo como listado pelo Core; é conferido de novo e procurado na pasta de capturas.
///
/// # Retorno
/// `Ok(())` se o Windows aceitou abrir; senão, uma frase para mostrar ao usuário.
pub(crate) fn open_shot(name: &str) -> Result<(), String> {
    if !shot_name_is_acceptable(name) {
        return Err("Captura inválida.".into());
    }
    let dir = screenshots_dir().ok_or("Pasta de capturas não encontrada.")?;
    let file = dir.join(name);
    // Precisa ser um arquivo comum dentro da pasta de capturas; links simbólicos ficam de fora.
    let is_plain_file = std::fs::symlink_metadata(&file).is_ok_and(|metadata| metadata.is_file());
    if !is_plain_file {
        return Err("Essa captura não existe mais.".into());
    }
    let target: Vec<u16> = file.to_string_lossy().encode_utf16().chain([0]).collect();
    // SAFETY: `target` termina em NUL e vive até o fim da chamada síncrona.
    let handle = unsafe { ShellExecuteW(null_mut(), null(), target.as_ptr(), null(), null(), SW_SHOWNORMAL) };
    if handle as isize <= 32 {
        return Err("O Windows não conseguiu abrir a captura.".into());
    }
    Ok(())
}

/// Abre a ferramenta de recorte do Windows (o mesmo que Win + Shift + S). O endereço é fixo, não vem da janela.
///
/// # Retorno
/// `Ok(())` se o Windows aceitou abrir; senão, uma frase para mostrar ao usuário.
pub(crate) fn start_capture() -> Result<(), String> {
    let target: Vec<u16> = "ms-screenclip:".encode_utf16().chain([0]).collect();
    // SAFETY: `target` termina em NUL e vive até o fim da chamada síncrona.
    let handle = unsafe { ShellExecuteW(null_mut(), null(), target.as_ptr(), null(), null(), SW_SHOWNORMAL) };
    if handle as isize <= 32 {
        return Err("O Windows não conseguiu abrir a ferramenta de recorte.".into());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    #[test]
    fn protocol_links_are_not_recent_files() {
        for name in ["ms-screenclip---source=HotKey (66)", "ms-gamingoverlay---", "ms-gamingoverlay--startuptips-TitleId=2076", "MS-Settings--"] {
            assert!(super::looks_like_protocol_link(name), "{name}");
            assert!(!super::recent_name_is_acceptable(name), "{name}");
        }
        for name in ["Quadrilogia - Piratas do Caribe", "02 - O Baú da Morte", "Downloads", "Orçamento 2027", "relatório--final"] {
            assert!(!super::looks_like_protocol_link(name), "{name}");
        }
    }

    use super::*;

    #[test]
    fn saved_links_open_only_what_the_widget_keeps() {
        let one = r##"{"id":"app-1f","label":"Word","color":"#112233","open":"Microsoft.Office.WINWORD.EXE.15"}"##;
        assert_eq!(saved_link(one, "app-1f"), Some(LinkTarget::App("Microsoft.Office.WINWORD.EXE.15".into())));
        assert_eq!(saved_link(one, "app-2f"), None);
        let list = r#"{"items":[{"id":"vscode","label":"VS Code"},{"id":"web-9","open":"https://github.com/tokibi"},{"id":"web-8","open":"http://a.com"},{"id":"app-7","open":"https://a.com"}]}"#;
        assert_eq!(saved_link(list, "web-9"), Some(LinkTarget::Site("https://github.com/tokibi".into())));
        // Só `https`, nunca um endereço no lugar de um programa, e atalhos do Painel não abrem por aqui.
        for id in ["web-8", "app-7", "vscode"] {
            assert_eq!(saved_link(list, id), None, "{id}");
        }
        assert!(is_saved_link("app-1f") && is_saved_link("web-9") && !is_saved_link("vscode"));
    }

    #[test]
    fn colors_must_be_exactly_seven_chars_hex() {
        assert!(color_is_valid("#A1b2C3"));
        assert!(!color_is_valid("A1B2C3"));
        assert!(!color_is_valid("#A1B2C"));
        assert!(!color_is_valid("#A1B2C3D"));
        assert!(!color_is_valid("#GGGGGG"));
        assert!(!color_is_valid("#12345é"));
        assert!(!color_is_valid("rm -rf"));
    }

    #[test]
    fn shelf_files_must_be_local_and_not_programs() {
        let config = r#"{"items":[{"path":"C:\\Docs\\Relatorio.pdf"},{"path":"C:\\Tools\\setup.exe"},{"path":"C:\\Docs\\sem_extensao"},{"path":"relativo.pdf"},{"path":"C:\\a\\..\\b.pdf"}]}"#;
        assert_eq!(shelf_file_at(config, 0).as_deref(), Ok("C:\\Docs\\Relatorio.pdf"));
        assert!(shelf_file_at(config, 1).is_err());
        assert!(shelf_file_at(config, 2).is_err());
        assert!(shelf_file_at(config, 3).is_err());
        assert!(shelf_file_at(config, 4).is_err());
        assert!(shelf_file_at(config, 5).is_err());
        assert!(shelf_file_at("não é json", 0).is_err());
    }

    #[test]
    fn screenshot_names_must_be_plain_image_files() {
        assert!(shot_name_is_acceptable("Captura de tela 2026-12-18.png"));
        assert!(shot_name_is_acceptable("foto.JPG"));
        assert!(!shot_name_is_acceptable(""));
        assert!(!shot_name_is_acceptable("..\\x.png"));
        assert!(!shot_name_is_acceptable("a/b.png"));
        assert!(!shot_name_is_acceptable("virus.exe"));
        assert!(!shot_name_is_acceptable("sem-extensao"));
        assert!(!shot_name_is_acceptable("imagem.png.exe"));
        assert!(!shot_name_is_acceptable(&format!("{}.png", "a".repeat(MAX_RECENT_NAME))));
    }

    #[test]
    fn only_emojis_are_accepted_for_the_clipboard() {
        assert!(emoji_is_acceptable("😀"));
        assert!(emoji_is_acceptable("❤️"));
        assert!(emoji_is_acceptable("👨‍👩‍👧"));
        assert!(emoji_is_acceptable("1️⃣"));
        assert!(emoji_is_acceptable("🇧🇷"));
        assert!(!emoji_is_acceptable(""));
        assert!(!emoji_is_acceptable("abc"));
        assert!(!emoji_is_acceptable("123"));
        assert!(!emoji_is_acceptable("rm -rf"));
        assert!(!emoji_is_acceptable("😀😀😀😀😀😀😀😀😀"));
    }

    #[test]
    fn emoji_is_read_from_the_stored_config_by_position() {
        let config = r#"{"items":["😀","abc","👍"]}"#;
        assert_eq!(emoji_at(config, 2).as_deref(), Ok("👍"));
        assert!(emoji_at(config, 1).is_err());
        assert!(emoji_at(config, 3).is_err());
        assert!(emoji_at("não é json", 0).is_err());
    }

    #[test]
    fn recent_names_reject_paths_and_programs() {
        assert!(recent_name_is_acceptable("Relatório.pdf"));
        assert!(recent_name_is_acceptable("Projetos"));
        assert!(!recent_name_is_acceptable(""));
        assert!(!recent_name_is_acceptable("..\\x.pdf"));
        assert!(!recent_name_is_acceptable("a/b.pdf"));
        assert!(!recent_name_is_acceptable("C:x.pdf"));
        assert!(!recent_name_is_acceptable("setup.EXE"));
        assert!(!recent_name_is_acceptable("script.ps1"));
        assert!(!recent_name_is_acceptable(&"a".repeat(MAX_RECENT_NAME + 1)));
    }

    #[test]
    fn folder_paths_must_be_local_absolute_and_plain() {
        assert!(folder_path_is_acceptable("C:\\Projetos"));
        assert!(folder_path_is_acceptable("H:/.Projetos/tokibi"));
        assert!(!folder_path_is_acceptable("\\\\servidor\\pasta"));
        assert!(!folder_path_is_acceptable("Projetos"));
        assert!(!folder_path_is_acceptable("C:\\Projetos\\..\\Windows"));
        assert!(!folder_path_is_acceptable("C:\\a\nb"));
        assert!(!folder_path_is_acceptable(&format!("C:\\{}", "a".repeat(MAX_PATH_CHARS))));
    }

    #[test]
    fn folder_is_read_from_the_stored_config_by_position() {
        let config = r#"{"items":[{"name":"A","path":"C:\\um"},{"name":"B","path":"C:\\dois"},{"name":"C","path":"relativo"}]}"#;
        assert_eq!(folder_at(config, 1).as_deref(), Ok("C:\\dois"));
        assert!(folder_at(config, 2).is_err());
        assert!(folder_at(config, 3).is_err());
        assert!(folder_at("não é json", 0).is_err());
    }
}
