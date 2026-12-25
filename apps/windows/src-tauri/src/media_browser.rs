//! Recebe o favicon da aba audível por um canal local autenticado.

use std::{
    collections::HashMap,
    io::{BufReader, Read, Write},
    net::{Ipv4Addr, TcpListener, TcpStream},
    ptr::null_mut,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

use base64::{engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD}, Engine as _};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, EventTarget, Manager};
use windows_sys::Win32::Security::{
    Credentials::{CredFree, CredReadW, CredWriteW, CREDENTIALW, CRED_PERSIST_LOCAL_MACHINE, CRED_TYPE_GENERIC},
    Cryptography::{BCryptGenRandom, BCRYPT_USE_SYSTEM_PREFERRED_RNG},
};

const PORT: u16 = 14781;
const BODY_LIMIT: usize = 128_000;
const PAIR_BODY_LIMIT: usize = 4_096;
const PAIRING_WINDOW_LIFETIME: Duration = Duration::from_secs(90);
const FAVICON_PREFIX: &str = "data:image/png;base64,";
const ARTWORK_PREFIX: &str = "data:image/jpeg;base64,";
const CREDENTIAL: &str = "Tokibi.Desktop.BrowserMedia";
const SNAPSHOT_LIFETIME: Duration = Duration::from_secs(24);

/// Aba audível com título, domínio, favicon PNG e capa JPEG reduzidos pela extensão.
#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct BrowserTab {
    pub title: String,
    pub domain: String,
    pub icon: Option<String>,
    pub artwork: Option<String>,
    #[serde(default)]
    pub position_seconds: Option<u32>,
    #[serde(default)]
    pub duration_seconds: Option<u32>,
}

/// Coleção atual de abas audíveis de uma instalação da extensão.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct BrowserUpdate {
    client: String,
    tabs: Vec<BrowserTab>,
}

/// Pedido de pareamento rápido enviado pela extensão para sincronizar sem copiar o código.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct PairRequest {
    client: String,
    challenge: String,
}

/// Resposta JSON emitida pelo endpoint local `/v1/pair`.
struct HttpReply {
    status: &'static str,
    body: Option<String>,
}

/// Solicitação efêmera aguardando confirmação na janela principal do Tokibi Desktop.
struct PendingPair {
    client: String,
    challenge: String,
    approved: Option<bool>,
    expires_at: Instant,
}

/// Mantém a credencial, a janela de pareamento e as últimas abas recebidas em memória enquanto o app estiver aberto.
#[derive(Default)]
struct BridgeState {
    token: Option<String>,
    enabled: bool,
    auto_pair_until: Option<Instant>,
    pending_pair: Option<PendingPair>,
    feeds: HashMap<String, (Instant, Vec<BrowserTab>)>,
}

/// Canal do navegador compartilhado pelo IPC de pareamento e pela thread de mídia.
#[derive(Default)]
pub(crate) struct BrowserBridge {
    listener_ready: bool,
    inner: Arc<Mutex<BridgeState>>,
}

/// Estado público do canal para a tela Notch, sem expor abas, endereços ou credenciais.
#[derive(Serialize)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum BrowserMediaStatus {
    Unavailable,
    Disabled,
    Unpaired,
    PairingOpen,
    PairingRequested,
    Disconnected,
    WaitingAudio,
    WaitingFavicon,
    WaitingSelection,
    Ready,
}

impl BrowserBridge {
    /// Inicia o canal IPv4 somente na interface local e recupera um pareamento existente do cofre.
    ///
    /// # Parâmetros
    /// - `app`: handle Tauri usado apenas para avisar a janela principal quando a extensão pede conexão.
    pub(crate) fn start(app: AppHandle) -> Self {
        let mut bridge = Self::default();
        let Ok(listener) = TcpListener::bind((Ipv4Addr::LOCALHOST, PORT)) else {
            return bridge;
        };
        if let Ok(mut state) = bridge.inner.lock() {
            state.token = stored_token();
        }
        let inner = Arc::clone(&bridge.inner);
        bridge.listener_ready = std::thread::Builder::new()
            .name("tokibi-browser-media".into())
            .spawn(move || {
                // Aceita atualizações locais até o processo terminar. Cada leitura tem tamanho e tempo limitados.
                for stream in listener.incoming().flatten() {
                    handle_request(stream, &inner, Some(&app));
                }
            })
            .is_ok();
        bridge
    }

