//! Calendários das contas Google e Microsoft, ligados pelo navegador.
//!
//! Regras de segurança:
//! - a pessoa entra na página do serviço; a senha nunca passa pelo Tokibi. O pedido usa PKCE e só permite ler a agenda;
//! - a chave de renovação fica cifrada para o usuário do Windows (DPAPI), e a de acesso só na memória. Nenhuma vai para as
//!   telas, os logs ou os aparelhos;
//! - os servidores são fixos, com a verificação do certificado e sem seguir redirecionamentos;
//! - os eventos só são lidos quando `agenda_feeds` pede, com um cartão ou widget que use a agenda.

use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, MutexGuard, OnceLock};
use std::time::{Duration, Instant};

use base64::{Engine as _, engine::general_purpose::STANDARD};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tokibi_core::calendar_feeds::{AgendaEntry, LocalZone, civil_from_days};
use zeroize::Zeroizing;

use crate::account_calendars::{AccountCalendar, google_calendars, google_events, microsoft_calendars, microsoft_events};
use crate::browser_login::{BrowserLogin, encode};
use crate::pc_commands::{open, seal};
use crate::weather_engine::https_request;

/// Registro do Tokibi em cada serviço, informado ao compilar (`.env.contas`). Sem ele, o botão não aparece.
const GOOGLE_ID: Option<&str> = option_env!("TOKIBI_GOOGLE_CLIENT_ID");
/// O Google dá este código também a programas de computador, mas não o trata como segredo.
const GOOGLE_SECRET: Option<&str> = option_env!("TOKIBI_GOOGLE_CLIENT_SECRET");
const MICROSOFT_ID: Option<&str> = option_env!("TOKIBI_MICROSOFT_CLIENT_ID");

const MAX_ACCOUNTS: usize = 6;
/// Calendários ligados ao mesmo tempo, somando todas as contas.
const MAX_ACTIVE: usize = 12;
const MAX_BODY: usize = 4 * 1024 * 1024;
/// Eventos pedidos de cada calendário.
const MAX_EVENTS: u32 = 250;

/// Serviço de calendário.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Provider {
    Google,
    Microsoft,
}

impl Provider {
    const ALL: [Self; 2] = [Self::Google, Self::Microsoft];

    /// Converte o código enviado pela tela.
    pub(crate) fn parse(raw: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|provider| provider.id() == raw)
    }

    fn id(self) -> &'static str {
        match self {
            Self::Google => "google",
            Self::Microsoft => "microsoft",
        }
    }

    fn name(self) -> &'static str {
        match self {
            Self::Google => "Google",
            Self::Microsoft => "Microsoft",
        }
    }

    fn client(self) -> Option<&'static str> {
        match self {
            Self::Google => GOOGLE_ID,
            Self::Microsoft => MICROSOFT_ID,
        }
        .filter(|id| !id.is_empty())
    }

    /// Servidor e caminho que trocam o código e renovam a chave.
    fn token_endpoint(self) -> (&'static str, &'static str) {
        match self {
            Self::Google => ("oauth2.googleapis.com", "/token"),
            Self::Microsoft => ("login.microsoftonline.com", "/common/oauth2/v2.0/token"),
        }
    }

    fn api_host(self) -> &'static str {
        match self {
            Self::Google => "www.googleapis.com",
            Self::Microsoft => "graph.microsoft.com",
        }
    }

    /// Permissão pedida: só leitura da agenda.
    fn scope(self) -> &'static str {
        match self {
            Self::Google => "https://www.googleapis.com/auth/calendar.readonly",
            Self::Microsoft => "offline_access https://graph.microsoft.com/Calendars.ReadBasic",
        }
    }

    /// Endereço deste PC que recebe a resposta. A Microsoft só ignora a porta em `http://localhost`.
    fn back(self, port: u16) -> String {
        match self {
            Self::Google => format!("http://127.0.0.1:{port}/callback"),
            Self::Microsoft => format!("http://localhost:{port}"),
        }
    }

    fn authorize_url(self, client: &str, login: &BrowserLogin) -> String {
        let (start, extra) = match self {
            // `consent` faz o Google devolver a chave de renovação também para quem já tinha autorizado.
            Self::Google => ("https://accounts.google.com/o/oauth2/v2/auth", "&access_type=offline&prompt=consent%20select_account"),
            Self::Microsoft => ("https://login.microsoftonline.com/common/oauth2/v2.0/authorize", "&response_mode=query&prompt=select_account"),
        };
        format!(
            "{start}?response_type=code&client_id={}&redirect_uri={}&scope={}&state={}&code_challenge_method=S256&code_challenge={}{extra}",
            encode(client), encode(&self.back(login.port())), encode(self.scope()), login.state(), login.challenge()
        )
    }
}

