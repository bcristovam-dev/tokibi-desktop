//! Conexão com o aplicativo do Discord deste PC pela API local (RPC sobre pipe nomeado).
//!
//! Regras de segurança:
//! - a conversa é só com o pipe local do Discord e com `discord.com`, para trocar a autorização por uma chave;
//! - a pessoa usa um aplicativo dela no portal do Discord e autoriza dentro do próprio Discord. A permissão de ler
//!   notificações só é pedida quando um cartão salvo as mostra;
//! - o segredo e a chave de renovação ficam no Cofre do Windows e nunca voltam para as telas nem para os logs;
//! - a conexão só existe enquanto um cartão salvo usa o Discord, e os comandos são fechados.

use std::io::{Read, Write};
use std::sync::mpsc::{Receiver, SyncSender, sync_channel};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};

use serde_json::{Value, json};
use tokibi_contracts::gadgets_hub::{
    GadgetsDiscordChannelV1, GadgetsDiscordMemberV1, GadgetsDiscordNoticeV1, GadgetsDiscordStateV1, GadgetsPersistedConfigV1,
};
use tokibi_core::call_cards::uses_discord;
use tokibi_core::gadgets_hub::sanitize_plain_text;
use zeroize::Zeroizing;

use crate::credential_vault::{DiscordLogin, load_discord_login, save_discord_login};
use crate::gadgets_compat::current_unix_epoch_seconds;
use crate::panel_widgets::saved_cards;

/// Endereço de retorno cadastrado no portal. Ninguém o abre: ele só precisa ser o mesmo nos dois lados.
const REDIRECT: &str = "http%3A%2F%2Flocalhost";
const REPLY_TIMEOUT: Duration = Duration::from_secs(5);
/// Tempo para a pessoa autorizar na janela do Discord.
const CONSENT_TIMEOUT: Duration = Duration::from_secs(5 * 60);
/// Pausa entre as leituras do pipe, que não pode ficar bloqueado esperando.
const POLL: Duration = Duration::from_millis(60);
const EVENT_REFRESH: Duration = Duration::from_millis(250);
const FULL_REFRESH: Duration = Duration::from_secs(20);
/// Intervalo para reler a lista de canais, que muda pouco.
const CHANNELS_REFRESH: Duration = Duration::from_secs(5 * 60);
const RETRY: Duration = Duration::from_secs(10);
const MAX_MESSAGE: usize = 4 * 1024 * 1024;
const MAX_SERVERS: usize = 20;
const MAX_CHANNELS: usize = 60;
const MAX_MEMBERS: usize = 40;
const MAX_NOTICES: usize = 10;

/// O que os cartões salvos mostram.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub(crate) struct DiscordNeeds {
    wanted: bool,
    channels: bool,
    notices: bool,
}

struct Job {
    command: &'static str,
    args: Value,
    reply: SyncSender<Result<(), &'static str>>,
}

#[derive(Default)]
struct Link {
    needs: DiscordNeeds,
    running: bool,
    /// Muda quando a pessoa salva ou esquece a conexão.
    version: u64,
    view: GadgetsDiscordStateV1,
    jobs: Option<SyncSender<Job>>,
}

static LINK: Mutex<Option<Link>> = Mutex::new(None);

fn link() -> MutexGuard<'static, Option<Link>> {
    LINK.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

fn with_link<T>(change: impl FnOnce(&mut Link) -> T) -> T {
    change(link().get_or_insert_with(Link::default))
}

/// Reúne o que os cartões salvos usam do Discord.
pub(crate) fn discord_needs(config: &GadgetsPersistedConfigV1) -> DiscordNeeds {
    let mut needs = DiscordNeeds::default();
    for card in saved_cards(config).filter(|card| uses_discord(card)) {
        let on = |key: &str| card.widget_type == "discord" && card.options.get(key).is_none_or(|value| value != "false");
        needs.wanted = true;
        needs.channels |= on("channels");
        needs.notices |= on("notifications");
    }
    needs
}

