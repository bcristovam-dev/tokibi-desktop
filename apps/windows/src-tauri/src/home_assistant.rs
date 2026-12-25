//! Home Assistant da casa, lido e comandado pela API REST dele.
//!
//! Regras de segurança:
//! - o token de longa duração fica no Cofre do Windows e nunca volta para as telas nem para os logs;
//! - só são lidas as entidades escolhidas em um cartão salvo. A lista completa aparece apenas no editor do PC;
//! - os serviços vêm de uma lista fechada no Core: a tela envia só a entidade e o nível.

use std::collections::BTreeMap;
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};

use serde_json::{Value, json};
use tokibi_contracts::gadgets_hub::{GadgetsHaEntityV1, GadgetsPersistedConfigV1};
use tokibi_core::device_cards::{DeviceUrl, chosen_entities, device_url, ha_is_on, ha_level, ha_service, valid_entity};
use tokibi_core::gadgets_hub::sanitize_plain_text;

use crate::credential_vault::load_ha_login;
use crate::lan_http::{LanReply, lan_request};
use crate::panel_widgets::saved_cards;

const REFRESH: Duration = Duration::from_secs(5);
const RETRY: Duration = Duration::from_secs(20);
const MAX_NEEDED: usize = 96;
/// Com mais entidades que isto, uma leitura da lista inteira custa menos que várias chamadas.
const ONE_BY_ONE: usize = 8;
const MAX_LIST: usize = 12 * 1024 * 1024;
const MAX_CHOICES: usize = 3_000;

#[derive(Default)]
struct Store {
    at: Option<Instant>,
    loading: bool,
    status: &'static str,
    entities: BTreeMap<String, GadgetsHaEntityV1>,
}

static STORE: Mutex<Store> = Mutex::new(Store { at: None, loading: false, status: "", entities: BTreeMap::new() });

fn store() -> MutexGuard<'static, Store> {
    STORE.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// Lê o endereço do Home Assistant. Aceita `http` só na rede local.
pub(crate) fn ha_url(raw: &str) -> Option<DeviceUrl> {
    device_url(raw, &["http", "https"]).filter(|url| url.login.is_none() && !url.path.contains('?'))
}

/// Entidades escolhidas nos cartões salvos, sem repetir.
pub(crate) fn ha_needs(config: &GadgetsPersistedConfigV1) -> Vec<String> {
    let mut needs = Vec::new();
    for card in saved_cards(config).filter(|card| card.widget_type == "ha") {
        for (id, _) in chosen_entities(&card) {
            if needs.len() < MAX_NEEDED && !needs.contains(&id) {
                needs.push(id);
            }
        }
    }
    needs
}

/// Faz a próxima leitura começar sem espera, depois de uma troca de endereço ou token.
pub(crate) fn ha_reconnect() {
    let mut store = store();
    store.at = None;
    store.status = "";
    store.entities.clear();
}

/// Devolve a última leitura e atualiza em segundo plano a que venceu.
///
/// # Parâmetros
/// - `needs`: entidades dos cartões salvos (entrada).
/// - `on_change`: chamado quando a leitura traz uma mudança (entrada).
pub(crate) fn ha_state(needs: &[String], on_change: impl Fn() + Send + 'static) -> (String, Vec<GadgetsHaEntityV1>) {
    let mut guard = store();
    if needs.is_empty() {
        guard.entities.clear();
        guard.at = None;
        return Default::default();
    }
    guard.entities.retain(|id, _| needs.contains(id));
    let missing = needs.iter().any(|id| !guard.entities.contains_key(id));
    // Uma entidade recém-escolhida não espera a próxima rodada.
    let wait = if guard.status == "ready" { if missing { Duration::from_secs(1) } else { REFRESH } } else { RETRY };
    let due = !guard.loading && guard.at.is_none_or(|at| at.elapsed() >= wait);
    let out = (if guard.status.is_empty() { "loading" } else { guard.status }.to_owned(), guard.entities.values().cloned().collect());
    if due {
        guard.loading = true;
        drop(guard);
        refresh(needs.to_vec(), Duration::ZERO, on_change);
    }
    out
}

/// Lê as entidades em outra thread, depois de `delay`.
fn refresh(needs: Vec<String>, delay: Duration, on_change: impl Fn() + Send + 'static) {
    let started = std::thread::Builder::new().name("tokibi-home".to_owned()).spawn(move || {
        std::thread::sleep(delay);
        let result = read(&needs);
        let changed = {
            let mut store = store();
            store.loading = false;
            store.at = Some(Instant::now());
            let before = store.status;
            match result {
                Ok(entities) => {
                    store.status = "ready";
                    let changed = store.entities != entities;
                    store.entities = entities;
                    changed || before != "ready"
                }
                Err(status) => {
                    store.status = status;
                    // Sem resposta, um estado antigo poderia parecer atual.
                    let had = !store.entities.is_empty();
                    store.entities.clear();
                    had || before != status
                }
            }
        };
        if changed {
            on_change();
        }
    });
    if started.is_err() {
        store().loading = false;
    }
}

/// Chama a API com o token do Cofre.
///
/// # Retorno
/// `off`, `auth` ou `error` quando não há uma resposta utilizável. O código 404 é devolvido ao chamador.
fn call(path: &str, body: Option<&Value>, max: usize) -> Result<LanReply, &'static str> {
    let (raw, token) = load_ha_login().map_err(|_| "error")?.ok_or("off")?;
    let url = ha_url(&raw).ok_or("off")?;
    let headers = zeroize::Zeroizing::new(format!("Authorization: Bearer {}\r\nContent-Type: application/json", token.as_str()));
    let body = body.map(Value::to_string);
    let path = format!("{}{path}", url.path.trim_end_matches('/'));
    let reply = lan_request(&url, &path, &headers, body.as_deref().map(str::as_bytes), max, |_, _| None).map_err(|_| "error")?;
    match reply.status {
        200..=299 | 404 => Ok(reply),
        401 | 403 => Err("auth"),
        _ => Err("error"),
    }
}