    /// Obtém ou substitui a credencial de pareamento. Somente o IPC da janela principal chama este método.
    ///
    /// # Parâmetros
    /// - `rotate`: quando true, invalida o código anterior e descarta as abas desse pareamento.
    pub(crate) fn pairing_code(&self, rotate: bool) -> Result<String, String> {
        if !self.listener_ready {
            return Err("A porta local da extensão está indisponível.".into());
        }
        let mut state = self.inner.lock().map_err(|_| "Conexão indisponível.")?;
        if !rotate {
            if let Some(token) = &state.token {
                return Ok(token.clone());
            }
        }
        generate_and_store_token(&mut state, rotate)
    }

    /// Abre uma janela de 90 segundos para aceitar automaticamente a próxima sincronização da extensão.
    ///
    /// # Retorno
    /// `Ok(())` após garantir o token no cofre e ativar a janela de pareamento rápido.
    pub(crate) fn open_pairing_window(&self) -> Result<(), String> {
        if !self.listener_ready {
            return Err("A porta local da extensão está indisponível.".into());
        }
        let mut state = self.inner.lock().map_err(|_| "Conexão indisponível.")?;
        if state.token.is_none() {
            let _ = generate_and_store_token(&mut state, false)?;
        }
        state.auto_pair_until = Some(Instant::now() + PAIRING_WINDOW_LIFETIME);
        if let Some(pending) = state.pending_pair.as_mut() {
            pending.approved = Some(true);
        }
        Ok(())
    }

    /// Autoriza ou recusa a solicitação de pareamento em espera enviada pela extensão.
    ///
    /// # Parâmetros
    /// - `approve`: `true` libera o código no próximo polling da extensão; `false` recusa o pedido.
    pub(crate) fn decide_pairing(&self, approve: bool) -> Result<(), String> {
        if !self.listener_ready {
            return Err("A porta local da extensão está indisponível.".into());
        }
        let mut state = self.inner.lock().map_err(|_| "Conexão indisponível.")?;
        prune_pairing_state(&mut state);
        if approve && state.token.is_none() {
            let _ = generate_and_store_token(&mut state, false)?;
        }
        if let Some(pending) = state.pending_pair.as_mut() {
            pending.approved = Some(approve);
        } else if approve {
            state.auto_pair_until = Some(Instant::now() + PAIRING_WINDOW_LIFETIME);
        }
        Ok(())
    }

    /// Autoriza atualizações apenas enquanto a superfície está ligada.
    ///
    /// # Parâmetros
    /// - `enabled`: indica se pelo menos uma superfície configurada pode exibir a mídia do navegador.
    pub(crate) fn set_enabled(&self, enabled: bool) {
        if let Ok(mut state) = self.inner.lock() {
            state.enabled = enabled;
            if !enabled {
                state.feeds.clear();
            }
        }
    }

    /// Resume a etapa atingida pelo navegador no fluxo do favicon.
    ///
    /// # Parâmetros
    /// - `showing_favicon`: indica se o snapshot atual do Top Notch contém o favicon que será exibido.
    pub(crate) fn status(&self, showing_favicon: bool) -> BrowserMediaStatus {
        use BrowserMediaStatus::*;
        if !self.listener_ready {
            return Unavailable;
        }
        let Ok(mut state) = self.inner.lock() else {
            return Unavailable;
        };
        if !state.enabled {
            return Disabled;
        }
        prune_pairing_state(&mut state);
        if state
            .pending_pair
            .as_ref()
            .is_some_and(|pending| pending.approved.is_none())
        {
            return PairingRequested;
        }
        if state.auto_pair_until.is_some() {
            return PairingOpen;
        }
        if state.token.is_none() {
            return Unpaired;
        }
        state.feeds.retain(|_, (seen, _)| seen.elapsed() < SNAPSHOT_LIFETIME);
        if state.feeds.is_empty() {
            return Disconnected;
        }
        let mut tabs = state.feeds.values().flat_map(|(_, tabs)| tabs);
        if !tabs.clone().any(|_| true) {
            return WaitingAudio;
        }
        if showing_favicon {
            Ready
        } else if tabs.any(|tab| tab.icon.is_some()) {
            WaitingSelection
        } else {
            WaitingFavicon
        }
    }

