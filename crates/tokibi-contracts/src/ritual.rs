use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// Identificador estável do contrato versionado do módulo Ritual Diário.
pub const RITUAL_CONTRACT_ID: &str = "tokibi.ritual.daily";
/// Identificador estável do canal fechado de alertas do módulo Ritual Diário.
pub const RITUAL_CUE_CONTRACT_ID: &str = "tokibi.ritual.cue";
/// Versão atual do esquema compartilhado entre Core, Tauri e interface.
pub const RITUAL_SCHEMA_VERSION: u16 = 1;
/// Comprimento máximo em caracteres Unicode permitido para o título do ritual.
pub const RITUAL_MAX_TITLE_CHARS: usize = 80;
/// Quantidade máxima de rituais mantidos no módulo para limitar o arquivo local.
pub const RITUAL_MAX_ITEMS: usize = 80;
/// Quantidade máxima de pilares (modelos + personalizados) permitida no módulo.
pub const RITUAL_MAX_PILLARS: usize = 24;
/// Comprimento máximo em caracteres Unicode permitido para o nome do pilar.
pub const RITUAL_MAX_PILLAR_LABEL_CHARS: usize = 32;

/// Os cinco pilares organizadores padrão do Ritual Diário unificado (Saúde + Hábitos).
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "snake_case")]
pub enum RitualPillarV1 {
    /// Planejamento, commits e entregas diárias de desenvolvimento.
    Dev,
    /// Testes automatizados, revisão e segurança.
    Quality,
    /// Blocos de trabalho profundo e atenção sustentada.
    Focus,
    /// Hidratação, descanso visual 20-20-20, postura, medicação e movimento.
    Health,
    /// Rotinas pessoais fora do trabalho.
    Personal,
}

impl RitualPillarV1 {
    /// Retorna a chave ASCII canônica correspondente ao pilar modelo.
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Dev => "dev",
            Self::Quality => "quality",
            Self::Focus => "focus",
            Self::Health => "health",
            Self::Personal => "personal",
        }
    }
}

/// Definição configurável (modelo padrão ou personalizada) de um pilar do Ritual Diário.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RitualPillarDefinitionV1 {
    /// Identificador ASCII estável do pilar (`"health"`, `"focus"`, `"dev"`, `"quality"`, `"personal"` ou `"pillar-..."`).
    pub id: String,
    /// Rótulo legível apresentado nos filtros, grupos e seleção (`2..=32` caracteres).
    pub label: String,
    /// Cor hexadecimal `#RRGGBB` associada ao pilar nos indicadores visuais.
    pub color: String,
    /// Chave fechada de relíquia Dark Fantasy usada como emblema do pilar.
    pub relic_key: String,
    /// `true` para os cinco modelos padrão do Tokibi; `false` para pilares cadastrados pelo usuário.
    pub is_builtin: bool,
}

/// Entrada validada vinda da interface para criar um novo pilar ou ajustar cor/rótulo existente.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RitualPillarUpsertInputV1 {
    /// Identificador do pilar ao editar cor/nome; `None` cadastra um novo pilar personalizado.
    pub id: Option<String>,
    /// Nome legível (`2..=32` caracteres após `trim`).
    pub label: String,
    /// Cor hexadecimal validada no formato `#RRGGBB`.
    pub color: String,
    /// Chave opcional da relíquia Dark Fantasy representante do pilar.
    pub relic_key: Option<String>,
}

/// As três mecânicas visuais e comportamentais suportadas por cada ritual.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum RitualMechanicV1 {
    /// Conclusão única diária (marcável/desmarcável).
    Check,
    /// Meta incremental diária com botões `-` / `+` até `daily_target`.
    Counter,
    /// Contagem regressiva por intervalo em minutos ou disparo em horário fixo `HH:MM`.
    Timer,
}

/// Estado de execução em tempo real de um ritual.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum RitualStatusV1 {
    /// Ritual ativo no dia corrente e aguardando conclusão ou contagem.
    Active,
    /// Timer pausado automaticamente enquanto o sistema está ocioso (>= 5 min sem input).
    IdlePaused,
    /// Timer venceu e aguarda ação (concluir, guia ou adiar).
    Due,
    /// Timer vencido adiado temporariamente até expirar `snooze_minutes`.
    Snoozed,
    /// Meta diária do ritual concluída no dia corrente.
    CompletedToday,
}

/// Primeiro dia da semana usado para alinhar os pontos semanais e o gráfico de ritmo.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum RitualWeekStartV1 {
    /// Semana iniciando na segunda-feira.
    #[default]
    Monday,
    /// Semana iniciando no domingo.
    Sunday,
}

