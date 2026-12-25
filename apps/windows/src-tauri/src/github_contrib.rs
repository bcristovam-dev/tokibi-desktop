//! Calendário de contribuições do GitHub para o widget Gráfico de contribuições.
//!
//! Regras de segurança e privacidade:
//! - usa o GitHub CLI (`gh.exe`) já autenticado pelo usuário, o mesmo que o Hub usa; o Tokibi nunca vê nem guarda o token;
//! - a consulta GraphQL é uma constante fixa, sem nenhum dado vindo da janela;
//! - só roda se o monitoramento do GitHub estiver ligado em Geral › IA & Hooks (conferido pelo comando);
//! - devolve somente contagens por dia (nada de repositórios, títulos ou mensagens);
//! - o resultado fica em cache por 15 minutos, falhas por 2 minutos, e só há uma consulta por vez;
//! - a execução tem limite de tempo e de tamanho da resposta.

use std::{
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
    time::{Duration, Instant},
};

use serde::Serialize;
use serde_json::Value;

use crate::tool_process::run_tool;

/// Consulta fixa: só o total e a contagem de cada dia do último ano.
const QUERY: &str = "query { viewer { contributionsCollection { contributionCalendar { totalContributions weeks { contributionDays { contributionCount } } } } } }";
/// Semanas aceitas (o GitHub devolve até 53).
const MAX_WEEKS: usize = 54;
/// Maior contagem diária guardada.
const MAX_COUNT: u64 = 9_999;
/// Tamanho máximo lido da saída do `gh`.
const MAX_OUTPUT: u64 = 256 * 1024;
/// Tempo máximo de uma consulta.
const TIMEOUT: Duration = Duration::from_secs(15);
/// Validade do resultado bom.
const OK_TTL: Duration = Duration::from_secs(15 * 60);
/// Validade de uma falha, para não insistir a cada pedido.
const FAIL_TTL: Duration = Duration::from_secs(2 * 60);

/// Resultado entregue ao widget.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ContribSnapshot {
    /// `ok`, `disabled` (monitoramento desligado), `needs_auth` ou `unavailable`.
    pub status: &'static str,
    /// Total de contribuições no período.
    pub total: u32,
    /// Contagem por dia, semana a semana (da mais antiga à mais nova), até 7 dias por semana.
    pub weeks: Vec<Vec<u16>>,
}

impl ContribSnapshot {
    /// Resultado sem dados, com o motivo em `status`.
    ///
    /// # Parâmetros
    /// - `status`: `disabled`, `needs_auth` ou `unavailable`.
    pub(crate) fn empty(status: &'static str) -> Self {
        Self { status, total: 0, weeks: Vec::new() }
    }
}

/// Último resultado e o instante em que foi obtido.
static CACHE: Mutex<Option<(Instant, ContribSnapshot)>> = Mutex::new(None);
/// Indica uma consulta em andamento.
static FETCHING: AtomicBool = AtomicBool::new(false);

/// Libera `FETCHING` ao sair, mesmo se a consulta falhar no meio.
struct FetchGuard;

impl Drop for FetchGuard {
    fn drop(&mut self) {
        FETCHING.store(false, Ordering::SeqCst);
    }
}

/// Converte a resposta do `gh api graphql` em contagens por dia.
///
/// # Parâmetros
/// - `raw`: JSON devolvido pelo GitHub.
///
/// # Retorno
/// O calendário, ou um código de erro estável se a resposta não tiver o formato esperado.
pub(crate) fn parse_calendar(raw: &[u8]) -> Result<ContribSnapshot, &'static str> {
    let root: Value = serde_json::from_slice(raw).map_err(|_| "contrib_json_invalid")?;
    let calendar = root
        .pointer("/data/viewer/contributionsCollection/contributionCalendar")
        .ok_or("contrib_calendar_missing")?;
    let total = calendar.get("totalContributions").and_then(Value::as_u64).unwrap_or(0).min(u64::from(u32::MAX)) as u32;
    let mut weeks: Vec<Vec<u16>> = Vec::new();
    // Cada semana traz até 7 dias; contagens fora do formato viram zero e valores enormes são limitados.
    for week in calendar.get("weeks").and_then(Value::as_array).ok_or("contrib_weeks_missing")?.iter().take(MAX_WEEKS) {
        let days = week.get("contributionDays").and_then(Value::as_array).ok_or("contrib_days_missing")?;
        weeks.push(
            days.iter()
                .take(7)
                .map(|day| day.get("contributionCount").and_then(Value::as_u64).unwrap_or(0).min(MAX_COUNT) as u16)
                .collect(),
        );
    }
    if weeks.is_empty() {
        return Err("contrib_weeks_missing");
    }
    Ok(ContribSnapshot { status: "ok", total, weeks })
}

