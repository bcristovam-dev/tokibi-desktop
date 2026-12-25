//! Calendários ligados ao Painel: os das contas Google e Microsoft e os de um endereço iCalendar (`.ics`).
//!
//! Regras de segurança:
//! - o endereço particular de um calendário vale como senha: fica cifrado para o usuário do Windows (DPAPI) e nunca
//!   volta para as telas nem para os logs;
//! - só endereços `https` públicos são aceitos, e a leitura só acontece com um cartão salvo que use a agenda ou com um
//!   widget de agenda na barra ou na Área de Trabalho;
//! - as telas recebem os eventos, mas não o endereço da reunião. O PC só abre endereços de serviços conhecidos.

use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, OnceLock};
use std::time::{Duration, Instant};

use base64::{Engine as _, engine::general_purpose::STANDARD};
use serde::{Deserialize, Serialize};
use tokibi_contracts::gadgets_hub::{GadgetsAgendaCalendarV1, GadgetsAgendaStateV1};
use tokibi_core::calendar_feeds::{AgendaEntry, LocalZone, calendar_title, parse_calendar, sort_entries};
use tokibi_core::gadgets_hub::sanitize_plain_text;
use tokibi_core::web_feeds::public_https_url;

use crate::calendar_accounts::{active_calendars, read_account_calendar, refused_accounts, switch_calendar};
use crate::gadgets_compat::current_unix_epoch_seconds;
use crate::pc_commands::{open, seal};
use crate::weather_engine::https_get_public;

const MAX_CALENDARS: usize = 12;
/// Calendários antigos chegam a vários megabytes, porque o arquivo traz todo o histórico.
const MAX_BODY: usize = 16 * 1024 * 1024;
const REFRESH: Duration = Duration::from_secs(15 * 60);
const RETRY: Duration = Duration::from_secs(5 * 60);
/// Por quanto tempo um pedido da barra ou da Área de Trabalho mantém os eventos na memória. Os widgets pedem a cada minuto.
const DESKTOP_HOLD: Duration = Duration::from_secs(3 * 60);
/// Eventos guardados: de hoje até este prazo.
const AHEAD: i64 = 61 * 86_400;
/// Eventos enviados às telas.
const MAX_SHOWN: usize = 100;
/// Antecedência aceita para abrir a próxima reunião por um perfil.
const JOIN_EARLY: i64 = 15 * 60;

/// Calendário cadastrado. `sealed` é o endereço cifrado, em base64.
#[derive(Clone, Serialize, Deserialize)]
struct Calendar {
    id: String,
    name: String,
    sealed: String,
}

/// Calendário a ler. Sem `sealed`, ele pertence a uma conta.
#[derive(Clone)]
struct Feed {
    id: String,
    name: String,
    sealed: Option<String>,
}

/// Última leitura de um calendário.
#[derive(Default)]
struct Reading {
    at: Option<Instant>,
    ok: bool,
    loading: bool,
    entries: Vec<AgendaEntry>,
}

#[derive(Default)]
struct Store {
    calendars: Option<Vec<Calendar>>,
    readings: HashMap<String, Reading>,
}

static STORE: Mutex<Option<Store>> = Mutex::new(None);
static FILE: OnceLock<PathBuf> = OnceLock::new();
/// Último pedido de um widget da barra ou da Área de Trabalho.
static DESKTOP_USE: Mutex<Option<Instant>> = Mutex::new(None);

fn store() -> MutexGuard<'static, Option<Store>> {
    STORE.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// Define onde fica o cadastro de calendários.
pub(crate) fn set_storage_dir(dir: &Path) {
    let _ = FILE.set(dir.join("calendars-v1.json"));
    crate::calendar_accounts::set_storage_dir(dir);
}

/// Executa `change` com o cadastro já lido do disco.
fn with_store<T>(change: impl FnOnce(&mut Vec<Calendar>, &mut HashMap<String, Reading>) -> T) -> T {
    let mut guard = store();
    let store = guard.get_or_insert_with(Store::default);
    let calendars = store.calendars.get_or_insert_with(|| {
        FILE.get().and_then(|file| fs::read(file).ok()).and_then(|raw| serde_json::from_slice(&raw).ok()).unwrap_or_default()
    });
    change(calendars, &mut store.readings)
}

/// Todos os calendários ligados: primeiro os das contas, depois os de um endereço.
fn feeds() -> Vec<Feed> {
    let mut list: Vec<Feed> = active_calendars().into_iter().map(|(id, name)| Feed { id, name, sealed: None }).collect();
    list.extend(with_store(|calendars, _| {
        calendars.iter().map(|item| Feed { id: item.id.clone(), name: item.name.clone(), sealed: Some(item.sealed.clone()) }).collect::<Vec<_>>()
    }));
    list
}

