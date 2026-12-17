//! Aprovação de permissões de agentes de IA (Claude Code, Codex) a partir do deck `ESP32-S3`.
//!
//! Fluxo ponta a ponta:
//! 1. O CLI dispara o hook `PermissionRequest` e executa `tokibi --agent-hook <provedor>`.
//! 2. O relé posta o pedido sanitizado em `127.0.0.1` (`/api/ai/permission`) e **bloqueia** aguardando decisão.
//! 3. O servidor registra o pedido no [`ApprovalBroker`] e o ouvinte envia o pacote `TKB1` tipo `0x04` ao deck.
//! 4. O usuário segura "Permitir" (ou toca "Negar") na placa; o firmware responde com pacote `0x10`.
//! 5. A ponte serial entrega a resposta ao broker, o servidor responde ao relé e o relé imprime a decisão
//!    no formato do provedor (stdout JSON). Sem resposta, o relé não imprime nada e o CLI mostra o diálogo normal.
//!
//! Tudo aqui usa somente a biblioteca padrão para ser testável sem dependências de rede ou de Tauri.

use crate::esp32_rgb565::{crc32_ieee, ESP32_SCREEN_HEIGHT, ESP32_SCREEN_WIDTH, ESP32_WIRE_MAGIC};
use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Condvar, Mutex, MutexGuard, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

/// Tipo de pacote `TKB1` `0x04`: PC → deck, novo pedido de permissão (JSON compacto).
pub const ESP32_PKT_PERM_REQUEST: u8 = 0x04;
/// Tipo de pacote `TKB1` `0x05`: PC → deck, pedido encerrado/removido (JSON compacto).
pub const ESP32_PKT_PERM_CLEAR: u8 = 0x05;
/// Tipo de pacote `TKB1` `0x10`: deck → PC, resposta do usuário (JSON compacto).
pub const ESP32_PKT_PERM_ANSWER: u8 = 0x10;

/// Tempo máximo que o relé bloqueia aguardando o deck (menor que o `timeout` do hook no CLI).
pub const PERMISSION_WAIT_MAX_SEC: u64 = 85;
/// `timeout` (segundos) gravado no hook `PermissionRequest` dos CLIs; precisa exceder a espera do relé.
pub const PERMISSION_HOOK_TIMEOUT_SEC: u64 = 90;
/// Intervalo com que o relé verifica se o hook ainda está vivo enquanto espera.
pub const PERMISSION_PROBE_INTERVAL: Duration = Duration::from_millis(400);
/// Máximo de pedidos simultâneos em espera (protege o pool de workers HTTP do servidor loopback).
pub const PERMISSION_MAX_PENDING: usize = 6;
/// Máximo de caracteres do resumo exibido no deck (duas linhas na fonte compacta).
pub const PERMISSION_SUMMARY_MAX_CHARS: usize = 110;
/// Limite de bytes do JSON de resposta aceito vindo do deck.
const MAX_ANSWER_PAYLOAD: usize = 256;
/// Tamanho do cabeçalho `TKB1` (`magic` 4 + tipo 1 + largura 2 + altura 2 + traje 1 + página 1 + tamanho 4 + CRC 4).
pub(crate) const TKB1_HEADER_BYTES: usize = 19;
/// Teto do buffer de reassembly do leitor de respostas do deck.
const ANSWER_READER_MAX_BUFFER: usize = 8 * 1024;

/// Decisão do usuário sobre um pedido de permissão.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ApprovalDecision {
    /// Executar a ação uma única vez (não cria regra permanente).
    Allow,
    /// Recusar a ação; o agente recebe uma mensagem curta explicando a recusa.
    Deny,
}

impl ApprovalDecision {
    /// Código textual estável usado nos pacotes e no corpo HTTP (`"allow"` ou `"deny"`).
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Allow => "allow",
            Self::Deny => "deny",
        }
    }

    /// Interpreta o código textual; qualquer outro valor é rejeitado (nunca assume "permitir").
    pub fn parse(raw: &str) -> Option<Self> {
        match raw {
            "allow" => Some(Self::Allow),
            "deny" => Some(Self::Deny),
            _ => None,
        }
    }
}

/// Escapa texto para dentro de uma string JSON (sem as aspas externas).
pub fn json_escape(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len() + 2);
    for ch in raw.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out
}

/// Indica se o provedor possui hook de permissão bloqueante suportado (`claude` e `codex`).
pub fn provider_supports_permission_hook(provider: &str) -> bool {
    matches!(provider, "claude" | "codex")
}

