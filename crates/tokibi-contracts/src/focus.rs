use serde::{Deserialize, Serialize};

/// Identificador estável do contrato versionado do módulo Foco + Pomodoro.
pub const FOCUS_CONTRACT_ID: &str = "tokibi.focus.pomodoro";
/// Versão atual do esquema compartilhado entre Core, Tauri e frontend.
pub const FOCUS_SCHEMA_VERSION: u16 = 1;
/// Comprimento máximo em caracteres Unicode permitido para a intenção da sessão.
pub const FOCUS_MAX_INTENTION_CHARS: usize = 80;

/// Fases possíveis da máquina de estados de Foco + Pomodoro.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum FocusPhaseV1 {
    /// Pronto para iniciar um bloco com duração e intenção configuráveis.
    Ready,
    /// Bloco de foco ativo com cronômetro em andamento.
    Focusing,
    /// Bloco de foco pausado manualmente antes de atingir zero.
    Paused,
    /// Intervalo curto após concluir os blocos 1, 2 ou 3 do ciclo.
    ShortBreak,
    /// Intervalo longo após concluir o 4º bloco do ciclo Pomodoro.
    LongBreak,
}

/// Resultado final persistido de uma sessão encerrada ou concluída.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum FocusSessionOutcomeV1 {
    /// Sessão concluída integralmente ou encerrada antecipadamente com >= 80% cumprido.
    Completed,
    /// Sessão abandonada manualmente antes do limite mínimo ou sem marcar conclusão antecipada.
    Interrupted,
}

/// Origem semântica de avisos emitidos ao fechar uma contagem regressiva.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum FocusCueKindV1 {
    /// Um bloco de foco atingiu o fim e preparou o intervalo seguinte.
    FocusCompleted,
    /// Um intervalo curto ou longo terminou.
    BreakCompleted,
}

/// Preferências persistentes do módulo Foco + Pomodoro.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FocusPreferencesV1 {
    /// Inicia automaticamente a pausa ou o próximo bloco ao terminar a etapa atual.
    pub auto_start: bool,
    /// Exibe lembretes contextuais de descanso no painel principal durante pausas.
    pub break_reminder: bool,
    /// Autoriza alerta sonoro suave sintetizado localmente ao concluir foco ou pausa.
    pub sound_enabled: bool,
    /// Meta diária em minutos focados exibida na barra de progresso (`15..=720`).
    pub daily_goal_minutes: u32,
}

impl Default for FocusPreferencesV1 {
    /// Retorna os valores padrão seguros alinhados à arquitetura aprovada.
    fn default() -> Self {
        Self {
            auto_start: false,
            break_reminder: true,
            sound_enabled: true,
            daily_goal_minutes: 120,
        }
    }
}

/// Registro individual de uma sessão salva no histórico local.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FocusSessionRecordV1 {
    /// Identificador único estável da sessão (`focus-<epoch>-<seq>`).
    pub id: String,
    /// Data civil local no formato `"YYYY-MM-DD"`.
    pub date: String,
    /// Horário resumido local no formato `"HH:MM"`.
    pub time_label: String,
    /// Título sanitizado da intenção cumprida ou padrão `"Sessão de foco"`.
    pub intention: String,
    /// Duração originalmente planejada em minutos (`1..=180`).
    pub planned_minutes: u32,
    /// Minutos efetivamente focados computados ao concluir ou interromper.
    pub completed_minutes: u32,
    /// Quantidade de interrupções contabilizadas por pausa longa (>= 60s) ou múltiplas pausas.
    pub interruptions_count: u32,
    /// Desfecho final (`completed` ou `interrupted`).
    pub outcome: FocusSessionOutcomeV1,
    /// Instante UTC aproximado de início em segundos UNIX.
    pub started_at_epoch: i64,
    /// Instante UTC aproximado de término em segundos UNIX.
    pub finished_at_epoch: i64,
}

/// Estatísticas de dias consecutivos (*streak*) derivadas do histórico válido.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct FocusStreakStatsV1 {
    /// Dias seguidos válidos até hoje ou ontem.
    pub current_streak_days: u32,
    /// Maior sequência histórica já atingida no histórico local.
    pub best_streak_days: u32,
    /// Última data `"YYYY-MM-DD"` que cumpriu o critério de dia válido.
    pub last_valid_date: Option<String>,
}

