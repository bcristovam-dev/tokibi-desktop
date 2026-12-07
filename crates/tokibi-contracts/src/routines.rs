//! Contratos versionados do módulo Rotinas do Usuário & Demandas COMM.
//!
//! Define envelopes, estruturas de rotina (`user_flow`, `script`, `claude`, `gemini`),
//! passos permitidos por allowlist, migração auditável de comandos legados, histórico ROI
//! e projeções COMM sem expor segredos ou tokens à interface WebView.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// Identificador estável do contrato versionado do executor e catálogo de Rotinas.
pub const ROUTINES_CONTRACT_ID: &str = "tokibi.routines.command";
/// Identificador estável do contrato versionado do subdomínio Demandas COMM.
pub const COMM_TASKS_CONTRACT_ID: &str = "tokibi.comm.tasks.command";
/// Versão atual do esquema compartilhado entre `tokibi-contracts`, `tokibi-core`, Tauri e UI.
pub const ROUTINES_SCHEMA_VERSION: u16 = 1;
/// Nome do evento fechado emitido às janelas autorizadas sempre que o estado de Rotinas muda.
pub const ROUTINES_STATE_EVENT: &str = "tokibi-routines-state";
/// Nome do evento fechado para streaming incremental de linhas no console ao vivo de Rotinas.
pub const ROUTINES_LOG_EVENT: &str = "tokibi-routines-log";

/// Limite máximo de rotinas mantidas simultaneamente para manter persistência e leitura rápidas.
pub const ROUTINES_MAX_ITEMS: usize = 80;
/// Limite máximo de passos encadeados dentro de um `user_flow`.
pub const ROUTINES_MAX_STEPS: usize = 16;
/// Teto histórico do registro global cronológico (`globalLog`), equivalente ao legado.
pub const ROUTINES_MAX_GLOBAL_LOG: usize = 50;
/// Teto histórico de linhas armazenadas no console ao vivo em memória/snapshot.
pub const ROUTINES_MAX_TERMINAL_LINES: usize = 120;
/// Teto histórico de demandas COMM persistidas localmente (`MAX_HISTORY` legado = 300).
pub const ROUTINES_MAX_COMM_HISTORY: usize = 300;
/// Limite máximo de rotinas fixadas para acionamento rápido no Top Notch, `notch-widget` e Mobile.
pub const ROUTINES_MAX_PINNED_NOTCH: usize = 4;
/// Limite de pastas cadastradas para organização reversível segura (`SafeFolderTidy`).
pub const ROUTINES_MAX_SAFE_FOLDERS: usize = 16;
/// Limite de tamanho do buffer acumulado por stream de saída (`256 KiB` = `262144` bytes).
pub const ROUTINES_MAX_STREAM_BYTES: usize = 262_144;
/// Limite máximo de caracteres no preview textual salvo no histórico por execução.
pub const ROUTINES_MAX_STDOUT_PREVIEW_CHARS: usize = 1000;
/// Timeout padrão de execução de scripts e processos em milissegundos (`10 minutos`).
pub const ROUTINES_DEFAULT_TIMEOUT_MS: u32 = 600_000;

/// Tipos principais suportados por uma rotina cadastrada no Tokibi.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum RoutineKindV1 {
    /// Fluxo visual do usuário composto apenas por passos fechados na allowlist.
    UserFlow,
    /// Script local Windows validado por extensão (`.ps1`, `.js`, `.py`, `.bat`, `.cmd`).
    Script,
    /// Automação com prompt não interativo via Claude Code CLI ou chave do Cofre Windows.
    Claude,
    /// Automação com prompt Gemini via chave salva exclusivamente no Cofre Windows.
    Gemini,
}

impl RoutineKindV1 {
    /// Retorna rótulo curto em PT-BR para exibição consistente em listas e relatórios.
    pub const fn badge_label(self) -> &'static str {
        match self {
            Self::UserFlow => "Fluxo",
            Self::Script => "Script",
            Self::Claude => "Claude",
            Self::Gemini => "Gemini",
        }
    }
}