/// Configuração de disparo temporal de um ritual (`timer` ou lembrete opcional em `counter`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RitualTriggerV1 {
    /// Intervalo recorrente em minutos (`1..=1440`); `None` quando não há lembrete cíclico.
    pub interval_minutes: Option<u32>,
    /// Lista de horários fixos locais no formato `"HH:MM"` (`00:00`..`23:59`).
    pub fixed_times: Vec<String>,
    /// Dias da semana ativos (`0` = domingo .. `6` = sábado).
    pub days_of_week: Vec<u8>,
}

/// Regras de notificação e comportamento de pausa por ociosidade de um ritual.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RitualRulesV1 {
    /// Habilita lembretes e contagem ativa para este ritual.
    pub enabled: bool,
    /// Pausa contagem e zera tempo contínuo quando o PC fica ocioso (>= 5 min).
    pub pause_on_idle: bool,
    /// Mantém prioridade mesmo quando o modo foco estiver ativo (ex.: medicação).
    pub is_persistent: bool,
    /// Duração guiada opcional em segundos (`0..=600`, ex.: `20` para 20-20-20).
    pub guided_duration_sec: u32,
    /// Minutos padrão aplicados ao acionar "Adiar" (`1..=120`).
    pub snooze_minutes: u32,
}

/// Estado mutável do ritual para apresentação na interface e superfícies Notch.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RitualRuntimeStateV1 {
    /// Situação operacional corrente calculada pelo núcleo.
    pub status: RitualStatusV1,
    /// Repetições concluídas hoje (`0..=daily_target`).
    pub current_count: u32,
    /// Alvo diário em repetições ou ciclos (`1..=99`).
    pub daily_target: u32,
    /// Dias consecutivos válidos mantendo este ritual.
    pub streak_days: u32,
    /// Segundos restantes até o próximo vencimento de timer; `None` para check/contador puro.
    pub remaining_seconds: Option<u32>,
    /// Timestamp UNIX (s) do término da soneca ativa; `None` quando não adiado.
    pub snoozed_until_epoch: Option<i64>,
    /// Marcadores booleanos dos 7 dias da semana corrente na ordem configurada em `week_start`.
    pub week: [bool; 7],
}

/// Registro completo de um ritual apresentado à UI.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RitualItemV1 {
    /// Identificador estável interno do ritual (ASCII seguro).
    pub id: String,
    /// Nome legível validado (`2..=80` caracteres).
    pub title: String,
    /// Chave fechada do ícone escolhido (ou emoji curado compatível com a prévia).
    pub icon: String,
    /// Identificador do pilar organizador na grade (modelo ou personalizado).
    pub pillar: String,
    /// Mecânica comportamental (`check`, `counter` ou `timer`).
    pub mechanic: RitualMechanicV1,
    /// Legenda curta derivada pelo domínio (frequência/regra do item).
    pub detail: String,
    /// Configuração de intervalos e horários fixos.
    pub trigger: RitualTriggerV1,
    /// Regras de notificação, ociosidade e protocolo guiado.
    pub rules: RitualRulesV1,
    /// Estado de progresso, timer, soneca e ritmo semanal.
    pub state: RitualRuntimeStateV1,
}

/// Entrada validada vinda da interface para criar ou atualizar um ritual existente.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RitualUpsertInputV1 {
    /// Identificador existente ao editar; `None` cria novo registro.
    pub id: Option<String>,
    /// Nome do ritual (`2..=80` caracteres após `trim`).
    pub title: String,
    /// Identificador fechado do ícone curado.
    pub icon: String,
    /// Identificador do pilar organizador selecionado (modelo ou personalizado).
    pub pillar: String,
    /// Mecânica selecionada no formulário.
    pub mechanic: RitualMechanicV1,
    /// Meta diária (`1` para check, `1..=99` para counter, `1..=24` para timer).
    pub daily_target: u32,
    /// Intervalo opcional em minutos (`1..=1440`) quando aplicável.
    pub interval_minutes: Option<u32>,
    /// Horário fixo opcional `"HH:MM"` quando o timer usa disparo fixo.
    pub fixed_time: Option<String>,
    /// Duração guiada opcional em segundos (`0..=600`).
    pub guided_duration_sec: u32,
    /// Se lembretes e contagem estão ativos.
    pub enabled: bool,
    /// Se pausa durante ociosidade do Windows.
    pub pause_on_idle: bool,
    /// Se o lembrete é persistente.
    pub is_persistent: bool,
}