/// Calendário guardado de uma conta.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct Remote {
    /// Código usado nas telas.
    id: String,
    /// Código usado pelo serviço.
    remote: String,
    /// Nome mostrado nos cartões, diferente em cada calendário ligado.
    name: String,
    on: bool,
}

/// Conta guardada. `sealed` é a chave de renovação cifrada.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct Account {
    id: String,
    provider: Provider,
    email: String,
    sealed: String,
    calendars: Vec<Remote>,
}

/// O que a tela mostra de um serviço.
#[derive(Debug, Serialize)]
pub(crate) struct ProviderView {
    id: &'static str,
    /// Este Tokibi foi compilado com o registro do serviço.
    ready: bool,
}

/// O que a tela mostra de um calendário.
#[derive(Debug, Serialize)]
pub(crate) struct RemoteView {
    id: String,
    name: String,
    on: bool,
}

/// O que a tela mostra de uma conta. A chave não entra aqui.
#[derive(Debug, Serialize)]
pub(crate) struct AccountView {
    id: String,
    provider: &'static str,
    email: String,
    /// `ready`, ou `auth` quando a pessoa precisa entrar de novo.
    state: &'static str,
    calendars: Vec<RemoteView>,
}

/// Contas ligadas e o andamento de um pedido de entrada.
#[derive(Debug, Serialize)]
pub(crate) struct AccountsView {
    providers: Vec<ProviderView>,
    /// Serviço que está aguardando a autorização no navegador, ou vazio.
    waiting: &'static str,
    /// Motivo de o último pedido não ter terminado, ou vazio.
    problem: &'static str,
    accounts: Vec<AccountView>,
}

/// Chave de acesso de cada conta e o momento em que ela vence.
type Access = HashMap<String, (Zeroizing<String>, Instant)>;

