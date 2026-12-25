//! Conexão com o OBS deste PC pelo `obs-websocket` 5.
//!
//! Regras de segurança:
//! - o endereço é sempre `127.0.0.1`; só a porta é configurável;
//! - a senha fica no Cofre do Windows e nunca volta para as telas nem para os logs;
//! - a conexão só existe enquanto um cartão salvo ou uma regra ligada usa o OBS;
//! - os comandos são fechados e só citam cenas, fontes, entradas e transições informadas pelo próprio OBS.

use std::io::{ErrorKind, Read, Write};
use std::net::{Ipv4Addr, SocketAddr, TcpStream};
use std::sync::mpsc::{Receiver, SyncSender, sync_channel};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};

use aws_lc_rs::digest::{SHA256, digest};
use aws_lc_rs::rand::{SecureRandom, SystemRandom};
use base64::{Engine as _, engine::general_purpose::STANDARD};
use serde_json::{Value, json};
use tokibi_contracts::gadgets_hub::{GadgetsObsInputV1, GadgetsObsSourceV1, GadgetsObsStateV1, GadgetsPersistedConfigV1};
use tokibi_core::gadgets_hub::sanitize_plain_text;
use tokibi_core::obs_cards::{is_obs_card, rules_use_obs};

use crate::credential_vault::load_obs_connection;
use crate::panel_widgets::saved_cards;

const CONNECT_TIMEOUT: Duration = Duration::from_secs(2);
/// Tempo máximo para o OBS responder a um pedido.
const REPLY_TIMEOUT: Duration = Duration::from_secs(3);
/// Espera de cada leitura, para a conexão também atender comandos.
const READ_SLICE: Duration = Duration::from_millis(80);
/// Leitura completa mesmo sem eventos, para corrigir os tempos de gravação e transmissão.
const FULL_REFRESH: Duration = Duration::from_secs(10);
/// Intervalo mínimo entre leituras, para uma sequência de eventos não virar uma leitura para cada um.
const EVENT_REFRESH: Duration = Duration::from_millis(250);
const RETRY: Duration = Duration::from_secs(8);
/// Depois de uma senha recusada, a nova tentativa demora mais.
const RETRY_AUTH: Duration = Duration::from_secs(60);
const MAX_MESSAGE: usize = 4 * 1024 * 1024;
const MAX_ITEMS: usize = 40;
/// Eventos assinados: geral, configuração, cenas, entradas, transições, saídas e itens da cena.
const EVENTS: u32 = 1 | 2 | 4 | 8 | 16 | 64 | 128;

/// Pedido do Tokibi ao OBS e o canal que recebe o resultado.
struct Job {
    kind: String,
    data: Value,
    reply: SyncSender<Result<(), &'static str>>,
}

/// Estado lido do OBS. Os nomes originais ficam separados, porque as telas recebem uma versão limpa.
#[derive(Clone, Default, PartialEq)]
struct Studio {
    /// Estado para as telas, sem os tempos.
    view: GadgetsObsStateV1,
    raw_scene: String,
    raw_scenes: Vec<String>,
    raw_inputs: Vec<String>,
    raw_transitions: Vec<String>,
}

#[derive(Default)]
struct Link {
    /// Algum cartão ou regra usa o OBS.
    wanted: bool,
    running: bool,
    /// Muda quando a pessoa salva outra porta ou senha.
    version: u64,
    status: &'static str,
    studio: Studio,
    /// Início da transmissão, descontado o tempo já decorrido.
    stream_since: Option<Instant>,
    record_since: Option<Instant>,
    /// Tempo gravado no momento da pausa.
    record_paused_sec: u32,
    jobs: Option<SyncSender<Job>>,
}

static LINK: Mutex<Option<Link>> = Mutex::new(None);

fn link() -> MutexGuard<'static, Option<Link>> {
    LINK.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// Executa `change` com o estado da conexão, criado no primeiro uso.
