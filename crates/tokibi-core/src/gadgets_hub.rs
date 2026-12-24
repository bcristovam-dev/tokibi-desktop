use std::collections::BTreeSet;
use std::net::{Ipv4Addr, Ipv6Addr};
use tokibi_contracts::gadgets_hub::{
    GadgetsAudioSessionV1, GadgetsBoardPageV1,
    GadgetsAiConfigV1, GadgetsCompanionModeV1, GadgetsCompanionSyncConfigV1,
    GadgetsConnectionConfigV1, GadgetsDeviceBridgesStatusV1, GadgetsDisplayConfigV1,
    GadgetsGeneralConfigV1, GadgetsHubSnapshotV1, GadgetsLiveCompanionAnimV1, GadgetsLiveSignalsV1,
    GadgetsLyricLineV1, GadgetsNotificationItemV1, GadgetsPageV1, GadgetsPersistedConfigV1,
    GadgetsPingConfigV1, GadgetsRuleActionKindV1, GadgetsRuleV1, GadgetsShortcutActionV1,
    GadgetsShortcutV1, GadgetsSystemTelemetryV1, GadgetsWeatherConfigV1,
    GadgetsWebhookServerStatusV1, GadgetsWebhookValueV1, GadgetsWidgetDependencyStatusV1,
    GadgetsWidgetPlacementV1, GADGETS_BOARD_COLS, GADGETS_BOARD_ROWS, GADGETS_GRID_COLS,
    GADGETS_GRID_ROWS, GADGETS_HUB_CONTRACT_ID, GADGETS_MAX_BOARD_WIDGETS,
    GADGETS_HUB_SCHEMA_VERSION, GADGETS_MAX_PAGES, GADGETS_MAX_RULES, GADGETS_MAX_RUNTIME_ITEMS,
    GADGETS_MAX_SHORTCUTS, GADGETS_MAX_WIDGETS_PER_PAGE, GADGETS_TELEMETRY_HISTORY_LEN,
};
use crate::gadgets_paging::{
    PagingOutcome, PagingRule, PagingSettings, PagingState, PendingSwitch,
};
use crate::weather::{
    forecast_model_to_str, parse_forecast_model, parse_temperature_unit, temperature_unit_to_str,
    validate_coordinates,
};

/// Quantidade oficial de modelos de página pré-prontos (`Em branco` + `30` layouts `12×6`).
pub const PAGE_TEMPLATE_IDS: &[&str] = &[
    "blank",
    "home",
    "ai",
    "codexbar",
    "work",
    "system",
    "procs",
    "deck",
    "music",
    "clock",
    "focus",
    "world",
    "dashboard",
    "devops",
    "feeds",
    "ambient",
    "markets",
    "daily",
    "status",
    "calm",
    "nightstand",
    "planner",
    "automation",
    "weekend",
    "focuswork",
    "audio-deck",
    "stream-deck",
    "meeting-deck",
    "development-deck",
    "music-deck",
    "system-deck",
];

/// Classificação fechada da onda arquitetural em que o widget entra no ecossistema Tokibi.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GadgetsWaveKind {
    /// Aproveita motores locais já existentes (`focus`, `ritual`, `weather`, `dev_panel`, `companion`).
    Wave1Base,
    /// Coletores Windows nativos (`PDH/WMI`, `WASAPI`, `DDC/CI`, atalhos locais).
    Wave2Windows,
    /// Integrações externas opcionais (`OBS`, `HA`, `Discord`, `Steam`, `Webhooks`).
    Wave3Integration,
    /// Recursos com privilégio sensível (`Trackpad`, `Energia`, encerramento de processos, `RTSP`, `HTML`).
    Wave3OptIn,
}

/// Metadados oficiais imutáveis de cada tipo de widget suportado na grade `12×6`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct GadgetsCatalogMeta {
    /// Identificador canônico usado em `GadgetsWidgetPlacementV1.widget_type`.
    pub widget_type: &'static str,
    /// Largura padrão em células ao inserir do catálogo (`1..=12`).
    pub def_w: u8,
    /// Altura padrão em células ao inserir do catálogo (`1..=6`).
    pub def_h: u8,
    /// Largura mínima aceita no redimensionamento manual (`1..=12`).
    pub min_w: u8,
    /// Altura mínima aceita no redimensionamento manual (`1..=6`).
    pub min_h: u8,
    /// Classificação arquitetural da capacidade no Tokibi.
    pub wave: GadgetsWaveKind,
}

/// Registro oficial fechado dos `133` widgets (`132` catalogados + `companion` nativo `1:1`).
pub const WIDGET_CATALOG_META: &[GadgetsCatalogMeta] = &[
    GadgetsCatalogMeta { widget_type: "clock", def_w: 6, def_h: 4, min_w: 2, min_h: 1, wave: GadgetsWaveKind::Wave1Base },
    GadgetsCatalogMeta { widget_type: "analog", def_w: 3, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave1Base },
    GadgetsCatalogMeta { widget_type: "worldclock", def_w: 12, def_h: 2, min_w: 2, min_h: 1, wave: GadgetsWaveKind::Wave1Base },
    GadgetsCatalogMeta { widget_type: "calendar", def_w: 4, def_h: 4, min_w: 3, min_h: 3, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "agenda", def_w: 4, def_h: 4, min_w: 2, min_h: 1, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "progress", def_w: 4, def_h: 3, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave1Base },
    GadgetsCatalogMeta { widget_type: "countdown", def_w: 4, def_h: 2, min_w: 2, min_h: 1, wave: GadgetsWaveKind::Wave1Base },
    GadgetsCatalogMeta { widget_type: "pomodoro", def_w: 4, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave1Base },
    GadgetsCatalogMeta { widget_type: "timer", def_w: 3, def_h: 3, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave1Base },
    GadgetsCatalogMeta { widget_type: "stopwatch", def_w: 4, def_h: 3, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave1Base },
    GadgetsCatalogMeta { widget_type: "weather", def_w: 4, def_h: 2, min_w: 2, min_h: 1, wave: GadgetsWaveKind::Wave1Base },
    GadgetsCatalogMeta { widget_type: "forecast", def_w: 6, def_h: 3, min_w: 3, min_h: 2, wave: GadgetsWaveKind::Wave1Base },
    GadgetsCatalogMeta { widget_type: "sun", def_w: 4, def_h: 3, min_w: 3, min_h: 2, wave: GadgetsWaveKind::Wave1Base },
    GadgetsCatalogMeta { widget_type: "air", def_w: 4, def_h: 2, min_w: 2, min_h: 1, wave: GadgetsWaveKind::Wave1Base },
    GadgetsCatalogMeta { widget_type: "stat", def_w: 3, def_h: 2, min_w: 2, min_h: 1, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "gauge", def_w: 2, def_h: 3, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "chart", def_w: 6, def_h: 3, min_w: 3, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "meters", def_w: 6, def_h: 3, min_w: 3, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "gpu", def_w: 4, def_h: 4, min_w: 3, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "topprocs", def_w: 4, def_h: 3, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "processes", def_w: 12, def_h: 6, min_w: 4, min_h: 3, wave: GadgetsWaveKind::Wave3OptIn },
    GadgetsCatalogMeta { widget_type: "media", def_w: 6, def_h: 4, min_w: 4, min_h: 2, wave: GadgetsWaveKind::Wave1Base },
    GadgetsCatalogMeta { widget_type: "lyrics", def_w: 6, def_h: 4, min_w: 3, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "volume", def_w: 2, def_h: 3, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave1Base },
    GadgetsCatalogMeta { widget_type: "spectrum", def_w: 6, def_h: 3, min_w: 2, min_h: 1, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "shortcuts", def_w: 12, def_h: 6, min_w: 2, min_h: 1, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "button", def_w: 3, def_h: 2, min_w: 1, min_h: 1, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "trackpad", def_w: 6, def_h: 6, min_w: 3, min_h: 3, wave: GadgetsWaveKind::Wave3OptIn },
    GadgetsCatalogMeta { widget_type: "docker", def_w: 4, def_h: 4, min_w: 3, min_h: 2, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "discord", def_w: 4, def_h: 5, min_w: 3, min_h: 2, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "steam", def_w: 6, def_h: 5, min_w: 3, min_h: 2, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "steam-activity", def_w: 6, def_h: 4, min_w: 3, min_h: 2, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "steam-playing", def_w: 6, def_h: 4, min_w: 3, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "steam-library", def_w: 6, def_h: 4, min_w: 3, min_h: 2, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "apps", def_w: 6, def_h: 4, min_w: 3, min_h: 2, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "obs", def_w: 4, def_h: 4, min_w: 3, min_h: 2, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "app-console", def_w: 6, def_h: 4, min_w: 3, min_h: 3, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "dictate", def_w: 4, def_h: 3, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave3OptIn },
    GadgetsCatalogMeta { widget_type: "command", def_w: 4, def_h: 2, min_w: 2, min_h: 1, wave: GadgetsWaveKind::Wave3OptIn },
    GadgetsCatalogMeta { widget_type: "html", def_w: 3, def_h: 2, min_w: 1, min_h: 1, wave: GadgetsWaveKind::Wave3OptIn },
    GadgetsCatalogMeta { widget_type: "quotas", def_w: 12, def_h: 6, min_w: 4, min_h: 3, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "codexbar", def_w: 12, def_h: 6, min_w: 4, min_h: 3, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "quotaring", def_w: 3, def_h: 3, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "sessions", def_w: 7, def_h: 6, min_w: 3, min_h: 2, wave: GadgetsWaveKind::Wave1Base },
    GadgetsCatalogMeta { widget_type: "github", def_w: 5, def_h: 6, min_w: 3, min_h: 3, wave: GadgetsWaveKind::Wave1Base },
    GadgetsCatalogMeta { widget_type: "note", def_w: 4, def_h: 3, min_w: 2, min_h: 1, wave: GadgetsWaveKind::Wave1Base },
    GadgetsCatalogMeta { widget_type: "checklist", def_w: 4, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave1Base },
    GadgetsCatalogMeta { widget_type: "counter", def_w: 2, def_h: 3, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave1Base },
    GadgetsCatalogMeta { widget_type: "breathe", def_w: 4, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave1Base },
    GadgetsCatalogMeta { widget_type: "quote", def_w: 4, def_h: 2, min_w: 2, min_h: 1, wave: GadgetsWaveKind::Wave1Base },
    GadgetsCatalogMeta { widget_type: "label", def_w: 6, def_h: 1, min_w: 1, min_h: 1, wave: GadgetsWaveKind::Wave1Base },
    GadgetsCatalogMeta { widget_type: "battery", def_w: 2, def_h: 3, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "pcswitch", def_w: 4, def_h: 2, min_w: 2, min_h: 1, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "batteries", def_w: 4, def_h: 3, min_w: 3, min_h: 1, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "ha", def_w: 6, def_h: 3, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "push", def_w: 3, def_h: 2, min_w: 1, min_h: 1, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "inbox", def_w: 4, def_h: 3, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "feeds", def_w: 6, def_h: 4, min_w: 3, min_h: 2, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "hackernews", def_w: 6, def_h: 4, min_w: 3, min_h: 2, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "exchange", def_w: 4, def_h: 3, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "crypto", def_w: 4, def_h: 3, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "photos", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "image", def_w: 4, def_h: 3, min_w: 1, min_h: 1, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "camera", def_w: 4, def_h: 3, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave3OptIn },
    GadgetsCatalogMeta { widget_type: "onair", def_w: 3, def_h: 2, min_w: 2, min_h: 1, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "wordclock", def_w: 6, def_h: 3, min_w: 3, min_h: 2, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "nextup", def_w: 4, def_h: 3, min_w: 3, min_h: 2, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "moon", def_w: 4, def_h: 2, min_w: 3, min_h: 2, wave: GadgetsWaveKind::Wave1Base },
    GadgetsCatalogMeta { widget_type: "rules", def_w: 4, def_h: 4, min_w: 3, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "chargecare", def_w: 3, def_h: 3, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "stack", def_w: 6, def_h: 4, min_w: 3, min_h: 2, wave: GadgetsWaveKind::Wave1Base },
    GadgetsCatalogMeta { widget_type: "pagebuttons", def_w: 6, def_h: 2, min_w: 1, min_h: 1, wave: GadgetsWaveKind::Wave1Base },
    GadgetsCatalogMeta { widget_type: "audio-mixer", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "app-volume", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "device-volume", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "audio-balance", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "audio-meter", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "panic-mute", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "microphone", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "audio-inputs", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "audio-outputs", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "push-to-talk", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "audio-profiles", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "audio-ducking", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "media-sources", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "media-remote", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "media-seek", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "media-modes", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "media-sleep", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "brightness", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "power-plans", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "desktops", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "system-keys", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave3OptIn },
    GadgetsCatalogMeta { widget_type: "power-controls", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave3OptIn },
    GadgetsCatalogMeta { widget_type: "pc-listen", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave3OptIn },
    GadgetsCatalogMeta { widget_type: "app-dock", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "hotkeys", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "macro-pad", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "window-layouts", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "project-launcher", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "snippets", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave3OptIn },
    GadgetsCatalogMeta { widget_type: "presentation", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "display-profiles", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "focus-profile", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave1Base },
    GadgetsCatalogMeta { widget_type: "meeting-controls", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "discord-controls", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "meeting-profile", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "task-runner", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "dev-servers", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "services", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave3OptIn },
    GadgetsCatalogMeta { widget_type: "workflow-runner", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "script-pad", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave3OptIn },
    GadgetsCatalogMeta { widget_type: "soundboard", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "radio", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "playlists", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave1Base },
    GadgetsCatalogMeta { widget_type: "audio-routing", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave2Windows },
    GadgetsCatalogMeta { widget_type: "external-mixer", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "midi-pad", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "osc-pad", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "meeting-status", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "obs-mixer", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "obs-scenes", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "obs-sources", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "obs-recording", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "obs-replay", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "obs-transition", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "obs-camera", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "media-queue", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "plex-queue", def_w: 6, def_h: 4, min_w: 4, min_h: 4, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "plex-playlists", def_w: 6, def_h: 4, min_w: 3, min_h: 3, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "media-favorites", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "meeting-timer", def_w: 6, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave3Integration },
    GadgetsCatalogMeta { widget_type: "companion", def_w: 4, def_h: 4, min_w: 2, min_h: 2, wave: GadgetsWaveKind::Wave1Base },
];

/// Busca os metadados fechados de um tipo de widget dentre os `132` suportados pelo catálogo.
///
/// # Parâmetros
/// - `widget_type`: identificador textual exato do widget (entrada emprestada somente leitura).
///
/// # Retorno
/// Referência estática ao registro oficial quando existir, ou `None` para tipos desconhecidos.
pub fn lookup_widget_meta(widget_type: &str) -> Option<&'static GadgetsCatalogMeta> {
    WIDGET_CATALOG_META
        .iter()
        .find(|item| item.widget_type == widget_type)
}

/// Especificação fechada e auditada de pacote externo instalável via `winget` ou link oficial para widgets do Hub.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct GadgetsWidgetDependencySpec {
    /// Identificador único aceito pela fronteira IPC (`github_cli`, `obs_studio`, `docker_desktop`, etc.).
    pub id: &'static str,
    /// Nome legível da ferramenta ou aplicativo exibido ao usuário.
    pub name: &'static str,
    /// Identificador exato do pacote no Windows Package Manager (`winget install --id <winget_id>`).
    pub winget_id: &'static str,
    /// Endereço HTTPS oficial de download e documentação da ferramenta.
    pub download_url: &'static str,
    /// Orientação breve exibida após instalar (ex.: login no CLI ou ativação de servidor local).
    pub post_install_note: &'static str,
}

/// Permit-list fechada de dependências externas suportadas pelos widgets no Windows (`11` pacotes oficiais).
pub const WIDGET_DEPENDENCY_SPECS: &[GadgetsWidgetDependencySpec] = &[
    GadgetsWidgetDependencySpec {
        id: "github_cli",
        name: "GitHub CLI (gh)",
        winget_id: "GitHub.cli",
        download_url: "https://cli.github.com/",
        post_install_note: "Após instalar, execute 'gh auth login' uma vez no terminal para conectar sua conta GitHub.",
    },
    GadgetsWidgetDependencySpec {
        id: "claude_code",
        name: "Claude Code CLI",
        winget_id: "Anthropic.ClaudeCode",
        download_url: "https://docs.anthropic.com/en/docs/claude-code",
        post_install_note: "Após instalar, abra 'claude' uma vez para autenticar e ative os hooks em Avançado › Telemetria de IA.",
    },
    GadgetsWidgetDependencySpec {
        id: "codex_cli",
        name: "OpenAI Codex CLI",
        winget_id: "OpenAI.Codex",
        download_url: "https://github.com/openai/codex",
        post_install_note: "Após instalar, faça login no Codex CLI e ative os hooks em Avançado › Telemetria de IA.",
    },
    GadgetsWidgetDependencySpec {
        id: "ollama",
        name: "Ollama",
        winget_id: "Ollama.Ollama",
        download_url: "https://ollama.com/download",
        post_install_note: "Permite acompanhar modelos locais ativos no widget de Sessões e usar IA local no Tokibi.",
    },
    GadgetsWidgetDependencySpec {
        id: "docker_desktop",
        name: "Docker Desktop",
        winget_id: "Docker.DockerDesktop",
        download_url: "https://www.docker.com/products/docker-desktop/",
        post_install_note: "Abra o Docker Desktop uma vez após a instalação para iniciar o daemon local.",
    },
    GadgetsWidgetDependencySpec {
        id: "obs_studio",
        name: "OBS Studio",
        winget_id: "OBSProject.OBSStudio",
        download_url: "https://obsproject.com/download",
        post_install_note: "No OBS Studio, habilite Ferramentas › Configurações do Servidor WebSocket (porta padrão 4455).",
    },
    GadgetsWidgetDependencySpec {
        id: "discord",
        name: "Discord",
        winget_id: "Discord.Discord",
        download_url: "https://discord.com/download",
        post_install_note: "Mantenha o aplicativo Discord aberto no PC para status de voz, mudo e controles.",
    },
    GadgetsWidgetDependencySpec {
        id: "steam",
        name: "Steam",
        winget_id: "Valve.Steam",
        download_url: "https://store.steampowered.com/about/",
        post_install_note: "Configure sua chave da Steam Web API no Cofre do Tokibi caso queira exibir amigos e atividade.",
    },
    GadgetsWidgetDependencySpec {
        id: "spotify",
        name: "Spotify",
        winget_id: "Spotify.Spotify",
        download_url: "https://www.spotify.com/download/windows/",
        post_install_note: "Mantenha o Spotify aberto no computador para fila ao vivo e favoritos.",
    },
    GadgetsWidgetDependencySpec {
        id: "plex",
        name: "Plex",
        winget_id: "Plex.Plex",
        download_url: "https://www.plex.tv/media-server-downloads/",
        post_install_note: "Requer um Plex Media Server ou player Plex ativo na rede com token pareado.",
    },
    GadgetsWidgetDependencySpec {
        id: "android_adb",
        name: "Android Platform Tools (ADB)",
        winget_id: "Google.PlatformTools",
        download_url: "https://developer.android.com/tools/releases/platform-tools",
        post_install_note: "Usado pelo pareamento USB de baixa latência ('adb reverse') com o Tokibi Companion.",
    },
];

/// Consulta estritamente na permit-list fechada os metadados de instalação de uma dependência externa.
///
/// # Parâmetros
/// - `dependency_id`: identificador curto vindo da camada UI/IPC (entrada emprestada somente leitura).
///
/// # Retorno
/// `Some(&GadgetsWidgetDependencySpec)` quando o ID pertence à permit-list auditada, ou `None`.
pub fn lookup_widget_dependency_spec(
    dependency_id: &str,
) -> Option<&'static GadgetsWidgetDependencySpec> {
    let clean = dependency_id.trim();
    WIDGET_DEPENDENCY_SPECS
        .iter()
        .find(|item| item.id == clean)
}

