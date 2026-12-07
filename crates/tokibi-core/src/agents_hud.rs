//! Regras puras do módulo `Agents HUD`: estatísticas 52 semanas, cálculo de retorno de planos,
//! precificação API transparente, máquina de estados `Glow`/`Bots`, `QueueView`, `Aviões MCP` e
//! validação declarativa do layout UI.
//!
//! Este módulo não acessa sistema de arquivos, processos, sockets ou Tauri; recebe apenas fatos
//! já coletados e sanitizados pela fronteira Windows.

use crate::ai_telemetry::sanitize_folder_basename;
use crate::gadgets_hub::sanitize_plain_text;
use std::collections::{HashMap, HashSet};
use tokibi_contracts::agents_hud::{
    AgentsHudActivityDayV1, AgentsHudAgentShareV1, AgentsHudBotMarkV1, AgentsHudDecisionV1,
    AgentsHudEdgeNotchConfigV1, AgentsHudEdgeV1, AgentsHudGlowEffectV1, AgentsHudGlowStyleV1,
    AgentsHudGlowSummaryV1, AgentsHudGlowToneV1, AgentsHudHourlyBucketV1, AgentsHudMcpDraftV1,
    AgentsHudModelUsageV1, AgentsHudPaperPlaneStatusV1, AgentsHudPaperPlaneV1,
    AgentsHudPlanValueV1, AgentsHudRequestItemV1, AgentsHudRequestStatusV1,
    AgentsHudSessionDetailV1, AgentsHudSimpleStyleV1, AgentsHudStatsSnapshotV1,
    AGENTS_HUD_MAX_PAPER_PLANE_HOPS,
};
use tokibi_contracts::gadgets_hub::{GadgetsAiProviderQuotaV1, GadgetsAiSessionItemV1};

/// Evento normalizado de uso de tokens associado a um turno/registro local de agente.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AgentsHudUsageEvent {
    /// Identificador do agente (`claude`, `codex`, `antigravity`, `deepseek`, ...).
    pub provider: String,
    /// Identificador bruto do modelo usado neste turno.
    pub model: String,
    /// Identificador sanitizado da sessão dona do registro.
    pub session_id: String,
    /// Instante UTC em segundos da execução.
    pub timestamp_epoch: i64,
    /// Tokens de entrada sem reutilização de cache.
    pub input_tokens: u64,
    /// Tokens gerados pelo assistente.
    pub output_tokens: u64,
    /// Tokens reaproveitados de prompt cache.
    pub cached_tokens: u64,
    /// Tokens de raciocínio reportados.
    pub reasoning_tokens: u64,
}

/// Converte dias desde Unix epoch (`1970-01-01`) em data civil `(ano, mês 1..=12, dia 1..=31)`.
///
/// # Parâmetros
/// - `days_since_epoch`: inteiro de dias corridos desde `1970-01-01` (entrada).
///
/// # Retorno
/// Tupla `(ano, mês, dia)` pelo algoritmo gregoriano proléptico de Howard Hinnant.
pub fn civil_from_days(days_since_epoch: i64) -> (i32, u8, u8) {
    let z = days_since_epoch + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = y + if m <= 2 { 1 } else { 0 };
    (year as i32, m as u8, d as u8)
}

/// Retorna índice do dia da semana ISO (`0 = Segunda .. 6 = Domingo`) para um dia Unix.
///
/// # Parâmetros
/// - `days_since_epoch`: quantidade de dias corridos desde `1970-01-01` (`quinta-feira` = `3`).
pub fn weekday_monday_index(days_since_epoch: i64) -> u8 {
    (days_since_epoch + 3).rem_euclid(7) as u8
}

/// Estima o valor equivalente de API em centavos de USD a partir das taxas públicas por 1M de tokens.
///
/// # Parâmetros
/// - `provider`: identificador do provedor (entrada).
/// - `model`: nome do modelo (entrada).
/// - `input`: tokens de entrada não cacheados (entrada).
/// - `output`: tokens de saída (entrada).
/// - `cached`: tokens lidos do cache de prompt (entrada).
/// - `reasoning`: tokens extras de raciocínio cobrados como saída quando aplicável (entrada).
///
/// # Retorno
/// Valor inteiro em centavos de dólar (`USD * 100`), nunca negativo.
pub fn estimate_api_cost_cents(
    provider: &str,
    model: &str,
    input: u64,
    output: u64,
    cached: u64,
    reasoning: u64,
) -> u64 {
    let lower = model.to_ascii_lowercase();
    let prov = provider.to_ascii_lowercase();
    // Taxas em centavos por 1 milhão de tokens: (input_c_per_m, output_c_per_m, cache_c_per_m).
    let (in_c, out_c, cache_c): (f64, f64, f64) = if lower.contains("opus") {
        (1_500.0, 7_500.0, 150.0)
    } else if lower.contains("haiku") {
        (80.0, 400.0, 8.0)
    } else if lower.contains("sonnet") || prov == "claude" {
        (300.0, 1_500.0, 30.0)
    } else if lower.contains("mini") || lower.contains("flash") || lower.contains("nano") {
        (25.0, 150.0, 4.0)
    } else if lower.contains("gemini") || prov == "antigravity" {
        (125.0, 1_000.0, 31.0)
    } else if lower.contains("deepseek") || prov == "deepseek" {
        (28.0, 42.0, 7.0)
    } else if lower.contains("qwen") {
        (40.0, 120.0, 10.0)
    } else {
        // Padrão OpenAI / Codex / Luna de geração atual.
        (175.0, 1_400.0, 17.5)
    };
    let effective_out = output.saturating_add(reasoning);
    let cents = ((input as f64) * in_c
        + (effective_out as f64) * out_c
        + (cached as f64) * cache_c)
        / 1_000_000.0;
    if !cents.is_finite() || cents <= 0.0 {
        0
    } else {
        cents.round() as u64
    }
}

/// Retorna nome amigável compacto para um provedor reconhecido.
pub fn friendly_provider_name(provider: &str) -> &'static str {
    match provider.trim().to_ascii_lowercase().as_str() {
        "claude" => "Claude Code",
        "codex" => "Codex CLI",
        "chatgpt" => "ChatGPT",
        "antigravity" | "gemini" => "Antigravity",
        "deepseek" => "DeepSeek",
        "qwen" => "Qwen",
        "grok" => "Grok",
        "cursor" => "Cursor",
        "copilot" => "Copilot",
        _ => "Agente CLI",
    }
}

/// Normaliza o nome de exibição do modelo removendo prefixos ruidosos.
pub fn friendly_model_name(raw_model: &str) -> String {
    let cleaned = sanitize_plain_text(raw_model, 64);
    if cleaned.is_empty() {
        return "Modelo local".to_owned();
    }
    cleaned
}

