//! Regras dos cartões Amigos e Atividade de amigos da Steam, comuns ao Windows e à placa.

use tokibi_contracts::gadgets_hub::{GadgetsSteamEventV1, GadgetsSteamFriendV1, GadgetsSteamFriendsV1, GadgetsWidgetPlacementV1};

use crate::device_cards::option;

/// Eventos guardados, do mais novo ao mais antigo.
pub const MAX_EVENTS: usize = 30;

/// Lê o perfil escrito pela pessoa.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SteamProfile {
    /// Conta aberta na Steam deste PC.
    Local,
    Id(u64),
    /// Nome personalizado do endereço, que a Steam precisa converter.
    Name(String),
}

/// Interpreta o SteamID, o endereço do perfil ou o nome personalizado.
///
/// # Retorno
/// `None` quando o texto não pode ser um perfil.
#[must_use]
pub fn steam_profile(raw: &str) -> Option<SteamProfile> {
    let raw = raw.trim().trim_end_matches('/');
    if raw.is_empty() {
        return Some(SteamProfile::Local);
    }
    let path = raw.strip_prefix("https://").or_else(|| raw.strip_prefix("http://")).unwrap_or(raw);
    let name = match path.strip_prefix("steamcommunity.com/") {
        Some(path) => path.strip_prefix("profiles/").or_else(|| path.strip_prefix("id/"))?,
        None => path,
    };
    // Todas as contas de pessoas começam neste número.
    if let Some(id) = name.parse::<u64>().ok().filter(|id| name.len() == 17 && *id > 76_561_197_960_265_728) {
        return Some(SteamProfile::Id(id));
    }
    let valid = (2..=32).contains(&name.len()) && name.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-'));
    valid.then(|| SteamProfile::Name(name.to_owned()))
}

/// Estado do amigo a partir de `personastate` e do jogo aberto.
#[must_use]
pub fn friend_state(persona: u64, game: &str) -> &'static str {
    match persona {
        0 => "offline",
        _ if !game.is_empty() => "ingame",
        2 => "busy",
        3 | 4 => "away",
        _ => "online",
    }
}

fn rank(state: &str) -> u8 {
    match state {
        "ingame" => 0,
        "online" => 1,
        "busy" | "away" => 2,
        _ => 3,
    }
}

/// Ordem usada para escolher quem cabe no envio às telas: primeiro quem está em jogo ou online.
pub fn sort_friends(friends: &mut [GadgetsSteamFriendV1]) {
    friends.sort_by_cached_key(|friend| (rank(&friend.state), friend.name.to_lowercase()));
}

/// Amigos mostrados pelo cartão, na ordem escolhida.
#[must_use]
pub fn card_friends<'a>(card: &GadgetsWidgetPlacementV1, steam: &'a GadgetsSteamFriendsV1) -> Vec<&'a GadgetsSteamFriendV1> {
    let offline = option(card, "offline") == "true";
    let mut friends: Vec<&GadgetsSteamFriendV1> = steam.friends.iter().filter(|friend| offline || friend.state != "offline").collect();
    let sort = option(card, "sort");
    friends.sort_by_cached_key(|friend| {
        let state = match sort {
            "name" => 0,
            // Nesta ordem, quem está em jogo conta como online.
            "status" => rank(&friend.state).max(1),
            _ => rank(&friend.state),
        };
        (state, friend.name.to_lowercase())
    });
    friends
}

/// Situação do amigo em português.
#[must_use]
pub fn friend_text(friend: &GadgetsSteamFriendV1) -> &str {
    match friend.state.as_str() {
        "ingame" => &friend.game,
        "busy" => "Ocupado",
        "away" => "Ausente",
        "offline" => "Offline",
        _ => "Online",
    }
}

/// Compara duas leituras e descreve o que mudou.
///
/// # Parâmetros
/// - `now`: horário da leitura nova, em segundos (entrada).
#[must_use]
pub fn friend_events(before: &[GadgetsSteamFriendV1], after: &[GadgetsSteamFriendV1], now: i64) -> Vec<GadgetsSteamEventV1> {
    let mut events = Vec::new();
    for friend in after {
        // Um amigo novo na lista não é um evento.
        let Some(old) = before.iter().find(|old| old.id == friend.id) else { continue };
        let mut add = |kind: &str, game: &str| {
            events.push(GadgetsSteamEventV1 { epoch: now, name: friend.name.clone(), kind: kind.to_owned(), game: game.to_owned() });
        };
        if old.game != friend.game {
            if !friend.game.is_empty() {
                add("start", &friend.game);
            } else if friend.state != "offline" {
                add("stop", &old.game);
            }
        }
        match (old.state == "offline", friend.state == "offline") {
            // Entrar já em um jogo gera só o aviso do jogo.
            (true, false) if friend.game.is_empty() => add("online", ""),
            (false, true) => add("offline", ""),
            _ => {}
        }
    }
    events
}

