//! Servidor Plex da pessoa: o que cada player toca, a fila e as playlists.
//!
//! Regras de segurança:
//! - a pessoa entra na conta pela página do Plex, no navegador. O Tokibi nunca vê a senha;
//! - a chave do servidor fica no Cofre do Windows e só é enviada a ele. Sem cifra, o servidor precisa ser da rede local;
//! - um player recebe uma chave temporária, e não a da conta;
//! - a conta só é consultada com um cartão salvo, e os comandos são fechados.

use std::collections::HashMap;
use std::sync::atomic::{AtomicU32, AtomicU64, Ordering};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};

use serde_json::Value;
use tokibi_contracts::gadgets_hub::{
    GadgetsPersistedConfigV1, GadgetsPlexPlayerV1, GadgetsPlexPlaylistV1, GadgetsPlexStateV1, GadgetsTrackV1, GadgetsWidgetPlacementV1,
};
use tokibi_core::device_cards::{DeviceUrl, device_url};
use tokibi_core::gadgets_hub::sanitize_plain_text;
use tokibi_core::music_cards::{card_player, valid_plex_id};
use zeroize::Zeroizing;

use crate::credential_vault::{load_plex_login, save_plex_login};
use crate::lan_http::lan_request;
use crate::panel_widgets::saved_cards;
use crate::browser_login::encode;
use crate::weather_engine::https_request;

const REFRESH: Duration = Duration::from_secs(5);
const RETRY: Duration = Duration::from_secs(30);
const PLAYLISTS: Duration = Duration::from_secs(5 * 60);
const MAX_BODY: usize = 8 * 1024 * 1024;
const MAX_PLAYERS: usize = 8;
const MAX_TRACKS: usize = 30;
const MAX_PLAYLISTS: usize = 60;
/// Tempo para a pessoa entrar na conta pelo navegador.
const LOGIN: Duration = Duration::from_secs(5 * 60);

/// Conexão guardada no Cofre.
#[derive(Clone)]
pub(crate) struct PlexLogin {
    pub url: String,
    /// Código do servidor.
    pub machine: String,
    pub name: String,
    /// Código com que este Tokibi se apresenta ao Plex.
    pub client: String,
    pub token: Zeroizing<String>,
}

/// O que os cartões salvos usam.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub(crate) struct PlexNeeds {
    players: bool,
    playlists: bool,
}

#[derive(Default)]
struct Store {
    at: Option<Instant>,
    lists_at: Option<Instant>,
    loading: bool,
    view: GadgetsPlexStateV1,
    /// `music` ou `video`, conforme o que cada player toca.
    kinds: HashMap<String, String>,
}

static STORE: Mutex<Option<Store>> = Mutex::new(None);
static COMMAND: AtomicU32 = AtomicU32::new(1);
/// Entrada na conta mais nova. Uma anterior desiste quando este número muda.
static ATTEMPT: AtomicU64 = AtomicU64::new(0);

fn store() -> MutexGuard<'static, Option<Store>> {
    STORE.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

fn with_store<T>(change: impl FnOnce(&mut Store) -> T) -> T {
    change(store().get_or_insert_with(Store::default))
}

pub(crate) fn plex_needs(config: &GadgetsPersistedConfigV1) -> PlexNeeds {
    let mut needs = PlexNeeds::default();
    for card in saved_cards(config) {
        needs.players |= matches!(card.widget_type.as_str(), "plex-queue" | "plex-playlists");
        needs.playlists |= card.widget_type == "plex-playlists";
    }
    needs
}

/// Devolve a última leitura e atualiza em segundo plano a que venceu.
///
/// # Parâmetros
/// - `on_change`: chamado quando a leitura traz uma mudança (entrada).
pub(crate) fn plex_state(needs: PlexNeeds, on_change: impl Fn() + Send + 'static) -> GadgetsPlexStateV1 {
    let (view, due, lists) = with_store(|store| {
        if !needs.players {
            *store = Store { loading: store.loading, ..Store::default() };
            return (GadgetsPlexStateV1::default(), false, false);
        }
        let ready = store.view.status == "ready";
        let due = !store.loading && store.at.is_none_or(|at| at.elapsed() >= if ready { REFRESH } else { RETRY });
        let lists = needs.playlists && (!ready || store.lists_at.is_none_or(|at| at.elapsed() >= PLAYLISTS));
        store.loading |= due;
        let mut view = store.view.clone();
        if view.status.is_empty() {
            view.status = "loading".to_owned();
        }
        (view, due, lists)
    });
    if due {
        refresh(lists, Duration::ZERO, on_change);
    }
    view
}

