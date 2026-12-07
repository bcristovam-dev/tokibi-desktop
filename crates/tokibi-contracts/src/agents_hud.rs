//! Contratos versionados V1 para o módulo `Agents HUD`, `Top Notch Glow`, `Notch Lateral (Modo Simples)`,
//! timeline por turno, `QueueView` de aprovações e `Aviões de Papel MCP`.
//!
//! Todos os tipos são serializáveis via IPC Tauri em `camelCase` sem expor segredos, tokens ou caminhos
//! absolutos do sistema de arquivos ao renderer.

use crate::gadgets_hub::{
    GadgetsAiActivityKindV1, GadgetsAiHookStatusV1, GadgetsAiProviderQuotaV1,
    GadgetsGithubSummaryV1,
};
use serde::{Deserialize, Serialize};

/// Identificador estável do contrato do módulo `Agents HUD`.
pub const AGENTS_HUD_CONTRACT_ID: &str = "tokibi.agents_hud.v1";
/// Versão numérica do esquema serializado nas fronteiras IPC e persistência local.
pub const AGENTS_HUD_SCHEMA_VERSION: u16 = 1;
/// Nome do evento Tauri emitido sempre que o estado agregado do `Agents HUD` muda.
pub const AGENTS_HUD_STATE_EVENT: &str = "tokibi-agents-hud-state";
/// Nome do evento Tauri sincronizado especificamente com o `Notch Lateral (Modo Simples)`.
pub const AGENTS_HUD_EDGE_NOTCH_EVENT: &str = "tokibi-edge-notch-state";
/// Tempo limite padrão (`10 min`) em segundos antes de um item aguardando em `QueueView` expirar.
pub const AGENTS_HUD_REQUEST_TTL_SEC: i64 = 600;
/// Quantidade máxima de saltos entre sessões para impedir loops infinitos em `Aviões de Papel MCP`.
pub const AGENTS_HUD_MAX_PAPER_PLANE_HOPS: u8 = 4;

/// Borda da área de trabalho Windows à qual o `Notch Lateral (Modo Simples)` pode se ancorar.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AgentsHudEdgeV1 {
    /// Borda superior do monitor (fora do módulo central `Top Notch`).
    #[default]
    Top,
    /// Borda direita da área de trabalho do monitor.
    Right,
    /// Borda inferior encostada acima da área útil.
    Bottom,
    /// Borda esquerda da área de trabalho do monitor.
    Left,
}

/// Estilo visual dos indicadores de uso exibidos no `Notch Lateral (Modo Simples)`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AgentsHudSimpleStyleV1 {
    /// Anéis concêntricos compactos por janela de cota.
    Rings,
    /// Anel segmentado por passos de cota.
    #[default]
    Segments,
    /// Barras horizontais proporcionais ao consumo.
    Bars,
    /// Exibição numérica direta sem anel ao redor do selo.
    Numbers,
}

/// Intensidade luminosa do `Agents Glow` no `Top Notch` e no `Notch Lateral`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AgentsHudGlowStyleV1 {
    /// Brilho discreto apenas nas bordas ativas.
    #[default]
    Subtle,
    /// Halo vibrante com maior destaque nas bordas.
    Vibrant,
}

/// Animação temporal aplicada ao contorno quando o `Agents Glow` está ativo.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AgentsHudGlowEffectV1 {
    /// Pulsação suave contínua de opacidade.
    #[default]
    Breathing,
    /// Varredura direcional periódica na borda do notch.
    Scan,
    /// Gradiente em fluxo contínuo ao redor da cápsula.
    Flow,
    /// Contorno estático sem animação contínua.
    Static,
}

/// Estado cromático derivado das cotas e sessões ativas para o `Agents Glow`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AgentsHudGlowToneV1 {
    /// Nenhuma sessão ou cota ativa conectada no momento.
    #[default]
    Idle,
    /// Uso saudável abaixo de `70%` na janela mais carregada.
    Green,
    /// Atenção moderada entre `70%` e `89%` na janela mais carregada.
    Amber,
    /// Limite crítico igual ou acima de `90%` ou aguardando ação urgente.
    Red,
    /// Contorno pausado manualmente pelo usuário (`#9a9aa0`).
    Paused,
}