/// Monta o JSON que o relé imprime em `stdout` para o CLI aplicar a decisão.
///
/// # Parâmetros
/// - `provider`: `"claude"` ou `"codex"` (ambos usam `hookSpecificOutput.decision.behavior`).
/// - `decision`: decisão do usuário.
/// - `deny_message`: texto curto mostrado ao agente quando a decisão é recusar.
///
/// # Retorno
/// `None` para provedores sem hook de permissão suportado, para nunca emitir um formato desconhecido.
pub fn render_permission_hook_stdout(
    provider: &str,
    decision: ApprovalDecision,
    deny_message: &str,
) -> Option<String> {
    if !provider_supports_permission_hook(provider) {
        return None;
    }
    let body = match decision {
        ApprovalDecision::Allow => "{\"behavior\":\"allow\"}".to_owned(),
        ApprovalDecision::Deny => format!(
            "{{\"behavior\":\"deny\",\"message\":\"{}\"}}",
            json_escape(deny_message)
        ),
    };
    Some(format!(
        "{{\"hookSpecificOutput\":{{\"hookEventName\":\"PermissionRequest\",\"decision\":{body}}}}}"
    ))
}

/// Palavras que, dentro do nome de uma opção ou chave, indicam valor secreto.
const SECRET_WORDS: &[&str] = &[
    "pass", "token", "secret", "key", "auth", "pwd", "cred", "cookie", "bearer",
];
/// Prefixos conhecidos de credenciais coladas diretamente em comandos.
const SECRET_PREFIXES: &[&str] = &[
    "sk-", "sk_", "ghp_", "gho_", "ghs_", "ghu_", "github_pat_", "xoxb-", "xoxp-", "xoxa-", "akia", "asia",
    "aiza", "glpat-", "npm_", "pypi-",
];

fn contains_secret_word(lower: &str) -> bool {
    SECRET_WORDS.iter().any(|w| lower.contains(w))
}

/// Esconde um token isolado do comando quando ele parece credencial.
fn redact_token(token: &str, prev_lower: &str) -> String {
    let lower = token.to_ascii_lowercase();
    // Valor após `Bearer`/`token`/`--password` etc.: o token seguinte é o segredo.
    let prev_is_secret_flag = prev_lower == "bearer"
        || prev_lower == "basic"
        || (prev_lower.starts_with('-') && contains_secret_word(prev_lower) && !token.starts_with('-'));
    if prev_is_secret_flag {
        return "***".to_owned();
    }
    // URL com credenciais embutidas: `https://user:senha@host`.
    if let Some(scheme_end) = token.find("://") {
        let rest = &token[scheme_end + 3..];
        let authority_end = rest.find('/').unwrap_or(rest.len());
        if let Some(at) = rest[..authority_end].rfind('@') {
            return format!("{}***@{}", &token[..scheme_end + 3], &rest[at + 1..]);
        }
    }
    // `chave=valor` com chave sensível (também cobre `--api-key=abc`).
    if let Some(eq) = token.find('=') {
        let key_lower = &lower[..eq];
        if contains_secret_word(key_lower) {
            return format!("{}=***", &token[..eq]);
        }
    }
    if SECRET_PREFIXES.iter().any(|p| lower.starts_with(p)) && token.len() >= 12 {
        return "***".to_owned();
    }
    // JWT (`eyJ...`) e blobs opacos longos (hash/base64) sem separador de caminho.
    let opaque_chars = token
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '+' | '='));
    let has_digit = token.chars().any(|c| c.is_ascii_digit());
    let has_alpha = token.chars().any(|c| c.is_ascii_alphabetic());
    if (lower.starts_with("eyj") && token.len() >= 20)
        || (token.len() >= 32 && opaque_chars && has_digit && has_alpha)
    {
        return "***".to_owned();
    }
    token.to_owned()
}

/// Gera o resumo seguro exibido no deck: sem controles, com segredos ocultos e tamanho limitado.
///
/// # Parâmetros
/// - `tool_name`: nome da ferramenta (`Bash`, `Write`, ...), já curto.
/// - `primary_text`: comando ou caminho principal extraído do payload do hook.
pub fn summarize_permission_text(tool_name: &str, primary_text: &str) -> String {
    let cleaned: String = primary_text
        .chars()
        .map(|c| if c.is_control() { ' ' } else { c })
        .collect();
    let mut prev_lower = String::new();
    let mut parts: Vec<String> = Vec::new();
    for token in cleaned.split_whitespace() {
        parts.push(redact_token(token, &prev_lower));
        prev_lower = token.to_ascii_lowercase();
    }
    let joined = parts.join(" ");
    let text = if joined.is_empty() {
        tool_name.to_owned()
    } else {
        joined
    };
    truncate_chars(&text, PERMISSION_SUMMARY_MAX_CHARS)
}

/// Corta em `max` caracteres (não bytes) acrescentando reticências ASCII quando necessário.
pub fn truncate_chars(text: &str, max: usize) -> String {
    if text.chars().count() <= max {
        return text.to_owned();
    }
    let mut out: String = text.chars().take(max.saturating_sub(3)).collect();
    out.push_str("...");
    out
}