fn refresh(lists: bool, delay: Duration, on_change: impl Fn() + Send + 'static) {
    let work = move || {
        std::thread::sleep(delay);
        let result = read(lists);
        let changed = with_store(|store| {
            store.loading = false;
            store.at = Some(Instant::now());
            let mut next = GadgetsPlexStateV1::default();
            match result {
                Ok((server, players, kinds, playlists)) => {
                    next.status = "ready".to_owned();
                    next.server = server;
                    next.players = players;
                    store.kinds = kinds;
                    next.playlists = match playlists {
                        Some(playlists) => {
                            store.lists_at = store.at;
                            playlists
                        }
                        None => std::mem::take(&mut store.view.playlists),
                    };
                    // A lista antiga saiu da leitura anterior; a comparação abaixo precisa das duas iguais.
                    store.view.playlists.clone_from(&next.playlists);
                }
                Err(status) => next.status = status.to_owned(),
            }
            let changed = store.view != next || lists;
            store.view = next;
            changed
        });
        if changed {
            on_change();
        }
    };
    if std::thread::Builder::new().name("tokibi-plex".to_owned()).spawn(work).is_err() {
        with_store(|store| store.loading = false);
    }
}

/// Servidor conectado e o endereço dele.
struct Server {
    login: PlexLogin,
    url: DeviceUrl,
}

impl Server {
    fn load() -> Result<Self, &'static str> {
        let login = load_plex_login().map_err(|_| "error")?.ok_or("off")?;
        let url = device_url(&login.url, &["http", "https"]).ok_or("off")?;
        Ok(Self { login, url })
    }

    /// Chama o servidor. `player` encaminha o pedido a um player ligado a ele.
    fn call(&self, method: &str, path: &str, player: Option<&str>) -> Result<Vec<u8>, &'static str> {
        let mut headers = Zeroizing::new(identity(&self.login.client));
        headers.push_str("\r\nX-Plex-Token: ");
        headers.push_str(&self.login.token);
        if let Some(player) = player {
            headers.push_str("\r\nX-Plex-Target-Client-Identifier: ");
            headers.push_str(player);
        }
        let body = (method == "POST").then_some(&b""[..]);
        let reply = lan_request(&self.url, path, &headers, body, MAX_BODY, |_, _| None).map_err(|_| "error")?;
        match reply.status {
            200..=299 => Ok(reply.body),
            401 | 403 => Err("auth"),
            _ => Err("error"),
        }
    }

    fn json(&self, method: &str, path: &str) -> Result<Value, &'static str> {
        let root: Value = serde_json::from_slice(&self.call(method, path, None)?).map_err(|_| "error")?;
        root.get("MediaContainer").cloned().ok_or("error")
    }

    /// Envia um comando a um player pelo servidor.
    fn player(&self, player: &str, command: &str) -> Result<Vec<u8>, &'static str> {
        let id = COMMAND.fetch_add(1, Ordering::Relaxed);
        self.call("GET", &format!("/player/{command}&commandID={id}"), Some(player))
    }
}

/// Cabeçalhos que identificam o Tokibi.
fn identity(client: &str) -> String {
    format!("Accept: application/json\r\nX-Plex-Product: Tokibi\r\nX-Plex-Platform: Windows\r\nX-Plex-Device-Name: Tokibi\r\nX-Plex-Client-Identifier: {client}")
}

fn text(item: &Value, key: &str, max: usize) -> String {
    sanitize_plain_text(item.get(key).and_then(Value::as_str).unwrap_or(""), max)
}

/// Número que o Plex envia como texto ou como número.
fn number(item: &Value, key: &str) -> String {
    let value = item.get(key);
    let id = value.and_then(Value::as_str).map(str::to_owned).or_else(|| value.and_then(Value::as_u64).map(|id| id.to_string()));
    id.filter(|id| valid_plex_id(id)).unwrap_or_default()
}

fn list<'a>(root: &'a Value, key: &str) -> &'a [Value] {
    root.get(key).and_then(Value::as_array).map(Vec::as_slice).unwrap_or_default()
}

fn valid_machine(id: &str) -> bool {
    (4..=80).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.'))
}

fn parse_track(item: &Value) -> GadgetsTrackV1 {
    // Em coletâneas, `originalTitle` traz o artista da faixa.
    let artist = Some(text(item, "originalTitle", 60)).filter(|name| !name.is_empty()).unwrap_or_else(|| text(item, "grandparentTitle", 60));
    GadgetsTrackV1 { id: number(item, "ratingKey"), title: text(item, "title", 80), artist }
}

