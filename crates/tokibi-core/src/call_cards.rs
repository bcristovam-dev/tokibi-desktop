//! Regras dos cartões de agenda, Discord e reuniões, comuns ao Windows e à placa.

use tokibi_contracts::gadgets_hub::{GadgetsCallStateV1, GadgetsDeckCommandV1, GadgetsDiscordStateV1, GadgetsWidgetPlacementV1};

/// Botões dos Controles de reunião, na ordem em que aparecem.
pub const MEETING_KEYS: [(&str, &str); 5] =
    [("mic", "Microfone"), ("camera", "Câmera"), ("share", "Compartilhar"), ("hand", "Mão"), ("leave", "Sair")];

fn option<'a>(card: &'a GadgetsWidgetPlacementV1, key: &str) -> &'a str {
    card.options.get(key).map_or("", |value| value.trim())
}

/// Indica se o tipo usa a agenda.
#[must_use]
pub fn uses_agenda(card: &GadgetsWidgetPlacementV1) -> bool {
    matches!(card.widget_type.as_str(), "agenda" | "nextup") || (card.widget_type == "meeting-profile" && option(card, "openLink") == "true")
}

/// Indica se o tipo usa o aplicativo do Discord.
#[must_use]
pub fn uses_discord(card: &GadgetsWidgetPlacementV1) -> bool {
    matches!(card.widget_type.as_str(), "discord" | "discord-controls")
}

/// Confere se o cartão pode executar `action`.
///
/// # Retorno
/// Código que explica a recusa.
pub fn call_action_allowed(card: &GadgetsWidgetPlacementV1, action: &str) -> Result<(), &'static str> {
    let when = |allowed: bool, code| if allowed { Ok(()) } else { Err(code) };
    match (card.widget_type.as_str(), action) {
        ("agenda" | "nextup", "open_event") => when(option(card, "open") == "true", "event_open_not_allowed"),
        ("meeting-controls", "mic" | "camera" | "share" | "hand" | "leave")
        | ("discord-controls", "discord_mute" | "discord_deafen")
        | ("meeting-profile", "profile_start" | "profile_end") => Ok(()),
        ("discord", "discord_mute" | "discord_deafen" | "discord_leave" | "discord_join") => {
            when(option(card, "control") == "true", "discord_control_not_allowed")
        }
        _ => Err("call_action_unknown"),
    }
}

/// Aplicativo de reunião ou de voz de uma janela.
///
/// # Parâmetros
/// - `process`: nome do executável (entrada).
/// - `title`: título da janela (entrada).
#[must_use]
pub fn call_app(process: &str, title: &str) -> Option<&'static str> {
    let process = process.trim().to_ascii_lowercase();
    match process.strip_suffix(".exe").unwrap_or(&process) {
        "ms-teams" | "teams" | "msteams" => Some("teams"),
        "zoom" => Some("zoom"),
        "discord" | "discordptb" | "discordcanary" => Some("discord"),
        "chrome" | "msedge" | "firefox" | "brave" | "opera" | "opera_gx" | "vivaldi" | "arc" | "zen" | "librewolf" | "chrome_proxy" => {
            // A aba precisa estar à frente na janela, porque o atalho vai para ela.
            let title = title.trim();
            let meet = ["Meet - ", "Meet – ", "Meet: "].iter().any(|start| title.starts_with(start)) || title.contains("Google Meet");
            meet.then_some("meet")
        }
        _ => None,
    }
}

/// Atalho padrão de `action` em cada aplicativo.
#[must_use]
pub fn call_shortcut(app: &str, action: &str) -> Option<&'static str> {
    Some(match (app, action) {
        ("teams", "mic") | ("discord", "discord_mute") => "Ctrl+Shift+M",
        ("teams", "camera") => "Ctrl+Shift+O",
        ("teams", "share") => "Ctrl+Shift+E",
        ("teams", "hand") => "Ctrl+Shift+K",
        ("teams", "leave") => "Ctrl+Shift+H",
        ("zoom", "mic") => "Alt+A",
        ("zoom", "camera") => "Alt+V",
        ("zoom", "share") => "Alt+S",
        ("zoom", "hand") => "Alt+Y",
        ("zoom", "leave") => "Alt+Q",
        ("meet", "mic") => "Ctrl+D",
        ("meet", "camera") => "Ctrl+E",
        ("meet", "share") => "Ctrl+Alt+T",
        ("meet", "hand") => "Ctrl+Alt+H",
        ("discord", "discord_deafen") => "Ctrl+Shift+D",
        _ => return None,
    })
}

/// Aplicativo escolhido no cartão, ou `None` para usar o que estiver aberto.
#[must_use]
pub fn chosen_app(card: &GadgetsWidgetPlacementV1) -> Option<&'static str> {
    ["teams", "zoom", "meet"].into_iter().find(|app| *app == option(card, "app"))
}

/// Botões ligados nos Controles de reunião. Sem escolha salva, valem todos.
#[must_use]
pub fn meeting_keys(card: &GadgetsWidgetPlacementV1) -> Vec<(&'static str, &'static str)> {
    let saved = card.options.get("buttons");
    let meet = option(card, "app") == "meet";
    MEETING_KEYS
        .into_iter()
        .filter(|(id, _)| saved.is_none_or(|raw| raw.split(|c: char| !c.is_ascii_alphabetic()).any(|item| item == *id)))
        // O Meet não tem atalho para sair.
        .filter(|(id, _)| !(meet && *id == "leave"))
        .collect()
}

