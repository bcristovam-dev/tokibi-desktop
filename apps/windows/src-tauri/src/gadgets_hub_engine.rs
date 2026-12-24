//! Motor local, persistência atômica, agregação de sinais reais e comandos IPC do módulo Tokibi Gadgets Hub.
//!
//! Armazena a configuração não-sensível em `AppLocalData/hub-config-v1.json`, integra o Cofre Windows
//! para segredos de webhook (`credential_vault.rs`) sem jamais gravar tokens no disco ou logs, e
//! coleta telemetria real dos módulos ativos (`Foco`, `Ritual Diário`, `Clima`, `Painel Dev`, `Música`).

use crate::ai_telemetry::AiTelemetryHandle;
use crate::gadgets_compat::{
    current_local_date_and_time, current_unix_epoch_seconds, require_allowed_window,
    sanitize_artwork_data_url, sanitize_process_icon_data_url,
};
use crate::operational_logging::{LogEvent, LogSeverity, OperationalLogger};
use crate::panel_widgets::{PanelStore, PanelWidgetAction, PanelWidgetRequest, RoutineAction, RoutineView, panel_profile_lines, playlist_shortcut_url};
use crate::credential_vault::{
    copy_webhook_token_to_windows_clipboard, ensure_webhook_token_summary,
    rotate_webhook_token_in_vault, verify_webhook_bearer_constant_time, VaultTokenSummary,
};
use crate::deck_actions::{
    execute_app_console_action, execute_macro_expression, execute_presentation_action,
    execute_virtual_desktop_action, execute_window_layout_preset,
    launch_allowlisted_shortcut_program, lock_windows_workstation, open_validated_external_url,
    play_soundboard_cue, turn_off_monitors_safely, DevTaskManager, LyricsRuntimeCache,
};
use crate::device_bridges::GadgetsDeviceBridgeHandle;
use crate::gadgets_media_smtc::{SmtcMediaHandle, SmtcMediaSnapshot};
use crate::system_telemetry::SystemTelemetryHandle;
use crate::weather_engine::{fetch_geocoding_candidates, WeatherRuntimeManager};
use crate::webhook_server::{WebhookCommandSink, WebhookListenerTarget, WebhookServerHandle};
use serde_json::{json, Value};
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock, Weak};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, WebviewWindow, Wry};
use tokibi_contracts::gadgets_hub::{
    GadgetsAiConfigV1, GadgetsAiHookPreviewV1, GadgetsAudioControlCommandV1,
    GadgetsDeckCommandV1, GadgetsHubSnapshotV1, GadgetsLiveSignalsV1,
    GadgetsMediaPlaybackSourceV1, GadgetsMediaPlaybackStateV1, GadgetsMediaSessionInfoV1,
    GadgetsNotificationItemV1, GadgetsPageV1, GadgetsPersistedConfigV1,
    GadgetsQrPairingTicketV1, GadgetsShortcutActionV1, GadgetsShortcutV1,
    GadgetsSystemTelemetryV1, GadgetsTelemetryTickEventV1, GadgetsWeatherConfigV1,
    GadgetsWebhookServerStatusV1, GadgetsWebhookValueV1, GadgetsWidgetPlacementV1, GADGETS_HUB_CONTRACT_ID,
    GADGETS_HUB_SCHEMA_VERSION, GADGETS_HUB_STATE_EVENT,
    GADGETS_MEDIA_PLAYBACK_CONTRACT_ID, GADGETS_MEDIA_PLAYBACK_SCHEMA_VERSION,
    GADGETS_MEDIA_PLAYBACK_STATE_EVENT, GADGETS_MAX_CONFIG_BYTES, GADGETS_MAX_PAGES,
    GADGETS_TELEMETRY_EVENT,
};
use tokibi_contracts::weather::{
    WeatherCityCandidate, WeatherLoadStatus, WeatherLocationMode, WeatherPreferencesUpdateV1,
    WeatherSnapshot,
};
use tokibi_core::esp32_board::{esp32_board_keys, esp32_board_page, esp32_neighbor_page};
use tokibi_core::agent_deck::deck_board;
use tokibi_core::deck_board_link::{board_actions, set_board_feed, BoardAction, BoardFeed};
use tokibi_core::panel_focus::{PanelFocus, PanelFocusAction};
use tokibi_core::esp32_board_deck::{board_keys_for, board_levels_for, BoardCmd, LevelTarget};
use tokibi_core::deck_pet::{deck_pet, BoardPetEvent, PetSnapshot};
use tokibi_core::gadgets_hub::{
    default_gadgets_config, external_shortcut_url, lookup_widget_dependency_spec, lyrics_lookup_enabled,
    media_audio_session_key, sanitize_plain_text, steam_launch_enabled, GadgetsHubEngine,
};
use tokibi_core::weather::{forecast_model_to_str, sanitize_city_query, temperature_unit_to_str};

/// Nome estável do arquivo versionado de configuração do Hub sob `AppLocalData`.
const GADGETS_HUB_STORAGE_FILE_NAME: &str = "hub-config-v1.json";

/// Retorna o instante UNIX atual em milissegundos para janelas sincronizadas de reação (`companionBurst`).
fn current_unix_epoch_millis() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

/// Estado compartilhado em RAM do timer para dormir com atenuação gradual WASAPI e pausa SMTC (`media-sleep`).
#[derive(Debug, Clone, Default)]
struct SleepTimerState {
    active: bool,
    end_at_epoch: i64,
    total_sec: u32,
    /// Muda a cada início ou cancelamento e encerra a thread do timer anterior.
    generation: u64,
    /// Player escolhido no cartão; `None` usa o selecionado no fim do prazo.
    source_id: Option<String>,
    /// Volume em redução nos últimos 30 segundos.
    fade: Option<SleepFade>,
}

/// Volume reduzido pelo timer para dormir e o valor a devolver.
#[derive(Debug, Clone)]
struct SleepFade {
    /// Sessão do mixer; `None` reduz o volume principal quando o player não é encontrado.
    session_key: Option<String>,
    base: u8,
    last: u8,
}

/// ID da mídia vista pela extensão ou por players locais, sem sessão SMTC própria.
const DESKTOP_MEDIA_SOURCE_ID: &str = "tokibi_desktop_media";

/// Estado compartilhado entre comandos Tauri da moldura principal e a engine pura `GadgetsHubEngine`.
#[derive(Clone)]
pub(crate) struct GadgetsHubRuntimeManager {
    /// Estado protegido por mutex serializando mutações de layout, regras, atalhos e disco.
    inner: Arc<Mutex<GadgetsHubManagerInner>>,
    /// Handle thread-safe do coletor e controlador nativo Windows (`PDH`/`DXGI`/`WASAPI`/`DDC-CI`/`WMI`).
    telemetry: SystemTelemetryHandle,
    /// Monitor e controlador global de sessões SMTC do Windows (navegadores, Prime Video, Spotify, Tokibi).
    media_smtc: SmtcMediaHandle,
    /// Controlador dos servidores HTTP loopback (`127.0.0.1`) e HTTPS TLS LAN (`rustls` + Cofre).
    webhook_server: Arc<WebhookServerHandle>,
    /// Gerenciador das bridges físicas USB ADB (`Android 12×6`) e Serial / Wi-Fi `RGB565` (`ESP32-S3`).
    device_bridges: GadgetsDeviceBridgeHandle,
    /// Cache LRU e buscador WinHTTP de letras sincronizadas (`lyrics`).
    lyrics_cache: LyricsRuntimeCache,
    /// Executor fechado de tarefas de desenvolvimento e monitor dos servidores locais (`task-runner`/`dev-servers`).
    dev_tasks: DevTaskManager,
    /// Estado compartilhado do timer para dormir com fade WASAPI e pausa SMTC (`media-sleep`).
    sleep_timer: Arc<Mutex<SleepTimerState>>,
    /// Coletor nativo Windows, relé de CLI e instalador opt-in de hooks para Cotas de IA e GitHub.
    ai_telemetry: AiTelemetryHandle,
}

/// Envia eventos de estado e telemetria do Hub exclusivamente à WebView `main`.
/// Evita acordar ou serializar snapshots pesados nas superfícies auxiliares (`top-notch` e `taskbar`).
///
/// # Parâmetros
/// - `app`: instância da aplicação Tauri usada para rotear o evento.
/// - `event`: nome do canal direcionado para a janela principal.
/// - `payload`: carga serializável enviada somente para `main`.
fn emit_main_event<S: serde::Serialize + Clone>(app: &AppHandle, event: &str, payload: &S) {
    crate::performance_observability::record_targeted_ipc_emit();
    let _ = app.emit_to("main", event, payload);
}

/// Adaptador que liga rotas aceitas pelo servidor HTTP/TLS ao motor `GadgetsHubEngine` e eventos Tauri.
struct EngineWebhookSink {
    app: AppHandle,
    inner: Arc<Mutex<GadgetsHubManagerInner>>,
    telemetry: SystemTelemetryHandle,
    media_smtc: SmtcMediaHandle,
    device_bridges: GadgetsDeviceBridgeHandle,
    lyrics_cache: LyricsRuntimeCache,
    dev_tasks: DevTaskManager,
    sleep_timer: Arc<Mutex<SleepTimerState>>,
    ai_telemetry: AiTelemetryHandle,
    server_ref: Arc<OnceLock<Weak<WebhookServerHandle>>>,
}

/// Código devolvido quando um comando de energia chega sem a permissão marcada no Painel.
const POWER_OPT_IN_REQUIRED: &str = "power_opt_in_required";

/// Indica se o atalho mexe na sessão ou energia do Windows e por isso exige a permissão.
fn shortcut_controls_power(sc: &GadgetsShortcutV1) -> bool {
    matches!(sc.action, GadgetsShortcutActionV1::Command)
        && matches!(
            sc.target.trim().to_ascii_lowercase().as_str(),
            "tokibi:lock-workstation" | "builtin:lock"
        )
}

impl EngineWebhookSink {
    /// Recusa comandos remotos de energia enquanto a permissão estiver desmarcada, avisando o aparelho.
    fn require_power_opt_in(&self) -> Result<(), &'static str> {
        {
            let mut guard = self.inner.lock().map_err(|_| "hub_lock_poisoned")?;
            if guard.engine.config().general.allow_power_opt_in {
                return Ok(());
            }
            guard.bump_sync_event(
                Some("Bloqueado: ative os controles de energia no Painel do PC"),
                false,
            );
        }
        if let Some(srv) = self.server_ref.get().and_then(|w| w.upgrade()) {
            srv.notify_state_changed();
        }
        Err(POWER_OPT_IN_REQUIRED)
    }

    /// Monta snapshot completo usando um status já lido do servidor HTTP/TLS evitando trava redundante.
    fn build_snapshot_with_status(
        &self,
        webhook_server: GadgetsWebhookServerStatusV1,
    ) -> GadgetsHubSnapshotV1 {
        let (prev_dev, ai_cfg, lyrics_on) = {
            let guard = match self.inner.lock() {
                Ok(g) => g,
                Err(poisoned) => poisoned.into_inner(),
            };
            (
                guard.cached_dev_metrics,
                guard.engine.config().general.ai.clone(),
                lyrics_lookup_enabled(guard.engine.config()),
            )
        };
        let smtc = self.media_smtc.current_snapshot();
        let mut signals = collect_live_signals(&self.app, false, prev_dev, Some(&smtc));
        let mut system = self.telemetry.current_snapshot();
        let bridges = self.device_bridges.current_status();
        let now_epoch = current_unix_epoch_seconds();
        let (_, hhmm) = current_local_date_and_time();
        let day_code = current_local_day_code();
        enrich_wave2_telemetry_and_signals(
            &self.app,
            &self.telemetry,
            &self.lyrics_cache,
            &self.dev_tasks,
            &self.sleep_timer,
            &self.ai_telemetry,
            &ai_cfg,
            lyrics_on,
            &webhook_server,
            now_epoch,
            &mut signals,
            &mut system,
            Some(&self.server_ref),
        );
        let mut guard = match self.inner.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        guard.apply_sync_fields(&mut signals);
        let masked_ref = guard.vault_summary.masked_reference.clone();
        let vault_ready = guard.vault_summary.vault_ready;
        let export_json = serialize_sanitized_export_json(guard.engine.config(), &masked_ref);
        let mut snap = guard.engine.snapshot(
            now_epoch,
            &hhmm,
            &day_code,
            masked_ref,
            vault_ready,
            signals,
            system,
            webhook_server,
            bridges,
            export_json,
        );
        snap.widget_dependencies = self.device_bridges.current_dependencies();
        snap.panel_widgets = guard.panel_widgets.views(snap.config.pages.iter(), &current_local_date_and_time().0);
        snap
    }
}

impl WebhookCommandSink for EngineWebhookSink {
    /// Serializa páginas `12×6`, sinais ao vivo, resumo de telemetria e metadados seguros para Android APK / iOS PWA sem jamais vazar atalhos privados ou tokens.
    fn state_snapshot_json(&self) -> Result<Value, &'static str> {
        let now_epoch = current_unix_epoch_seconds();
        let (prev_dev, ai_cfg, lyrics_on) = {
            let guard = self.inner.lock().map_err(|_| "hub_lock_poisoned")?;
            (
                guard.cached_dev_metrics,
                guard.engine.config().general.ai.clone(),
                lyrics_lookup_enabled(guard.engine.config()),
            )
        };
        let smtc = self.media_smtc.current_snapshot();
        let mut signals = collect_live_signals(&self.app, false, prev_dev, Some(&smtc));
        let mut system = self.telemetry.current_snapshot();
        let srv_status = self
            .server_ref
            .get()
            .and_then(|w| w.upgrade())
            .map(|s| s.current_status())
            .unwrap_or_default();
        enrich_wave2_telemetry_and_signals(
            &self.app,
            &self.telemetry,
            &self.lyrics_cache,
            &self.dev_tasks,
            &self.sleep_timer,
            &self.ai_telemetry,
            &ai_cfg,
            lyrics_on,
            &srv_status,
            now_epoch,
            &mut signals,
            &mut system,
            Some(&self.server_ref),
        );
        let (_, hhmm) = current_local_date_and_time();
        let day_code = current_local_day_code();

        let mut guard = self.inner.lock().map_err(|_| "hub_lock_poisoned")?;
        guard.engine.purge_expired_webhooks(now_epoch);
        guard.apply_sync_fields(&mut signals);
        let (_, anim, badge) =
            guard
                .engine
                .evaluate_live_tick(now_epoch, &signals, &system, &hhmm, &day_code);
        let mut live_signals_out = signals;
        live_signals_out.companion_anim = anim;
        live_signals_out.companion_badge = badge.to_owned();

