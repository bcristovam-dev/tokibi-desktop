//! Nível de bateria dos aparelhos Bluetooth conectados, lido das propriedades que o Windows guarda por dispositivo.
//!
//! Usa somente consultas do Configuration Manager (`cfgmgr32`), sem abrir o aparelho nem enviar comandos a ele.
//! Mouses e controles ligados por receptor USB próprio não publicam essa propriedade e ficam fora da lista.

use std::ffi::c_void;
use tokibi_contracts::gadgets_hub::GadgetsDeviceBatteryV1;
use tokibi_core::gadgets_hub::sanitize_plain_text;

/// Chave de propriedade de dispositivo (`DEVPROPKEY`): GUID em bytes do Windows e número da propriedade.
#[repr(C)]
struct DevPropKey {
    data1: u32,
    data2: u16,
    data3: u16,
    data4: [u8; 8],
    pid: u32,
}

/// `DEVPKEY_Bluetooth_Battery`, um byte de 0 a 100.
const BATTERY_KEY: DevPropKey = DevPropKey {
    data1: 0x104e_a319,
    data2: 0x6ee2,
    data3: 0x4701,
    data4: [0xbd, 0x47, 0x8d, 0xdb, 0xf4, 0x25, 0xbb, 0xe5],
    pid: 2,
};

/// `DEVPKEY_Device_IsConnected`, um booleano. Aparelhos pareados e desligados continuam listados sem ela.
const CONNECTED_KEY: DevPropKey = DevPropKey {
    data1: 0x83da_6326,
    data2: 0x97a6,
    data3: 0x4088,
    data4: [0x94, 0x53, 0xa1, 0x92, 0x3f, 0x57, 0x3b, 0x29],
    pid: 15,
};

/// `DEVPKEY_Device_FriendlyName`, texto UTF-16.
const NAME_KEY: DevPropKey = DevPropKey {
    data1: 0xa45c_254e,
    data2: 0xdf1c,
    data3: 0x4efd,
    data4: [0x80, 0x20, 0x67, 0xd1, 0x46, 0xa8, 0x50, 0xe0],
    pid: 14,
};

const PROP_TYPE_BYTE: u32 = 0x03;
const PROP_TYPE_BOOLEAN: u32 = 0x11;
const PROP_TYPE_STRING: u32 = 0x12;
const FILTER_ENUMERATOR: u32 = 0x1;
const FILTER_PRESENT: u32 = 0x100;

/// Quantidade máxima de aparelhos enviada às telas.
const MAX_DEVICES: usize = 8;

/// Limite do texto com os IDs de um barramento, em unidades UTF-16.
const MAX_ID_LIST: u32 = 262_144;

#[link(name = "cfgmgr32")]
unsafe extern "system" {
    fn CM_Get_Device_ID_List_SizeW(len: *mut u32, filter: *const u16, flags: u32) -> u32;
    fn CM_Get_Device_ID_ListW(filter: *const u16, buffer: *mut u16, len: u32, flags: u32) -> u32;
    fn CM_Locate_DevNodeW(node: *mut u32, id: *const u16, flags: u32) -> u32;
    fn CM_Get_DevNode_PropertyW(
        node: u32,
        key: *const DevPropKey,
        kind: *mut u32,
        buffer: *mut c_void,
        size: *mut u32,
        flags: u32,
    ) -> u32;
}

/// Lê uma propriedade de `node`. Devolve `None` quando ela não existe ou tem outro tipo.
fn read_property(node: u32, key: &DevPropKey, expected: u32) -> Option<Vec<u8>> {
    let mut buffer = [0u8; 512];
    let mut size = buffer.len() as u32;
    let mut kind = 0u32;
    // SAFETY: os ponteiros apontam para variáveis locais e `size` informa a capacidade real do buffer.
    let status = unsafe {
        CM_Get_DevNode_PropertyW(node, key, &mut kind, buffer.as_mut_ptr().cast(), &mut size, 0)
    };
    (status == 0 && kind == expected).then(|| buffer[..(size as usize).min(buffer.len())].to_vec())
}

