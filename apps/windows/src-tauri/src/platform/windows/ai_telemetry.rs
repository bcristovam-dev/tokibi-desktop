//! Coletor nativo Windows, relé de CLI e instalador opt-in para Cotas de IA, Sessões, GitHub e Hooks.
//!
//! Lê de forma isolada e limitada apenas metadados locais permitidos (`~/.codex/sessions`,
//! `~/.claude.json`, `~/.claude/projects`, `~/.gemini/antigravity`), executa CLIs oficiais
//! sem console (`codex app-server`, `claude auth status`, `gh api`) e aplica alterações opt-in
//! em arquivos de hooks com prévia de diff, backup `.bak` e preservação de entradas de terceiros.

use crate::credential_vault::constant_time_token_eq;
use crate::operational_logging::{LogEvent, LogSeverity, OperationalLogger};
use aws_lc_rs::rand::{SecureRandom, SystemRandom};
use serde_json::{json, Map, Value};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{mpsc, Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tokibi_contracts::gadgets_hub::{
    GadgetsAiActivityKindV1, GadgetsAiConfigV1, GadgetsAiHookPreviewV1,
    GadgetsAiHookStatusV1, GadgetsAiProviderQuotaV1, GadgetsAiQuotaWindowV1,
    GadgetsAiSessionItemV1, GadgetsGithubPrItemV1, GadgetsGithubSummaryV1,
};
use tokibi_core::agent_deck::deck_board;
use tokibi_core::agent_approval::{
    approval_broker, provider_supports_permission_hook, render_permission_hook_stdout,
    summarize_permission_text, ApprovalDecision, SubmitError, SubmitParams, WaitOutcome,
    PERMISSION_HOOK_TIMEOUT_SEC, PERMISSION_WAIT_MAX_SEC,
};
use tokibi_core::ai_telemetry::{
    compute_antigravity_cooldown_until, decide_antigravity_cli_probe, is_tokibi_managed_command,
    make_quota_window, normalize_ai_sessions, normalize_plan_label, order_provider_quotas,
    parse_rfc3339_utc_epoch, sanitize_folder_basename, AntigravityProbeDecision,
    AntigravityProbePolicyInput, ANTIGRAVITY_HOOK_EVENTS, ANTIGRAVITY_PROBE_TIMEOUT_MS,
    CLAUDE_HOOK_EVENTS, CODEX_HOOK_EVENTS, TOKIBI_HOOK_COMMAND_MARKER, TOKIBI_STATUSLINE_MARKER,
};
use tokibi_core::gadgets_hub::sanitize_plain_text;
use zeroize::Zeroizing;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

/// Flag Win32 `CREATE_NO_WINDOW` que impede janelas de console ao consultar CLIs locais.
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Identificador estável do diretório de dados locais Tauri (`tauri.conf.json`).
const TOKIBI_APP_DATA_IDENTIFIER: &str = "com.tokibi.desktop";
/// Arquivo com porta loopback ativa compartilhado com o relé `--agent-hook`.
const AI_HOOK_PORT_FILE: &str = "ai-hook-port.txt";
/// Arquivo com segredo efêmero local (`AppLocalData`) para autenticar `--agent-hook` em `127.0.0.1`.
const AI_HOOK_SECRET_FILE: &str = "ai-hook-secret.token";
/// Rota loopback que bloqueia até o deck decidir um pedido de permissão (`PermissionRequest`).
const AI_PERMISSION_PATH: &str = "/api/ai/permission";
/// Mensagem mostrada ao agente quando o usuário recusa no deck.
const PERMISSION_DENY_MESSAGE: &str = "Recusado no deck do Tokibi.";
/// Janela mínima antes de um evento posterior da mesma sessão cancelar um pedido em espera.
///
/// Os hooks assíncronos (`PreToolUse`) podem chegar ao servidor depois do `PermissionRequest` do mesmo
/// comando; sem esta guarda eles cancelariam o pedido recém-criado.
const PERMISSION_CLEAR_GRACE: Duration = Duration::from_secs(3);
/// Teto estrito lido de stdin quando invocado como hook CLI (`32 KiB`).
const MAX_HOOK_STDIN_BYTES: usize = 32_768;
/// Limite defensivo para leitura de arquivos de configuração JSON (`2 MiB`).
pub(crate) const MAX_HOOK_CONFIG_BYTES: usize = 2 * 1024 * 1024;
/// Limite para leitura segura do `~/.claude.json` (`16 MiB`).
const MAX_CLAUDE_ROOT_JSON_BYTES: usize = 16 * 1024 * 1024;
/// Intervalo mínimo entre leituras completas de disco local em segundos (`15 s`).
const LOCAL_SCAN_TTL_SEC: i64 = 15;
/// Intervalo mínimo automático entre invocações CLI (`codex`, `claude`, `gh`) em segundos (`60 s`).
/// Consultas ao `agy` CLI usam política própria em `tokibi_core::ai_telemetry::decide_antigravity_cli_probe`
/// (`300 s`, pausa após sessão ausente e backoff `30 min`..`2 h`) para não disparar OAuth surpresa no navegador.
const CLI_PROBE_TTL_SEC: i64 = 60;
/// Janela de atividade recente após um evento de turno ou hook sem nova atualização (`180 s`).
const ACTIVE_TURN_TIMEOUT_SEC: i64 = 180;

/// Instantâneo agregado devolvido pelo coletor de IA ao motor do Hub.
#[derive(Debug, Clone, Default)]
pub(crate) struct AiTelemetrySnapshot {
    /// Cotas atuais por provedor habilitado.
    pub quotas: Vec<GadgetsAiProviderQuotaV1>,
    /// Sessões recentes sanitizadas de IA.
    pub sessions: Vec<GadgetsAiSessionItemV1>,
    /// Resumo GitHub autenticado opcional.
    pub github: GadgetsGithubSummaryV1,
    /// Estado dos hooks opt-in por provedor suportado.
    pub hooks: Vec<GadgetsAiHookStatusV1>,
    /// Instante UNIX em segundos da última atualização bem-sucedida.
    pub last_refresh_epoch: Option<i64>,
    /// Quantidade de sessões em estado `working` contabilizada para regras e Companion.
    pub working_count: u32,
    /// Quantidade de sessões em estado `waiting` contabilizada para regras e Companion.
    pub waiting_count: u32,
}

/// Estado intermediário extraído do JSONL de uma sessão do Codex (`~/.codex/sessions/**/*.jsonl`).
#[derive(Debug, Clone, Default)]
pub struct ParsedCodexSession {
    /// Nome curto sanitizado da pasta de trabalho (`basename` do `cwd`).
    pub project_label: String,
    /// Último modelo ativo observado em `turn_context`.
    pub model: String,
    /// Esforço de raciocínio configurado (`high`, `medium`, ...).
    pub reasoning_effort: String,
    /// Estado inferido (`working`, `waiting`, `idle`).
    pub state: String,
    /// Plano normalizado (`Plus`, `Pro`, ...).
    pub plan_type: String,
    /// Janela primária (`5 horas`).
    pub primary_window: Option<GadgetsAiQuotaWindowV1>,
    /// Janela secundária (`Semanal`).
    pub secondary_window: Option<GadgetsAiQuotaWindowV1>,
    /// Tokens totais da sessão.
    pub session_total_tokens: u64,
    /// Tokens de entrada acumulados.
    pub input_tokens: u64,
    /// Tokens de saída acumulados.
    pub output_tokens: u64,
    /// Tokens servidos via cache de prompt.
    pub cached_tokens: u64,
    /// Tokens de raciocínio contabilizados.
    pub reasoning_tokens: u64,
    /// Tokens de entrada do último turno na janela de contexto.
    pub context_used_tokens: u64,
    /// Capacidade total da janela de contexto do modelo.
    pub context_window_tokens: u64,
    /// Descrição sanitizada de créditos.
    pub credits_label: String,
    /// Timestamp UNIX mais recente observado dentro da sessão.
    pub last_event_epoch: i64,
}

/// Estado intermediário extraído do JSONL de uma sessão do Claude Code.
#[derive(Debug, Clone, Default)]
pub struct ParsedClaudeSession {
    /// Nome curto da pasta do projeto.
    pub project_label: String,
    /// Modelo mais recente do assistente.
    pub model: String,
    /// Estado inferido (`working`, `waiting`, `idle`, `error`).
    pub state: String,
    /// Código de erro fechado caso haja falha de API (ex.: `authentication_failed`).
    pub api_error_code: String,
    /// Tokens somados na sessão.
    pub total_tokens: u64,
    /// Timestamp UNIX mais recente observado na sessão.
    pub last_event_epoch: i64,
}

/// Metadados seguros lidos de `~/.claude.json` para a conta ativa atual.
#[derive(Debug, Clone, Default)]
pub struct ParsedClaudeAccountCache {
    /// Indica se há `oauthAccount.accountUuid` definido na configuração local.
    pub account_uuid_present: bool,
    /// Plano normalizado (`Pro`, `Max`, `Team`, ...).
    pub plan_label: String,
    /// Instante UNIX do último registro gravado pelo Claude Code.
    pub fetched_at_epoch: Option<i64>,
    /// Janelas válidas correspondentes à conta ativa.
    pub windows: Vec<GadgetsAiQuotaWindowV1>,
}

/// Cache volátil da sessão mais recente observada por `--agent-hook` / `--agent-statusline`.
/// O evento externo é reduzido a estado e categoria fechada antes de permanecer neste mapa.
#[derive(Debug, Clone, Default)]
struct LiveHookSessionEntry {
    provider: String,
    session_id: String,
    project_label: String,
    model_label: String,
    state: String,
    state_label: String,
    /// Categoria fechada do último hook, sem conservar o nome externo bruto.
    activity_kind: GadgetsAiActivityKindV1,
    updated_at_epoch: i64,
    plan_label: String,
}

/// Cache em memória das últimas respostas de CLIs oficiais e controle de backoff do Antigravity.
#[derive(Debug, Clone, Default)]
struct CachedCliProbes {
    /// Instante UNIX em segundos do último ciclo geral (`codex`, `claude`, `gh`).
    probed_at_epoch: i64,
    /// Instante UNIX em segundos da última tentativa ao vivo de `agy -p "/usage"`.
    antigravity_probed_at_epoch: i64,
    /// Quantidade acumulada de timeouts preventivos ou falhas seguidas no `agy` CLI.
    antigravity_consecutive_failures: u32,
    /// Instante UNIX até o qual consultas automáticas do `agy` permanecem em pausa exponencial.
    antigravity_cooldown_until_epoch: i64,
    /// `true` quando o `agy` retornou vazio/sem sessão, pausando consultas automáticas até clique manual ou `statusLine`.
    antigravity_paused_until_manual_or_hook: bool,
    /// Código curto do último desfecho do Antigravity (`""`, `"ok"`, `"statusline"`, `"timeout_guard"`, `"empty_or_unauth"`, `"missing_bin"`).
    antigravity_last_outcome: &'static str,
    codex_rpc: Option<CodexAppServerProbe>,
    claude_auth: Option<ClaudeAuthProbe>,
    antigravity_usage: Option<AntigravityUsageProbe>,
    github: Option<GadgetsGithubSummaryV1>,
}

/// Desfecho isolado de uma tentativa de leitura via `agy.exe -p "/usage" --output-format json`.
enum AntigravityProbeOutcome {
    /// Consulta concluída dentro do prazo seguro com ao menos uma janela válida e duração em ms.
    Success(AntigravityUsageProbe, u64),
    /// Executável `agy.exe` ausente do `PATH` e de `%LOCALAPPDATA%\agy\bin`.
    ExecutableMissing,
    /// Subprocesso atingiu o corte preventivo de `8,0 s` e foi encerrado antes dos `10 s` de OAuth no navegador.
    TimeoutGuard { elapsed_ms: u64 },
    /// Subprocesso falhou ao iniciar ou terminou sem JSON válido de cota (ex.: CLI sem sessão autenticada).
    EmptyOrUnauthenticated { elapsed_ms: u64 },
}

#[derive(Debug, Clone, Default)]
struct AntigravityUsageProbe {
    windows: Vec<GadgetsAiQuotaWindowV1>,
    probed_at_epoch: i64,
}

#[derive(Debug, Clone, Default)]
struct CodexAppServerProbe {
    connected: bool,
    needs_auth: bool,
    auth_mode: String,
    plan_label: String,
    primary: Option<GadgetsAiQuotaWindowV1>,
    secondary: Option<GadgetsAiQuotaWindowV1>,
    credits_label: String,
}

#[derive(Debug, Clone, Default)]
struct ClaudeAuthProbe {
    logged_in: bool,
    auth_method: String,
    plan_label: String,
}

struct AiTelemetryInner {
    local_data_dir: Option<PathBuf>,
    diagnostics: OperationalLogger,
    hook_secret: Zeroizing<String>,
    config: Mutex<GadgetsAiConfigV1>,
    cache: Mutex<AiTelemetrySnapshot>,
    cli_cache: Mutex<CachedCliProbes>,
    last_local_scan_epoch: Mutex<i64>,
    refresh_in_flight: Mutex<bool>,
    hook_sessions: Mutex<HashMap<String, LiveHookSessionEntry>>,
    hook_last_event_by_provider: Mutex<HashMap<String, i64>>,
    hook_windows_by_provider: Mutex<HashMap<String, (String, i64, Vec<GadgetsAiQuotaWindowV1>)>>,
    on_change: Mutex<Option<Arc<dyn Fn() + Send + Sync>>>,
}

/// Handle compartilhado e thread-safe para coleta de IA, GitHub e gestão opt-in de hooks CLI.
#[derive(Clone)]
pub(crate) struct AiTelemetryHandle {
    inner: Arc<AiTelemetryInner>,
}

impl AiTelemetryHandle {
    /// Inicializa o coletor com as preferências salvas, garante segredo local de hook sob `AppLocalData`
    /// e dispara uma leitura inicial automática respeitando provedores desabilitados.
    ///
    /// # Parâmetros
    /// - `local_data_dir`: diretório privado `AppLocalData` resolvido pelo runtime Tauri (entrada).
    /// - `diagnostics`: logger operacional compartilhado do backend (entrada).
    /// - `initial_cfg`: preferências iniciais carregadas do disco para `general.ai` (entrada).
    ///
    /// # Retorno
    /// `AiTelemetryHandle` pronto para responder leituras sem bloquear inicialização nem GUI.
    pub(crate) fn open(
        local_data_dir: Option<&Path>,
        diagnostics: OperationalLogger,
        initial_cfg: &GadgetsAiConfigV1,
    ) -> Self {
        let secret = ensure_or_load_hook_secret(local_data_dir);
        let handle = Self {
            inner: Arc::new(AiTelemetryInner {
                local_data_dir: local_data_dir.map(Path::to_path_buf),
                diagnostics,
                hook_secret: secret,
                config: Mutex::new(initial_cfg.clone()),
                cache: Mutex::new(AiTelemetrySnapshot::default()),
                cli_cache: Mutex::new(CachedCliProbes::default()),
                last_local_scan_epoch: Mutex::new(0),
                refresh_in_flight: Mutex::new(false),
                hook_sessions: Mutex::new(HashMap::new()),
                hook_last_event_by_provider: Mutex::new(HashMap::new()),
                hook_windows_by_provider: Mutex::new(HashMap::new()),
                on_change: Mutex::new(None),
            }),
        };
        handle.trigger_background_refresh(false, Some(initial_cfg.clone()));
        handle
    }

    /// Registra callback notificado sempre que hooks ao vivo ou coleta assíncrona atualizarem o estado.
    pub(crate) fn set_on_change<F>(&self, cb: F)
    where
        F: Fn() + Send + Sync + 'static,
    {
        if let Ok(mut guard) = self.inner.on_change.lock() {
            *guard = Some(Arc::new(cb));
        }
    }

    /// Atualiza as preferências de provedores habilitados vindas do bloco `general.ai`.
    pub(crate) fn update_config(&self, cfg: &GadgetsAiConfigV1) {
        if let Ok(mut guard) = self.inner.config.lock() {
            *guard = cfg.clone();
        }
    }

    /// Grava a porta loopback ativa em `ai-hook-port.txt` para o relé `--agent-hook` descobrir a porta corrente.
    pub(crate) fn sync_loopback_port(&self, port: u16) {
        if port < 1024 {
            return;
        }
        if let Some(dir) = self.inner.local_data_dir.as_deref() {
            let _ = atomic_write_bytes(&dir.join(AI_HOOK_PORT_FILE), port.to_string().as_bytes());
        }
    }

    /// Verifica em tempo constante o cabeçalho `X-Tokibi-Hook-Token` recebido em `POST /api/ai/hook`.
    pub(crate) fn verify_hook_token(&self, candidate: &str) -> bool {
        let expected = self.inner.hook_secret.as_str();
        !expected.is_empty() && constant_time_token_eq(candidate.trim(), expected)
    }

    /// Trata `POST /api/ai/permission`: registra o evento, enfileira o pedido para o deck e bloqueia até a decisão.
    ///
    /// Roda na thread do worker HTTP da conexão (no máximo [`PERMISSION_WAIT_MAX_SEC`] segundos).
    ///
    /// # Retorno
    /// JSON `{"ok":true,"decision":"allow"|"deny"|"none","reason":...}`; `none` faz o relé não imprimir nada.
    pub(crate) fn handle_permission_request(
        &self,
        raw_body: &[u8],
        peer_gone: &dyn Fn() -> bool,
    ) -> Result<Value, &'static str> {
        // O pedido também é um evento de sessão: o estado vira "Aguardando" no Top Notch e no deck.
        self.ingest_hook_event(raw_body)?;
        let obj: Value =
            serde_json::from_slice(raw_body).map_err(|_| "ai_hook_payload_invalid")?;
        let provider = sanitize_plain_text(
            obj.get("provider").and_then(Value::as_str).unwrap_or(""),
            24,
        )
        .to_ascii_lowercase();
        if !provider_supports_permission_hook(&provider) {
            return Err("ai_permission_unsupported_provider");
        }
        let params = SubmitParams {
            provider,
            session_id: sanitize_plain_text(
                obj.get("sessionId").and_then(Value::as_str).unwrap_or(""),
                36,
            ),
            project: sanitize_folder_basename(
                obj.get("projectLabel")
                    .and_then(Value::as_str)
                    .unwrap_or("workspace"),
            ),
            tool: sanitize_plain_text(
                obj.get("toolName").and_then(Value::as_str).unwrap_or("tool"),
                24,
            ),
            // Resumo já sanitizado no relé; aqui só limpa controles e reaplica o teto.
            summary: sanitize_plain_text(
                obj.get("summary").and_then(Value::as_str).unwrap_or(""),
                120,
            ),
        };
        let broker = approval_broker();
        let id = match broker.submit(params, Duration::from_secs(PERMISSION_WAIT_MAX_SEC)) {
            Ok(id) => id,
            Err(reason) => {
                let code = match reason {
                    SubmitError::Disabled => "disabled",
                    SubmitError::DeckOffline => "deck_offline",
                    SubmitError::TooMany => "too_many",
                };
                return Ok(json!({ "ok": true, "decision": "none", "reason": code }));
            }
        };
        // Se o CLI encerrar o processo do hook (usuário respondeu no terminal), `peer_gone` fica verdadeiro e o
        // deck recebe o aviso "respondido no PC".
        Ok(match broker.wait_probe(id, peer_gone) {
            WaitOutcome::Decided(d) => json!({ "ok": true, "decision": d.as_str() }),
            WaitOutcome::TimedOut => json!({ "ok": true, "decision": "none", "reason": "timeout" }),
            WaitOutcome::Cancelled => json!({ "ok": true, "decision": "none", "reason": "cancelled" }),
        })
    }

    /// Retorna retrato atual sanitizado das cotas, sessões, GitHub e situação de hooks (dispara refresh em 2o plano se vencido).
    pub(crate) fn current_snapshot(&self, cfg: &GadgetsAiConfigV1) -> AiTelemetrySnapshot {
        self.update_config(cfg);
        let now_epoch = current_unix_epoch_sec();
        let last_local = self
            .inner
            .last_local_scan_epoch
            .lock()
            .map(|g| *g)
            .unwrap_or(0);
        if now_epoch.saturating_sub(last_local) >= LOCAL_SCAN_TTL_SEC {
            self.trigger_background_refresh(false, Some(cfg.clone()));
        }
        self.inner
            .cache
            .lock()
            .map(|g| g.clone())
            .unwrap_or_default()
    }

    /// Dispara coleta assíncrona em thread separada sem bloquear interface nem acumular execuções paralelas.
    pub(crate) fn trigger_background_refresh(
        &self,
        force_cli_probes: bool,
        override_cfg: Option<GadgetsAiConfigV1>,
    ) {
        {
            let mut flag = match self.inner.refresh_in_flight.lock() {
                Ok(g) => g,
                Err(p) => p.into_inner(),
            };
            if *flag {
                return;
            }
            *flag = true;
        }
        let cfg = override_cfg.unwrap_or_else(|| {
            self.inner
                .config
                .lock()
                .map(|g| g.clone())
                .unwrap_or_default()
        });
        let inner = self.inner.clone();
        let spawn_res = thread::Builder::new()
            .name("tokibi-ai-telemetry".to_owned())
            .spawn(move || {
                collect_and_store(&inner, &cfg, force_cli_probes);
                if let Ok(mut flag) = inner.refresh_in_flight.lock() {
                    *flag = false;
                }
                if let Ok(cb_opt) = inner.on_change.lock() {
                    if let Some(cb) = cb_opt.as_ref() {
                        cb();
                    }
                }
            });
        if spawn_res.is_err() {
            if let Ok(mut flag) = self.inner.refresh_in_flight.lock() {
                *flag = false;
            }
        }
    }

    /// Processa evento já sanitizado vindo de `--agent-hook` / `--agent-statusline` via `POST /api/ai/hook`.
    ///
    /// # Parâmetros
    /// - `raw_body`: JSON compacto do evento sem prompts, caminhos completos ou credenciais (entrada).
    ///
    /// # Retorno
    /// `Ok(())` se validado e incorporado ao cache vivo com estado e categoria fechada; erro nomeado se payload inválido.
    pub(crate) fn ingest_hook_event(&self, raw_body: &[u8]) -> Result<(), &'static str> {
        let obj: Value =
            serde_json::from_slice(raw_body).map_err(|_| "ai_hook_payload_invalid")?;
        let provider = sanitize_plain_text(
            obj.get("provider").and_then(Value::as_str).unwrap_or(""),
            24,
        )
        .to_ascii_lowercase();
        if !matches!(
            provider.as_str(),
            "claude" | "codex" | "antigravity" | "chatgpt"
        ) {
            return Err("ai_hook_unsupported_provider");
        }
        let event_kind = sanitize_plain_text(
            obj.get("eventKind").and_then(Value::as_str).unwrap_or("ping"),
            32,
        );
        let session_id = sanitize_plain_text(
            obj.get("sessionId").and_then(Value::as_str).unwrap_or(""),
            36,
        );
        let project_label = sanitize_folder_basename(
            obj.get("projectLabel")
                .and_then(Value::as_str)
                .unwrap_or("workspace"),
        );
        let model_label = sanitize_plain_text(
            obj.get("modelLabel").and_then(Value::as_str).unwrap_or(""),
            40,
        );
        let plan_label = normalize_plan_label(
            obj.get("planLabel").and_then(Value::as_str).unwrap_or(""),
        );
        let now_epoch = current_unix_epoch_sec();
        // Diagnóstico da aba ESP32 Deck: conta todo evento que chegou, antes de qualquer filtro.
        deck_board().note_hook(&provider, &event_kind, &project_label, now_epoch);

        if let Ok(mut map) = self.inner.hook_last_event_by_provider.lock() {
            map.insert(provider.clone(), now_epoch);
        }

        // Incorpora janelas de cota se o callback veio de `--agent-statusline`.
        if let Some(win_arr) = obj.get("windows").and_then(Value::as_array) {
            let mut windows = Vec::new();
            for item in win_arr.iter().take(4) {
                if let Ok(w) = serde_json::from_value::<GadgetsAiQuotaWindowV1>(item.clone()) {
                    windows.push(w);
                }
            }
            if !windows.is_empty() {
                if let Ok(mut wmap) = self.inner.hook_windows_by_provider.lock() {
                    wmap.insert(provider.clone(), (plan_label.clone(), now_epoch, windows.clone()));
                }
                if provider == "antigravity" {
                    if let Ok(mut cli_guard) = self.inner.cli_cache.lock() {
                        cli_guard.antigravity_consecutive_failures = 0;
                        cli_guard.antigravity_cooldown_until_epoch = 0;
                        cli_guard.antigravity_paused_until_manual_or_hook = false;
                        cli_guard.antigravity_last_outcome = "statusline";
                    }
                }
            }
        }

        // Se a sessão avançou (novo prompt, fim de turno...), o pedido pendente já foi resolvido no PC.
        {
            let lower = event_kind.to_ascii_lowercase();
            if matches!(
                lower.as_str(),
                "userpromptsubmit" | "pretooluse" | "posttooluse" | "stop" | "sessionend" | "interrupt"
            ) || lower.contains("idle_prompt")
            {
                approval_broker().clear_session(
                    &provider,
                    &session_id,
                    "resolved_pc",
                    PERMISSION_CLEAR_GRACE,
                );
            }
        }

        // Alimenta o quadro de agentes do ESP32 Deck. Pings e `statusLine` não mudam o estado do agente.
        if !matches!(
            event_kind.trim().to_ascii_lowercase().as_str(),
            "" | "ping" | "status" | "statusline"
        ) {
            // Sessão de agente do OpenBot: o nome da pasta é `agent-<id>`; usa o nome amigável se o leitor o conhece.
            let deck_project = crate::openbot_adapter::friendly_name_for_project(&project_label)
                .unwrap_or_else(|| project_label.clone());
            if crate::openbot_adapter::is_agent_folder_label(&project_label) {
                // Agente do OpenBot: sessão persistente. Fica ONLINE até o SessionEnd, sem prazos.
                deck_board().on_presence_event(&provider, &session_id, &deck_project, &event_kind, now_epoch);
            } else {
                deck_board().on_event(&provider, &session_id, &deck_project, &event_kind, now_epoch);
            }
        }

        let (state, state_label) = classify_hook_event_state(&event_kind);
        let activity_kind = classify_hook_activity_kind(&event_kind);
        let key = if session_id.is_empty() {
            format!("hook:{provider}:{project_label}")
        } else {
            format!("hook:{provider}:{session_id}")
        };
        if let Ok(mut sessions) = self.inner.hook_sessions.lock() {
            if sessions.len() >= 24 {
                if let Some(oldest_k) = sessions
                    .iter()
                    .min_by_key(|(_, v)| v.updated_at_epoch)
                    .map(|(k, _)| k.clone())
                {
                    sessions.remove(&oldest_k);
                }
            }
            let prev = sessions.get(&key).cloned().unwrap_or_default();
            sessions.insert(
                key,
                LiveHookSessionEntry {
                    provider: provider.clone(),
                    session_id: if session_id.is_empty() {
                        prev.session_id
                    } else {
                        session_id
                    },
                    project_label: if project_label == "workspace" && !prev.project_label.is_empty() {
                        prev.project_label
                    } else {
                        project_label
                    },
                    model_label: if model_label.is_empty() {
                        prev.model_label
                    } else {
                        model_label
                    },
                    state: state.to_owned(),
                    state_label: state_label.to_owned(),
                    activity_kind,
                    updated_at_epoch: now_epoch,
                    plan_label: if plan_label.is_empty() {
                        prev.plan_label
                    } else {
                        plan_label
                    },
                },
            );
        }

        // Recalcula imediatamente o snapshot consolidado com dados locais sem aguardar próximo tick de 15s.
        let cfg = self
            .inner
            .config
            .lock()
            .map(|g| g.clone())
            .unwrap_or_default();
        collect_and_store(&self.inner, &cfg, false);
        if let Ok(cb_opt) = self.inner.on_change.lock() {
            if let Some(cb) = cb_opt.as_ref() {
                cb();
            }
        }
        Ok(())
    }

    /// Gera prévia de diff antes de instalar hooks opt-in de um provedor suportado.
    pub(crate) fn preview_hook_install(
        &self,
        provider: &str,
    ) -> Result<GadgetsAiHookPreviewV1, &'static str> {
        let (clean_prov, path, masked, _) = resolve_provider_hook_target(provider)?;
        let exe = std::env::current_exe()
            .map_err(|_| "ai_hook_executable_missing")?
            .to_string_lossy()
            .to_string();
        let existing = read_optional_config_string(&path, MAX_HOOK_CONFIG_BYTES)?;
        let (_, preview) = build_hook_install_plan(&clean_prov, existing.as_deref(), &exe, &masked)?;
        Ok(preview)
    }

    /// Instala hooks opt-in após aprovação explícita do usuário, criando backup `.bak` e preservando hooks externos.
    pub(crate) fn install_hooks(
        &self,
        provider: &str,
    ) -> Result<GadgetsAiHookStatusV1, &'static str> {
        let op_id = OperationalLogger::new_operation_id();
        let outcome = (|| -> Result<(String, PathBuf, String, &'static str), &'static str> {
            let (clean_prov, path, masked, label) = resolve_provider_hook_target(provider)?;
            let exe = std::env::current_exe()
                .map_err(|_| "ai_hook_executable_missing")?
                .to_string_lossy()
                .to_string();
            let existing = read_optional_config_string(&path, MAX_HOOK_CONFIG_BYTES)?;
            let (merged_json, _) =
                build_hook_install_plan(&clean_prov, existing.as_deref(), &exe, &masked)?;

            if let Some(parent) = path.parent() {
                fs::create_dir_all(parent).map_err(|_| "ai_hook_dir_create_failed")?;
            }
            if let Some(orig) = existing.as_deref() {
                create_backup_file(&path, orig.as_bytes())?;
            }
            atomic_write_bytes(&path, merged_json.as_bytes())
                .map_err(|_| "ai_hook_write_failed")?;
            Ok((clean_prov, path, masked, label))
        })();

        let (clean_prov, path, masked, label) = match outcome {
            Ok(ok) => ok,
            Err(code) => {
                let _ = self.inner.diagnostics.record(LogEvent {
                    component: "ai_telemetry",
                    event: "gadgets_hub.ai_hooks.install",
                    severity: LogSeverity::Error,
                    operation_id: &op_id,
                    stage: "install",
                    outcome: "failed",
                    error_code: Some(code),
                    provider_id: Some(provider_static_slug(provider)),
                    platform_code: None,
                    duration_ms: None,
                });
                return Err(code);
            }
        };

        let _ = self.inner.diagnostics.record(LogEvent {
            component: "ai_telemetry",
            event: "gadgets_hub.ai_hooks.install",
            severity: LogSeverity::Info,
            operation_id: &op_id,
            stage: "install",
            outcome: "succeeded",
            error_code: None,
            provider_id: Some(provider_static_slug(&clean_prov)),
            platform_code: None,
            duration_ms: None,
        });

        let cfg = self
            .inner
            .config
            .lock()
            .map(|g| g.clone())
            .unwrap_or_default();
        collect_and_store(&self.inner, &cfg, false);
        self.trigger_background_refresh(false, Some(cfg));
        Ok(inspect_single_hook_status(
            &clean_prov,
            label,
            &path,
            &masked,
            None,
        ))
    }

    /// Remove apenas os hooks pertencentes ao Tokibi mantendo entradas e configurações do usuário intactas.
    pub(crate) fn uninstall_hooks(
        &self,
        provider: &str,
    ) -> Result<GadgetsAiHookStatusV1, &'static str> {
        let op_id = OperationalLogger::new_operation_id();
        let outcome = (|| -> Result<(String, PathBuf, String, &'static str), &'static str> {
            let (clean_prov, path, masked, label) = resolve_provider_hook_target(provider)?;
            let existing = read_optional_config_string(&path, MAX_HOOK_CONFIG_BYTES)?;
            if let Some(orig) = existing.as_deref() {
                let (cleaned_json, _) = build_hook_remove_plan(&clean_prov, orig)?;
                create_backup_file(&path, orig.as_bytes())?;
                atomic_write_bytes(&path, cleaned_json.as_bytes())
                    .map_err(|_| "ai_hook_write_failed")?;
            }
            Ok((clean_prov, path, masked, label))
        })();

        let (clean_prov, path, masked, label) = match outcome {
            Ok(ok) => ok,
            Err(code) => {
                let _ = self.inner.diagnostics.record(LogEvent {
                    component: "ai_telemetry",
                    event: "gadgets_hub.ai_hooks.uninstall",
                    severity: LogSeverity::Error,
                    operation_id: &op_id,
                    stage: "uninstall",
                    outcome: "failed",
                    error_code: Some(code),
                    provider_id: Some(provider_static_slug(provider)),
                    platform_code: None,
                    duration_ms: None,
                });
                return Err(code);
            }
        };

        let _ = self.inner.diagnostics.record(LogEvent {
            component: "ai_telemetry",
            event: "gadgets_hub.ai_hooks.uninstall",
            severity: LogSeverity::Info,
            operation_id: &op_id,
            stage: "uninstall",
            outcome: "succeeded",
            error_code: None,
            provider_id: Some(provider_static_slug(&clean_prov)),
            platform_code: None,
            duration_ms: None,
        });

        let cfg = self
            .inner
            .config
            .lock()
            .map(|g| g.clone())
            .unwrap_or_default();
        collect_and_store(&self.inner, &cfg, false);
        self.trigger_background_refresh(false, Some(cfg));
        Ok(inspect_single_hook_status(
            &clean_prov,
            label,
            &path,
            &masked,
            None,
        ))
    }
}

