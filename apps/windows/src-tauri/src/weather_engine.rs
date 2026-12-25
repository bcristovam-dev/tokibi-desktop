//! Motor local de Previsão do Tempo para o Top Notch e `notch-widget`.
//!
//! Executa consultas HTTPS somente no backend via WinHTTP (Open-Meteo + geolocalização aproximada por IP quando
//! em modo automático), mantém cache atômico em `AppLocalData` e sincroniza alterações via evento Tauri fechado.

use crate::gadgets_compat::{current_unix_epoch_seconds, require_allowed_window};
use crate::operational_logging::{LogEvent, LogSeverity, OperationalLogger};
use serde_json::Value;
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, WebviewWindow, Wry};
use tokibi_contracts::gadgets_hub::GadgetsWeatherConfigV1;
use tokibi_contracts::weather::{
    WeatherCityCandidate, WeatherForecastModel, WeatherLoadStatus, WeatherLocation,
    WeatherLocationMode, WeatherPersistedDataV1, WeatherPreferencesUpdateV1, WeatherSnapshot,
    WeatherTemperatureUnit, WEATHER_CONTRACT_NAME, WEATHER_SCHEMA_VERSION, WEATHER_STATE_EVENT,
};
use tokibi_core::weather::{
    assemble_weather_snapshot, build_empty_weather_snapshot, forecast_model_to_str,
    is_populated_geocoding_feature, open_meteo_model_query_param, parse_forecast_model,
    parse_temperature_unit, sanitize_city_query, sanitize_weather_text, temperature_unit_to_str,
    validate_coordinates, validate_manual_location, weather_retry_delay_ms, RawDailySample, RawHourlySample,
};

/// Nome estável do arquivo cacheado de previsão do tempo sob `AppLocalData`.
const WEATHER_STORAGE_FILE_NAME: &str = "weather-state-v1.json";
/// Limite máximo aceito para leitura/escrita do cache local (`64 KiB`).
const MAX_WEATHER_STORAGE_BYTES: usize = 65_536;
/// Limite defensivo para respostas JSON da API de clima/geocoding (`256 KiB`).
const MAX_WEATHER_HTTP_BYTES: usize = 262_144;
/// Intervalo de validade do cache local antes de revalidar em segundo plano (`20 minutos`).
const WEATHER_CACHE_TTL_MS: u64 = 20 * 60 * 1_000;
/// De quanto em quanto tempo o app confere se a previsão venceu ou se já pode tentar de novo.
const WEATHER_TICK: Duration = Duration::from_secs(15);
/// Idade em que uma previsão guardada passa a ser mostrada com o aviso de falha (`1 hora`).
const WEATHER_STALE_MS: u64 = 60 * 60 * 1_000;
/// Aviso sem dados de que a cidade, a unidade ou a previsão mudou. Cada janela relê o que precisa pelo próprio comando.
const WEATHER_PLACE_EVENT: &str = "tokibi-weather-place";

/// Cidade em vigor e a forma de mostrar a previsão dela.
pub(crate) struct WeatherPlace {
    /// `true` quando a pessoa escolheu a cidade. `false` quando ela veio do IP.
    pub(crate) manual: bool,
    pub(crate) name: String,
    pub(crate) latitude: f64,
    pub(crate) longitude: f64,
    pub(crate) unit: WeatherTemperatureUnit,
    pub(crate) model: WeatherForecastModel,
}

/// Estado compartilhado do motor de Previsão do Tempo gerenciado pelo runtime Tauri.
#[derive(Clone)]
pub(crate) struct WeatherRuntimeManager {
    /// Núcleo protegido por mutex garantindo coerência entre consultas da UI, cache e refresh em segundo plano.
    inner: Arc<Mutex<WeatherManagerInner>>,
}

struct WeatherManagerInner {
    preferred_mode: WeatherLocationMode,
    manual_location: Option<WeatherLocation>,
    temperature_unit: WeatherTemperatureUnit,
    forecast_model: WeatherForecastModel,
    snapshot: WeatherSnapshot,
    storage_path: Option<PathBuf>,
    refresh_in_flight: bool,
    pending_force_refresh: bool,
    refresh_generation: u64,
    last_attempt_epoch_ms: u64,
    /// Falhas seguidas, que espaçam as próximas tentativas automáticas.
    failures: u32,
    diagnostics: OperationalLogger,
}

impl WeatherRuntimeManager {
    /// Carrega o último cache válido (ou estado inicial de carregamento), registra o estado no Tauri e inicia atualização em segundo plano.
    ///
    /// # Parâmetros
    /// - `app`: referência à aplicação Tauri durante o `setup` para registrar estado e emitir eventos iniciais.
    /// - `local_data_dir`: diretório `AppLocalData` resolvido pelo backend; nunca vem da interface.
    /// - `diagnostics`: logger operacional compartilhado do runtime.
    pub(crate) fn install(
        app: &tauri::App,
        local_data_dir: Option<&Path>,
        diagnostics: OperationalLogger,
    ) -> Result<(), String> {
        let storage_path = local_data_dir.map(|dir| dir.join(WEATHER_STORAGE_FILE_NAME));
        let (persisted, load_error) = match storage_path.as_deref() {
            Some(path) => match read_persisted_weather(path) {
                Ok(data) => (data, None),
                Err(code) => (None, Some(code)),
            },
            None => (None, None),
        };

        if let Some(error_code) = load_error {
            let operation_id = OperationalLogger::new_operation_id();
            let _recorded = diagnostics.record(LogEvent {
                component: "weather",
                event: "weather.persistence.load",
                severity: LogSeverity::Warn,
                operation_id: &operation_id,
                stage: "startup",
                outcome: "fallback_default",
                error_code: Some(error_code),
                provider_id: None,
                platform_code: None,
                duration_ms: None,
            });
        }

        let (preferred_mode, manual_location, temperature_unit, forecast_model, mut snapshot) =
            match persisted {
                Some(data) => (
                    data.preferred_mode,
                    data.manual_location,
                    data.temperature_unit,
                    data.forecast_model,
                    data.cached_snapshot,
                ),
                None => (
                    WeatherLocationMode::Auto,
                    None,
                    WeatherTemperatureUnit::default(),
                    WeatherForecastModel::default(),
                    build_empty_weather_snapshot(WeatherLoadStatus::Loading, None, None),
                ),
            };
        snapshot.temperature_unit = temperature_unit;
        snapshot.forecast_model = forecast_model;

        let manager = Self {
            inner: Arc::new(Mutex::new(WeatherManagerInner {
                preferred_mode,
                manual_location,
                temperature_unit,
                forecast_model,
                snapshot: snapshot.clone(),
                storage_path,
                refresh_in_flight: false,
                pending_force_refresh: false,
                refresh_generation: 0,
                last_attempt_epoch_ms: 0,
                failures: 0,
                diagnostics: diagnostics.clone(),
            })),
        };

        if !app.manage(manager.clone()) {
            return Err("weather_state_registration_failed".to_owned());
        }

        let startup_op = OperationalLogger::new_operation_id();
        let _ = diagnostics.record(LogEvent {
            component: "weather",
            event: "weather.startup",
            severity: LogSeverity::Info,
            operation_id: &startup_op,
            stage: "startup",
            outcome: if snapshot.status == WeatherLoadStatus::Ready {
                "cache_loaded"
            } else {
                "loading"
            },
            error_code: None,
            provider_id: None,
            platform_code: None,
            duration_ms: None,
        });

        manager.schedule_refresh_if_needed(app.handle().clone(), false);
        manager.spawn_ticker(app.handle().clone())
    }

    /// Mantém a previsão em dia enquanto algum cartão salvo a mostra. Sem cartão, nenhuma consulta parte daqui.
    ///
    /// # Parâmetros
    /// - `app`: acesso às páginas salvas do Painel e aos eventos (entrada).
    fn spawn_ticker(&self, app: AppHandle<Wry>) -> Result<(), String> {
        let manager = self.clone();
        thread::Builder::new()
            .name("tokibi-weather-tick".to_owned())
            .spawn(move || loop {
                thread::sleep(WEATHER_TICK);
                let used = app
                    .try_state::<crate::gadgets_hub_engine::GadgetsHubRuntimeManager>()
                    .is_some_and(|hub| hub.weather_in_use());
                if used {
                    manager.schedule_refresh_if_needed(app.clone(), false);
                }
            })
            .map(|_| ())
            .map_err(|_| "weather_ticker_failed".to_owned())
    }