/// Preferências V1 das cotas laterais e do Glow; habilitar a lateral preserva Top Notch e taskbar.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct AgentsHudEdgeNotchConfigV1 {
    /// Habilita a WebView `edge-notch` das cotas laterais, sem substituir ou ocultar a janela `dock`.
    pub enabled: bool,
    /// Borda das cotas laterais dentro da `work_area`; preserva o campo V1 existente.
    pub edge: AgentsHudEdgeV1,
    /// Modo de desenho das cotas no `Notch Lateral` (`rings`, `segments`, `bars` ou `numbers`).
    pub simple_style: AgentsHudSimpleStyleV1,
    /// Recolhe para uma alça discreta quando não houver atividade nem foco do ponteiro.
    pub auto_hide: bool,
    /// Oculta o `Notch Lateral` quando houver aplicativo em tela cheia no monitor.
    pub hides_in_fullscreen: bool,
    /// Suprime banners efêmeros de respostas de agentes na borda selecionada.
    pub hides_messages: bool,
    /// Suprime cartões de aprovação da `QueueView` nesta borda.
    pub hides_requests: bool,
    /// Oculta partículas e badges dos `Aviões de Papel MCP` nesta superfície.
    pub hides_flights: bool,
    /// Intensidade visual do `Agents Glow` (`subtle` ou `vibrant`).
    pub glow_style: AgentsHudGlowStyleV1,
    /// Tipo de movimento do `Agents Glow` (`breathing`, `scan`, `flow` ou `static`).
    pub glow_effect: AgentsHudGlowEffectV1,
    /// Quando `true`, congela o brilho em tom neutro sem desligar a coleta local.
    pub glow_paused: bool,
    /// Mantém um bot próprio por agente quando ativo, em vez de agrupar em uma única marca.
    pub separates_agents: bool,
    /// Largura lógica da barra em repouso (`64..=240` DIP) para o modo discreto.
    pub rest_bar_length: u16,
    /// Espessura lógica da barra em repouso (`2..=8` DIP).
    pub rest_bar_thickness: u8,
}

impl Default for AgentsHudEdgeNotchConfigV1 {
    fn default() -> Self {
        Self {
            enabled: false,
            edge: AgentsHudEdgeV1::Right,
            simple_style: AgentsHudSimpleStyleV1::Segments,
            auto_hide: false,
            hides_in_fullscreen: true,
            hides_messages: false,
            hides_requests: false,
            hides_flights: false,
            glow_style: AgentsHudGlowStyleV1::Subtle,
            glow_effect: AgentsHudGlowEffectV1::Breathing,
            glow_paused: false,
            separates_agents: true,
            rest_bar_length: 120,
            rest_bar_thickness: 4,
        }
    }
}

/// Célula diária do calendário contínuo de `53` semanas (`371` espaços, seg–dom).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentsHudActivityDayV1 {
    /// Data civil UTC/local resumida (`YYYY-MM-DD`).
    pub date: String,
    /// Rótulo compacto brasileiro (`DD/MM`) pronto para leitura em tooltip/filtro.
    pub short_date: String,
    /// Índice da coluna de semana (`0..=52`).
    pub week_idx: u8,
    /// Índice do dia da semana (`0 = Segunda .. 6 = Domingo`).
    pub weekday_idx: u8,
    /// Total bruto de tokens consumidos neste dia (incluindo cache read quando existir).
    pub tokens: u64,
    /// Total de tokens excluindo leituras de cache (`input + output + reasoning`).
    pub tokens_no_cache: u64,
    /// Custo equivalente estimado pelas tabelas oficiais de API em centavos de USD.
    pub cost_usd_cents: u64,
    /// Quantidade de sessões com atividade registrada neste dia.
    pub sessions: u32,
    /// Identificador curto do modelo predominante no dia (`""` se vazio).
    pub top_model: String,
    /// Nível de quartil (`0..=4`) calculado sobre os dias ativos das `52` semanas.
    pub quartile: u8,
    /// Marca dias futuros na última coluna do calendário para manter a grade alinhada.
    pub is_future: bool,
}

