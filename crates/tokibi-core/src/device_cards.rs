//! Regras dos cartões Home Assistant, Câmera, Pad MIDI, Pad OSC e Mixer externo, comuns ao Windows e à placa.

use std::net::Ipv4Addr;

use tokibi_contracts::gadgets_hub::{GadgetsDeckCommandV1, GadgetsDeviceStateV1, GadgetsHaEntityV1, GadgetsWidgetPlacementV1};

const MAX_ENTITIES: usize = 24;
const MAX_PADS: usize = 32;

pub(crate) fn option<'a>(card: &'a GadgetsWidgetPlacementV1, key: &str) -> &'a str {
    card.options.get(key).map_or("", |value| value.trim())
}

/// Nomes salvos separados por vírgula ou, quando um nome tem vírgula, em uma lista JSON. Vêm em minúsculas, para comparar.
pub(crate) fn names(raw: &str) -> Vec<String> {
    let list = if raw.trim_start().starts_with('[') { lines(raw) } else { raw.split(',').map(str::to_owned).collect() };
    list.iter().map(|name| name.trim().to_lowercase()).filter(|name| !name.is_empty()).collect()
}

/// Itens de uma opção de lista: um texto JSON do editor ou, em páginas antigas, uma linha por item.
pub(crate) fn lines(raw: &str) -> Vec<String> {
    let raw = raw.trim();
    if !raw.starts_with('[') {
        return raw.lines().map(|line| line.trim().to_owned()).filter(|line| !line.is_empty()).collect();
    }
    let mut out = Vec::new();
    let mut item: Option<String> = None;
    let mut chars = raw.chars();
    while let Some(c) = chars.next() {
        match (&mut item, c) {
            (None, '"') => item = Some(String::new()),
            (Some(_), '"') => out.extend(item.take()),
            (Some(text), '\\') => match chars.next() {
                Some('n' | 't' | 'r') => text.push(' '),
                Some('u') => {
                    let code: String = chars.by_ref().take(4).collect();
                    text.extend(u32::from_str_radix(&code, 16).ok().and_then(char::from_u32));
                }
                Some(other) => text.push(other),
                None => {}
            },
            (Some(text), c) => text.push(c),
            _ => {}
        }
    }
    out.into_iter().map(|line| line.trim().to_owned()).filter(|line| !line.is_empty()).collect()
}

/// Endereço de um aparelho da casa.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DeviceUrl {
    pub scheme: String,
    pub host: String,
    pub port: u16,
    /// Caminho iniciado por `/`.
    pub path: String,
    /// Usuário e senha escritos no endereço, ainda codificados.
    pub login: Option<(String, String)>,
}

/// Indica se o nome ou IP é da rede local. Fora dela, só conexões cifradas são aceitas.
fn local_host(host: &str) -> bool {
    match host.parse::<Ipv4Addr>() {
        Ok(ip) => ip.is_private() || ip.is_loopback() || ip.is_link_local(),
        Err(_) => !host.contains('.') || [".local", ".lan", ".home", ".internal", ".home.arpa"].iter().any(|end| host.ends_with(end)),
    }
}

