//! Saída MIDI e OSC dos cartões Pad MIDI, Pad OSC e Mixer externo.
//!
//! Regras de segurança:
//! - as mensagens são as escritas no cartão salvo: a tela envia só a posição do item e o nível do controle;
//! - o OSC vai por UDP apenas para este PC ou para a rede local;
//! - o Tokibi não escuta MIDI nem OSC, por isso o mixer mostra a última posição que ele mesmo enviou.

use std::collections::BTreeMap;
use std::net::UdpSocket;
use std::sync::Mutex;

use tokibi_contracts::gadgets_hub::{GadgetsPersistedConfigV1, GadgetsWidgetPlacementV1};
use tokibi_core::device_cards::{Midi, midi_pad, osc_packet, osc_pad, osc_target, pad_lines};

use crate::panel_widgets::saved_cards;

static FADERS: Mutex<BTreeMap<String, u8>> = Mutex::new(BTreeMap::new());

/// Cartões salvos que usam este módulo.
pub(crate) fn pad_needs(config: &GadgetsPersistedConfigV1) -> Vec<String> {
    saved_cards(config).filter(|card| matches!(card.widget_type.as_str(), "midi-pad" | "osc-pad" | "external-mixer")).map(|card| card.id.clone()).collect()
}

/// Posições enviadas pelos cartões que ainda existem. Sem nenhum cartão, a saída MIDI é liberada.
pub(crate) fn fader_state(cards: &[String]) -> BTreeMap<String, u8> {
    if cards.is_empty() {
        midi::close();
    }
    let mut faders = FADERS.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    faders.retain(|key, _| key.rsplit_once(':').is_some_and(|(card, _)| cards.iter().any(|known| known == card)));
    faders.clone()
}

/// Nomes das saídas MIDI deste PC.
pub(crate) fn midi_outputs() -> Vec<String> {
    midi::outputs()
}

fn line(card: &GadgetsWidgetPlacementV1, target: &str) -> Result<String, &'static str> {
    let at = target.parse::<usize>().map_err(|_| "device_item_missing")?;
    pad_lines(card).into_iter().nth(at).ok_or("device_item_missing")
}

fn output(card: &GadgetsWidgetPlacementV1) -> &str {
    card.options.get("output").map_or("", |value| value.trim())
}

/// Envia o pad `target` do cartão, já conferido com o cartão salvo.
pub(crate) fn play_pad(card: &GadgetsWidgetPlacementV1, target: &str) -> Result<&'static str, &'static str> {
    let line = line(card, target)?;
    if card.widget_type == "osc-pad" {
        let (_, path, values) = osc_pad(&line).ok_or("device_item_missing")?;
        send_osc(card, &osc_packet(&path, &values))?;
        return Ok("OSC enviado");
    }
    let (_, message) = midi_pad(&line).ok_or("device_item_missing")?;
    midi::send(output(card), bytes(message))?;
    if let Midi::Note { channel, note, .. } = message {
        std::thread::sleep(std::time::Duration::from_millis(120));
        midi::send(output(card), [0x80 | channel, note, 0])?;
    }
    Ok("MIDI enviado")
}

/// Move o controle `target` do mixer para `percent`.
pub(crate) fn move_fader(card: &GadgetsWidgetPlacementV1, target: &str, percent: u8) -> Result<&'static str, &'static str> {
    let line = line(card, target)?;
    let level = f64::from(percent.min(100)) / 100.0;
    if card.options.get("mode").is_some_and(|mode| mode == "osc") {
        let (_, path, mut values) = osc_pad(&line).ok_or("device_item_missing")?;
        values.push(format!("{level:.3}"));
        send_osc(card, &osc_packet(&path, &values))?;
    } else {
        let Some((_, Midi::Control { channel, control, .. })) = midi_pad(&line) else {
            return Err("device_item_missing");
        };
        midi::send(output(card), bytes(Midi::Control { channel, control, value: (level * 127.0).round() as u8 }))?;
    }
    FADERS.lock().unwrap_or_else(|poisoned| poisoned.into_inner()).insert(format!("{}:{target}", card.id), percent.min(100));
    Ok("Nível enviado")
}

fn send_osc(card: &GadgetsWidgetPlacementV1, packet: &[u8]) -> Result<(), &'static str> {
    let target = osc_target(card).ok_or("osc_target_invalid")?;
    let socket = UdpSocket::bind("0.0.0.0:0").map_err(|_| "osc_failed")?;
    socket.send_to(packet, target).map(drop).map_err(|_| "osc_failed")
}

