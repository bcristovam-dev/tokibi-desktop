use serde::{Deserialize, Serialize};

/// Identificador estável do contrato versionado do Painel do Desenvolvedor.
pub const DEV_PANEL_CONTRACT_ID: &str = "tokibi.dev.panel";
/// Versão atual do esquema compartilhado entre Core, Tauri e frontend.
pub const DEV_PANEL_SCHEMA_VERSION: u16 = 1;
/// Evento emitido pelo runtime Tauri quando o snapshot do Painel do Desenvolvedor muda.
pub const DEV_PANEL_STATE_EVENT: &str = "tokibi-dev-panel-state";
/// Quantidade máxima de e-mails de autoria Git aceitos na configuração local.
pub const DEV_PANEL_MAX_EMAILS: usize = 8;
/// Quantidade máxima de repositórios locais monitorados pelo painel.
pub const DEV_PANEL_MAX_REPOS: usize = 16;
/// Comprimento máximo em caracteres aceito para o caminho de um repositório local.
pub const DEV_PANEL_MAX_PATH_CHARS: usize = 260;

/// Origem atual dos indicadores exibidos na visão Jornada & Código.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum DevPanelDataModeV1 {
    /// Dados demonstrativos alinhados à prévia visual quando nenhuma pasta Git local foi vinculada.
    Demonstrative,
    /// Métricas agregadas diretamente por leitura somente-leitura dos repositórios Git configurados.
    LocalGit,
}

/// Estado operacional exibido na visão Agentes em atividade.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum DevPanelAgentStateV1 {
    /// Sessão executando edição, build ou ferramenta ativa.
    Working,
    /// Sessão analisando contexto ou planejando resposta.
    Thinking,
    /// Sessão aguardando confirmação ou retorno do usuário.
    Waiting,
    /// Sessão já finalizada.
    Completed,
}

/// Formato suportado para geração do Report Diário.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum DevPanelReportFormatV1 {
    /// Markdown estruturado com lista e resumo.
    Markdown,
    /// Formatação compacta para Slack/chat.
    Slack,
    /// Texto corrido simples.
    Plain,
}

impl Default for DevPanelReportFormatV1 {
    /// Padrão inicial em Markdown.
    fn default() -> Self {
        Self::Markdown
    }
}

/// Repositório local configurado explicitamente pelo usuário para leitura Git.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DevPanelRepositoryConfigV1 {
    /// Identificador curto estável derivado no Core (`repo-1`, `repo-2`, ...).
    pub id: String,
    /// Rótulo legível exibido na interface (derivado da pasta final).
    pub name: String,
    /// Caminho local validado e normalizado no backend.
    pub path: String,
}

/// Configuração persistida do Painel do Desenvolvedor em `dev-panel-v1.json`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DevPanelPersistedConfigV1 {
    /// Versão de esquema para rejeição segura de arquivos incompatíveis.
    pub schema_version: u16,
    /// E-mails normalizados em minúsculas usados no filtro `--author` do Git.
    pub author_emails: Vec<String>,
    /// Lista limitada de pastas locais explicitamente incluídas.
    pub repositories: Vec<DevPanelRepositoryConfigV1>,
    /// Último formato selecionado no diálogo Report Diário.
    pub selected_report_format: DevPanelReportFormatV1,
}

impl Default for DevPanelPersistedConfigV1 {
    /// Inicia limpo sem repositórios reais vinculados até ação do usuário.
    fn default() -> Self {
        Self {
            schema_version: DEV_PANEL_SCHEMA_VERSION,
            author_emails: Vec::new(),
            repositories: Vec::new(),
            selected_report_format: DevPanelReportFormatV1::Markdown,
        }
    }
}

/// Resumo consolidado de um repositório na grade de Contribuições Locais.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DevPanelRepoSummaryV1 {
    /// Identificador estável do item.
    pub id: String,
    /// Nome exibido do projeto e/ou repositório.
    pub name: String,
    /// Caminho exibido no diálogo de configurações.
    pub path: String,
    /// Branch atual observada (`HEAD`).
    pub branch: String,
    /// Commits do autor hoje neste repositório.
    pub commits_today: u32,
    /// Total de commits nos últimos 90 dias.
    pub commits_90d: u32,
    /// Quantidade de dias ativos dentro dos últimos 90 dias.
    pub active_days_90d: u32,
    /// Quantidade de arquivos alterados não commitados (`WIP`).
    pub dirty_files: u32,
    /// Indica se a pasta pôde ser lida como repositório Git válido.
    pub ready: bool,
    /// Etiqueta amigável de estado (`"Pronto · Git local"`, `"Pasta ausente"`, `"Exemplo"`).
    pub status_label: String,
    /// Cor hexadecimal de destaque para a barra de contribuição.
    pub accent: String,
}

