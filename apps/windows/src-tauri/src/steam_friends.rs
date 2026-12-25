//! Amigos da Steam pela Web API, com a chave da própria pessoa.
//!
//! Regras de segurança:
//! - a chave fica no Cofre do Windows e só vai para `api.steampowered.com`. Ela nunca volta para as telas nem para os logs;
//! - a Steam só é consultada com um cartão salvo;
//! - as telas recebem nome, situação e jogo. O SteamID dos amigos vira um código próprio deste PC;
//! - os retratos são baixados pelo PC, só dos servidores de imagem da Steam, e gravados de novo como JPEG.

use std::collections::HashMap;
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde_json::Value;
use tokibi_contracts::gadgets_hub::{GadgetsPersistedConfigV1, GadgetsSteamFriendV1, GadgetsSteamFriendsV1};
use tokibi_core::esp32_rgb565::crc32_ieee;
use tokibi_core::gadgets_hub::sanitize_plain_text;
use tokibi_core::steam_friends::{MAX_EVENTS, SteamProfile, friend_events, friend_state, sort_friends, steam_profile};
use tokibi_core::web_feeds::public_https_url;

use crate::card_images::small_jpeg;
use crate::credential_vault::{load_steam_login, save_steam_login};
use crate::panel_widgets::saved_cards;
use crate::weather_engine::{https_get_public, https_request};

const API: &str = "api.steampowered.com";
const REFRESH: Duration = Duration::from_secs(30);
const RETRY: Duration = Duration::from_secs(120);
/// A lista de amigos muda pouco, então é lida com menos frequência que a situação deles.
const LIST: Duration = Duration::from_secs(60 * 60);
/// Depois deste intervalo sem leitura, a comparação não diz quando algo aconteceu.
const COMPARE: Duration = Duration::from_secs(10 * 60);
const MAX_BODY: usize = 4 * 1024 * 1024;
const MAX_FRIENDS: usize = 500;
/// Amigos enviados às telas.
const MAX_SHOWN: usize = 60;
/// Limite de contas por chamada, definido pela Steam.
const PER_CALL: usize = 100;
/// Retratos baixados em cada leitura, para a primeira não demorar.
const AVATARS_PER_ROUND: usize = 12;

/// Retrato pronto e o identificador dele.
struct Avatar {
    id: String,
    jpeg: Vec<u8>,
}

#[derive(Default)]
struct Store {
    at: Option<Instant>,
    /// Momento da última leitura com sucesso.
    read_at: Option<Instant>,
    list_at: Option<Instant>,
    loading: bool,
    ids: Vec<String>,
    /// Todos os amigos da última leitura, usados na comparação.
    all: Vec<GadgetsSteamFriendV1>,
    view: GadgetsSteamFriendsV1,
    /// Retratos por endereço. `None` marca um que falhou.
    avatars: HashMap<String, Option<Avatar>>,
    /// Muda a cada conexão, para uma leitura antiga não ser guardada na conta nova.
    account: u64,
}

static STORE: Mutex<Option<Store>> = Mutex::new(None);

fn store() -> MutexGuard<'static, Option<Store>> {
    STORE.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

fn with_store<T>(change: impl FnOnce(&mut Store) -> T) -> T {
    change(store().get_or_insert_with(Store::default))
}

/// Indica se algum cartão salvo usa os amigos da Steam.
pub(crate) fn friends_needed(config: &GadgetsPersistedConfigV1) -> bool {
    saved_cards(config).any(|card| matches!(card.widget_type.as_str(), "steam" | "steam-activity"))
}

/// Devolve a última leitura e atualiza em segundo plano a que venceu.
///
/// # Parâmetros
/// - `on_change`: chamado quando a leitura traz uma mudança (entrada).
pub(crate) fn friends_state(needed: bool, on_change: impl Fn() + Send + 'static) -> GadgetsSteamFriendsV1 {
    let (view, work) = with_store(|store| {
        if !needed {
            reset(store);
            return (GadgetsSteamFriendsV1::default(), None);
        }
        let ready = store.view.status == "ready";
        let due = !store.loading && store.at.is_none_or(|at| at.elapsed() >= if ready { REFRESH } else { RETRY });
        store.loading |= due;
        let mut view = store.view.clone();
        if view.status.is_empty() {
            view.status = "loading".to_owned();
        }
        let known = store.list_at.filter(|at| ready && at.elapsed() < LIST).map(|_| store.ids.clone());
        (view, due.then_some((known, store.account)))
    });
    if let Some((known, account)) = work {
        refresh(known, account, on_change);
    }
    view
}

fn reset(store: &mut Store) {
    *store = Store { loading: store.loading, account: store.account, ..Store::default() };
}

fn refresh(known: Option<Vec<String>>, account: u64, on_change: impl Fn() + Send + 'static) {
    let work = move || {
        let listed = known.is_none();
        let result = read(known);
        if finish(result, listed, account) {
            on_change();
        }
        if load_avatars() {
            on_change();
        }
    };
    if std::thread::Builder::new().name("tokibi-steam-friends".to_owned()).spawn(work).is_err() {
        with_store(|store| store.loading = false);
    }
}

