//! Caminho placa → PC dos toques nos cartões (pacote `TKB1` tipo `0x12`) e o pomodoro que a placa controla.
//!
//! A placa nunca manda comandos livres: só um conjunto fechado de ações, e para atalhos apenas a
//! posição da tecla tocada. Quem decide o que ela significa é a configuração que está no PC.

use std::collections::VecDeque;
use std::sync::{Mutex, MutexGuard, OnceLock};
use std::time::Instant;

use crate::esp32_rgb565::{ESP32_WIRE_MAGIC, crc32_ieee};

/// Tipo do pacote `TKB1` de toque em um cartão.
pub const ESP32_PKT_BOARD_ACTION: u8 = 0x12;
const HEADER_BYTES: usize = 19;
const MAX_PAYLOAD: usize = 120;
const MAX_BUFFER: usize = 1_024;
const MAX_QUEUE: usize = 16;
/// Duração do bloco de foco e da pausa, em segundos.

/// Ação pedida por um toque na placa.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BoardAction {
    /// Faixa anterior.
    MediaPrevious,
    /// Tocar ou pausar.
    MediaPlayPause,
    /// Próxima faixa.
    MediaNext,
    /// Volume principal do PC, de 0 a 100.
    Volume(u8),
    /// Silenciar ou voltar o som.
    Mute,
    /// Iniciar, pausar ou continuar o pomodoro.
    FocusToggle,
    /// Voltar o pomodoro para o começo.
    FocusReset,
    /// Tecla de atalho: página, célula do cartão e posição da tecla dentro dele.
    Key { page: u8, col: u8, row: u8, index: u8 },
    /// Barra deslizante de um cartão de controles (mixer, brilho, microfone...): posição da linha e valor de 0 a 100.
    Level { page: u8, col: u8, row: u8, index: u8, percent: u8 },
    /// Toque no ícone de uma linha de controle (silenciar ou ligar).
    LevelMute { page: u8, col: u8, row: u8, index: u8 },
    /// Arrasto da tela para a direita: página anterior da placa.
    PagePrevious,
    /// Arrasto da tela para a esquerda: página seguinte da placa.
    PageNext,
}

/// Lê um número inteiro `"chave":N` de um JSON pequeno gerado pela própria placa.
fn number(text: &str, key: &str) -> Option<u32> {
    let mark = format!("\"{key}\":");
    let rest = &text[text.find(&mark)? + mark.len()..];
    let digits: String = rest.chars().take_while(char::is_ascii_digit).collect();
    if digits.is_empty() || digits.len() > 6 {
        return None;
    }
    digits.parse().ok()
}

/// Traduz o conteúdo de um pacote `0x12`; qualquer coisa fora da lista é descartada.
fn parse_action(payload: &[u8]) -> Option<BoardAction> {
    let text = std::str::from_utf8(payload).ok()?;
    let mark = "\"a\":\"";
    let rest = &text[text.find(mark)? + mark.len()..];
    let name = &rest[..rest.find('"')?];
    let small = |key: &str, max: u32| number(text, key).filter(|v| *v <= max).map(|v| v as u8);
    Some(match name {
        "prev" => BoardAction::MediaPrevious,
        "play" => BoardAction::MediaPlayPause,
        "next" => BoardAction::MediaNext,
        "vol" => BoardAction::Volume(small("v", 100)?),
        "mute" => BoardAction::Mute,
        "focus" => BoardAction::FocusToggle,
        "focus_reset" => BoardAction::FocusReset,
        "page_prev" => BoardAction::PagePrevious,
        "page_next" => BoardAction::PageNext,
        "key" => BoardAction::Key {
            page: small("p", 63)?,
            col: small("c", 3)?,
            row: small("r", 2)?,
            index: small("k", 15)?,
        },
        "lvl" => BoardAction::Level {
            page: small("p", 63)?,
            col: small("c", 3)?,
            row: small("r", 2)?,
            index: small("k", 15)?,
            percent: small("v", 100)?,
        },
        "lvm" => BoardAction::LevelMute {
            page: small("p", 63)?,
            col: small("c", 3)?,
            row: small("r", 2)?,
            index: small("k", 15)?,
        },
        _ => return None,
    })
}

/// Leitor incremental dos pacotes `0x12` vindos da porta serial (que também carrega o log do firmware).
#[derive(Default)]
pub struct BoardActionReader {
    buf: Vec<u8>,
}

impl BoardActionReader {
    /// Cria um leitor vazio.
    #[must_use]
    pub fn new() -> Self {
        Self::default()
    }