    /// Cidade em vigor no app inteiro, com a unidade e o modelo. Sem cidade, pede a localização e devolve `None`.
    ///
    /// # Parâmetros
    /// - `app`: usado para procurar a cidade em segundo plano quando ela ainda não é conhecida (entrada).
    pub(crate) fn active_place(&self, app: &AppHandle<Wry>) -> Option<WeatherPlace> {
        let place = {
            let guard = self.inner.lock().ok()?;
            let location = match guard.preferred_mode {
                WeatherLocationMode::Manual => guard.manual_location.as_ref(),
                WeatherLocationMode::Auto => guard.snapshot.location.as_ref(),
            };
            location.map(|location| WeatherPlace {
                manual: guard.preferred_mode == WeatherLocationMode::Manual,
                name: location.name.clone(),
                latitude: location.latitude,
                longitude: location.longitude,
                unit: guard.temperature_unit,
                model: guard.forecast_model,
            })
        };
        if place.is_none() {
            self.schedule_refresh_if_needed(app.clone(), false);
        }
        place
    }

    /// Troca a cidade do app inteiro, mantendo a unidade e o modelo.
    ///
    /// # Parâmetros
    /// - `app`: usado para avisar as janelas e buscar a previsão nova (entrada).
    /// - `city`: cidade escolhida, ou `None` para localizar pela internet (entrada).
    pub(crate) fn choose_place(&self, app: &AppHandle<Wry>, city: Option<WeatherCityCandidate>) -> Result<(), &'static str> {
        let (temperature_unit, forecast_model) = self.current_unit_and_model();
        let mode = if city.is_some() { WeatherLocationMode::Manual } else { WeatherLocationMode::Auto };
        let update = WeatherPreferencesUpdateV1 { mode, city, temperature_unit, forecast_model, refresh_now: true };
        self.apply_preferences_update(app, &update, true).map(|_| ())
    }

    /// Retorna o instantâneo em memória mais recente do módulo Clima sem disparar nova consulta de rede.
    ///
    /// # Retorno
    /// Cópia segura de `WeatherSnapshot`; quando o mutex falhar, devolve estado `Unavailable` vazio.
    pub(crate) fn current_snapshot(&self) -> WeatherSnapshot {
        match self.inner.lock() {
            Ok(guard) => guard.snapshot.clone(),
            Err(_) => build_empty_weather_snapshot(WeatherLoadStatus::Unavailable, None, None),
        }
    }

    /// Dispara atualização meteorológica forçada a partir de superfícies internas autorizadas (Dock, `Gadgets` ou Companion autenticado).
    ///
    /// # Parâmetros
    /// - `app`: handle compartilhado da aplicação Tauri usado para emitir o resultado ao Dock e ao Hub (entrada).
    ///
    /// # Retorno
    /// `WeatherSnapshot` atual em memória enquanto a coleta assíncrona executa em segundo plano.
    pub(crate) fn refresh_weather_from_hub(
        &self,
        app: &AppHandle<Wry>,
    ) -> Result<WeatherSnapshot, &'static str> {
        let snapshot = {
            let mut guard = self.inner.lock().map_err(|_| "weather_state_unavailable")?;
            if guard.snapshot.status != WeatherLoadStatus::Ready {
                guard.snapshot.status = WeatherLoadStatus::Loading;
                guard.snapshot.error_code = None;
            }
            guard.snapshot.clone()
        };
        self.schedule_refresh_if_needed(app.clone(), true);
        Ok(snapshot)
    }

    /// Retorna as preferências atuais de unidade térmica e modelo Open-Meteo sem vazar estado interno.
    pub(crate) fn current_unit_and_model(&self) -> (WeatherTemperatureUnit, WeatherForecastModel) {
        match self.inner.lock() {
            Ok(guard) => (guard.temperature_unit, guard.forecast_model),
            Err(_) => (WeatherTemperatureUnit::default(), WeatherForecastModel::default()),
        }
    }

    /// Retorna as preferências ativas de Clima formatadas para espelhamento em `Gadgets › Geral › Clima`.
    ///
    /// # Retorno
    /// `GadgetsWeatherConfigV1` sanitizado refletindo o modo (`auto`/`manual`), cidade, coordenadas, unidade e modelo atual.
    pub(crate) fn current_preferences_for_hub(&self) -> GadgetsWeatherConfigV1 {
        let Ok(guard) = self.inner.lock() else {
            return GadgetsWeatherConfigV1::default();
        };
        let active_loc = match guard.preferred_mode {
            WeatherLocationMode::Manual => guard
                .manual_location
                .as_ref()
                .or(guard.snapshot.location.as_ref()),
            WeatherLocationMode::Auto => guard
                .snapshot
                .location
                .as_ref()
                .or(guard.manual_location.as_ref()),
        };
        GadgetsWeatherConfigV1 {
            mode: if guard.preferred_mode == WeatherLocationMode::Manual {
                "manual".to_owned()
            } else {
                "auto".to_owned()
            },
            city: active_loc
                .map(|l| l.name.clone())
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| "São Paulo".to_owned()),
            region: active_loc.map(|l| l.region.clone()).unwrap_or_default(),
            country_code: active_loc
                .map(|l| l.country_code.clone())
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| "BR".to_owned()),
            latitude: active_loc.map(|l| l.latitude).unwrap_or(-23.547),
            longitude: active_loc.map(|l| l.longitude).unwrap_or(-46.636),
            temperature_unit: temperature_unit_to_str(guard.temperature_unit).to_owned(),
            forecast_model: forecast_model_to_str(guard.forecast_model).to_owned(),
        }
    }

    /// Aplica alterações de clima vindas do salvamento de `Gadgets` (`hub-config-v1.json`) sem gerar recursão.
    ///
    /// # Parâmetros
    /// - `app`: handle Tauri usado para emitir `tokibi-weather-state` ao Dock e à janela principal (entrada).
    /// - `cfg`: preferências sanitizadas de cidade, coordenadas, unidade e modelo Open-Meteo (entrada).
    /// - `force_refresh`: `true` dispara atualização imediata mesmo dentro da janela de cache (entrada).
    pub(crate) fn apply_preferences_from_hub(
        &self,
        app: &AppHandle<Wry>,
        cfg: &GadgetsWeatherConfigV1,
        force_refresh: bool,
    ) {
        let mode = if cfg.mode.eq_ignore_ascii_case("manual") {
            WeatherLocationMode::Manual
        } else {
            WeatherLocationMode::Auto
        };
        let manual = if mode == WeatherLocationMode::Manual {
            let candidate = WeatherCityCandidate {
                name: cfg.city.clone(),
                region: cfg.region.clone(),
                country_code: cfg.country_code.clone(),
                latitude: cfg.latitude,
                longitude: cfg.longitude,
            };
            validate_manual_location(&candidate).ok()
        } else {
            None
        };
        let update = WeatherPreferencesUpdateV1 {
            mode: if manual.is_some() {
                WeatherLocationMode::Manual
            } else {
                WeatherLocationMode::Auto
            },
            city: manual.map(|m| WeatherCityCandidate {
                name: m.name,
                region: m.region,
                country_code: m.country_code,
                latitude: m.latitude,
                longitude: m.longitude,
            }),
            temperature_unit: parse_temperature_unit(&cfg.temperature_unit),
            forecast_model: parse_forecast_model(&cfg.forecast_model),
            refresh_now: force_refresh,
        };
        let _ = self.apply_preferences_update(app, &update, false);
    }

    /// Aplica atualização fechada de localização, unidade e modelo Open-Meteo com persistência atômica e broadcast opcional.
    ///
    /// # Parâmetros
    /// - `app`: handle Tauri compartilhado para emissão de eventos (entrada).
    /// - `update`: carga validada com modo, cidade/coordenadas, unidade e modelo (entrada).
    /// - `notify_hub`: quando `true`, notifica o módulo `Gadgets` após atualizar estado e emitir ao Dock (entrada).
    ///
    /// # Retorno
    /// `WeatherSnapshot` imediatamente consistente (mantendo temperaturas atuais até resposta do Open-Meteo quando compatível).
    pub(crate) fn apply_preferences_update(
        &self,
        app: &AppHandle<Wry>,
        update: &WeatherPreferencesUpdateV1,
        notify_hub: bool,
    ) -> Result<WeatherSnapshot, &'static str> {
        let validated_manual = match (update.mode, update.city.as_ref()) {
            (WeatherLocationMode::Manual, Some(candidate)) => {
                Some(validate_manual_location(candidate)?)
            }
            (WeatherLocationMode::Manual, None) => return Err("weather_location_invalid"),
            (WeatherLocationMode::Auto, _) => None,
        };

        let (snapshot, should_fetch) = {
            let mut guard = self.inner.lock().map_err(|_| "weather_state_unavailable")?;
            let location_or_model_changed = guard.preferred_mode != update.mode
                || guard.manual_location != validated_manual
                || guard.forecast_model != update.forecast_model;

            guard.preferred_mode = update.mode;
            guard.manual_location = validated_manual.clone();
            guard.temperature_unit = update.temperature_unit;
            guard.forecast_model = update.forecast_model;
            guard.refresh_generation = guard.refresh_generation.saturating_add(1);

            if location_or_model_changed || update.refresh_now {
                guard.last_attempt_epoch_ms = 0;
                guard.failures = 0;
                if location_or_model_changed {
                    let mut next = build_empty_weather_snapshot(
                        WeatherLoadStatus::Loading,
                        None,
                        validated_manual.clone(),
                    );
                    next.temperature_unit = guard.temperature_unit;
                    next.forecast_model = guard.forecast_model;
                    guard.snapshot = next;
                } else {
                    guard.snapshot.temperature_unit = guard.temperature_unit;
                    guard.snapshot.forecast_model = guard.forecast_model;
                }
            } else {
                guard.snapshot.temperature_unit = guard.temperature_unit;
                guard.snapshot.forecast_model = guard.forecast_model;
            }

            let persist_data = WeatherPersistedDataV1 {
                schema_version: WEATHER_SCHEMA_VERSION,
                preferred_mode: guard.preferred_mode,
                manual_location: guard.manual_location.clone(),
                temperature_unit: guard.temperature_unit,
                forecast_model: guard.forecast_model,
                cached_snapshot: guard.snapshot.clone(),
            };
            if let Some(path) = guard.storage_path.as_deref() {
                let _ = write_persisted_weather(path, &persist_data);
            }
            (guard.snapshot.clone(), location_or_model_changed || update.refresh_now)
        };

        emit_weather_to_allowed_windows(app, &snapshot);
        if notify_hub {
            sync_weather_to_gadgets_hub(app, &snapshot);
        }
        if should_fetch {
            self.schedule_refresh_if_needed(app.clone(), true);
        }
        Ok(snapshot)
    }

    /// Dispara atualização assíncrona caso o cache esteja expirado, vazio ou quando `force == true`.
    ///
    /// # Parâmetros
    /// - `app`: handle Tauri clonado para emitir `tokibi-weather-state` após concluir a consulta.
    /// - `force`: quando `true`, ignora o prazo de 20 minutos e a espera entre tentativas (e em modo `auto` localiza de novo).
    fn schedule_refresh_if_needed(&self, app: AppHandle<Wry>, force: bool) {
        let now_ms = (current_unix_epoch_seconds().max(0) as u64).saturating_mul(1_000);
        let request_plan = {
            let Ok(mut guard) = self.inner.lock() else {
                return;
            };
            if guard.refresh_in_flight {
                if force {
                    guard.pending_force_refresh = true;
                }
                return;
            }
            let is_fresh = guard.snapshot.status == WeatherLoadStatus::Ready
                && now_ms.saturating_sub(guard.snapshot.updated_at_epoch_ms) < WEATHER_CACHE_TTL_MS;
            if !force && is_fresh {
                return;
            }
            if !force && now_ms.saturating_sub(guard.last_attempt_epoch_ms) < weather_retry_delay_ms(guard.failures) {
                return;
            }
            guard.refresh_in_flight = true;
            guard.pending_force_refresh = false;
            guard.last_attempt_epoch_ms = now_ms;
            let known_location = match guard.preferred_mode {
                WeatherLocationMode::Manual => guard.manual_location.clone(),
                WeatherLocationMode::Auto => guard
                    .snapshot
                    .location
                    .clone()
                    .filter(|loc| loc.mode == WeatherLocationMode::Auto),
            };
            (
                guard.preferred_mode,
                known_location,
                force,
                guard.temperature_unit,
                guard.forecast_model,
                guard.refresh_generation,
                guard.diagnostics.clone(),
            )
        };

        let manager = self.clone();
        let (
            preferred_mode,
            known_location,
            locate_again,
            temperature_unit,
            forecast_model,
            request_generation,
            diagnostics,
        ) = request_plan;
        let _ = thread::Builder::new()
            .name("tokibi-weather-fetch".to_owned())
            .spawn(move || {
                let operation_id = OperationalLogger::new_operation_id();
                let started_at = Instant::now();
                let fetch_result = fetch_weather_for_preference(
                    preferred_mode,
                    known_location,
                    locate_again,
                    temperature_unit,
                    forecast_model,
                );
                let elapsed_ms = started_at.elapsed().as_millis() as u64;

                let (emitted_opt, rerun_force) = {
                    let Ok(mut guard) = manager.inner.lock() else {
                        return;
                    };
                    guard.refresh_in_flight = false;
                    let pending = guard.pending_force_refresh;
                    guard.pending_force_refresh = false;
                    // Descarta silenciosamente resposta antiga caso o usuário tenha trocado cidade/modelo durante o request.
                    if guard.refresh_generation != request_generation {
                        (None, true)
                    } else {
                        let next = match fetch_result {
                            Ok(mut next_snapshot) => {
                                next_snapshot.temperature_unit = guard.temperature_unit;
                                next_snapshot.forecast_model = guard.forecast_model;
                                guard.snapshot = next_snapshot.clone();
                                guard.failures = 0;
                                let persist_data = WeatherPersistedDataV1 {
                                    schema_version: WEATHER_SCHEMA_VERSION,
                                    preferred_mode: guard.preferred_mode,
                                    manual_location: guard.manual_location.clone(),
                                    temperature_unit: guard.temperature_unit,
                                    forecast_model: guard.forecast_model,
                                    cached_snapshot: next_snapshot.clone(),
                                };
                                if let Some(path) = guard.storage_path.as_deref() {
                                    let _ = write_persisted_weather(path, &persist_data);
                                }
                                let _ = diagnostics.record(LogEvent {
                                    component: "weather",
                                    event: "weather.forecast.fetch",
                                    severity: LogSeverity::Info,
                                    operation_id: &operation_id,
                                    stage: "open_meteo",
                                    outcome: "succeeded",
                                    error_code: None,
                                    provider_id: None,
                                    platform_code: None,
                                    duration_ms: Some(elapsed_ms),
                                });
                                next_snapshot
                            }
                            Err(error_code) => {
                                let _ = diagnostics.record(LogEvent {
                                    component: "weather",
                                    event: "weather.forecast.fetch",
                                    severity: LogSeverity::Warn,
                                    operation_id: &operation_id,
                                    stage: "open_meteo",
                                    outcome: "failed",
                                    error_code: Some(error_code),
                                    provider_id: None,
                                    platform_code: None,
                                    duration_ms: Some(elapsed_ms),
                                });
                                guard.failures = guard.failures.saturating_add(1);
                                if guard.snapshot.status == WeatherLoadStatus::Ready {
                                    // Uma falha isolada não muda a tela. Com a leitura velha, o cartão passa a avisar.
                                    let age = now_ms.saturating_sub(guard.snapshot.updated_at_epoch_ms);
                                    guard.snapshot.error_code = (age >= WEATHER_STALE_MS).then(|| error_code.to_owned());
                                    guard.snapshot.clone()
                                } else {
                                    let fallback_loc = match guard.preferred_mode {
                                        WeatherLocationMode::Manual => guard.manual_location.clone(),
                                        WeatherLocationMode::Auto => guard.snapshot.location.clone(),
                                    };
                                    let mut unavailable = build_empty_weather_snapshot(
                                        WeatherLoadStatus::Unavailable,
                                        Some(error_code),
                                        fallback_loc,
                                    );
                                    unavailable.temperature_unit = guard.temperature_unit;
                                    unavailable.forecast_model = guard.forecast_model;
                                    guard.snapshot = unavailable.clone();
                                    unavailable
                                }
                            }
                        };
                        (Some(next), pending)
                    }
                };
                if let Some(emitted) = emitted_opt {
                    emit_weather_to_allowed_windows(&app, &emitted);
                    sync_weather_to_gadgets_hub(&app, &emitted);
                }
                if rerun_force {
                    manager.schedule_refresh_if_needed(app, true);
                }
            });
    }
}