fn with_link<T>(change: impl FnOnce(&mut Link) -> T) -> T {
    change(link().get_or_insert_with(Link::default))
}

/// Indica se algum cartão salvo ou regra ligada usa o OBS.
pub(crate) fn obs_wanted(config: &GadgetsPersistedConfigV1) -> bool {
    rules_use_obs(config) || saved_cards(config).any(|card| is_obs_card(&card.widget_type))
}

/// Devolve o último estado do OBS e mantém a conexão enquanto ela for necessária.
///
/// # Parâmetros
/// - `wanted`: resultado de [`obs_wanted`] para a configuração atual (entrada).
/// - `on_change`: chamado quando o estado muda (entrada).
pub(crate) fn obs_state(wanted: bool, on_change: impl Fn() + Send + 'static) -> GadgetsObsStateV1 {
    with_link(|link| {
        link.wanted = wanted;
        if !wanted {
            return GadgetsObsStateV1::default();
        }
        if !link.running {
            link.status = "connecting";
            link.running = std::thread::Builder::new()
                .name("tokibi-obs".to_owned())
                .spawn(move || keep_connected(&on_change))
                .is_ok();
        }
        let elapsed = |since: Option<Instant>| since.map(|at| u32::try_from(at.elapsed().as_secs()).unwrap_or(u32::MAX));
        let mut view = link.studio.view.clone();
        view.status = link.status.to_owned();
        view.stream_sec = elapsed(link.stream_since);
        view.record_sec = if view.record_paused { Some(link.record_paused_sec) } else { elapsed(link.record_since) };
        view
    })
}

/// Refaz a conexão com a porta e a senha que acabaram de ser salvas.
pub(crate) fn obs_reconnect() {
    with_link(|link| link.version += 1);
}

/// Executa um comando de um cartão já autorizado. Espera a resposta do OBS.
///
/// # Parâmetros
/// - `action`, `name`, `value`, `on`: campos de `GadgetsDeckCommandV1::Obs` (entrada).
///
/// # Retorno
/// Aviso curto para a tela.
pub(crate) fn obs_command(action: &str, name: &str, value: i64, on: bool) -> Result<&'static str, &'static str> {
    let (jobs, (kind, data, done)) = with_link(|link| {
        if link.status != "ready" {
            return Err("obs_not_ready");
        }
        let jobs = link.jobs.clone().ok_or("obs_not_ready")?;
        Ok((jobs, request_for(&link.studio, action, name, value, on)?))
    })?;
    let (reply, result) = sync_channel(1);
    jobs.try_send(Job { kind: kind.to_owned(), data, reply }).map_err(|_| "obs_busy")?;
    result.recv_timeout(REPLY_TIMEOUT).map_err(|_| "obs_no_reply")??;
    Ok(done)
}

