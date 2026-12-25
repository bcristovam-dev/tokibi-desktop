//! Regras puras e sanitização determinística para Cotas de IA, Sessões CLI e Hooks opt-in.
//!
//! Este módulo permanece 100% independente de I/O, `serde_json`, processos ou rede: expõe apenas
//! normalização numérica, extração segura de nome de pasta, parsing UTC RFC-3339 e ordenação de listas.

use crate::gadgets_hub::sanitize_plain_text;
use tokibi_contracts::gadgets_hub::{
    GadgetsAiProviderQuotaV1, GadgetsAiQuotaWindowV1, GadgetsAiSessionItemV1,
};

/// Prefixo/marcador estável incluído em comandos gerenciados pelo instalador opt-in do Tokibi.
pub const TOKIBI_HOOK_COMMAND_MARKER: &str = "--agent-hook";
/// Marcador estável usado especificamente no callback `statusLine` do Antigravity CLI.
pub const TOKIBI_STATUSLINE_MARKER: &str = "--agent-statusline";

/// Eventos oficiais configurados por provedor no instalador opt-in de hooks (`Claude Code`).
pub const CLAUDE_HOOK_EVENTS: &[&str] = &[
    "SessionStart",
    "UserPromptSubmit",
    "PreToolUse",
    "PermissionRequest",
    "PostToolUse",
    "Notification",
    "Stop",
    "SessionEnd",
];
/// Eventos oficiais suportados no `~/.codex/hooks.json` do Codex CLI.
pub const CODEX_HOOK_EVENTS: &[&str] = &[
    "SessionStart",
    "UserPromptSubmit",
    "PermissionRequest",
    "PostToolUse",
    "Interrupt",
    "Stop",
    "SessionEnd",
];
/// Eventos configurados no `~/.gemini/antigravity-cli/settings.json` além do `statusLine`.
pub const ANTIGRAVITY_HOOK_EVENTS: &[&str] = &[
    "SessionStart",
    "BeforeAgent",
    "AfterAgent",
    "SessionEnd",
];

/// Intervalo mínimo automático em segundos entre consultas diretas ao `agy -p "/usage"` quando ativo (`5 min`).
pub const ANTIGRAVITY_CLI_PROBE_TTL_SEC: i64 = 300;
/// Janela em segundos em que um callback recente de `statusLine` dispensa executar o CLI do Antigravity (`5 min`).
pub const ANTIGRAVITY_STATUSLINE_FRESH_SEC: i64 = 300;
/// Pausa inicial em segundos aplicada após timeout preventivo ou falha do `agy -p "/usage"` (`30 min`).
pub const ANTIGRAVITY_FAILURE_COOLDOWN_BASE_SEC: i64 = 1_800;
/// Intervalo mínimo anti-spam em segundos entre cliques manuais consecutivos em `Atualizar agora`.
pub const ANTIGRAVITY_MANUAL_MIN_INTERVAL_SEC: i64 = 10;
/// Tempo limite máximo (`8,0 s`) para aguardar `agy.exe`, estritamente menor que o fallback de `10 s` para OAuth no navegador.
pub const ANTIGRAVITY_PROBE_TIMEOUT_MS: u64 = 8_000;

/// Motivo determinístico que justifica pular a execução do processo `agy -p "/usage"` neste ciclo.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AntigravityProbeSkipReason {
    /// Provedor Antigravity desabilitado em `general.ai.antigravityEnabled`.
    Disabled,
    /// Hook `--agent-statusline` já entregou janelas reais dentro da janela de frescor (`300 s`).
    FreshStatusLineHook,
    /// Execução anterior retornou vazio ou sem autenticação e aguarda ação manual ou callback `statusLine`.
    PausedAuthOrEmpty,
    /// Pausa exponencial (`30 min`..`2 h`) ativa após timeout preventivo ou erro anterior.
    InCooldown,
    /// Antigravity IDE/CLI não está em execução no momento e o cache inicial já possui leituras válidas.
    IdleCached,
    /// Última leitura válida ainda está dentro do TTL automático (`300 s`) ou do intervalo manual mínimo (`10 s`).
    CacheFresh,
}

