//! Pet da Succubus entre o app e a placa `ESP32-S3` (modo conectado).
//!
//! Com o cabo ligado existe uma só Succubus: o app é quem manda no estado e a placa mostra e pede.
//! - PC → placa, pacote `TKB1` `0x07`: `{"t":tokens,"h":0-4,"j":0-100,"e":0-100,"c":moedas,"a":0-3,"s":0-2,"z":0|1}`.
//! - Placa → PC, pacote `TKB1` `0x11`: toque (`feed`, `play`, `sleep`, `wake`, `pet`), fim do Brincar (`game`, `arg` =
//!   pontos) ou `hello` (a placa ainda sozinha, com o estado dela, para o app decidir qual Succubus vale).
//!
//! O motor do pet roda no app (frontend); este módulo só guarda o último estado enviado por ele, monta o pacote `0x07`
//! e junta os pacotes `0x11` lidos da porta serial para o app buscar. Só usa a biblioteca padrão.

use std::collections::VecDeque;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, MutexGuard, OnceLock};
use std::time::{Duration, Instant};

use crate::agent_approval::{encode_tkb1, find_magic, parse_str_field, parse_u64_field, TKB1_HEADER_BYTES};
use crate::esp32_rgb565::crc32_ieee;

/// Tipo de pacote `TKB1` PC → placa com o estado do pet.
pub const ESP32_PKT_PET_STATE: u8 = 0x07;
/// Tipo de pacote `TKB1` placa → PC com um toque no pet, o fim do Brincar ou o `hello`.
pub const ESP32_PKT_PET_COMMAND: u8 = 0x11;

/// Limite de bytes do JSON aceito vindo da placa.
const MAX_PAYLOAD: usize = 256;
/// Teto do buffer de reassembly do leitor.
const READER_MAX_BUFFER: usize = 8 * 1024;
/// Máximo de eventos esperando o app buscar (os mais antigos saem primeiro).
const MAX_QUEUE: usize = 32;
/// Depois deste tempo sem o app renovar o estado, o pacote `0x07` deixa de ir (a placa volta a andar sozinha).
const STATE_MAX_AGE: Duration = Duration::from_secs(10);

/// Estado do pet que o app entrega à placa.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct PetSnapshot {
    /// XP total (define nível e forma).
    pub tokens: u32,
    /// Corações, de 0 a 4.
    pub hearts: u8,
    /// Alegria, de 0 a 100.
    pub joy: u8,
    /// Energia, de 0 a 100.
    pub energy: u8,
    /// Moedas, de 0 a 999.
    pub coins: u16,
    /// Agentes: 0 calmo, 1 trabalhando, 2 esperando você, 3 erro.
    pub ai: u8,
    /// Cenário: 0 luar, 1 entardecer, 2 alvorada.
    pub scene: u8,
    /// Dormindo.
    pub sleep: bool,
}

impl PetSnapshot {
    /// Põe cada campo dentro da faixa que a placa aceita.
    pub fn clamped(self) -> Self {
        Self {
            tokens: self.tokens,
            hearts: self.hearts.min(4),
            joy: self.joy.min(100),
            energy: self.energy.min(100),
            coins: self.coins.min(999),
            ai: self.ai.min(3),
            scene: self.scene.min(2),
            sleep: self.sleep,
        }
    }
}

/// Monta o pacote `0x07` para a placa.
pub fn encode_pet_packet(snapshot: &PetSnapshot) -> Vec<u8> {
    let s = snapshot.clamped();
    let payload = format!(
        "{{\"t\":{},\"h\":{},\"j\":{},\"e\":{},\"c\":{},\"a\":{},\"s\":{},\"z\":{}}}",
        s.tokens,
        s.hearts,
        s.joy,
        s.energy,
        s.coins,
        s.ai,
        s.scene,
        u8::from(s.sleep)
    );
    encode_tkb1(ESP32_PKT_PET_STATE, payload.as_bytes())
}

/// O que a placa disse (pacote `0x11`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BoardPetEvent {
    /// `feed`, `play`, `sleep`, `wake`, `pet`, `game` ou `hello`.
    pub cmd: String,
    /// Argumento do comando: índice da comida em `feed`, pontos em `game`.
    pub arg: Option<u32>,
    /// Estado da placa, só no `hello`.
    pub snapshot: Option<PetSnapshot>,
}