/// Bytes da mensagem. A troca de programa usa só os dois primeiros.
fn bytes(message: Midi) -> [u8; 3] {
    match message {
        Midi::Note { channel, note, force } => [0x90 | channel, note, force],
        Midi::Control { channel, control, value } => [0xB0 | channel, control, value],
        Midi::Program { channel, program } => [0xC0 | channel, program, 0],
    }
}

#[cfg(windows)]
mod midi {
    use std::sync::{Mutex, MutexGuard};

    /// `MIDIOUTCAPSW` do Windows, que não tem espaços entre os campos.
    #[repr(C, packed(1))]
    #[derive(Clone, Copy)]
    struct Caps {
        maker: u16,
        product: u16,
        version: u32,
        name: [u16; 32],
        technology: u16,
        voices: u16,
        notes: u16,
        channels: u16,
        support: u32,
    }

    #[link(name = "winmm")]
    extern "system" {
        fn midiOutGetNumDevs() -> u32;
        fn midiOutGetDevCapsW(device: usize, caps: *mut Caps, size: u32) -> u32;
        fn midiOutOpen(handle: *mut isize, device: u32, callback: usize, instance: usize, flags: u32) -> u32;
        fn midiOutShortMsg(handle: isize, message: u32) -> u32;
        fn midiOutClose(handle: isize) -> u32;
    }

    /// Saída aberta: nome e identificador. Fica aberta entre os toques, para o som não ser cortado.
    static OPEN: Mutex<Option<(String, isize)>> = Mutex::new(None);

    fn opened() -> MutexGuard<'static, Option<(String, isize)>> {
        OPEN.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    pub(super) fn outputs() -> Vec<String> {
        // SAFETY: consulta sem argumentos.
        let total = unsafe { midiOutGetNumDevs() };
        (0..total.min(64)).map(name).collect()
    }

    /// Nome da saída `device`, vazio se ela sumiu.
    fn name(device: u32) -> String {
        let mut caps = Caps { maker: 0, product: 0, version: 0, name: [0; 32], technology: 0, voices: 0, notes: 0, channels: 0, support: 0 };
        // SAFETY: `caps` tem o tamanho informado e vive durante a chamada.
        if unsafe { midiOutGetDevCapsW(device as usize, &mut caps, std::mem::size_of::<Caps>() as u32) } != 0 {
            return String::new();
        }
        let text = caps.name;
        let end = text.iter().position(|unit| *unit == 0).unwrap_or(text.len());
        String::from_utf16_lossy(&text[..end])
    }

    pub(super) fn close() {
        if let Some((_, handle)) = opened().take() {
            // SAFETY: `handle` veio de `midiOutOpen` e saiu do cadastro, então não será usado de novo.
            unsafe { midiOutClose(handle) };
        }
    }

    /// Envia uma mensagem curta à saída `wanted`, abrindo-a se preciso.
    pub(super) fn send(wanted: &str, message: [u8; 3]) -> Result<(), &'static str> {
        if wanted.is_empty() {
            return Err("midi_output_missing");
        }
        if opened().as_ref().is_some_and(|(name, _)| name != wanted) {
            close();
        }
        let mut guard = opened();
        let handle = match guard.as_ref() {
            Some((_, handle)) => *handle,
            None => {
                let device = outputs().iter().position(|name| name == wanted).ok_or("midi_output_missing")?;
                let mut handle = 0_isize;
                // SAFETY: `handle` recebe o identificador; sem função de retorno, os outros argumentos são zero.
                if unsafe { midiOutOpen(&mut handle, device as u32, 0, 0, 0) } != 0 {
                    return Err("midi_output_busy");
                }
                *guard = Some((wanted.to_owned(), handle));
                handle
            }
        };
        // SAFETY: a trava mantém `handle` aberto durante a chamada.
        let sent = unsafe { midiOutShortMsg(handle, u32::from_le_bytes([message[0], message[1], message[2], 0])) };
        if sent != 0 {
            // Um aparelho desconectado só volta depois de fechar a saída antiga.
            *guard = None;
            // SAFETY: `handle` saiu do cadastro e não será usado de novo.
            unsafe { midiOutClose(handle) };
            return Err("midi_output_busy");
        }
        Ok(())
    }
}

#[cfg(not(windows))]
mod midi {
    pub(super) fn outputs() -> Vec<String> {
        Vec::new()
    }

    pub(super) fn close() {}

    pub(super) fn send(_wanted: &str, _message: [u8; 3]) -> Result<(), &'static str> {
        Err("midi_output_missing")
    }
}