/// Variantes fechadas de passo dentro de um `user_flow` (sem shell genérico).
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum RoutineStepKindV1 {
    /// Ação interna nomeada entre módulos do próprio Tokibi (`focus:start:25`, `ritual:pause`, etc.).
    Internal,
    /// Aplicativo Windows previamente validado na allowlist (caminho/executável explícito sem shell).
    App,
    /// URL `https://` validada para abertura segura no navegador padrão.
    Url,
    /// Organização reversível em pasta cadastrada explicitamente pelo usuário (move antigos para `Arquivo/`).
    Folder,
    /// Execução encadeada de arquivo de script estruturado com extensão permitida.
    Script,
    /// Execução de passo com prompt IA via provedor autorizado.
    Ai,
}

/// Estado final ou transitório de uma execução individual de rotina.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum RoutineExecutionStatusV1 {
    /// Nenhuma execução recente ativa.
    Idle,
    /// Processo ou sequência em execução no trabalhador nativo.
    Running,
    /// Última execução concluída com código zero / passos confirmados.
    Success,
    /// Falha controlada com código estável.
    Error,
    /// Cancelamento solicitado pelo usuário (`ROUTINE_CANCELLED`).
    Cancelled,
}

/// Classificação auditável gerada pelo analisador de migração de comandos legados.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum RoutineLegacyMigrationStatusV1 {
    /// Comando simples tokenizável sem operadores de shell, elegível à conversão automática.
    Ready,
    /// Contém built-in de shell, redirecionamento, pipes ou variáveis `%VAR%`; exige revisão manual.
    ManualReview,
    /// Cadastro já utiliza formato estruturado (`executable` + `commandArgs` ou fluxo).
    NotNeeded,
}

/// Nível de severidade das linhas emitidas ao terminal ao vivo.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum RoutineLogLevelV1 {
    Info,
    Stdout,
    Warn,
    Stderr,
}

/// Canal de origem das demandas avulsas registradas em Demandas COMM.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum CommOriginV1 {
    WhatsApp,
    Teams,
    #[serde(rename = "E-mail")]
    Email,
    #[serde(rename = "Reunião")]
    Reuniao,
    Outro,
}

impl CommOriginV1 {
    /// Converte para texto legível exibido no histórico e resumo semanal Markdown.
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::WhatsApp => "WhatsApp",
            Self::Teams => "Teams",
            Self::Email => "E-mail",
            Self::Reuniao => "Reunião",
            Self::Outro => "Outro",
        }
    }
}

/// Nível de prioridade aceito no registro de Demandas COMM e mapeado para o ClickUp.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum CommPriorityV1 {
    Low,
    Medium,
    High,
    Urgent,
}

impl CommPriorityV1 {
    /// Retorna nome textual estável e converte para código numérico do ClickUp API v2 (`1=urgent..4=low`).
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Low => "low",
            Self::Medium => "medium",
            Self::High => "high",
            Self::Urgent => "urgent",
        }
    }

    /// Converte prioridade para código inteiro esperado pelo endpoint ClickUp v2.
    pub const fn clickup_priority_code(self) -> u8 {
        match self {
            Self::Urgent => 1,
            Self::High => 2,
            Self::Medium => 3,
            Self::Low => 4,
        }
    }
}

/// Identificador fechado de segredos administrados pelo Cofre Windows em Rotinas.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum RoutineVaultSecretKindV1 {
    /// Token pessoal ClickUp para criação e consulta de listas COMM.
    ClickupToken,
    /// Chave de API do provedor Gemini para prompts `gemini`.
    GeminiApiKey,
    /// Chave de API da Anthropic caso o usuário use fallback via API.
    ClaudeApiKey,
}