/// Esquece o último resultado. Chame depois de a pessoa entrar na conta, para o widget não esperar o próximo ciclo.
pub(crate) fn forget() {
    *CACHE.lock().unwrap_or_else(|poisoned| poisoned.into_inner()) = None;
}

/// Reconhece a mensagem do `gh` para quem ainda não entrou na conta.
pub(crate) fn needs_login(stderr: &str) -> bool {
    stderr.contains("auth login") || stderr.contains("not logged") || stderr.contains("401")
}

/// Executa o `gh` uma vez e devolve o calendário ou o motivo da falha.
fn fetch() -> ContribSnapshot {
    let Some(gh) = crate::ai_telemetry::resolve_gh_executable() else {
        return ContribSnapshot::empty("unavailable");
    };
    let args = ["api".to_owned(), "graphql".to_owned(), "-f".to_owned(), format!("query={QUERY}")];
    match run_tool(&gh, &args, TIMEOUT, MAX_OUTPUT) {
        Some(out) if out.ok => parse_calendar(&out.stdout).unwrap_or_else(|_| ContribSnapshot::empty("unavailable")),
        Some(out) if needs_login(&out.stderr) => ContribSnapshot::empty("needs_auth"),
        _ => ContribSnapshot::empty("unavailable"),
    }
}

/// Devolve o calendário em cache ou consulta o GitHub se ele venceu; só uma consulta roda por vez.
/// Bloqueante: chame de uma thread de trabalho.
pub(crate) fn snapshot() -> ContribSnapshot {
    let stale = {
        let cache = CACHE.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        if let Some((at, value)) = cache.as_ref() {
            let ttl = if value.status == "ok" { OK_TTL } else { FAIL_TTL };
            if at.elapsed() < ttl {
                return value.clone();
            }
        }
        cache.as_ref().map(|(_, value)| value.clone())
    };
    // Outra consulta já está em andamento: devolve o que houver (ou "indisponível") sem abrir um segundo `gh`.
    if FETCHING.swap(true, Ordering::SeqCst) {
        return stale.unwrap_or_else(|| ContribSnapshot::empty("unavailable"));
    }
    let _guard = FetchGuard;
    let fresh = fetch();
    *CACHE.lock().unwrap_or_else(|poisoned| poisoned.into_inner()) = Some((Instant::now(), fresh.clone()));
    fresh
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_weeks_and_clamps_counts() {
        let raw = br#"{"data":{"viewer":{"contributionsCollection":{"contributionCalendar":{"totalContributions":12,"weeks":[
            {"contributionDays":[{"contributionCount":0},{"contributionCount":3},{"contributionCount":123456}]},
            {"contributionDays":[{"contributionCount":"x"},{"contributionCount":9}]}]}}}}}"#;
        let parsed = parse_calendar(raw).expect("formato válido");
        assert_eq!(parsed.status, "ok");
        assert_eq!(parsed.total, 12);
        assert_eq!(parsed.weeks, vec![vec![0, 3, 9_999], vec![0, 9]]);
    }

    #[test]
    fn rejects_unexpected_shapes() {
        assert!(parse_calendar(b"nao e json").is_err());
        assert!(parse_calendar(br#"{"data":{}}"#).is_err());
        assert!(parse_calendar(br#"{"data":{"viewer":{"contributionsCollection":{"contributionCalendar":{"weeks":[]}}}}}"#).is_err());
    }

    #[test]
    fn limits_weeks_and_days() {
        let day = r#"{"contributionCount":1}"#;
        let week = format!(r#"{{"contributionDays":[{}]}}"#, vec![day; 9].join(","));
        let raw = format!(
            r#"{{"data":{{"viewer":{{"contributionsCollection":{{"contributionCalendar":{{"totalContributions":1,"weeks":[{}]}}}}}}}}}}"#,
            vec![week; 80].join(",")
        );
        let parsed = parse_calendar(raw.as_bytes()).expect("formato válido");
        assert_eq!(parsed.weeks.len(), MAX_WEEKS);
        assert!(parsed.weeks.iter().all(|week| week.len() == 7));
    }
}