/// Ponto de entrada rápido quando o executável é chamado via `--agent-hook` ou `--agent-statusline`.
///
/// Lê somente campos não-sensíveis do payload `stdin`, envia para `127.0.0.1:<porta>/api/ai/hook`
/// com segredo local efêmero em até `500 ms` e devolve código `0` (fail-open) sem iniciar GUI Tauri.
///
/// # Retorno
/// `Some(codigo)` quando uma flag de relé estava presente nos argumentos; `None` no fluxo normal do aplicativo.
pub fn try_run_agent_hook_cli_from_args() -> Option<i32> {
    let args: Vec<String> = std::env::args().collect();
    let mut provider: Option<String> = None;
    let mut is_statusline = false;

    // Dry-run da conversão: lê o `stdin` do hook e só IMPRIME o JSON que seria enviado. Não usa rede, não
    // grava log e não toca no quadro; serve para conferir offline o que um evento vira (sem prompt nem caminho).
    if let Some(i) = args.iter().position(|a| a == "--agent-hook-dry-run") {
        let prov = args
            .get(i + 1)
            .map(|s| sanitize_plain_text(s, 24).to_ascii_lowercase())
            .unwrap_or_else(|| "claude".to_owned());
        let mut raw_buf = Vec::new();
        let _ = std::io::stdin()
            .lock()
            .take(MAX_HOOK_STDIN_BYTES as u64)
            .read_to_end(&mut raw_buf);
        println!(
            "{}",
            build_sanitized_hook_http_json(&prov, false, &String::from_utf8_lossy(&raw_buf))
        );
        return Some(0);
    }

    // Procura as flags oficiais de relé opt-in preservando comportamento normal do binário quando ausentes.
    let mut idx = 1usize;
    while idx < args.len() {
        let arg = args[idx].as_str();
        if arg == TOKIBI_HOOK_COMMAND_MARKER || arg == TOKIBI_STATUSLINE_MARKER {
            is_statusline = arg == TOKIBI_STATUSLINE_MARKER;
            provider = args.get(idx + 1).cloned();
            break;
        }
        idx += 1;
    }

    if provider.is_none()
        && !args
            .iter()
            .any(|a| a == TOKIBI_HOOK_COMMAND_MARKER || a == TOKIBI_STATUSLINE_MARKER)
    {
        return None;
    }

    let clean_prov = provider
        .as_deref()
        .map(|s| sanitize_plain_text(s, 24).to_ascii_lowercase())
        .unwrap_or_else(|| "claude".to_owned());

    let mut raw_buf = Vec::new();
    let stdin = std::io::stdin();
    let _ = stdin
        .lock()
        .take(MAX_HOOK_STDIN_BYTES as u64)
        .read_to_end(&mut raw_buf);
    let raw_stdin = String::from_utf8_lossy(&raw_buf);

    // `PermissionRequest` é o único hook síncrono: espera a decisão do deck e imprime o veredito em stdout.
    if !is_statusline && is_permission_request_stdin(&raw_stdin) {
        log_hook_relay_line(&clean_prov, "PermissionRequest", raw_buf.len(), "permissao");
        return Some(run_permission_relay(&clean_prov, &raw_stdin));
    }

    let payload = build_sanitized_hook_http_json(&clean_prov, is_statusline, &raw_stdin);
    let result = post_sanitized_hook_loopback(&payload);
    let kind = serde_json::from_str::<Value>(&payload)
        .ok()
        .and_then(|v| v.get("eventKind").and_then(Value::as_str).map(str::to_owned))
        .unwrap_or_default();
    log_hook_relay_line(&clean_prov, &kind, raw_buf.len(), result.err().unwrap_or("ok"));
    Some(0)
}

/// Anota cada chamada do relé em `ai-hook-relay.log` (só provedor, tipo de evento e resultado), para
/// diagnosticar hooks que "não chegam". Mantém o arquivo pequeno: passando de 64 KB recomeça.
fn log_hook_relay_line(provider: &str, event_kind: &str, stdin_bytes: usize, outcome: &str) {
    let Some(dir) = resolve_tokibi_local_data_dir() else {
        return;
    };
    let path = dir.join("ai-hook-relay.log");
    if fs::metadata(&path).map(|m| m.len() > 64 * 1024).unwrap_or(false) {
        let _ = fs::remove_file(&path);
    }
    let line = format!(
        "{} provider={} evento={} stdin={}B resultado={}\n",
        current_unix_epoch_sec(),
        sanitize_plain_text(provider, 24),
        sanitize_plain_text(event_kind, 32),
        stdin_bytes,
        outcome
    );
    if let Ok(mut file) = fs::OpenOptions::new().create(true).append(true).open(&path) {
        let _ = file.write_all(line.as_bytes());
    }
}

/// Monta o JSON mínimo seguro enviado pelo relé de hook ao servidor loopback do Tokibi.
pub fn build_sanitized_hook_http_json(provider: &str, is_statusline: bool, raw_stdin: &str) -> String {
    let (clean_prov, event_kind, session_id, project_label, model_label, plan_label, windows) =
        sanitize_hook_stdin_payload(provider, is_statusline, raw_stdin);
    json!({
        "provider": clean_prov,
        "eventKind": if is_statusline { "statusline".to_owned() } else { event_kind },
        "sessionId": session_id,
        "projectLabel": project_label,
        "modelLabel": model_label,
        "planLabel": plan_label,
        "windows": windows,
    })
    .to_string()
}

/// Indica se o `stdin` do hook descreve um evento `PermissionRequest`.
fn is_permission_request_stdin(raw_stdin: &str) -> bool {
    serde_json::from_str::<Value>(raw_stdin.trim())
        .ok()
        .and_then(|v| {
            v.get("hook_event_name")
                .or_else(|| v.get("hookEventName"))
                .and_then(Value::as_str)
                .map(|n| n.eq_ignore_ascii_case("PermissionRequest"))
        })
        .unwrap_or(false)
}

/// Duas últimas partes de um caminho (`pasta/arquivo.rs`), sem unidade nem diretórios pessoais.
fn last_two_path_components(raw: &str) -> String {
    let parts: Vec<&str> = raw
        .split(['/', '\\'])
        .filter(|p| !p.is_empty())
        .collect();
    let start = parts.len().saturating_sub(2);
    parts[start..].join("/")
}