/// Grava o cadastro. Se a gravação falhar, nada muda.
fn update(change: impl FnOnce(&mut Vec<Calendar>) -> Result<(), &'static str>) -> Result<(), &'static str> {
    let file = FILE.get().ok_or("calendar_save_failed")?;
    with_store(|calendars, readings| {
        let mut next = calendars.clone();
        change(&mut next)?;
        let raw = serde_json::to_vec(&next).map_err(|_| "calendar_save_failed")?;
        let temp = file.with_extension("json.tmp");
        fs::write(&temp, raw).and_then(|()| fs::rename(&temp, file)).map_err(|_| "calendar_save_failed")?;
        // Só saem as leituras do que foi removido; as das contas continuam.
        readings.retain(|id, _| next.iter().any(|item| item.id == *id) || !calendars.iter().any(|item| item.id == *id));
        *calendars = next;
        Ok(())
    })
}

/// Guarda um calendário novo.
///
/// # Parâmetros
/// - `name`: nome mostrado nos cartões (entrada).
/// - `url`: endereço `https` ou `webcal` do calendário (entrada).
/// - `id`: código do calendário (entrada).
pub(crate) fn add_calendar(name: &str, url: &str, id: String) -> Result<(), &'static str> {
    // A vírgula separa os nomes na opção de filtro dos cartões.
    let name = sanitize_plain_text(&name.replace(',', " "), 32);
    let url = url.trim();
    let url = match url.get(..9) {
        Some(scheme) if scheme.eq_ignore_ascii_case("webcal://") => format!("https://{}", &url[9..]),
        _ => url.to_owned(),
    };
    if name.is_empty() || public_https_url(&url).is_none() {
        return Err("calendar_invalid");
    }
    let sealed = STANDARD.encode(seal(url.as_bytes())?);
    // Os cartões filtram pelo nome, então ele também não pode repetir o de uma conta.
    if active_calendars().iter().any(|(_, other)| other.to_lowercase() == name.to_lowercase()) {
        return Err("calendar_name_used");
    }
    update(|calendars| {
        if calendars.len() >= MAX_CALENDARS {
            return Err("calendar_list_full");
        }
        if calendars.iter().any(|item| item.name.to_lowercase() == name.to_lowercase()) {
            return Err("calendar_name_used");
        }
        calendars.push(Calendar { id, name, sealed });
        Ok(())
    })
}

/// Lê um calendário pelo endereço copiado e, se ele responder, liga com o nome que ele informa.
///
/// # Parâmetros
/// - `url`: endereço `https` do calendário (entrada).
/// - `fallback`: nome usado quando o calendário não informa um (entrada).
/// - `id`: código do calendário (entrada).
///
/// # Retorno
/// O nome dado ao calendário. Bloqueia a thread que chama.
pub(crate) fn connect_link(url: &str, fallback: &str, id: String) -> Result<String, &'static str> {
    let saved: Vec<String> = with_store(|calendars, _| calendars.iter().map(|item| item.sealed.clone()).collect());
    let known = saved.iter().any(|sealed| {
        STANDARD.decode(sealed).ok().and_then(|raw| open(&raw).ok()).is_some_and(|raw| raw == url.as_bytes())
    });
    if known {
        return Err("calendar_already_on");
    }
    let (host, path) = public_https_url(url).ok_or("calendar_invalid")?;
    let raw = https_get_public(&host, &path, MAX_BODY).map_err(|_| "calendar_no_answer")?;
    let text = String::from_utf8_lossy(&raw);
    let zone = LocalZone { to_epoch: &local_to_epoch, to_wall: &epoch_to_local };
    let now = current_unix_epoch_seconds();
    parse_calendar(&text, fallback, now, now + AHEAD, &zone).ok_or("calendar_no_answer")?;
    let title = calendar_title(&text).replace(',', " ");
    let base = if title.trim().is_empty() { fallback } else { title.trim() };
    let used: Vec<String> = feeds().into_iter().map(|item| item.name.to_lowercase()).collect();
    let name = std::iter::once(base.to_owned())
        .chain((2..=MAX_CALENDARS + 8).map(|number| format!("{} {number}", base.chars().take(28).collect::<String>().trim_end())))
        .find(|name| !used.contains(&name.to_lowercase()))
        .ok_or("calendar_name_used")?;
    add_calendar(&name, url, id)?;
    Ok(name)
}

/// Remove um calendário e o que foi lido dele. O de uma conta só é desligado.
pub(crate) fn remove_calendar(id: &str) -> Result<(), &'static str> {
    if switch_calendar(id, false)? {
        return Ok(());
    }
    update(|calendars| {
        calendars.retain(|item| item.id != id);
        Ok(())
    })
}