/// Amigo lido e o endereço do retrato dele.
type Found = (GadgetsSteamFriendV1, String);

/// Guarda a leitura e registra o que mudou desde a anterior.
///
/// # Retorno
/// `true` quando as telas têm algo novo a mostrar.
fn finish(result: Result<(Vec<String>, Vec<Found>), &'static str>, listed: bool, account: u64) -> bool {
    let now = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |time| time.as_secs() as i64);
    with_store(|store| {
        store.loading = false;
        if store.account != account {
            // A conta mudou durante a leitura: a próxima começa logo.
            store.at = None;
            return false;
        }
        store.at = Some(Instant::now());
        let mut next = GadgetsSteamFriendsV1 { events: std::mem::take(&mut store.view.events), ..GadgetsSteamFriendsV1::default() };
        let events = next.events.len();
        match result {
            Ok((ids, found)) => {
                store.ids = ids;
                if listed {
                    store.list_at = store.at;
                }
                let mut wanted = HashMap::new();
                let mut all: Vec<GadgetsSteamFriendV1> = Vec::with_capacity(found.len());
                for (friend, avatar) in found {
                    wanted.insert(friend.id.clone(), avatar);
                    all.push(friend);
                }
                sort_friends(&mut all);
                if store.read_at.is_some_and(|at| at.elapsed() < COMPARE) {
                    let mut fresh = friend_events(&store.all, &all, now);
                    fresh.append(&mut next.events);
                    fresh.truncate(MAX_EVENTS);
                    next.events = fresh;
                }
                store.read_at = store.at;
                next.status = "ready".to_owned();
                next.online = all.iter().filter(|friend| friend.state != "offline").count() as u32;
                next.ingame = all.iter().filter(|friend| friend.state == "ingame").count() as u32;
                next.total = all.len() as u32;
                next.friends = all.iter().take(MAX_SHOWN).cloned().collect();
                store.all = all;
                let urls: Vec<String> = next.friends.iter().map(|friend| wanted.remove(&friend.id).unwrap_or_default()).collect();
                store.avatars.retain(|url, _| urls.contains(url));
                for (friend, url) in next.friends.iter_mut().zip(urls) {
                    // Um retrato novo entra como pedido, e `load_avatars` o baixa.
                    friend.avatar = store.avatars.get(&url).and_then(|avatar| avatar.as_ref()).map(|avatar| avatar.id.clone()).unwrap_or_default();
                    friend.avatar_url = url;
                }
            }
            Err(status) => next.status = status.to_owned(),
        }
        let changed = next.events.len() != events || next.status != store.view.status || next.friends != store.view.friends || next.online != store.view.online;
        store.view = next;
        changed
    })
}

/// Baixa os retratos que faltam.
fn load_avatars() -> bool {
    let missing: Vec<String> = with_store(|store| {
        let urls = store.view.friends.iter().map(|friend| friend.avatar_url.clone());
        urls.filter(|url| !url.is_empty() && !store.avatars.contains_key(url)).take(AVATARS_PER_ROUND).collect()
    });
    let mut loaded = false;
    for url in missing {
        let avatar = fetch_avatar(&url);
        loaded |= avatar.is_some();
        with_store(|store| {
            if let Some(avatar) = &avatar {
                for friend in store.view.friends.iter_mut().filter(|friend| friend.avatar_url == url) {
                    friend.avatar.clone_from(&avatar.id);
                }
            }
            store.avatars.insert(url, avatar);
        });
    }
    loaded
}

fn fetch_avatar(url: &str) -> Option<Avatar> {
    let (host, path) = public_https_url(url)?;
    if !host.ends_with(".steamstatic.com") {
        return None;
    }
    let jpeg = small_jpeg(&https_get_public(&host, &path, 512 * 1024).ok()?)?;
    Some(Avatar { id: format!("{:08x}", crc32_ieee(&jpeg).max(1)), jpeg })
}

/// Bytes do retrato `id`, para a rota de imagens.
pub(crate) fn avatar_jpeg(id: &str) -> Option<Vec<u8>> {
    with_store(|store| store.avatars.values().flatten().find(|avatar| avatar.id == id).map(|avatar| avatar.jpeg.clone()))
}

/// Chama a API com a chave da pessoa.
///
/// # Retorno
/// Situação mostrada nos cartões quando não há uma resposta utilizável.
fn api(key: &str, path: &str) -> Result<Value, &'static str> {
    let path = zeroize::Zeroizing::new(format!("{path}&key={key}"));
    let (status, body) = https_request("GET", API, 443, &path, "", None, MAX_BODY, false).map_err(|_| "error")?;
    match status {
        200..=299 => serde_json::from_slice(&body).map_err(|_| "error"),
        // A Steam responde 401 quando a lista de amigos é privada, e 403 quando a chave não vale.
        401 => Err("private"),
        403 => Err("auth"),
        _ => Err("error"),
    }
}

