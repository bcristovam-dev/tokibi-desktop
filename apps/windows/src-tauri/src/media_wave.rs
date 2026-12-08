//! Amostragem em tempo real dos níveis de pico do Windows (WASAPI) para animar as ondas do Notch.

use std::{
    sync::{Arc, Condvar, Mutex},
    time::{Duration, Instant},
};

use serde::Serialize;
use tauri::{AppHandle, Emitter, EventTarget};
use windows::{
    core::Interface,
    Win32::{
        Media::Audio::{
            eMultimedia, eRender, AudioSessionStateActive, Endpoints::IAudioMeterInformation,
            IAudioSessionControl2, IAudioSessionManager2, IMMDeviceEnumerator, MMDeviceEnumerator,
            DEVICE_STATE_ACTIVE,
        },
        System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED},
    },
};

/// Nome do evento emitido para o Top Notch e para o Notch da barra de tarefas.
pub(crate) const WAVE_EVENT: &str = "top-notch-audio-wave";

const ACTIVE_TICK: Duration = Duration::from_millis(45);
const METER_REFRESH_INTERVAL: Duration = Duration::from_millis(900);
const BAR_FLOOR: u8 = 16;
const BAR_CEIL: u8 = 100;

/// Estado compartilhado entre a thread de mídia e a thread de medição de áudio.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub(crate) struct WaveTarget {
    /// Indica se existe uma mídia em reprodução ativa neste momento.
    pub active: bool,
    /// PID do processo local em reprodução, quando identificado.
    pub pid: Option<u32>,
    /// Dica em minúsculas do executável ou origem para associar sessões auxiliares de áudio.
    pub process_hint: Option<String>,
    /// Indica se o Top Notch está ativo e precisa receber atualizações de onda.
    pub notch_enabled: bool,
    /// Indica se o Notch da barra de tarefas está ativo e precisa receber atualizações de onda.
    pub taskbar_enabled: bool,
    /// Indica se a prévia ao vivo da janela principal está aberta.
    pub preview_enabled: bool,
}

/// Payload enxuto enviado ao frontend com as quatro alturas percentuais da barra de ondas.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AudioWavePayload {
    /// Alturas inteiras normalizadas entre `16` e `100` para cada barra do indicador.
    pub bars: [u8; 4],
}

/// Estado sincronizado entre a thread de mídia e o leitor WASAPI com estacionamento via `Condvar`.
struct WaveSync {
    target: Mutex<WaveTarget>,
    wake: Condvar,
}

/// Controlador thread-safe para atualizar o alvo de medição de ondas e despertar o worker sob demanda.
#[derive(Clone)]
pub(crate) struct WaveHandle {
    sync: Arc<WaveSync>,
}

impl WaveHandle {
    /// Atualiza os dados da mídia em reprodução e desperta a thread apenas quando houver mudança real.
    ///
    /// # Parâmetros
    /// - `next`: novo alvo de reprodução derivado do snapshot atual de mídia.
    ///
    /// # Retorno
    /// Não retorna valores.
    pub(crate) fn update(&self, next: WaveTarget) {
        if let Ok(mut guard) = self.sync.target.lock() {
            if *guard != next {
                *guard = next;
                self.sync.wake.notify_one();
            }
        }
    }
}

/// Suavizador temporal de picos L/R que distribui amplitude e transientes pelas quatro barras.
#[derive(Default)]
struct WaveSmoother {
    fast_l: f32,
    fast_r: f32,
    slow_env: f32,
    prev_l: f32,
    prev_r: f32,
    prev2_l: f32,
}

