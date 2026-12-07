use serde::{Deserialize, Serialize};

/// Identificador estável dos widgets first-party que podem aparecer no host nativo.
pub const TASKBAR_WIDGET_CONTRACT_ID: &str = "tokibi.taskbar.widget";

/// Versão atual do formato dos snapshots e comandos da taskbar.
pub const TASKBAR_WIDGET_SCHEMA_VERSION: u16 = 1;
/// Quantidade máxima de bytes UTF-8 aceita no título do widget.
pub const TASKBAR_WIDGET_TITLE_MAX_BYTES: usize = 64;
/// Quantidade máxima de bytes UTF-8 aceita no subtítulo do widget.
pub const TASKBAR_WIDGET_SUBTITLE_MAX_BYTES: usize = 160;

/// Identificadores de widgets incorporados aceitos por esta versão do contrato.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum TaskbarWidgetIdV1 {
    TokibiDock,
}

/// Estado geral de disponibilidade apresentado por um widget incorporado.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TaskbarWidgetStateV1 {
    Loading,
    Ready,
    Unavailable,
}

/// Texto simples para apresentação; o host deve exibir como texto, nunca interpretar como marcação.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TaskbarWidgetPresentationV1 {
    /// Título obrigatório, limitado por `TASKBAR_WIDGET_TITLE_MAX_BYTES`.
    pub title: String,
    /// Subtítulo opcional, limitado por `TASKBAR_WIDGET_SUBTITLE_MAX_BYTES`.
    pub subtitle: Option<String>,
}

/// Estado versionado enviado pelo Core do Tokibi ao host de uma superfície da taskbar.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TaskbarWidgetSnapshotV1 {
    /// Identifica qual contrato define os campos desta mensagem.
    pub contract: String,
    /// Versão da estrutura e das regras que o receptor precisa aceitar.
    pub schema_version: u16,
    /// Widget ao qual este estado pertence.
    pub widget_id: TaskbarWidgetIdV1,
    /// Aumenta a cada atualização para o host descartar estados antigos que chegarem atrasados.
    pub sequence: u64,
    /// Disponibilidade geral do widget no momento desta atualização.
    pub state: TaskbarWidgetStateV1,
    /// Título e subtítulo simples que a interface pode mostrar.
    pub presentation: TaskbarWidgetPresentationV1,
}

/// Ações limitadas que o host pode solicitar à shell do Tokibi.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TaskbarWidgetActionV1 {
    RestoreMainWindow,
    ExpandDock,
    CollapseDock,
}

/// Comando limitado recebido do host; a ação não carrega argumentos arbitrários.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TaskbarWidgetCommandV1 {
    /// Identifica o contrato que valida este comando.
    pub contract: String,
    /// Versão do formato solicitada pelo host.
    pub schema_version: u16,
    /// Widget ao qual a ação se refere.
    pub widget_id: TaskbarWidgetIdV1,
    /// ID único na sessão do host; o receptor usa esse valor para ignorar repetição.
    pub command_id: u64,
    /// Ação enumerada solicitada, sem texto ou comando livre.
    pub action: TaskbarWidgetActionV1,
}

/// Tipos fechados de eventos que o host nativo pode devolver à shell do Tokibi.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TaskbarWidgetInteractionKindV1 {
    PointerEntered,
    PointerExited,
    Activate,
    SnapshotApplied,
}

/// Evento local recebido do Explorer; não carrega texto, caminhos nem comandos livres.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TaskbarWidgetInteractionV1 {
    /// Identifica o contrato que define os campos deste evento.
    pub contract: String,
    /// Versão do formato que o adaptador precisa validar.
    pub schema_version: u16,
    /// Widget cuja superfície originou o evento.
    pub widget_id: TaskbarWidgetIdV1,
    /// Número crescente atribuído pelo hook para rejeitar eventos repetidos ou atrasados.
    pub sequence: u64,
    /// Ação fechada executada pelo ponteiro ou pela atualização visual.
    pub kind: TaskbarWidgetInteractionKindV1,
    /// Snapshot aplicado, obrigatório somente para `SnapshotApplied`.
    pub snapshot_sequence: Option<u64>,
}
