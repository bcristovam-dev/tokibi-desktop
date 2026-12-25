//! Regras dos cartões do OBS, comuns ao Windows e à placa.

use tokibi_contracts::gadgets_hub::{GadgetsDeckCommandV1, GadgetsObsStateV1, GadgetsPersistedConfigV1, GadgetsWidgetPlacementV1};

/// Durações de transição oferecidas nos cartões, em milissegundos.
pub const OBS_DURATIONS: [i64; 4] = [300, 500, 1_000, 2_000];

/// Indica se o cartão mostra dados do OBS.
#[must_use]
pub fn is_obs_card(widget_type: &str) -> bool {
    matches!(
        widget_type,
        "obs" | "obs-mixer" | "obs-scenes" | "obs-sources" | "obs-recording" | "obs-replay" | "obs-transition" | "obs-camera"
    )
}

/// Indica se uma regra ligada depende do OBS.
#[must_use]
pub fn rules_use_obs(config: &GadgetsPersistedConfigV1) -> bool {
    config.rules.iter().any(|rule| rule.enabled && rule.when == "obs-live")
}

/// Indica se o cartão pode executar `action`: exige a opção ligada e uma ação do próprio cartão.
#[must_use]
pub fn obs_action_allowed(card: &GadgetsWidgetPlacementV1, action: &str) -> bool {
    let own = match card.widget_type.as_str() {
        "obs" => matches!(action, "scene" | "stream" | "record"),
        "obs-mixer" => matches!(action, "mute" | "volume"),
        "obs-scenes" => action == "scene",
        "obs-sources" => action == "source",
        "obs-recording" => matches!(action, "stream" | "record" | "pause"),
        "obs-replay" => matches!(action, "replay" | "save_replay"),
        "obs-transition" => matches!(action, "transition" | "duration"),
        "obs-camera" => action == "camera",
        _ => false,
    };
    own && card.options.get("control").is_some_and(|value| value == "true")
}

/// Aviso do cartão quando o OBS não está pronto ou não tem o que mostrar.
#[must_use]
pub fn obs_note(widget_type: &str, obs: &GadgetsObsStateV1) -> &'static str {
    match obs.status.as_str() {
        "ready" => match widget_type {
            "obs-replay" => "Habilite o replay no OBS",
            "obs-camera" => "Câmera virtual ausente",
            _ => "Nada para mostrar",
        },
        "off" => "Conecte o OBS nas opções",
        "auth" => "Senha do OBS recusada",
        "closed" => "OBS fechado",
        "connecting" => "Conectando ao OBS",
        _ => "Salve a página",
    }
}

/// Tecla de um cartão do OBS: nome, situação e comando.
pub struct ObsKey {
    pub label: String,
    pub on: bool,
    pub cmd: GadgetsDeckCommandV1,
}

/// Teclas do cartão na placa. A transmissão fica de fora, porque a placa não pede confirmação.
///
/// # Retorno
/// `None` quando o tipo não é de teclas. Lista vazia quando o OBS não está pronto.
#[must_use]
pub fn obs_board_keys(card: &GadgetsWidgetPlacementV1, obs: &GadgetsObsStateV1) -> Option<Vec<ObsKey>> {
    let key = |label: &str, on: bool, action: &str, name: &str, value: i64, want: bool| ObsKey {
        label: label.to_owned(),
        on,
        cmd: GadgetsDeckCommandV1::Obs {
            widget_id: card.id.clone(),
            action: action.to_owned(),
            name: name.to_owned(),
            value,
            on: want,
        },
    };
    let ready = obs.status == "ready";
    Some(match card.widget_type.as_str() {
        "obs-scenes" | "obs-sources" | "obs-recording" | "obs-replay" | "obs-transition" | "obs-camera" if !ready => Vec::new(),
        "obs-scenes" => obs.scenes.iter().map(|name| key(name, *name == obs.scene, "scene", name, 0, true)).collect(),
        "obs-sources" => {
            obs.sources.iter().map(|item| key(&item.name, item.visible, "source", "", item.id, !item.visible)).collect()
        }
        "obs-recording" => {
            let recording = obs.record_sec.is_some();
            let mut keys = vec![key(if recording { "Parar" } else { "Gravar" }, recording, "record", "", 0, !recording)];
            if recording {
                let label = if obs.record_paused { "Continuar" } else { "Pausar" };
                keys.push(key(label, obs.record_paused, "pause", "", 0, !obs.record_paused));
            }
            keys
        }
        "obs-replay" => match obs.replay {
            Some(true) => vec![key("Salvar replay", false, "save_replay", "", 0, true), key("Desligar", true, "replay", "", 0, false)],
            Some(false) => vec![key("Ligar replay", false, "replay", "", 0, true)],
            None => Vec::new(),
        },
        "obs-transition" => {
            obs.transitions.iter().map(|name| key(name, *name == obs.transition, "transition", name, 0, true)).collect()
        }
        "obs-camera" => obs
            .camera
            .map(|on| key(if on { "Desligar câmera" } else { "Ligar câmera" }, on, "camera", "", 0, !on))
            .into_iter()
            .collect(),
        _ => return None,
    })
}

