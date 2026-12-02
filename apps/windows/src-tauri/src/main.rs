#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

/** Inicia o binário da aplicação desktop Tokibi Desktop. */
fn main() {
    tokibi_desktop_lib::run();
}
