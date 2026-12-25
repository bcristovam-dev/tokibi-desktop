//! Histórico curto da área de transferência para o widget Área de transferência.
//!
//! Regras de privacidade (todas aplicadas aqui, no Core):
//! - o histórico só existe na memória do app: nunca vai para o disco e some ao fechar;
//! - guarda no máximo `MAX_ITEMS` textos de até `MAX_UNITS` caracteres, e esquece cada um depois de `MAX_AGE`;
//! - ignora o que os gerenciadores de senha e o próprio Tokibi marcam como "não registrar"
//!   (`ExcludeClipboardContentFromMonitorProcessing` e `CanIncludeInClipboardHistory`);
//! - só olha a área de transferência enquanto o widget pede a lista, e o que já estava copiado antes do primeiro
//!   pedido nunca entra;
//! - a janela do widget recebe uma prévia curta e um número de item; o texto inteiro só sai do Core de volta para a
//!   área de transferência, quando o usuário escolhe o item.

use std::{
    sync::Mutex,
    time::{Duration, Instant},
};

use serde::Serialize;
use windows::{
    core::PCWSTR,
    Win32::{
        Foundation::HGLOBAL,
        System::{
            DataExchange::{GetClipboardData, GetClipboardSequenceNumber, IsClipboardFormatAvailable, OpenClipboard, RegisterClipboardFormatW},
            Memory::{GlobalLock, GlobalSize, GlobalUnlock},
            Ole::CF_UNICODETEXT,
        },
    },
};

use crate::credential_vault::ClipboardGuard;

/// Itens guardados ao mesmo tempo.
const MAX_ITEMS: usize = 5;
/// Tamanho máximo, em unidades UTF-16, de um texto guardado; textos maiores são ignorados.
const MAX_UNITS: usize = 300;
/// Tempo que um item fica no histórico.
const MAX_AGE: Duration = Duration::from_secs(30 * 60);
/// Caracteres da prévia mostrada ao widget.
const PREVIEW_CHARS: usize = 60;

/// Item guardado.
struct Entry {
    id: u64,
    text: String,
    at: Instant,
}

/// Estado do histórico.
struct History {
    /// Último número de sequência da área de transferência visto; `None` antes do primeiro pedido.
    last_seq: Option<u32>,
    next_id: u64,
    paused: bool,
    items: Vec<Entry>,
}

static HISTORY: Mutex<History> = Mutex::new(History { last_seq: None, next_id: 1, paused: false, items: Vec::new() });

/// Item como o widget o vê: número, prévia curta e idade.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipView {
    pub id: u64,
    pub preview: String,
    pub age_secs: u64,
}

/// Estado devolvido ao widget.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipSnapshot {
    pub paused: bool,
    pub items: Vec<ClipView>,
}

/// Monta a prévia de um texto: uma linha só, sem caracteres de controle e com no máximo `PREVIEW_CHARS` caracteres.
///
/// # Parâmetros
/// - `text`: texto guardado.
fn preview_of(text: &str) -> String {
    let flat: String = text.chars().map(|c| if c.is_control() { ' ' } else { c }).collect();
    let flat = flat.split_whitespace().collect::<Vec<_>>().join(" ");
    if flat.chars().count() > PREVIEW_CHARS {
        let cut: String = flat.chars().take(PREVIEW_CHARS).collect();
        format!("{cut}…")
    } else {
        flat
    }
}

/// Põe `text` no começo da lista, sem repetir, respeitando o limite de itens.
///
/// # Parâmetros
/// - `history`: histórico a atualizar.
/// - `text`: texto novo, já aceito.
fn push_item(history: &mut History, text: String) {
    history.items.retain(|entry| entry.text != text);
    let id = history.next_id;
    history.next_id += 1;
    history.items.insert(0, Entry { id, text, at: Instant::now() });
    history.items.truncate(MAX_ITEMS);
}

/// Texto UTF-16 terminado em NUL para as chamadas do Windows.
fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain([0]).collect()
}

/// Diz se o conteúdo atual da área de transferência pede para não ser registrado.
/// A área de transferência já precisa estar aberta por esta thread.
fn marked_private() -> bool {
    ["ExcludeClipboardContentFromMonitorProcessing", "CanIncludeInClipboardHistory"].iter().any(|name| {
        let name = wide(name);
        // SAFETY: `name` termina em NUL e vive durante as chamadas.
        let format = unsafe { RegisterClipboardFormatW(PCWSTR(name.as_ptr())) };
        // Se o formato existe no conteúdo atual, o conteúdo foi marcado: melhor não guardar.
        format != 0 && unsafe { IsClipboardFormatAvailable(format) }.is_ok()
    })
}

/// Número que o Windows muda a cada cópia, sem ler o conteúdo.
pub(crate) fn sequence() -> u32 {
    // SAFETY: só lê o contador de mudanças da área de transferência.
    unsafe { GetClipboardSequenceNumber() }
}

