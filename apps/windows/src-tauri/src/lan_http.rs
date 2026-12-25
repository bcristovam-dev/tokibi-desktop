//! Chamadas HTTP a aparelhos da casa, como o Home Assistant e câmeras.
//!
//! Regras de segurança:
//! - sem cifra, a conexão só acontece se o nome levar a um endereço da rede local, conferido na hora de conectar;
//! - redirecionamentos não são seguidos, para a credencial não ir a outro servidor;
//! - a resposta tem limite de tamanho e de tempo.

use std::io::{Read, Write};
use std::net::{IpAddr, SocketAddr, TcpStream, ToSocketAddrs};
use std::time::{Duration, Instant};

use tokibi_core::device_cards::DeviceUrl;

use crate::weather_engine::https_call;

const CONNECT: Duration = Duration::from_secs(4);
const STEP: Duration = Duration::from_secs(6);
const TOTAL: Duration = Duration::from_secs(15);
const MAX_HEAD: usize = 32 * 1024;

/// Resposta de um aparelho.
pub(crate) struct LanReply {
    pub status: u32,
    pub body: Vec<u8>,
}

fn local_ip(ip: &IpAddr) -> bool {
    match ip {
        IpAddr::V4(ip) => ip.is_private() || ip.is_loopback() || ip.is_link_local(),
        IpAddr::V6(ip) => ip.to_ipv4_mapped().map_or_else(
            || ip.is_loopback() || (ip.segments()[0] & 0xfe00) == 0xfc00 || (ip.segments()[0] & 0xffc0) == 0xfe80,
            |ip| ip.is_private() || ip.is_loopback() || ip.is_link_local(),
        ),
    }
}

/// Faz um `GET`, ou um `POST` quando há corpo. Bloqueia a thread que chama.
///
/// # Parâmetros
/// - `path`: caminho iniciado por `/`, já conferido (entrada).
/// - `headers`: cabeçalhos separados por `\r\n`, sem o final (entrada).
/// - `max`: maior resposta aceita, em bytes (entrada).
/// - `frame`: extrai uma imagem de um fluxo contínuo, a partir dos cabeçalhos e do que já chegou (entrada).
pub(crate) fn lan_request(
    url: &DeviceUrl,
    path: &str,
    headers: &str,
    body: Option<&[u8]>,
    max: usize,
    frame: impl Fn(&str, &[u8]) -> Option<Vec<u8>>,
) -> Result<LanReply, &'static str> {
    if url.scheme == "https" {
        let (status, body) = https_call(&url.host, url.port, path, headers, body, max, false).map_err(|_| "device_unreachable")?;
        return Ok(LanReply { status, body });
    }
    let found = (url.host.as_str(), url.port).to_socket_addrs().map_err(|_| "device_unreachable")?;
    let addresses: Vec<SocketAddr> = found.filter(|address| local_ip(&address.ip())).take(4).collect();
    let mut stream = addresses.iter().find_map(|address| TcpStream::connect_timeout(address, CONNECT).ok()).ok_or("device_unreachable")?;
    let ready = stream.set_read_timeout(Some(STEP)).and_then(|()| stream.set_write_timeout(Some(STEP)));
    ready.map_err(|_| "device_unreachable")?;
    // No HTTP/1.0 o corpo termina quando a conexão fecha, sem blocos numerados.
    let mut request = format!("{} {path} HTTP/1.0\r\nHost: {}:{}\r\nUser-Agent: TokibiDesktop\r\nConnection: close\r\n", if body.is_some() { "POST" } else { "GET" }, url.host, url.port);
    if !headers.is_empty() {
        request.push_str(headers);
        request.push_str("\r\n");
    }
    if let Some(body) = body {
        request.push_str(&format!("Content-Length: {}\r\n", body.len()));
    }
    request.push_str("\r\n");
    let request = zeroize::Zeroizing::new(request.into_bytes());
    stream.write_all(&request).and_then(|()| stream.write_all(body.unwrap_or_default())).map_err(|_| "device_unreachable")?;

    let started = Instant::now();
    let mut data = Vec::new();
    let mut head: Option<(u32, String, usize)> = None;
    let mut chunk = vec![0_u8; 32 * 1024];
    loop {
        if started.elapsed() > TOTAL {
            return Err("device_slow");
        }
        let size = stream.read(&mut chunk).map_err(|_| "device_unreachable")?;
        data.extend_from_slice(&chunk[..size]);
        if head.is_none() {
            if let Some(end) = data.windows(4).position(|part| part == b"\r\n\r\n") {
                let text = String::from_utf8_lossy(&data[..end]).into_owned();
                let status = text.split(' ').nth(1).and_then(|code| code.parse().ok()).ok_or("device_bad_reply")?;
                head = Some((status, text, end + 4));
            } else if data.len() > MAX_HEAD || size == 0 {
                return Err("device_bad_reply");
            }
        }
        let Some((status, text, start)) = &head else { continue };
        let received = &data[*start..];
        if received.len() > max {
            return Err("device_reply_too_large");
        }
        if let Some(image) = frame(text, received) {
            return Ok(LanReply { status: *status, body: image });
        }
        let length = header(text, "content-length").and_then(|value| value.parse::<usize>().ok());
        if size == 0 || length.is_some_and(|length| received.len() >= length) {
            // Uma resposta cortada no meio não vale como inteira.
            if length.is_some_and(|length| received.len() < length) {
                return Err("device_unreachable");
            }
            return Ok(LanReply { status: *status, body: received[..length.unwrap_or(received.len())].to_vec() });
        }
    }
}

/// Valor de um cabeçalho, com o nome em minúsculas.
pub(crate) fn header<'a>(head: &'a str, name: &str) -> Option<&'a str> {
    head.lines().skip(1).find_map(|line| line.split_once(':').filter(|(key, _)| key.trim().eq_ignore_ascii_case(name)).map(|(_, value)| value.trim()))
}