        let cfg = guard.engine.config();
        let active_id = guard.engine.active_page_id().to_owned();
        let pages: Vec<Value> = cfg
            .pages
            .iter()
            .map(|p| {
                json!({
                    "id": p.id,
                    "name": p.name,
                    "icon": p.icon,
                    "shown": p.shown,
                    "companionMode": p.companion_mode,
                    "widgets": p.widgets,
                })
            })
            .collect();
        let shortcuts: Vec<Value> = cfg
            .shortcuts
            .iter()
            .map(|s| {
                json!({
                    "id": s.id,
                    "label": s.label,
                    "icon": s.icon,
                    "color": s.color,
                    "action": s.action,
                    "externalUrl": external_shortcut_url(s).is_ok(),
                    "toggle": s.toggle,
                    "active": s.active,
                    "longPressId": s.long_press_id,
                })
            })
            .collect();
        let safe_disks: Vec<Value> = system
            .disks
            .iter()
            .take(4)
            .map(|d| {
                json!({
                    "mount": d.mount,
                    "label": d.label,
                    "usedGbTenths": d.used_gb_tenths,
                    "totalGbTenths": d.total_gb_tenths,
                    "usedPercent": d.used_percent,
                })
            })
            .collect();
        // Expõe apenas nome do executável, ícone PNG sanitizado, memória, CPU agregado e instâncias (nunca PID, caminhos completos ou argumentos).
        let safe_processes: Vec<Value> = system
            .top_processes
            .iter()
            .take(24)
            .map(|p| {
                json!({
                    "name": p.name,
                    "memoryMb": p.memory_mb,
                    "cpuPercentTenths": p.cpu_percent_tenths,
                    "instanceCount": p.instance_count,
                    "iconDataUrl": sanitize_process_icon_data_url(p.icon_data_url.as_deref()),
                })
            })
            .collect();
        let mut sys_map = match json!({
            "collectorBackend": system.collector_backend,
            "cpuPercent": system.cpu_percent,
            "cpuHistory": system.cpu_history,
            "cpuBrand": system.cpu_brand,
            "cpuLogicalCores": system.cpu_logical_cores,
            "cpuTempC": system.cpu_temp_c,
            "gpuPercent": system.gpu_percent,
            "gpuHistory": system.gpu_history,
            "gpuName": system.gpu_name,
            "gpuVramUsedMb": system.gpu_vram_used_mb,
            "gpuVramTotalMb": system.gpu_vram_total_mb,
            "gpuSharedMb": system.gpu_shared_mb,
            "memoryUsedPercent": system.memory_used_percent,
            "memoryUsedMb": system.memory_used_mb,
            "memoryTotalMb": system.memory_total_mb,
            "memoryHistory": system.memory_history,
            "netRxKbps": system.net_rx_kbps,
            "netTxKbps": system.net_tx_kbps,
            "netHistoryKbps": system.net_history_kbps,
            "netAdapterName": system.net_adapter_name,
        }) {
            Value::Object(m) => m,
            _ => serde_json::Map::new(),
        };
        if let Value::Object(extra) = json!({
            "disks": safe_disks,
            "topProcesses": safe_processes,
            "pingHost": system.ping_host,
            "pingMs": system.ping_ms,
            "pingOk": system.ping_ok,
            "batteryPresent": system.battery_present,
            "batteryPercent": system.battery_percent,
            "batteryCharging": system.battery_charging,
            "deviceBatteries": system.device_batteries,
            "acOnline": system.ac_online,
            "idleSeconds": system.idle_seconds,
            "audioMasterVolume": system.audio.master_volume_percent,
            "audioMasterMuted": system.audio.master_muted,
            "audioMasterPeakPercent": system.audio.master_peak_percent,
            "audioLeftPeakPercent": system.audio.left_peak_percent,
            "audioRightPeakPercent": system.audio.right_peak_percent,
            "leftBalancePercent": system.audio.left_balance_percent,
            "rightBalancePercent": system.audio.right_balance_percent,
            "activeProfileId": system.audio.active_profile_id,
            "pushToTalkActive": system.audio.push_to_talk_active,
            "duckingEnabled": system.audio.ducking_enabled,
            "duckingLevelPercent": system.audio.ducking_level_percent,
            "duckingActive": system.audio.ducking_active,
            "appRoutingMode": system.audio.app_routing_mode,
            "appRoutingTargetKey": system.audio.app_routing_target_key,
            "audioPeakHistory": system.audio.peak_history,
            "audioOutputName": system.audio.default_output_name,
            "audioInputName": system.audio.default_input_name,
            "micAvailable": system.audio.mic_available,
            "micInUse": system.audio.mic_in_use,
            "micMuted": system.audio.mic_muted,
            "micVolumePercent": system.audio.mic_volume_percent,
            "micPeakPercent": system.audio.mic_peak_percent,
            "outputs": system.audio.outputs,
            "inputs": system.audio.inputs,
            "appSessions": system.audio.app_sessions,
            "displays": system.displays,
            "displayProfiles": system.display_profiles,
            "powerPlans": system.power_plans,
            "devTasks": system.dev_tasks,
            "uptimeSeconds": system.uptime_seconds,
        }) {
            sys_map.extend(extra);
        }
        let system_summary = Value::Object(sys_map);
        Ok(json!({
            "contract": GADGETS_HUB_CONTRACT_ID,
            "schemaVersion": GADGETS_HUB_SCHEMA_VERSION,
            "activePageId": active_id,
            "pages": pages,
            "panelWidgets": guard.panel_widgets.views(cfg.pages.iter().filter(|p| p.shown && p.id == active_id), &current_local_date_and_time().0),
            "panelClockNowMs": current_unix_epoch_millis(),
            "shortcuts": shortcuts,
            "display": cfg.general.display,
            "night": {
                "enabled": cfg.general.night_enabled,
                "start": cfg.general.night_start,
                "end": cfg.general.night_end,
            },
            "companion": cfg.general.companion,
            "weather": cfg.general.weather,
            "ai": cfg.general.ai,
            "liveSignals": live_signals_out,
            "systemSummary": system_summary,
            "webhooks": guard.engine.webhooks(),
            "notifications": guard.engine.notifications(),
            "rulesPausedUntilEpoch": guard.engine.rules_paused_until_epoch(),
            "rules": cfg.rules.iter().map(|r| json!({ "id": r.id, "name": r.name, "enabled": r.enabled })).collect::<Vec<_>>(),
            "paging": {
                "pendingPageId": guard.engine.pending_page_switch().map(|p| p.page_id.clone()),
                "pendingInSec": guard
                    .engine
                    .pending_page_switch()
                    .map(|p| (p.fire_at - now_epoch).max(0)),
                "holdRemainingSec": guard.engine.page_hold_remaining(now_epoch),
            },
        }))
    }

    /// Aplica `request` vindo de um Companion autenticado a um cartão publicado.
    fn apply_panel_widget(&self, request: PanelWidgetRequest) -> Result<(), &'static str> {
        if let Some(view) = apply_panel_widget_request(&self.inner, request, true)? {
            publish_routines(&self.app, &view);
        }
        if let Some(server) = self.server_ref.get().and_then(|w| w.upgrade()) {
            let snapshot = self.build_snapshot_with_status(server.current_status());
            emit_main_event(&self.app, GADGETS_HUB_STATE_EVENT, &snapshot);
        }
        Ok(())
    }

    fn apply_push(&self, item: GadgetsWebhookValueV1) -> Result<(), &'static str> {
        let mut guard = self.inner.lock().map_err(|_| "hub_lock_poisoned")?;
        guard.engine.record_webhook_value(item);
        guard.bump_sync_event(None, false);
        Ok(())
    }

    fn delete_push(&self, key: Option<&str>) -> Result<bool, &'static str> {
        let mut guard = self.inner.lock().map_err(|_| "hub_lock_poisoned")?;
        let changed = match key {
            Some(k) => guard.engine.delete_webhook_value(k),
            None => {
                guard.engine.clear_webhook_values();
                true
            }
        };
        guard.bump_sync_event(None, false);
        Ok(changed)
    }

    fn apply_notify(&self, item: GadgetsNotificationItemV1) -> Result<(), &'static str> {
        let mut guard = self.inner.lock().map_err(|_| "hub_lock_poisoned")?;
        let toast = format!("{}: {}", item.title, item.text);
        guard.engine.record_notification(item);
        guard.bump_sync_event(Some(&toast), false);
        Ok(())
    }

    fn apply_goto(&self, page_id: &str) -> Result<String, &'static str> {
        let mut guard = self.inner.lock().map_err(|_| "hub_lock_poisoned")?;
        let resolved = guard.engine.set_active_page(page_id)?;
        guard.bump_sync_event(None, false);
        Ok(resolved)
    }

    fn apply_touch(&self) -> Result<bool, &'static str> {
        let mut guard = self.inner.lock().map_err(|_| "hub_lock_poisoned")?;
        let cancelled = guard
            .engine
            .note_device_interaction(current_unix_epoch_seconds());
        if cancelled {
            guard.bump_sync_event(Some("Troca automática cancelada"), false);
        }
        Ok(cancelled)
    }

    fn apply_page_hold(&self) -> Result<Option<i64>, &'static str> {
        let mut guard = self.inner.lock().map_err(|_| "hub_lock_poisoned")?;
        let held = guard.engine.toggle_page_hold(current_unix_epoch_seconds());
        let toast = match held {
            Some(seconds) => format!("Página travada por {} min", seconds / 60),
            None if guard.engine.config().general.display.hold_max_min == 0 => {
                "Bloqueio desativado no Painel".to_owned()
            }
            None => "Página destravada".to_owned(),
        };
        guard.bump_sync_event(Some(&toast), false);
        Ok(held)
    }

    fn apply_shortcut(&self, shortcut_id: &str) -> Result<String, &'static str> {
        // A permissão é conferida antes do acionamento para não alternar o estado de uma tecla recusada.
        let needs_power = {
            let guard = self.inner.lock().map_err(|_| "hub_lock_poisoned")?;
            guard
                .engine
                .config()
                .shortcuts
                .iter()
                .any(|s| s.id == shortcut_id && shortcut_controls_power(s))
        };
        if needs_power {
            self.require_power_opt_in()?;
        }
        let sc = {
            let mut guard = self.inner.lock().map_err(|_| "hub_lock_poisoned")?;
            guard.engine.trigger_shortcut(shortcut_id)?
        };
        let exec_res = execute_shortcut_safely(
            &self.app,
            &self.telemetry,
            &self.media_smtc,
            &self.inner,
            &sc,
        );
        let toast = match &exec_res {
            Ok(detail) if !detail.is_empty() => format!("Atalho: {} · {detail}", sc.label),
            Ok(_) => format!("Atalho: {}", sc.label),
            Err(code) => format!("{} ({code})", sc.label),
        };
        if let Ok(mut guard) = self.inner.lock() {
            guard.bump_sync_event(Some(&toast), false);
        }
        exec_res.map(|_| sc.label)
    }

    fn apply_refresh(&self, _kind: &str) -> Result<(), &'static str> {
        let (prev_dev, ai_cfg) = {
            let guard = self.inner.lock().map_err(|_| "hub_lock_poisoned")?;
            (guard.cached_dev_metrics, guard.engine.config().general.ai.clone())
        };
        self.ai_telemetry.trigger_background_refresh(true, Some(ai_cfg));
        let smtc = self.media_smtc.current_snapshot();
        let mut signals = collect_live_signals(&self.app, true, prev_dev, Some(&smtc));
        let system = self.telemetry.current_snapshot();
        let now_epoch = current_unix_epoch_seconds();
        let (_, hhmm) = current_local_date_and_time();
        let day_code = current_local_day_code();
        let mut guard = self.inner.lock().map_err(|_| "hub_lock_poisoned")?;
        guard.cached_dev_metrics = (
            signals.dev_commits_today,
            signals.dev_waiting_agents,
            signals.dev_working_agents,
        );
        guard.bump_sync_event(None, false);
        guard.apply_sync_fields(&mut signals);
        guard
            .engine
            .refresh_rules(now_epoch, &signals, &system, &hhmm, &day_code);
        Ok(())
    }

    fn apply_media_control(
        &self,
        action: &str,
        position_sec: Option<u32>,
    ) -> Result<bool, &'static str> {
        let applied =
            control_desktop_or_smtc_media(&self.app, &self.media_smtc, action, position_sec)?;
        let toast = match action {
            "next" => "Próxima faixa",
            "prev" | "previous" => "Faixa anterior",
            "seek" => "Posição atualizada",
            _ => "Reproduzir / Pausar",
        };
        if let Ok(mut guard) = self.inner.lock() {
            guard.bump_sync_event(Some(toast), false);
        }
        Ok(applied)
    }

    fn apply_volume_control(&self, op: Option<&str>, level: Option<u8>) -> Result<bool, &'static str> {
        let (cmd, toast) = match op {
            Some("mute") => (
                GadgetsAudioControlCommandV1::MasterMute { muted: true },
                "Saída silenciada".to_owned(),
            ),
            Some("unmute") => (
                GadgetsAudioControlCommandV1::MasterMute { muted: false },
                "Saída ativa".to_owned(),
            ),
            Some("toggle") => {
                let cur_muted = self.telemetry.current_snapshot().audio.master_muted;
                let next_muted = !cur_muted;
                (
                    GadgetsAudioControlCommandV1::MasterMute { muted: next_muted },
                    if next_muted {
                        "Saída silenciada".to_owned()
                    } else {
                        "Saída ativa".to_owned()
                    },
                )
            }
            Some(_) => return Err("volume_invalid_op"),
            None => {
                let Some(pct) = level else {
                    return Err("volume_missing_param");
                };
                let clamped = pct.min(100);
                (
                    GadgetsAudioControlCommandV1::MasterVolume { percent: clamped },
                    format!("Volume PC: {clamped}%"),
                )
            }
        };
        self.telemetry.apply_audio_control(cmd)?;
        if let Ok(mut guard) = self.inner.lock() {
            guard.bump_sync_event(Some(&toast), false);
        }
        Ok(true)
    }

    fn apply_companion_interact(&self) -> Result<(), &'static str> {
        let mut guard = self.inner.lock().map_err(|_| "hub_lock_poisoned")?;
        guard.bump_sync_event(Some("Tokibi · Magia ao toque!"), true);
        Ok(())
    }

    fn apply_rules_pause(&self, paused: Option<bool>) -> Result<Option<i64>, &'static str> {
        let now_epoch = current_unix_epoch_seconds();
        let mut guard = self.inner.lock().map_err(|_| "hub_lock_poisoned")?;
        let next = paused.unwrap_or_else(|| guard.engine.rules_paused_until_epoch().is_none());
        guard.engine.set_rules_paused(next, now_epoch);
        let until = if next { Some(now_epoch + 3_600) } else { None };
        guard.bump_sync_event(
            Some(if next {
                "Troca automática pausada (1h)"
            } else {
                "Troca automática retomada"
            }),
            false,
        );
        Ok(until)
    }

    fn apply_audio_control(&self, cmd: GadgetsAudioControlCommandV1) -> Result<(), &'static str> {
        self.telemetry.apply_audio_control(cmd)?;
        if let Ok(mut guard) = self.inner.lock() {
            guard.bump_sync_event(None, false);
        }
        Ok(())
    }

    fn apply_display_brightness(&self, monitor_id: &str, percent: u8) -> Result<(), &'static str> {
        self.telemetry
            .apply_display_brightness(monitor_id, percent.min(100))?;
        let msg = format!("Brilho: {}%", percent.min(100));
        if let Ok(mut guard) = self.inner.lock() {
            guard.bump_sync_event(Some(&msg), false);
        }
        Ok(())
    }

    fn apply_power_plan(&self, plan_guid: &str) -> Result<(), &'static str> {
        self.require_power_opt_in()?;
        self.telemetry.apply_power_plan(plan_guid)?;
        if let Ok(mut guard) = self.inner.lock() {
            guard.bump_sync_event(Some("Plano de energia alterado"), false);
        }
        Ok(())
    }

    fn apply_deck_command(&self, cmd: GadgetsDeckCommandV1) -> Result<String, &'static str> {
        let label = execute_deck_command_with_deps(
            &self.app,
            &self.inner,
            &self.telemetry,
            &self.media_smtc,
            &self.dev_tasks,
            &self.sleep_timer,
            Some(&self.server_ref),
            cmd,
        )?;
        if let Ok(mut guard) = self.inner.lock() {
            guard.bump_sync_event(Some(&label), false);
        }
        Ok(label)
    }

    fn apply_weather_refresh(&self) -> Result<(), &'static str> {
        let Some(weather) = self.app.try_state::<WeatherRuntimeManager>() else {
            return Err("weather_state_unavailable");
        };
        let _ = weather.refresh_weather_from_hub(&self.app)?;
        if let Ok(mut guard) = self.inner.lock() {
            guard.bump_sync_event(Some("Atualizando previsão do tempo"), false);
        }
        Ok(())
    }

    fn apply_weather_search(&self, query: &str) -> Result<Value, &'static str> {
        let sanitized = sanitize_city_query(query)?;
        let candidates = fetch_geocoding_candidates(&sanitized)?;
        Ok(json!({ "ok": true, "candidates": candidates }))
    }

    fn apply_weather_select(
        &self,
        mode: &str,
        city: Option<WeatherCityCandidate>,
    ) -> Result<(), &'static str> {
        let Some(weather) = self.app.try_state::<WeatherRuntimeManager>() else {
            return Err("weather_state_unavailable");
        };
        let target_mode = match mode {
            "auto" => WeatherLocationMode::Auto,
            "manual" => WeatherLocationMode::Manual,
            _ => return Err("weather_location_mode_invalid"),
        };
        let (unit, model) = weather.current_unit_and_model();
        let city_label = city
            .as_ref()
            .map(|c| sanitize_plain_text(&c.name, 40))
            .unwrap_or_default();
        let _ = weather.apply_preferences_update(
            &self.app,
            &WeatherPreferencesUpdateV1 {
                mode: target_mode,
                city,
                temperature_unit: unit,
                forecast_model: model,
                refresh_now: true,
            },
            true,
        )?;
        if let Ok(mut guard) = self.inner.lock() {
            let toast = if target_mode == WeatherLocationMode::Auto || city_label.is_empty() {
                "Clima em detecção automática".to_owned()
            } else {
                format!("Clima em {city_label}")
            };
            guard.bump_sync_event(Some(&toast), false);
        }
        Ok(())
    }

    fn verify_bearer_token(&self, candidate: &str) -> Result<bool, &'static str> {
        verify_webhook_bearer_constant_time(candidate)
    }

    fn verify_ai_hook_token(&self, candidate: &str) -> bool {
        self.ai_telemetry.verify_hook_token(candidate)
    }

    fn apply_ai_hook_event(&self, raw_body: &[u8]) -> Result<(), &'static str> {
        self.ai_telemetry.ingest_hook_event(raw_body)
    }

    fn apply_ai_permission_request(
        &self,
        raw_body: &[u8],
        peer_gone: &dyn Fn() -> bool,
    ) -> Result<Value, &'static str> {
        self.ai_telemetry.handle_permission_request(raw_body, peer_gone)
    }

    fn apply_ai_refresh(&self) -> Result<(), &'static str> {
        let ai_cfg = {
            let guard = self.inner.lock().map_err(|_| "hub_lock_poisoned")?;
            guard.engine.config().general.ai.clone()
        };
        self.ai_telemetry.trigger_background_refresh(true, Some(ai_cfg));
        Ok(())
    }

    fn on_status_changed(&self, accepted: bool) {
        if !accepted {
            return;
        }
        if let Some(weak_srv) = self.server_ref.get() {
            if let Some(srv) = weak_srv.upgrade() {
                let snap = self.build_snapshot_with_status(srv.current_status());
                emit_main_event(&self.app, GADGETS_HUB_STATE_EVENT, &snap);
            }
        }
    }
}

/// Conteúdo interno sincronizado pelo mutex de `GadgetsHubRuntimeManager`.
struct GadgetsHubManagerInner {
    /// Sessão Pomodoro única, serializada com as operações do Painel.
    focus: PanelFocus,
    /// Página da placa escolhida por último no app (vazio = a primeira).
    board_page_id: String,
    /// Núcleo de regras puras e validações em `tokibi-core`.
    engine: GadgetsHubEngine,
    /// Estado dos cartões e das tarefas locais, fora do arquivo de layout exportado.
    panel_widgets: PanelStore,
    /// Caminho fixo resolvido no backend em `AppLocalData` (`None` se diretório indisponível).
    storage_path: Option<PathBuf>,
    /// Logger operacional local (nunca grava tokens, URLs completas ou conteúdo livre).
    diagnostics: OperationalLogger,
    /// Última leitura segura do estado de máscara do Cofre Windows.
    vault_summary: VaultTokenSummary,
    /// Sequenciador monotônico local para testes simulados determinísticos.
    test_seq: u64,
    /// Últimos contadores do `DevPanel` reaproveitados nos ticks leves de 2s sem reexecutar `git.exe`.
    cached_dev_metrics: (u32, u32, u32),
    /// Contador monotônico de revisões sincronizadas compartilhado entre Preview Desktop e Mobile.
    state_revision: u64,
    /// Instante UNIX (ms) até quando o Companion exibe reação `"cast"` sincronizada.
    companion_burst_until_epoch_ms: i64,
    /// Sequencial do último toast sincronizado entre Preview Desktop e Mobile.
    sync_toast_seq: u64,
    /// Texto curto sanitizado do último toast sincronizado.
    sync_toast_text: String,
}

impl GadgetsHubManagerInner {
    /// Grava os campos de sincronização em tempo real diretamente no snapshot `GadgetsLiveSignalsV1`.
    fn apply_sync_fields(&self, signals: &mut GadgetsLiveSignalsV1) {
        signals.state_revision = self.state_revision;
        signals.companion_burst_until_epoch_ms = self.companion_burst_until_epoch_ms;
        signals.sync_toast_seq = self.sync_toast_seq;
        signals.sync_toast_text = self.sync_toast_text.clone();
        self.focus.fill_signals(signals, current_unix_epoch_seconds());
    }

    /// Incrementa revisão sincronizada e atualiza opcionalmente toast ou reação do Companion.
    fn bump_sync_event(&mut self, toast: Option<&str>, trigger_burst: bool) {
        self.state_revision = self.state_revision.saturating_add(1);
        if trigger_burst {
            self.companion_burst_until_epoch_ms =
                current_unix_epoch_millis().saturating_add(2_600);
        }
        if let Some(msg) = toast {
            let clean = sanitize_plain_text(msg, 72);
            if !clean.is_empty() {
                self.sync_toast_seq = self.sync_toast_seq.saturating_add(1);
                self.sync_toast_text = clean;
            }
        }
    }
}