/// Decisão pura sobre executar ou adiar o subprocesso `agy.exe -p "/usage"` no coletor Windows.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AntigravityProbeDecision {
    /// Autoriza iniciar `agy.exe -p "/usage"` respeitando o teto de `8,0 s`.
    Run,
    /// Evita iniciar `agy.exe` pelo motivo enumerado.
    Skip(AntigravityProbeSkipReason),
}

/// Entradas puras de estado avaliadas antes de decidir se o coletor pode iniciar `agy.exe`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct AntigravityProbePolicyInput {
    /// Indica se o monitoramento do Antigravity está ativo nas preferências `general.ai`.
    pub antigravity_enabled: bool,
    /// `true` apenas quando o usuário clicou explicitamente em `Atualizar agora` ou `POST /api/ai/refresh`.
    pub manual_refresh: bool,
    /// Instante UTC atual em segundos UNIX.
    pub now_epoch: i64,
    /// Instante UNIX da última execução de `agy -p "/usage"` (`0` se nunca executado nesta sessão).
    pub last_probe_epoch: i64,
    /// Limite UNIX até o qual tentativas automáticas permanecem em backoff após erro/timeout (`0` = livre).
    pub cooldown_until_epoch: i64,
    /// `true` quando uma execução anterior encerrou sem JSON de cotas e pausou retentativas automáticas.
    pub paused_until_manual_or_hook: bool,
    /// Instante UNIX do último callback `--agent-statusline` válido recebido para Antigravity.
    pub last_hook_quota_epoch: Option<i64>,
    /// Indica se já existem janelas válidas cacheadas para exibir na interface sem novo processo.
    pub has_cached_windows: bool,
    /// Indica se há processo do Antigravity IDE ou `agy.exe` ativo no computador neste instante.
    pub running_ide_or_cli: bool,
}

/// Calcula o fim da pausa exponencial após falhas consecutivas do CLI Antigravity (`30 min`, `60 min`, `2 h`).
///
/// # Parâmetros
/// - `now_epoch`: instante UTC atual em segundos UNIX (entrada).
/// - `consecutive_failures`: quantidade acumulada de falhas ou timeouts preventivos seguidos (entrada).
///
/// # Retorno
/// Carimbo UNIX em segundos até o qual sondagens automáticas devem permanecer suspensas.
pub fn compute_antigravity_cooldown_until(now_epoch: i64, consecutive_failures: u32) -> i64 {
    if consecutive_failures == 0 {
        return now_epoch;
    }
    let shift = consecutive_failures.saturating_sub(1).min(2);
    let duration = ANTIGRAVITY_FAILURE_COOLDOWN_BASE_SEC.saturating_mul(1_i64 << shift);
    now_epoch.saturating_add(duration)
}

/// Decide de forma determinística se o coletor pode invocar `agy.exe -p "/usage"` sem risco de loop ou OAuth surpresa.
///
/// # Parâmetros
/// - `input`: retrato imutável de configuração, cache, hook e atividade local do processo (entrada).
///
/// # Retorno
/// `AntigravityProbeDecision::Run` quando autorizado ou `Skip(motivo)` quando bloqueado com segurança.
pub fn decide_antigravity_cli_probe(input: &AntigravityProbePolicyInput) -> AntigravityProbeDecision {
    if !input.antigravity_enabled {
        return AntigravityProbeDecision::Skip(AntigravityProbeSkipReason::Disabled);
    }

    if !input.manual_refresh {
        if let Some(hook_ep) = input.last_hook_quota_epoch {
            if input.now_epoch.saturating_sub(hook_ep) < ANTIGRAVITY_STATUSLINE_FRESH_SEC {
                return AntigravityProbeDecision::Skip(
                    AntigravityProbeSkipReason::FreshStatusLineHook,
                );
            }
        }
    }

    let age = input.now_epoch.saturating_sub(input.last_probe_epoch);
    if input.manual_refresh {
        if input.last_probe_epoch > 0 && age < ANTIGRAVITY_MANUAL_MIN_INTERVAL_SEC {
            return AntigravityProbeDecision::Skip(AntigravityProbeSkipReason::CacheFresh);
        }
        return AntigravityProbeDecision::Run;
    }

    if input.paused_until_manual_or_hook {
        return AntigravityProbeDecision::Skip(AntigravityProbeSkipReason::PausedAuthOrEmpty);
    }
    if input.now_epoch < input.cooldown_until_epoch {
        return AntigravityProbeDecision::Skip(AntigravityProbeSkipReason::InCooldown);
    }
    if input.last_probe_epoch > 0 && input.has_cached_windows && !input.running_ide_or_cli {
        return AntigravityProbeDecision::Skip(AntigravityProbeSkipReason::IdleCached);
    }
    if input.last_probe_epoch > 0 && age < ANTIGRAVITY_CLI_PROBE_TTL_SEC {
        return AntigravityProbeDecision::Skip(AntigravityProbeSkipReason::CacheFresh);
    }

    AntigravityProbeDecision::Run
}