/// Extrai o texto principal do pedido: comando, caminho de arquivo ou primeiro valor textual.
fn permission_primary_text(val: &Value) -> String {
    let Some(input) = val.get("tool_input") else {
        return String::new();
    };
    if let Some(cmd) = input.get("command") {
        if let Some(text) = cmd.as_str() {
            return text.to_owned();
        }
        if let Some(arr) = cmd.as_array() {
            // Codex pode enviar o comando como vetor de argumentos.
            return arr
                .iter()
                .filter_map(Value::as_str)
                .collect::<Vec<_>>()
                .join(" ");
        }
    }
    for key in ["file_path", "path", "notebook_path"] {
        if let Some(path) = input.get(key).and_then(Value::as_str) {
            return last_two_path_components(path);
        }
    }
    if let Some(map) = input.as_object() {
        // Demais ferramentas: só o nome de cada campo, nunca o conteúdo (pode ser arquivo inteiro ou prompt).
        let keys: Vec<&str> = map.keys().map(String::as_str).take(4).collect();
        return keys.join(", ");
    }
    String::new()
}

/// Monta o corpo JSON sanitizado enviado a `POST /api/ai/permission`.
///
/// Não inclui prompt, conteúdo de arquivos nem caminhos absolutos; o comando passa por
/// [`summarize_permission_text`], que oculta credenciais e limita o tamanho.
///
/// # Retorno
/// `None` quando o provedor não suporta hook de permissão ou o `stdin` não é JSON.
pub fn build_permission_request_json(provider: &str, raw_stdin: &str) -> Option<String> {
    if !provider_supports_permission_hook(provider) {
        return None;
    }
    let val: Value = serde_json::from_str(raw_stdin.trim()).ok()?;
    let session_id = val
        .get("session_id")
        .or_else(|| val.get("sessionId"))
        .and_then(Value::as_str)
        .map(|s| sanitize_plain_text(s, 36))
        .unwrap_or_default();
    let project = sanitize_folder_basename(
        val.get("cwd")
            .or_else(|| val.get("workspace"))
            .and_then(Value::as_str)
            .unwrap_or(""),
    );
    let mut tool = sanitize_plain_text(
        val.get("tool_name").and_then(Value::as_str).unwrap_or(""),
        24,
    );
    if tool.is_empty() {
        tool = "tool".to_owned();
    }
    let summary = summarize_permission_text(&tool, &permission_primary_text(&val));
    Some(
        json!({
            "provider": provider,
            "eventKind": "PermissionRequest",
            "sessionId": session_id,
            "projectLabel": project,
            "toolName": tool,
            "summary": summary,
        })
        .to_string(),
    )
}

/// Executa o relé bloqueante do `PermissionRequest` e devolve sempre `0` (falha = sem decisão = diálogo normal).
fn run_permission_relay(provider: &str, raw_stdin: &str) -> i32 {
    let Some(body) = build_permission_request_json(provider, raw_stdin) else {
        return 0;
    };
    let Some(decision) = post_permission_loopback(&body).and_then(|d| ApprovalDecision::parse(&d))
    else {
        return 0;
    };
    if let Some(stdout) = render_permission_hook_stdout(provider, decision, PERMISSION_DENY_MESSAGE) {
        let mut out = std::io::stdout().lock();
        let _ = out.write_all(stdout.as_bytes());
        let _ = out.flush();
    }
    0
}

/// Envia o pedido ao Tokibi e espera (até [`PERMISSION_WAIT_MAX_SEC`]) o campo `decision` da resposta.
///
/// Qualquer falha (Tokibi fechado, sem segredo, sem deck, tempo esgotado, `decision: "none"`) devolve `None`.
fn post_permission_loopback(json_body: &str) -> Option<String> {
    let local_dir = resolve_tokibi_local_data_dir()?;
    let port: u16 = fs::read_to_string(local_dir.join(AI_HOOK_PORT_FILE))
        .unwrap_or_default()
        .trim()
        .parse()
        .unwrap_or(9475);
    let secret = fs::read_to_string(local_dir.join(AI_HOOK_SECRET_FILE))
        .map(|s| s.trim().to_owned())
        .ok()
        .filter(|s| !s.is_empty())?;
    let addr: SocketAddr = format!("127.0.0.1:{port}").parse().ok()?;
    let mut stream = TcpStream::connect_timeout(&addr, Duration::from_millis(250)).ok()?;
    let _ = stream.set_write_timeout(Some(Duration::from_millis(450)));
    let _ = stream.set_read_timeout(Some(Duration::from_secs(PERMISSION_WAIT_MAX_SEC + 4)));
    let req = format!(
        "POST {AI_PERMISSION_PATH} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nContent-Type: application/json\r\nX-Tokibi-Hook-Token: {secret}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        json_body.len(),
        json_body
    );
    // Não fechar a metade de escrita aqui: o servidor interpreta o socket fechado como "o CLI matou o hook
    // porque o usuário respondeu no terminal" e avisa o deck (`tcp_peer_closed` em webhook_server.rs).
    stream.write_all(req.as_bytes()).ok()?;
    let mut response = Vec::new();
    // Lê até o servidor fechar a conexão; o teto protege contra respostas inesperadas.
    let _ = stream.take(8_192).read_to_end(&mut response);
    let text = String::from_utf8_lossy(&response);
    let body = text.split("\r\n\r\n").nth(1)?;
    let parsed: Value = serde_json::from_str(body.trim()).ok()?;
    if parsed.get("ok").and_then(Value::as_bool) != Some(true) {
        return None;
    }
    parsed
        .get("decision")
        .and_then(Value::as_str)
        .map(str::to_owned)
}

/// Envia POST autenticado para `127.0.0.1:<porta>/api/ai/hook` em até `500 ms` sem depender de GUI ativa.
fn post_sanitized_hook_loopback(json_body: &str) -> Result<(), &'static str> {
    let local_dir = resolve_tokibi_local_data_dir().ok_or("local_data_dir_missing")?;
    let port_str = fs::read_to_string(local_dir.join(AI_HOOK_PORT_FILE)).unwrap_or_default();
    let port: u16 = port_str.trim().parse().unwrap_or(9475);
    let secret = fs::read_to_string(local_dir.join(AI_HOOK_SECRET_FILE))
        .map(|s| s.trim().to_owned())
        .map_err(|_| "hook_secret_missing")?;
    if secret.is_empty() {
        return Err("hook_secret_missing");
    }

    let addr: SocketAddr = format!("127.0.0.1:{port}")
        .parse()
        .map_err(|_| "invalid_loopback_addr")?;
    let mut stream = TcpStream::connect_timeout(&addr, Duration::from_millis(250))
        .map_err(|_| "tokibi_offline")?;
    let _ = stream.set_read_timeout(Some(Duration::from_millis(450)));
    let _ = stream.set_write_timeout(Some(Duration::from_millis(450)));

    let req = format!(
        "POST /api/ai/hook HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nContent-Type: application/json\r\nX-Tokibi-Hook-Token: {secret}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        json_body.len(),
        json_body
    );
    stream
        .write_all(req.as_bytes())
        .map_err(|_| "loopback_write_failed")?;
    let mut sink = [0u8; 256];
    let _ = stream.read(&mut sink);
    Ok(())
}

/// Consolida coleta local e CLI probes sem manter bloqueios longos na UI.
///
/// # Parâmetros
/// - `inner`: estado compartilhado do coletor de IA (entrada/saída).
/// - `cfg`: preferências correntes de provedores em `general.ai` (entrada).
/// - `manual_refresh`: `true` somente em atualização explícita acionada pelo usuário (entrada).
fn collect_and_store(
    inner: &Arc<AiTelemetryInner>,
    cfg: &GadgetsAiConfigV1,
    manual_refresh: bool,
) {
    let now_epoch = current_unix_epoch_sec();
    if let Ok(mut ts) = inner.last_local_scan_epoch.lock() {
        *ts = now_epoch;
    }

    let agy_local = scan_antigravity_local(now_epoch);
    let initial_hook_windows = inner
        .hook_windows_by_provider
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default();
    let last_agy_hook_epoch = initial_hook_windows
        .get("antigravity")
        .and_then(|(_, ep, wins)| (!wins.is_empty()).then_some(*ep));

    let (should_probe_cli, should_probe_agy, was_agy_unhealthy) = {
        let cli_guard = inner
            .cli_cache
            .lock()
            .map(|g| g.clone())
            .unwrap_or_default();
        let age = now_epoch.saturating_sub(cli_guard.probed_at_epoch);
        let general = cli_guard.probed_at_epoch == 0
            || (manual_refresh && age >= 5)
            || (!manual_refresh && age >= CLI_PROBE_TTL_SEC);
        let agy_decision = decide_antigravity_cli_probe(&AntigravityProbePolicyInput {
            antigravity_enabled: cfg.antigravity_enabled,
            manual_refresh,
            now_epoch,
            last_probe_epoch: cli_guard.antigravity_probed_at_epoch,
            cooldown_until_epoch: cli_guard.antigravity_cooldown_until_epoch,
            paused_until_manual_or_hook: cli_guard.antigravity_paused_until_manual_or_hook,
            last_hook_quota_epoch: last_agy_hook_epoch,
            has_cached_windows: cli_guard
                .antigravity_usage
                .as_ref()
                .is_some_and(|u| !u.windows.is_empty()),
            running_ide_or_cli: agy_local.running_ide || agy_local.running_cli,
        });
        let unhealthy = cli_guard.antigravity_consecutive_failures > 0
            || cli_guard.antigravity_paused_until_manual_or_hook;
        (general, agy_decision == AntigravityProbeDecision::Run, unhealthy)
    };

    if should_probe_cli || should_probe_agy {
        // Executa os probes CLI em paralelo para não somar timeouts sequenciais na inicialização do Hub.
        let (codex_rpc, claude_auth, agy_outcome, github) = thread::scope(|scope| {
            let codex_handle = (should_probe_cli && (cfg.codex_enabled || cfg.chatgpt_enabled))
                .then(|| scope.spawn(probe_codex_app_server));
            let claude_handle =
                (should_probe_cli && cfg.claude_enabled).then(|| scope.spawn(probe_claude_auth_status));
            let agy_handle =
                should_probe_agy.then(|| scope.spawn(|| probe_antigravity_cli_usage(now_epoch)));
            let gh_handle = (should_probe_cli && cfg.github_enabled)
                .then(|| scope.spawn(|| probe_github_via_gh_cli(now_epoch)));

            let codex_rpc = codex_handle.and_then(|h| h.join().ok().flatten());
            let claude_auth = claude_handle.and_then(|h| h.join().ok().flatten());
            let agy_outcome = agy_handle.and_then(|h| h.join().ok());
            let github = gh_handle.and_then(|h| h.join().ok());
            (codex_rpc, claude_auth, agy_outcome, github)
        });

        let mut pending_agy_log: Option<(LogSeverity, &'static str, Option<&'static str>, Option<u64>)> =
            None;
        if let Ok(mut guard) = inner.cli_cache.lock() {
            if should_probe_cli {
                guard.probed_at_epoch = now_epoch;
            }
            if codex_rpc.is_some() {
                guard.codex_rpc = codex_rpc;
            }
            if claude_auth.is_some() {
                guard.claude_auth = claude_auth;
            }
            if let Some(outcome) = agy_outcome {
                guard.antigravity_probed_at_epoch = now_epoch;
                match outcome {
                    AntigravityProbeOutcome::Success(probe, elapsed_ms) => {
                        guard.antigravity_usage = Some(probe);
                        guard.antigravity_consecutive_failures = 0;
                        guard.antigravity_cooldown_until_epoch = 0;
                        guard.antigravity_paused_until_manual_or_hook = false;
                        guard.antigravity_last_outcome = "ok";
                        if was_agy_unhealthy || manual_refresh {
                            pending_agy_log =
                                Some((LogSeverity::Info, "succeeded", None, Some(elapsed_ms)));
                        }
                    }
                    AntigravityProbeOutcome::TimeoutGuard { elapsed_ms } => {
                        guard.antigravity_consecutive_failures =
                            guard.antigravity_consecutive_failures.saturating_add(1);
                        guard.antigravity_cooldown_until_epoch = compute_antigravity_cooldown_until(
                            now_epoch,
                            guard.antigravity_consecutive_failures,
                        );
                        guard.antigravity_last_outcome = "timeout_guard";
                        pending_agy_log = Some((
                            LogSeverity::Warn,
                            "timed_out",
                            Some("antigravity_probe_timeout_guard"),
                            Some(elapsed_ms),
                        ));
                    }
                    AntigravityProbeOutcome::EmptyOrUnauthenticated { elapsed_ms } => {
                        guard.antigravity_consecutive_failures =
                            guard.antigravity_consecutive_failures.saturating_add(1);
                        guard.antigravity_cooldown_until_epoch = compute_antigravity_cooldown_until(
                            now_epoch,
                            guard.antigravity_consecutive_failures,
                        );
                        guard.antigravity_paused_until_manual_or_hook = true;
                        guard.antigravity_last_outcome = "empty_or_unauth";
                        pending_agy_log = Some((
                            LogSeverity::Warn,
                            "failed",
                            Some("antigravity_probe_unauthenticated_or_empty"),
                            Some(elapsed_ms),
                        ));
                    }
                    AntigravityProbeOutcome::ExecutableMissing => {
                        guard.antigravity_cooldown_until_epoch = now_epoch.saturating_add(300);
                        guard.antigravity_last_outcome = "missing_bin";
                    }
                }
            }
            if let Some(gh) = github {
                guard.github = Some(gh);
            }
        }
        if let Some((severity, outcome_lbl, error_code, duration_ms)) = pending_agy_log {
            let op_id = OperationalLogger::new_operation_id();
            let _ = inner.diagnostics.record(LogEvent {
                component: "ai_telemetry",
                event: "gadgets_hub.ai_probe.antigravity",
                severity,
                operation_id: &op_id,
                stage: "probe",
                outcome: outcome_lbl,
                error_code,
                provider_id: Some("antigravity"),
                platform_code: None,
                duration_ms,
            });
        }
    }

    let cli_snap = inner
        .cli_cache
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default();
    let hook_events_map = inner
        .hook_last_event_by_provider
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default();
    let hook_windows_map = inner
        .hook_windows_by_provider
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default();
    let hook_sessions_map = inner
        .hook_sessions
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default();

    let codex_local = scan_codex_sessions(now_epoch);
    let claude_local = scan_claude_sessions(now_epoch);

    let mut quotas = Vec::with_capacity(4);
    if cfg.claude_enabled {
        quotas.push(build_claude_quota_card(
            cli_snap.claude_auth.as_ref(),
            &claude_local,
            hook_windows_map.get("claude"),
            now_epoch,
        ));
    }
    if cfg.codex_enabled {
        quotas.push(build_codex_quota_card(
            cli_snap.codex_rpc.as_ref(),
            &codex_local,
            hook_windows_map.get("codex"),
        ));
    }
    if cfg.antigravity_enabled {
        quotas.push(build_antigravity_quota_card(
            &agy_local,
            cli_snap.antigravity_usage.as_ref(),
            hook_windows_map.get("antigravity"),
            cli_snap.antigravity_last_outcome,
        ));
    }
    if cfg.chatgpt_enabled {
        quotas.push(build_chatgpt_quota_card(cli_snap.codex_rpc.as_ref(), &codex_local));
    }
    let quotas = order_provider_quotas(quotas);

    let mut all_sessions = Vec::new();
    for entry in hook_sessions_map.values() {
        // Eventos ao vivo recentes têm prioridade sobre leitura passiva em arquivo quando estiverem dentro de 1h.
        if now_epoch.saturating_sub(entry.updated_at_epoch) <= 3_600 {
            all_sessions.push(GadgetsAiSessionItemV1 {
                id: if entry.session_id.is_empty() {
                    format!("{}-{}", entry.provider, entry.project_label)
                } else {
                    entry.session_id.clone()
                },
                provider: entry.provider.clone(),
                client_label: provider_display_name(&entry.provider).to_owned(),
                project_label: entry.project_label.clone(),
                model_label: if entry.model_label.is_empty() {
                    "Inativo".to_owned()
                } else {
                    entry.model_label.clone()
                },
                state: entry.state.clone(),
                state_label: entry.state_label.clone(),
                activity_kind: entry.activity_kind,
                updated_at_epoch: entry.updated_at_epoch,
                source_kind: "hook".to_owned(),
            });
        }
    }
    all_sessions.extend(agy_local.sessions);
    all_sessions.extend(codex_local.sessions);
    all_sessions.extend(claude_local.sessions);
    let sessions = normalize_ai_sessions(all_sessions);

    let working_count = sessions.iter().filter(|s| s.state == "working").count() as u32;
    let waiting_count = sessions.iter().filter(|s| s.state == "waiting").count() as u32;

    let github = if cfg.github_enabled {
        cli_snap.github.unwrap_or_else(|| GadgetsGithubSummaryV1 {
            status: "unavailable".to_owned(),
            status_note: "Consultando gh CLI...".to_owned(),
            ..Default::default()
        })
    } else {
        GadgetsGithubSummaryV1 {
            status: "disabled".to_owned(),
            status_note: "GitHub desligado em Geral, IA & Hooks".to_owned(),
            ..Default::default()
        }
    };

    let hooks = ["claude", "codex", "antigravity"]
        .iter()
        .filter_map(|prov| {
            let (_, path, masked, label) = resolve_provider_hook_target(prov).ok()?;
            Some(inspect_single_hook_status(
                prov,
                label,
                &path,
                &masked,
                hook_events_map.get(*prov).copied(),
            ))
        })
        .collect();

    let next_snap = AiTelemetrySnapshot {
        quotas,
        sessions,
        github,
        hooks,
        last_refresh_epoch: Some(now_epoch),
        working_count,
        waiting_count,
    };
    if let Ok(mut guard) = inner.cache.lock() {
        *guard = next_snap;
    }
}

/// Estado agregado da varredura local do Codex (`~/.codex`).
struct CodexScanResult {
    sessions: Vec<GadgetsAiSessionItemV1>,
    latest_telemetry: Option<ParsedCodexSession>,
    preferred_auth_chatgpt: bool,
}

/// Varre os JSONLs mais recentes em `~/.codex/sessions` sem copiar prompts ou caminhos integrais.
fn scan_codex_sessions(now_epoch: i64) -> CodexScanResult {
    let Some(home) = resolve_user_home_dir() else {
        return CodexScanResult {
            sessions: Vec::new(),
            latest_telemetry: None,
            preferred_auth_chatgpt: false,
        };
    };
    let codex_dir = home.join(".codex");
    let preferred_auth_chatgpt = fs::read_to_string(codex_dir.join("config.toml"))
        .map(|s| s.contains("preferred_auth_method") && s.contains("chatgpt"))
        .unwrap_or(false);

    let sessions_root = codex_dir.join("sessions");
    let files = collect_newest_files(&sessions_root, ".jsonl", 3, 12);
    let mut sessions = Vec::new();
    let mut latest_telemetry: Option<ParsedCodexSession> = None;

    for (path, mtime_epoch) in files {
        let Ok(excerpt) = read_head_and_tail_text(&path, 8_192, 262_144) else {
            continue;
        };
        let Some(parsed) = parse_codex_session_excerpt(&excerpt, mtime_epoch, now_epoch) else {
            continue;
        };
        let has_rich = !parsed.model.is_empty() || parsed.session_total_tokens > 0;
        let cur_rich = latest_telemetry
            .as_ref()
            .is_some_and(|cur| !cur.model.is_empty() || cur.session_total_tokens > 0);
        if latest_telemetry.is_none() || (has_rich && !cur_rich) {
            latest_telemetry = Some(parsed.clone());
        } else if has_rich == cur_rich
            && latest_telemetry
                .as_ref()
                .is_some_and(|cur| cur.primary_window.is_none() && parsed.primary_window.is_some())
        {
            latest_telemetry = Some(parsed.clone());
        }
        let stem = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("codex");
        let short_id = format!("codex-{}", &stem[stem.len().saturating_sub(10)..]);
        let model_lbl = if parsed.state == "idle" && parsed.model.is_empty() {
            "Inativo".to_owned()
        } else if parsed.model.is_empty() {
            "Inativo".to_owned()
        } else if parsed.reasoning_effort.is_empty() {
            parsed.model.clone()
        } else {
            format!("{} · {}", parsed.model, parsed.reasoning_effort)
        };
        let state_lbl = match parsed.state.as_str() {
            "working" => "Ativa",
            "waiting" => "Aguardando",
            _ => "Ociosa",
        };
        sessions.push(GadgetsAiSessionItemV1 {
            id: short_id,
            provider: "codex".to_owned(),
            client_label: "Codex".to_owned(),
            project_label: parsed.project_label.clone(),
            model_label: model_lbl,
            state: parsed.state,
            state_label: state_lbl.to_owned(),
            activity_kind: GadgetsAiActivityKindV1::Unknown,
            updated_at_epoch: parsed.last_event_epoch,
            source_kind: "session_log".to_owned(),
        });
    }

    CodexScanResult {
        sessions,
        latest_telemetry,
        preferred_auth_chatgpt,
    }
}