/// Faixa horária da timeline de 24 horas na Jornada & Código.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DevPanelHourlySlotV1 {
    /// Hora cheia do dia (`0..=23`).
    pub hour: u8,
    /// Minutos ativos estimados ou observados na hora (`0..=60`).
    pub active_minutes: u8,
    /// Indica predominância de bloco de foco profundo naquela hora.
    pub is_focus: bool,
    /// Indica registro de pausa de saúde ergonômica naquela hora.
    pub has_health_break: bool,
    /// Quantidade estimada de trocas de contexto naquela faixa.
    pub context_switches: u8,
}

/// Ponto diário da série de entregas de 60 dias.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DevPanelDeliveryDayV1 {
    /// Data civil no formato `"YYYY-MM-DD"`.
    pub date: String,
    /// Rótulo compacto de eixo (`"15 set"`).
    pub label_short: String,
    /// Rótulo completo para tooltip e acessibilidade (`"quinta-feira, 15 de setembro"`).
    pub label_full: String,
    /// Total de commits filtrados naquele dia.
    pub commits: u32,
}

/// Célula individual do heatmap de 90 dias alinhada por semana.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DevPanelHeatmapCellV1 {
    /// Data `"YYYY-MM-DD"` (vazio quando placeholder de alinhamento).
    pub date: String,
    /// Descrição completa acessível da célula.
    pub label_full: String,
    /// Quantidade de commits naquele dia.
    pub count: u32,
    /// Nível discreto de intensidade cristalina (`0..=4`).
    pub level: u8,
    /// Marca preenchimento invisível no início/fim de semana para alinhamento em grade `7×N`.
    pub is_placeholder: bool,
}

/// Participação percentual de uma linguagem nas alterações do dia.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DevPanelLanguageShareV1 {
    /// Rótulo da linguagem (`TypeScript`, `Rust`, `CSS`, etc.).
    pub name: String,
    /// Percentual inteiro (`0..=100`).
    pub percent: u8,
    /// Cor hexadecimal associada à barra da linguagem.
    pub accent: String,
}

/// Commit resumido apresentado no cartão Daily pronta.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DevPanelDailyCommitV1 {
    /// Tipo convencional normalizado (`feat`, `fix`, `docs`, `sec`, `refactor`, `chore`).
    pub kind: String,
    /// Título limpo do commit sem dados sensíveis.
    pub summary: String,
    /// Nome curto do repositório de origem.
    pub repo_name: String,
}

/// Registro seguro de linha do tempo para sessão demonstrativa de agente.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DevPanelAgentTimelineItemV1 {
    /// Horário formatado (`"HH:MM"`).
    pub time: String,
    /// Título curto da etapa.
    pub title: String,
    /// Categoria segura omitindo prompts, comandos ou conteúdo de arquivos.
    pub detail: String,
}

/// Sessão exibida na visão Agentes em atividade (demonstrativa no recorte inicial).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DevPanelAgentSessionV1 {
    /// Identificador estável da sessão.
    pub id: String,
    /// Provedor fechado (`Claude Code` ou `Codex CLI`).
    pub provider: String,
    /// Rótulo de projeto associado sem expor caminho absoluto sensível.
    pub project: String,
    /// Rótulo localizado do estado (`Trabalhando`, `Pensando`, `Aguardando`, `Concluída`).
    pub status_label: String,
    /// Estado tipado para gemas e filtros.
    pub state: DevPanelAgentStateV1,
    /// Título curto da atividade segura atual.
    pub task: String,
    /// Categoria segura complementar.
    pub category: String,
    /// Etiqueta do último evento observado.
    pub last_seen: String,
    /// Linha do tempo recente ordenada.
    pub timeline: Vec<DevPanelAgentTimelineItemV1>,
}

