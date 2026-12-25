//! Câmeras da rede local mostradas no cartão Câmera.
//!
//! Regras de segurança:
//! - o endereço costuma levar usuário e senha: fica cifrado para o usuário do Windows (DPAPI) e nunca volta às telas;
//! - as telas recebem só o nome, o código e a imagem já convertida;
//! - sem cifra, só endereços da rede local são aceitos;
//! - o `ffmpeg` é usado apenas se já estiver instalado, sem shell e com argumentos fixos.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

use base64::{Engine as _, engine::general_purpose::STANDARD};
use serde::{Deserialize, Serialize};
use tokibi_core::device_cards::device_url;
use tokibi_core::gadgets_hub::sanitize_plain_text;

use crate::lan_http::{header, lan_request};
use crate::pc_commands::{open, seal};
use crate::tool_process::{find_on_path, run_tool};

const SCHEMES: [&str; 4] = ["http", "https", "rtsp", "rtsps"];
const MAX_CAMERAS: usize = 16;
const MAX_IMAGE: usize = 12 * 1024 * 1024;
const FFMPEG_TIMEOUT: Duration = Duration::from_secs(20);

/// Câmera cadastrada. `sealed` é o endereço cifrado, em base64.
#[derive(Clone, Serialize, Deserialize)]
struct Camera {
    id: String,
    name: String,
    sealed: String,
}

static FILE: OnceLock<PathBuf> = OnceLock::new();
/// Evita que duas gravações se misturem.
static LOCK: Mutex<()> = Mutex::new(());

/// Define onde fica o cadastro de câmeras.
pub(crate) fn set_storage_dir(dir: &Path) {
    let _ = FILE.set(dir.join("cameras-v1.json"));
}

fn load() -> Vec<Camera> {
    FILE.get().and_then(|file| fs::read(file).ok()).and_then(|raw| serde_json::from_slice(&raw).ok()).unwrap_or_default()
}

/// Altera e grava o cadastro.
fn update(change: impl FnOnce(&mut Vec<Camera>) -> Result<(), &'static str>) -> Result<(), &'static str> {
    let file = FILE.get().ok_or("camera_save_failed")?;
    let _guard = LOCK.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    let mut cameras = load();
    change(&mut cameras)?;
    let raw = serde_json::to_vec(&cameras).map_err(|_| "camera_save_failed")?;
    let temp = file.with_extension("json.tmp");
    fs::write(&temp, raw).and_then(|()| fs::rename(&temp, file)).map_err(|_| "camera_save_failed")
}

/// Câmeras cadastradas, como `(código, nome)`.
pub(crate) fn camera_list() -> Vec<(String, String)> {
    load().into_iter().map(|item| (item.id, item.name)).collect()
}

/// Guarda uma câmera nova.
///
/// # Parâmetros
/// - `url`: endereço da foto, do vídeo MJPEG ou do fluxo RTSP (entrada).
/// - `id`: código da câmera (entrada).
pub(crate) fn add_camera(name: &str, url: &str, id: String) -> Result<(), &'static str> {
    // A barra separa o nome e o código na opção do cartão.
    let name = sanitize_plain_text(&name.replace('|', " "), 32);
    if name.is_empty() || device_url(url, &SCHEMES).is_none() {
        return Err("camera_invalid");
    }
    let sealed = STANDARD.encode(seal(url.trim().as_bytes())?);
    update(|cameras| {
        if cameras.len() >= MAX_CAMERAS {
            return Err("camera_list_full");
        }
        cameras.push(Camera { id, name, sealed });
        Ok(())
    })
}

pub(crate) fn remove_camera(id: &str) -> Result<(), &'static str> {
    update(|cameras| {
        cameras.retain(|item| item.id != id);
        Ok(())
    })
}

/// Busca uma imagem da câmera `id`. Bloqueia a thread que chama.
pub(crate) fn camera_frame(id: &str) -> Result<Vec<u8>, &'static str> {
    let camera = load().into_iter().find(|item| item.id == id).ok_or("camera_missing")?;
    let raw = open(&STANDARD.decode(camera.sealed).map_err(|_| "camera_missing")?).map_err(|_| "camera_missing")?;
    let raw = zeroize::Zeroizing::new(String::from_utf8(raw).map_err(|_| "camera_missing")?);
    let url = device_url(&raw, &SCHEMES).ok_or("camera_missing")?;
    if url.scheme.starts_with("rtsp") {
        return ffmpeg_frame(&raw, true);
    }
    let headers = zeroize::Zeroizing::new(url.login.as_ref().map_or_else(String::new, |(user, pass)| {
        format!("Authorization: Basic {}", STANDARD.encode(format!("{}:{}", decode(user), decode(pass))))
    }));
    match lan_request(&url, &url.path, &headers, None, MAX_IMAGE, stream_frame) {
        Ok(reply) if (200..300).contains(&reply.status) && !reply.body.is_empty() => Ok(reply.body),
        // Muitas câmeras pedem a senha por desafio (Digest), que o ffmpeg sabe responder.
        Ok(reply) if reply.status == 401 && url.login.is_some() => ffmpeg_frame(&raw, false),
        _ => Err("error"),
    }
}

/// Converte `%40` e semelhantes no texto original.
fn decode(text: &str) -> String {
    let raw = text.as_bytes();
    let mut out = Vec::with_capacity(raw.len());
    let mut at = 0;
    while at < raw.len() {
        let code = (raw[at] == b'%').then(|| text.get(at + 1..at + 3)).flatten().and_then(|code| u8::from_str_radix(code, 16).ok());
        out.push(code.unwrap_or(raw[at]));
        at += if code.is_some() { 3 } else { 1 };
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// Primeira imagem inteira de um vídeo MJPEG, que só termina quando a próxima parte começa.
fn stream_frame(head: &str, body: &[u8]) -> Option<Vec<u8>> {
    let kind = header(head, "content-type")?;
    if !kind.to_ascii_lowercase().starts_with("multipart/") {
        return None;
    }
    let mark = kind.split_once("boundary=")?.1.split(';').next()?.trim().trim_matches('"').trim_start_matches('-');
    if mark.is_empty() {
        return None;
    }
    let start = find(body, &[0xFF, 0xD8])?;
    let next = start + find(&body[start..], mark.as_bytes())?;
    let end = body[start..next].windows(2).rposition(|pair| pair == [0xFF, 0xD9])?;
    Some(body[start..start + end + 2].to_vec())
}

fn find(data: &[u8], part: &[u8]) -> Option<usize> {
    data.windows(part.len()).position(|window| window == part)
}

/// Pede ao ffmpeg uma imagem do fluxo.
fn ffmpeg_frame(url: &str, rtsp: bool) -> Result<Vec<u8>, &'static str> {
    let program = find_on_path(&format!("ffmpeg{}", std::env::consts::EXE_SUFFIX)).ok_or("camera_tool")?;
    let mut args = vec!["-nostdin", "-loglevel", "error", "-protocol_whitelist", "tcp,udp,rtp,rtsp,rtsps,tls,http,https,crypto"];
    if rtsp {
        args.extend(["-rtsp_transport", "tcp"]);
    }
    args.extend(["-i", url, "-an", "-frames:v", "1", "-f", "image2pipe", "-c:v", "mjpeg", "-q:v", "4", "pipe:1"]);
    let out = run_tool(&program, &args, FFMPEG_TIMEOUT, MAX_IMAGE as u64).filter(|out| out.ok && !out.stdout.is_empty());
    out.map(|out| out.stdout).ok_or("error")
}