impl WaveSmoother {
    /// Calcula o próximo quadro de alturas a partir dos picos estéreo instantâneos.
    ///
    /// # Parâmetros
    /// - `left`: pico instantâneo do canal esquerdo entre `0.0` e `1.0`.
    /// - `right`: pico instantâneo do canal direito entre `0.0` e `1.0`.
    ///
    /// # Retorno
    /// Retorna quatro alturas inteiras delimitadas entre `BAR_FLOOR` e `BAR_CEIL`.
    fn push(&mut self, left: f32, right: f32) -> [u8; 4] {
        let l = left.clamp(0.0, 1.0);
        let r = right.clamp(0.0, 1.0);

        self.fast_l = if l > self.fast_l {
            self.fast_l * 0.32 + l * 0.68
        } else {
            self.fast_l * 0.78 + l * 0.22
        };
        self.fast_r = if r > self.fast_r {
            self.fast_r * 0.32 + r * 0.68
        } else {
            self.fast_r * 0.78 + r * 0.22
        };

        let mono = (self.fast_l + self.fast_r) * 0.5;
        self.slow_env = if mono > self.slow_env {
            self.slow_env * 0.88 + mono * 0.12
        } else {
            self.slow_env * 0.92 + mono * 0.08
        };

        let transient = (mono - self.slow_env).max(0.0);
        if mono < 0.004 && l < 0.002 && r < 0.002 {
            self.prev2_l = 0.0;
            self.prev_l = 0.0;
            self.prev_r = 0.0;
            return [BAR_FLOOR; 4];
        }

        let drive_l = (self.fast_l * 0.48 + transient * 1.45).clamp(0.0, 1.0);
        let drive_r = (self.fast_r * 0.48 + transient * 1.45).clamp(0.0, 1.0);
        let lag_a = (self.prev_r * 0.45 + transient * 1.10).clamp(0.0, 1.0);
        let lag_b = (self.prev2_l * 0.45 + transient * 0.95).clamp(0.0, 1.0);

        let raw = [
            (drive_l * 0.65 + lag_a * 0.35) * 0.56,
            (drive_l * 0.55 + drive_r * 0.45 + transient * 0.35) * 1.00,
            (drive_r * 0.62 + self.prev_l * 0.28 + transient * 0.25) * 0.76,
            (drive_r * 0.55 + lag_b * 0.45) * 0.52,
        ];

        self.prev2_l = self.prev_l;
        self.prev_l = self.fast_l;
        self.prev_r = self.fast_r;

        let mut bars = [BAR_FLOOR; 4];
        // Converte cada barra mantendo o desenho escalonado mesmo em faixas masterizadas com pico alto.
        for (slot, level) in bars.iter_mut().zip(raw.into_iter()) {
            let curved = level.clamp(0.0, 1.0).powf(0.88);
            let scaled = (f32::from(BAR_FLOOR) + curved * f32::from(BAR_CEIL - BAR_FLOOR)).round();
            *slot = (scaled as u8).clamp(BAR_FLOOR, BAR_CEIL);
        }
        bars
    }

    /// Zera os acumuladores internos quando a reprodução pausa ou nenhuma superfície está ativa.
    ///
    /// # Retorno
    /// Não retorna valores.
    fn reset(&mut self) {
        *self = Self::default();
    }
}

/// Cache local dos medidores WASAPI ativos para evitar reenumeração em todo quadro de 45 ms.
struct MeterSet {
    sessions: Vec<IAudioMeterInformation>,
    fallback: Option<IAudioMeterInformation>,
}

/// Inicia a thread em segundo plano que lê picos WASAPI e envia ondas em tempo real às janelas Notch.
///
/// # Parâmetros
/// - `app`: instância do aplicativo Tauri usada para emitir eventos direcionados às webviews.
///
/// # Retorno
/// Retorna um [`WaveHandle`] para atualizar qual mídia está sendo monitorada.
pub(crate) fn start(app: AppHandle) -> WaveHandle {
    let sync = Arc::new(WaveSync {
        target: Mutex::new(WaveTarget::default()),
        wake: Condvar::new(),
    });
    let worker_sync = Arc::clone(&sync);

    let _ = std::thread::Builder::new()
        .name("tokibi-top-notch-wave".into())
        .spawn(move || {
            if unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.is_err() {
                return;
            }

            let mut smoother = WaveSmoother::default();
            let mut last_target = WaveTarget::default();
            let mut last_bars = [BAR_FLOOR; 4];
            let mut meters = MeterSet {
                sessions: Vec::new(),
                fallback: None,
            };
            let mut refreshed_at = Instant::now() - METER_REFRESH_INTERVAL;

            // Loop bloqueante em repouso via Condvar; consome CPU apenas com áudio ativo e superfície visível.
            loop {
                let current = {
                    let Ok(mut guard) = worker_sync.target.lock() else {
                        break;
                    };
                    // Estaciona sem despertar periódico até haver reprodução ativa e alguma superfície interessada.
                    while !guard.active
                        || (!guard.notch_enabled && !guard.taskbar_enabled && !guard.preview_enabled)
                    {
                        smoother.reset();
                        meters.sessions.clear();
                        meters.fallback = None;
                        if last_bars != [BAR_FLOOR; 4] {
                            last_bars = [BAR_FLOOR; 4];
                            emit_wave(&app, &guard, last_bars);
                        }
                        last_target = guard.clone();
                        crate::performance_observability::record_wave_idle_park();
                        guard = match worker_sync.wake.wait(guard) {
                            Ok(next) => next,
                            Err(_) => return,
                        };
                    }
                    guard.clone()
                };

                let target_changed = current.pid != last_target.pid
                    || current.process_hint != last_target.process_hint
                    || !last_target.active;

                if target_changed || refreshed_at.elapsed() >= METER_REFRESH_INTERVAL {
                    meters = resolve_meters(current.pid, current.process_hint.as_deref());
                    refreshed_at = Instant::now();
                }
                last_target = current.clone();

                let (left, right) = read_meter_peaks(&meters);
                let bars = smoother.push(left, right);
                if bars != last_bars {
                    last_bars = bars;
                    emit_wave(&app, &current, bars);
                }
                crate::performance_observability::record_wave_sample();

                std::thread::sleep(ACTIVE_TICK);
            }
        });

    WaveHandle { sync }
}

