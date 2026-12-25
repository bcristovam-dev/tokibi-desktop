//! Mouse do PC controlado pelo cartão Trackpad.
//!
//! A permissão já chega conferida. Um arraste mantém o botão pressionado só enquanto o celular continua
//! enviando pedidos: se ele sumir, o botão é solto sozinho.

use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};

use tokibi_contracts::gadgets_hub::GadgetsPointerInputV1;
use windows::Win32::UI::Input::KeyboardAndMouse::{
    INPUT, INPUT_0, INPUT_MOUSE, MOUSE_EVENT_FLAGS, MOUSEEVENTF_HWHEEL, MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP,
    MOUSEEVENTF_MIDDLEDOWN, MOUSEEVENTF_MIDDLEUP, MOUSEEVENTF_MOVE, MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP,
    MOUSEEVENTF_WHEEL, MOUSEINPUT, SendInput,
};
use windows::Win32::UI::WindowsAndMessaging::{GetSystemMetrics, SM_SWAPBUTTON};

/// Passos aceitos em um pedido.
const MAX_STEPS: usize = 32;
/// Maior deslocamento e maior rolagem de um passo.
const MAX_MOVE: i32 = 4_000;
const MAX_WHEEL: i32 = 2_400;
/// Tempo sem pedidos até soltar o botão de um arraste. O celular renova a cada 500 ms.
const HOLD_LIMIT: Duration = Duration::from_millis(1_500);

/// Prazo do botão pressionado, ou `None` quando ele está solto.
static HELD: Mutex<Option<Instant>> = Mutex::new(None);

fn held() -> MutexGuard<'static, Option<Instant>> {
    HELD.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// Aplica os passos na ordem recebida.
pub(crate) fn apply_pointer_input(input: &GadgetsPointerInputV1) -> Result<(), &'static str> {
    if input.steps.len() > MAX_STEPS {
        return Err("pointer_payload_invalid");
    }
    // A trava fica até o fim, para a soltura automática não entrar no meio de um pedido.
    let mut held = held();
    if held.is_some() {
        *held = Some(Instant::now() + HOLD_LIMIT);
    }
    let (left, right) = main_buttons();
    let click = |(down, up): (MOUSE_EVENT_FLAGS, MOUSE_EVENT_FLAGS)| [mouse(0, 0, 0, down), mouse(0, 0, 0, up)];
    for step in &input.steps {
        let mut events = Vec::with_capacity(5);
        if step.dx != 0 || step.dy != 0 {
            events.push(mouse(step.dx.clamp(-MAX_MOVE, MAX_MOVE), step.dy.clamp(-MAX_MOVE, MAX_MOVE), 0, MOUSEEVENTF_MOVE));
        }
        if step.wheel != 0 {
            events.push(mouse(0, 0, step.wheel.clamp(-MAX_WHEEL, MAX_WHEEL), MOUSEEVENTF_WHEEL));
        }
        if step.hwheel != 0 {
            events.push(mouse(0, 0, step.hwheel.clamp(-MAX_WHEEL, MAX_WHEEL), MOUSEEVENTF_HWHEEL));
        }
        let mut press = false;
        match step.act.as_str() {
            "" | "hold" => {}
            "left" => events.extend(click(left)),
            "right" => events.extend(click(right)),
            "middle" => events.extend(click((MOUSEEVENTF_MIDDLEDOWN, MOUSEEVENTF_MIDDLEUP))),
            "down" if held.is_none() => {
                events.push(mouse(0, 0, 0, left.0));
                press = true;
            }
            "down" => {}
            "up" => {
                if held.take().is_some() {
                    events.push(mouse(0, 0, 0, left.1));
                }
            }
            _ => return Err("pointer_payload_invalid"),
        }
        send(&events)?;
        if press {
            *held = Some(Instant::now() + HOLD_LIMIT);
            // Sem a vigia o botão poderia ficar preso, então ele é solto na hora se ela não iniciar.
            if std::thread::Builder::new().name("tokibi-trackpad-hold".to_owned()).spawn(watch_hold).is_err() {
                *held = None;
                send(&[mouse(0, 0, 0, left.1)])?;
            }
        }
    }
    Ok(())
}

/// Solta o botão quando o prazo vence. Termina quando não há mais botão pressionado.
fn watch_hold() {
    loop {
        std::thread::sleep(Duration::from_millis(200));
        let mut held = held();
        match *held {
            None => return,
            Some(limit) if Instant::now() >= limit => {
                *held = None;
                let _ = send(&[mouse(0, 0, 0, main_buttons().0.1)]);
                return;
            }
            Some(_) => {}
        }
    }
}

/// Eventos de apertar e soltar os botões principal e secundário, respeitando quem os inverteu no Windows.
fn main_buttons() -> ((MOUSE_EVENT_FLAGS, MOUSE_EVENT_FLAGS), (MOUSE_EVENT_FLAGS, MOUSE_EVENT_FLAGS)) {
    let left = (MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP);
    let right = (MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP);
    // SAFETY: consulta de leitura sem ponteiros.
    if unsafe { GetSystemMetrics(SM_SWAPBUTTON) } != 0 { (right, left) } else { (left, right) }
}

/// Monta um evento de mouse. `data` só vale para a rolagem.
fn mouse(dx: i32, dy: i32, data: i32, flags: MOUSE_EVENT_FLAGS) -> INPUT {
    INPUT {
        r#type: INPUT_MOUSE,
        Anonymous: INPUT_0 { mi: MOUSEINPUT { dx, dy, mouseData: data as _, dwFlags: flags, time: 0, dwExtraInfo: 0 } },
    }
}

fn send(events: &[INPUT]) -> Result<(), &'static str> {
    if events.is_empty() {
        return Ok(());
    }
    // SAFETY: vetor contíguo e válido de `INPUT` durante a chamada síncrona.
    let sent = unsafe { SendInput(events, std::mem::size_of::<INPUT>() as i32) };
    if sent == events.len() as u32 { Ok(()) } else { Err("win32_send_input_failed") }
}