    /// Encontra uma aba com título correspondente ou usa uma única aba audível como sessão independente.
    ///
    /// # Parâmetros
    /// - `system_title`: título publicado pelo player do sistema, vazio quando não há reprodução.
    ///
    /// # Retorno
    /// Aba e sinalizador de correspondência. Controles do Windows só podem ser associados a uma correspondência.
    pub(crate) fn audible_tab(&self, system_title: &str) -> Option<(BrowserTab, bool)> {
        let mut state = self.inner.lock().ok()?;
        state.feeds.retain(|_, (seen, _)| seen.elapsed() < SNAPSHOT_LIFETIME);
        let tabs = state
            .feeds
            .values()
            .flat_map(|(seen, tabs)| tabs.iter().map(move |tab| (*seen, tab)));
        let mut matching = tabs.clone().filter(|(_, tab)| titles_match(system_title, &tab.title));
        if let Some((seen, tab)) = matching.next() {
            return matching.next().is_none().then(|| (with_elapsed_position(tab.clone(), seen), true));
        }
        let mut tabs = tabs;
        let (seen, tab) = tabs.next()?;
        tabs.next().is_none().then(|| (with_elapsed_position(tab.clone(), seen), false))
    }
}

/// Gera um novo segredo de 256 bits e grava no Gerenciador de Credenciais mantendo o lock ativo.
///
/// # Parâmetros
/// - `state`: estado interno do canal já protegido por mutex.
/// - `clear_feeds`: limpa abas conectadas quando a rotação revoga extensões anteriores.
fn generate_and_store_token(state: &mut BridgeState, clear_feeds: bool) -> Result<String, String> {
    let mut bytes = [0u8; 32];
    if unsafe { BCryptGenRandom(null_mut(), bytes.as_mut_ptr(), 32, BCRYPT_USE_SYSTEM_PREFERRED_RNG) } != 0 {
        return Err("Não foi possível gerar o código.".into());
    }
    let token = URL_SAFE_NO_PAD.encode(bytes);
    let mut target = credential_target();
    let cred = CREDENTIALW {
        Type: CRED_TYPE_GENERIC,
        TargetName: target.as_mut_ptr(),
        CredentialBlobSize: bytes.len() as u32,
        CredentialBlob: bytes.as_mut_ptr(),
        Persist: CRED_PERSIST_LOCAL_MACHINE,
        ..Default::default()
    };
    if unsafe { CredWriteW(&cred, 0) } == 0 {
        return Err("Não foi possível salvar o código no cofre do Windows.".into());
    }
    if clear_feeds {
        state.feeds.clear();
    }
    state.token = Some(token.clone());
    Ok(token)
}

/// Descarta janelas de pareamento e pedidos pendentes expirados.
///
/// # Parâmetros
/// - `state`: estado interno protegido por mutex.
fn prune_pairing_state(state: &mut BridgeState) {
    let now = Instant::now();
    if state.auto_pair_until.is_some_and(|until| now >= until) {
        state.auto_pair_until = None;
    }
    if state.pending_pair.as_ref().is_some_and(|pending| now >= pending.expires_at) {
        state.pending_pair = None;
    }
}

/// Compara um título da sessão com o título da aba sem depender de nomes de navegador ou de site.
///
/// # Parâmetros
/// - `system`: título SMTC da mídia em reprodução.
/// - `tab`: título da aba audível, que pode incluir um sufixo de página.
/// Extrapola a posição em segundos usando o tempo decorrido desde a última leitura da extensão.
///
/// # Parâmetros
/// - `tab`: aba retornada pela ponte de extensão.
/// - `seen`: instante em que a leitura foi recebida pelo servidor local.
///
/// # Retorno
/// Cópia da aba com `position_seconds` atualizado até a duração conhecida ou 24 horas.
fn with_elapsed_position(mut tab: BrowserTab, seen: Instant) -> BrowserTab {
    if let Some(position) = tab.position_seconds {
        let elapsed = seen.elapsed().as_secs().min(86_400) as u32;
        let advanced = position.saturating_add(elapsed).min(86_400);
        tab.position_seconds = Some(
            tab.duration_seconds
                .map_or(advanced, |duration| advanced.min(duration)),
        );
    }
    tab
}

