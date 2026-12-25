//! Leitura de calendários no formato iCalendar (`.ics`), com repetições, exceções e fusos horários.
//!
//! O leitor só procura os campos conhecidos. Horários são tratados como segundos desde 1970: os do calendário
//! ("de parede") viram horários reais pelo fuso do evento ou, sem ele, pelo fuso deste PC.

use std::collections::{BTreeSet, HashMap};

use crate::device_cards::{names, option};
use crate::web_feeds::public_https_url;
use crate::gadgets_hub::sanitize_plain_text;
use tokibi_contracts::gadgets_hub::{GadgetsAgendaEventV1, GadgetsAgendaStateV1, GadgetsWidgetPlacementV1};

const DAY: i64 = 86_400;
/// Eventos lidos de um calendário e ocorrências mostradas.
const MAX_SOURCE_EVENTS: usize = 20_000;
const MAX_OCCURRENCES: usize = 120;
/// Períodos percorridos em uma repetição, o bastante para um evento diário de 50 anos.
const MAX_PERIODS: i64 = 20_000;

/// Fuso horário deste PC.
pub struct LocalZone<'a> {
    /// Converte um horário de parede em horário real.
    pub to_epoch: &'a dyn Fn(i64) -> i64,
    /// Converte um horário real em horário de parede.
    pub to_wall: &'a dyn Fn(i64) -> i64,
}

/// Ocorrência de um evento e o endereço da reunião, que não vai para as telas.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AgendaEntry {
    pub event: GadgetsAgendaEventV1,
    pub link: String,
}

/// Dias desde 1970 de uma data do calendário gregoriano.
#[must_use]
pub fn days_from_civil(year: i64, month: i64, day: i64) -> i64 {
    let year = if month <= 2 { year - 1 } else { year };
    let era = year.div_euclid(400);
    let yoe = year - era * 400;
    let doy = (153 * (month + if month > 2 { -3 } else { 9 }) + 2) / 5 + day - 1;
    era * 146_097 + yoe * 365 + yoe / 4 - yoe / 100 + doy - 719_468
}

/// Ano, mês e dia de `days` desde 1970.
#[must_use]
pub fn civil_from_days(days: i64) -> (i64, i64, i64) {
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    (yoe + era * 400 + i64::from(month <= 2), month, doy - (153 * mp + 2) / 5 + 1)
}

fn month_days(year: i64, month: i64) -> i64 {
    let (next_year, next) = if month == 12 { (year + 1, 1) } else { (year, month + 1) };
    days_from_civil(next_year, next, 1) - days_from_civil(year, month, 1)
}

/// Dia da semana de `days`, com segunda igual a 0.
fn weekday(days: i64) -> i64 {
    (days + 3).rem_euclid(7)
}

/// Campo do arquivo: nome, parâmetros e valor.
struct Field<'a> {
    name: String,
    params: &'a str,
    value: &'a str,
}

impl<'a> Field<'a> {
    fn parse(line: &'a str) -> Option<Self> {
        // Um parâmetro entre aspas pode trazer dois-pontos.
        let mut quoted = false;
        let colon = line.find(|c| {
            quoted ^= c == '"';
            c == ':' && !quoted
        })?;
        let (head, value) = (&line[..colon], &line[colon + 1..]);
        let (name, params) = head.split_once(';').unwrap_or((head, ""));
        Some(Self { name: name.to_ascii_uppercase(), params, value })
    }

    fn param(&self, key: &str) -> Option<&'a str> {
        self.params.split(';').filter_map(|item| item.split_once('=')).find(|(name, _)| name.eq_ignore_ascii_case(key)).map(|(_, value)| value.trim_matches('"'))
    }
}

/// Texto com os escapes do formato desfeitos.
fn plain(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    let mut chars = value.chars();
    while let Some(c) = chars.next() {
        match if c == '\\' { chars.next() } else { out.push(c); continue } {
            Some('n' | 'N') => out.push('\n'),
            Some(other) => out.push(other),
            None => {}
        }
    }
    out
}

/// Horário de parede e a forma como foi escrito.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Stamp {
    wall: i64,
    date_only: bool,
    utc: bool,
}

/// Lê `20261223`, `20261223T140000` ou `20261223T140000Z`.
fn stamp(raw: &str) -> Option<Stamp> {
    let raw = raw.trim();
    let number = |range: std::ops::Range<usize>| raw.get(range).filter(|text| text.bytes().all(|b| b.is_ascii_digit()))?.parse::<i64>().ok();
    let (year, month, day) = (number(0..4)?, number(4..6)?, number(6..8)?);
    if !(1_900..=2_200).contains(&year) || !(1..=12).contains(&month) || !(1..=month_days(year, month)).contains(&day) {
        return None;
    }
    let days = days_from_civil(year, month, day) * DAY;
    if raw.len() == 8 {
        return Some(Stamp { wall: days, date_only: true, utc: false });
    }
    let (hour, minute, second) = (number(9..11)?, number(11..13)?, number(13..15).unwrap_or(0));
    if hour > 23 || minute > 59 {
        return None;
    }
    Some(Stamp { wall: days + hour * 3_600 + minute * 60 + second.min(59), date_only: false, utc: raw.ends_with('Z') })
}