/// Devolve o último estado do Discord e mantém a conexão enquanto ela for necessária.
pub(crate) fn discord_state(needs: DiscordNeeds, on_change: impl Fn() + Send + 'static) -> GadgetsDiscordStateV1 {
    with_link(|link| {
        link.needs = needs;
        if !needs.wanted {
            return GadgetsDiscordStateV1::default();
        }
        if !link.running {
            link.view.status = "connecting".to_owned();
            link.running = std::thread::Builder::new()
                .name("tokibi-discord".to_owned())
                .spawn(move || keep_connected(&on_change))
                .is_ok();
        }
        link.view.clone()
    })
}

/// Refaz a conexão com os dados que acabaram de ser salvos.
pub(crate) fn discord_reconnect() {
    with_link(|link| link.version += 1);
}

/// Indica se a conexão está pronta para receber comandos.
pub(crate) fn discord_ready() -> bool {
    with_link(|link| link.jobs.is_some())
}

/// Confere a conexão guardada. Sem um cartão salvo, também pede a autorização, que fica guardada para depois.
///
/// # Retorno
/// `ready`, `off`, `denied`, `closed` ou `connecting`, quando um cartão salvo já cuida da conexão.
pub(crate) fn discord_test() -> &'static str {
    let (used, ready, version) = with_link(|link| (link.needs.wanted, link.jobs.is_some(), link.version));
    if ready {
        return "ready";
    }
    if used {
        // Uma recusa anterior só é refeita quando a pessoa pede.
        discord_reconnect();
        return "connecting";
    }
    let mut login = match load_discord_login() {
        Ok(Some(login)) => login,
        Ok(None) => return "off",
        Err(_) => return "vault",
    };
    // Um cartão salvo durante a espera assume a conexão, e esquecer a conta a encerra.
    let keep = || with_link(|link| !link.needs.wanted && link.version == version);
    let result = Pipe::greet(&login.client_id).and_then(|mut pipe| authenticate(&mut pipe, &mut login, false, &keep, &|| {}));
    result.map_or_else(|status| status, |_| "ready")
}

/// Executa um comando de um cartão já autorizado e espera a resposta do Discord.
///
/// # Parâmetros
/// - `action`: `discord_mute`, `discord_deafen`, `discord_leave` ou `discord_join` (entrada).
/// - `target`: canal de voz, só em `discord_join` (entrada).
/// - `on`: estado desejado ao silenciar ou ensurdecer (entrada).
pub(crate) fn discord_command(action: &str, target: &str, on: bool) -> Result<&'static str, &'static str> {
    let (jobs, listed) = with_link(|link| (link.jobs.clone(), link.view.channels.iter().any(|item| item.id == target)));
    let jobs = jobs.ok_or("discord_not_ready")?;
    let (command, args, done) = match action {
        "discord_mute" => ("SET_VOICE_SETTINGS", json!({ "mute": on }), if on { "Microfone mudo no Discord" } else { "Microfone ligado no Discord" }),
        "discord_deafen" => ("SET_VOICE_SETTINGS", json!({ "deaf": on }), if on { "Áudio do Discord desligado" } else { "Áudio do Discord ligado" }),
        "discord_leave" => ("SELECT_VOICE_CHANNEL", json!({ "channel_id": Value::Null }), "Saiu do canal de voz"),
        // `force` troca de canal. O toque neste canal é a confirmação.
        "discord_join" if listed => ("SELECT_VOICE_CHANNEL", json!({ "channel_id": target, "force": true }), "Entrando no canal"),
        "discord_join" => return Err("discord_channel_missing"),
        _ => return Err("call_action_unknown"),
    };
    let (reply, result) = sync_channel(1);
    jobs.try_send(Job { command, args, reply }).map_err(|_| "discord_no_reply")?;
    result.recv_timeout(REPLY_TIMEOUT + Duration::from_secs(1)).map_err(|_| "discord_no_reply")??;
    Ok(done)
}

/// Mantém a conexão até nenhum cartão precisar dela.
fn keep_connected(on_change: &dyn Fn()) {
    loop {
        let version = with_link(|link| link.version);
        let outcome = match load_discord_login() {
            Ok(Some(login)) => run(login, version, on_change).err().unwrap_or("closed"),
            Ok(None) => "off",
            Err(_) => "closed",
        };
        with_link(|link| {
            link.jobs = None;
            link.view = GadgetsDiscordStateV1 { status: link.view.status.clone(), ..GadgetsDiscordStateV1::default() };
        });
        // Falta só uma permissão, então a conexão recomeça sem espera.
        let again = outcome == "again";
        set_status(if again { "connecting" } else { outcome }, on_change);
        let since = Instant::now();
        // Uma recusa não se repete sozinha: a janela do Discord voltaria a aparecer sem ninguém pedir.
        let waits = |elapsed: Duration| outcome == "denied" || (!again && elapsed < RETRY);
        while waits(since.elapsed()) && still_wanted(version) {
            std::thread::sleep(Duration::from_millis(250));
        }
        let stop = with_link(|link| {
            link.running = link.needs.wanted;
            !link.needs.wanted
        });
        if stop {
            return;
        }
    }
}