static FILE: OnceLock<PathBuf> = OnceLock::new();
static STORE: Mutex<Option<Vec<Account>>> = Mutex::new(None);
/// Também impede duas renovações ao mesmo tempo.
static ACCESS: Mutex<Option<Access>> = Mutex::new(None);
/// Contas recusadas pelo serviço, que pedem outra autorização.
static REFUSED: Mutex<Option<HashSet<String>>> = Mutex::new(None);
/// Pedido mais novo. Um pedido anterior desiste quando este número muda.
static ATTEMPT: AtomicU64 = AtomicU64::new(0);
/// Serviço aguardado e o problema do último pedido.
static PROGRESS: Mutex<(Option<Provider>, &'static str)> = Mutex::new((None, ""));

fn lock<T>(mutex: &'static Mutex<T>) -> MutexGuard<'static, T> {
    mutex.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// Informa a pasta de dados do app. O arquivo é lido só no primeiro uso.
pub(crate) fn set_storage_dir(dir: &Path) {
    let _ = FILE.set(dir.join("calendar-accounts-v1.json"));
}

/// Executa `read` com as contas já lidas do disco.
fn with_accounts<T>(read: impl FnOnce(&mut Vec<Account>) -> T) -> T {
    read(lock(&STORE).get_or_insert_with(|| {
        FILE.get().and_then(|file| fs::read(file).ok()).and_then(|raw| serde_json::from_slice(&raw).ok()).unwrap_or_default()
    }))
}

/// Grava as contas. Se a gravação falhar, nada muda.
fn update<T>(change: impl FnOnce(&mut Vec<Account>) -> Result<T, &'static str>) -> Result<T, &'static str> {
    let file = FILE.get().ok_or("calendar_save_failed")?;
    with_accounts(|accounts| {
        let mut next = accounts.clone();
        let done = change(&mut next)?;
        let raw = serde_json::to_vec(&next).map_err(|_| "calendar_save_failed")?;
        let temp = file.with_extension("json.tmp");
        fs::write(&temp, raw).and_then(|()| fs::rename(&temp, file)).map_err(|_| "calendar_save_failed")?;
        *accounts = next;
        Ok(done)
    })
}

/// Contas e calendários para a tela, sem chaves.
pub(crate) fn accounts_view() -> AccountsView {
    let refused = lock(&REFUSED).clone().unwrap_or_default();
    let (waiting, problem) = *lock(&PROGRESS);
    AccountsView {
        providers: Provider::ALL.into_iter().map(|item| ProviderView { id: item.id(), ready: item.client().is_some() }).collect(),
        waiting: waiting.map_or("", Provider::id),
        problem,
        accounts: with_accounts(|accounts| {
            accounts
                .iter()
                .map(|account| AccountView {
                    id: account.id.clone(),
                    provider: account.provider.id(),
                    email: account.email.clone(),
                    state: if refused.contains(&account.id) { "auth" } else { "ready" },
                    calendars: account.calendars.iter().map(|item| RemoteView { id: item.id.clone(), name: item.name.clone(), on: item.on }).collect(),
                })
                .collect()
        }),
    }
}

/// Calendários ligados de todas as contas, como `(código, nome)`.
pub(crate) fn active_calendars() -> Vec<(String, String)> {
    with_accounts(|accounts| {
        accounts.iter().flat_map(|account| &account.calendars).filter(|item| item.on).map(|item| (item.id.clone(), item.name.clone())).collect()
    })
}

/// Contas que o serviço recusou, com os calendários ligados de cada uma: `(endereço, códigos)`.
pub(crate) fn refused_accounts() -> Vec<(String, Vec<String>)> {
    let refused = lock(&REFUSED).clone().unwrap_or_default();
    with_accounts(|accounts| {
        accounts
            .iter()
            .filter(|account| refused.contains(&account.id))
            .map(|account| (account.email.clone(), account.calendars.iter().filter(|item| item.on).map(|item| item.id.clone()).collect()))
            .collect()
    })
}

/// Liga ou desliga um calendário de uma conta.
///
/// # Retorno
/// `false` quando nenhuma conta tem esse calendário.
pub(crate) fn switch_calendar(id: &str, on: bool) -> Result<bool, &'static str> {
    if !with_accounts(|accounts| accounts.iter().any(|account| account.calendars.iter().any(|item| item.id == id))) {
        return Ok(false);
    }
    update(|accounts| {
        let active = accounts.iter().flat_map(|account| &account.calendars).filter(|item| item.on && item.id != id).count();
        if on && active >= MAX_ACTIVE {
            return Err("calendar_list_full");
        }
        for item in accounts.iter_mut().flat_map(|account| &mut account.calendars).filter(|item| item.id == id) {
            item.on = on;
        }
        Ok(true)
    })
}

/// Esquece uma conta e avisa o Google para cancelar a autorização.
pub(crate) fn forget_account(id: &str) -> Result<(), &'static str> {
    let gone = update(|accounts| {
        let gone = accounts.iter().position(|account| account.id == id).map(|at| accounts.remove(at));
        Ok(gone)
    })?;
    if let Some(access) = lock(&ACCESS).as_mut() {
        access.remove(id);
    }
    if let Some(refused) = lock(&REFUSED).as_mut() {
        refused.remove(id);
    }
    // A Microsoft não tem um pedido equivalente para programas de computador.
    if let Some(key) = gone.filter(|account| account.provider == Provider::Google).and_then(|account| unseal(&account.sealed).ok()) {
        let work = move || {
            let form = Zeroizing::new(format!("token={}", encode(&key)));
            let _ = https_request("POST", "oauth2.googleapis.com", 443, "/revoke", FORM, Some(form.as_bytes()), 64 * 1024, false);
        };
        let _ = std::thread::Builder::new().name("tokibi-agenda-sair".to_owned()).spawn(work);
    }
    Ok(())
}

const FORM: &str = "Content-Type: application/x-www-form-urlencoded";

/// Decifra uma chave guardada.
fn unseal(sealed: &str) -> Result<Zeroizing<String>, &'static str> {
    let raw = open(&STANDARD.decode(sealed).map_err(|_| "calendar_unreadable")?)?;
    String::from_utf8(raw).map(Zeroizing::new).map_err(|_| "calendar_unreadable")
}

/// Resposta de um pedido de chave.
struct Token {
    access: Zeroizing<String>,
    until: Instant,
    /// Nova chave de renovação, quando o serviço troca a anterior.
    refresh: Option<Zeroizing<String>>,
}

/// Pede uma chave ao serviço.
///
/// # Parâmetros
/// - `form`: campos do pedido, sem o registro do Tokibi (entrada).
fn request_token(provider: Provider, form: &str) -> Result<Token, &'static str> {
    let client = provider.client().ok_or("calendar_login_unavailable")?;
    let secret = GOOGLE_SECRET.filter(|secret| provider == Provider::Google && !secret.is_empty()).map(|secret| format!("&client_secret={}", encode(secret))).unwrap_or_default();
    let form = Zeroizing::new(format!("client_id={}{secret}&{form}", encode(client)));
    let (host, path) = provider.token_endpoint();
    let (status, body) = https_request("POST", host, 443, path, FORM, Some(form.as_bytes()), 64 * 1024, false).map_err(|_| "calendar_login_failed")?;
    let body = Zeroizing::new(body);
    let root: Value = serde_json::from_slice(&body).map_err(|_| "calendar_login_failed")?;
    if status != 200 {
        // Só uma chave vencida ou cancelada pede outra autorização. O resto pode se resolver sozinho.
        let refused = matches!(root.get("error").and_then(Value::as_str), Some("invalid_grant" | "interaction_required" | "consent_required"));
        return Err(if refused { "calendar_login_expired" } else { "calendar_login_failed" });
    }
    let text = |key: &str| root.get(key).and_then(Value::as_str).filter(|value| !value.is_empty() && value.bytes().all(|b| b.is_ascii_graphic()));
    // Na tela do Google a pessoa pode desmarcar a permissão e continuar.
    if provider == Provider::Google && root.get("scope").and_then(Value::as_str).is_some_and(|granted| !granted.split(' ').any(|item| item == provider.scope())) {
        return Err("calendar_scope_missing");
    }
    let life = root.get("expires_in").and_then(Value::as_u64).unwrap_or(3_600).clamp(120, 86_400);
    Ok(Token {
        access: Zeroizing::new(text("access_token").ok_or("calendar_login_failed")?.to_owned()),
        until: Instant::now() + Duration::from_secs(life - 60),
        refresh: text("refresh_token").map(|key| Zeroizing::new(key.to_owned())),
    })
}