/// Definição de um passo individual pertencente a um Fluxo do Usuário.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RoutineStepV1 {
    /// Identificador único dentro do fluxo.
    pub id: String,
    /// Variante fechada de passo permitida na allowlist.
    pub kind: RoutineStepKindV1,
    /// Destino validado (ex.: ação `focus:start:50`, caminho `.ps1`, URL `https://` ou nome da pasta segura).
    pub target: String,
    /// Observação descritiva exibida no cartão expansível.
    pub note: String,
    /// Argumentos opcionais já validados sem sintaxe de shell.
    pub args: Vec<String>,
}

/// Cadastro completo de pasta autorizada para organização reversível (`SafeFolderTidy`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RoutineSafeFolderV1 {
    /// Identificador estável usado em passos `folder`.
    pub id: String,
    /// Rótulo curto exibido no construtor visual (`Downloads`, `Triagem`, etc.).
    pub label: String,
    /// Caminho canônico absoluto da pasta autorizada no Windows.
    pub path: String,
    /// Idade mínima em dias para mover arquivos antigos para `<path>/Arquivo/`.
    pub min_age_days: u16,
    /// Lista fechada de extensões elegíveis para arquivamento reversível (sem ponto, minúsculas).
    pub extensions: Vec<String>,
}

/// Visão segura de uma rotina enviada para UI, Top Notch e `notch-widget`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RoutineDefinitionV1 {
    /// Identificador único estável da rotina.
    pub id: String,
    /// Nome exibido ao usuário (`2..=80` caracteres).
    pub name: String,
    /// Grupo visual (`Fluxos do Usuário`, `Automação com IA`, `Scripts Windows`, etc.).
    pub category: String,
    /// Tipo de execução associado.
    #[serde(rename = "type")]
    pub routine_type: RoutineKindV1,
    /// Estimativa de tempo manual economizado em minutos por execução concluída (`1..=120`).
    pub manual_minutes_estimate: u16,
    /// Quantidade de execuções bem-sucedidas contabilizadas na semana atual.
    pub runs_this_week: u32,
    /// Indica se aparece entre os gatilhos rápidos de 1 clique no Top Notch e `notch-widget` (máx. 4).
    pub pinned_notch: bool,
    /// Adia disparo agendado se o sistema reportar usuário ocioso (`>= 5 min`).
    pub skip_if_idle: bool,
    /// Horário agendado diário no formato `"HH:MM"` ou string vazia se manual.
    pub schedule_time: String,
    /// Dias da semana agendados (`0=Dom .. 6=Sáb`).
    pub schedule_days: Vec<u8>,
    /// Passos encadeados (aplicável quando `type == user_flow`).
    pub steps: Vec<RoutineStepV1>,
    /// Caminho local do script Windows permitido (`.ps1/.js/.py/.bat/.cmd`).
    pub file_path: String,
    /// Executável explícito após migração estruturada (opcional).
    pub executable: String,
    /// Lista fechada de argumentos estruturados passados sem concatenação em shell.
    pub command_args: Vec<String>,
    /// Argumentos ou preset rápido opcional (ex.: `MANHA`, `NOITE`, `PAPO_DE_CODE`, `DEV_POR_AI`).
    pub args: String,
    /// Prompt associado às rotinas de tipo IA (`claude` / `gemini`).
    pub prompt: String,
    /// Tempo limite em milissegundos para processos filhos (`1000..=3600000`).
    pub timeout_ms: u32,
    /// Sinaliza presença do campo legado `command` bloqueado aguardando migração segura.
    pub has_legacy_command: bool,
}

/// Representação interna persistida em disco no backend (pode conter `legacy_command` somente para diagnóstico).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PersistedRoutineItemV1 {
    pub definition: RoutineDefinitionV1,
    /// Campo legado `command` importado para revisão; bloqueado para execução até migração estruturada.
    pub legacy_command: Option<String>,
}

