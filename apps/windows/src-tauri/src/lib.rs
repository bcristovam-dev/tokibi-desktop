//! Entrada do runtime Tokibi Desktop.

mod tray;
#[cfg(windows)]
mod wallpaper;

pub fn run() {
    let builder = tray::install(tauri::Builder::default());
    #[cfg(windows)]
    let builder = wallpaper::install(builder);

    builder
        .run(tauri::generate_context!())
        .expect("falha ao iniciar Tokibi Desktop");
}
