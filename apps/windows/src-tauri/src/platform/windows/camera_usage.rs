//! Indica se algum aplicativo está usando a câmera, pelo registro de privacidade que o Windows mantém.
//!
//! O Windows grava o início e o fim do uso de cada aplicativo. Fim zerado, com início preenchido, significa uso em andamento.
//! A leitura não abre a câmera nem identifica o aplicativo para as telas.

use std::ptr::{null, null_mut};

type RegistryKey = *mut core::ffi::c_void;

const CURRENT_USER: RegistryKey = 0x8000_0001_u32 as i32 as isize as RegistryKey;
const KEY_READ: u32 = 0x0002_0019;
const VALUE_IS_QWORD: u32 = 0x0000_0040;
const STORE: &str = "Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\webcam";

/// Quantidade máxima de aplicativos conferidos em cada grupo.
const MAX_APPS: u32 = 256;

#[link(name = "advapi32")]
unsafe extern "system" {
    fn RegOpenKeyExW(key: RegistryKey, path: *const u16, options: u32, access: u32, out: *mut RegistryKey) -> u32;
    fn RegEnumKeyExW(
        key: RegistryKey,
        index: u32,
        name: *mut u16,
        name_len: *mut u32,
        reserved: *const u32,
        class: *mut u16,
        class_len: *mut u32,
        written: *mut u64,
    ) -> u32;
    fn RegGetValueW(
        key: RegistryKey,
        path: *const u16,
        value: *const u16,
        flags: u32,
        kind: *mut u32,
        data: *mut core::ffi::c_void,
        size: *mut u32,
    ) -> u32;
    fn RegCloseKey(key: RegistryKey) -> u32;
}

/// Chave aberta para leitura, fechada ao sair do escopo.
struct OpenKey(RegistryKey);

impl Drop for OpenKey {
    fn drop(&mut self) {
        // SAFETY: a chave veio de `RegOpenKeyExW` e é fechada uma única vez.
        unsafe { RegCloseKey(self.0) };
    }
}

/// Converte `text` para UTF-16 terminado em NUL.
fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain(std::iter::once(0)).collect()
}

/// Abre `path` do usuário atual somente para leitura.
fn open(path: &str) -> Option<OpenKey> {
    let mut key: RegistryKey = null_mut();
    // SAFETY: o caminho termina em NUL e `key` vive durante a chamada.
    let status = unsafe { RegOpenKeyExW(CURRENT_USER, wide(path).as_ptr(), 0, KEY_READ, &mut key) };
    (status == 0 && !key.is_null()).then_some(OpenKey(key))
}

/// Lê o instante `value` da subchave `app`.
fn read_time(key: &OpenKey, app: &[u16], value: &str) -> Option<u64> {
    let mut data = 0u64;
    let mut size = 8u32;
    // SAFETY: `app` termina em NUL e `data` tem os 8 bytes informados em `size`.
    let status = unsafe {
        RegGetValueW(key.0, app.as_ptr(), wide(value).as_ptr(), VALUE_IS_QWORD, null_mut(), (&raw mut data).cast(), &mut size)
    };
    (status == 0).then_some(data)
}

/// Decide se o uso continua, a partir dos instantes de início e fim.
fn is_running(start: Option<u64>, stop: Option<u64>) -> bool {
    start.is_some_and(|at| at > 0) && stop == Some(0)
}

/// Informa se algum aplicativo de `path` está com a câmera aberta.
fn group_in_use(path: &str) -> bool {
    let Some(key) = open(path) else {
        return false;
    };
    for index in 0..MAX_APPS {
        let mut name = [0u16; 256];
        let mut len = name.len() as u32;
        // SAFETY: `name` tem a capacidade informada em `len`. Os parâmetros opcionais são nulos.
        let status = unsafe { RegEnumKeyExW(key.0, index, name.as_mut_ptr(), &mut len, null(), null_mut(), null_mut(), null_mut()) };
        if status != 0 {
            break;
        }
        let app = &name[..=(len as usize).min(name.len() - 1)];
        if is_running(read_time(&key, app, "LastUsedTimeStart"), read_time(&key, app, "LastUsedTimeStop")) {
            return true;
        }
    }
    false
}

/// Informa se a câmera está em uso por um aplicativo da Loja ou comum.
pub(crate) fn camera_in_use() -> bool {
    group_in_use(STORE) || group_in_use(&format!("{STORE}\\NonPackaged"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn uso_da_camera_exige_inicio_sem_fim() {
        assert!(is_running(Some(10), Some(0)));
        assert!(!is_running(Some(10), Some(20)));
        assert!(!is_running(Some(0), Some(0)));
        assert!(!is_running(None, None));
        // A leitura precisa terminar sem falhar em um PC sem câmera.
        let _ = camera_in_use();
    }
}