const KNOWN_COMMANDS: [&str; 7] = ["feed", "play", "sleep", "wake", "pet", "game", "hello"];

/// Lê `{"cmd":"...","arg":N}` ou o `hello`; recusa comandos fora da lista e `hello` sem os campos.
fn parse_event(payload: &[u8]) -> Option<BoardPetEvent> {
    let text = std::str::from_utf8(payload).ok()?;
    let cmd = parse_str_field(text, "cmd")?;
    if !KNOWN_COMMANDS.contains(&cmd) {
        return None;
    }
    let small = |key: &str, max: u64| parse_u64_field(text, key).map(|v| v.min(max));
    if cmd == "hello" {
        let tokens = parse_u64_field(text, "t")?.min(u64::from(u32::MAX));
        let snapshot = PetSnapshot {
            tokens: tokens as u32,
            hearts: small("h", 4).unwrap_or(3) as u8,
            joy: small("j", 100).unwrap_or(70) as u8,
            energy: small("e", 100).unwrap_or(80) as u8,
            coins: small("c", 999).unwrap_or(0) as u16,
            ai: 0,
            scene: 0,
            sleep: small("z", 1).unwrap_or(0) == 1,
        };
        return Some(BoardPetEvent { cmd: cmd.to_owned(), arg: None, snapshot: Some(snapshot) });
    }
    Some(BoardPetEvent {
        cmd: cmd.to_owned(),
        arg: small("arg", 99_999).map(|v| v as u32),
        snapshot: None,
    })
}

/// Leitor incremental dos pacotes `0x11` vindos da porta serial.
///
/// A porta USB-JTAG também carrega o log de texto do firmware; só passa pacote `TKB1` completo, do tipo `0x11` e com CRC-32 válido.
#[derive(Default)]
pub struct PetEventReader {
    buf: Vec<u8>,
}

impl PetEventReader {
    /// Cria um leitor vazio.
    pub fn new() -> Self {
        Self::default()
    }

    /// Acrescenta bytes lidos da porta e devolve os eventos completos e válidos.
    pub fn feed(&mut self, bytes: &[u8]) -> Vec<BoardPetEvent> {
        self.buf.extend_from_slice(bytes);
        if self.buf.len() > READER_MAX_BUFFER {
            let cut = self.buf.len() - READER_MAX_BUFFER;
            self.buf.drain(..cut);
        }
        let mut events = Vec::new();
        loop {
            let Some(start) = find_magic(&self.buf) else {
                // Guarda até 3 bytes finais: podem ser o começo de um magic partido entre leituras.
                let keep = self.buf.len().min(3);
                let cut = self.buf.len() - keep;
                self.buf.drain(..cut);
                break;
            };
            if start > 0 {
                self.buf.drain(..start);
            }
            if self.buf.len() < TKB1_HEADER_BYTES {
                break;
            }
            let kind = self.buf[4];
            let size = u32::from_le_bytes([self.buf[11], self.buf[12], self.buf[13], self.buf[14]]) as usize;
            if kind != ESP32_PKT_PET_COMMAND || size == 0 || size > MAX_PAYLOAD {
                self.buf.drain(..1);
                continue;
            }
            if self.buf.len() < TKB1_HEADER_BYTES + size {
                break;
            }
            let crc = u32::from_le_bytes([self.buf[15], self.buf[16], self.buf[17], self.buf[18]]);
            let payload = &self.buf[TKB1_HEADER_BYTES..TKB1_HEADER_BYTES + size];
            if crc32_ieee(payload) != crc {
                self.buf.drain(..1);
                continue;
            }
            if let Some(event) = parse_event(payload) {
                events.push(event);
            }
            self.buf.drain(..TKB1_HEADER_BYTES + size);
        }
        events
    }
}

/// Ponto de encontro entre o app (que manda o estado e busca os eventos) e a porta serial (que envia e lê).
pub struct DeckPetBridge {
    state: Mutex<Option<(PetSnapshot, Instant)>>,
    events: Mutex<VecDeque<BoardPetEvent>>,
    version: AtomicU64,
}

impl Default for DeckPetBridge {
    fn default() -> Self {
        Self::new()
    }
}

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

impl DeckPetBridge {
    /// Cria a ponte vazia.
    pub fn new() -> Self {
        Self { state: Mutex::new(None), events: Mutex::new(VecDeque::new()), version: AtomicU64::new(0) }
    }

