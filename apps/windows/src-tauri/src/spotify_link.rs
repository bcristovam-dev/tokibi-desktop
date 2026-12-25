//! Fila e biblioteca do Spotify da conta conectada, pela Web API.
//!
//! Regras de segurança:
//! - a pessoa usa um aplicativo dela no portal do Spotify e autoriza no navegador, com PKCE: não existe segredo;
//! - a resposta da autorização chega em uma porta deste PC, aberta só durante o pedido e conferida por um código aleatório;
//! - a chave de renovação fica no Cofre do Windows, e a de acesso só na memória. Nenhuma vai para as telas ou os logs;
//! - a conta só é consultada com um cartão salvo, e os comandos são fechados.

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};

use serde_json::Value;
use tokibi_contracts::gadgets_hub::{GadgetsPersistedConfigV1, GadgetsSpotifyStateV1, GadgetsTrackV1};
use tokibi_core::gadgets_hub::sanitize_plain_text;
use tokibi_core::music_cards::{SPOTIFY_REACH, valid_spotify_uri};
use zeroize::Zeroizing;

use crate::browser_login::{BrowserLogin, encode};
use crate::credential_vault::{load_spotify_login, save_spotify_login};
use crate::panel_widgets::saved_cards;
use crate::weather_engine::https_request;

const API: &str = "api.spotify.com";
const ACCOUNTS: &str = "accounts.spotify.com";
const SCOPES: &str = "user-read-playback-state%20user-modify-playback-state%20user-library-read%20user-library-modify";
const MAX_BODY: usize = 4 * 1024 * 1024;
const REFRESH: Duration = Duration::from_secs(8);
/// Intervalo com nada tocando.
const IDLE: Duration = Duration::from_secs(25);
const RETRY: Duration = Duration::from_secs(60);

/// O que os cartões salvos usam.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub(crate) struct SpotifyNeeds {
    any: bool,
    /// Um cartão mostra se a faixa está salva.
    saved: bool,
}

#[derive(Default)]
struct Store {
    at: Option<Instant>,
    loading: bool,
    view: GadgetsSpotifyStateV1,
}

/// Chave de acesso da conta e o momento em que ela vence.
type Access = Option<(Zeroizing<String>, Instant)>;

static STORE: Mutex<Option<Store>> = Mutex::new(None);
/// Também impede duas renovações ao mesmo tempo, que invalidariam a chave uma da outra.
static ACCESS: Mutex<Access> = Mutex::new(None);
/// Pedido de autorização mais novo. Um pedido anterior desiste quando este número muda.
static ATTEMPT: AtomicU64 = AtomicU64::new(0);

fn store() -> MutexGuard<'static, Option<Store>> {
    STORE.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

fn with_store<T>(change: impl FnOnce(&mut Store) -> T) -> T {
    change(store().get_or_insert_with(Store::default))
}

pub(crate) fn spotify_needs(config: &GadgetsPersistedConfigV1) -> SpotifyNeeds {
    let mut needs = SpotifyNeeds::default();
    for card in saved_cards(config) {
        needs.any |= matches!(card.widget_type.as_str(), "media-queue" | "media-favorites");
        needs.saved |= card.widget_type == "media-favorites";
    }
    needs
}

/// Devolve a última leitura e atualiza em segundo plano a que venceu.
///
/// # Parâmetros
/// - `on_change`: chamado quando a leitura traz uma mudança (entrada).
pub(crate) fn spotify_state(needs: SpotifyNeeds, on_change: impl Fn() + Send + 'static) -> GadgetsSpotifyStateV1 {
    let (view, due) = with_store(|store| {
        if !needs.any {
            *store = Store { loading: store.loading, ..Store::default() };
            return (GadgetsSpotifyStateV1::default(), false);
        }
        let wait = match store.view.status.as_str() {
            "ready" if store.view.current.is_some() => REFRESH,
            "ready" => IDLE,
            _ => RETRY,
        };
        let due = !store.loading && store.at.is_none_or(|at| at.elapsed() >= wait);
        store.loading |= due;
        let mut view = store.view.clone();
        if view.status.is_empty() {
            view.status = "loading".to_owned();
        }
        (view, due)
    });
    if due {
        refresh(needs.saved, Duration::ZERO, on_change);
    }
    view
}

fn refresh(saved: bool, delay: Duration, on_change: impl Fn() + Send + 'static) {
    let work = move || {
        std::thread::sleep(delay);
        let before = with_store(|store| store.view.clone());
        let next = read(saved, &before).unwrap_or_else(|status| GadgetsSpotifyStateV1 { status: status.to_owned(), ..GadgetsSpotifyStateV1::default() });
        let changed = with_store(|store| {
            store.loading = false;
            store.at = Some(Instant::now());
            let changed = store.view != next;
            store.view = next;
            changed
        });
        if changed {
            on_change();
        }
    };
    if std::thread::Builder::new().name("tokibi-spotify".to_owned()).spawn(work).is_err() {
        with_store(|store| store.loading = false);
    }
}

