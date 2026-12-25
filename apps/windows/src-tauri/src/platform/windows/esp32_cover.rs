//! Capa do álbum ou imagem de um cartão para o deck `ESP32-S3`: decodifica, reduz e monta o pacote `0x08`.

use std::time::{Duration, Instant};

use base64::{Engine as _, engine::general_purpose::STANDARD};
use tokibi_contracts::gadgets_hub::{GadgetsLiveSignalsV1, GadgetsPageV1};
use tokibi_core::esp32_board::{
    BoardArt, ESP32_COVER_EDGE, bgra_fit_to_cover_rgb565, bgra_to_cover_rgb565, build_esp32_art_packet,
    esp32_art_id, esp32_page_art,
};
use tokibi_core::card_images::image_art_id;
use windows::Graphics::Imaging::{
    BitmapAlphaMode, BitmapDecoder, BitmapInterpolationMode, BitmapPixelFormat, BitmapTransform,
    ColorManagementMode, ExifOrientationMode,
};
use windows::Storage::Streams::{DataWriter, IRandomAccessStream, InMemoryRandomAccessStream};
use windows::Win32::System::Com::{COINIT_MULTITHREADED, CoInitializeEx, CoUninitialize};
use windows::core::Interface;

/// Intervalo de reenvio, para a placa recuperar a capa depois de reiniciar.
const RESEND: Duration = Duration::from_secs(12);
/// Reenvio rápido logo depois de uma capa nova: um pacote perdido (placa ocupada desenhando) não deixa 12 s sem capa.
const RESEND_FAST: Duration = Duration::from_secs(3);
/// Quantos envios seguem o intervalo rápido antes de voltar ao normal.
const FAST_SENDS: u8 = 3;
/// Maior data URL aceita para decodificar.
const MAX_SOURCE_CHARS: usize = 512 * 1024;

/// Capa da faixa atual já convertida para a placa.
#[derive(Default)]
pub(crate) struct DeckCover {
    art_id: u32,
    pixels: Option<Vec<u8>>,
    sent_at: Option<Instant>,
    /// Envios feitos da capa atual (decide o intervalo de reenvio).
    sends: u8,
    /// Capa cuja conversão falhou e ainda não foi registrada no log (`0` = nada a registrar).
    failure_id: u32,
}

impl DeckCover {
    /// Pacote a anexar no envio atual, quando a página mostra uma imagem que ainda não foi (ou venceu).
    ///
    /// # Parâmetros
    /// - `page`: página da placa que está sendo enviada (entrada).
    /// - `signals`: sinais ao vivo, com a capa em data URL (entrada).
    pub(crate) fn packet_for(
        &mut self,
        page: &GadgetsPageV1,
        signals: &GadgetsLiveSignalsV1,
    ) -> Option<(u32, Vec<u8>)> {
        let Some(art) = esp32_page_art(page, signals) else {
            // Em uma página sem imagem a placa pode descartar a capa: ao voltar, ela é enviada na hora.
            self.forget_sent();
            return None;
        };
        let id = match art {
            BoardArt::Track(url) => esp32_art_id(url),
            BoardArt::Picture(id) => image_art_id(id),
        };
        if id != self.art_id {
            self.art_id = id;
            self.pixels = match art {
                BoardArt::Track(url) => decode_cover(url),
                BoardArt::Picture(id) => crate::card_images::image_bytes(id).and_then(|bytes| decode_cover_bytes(&bytes)),
            };
            self.sent_at = None;
            self.sends = 0;
            // Sem pixels a placa fica com o quadrado lilás; o log diz que a conversão foi o motivo.
            self.failure_id = if self.pixels.is_none() { id } else { 0 };
        }
        let wait = if self.sends < FAST_SENDS { RESEND_FAST } else { RESEND };
        if self.sent_at.is_some_and(|at| at.elapsed() < wait) {
            return None;
        }
        let pixels = self.pixels.as_deref()?;
        Some((id, build_esp32_art_packet(id, pixels)))
    }