/// Emite o quadro de ondas apenas para as janelas Notch habilitadas no momento.
///
/// # Parâmetros
/// - `app`: instância do aplicativo Tauri.
/// - `target`: estado atual indicando quais superfícies estão habilitadas.
/// - `bars`: alturas normalizadas das quatro barras.
///
/// # Retorno
/// Não retorna valores.
fn emit_wave(app: &AppHandle, target: &WaveTarget, bars: [u8; 4]) {
    let payload = AudioWavePayload { bars };
    if target.notch_enabled {
        let _ = app.emit_to(
            EventTarget::webview_window("tokibi-top-notch"),
            WAVE_EVENT,
            &payload,
        );
    }
    if target.taskbar_enabled {
        // Envia a amostra somente às superfícies registradas como barras do Tokibi.
        for label in crate::taskbar::surface_labels(app) {
            let _ = app.emit_to(EventTarget::webview_window(label), WAVE_EVENT, &payload);
        }
    }
    if target.preview_enabled {
        let _ = app.emit_to(
            EventTarget::webview_window("main"),
            WAVE_EVENT,
            &payload,
        );
    }
}

/// Localiza medidores WASAPI para a sessão alvo e prepara o medidor padrão de saída como fallback.
///
/// # Parâmetros
/// - `target_pid`: PID prioritário da janela de mídia local, quando disponível.
/// - `process_hint`: stem em minúsculas do processo ou navegador para casar processos filhos.
///
/// # Retorno
/// Retorna [`MeterSet`] com as sessões correspondentes e o dispositivo de saída padrão.
fn resolve_meters(target_pid: Option<u32>, process_hint: Option<&str>) -> MeterSet {
    let mut set = MeterSet {
        sessions: Vec::new(),
        fallback: None,
    };

    let enumerator: IMMDeviceEnumerator =
        match unsafe { CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL) } {
            Ok(enumerator) => enumerator,
            Err(_) => return set,
        };

    if let Ok(default_device) = unsafe { enumerator.GetDefaultAudioEndpoint(eRender, eMultimedia) } {
        set.fallback = unsafe { default_device.Activate::<IAudioMeterInformation>(CLSCTX_ALL, None) }.ok();
    }

    if target_pid.is_none() && process_hint.is_none() {
        return set;
    }

    let Ok(devices) = (unsafe { enumerator.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE) }) else {
        return set;
    };
    let count = unsafe { devices.GetCount() }.unwrap_or(0);
    let hint = process_hint.map(|value| value.trim().to_ascii_lowercase());

    // Percorre todos os endpoints de reprodução ativos até inspecionar cada dispositivo listado.
    for index in 0..count {
        let Ok(device) = (unsafe { devices.Item(index) }) else {
            continue;
        };
        let Ok(manager) = (unsafe { device.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None) }) else {
            continue;
        };
        let Ok(sessions) = (unsafe { manager.GetSessionEnumerator() }) else {
            continue;
        };
        let session_count = unsafe { sessions.GetCount() }.unwrap_or(0);

        // Inspeciona cada sessão de áudio do dispositivo atual e guarda medidores que casam com o PID ou hint.
        for session_idx in 0..session_count {
            let Ok(control) = (unsafe { sessions.GetSession(session_idx) }) else {
                continue;
            };
            if unsafe { control.GetState() }.ok() != Some(AudioSessionStateActive) {
                continue;
            }
            let Ok(control2) = control.cast::<IAudioSessionControl2>() else {
                continue;
            };
            let Ok(pid) = (unsafe { control2.GetProcessId() }) else {
                continue;
            };
            if pid == 0 {
                continue;
            }

            let pid_matches = target_pid == Some(pid);
            let hint_matches = !pid_matches
                && hint.as_deref().is_some_and(|expected| {
                    crate::media_local::process_stem(pid)
                        .is_some_and(|stem| stem == expected || stem.contains(expected))
                });

            if pid_matches || hint_matches {
                if let Ok(meter) = control.cast::<IAudioMeterInformation>() {
                    set.sessions.push(meter);
                }
            }
        }
    }

    set
}