/// Diagnóstico individual de migração de um item legado com `command` livre.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RoutineLegacyMigrationItemV1 {
    pub id: String,
    pub name: String,
    pub status: RoutineLegacyMigrationStatusV1,
    /// Código/razão em texto legível PT-BR sobre elegibilidade ou motivo de revisão manual.
    pub reason: String,
    /// Executável detectado quando elegível à conversão automática.
    pub executable: Option<String>,
    /// Argumentos tokenizados separados do executável.
    pub command_args: Vec<String>,
    /// Indica se havia argumentos dinâmicos adicionais na rotina legada.
    pub has_dynamic_args: bool,
}

/// Estado da execução atualmente ativa em segundo plano.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RoutineActiveRunV1 {
    pub routine_id: String,
    pub routine_name: String,
    pub step_idx: u16,
    pub total_steps: u16,
    pub started_at_epoch_ms: i64,
    pub step_label: String,
}

/// Último resultado por ID de rotina mantido para cartões e retorno rápido.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RoutineRunHistoryItemV1 {
    pub last_run_at_epoch_ms: i64,
    pub duration_ms: u64,
    pub status: RoutineExecutionStatusV1,
    pub stdout_preview: String,
    pub error_code: Option<String>,
    pub error_message: Option<String>,
}

/// Registro individual no histórico global cronológico limitado a `50` entradas.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RoutineGlobalLogEntryV1 {
    pub entry_id: String,
    pub routine_id: String,
    pub name: String,
    pub kind_label: String,
    pub args_label: String,
    pub ran_at_epoch_ms: i64,
    pub duration_ms: u64,
    pub saved_minutes: u16,
    pub xp_awarded: u32,
    pub status: RoutineExecutionStatusV1,
    pub error_code: Option<String>,
}

/// Linha emitida para o terminal ao vivo de Rotinas (com payload já truncado e redigido).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RoutinesTerminalLineV1 {
    pub routine_id: Option<String>,
    pub level: RoutineLogLevelV1,
    pub text: String,
    pub timestamp_ms: i64,
}

/// Template pronto-para-adotar exposto na sub-aba `Templates & Construtor`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RoutineTemplateV1 {
    pub id: String,
    pub name: String,
    pub category: String,
    #[serde(rename = "type")]
    pub routine_type: RoutineKindV1,
    pub manual_minutes_estimate: u16,
    pub summary: String,
    pub pinned_notch: bool,
    pub schedule_time: String,
    pub schedule_days: Vec<u8>,
    pub steps: Vec<RoutineStepV1>,
    pub file_path: String,
    pub command_args: Vec<String>,
    pub args: String,
    pub prompt: String,
}

/// Oportunidade local detectada pelo otimizador de tempo sem leitura de conteúdo privado.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RoutineBottleneckV1 {
    pub id: String,
    pub title: String,
    pub detail: String,
    pub est_weekly_min: u16,
    /// `"adopt"` ou `"open-comm"`.
    pub action_kind: String,
    pub template_id: Option<String>,
}

/// Resumo próximo agendamento exibido no cabeçalho Bento e nas superfícies compactas.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RoutineNextScheduledV1 {
    pub routine_id: Option<String>,
    pub name: String,
    pub time: String,
    pub days_label: String,
}

/// Tempo semanal economizado separado por categoria.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RoutineMinutesByKindV1 {
    pub user_flows: u32,
    pub scripts: u32,
    pub ai_prompts: u32,
}

/// Estado projetado da configuração COMM (nunca contém o valor bruto do token ClickUp).
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CommClickUpConfigViewV1 {
    pub enabled: bool,
    pub list_id: String,
    /// Verdadeiro quando existe token ClickUp armazenado no Cofre Windows.
    pub has_token: bool,
    /// Verdadeiro quando `enabled`, `list_id` e token no Cofre estão prontos.
    pub configured: bool,
    /// Nome opcional da última lista validada no ClickUp.
    pub last_validated_list_name: String,
}

