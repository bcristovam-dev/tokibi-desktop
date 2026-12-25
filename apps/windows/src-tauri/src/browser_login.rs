//! Autorização de uma conta pelo navegador, com PKCE.
//!
//! Regras de segurança:
//! - a senha é digitada só na página do serviço, no navegador da pessoa;
//! - a resposta chega em uma porta deste PC, aberta apenas durante o pedido e conferida por um código aleatório;
//! - o código recebido só vale com o segredo sorteado para este pedido, que não sai da memória.

use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::time::{Duration, Instant};

use aws_lc_rs::digest::{SHA256, digest};
use aws_lc_rs::rand::{SecureRandom, SystemRandom};
use base64::{Engine as _, engine::general_purpose::URL_SAFE_NO_PAD};
use zeroize::Zeroizing;

/// Tempo para a pessoa autorizar no navegador.
const AUTHORIZE: Duration = Duration::from_secs(5 * 60);
/// Maior código de autorização aceito.
const MAX_CODE: usize = 4_096;

/// Pedido de autorização em andamento.
pub(crate) struct BrowserLogin {
    listener: TcpListener,
    port: u16,
    state: Zeroizing<String>,
    verifier: Zeroizing<String>,
}

impl BrowserLogin {
    /// Sorteia os segredos do pedido e abre a porta que recebe a resposta.
    pub(crate) fn start() -> Option<Self> {
        let listener = TcpListener::bind("127.0.0.1:0").ok()?;
        let port = listener.local_addr().ok()?.port();
        listener.set_nonblocking(true).ok()?;
        Some(Self { listener, port, state: random_text()?, verifier: random_text()? })
    }

    /// Porta deste PC que recebe a resposta.
    pub(crate) fn port(&self) -> u16 {
        self.port
    }

    /// Código que o serviço devolve junto da resposta.
    pub(crate) fn state(&self) -> &str {
        &self.state
    }

    /// Segredo do pedido, enviado só na troca do código pela chave.
    pub(crate) fn verifier(&self) -> &str {
        &self.verifier
    }

    /// Resumo do segredo, que vai no endereço aberto no navegador.
    pub(crate) fn challenge(&self) -> String {
        URL_SAFE_NO_PAD.encode(digest(&SHA256, self.verifier.as_bytes()).as_ref())
    }

    /// Espera o navegador voltar com o código da autorização. Pedidos com outro `state` são ignorados.
    ///
    /// # Parâmetros
    /// - `service`: nome mostrado na página de resposta (entrada).
    /// - `current`: `false` quando outro pedido tomou o lugar deste (entrada).
    ///
    /// # Retorno
    /// `None` se a pessoa recusou, demorou demais ou começou outro pedido.
    pub(crate) fn wait(&self, service: &str, current: impl Fn() -> bool) -> Option<Zeroizing<String>> {
        let started = Instant::now();
        while started.elapsed() < AUTHORIZE && current() {
            match self.listener.accept() {
                Ok((stream, _)) => {
                    if let Some(answer) = read_answer(stream, &self.state, service) {
                        return answer;
                    }
                }
                Err(_) => std::thread::sleep(Duration::from_millis(150)),
            }
        }
        None
    }
}

/// Texto aleatório que serve de segredo em um endereço.
fn random_text() -> Option<Zeroizing<String>> {
    let mut raw = Zeroizing::new([0_u8; 48]);
    SystemRandom::new().fill(raw.as_mut_slice()).ok()?;
    Some(Zeroizing::new(URL_SAFE_NO_PAD.encode(raw.as_slice())))
}