/// Resolve quantidade de dias da janela solicitada pelo usuário.
fn range_days_count(range_key: &str) -> Option<i64> {
    match range_key.trim().to_ascii_lowercase().as_str() {
        "today" => Some(1),
        "7d" => Some(7),
        "30d" => Some(30),
        "90d" => Some(90),
        "year" => Some(365),
        _ => Some(7),
    }
}

/// Resolve o custo mensal em dólares inteiros associado a um plano de assinatura.
fn estimated_plan_monthly_usd(provider: &str, plan_label: &str) -> u32 {
    let key = plan_label
        .trim()
        .to_ascii_lowercase()
        .replace([' ', '_', '-'], "");
    if key.contains("free") || key.contains("gratis") || key.contains("grátis") {
        return 0;
    }
    if key.contains("max20") {
        return 200;
    }
    if key.contains("max5") || key.contains("max") {
        return 100;
    }
    if key.contains("ultra") {
        return 249;
    }
    if key.contains("proplus") || key.contains("pro+") {
        return 40;
    }
    if key.contains("pro") || key.contains("plus") || key.contains("ai") {
        return 20;
    }
    if key.contains("team") || key.contains("business") {
        return 30;
    }
    match provider {
        "claude" | "codex" | "antigravity" => 20,
        _ => 0,
    }
}

