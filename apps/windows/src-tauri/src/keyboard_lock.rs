//! Trava do teclado: engole todas as teclas por um tempo limitado, para limpar o teclado sem digitar.
//!
//! O gancho de teclado só descarta os eventos: nenhuma tecla é lida, guardada ou registrada. A trava termina
//! sozinha ao fim do tempo (no máximo `MAX_SECONDS`), quando o widget pede para destravar ou quando o app fecha.
//! Ctrl + Alt + Del continua funcionando, porque o Windows não o entrega a ganchos.

use std::{
    ptr::null_mut,
    sync::{mpsc, Mutex},
    thread,
    time::Duration,
};

use windows_sys::Win32::{
    Foundation::{LPARAM, LRESULT, WPARAM},
    System::Threading::GetCurrentThreadId,
    UI::WindowsAndMessaging::{
        CallNextHookEx, GetMessageW, PeekMessageW, PostThreadMessageW, SetWindowsHookExW, UnhookWindowsHookEx, MSG, PM_NOREMOVE,
        WH_KEYBOARD_LL, WM_QUIT,
    },
};

/// Menor duração aceita, em segundos.
const MIN_SECONDS: u32 = 10;
/// Maior duração aceita, em segundos: a trava nunca passa disso.
pub(crate) const MAX_SECONDS: u32 = 300;

/// Trava em andamento: qual thread guarda o gancho e a geração, para o relógio não encerrar uma trava mais nova.
struct ActiveLock {
    thread_id: u32,
    generation: u64,
}

/// Trava atual e contador de gerações; protegidos juntos.
static STATE: Mutex<(Option<ActiveLock>, u64)> = Mutex::new((None, 0));

/// Procedimento do gancho: descarta toda tecla recebida.
///
/// # Parâmetros
/// - `code`: o Windows só pede tratamento quando é `>= 0`; negativo deve seguir adiante.
/// - `wparam`, `lparam`: dados do evento, repassados sem leitura quando não é para tratar.
unsafe extern "system" fn swallow_keys(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if code >= 0 {
        return 1;
    }
    // SAFETY: repasse padrão do gancho para o próximo da cadeia.
    unsafe { CallNextHookEx(null_mut(), code, wparam, lparam) }
}

/// Trava o teclado por `seconds` segundos (limitado entre `MIN_SECONDS` e `MAX_SECONDS`).
///
/// # Parâmetros
/// - `seconds`: duração pedida.
///
/// # Retorno
/// A duração realmente usada, ou uma frase curta de erro (já travado ou gancho recusado pelo Windows).
pub(crate) fn start(seconds: u32) -> Result<u32, &'static str> {
    let seconds = seconds.clamp(MIN_SECONDS, MAX_SECONDS);
    let generation = {
        let mut state = STATE.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        if state.0.is_some() {
            return Err("O teclado já está travado.");
        }
        state.1 += 1;
        state.1
    };
    let (ready_tx, ready_rx) = mpsc::channel::<Result<u32, &'static str>>();
    thread::spawn(move || {
        // O gancho precisa viver numa thread com laço de mensagens próprio.
        // SAFETY: gancho global de baixo nível sem módulo; o procedimento é `extern "system"` e vive o programa todo.
        let hook = unsafe { SetWindowsHookExW(WH_KEYBOARD_LL, Some(swallow_keys), null_mut(), 0) };
        if hook.is_null() {
            let _ = ready_tx.send(Err("O Windows não permitiu travar o teclado."));
            return;
        }
        // SAFETY: `MSG` zerada é um valor válido; `PeekMessageW` só garante que a fila de mensagens da thread exista.
        let mut message: MSG = unsafe { std::mem::zeroed() };
        unsafe { PeekMessageW(&mut message, null_mut(), 0, 0, PM_NOREMOVE) };
        // SAFETY: lê o identificador da thread atual.
        let thread_id = unsafe { GetCurrentThreadId() };
        {
            let mut state = STATE.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
            state.0 = Some(ActiveLock { thread_id, generation });
        }
        let _ = ready_tx.send(Ok(thread_id));
        // Espera a mensagem de saída (`WM_QUIT`) enviada pelo relógio ou por `stop`.
        // SAFETY: `message` é válida durante a chamada.
        while unsafe { GetMessageW(&mut message, null_mut(), 0, 0) } > 0 {}
        // SAFETY: `hook` veio de `SetWindowsHookExW` nesta thread e ainda não foi removido.
        unsafe { UnhookWindowsHookEx(hook) };
        let mut state = STATE.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        if state.0.as_ref().is_some_and(|active| active.generation == generation) {
            state.0 = None;
        }
    });
    let thread_id = match ready_rx.recv_timeout(Duration::from_secs(3)) {
        Ok(Ok(id)) => id,
        Ok(Err(error)) => return Err(error),
        Err(_) => return Err("O Windows não respondeu ao travar o teclado."),
    };
    // Relógio: encerra esta trava ao fim do tempo, a menos que já tenha sido destravada e outra tenha começado.
    thread::spawn(move || {
        thread::sleep(Duration::from_secs(u64::from(seconds)));
        let still_this_lock = {
            let state = STATE.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
            state.0.as_ref().is_some_and(|active| active.generation == generation)
        };
        if still_this_lock {
            // SAFETY: pede à thread do gancho que saia do laço de mensagens.
            unsafe { PostThreadMessageW(thread_id, WM_QUIT, 0, 0) };
        }
    });
    Ok(seconds)
}

/// Destrava o teclado agora; não faz nada se não houver trava.
pub(crate) fn stop() {
    let thread_id = {
        let state = STATE.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        state.0.as_ref().map(|active| active.thread_id)
    };
    if let Some(thread_id) = thread_id {
        // SAFETY: pede à thread do gancho que saia do laço de mensagens.
        unsafe { PostThreadMessageW(thread_id, WM_QUIT, 0, 0) };
    }
}

/// Lê, na configuração JSON do widget, quantos segundos a trava dura.
///
/// # Parâmetros
/// - `config`: JSON guardado no cartão ou no item da barra, com `{"seconds": n}`.
///
/// # Retorno
/// Um dos valores oferecidos no formulário (15, 30, 60, 120 ou 300); qualquer outra coisa vira 30.
pub(crate) fn seconds_from_config(config: &str) -> u32 {
    let value: serde_json::Value = serde_json::from_str(config).unwrap_or(serde_json::Value::Null);
    match value.get("seconds").and_then(serde_json::Value::as_u64) {
        Some(15) => 15,
        Some(60) => 60,
        Some(120) => 120,
        Some(300) => 300,
        _ => 30,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn duration_comes_only_from_the_offered_values() {
        assert_eq!(seconds_from_config(r#"{"seconds":60}"#), 60);
        assert_eq!(seconds_from_config(r#"{"seconds":300}"#), 300);
        assert_eq!(seconds_from_config(r#"{"seconds":9999}"#), 30);
        assert_eq!(seconds_from_config(r#"{"seconds":"60"}"#), 30);
        assert_eq!(seconds_from_config("não é json"), 30);
        assert_eq!(seconds_from_config("{}"), 30);
    }

    #[test]
    fn requested_duration_is_clamped() {
        assert_eq!(1u32.clamp(MIN_SECONDS, MAX_SECONDS), MIN_SECONDS);
        assert_eq!(10_000u32.clamp(MIN_SECONDS, MAX_SECONDS), MAX_SECONDS);
    }
}