/// Lê o endereço de um aparelho.
///
/// # Parâmetros
/// - `schemes`: protocolos aceitos, como `http` e `rtsp` (entrada).
///
/// # Retorno
/// `None` quando o endereço é inválido, ou quando sai da rede local sem ser `https`.
#[must_use]
pub fn device_url(raw: &str, schemes: &[&str]) -> Option<DeviceUrl> {
    let raw = raw.trim();
    if raw.len() > 512 || !raw.is_ascii() || raw.chars().any(|c| c.is_whitespace() || c.is_control() || matches!(c, '"' | '\'' | '<' | '>' | '\\')) {
        return None;
    }
    let (scheme, rest) = raw.split_once("://")?;
    let scheme = scheme.to_ascii_lowercase();
    if !schemes.contains(&scheme.as_str()) {
        return None;
    }
    let cut = rest.find(['/', '?', '#']).unwrap_or(rest.len());
    let (authority, path) = rest.split_at(cut);
    // A senha pode ter `@`; o servidor vem depois do último.
    let (login, server) = authority.rsplit_once('@').map_or((None, authority), |(login, server)| (Some(login), server));
    let login = login.map(|login| login.split_once(':').map_or((login.to_owned(), String::new()), |(user, pass)| (user.to_owned(), pass.to_owned())));
    let (host, port) = match server.split_once(':') {
        Some((host, port)) => (host, port.parse::<u16>().ok().filter(|port| *port > 0)?),
        None => (server, match scheme.as_str() { "https" => 443, "rtsp" => 554, "rtsps" => 322, _ => 80 }),
    };
    let host = host.to_ascii_lowercase();
    let named = !host.is_empty() && !host.starts_with('-') && host.split('.').all(|part| !part.is_empty() && part.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_'));
    if !named || !(matches!(scheme.as_str(), "https" | "rtsps") || local_host(&host)) {
        return None;
    }
    let path = path.split('#').next().unwrap_or("");
    Some(DeviceUrl { scheme, host, port, path: if path.starts_with('/') { path.to_owned() } else { format!("/{path}") }, login })
}

/// Confere o código de uma entidade, como `light.sala`.
#[must_use]
pub fn valid_entity(id: &str) -> bool {
    let part = |text: &str| !text.is_empty() && text.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_');
    id.len() <= 120 && id.split_once('.').is_some_and(|(domain, name)| part(domain) && part(name))
}

/// Entidades marcadas na opção `items`, como `(código, nome)`.
#[must_use]
pub fn chosen_entities(card: &GadgetsWidgetPlacementV1) -> Vec<(String, String)> {
    let mut out: Vec<(String, String)> = Vec::new();
    for item in lines(option(card, "items")) {
        let (id, name) = item.split_once('|').unwrap_or((&item, ""));
        let id = id.trim();
        if valid_entity(id) && out.len() < MAX_ENTITIES && !out.iter().any(|(known, _)| known == id) {
            out.push((id.to_owned(), if name.trim().is_empty() { id } else { name.trim() }.to_owned()));
        }
    }
    out
}

fn domain(id: &str) -> &str {
    id.split('.').next().unwrap_or("")
}

/// Serviço que troca o estado de uma entidade, como `("light", "turn_off")`.
///
/// # Parâmetros
/// - `on`: estado atual da entidade (entrada).
///
/// # Retorno
/// `None` para sensores e outros tipos que só informam.
#[must_use]
pub fn ha_service(id: &str, on: bool) -> Option<(&'static str, &'static str)> {
    Some(match (domain(id), on) {
        ("light" | "switch" | "fan" | "input_boolean" | "humidifier" | "siren" | "media_player" | "climate" | "group", true) => ("homeassistant", "turn_off"),
        ("light" | "switch" | "fan" | "input_boolean" | "humidifier" | "siren" | "media_player" | "climate" | "group", false) => ("homeassistant", "turn_on"),
        ("cover", true) => ("cover", "close_cover"),
        ("cover", false) => ("cover", "open_cover"),
        ("lock", true) => ("lock", "lock"),
        ("lock", false) => ("lock", "unlock"),
        ("vacuum", true) => ("vacuum", "return_to_base"),
        ("vacuum", false) => ("vacuum", "start"),
        ("scene", _) => ("scene", "turn_on"),
        ("script", _) => ("script", "turn_on"),
        ("automation", _) => ("automation", "trigger"),
        ("button", _) => ("button", "press"),
        ("input_button", _) => ("input_button", "press"),
        _ => return None,
    })
}

/// Indica se a entidade está ligada, aberta, destrancada ou em uso.
#[must_use]
pub fn ha_is_on(id: &str, state: &str) -> bool {
    match domain(id) {
        "lock" => matches!(state, "unlocked" | "unlocking"),
        "cover" => matches!(state, "open" | "opening"),
        "vacuum" => matches!(state, "cleaning" | "returning"),
        "climate" | "media_player" | "humidifier" => !matches!(state, "off" | "standby" | "unavailable" | "unknown" | ""),
        _ => matches!(state, "on" | "home"),
    }
}

/// Serviço, campo e valor que levam a entidade ao nível `percent`, de 0 a 100.
///
/// # Retorno
/// `None` quando a entidade não tem nível, ou quando ele abriria um portão sem o segundo toque.
#[must_use]
pub fn ha_level(id: &str, percent: u8) -> Option<(&'static str, &'static str, &'static str, f64)> {
    let percent = percent.min(100);
    Some(match domain(id) {
        "light" => ("light", "turn_on", "brightness_pct", f64::from(percent)),
        "fan" => ("fan", "set_percentage", "percentage", f64::from(percent)),
        "media_player" => ("media_player", "volume_set", "volume_level", f64::from(percent) / 100.0),
        _ => return None,
    })
}

/// Fechaduras e portões pedem um segundo toque, e por isso não viram teclas na placa.
#[must_use]
pub fn ha_confirm(id: &str) -> bool {
    matches!(domain(id), "lock" | "cover")
}

/// Situação de uma entidade em português.
#[must_use]
pub fn ha_text(item: &GadgetsHaEntityV1) -> String {
    let text = match (domain(&item.id), item.state.as_str()) {
        (_, "unavailable" | "") => "Indisponível",
        (_, "unknown") => "Sem dados",
        ("scene" | "script" | "button" | "input_button", _) => "Tocar",
        ("lock", "locked") => "Trancada",
        ("lock", "unlocked") => "Destrancada",
        (_, "on") => "Ligado",
        (_, "off") => "Desligado",
        (_, "open") => "Aberto",
        (_, "closed") => "Fechado",
        (_, "opening") => "Abrindo",
        (_, "closing") => "Fechando",
        (_, "home") => "Em casa",
        (_, "not_home") => "Fora",
        (_, "playing") => "Tocando",
        (_, "paused") => "Pausado",
        (_, "idle") => "Parado",
        (_, "heat") => "Aquecendo",
        (_, "cool") => "Resfriando",
        (_, "docked") => "Na base",
        (_, "cleaning") => "Limpando",
        (_, state) => state,
    };
    match (item.percent.filter(|_| item.on), item.unit.as_str()) {
        (Some(percent), _) => format!("{percent}%"),
        (None, "") => text.to_owned(),
        (None, unit) => format!("{text} {unit}"),
    }
}

/// Câmera escolhida na opção `camera`, gravada como `Nome | código`, e o intervalo entre imagens.
#[must_use]
pub fn chosen_camera(card: &GadgetsWidgetPlacementV1) -> Option<(String, u64)> {
    let id = option(card, "camera").rsplit('|').next().unwrap_or("").trim();
    let valid = card.widget_type == "camera" && (8..=40).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-');
    valid.then(|| (id.to_owned(), option(card, "seconds").parse::<u64>().unwrap_or(5).clamp(2, 300)))
}

/// Mensagem MIDI de um pad ou de um controle do mixer.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Midi {
    Note { channel: u8, note: u8, force: u8 },
    Control { channel: u8, control: u8, value: u8 },
    Program { channel: u8, program: u8 },
}