/// Preferências globais persistidas do módulo Ritual Diário.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RitualPreferencesV1 {
    /// Habilita notificações e alertas de atenção do módulo.
    pub notifications_enabled: bool,
    /// Pausa timers elegíveis e zera tempo contínuo quando o Windows fica ocioso.
    pub pause_on_idle: bool,
    /// Duração padrão do botão Adiar em minutos (`1..=120`).
    pub snooze_minutes: u32,
    /// Dia inicial da semana (`monday` ou `sunday`).
    pub week_start: RitualWeekStartV1,
    /// Limite sugerido de atividade contínua sem pausa em minutos (`15..=240`).
    pub continuous_limit_minutes: u32,
}

impl Default for RitualPreferencesV1 {
    fn default() -> Self {
        Self {
            notifications_enabled: true,
            pause_on_idle: true,
            snooze_minutes: 10,
            week_start: RitualWeekStartV1::Monday,
            continuous_limit_minutes: 60,
        }
    }
}

/// Telemetria do sistema e próximo vencimento relevante exposta para UI e Notch.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RitualTelemetryV1 {
    /// `true` quando o Windows reportou ociosidade igual ou superior a 5 minutos.
    pub is_idle: bool,
    /// Segundos contínuos em atividade no PC desde a última pausa ou retorno de ociosidade.
    pub continuous_work_seconds: u32,
    /// Limite diário configurado de minutos contínuos antes de sugerir descanso.
    pub continuous_limit_minutes: u32,
    /// Identificador do primeiro ritual atualmente vencido (`due`), se existir.
    pub active_due_ritual_id: Option<String>,
    /// Identificador do próximo ritual com timer ativo/adiado ou vencido.
    pub next_reminder_ritual_id: Option<String>,
    /// Título do próximo lembrete exibido nos cartões de resumo.
    pub next_reminder_title: Option<String>,
    /// Segundos restantes até o próximo lembrete (`0` quando já vencido).
    pub next_reminder_seconds: Option<u32>,
}

/// Métricas agregadas de conclusão do dia no cabeçalho do módulo e Notch.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RitualSummaryV1 {
    /// Quantidade de rituais concluídos hoje (`is_complete`).
    pub completed_today: u32,
    /// Total de rituais ativos configurados no módulo.
    pub total_active: u32,
    /// Percentual inteiro (`0..=100`) de conclusão diária.
    pub percent: u8,
    /// Maior sequência atual em dias entre os rituais cadastrados.
    pub best_streak_days: u32,
    /// Índice (`0..=6`) do dia corrente dentro dos eixos semanais da interface.
    pub today_weekday_index: u8,
}

/// Coluna do gráfico semanal do Ritual Diário.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RitualDayBucketV1 {
    /// Rótulo abreviado do dia (`Seg`..`Dom`).
    pub label: String,
    /// Quantidade de conclusões registradas nessa data.
    pub completed_count: u32,
    /// Referência diária atual para escala relativa da barra.
    pub total_count: u32,
    /// `true` para a coluna correspondente ao dia local corrente.
    pub is_today: bool,
}

/// Célula do mapa de consistência real dos últimos 84 dias (12 semanas).
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RitualHeatmapCellV1 {
    /// Data civil `"YYYY-MM-DD"`.
    pub date: String,
    /// Número de conclusões registradas na data.
    pub count: u32,
    /// Intensidade normalizada (`0..=4`) para coloração da grade.
    pub level: u8,
}

/// Próximo lembrete resumido no widget "Pausa consciente".
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RitualNextReminderV1 {
    /// Identificador estável do ritual.
    pub ritual_id: String,
    /// Nome do ritual exibido na lista lateral.
    pub title: String,
    /// Identificador do pilar semântico para coloração do marcador.
    pub pillar: String,
    /// Situação atual (`active`, `idle_paused`, `due`, `snoozed`).
    pub status: RitualStatusV1,
    /// Segundos restantes até disparar (`Some(0)` se `due`).
    pub remaining_seconds: Option<u32>,
    /// `true` quando o lembrete já venceu e precisa de atenção.
    pub due_now: bool,
}

