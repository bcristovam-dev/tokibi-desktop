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
mod media_icon;
#[cfg(windows)]
mod media_local;
#[cfg(windows)]
mod media_smtc;
#[cfg(windows)]
mod media_wave;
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
        // O Tauri mantém um único callback de setup. Inicializa bandeja e mídia juntos.
        .setup(|app| {
            tray::setup(app)?;
            #[cfg(windows)]
            {
                use tauri::Manager;
                app.manage(media_browser::BrowserBridge::start(app.handle().clone()));
                app.manage(media_smtc::start(app.handle().clone()));
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("falha ao iniciar Tokibi Desktop");
}
