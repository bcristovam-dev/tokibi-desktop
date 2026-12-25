//! Som deste PC enviado a um aparelho pareado que pediu para ouvir.
//!
//! Regras de segurança:
//! - a captura só existe durante um pedido autorizado por um cartão salvo com a permissão ligada;
//! - só a saída de som é capturada, nunca o microfone, e nada é gravado;
//! - no máximo dois aparelhos ouvem ao mesmo tempo, e as telas mostram quantos são.

use std::sync::atomic::{AtomicU32, Ordering};

const MAX_LISTENERS: u32 = 2;

static LISTENERS: AtomicU32 = AtomicU32::new(0);

/// Aparelhos que estão ouvindo agora.
pub(crate) fn listeners() -> u32 {
    LISTENERS.load(Ordering::SeqCst)
}

/// Lugar de um aparelho ouvinte, devolvido ao sair.
pub(crate) struct Seat(());

impl Seat {
    /// # Retorno
    /// `None` quando já há aparelhos demais.
    pub(crate) fn take() -> Option<Self> {
        // O lugar é criado antes da conferência: quando não cabe, sair do escopo já o devolve.
        let before = LISTENERS.fetch_add(1, Ordering::SeqCst);
        let seat = Self(());
        (before < MAX_LISTENERS).then_some(seat)
    }
}

impl Drop for Seat {
    fn drop(&mut self) {
        LISTENERS.fetch_sub(1, Ordering::SeqCst);
    }
}

/// Formato enviado: PCM de 16 bits.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct Quality {
    pub rate: u32,
    pub channels: u16,
}

impl Quality {
    /// # Parâmetros
    /// - `light`: usa um quarto da rede, em mono (entrada).
    pub(crate) fn new(light: bool) -> Self {
        if light { Self { rate: 24_000, channels: 1 } } else { Self { rate: 48_000, channels: 2 } }
    }

    /// Bytes de um quadro, com uma amostra de cada canal.
    fn frame(self) -> usize {
        usize::from(self.channels) * 2
    }
}

/// Captura a saída padrão do Windows e entrega cada trecho a `send`. Bloqueia a thread que chama.
///
/// # Parâmetros
/// - `send`: envia um trecho; `false` encerra a captura (entrada).
/// - `stop`: indica que o servidor está fechando (entrada).
#[cfg(windows)]
pub(crate) fn stream(quality: Quality, mut send: impl FnMut(&[u8]) -> bool, stop: impl Fn() -> bool) -> Result<(), &'static str> {
    use windows::Win32::System::Com::{COINIT_MULTITHREADED, CoInitializeEx};

    // SAFETY: inicialização padrão do COM; o `ComGuard` só desfaz quando esta chamada teve sucesso.
    let _com = crate::native_dialog::ComGuard(unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.is_ok());
    let mut failures = 0;
    while !stop() {
        match capture(quality, &mut send, &stop) {
            Ok(false) => return Ok(()),
            // A saída padrão mudou: a captura recomeça na nova.
            Ok(true) => failures = 0,
            Err(_) if failures < 5 => {
                failures += 1;
                std::thread::sleep(std::time::Duration::from_millis(400));
            }
            Err(_) => return Err("listen_capture_failed"),
        }
    }
    Ok(())
}

/// Captura a saída padrão atual.
///
/// # Retorno
/// `true` quando outra saída virou a padrão, `false` quando o aparelho saiu.
#[cfg(windows)]
fn capture(quality: Quality, send: &mut impl FnMut(&[u8]) -> bool, stop: &impl Fn() -> bool) -> windows::core::Result<bool> {
    use std::time::{Duration, Instant};
    use windows::Win32::Media::Audio::{
        AUDCLNT_SHAREMODE_SHARED, IAudioCaptureClient, IAudioClient, IMMDevice, IMMDeviceEnumerator, MMDeviceEnumerator, WAVEFORMATEX, eMultimedia,
        eRender,
    };
    use windows::Win32::System::Com::{CLSCTX_ALL, CoCreateInstance, CoTaskMemFree};

    /// Captura da saída, com conversão para o formato pedido na qualidade padrão do Windows.
    const FLAGS: u32 = 0x0002_0000 | 0x8000_0000 | 0x0800_0000;
    /// O trecho recebido é silêncio, e os bytes dele não valem.
    const SILENT: u32 = 2;

    let frame = quality.frame();
    let format = WAVEFORMATEX {
        wFormatTag: 1, // PCM inteiro.
        nChannels: quality.channels,
        nSamplesPerSec: quality.rate,
        nAvgBytesPerSec: quality.rate * frame as u32,
        nBlockAlign: frame as u16,
        wBitsPerSample: 16,
        cbSize: 0,
    };
    // SAFETY: chamadas do Core Audio nesta thread, com o COM iniciado. `format` vive durante `Initialize`, e cada
    // trecho recebido por `GetBuffer` é copiado antes de ser devolvido por `ReleaseBuffer`.
    unsafe {
        let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let output = || -> windows::core::Result<(IMMDevice, String)> {
            let device = devices.GetDefaultAudioEndpoint(eRender, eMultimedia)?;
            let raw = device.GetId()?;
            let id = raw.to_string().unwrap_or_default();
            CoTaskMemFree(Some(raw.0.cast()));
            Ok((device, id))
        };
        let (device, id) = output()?;
        let client: IAudioClient = device.Activate(CLSCTX_ALL, None)?;
        // Reserva de 200 ms, em unidades de 100 ns.
        client.Initialize(AUDCLNT_SHAREMODE_SHARED, FLAGS, 2_000_000, 0, &format, None)?;
        let source: IAudioCaptureClient = client.GetService()?;
        client.Start()?;
        let quiet = vec![0_u8; quality.rate as usize / 50 * frame];
        let mut chunk = Vec::new();
        let (mut sent, mut checked) = (Instant::now(), Instant::now());
        let changed = loop {
            if stop() {
                break false;
            }
            chunk.clear();
            while source.GetNextPacketSize()? > 0 {
                let (mut data, mut frames, mut state) = (std::ptr::null_mut::<u8>(), 0_u32, 0_u32);
                source.GetBuffer(&mut data, &mut frames, &mut state, None, None)?;
                let size = frames as usize * frame;
                if state & SILENT != 0 || data.is_null() {
                    chunk.resize(chunk.len() + size, 0);
                } else {
                    chunk.extend_from_slice(std::slice::from_raw_parts(data, size));
                }
                source.ReleaseBuffer(frames)?;
            }
            if chunk.is_empty() && sent.elapsed() >= Duration::from_secs(1) {
                // Sem som, o Windows não entrega nada. Um trecho mudo mostra se o aparelho ainda está lá.
                chunk.extend_from_slice(&quiet);
            }
            if !chunk.is_empty() {
                sent = Instant::now();
                if !send(&chunk) {
                    break false;
                }
            }
            if checked.elapsed() >= Duration::from_secs(2) {
                checked = Instant::now();
                if output()?.1 != id {
                    break true;
                }
            }
            std::thread::sleep(Duration::from_millis(10));
        };
        let _ = client.Stop();
        Ok(changed)
    }
}

/// Fora do Windows não há captura. Os testes recebem dois trechos mudos.
#[cfg(not(windows))]
pub(crate) fn stream(quality: Quality, mut send: impl FnMut(&[u8]) -> bool, stop: impl Fn() -> bool) -> Result<(), &'static str> {
    let quiet = vec![0_u8; quality.rate as usize / 50 * quality.frame()];
    for _ in 0..2 {
        if stop() || !send(&quiet) {
            break;
        }
    }
    Ok(())
}