/// Traduz uma ação para o pedido do OBS, com nomes que ele informou.
fn request_for(
    studio: &Studio,
    action: &str,
    name: &str,
    value: i64,
    on: bool,
) -> Result<(&'static str, Value, &'static str), &'static str> {
    // As telas conhecem o nome limpo. O OBS precisa do original, que está na mesma posição.
    let pick = |shown: Option<usize>, raw: &[String]| shown.and_then(|at| raw.get(at)).cloned().ok_or("obs_item_missing");
    let view = &studio.view;
    let input = || pick(view.inputs.iter().position(|item| item.name == name), &studio.raw_inputs);
    let none = json!({});
    let toggle = |start, stop, started, stopped| (if on { start } else { stop }, json!({}), if on { started } else { stopped });
    Ok(match action {
        "scene" => {
            let scene = pick(view.scenes.iter().position(|item| item == name), &studio.raw_scenes)?;
            ("SetCurrentProgramScene", json!({ "sceneName": scene }), "Cena trocada")
        }
        "source" => {
            if !view.sources.iter().any(|item| item.id == value) {
                return Err("obs_item_missing");
            }
            let scene = studio.raw_scene.clone();
            let data = json!({ "sceneName": scene, "sceneItemId": value, "sceneItemEnabled": on });
            ("SetSceneItemEnabled", data, if on { "Fonte visível" } else { "Fonte oculta" })
        }
        "mute" => {
            let data = json!({ "inputName": input()?, "inputMuted": on });
            ("SetInputMute", data, if on { "Entrada silenciada" } else { "Entrada com som" })
        }
        "volume" => {
            let data = json!({ "inputName": input()?, "inputVolumeMul": percent_to_mul(value) });
            ("SetInputVolume", data, "Volume ajustado")
        }
        "stream" => toggle("StartStream", "StopStream", "Transmissão iniciada", "Transmissão encerrada"),
        "record" => toggle("StartRecord", "StopRecord", "Gravação iniciada", "Gravação encerrada"),
        "pause" => toggle("PauseRecord", "ResumeRecord", "Gravação pausada", "Gravação retomada"),
        "replay" => toggle("StartReplayBuffer", "StopReplayBuffer", "Replay ligado", "Replay desligado"),
        "camera" => toggle("StartVirtualCam", "StopVirtualCam", "Câmera virtual ligada", "Câmera virtual desligada"),
        "save_replay" => ("SaveReplayBuffer", none, "Replay salvo"),
        "transition" => {
            let transition = pick(view.transitions.iter().position(|item| item == name), &studio.raw_transitions)?;
            ("SetCurrentSceneTransition", json!({ "transitionName": transition }), "Transição trocada")
        }
        "duration" => {
            let data = json!({ "transitionDuration": value.clamp(50, 20_000) });
            ("SetCurrentSceneTransitionDuration", data, "Duração ajustada")
        }
        _ => return Err("obs_action_unknown"),
    })
}

/// Posição do controle a partir do ganho do OBS, na mesma curva cúbica para os dois sentidos.
fn mul_to_percent(mul: f64) -> u8 {
    if mul.is_finite() { (mul.clamp(0.0, 1.0).cbrt() * 100.0).round() as u8 } else { 0 }
}

fn percent_to_mul(percent: i64) -> f64 {
    (percent.clamp(0, 100) as f64 / 100.0).powi(3)
}

/// Mantém a conexão até nenhum cartão precisar dela.
fn keep_connected(on_change: &dyn Fn()) {
    loop {
        let version = with_link(|link| link.version);
        let outcome = match load_obs_connection() {
            Ok(Some((port, password))) => {
                set_status("connecting", on_change);
                run(port, &password, version, on_change).err().unwrap_or("closed")
            }
            Ok(None) => "off",
            Err(_) => "closed",
        };
        with_link(|link| {
            link.jobs = None;
            link.studio = Studio::default();
            link.stream_since = None;
            link.record_since = None;
        });
        // Trocar a senha ou desistir do OBS interrompe a espera.
        set_status(outcome, on_change);
        let wait = if outcome == "auth" { RETRY_AUTH } else { RETRY };
        let since = Instant::now();
        while since.elapsed() < wait && with_link(|link| link.wanted && link.version == version) {
            std::thread::sleep(Duration::from_millis(250));
        }
        let stop = with_link(|link| {
            // A decisão e a marca de encerramento usam a mesma trava, para um novo cartão não ficar sem conexão.
            link.running = link.wanted;
            !link.wanted
        });
        if stop {
            return;
        }
    }
}

fn set_status(status: &'static str, on_change: &dyn Fn()) {
    if with_link(|link| std::mem::replace(&mut link.status, status) != status) {
        on_change();
    }
}