/// Normaliza uma porcentagem de uso em ponto flutuante garantindo pares consistentes `[0..=100]` (`usado`, `restante`).
///
/// # Parâmetros
/// - `used_pct`: porcentagem consumida vinda do CLI/JSONL (entrada).
///
/// # Retorno
/// Tupla `(used_percent, remaining_percent)` onde a soma é sempre `100`.
pub fn compute_used_and_remaining(used_pct: f64) -> (u8, u8) {
    if !used_pct.is_finite() {
        return (0, 100);
    }
    let clamped_used = used_pct.round().clamp(0.0, 100.0) as u8;
    let remaining = 100u8.saturating_sub(clamped_used);
    (clamped_used, remaining)
}

/// Extrai apenas o nome final da pasta/workspace sem jamais vazar caminhos locais absolutos ou URIs completos.
///
/// # Parâmetros
/// - `raw_path`: caminho Windows/POSIX ou `file://` opcionalmente percent-codificado (entrada).
///
/// # Retorno
/// Nome curto da pasta (`<= 36` caracteres) ou `"workspace"` quando vazio.
pub fn sanitize_folder_basename(raw_path: &str) -> String {
    let trimmed = raw_path
        .trim()
        .trim_matches('"')
        .trim_end_matches(['/', '\\']);
    if trimmed.is_empty() {
        return "workspace".to_owned();
    }
    let no_scheme = trimmed.strip_prefix("file:///").unwrap_or(trimmed);
    let last = no_scheme
        .rsplit(['/', '\\'])
        .find(|part| !part.is_empty())
        .unwrap_or("workspace");
    let decoded = last.replace("%20", " ").replace("%3A", "");
    let clean = sanitize_plain_text(&decoded, 36);
    if clean.is_empty() || (clean.len() == 2 && clean.ends_with(':')) {
        "workspace".to_owned()
    } else {
        clean
    }
}

/// Converte identificadores internos de plano (`plus`, `pro`, `max`, `team`) para rótulo curto da interface.
///
/// # Parâmetros
/// - `raw`: slug textual vindo do provedor (entrada).
///
/// # Retorno
/// Rótulo capitalizado limpo (`<= 20` caracteres).
pub fn normalize_plan_label(raw: &str) -> String {
    let lower = raw.trim().to_ascii_lowercase();
    match lower.as_str() {
        "" | "none" | "unknown" => String::new(),
        "plus" => "Plus".to_owned(),
        "pro" => "Pro".to_owned(),
        "max" => "Max".to_owned(),
        "team" => "Team".to_owned(),
        "enterprise" => "Enterprise".to_owned(),
        "free" => "Free".to_owned(),
        "claude_max" | "max_20x" | "max_5x" => "Max".to_owned(),
        "claude_pro" => "Pro".to_owned(),
        _ => sanitize_plain_text(raw, 20),
    }
}