fn read(needs: &[String]) -> Result<BTreeMap<String, GadgetsHaEntityV1>, &'static str> {
    // Uma entidade apagada continua na lista, como indisponível.
    let mut out: BTreeMap<String, GadgetsHaEntityV1> =
        needs.iter().map(|id| (id.clone(), GadgetsHaEntityV1 { id: id.clone(), ..GadgetsHaEntityV1::default() })).collect();
    let mut add = |item: &Value| {
        let entity = parse_entity(item);
        if let Some(slot) = out.get_mut(&entity.id) {
            *slot = entity;
        }
    };
    if needs.len() > ONE_BY_ONE {
        let reply = call("/api/states", None, MAX_LIST)?;
        let root: Value = serde_json::from_slice(&reply.body).map_err(|_| "error")?;
        root.as_array().ok_or("error")?.iter().for_each(&mut add);
    } else {
        for id in needs {
            let reply = call(&format!("/api/states/{id}"), None, 256 * 1024)?;
            if reply.status != 404 {
                add(&serde_json::from_slice(&reply.body).map_err(|_| "error")?);
            }
        }
    }
    Ok(out)
}

fn parse_entity(item: &Value) -> GadgetsHaEntityV1 {
    let text = |value: Option<&Value>, max: usize| sanitize_plain_text(value.and_then(Value::as_str).unwrap_or(""), max);
    let id = item.get("entity_id").and_then(Value::as_str).filter(|id| valid_entity(id)).unwrap_or("").to_owned();
    let state = text(item.get("state"), 40);
    let extra = item.get("attributes");
    let number = |key: &str| extra.and_then(|extra| extra.get(key)).and_then(Value::as_f64);
    let percent = number("brightness")
        .map(|value| value / 2.55)
        .or_else(|| number("percentage"))
        .or_else(|| number("current_position"))
        .or_else(|| number("volume_level").map(|value| value * 100.0));
    GadgetsHaEntityV1 {
        on: ha_is_on(&id, &state),
        unit: text(extra.and_then(|extra| extra.get("unit_of_measurement")), 12),
        percent: percent.filter(|value| (0.0..=100.5).contains(value)).map(|value| value.round() as u8),
        id,
        state,
    }
}

/// Troca o estado de uma entidade ou ajusta o nível dela.
///
/// # Parâmetros
/// - `id`: entidade já conferida com o cartão salvo (entrada).
/// - `level`: nível de 0 a 100, ou `None` para ligar e desligar (entrada).
pub(crate) fn ha_command(id: &str, level: Option<u8>, on_change: impl Fn() + Send + 'static) -> Result<&'static str, &'static str> {
    let on = {
        let store = store();
        let entity = store.entities.get(id).filter(|_| store.status == "ready").ok_or("ha_not_ready")?;
        if matches!(entity.state.as_str(), "" | "unavailable") {
            return Err("ha_unavailable");
        }
        entity.on
    };
    let (domain, service, body) = match level {
        Some(level) => {
            let (domain, service, field, value) = ha_level(id, level).ok_or("device_action_unknown")?;
            let mut body = json!({ "entity_id": id });
            body[field] = value.into();
            (domain, service, body)
        }
        None => {
            let (domain, service) = ha_service(id, on).ok_or("device_action_unknown")?;
            (domain, service, json!({ "entity_id": id }))
        }
    };
    let reply = call(&format!("/api/services/{domain}/{service}"), Some(&body), 4 * 1024 * 1024);
    match reply {
        Ok(reply) if reply.status != 404 => {}
        Err("auth") => return Err("ha_auth"),
        _ => return Err("ha_failed"),
    }
    let needs = {
        let mut store = store();
        if store.loading {
            // A leitura em andamento pode ser anterior ao comando.
            store.at = None;
            Vec::new()
        } else {
            store.loading = true;
            store.entities.keys().cloned().collect()
        }
    };
    if !needs.is_empty() {
        // Uma lâmpada leva um instante para confirmar o novo estado.
        refresh(needs, Duration::from_millis(500), on_change);
    }
    Ok("Comando enviado para a casa")
}

/// Entidades do Home Assistant em ordem de nome, como `(código, nome)`.
pub(crate) fn ha_entities() -> Result<Vec<(String, String)>, &'static str> {
    let reply = call("/api/states", None, MAX_LIST).map_err(|status| match status {
        "off" => "ha_off",
        "auth" => "ha_auth",
        _ => "ha_failed",
    })?;
    let root: Value = serde_json::from_slice(&reply.body).map_err(|_| "ha_failed")?;
    let mut list: Vec<(String, String)> = root
        .as_array()
        .ok_or("ha_failed")?
        .iter()
        .filter_map(|item| {
            let id = item.get("entity_id")?.as_str().filter(|id| valid_entity(id))?;
            let name = item.get("attributes").and_then(|extra| extra.get("friendly_name")).and_then(Value::as_str).unwrap_or(id);
            Some((id.to_owned(), sanitize_plain_text(&name.replace('|', " "), 48)))
        })
        .take(MAX_CHOICES)
        .collect();
    list.sort_by_key(|(id, name)| (name.to_lowercase(), id.clone()));
    Ok(list)
}
