//! Entrada do runtime Tokibi Desktop.

#[cfg(windows)]
mod agent;
#[cfg(windows)]
#[path = "platform/windows/ai_telemetry.rs"]
mod ai_telemetry;
#[cfg(windows)]
mod browser_login;
#[cfg(windows)]
mod browser_setup;
#[cfg(windows)]
#[path = "platform/windows/camera_usage.rs"]
mod camera_usage;
#[cfg(windows)]
#[path = "platform/windows/credential_vault.rs"]
mod credential_vault;
#[cfg(windows)]
#[path = "platform/windows/deck_actions.rs"]
mod deck_actions;
#[cfg(windows)]
#[path = "platform/windows/device_batteries.rs"]
mod device_batteries;
#[cfg(windows)]
#[path = "platform/windows/device_bridges.rs"]
mod device_bridges;

mod keyboard_lock;
mod clipboard_history;
mod currency_rates;
mod github_contrib;
#[cfg(windows)]
#[path = "platform/windows/esp32_cover.rs"]
mod esp32_cover;
#[cfg(windows)]
mod desktop_area;
#[cfg(windows)]
mod main_rest;
#[cfg(windows)]
mod gadgets_compat;
#[cfg(windows)]
mod gadgets_hub_engine;
#[cfg(windows)]
#[path = "platform/windows/gadgets_media_smtc.rs"]
mod gadgets_media_smtc;
#[cfg(windows)]
#[path = "platform/windows/idle_detector.rs"]
mod idle_detector;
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
mod notch_cards;
#[cfg(windows)]
mod notch_weather;
#[cfg(windows)]
#[path = "platform/windows/openbot_adapter.rs"]
mod openbot_adapter;
#[cfg(windows)]
#[path = "platform/windows/openbot_hooks.rs"]
mod openbot_hooks;
#[cfg(windows)]
mod operational_logging;
#[cfg(windows)]
mod panel_widgets;
#[cfg(windows)]
mod performance_observability;
#[cfg(windows)]
#[path = "platform/windows/steam_telemetry.rs"]
mod steam_telemetry;
#[cfg(windows)]
#[path = "platform/windows/system_telemetry.rs"]
mod system_telemetry;
#[cfg(windows)]
mod taskbar;
#[cfg(windows)]
mod taskbar_shell;
#[cfg(windows)]
mod top_notch;
mod widget_launch;
mod widget_paths;
#[cfg(windows)]
mod widget_setup;
mod tray;
#[cfg(windows)]
mod wallpaper;
#[cfg(windows)]
mod weather_engine;
#[cfg(windows)]
mod account_calendars;
#[cfg(windows)]
mod agenda_feeds;
#[cfg(windows)]
mod calendar_accounts;
#[cfg(windows)]
mod call_control;
mod cameras;
mod connections;
mod home_assistant;
mod lan_http;
mod pad_output;
mod pc_audio;
mod plex_link;
mod radio_player;
mod spotify_link;
mod steam_friends;
#[cfg(windows)]
mod card_images;
#[cfg(windows)]
mod sound_files;
#[cfg(windows)]
mod source_search;
#[cfg(windows)]
mod discord_link;
#[cfg(windows)]
mod native_dialog;
#[cfg(windows)]
mod obs_link;
#[cfg(windows)]
mod pc_commands;
#[cfg(windows)]
#[path = "platform/windows/process_control.rs"]
mod process_control;
#[cfg(windows)]
#[path = "platform/windows/remote_input.rs"]
mod remote_input;
#[cfg(windows)]
#[path = "platform/windows/service_control.rs"]
mod service_control;
#[cfg(windows)]
mod tool_cards;
#[cfg(windows)]
mod tool_process;
#[cfg(windows)]
mod web_cards;
#[cfg(windows)]
#[path = "platform/windows/webhook_server.rs"]
mod webhook_server;

pub fn run() {
    #[cfg(windows)]
    if taskbar_shell::run_helper_if_requested() {
        return;
    }
    #[cfg(windows)]
    if let Some(exit_code) = ai_telemetry::try_run_agent_hook_cli_from_args() {
        std::process::exit(exit_code);
    }
    // Dry-run dos hooks nas pastas de agentes do OpenBot: só imprime o diff, não grava nada nem abre a interface.
    #[cfg(windows)]
    if let Some(exit_code) = openbot_hooks::try_run_dry_run_cli_from_args() {
        std::process::exit(exit_code);
    }
    let builder = tray::install(tauri::Builder::default());
    #[cfg(windows)]
    let builder = wallpaper::install(builder);

    builder
        // O Tauri mantém um único callback de setup. Inicializa bandeja, mídia, clima e Gadgets Hub juntos.
        .setup(|app| {
            tray::setup(app)?;
            #[cfg(windows)]
            {
                use tauri::Manager;
                performance_observability::mark_started();
                app.manage(steam_telemetry::SteamTelemetryHandle::new());
                app.manage(media_browser::BrowserBridge::start(app.handle().clone()));
                app.manage(media_smtc::start(app.handle().clone()));
                app.manage(agent::start(app.handle().clone()));

                let local_data_dir = app.path().app_local_data_dir().ok();
                let diagnostics = local_data_dir
                    .as_deref()
                    .and_then(|dir| operational_logging::OperationalLogger::open(dir).ok())
                    .unwrap_or_else(operational_logging::OperationalLogger::unavailable);
                let _ = weather_engine::WeatherRuntimeManager::install(
                    app,
                    local_data_dir.as_deref(),
                    diagnostics.clone(),
                );
                let _ = gadgets_hub_engine::GadgetsHubRuntimeManager::install(
                    app,
                    local_data_dir.as_deref(),
                    diagnostics,
                );
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("falha ao iniciar Tokibi Desktop");
}