/// Converte carimbo ISO-8601 UTC (`YYYY-MM-DDTHH:MM:SS...Z`) em segundos UNIX sem dependências externas.
///
/// # Parâmetros
/// - `iso`: string de data/hora ISO-8601 (entrada).
///
/// # Retorno
/// Segundos desde a época UNIX quando o formato mínimo `YYYY-MM-DDTHH:MM:SS` é válido.
pub fn parse_rfc3339_utc_epoch(iso: &str) -> Option<i64> {
    let clean = iso.trim();
    if clean.len() < 19 {
        return None;
    }
    let bytes = clean.as_bytes();
    if bytes.get(4) != Some(&b'-')
        || bytes.get(7) != Some(&b'-')
        || (bytes.get(10) != Some(&b'T') && bytes.get(10) != Some(&b' '))
        || bytes.get(13) != Some(&b':')
        || bytes.get(16) != Some(&b':')
    {
        return None;
    }
    let year: i64 = clean[0..4].parse().ok()?;
    let month: i64 = clean[5..7].parse().ok()?;
    let day: i64 = clean[8..10].parse().ok()?;
    let hour: i64 = clean[11..13].parse().ok()?;
    let min: i64 = clean[14..16].parse().ok()?;
    let sec: i64 = clean[17..19].parse().ok()?;
    if !(1970..=2100).contains(&year)
        || !(1..=12).contains(&month)
        || !(1..=31).contains(&day)
        || hour > 23
        || min > 59
        || sec > 59
    {
        return None;
    }
    // Converte data civil UTC para dias desde 1970-01-01 usando algoritmo de Howard Hinnant.
    let y = year - i64::from(month <= 2);
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let m_adj = month + if month > 2 { -3 } else { 9 };
    let doy = (153 * m_adj + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let days = era * 146_097 + doe - 719_468;
    Some(days * 86_400 + hour * 3_600 + min * 60 + sec)
}

/// Constrói janela de cota padronizada para `5 horas`, `Semanal` ou janelas nomeadas.
///
/// # Parâmetros
/// - `id`: identificador estável da janela (entrada).
/// - `label`: título curto PT-BR (entrada).
/// - `used_pct`: porcentagem já usada em ponto flutuante (entrada).
/// - `resets_at_epoch`: instante UNIX previsto de reinício (entrada).
/// - `window_minutes`: duração da janela em minutos (`300`, `10080`, entrada).
pub fn make_quota_window(
    id: &str,
    label: &str,
    used_pct: f64,
    resets_at_epoch: Option<i64>,
    window_minutes: u32,
) -> GadgetsAiQuotaWindowV1 {
    let (used_percent, remaining_percent) = compute_used_and_remaining(used_pct);
    GadgetsAiQuotaWindowV1 {
        id: sanitize_plain_text(id, 32),
        label: sanitize_plain_text(label, 28),
        used_percent,
        remaining_percent,
        resets_at_epoch: resets_at_epoch.filter(|v| *v > 0),
        window_minutes,
    }
}

/// Verifica se uma entrada JSON de hook ou status-line pertence ao relé nativo do Tokibi.
///
/// # Parâmetros
/// - `command`: campo textual `command` dentro da configuração do CLI (entrada).
///
/// # Retorno
/// `true` somente quando o comando invoca `--agent-hook` ou `--agent-statusline` do Tokibi.
pub fn is_tokibi_managed_command(command: &str) -> bool {
    let lower = command.trim().to_ascii_lowercase();
    lower.contains(TOKIBI_HOOK_COMMAND_MARKER) || lower.contains(TOKIBI_STATUSLINE_MARKER)
}

/// Ordena provedores de cota em sequência previsível para exibição nas páginas `Cotas IA`.
///
/// # Parâmetros
/// - `quotas`: coleção bruta coletada dos provedores (entrada).
///
/// # Retorno
/// Lista limitada e ordenada para exibição segura nas superfícies Desktop e Mobile.
pub fn order_provider_quotas(mut quotas: Vec<GadgetsAiProviderQuotaV1>) -> Vec<GadgetsAiProviderQuotaV1> {
    let provider_rank = |provider: &str| match provider {
        "codex" => 0usize,
        "antigravity" => 1,
        "claude" => 2,
        "chatgpt" => 3,
        _ => 9,
    };
    // Mantém provedores com janelas ativas na primeira página antes dos cartões desconectados/sem dados.
    quotas.sort_by_key(|q| {
        let availability_tier = if !q.windows.is_empty() && q.status == "ready" {
            0usize
        } else if !q.windows.is_empty() {
            1
        } else if q.status != "needs_auth" {
            2
        } else {
            3
        };
        (availability_tier, provider_rank(&q.provider))
    });
    quotas.truncate(8);
    quotas
}

/// Sessões entregues à interface. Há folga para o cartão que mostra só um dos programas.
const MAX_AI_SESSIONS: usize = 16;

/// Remove sessões antigas ou inválidas e retorna as [`MAX_AI_SESSIONS`] mais recentes para a interface.
///
/// # Parâmetros
/// - `sessions`: lista de sessões combinadas entre hooks e logs locais (entrada).
///
/// # Retorno
/// Lista deduplicada e ordenada pela atividade mais recente.
pub fn normalize_ai_sessions(mut sessions: Vec<GadgetsAiSessionItemV1>) -> Vec<GadgetsAiSessionItemV1> {
    sessions.sort_by(|a, b| b.updated_at_epoch.cmp(&a.updated_at_epoch));
    let mut out = Vec::with_capacity(sessions.len().min(MAX_AI_SESSIONS));
    // Evita repetir sessões idênticas mantendo a observação com maior prioridade temporal.
    for mut item in sessions {
        if out.len() >= MAX_AI_SESSIONS {
            break;
        }
        item.project_label = sanitize_plain_text(&item.project_label, 36);
        item.model_label = sanitize_plain_text(&item.model_label, 40);
        if item.project_label.is_empty() {
            item.project_label = item.client_label.clone();
        }
        if !out
            .iter()
            .any(|existing: &GadgetsAiSessionItemV1| existing.id == item.id && !item.id.is_empty())
        {
            out.push(item);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitize_basename_nunca_expoe_caminho_completo() {
        assert_eq!(
            sanitize_folder_basename(r"C:\Users\bryan\Projetos\tokibi-dock-ai"),
            "tokibi-dock-ai"
        );
        assert_eq!(
            sanitize_folder_basename("file:///f%3A/.Projetos/tokibi-dock-ai"),
            "tokibi-dock-ai"
        );
        assert_eq!(sanitize_folder_basename("C:\\"), "workspace");
        assert!(!sanitize_folder_basename(r"C:\Users\bryan\repo").contains("bryan"));
    }

    #[test]
    fn quota_window_e_utc_rfc3339_mantem_limites_seguros() {
        let w = make_quota_window("5h", "5 horas", 112.4, Some(1_795_550_072), 300);
        assert_eq!(w.used_percent, 100);
        assert_eq!(w.remaining_percent, 0);

        let w2 = make_quota_window("weekly", "Semanal", 4.0, Some(1_795_873_986), 10_080);
        assert_eq!(w2.used_percent, 4);
        assert_eq!(w2.remaining_percent, 96);

        let ep = parse_rfc3339_utc_epoch("2026-11-24T17:39:25Z").expect("iso válido");
        assert!(ep > 1_795_000_000);
        assert!(parse_rfc3339_utc_epoch("invalido").is_none());
    }

    #[test]
    fn comando_gerenciado_identifica_apenas_marcadores_tokibi() {
        assert!(is_tokibi_managed_command(r#""C:\Tokibi\tokibi-desktop.exe" --agent-hook codex"#));
        assert!(is_tokibi_managed_command(r#""C:\Tokibi\tokibi-desktop.exe" --agent-statusline antigravity"#));
        assert!(!is_tokibi_managed_command(r"powershell.exe -File koda-hook-relay.ps1"));
    }

    #[test]
    fn order_quotas_prioriza_provedores_ativos_sobre_desconectados() {
        let mk = |prov: &str, status: &str, has_win: bool| GadgetsAiProviderQuotaV1 {
            provider: prov.to_owned(),
            status: status.to_owned(),
            windows: if has_win {
                vec![make_quota_window("5h", "5 horas", 10.0, None, 300)]
            } else {
                Vec::new()
            },
            ..Default::default()
        };
        let ordered = order_provider_quotas(vec![
            mk("claude", "needs_auth", false),
            mk("chatgpt", "ready", true),
            mk("antigravity", "ready", true),
            mk("codex", "ready", true),
        ]);
        let names: Vec<&str> = ordered.iter().map(|q| q.provider.as_str()).collect();
        assert_eq!(names, vec!["codex", "antigravity", "chatgpt", "claude"]);
    }

    #[test]
    fn politica_antigravity_cli_impede_loop_oauth_e_aplica_cooldown_exponencial() {
        let base = 1_795_560_000_i64;
        assert_eq!(compute_antigravity_cooldown_until(base, 0), base);
        assert_eq!(compute_antigravity_cooldown_until(base, 1), base + 1_800);
        assert_eq!(compute_antigravity_cooldown_until(base, 2), base + 3_600);
        assert_eq!(compute_antigravity_cooldown_until(base, 3), base + 7_200);
        assert_eq!(compute_antigravity_cooldown_until(base, 9), base + 7_200);

        let mut input = AntigravityProbePolicyInput {
            antigravity_enabled: true,
            manual_refresh: false,
            now_epoch: base,
            last_probe_epoch: 0,
            cooldown_until_epoch: 0,
            paused_until_manual_or_hook: false,
            last_hook_quota_epoch: None,
            has_cached_windows: false,
            running_ide_or_cli: false,
        };
        assert_eq!(
            decide_antigravity_cli_probe(&input),
            AntigravityProbeDecision::Run
        );

        // Quando desativado ou já alimentado recentemente via statusLine, jamais inicia agy.exe.
        input.antigravity_enabled = false;
        assert_eq!(
            decide_antigravity_cli_probe(&input),
            AntigravityProbeDecision::Skip(AntigravityProbeSkipReason::Disabled)
        );
        input.antigravity_enabled = true;
        input.last_hook_quota_epoch = Some(base - 120);
        assert_eq!(
            decide_antigravity_cli_probe(&input),
            AntigravityProbeDecision::Skip(AntigravityProbeSkipReason::FreshStatusLineHook)
        );

        // Sem statusLine recente, pausa por erro de sessão/vazio impede retentativas automáticas até clique manual.
        input.last_hook_quota_epoch = None;
        input.paused_until_manual_or_hook = true;
        assert_eq!(
            decide_antigravity_cli_probe(&input),
            AntigravityProbeDecision::Skip(AntigravityProbeSkipReason::PausedAuthOrEmpty)
        );
        input.manual_refresh = true;
        assert_eq!(
            decide_antigravity_cli_probe(&input),
            AntigravityProbeDecision::Run
        );

        // Cooldown e janela ociosa sem IDE/CLI aberto impedem sondagem em segundo plano.
        input.manual_refresh = false;
        input.paused_until_manual_or_hook = false;
        input.last_probe_epoch = base - 60;
        input.cooldown_until_epoch = base + 1_740;
        assert_eq!(
            decide_antigravity_cli_probe(&input),
            AntigravityProbeDecision::Skip(AntigravityProbeSkipReason::InCooldown)
        );
        input.cooldown_until_epoch = 0;
        input.has_cached_windows = true;
        input.running_ide_or_cli = false;
        assert_eq!(
            decide_antigravity_cli_probe(&input),
            AntigravityProbeDecision::Skip(AntigravityProbeSkipReason::IdleCached)
        );

        // Com IDE/CLI ativo e cache válido há menos de 300s, respeita TTL de 5 min; após 300s autoriza novo probe.
        input.running_ide_or_cli = true;
        assert_eq!(
            decide_antigravity_cli_probe(&input),
            AntigravityProbeDecision::Skip(AntigravityProbeSkipReason::CacheFresh)
        );
        input.last_probe_epoch = base - ANTIGRAVITY_CLI_PROBE_TTL_SEC;
        assert_eq!(
            decide_antigravity_cli_probe(&input),
            AntigravityProbeDecision::Run
        );

        // Anti-spam de clique manual consecutivo em menos de 10 s.
        input.manual_refresh = true;
        input.last_probe_epoch = base - 5;
        assert_eq!(
            decide_antigravity_cli_probe(&input),
            AntigravityProbeDecision::Skip(AntigravityProbeSkipReason::CacheFresh)
        );
    }
}