fn read(known: Option<Vec<String>>) -> Result<(Vec<String>, Vec<Found>), &'static str> {
    let (key, account) = load_steam_login().map_err(|_| "error")?.ok_or("off")?;
    let ids = match known {
        Some(ids) => ids,
        None => {
            let root = api(&key, &format!("/ISteamUser/GetFriendList/v0001/?relationship=friend&steamid={account}"))?;
            // Um perfil privado também pode responder sem a lista.
            let list = root.get("friendslist").and_then(|list| list.get("friends")).and_then(Value::as_array).ok_or("private")?;
            list.iter().filter_map(|item| item.get("steamid")?.as_str()).filter(|id| valid_id(id)).take(MAX_FRIENDS).map(str::to_owned).collect()
        }
    };
    let mut found = Vec::with_capacity(ids.len());
    for part in ids.chunks(PER_CALL) {
        found.extend(players(&key, &part.join(","))?.iter().filter_map(parse_friend));
    }
    Ok((ids, found))
}

/// Confere a chave guardada, sem depender de um cartão salvo.
///
/// # Retorno
/// Quantidade de amigos, ou `off`, `auth`, `private` ou `error`.
pub(crate) fn steam_test() -> Result<usize, &'static str> {
    read(None).map(|(ids, _)| ids.len())
}

fn players(key: &str, ids: &str) -> Result<Vec<Value>, &'static str> {
    let root = api(key, &format!("/ISteamUser/GetPlayerSummaries/v0002/?steamids={ids}")).map_err(|status| if status == "private" { "auth" } else { status })?;
    root.get("response").and_then(|root| root.get("players")).and_then(Value::as_array).cloned().ok_or("error")
}

fn valid_id(id: &str) -> bool {
    id.len() == 17 && id.bytes().all(|b| b.is_ascii_digit())
}

fn parse_friend(item: &Value) -> Option<Found> {
    let text = |key: &str, max: usize| sanitize_plain_text(item.get(key).and_then(Value::as_str).unwrap_or(""), max);
    let steam_id = item.get("steamid")?.as_str().filter(|id| valid_id(id))?;
    // Um jogo que a pessoa adicionou à Steam vem só com o nome; um oculto pode vir só com o número.
    let game = Some(text("gameextrainfo", 60)).filter(|name| !name.is_empty()).unwrap_or_else(|| if item.get("gameid").is_some() { "Um jogo".to_owned() } else { String::new() });
    let state = friend_state(item.get("personastate").and_then(Value::as_u64).unwrap_or(0), &game);
    let friend = GadgetsSteamFriendV1 {
        id: format!("{:08x}", crc32_ieee(steam_id.as_bytes())),
        name: Some(text("personaname", 40)).filter(|name| !name.is_empty()).unwrap_or_else(|| "Sem nome".to_owned()),
        state: state.to_owned(),
        game: if state == "offline" { String::new() } else { game },
        last_seen_epoch: item.get("lastlogoff").and_then(Value::as_i64).unwrap_or(0).max(0),
        ..GadgetsSteamFriendV1::default()
    };
    Some((friend, text("avatarmedium", 300)))
}

/// Confere a chave e o perfil e guarda os dois no Cofre. A chave vazia esquece a conexão.
///
/// # Parâmetros
/// - `profile`: SteamID, endereço ou nome do perfil. Vazio usa a conta aberta neste PC (entrada).
/// - `local`: conta aberta na Steam deste PC, se houver (entrada).
///
/// # Retorno
/// Nome da conta conectada.
pub(crate) fn connect_steam(key: &str, profile: &str, local: Option<u64>) -> Result<String, &'static str> {
    let key = key.trim();
    let name = if key.is_empty() {
        save_steam_login(None)?;
        String::new()
    } else {
        if key.len() != 32 || !key.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Err("steam_key_invalid");
        }
        let id = match steam_profile(profile).ok_or("steam_profile_invalid")? {
            SteamProfile::Local => local.ok_or("steam_account_missing")?.to_string(),
            SteamProfile::Id(id) => id.to_string(),
            SteamProfile::Name(name) => {
                let root = api(key, &format!("/ISteamUser/ResolveVanityURL/v0001/?vanityurl={name}")).map_err(connect_error)?;
                let id = root.get("response").and_then(|root| root.get("steamid")).and_then(Value::as_str).filter(|id| valid_id(id));
                id.ok_or("steam_profile_invalid")?.to_owned()
            }
        };
        let found = players(key, &id).map_err(connect_error)?;
        let name = found.first().and_then(|item| item.get("personaname")).and_then(Value::as_str).ok_or("steam_profile_invalid")?;
        save_steam_login(Some((key, &id)))?;
        sanitize_plain_text(name, 40)
    };
    with_store(|store| {
        reset(store);
        store.account += 1;
    });
    Ok(name)
}

fn connect_error(status: &'static str) -> &'static str {
    if status == "error" { "steam_failed" } else { "steam_key_refused" }
}
