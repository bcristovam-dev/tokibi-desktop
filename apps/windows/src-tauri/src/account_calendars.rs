//! Leitura das respostas de calendário das contas Google e Microsoft.
//!
//! As duas já devolvem as repetições abertas, uma ocorrência por item. Daqui saem os mesmos eventos dos calendários `.ics`,
//! então os cartões e os widgets não sabem de onde eles vieram.

use serde_json::Value;

use tokibi_core::calendar_feeds::{AgendaEntry, LocalZone, days_from_civil, meeting_link, occurrence, sort_entries};
use tokibi_core::gadgets_hub::sanitize_plain_text;
use tokibi_core::web_feeds::feed_date;

const DAY: i64 = 86_400;
/// Calendários aceitos de uma conta.
const MAX_CALENDARS: usize = 50;

/// Calendário de uma conta.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct AccountCalendar {
    /// Código usado pelo serviço.
    pub(crate) remote: String,
    pub(crate) name: String,
    /// O serviço já o mostra na agenda da pessoa.
    pub(crate) shown: bool,
}

/// Texto de um campo, ou vazio.
fn text<'a>(item: &'a Value, key: &str) -> &'a str {
    item.get(key).and_then(Value::as_str).unwrap_or("")
}

/// Marca lógica de um campo.
fn flag(item: &Value, key: &str) -> bool {
    item.get(key).and_then(Value::as_bool).unwrap_or(false)
}

/// Itens de uma lista, vazia quando o campo falta.
fn list<'a>(root: &'a Value, key: &str) -> &'a [Value] {
    root.get(key).and_then(Value::as_array).map(Vec::as_slice).unwrap_or_default()
}

/// Nome de calendário que cabe no filtro dos cartões, em que a vírgula separa os nomes.
fn calendar_name(raw: &str) -> String {
    sanitize_plain_text(&raw.replace(',', " "), 32)
}

/// Endereço de e-mail da conta, só para a pessoa reconhecê-la.
fn address(raw: &str) -> String {
    sanitize_plain_text(raw, 64)
}

/// Lê a lista de calendários do Google.
///
/// # Retorno
/// Endereço da conta e os calendários, com o principal primeiro.
pub(crate) fn google_calendars(root: &Value) -> (String, Vec<AccountCalendar>) {
    let mut owner = String::new();
    let mut found = Vec::new();
    for item in list(root, "items").iter().take(MAX_CALENDARS) {
        let remote = text(item, "id");
        if remote.is_empty() || flag(item, "deleted") || flag(item, "hidden") {
            continue;
        }
        let main = flag(item, "primary");
        let raw = Some(text(item, "summaryOverride")).filter(|name| !name.is_empty()).unwrap_or_else(|| text(item, "summary"));
        // O calendário principal costuma ter o próprio e-mail como nome.
        let name = if main && raw.contains('@') { "Principal".to_owned() } else { calendar_name(raw) };
        if main {
            owner = address(remote);
        }
        let calendar = AccountCalendar { remote: remote.to_owned(), name, shown: main || flag(item, "selected") };
        if main { found.insert(0, calendar) } else { found.push(calendar) }
    }
    (owner, found)
}

/// Lê a lista de calendários da Microsoft.
///
/// # Retorno
/// Endereço da conta e os calendários, com o principal primeiro.
pub(crate) fn microsoft_calendars(root: &Value) -> (String, Vec<AccountCalendar>) {
    let mut owner = String::new();
    let mut found = Vec::new();
    for item in list(root, "value").iter().take(MAX_CALENDARS) {
        let remote = text(item, "id");
        if remote.is_empty() {
            continue;
        }
        let main = flag(item, "isDefaultCalendar");
        if main || owner.is_empty() {
            owner = address(item.get("owner").map_or("", |person| text(person, "address")));
        }
        // Feriados e aniversários não podem ser editados; começam desligados.
        let calendar = AccountCalendar { remote: remote.to_owned(), name: calendar_name(text(item, "name")), shown: main || flag(item, "canEdit") };
        if main { found.insert(0, calendar) } else { found.push(calendar) }
    }
    (owner, found)
}

/// Instante de um dia `AAAA-MM-DD`, à meia-noite deste PC.
fn midnight(day: &str, zone: &LocalZone<'_>) -> Option<i64> {
    let mut parts = day.get(..10)?.split('-').map(|part| part.parse::<i64>().ok());
    let (year, month, date) = (parts.next()??, parts.next()??, parts.next()??);
    ((1970..=2200).contains(&year) && (1..=12).contains(&month) && (1..=31).contains(&date)).then(|| (zone.to_epoch)(days_from_civil(year, month, date) * DAY))
}

/// Primeiro endereço de reunião conhecido entre os campos informados.
fn first_link<'a>(fields: impl IntoIterator<Item = &'a str>) -> String {
    fields.into_iter().find_map(meeting_link).unwrap_or_default()
}