/// Visão imutável de um pedido em espera, entregue ao deck e à interface.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PendingView {
    /// Identificador único e crescente do pedido.
    pub id: u64,
    /// Provedor solicitante (`claude` ou `codex`).
    pub provider: String,
    /// Rótulo curto do projeto (nome da pasta).
    pub project: String,
    /// Nome da ferramenta (`Bash`, `Write`, ...).
    pub tool: String,
    /// Resumo sanitizado do comando ou arquivo.
    pub summary: String,
    /// Segundos restantes até o relé desistir e devolver o controle ao diálogo do CLI.
    pub expires_in_sec: u64,
}

/// Dados de entrada de um novo pedido (já sanitizados pelo chamador).
#[derive(Debug, Clone)]
pub struct SubmitParams {
    pub provider: String,
    pub session_id: String,
    pub project: String,
    pub tool: String,
    pub summary: String,
}

/// Motivos pelos quais um pedido não entra na fila (o relé então não imprime nada).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SubmitError {
    /// Aprovação desligada por configuração.
    Disabled,
    /// Nenhum deck conectado para exibir o pedido.
    DeckOffline,
    /// Fila cheia ([`PERMISSION_MAX_PENDING`]).
    TooMany,
}

/// Resultado da espera por uma decisão.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WaitOutcome {
    /// O usuário decidiu no deck.
    Decided(ApprovalDecision),
    /// Ninguém respondeu no prazo.
    TimedOut,
    /// O pedido foi encerrado por outro motivo (sessão resolvida no PC, desligamento, deck desconectou).
    Cancelled,
}

/// Erros ao registrar uma resposta vinda do deck.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AnswerError {
    /// Identificador desconhecido, já respondido ou expirado.
    NotWaiting,
}

/// Eventos que o broker entrega ao ouvinte (ponte do deck).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum BrokerEvent {
    /// Novo pedido para exibir; `queued` conta os pedidos em espera incluindo este.
    Requested { view: PendingView, queued: usize },
    /// Pedido encerrado; `reason` é um código curto (`answered`, `timeout`, `resolved_pc`, `cancelled`).
    Cleared { id: u64, reason: &'static str },
}

type Listener = Arc<dyn Fn(BrokerEvent) + Send + Sync + 'static>;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum EntryState {
    Waiting,
    Decided(ApprovalDecision),
    Cancelled,
}

struct Entry {
    id: u64,
    provider: String,
    session_id: String,
    project: String,
    tool: String,
    summary: String,
    created: Instant,
    deadline: Instant,
    state: EntryState,
}

struct Inner {
    next_id: u64,
    entries: VecDeque<Entry>,
}

/// Fila bloqueante de pedidos de permissão compartilhada entre servidor loopback e ponte do deck.
pub struct ApprovalBroker {
    inner: Mutex<Inner>,
    changed: Condvar,
    enabled: AtomicBool,
    deck_online: AtomicBool,
    listener: Mutex<Option<Listener>>,
}

impl Default for ApprovalBroker {
    fn default() -> Self {
        Self::new()
    }
}

impl ApprovalBroker {
    /// Cria um broker vazio, habilitado e sem deck conectado.
    pub fn new() -> Self {
        Self {
            inner: Mutex::new(Inner {
                next_id: 1,
                entries: VecDeque::new(),
            }),
            changed: Condvar::new(),
            enabled: AtomicBool::new(true),
            deck_online: AtomicBool::new(false),
            listener: Mutex::new(None),
        }
    }