/// Faixa horária agregada (`00..=23`) exibida na visão "Por hora" e ao filtrar um dia no mapa.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentsHudHourlyBucketV1 {
    /// Hora local/UTC fechada (`0..=23`).
    pub hour: u8,
    /// Tokens totais na faixa horária.
    pub tokens: u64,
    /// Tokens sem leitura de cache na faixa horária.
    pub tokens_no_cache: u64,
    /// Número de turnos/eventos contados nessa hora.
    pub events: u32,
}

/// Série de consumo detalhada por modelo no período filtrado.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentsHudModelUsageV1 {
    /// Chave estável `<provedor>:<modelo>`.
    pub model_id: String,
    /// Nome amigável curto do modelo.
    pub display_name: String,
    /// Identificador do provedor (`claude`, `codex`, `antigravity`, etc.).
    pub provider: String,
    /// Total bruto de tokens do modelo na faixa.
    pub tokens: u64,
    /// Total excluindo leituras de cache.
    pub tokens_no_cache: u64,
    /// Tokens de entrada novos.
    pub input_tokens: u64,
    /// Tokens de saída gerados.
    pub output_tokens: u64,
    /// Tokens reaproveitados via prompt cache.
    pub cached_tokens: u64,
    /// Tokens de raciocínio reportados pelo modelo.
    pub reasoning_tokens: u64,
    /// Valor equivalente API em centavos de USD.
    pub cost_usd_cents: u64,
}

/// Participação de cada agente/cliente para o gráfico de rosca ("Divisão por agente").
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentsHudAgentShareV1 {
    /// Identificador do agente (`claude`, `codex`, `antigravity`, etc.).
    pub provider: String,
    /// Nome exibido ao usuário.
    pub display_name: String,
    /// Tokens totais dentro do filtro ativo.
    pub tokens: u64,
    /// Tokens sem leitura de cache dentro do filtro ativo.
    pub tokens_no_cache: u64,
    /// Quantidade de sessões contabilizadas no período.
    pub sessions: u32,
    /// Participação percentual (`0.0..=100.0`).
    pub share_percent: f64,
    /// Valor equivalente API em centavos de USD.
    pub cost_usd_cents: u64,
}

/// Relação entre o valor mensal de uma assinatura e o consumo equivalente de API nos últimos `30` dias.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentsHudPlanValueV1 {
    /// Provedor dono da assinatura.
    pub provider: String,
    /// Título amigável (`Claude`, `Codex`, `Antigravity`).
    pub title: String,
    /// Plano normalizado (`Pro`, `Plus`, `Max 5x`, `Ultra`, etc.).
    pub plan_label: String,
    /// Preço de tabela mensal estimado em dólares inteiros (`0` quando gratuito/desconhecido).
    pub monthly_usd: u32,
    /// Consumo equivalente em API nos últimos `30` dias em centavos de USD.
    pub equivalent_usd_cents_30d: u64,
    /// Multiplicador (`equivalent / monthly`, `0.0` se assinatura gratuita ou indisponível).
    pub roi_multiplier: f64,
    /// Recomendação objetiva baseada estritamente no uso real observado.
    pub advice: String,
}

/// Painel completo de Estatísticas & Heatmap 52 semanas retornado para a aba principal.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentsHudStatsSnapshotV1 {
    /// Janela selecionada (`today`, `7d`, `30d`, `90d`, `year`).
    pub range_key: String,
    /// Indica se leituras de cache foram excluídas do cálculo principal.
    pub exclude_cache_read: bool,
    /// Filtro de provedor ativo (`all`, `claude`, `codex`, `antigravity`, ...).
    pub provider_filter: String,
    /// Filtro opcional por data exata (`YYYY-MM-DD`) aplicado via clique no mapa de calor.
    pub selected_day: Option<String>,
    /// Tokens totais brutos na faixa selecionada.
    pub total_tokens: u64,
    /// Tokens sem leitura de cache na faixa selecionada.
    pub total_tokens_no_cache: u64,
    /// Valor equivalente de API em centavos de USD para a faixa.
    pub api_value_usd_cents: u64,
    /// Total de sessões locais indexadas na faixa.
    pub sessions_count: u32,
    /// Porcentagem de cache hit (`0.0..=100.0`).
    pub cache_hit_percent: f64,
    /// Quantidade de dias com consumo nas últimas `52` semanas.
    pub active_days_52w: u32,
    /// Média diária sobre os dias ativos nas últimas `52` semanas.
    pub avg_tokens_per_active_day: u64,
    /// Data (`DD/MM`) do dia com maior consumo nas últimas `52` semanas.
    pub peak_day_date: String,
    /// Total de tokens do dia de pico.
    pub peak_day_tokens: u64,
    /// Maior sequência consecutiva de dias ativos nas últimas `52` semanas.
    pub best_streak_days: u32,
    /// Sequência ativa atual terminando hoje/ontem.
    pub current_streak_days: u32,
    /// Soma de tokens acumulada nas últimas `52` semanas.
    pub total_tokens_52w: u64,
    /// Grade contínua de `371` dias (`53 × 7`) para o calendário anual.
    pub heatmap_days: Vec<AgentsHudActivityDayV1>,
    /// Distribuição nas `24` horas do dia (geral ou filtrada por `selected_day`).
    pub hourly: Vec<AgentsHudHourlyBucketV1>,
    /// Lista ordenada por consumo de modelos.
    pub models: Vec<AgentsHudModelUsageV1>,
    /// Fatias por provedor para o gráfico de rosca.
    pub agent_shares: Vec<AgentsHudAgentShareV1>,
    /// Avaliação de retorno das assinaturas detectadas.
    pub plan_values: Vec<AgentsHudPlanValueV1>,
}