/// Lê um pad como `Bumbo | nota 36 110 | canal 10`, `Mudo | cc 7 0` ou `Som 3 | programa 3`.
///
/// # Retorno
/// Nome e mensagem, ou `None` quando a linha não pode ser entendida.
#[must_use]
pub fn midi_pad(line: &str) -> Option<(String, Midi)> {
    let (name, rest) = line.split_once('|')?;
    let mut words = rest.split(|c: char| c == '|' || c.is_whitespace()).filter(|word| !word.is_empty()).peekable();
    let mut channel = 0_u8;
    let mut found = None;
    while let Some(word) = words.next() {
        let mut number = |fallback: Option<u8>, max: u8| match words.peek().map(|word| word.parse::<u8>()) {
            Some(Ok(value)) if value <= max => {
                words.next();
                Some(value)
            }
            Some(Ok(_)) => None,
            _ => fallback,
        };
        match word.to_lowercase().as_str() {
            "nota" | "note" => found = Some(Midi::Note { channel: 0, note: number(None, 127)?, force: number(Some(110), 127)? }),
            "cc" => found = Some(Midi::Control { channel: 0, control: number(None, 127)?, value: number(Some(127), 127)? }),
            "programa" | "program" => found = Some(Midi::Program { channel: 0, program: number(None, 127)? }),
            "canal" | "channel" => channel = number(None, 16).filter(|value| *value > 0)? - 1,
            _ => return None,
        }
    }
    let message = match found? {
        Midi::Note { note, force, .. } => Midi::Note { channel, note, force },
        Midi::Control { control, value, .. } => Midi::Control { channel, control, value },
        Midi::Program { program, .. } => Midi::Program { channel, program },
    };
    let name = name.trim();
    (!name.is_empty()).then(|| (name.to_owned(), message))
}