/// Lê o texto atual da área de transferência, se for texto curto e não marcado como privado.
///
/// # Parâmetros
/// - `limit`: maior texto aceito, em unidades UTF-16.
///
/// # Retorno
/// O texto, ou `None` se estiver vazio, for grande demais, estiver marcado ou a área estiver ocupada.
pub(crate) fn read_text(limit: usize) -> Option<String> {
    let mut opened = false;
    // Outra janela pode estar usando a área de transferência; tenta poucas vezes e deixa para o próximo pedido.
    for _ in 0..3 {
        // SAFETY: associa a área de transferência à thread atual até o fechamento pela guarda abaixo.
        if unsafe { OpenClipboard(None) }.is_ok() {
            opened = true;
            break;
        }
        std::thread::sleep(Duration::from_millis(10));
    }
    if !opened {
        return None;
    }
    let _guard = ClipboardGuard(true);
    if marked_private() {
        return None;
    }
    let format = u32::from(CF_UNICODETEXT.0);
    // SAFETY: a área de transferência está aberta por esta thread.
    if unsafe { IsClipboardFormatAvailable(format) }.is_err() {
        return None;
    }
    // SAFETY: idem; o identificador pertence ao sistema e só é lido enquanto a área estiver aberta.
    let handle = unsafe { GetClipboardData(format) }.ok()?;
    let block = HGLOBAL(handle.0);
    // SAFETY: `block` é o bloco devolvido pelo sistema; o tamanho limita a leitura abaixo.
    let capacity = unsafe { GlobalSize(block) } / 2;
    // SAFETY: bloqueia o bloco para leitura; liberado logo depois.
    let pointer = unsafe { GlobalLock(block) } as *const u16;
    if pointer.is_null() {
        return None;
    }
    let mut units: Vec<u16> = Vec::new();
    let mut too_long = false;
    // Lê até o NUL, sem passar do tamanho do bloco nem do limite de caracteres.
    for index in 0..capacity {
        // SAFETY: `index < capacity`, e `capacity` é o tamanho do bloco em unidades de 2 bytes.
        let unit = unsafe { *pointer.add(index) };
        if unit == 0 {
            break;
        }
        if units.len() >= limit {
            too_long = true;
            break;
        }
        units.push(unit);
    }
    // SAFETY: desfaz o `GlobalLock` acima.
    let _ = unsafe { GlobalUnlock(block) };
    if too_long {
        return None;
    }
    let text = String::from_utf16(&units).ok()?;
    if text.trim().is_empty() {
        None
    } else {
        Some(text)
    }
}

/// Atualiza o histórico se a área de transferência mudou desde o último pedido e devolve o estado atual.
/// Esquece itens com mais de 30 minutos. O primeiro pedido só marca o ponto de partida: não lê o que já estava copiado.
pub(crate) fn snapshot() -> ClipSnapshot {
    let mut history = HISTORY.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    let sequence = sequence();
    let changed = history.last_seq.is_some_and(|last| last != sequence);
    history.last_seq = Some(sequence);
    if changed && !history.paused {
        if let Some(text) = read_text(MAX_UNITS) {
            push_item(&mut history, text);
        }
    }
    history.items.retain(|entry| entry.at.elapsed() < MAX_AGE);
    ClipSnapshot {
        paused: history.paused,
        items: history
            .items
            .iter()
            .map(|entry| ClipView { id: entry.id, preview: preview_of(&entry.text), age_secs: entry.at.elapsed().as_secs() })
            .collect(),
    }
}

/// Copia de volta para a área de transferência o item `id`; o usuário cola com Ctrl + V, nada é colado sozinho.
///
/// # Parâmetros
/// - `id`: número do item, como listado pelo Core.
pub(crate) fn copy_back(id: u64) -> Result<(), String> {
    let text = {
        let history = HISTORY.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        history.items.iter().find(|entry| entry.id == id).map(|entry| entry.text.clone())
    };
    let text = text.ok_or("Esse item já saiu do histórico.")?;
    crate::widget_launch::copy_text(&text).map_err(str::to_owned)
}

/// Pausa, retoma ou limpa o histórico.
///
/// # Parâmetros
/// - `action`: `pause`, `resume` ou `clear`; qualquer outra palavra é recusada.
pub(crate) fn control(action: &str) -> Result<(), &'static str> {
    let mut history = HISTORY.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    match action {
        "pause" => history.paused = true,
        "resume" => history.paused = false,
        "clear" => history.items.clear(),
        _ => return Err("Ação desconhecida."),
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn preview_is_one_short_line() {
        assert_eq!(preview_of("linha um\nlinha\tdois"), "linha um linha dois");
        assert_eq!(preview_of("  espaços   demais  "), "espaços demais");
        let long = "a".repeat(PREVIEW_CHARS + 20);
        assert_eq!(preview_of(&long).chars().count(), PREVIEW_CHARS + 1);
        assert!(preview_of(&long).ends_with('…'));
    }

    #[test]
    fn history_keeps_few_distinct_items_newest_first() {
        let mut history = History { last_seq: None, next_id: 1, paused: false, items: Vec::new() };
        for number in 0..8 {
            push_item(&mut history, format!("item {number}"));
        }
        assert_eq!(history.items.len(), MAX_ITEMS);
        assert_eq!(history.items[0].text, "item 7");
        push_item(&mut history, "item 5".to_owned());
        assert_eq!(history.items.len(), MAX_ITEMS);
        assert_eq!(history.items[0].text, "item 5");
        assert_eq!(history.items.iter().filter(|entry| entry.text == "item 5").count(), 1);
    }

    #[test]
    fn control_accepts_only_known_actions() {
        assert!(control("pause").is_ok());
        assert!(control("resume").is_ok());
        assert!(control("clear").is_ok());
        assert!(control("apagar tudo").is_err());
    }
}