/// Retorna imediatamente o último retrato de clima em cache e agenda revalidação se estiver expirado.
///
/// # Parâmetros
/// - `app`: handle da aplicação Tauri para disparar atualização em segundo plano quando expirado.
/// - `window`: janela solicitante validada como `main` ou `dock`.
/// - `state`: motor compartilhado de Previsão do Tempo.
///
/// # Retorno
/// `WeatherSnapshot` atual em memória/cache ou código de erro caso a janela não tenha autoridade.
#[tauri::command]
pub(crate) fn get_weather_state(
    app: AppHandle<Wry>,
    window: WebviewWindow<Wry>,
    state: tauri::State<'_, WeatherRuntimeManager>,
) -> Result<WeatherSnapshot, &'static str> {
    require_allowed_window(&window, true).map_err(|_| "weather_window_forbidden")?;
    let snapshot = {
        let guard = state.inner.lock().map_err(|_| "weather_state_unavailable")?;
        guard.snapshot.clone()
    };
    state.schedule_refresh_if_needed(app, false);
    Ok(snapshot)
}

/// Força nova consulta meteorológica em segundo plano e retorna o retrato atual enquanto atualiza.
///
/// # Parâmetros
/// - `app`: handle da aplicação Tauri para emitir `tokibi-weather-state` quando concluído.
/// - `window`: janela solicitante validada (`main` ou `dock`).
/// - `state`: motor compartilhado de Previsão do Tempo.
///
/// # Retorno
/// Retrato atual (com `status: loading` se ainda vazio) enquanto a nova leitura é entregue via evento.
#[tauri::command]
pub(crate) fn refresh_weather(
    app: AppHandle<Wry>,
    window: WebviewWindow<Wry>,
    state: tauri::State<'_, WeatherRuntimeManager>,
) -> Result<WeatherSnapshot, &'static str> {
    require_allowed_window(&window, true).map_err(|_| "weather_window_forbidden")?;
    state.refresh_weather_from_hub(&app)
}