type Reading = (String, Vec<GadgetsPlexPlayerV1>, HashMap<String, String>, Option<Vec<GadgetsPlexPlaylistV1>>);

/// Confere o servidor guardado, sem depender de um cartão salvo.
///
/// # Retorno
/// Nome do servidor, ou `off`, `auth` ou `error`.
pub(crate) fn plex_test() -> Result<String, &'static str> {
    read(false).map(|(server, ..)| server)
}

fn read(lists: bool) -> Result<Reading, &'static str> {
    let server = Server::load()?;
    let sessions = server.json("GET", "/status/sessions")?;
    // Sem a lista de players controláveis, ainda dá para mostrar o que toca.
    let clients = server.json("GET", "/clients").unwrap_or(Value::Null);
    let mut players: Vec<GadgetsPlexPlayerV1> = Vec::new();
    let mut kinds = HashMap::new();
    for item in list(&clients, "Server") {
        let id = text(item, "machineIdentifier", 80);
        let name = text(item, "name", 40);
        if valid_machine(&id) && !name.is_empty() && players.len() < MAX_PLAYERS && text(item, "protocolCapabilities", 200).contains("playback") {
            players.push(GadgetsPlexPlayerV1 { id, name, remote: true, ..GadgetsPlexPlayerV1::default() });
        }
    }
    for item in list(&sessions, "Metadata") {
        let Some(player) = item.get("Player") else { continue };
        let id = text(player, "machineIdentifier", 80);
        let kind = if text(item, "type", 20) == "track" { "music" } else { "video" };
        let playing = text(player, "state", 20) == "playing";
        let at = players.iter().position(|known| known.id == id).or_else(|| {
            let name = text(player, "title", 40);
            (valid_machine(&id) && !name.is_empty() && players.len() < MAX_PLAYERS).then(|| {
                players.push(GadgetsPlexPlayerV1 { id: id.clone(), name, ..GadgetsPlexPlayerV1::default() });
                players.len() - 1
            })
        });
        if let Some(at) = at {
            players[at].playing = playing;
            players[at].tracks = vec![parse_track(item)];
            kinds.insert(id, kind.to_owned());
        }
    }
    for player in players.iter_mut().filter(|player| player.remote && !player.tracks.is_empty()) {
        if let Some((tracks, position)) = read_queue(&server, &player.id) {
            player.tracks = tracks;
            player.position = position;
        }
    }
    let playlists = if lists { Some(parse_playlists(&server.json("GET", "/playlists")?)) } else { None };
    Ok((server.login.name.clone(), players, kinds, playlists))
}

/// Fila do player e a posição da faixa atual.
fn read_queue(server: &Server, player: &str) -> Option<(Vec<GadgetsTrackV1>, usize)> {
    let timeline = server.player(player, "timeline/poll?wait=0").ok()?;
    let id = queue_id(&String::from_utf8_lossy(&timeline))?;
    let queue = server.json("GET", &format!("/playQueues/{id}?own=1&window={MAX_TRACKS}")).ok()?;
    let items = list(&queue, "Metadata");
    let selected = number(&queue, "playQueueSelectedItemID");
    let now = items.iter().position(|item| number(item, "playQueueItemID") == selected).unwrap_or(0);
    // As faixas anteriores servem só para voltar, e poucas bastam.
    let first = now.saturating_sub(5);
    let tracks: Vec<GadgetsTrackV1> = items.iter().skip(first).take(MAX_TRACKS).map(parse_track).collect();
    (!tracks.is_empty()).then_some((tracks, now - first))
}

/// Código da fila no trecho que está tocando ou pausado. Os players respondem em XML.
fn queue_id(xml: &str) -> Option<String> {
    xml.split("<Timeline ").skip(1).find_map(|part| {
        let part = part.split('>').next()?;
        let field = |key: &str| part.split_once(&format!("{key}=\"")).and_then(|(_, rest)| rest.split('"').next());
        matches!(field(" state").or_else(|| part.strip_prefix("state=\"")?.split('"').next())?, "playing" | "paused" | "buffering")
            .then(|| field("playQueueID").filter(|id| valid_plex_id(id)).map(str::to_owned))
            .flatten()
    })
}

fn parse_playlists(root: &Value) -> Vec<GadgetsPlexPlaylistV1> {
    let items = list(root, "Metadata").iter().filter_map(|item| {
        let (id, kind) = (number(item, "ratingKey"), text(item, "playlistType", 12));
        let playlist = GadgetsPlexPlaylistV1 { id, title: text(item, "title", 60), items: item.get("leafCount").and_then(Value::as_u64).unwrap_or(0) as u32, kind };
        (!playlist.id.is_empty() && !playlist.title.is_empty() && matches!(playlist.kind.as_str(), "audio" | "video")).then_some(playlist)
    });
    items.take(MAX_PLAYLISTS).collect()
}

