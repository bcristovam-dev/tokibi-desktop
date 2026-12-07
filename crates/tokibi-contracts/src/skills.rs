use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

/// Identificador estável do contrato versionado do módulo Skills (Guilda Tokibi).
pub const SKILLS_CONTRACT_ID: &str = "tokibi.skills.guild";
/// Identificador estável do evento de micro-recompensa emitido para Companion e UI.
pub const SKILLS_REWARD_CONTRACT_ID: &str = "tokibi.skills.reward";
/// Versão atual do esquema compartilhado entre Core, backend Tauri e interface.
pub const SKILLS_SCHEMA_VERSION: u16 = 1;
/// Nome do evento Tauri emitido sempre que o estado completo da Guilda muda.
pub const SKILLS_STATE_EVENT: &str = "tokibi-skills-state";
/// Nome do evento Tauri emitido quando uma ação gera XP, SP ou mudança de nível.
pub const SKILLS_REWARD_EVENT: &str = "tokibi-skills-reward";
/// Quantidade máxima de registros recentes mantidos no histórico visível e persistido.
pub const SKILLS_MAX_RECENT_ACTIVITY: usize = 20;
/// Quantidade máxima de chaves deduplicadas retidas para evitar crescimento ilimitado do JSON.
pub const SKILLS_MAX_PROCESSED_KEYS: usize = 2_000;

/// Modo de exibição e atuação das trilhas conforme o perfil escolhido pelo usuário.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum SkillsProfileModeV1 {
    /// Exibe exclusivamente as 7 trilhas universais (sem dependência de Git/código).
    General,
    /// Mantém ambos os grupos ativos simultaneamente: 7 trilhas universais + 5 trilhas de engenharia.
    #[default]
    Developer,
}

/// Grupo funcional ao qual cada trilha pertence.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "snake_case")]
pub enum SkillTrackGroupV1 {
    /// Trilhas válidas para qualquer pessoa que trabalha ou estuda no computador.
    Universal,
    /// Trilhas técnicas voltadas à criação, qualidade, dados, arquitetura e segurança de software.
    Developer,
}

/// Identificador fechado de todas as trilhas disponíveis na Guilda Tokibi.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord, Hash)]
#[serde(rename_all = "snake_case")]
pub enum SkillTrackIdV1 {
    /// Concentração sustentada, blocos profundos e retomada após interrupções.
    FocusMastery,
    /// Hidratação, pausa visual 20-20-20, postura e pausas reais longe da tela.
    VitalityErgonomics,
    /// Planejamento diário, revisão, checklists e constância civil.
    OrganizationFlow,
    /// Leitura, escrita, design, pesquisa e aprendizado contínuo.
    CreationStudy,
    /// Sprints curtos, agilidade operacional, foco cirúrgico e corte de distrações.
    AgilityStealth,
    /// Metas claras, rastreamento de rota, bússola diária e precisão na execução.
    StrategyTracking,
    /// Retomada rápida de contexto, gestão do tempo e preservação de histórico.
    ResilienceArchive,
    /// Construção de software, refatoração e código limpo.
    Developer,
    /// Testes automatizados, critérios de aceite e confiabilidade.
    Qa,
    /// SQL analítico, modelagem, pipelines e dados confiáveis.
    DataAnalyst,
    /// Arquitetura de sistemas, resiliência e plataformas escaláveis.
    SoftwareEngineer,
    /// Prevenção, modelagem de ameaças, proteção de dados e auditoria.
    Security,
}

impl SkillTrackIdV1 {
    /// Retorna o grupo (`universal` ou `developer`) ao qual a trilha pertence.
    pub const fn group(self) -> SkillTrackGroupV1 {
        match self {
            Self::FocusMastery
            | Self::VitalityErgonomics
            | Self::OrganizationFlow
            | Self::CreationStudy
            | Self::AgilityStealth
            | Self::StrategyTracking
            | Self::ResilienceArchive => SkillTrackGroupV1::Universal,
            Self::Developer
            | Self::Qa
            | Self::DataAnalyst
            | Self::SoftwareEngineer
            | Self::Security => SkillTrackGroupV1::Developer,
        }
    }

