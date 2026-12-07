//! Utilitários compartilhados de tempo local, validação de janela IPC e higienização de miniaturas usados pelo Gadgets Hub.

use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{WebviewWindow, Wry};

/// Limite em bytes ASCII para miniaturas de capa em `data:image/*;base64,...` (cobre capas JPEG da extensão até ~22 KB e ícones PNG).
const MAX_ARTWORK_DATA_URL_BYTES: usize = 24_576;
/// Limite em bytes ASCII para ícones PNG compactos de processos exibidos na lista local.
const MAX_PROCESS_ICON_DATA_URL_BYTES: usize = 6_144;

/// Garante que apenas a janela principal autorizada (`main`) invoque comandos de configuração do Hub.
///
/// # Parâmetros
/// - `window`: janela WebView2 de origem da chamada IPC (emprestada somente leitura).
/// - `allow_dock`: reservado para compatibilidade com superfícies auxiliares quando existirem.
///
/// # Retorno
/// `Ok(())` se a origem pertencer à janela principal; erro nomeado caso contrário.
pub(crate) fn require_allowed_window(
    window: &WebviewWindow<Wry>,
    allow_dock: bool,
) -> Result<(), String> {
    let label = window.label();
    if label == "main" || (allow_dock && (label == "tokibi-top-notch" || label == "dock")) {
        Ok(())
    } else {
        Err("gadgets_window_origin_denied".to_owned())
    }
}

/// Retorna o instante UNIX atual em segundos completos.
///
/// # Retorno
/// Segundos desde `1970-01-01T00:00:00Z` limitados a `i64::MAX`, ou `0` se o relógio preceder a época UNIX.
pub(crate) fn current_unix_epoch_seconds() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|elapsed| elapsed.as_secs().min(i64::MAX as u64) as i64)
        .unwrap_or(0)
}

/// Retorna `(data_local_YYYY_MM_DD, hora_local_HH_MM)` usando o fuso local do sistema Windows.
///
/// # Retorno
/// Tupla com a data e hora formatadas no fuso horário atual do computador.
pub(crate) fn current_local_date_and_time() -> (String, String) {
    #[cfg(windows)]
    {
        use windows::Win32::System::SystemInformation::GetLocalTime;
        // SAFETY: `GetLocalTime` apenas consulta o relógio local e grava em `SYSTEMTIME` na stack.
        let local = unsafe { GetLocalTime() };
        return (
            format!("{:04}-{:02}-{:02}", local.wYear, local.wMonth, local.wDay),
            format!("{:02}:{:02}", local.wHour, local.wMinute),
        );
    }
    #[cfg(not(windows))]
    {
        let secs = current_unix_epoch_seconds().max(0);
        let day_secs = secs % 86_400;
        let hour = day_secs / 3_600;
        let min = (day_secs % 3_600) / 60;
        let z = (secs / 86_400) + 719_468;
        let era = z / 146_097;
        let doe = z - era * 146_097;
        let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
        let y = yoe + era * 400;
        let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
        let mp = (5 * doy + 2) / 153;
        let d = doy - (153 * mp + 2) / 5 + 1;
        let m = mp + if mp < 10 { 3 } else { -9 };
        let year = y + if m <= 2 { 1 } else { 0 };
        (
            format!("{year:04}-{m:02}-{d:02}"),
            format!("{hour:02}:{min:02}"),
        )
    }
}

/// Valida se uma miniatura Base64 informada é uma imagem JPEG ou PNG dentro do limite seguro.
///
/// # Parâmetros
/// - `raw`: URL `data:image/...;base64,...` opcional lida de snapshot ou metadados de mídia.
///
/// # Retorno
/// `Some(url)` apenas quando cabeçalho e payload Base64 forem válidos e limitados a `MAX_ARTWORK_DATA_URL_BYTES`.
pub(crate) fn sanitize_artwork_data_url(raw: Option<&str>) -> Option<String> {
    let text = raw?;
    if text.len() > MAX_ARTWORK_DATA_URL_BYTES {
        return None;
    }
    let encoded = text
        .strip_prefix("data:image/jpeg;base64,")
        .or_else(|| text.strip_prefix("data:image/png;base64,"))?;
    if encoded.is_empty()
        || !encoded
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'+' | b'/' | b'='))
    {
        return None;
    }
    Some(text.to_owned())
}

/// Valida ícone PNG de processo codificado estritamente em `data:image/png;base64,...` dentro do teto de bytes.
///
/// # Parâmetros
/// - `raw`: string `data:image/png;base64,...` opcional gerada pelo extrator de ícones Win32.
///
/// # Retorno
/// `Some(url)` válido quando respeitar o prefixo PNG e `MAX_PROCESS_ICON_DATA_URL_BYTES`.
pub(crate) fn sanitize_process_icon_data_url(raw: Option<&str>) -> Option<String> {
    let text = raw?;
    if text.len() > MAX_PROCESS_ICON_DATA_URL_BYTES {
        return None;
    }
    let encoded = text.strip_prefix("data:image/png;base64,")?;
    if encoded.is_empty()
        || !encoded
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'+' | b'/' | b'='))
    {
        return None;
    }
    Some(text.to_owned())
}