fn titles_match(system: &str, tab: &str) -> bool {
    let system = system.trim().to_lowercase();
    if system.is_empty() {
        return false;
    }
    let tab = tab.trim();
    let tab = tab
        .strip_prefix('(')
        .and_then(|value| value.split_once(") "))
        .filter(|(count, _)| !count.is_empty() && count.bytes().all(|byte| byte.is_ascii_digit()))
        .map_or(tab, |(_, title)| title);
    let tab = tab.to_lowercase();
    if tab == system {
        return true;
    }
    let tab_base = [
        " - youtube music",
        " - youtube",
        " · youtube",
        " - twitch",
        " | spotify",
        " - spotify",
        " - deezer",
        " - soundcloud",
        " - prime video",
        " - netflix",
    ]
    .iter()
    .find_map(|suffix| tab.strip_suffix(suffix))
    .unwrap_or(tab.as_str());
    if tab_base == system {
        return true;
    }
    // Compara segmentos completos primeiro para aceitar títulos curtos como "333" sem liberar falsos prefixos.
    for separator in [" - ", " — ", " – ", " | ", " · "] {
        if tab_base.split(separator).any(|segment| segment.trim() == system) {
            return true;
        }
    }
    if system.chars().count() < 4 {
        return false;
    }
    if tab
        .strip_prefix(&system)
        .is_some_and(|suffix| [" - ", " — ", " – ", " | ", " · "].iter().any(|separator| suffix.starts_with(separator)))
    {
        return true;
    }
    if [" - ", " — ", " – ", " | ", " · "]
        .iter()
        .any(|separator| tab_base.ends_with(&format!("{separator}{system}")))
    {
        return true;
    }
    false
}

/// Converte o identificador fixo da credencial para texto UTF-16 terminado em zero.
fn credential_target() -> Vec<u16> {
    CREDENTIAL.encode_utf16().chain(std::iter::once(0)).collect()
}

/// Recupera os 32 bytes de pareamento do Gerenciador de Credenciais do usuário.
fn stored_token() -> Option<String> {
    let mut raw = null_mut();
    if unsafe { CredReadW(credential_target().as_ptr(), CRED_TYPE_GENERIC, 0, &mut raw) } == 0 || raw.is_null() {
        return None;
    }
    // CredReadW mantém o blob válido até CredFree. Só o formato de credencial deste canal é aceito.
    unsafe {
        let credential = &*raw;
        let token = (credential.CredentialBlobSize == 32 && !credential.CredentialBlob.is_null())
            .then(|| URL_SAFE_NO_PAD.encode(std::slice::from_raw_parts(credential.CredentialBlob, 32)));
        CredFree(raw.cast());
        token
    }
}

/// Recebe uma requisição e devolve apenas o resultado do envio, sem expor o estado local.
///
/// # Parâmetros
/// - `stream`: socket local da requisição, fechado após uma única resposta.
/// - `inner`: credencial e estado do canal, compartilhados com a thread de mídia.
/// - `app`: handle opcional usado para notificar a janela principal ao receber pedido de pareamento.
fn handle_request(mut stream: TcpStream, inner: &Mutex<BridgeState>, app: Option<&AppHandle>) {
    let timeout = Some(Duration::from_millis(400));
    if stream.set_read_timeout(timeout).is_err() || stream.set_write_timeout(timeout).is_err() {
        return;
    }
    let reply = receive_http(BufReader::new(&mut stream), inner, app);
    if let Some(body) = reply.body {
        let _ = write!(
            stream,
            "HTTP/1.1 {}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n{}",
            reply.status,
            body.len(),
            body
        );
    } else {
        let _ = write!(
            stream,
            "HTTP/1.1 {}\r\nContent-Length: 0\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n",
            reply.status
        );
    }
}