    /// Entrega uma vez, por capa, o aviso de que ela não pôde ser convertida para a placa.
    pub(crate) fn take_failure(&mut self) -> Option<&'static str> {
        (std::mem::take(&mut self.failure_id) != 0).then_some("esp32_cover_decode_failed")
    }

    /// Registra que a placa recebeu a capa.
    pub(crate) fn mark_sent(&mut self, id: u32) {
        if id == self.art_id {
            self.sent_at = Some(Instant::now());
            self.sends = self.sends.saturating_add(1);
        }
    }

    /// Esquece que a capa foi entregue: o próximo envio a leva de novo (conexão caiu ou a placa mudou de página).
    pub(crate) fn forget_sent(&mut self) {
        self.sent_at = None;
        self.sends = 0;
    }
}

/// Garante o COM nesta thread (a do envio automático não o inicia) e o desfaz ao sair.
struct ComGuard(bool);

impl ComGuard {
    fn new() -> Self {
        // SAFETY: inicialização padrão do COM; o `Drop` só desfaz quando esta chamada teve sucesso.
        Self(unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.is_ok())
    }
}

impl Drop for ComGuard {
    fn drop(&mut self) {
        if self.0 {
            // SAFETY: emparelhado com o `CoInitializeEx` bem-sucedido de `new`.
            unsafe { CoUninitialize() };
        }
    }
}

/// Converte a capa em data URL. O resultado é o de [`decode_cover_bytes`].
fn decode_cover(url: &str) -> Option<Vec<u8>> {
    let (_, body) = url.split_once(";base64,")?;
    if body.len() > MAX_SOURCE_CHARS {
        return None;
    }
    decode_cover_bytes(&STANDARD.decode(body).ok()?)
}

/// Converte a imagem na capa `RGB565`, preenchendo o quadrado e cortando as sobras.
///
/// Primeiro lê os pixels no tamanho original e ajusta no próprio PC (as miniaturas já vêm com poucos pixels);
/// se isso falhar, pede ao Windows para redimensionar.
fn decode_cover_bytes(bytes: &[u8]) -> Option<Vec<u8>> {
    let _com = ComGuard::new();
    let memory = InMemoryRandomAccessStream::new().ok()?;
    let writer = DataWriter::CreateDataWriter(&memory).ok()?;
    writer.WriteBytes(bytes).ok()?;
    writer.StoreAsync().ok()?.join().ok()?;
    memory.Seek(0).ok()?;
    let stream: IRandomAccessStream = memory.cast().ok()?;
    let decoder = BitmapDecoder::CreateAsync(&stream).ok()?.join().ok()?;
    let (native_w, native_h) = (decoder.PixelWidth().ok()?.max(1), decoder.PixelHeight().ok()?.max(1));
    if native_w <= 2_048 && native_h <= 2_048 {
        let native = BitmapTransform::new().ok().and_then(|identity| {
            decoder
                .GetPixelDataTransformedAsync(
                    BitmapPixelFormat::Bgra8,
                    BitmapAlphaMode::Premultiplied,
                    &identity,
                    ExifOrientationMode::IgnoreExifOrientation,
                    ColorManagementMode::DoNotColorManage,
                )
                .ok()?
                .join()
                .ok()?
                .DetachPixelData()
                .ok()
        });
        if let Some(cover) = native.and_then(|px| bgra_fit_to_cover_rgb565(&px, native_w as usize, native_h as usize)) {
            return Some(cover);
        }
    }
    let width = f64::from(native_w);
    let height = f64::from(native_h);
    // O lado menor vira o lado da capa; o maior é cortado ao meio depois.
    let scale = ESP32_COVER_EDGE as f64 / width.min(height);
    let edge = ESP32_COVER_EDGE as u32;
    let scaled_w = ((width * scale).round() as u32).max(edge);
    let scaled_h = ((height * scale).round() as u32).max(edge);
    if scaled_w > 2_048 || scaled_h > 2_048 {
        return None;
    }
    let transform = BitmapTransform::new().ok()?;
    transform.SetScaledWidth(scaled_w).ok()?;
    transform.SetScaledHeight(scaled_h).ok()?;
    transform
        .SetInterpolationMode(BitmapInterpolationMode::Fant)
        .ok()?;
    let pixels = decoder
        .GetPixelDataTransformedAsync(
            BitmapPixelFormat::Bgra8,
            BitmapAlphaMode::Premultiplied,
            &transform,
            ExifOrientationMode::IgnoreExifOrientation,
            ColorManagementMode::DoNotColorManage,
        )
        .ok()?
        .join()
        .ok()?
        .DetachPixelData()
        .ok()?;
    bgra_to_cover_rgb565(&pixels, scaled_w as usize, scaled_h as usize)
}
