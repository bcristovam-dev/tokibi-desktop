//! Listas que a pessoa monta nos cartões Perfis de áudio, Cenas de brilho e Mesa de efeitos sonoros.
//!
//! Cada linha guarda `Nome | ajuste`. O ajuste vira o código enviado ao tocar, igual no celular, no Painel e na placa.
//! Sem lista salva, valem os itens prontos do Tokibi.

use tokibi_contracts::gadgets_hub::GadgetsWidgetPlacementV1;

use crate::device_cards::{lines, option};

const MAX_PROFILES: usize = 8;
const MAX_SCENES: usize = 8;
const MAX_SOUNDS: usize = 16;

const PROFILES: [&str; 4] = [
    "Equilibrado | 70 | on | 80 | on",
    "Chamadas | 45 | on | 90 | on",
    "Música | 82 | on | 80 | mute",
    "Noturno | 25 | mute | 80 | mute",
];
const SCENES: [&str; 4] = ["Noite | 25", "Leitura | 50", "Trabalho | 80", "Claro | 100"];
const SOUNDS: [&str; 6] = ["Sino | chime", "Chamada | bell", "Vitória | success", "Alerta | alert", "Fanfarra | fanfare", "Clique | click"];
const CUES: [&str; 6] = ["chime", "bell", "success", "alert", "fanfare", "click"];

/// O que um perfil faz com a saída de som ou com o microfone.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AudioPart {
    /// Volume e mudo. `None` deixa como está.
    pub level: Option<(u8, bool)>,
    /// Dispositivo que passa a ser o padrão, pelo nome no Windows. Vazio não troca.
    pub device: String,
}

/// Perfil de áudio já conferido.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AudioProfile {
    pub output: AudioPart,
    pub mic: AudioPart,
}

/// Lê um perfil no formato `volume|situação|volume do microfone|situação|saída|microfone`.
///
/// A situação é `on`, `mute` ou `keep`. Os quatro códigos antigos continuam valendo, para um aplicativo do celular
/// ainda não atualizado.
#[must_use]
pub fn audio_profile(id: &str) -> Option<AudioProfile> {
    let id = match id.trim() {
        "balanced" => "70|on|80|on",
        "call_focus" => "45|on|90|on",
        "music_hi" => "82|on|80|mute",
        "silent_night" => "25|mute|80|mute",
        other => other,
    };
    let parts: Vec<&str> = id.split('|').map(str::trim).collect();
    if !(4..=6).contains(&parts.len()) {
        return None;
    }
    let part = |volume: &str, state: &str, device: Option<&&str>| {
        let percent = volume.parse::<u8>().ok().filter(|value| *value <= 100)?;
        let level = match state {
            "on" => Some((percent, false)),
            "mute" => Some((percent, true)),
            "keep" => None,
            _ => return None,
        };
        let device = device.map_or("", |name| *name);
        (device.chars().count() <= 64).then(|| AudioPart { level, device: device.to_owned() })
    };
    Some(AudioProfile { output: part(parts[0], parts[1], parts.get(4))?, mic: part(parts[2], parts[3], parts.get(5))? })
}

/// Brilho de uma cena, de 0 a 100. Os quatro códigos antigos continuam valendo.
#[must_use]
pub fn brightness_level(id: &str) -> Option<u8> {
    match id.trim() {
        "night" => Some(25),
        "reading" => Some(50),
        "work" => Some(80),
        "bright" => Some(100),
        other => other.parse().ok().filter(|value| *value <= 100),
    }
}