/// Consulta candidatos de cidade no geocoding do Open-Meteo usando somente HTTPS no backend.
///
/// # Parâmetros
/// - `window`: janela solicitante validada (`main` ou `dock`).
/// - `query`: termo curto digitado pelo usuário (`2..=64` caracteres sem controles).
///
/// # Retorno
/// Lista limitada a 5 cidades válidas para seleção manual no widget de clima.
#[tauri::command]
pub(crate) async fn search_weather_cities(
    window: WebviewWindow<Wry>,
    query: String,
) -> Result<Vec<WeatherCityCandidate>, &'static str> {
    require_allowed_window(&window, true).map_err(|_| "weather_window_forbidden")?;
    let sanitized = sanitize_city_query(&query)?;
    tauri::async_runtime::spawn_blocking(move || fetch_geocoding_candidates(&sanitized))
        .await
        .map_err(|_| "weather_worker_failed")?
}

/// Alterna a localização do widget entre detecção automática (`auto`) e uma cidade escolhida (`manual`).
///
/// # Parâmetros
/// - `app`: handle Tauri para emitir `tokibi-weather-state` atualizado.
/// - `window`: janela solicitante validada (`main` ou `dock`).
/// - `state`: motor compartilhado de Previsão do Tempo.
/// - `mode`: `"auto"` ou `"manual"`.
/// - `city`: cidade obrigatória quando `mode == "manual"`, ignorada em `"auto"`.
///
/// # Retorno
/// Retrato atualizado em estado de carregamento enquanto busca imediatamente a previsão da nova localização.
#[tauri::command]
pub(crate) fn set_weather_location(
    app: AppHandle<Wry>,
    window: WebviewWindow<Wry>,
    state: tauri::State<'_, WeatherRuntimeManager>,
    mode: String,
    city: Option<WeatherCityCandidate>,
) -> Result<WeatherSnapshot, &'static str> {
    require_allowed_window(&window, true).map_err(|_| "weather_window_forbidden")?;
    let target_mode = match mode.as_str() {
        "auto" => WeatherLocationMode::Auto,
        "manual" => WeatherLocationMode::Manual,
        _ => return Err("weather_location_mode_invalid"),
    };
    let (unit, model) = {
        let guard = state.inner.lock().map_err(|_| "weather_state_unavailable")?;
        (guard.temperature_unit, guard.forecast_model)
    };
    state.apply_preferences_update(
        &app,
        &WeatherPreferencesUpdateV1 {
            mode: target_mode,
            city,
            temperature_unit: unit,
            forecast_model: model,
            refresh_now: true,
        },
        true,
    )
}

/// Atualiza cidade/coordenadas exatas, modo (`auto`/`manual`), unidade térmica (`°C`/`°F`) e modelo Open-Meteo mantendo Dock e `Gadgets` sincronizados.
///
/// # Parâmetros
/// - `app`: handle Tauri usado para emitir `tokibi-weather-state` e sincronizar o módulo `Gadgets` (entrada).
/// - `window`: janela solicitante validada como `main` ou `dock` (entrada).
/// - `state`: motor compartilhado de Previsão do Tempo (entrada).
/// - `preferences`: pacote validado com modo, localidade manual opcional, unidade e modelo numérico (entrada).
///
/// # Retorno
/// `WeatherSnapshot` atualizado em estado consistente enquanto busca no Open-Meteo quando solicitado.
#[tauri::command]
pub(crate) fn set_weather_preferences(
    app: AppHandle<Wry>,
    window: WebviewWindow<Wry>,
    state: tauri::State<'_, WeatherRuntimeManager>,
    preferences: WeatherPreferencesUpdateV1,
) -> Result<WeatherSnapshot, &'static str> {
    require_allowed_window(&window, true).map_err(|_| "weather_window_forbidden")?;
    state.apply_preferences_update(&app, &preferences, true)
}

/// Notifica `GadgetsHubRuntimeManager` após atualização meteorológica sem manter lock de `WeatherManagerInner`.
fn sync_weather_to_gadgets_hub(app: &AppHandle<Wry>, snapshot: &WeatherSnapshot) {
    if let Some(hub) = app.try_state::<crate::gadgets_hub_engine::GadgetsHubRuntimeManager>() {
        hub.sync_weather_snapshot(app, snapshot);
    }
}

/// Emite o retrato fechado de previsão do tempo apenas para `main` e `dock`. As demais janelas recebem só o aviso.
///
/// # Parâmetros
/// - `app`: handle Tauri usado para localizar e emitir às janelas autorizadas.
/// - `snapshot`: retrato validado enviado como carga útil do evento.
fn emit_weather_to_allowed_windows(app: &AppHandle<Wry>, snapshot: &WeatherSnapshot) {
    for label in ["main", "dock"] {
        if let Some(target) = app.get_webview_window(label) {
            let _ = target.emit(WEATHER_STATE_EVENT, snapshot);
        }
    }
    let _ = app.emit(WEATHER_PLACE_EVENT, ());
}

/// Monta o caminho `/v1/forecast?...` do Open-Meteo opcionalmente restringindo o modelo numérico (`&models=`) e permitindo fallback sem probabilidade de chuva.
///
/// # Parâmetros
/// - `location`: localização validada com latitude e longitude finitas (entrada).
/// - `forecast_model`: modelo numérico Open-Meteo escolhido (entrada).
/// - `include_precip_prob`: `true` na consulta padrão; `false` no fallback para modelos específicos sem probabilidade (entrada).
///
/// # Retorno
/// String com path + query codificados prontos para `https_get_bounded`.
fn build_open_meteo_forecast_path(
    location: &WeatherLocation,
    forecast_model: WeatherForecastModel,
    include_precip_prob: bool,
) -> String {
    let model_suffix = open_meteo_model_query_param(forecast_model)
        .map(|m| format!("&models={m}"))
        .unwrap_or_default();
    let (current_vars, hourly_vars, daily_vars) = if include_precip_prob {
        (
            "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation_probability,weather_code,wind_speed_10m",
            "temperature_2m,weather_code,precipitation_probability",
            "weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max,wind_speed_10m_max,uv_index_max",
        )
    } else {
        (
            "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m",
            "temperature_2m,weather_code",
            "weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,wind_speed_10m_max",
        )
    };
    format!(
        "/v1/forecast?latitude={:.4}&longitude={:.4}&current={}&hourly={}&daily={}&timezone=auto&forecast_days=5{}",
        location.latitude, location.longitude, current_vars, hourly_vars, daily_vars, model_suffix
    )
}