/// Valida cabeçalhos HTTP locais e roteia entre publicação de abas (`/v1/media`) e sincronização (`/v1/pair`).
///
/// # Parâmetros
/// - `reader`: fluxo com timeout e uma única mensagem HTTP/1.1.
/// - `inner`: estado do canal, consultado antes da leitura do corpo e novamente ao gravar.
/// - `app`: contexto Tauri usado para avisar a janela principal quando um novo pedido de conexão chega.
fn receive_http(mut reader: impl Read, inner: &Mutex<BridgeState>, app: Option<&AppHandle>) -> HttpReply {
    let empty = |status| HttpReply { status, body: None };
    let deadline = Instant::now() + Duration::from_secs(1);
    let mut head = Vec::new();
    // Lê até o fim do cabeçalho ou interrompe ao atingir o limite de bytes ou de tempo.
    while !head.ends_with(b"\r\n\r\n") {
        let mut byte = [0];
        if Instant::now() >= deadline || head.len() >= 4_096 || reader.read_exact(&mut byte).is_err() {
            return empty("400 Bad Request");
        }
        head.push(byte[0]);
    }
    let mut headers = [httparse::EMPTY_HEADER; 24];
    let mut request = httparse::Request::new(&mut headers);
    if !matches!(request.parse(&head), Ok(httparse::Status::Complete(_))) || request.method != Some("POST") {
        return empty("404 Not Found");
    }
    let header = |name: &str| {
        let mut values = request.headers.iter().filter(|header| header.name.eq_ignore_ascii_case(name));
        let value = values.next()?;
        if values.next().is_some() { return None; }
        std::str::from_utf8(value.value).ok()
    };
    let is_extension_origin = header("Origin").is_some_and(|origin| {
        ["chrome-extension://", "moz-extension://", "safari-web-extension://"]
            .iter()
            .any(|scheme| origin.starts_with(scheme))
    });
    if header("Host") != Some("127.0.0.1:14781")
        || request.headers.iter().any(|header| header.name.eq_ignore_ascii_case("Transfer-Encoding"))
        || (request.headers.iter().any(|header| header.name.eq_ignore_ascii_case("Origin")) && !is_extension_origin)
    {
        return empty("403 Forbidden");
    }

    match request.path {
        Some("/v1/media") => {
            let Some(token) = header("Authorization").and_then(|value| value.strip_prefix("Bearer ")) else {
                return empty("401 Unauthorized");
            };
            if !inner.lock().is_ok_and(|state| token_matches(state.token.as_deref(), token)) {
                return empty("401 Unauthorized");
            }
            let Some(length) = header("Content-Length")
                .and_then(|value| value.parse::<usize>().ok())
                .filter(|length| (1..=BODY_LIMIT).contains(length)) else {
                return empty("413 Content Too Large");
            };
            if header("Content-Type") != Some("application/json") {
                return empty("415 Unsupported Media Type");
            }
            let body = match read_exact_body(&mut reader, length, deadline) {
                Ok(body) => body,
                Err(status) => return empty(status),
            };
            empty(apply_media_update(&body, token, inner))
        }
        Some("/v1/pair") => {
            if !is_extension_origin {
                return empty("403 Forbidden");
            }
            let Some(length) = header("Content-Length")
                .and_then(|value| value.parse::<usize>().ok())
                .filter(|length| (1..=PAIR_BODY_LIMIT).contains(length)) else {
                return empty("413 Content Too Large");
            };
            if header("Content-Type") != Some("application/json") {
                return empty("415 Unsupported Media Type");
            }
            let body = match read_exact_body(&mut reader, length, deadline) {
                Ok(body) => body,
                Err(status) => return empty(status),
            };
            apply_pair_request(&body, inner, app)
        }
        _ => empty("404 Not Found"),
    }
}

/// Lê exatamente `length` bytes do corpo JSON respeitando o prazo máximo da conexão.
///
/// # Parâmetros
/// - `reader`: leitor TCP com timeout curto configurado.
/// - `length`: comprimento já validado pelo cabeçalho `Content-Length`.
/// - `deadline`: instante limite para concluir o recebimento do payload.
fn read_exact_body(mut reader: impl Read, length: usize, deadline: Instant) -> Result<Vec<u8>, &'static str> {
    let mut body = vec![0; length];
    let mut offset = 0;
    // Consome apenas o corpo limitado; fecha se o cliente parar de enviar antes do prazo.
    while offset < body.len() {
        if Instant::now() >= deadline {
            return Err("408 Request Timeout");
        }
        match reader.read(&mut body[offset..]) {
            Ok(0) | Err(_) => return Err("400 Bad Request"),
            Ok(count) => offset += count,
        }
    }
    Ok(body)
}