/// Snapshot completo consumido pelo frontend, Top Notch e Dock do Tokibi.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DevPanelSnapshotV1 {
    /// Identificador do contrato (`tokibi.dev.panel`).
    pub contract: String,
    /// Versão do contrato (`1`).
    pub schema_version: u16,
    /// Indica se os dados vêm de leitura local Git real (`local_git`) ou demonstração (`demonstrative`).
    pub data_mode: DevPanelDataModeV1,
    /// Texto amigável da data/hora da última atualização.
    pub updated_label: String,
    /// E-mails configurados no filtro de autoria.
    pub author_emails: Vec<String>,
    /// Lista de repositórios salvos na configuração.
    pub repositories_config: Vec<DevPanelRepositoryConfigV1>,
    /// Commits do autor hoje.
    pub commits_today: u32,
    /// Variação recente exibida no rodapé do KPI de commits.
    pub commits_delta_label: String,
    /// Minutos focados hoje (alimentado diretamente por `FocusRuntimeManager` quando houver sessões).
    pub focus_minutes_today: u32,
    /// Sessões de foco concluídas hoje.
    pub focus_sessions_today: u32,
    /// Ofensiva atual em dias do módulo Foco.
    pub focus_streak_days: u32,
    /// Tempo ativo estimado no PC hoje em minutos.
    pub pc_active_minutes_today: u32,
    /// Pausas ergonômicas registradas hoje (alimentado por `RitualRuntimeManager`).
    pub health_breaks_today: u32,
    /// Trocas de contexto contabilizadas hoje.
    pub context_switches_today: u32,
    /// Índice de sustentabilidade (`0..=100`).
    pub sustainability_score: u8,
    /// Rótulo textual de sustentabilidade (`"Ritmo sustentável"`, etc.).
    pub sustainability_label: String,
    /// Linhas adicionadas hoje (commitado + WIP).
    pub lines_added_today: u32,
    /// Linhas removidas hoje (commitado + WIP).
    pub lines_removed_today: u32,
    /// Arquivos alterados no working tree (`WIP`).
    pub wip_files_count: u32,
    /// Rótulo resumido da branch ativa.
    pub active_branch_summary: String,
    /// Slots das últimas 24 horas.
    pub hourly_timeline: Vec<DevPanelHourlySlotV1>,
    /// Série diária dos últimos 60 dias.
    pub delivery_series: Vec<DevPanelDeliveryDayV1>,
    /// Dias com >= 1 commit nos últimos 60 dias.
    pub active_days_60d: u32,
    /// Soma de commits nos últimos 60 dias.
    pub total_commits_60d: u32,
    /// Média formatada de commits por dia ativo (`"4,6"`).
    pub avg_per_active_day: String,
    /// Maior contagem diária nos últimos 60 dias.
    pub best_day_count: u32,
    /// Data legível do pico diário nos últimos 60 dias.
    pub best_day_label: String,
    /// Quantidade de repositórios com commits no recorte.
    pub active_repo_count: u32,
    /// Quantidade de colunas semanais do heatmap 90d.
    pub heatmap_weeks: u32,
    /// Células alinhadas por semana para o heatmap de cristais.
    pub heatmap_90d: Vec<DevPanelHeatmapCellV1>,
    /// Lista de repositórios sumarizados para a alternância Heatmap <-> Repositórios.
    pub repo_summaries: Vec<DevPanelRepoSummaryV1>,
    /// Total de commits nos últimos 90 dias.
    pub total_commits_90d: u32,
    /// Linguagens do dia.
    pub languages_today: Vec<DevPanelLanguageShareV1>,
    /// Commits de hoje para a Daily pronta.
    pub daily_commits: Vec<DevPanelDailyCommitV1>,
    /// Síntese textual da Daily pronta.
    pub daily_summary_text: String,
    /// Formato selecionado para geração do Report Diário.
    pub selected_report_format: DevPanelReportFormatV1,
    /// Texto atual pré-formatado do Report Diário.
    pub report_preview: String,
    /// Sessões exibidas na aba Agentes em atividade (demonstrativas nesta etapa).
    pub agent_sessions: Vec<DevPanelAgentSessionV1>,
    /// Rótulo honesto indicando ausência de conexão ativa com hooks externos nesta fase.
    pub agent_mode_note: String,
}