/// Executa a resolução de localização (quando automática) e busca a previsão no Open-Meteo.
///
/// # Parâmetros
/// - `mode`: preferência ativa (`Auto` ou `Manual`).
/// - `known_location`: localização já conhecida para evitar nova consulta IP quando manual ou cacheada.
/// - `locate_again`: em modo automático, procura a cidade de novo pelo IP. Se a busca falhar, vale a última conhecida.
/// - `temperature_unit`: unidade de exibição associada à preferência atual.
/// - `forecast_model`: modelo numérico selecionado no Open-Meteo (`auto`, `gfs_seamless`, `ecmwf_ifs025`, `icon_seamless`, `ukmo_seamless`).
///
/// # Retorno
/// `WeatherSnapshot` completo ou código de erro estável (`weather_*`).
fn fetch_weather_for_preference(
    mode: WeatherLocationMode,
    known_location: Option<WeatherLocation>,
    locate_again: bool,
    temperature_unit: WeatherTemperatureUnit,
    forecast_model: WeatherForecastModel,
) -> Result<WeatherSnapshot, &'static str> {
    let location = match (mode, known_location) {
        (WeatherLocationMode::Manual, Some(loc)) => loc,
        (WeatherLocationMode::Manual, None) => return Err("weather_location_invalid"),
        (WeatherLocationMode::Auto, Some(loc)) if locate_again => fetch_auto_ip_location().unwrap_or(loc),
        (WeatherLocationMode::Auto, Some(loc)) => loc,
        (WeatherLocationMode::Auto, None) => fetch_auto_ip_location()?,
    };

    let primary_path = build_open_meteo_forecast_path(&location, forecast_model, true);
    let body = match https_get_bounded("api.open-meteo.com", &primary_path) {
        Ok(bytes) => bytes,
        Err("weather_http_status_rejected")
            if open_meteo_model_query_param(forecast_model).is_some() =>
        {
            // Caso o modelo explícito do Open-Meteo rejeite variáveis probabilísticas, repete sem precipitation_probability.
            let fallback_path = build_open_meteo_forecast_path(&location, forecast_model, false);
            https_get_bounded("api.open-meteo.com", &fallback_path).or_else(|_| {
                // Nem todo modelo cobre todas as cidades. O automático escolhe um que cubra.
                https_get_bounded("api.open-meteo.com", &build_open_meteo_forecast_path(&location, WeatherForecastModel::Auto, true))
            })?
        }
        Err(err_code) => return Err(err_code),
    };
    let root: Value = serde_json::from_slice(&body).map_err(|_| "weather_forecast_parse_failed")?;
    let mut snapshot = parse_open_meteo_forecast(&root, location)?;
    snapshot.temperature_unit = temperature_unit;
    snapshot.forecast_model = forecast_model;
    Ok(snapshot)
}

/// Consulta localização aproximada por IP usando endpoints HTTPS dedicados e allowlisted sem cookies.
///
/// Tenta `get.geojs.io` primeiro e recorre ao fallback `ipwho.is` caso o provedor primário falhe ou não retorne coordenadas.
///
/// # Retorno
/// `WeatherLocation` em modo `Auto` validada ou código de erro caso a rede ou formato falhe.
pub(crate) fn fetch_auto_ip_location() -> Result<WeatherLocation, &'static str> {
    if let Ok(loc) = fetch_geojs_ip_location() {
        return Ok(loc);
    }
    fetch_ipwhois_ip_location()
}

/// Consulta `get.geojs.io/v1/ip/geo.json` para descobrir cidade e coordenadas aproximadas do IP público.
fn fetch_geojs_ip_location() -> Result<WeatherLocation, &'static str> {
    let body = https_get_bounded("get.geojs.io", "/v1/ip/geo.json")?;
    let root: Value = serde_json::from_slice(&body).map_err(|_| "weather_location_unavailable")?;
    extract_ip_location_from_json(&root, "city", "region", "country_code", "latitude", "longitude")
}

/// Fallback automático usando `ipwho.is/` caso `get.geojs.io` esteja indisponível ou bloqueado na rede atual.
fn fetch_ipwhois_ip_location() -> Result<WeatherLocation, &'static str> {
    let body = https_get_bounded("ipwho.is", "/")?;
    let root: Value = serde_json::from_slice(&body).map_err(|_| "weather_location_unavailable")?;
    if root.get("success").and_then(Value::as_bool) == Some(false) {
        return Err("weather_location_unavailable");
    }
    extract_ip_location_from_json(&root, "city", "region", "country_code", "latitude", "longitude")
}

/// Extrai e valida campos de geolocalização por IP (`city`, `region`, `country_code`, `latitude`, `longitude`).
///
/// # Parâmetros
/// - `root`: JSON decodificado e já limitado em tamanho pelo cliente HTTPS.
/// - `city_key`, `region_key`, `country_key`, `lat_key`, `lon_key`: nomes esperados no JSON do provedor.
///
/// # Retorno
/// `WeatherLocation` validada em modo `Auto` ou erro estável `weather_location_unavailable`.
fn extract_ip_location_from_json(
    root: &Value,
    city_key: &str,
    region_key: &str,
    country_key: &str,
    lat_key: &str,
    lon_key: &str,
) -> Result<WeatherLocation, &'static str> {
    let name = root
        .get(city_key)
        .and_then(Value::as_str)
        .map(|s| sanitize_weather_text(s, 64))
        .filter(|s| !s.is_empty())
        .ok_or("weather_location_unavailable")?;
    let region = root
        .get(region_key)
        .and_then(Value::as_str)
        .map(|s| sanitize_weather_text(s, 48))
        .unwrap_or_default();
    let country_code = root
        .get(country_key)
        .and_then(Value::as_str)
        .map(|s| sanitize_weather_text(s, 8).to_uppercase())
        .unwrap_or_default();
    let parse_coord = |key: &str| -> Option<f64> {
        let field = root.get(key)?;
        if let Some(num) = field.as_f64() {
            Some(num)
        } else {
            field.as_str()?.trim().parse::<f64>().ok()
        }
    };
    let (latitude, longitude) = parse_coord(lat_key)
        .zip(parse_coord(lon_key))
        .and_then(|(lat, lon)| validate_coordinates(lat, lon))
        .ok_or("weather_location_unavailable")?;

    Ok(WeatherLocation {
        mode: WeatherLocationMode::Auto,
        name,
        region,
        country_code,
        latitude,
        longitude,
    })
}

/// Busca até 8 cidades habitadas no serviço de geocoding do Open-Meteo filtrando regiões administrativas/estados (`ADM1`/`PCLI`).
///
/// # Parâmetros
/// - `query`: termo já validado por `sanitize_city_query`.
///
/// # Retorno
/// Vetor de candidatos válidos sem caracteres de controle, priorizando localidades povoadas (`PPL*`).
pub(crate) fn fetch_geocoding_candidates(query: &str) -> Result<Vec<WeatherCityCandidate>, &'static str> {
    let encoded = percent_encode_utf8(query);
    let path = format!(
        "/v1/search?name={}&count=10&language=pt&format=json",
        encoded
    );
    let body = https_get_bounded("geocoding-api.open-meteo.com", &path)?;
    let root: Value = serde_json::from_slice(&body).map_err(|_| "weather_geocoding_parse_failed")?;
    Ok(extract_geocoding_candidates_from_json(&root))
}

/// Extrai e prioriza municípios/cidades povoadas sobre polígonos de estado (`ADM1`/`PCLI`) do JSON de geocoding do Open-Meteo.
///
/// # Parâmetros
/// - `root`: objeto JSON já parseado retornado por `geocoding-api.open-meteo.com` (entrada).
///
/// # Retorno
/// Lista limitada a `8` candidatos com nome, estado (`admin1`), país e coordenadas válidas.
fn extract_geocoding_candidates_from_json(root: &Value) -> Vec<WeatherCityCandidate> {
    let Some(results) = root.get("results").and_then(Value::as_array) else {
        return Vec::new();
    };

    let mut populated = Vec::with_capacity(8);
    let mut admin_fallback = Vec::with_capacity(8);
    // Percorre os resultados separando cidades povoadas (`PPL*`) de divisões administrativas (`ADM1`/`PCLI`).
    for entry in results.iter().take(10) {
        let Some(name) = entry
            .get("name")
            .and_then(Value::as_str)
            .map(|s| sanitize_weather_text(s, 64))
            .filter(|s| !s.is_empty())
        else {
            continue;
        };
        let Some((latitude, longitude)) = entry
            .get("latitude")
            .and_then(Value::as_f64)
            .zip(entry.get("longitude").and_then(Value::as_f64))
            .and_then(|(lat, lon)| validate_coordinates(lat, lon))
        else {
            continue;
        };
        let region = entry
            .get("admin1")
            .and_then(Value::as_str)
            .map(|s| sanitize_weather_text(s, 48))
            .unwrap_or_default();
        let country_code = entry
            .get("country_code")
            .and_then(Value::as_str)
            .map(|s| sanitize_weather_text(s, 8).to_uppercase())
            .unwrap_or_default();
        let feature_code = entry.get("feature_code").and_then(Value::as_str);
        let candidate = WeatherCityCandidate {
            name,
            region,
            country_code,
            latitude,
            longitude,
        };
        if is_populated_geocoding_feature(feature_code) {
            if populated.len() < 8 {
                populated.push(candidate);
            }
        } else if admin_fallback.len() < 8 {
            admin_fallback.push(candidate);
        }
    }

    if populated.is_empty() {
        admin_fallback
    } else {
        populated
    }
}