    /// Acrescenta bytes lidos da porta e devolve as ações completas e com CRC-32 válido.
    ///
    /// # Parâmetros
    /// - `bytes`: trecho recém-lido da porta (entrada).
    pub fn feed(&mut self, bytes: &[u8]) -> Vec<BoardAction> {
        self.buf.extend_from_slice(bytes);
        if self.buf.len() > MAX_BUFFER {
            let cut = self.buf.len() - MAX_BUFFER;
            self.buf.drain(..cut);
        }
        let mut actions = Vec::new();
        // Consome o buffer pacote a pacote até sobrar só um começo incompleto.
        loop {
            let Some(start) = self.buf.windows(4).position(|w| w == ESP32_WIRE_MAGIC) else {
                let keep = self.buf.len().min(3);
                let cut = self.buf.len() - keep;
                self.buf.drain(..cut);
                break;
            };
            self.buf.drain(..start);
            if self.buf.len() < HEADER_BYTES {
                break;
            }
            let size = u32::from_le_bytes([self.buf[11], self.buf[12], self.buf[13], self.buf[14]]) as usize;
            if self.buf[4] != ESP32_PKT_BOARD_ACTION || size == 0 || size > MAX_PAYLOAD {
                self.buf.drain(..1);
                continue;
            }
            if self.buf.len() < HEADER_BYTES + size {
                break;
            }
            let crc = u32::from_le_bytes([self.buf[15], self.buf[16], self.buf[17], self.buf[18]]);
            let payload = &self.buf[HEADER_BYTES..HEADER_BYTES + size];
            if crc32_ieee(payload) != crc {
                self.buf.drain(..1);
                continue;
            }
            if let Some(action) = parse_action(payload) {
                actions.push(action);
            }
            self.buf.drain(..HEADER_BYTES + size);
        }
        actions
    }
}

/// Fila entre a thread que lê a porta serial e a que executa as ações no app.
#[derive(Default)]
pub struct BoardActionQueue {
    items: Mutex<VecDeque<(Instant, BoardAction)>>,
}

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

impl BoardActionQueue {
    /// Guarda uma ação; volumes seguidos (arrastar o controle) viram só o mais novo.
    pub fn push(&self, action: BoardAction) {
        let mut queue = lock(&self.items);
        // Arrastar a mesma barra manda vários valores: só o último interessa.
        let same_drag = match (&action, queue.back().map(|(_, last)| last)) {
            (BoardAction::Volume(_), Some(BoardAction::Volume(_))) => true,
            (
                BoardAction::Level { page, col, row, index, .. },
                Some(BoardAction::Level { page: p, col: c, row: r, index: i, .. }),
            ) => (page, col, row, index) == (p, c, r, i),
            _ => false,
        };
        if same_drag {
            queue.pop_back();
        }
        if queue.len() >= MAX_QUEUE {
            queue.pop_front();
        }
        queue.push_back((Instant::now(), action));
    }

    /// Entrega e esvazia a fila, com a hora em que cada toque chegou.
    pub fn take(&self) -> Vec<(Instant, BoardAction)> {
        lock(&self.items).drain(..).collect()
    }
}

/// Valor recebido por `POST /api/push/<chave>`.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct PushedValue {
    pub key: String,
    pub value: String,
    pub unit: String,
    pub sub: String,
}

/// Dados que os cartões de leitura da placa pegam do estado do app (notificações, valor enviado por webhook, regras).
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct BoardFeed {
    /// Últimas notificações: título, texto e nível.
    pub notifications: Vec<(String, String, String)>,
    /// Valores recebidos por webhook, do mais recente ao mais antigo.
    pub pushed: Vec<PushedValue>,
    /// Regras que estão valendo agora.
    pub rules_live: u32,
    /// As regras estão pausadas pelo usuário.
    pub rules_paused: bool,
    /// Bateria enviada pelo celular: carga e se está carregando.
    pub phone_battery: Option<(u8, bool)>,
    /// Hora atual em segundos UNIX, usada pela agenda e pelos relógios de outras cidades.
    pub now_epoch: i64,
    /// Diferença de cada fuso escolhido na placa para a hora UTC, em minutos.
    pub zones: std::collections::BTreeMap<String, i32>,
}

fn feed_cell() -> &'static Mutex<BoardFeed> {
    static FEED: OnceLock<Mutex<BoardFeed>> = OnceLock::new();
    FEED.get_or_init(|| Mutex::new(BoardFeed::default()))
}

/// Guarda o retrato mais novo dos dados de leitura; o app chama antes de cada envio para a placa.
pub fn set_board_feed(feed: BoardFeed) {
    *lock(feed_cell()) = feed;
}

/// Cópia do retrato atual dos dados de leitura.
#[must_use]
pub fn board_feed() -> BoardFeed {
    lock(feed_cell()).clone()
}