    /// Indica se a trilha é universal (visível tanto em `General` quanto em `Developer`).
    pub const fn is_universal(self) -> bool {
        matches!(self.group(), SkillTrackGroupV1::Universal)
    }

    /// Retorna todas as 12 trilhas na ordem canônica de apresentação na interface.
    pub const fn all_ordered() -> [Self; 12] {
        [
            Self::FocusMastery,
            Self::VitalityErgonomics,
            Self::OrganizationFlow,
            Self::CreationStudy,
            Self::AgilityStealth,
            Self::StrategyTracking,
            Self::ResilienceArchive,
            Self::Developer,
            Self::Qa,
            Self::DataAnalyst,
            Self::SoftwareEngineer,
            Self::Security,
        ]
    }
}

/// Estado visual e de desbloqueio de um nó dentro da árvore de habilidades.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum SkillNodeStateV1 {
    /// Pré-requisitos ainda não atingiram o rank mínimo exigido.
    Locked,
    /// Pré-requisitos satisfeitos e pronto para iniciar (`rank == 0`).
    Available,
    /// Habilidade em evolução (`1 <= rank < max_rank`).
    InProgress,
    /// Rank máximo atingido (`rank == max_rank`).
    Mastered,
}

/// Categoria fechada dos contratos diários exibidos na Guilda e no Notch.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum DailyBountyCategoryV1 {
    /// Metas de hidratação e pausas visuais/reais.
    Vitality,
    /// Metas de trabalho profundo, estudo ou criação (perfil `General`).
    DeepWork,
    /// Metas de entrega técnica e foco (perfil `Developer`).
    Engineering,
    /// Meta de fechamento do Ritual Diário.
    Consistency,
}

/// Origem semântica de um evento de recompensa para estilização na UI e reação no Companion.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum SkillsRewardSourceV1 {
    /// Bloco de foco concluído no módulo Foco + Pomodoro.
    Focus,
    /// Passo ou ciclo de saúde concluído no Ritual Diário.
    Health,
    /// Hábito diário concluído no Ritual Diário.
    Habit,
    /// Pausa real longe do computador detectada pelo monitor de ociosidade Win32.
    IdleBreak,
    /// Contrato diário resgatado.
    Bounty,
    /// Investimento de ponto em nó da árvore de habilidades.
    Skill,
}

/// Reação visual sugerida para o Companion na moldura principal.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum CompanionReactionKindV1 {
    /// Reação positiva leve (saúde, hábito ou foco curto).
    Happy,
    /// Reação de construção/forja (entrega técnica ou foco profundo).
    Forge,
    /// Celebração de novo nível ou recompensa de contrato.
    Levelup,
}

/// Pré-requisito de rank mínimo em um nó anterior do grafo acíclico direcionado.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SkillPrerequisiteV1 {
    /// Identificador do nó de origem na mesma trilha.
    pub node_id: String,
    /// Título legível em PT-BR do nó exigido.
    pub node_title: String,
    /// Rank mínimo necessário (`1..=5`) no nó de origem.
    pub required_rank: u8,
}

/// Estado completo de um nó da árvore DAG pronto para renderização na UI.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SkillNodeSnapshotV1 {
    /// Identificador estável do nó (`root`, `refactor`, `optimization`, etc.).
    pub id: String,
    /// Camada horizontal da árvore (`1..=4`).
    pub tier: u8,
    /// Coordenada X lógica no espaço da árvore (`0..=960`).
    pub x: f32,
    /// Coordenada Y lógica no espaço da árvore (`0..=520`).
    pub y: f32,
    /// Título da habilidade em PT-BR específico da trilha.
    pub title: String,
    /// Descrição concisa do que a habilidade desenvolve.
    pub description: String,
    /// Benefício prático ou passivo desbloqueado no Tokibi.
    pub perk_summary: String,
    /// Rank atual desbloqueado (`0..=max_rank`).
    pub rank: u8,
    /// Rank máximo do nó (`5`).
    pub max_rank: u8,
    /// Custo em SP por rank adicionado (`1`).
    pub cost_per_rank: u8,
    /// Estado visual calculado conforme pré-requisitos e rank.
    pub state: SkillNodeStateV1,
    /// Lista de pré-requisitos exigidos para desbloquear o nó.
    pub prerequisites: Vec<SkillPrerequisiteV1>,
}