/// Local do evento. Um endereço nesse campo vira o botão de entrar, e não um texto comprido.
fn place(raw: &str) -> String {
    if raw.trim_start().starts_with("https://") { String::new() } else { sanitize_plain_text(raw, 120) }
}

/// Mantém os eventos do período, em ordem.
fn within(mut entries: Vec<AgendaEntry>, from: i64, to: i64) -> Vec<AgendaEntry> {
    entries.retain(|item| (item.event.end > from || item.event.start >= from) && item.event.start < to);
    sort_entries(&mut entries);
    entries
}

/// Lê os eventos de um calendário do Google.
///
/// # Parâmetros
/// - `calendar`: nome mostrado nos cartões (entrada).
/// - `from`, `to`: período, em segundos UNIX (entrada).
/// - `zone`: fuso deste PC (entrada).
pub(crate) fn google_events(root: &Value, calendar: &str, from: i64, to: i64, zone: &LocalZone<'_>) -> Vec<AgendaEntry> {
    let read = |item: &Value| {
        let refused = list(item, "attendees").iter().any(|person| flag(person, "self") && text(person, "responseStatus") == "declined");
        // "Local de trabalho" ocupa o dia inteiro e não é um compromisso.
        if refused || text(item, "status") == "cancelled" || text(item, "eventType") == "workingLocation" {
            return None;
        }
        let (start, end) = (item.get("start")?, item.get("end")?);
        let all_day = !text(start, "date").is_empty();
        let (begin, finish) = if all_day {
            (midnight(text(start, "date"), zone)?, midnight(text(end, "date"), zone)?)
        } else {
            (feed_date(text(start, "dateTime")), feed_date(text(end, "dateTime")))
        };
        if begin <= 0 || finish < begin {
            return None;
        }
        let calls = item.get("conferenceData").map(|data| list(data, "entryPoints")).unwrap_or_default();
        let link = first_link(
            [text(item, "hangoutLink")].into_iter().chain(calls.iter().map(|call| text(call, "uri"))).chain([text(item, "location"), text(item, "description")]),
        );
        let title = sanitize_plain_text(text(item, "summary"), 120);
        // Em uma agenda que só mostra livre ou ocupado, o evento vem sem título.
        let title = if title.is_empty() && item.get("summary").is_none() { "Ocupado".to_owned() } else { title };
        Some(occurrence(calendar, text(item, "id"), &title, place(text(item, "location")), link, (begin, finish, all_day), zone))
    };
    within(list(root, "items").iter().filter_map(read).collect(), from, to)
}

