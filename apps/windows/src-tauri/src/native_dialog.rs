//! Janela de arquivos do Windows, usada quando a pessoa precisa autorizar uma pasta ou um script.
//!
//! O caminho escolhido fica no host. A WebView só pede que a janela seja aberta.

use std::path::PathBuf;

/// Encerra o COM ao sair, se ele foi iniciado aqui.
#[cfg(windows)]
pub(crate) struct ComGuard(pub(crate) bool);

#[cfg(windows)]
impl Drop for ComGuard {
    fn drop(&mut self) {
        if self.0 {
            // SAFETY: emparelhado com um `CoInitializeEx` bem-sucedido nesta thread.
            unsafe { windows::Win32::System::Com::CoUninitialize() };
        }
    }
}

/// Mostra a janela para escolher um arquivo ou uma pasta.
///
/// # Parâmetros
/// - `owner`: janela do Tokibi, que fica bloqueada durante a escolha (entrada).
/// - `folder`: escolhe uma pasta em vez de um arquivo (entrada).
///
/// # Retorno
/// `None` se a pessoa cancelou.
pub(crate) fn pick_path(owner: isize, folder: bool) -> Result<Option<PathBuf>, &'static str> {
    pick_paths(owner, folder, false).map(|paths| paths.into_iter().next())
}

/// Mostra a janela em uma thread própria, porque ela exige um apartamento COM exclusivo.
///
/// # Parâmetros
/// - `owner`: janela do Tokibi, que fica bloqueada durante a escolha (entrada).
/// - `folder`: escolhe pastas em vez de arquivos (entrada).
/// - `multiple`: aceita mais de um item (entrada).
///
/// # Retorno
/// Os caminhos escolhidos; lista vazia se a pessoa cancelou.
#[cfg(windows)]
pub(crate) fn pick_paths(owner: isize, folder: bool, multiple: bool) -> Result<Vec<PathBuf>, &'static str> {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::System::Com::{
        CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, CoCreateInstance, CoInitializeEx, CoTaskMemFree,
    };
    use windows::Win32::UI::Shell::{
        FOS_ALLOWMULTISELECT, FOS_FORCEFILESYSTEM, FOS_NOCHANGEDIR, FOS_PICKFOLDERS, FileOpenDialog, IFileOpenDialog, SIGDN_FILESYSPATH,
    };

    const FAILED: &str = "native_dialog_failed";
    let show = move || -> Result<Vec<PathBuf>, &'static str> {
        // SAFETY: a thread é nova, e o `ComGuard` desfaz a inicialização depois que o diálogo é liberado.
        let _com = ComGuard(unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) }.is_ok());
        // SAFETY: chamadas COM na thread que criou o objeto. `owner` é a janela principal, viva durante o comando.
        unsafe {
            let dialog: IFileOpenDialog = CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER).map_err(|_| FAILED)?;
            let mut flags = dialog.GetOptions().map_err(|_| FAILED)? | FOS_FORCEFILESYSTEM | FOS_NOCHANGEDIR;
            if folder {
                flags |= FOS_PICKFOLDERS;
            }
            if multiple {
                flags |= FOS_ALLOWMULTISELECT;
            }
            dialog.SetOptions(flags).map_err(|_| FAILED)?;
            if dialog.Show(Some(HWND(owner as *mut core::ffi::c_void))).is_err() {
                return Ok(Vec::new());
            }
            let chosen = dialog.GetResults().map_err(|_| FAILED)?;
            let count = chosen.GetCount().map_err(|_| FAILED)?;
            let mut paths = Vec::new();
            // Lê o caminho de cada item escolhido e devolve a memória que o Windows alocou para ele.
            for index in 0..count {
                let name = chosen
                    .GetItemAt(index)
                    .and_then(|item| item.GetDisplayName(SIGDN_FILESYSPATH))
                    .map_err(|_| FAILED)?;
                let path = name.to_string();
                CoTaskMemFree(Some(name.0 as *const core::ffi::c_void));
                paths.push(path.map(PathBuf::from).map_err(|_| "native_dialog_name_invalid")?);
            }
            Ok(paths)
        }
    };
    std::thread::spawn(show).join().map_err(|_| FAILED)?
}

#[cfg(not(windows))]
pub(crate) fn pick_paths(_owner: isize, _folder: bool, _multiple: bool) -> Result<Vec<PathBuf>, &'static str> {
    Err("native_dialog_unavailable")
}
