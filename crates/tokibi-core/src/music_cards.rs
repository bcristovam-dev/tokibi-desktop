//! Regras dos cartões Rádio, Spotify, Plex e Ouvir o áudio do PC, comuns ao Windows e à placa.

use tokibi_contracts::gadgets_hub::{
    GadgetsDeckCommandV1, GadgetsMusicStateV1, GadgetsPlexPlayerV1, GadgetsPlexPlaylistV1, GadgetsSpotifyStateV1, GadgetsTrackV1, GadgetsWidgetPlacementV1,
};

use crate::device_cards::{lines, option};

const MAX_STATIONS: usize = 24;
/// Faixas da fila do Spotify que podem ser tocadas. O salto é feito uma faixa por vez, para manter a playlist em andamento.
pub const SPOTIFY_REACH: usize = 10;

/// Lê uma estação escrita como `Nome | https://endereço`.
///
/// # Retorno
/// Nome e endereço, ou `None` quando a linha não vale.
#[must_use]
pub fn radio_station(line: &str) -> Option<(String, String)> {
    let (name, url) = line.split_once('|')?;
    let (name, url) = (name.trim(), url.trim());
    let rest = url.strip_prefix("https://").or_else(|| url.strip_prefix("http://"))?;
    let host = rest.split(['/', '?', '#']).next().unwrap_or("");
    let valid = url.len() <= 500 && url.bytes().all(|b| b.is_ascii_graphic() && !matches!(b, b'"' | b'<' | b'>' | b'\\')) && !host.is_empty() && !host.contains('@');
    (valid && !name.is_empty()).then(|| (name.to_owned(), url.to_owned()))
}

/// Estações válidas do cartão, com a posição de cada uma na lista salva.
#[must_use]
pub fn radio_stations(card: &GadgetsWidgetPlacementV1) -> Vec<(usize, String, String)> {
    let list = lines(option(card, "stations")).into_iter().take(MAX_STATIONS).enumerate();
    list.filter_map(|(at, line)| radio_station(&line).map(|(name, url)| (at, name, url))).collect()
}

/// Confere o código de uma faixa ou episódio do Spotify.
#[must_use]
pub fn valid_spotify_uri(uri: &str) -> bool {
    let id = uri.strip_prefix("spotify:track:").or_else(|| uri.strip_prefix("spotify:episode:"));
    id.is_some_and(|id| id.len() == 22 && id.bytes().all(|b| b.is_ascii_alphanumeric()))
}

/// Confere um número de item do Plex.
#[must_use]
pub fn valid_plex_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 12 && id.bytes().all(|b| b.is_ascii_digit())
}

/// Player do Plex seguido pelo cartão: o da opção `player` ou, sem ela, o que está tocando.
#[must_use]
pub fn card_player<'a>(card: &GadgetsWidgetPlacementV1, players: &'a [GadgetsPlexPlayerV1]) -> Option<&'a GadgetsPlexPlayerV1> {
    let wanted = option(card, "player").to_lowercase();
    let mut known = players.iter().filter(|player| player.name.to_lowercase().contains(&wanted));
    let first = known.clone().next();
    known.find(|player| player.playing).or(first)
}

/// Playlists do cartão: as marcadas em `ids`, ou todas quando nenhuma está marcada.
#[must_use]
pub fn card_playlists<'a>(card: &GadgetsWidgetPlacementV1, all: &'a [GadgetsPlexPlaylistV1]) -> Vec<&'a GadgetsPlexPlaylistV1> {
    let chosen: Vec<String> = lines(option(card, "ids")).iter().map(|item| item.split('|').next().unwrap_or("").trim().to_owned()).collect();
    all.iter().filter(|item| chosen.is_empty() || chosen.contains(&item.id)).collect()
}

fn control_on(card: &GadgetsWidgetPlacementV1) -> bool {
    option(card, "control") == "true"
}

/// Confere se o cartão pode executar `action` sobre `target`.
///
/// # Retorno
/// Código que explica a recusa.
pub fn music_action_allowed(card: &GadgetsWidgetPlacementV1, action: &str, target: &str) -> Result<(), &'static str> {
    let own = match (card.widget_type.as_str(), action) {
        // As estações são escritas pela própria pessoa, como as teclas de atalho.
        ("radio", "radio_stop" | "radio_volume") => return Ok(()),
        ("radio", "radio_play") => {
            let known = target.parse::<usize>().is_ok_and(|at| radio_stations(card).iter().any(|(station, ..)| *station == at));
            return if known { Ok(()) } else { Err("music_item_missing") };
        }
        ("media-queue", "spotify_play") | ("media-favorites", "spotify_save" | "spotify_unsave") => valid_spotify_uri(target),
        ("plex-queue", "plex_play") | ("plex-playlists", "plex_playlist") => valid_plex_id(target),
        ("pc-listen", "listen") => true,
        _ => return Err("music_action_unknown"),
    };
    match (own, control_on(card)) {
        (false, _) => Err("music_item_missing"),
        (true, false) => Err("music_control_not_allowed"),
        (true, true) => Ok(()),
    }
}