/// Chave de acesso válida de uma conta, renovada quando vence.
fn access_token(id: &str) -> Result<Zeroizing<String>, &'static str> {
    let mut access = lock(&ACCESS);
    let access = access.get_or_insert_with(HashMap::new);
    if let Some((token, _)) = access.get(id).filter(|(_, until)| *until > Instant::now()) {
        return Ok(token.clone());
    }
    let (provider, sealed) = with_accounts(|accounts| accounts.iter().find(|account| account.id == id).map(|account| (account.provider, account.sealed.clone()))).ok_or("calendar_missing")?;
    let form = Zeroizing::new(format!("grant_type=refresh_token&refresh_token={}&scope={}", encode(&unseal(&sealed)?), encode(provider.scope())));
    let token = request_token(provider, &form).inspect_err(|problem| {
        if *problem == "calendar_login_expired" {
            lock(&REFUSED).get_or_insert_with(HashSet::new).insert(id.to_owned());
        }
    })?;
    if let Some(key) = &token.refresh {
        let sealed = STANDARD.encode(seal(key.as_bytes())?);
        update(|accounts| {
            if let Some(account) = accounts.iter_mut().find(|account| account.id == id) {
                account.sealed = sealed;
            }
            Ok(())
        })?;
    }
    if let Some(refused) = lock(&REFUSED).as_mut() {
        refused.remove(id);
    }
    access.insert(id.to_owned(), (token.access.clone(), token.until));
    Ok(token.access)
}