/// Candidato de lista ClickUp retornado para seleção na UI sem vazar tokens.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CommClickUpListCandidateV1 {
    pub id: String,
    pub name: String,
    pub location: String,
}

/// Registro persistido de uma demanda avulsa enviada via subdomínio COMM.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CommDemandEntryV1 {
    pub id: String,
    pub title: String,
    pub origin: CommOriginV1,
    pub priority: CommPriorityV1,
    pub requester: String,
    pub due_date: String,
    pub tags: Vec<String>,
    pub context: String,
    pub created_at_iso: String,
    pub clickup_id: String,
    pub clickup_url: String,
}

/// Resumo semanal em Markdown gerado a partir das demandas COMM da semana corrente.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CommWeeklySummaryV1 {
    pub count: u32,
    pub period_label: String,
    pub markdown: String,
}

/// Estado booleano de presença das credenciais no Cofre do Windows (sem expor valores).
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RoutinesVaultStatusV1 {
    pub has_clickup_token: bool,
    pub has_gemini_key: bool,
    pub has_claude_key: bool,
    pub vault_available: bool,
}

/// Fotografia completa entregue pelo backend ao frontend Desktop, Top Notch e `notch-widget`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RoutinesSnapshotV1 {
    pub contract: String,
    pub schema_version: u16,
    pub routines: Vec<RoutineDefinitionV1>,
    pub active_run: Option<RoutineActiveRunV1>,
    pub history_by_id: BTreeMap<String, RoutineRunHistoryItemV1>,
    pub global_log: Vec<RoutineGlobalLogEntryV1>,
    pub terminal_lines: Vec<RoutinesTerminalLineV1>,
    pub templates: Vec<RoutineTemplateV1>,
    pub bottlenecks: Vec<RoutineBottleneckV1>,
    pub legacy_migrations: Vec<RoutineLegacyMigrationItemV1>,
    /// Indica se `~/.tokibi/config.json` foi detectado localmente para importação opcional read-only.
    pub legacy_config_detected: bool,
    pub legacy_import_done: bool,
    pub safe_folders: Vec<RoutineSafeFolderV1>,
    pub dismissed_bottlenecks: Vec<String>,
    pub minutes_saved_week: u32,
    pub xp_earned_week: u32,
    pub minutes_by_kind: RoutineMinutesByKindV1,
    pub next_scheduled: RoutineNextScheduledV1,
    pub comm_config: CommClickUpConfigViewV1,
    pub comm_history: Vec<CommDemandEntryV1>,
    pub comm_weekly: CommWeeklySummaryV1,
    pub vault_status: RoutinesVaultStatusV1,
}

/// Entrada validada enviada pela interface para criar ou atualizar uma rotina/fluxo/script/IA.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RoutineUpsertInputV1 {
    /// Identificador existente para edição ou `None` para novo cadastro.
    pub id: Option<String>,
    /// Nome legível da rotina (`2..=80` caracteres).
    pub name: String,
    /// Categoria para agrupamento visual (`Fluxos do Usuário`, `Scripts Windows`, `Automação com IA`).
    pub category: Option<String>,
    /// Tipo fechado da rotina.
    #[serde(rename = "type")]
    pub routine_type: RoutineKindV1,
    /// Minutos manuais poupados estimados por execução (`1..=120`).
    pub manual_minutes_estimate: u16,
    /// Indica fixação nos atalhos do Notch/Mobile/ESP32 (máx. 4 simultâneas).
    pub pinned_notch: bool,
    /// Adiar disparo agendado quando o Windows estiver ocioso (`>= 5 min`).
    pub skip_if_idle: bool,
    /// Horário agendado `"HH:MM"` ou string vazia.
    pub schedule_time: String,
    /// Dias da semana agendados (`0=Dom .. 6=Sáb`).
    pub schedule_days: Vec<u8>,
    /// Passos estruturados (obrigatório quando `type == user_flow`).
    pub steps: Vec<RoutineStepV1>,
    /// Caminho local do script Windows quando `type == script`.
    pub file_path: String,
    /// Executável explícito já migrado (opcional).
    pub executable: String,
    /// Lista de argumentos estruturados sem concatenação shell.
    pub command_args: Vec<String>,
    /// Argumento auxiliar ou preset (`MANHA`, `NOITE`, etc.).
    pub args: String,
    /// Prompt estruturado para rotinas de tipo `claude` ou `gemini`.
    pub prompt: String,
    /// Tempo máximo de execução em milissegundos (`1000..=3600000`).
    pub timeout_ms: Option<u32>,
    /// Campo legado rejeitado em novos cadastros (`ROUTINE_COMMAND_DEPRECATED`).
    pub legacy_command: Option<String>,
}