/// O que falta para o cartão funcionar, em poucas palavras.
#[must_use]
pub fn music_note(card: &GadgetsWidgetPlacementV1, music: &GadgetsMusicStateV1) -> &'static str {
    match card.widget_type.as_str() {
        "radio" => "Escolha as estações nas opções",
        "pc-listen" => "Use este cartão no celular",
        "media-queue" | "media-favorites" => match music.spotify.status.as_str() {
            "off" => "Conecte no Painel",
            "auth" => "Conecte o Spotify de novo",
            "premium" => "Precisa do Spotify Premium",
            "error" => "Spotify sem resposta",
            "ready" => "Nada tocando no Spotify",
            _ => "Carregando",
        },
        _ => match music.plex.status.as_str() {
            "off" => "Conecte no Painel",
            "auth" => "Conecte o Plex de novo",
            "error" => "Plex sem resposta",
            "ready" if card.widget_type == "plex-playlists" => "Nenhuma playlist",
            "ready" => "Nada tocando no Plex",
            _ => "Carregando",
        },
    }
}

/// Linha de uma faixa: título e artista.
#[must_use]
pub fn track_text(track: &GadgetsTrackV1) -> String {
    if track.artist.is_empty() { track.title.clone() } else { format!("{} · {}", track.title, track.artist) }
}

/// Faixa atual e as próximas, na ordem em que o cartão mostra.
#[must_use]
pub fn card_tracks<'a>(card: &GadgetsWidgetPlacementV1, music: &'a GadgetsMusicStateV1) -> Vec<&'a GadgetsTrackV1> {
    match card.widget_type.as_str() {
        "media-queue" => music.spotify.current.iter().chain(&music.spotify.queue).collect(),
        "plex-queue" => card_player(card, &music.plex.players).map_or_else(Vec::new, |player| player.tracks.iter().skip(player.position).collect()),
        _ => Vec::new(),
    }
}