/// IDs dos dispositivos presentes em um barramento do Windows.
fn device_ids(enumerator: &str) -> Vec<Vec<u16>> {
    let filter: Vec<u16> = enumerator.encode_utf16().chain(std::iter::once(0)).collect();
    let flags = FILTER_ENUMERATOR | FILTER_PRESENT;
    let mut len = 0u32;
    // SAFETY: `filter` termina em NUL e `len` vive durante a chamada.
    if unsafe { CM_Get_Device_ID_List_SizeW(&mut len, filter.as_ptr(), flags) } != 0 || !(2..=MAX_ID_LIST).contains(&len) {
        return Vec::new();
    }
    let mut buffer = vec![0u16; len as usize];
    // SAFETY: `buffer` tem exatamente `len` unidades. O Windows separa os IDs por NUL.
    if unsafe { CM_Get_Device_ID_ListW(filter.as_ptr(), buffer.as_mut_ptr(), len, flags) } != 0 {
        return Vec::new();
    }
    buffer
        .split(|unit| *unit == 0)
        .filter(|id| !id.is_empty())
        .map(|id| id.iter().copied().chain(std::iter::once(0)).collect())
        .collect()
}

/// Remove do nome o serviço Bluetooth que o Windows acrescenta (`Fone Hands-Free AG`).
fn device_name(raw: &str) -> String {
    let lower = raw.to_ascii_lowercase();
    let end = [" hands-free", " avrcp", " stereo"]
        .iter()
        .filter_map(|suffix| lower.find(suffix))
        .min()
        .unwrap_or(raw.len());
    sanitize_plain_text(&raw[..end], 32)
}

/// Lista os aparelhos Bluetooth conectados que informam bateria, sem repetir o mesmo nome.
pub(crate) fn read_device_batteries() -> Vec<GadgetsDeviceBatteryV1> {
    let mut found: Vec<GadgetsDeviceBatteryV1> = Vec::new();
    for enumerator in ["BTHENUM", "BTHLE", "BTHLEDEVICE"] {
        for id in device_ids(enumerator) {
            let mut node = 0u32;
            // SAFETY: `id` termina em NUL e `node` recebe o identificador do dispositivo.
            if unsafe { CM_Locate_DevNodeW(&mut node, id.as_ptr(), 0) } != 0 {
                continue;
            }
            let Some(percent) = read_property(node, &BATTERY_KEY, PROP_TYPE_BYTE).and_then(|v| v.first().copied()) else {
                continue;
            };
            let disconnected = read_property(node, &CONNECTED_KEY, PROP_TYPE_BOOLEAN).is_some_and(|v| v.first() == Some(&0));
            if percent > 100 || disconnected {
                continue;
            }
            let name = read_property(node, &NAME_KEY, PROP_TYPE_STRING).map_or_else(String::new, |bytes| {
                let units: Vec<u16> = bytes
                    .chunks_exact(2)
                    .map(|pair| u16::from_le_bytes([pair[0], pair[1]]))
                    .take_while(|unit| *unit != 0)
                    .collect();
                device_name(&String::from_utf16_lossy(&units))
            });
            if name.is_empty() || found.iter().any(|item| item.name == name) {
                continue;
            }
            found.push(GadgetsDeviceBatteryV1 { name, percent });
            if found.len() >= MAX_DEVICES {
                return found;
            }
        }
    }
    found
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nome_do_aparelho_sai_sem_o_servico_bluetooth() {
        assert_eq!(device_name("WH-1000XM4 Hands-Free AG"), "WH-1000XM4");
        assert_eq!(device_name("MX Master 3"), "MX Master 3");
        // A leitura precisa terminar sem falhar mesmo em um PC sem Bluetooth.
        assert!(read_device_batteries().len() <= MAX_DEVICES);
    }
}