/// Fila única do processo.
pub fn board_actions() -> &'static BoardActionQueue {
    static QUEUE: OnceLock<BoardActionQueue> = OnceLock::new();
    QUEUE.get_or_init(BoardActionQueue::default)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn taken(queue: &BoardActionQueue) -> Vec<BoardAction> {
        queue.take().into_iter().map(|(_, action)| action).collect()
    }

    fn packet(json: &str) -> Vec<u8> {
        let mut out = Vec::new();
        out.extend_from_slice(ESP32_WIRE_MAGIC);
        out.push(ESP32_PKT_BOARD_ACTION);
        out.extend_from_slice(&480u16.to_le_bytes());
        out.extend_from_slice(&320u16.to_le_bytes());
        out.extend_from_slice(&[0, 0]);
        out.extend_from_slice(&(json.len() as u32).to_le_bytes());
        out.extend_from_slice(&crc32_ieee(json.as_bytes()).to_le_bytes());
        out.extend_from_slice(json.as_bytes());
        out
    }

    #[test]
    fn reads_the_page_swipes_of_the_board() {
        let mut stream = Vec::new();
        stream.extend(packet("{\"a\":\"page_next\"}"));
        stream.extend(packet("{\"a\":\"page_prev\"}"));
        let mut reader = BoardActionReader::new();
        assert_eq!(reader.feed(&stream), vec![BoardAction::PageNext, BoardAction::PagePrevious]);
    }

    #[test]
    fn reads_level_actions_and_keeps_only_the_last_value_of_a_drag() {
        let mut stream = Vec::new();
        stream.extend(packet("{\"a\":\"lvl\",\"p\":0,\"c\":1,\"r\":0,\"k\":2,\"v\":10}"));
        stream.extend(packet("{\"a\":\"lvl\",\"p\":0,\"c\":1,\"r\":0,\"k\":2,\"v\":55}"));
        stream.extend(packet("{\"a\":\"lvl\",\"p\":0,\"c\":1,\"r\":0,\"k\":1,\"v\":70}"));
        stream.extend(packet("{\"a\":\"lvm\",\"p\":0,\"c\":1,\"r\":0,\"k\":1}"));
        stream.extend(packet("{\"a\":\"lvl\",\"p\":0,\"c\":1,\"r\":0,\"k\":1,\"v\":101}"));
        let mut reader = BoardActionReader::new();
        let queue = BoardActionQueue::default();
        for action in reader.feed(&stream) {
            queue.push(action);
        }
        assert_eq!(
            taken(&queue),
            vec![
                BoardAction::Level { page: 0, col: 1, row: 0, index: 2, percent: 55 },
                BoardAction::Level { page: 0, col: 1, row: 0, index: 1, percent: 70 },
                BoardAction::LevelMute { page: 0, col: 1, row: 0, index: 1 },
            ]
        );
    }

    #[test]
    fn reads_actions_split_across_reads_and_between_log_lines() {
        let mut stream = b"I (123) deck: log\r\n".to_vec();
        stream.extend(packet("{\"a\":\"play\"}"));
        stream.extend(packet("{\"a\":\"vol\",\"v\":35}"));
        stream.extend(packet("{\"a\":\"key\",\"p\":1,\"c\":2,\"r\":1,\"k\":3}"));
        let mut reader = BoardActionReader::new();
        let mut got = Vec::new();
        for chunk in stream.chunks(7) {
            got.extend(reader.feed(chunk));
        }
        assert_eq!(
            got,
            vec![
                BoardAction::MediaPlayPause,
                BoardAction::Volume(35),
                BoardAction::Key { page: 1, col: 2, row: 1, index: 3 },
            ]
        );
    }

    #[test]
    fn refuses_unknown_out_of_range_and_corrupted() {
        let mut reader = BoardActionReader::new();
        assert!(reader.feed(&packet("{\"a\":\"format\"}")).is_empty());
        assert!(reader.feed(&packet("{\"a\":\"vol\",\"v\":250}")).is_empty());
        assert!(reader.feed(&packet("{\"a\":\"key\",\"p\":0,\"c\":9,\"r\":0,\"k\":0}")).is_empty());
        let mut bad = packet("{\"a\":\"mute\"}");
        let last = bad.len() - 2;
        bad[last] ^= 1;
        assert!(reader.feed(&bad).is_empty());
        assert_eq!(reader.feed(&packet("{\"a\":\"mute\"}")), vec![BoardAction::Mute]);
    }

    #[test]
    fn queue_keeps_only_the_newest_volume_of_a_drag() {
        let queue = BoardActionQueue::default();
        queue.push(BoardAction::Volume(10));
        queue.push(BoardAction::Volume(20));
        queue.push(BoardAction::Mute);
        assert_eq!(taken(&queue), vec![BoardAction::Volume(20), BoardAction::Mute]);
    }

}