/// Confere a conta guardada, sem depender de um cartão salvo.
///
/// # Retorno
/// `ready`, `off`, `auth`, `premium` ou `error`.
pub(crate) fn spotify_test() -> &'static str {
    read(false, &GadgetsSpotifyStateV1::default()).map_or_else(|status| status, |_| "ready")
}

fn read(saved: bool, before: &GadgetsSpotifyStateV1) -> Result<GadgetsSpotifyStateV1, &'static str> {
    let (status, body) = api("GET", "/v1/me/player/queue")?;
    match status {
        200 | 204 => {}
        403 => return Err("premium"),
        _ => return Err("error"),
    }
    let root: Value = serde_json::from_slice(&body).unwrap_or(Value::Null);
    let mut view = parse_queue(&root);
    if let Some(track) = view.current.as_ref().filter(|_| saved) {
        // A biblioteca é consultada uma vez por faixa, ou de novo depois de um comando.
        let known = before.saved.filter(|_| before.current.as_ref().is_some_and(|old| old.id == track.id));
        view.saved = known.or_else(|| in_library(&track.id));
    }
    Ok(view)
}

fn in_library(uri: &str) -> Option<bool> {
    let (status, body) = api("GET", &format!("/v1/me/library/contains?uris={}", uri.replace(':', "%3A"))).ok()?;
    let root: Value = serde_json::from_slice(&body).ok()?;
    (status == 200).then(|| root.as_array()?.first()?.as_bool()).flatten()
}

fn parse_queue(root: &Value) -> GadgetsSpotifyStateV1 {
    let list = root.get("queue").and_then(Value::as_array).map(Vec::as_slice).unwrap_or_default();
    GadgetsSpotifyStateV1 {
        status: "ready".to_owned(),
        current: root.get("currently_playing").and_then(parse_track),
        queue: list.iter().filter_map(parse_track).take(SPOTIFY_REACH).collect(),
        saved: None,
    }
}

/// Lê uma faixa ou um episódio.
fn parse_track(item: &Value) -> Option<GadgetsTrackV1> {
    let id = item.get("uri")?.as_str().filter(|uri| valid_spotify_uri(uri))?.to_owned();
    let names: Vec<&str> = match item.get("artists").and_then(Value::as_array) {
        Some(artists) => artists.iter().filter_map(|artist| artist.get("name")?.as_str()).take(3).collect(),
        None => item.get("show").and_then(|show| show.get("name")?.as_str()).into_iter().collect(),
    };
    Some(GadgetsTrackV1 {
        id,
        title: sanitize_plain_text(item.get("name")?.as_str()?, 80),
        artist: sanitize_plain_text(&names.join(", "), 80),
    })
}

/// Chama a API. Uma chave recusada é trocada uma vez.
fn api(method: &str, path: &str) -> Result<(u32, Vec<u8>), &'static str> {
    for last in [false, true] {
        let token = access_token()?;
        let headers = Zeroizing::new(format!("Authorization: Bearer {}", token.as_str()));
        // Os comandos vão sem corpo, mas a API exige o tamanho.
        let body = (method != "GET").then_some(&b""[..]);
        let reply = https_request(method, API, 443, path, &headers, body, MAX_BODY, false).map_err(|_| "error")?;
        if reply.0 != 401 || last {
            return if reply.0 == 401 { Err("auth") } else { Ok(reply) };
        }
        *ACCESS.lock().unwrap_or_else(|poisoned| poisoned.into_inner()) = None;
    }
    Err("auth")
}

/// Chave de acesso válida, renovada quando vence.
fn access_token() -> Result<Zeroizing<String>, &'static str> {
    let mut access = ACCESS.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    if let Some((token, _)) = access.as_ref().filter(|(_, until)| *until > Instant::now()) {
        return Ok(token.clone());
    }
    let (client, refresh) = load_spotify_login().map_err(|_| "error")?.ok_or("off")?;
    let form = Zeroizing::new(format!("grant_type=refresh_token&client_id={client}&refresh_token={}", encode(&refresh)));
    let (token, until) = request_token(&client, &form, &refresh)?;
    *access = Some((token.clone(), until));
    Ok(token)
}

/// Pede uma chave de acesso e guarda a nova chave de renovação, se vier uma.
fn request_token(client: &str, form: &str, refresh: &str) -> Result<(Zeroizing<String>, Instant), &'static str> {
    let headers = "Content-Type: application/x-www-form-urlencoded";
    let (status, body) = https_request("POST", ACCOUNTS, 443, "/api/token", headers, Some(form.as_bytes()), 64 * 1024, false).map_err(|_| "error")?;
    let body = Zeroizing::new(body);
    let root: Value = serde_json::from_slice(&body).map_err(|_| "error")?;
    if status != 200 {
        // Só uma chave vencida ou revogada pede outra autorização. O resto pode se resolver sozinho.
        return Err(if root.get("error").and_then(Value::as_str) == Some("invalid_grant") { "auth" } else { "error" });
    }
    let text = |key: &str| root.get(key).and_then(Value::as_str).filter(|value| !value.is_empty() && value.bytes().all(|b| b.is_ascii_graphic()));
    let token = Zeroizing::new(text("access_token").ok_or("error")?.to_owned());
    let life = root.get("expires_in").and_then(Value::as_u64).unwrap_or(3_600).clamp(120, 7_200);
    if let Some(next) = text("refresh_token").filter(|next| *next != refresh) {
        save_spotify_login(Some((client, next)))?;
    } else if refresh.is_empty() {
        return Err("error");
    }
    Ok((token, Instant::now() + Duration::from_secs(life - 60)))
}

