use tokibi_contracts::taskbar_widget::{
    TASKBAR_WIDGET_CONTRACT_ID, TASKBAR_WIDGET_SCHEMA_VERSION, TaskbarWidgetCommandV1,
    TASKBAR_WIDGET_SUBTITLE_MAX_BYTES, TASKBAR_WIDGET_TITLE_MAX_BYTES, TaskbarWidgetSnapshotV1,
    TaskbarWidgetInteractionKindV1, TaskbarWidgetInteractionV1,
};

/// Cria o snapshot inicial que a cápsula mostra quando a moldura principal está disponível.
///
/// # Parâmetros
/// - `sequence`: número crescente atribuído pelo adaptador nesta sessão; deve ser maior que zero.
///
/// # Retorno
/// Snapshot v1 com texto fixo do produto, sem dados do renderer nem estado pessoal do usuário.
pub fn initial_taskbar_widget_snapshot(sequence: u64) -> TaskbarWidgetSnapshotV1 {
    taskbar_widget_snapshot(
        sequence,
        tokibi_contracts::taskbar_widget::TaskbarWidgetPresentationV1 {
            title: "Tokibi".to_owned(),
            subtitle: Some("Base principal disponível".to_owned()),
        },
    )
}

/// Monta um snapshot com texto previamente preparado para a cápsula nativa da taskbar.
///
/// # Parâmetros
/// - `sequence`: número crescente atribuído pelo adaptador durante esta sessão; precisa ser maior que zero.
/// - `presentation`: título/subtítulo simples já limitados pelo adaptador; o host os exibe como texto e não interpreta marcação.
///
/// # Retorno
/// Snapshot v1 com contrato e identificador Tokibi fixos; o chamador ainda deve executar `validate_taskbar_widget_snapshot`.
pub fn taskbar_widget_snapshot(
    sequence: u64,
    presentation: tokibi_contracts::taskbar_widget::TaskbarWidgetPresentationV1,
) -> TaskbarWidgetSnapshotV1 {
    TaskbarWidgetSnapshotV1 {
        contract: TASKBAR_WIDGET_CONTRACT_ID.to_owned(),
        schema_version: TASKBAR_WIDGET_SCHEMA_VERSION,
        widget_id: tokibi_contracts::taskbar_widget::TaskbarWidgetIdV1::TokibiDock,
        sequence,
        state: tokibi_contracts::taskbar_widget::TaskbarWidgetStateV1::Ready,
        presentation,
    }
}

/// Erros estáveis para rejeitar dados inválidos do contrato local do widget.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TaskbarWidgetValidationError {
    WrongContract,
    UnsupportedSchemaVersion,
    InvalidSequence,
    InvalidCommandId,
    InvalidInteractionSequence,
    InvalidSnapshotSequence,
    EmptyTitle,
    TextTooLong,
    ControlCharacter,
}

/// Valida a forma de um evento recebido do helper antes de encaminhá-lo à janela do dock.
///
/// # Parâmetros
/// - `interaction`: evento emprestado somente para leitura; foi convertido de uma linha local de formato fechado.
///
/// # Retorno
/// `Ok(())` quando contrato, versão, sequência e relação entre tipo e snapshot forem válidos.
pub fn validate_taskbar_widget_interaction(
    interaction: &TaskbarWidgetInteractionV1,
) -> Result<(), TaskbarWidgetValidationError> {
    if interaction.contract != TASKBAR_WIDGET_CONTRACT_ID {
        return Err(TaskbarWidgetValidationError::WrongContract);
    }
    if interaction.schema_version != TASKBAR_WIDGET_SCHEMA_VERSION {
        return Err(TaskbarWidgetValidationError::UnsupportedSchemaVersion);
    }
    if interaction.sequence == 0 {
        return Err(TaskbarWidgetValidationError::InvalidInteractionSequence);
    }

    match (interaction.kind, interaction.snapshot_sequence) {
        (TaskbarWidgetInteractionKindV1::SnapshotApplied, Some(sequence))
            if sequence > 0 => Ok(()),
        (TaskbarWidgetInteractionKindV1::SnapshotApplied, _) => {
            Err(TaskbarWidgetValidationError::InvalidSnapshotSequence)
        }
        (_, None) => Ok(()),
        (_, Some(_)) => Err(TaskbarWidgetValidationError::InvalidSnapshotSequence),
    }
}

/// Valida o snapshot controlado pelo Core antes de enviá-lo ao host nativo da taskbar.
///
/// # Parâmetros
/// - `snapshot`: referência somente para leitura aos dados que serão apresentados; a função não os altera.
///
/// # Retorno
/// `Ok(())` se contrato, versão, sequência e textos forem aceitos; caso contrário, informa a primeira regra violada.
pub fn validate_taskbar_widget_snapshot(
    snapshot: &TaskbarWidgetSnapshotV1,
) -> Result<(), TaskbarWidgetValidationError> {
    if snapshot.contract != TASKBAR_WIDGET_CONTRACT_ID {
        return Err(TaskbarWidgetValidationError::WrongContract);
    }
    if snapshot.schema_version != TASKBAR_WIDGET_SCHEMA_VERSION {
        return Err(TaskbarWidgetValidationError::UnsupportedSchemaVersion);
    }
    if snapshot.sequence == 0 {
        return Err(TaskbarWidgetValidationError::InvalidSequence);
    }
    if snapshot.presentation.title.trim().is_empty() {
        return Err(TaskbarWidgetValidationError::EmptyTitle);
    }

    validate_plain_text(&snapshot.presentation.title, TASKBAR_WIDGET_TITLE_MAX_BYTES)?;
    if let Some(subtitle) = &snapshot.presentation.subtitle {
        validate_plain_text(subtitle, TASKBAR_WIDGET_SUBTITLE_MAX_BYTES)?;
    }

    Ok(())
}

/// Valida uma resposta do host antes de o adaptador convertê-la em uma ação nomeada do Tokibi.
///
/// # Parâmetros
/// - `command`: comando recebido do host, emprestado somente para leitura; não autoriza execução por si só.
///
/// # Retorno
/// `Ok(())` se contrato, versão e identificador forem válidos; caso contrário, informa o erro encontrado.
pub fn validate_taskbar_widget_command(
    command: &TaskbarWidgetCommandV1,
) -> Result<(), TaskbarWidgetValidationError> {
    if command.contract != TASKBAR_WIDGET_CONTRACT_ID {
        return Err(TaskbarWidgetValidationError::WrongContract);
    }
    if command.schema_version != TASKBAR_WIDGET_SCHEMA_VERSION {
        return Err(TaskbarWidgetValidationError::UnsupportedSchemaVersion);
    }
    if command.command_id == 0 {
        return Err(TaskbarWidgetValidationError::InvalidCommandId);
    }

    Ok(())
}

// Aplica limites de tamanho em bytes UTF-8 e rejeita caracteres de controle antes da apresentação.
// `value` é texto emprestado; `max_bytes` é o máximo permitido, não uma quantidade de caracteres.
fn validate_plain_text(
    value: &str,
    max_bytes: usize,
) -> Result<(), TaskbarWidgetValidationError> {
    if value.len() > max_bytes {
        return Err(TaskbarWidgetValidationError::TextTooLong);
    }
    if value.chars().any(char::is_control) {
        return Err(TaskbarWidgetValidationError::ControlCharacter);
    }

    Ok(())
}