/// Abre a conexão com o OBS deste PC e se identifica com a senha.
///
/// # Retorno
/// Conexão pronta para pedidos, ou `auth` quando a senha é recusada e `closed` quando o OBS não responde.
fn identified(port: u16, password: &str) -> Result<Socket, &'static str> {
    let mut socket = Socket::open(port)?;
    let hello = socket.wait_for(0)?;
    let mut identify = json!({ "rpcVersion": 1, "eventSubscriptions": EVENTS });
    if let Some(auth) = hello.get("authentication").filter(|auth| !auth.is_null()) {
        let text = |key: &str| auth.get(key).and_then(Value::as_str).ok_or("closed");
        identify["authentication"] = Value::from(answer(password, text("salt")?, text("challenge")?));
    }
    socket.send(1, identify)?;
    socket.wait_for(2)?;
    Ok(socket)
}

/// Confere a porta e a senha guardadas, sem depender de um cartão salvo.
///
/// # Retorno
/// `ready`, `off`, `auth` ou `closed`.
pub(crate) fn obs_test() -> &'static str {
    match load_obs_connection() {
        Ok(Some((port, password))) => identified(port, &password).map_or_else(|status| status, |_| "ready"),
        Ok(None) => "off",
        Err(_) => "vault",
    }
}

/// Conecta, identifica e atende o OBS. Só retorna quando a conexão termina.
///
/// # Retorno
/// Situação a mostrar: `auth` ou `closed`.
fn run(port: u16, password: &str, version: u64, on_change: &dyn Fn()) -> Result<(), &'static str> {
    let mut socket = identified(port, password)?;

    let (sender, jobs) = sync_channel(8);
    let mut last = read_studio(&mut socket)?;
    publish(&last, on_change);
    with_link(|link| {
        link.jobs = Some(sender);
        link.status = "ready";
    });
    on_change();
    let mut read_at = Instant::now();
    let mut stale = false;
    while with_link(|link| link.wanted && link.version == version) {
        if socket.take_event()? {
            stale = true;
        }
        if run_jobs(&mut socket, &jobs)? {
            stale = true;
        }
        if read_at.elapsed() >= if stale { EVENT_REFRESH } else { FULL_REFRESH } {
            stale = false;
            read_at = Instant::now();
            let next = read_studio(&mut socket)?;
            if next != last {
                last = next;
                publish(&last, on_change);
            } else {
                store_times(&last);
            }
            // Um evento recebido durante a leitura pede outra.
            stale |= std::mem::take(&mut socket.event_seen);
        }
    }
    Ok(())
}

/// Atende os comandos na fila.
///
/// # Retorno
/// `true` quando algum foi executado.
fn run_jobs(socket: &mut Socket, jobs: &Receiver<Job>) -> Result<bool, &'static str> {
    let mut any = false;
    while let Ok(job) = jobs.try_recv() {
        any = true;
        let result = socket.request(&job.kind, job.data);
        let _ = job.reply.try_send(match &result {
            Ok(true) => Ok(()),
            Ok(false) => Err("obs_refused"),
            Err(_) => Err("obs_no_reply"),
        });
        result?;
    }
    Ok(any)
}

/// Estado lido e os tempos em milissegundos informados junto.
#[derive(Clone, Default)]
struct Reading {
    studio: Studio,
    stream_ms: Option<u64>,
    record_ms: Option<u64>,
}

impl PartialEq for Reading {
    /// Os tempos sempre avançam, então só começar ou terminar conta como mudança.
    fn eq(&self, other: &Self) -> bool {
        self.studio == other.studio
            && self.stream_ms.is_some() == other.stream_ms.is_some()
            && self.record_ms.is_some() == other.record_ms.is_some()
    }
}

fn store_times(reading: &Reading) {
    let since = |ms: Option<u64>| ms.map(|ms| Instant::now().checked_sub(Duration::from_millis(ms)).unwrap_or_else(Instant::now));
    with_link(|link| {
        link.stream_since = since(reading.stream_ms);
        link.record_since = since(reading.record_ms);
        link.record_paused_sec = u32::try_from(reading.record_ms.unwrap_or(0) / 1_000).unwrap_or(u32::MAX);
    });
}

