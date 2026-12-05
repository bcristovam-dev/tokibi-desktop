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
use windows_sys::Win32::Security::{
    Credentials::{CredFree, CredReadW, CredWriteW, CREDENTIALW, CRED_PERSIST_LOCAL_MACHINE, CRED_TYPE_GENERIC},
    Cryptography::{BCryptGenRandom, BCRYPT_USE_SYSTEM_PREFERRED_RNG},
};

const PORT: u16 = 14781;
const BODY_LIMIT: usize = 128_000;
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
}

/// Coleção atual de abas audíveis de uma instalação da extensão.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct BrowserUpdate {
    client: String,
    tabs: Vec<BrowserTab>,
}

/// Mantém a credencial e as últimas abas recebidas em memória enquanto o app estiver aberto.
#[derive(Default)]
struct BridgeState {
    token: Option<String>,
    enabled: bool,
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
    Disconnected,
    WaitingAudio,
    WaitingFavicon,
    WaitingSelection,
    Ready,
}

impl BrowserBridge {
    /// Inicia o canal IPv4 somente na interface local e recupera um pareamento existente do cofre.
    pub(crate) fn start() -> Self {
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
                    handle_request(stream, &inner);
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
        state.feeds.clear();
        state.token = Some(token.clone());
        Ok(token)
    }

    /// Autoriza atualizações apenas enquanto a superfície está ligada.
    ///
    /// # Parâmetros
    /// - `enabled`: estado atual do Top Notch, validado no IPC de preferências.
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
        let tabs = state.feeds.values().flat_map(|(_, tabs)| tabs);
        let mut matching = tabs.clone().filter(|tab| titles_match(system_title, &tab.title));
        if let Some(tab) = matching.next() {
            return matching.next().is_none().then(|| (tab.clone(), true));
        }
        let mut tabs = tabs;
        let tab = tabs.next()?;
        tabs.next().is_none().then(|| (tab.clone(), false))
    }
}

/// Compara um título da sessão com o título da aba sem depender de nomes de navegador ou de site.
///
/// # Parâmetros
/// - `system`: título SMTC da mídia em reprodução.
/// - `tab`: título da aba audível, que pode incluir um sufixo de página.
fn titles_match(system: &str, tab: &str) -> bool {
    let system = system.trim().to_lowercase();
    let tab = tab.trim();
    let tab = tab.strip_prefix('(').and_then(|value| value.split_once(") "))
        .filter(|(count, _)| !count.is_empty() && count.bytes().all(|byte| byte.is_ascii_digit()))
        .map_or(tab, |(_, title)| title);
    let tab = tab.to_lowercase();
    !system.is_empty() && (tab == system || (system.chars().count() >= 8
        && tab.strip_prefix(&system).is_some_and(|suffix| {
            [" - ", " — ", " – ", " | ", " · "].iter().any(|separator| suffix.starts_with(separator))
        })))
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
fn handle_request(mut stream: TcpStream, inner: &Mutex<BridgeState>) {
    let timeout = Some(Duration::from_millis(400));
    if stream.set_read_timeout(timeout).is_err() || stream.set_write_timeout(timeout).is_err() {
        return;
    }
    let status = receive_update(BufReader::new(&mut stream), inner);
    let _ = write!(
        stream,
        "HTTP/1.1 {status}\r\nContent-Length: 0\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n"
    );
}

/// Valida uma atualização de extensão antes de substituir as abas daquele cliente.
///
/// # Parâmetros
/// - `reader`: fluxo com timeout e uma única mensagem HTTP/1.1.
/// - `inner`: estado do canal, consultado antes da leitura do corpo e novamente ao gravar.
fn receive_update(mut reader: impl Read, inner: &Mutex<BridgeState>) -> &'static str {
    let deadline = Instant::now() + Duration::from_secs(1);
    let mut head = Vec::new();
    // Lê até o fim do cabeçalho ou interrompe ao atingir o limite de bytes ou de tempo.
    while !head.ends_with(b"\r\n\r\n") {
        let mut byte = [0];
        if Instant::now() >= deadline || head.len() >= 4_096 || reader.read_exact(&mut byte).is_err() {
            return "400 Bad Request";
        }
        head.push(byte[0]);
    }
    let mut headers = [httparse::EMPTY_HEADER; 24];
    let mut request = httparse::Request::new(&mut headers);
    if !matches!(request.parse(&head), Ok(httparse::Status::Complete(_)))
        || request.method != Some("POST") || request.path != Some("/v1/media")
    {
        return "404 Not Found";
    }
    let header = |name: &str| {
        let mut values = request.headers.iter().filter(|header| header.name.eq_ignore_ascii_case(name));
        let value = values.next()?;
        if values.next().is_some() { return None; }
        std::str::from_utf8(value.value).ok()
    };
    if header("Host") != Some("127.0.0.1:14781")
        || request.headers.iter().any(|header| header.name.eq_ignore_ascii_case("Transfer-Encoding"))
        || request.headers.iter().any(|header| header.name.eq_ignore_ascii_case("Origin"))
            && !header("Origin").is_some_and(|origin| {
                ["chrome-extension://", "moz-extension://", "safari-web-extension://"]
                    .iter().any(|scheme| origin.starts_with(scheme))
            })
    {
        return "403 Forbidden";
    }
    let Some(token) = header("Authorization").and_then(|value| value.strip_prefix("Bearer ")) else {
        return "401 Unauthorized";
    };
    if !inner.lock().is_ok_and(|state| token_matches(state.token.as_deref(), token)) {
        return "401 Unauthorized";
    }
    let Some(length) = header("Content-Length").and_then(|value| value.parse::<usize>().ok())
        .filter(|length| (1..=BODY_LIMIT).contains(length)) else {
        return "413 Content Too Large";
    };
    if header("Content-Type") != Some("application/json") {
        return "415 Unsupported Media Type";
    }
    let mut body = vec![0; length];
    let mut offset = 0;
    // Consome apenas o corpo autenticado e limitado. Fecha a conexão se parar de receber dados.
    while offset < body.len() {
        if Instant::now() >= deadline { return "408 Request Timeout"; }
        match reader.read(&mut body[offset..]) {
            Ok(0) | Err(_) => return "400 Bad Request",
            Ok(count) => offset += count,
        }
    }
    let Ok(update) = serde_json::from_slice::<BrowserUpdate>(&body) else {
        return "400 Bad Request";
    };
    if update.client.len() != 36 || !update.client.bytes().all(|byte| byte.is_ascii_hexdigit() || byte == b'-')
        || update.tabs.len() > 4 || update.tabs.iter().any(|tab| !valid_tab(tab))
    {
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

/// Compara a credencial sem retornar cedo ao encontrar um byte diferente.
///
/// # Parâmetros
/// - `expected`: código do cofre atualmente ativo para este app.
/// - `supplied`: código apresentado pela extensão.
fn token_matches(expected: Option<&str>, supplied: &str) -> bool {
    expected.is_some_and(|expected| expected.len() == supplied.len()
        && expected.bytes().zip(supplied.bytes()).fold(0, |diff, (a, b)| diff | (a ^ b)) == 0)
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