/// Código de um arquivo escolhido pela pessoa, ou `None` quando o som é um dos prontos ou não vale.
#[must_use]
pub fn sound_file_code(id: &str) -> Option<&str> {
    let code = id.trim().strip_prefix("file:")?;
    ((1..=64).contains(&code.len()) && code.bytes().all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'))).then_some(code)
}

/// Itens válidos do cartão, como `(nome, código)`, na ordem salva.
///
/// # Retorno
/// `None` quando o cartão não tem uma dessas listas.
#[must_use]
pub fn deck_items(card: &GadgetsWidgetPlacementV1) -> Option<Vec<(String, String)>> {
    let (key, max, ready): (&str, usize, &[&str]) = match card.widget_type.as_str() {
        "audio-profiles" => ("profiles", MAX_PROFILES, &PROFILES),
        "display-profiles" => ("scenes", MAX_SCENES, &SCENES),
        "soundboard" => ("sounds", MAX_SOUNDS, &SOUNDS),
        _ => return None,
    };
    let read = |line: &str| {
        let (name, rest) = line.split_once('|')?;
        let name = name.trim();
        let id = rest.split('|').map(str::trim).collect::<Vec<_>>().join("|");
        let valid = match key {
            "profiles" => audio_profile(&id).is_some(),
            "scenes" => brightness_level(&id).is_some(),
            _ => CUES.contains(&id.as_str()) || sound_file_code(&id).is_some(),
        };
        (valid && !name.is_empty()).then(|| (name.to_owned(), id))
    };
    let own: Vec<_> = lines(option(card, key)).iter().filter_map(|line| read(line)).take(max).collect();
    Some(if own.is_empty() { ready.iter().filter_map(|line| read(line)).collect() } else { own })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn card(kind: &str, key: &str, value: &str) -> GadgetsWidgetPlacementV1 {
        let mut card = crate::gadgets_hub::default_gadgets_config().pages[0].widgets[0].clone();
        card.widget_type = kind.to_owned();
        card.options = [(key.to_owned(), value.to_owned())].into();
        card
    }

    fn names(card: &GadgetsWidgetPlacementV1) -> Vec<String> {
        deck_items(card).unwrap().into_iter().map(|(name, _)| name).collect()
    }

    #[test]
    fn profiles_keep_change_or_mute_each_side() {
        let full = audio_profile("45 | on | 90 | mute | Fone (USB) | Microfone (USB)").unwrap();
        assert_eq!(full.output, AudioPart { level: Some((45, false)), device: "Fone (USB)".into() });
        assert_eq!(full.mic, AudioPart { level: Some((90, true)), device: "Microfone (USB)".into() });
        let speakers = audio_profile("60|on|0|keep").unwrap();
        assert_eq!(speakers.mic, AudioPart { level: None, device: String::new() });
        for bad in ["", "70", "70|on", "101|on|80|on", "70|off|80|on", "70|on|80|on|a|b|c", "x|on|80|on"] {
            assert_eq!(audio_profile(bad), None, "{bad}");
        }
        assert!(audio_profile(&format!("70|on|80|on|{}", "a".repeat(65))).is_none());
    }

    #[test]
    fn old_codes_keep_their_values() {
        assert_eq!(audio_profile("silent_night"), audio_profile("25|mute|80|mute"));
        assert_eq!(audio_profile("music_hi"), audio_profile("82|on|80|mute"));
        assert_eq!([brightness_level("night"), brightness_level("bright"), brightness_level("101"), brightness_level("x")], [Some(25), Some(100), None, None]);
    }

    #[test]
    fn without_a_list_the_ready_items_are_used() {
        assert_eq!(names(&card("audio-profiles", "profiles", "")), ["Equilibrado", "Chamadas", "Música", "Noturno"]);
        assert_eq!(names(&card("display-profiles", "scenes", "so nome\n | 40")), ["Noite", "Leitura", "Trabalho", "Claro"]);
        assert_eq!(names(&card("soundboard", "sounds", "[]")).len(), 6);
        assert!(deck_items(&card("volume", "sounds", "")).is_none());
    }

    #[test]
    fn own_items_keep_the_order_and_skip_what_is_broken() {
        let sounds = card("soundboard", "sounds", r#"["Vinheta, 1 | file:ab-12","Ruim | ../x","Sino | chime"," | bell","Outro | file:"]"#);
        assert_eq!(deck_items(&sounds).unwrap(), [("Vinheta, 1".into(), "file:ab-12".into()), ("Sino".into(), "chime".into())]);
        let many = (0..12).map(|level| format!("C{level} | {level}")).collect::<Vec<_>>().join("\n");
        assert_eq!(names(&card("display-profiles", "scenes", &many)).len(), 8);
        let calls = card("audio-profiles", "profiles", r#"["Reunião | 40 | on | 90 | on | Fone \"Pro\" | "]"#);
        assert_eq!(deck_items(&calls).unwrap(), [("Reunião".into(), "40|on|90|on|Fone \"Pro\"|".into())]);
    }

    #[test]
    fn file_codes_never_look_like_a_path() {
        assert_eq!(sound_file_code("file:9f-a_1"), Some("9f-a_1"));
        for bad in ["chime", "file:", "file:../a", "file:a b", "file:c:\\x"] {
            assert_eq!(sound_file_code(bad), None, "{bad}");
        }
    }
}