/// Dados estruturados extraídos de um arquivo `appmanifest_<app_id>.acf` local da Steam.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedSteamAppManifest {
    /// Identificador numérico oficial do jogo na Steam.
    pub app_id: u32,
    /// Nome sanitizado do título instalado.
    pub name: String,
    /// `true` quando `StateFlags` indica instalação concluída (`bit 4`) sem atualização ativa.
    pub is_ready: bool,
    /// `true` quando `StateFlags` indica download ou atualização em andamento.
    pub is_updating: bool,
    /// Espaço em disco reportado no manifesto em megabytes.
    pub size_on_disk_mb: u32,
    /// Instante UNIX em segundos da última execução registrada no manifesto (`0` se ausente).
    pub last_played_epoch: i64,
}

/// Extrai um par chave/valor entre aspas de uma linha VDF/ACF simples da Steam sem alocações desnecessárias.
fn extract_vdf_kv_pair(line: &str) -> Option<(&str, &str)> {
    let trimmed = line.trim();
    if !trimmed.starts_with('"') {
        return None;
    }
    let rest_after_key_open = &trimmed[1..];
    let key_end = rest_after_key_open.find('"')?;
    let key = &rest_after_key_open[..key_end];
    let after_key = rest_after_key_open[key_end + 1..].trim_start();
    if !after_key.starts_with('"') {
        return None;
    }
    let rest_after_val_open = &after_key[1..];
    let mut val_end = None;
    let mut escaped = false;
    // Varre os bytes da linha buscando a aspa final do valor ignorando barras escapadas (`\\` / `\"`).
    for (idx, b) in rest_after_val_open.bytes().enumerate() {
        if escaped {
            escaped = false;
            continue;
        }
        if b == b'\\' {
            escaped = true;
            continue;
        }
        if b == b'"' {
            val_end = Some(idx);
            break;
        }
    }
    let val = &rest_after_val_open[..val_end?];
    Some((key, val))
}

/// Analisa `libraryfolders.vdf` retornando até `16` diretórios raiz de bibliotecas Steam locais válidas.
///
/// # Parâmetros
/// - `raw`: conteúdo textual UTF-8 lido de `steamapps/libraryfolders.vdf` com limite prévio de tamanho (entrada).
///
/// # Retorno
/// Caminhos normalizados com separador único sem duplicatas e ignorando caminhos UNC.
pub fn parse_steam_library_paths(raw: &str) -> Vec<String> {
    let mut paths = Vec::new();
    // Percorre cada linha do VDF coletando entradas `"path"` fora de caminhos de rede UNC (`\\servidor`).
    for line in raw.lines().take(2_048) {
        let Some((key, val)) = extract_vdf_kv_pair(line) else {
            continue;
        };
        if !key.eq_ignore_ascii_case("path") {
            continue;
        }
        let clean = val.trim().replace("\\\\", "\\");
        if clean.is_empty() || clean.starts_with(r"\\") || clean.contains('\0') {
            continue;
        }
        if !paths.iter().any(|existing: &String| existing.eq_ignore_ascii_case(&clean)) {
            paths.push(clean);
        }
        if paths.len() >= 16 {
            break;
        }
    }
    paths
}

/// Analisa o conteúdo de `appmanifest_<app_id>.acf` extraindo identificador, título sanitizado, tamanho e estado.
///
/// # Parâmetros
/// - `raw`: texto do manifesto `.acf` limitado em bytes antes da chamada (entrada).
///
/// # Retorno
/// `Some(ParsedSteamAppManifest)` quando `appid > 0` e `name` não vazio são válidos.
pub fn parse_steam_appmanifest_acf(raw: &str) -> Option<ParsedSteamAppManifest> {
    let mut app_id: u32 = 0;
    let mut name = String::new();
    let mut state_flags: u32 = 0;
    let mut size_bytes: u64 = 0;
    let mut last_played_epoch: i64 = 0;

    // Extrai apenas as propriedades conhecidas ignorando subblocos profundos de depós/configuração.
    for line in raw.lines().take(256) {
        let Some((key, val)) = extract_vdf_kv_pair(line) else {
            continue;
        };
        if key.eq_ignore_ascii_case("appid") {
            app_id = val.trim().parse::<u32>().unwrap_or(0);
        } else if key.eq_ignore_ascii_case("name") && name.is_empty() {
            name = sanitize_plain_text(val, 84);
        } else if key.eq_ignore_ascii_case("StateFlags") {
            state_flags = val.trim().parse::<u32>().unwrap_or(0);
        } else if key.eq_ignore_ascii_case("SizeOnDisk") {
            size_bytes = val.trim().parse::<u64>().unwrap_or(0);
        } else if key.eq_ignore_ascii_case("LastPlayed") {
            last_played_epoch = val.trim().parse::<i64>().unwrap_or(0).max(0);
        }
    }

    if app_id == 0 || name.is_empty() {
        return None;
    }
    let is_updating = (state_flags & (2 | 6 | 1024 | 2048)) != 0 && state_flags != 4;
    let is_ready = (state_flags & 4) != 0 && !is_updating;
    let size_on_disk_mb = (size_bytes / (1024 * 1024)).min(u64::from(u32::MAX)) as u32;
    Some(ParsedSteamAppManifest {
        app_id,
        name,
        is_ready,
        is_updating,
        size_on_disk_mb,
        last_played_epoch,
    })
}

/// Analisa `localconfig.vdf` coletando tempo total jogado (minutos) e último uso por `AppID`.
///
/// # Parâmetros
/// - `raw`: conteúdo limitado de `userdata/<id>/config/localconfig.vdf` (entrada).
///
/// # Retorno
/// Mapa `app_id -> (playtime_minutes, last_played_epoch)` mantendo somente jogos com registro numérico válido.
pub fn parse_steam_localconfig_playtimes(raw: &str) -> std::collections::BTreeMap<u32, (u32, i64)> {
    let mut out = std::collections::BTreeMap::new();
    let mut in_apps_block = false;
    let mut apps_depth: usize = 0;
    let mut current_depth: usize = 0;
    let mut pending_key = String::new();
    let mut current_app_id: Option<u32> = None;
    let mut cur_playtime: u32 = 0;
    let mut cur_last_played: i64 = 0;

    // Acompanha chaves de seção e abertura/fechamento de `{}` para ler somente o bloco `apps -> <AppID>`.
    for raw_line in raw.lines().take(120_000) {
        let trimmed = raw_line.trim();
        if trimmed.is_empty() {
            continue;
        }
        if trimmed == "{" {
            current_depth = current_depth.saturating_add(1);
            if !in_apps_block && pending_key.eq_ignore_ascii_case("apps") {
                in_apps_block = true;
                apps_depth = current_depth;
            } else if in_apps_block && current_depth == apps_depth + 1 {
                current_app_id = pending_key.parse::<u32>().ok().filter(|id| *id > 0);
                cur_playtime = 0;
                cur_last_played = 0;
            }
            pending_key.clear();
            continue;
        }
        if trimmed == "}" {
            if in_apps_block && current_depth == apps_depth + 1 {
                if let Some(app_id) = current_app_id.take() {
                    if cur_playtime > 0 || cur_last_played > 0 {
                        out.insert(app_id, (cur_playtime, cur_last_played));
                    }
                }
            } else if in_apps_block && current_depth == apps_depth {
                break;
            }
            current_depth = current_depth.saturating_sub(1);
            pending_key.clear();
            continue;
        }
        if let Some((k, v)) = extract_vdf_kv_pair(trimmed) {
            if in_apps_block && current_depth == apps_depth + 1 && current_app_id.is_some() {
                if k.eq_ignore_ascii_case("Playtime") {
                    cur_playtime = v.trim().parse::<u32>().unwrap_or(0);
                } else if k.eq_ignore_ascii_case("LastPlayed") {
                    cur_last_played = v.trim().parse::<i64>().unwrap_or(0).max(0);
                }
            }
            pending_key.clear();
            continue;
        }
        if trimmed.starts_with('"') && trimmed.ends_with('"') && trimmed.len() >= 2 {
            pending_key = trimmed[1..trimmed.len() - 1].to_owned();
        }
    }
    out
}

/// Remove caracteres de controle ASCII, normaliza espaços extremos e limita quantidade de caracteres Unicode.
///
/// # Parâmetros
/// - `raw`: texto potencialmente não confiável recebido de arquivo persistido ou UI (entrada).
/// - `max_chars`: limite superior de caracteres Unicode aceito pelo contrato (entrada).
///
/// # Retorno
/// `String` segura, sem quebras de controle e dentro do orçamento de caracteres especificado.
pub fn sanitize_plain_text(raw: &str, max_chars: usize) -> String {
    raw.chars()
        .filter(|ch| !ch.is_control() || *ch == '\n')
        .collect::<String>()
        .trim()
        .chars()
        .take(max_chars)
        .collect()
}

/// Indica se o caractere abre um emoji (figuras, símbolos e setas decorativas).
fn is_emoji_start(ch: char) -> bool {
    // Faixas dos emojis em figura; setas, ©, ® e ™ ficam de fora porque aparecem em nomes comuns.
    matches!(ch as u32, 0x1F300..=0x1FAFF | 0x2600..=0x27BF | 0x2B50 | 0x2B55 | 0x2300..=0x23FF)
}

/// Separa o emoji do começo de um nome ("🎮 Steam" vira "🎮" e "Steam").
///
/// Aceita o emoji com variação (`U+FE0F`), tom de pele e junções (`U+200D`). Quando o nome é só o emoji,
/// devolve o nome inteiro para não deixar a página sem nome.
///
/// # Parâmetros
/// - `name`: nome digitado pelo usuário (entrada).
///
/// # Retorno
/// Dupla (emoji, nome sem o emoji); o emoji vem vazio quando o nome não começa com um.
#[must_use]
pub fn split_leading_emoji(name: &str) -> (String, String) {
    let trimmed = name.trim();
    let mut chars = trimmed.char_indices().peekable();
    let Some((_, first)) = chars.next() else {
        return (String::new(), String::new());
    };
    if !is_emoji_start(first) {
        return (String::new(), trimmed.to_owned());
    }
    let mut end = first.len_utf8();
    // Loop sobre as marcas que continuam o mesmo emoji (variação, tom de pele, junção com outro emoji).
    while let Some(&(at, next)) = chars.peek() {
        let joins = matches!(next as u32, 0xFE0F | 0x20E3 | 0x1F3FB..=0x1F3FF);
        if joins {
            end = at + next.len_utf8();
            chars.next();
        } else if next == '\u{200D}' {
            chars.next();
            match chars.peek() {
                Some(&(after, mate)) if is_emoji_start(mate) => {
                    end = after + mate.len_utf8();
                    chars.next();
                }
                _ => break,
            }
        } else {
            break;
        }
    }
    let rest = trimmed[end..].trim().to_owned();
    if rest.is_empty() {
        return (String::new(), trimmed.to_owned());
    }
    (trimmed[..end].to_owned(), rest)
}

/// Quantidade máxima de chaves de configuração por widget persistido na grade.
pub const GADGETS_MAX_WIDGET_OPTIONS: usize = 24;
/// Limite máximo de caracteres por valor de opção de widget (`lines`, `textarea`, `zones`, `widgets`).
pub const GADGETS_MAX_OPTION_VALUE_CHARS: usize = 2_048;

/// Sanitiza o mapa `key -> value` de opções individuais de um widget, restringindo chaves,
/// tamanho máximo por valor e caracteres de controle perigosos.
///
/// # Parâmetros
/// - `raw`: mapa bruto recebido da UI ou de arquivo persistido (entrada).
///
/// # Retorno
/// Mapa `BTreeMap` contendo apenas chaves válidas e valores normalizados.
fn sanitize_widget_options(
    raw: &std::collections::BTreeMap<String, String>,
) -> std::collections::BTreeMap<String, String> {
    let mut clean = std::collections::BTreeMap::new();
    // Itera em ordem determinística (BTreeMap), limitando total de chaves para evitar abuso de memória/JSON.
    for (k, v) in raw {
        if clean.len() >= GADGETS_MAX_WIDGET_OPTIONS {
            break;
        }
        let key = k.trim();
        let valid_key = !key.is_empty()
            && key.len() <= 32
            && key
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-');
        if !valid_key {
            continue;
        }
        clean.insert(
            key.to_owned(),
            sanitize_plain_text(v, GADGETS_MAX_OPTION_VALUE_CHARS),
        );
    }
    clean
}

/// Valida e normaliza uma cor hexadecimal `#RRGGBB`, aplicando valor seguro padrão caso inválida.
///
/// # Parâmetros
/// - `raw`: texto recebido para cor de destaque ou tecla (entrada).
/// - `fallback`: cor padrão já validada usada caso a entrada seja inválida (entrada).
///
/// # Retorno
/// String exata `#RRGGBB` em ASCII minúsculo.
pub fn sanitize_hex_color(raw: &str, fallback: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.len() == 7
        && trimmed.starts_with('#')
        && trimmed[1..].chars().all(|c| c.is_ascii_hexdigit())
    {
        return trimmed.to_ascii_lowercase();
    }
    fallback.to_owned()
}

/// Constrói valor sanitizado de push webhook pronto para armazenamento em memória e UI.
///
/// # Parâmetros
/// - `raw_key`: identificador da métrica na rota `/api/push/<key>` (entrada).
/// - `raw_value`: representação textual do valor recebido sem normalização (entrada).
/// - `raw_unit`: unidade opcional (`"%"`, `"°C"`, ...; entrada).
/// - `raw_sub`: subtítulo contextual opcional (entrada).
/// - `raw_level`: nível visual opcional (`"ok"`, `"warn"`, `"error"`, `"info"`; entrada).
/// - `ttl_sec`: validade opcional em segundos (`1..=86400`; `None` mantém sem expiração automática).
/// - `now_epoch`: instante UNIX atual em segundos (entrada).
/// - `updated_at_label`: carimbo local formatado para exibição na tabela e widget (entrada).
///
/// # Retorno
/// Registro `GadgetsWebhookValueV1` higienizado ou código de erro estável se chave/valor forem inválidos.
#[allow(clippy::too_many_arguments)]
pub fn build_sanitized_webhook_value(
    raw_key: &str,
    raw_value: &str,
    raw_unit: &str,
    raw_sub: &str,
    raw_level: &str,
    ttl_sec: Option<u32>,
    now_epoch: i64,
    updated_at_label: &str,
) -> Result<GadgetsWebhookValueV1, &'static str> {
    let key = sanitize_webhook_key(raw_key)?;
    let value_display = sanitize_plain_text(raw_value, 96).replace('\n', " ");
    if value_display.is_empty() {
        return Err("webhook_value_empty");
    }
    let unit = sanitize_plain_text(raw_unit, 16).replace('\n', " ");
    let sub = sanitize_plain_text(raw_sub, 64).replace('\n', " ");
    let level = sanitize_webhook_level(raw_level);
    let expires_at_epoch = ttl_sec
        .map(|sec| sec.clamp(1, 86_400))
        .map(|sec| now_epoch.saturating_add(i64::from(sec)));

    Ok(GadgetsWebhookValueV1 {
        key,
        value_display,
        unit,
        sub,
        level,
        updated_at: sanitize_plain_text(updated_at_label, 32),
        updated_at_epoch: now_epoch,
        expires_at_epoch,
    })
}

/// Constrói notificação sanitizada de webhook para a caixa local do Hub (`inbox`).
///
/// # Parâmetros
/// - `raw_title`: título curto enviado por `/api/notify` (entrada).
/// - `raw_text`: corpo informativo sanitizado sem HTML/controles (entrada).
/// - `raw_level`: severidade visual fechada (`"ok"`, `"warn"`, `"error"`, `"info"`).
/// - `at_label`: horário local formatado `"HH:MM"` (entrada).
///
/// # Retorno
/// `GadgetsNotificationItemV1` pronto para inserção ou `"webhook_notify_empty"` se vazio.
pub fn build_sanitized_notification(
    raw_title: &str,
    raw_text: &str,
    raw_level: &str,
    at_label: &str,
) -> Result<GadgetsNotificationItemV1, &'static str> {
    let clean_title = sanitize_plain_text(raw_title, 48).replace('\n', " ");
    let clean_text = sanitize_plain_text(raw_text, 180).replace('\n', " ");
    if clean_title.is_empty() && clean_text.is_empty() {
        return Err("webhook_notify_empty");
    }
    let level = {
        let normalized = sanitize_webhook_level(raw_level);
        if normalized.is_empty() {
            "info".to_owned()
        } else {
            normalized
        }
    };
    Ok(GadgetsNotificationItemV1 {
        title: if clean_title.is_empty() {
            "Webhook".to_owned()
        } else {
            clean_title
        },
        text: clean_text,
        level,
        at: sanitize_plain_text(at_label, 16),
    })
}

/// Valida e normaliza a chave de rota de webhook (`/api/push/<key>`), bloqueando travessia e símbolos.
///
/// # Parâmetros
/// - `raw`: segmento da URL recebido via HTTP/TLS ou interface (entrada).
///
/// # Retorno
/// Chave ASCII segura `[a-zA-Z0-9._-]` de `1..=48` caracteres ou `"invalid_webhook_key"`.
pub fn sanitize_webhook_key(raw: &str) -> Result<String, &'static str> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > 48 {
        return Err("invalid_webhook_key");
    }
    if trimmed.starts_with('.') || trimmed.ends_with('.') || trimmed.contains("..") {
        return Err("invalid_webhook_key");
    }
    if !trimmed
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '.'))
    {
        return Err("invalid_webhook_key");
    }
    Ok(trimmed.to_owned())
}

/// Converte sinônimos comuns de severidade de webhook em valores visuais fechados.
fn sanitize_webhook_level(raw: &str) -> String {
    match raw.trim().to_ascii_lowercase().as_str() {
        "ok" | "success" | "pass" | "passed" => "ok".to_owned(),
        "warn" | "warning" => "warn".to_owned(),
        "error" | "err" | "fail" | "failed" | "critical" => "error".to_owned(),
        "info" => "info".to_owned(),
        _ => String::new(),
    }
}

/// Extrai valor numérico opcional de uma representação textual de push (`"21.5"`, `"84%"`).
fn parse_webhook_numeric_value(raw: &str) -> Option<f64> {
    let trimmed = raw.trim().trim_end_matches('%').trim();
    trimmed.parse::<f64>().ok().filter(|n| n.is_finite())
}

/// Verifica se uma string de valor representa estado ativo booleano/numérico para operador `on`.
fn is_webhook_truthy(raw: &str) -> bool {
    let trimmed = raw.trim();
    !trimmed.is_empty()
        && trimmed != "0"
        && !trimmed.eq_ignore_ascii_case("false")
        && !trimmed.eq_ignore_ascii_case("off")
        && !trimmed.eq_ignore_ascii_case("closed")
}

