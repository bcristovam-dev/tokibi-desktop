use serde::Serialize;

pub mod agents_hud;
pub mod companion;
pub mod dev_panel;
pub mod focus;
pub mod gadgets_hub;
pub mod ritual;
pub mod routines;
pub mod skills;
pub mod taskbar_widget;
pub mod weather;

/// Stable, non-sensitive status contract consumed by the desktop shell.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShellStatusV1 {
    pub contract: &'static str,
    pub schema_version: u16,
    pub app_name: &'static str,
    pub phase: &'static str,
}