    fn lock(&self) -> MutexGuard<'_, Inner> {
        match self.inner.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        }
    }

    /// Liga ou desliga a aprovação pelo deck (desligada: o relé não imprime nada e o CLI pergunta no PC).
    pub fn set_enabled(&self, enabled: bool) {
        self.enabled.store(enabled, Ordering::SeqCst);
    }

    /// Informa se a aprovação pelo deck está habilitada.
    pub fn is_enabled(&self) -> bool {
        self.enabled.load(Ordering::SeqCst)
    }

    /// Marca o deck como conectado ou desconectado; ao desconectar, cancela os pedidos em espera.
    pub fn set_deck_online(&self, online: bool) {
        let was = self.deck_online.swap(online, Ordering::SeqCst);
        if was && !online {
            self.cancel_all("cancelled");
        }
    }

    /// Informa se há deck conectado.
    pub fn is_deck_online(&self) -> bool {
        self.deck_online.load(Ordering::SeqCst)
    }

    /// Registra o ouvinte que repassa eventos ao deck (substitui o anterior).
    pub fn set_listener(&self, listener: Option<Listener>) {
        let mut guard = match self.listener.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        *guard = listener;
    }

    fn emit(&self, event: BrokerEvent) {
        let listener = match self.listener.lock() {
            Ok(g) => g.clone(),
            Err(p) => p.into_inner().clone(),
        };
        if let Some(cb) = listener {
            cb(event);
        }
    }

    /// Enfileira um pedido e avisa o deck. Devolve o identificador a ser usado em [`Self::wait`].
    pub fn submit(&self, params: SubmitParams, wait_max: Duration) -> Result<u64, SubmitError> {
        if !self.is_enabled() {
            return Err(SubmitError::Disabled);
        }
        if !self.is_deck_online() {
            return Err(SubmitError::DeckOffline);
        }
        let now = Instant::now();
        let (view, queued) = {
            let mut inner = self.lock();
            let waiting = inner
                .entries
                .iter()
                .filter(|e| e.state == EntryState::Waiting)
                .count();
            if waiting >= PERMISSION_MAX_PENDING {
                return Err(SubmitError::TooMany);
            }
            let id = inner.next_id;
            inner.next_id += 1;
            let entry = Entry {
                id,
                provider: params.provider,
                session_id: params.session_id,
                project: params.project,
                tool: params.tool,
                summary: params.summary,
                created: now,
                deadline: now + wait_max,
                state: EntryState::Waiting,
            };
            let view = view_of(&entry, now);
            inner.entries.push_back(entry);
            (view, waiting + 1)
        };
        let id = view.id;
        self.emit(BrokerEvent::Requested { view, queued });
        Ok(id)
    }

    /// Bloqueia até haver decisão, cancelamento ou o prazo `wait_max` definido no `submit`.
    pub fn wait(&self, id: u64) -> WaitOutcome {
        self.wait_probe(id, &|| false)
    }

    /// Como `wait`, mas consulta `peer_gone` a cada ~0,4 s. Se ele devolver verdadeiro (o processo do hook
    /// foi encerrado pelo CLI, sinal de que o usuário respondeu no PC), cancela o pedido com `resolved_pc`
    /// para o deck ser avisado.
    pub fn wait_probe(&self, id: u64, peer_gone: &dyn Fn() -> bool) -> WaitOutcome {
        loop {
            if let Some(outcome) = self.wait_slice(id, PERMISSION_PROBE_INTERVAL) {
                return outcome;
            }
            if peer_gone() {
                self.cancel(id, "resolved_pc");
            }
        }
    }

    /// Cancela um pedido específico que ainda espera. Verdadeiro quando ele estava em espera.
    pub fn cancel(&self, id: u64, reason: &'static str) -> bool {
        let hit = {
            let mut inner = self.lock();
            match inner.entries.iter_mut().find(|e| e.id == id) {
                Some(entry) if entry.state == EntryState::Waiting => {
                    entry.state = EntryState::Cancelled;
                    true
                }
                _ => false,
            }
        };
        if hit {
            self.changed.notify_all();
            self.emit(BrokerEvent::Cleared { id, reason });
        }
        hit
    }

    /// Uma rodada de espera de no máximo `slice`; `None` quando nada mudou ainda.
    fn wait_slice(&self, id: u64, slice: Duration) -> Option<WaitOutcome> {
        let mut inner = self.lock();
        let now = Instant::now();
        let Some(pos) = inner.entries.iter().position(|e| e.id == id) else {
            return Some(WaitOutcome::Cancelled);
        };
        match inner.entries[pos].state {
            EntryState::Decided(d) => {
                inner.entries.remove(pos);
                drop(inner);
                self.emit(BrokerEvent::Cleared {
                    id,
                    reason: "answered",
                });
                return Some(WaitOutcome::Decided(d));
            }
            EntryState::Cancelled => {
                inner.entries.remove(pos);
                return Some(WaitOutcome::Cancelled);
            }
            EntryState::Waiting => {}
        }
        let deadline = inner.entries[pos].deadline;
        if now >= deadline {
            inner.entries.remove(pos);
            drop(inner);
            self.emit(BrokerEvent::Cleared {
                id,
                reason: "timeout",
            });
            return Some(WaitOutcome::TimedOut);
        }
        let (guard, _) = match self.changed.wait_timeout(inner, (deadline - now).min(slice)) {
            Ok(pair) => pair,
            Err(p) => p.into_inner(),
        };
        drop(guard);
        None
    }

    /// Registra a resposta do deck e acorda o relé que aguarda.
    pub fn answer(&self, id: u64, decision: ApprovalDecision) -> Result<(), AnswerError> {
        let mut inner = self.lock();
        let Some(entry) = inner.entries.iter_mut().find(|e| e.id == id) else {
            return Err(AnswerError::NotWaiting);
        };
        if entry.state != EntryState::Waiting {
            return Err(AnswerError::NotWaiting);
        }
        entry.state = EntryState::Decided(decision);
        drop(inner);
        self.changed.notify_all();
        Ok(())
    }

    /// Cancela os pedidos em espera da sessão (o usuário já resolveu no PC ou a sessão seguiu em frente).
    ///
    /// Só atinge pedidos com pelo menos `min_age` de vida: eventos assíncronos do mesmo comando podem
    /// chegar logo depois do pedido e não devem cancelá-lo.
    pub fn clear_session(
        &self,
        provider: &str,
        session_id: &str,
        reason: &'static str,
        min_age: Duration,
    ) -> usize {
        if session_id.is_empty() {
            return 0;
        }
        let now = Instant::now();
        let mut cleared = Vec::new();
        {
            let mut inner = self.lock();
            for entry in inner.entries.iter_mut() {
                if entry.state == EntryState::Waiting
                    && entry.provider == provider
                    && entry.session_id == session_id
                    && now.saturating_duration_since(entry.created) >= min_age
                {
                    entry.state = EntryState::Cancelled;
                    cleared.push(entry.id);
                }
            }
        }
        self.changed.notify_all();
        for id in &cleared {
            self.emit(BrokerEvent::Cleared { id: *id, reason });
        }
        cleared.len()
    }

    /// Cancela todos os pedidos em espera.
    pub fn cancel_all(&self, reason: &'static str) {
        let mut cleared = Vec::new();
        {
            let mut inner = self.lock();
            for entry in inner.entries.iter_mut() {
                if entry.state == EntryState::Waiting {
                    entry.state = EntryState::Cancelled;
                    cleared.push(entry.id);
                }
            }
        }
        self.changed.notify_all();
        for id in cleared {
            self.emit(BrokerEvent::Cleared { id, reason });
        }
    }

    /// Lista os pedidos ainda em espera, do mais antigo para o mais novo.
    pub fn waiting(&self) -> Vec<PendingView> {
        let now = Instant::now();
        self.lock()
            .entries
            .iter()
            .filter(|e| e.state == EntryState::Waiting)
            .map(|e| view_of(e, now))
            .collect()
    }
}