/// Gera identificador ASCII seguro (`[a-z0-9-]`) e único para teclas de Control Deck/Atalhos.
///
/// # Parâmetros
/// - `raw_label`: rótulo base ou identificador digitado pelo usuário (entrada).
/// - `existing_ids`: lista de identificadores já ocupados que não podem ser repetidos (entrada).
///
/// # Retorno
/// Slug estável e único garantido (ex.: `"terminal"`, `"nova-tecla-2"`).
pub fn slugify_shortcut_id(raw_label: &str, existing_ids: &[String]) -> String {
    let mut base = String::with_capacity(24);
    let mut prev_dash = false;
    // Converte caracteres alfanuméricos ASCII para slug enxuto ignorando sinais não seguros.
    for ch in raw_label.trim().chars() {
        let mapped = match ch {
            'á' | 'à' | 'â' | 'ã' | 'ä' | 'Á' | 'À' | 'Â' | 'Ã' => 'a',
            'é' | 'ê' | 'è' | 'É' | 'Ê' | 'È' => 'e',
            'í' | 'ì' | 'î' | 'Í' | 'Ì' | 'Î' => 'i',
            'ó' | 'ô' | 'õ' | 'ò' | 'Ó' | 'Ô' | 'Õ' => 'o',
            'ú' | 'ù' | 'û' | 'Ú' | 'Ù' => 'u',
            'ç' | 'Ç' => 'c',
            c if c.is_ascii_alphanumeric() => c.to_ascii_lowercase(),
            _ => '-',
        };
        if mapped == '-' {
            if !prev_dash && !base.is_empty() {
                base.push('-');
                prev_dash = true;
            }
        } else {
            base.push(mapped);
            prev_dash = false;
        }
        if base.len() >= 32 {
            break;
        }
    }
    while base.ends_with('-') {
        base.pop();
    }
    if base.is_empty() {
        base.push_str("atalho");
    }
    if !existing_ids.iter().any(|id| id == &base) {
        return base;
    }
    let mut suffix: usize = 2;
    // Busca o próximo sufixo numérico disponível com limite fixo para nunca entrar em laço infinito.
    while suffix < 10_000 {
        let candidate = format!("{base}-{suffix}");
        if !existing_ids.iter().any(|id| id == &candidate) {
            return candidate;
        }
        suffix += 1;
    }
    format!("{base}-9999")
}

/// Mascara qualquer token secreto exibindo apenas prefixo seguro e os 4 últimos caracteres.
///
/// # Parâmetros
/// - `raw_token`: segredo completo lido temporariamente no Cofre Windows (entrada).
///
/// # Retorno
/// String sanitizada (`tkb_wh_••••XXXX`) apropriada para interface e relatórios de diagnóstico.
pub fn mask_webhook_token(raw_token: &str) -> String {
    let trimmed = raw_token.trim();
    if trimmed.is_empty() {
        return "(gerada ao ativar Cofre)".to_owned();
    }
    let chars: Vec<char> = trimmed.chars().collect();
    if chars.len() <= 8 {
        return "tkb_wh_••••".to_owned();
    }
    let prefix: String = chars.iter().take(7).collect();
    let tail: String = chars.iter().skip(chars.len() - 4).collect();
    format!("{prefix}••••{tail}")
}

/// Verifica colisão AABB entre dois retângulos na grade `12×6` sem permitir sobreposição.
///
/// # Parâmetros
/// - `a`: primeiro widget posicionado na página (entrada).
/// - `b`: segundo widget comparado na mesma página (entrada).
///
/// # Retorno
/// `true` se houver interseção de pelo menos uma célula `1×1`; `false` caso disjuntos.
pub fn widgets_overlap(a: &GadgetsWidgetPlacementV1, b: &GadgetsWidgetPlacementV1) -> bool {
    let ax2 = u16::from(a.col) + u16::from(a.w);
    let ay2 = u16::from(a.row) + u16::from(a.h);
    let bx2 = u16::from(b.col) + u16::from(b.w);
    let by2 = u16::from(b.row) + u16::from(b.h);

    u16::from(a.col) < bx2
        && ax2 > u16::from(b.col)
        && u16::from(a.row) < by2
        && ay2 > u16::from(b.row)
}

/// Valida o layout próprio da placa: grade `4×3`, tipos do catálogo, IDs únicos e sem sobreposição.
///
/// # Parâmetros
/// - `widgets`: blocos posicionados para a placa (entrada; pode ser vazio).
///
/// # Retorno
/// Blocos sanitizados ou código estável de erro (`board_widget_overlap`, `board_widget_out_of_bounds`, etc.).
pub fn validate_board_widgets(
    widgets: &[GadgetsWidgetPlacementV1],
) -> Result<Vec<GadgetsWidgetPlacementV1>, &'static str> {
    if widgets.len() > GADGETS_MAX_BOARD_WIDGETS {
        return Err("too_many_board_widgets");
    }
    let mut clean: Vec<GadgetsWidgetPlacementV1> = Vec::with_capacity(widgets.len());
    let mut seen_ids = BTreeSet::new();
    // Os tamanhos mínimos do catálogo valem só para a grade do celular, não para a da placa.
    for w in widgets {
        if lookup_widget_meta(&w.widget_type).is_none() {
            return Err("unknown_widget_type");
        }
        if w.w == 0
            || w.h == 0
            || u16::from(w.col) + u16::from(w.w) > u16::from(GADGETS_BOARD_COLS)
            || u16::from(w.row) + u16::from(w.h) > u16::from(GADGETS_BOARD_ROWS)
        {
            return Err("board_widget_out_of_bounds");
        }
        let wid = sanitize_plain_text(&w.id, 32);
        if wid.is_empty() || !seen_ids.insert(wid.clone()) {
            return Err("invalid_or_duplicate_board_widget_id");
        }
        let sanitized = GadgetsWidgetPlacementV1 {
            id: wid,
            widget_type: w.widget_type.clone(),
            title: sanitize_plain_text(&w.title, 48),
            sub: sanitize_plain_text(&w.sub, 64),
            col: w.col,
            row: w.row,
            w: w.w,
            h: w.h,
            options: sanitize_widget_options(&w.options),
        };
        if clean.iter().any(|prev| widgets_overlap(&sanitized, prev)) {
            return Err("board_widget_overlap");
        }
        clean.push(sanitized);
    }
    Ok(clean)
}

/// Valida e normaliza uma única página da grade `12×6`, rejeitando colisão ou tipo fora do catálogo.
///
/// # Parâmetros
/// - `page`: página enviada pela UI ou carregada do arquivo local (entrada).
///
/// # Retorno
/// `Ok(GadgetsPageV1)` sanitizada ou código estável de erro (`widget_overlap`, `out_of_bounds`, etc.).
pub fn validate_page(page: &GadgetsPageV1) -> Result<GadgetsPageV1, &'static str> {
    if page.widgets.len() > GADGETS_MAX_WIDGETS_PER_PAGE {
        return Err("too_many_widgets_in_page");
    }
    let clean_id = slugify_shortcut_id(&page.id, &[]);
    let typed_name = sanitize_plain_text(&page.name, 48);
    if typed_name.is_empty() {
        return Err("empty_page_name");
    }
    // Emoji digitado no começo do nome vira o ícone da página, sem aparecer duas vezes.
    let (typed_icon, clean_name) = split_leading_emoji(&typed_name);
    let clean_icon = if typed_icon.is_empty() {
        sanitize_plain_text(&page.icon, 8)
    } else {
        typed_icon
    };
    let idle_return = match page.idle_return.as_str() {
        "default" | "30" | "180" | "never" => page.idle_return.clone(),
        _ => "default".to_owned(),
    };

    let mut clean_widgets = Vec::with_capacity(page.widgets.len());
    let mut seen_ids = BTreeSet::new();

    // Valida cada widget contra o catálogo, limites 12×6, unicidade de ID e colisão AABB.
    for w in &page.widgets {
        let meta = lookup_widget_meta(&w.widget_type).ok_or("unknown_widget_type")?;
        if w.w < meta.min_w || w.h < meta.min_h {
            return Err("widget_below_min_size");
        }
        if u16::from(w.col) + u16::from(w.w) > u16::from(GADGETS_GRID_COLS)
            || u16::from(w.row) + u16::from(w.h) > u16::from(GADGETS_GRID_ROWS)
        {
            return Err("widget_out_of_bounds");
        }
        let wid = sanitize_plain_text(&w.id, 32);
        if wid.is_empty() || !seen_ids.insert(wid.clone()) {
            return Err("invalid_or_duplicate_widget_id");
        }
        let clean_opts = sanitize_widget_options(&w.options);

        let sanitized = GadgetsWidgetPlacementV1 {
            id: wid,
            widget_type: w.widget_type.clone(),
            title: sanitize_plain_text(&w.title, 48),
            sub: sanitize_plain_text(&w.sub, 64),
            col: w.col,
            row: w.row,
            w: w.w,
            h: w.h,
            options: clean_opts,
        };

        // Garante estritamente a regra do Hub: "Os widgets não podem se sobrepor".
        for prev in &clean_widgets {
            if widgets_overlap(&sanitized, prev) {
                return Err("widget_overlap");
            }
        }
        clean_widgets.push(sanitized);
    }

    Ok(GadgetsPageV1 {
        id: clean_id,
        name: clean_name,
        icon: if clean_icon.is_empty() {
            "◻".to_owned()
        } else {
            clean_icon
        },
        shown: page.shown,
        idle_return,
        companion_mode: page.companion_mode,
        widgets: clean_widgets,
        board_widgets: validate_board_widgets(&page.board_widgets)?,
    })
}

/// Valida e normaliza a configuração completa do configurador antes de persistir ou aplicar JSON.
///
/// # Parâmetros
/// - `config`: estrutura recebida da UI, importação JSON em `Avançado` ou disco local (entrada).
///
/// # Retorno
/// Configuração normalizada dentro dos limites de segurança ou código de erro estável.
pub fn validate_and_normalize_config(
    config: GadgetsPersistedConfigV1,
) -> Result<GadgetsPersistedConfigV1, &'static str> {
    if config.schema_version != GADGETS_HUB_SCHEMA_VERSION {
        return Err("unsupported_schema_version");
    }
    if config.pages.is_empty() {
        return Err("at_least_one_page_required");
    }
    if config.pages.len() > GADGETS_MAX_PAGES {
        return Err("too_many_pages");
    }
    if config.shortcuts.len() > GADGETS_MAX_SHORTCUTS {
        return Err("too_many_shortcuts");
    }
    if config.rules.len() > GADGETS_MAX_RULES {
        return Err("too_many_rules");
    }

    let mut clean_pages = Vec::with_capacity(config.pages.len());
    let mut seen_page_ids = BTreeSet::new();
    // Normaliza cada página individualmente e assegura IDs distintos.
    for pg in &config.pages {
        let mut normalized = validate_page(pg)?;
        if !seen_page_ids.insert(normalized.id.clone()) {
            normalized.id = slugify_shortcut_id(&normalized.id, &clean_pages.iter().map(|p: &GadgetsPageV1| p.id.clone()).collect::<Vec<_>>());
            seen_page_ids.insert(normalized.id.clone());
        }
        clean_pages.push(normalized);
    }

    let mut clean_shortcuts = Vec::with_capacity(config.shortcuts.len());
    let mut existing_sc_ids = Vec::with_capacity(config.shortcuts.len());
    // Garante slugs ASCII seguros e bloqueia sequências nulas nos atalhos locais.
    for sc in &config.shortcuts {
        let id = slugify_shortcut_id(if sc.id.trim().is_empty() { &sc.label } else { &sc.id }, &existing_sc_ids);
        let label = sanitize_plain_text(&sc.label, 36);
        if label.is_empty() {
            return Err("empty_shortcut_label");
        }
        existing_sc_ids.push(id.clone());
        clean_shortcuts.push(GadgetsShortcutV1 {
            id,
            label,
            icon: sanitize_plain_text(&sc.icon, 24),
            color: sanitize_hex_color(&sc.color, "#2ee0b6"),
            action: sc.action,
            target: sanitize_plain_text(&sc.target, 260),
            args: sanitize_plain_text(&sc.args, 260),
            cwd: sanitize_plain_text(&sc.cwd, 260),
            toggle: sc.toggle,
            active: sc.active,
            long_press_id: sanitize_plain_text(&sc.long_press_id, 32),
        });
    }

    let mut clean_rules = Vec::with_capacity(config.rules.len());
    let mut seen_rule_ids = BTreeSet::new();
    // Higieniza cada regra garantindo identificador único, limites numéricos e prioridade fechada.
    for (idx, r) in config.rules.iter().enumerate() {
        let raw_rid = sanitize_plain_text(&r.id, 32);
        let rid = if raw_rid.is_empty() || !seen_rule_ids.insert(raw_rid.clone()) {
            let fallback = format!("r{}", idx + 1);
            seen_rule_ids.insert(fallback.clone());
            fallback
        } else {
            raw_rid
        };
        clean_rules.push(GadgetsRuleV1 {
            id: rid,
            name: sanitize_plain_text(&r.name, 64),
            enabled: r.enabled,
            when: sanitize_plain_text(&r.when, 32),
            match_expr: sanitize_plain_text(&r.match_expr, 96),
            op: sanitize_plain_text(&r.op, 16),
            arg: sanitize_plain_text(&r.arg, 64),
            for_sec: r.for_sec.min(3_600),
            then: r.then,
            page_id: sanitize_plain_text(&r.page_id, 48),
            shortcut_id: sanitize_plain_text(&r.shortcut_id, 48),
            push_key: sanitize_plain_text(&r.push_key, 48),
            push_value: sanitize_plain_text(&r.push_value, 96),
            text: sanitize_plain_text(&r.text, 160),
            level: sanitize_plain_text(&r.level, 16),
            while_active: r.while_active,
            days: sanitize_plain_text(&r.days, 48),
            during: sanitize_plain_text(&r.during, 16),
            cooldown_min: r.cooldown_min.min(1_440),
            priority: r.priority.clamp(1, 9),
            countdown_sec: r.countdown_sec.map(|v| v.min(30)),
        });
    }

    let mut clean_general = config.general;
    clean_general.display = normalize_display_config(clean_general.display, &clean_pages);
    // Nori, Mochi e Susu permanecem desabilitados temporariamente até a entrega dos Guardiões do Brasil.
    clean_general.companion.character_id = match clean_general.companion.character_id.as_str() {
        "tokibi_maguinho" => "tokibi_maguinho".to_owned(),
        _ => "tokibi_maguinho".to_owned(),
    };
    clean_general.companion.outfit_id = match clean_general.companion.outfit_id.as_str() {
        "marfim_solar" | "musgo_relicario" | "obsidiana_arcana" | "carmesim_forja" => {
            clean_general.companion.outfit_id
        }
        _ => "marfim_solar".to_owned(),
    };
    if clean_general.webhook_port < 1024 || clean_general.webhook_port >= u16::MAX {
        clean_general.webhook_port = 9475;
    }
    clean_general.weather = sanitize_gadgets_weather_config(&clean_general.weather);
    clean_general.ping = sanitize_gadgets_ping_config(&clean_general.ping)?;
    clean_general.connection = sanitize_gadgets_connection_config(&clean_general.connection)?;
    clean_general.ai = sanitize_gadgets_ai_config(&clean_general.ai);
    clean_general.devices.truncate(8);

    let board_pages = validate_board_pages(&config.board_pages, &mut clean_pages)?;

    Ok(GadgetsPersistedConfigV1 {
        schema_version: GADGETS_HUB_SCHEMA_VERSION,
        board_pages,
        pages: clean_pages,
        shortcuts: clean_shortcuts,
        rules: clean_rules,
        general: clean_general,
    })
}

/// Máximo de páginas próprias da placa.
pub const GADGETS_MAX_BOARD_PAGES: usize = 12;

/// Valida as páginas da placa. Layouts antigos, guardados dentro das páginas do celular,
/// são movidos para cá na primeira leitura.
///
/// # Parâmetros
/// - `raw`: páginas da placa recebidas (entrada).
/// - `pages`: páginas do celular já validadas; perdem o layout antigo da placa (entrada/saída).
fn validate_board_pages(
    raw: &[GadgetsBoardPageV1],
    pages: &mut [GadgetsPageV1],
) -> Result<Vec<GadgetsBoardPageV1>, &'static str> {
    let mut source = raw.to_vec();
    if source.is_empty() {
        source = pages
            .iter()
            .filter(|p| !p.board_widgets.is_empty())
            .take(GADGETS_MAX_BOARD_PAGES)
            .map(|p| GadgetsBoardPageV1 {
                id: p.id.clone(),
                name: p.name.clone(),
                // O ícone do celular acompanha a página que vira própria da placa ("◻" é o marcador de "sem ícone").
                icon: if p.icon == "◻" { String::new() } else { p.icon.clone() },
                board_widgets: p.board_widgets.clone(),
            })
            .collect();
    }
    for page in pages.iter_mut() {
        page.board_widgets.clear();
    }
    if source.len() > GADGETS_MAX_BOARD_PAGES {
        return Err("too_many_board_pages");
    }
    let mut seen = BTreeSet::new();
    let mut clean = Vec::with_capacity(source.len());
    // Cada página da placa precisa de identificador único e blocos dentro da grade.
    for page in &source {
        let id = sanitize_plain_text(&page.id, 48);
        if id.is_empty() || !seen.insert(id.clone()) {
            return Err("invalid_or_duplicate_board_page_id");
        }
        let typed = sanitize_plain_text(&page.name, 48);
        // Emoji digitado no começo do nome vira o ícone da página.
        let (typed_icon, name) = split_leading_emoji(&typed);
        let icon = if typed_icon.is_empty() {
            sanitize_plain_text(&page.icon, 8)
        } else {
            typed_icon
        };
        clean.push(GadgetsBoardPageV1 {
            id,
            name: if name.is_empty() {
                "Página".to_owned()
            } else {
                name
            },
            icon,
            board_widgets: validate_board_widgets(&page.board_widgets)?,
        });
    }
    Ok(clean)
}

/// Normaliza preferências de Aparência global, Tela e Mudança de página mantendo compatibilidade segura.
///
/// # Parâmetros
/// - `raw`: preferência visual recebida da UI, JSON ou disco local (entrada).
/// - `pages`: páginas já validadas para conferir `home_page` e `preview_page_id` válidos (entrada).
///
/// # Retorno
/// `GadgetsDisplayConfigV1` restrito às enumerações e limites aprovados.
fn normalize_display_config(
    raw: GadgetsDisplayConfigV1,
    pages: &[GadgetsPageV1],
) -> GadgetsDisplayConfigV1 {
    let home_page = if pages.iter().any(|p| p.id == raw.home_page) {
        raw.home_page
    } else {
        pages.first().map_or_else(|| "home".to_owned(), |p| p.id.clone())
    };
    let preview_page_id = {
        let clean = sanitize_plain_text(&raw.preview_page_id, 48);
        if !clean.is_empty() && pages.iter().any(|p| p.id == clean) {
            clean
        } else {
            String::new()
        }
    };
    let surface = match raw.surface.trim() {
        "inherit" | "original" | "rounded" | "flat" | "content" | "seamless" => {
            raw.surface.trim().to_owned()
        }
        _ => "inherit".to_owned(),
    };
    let font = match raw.font.trim() {
        "original" | "sans" | "rounded" | "condensed" | "serif" | "mono" => {
            raw.font.trim().to_owned()
        }
        _ => "original".to_owned(),
    };
    let border = match raw.border.trim() {
        "original" | "hairline" | "accent" | "none" => raw.border.trim().to_owned(),
        _ => "original".to_owned(),
    };
    let shadow = match raw.shadow.trim() {
        "original" | "none" | "soft" => raw.shadow.trim().to_owned(),
        _ => "original".to_owned(),
    };
    let language = if raw.language.trim().eq_ignore_ascii_case("en") {
        "en".to_owned()
    } else {
        "pt-BR".to_owned()
    };
    let theme = match raw.theme.trim() {
        "default" | "amoled" | "midnight" | "graphite" => raw.theme.trim().to_owned(),
        _ => "default".to_owned(),
    };
    let orientation = match raw.orientation.trim() {
        "landscape" | "portrait" | "auto" => raw.orientation.trim().to_owned(),
        _ => "landscape".to_owned(),
    };
    let page_bar = match raw.page_bar.trim() {
        "dots" | "auto" | "bar" => raw.page_bar.trim().to_owned(),
        _ => "dots".to_owned(),
    };
    let page_bar_side = match raw.page_bar_side.trim() {
        "bottom" | "left" | "right" => raw.page_bar_side.trim().to_owned(),
        _ => "bottom".to_owned(),
    };
    GadgetsDisplayConfigV1 {
        home_page,
        idle_return_sec: raw.idle_return_sec.min(3_600),
        switch_countdown_sec: raw.switch_countdown_sec.min(30),
        corner_radius: raw.corner_radius.min(24),
        burn_in_shift: raw.burn_in_shift,
        show_seconds: raw.show_seconds,
        hour12: raw.hour12,
        page_bar,
        page_bar_side,
        surface,
        font,
        accent: sanitize_hex_color(&raw.accent, "#2ee0b6"),
        font_size: raw.font_size.map(|v| v.clamp(10, 24)),
        radius: raw.radius.map(|v| v.min(24)),
        widget_gap: raw.widget_gap.map(|v| v.min(24)),
        widget_padding: raw.widget_padding.map(|v| v.min(24)),
        page_padding: raw.page_padding.map(|v| v.min(32)),
        preview_page_id,
        border,
        shadow,
        language,
        theme,
        orientation,
        art_tint: raw.art_tint,
        vibrate: raw.vibrate,
        finish_toast: raw.finish_toast,
        volume_keys: raw.volume_keys,
        auto_brightness: raw.auto_brightness,
        night_when_dark: raw.night_when_dark,
        night_when_unreachable: raw.night_when_unreachable,
        proximity_wake: raw.proximity_wake,
        controls_top: raw.controls_top,
        unreachable_night_delay_min: raw.unreachable_night_delay_min.clamp(1, 30),
        idle_dim_min: raw.idle_dim_min.min(1_440),
        touch_grace_sec: raw.touch_grace_sec.min(600),
        min_dwell_sec: raw.min_dwell_sec.min(600),
        hold_max_min: raw.hold_max_min.min(1_440),
        night_brightness_percent: raw.night_brightness_percent.clamp(1, 30),
    }
}