/// Estado completo de uma trilha (universal ou engenharia) enviado à interface.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SkillTrackSnapshotV1 {
    /// Identificador fechado da trilha.
    pub track_id: SkillTrackIdV1,
    /// Grupo funcional (`universal` ou `developer`).
    pub group: SkillTrackGroupV1,
    /// Nome completo da trilha em PT-BR.
    pub name: String,
    /// Nome curto usado em registros compactos e badges.
    pub short_name: String,
    /// Subtítulo curto explicando o foco da trilha.
    pub subtitle: String,
    /// Símbolo textual compacto para ícones e chips.
    pub icon: String,
    /// Cor hexadecimal de destaque da trilha.
    pub accent_color: String,
    /// Nível atual da trilha (`1..`).
    pub level: u32,
    /// XP acumulado dentro do nível atual da trilha.
    pub current_xp: u64,
    /// XP total necessário para alcançar o próximo nível da trilha.
    pub next_level_xp: u64,
    /// Pontos de habilidade disponíveis para investir nesta trilha.
    pub available_sp: u32,
    /// Total de pontos de habilidade atualmente investidos na árvore.
    pub invested_sp: u32,
    /// Nível prático calculado a partir de `invested_sp`.
    pub skill_level: u32,
    /// Quantidade de renascimentos (Prestígio) já concluídos nesta trilha.
    pub prestige_rank: u32,
    /// Indica se toda a árvore está no rank máximo e elegível para Prestígio.
    pub can_prestige: bool,
    /// Lista ordenada dos 10 nós da árvore DAG desta trilha.
    pub nodes: Vec<SkillNodeSnapshotV1>,
}

/// Estado do multiplicador de Combo de Fluxo Equilibrado (`1.0x..=1.3x`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FlowComboSnapshotV1 {
    /// Camada atual do combo (`1..=4`).
    pub tier: u8,
    /// Multiplicador efetivo (`1.0`, `1.1`, `1.2`, `1.3`).
    pub multiplier: f32,
    /// Bônus percentual correspondente (`0`, `10`, `20`, `30`).
    pub bonus_percent: u32,
    /// Minutos restantes antes do decaimento suave de 1 nível (`0` quando no nível 1).
    pub decay_remaining_minutes: u32,
}

/// Estado do Buff de Vitalidade Plena ativo após ações de saúde/pausas reais.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct VitalityBuffSnapshotV1 {
    /// Indica se o buff `+15% XP` está ativo neste instante.
    pub is_active: bool,
    /// Bônus percentual concedido enquanto ativo (`15` ou `0`).
    pub bonus_percent: u32,
    /// Minutos restantes até a expiração do buff (`0` quando inativo).
    pub remaining_minutes: u32,
}

/// Resumo dos efeitos práticos reais atualmente ativos por nós desbloqueados nas árvores.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ActivePerksSummaryV1 {
    /// Duração efetiva do Buff de Vitalidade em minutos (`60`, `75` ou `90`).
    pub vitality_buff_duration_minutes: u32,
    /// Janela de tolerância do Combo de Fluxo antes de recuar (`90`, `105` ou `120` min).
    pub combo_decay_minutes: u32,
    /// Bônus adicional em blocos de foco com duração `>= 45 min` (`0..=25%`).
    pub long_focus_bonus_percent: u32,
    /// Bônus adicional em pausas reais recuperadas via ociosidade (`0..=25%`).
    pub idle_break_bonus_percent: u32,
    /// Escudo semanal disponível para proteger a ofensiva em 1 dia sem atividade (`0` ou `1`).
    pub streak_shields_available: u32,
    /// Bônus global permanente acumulado por Prestígios (`5%` por prestígio, máx. `25%`).
    pub global_prestige_bonus_percent: u32,
}