fn view_of(entry: &Entry, now: Instant) -> PendingView {
    PendingView {
        id: entry.id,
        provider: entry.provider.clone(),
        project: entry.project.clone(),
        tool: entry.tool.clone(),
        summary: entry.summary.clone(),
        expires_in_sec: entry.deadline.saturating_duration_since(now).as_secs(),
    }
}

/// Broker único do processo, compartilhado entre o servidor loopback e a ponte do deck.
pub fn approval_broker() -> &'static ApprovalBroker {
    static BROKER: OnceLock<ApprovalBroker> = OnceLock::new();
    BROKER.get_or_init(ApprovalBroker::new)
}

/// Segundos desde a época Unix (usado apenas para diagnósticos).
pub fn now_epoch_sec() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// Monta um pacote `TKB1` com o tipo e o payload dados (cabeçalho compatível com o firmware atual).
pub(crate) fn encode_tkb1(kind: u8, payload: &[u8]) -> Vec<u8> {
    let crc = crc32_ieee(payload);
    let mut out = Vec::with_capacity(TKB1_HEADER_BYTES + payload.len());
    out.extend_from_slice(ESP32_WIRE_MAGIC);
    out.push(kind);
    out.extend_from_slice(&ESP32_SCREEN_WIDTH.to_le_bytes());
    out.extend_from_slice(&ESP32_SCREEN_HEIGHT.to_le_bytes());
    out.push(0); // traje
    out.push(0); // página
    out.extend_from_slice(&(payload.len() as u32).to_le_bytes());
    out.extend_from_slice(&crc.to_le_bytes());
    out.extend_from_slice(payload);
    out
}

/// Codifica o pacote `0x04` (novo pedido) para o deck.
pub fn encode_permission_request(view: &PendingView, queued: usize) -> Vec<u8> {
    let payload = format!(
        "{{\"id\":{},\"provider\":\"{}\",\"project\":\"{}\",\"tool\":\"{}\",\"summary\":\"{}\",\"wait\":{},\"queued\":{}}}",
        view.id,
        json_escape(&truncate_chars(&view.provider, 12)),
        json_escape(&truncate_chars(&view.project, 24)),
        json_escape(&truncate_chars(&view.tool, 20)),
        json_escape(&truncate_chars(&view.summary, PERMISSION_SUMMARY_MAX_CHARS)),
        view.expires_in_sec,
        queued
    );
    encode_tkb1(ESP32_PKT_PERM_REQUEST, payload.as_bytes())
}

/// Codifica o pacote `0x05` (pedido encerrado) para o deck.
pub fn encode_permission_clear(id: u64, reason: &str) -> Vec<u8> {
    let payload = format!(
        "{{\"id\":{id},\"reason\":\"{}\"}}",
        json_escape(&truncate_chars(reason, 16))
    );
    encode_tkb1(ESP32_PKT_PERM_CLEAR, payload.as_bytes())
}

/// Resposta decodificada do deck.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DeckAnswer {
    pub id: u64,
    pub decision: ApprovalDecision,
}

/// Leitor incremental dos pacotes `0x10` vindos da porta serial.
///
/// A porta USB-JTAG também transporta o log de texto do firmware; o leitor ignora tudo que não for um
/// pacote `TKB1` completo, com tipo `0x10` e CRC-32 válido.
#[derive(Default)]
pub struct DeckAnswerReader {
    buf: Vec<u8>,
}

impl DeckAnswerReader {
    /// Cria um leitor vazio.
    pub fn new() -> Self {
        Self::default()
    }

