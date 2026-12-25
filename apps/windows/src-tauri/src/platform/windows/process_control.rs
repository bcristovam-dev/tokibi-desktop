//! Fechamento de um aplicativo pelo cartão Processos.
//!
//! O nome já chega conferido: precisa estar na lista enviada às telas e fora dos processos protegidos.

use windows::Win32::Foundation::{CloseHandle, HANDLE, HWND, LPARAM, WPARAM};
use windows::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW, TH32CS_SNAPPROCESS,
};
use windows::Win32::System::Threading::{OpenProcess, PROCESS_TERMINATE, TerminateProcess};
use windows::Win32::UI::WindowsAndMessaging::{EnumWindows, GetWindowThreadProcessId, IsWindowVisible, PostMessageW, WM_CLOSE};

/// Fecha o identificador ao sair do escopo.
struct Handle(HANDLE);

impl Drop for Handle {
    fn drop(&mut self) {
        // SAFETY: identificador válido e pertencente a este guarda.
        let _ = unsafe { CloseHandle(self.0) };
    }
}

/// Processos em execução com o executável `name`, sem o próprio Tokibi.
fn pids_of(name: &str) -> Result<Vec<u32>, &'static str> {
    // SAFETY: fotografia somente leitura da lista de processos.
    let list = Handle(unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) }.map_err(|_| "process_list_failed")?);
    let mut entry = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
    let mut pids = Vec::new();
    // SAFETY: `entry.dwSize` foi preenchido como a API exige.
    let mut more = unsafe { Process32FirstW(list.0, &mut entry) }.is_ok();
    while more {
        let end = entry.szExeFile.iter().position(|unit| *unit == 0).unwrap_or(entry.szExeFile.len());
        let found = String::from_utf16_lossy(&entry.szExeFile[..end]);
        if found.eq_ignore_ascii_case(name) && entry.th32ProcessID > 4 && entry.th32ProcessID != std::process::id() {
            pids.push(entry.th32ProcessID);
        }
        // SAFETY: a mesma estrutura e a mesma fotografia da primeira leitura.
        more = unsafe { Process32NextW(list.0, &mut entry) }.is_ok();
    }
    Ok(pids)
}

/// Janelas visíveis dos processos em `pids`.
struct Search {
    pids: Vec<u32>,
    windows: Vec<HWND>,
}

extern "system" fn collect(window: HWND, search: LPARAM) -> windows::core::BOOL {
    // SAFETY: `search` aponta para a estrutura local de `close_app`, viva até o fim de `EnumWindows`.
    let search = unsafe { &mut *(search.0 as *mut Search) };
    let mut pid = 0_u32;
    // SAFETY: consultas de leitura à janela informada pelo Windows.
    unsafe {
        GetWindowThreadProcessId(window, Some(&mut pid));
        if search.pids.contains(&pid) && IsWindowVisible(window).as_bool() {
            search.windows.push(window);
        }
    }
    windows::core::BOOL(1)
}

/// Pede que o aplicativo feche, como o botão X. Ele ainda pode perguntar se deve salvar.
pub(crate) fn close_app(name: &str) -> Result<&'static str, &'static str> {
    let mut search = Search { pids: pids_of(name)?, windows: Vec::new() };
    if search.pids.is_empty() {
        return Err("process_missing");
    }
    // SAFETY: `search` vive na pilha durante toda a enumeração.
    let _ = unsafe { EnumWindows(Some(collect), LPARAM((&mut search as *mut Search) as isize)) };
    if search.windows.is_empty() {
        return Err("process_without_window");
    }
    for window in search.windows {
        // SAFETY: a mensagem é assíncrona e não carrega ponteiros.
        let _ = unsafe { PostMessageW(Some(window), WM_CLOSE, WPARAM(0), LPARAM(0)) };
    }
    Ok("Pedido para fechar enviado")
}

/// Encerra na hora todas as instâncias. O que não foi salvo se perde.
pub(crate) fn end_app(name: &str) -> Result<&'static str, &'static str> {
    let pids = pids_of(name)?;
    if pids.is_empty() {
        return Err("process_missing");
    }
    let mut ended = 0_usize;
    for pid in pids {
        // SAFETY: acesso limitado ao encerramento, com o identificador fechado pelo guarda.
        let Ok(process) = (unsafe { OpenProcess(PROCESS_TERMINATE, false, pid) }) else {
            continue;
        };
        let process = Handle(process);
        // SAFETY: identificador aberto acima com a permissão de encerrar.
        ended += usize::from(unsafe { TerminateProcess(process.0, 1) }.is_ok());
    }
    if ended > 0 { Ok("Processo encerrado") } else { Err("process_denied") }
}