/// Processa o JSON de abas audíveis já autenticado pelo token Bearer.
///
/// # Parâmetros
/// - `body`: payload JSON bruto limitado a `BODY_LIMIT`.
/// - `token`: credencial apresentada no cabeçalho e revalidada antes da gravação.
/// - `inner`: estado compartilhado com a thread do Top Notch.
fn apply_media_update(body: &[u8], token: &str, inner: &Mutex<BridgeState>) -> &'static str {
    let Ok(update) = serde_json::from_slice::<BrowserUpdate>(body) else {
        return "400 Bad Request";
    };
    if !valid_uuid(&update.client) || update.tabs.len() > 4 || update.tabs.iter().any(|tab| !valid_tab(tab)) {
        return "400 Bad Request";
    }
    let Ok(mut state) = inner.lock() else { return "503 Service Unavailable"; };
    if !token_matches(state.token.as_deref(), token) { return "401 Unauthorized"; }
    if !state.enabled { return "204 No Content"; }
    state.feeds.retain(|_, (seen, _)| seen.elapsed() < SNAPSHOT_LIFETIME);
    if !state.feeds.contains_key(&update.client) && state.feeds.len() >= 8 { return "429 Too Many Requests"; }
    state.feeds.insert(update.client, (Instant::now(), update.tabs));
    "204 No Content"
}