fn still_wanted(version: u64) -> bool {
    with_link(|link| link.needs.wanted && link.version == version)
}

fn set_status(status: &'static str, on_change: &dyn Fn()) {
    let changed = with_link(|link| {
        let changed = link.view.status != status;
        link.view.status = status.to_owned();
        changed
    });
    if changed {
        on_change();
    }
}

/// Conecta, autoriza e atende o Discord. Só retorna quando a conexão termina.
///
/// # Retorno
/// Situação a mostrar: `closed` ou `denied`. `again` pede outra conexão na hora.
fn run(mut login: DiscordLogin, version: u64, on_change: &dyn Fn()) -> Result<(), &'static str> {
    let mut pipe = Pipe::greet(&login.client_id)?;
    set_status("connecting", on_change);

    let notices = with_link(|link| link.needs.notices);
    let scopes = authenticate(&mut pipe, &mut login, notices, &|| still_wanted(version), &|| set_status("waiting", on_change))?;
    let reads_notices = scopes.iter().any(|scope| scope == "rpc.notifications.read");
    for event in ["VOICE_SETTINGS_UPDATE", "VOICE_CHANNEL_SELECT"] {
        pipe.subscribe("SUBSCRIBE", event, json!({}))?;
    }
    if reads_notices && notices {
        pipe.subscribe("SUBSCRIBE", "NOTIFICATION_CREATE", json!({}))?;
    }

    let (sender, jobs) = sync_channel(8);
    let mut channels: Vec<GadgetsDiscordChannelV1> = Vec::new();
    let mut channels_at: Option<Instant> = None;
    let mut watched = String::new();
    let mut sender = Some(sender);
    let mut read_at: Option<Instant> = None;
    let mut stale = false;
    while still_wanted(version) {
        let needs = with_link(|link| link.needs);
        // Um cartão novo que mostra notificações precisa de outra autorização.
        if needs.notices && !notices {
            return Err("again");
        }
        stale |= run_jobs(&mut pipe, &jobs)?;
        stale |= pipe.drain()?;
        if needs.channels && channels_at.is_none_or(|at| at.elapsed() >= CHANNELS_REFRESH) {
            channels = read_channels(&mut pipe)?;
            channels_at = Some(Instant::now());
            stale = true;
        }
        if read_at.is_none_or(|at| at.elapsed() >= if stale { EVENT_REFRESH } else { FULL_REFRESH }) {
            stale = false;
            read_at = Some(Instant::now());
            let mut view = read_voice(&mut pipe)?;
            if view.channel_id != watched {
                watch_channel(&mut pipe, &mut watched, &view.channel_id)?;
            }
            view.status = "ready".to_owned();
            view.channels = if needs.channels { channels.clone() } else { Vec::new() };
            view.notices = if needs.notices { pipe.notices.clone() } else { Vec::new() };
            let changed = with_link(|link| {
                if let Some(sender) = sender.take() {
                    link.jobs = Some(sender);
                }
                let changed = link.view != view;
                link.view = view;
                changed
            });
            if changed {
                on_change();
            }
        }
        std::thread::sleep(POLL);
    }
    Ok(())
}