/// Lê uma duração como `P1DT2H30M`.
fn duration(raw: &str) -> Option<i64> {
    let mut total = 0;
    let mut number = 0_i64;
    for c in raw.trim().trim_start_matches(['+', 'P']).chars() {
        match c {
            '0'..='9' => number = number.checked_mul(10)?.checked_add(i64::from(c as u8 - b'0'))?.min(1_000_000),
            'T' => {}
            _ => {
                total += number * match c { 'W' => 7 * DAY, 'D' => DAY, 'H' => 3_600, 'M' => 60, 'S' => 1, _ => return None };
                number = 0;
            }
        }
    }
    Some(total)
}

/// Lê um deslocamento como `-0300`.
fn offset(raw: &str) -> Option<i64> {
    let raw = raw.trim();
    let digits = raw.trim_start_matches(['+', '-']);
    let part = |range: std::ops::Range<usize>| digits.get(range)?.parse::<i64>().ok();
    let seconds = part(0..2)? * 3_600 + part(2..4)? * 60 + part(4..6).unwrap_or(0);
    Some(if raw.starts_with('-') { -seconds } else { seconds })
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Every {
    Day,
    Week,
    Month,
    Year,
}

/// Regra de repetição. Regras com partes que não entendemos são recusadas, para nenhum evento aparecer no dia errado.
#[derive(Debug, Clone)]
struct Rule {
    every: Every,
    interval: i64,
    count: Option<usize>,
    until: Option<Stamp>,
    /// Posição no mês ou no ano (0 = todas) e dia da semana.
    week_days: Vec<(i64, i64)>,
    month_days: Vec<i64>,
    months: Vec<i64>,
    positions: Vec<i64>,
    week_start: i64,
}

fn week_day(code: &str) -> Option<i64> {
    ["MO", "TU", "WE", "TH", "FR", "SA", "SU"].iter().position(|name| code.eq_ignore_ascii_case(name)).and_then(|at| i64::try_from(at).ok())
}

impl Rule {
    fn parse(raw: &str) -> Option<Self> {
        let mut every = None;
        let mut rule = Self {
            every: Every::Day,
            interval: 1,
            count: None,
            until: None,
            week_days: Vec::new(),
            month_days: Vec::new(),
            months: Vec::new(),
            positions: Vec::new(),
            week_start: 0,
        };
        let numbers = |value: &str| value.split(',').map(|item| item.trim().parse::<i64>().ok()).collect::<Option<Vec<_>>>();
        for (key, value) in raw.split(';').filter_map(|item| item.split_once('=')) {
            match key.trim().to_ascii_uppercase().as_str() {
                "FREQ" => {
                    every = Some(match value.to_ascii_uppercase().as_str() {
                        "DAILY" => Every::Day,
                        "WEEKLY" => Every::Week,
                        "MONTHLY" => Every::Month,
                        "YEARLY" => Every::Year,
                        _ => return None,
                    });
                }
                "INTERVAL" => rule.interval = value.parse().ok().filter(|n| (1..=1_000).contains(n))?,
                "COUNT" => rule.count = Some(value.parse().ok()?),
                "UNTIL" => rule.until = Some(stamp(value)?),
                "WKST" => rule.week_start = week_day(value)?,
                "BYMONTH" => rule.months = numbers(value)?,
                "BYMONTHDAY" => rule.month_days = numbers(value)?,
                "BYSETPOS" => rule.positions = numbers(value)?,
                "BYDAY" => {
                    for item in value.split(',') {
                        let item = item.trim();
                        let cut = item.len().checked_sub(2).filter(|cut| item.is_char_boundary(*cut))?;
                        let (nth, code) = item.split_at(cut);
                        let nth = if nth.is_empty() { 0 } else { nth.trim_start_matches('+').parse().ok()? };
                        rule.week_days.push((nth, week_day(code)?));
                    }
                }
                "BYHOUR" | "BYMINUTE" | "BYSECOND" | "BYYEARDAY" | "BYWEEKNO" => return None,
                _ => {}
            }
        }
        rule.every = every?;
        Some(rule)
    }

    /// Dias do mês escolhidos por `BYMONTHDAY` e `BYDAY`, ou o dia `fallback`.
    fn in_month(&self, year: i64, month: i64, fallback: i64) -> Vec<i64> {
        let first = days_from_civil(year, month, 1);
        let size = month_days(year, month);
        let by_number = |day: i64| self.month_days.is_empty() || self.month_days.iter().any(|want| *want == day || size + 1 + want == day);
        if self.month_days.is_empty() && self.week_days.is_empty() {
            // Um mês sem o dia 31 não ganha outro dia no lugar.
            return if fallback <= size { vec![first + fallback - 1] } else { Vec::new() };
        }
        (1..=size)
            .filter(|day| by_number(*day))
            .filter(|day| {
                self.week_days.is_empty()
                    || self.week_days.iter().any(|(nth, want)| {
                        weekday(first + day - 1) == *want
                            && (*nth == 0 || *nth == (day - 1) / 7 + 1 || *nth == -((size - day) / 7 + 1))
                    })
            })
            .map(|day| first + day - 1)
            .collect()
    }

    /// Horários de parede da repetição, até `limit`. O primeiro é sempre `start`.
    fn walls(&self, start: i64, limit: i64) -> Vec<i64> {
        let day = start.div_euclid(DAY);
        let time = start.rem_euclid(DAY);
        let (year, month, month_day) = civil_from_days(day);
        let month_ok = |days: i64| self.months.is_empty() || self.months.contains(&civil_from_days(days).1);
        let mut out = vec![start];
        for period in 0..MAX_PERIODS {
            let step = period * self.interval;
            let (first, mut days) = match self.every {
                Every::Day => {
                    let at = day + step;
                    let fits = (self.week_days.is_empty() || self.week_days.iter().any(|(_, want)| *want == weekday(at)))
                        && (self.month_days.is_empty() || self.month_days.contains(&civil_from_days(at).2));
                    (at, if fits { vec![at] } else { Vec::new() })
                }
                Every::Week => {
                    let monday = day - (weekday(day) - self.week_start).rem_euclid(7) + step * 7;
                    let wanted = if self.week_days.is_empty() { vec![weekday(day)] } else { self.week_days.iter().map(|(_, want)| *want).collect() };
                    (monday, wanted.iter().map(|want| monday + (want - self.week_start).rem_euclid(7)).collect())
                }
                Every::Month => {
                    let index = year * 12 + month - 1 + step;
                    let (y, m) = (index.div_euclid(12), index.rem_euclid(12) + 1);
                    (days_from_civil(y, m, 1), self.in_month(y, m, month_day))
                }
                Every::Year => {
                    let y = year + step;
                    let months = if self.months.is_empty() { vec![month] } else { self.months.clone() };
                    let valid = months.into_iter().filter(|m| (1..=12).contains(m));
                    (days_from_civil(y, 1, 1), valid.flat_map(|m| self.in_month(y, m, month_day)).collect())
                }
            };
            if first * DAY > limit {
                break;
            }
            days.sort_unstable();
            days.dedup();
            days.retain(|at| month_ok(*at));
            if !self.positions.is_empty() {
                let size = i64::try_from(days.len()).unwrap_or(0);
                let mut at = 0;
                days.retain(|_| {
                    at += 1;
                    self.positions.iter().any(|want| *want == at || size + 1 + want == at)
                });
            }
            for wall in days.into_iter().map(|at| at * DAY + time).filter(|wall| *wall > start) {
                if self.count.is_some_and(|count| out.len() >= count) || wall > limit {
                    return out;
                }
                out.push(wall);
            }
        }
        out
    }
}

/// Período de um fuso: a partir de `start`, em horário de parede, vale `to`.
struct Shift {
    start: i64,
    rule: Option<Rule>,
    from: i64,
    to: i64,
}

impl Shift {
    /// Último início deste período até `wall`.
    fn onset(&self, wall: i64) -> Option<i64> {
        let Some(rule) = &self.rule else {
            return (self.start <= wall).then_some(self.start);
        };
        // As regras de horário de verão são anuais, então bastam os dois últimos anos.
        let (year, _, _) = civil_from_days(wall.div_euclid(DAY));
        let (first_year, month, day) = civil_from_days(self.start.div_euclid(DAY));
        let time = self.start.rem_euclid(DAY);
        let months = if rule.months.is_empty() { vec![month] } else { rule.months.clone() };
        [year, year - 1]
            .into_iter()
            .filter(|year| *year >= first_year)
            .flat_map(|year| months.iter().filter(|m| (1..=12).contains(*m)).flat_map(move |m| rule.in_month(year, *m, day)))
            .map(|days| days * DAY + time)
            .filter(|at| *at >= self.start && *at <= wall && rule.until.is_none_or(|until| *at <= until.wall + DAY))
            .max()
            .or_else(|| rule.until.filter(|_| self.start <= wall).map(|_| self.start))
    }
}

/// Deslocamento do fuso no horário de parede `wall`.
fn zone_offset(shifts: &[Shift], wall: i64) -> Option<i64> {
    let current = shifts.iter().filter_map(|shift| shift.onset(wall).map(|at| (at, shift.to))).max_by_key(|(at, _)| *at);
    current.map(|(_, to)| to).or_else(|| shifts.first().map(|shift| shift.from))
}

/// Evento como escrito no arquivo.
#[derive(Default)]
struct Source {
    uid: String,
    title: String,
    location: String,
    link: String,
    start: Option<(Stamp, String)>,
    end: Option<(Stamp, String)>,
    length: Option<i64>,
    rule: Option<String>,
    extra: Vec<(Stamp, String)>,
    skipped: Vec<(Stamp, String)>,
    replaces: Option<(Stamp, String)>,
    cancelled: bool,
}

/// Serviços de reunião cujo endereço o PC pode abrir.
fn meeting_host(host: &str) -> bool {
    let within = |domain: &str| host == domain || host.strip_suffix(domain).is_some_and(|rest| rest.ends_with('.'));
    matches!(host, "meet.google.com" | "teams.microsoft.com" | "teams.live.com" | "teams.cloud.microsoft" | "meet.jit.si" | "whereby.com" | "discord.gg" | "discord.com")
        || within("zoom.us")
        || within("webex.com")
}

/// Primeiro endereço de reunião conhecido em `text`.
#[must_use]
pub fn meeting_link(text: &str) -> Option<String> {
    text.match_indices("https://").find_map(|(at, _)| {
        let rest = &text[at..];
        let end = rest.find(|c: char| c.is_whitespace() || c.is_control() || matches!(c, '"' | '\'' | '<' | '>' | ')' | ']' | '\\')).unwrap_or(rest.len());
        let url = rest[..end].trim_end_matches(['.', ',', ';']);
        let host = url[8..].split(['/', '?', '#']).next()?.to_ascii_lowercase();
        (url.len() <= 1_024 && url.is_ascii() && url.len() > host.len() + 9 && meeting_host(&host)).then(|| url.to_owned())
    })
}

/// Endereço `.ics` em um texto copiado do Google Agenda, do Outlook ou de outro serviço.
///
/// O Outlook mostra dois endereços lado a lado, e o da página (`.html`) é trocado pelo do calendário.
///
/// # Retorno
/// O endereço em `https`, ou `None` se o texto não é o endereço de um calendário.
#[must_use]
pub fn copied_calendar_link(text: &str) -> Option<String> {
    let text = text.trim();
    let url = match text.get(..9) {
        Some(scheme) if scheme.eq_ignore_ascii_case("webcal://") => format!("https://{}", &text[9..]),
        _ => text.to_owned(),
    };
    let (host, path) = public_https_url(&url)?;
    let file = path.split('?').next().unwrap_or("");
    if file.to_ascii_lowercase().ends_with(".ics") {
        return Some(url);
    }
    let published = host.starts_with("outlook.") && file.contains("/calendar/") && file.to_ascii_lowercase().ends_with(".html");
    if published {
        let folder = file.rsplit_once('/').map(|(folder, _)| folder)?;
        return Some(format!("https://{host}{folder}/calendar.ics"));
    }
    // O `webcal` já diz que é um calendário, mesmo sem a extensão.
    (url.len() != text.len()).then_some(url)
}

/// Nome que o próprio calendário informa, ou vazio.
#[must_use]
pub fn calendar_title(raw: &str) -> String {
    // O nome fica no começo do arquivo, antes dos compromissos.
    let head = raw.split("BEGIN:VEVENT").next().unwrap_or("").replace("\r\n", "\n").replace("\n ", "");
    head.lines().find_map(|line| line.strip_prefix("X-WR-CALNAME:")).map(|name| sanitize_plain_text(&plain(name), 32)).unwrap_or_default()
}

/// Lê um calendário e devolve as ocorrências que terminam depois de `from` e começam antes de `to`.
///
/// # Parâmetros
/// - `raw`: conteúdo do arquivo (entrada).
/// - `calendar`: nome dado ao calendário (entrada).
/// - `zone`: fuso deste PC, usado nos eventos sem fuso e nos rótulos (entrada).
///
/// # Retorno
/// `None` quando o texto não é um calendário.
#[must_use]
pub fn parse_calendar(raw: &str, calendar: &str, from: i64, to: i64, zone: &LocalZone<'_>) -> Option<Vec<AgendaEntry>> {
    if !raw.trim_start_matches('\u{feff}').trim_start().get(..15)?.eq_ignore_ascii_case("BEGIN:VCALENDAR") {
        return None;
    }
    // Uma linha iniciada por espaço continua a anterior.
    let text = raw.replace("\r\n", "\n").replace("\n ", "").replace("\n\t", "");
    let mut zones: HashMap<String, Vec<Shift>> = HashMap::new();
    let mut events: Vec<Source> = Vec::new();
    let mut stack: Vec<String> = Vec::new();
    let mut zone_name = String::new();
    let mut shift: (Option<Stamp>, Option<i64>, Option<i64>, Option<Rule>) = (None, None, None, None);
    let mut event = Source::default();
    for field in text.lines().filter_map(Field::parse) {
        let inside = stack.last().map_or("", String::as_str);
        match (field.name.as_str(), inside) {
            ("BEGIN", _) => {
                let name = field.value.trim().to_ascii_uppercase();
                match name.as_str() {
                    "VEVENT" => event = Source::default(),
                    "STANDARD" | "DAYLIGHT" => shift = (None, None, None, None),
                    _ => {}
                }
                stack.push(name);
            }
            ("END", _) => {
                match stack.pop().as_deref() {
                    Some("VEVENT") if events.len() < MAX_SOURCE_EVENTS => events.push(std::mem::take(&mut event)),
                    Some("STANDARD" | "DAYLIGHT") => {
                        if let (Some(start), Some(from), Some(to), rule) = std::mem::take(&mut shift) {
                            zones.entry(zone_name.clone()).or_default().push(Shift { start: start.wall, rule, from, to });
                        }
                    }
                    _ => {}
                }
            }
            ("TZID", "VTIMEZONE") => zone_name = field.value.trim().to_owned(),
            ("DTSTART", "STANDARD" | "DAYLIGHT") => shift.0 = stamp(field.value),
            ("TZOFFSETFROM", "STANDARD" | "DAYLIGHT") => shift.1 = offset(field.value),
            ("TZOFFSETTO", "STANDARD" | "DAYLIGHT") => shift.2 = offset(field.value),
            ("RRULE", "STANDARD" | "DAYLIGHT") => shift.3 = Rule::parse(field.value),
            (name, "VEVENT") => {
                let zone_id = || field.param("TZID").unwrap_or("").to_owned();
                let one = || stamp(field.value).map(|at| (at, zone_id()));
                let many = || field.value.split(',').filter_map(|item| stamp(item.split('/').next()?).map(|at| (at, zone_id())));
                match name {
                    "UID" => event.uid = field.value.trim().to_owned(),
                    "SUMMARY" => event.title = sanitize_plain_text(&plain(field.value), 120),
                    "STATUS" => event.cancelled = field.value.trim().eq_ignore_ascii_case("CANCELLED"),
                    "DTSTART" => event.start = one(),
                    "DTEND" => event.end = one(),
                    "DURATION" => event.length = duration(field.value),
                    "RRULE" => event.rule = Some(field.value.to_owned()),
                    "RDATE" => event.extra.extend(many()),
                    "EXDATE" => event.skipped.extend(many()),
                    "RECURRENCE-ID" => event.replaces = one(),
                    "LOCATION" | "DESCRIPTION" | "URL" | "X-GOOGLE-CONFERENCE" | "X-MICROSOFT-SKYPETEAMSMEETINGURL" => {
                        let text = plain(field.value);
                        if event.link.is_empty() {
                            event.link = meeting_link(&text).unwrap_or_default();
                        }
                        // Um endereço no campo do local vira o botão de entrar, e não um texto comprido.
                        if name == "LOCATION" && !text.trim_start().starts_with("https://") {
                            event.location = sanitize_plain_text(&text, 120);
                        }
                    }
                    _ => {}
                }
            }
            _ => {}
        }
    }

    let epoch_of = |at: Stamp, wall: i64, zone_id: &str| {
        if at.utc {
            wall
        } else {
            match zones.get(zone_id).filter(|_| !at.date_only).and_then(|shifts| zone_offset(shifts, wall)) {
                Some(offset) => wall - offset,
                None => (zone.to_epoch)(wall),
            }
        }
    };
    // Uma ocorrência alterada substitui a original, mesmo quando foi levada para outro dia ou cancelada.
    let replaced: BTreeSet<(String, i64)> = events
        .iter()
        .filter_map(|item| item.replaces.as_ref().map(|(at, id)| (item.uid.clone(), epoch_of(*at, at.wall, id))))
        .collect();
    let mut out = Vec::new();
    for item in &events {
        let Some((start, zone_id)) = &item.start else { continue };
        if item.cancelled {
            continue;
        }
        // Fim em horário de parede, para um evento de dia inteiro ter sempre dias completos.
        let length = item.length.unwrap_or_else(|| match &item.end {
            Some((end, end_zone)) if !start.date_only && !end.date_only => {
                epoch_of(*end, end.wall, end_zone) - epoch_of(*start, start.wall, zone_id)
            }
            Some((end, _)) => end.wall - start.wall,
            None => if start.date_only { DAY } else { 0 },
        });
        let length = length.clamp(if start.date_only { DAY } else { 0 }, 366 * DAY);
        let rule = item.rule.as_deref().filter(|_| item.replaces.is_none()).and_then(Rule::parse);
        let mut walls = match &rule {
            Some(rule) => rule.walls(start.wall, to + DAY),
            None => vec![start.wall],
        };
        if let Some(until) = rule.and_then(|rule| rule.until) {
            walls.retain(|wall| {
                *wall == start.wall
                    || if until.utc { epoch_of(*start, *wall, zone_id) <= until.wall }
                    else { *wall <= until.wall + if until.date_only { DAY - 1 } else { 0 } }
            });
        }
        let mut starts: Vec<(i64, i64)> = walls.into_iter().map(|wall| (wall, epoch_of(*start, wall, zone_id))).collect();
        starts.extend(item.extra.iter().map(|(at, id)| (at.wall, epoch_of(*at, at.wall, id))));
        let skipped: BTreeSet<i64> = item.skipped.iter().map(|(at, id)| epoch_of(*at, at.wall, id)).collect();
        for (wall, begin) in starts {
            let finish = if start.date_only { (zone.to_epoch)(wall + length) } else { begin + length };
            let over = if finish == begin { finish < from } else { finish <= from };
            if over || begin >= to || skipped.contains(&begin) || (item.replaces.is_none() && replaced.contains(&(item.uid.clone(), begin))) {
                continue;
            }
            out.push(occurrence(calendar, &item.uid, &item.title, item.location.clone(), item.link.clone(), (begin, finish, start.date_only), zone));
        }
    }
    sort_entries(&mut out);
    out.truncate(MAX_OCCURRENCES);
    Some(out)
}

/// Monta a ocorrência de um evento, com os textos de dia e hora no fuso deste PC.
///
/// # Parâmetros
/// - `uid`: código do evento no calendário de origem, usado para montar o código da ocorrência (entrada).
/// - `link`: endereço da reunião, ou vazio (entrada).
/// - `(begin, finish, all_day)`: início, fim e se dura o dia inteiro (entrada).
#[must_use]
pub fn occurrence(
    calendar: &str,
    uid: &str,
    title: &str,
    location: String,
    link: String,
    (begin, finish, all_day): (i64, i64, bool),
    zone: &LocalZone<'_>,
) -> AgendaEntry {
    let (day, time) = labels((zone.to_wall)(begin), all_day);
    // O último instante de um evento de dia inteiro é a meia-noite seguinte.
    let (end_day, end_time) = labels((zone.to_wall)(finish) - i64::from(all_day), all_day);
    AgendaEntry {
        event: GadgetsAgendaEventV1 {
            id: event_id(calendar, uid, begin),
            title: if title.is_empty() { "Sem título".to_owned() } else { title.to_owned() },
            calendar: calendar.to_owned(),
            location,
            start: begin,
            end: finish,
            all_day,
            day,
            time,
            end_day,
            end_time,
            link: !link.is_empty(),
        },
        link,
    }
}

/// Ordena por início. No mesmo horário, o que dura o dia inteiro vem primeiro.
pub fn sort_entries(entries: &mut [AgendaEntry]) {
    entries.sort_by(|a, b| (a.event.start, !a.event.all_day, a.event.end, &a.event.title).cmp(&(b.event.start, !b.event.all_day, b.event.end, &b.event.title)));
}

/// Data `AAAA-MM-DD` e hora `HH:MM`, vazia em um evento de dia inteiro.
fn labels(wall: i64, date_only: bool) -> (String, String) {
    let (year, month, day) = civil_from_days(wall.div_euclid(DAY));
    let minutes = wall.rem_euclid(DAY) / 60;
    let time = if date_only { String::new() } else { format!("{:02}:{:02}", minutes / 60, minutes % 60) };
    (format!("{year:04}-{month:02}-{day:02}"), time)
}

/// Código da ocorrência, igual a cada leitura do mesmo calendário (FNV-1a de 64 bits).
fn event_id(calendar: &str, uid: &str, start: i64) -> String {
    let hash = calendar.bytes().chain([0]).chain(uid.bytes()).chain(start.to_be_bytes()).fold(0xcbf2_9ce4_8422_2325_u64, |hash, byte| (hash ^ u64::from(byte)).wrapping_mul(0x0100_0000_01b3));
    format!("{hash:016x}")
}

/// Eventos que o cartão mostra: dos calendários escolhidos, ainda não terminados e dentro do prazo.
#[must_use]
pub fn card_events<'a>(card: &GadgetsWidgetPlacementV1, agenda: &'a GadgetsAgendaStateV1, now: i64) -> Vec<&'a GadgetsAgendaEventV1> {
    let wanted = names(option(card, "calendars"));
    let days = card.options.get("days").filter(|_| card.widget_type == "agenda").and_then(|raw| raw.trim().parse::<i64>().ok()).unwrap_or(if card.widget_type == "agenda" { 7 } else { 60 });
    let limit = now + days.clamp(1, 60) * DAY;
    agenda
        .events
        .iter()
        .filter(|event| wanted.is_empty() || wanted.contains(&event.calendar.to_lowercase()))
        .filter(|event| (event.end > now || event.start >= now) && event.start < limit)
        .collect()
}