    /// Guarda o estado enviado pelo app. A versão só sobe quando o conteúdo muda (o envio à placa é imediato nesse caso).
    pub fn set_state(&self, snapshot: PetSnapshot) {
        let snapshot = snapshot.clamped();
        let mut guard = lock(&self.state);
        let changed = guard.as_ref().map(|(old, _)| *old != snapshot).unwrap_or(true);
        *guard = Some((snapshot, Instant::now()));
        if changed {
            self.version.fetch_add(1, Ordering::SeqCst);
        }
    }

    /// Contador que sobe a cada mudança de estado; o envio automático usa para não esperar o próximo ciclo.
    pub fn version(&self) -> u64 {
        self.version.load(Ordering::SeqCst)
    }

    /// Pacote `0x07` com o último estado, ou nada se o app ainda não mandou ou parou de renovar.
    pub fn encode_packet(&self) -> Option<Vec<u8>> {
        let guard = lock(&self.state);
        let (snapshot, at) = guard.as_ref()?;
        if at.elapsed() > STATE_MAX_AGE {
            return None;
        }
        Some(encode_pet_packet(snapshot))
    }

    /// Guarda um evento lido da placa para o app buscar.
    pub fn push_event(&self, event: BoardPetEvent) {
        let mut queue = lock(&self.events);
        // Vários `hello` seguidos não servem de nada: fica só o mais novo.
        if event.cmd == "hello" {
            queue.retain(|e| e.cmd != "hello");
        }
        if queue.len() >= MAX_QUEUE {
            queue.pop_front();
        }
        queue.push_back(event);
    }

    /// Entrega e esvazia a fila de eventos da placa.
    pub fn take_events(&self) -> Vec<BoardPetEvent> {
        lock(&self.events).drain(..).collect()
    }
}