/// Usa a chave guardada ou pede a autorização dentro do Discord.
///
/// # Parâmetros
/// - `notices`: pede também a leitura das notificações (entrada).
/// - `keep`: enquanto devolver `true`, a espera pela pessoa continua (entrada).
/// - `waiting`: chamado quando o Discord abre a janela de autorização (entrada).
///
/// # Retorno
/// Permissões concedidas.
fn authenticate(pipe: &mut Pipe, login: &mut DiscordLogin, notices: bool, keep: &dyn Fn() -> bool, waiting: &dyn Fn()) -> Result<Vec<String>, &'static str> {
    if !login.refresh.is_empty() {
        let refresh = format!("grant_type=refresh_token&refresh_token={}", encode(&login.refresh));
        match exchange(login, &refresh) {
            Ok(access) => {
                if let Some(scopes) = pipe.identify(&access)? {
                    if !notices || scopes.iter().any(|scope| scope == "rpc.notifications.read") {
                        return Ok(scopes);
                    }
                }
            }
            // Sem internet, a chave guardada continua valendo para a próxima tentativa.
            Err("discord_unreachable") => return Err("closed"),
            Err(_) => {}
        }
    }
    waiting();
    let mut scopes = vec![Value::from("rpc"), Value::from("rpc.voice.read"), Value::from("rpc.voice.write")];
    if notices {
        scopes.push(Value::from("rpc.notifications.read"));
    }
    let args = json!({ "client_id": login.client_id.clone(), "scopes": scopes });
    let nonce = pipe.start("AUTHORIZE", args, None)?;
    let asked = Instant::now();
    let reply = loop {
        if !keep() {
            return Err("closed");
        }
        if asked.elapsed() > CONSENT_TIMEOUT {
            return Err("denied");
        }
        if let Some(reply) = pipe.poll()? {
            if text(reply.get("nonce")) == nonce {
                break reply;
            }
        }
    };
    let code = Zeroizing::new(text(reply.pointer("/data/code")));
    if code.is_empty() {
        return Err("denied");
    }
    let access = exchange(login, &format!("grant_type=authorization_code&code={}&redirect_uri={REDIRECT}", encode(&code)))
        .map_err(|error| if error == "discord_unreachable" { "closed" } else { "denied" })?;
    pipe.identify(&access)?.ok_or("denied")
}

/// Troca o código ou a chave de renovação por uma chave de acesso e guarda a renovação nova.
fn exchange(login: &mut DiscordLogin, grant: &str) -> Result<Zeroizing<String>, &'static str> {
    let body = Zeroizing::new(format!("{grant}&client_id={}&client_secret={}", encode(&login.client_id), encode(&login.secret)));
    let raw = Zeroizing::new(crate::weather_engine::https_post_form("discord.com", "/api/oauth2/token", &body, 16_384).map_err(|error| {
        if error == "weather_http_status_rejected" { "discord_rejected" } else { "discord_unreachable" }
    })?);
    let reply: Value = serde_json::from_slice(&raw).map_err(|_| "discord_rejected")?;
    let access = Zeroizing::new(text(reply.get("access_token")));
    let refresh = Zeroizing::new(text(reply.get("refresh_token")));
    if access.is_empty() || refresh.is_empty() {
        return Err("discord_rejected");
    }
    login.refresh = refresh;
    save_discord_login(Some(login))?;
    Ok(access)
}

/// Codifica um valor para o corpo do formulário.
fn encode(value: &str) -> String {
    value.bytes().fold(String::with_capacity(value.len()), |mut out, byte| {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.') {
            out.push(char::from(byte));
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
        out
    })
}

/// Troca os eventos assinados quando a pessoa muda de canal de voz.
fn watch_channel(pipe: &mut Pipe, watched: &mut String, next: &str) -> Result<(), &'static str> {
    for (command, channel) in [("UNSUBSCRIBE", watched.clone()), ("SUBSCRIBE", next.to_owned())] {
        if channel.is_empty() {
            continue;
        }
        for event in ["VOICE_STATE_CREATE", "VOICE_STATE_UPDATE", "VOICE_STATE_DELETE"] {
            pipe.subscribe(command, event, json!({ "channel_id": channel.clone() }))?;
        }
    }
    next.clone_into(watched);
    Ok(())
}