impl GadgetsHubRuntimeManager {
    /// Executa, a pedido de um widget, um atalho já cadastrado no Painel.
    ///
    /// Só aceita atalhos de programa ou link, sem alternância: comandos de energia, áudio, macros e
    /// rotas internas ficam de fora, e o widget nunca informa caminho ou endereço, só o `id`.
    ///
    /// # Parâmetros
    /// - `app`: aplicação Tauri usada pelas rotas internas dos atalhos.
    /// - `shortcut_id`: identificador do atalho, já validado pelo comando.
    ///
    /// # Retorno
    /// O rótulo do atalho executado, ou um código de erro fechado.
    pub(crate) fn run_widget_shortcut(&self, app: &AppHandle, shortcut_id: &str) -> Result<String, &'static str> {
        let sc = {
            let mut guard = self.inner.lock().map_err(|_| "hub_lock_poisoned")?;
            let allowed = guard.engine.config().shortcuts.iter().any(|candidate| {
                candidate.id == shortcut_id
                    && !candidate.toggle
                    && matches!(candidate.action, GadgetsShortcutActionV1::Program | GadgetsShortcutActionV1::Url)
            });
            if !allowed {
                return Err("shortcut_not_allowed_for_widgets");
            }
            guard.engine.trigger_shortcut(shortcut_id)?
        };
        // A execução fica fora do bloqueio porque algumas rotas internas voltam a pedir o estado do Hub.
        execute_shortcut_safely(app, &self.telemetry, &self.media_smtc, &self.inner, &sc)?;
        Ok(sc.label)
    }

    /// Lê somente os campos de telemetria usados pelos Notches.
    pub(crate) fn notch_metrics(&self) -> Option<crate::top_notch::WidgetMetrics> {
        self.telemetry.notch_metrics()
    }

    /// Lê somente cotas do Claude, PRs do GitHub e discos para os widgets da barra e da área de trabalho.
    /// Usa o cache do coletor de IA (que renova sozinho quando vence) e a última amostra de telemetria;
    /// não devolve configuração, sessões, caminhos nem tokens.
    pub(crate) fn widget_glance(&self) -> crate::top_notch::WidgetGlance {
        let ai_cfg = {
            let guard = match self.inner.lock() {
                Ok(g) => g,
                Err(poisoned) => poisoned.into_inner(),
            };
            guard.engine.config().general.ai.clone()
        };
        let ai = self.ai_telemetry.current_snapshot(&ai_cfg);
        crate::top_notch::WidgetGlance::build(&ai.quotas, &ai.github, self.telemetry.notch_disks())
    }

    /// Diz se o monitoramento do GitHub está ligado em Geral › IA & Hooks (o widget de contribuições só consulta com ele ligado).
    pub(crate) fn github_monitoring_enabled(&self) -> bool {
        let guard = match self.inner.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        guard.engine.config().general.ai.github_enabled
    }

    /// Carrega configurações salvas em `hub-config-v1.json`, consulta referência mascarada do Cofre e registra no Tauri.
    ///
    /// # Parâmetros
    /// - `app`: aplicação Tauri em setup usada para registrar o estado gerenciado (entrada/efeito).
    /// - `local_data_dir`: diretório local de dados da aplicação resolvido pelo runtime (entrada).
    /// - `diagnostics`: logger operacional já inicializado na inicialização do app (entrada).
    pub(crate) fn install(
        app: &tauri::App,
        local_data_dir: Option<&Path>,
        diagnostics: OperationalLogger,
    ) -> Result<(), String> {
        let storage_path = local_data_dir.map(|dir| dir.join(GADGETS_HUB_STORAGE_FILE_NAME));
        let (persisted, load_error) = match storage_path.as_deref() {
            Some(path) => match read_persisted_gadgets_config(path) {
                Ok(data) => (data, None),
                Err(code) => (None, Some(code)),
            },
            None => (None, None),
        };

        if let Some(error_code) = load_error {
            let op_id = OperationalLogger::new_operation_id();
            let _recorded = diagnostics.record(LogEvent {
                component: "gadgets_hub",
                event: "gadgets_hub.persistence.load",
                severity: LogSeverity::Warn,
                operation_id: &op_id,
                stage: "startup",
                outcome: "fallback_default",
                error_code: Some(error_code),
                provider_id: None,
                platform_code: None,
                duration_ms: None,
            });
        }

        let vault_summary = ensure_webhook_token_summary();
        let (persisted, migrated_calendar_seed) = match persisted {
            Some(mut cfg) if cfg.general.seeded_defaults_rev < 1 => {
                cfg.general.seeded_defaults_rev = 1;
                if !cfg.pages.iter().any(|p| p.id == "calendar") && cfg.pages.len() < GADGETS_MAX_PAGES {
                    if let Some(cal_page) = default_gadgets_config().pages.into_iter().find(|p| p.id == "calendar") {
                        let insert_idx = cfg
                            .pages
                            .iter()
                            .position(|p| p.id == "music")
                            .map(|idx| idx + 1)
                            .unwrap_or(cfg.pages.len());
                        cfg.pages.insert(insert_idx, cal_page);
                    }
                }
                (Some(cfg), true)
            }
            other => (other, false),
        };
        let should_seed = persisted.is_none() || migrated_calendar_seed;
        let mut engine = GadgetsHubEngine::from_persisted(persisted);
        if let Some(weather) = app.try_state::<WeatherRuntimeManager>() {
            engine.set_weather_config(&weather.current_preferences_for_hub());
        }
        if should_seed {
            if let Some(path) = storage_path.as_deref() {
                let _ = write_persisted_gadgets_config(path, engine.config());
            }
        }

        let inner = Arc::new(Mutex::new(GadgetsHubManagerInner {
            engine,
            panel_widgets: PanelStore::load(local_data_dir.map(|dir| dir.join("panel-widgets-v1.json"))),
            focus: PanelFocus::default(),
            storage_path,
            diagnostics: diagnostics.clone(),
            vault_summary,
            test_seq: 0,
            cached_dev_metrics: (0, 0, 0),
            board_page_id: String::new(),
            state_revision: 1,
            companion_burst_until_epoch_ms: 0,
            sync_toast_seq: 0,
            sync_toast_text: String::new(),
        }));

        let media_slot: Arc<OnceLock<SmtcMediaHandle>> = Arc::new(OnceLock::new());
        let server_ref: Arc<OnceLock<Weak<WebhookServerHandle>>> = Arc::new(OnceLock::new());
        let tel_slot: Arc<OnceLock<SystemTelemetryHandle>> = Arc::new(OnceLock::new());
        let lyrics_cache = LyricsRuntimeCache::new();
        let dev_tasks = DevTaskManager::new();
        let sleep_timer = Arc::new(Mutex::new(SleepTimerState::default()));
        let initial_ai_cfg = {
            let guard = match inner.lock() {
                Ok(g) => g,
                Err(p) => p.into_inner(),
            };
            guard.engine.config().general.ai.clone()
        };
        let ai_telemetry =
            AiTelemetryHandle::open(local_data_dir, diagnostics.clone(), &initial_ai_cfg);

        let app_handle = app.handle().clone();
        let inner_for_tick = Arc::clone(&inner);
        let media_for_tick = Arc::clone(&media_slot);
        let server_for_tick = Arc::clone(&server_ref);
        let tel_for_tick = Arc::clone(&tel_slot);
        let lyrics_for_tick = lyrics_cache.clone();
        let tasks_for_tick = dev_tasks.clone();
        let sleep_for_tick = Arc::clone(&sleep_timer);
        let ai_for_tick = ai_telemetry.clone();
        let diagnostics_for_server = diagnostics.clone();
        let diagnostics_for_tick = diagnostics_for_server.clone();
        let last_tick_media_sig = Mutex::new(String::new());
        let telemetry = SystemTelemetryHandle::start(diagnostics, move |sample| {
            let (_, hhmm) = current_local_date_and_time();
            let day_code = current_local_day_code();
            let now_epoch = current_unix_epoch_seconds();
            let (cached_dev, ai_cfg, lyrics_on) = {
                let guard = match inner_for_tick.lock() {
                    Ok(g) => g,
                    Err(poisoned) => poisoned.into_inner(),
                };
                (
                guard.cached_dev_metrics,
                guard.engine.config().general.ai.clone(),
                lyrics_lookup_enabled(guard.engine.config()),
            )
            };
            let smtc_snap = media_for_tick.get().map(SmtcMediaHandle::current_snapshot);
            let mut signals = collect_live_signals(&app_handle, false, cached_dev, smtc_snap.as_ref());
            let mut enriched_sample = sample.clone();
            if let Some(tel_h) = tel_for_tick.get() {
                let srv_st = server_for_tick
                    .get()
                    .and_then(|w| w.upgrade())
                    .map(|s| s.current_status())
                    .unwrap_or_default();
                enrich_wave2_telemetry_and_signals(
                    &app_handle,
                    tel_h,
                    &lyrics_for_tick,
                    &tasks_for_tick,
                    &sleep_for_tick,
                    &ai_for_tick,
                    &ai_cfg,
                    lyrics_on,
                    &srv_st,
                    now_epoch,
                    &mut signals,
                    &mut enriched_sample,
                    Some(&server_for_tick),
                );
            }
            let cur_media_sig = format!(
                "{:?}|{}|{}|{}|{}|{}",
                signals.music_source,
                signals.music_playing,
                signals.music_provider,
                signals.music_title,
                signals.music_artist,
                signals.music_pos_sec.unwrap_or(0) / 3,
            );
            let media_changed = if let Ok(mut prev) = last_tick_media_sig.lock() {
                if *prev != cur_media_sig {
                    *prev = cur_media_sig;
                    true
                } else {
                    false
                }
            } else {
                false
            };
            let tick_payload = {
                let mut guard = match inner_for_tick.lock() {
                    Ok(g) => g,
                    Err(poisoned) => poisoned.into_inner(),
                };
                if media_changed {
                    guard.bump_sync_event(None, false);
                }
                guard.apply_sync_fields(&mut signals);
                let (active_rule_ids, anim, badge) = guard.engine.evaluate_live_tick(
                    now_epoch,
                    &signals,
                    &enriched_sample,
                    &hhmm,
                    &day_code,
                );
                signals.companion_anim = anim;
                signals.companion_badge = badge.to_owned();
                GadgetsTelemetryTickEventV1 {
                    contract: GADGETS_HUB_CONTRACT_ID.to_owned(),
                    schema_version: GADGETS_HUB_SCHEMA_VERSION,
                    system: enriched_sample,
                    active_rule_ids,
                    companion_anim: anim,
                    companion_badge: badge.to_owned(),
                    active_page_id: guard.engine.active_page_id().to_owned(),
                    live_signals: Some(signals),
                }
            };
            emit_main_event(&app_handle, GADGETS_TELEMETRY_EVENT, &tick_payload);
            if media_changed {
                if let Some(signals) = tick_payload.live_signals.as_ref() {
                    publish_media_playback_to_surfaces(
                        &app_handle,
                        media_playback_state_from_signals(signals),
                        &diagnostics_for_tick,
                    );
                }
                if let Some(weak_srv) = server_for_tick.get() {
                    if let Some(srv) = weak_srv.upgrade() {
                        srv.notify_state_changed();
                    }
                }
            }
        });
        let _ = tel_slot.set(telemetry.clone());

        let (initial_target, initial_ping_host, initial_adapters) = {
            let guard = match inner.lock() {
                Ok(g) => g,
                Err(poisoned) => poisoned.into_inner(),
            };
            let gen_cfg = &guard.engine.config().general;
            let loop_port = gen_cfg.webhook_port.clamp(1024, u16::MAX - 1);
            (
                WebhookListenerTarget {
                    loopback_port: loop_port,
                    lan_enabled: gen_cfg.webhook_lan_enabled,
                    lan_port: loop_port.saturating_add(1),
                    persist_tls_key_in_vault: true,
                },
                gen_cfg.ping.host.clone(),
                gen_cfg.ping.selected_adapters.clone(),
            )
        };
        telemetry.apply_network_monitoring_config(&initial_ping_host, &initial_adapters);

        let device_bridges = GadgetsDeviceBridgeHandle::new(diagnostics_for_server.clone());
        let app_for_smtc = app.handle().clone();
        let inner_for_smtc = Arc::clone(&inner);
        let tel_for_smtc = telemetry.clone();
        let bridges_for_smtc = device_bridges.clone();
        let server_for_smtc = Arc::clone(&server_ref);
        let lyrics_for_smtc = lyrics_cache.clone();
        let tasks_for_smtc = dev_tasks.clone();
        let sleep_for_smtc = Arc::clone(&sleep_timer);
        let ai_for_smtc = ai_telemetry.clone();
        let diagnostics_for_smtc = diagnostics_for_server.clone();
        let media_smtc = SmtcMediaHandle::start(diagnostics_for_server.clone(), move |smtc_snap| {
            let (_, hhmm) = current_local_date_and_time();
            let day_code = current_local_day_code();
            let now_epoch = current_unix_epoch_seconds();
            let (cached_dev, ai_cfg, lyrics_on) = {
                let guard = match inner_for_smtc.lock() {
                    Ok(g) => g,
                    Err(poisoned) => poisoned.into_inner(),
                };
                (
                guard.cached_dev_metrics,
                guard.engine.config().general.ai.clone(),
                lyrics_lookup_enabled(guard.engine.config()),
            )
            };
            let mut signals = collect_live_signals(&app_for_smtc, false, cached_dev, Some(smtc_snap));
            let mut system = tel_for_smtc.current_snapshot();
            let bridges = bridges_for_smtc.current_status();
            let webhook_status = server_for_smtc
                .get()
                .and_then(|w| w.upgrade())
                .map(|s| s.current_status())
                .unwrap_or_default();
            enrich_wave2_telemetry_and_signals(
                &app_for_smtc,
                &tel_for_smtc,
                &lyrics_for_smtc,
                &tasks_for_smtc,
                &sleep_for_smtc,
                &ai_for_smtc,
                &ai_cfg,
                lyrics_on,
                &webhook_status,
                now_epoch,
                &mut signals,
                &mut system,
                Some(&server_for_smtc),
            );

            let (tick_payload, full_snap) = {
                let mut guard = match inner_for_smtc.lock() {
                    Ok(g) => g,
                    Err(poisoned) => poisoned.into_inner(),
                };
                guard.bump_sync_event(None, false);
                guard.apply_sync_fields(&mut signals);
                let (active_rule_ids, anim, badge) = guard.engine.evaluate_live_tick(
                    now_epoch,
                    &signals,
                    &system,
                    &hhmm,
                    &day_code,
                );
                let mut tick_signals = signals.clone();
                tick_signals.companion_anim = anim;
                tick_signals.companion_badge = badge.to_owned();
                let tick_ev = GadgetsTelemetryTickEventV1 {
                    contract: GADGETS_HUB_CONTRACT_ID.to_owned(),
                    schema_version: GADGETS_HUB_SCHEMA_VERSION,
                    system: system.clone(),
                    active_rule_ids,
                    companion_anim: anim,
                    companion_badge: badge.to_owned(),
                    active_page_id: guard.engine.active_page_id().to_owned(),
                    live_signals: Some(tick_signals),
                };
                let masked_ref = guard.vault_summary.masked_reference.clone();
                let vault_ready = guard.vault_summary.vault_ready;
                let export_json = serialize_sanitized_export_json(guard.engine.config(), &masked_ref);
                let mut full = guard.engine.snapshot(
                    now_epoch,
                    &hhmm,
                    &day_code,
                    masked_ref,
                    vault_ready,
                    signals,
                    system,
                    webhook_status,
                    bridges,
                    export_json,
                );
                full.widget_dependencies = bridges_for_smtc.current_dependencies();
                full.panel_widgets = guard.panel_widgets.views(full.config.pages.iter(), &current_local_date_and_time().0);
                (tick_ev, full)
            };

            emit_main_event(&app_for_smtc, GADGETS_TELEMETRY_EVENT, &tick_payload);
            emit_main_event(&app_for_smtc, GADGETS_HUB_STATE_EVENT, &full_snap);
            publish_media_playback_to_surfaces(
                &app_for_smtc,
                media_playback_state_from_signals(&full_snap.live_signals),
                &diagnostics_for_smtc,
            );
            if let Some(weak_srv) = server_for_smtc.get() {
                if let Some(srv) = weak_srv.upgrade() {
                    srv.notify_state_changed();
                }
            }
        });
        let _ = media_slot.set(media_smtc.clone());

        let webhook_sink = Arc::new(EngineWebhookSink {
            app: app.handle().clone(),
            inner: Arc::clone(&inner),
            telemetry: telemetry.clone(),
            media_smtc: media_smtc.clone(),
            device_bridges: device_bridges.clone(),
            lyrics_cache: lyrics_cache.clone(),
            dev_tasks: dev_tasks.clone(),
            sleep_timer: Arc::clone(&sleep_timer),
            ai_telemetry: ai_telemetry.clone(),
            server_ref: Arc::clone(&server_ref),
        });
        let webhook_server = WebhookServerHandle::start(
            initial_target,
            webhook_sink,
            diagnostics_for_server,
        );
        let _ = server_ref.set(Arc::downgrade(&webhook_server));
        ai_telemetry.sync_loopback_port(webhook_server.current_status().loopback_port);
        let app_for_ai = app.handle().clone();
        ai_telemetry.set_on_change(move || {
            if let Some(mgr) = app_for_ai.try_state::<GadgetsHubRuntimeManager>() {
                let snap = mgr.build_snapshot(&app_for_ai);
                emit_main_event(&app_for_ai, GADGETS_HUB_STATE_EVENT, &snap);
                mgr.webhook_server.notify_state_changed();
            }
        });

        let manager = Self {
            inner,
            telemetry,
            media_smtc,
            webhook_server,
            device_bridges,
            lyrics_cache,
            dev_tasks,
            sleep_timer,
            ai_telemetry,
        };

        if !app.manage(manager) {
            return Err("gadgets_hub_manager_registration_failed".to_owned());
        }
        spawn_deck_autopush(app.handle().clone());
        spawn_paging_ticker(app.handle().clone());
        // Leitor local do OpenBot (só leitura, desligado por padrão): só age com a opção ligada.
        crate::openbot_adapter::spawn_openbot_adapter();
        Ok(())
    }

    /// Atualiza `general.weather` com os dados sincronizados pelo `WeatherRuntimeManager` e retransmite o snapshot do Hub.
    ///
    /// # Parâmetros
    /// - `app`: handle Tauri utilizado para montar e emitir `tokibi-gadgets-hub-state` sem reentrar no motor de Clima (entrada).
    /// - `wsnap`: último snapshot consolidado vindo do Open-Meteo ou da escolha do usuário (entrada).
    pub(crate) fn sync_weather_snapshot(&self, app: &AppHandle, wsnap: &WeatherSnapshot) {
        let next_cfg = {
            let mut guard = match self.inner.lock() {
                Ok(g) => g,
                Err(poisoned) => poisoned.into_inner(),
            };
            let current = guard.engine.config().general.weather.clone();
            let loc = wsnap.location.as_ref();
            let next = GadgetsWeatherConfigV1 {
                mode: match loc.map(|l| l.mode) {
                    Some(WeatherLocationMode::Manual) => "manual".to_owned(),
                    Some(WeatherLocationMode::Auto) => "auto".to_owned(),
                    None => current.mode.clone(),
                },
                city: loc
                    .map(|l| l.name.clone())
                    .filter(|s| !s.is_empty())
                    .unwrap_or_else(|| current.city.clone()),
                region: loc.map(|l| l.region.clone()).unwrap_or_else(|| current.region.clone()),
                country_code: loc
                    .map(|l| l.country_code.clone())
                    .filter(|s| !s.is_empty())
                    .unwrap_or_else(|| current.country_code.clone()),
                latitude: loc.map(|l| l.latitude).unwrap_or(current.latitude),
                longitude: loc.map(|l| l.longitude).unwrap_or(current.longitude),
                temperature_unit: temperature_unit_to_str(wsnap.temperature_unit).to_owned(),
                forecast_model: forecast_model_to_str(wsnap.forecast_model).to_owned(),
            };
            if next != current {
                guard.engine.set_weather_config(&next);
                if let Some(path) = guard.storage_path.as_deref() {
                    let _ = write_persisted_gadgets_config(path, guard.engine.config());
                }
            }
            next
        };
        let _ = next_cfg;
        let updated = self.build_snapshot(app);
        emit_main_event(app, GADGETS_HUB_STATE_EVENT, &updated);
        let _ = self.webhook_server.notify_state_changed();
    }

    /// Reconcilia os servidores HTTP loopback e HTTPS LAN com a configuração corrente do Hub.
    fn reconfigure_webhook_listeners(&self) {
        let target = {
            let guard = match self.inner.lock() {
                Ok(g) => g,
                Err(poisoned) => poisoned.into_inner(),
            };
            let gen_cfg = &guard.engine.config().general;
            let loop_port = gen_cfg.webhook_port.clamp(1024, u16::MAX - 1);
            WebhookListenerTarget {
                loopback_port: loop_port,
                lan_enabled: gen_cfg.webhook_lan_enabled,
                lan_port: loop_port.saturating_add(1),
                persist_tls_key_in_vault: true,
            }
        };
        self.webhook_server.reconfigure(target);
        self.ai_telemetry
            .sync_loopback_port(self.webhook_server.current_status().loopback_port);
    }

    /// Atualiza alvo de Ping e seleção de adaptadores no coletor nativo de rede Windows.
    fn reconfigure_network_monitoring(&self) {
        let (ping_host, selected_adapters) = {
            let guard = match self.inner.lock() {
                Ok(g) => g,
                Err(poisoned) => poisoned.into_inner(),
            };
            let ping = &guard.engine.config().general.ping;
            (ping.host.clone(), ping.selected_adapters.clone())
        };
        self.telemetry
            .apply_network_monitoring_config(&ping_host, &selected_adapters);
    }

    /// Persiste a configuração validada e encerra coletor Windows, SMTC e listeners HTTP/TLS ao sair do app.
    pub(crate) fn shutdown(&self) {
        self.webhook_server.shutdown();
        cancel_sleep_timer(&self.telemetry, &self.sleep_timer);
        self.media_smtc.shutdown();
        self.telemetry.shutdown();
        let guard = match self.inner.lock() {
            Ok(guard) => guard,
            Err(poisoned) => poisoned.into_inner(),
        };
        if let Some(path) = guard.storage_path.as_deref() {
            let _ = write_persisted_gadgets_config(path, guard.engine.config());
        }
    }

    /// Constrói o snapshot completo combinando estado do Hub, sinais dos motores Tokibi e telemetria Windows.
    fn build_snapshot(&self, app: &AppHandle) -> GadgetsHubSnapshotV1 {
        let (prev_dev, ai_cfg, lyrics_on) = {
            let guard = match self.inner.lock() {
                Ok(g) => g,
                Err(poisoned) => poisoned.into_inner(),
            };
            (
                guard.cached_dev_metrics,
                guard.engine.config().general.ai.clone(),
                lyrics_lookup_enabled(guard.engine.config()),
            )
        };
        let smtc = self.media_smtc.current_snapshot();
        let mut signals = collect_live_signals(app, true, prev_dev, Some(&smtc));
        let mut system = self.telemetry.current_snapshot();
        let webhook_status = self.webhook_server.current_status();
        let bridges = self.device_bridges.current_status();
        let now_epoch = current_unix_epoch_seconds();
        let (_, hhmm) = current_local_date_and_time();
        let day_code = current_local_day_code();
        enrich_wave2_telemetry_and_signals(
            app,
            &self.telemetry,
            &self.lyrics_cache,
            &self.dev_tasks,
            &self.sleep_timer,
            &self.ai_telemetry,
            &ai_cfg,
            lyrics_on,
            &webhook_status,
            now_epoch,
            &mut signals,
            &mut system,
            None,
        );
        let mut guard = match self.inner.lock() {
            Ok(guard) => guard,
            Err(poisoned) => poisoned.into_inner(),
        };
        guard.cached_dev_metrics = (
            signals.dev_commits_today,
            signals.dev_waiting_agents,
            signals.dev_working_agents,
        );
        guard.apply_sync_fields(&mut signals);
        let masked_ref = guard.vault_summary.masked_reference.clone();
        let vault_ready = guard.vault_summary.vault_ready;
        let export_json = serialize_sanitized_export_json(
            guard.engine.config(),
            &masked_ref,
        );
        let mut snap = guard.engine.snapshot(
            now_epoch,
            &hhmm,
            &day_code,
            masked_ref,
            vault_ready,
            signals,
            system,
            webhook_status,
            bridges,
            export_json,
        );
        snap.widget_dependencies = self.device_bridges.current_dependencies();
        snap.panel_widgets = guard.panel_widgets.views(snap.config.pages.iter(), &current_local_date_and_time().0);
        snap
    }

    /// Executa uma mutação atômica dentro do motor, persiste em disco quando solicitada e emite evento Tauri.
    fn mutate_and_broadcast<F>(
        &self,
        app: &AppHandle,
        event_name: &'static str,
        persist_disk: bool,
        mutator: F,
    ) -> Result<GadgetsHubSnapshotV1, String>
    where
        F: FnOnce(&mut GadgetsHubManagerInner) -> Result<(), &'static str>,
    {
        let op_id = OperationalLogger::new_operation_id();
        let (prev_dev, ai_cfg, lyrics_on) = {
            let guard = match self.inner.lock() {
                Ok(g) => g,
                Err(poisoned) => poisoned.into_inner(),
            };
            (
                guard.cached_dev_metrics,
                guard.engine.config().general.ai.clone(),
                lyrics_lookup_enabled(guard.engine.config()),
            )
        };
        let smtc = self.media_smtc.current_snapshot();
        let mut signals = collect_live_signals(app, false, prev_dev, Some(&smtc));
        let mut system = self.telemetry.current_snapshot();
        let webhook_status = self.webhook_server.current_status();
        let bridges = self.device_bridges.current_status();
        let now_epoch = current_unix_epoch_seconds();
        let (_, hhmm) = current_local_date_and_time();
        let day_code = current_local_day_code();
        enrich_wave2_telemetry_and_signals(
            app,
            &self.telemetry,
            &self.lyrics_cache,
            &self.dev_tasks,
            &self.sleep_timer,
            &self.ai_telemetry,
            &ai_cfg,
            lyrics_on,
            &webhook_status,
            now_epoch,
            &mut signals,
            &mut system,
            None,
        );
        let snapshot = {
            let mut guard = match self.inner.lock() {
                Ok(guard) => guard,
                Err(poisoned) => poisoned.into_inner(),
            };
            if let Err(err_code) = mutator(&mut guard) {
                let _recorded = guard.diagnostics.record(LogEvent {
                    component: "gadgets_hub",
                    event: event_name,
                    severity: LogSeverity::Warn,
                    operation_id: &op_id,
                    stage: "validate",
                    outcome: "rejected",
                    error_code: Some(err_code),
                    provider_id: None,
                    platform_code: None,
                    duration_ms: None,
                });
                return Err(err_code.to_owned());
            }

            if persist_disk {
                if let Some(path) = guard.storage_path.as_deref() {
                    if let Err(io_err) = write_persisted_gadgets_config(path, guard.engine.config())
                    {
                        let _recorded = guard.diagnostics.record(LogEvent {
                            component: "gadgets_hub",
                            event: event_name,
                            severity: LogSeverity::Error,
                            operation_id: &op_id,
                            stage: "persist",
                            outcome: "failed",
                            error_code: Some(io_err),
                            provider_id: None,
                            platform_code: None,
                            duration_ms: None,
                        });
                        return Err(io_err.to_owned());
                    }
                }
            }

            guard.bump_sync_event(None, false);
            guard.apply_sync_fields(&mut signals);
            let masked_ref = guard.vault_summary.masked_reference.clone();
            let vault_ready = guard.vault_summary.vault_ready;
            let export_json = serialize_sanitized_export_json(
                guard.engine.config(),
                &masked_ref,
            );
            let mut snap = guard.engine.snapshot(
                now_epoch,
                &hhmm,
                &day_code,
                masked_ref,
                vault_ready,
                signals,
                system,
                webhook_status,
                bridges,
                export_json,
            );
            snap.widget_dependencies = self.device_bridges.current_dependencies();
            snap.panel_widgets = guard.panel_widgets.views(snap.config.pages.iter(), &current_local_date_and_time().0);
            let _recorded = guard.diagnostics.record(LogEvent {
                component: "gadgets_hub",
                event: event_name,
                severity: LogSeverity::Info,
                operation_id: &op_id,
                stage: "commit",
                outcome: "succeeded",
                error_code: None,
                provider_id: None,
                platform_code: None,
                duration_ms: None,
            });
            snap
        };

        emit_main_event(app, GADGETS_HUB_STATE_EVENT, &snapshot);
        let _ = self.webhook_server.notify_state_changed();
        Ok(snapshot)
    }
}

/// Enriquece sinais e telemetria com janela em foco, letras sincronizadas, sleep timer, Cotas/Sessões de IA e tarefas allowlisted Onda 2.
#[allow(clippy::too_many_arguments)]
fn enrich_wave2_telemetry_and_signals(
    app: &AppHandle,
    telemetry: &SystemTelemetryHandle,
    lyrics_cache: &LyricsRuntimeCache,
    dev_tasks: &DevTaskManager,
    sleep_timer: &Arc<Mutex<SleepTimerState>>,
    ai_telemetry: &AiTelemetryHandle,
    ai_cfg: &GadgetsAiConfigV1,
    lyrics_on: bool,
    webhook_status: &GadgetsWebhookServerStatusV1,
    now_epoch: i64,
    signals: &mut GadgetsLiveSignalsV1,
    system: &mut GadgetsSystemTelemetryV1,
    server_ref: Option<&Arc<OnceLock<Weak<WebhookServerHandle>>>>,
) {
    let ai_snap = ai_telemetry.current_snapshot(ai_cfg);
    signals.ai_quotas = ai_snap.quotas;
    signals.ai_sessions = ai_snap.sessions;
    signals.github_summary = ai_snap.github;
    signals.ai_hooks = ai_snap.hooks;
    signals.ai_last_refresh_epoch = ai_snap.last_refresh_epoch;
    signals.dev_waiting_agents = signals.dev_waiting_agents.max(ai_snap.waiting_count);
    signals.dev_working_agents = signals.dev_working_agents.max(ai_snap.working_count);
    let (fg_app, fg_title) = telemetry.current_foreground_app();
    signals.foreground_app = fg_app;
    signals.foreground_title = fg_title;
    if let Some(steam_h) = app.try_state::<crate::steam_telemetry::SteamTelemetryHandle>() {
        signals.steam_runtime = steam_h.probe();
    }

    dev_tasks.sync_server_statuses(
        webhook_status.loopback_active,
        webhook_status.loopback_port,
        webhook_status.lan_active,
        webhook_status.lan_port,
        &webhook_status.lan_host_ip,
    );
    system.dev_tasks = dev_tasks.snapshot();

    if let Ok(guard) = sleep_timer.lock() {
        if guard.active && guard.end_at_epoch > now_epoch {
            signals.music_sleep_remaining_sec = Some((guard.end_at_epoch - now_epoch) as u32);
            signals.music_sleep_total_sec = Some(guard.total_sec);
        }
    }

    let app_clone = app.clone();
    let srv_clone = server_ref.cloned();
    let lyr = lyrics_cache.resolve_or_fetch(&signals.music_title, &signals.music_artist, lyrics_on, move || {
        if let Some(mgr) = app_clone.try_state::<GadgetsHubRuntimeManager>() {
            let snap = mgr.build_snapshot(&app_clone);
            emit_main_event(&app_clone, GADGETS_HUB_STATE_EVENT, &snap);
            let _ = mgr.webhook_server.notify_state_changed();
        }
        if let Some(weak_srv) = srv_clone.as_ref().and_then(|s| s.get()).and_then(|w| w.upgrade()) {
            weak_srv.notify_state_changed();
        }
    });
    signals.lyrics_track_key = lyr.track_key;
    signals.lyrics_status = lyr.status;
    signals.lyrics_lines = lyr.lines;
}

/// Inicia ou troca o timer para dormir. Uma thread própria mantém o prazo, porque a coleta de telemetria
/// pode esperar 30 segundos quando nenhuma tela está aberta.
///
/// # Parâmetros
/// - `minutes`: prazo de 1 a 180 minutos (entrada).
/// - `source_id`: player a pausar; `None` usa o selecionado no fim (entrada).
fn start_sleep_timer(
    app: &AppHandle,
    telemetry: &SystemTelemetryHandle,
    media_smtc: &SmtcMediaHandle,
    sleep_timer: &Arc<Mutex<SleepTimerState>>,
    minutes: u16,
    source_id: Option<String>,
) -> Result<(), &'static str> {
    // Um timer anterior pode já ter baixado o volume.
    cancel_sleep_timer(telemetry, sleep_timer);
    let generation = {
        let mut st = sleep_timer.lock().map_err(|_| "sleep_timer_lock_poisoned")?;
        let total_sec = u32::from(minutes) * 60;
        *st = SleepTimerState {
            active: true,
            end_at_epoch: current_unix_epoch_seconds().saturating_add(i64::from(total_sec)),
            total_sec,
            generation: st.generation.wrapping_add(1),
            source_id,
            fade: None,
        };
        st.generation
    };
    let (app, telemetry, media_smtc) = (app.clone(), telemetry.clone(), media_smtc.clone());
    let timer = Arc::clone(sleep_timer);
    std::thread::Builder::new()
        .name("tokibi-sleep-timer".to_owned())
        .spawn(move || {
            while step_sleep_timer(&app, &telemetry, &media_smtc, &timer, generation) {
                std::thread::sleep(Duration::from_secs(1));
            }
        })
        .map(|_| ())
        .map_err(|_| {
            // Sem a thread, o cartão não pode indicar um prazo que nunca terminaria.
            if let Ok(mut st) = sleep_timer.lock() {
                st.active = false;
            }
            "sleep_timer_thread_failed"
        })
}