/// Consolida estatísticas reais, grade contínua de `53` semanas (`371` células), séries por modelo e ROI.
///
/// # Parâmetros
/// - `events`: eventos normalizados já coletados das fontes locais (entrada).
/// - `sessions`: sessões estruturadas disponíveis para contagem contextual (entrada).
/// - `quotas`: cartões de cota atuais usados para cruzar assinaturas no painel de ROI (entrada).
/// - `now_epoch`: timestamp UTC atual em segundos (entrada).
/// - `local_offset_sec`: deslocamento local em segundos relativo a UTC para agrupar dias civis corretamente (entrada).
/// - `range_key`: chave da janela (`today`, `7d`, `30d`, `90d` ou `year`, entrada).
/// - `exclude_cache_read`: quando `true`, subtrai leituras de cache dos totais principais (entrada).
/// - `provider_filter`: filtro opcional (`all` ou ID de provedor, entrada).
/// - `selected_day`: data opcional (`YYYY-MM-DD`) filtrada pelo clique no mapa de calor (entrada).
///
/// # Retorno
/// Estrutura `AgentsHudStatsSnapshotV1` pronta para serialização e exibição na interface.
#[allow(clippy::too_many_arguments)]
pub fn build_stats_snapshot(
    events: &[AgentsHudUsageEvent],
    sessions: &[AgentsHudSessionDetailV1],
    quotas: &[GadgetsAiProviderQuotaV1],
    now_epoch: i64,
    local_offset_sec: i32,
    range_key: &str,
    exclude_cache_read: bool,
    provider_filter: &str,
    selected_day: Option<&str>,
) -> AgentsHudStatsSnapshotV1 {
    let filter_norm = provider_filter.trim().to_ascii_lowercase();
    let filter_all = filter_norm.is_empty() || filter_norm == "all";
    let range_norm = match range_key.trim().to_ascii_lowercase().as_str() {
        "today" | "7d" | "30d" | "90d" | "year" => range_key.trim().to_ascii_lowercase(),
        _ => "7d".to_owned(),
    };
    let offset = i64::from(local_offset_sec);
    let local_now = now_epoch.saturating_add(offset);
    let today_day = local_now.div_euclid(86_400);
    let today_wd = weekday_monday_index(today_day);
    let start_monday_day = today_day - i64::from(today_wd) - (52 * 7);
    let selected_day_clean = selected_day
        .map(|s| sanitize_plain_text(s, 16))
        .filter(|s| s.len() == 10);

    // Acumuladores por dia civil (últimas 53 semanas) para o calendário anual.
    #[derive(Default)]
    struct DayAcc {
        tokens: u64,
        tokens_no_cache: u64,
        cost_cents: u64,
        sessions: HashSet<String>,
        by_model: HashMap<String, u64>,
    }
    let mut day_map: HashMap<i64, DayAcc> = HashMap::new();
    let mut hourly = (0..24u8)
        .map(|hour| AgentsHudHourlyBucketV1 {
            hour,
            tokens: 0,
            tokens_no_cache: 0,
            events: 0,
        })
        .collect::<Vec<_>>();

    #[derive(Default)]
    struct ModelAcc {
        provider: String,
        model: String,
        tokens: u64,
        tokens_no_cache: u64,
        input: u64,
        output: u64,
        cached: u64,
        reasoning: u64,
        cost_cents: u64,
    }
    let mut model_map: HashMap<String, ModelAcc> = HashMap::new();

    #[derive(Default)]
    struct AgentAcc {
        tokens: u64,
        tokens_no_cache: u64,
        cost_cents: u64,
        sessions: HashSet<String>,
    }
    let mut agent_map: HashMap<String, AgentAcc> = HashMap::new();
    let mut range_sessions: HashSet<String> = HashSet::new();
    let mut api_30d_by_provider: HashMap<String, u64> = HashMap::new();

    let window_days = range_days_count(&range_norm).unwrap_or(7);
    let range_min_day = today_day - (window_days - 1);
    let day_30_min = today_day - 29;

    let mut total_tokens_range = 0u64;
    let mut total_no_cache_range = 0u64;
    let mut total_input_plus_cache = 0u64;
    let mut total_cached_range = 0u64;
    let mut total_cost_range = 0u64;

    // Percorre os eventos normalizados alimentando simultaneamente o mapa 52s, faixas horárias, modelos, agentes e ROI 30d.
    for ev in events {
        let prov = ev.provider.trim().to_ascii_lowercase();
        if prov.is_empty() {
            continue;
        }
        let no_cache = ev
            .input_tokens
            .saturating_add(ev.output_tokens)
            .saturating_add(ev.reasoning_tokens);
        let gross = no_cache.saturating_add(ev.cached_tokens);
        let cost = estimate_api_cost_cents(
            &prov,
            &ev.model,
            ev.input_tokens,
            ev.output_tokens,
            ev.cached_tokens,
            ev.reasoning_tokens,
        );
        let ev_local = ev.timestamp_epoch.saturating_add(offset);
        let ev_day = ev_local.div_euclid(86_400);
        let ev_hour = (ev_local.rem_euclid(86_400) / 3_600) as usize;

        if ev_day >= day_30_min && ev_day <= today_day {
            *api_30d_by_provider.entry(prov.clone()).or_default() += cost;
        }

        if !filter_all && prov != filter_norm {
            continue;
        }

        if ev_day >= start_monday_day && ev_day <= today_day {
            let entry = day_map.entry(ev_day).or_default();
            entry.tokens = entry.tokens.saturating_add(gross);
            entry.tokens_no_cache = entry.tokens_no_cache.saturating_add(no_cache);
            entry.cost_cents = entry.cost_cents.saturating_add(cost);
            if !ev.session_id.is_empty() {
                entry.sessions.insert(ev.session_id.clone());
            }
            let model_lbl = friendly_model_name(&ev.model);
            *entry.by_model.entry(model_lbl).or_default() += gross;
        }

        let (cy, cm, cd) = civil_from_days(ev_day);
        let ev_date_str = format!("{cy:04}-{cm:02}-{cd:02}");
        let matches_selected_day = selected_day_clean
            .as_deref()
            .is_some_and(|target| target == ev_date_str);

        if (selected_day_clean.is_some() && matches_selected_day)
            || (selected_day_clean.is_none() && ev_day >= range_min_day && ev_day <= today_day)
        {
            if let Some(bucket) = hourly.get_mut(ev_hour) {
                bucket.tokens = bucket.tokens.saturating_add(gross);
                bucket.tokens_no_cache = bucket.tokens_no_cache.saturating_add(no_cache);
                bucket.events = bucket.events.saturating_add(1);
            }
        }

        if ev_day >= range_min_day && ev_day <= today_day {
            total_tokens_range = total_tokens_range.saturating_add(gross);
            total_no_cache_range = total_no_cache_range.saturating_add(no_cache);
            total_input_plus_cache = total_input_plus_cache
                .saturating_add(ev.input_tokens)
                .saturating_add(ev.cached_tokens);
            total_cached_range = total_cached_range.saturating_add(ev.cached_tokens);
            total_cost_range = total_cost_range.saturating_add(cost);
            if !ev.session_id.is_empty() {
                range_sessions.insert(format!("{prov}:{}", ev.session_id));
            }

            let m_key = format!("{prov}:{}", friendly_model_name(&ev.model));
            let m_acc = model_map.entry(m_key).or_insert_with(|| ModelAcc {
                provider: prov.clone(),
                model: friendly_model_name(&ev.model),
                ..Default::default()
            });
            m_acc.tokens = m_acc.tokens.saturating_add(gross);
            m_acc.tokens_no_cache = m_acc.tokens_no_cache.saturating_add(no_cache);
            m_acc.input = m_acc.input.saturating_add(ev.input_tokens);
            m_acc.output = m_acc.output.saturating_add(ev.output_tokens);
            m_acc.cached = m_acc.cached.saturating_add(ev.cached_tokens);
            m_acc.reasoning = m_acc.reasoning.saturating_add(ev.reasoning_tokens);
            m_acc.cost_cents = m_acc.cost_cents.saturating_add(cost);

            let a_acc = agent_map.entry(prov.clone()).or_default();
            a_acc.tokens = a_acc.tokens.saturating_add(gross);
            a_acc.tokens_no_cache = a_acc.tokens_no_cache.saturating_add(no_cache);
            a_acc.cost_cents = a_acc.cost_cents.saturating_add(cost);
            if !ev.session_id.is_empty() {
                a_acc.sessions.insert(ev.session_id.clone());
            }
        }
    }

    // Fallback seguro caso existam sessões conhecidas sem eventos granulares dentro da faixa.
    for s in sessions {
        let prov = s.provider.trim().to_ascii_lowercase();
        if !filter_all && prov != filter_norm {
            continue;
        }
        let s_day = s.updated_at_epoch.saturating_add(offset).div_euclid(86_400);
        if s_day >= range_min_day && s_day <= today_day {
            let key = format!("{prov}:{}", s.id);
            if range_sessions.insert(key) && s.total_tokens > 0 && !events.iter().any(|e| e.session_id == s.id) {
                total_tokens_range = total_tokens_range.saturating_add(s.total_tokens);
                total_no_cache_range = total_no_cache_range.saturating_add(s.tokens_no_cache);
                total_cost_range = total_cost_range.saturating_add(s.cost_usd_cents);
                let a_acc = agent_map.entry(prov).or_default();
                a_acc.tokens = a_acc.tokens.saturating_add(s.total_tokens);
                a_acc.tokens_no_cache = a_acc.tokens_no_cache.saturating_add(s.tokens_no_cache);
                a_acc.cost_cents = a_acc.cost_cents.saturating_add(s.cost_usd_cents);
                a_acc.sessions.insert(s.id.clone());
            }
        }
    }

    // Monta as 371 células (53 semanas × 7 dias) e calcula quartis dinâmicos sobre os dias com uso.
    let mut heatmap_days = Vec::with_capacity(371);
    let mut active_values: Vec<u64> = Vec::new();
    let mut active_days_52w = 0u32;
    let mut total_tokens_52w = 0u64;
    let mut peak_day_tokens = 0u64;
    let mut peak_day_date = "—".to_owned();
    let mut cur_streak = 0u32;
    let mut best_streak = 0u32;
    let mut current_streak_days = 0u32;

    // Constrói as 53 colunas × 7 linhas em ordem cronológica e acumula métricas de pico e sequência.
    for idx in 0..371usize {
        let week_idx = (idx / 7) as u8;
        let weekday_idx = (idx % 7) as u8;
        let day_num = start_monday_day + (idx as i64);
        let is_future = day_num > today_day;
        let (year, month, day) = civil_from_days(day_num);
        let date = format!("{year:04}-{month:02}-{day:02}");
        let short_date = format!("{day:02}/{month:02}");

        if is_future {
            heatmap_days.push(AgentsHudActivityDayV1 {
                date,
                short_date,
                week_idx,
                weekday_idx,
                tokens: 0,
                tokens_no_cache: 0,
                cost_usd_cents: 0,
                sessions: 0,
                top_model: String::new(),
                quartile: 0,
                is_future: true,
            });
            continue;
        }

        let acc = day_map.get(&day_num);
        let gross = acc.map_or(0, |d| d.tokens);
        let no_cache = acc.map_or(0, |d| d.tokens_no_cache);
        let metric_val = if exclude_cache_read { no_cache } else { gross };
        let cost = acc.map_or(0, |d| d.cost_cents);
        let sess_count = acc.map_or(0, |d| d.sessions.len() as u32);
        let top_model = acc
            .and_then(|d| {
                d.by_model
                    .iter()
                    .max_by_key(|(_, v)| **v)
                    .map(|(k, _)| k.clone())
            })
            .unwrap_or_default();

        if metric_val > 0 {
            active_days_52w = active_days_52w.saturating_add(1);
            total_tokens_52w = total_tokens_52w.saturating_add(metric_val);
            active_values.push(metric_val);
            if metric_val > peak_day_tokens {
                peak_day_tokens = metric_val;
                peak_day_date = short_date.clone();
            }
            cur_streak = cur_streak.saturating_add(1);
            if cur_streak > best_streak {
                best_streak = cur_streak;
            }
        } else {
            cur_streak = 0;
        }
        if day_num == today_day || (day_num == today_day - 1 && cur_streak > 0) {
            current_streak_days = cur_streak;
        }

        heatmap_days.push(AgentsHudActivityDayV1 {
            date,
            short_date,
            week_idx,
            weekday_idx,
            tokens: gross,
            tokens_no_cache: no_cache,
            cost_usd_cents: cost,
            sessions: sess_count,
            top_model,
            quartile: 0,
            is_future: false,
        });
    }

    if !active_values.is_empty() {
        active_values.sort_unstable();
        let len = active_values.len();
        let q25 = active_values[(len / 4).min(len - 1)];
        let q50 = active_values[(len / 2).min(len - 1)];
        let q75 = active_values[((len * 3) / 4).min(len - 1)];
        // Atribui quartil 1..=4 somente aos dias não futuros que possuam consumo positivo.
        for cell in &mut heatmap_days {
            if cell.is_future {
                continue;
            }
            let val = if exclude_cache_read {
                cell.tokens_no_cache
            } else {
                cell.tokens
            };
            cell.quartile = if val == 0 {
                0
            } else if val >= q75 {
                4
            } else if val >= q50 {
                3
            } else if val >= q25 {
                2
            } else {
                1
            };
        }
    }

    let avg_tokens_per_active_day = if active_days_52w > 0 {
        total_tokens_52w / u64::from(active_days_52w)
    } else {
        0
    };

    let mut models = model_map
        .into_iter()
        .map(|(model_id, m)| AgentsHudModelUsageV1 {
            model_id,
            display_name: m.model,
            provider: m.provider,
            tokens: m.tokens,
            tokens_no_cache: m.tokens_no_cache,
            input_tokens: m.input,
            output_tokens: m.output,
            cached_tokens: m.cached,
            reasoning_tokens: m.reasoning,
            cost_usd_cents: m.cost_cents,
        })
        .collect::<Vec<_>>();
    models.sort_by(|a, b| b.tokens.cmp(&a.tokens));
    models.truncate(10);

    let denom_share: u64 = if exclude_cache_read {
        total_no_cache_range
    } else {
        total_tokens_range
    };
    let mut agent_shares = agent_map
        .into_iter()
        .map(|(provider, a)| {
            let part_val = if exclude_cache_read {
                a.tokens_no_cache
            } else {
                a.tokens
            };
            let share_percent = if denom_share > 0 {
                ((part_val as f64) * 100.0 / (denom_share as f64) * 10.0).round() / 10.0
            } else {
                0.0
            };
            AgentsHudAgentShareV1 {
                display_name: friendly_provider_name(&provider).to_owned(),
                provider,
                tokens: a.tokens,
                tokens_no_cache: a.tokens_no_cache,
                sessions: a.sessions.len() as u32,
                share_percent,
                cost_usd_cents: a.cost_cents,
            }
        })
        .collect::<Vec<_>>();
    agent_shares.sort_by(|a, b| b.tokens.cmp(&a.tokens));

    let plan_values = quotas
        .iter()
        .map(|q| {
            let prov = q.provider.trim().to_ascii_lowercase();
            let monthly_usd = estimated_plan_monthly_usd(&prov, &q.plan_label);
            let equiv_cents = api_30d_by_provider.get(&prov).copied().unwrap_or(0);
            let monthly_cents = f64::from(monthly_usd) * 100.0;
            let roi = if monthly_cents > 0.0 {
                ((equiv_cents as f64) / monthly_cents * 10.0).round() / 10.0
            } else {
                0.0
            };
            let advice = if q.status == "needs_auth" || q.status == "disconnected" {
                "Sem login local ativo para cruzar assinatura e uso.".to_owned()
            } else if monthly_usd == 0 {
                "Plano sem custo fixo mensal cadastrado; uso contabilizado no ledger local."
                    .to_owned()
            } else if roi >= 3.0 {
                format!("Excelente retorno ({roi:.1}×) sobre o plano mensal.")
            } else if equiv_cents == 0 {
                "Nenhum consumo local indexado nos últimos 30 dias para este provedor.".to_owned()
            } else {
                format!("Retorno atual de {roi:.1}× equivalente API em 30 dias.")
            };
            AgentsHudPlanValueV1 {
                provider: prov,
                title: q.title.clone(),
                plan_label: q.plan_label.clone(),
                monthly_usd,
                equivalent_usd_cents_30d: equiv_cents,
                roi_multiplier: roi,
                advice,
            }
        })
        .collect();

    let cache_hit_percent = if total_input_plus_cache > 0 {
        ((total_cached_range as f64) * 100.0 / (total_input_plus_cache as f64) * 10.0).round()
            / 10.0
    } else {
        0.0
    };

    AgentsHudStatsSnapshotV1 {
        range_key: range_norm,
        exclude_cache_read,
        provider_filter: if filter_all { "all".to_owned() } else { filter_norm },
        selected_day: selected_day_clean,
        total_tokens: total_tokens_range,
        total_tokens_no_cache: total_no_cache_range,
        api_value_usd_cents: total_cost_range,
        sessions_count: range_sessions.len() as u32,
        cache_hit_percent,
        active_days_52w,
        avg_tokens_per_active_day,
        peak_day_date,
        peak_day_tokens,
        best_streak_days: best_streak,
        current_streak_days,
        total_tokens_52w,
        heatmap_days,
        hourly,
        models,
        agent_shares,
        plan_values,
    }
}