/// Lê o microfone, o áudio e o canal de voz atual.
fn read_voice(pipe: &mut Pipe) -> Result<GadgetsDiscordStateV1, &'static str> {
    let flag = |value: Option<&Value>| value.and_then(Value::as_bool).unwrap_or(false);
    let mut view = GadgetsDiscordStateV1::default();
    if let Some(settings) = pipe.request("GET_VOICE_SETTINGS", json!({}))? {
        view.deafened = flag(settings.get("deaf"));
        // Quem está sem áudio também está sem microfone.
        view.muted = flag(settings.get("mute")) || view.deafened;
    }
    let Some(channel) = pipe.request("GET_SELECTED_VOICE_CHANNEL", json!({}))?.filter(|channel| !channel.is_null()) else {
        return Ok(view);
    };
    view.channel_id = snowflake(channel.get("id"));
    view.channel = shown(&text(channel.get("name")), 64);
    if view.channel.is_empty() {
        view.channel = "Chamada".to_owned();
    }
    let server = snowflake(channel.get("guild_id"));
    if !server.is_empty() {
        view.server = pipe.server_name(&server)?;
    }
    let people = channel.get("voice_states").and_then(Value::as_array);
    for person in people.into_iter().flatten().take(MAX_MEMBERS) {
        let state = |key: &str| flag(person.pointer(&format!("/voice_state/{key}")));
        let name = [person.get("nick"), person.pointer("/user/global_name"), person.pointer("/user/username")]
            .into_iter()
            .map(|name| shown(&text(name), 32))
            .find(|name| !name.is_empty());
        let deafened = state("self_deaf") || state("deaf");
        view.members.push(GadgetsDiscordMemberV1 {
            name: name.unwrap_or_else(|| "Sem nome".to_owned()),
            muted: deafened || state("self_mute") || state("mute"),
            deafened,
        });
    }
    Ok(view)
}

/// Lista os canais de voz dos servidores da pessoa.
fn read_channels(pipe: &mut Pipe) -> Result<Vec<GadgetsDiscordChannelV1>, &'static str> {
    let mut out = Vec::new();
    let servers = pipe.request("GET_GUILDS", json!({}))?;
    let servers = servers.as_ref().and_then(|data| data.get("guilds")).and_then(Value::as_array).cloned().unwrap_or_default();
    for server in servers.iter().take(MAX_SERVERS) {
        let id = snowflake(server.get("id"));
        let name = shown(&text(server.get("name")), 40);
        let list = pipe.request("GET_CHANNELS", json!({ "guild_id": id.clone() }))?;
        let list = list.as_ref().and_then(|data| data.get("channels")).and_then(Value::as_array);
        for channel in list.into_iter().flatten() {
            let channel_id = snowflake(channel.get("id"));
            // 2 é o canal de voz de um servidor.
            if channel.get("type").and_then(Value::as_u64) != Some(2) || channel_id.is_empty() || out.len() >= MAX_CHANNELS {
                continue;
            }
            out.push(GadgetsDiscordChannelV1 { id: channel_id, name: shown(&text(channel.get("name")), 40), server: name.clone() });
        }
    }
    Ok(out)
}

/// Atende os comandos na fila.
///
/// # Retorno
/// `true` quando algum foi executado.
fn run_jobs(pipe: &mut Pipe, jobs: &Receiver<Job>) -> Result<bool, &'static str> {
    let mut any = false;
    while let Ok(job) = jobs.try_recv() {
        any = true;
        let result = pipe.request(job.command, job.args);
        let _ = job.reply.try_send(match &result {
            Ok(Some(_)) => Ok(()),
            Ok(None) => Err("discord_refused"),
            Err(_) => Err("discord_no_reply"),
        });
        result?;
    }
    Ok(any)
}

fn text(value: Option<&Value>) -> String {
    value.and_then(Value::as_str).unwrap_or("").to_owned()
}

/// Nome limpo e curto para as telas.
fn shown(name: &str, max: usize) -> String {
    sanitize_plain_text(name, max)
}

/// Código do Discord, só com dígitos.
fn snowflake(value: Option<&Value>) -> String {
    text(value).chars().take(24).filter(char::is_ascii_digit).collect()
}

/// Canal com o Discord. Cada mensagem tem o tipo, o tamanho e um texto JSON.
struct Pipe {
    stream: Stream,
    pending: Vec<u8>,
    next_id: u64,
    /// Um evento que muda o estado chegou.
    event_seen: bool,
    notices: Vec<GadgetsDiscordNoticeV1>,
    /// Último servidor consultado e seu nome.
    server: (String, String),
}