/// Entrada para salvar configurações públicas do ClickUp na COMM (token vai em chamada separada do Cofre).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CommConfigUpdateInputV1 {
    pub enabled: bool,
    pub list_id: String,
    pub last_validated_list_name: Option<String>,
}

/// Opção resumida de lista do ClickUp descoberta via API v2 para preenchimento do seletor COMM.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CommClickUpListOptionV1 {
    pub id: String,
    pub name: String,
    pub space_name: String,
    pub folder_name: String,
}

/// Entrada validada para criação de Demanda COMM e envio opcional ao ClickUp.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CommCreateDemandInputV1 {
    pub title: String,
    pub origin: CommOriginV1,
    pub priority: CommPriorityV1,
    pub requester: String,
    pub due_date: String,
    pub tags: Vec<String>,
    pub context: String,
    /// Chave de idempotência para evitar criação dupla de card em cliques repetidos.
    pub idempotency_key: Option<String>,
}

/// Entrada somente escrita para gravar token/chave diretamente no Cofre de Credenciais do Windows.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoutineVaultSecretInputV1 {
    pub kind: RoutineVaultSecretKindV1,
    /// Texto secreto do token ou chave de API (nunca persistido em JSON nem ecoado nos retornos).
    pub secret_value: String,
}

/// Dados duráveis da configuração e catálogo de Rotinas gravados em `AppLocalData/routines-v1.json`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RoutinesPersistedConfigV1 {
    pub schema_version: u16,
    pub next_sequence: u64,
    pub routines: Vec<PersistedRoutineItemV1>,
    pub safe_folders: Vec<RoutineSafeFolderV1>,
    pub dismissed_bottlenecks: Vec<String>,
    pub legacy_import_done: bool,
    pub comm_enabled: bool,
    pub comm_list_id: String,
    pub comm_last_validated_list_name: String,
    pub comm_history: Vec<CommDemandEntryV1>,
}

/// Dados duráveis do histórico de execuções e ROI gravados em `AppLocalData/routines-history-v1.json`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RoutinesPersistedHistoryV1 {
    pub schema_version: u16,
    pub current_week_start: String,
    pub minutes_saved_week: u32,
    pub xp_earned_week: u32,
    pub history_by_id: BTreeMap<String, RoutineRunHistoryItemV1>,
    pub global_log: Vec<RoutineGlobalLogEntryV1>,
    /// Chaves idempotentes processadas recentemente (ex.: `schedule-<id>-YYYYMMDD` ou `idempotencyKey` da UI).
    pub processed_keys: Vec<String>,
}

/// Entrada sanitizada sem segredos extraída somente-leitura do `~/.tokibi/config.json` legado.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct LegacyConfigRoutineInputV1 {
    pub id: String,
    pub name: String,
    pub routine_type: String,
    pub file_path: String,
    pub executable: String,
    pub command_args: Vec<String>,
    pub args: String,
    pub prompt: String,
    pub schedule_time: String,
    pub schedule_days: Vec<u8>,
    pub legacy_command: String,
}