/// Lê um pedido do navegador e responde com uma página simples.
///
/// # Retorno
/// `None` quando o pedido não é a resposta esperada; `Some(None)` quando a pessoa recusou.
fn read_answer(mut stream: TcpStream, state: &str, service: &str) -> Option<Option<Zeroizing<String>>> {
    let limit = Some(Duration::from_secs(3));
    stream.set_nonblocking(false).and_then(|()| stream.set_read_timeout(limit)).and_then(|()| stream.set_write_timeout(limit)).ok()?;
    let mut raw = Zeroizing::new(vec![0_u8; 16 * 1024]);
    let mut size = 0;
    // O pedido pode chegar em pedaços: lê até completar a primeira linha, que traz a resposta.
    while size < raw.len() && !raw[..size].contains(&b'\n') {
        match stream.read(&mut raw[size..]) {
            Ok(0) => break,
            Ok(count) => size += count,
            Err(_) => return None,
        }
    }
    let line = raw[..size].split(|byte| *byte == b'\n').next().and_then(|line| std::str::from_utf8(line).ok())?;
    let query = line.strip_prefix("GET /callback?").or_else(|| line.strip_prefix("GET /?")).and_then(|rest| rest.split(' ').next());
    let field = |key: &str| query?.split('&').find_map(|part| part.strip_prefix(key)?.strip_prefix('=')).and_then(decode);
    let valid = field("state").is_some_and(|value| value.as_str() == state);
    let code = field("code").filter(|code| valid && (1..=MAX_CODE).contains(&code.len()));
    let page = match (&code, valid) {
        (Some(_), _) => format!("{service} autorizado. Pode fechar esta aba e voltar ao Tokibi."),
        (None, true) => "A autorização foi cancelada. Pode fechar esta aba.".to_owned(),
        (None, false) => "Nada para ver aqui.".to_owned(),
    };
    let html = format!("<!doctype html><meta charset=\"utf-8\"><title>Tokibi</title><body style=\"font:16px system-ui;padding:40px\">{page}");
    let _ = write!(stream, "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n{html}", html.len());
    valid.then_some(code)
}

/// Desfaz os `%XX` de um valor. Só aceita letras, números e sinais ASCII.
fn decode(raw: &str) -> Option<Zeroizing<String>> {
    let mut bytes = raw.bytes();
    let mut out = Zeroizing::new(String::with_capacity(raw.len()));
    while let Some(byte) = bytes.next() {
        let byte = if byte == b'%' {
            let digit = |byte: u8| char::from(byte).to_digit(16);
            u8::try_from(digit(bytes.next()?)? * 16 + digit(bytes.next()?)?).ok()?
        } else {
            byte
        };
        if !byte.is_ascii_graphic() {
            return None;
        }
        out.push(char::from(byte));
    }
    Some(out)
}

/// Codifica um valor para um formulário ou endereço.
pub(crate) fn encode(text: &str) -> String {
    text.bytes().map(|b| if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') { char::from(b).to_string() } else { format!("%{b:02X}") }).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Faz um pedido como o navegador faria e devolve a página recebida.
    fn visit(port: u16, path: &str) -> String {
        let mut stream = TcpStream::connect(("127.0.0.1", port)).expect("porta aberta");
        write!(stream, "GET {path} HTTP/1.1\r\nHost: localhost\r\n\r\n").expect("pedido");
        let mut page = String::new();
        let _ = stream.read_to_string(&mut page);
        page
    }

    #[test]
    fn so_aceita_a_resposta_deste_pedido() {
        let login = BrowserLogin::start().expect("porta livre");
        let (port, state) = (login.port(), login.state().to_owned());
        assert!(login.verifier() != login.state() && login.challenge().len() == 43);
        let visitor = std::thread::spawn(move || {
            let ignored = [visit(port, "/favicon.ico"), visit(port, "/callback?code=roubado&state=outro")];
            (ignored, visit(port, &format!("/?code=4%2F0A.b_c-d%21&state={state}")))
        });
        assert_eq!(login.wait("Google", || true).map(|code| code.to_string()).as_deref(), Some("4/0A.b_c-d!"));
        let (ignored, page) = visitor.join().expect("navegador");
        assert!(ignored.iter().all(|page| page.contains("Nada para ver aqui")) && page.contains("Google autorizado"));
    }

    #[test]
    fn recusa_e_desistencia_encerram_a_espera() {
        let login = BrowserLogin::start().expect("porta livre");
        let (port, state) = (login.port(), login.state().to_owned());
        let visitor = std::thread::spawn(move || visit(port, &format!("/callback?error=access_denied&state={state}")));
        assert!(login.wait("Google", || true).is_none());
        assert!(visitor.join().expect("navegador").contains("cancelada"));
        assert!(login.wait("Google", || false).is_none());
    }

    #[test]
    fn valores_voltam_iguais() {
        assert_eq!(decode(&encode("a/b+c=d%!")).as_deref().map(String::as_str), Some("a/b+c=d%!"));
        assert!(decode("%0A").is_none() && decode("%4").is_none() && decode("%zz").is_none());
    }
}
