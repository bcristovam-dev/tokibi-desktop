//! Extrai o ícone instalado do aplicativo Windows em PNG compacto para o Notch e o widget da barra.

use std::{
    mem::size_of,
    path::Path,
    ptr::null_mut,
};

use base64::{engine::general_purpose::STANDARD, Engine as _};
use windows::{
    core::PCWSTR,
    Graphics::Imaging::{BitmapAlphaMode, BitmapEncoder, BitmapPixelFormat},
    Storage::Streams::{DataReader, InMemoryRandomAccessStream},
    Win32::{
        Foundation::SIZE,
        Graphics::Gdi::HBITMAP,
        UI::Shell::{
            IShellItemImageFactory, SHCreateItemFromParsingName, SIIGBF_ICONONLY,
            SIIGBF_RESIZETOFIT,
        },
    },
};
use windows_sys::Win32::Graphics::Gdi::{
    DeleteObject, GetDC, GetDIBits, GetObjectW, ReleaseDC, BITMAP, BITMAPINFO, BITMAPINFOHEADER,
    BI_RGB, DIB_RGB_COLORS, HBITMAP as SysHbitmap, HGDIOBJ,
};

const MAX_ICON_DATA_URL_LEN: usize = 8_192;
const PNG_DATA_URL_PREFIX: &str = "data:image/png;base64,";
const PREFERRED_EDGES: [i32; 2] = [32, 24];

/// Extrai o ícone do executável local (como `mpc-hc64.exe` ou `vlc.exe`) como data URL PNG.
///
/// # Parâmetros
/// - `exe_path`: caminho completo do executável já validado pelo processo em execução.
///
/// # Retorno
/// Data URL PNG de até 8.192 caracteres ou `None` quando o Shell não fornece um bitmap válido.
pub(crate) fn extract_exe_icon_data_url(exe_path: &str) -> Option<String> {
    if exe_path.is_empty() || !Path::new(exe_path).is_file() {
        return None;
    }
    extract_shell_icon_data_url(exe_path)
}

/// Extrai o ícone de um aplicativo instalado pelo `AppUserModelId` (ex.: `Microsoft.Media.Player`).
///
/// # Parâmetros
/// - `aumid`: identificador publicado pela sessão SMTC do Windows.
///
/// # Retorno
/// Data URL PNG de até 8.192 caracteres ou `None` quando o identificador é inválido ou não tem ícone.
pub(crate) fn extract_aumid_icon_data_url(aumid: &str) -> Option<String> {
    let clean = aumid.trim();
    if clean.is_empty() || clean.len() > 260 || clean.chars().any(char::is_control) {
        return None;
    }
    let apps_target = format!("shell:AppsFolder\\{clean}");
    if let Some(icon) = extract_shell_icon_data_url(&apps_target) {
        return Some(icon);
    }
    Path::new(clean)
        .is_file()
        .then(|| extract_shell_icon_data_url(clean))
        .flatten()
}

/// Consulta `IShellItemImageFactory` em 32 px (ou 24 px se o PNG exceder o limite) e converte para PNG.
///
/// # Parâmetros
/// - `parsing_name`: caminho de arquivo local ou URI `shell:AppsFolder\...`.
///
/// # Retorno
/// Data URL PNG dentro do limite do contrato da WebView ou `None` se falhar.
fn extract_shell_icon_data_url(parsing_name: &str) -> Option<String> {
    let wide: Vec<u16> = parsing_name.encode_utf16().chain([0]).collect();
    let factory: IShellItemImageFactory =
        unsafe { SHCreateItemFromParsingName(PCWSTR(wide.as_ptr()), None) }.ok()?;

    // Tenta primeiro 32×32 px e reduz para 24×24 px se o PNG em base64 ultrapassar 8 KiB.
    for edge in PREFERRED_EDGES {
        let hbitmap: HBITMAP = unsafe {
            factory.GetImage(
                SIZE { cx: edge, cy: edge },
                SIIGBF_ICONONLY | SIIGBF_RESIZETOFIT,
            )
        }
        .ok()?;
        let encoded = encode_hbitmap_to_png_data_url(hbitmap);
        if encoded.is_some() {
            return encoded;
        }
    }
    None
}

/// Lê os pixels BGRA de um `HBITMAP` do Shell, garante a liberação GDI e codifica em PNG.
///
/// # Parâmetros
/// - `hbitmap`: bitmap retornado por `IShellItemImageFactory::GetImage`; esta função sempre chama `DeleteObject`.
///
/// # Retorno
/// Data URL PNG de até 8.192 caracteres ou `None` se a leitura ou codificação falhar.
fn encode_hbitmap_to_png_data_url(hbitmap: HBITMAP) -> Option<String> {
    let sys_bitmap = hbitmap.0 as SysHbitmap;
    if sys_bitmap.is_null() {
        return None;
    }

    let extracted = read_bitmap_bgra(sys_bitmap);
    // Libera imediatamente o HBITMAP criado pelo Shell antes de codificar em WinRT.
    unsafe {
        DeleteObject(sys_bitmap as HGDIOBJ);
    }

    let (width, height, pixels) = extracted?;
    if !pixels.iter().any(|&byte| byte != 0) {
        return None;
    }
    encode_bgra_to_png_data_url(width, height, &pixels)
}

