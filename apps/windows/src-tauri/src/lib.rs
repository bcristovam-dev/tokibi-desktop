//! Entrada do runtime Tokibi Desktop.

#[cfg(windows)]
mod taskbar;
#[cfg(windows)]
mod taskbar_shell;
#[cfg(windows)]
mod browser_setup;
#[cfg(windows)]
mod media_browser;
#[cfg(windows)]
mod media_smtc;
#[cfg(windows)]
mod notch_weather;
#[cfg(windows)]
mod top_notch;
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