/// O que falta para o cartão do Discord funcionar, em poucas palavras.
#[must_use]
pub fn discord_note(discord: &GadgetsDiscordStateV1) -> &'static str {
    match discord.status.as_str() {
        "ready" => "Fora de um canal de voz",
        "off" => "Configure no Painel",
        "waiting" => "Autorize no Discord",
        "denied" => "Autorização recusada",
        "closed" => "Abra o Discord",
        "connecting" => "Conectando",
        _ => "Sem dados",
    }
}

/// Teclas do cartão na placa: nome, situação e comando.
///
/// # Retorno
/// `None` quando o tipo não é de teclas. O que pede confirmação fica de fora, porque a placa não a mostra.
#[must_use]
pub fn call_board_keys(card: &GadgetsWidgetPlacementV1, calls: &GadgetsCallStateV1) -> Option<Vec<(String, bool, GadgetsDeckCommandV1)>> {
    let key = |label: &str, active: bool, action: &str, on: bool| {
        let command = GadgetsDeckCommandV1::Call { widget_id: card.id.clone(), action: action.to_owned(), target: String::new(), on };
        (label.to_owned(), active, command)
    };
    let discord = &calls.discord;
    Some(match card.widget_type.as_str() {
        "meeting-controls" => meeting_keys(card).into_iter().filter(|(id, _)| *id != "leave").map(|(id, label)| key(label, false, id, false)).collect(),
        "discord-controls" => {
            // Sem a conexão, a tecla alterna pelo atalho e a situação não é conhecida.
            let known = discord.status == "ready";
            vec![
                key(if known && discord.muted { "Mudo" } else { "Silenciar" }, known && discord.muted, "discord_mute", !discord.muted),
                key(if known && discord.deafened { "Sem áudio" } else { "Ensurdecer" }, known && discord.deafened, "discord_deafen", !discord.deafened),
            ]
        }
        "meeting-profile" => {
            let active = !calls.active_profile.is_empty() && calls.active_profile == card.id;
            vec![key(if active { "Encerrar" } else { "Começar" }, active, if active { "profile_end" } else { "profile_start" }, false)]
        }
        _ => return None,
    })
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
    fn cada_cartao_so_faz_o_que_e_dele() {
        assert!(call_action_allowed(&card("agenda", &[]), "open_event").is_err());
        assert!(call_action_allowed(&card("nextup", &[("open", "true")]), "open_event").is_ok());
        assert_eq!(call_action_allowed(&card("discord", &[]), "discord_leave"), Err("discord_control_not_allowed"));
        assert!(call_action_allowed(&card("discord-controls", &[]), "discord_mute").is_ok());
        assert!(call_action_allowed(&card("discord-controls", &[]), "discord_join").is_err());
        assert!(call_action_allowed(&card("clock", &[("open", "true"), ("control", "true")]), "mic").is_err());
    }

    #[test]
    fn reconhece_a_janela_da_reuniao() {
        assert_eq!(call_app("ms-teams.exe", ""), Some("teams"));
        assert_eq!(call_app("Zoom.exe", "Reunião"), Some("zoom"));
        assert_eq!(call_app("chrome.exe", "Meet - abc-defg-hij - Google Chrome"), Some("meet"));
        assert_eq!(call_app("chrome.exe", "Meet the team - Google Chrome"), None);
        assert_eq!(call_app("notepad.exe", "Google Meet"), None);
    }

    #[test]
    fn todo_atalho_e_aceito_pelo_validador_de_teclas() {
        for app in ["teams", "zoom", "meet", "discord"] {
            for action in ["mic", "camera", "share", "hand", "leave", "discord_mute", "discord_deafen"] {
                if let Some(keys) = call_shortcut(app, action) {
                    assert!(crate::gadgets_hub::parse_safe_macro_keys(keys).is_ok(), "{keys}");
                }
            }
        }
        assert!(call_shortcut("meet", "leave").is_none());
    }

    #[test]
    fn botoes_escolhidos_e_placa() {
        let ids = |options: &[(&str, &str)]| meeting_keys(&card("meeting-controls", options)).iter().map(|(id, _)| *id).collect::<Vec<_>>();
        assert_eq!(ids(&[]).len(), 5);
        assert_eq!(ids(&[("buttons", r#"["leave","mic"]"#)]), ["mic", "leave"]);
        assert_eq!(ids(&[("app", "meet"), ("buttons", r#"["leave","mic"]"#)]), ["mic"]);
        let mut calls = GadgetsCallStateV1::default();
        assert_eq!(call_board_keys(&card("meeting-controls", &[]), &calls).unwrap().len(), 4);
        let profile = card("meeting-profile", &[]);
        assert_eq!(call_board_keys(&profile, &calls).unwrap()[0].0, "Começar");
        calls.active_profile = profile.id.clone();
        assert_eq!(call_board_keys(&profile, &calls).unwrap()[0].0, "Encerrar");
        calls.discord = GadgetsDiscordStateV1 { status: "ready".into(), muted: true, ..GadgetsDiscordStateV1::default() };
        let keys = call_board_keys(&card("discord-controls", &[]), &calls).unwrap();
        assert!(keys[0].1 && matches!(&keys[0].2, GadgetsDeckCommandV1::Call { on: false, .. }));
        assert!(call_board_keys(&card("discord", &[]), &calls).is_none());
    }
}