/// Interpreta o JSON de previsão do Open-Meteo validando arrays horários/diários e campos atuais.
///
/// # Parâmetros
/// - `root`: objeto JSON já desserializado e limitado em tamanho.
/// - `location`: localização validada vinculada à resposta.
///
/// # Retorno
/// `WeatherSnapshot` montado pelas regras puras de `tokibi-core` ou código de erro caso falte dado essencial.
fn parse_open_meteo_forecast(
    root: &Value,
    location: WeatherLocation,
) -> Result<WeatherSnapshot, &'static str> {
    let current = root
        .get("current")
        .and_then(Value::as_object)
        .ok_or("weather_forecast_parse_failed")?;
    let current_time_iso = current
        .get("time")
        .and_then(Value::as_str)
        .ok_or("weather_forecast_parse_failed")?;
    let current_temp = current
        .get("temperature_2m")
        .and_then(Value::as_f64)
        .filter(|v| v.is_finite())
        .ok_or("weather_forecast_parse_failed")?;
    let apparent_temp = current
        .get("apparent_temperature")
        .and_then(Value::as_f64)
        .filter(|v| v.is_finite())
        .unwrap_or(current_temp);
    let humidity = current
        .get("relative_humidity_2m")
        .and_then(Value::as_f64)
        .filter(|v| v.is_finite())
        .unwrap_or(0.0);
    let wind_kmh = current
        .get("wind_speed_10m")
        .and_then(Value::as_f64)
        .filter(|v| v.is_finite())
        .unwrap_or(0.0);
    let rain_prob = current
        .get("precipitation_probability")
        .and_then(Value::as_f64)
        .filter(|v| v.is_finite());
    let wmo_code = current
        .get("weather_code")
        .and_then(Value::as_u64)
        .map(|v| v.min(99) as u16)
        .unwrap_or(2);
    let is_day = current
        .get("is_day")
        .and_then(Value::as_u64)
        .is_none_or(|v| v != 0);

    let mut hourly_samples = Vec::new();
    if let Some(hourly) = root.get("hourly").and_then(Value::as_object) {
        if let (Some(times), Some(temps), Some(codes)) = (
            hourly.get("time").and_then(Value::as_array),
            hourly.get("temperature_2m").and_then(Value::as_array),
            hourly.get("weather_code").and_then(Value::as_array),
        ) {
            let probs = hourly.get("precipitation_probability").and_then(Value::as_array);
            let len = times.len().min(temps.len()).min(codes.len()).min(48);
            // Percorre até 48 horas alinhando tempo, temperatura, código WMO e probabilidade de chuva.
            for idx in 0..len {
                let Some(iso_time) = times[idx].as_str() else {
                    continue;
                };
                let Some(temp_c) = temps[idx].as_f64().filter(|v| v.is_finite()) else {
                    continue;
                };
                let code = codes[idx].as_u64().unwrap_or(2).min(99) as u16;
                let precip_prob = probs
                    .and_then(|arr| arr.get(idx))
                    .and_then(Value::as_f64)
                    .filter(|v| v.is_finite())
                    .unwrap_or(0.0);
                hourly_samples.push(RawHourlySample {
                    iso_time: iso_time.to_owned(),
                    temp_c,
                    wmo_code: code,
                    precip_prob,
                });
            }
        }
    }

    let mut daily_samples = Vec::new();
    if let Some(daily) = root.get("daily").and_then(Value::as_object) {
        if let (Some(dates), Some(codes), Some(mins), Some(maxs)) = (
            daily.get("time").and_then(Value::as_array),
            daily.get("weather_code").and_then(Value::as_array),
            daily.get("temperature_2m_min").and_then(Value::as_array),
            daily.get("temperature_2m_max").and_then(Value::as_array),
        ) {
            let winds = daily.get("wind_speed_10m_max").and_then(Value::as_array);
            let probs = daily.get("precipitation_probability_max").and_then(Value::as_array);
            let sunrises = daily.get("sunrise").and_then(Value::as_array);
            let sunsets = daily.get("sunset").and_then(Value::as_array);
            let uv_indexes = daily.get("uv_index_max").and_then(Value::as_array);
            let len = dates
                .len()
                .min(codes.len())
                .min(mins.len())
                .min(maxs.len())
                .min(5);
            // Extrai no máximo 5 dias fechados para montar a faixa semanal do widget.
            for idx in 0..len {
                let Some(iso_date) = dates[idx].as_str() else {
                    continue;
                };
                let (Some(temp_min_c), Some(temp_max_c)) = (
                    mins[idx].as_f64().filter(|v| v.is_finite()),
                    maxs[idx].as_f64().filter(|v| v.is_finite()),
                ) else {
                    continue;
                };
                let code = codes[idx].as_u64().unwrap_or(2).min(99) as u16;
                let wind_max_kmh = winds
                    .and_then(|arr| arr.get(idx))
                    .and_then(Value::as_f64)
                    .filter(|v| v.is_finite())
                    .unwrap_or(0.0);
                let precip_prob_max = probs
                    .and_then(|arr| arr.get(idx))
                    .and_then(Value::as_f64)
                    .filter(|v| v.is_finite())
                    .unwrap_or(0.0);
                let sunrise_iso = sunrises
                    .and_then(|arr| arr.get(idx))
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_owned();
                let sunset_iso = sunsets
                    .and_then(|arr| arr.get(idx))
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_owned();
                daily_samples.push(RawDailySample {
                    iso_date: iso_date.to_owned(),
                    wmo_code: code,
                    temp_min_c,
                    temp_max_c,
                    wind_max_kmh,
                    precip_prob_max,
                    sunrise_iso,
                    sunset_iso,
                    uv_index_max: uv_indexes
                        .and_then(|arr| arr.get(idx))
                        .and_then(Value::as_f64)
                        .filter(|v| v.is_finite() && *v >= 0.0),
                });
            }
        }
    }

    let now_ms = (current_unix_epoch_seconds().max(0) as u64).saturating_mul(1_000);
    Ok(assemble_weather_snapshot(
        location,
        now_ms,
        current_time_iso,
        current_temp,
        apparent_temp,
        humidity,
        wind_kmh,
        rain_prob,
        wmo_code,
        is_day,
        &hourly_samples,
        &daily_samples,
    ))
}

/// Codifica parâmetro UTF-8 no formato `application/x-www-form-urlencoded` sem depender de crates externos.
///
/// # Parâmetros
/// - `input`: termo curto validado anteriormente por `sanitize_city_query`.
///
/// # Retorno
/// String ASCII segura contendo apenas caracteres não reservados e escapes `%XX`.
fn percent_encode_utf8(input: &str) -> String {
    let mut encoded = String::with_capacity(input.len() * 2);
    // Converte bytes fora da lista não reservada em sequências hexadecimais `%XX`.
    for byte in input.as_bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                encoded.push(*byte as char);
            }
            b' ' => encoded.push_str("%20"),
            other => {
                encoded.push('%');
                let upper = (other >> 4) & 0xF;
                let lower = other & 0xF;
                encoded.push(char::from_digit(u32::from(upper), 16).unwrap_or('0').to_ascii_uppercase());
                encoded.push(char::from_digit(u32::from(lower), 16).unwrap_or('0').to_ascii_uppercase());
            }
        }
    }
    encoded
}

/// Realiza uma consulta HTTPS GET estrita via WinHTTP apenas para os domínios permitidos.
///
/// # Parâmetros
/// - `host`: domínio fixo da allowlist (`api.open-meteo.com`, `geocoding-api.open-meteo.com`, `get.geojs.io`, `ipwho.is` ou, para o Conversor de moedas, `api.frankfurter.dev`).
/// - `path_and_query`: caminho relativo começando em `/` com query string já codificada.
///
/// # Retorno
/// Corpo UTF-8/JSON limitado a `256 KiB` ou código de falha estável caso haja erro TLS, timeout ou status HTTP != 2xx.
#[cfg(windows)]
pub(crate) fn https_get_bounded(host: &str, path_and_query: &str) -> Result<Vec<u8>, &'static str> {
    if !matches!(
        host,
        "api.open-meteo.com" | "geocoding-api.open-meteo.com" | "get.geojs.io" | "ipwho.is" | "api.frankfurter.dev"
    ) {
        return Err("weather_http_host_forbidden");
    }
    https_get_public(host, path_and_query, MAX_WEATHER_HTTP_BYTES)
}