/// Estado agregado da varredura local do Claude Code (`~/.claude.json` + `projects`).
struct ClaudeScanResult {
    sessions: Vec<GadgetsAiSessionItemV1>,
    account_cache: ParsedClaudeAccountCache,
    has_recent_auth_error: bool,
    latest_model: String,
    latest_tokens: u64,
}

/// Varre transcrições recentes de `~/.claude/projects` e lê o registro seguro de `~/.claude.json`.
fn scan_claude_sessions(now_epoch: i64) -> ClaudeScanResult {
    let Some(home) = resolve_user_home_dir() else {
        return ClaudeScanResult {
            sessions: Vec::new(),
            account_cache: ParsedClaudeAccountCache::default(),
            has_recent_auth_error: false,
            latest_model: String::new(),
            latest_tokens: 0,
        };
    };

    let account_cache = read_optional_config_string(&home.join(".claude.json"), MAX_CLAUDE_ROOT_JSON_BYTES)
        .ok()
        .flatten()
        .map(|raw| parse_claude_account_cache(&raw))
        .unwrap_or_default();

    let projects_dir = home.join(".claude").join("projects");
    let files = collect_newest_files(&projects_dir, ".jsonl", 2, 6);
    let mut sessions = Vec::new();
    let mut has_recent_auth_error = false;
    let mut latest_model = String::new();
    let mut latest_tokens = 0u64;

    for (path, mtime_epoch) in files {
        let Ok(excerpt) = read_head_and_tail_text(&path, 8_192, 65_536) else {
            continue;
        };
        let Some(parsed) = parse_claude_session_excerpt(&excerpt, mtime_epoch, now_epoch) else {
            continue;
        };
        if parsed.api_error_code == "authentication_failed" {
            has_recent_auth_error = true;
        }
        if latest_model.is_empty() && !parsed.model.is_empty() {
            latest_model = parsed.model.clone();
            latest_tokens = parsed.total_tokens;
        }
        let stem = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("claude");
        let short_id = format!("claude-{}", &stem[..stem.len().min(10)]);
        let state_lbl = match parsed.state.as_str() {
            "working" => "Ativa",
            "waiting" => "Aguardando",
            "error" => "Sem login",
            _ => "Ociosa",
        };
        sessions.push(GadgetsAiSessionItemV1 {
            id: short_id,
            provider: "claude".to_owned(),
            client_label: "Claude Code".to_owned(),
            project_label: parsed.project_label,
            model_label: if parsed.model.is_empty() {
                "Inativo".to_owned()
            } else {
                parsed.model
            },
            state: parsed.state,
            state_label: state_lbl.to_owned(),
            activity_kind: GadgetsAiActivityKindV1::Unknown,
            updated_at_epoch: parsed.last_event_epoch,
            source_kind: "session_log".to_owned(),
        });
    }

    ClaudeScanResult {
        sessions,
        account_cache,
        has_recent_auth_error,
        latest_model,
        latest_tokens,
    }
}

struct AntigravityLocalScan {
    sessions: Vec<GadgetsAiSessionItemV1>,
    running_ide: bool,
    running_cli: bool,
    model_hint: String,
    latest_epoch: Option<i64>,
}

/// Coleta presença de sessões do Antigravity via timestamps de conversas e estado oficial sem consultar portas internas.
fn scan_antigravity_local(now_epoch: i64) -> AntigravityLocalScan {
    let Some(home) = resolve_user_home_dir() else {
        return AntigravityLocalScan {
            sessions: Vec::new(),
            running_ide: false,
            running_cli: false,
            model_hint: String::new(),
            latest_epoch: None,
        };
    };
    let agy_dir = home.join(".gemini").join("antigravity");
    let model_hint = read_antigravity_selected_model(&agy_dir.join("antigravity_state.pbtxt"));
    let (running_ide, running_cli) = detect_antigravity_processes();
    let dbs = collect_newest_files(&agy_dir.join("conversations"), ".db", 0, 3);
    let mut sessions = Vec::new();
    let mut latest_epoch = None;

    for (idx, (path, mtime_epoch)) in dbs.into_iter().enumerate() {
        if idx == 0 {
            latest_epoch = Some(mtime_epoch);
        }
        let active = idx == 0
            && (running_ide || running_cli)
            && now_epoch.saturating_sub(mtime_epoch) <= ACTIVE_TURN_TIMEOUT_SEC;
        let stem = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("agy");
        let state = if active { "working" } else { "idle" };
        sessions.push(GadgetsAiSessionItemV1 {
            id: format!("agy-{}", &stem[..stem.len().min(10)]),
            provider: "antigravity".to_owned(),
            client_label: "Antigravity".to_owned(),
            project_label: "Antigravity".to_owned(),
            model_label: if model_hint.is_empty() {
                "Antigravity IDE".to_owned()
            } else {
                model_hint.clone()
            },
            state: state.to_owned(),
            state_label: if active {
                "Ativa".to_owned()
            } else {
                "Ociosa".to_owned()
            },
            activity_kind: GadgetsAiActivityKindV1::Unknown,
            updated_at_epoch: mtime_epoch,
            source_kind: "local_state".to_owned(),
        });
    }

    AntigravityLocalScan {
        sessions,
        running_ide,
        running_cli,
        model_hint,
        latest_epoch,
    }
}

/// Constrói o cartão `Codex` combinando janela exata do `codex app-server` com detalhes de tokens do JSONL local.
fn build_codex_quota_card(
    rpc: Option<&CodexAppServerProbe>,
    local: &CodexScanResult,
    hook_override: Option<&(String, i64, Vec<GadgetsAiQuotaWindowV1>)>,
) -> GadgetsAiProviderQuotaV1 {
    let tel = local.latest_telemetry.as_ref();
    let mut windows = Vec::new();
    if let Some(r) = rpc {
        if let Some(p) = r.primary.clone() {
            windows.push(p);
        }
        if let Some(s) = r.secondary.clone() {
            windows.push(s);
        }
    }
    if windows.is_empty() {
        if let Some(t) = tel {
            if let Some(p) = t.primary_window.clone() {
                windows.push(p);
            }
            if let Some(s) = t.secondary_window.clone() {
                windows.push(s);
            }
        }
    }
    if windows.is_empty() {
        if let Some((_, _, hw)) = hook_override {
            windows = hw.clone();
        }
    }

    let plan_label = rpc
        .map(|r| r.plan_label.clone())
        .filter(|p| !p.is_empty())
        .or_else(|| tel.map(|t| t.plan_type.clone()).filter(|p| !p.is_empty()))
        .unwrap_or_default();
    let auth_badge = if rpc.is_some_and(|r| r.auth_mode == "chatgpt") || local.preferred_auth_chatgpt {
        "ChatGPT".to_owned()
    } else {
        String::new()
    };

    let (status, status_note) = if !windows.is_empty() {
        ("ready".to_owned(), String::new())
    } else if rpc.is_some_and(|r| r.needs_auth) {
        (
            "needs_auth".to_owned(),
            "Abra o Codex neste PC e entre na sua conta".to_owned(),
        )
    } else {
        (
            "unavailable".to_owned(),
            "O Codex ainda não informou os limites. Use-o uma vez neste PC".to_owned(),
        )
    };

    GadgetsAiProviderQuotaV1 {
        provider: "codex".to_owned(),
        title: "Codex".to_owned(),
        plan_label,
        auth_badge,
        status,
        status_note,
        updated_at_epoch: tel.map(|t| t.last_event_epoch).filter(|v| *v > 0),
        last_model: tel.map(|t| t.model.clone()).unwrap_or_default(),
        last_effort: tel.map(|t| t.reasoning_effort.clone()).unwrap_or_default(),
        session_total_tokens: tel.map(|t| t.session_total_tokens).unwrap_or(0),
        input_tokens: tel.map(|t| t.input_tokens).unwrap_or(0),
        output_tokens: tel.map(|t| t.output_tokens).unwrap_or(0),
        cached_tokens: tel.map(|t| t.cached_tokens).unwrap_or(0),
        reasoning_tokens: tel.map(|t| t.reasoning_tokens).unwrap_or(0),
        context_used_tokens: tel.map(|t| t.context_used_tokens).unwrap_or(0),
        context_window_tokens: tel.map(|t| t.context_window_tokens).unwrap_or(0),
        credits_label: rpc
            .map(|r| r.credits_label.clone())
            .filter(|c| !c.is_empty())
            .or_else(|| tel.map(|t| t.credits_label.clone()))
            .unwrap_or_default(),
        windows,
    }
}

/// Constrói o cartão `Claude` refletindo honestamente ausência de login quando `claude auth status` reportar desconectado.
fn build_claude_quota_card(
    auth: Option<&ClaudeAuthProbe>,
    local: &ClaudeScanResult,
    hook_override: Option<&(String, i64, Vec<GadgetsAiQuotaWindowV1>)>,
    now_epoch: i64,
) -> GadgetsAiProviderQuotaV1 {
    let mut windows = local.account_cache.windows.clone();
    let mut updated = local.account_cache.fetched_at_epoch;
    let mut plan_label = auth
        .map(|a| a.plan_label.clone())
        .filter(|p| !p.is_empty())
        .or_else(|| {
            if local.account_cache.plan_label.is_empty() {
                None
            } else {
                Some(local.account_cache.plan_label.clone())
            }
        })
        .unwrap_or_default();

    if let Some((h_plan, h_ep, h_win)) = hook_override {
        if !h_win.is_empty() {
            windows = h_win.clone();
            updated = Some(*h_ep);
        }
        if plan_label.is_empty() && !h_plan.is_empty() {
            plan_label = h_plan.clone();
        }
    }

    let logged_out = auth.is_some_and(|a| !a.logged_in)
        || (auth.is_none() && !local.account_cache.account_uuid_present && local.has_recent_auth_error);

    let (status, status_note) = if logged_out {
        (
            "needs_auth".to_owned(),
            "Entre na sua conta pelo botão de Conexões, no Painel do PC".to_owned(),
        )
    } else if !windows.is_empty() {
        let is_stale = updated.is_some_and(|ep| now_epoch.saturating_sub(ep) > 600);
        if is_stale {
            (
                "stale".to_owned(),
                "Mostrando último registro salvo no Claude Code (desatualizado)".to_owned(),
            )
        } else {
            ("ready".to_owned(), String::new())
        }
    } else if auth.is_some_and(|a| a.logged_in) {
        (
            "unavailable".to_owned(),
            "O Claude Code ainda não informou os limites. Use o botão de Conexões, no Painel do PC"
                .to_owned(),
        )
    } else {
        (
            "needs_auth".to_owned(),
            "Falta ligar o Claude Code, pelo botão de Conexões, no Painel do PC".to_owned(),
        )
    };

    GadgetsAiProviderQuotaV1 {
        provider: "claude".to_owned(),
        title: "Claude".to_owned(),
        plan_label,
        auth_badge: auth
            .filter(|a| a.logged_in && !a.auth_method.is_empty())
            .map(|a| a.auth_method.clone())
            .unwrap_or_default(),
        status,
        status_note,
        updated_at_epoch: updated,
        last_model: local.latest_model.clone(),
        last_effort: String::new(),
        session_total_tokens: local.latest_tokens,
        input_tokens: 0,
        output_tokens: 0,
        cached_tokens: 0,
        reasoning_tokens: 0,
        context_used_tokens: 0,
        context_window_tokens: 0,
        credits_label: String::new(),
        windows,
    }
}

/// Constrói o cartão `Antigravity` combinando `statusLine` opt-in, `agy -p /usage` oficial e presença local sem inventar percentuais.
///
/// # Parâmetros
/// - `local`: estado passivo local (`antigravity_state.pbtxt`, DBs e processos Windows, entrada).
/// - `cli_probe`: última leitura de `agy -p "/usage" --output-format json` em cache (entrada).
/// - `hook_override`: buckets opcionais recebidos diretamente via `--agent-statusline` (entrada).
/// - `last_probe_outcome`: último estado curto do probe (`""`, `"ok"`, `"statusline"`, `"timeout_guard"`, `"empty_or_unauth"`, `"missing_bin"`, entrada).
fn build_antigravity_quota_card(
    local: &AntigravityLocalScan,
    cli_probe: Option<&AntigravityUsageProbe>,
    hook_override: Option<&(String, i64, Vec<GadgetsAiQuotaWindowV1>)>,
    last_probe_outcome: &str,
) -> GadgetsAiProviderQuotaV1 {
    let mut auth_badge = String::new();
    let (plan_label, updated_at_epoch, windows) = match hook_override {
        Some((pl, ep, win)) if !win.is_empty() => {
            auth_badge = "StatusLine".to_owned();
            (pl.clone(), Some(*ep), win.clone())
        }
        _ => match cli_probe {
            Some(cp) if !cp.windows.is_empty() => {
                auth_badge = "agy CLI".to_owned();
                (
                    String::new(),
                    Some(
                        local
                            .latest_epoch
                            .unwrap_or(cp.probed_at_epoch)
                            .max(cp.probed_at_epoch),
                    ),
                    cp.windows.clone(),
                )
            }
            _ => (String::new(), local.latest_epoch, Vec::new()),
        },
    };

    if auth_badge.is_empty() && local.running_ide {
        auth_badge = "IDE Local".to_owned();
    }

    let (status, status_note) = if !windows.is_empty() {
        ("ready".to_owned(), String::new())
    } else if last_probe_outcome == "empty_or_unauth" {
        (
            "needs_auth".to_owned(),
            "Entre na sua conta no Antigravity e clique em Atualizar, em IA & Hooks"
                .to_owned(),
        )
    } else if last_probe_outcome == "timeout_guard" {
        (
            "unavailable".to_owned(),
            "Consulta automática pausada (keyring >8s; proteção anti-OAuth no navegador)"
                .to_owned(),
        )
    } else if local.running_ide || local.running_cli {
        (
            "unavailable".to_owned(),
            "O Antigravity está aberto, mas ainda não informou os limites".to_owned(),
        )
    } else {
        (
            "unavailable".to_owned(),
            "Abra o Antigravity neste PC para ler os limites".to_owned(),
        )
    };

    GadgetsAiProviderQuotaV1 {
        provider: "antigravity".to_owned(),
        title: "Antigravity".to_owned(),
        plan_label,
        auth_badge,
        status,
        status_note,
        updated_at_epoch,
        last_model: local.model_hint.clone(),
        windows,
        ..Default::default()
    }
}

/// Constrói o cartão `ChatGPT` refletindo o vínculo real ChatGPT OAuth quando ativo no Codex.
fn build_chatgpt_quota_card(
    codex_rpc: Option<&CodexAppServerProbe>,
    codex_local: &CodexScanResult,
) -> GadgetsAiProviderQuotaV1 {
    let tel = codex_local.latest_telemetry.as_ref();
    let chatgpt_linked = codex_rpc.is_some_and(|r| r.connected && r.auth_mode == "chatgpt")
        || codex_local.preferred_auth_chatgpt;

    if chatgpt_linked {
        let mut windows = Vec::new();
        if let Some(r) = codex_rpc {
            if let Some(p) = r.primary.clone() {
                windows.push(p);
            }
            if let Some(s) = r.secondary.clone() {
                windows.push(s);
            }
        }
        if windows.is_empty() {
            if let Some(t) = tel {
                if let Some(p) = t.primary_window.clone() {
                    windows.push(p);
                }
                if let Some(s) = t.secondary_window.clone() {
                    windows.push(s);
                }
            }
        }
        let plan_label = codex_rpc
            .map(|r| r.plan_label.clone())
            .filter(|p| !p.is_empty())
            .or_else(|| tel.map(|t| t.plan_type.clone()).filter(|p| !p.is_empty()))
            .unwrap_or_else(|| "Plus".to_owned());
        return GadgetsAiProviderQuotaV1 {
            provider: "chatgpt".to_owned(),
            title: "ChatGPT".to_owned(),
            plan_label,
            auth_badge: "Codex OAuth".to_owned(),
            status: if windows.is_empty() {
                "unavailable".to_owned()
            } else {
                "ready".to_owned()
            },
            status_note: "Conta ChatGPT vinculada ao Codex CLI".to_owned(),
            updated_at_epoch: tel.map(|t| t.last_event_epoch).filter(|v| *v > 0),
            windows,
            ..Default::default()
        };
    }

    GadgetsAiProviderQuotaV1 {
        provider: "chatgpt".to_owned(),
        title: "ChatGPT".to_owned(),
        plan_label: String::new(),
        auth_badge: String::new(),
        status: "needs_auth".to_owned(),
        status_note: "Entre no Codex com a sua conta do ChatGPT"
            .to_owned(),
        ..Default::default()
    }
}

/// Consulta `codex app-server` por JSON-RPC stdio sem iniciar turno (`initialize` + `account/rateLimits/read` + `account/read`).
fn probe_codex_app_server() -> Option<CodexAppServerProbe> {
    let exe = resolve_codex_executable()?;
    let mut cmd = Command::new(exe);
    cmd.arg("app-server")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = cmd.spawn().ok()?;
    let mut stdin = child.stdin.take()?;
    let stdout = child.stdout.take()?;

    let req1 = r#"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"clientInfo":{"name":"tokibi-hub","version":"0.1.5"},"capabilities":{}}}"#;
    let notif = r#"{"jsonrpc":"2.0","method":"notifications/initialized","params":{}}"#;
    let req2 = r#"{"jsonrpc":"2.0","id":2,"method":"account/rateLimits/read","params":{}}"#;
    let req3 = r#"{"jsonrpc":"2.0","id":3,"method":"account/read","params":{}}"#;

    if writeln!(stdin, "{req1}\n{notif}\n{req2}\n{req3}").is_err() {
        let _ = child.kill();
        let _ = child.wait();
        return None;
    }
    let _ = stdin.flush();

    let (tx, rx) = mpsc::channel::<String>();
    thread::spawn(move || {
        let reader = BufReader::new(stdout);
        for line in reader.lines().take(12).flatten() {
            if tx.send(line).is_err() {
                break;
            }
        }
    });

    let mut rate_res: Option<Value> = None;
    let mut acct_res: Option<Value> = None;
    let deadline = std::time::Instant::now() + Duration::from_millis(2_500);
    // Lê respostas JSON-RPC com prazo fechado e coleta id=2 (`rateLimits`) e id=3 (`account`).
    while std::time::Instant::now() < deadline && (rate_res.is_none() || acct_res.is_none()) {
        let rem = deadline.saturating_duration_since(std::time::Instant::now());
        match rx.recv_timeout(rem.min(Duration::from_millis(600))) {
            Ok(line) => {
                if let Ok(v) = serde_json::from_str::<Value>(&line) {
                    match v.get("id").and_then(Value::as_i64) {
                        Some(2) => rate_res = v.get("result").cloned(),
                        Some(3) => acct_res = v.get("result").cloned(),
                        _ => {}
                    }
                }
            }
            Err(_) => break,
        }
    }

    let _ = child.kill();
    let _ = child.wait();

    let mut probe = CodexAppServerProbe::default();
    if let Some(rl_root) = rate_res.and_then(|v| v.get("rateLimits").cloned()) {
        probe.connected = true;
        if let Some(pt) = rl_root.get("planType").and_then(Value::as_str) {
            probe.plan_label = normalize_plan_label(pt);
        }
        if let Some(cr) = rl_root.get("credits") {
            probe.credits_label = format_codex_credits_label(cr);
        }
        if let Some(pri) = rl_root.get("primary") {
            if let Some(up) = pri.get("usedPercent").and_then(Value::as_f64) {
                let mins = pri
                    .get("windowDurationMins")
                    .and_then(Value::as_u64)
                    .unwrap_or(300) as u32;
                let res = pri.get("resetsAt").and_then(Value::as_i64);
                probe.primary = Some(make_quota_window("5h", "5 horas", up, res, mins));
            }
        }
        if let Some(sec) = rl_root.get("secondary") {
            if let Some(up) = sec.get("usedPercent").and_then(Value::as_f64) {
                let mins = sec
                    .get("windowDurationMins")
                    .and_then(Value::as_u64)
                    .unwrap_or(10_080) as u32;
                let res = sec.get("resetsAt").and_then(Value::as_i64);
                probe.secondary = Some(make_quota_window("weekly", "Semanal", up, res, mins));
            }
        }
    }
    if let Some(acct_obj) = acct_res {
        let acct = acct_obj.get("account").unwrap_or(&acct_obj);
        if let Some(kind) = acct.get("type").and_then(Value::as_str) {
            probe.auth_mode = kind.trim().to_ascii_lowercase();
            probe.connected = true;
        }
        if acct.is_null() && !probe.connected {
            probe.needs_auth = true;
        }
        if probe.plan_label.is_empty() {
            if let Some(pt) = acct.get("planType").and_then(Value::as_str) {
                probe.plan_label = normalize_plan_label(pt);
            }
        }
    }

    if probe.connected || probe.needs_auth {
        Some(probe)
    } else {
        None
    }
}