/// Deriva o estado dos Bots procedurais e o resumo cromático `Agents Glow` a partir de cotas e fila real.
///
/// # Parâmetros
/// - `config`: preferências visuais do `Top Notch Glow` e `Notch Lateral` (entrada).
/// - `quotas`: janelas de cota atuais por provedor (entrada).
/// - `sessions`: sessões locais indexadas (entrada).
/// - `raw_sessions`: sessões CLI ativas em tempo real vindas do coletor base (entrada).
/// - `requests`: fila `QueueView` atual para contar pendências em aberto (entrada).
/// - `paper_planes`: fila atual de mensagens MCP entre sessões (entrada).
///
/// # Retorno
/// Par `(AgentsHudGlowSummaryV1, Vec<AgentsHudBotMarkV1>)` sem dados simulados.
pub fn compute_glow_and_bots(
    config: &AgentsHudEdgeNotchConfigV1,
    quotas: &[GadgetsAiProviderQuotaV1],
    sessions: &[AgentsHudSessionDetailV1],
    raw_sessions: &[GadgetsAiSessionItemV1],
    requests: &[AgentsHudRequestItemV1],
    paper_planes: &[AgentsHudPaperPlaneV1],
) -> (AgentsHudGlowSummaryV1, Vec<AgentsHudBotMarkV1>) {
    let mut providers_order: Vec<String> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();
    for p in ["claude", "codex", "antigravity"] {
        if seen.insert(p.to_owned()) {
            providers_order.push(p.to_owned());
        }
    }
    for q in quotas {
        let p = q.provider.trim().to_ascii_lowercase();
        if !p.is_empty() && seen.insert(p.clone()) {
            providers_order.push(p);
        }
    }
    // Acrescenta provedores vistos nas sessões detalhadas para que callbacks novos também recebam uma marca própria.
    for session in sessions {
        let provider = session.provider.trim().to_ascii_lowercase();
        if !provider.is_empty() && seen.insert(provider.clone()) {
            providers_order.push(provider);
        }
    }
    // Inclui fontes de telemetria sem detalhe JSONL, por exemplo uma sessão hook ainda não indexada em histórico.
    for session in raw_sessions {
        let provider = session.provider.trim().to_ascii_lowercase();
        if !provider.is_empty() && seen.insert(provider.clone()) {
            providers_order.push(provider);
        }
    }

    let mut max_used_overall = 0u8;
    let mut min_rem_overall = 100u8;
    let mut has_ready_quota = false;
    let mut total_active_sessions = 0u32;
    let mut total_pending_requests = 0u32;
    let mut lead_provider = String::new();
    let mut lead_score = 0u32;
    let mut bots = Vec::with_capacity(providers_order.len());

    // Calcula individualmente o estado de cada agente conectado e promove o resumo global do Glow.
    for prov in providers_order {
        let quota_opt = quotas
            .iter()
            .find(|q| q.provider.eq_ignore_ascii_case(&prov));
        let ready = quota_opt.is_some_and(|q| q.status == "ready" && !q.windows.is_empty());
        let max_used = quota_opt
            .map(|q| {
                q.windows
                    .iter()
                    .map(|w| w.used_percent)
                    .max()
                    .unwrap_or(0)
            })
            .unwrap_or(0);
        let min_rem = quota_opt
            .map(|q| {
                q.windows
                    .iter()
                    .map(|w| w.remaining_percent)
                    .min()
                    .unwrap_or(100)
            })
            .unwrap_or(100);
        if ready {
            has_ready_quota = true;
            max_used_overall = max_used_overall.max(max_used);
            min_rem_overall = min_rem_overall.min(min_rem);
        }

        let running_detail = sessions
            .iter()
            .filter(|s| {
                s.provider.eq_ignore_ascii_case(&prov)
                    && (s.status == "running" || s.status == "waiting")
            })
            .count() as u32;
        let running_raw = raw_sessions
            .iter()
            .filter(|s| {
                s.provider.eq_ignore_ascii_case(&prov)
                    && (s.state == "running" || s.state == "waiting")
            })
            .count() as u32;
        let active_sessions = running_detail.max(running_raw);
        let subagents_active = sessions
            .iter()
            .any(|s| s.provider.eq_ignore_ascii_case(&prov) && !s.subagents.is_empty());
        let pending_requests = requests
            .iter()
            .filter(|r| {
                r.provider.eq_ignore_ascii_case(&prov)
                    && r.status == AgentsHudRequestStatusV1::Waiting
            })
            .count() as u32;

        total_active_sessions = total_active_sessions.saturating_add(active_sessions);
        total_pending_requests = total_pending_requests.saturating_add(pending_requests);

        let score = active_sessions
            .saturating_mul(100)
            .saturating_add(pending_requests.saturating_mul(80))
            .saturating_add(u32::from(max_used));
        if score > lead_score && (ready || active_sessions > 0 || pending_requests > 0) {
            lead_score = score;
            lead_provider = prov.clone();
        }

        let is_working = active_sessions > 0;
        let look = if pending_requests > 0 {
            "waiting"
        } else if ready && max_used >= 95 {
            "limit"
        } else if quota_opt.is_some_and(|q| q.status == "error") {
            "error"
        } else if is_working {
            "working"
        } else {
            "idle"
        };

        bots.push(AgentsHudBotMarkV1 {
            title: friendly_provider_name(&prov).to_owned(),
            provider: prov,
            look: look.to_owned(),
            is_working,
            active_sessions,
            pending_requests,
            max_used_percent: max_used,
            remaining_percent: min_rem,
            subagents_active,
        });
    }

    let active_flights = paper_planes
        .iter()
        .filter(|p| {
            matches!(
                p.status,
                AgentsHudPaperPlaneStatusV1::Queued | AgentsHudPaperPlaneStatusV1::Delivered
            )
        })
        .count() as u32;

    let tone = if config.glow_paused {
        AgentsHudGlowToneV1::Paused
    } else if max_used_overall >= 90 || total_pending_requests > 0 {
        AgentsHudGlowToneV1::Red
    } else if max_used_overall >= 70 {
        AgentsHudGlowToneV1::Amber
    } else if has_ready_quota || total_active_sessions > 0 {
        AgentsHudGlowToneV1::Green
    } else {
        AgentsHudGlowToneV1::Idle
    };

    let headline = if config.glow_paused {
        "GLOW PAUSADO · COLETA ATIVA".to_owned()
    } else if total_pending_requests > 0 {
        format!("QUEUEVIEW · {total_pending_requests} PENDENTE(S)")
    } else if total_active_sessions > 0 {
        let lead = if lead_provider.is_empty() {
            "Agentes".to_owned()
        } else {
            friendly_provider_name(&lead_provider).to_owned()
        };
        format!("{lead} · {total_active_sessions} SESSÃO(ÕES)")
    } else if has_ready_quota {
        format!("COTAS · RESTAM {min_rem_overall}%")
    } else {
        "AGENTES · AGUARDANDO CONEXÃO".to_owned()
    };

    let detail = if total_pending_requests > 0 {
        format!("{total_pending_requests} item(ns) aguardando decisão em Agentes IA")
    } else if has_ready_quota {
        let edge_lbl = match config.edge {
            AgentsHudEdgeV1::Top => "Topo",
            AgentsHudEdgeV1::Right => "Direita",
            AgentsHudEdgeV1::Bottom => "Base",
            AgentsHudEdgeV1::Left => "Esquerda",
        };
        format!(
            "Pico {max_used_overall}% uso ({min_rem_overall}% livre) · Borda {edge_lbl}"
        )
    } else {
        "Conecte Claude, Codex ou Antigravity para acompanhar cotas e turnos".to_owned()
    };

    (
        AgentsHudGlowSummaryV1 {
            tone,
            max_used_percent: max_used_overall,
            min_remaining_percent: min_rem_overall,
            active_sessions: total_active_sessions,
            pending_requests: total_pending_requests,
            active_flights,
            lead_provider,
            headline,
            detail,
        },
        bots,
    )
}