/// Duração como `4:05` ou `1:04:05`.
#[must_use]
pub fn obs_clock(seconds: u32) -> String {
    let (hours, minutes, rest) = (seconds / 3_600, seconds / 60 % 60, seconds % 60);
    if hours > 0 { format!("{hours}:{minutes:02}:{rest:02}") } else { format!("{minutes}:{rest:02}") }
}

/// Resumo da gravação e da transmissão em uma linha.
#[must_use]
pub fn obs_activity(obs: &GadgetsObsStateV1) -> String {
    let stream = obs.stream_sec.map(|seconds| format!("No ar {}", obs_clock(seconds)));
    let record = obs.record_sec.map(|seconds| {
        format!("{} {}", if obs.record_paused { "Pausada" } else { "Gravando" }, obs_clock(seconds))
    });
    let parts: Vec<String> = stream.into_iter().chain(record).collect();
    if parts.is_empty() { "Em espera".to_owned() } else { parts.join(" · ") }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn card(kind: &str, control: &str) -> GadgetsWidgetPlacementV1 {
        let mut card = crate::gadgets_hub::default_gadgets_config().pages[0].widgets[0].clone();
        card.widget_type = kind.to_owned();
        card.options = [("control".to_owned(), control.to_owned())].into();
        card
    }

    #[test]
    fn cada_cartao_so_faz_o_que_mostra() {
        assert!(obs_action_allowed(&card("obs-scenes", "true"), "scene"));
        assert!(!obs_action_allowed(&card("obs-scenes", "false"), "scene"));
        assert!(!obs_action_allowed(&card("obs-scenes", "true"), "stream"));
        assert!(!obs_action_allowed(&card("clock", "true"), "scene"));
        let mut unset = card("obs", "true");
        unset.options.clear();
        assert!(!obs_action_allowed(&unset, "record"));
    }

    #[test]
    fn as_teclas_pedem_o_estado_oposto() {
        let mut obs = GadgetsObsStateV1 { status: "ready".into(), record_sec: Some(3_845), ..GadgetsObsStateV1::default() };
        let keys = obs_board_keys(&card("obs-recording", "true"), &obs).unwrap();
        assert_eq!(keys.iter().map(|key| key.label.as_str()).collect::<Vec<_>>(), ["Parar", "Pausar"]);
        assert!(matches!(&keys[0].cmd, GadgetsDeckCommandV1::Obs { action, on: false, .. } if action == "record"));
        assert_eq!(obs_activity(&obs), "Gravando 1:04:05");
        obs.status = "closed".into();
        assert!(obs_board_keys(&card("obs-recording", "true"), &obs).unwrap().is_empty());
        assert!(obs_board_keys(&card("obs-mixer", "true"), &obs).is_none());
        assert_eq!(obs_note("obs-recording", &obs), "OBS fechado");
    }
}