/// Consulta `agy.exe -p "/usage" --output-format json` em pasta temporária sem auto-update e
/// com teto rígido de `8,0 s` (`ANTIGRAVITY_PROBE_TIMEOUT_MS`), encerrando antes do fallback de `10 s`
/// em que o `agy` abre o fluxo OAuth interativo no navegador.
///
/// # Parâmetros
/// - `now_epoch`: instante UTC atual em segundos UNIX usado para carimbar o probe (entrada).
///
/// # Retorno
/// `AntigravityProbeOutcome` distinguindo leitura válida, binário ausente, corte preventivo e resposta sem sessão.
fn probe_antigravity_cli_usage(now_epoch: i64) -> AntigravityProbeOutcome {
    let Some(exe) = resolve_agy_executable() else {
        return AntigravityProbeOutcome::ExecutableMissing;
    };
    let started = Instant::now();
    let mut cmd = Command::new(exe);
    cmd.args(["-p", "/usage", "--output-format", "json"])
        .current_dir(std::env::temp_dir())
        .env("AGY_CLI_DISABLE_AUTO_UPDATE", "true")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let Ok(mut child) = cmd.spawn() else {
        return AntigravityProbeOutcome::EmptyOrUnauthenticated {
            elapsed_ms: started.elapsed().as_millis() as u64,
        };
    };
    let Some(stdout) = child.stdout.take() else {
        let _ = child.kill();
        let _ = child.wait();
        return AntigravityProbeOutcome::EmptyOrUnauthenticated {
            elapsed_ms: started.elapsed().as_millis() as u64,
        };
    };
    let (tx, rx) = mpsc::channel::<Vec<u8>>();
    thread::spawn(move || {
        let mut buf = Vec::new();
        let _ = stdout.take(131_072).read_to_end(&mut buf);
        let _ = tx.send(buf);
    });

    let raw = match rx.recv_timeout(Duration::from_millis(ANTIGRAVITY_PROBE_TIMEOUT_MS)) {
        Ok(bytes) => {
            let _ = child.wait();
            bytes
        }
        Err(_) => {
            let _ = child.kill();
            let _ = child.wait();
            return AntigravityProbeOutcome::TimeoutGuard {
                elapsed_ms: started.elapsed().as_millis() as u64,
            };
        }
    };
    let elapsed_ms = started.elapsed().as_millis() as u64;
    let windows = parse_antigravity_usage_json(&raw);
    if windows.is_empty() {
        return AntigravityProbeOutcome::EmptyOrUnauthenticated { elapsed_ms };
    }
    AntigravityProbeOutcome::Success(
        AntigravityUsageProbe {
            windows,
            probed_at_epoch: now_epoch,
        },
        elapsed_ms,
    )
}

/// Converte um bucket JSON individual do Antigravity (`agy -p "/usage"` ou `statusLine`) em janela padronizada.
///
/// # Parâmetros
/// - `bid_raw`: identificador do bucket (ex.: `"gemini-5h"`, `"gemini-weekly"`, `"3p-5h"`, entrada).
/// - `family_hint`: família sugerida pelo nome do grupo quando o `id` não identifica o provedor (entrada).
/// - `bucket`: objeto JSON contendo `remaining_fraction` / `remainingFraction` e `reset_time` (entrada).
///
/// # Retorno
/// `Some(GadgetsAiQuotaWindowV1)` quando há fração válida finita; `None` caso contrário.
fn make_antigravity_quota_window(
    bid_raw: &str,
    family_hint: &str,
    bucket: &Value,
) -> Option<GadgetsAiQuotaWindowV1> {
    let rem_frac = bucket
        .get("remaining_fraction")
        .or_else(|| bucket.get("remainingFraction"))
        .and_then(Value::as_f64)
        .filter(|v| v.is_finite())?;
    let bid = bid_raw.trim().to_ascii_lowercase();
    let win_raw = bucket
        .get("window")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_ascii_lowercase();
    let is_weekly = win_raw == "weekly" || bid.ends_with("-weekly");
    let dur_mins = if is_weekly { 10_080 } else { 300 };
    let win_prefix = if is_weekly { "Semanal" } else { "5h" };
    let fam = if bid.contains("gemini") {
        "Gemini"
    } else if bid.contains("3p") || bid.contains("claude") || bid.contains("gpt") {
        "Claude/GPT"
    } else {
        family_hint
    };
    let label = format!("{win_prefix} {fam}");
    let used_pct = (1.0 - rem_frac.clamp(0.0, 1.0)) * 100.0;
    let reset_ep = bucket
        .get("reset_time")
        .or_else(|| bucket.get("resetTime"))
        .and_then(|v| {
            v.as_i64()
                .or_else(|| v.as_str().and_then(parse_rfc3339_utc_epoch))
        });
    let wid = if bid.is_empty() {
        format!("{fam}-{win_prefix}")
    } else {
        bid
    };
    Some(make_quota_window(&wid, &label, used_pct, reset_ep, dur_mins))
}

/// Ordena e limita até 4 janelas Antigravity mantendo Gemini antes de Claude/GPT e `5h` antes de `Semanal`.
fn sort_and_cap_antigravity_windows(windows: &mut Vec<GadgetsAiQuotaWindowV1>) {
    let order_key = |id: &str| match id {
        "gemini-5h" => 0usize,
        "gemini-weekly" => 1,
        "3p-5h" => 2,
        "3p-weekly" => 3,
        _ => 4,
    };
    windows.sort_by_key(|w| order_key(&w.id));
    windows.truncate(4);
}

/// Converte mapa `quota` enviado pelo hook `statusLine` oficial do `agy` CLI (`{"gemini-5h": {...}}`).
fn parse_antigravity_quota_map(quota_obj: &Map<String, Value>) -> Vec<GadgetsAiQuotaWindowV1> {
    let mut windows = Vec::with_capacity(4);
    for (bid, bucket) in quota_obj {
        if let Some(win) = make_antigravity_quota_window(bid, "Modelo", bucket) {
            windows.push(win);
        }
    }
    sort_and_cap_antigravity_windows(&mut windows);
    windows
}

/// Converte resposta JSON de `agy -p "/usage" --output-format json` (ou `groups[]` de statusLine) em até 4 janelas PT-BR.
///
/// # Parâmetros
/// - `raw_json`: saída UTF-8 JSON oficial do `agy` CLI (entrada).
///
/// # Retorno
/// Lista ordenada (`5h Gemini`, `Semanal Gemini`, `5h Claude/GPT`, `Semanal Claude/GPT`) sem dados inventados.
pub fn parse_antigravity_usage_json(raw_json: &[u8]) -> Vec<GadgetsAiQuotaWindowV1> {
    let Ok(root) = serde_json::from_slice::<Value>(raw_json) else {
        return Vec::new();
    };
    let groups_opt = root
        .get("command")
        .and_then(|c| c.get("data"))
        .and_then(|d| d.get("groups"))
        .or_else(|| root.get("groups"))
        .and_then(Value::as_array);
    let Some(groups) = groups_opt else {
        return Vec::new();
    };

    let mut windows = Vec::with_capacity(4);
    // Extrai cada bucket dos grupos Gemini e Claude/GPT mantendo rótulo e duração corretos.
    for grp in groups {
        let gname = grp
            .get("name")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_ascii_lowercase();
        let family_label = if gname.contains("gemini") {
            "Gemini"
        } else if gname.contains("claude") || gname.contains("gpt") || gname.contains("3p") {
            "Claude/GPT"
        } else {
            "Modelo"
        };
        let Some(buckets) = grp.get("buckets").and_then(Value::as_array) else {
            continue;
        };
        for b in buckets {
            let bid = b.get("id").and_then(Value::as_str).unwrap_or("");
            if let Some(win) = make_antigravity_quota_window(bid, family_label, b) {
                windows.push(win);
            }
        }
    }

    sort_and_cap_antigravity_windows(&mut windows);
    windows
}

/// Consulta `claude auth status` no binário nativo (ou wrapper `.cmd`) do Claude Code sem gravar tokens.
fn probe_claude_auth_status() -> Option<ClaudeAuthProbe> {
    let exe = resolve_claude_executable()?;
    let is_cmd = exe
        .extension()
        .and_then(|s| s.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case("cmd"));
    let mut cmd = if is_cmd {
        let mut c = Command::new("cmd.exe");
        c.args(["/d", "/s", "/c"])
            .arg(exe.as_os_str())
            .args(["auth", "status"]);
        c
    } else {
        let mut c = Command::new(exe);
        c.args(["auth", "status"]);
        c
    };
    cmd.stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let out = cmd.output().ok()?;
    let txt = String::from_utf8_lossy(&out.stdout);
    let val: Value = serde_json::from_str(txt.trim()).ok()?;
    let logged_in = val.get("loggedIn").and_then(Value::as_bool).unwrap_or(false);
    let auth_method = sanitize_plain_text(
        val.get("authMethod").and_then(Value::as_str).unwrap_or(""),
        24,
    );
    let plan_raw = val
        .get("subscriptionType")
        .or_else(|| val.get("plan"))
        .and_then(Value::as_str)
        .unwrap_or("");
    Some(ClaudeAuthProbe {
        logged_in,
        auth_method,
        plan_label: normalize_plan_label(plan_raw),
    })
}

/// Consulta `@usuario`, notificações não lidas, revisões pedidas e PRs com CI via `gh.exe`.
fn probe_github_via_gh_cli(now_epoch: i64) -> GadgetsGithubSummaryV1 {
    let Some(gh) = resolve_gh_executable() else {
        return GadgetsGithubSummaryV1 {
            status: "unavailable".to_owned(),
            status_note: "Programa do GitHub não encontrado. Ligue em Conexões, no Painel do PC".to_owned(),
            ..Default::default()
        };
    };

    let gql_query = r#"query { viewer { login } rev: search(query: "is:pr is:open review-requested:@me", type: ISSUE, first: 20) { issueCount nodes { ... on PullRequest { number title repository { name } } } } mine: search(query: "is:pr is:open author:@me", type: ISSUE, first: 20) { issueCount nodes { ... on PullRequest { number title repository { name } statusCheckRollup { state } } } } }"#;
    let mut cmd = Command::new(&gh);
    cmd.args(["api", "graphql", "-f", &format!("query={gql_query}")])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let out = match cmd.output() {
        Ok(o) => o,
        Err(_) => {
            return GadgetsGithubSummaryV1 {
                status: "unavailable".to_owned(),
                status_note: "Falha ao executar gh.exe".to_owned(),
                ..Default::default()
            };
        }
    };

    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr).to_ascii_lowercase();
        if stderr.contains("auth login") || stderr.contains("not logged") || stderr.contains("401") {
            return GadgetsGithubSummaryV1 {
                status: "needs_auth".to_owned(),
                status_note: "Falta ligar a conta do GitHub em Conexões, no Painel do PC".to_owned(),
                ..Default::default()
            };
        }
        return GadgetsGithubSummaryV1 {
            status: "unavailable".to_owned(),
            status_note: "GitHub CLI sem resposta no momento".to_owned(),
            ..Default::default()
        };
    }

    let Ok(mut summary) = parse_github_graphql_response(&out.stdout, now_epoch) else {
        return GadgetsGithubSummaryV1 {
            status: "unavailable".to_owned(),
            status_note: "Resposta inválida do GitHub GraphQL".to_owned(),
            ..Default::default()
        };
    };

    // Busca contagem numérica simples de notificações não lidas sem reter conteúdo de mensagens.
    let mut ncmd = Command::new(&gh);
    ncmd.args(["api", "notifications?participating=false"])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(windows)]
    ncmd.creation_flags(CREATE_NO_WINDOW);
    if let Ok(nout) = ncmd.output() {
        if nout.status.success() {
            if let Ok(Value::Array(items)) = serde_json::from_slice::<Value>(&nout.stdout) {
                summary.unread_notifications = items.len().min(999) as u32;
            }
        }
    }

    summary
}

/// Converte a resposta GraphQL do `gh api graphql` em `GadgetsGithubSummaryV1` sanitizado.
///
/// # Parâmetros
/// - `raw_json`: saída UTF-8 JSON retornada pelo `gh api graphql` (entrada).
/// - `now_epoch`: instante UNIX atual registrado como hora da consulta (entrada).
///
/// # Retorno
/// `Ok(GadgetsGithubSummaryV1)` pronto para visualização no card `GITHUB` e regras `review-requested` / `ci-failed`.
pub fn parse_github_graphql_response(
    raw_json: &[u8],
    now_epoch: i64,
) -> Result<GadgetsGithubSummaryV1, &'static str> {
    let root: Value = serde_json::from_slice(raw_json).map_err(|_| "github_json_invalid")?;
    let data = root.get("data").unwrap_or(&root);
    let handle = sanitize_plain_text(
        data.get("viewer")
            .and_then(|v| v.get("login"))
            .and_then(Value::as_str)
            .unwrap_or(""),
        40,
    );
    if handle.is_empty() {
        return Err("github_handle_missing");
    }

    let rev_obj = data.get("rev").unwrap_or(&Value::Null);
    let rev_count = rev_obj
        .get("issueCount")
        .and_then(Value::as_u64)
        .unwrap_or(0) as u32;
    let review_requests = parse_github_pr_nodes(rev_obj.get("nodes"));

    let mine_obj = data.get("mine").unwrap_or(&Value::Null);
    let open_prs_count = mine_obj
        .get("issueCount")
        .and_then(Value::as_u64)
        .unwrap_or(0) as u32;
    let my_prs = parse_github_pr_nodes(mine_obj.get("nodes"));

    Ok(GadgetsGithubSummaryV1 {
        status: "ready".to_owned(),
        handle,
        unread_notifications: 0,
        review_requested_count: rev_count,
        open_prs_count,
        review_requests,
        my_prs,
        status_note: String::new(),
        updated_at_epoch: Some(now_epoch),
    })
}

/// Itens guardados de cada lista do GitHub. Há folga para o cartão que mostra só alguns repositórios.
const MAX_GITHUB_PULLS: usize = 20;

fn parse_github_pr_nodes(nodes: Option<&Value>) -> Vec<GadgetsGithubPrItemV1> {
    let Some(arr) = nodes.and_then(Value::as_array) else {
        return Vec::new();
    };
    let mut out = Vec::with_capacity(arr.len().min(MAX_GITHUB_PULLS));
    for item in arr.iter().take(MAX_GITHUB_PULLS) {
        let Some(num) = item.get("number").and_then(Value::as_u64) else {
            continue;
        };
        let repo = sanitize_plain_text(
            item.get("repository")
                .and_then(|r| r.get("name"))
                .and_then(Value::as_str)
                .unwrap_or("repo"),
            40,
        );
        let title = sanitize_plain_text(
            item.get("title").and_then(Value::as_str).unwrap_or("Pull Request"),
            72,
        );
        let rollup_state = item
            .get("statusCheckRollup")
            .and_then(|s| s.get("state"))
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_ascii_uppercase();
        let (ci_state, ci_label) = match rollup_state.as_str() {
            "SUCCESS" => ("passing", "CI OK"),
            "FAILURE" | "ERROR" => ("failing", "Falhou"),
            "PENDING" | "EXPECTED" => ("pending", "Rodando"),
            _ => ("unknown", ""),
        };
        out.push(GadgetsGithubPrItemV1 {
            repo,
            number: num.min(u32::MAX as u64) as u32,
            title,
            ci_state: ci_state.to_owned(),
            ci_label: ci_label.to_owned(),
        });
    }
    out
}