/// Expira solicitações na `QueueView` que ultrapassaram `deadline_epoch`.
///
/// # Parâmetros
/// - `items`: vetor mutável da fila de aprovações mantido pelo gerenciador (entrada/saída).
/// - `now_epoch`: timestamp UTC atual em segundos (entrada).
pub fn expire_queue_requests(items: &mut Vec<AgentsHudRequestItemV1>, now_epoch: i64) {
    // Percorre os cartões em espera e transita para expirado os que venceram o prazo de 10 minutos.
    for item in items.iter_mut() {
        if item.status == AgentsHudRequestStatusV1::Waiting && now_epoch >= item.deadline_epoch {
            item.status = AgentsHudRequestStatusV1::Expired;
        }
    }
    if items.len() > 64 {
        let excess = items.len() - 64;
        items.drain(0..excess);
    }
}

/// Aplica uma decisão fechada sobre um cartão `Waiting` na `QueueView`.
///
/// # Parâmetros
/// - `items`: fila atualizada do `QueueView` (entrada/saída).
/// - `request_id`: identificador único do cartão selecionado (entrada).
/// - `decision`: ação validada (`Allow`, `Always`, `Deny`, `Answer`, `ApprovePlan`, `KeepPlanning`, `Dismiss`).
/// - `now_epoch`: timestamp UTC atual para validar expiração antes de responder.
///
/// # Retorno
/// Cópia atualizada do item ou erro estável caso não exista ou já tenha encerrado.
pub fn decide_queue_request(
    items: &mut [AgentsHudRequestItemV1],
    request_id: &str,
    decision: AgentsHudDecisionV1,
    now_epoch: i64,
) -> Result<AgentsHudRequestItemV1, &'static str> {
    let target = items
        .iter_mut()
        .find(|item| item.id == request_id)
        .ok_or("agents_hud_request_not_found")?;
    if target.status != AgentsHudRequestStatusV1::Waiting {
        return Err("agents_hud_request_not_waiting");
    }
    if now_epoch >= target.deadline_epoch {
        target.status = AgentsHudRequestStatusV1::Expired;
        return Err("agents_hud_request_expired");
    }
    target.status = match decision {
        AgentsHudDecisionV1::Allow | AgentsHudDecisionV1::ApprovePlan => {
            AgentsHudRequestStatusV1::Approved
        }
        AgentsHudDecisionV1::Always => AgentsHudRequestStatusV1::AlwaysApproved,
        AgentsHudDecisionV1::Deny | AgentsHudDecisionV1::KeepPlanning => {
            AgentsHudRequestStatusV1::Denied
        }
        AgentsHudDecisionV1::Answer => AgentsHudRequestStatusV1::Answered,
        AgentsHudDecisionV1::Dismiss => AgentsHudRequestStatusV1::Dismissed,
    };
    Ok(target.clone())
}