/// Toca uma faixa da fila ou uma playlist no player seguido pelo cartão.
///
/// # Parâmetros
/// - `target`: número do item, já conferido com a permissão do cartão (entrada).
pub(crate) fn plex_command(card: &GadgetsWidgetPlacementV1, action: &str, target: &str, on_change: impl Fn() + Send + 'static) -> Result<&'static str, &'static str> {
    let (view, kinds) = with_store(|store| (store.view.clone(), store.kinds.clone()));
    let done = if action == "plex_play" {
        let player = card_player(card, &view.players).ok_or("plex_no_player")?;
        if !player.tracks.iter().any(|track| track.id == target) {
            return Err("plex_item_missing");
        }
        if !player.remote {
            return Err("plex_player_closed");
        }
        let kind = kinds.get(&player.id).map_or("music", String::as_str);
        let server = Server::load().map_err(command_error)?;
        server.player(&player.id, &format!("playback/skipTo?type={kind}&key=%2Flibrary%2Fmetadata%2F{target}")).map_err(command_error)?;
        "Tocando no Plex"
    } else {
        let playlist = view.playlists.iter().find(|item| item.id == target).ok_or("plex_item_missing")?;
        let remote: Vec<GadgetsPlexPlayerV1> = view.players.iter().filter(|player| player.remote).cloned().collect();
        let player = card_player(card, &remote).ok_or("plex_no_player")?;
        play_playlist(&Server::load().map_err(command_error)?, playlist, &player.id).map_err(command_error)?;
        "Playlist enviada ao player"
    };
    let start = with_store(|store| {
        let start = !store.loading;
        store.loading = true;
        start
    });
    if start {
        refresh(false, Duration::from_millis(1_200), on_change);
    }
    Ok(done)
}

fn command_error(status: &'static str) -> &'static str {
    match status {
        "off" | "auth" => "plex_auth",
        _ => "plex_failed",
    }
}

fn play_playlist(server: &Server, playlist: &GadgetsPlexPlaylistV1, player: &str) -> Result<(), &'static str> {
    let queue = server.json("POST", &format!("/playQueues?type={}&playlistID={}&shuffle=0&repeat=0&continuous=0&own=1", playlist.kind, playlist.id))?;
    let id = Some(number(&queue, "playQueueID")).filter(|id| !id.is_empty()).ok_or("error")?;
    let selected = number(&queue, "playQueueSelectedItemID");
    let items = list(&queue, "Metadata");
    let first = items.iter().find(|item| number(item, "playQueueItemID") == selected).or(items.first()).ok_or("error")?;
    let key = Some(number(first, "ratingKey")).filter(|key| !key.is_empty()).ok_or("error")?;
    // O player recebe uma chave temporária, e não a da conta.
    let token = server.json("GET", "/security/token?type=delegation&scope=all")?;
    let token = Zeroizing::new(token.get("token").and_then(Value::as_str).ok_or("error")?.to_owned());
    let command = Zeroizing::new(format!(
        "playback/playMedia?providerIdentifier=com.plexapp.plugins.library&machineIdentifier={}&protocol={}&address={}&port={}&offset=0&type={}&key=%2Flibrary%2Fmetadata%2F{key}&containerKey=%2FplayQueues%2F{id}%3Fwindow%3D100%26own%3D1&token={}",
        encode(&server.login.machine), server.url.scheme, encode(&server.url.host), server.url.port, if playlist.kind == "audio" { "music" } else { "video" }, encode(&token)
    ));
    server.player(player, &command).map(drop)
}

/// Esquece o servidor e cancela uma entrada em andamento.
pub(crate) fn disconnect_plex() -> Result<(), &'static str> {
    ATTEMPT.fetch_add(1, Ordering::SeqCst);
    save_plex_login(None)?;
    with_store(|store| *store = Store { loading: store.loading, ..Store::default() });
    Ok(())
}