impl Pipe {
    fn open() -> Result<Self, &'static str> {
        let stream = (0..10).find_map(open_stream).ok_or("closed")?;
        Ok(Self { stream, pending: Vec::new(), next_id: 0, event_seen: false, notices: Vec::new(), server: Default::default() })
    }

    /// Abre a conexão e apresenta o aplicativo da pessoa.
    fn greet(client_id: &str) -> Result<Self, &'static str> {
        let mut pipe = Self::open()?;
        pipe.send(0, &json!({ "v": 1, "client_id": client_id }))?;
        let deadline = Instant::now() + REPLY_TIMEOUT;
        while text(pipe.next(deadline)?.get("evt")) != "READY" {}
        Ok(pipe)
    }

    fn send(&mut self, op: u32, data: &Value) -> Result<(), &'static str> {
        let body = data.to_string();
        let size = u32::try_from(body.len()).map_err(|_| "closed")?;
        let mut out = Vec::with_capacity(body.len() + 8);
        out.extend_from_slice(&op.to_le_bytes());
        out.extend_from_slice(&size.to_le_bytes());
        out.extend_from_slice(body.as_bytes());
        self.stream.write_all(&out).map_err(|_| "closed")
    }

    /// Próxima mensagem já recebida, ou `None` depois de uma pausa curta. Eventos são guardados e não aparecem aqui.
    fn poll(&mut self) -> Result<Option<Value>, &'static str> {
        let size = waiting(&self.stream).ok_or("closed")?;
        if size > 0 {
            let mut chunk = vec![0_u8; size.min(65_536)];
            let read = self.stream.read(&mut chunk).map_err(|_| "closed")?;
            if read == 0 {
                return Err("closed");
            }
            self.pending.extend_from_slice(&chunk[..read]);
        }
        let head = |at: usize| self.pending.get(at..at + 4).map(|raw| u32::from_le_bytes([raw[0], raw[1], raw[2], raw[3]]));
        let (Some(op), Some(length)) = (head(0), head(4)) else {
            std::thread::sleep(Duration::from_millis(10));
            return Ok(None);
        };
        let length = usize::try_from(length).ok().filter(|length| *length <= MAX_MESSAGE).ok_or("closed")?;
        if self.pending.len() < length + 8 {
            if size == 0 {
                std::thread::sleep(Duration::from_millis(10));
            }
            return Ok(None);
        }
        let message: Value = serde_json::from_slice(&self.pending[8..length + 8]).map_err(|_| "closed")?;
        self.pending.drain(..length + 8);
        match op {
            1 => {}
            // 4000 é o Client ID que o Discord não reconhece.
            2 => return Err(if message.get("code").and_then(Value::as_u64) == Some(4_000) { "denied" } else { "closed" }),
            3 => {
                self.send(4, &message)?;
                return Ok(None);
            }
            _ => return Ok(None),
        }
        if text(message.get("cmd")) == "DISPATCH" && text(message.get("evt")) != "READY" {
            self.keep_event(&message);
            return Ok(None);
        }
        Ok(Some(message))
    }

    fn keep_event(&mut self, message: &Value) {
        self.event_seen = true;
        if text(message.get("evt")) != "NOTIFICATION_CREATE" {
            return;
        }
        let part = |key: &str, max: usize| shown(&text(message.pointer(&format!("/data/{key}"))), max);
        self.notices.insert(0, GadgetsDiscordNoticeV1 { title: part("title", 48), text: part("body", 140), epoch: current_unix_epoch_seconds() });
        self.notices.truncate(MAX_NOTICES);
    }

    fn next(&mut self, deadline: Instant) -> Result<Value, &'static str> {
        while Instant::now() < deadline {
            if let Some(message) = self.poll()? {
                return Ok(message);
            }
        }
        Err("closed")
    }

    /// Lê o que já chegou e informa se algum evento muda o estado.
    fn drain(&mut self) -> Result<bool, &'static str> {
        while waiting(&self.stream).ok_or("closed")? > 0 || self.pending.len() >= 8 {
            let before = self.pending.len();
            self.poll()?;
            if self.pending.len() == before {
                break;
            }
        }
        Ok(std::mem::take(&mut self.event_seen))
    }

    /// Envia um pedido sem esperar e devolve o código da resposta.
    fn start(&mut self, command: &str, args: Value, event: Option<&str>) -> Result<String, &'static str> {
        self.next_id += 1;
        let nonce = format!("tokibi-{}", self.next_id);
        let mut message = json!({ "cmd": command, "args": args, "nonce": nonce.clone() });
        if let Some(event) = event {
            message["evt"] = Value::from(event);
        }
        self.send(1, &message)?;
        Ok(nonce)
    }

    fn answer(&mut self, nonce: &str) -> Result<Option<Value>, &'static str> {
        let deadline = Instant::now() + REPLY_TIMEOUT;
        loop {
            let mut message = self.next(deadline)?;
            if text(message.get("nonce")) == nonce {
                let refused = text(message.get("evt")) == "ERROR";
                return Ok(if refused { None } else { Some(message.get_mut("data").map(Value::take).unwrap_or(Value::Null)) });
            }
        }
    }

    /// Envia um pedido e espera a resposta. `None` quando o Discord recusou.
    fn request(&mut self, command: &str, args: Value) -> Result<Option<Value>, &'static str> {
        let nonce = self.start(command, args, None)?;
        self.answer(&nonce)
    }

    fn subscribe(&mut self, command: &str, event: &str, args: Value) -> Result<(), &'static str> {
        let nonce = self.start(command, args, Some(event))?;
        self.answer(&nonce).map(|_| ())
    }

    /// Apresenta a chave de acesso.
    ///
    /// # Retorno
    /// Permissões concedidas, ou `None` se a chave foi recusada.
    fn identify(&mut self, access: &str) -> Result<Option<Vec<String>>, &'static str> {
        let reply = self.request("AUTHENTICATE", json!({ "access_token": access }))?;
        Ok(reply.map(|data| data.get("scopes").and_then(Value::as_array).into_iter().flatten().map(|scope| text(Some(scope))).collect()))
    }

    fn server_name(&mut self, id: &str) -> Result<String, &'static str> {
        if self.server.0 != id {
            let data = self.request("GET_GUILD", json!({ "guild_id": id }))?;
            self.server = (id.to_owned(), shown(&text(data.as_ref().and_then(|data| data.get("name"))), 40));
        }
        Ok(self.server.1.clone())
    }
}