/// Lê os eventos de um calendário da Microsoft, com horários em UTC. Os parâmetros são os de [`google_events`].
pub(crate) fn microsoft_events(root: &Value, calendar: &str, from: i64, to: i64, zone: &LocalZone<'_>) -> Vec<AgendaEntry> {
    let read = |item: &Value| {
        let refused = item.get("responseStatus").is_some_and(|status| text(status, "response") == "declined");
        if refused || flag(item, "isCancelled") {
            return None;
        }
        let (start, end) = (text(item.get("start")?, "dateTime"), text(item.get("end")?, "dateTime"));
        let all_day = flag(item, "isAllDay");
        // Um evento de dia inteiro vem à meia-noite, sem relação com o fuso informado.
        let (begin, finish) = if all_day { (midnight(start, zone)?, midnight(end, zone)?) } else { (feed_date(start), feed_date(end)) };
        if begin <= 0 || finish < begin {
            return None;
        }
        let room = item.get("location").map_or("", |place| text(place, "displayName"));
        let call = item.get("onlineMeeting").map_or("", |meeting| text(meeting, "joinUrl"));
        let link = first_link([call, text(item, "onlineMeetingUrl"), room]);
        let title = sanitize_plain_text(text(item, "subject"), 120);
        Some(occurrence(calendar, text(item, "id"), &title, place(room), link, (begin, finish, all_day), zone))
    };
    within(list(root, "value").iter().filter_map(read).collect(), from, to)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Fuso de Brasília, sem horário de verão.
    const ZONE: LocalZone<'static> = LocalZone { to_epoch: &|wall| wall + 10_800, to_wall: &|epoch| epoch - 10_800 };
    /// 24/12/2026 às 12:00 em Brasília.
    const NOON: i64 = 1_798_124_400;

    fn json(raw: &str) -> Value {
        serde_json::from_str(raw).expect("json")
    }

    #[test]
    fn google_traz_o_principal_primeiro() {
        let (owner, calendars) = google_calendars(&json(
            r#"{"items":[{"id":"fam@group","summary":"Casa, família","selected":true},{"id":"feriados","summary":"Feriados"},{"id":"oculto","summary":"X","hidden":true},{"id":"eu@exemplo.com","summary":"eu@exemplo.com","primary":true,"selected":true}]}"#,
        ));
        assert_eq!(owner, "eu@exemplo.com");
        let names: Vec<(&str, bool)> = calendars.iter().map(|item| (item.name.as_str(), item.shown)).collect();
        assert_eq!(names, [("Principal", true), ("Casa  família", true), ("Feriados", false)]);
    }

    #[test]
    fn google_le_horario_dia_inteiro_e_reuniao() {
        let entries = google_events(
            &json(
                r#"{"items":[
                {"id":"a","summary":"Alinhamento","location":"Sala 3","start":{"dateTime":"2026-12-24T14:00:00-03:00"},"end":{"dateTime":"2026-12-24T18:00:00Z"},"hangoutLink":"https://meet.google.com/abc-defg-hij"},
                {"id":"b","summary":"Natal","start":{"date":"2026-12-25"},"end":{"date":"2026-12-26"}},
                {"id":"c","summary":"Recusado","start":{"dateTime":"2026-12-24T15:00:00-03:00"},"end":{"dateTime":"2026-12-24T16:00:00-03:00"},"attendees":[{"self":true,"responseStatus":"declined"}]},
                {"id":"d","status":"cancelled"},
                {"id":"e","start":{"dateTime":"2026-12-24T09:00:00-03:00"},"end":{"dateTime":"2026-12-24T10:00:00-03:00"}},
                {"id":"f","start":{"dateTime":"2026-12-24T16:00:00-03:00"},"end":{"dateTime":"2026-12-24T17:00:00-03:00"}}]}"#,
            ),
            "Trabalho",
            NOON,
            NOON + 10 * DAY,
            &ZONE,
        );
        let titles: Vec<&str> = entries.iter().map(|item| item.event.title.as_str()).collect();
        assert_eq!(titles, ["Alinhamento", "Ocupado", "Natal"]);
        let first = &entries[0];
        assert_eq!((first.event.start - NOON, first.event.end - first.event.start), (7_200, 3_600));
        assert_eq!((first.event.day.as_str(), first.event.time.as_str(), first.event.end_time.as_str()), ("2026-12-24", "14:00", "15:00"));
        assert!(first.event.link && first.link.starts_with("https://meet.google.com/"));
        let holiday = &entries[2].event;
        assert!(holiday.all_day && holiday.time.is_empty());
        assert_eq!((holiday.day.as_str(), holiday.end_day.as_str(), holiday.end - holiday.start), ("2026-12-25", "2026-12-25", DAY));
    }

    #[test]
    fn microsoft_le_utc_e_teams() {
        let (owner, calendars) = microsoft_calendars(&json(
            r#"{"value":[{"id":"2","name":"Feriados no Brasil","canEdit":false},{"id":"1","name":"Calendário","isDefaultCalendar":true,"canEdit":true,"owner":{"address":"eu@outlook.com"}}]}"#,
        ));
        assert_eq!((owner.as_str(), calendars[0].name.as_str(), calendars[0].shown, calendars[1].shown), ("eu@outlook.com", "Calendário", true, false));
        let entries = microsoft_events(
            &json(
                r#"{"value":[
                {"id":"a","subject":"Reunião","isAllDay":false,"start":{"dateTime":"2026-12-24T17:00:00.0000000","timeZone":"UTC"},"end":{"dateTime":"2026-12-24T17:30:00.0000000","timeZone":"UTC"},"location":{"displayName":"Teams"},"onlineMeeting":{"joinUrl":"https://teams.live.com/meet/123"}},
                {"id":"b","subject":"Viagem","isAllDay":true,"start":{"dateTime":"2026-12-26T00:00:00.0000000","timeZone":"UTC"},"end":{"dateTime":"2026-12-28T00:00:00.0000000","timeZone":"UTC"}},
                {"id":"c","subject":"Cancelada","isCancelled":true,"start":{"dateTime":"2026-12-24T19:00:00"},"end":{"dateTime":"2026-12-24T20:00:00"}}]}"#,
            ),
            "Calendário",
            NOON,
            NOON + 10 * DAY,
            &ZONE,
        );
        assert_eq!(entries.len(), 2);
        assert_eq!((entries[0].event.time.as_str(), entries[0].link.as_str()), ("14:00", "https://teams.live.com/meet/123"));
        assert_eq!((entries[1].event.day.as_str(), entries[1].event.end_day.as_str()), ("2026-12-26", "2026-12-27"));
    }

    #[test]
    fn respostas_estranhas_nao_viram_eventos() {
        for raw in ["{}", r#"{"items":3}"#, r#"{"items":[1,{}]}"#, r#"{"items":[{"start":{},"end":{}}]}"#, r#"{"items":[{"start":{"date":"x"},"end":{"date":"y"}}]}"#] {
            assert!(google_events(&json(raw), "x", 0, i64::MAX, &ZONE).is_empty());
        }
        assert!(microsoft_events(&json(r#"{"value":[{"start":{"dateTime":""},"end":{}}]}"#), "x", 0, i64::MAX, &ZONE).is_empty());
    }
}