/// Cancela o timer e devolve o volume reduzido, sem pausar a mídia.
fn cancel_sleep_timer(telemetry: &SystemTelemetryHandle, sleep_timer: &Arc<Mutex<SleepTimerState>>) {
    let fade = {
        let mut st = sleep_timer.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        let generation = st.generation.wrapping_add(1);
        std::mem::replace(&mut *st, SleepTimerState { generation, ..SleepTimerState::default() }).fade
    };
    if let Some(fade) = fade {
        let _ = apply_sleep_volume(telemetry, &fade, fade.base);
    }
}

/// Ajusta o volume que o timer controla: o do player ou, sem ele, o principal.
fn apply_sleep_volume(telemetry: &SystemTelemetryHandle, fade: &SleepFade, percent: u8) -> Result<(), &'static str> {
    telemetry.apply_audio_control(match &fade.session_key {
        Some(key) => GadgetsAudioControlCommandV1::AppVolume { session_key: key.clone(), percent },
        None => GadgetsAudioControlCommandV1::MasterVolume { percent },
    })
}

/// Avança o timer em um segundo: reduz o volume no fim do prazo e depois pausa e devolve o volume.
///
/// # Retorno
/// `true` enquanto este timer continua valendo.
fn step_sleep_timer(
    app: &AppHandle,
    telemetry: &SystemTelemetryHandle,
    media_smtc: &SmtcMediaHandle,
    sleep_timer: &Arc<Mutex<SleepTimerState>>,
    generation: u64,
) -> bool {
    let mut finished = None;
    let mut step = None;
    {
        let mut st = sleep_timer.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        if !st.active || st.generation != generation {
            return false;
        }
        let left = st.end_at_epoch - current_unix_epoch_seconds();
        if left <= 0 {
            finished = Some((st.source_id.take(), st.fade.take()));
            st.active = false;
        } else if left <= 30 {
            if st.fade.is_none() {
                let audio = telemetry.current_snapshot().audio;
                let selected = media_smtc.current_snapshot();
                let source = st.source_id.clone().or_else(|| selected.playing.then_some(selected.selected_source_id));
                let session = source
                    .and_then(|id| media_audio_session_key(&id, &audio.app_sessions))
                    .and_then(|key| audio.app_sessions.iter().find(|s| s.session_key == key));
                let base = session.map_or(audio.master_volume_percent, |s| s.volume_percent);
                st.fade = Some(SleepFade { session_key: session.map(|s| s.session_key.clone()), base, last: base });
            }
            if let Some(fade) = st.fade.as_mut() {
                let level = (i64::from(fade.base) * left / 30).clamp(0, 100) as u8;
                if level != fade.last {
                    fade.last = level;
                    step = Some((fade.clone(), level));
                }
            }
        }
    }
    if let Some((fade, level)) = step {
        let _ = apply_sleep_volume(telemetry, &fade, level);
        return true;
    }
    let Some((source_id, fade)) = finished else {
        return true;
    };
    let paused = match &source_id {
        Some(id) => media_smtc.control_source(id, "pause", None),
        None => control_desktop_or_smtc_media(app, media_smtc, "pause", None),
    } == Ok(true);
    let after = media_smtc.current_snapshot();
    let still_playing = !paused
        && match &source_id {
            Some(id) => after.media_sessions.iter().any(|s| s.id == *id && s.playing),
            None => after.playing,
        };
    if let Some(fade) = fade {
        if still_playing {
            // O player recusou a pausa. Silencia antes de devolver o volume, para o som não voltar alto.
            let _ = telemetry.apply_audio_control(match &fade.session_key {
                Some(key) => GadgetsAudioControlCommandV1::AppMute { session_key: key.clone(), muted: true },
                None => GadgetsAudioControlCommandV1::MasterMute { muted: true },
            });
        } else {
            // O player ainda pode estar terminando a própria transição de pausa.
            std::thread::sleep(Duration::from_millis(500));
        }
        let _ = apply_sleep_volume(telemetry, &fade, fade.base);
    }
    if let Some(mgr) = app.try_state::<GadgetsHubRuntimeManager>() {
        let snap = mgr.build_snapshot(app);
        emit_main_event(app, GADGETS_HUB_STATE_EVENT, &snap);
        let _ = mgr.webhook_server.notify_state_changed();
    }
    false
}

/// Executa de forma segura um atalho cadastrado (`Program` allowlisted, `Url` `https://`/`tokibi://`, `Command` fechado ou `Macro`).
fn execute_shortcut_safely(
    app: &AppHandle,
    telemetry: &SystemTelemetryHandle,
    media_smtc: &SmtcMediaHandle,
    inner: &Arc<Mutex<GadgetsHubManagerInner>>,
    sc: &GadgetsShortcutV1,
) -> Result<String, &'static str> {
    match sc.action {
        GadgetsShortcutActionV1::Program => {
            launch_allowlisted_shortcut_program(sc)?;
            Ok("Aberto".to_owned())
        }
        GadgetsShortcutActionV1::Url => {
            let lower = sc.target.trim().to_ascii_lowercase();
            if lower.starts_with("tokibi://music") {
                let _ = app.emit("tokibi-navigate-module", json!({ "module": "music" }));
                return Ok("Música".to_owned());
            }
            if let Some(rest) = lower.strip_prefix("tokibi://module/") {
                let clean_mod = sanitize_plain_text(rest, 24);
                let _ = app.emit("tokibi-navigate-module", json!({ "module": clean_mod }));
                return Ok(clean_mod);
            }
            if let Some(rest) = lower.strip_prefix("tokibi://focus/start/") {
                let mins: u32 = rest.parse::<u32>().unwrap_or(25).clamp(1, 180);
                let mut guard = inner.lock().map_err(|_| "hub_lock_poisoned")?;
                let now = current_unix_epoch_seconds();
                let (day, time) = current_local_date_and_time();
                let options = [("focus".to_owned(), mins.to_string())].into();
                guard.focus.apply(PanelFocusAction::Reset, &options, None, now, &day, &time)?;
                guard.focus.clear_profile(now)?;
                guard.focus.apply(PanelFocusAction::Start, &options, None, now, &day, &time)?;
                guard.bump_sync_event(None, false);
                return Ok(format!("Foco {mins}m"));
            }
            if lower.starts_with("tokibi://companion") {
                if let Ok(mut guard) = inner.lock() {
                    guard.bump_sync_event(Some("Tokibi · Magia ao toque!"), true);
                }
                return Ok("Companion".to_owned());
            }
            open_validated_external_url(&sc.target)?;
            Ok("Navegador".to_owned())
        }
        GadgetsShortcutActionV1::Command => {
            let cmd_id = sc.target.trim().to_ascii_lowercase();
            match cmd_id.as_str() {
                "tokibi:audio-mute" | "builtin:mute" => {
                    let cur = telemetry.current_snapshot().audio.master_muted;
                    telemetry.apply_audio_control(GadgetsAudioControlCommandV1::MasterMute { muted: !cur })?;
                    Ok(if !cur { "Mudo".to_owned() } else { "Som ativo".to_owned() })
                }
                "tokibi:mic-mute" => {
                    let cur = telemetry.current_snapshot().audio.mic_muted;
                    telemetry.apply_audio_control(GadgetsAudioControlCommandV1::MicMute { muted: !cur })?;
                    Ok(if !cur { "Mic mudo".to_owned() } else { "Mic aberto".to_owned() })
                }
                "tokibi:panic-mute" => {
                    telemetry.apply_audio_control(GadgetsAudioControlCommandV1::PanicMute { muted: true })?;
                    Ok("Silêncio geral".to_owned())
                }
                "tokibi:lock-workstation" | "builtin:lock" => {
                    lock_windows_workstation()?;
                    Ok("Sessão bloqueada".to_owned())
                }
                "tokibi:screen-off" => {
                    turn_off_monitors_safely()?;
                    Ok("Telas desligadas".to_owned())
                }
                "tokibi:media-playpause" => {
                    let _ = control_desktop_or_smtc_media(app, media_smtc, "playpause", None)?;
                    Ok("Mídia".to_owned())
                }
                "tokibi:media-next" => {
                    let _ = control_desktop_or_smtc_media(app, media_smtc, "next", None)?;
                    Ok("Próxima".to_owned())
                }
                "tokibi:media-prev" => {
                    let _ = control_desktop_or_smtc_media(app, media_smtc, "prev", None)?;
                    Ok("Anterior".to_owned())
                }
                "tokibi:win-prev-desktop" => {
                    Ok(execute_virtual_desktop_action("prev")?.to_owned())
                }
                "tokibi:win-next-desktop" => {
                    Ok(execute_virtual_desktop_action("next")?.to_owned())
                }
                "tokibi:layout-left" => Ok(execute_window_layout_preset("left")?.to_owned()),
                "tokibi:layout-right" => Ok(execute_window_layout_preset("right")?.to_owned()),
                "tokibi:layout-max" => Ok(execute_window_layout_preset("max")?.to_owned()),
                "tokibi:sound-chime" => Ok(play_soundboard_cue("chime")?.to_owned()),
                _ => Ok(String::new()),
            }
        }
        GadgetsShortcutActionV1::Macro => {
            execute_macro_expression(&sc.target)?;
            Ok(sc.target.clone())
        }
    }
}

/// Despacha comando fechado do Control Deck Onda 2 e retorna mensagem curta PT-BR para sincronização.
#[allow(clippy::too_many_arguments)]
fn execute_deck_command_with_deps(
    app: &AppHandle,
    inner: &Arc<Mutex<GadgetsHubManagerInner>>,
    telemetry: &SystemTelemetryHandle,
    media_smtc: &SmtcMediaHandle,
    dev_tasks: &DevTaskManager,
    sleep_timer: &Arc<Mutex<SleepTimerState>>,
    server_ref: Option<&Arc<OnceLock<Weak<WebhookServerHandle>>>>,
    cmd: GadgetsDeckCommandV1,
) -> Result<String, &'static str> {
    match cmd {
        GadgetsDeckCommandV1::DesktopAction { action } => {
            execute_virtual_desktop_action(&action).map(str::to_owned)
        }
        GadgetsDeckCommandV1::WindowLayout { preset } => {
            execute_window_layout_preset(&preset).map(str::to_owned)
        }
        GadgetsDeckCommandV1::Presentation { action } => {
            execute_presentation_action(&action).map(str::to_owned)
        }
        GadgetsDeckCommandV1::SoundCue { cue_id } => {
            play_soundboard_cue(&cue_id).map(str::to_owned)
        }
        GadgetsDeckCommandV1::DisplayScene { scene_id } => {
            let pct = match scene_id.trim().to_ascii_lowercase().as_str() {
                "night" => 25u8,
                "reading" => 50u8,
                "work" => 80u8,
                "bright" => 100u8,
                _ => return Err("unknown_display_scene"),
            };
            let snap = telemetry.current_snapshot();
            let mut applied = 0usize;
            for disp in snap.displays.iter().filter(|d| d.supports_control) {
                if telemetry.apply_display_brightness(&disp.monitor_id, pct).is_ok() {
                    applied += 1;
                }
            }
            if applied == 0 {
                return Err("no_controllable_display");
            }
            Ok(format!("Brilho {pct}% em {applied} tela(s)"))
        }
        GadgetsDeckCommandV1::AppConsoleKey { action_id } => {
            execute_app_console_action(&action_id).map(str::to_owned)
        }
        GadgetsDeckCommandV1::SteamLaunch { app_id } => {
            let allowed = steam_launch_enabled(inner.lock().map_err(|_| "hub_lock_poisoned")?.engine.config());
            if !allowed {
                return Err("steam_launch_not_allowed");
            }
            let steam = app
                .try_state::<crate::steam_telemetry::SteamTelemetryHandle>()
                .ok_or("steam_telemetry_unavailable")?;
            steam.launch_installed_game(app_id).map(|title| format!("Abrindo {title}"))
        }
        GadgetsDeckCommandV1::DevTaskAction { task_id, op } => {
            if task_id == "tokibi_hub_lan" {
                let target = {
                    let mut guard = inner.lock().map_err(|_| "hub_lock_poisoned")?;
                    let mut next = guard.engine.config().clone();
                    // O pedido diz o estado desejado; repetir o comando não pode desfazer o anterior.
                    next.general.webhook_lan_enabled = match op.as_str() {
                        "start" => true,
                        "stop" => false,
                        _ => return Err("unknown_dev_task_op"),
                    };
                    guard.engine.apply_config(next.clone())?;
                    if let Some(p) = guard.storage_path.as_deref() {
                        let _ = write_persisted_gadgets_config(p, guard.engine.config());
                    }
                    let port = next.general.webhook_port.clamp(1024, u16::MAX - 1);
                    WebhookListenerTarget {
                        loopback_port: port,
                        lan_enabled: next.general.webhook_lan_enabled,
                        lan_port: port.saturating_add(1),
                        persist_tls_key_in_vault: true,
                    }
                };
                let lan_on = target.lan_enabled;
                if let Some(mgr) = app.try_state::<GadgetsHubRuntimeManager>() {
                    mgr.webhook_server.reconfigure(target.clone());
                } else if let Some(weak_srv) = server_ref.and_then(|s| s.get()).and_then(|w| w.upgrade()) {
                    weak_srv.reconfigure(target);
                }
                return Ok(if lan_on {
                    "Rede local ligada".to_owned()
                } else {
                    "Rede local desligada".to_owned()
                });
            }
            if task_id == "tokibi_hub_http" {
                if let Some(mgr) = app.try_state::<GadgetsHubRuntimeManager>() {
                    let _ = mgr.webhook_server.notify_state_changed();
                } else if let Some(weak_srv) = server_ref.and_then(|s| s.get()).and_then(|w| w.upgrade()) {
                    weak_srv.notify_state_changed();
                }
                return Ok("Hub Loopback sincronizado".to_owned());
            }
            let app_c = app.clone();
            let srv_c = server_ref.cloned();
            dev_tasks
                .trigger_task(&task_id, move || {
                    if let Some(mgr) = app_c.try_state::<GadgetsHubRuntimeManager>() {
                        let snap = mgr.build_snapshot(&app_c);
                        emit_main_event(&app_c, GADGETS_HUB_STATE_EVENT, &snap);
                        let _ = mgr.webhook_server.notify_state_changed();
                    }
                    if let Some(weak_srv) = srv_c.as_ref().and_then(|s| s.get()).and_then(|w| w.upgrade()) {
                        weak_srv.notify_state_changed();
                    }
                })
                .map(str::to_owned)
        }
        GadgetsDeckCommandV1::MediaSleepTimer { minutes, source_id } => {
            if minutes == 0 {
                cancel_sleep_timer(telemetry, sleep_timer);
                Ok("Timer para dormir cancelado".to_owned())
            } else {
                let clamped = minutes.clamp(1, 180);
                start_sleep_timer(app, telemetry, media_smtc, sleep_timer, clamped, own_media_source(source_id))?;
                Ok(format!("Pausa em {clamped} min"))
            }
        }
        GadgetsDeckCommandV1::MediaControl { action, source_id, position_sec } => {
            let (clean, label) = match action.as_str() {
                "playpause" => ("playpause", "Reproduzir / Pausar"),
                "next" => ("next", "Próxima faixa"),
                "prev" => ("prev", "Faixa anterior"),
                "seek" => ("seek", "Posição atualizada"),
                "shuffle_toggle" => ("shuffle_toggle", "Aleatório alternado"),
                "repeat_cycle" => ("repeat_cycle", "Repetição alternada"),
                _ => return Err("media_action_invalid"),
            };
            let accepted = match own_media_source(source_id) {
                Some(id) => media_smtc.control_source(&id, clean, position_sec)?,
                None => control_desktop_or_smtc_media(app, media_smtc, clean, position_sec)?,
            };
            if accepted { Ok(label.to_owned()) } else { Err("media_action_rejected") }
        }
        GadgetsDeckCommandV1::MediaMode { mode } => {
            let clean = match mode.trim().to_ascii_lowercase().as_str() {
                "shuffle_toggle" => "shuffle_toggle",
                "repeat_cycle" => "repeat_cycle",
                "source_next" => "source_next",
                _ => return Err("unknown_media_mode"),
            };
            if !media_smtc.control_media(clean, None)? {
                return Err("media_action_rejected");
            }
            Ok(match clean {
                "shuffle_toggle" => "Aleatório alternado".to_owned(),
                "repeat_cycle" => "Repetição alternada".to_owned(),
                _ => "Fonte de mídia alternada".to_owned(),
            })
        }
        GadgetsDeckCommandV1::MediaSelectSource { source_id } => {
            // A mídia sem sessão SMTC só pode ser seguida no modo automático.
            let automatic = source_id == "auto" || source_id == DESKTOP_MEDIA_SOURCE_ID;
            media_smtc.select_source(if automatic { "auto" } else { &source_id })?;
            Ok(if automatic { "Player automático".to_owned() } else { "Player fixado".to_owned() })
        }
    }
}

/// Player pedido pelo cartão; vazio ou mídia sem sessão própria voltam ao controle unificado.
fn own_media_source(source_id: Option<String>) -> Option<String> {
    source_id.filter(|id| !id.is_empty() && id != DESKTOP_MEDIA_SOURCE_ID)
}

/// Retorna a abreviatura em inglês minúsculo do dia da semana local (`"sun"`, `"mon"`, ...) para regras.
fn current_local_day_code() -> &'static str {
    #[cfg(windows)]
    {
        use windows::Win32::System::SystemInformation::GetLocalTime;
        // SAFETY: apenas consulta `SYSTEMTIME.wDayOfWeek` na stack sem alocação.
        let local = unsafe { GetLocalTime() };
        match local.wDayOfWeek {
            0 => "sun",
            1 => "mon",
            2 => "tue",
            3 => "wed",
            4 => "thu",
            5 => "fri",
            _ => "sat",
        }
    }
    #[cfg(not(windows))]
    {
        "mon"
    }
}

/// Coleta sinais não-sensíveis reais dos motores Tokibi e sessões SMTC globais do Windows.
///
/// # Parâmetros
/// - `app`: handle Tauri usado apenas para leitura segura do estado gerenciado dos módulos irmãos (entrada).
/// - `refresh_dev_git`: quando `true`, consulta `DevPanelRuntimeManager`; quando `false`, reaproveita `cached_dev` para nunca disparar `git.exe` nos ticks de 2s (entrada).
/// - `cached_dev`: tupla `(commits_today, waiting_agents, working_agents)` em cache local (entrada).
/// - `smtc`: retrato atual opcional da sessão Windows SMTC (Tokibi, Chrome, Edge, Prime Video, Spotify, etc., entrada).
///
/// # Retorno
/// `GadgetsLiveSignalsV1` com estado real do Foco, Ritual, Clima, DevPanel e Mídia sem dados privados.
fn collect_live_signals(
    app: &AppHandle,
    _refresh_dev_git: bool,
    cached_dev: (u32, u32, u32),
    smtc: Option<&SmtcMediaSnapshot>,
) -> GadgetsLiveSignalsV1 {
    let mut out = GadgetsLiveSignalsV1::default();
    // Data local para o relógio e o calendário da placa.
    out.local_date = current_local_date_and_time().0;

    if let Some(weather) = app.try_state::<WeatherRuntimeManager>() {
        let wsnap = weather.current_snapshot();
        out.weather_temperature_unit = temperature_unit_to_str(wsnap.temperature_unit).to_owned();
        out.weather_forecast_model = forecast_model_to_str(wsnap.forecast_model).to_owned();
        out.weather_condition = serde_json::to_value(wsnap.condition)
            .ok()
            .and_then(|v| v.as_str().map(str::to_owned))
            .unwrap_or_else(|| "partly_cloudy".to_owned());
        out.weather_error_code = wsnap.error_code.clone();
        if wsnap.status == WeatherLoadStatus::Ready {
            out.weather_temp_c = Some(wsnap.current_temp_c);
            out.weather_high_temp_c = Some(wsnap.high_temp_c);
            out.weather_low_temp_c = Some(wsnap.low_temp_c);
            out.weather_rain_prob_percent = wsnap.rain_prob_percent;
            out.weather_rain_prob_available = wsnap.rain_prob_available;
            out.weather_humidity_percent = wsnap.humidity_percent;
            out.weather_label = sanitize_plain_text(&wsnap.condition_label, 48);
            out.weather_apparent_temp_c = Some(wsnap.apparent_temp_c);
            out.weather_wind_kmh = wsnap.wind_kmh;
            out.weather_sunrise_label = sanitize_plain_text(&wsnap.sunrise_label, 12);
            out.weather_sunset_label = sanitize_plain_text(&wsnap.sunset_label, 12);
            out.weather_daylight_label = sanitize_plain_text(&wsnap.daylight_label, 20);
            out.weather_uv_index_max_tenths =
                wsnap.uv_index_max.map(|value| (value * 10.0).round() as u16);
            out.weather_hourly = wsnap.hourly.iter().take(6).cloned().collect();
            out.weather_daily = wsnap.daily.iter().take(5).cloned().collect();
        } else if wsnap.status == WeatherLoadStatus::Loading {
            out.weather_label = "Atualizando clima...".to_owned();
        }
        if let Some(loc) = wsnap.location {
            out.weather_city = sanitize_plain_text(&loc.name, 48);
            out.weather_region = sanitize_plain_text(&loc.region, 48);
            out.weather_country_code = sanitize_plain_text(&loc.country_code, 8);
            out.weather_latitude = Some(loc.latitude);
            out.weather_longitude = Some(loc.longitude);
            out.weather_mode = if loc.mode == WeatherLocationMode::Manual {
                "manual".to_owned()
            } else {
                "auto".to_owned()
            };
        }
    }

    out.dev_commits_today = cached_dev.0;
    out.dev_waiting_agents = cached_dev.1;
    out.dev_working_agents = cached_dev.2;

    let rich_media = app
        .try_state::<crate::media_smtc::MediaHandle>()
        .map(|handle| handle.snapshot())
        .filter(|snap| snap.available && !snap.title.trim().is_empty());
    let smtc_active = smtc.filter(|s| s.has_session && !s.title.is_empty());
    out.media_sessions = smtc_active
        .map(|s| s.media_sessions.clone())
        .unwrap_or_default();
    // Com um player fixado, os cartões mostram e controlam somente ele.
    let pinned = smtc_active.is_some_and(|s| s.pinned);
    out.media_source_pinned = pinned;

    // Prioriza o motor unificado de mídia do Tokibi Desktop (SMTC + extensão do navegador + DAWs/players locais).
    if let Some(rich) = rich_media.as_ref().filter(|r| {
        !pinned
            && (r.playing
                || smtc_active.is_none()
                || !smtc_active.is_some_and(|s| s.playing))
    }) {
        out.music_source = GadgetsMediaPlaybackSourceV1::WindowsSmtc;
        out.music_playing = rich.playing;
        out.music_title = sanitize_plain_text(&rich.title, 96);
        out.music_artist = sanitize_plain_text(&rich.artist, 64);
        out.music_provider = sanitize_plain_text(&rich.provider, 48);
        out.music_artwork_data_url = sanitize_artwork_data_url(rich.artwork_data_url.as_deref())
            .or_else(|| sanitize_artwork_data_url(rich.favicon_data_url.as_deref()));
        out.music_pos_sec = rich.position_seconds;
        out.music_dur_sec = rich.duration_seconds;
        out.music_can_play_pause = rich.can_play_pause;
        out.music_can_next = rich.can_next;
        out.music_can_prev = rich.can_previous;
        if let Some(s) = smtc_active {
            if s.playing == rich.playing {
                out.music_can_seek = s.can_seek;
                out.music_shuffle = s.shuffle_active;
                out.music_repeat = s.repeat_mode.clone();
            }
        }
        let provider_lower = out.music_provider.to_ascii_lowercase();
        let has_matching_session = out.media_sessions.iter().any(|sess| {
            sess.provider.eq_ignore_ascii_case(&provider_lower)
                || sess.app_name.eq_ignore_ascii_case(&out.music_provider)
        });
        if out.media_sessions.is_empty() || (rich.playing && !has_matching_session) {
            // Só um player pode aparecer como selecionado.
            for item in &mut out.media_sessions {
                item.selected = false;
            }
            out.media_sessions.insert(
                0,
                GadgetsMediaSessionInfoV1 {
                    id: DESKTOP_MEDIA_SOURCE_ID.to_owned(),
                    app_name: out.music_provider.clone(),
                    provider: provider_lower,
                    title: out.music_title.clone(),
                    artist: out.music_artist.clone(),
                    playing: out.music_playing,
                    selected: true,
                    pos_sec: out.music_pos_sec,
                    dur_sec: out.music_dur_sec,
                    can_play_pause: out.music_can_play_pause,
                    can_next: out.music_can_next,
                    can_prev: out.music_can_prev,
                    ..GadgetsMediaSessionInfoV1::default()
                },
            );
        }
    } else if let Some(s) = smtc_active {
        out.music_source = GadgetsMediaPlaybackSourceV1::WindowsSmtc;
        out.music_playing = s.playing;
        out.music_title = s.title.clone();
        out.music_artist = s.artist.clone();
        out.music_provider = s.provider.clone();
        out.music_artwork_data_url = s.artwork_data_url.clone();
        out.music_pos_sec = s.pos_sec;
        out.music_dur_sec = s.dur_sec;
        out.music_can_play_pause = s.can_play_pause;
        out.music_can_next = s.can_next;
        out.music_can_prev = s.can_prev;
        out.music_can_seek = s.can_seek;
        out.music_shuffle = s.shuffle_active;
        out.music_repeat = s.repeat_mode.clone();
    }

    out
}