/// Executa um comando já conferido com o cartão salvo.
///
/// # Parâmetros
/// - `uri`: faixa da última leitura (entrada).
pub(crate) fn spotify_command(action: &str, uri: &str, needs: SpotifyNeeds, on_change: impl Fn() + Send + 'static) -> Result<&'static str, &'static str> {
    let view = with_store(|store| store.view.clone());
    let current = view.current.as_ref().is_some_and(|track| track.id == uri);
    let done = match action {
        "spotify_save" | "spotify_unsave" if current => {
            let save = action == "spotify_save";
            let path = format!("/v1/me/library?uris={}", uri.replace(':', "%3A"));
            check(api(if save { "PUT" } else { "DELETE" }, &path))?;
            with_store(|store| store.view.saved = Some(save));
            if save { "Faixa salva no Spotify" } else { "Faixa removida das suas músicas" }
        }
        "spotify_play" => {
            let steps = view.queue.iter().position(|track| track.id == uri).ok_or("spotify_track_missing")? + 1;
            // A API não toca um item da fila. Avançar uma faixa por vez mantém a playlist em andamento.
            for _ in 0..steps {
                check(api("POST", "/v1/me/player/next"))?;
            }
            "Tocando no Spotify"
        }
        _ => return Err("spotify_track_missing"),
    };
    let start = with_store(|store| {
        let start = !store.loading;
        store.loading = true;
        start
    });
    if start {
        refresh(needs.saved, Duration::from_millis(900), on_change);
    }
    Ok(done)
}

/// Traduz a resposta de um comando.
fn check(reply: Result<(u32, Vec<u8>), &'static str>) -> Result<(), &'static str> {
    match reply {
        Ok((200..=299, _)) => Ok(()),
        Ok((404, _)) => Err("spotify_no_device"),
        Ok((403, _)) => Err("spotify_refused"),
        Ok((429, _)) => Err("spotify_busy"),
        Err("auth" | "off") => Err("spotify_auth"),
        _ => Err("spotify_failed"),
    }
}

/// Faz a próxima leitura começar sem espera e descarta a chave de acesso em uso.
fn reconnect() {
    *ACCESS.lock().unwrap_or_else(|poisoned| poisoned.into_inner()) = None;
    with_store(|store| *store = Store { loading: store.loading, ..Store::default() });
}

/// Esquece a conta e cancela um pedido de autorização em andamento.
pub(crate) fn disconnect_spotify() -> Result<(), &'static str> {
    ATTEMPT.fetch_add(1, Ordering::SeqCst);
    save_spotify_login(None)?;
    reconnect();
    Ok(())
}

/// Abre a autorização no navegador e espera a resposta em segundo plano.
///
/// # Parâmetros
/// - `client`: Client ID do aplicativo criado pela pessoa (entrada).
/// - `open`: abre o endereço no navegador do Windows (entrada).
/// - `on_change`: chamado quando a conta é conectada (entrada).
pub(crate) fn connect_spotify(client: &str, open: impl Fn(&str) -> Result<(), &'static str>, on_change: impl Fn() + Send + 'static) -> Result<(), &'static str> {
    if client.len() != 32 || !client.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("spotify_client_invalid");
    }
    let login = BrowserLogin::start().ok_or("spotify_connect_failed")?;
    let back = format!("http%3A%2F%2F127.0.0.1%3A{}%2Fcallback", login.port());
    let attempt = ATTEMPT.fetch_add(1, Ordering::SeqCst) + 1;
    open(&format!(
        "https://{ACCOUNTS}/authorize?response_type=code&client_id={client}&scope={SCOPES}&redirect_uri={back}&state={}&code_challenge_method=S256&code_challenge={}",
        login.state(),
        login.challenge()
    ))?;
    let client = client.to_owned();
    let work = move || {
        let Some(code) = login.wait("Spotify", || ATTEMPT.load(Ordering::SeqCst) == attempt) else { return };
        let form = Zeroizing::new(format!("grant_type=authorization_code&client_id={client}&code={}&redirect_uri={back}&code_verifier={}", encode(&code), login.verifier()));
        if request_token(&client, &form, "").is_ok() {
            reconnect();
            on_change();
        }
    };
    std::thread::Builder::new().name("tokibi-spotify-login".to_owned()).spawn(work).map(drop).map_err(|_| "spotify_connect_failed")
}