/// Lê um pad como `Cena 1 | /scene/launch | 1 0.5 texto`.
///
/// # Retorno
/// Nome, endereço OSC e valores.
#[must_use]
pub fn osc_pad(line: &str) -> Option<(String, String, Vec<String>)> {
    let mut parts = line.splitn(3, '|').map(str::trim);
    let (name, path) = (parts.next()?, parts.next()?);
    let valid = path.len() > 1 && path.len() <= 200 && path.starts_with('/') && path.bytes().all(|b| b.is_ascii_graphic() && !matches!(b, b'#' | b'*' | b',' | b'?' | b'[' | b']' | b'{' | b'}'));
    if name.is_empty() || !valid {
        return None;
    }
    let values = parts.next().unwrap_or("").split_whitespace().take(16).map(str::to_owned).collect();
    Some((name.to_owned(), path.to_owned(), values))
}

/// Monta o pacote OSC. Um inteiro vai como `i`, um número com ponto como `f` e o resto como texto.
#[must_use]
pub fn osc_packet(path: &str, values: &[String]) -> Vec<u8> {
    let mut out = Vec::new();
    let text = |out: &mut Vec<u8>, value: &str| {
        out.extend_from_slice(value.as_bytes());
        // Todo texto termina em zero e ocupa um múltiplo de quatro bytes.
        out.resize(out.len() + 4 - value.len() % 4, 0);
    };
    let mut kinds = ",".to_owned();
    let mut data = Vec::new();
    for value in values {
        if let Ok(number) = value.parse::<i32>() {
            kinds.push('i');
            data.extend_from_slice(&number.to_be_bytes());
        } else if let Some(number) = value.parse::<f32>().ok().filter(|number| number.is_finite()) {
            kinds.push('f');
            data.extend_from_slice(&number.to_be_bytes());
        } else {
            kinds.push('s');
            text(&mut data, value);
        }
    }
    text(&mut out, path);
    text(&mut out, &kinds);
    out.extend(data);
    out
}

/// Destino OSC de um cartão, como `127.0.0.1:9000`. Só a rede local é aceita.
#[must_use]
pub fn osc_target(card: &GadgetsWidgetPlacementV1) -> Option<(Ipv4Addr, u16)> {
    // Sem um destino escrito, vale o padrão mostrado no editor.
    let target = card.options.get("target").map_or("127.0.0.1:9000", |value| value.trim());
    let (ip, port) = target.split_once(':')?;
    let ip = ip.trim().parse::<Ipv4Addr>().ok().filter(|ip| ip.is_private() || ip.is_loopback())?;
    port.trim().parse::<u16>().ok().filter(|port| *port > 0).map(|port| (ip, port))
}

/// Nomes dos pads ou controles do cartão. Uma linha inválida fica de fora, sem mudar a posição das outras.
///
/// # Retorno
/// Posição na lista salva e nome.
#[must_use]
pub fn pad_names(card: &GadgetsWidgetPlacementV1) -> Vec<(usize, String)> {
    let osc = card.widget_type == "osc-pad" || (card.widget_type == "external-mixer" && option(card, "mode") == "osc");
    pad_lines(card)
        .iter()
        .enumerate()
        .filter_map(|(at, line)| {
            let name = if osc { osc_pad(line).map(|(name, ..)| name) } else {
                midi_pad(line).filter(|(_, message)| card.widget_type != "external-mixer" || matches!(message, Midi::Control { .. })).map(|(name, _)| name)
            };
            name.map(|name| (at, name))
        })
        .collect()
}

/// Linhas da opção `pads`.
#[must_use]
pub fn pad_lines(card: &GadgetsWidgetPlacementV1) -> Vec<String> {
    lines(option(card, "pads")).into_iter().take(MAX_PADS).collect()
}

/// Confere se o cartão pode executar `action` sobre `target`.
///
/// # Retorno
/// Código que explica a recusa.
pub fn device_action_allowed(card: &GadgetsWidgetPlacementV1, action: &str, target: &str) -> Result<(), &'static str> {
    let listed = || target.parse::<usize>().is_ok_and(|at| pad_names(card).iter().any(|(known, _)| *known == at));
    match (card.widget_type.as_str(), action) {
        ("ha", "ha_toggle" | "ha_level") => {
            if (action == "ha_toggle" && ha_service(target, true).is_none()) || (action == "ha_level" && ha_level(target, 0).is_none()) {
                Err("device_action_unknown")
            } else if !chosen_entities(card).iter().any(|(id, _)| id == target) {
                Err("device_item_missing")
            } else if option(card, "control") == "true" {
                Ok(())
            } else {
                Err("device_control_not_allowed")
            }
        }
        // Os próprios pads são a escolha da pessoa, como nas teclas de atalho.
        ("midi-pad" | "osc-pad", "pad") | ("external-mixer", "fader") if listed() => Ok(()),
        ("midi-pad" | "osc-pad", "pad") | ("external-mixer", "fader") => Err("device_item_missing"),
        _ => Err("device_action_unknown"),
    }
}

