//! Perfis de reunião: preparam o som do PC em um toque e devolvem tudo no fim.

use std::sync::{Mutex, MutexGuard};

use tokibi_contracts::gadgets_hub::{GadgetsAudioControlCommandV1, GadgetsSystemTelemetryV1, GadgetsWidgetPlacementV1};

use crate::system_telemetry::SystemTelemetryHandle;

/// Perfil em uso e o que ele mudou.
struct Active {
    widget_id: String,
    /// Mudo do microfone antes do perfil.
    muted: Option<bool>,
    volume: Option<u8>,
}

static ACTIVE: Mutex<Option<Active>> = Mutex::new(None);

fn active() -> MutexGuard<'static, Option<Active>> {
    ACTIVE.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// Cartão do perfil em uso, ou vazio.
pub(crate) fn active_profile() -> String {
    active().as_ref().map_or_else(String::new, |profile| profile.widget_id.clone())
}

/// Aplica o perfil do cartão. Outro perfil em uso é encerrado antes.
///
/// # Parâmetros
/// - `now`: estado atual do som, guardado para o fim da reunião (entrada).
pub(crate) fn start_profile(card: &GadgetsWidgetPlacementV1, now: &GadgetsSystemTelemetryV1, telemetry: &SystemTelemetryHandle) -> Result<(), &'static str> {
    let mut current = active();
    // O estado de antes da primeira reunião é o que vale, e não o que o perfil anterior deixou.
    let before = current.take();
    let mut profile = Active {
        widget_id: card.id.clone(),
        muted: before.as_ref().and_then(|profile| profile.muted),
        volume: before.as_ref().and_then(|profile| profile.volume),
    };
    let mic = match card.options.get("mic").map(String::as_str) {
        Some("open") => Some(false),
        Some("keep") => None,
        _ => Some(true),
    };
    let volume = card.options.get("volume").and_then(|value| value.trim().parse::<u8>().ok()).filter(|value| (1..=100).contains(value));
    let mut result = Ok(());
    if let Some(muted) = mic {
        profile.muted = profile.muted.or(Some(now.audio.mic_muted));
        result = telemetry.apply_audio_control(GadgetsAudioControlCommandV1::MicMute { muted });
    }
    if let Some(percent) = volume.filter(|_| result.is_ok()) {
        profile.volume = profile.volume.or(Some(now.audio.master_volume_percent));
        result = telemetry.apply_audio_control(GadgetsAudioControlCommandV1::MasterVolume { percent });
    }
    // Mesmo com uma falha no meio, o perfil fica ativo para poder ser desfeito.
    *current = Some(profile);
    result
}

/// Devolve o microfone e o volume ao que eram antes do perfil.
pub(crate) fn end_profile(widget_id: &str, telemetry: &SystemTelemetryHandle) -> Result<(), &'static str> {
    let mut current = active();
    let Some(profile) = current.take_if(|profile| profile.widget_id == widget_id) else {
        return Err("profile_not_active");
    };
    let muted = profile.muted.map_or(Ok(()), |muted| telemetry.apply_audio_control(GadgetsAudioControlCommandV1::MicMute { muted }));
    let volume = profile.volume.map_or(Ok(()), |percent| telemetry.apply_audio_control(GadgetsAudioControlCommandV1::MasterVolume { percent }));
    muted.and(volume)
}