/// Barra individual de turno dentro de uma sessão, com compactação e uso de contexto.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentsHudTurnBarV1 {
    /// Índice sequencial do turno na sessão (`1..=N`).
    pub turn_index: u32,
    /// Timestamp UTC em segundos do turno.
    pub started_epoch: i64,
    /// Duração estimada do turno em segundos.
    pub elapsed_sec: u32,
    /// Modelo usado neste turno.
    pub model: String,
    /// Tokens de entrada novos neste turno.
    pub input_tokens: u64,
    /// Tokens gerados de resposta neste turno.
    pub output_tokens: u64,
    /// Tokens lidos do cache neste turno.
    pub cached_tokens: u64,
    /// Tokens de raciocínio neste turno.
    pub reasoning_tokens: u64,
    /// Ocupação estimada da janela de contexto ao final do turno (`0..=100`).
    pub context_percent: Option<u8>,
    /// Marca visual de evento de compactação de contexto antes/durante o turno.
    pub compacted: bool,
    /// Nomes de ferramentas invocadas nesse turno (apenas rótulos seguros, sem argumentos sensíveis).
    pub tool_calls: Vec<String>,
    /// Identificador curto de subagente quando o turno veio de uma delegação filha.
    pub subagent_label: Option<String>,
}

/// Detalhe estruturado de uma sessão local para o workbench de 3 colunas.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentsHudSessionDetailV1 {
    /// Identificador único sanitizado da sessão.
    pub id: String,
    /// Provedor dono (`claude`, `codex`, `antigravity`, etc.).
    pub provider: String,
    /// Rótulo amigável exibido (`Claude Code`, `Codex CLI`, `Antigravity`).
    pub provider_title: String,
    /// Superfície de origem detectada (`CLI`, `Desktop`, `IDE`).
    pub origin_surface: String,
    /// Nome seguro do diretório de trabalho (apenas nome da pasta final, nunca caminho completo).
    pub workspace_label: String,
    /// Título curto sanitizado da sessão.
    pub title: String,
    /// Estado fechado (`running`, `waiting`, `idle`).
    pub status: String,
    /// Categoria segura do callback mais recente; `Unknown` representa histórico sem hook ao vivo.
    #[serde(default)]
    pub activity_kind: GadgetsAiActivityKindV1,
    /// Modelo principal da sessão.
    pub model_display: String,
    /// Esforço de raciocínio configurado quando reportado (`high`, `medium`, ...).
    pub effort: String,
    /// Identificador da sessão mãe caso esta seja subagente.
    pub parent_id: Option<String>,
    /// Última atividade UTC em segundos.
    pub updated_at_epoch: i64,
    /// Quantidade de tokens contabilizados nesta sessão.
    pub total_tokens: u64,
    /// Tokens excluindo cache read nesta sessão.
    pub tokens_no_cache: u64,
    /// Custo equivalente em API em centavos de USD.
    pub cost_usd_cents: u64,
    /// Porcentagem de uso da janela de contexto atual quando disponível.
    pub context_percent: Option<u8>,
    /// Total de turnos registrados.
    pub turn_count: u32,
    /// Total de compactações observadas na sessão.
    pub compaction_count: u32,
    /// Lista cronológica de turnos (últimos turnos indexados).
    pub turns: Vec<AgentsHudTurnBarV1>,
    /// Lista resumida de subagentes ligados a esta sessão raiz.
    pub subagents: Vec<String>,
    /// Origem segura do dado (`jsonl_local`, `statusline`, `hook_live`).
    pub log_origin_kind: String,
}