/// O que falta para o cartão funcionar, em poucas palavras.
#[must_use]
pub fn device_note(card: &GadgetsWidgetPlacementV1, devices: &GadgetsDeviceStateV1) -> &'static str {
    match card.widget_type.as_str() {
        "ha" if chosen_entities(card).is_empty() => "Escolha as entidades",
        "ha" => match devices.ha_status.as_str() {
            "off" => "Conecte no Painel",
            "auth" => "Token recusado",
            "error" => "Sem resposta da casa",
            _ => "Carregando",
        },
        "midi-pad" | "osc-pad" => "Crie os pads nas opções",
        _ => "Use este cartão no celular",
    }
}

/// Teclas do cartão na placa: nome, situação e comando.
///
/// # Retorno
/// `None` quando o cartão não é de teclas. O Home Assistant só vira teclas com o controle ligado.
#[must_use]
pub fn device_board_keys(card: &GadgetsWidgetPlacementV1, devices: &GadgetsDeviceStateV1) -> Option<Vec<(String, bool, GadgetsDeckCommandV1)>> {
    let command = |action: &str, target: String| GadgetsDeckCommandV1::Device { widget_id: card.id.clone(), action: action.to_owned(), target, value: 0 };
    match card.widget_type.as_str() {
        "midi-pad" | "osc-pad" => Some(pad_names(card).into_iter().map(|(at, name)| (name, false, command("pad", at.to_string()))).collect()),
        "ha" if option(card, "control") == "true" && devices.ha_status == "ready" => {
            let keys = chosen_entities(card).into_iter().filter(|(id, _)| !ha_confirm(id) && ha_service(id, true).is_some());
            Some(keys.map(|(id, name)| (name, devices.entities.iter().any(|item| item.id == id && item.on), command("ha_toggle", id))).collect())
        }
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn card(kind: &str, options: &[(&str, &str)]) -> GadgetsWidgetPlacementV1 {
        let mut card = crate::gadgets_hub::default_gadgets_config().pages[0].widgets[0].clone();
        card.widget_type = kind.to_owned();
        card.options = options.iter().map(|(k, v)| ((*k).to_owned(), (*v).to_owned())).collect();
        card
    }

    #[test]
    fn enderecos_sem_cifra_so_na_rede_local() {
        let all = ["http", "https", "rtsp"];
        let url = device_url("rtsp://adm:p@ss@192.168.0.9/live?x=1#y", &all).unwrap();
        assert_eq!((url.host.as_str(), url.port, url.path.as_str()), ("192.168.0.9", 554, "/live?x=1"));
        assert_eq!(url.login, Some(("adm".into(), "p@ss".into())));
        assert_eq!(device_url("http://homeassistant.local:8123", &all).unwrap().port, 8123);
        assert!(device_url("https://casa.exemplo.com", &all).is_some());
        for bad in ["http://exemplo.com", "rtsp://8.8.8.8/x", "http://10.0.0.1@mal.dev/", "file:///c:/x", "http://", "http://a b", "http://192.168.0.1:0/", "http://-x/", "http://192.168.0.1:99999"] {
            assert!(device_url(bad, &all).is_none(), "{bad}");
        }
        assert!(device_url("rtsp://192.168.0.9/", &["http"]).is_none());
    }

    #[test]
    fn listas_aceitam_json_e_linhas() {
        assert_eq!(lines(r#"["a | \"b\"","c\\d","\u00e9"]"#), ["a | \"b\"", "c\\d", "é"]);
        assert_eq!(lines(" a \n\n b"), ["a", "b"]);
        let ha = card("ha", &[("items", r#"["light.sala|Sala","light.sala|De novo","Light.X","sensor.temp"]"#)]);
        assert_eq!(chosen_entities(&ha), [("light.sala".to_owned(), "Sala".to_owned()), ("sensor.temp".to_owned(), "sensor.temp".to_owned())]);
    }

    #[test]
    fn casa_troca_o_estado_atual_e_protege_as_portas() {
        assert_eq!(ha_service("light.x", true), Some(("homeassistant", "turn_off")));
        assert_eq!(ha_service("lock.porta", false), Some(("lock", "unlock")));
        assert_eq!(ha_service("sensor.x", false), None);
        assert!(ha_is_on("lock.p", "unlocked") && !ha_is_on("lock.p", "locked") && ha_is_on("climate.x", "cool") && !ha_is_on("sensor.x", "21"));
        assert_eq!(ha_level("media_player.tv", 40), Some(("media_player", "volume_set", "volume_level", 0.4)));
        assert_eq!(ha_level("cover.portao", 40), None);
        let item = |id: &str, state: &str, on: bool, percent| GadgetsHaEntityV1 { id: id.into(), state: state.into(), on, percent, ..GadgetsHaEntityV1::default() };
        assert_eq!(ha_text(&item("light.x", "on", true, Some(40))), "40%");
        assert_eq!(ha_text(&item("light.x", "off", false, Some(40))), "Desligado");
        let sensor = GadgetsHaEntityV1 { id: "sensor.t".into(), state: "21.5".into(), unit: "°C".into(), ..GadgetsHaEntityV1::default() };
        assert_eq!(ha_text(&sensor), "21.5 °C");
        let devices = GadgetsDeviceStateV1 { ha_status: "ready".into(), entities: vec![item("light.x", "on", true, None)], ..GadgetsDeviceStateV1::default() };
        let on = card("ha", &[("control", "true"), ("items", "light.x|Luz\nlock.p|Porta\nsensor.t|T")]);
        let keys = device_board_keys(&on, &devices).unwrap();
        assert_eq!(keys.iter().map(|(name, on, _)| (name.as_str(), *on)).collect::<Vec<_>>(), [("Luz", true)]);
        assert!(device_board_keys(&card("ha", &[("items", "light.x")]), &devices).is_none());
        assert_eq!(device_action_allowed(&on, "ha_toggle", "light.y"), Err("device_item_missing"));
        assert_eq!(device_action_allowed(&card("ha", &[("items", "light.x")]), "ha_toggle", "light.x"), Err("device_control_not_allowed"));
    }

    #[test]
    fn pads_midi() {
        assert_eq!(midi_pad("Bumbo | nota 36 100 | canal 10"), Some(("Bumbo".into(), Midi::Note { channel: 9, note: 36, force: 100 })));
        assert_eq!(midi_pad("Volume|cc 7"), Some(("Volume".into(), Midi::Control { channel: 0, control: 7, value: 127 })));
        assert_eq!(midi_pad("Som | programa 3 canal 2"), Some(("Som".into(), Midi::Program { channel: 1, program: 3 })));
        for bad in ["Sem nada", "X | nota", "X | nota 200", "X | canal 0 | nota 1", "X | canal 17 | nota 1", " | nota 1", "X | canal 2", "X | dó 3"] {
            assert_eq!(midi_pad(bad), None, "{bad}");
        }
        let pad = card("midi-pad", &[("pads", "A | nota 1\nruim\nB | nota 2")]);
        assert_eq!(pad_names(&pad), [(0, "A".to_owned()), (2, "B".to_owned())]);
        assert!(device_action_allowed(&pad, "pad", "2").is_ok() && device_action_allowed(&pad, "pad", "1").is_err() && device_action_allowed(&pad, "fader", "0").is_err());
        assert_eq!(pad_names(&card("external-mixer", &[("pads", "A | nota 1\nB | cc 7")])), [(1, "B".to_owned())]);
    }

    #[test]
    fn pacote_osc() {
        let (name, path, values) = osc_pad("Cena | /scene/1 | 1 0.5 oi").unwrap();
        assert_eq!((name.as_str(), path.as_str(), values.len()), ("Cena", "/scene/1", 3));
        let packet = osc_packet(&path, &values);
        assert_eq!(packet, [&b"/scene/1\0\0\0\0,ifs\0\0\0\0"[..], &[0, 0, 0, 1], &0.5_f32.to_be_bytes(), b"oi\0\0"].concat());
        assert_eq!(osc_packet("/a", &[]), b"/a\0\0,\0\0\0");
        assert!(osc_pad("X | sem").is_none() && osc_pad("X | /a b").is_none() && osc_pad(" | /a").is_none());
        assert!(osc_target(&card("osc-pad", &[("target", "127.0.0.1:9000")])).is_some());
        assert!(osc_target(&card("osc-pad", &[("target", "8.8.8.8:9000")])).is_none() && osc_target(&card("osc-pad", &[("target", "192.168.0.2")])).is_none());
    }
}