/// Gerencia a sincronização de um clique com janela aberta ou confirmação explícita na janela principal.
///
/// # Parâmetros
/// - `body`: JSON com `client` (UUID) e `challenge` efêmero gerado pela extensão.
/// - `inner`: estado interno contendo a janela de pareamento e a credencial do cofre.
/// - `app`: handle opcional para exibir e notificar a janela principal quando um pedido aguarda aprovação.
fn apply_pair_request(body: &[u8], inner: &Mutex<BridgeState>, app: Option<&AppHandle>) -> HttpReply {
    let empty = |status| HttpReply { status, body: None };
    let Ok(request) = serde_json::from_slice::<PairRequest>(body) else {
        return empty("400 Bad Request");
    };
    if !valid_uuid(&request.client) || !valid_challenge(&request.challenge) {
        return empty("400 Bad Request");
    }

    let mut notify_request = false;
    let mut notify_completed = false;
    let reply = {
        let Ok(mut state) = inner.lock() else {
            return empty("503 Service Unavailable");
        };
        prune_pairing_state(&mut state);

        if state.auto_pair_until.is_some() {
            let token = match state.token.clone() {
                Some(token) => token,
                None => match generate_and_store_token(&mut state, false) {
                    Ok(token) => token,
                    Err(_) => return empty("503 Service Unavailable"),
                },
            };
            state.auto_pair_until = None;
            state.pending_pair = None;
            notify_completed = true;
            HttpReply {
                status: "200 OK",
                body: Some(serde_json::json!({ "status": "paired", "token": token }).to_string()),
            }
        } else if let Some(pending) = state.pending_pair.as_ref() {
            if pending.client == request.client && constant_time_eq(&pending.challenge, &request.challenge) {
                match pending.approved {
                    Some(true) => {
                        let token = match state.token.clone() {
                            Some(token) => token,
                            None => match generate_and_store_token(&mut state, false) {
                                Ok(token) => token,
                                Err(_) => return empty("503 Service Unavailable"),
                            },
                        };
                        state.pending_pair = None;
                        notify_completed = true;
                        HttpReply {
                            status: "200 OK",
                            body: Some(serde_json::json!({ "status": "paired", "token": token }).to_string()),
                        }
                    }
                    Some(false) => {
                        state.pending_pair = None;
                        HttpReply {
                            status: "403 Forbidden",
                            body: Some(String::from(r#"{"status":"rejected"}"#)),
                        }
                    }
                    None => HttpReply {
                        status: "202 Accepted",
                        body: Some(String::from(r#"{"status":"pending"}"#)),
                    },
                }
            } else {
                state.pending_pair = Some(PendingPair {
                    client: request.client,
                    challenge: request.challenge,
                    approved: None,
                    expires_at: Instant::now() + PAIRING_WINDOW_LIFETIME,
                });
                notify_request = true;
                HttpReply {
                    status: "202 Accepted",
                    body: Some(String::from(r#"{"status":"pending"}"#)),
                }
            }
        } else {
            state.pending_pair = Some(PendingPair {
                client: request.client,
                challenge: request.challenge,
                approved: None,
                expires_at: Instant::now() + PAIRING_WINDOW_LIFETIME,
            });
            notify_request = true;
            HttpReply {
                status: "202 Accepted",
                body: Some(String::from(r#"{"status":"pending"}"#)),
            }
        }
    };

    if let Some(app) = app {
        if notify_request {
            if let Some(main) = app.get_webview_window("main") {
                crate::main_rest::wake(&main);
                let _ = main.show();
                let _ = main.unminimize();
                let _ = main.set_focus();
            }
            let _ = app.emit_to(EventTarget::webview_window("main"), "browser-pair-requested", ());
        } else if notify_completed {
            let _ = app.emit_to(EventTarget::webview_window("main"), "browser-pair-completed", ());
        }
    }

    reply
}

/// Valida o formato UUID padrão gerado pela extensão para identificar um perfil do navegador.
///
/// # Parâmetros
/// - `value`: texto candidato a UUID de 36 caracteres.
fn valid_uuid(value: &str) -> bool {
    value.len() == 36 && value.bytes().all(|byte| byte.is_ascii_hexdigit() || byte == b'-')
}

/// Valida o desafio aleatório de 256 bits em base64 URL-safe gerado na sessão do popup.
///
/// # Parâmetros
/// - `value`: identificador efêmero enviado em `/v1/pair`.
fn valid_challenge(value: &str) -> bool {
    value.len() == 43
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'))
}

/// Compara dois textos de mesmo tamanho em tempo constante.
///
/// # Parâmetros
/// - `expected`: valor esperado armazenado no Core.
/// - `supplied`: valor recebido pela conexão local.
fn constant_time_eq(expected: &str, supplied: &str) -> bool {
    expected.len() == supplied.len()
        && expected
            .bytes()
            .zip(supplied.bytes())
            .fold(0, |diff, (a, b)| diff | (a ^ b))
            == 0
}

/// Compara a credencial sem retornar cedo ao encontrar um byte diferente.
///
/// # Parâmetros
/// - `expected`: código do cofre atualmente ativo para este app.
/// - `supplied`: código apresentado pela extensão.
fn token_matches(expected: Option<&str>, supplied: &str) -> bool {
    expected.is_some_and(|expected| constant_time_eq(expected, supplied))
}

/// Limita os campos e aceita somente PNG de 32 × 32 pixels para exibir no documento isolado.
///
/// # Parâmetros
/// - `tab`: dados da aba recebidos do cliente autenticado.
fn valid_tab(tab: &BrowserTab) -> bool {
    !tab.domain.is_empty() && tab.domain.len() <= 253 && tab.title.len() <= 1_024
        && tab.domain.bytes().all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'-'))
        && tab.icon.as_deref().is_none_or(|icon| {
            icon.len() <= 8_192 && icon.strip_prefix(FAVICON_PREFIX)
                .and_then(|data| STANDARD.decode(data).ok())
                .is_some_and(|bytes| bytes.starts_with(b"\x89PNG\r\n\x1a\n\x00\x00\x00\x0dIHDR\x00\x00\x00\x20\x00\x00\x00\x20"))
        })
        && tab.artwork.as_deref().is_none_or(valid_artwork)
        && tab.position_seconds.is_none_or(|seconds| seconds <= 86_400)
        && tab.duration_seconds.is_none_or(|seconds| seconds <= 86_400)
}

/// Confere a codificação e os limites da capa JPEG antes de enviá-la à WebView.
///
/// # Parâmetros
/// - `artwork`: imagem já redimensionada pela extensão e codificada como data URL.
fn valid_artwork(artwork: &str) -> bool {
    artwork.len() <= 22_000
        && artwork.strip_prefix(ARTWORK_PREFIX)
            .and_then(|data| STANDARD.decode(data).ok())
            .is_some_and(|bytes| bytes.len() <= 16_384 && jpeg_cover_dimensions(&bytes))
}

/// Aceita somente o JPEG de 144 × 144 px produzido pela extensão. A leitura para no cabeçalho do quadro.
///
/// # Parâmetros
/// - `bytes`: imagem limitada a 16 KiB, emprestada sem decodificar os pixels.
fn jpeg_cover_dimensions(bytes: &[u8]) -> bool {
    if !bytes.starts_with(b"\xff\xd8") || !bytes.ends_with(b"\xff\xd9") {
        return false;
    }
    let mut segments = &bytes[2..];
    // Percorre apenas segmentos com comprimento válido e termina ao alcançar o quadro ou os dados comprimidos.
    while let [0xff, marker, high, low, ..] = segments {
        let length = u16::from_be_bytes([*high, *low]) as usize;
        if length < 2 || length + 2 > segments.len() {
            return false;
        }
        if matches!(marker, 0xc0 | 0xc1 | 0xc2) {
            return length >= 8 && segments[4..9] == [8, 0, 144, 0, 144];
        }
        if *marker == 0xda {
            return false;
        }
        segments = &segments[length + 2..];
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pair_request_requires_approval_or_open_window() {
        let inner = Mutex::new(BridgeState {
            token: Some("A".repeat(43)),
            enabled: true,
            ..BridgeState::default()
        });
        let body = br#"{"client":"11111111-1111-1111-1111-111111111111","challenge":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"}"#;
        let first = apply_pair_request(body, &inner, None);
        assert_eq!(first.status, "202 Accepted");

        // Simula confirmação do usuário na janela principal e valida a entrega única do token.
        inner.lock().unwrap().pending_pair.as_mut().unwrap().approved = Some(true);
        let second = apply_pair_request(body, &inner, None);
        assert_eq!(second.status, "200 OK");
        assert!(second.body.as_deref().is_some_and(|text| text.contains(&"A".repeat(43))));

        // Uma nova tentativa com a janela fechada volta a exigir aprovação.
        let third = apply_pair_request(body, &inner, None);
        assert_eq!(third.status, "202 Accepted");
    }

    #[test]
    fn auto_pair_window_grants_once_and_closes() {
        let inner = Mutex::new(BridgeState {
            token: Some("C".repeat(43)),
            enabled: true,
            auto_pair_until: Some(Instant::now() + Duration::from_secs(60)),
            ..BridgeState::default()
        });
        let body = br#"{"client":"22222222-2222-2222-2222-222222222222","challenge":"ddddddddddddddddddddddddddddddddddddddddddd"}"#;
        let first = apply_pair_request(body, &inner, None);
        assert_eq!(first.status, "200 OK");
        assert!(inner.lock().unwrap().auto_pair_until.is_none());

        let second = apply_pair_request(body, &inner, None);
        assert_eq!(second.status, "202 Accepted");
    }

    #[test]
    fn titles_match_handles_youtube_artist_prefixes_and_counts() {
        assert!(titles_match("Sem Pressa", "(27) Leal - Sem Pressa - YouTube"));
        assert!(titles_match("333", "Matuê - 333 - YouTube"));
        assert!(titles_match("Live", "Live - YouTube"));
        assert!(!titles_match("Outra Faixa", "(27) Leal - Sem Pressa - YouTube"));
    }

    #[test]
    fn audible_tab_preserves_and_clamps_timeline() {
        let inner = Mutex::new(BridgeState {
            token: Some("E".repeat(43)),
            enabled: true,
            ..BridgeState::default()
        });
        let tab = BrowserTab {
            title: "(27) Leal - Sem Pressa - YouTube".into(),
            domain: "www.youtube.com".into(),
            icon: None,
            artwork: None,
            position_seconds: Some(41),
            duration_seconds: Some(180),
        };
        inner
            .lock()
            .unwrap()
            .feeds
            .insert("client-1".into(), (Instant::now() - Duration::from_secs(3), vec![tab]));
        let bridge = BrowserBridge {
            listener_ready: true,
            inner: Arc::new(Mutex::new(std::mem::take(&mut *inner.lock().unwrap()))),
        };
        let (matched_tab, matched) = bridge.audible_tab("Sem Pressa").unwrap();
        assert!(matched);
        assert!(matched_tab.position_seconds.is_some_and(|pos| (43..=45).contains(&pos)));
        assert_eq!(matched_tab.duration_seconds, Some(180));
    }
}