/// Extrai os pixels 32bpp BGRA em ordem de cima para baixo a partir de um `HBITMAP`.
///
/// # Parâmetros
/// - `hbitmap`: handle GDI válido somente durante a chamada síncrona.
///
/// # Retorno
/// Largura, altura e vetor BGRA pré-multiplicado (ou com alfa 255 para ícones opacos legados).
fn read_bitmap_bgra(hbitmap: SysHbitmap) -> Option<(u32, u32, Vec<u8>)> {
    let mut bitmap = BITMAP::default();
    let object_size =
        unsafe { GetObjectW(hbitmap as HGDIOBJ, size_of::<BITMAP>() as i32, (&mut bitmap as *mut BITMAP).cast()) };
    if object_size == 0 || bitmap.bmWidth <= 0 || bitmap.bmHeight <= 0 {
        return None;
    }
    let width = u32::try_from(bitmap.bmWidth).ok()?;
    let height = u32::try_from(bitmap.bmHeight).ok()?;
    if !(1..=128).contains(&width) || !(1..=128).contains(&height) {
        return None;
    }

    let mut info = BITMAPINFO {
        bmiHeader: BITMAPINFOHEADER {
            biSize: size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: width as i32,
            // Altura negativa gera linhas de cima para baixo, no mesmo sentido do PNG.
            biHeight: -(height as i32),
            biPlanes: 1,
            biBitCount: 32,
            biCompression: BI_RGB,
            ..Default::default()
        },
        ..Default::default()
    };

    let byte_len = (width as usize).checked_mul(height as usize)?.checked_mul(4)?;
    let mut pixels = vec![0u8; byte_len];
    let hdc = unsafe { GetDC(null_mut()) };
    if hdc.is_null() {
        return None;
    }
    let lines = unsafe {
        GetDIBits(
            hdc,
            hbitmap,
            0,
            height,
            pixels.as_mut_ptr().cast(),
            &mut info,
            DIB_RGB_COLORS,
        )
    };
    unsafe { ReleaseDC(null_mut(), hdc) };
    if lines == 0 {
        return None;
    }

    let has_alpha = pixels.chunks_exact(4).any(|pixel| pixel[3] != 0);
    if !has_alpha {
        // Ícones antigos de 24 bits chegam com canal alfa zerado; define opacidade cheia nos pixels.
        for pixel in pixels.chunks_exact_mut(4) {
            pixel[3] = 255;
        }
    }

    Some((width, height, pixels))
}

/// Codifica o buffer BGRA no stream PNG em memória e valida o limite de tamanho da WebView.
///
/// # Parâmetros
/// - `width`: largura em pixels do ícone extraído.
/// - `height`: altura em pixels do ícone extraído.
/// - `pixels`: buffer BGRA de `width * height * 4` bytes.
///
/// # Retorno
/// `Some(data_url)` dentro de `MAX_ICON_DATA_URL_LEN` ou `None`.
fn encode_bgra_to_png_data_url(width: u32, height: u32, pixels: &[u8]) -> Option<String> {
    let output = InMemoryRandomAccessStream::new().ok()?;
    let encoder = BitmapEncoder::CreateAsync(BitmapEncoder::PngEncoderId().ok()?, &output)
        .ok()?
        .join()
        .ok()?;
    encoder
        .SetPixelData(
            BitmapPixelFormat::Bgra8,
            BitmapAlphaMode::Premultiplied,
            width,
            height,
            96.0,
            96.0,
            pixels,
        )
        .ok()?;
    encoder.FlushAsync().ok()?.join().ok()?;

    let size = output.Size().ok()?;
    if size == 0 || size > MAX_ICON_DATA_URL_LEN as u64 {
        return None;
    }
    let input = output.GetInputStreamAt(0).ok()?;
    let reader = DataReader::CreateDataReader(&input).ok()?;
    reader.LoadAsync(size as u32).ok()?.join().ok()?;
    let mut bytes = vec![0u8; size as usize];
    reader.ReadBytes(&mut bytes).ok()?;

    let data_url = format!("{PNG_DATA_URL_PREFIX}{}", STANDARD.encode(bytes));
    (data_url.len() <= MAX_ICON_DATA_URL_LEN).then_some(data_url)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn encodes_small_bgra_buffer_into_png_data_url() {
        let mut pixels = vec![0u8; 16 * 16 * 4];
        // Preenche um quadrado central semitransparente para validar cabeçalho PNG e limite.
        for pixel in pixels.chunks_exact_mut(4) {
            pixel[0] = 200;
            pixel[1] = 140;
            pixel[2] = 40;
            pixel[3] = 255;
        }
        let url = encode_bgra_to_png_data_url(16, 16, &pixels);
        assert!(url.as_ref().is_some_and(|value| {
            value.starts_with(PNG_DATA_URL_PREFIX) && value.len() <= MAX_ICON_DATA_URL_LEN
        }));
    }

    #[test]
    fn rejects_control_chars_or_empty_aumid() {
        assert!(extract_aumid_icon_data_url("").is_none());
        assert!(extract_aumid_icon_data_url("bad\nid").is_none());
    }
}