/// Analisa recorte textual (`cabeçalho + cauda`) de um `.jsonl` do Codex sem reter prompts ou respostas.
///
/// # Parâmetros
/// - `content`: conteúdo concatenado do início e fim do arquivo JSONL (entrada).
/// - `mtime_epoch`: hora de modificação do arquivo em segundos como fallback (entrada).
/// - `now_epoch`: instante UNIX atual em segundos (entrada).
pub fn parse_codex_session_excerpt(
    content: &str,
    mtime_epoch: i64,
    now_epoch: i64,
) -> Option<ParsedCodexSession> {
    let mut parsed = ParsedCodexSession::default();
    let mut seen_any = false;
    let mut last_phase = "";

    // Varre apenas campos estruturais permitidos descartando prompts e saídas completas de ferramentas.
    for raw_line in content.lines() {
        let line = raw_line.trim();
        if line.is_empty() || !line.starts_with('{') {
            continue;
        }
        let Ok(obj) = serde_json::from_str::<Value>(line) else {
            continue;
        };
        if let Some(ts) = obj.get("timestamp").and_then(Value::as_str) {
            if let Some(ep) = parse_rfc3339_utc_epoch(ts) {
                parsed.last_event_epoch = parsed.last_event_epoch.max(ep);
            }
        }
        let kind = obj.get("type").and_then(Value::as_str).unwrap_or("");
        let payload = obj.get("payload").unwrap_or(&Value::Null);
        match kind {
            "session_meta" => {
                seen_any = true;
                if let Some(cwd) = payload.get("cwd").and_then(Value::as_str) {
                    parsed.project_label = sanitize_folder_basename(cwd);
                }
            }
            "turn_context" => {
                seen_any = true;
                if parsed.project_label.is_empty() {
                    if let Some(cwd) = payload.get("cwd").and_then(Value::as_str) {
                        parsed.project_label = sanitize_folder_basename(cwd);
                    }
                }
                if let Some(m) = payload.get("model").and_then(Value::as_str) {
                    parsed.model = sanitize_plain_text(m, 40);
                }
                if let Some(eff) = payload
                    .get("collaboration_mode")
                    .and_then(|cm| cm.get("settings"))
                    .and_then(|s| s.get("reasoning_effort"))
                    .and_then(Value::as_str)
                {
                    parsed.reasoning_effort = sanitize_plain_text(eff, 16);
                }
            }
            "event_msg" => {
                let ptype = payload.get("type").and_then(Value::as_str).unwrap_or("");
                match ptype {
                    "task_started" | "user_message" | "agent_reasoning" => {
                        seen_any = true;
                        last_phase = "working";
                    }
                    "exec_approval_request" | "request_user_input" => {
                        seen_any = true;
                        last_phase = "waiting";
                    }
                    "task_complete" | "turn_aborted" | "agent_message" => {
                        seen_any = true;
                        last_phase = "idle";
                    }
                    "token_count" => {
                        seen_any = true;
                        if let Some(info) = payload.get("info").and_then(Value::as_object) {
                            if let Some(tot) = info.get("total_token_usage").and_then(Value::as_object) {
                                parsed.input_tokens =
                                    tot.get("input_tokens").and_then(Value::as_u64).unwrap_or(0);
                                parsed.cached_tokens = tot
                                    .get("cached_input_tokens")
                                    .and_then(Value::as_u64)
                                    .unwrap_or(0);
                                parsed.output_tokens =
                                    tot.get("output_tokens").and_then(Value::as_u64).unwrap_or(0);
                                parsed.reasoning_tokens = tot
                                    .get("reasoning_output_tokens")
                                    .and_then(Value::as_u64)
                                    .unwrap_or(0);
                                parsed.session_total_tokens = tot
                                    .get("total_tokens")
                                    .and_then(Value::as_u64)
                                    .unwrap_or(parsed.input_tokens + parsed.output_tokens);
                            }
                            if let Some(last) = info.get("last_token_usage").and_then(Value::as_object) {
                                parsed.context_used_tokens =
                                    last.get("input_tokens").and_then(Value::as_u64).unwrap_or(0);
                            }
                            parsed.context_window_tokens = info
                                .get("model_context_window")
                                .and_then(Value::as_u64)
                                .unwrap_or(0);
                        }
                        if let Some(rl) = payload.get("rate_limits").and_then(Value::as_object) {
                            if let Some(pt) = rl.get("plan_type").and_then(Value::as_str) {
                                parsed.plan_type = normalize_plan_label(pt);
                            }
                            if let Some(cr) = rl.get("credits") {
                                parsed.credits_label = format_codex_credits_label(cr);
                            }
                            if let Some(pri) = rl.get("primary") {
                                if let Some(up) = pri
                                    .get("used_percent")
                                    .or_else(|| pri.get("usedPercent"))
                                    .and_then(Value::as_f64)
                                {
                                    let mins = pri
                                        .get("window_minutes")
                                        .or_else(|| pri.get("windowDurationMins"))
                                        .and_then(Value::as_u64)
                                        .unwrap_or(300)
                                        as u32;
                                    let res = pri
                                        .get("resets_at")
                                        .or_else(|| pri.get("resetsAt"))
                                        .and_then(Value::as_i64);
                                    parsed.primary_window =
                                        Some(make_quota_window("5h", "5 horas", up, res, mins));
                                }
                            }
                            if let Some(sec) = rl.get("secondary") {
                                if let Some(up) = sec
                                    .get("used_percent")
                                    .or_else(|| sec.get("usedPercent"))
                                    .and_then(Value::as_f64)
                                {
                                    let mins = sec
                                        .get("window_minutes")
                                        .or_else(|| sec.get("windowDurationMins"))
                                        .and_then(Value::as_u64)
                                        .unwrap_or(10_080)
                                        as u32;
                                    let res = sec
                                        .get("resets_at")
                                        .or_else(|| sec.get("resetsAt"))
                                        .and_then(Value::as_i64);
                                    parsed.secondary_window =
                                        Some(make_quota_window("weekly", "Semanal", up, res, mins));
                                }
                            }
                        }
                    }
                    _ => {}
                }
            }
            _ => {}
        }
    }

    if !seen_any {
        return None;
    }
    if parsed.project_label.is_empty() {
        parsed.project_label = "codex".to_owned();
    }
    let eff_epoch = parsed.last_event_epoch.max(mtime_epoch);
    parsed.last_event_epoch = eff_epoch;
    let stale_turn =
        now_epoch > 0 && eff_epoch > 0 && now_epoch.saturating_sub(eff_epoch) > ACTIVE_TURN_TIMEOUT_SEC;
    parsed.state = match (last_phase, stale_turn) {
        ("waiting", false) => "waiting".to_owned(),
        ("working", false) => "working".to_owned(),
        _ => "idle".to_owned(),
    };
    Some(parsed)
}

/// Analisa recorte de transcrição `.jsonl` do Claude Code ignorando texto livre do usuário.
pub fn parse_claude_session_excerpt(
    content: &str,
    mtime_epoch: i64,
    now_epoch: i64,
) -> Option<ParsedClaudeSession> {
    let mut out = ParsedClaudeSession::default();
    let mut seen_any = false;
    let mut last_msg_type = "";

    for raw_line in content.lines() {
        let line = raw_line.trim();
        if line.is_empty() || !line.starts_with('{') {
            continue;
        }
        let Ok(obj) = serde_json::from_str::<Value>(line) else {
            continue;
        };
        if let Some(cwd) = obj.get("cwd").and_then(Value::as_str) {
            if out.project_label.is_empty() {
                out.project_label = sanitize_folder_basename(cwd);
            }
            seen_any = true;
        }
        if let Some(ts) = obj.get("timestamp").and_then(Value::as_str) {
            if let Some(ep) = parse_rfc3339_utc_epoch(ts) {
                out.last_event_epoch = out.last_event_epoch.max(ep);
            }
        }
        let kind = obj.get("type").and_then(Value::as_str).unwrap_or("");
        if kind == "user" {
            last_msg_type = "user";
            seen_any = true;
        } else if kind == "assistant" {
            last_msg_type = "assistant";
            seen_any = true;
        }
        if let Some(err) = obj.get("error").and_then(Value::as_str) {
            out.api_error_code = sanitize_plain_text(err, 40);
        }
        if let Some(msg) = obj.get("message").and_then(Value::as_object) {
            if let Some(model) = msg.get("model").and_then(Value::as_str) {
                if !model.starts_with('<') {
                    out.model = sanitize_plain_text(model, 40);
                }
            }
            if let Some(usage) = msg.get("usage").and_then(Value::as_object) {
                let inp = usage.get("input_tokens").and_then(Value::as_u64).unwrap_or(0);
                let out_t = usage.get("output_tokens").and_then(Value::as_u64).unwrap_or(0);
                let cache_r = usage
                    .get("cache_read_input_tokens")
                    .and_then(Value::as_u64)
                    .unwrap_or(0);
                out.total_tokens = out
                    .total_tokens
                    .saturating_add(inp.saturating_add(out_t).saturating_add(cache_r));
            }
        }
    }

    if !seen_any {
        return None;
    }
    if out.project_label.is_empty() {
        out.project_label = "claude".to_owned();
    }
    let eff_epoch = out.last_event_epoch.max(mtime_epoch);
    out.last_event_epoch = eff_epoch;
    let stale_turn =
        now_epoch > 0 && eff_epoch > 0 && now_epoch.saturating_sub(eff_epoch) > ACTIVE_TURN_TIMEOUT_SEC;
    out.state = if out.api_error_code == "authentication_failed" {
        "error".to_owned()
    } else if last_msg_type == "user" && !stale_turn {
        "working".to_owned()
    } else {
        "idle".to_owned()
    };
    Some(out)
}

/// Lê metadados seguros e `cachedUsageUtilization` de `~/.claude.json` apenas quando corresponderem à mesma `accountUuid`.
pub fn parse_claude_account_cache(raw_json: &str) -> ParsedClaudeAccountCache {
    let mut out = ParsedClaudeAccountCache::default();
    let Ok(root) = serde_json::from_str::<Value>(raw_json) else {
        return out;
    };
    let active_uuid = root
        .get("oauthAccount")
        .and_then(|o| o.get("accountUuid"))
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim();
    if !active_uuid.is_empty() {
        out.account_uuid_present = true;
    }
    if let Some(org_type) = root
        .get("oauthAccount")
        .and_then(|o| {
            o.get("organizationType")
                .or_else(|| o.get("billingType"))
                .or_else(|| o.get("rateLimitTier"))
        })
        .and_then(Value::as_str)
    {
        out.plan_label = normalize_plan_label(org_type);
    }

    let Some(cached) = root.get("cachedUsageUtilization").and_then(Value::as_object) else {
        return out;
    };
    let cache_uuid = cached
        .get("accountUuid")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim();
    if active_uuid.is_empty() || cache_uuid != active_uuid {
        return out;
    }
    if let Some(ms) = cached.get("fetchedAtMs").and_then(Value::as_i64) {
        if ms > 0 {
            out.fetched_at_epoch = Some(ms / 1_000);
        }
    }

    let rl = cached
        .get("rate_limits")
        .or_else(|| cached.get("response"))
        .unwrap_or(&Value::Null);
    if let Some(five) = rl.get("five_hour") {
        if let Some(pct) = five.get("utilization").and_then(Value::as_f64) {
            let reset = five
                .get("resets_at")
                .and_then(Value::as_str)
                .and_then(parse_rfc3339_utc_epoch);
            out.windows
                .push(make_quota_window("5h", "5 horas", pct, reset, 300));
        }
    }
    if let Some(seven) = rl.get("seven_day") {
        if let Some(pct) = seven.get("utilization").and_then(Value::as_f64) {
            let reset = seven
                .get("resets_at")
                .and_then(Value::as_str)
                .and_then(parse_rfc3339_utc_epoch);
            out.windows
                .push(make_quota_window("weekly", "Semanal", pct, reset, 10_080));
        }
    }
    out
}

/// Conta entradas Tokibi versus entradas de terceiros em um JSON de hooks de CLI.
pub fn inspect_hooks_json_counts(raw_json: &str) -> (u16, u16) {
    let clean = raw_json.trim_start_matches('\u{feff}').trim();
    let Ok(root) = serde_json::from_str::<Value>(clean) else {
        return (0, 0);
    };
    let mut tokibi_count: u16 = 0;
    let mut foreign_count: u16 = 0;

    if let Some(status_cmd) = root
        .get("statusLine")
        .and_then(|s| s.get("command"))
        .and_then(Value::as_str)
    {
        if is_tokibi_managed_command(status_cmd) {
            tokibi_count = tokibi_count.saturating_add(1);
        } else if !status_cmd.trim().is_empty() {
            foreign_count = foreign_count.saturating_add(1);
        }
    }

    if let Some(hooks_obj) = root.get("hooks").and_then(Value::as_object) {
        // Soma separadamente comandos do próprio Tokibi e entradas preservadas de outros aplicativos.
        for groups in hooks_obj.values() {
            let Some(arr) = groups.as_array() else {
                continue;
            };
            for group in arr {
                let Some(inner_arr) = group.get("hooks").and_then(Value::as_array) else {
                    continue;
                };
                for item in inner_arr {
                    let cmd = item.get("command").and_then(Value::as_str).unwrap_or("");
                    if cmd.trim().is_empty() {
                        continue;
                    }
                    if is_tokibi_managed_command(cmd) {
                        tokibi_count = tokibi_count.saturating_add(1);
                    } else {
                        foreign_count = foreign_count.saturating_add(1);
                    }
                }
            }
        }
    }

    (tokibi_count, foreign_count)
}

/// Monta a linha de comando do hook para o PowerShell, usada no campo `commandWindows` do Codex.
///
/// O Codex executa hooks no Windows com `powershell -Command`, onde um caminho entre aspas sem o operador
/// de chamada `&` é erro de sintaxe: o hook sai com código 1 antes de o Tokibi abrir.
///
/// # Parâmetros
/// - `exe_path`: caminho do executável do Tokibi (entrada). Vai entre aspas simples, para o PowerShell não
///   expandir `$` nem crase; cada aspa simples (inclusive as tipográficas, que ele trata igual) é duplicada.
/// - `provider`: nome do CLI já validado pela lista fechada do instalador (entrada).
fn powershell_hook_command(exe_path: &str, provider: &str) -> String {
    let mut quoted = String::with_capacity(exe_path.len());
    // Percorre o caminho e duplica cada caractere que fecharia a string; termina no fim do caminho.
    for c in exe_path.chars() {
        quoted.push(c);
        if matches!(c, '\'' | '\u{2018}' | '\u{2019}' | '\u{201a}' | '\u{201b}') {
            quoted.push(c);
        }
    }
    format!("& '{quoted}' {TOKIBI_HOOK_COMMAND_MARKER} {provider}")
}

/// Gera o JSON mesclado e o preview de diff para instalação opt-in sem sobrescrever hooks de terceiros.
pub fn build_hook_install_plan(
    provider: &str,
    existing_json: Option<&str>,
    exe_path: &str,
    config_path_masked: &str,
) -> Result<(String, GadgetsAiHookPreviewV1), &'static str> {
    build_hook_install_plan_filtered(provider, existing_json, exe_path, config_path_masked, &[])
}

/// Igual a [`build_hook_install_plan`], mas pula os eventos listados em `skip_events`.
///
/// Usado na instalação nas pastas de agentes do OpenBot, que NÃO leva `PermissionRequest`:
/// esse hook é bloqueante (espera até ~85 s) e atrasaria o fluxo de permissão do próprio OpenBot.
pub fn build_hook_install_plan_filtered(
    provider: &str,
    existing_json: Option<&str>,
    exe_path: &str,
    config_path_masked: &str,
    skip_events: &[&str],
) -> Result<(String, GadgetsAiHookPreviewV1), &'static str> {
    let clean_provider = match provider.trim().to_ascii_lowercase().as_str() {
        "claude" | "codex" | "antigravity" => provider.trim().to_ascii_lowercase(),
        _ => return Err("ai_hook_unsupported_provider"),
    };
    let exe_trimmed = exe_path.trim();
    if exe_trimmed.is_empty() {
        return Err("ai_hook_executable_missing");
    }

    let will_create_file = existing_json.is_none();
    let mut root: Value = match existing_json.map(|raw| raw.trim_start_matches('\u{feff}').trim()) {
        Some(clean) if !clean.is_empty() => {
            let parsed: Value =
                serde_json::from_str(clean).map_err(|_| "ai_hook_config_invalid_json")?;
            if !parsed.is_object() {
                return Err("ai_hook_config_not_object");
            }
            parsed
        }
        _ => Value::Object(Map::new()),
    };

    let (existing_tokibi, existing_foreign) = existing_json
        .map(inspect_hooks_json_counts)
        .unwrap_or((0, 0));
    let before_excerpt = extract_hooks_excerpt(&root);

    let events: &[&str] = match clean_provider.as_str() {
        "claude" => CLAUDE_HOOK_EVENTS,
        "codex" => CODEX_HOOK_EVENTS,
        "antigravity" => ANTIGRAVITY_HOOK_EVENTS,
        _ => &[],
    };

    let Some(root_map) = root.as_object_mut() else {
        return Err("ai_hook_config_not_object");
    };
    if !root_map.get("hooks").is_some_and(Value::is_object) {
        root_map.insert("hooks".to_owned(), Value::Object(Map::new()));
    }
    let hooks_map = root_map
        .get_mut("hooks")
        .and_then(Value::as_object_mut)
        .ok_or("ai_hook_config_not_object")?;

    let mut events_added = Vec::with_capacity(events.len() + 1);
    for ev in events {
        if skip_events.contains(ev) {
            continue;
        }
        events_added.push((*ev).to_owned());
        let cmd = format!("\"{exe_trimmed}\" {TOKIBI_HOOK_COMMAND_MARKER} {clean_provider}");
        let mut entry_obj = Map::new();
        entry_obj.insert("type".to_owned(), json!("command"));
        entry_obj.insert("command".to_owned(), json!(cmd));
        // Só o Codex lê `commandWindows` (no Windows ele substitui `command`); os outros CLIs ficam como antes.
        if clean_provider == "codex" {
            entry_obj.insert(
                "commandWindows".to_owned(),
                json!(powershell_hook_command(exe_trimmed, &clean_provider)),
            );
        }
        let is_permission_hook = *ev == "PermissionRequest";
        entry_obj.insert(
            "timeout".to_owned(),
            json!(if is_permission_hook {
                // Hook síncrono: precisa durar mais que a espera do relé no deck.
                PERMISSION_HOOK_TIMEOUT_SEC
            } else if clean_provider == "codex" {
                3
            } else {
                2
            }),
        );
        if clean_provider == "claude" && *ev != "SessionEnd" && !is_permission_hook {
            entry_obj.insert("async".to_owned(), json!(true));
        }

        let mut wrapper_obj = Map::new();
        if *ev == "SessionStart" {
            wrapper_obj.insert(
                "matcher".to_owned(),
                json!(if clean_provider == "claude" {
                    "startup|resume|clear|compact|fork"
                } else {
                    "startup|resume|clear|compact"
                }),
            );
        } else if clean_provider == "claude" && *ev == "Notification" {
            wrapper_obj.insert("matcher".to_owned(), json!("idle_prompt|permission_prompt"));
        }
        wrapper_obj.insert("hooks".to_owned(), json!([Value::Object(entry_obj)]));

        let existing_list = hooks_map
            .entry((*ev).to_owned())
            .or_insert_with(|| Value::Array(Vec::new()));
        if !existing_list.is_array() {
            *existing_list = Value::Array(Vec::new());
        }
        if let Some(arr) = existing_list.as_array_mut() {
            retain_non_tokibi_hook_groups(arr);
            arr.push(Value::Object(wrapper_obj));
        }
    }

    if clean_provider == "antigravity" {
        let existing_sl_cmd = root_map
            .get("statusLine")
            .and_then(|s| s.get("command"))
            .and_then(Value::as_str)
            .unwrap_or("");
        if existing_sl_cmd.trim().is_empty() || is_tokibi_managed_command(existing_sl_cmd) {
            let sl_cmd = format!("\"{exe_trimmed}\" {TOKIBI_STATUSLINE_MARKER} antigravity");
            root_map.insert(
                "statusLine".to_owned(),
                json!({
                    "type": "command",
                    "command": sl_cmd
                }),
            );
            events_added.push("statusLine".to_owned());
        }
    }

    let after_excerpt = extract_hooks_excerpt(&root);
    let merged_json =
        serde_json::to_string_pretty(&root).map_err(|_| "ai_hook_serialize_failed")?;
    let trust_hint = match clean_provider.as_str() {
        "codex" => "Após instalar, abra o Codex e confirme /hooks caso solicitado.",
        "claude" => "Novas sessões do Claude Code reportam início, espera e fim ao vivo.",
        "antigravity" => "Reinicie o Antigravity CLI (agy) para transmitir callbacks de cota e sessão.",
        _ => "",
    }
    .to_owned();

    let preview = GadgetsAiHookPreviewV1 {
        provider: clean_provider,
        config_path_masked: sanitize_plain_text(config_path_masked, 96),
        installed: existing_tokibi > 0,
        will_create_file,
        events_to_add: events_added,
        preserved_third_party_count: existing_foreign,
        before_excerpt,
        after_excerpt,
        trust_hint,
    };

    Ok((merged_json, preview))
}

/// Remove exclusivamente hooks e `statusLine` pertencentes ao Tokibi preservando entradas existentes do usuário.
pub fn build_hook_remove_plan(
    provider: &str,
    existing_json: &str,
) -> Result<(String, u16), &'static str> {
    match provider.trim().to_ascii_lowercase().as_str() {
        "claude" | "codex" | "antigravity" => {}
        _ => return Err("ai_hook_unsupported_provider"),
    };
    let clean = existing_json.trim_start_matches('\u{feff}').trim();
    let mut root: Value =
        serde_json::from_str(clean).map_err(|_| "ai_hook_config_invalid_json")?;
    let Some(root_map) = root.as_object_mut() else {
        return Err("ai_hook_config_not_object");
    };

    let (before_tokibi, _) = inspect_hooks_json_counts(existing_json);
    if let Some(sl_cmd) = root_map
        .get("statusLine")
        .and_then(|s| s.get("command"))
        .and_then(Value::as_str)
    {
        if is_tokibi_managed_command(sl_cmd) {
            root_map.remove("statusLine");
        }
    }

    if let Some(hooks_map) = root_map.get_mut("hooks").and_then(Value::as_object_mut) {
        let keys: Vec<String> = hooks_map.keys().cloned().collect();
        for key in keys {
            if let Some(arr) = hooks_map.get_mut(&key).and_then(Value::as_array_mut) {
                retain_non_tokibi_hook_groups(arr);
                if arr.is_empty() {
                    hooks_map.remove(&key);
                }
            }
        }
        if hooks_map.is_empty() {
            root_map.remove("hooks");
        }
    }

    let cleaned_json =
        serde_json::to_string_pretty(&root).map_err(|_| "ai_hook_serialize_failed")?;
    Ok((cleaned_json, before_tokibi))
}

