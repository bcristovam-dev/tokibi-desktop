use std::sync::atomic::{AtomicBool, Ordering};

use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager, WindowEvent, Wry,
};

const TRAY_ID: &str = "main-tray";
const OPEN_MENU_ID: &str = "tray-open";
const QUIT_MENU_ID: &str = "tray-quit";

#[derive(Default)]
struct QuitState(AtomicBool);

/// Registra a regra de ocultar a janela principal ao fechar.
/// O parâmetro builder é o construtor compartilhado do aplicativo.
pub fn install(builder: tauri::Builder<Wry>) -> tauri::Builder<Wry> {
    builder
        .manage(QuitState::default())
        .on_window_event(|window, event| {
            if window.label() == "main" {
                #[cfg(windows)]
                let main = window.app_handle().get_webview_window("main");
                #[cfg(windows)]
                if let Some(main) = &main {
                    crate::main_rest::follow(main, event);
                }
                if let WindowEvent::CloseRequested { api, .. } = event {
                    if !window.state::<QuitState>().0.load(Ordering::Acquire) {
                        api.prevent_close();
                        let _ = window.hide();
                        // Na bandeja ninguém vê a página: ela para de desenhar e devolve memória.
                        #[cfg(windows)]
                        if let Some(main) = &main {
                            crate::main_rest::rest(main);
                        }
                    }
                }
            }
        })
}

/// Cria o ícone e os menus de bandeja uma vez, no início da aplicação.
/// O parâmetro app é a instância que mantém o ícone registrado.
pub fn setup(app: &tauri::App<Wry>) -> tauri::Result<()> {
    let open_item =
        MenuItem::with_id(app, OPEN_MENU_ID, "Abrir Tokibi Desktop", true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, QUIT_MENU_ID, "Sair", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open_item, &separator, &quit_item])?;

    let mut tray = TrayIconBuilder::with_id(TRAY_ID)
        .menu(&menu)
        .tooltip("Tokibi Desktop")
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            OPEN_MENU_ID => show_main_window(app),
            QUIT_MENU_ID => quit_app(app),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| match event {
            TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            }
            | TrayIconEvent::DoubleClick {
                button: MouseButton::Left,
                ..
            } => show_main_window(tray.app_handle()),
            _ => {}
        });

    if let Some(icon) = app.default_window_icon().cloned() {
        tray = tray.icon(icon);
    }

    tray.build(app)?;
    Ok(())
}

fn show_main_window(app: &AppHandle<Wry>) {
    if let Some(window) = app.get_webview_window("main") {
        #[cfg(windows)]
        crate::main_rest::wake(&window);
        let _ = window.show();
        if matches!(window.is_minimized(), Ok(true)) {
            let _ = window.unminimize();
        }
        let _ = window.set_focus();
    }
}

/// Encerra as janelas do Tokibi e libera o rastreamento de cursor do Top Notch antes de fechar.
///
/// # Parâmetros
/// - `app`: estado e janelas do aplicativo, consultados na thread do evento da bandeja.
fn quit_app(app: &AppHandle<Wry>) {
    app.state::<QuitState>().0.store(true, Ordering::Release);
    if let Some(top_notch) = app.get_webview_window("tokibi-top-notch") {
        #[cfg(windows)]
        crate::top_notch::stop_cursor_tracking(&top_notch);
        let _ = top_notch.close();
    }
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.close();
    } else {
        app.exit(0);
    }
}
