//! Abre as extensões do navegador padrão para carregar o complemento distribuído com o Tokibi.

use std::{
    ffi::OsString,
    os::windows::ffi::OsStringExt,
    path::{Path, PathBuf},
    process::Command,
    ptr::{null, null_mut},
};

use serde::Serialize;
use tauri::{AppHandle, Manager};
use windows_sys::Win32::UI::Shell::{
    AssocQueryStringW, ASSOCF_IS_PROTOCOL, ASSOCF_NOTRUNCATE, ASSOCSTR, ASSOCSTR_EXECUTABLE,
    ASSOCSTR_PROGID,
};

/// Indica se o seletor do navegador espera uma pasta ou o manifesto do complemento.
#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "lowercase")]
enum InstallMode {
    Chromium,
    Firefox,
    Manual,
}

/// Página interna conhecida e tipo de instalação oferecido pelo navegador.
struct Browser {
    name: &'static str,
    page: &'static str,
    mode: InstallMode,
}

/// Resultado que a tela usa para mostrar os passos e copiar a pasta ou o manifesto.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BrowserSetup {
    browser: Option<&'static str>,
    page: Option<&'static str>,
    mode: InstallMode,
    opened: bool,
    load_path: String,
}

/// Lê uma informação da associação HTTPS segundo as escolhas atuais do usuário no Windows.
///
/// # Parâmetros
/// - `property`: atributo retornado pelo Windows, como caminho executável ou identificador do registro.
fn https_association(property: ASSOCSTR) -> Option<OsString> {
    let https: Vec<u16> = "https".encode_utf16().chain(std::iter::once(0)).collect();
    let flags = ASSOCF_IS_PROTOCOL | ASSOCF_NOTRUNCATE;
    let mut length = 0;
    // A primeira chamada descobre o tamanho do buffer sem ler ou interpretar uma linha de comando.
    unsafe {
        AssocQueryStringW(flags, property, https.as_ptr(), null(), null_mut(), &mut length);
    };
    if !(2..=32_768).contains(&length) {
        return None;
    }
    let mut value = vec![0; length as usize];
    let status = unsafe {
        AssocQueryStringW(flags, property, https.as_ptr(), null(), value.as_mut_ptr(), &mut length)
    };
    if status != 0 {
        return None;
    }
    let end = value.iter().position(|unit| *unit == 0)?;
    (end > 0).then(|| OsString::from_wide(&value[..end]))
}

/// Seleciona uma página interna fixa para o executável retornado pelo Windows.
///
/// # Parâmetros
/// - `executable`: caminho absoluto do navegador associado ao protocolo HTTPS.
/// - `progid`: identificador da associação, usado para distinguir o lançador do Opera.
fn browser_extensions(executable: &Path, progid: &str) -> Option<Browser> {
    let stem = executable.file_stem()?.to_str()?.to_ascii_lowercase();
    let (name, page, mode) = match stem.as_str() {
        "brave" => ("Brave", "brave://extensions/", InstallMode::Chromium),
        "chrome" => ("Google Chrome", "chrome://extensions/", InstallMode::Chromium),
        "msedge" => ("Microsoft Edge", "edge://extensions/", InstallMode::Chromium),
        "chromium" => ("Chromium", "chrome://extensions/", InstallMode::Chromium),
        "vivaldi" => ("Vivaldi", "vivaldi://extensions/", InstallMode::Chromium),
        "opera" => ("Opera", "opera://extensions/", InstallMode::Chromium),
        "launcher" if progid.to_ascii_lowercase().starts_with("opera") =>
            ("Opera", "opera://extensions/", InstallMode::Chromium),
        "firefox" => ("Firefox", "about:debugging#/runtime/this-firefox", InstallMode::Firefox),
        "librewolf" => ("LibreWolf", "about:debugging#/runtime/this-firefox", InstallMode::Firefox),
        "waterfox" => ("Waterfox", "about:debugging#/runtime/this-firefox", InstallMode::Firefox),
        _ => return None,
    };
    Some(Browser { name, page, mode })
}

/// Localiza a pasta da extensão no pacote ou no checkout usado pelo app de desenvolvimento.
///
/// # Parâmetros
/// - `app`: acesso somente ao diretório de recursos do Tokibi Desktop.
fn extension_folder(app: &AppHandle) -> Option<PathBuf> {
    if let Ok(resources) = app.path().resource_dir() {
        let packaged = resources.join("TokibiBrowserExtension");
        if packaged.join("manifest.json").is_file() {
            return Some(packaged);
        }
    }
    #[cfg(debug_assertions)]
    {
        let development = Path::new(env!("CARGO_MANIFEST_DIR")).parent()?.join("browser-extension");
        if development.join("manifest.json").is_file() {
            return Some(development);
        }
    }
    None
}

/// Abre a página de extensões do navegador padrão e retorna o caminho que a pessoa deve selecionar.
///
/// # Parâmetros
/// - `app`: contexto que localiza os recursos empacotados, sem conteúdo vindo da WebView.
///
/// # Retorno
/// Instruções manuais se o navegador não for reconhecido ou se não abrir. Um pacote sem a extensão retorna erro.
pub(crate) fn open_extensions(app: &AppHandle) -> Result<BrowserSetup, String> {
    let folder = extension_folder(app)
        .ok_or_else(|| String::from("A pasta da extensão não foi encontrada nesta instalação do Tokibi."))?;
    let executable = https_association(ASSOCSTR_EXECUTABLE)
        .map(PathBuf::from)
        .filter(|path| path.is_absolute() && path.is_file());
    let progid = https_association(ASSOCSTR_PROGID).unwrap_or_default();
    let browser = executable.as_deref().and_then(|path| browser_extensions(path, &progid.to_string_lossy()));
    let opened = executable.as_ref().zip(browser.as_ref())
        .is_some_and(|(path, target)| Command::new(path).arg(target.page).spawn().is_ok());
    let mode = browser.as_ref().map_or(InstallMode::Manual, |target| target.mode);
    let selection = match mode {
        InstallMode::Firefox => folder.join("manifest.json"),
        InstallMode::Chromium | InstallMode::Manual => folder,
    };
    Ok(BrowserSetup {
        browser: browser.as_ref().map(|target| target.name),
        page: browser.map(|target| target.page),
        mode,
        opened,
        load_path: selection.to_string_lossy().into_owned(),
    })
}