/// Filtra `stdin` de `--agent-hook` / `--agent-statusline` removendo prompts, argumentos ou caminhos absolutos.
pub fn sanitize_hook_stdin_payload(
    provider: &str,
    is_statusline: bool,
    raw_stdin: &str,
) -> (
    String,
    String,
    String,
    String,
    String,
    String,
    Vec<GadgetsAiQuotaWindowV1>,
) {
    let clean_prov = sanitize_plain_text(provider, 24).to_ascii_lowercase();
    let Ok(val) = serde_json::from_str::<Value>(raw_stdin.trim()) else {
        return (
            clean_prov,
            if is_statusline { "statusline" } else { "ping" }.to_owned(),
            String::new(),
            "workspace".to_owned(),
            String::new(),
            String::new(),
            Vec::new(),
        );
    };

    let ev_raw = val
        .get("hook_event_name")
        .or_else(|| val.get("event"))
        .or_else(|| val.get("hookEventName"))
        .and_then(Value::as_str)
        .unwrap_or(if is_statusline { "statusline" } else { "status" });
    let mut event_kind = sanitize_plain_text(ev_raw, 32);
    if event_kind.eq_ignore_ascii_case("Notification") {
        if let Some(nt) = val.get("notification_type").and_then(Value::as_str) {
            event_kind = format!("Notification:{}", sanitize_plain_text(nt, 20));
        }
    }

    let sid = val
        .get("session_id")
        .or_else(|| val.get("sessionId"))
        .or_else(|| val.get("conversation_id"))
        .and_then(Value::as_str)
        .map(|s| sanitize_plain_text(s, 36))
        .unwrap_or_default();

    let cwd_raw = val
        .get("cwd")
        .or_else(|| val.get("workspace"))
        .and_then(Value::as_str)
        .unwrap_or("");
    let project_label = sanitize_folder_basename(cwd_raw);

    let model_label = val
        .get("model")
        .or_else(|| val.get("model_name"))
        .and_then(|m| {
            m.as_str()
                .or_else(|| m.get("display_name").and_then(Value::as_str))
                .or_else(|| m.get("id").and_then(Value::as_str))
        })
        .map(|s| sanitize_plain_text(s, 40))
        .unwrap_or_default();

    let plan_label = val
        .get("plan_tier")
        .or_else(|| val.get("planTier"))
        .or_else(|| val.get("plan"))
        .and_then(Value::as_str)
        .map(normalize_plan_label)
        .unwrap_or_default();

    let mut windows = if val.get("groups").is_some()
        || val
            .get("command")
            .and_then(|c| c.get("data"))
            .and_then(|d| d.get("groups"))
            .is_some()
    {
        serde_json::to_vec(&val)
            .map(|b| parse_antigravity_usage_json(&b))
            .unwrap_or_default()
    } else if let Some(quota_obj) = val.get("quota").and_then(Value::as_object) {
        parse_antigravity_quota_map(quota_obj)
    } else {
        Vec::new()
    };

    if windows.is_empty() {
        if let Some(rl) = val.get("rate_limits").and_then(Value::as_object) {
            // Extrai janelas oficiais `five_hour` e `seven_day` enviadas pelo statusLine do Claude Code.
            if let Some(fh) = rl.get("five_hour") {
                if let Some(up) = fh
                    .get("used_percentage")
                    .or_else(|| fh.get("utilization"))
                    .and_then(Value::as_f64)
                {
                    let res = fh.get("resets_at").and_then(|v| {
                        v.as_i64()
                            .or_else(|| v.as_str().and_then(parse_rfc3339_utc_epoch))
                    });
                    windows.push(make_quota_window("5h", "5 horas", up, res, 300));
                }
            }
            if let Some(sd) = rl.get("seven_day") {
                if let Some(up) = sd
                    .get("used_percentage")
                    .or_else(|| sd.get("utilization"))
                    .and_then(Value::as_f64)
                {
                    let res = sd.get("resets_at").and_then(|v| {
                        v.as_i64()
                            .or_else(|| v.as_str().and_then(parse_rfc3339_utc_epoch))
                    });
                    windows.push(make_quota_window("weekly", "Semanal", up, res, 10_080));
                }
            }
        }
    }

    if windows.is_empty() {
        if let Some(buckets) = val.get("buckets").and_then(Value::as_array) {
        for (idx, b) in buckets.iter().take(4).enumerate() {
            let label = b
                .get("label")
                .or_else(|| b.get("model_group"))
                .and_then(Value::as_str)
                .map(|s| sanitize_plain_text(s, 24))
                .unwrap_or_else(|| format!("Janela {}", idx + 1));
            let rem_frac = b
                .get("remaining_fraction")
                .or_else(|| b.get("remainingFraction"))
                .and_then(Value::as_f64);
            if let Some(rf) = rem_frac {
                let used_pct = (1.0 - rf.clamp(0.0, 1.0)) * 100.0;
                let reset_ep = b
                    .get("reset_time")
                    .or_else(|| b.get("resetTime"))
                    .and_then(|r| {
                        r.as_i64()
                            .or_else(|| r.as_str().and_then(parse_rfc3339_utc_epoch))
                    });
                let mins = b
                    .get("window_minutes")
                    .and_then(Value::as_u64)
                    .unwrap_or(300) as u32;
    windows.push(make_quota_window(
        &format!("b{idx}"),
        &label,
        used_pct,
        reset_ep,
        mins,
    ));
            }
        }
        }
    }

    (
        clean_prov,
        event_kind,
        sid,
        project_label,
        model_label,
        plan_label,
        windows,
    )
}

fn retain_non_tokibi_hook_groups(groups: &mut Vec<Value>) {
    groups.retain_mut(|group| {
        let Some(group_obj) = group.as_object_mut() else {
            return true;
        };
        let Some(hooks_arr) = group_obj.get_mut("hooks").and_then(Value::as_array_mut) else {
            return true;
        };
        hooks_arr.retain(|item| {
            let cmd = item.get("command").and_then(Value::as_str).unwrap_or("");
            !is_tokibi_managed_command(cmd)
        });
        !hooks_arr.is_empty()
    });
}

fn extract_hooks_excerpt(root: &Value) -> String {
    let mut sub = Map::new();
    if let Some(hooks) = root.get("hooks") {
        sub.insert("hooks".to_owned(), hooks.clone());
    }
    if let Some(sl) = root.get("statusLine") {
        sub.insert("statusLine".to_owned(), sl.clone());
    }
    let rendered =
        serde_json::to_string_pretty(&Value::Object(sub)).unwrap_or_else(|_| "{}".to_owned());
    rendered.chars().take(2_400).collect()
}

fn format_codex_credits_label(credits: &Value) -> String {
    let unlimited = credits
        .get("unlimited")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    if unlimited {
        return "Créditos ilimitados".to_owned();
    }
    let has_credits = credits
        .get("has_credits")
        .or_else(|| credits.get("hasCredits"))
        .and_then(Value::as_bool)
        .unwrap_or(false);
    if !has_credits {
        return "Créditos não ativados".to_owned();
    }
    if let Some(bal) = credits.get("balance").and_then(Value::as_str) {
        let clean = sanitize_plain_text(bal, 16);
        if !clean.is_empty() && clean != "0" {
            return format!("Créditos: ${clean}");
        }
    }
    "Créditos disponíveis".to_owned()
}

/// Classifica o estado operacional básico para as regras de sessão já existentes.
///
/// # Parâmetros
/// - `event_kind`: nome externo do callback, sanitizado e mantido apenas durante esta classificação (entrada).
///
/// # Retorno
/// Tupla estática com estado (`working`, `waiting` ou `idle`) e rótulo PT-BR; não conserva o texto recebido.
fn classify_hook_event_state(event_kind: &str) -> (&'static str, &'static str) {
    let lower = event_kind.trim().to_ascii_lowercase();
    if lower.contains("idle_prompt") || lower.contains("permission") || lower == "interrupt" {
        ("waiting", "Aguardando")
    } else if lower == "userpromptsubmit"
        || lower == "pretooluse"
        || lower == "posttooluse"
        || lower == "beforeagent"
        || lower == "sessionstart"
    {
        ("working", "Ativa")
    } else {
        ("idle", "Ociosa")
    }
}

/// Reduz nomes de callbacks externos a categorias fechadas exibíveis no Top Notch e no Notch Lateral.
///
/// # Parâmetros
/// - `event_kind`: nome externo já limitado em tamanho, usado somente para escolher uma categoria (entrada).
///
/// # Retorno
/// Categoria serializável do evento; nomes desconhecidos viram `Updated` sem atravessar a interface.
fn classify_hook_activity_kind(event_kind: &str) -> GadgetsAiActivityKindV1 {
    let lower = event_kind.trim().to_ascii_lowercase();
    if lower.contains("permission") {
        return GadgetsAiActivityKindV1::PermissionRequested;
    }
    if lower.contains("idle_prompt") {
        return GadgetsAiActivityKindV1::AwaitingInput;
    }

    match lower.as_str() {
        "sessionstart" => GadgetsAiActivityKindV1::SessionStarted,
        "sessionresume" | "sessionresumed" => GadgetsAiActivityKindV1::SessionResumed,
        "userpromptsubmit" | "beforeagent" => GadgetsAiActivityKindV1::TurnStarted,
        "pretooluse" => GadgetsAiActivityKindV1::ToolStarted,
        "posttooluse" => GadgetsAiActivityKindV1::ToolFinished,
        "notification" => GadgetsAiActivityKindV1::AwaitingInput,
        "stop" | "afteragent" => GadgetsAiActivityKindV1::TurnFinished,
        "sessionend" => GadgetsAiActivityKindV1::SessionEnded,
        "interrupt" => GadgetsAiActivityKindV1::Interrupted,
        "precompact" | "compact" => GadgetsAiActivityKindV1::Compacting,
        "subagentstart" => GadgetsAiActivityKindV1::SubagentStarted,
        "subagentstop" => GadgetsAiActivityKindV1::SubagentFinished,
        "" | "ping" | "status" | "statusline" => GadgetsAiActivityKindV1::Unknown,
        _ => GadgetsAiActivityKindV1::Updated,
    }
}

fn provider_display_name(provider: &str) -> &'static str {
    match provider {
        "claude" => "Claude Code",
        "codex" => "Codex",
        "chatgpt" => "ChatGPT",
        "antigravity" => "Antigravity",
        _ => "IA",
    }
}

fn provider_static_slug(provider: &str) -> &'static str {
    match provider {
        "claude" => "claude",
        "codex" => "codex",
        "antigravity" => "antigravity",
        "chatgpt" => "chatgpt",
        _ => "other",
    }
}

fn resolve_provider_hook_target(
    provider: &str,
) -> Result<(String, PathBuf, String, &'static str), &'static str> {
    let home = resolve_user_home_dir().ok_or("user_profile_unavailable")?;
    match provider.trim().to_ascii_lowercase().as_str() {
        "claude" => Ok((
            "claude".to_owned(),
            home.join(".claude").join("settings.json"),
            "~/.claude/settings.json".to_owned(),
            "Claude Code",
        )),
        "codex" => Ok((
            "codex".to_owned(),
            home.join(".codex").join("hooks.json"),
            "~/.codex/hooks.json".to_owned(),
            "Codex CLI",
        )),
        "antigravity" => Ok((
            "antigravity".to_owned(),
            home.join(".gemini")
                .join("antigravity-cli")
                .join("settings.json"),
            "~/.gemini/antigravity-cli/settings.json".to_owned(),
            "Antigravity CLI",
        )),
        _ => Err("ai_hook_unsupported_provider"),
    }
}

fn inspect_single_hook_status(
    provider: &str,
    label: &str,
    path: &Path,
    masked_path: &str,
    last_event_epoch: Option<i64>,
) -> GadgetsAiHookStatusV1 {
    let raw = read_optional_config_string(path, MAX_HOOK_CONFIG_BYTES)
        .ok()
        .flatten();
    let exists = raw.is_some();
    let (tokibi_count, foreign_count) = raw
        .as_deref()
        .map(inspect_hooks_json_counts)
        .unwrap_or((0, 0));
    let installed = tokibi_count > 0;
    let trust_hint = match provider {
        "codex" => "No Codex, execute /hooks para confirmar confiança após instalar.",
        "claude" => "Novas sessões do Claude Code disparam hooks automaticamente.",
        "antigravity" => "Reinicie o agy CLI para ativar statusLine e callbacks.",
        _ => "",
    }
    .to_owned();
    let status_note = if installed && last_event_epoch.is_some() {
        format!("Ativo ({tokibi_count} entradas) · eventos ao vivo recebidos")
    } else if installed {
        format!("Instalado ({tokibi_count} entradas) · aguardando próximo turno no CLI")
    } else if foreign_count > 0 {
        format!("Pronto para instalar · {foreign_count} entrada(s) externa(s) será(ão) preservada(s)")
    } else {
        "Não instalado (opt-in)".to_owned()
    };

    GadgetsAiHookStatusV1 {
        provider: provider.to_owned(),
        provider_label: label.to_owned(),
        config_path_masked: masked_path.to_owned(),
        config_exists: exists,
        installed,
        hooks_count: tokibi_count,
        third_party_hooks_count: foreign_count,
        needs_trust_review: installed && provider == "codex" && last_event_epoch.is_none(),
        trust_hint,
        last_event_epoch,
        status_note,
    }
}

fn read_antigravity_selected_model(path: &Path) -> String {
    let Ok(txt) = read_optional_config_string(path, 65_536).map(|o| o.unwrap_or_default()) else {
        return String::new();
    };
    for line in txt.lines() {
        let trimmed = line.trim();
        if let Some(rest) = trimmed.strip_prefix("last_selected_agent_model:") {
            let val = rest.trim().trim_matches('"');
            if !val.is_empty() && !val.starts_with("MODEL_PLACEHOLDER") {
                return sanitize_plain_text(val, 40);
            }
            if val.starts_with("MODEL_PLACEHOLDER") {
                return "Antigravity IDE".to_owned();
            }
        }
    }
    String::new()
}

fn detect_antigravity_processes() -> (bool, bool) {
    #[cfg(windows)]
    {
        use windows::Win32::Foundation::CloseHandle;
        use windows::Win32::System::Diagnostics::ToolHelp::{
            CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
            TH32CS_SNAPPROCESS,
        };
        let Ok(snap) = (unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) }) else {
            return (false, false);
        };
        let mut entry = PROCESSENTRY32W {
            dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };
        let mut ide = false;
        let mut cli = false;
        // Percorre snapshot de processos Windows apenas verificando nomes dos executáveis Antigravity.
        if unsafe { Process32FirstW(snap, &mut entry) }.is_ok() {
            loop {
                let len = entry
                    .szExeFile
                    .iter()
                    .position(|&c| c == 0)
                    .unwrap_or(entry.szExeFile.len());
                let exe = String::from_utf16_lossy(&entry.szExeFile[..len]).to_ascii_lowercase();
                if exe.contains("antigravity") {
                    ide = true;
                } else if exe == "agy.exe" {
                    cli = true;
                }
                if (ide && cli) || unsafe { Process32NextW(snap, &mut entry) }.is_err() {
                    break;
                }
            }
        }
        unsafe {
            let _ = CloseHandle(snap);
        }
        (ide, cli)
    }
    #[cfg(not(windows))]
    {
        (false, false)
    }
}

fn resolve_codex_executable() -> Option<PathBuf> {
    if let Some(p) = resolve_on_path("codex.exe").or_else(|| resolve_on_path("codex.cmd")) {
        return Some(p);
    }
    if let Some(la) = std::env::var_os("LOCALAPPDATA").map(PathBuf::from) {
        let winget_link = la.join("Microsoft").join("WinGet").join("Links").join("codex.exe");
        if winget_link.is_file() {
            return Some(winget_link);
        }
        let open_ai = la.join("Programs").join("OpenAI").join("Codex").join("bin").join("codex.exe");
        if open_ai.is_file() {
            return Some(open_ai);
        }
    }
    std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .map(|d| d.join("npm").join("codex.cmd"))
        .filter(|p| p.is_file())
}

pub(crate) fn resolve_claude_executable() -> Option<PathBuf> {
    if let Some(p) = resolve_on_path("claude.exe") {
        return Some(p);
    }
    if let Some(la) = std::env::var_os("LOCALAPPDATA").map(PathBuf::from) {
        let winget_link = la.join("Microsoft").join("WinGet").join("Links").join("claude.exe");
        if winget_link.is_file() {
            return Some(winget_link);
        }
        let local_prog = la.join("Programs").join("ClaudeCode").join("claude.exe");
        if local_prog.is_file() {
            return Some(local_prog);
        }
    }
    if let Some(uh) = resolve_user_home_dir() {
        let dot_local = uh.join(".local").join("bin").join("claude.exe");
        if dot_local.is_file() {
            return Some(dot_local);
        }
    }
    if let Some(appdata) = std::env::var_os("APPDATA").map(PathBuf::from) {
        let native_exe = appdata
            .join("npm")
            .join("node_modules")
            .join("@anthropic-ai")
            .join("claude-code")
            .join("bin")
            .join("claude.exe");
        if native_exe.is_file() {
            return Some(native_exe);
        }
        let npm_cmd = appdata.join("npm").join("claude.cmd");
        if npm_cmd.is_file() {
            return Some(npm_cmd);
        }
    }
    resolve_on_path("claude.cmd")
}

fn resolve_agy_executable() -> Option<PathBuf> {
    if let Some(p) = resolve_on_path("agy.exe") {
        return Some(p);
    }
    std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .map(|d| d.join("agy").join("bin").join("agy.exe"))
        .filter(|p| p.is_file())
}

/// Localiza o `gh.exe` (PATH, WinGet, instalação local ou Program Files).
pub(crate) fn resolve_gh_executable() -> Option<PathBuf> {
    if let Some(p) = resolve_on_path("gh.exe") {
        return Some(p);
    }
    if let Some(la) = std::env::var_os("LOCALAPPDATA").map(PathBuf::from) {
        let winget_link = la.join("Microsoft").join("WinGet").join("Links").join("gh.exe");
        if winget_link.is_file() {
            return Some(winget_link);
        }
        let local_prog = la.join("Programs").join("GitHub CLI").join("gh.exe");
        if local_prog.is_file() {
            return Some(local_prog);
        }
    }
    let prog = PathBuf::from(r"C:\Program Files\GitHub CLI\gh.exe");
    if prog.is_file() {
        Some(prog)
    } else {
        None
    }
}

fn resolve_on_path(bin_name: &str) -> Option<PathBuf> {
    let path_var = std::env::var_os("PATH")?;
    for dir in std::env::split_paths(&path_var) {
        let candidate = dir.join(bin_name);
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

fn resolve_user_home_dir() -> Option<PathBuf> {
    std::env::var_os("USERPROFILE")
        .or_else(|| std::env::var_os("HOME"))
        .map(PathBuf::from)
        .filter(|p| p.is_dir())
}

fn resolve_tokibi_local_data_dir() -> Option<PathBuf> {
    std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .map(|d| d.join(TOKIBI_APP_DATA_IDENTIFIER))
}

fn ensure_or_load_hook_secret(local_data_dir: Option<&Path>) -> Zeroizing<String> {
    let Some(dir) = local_data_dir else {
        return Zeroizing::new(String::new());
    };
    let secret_path = dir.join(AI_HOOK_SECRET_FILE);
    if let Ok(existing) = fs::read_to_string(&secret_path) {
        let clean = existing.trim().to_owned();
        if clean.len() >= 32 {
            return Zeroizing::new(clean);
        }
    }
    let mut raw = [0u8; 20];
    if SystemRandom::new().fill(&mut raw).is_err() {
        return Zeroizing::new(String::new());
    }
    let mut hex = String::with_capacity(40);
    for b in raw {
        hex.push_str(&format!("{b:02x}"));
    }
    let _ = fs::create_dir_all(dir);
    let _ = atomic_write_bytes(&secret_path, hex.as_bytes());
    Zeroizing::new(hex)
}

fn collect_newest_files(
    dir: &Path,
    suffix: &str,
    max_depth: usize,
    limit: usize,
) -> Vec<(PathBuf, i64)> {
    let mut found: Vec<(PathBuf, i64)> = Vec::new();
    walk_dirs_bounded(dir, suffix, max_depth, 0, &mut found);
    found.sort_by(|a, b| b.1.cmp(&a.1));
    found.truncate(limit);
    found
}

fn walk_dirs_bounded(
    dir: &Path,
    suffix: &str,
    max_depth: usize,
    depth: usize,
    out: &mut Vec<(PathBuf, i64)>,
) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    // Limita largura de varredura evitando atravessar pastas históricas extensas em sessões antigas.
    let mut subdirs: Vec<(PathBuf, i64)> = Vec::new();
    for entry in entries.flatten().take(128) {
        let path = entry.path();
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        let mtime = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_secs() as i64)
            .unwrap_or(0);
        if meta.is_file() {
            let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("");
            if name.ends_with(suffix) {
                out.push((path, mtime));
            }
        } else if meta.is_dir() && depth < max_depth {
            let dname = path.file_name().and_then(|n| n.to_str()).unwrap_or("");
            if dname != "subagents" {
                subdirs.push((path, mtime));
            }
        }
    }
    subdirs.sort_by(|a, b| b.1.cmp(&a.1));
    // Permite atravessar todas as pastas ano/mês/dia (~31 dias) sem descartar arquivos modificados recentemente no NTFS.
    for (sub, _) in subdirs.into_iter().take(64) {
        walk_dirs_bounded(&sub, suffix, max_depth, depth + 1, out);
    }
}