/// Valida rigorosamente um destino de ping aceitando somente IPv4, IPv6 ou hostname RFC ASCII sem esquemas/caminhos.
///
/// # Parâmetros
/// - `raw`: endereço ou hostname informado pelo usuário ou JSON importado (`""` desativa monitoramento, entrada).
///
/// # Retorno
/// String normalizada (`""` para desativado) ou `Err("invalid_ping_host")` quando houver caracteres inválidos.
pub fn sanitize_ping_host(raw: &str) -> Result<String, &'static str> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok(String::new());
    }
    if trimmed.len() > 128 {
        return Err("invalid_ping_host");
    }
    if trimmed.contains("://")
        || trimmed.chars().any(|c| {
            c.is_control()
                || c.is_whitespace()
                || matches!(
                    c,
                    '/' | '\\' | '?' | '#' | '@' | ';' | '&' | '|' | '$' | '`' | '"' | '\'' | '<' | '>' | '(' | ')' | '{' | '}'
                )
        })
    {
        return Err("invalid_ping_host");
    }
    if trimmed.parse::<Ipv4Addr>().is_ok() {
        return Ok(trimmed.to_owned());
    }
    let ipv6_candidate = trimmed
        .strip_prefix('[')
        .and_then(|s| s.strip_suffix(']'))
        .unwrap_or(trimmed);
    if ipv6_candidate.parse::<Ipv6Addr>().is_ok() {
        return Ok(ipv6_candidate.to_ascii_lowercase());
    }
    if trimmed.contains(':')
        || trimmed.starts_with('.')
        || trimmed.ends_with('.')
        || trimmed.contains("..")
    {
        return Err("invalid_ping_host");
    }
    // Valida cada rótulo DNS seguindo RFC 1123 (`1..=63` chars `[A-Za-z0-9-]`, sem hífen nas pontas).
    for label in trimmed.split('.') {
        if label.is_empty()
            || label.len() > 63
            || label.starts_with('-')
            || label.ends_with('-')
            || !label.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
        {
            return Err("invalid_ping_host");
        }
    }
    Ok(trimmed.to_ascii_lowercase())
}

/// Higieniza host de ping e lista limitada de adaptadores selecionados em `Geral › Ping`.
///
/// # Parâmetros
/// - `raw`: bloco bruto vindo da interface, disco local ou JSON (entrada).
///
/// # Retorno
/// Bloco `GadgetsPingConfigV1` seguro ou `"invalid_ping_host"` se o alvo contiver URL/metacaracteres.
pub fn sanitize_gadgets_ping_config(
    raw: &GadgetsPingConfigV1,
) -> Result<GadgetsPingConfigV1, &'static str> {
    let host = sanitize_ping_host(&raw.host)?;
    let mut selected_adapters = Vec::new();
    let mut seen = BTreeSet::new();
    // Preserva até 16 identificadores/nomes distintos em ordem estável sem vazios.
    for item in &raw.selected_adapters {
        let clean = sanitize_plain_text(item, 64);
        if clean.is_empty() {
            continue;
        }
        let key = clean.to_ascii_lowercase();
        if seen.insert(key) {
            selected_adapters.push(clean);
            if selected_adapters.len() >= 16 {
                break;
            }
        }
    }
    Ok(GadgetsPingConfigV1 {
        host,
        selected_adapters,
    })
}

/// Valida caminho opcional informado para `adb.exe`, bloqueando executáveis arbitrários, travessia ou UNC.
///
/// # Parâmetros
/// - `raw`: caminho configurado pelo usuário (`""` significa autodetecção, entrada).
///
/// # Retorno
/// Caminho normalizado ou `Err("invalid_adb_path")` se apontar fora do binário `adb.exe`.
pub fn sanitize_adb_executable_path(raw: &str) -> Result<String, &'static str> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok(String::new());
    }
    if trimmed.len() > 260
        || trimmed.starts_with(r"\\")
        || trimmed.starts_with("//")
        || trimmed.contains("..")
        || trimmed.chars().any(|c| {
            c.is_control()
                || matches!(
                    c,
                    ';' | '&' | '|' | '$' | '`' | '"' | '\'' | '<' | '>' | '(' | ')' | '{' | '}' | '?' | '*'
                )
        })
    {
        return Err("invalid_adb_path");
    }
    let file_part = trimmed.rsplit(['\\', '/']).next().unwrap_or("");
    if !file_part.eq_ignore_ascii_case("adb.exe") {
        return Err("invalid_adb_path");
    }
    Ok(trimmed.to_owned())
}

/// Lista fechada de aplicativos desktop seguros permitidos para abertura direta por atalho `Program` (sem shell).
const ALLOWLISTED_SHORTCUT_PROGRAMS: &[&str] = &[
    "wt.exe",
    "explorer.exe",
    "code",
    "code.exe",
    "calc.exe",
    "snippingtool.exe",
    "taskmgr.exe",
    "notepad.exe",
    "mspaint.exe",
    "control.exe",
    "spotify.exe",
    "discord.exe",
    "obs64.exe",
    "chrome.exe",
    "msedge.exe",
    "firefox.exe",
    "brave.exe",
    "vlc.exe",
];

/// Valida URL segura para atalho do Control Deck aceitando somente esquemas `https://`, `http://` ou `tokibi://`.
///
/// # Parâmetros
/// - `raw_url`: endereço configurado no atalho pela UI desktop (entrada).
///
/// # Retorno
/// URL limpa e limitada a `260` caracteres ou erro estável `"invalid_shortcut_url"`.
pub fn validate_safe_shortcut_url(raw_url: &str) -> Result<String, &'static str> {
    let trimmed = raw_url.trim();
    if trimmed.is_empty()
        || trimmed.len() > 260
        || trimmed
            .chars()
            .any(|c| c.is_control() || c.is_whitespace() || matches!(c, '"' | '\'' | '<' | '>'))
    {
        return Err("invalid_shortcut_url");
    }
    let lower = trimmed.to_ascii_lowercase();
    if !(lower.starts_with("https://")
        || lower.starts_with("http://")
        || lower.starts_with("tokibi://"))
    {
        return Err("invalid_shortcut_url");
    }
    Ok(trimmed.to_owned())
}

/// Retorna a URL HTTP(S) de `shortcut` para cartões que só podem abrir links externos.
pub fn external_shortcut_url(shortcut: &GadgetsShortcutV1) -> Result<String, &'static str> {
    if shortcut.action != GadgetsShortcutActionV1::Url {
        return Err("shortcut_not_external_url");
    }
    let url = validate_safe_shortcut_url(&shortcut.target)?;
    let host = url.split_once("://").and_then(|(_, rest)| rest.split(['/', '?', '#']).next());
    if url.to_ascii_lowercase().starts_with("tokibi://") || host.is_none_or(str::is_empty) {
        return Err("shortcut_not_external_url");
    }
    Ok(url)
}

/// Valida o executável de um atalho `Program` contra a permit-list fechada do Core Rust (zero shell).
///
/// # Parâmetros
/// - `raw_target`: nome ou caminho de executável informado no atalho (entrada).
///
/// # Retorno
/// Identificador canônico em minúsculas (`"wt.exe"`, `"code"`, etc.) ou `"disallowed_shortcut_program"`.
pub fn validate_allowlisted_program_target(raw_target: &str) -> Result<String, &'static str> {
    let trimmed = raw_target.trim();
    if trimmed.is_empty()
        || trimmed.len() > 260
        || trimmed.starts_with(r"\\")
        || trimmed.starts_with("//")
        || trimmed.contains("..")
        || trimmed.chars().any(|c| {
            c.is_control()
                || matches!(
                    c,
                    ';' | '&' | '|' | '$' | '`' | '"' | '\'' | '<' | '>' | '(' | ')' | '{' | '}' | '?' | '*'
                )
        })
    {
        return Err("disallowed_shortcut_program");
    }
    let base = trimmed
        .rsplit(['\\', '/'])
        .next()
        .unwrap_or("")
        .to_ascii_lowercase();
    if let Some(&canonical) = ALLOWLISTED_SHORTCUT_PROGRAMS.iter().find(|&&item| item == base) {
        return Ok(canonical.to_owned());
    }
    Err("disallowed_shortcut_program")
}

/// Sanitiza argumentos e diretório de trabalho opcionais de atalhos `Program` bloqueando travessia e operadores de shell.
///
/// # Parâmetros
/// - `args`: argumento único opcional de caminho/projeto para editores/explorador (entrada).
/// - `cwd`: pasta de trabalho opcional para o processo filho direto (entrada).
///
/// # Retorno
/// Tupla `(args_limpo, cwd_limpo)` ou erro `"unsafe_shortcut_params"`.
pub fn validate_safe_shortcut_args_and_cwd(
    args: &str,
    cwd: &str,
) -> Result<(String, String), &'static str> {
    let clean_field = |raw: &str| -> Result<String, &'static str> {
        let t = raw.trim();
        if t.len() > 260
            || t.starts_with(r"\\")
            || t.starts_with("//")
            || t.contains("..")
            || t.chars().any(|c| {
                c.is_control()
                    || matches!(
                        c,
                        ';' | '&' | '|' | '$' | '`' | '"' | '\'' | '<' | '>' | '{' | '}' | '?' | '*'
                    )
            })
        {
            return Err("unsafe_shortcut_params");
        }
        Ok(t.to_owned())
    };
    Ok((clean_field(args)?, clean_field(cwd)?))
}

/// Analisa expressão de macro fechada (`Ctrl+Shift+P`, `Win+Ctrl+Left`, `Alt+Tab`, `F5`) para tokens normalizados.
///
/// # Parâmetros
/// - `raw_macro`: combinação separada por `+` (entrada).
///
/// # Retorno
/// Lista ordenada de tokens em maiúsculas (`["CTRL", "SHIFT", "P"]`) ou `"invalid_macro_sequence"`.
pub fn parse_safe_macro_keys(raw_macro: &str) -> Result<Vec<String>, &'static str> {
    let trimmed = raw_macro.trim();
    if trimmed.is_empty() || trimmed.len() > 48 {
        return Err("invalid_macro_sequence");
    }
    let mut out = Vec::new();
    // Converte e valida cada parte do atalho contra teclas/modificadores seguros conhecidos.
    for part in trimmed.split('+').map(str::trim).filter(|p| !p.is_empty()) {
        if out.len() >= 4 {
            return Err("invalid_macro_sequence");
        }
        let up = part.to_ascii_uppercase();
        let norm = match up.as_str() {
            "CTRL" | "CONTROL" => "CTRL",
            "ALT" => "ALT",
            "SHIFT" => "SHIFT",
            "WIN" | "META" | "SUPER" => "WIN",
            "LEFT" | "RIGHT" | "UP" | "DOWN" | "TAB" | "ESC" | "ESCAPE" | "SPACE" | "ENTER"
            | "BACKSPACE" | "DELETE" | "HOME" | "END" | "PAGEUP" | "PAGEDOWN" => match up.as_str()
            {
                "ESCAPE" => "ESC",
                other => other,
            },
            "F1" | "F2" | "F3" | "F4" | "F5" | "F6" | "F7" | "F8" | "F9" | "F10" | "F11"
            | "F12" => up.as_str(),
            other if other.len() == 1 && other.chars().all(|c| c.is_ascii_alphanumeric()) => other,
            _ => return Err("invalid_macro_sequence"),
        };
        if !out.iter().any(|existing: &String| existing == norm) {
            out.push(norm.to_owned());
        }
    }
    if out.is_empty() {
        return Err("invalid_macro_sequence");
    }
    Ok(out)
}

/// Faz o parsing puro e determinístico de letras sincronizadas LRC (`[mm:ss.xx] Verso`) limitando o tamanho.
///
/// # Parâmetros
/// - `raw_lrc`: texto bruto no formato LRC recebido do LRCLIB (entrada).
/// - `max_lines`: número máximo de versos retornados (entrada).
///
/// # Retorno
/// Lista ordenada cronologicamente de `GadgetsLyricLineV1` sem conteúdo vazio ou tags inválidas.
pub fn parse_lrc_lyrics(raw_lrc: &str, max_lines: usize) -> Vec<GadgetsLyricLineV1> {
    let mut parsed: Vec<(u32, String)> = Vec::new();
    let cap = max_lines.max(1);
    // Percorre linha por linha extraindo timestamps LRC válidos e ignorando metadados ([ar:], [ti:], ...).
    for raw_line in raw_lrc.lines() {
        let mut rest = raw_line.trim();
        if rest.is_empty() {
            continue;
        }
        let mut stamps_ms: Vec<u32> = Vec::new();
        while rest.starts_with('[') {
            let Some(close_idx) = rest.find(']') else {
                break;
            };
            let tag = &rest[1..close_idx];
            rest = rest[close_idx + 1..].trim_start();
            if let Some((min_str, sec_str)) = tag.split_once(':') {
                if let (Ok(mins), Some(sec_ms)) = (
                    min_str.trim().parse::<u32>(),
                    parse_lrc_seconds_millis(sec_str.trim()),
                ) {
                    if mins <= 120 {
                        stamps_ms.push(mins.saturating_mul(60_000).saturating_add(sec_ms));
                    }
                }
            }
        }
        if stamps_ms.is_empty() {
            continue;
        }
        let clean = sanitize_plain_text(rest, 96);
        let text = if clean.is_empty() {
            "♪".to_owned()
        } else {
            clean
        };
        for ts in stamps_ms {
            parsed.push((ts, text.clone()));
            if parsed.len() >= cap.saturating_mul(2) {
                break;
            }
        }
        if parsed.len() >= cap.saturating_mul(2) {
            break;
        }
    }
    parsed.sort_by_key(|(ts, _)| *ts);
    parsed
        .into_iter()
        .take(cap)
        .map(|(ts, text)| GadgetsLyricLineV1 {
            time_ms: Some(ts),
            text,
        })
        .collect()
}

/// Analisa fração `"SS.xx"` / `"SS"` do carimbo LRC em milissegundos inteiros (`0..=59_999`).
fn parse_lrc_seconds_millis(sec_str: &str) -> Option<u32> {
    if sec_str.is_empty() {
        return None;
    }
    let (whole_s, frac_s) = match sec_str.split_once('.').or_else(|| sec_str.split_once(':')) {
        Some((w, f)) => (w, Some(f)),
        None => (sec_str, None),
    };
    let secs: u32 = whole_s.parse().ok()?;
    if secs >= 60 {
        return None;
    }
    let millis = match frac_s {
        None => 0,
        Some(f) if f.is_empty() => 0,
        Some(f) => {
            let digits: String = f.chars().take(3).collect();
            if !digits.chars().all(|c| c.is_ascii_digit()) {
                return None;
            }
            let val: u32 = digits.parse().ok()?;
            match digits.len() {
                1 => val * 100,
                2 => val * 10,
                _ => val,
            }
        }
    };
    Some(secs.saturating_mul(1_000).saturating_add(millis))
}

/// Indica se algum cartão de letras salvo autoriza a busca no LRCLIB.
///
/// Olha as páginas do celular, as da placa e as camadas do Smart Stack.
///
/// # Parâmetros
/// - `config`: configuração salva do Painel (entrada).
#[must_use]
pub fn lyrics_lookup_enabled(config: &GadgetsPersistedConfigV1) -> bool {
    card_option_enabled(config, &["lyrics"], "lookup")
}

/// Indica se algum cartão da Steam salvo permite abrir jogos.
#[must_use]
pub fn steam_launch_enabled(config: &GadgetsPersistedConfigV1) -> bool {
    card_option_enabled(config, &["steam-playing", "steam-library"], "allowLaunch")
}

/// Procura uma opção ligada nos cartões salvos e nas camadas do Smart Stack.
///
/// # Parâmetros
/// - `config`: configuração salva do Painel (entrada).
/// - `types`: tipos de cartão que têm a opção (entrada).
/// - `key`: chave da opção liga/desliga (entrada).
fn card_option_enabled(config: &GadgetsPersistedConfigV1, types: &[&str], key: &str) -> bool {
    let phone = config.pages.iter().flat_map(|page| page.widgets.iter().chain(&page.board_widgets));
    let board = config.board_pages.iter().flat_map(|page| &page.board_widgets);
    let wanted = format!("\"{key}\":\"true\"");
    phone.chain(board).any(|w| {
        if types.contains(&w.widget_type.as_str()) {
            return w.options.get(key).is_some_and(|v| v == "true");
        }
        // As opções da camada são gravadas em JSON, sempre com valores de texto.
        w.widget_type == "stack"
            && types.iter().any(|kind| {
                w.options.get(&format!("layer-{kind}")).is_some_and(|raw| {
                    raw.split_whitespace().collect::<String>().contains(&wanted)
                }) && w.options.get("widgets").is_some_and(|raw| raw.contains(&format!("\"{kind}\"")))
            })
    })
}

/// Encontra a sessão do mixer que pertence a um player, para baixar somente o volume dele.
///
/// # Parâmetros
/// - `source_id`: ID do player na lista de mídia (`spotify`, `edge`, `chrome_2`, entrada).
/// - `sessions`: aplicativos com som no mixer (entrada).
///
/// # Retorno
/// Chave da sessão, ou `None` quando não há correspondência segura.
#[must_use]
pub fn media_audio_session_key(source_id: &str, sessions: &[GadgetsAudioSessionV1]) -> Option<String> {
    let plain = |text: &str| text.chars().filter(|ch| ch.is_alphanumeric()).collect::<String>().to_lowercase();
    let wanted = plain(source_id.trim_end_matches(|ch: char| ch.is_ascii_digit()));
    if wanted.len() < 3 {
        return None;
    }
    let wanted = if wanted == "edge" { "msedge".to_owned() } else { wanted };
    // Navegadores exigem o nome exato: `msedgewebview2` é usado por outros aplicativos.
    let exact = matches!(wanted.as_str(), "msedge" | "chrome" | "brave" | "firefox" | "opera" | "tokibi");
    sessions
        .iter()
        .find(|s| {
            let name = plain(&s.app_name);
            if exact { name == wanted } else { name.contains(&wanted) }
        })
        .map(|s| s.session_key.clone())
}