/// Faz a consulta GET a um servidor já validado pelo chamador, com TLS, tempo limite e tamanho máximo.
///
/// # Parâmetros
/// - `host`: domínio público, sem porta (entrada).
/// - `path_and_query`: caminho iniciado por `/` (entrada).
/// - `max_bytes`: maior corpo aceito (entrada).
pub(crate) fn https_get_public(host: &str, path_and_query: &str, max_bytes: usize) -> Result<Vec<u8>, &'static str> {
    https_public(host, path_and_query, None, max_bytes)
}

/// Envia um formulário a um servidor escolhido pelo chamador, com as mesmas proteções da consulta.
///
/// # Parâmetros
/// - `body`: campos já codificados como `application/x-www-form-urlencoded` (entrada).
pub(crate) fn https_post_form(host: &str, path: &str, body: &str, max_bytes: usize) -> Result<Vec<u8>, &'static str> {
    https_public(host, path, Some(body.as_bytes()), max_bytes)
}

/// Faz a consulta (`form` ausente) ou o envio de um formulário na porta padrão. Só uma resposta de sucesso é aceita.
fn https_public(host: &str, path_and_query: &str, form: Option<&[u8]>, max_bytes: usize) -> Result<Vec<u8>, &'static str> {
    let headers = if form.is_some() { "Content-Type: application/x-www-form-urlencoded" } else { "" };
    match https_call(host, 443, path_and_query, headers, form, max_bytes, true)? {
        (200..=299, body) => Ok(body),
        _ => Err("weather_http_status_rejected"),
    }
}

/// Faz um `GET`, ou um `POST` quando há corpo. Os demais campos seguem [`https_request`].
pub(crate) fn https_call(
    host: &str,
    port: u16,
    path_and_query: &str,
    headers: &str,
    body: Option<&[u8]>,
    max_bytes: usize,
    redirects: bool,
) -> Result<(u32, Vec<u8>), &'static str> {
    let method = if body.is_some() { "POST" } else { "GET" };
    https_request(method, host, port, path_and_query, headers, body, max_bytes, redirects)
}

/// Faz uma chamada HTTPS e devolve o código da resposta com o corpo.
///
/// # Parâmetros
/// - `headers`: cabeçalhos separados por `\r\n`, já conferidos pelo chamador (entrada).
/// - `method`: verbo fixo escolhido pelo chamador, como `PUT` (entrada).
/// - `body`: conteúdo enviado, que pode ser vazio (entrada).
/// - `redirects`: segue redirecionamentos. Precisa ser `false` quando `headers` leva uma credencial (entrada).
#[cfg(windows)]
#[allow(clippy::too_many_arguments)]
pub(crate) fn https_request(
    method: &str,
    host: &str,
    port: u16,
    path_and_query: &str,
    headers: &str,
    body: Option<&[u8]>,
    max_bytes: usize,
    redirects: bool,
) -> Result<(u32, Vec<u8>), &'static str> {
    use windows::core::PCWSTR;
    use windows::Win32::Networking::WinHttp::{
        WinHttpCloseHandle, WinHttpConnect, WinHttpOpen, WinHttpOpenRequest, WinHttpQueryDataAvailable,
        WinHttpQueryHeaders, WinHttpReadData, WinHttpReceiveResponse, WinHttpSendRequest,
        WinHttpSetTimeouts, WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, WINHTTP_FLAG_SECURE,
        WINHTTP_QUERY_FLAG_NUMBER, WINHTTP_QUERY_STATUS_CODE,
    };

    if !path_and_query.starts_with('/') {
        return Err("weather_http_host_forbidden");
    }

    struct OwnedWinHttp(*mut core::ffi::c_void);
    impl Drop for OwnedWinHttp {
        fn drop(&mut self) {
            if !self.0.is_null() {
                unsafe {
                    let _ = WinHttpCloseHandle(self.0);
                }
            }
        }
    }

    let to_wide = |s: &str| -> Vec<u16> { s.encode_utf16().chain(std::iter::once(0)).collect() };
    let ua_wide = to_wide("TokibiDesktop/0.1");
    let host_wide = to_wide(host);
    let get_wide = to_wide(method);
    let path_wide = to_wide(path_and_query);

    let session = unsafe {
        WinHttpOpen(
            PCWSTR(ua_wide.as_ptr()),
            WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
            PCWSTR::null(),
            PCWSTR::null(),
            0,
        )
    };
    if session.is_null() {
        return Err("weather_http_session_failed");
    }
    let _session_guard = OwnedWinHttp(session);

    unsafe {
        if WinHttpSetTimeouts(session, 4_000, 4_000, 6_000, 6_000).is_err() {
            return Err("weather_http_timeout_failed");
        }
    }

    let connect = unsafe { WinHttpConnect(session, PCWSTR(host_wide.as_ptr()), port, 0) };
    if connect.is_null() {
        return Err("weather_http_connect_failed");
    }
    let _connect_guard = OwnedWinHttp(connect);

    let request = unsafe {
        WinHttpOpenRequest(
            connect,
            PCWSTR(get_wide.as_ptr()),
            PCWSTR(path_wide.as_ptr()),
            PCWSTR::null(),
            PCWSTR::null(),
            std::ptr::null(),
            WINHTTP_FLAG_SECURE,
        )
    };
    if request.is_null() {
        return Err("weather_http_request_failed");
    }
    let _request_guard = OwnedWinHttp(request);

    unsafe {
        if !redirects {
            use windows_sys::Win32::Networking::WinHttp::{WINHTTP_DISABLE_REDIRECTS, WINHTTP_OPTION_DISABLE_FEATURE, WinHttpSetOption};
            let feature: u32 = WINHTTP_DISABLE_REDIRECTS;
            if WinHttpSetOption(request, WINHTTP_OPTION_DISABLE_FEATURE, (&feature as *const u32).cast(), 4) == 0 {
                return Err("weather_http_request_failed");
            }
        }
        if body.is_some() || !headers.is_empty() {
            let header = to_wide(headers);
            let form = body.unwrap_or_default();
            let size = u32::try_from(form.len()).map_err(|_| "weather_http_send_failed")?;
            // `u32::MAX` pede ao Windows que meça o cabeçalho pelo zero final.
            let sent = windows_sys::Win32::Networking::WinHttp::WinHttpSendRequest(
                request, header.as_ptr(), u32::MAX, form.as_ptr().cast(), size, size, 0,
            );
            if sent == 0 {
                return Err("weather_http_send_failed");
            }
        } else {
            WinHttpSendRequest(request, None, None, 0, 0, 0).map_err(|_| "weather_http_send_failed")?;
        }
        WinHttpReceiveResponse(request, std::ptr::null_mut())
            .map_err(|_| "weather_http_receive_failed")?;
    }

    let mut status_code: u32 = 0;
    let mut status_size: u32 = std::mem::size_of::<u32>() as u32;
    unsafe {
        WinHttpQueryHeaders(
            request,
            WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
            PCWSTR::null(),
            Some((&mut status_code as *mut u32).cast()),
            &mut status_size,
            std::ptr::null_mut(),
        )
        .map_err(|_| "weather_http_status_failed")?;
    }
    let mut buffer = Vec::new();
    // Consome blocos disponíveis até o limite pedido pelo chamador.
    loop {
        let mut available: u32 = 0;
        unsafe {
            WinHttpQueryDataAvailable(request, &mut available)
                .map_err(|_| "weather_http_read_failed")?;
        }
        if available == 0 {
            break;
        }
        let chunk_len = (available as usize).min(16_384);
        if buffer.len().saturating_add(chunk_len) > max_bytes {
            return Err("weather_http_payload_too_large");
        }
        let mut chunk = vec![0_u8; chunk_len];
        let mut downloaded: u32 = 0;
        unsafe {
            WinHttpReadData(request, chunk.as_mut_ptr().cast(), chunk_len as u32, &mut downloaded)
                .map_err(|_| "weather_http_read_failed")?;
        }
        if downloaded == 0 {
            break;
        }
        buffer.extend_from_slice(&chunk[..downloaded as usize]);
    }

    Ok((status_code, buffer))
}

#[cfg(not(windows))]
#[allow(clippy::too_many_arguments)]
pub(crate) fn https_request(
    _method: &str,
    _host: &str,
    _port: u16,
    _path_and_query: &str,
    _headers: &str,
    _body: Option<&[u8]>,
    _max_bytes: usize,
    _redirects: bool,
) -> Result<(u32, Vec<u8>), &'static str> {
    Err("weather_platform_unavailable")
}