/// Indica se o Gadgets Hub precisa manter ativa a ponte com navegador e players locais/DAWs no `media_smtc`.
///
/// # Parâmetros
/// - `app`: handle Tauri usado para consultar janela principal, servidor LAN e clientes USB/HTTP conectados.
pub(crate) fn media_bridge_is_needed(app: &AppHandle) -> bool {
    let Some(mgr) = app.try_state::<GadgetsHubRuntimeManager>() else {
        return false;
    };
    if app
        .get_webview_window("main")
        .is_some_and(|w| w.is_visible().unwrap_or(false))
    {
        return true;
    }
    let srv = mgr.webhook_server.current_status();
    if srv.lan_active || srv.requests_accepted > 0 {
        return true;
    }
    !mgr.device_bridges.current_status().adb_devices.is_empty()
}

/// Propaga mudanças imediatas do motor de mídia unificado (`media_smtc`) para o Gadgets Desktop, Mobile PWA e APK Android.
///
/// # Parâmetros
/// - `app`: handle Tauri compartilhado do aplicativo.
pub(crate) fn notify_desktop_media_changed(app: &AppHandle) {
    let Some(mgr) = app.try_state::<GadgetsHubRuntimeManager>() else {
        return;
    };
    {
        let mut guard = match mgr.inner.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        guard.bump_sync_event(None, false);
    }
    let snap = mgr.build_snapshot(app);
    let diagnostics = {
        let guard = match mgr.inner.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        guard.diagnostics.clone()
    };
    emit_main_event(app, GADGETS_HUB_STATE_EVENT, &snap);
    publish_media_playback_to_surfaces(
        app,
        media_playback_state_from_signals(&snap.live_signals),
        &diagnostics,
    );
    let _ = mgr.webhook_server.notify_state_changed();
}

/// Despacha controle de transporte combinando o motor unificado (`media_smtc` + extensão/DAWs) e SMTC direto para seek/shuffle/repeat.
///
/// # Parâmetros
/// - `app`: handle Tauri para acessar `crate::media_smtc::MediaHandle`.
/// - `media_smtc`: handle SMTC dedicado do Gadgets Hub (usado em `seek`, `shuffle_toggle`, `repeat_cycle`, `source_next` e fallback).
/// - `action`: ação de transporte fechada (`playpause`, `pause`, `next`, `prev`, `seek`, ...).
/// - `position_sec`: posição alvo quando `action == "seek"`.
fn control_desktop_or_smtc_media(
    app: &AppHandle,
    media_smtc: &SmtcMediaHandle,
    action: &str,
    position_sec: Option<u32>,
) -> Result<bool, &'static str> {
    let normalized = action.trim().to_ascii_lowercase();
    let rich_action = match normalized.as_str() {
        "playpause" | "play_pause" => Some("play_pause"),
        "next" => Some("next"),
        "prev" | "previous" => Some("previous"),
        _ => None,
    };

    let smtc_snap = media_smtc.current_snapshot();
    if normalized == "pause" && !smtc_snap.pinned {
        if let Some(desktop_media) = app.try_state::<crate::media_smtc::MediaHandle>() {
            let snap = desktop_media.snapshot();
            if snap.available && snap.playing && desktop_media.control("play_pause").is_ok() {
                return Ok(true);
            }
        }
    }

    if let Some(desktop_act) = rich_action {
        // O controle unificado vem primeiro quando o que toca é um player local ou a extensão, sem player fixado.
        if !smtc_snap.pinned && (!smtc_snap.has_session || !smtc_snap.playing) {
            if let Some(desktop_media) = app.try_state::<crate::media_smtc::MediaHandle>() {
                let current = desktop_media.snapshot();
                if current.available
                    && (current.playing || !smtc_snap.has_session)
                    && desktop_media.control(desktop_act).is_ok()
                {
                    return Ok(true);
                }
            }
        }
    }

    media_smtc.control_media(action, position_sec)
}

/// Converte os sinais agregados em um recorte versionado sem telemetria ou configuração do Hub.
///
/// # Parâmetros
/// - `signals`: referência de entrada válida somente durante a chamada; texto, arte e capacidades já respeitam os limites de suas fontes e não são retidos.
///
/// # Retorno
/// Estado de mídia próprio para a ilha, o widget da taskbar e comandos de leitura do dock.
fn media_playback_state_from_signals(
    signals: &GadgetsLiveSignalsV1,
) -> GadgetsMediaPlaybackStateV1 {
    GadgetsMediaPlaybackStateV1 {
        contract: GADGETS_MEDIA_PLAYBACK_CONTRACT_ID.to_owned(),
        schema_version: GADGETS_MEDIA_PLAYBACK_SCHEMA_VERSION,
        state_revision: signals.state_revision,
        source: signals.music_source,
        is_playing: signals.music_playing,
        title: signals.music_title.clone(),
        artist: signals.music_artist.clone(),
        provider: signals.music_provider.clone(),
        artwork_data_url: signals.music_artwork_data_url.clone(),
        position_seconds: signals.music_pos_sec,
        duration_seconds: signals.music_dur_sec,
        can_play_pause: signals.music_can_play_pause,
        can_previous: signals.music_can_prev,
        can_next: signals.music_can_next,
        can_seek: signals.music_can_seek,
        shuffle_enabled: signals.music_shuffle,
        repeat_mode: signals.music_repeat.clone(),
    }
}

/// Emite o estado atual da mídia global ao frontend quando houver atualização.
///
/// # Parâmetros
/// - `app`: handle Tauri emprestado para emitir o evento de reprodução.
/// - `state`: recorte versionado pronto para serialização.
/// - `diagnostics`: reservado para rastreio operacional consistente.
fn publish_media_playback_to_surfaces(
    app: &AppHandle,
    state: GadgetsMediaPlaybackStateV1,
    _diagnostics: &OperationalLogger,
) {
    emit_main_event(app, GADGETS_MEDIA_PLAYBACK_STATE_EVENT, &state);
}

/// Gera representação JSON sanitizada e formatada da configuração para o editor da aba `Avançado`, sem segredos.
///
/// # Parâmetros
/// - `config`: configuração atualmente salva/ativa no motor (entrada).
/// - `masked_token_ref`: referência mascarada (`tkb_wh_••••XXXX`) vinda do Cofre Windows (entrada).
fn serialize_sanitized_export_json(
    config: &GadgetsPersistedConfigV1,
    masked_token_ref: &str,
) -> String {
    let payload = json!({
        "schemaVersion": GADGETS_HUB_SCHEMA_VERSION,
        "securityBoundary": {
            "vaultSecrets": "stored_in_windows_vault_only",
            "webhookTokenRef": masked_token_ref,
            "shortcutsAuthority": "local_allowlisted_id_only"
        },
        "pages": config.pages,
        "shortcuts": config.shortcuts,
        "rules": config.rules,
        "general": config.general,
    });
    serde_json::to_string_pretty(&payload).unwrap_or_else(|_| "{}".to_owned())
}

/// Lê e valida `hub-config-v1.json` aplicando teto estrito de tamanho e verificação de esquema.
fn read_persisted_gadgets_config(
    path: &Path,
) -> Result<Option<GadgetsPersistedConfigV1>, &'static str> {
    if !path.exists() {
        return Ok(None);
    }
    let metadata = fs::metadata(path).map_err(|_| "gadgets_hub_stat_failed")?;
    if metadata.len() as usize > GADGETS_MAX_CONFIG_BYTES {
        return Err("gadgets_hub_file_too_large");
    }
    let mut file = fs::File::open(path).map_err(|_| "gadgets_hub_open_failed")?;
    let mut buf = Vec::with_capacity(metadata.len() as usize);
    std::io::Read::by_ref(&mut file)
        .take((GADGETS_MAX_CONFIG_BYTES + 1) as u64)
        .read_to_end(&mut buf)
        .map_err(|_| "gadgets_hub_read_failed")?;
    if buf.len() > GADGETS_MAX_CONFIG_BYTES {
        return Err("gadgets_hub_file_too_large");
    }
    let parsed: GadgetsPersistedConfigV1 =
        serde_json::from_slice(&buf).map_err(|_| "gadgets_hub_json_corrupt")?;
    if parsed.schema_version != GADGETS_HUB_SCHEMA_VERSION {
        return Err("gadgets_hub_schema_mismatch");
    }
    Ok(Some(parsed))
}
    
/// Grava atomicamente `hub-config-v1.json` por arquivo temporário `.tmp` e substituição segura.
fn write_persisted_gadgets_config(
    path: &Path,
    config: &GadgetsPersistedConfigV1,
) -> Result<(), &'static str> {
    let encoded = serde_json::to_vec_pretty(config).map_err(|_| "gadgets_hub_serialize_failed")?;
    if encoded.len() > GADGETS_MAX_CONFIG_BYTES {
        return Err("gadgets_hub_config_too_large");
    }
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|_| "gadgets_hub_mkdir_failed")?;
    }
    let tmp_path = path.with_extension("json.tmp");
    {
        let mut tmp_file =
            fs::File::create(&tmp_path).map_err(|_| "gadgets_hub_tmp_create_failed")?;
        tmp_file
            .write_all(&encoded)
            .and_then(|_| tmp_file.sync_all())
            .map_err(|_| "gadgets_hub_tmp_write_failed")?;
    }
    if path.exists() {
        let bak_path = path.with_extension("json.bak");
        let _ = fs::copy(path, &bak_path);
        fs::remove_file(path).map_err(|_| "gadgets_hub_replace_failed")?;
    }
    fs::rename(&tmp_path, path).map_err(|_| "gadgets_hub_rename_failed")
}

/// Recupera o estado gerenciado `GadgetsHubRuntimeManager` ou retorna erro estável.
fn hub_manager(app: &AppHandle) -> Result<tauri::State<'_, GadgetsHubRuntimeManager>, String> {
    app.try_state::<GadgetsHubRuntimeManager>()
        .ok_or_else(|| "gadgets_hub_manager_unavailable".to_owned())
}

/// Serializa `request` com alterações de layout. `remote` limita a operação a páginas publicadas.
fn apply_panel_widget_request(
    inner: &Mutex<GadgetsHubManagerInner>,
    request: PanelWidgetRequest,
    remote: bool,
) -> Result<Option<RoutineView>, &'static str> {
    let mut guard = inner.lock().map_err(|_| "hub_lock_poisoned")?;
    if let PanelWidgetAction::OpenPlaylist { shortcut_id } = &request.action {
        let config = guard.engine.config();
        let (_, widget) = PanelStore::resolve_widget(&config.pages, &request, remote)?;
        let url = playlist_shortcut_url(&widget, shortcut_id, &config.shortcuts)?;
        // A abertura no navegador acontece fora do lock e usa o mesmo executor dos atalhos de URL.
        drop(guard);
        open_validated_external_url(&url)?;
        return Ok(None);
    }
    let focus_action = match &request.action {
        PanelWidgetAction::FocusStart => Some(PanelFocusAction::Start),
        PanelWidgetAction::FocusPause => Some(PanelFocusAction::Pause),
        PanelWidgetAction::FocusResume => Some(PanelFocusAction::Resume),
        PanelWidgetAction::FocusReset => Some(PanelFocusAction::Reset),
        PanelWidgetAction::FocusSkip => Some(PanelFocusAction::Skip),
        PanelWidgetAction::FocusProfile { index } => Some(PanelFocusAction::Profile(*index)),
        _ => None,
    };
    if focus_action.is_some() || matches!(request.action, PanelWidgetAction::FocusClearProfile) {
        let GadgetsHubManagerInner { engine, focus, .. } = &mut *guard;
        let (_, widget) = PanelStore::resolve_widget(&engine.config().pages, &request, remote)?;
        let now = current_unix_epoch_seconds();
        let (day, time) = current_local_date_and_time();
        match (focus_action, widget.widget_type.as_str()) {
            (Some(PanelFocusAction::Profile(index)), "focus-profile") => {
                let lines = panel_profile_lines(widget.options.get("profiles").map(String::as_str));
                focus.apply(PanelFocusAction::Profile(index), &widget.options,
                    lines.get(index).map(String::as_str), now, &day, &time)?;
            }
            (Some(action), "pomodoro") if !matches!(action, PanelFocusAction::Profile(_)) => {
                focus.apply(action, &widget.options, None, now, &day, &time)?;
            }
            (None, "focus-profile") => focus.clear_profile(now)?,
            _ => return Err("panel_widget_action_invalid"),
        }
        guard.bump_sync_event(None, false);
        return Ok(None);
    }
    let GadgetsHubManagerInner { engine, panel_widgets, .. } = &mut *guard;
    let view = panel_widgets.widget_action(
        &engine.config().pages, request, current_unix_epoch_millis(), &current_local_date_and_time().0, remote,
    )?;
    guard.bump_sync_event(None, false);
    Ok(view)
}

/// Identifica `label` de uma janela que já exibe as tarefas do usuário.
fn is_routine_surface(label: &str) -> bool {
    label == "main" || label == "tokibi-taskbar" || label.starts_with("tokibi-taskbar-secondary-") || label.starts_with("tokibi-area-")
}

/// Publica a `view` confirmada apenas às janelas de Rotinas, Área de Trabalho e barra do `app`.
fn publish_routines(app: &AppHandle, view: &RoutineView) {
    // A lista é limitada às superfícies abertas e o evento só sai em alterações de Rotinas.
    for label in app.webview_windows().keys().filter(|label| is_routine_surface(label)) {
        let _ = app.emit_to(label.as_str(), "panel-routines-changed", view);
    }
}

/// Executa `request` da `window` principal e devolve o estado confirmado do Hub de `app`.
#[tauri::command]
pub(crate) async fn apply_gadgets_panel_widget(
    window: WebviewWindow<Wry>, app: AppHandle, request: PanelWidgetRequest,
) -> Result<GadgetsHubSnapshotV1, String> {
    require_allowed_window(&window, false)?;
    let mgr = hub_manager(&app)?;
    if let Some(view) = apply_panel_widget_request(&mgr.inner, request, false)? {
        publish_routines(&app, &view);
    }
    mgr.webhook_server.notify_state_changed();
    Ok(mgr.build_snapshot(&app))
}

/// Lê ou modifica tarefas locais a pedido de `window`. Somente a janela principal pode editar a lista de `app`.
#[tauri::command]
pub(crate) async fn panel_routines(
    window: WebviewWindow<Wry>, app: AppHandle, action: RoutineAction,
) -> Result<RoutineView, String> {
    let label = window.label();
    if !is_routine_surface(label) || (label != "main" && !matches!(action, RoutineAction::Read | RoutineAction::SetDone { .. })) {
        return Err("panel_routines_origin_denied".into());
    }
    let mgr = hub_manager(&app)?;
    let (view, changed) = {
        let mut guard = mgr.inner.lock().map_err(|_| "hub_lock_poisoned")?;
        let result = guard.panel_widgets.routines(action)?;
        if result.1 { guard.bump_sync_event(None, false); }
        result
    };
    if changed {
        publish_routines(&app, &view);
        mgr.webhook_server.notify_state_changed();
        let snapshot = mgr.build_snapshot(&app);
        emit_main_event(&app, GADGETS_HUB_STATE_EVENT, &snapshot);
    }
    Ok(view)
}

/// Retorna o snapshot completo atual do módulo `Tokibi Gadgets` para `main` (ou leitura em `dock`).
#[tauri::command]
pub(crate) fn get_gadgets_hub_state(
    window: WebviewWindow<Wry>,
    app: AppHandle,
) -> Result<GadgetsHubSnapshotV1, String> {
    require_allowed_window(&window, true)?;
    Ok(hub_manager(&app)?.build_snapshot(&app))
}

/// Entrega à aba "ESP32 Deck" os agentes vistos pelos hooks e o contador de eventos recebidos.
///
/// # Parâmetros
/// - `window`: janela Tauri que precisa ser a principal (entrada).
///
/// # Retorno
/// JSON com `now`, `hooks` (total e último evento) e `agents` (até 24, do mais urgente ao mais calmo).
#[tauri::command]
pub(crate) fn get_deck_agents(window: WebviewWindow<Wry>) -> Result<Value, String> {
    require_allowed_window(&window, true)?;
    let now = current_unix_epoch_seconds();
    let board = deck_board();
    let hooks = board.hook_stats();
    let agents: Vec<Value> = board
        .snapshot_limit(now, 24)
        .into_iter()
        .map(|a| {
            json!({
                "name": a.name,
                "provider": a.provider,
                "status": a.status.code(),
                "pose": a.pose,
                "doing": a.doing,
                "minutes": a.minutes,
                "level": a.level,
                "idleSec": a.idle_sec,
            })
        })
        .collect();
    Ok(json!({
        "now": now,
        "hooks": {
            "total": hooks.total,
            "lastAt": hooks.last_at,
            "lastProvider": hooks.last_provider,
            "lastKind": hooks.last_kind,
            "lastProject": hooks.last_project,
        },
        "agents": agents,
        "openbot": { "enabled": crate::openbot_adapter::is_enabled() },
    }))
}

/// Liga ou desliga o leitor local do OpenBot (só leitura; desligado por padrão) e guarda a escolha.
///
/// # Parâmetros
/// - `window`: janela Tauri que precisa ser a principal (entrada).
/// - `enabled`: `true` para ligar, `false` para desligar e tirar os barcos do OpenBot do quadro (entrada).
///
/// # Retorno
/// O estado final (`enabled`). Nada sobre o token passa por este comando.
#[tauri::command]
pub(crate) fn set_openbot_adapter(window: WebviewWindow<Wry>, enabled: bool) -> Result<bool, String> {
    require_allowed_window(&window, false)?;
    crate::openbot_adapter::set_enabled_persistent(enabled)?;
    Ok(crate::openbot_adapter::is_enabled())
}

/// Nome amigável de um agente do OpenBot (do leitor da API local), se o leitor o conhece.
fn openbot_friendly_name(id: &str) -> Option<String> {
    crate::openbot_adapter::friendly_name_for_id(id)
}

/// Estado dos hooks do Tokibi nas pastas dos agentes do OpenBot (somente leitura).
///
/// # Parâmetros
/// - `window`: janela Tauri que precisa ser a principal (entrada).
#[tauri::command]
pub(crate) fn get_openbot_hooks_status(
    window: WebviewWindow<Wry>,
) -> Result<crate::openbot_hooks::OpenBotHooksStatusDto, String> {
    require_allowed_window(&window, false)?;
    crate::openbot_hooks::status(&openbot_friendly_name).map_err(str::to_owned)
}

/// Prévia (diff) da instalação dos hooks nas pastas dos agentes do OpenBot. Não grava nada.
///
/// # Parâmetros
/// - `window`: janela Tauri que precisa ser a principal (entrada).
#[tauri::command]
pub(crate) fn preview_openbot_hooks_install(
    window: WebviewWindow<Wry>,
) -> Result<crate::openbot_hooks::OpenBotHooksPreviewDto, String> {
    require_allowed_window(&window, false)?;
    let exe = std::env::current_exe()
        .map_err(|_| "ai_hook_executable_missing".to_owned())?
        .to_string_lossy()
        .to_string();
    crate::openbot_hooks::preview_install(&exe).map_err(str::to_owned)
}

/// Instala (opt-in, após o clique do usuário) os hooks do Tokibi nas pastas dos agentes do OpenBot, com backup
/// `.tokibi-bak` e sem apagar nada que seja de outros programas.
///
/// # Parâmetros
/// - `window`: janela Tauri que precisa ser a principal (entrada).
#[tauri::command]
pub(crate) fn install_openbot_hooks(
    window: WebviewWindow<Wry>,
) -> Result<crate::openbot_hooks::OpenBotHooksStatusDto, String> {
    require_allowed_window(&window, false)?;
    let exe = std::env::current_exe()
        .map_err(|_| "ai_hook_executable_missing".to_owned())?
        .to_string_lossy()
        .to_string();
    crate::openbot_hooks::install_all(&exe, &openbot_friendly_name).map_err(str::to_owned)
}

/// Desfaz a instalação: remove só os hooks do Tokibi das pastas dos agentes do OpenBot.
///
/// # Parâmetros
/// - `window`: janela Tauri que precisa ser a principal (entrada).
#[tauri::command]
pub(crate) fn uninstall_openbot_hooks(
    window: WebviewWindow<Wry>,
) -> Result<crate::openbot_hooks::OpenBotHooksStatusDto, String> {
    require_allowed_window(&window, false)?;
    crate::openbot_hooks::uninstall_all(&openbot_friendly_name).map_err(str::to_owned)
}

/// Estado dos hooks do Codex (`<agente>\.codex\hooks.json`) nas pastas dos agentes do OpenBot (somente leitura).
/// Usa a mesma implementação do Claude, só trocando o CLI; não toca em `CODEX_HOME/config.toml`.
///
/// # Parâmetros
/// - `window`: janela Tauri que precisa ser a principal (entrada).
#[tauri::command]
pub(crate) fn get_openbot_codex_hooks_status(
    window: WebviewWindow<Wry>,
) -> Result<crate::openbot_hooks::OpenBotHooksStatusDto, String> {
    require_allowed_window(&window, false)?;
    crate::openbot_hooks::status_for(crate::openbot_hooks::Provider::Codex, &openbot_friendly_name)
        .map_err(str::to_owned)
}

/// Prévia (diff) da instalação dos hooks do Codex nas pastas dos agentes do OpenBot. Não grava nada.
///
/// # Parâmetros
/// - `window`: janela Tauri que precisa ser a principal (entrada).
#[tauri::command]
pub(crate) fn preview_openbot_codex_hooks_install(
    window: WebviewWindow<Wry>,
) -> Result<crate::openbot_hooks::OpenBotHooksPreviewDto, String> {
    require_allowed_window(&window, false)?;
    let exe = std::env::current_exe()
        .map_err(|_| "ai_hook_executable_missing".to_owned())?
        .to_string_lossy()
        .to_string();
    crate::openbot_hooks::preview_install_for(crate::openbot_hooks::Provider::Codex, &exe).map_err(str::to_owned)
}