/// Estado completo e sanitizado consumido em tempo real pela moldura principal, Top Notch e Notch da taskbar.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FocusStateV1 {
    /// Identificador fixo do contrato (`"tokibi.focus.pomodoro"`).
    pub contract: String,
    /// Versão atual do schema (`1`).
    pub schema_version: u16,
    /// Fase atual da máquina de estados.
    pub phase: FocusPhaseV1,
    /// Indica se o cronômetro está ativamente decrementando segundos no momento (`Focusing` ou pausa em curso).
    pub is_running: bool,
    /// Quantidade de blocos já concluídos dentro do ciclo de 4 (`0..=4`).
    pub cycle_completed: u8,
    /// Passo atual exibido na interface (`1..=4`).
    pub cycle_step: u8,
    /// Texto da intenção da sessão atual (máximo 80 caracteres).
    pub intention: String,
    /// Duração configurada para blocos de foco em minutos (`1..=180`).
    pub focus_minutes: u32,
    /// Duração configurada para o descanso atual/próximo em minutos (`1..=15`).
    pub break_minutes: u32,
    /// Duração prevista da próxima pausa sugerida após este ciclo (`5` ou `15` min).
    pub next_break_minutes: u32,
    /// Total de segundos do bloco ou pausa atual.
    pub total_seconds: u32,
    /// Segundos restantes do bloco ou pausa atual.
    pub remaining_seconds: u32,
    /// Proporção concluída entre `0.0` (início) e `1.0` (fim).
    pub progress_ratio: f64,
    /// Interrupções contabilizadas no bloco atual.
    pub current_interruptions: u32,
    /// `true` quando o bloco em andamento/pausado já atingiu >= 80% para conclusão antecipada.
    pub can_complete_early: bool,
    /// Total de sessões concluídas na data local de hoje.
    pub today_sessions_count: u32,
    /// Soma de minutos concluídos hoje.
    pub today_minutes: u32,
    /// Soma de interrupções registradas nas sessões de hoje.
    pub today_interruptions: u32,
    /// Preferências ativas do usuário.
    pub preferences: FocusPreferencesV1,
    /// Estatísticas de ofensiva de dias consecutivos.
    pub streak: FocusStreakStatsV1,
    /// Últimas sessões do dia atual ordenadas da mais recente para a mais antiga (máximo 10).
    pub today_sessions: Vec<FocusSessionRecordV1>,
}

/// Barra agregada de minutos para o gráfico de histórico por período.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FocusHistoryBucketV1 {
    /// Rótulo curto exibido no eixo horizontal (`"Seg"`, `"14"`, `"08"`, etc.).
    pub label: String,
    /// Soma de minutos concluídos naquele dia ou faixa horária.
    pub minutes: u32,
}

/// Resposta fechada da consulta de histórico (`today`, `7` ou `30` dias).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FocusHistoryRangeV1 {
    /// Janela consultada (`"today"`, `"7"` ou `"30"`).
    pub period: String,
    /// Total de sessões dentro da janela.
    pub total_sessions: u32,
    /// Quantidade de sessões concluídas.
    pub completed_sessions: u32,
    /// Total de minutos acumulados nas sessões da janela.
    pub total_minutes: u32,
    /// Colunas do gráfico de barras para o período.
    pub buckets: Vec<FocusHistoryBucketV1>,
    /// Lista ordenada das sessões mais recentes dentro do período.
    pub entries: Vec<FocusSessionRecordV1>,
}

/// Evento leve emitido ao concluir um bloco de foco ou pausa para som e realce nas superfícies.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FocusCueEventV1 {
    /// Tipo do aviso disparado (`focus_completed` ou `break_completed`).
    pub kind: FocusCueKindV1,
    /// Fase de destino assumida imediatamente após o término.
    pub next_phase: FocusPhaseV1,
    /// Duração do bloco ou pausa que acabou de encerrar em minutos.
    pub minutes: u32,
    /// Título sanitizado da intenção concluída ou etiqueta da pausa.
    pub intention: String,
    /// Indica se o alerta sonoro está habilitado nas preferências no momento da transição.
    pub sound_enabled: bool,
}

/// Envelope versionado persistido localmente em `focus-pomodoro-v1.json`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FocusPersistedDataV1 {
    /// Versão do formato persistido para rejeição segura de esquemas futuros desconhecidos.
    pub schema_version: u16,
    /// Última duração configurada para foco em minutos.
    pub focus_minutes: u32,
    /// Último texto de intenção configurado pelo usuário.
    pub intention: String,
    /// Quantidade de blocos concluídos no ciclo Pomodoro corrente (`0..=4`).
    pub cycle_completed: u8,
    /// Preferências do módulo.
    pub preferences: FocusPreferencesV1,
    /// Histórico ordenado do registro mais recente para o mais antigo.
    pub history: Vec<FocusSessionRecordV1>,
    /// Estatísticas de ofensiva calculadas a partir do histórico válido.
    pub streak: FocusStreakStatsV1,
}

impl Default for FocusPersistedDataV1 {
    /// Estado limpo inicial antes da primeira sessão do usuário.
    fn default() -> Self {
        Self {
            schema_version: FOCUS_SCHEMA_VERSION,
            focus_minutes: 25,
            intention: String::new(),
            cycle_completed: 0,
            preferences: FocusPreferencesV1::default(),
            history: Vec::new(),
            streak: FocusStreakStatsV1::default(),
        }
    }
}