fn read_head_and_tail_text(path: &Path, head_bytes: usize, tail_bytes: usize) -> std::io::Result<String> {
    let mut f = File::open(path)?;
    let len = f.metadata()?.len();
    if len <= (head_bytes + tail_bytes) as u64 {
        let mut buf = Vec::with_capacity(len as usize);
        f.read_to_end(&mut buf)?;
        return Ok(String::from_utf8_lossy(&buf).into_owned());
    }
    let mut head = vec![0u8; head_bytes];
    let n_head = f.read(&mut head)?;
    head.truncate(n_head);

    let start_tail = len.saturating_sub(tail_bytes as u64);
    f.seek(SeekFrom::Start(start_tail))?;
    let mut tail = vec![0u8; tail_bytes];
    let n_tail = f.read(&mut tail)?;
    tail.truncate(n_tail);

    let mut combined = String::from_utf8_lossy(&head).into_owned();
    combined.push('\n');
    combined.push_str(&String::from_utf8_lossy(&tail));
    Ok(combined)
}

pub(crate) fn read_optional_config_string(path: &Path, max_bytes: usize) -> Result<Option<String>, &'static str> {
    match File::open(path) {
        Ok(f) => {
            let meta = f.metadata().map_err(|_| "ai_hook_read_failed")?;
            if meta.len() > max_bytes as u64 {
                return Err("ai_hook_file_too_large");
            }
            let mut txt = String::new();
            f.take(max_bytes as u64)
                .read_to_string(&mut txt)
                .map_err(|_| "ai_hook_read_failed")?;
            Ok(Some(txt))
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(_) => Err("ai_hook_read_failed"),
    }
}

pub(crate) fn create_backup_file(target: &Path, contents: &[u8]) -> Result<(), &'static str> {
    let name = target
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("config.json");
    let bak_path = target.with_file_name(format!("{name}.tokibi-bak"));
    atomic_write_bytes(&bak_path, contents).map_err(|_| "ai_hook_backup_failed")
}

pub(crate) fn atomic_write_bytes(target: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let name = target
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("tmp.json");
    let tmp_path = target.with_file_name(format!("{name}.tokibi-tmp"));
    {
        let mut f = File::create(&tmp_path)?;
        f.write_all(bytes)?;
        f.sync_all()?;
    }
    fs::rename(&tmp_path, target)
}

fn current_unix_epoch_sec() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn codex_jsonl_e_github_graphql_sao_parseados_sem_caminhos_privados() {
        let jsonl = r#"{"timestamp":"2026-11-24T14:20:00Z","type":"session_meta","payload":{"id":"abc","cwd":"C:\\Users\\bryan\\Projetos\\descri-o-da-vaga-buscamos-uma"}}
{"timestamp":"2026-11-24T14:22:00Z","type":"turn_context","payload":{"model":"gpt-6-luna","collaboration_mode":{"settings":{"reasoning_effort":"high"}}}}
{"timestamp":"2026-11-24T14:25:00Z","type":"event_msg","payload":{"type":"token_count","info":{"total_token_usage":{"input_tokens":166700000,"cached_input_tokens":143600000,"output_tokens":490000,"reasoning_output_tokens":317200,"total_tokens":167200000},"last_token_usage":{"input_tokens":238700},"model_context_window":258400},"rate_limits":{"primary":{"used_percent":0.0,"window_minutes":300,"resets_at":1795550072},"secondary":{"used_percent":4.0,"window_minutes":10080,"resets_at":1795873986},"credits":{"has_credits":false,"unlimited":false,"balance":"0"},"plan_type":"plus"}}}
{"timestamp":"2026-11-24T14:26:00Z","type":"event_msg","payload":{"type":"task_complete"}}"#;

        let parsed = parse_codex_session_excerpt(jsonl, 1_795_540_000, 1_795_542_000)
            .expect("codex válido");
        assert_eq!(parsed.project_label, "descri-o-da-vaga-buscamos-uma");
        assert!(!parsed.project_label.contains("bryan"));
        assert_eq!(parsed.model, "gpt-6-luna");
        assert_eq!(parsed.reasoning_effort, "high");
        assert_eq!(parsed.plan_type, "Plus");
        assert_eq!(parsed.credits_label, "Créditos não ativados");
        assert_eq!(parsed.primary_window.as_ref().unwrap().remaining_percent, 100);
        assert_eq!(parsed.secondary_window.as_ref().unwrap().used_percent, 4);

        let gh_json = br#"{"data":{"viewer":{"login":"bcristovam-dev"},"rev":{"issueCount":1,"nodes":[{"number":9,"title":"Review API","repository":{"name":"tokibi-dock-ai"}}]},"mine":{"issueCount":1,"nodes":[{"number":4,"title":"fix: substitui urls locais fixas","repository":{"name":"BCristovamBlog"},"statusCheckRollup":{"state":"FAILURE"}}]}}}"#;
        let gh = parse_github_graphql_response(gh_json, 1_795_542_000).expect("github válido");
        assert_eq!(gh.handle, "bcristovam-dev");
        assert_eq!(gh.review_requested_count, 1);
        assert_eq!(gh.my_prs[0].repo, "BCristovamBlog");
        assert_eq!(gh.my_prs[0].ci_state, "failing");
    }

    #[test]
    fn hook_install_preserva_terceiros_e_uninstall_remove_apenas_tokibi() {
        let existing = r#"{
  "hooks": {
    "SessionStart": [
      {
        "matcher": "startup|resume|clear|compact|fork",
        "hooks": [
          {
            "type": "command",
            "command": "powershell.exe -File koda-claude-hook-relay.ps1",
            "timeout": 1
          }
        ]
      }
    ]
  },
  "theme": "dark"
}"#;
        let (merged, preview) = build_hook_install_plan(
            "claude",
            Some(existing),
            "C:\\Program Files\\Tokibi\\tokibi-desktop.exe",
            "~/.claude/settings.json",
        )
        .expect("mesclagem segura");

        assert_eq!(preview.preserved_third_party_count, 1);
        assert!(merged.contains("koda-claude-hook-relay.ps1"));
        assert!(merged.contains("--agent-hook claude"));
        assert!(merged.contains("\"theme\": \"dark\""));

        let (tokibi_n, foreign_n) = inspect_hooks_json_counts(&merged);
        assert_eq!(tokibi_n, 8);
        assert_eq!(foreign_n, 1);

        let (cleaned, removed) = build_hook_remove_plan("claude", &merged).expect("remoção limpa");
        assert_eq!(removed, 8);
        assert!(!cleaned.contains("--agent-hook"));
        assert!(cleaned.contains("koda-claude-hook-relay.ps1"));
        assert!(cleaned.contains("\"theme\": \"dark\""));
    }

    #[test]
    fn hook_do_codex_ganha_command_windows_para_powershell_e_os_outros_nao_mudam() {
        let exe = r"C:\Pasta com Espaço\O'Brien\tokibi-desktop.exe";
        let esperado_windows = r"& 'C:\Pasta com Espaço\O''Brien\tokibi-desktop.exe' --agent-hook codex";
        // Instalação antiga (sem `commandWindows`): deve ser substituída, não duplicada.
        let antigo = r#"{"hooks":{"Stop":[{"hooks":[{"type":"command","command":"\"C:\\x\\tokibi-desktop.exe\" --agent-hook codex","timeout":3}]}]}}"#;
        let (codex, _) = build_hook_install_plan("codex", Some(antigo), exe, "~/.codex/hooks.json")
            .expect("plano do Codex");
        let raiz: Value = serde_json::from_str(&codex).expect("JSON válido");
        // Percorre todos os eventos do Codex; cada um tem exatamente um grupo do Tokibi.
        for evento in CODEX_HOOK_EVENTS {
            let grupos = raiz["hooks"][*evento].as_array().expect("evento instalado");
            assert_eq!(grupos.len(), 1, "{evento}");
            let hook = &grupos[0]["hooks"][0];
            assert_eq!(hook["commandWindows"], json!(esperado_windows), "{evento}");
            assert_eq!(hook["command"], json!(format!("\"{exe}\" --agent-hook codex")), "{evento}");
        }

        let (limpo, removidos) = build_hook_remove_plan("codex", &codex).expect("remoção");
        assert_eq!(usize::from(removidos), CODEX_HOOK_EVENTS.len());
        assert!(!limpo.contains("commandWindows"));

        // Claude e Antigravity não ganham o campo novo.
        for outro in ["claude", "antigravity"] {
            let (json_outro, _) = build_hook_install_plan(outro, None, exe, "~/hooks.json")
                .expect("plano de outro provedor");
            assert!(!json_outro.contains("commandWindows"), "{outro}");
        }

        // A aspa tipográfica também fecha string no PowerShell, então precisa ser duplicada.
        assert_eq!(
            powershell_hook_command("C:\\a\u{2019}b\\t.exe", "codex"),
            "& 'C:\\a\u{2019}\u{2019}b\\t.exe' --agent-hook codex"
        );
    }

    #[test]
    fn hook_install_rejeita_json_invalido_e_sanitiza_stdin_sem_vazar_prompt() {
        assert_eq!(
            build_hook_install_plan("codex", Some("{corrompido"), "tokibi.exe", "~/.codex/hooks.json")
                .unwrap_err(),
            "ai_hook_config_invalid_json"
        );
        let raw_hook = r#"{"session_id":"s-1","hook_event_name":"UserPromptSubmit","prompt":"SEGREDO DO USUARIO","cwd":"C:\\Users\\bryan\\repo-secreto","model":"claude-sonnet-4"}"#;
        let (prov, ev, sid, proj, model, _, _) = sanitize_hook_stdin_payload("claude", false, raw_hook);
        assert_eq!(prov, "claude");
        assert_eq!(ev, "UserPromptSubmit");
        assert_eq!(sid, "s-1");
        assert_eq!(proj, "repo-secreto");
        assert_eq!(model, "claude-sonnet-4");
        let safe_http = build_sanitized_hook_http_json("claude", false, raw_hook);
        assert!(!safe_http.contains("SEGREDO"));
        assert!(!safe_http.contains("bryan"));
    }

    #[test]
    fn eventos_do_codex_viram_so_provedor_evento_sessao_e_pasta_do_agente() {
        // Formato do Codex 0.174 (cwd + session_id + hook_event_name); os extras são conteúdo que NÃO pode sair.
        let cwd = r"C:\\Users\\bryan\\OpenBot\\Agents\\agent-bb1134b1-d3a8-420b-9666-00204700b1e7";
        let sessao = "019e0000-aaaa-bbbb-cccc-000000000001";
        for (evento, extra) in [
            ("SessionStart", r#","source":"startup","model":"gpt-x""#),
            ("UserPromptSubmit", r#","prompt":"SEGREDO-NO-PROMPT","turn_id":"t1""#),
            ("Stop", r#","last_assistant_message":"SEGREDO-NA-RESPOSTA","stop_hook_active":false"#),
            ("Interrupt", r#","turn_id":"t1""#),
            ("SessionEnd", r#","reason":"other""#),
        ] {
            let bruto = format!(
                r#"{{"session_id":"{sessao}","cwd":"{cwd}","hook_event_name":"{evento}","transcript_path":"C:\\Users\\bryan\\.codex\\sessions\\x.jsonl"{extra}}}"#
            );
            let http = build_sanitized_hook_http_json("codex", false, &bruto);
            let v: Value = serde_json::from_str(&http).unwrap();
            assert_eq!(v["provider"], "codex");
            assert_eq!(v["eventKind"], evento);
            assert_eq!(v["sessionId"], sessao);
            // O rótulo de pasta é limitado a 36 letras (igual ao do Claude); o leitor casa por prefixo.
            assert_eq!(v["projectLabel"], "agent-bb1134b1-d3a8-420b-9666-002047");
            assert!(!http.contains("SEGREDO") && !http.contains("bryan") && !http.contains("sessions"));
        }
    }

    #[test]
    fn claude_account_cache_valida_uuid_mesma_conta() {
        let same_acct = r#"{
  "oauthAccount": {"accountUuid":"u-1","organizationType":"claude_pro"},
  "cachedUsageUtilization": {
    "accountUuid":"u-1",
    "fetchedAtMs": 1795540000000,
    "rate_limits": {
      "five_hour": {"utilization": 22.4, "resets_at": "2026-11-24T19:00:00Z"},
      "seven_day": {"utilization": 41.8, "resets_at": "2026-11-28T12:00:00Z"}
    }
  }
}"#;
        let parsed = parse_claude_account_cache(same_acct);
        assert!(parsed.account_uuid_present);
        assert_eq!(parsed.plan_label, "Pro");
        assert_eq!(parsed.windows.len(), 2);
        assert_eq!(parsed.windows[0].used_percent, 22);
        assert_eq!(parsed.windows[1].remaining_percent, 58);

        let mismatch_acct = same_acct
            .replace("\"u-1\"", "\"u-2\"")
            .replacen("\"u-2\"", "\"u-1\"", 1);
        let ignored = parse_claude_account_cache(&mismatch_acct);
        assert!(ignored.windows.is_empty());
    }

    #[test]
    fn antigravity_cli_usage_e_statusline_claude_extraem_janelas_reais() {
        let agy_usage = br#"{"status":"SUCCESS","command":{"name":"usage","data":{"groups":[{"name":"Gemini Models","buckets":[{"id":"gemini-weekly","window":"weekly","remaining_fraction":0.4315,"reset_time":"2026-11-30T20:03:13Z"},{"id":"gemini-5h","window":"5h","remaining_fraction":0.3038,"reset_time":"2026-11-24T20:09:56Z"}]},{"name":"Claude and GPT models","buckets":[{"id":"3p-weekly","window":"weekly","remaining_fraction":1,"reset_time":"2026-12-01T20:08:42Z"},{"id":"3p-5h","window":"5h","remaining_fraction":1,"reset_time":"2026-11-25T01:08:42Z"}]}]}}}"#;
        let wins = parse_antigravity_usage_json(agy_usage);
        assert_eq!(wins.len(), 4);
        assert_eq!(wins[0].label, "5h Gemini");
        assert_eq!(wins[0].remaining_percent, 30);
        assert_eq!(wins[0].used_percent, 70);
        assert_eq!(wins[1].label, "Semanal Gemini");
        assert_eq!(wins[1].remaining_percent, 43);
        assert_eq!(wins[2].label, "5h Claude/GPT");
        assert_eq!(wins[2].remaining_percent, 100);
        assert_eq!(wins[3].label, "Semanal Claude/GPT");

        let card = build_antigravity_quota_card(
            &AntigravityLocalScan {
                sessions: Vec::new(),
                running_ide: true,
                running_cli: false,
                model_hint: "Antigravity IDE".to_owned(),
                latest_epoch: Some(1_795_551_699),
            },
            Some(&AntigravityUsageProbe {
                windows: wins.clone(),
                probed_at_epoch: 1_795_551_699,
            }),
            None,
            "ok",
        );
        assert_eq!(card.status, "ready");
        assert_eq!(card.auth_badge, "agy CLI");
        assert_eq!(card.windows.len(), 4);

        let guard_timeout_card = build_antigravity_quota_card(
            &AntigravityLocalScan {
                sessions: Vec::new(),
                running_ide: true,
                running_cli: false,
                model_hint: String::new(),
                latest_epoch: None,
            },
            None,
            None,
            "timeout_guard",
        );
        assert_eq!(guard_timeout_card.status, "unavailable");
        assert!(guard_timeout_card.status_note.contains("anti-OAuth"));

        let unauth_card = build_antigravity_quota_card(
            &AntigravityLocalScan {
                sessions: Vec::new(),
                running_ide: false,
                running_cli: false,
                model_hint: String::new(),
                latest_epoch: None,
            },
            None,
            None,
            "empty_or_unauth",
        );
        assert_eq!(unauth_card.status, "needs_auth");
        assert!(unauth_card.status_note.contains("Entre na sua conta"));

        let claude_sl = r#"{"session_id":"s2","model":{"display_name":"Opus 4.1"},"rate_limits":{"five_hour":{"used_percentage":18.2,"resets_at":"2026-11-24T22:00:00Z"},"seven_day":{"used_percentage":42.0,"resets_at":"2026-11-30T10:00:00Z"}}}"#;
        let (_, _, _, _, model_lbl, _, sl_wins) = sanitize_hook_stdin_payload("claude", true, claude_sl);
        assert_eq!(model_lbl, "Opus 4.1");
        assert_eq!(sl_wins.len(), 2);
        assert_eq!(sl_wins[0].used_percent, 18);
        assert_eq!(sl_wins[1].remaining_percent, 58);

        let agy_sl = r#"{"email":"user@example.com","plan_tier":"pro","quota":{"gemini-weekly":{"remaining_fraction":0.40,"reset_time":"2026-11-30T20:03:13Z"},"gemini-5h":{"remaining_fraction":0.87,"reset_time":"2026-11-25T01:09:56Z"},"3p-weekly":{"remaining_fraction":1,"reset_time":"2026-12-01T20:54:52Z"},"3p-5h":{"remaining_fraction":1,"reset_time":"2026-11-25T01:54:52Z"}}}"#;
        let (_, _, _, _, _, agy_plan, agy_sl_wins) =
            sanitize_hook_stdin_payload("antigravity", true, agy_sl);
        assert_eq!(agy_plan, "Pro");
        assert_eq!(agy_sl_wins.len(), 4);
        assert_eq!(agy_sl_wins[0].id, "gemini-5h");
        assert_eq!(agy_sl_wins[0].remaining_percent, 87);
        assert_eq!(agy_sl_wins[1].id, "gemini-weekly");
        assert_eq!(agy_sl_wins[1].used_percent, 60);
    }

    #[test]
    fn statusline_antigravity_limpa_pausa_e_cooldown_anteriores() {
        let handle = AiTelemetryHandle::open(
            None,
            OperationalLogger::unavailable(),
            &GadgetsAiConfigV1 {
                antigravity_enabled: false,
                claude_enabled: false,
                codex_enabled: false,
                chatgpt_enabled: false,
                github_enabled: false,
                ..GadgetsAiConfigV1::default()
            },
        );
        {
            let mut guard = handle.inner.cli_cache.lock().expect("lock cli_cache");
            guard.antigravity_consecutive_failures = 2;
            guard.antigravity_cooldown_until_epoch = current_unix_epoch_sec() + 3_600;
            guard.antigravity_paused_until_manual_or_hook = true;
            guard.antigravity_last_outcome = "empty_or_unauth";
        }
        let body = build_sanitized_hook_http_json(
            "antigravity",
            true,
            r#"{"plan_tier":"pro","quota":{"gemini-5h":{"remaining_fraction":0.75,"reset_time":"2026-11-25T01:09:56Z"}}}"#,
        );
        handle
            .ingest_hook_event(body.as_bytes())
            .expect("ingest statusline");
        let guard = handle.inner.cli_cache.lock().expect("lock cli_cache");
        assert_eq!(guard.antigravity_consecutive_failures, 0);
        assert_eq!(guard.antigravity_cooldown_until_epoch, 0);
        assert!(!guard.antigravity_paused_until_manual_or_hook);
        assert_eq!(guard.antigravity_last_outcome, "statusline");
    }
}