    /// Acrescenta bytes lidos da porta e devolve as respostas completas e válidas encontradas.
    pub fn feed(&mut self, bytes: &[u8]) -> Vec<DeckAnswer> {
        self.buf.extend_from_slice(bytes);
        if self.buf.len() > ANSWER_READER_MAX_BUFFER {
            let cut = self.buf.len() - ANSWER_READER_MAX_BUFFER;
            self.buf.drain(..cut);
        }
        let mut answers = Vec::new();
        loop {
            let Some(start) = find_magic(&self.buf) else {
                // Mantém até 3 bytes finais: podem ser o começo de um magic partido entre leituras.
                let keep = self.buf.len().min(3);
                let cut = self.buf.len() - keep;
                self.buf.drain(..cut);
                break;
            };
            if start > 0 {
                self.buf.drain(..start);
            }
            if self.buf.len() < TKB1_HEADER_BYTES {
                break;
            }
            let kind = self.buf[4];
            let size = u32::from_le_bytes([self.buf[11], self.buf[12], self.buf[13], self.buf[14]]) as usize;
            if kind != ESP32_PKT_PERM_ANSWER || size == 0 || size > MAX_ANSWER_PAYLOAD {
                self.buf.drain(..1);
                continue;
            }
            if self.buf.len() < TKB1_HEADER_BYTES + size {
                break;
            }
            let crc = u32::from_le_bytes([self.buf[15], self.buf[16], self.buf[17], self.buf[18]]);
            let payload = &self.buf[TKB1_HEADER_BYTES..TKB1_HEADER_BYTES + size];
            if crc32_ieee(payload) != crc {
                self.buf.drain(..1);
                continue;
            }
            if let Some(answer) = parse_answer_payload(payload) {
                answers.push(answer);
            }
            self.buf.drain(..TKB1_HEADER_BYTES + size);
        }
        answers
    }
}

pub(crate) fn find_magic(buf: &[u8]) -> Option<usize> {
    buf.windows(4).position(|w| w == ESP32_WIRE_MAGIC)
}

/// Lê `{"id":N,"decision":"allow|deny"}`; recusa qualquer formato fora do esperado.
fn parse_answer_payload(payload: &[u8]) -> Option<DeckAnswer> {
    let text = std::str::from_utf8(payload).ok()?;
    let id = parse_u64_field(text, "id")?;
    let decision = ApprovalDecision::parse(parse_str_field(text, "decision")?)?;
    Some(DeckAnswer { id, decision })
}

pub(crate) fn parse_u64_field(text: &str, key: &str) -> Option<u64> {
    let needle = format!("\"{key}\":");
    let start = text.find(&needle)? + needle.len();
    let digits: String = text[start..]
        .trim_start()
        .chars()
        .take_while(char::is_ascii_digit)
        .collect();
    if digits.is_empty() || digits.len() > 18 {
        return None;
    }
    digits.parse().ok()
}