/// Consulta o serviço e devolve a resposta lida.
fn call(provider: Provider, token: &str, path: &str) -> Result<(u32, Value), &'static str> {
    let headers = Zeroizing::new(format!("Authorization: Bearer {token}"));
    let (status, body) = https_request("GET", provider.api_host(), 443, path, &headers, None, MAX_BODY, false).map_err(|_| "calendar_no_reply")?;
    Ok((status, serde_json::from_slice(&body).unwrap_or(Value::Null)))
}

/// Lê os calendários de uma conta com uma chave recém-recebida.
fn list_calendars(provider: Provider, token: &str) -> Result<(String, Vec<AccountCalendar>), &'static str> {
    let path = match provider {
        Provider::Google => "/calendar/v3/users/me/calendarList?maxResults=50",
        Provider::Microsoft => "/v1.0/me/calendars?$top=50&$select=id,name,isDefaultCalendar,canEdit,owner",
    };
    let (status, root) = call(provider, token, path)?;
    if status != 200 {
        return Err("calendar_no_reply");
    }
    let (owner, calendars) = match provider {
        Provider::Google => google_calendars(&root),
        Provider::Microsoft => microsoft_calendars(&root),
    };
    if calendars.is_empty() { Err("calendar_account_empty") } else { Ok((owner, calendars)) }
}

/// Instante em UTC no formato que os dois serviços aceitam.
fn utc(epoch: i64) -> String {
    let (year, month, day) = civil_from_days(epoch.div_euclid(86_400));
    let time = epoch.rem_euclid(86_400);
    format!("{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}Z", time / 3_600, time / 60 % 60, time % 60)
}

