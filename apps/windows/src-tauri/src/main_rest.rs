//! Repouso da janela principal: fechada para a bandeja ou minimizada, ela para de desenhar e devolve memória ao Windows.
//!
//! O Tauri esconde a janela sem avisar o WebView2, e a página continuaria animando como se estivesse à vista. Aqui o
//! WebView2 é marcado como invisível (a página passa a ver `document.hidden`) e recebe o nível baixo de memória. Os
//! scripts continuam rodando e os eventos do Core continuam chegando.

use std::sync::atomic::{AtomicBool, Ordering};

use tauri::{WebviewWindow, WindowEvent};
use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
};
use webview2_core::Interface;

/// `true` enquanto a janela principal está em repouso, para não repetir o pedido ao WebView2.
static RESTING: AtomicBool = AtomicBool::new(false);

/// Coloca a janela principal em repouso. Chame ao escondê-la.
///
/// # Parâmetros
/// - `main`: janela principal.
pub(crate) fn rest(main: &WebviewWindow) {
    if !RESTING.swap(true, Ordering::AcqRel) {
        apply(main, true);
    }
}

/// Tira a janela principal do repouso. Chame antes de mostrá-la, para ela já aparecer desenhada.
///
/// # Parâmetros
/// - `main`: janela principal.
pub(crate) fn wake(main: &WebviewWindow) {
    if RESTING.swap(false, Ordering::AcqRel) {
        apply(main, false);
    }
}

/// Acompanha a janela principal: repousa ao minimizar e acorda ao voltar, mesmo quando quem a mostrou não avisou.
///
/// # Parâmetros
/// - `main`: janela principal.
/// - `event`: evento nativo recebido por ela.
pub(crate) fn follow(main: &WebviewWindow, event: &WindowEvent) {
    match event {
        WindowEvent::Focused(true) => wake(main),
        WindowEvent::Focused(false) | WindowEvent::Resized(_) => {
            if main.is_minimized().unwrap_or(false) {
                rest(main);
            } else if matches!(event, WindowEvent::Resized(_)) && main.is_visible().unwrap_or(false) {
                wake(main);
            }
        }
        _ => {}
    }
}

/// Aplica a visibilidade e o nível de memória ao WebView2 da janela.
///
/// # Parâmetros
/// - `main`: janela principal.
/// - `resting`: `true` para repousar e `false` para voltar ao normal.
fn apply(main: &WebviewWindow, resting: bool) {
    let sent = main.with_webview(move |webview| {
        // SAFETY: o Tauri executa este bloco na thread da janela, dona do controlador do WebView2.
        unsafe {
            let controller = webview.controller();
            // Um WebView2 antigo pode não ter o controle de memória; a visibilidade já reduz o consumo.
            if let Ok(core) = controller.CoreWebView2().and_then(|core| core.cast::<ICoreWebView2_19>()) {
                let level = if resting {
                    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
                } else {
                    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
                };
                let _ = core.SetMemoryUsageTargetLevel(level);
            }
            let _ = controller.SetIsVisible(!resting);
        }
    });
    if sent.is_err() {
        RESTING.store(!resting, Ordering::Release);
    }
}