/// Eventos mostrados pelo cartão, do mais novo ao mais antigo.
#[must_use]
pub fn card_events<'a>(card: &GadgetsWidgetPlacementV1, steam: &'a GadgetsSteamFriendsV1) -> Vec<&'a GadgetsSteamEventV1> {
    let wanted = option(card, "events");
    let keep = |event: &&GadgetsSteamEventV1| match wanted {
        "games" => matches!(event.kind.as_str(), "start" | "stop"),
        "presence" => matches!(event.kind.as_str(), "online" | "offline"),
        _ => true,
    };
    steam.events.iter().filter(keep).collect()
}

/// O que aconteceu, sem o nome do amigo.
#[must_use]
pub fn event_text(event: &GadgetsSteamEventV1) -> String {
    match event.kind.as_str() {
        "start" => format!("joga {}", event.game),
        "stop" => format!("saiu de {}", event.game),
        "online" => "ficou online".to_owned(),
        _ => "ficou offline".to_owned(),
    }
}

/// O que o cartão mostra quando não há linhas.
#[must_use]
pub fn steam_note(card: &GadgetsWidgetPlacementV1, steam: &GadgetsSteamFriendsV1) -> &'static str {
    match steam.status.as_str() {
        "off" => "Conecte no Painel",
        "auth" => "Chave da Steam recusada",
        "private" => "Lista de amigos privada",
        "error" => "Steam sem resposta",
        "ready" if card.widget_type == "steam-activity" => "Nada novo ainda",
        "ready" => "Nenhum amigo online",
        _ => "Carregando",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn friend(id: &str, state: &str, game: &str) -> GadgetsSteamFriendV1 {
        GadgetsSteamFriendV1 { id: id.into(), name: id.to_uppercase(), state: state.into(), game: game.into(), ..GadgetsSteamFriendV1::default() }
    }

    fn card(kind: &str, options: &[(&str, &str)]) -> GadgetsWidgetPlacementV1 {
        let mut card = crate::gadgets_hub::default_gadgets_config().pages[0].widgets[0].clone();
        card.widget_type = kind.to_owned();
        card.options = options.iter().map(|(k, v)| ((*k).to_owned(), (*v).to_owned())).collect();
        card
    }

    #[test]
    fn perfis() {
        assert_eq!(steam_profile("  "), Some(SteamProfile::Local));
        assert_eq!(steam_profile("76561197960435530"), Some(SteamProfile::Id(76_561_197_960_435_530)));
        assert_eq!(steam_profile("https://steamcommunity.com/profiles/76561197960435530/"), Some(SteamProfile::Id(76_561_197_960_435_530)));
        assert_eq!(steam_profile("https://steamcommunity.com/id/robin/"), Some(SteamProfile::Name("robin".into())));
        assert_eq!(steam_profile("robin"), Some(SteamProfile::Name("robin".into())));
        for bad in ["https://steamcommunity.com/app/10", "https://mal.dev/id/x", "a b", "x&key=1", "x"] {
            assert_eq!(steam_profile(bad), None, "{bad}");
        }
    }

    #[test]
    fn eventos_vem_da_diferenca() {
        let before = [friend("a", "offline", ""), friend("b", "ingame", "Dota"), friend("c", "online", ""), friend("d", "ingame", "X"), friend("e", "offline", "")];
        let after = [friend("a", "online", ""), friend("b", "online", ""), friend("c", "away", ""), friend("d", "offline", ""), friend("e", "ingame", "Y"), friend("novo", "online", "")];
        let events = friend_events(&before, &after, 9);
        assert_eq!(events.iter().map(|e| (e.name.as_str(), event_text(e))).collect::<Vec<_>>(), [
            ("A", "ficou online".to_owned()), ("B", "saiu de Dota".to_owned()), ("D", "ficou offline".to_owned()), ("E", "joga Y".to_owned()),
        ]);
        assert!(friend_events(&after, &after, 9).is_empty());
        let steam = GadgetsSteamFriendsV1 { events, ..GadgetsSteamFriendsV1::default() };
        assert_eq!(card_events(&card("steam-activity", &[("events", "games")]), &steam).len(), 2);
        assert_eq!(card_events(&card("steam-activity", &[("events", "presence")]), &steam).len(), 2);
    }

    #[test]
    fn ordem_dos_amigos() {
        let steam = GadgetsSteamFriendsV1 { friends: vec![friend("d", "offline", ""), friend("c", "online", ""), friend("b", "away", ""), friend("e", "ingame", "X")], ..GadgetsSteamFriendsV1::default() };
        let ids = |options: &[(&str, &str)]| card_friends(&card("steam", options), &steam).iter().map(|f| f.id.clone()).collect::<String>();
        assert_eq!(ids(&[]), "ecb");
        assert_eq!(ids(&[("sort", "status"), ("offline", "true")]), "cebd");
        assert_eq!(ids(&[("sort", "name"), ("offline", "true")]), "bcde");
        assert_eq!((friend_state(3, ""), friend_state(3, "X"), friend_state(0, "X"), friend_state(6, "")), ("away", "ingame", "offline", "online"));
    }
}
