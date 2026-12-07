//! Consulta nativa do tempo de ociosidade do usuário no Windows.
//!
//! Usa `GetLastInputInfo` e `GetTickCount64` para medir há quantos segundos não há
//! entrada de teclado ou mouse, permitindo pausar timers de saúde quando o PC fica ausente.

/// Consulta há quantos segundos inteiros o usuário não interage com teclado ou mouse.
///
/// # Retorno
/// Quantidade de segundos ociosos (`0` em falha transitória da chamada Win32 ou fora do Windows).
#[cfg(windows)]
pub(crate) fn os_idle_seconds() -> u32 {
    use windows::Win32::System::SystemInformation::GetTickCount64;
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};

    let mut info = LASTINPUTINFO {
        cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
        dwTime: 0,
    };
    // SAFETY: `info` tem `cbSize` inicializado exatamente com o tamanho da struct Win32 e ponteiro válido na stack.
    let ok = unsafe { GetLastInputInfo(&mut info) }.as_bool();
    if !ok {
        return 0;
    }

    // `GetTickCount()` tem wraparound em ~49.7 dias; comparamos na janela de 32 bits mantendo o delta exato.
    // SAFETY: função sem pré-condições de estado que apenas lê o contador de ticks do sistema.
    let now_tick_32 = unsafe { GetTickCount64() as u32 };
    let elapsed_ms = now_tick_32.wrapping_sub(info.dwTime);
    elapsed_ms / 1000
}

/// Fallback neutro em plataformas não Windows onde `GetLastInputInfo` não está disponível.
#[cfg(not(windows))]
pub(crate) fn os_idle_seconds() -> u32 {
    0
}
