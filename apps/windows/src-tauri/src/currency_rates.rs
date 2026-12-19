//! Cotações do dia (Banco Central Europeu, via Frankfurter) para o Conversor de moedas.
//!
//! Regras de segurança:
//! - só um endereço fixo, `api.frankfurter.dev`, pelo mesmo cliente HTTPS limitado do clima (WinHTTP, TLS, 256 KiB, tempo limite);
//! - o caminho da consulta é uma constante; a janela não escolhe moeda, endereço nem parâmetros;
//! - a resposta é validada: só as moedas da lista fixa, valores finitos e positivos, data no formato AAAA-MM-DD;
//! - cache de 1 hora (falhas, 2 minutos) e uma consulta por vez; nenhuma informação do usuário sai do computador.

use std::{
    collections::BTreeMap,
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
    time::{Duration, Instant},
};

use serde::Serialize;
use serde_json::Value;

/// Servidor permitido.
const HOST: &str = "api.frankfurter.dev";
/// Consulta fixa: cotações mais recentes, tendo o euro como base, só das moedas oferecidas pelo widget.
const PATH: &str = "/v1/latest?symbols=BRL,USD,GBP,JPY,CAD,AUD,CHF,CNY,MXN";
/// Moedas aceitas na resposta (o euro é a base e vale 1).
const ALLOWED: [&str; 9] = ["BRL", "USD", "GBP", "JPY", "CAD", "AUD", "CHF", "CNY", "MXN"];
/// Validade do resultado bom.
const OK_TTL: Duration = Duration::from_secs(60 * 60);
/// Validade de uma falha.
const FAIL_TTL: Duration = Duration::from_secs(2 * 60);

/// Cotações entregues ao widget: quantas unidades de cada moeda valem 1 euro.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RatesSnapshot {
    /// Dia a que as cotações se referem (AAAA-MM-DD).
    pub date: String,
    /// Moeda -> unidades por 1 euro.
    pub rates: BTreeMap<String, f64>,
}

/// Último resultado: instante e cotações (`None` guarda uma falha).
static CACHE: Mutex<Option<(Instant, Option<RatesSnapshot>)>> = Mutex::new(None);
/// Indica uma consulta em andamento.
static FETCHING: AtomicBool = AtomicBool::new(false);

/// Libera `FETCHING` ao sair.
struct FetchGuard;

impl Drop for FetchGuard {
    fn drop(&mut self) {
        FETCHING.store(false, Ordering::SeqCst);
    }
}

/// Valida e converte a resposta do Frankfurter.
///
/// # Parâmetros
/// - `raw`: JSON recebido.
///
/// # Retorno
/// As cotações aceitas, ou um código de erro estável.
pub(crate) fn parse_rates(raw: &[u8]) -> Result<RatesSnapshot, &'static str> {
    let root: Value = serde_json::from_slice(raw).map_err(|_| "rates_json_invalid")?;
    let date = root.get("date").and_then(Value::as_str).ok_or("rates_date_missing")?;
    let bytes = date.as_bytes();
    let date_ok = bytes.len() == 10
        && bytes.iter().enumerate().all(|(index, byte)| if index == 4 || index == 7 { *byte == b'-' } else { byte.is_ascii_digit() });
    if !date_ok {
        return Err("rates_date_invalid");
    }
    let table = root.get("rates").and_then(Value::as_object).ok_or("rates_table_missing")?;
    let mut rates = BTreeMap::new();
    // Só as moedas conhecidas, com valor finito e positivo.
    for code in ALLOWED {
        if let Some(rate) = table.get(code).and_then(Value::as_f64) {
            if rate.is_finite() && rate > 0.0 && rate < 1.0e9 {
                rates.insert(code.to_owned(), rate);
            }
        }
    }
    if rates.is_empty() {
        return Err("rates_table_empty");
    }
    Ok(RatesSnapshot { date: date.to_owned(), rates })
}

/// Devolve as cotações em cache ou consulta o servidor se venceram. Bloqueante: chame de uma thread de trabalho.
pub(crate) fn snapshot() -> Result<RatesSnapshot, &'static str> {
    let stale = {
        let cache = CACHE.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        if let Some((at, value)) = cache.as_ref() {
            let ttl = if value.is_some() { OK_TTL } else { FAIL_TTL };
            if at.elapsed() < ttl {
                return value.clone().ok_or("Sem cotações agora.");
            }
        }
        cache.as_ref().and_then(|(_, value)| value.clone())
    };
    // Já há uma consulta em andamento: entrega o último valor, se existir.
    if FETCHING.swap(true, Ordering::SeqCst) {
        return stale.ok_or("Sem cotações agora.");
    }
    let _guard = FetchGuard;
    let fresh = crate::weather_engine::https_get_bounded(HOST, PATH).ok().and_then(|body| parse_rates(&body).ok());
    *CACHE.lock().unwrap_or_else(|poisoned| poisoned.into_inner()) = Some((Instant::now(), fresh.clone()));
    // Se a consulta falhou mas havia cotações antigas, elas ainda servem melhor que nada.
    fresh.or(stale).ok_or("Sem cotações agora.")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_only_known_positive_rates() {
        let raw = br#"{"amount":1.0,"base":"EUR","date":"2026-12-18","rates":{"BRL":6.1,"USD":1.05,"XYZ":3.0,"JPY":-1,"GBP":0}}"#;
        let parsed = parse_rates(raw).expect("formato válido");
        assert_eq!(parsed.date, "2026-12-18");
        assert_eq!(parsed.rates.len(), 2);
        assert!(parsed.rates.contains_key("BRL") && parsed.rates.contains_key("USD"));
    }

    #[test]
    fn rejects_bad_responses() {
        assert!(parse_rates(b"{").is_err());
        assert!(parse_rates(br#"{"date":"ontem","rates":{"BRL":6.1}}"#).is_err());
        assert!(parse_rates(br#"{"date":"2026-12-18","rates":{}}"#).is_err());
        assert!(parse_rates(br#"{"date":"2026-12-18"}"#).is_err());
    }
}