/// Calendários cadastrados e a situação da última leitura.
pub(crate) fn calendar_list() -> Vec<GadgetsAgendaCalendarV1> {
    let feeds = feeds();
    with_store(|_, readings| feeds.iter().map(|item| summary(item, readings.get(&item.id))).collect())
}

fn summary(calendar: &Feed, reading: Option<&Reading>) -> GadgetsAgendaCalendarV1 {
    let status = match reading {
        Some(reading) if reading.ok => "ready",
        Some(reading) if reading.at.is_some() => "error",
        _ => "loading",
    };
    GadgetsAgendaCalendarV1 { id: calendar.id.clone(), name: calendar.name.clone(), status: status.to_owned() }
}

/// Devolve os próximos eventos e atualiza em segundo plano os calendários vencidos.
///
/// # Parâmetros
/// - `needed`: algum cartão salvo usa a agenda (entrada).
/// - `on_loaded`: chamado depois de uma rodada de leituras (entrada).
pub(crate) fn agenda_state(needed: bool, on_loaded: impl Fn() + Send + 'static) -> GadgetsAgendaStateV1 {
    if !needed {
        // Sem um cartão nem um widget, os eventos lidos também saem da memória.
        if !desktop_in_use() {
            with_store(|_, readings| readings.retain(|_, reading| reading.loading));
        }
        return GadgetsAgendaStateV1::default();
    }
    let now = current_unix_epoch_seconds();
    let feeds = feeds();
    let (state, due) = with_store(|_, readings| {
        // O que foi desligado em uma conta também sai da memória.
        readings.retain(|id, _| feeds.iter().any(|item| item.id == *id));
        let mut due = Vec::new();
        let mut entries: Vec<AgendaEntry> = Vec::new();
        for calendar in &feeds {
            let reading = readings.entry(calendar.id.clone()).or_default();
            let wait = if reading.ok { REFRESH } else { RETRY };
            if !reading.loading && reading.at.is_none_or(|at| at.elapsed() >= wait) {
                reading.loading = true;
                due.push(calendar.clone());
            }
            entries.extend(reading.entries.iter().filter(|item| item.event.end > now || item.event.start >= now).cloned());
        }
        sort_entries(&mut entries);
        let state = GadgetsAgendaStateV1 {
            calendars: feeds.iter().map(|item| summary(item, readings.get(&item.id))).collect(),
            events: entries.into_iter().take(MAX_SHOWN).map(|item| item.event).collect(),
        };
        (state, due)
    });
    if !due.is_empty() {
        let pending: Vec<String> = due.iter().map(|item| item.id.clone()).collect();
        let started = std::thread::Builder::new().name("tokibi-agenda".to_owned()).spawn(move || {
            for calendar in due {
                finish(&calendar.id, read(&calendar));
            }
            on_loaded();
        });
        if started.is_err() {
            for id in pending {
                finish(&id, Err("calendar_thread_failed"));
            }
        }
    }
    state
}

/// Diz se um widget do computador pediu a agenda há pouco.
fn desktop_in_use() -> bool {
    let last = *DESKTOP_USE.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    last.is_some_and(|at| at.elapsed() < DESKTOP_HOLD)
}

/// Agenda para os widgets da barra e da Área de Trabalho. Devolve o que já foi lido e atualiza o resto em segundo plano;
/// o widget pede de novo para receber a leitura nova.
pub(crate) fn desktop_agenda() -> GadgetsAgendaStateV1 {
    *DESKTOP_USE.lock().unwrap_or_else(|poisoned| poisoned.into_inner()) = Some(Instant::now());
    let mut state = agenda_state(true, || {});
    // Aqui a falta de autorização tem um nome próprio, porque o clique no widget leva a pessoa a entrar de novo.
    let refused: Vec<String> = refused_accounts().into_iter().flat_map(|(_, calendars)| calendars).collect();
    for calendar in state.calendars.iter_mut().filter(|item| refused.contains(&item.id)) {
        calendar.status = "auth".to_owned();
    }
    state
}

/// Guarda o resultado. Uma falha mantém os eventos já lidos.
fn finish(id: &str, result: Result<Vec<AgendaEntry>, &'static str>) {
    // O calendário pode ter sido removido durante a leitura.
    let known = feeds().iter().any(|item| item.id == id);
    with_store(|_, readings| {
        if !known {
            readings.remove(id);
            return;
        }
        let reading = readings.entry(id.to_owned()).or_default();
        reading.loading = false;
        reading.at = Some(Instant::now());
        reading.ok = result.is_ok();
        if let Ok(entries) = result {
            reading.entries = entries;
        }
    });
}