/// Contrato diário adaptativo exibido na Guilda, no Top Notch e no `notch-widget`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DailyBountyV1 {
    /// Identificador estável do contrato no dia (`vitality`, `production`, `consistency`).
    pub id: String,
    /// Categoria semântica usada pela UI e métricas.
    pub category: DailyBountyCategoryV1,
    /// Rótulo curto da categoria em PT-BR.
    pub category_label: String,
    /// Título curto do contrato em PT-BR.
    pub title: String,
    /// Descrição direta da meta diária.
    pub description: String,
    /// Progresso principal atual (`0..=target`).
    pub current: u32,
    /// Meta principal exigida (`1..`).
    pub target: u32,
    /// Meta mínima para conclusão antecipada (ex.: `4` de `5` rituais para `80%`).
    pub completion_target: u32,
    /// Rótulo opcional da métrica principal (ex.: `"Água"`).
    pub progress_label: Option<String>,
    /// Progresso secundário opcional (ex.: pausas visuais no contrato de vitalidade).
    pub secondary_current: Option<u32>,
    /// Meta secundária opcional.
    pub secondary_target: Option<u32>,
    /// Rótulo da meta secundária (ex.: `"Pausas"`).
    pub secondary_progress_label: Option<String>,
    /// XP Base bruto concedido no resgate.
    pub reward_xp: u64,
    /// XP de Trilha bruto concedido no resgate.
    pub reward_track_xp: u64,
    /// SP garantidos concedidos à trilha fixada no resgate.
    pub reward_sp: u32,
    /// Indica se todas as metas do contrato já foram cumpridas hoje.
    pub is_complete: bool,
    /// Indica se a recompensa de hoje já foi resgatada.
    pub claimed: bool,
}

/// Item resumido do histórico recente de recompensas exibido no painel da Guilda.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SkillsActivityItemV1 {
    /// Descrição curta e segura da ação realizada (sem conteúdo livre sensível).
    pub title: String,
    /// Subtítulo contextual com origem e horário local `HH:MM`.
    pub detail: String,
    /// Rótulo formatado da recompensa (`"+36 XP"` ou `"+1 SP"`).
    pub reward_label: String,
    /// Origem fechada para escolha de ícone e cor na UI.
    pub source: SkillsRewardSourceV1,
}

/// Snapshot completo e autoritativo do módulo Skills enviado às janelas `main` e `dock`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SkillsSnapshotV1 {
    /// Identificador estável do contrato (`"tokibi.skills.guild"`).
    pub contract: &'static str,
    /// Versão do schema (`1`).
    pub schema_version: u16,
    /// Modo de perfil ativo (`general` ou `developer` com duas trilhas ativas).
    pub profile_mode: SkillsProfileModeV1,
    /// Nível global acumulado em todos os módulos.
    pub base_level: u32,
    /// XP global acumulado dentro do nível base corrente.
    pub base_current_xp: u64,
    /// XP global necessário para avançar ao próximo nível base.
    pub base_next_level_xp: u64,
    /// Título de jornada correspondente ao nível base e aos perks ativos.
    pub active_title: String,
    /// Dias consecutivos ativos com registro de foco, ritual ou contrato.
    pub streak_days: u32,
    /// Bônus percentual da ofensiva atual (`0..=15%`).
    pub streak_bonus_percent: u32,
    /// Trilha atualmente fixada para receber drops de SP de contratos e rituais.
    pub pinned_track: SkillTrackIdV1,
    /// Estado do Buff de Vitalidade Plena.
    pub vitality_buff: VitalityBuffSnapshotV1,
    /// Estado do Combo de Fluxo Equilibrado.
    pub flow_combo: FlowComboSnapshotV1,
    /// Efeitos reais atualmente habilitados pelas árvores do usuário.
    pub active_perks: ActivePerksSummaryV1,
    /// Três contratos diários adaptativos para a data local corrente.
    pub daily_bounties: Vec<DailyBountyV1>,
    /// Lista de trilhas visíveis no perfil atual (`4` em `General`, `9` em `Developer`).
    pub tracks: Vec<SkillTrackSnapshotV1>,
    /// Histórico recente limitado às últimas recompensas da sessão/arquivo local.
    pub recent_activity: Vec<SkillsActivityItemV1>,
}