/// Tipo fechado de solicitação em espera exibida na `QueueView`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AgentsHudRequestKindV1 {
    /// Permissão de ferramenta ou comando aguardando resposta do usuário.
    #[default]
    Permission,
    /// Pergunta estruturada feita por um agente.
    Question,
    /// Revisão de plano antes de iniciar execução.
    Plan,
}

/// Estado do ciclo de vida de uma solicitação na `QueueView`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AgentsHudRequestStatusV1 {
    /// Em aberto aguardando decisão do usuário até `deadline_epoch`.
    #[default]
    Waiting,
    /// Aprovada uma vez ou para o plano atual.
    Approved,
    /// Aprovada permanentemente para a regra da sessão.
    AlwaysApproved,
    /// Recusada ou mantida em modo de planejamento.
    Denied,
    /// Pergunta respondida pelo usuário.
    Answered,
    /// Expirada após o limite de `10 min` sem resposta.
    Expired,
    /// Ocultada manualmente sem responder no cliente.
    Dismissed,
}

/// Cartão individual na fila FIFO da `QueueView`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentsHudRequestItemV1 {
    /// Identificador único estável da solicitação.
    pub id: String,
    /// Provedor solicitante (`claude`, `codex`, `antigravity`).
    pub provider: String,
    /// Sessão associada quando informada pelo hook.
    pub session_id: String,
    /// Título resumido sanitizado da sessão ou workspace.
    pub session_title: String,
    /// Categoria (`permission`, `question`, `plan`).
    pub kind: AgentsHudRequestKindV1,
    /// Título objetivo do pedido.
    pub title: String,
    /// Contexto curto sanitizado (ex.: ferramenta ou passo do plano).
    pub summary: String,
    /// Nome da ferramenta associada quando for permissão (`Bash`, `Write`, ...).
    pub tool_name: String,
    /// Opções sugeridas para resposta rápida, se aplicável.
    pub options: Vec<String>,
    /// Instante UTC de criação em segundos.
    pub created_epoch: i64,
    /// Prazo máximo UTC (`created + 600s`) em segundos.
    pub deadline_epoch: i64,
    /// Estado atual da solicitação.
    pub status: AgentsHudRequestStatusV1,
    /// Indica se uma recusa encaminha a mensagem digitada de volta ao agente.
    pub denies_with_reply: bool,
    /// Canal de entrega (`hook_http`, `cli_hook`).
    pub source_channel: String,
}

/// Estado de entrega de um `Avião de Papel MCP` trocado entre sessões locais.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AgentsHudPaperPlaneStatusV1 {
    /// Na caixa aguardando consumo pela sessão destino.
    #[default]
    Queued,
    /// Entregue no turno seguinte da sessão destino.
    Delivered,
    /// Respondido via `reply_to`.
    Replied,
    /// Recusado por validação ou limite de saltos.
    Rejected,
}

/// Registro de comunicação entre sessões via protocolo `Aviões de Papel MCP`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentsHudPaperPlaneV1 {
    /// Identificador estável da mensagem.
    pub id: String,
    /// Provedor de origem (`tokibi_hud`, `claude`, `codex`, `antigravity`).
    pub sender_provider: String,
    /// Sessão de origem sanitizada.
    pub sender_session_id: String,
    /// Provedor da sessão de destino.
    pub target_provider: String,
    /// Sessão destino sanitizada.
    pub target_session_id: String,
    /// Assunto curto da instrução ou pergunta.
    pub topic: String,
    /// Resumo sanitizado da carga enviada.
    pub body_preview: String,
    /// Identificador da mensagem original caso esta seja uma resposta (`reply_to`).
    pub reply_to_id: Option<String>,
    /// Contagem acumulada de saltos (`1..=4`).
    pub hop_count: u8,
    /// Estado atual da entrega.
    pub status: AgentsHudPaperPlaneStatusV1,
    /// Timestamp UTC de criação em segundos.
    pub created_epoch: i64,
    /// Timestamp UTC da última atualização em segundos.
    pub updated_epoch: i64,
    /// Resumo curto da resposta registrada quando `status == Replied`.
    pub reply_preview: Option<String>,
}

