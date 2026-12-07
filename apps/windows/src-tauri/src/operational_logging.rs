use std::{
    fs::{self, OpenOptions},
    io::{self, Write},
    path::{Path, PathBuf},
    process,
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc, Mutex,
    },
    time::{SystemTime, UNIX_EPOCH},
};

use serde_json::json;

/// Tamanho máximo de cada arquivo JSON Lines; o arquivo anterior é mantido como uma única cópia rotacionada.
const MAX_LOG_FILE_BYTES: u64 = 4 * 1024 * 1024;
/// Limite de segurança para uma linha; os campos atuais são fechados e devem ficar muito abaixo dele.
const MAX_LOG_RECORD_BYTES: usize = 4 * 1024;
/// Nome estável do arquivo de eventos operacionais locais do Tokibi.
const LOG_FILE_NAME: &str = "tokibi-operational.jsonl";
/// Nome da cópia anterior mantida durante a rotação.
const ROTATED_LOG_FILE_NAME: &str = "tokibi-operational.1.jsonl";
/// Contador local usado para distinguir operações da mesma instância do processo.
static NEXT_OPERATION_NUMBER: AtomicU64 = AtomicU64::new(1);

/// Nível fechado que impede texto livre de controlar a severidade gravada.
#[derive(Clone, Copy)]
pub(crate) enum LogSeverity {
    /// Transição esperada de ciclo de vida ou operação confirmada.
    Info,
    /// Condição recuperável que precisa de investigação se persistir.
    Warn,
    /// Operação que terminou com falha.
    Error,
}

impl LogSeverity {
    /// Converte o nível fechado para o rótulo estável gravado no arquivo.
    fn as_str(self) -> &'static str {
        match self {
            Self::Info => "info",
            Self::Warn => "warn",
            Self::Error => "error",
        }
    }
}

/// Dados permitidos para um evento operacional; os textos são constantes internas, nunca conteúdo livre do renderer.
pub(crate) struct LogEvent<'a> {
    /// Área própria que emitiu o evento, como `application` ou `music_webview`.
    pub(crate) component: &'static str,
    /// Nome estável da transição ou resultado registrado.
    pub(crate) event: &'static str,
    /// Severidade controlada pelo código do Tokibi.
    pub(crate) severity: LogSeverity,
    /// ID local da operação, criado pelo backend e validado antes de aceitar dados do helper ou renderer.
    pub(crate) operation_id: &'a str,
    /// Etapa fechada do fluxo em que o evento ocorreu.
    pub(crate) stage: &'static str,
    /// Resultado fechado, por exemplo `started`, `succeeded`, `failed` ou um estado do WebView2.
    pub(crate) outcome: &'static str,
    /// Código estável de falha; nunca deve conter a mensagem bruta de uma biblioteca ou site.
    pub(crate) error_code: Option<&'static str>,
    /// ID enumerado de provedor, quando a operação pertence ao módulo Música.
    pub(crate) provider_id: Option<&'static str>,
    /// Código numérico devolvido por uma API local; não contém mensagem ou caminho.
    pub(crate) platform_code: Option<i64>,
    /// Tempo decorrido da operação em milissegundos, quando foi medido.
    pub(crate) duration_ms: Option<u64>,
}

/// Compartilha o gravador local entre comandos Tauri e a thread que lê o helper.
#[derive(Clone)]
pub(crate) struct OperationalLogger {
    /// Escritas serializadas para que linhas e rotação não concorram dentro do processo Tokibi.
    sink: Option<Arc<Mutex<JsonlSink>>>,
    /// Correlação gerada ao iniciar esta instância do Tokibi e repetida em todos os registros.
    session_id: String,
}

/// Destino JSON Lines com um arquivo ativo e uma geração rotacionada.
struct JsonlSink {
    /// Caminho fixo sob o diretório local do aplicativo; nunca vem da interface.
    active_path: PathBuf,
    /// Cópia mais recente preservada quando o arquivo ativo atinge o limite.
    rotated_path: PathBuf,
}

impl OperationalLogger {
    /// Prepara o diretório e o destino de logs sem ler ou apagar registros existentes.
    ///
    /// # Parâmetros
    /// - `app_local_data_dir`: diretório local resolvido pelo runtime Tauri para este aplicativo; é emprestado e não pode vir do renderer.
    ///
    /// # Retorno
    /// Logger com ID de sessão novo ou erro de I/O se o diretório de logs não puder ser criado.
    pub(crate) fn open(app_local_data_dir: &Path) -> io::Result<Self> {
        let log_directory = app_local_data_dir.join("logs");
        fs::create_dir_all(&log_directory)?;
        Ok(Self {
            sink: Some(Arc::new(Mutex::new(JsonlSink {
                active_path: log_directory.join(LOG_FILE_NAME),
                rotated_path: log_directory.join(ROTATED_LOG_FILE_NAME),
            }))),
            session_id: Self::new_operation_id(),
        })
    }

    /// Mantém o aplicativo utilizável quando o destino local não puder ser aberto.
    ///
    /// # Retorno
    /// Logger desativado, sem caminho alternativo ou gravação fora dos dados locais do Tokibi.
    pub(crate) fn unavailable() -> Self {
        Self {
            sink: None,
            session_id: Self::new_operation_id(),
        }
    }