/// Evento fechado emitido sempre que uma ação concede XP, SP ou subida de nível.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SkillsRewardEventV1 {
    /// Identificador do contrato de recompensa (`"tokibi.skills.reward"`).
    pub contract: &'static str,
    /// Versão do schema (`1`).
    pub schema_version: u16,
    /// Origem fechada do ganho (`focus`, `health`, `habit`, `idle_break`, `bounty`, `skill`).
    pub source_kind: SkillsRewardSourceV1,
    /// Rótulo curto seguro exibido no toast / Companion flutuante.
    pub source_label: String,
    /// XP base final efetivamente creditado.
    pub base_xp_gained: u64,
    /// XP de trilha final creditado na trilha de destino.
    pub track_xp_gained: u64,
    /// Trilha destinatária do progresso.
    pub target_track: SkillTrackIdV1,
    /// Quantidade de SP recebida nesta operação (`0` ou mais).
    pub sp_dropped: u32,
    /// Indica se houve avanço de nível base ou de trilha.
    pub leveled_up: bool,
    /// Reação visual recomendada para o Companion.
    pub reaction: CompanionReactionKindV1,
}

/// Estado persistido de progresso de uma trilha individual no arquivo local.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PersistedTrackProgressV1 {
    /// Nível atual da trilha (`1..`).
    pub level: u32,
    /// XP acumulado dentro do nível atual.
    pub current_xp: u64,
    /// SP disponíveis para investir na árvore desta trilha.
    pub available_sp: u32,
    /// Quantidade de Prestígios concluídos nesta trilha.
    pub prestige_rank: u32,
    /// Mapa de ranks por identificador de nó (`root`, `refactor`, etc.).
    pub unlocked_ranks: BTreeMap<String, u8>,
}

/// Estado persistido dos contratos do dia corrente em `AppLocalData`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct PersistedBountyProgressV1 {
    /// Progresso principal atual.
    pub current: u32,
    /// Progresso secundário opcional (pausas no contrato de vitalidade).
    pub secondary_current: u32,
    /// Indica se o usuário já resgatou a recompensa hoje.
    pub claimed: bool,
}

/// Estrutura persistida atomicamente em `AppLocalData/skills-guild-v1.json`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SkillsPersistedDataV1 {
    /// Versão do schema (`1`).
    pub schema_version: u16,
    /// Modo de perfil ativo (`general` ou `developer`).
    pub profile_mode: SkillsProfileModeV1,
    /// Nível base global acumulado (`1..`).
    pub base_level: u32,
    /// XP base acumulado no nível corrente.
    pub base_current_xp: u64,
    /// Quantidade de dias consecutivos ativos.
    pub streak_days: u32,
    /// Última data local (`YYYY-MM-DD`) com atividade registrada.
    pub last_active_date: Option<String>,
    /// Identificador da semana (`YYYY-Www` ou data de segunda-feira) em que o escudo foi usado.
    pub streak_shield_used_week: Option<String>,
    /// Trilha fixada para receber drops de SP.
    pub pinned_track: SkillTrackIdV1,
    /// Epoch Unix em segundos em que o Buff de Vitalidade expira.
    pub vitality_expires_at_epoch: i64,
    /// Camada atual do Combo de Fluxo (`1..=4`).
    pub combo_tier: u8,
    /// Epoch Unix da última ação de produtividade (foco/entrega).
    pub last_work_epoch: i64,
    /// Epoch Unix da última ação de saúde/pausa real.
    pub last_health_epoch: i64,
    /// Data local (`YYYY-MM-DD`) a que pertencem os contadores diários abaixo.
    pub bounties_date: String,
    /// Progresso diário por ID de contrato (`vitality`, `production`, `consistency`).
    pub bounties: BTreeMap<String, PersistedBountyProgressV1>,
    /// Progresso persistido de todas as 12 trilhas (preservado mesmo ao alternar modos).
    pub tracks: BTreeMap<SkillTrackIdV1, PersistedTrackProgressV1>,
    /// Últimas recompensas registradas para exibição rápida na reabertura.
    pub recent_activity: Vec<SkillsActivityItemV1>,
    /// Chaves de eventos já processados para garantir idempotência entre reinícios.
    pub processed_event_keys: BTreeSet<String>,
}