/// Instala (opt-in, só após o clique do usuário na prévia) os hooks do Codex em `<agente>\.codex\hooks.json`,
/// com backup `.tokibi-bak` e sem apagar hooks de outros programas. Não escreve em `CODEX_HOME/config.toml`:
/// a confiança da pasta e a aprovação do hook (`/hooks`) continuam sendo feitas pelo usuário no Codex.
///
/// # Parâmetros
/// - `window`: janela Tauri que precisa ser a principal (entrada).
#[tauri::command]
pub(crate) fn install_openbot_codex_hooks(
    window: WebviewWindow<Wry>,
) -> Result<crate::openbot_hooks::OpenBotHooksStatusDto, String> {
    require_allowed_window(&window, false)?;
    let exe = std::env::current_exe()
        .map_err(|_| "ai_hook_executable_missing".to_owned())?
        .to_string_lossy()
        .to_string();
    crate::openbot_hooks::install_all_for(crate::openbot_hooks::Provider::Codex, &exe, &openbot_friendly_name)
        .map_err(str::to_owned)
}

/// Desfaz a instalação do Codex: remove só os hooks do Tokibi (e o `hooks.json` que o próprio Tokibi criou e que ficou vazio).
///
/// # Parâmetros
/// - `window`: janela Tauri que precisa ser a principal (entrada).
#[tauri::command]
pub(crate) fn uninstall_openbot_codex_hooks(
    window: WebviewWindow<Wry>,
) -> Result<crate::openbot_hooks::OpenBotHooksStatusDto, String> {
    require_allowed_window(&window, false)?;
    crate::openbot_hooks::uninstall_all_for(crate::openbot_hooks::Provider::Codex, &openbot_friendly_name)
        .map_err(str::to_owned)
}

/// Escolhe a pasta onde ficam os agentes do OpenBot (outro usuário/instalação). `None` ou vazio volta ao padrão.
/// A pasta é validada no Rust (caminho absoluto, sem `..`, pasta real).
///
/// # Parâmetros
/// - `window`: janela Tauri que precisa ser a principal (entrada).
/// - `path`: caminho escolhido, ou `None` para o padrão (entrada).
#[tauri::command]
pub(crate) fn set_openbot_agents_root(
    window: WebviewWindow<Wry>,
    path: Option<String>,
) -> Result<crate::openbot_hooks::OpenBotHooksStatusDto, String> {
    require_allowed_window(&window, false)?;
    crate::openbot_hooks::set_root(path.as_deref()).map_err(str::to_owned)?;
    crate::openbot_hooks::status(&openbot_friendly_name).map_err(str::to_owned)
}

/// Estado do pet como o app o entrega (e como a placa o reporta no `hello`).
#[derive(Debug, Clone, Copy, serde::Deserialize, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct DeckPetStateDto {
    pub tokens: u32,
    pub hearts: u8,
    pub joy: u8,
    pub energy: u8,
    pub coins: u16,
    pub ai: u8,
    pub scene: u8,
    pub sleep: bool,
}

impl From<DeckPetStateDto> for PetSnapshot {
    fn from(d: DeckPetStateDto) -> Self {
        PetSnapshot {
            tokens: d.tokens,
            hearts: d.hearts,
            joy: d.joy,
            energy: d.energy,
            coins: d.coins,
            ai: d.ai,
            scene: d.scene,
            sleep: d.sleep,
        }
    }
}

fn board_pet_event_json(e: &BoardPetEvent) -> Value {
    let board = e.snapshot.map(|s| {
        json!({"tokens": s.tokens, "hearts": s.hearts, "joy": s.joy, "energy": s.energy, "coins": s.coins, "sleep": s.sleep})
    });
    json!({"cmd": e.cmd, "arg": e.arg, "board": board})
}

/// Troca de dados do pet com a placa: o app entrega o estado atual (vai à placa no próximo envio) e recebe o que a placa
/// pediu desde a última vez (toques, fim do Brincar e o `hello` da placa ainda sozinha).
///
/// # Parâmetros
/// - `window`: janela Tauri principal (entrada).
/// - `state`: estado do pet no app, ou `None` para só buscar os eventos (entrada).
///
/// # Retorno
/// Lista de eventos `{cmd, arg, board}` em ordem de chegada.
#[tauri::command]
pub(crate) fn deck_pet_exchange(
    window: WebviewWindow<Wry>,
    state: Option<DeckPetStateDto>,
) -> Result<Vec<Value>, String> {
    require_allowed_window(&window, true)?;
    if let Some(s) = state {
        deck_pet().set_state(s.into());
    }
    Ok(deck_pet().take_events().iter().map(board_pet_event_json).collect())
}

/// Retorna somente o estado de mídia que a ilha e o widget da taskbar precisam apresentar.
///
/// # Parâmetros
/// - `window`: janela Tauri cuja identidade precisa ser main ou dock para receber o recorte (entrada).
/// - `app`: handle usado para ler os caches locais do player Tokibi e do Windows SMTC.
///
/// # Retorno
/// Snapshot de mídia versionado e limitado, sem expor configuração, credenciais ou telemetria do Hub.
#[tauri::command]
pub(crate) fn get_gadgets_media_playback_state(
    window: WebviewWindow<Wry>,
    app: AppHandle,
) -> Result<GadgetsMediaPlaybackStateV1, String> {
    require_allowed_window(&window, true)?;
    let manager = hub_manager(&app)?;
    let (cached_dev, state_revision) = {
        let guard = match manager.inner.lock() {
            Ok(guard) => guard,
            Err(poisoned) => poisoned.into_inner(),
        };
        (guard.cached_dev_metrics, guard.state_revision)
    };
    let smtc = manager.media_smtc.current_snapshot();
    let mut signals = collect_live_signals(&app, false, cached_dev, Some(&smtc));
    signals.state_revision = state_revision;
    Ok(media_playback_state_from_signals(&signals))
}

/// Valida toda a configuração (colisões `12×6`, atalhos, regras e preferências) e persiste atomicamente em disco.
#[tauri::command]
pub(crate) fn save_gadgets_hub_config(
    window: WebviewWindow<Wry>,
    app: AppHandle,
    config: GadgetsPersistedConfigV1,
) -> Result<GadgetsHubSnapshotV1, String> {
    require_allowed_window(&window, false)?;
    let mgr = hub_manager(&app)?;
    let (prev_weather, prev_ai) = {
        let guard = match mgr.inner.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        (
            guard.engine.config().general.weather.clone(),
            guard.engine.config().general.ai.clone(),
        )
    };
    let saved = mgr.mutate_and_broadcast(&app, "gadgets_hub.config.save", true, |inner| {
        inner.engine.apply_config(config)
    })?;
    if saved.config.general.weather != prev_weather {
        if let Some(weather_mgr) = app.try_state::<WeatherRuntimeManager>() {
            weather_mgr.apply_preferences_from_hub(&app, &saved.config.general.weather, true);
        }
    }
    if saved.config.general.ai != prev_ai {
        mgr.ai_telemetry
            .trigger_background_refresh(false, Some(saved.config.general.ai.clone()));
    } else {
        mgr.ai_telemetry.update_config(&saved.config.general.ai);
    }
    mgr.reconfigure_webhook_listeners();
    mgr.reconfigure_network_monitoring();
    let updated = mgr.build_snapshot(&app);
    emit_main_event(&app, GADGETS_HUB_STATE_EVENT, &updated);
    Ok(updated)
}

/// Restaura a configuração completa para o conjunto padrão de fábrica (`9` páginas, `12` atalhos e `3` regras).
#[tauri::command]
pub(crate) fn reset_gadgets_hub_config(
    window: WebviewWindow<Wry>,
    app: AppHandle,
) -> Result<GadgetsHubSnapshotV1, String> {
    require_allowed_window(&window, false)?;
    let mgr = hub_manager(&app)?;
    mgr.mutate_and_broadcast(&app, "gadgets_hub.config.reset", true, |inner| {
        inner.engine.apply_config(default_gadgets_config())
    })?;
    mgr.reconfigure_webhook_listeners();
    mgr.reconfigure_network_monitoring();
    let updated = mgr.build_snapshot(&app);
    emit_main_event(&app, GADGETS_HUB_STATE_EVENT, &updated);
    Ok(updated)
}

/// Valida JSON bruto enviado pela aba `Avançado` rejeitando entradas acima do teto ou sem campos obrigatórios.
#[tauri::command]
pub(crate) fn apply_gadgets_hub_json(
    window: WebviewWindow<Wry>,
    app: AppHandle,
    raw_json: String,
) -> Result<GadgetsHubSnapshotV1, String> {
    require_allowed_window(&window, false)?;
    if raw_json.len() > GADGETS_MAX_CONFIG_BYTES {
        return Err("gadgets_hub_json_too_large".to_owned());
    }
    let mut parsed_val: Value =
        serde_json::from_str(&raw_json).map_err(|_| "gadgets_hub_json_invalid".to_owned())?;
    let Some(obj) = parsed_val.as_object_mut() else {
        return Err("gadgets_hub_json_must_be_object".to_owned());
    };
    obj.remove("securityBoundary");
    if !obj.contains_key("schemaVersion") {
        obj.insert(
            "schemaVersion".to_owned(),
            Value::Number(GADGETS_HUB_SCHEMA_VERSION.into()),
        );
    }

    let mgr = hub_manager(&app)?;
    let prev_weather = {
        let guard = match mgr.inner.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        guard.engine.config().general.weather.clone()
    };
    let applied = mgr.mutate_and_broadcast(&app, "gadgets_hub.json.apply", true, |inner| {
        let base = serde_json::to_value(inner.engine.config())
            .map_err(|_| "gadgets_hub_serialize_failed")?;
        let mut merged = base;
        if let Some(dst) = merged.as_object_mut() {
            // Copia apenas chaves de configuração permitidas (pages/shortcuts/rules/general) sobre o documento atual.
            for allowed_key in ["schemaVersion", "pages", "shortcuts", "rules", "general"] {
                if let Some(next_val) = obj.get(allowed_key) {
                    dst.insert(allowed_key.to_owned(), next_val.clone());
                }
            }
        }
        let next_cfg: GadgetsPersistedConfigV1 =
            serde_json::from_value(merged).map_err(|_| "gadgets_hub_json_schema_invalid")?;
        inner.engine.apply_config(next_cfg)
    })?;
    if applied.config.general.weather != prev_weather {
        if let Some(weather_mgr) = app.try_state::<WeatherRuntimeManager>() {
            weather_mgr.apply_preferences_from_hub(&app, &applied.config.general.weather, true);
        }
    }
    mgr.reconfigure_webhook_listeners();
    mgr.reconfigure_network_monitoring();
    let updated = mgr.build_snapshot(&app);
    emit_main_event(&app, GADGETS_HUB_STATE_EVENT, &updated);
    Ok(updated)
}

/// Executa ou testa um atalho cadastrado apenas por seu `shortcut_id` allowlisted (`Program`, `Url`, `Command`, `Macro`).
#[tauri::command]
pub(crate) fn test_gadgets_shortcut(
    window: WebviewWindow<Wry>,
    app: AppHandle,
    shortcut_id: String,
) -> Result<GadgetsHubSnapshotV1, String> {
    require_allowed_window(&window, false)?;
    let clean_id = sanitize_plain_text(&shortcut_id, 40);
    let mgr = hub_manager(&app)?;
    let (_, hhmm) = current_local_date_and_time();
    let sc = {
        let mut guard = match mgr.inner.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        let triggered: GadgetsShortcutV1 = guard.engine.trigger_shortcut(&clean_id)?;
        triggered
    };
    let exec_res = execute_shortcut_safely(&app, &mgr.telemetry, &mgr.media_smtc, &mgr.inner, &sc);
    let detail_text = match &exec_res {
        Ok(d) if !d.is_empty() => format!("{} · {d}", sc.label),
        Ok(_) => format!("{} executado no Windows.", sc.label),
        Err(code) => format!("{} falhou ({code}).", sc.label),
    };
    let _ = mgr.mutate_and_broadcast(&app, "gadgets_hub.shortcut.exec", true, |inner| {
        inner.engine.record_notification(GadgetsNotificationItemV1 {
            title: "Atalho".to_owned(),
            text: detail_text.clone(),
            level: if exec_res.is_ok() { "ok" } else { "warn" }.to_owned(),
            at: hhmm,
        });
        inner.bump_sync_event(Some(&detail_text), false);
        Ok(())
    });
    exec_res.map_err(str::to_owned)?;
    Ok(mgr.build_snapshot(&app))
}

/// Ativa o estado de teste de uma regra no avaliador em memória sem expor execução externa.
#[tauri::command]
pub(crate) fn test_gadgets_rule(
    window: WebviewWindow<Wry>,
    app: AppHandle,
    rule_id: String,
) -> Result<GadgetsHubSnapshotV1, String> {
    require_allowed_window(&window, false)?;
    let clean_id = sanitize_plain_text(&rule_id, 40);
    hub_manager(&app)?.mutate_and_broadcast(&app, "gadgets_hub.rule.test", false, |inner| {
        inner.engine.force_test_rule(&clean_id)
    })
}

/// Pausa globalmente as regras por `1 hora` ou retoma imediatamente.
#[tauri::command]
pub(crate) fn toggle_gadgets_rules_pause(
    window: WebviewWindow<Wry>,
    app: AppHandle,
    paused: bool,
) -> Result<GadgetsHubSnapshotV1, String> {
    require_allowed_window(&window, false)?;
    let now_epoch = current_unix_epoch_seconds();
    hub_manager(&app)?.mutate_and_broadcast(&app, "gadgets_hub.rules.pause", false, |inner| {
        inner.engine.set_rules_paused(paused, now_epoch);
        Ok(())
    })
}

/// Rotaciona o segredo do servidor webhook no Cofre de Credenciais Windows retornando apenas a nova máscara.
#[tauri::command]
pub(crate) fn rotate_gadgets_webhook_token(
    window: WebviewWindow<Wry>,
    app: AppHandle,
) -> Result<GadgetsHubSnapshotV1, String> {
    require_allowed_window(&window, false)?;
    let summary = rotate_webhook_token_in_vault().map_err(str::to_owned)?;
    let mgr = hub_manager(&app)?;
    mgr.webhook_server.revoke_mobile_sessions();
    mgr.mutate_and_broadcast(&app, "gadgets_hub.vault.rotate", false, |inner| {
        inner.vault_summary = summary;
        Ok(())
    })
}

/// Emite ticket efêmero de uso único (`120s`) em RAM para pareamento direto via QR Code sem expor chave do Cofre.
#[tauri::command]
pub(crate) fn issue_gadgets_qr_pairing_ticket(
    window: WebviewWindow<Wry>,
    app: AppHandle,
) -> Result<GadgetsQrPairingTicketV1, String> {
    require_allowed_window(&window, false)?;
    let mgr = hub_manager(&app)?;
    let (code, lan_ip, fp, lan_port) = mgr
        .webhook_server
        .issue_qr_pairing_ticket()
        .map_err(str::to_owned)?;
    let fp_hex: String = fp.chars().filter(|c| c.is_ascii_hexdigit()).collect();
    let android_app_url = format!(
        "tokibi://pair?host=https://{lan_ip}:{lan_port}&pair={code}&fp={fp_hex}"
    );
    let web_pwa_url = format!("https://{lan_ip}:{lan_port}/?pair={code}");
    let op_id = OperationalLogger::new_operation_id();
    if let Ok(guard) = mgr.inner.lock() {
        let _ = guard.diagnostics.record(LogEvent {
            component: "gadgets_hub",
            event: "gadgets_hub.qr_pairing.issued",
            severity: LogSeverity::Info,
            operation_id: &op_id,
            stage: "issue",
            outcome: "succeeded",
            error_code: None,
            provider_id: None,
            platform_code: None,
            duration_ms: None,
        });
    }
    Ok(GadgetsQrPairingTicketV1 {
        code,
        android_app_url,
        web_pwa_url,
        tls_fingerprint: fp,
        expires_in_sec: 120,
    })
}

/// Registra um valor de demonstração (`"demo"`) ou notificação (`"notify"`) local simulando `/api/push` & `/api/notify`.
#[tauri::command]
pub(crate) fn push_gadgets_webhook_test(
    window: WebviewWindow<Wry>,
    app: AppHandle,
    kind: String,
) -> Result<GadgetsHubSnapshotV1, String> {
    require_allowed_window(&window, false)?;
    let (today, hhmm) = current_local_date_and_time();
    let now_epoch = current_unix_epoch_seconds();
    let mode = kind.trim();
    hub_manager(&app)?.mutate_and_broadcast(
        &app,
        "gadgets_hub.webhook.test",
        false,
        |inner| {
            inner.test_seq = inner.test_seq.saturating_add(1);
            match mode {
                "demo" => {
                    let pct = 25 + ((inner.test_seq * 17) % 70);
                    inner.engine.record_webhook_value(GadgetsWebhookValueV1 {
                        key: "demo".to_owned(),
                        value_display: pct.to_string(),
                        unit: "%".to_owned(),
                        sub: format!("enviado {hhmm}"),
                        level: "ok".to_owned(),
                        updated_at: format!("{today} {hhmm}"),
                        updated_at_epoch: now_epoch,
                        expires_at_epoch: None,
                    });
                    Ok(())
                }
                "notify" => {
                    inner.engine.record_notification(GadgetsNotificationItemV1 {
                        title: "Teste Webhook".to_owned(),
                        text: "Notificação local registrada no Hub Gadgets.".to_owned(),
                        level: "ok".to_owned(),
                        at: hhmm,
                    });
                    Ok(())
                }
                _ => Err("unknown_webhook_test_kind"),
            }
        },
    )
}

/// Copia o segredo de webhook do Cofre Windows diretamente para o Clipboard do sistema sem enviá-lo ao renderer.
#[tauri::command]
pub(crate) fn copy_gadgets_webhook_token(
    window: WebviewWindow<Wry>,
    app: AppHandle,
) -> Result<GadgetsHubSnapshotV1, String> {
    require_allowed_window(&window, false)?;
    let mgr = hub_manager(&app)?;
    let op_id = OperationalLogger::new_operation_id();
    let copy_res = copy_webhook_token_to_windows_clipboard();
    {
        let guard = match mgr.inner.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        let (outcome, severity, err_code) = match &copy_res {
            Ok(()) => ("succeeded", LogSeverity::Info, None),
            Err(code) => ("failed", LogSeverity::Warn, Some(*code)),
        };
        let _ = guard.diagnostics.record(LogEvent {
            component: "gadgets_hub",
            event: "gadgets_hub.vault.clipboard_copy",
            severity,
            operation_id: &op_id,
            stage: "clipboard",
            outcome,
            error_code: err_code,
            provider_id: None,
            platform_code: None,
            duration_ms: None,
        });
    }
    copy_res.map_err(str::to_owned)?;
    Ok(mgr.build_snapshot(&app))
}

/// Remove uma chave específica (`Some(key)`) ou todos os valores push recebidos em memória.
#[tauri::command]
pub(crate) fn delete_gadgets_webhook_value(
    window: WebviewWindow<Wry>,
    app: AppHandle,
    key: Option<String>,
) -> Result<GadgetsHubSnapshotV1, String> {
    require_allowed_window(&window, false)?;
    hub_manager(&app)?.mutate_and_broadcast(
        &app,
        "gadgets_hub.webhook.delete",
        false,
        |inner| {
            match key.as_deref() {
                Some(k) => {
                    let clean = sanitize_plain_text(k, 48);
                    let _ = inner.engine.delete_webhook_value(&clean);
                }
                None => inner.engine.clear_webhook_values(),
            }
            Ok(())
        },
    )
}

/// Alterna em tempo real o listener HTTPS LAN TLS (`0.0.0.0:<porta+1>`) e persiste a preferência com segurança.
#[tauri::command]
pub(crate) fn set_gadgets_webhook_lan(
    window: WebviewWindow<Wry>,
    app: AppHandle,
    enabled: bool,
    port: Option<u16>,
) -> Result<GadgetsHubSnapshotV1, String> {
    require_allowed_window(&window, false)?;
    let mgr = hub_manager(&app)?;
    mgr.mutate_and_broadcast(&app, "gadgets_hub.webhook.lan_toggle", true, |inner| {
        let mut next_cfg = inner.engine.config().clone();
        next_cfg.general.webhook_lan_enabled = enabled;
        if let Some(p) = port {
            next_cfg.general.webhook_port = p.clamp(1024, u16::MAX - 1);
        }
        inner.engine.apply_config(next_cfg)
    })?;
    mgr.reconfigure_webhook_listeners();
    mgr.reconfigure_network_monitoring();
    let updated = mgr.build_snapshot(&app);
    emit_main_event(&app, GADGETS_HUB_STATE_EVENT, &updated);
    Ok(updated)
}

/// Sincroniza a página ativa atual do Hub com backend (`POST /api/goto` / cliques na interface).
#[tauri::command]
pub(crate) fn set_gadgets_active_page(
    window: WebviewWindow<Wry>,
    app: AppHandle,
    page_id: String,
) -> Result<GadgetsHubSnapshotV1, String> {
    require_allowed_window(&window, false)?;
    let clean_id = sanitize_plain_text(&page_id, 48);
    hub_manager(&app)?.mutate_and_broadcast(
        &app,
        "gadgets_hub.page.focus",
        false,
        |inner| {
            let _ = inner.engine.set_active_page(&clean_id)?;
            Ok(())
        },
    )
}

/// Habilita ou suspende a transmissão em taxa rápida (`2s`) de telemetria Windows enquanto a aba está visível.
#[tauri::command]
pub(crate) fn set_gadgets_telemetry_streaming(
    window: WebviewWindow<Wry>,
    app: AppHandle,
    active: bool,
) -> Result<GadgetsHubSnapshotV1, String> {
    require_allowed_window(&window, false)?;
    let mgr = hub_manager(&app)?;
    mgr.telemetry.set_streaming_active(active);
    Ok(mgr.build_snapshot(&app))
}

/// Executa comando fechado de controle WASAPI (`MasterVolume`, `MicMute`, `AppVolume`, etc.) sem shell.
#[tauri::command]
pub(crate) fn set_gadgets_audio_control(
    window: WebviewWindow<Wry>,
    app: AppHandle,
    command: GadgetsAudioControlCommandV1,
) -> Result<GadgetsHubSnapshotV1, String> {
    require_allowed_window(&window, false)?;
    let mgr = hub_manager(&app)?;
    let op_id = OperationalLogger::new_operation_id();
    let res = mgr.telemetry.apply_audio_control(command);
    {
        let guard = match mgr.inner.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        let (outcome, severity, err_code) = match &res {
            Ok(()) => ("succeeded", LogSeverity::Info, None),
            Err(code) => ("failed", LogSeverity::Warn, Some(*code)),
        };
        let _ = guard.diagnostics.record(LogEvent {
            component: "gadgets_telemetry",
            event: "gadgets_hub.control.audio",
            severity,
            operation_id: &op_id,
            stage: "execute",
            outcome,
            error_code: err_code,
            provider_id: None,
            platform_code: None,
            duration_ms: None,
        });
    }
    res.map_err(str::to_owned)?;
    let snap = mgr.build_snapshot(&app);
    emit_main_event(&app, GADGETS_HUB_STATE_EVENT, &snap);
    let _ = mgr.webhook_server.notify_state_changed();
    Ok(snap)
}