/// Sanitiza letra simples sem carimbos de tempo para exibição no widget `lyrics`.
///
/// # Parâmetros
/// - `raw_plain`: texto bruto com quebras de linha (entrada).
/// - `max_lines`: limite máximo de versos preservados (entrada).
///
/// # Retorno
/// Lista limitada de `GadgetsLyricLineV1` com `time_ms = None`.
pub fn sanitize_plain_lyrics(raw_plain: &str, max_lines: usize) -> Vec<GadgetsLyricLineV1> {
    let mut out = Vec::new();
    let cap = max_lines.max(1);
    // Limpa cada verso não vazio preservando ordem original até o teto configurado.
    for line in raw_plain.lines() {
        let clean = sanitize_plain_text(line, 96);
        if clean.is_empty() {
            continue;
        }
        out.push(GadgetsLyricLineV1 {
            time_ms: None,
            text: clean,
        });
        if out.len() >= cap {
            break;
        }
    }
    out
}

/// Valida serial ADB (USB ou `host:porta`) impedindo injeção de flags (`-`) ou metacaracteres.
///
/// # Parâmetros
/// - `raw`: serial selecionado (`""` usa primeiro/todos autorizados, entrada).
///
/// # Retorno
/// Serial ASCII seguro ou `"invalid_adb_serial"`.
pub fn sanitize_adb_serial(raw: &str) -> Result<String, &'static str> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok(String::new());
    }
    if trimmed.len() > 64
        || trimmed.starts_with('-')
        || !trimmed
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | ':' | '_' | '-'))
    {
        return Err("invalid_adb_serial");
    }
    Ok(trimmed.to_owned())
}

/// Valida nome curto de porta serial COM no Windows (`"COM1"`..`"COM255"`, ou `""` para automático).
///
/// # Parâmetros
/// - `raw`: porta informada pelo usuário ou Registry (`""` = autodetectar, entrada).
///
/// # Retorno
/// Nome normalizado em maiúsculas (`"COM4"`) ou `"invalid_serial_port"`.
pub fn sanitize_serial_port_name(raw: &str) -> Result<String, &'static str> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok(String::new());
    }
    let clean = trimmed
        .strip_prefix(r"\\.\")
        .or_else(|| trimmed.strip_prefix(r"\\?\"))
        .unwrap_or(trimmed);
    if clean.len() < 4 || clean.len() > 6 || !clean[..3].eq_ignore_ascii_case("COM") {
        return Err("invalid_serial_port");
    }
    let num: u16 = clean[3..].parse().map_err(|_| "invalid_serial_port")?;
    if num == 0 || num > 255 {
        return Err("invalid_serial_port");
    }
    Ok(format!("COM{num}"))
}

/// Normaliza baud rate do `ESP32-S3` para a lista fechada de velocidades suportadas pelo driver USB-UART.
pub fn sanitize_esp32_baud_rate(raw: u32) -> u32 {
    match raw {
        115_200 | 460_800 | 921_600 | 1_500_000 | 2_000_000 => raw,
        _ => 921_600,
    }
}

/// Normaliza todas as preferências das bridges físicas (`ADB` + `Serial / Wi-Fi RGB565`) rejeitando entradas inseguras.
///
/// # Parâmetros
/// - `raw`: configuração recebida da UI, JSON ou disco local (entrada).
///
/// # Retorno
/// `GadgetsConnectionConfigV1` higienizada ou código de erro estável na primeira violação encontrada.
pub fn sanitize_gadgets_connection_config(
    raw: &GadgetsConnectionConfigV1,
) -> Result<GadgetsConnectionConfigV1, &'static str> {
    let adb_path = sanitize_adb_executable_path(&raw.adb_path)?;
    let selected_adb_serial = sanitize_adb_serial(&raw.selected_adb_serial)?;
    let adb_reverse_port = if raw.adb_reverse_port == 0 {
        0
    } else if raw.adb_reverse_port < 1024 {
        return Err("invalid_adb_reverse_port");
    } else {
        raw.adb_reverse_port
    };
    let esp32_transport = match raw.esp32_transport.trim() {
        "serial" | "wifi" | "auto" => raw.esp32_transport.trim().to_owned(),
        _ => "auto".to_owned(),
    };
    let esp32_serial_port = sanitize_serial_port_name(&raw.esp32_serial_port)?;
    let esp32_baud_rate = sanitize_esp32_baud_rate(raw.esp32_baud_rate);
    let esp32_wifi_host = sanitize_ping_host(&raw.esp32_wifi_host)?;
    let esp32_wifi_port = if raw.esp32_wifi_port < 1024 {
        8_765
    } else {
        raw.esp32_wifi_port
    };
    let esp32_frame_format = if raw.esp32_frame_format.trim().eq_ignore_ascii_case("state_json") {
        "state_json".to_owned()
    } else {
        "rgb565_full".to_owned()
    };

    Ok(GadgetsConnectionConfigV1 {
        adb_path,
        selected_adb_serial,
        adb_reverse_port,
        adb_auto_open_url: raw.adb_auto_open_url,
        esp32_transport,
        esp32_serial_port,
        esp32_baud_rate,
        esp32_wifi_host,
        esp32_wifi_port,
        esp32_frame_format,
    })
}

/// Normaliza as preferências de Clima & Modelo Open-Meteo dentro de limites geográficos e enumerações válidas.
///
/// # Parâmetros
/// - `raw`: preferência vinda da UI ou do arquivo persistido (entrada).
///
/// # Retorno
/// `GadgetsWeatherConfigV1` sanitizado com modo `"auto"`/`"manual"`, coordenadas finitas e modelo fechado.
pub fn sanitize_gadgets_weather_config(raw: &GadgetsWeatherConfigV1) -> GadgetsWeatherConfigV1 {
    let mode = if raw.mode.trim().eq_ignore_ascii_case("manual") {
        "manual".to_owned()
    } else {
        "auto".to_owned()
    };
    let city_clean = sanitize_plain_text(&raw.city, 64);
    let city = if city_clean.is_empty() {
        "São Paulo".to_owned()
    } else {
        city_clean
    };
    let region = sanitize_plain_text(&raw.region, 48);
    let country_code = sanitize_plain_text(&raw.country_code, 8).to_uppercase();
    let (latitude, longitude) = validate_coordinates(raw.latitude, raw.longitude).unwrap_or((-23.547, -46.636));
    let temperature_unit = temperature_unit_to_str(parse_temperature_unit(&raw.temperature_unit)).to_owned();
    let forecast_model = forecast_model_to_str(parse_forecast_model(&raw.forecast_model)).to_owned();
    GadgetsWeatherConfigV1 {
        mode,
        city,
        region,
        country_code,
        latitude,
        longitude,
        temperature_unit,
        forecast_model,
    }
}

/// Normaliza as preferências de provedores de IA, GitHub e modo de exibição percentual dos anéis.
///
/// # Parâmetros
/// - `raw`: preferência de monitoramento recebida da UI, JSON ou disco local (entrada).
///
/// # Retorno
/// `GadgetsAiConfigV1` restrito aos modos `"remaining"` ou `"used"`.
pub fn sanitize_gadgets_ai_config(raw: &GadgetsAiConfigV1) -> GadgetsAiConfigV1 {
    let quota_display = if raw.quota_display.trim().eq_ignore_ascii_case("used") {
        "used".to_owned()
    } else {
        "remaining".to_owned()
    };
    GadgetsAiConfigV1 {
        claude_enabled: raw.claude_enabled,
        codex_enabled: raw.codex_enabled,
        chatgpt_enabled: raw.chatgpt_enabled,
        antigravity_enabled: raw.antigravity_enabled,
        github_enabled: raw.github_enabled,
        quota_display,
    }
}

/// Confere se `haystack` corresponde a qualquer termo separado por `|` na expressão de filtro da regra.
fn matches_pipe_filter(haystack: &str, filter_expr: &str) -> bool {
    let clean_hay = haystack.to_ascii_lowercase();
    filter_expr
        .split('|')
        .map(|part| part.trim().to_ascii_lowercase())
        .filter(|part| !part.is_empty())
        .any(|needle| clean_hay.contains(&needle))
}

/// Calcula o ciclo animado do Companion `1:1` (Opção C) sem gerar alertas falsos em repouso.
///
/// # Parâmetros
/// - `sync`: preferências de reação e personagem configuradas em `Geral` (entrada).
/// - `active_page_id`: página atual focalizada nos dispositivos ou prévia (entrada).
/// - `night_enabled`: indica se o modo noturno automático está habilitado (entrada).
/// - `music_playing`: `true` quando há sessão musical em reprodução no Tokibi (entrada).
/// - `dev_waiting_agents`: quantidade de agentes de IA aguardando resposta confirmada no `DevPanel` (entrada).
/// - `active_rule_ids`: regras disparadas nesta avaliação (entrada).
/// - `rules_paused`: indica se automações estão pausadas globalmente por `1h` (entrada).
/// - `burst_active`: `true` durante janela curta após toque direto no Companion (entrada).
///
/// # Retorno
/// Par `(anim, etiqueta_pt_br)` consumido pela UI para animar a sprite sheet `96×96` correta.
#[allow(clippy::too_many_arguments)]
pub fn resolve_live_companion_state(
    sync: &GadgetsCompanionSyncConfigV1,
    active_page_id: &str,
    night_enabled: bool,
    music_playing: bool,
    dev_waiting_agents: u32,
    active_rule_ids: &[String],
    rules_paused: bool,
    burst_active: bool,
) -> (GadgetsLiveCompanionAnimV1, &'static str) {
    if burst_active {
        return (GadgetsLiveCompanionAnimV1::Cast, "Magia ao toque!");
    }
    if sync.react_music && music_playing {
        return (GadgetsLiveCompanionAnimV1::Dancing, "Dançando ♪");
    }
    if sync.react_focus && active_page_id == "focus" {
        return (GadgetsLiveCompanionAnimV1::Focus, "Em foco");
    }
    if night_enabled && active_page_id == "nightstand" {
        return (GadgetsLiveCompanionAnimV1::Sleeping, "Descanso");
    }
    let waiting_alert = sync.react_ai
        && !rules_paused
        && (dev_waiting_agents > 0
            || active_page_id == "agents"
            || active_rule_ids.iter().any(|rid| rid != "r1"));
    if waiting_alert {
        return (GadgetsLiveCompanionAnimV1::Warning, "IA aguardando");
    }
    (GadgetsLiveCompanionAnimV1::Idle, "Pronto")
}

/// Anexa uma nova amostra numérica ao histórico rolante respeitando teto máximo de pontos.
///
/// # Parâmetros
/// - `history`: vetor mutável acumulado de amostras em ordem cronológica (entrada/saída).
/// - `sample`: valor mais recente coletado (entrada).
/// - `max_len`: tamanho máximo preservado (entrada; normalmente `GADGETS_TELEMETRY_HISTORY_LEN`).
pub fn push_telemetry_history<T>(history: &mut Vec<T>, sample: T, max_len: usize) {
    let cap = max_len.max(1).min(GADGETS_TELEMETRY_HISTORY_LEN);
    history.push(sample);
    if history.len() > cap {
        let excess = history.len() - cap;
        history.drain(0..excess);
    }
}

/// Converte texto `"HH:MM"` em minutos desde meia-noite (`0..1440`), rejeitando formatos inválidos.
fn parse_hhmm_minutes(raw: &str) -> Option<u16> {
    let trimmed = raw.trim();
    let (h_str, m_str) = trimmed.split_once(':')?;
    let h: u16 = h_str.parse().ok()?;
    let m: u16 = m_str.parse().ok()?;
    if h >= 24 || m >= 60 {
        return None;
    }
    Some(h * 60 + m)
}

/// Verifica se o horário civil `now_hhmm` pertence à janela `"HH:MM-HH:MM"`, suportando virada noturna.
///
/// # Parâmetros
/// - `range_expr`: expressão configurada como `"09:00-18:00"` ou `"22:00-07:00"` (entrada).
/// - `now_hhmm`: hora civil atual `"HH:MM"` (entrada).
///
/// # Retorno
/// `true` quando a janela é vazia/inválida (sem restrição) ou quando `now_hhmm` está dentro do intervalo.
pub fn is_within_hhmm_range(range_expr: &str, now_hhmm: &str, allow_empty: bool) -> bool {
    let trimmed = range_expr.trim();
    if trimmed.is_empty() {
        return allow_empty;
    }
    let Some((start_raw, end_raw)) = trimmed.split_once('-') else {
        return allow_empty;
    };
    let (Some(start), Some(end), Some(now)) = (
        parse_hhmm_minutes(start_raw),
        parse_hhmm_minutes(end_raw),
        parse_hhmm_minutes(now_hhmm),
    ) else {
        return allow_empty;
    };
    if start <= end {
        now >= start && now <= end
    } else {
        now >= start || now <= end
    }
}

/// Avalia se uma regra individual está ativa diante dos sinais atuais locais (`Onda 1`, Windows e webhooks).
///
/// # Parâmetros
/// - `rule`: regra `Quando → Então` configurada pelo usuário (entrada).
/// - `signals`: telemetria atual dos módulos ativos do Tokibi (entrada).
/// - `system`: telemetria local da estação Windows coletada pelo adaptador nativo (entrada).
/// - `webhooks`: últimos valores de push locais armazenados em memória (entrada).
/// - `now_epoch`: instante UNIX atual em segundos para regras `stale` baseadas em idade do push (entrada).
/// - `now_hhmm`: hora local corrente `"HH:MM"` para filtros horários (entrada).
/// - `now_day_code`: dia abreviado da semana (`"mon"`, `"tue"`, ...) para filtro semanal (entrada).
///
/// # Retorno
/// `true` se a regra está habilitada, dentro de sua agenda semanal/horária e satisfeita pelos sinais correntes.
#[allow(clippy::too_many_arguments)]
pub fn evaluate_rule_matches(
    rule: &GadgetsRuleV1,
    signals: &GadgetsLiveSignalsV1,
    system: &GadgetsSystemTelemetryV1,
    webhooks: &[GadgetsWebhookValueV1],
    now_epoch: i64,
    now_hhmm: &str,
    now_day_code: &str,
) -> bool {
    if !rule.enabled {
        return false;
    }
    if !rule.days.trim().is_empty() && !now_day_code.is_empty() {
        let day_match = rule
            .days
            .split(',')
            .map(str::trim)
            .any(|d| d.eq_ignore_ascii_case(now_day_code));
        if !day_match {
            return false;
        }
    }
    if !is_within_hhmm_range(&rule.during, now_hhmm, true) {
        return false;
    }

    match rule.when.as_str() {
        "session-waiting" => {
            let filter = rule.match_expr.trim();
            if filter.is_empty() || signals.ai_sessions.is_empty() {
                return signals.dev_waiting_agents > 0;
            }
            signals
                .ai_sessions
                .iter()
                .filter(|s| s.state == "waiting")
                .any(|s| {
                    matches_pipe_filter(&s.provider, filter)
                        || matches_pipe_filter(&s.project_label, filter)
                        || matches_pipe_filter(&s.client_label, filter)
                })
        }
        "session-busy" => {
            let filter = rule.match_expr.trim();
            if filter.is_empty() || signals.ai_sessions.is_empty() {
                return signals.dev_working_agents > 0;
            }
            signals
                .ai_sessions
                .iter()
                .filter(|s| s.state == "working")
                .any(|s| {
                    matches_pipe_filter(&s.provider, filter)
                        || matches_pipe_filter(&s.project_label, filter)
                        || matches_pipe_filter(&s.client_label, filter)
                })
        }
        "quota-above" => {
            let threshold = rule.arg.trim().parse::<u8>().unwrap_or(80).min(100);
            let filter = rule.match_expr.trim();
            signals
                .ai_quotas
                .iter()
                .filter(|q| q.status == "ready" || q.status == "stale")
                .filter(|q| {
                    filter.is_empty()
                        || matches_pipe_filter(&q.provider, filter)
                        || matches_pipe_filter(&q.title, filter)
                })
                .any(|q| q.windows.iter().any(|w| w.used_percent >= threshold))
        }
        "review-requested" => {
            if signals.github_summary.status != "ready" {
                return false;
            }
            let filter = rule.match_expr.trim();
            if filter.is_empty() {
                return signals.github_summary.review_requested_count > 0;
            }
            signals
                .github_summary
                .review_requests
                .iter()
                .any(|pr| matches_pipe_filter(&pr.repo, filter))
        }
        "ci-failed" => {
            if signals.github_summary.status != "ready" {
                return false;
            }
            let filter = rule.match_expr.trim();
            signals
                .github_summary
                .my_prs
                .iter()
                .filter(|pr| pr.ci_state == "failing")
                .any(|pr| filter.is_empty() || matches_pipe_filter(&pr.repo, filter))
        }
        "media-playing" => signals.music_playing,
        "focus-active" => signals.focus_phase == "focusing",
        "cpu-above" => {
            let threshold = rule.arg.trim().parse::<u8>().unwrap_or(85).min(100);
            system.collector_backend != "initializing" && system.cpu_percent >= threshold
        }
        "mic-in-use" => {
            if !system.audio.mic_in_use {
                return false;
            }
            let filter = rule.match_expr.trim();
            if filter.is_empty() {
                return true;
            }
            let hay = system.audio.default_input_name.to_ascii_lowercase();
            filter
                .split('|')
                .map(|p| p.trim().to_ascii_lowercase())
                .filter(|p| !p.is_empty())
                .any(|needle| hay.contains(&needle))
        }
        "idle" => {
            let threshold_min = rule.arg.trim().parse::<u32>().unwrap_or(5).max(1);
            system.idle_seconds >= threshold_min.saturating_mul(60)
        }
        "battery-low" => {
            let threshold = rule.arg.trim().parse::<u8>().unwrap_or(20).min(100);
            system.battery_present
                && !system.battery_charging
                && system.battery_percent.is_some_and(|pct| pct <= threshold)
        }
        "process-running" => {
            let filter = rule.match_expr.trim();
            if filter.is_empty() {
                return false;
            }
            let needles: Vec<String> = filter
                .split('|')
                .map(|s| s.trim().to_ascii_lowercase())
                .filter(|s| !s.is_empty())
                .collect();
            system.top_processes.iter().any(|proc_item| {
                let pname = proc_item.name.to_ascii_lowercase();
                needles.iter().any(|needle| pname.contains(needle))
            })
        }
        "time" => is_within_hhmm_range(&rule.match_expr, now_hhmm, false),
        "always" => true,
        "push" => {
            let key_filter = rule.match_expr.trim();
            let Some(item) = webhooks.iter().find(|w| w.key == key_filter) else {
                return false;
            };
            match rule.op.trim() {
                "contains" => item.value_display.contains(rule.arg.trim()),
                "eq" | "=" => item.value_display == rule.arg.trim(),
                "neq" | "!=" => item.value_display != rule.arg.trim(),
                "gt" | ">" => parse_webhook_numeric_value(&item.value_display)
                    .zip(parse_webhook_numeric_value(&rule.arg))
                    .is_some_and(|(a, b)| a > b),
                "gte" | ">=" => parse_webhook_numeric_value(&item.value_display)
                    .zip(parse_webhook_numeric_value(&rule.arg))
                    .is_some_and(|(a, b)| a >= b),
                "lt" | "<" => parse_webhook_numeric_value(&item.value_display)
                    .zip(parse_webhook_numeric_value(&rule.arg))
                    .is_some_and(|(a, b)| a < b),
                "lte" | "<=" => parse_webhook_numeric_value(&item.value_display)
                    .zip(parse_webhook_numeric_value(&rule.arg))
                    .is_some_and(|(a, b)| a <= b),
                "stale" => {
                    let stale_sec = rule.arg.trim().parse::<i64>().unwrap_or(60).max(1);
                    item.updated_at_epoch > 0
                        && now_epoch.saturating_sub(item.updated_at_epoch) >= stale_sec
                }
                _ => is_webhook_truthy(&item.value_display),
            }
        }
        "ping-high" => {
            if system.collector_backend == "initializing" || system.ping_host.trim().is_empty() {
                return false;
            }
            let threshold_ms = rule.arg.trim().parse::<u32>().unwrap_or(150).clamp(1, 10_000);
            !system.ping_ok || system.ping_ms.is_some_and(|ms| ms >= threshold_ms)
        }
        _ => false,
    }
}

/// Constrói a configuração inicial canônica (`9` páginas, `12` atalhos, `6` regras) alinhada ao preview aprovado.
pub fn default_gadgets_config() -> GadgetsPersistedConfigV1 {
    let w = |id: &str, t: &str, title: &str, sub: &str, col: u8, row: u8, w: u8, h: u8| {
        GadgetsWidgetPlacementV1 {
            id: id.to_owned(),
            widget_type: t.to_owned(),
            title: title.to_owned(),
            sub: sub.to_owned(),
            col,
            row,
            w,
            h,
            options: Default::default(),
        }
    };
    let pages = vec![
        GadgetsPageV1 {
            id: "home".to_owned(),
            name: "Home".to_owned(),
            icon: "🏠".to_owned(),
            shown: true,
            idle_return: "default".to_owned(),
            companion_mode: GadgetsCompanionModeV1::Anchored,
            board_widgets: Vec::new(),
            widgets: vec![
                w("w1", "clock", "Relógio", "Tokibi PC · São Paulo", 0, 0, 6, 4),
                w("w2", "media", "Tocando agora", "Sessão Mídia / WebView2", 6, 0, 6, 4),
                w("w3", "stat", "Bloco de métrica", "Carga CPU", 0, 4, 3, 2),
                w("w4", "stat", "Bloco de métrica", "Carga GPU", 3, 4, 3, 2),
                w("w5", "stat", "Bloco de métrica", "RAM usada", 6, 4, 3, 2),
                w("w6", "stat", "Bloco de métrica", "Rede", 9, 4, 3, 2),
            ],
        },
        GadgetsPageV1 {
            id: "quotas".to_owned(),
            name: "Cotas IA".to_owned(),
            icon: "✳️".to_owned(),
            shown: true,
            idle_return: "default".to_owned(),
            companion_mode: GadgetsCompanionModeV1::Hidden,
            board_widgets: Vec::new(),
            widgets: vec![w("q1", "quotas", "Cotas de IA", "Codex + Antigravity", 0, 0, 12, 6)],
        },
        GadgetsPageV1 {
            id: "agents".to_owned(),
            name: "Sessões".to_owned(),
            icon: "🤖".to_owned(),
            shown: true,
            idle_return: "default".to_owned(),
            companion_mode: GadgetsCompanionModeV1::Hidden,
            board_widgets: Vec::new(),
            widgets: vec![
                w("a1", "sessions", "Sessões de IA", "Antigravity · Codex", 0, 0, 7, 6),
                w("a2", "github", "GitHub", "Revisões & PRs", 7, 0, 5, 6),
            ],
        },
        GadgetsPageV1 {
            id: "system".to_owned(),
            name: "Sistema".to_owned(),
            icon: "📊".to_owned(),
            shown: true,
            idle_return: "default".to_owned(),
            companion_mode: GadgetsCompanionModeV1::Hidden,
            board_widgets: Vec::new(),
            widgets: vec![
                w("s1", "chart", "Processador", "Telemetria CPU (Onda 2)", 0, 0, 6, 3),
                w("s2", "chart", "Placa de vídeo", "Telemetria GPU (Onda 2)", 6, 0, 6, 3),
                w("s3", "meters", "Memória & discos", "RAM + VRAM + Volumes", 0, 3, 6, 3),
                w("s4", "chart", "Rede", "Down / Up (Onda 2)", 6, 3, 6, 3),
            ],
        },
        GadgetsPageV1 {
            id: "processes".to_owned(),
            name: "Processos".to_owned(),
            icon: "⚙️".to_owned(),
            shown: true,
            idle_return: "default".to_owned(),
            companion_mode: GadgetsCompanionModeV1::Hidden,
            board_widgets: Vec::new(),
            widgets: vec![w("p1", "processes", "Processos", "Monitor local (Opt-in)", 0, 0, 12, 6)],
        },
        GadgetsPageV1 {
            id: "deck".to_owned(),
            name: "Atalhos".to_owned(),
            icon: "🎛️".to_owned(),
            shown: true,
            idle_return: "default".to_owned(),
            companion_mode: GadgetsCompanionModeV1::Hidden,
            board_widgets: Vec::new(),
            widgets: vec![w("k1", "shortcuts", "Grade de atalhos", "4×3 teclas glass", 0, 0, 12, 6)],
        },
        GadgetsPageV1 {
            id: "music".to_owned(),
            name: "Música".to_owned(),
            icon: "🎵".to_owned(),
            shown: true,
            idle_return: "default".to_owned(),
            companion_mode: GadgetsCompanionModeV1::Hidden,
            board_widgets: Vec::new(),
            widgets: vec![
                w("m1", "media", "Tocando agora", "Mídia PC", 0, 0, 8, 6),
                w("m2", "clock", "Relógio", "Compacto 4×2", 8, 0, 4, 2),
                w("m3", "forecast", "Previsão", "Previsão local", 8, 2, 4, 4),
            ],
        },
        GadgetsPageV1 {
            id: "calendar".to_owned(),
            name: "Calendário".to_owned(),
            icon: "📅".to_owned(),
            shown: true,
            idle_return: "default".to_owned(),
            companion_mode: GadgetsCompanionModeV1::Hidden,
            board_widgets: Vec::new(),
            widgets: vec![
                w("c1", "calendar", "Este mês", "Calendário mensal", 0, 0, 5, 4),
                w("c2", "agenda", "Agenda", "Calendários locais", 0, 4, 5, 2),
                w("c3", "forecast", "Previsão", "5 dias + horas", 5, 0, 7, 6),
            ],
        },
        GadgetsPageV1 {
            id: "focus".to_owned(),
            name: "Foco & Ritual".to_owned(),
            icon: "🍅".to_owned(),
            shown: false,
            idle_return: "default".to_owned(),
            companion_mode: GadgetsCompanionModeV1::Corner,
            board_widgets: Vec::new(),
            widgets: vec![
                w("f1", "pomodoro", "Pomodoro", "Motor Real Foco", 0, 0, 5, 6),
                w("f2", "checklist", "Lista de tarefas", "Ritual Diário Real", 5, 0, 7, 4),
                w("f3", "quote", "Frase", "Companion Tokibi", 5, 4, 7, 2),
            ],
        },
        GadgetsPageV1 {
            id: "esp32".to_owned(),
            name: "ESP32-S3".to_owned(),
            icon: "🖥️".to_owned(),
            shown: true,
            idle_return: "default".to_owned(),
            companion_mode: GadgetsCompanionModeV1::Anchored,
            board_widgets: Vec::new(),
            widgets: vec![
                w("e1", "clock", "Relógio", "Compacto 480×320", 0, 0, 6, 3),
                w("e2", "pomodoro", "Pomodoro", "Foco ativo", 6, 0, 6, 3),
                w("e3", "sessions", "Sessões de IA", "Waiting Alert + Tokibi", 0, 3, 12, 3),
            ],
        },
    ];

    let sc = |id: &str, label: &str, icon: &str, color: &str, action: GadgetsShortcutActionV1, target: &str, toggle: bool| {
        GadgetsShortcutV1 {
            id: id.to_owned(),
            label: label.to_owned(),
            icon: icon.to_owned(),
            color: color.to_owned(),
            action,
            target: target.to_owned(),
            args: String::new(),
            cwd: String::new(),
            toggle,
            active: false,
            long_press_id: String::new(),
        }
    };
    let shortcuts = vec![
        sc("terminal", "Terminal", "terminal", "#2ee0b6", GadgetsShortcutActionV1::Program, "wt.exe", false),
        sc("files", "Files", "folder", "#e5b84b", GadgetsShortcutActionV1::Program, "explorer.exe", false),
        sc("vscode", "VS Code", "note", "#58a6ff", GadgetsShortcutActionV1::Program, "code", false),
        sc("browser", "Browser", "globe", "#0ea5e9", GadgetsShortcutActionV1::Url, "https://github.com", false),
        sc("spotify", "Spotify", "headphones", "#40d67e", GadgetsShortcutActionV1::Url, "tokibi://music/open", false),
        sc("calculator", "Calculator", "cube", "#64748b", GadgetsShortcutActionV1::Program, "calc.exe", false),
        sc("settings", "Settings", "settings", "#94a3b8", GadgetsShortcutActionV1::Url, "tokibi://module/gadgets", false),
        sc("snip", "Snip", "scissors", "#f472b6", GadgetsShortcutActionV1::Program, "snippingtool.exe", false),
        sc("taskmgr", "Task Manager", "chart", "#84cc16", GadgetsShortcutActionV1::Program, "taskmgr.exe", false),
        sc("mute", "Mute", "mute", "#f06c4e", GadgetsShortcutActionV1::Command, "tokibi:audio-mute", true),
        sc("screenoff", "Screen Off", "moon", "#6366f1", GadgetsShortcutActionV1::Command, "tokibi:screen-off", false),
        sc("lock", "Lock", "lock", "#e84a58", GadgetsShortcutActionV1::Command, "tokibi:lock-workstation", false),
    ];

    let rules = vec![
        GadgetsRuleV1 {
            id: "r1".to_owned(),
            name: "Claude needs me".to_owned(),
            enabled: true,
            when: "session-waiting".to_owned(),
            match_expr: String::new(),
            op: String::new(),
            arg: String::new(),
            for_sec: 0,
            then: GadgetsRuleActionKindV1::Goto,
            page_id: "agents".to_owned(),
            shortcut_id: String::new(),
            push_key: String::new(),
            push_value: String::new(),
            text: String::new(),
            level: "warn".to_owned(),
            while_active: true,
            days: String::new(),
            during: String::new(),
            cooldown_min: 0,
            priority: 5,
            countdown_sec: None,
        },
        GadgetsRuleV1 {
            id: "r2".to_owned(),
            name: "Foco ativo".to_owned(),
            enabled: true,
            when: "focus-active".to_owned(),
            match_expr: String::new(),
            op: String::new(),
            arg: String::new(),
            for_sec: 0,
            then: GadgetsRuleActionKindV1::Goto,
            page_id: "focus".to_owned(),
            shortcut_id: String::new(),
            push_key: String::new(),
            push_value: String::new(),
            text: String::new(),
            level: "info".to_owned(),
            while_active: true,
            days: String::new(),
            during: String::new(),
            cooldown_min: 0,
            priority: 4,
            countdown_sec: Some(3),
        },
        GadgetsRuleV1 {
            id: "r3".to_owned(),
            name: "Música tocando".to_owned(),
            enabled: false,
            when: "media-playing".to_owned(),
            match_expr: String::new(),
            op: String::new(),
            arg: String::new(),
            for_sec: 0,
            then: GadgetsRuleActionKindV1::Goto,
            page_id: "music".to_owned(),
            shortcut_id: String::new(),
            push_key: String::new(),
            push_value: String::new(),
            text: String::new(),
            level: "info".to_owned(),
            while_active: true,
            days: String::new(),
            during: String::new(),
            cooldown_min: 0,
            priority: 5,
            countdown_sec: None,
        },
    ];

    let mut general = GadgetsGeneralConfigV1::default();
    general.seeded_defaults_rev = 1;

    GadgetsPersistedConfigV1 {
        schema_version: GADGETS_HUB_SCHEMA_VERSION,
        pages,
        shortcuts,
        rules,
        general,
        board_pages: Vec::new(),
    }
}

/// Instante UNIX atual em segundos, usado para marcar toques e navegações manuais.
fn unix_now_seconds() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| i64::try_from(d.as_secs()).unwrap_or(i64::MAX))
}