/// Ponte única do processo.
pub fn deck_pet() -> &'static DeckPetBridge {
    static BRIDGE: OnceLock<DeckPetBridge> = OnceLock::new();
    BRIDGE.get_or_init(DeckPetBridge::new)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> PetSnapshot {
        PetSnapshot { tokens: 1_234_567, hearts: 3, joy: 70, energy: 55, coins: 12, ai: 2, scene: 1, sleep: true }
    }

    fn board_packet(payload: &str) -> Vec<u8> {
        encode_tkb1(ESP32_PKT_PET_COMMAND, payload.as_bytes())
    }

    #[test]
    fn pacote_07_leva_o_estado_no_formato_que_a_placa_le() {
        let p = encode_pet_packet(&sample());
        assert_eq!(&p[..4], crate::esp32_rgb565::ESP32_WIRE_MAGIC);
        assert_eq!(p[4], ESP32_PKT_PET_STATE);
        let payload = std::str::from_utf8(&p[TKB1_HEADER_BYTES..]).unwrap();
        assert_eq!(payload, "{\"t\":1234567,\"h\":3,\"j\":70,\"e\":55,\"c\":12,\"a\":2,\"s\":1,\"z\":1}");
        let size = u32::from_le_bytes([p[11], p[12], p[13], p[14]]) as usize;
        assert_eq!(size, payload.len());
        let crc = u32::from_le_bytes([p[15], p[16], p[17], p[18]]);
        assert_eq!(crc, crc32_ieee(payload.as_bytes()));
    }

    #[test]
    fn campos_fora_da_faixa_sao_limitados() {
        let s = PetSnapshot { tokens: u32::MAX, hearts: 9, joy: 250, energy: 101, coins: 5000, ai: 7, scene: 4, sleep: false };
        let p = encode_pet_packet(&s);
        let payload = std::str::from_utf8(&p[TKB1_HEADER_BYTES..]).unwrap();
        assert_eq!(payload, "{\"t\":4294967295,\"h\":4,\"j\":100,\"e\":100,\"c\":999,\"a\":3,\"s\":2,\"z\":0}");
    }

    #[test]
    fn leitor_entende_toque_com_argumento_e_sem() {
        let mut r = PetEventReader::new();
        let mut bytes = board_packet("{\"cmd\":\"feed\",\"arg\":4}");
        bytes.extend(board_packet("{\"cmd\":\"pet\"}"));
        bytes.extend(board_packet("{\"cmd\":\"game\",\"arg\":23}"));
        let ev = r.feed(&bytes);
        assert_eq!(ev.len(), 3);
        assert_eq!((ev[0].cmd.as_str(), ev[0].arg), ("feed", Some(4)));
        assert_eq!((ev[1].cmd.as_str(), ev[1].arg), ("pet", None));
        assert_eq!((ev[2].cmd.as_str(), ev[2].arg), ("game", Some(23)));
    }

    #[test]
    fn hello_traz_o_estado_da_placa() {
        let mut r = PetEventReader::new();
        let ev = r.feed(&board_packet("{\"cmd\":\"hello\",\"t\":8300000,\"h\":2,\"j\":40,\"e\":90,\"c\":31,\"z\":0}"));
        assert_eq!(ev.len(), 1);
        let s = ev[0].snapshot.unwrap();
        assert_eq!((s.tokens, s.hearts, s.joy, s.energy, s.coins, s.sleep), (8_300_000, 2, 40, 90, 31, false));
        // sem o XP o hello não vale
        assert!(r.feed(&board_packet("{\"cmd\":\"hello\",\"h\":2}")).is_empty());
    }

    #[test]
    fn leitor_ignora_log_texto_pacote_de_outro_tipo_crc_ruim_e_comando_desconhecido() {
        let mut r = PetEventReader::new();
        let mut bytes = b"I (123) tokibi: boot ok\r\n".to_vec();
        bytes.extend(encode_tkb1(0x10, b"{\"id\":1,\"decision\":\"allow\"}"));
        let mut ruim = board_packet("{\"cmd\":\"wake\"}");
        let last = ruim.len() - 1;
        ruim[last] ^= 0xFF;
        bytes.extend(ruim);
        bytes.extend(board_packet("{\"cmd\":\"apagar\"}"));
        bytes.extend(board_packet("{\"cmd\":\"sleep\"}"));
        let ev = r.feed(&bytes);
        assert_eq!(ev.len(), 1);
        assert_eq!(ev[0].cmd, "sleep");
    }

    #[test]
    fn leitor_junta_pacote_partido_em_varias_leituras() {
        let mut r = PetEventReader::new();
        let bytes = board_packet("{\"cmd\":\"feed\",\"arg\":2}");
        let mut got = Vec::new();
        for chunk in bytes.chunks(3) {
            got.extend(r.feed(chunk));
        }
        assert_eq!(got.len(), 1);
        assert_eq!(got[0].arg, Some(2));
    }

    #[test]
    fn ponte_so_envia_depois_do_app_mandar_e_sobe_versao_so_na_mudanca() {
        let b = DeckPetBridge::new();
        assert!(b.encode_packet().is_none());
        assert_eq!(b.version(), 0);
        b.set_state(sample());
        assert_eq!(b.version(), 1);
        assert!(b.encode_packet().is_some());
        b.set_state(sample());
        assert_eq!(b.version(), 1, "mesmo estado não é mudança");
        b.set_state(PetSnapshot { coins: 13, ..sample() });
        assert_eq!(b.version(), 2);
    }

    #[test]
    fn estado_velho_nao_vai_mais_para_a_placa() {
        let b = DeckPetBridge::new();
        b.set_state(sample());
        {
            let mut g = b.state.lock().unwrap();
            let (s, _) = g.take().unwrap();
            *g = Some((s, Instant::now() - STATE_MAX_AGE - Duration::from_secs(1)));
        }
        assert!(b.encode_packet().is_none());
    }

    #[test]
    fn fila_guarda_so_o_hello_mais_novo_e_tem_teto() {
        let b = DeckPetBridge::new();
        let hello = |t: u32| BoardPetEvent {
            cmd: "hello".into(),
            arg: None,
            snapshot: Some(PetSnapshot { tokens: t, ..Default::default() }),
        };
        b.push_event(hello(1));
        b.push_event(BoardPetEvent { cmd: "pet".into(), arg: None, snapshot: None });
        b.push_event(hello(2));
        let ev = b.take_events();
        assert_eq!(ev.len(), 2);
        assert_eq!(ev[0].cmd, "pet");
        assert_eq!(ev[1].snapshot.unwrap().tokens, 2);
        assert!(b.take_events().is_empty());
        for i in 0..(MAX_QUEUE + 10) {
            b.push_event(BoardPetEvent { cmd: "feed".into(), arg: Some(i as u32), snapshot: None });
        }
        let ev = b.take_events();
        assert_eq!(ev.len(), MAX_QUEUE);
        assert_eq!(ev[0].arg, Some(10));
    }
}