#[cfg(not(windows))]
pub(crate) fn https_get_bounded(_host: &str, _path_and_query: &str) -> Result<Vec<u8>, &'static str> {
    Err("weather_platform_unavailable")
}

/// Lê e valida o arquivo de cache do clima sem ultrapassar 64 KiB.
fn read_persisted_weather(path: &Path) -> Result<Option<WeatherPersistedDataV1>, &'static str> {
    let file = match fs::File::open(path) {
        Ok(file) => file,
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(_) => return Err("weather_cache_read_failed"),
    };
    let mut raw = Vec::new();
    file.take(MAX_WEATHER_STORAGE_BYTES as u64 + 1)
        .read_to_end(&mut raw)
        .map_err(|_| "weather_cache_read_failed")?;
    if raw.len() > MAX_WEATHER_STORAGE_BYTES {
        return Err("weather_cache_oversized");
    }
    let parsed: WeatherPersistedDataV1 =
        serde_json::from_slice(&raw).map_err(|_| "weather_cache_corrupt")?;
    if parsed.schema_version != WEATHER_SCHEMA_VERSION
        || parsed.cached_snapshot.contract != WEATHER_CONTRACT_NAME
        || parsed.cached_snapshot.schema_version != WEATHER_SCHEMA_VERSION
    {
        return Err("weather_cache_schema_mismatch");
    }
    Ok(Some(parsed))
}

/// Persiste o cache de previsão do tempo de forma atômica sob `AppLocalData`.
fn write_persisted_weather(path: &Path, data: &WeatherPersistedDataV1) -> Result<(), &'static str> {
    let serialized = serde_json::to_vec_pretty(data).map_err(|_| "weather_cache_encode_failed")?;
    if serialized.len() > MAX_WEATHER_STORAGE_BYTES {
        return Err("weather_cache_oversized");
    }
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|_| "weather_cache_write_failed")?;
    }
    let temp_path = path.with_extension("tmp");
    {
        let mut temp_file = fs::File::create(&temp_path).map_err(|_| "weather_cache_write_failed")?;
        temp_file
            .write_all(&serialized)
            .and_then(|()| temp_file.sync_all())
            .map_err(|_| "weather_cache_write_failed")?;
    }
    fs::rename(&temp_path, path).map_err(|_| "weather_cache_write_failed")
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokibi_contracts::weather::WeatherConditionKind;

    #[test]
    fn parse_open_meteo_forecast_parses_current_hourly_and_daily() {
        let json_payload = serde_json::json!({
            "current": {
                "time": "2026-11-17T12:00",
                "temperature_2m": 24.4,
                "relative_humidity_2m": 65,
                "apparent_temperature": 25.0,
                "is_day": 1,
                "precipitation_probability": 20,
                "weather_code": 2,
                "wind_speed_10m": 12.2
            },
            "hourly": {
                "time": [
                    "2026-11-17T12:00", "2026-11-17T13:00", "2026-11-17T14:00", "2026-11-17T15:00",
                    "2026-11-17T16:00", "2026-11-17T17:00", "2026-11-17T18:00", "2026-11-17T19:00",
                    "2026-11-17T20:00", "2026-11-17T21:00", "2026-11-17T22:00", "2026-11-17T23:00"
                ],
                "temperature_2m": [24.0, 24.5, 25.0, 25.2, 24.0, 22.0, 20.0, 19.0, 18.0, 17.5, 17.0, 16.5],
                "weather_code": [0, 0, 1, 2, 2, 3, 61, 61, 3, 2, 0, 0],
                "precipitation_probability": [10, 10, 15, 20, 25, 40, 75, 80, 30, 15, 5, 5]
            },
            "daily": {
                "time": ["2026-11-17", "2026-11-18"],
                "weather_code": [2, 63],
                "temperature_2m_min": [17.0, 15.0],
                "temperature_2m_max": [26.0, 22.0],
                "wind_speed_10m_max": [14.0, 18.0],
                "precipitation_probability_max": [30, 85],
                "uv_index_max": [6.4, null],
                "sunrise": ["2026-11-17T05:12", "2026-11-18T05:12"],
                "sunset": ["2026-11-17T18:32", "2026-11-18T18:33"]
            }
        });

        let loc = WeatherLocation {
            mode: WeatherLocationMode::Manual,
            name: "Curitiba".to_owned(),
            region: "PR".to_owned(),
            country_code: "BR".to_owned(),
            latitude: -25.43,
            longitude: -49.27,
        };

        let snap = parse_open_meteo_forecast(&json_payload, loc).unwrap();
        assert_eq!(snap.status, WeatherLoadStatus::Ready);
        assert_eq!(snap.current_temp_c, 24);
        assert_eq!(snap.condition, WeatherConditionKind::PartlyCloudy);
        assert_eq!(snap.sunrise_label, "05:12");
        assert_eq!(snap.sunset_label, "18:32");
        assert_eq!(snap.daylight_label, "13h 20m");
        assert_eq!(snap.uv_index_max, Some(6.4));
        assert_eq!(snap.hourly.len(), 6);
        assert_eq!(snap.daily.len(), 2);
        assert_eq!(snap.daily[0].day_label, "Hoje");
        assert_eq!(snap.daily[1].day_label, "Qua");
        assert_eq!(snap.daily[1].condition, WeatherConditionKind::Rain);
    }

    #[test]
    fn percent_encode_utf8_handles_accents_safely() {
        assert_eq!(percent_encode_utf8("São Paulo"), "S%C3%A3o%20Paulo");
    }

    #[test]
    fn extract_ip_location_accepts_string_and_numeric_coordinates() {
        let geojs = serde_json::json!({
            "city": "São Paulo",
            "region": "São Paulo",
            "country_code": "br",
            "latitude": "-23.6293",
            "longitude": "-46.6351"
        });
        let parsed_geojs = extract_ip_location_from_json(
            &geojs,
            "city",
            "region",
            "country_code",
            "latitude",
            "longitude",
        )
        .unwrap();
        assert_eq!(parsed_geojs.name, "São Paulo");
        assert_eq!(parsed_geojs.country_code, "BR");
        assert_eq!(parsed_geojs.mode, WeatherLocationMode::Auto);

        let ipwhois = serde_json::json!({
            "success": true,
            "city": "Curitiba",
            "region": "Paraná",
            "country_code": "BR",
            "latitude": -25.4284,
            "longitude": -49.2733
        });
        let parsed_ipwhois = extract_ip_location_from_json(
            &ipwhois,
            "city",
            "region",
            "country_code",
            "latitude",
            "longitude",
        )
        .unwrap();
        assert_eq!(parsed_ipwhois.name, "Curitiba");
        assert_eq!(parsed_ipwhois.region, "Paraná");
    }

    #[test]
    fn geocoding_filtra_estado_adm1_e_endpoint_aplica_modelo_open_meteo() {
        let raw_geo = serde_json::json!({
            "results": [
                {
                    "name": "São Paulo",
                    "admin1": "São Paulo",
                    "country_code": "BR",
                    "feature_code": "ADM1",
                    "latitude": -22.0,
                    "longitude": -49.0
                },
                {
                    "name": "São Paulo",
                    "admin1": "São Paulo",
                    "country_code": "BR",
                    "feature_code": "PPLC",
                    "latitude": -23.5475,
                    "longitude": -46.6361
                },
                {
                    "name": "Uberlândia",
                    "admin1": "Minas Gerais",
                    "country_code": "BR",
                    "feature_code": "PPLA2",
                    "latitude": -18.9186,
                    "longitude": -48.2772
                }
            ]
        });
        let extracted = extract_geocoding_candidates_from_json(&raw_geo);
        assert_eq!(extracted.len(), 2);
        assert_eq!(extracted[0].name, "São Paulo");
        assert!((extracted[0].latitude - (-23.5475)).abs() < 1e-6);
        assert_eq!(extracted[1].name, "Uberlândia");

        let loc = WeatherLocation {
            mode: WeatherLocationMode::Manual,
            name: "Uberlândia".to_owned(),
            region: "Minas Gerais".to_owned(),
            country_code: "BR".to_owned(),
            latitude: -18.9186,
            longitude: -48.2772,
        };
        let path_ecmwf =
            build_open_meteo_forecast_path(&loc, WeatherForecastModel::EcmwfIfs025, true);
        assert!(path_ecmwf.contains("&models=ecmwf_ifs025"));
        assert!(path_ecmwf.contains("latitude=-18.9186"));
        let path_fallback =
            build_open_meteo_forecast_path(&loc, WeatherForecastModel::EcmwfIfs025, false);
        assert!(!path_fallback.contains("precipitation_probability"));
    }
}