/// Lê os eventos de um calendário ligado. Bloqueia a thread que chama.
///
/// # Parâmetros
/// - `id`: código devolvido por [`active_calendars`] (entrada).
/// - `from`, `to`: período, em segundos UNIX (entrada).
/// - `zone`: fuso deste PC (entrada).
pub(crate) fn read_account_calendar(id: &str, from: i64, to: i64, zone: &LocalZone<'_>) -> Result<Vec<AgendaEntry>, &'static str> {
    let (account, provider, calendar) = with_accounts(|accounts| {
        accounts.iter().find_map(|account| account.calendars.iter().find(|item| item.id == id).map(|item| (account.id.clone(), account.provider, item.clone())))
    })
    .ok_or("calendar_missing")?;
    let (start, end, remote) = (encode(&utc(from)), encode(&utc(to)), encode(&calendar.remote));
    let path = match provider {
        Provider::Google => format!(
            "/calendar/v3/calendars/{remote}/events?singleEvents=true&orderBy=startTime&maxResults={MAX_EVENTS}&timeMin={start}&timeMax={end}&fields={}",
            encode("items(id,status,eventType,summary,location,description,start,end,hangoutLink,conferenceData/entryPoints/uri,attendees(self,responseStatus))")
        ),
        Provider::Microsoft => format!(
            "/v1.0/me/calendars/{remote}/calendarView?startDateTime={start}&endDateTime={end}&$orderby=start/dateTime&$top={MAX_EVENTS}&$select=id,subject,isAllDay,isCancelled,responseStatus,start,end,location,onlineMeeting,onlineMeetingUrl"
        ),
    };
    for last in [false, true] {
        let (status, root) = call(provider, &access_token(&account)?, &path)?;
        match status {
            200 => {
                let read = if provider == Provider::Google { google_events } else { microsoft_events };
                return Ok(read(&root, &calendar.name, from, to, zone));
            }
            // Uma chave recusada é trocada uma vez.
            401 if !last => {
                if let Some(access) = lock(&ACCESS).as_mut() {
                    access.remove(&account);
                }
            }
            _ => return Err("calendar_no_reply"),
        }
    }
    Err("calendar_no_reply")
}

/// Abre a página do serviço no navegador e espera a autorização em segundo plano.
///
/// # Parâmetros
/// - `taken`: nomes dos outros calendários ligados, para não repetir (entrada).
/// - `new_id`: cria um código para a conta e para cada calendário (entrada).
/// - `browser`: abre o endereço no navegador do Windows (entrada).
/// - `on_change`: chamado quando o pedido termina, com ou sem a conta (entrada).
pub(crate) fn connect_account(
    provider: Provider,
    taken: Vec<String>,
    new_id: impl Fn() -> String + Send + 'static,
    browser: impl Fn(&str) -> Result<(), &'static str>,
    on_change: impl Fn() + Send + 'static,
) -> Result<(), &'static str> {
    let client = provider.client().ok_or("calendar_login_unavailable")?;
    let login = BrowserLogin::start().ok_or("calendar_login_failed")?;
    let attempt = ATTEMPT.fetch_add(1, Ordering::SeqCst) + 1;
    let current = move || ATTEMPT.load(Ordering::SeqCst) == attempt;
    browser(&provider.authorize_url(client, &login))?;
    *lock(&PROGRESS) = (Some(provider), "");
    let work = move || {
        let done = login.wait(provider.name(), current).ok_or("calendar_login_cancelled").and_then(|code| {
            let form = Zeroizing::new(format!(
                "grant_type=authorization_code&code={}&redirect_uri={}&code_verifier={}",
                encode(&code), encode(&provider.back(login.port())), login.verifier()
            ));
            let token = request_token(provider, &form)?;
            let key = token.refresh.as_ref().ok_or("calendar_login_failed")?;
            let (email, calendars) = list_calendars(provider, &token.access)?;
            save_account(provider, email, STANDARD.encode(seal(key.as_bytes())?), calendars, &taken, &new_id)
        });
        // Um pedido trocado por outro não mexe no andamento do novo.
        if current() {
            *lock(&PROGRESS) = (None, done.err().unwrap_or(""));
        }
        on_change();
    };
    std::thread::Builder::new().name("tokibi-agenda-entrar".to_owned()).spawn(work).map(drop).map_err(|_| {
        *lock(&PROGRESS) = (None, "calendar_login_failed");
        "calendar_login_failed"
    })
}

/// Desiste do pedido que está esperando o navegador.
pub(crate) fn cancel_login() {
    ATTEMPT.fetch_add(1, Ordering::SeqCst);
    *lock(&PROGRESS) = (None, "");
}