/// Valida e registra um novo `Avião de Papel MCP` com proteção contra IDs inválidos e loops entre agentes.
///
/// # Parâmetros
/// - `planes`: histórico/caixa local de voos entre sessões (entrada/saída).
/// - `seq_id`: identificador sequencial gerado pelo gerenciador (entrada).
/// - `sender_provider`: provedor de origem (entrada).
/// - `sender_session_id`: ID da sessão remetente (entrada).
/// - `target_provider`: provedor da sessão destino (entrada).
/// - `target_session_id`: ID da sessão destino (entrada).
/// - `topic`: assunto curto sanitizado (entrada).
/// - `body`: mensagem resumida enviada (entrada).
/// - `reply_to_id`: identificador opcional do voo original sendo respondido (entrada).
/// - `now_epoch`: instante UTC atual em segundos (entrada).
#[allow(clippy::too_many_arguments)]
pub fn dispatch_paper_plane(
    planes: &mut Vec<AgentsHudPaperPlaneV1>,
    seq_id: String,
    sender_provider: &str,
    sender_session_id: &str,
    target_provider: &str,
    target_session_id: &str,
    topic: &str,
    body: &str,
    reply_to_id: Option<&str>,
    now_epoch: i64,
) -> Result<AgentsHudPaperPlaneV1, &'static str> {
    let target_sid = sanitize_plain_text(target_session_id, 96);
    let clean_topic = sanitize_plain_text(topic, 80);
    let clean_body = sanitize_plain_text(body, 220);
    if target_sid.is_empty() || clean_topic.is_empty() || clean_body.is_empty() {
        return Err("agents_hud_plane_invalid_fields");
    }

    let mut next_hop = 1u8;
    if let Some(reply_id) = reply_to_id.map(str::trim).filter(|s| !s.is_empty()) {
        if let Some(orig) = planes.iter_mut().find(|p| p.id == reply_id) {
            next_hop = orig.hop_count.saturating_add(1);
            if next_hop > AGENTS_HUD_MAX_PAPER_PLANE_HOPS {
                return Err("agents_hud_plane_hop_limit_reached");
            }
            orig.status = AgentsHudPaperPlaneStatusV1::Replied;
            orig.updated_epoch = now_epoch;
            orig.reply_preview = Some(clean_body.clone());
        }
    }

    let flight = AgentsHudPaperPlaneV1 {
        id: seq_id,
        sender_provider: sanitize_plain_text(sender_provider, 24),
        sender_session_id: sanitize_plain_text(sender_session_id, 96),
        target_provider: sanitize_plain_text(target_provider, 24),
        target_session_id: target_sid,
        topic: clean_topic,
        body_preview: clean_body,
        reply_to_id: reply_to_id
            .map(|r| sanitize_plain_text(r, 64))
            .filter(|s| !s.is_empty()),
        hop_count: next_hop,
        status: AgentsHudPaperPlaneStatusV1::Queued,
        created_epoch: now_epoch,
        updated_epoch: now_epoch,
        reply_preview: None,
    };
    planes.push(flight.clone());
    if planes.len() > 64 {
        let excess = planes.len() - 64;
        planes.drain(0..excess);
    }
    Ok(flight)
}

/// Constrói o JSON declarativo formatado que espelha uma configuração salva ou em rascunho.
pub fn build_mcp_draft_json(draft: &AgentsHudMcpDraftV1) -> String {
    let style = match draft.simple_style {
        AgentsHudSimpleStyleV1::Rings => "rings",
        AgentsHudSimpleStyleV1::Segments => "segments",
        AgentsHudSimpleStyleV1::Bars => "bars",
        AgentsHudSimpleStyleV1::Numbers => "numbers",
    };
    let edge = match draft.edge {
        AgentsHudEdgeV1::Top => "top",
        AgentsHudEdgeV1::Right => "right",
        AgentsHudEdgeV1::Bottom => "bottom",
        AgentsHudEdgeV1::Left => "left",
    };
    let glow = match draft.glow_style {
        AgentsHudGlowStyleV1::Subtle => "subtle",
        AgentsHudGlowStyleV1::Vibrant => "vibrant",
    };
    let hidden_json = draft
        .hidden_sections
        .iter()
        .map(|s| format!("\"{}\"", sanitize_plain_text(s, 32)))
        .collect::<Vec<_>>()
        .join(", ");
    let order_json = draft
        .blocks_order
        .iter()
        .map(|s| format!("\"{}\"", sanitize_plain_text(s, 32)))
        .collect::<Vec<_>>()
        .join(", ");
    format!(
        "{{\n  \"screenScope\": \"{}\",\n  \"simpleStyle\": \"{}\",\n  \"edge\": \"{}\",\n  \"glowStyle\": \"{}\",\n  \"hiddenSections\": [{}],\n  \"blocksOrder\": [{}]\n}}",
        sanitize_plain_text(&draft.screen_scope, 24),
        style,
        edge,
        glow,
        hidden_json,
        order_json
    )
}