/// Abre a página do Plex no navegador e espera a pessoa entrar, em segundo plano.
///
/// # Parâmetros
/// - `client`: código novo com que o Tokibi se apresenta (entrada).
/// - `open`: abre o endereço no navegador do Windows (entrada).
/// - `on_change`: chamado quando o servidor é conectado (entrada).
pub(crate) fn connect_plex(client: String, open: impl Fn(&str) -> Result<(), &'static str>, on_change: impl Fn() + Send + 'static) -> Result<(), &'static str> {
    let headers = identity(&client);
    let pin = cloud("POST", "plex.tv", "/api/v2/pins?strong=true", &headers).map_err(|_| "plex_connect_failed")?;
    let id = Some(number(&pin, "id")).filter(|id| !id.is_empty()).ok_or("plex_connect_failed")?;
    let code = pin.get("code").and_then(Value::as_str).filter(|code| (4..=64).contains(&code.len()) && code.bytes().all(|b| b.is_ascii_alphanumeric()));
    let attempt = ATTEMPT.fetch_add(1, Ordering::SeqCst) + 1;
    open(&format!("https://app.plex.tv/auth#?clientID={client}&code={}&context%5Bdevice%5D%5Bproduct%5D=Tokibi", code.ok_or("plex_connect_failed")?))?;
    let work = move || {
        let started = Instant::now();
        let token = loop {
            std::thread::sleep(Duration::from_secs(2));
            if started.elapsed() > LOGIN || ATTEMPT.load(Ordering::SeqCst) != attempt {
                return;
            }
            let Ok(pin) = cloud("GET", "plex.tv", &format!("/api/v2/pins/{id}"), &headers) else { continue };
            if let Some(token) = pin.get("authToken").and_then(Value::as_str).filter(|token| valid_token(token)) {
                break Zeroizing::new(token.to_owned());
            }
        };
        let account = Zeroizing::new(format!("{headers}\r\nX-Plex-Token: {}", token.as_str()));
        let Ok(resources) = cloud("GET", "clients.plex.tv", "/api/v2/resources?includeHttps=1", &account) else { return };
        let Some(login) = choose_server(&resources, &client) else { return };
        if ATTEMPT.load(Ordering::SeqCst) == attempt && save_plex_login(Some(&login)).is_ok() {
            with_store(|store| *store = Store { loading: store.loading, ..Store::default() });
            on_change();
        }
    };
    std::thread::Builder::new().name("tokibi-plex-login".to_owned()).spawn(work).map(drop).map_err(|_| "plex_connect_failed")
}

fn valid_token(token: &str) -> bool {
    (8..=1_200).contains(&token.len()) && token.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.'))
}

/// Chama o serviço de contas do Plex.
fn cloud(method: &str, host: &str, path: &str, headers: &str) -> Result<Value, &'static str> {
    let body = (method == "POST").then_some(&b""[..]);
    let (status, body) = https_request(method, host, 443, path, headers, body, MAX_BODY, false)?;
    if (200..300).contains(&status) { serde_json::from_slice(&body).map_err(|_| "error") } else { Err("error") }
}

/// Primeiro servidor que responde, com preferência para os da própria pessoa e para a rede local.
fn choose_server(resources: &Value, client: &str) -> Option<PlexLogin> {
    let flag = |item: &Value, key: &str| item.get(key).and_then(Value::as_bool).unwrap_or(false);
    let list_of = |root: &Value| root.as_array().cloned().unwrap_or_default();
    let mut servers: Vec<Value> = list_of(resources).into_iter().filter(|item| text(item, "provides", 80).split(',').any(|kind| kind == "server")).collect();
    servers.sort_by_key(|item| !flag(item, "owned"));
    for server in &servers {
        let machine = text(server, "clientIdentifier", 80);
        let Some(token) = server.get("accessToken").and_then(Value::as_str).filter(|token| valid_token(token) && valid_machine(&machine)) else { continue };
        let mut links: Vec<Value> = server.get("connections").map(list_of).unwrap_or_default();
        links.sort_by_key(|link| (flag(link, "relay"), !flag(link, "local")));
        let secure = links.iter().filter_map(|link| link.get("uri")?.as_str().map(str::to_owned));
        // Alguns roteadores bloqueiam o nome do certificado do Plex. Na rede local, o endereço direto também serve.
        let direct = links.iter().filter(|link| flag(link, "local")).filter_map(|link| Some(format!("http://{}:{}", link.get("address")?.as_str()?, link.get("port")?.as_u64()?)));
        for url in secure.chain(direct) {
            let Some(parsed) = device_url(&url, &["http", "https"]) else { continue };
            let login = PlexLogin { url, machine: machine.clone(), name: text(server, "name", 40), client: client.to_owned(), token: Zeroizing::new(token.to_owned()) };
            let found = Server { login: login.clone(), url: parsed }.json("GET", "/identity");
            // O endereço pode responder por outro servidor da rede.
            if found.is_ok_and(|root| text(&root, "machineIdentifier", 80) == machine) {
                return Some(login);
            }
        }
    }
    None
}