/// Guarda a conta. Entrar de novo na mesma conta mantém as escolhas de antes.
fn save_account(provider: Provider, email: String, sealed: String, found: Vec<AccountCalendar>, taken: &[String], new_id: &dyn Fn() -> String) -> Result<(), &'static str> {
    let id = update(|accounts| {
        let known = accounts.iter().position(|account| account.provider == provider && account.email == email);
        let old = known.map(|at| accounts.remove(at));
        if accounts.len() >= MAX_ACCOUNTS {
            return Err("calendar_accounts_full");
        }
        let mut names: Vec<String> = taken.iter().map(|name| name.to_lowercase()).collect();
        if let Some(old) = &old {
            // Os nomes desta conta estão em `taken` e podem ser usados de novo.
            names.retain(|name| !old.calendars.iter().any(|item| item.name.to_lowercase() == *name));
        }
        names.extend(accounts.iter().flat_map(|account| &account.calendars).map(|item| item.name.to_lowercase()));
        let mut active = accounts.iter().flat_map(|account| &account.calendars).filter(|item| item.on).count();
        let mut calendars = Vec::new();
        for item in found {
            let before = old.as_ref().and_then(|account| account.calendars.iter().find(|known| known.remote == item.remote));
            let on = before.map_or(item.shown, |known| known.on) && active < MAX_ACTIVE;
            active += usize::from(on);
            let name = free_name(&item.name, provider, &mut names);
            calendars.push(Remote { id: before.map_or_else(new_id, |known| known.id.clone()), remote: item.remote, name, on });
        }
        let id = old.map_or_else(new_id, |account| account.id);
        accounts.push(Account { id: id.clone(), provider, email, sealed, calendars });
        Ok(id)
    })?;
    if let Some(access) = lock(&ACCESS).as_mut() {
        access.remove(&id);
    }
    if let Some(refused) = lock(&REFUSED).as_mut() {
        refused.remove(&id);
    }
    Ok(())
}

/// Nome que ainda não foi usado: `Trabalho`, `Trabalho (Google)`, `Trabalho 2`.
fn free_name(raw: &str, provider: Provider, names: &mut Vec<String>) -> String {
    let base = if raw.is_empty() { "Calendário" } else { raw };
    let options = std::iter::once(base.to_owned()).chain(std::iter::once(format!("{base} ({})", provider.name()))).chain((2..).map(|number| format!("{base} {number}")));
    let name = options.into_iter().find(|name| !names.contains(&name.to_lowercase())).unwrap_or_default();
    names.push(name.to_lowercase());
    name
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nomes_nao_se_repetem() {
        let mut names = vec!["trabalho".to_owned()];
        let picked: Vec<String> = ["Trabalho", "Trabalho", "trabalho", "", "Casa"].into_iter().map(|raw| free_name(raw, Provider::Google, &mut names)).collect();
        assert_eq!(picked, ["Trabalho (Google)", "Trabalho 2", "trabalho 3", "Calendário", "Casa"]);
    }

    #[test]
    fn endereco_pede_so_a_leitura_da_agenda() {
        let login = BrowserLogin::start().expect("porta livre");
        let google = Provider::Google.authorize_url("id-1.apps", &login);
        assert!(google.starts_with("https://accounts.google.com/o/oauth2/v2/auth?") && google.contains("calendar.readonly&") && google.contains(&format!("127.0.0.1%3A{}%2Fcallback", login.port())));
        let microsoft = Provider::Microsoft.authorize_url("id-2", &login);
        assert!(microsoft.contains("Calendars.ReadBasic&") && microsoft.contains(&format!("redirect_uri=http%3A%2F%2Flocalhost%3A{}&", login.port())));
        assert!(!google.contains(login.verifier()) && !microsoft.contains(login.verifier()));
    }

    #[test]
    fn periodo_vai_em_utc() {
        assert_eq!(utc(1_798_124_400), "2026-12-24T15:00:00Z");
    }

    #[test]
    fn so_servicos_conhecidos() {
        assert_eq!(Provider::parse("google"), Some(Provider::Google));
        assert!(Provider::parse("Google").is_none() && Provider::parse("").is_none());
    }
}