/// Executa transporte SMTC fechado e sincroniza o Preview, o dock, o widget da taskbar e o Mobile.
///
/// # Parâmetros
/// - `window`: janela Tauri de origem; main pode usar as ações globais autorizadas e dock recebe somente transporte básico.
/// - `app`: handle emprestado para consultar o controlador, o agregador e emitir estados sincronizados.
/// - `action`: texto convertido em ação fechada e sanitizado antes de ser encaminhado ao SMTC.
/// - `position_sec`: posição opcional em segundos para seek; o adaptador aceita somente o intervalo 0..=86400.
///
/// # Retorno
/// Snapshot atualizado do Hub; códigos estáveis indicam origem não autorizada, ação inválida ou sessão SMTC indisponível.
///
/// # Efeitos
/// Pode controlar o player selecionado no Windows, publicar eventos locais, atualizar o widget ativo e avisar o servidor que atende o APK.
#[tauri::command]
pub(crate) fn control_gadgets_media(
    window: WebviewWindow<Wry>,
    app: AppHandle,
    action: String,
    position_sec: Option<u32>,
) -> Result<GadgetsHubSnapshotV1, String> {
    require_allowed_window(&window, true)?;
    let mgr = hub_manager(&app)?;
    let clean_action = sanitize_plain_text(&action, 16).to_ascii_lowercase();
    // O dock recebe somente os quatro controles de transporte necessários à reprodução global.
    if window.label() == "dock"
        && !matches!(clean_action.as_str(), "playpause" | "next" | "prev" | "seek")
    {
        return Err("gadgets_media_dock_action_forbidden".to_owned());
    }
    let op_id = OperationalLogger::new_operation_id();
    let res = control_desktop_or_smtc_media(&app, &mgr.media_smtc, &clean_action, position_sec);
    {
        let mut guard = match mgr.inner.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        let (outcome, severity, err_code) = match &res {
            Ok(_) => ("succeeded", LogSeverity::Info, None),
            Err(code) => ("failed", LogSeverity::Warn, Some(*code)),
        };
        let _ = guard.diagnostics.record(LogEvent {
            component: "gadgets_media_smtc",
            event: "gadgets_hub.control.media",
            severity,
            operation_id: &op_id,
            stage: "execute",
            outcome,
            error_code: err_code,
            provider_id: None,
            platform_code: None,
            duration_ms: None,
        });
        if res.is_ok() {
            let toast = match clean_action.as_str() {
                "next" => "Próxima faixa",
                "prev" | "previous" => "Faixa anterior",
                "seek" => "Posição atualizada",
                _ => "Reproduzir / Pausar",
            };
            guard.bump_sync_event(Some(toast), false);
        }
    }
    res.map_err(str::to_owned)?;
    let snap = mgr.build_snapshot(&app);
    let diagnostics = {
        let guard = match mgr.inner.lock() {
            Ok(guard) => guard,
            Err(poisoned) => poisoned.into_inner(),
        };
        guard.diagnostics.clone()
    };
    publish_media_playback_to_surfaces(
        &app,
        media_playback_state_from_signals(&snap.live_signals),
        &diagnostics,
    );
    emit_main_event(&app, GADGETS_HUB_STATE_EVENT, &snap);
    let _ = mgr.webhook_server.notify_state_changed();
    Ok(snap)
}

/// Dispara reação compartilhada `"cast"` e aviso do Companion `1:1` simultaneamente entre Pré-visualização Desktop e Mobile.
#[tauri::command]
pub(crate) fn trigger_gadgets_companion_interact(
    window: WebviewWindow<Wry>,
    app: AppHandle,
) -> Result<GadgetsHubSnapshotV1, String> {
    require_allowed_window(&window, false)?;
    let mgr = hub_manager(&app)?;
    {
        let mut guard = match mgr.inner.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        guard.bump_sync_event(Some("Tokibi · Magia ao toque!"), true);
    }
    let snap = mgr.build_snapshot(&app);
    emit_main_event(&app, GADGETS_HUB_STATE_EVENT, &snap);
    let _ = mgr.webhook_server.notify_state_changed();
    Ok(snap)
}

/// Ajusta brilho percentual (`0..=100`) de um monitor conhecido via DDC/CI ou WMI.
#[tauri::command]
pub(crate) fn set_gadgets_display_brightness(
    window: WebviewWindow<Wry>,
    app: AppHandle,
    monitor_id: String,
    percent: u8,
) -> Result<GadgetsHubSnapshotV1, String> {
    require_allowed_window(&window, false)?;
    let mgr = hub_manager(&app)?;
    let op_id = OperationalLogger::new_operation_id();
    let res = mgr
        .telemetry
        .apply_display_brightness(&monitor_id, percent.min(100));
    {
        let guard = match mgr.inner.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        let (outcome, severity, err_code) = match &res {
            Ok(()) => ("succeeded", LogSeverity::Info, None),
            Err(code) => ("failed", LogSeverity::Warn, Some(*code)),
        };
        let _ = guard.diagnostics.record(LogEvent {
            component: "gadgets_telemetry",
            event: "gadgets_hub.control.brightness",
            severity,
            operation_id: &op_id,
            stage: "execute",
            outcome,
            error_code: err_code,
            provider_id: None,
            platform_code: None,
            duration_ms: None,
        });
    }
    res.map_err(str::to_owned)?;
    let snap = mgr.build_snapshot(&app);
    emit_main_event(&app, GADGETS_HUB_STATE_EVENT, &snap);
    let _ = mgr.webhook_server.notify_state_changed();
    Ok(snap)
}

/// Alterna o esquema/plano de energia Windows para um GUID enumerado pela telemetria local.
#[tauri::command]
pub(crate) fn set_gadgets_power_plan(
    window: WebviewWindow<Wry>,
    app: AppHandle,
    plan_guid: String,
) -> Result<GadgetsHubSnapshotV1, String> {
    require_allowed_window(&window, false)?;
    let mgr = hub_manager(&app)?;
    let op_id = OperationalLogger::new_operation_id();
    let res = mgr.telemetry.apply_power_plan(&plan_guid);
    {
        let guard = match mgr.inner.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        let (outcome, severity, err_code) = match &res {
            Ok(()) => ("succeeded", LogSeverity::Info, None),
            Err(code) => ("failed", LogSeverity::Warn, Some(*code)),
        };
        let _ = guard.diagnostics.record(LogEvent {
            component: "gadgets_telemetry",
            event: "gadgets_hub.control.power_plan",
            severity,
            operation_id: &op_id,
            stage: "execute",
            outcome,
            error_code: err_code,
            provider_id: None,
            platform_code: None,
            duration_ms: None,
        });
    }
    res.map_err(str::to_owned)?;
    let snap = mgr.build_snapshot(&app);
    emit_main_event(&app, GADGETS_HUB_STATE_EVENT, &snap);
    let _ = mgr.webhook_server.notify_state_changed();
    Ok(snap)
}

/// Executa comando fechado do Control Deck Onda 2 (`DesktopAction`, `WindowLayout`, `Presentation`, `SoundCue`, `DisplayScene`, `AppConsoleKey`, `DevTaskAction`, `MediaSleepTimer`, `MediaMode`, `MediaSelectSource`).
#[tauri::command]
pub(crate) fn execute_gadgets_deck_command(
    window: WebviewWindow<Wry>,
    app: AppHandle,
    command: GadgetsDeckCommandV1,
) -> Result<GadgetsHubSnapshotV1, String> {
    require_allowed_window(&window, false)?;
    let mgr = hub_manager(&app)?;
    let op_id = OperationalLogger::new_operation_id();
    let res = execute_deck_command_with_deps(
        &app,
        &mgr.inner,
        &mgr.telemetry,
        &mgr.media_smtc,
        &mgr.dev_tasks,
        &mgr.sleep_timer,
        None,
        command,
    );
    {
        let mut guard = match mgr.inner.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        let (outcome, severity, err_code) = match &res {
            Ok(_) => ("succeeded", LogSeverity::Info, None),
            Err(code) => ("failed", LogSeverity::Warn, Some(*code)),
        };
        let _ = guard.diagnostics.record(LogEvent {
            component: "gadgets_deck",
            event: "gadgets_hub.deck.execute",
            severity,
            operation_id: &op_id,
            stage: "execute",
            outcome,
            error_code: err_code,
            provider_id: None,
            platform_code: None,
            duration_ms: None,
        });
        if let Ok(ref msg) = res {
            guard.bump_sync_event(Some(msg), false);
        }
    }
    res.map_err(str::to_owned)?;
    let snap = mgr.build_snapshot(&app);
    emit_main_event(&app, GADGETS_HUB_STATE_EVENT, &snap);
    let _ = mgr.webhook_server.notify_state_changed();
    Ok(snap)
}

/// Detecta binário `adb.exe`, dispositivos Android em USB e portas seriais COM ativas sem bloquear a UI.
#[tauri::command]
pub(crate) async fn probe_gadgets_device_bridges(
    window: WebviewWindow<Wry>,
    app: AppHandle,
) -> Result<GadgetsHubSnapshotV1, String> {
    require_allowed_window(&window, false)?;
    let mgr = hub_manager(&app)?.inner().clone();
    let conn = {
        let guard = match mgr.inner.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        guard.engine.config().general.connection.clone()
    };
    let bridges = mgr.device_bridges.clone();
    let _probe_status = tauri::async_runtime::spawn_blocking(move || bridges.probe_bridges(&conn))
        .await
        .map_err(|_| "gadgets_bridge_task_failed".to_owned())?;
    let snap = mgr.build_snapshot(&app);
    emit_main_event(&app, GADGETS_HUB_STATE_EVENT, &snap);
    Ok(snap)
}

/// Pareia o aparelho Android via USB (`adb reverse`), instala o APK oficial caso ausente (por padrão)
/// e opcionalmente seleciona página ativa e abre o aplicativo companheiro.
///
/// # Parâmetros
/// - `window`: janela Tauri chamadora validada pela política `main-only` (entrada).
/// - `app`: handle global do aplicativo para acessar estado e emitir snapshot (entrada).
/// - `page_id`: página alvo opcional a ativar antes do pareamento (entrada).
/// - `open_on_device`: quando `true`, abre o aplicativo diretamente na URL loopback USB (entrada).
/// - `auto_install_apk`: quando `Some(true)` ou `None`, instala o `.apk` embutido se ainda não existir no celular (entrada).
///
/// # Retorno
/// Snapshot atualizado do Hub ou código de erro fechado.
#[tauri::command]
pub(crate) async fn sync_gadgets_adb_device(
    window: WebviewWindow<Wry>,
    app: AppHandle,
    page_id: Option<String>,
    open_on_device: bool,
    auto_install_apk: Option<bool>,
) -> Result<GadgetsHubSnapshotV1, String> {
    require_allowed_window(&window, false)?;
    let mgr = hub_manager(&app)?.inner().clone();
    let (conn, active_page, loopback_port) = {
        let mut guard = match mgr.inner.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        if let Some(pid) = page_id.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            guard.engine.set_active_page(pid).map_err(str::to_owned)?;
        }
        (
            guard.engine.config().general.connection.clone(),
            guard.engine.active_page_id().to_owned(),
            mgr.webhook_server.current_status().loopback_port,
        )
    };
    let should_auto_install = auto_install_apk.unwrap_or(true);
    let bridges = mgr.device_bridges.clone();
    tauri::async_runtime::spawn_blocking(move || {
        bridges.sync_adb_device(
            &conn,
            loopback_port,
            &active_page,
            open_on_device,
            should_auto_install,
        )
    })
    .await
    .map_err(|_| "gadgets_bridge_task_failed".to_owned())??;

    let snap = mgr.build_snapshot(&app);
    emit_main_event(&app, GADGETS_HUB_STATE_EVENT, &snap);
    let _ = mgr.webhook_server.notify_state_changed();
    Ok(snap)
}

/// Instala o pacote oficial `Google.PlatformTools` (`adb.exe`) via `winget` sem shell e reavalia as bridges USB.
///
/// # Parâmetros
/// - `window`: janela Tauri chamadora validada pela política `main-only` (entrada).
/// - `app`: handle global do aplicativo para consultar configuração e emitir snapshot (entrada).
///
/// # Retorno
/// Snapshot atualizado já contendo o caminho detectado do `adb.exe` e aparelhos USB conectados.
#[tauri::command]
pub(crate) async fn install_adb_platform_tools(
    window: WebviewWindow<Wry>,
    app: AppHandle,
) -> Result<GadgetsHubSnapshotV1, String> {
    require_allowed_window(&window, false)?;
    let mgr = hub_manager(&app)?.inner().clone();
    let conn = {
        let guard = match mgr.inner.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        guard.engine.config().general.connection.clone()
    };
    let bridges = mgr.device_bridges.clone();
    tauri::async_runtime::spawn_blocking(move || bridges.install_adb_platform_tools(&conn))
        .await
        .map_err(|_| "gadgets_bridge_task_failed".to_owned())??;

    let snap = mgr.build_snapshot(&app);
    emit_main_event(&app, GADGETS_HUB_STATE_EVENT, &snap);
    Ok(snap)
}

/// Reavalia localmente quais ferramentas/programas externos da permit-list de widgets já estão instalados no PC.
///
/// # Parâmetros
/// - `window`: janela principal Tauri autorizada pela política `main-only` (entrada).
/// - `app`: handle do runtime para acessar bridges e publicar novo snapshot (entrada).
///
/// # Retorno
/// `GadgetsHubSnapshotV1` atualizado com a lista `widgetDependencies` recém-sondada.
#[tauri::command]
pub(crate) async fn probe_gadgets_widget_dependencies(
    window: WebviewWindow<Wry>,
    app: AppHandle,
) -> Result<GadgetsHubSnapshotV1, String> {
    require_allowed_window(&window, false)?;
    let mgr = hub_manager(&app)?.inner().clone();
    let adb_override = {
        let guard = match mgr.inner.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        guard.engine.config().general.connection.adb_path.clone()
    };
    let bridges = mgr.device_bridges.clone();
    tauri::async_runtime::spawn_blocking(move || {
        bridges.probe_widget_dependencies(&adb_override);
    })
    .await
    .map_err(|_| "gadgets_dependency_task_failed".to_owned())?;

    let snap = mgr.build_snapshot(&app);
    emit_main_event(&app, GADGETS_HUB_STATE_EVENT, &snap);
    Ok(snap)
}

/// Instala silenciosamente via `winget` uma dependência de widget validada contra a permit-list fechada no Rust.
///
/// # Parâmetros
/// - `window`: janela principal autorizada onde o usuário clicou em instalar (entrada).
/// - `app`: handle global do aplicativo para atualizar bridges, IA/GitHub e emitir eventos (entrada).
/// - `dependency_id`: identificador curto permitido pela permit-list (`github_cli`, `obs_studio`, etc., entrada).
///
/// # Retorno
/// Snapshot atualizado com o novo status da dependência instalada, ou código de falha fechado.
#[tauri::command]
pub(crate) async fn install_gadgets_widget_dependency(
    window: WebviewWindow<Wry>,
    app: AppHandle,
    dependency_id: String,
) -> Result<GadgetsHubSnapshotV1, String> {
    require_allowed_window(&window, false)?;
    let mgr = hub_manager(&app)?.inner().clone();
    let clean_id = dependency_id.trim().to_owned();
    let adb_override = {
        let guard = match mgr.inner.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        guard.engine.config().general.connection.adb_path.clone()
    };
    let bridges = mgr.device_bridges.clone();
    let id_for_worker = clean_id.clone();
    let res = tauri::async_runtime::spawn_blocking(move || {
        bridges.install_widget_dependency(&id_for_worker, &adb_override)
    })
    .await
    .map_err(|_| "gadgets_dependency_task_failed".to_owned())?;

    if matches!(clean_id.as_str(), "github_cli" | "claude_code" | "codex_cli") && res.is_ok() {
        mgr.ai_telemetry.trigger_background_refresh(true, None);
    }

    let snap = mgr.build_snapshot(&app);
    emit_main_event(&app, GADGETS_HUB_STATE_EVENT, &snap);
    res.map(|_| snap)
}

/// Abre com segurança no navegador padrão a página oficial da dependência de widget selecionada.
///
/// # Parâmetros
/// - `window`: janela principal autorizada pela política `main-only` (entrada).
/// - `dependency_id`: chave da dependência usada para resolver exclusivamente a URL fixa no backend Rust (entrada).
///
/// # Retorno
/// `Ok(())` após encaminhar ao shell Windows via `open_validated_external_url`, ou erro fechado.
#[tauri::command]
pub(crate) fn open_gadgets_dependency_url(
    window: WebviewWindow<Wry>,
    dependency_id: String,
) -> Result<(), String> {
    require_allowed_window(&window, false)?;
    let spec = lookup_widget_dependency_spec(&dependency_id)
        .ok_or_else(|| "unknown_widget_dependency".to_owned())?;
    open_validated_external_url(spec.download_url).map_err(str::to_owned)
}

/// Inicia um jogo Steam instalado localmente via protocolo seguro `steam://rungameid/<app_id>` validado no coletor.
///
/// # Parâmetros
/// - `window`: janela principal Tauri autorizada pela política `main-only` (entrada).
/// - `app`: handle global para consultar a lista de manifestos Steam locais detectados (entrada).
/// - `app_id`: identificador numérico positivo do jogo alvo (`> 0`, entrada).
///
/// # Retorno
/// Título do jogo iniciado quando presente nos manifestos locais ou erro fechado (`steam_game_not_installed`).
#[tauri::command]
pub(crate) fn launch_gadgets_steam_game(
    window: WebviewWindow<Wry>,
    app: AppHandle,
    app_id: u32,
) -> Result<String, String> {
    require_allowed_window(&window, false)?;
    let steam = app
        .try_state::<crate::steam_telemetry::SteamTelemetryHandle>()
        .ok_or_else(|| "steam_telemetry_unavailable".to_owned())?;
    steam.launch_installed_game(app_id).map_err(str::to_owned)
}

/// Instala via USB `adb install -r` o `.apk` companheiro oficial do Tokibi no aparelho Android selecionado.
#[tauri::command]
pub(crate) async fn install_gadgets_android_apk(
    window: WebviewWindow<Wry>,
    app: AppHandle,
) -> Result<GadgetsHubSnapshotV1, String> {
    require_allowed_window(&window, false)?;
    let mgr = hub_manager(&app)?.inner().clone();
    let (conn, loopback_port) = {
        let guard = match mgr.inner.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        (
            guard.engine.config().general.connection.clone(),
            mgr.webhook_server.current_status().loopback_port,
        )
    };
    let bridges = mgr.device_bridges.clone();
    tauri::async_runtime::spawn_blocking(move || bridges.install_android_apk(&conn, loopback_port))
        .await
        .map_err(|_| "gadgets_bridge_task_failed".to_owned())??;

    let snap = mgr.build_snapshot(&app);
    emit_main_event(&app, GADGETS_HUB_STATE_EVENT, &snap);
    Ok(snap)
}

/// Reúne os dados de um envio ao ESP32: página, configuração, sinais ao vivo, telemetria e relógio local.
///
/// Usado pelo comando manual e pelo envio automático ao deck. Com `board`, a página vem das páginas
/// próprias da placa; `page_id` de uma delas passa a ser a escolhida para os próximos envios.
fn collect_esp32_push_inputs(
    app: &AppHandle,
    mgr: &GadgetsHubRuntimeManager,
    page_id: Option<&str>,
    board: bool,
) -> (
    GadgetsPageV1,
    GadgetsPersistedConfigV1,
    GadgetsLiveSignalsV1,
    GadgetsSystemTelemetryV1,
    String,
) {
    let (cached_dev, ai_cfg, lyrics_on) = {
        let guard = match mgr.inner.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        (
                guard.cached_dev_metrics,
                guard.engine.config().general.ai.clone(),
                lyrics_lookup_enabled(guard.engine.config()),
            )
    };
    let smtc = mgr.media_smtc.current_snapshot();
    let mut signals = collect_live_signals(app, false, cached_dev, Some(&smtc));
    let mut system = mgr.telemetry.current_snapshot();
    let (_, hhmm) = current_local_date_and_time();
    let now_epoch = current_unix_epoch_seconds();
    // Mesmo enriquecimento que a tela do app recebe (cotas e sessões de IA, GitHub, tarefas de dev, letras, timer de
    // sono, jogo do Steam): sem isso a placa só via os dados crus e vários cartões ficavam vazios.
    enrich_wave2_telemetry_and_signals(
        app,
        &mgr.telemetry,
        &mgr.lyrics_cache,
        &mgr.dev_tasks,
        &mgr.sleep_timer,
        &mgr.ai_telemetry,
        &ai_cfg,
        lyrics_on,
        &mgr.webhook_server.current_status(),
        now_epoch,
        &mut signals,
        &mut system,
        None,
    );
    let day_code = current_local_day_code();

    let (mut page, config, anim, badge) = {
        let mut guard = match mgr.inner.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        guard.apply_sync_fields(&mut signals);
        let requested_id = page_id
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_owned);
        let cfg_snapshot = guard.engine.config().clone();
        let page = if board {
            if let Some(id) = requested_id
                .as_ref()
                .filter(|id| cfg_snapshot.board_pages.iter().any(|p| &p.id == *id))
            {
                guard.board_page_id = id.clone();
            }
            esp32_board_page(&cfg_snapshot, &guard.board_page_id)
        } else {
            let target_id =
                requested_id.unwrap_or_else(|| guard.engine.active_page_id().to_owned());
            cfg_snapshot
                .pages
                .iter()
                .find(|p| p.id == target_id)
                .cloned()
                .unwrap_or_else(|| cfg_snapshot.pages[0].clone())
        };
        let (rules, anim, badge) =
            guard
                .engine
                .evaluate_live_tick(now_epoch, &signals, &system, &hhmm, &day_code);
        signals.board_checklists = guard.panel_widgets.board_checklists(&page, &current_local_date_and_time().0);
        // Dados que os cartões de leitura da placa pegam do estado do app (avisos, valor enviado, regras).
        set_board_feed(BoardFeed {
            notifications: guard
                .engine
                .notifications()
                .iter()
                .take(5)
                .map(|n| (n.title.clone(), n.text.clone(), n.level.clone()))
                .collect(),
            push: guard.engine.webhooks().first().map(|v| {
                let value = if v.unit.is_empty() { v.value_display.clone() } else { format!("{} {}", v.value_display, v.unit) };
                (v.key.clone(), value, v.sub.clone())
            }),
            rules_live: u32::try_from(rules.len()).unwrap_or(u32::MAX),
            rules_paused: guard.engine.rules_paused_until_epoch().is_some(),
            phone_battery: guard.engine.webhooks().iter().find(|v| v.key == "phone_battery").and_then(|v| {
                let percent = v.value_display.trim().parse::<u8>().ok().filter(|p| *p <= 100)?;
                Some((percent, v.sub.to_lowercase().contains("carregando")))
            }),
        });
        (page, cfg_snapshot, anim, badge)
    };
    if board {
        // Converte apenas as listas JSON na cópia enviada à placa, cujo compositor lê uma frase por linha.
        for raw in page.board_widgets.iter_mut()
            .filter(|widget| widget.widget_type == "quote")
            .filter_map(|widget| widget.options.get_mut("quotes"))
        {
            if let Ok(lines) = serde_json::from_str::<Vec<String>>(raw) {
                *raw = lines.join("\n");
            }
        }
        // O Painel acompanha a página que a placa mostra, inclusive quando ela muda por um arrasto na própria placa.
        mgr.device_bridges.set_esp32_board_page(&page.id);
    }
    signals.companion_anim = anim;
    signals.companion_badge = badge.to_owned();
    (page, config, signals, system, hhmm)
}