#[cfg(windows)]
type Stream = std::fs::File;

/// Abre o pipe número `index`. O Discord usa o primeiro livre.
#[cfg(windows)]
fn open_stream(index: u32) -> Option<Stream> {
    use std::os::windows::fs::OpenOptionsExt as _;
    /// Impede que o programa do outro lado do pipe use a identidade do Tokibi.
    const SECURITY_IDENTIFICATION: u32 = 0x0001_0000;
    std::fs::OpenOptions::new().read(true).write(true).security_qos_flags(SECURITY_IDENTIFICATION).open(format!(r"\\.\pipe\discord-ipc-{index}")).ok()
}

/// Bytes prontos para leitura, ou `None` se o Discord fechou o pipe. A leitura direta travaria a escrita.
#[cfg(windows)]
fn waiting(stream: &Stream) -> Option<usize> {
    use std::os::windows::io::AsRawHandle as _;
    let mut size = 0_u32;
    // SAFETY: identificador válido enquanto `stream` existir; só o contador local é escrito.
    let open = unsafe {
        windows_sys::Win32::System::Pipes::PeekNamedPipe(
            stream.as_raw_handle(),
            std::ptr::null_mut(),
            0,
            std::ptr::null_mut(),
            &mut size,
            std::ptr::null_mut(),
        )
    };
    (open != 0).then_some(size as usize)
}

/// Fora do Windows, usado só nos testes.
#[cfg(not(windows))]
type Stream = std::os::unix::net::UnixStream;

#[cfg(not(windows))]
fn open_stream(index: u32) -> Option<Stream> {
    std::os::unix::net::UnixStream::connect(format!("/tmp/discord-ipc-{index}")).ok()
}

#[cfg(not(windows))]
fn waiting(stream: &Stream) -> Option<usize> {
    use std::os::fd::AsRawFd as _;
    unsafe extern "C" {
        fn recv(fd: i32, buf: *mut u8, len: usize, flags: i32) -> isize;
    }
    let mut chunk = [0_u8; 65_536];
    // MSG_PEEK | MSG_DONTWAIT.
    // SAFETY: descritor válido e buffer local do tamanho informado.
    match unsafe { recv(stream.as_raw_fd(), chunk.as_mut_ptr(), chunk.len(), 2 | 0x40) } {
        0 => None,
        size => Some(usize::try_from(size).unwrap_or(0)),
    }
}