/// Evento em destaque: o que está acontecendo ou o próximo. Um evento de dia inteiro só aparece se não houver outro.
#[must_use]
pub fn next_event<'a>(events: &[&'a GadgetsAgendaEventV1]) -> Option<&'a GadgetsAgendaEventV1> {
    events.iter().find(|event| !event.all_day).or_else(|| events.first()).copied()
}

/// Tempo até o evento começar ou terminar, como `em 25 min` ou `faltam 1 h 10 min`.
#[must_use]
pub fn event_countdown(event: &GadgetsAgendaEventV1, now: i64) -> String {
    let running = event.start <= now;
    if event.all_day && running {
        return "Hoje".to_owned();
    }
    // Arredonda para cima, para "em 0 min" nunca aparecer antes da hora.
    let minutes = ((if running { event.end } else { event.start }) - now + 59).max(0) / 60;
    let text = match minutes {
        0 => return "Agora".to_owned(),
        1..=59 => format!("{minutes} min"),
        60..=1_439 if minutes % 60 == 0 => format!("{} h", minutes / 60),
        60..=1_439 => format!("{} h {} min", minutes / 60, minutes % 60),
        1_440..=2_879 => "1 dia".to_owned(),
        _ => format!("{} dias", minutes / 1_440),
    };
    format!("{} {text}", if running { "termina em" } else { "em" })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Brasília, sem horário de verão.
    fn read(body: &str, from: &str, to: &str) -> Vec<AgendaEntry> {
        let zone = LocalZone { to_epoch: &|wall| wall + 10_800, to_wall: &|epoch| epoch - 10_800 };
        let at = |text: &str| stamp(text).unwrap().wall;
        parse_calendar(&format!("BEGIN:VCALENDAR\r\n{}END:VCALENDAR\r\n", body.replace('\n', "\r\n")), "Trabalho", at(from), at(to), &zone).unwrap()
    }

    fn whens(entries: &[AgendaEntry]) -> Vec<String> {
        entries.iter().map(|item| format!("{} {}", item.event.day, item.event.time).trim().to_owned()).collect()
    }

    const NEW_YORK: &str = "BEGIN:VTIMEZONE\nTZID:America/New_York\nBEGIN:DAYLIGHT\nTZOFFSETFROM:-0500\nTZOFFSETTO:-0400\nDTSTART:20070311T020000\nRRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU\nEND:DAYLIGHT\nBEGIN:STANDARD\nTZOFFSETFROM:-0400\nTZOFFSETTO:-0500\nDTSTART:20071104T020000\nRRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU\nEND:STANDARD\nEND:VTIMEZONE\n";

    #[test]
    fn reconhece_o_endereco_copiado() {
        let google = "https://calendar.google.com/calendar/ical/eu%40gmail.com/private-0a1b/basic.ics";
        assert_eq!(copied_calendar_link(&format!("  {google}\n")).as_deref(), Some(google));
        let outlook = "https://outlook.live.com/owa/calendar/0-1/2-3/cid-9F/";
        for page in ["index.html", "calendar.html", "calendar.ics"] {
            assert_eq!(copied_calendar_link(&format!("{outlook}{page}")), Some(format!("{outlook}calendar.ics")));
        }
        assert_eq!(copied_calendar_link("webcal://p01.icloud.com/published/2/MTIz").as_deref(), Some("https://p01.icloud.com/published/2/MTIz"));
        for other in ["", "comprar pão", "https://calendar.google.com/calendar/embed?src=eu", "http://a.com/x.ics", "https://192.168.0.2/x.ics", "https://site.com/pagina.html"] {
            assert_eq!(copied_calendar_link(other), None, "{other}");
        }
        assert_eq!(calendar_title("BEGIN:VCALENDAR\r\nX-WR-CALNAME:Trabalho\\, casa\r\nBEGIN:VEVENT\r\nX-WR-CALNAME:nao\r\n"), "Trabalho, casa");
        assert_eq!(calendar_title("BEGIN:VCALENDAR\nBEGIN:VEVENT\n"), "");
    }

    #[test]
    fn datas_vao_e_voltam() {
        for days in [-1, 0, 59, 11_016, 20_810] {
            let (y, m, d) = civil_from_days(days);
            assert_eq!(days_from_civil(y, m, d), days);
        }
        assert_eq!((weekday(days_from_civil(2026, 12, 23)), month_days(2028, 2)), (2, 29));
        assert!(stamp("20260230").is_none() && stamp("2026x101").is_none() && stamp("é0261223").is_none());
        assert_eq!((duration("P1DT2H30M"), offset("-0330")), (Some(95_400), Some(-12_600)));
    }

    #[test]
    fn le_utc_fuso_local_e_dia_inteiro() {
        let list = read(
            &format!("{NEW_YORK}BEGIN:VEVENT\nUID:a\nDTSTART:20261223T170000Z\nDTEND:20261223T173000Z\nSUMMARY:Reunião\\, com vír\n gula\nLOCATION:Sala 2\nEND:VEVENT\nBEGIN:VEVENT\nUID:b\nDTSTART;TZID=\"America/New_York\":20261223T100000\nDURATION:PT1H\nEND:VEVENT\nBEGIN:VEVENT\nUID:c\nDTSTART;VALUE=DATE:20261223\nDTEND;VALUE=DATE:20261225\nSUMMARY:Férias\nEND:VEVENT\nBEGIN:VEVENT\nUID:d\nDTSTART:20261223T080000\nDTEND:20261223T090000\nSUMMARY:x\nSTATUS:CANCELLED\nEND:VEVENT\n"),
            "20261223", "20261226",
        );
        assert_eq!(whens(&list), ["2026-12-23", "2026-12-23 12:00", "2026-12-23 14:00"]);
        assert_eq!((list[0].event.end_day.as_str(), list[0].event.end - list[0].event.start), ("2026-12-24", 2 * DAY));
        assert_eq!((list[2].event.title.as_str(), list[2].event.location.as_str()), ("Reunião, com vírgula", "Sala 2"));
        assert_eq!(list[1].event.title, "Sem título");
    }

    #[test]
    fn horario_de_verao_muda_a_hora_local() {
        let list = read(&format!("{NEW_YORK}BEGIN:VEVENT\nUID:a\nDTSTART;TZID=America/New_York:20260303T090000\nRRULE:FREQ=WEEKLY\nEND:VEVENT\n"), "20260301", "20260320");
        assert_eq!(whens(&list), ["2026-03-03 11:00", "2026-03-10 10:00", "2026-03-17 10:00"]);
    }

    #[test]
    fn repeticoes() {
        let when = |start: &str, rule: &str, from: &str, to: &str| whens(&read(&format!("BEGIN:VEVENT\nUID:a\nDTSTART;VALUE=DATE:{start}\nRRULE:{rule}\nEND:VEVENT\n"), from, to));
        assert_eq!(when("20200101", "FREQ=DAILY;INTERVAL=2", "20261222T120000", "20261226"), ["2026-12-23", "2026-12-25"]);
        assert_eq!(when("20261221", "FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=4", "20261201", "20270201"), ["2026-12-21", "2026-12-23", "2026-12-25", "2026-12-28"]);
        assert_eq!(when("20261130", "FREQ=WEEKLY;INTERVAL=2;BYDAY=MO", "20261201T120000", "20270101"), ["2026-12-14", "2026-12-28"]);
        assert_eq!(when("20260131", "FREQ=MONTHLY", "20260101", "20260601"), ["2026-01-31", "2026-03-31", "2026-05-31"]);
        assert_eq!(when("20260130", "FREQ=MONTHLY;BYDAY=-1FR", "20260101", "20260401"), ["2026-01-30", "2026-02-27", "2026-03-27"]);
        assert_eq!(when("20260131", "FREQ=MONTHLY;BYMONTHDAY=-1", "20260201T120000", "20260401"), ["2026-02-28", "2026-03-31"]);
        assert_eq!(when("20260130", "FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1", "20260101", "20260301"), ["2026-01-30", "2026-02-27"]);
        assert_eq!(when("20240229", "FREQ=YEARLY", "20240101", "20290101"), ["2024-02-29", "2028-02-29"]);
        assert_eq!(when("20261220", "FREQ=DAILY;UNTIL=20261222", "20261201", "20270101"), ["2026-12-20", "2026-12-21", "2026-12-22"]);
        // Uma regra que não entendemos mostra só a primeira data.
        assert_eq!(when("20261220", "FREQ=DAILY;BYHOUR=9,10", "20261201", "20270101"), ["2026-12-20"]);
    }

    #[test]
    fn excecoes_e_ocorrencias_alteradas() {
        let list = read(
            "BEGIN:VEVENT\nUID:a\nDTSTART:20261221T120000Z\nDTEND:20261221T123000Z\nRRULE:FREQ=DAILY;UNTIL=20261225T120000Z\nEXDATE:20261222T120000Z\nSUMMARY:Diária\nEND:VEVENT\nBEGIN:VEVENT\nUID:a\nRECURRENCE-ID:20261223T120000Z\nDTSTART:20261223T150000Z\nDTEND:20261223T153000Z\nSUMMARY:Mudou\nEND:VEVENT\nBEGIN:VEVENT\nUID:a\nRECURRENCE-ID:20261224T120000Z\nDTSTART:20261224T120000Z\nSTATUS:CANCELLED\nEND:VEVENT\n",
            "20261220", "20270101",
        );
        assert_eq!(whens(&list), ["2026-12-21 09:00", "2026-12-23 12:00", "2026-12-25 09:00"]);
        assert_eq!(list[1].event.title, "Mudou");
    }

    #[test]
    fn so_servicos_de_reuniao_viram_link() {
        assert_eq!(meeting_link("Entre: https://us02web.zoom.us/j/123?pwd=a.\nSenha").as_deref(), Some("https://us02web.zoom.us/j/123?pwd=a"));
        assert_eq!(meeting_link("<https://exemplo.com/x> <https://meet.google.com/abc-defg-hij>").as_deref(), Some("https://meet.google.com/abc-defg-hij"));
        for bad in ["https://meet.google.com.mal.dev/x", "https://xzoom.us/j/1", "http://zoom.us/j/1", "https://zoom.us", "https://zoom.us@mal.dev/x", "https://"] {
            assert_eq!(meeting_link(bad), None, "{bad}");
        }
        let list = read("BEGIN:VEVENT\nUID:a\nDTSTART:20261223T170000Z\nLOCATION:https://meet.google.com/abc\nEND:VEVENT\n", "20261223", "20261224");
        assert!(list[0].event.link && list[0].event.location.is_empty() && list[0].link.ends_with("/abc"));
    }

    #[test]
    fn cartao_filtra_e_conta_o_tempo() {
        let mut card = crate::gadgets_hub::default_gadgets_config().pages[0].widgets[0].clone();
        card.widget_type = "agenda".into();
        card.options = [("days".to_owned(), "1".to_owned()), ("calendars".to_owned(), "casa, TRABALHO".to_owned())].into();
        let event = |calendar: &str, start: i64, end: i64, all_day: bool| GadgetsAgendaEventV1 { calendar: calendar.into(), start, end, all_day, ..GadgetsAgendaEventV1::default() };
        let agenda = GadgetsAgendaStateV1 { events: vec![event("Trabalho", 0, 90_000, true), event("Outro", 0, 9_000, false), event("Casa", 0, 1_000, false), event("Casa", 6_000, 9_000, false), event("Casa", 200_000, 200_100, false)], ..GadgetsAgendaStateV1::default() };
        let events = card_events(&card, &agenda, 1_000);
        assert_eq!(events.len(), 2);
        assert_eq!(event_countdown(next_event(&events).unwrap(), 1_000), "em 1 h 24 min");
        assert_eq!(event_countdown(events[1], 6_060), "termina em 49 min");
        assert_eq!(event_countdown(events[0], 1_000), "Hoje");
        // Um nome com vírgula vem em JSON.
        card.options.insert("calendars".to_owned(), r#"["Família, casa"]"#.to_owned());
        let agenda = GadgetsAgendaStateV1 { events: vec![event("Família, Casa", 2_000, 3_000, false), event("Casa", 2_000, 3_000, false)], ..GadgetsAgendaStateV1::default() };
        assert_eq!(card_events(&card, &agenda, 1_000).len(), 1);
    }

    #[test]
    fn texto_estranho_nao_derruba_a_leitura() {
        let zone = LocalZone { to_epoch: &|wall| wall, to_wall: &|epoch| epoch };
        assert!(parse_calendar("<html>", "x", 0, 1, &zone).is_none() && parse_calendar("", "x", 0, 1, &zone).is_none());
        let odd = "BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART:99999999T999999\nRRULE:FREQ=WEEKLY;BYDAY=é\nEND:VEVENT\nEND:X\nBEGIN:VEVENT\nDTSTART:20261223\nRRULE:FREQ=YEARLY;BYMONTH=13,-1\nDURATION:P99999999999999999999D\n";
        assert!(parse_calendar(odd, "x", 0, i64::from(u32::MAX), &zone).unwrap().is_empty());
    }
}