    /// Gera um identificador sem dados pessoais para correlacionar uma operação entre processos.
    ///
    /// # Retorno
    /// Texto hexadecimal no formato `PID-SEQ`, com PID do processo e contador local; não contém caminho ou identidade do usuário.
    pub(crate) fn new_operation_id() -> String {
        let sequence = NEXT_OPERATION_NUMBER.fetch_add(1, Ordering::Relaxed);
        format!("{:08x}-{sequence:016x}", process::id())
    }

    /// Confere o formato fechado de correlação aceito do processo helper e da interface.
    ///
    /// # Parâmetros
    /// - `value`: identificador emprestado em ASCII `8 hexadecimais-16 hexadecimais`; não é normalizado nem retido.
    ///
    /// # Retorno
    /// `true` somente para os 25 caracteres exatos gerados por `new_operation_id`.
    pub(crate) fn is_valid_operation_id(value: &str) -> bool {
        let bytes = value.as_bytes();
        bytes.len() == 25
            && bytes[8] == b'-'
            && bytes
                .iter()
                .enumerate()
                .all(|(index, byte)| index == 8 || byte.is_ascii_hexdigit())
    }

    /// Acrescenta um evento redigido e limita o crescimento total dos arquivos locais.
    ///
    /// # Parâmetros
    /// - `event`: campos fechados do evento; somente `operation_id` é emprestado e precisa permanecer válido até o fim da gravação.
    ///
    /// # Retorno e falhas
    /// `true` quando a linha foi escrita e descarregada para o sistema operacional; `false` se o destino, a serialização ou a gravação falhar. Um lock envenenado é recuperado para tentar escrever sem interromper a operação principal.
    pub(crate) fn record(&self, event: LogEvent<'_>) -> bool {
        if !Self::is_valid_operation_id(event.operation_id) {
            return false;
        }
        let Some(sink) = &self.sink else {
            return false;
        };

        let timestamp_utc_ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|elapsed| elapsed.as_millis() as u64)
            .unwrap_or_default();
        let mut line = match serde_json::to_vec(&json!({
            "timestamp_utc_ms": timestamp_utc_ms,
            "application_version": env!("CARGO_PKG_VERSION"),
            "process_id": process::id(),
            "session_id": self.session_id,
            "operation_id": event.operation_id,
            "component": event.component,
            "event": event.event,
            "severity": event.severity.as_str(),
            "stage": event.stage,
            "outcome": event.outcome,
            "error_code": event.error_code,
            "provider_id": event.provider_id,
            "platform_code": event.platform_code,
            "duration_ms": event.duration_ms,
        })) {
            Ok(line) if line.len() < MAX_LOG_RECORD_BYTES => line,
            _ => return false,
        };
        line.push(b'\n');

        let mut sink = match sink.lock() {
            Ok(sink) => sink,
            Err(poisoned) => poisoned.into_inner(),
        };
        sink.append(&line).is_ok()
    }
}

impl JsonlSink {
    /// Escreve uma única linha e rotaciona os arquivos antes de ultrapassar o limite configurado.
    ///
    /// # Parâmetros
    /// - `self`: destino local mutável que serializa a gravação e a rotação.
    /// - `line`: linha JSON UTF-8 terminada em LF; o chamador já aplicou limite e redação.
    ///
    /// # Retorno e efeitos
    /// Retorna erro de I/O se o arquivo não puder ser consultado, rotacionado, aberto ou gravado; o arquivo mais antigo é excluído somente quando uma nova rotação é necessária.
    fn append(&mut self, line: &[u8]) -> io::Result<()> {
        let current_size = match fs::metadata(&self.active_path) {
            Ok(metadata) => metadata.len(),
            Err(error) if error.kind() == io::ErrorKind::NotFound => 0,
            Err(error) => return Err(error),
        };
        if current_size.saturating_add(line.len() as u64) > MAX_LOG_FILE_BYTES {
            self.rotate()?;
        }

        let mut file = OpenOptions::new()
            .create(true)
            .append(true)
            .open(&self.active_path)?;
        file.write_all(line)?;
        file.flush()
    }

    /// Preserva a geração ativa como cópia recente e remove a cópia anterior para manter o limite de armazenamento.
    ///
    /// # Parâmetros
    /// - `self`: destino mutável cujo arquivo ativo pode ser renomeado após fechar cada handle de escrita.
    ///
    /// # Retorno e efeitos
    /// Retorna erro de I/O se a cópia anterior não puder ser removida ou se o arquivo ativo não puder ser renomeado; não apaga o arquivo ativo antes de preservar sua geração.
    fn rotate(&mut self) -> io::Result<()> {
        match fs::remove_file(&self.rotated_path) {
            Ok(()) => {}
            Err(error) if error.kind() == io::ErrorKind::NotFound => {}
            Err(error) => return Err(error),
        }

        match fs::rename(&self.active_path, &self.rotated_path) {
            Ok(()) => Ok(()),
            Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
            Err(error) => Err(error),
        }
    }
}