/// Motor puro e determinístico do módulo `Tokibi Gadgets · Configurador do Hub`.
#[derive(Debug, Clone)]
pub struct GadgetsHubEngine {
    /// Configuração validada e persistida pelo backend Rust.
    config: GadgetsPersistedConfigV1,
    /// Página atualmente selecionada ou focalizada via `/api/goto/<id>`.
    active_page_id: String,
    /// Identificadores das regras satisfeitas na última avaliação.
    active_rule_ids: Vec<String>,
    /// Carimbo UNIX de expiração da pausa global de automações (`None` quando ativo).
    rules_paused_until_epoch: Option<i64>,
    /// Valores locais mais recentes para widgets `push` e testes de Webhook.
    webhooks: Vec<GadgetsWebhookValueV1>,
    /// Notificações recentes locais para o widget `inbox`.
    notifications: Vec<GadgetsNotificationItemV1>,
    /// Memória da troca automática de páginas e do bloqueio manual.
    paging: PagingState,
}

impl GadgetsHubEngine {
    /// Inicializa o motor validando os dados persistidos ou restaurando os padrões seguros de fábrica.
    ///
    /// # Parâmetros
    /// - `persisted`: configuração opcional carregada do disco em `AppLocalData` (entrada).
    ///
    /// # Retorno
    /// Instância pronta com `10` páginas, `12` atalhos e estado sanitizado.
    pub fn from_persisted(persisted: Option<GadgetsPersistedConfigV1>) -> Self {
        let config = persisted
            .and_then(|cfg| validate_and_normalize_config(cfg).ok())
            .unwrap_or_else(default_gadgets_config);
        let active_page_id = config.general.display.home_page.clone();
        Self {
            config,
            active_page_id,
            active_rule_ids: Vec::new(),
            rules_paused_until_epoch: None,
            webhooks: vec![
                GadgetsWebhookValueV1 {
                    key: "build".to_owned(),
                    value_display: "passed".to_owned(),
                    unit: String::new(),
                    sub: "tokibi · pronto".to_owned(),
                    level: "ok".to_owned(),
                    updated_at: "Inicialização local".to_owned(),
                    updated_at_epoch: 0,
                    expires_at_epoch: None,
                },
            ],
            notifications: Vec::new(),
            paging: PagingState::default(),
        }
    }

    /// Retorna referência somente leitura à configuração atualmente mantida pelo motor.
    pub fn config(&self) -> &GadgetsPersistedConfigV1 {
        &self.config
    }

    /// Retorna o ID da página atualmente ativa para exibição no Hub móvel e prévia.
    pub fn active_page_id(&self) -> &str {
        &self.active_page_id
    }

    /// Retorna os valores de webhook atualmente ativos em memória.
    pub fn webhooks(&self) -> &[GadgetsWebhookValueV1] {
        &self.webhooks
    }

    /// Retorna as notificações recentes armazenadas em memória.
    pub fn notifications(&self) -> &[GadgetsNotificationItemV1] {
        &self.notifications
    }

    /// Retorna instante UNIX opcional de expiração da pausa de regras (`None` quando ativas).
    pub fn rules_paused_until_epoch(&self) -> Option<i64> {
        self.rules_paused_until_epoch
    }