fn publish(reading: &Reading, on_change: &dyn Fn()) {
    with_link(|link| link.studio = reading.studio.clone());
    store_times(reading);
    on_change();
}

/// Lê tudo que os cartões mostram, em dois lotes: o segundo depende da cena e das entradas do primeiro.
fn read_studio(socket: &mut Socket) -> Result<Reading, &'static str> {
    let first = socket.batch(
        [
            "GetSceneList",
            "GetInputList",
            "GetSceneTransitionList",
            "GetCurrentSceneTransition",
            "GetStreamStatus",
            "GetRecordStatus",
            "GetReplayBufferStatus",
            "GetVirtualCamStatus",
        ]
        .map(|kind| (kind, json!({})))
        .into(),
    )?;
    let text = |value: Option<&Value>| value.and_then(Value::as_str).unwrap_or("").to_owned();
    let flag = |at: usize, key: &str| first[at].as_ref().and_then(|data| data.get(key)).and_then(Value::as_bool);
    let names = |at: usize, list: &str, key: &str| -> Vec<String> {
        let items = first[at].as_ref().and_then(|data| data.get(list)).and_then(Value::as_array);
        items.map(|items| items.iter().map(|item| text(item.get(key))).filter(|name| !name.is_empty()).collect()).unwrap_or_default()
    };

    let mut out = Reading::default();
    let studio = &mut out.studio;
    studio.raw_scene = text(first[0].as_ref().and_then(|data| data.get("currentProgramSceneName")));
    // O OBS lista as cenas de baixo para cima.
    studio.raw_scenes = names(0, "scenes", "sceneName").into_iter().rev().take(MAX_ITEMS).collect();
    studio.raw_transitions = names(2, "transitions", "transitionName").into_iter().take(MAX_ITEMS).collect();
    let inputs: Vec<String> = names(1, "inputs", "inputName").into_iter().take(MAX_ITEMS).collect();

    let running = |at: usize| {
        let on = flag(at, "outputActive").unwrap_or(false);
        on.then(|| first[at].as_ref().and_then(|data| data.get("outputDuration")).and_then(Value::as_u64).unwrap_or(0))
    };
    out.stream_ms = running(4);
    out.record_ms = running(5);
    let view = &mut studio.view;
    view.record_paused = out.record_ms.is_some() && flag(5, "outputPaused").unwrap_or(false);
    view.replay = flag(6, "outputActive");
    view.camera = flag(7, "outputActive");
    view.scene = shown(&studio.raw_scene);
    view.scenes = studio.raw_scenes.iter().map(|name| shown(name)).collect();
    view.transitions = studio.raw_transitions.iter().map(|name| shown(name)).collect();
    view.transition = shown(&text(first[3].as_ref().and_then(|data| data.get("transitionName"))));
    view.transition_ms = first[3]
        .as_ref()
        .and_then(|data| data.get("transitionDuration"))
        .and_then(Value::as_u64)
        .and_then(|ms| u32::try_from(ms).ok());

    let scene = studio.raw_scene.clone();
    let mut requests = vec![("GetSceneItemList", json!({ "sceneName": scene }))];
    for name in &inputs {
        let name = name.clone();
        requests.push(("GetInputVolume", json!({ "inputName": name.clone() })));
        requests.push(("GetInputMute", json!({ "inputName": name })));
    }
    let second = socket.batch(requests)?;
    let items = second[0].as_ref().and_then(|data| data.get("sceneItems")).and_then(Value::as_array);
    for item in items.into_iter().flatten().rev().take(MAX_ITEMS) {
        if let Some(id) = item.get("sceneItemId").and_then(Value::as_i64) {
            view.sources.push(GadgetsObsSourceV1 {
                id,
                name: shown(&text(item.get("sourceName"))),
                visible: item.get("sceneItemEnabled").and_then(Value::as_bool).unwrap_or(false),
            });
        }
    }
    // Entradas sem áudio, como imagens, recusam a consulta de volume e ficam de fora do mixer.
    for (name, pair) in inputs.iter().zip(second[1..].chunks(2)) {
        if let [Some(volume), Some(mute)] = pair {
            studio.raw_inputs.push(name.clone());
            view.inputs.push(GadgetsObsInputV1 {
                name: shown(name),
                percent: mul_to_percent(volume.get("inputVolumeMul").and_then(Value::as_f64).unwrap_or(0.0)),
                muted: mute.get("inputMuted").and_then(Value::as_bool).unwrap_or(false),
            });
        }
    }
    Ok(out)
}