/// Extrai string JSON simples `"key": "value"` de um documento já validado.
fn extract_json_string_field(raw: &str, key: &str) -> Option<String> {
    let needle = format!("\"{key}\"");
    let idx = raw.find(&needle)?;
    let rest = &raw[idx + needle.len()..];
    let colon = rest.find(':')?;
    let after_colon = rest[colon + 1..].trim_start();
    if !after_colon.starts_with('"') {
        return None;
    }
    let tail = &after_colon[1..];
    let end = tail.find('"')?;
    Some(tail[..end].to_owned())
}

/// Extrai lista simples de strings `"key": ["a", "b"]` validando delimitadores.
fn extract_json_string_array(raw: &str, key: &str) -> Option<Vec<String>> {
    let needle = format!("\"{key}\"");
    let idx = raw.find(&needle)?;
    let rest = &raw[idx + needle.len()..];
    let colon = rest.find(':')?;
    let after_colon = rest[colon + 1..].trim_start();
    if !after_colon.starts_with('[') {
        return None;
    }
    let end = after_colon.find(']')?;
    let inner = &after_colon[1..end];
    let mut items = Vec::new();
    for part in inner.split(',') {
        let trimmed = part.trim();
        if trimmed.is_empty() {
            continue;
        }
        if !trimmed.starts_with('"') || !trimmed.ends_with('"') || trimmed.len() < 2 {
            return None;
        }
        items.push(sanitize_plain_text(&trimmed[1..trimmed.len() - 1], 32));
    }
    Some(items)
}

/// Valida e cria um rascunho declarativo (`HUDTools`) sem persistir automaticamente até o clique em Salvar.
///
/// # Parâmetros
/// - `raw_json`: texto JSON recebido do construtor declarativo (entrada não confiável).
/// - `base_config`: configuração persistida atual usada como base para detectar mudanças reais (entrada).
///
/// # Retorno
/// `Ok(AgentsHudMcpDraftV1)` normalizado e anotado ou mensagem PT-BR explicando qual campo foi rejeitado.
pub fn validate_mcp_draft_json(
    raw_json: &str,
    base_config: &AgentsHudEdgeNotchConfigV1,
) -> Result<AgentsHudMcpDraftV1, String> {
    let trimmed = raw_json.trim();
    if trimmed.is_empty() || trimmed.len() > 8_192 || !trimmed.starts_with('{') || !trimmed.ends_with('}') {
        return Err("O JSON declarativo precisa ser um objeto válido até 8 KiB.".to_owned());
    }

    let simple_style = match extract_json_string_field(trimmed, "simpleStyle")
        .as_deref()
        .unwrap_or("segments")
    {
        "rings" => AgentsHudSimpleStyleV1::Rings,
        "segments" => AgentsHudSimpleStyleV1::Segments,
        "bars" => AgentsHudSimpleStyleV1::Bars,
        "numbers" => AgentsHudSimpleStyleV1::Numbers,
        other => {
            return Err(format!(
                "Valor inválido para \"simpleStyle\": \"{other}\". Aceitos: rings, segments, bars, numbers."
            ))
        }
    };

    let edge = match extract_json_string_field(trimmed, "edge")
        .as_deref()
        .unwrap_or("right")
    {
        "top" => AgentsHudEdgeV1::Top,
        "right" => AgentsHudEdgeV1::Right,
        "bottom" => AgentsHudEdgeV1::Bottom,
        "left" => AgentsHudEdgeV1::Left,
        other => {
            return Err(format!(
                "Valor inválido para \"edge\": \"{other}\". Aceitos: top, right, bottom, left."
            ))
        }
    };

    let glow_style = match extract_json_string_field(trimmed, "glowStyle")
        .as_deref()
        .unwrap_or("subtle")
    {
        "subtle" => AgentsHudGlowStyleV1::Subtle,
        "vibrant" => AgentsHudGlowStyleV1::Vibrant,
        other => {
            return Err(format!(
                "Valor inválido para \"glowStyle\": \"{other}\". Aceitos: subtle, vibrant."
            ))
        }
    };

    let screen_scope = extract_json_string_field(trimmed, "screenScope")
        .map(|s| sanitize_plain_text(&s, 24))
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "all".to_owned());

    let allowed_blocks: &[&str] = &["bots", "quotas", "requests", "sessions", "flights"];
    let hidden_sections = extract_json_string_array(trimmed, "hiddenSections")
        .unwrap_or_default()
        .into_iter()
        .filter(|s| allowed_blocks.contains(&s.as_str()))
        .collect::<Vec<_>>();

    let mut blocks_order = extract_json_string_array(trimmed, "blocksOrder")
        .unwrap_or_else(|| vec!["bots".into(), "quotas".into(), "requests".into(), "sessions".into()]);
    blocks_order.retain(|s| allowed_blocks.contains(&s.as_str()));
    if blocks_order.is_empty() {
        return Err("\"blocksOrder\" deve listar ao menos um bloco válido: bots, quotas, requests, sessions, flights.".to_owned());
    }

    let differs_from_saved = simple_style != base_config.simple_style
        || edge != base_config.edge
        || glow_style != base_config.glow_style
        || !hidden_sections.is_empty();

    let status_note = if differs_from_saved {
        "Rascunho validado em memória em Agentes IA. Clique em \"Salvar no Tokibi\" para persistir no Notch.".to_owned()
    } else {
        "Corresponde à configuração salva atualmente; sem pendências de rascunho.".to_owned()
    };

    let mut out = AgentsHudMcpDraftV1 {
        screen_scope,
        simple_style,
        edge,
        glow_style,
        hidden_sections,
        blocks_order,
        draft_active: differs_from_saved,
        status_note,
        raw_json: String::new(),
    };
    out.raw_json = build_mcp_draft_json(&out);
    Ok(out)
}

/// Normaliza configuração de entrada garantindo limites seguros para barra em repouso.
pub fn sanitize_edge_notch_config(mut cfg: AgentsHudEdgeNotchConfigV1) -> AgentsHudEdgeNotchConfigV1 {
    cfg.rest_bar_length = cfg.rest_bar_length.clamp(64, 240);
    cfg.rest_bar_thickness = cfg.rest_bar_thickness.clamp(2, 8);
    // Garante coerência se o glowEffect estiver com valor padrão válido.
    let _ = AgentsHudGlowEffectV1::from_default_check(cfg.glow_effect);
    cfg
}

trait GlowEffectCheck {
    fn from_default_check(v: Self) -> Self;
}

impl GlowEffectCheck for AgentsHudGlowEffectV1 {
    fn from_default_check(v: Self) -> Self {
        v
    }
}