    /// Substitui a configuração após passar pela validação estrita de schema, bounds `12×6` e colisão.
    ///
    /// # Parâmetros
    /// - `next`: nova configuração completa enviada pela UI ou importador JSON (entrada).
    ///
    /// # Retorno
    /// `Ok(())` após aplicar com segurança, ou código de erro estável mantendo estado anterior intacto.
    pub fn apply_config(&mut self, next: GadgetsPersistedConfigV1) -> Result<(), &'static str> {
        let normalized = validate_and_normalize_config(next)?;
        self.config = normalized;
        if !self.config.pages.iter().any(|p| p.id == self.active_page_id) {
            self.active_page_id = self.config.general.display.home_page.clone();
        }
        Ok(())
    }

    /// Atualiza exclusivamente o bloco de preferências de Clima em `general.weather` normalizando bounds e enums.
    ///
    /// # Parâmetros
    /// - `next_weather`: novas preferências de cidade, coordenadas, unidade e modelo Open-Meteo (entrada).
    ///
    /// # Retorno
    /// Referência atualizada às preferências normalizadas para persistência e sincronização com o motor de Clima.
    pub fn set_weather_config(
        &mut self,
        next_weather: &GadgetsWeatherConfigV1,
    ) -> &GadgetsWeatherConfigV1 {
        self.config.general.weather = sanitize_gadgets_weather_config(next_weather);
        &self.config.general.weather
    }

    /// Troca a página ativa (`POST /api/goto/<id>`) apenas para uma página já configurada no Hub.
    ///
    /// # Parâmetros
    /// - `raw_target`: identificador da página alvo vindo da rota HTTP ou UI (entrada).
    ///
    /// # Retorno
    /// Identificador canônico da página selecionada ou `"unknown_page_id"`.
    pub fn set_active_page(&mut self, raw_target: &str) -> Result<String, &'static str> {
        let trimmed = raw_target.trim();
        if trimmed.is_empty() {
            return Err("unknown_page_id");
        }
        let target = self
            .config
            .pages
            .iter()
            .find(|p| {
                p.id.eq_ignore_ascii_case(trimmed)
                    || slugify_shortcut_id(&p.name, &[]) == trimmed.to_ascii_lowercase()
            })
            .map(|p| p.id.clone())
            .ok_or("unknown_page_id")?;
        // Navegação feita pela pessoa: conta como toque e prevalece sobre as regras.
        if target == self.active_page_id {
            self.paging.note_interaction(unix_now_seconds());
        } else {
            self.paging.note_manual_change(unix_now_seconds());
        }
        self.active_page_id = target.clone();
        Ok(target)
    }

    /// Registra um toque na tela do aparelho.
    ///
    /// # Parâmetros
    /// - `now_epoch`: instante UNIX atual em segundos (entrada).
    ///
    /// # Retorno
    /// `true` quando o toque cancelou uma contagem regressiva.
    pub fn note_device_interaction(&mut self, now_epoch: i64) -> bool {
        self.paging.note_interaction(now_epoch)
    }

    /// Trava ou destrava a página atual contra trocas automáticas.
    ///
    /// # Parâmetros
    /// - `now_epoch`: instante UNIX atual em segundos (entrada).
    ///
    /// # Retorno
    /// Segundos de bloqueio quando travou, ou `None` quando destravou ou o recurso está desativado.
    pub fn toggle_page_hold(&mut self, now_epoch: i64) -> Option<i64> {
        self.paging
            .toggle_hold(now_epoch, u32::from(self.config.general.display.hold_max_min))
    }

    /// Segundos restantes do bloqueio manual da página.
    pub fn page_hold_remaining(&self, now_epoch: i64) -> Option<i64> {
        self.paging.hold_remaining(now_epoch)
    }

    /// Troca de página aguardando o fim da contagem regressiva.
    pub fn pending_page_switch(&self) -> Option<&PendingSwitch> {
        self.paging.pending()
    }

    /// Aplica as regras "ir para página" ativas e o retorno automático à página inicial.
    ///
    /// # Parâmetros
    /// - `now_epoch`: instante UNIX atual em segundos (entrada).
    ///
    /// # Retorno
    /// `true` quando a página, a contagem ou o bloqueio mudaram e os aparelhos devem ser avisados.
    pub fn tick_paging(&mut self, now_epoch: i64) -> bool {
        let display = &self.config.general.display;
        let settings = PagingSettings {
            home_page: display.home_page.clone(),
            idle_return_sec: display.idle_return_sec,
            switch_countdown_sec: display.switch_countdown_sec,
            touch_grace_sec: u32::from(display.touch_grace_sec),
            min_dwell_sec: u32::from(display.min_dwell_sec),
        };
        // Só entram regras ativas cuja página de destino existe e está visível.
        let rules: Vec<PagingRule> = self
            .config
            .rules
            .iter()
            .filter(|r| r.enabled && r.then == GadgetsRuleActionKindV1::Goto)
            .filter(|r| self.active_rule_ids.contains(&r.id))
            .filter(|r| self.config.pages.iter().any(|p| p.id == r.page_id && p.shown))
            .map(|r| PagingRule {
                id: r.id.clone(),
                page_id: r.page_id.clone(),
                priority: r.priority,
                countdown_sec: r.countdown_sec,
                while_active: r.while_active,
                cooldown_min: r.cooldown_min,
            })
            .collect();
        let idle_return = self
            .config
            .pages
            .iter()
            .find(|p| p.id == self.active_page_id)
            .map_or("default", |p| p.idle_return.as_str());
        match self
            .paging
            .tick(now_epoch, &settings, &self.active_page_id, idle_return, &rules)
        {
            PagingOutcome::Unchanged => false,
            PagingOutcome::StatusChanged => true,
            PagingOutcome::Switch(page_id) => {
                if self.config.pages.iter().any(|p| p.id == page_id) {
                    self.active_page_id = page_id;
                }
                true
            }
        }
    }

    /// Remove automaticamente registros push cuja janela `?ttl=` tenha expirado.
    ///
    /// # Parâmetros
    /// - `now_epoch`: instante UNIX atual em segundos para comparação de validade (entrada).
    ///
    /// # Retorno
    /// `true` se ao menos uma chave expirada foi descartada.
    pub fn purge_expired_webhooks(&mut self, now_epoch: i64) -> bool {
        let before = self.webhooks.len();
        self.webhooks
            .retain(|item| item.expires_at_epoch.is_none_or(|exp| now_epoch < exp));
        self.webhooks.len() != before
    }

    /// Remove uma chave específica dos valores push armazenados em memória.
    pub fn delete_webhook_value(&mut self, key: &str) -> bool {
        let clean = key.trim();
        let before = self.webhooks.len();
        self.webhooks.retain(|item| item.key != clean);
        self.webhooks.len() != before
    }

    /// Limpa todos os valores push armazenados atualmente em memória.
    pub fn clear_webhook_values(&mut self) {
        self.webhooks.clear();
    }

    /// Alterna o estado visual `active` de uma tecla `toggle` após acionamento validado.
    ///
    /// # Parâmetros
    /// - `shortcut_id`: identificador ASCII já cadastrado em `self.config.shortcuts` (entrada).
    ///
    /// # Retorno
    /// Cópia do atalho encontrado ou `"unknown_shortcut_id"` se inexistente.
    pub fn trigger_shortcut(&mut self, shortcut_id: &str) -> Result<GadgetsShortcutV1, &'static str> {
        let Some(sc) = self.config.shortcuts.iter_mut().find(|s| s.id == shortcut_id) else {
            return Err("unknown_shortcut_id");
        };
        if sc.toggle {
            sc.active = !sc.active;
        }
        Ok(sc.clone())
    }

    /// Reavalia as regras habilitadas contra os sinais atuais respeitando pausa global e telemetria Windows.
    ///
    /// # Parâmetros
    /// - `now_epoch`: instante UNIX atual em segundos para verificar expiração de pausa `1h` (entrada).
    /// - `signals`: telemetria viva agregada pelo backend dos módulos ativos (entrada).
    /// - `system`: telemetria nativa Windows mais recente coletada em segundo plano (entrada).
    /// - `now_hhmm`: hora civil local `"HH:MM"` para regras temporais (entrada).
    /// - `now_day_code`: dia abreviado da semana em inglês minúsculo (`"mon"`, `"tue"`, ..., entrada).
    pub fn refresh_rules(
        &mut self,
        now_epoch: i64,
        signals: &GadgetsLiveSignalsV1,
        system: &GadgetsSystemTelemetryV1,
        now_hhmm: &str,
        now_day_code: &str,
    ) {
        self.purge_expired_webhooks(now_epoch);
        if self.rules_paused_until_epoch.is_some_and(|until| now_epoch >= until) {
            self.rules_paused_until_epoch = None;
        }
        if self.rules_paused_until_epoch.is_some() {
            self.active_rule_ids.clear();
            return;
        }
        self.active_rule_ids.clear();
        // Avalia cada regra cadastrada em ordem preservando IDs ativos para reflexão na UI e Companion.
        for rule in &self.config.rules {
            if evaluate_rule_matches(
                rule,
                signals,
                system,
                &self.webhooks,
                now_epoch,
                now_hhmm,
                now_day_code,
            ) {
                self.active_rule_ids.push(rule.id.clone());
            }
        }
    }

    /// Calcula apenas as regras satisfeitas e o estado do Companion `1:1` para eventos incrementais leves de telemetria.
    ///
    /// # Parâmetros
    /// - `now_epoch`: instante UNIX atual em segundos (entrada).
    /// - `signals`: sinais atuais dos módulos internos do Tokibi (entrada).
    /// - `system`: telemetria Windows recém-amostrada (entrada).
    /// - `now_hhmm`: hora civil local `"HH:MM"` (entrada).
    /// - `now_day_code`: dia abreviado da semana (entrada).
    ///
    /// # Retorno
    /// Tupla `(active_rule_ids, companion_anim, companion_badge)` para publicação no canal leve.
    pub fn evaluate_live_tick(
        &mut self,
        now_epoch: i64,
        signals: &GadgetsLiveSignalsV1,
        system: &GadgetsSystemTelemetryV1,
        now_hhmm: &str,
        now_day_code: &str,
    ) -> (Vec<String>, GadgetsLiveCompanionAnimV1, &'static str) {
        self.refresh_rules(now_epoch, signals, system, now_hhmm, now_day_code);
        let burst_active = signals.companion_burst_until_epoch_ms > now_epoch.saturating_mul(1_000);
        let (anim, badge) = resolve_live_companion_state(
            &self.config.general.companion,
            &self.active_page_id,
            self.config.general.night_enabled,
            signals.music_playing,
            signals.dev_waiting_agents,
            &self.active_rule_ids,
            self.rules_paused_until_epoch.is_some(),
            burst_active,
        );
        (self.active_rule_ids.clone(), anim, badge)
    }

    /// Pausa todas as regras por `1 hora` (`3600 s`) ou retoma avaliação imediatamente.
    ///
    /// # Parâmetros
    /// - `paused`: `true` pausa por 1 hora a partir de `now_epoch`; `false` retoma agora (entrada).
    /// - `now_epoch`: instante UNIX atual em segundos (entrada).
    pub fn set_rules_paused(&mut self, paused: bool, now_epoch: i64) {
        self.rules_paused_until_epoch = if paused { Some(now_epoch + 3_600) } else { None };
        if paused {
            self.active_rule_ids.clear();
        }
    }

    /// Simula disparo de teste manual de uma regra adicionando seu ID à lista ativa caso exista.
    ///
    /// # Parâmetros
    /// - `rule_id`: identificador da regra selecionada (entrada).
    ///
    /// # Retorno
    /// `Ok(())` se encontrada ou `"unknown_rule_id"`.
    pub fn force_test_rule(&mut self, rule_id: &str) -> Result<(), &'static str> {
        if !self.config.rules.iter().any(|r| r.id == rule_id) {
            return Err("unknown_rule_id");
        }
        if !self.active_rule_ids.iter().any(|id| id == rule_id) {
            self.active_rule_ids.push(rule_id.to_owned());
        }
        Ok(())
    }

    /// Registra um valor em memória (limite `GADGETS_MAX_RUNTIME_ITEMS`) mantendo a chave mais recente no topo.
    ///
    /// # Parâmetros
    /// - `item`: registro já sanitizado de push (entrada).
    pub fn record_webhook_value(&mut self, item: GadgetsWebhookValueV1) {
        self.webhooks.retain(|existing| existing.key != item.key);
        self.webhooks.insert(0, item);
        self.webhooks.truncate(GADGETS_MAX_RUNTIME_ITEMS);
    }

    /// Registra uma notificação sanitizada na fila local da central do Hub.
    ///
    /// # Parâmetros
    /// - `item`: notificação sanitizada para exibição no widget `inbox` (entrada).
    pub fn record_notification(&mut self, item: GadgetsNotificationItemV1) {
        self.notifications.insert(0, item);
        self.notifications.truncate(GADGETS_MAX_RUNTIME_ITEMS);
    }

    /// Monta o snapshot completo enviado à interface Desktop pelos comandos Tauri.
    ///
    /// # Parâmetros
    /// - `now_epoch`: instante UNIX atual em segundos (entrada).
    /// - `now_hhmm`: hora civil local `"HH:MM"` (entrada).
    /// - `now_day_code`: dia abreviado da semana (`"mon"`, ..., entrada).
    /// - `masked_token`: referência mascarada (`tkb_wh_••••XXXX`) vinda do Cofre Windows (entrada).
    /// - `vault_ready`: indica se o Cofre do Windows respondeu com sucesso (entrada).
    /// - `mut signals`: telemetria viva coletada dos módulos reais para combinar com estado do Companion (entrada).
    /// - `system`: telemetria local Windows (`PDH`, `DXGI`, `WASAPI`, `DDC/CI`) mais recente (entrada).
    /// - `mut webhook_server`: estado atual dos listeners HTTP/HTTPS locais (`Onda 2 Frente 2`, entrada).
    /// - `device_bridges`: estado atual das bridges ADB e Serial / Wi-Fi `RGB565` (`Onda 2 Frente 3`, entrada).
    /// - `sanitized_export_json`: representação JSON formatada sem segredos para a aba `Avançado` (entrada).
    #[allow(clippy::too_many_arguments)]
    pub fn snapshot(
        &mut self,
        now_epoch: i64,
        now_hhmm: &str,
        now_day_code: &str,
        masked_token: String,
        vault_ready: bool,
        mut signals: GadgetsLiveSignalsV1,
        system: GadgetsSystemTelemetryV1,
        mut webhook_server: GadgetsWebhookServerStatusV1,
        device_bridges: GadgetsDeviceBridgesStatusV1,
        sanitized_export_json: String,
    ) -> GadgetsHubSnapshotV1 {
        self.refresh_rules(now_epoch, &signals, &system, now_hhmm, now_day_code);
        let burst_active = signals.companion_burst_until_epoch_ms > now_epoch.saturating_mul(1_000);
        let (anim, badge) = resolve_live_companion_state(
            &self.config.general.companion,
            &self.active_page_id,
            self.config.general.night_enabled,
            signals.music_playing,
            signals.dev_waiting_agents,
            &self.active_rule_ids,
            self.rules_paused_until_epoch.is_some(),
            burst_active,
        );
        signals.companion_anim = anim;
        signals.companion_badge = badge.to_owned();
        webhook_server.active_page_id = self.active_page_id.clone();

        GadgetsHubSnapshotV1 {
            contract: GADGETS_HUB_CONTRACT_ID.to_owned(),
            schema_version: GADGETS_HUB_SCHEMA_VERSION,
            config: self.config.clone(),
            active_rule_ids: self.active_rule_ids.clone(),
            rules_paused_until_epoch: self.rules_paused_until_epoch,
            webhooks: self.webhooks.clone(),
            notifications: self.notifications.clone(),
            masked_webhook_token: masked_token,
            vault_backend_ready: vault_ready,
            live_signals: signals,
            system,
            webhook_server,
            device_bridges,
            widget_dependencies: Vec::<GadgetsWidgetDependencyStatusV1>::new(),
            panel_widgets: Default::default(),
            catalog_total_count: WIDGET_CATALOG_META.len() as u16,
            template_total_count: PAGE_TEMPLATE_IDS.len() as u16,
            sanitized_export_json,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn layout_da_placa_e_validado_na_grade_4x3() {
        let mut page = default_gadgets_config().pages[0].clone();
        let mut block = page.widgets[0].clone();
        (block.col, block.row, block.w, block.h) = (0, 0, 2, 2);
        page.board_widgets = vec![block.clone()];
        assert_eq!(validate_page(&page).map(|p| p.board_widgets.len()), Ok(1));
        page.board_widgets[0].col = 3;
        assert_eq!(validate_page(&page), Err("board_widget_out_of_bounds"));
    }

    #[test]
    fn catalogo_e_modelos_oficiais_preservam_contagem_exata() {
        assert_eq!(WIDGET_CATALOG_META.len(), 133);
        assert_eq!(PAGE_TEMPLATE_IDS.len(), 31);
        assert!(lookup_widget_meta("companion").is_some());
        assert!(lookup_widget_meta("steam-playing").is_some());
        assert!(lookup_widget_meta("unknown_widget_xyz").is_none());
    }

    #[test]
    fn validacao_de_grade_rejeita_sobreposicao_aabb_e_limites_12x6() {
        let mut cfg = default_gadgets_config();
        let home = &mut cfg.pages[0];
        let mut w_collide = home.widgets[0].clone();
        w_collide.id = "w_bad".to_owned();
        w_collide.col = 4;
        w_collide.row = 0;
        home.widgets.push(w_collide);

        assert_eq!(validate_and_normalize_config(cfg), Err("widget_overlap"));

        let mut cfg_oob = default_gadgets_config();
        cfg_oob.pages[0].widgets[0].col = 9;
        assert_eq!(
            validate_and_normalize_config(cfg_oob),
            Err("widget_out_of_bounds")
        );
    }

    #[test]
    fn companion_opcao_c_fica_calmo_na_home_e_reage_a_musica_e_ia() {
        let sync = GadgetsCompanionSyncConfigV1::default();
        let baseline_rules = vec!["r1".to_owned()];
        assert_eq!(
            resolve_live_companion_state(&sync, "home", false, false, 0, &baseline_rules, false, false),
            (GadgetsLiveCompanionAnimV1::Idle, "Pronto")
        );
        assert_eq!(
            resolve_live_companion_state(&sync, "home", false, true, 0, &baseline_rules, false, false),
            (GadgetsLiveCompanionAnimV1::Dancing, "Dançando ♪")
        );
        assert_eq!(
            resolve_live_companion_state(&sync, "home", false, false, 1, &baseline_rules, false, false),
            (GadgetsLiveCompanionAnimV1::Warning, "IA aguardando")
        );
        assert_eq!(
            resolve_live_companion_state(&sync, "home", false, true, 1, &baseline_rules, false, true),
            (GadgetsLiveCompanionAnimV1::Cast, "Magia ao toque!")
        );
    }

    #[test]
    fn mask_token_e_slugify_nunca_expõem_segredos_nem_colidem_ids() {
        assert_eq!(mask_webhook_token("tkb_wh_9f3c2a7d1e8b405a"), "tkb_wh_••••405a");
        assert_eq!(mask_webhook_token(""), "(gerada ao ativar Cofre)");
        let existing = vec!["terminal".to_owned(), "terminal-2".to_owned()];
        assert_eq!(slugify_shortcut_id("Terminal!!", &existing), "terminal-3");
    }

    #[test]
    fn regras_onda2_avaliam_cpu_mic_bateria_ocioso_processo_e_janela_horaria() {
        let signals = GadgetsLiveSignalsV1::default();
        let mut sys = GadgetsSystemTelemetryV1::default();
        sys.collector_backend = "win32_pdh_dxgi_wasapi_ddcci".to_owned();
        sys.cpu_percent = 91;
        sys.idle_seconds = 360;
        sys.battery_present = true;
        sys.battery_percent = Some(15);
        sys.battery_charging = false;
        sys.audio.mic_in_use = true;
        sys.audio.default_input_name = "Microfone Yeti USB".to_owned();
        sys.top_processes.push(tokibi_contracts::gadgets_hub::GadgetsProcessSampleV1 {
            pid: 4242,
            name: "obs64.exe".to_owned(),
            memory_mb: 320,
            cpu_percent_tenths: 120,
            instance_count: 1,
            icon_data_url: None,
        });

        let make_rule = |when: &str, match_expr: &str, arg: &str| GadgetsRuleV1 {
            id: "r_test".to_owned(),
            name: "Teste Onda 2".to_owned(),
            enabled: true,
            when: when.to_owned(),
            match_expr: match_expr.to_owned(),
            op: String::new(),
            arg: arg.to_owned(),
            for_sec: 0,
            then: GadgetsRuleActionKindV1::Notify,
            page_id: String::new(),
            shortcut_id: String::new(),
            push_key: String::new(),
            push_value: String::new(),
            text: "ok".to_owned(),
            level: "info".to_owned(),
            while_active: false,
            days: "mon,tue".to_owned(),
            during: "08:00-19:00".to_owned(),
            cooldown_min: 0,
            priority: 5,
            countdown_sec: None,
        };

        assert!(evaluate_rule_matches(&make_rule("cpu-above", "", "85"), &signals, &sys, &[], 1_763_920_000, "10:00", "mon"));
        assert!(!evaluate_rule_matches(&make_rule("cpu-above", "", "85"), &signals, &sys, &[], 1_763_920_000, "10:00", "sun"));
        assert!(evaluate_rule_matches(&make_rule("mic-in-use", "yeti|zoom", ""), &signals, &sys, &[], 1_763_920_000, "10:00", "tue"));
        assert!(evaluate_rule_matches(&make_rule("idle", "", "5"), &signals, &sys, &[], 1_763_920_000, "10:00", "mon"));
        assert!(evaluate_rule_matches(&make_rule("battery-low", "", "20"), &signals, &sys, &[], 1_763_920_000, "10:00", "mon"));
        assert!(evaluate_rule_matches(&make_rule("process-running", "zoom|obs64", ""), &signals, &sys, &[], 1_763_920_000, "10:00", "mon"));
        let mut time_rule = make_rule("time", "22:00-07:00", "");
        time_rule.during = String::new();
        assert!(evaluate_rule_matches(&time_rule, &signals, &sys, &[], 1_763_920_000, "23:30", "mon"));

        let mut hist = Vec::new();
        for i in 0..42 {
            push_telemetry_history(&mut hist, i as u8, 36);
        }
        assert_eq!(hist.len(), 36);
        assert_eq!(hist.first(), Some(&6));
        assert_eq!(hist.last(), Some(&41));
    }

    #[test]
    fn webhooks_onda2_validam_chave_ttl_regras_stale_e_navegacao_de_pagina() {
        assert_eq!(sanitize_webhook_key("../secret"), Err("invalid_webhook_key"));
        assert_eq!(sanitize_webhook_key("cpu/temp"), Err("invalid_webhook_key"));
        assert_eq!(sanitize_webhook_key("room_temp-1.avg"), Ok("room_temp-1.avg".to_owned()));

        let mut engine = GadgetsHubEngine::from_persisted(None);
        let item = build_sanitized_webhook_value(
            "temperature",
            "27.5",
            "°C",
            "escritório",
            "warning",
            Some(300),
            1_000,
            "14:00:00",
        )
        .expect("push válido");
        assert_eq!(item.level, "warn");
        assert_eq!(item.expires_at_epoch, Some(1_300));
        engine.record_webhook_value(item.clone());

        let signals = GadgetsLiveSignalsV1::default();
        let sys = GadgetsSystemTelemetryV1::default();
        let make_push_rule = |op: &str, arg: &str| GadgetsRuleV1 {
            id: "r_push".to_owned(),
            name: "Regra push".to_owned(),
            enabled: true,
            when: "push".to_owned(),
            match_expr: "temperature".to_owned(),
            op: op.to_owned(),
            arg: arg.to_owned(),
            for_sec: 0,
            then: GadgetsRuleActionKindV1::Notify,
            page_id: String::new(),
            shortcut_id: String::new(),
            push_key: String::new(),
            push_value: String::new(),
            text: "Alerta".to_owned(),
            level: "warn".to_owned(),
            while_active: false,
            days: String::new(),
            during: String::new(),
            cooldown_min: 0,
            priority: 5,
            countdown_sec: None,
        };

        assert!(evaluate_rule_matches(
            &make_push_rule(">=", "27.5"),
            &signals,
            &sys,
            engine.webhooks(),
            1_010,
            "14:00",
            "mon"
        ));
        assert!(!evaluate_rule_matches(
            &make_push_rule("stale", "60"),
            &signals,
            &sys,
            engine.webhooks(),
            1_030,
            "14:00",
            "mon"
        ));
        assert!(evaluate_rule_matches(
            &make_push_rule("stale", "60"),
            &signals,
            &sys,
            engine.webhooks(),
            1_065,
            "14:01",
            "mon"
        ));

        // TTL expira exatamente em now_epoch >= 1_300 enquanto item inicial `"build"` permanece
        assert!(engine.purge_expired_webhooks(1_300));
        assert!(!engine.webhooks().iter().any(|w| w.key == "temperature"));

        // Navegação /api/goto aceita apenas páginas cadastradas
        assert_eq!(engine.set_active_page("music"), Ok("music".to_owned()));
        assert_eq!(engine.active_page_id(), "music");
        assert_eq!(engine.set_active_page("nao-existe"), Err("unknown_page_id"));

        // Preferências de Clima validam limites geográficos e enums fechados
        let cleaned = sanitize_gadgets_weather_config(&GadgetsWeatherConfigV1 {
            mode: "MANUAL".to_owned(),
            city: "Uberlândia".to_owned(),
            region: "Minas Gerais".to_owned(),
            country_code: "br".to_owned(),
            latitude: -18.9186,
            longitude: -48.2772,
            temperature_unit: "fahrenheit".to_owned(),
            forecast_model: "ecmwf_ifs025".to_owned(),
        });
        assert_eq!(cleaned.mode, "manual");
        assert_eq!(cleaned.country_code, "BR");
        assert_eq!(cleaned.temperature_unit, "fahrenheit");
        assert_eq!(cleaned.forecast_model, "ecmwf_ifs025");

        let invalid_coords = sanitize_gadgets_weather_config(&GadgetsWeatherConfigV1 {
            mode: "desconhecido".to_owned(),
            city: "".to_owned(),
            region: String::new(),
            country_code: String::new(),
            latitude: 999.0,
            longitude: f64::NAN,
            temperature_unit: "kelvin".to_owned(),
            forecast_model: "desconhecido".to_owned(),
        });
        assert_eq!(invalid_coords.mode, "auto");
        assert_eq!(invalid_coords.city, "São Paulo");
        assert_eq!(invalid_coords.latitude, -23.547);
        assert_eq!(invalid_coords.temperature_unit, "celsius");
        assert_eq!(invalid_coords.forecast_model, "auto");

        // Valida destinos de Ping (IPv4/IPv6/hostname/desativado) e rejeição de URL/metacaracteres
        assert_eq!(sanitize_ping_host("").unwrap(), "");
        assert_eq!(sanitize_ping_host("1.1.1.1").unwrap(), "1.1.1.1");
        assert_eq!(sanitize_ping_host("[::1]").unwrap(), "::1");
        assert_eq!(sanitize_ping_host("ROUTER.Home.Local").unwrap(), "router.home.local");
        assert_eq!(sanitize_ping_host("https://1.1.1.1"), Err("invalid_ping_host"));
        assert_eq!(sanitize_ping_host("1.1.1.1/status"), Err("invalid_ping_host"));
        assert_eq!(sanitize_ping_host("1.1.1.1:80"), Err("invalid_ping_host"));
        assert_eq!(sanitize_ping_host("1.1.1.1 && calc.exe"), Err("invalid_ping_host"));

        // Regra `ping-high` respeita latência alta, offline e ignora quando ping está desativado
        let mut ping_sys = GadgetsSystemTelemetryV1 {
            collector_backend: "win32_pdh_dxgi_wasapi_ddcci".to_owned(),
            ping_host: "1.1.1.1".to_owned(),
            ping_ms: Some(180),
            ping_ok: true,
            ..Default::default()
        };
        let ping_rule = GadgetsRuleV1 {
            id: "r_ping".to_owned(),
            name: "Rede lenta".to_owned(),
            enabled: true,
            when: "ping-high".to_owned(),
            match_expr: String::new(),
            op: String::new(),
            arg: "150".to_owned(),
            for_sec: 0,
            then: GadgetsRuleActionKindV1::Notify,
            page_id: String::new(),
            shortcut_id: String::new(),
            push_key: String::new(),
            push_value: String::new(),
            text: "Ping alto".to_owned(),
            level: "warn".to_owned(),
            while_active: false,
            days: String::new(),
            during: String::new(),
            cooldown_min: 0,
            priority: 5,
            countdown_sec: None,
        };
        assert!(evaluate_rule_matches(
            &ping_rule,
            &signals,
            &ping_sys,
            engine.webhooks(),
            1_010,
            "14:00",
            "mon"
        ));
        ping_sys.ping_ms = Some(14);
        assert!(!evaluate_rule_matches(
            &ping_rule,
            &signals,
            &ping_sys,
            engine.webhooks(),
            1_010,
            "14:00",
            "mon"
        ));
        ping_sys.ping_ok = false;
        assert!(evaluate_rule_matches(
            &ping_rule,
            &signals,
            &ping_sys,
            engine.webhooks(),
            1_010,
            "14:00",
            "mon"
        ));
        ping_sys.ping_host = String::new();
        assert!(!evaluate_rule_matches(
            &ping_rule,
            &signals,
            &ping_sys,
            engine.webhooks(),
            1_010,
            "14:00",
            "mon"
        ));

        // Retrocompatibilidade com JSON antigo sem os novos campos de `display` e `ping`
        let mut cfg_legacy = default_gadgets_config();
        cfg_legacy.general.display.surface = "invalido".to_owned();
        cfg_legacy.general.display.idle_return_sec = 0;
        cfg_legacy.general.display.touch_grace_sec = 9_999;
        cfg_legacy.general.display.font_size = Some(99);
        cfg_legacy.general.ping.host = "ROUTER.local".to_owned();
        let validated = validate_and_normalize_config(cfg_legacy).expect("config validada");
        assert_eq!(validated.general.display.surface, "inherit");
        assert_eq!(validated.general.display.idle_return_sec, 0);
        assert_eq!(validated.general.display.touch_grace_sec, 600);
        assert_eq!(validated.general.display.font_size, Some(24));
        assert_eq!(validated.general.ping.host, "router.local");

        // Valida validadores estritos de ADB e portas Serial / Wi-Fi ESP32-S3
        assert_eq!(
            sanitize_adb_executable_path(r"C:\Android\platform-tools\adb.exe").unwrap(),
            r"C:\Android\platform-tools\adb.exe"
        );
        assert_eq!(
            sanitize_adb_executable_path(r"C:\Windows\System32\cmd.exe"),
            Err("invalid_adb_path")
        );
        assert_eq!(
            sanitize_adb_executable_path(r"\\attacker\share\adb.exe"),
            Err("invalid_adb_path")
        );
        assert_eq!(sanitize_adb_serial("emulator-5554").unwrap(), "emulator-5554");
        assert_eq!(sanitize_adb_serial("-d && calc"), Err("invalid_adb_serial"));
        assert_eq!(sanitize_serial_port_name("com4").unwrap(), "COM4");
        assert_eq!(sanitize_serial_port_name(r"\\.\COM12").unwrap(), "COM12");
        assert_eq!(sanitize_serial_port_name("COM999"), Err("invalid_serial_port"));
        assert_eq!(sanitize_esp32_baud_rate(115_200), 115_200);
        assert_eq!(sanitize_esp32_baud_rate(12345), 921_600);

        // Parsers e validadores da conclusão Onda 2 (LRC, URLs, programas allowlisted e macros)
        let lrc = parse_lrc_lyrics("[ar:Artist]\n[00:12.50]Primeiro verso\n[00:05.00]Introdução\n[01:02.250]Refrão", 32);
        assert_eq!(lrc.len(), 3);
        assert_eq!(lrc[0].time_ms, Some(5_000));
        assert_eq!(lrc[0].text, "Introdução");
        assert_eq!(lrc[1].time_ms, Some(12_500));
        assert_eq!(lrc[2].time_ms, Some(62_250));
        assert_eq!(sanitize_plain_lyrics("\nLinha 1\n\nLinha 2\n", 8).len(), 2);

        // A busca externa só vale com autorização salva em um cartão ou camada de letras.
        let mut config = default_gadgets_config();
        let mut card = config.pages[0].widgets[0].clone();
        card.widget_type = "lyrics".to_owned();
        card.options.clear();
        config.pages[0].widgets = vec![card];
        assert!(!lyrics_lookup_enabled(&config));
        config.pages[0].widgets[0].options.insert("lookup".to_owned(), "true".to_owned());
        assert!(lyrics_lookup_enabled(&config));
        let stack = &mut config.pages[0].widgets[0];
        stack.widget_type = "stack".to_owned();
        stack.options.clear();
        stack.options.insert("widgets".to_owned(), "[{\"type\":\"lyrics\",\"enabled\":true}]".to_owned());
        assert!(!lyrics_lookup_enabled(&config));
        config.pages[0].widgets[0].options.insert("layer-lyrics".to_owned(), "{\"lookup\": \"true\"}".to_owned());
        assert!(lyrics_lookup_enabled(&config));

        assert_eq!(validate_safe_shortcut_url("https://github.com").unwrap(), "https://github.com");
        assert_eq!(validate_safe_shortcut_url("tokibi://focus/start/25").unwrap(), "tokibi://focus/start/25");
        assert_eq!(validate_safe_shortcut_url("file:///C:/secret"), Err("invalid_shortcut_url"));
        assert_eq!(validate_safe_shortcut_url("javascript:alert(1)"), Err("invalid_shortcut_url"));

        assert_eq!(validate_allowlisted_program_target("wt.exe").unwrap(), "wt.exe");
        assert_eq!(validate_allowlisted_program_target("C:\\VSCode\\Code.exe").unwrap(), "code.exe");
        assert_eq!(validate_allowlisted_program_target("cmd.exe"), Err("disallowed_shortcut_program"));
        assert_eq!(validate_allowlisted_program_target("powershell.exe"), Err("disallowed_shortcut_program"));
        assert_eq!(
            validate_safe_shortcut_args_and_cwd("f:\\.Projetos\\tokibi-dock-ai", "").unwrap(),
            ("f:\\.Projetos\\tokibi-dock-ai".to_owned(), String::new())
        );
        assert_eq!(
            validate_safe_shortcut_args_and_cwd("foo && calc.exe", ""),
            Err("unsafe_shortcut_params")
        );
        assert_eq!(
            validate_safe_shortcut_args_and_cwd("", "..\\Windows"),
            Err("unsafe_shortcut_params")
        );
        assert_eq!(
            parse_safe_macro_keys("Ctrl+Shift+P").unwrap(),
            vec!["CTRL", "SHIFT", "P"]
        );
        assert_eq!(
            parse_safe_macro_keys("Win+Ctrl+Left").unwrap(),
            vec!["WIN", "CTRL", "LEFT"]
        );
        assert_eq!(parse_safe_macro_keys("Ctrl+Alt+Shift+Win+F5"), Err("invalid_macro_sequence"));

        // Regras Onda 2/IA: `quota-above`, `review-requested` e `ci-failed` com filtros opcionais.
        use tokibi_contracts::gadgets_hub::{
            GadgetsAiProviderQuotaV1, GadgetsAiQuotaWindowV1, GadgetsGithubPrItemV1,
            GadgetsGithubSummaryV1,
        };
        let mut ai_sig = GadgetsLiveSignalsV1::default();
        ai_sig.ai_quotas.push(GadgetsAiProviderQuotaV1 {
            provider: "codex".to_owned(),
            title: "Codex".to_owned(),
            status: "ready".to_owned(),
            windows: vec![GadgetsAiQuotaWindowV1 {
                id: "weekly".to_owned(),
                label: "Semanal".to_owned(),
                used_percent: 84,
                remaining_percent: 16,
                resets_at_epoch: None,
                window_minutes: 10_080,
            }],
            ..Default::default()
        });
        ai_sig.github_summary = GadgetsGithubSummaryV1 {
            status: "ready".to_owned(),
            handle: "bcristovam-dev".to_owned(),
            unread_notifications: 1,
            review_requested_count: 1,
            open_prs_count: 1,
            review_requests: vec![GadgetsGithubPrItemV1 {
                repo: "tokibi-dock-ai".to_owned(),
                number: 12,
                title: "feat: hooks".to_owned(),
                ci_state: "passing".to_owned(),
                ci_label: "CI OK".to_owned(),
            }],
            my_prs: vec![GadgetsGithubPrItemV1 {
                repo: "BCristovamBlog".to_owned(),
                number: 4,
                title: "fix: api env".to_owned(),
                ci_state: "failing".to_owned(),
                ci_label: "Falhou".to_owned(),
            }],
            status_note: String::new(),
            updated_at_epoch: Some(1_000),
        };
        let quota_rule = GadgetsRuleV1 {
            id: "rq".to_owned(),
            name: "Cota alta".to_owned(),
            enabled: true,
            when: "quota-above".to_owned(),
            match_expr: "codex|claude".to_owned(),
            arg: "80".to_owned(),
            ..engine.config().rules[0].clone()
        };
        assert!(evaluate_rule_matches(&quota_rule, &ai_sig, &ping_sys, engine.webhooks(), 1_010, "14:00", "mon"));
        let rev_rule = GadgetsRuleV1 {
            when: "review-requested".to_owned(),
            match_expr: "tokibi".to_owned(),
            ..quota_rule.clone()
        };
        assert!(evaluate_rule_matches(&rev_rule, &ai_sig, &ping_sys, engine.webhooks(), 1_010, "14:00", "mon"));
        let ci_rule = GadgetsRuleV1 {
            when: "ci-failed".to_owned(),
            match_expr: "Blog".to_owned(),
            ..quota_rule
        };
        assert!(evaluate_rule_matches(&ci_rule, &ai_sig, &ping_sys, engine.webhooks(), 1_010, "14:00", "mon"));
    }

    #[test]
    fn opcoes_de_widget_sanitizam_chaves_invalidas_e_preservam_textos_longos() {
        let mut raw = std::collections::BTreeMap::new();
        raw.insert("zones".to_owned(), "São Paulo=America/Sao_Paulo\n\u{0000}Tokyo=Asia/Tokyo".to_owned());
        raw.insert("chave invalida!".to_owned(), "valor".to_owned());
        raw.insert("longo".to_owned(), "x".repeat(GADGETS_MAX_OPTION_VALUE_CHARS + 50));
        let sanitized = sanitize_widget_options(&raw);
        assert_eq!(
            sanitized.get("zones").map(String::as_str),
            Some("São Paulo=America/Sao_Paulo\nTokyo=Asia/Tokyo")
        );
        assert!(!sanitized.contains_key("chave invalida!"));
        assert_eq!(sanitize_widget_options(&raw).get("longo").map(|s| s.chars().count()), Some(GADGETS_MAX_OPTION_VALUE_CHARS));
    }

    #[test]
    fn permit_list_dependencias_widgets_valida_ids_e_urls_https() {
        let mut seen = BTreeSet::new();
        // Valida cada pacote da permit-list garantindo ID único, pacote winget seguro e link HTTPS oficial.
        for spec in WIDGET_DEPENDENCY_SPECS {
            assert!(!spec.id.is_empty());
            assert!(spec.id.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_'));
            assert!(seen.insert(spec.id), "ID duplicado na permit-list: {}", spec.id);
            assert!(!spec.name.is_empty());
            assert!(!spec.winget_id.is_empty());
            assert!(spec.winget_id.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-'));
            assert!(spec.download_url.starts_with("https://"), "URL não HTTPS: {}", spec.download_url);
            assert_eq!(lookup_widget_dependency_spec(spec.id), Some(spec));
        }
        assert!(lookup_widget_dependency_spec("GitHub.cli").is_none());
        assert!(lookup_widget_dependency_spec("calc.exe && whoami").is_none());
    }

    #[test]
    fn parsers_steam_locais_extraem_bibliotecas_manifestos_e_horas() {
        let lib_vdf = r#"
"libraryfolders"
{
    "0"
    {
        "path"		"C:\\Program Files (x86)\\Steam"
    }
    "1"
    {
        "path"		"H:\\SteamLibrary"
    }
    "2"
    {
        "path"		"\\\\rede\\Steam"
    }
}
"#;
        let libs = parse_steam_library_paths(lib_vdf);
        assert_eq!(libs, vec![r"C:\Program Files (x86)\Steam", r"H:\SteamLibrary"]);

        let acf = r#"
"AppState"
{
    "appid"		"367520"
    "name"		"Hollow Knight"
    "StateFlags"		"4"
    "SizeOnDisk"		"7845123456"
    "LastPlayed"		"1733500123"
}
"#;
        let parsed = parse_steam_appmanifest_acf(acf).expect("manifesto válido");
        assert_eq!(parsed.app_id, 367520);
        assert_eq!(parsed.name, "Hollow Knight");
        assert!(parsed.is_ready);
        assert!(!parsed.is_updating);
        assert_eq!(parsed.size_on_disk_mb, 7481);
        assert_eq!(parsed.last_played_epoch, 1_733_500_123);

        let local_vdf = r#"
"UserLocalConfigStore"
{
    "Software"
    {
        "Valve"
        {
            "Steam"
            {
                "apps"
                {
                    "367520"
                    {
                        "LastPlayed"		"1733500500"
                        "Playtime"		"2550"
                    }
                }
            }
        }
    }
}
"#;
        let playtimes = parse_steam_localconfig_playtimes(local_vdf);
        assert_eq!(playtimes.get(&367520), Some(&(2550, 1_733_500_500)));
    }

    #[test]
    fn emoji_no_nome_da_pagina_da_placa_vira_icone_ao_salvar() {
        let mut cfg = default_gadgets_config();
        let page = |id: &str, name: &str, icon: &str| GadgetsBoardPageV1 {
            id: id.to_owned(),
            name: name.to_owned(),
            icon: icon.to_owned(),
            board_widgets: Vec::new(),
        };
        cfg.board_pages = vec![page("a", "🎮 Steam", ""), page("b", "Jogos", "🏠"), page("c", "Sem", "")];
        let saved = validate_and_normalize_config(cfg).expect("validação");
        let got: Vec<(&str, &str)> = saved.board_pages.iter().map(|p| (p.icon.as_str(), p.name.as_str())).collect();
        assert_eq!(got, vec![("🎮", "Steam"), ("🏠", "Jogos"), ("", "Sem")]);
        // Salvar de novo não muda nada.
        let again = validate_and_normalize_config(saved.clone()).expect("releitura");
        assert_eq!(again.board_pages, saved.board_pages);
    }

    #[test]
    fn layout_antigo_da_placa_vira_pagina_propria_uma_unica_vez() {
        let mut cfg = default_gadgets_config();
        let mut block = cfg.pages[0].widgets[0].clone();
        (block.col, block.row, block.w, block.h) = (0, 0, 2, 1);
        cfg.pages[0].board_widgets = vec![block];
        let migrated = validate_and_normalize_config(cfg).expect("migração");
        assert_eq!(migrated.board_pages.len(), 1);
        assert_eq!(migrated.board_pages[0].id, migrated.pages[0].id);
        assert_eq!(migrated.board_pages[0].board_widgets.len(), 1);
        assert!(migrated.pages.iter().all(|p| p.board_widgets.is_empty()));
        let again = validate_and_normalize_config(migrated.clone()).expect("releitura");
        assert_eq!(again.board_pages, migrated.board_pages);

        let mut repeated = again;
        let copy = repeated.board_pages[0].clone();
        repeated.board_pages.push(copy);
        assert_eq!(
            validate_and_normalize_config(repeated),
            Err("invalid_or_duplicate_board_page_id")
        );
    }

}