/// Nome limpo e curto para as telas.
fn shown(name: &str) -> String {
    sanitize_plain_text(name, 64)
}

/// Resposta ao desafio do OBS: a senha nunca trafega.
fn answer(password: &str, salt: &str, challenge: &str) -> String {
    let hash = |text: String| STANDARD.encode(digest(&SHA256, text.as_bytes()).as_ref());
    hash(format!("{}{challenge}", hash(format!("{password}{salt}"))))
}

/// Cliente WebSocket mínimo, só para mensagens de texto com o servidor local.
struct Socket {
    stream: TcpStream,
    /// Bytes recebidos que ainda não formam um quadro completo.
    pending: Vec<u8>,
    /// Partes de uma mensagem dividida em vários quadros.
    message: Vec<u8>,
    random: SystemRandom,
    next_id: u64,
    /// Um evento chegou enquanto outra resposta era esperada.
    event_seen: bool,
}

impl Socket {
    fn open(port: u16) -> Result<Self, &'static str> {
        let address = SocketAddr::from((Ipv4Addr::LOCALHOST, port));
        let stream = TcpStream::connect_timeout(&address, CONNECT_TIMEOUT).map_err(|_| "closed")?;
        stream.set_read_timeout(Some(READ_SLICE)).map_err(|_| "closed")?;
        stream.set_write_timeout(Some(REPLY_TIMEOUT)).map_err(|_| "closed")?;
        let _ = stream.set_nodelay(true);
        let mut socket =
            Self { stream, pending: Vec::new(), message: Vec::new(), random: SystemRandom::new(), next_id: 0, event_seen: false };
        let mut key = [0_u8; 16];
        socket.random.fill(&mut key).map_err(|_| "closed")?;
        let request = format!(
            "GET / HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: {}\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Protocol: obswebsocket.json\r\n\r\n",
            STANDARD.encode(key)
        );
        socket.stream.write_all(request.as_bytes()).map_err(|_| "closed")?;
        let deadline = Instant::now() + REPLY_TIMEOUT;
        loop {
            if let Some(end) = socket.pending.windows(4).position(|bytes| bytes == b"\r\n\r\n") {
                let accepted = socket.pending.starts_with(b"HTTP/1.1 101");
                socket.pending.drain(..end + 4);
                return if accepted { Ok(socket) } else { Err("closed") };
            }
            if socket.pending.len() > 8_192 || Instant::now() > deadline {
                return Err("closed");
            }
            socket.fill()?;
        }
    }

    /// Recebe o que houver, sem esperar mais que [`READ_SLICE`].
    fn fill(&mut self) -> Result<(), &'static str> {
        let mut chunk = [0_u8; 16_384];
        match self.stream.read(&mut chunk) {
            Ok(0) => Err("closed"),
            Ok(size) => {
                self.pending.extend_from_slice(&chunk[..size]);
                Ok(())
            }
            Err(error) if matches!(error.kind(), ErrorKind::WouldBlock | ErrorKind::TimedOut | ErrorKind::Interrupted) => Ok(()),
            Err(_) => Err("closed"),
        }
    }

    /// Retira o próximo quadro completo: tipo, último da mensagem e conteúdo.
    fn frame(&mut self) -> Result<Option<(u8, bool, Vec<u8>)>, &'static str> {
        let data = &self.pending;
        let [first, second, ..] = data[..] else {
            return Ok(None);
        };
        // Um servidor não pode mascarar quadros.
        if second & 0x80 != 0 {
            return Err("closed");
        }
        let (size, start) = match second {
            126 if data.len() < 4 => return Ok(None),
            126 => (usize::from(u16::from_be_bytes([data[2], data[3]])), 4),
            127 if data.len() < 10 => return Ok(None),
            127 => {
                let mut wide = [0_u8; 8];
                wide.copy_from_slice(&data[2..10]);
                (usize::try_from(u64::from_be_bytes(wide)).map_err(|_| "closed")?, 10)
            }
            small => (usize::from(small), 2),
        };
        if size > MAX_MESSAGE {
            return Err("closed");
        }
        if data.len() < start + size {
            return Ok(None);
        }
        let body = data[start..start + size].to_vec();
        self.pending.drain(..start + size);
        Ok(Some((first & 0x0F, first & 0x80 != 0, body)))
    }

    /// Próxima mensagem `(op, dados)`, ou `None` se nada chegou nesta espera.
    fn message(&mut self) -> Result<Option<(u64, Value)>, &'static str> {
        loop {
            let Some((kind, last, body)) = self.frame()? else {
                let before = self.pending.len();
                self.fill()?;
                if self.pending.len() == before {
                    return Ok(None);
                }
                continue;
            };
            match kind {
                0 | 1 => {
                    if self.message.len() + body.len() > MAX_MESSAGE {
                        return Err("closed");
                    }
                    self.message.extend_from_slice(&body);
                    if last {
                        let raw = std::mem::take(&mut self.message);
                        let mut root: Value = serde_json::from_slice(&raw).map_err(|_| "closed")?;
                        let op = root.get("op").and_then(Value::as_u64).ok_or("closed")?;
                        return Ok(Some((op, root.get_mut("d").map(Value::take).unwrap_or(Value::Null))));
                    }
                }
                8 => {
                    // 4009 é a recusa da senha no protocolo do OBS.
                    let code = body.get(..2).map_or(0, |code| u16::from_be_bytes([code[0], code[1]]));
                    return Err(if code == 4_009 { "auth" } else { "closed" });
                }
                9 => self.write(10, &body)?,
                _ => {}
            }
        }
    }

    /// Envia um quadro mascarado, como o protocolo exige de um cliente.
    fn write(&mut self, kind: u8, body: &[u8]) -> Result<(), &'static str> {
        let mut mask = [0_u8; 4];
        self.random.fill(&mut mask).map_err(|_| "closed")?;
        let mut out = vec![0x80 | kind];
        match body.len() {
            size @ 0..=125 => out.push(0x80 | size as u8),
            size @ 126..=65_535 => {
                out.push(0x80 | 126);
                out.extend_from_slice(&(size as u16).to_be_bytes());
            }
            size => {
                out.push(0x80 | 127);
                out.extend_from_slice(&(size as u64).to_be_bytes());
            }
        }
        out.extend_from_slice(&mask);
        out.extend(body.iter().zip(mask.iter().cycle()).map(|(byte, key)| byte ^ key));
        self.stream.write_all(&out).map_err(|_| "closed")
    }

    fn send(&mut self, op: u8, data: Value) -> Result<(), &'static str> {
        self.write(1, json!({ "op": op, "d": data }).to_string().as_bytes())
    }

    /// Espera a mensagem `op` e guarda o aviso dos eventos que chegarem antes.
    fn wait_for(&mut self, op: u64) -> Result<Value, &'static str> {
        let deadline = Instant::now() + REPLY_TIMEOUT;
        while Instant::now() < deadline {
            match self.message()? {
                Some((found, data)) if found == op => return Ok(data),
                Some((5, _)) => self.event_seen = true,
                _ => {}
            }
        }
        Err("closed")
    }

    /// Lê as mensagens disponíveis e informa se algum evento chegou.
    fn take_event(&mut self) -> Result<bool, &'static str> {
        if let Some((5, _)) = self.message()? {
            self.event_seen = true;
        }
        Ok(std::mem::take(&mut self.event_seen))
    }

    /// Envia um pedido e devolve se o OBS aceitou.
    fn request(&mut self, kind: &str, data: Value) -> Result<bool, &'static str> {
        self.next_id += 1;
        let id = self.next_id.to_string();
        self.send(6, json!({ "requestType": kind, "requestId": id.clone(), "requestData": data }))?;
        loop {
            let reply = self.wait_for(7)?;
            if reply.get("requestId").and_then(Value::as_str) == Some(id.as_str()) {
                return Ok(reply.pointer("/requestStatus/result").and_then(Value::as_bool).unwrap_or(false));
            }
        }
    }

    /// Envia vários pedidos e devolve os dados de cada um, ou `None` nos recusados.
    fn batch(&mut self, requests: Vec<(&str, Value)>) -> Result<Vec<Option<Value>>, &'static str> {
        self.next_id += 1;
        let id = self.next_id.to_string();
        let total = requests.len();
        let list: Vec<Value> =
            requests.into_iter().map(|(kind, data)| json!({ "requestType": kind, "requestData": data })).collect();
        self.send(8, json!({ "requestId": id.clone(), "requests": list }))?;
        loop {
            let mut reply = self.wait_for(9)?;
            if reply.get("requestId").and_then(Value::as_str) != Some(id.as_str()) {
                continue;
            }
            let results = reply.get_mut("results").and_then(Value::as_array_mut).ok_or("closed")?;
            let mut out: Vec<Option<Value>> = results
                .iter_mut()
                .map(|item| {
                    let done = item.pointer("/requestStatus/result").and_then(Value::as_bool).unwrap_or(false);
                    done.then(|| item.get_mut("responseData").map(Value::take).unwrap_or(Value::Null))
                })
                .collect();
            out.resize(total, None);
            return Ok(out);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_senha_vira_a_resposta_do_desafio() {
        // SHA-256 calculado à parte com a mesma receita da documentação do obs-websocket.
        assert_eq!(answer("senha", "sal", "desafio"), "ciSSFQ3aQQTnX11BzqewjmKrO9htMbnV2ikpkFYOIhU=");
    }

    #[test]
    fn o_volume_volta_ao_mesmo_lugar() {
        for percent in [0_u8, 1, 37, 50, 99, 100] {
            assert_eq!(mul_to_percent(percent_to_mul(i64::from(percent))), percent);
        }
        assert_eq!(mul_to_percent(20.0), 100);
        assert_eq!(mul_to_percent(f64::NAN), 0);
    }

    #[test]
    fn so_itens_conhecidos_viram_pedido() {
        let mut studio = Studio { raw_scenes: vec!["Jogo\u{7}".into()], ..Studio::default() };
        studio.view.scenes = vec!["Jogo".into()];
        let (kind, data, _) = request_for(&studio, "scene", "Jogo", 0, true).unwrap();
        assert_eq!(kind, "SetCurrentProgramScene");
        assert_eq!(data.get("sceneName").and_then(Value::as_str), Some("Jogo\u{7}"));
        assert_eq!(request_for(&studio, "scene", "Outra", 0, true).unwrap_err(), "obs_item_missing");
        assert_eq!(request_for(&studio, "source", "", 9, true).unwrap_err(), "obs_item_missing");
        assert_eq!(request_for(&studio, "shell", "", 0, true).unwrap_err(), "obs_action_unknown");
        assert_eq!(request_for(&studio, "stream", "", 0, false).unwrap().0, "StopStream");
    }
}