pub(crate) fn parse_str_field<'a>(text: &'a str, key: &str) -> Option<&'a str> {
    let needle = format!("\"{key}\":\"");
    let start = text.find(&needle)? + needle.len();
    let end = text[start..].find('"')?;
    Some(&text[start..start + end])
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::thread;

    fn params(session: &str) -> SubmitParams {
        SubmitParams {
            provider: "claude".into(),
            session_id: session.into(),
            project: "tokibi".into(),
            tool: "Bash".into(),
            summary: "cargo test".into(),
        }
    }

    fn broker_online() -> ApprovalBroker {
        let b = ApprovalBroker::new();
        b.set_deck_online(true);
        b
    }

    #[test]
    fn hook_stdout_claude_e_codex_usam_o_mesmo_formato() {
        let allow = render_permission_hook_stdout("claude", ApprovalDecision::Allow, "x").unwrap();
        assert_eq!(
            allow,
            "{\"hookSpecificOutput\":{\"hookEventName\":\"PermissionRequest\",\"decision\":{\"behavior\":\"allow\"}}}"
        );
        let deny = render_permission_hook_stdout("codex", ApprovalDecision::Deny, "Negado \"no deck\"").unwrap();
        assert!(deny.contains("\"behavior\":\"deny\""));
        assert!(deny.contains("\"message\":\"Negado \\\"no deck\\\"\""));
        assert!(render_permission_hook_stdout("antigravity", ApprovalDecision::Allow, "").is_none());
    }

    #[test]
    fn resumo_oculta_segredos_e_limita_tamanho() {
        let s = summarize_permission_text(
            "Bash",
            "curl -H \"Authorization: Bearer abc123\" https://user:senha@host.com/x --api-key=ZZZ -p hunter2",
        );
        assert!(!s.contains("abc123"), "{s}");
        assert!(!s.contains("senha"), "{s}");
        assert!(!s.contains("ZZZ"), "{s}");
        assert!(s.contains("host.com"), "{s}");
        let tok = summarize_permission_text("Bash", "git push https://x/y ghp_abcdefghijklmnop1234");
        assert!(!tok.contains("ghp_abc"), "{tok}");
        let hash = summarize_permission_text("Bash", "docker run a3f5c9d2e1b04f6a8c7d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b");
        assert!(hash.ends_with("***"), "{hash}");
        let path = summarize_permission_text("Write", "/usr/local/lib/python3.11/site-packages/algum_pacote/arquivo.py");
        assert!(path.contains("site-packages"), "{path}");
        let long = summarize_permission_text("Bash", &"ls ".repeat(100));
        assert!(long.chars().count() <= PERMISSION_SUMMARY_MAX_CHARS);
        assert!(long.ends_with("..."));
        assert_eq!(summarize_permission_text("Bash", "  \n\t "), "Bash");
    }

    #[test]
    fn hook_encerrado_pelo_cli_avisa_o_deck_como_resolvido_no_pc() {
        let b = Arc::new(broker_online());
        let (tx, rx) = std::sync::mpsc::channel();
        b.set_listener(Some(Arc::new(move |ev| {
            let _ = tx.send(ev);
        })));
        let id = b.submit(params("s1"), Duration::from_secs(10)).unwrap();
        let gone = Arc::new(AtomicBool::new(false));
        let waiter = {
            let (b, gone) = (b.clone(), gone.clone());
            thread::spawn(move || b.wait_probe(id, &|| gone.load(Ordering::SeqCst)))
        };
        thread::sleep(Duration::from_millis(100));
        assert_eq!(b.waiting().len(), 1);
        gone.store(true, Ordering::SeqCst); // o CLI matou o hook: o usuário respondeu no terminal
        assert_eq!(waiter.join().unwrap(), WaitOutcome::Cancelled);
        let events: Vec<_> = rx.try_iter().collect();
        assert!(events.contains(&BrokerEvent::Cleared { id, reason: "resolved_pc" }));
        assert!(b.waiting().is_empty());
        // resposta tardia do deck para um pedido já resolvido no PC é rejeitada
        assert_eq!(b.answer(id, ApprovalDecision::Allow), Err(AnswerError::NotWaiting));
    }

    #[test]
    fn cancel_so_atinge_pedido_em_espera() {
        let b = broker_online();
        let id = b.submit(params("s1"), Duration::from_secs(5)).unwrap();
        assert!(b.cancel(id, "resolved_pc"));
        assert!(!b.cancel(id, "resolved_pc"));
        assert!(!b.cancel(999, "resolved_pc"));
    }

    #[test]
    fn sem_deck_ou_desligado_nao_entra_na_fila() {
        let b = ApprovalBroker::new();
        assert_eq!(b.submit(params("s"), Duration::from_secs(1)), Err(SubmitError::DeckOffline));
        b.set_deck_online(true);
        b.set_enabled(false);
        assert_eq!(b.submit(params("s"), Duration::from_secs(1)), Err(SubmitError::Disabled));
    }

    #[test]
    fn resposta_do_deck_acorda_quem_espera() {
        let b = Arc::new(broker_online());
        let id = b.submit(params("s1"), Duration::from_secs(5)).unwrap();
        let waiter = {
            let b = b.clone();
            thread::spawn(move || b.wait(id))
        };
        thread::sleep(Duration::from_millis(50));
        assert_eq!(b.waiting().len(), 1);
        b.answer(id, ApprovalDecision::Allow).unwrap();
        assert_eq!(waiter.join().unwrap(), WaitOutcome::Decided(ApprovalDecision::Allow));
        assert!(b.waiting().is_empty());
        assert_eq!(b.answer(id, ApprovalDecision::Deny), Err(AnswerError::NotWaiting));
    }

    #[test]
    fn sem_resposta_expira_e_nao_deixa_resto() {
        let b = broker_online();
        let id = b.submit(params("s"), Duration::from_millis(80)).unwrap();
        assert_eq!(b.wait(id), WaitOutcome::TimedOut);
        assert!(b.waiting().is_empty());
        assert_eq!(b.answer(id, ApprovalDecision::Allow), Err(AnswerError::NotWaiting));
    }

    #[test]
    fn sessao_resolvida_no_pc_cancela_o_pedido() {
        let b = Arc::new(broker_online());
        let id = b.submit(params("s9"), Duration::from_secs(5)).unwrap();
        let other = b.submit(params("outra"), Duration::from_secs(5)).unwrap();
        let waiter = {
            let b = b.clone();
            thread::spawn(move || b.wait(id))
        };
        thread::sleep(Duration::from_millis(30));
        // Dentro da janela de guarda o pedido recém-criado não é cancelado.
        assert_eq!(b.clear_session("claude", "s9", "resolved_pc", Duration::from_secs(3)), 0);
        assert_eq!(b.clear_session("claude", "s9", "resolved_pc", Duration::ZERO), 1);
        assert_eq!(waiter.join().unwrap(), WaitOutcome::Cancelled);
        assert_eq!(b.waiting().len(), 1);
        assert_eq!(b.waiting()[0].id, other);
        assert_eq!(b.clear_session("claude", "", "resolved_pc", Duration::ZERO), 0);
    }

    #[test]
    fn deck_desconectado_cancela_pendentes_e_fila_tem_limite() {
        let b = broker_online();
        let mut ids = Vec::new();
        for _ in 0..PERMISSION_MAX_PENDING {
            ids.push(b.submit(params("s"), Duration::from_secs(5)).unwrap());
        }
        assert_eq!(b.submit(params("s"), Duration::from_secs(5)), Err(SubmitError::TooMany));
        b.set_deck_online(false);
        assert!(b.waiting().is_empty());
        assert_eq!(b.wait(ids[0]), WaitOutcome::Cancelled);
    }

    #[test]
    fn ouvinte_recebe_pedido_e_encerramento() {
        let b = broker_online();
        let events = Arc::new(Mutex::new(Vec::new()));
        let sink = events.clone();
        b.set_listener(Some(Arc::new(move |e| sink.lock().unwrap().push(e))));
        let id = b.submit(params("s"), Duration::from_secs(5)).unwrap();
        b.answer(id, ApprovalDecision::Deny).unwrap();
        assert_eq!(b.wait(id), WaitOutcome::Decided(ApprovalDecision::Deny));
        let got = events.lock().unwrap().clone();
        assert!(matches!(got[0], BrokerEvent::Requested { queued: 1, .. }));
        assert_eq!(got[1], BrokerEvent::Cleared { id, reason: "answered" });
    }

    #[test]
    fn pacote_de_pedido_tem_cabecalho_e_crc_validos() {
        let view = PendingView {
            id: 7,
            provider: "claude".into(),
            project: "tokibi \"x\"".into(),
            tool: "Bash".into(),
            summary: "idf.py -p COM5 flash".into(),
            expires_in_sec: 85,
        };
        let pkt = encode_permission_request(&view, 2);
        assert_eq!(&pkt[..4], b"TKB1");
        assert_eq!(pkt[4], ESP32_PKT_PERM_REQUEST);
        assert_eq!(u16::from_le_bytes([pkt[5], pkt[6]]), 480);
        assert_eq!(u16::from_le_bytes([pkt[7], pkt[8]]), 320);
        assert!(pkt[9] <= 3 && pkt[10] <= 5);
        let size = u32::from_le_bytes([pkt[11], pkt[12], pkt[13], pkt[14]]) as usize;
        let crc = u32::from_le_bytes([pkt[15], pkt[16], pkt[17], pkt[18]]);
        assert_eq!(size, pkt.len() - 19);
        assert_eq!(crc, crc32_ieee(&pkt[19..]));
        let text = std::str::from_utf8(&pkt[19..]).unwrap();
        assert!(text.contains("\"id\":7") && text.contains("\"queued\":2"));
        assert!(text.contains("tokibi \\\"x\\\""));
        let clear = encode_permission_clear(7, "timeout");
        assert_eq!(clear[4], ESP32_PKT_PERM_CLEAR);
    }

    fn answer_packet(id: u64, decision: &str) -> Vec<u8> {
        encode_tkb1(
            ESP32_PKT_PERM_ANSWER,
            format!("{{\"id\":{id},\"decision\":\"{decision}\"}}").as_bytes(),
        )
    }

    #[test]
    fn leitor_ignora_log_de_texto_e_aceita_pacote_partido() {
        let mut r = DeckAnswerReader::new();
        let mut stream = b"I (123) tokibi_usb: event=rx_ready\r\nTKB".to_vec();
        stream.extend_from_slice(b"junk");
        let pkt = answer_packet(42, "allow");
        let (a, b) = pkt.split_at(10);
        assert!(r.feed(&stream).is_empty());
        assert!(r.feed(a).is_empty());
        let got = r.feed(b);
        assert_eq!(got, vec![DeckAnswer { id: 42, decision: ApprovalDecision::Allow }]);
        let mut two = answer_packet(1, "deny");
        two.extend_from_slice(&answer_packet(2, "allow"));
        let got = r.feed(&two);
        assert_eq!(got.len(), 2);
        assert_eq!(got[0].decision, ApprovalDecision::Deny);
    }

    #[test]
    fn leitor_rejeita_crc_errado_decisao_invalida_e_tipo_errado() {
        let mut r = DeckAnswerReader::new();
        let mut bad_crc = answer_packet(5, "allow");
        let last = bad_crc.len() - 2;
        bad_crc[last] ^= 0x01; // altera o payload sem refazer o CRC
        assert!(r.feed(&bad_crc).is_empty());
        assert!(r.feed(&answer_packet(5, "talvez")).is_empty());
        assert!(r.feed(&answer_packet(5, "always")).is_empty());
        let wrong_kind = encode_tkb1(ESP32_PKT_PERM_REQUEST, b"{\"id\":5,\"decision\":\"allow\"}");
        assert!(r.feed(&wrong_kind).is_empty());
        // Um pacote bom depois do lixo ainda é aceito.
        assert_eq!(r.feed(&answer_packet(9, "allow")).len(), 1);
    }
}