/// Teclas do cartão na placa: nome, situação e comando.
///
/// # Retorno
/// `None` quando o cartão não é de teclas ou só mostra leituras.
#[must_use]
pub fn music_board_keys(card: &GadgetsWidgetPlacementV1, music: &GadgetsMusicStateV1) -> Option<Vec<(String, bool, GadgetsDeckCommandV1)>> {
    let command = |action: &str, target: String| GadgetsDeckCommandV1::Music { widget_id: card.id.clone(), action: action.to_owned(), target, value: 0 };
    match card.widget_type.as_str() {
        "radio" => {
            let keys = radio_stations(card).into_iter().map(|(at, name, _)| {
                let on = music.radio.station == format!("{}:{at}", card.id) && matches!(music.radio.status.as_str(), "loading" | "playing");
                let action = if on { command("radio_stop", String::new()) } else { command("radio_play", at.to_string()) };
                (name, on, action)
            });
            Some(keys.collect())
        }
        "media-favorites" if control_on(card) => {
            let GadgetsSpotifyStateV1 { current: Some(track), saved: Some(saved), .. } = &music.spotify else { return Some(Vec::new()) };
            Some(vec![(if *saved { "Salva" } else { "Salvar" }.to_owned(), *saved, command(if *saved { "spotify_unsave" } else { "spotify_save" }, track.id.clone()))])
        }
        "plex-playlists" if control_on(card) => {
            Some(card_playlists(card, &music.plex.playlists).into_iter().map(|item| (item.title.clone(), false, command("plex_playlist", item.id.clone()))).collect())
        }
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const URI: &str = "spotify:track:7a3LWj5xSFhFRYmztS8wgK";

    fn card(kind: &str, options: &[(&str, &str)]) -> GadgetsWidgetPlacementV1 {
        let mut card = crate::gadgets_hub::default_gadgets_config().pages[0].widgets[0].clone();
        card.id = "c".to_owned();
        card.widget_type = kind.to_owned();
        card.options = options.iter().map(|(k, v)| ((*k).to_owned(), (*v).to_owned())).collect();
        card
    }

    fn track(id: &str) -> GadgetsTrackV1 {
        GadgetsTrackV1 { id: id.to_owned(), title: "Faixa".to_owned(), artist: "Banda".to_owned() }
    }

    #[test]
    fn estacoes_so_por_http() {
        assert_eq!(radio_station("Jazz | https://a.fm/live.mp3"), Some(("Jazz".into(), "https://a.fm/live.mp3".into())));
        assert!(radio_station("Rock|http://1.2.3.4:8000/;").is_some());
        for bad in ["Sem endereço", "X | file:///c:/a.mp3", "X | https://", "X | https://a b", "X | http://u:p@a.fm/", " | https://a.fm", "X | \\\\pc\\a"] {
            assert_eq!(radio_station(bad), None, "{bad}");
        }
        let radio = card("radio", &[("stations", "A | https://a.fm\nruim\nB | https://b.fm")]);
        assert!(music_action_allowed(&radio, "radio_play", "2").is_ok() && music_action_allowed(&radio, "radio_play", "1").is_err());
        let mut music = GadgetsMusicStateV1::default();
        music.radio.station = "c:2".into();
        music.radio.status = "playing".into();
        let keys = music_board_keys(&radio, &music).unwrap();
        assert_eq!(keys.iter().map(|(name, on, _)| (name.as_str(), *on)).collect::<Vec<_>>(), [("A", false), ("B", true)]);
        assert!(matches!(&keys[1].2, GadgetsDeckCommandV1::Music { action, .. } if action == "radio_stop"));
    }

    #[test]
    fn comandos_exigem_o_cartao_certo_e_a_permissao() {
        let on = [("control", "true")];
        assert!(music_action_allowed(&card("media-queue", &on), "spotify_play", URI).is_ok());
        assert_eq!(music_action_allowed(&card("media-queue", &[]), "spotify_play", URI), Err("music_control_not_allowed"));
        assert_eq!(music_action_allowed(&card("media-queue", &on), "spotify_save", URI), Err("music_action_unknown"));
        assert_eq!(music_action_allowed(&card("media-queue", &on), "spotify_play", "spotify:track:a&b"), Err("music_item_missing"));
        assert_eq!(music_action_allowed(&card("plex-playlists", &on), "plex_playlist", "12/../x"), Err("music_item_missing"));
        assert_eq!(music_action_allowed(&card("pc-listen", &[]), "listen", ""), Err("music_control_not_allowed"));
        assert!(music_action_allowed(&card("pc-listen", &on), "listen", "").is_ok());
    }

    #[test]
    fn favorito_vira_uma_tecla_so_com_a_faixa_conhecida() {
        let favorite = card("media-favorites", &[("control", "true")]);
        let mut music = GadgetsMusicStateV1::default();
        assert_eq!(music_board_keys(&favorite, &music), Some(Vec::new()));
        music.spotify.current = Some(track(URI));
        music.spotify.saved = Some(true);
        assert!(matches!(&music_board_keys(&favorite, &music).unwrap()[0].2, GadgetsDeckCommandV1::Music { action, .. } if action == "spotify_unsave"));
        assert!(music_board_keys(&card("media-favorites", &[]), &music).is_none());
    }

    #[test]
    fn plex_segue_o_player_que_toca() {
        let player = |name: &str, playing| GadgetsPlexPlayerV1 { name: name.into(), playing, position: 1, tracks: vec![track("1"), track("2"), track("3")], ..GadgetsPlexPlayerV1::default() };
        let mut music = GadgetsMusicStateV1::default();
        music.plex.players = vec![player("Sala", false), player("PC", true)];
        assert_eq!(card_player(&card("plex-queue", &[]), &music.plex.players).unwrap().name, "PC");
        assert_eq!(card_player(&card("plex-queue", &[("player", "sala")]), &music.plex.players).unwrap().name, "Sala");
        assert!(card_player(&card("plex-queue", &[("player", "tv")]), &music.plex.players).is_none());
        assert_eq!(card_tracks(&card("plex-queue", &[]), &music).iter().map(|item| item.id.as_str()).collect::<Vec<_>>(), ["2", "3"]);
        let lists = [("1", "A"), ("2", "B")].map(|(id, title)| GadgetsPlexPlaylistV1 { id: id.into(), title: title.into(), ..GadgetsPlexPlaylistV1::default() });
        assert_eq!(card_playlists(&card("plex-playlists", &[]), &lists).len(), 2);
        assert_eq!(card_playlists(&card("plex-playlists", &[("ids", "[\"2|B\"]")]), &lists)[0].title, "B");
    }
}