/// Estado visual de cada Bot procedural exibido no `Top Notch`, `Notch Lateral` e `Header`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentsHudBotMarkV1 {
    /// Identificador do agente (`claude`, `codex`, `antigravity`).
    pub provider: String,
    /// Rótulo curto de exibição.
    pub title: String,
    /// Expressão/pose fechada do Bot (`idle`, `working`, `waiting`, `limit`, `error`).
    pub look: String,
    /// Indica trabalho em andamento agora.
    pub is_working: bool,
    /// Número de sessões ativas/recentes desse agente.
    pub active_sessions: u32,
    /// Quantidade de cartões pendentes na `QueueView` para este agente.
    pub pending_requests: u32,
    /// Maior porcentagem de uso entre as janelas desse agente (`0..=100`).
    pub max_used_percent: u8,
    /// Menor porcentagem restante entre as janelas desse agente (`0..=100`).
    pub remaining_percent: u8,
    /// Indica presença de subagentes ativos sob sessões desse provedor.
    pub subagents_active: bool,
}

/// Resumo consolidado que alimenta o contorno `Agents Glow` do `Top Notch` e do `Notch Lateral`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentsHudGlowSummaryV1 {
    /// Cor fechada calculada pelas regras do motor (`idle`, `green`, `amber`, `red`, `paused`).
    pub tone: AgentsHudGlowToneV1,
    /// Maior uso percentual observado em qualquer janela conectada (`0..=100`).
    pub max_used_percent: u8,
    /// Menor capacidade restante entre as janelas conectadas (`0..=100`).
    pub min_remaining_percent: u8,
    /// Número total de sessões ativas agora (`running` ou `waiting`).
    pub active_sessions: u32,
    /// Total de aprovações pendentes na `QueueView`.
    pub pending_requests: u32,
    /// Quantidade de `Aviões de Papel MCP` em voo/aguardando entrega.
    pub active_flights: u32,
    /// Provedor mais ativo no instante atual.
    pub lead_provider: String,
    /// Linha curta pronta para o resumo do `Top Notch`.
    pub headline: String,
    /// Subtítulo curto sem conteúdo confidencial de prompts.
    pub detail: String,
}

/// Rascunho validado de layout declarativo (equivalente ao `HUDTools` Declarative UI MCP).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentsHudMcpDraftV1 {
    /// Escopo alvo (`all` ou identificador da tela).
    pub screen_scope: String,
    /// Estilo proposto para o `Notch Lateral`.
    pub simple_style: AgentsHudSimpleStyleV1,
    /// Borda proposta para o `Notch Lateral`.
    pub edge: AgentsHudEdgeV1,
    /// Intensidade de glow proposta.
    pub glow_style: AgentsHudGlowStyleV1,
    /// Seções declaradas como ocultas pelo rascunho.
    pub hidden_sections: Vec<String>,
    /// Ordem declarada de blocos (`["bots", "quotas", "requests", "sessions"]`).
    pub blocks_order: Vec<String>,
    /// Indica se existe rascunho em memória ainda não salvo pelo usuário.
    pub draft_active: bool,
    /// Nota objetiva explicando se há alteração não salva ou apenas estado persistido.
    pub status_note: String,
    /// JSON formatado exibido e editável no construtor declarativo.
    pub raw_json: String,
}

/// Entrada da `QueueView` ou ação de decisão recebida por comando Tauri.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AgentsHudDecisionV1 {
    /// Permite a execução atual uma única vez.
    Allow,
    /// Permite continuamente na sessão atual.
    Always,
    /// Recusa a solicitação (opcionalmente com resposta do usuário).
    Deny,
    /// Envia resposta textual para pergunta do agente.
    Answer,
    /// Aprova plano proposto pelo agente.
    ApprovePlan,
    /// Solicita revisão contínua do plano pelo agente.
    KeepPlanning,
    /// Descarta da fila local do Tokibi sem alterar o cliente.
    Dismiss,
}

