//! Opções por cartão dos Notches. O Core confere só a forma e o tamanho; o significado fica com a tela que desenha.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

/// Quantidade máxima de opções em um cartão.
const MAX_OPTIONS: usize = 8;
/// Quantidade máxima de itens em uma lista, como as cidades do Relógio mundial.
const MAX_LIST: usize = 6;
/// Tamanho máximo de um texto. O maior é o nome de um fuso horário.
const MAX_TEXT: usize = 48;

/// Valor de uma opção: ligar ou desligar, uma escolha ou uma lista curta.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(untagged)]
pub enum OptionValue {
    Flag(bool),
    Text(String),
    List(Vec<String>),
}

/// Opções de um cartão, pelo nome curto que a tela usa.
pub type CardOptions = BTreeMap<String, OptionValue>;

/// Aceita só identificadores e fusos horários: letras, números, `_`, `-`, `+` e `/`.
///
/// # Parâmetros
/// - `text`: texto recebido da tela.
fn plain_text(text: &str) -> bool {
    text.len() <= MAX_TEXT && text.bytes().all(|byte| byte.is_ascii_alphanumeric() || b"_-+/".contains(&byte))
}

/// Descarta nomes e valores fora do formato e limita a quantidade.
///
/// # Parâmetros
/// - `options`: opções recebidas da tela.
pub(crate) fn normalize_options(options: CardOptions) -> CardOptions {
    options
        .into_iter()
        .filter(|(key, value)| {
            (1..=16).contains(&key.len())
                && key.bytes().all(|byte| byte.is_ascii_lowercase())
                && match value {
                    OptionValue::Flag(_) => true,
                    OptionValue::Text(text) => plain_text(text),
                    OptionValue::List(items) => items.len() <= MAX_LIST && items.iter().all(|item| plain_text(item)),
                }
        })
        .take(MAX_OPTIONS)
        .collect()
}

/// Confere o identificador de um cartão: `card-N` em uma aba própria ou o nome do cartão na aba Widgets.
///
/// # Parâmetros
/// - `id`: identificador recebido da tela.
pub(crate) fn valid_card_id(id: &str) -> bool {
    (1..=24).contains(&id.len())
        && id.bytes().all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
}

#[cfg(test)]
mod tests {
    use super::{normalize_options, valid_card_id, CardOptions};

    /// Lê as opções como o IPC as entrega. `json` é o corpo recebido.
    fn read(json: serde_json::Value) -> CardOptions {
        serde_json::from_value(json).unwrap()
    }

    #[test]
    fn keeps_the_three_shapes_a_card_uses() {
        let sent = serde_json::json!({ "chart": false, "unit": "percent", "zones": ["America/Sao_Paulo", "Etc/GMT+3"] });
        let kept = normalize_options(read(sent.clone()));
        assert_eq!(serde_json::to_value(kept).unwrap(), sent);
    }

    #[test]
    fn drops_what_does_not_look_like_an_option() {
        let long = "a".repeat(49);
        let many: Vec<String> = (0..7).map(|index| format!("Zone/{index}")).collect();
        let kept = normalize_options(read(serde_json::json!({
            "Unit": "gib", "": true, "nomecompridodemais": true, "zone": "<b>x</b>", "view": long, "zones": many, "date": true,
        })));
        assert_eq!(kept.keys().collect::<Vec<_>>(), ["date"]);
    }

    #[test]
    fn limits_how_many_options_a_card_carries() {
        let sent: CardOptions = ('a'..='z').map(|key| (key.to_string(), super::OptionValue::Flag(true))).collect();
        assert_eq!(normalize_options(sent).len(), 8);
    }

    #[test]
    fn card_ids_are_short_names() {
        assert!(valid_card_id("card-24") && valid_card_id("stat-network"));
        assert!(!valid_card_id("") && !valid_card_id("Card 1") && !valid_card_id(&"a".repeat(25)));
    }
}