/// Retorno completo do estado sincronizado entre backend Rust e frontend TypeScript.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RitualSnapshotV1 {
    /// Identificador do contrato (`tokibi.ritual.daily`).
    pub contract: &'static str,
    /// Versão do contrato (`1`).
    pub schema_version: u16,
    /// Data civil local atual `"YYYY-MM-DD"`.
    pub today_date: String,
    /// Resumo diário de conclusão e sequência.
    pub summary: RitualSummaryV1,
    /// Telemetria do sistema operacional e próximo aviso.
    pub telemetry: RitualTelemetryV1,
    /// Lista ordenada de pilares (modelos + personalizados) configurados no módulo.
    pub pillars: Vec<RitualPillarDefinitionV1>,
    /// Lista ordenada de rituais com estado e histórico semanal.
    pub rituals: Vec<RitualItemV1>,
    /// Série dos 7 dias da semana corrente derivada do histórico real.
    pub week_chart: Vec<RitualDayBucketV1>,
    /// Grade de consistência dos últimos 84 dias derivada do histórico real.
    pub heatmap_84: Vec<RitualHeatmapCellV1>,
    /// Até 3 próximos lembretes ordenados por urgência.
    pub next_up: Vec<RitualNextReminderV1>,
    /// Preferências ativas do módulo.
    pub preferences: RitualPreferencesV1,
}

/// Tipo fechado de aviso emitido pelo motor de Ritual Diário.
#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum RitualCueKindV1 {
    /// Um timer atingiu zero ou horário fixo programado.
    RitualDue,
    /// Um ritual foi concluído no dia.
    RitualCompleted,
    /// O usuário registrou uma pausa consciente zerando o tempo contínuo.
    PauseRegistered,
    /// Timers pausaram automaticamente devido à ociosidade do sistema.
    IdlePaused,
    /// Timers retomaram após retorno da atividade do usuário.
    IdleResumed,
}

/// Evento fechado publicado no barramento Tauri para janela principal, Top Notch e `notch-widget`.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RitualCueEventV1 {
    /// Identificador do contrato (`tokibi.ritual.cue`).
    pub contract: &'static str,
    /// Versão do contrato (`1`).
    pub schema_version: u16,
    /// Categoria fechada do evento ocorrido.
    pub kind: RitualCueKindV1,
    /// Identificador do ritual relacionado (vazio em eventos globais como ociosidade).
    pub ritual_id: String,
    /// Título do ritual relacionado para alerta visual.
    pub title: String,
    /// Identificador do pilar de origem do ritual.
    pub pillar: String,
    /// Duração em segundos do protocolo guiado quando houver.
    pub guided_duration_sec: u32,
    /// Indica se avisos sonoros/visuais estão habilitados nas preferências.
    pub notifications_enabled: bool,
    /// `true` quando o lembrete deve permanecer visível com prioridade.
    pub is_persistent: bool,
}

/// Forma persistida mínima de cada ritual em `AppLocalData/ritual-daily-v1.json`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RitualPersistedItemV1 {
    pub id: String,
    pub title: String,
    pub icon: String,
    pub pillar: String,
    pub mechanic: RitualMechanicV1,
    pub trigger: RitualTriggerV1,
    pub rules: RitualRulesV1,
    pub status: RitualStatusV1,
    pub current_count: u32,
    pub daily_target: u32,
    pub remaining_seconds: Option<u32>,
    pub snoozed_until_epoch: Option<i64>,
    #[serde(default)]
    pub fixed_fired_date: Option<String>,
}

/// Envelope versionado gravado atomicamente em `AppLocalData/ritual-daily-v1.json`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RitualPersistedDataV1 {
    /// Versão do esquema (`1`).
    pub schema_version: u16,
    /// Rituais salvos pelo usuário (ou semeados na primeira inicialização).
    pub rituals: Vec<RitualPersistedItemV1>,
    /// Pilares configurados (modelos + criados pelo usuário).
    #[serde(default)]
    pub pillars: Vec<RitualPillarDefinitionV1>,
    /// Preferências globais do módulo.
    pub preferences: RitualPreferencesV1,
    /// Mapa `ritual_id -> lista ordenada de datas YYYY-MM-DD concluídas` (histórico limitado a 120 dias).
    #[serde(default)]
    pub completion_dates_by_ritual: BTreeMap<String, Vec<String>>,
    /// Contagem total de ações concluídas por data civil `"YYYY-MM-DD"` (para semana e heatmap real de 84 dias).
    #[serde(default)]
    pub daily_counts_by_date: BTreeMap<String, u32>,
    /// Última data civil observada pelo motor para detectar virada de dia.
    #[serde(default)]
    pub last_reset_date: String,
    /// Última marca de tempo contínuo ativo em segundos antes de encerrar ou reiniciar.
    #[serde(default)]
    pub continuous_work_seconds: u32,
    /// Contador monotônico local usado na geração de novos IDs.
    #[serde(default)]
    pub next_sequence: u64,
}
