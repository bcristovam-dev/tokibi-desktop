//! Contas e cadastros do Painel em um lugar só.
//!
//! A lista diz o que está guardado neste PC. O teste consulta o serviço na hora, sem depender de um cartão salvo.
//! Senhas, chaves e endereços não saem daqui.

use crate::agenda_feeds::{calendar_list, calendars_test};
use crate::cameras::{camera_frame, camera_list};
use crate::credential_vault::{
    load_discord_login, load_ha_login, load_obs_connection, load_plex_login, load_spotify_login, load_steam_login,
};
use tokibi_contracts::gadgets_hub::GadgetsConnectionV1;

/// Junta código, situação e complemento.
fn connection(id: &str, state: &str, detail: String) -> GadgetsConnectionV1 {
    GadgetsConnectionV1 { id: id.to_owned(), state: state.to_owned(), detail }
}

/// Lista as contas e os cadastros, com o que está guardado neste PC.
pub(crate) fn connection_list() -> Vec<GadgetsConnectionV1> {
    // `detail` recebe só o que pode aparecer na tela.
    fn account<T>(id: &str, login: Result<Option<T>, &'static str>, detail: impl FnOnce(T) -> String) -> GadgetsConnectionV1 {
        match login {
            Ok(Some(login)) => connection(id, "saved", detail(login)),
            Ok(None) => connection(id, "off", String::new()),
            Err(_) => connection(id, "error", String::new()),
        }
    }
    let items = |id: &str, names: Vec<String>| connection(id, if names.is_empty() { "off" } else { "saved" }, names.join(", "));
    vec![
        account("obs", load_obs_connection(), |(port, _)| format!("Porta {port}")),
        account("discord", load_discord_login(), |login| {
            if login.refresh.is_empty() { "Falta autorizar no Discord".to_owned() } else { String::new() }
        }),
        account("spotify", load_spotify_login(), |_| String::new()),
        account("plex", load_plex_login(), |login| login.name),
        account("steam", load_steam_login(), |_| String::new()),
        account("ha", load_ha_login(), |_| String::new()),
        items("cameras", camera_list().into_iter().map(|(_, name)| name).collect()),
        {
            let mut row = items("calendars", calendar_list().into_iter().map(|item| item.name).collect());
            let refused: Vec<String> = crate::calendar_accounts::refused_accounts().into_iter().map(|(email, _)| email).collect();
            if !refused.is_empty() {
                row.detail = format!("Entre de novo: {}", refused.join(", "));
            }
            row
        },
    ]
}

/// Consulta uma conta ou cadastro agora. Bloqueia a thread que chama.
///
/// # Parâmetros
/// - `id`: um dos códigos devolvidos por [`connection_list`] (entrada).
///
/// # Retorno
/// Situação informada pelo serviço, ou erro para um código desconhecido.
pub(crate) fn test_connection(id: &str) -> Result<GadgetsConnectionV1, &'static str> {
    let plain = |state: &str| connection(id, state, String::new());
    Ok(match id {
        "obs" => plain(crate::obs_link::obs_test()),
        "discord" => plain(crate::discord_link::discord_test()),
        "spotify" => plain(crate::spotify_link::spotify_test()),
        "plex" => crate::plex_link::plex_test().map_or_else(plain, |server| connection(id, "ready", server)),
        "steam" => crate::steam_friends::steam_test().map_or_else(plain, |total| connection(id, "ready", format!("{total} amigos"))),
        "ha" => match crate::home_assistant::ha_entities() {
            Ok(list) => connection(id, "ready", format!("{} entidades", list.len())),
            Err("ha_off") => plain("off"),
            Err("ha_auth") => plain("auth"),
            Err(_) => plain("error"),
        },
        "cameras" => {
            // Uma câmera desligada demora a falhar, então todas são consultadas juntas.
            let waiting: Vec<_> = camera_list()
                .into_iter()
                .map(|(camera, name)| (name, std::thread::spawn(move || camera_frame(&camera).is_ok())))
                .collect();
            several(id, waiting.into_iter().map(|(name, work)| (name, work.join().unwrap_or(false))).collect())
        }
        "calendars" => several(id, calendars_test()),
        _ => return Err("connection_unknown"),
    })
}

/// Resume um teste de vários itens. Quando algum falha, o complemento traz os nomes dele.
fn several(id: &str, results: Vec<(String, bool)>) -> GadgetsConnectionV1 {
    let total = results.len();
    let failed: Vec<String> = results.into_iter().filter(|(_, ok)| !ok).map(|(name, _)| name).collect();
    let state = if total == 0 {
        "off"
    } else if failed.is_empty() {
        "ready"
    } else if failed.len() == total {
        "error"
    } else {
        "partial"
    };
    connection(id, state, failed.join(", "))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resume_um_teste_com_varios_itens() {
        let state = |items: &[(&str, bool)]| {
            let result = several("cameras", items.iter().map(|(name, ok)| ((*name).to_owned(), *ok)).collect());
            (result.state, result.detail)
        };
        assert_eq!(state(&[]), ("off".to_owned(), String::new()));
        assert_eq!(state(&[("Garagem", true)]), ("ready".to_owned(), String::new()));
        assert_eq!(state(&[("Garagem", true), ("Sala", false)]), ("partial".to_owned(), "Sala".to_owned()));
        assert_eq!(state(&[("Garagem", false), ("Sala", false)]), ("error".to_owned(), "Garagem, Sala".to_owned()));
    }
}