/// Snapshot consolidado consumido pela aba `Agents HUD`, `Top Notch` e `Notch Lateral`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentsHudSnapshotV1 {
    /// Identificador do contrato (`tokibi.agents_hud.v1`).
    pub contract: String,
    /// Versão do esquema (`1`).
    pub schema_version: u16,
    /// Instante UTC da última coleta consolidada em segundos.
    pub updated_at_epoch: i64,
    /// Configurações persistidas de borda, estilo simples e `Agents Glow`.
    pub config: AgentsHudEdgeNotchConfigV1,
    /// Resumo em tempo real do contorno `Agents Glow`.
    pub glow: AgentsHudGlowSummaryV1,
    /// Estados individuais dos Bots por agente.
    pub bots: Vec<AgentsHudBotMarkV1>,
    /// Cotas em tempo real reutilizadas do motor de telemetria IA (`AiTelemetryHandle`).
    pub quotas: Vec<GadgetsAiProviderQuotaV1>,
    /// Estatísticas reais agregadas + mapa de calor `52` semanas.
    pub stats: AgentsHudStatsSnapshotV1,
    /// Sessões indexadas com timeline de turnos e árvore pai/subagente.
    pub sessions: Vec<AgentsHudSessionDetailV1>,
    /// Solicitações da fila `QueueView`.
    pub requests: Vec<AgentsHudRequestItemV1>,
    /// Fila e recibos dos `Aviões de Papel MCP`.
    pub paper_planes: Vec<AgentsHudPaperPlaneV1>,
    /// Rascunho/estado salvo de layout declarativo (`HUDTools` MCP).
    pub mcp_draft: AgentsHudMcpDraftV1,
    /// Diagnóstico dos hooks opt-in por cliente CLI.
    pub hooks: Vec<GadgetsAiHookStatusV1>,
    /// Resumo GitHub associado quando habilitado.
    pub github: GadgetsGithubSummaryV1,
    /// Diagnóstico legível das fontes locais escaneadas (`sem caminhos absolutos`).
    pub sources_summary: Vec<String>,
}

/// Estado persistido em disco para preservar preferências visuais e voos recentes entre reinícios.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct AgentsHudPersistedStateV1 {
    /// Versão do formato salvo em disco.
    pub version: u16,
    /// Preferências do `Top Notch Glow` e `Notch Lateral`.
    pub config: AgentsHudEdgeNotchConfigV1,
    /// Faixa de estatísticas selecionada (`today`, `7d`, `30d`, `90d`, `year`).
    pub range_key: String,
    /// Exclui leituras de cache das métricas de tokens.
    pub exclude_cache_read: bool,
    /// Filtro de provedor ativo no painel de estatísticas (`all` ou ID específico).
    pub provider_filter: String,
    /// Histórico recente de `Aviões de Papel MCP` trocados localmente.
    pub paper_planes: Vec<AgentsHudPaperPlaneV1>,
}

impl Default for AgentsHudPersistedStateV1 {
    fn default() -> Self {
        Self {
            version: AGENTS_HUD_SCHEMA_VERSION,
            config: AgentsHudEdgeNotchConfigV1::default(),
            range_key: "7d".to_owned(),
            exclude_cache_read: false,
            provider_filter: "all".to_owned(),
            paper_planes: Vec::new(),
        }
    }
}

/// Parâmetros aceitos por `refresh_agents_hud` para alterar filtros e disparar releitura opcional.
#[derive(Debug, Clone, Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
pub struct AgentsHudQueryInputV1 {
    /// Faixa de estatísticas (`today`, `7d`, `30d`, `90d`, `year`).
    pub range_key: Option<String>,
    /// Filtro de provedor (`all`, `claude`, `codex`, `antigravity`, ...).
    pub provider_filter: Option<String>,
    /// Alternância de contagem sem `cache_read`.
    pub exclude_cache_read: Option<bool>,
    /// Data civil opcional filtrada pelo clique no calendário 52 semanas (`YYYY-MM-DD` ou `""` para limpar).
    pub selected_day: Option<String>,
    /// Força atualização imediata de cotas CLI além da releitura incremental de logs.
    pub force_probe: Option<bool>,
}