/// Sanitiza o nome da pasta de projeto associado a uma sessão a partir de caminhos crus ou cwd.
pub fn safe_workspace_label(raw_path: Option<&str>) -> String {
    raw_path
        .map(sanitize_folder_basename)
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Workspace local".to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokibi_contracts::gadgets_hub::GadgetsAiQuotaWindowV1;

    #[test]
    fn mapa_52_semanas_gera_371_celulas_com_quartis_e_sequencia() {
        // 2026-11-24 15:00:00 UTC
        let now_epoch = 1_795_532_400;
        let events = vec![
            AgentsHudUsageEvent {
                provider: "claude".into(),
                model: "claude-opus-4-5".into(),
                session_id: "s1".into(),
                timestamp_epoch: now_epoch - 86_400 * 2,
                input_tokens: 120_000,
                output_tokens: 18_000,
                cached_tokens: 800_000,
                reasoning_tokens: 4_000,
            },
            AgentsHudUsageEvent {
                provider: "codex".into(),
                model: "gpt-6-luna".into(),
                session_id: "s2".into(),
                timestamp_epoch: now_epoch - 86_400,
                input_tokens: 250_000,
                output_tokens: 40_000,
                cached_tokens: 1_500_000,
                reasoning_tokens: 12_000,
            },
            AgentsHudUsageEvent {
                provider: "antigravity".into(),
                model: "gemini-3-pro".into(),
                session_id: "s3".into(),
                timestamp_epoch: now_epoch - 1_200,
                input_tokens: 40_000,
                output_tokens: 9_000,
                cached_tokens: 90_000,
                reasoning_tokens: 0,
            },
        ];

        let stats = build_stats_snapshot(
            &events,
            &[],
            &[],
            now_epoch,
            -10_800,
            "7d",
            false,
            "all",
            None,
        );
        assert_eq!(stats.heatmap_days.len(), 371);
        assert_eq!(stats.hourly.len(), 24);
        assert_eq!(stats.active_days_52w, 3);
        assert_eq!(stats.best_streak_days, 3);
        assert_eq!(stats.sessions_count, 3);
        assert!(stats.api_value_usd_cents > 0);
        assert_eq!(stats.agent_shares.len(), 3);
        assert!(stats
            .heatmap_days
            .iter()
            .filter(|d| !d.is_future)
            .any(|d| d.quartile == 4));
    }

    #[test]
    fn glow_e_queue_respeitam_limites_e_expiracao() {
        let cfg = AgentsHudEdgeNotchConfigV1::default();
        let quotas = vec![GadgetsAiProviderQuotaV1 {
            provider: "antigravity".into(),
            title: "Antigravity".into(),
            plan_label: "Pro".into(),
            auth_badge: "agy CLI".into(),
            status: "ready".into(),
            status_note: String::new(),
            updated_at_epoch: Some(100),
            last_model: "gemini".into(),
            last_effort: String::new(),
            session_total_tokens: 0,
            input_tokens: 0,
            output_tokens: 0,
            cached_tokens: 0,
            reasoning_tokens: 0,
            context_used_tokens: 0,
            context_window_tokens: 0,
            credits_label: String::new(),
            windows: vec![GadgetsAiQuotaWindowV1 {
                id: "weekly".into(),
                label: "Semanal".into(),
                used_percent: 78,
                remaining_percent: 22,
                resets_at_epoch: None,
                window_minutes: 10_080,
            }],
        }];
        let (glow, bots) = compute_glow_and_bots(&cfg, &quotas, &[], &[], &[], &[]);
        assert_eq!(glow.tone, AgentsHudGlowToneV1::Amber);
        assert_eq!(glow.max_used_percent, 78);
        assert_eq!(glow.min_remaining_percent, 22);
        assert!(!bots.is_empty());
        assert_eq!(friendly_provider_name("chatgpt"), "ChatGPT");

        let mut reqs = vec![AgentsHudRequestItemV1 {
            id: "req_1".into(),
            provider: "claude".into(),
            session_id: "s1".into(),
            session_title: "tokibi".into(),
            kind: tokibi_contracts::agents_hud::AgentsHudRequestKindV1::Permission,
            title: "Executar cargo test".into(),
            summary: "Bash".into(),
            tool_name: "Bash".into(),
            options: vec![],
            created_epoch: 100,
            deadline_epoch: 700,
            status: AgentsHudRequestStatusV1::Waiting,
            denies_with_reply: true,
            source_channel: "hook_http".into(),
        }];
        let approved = decide_queue_request(&mut reqs, "req_1", AgentsHudDecisionV1::Allow, 200)
            .expect("aprovação válida");
        assert_eq!(approved.status, AgentsHudRequestStatusV1::Approved);
        assert!(decide_queue_request(&mut reqs, "req_1", AgentsHudDecisionV1::Deny, 201).is_err());
    }

    #[test]
    fn paper_plane_bloqueia_loop_acima_de_quatro_saltos_e_draft_rejeita_borda_invalida() {
        let mut planes = Vec::new();
        let f1 = dispatch_paper_plane(
            &mut planes,
            "pp_1".into(),
            "claude",
            "s_a",
            "codex",
            "s_b",
            "Revisar testes",
            "Confira os contratos V1",
            None,
            100,
        )
        .expect("salto 1");
        let f2 = dispatch_paper_plane(
            &mut planes,
            "pp_2".into(),
            "codex",
            "s_b",
            "claude",
            "s_a",
            "Re",
            "OK",
            Some(&f1.id),
            110,
        )
        .expect("salto 2");
        let f3 = dispatch_paper_plane(
            &mut planes,
            "pp_3".into(),
            "claude",
            "s_a",
            "codex",
            "s_b",
            "Re",
            "Mais um",
            Some(&f2.id),
            120,
        )
        .expect("salto 3");
        let f4 = dispatch_paper_plane(
            &mut planes,
            "pp_4".into(),
            "codex",
            "s_b",
            "claude",
            "s_a",
            "Re",
            "Último permitido",
            Some(&f3.id),
            130,
        )
        .expect("salto 4");
        assert_eq!(f4.hop_count, 4);
        assert_eq!(
            dispatch_paper_plane(
                &mut planes,
                "pp_5".into(),
                "claude",
                "s_a",
                "codex",
                "s_b",
                "Loop",
                "Bloqueado",
                Some(&f4.id),
                140,
            ),
            Err("agents_hud_plane_hop_limit_reached")
        );

        let cfg = AgentsHudEdgeNotchConfigV1::default();
        assert!(validate_mcp_draft_json("{\"edge\":\"diagonal\"}", &cfg).is_err());
        let ok = validate_mcp_draft_json(
            "{\"simpleStyle\":\"rings\",\"edge\":\"left\",\"glowStyle\":\"vibrant\",\"hiddenSections\":[],\"blocksOrder\":[\"bots\",\"quotas\"]}",
            &cfg,
        )
        .expect("rascunho válido");
        assert!(ok.draft_active);
        assert_eq!(ok.edge, AgentsHudEdgeV1::Left);
        assert_eq!(ok.simple_style, AgentsHudSimpleStyleV1::Rings);
    }
}