/// Inicia o envio automático ao ESP32 Deck: reenvia o estado a cada ~1,5 s e na hora em que um agente muda.
///
/// Sem isso, a placa só recebia dados quando alguém apertava o botão manual do Hub. Fica parado quando não
/// há porta serial, quando o transporte é Wi-Fi ou quando existe a chave `deck-approvals-off.flag`
/// (liberar a COM para gravar o firmware).
fn spawn_paging_ticker(app: AppHandle) {
    let _ = std::thread::Builder::new()
        .name("tokibi-paging".to_owned())
        .spawn(move || {
            let mut panel_day = current_local_date_and_time().0;
            // Um passo por segundo: precisão suficiente para a contagem regressiva e o retorno.
            loop {
                std::thread::sleep(std::time::Duration::from_secs(1));
                let Ok(state) = hub_manager(&app) else {
                    continue;
                };
                let mgr = state.inner().clone();
                let (today, time) = current_local_date_and_time();
                let day_changed = today != panel_day;
                let (changed, refresh_desktop) = {
                    let mut guard = match mgr.inner.lock() {
                        Ok(g) => g,
                        Err(poisoned) => poisoned.into_inner(),
                    };
                    let now = current_unix_epoch_seconds();
                    let refresh_daily_cards = day_changed && PanelStore::has_daily_cards(&guard.engine.config().pages);
                    let mut changed = guard.engine.tick_paging(now) || refresh_daily_cards;
                    if changed {
                        guard.bump_sync_event(None, false);
                    }
                    // O pomodoro avança sozinho: aqui ele avisa quando o foco ou a pausa terminam.
                    let notice = guard.focus.tick(now, &today, &time);
                    if let Some(notice) = notice {
                        guard.bump_sync_event(Some(notice), false);
                        changed = true;
                    }
                    (changed, refresh_daily_cards || notice.is_some())
                };
                panel_day = today;
                if changed {
                    mgr.webhook_server.notify_state_changed();
                }
                if refresh_desktop {
                    let snapshot = mgr.build_snapshot(&app);
                    emit_main_event(&app, GADGETS_HUB_STATE_EVENT, &snapshot);
                }
            }
        });
}

fn spawn_deck_autopush(app: AppHandle) {
    let _ = std::thread::Builder::new()
        .name("tokibi-deck-autopush".to_owned())
        .spawn(move || {
            let mut last_version = u64::MAX;
            let mut last_pet_version = u64::MAX;
            let mut last_push = std::time::Instant::now();
            let mut next_allowed = std::time::Instant::now();
            // Segundo envio depois de um toque: o player e o Windows levam um instante para refletir a mudança.
            let mut echo_at: Option<std::time::Instant> = None;
            loop {
                std::thread::sleep(std::time::Duration::from_millis(80));
                // Toques nos cartões da placa: executa e devolve o resultado sem esperar o próximo ciclo.
                let actions = board_actions().take();
                if !actions.is_empty() {
                    if let Ok(state) = hub_manager(&app) {
                        let mgr = state.inner().clone();
                        for action in actions {
                            run_board_action(&app, &mgr, action);
                        }
                        mgr.webhook_server.notify_state_changed();
                        emit_main_event(&app, GADGETS_HUB_STATE_EVENT, &mgr.build_snapshot(&app));
                    }
                    last_version = u64::MAX;
                    next_allowed = std::time::Instant::now();
                    echo_at = Some(next_allowed + std::time::Duration::from_millis(700));
                }
                if echo_at.is_some_and(|at| std::time::Instant::now() >= at) {
                    echo_at = None;
                    last_version = u64::MAX;
                }
                let now = std::time::Instant::now();
                let version = deck_board().version();
                let pet_version = deck_pet().version();
                let due = version != last_version
                    || pet_version != last_pet_version
                    || now.duration_since(last_push) >= std::time::Duration::from_millis(1500);
                if !due || now < next_allowed {
                    continue;
                }
                let Ok(state) = hub_manager(&app) else {
                    next_allowed = now + std::time::Duration::from_secs(5);
                    continue;
                };
                let mgr = state.inner().clone();
                let cfg = {
                    let guard = match mgr.inner.lock() {
                        Ok(g) => g,
                        Err(poisoned) => poisoned.into_inner(),
                    };
                    guard.engine.config().clone()
                };
                if !mgr.device_bridges.esp32_autopush_ready(&cfg) {
                    // Sem porta ou desligado: não abre nada nem registra log; tenta de novo em alguns segundos.
                    next_allowed = now + std::time::Duration::from_secs(4);
                    continue;
                }
                let (page, config, signals, system, hhmm) = collect_esp32_push_inputs(&app, &mgr, None, true);
                last_version = version;
                last_pet_version = pet_version;
                last_push = std::time::Instant::now();
                if mgr
                    .device_bridges
                    .push_esp32_frame(&page, &config, &signals, &system, &hhmm, Some("state_json"))
                    .is_err()
                {
                    next_allowed = std::time::Instant::now() + std::time::Duration::from_secs(3);
                }
            }
        });
}

/// Executa o que um toque em um cartão da placa pediu, com as mesmas funções usadas pelo celular.
///
/// A placa só escolhe entre ações fixas; para atalhos ela manda a posição da tecla, e o PC resolve qual é
/// pela configuração salva. Comandos de energia continuam exigindo a permissão marcada no Painel.
fn run_board_action(app: &AppHandle, mgr: &GadgetsHubRuntimeManager, action: BoardAction) {
    let toast = match action {
        BoardAction::MediaPrevious => media_from_board(app, mgr, "prev", "Faixa anterior"),
        BoardAction::MediaPlayPause => media_from_board(app, mgr, "playpause", "Reproduzir / Pausar"),
        BoardAction::MediaNext => media_from_board(app, mgr, "next", "Próxima faixa"),
        BoardAction::Volume(percent) => mgr
            .telemetry
            .apply_audio_control(GadgetsAudioControlCommandV1::MasterVolume { percent })
            .map(|()| Some(format!("Volume PC: {percent}%"))),
        BoardAction::Mute => {
            let muted = !mgr.telemetry.current_snapshot().audio.master_muted;
            mgr.telemetry
                .apply_audio_control(GadgetsAudioControlCommandV1::MasterMute { muted })
                .map(|()| Some(if muted { "Saída silenciada" } else { "Saída ativa" }.to_owned()))
        }
        BoardAction::FocusToggle => apply_board_focus(mgr, PanelFocusAction::Toggle),
        BoardAction::FocusReset => apply_board_focus(mgr, PanelFocusAction::Reset),
        BoardAction::PagePrevious => board_page_step(mgr, -1),
        BoardAction::PageNext => board_page_step(mgr, 1),
        BoardAction::Key { page, col, row, index } => board_key(app, mgr, page, col, row, index),
        BoardAction::Level { page, col, row, index, percent } => {
            board_level(app, mgr, page, col, row, index, Some(percent))
        }
        BoardAction::LevelMute { page, col, row, index } => board_level(app, mgr, page, col, row, index, None),
    };
    if let Ok(mut guard) = mgr.inner.lock() {
        match toast {
            Ok(text) => guard.bump_sync_event(text.as_deref(), false),
            Err(code) => guard.bump_sync_event(Some(&format!("Toque na placa falhou ({code})")), false),
        }
    }
}

/// Aplica `action` ao Pomodoro da página que o host conhece como ativa na placa.
fn apply_board_focus(mgr: &GadgetsHubRuntimeManager, action: PanelFocusAction) -> Result<Option<String>, &'static str> {
    let mut guard = mgr.inner.lock().map_err(|_| "hub_lock_poisoned")?;
    let page = esp32_board_page(guard.engine.config(), &guard.board_page_id);
    let widget = page.board_widgets.iter().find(|widget| widget.widget_type == "pomodoro")
        .ok_or("panel_widget_unavailable")?;
    let (day, time) = current_local_date_and_time();
    guard.focus.apply(action, &widget.options, None, current_unix_epoch_seconds(), &day, &time)?;
    Ok(None)
}

/// Arrasto da tela da placa: passa para a página vizinha (dando a volta) e o próximo envio já leva a nova página.
///
/// # Parâmetros
/// - `mgr`: gerenciador do Hub, dono da página que a placa mostra (entrada).
/// - `step`: `1` para a seguinte, `-1` para a anterior (entrada).
fn board_page_step(mgr: &GadgetsHubRuntimeManager, step: i32) -> Result<Option<String>, &'static str> {
    let next = {
        let mut guard = mgr.inner.lock().map_err(|_| "hub_lock_poisoned")?;
        let config = guard.engine.config().clone();
        let shown = esp32_board_page(&config, &guard.board_page_id);
        let Some(next) = esp32_neighbor_page(&config, &shown.id, step) else {
            return Ok(None);
        };
        guard.board_page_id.clone_from(&next);
        next
    };
    mgr.device_bridges.set_esp32_board_page(&next);
    Ok(None)
}

/// Controle de mídia pedido pela placa.
fn media_from_board(
    app: &AppHandle,
    mgr: &GadgetsHubRuntimeManager,
    action: &str,
    toast: &str,
) -> Result<Option<String>, &'static str> {
    control_desktop_or_smtc_media(app, &mgr.media_smtc, action, None).map(|_| Some(toast.to_owned()))
}

/// Bloco da página em exibição na placa que fica na célula tocada, junto com a configuração e os dados atuais.
///
/// Devolve `Ok(None)` quando a página tocada já saiu da tela (o toque é ignorado).
fn board_block_at(
    app: &AppHandle,
    mgr: &GadgetsHubRuntimeManager,
    page: u8,
    col: u8,
    row: u8,
) -> Result<
    Option<(GadgetsWidgetPlacementV1, GadgetsPersistedConfigV1, GadgetsLiveSignalsV1, GadgetsSystemTelemetryV1)>,
    &'static str,
> {
    let (block, config, cached_dev) = {
        let guard = mgr.inner.lock().map_err(|_| "hub_lock_poisoned")?;
        let config = guard.engine.config().clone();
        let shown = esp32_board_page(&config, &guard.board_page_id);
        if config.board_pages.iter().position(|p| p.id == shown.id) != Some(usize::from(page)) {
            return Ok(None);
        }
        let block = shown
            .board_widgets
            .iter()
            .find(|w| w.col == col && w.row == row)
            .cloned()
            .ok_or("unknown_board_key")?;
        (block, config, guard.cached_dev_metrics)
    };
    let smtc = mgr.media_smtc.current_snapshot();
    let mut signals = collect_live_signals(app, false, cached_dev, Some(&smtc));
    let mut system = mgr.telemetry.current_snapshot();
    // Com o mesmo enriquecimento do desenho do cartão, para a posição tocada bater com a tecla exibida.
    enrich_wave2_telemetry_and_signals(
        app,
        &mgr.telemetry,
        &mgr.lyrics_cache,
        &mgr.dev_tasks,
        &mgr.sleep_timer,
        &mgr.ai_telemetry,
        &config.general.ai,
        lyrics_lookup_enabled(&config),
        &mgr.webhook_server.current_status(),
        current_unix_epoch_seconds(),
        &mut signals,
        &mut system,
        None,
    );
    Ok(Some((block, config, signals, system)))
}

/// Executa um comando de uma tecla de Controle Deck (energia, áudio, janelas, mídia...).
fn run_board_cmd(app: &AppHandle, mgr: &GadgetsHubRuntimeManager, cmd: BoardCmd, label: &str) -> Result<Option<String>, &'static str> {
    match cmd {
        BoardCmd::Deck(deck) => {
            let _ = execute_deck_command_with_deps(
                app,
                &mgr.inner,
                &mgr.telemetry,
                &mgr.media_smtc,
                &mgr.dev_tasks,
                &mgr.sleep_timer,
                None,
                deck,
            )?;
        }
        BoardCmd::Audio(audio) => mgr.telemetry.apply_audio_control(audio)?,
        BoardCmd::PowerPlan(guid) => {
            let allowed = mgr.inner.lock().map_err(|_| "hub_lock_poisoned")?.engine.config().general.allow_power_opt_in;
            if !allowed {
                return Err(POWER_OPT_IN_REQUIRED);
            }
            mgr.telemetry.apply_power_plan(&guid)?;
        }
    }
    Ok(Some(label.to_owned()))
}

/// Move a barra tocada (`percent` presente) ou liga/silencia a linha (`percent` ausente).
fn board_level(
    app: &AppHandle,
    mgr: &GadgetsHubRuntimeManager,
    page: u8,
    col: u8,
    row: u8,
    index: u8,
    percent: Option<u8>,
) -> Result<Option<String>, &'static str> {
    let Some((block, _config, signals, system)) = board_block_at(app, mgr, page, col, row)? else {
        return Ok(None);
    };
    let levels = board_levels_for(&block, &system, &signals).ok_or("unknown_board_key")?;
    let level = levels.get(usize::from(index)).ok_or("unknown_board_key")?;
    let audio = &system.audio;
    let telemetry = &mgr.telemetry;
    match (&level.target, percent) {
        (LevelTarget::Master, Some(p)) => telemetry.apply_audio_control(GadgetsAudioControlCommandV1::MasterVolume { percent: p })?,
        (LevelTarget::Master, None) => telemetry.apply_audio_control(GadgetsAudioControlCommandV1::MasterMute { muted: !audio.master_muted })?,
        (LevelTarget::Mic, Some(p)) => telemetry.apply_audio_control(GadgetsAudioControlCommandV1::MicVolume { percent: p })?,
        (LevelTarget::Mic, None) => telemetry.apply_audio_control(GadgetsAudioControlCommandV1::MicMute { muted: !audio.mic_muted })?,
        (LevelTarget::Device(id), Some(p)) => telemetry.apply_audio_control(GadgetsAudioControlCommandV1::DeviceVolume {
            device_id: id.clone(),
            percent: p,
        })?,
        (LevelTarget::Device(id), None) => telemetry.apply_audio_control(GadgetsAudioControlCommandV1::DeviceMute {
            device_id: id.clone(),
            muted: !level.muted,
        })?,
        (LevelTarget::App(key), Some(p)) => telemetry.apply_audio_control(GadgetsAudioControlCommandV1::AppVolume {
            session_key: key.clone(),
            percent: p,
        })?,
        (LevelTarget::App(key), None) => telemetry.apply_audio_control(GadgetsAudioControlCommandV1::AppMute {
            session_key: key.clone(),
            muted: !level.muted,
        })?,
        (LevelTarget::Display(id), Some(p)) => telemetry.apply_display_brightness(id, p)?,
        (LevelTarget::Ducking { enabled }, Some(p)) => telemetry.apply_audio_control(GadgetsAudioControlCommandV1::SetDucking {
            enabled: *enabled,
            level_percent: p,
        })?,
        (LevelTarget::Ducking { enabled }, None) => telemetry.apply_audio_control(GadgetsAudioControlCommandV1::SetDucking {
            enabled: !enabled,
            level_percent: level.percent,
        })?,
        (LevelTarget::Seek { dur, source }, Some(p)) => {
            let target = u32::try_from(u64::from(*dur) * u64::from(p) / 100).unwrap_or(0);
            match source {
                Some(id) => mgr.media_smtc.control_source(id, "seek", Some(target))?,
                None => control_desktop_or_smtc_media(app, &mgr.media_smtc, "seek", Some(target))?,
            };
        }
        _ => return Ok(None),
    }
    Ok(None)
}

/// Aciona a tecla de atalho tocada: confere a página em exibição, acha o cartão pela célula e a tecla pela posição.
fn board_key(
    app: &AppHandle,
    mgr: &GadgetsHubRuntimeManager,
    page: u8,
    col: u8,
    row: u8,
    index: u8,
) -> Result<Option<String>, &'static str> {
    // Cartões do Controle Deck (energia, áudio, janelas...) rodam um comando fixo em vez de um atalho cadastrado.
    if let Some((block, _config, signals, system)) = board_block_at(app, mgr, page, col, row)? {
        if let Some(keys) = board_keys_for(&block, &system, &signals) {
            let key = keys.get(usize::from(index)).ok_or("unknown_board_key")?;
            return run_board_cmd(app, mgr, key.cmd.clone(), &key.label);
        }
    } else {
        return Ok(None);
    }
    let sc = {
        let mut guard = mgr.inner.lock().map_err(|_| "hub_lock_poisoned")?;
        let config = guard.engine.config().clone();
        let shown = esp32_board_page(&config, &guard.board_page_id);
        // Toque em uma página que já saiu da tela é ignorado.
        if config.board_pages.iter().position(|p| p.id == shown.id) != Some(usize::from(page)) {
            return Ok(None);
        }
        let id = shown
            .board_widgets
            .iter()
            .find(|w| w.col == col && w.row == row)
            .and_then(|w| esp32_board_keys(w, &config.shortcuts).get(usize::from(index)).map(|s| s.id.clone()))
            .ok_or("unknown_board_key")?;
        if config.shortcuts.iter().any(|s| s.id == id && shortcut_controls_power(s))
            && !config.general.allow_power_opt_in
        {
            return Err(POWER_OPT_IN_REQUIRED);
        }
        guard.engine.trigger_shortcut(&id)?
    };
    let detail = execute_shortcut_safely(app, &mgr.telemetry, &mgr.media_smtc, &mgr.inner, &sc)?;
    Ok(Some(if detail.is_empty() {
        format!("Atalho: {}", sc.label)
    } else {
        format!("Atalho: {} · {detail}", sc.label)
    }))
}

/// Renderiza quadro `480×320 RGB565` (ou JSON `TKB1`) da página selecionada e envia via Serial COM ou Wi-Fi LAN para o ESP32-S3.
#[tauri::command]
pub(crate) async fn push_gadgets_esp32_frame(
    window: WebviewWindow<Wry>,
    app: AppHandle,
    page_id: Option<String>,
    frame_format: Option<String>,
) -> Result<GadgetsHubSnapshotV1, String> {
    require_allowed_window(&window, false)?;
    let mgr = hub_manager(&app)?.inner().clone();
    // O estado em JSON é o das telas próprias da placa; o quadro em imagem continua sendo o do celular.
    let format = frame_format
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .map(str::to_owned)
        .unwrap_or_else(|| {
            let guard = match mgr.inner.lock() {
                Ok(g) => g,
                Err(poisoned) => poisoned.into_inner(),
            };
            guard.engine.config().general.connection.esp32_frame_format.clone()
        });
    let board = format.trim().eq_ignore_ascii_case("state_json");
    let (page, config, signals, system, hhmm) =
        collect_esp32_push_inputs(&app, &mgr, page_id.as_deref(), board);

    let bridges = mgr.device_bridges.clone();
    tauri::async_runtime::spawn_blocking(move || {
        bridges.push_esp32_frame(
            &page,
            &config,
            &signals,
            &system,
            &hhmm,
            frame_format.as_deref(),
        )
    })
    .await
    .map_err(|_| "gadgets_bridge_task_failed".to_owned())??;

    let snap = mgr.build_snapshot(&app);
    emit_main_event(&app, GADGETS_HUB_STATE_EVENT, &snap);
    Ok(snap)
}

/// Força nova leitura de Cotas de IA, sessões CLI/IDE e GitHub CLI em segundo plano sem travar a UI.
///
/// # Parâmetros
/// - `window`: janela principal autorizada que disparou a atualização manual (entrada).
/// - `app`: contexto Tauri compartilhado do runtime (entrada).
///
/// # Retorno
/// Snapshot atual imediato após enfileirar ou iniciar o ciclo de atualização em segundo plano.
#[tauri::command]
pub(crate) fn refresh_gadgets_ai_telemetry(
    window: WebviewWindow<Wry>,
    app: AppHandle,
) -> Result<GadgetsHubSnapshotV1, String> {
    require_allowed_window(&window, false)?;
    let mgr = hub_manager(&app)?;
    let ai_cfg = {
        let guard = match mgr.inner.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        guard.engine.config().general.ai.clone()
    };
    mgr.ai_telemetry.trigger_background_refresh(true, Some(ai_cfg));
    let snap = mgr.build_snapshot(&app);
    emit_main_event(&app, GADGETS_HUB_STATE_EVENT, &snap);
    mgr.webhook_server.notify_state_changed();
    Ok(snap)
}

/// Gera prévia de diff antes de gravar hooks opt-in em um cliente CLI (`claude`, `codex` ou `antigravity`).
///
/// # Parâmetros
/// - `window`: janela principal autorizada que solicitou a visualização de alterações (entrada).
/// - `app`: contexto Tauri compartilhado do runtime (entrada).
/// - `provider`: identificador fechado do provedor CLI alvo (entrada).
///
/// # Retorno
/// `GadgetsAiHookPreviewV1` contendo eventos adicionados, terceiros preservados e recorte antes/depois.
#[tauri::command]
pub(crate) fn preview_gadgets_ai_hook_install(
    window: WebviewWindow<Wry>,
    app: AppHandle,
    provider: String,
) -> Result<GadgetsAiHookPreviewV1, String> {
    require_allowed_window(&window, false)?;
    let mgr = hub_manager(&app)?;
    mgr.ai_telemetry
        .preview_hook_install(&provider)
        .map_err(str::to_owned)
}

/// Aplica instalação opt-in dos hooks do Tokibi criando backup `.bak` e preservando entradas de terceiros.
///
/// # Parâmetros
/// - `window`: janela principal autorizada onde o usuário confirmou a instalação (entrada).
/// - `app`: contexto Tauri compartilhado do runtime (entrada).
/// - `provider`: identificador fechado do provedor CLI alvo (entrada).
///
/// # Retorno
/// `GadgetsHubSnapshotV1` atualizado com o novo estado dos hooks e instruções de revisão de confiança.
#[tauri::command]
pub(crate) fn install_gadgets_ai_hooks(
    window: WebviewWindow<Wry>,
    app: AppHandle,
    provider: String,
) -> Result<GadgetsHubSnapshotV1, String> {
    require_allowed_window(&window, false)?;
    let mgr = hub_manager(&app)?;
    mgr.ai_telemetry
        .sync_loopback_port(mgr.webhook_server.current_status().loopback_port);
    let _status = mgr
        .ai_telemetry
        .install_hooks(&provider)
        .map_err(str::to_owned)?;
    let snap = mgr.build_snapshot(&app);
    emit_main_event(&app, GADGETS_HUB_STATE_EVENT, &snap);
    mgr.webhook_server.notify_state_changed();
    Ok(snap)
}

/// Remove exclusivamente entradas de hooks pertencentes ao Tokibi mantendo o restante do arquivo intacto.
///
/// # Parâmetros
/// - `window`: janela principal autorizada onde o usuário optou por remover a integração (entrada).
/// - `app`: contexto Tauri compartilhado do runtime (entrada).
/// - `provider`: identificador fechado do provedor CLI alvo (entrada).
///
/// # Retorno
/// `GadgetsHubSnapshotV1` atualizado após remoção limpa com backup prévio `.bak`.
#[tauri::command]
pub(crate) fn uninstall_gadgets_ai_hooks(
    window: WebviewWindow<Wry>,
    app: AppHandle,
    provider: String,
) -> Result<GadgetsHubSnapshotV1, String> {
    require_allowed_window(&window, false)?;
    let mgr = hub_manager(&app)?;
    let _status = mgr
        .ai_telemetry
        .uninstall_hooks(&provider)
        .map_err(str::to_owned)?;
    let snap = mgr.build_snapshot(&app);
    emit_main_event(&app, GADGETS_HUB_STATE_EVENT, &snap);
    mgr.webhook_server.notify_state_changed();
    Ok(snap)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn json_persistido_rejeita_arquivo_acima_do_limite_e_grava_roundtrip() {
        let dir = std::env::temp_dir().join(format!("tokibi_hub_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let file = dir.join("hub-config-v1.json");

        let cfg = default_gadgets_config();
        write_persisted_gadgets_config(&file, &cfg).expect("gravação atômica");
        let loaded = read_persisted_gadgets_config(&file)
            .expect("leitura válida")
            .expect("arquivo deve existir");
        assert_eq!(loaded.pages.len(), 10);
        assert_eq!(loaded.shortcuts.len(), 12);

        let oversized = vec![b' '; GADGETS_MAX_CONFIG_BYTES + 16];
        fs::write(&file, oversized).unwrap();
        assert_eq!(
            read_persisted_gadgets_config(&file),
            Err("gadgets_hub_file_too_large")
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn exportacao_sanitizada_nunca_contem_token_bruto() {
        let cfg = default_gadgets_config();
        let json_str = serialize_sanitized_export_json(&cfg, "tkb_wh_••••9999");
        assert!(json_str.contains("stored_in_windows_vault_only"));
        assert!(json_str.contains("tkb_wh_••••9999"));
        assert!(!json_str.contains("9f3c2a7d1e8b405a"));
    }
}