/// Lê os picos máximos (esquerdo e direito) entre as sessões compatíveis ou no fallback padrão.
///
/// # Parâmetros
/// - `meters`: conjunto de medidores WASAPI em cache.
///
/// # Retorno
/// Retorna a tupla `(left, right)` com valores entre `0.0` e `1.0`.
fn read_meter_peaks(meters: &MeterSet) -> (f32, f32) {
    if !meters.sessions.is_empty() {
        let mut best_l = 0.0_f32;
        let mut best_r = 0.0_f32;
        // Agrega os maiores picos L/R entre todas as sessões correspondentes ao processo alvo.
        for meter in &meters.sessions {
            let (l, r) = sample_meter(meter);
            best_l = best_l.max(l);
            best_r = best_r.max(r);
        }
        return (best_l, best_r);
    }

    meters.fallback.as_ref().map(sample_meter).unwrap_or((0.0, 0.0))
}

/// Extrai picos estéreo (ou mono duplicado) de um único `IAudioMeterInformation`.
///
/// # Parâmetros
/// - `meter`: interface WASAPI do medidor de pico.
///
/// # Retorno
/// Retorna `(left, right)` normalizados para `0.0..=1.0`.
fn sample_meter(meter: &IAudioMeterInformation) -> (f32, f32) {
    let channels = unsafe { meter.GetMeteringChannelCount() }.unwrap_or(1);
    if channels >= 2 {
        let mut peaks = [0.0_f32; 2];
        if unsafe { meter.GetChannelsPeakValues(&mut peaks) }.is_ok() {
            return (peaks[0].clamp(0.0, 1.0), peaks[1].clamp(0.0, 1.0));
        }
    }
    let peak = unsafe { meter.GetPeakValue() }.unwrap_or(0.0).clamp(0.0, 1.0);
    (peak, peak)
}

/// Deriva uma dica de nome de processo em minúsculas a partir do `SourceAppUserModelId` SMTC ou provedor.
///
/// # Parâmetros
/// - `smtc_source`: identificador de origem informado pelo SMTC do Windows.
/// - `provider`: nome formatado do provedor ativo no snapshot.
///
/// # Retorno
/// Retorna o stem provável do executável em minúsculas quando reconhecido.
pub(crate) fn derive_process_hint(smtc_source: &str, provider: Option<&str>) -> Option<String> {
    let source = smtc_source.trim().to_ascii_lowercase();
    // Verifica os nomes mais comuns de navegadores para associar processos auxiliares de áudio.
    for browser in ["brave", "chrome", "msedge", "firefox", "opera", "vivaldi", "arc", "zen"] {
        if source.contains(browser) {
            return Some(browser.to_string());
        }
    }
    if source.contains("spotify") || provider == Some("Spotify") {
        return Some("spotify".to_string());
    }
    if source.contains("applemusic") || provider == Some("Apple Music") {
        return Some("applemusic".to_string());
    }
    if let Some(exe) = source.strip_suffix(".exe") {
        let stem = exe.rsplit(['\\', '/', '!']).next().unwrap_or(exe).trim();
        if !stem.is_empty() {
            return Some(stem.to_string());
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn smoother_silence_settles_at_floor() {
        let mut smoother = WaveSmoother::default();
        assert_eq!(smoother.push(0.0, 0.0), [BAR_FLOOR; 4]);
    }

    #[test]
    fn smoother_peak_drives_bars_above_floor_within_bounds() {
        let mut smoother = WaveSmoother::default();
        let bars = smoother.push(0.75, 0.5);
        assert!(bars.iter().all(|&bar| (BAR_FLOOR..=BAR_CEIL).contains(&bar)));
        assert!(bars.iter().any(|&bar| bar > BAR_FLOOR + 20));
    }

    #[test]
    fn derive_process_hint_extracts_browser_and_spotify() {
        assert_eq!(
            derive_process_hint("Brave.Q2Q4Y6P4R", Some("YouTube")),
            Some("brave".to_string())
        );
        assert_eq!(
            derive_process_hint("SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify", Some("Spotify")),
            Some("spotify".to_string())
        );
        assert_eq!(
            derive_process_hint("mpc-hc64.exe", Some("MPC-HC")),
            Some("mpc-hc64".to_string())
        );
    }
}