/// Baixa e interpreta um calendário. Bloqueia a thread que chama.
fn read(calendar: &Feed) -> Result<Vec<AgendaEntry>, &'static str> {
    let zone = LocalZone { to_epoch: &local_to_epoch, to_wall: &epoch_to_local };
    let now = current_unix_epoch_seconds();
    let Some(sealed) = &calendar.sealed else {
        return read_account_calendar(&calendar.id, now, now + AHEAD, &zone);
    };
    let url = open(&STANDARD.decode(sealed).map_err(|_| "calendar_unreadable")?)?;
    let url = zeroize::Zeroizing::new(String::from_utf8(url).map_err(|_| "calendar_unreadable")?);
    let (host, path) = public_https_url(&url).ok_or("calendar_invalid")?;
    let raw = https_get_public(&host, &path, MAX_BODY)?;
    parse_calendar(&String::from_utf8_lossy(&raw), &calendar.name, now, now + AHEAD, &zone).ok_or("calendar_not_ics")
}

/// Lê cada calendário uma vez, sem depender de um cartão salvo.
///
/// # Retorno
/// Nome de cada calendário e se ele respondeu.
pub(crate) fn calendars_test() -> Vec<(String, bool)> {
    feeds().iter().map(|calendar| (calendar.name.clone(), read(calendar).is_ok())).collect()
}

/// Endereço da reunião do evento `id`, se ele estiver entre os lidos.
pub(crate) fn event_link(id: &str) -> Option<String> {
    find_link(|item, _| item.event.id == id)
}

/// Endereço da reunião em andamento ou que começa em até 15 minutos.
pub(crate) fn current_meeting_link() -> Option<String> {
    find_link(|item, now| !item.event.all_day && item.event.start <= now + JOIN_EARLY && item.event.end > now)
}

fn find_link(wanted: impl Fn(&AgendaEntry, i64) -> bool) -> Option<String> {
    let now = current_unix_epoch_seconds();
    with_store(|_, readings| {
        let found = readings.values().flat_map(|reading| &reading.entries).filter(|item| !item.link.is_empty() && wanted(item, now));
        // Com duas reuniões no mesmo período, vale a que começou por último.
        found.max_by_key(|item| item.event.start).map(|item| item.link.clone())
    })
}

/// Converte um horário deste PC, em segundos, para o horário real.
#[cfg(windows)]
fn local_to_epoch(wall: i64) -> i64 {
    use windows_sys::Win32::System::Time::TzSpecificLocalTimeToSystemTime;
    convert_time(wall, |from, to| {
        // SAFETY: ponteiro nulo usa o fuso atual; `from` e `to` vivem durante a chamada.
        unsafe { TzSpecificLocalTimeToSystemTime(std::ptr::null(), from, to) != 0 }
    })
}

/// Converte um horário real para o deste PC, em segundos.
#[cfg(windows)]
fn epoch_to_local(epoch: i64) -> i64 {
    use windows_sys::Win32::System::Time::SystemTimeToTzSpecificLocalTime;
    convert_time(epoch, |from, to| {
        // SAFETY: ponteiro nulo usa o fuso atual; `from` e `to` vivem durante a chamada.
        unsafe { SystemTimeToTzSpecificLocalTime(std::ptr::null(), from, to) != 0 }
    })
}

/// Leva `seconds` ao formato do Windows, aplica `change` e volta. Uma data que ele não aceita fica como está.
#[cfg(windows)]
fn convert_time(
    seconds: i64,
    change: impl Fn(*const windows_sys::Win32::Foundation::SYSTEMTIME, *mut windows_sys::Win32::Foundation::SYSTEMTIME) -> bool,
) -> i64 {
    use tokibi_core::calendar_feeds::{civil_from_days, days_from_civil};
    let (year, month, day) = civil_from_days(seconds.div_euclid(86_400));
    let time = seconds.rem_euclid(86_400);
    // SAFETY: estrutura só de números, para a qual zero é um valor válido.
    let mut from: windows_sys::Win32::Foundation::SYSTEMTIME = unsafe { std::mem::zeroed() };
    let mut to = from;
    from.wYear = u16::try_from(year).unwrap_or(1_970);
    from.wMonth = month as u16;
    from.wDay = day as u16;
    from.wHour = (time / 3_600) as u16;
    from.wMinute = (time / 60 % 60) as u16;
    from.wSecond = (time % 60) as u16;
    if !change(&from, &mut to) {
        return seconds;
    }
    let days = days_from_civil(i64::from(to.wYear), i64::from(to.wMonth), i64::from(to.wDay));
    days * 86_400 + i64::from(to.wHour) * 3_600 + i64::from(to.wMinute) * 60 + i64::from(to.wSecond)
}

/// Fora do Windows, usado só nos testes: horário de Brasília.
#[cfg(not(windows))]
fn local_to_epoch(wall: i64) -> i64 {
    wall + 10_800
}

#[cfg(not(windows))]
fn epoch_to_local(epoch: i64) -> i64 {
    epoch - 10_800
}
