//! Entrada do runtime Tokibi Desktop.

#[cfg(windows)]
mod taskbar;
#[cfg(windows)]
mod taskbar_shell;
mod tray;
#[cfg(windows)]
mod wallpaper;

pub fn run() {
    #[cfg(windows)]
    if taskbar_shell::run_helper_if_requested() {
        return;
    }
    let builder = tray::install(tauri::Builder::default());
    #[cfg(windows)]
    let builder = wallpaper::install(builder);

    builder
        .run(tauri::generate_context!())
        .expect("falha ao iniciar Tokibi Desktop");
}
