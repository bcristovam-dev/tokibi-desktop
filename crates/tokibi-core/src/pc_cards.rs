//! Regras dos cartões que executam comandos no PC, comuns ao Windows e à placa.

use tokibi_contracts::gadgets_hub::{
    GadgetsDeckCommandV1, GadgetsGeneralConfigV1, GadgetsPcScriptV1, GadgetsPcServiceV1, GadgetsPcStateV1, GadgetsWidgetPlacementV1,
};

/// Processos do Windows e do próprio Tokibi que nenhum cartão encerra.
const PROTECTED: [&str; 30] = [
    "applicationframehost.exe", "audiodg.exe", "conhost.exe", "csrss.exe", "ctfmon.exe", "dllhost.exe", "dwm.exe",
    "explorer.exe", "fontdrvhost.exe", "lsaiso.exe", "lsass.exe", "memory compression", "msedgewebview2.exe", "msmpeng.exe",
    "registry", "runtimebroker.exe", "searchhost.exe", "securityhealthservice.exe", "services.exe", "shellexperiencehost.exe",
    "sihost.exe", "smss.exe", "spoolsv.exe", "startmenuexperiencehost.exe", "svchost.exe", "system", "taskhostw.exe",
    "wininit.exe", "winlogon.exe", "wudfhost.exe",
];

/// Limite de um ditado, em caracteres.
const MAX_DICTATION: usize = 1_000;

/// Indica se o processo não pode ser encerrado por um cartão.
#[must_use]
pub fn protected_process(name: &str) -> bool {
    let name = name.trim().to_ascii_lowercase();
    name.is_empty() || name.starts_with("tokibi") || PROTECTED.contains(&name.as_str())
}

/// Códigos marcados na opção `ids`, na ordem em que foram escolhidos.
#[must_use]
pub fn chosen_ids(card: &GadgetsWidgetPlacementV1) -> Vec<String> {
    let mut ids: Vec<String> = Vec::new();
    let raw = card.options.get("ids").map_or("", String::as_str);
    for id in raw.split(|c: char| !c.is_ascii_alphanumeric() && c != '-').filter(|id| !id.is_empty()) {
        if !ids.iter().any(|known| known == id) {
            ids.push(id.to_owned());
        }
    }
    ids
}

/// Nomes dos serviços marcados na opção `ids`, uma lista JSON. Eles podem ter espaços e `$`.
#[must_use]
pub fn chosen_services(card: &GadgetsWidgetPlacementV1) -> Vec<String> {
    let raw = card.options.get("ids").map_or("", String::as_str);
    // O Windows não aceita aspas nem barras nesses nomes, então o que está entre aspas é o nome.
    let mut names: Vec<String> = Vec::new();
    for name in raw.split('"').skip(1).step_by(2).filter(|name| !name.is_empty()) {
        if !names.iter().any(|known| known == name) {
            names.push(name.to_owned());
        }
    }
    names
}

/// Prepara o texto ditado: uma linha só, sem teclas de controle.
///
/// # Retorno
/// `None` quando não sobra texto ou ele passa de [`MAX_DICTATION`] caracteres.
#[must_use]
pub fn clean_dictation(raw: &str) -> Option<String> {
    let text: String = raw.chars().map(|c| if c.is_control() { ' ' } else { c }).collect();
    let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
    (!text.is_empty() && text.chars().count() <= MAX_DICTATION).then_some(text)
}

/// Situação do serviço em uma palavra.
#[must_use]
pub fn service_status(service: &GadgetsPcServiceV1) -> &'static str {
    match service.status.as_str() {
        "running" => "Ativo",
        "starting" => "Iniciando",
        "stopping" => "Parando",
        "paused" => "Pausado",
        _ => "Parado",
    }
}

/// Indica se o próprio cartão autoriza executar o que foi escolhido nele.
#[must_use]
pub fn card_control(card: &GadgetsWidgetPlacementV1) -> bool {
    card.options.get("control").is_some_and(|value| value == "true")
}

/// Segundos entre as execuções do cartão Comando.
#[must_use]
pub fn command_interval(card: &GadgetsWidgetPlacementV1) -> u64 {
    card.options.get("interval").and_then(|value| value.trim().parse().ok()).unwrap_or(30_u64).clamp(5, 86_400)
}

/// Confere se o cartão pode executar `action` sobre `target`.
///
/// # Parâmetros
/// - `general`: permissões gerais marcadas no PC (entrada).
///
/// # Retorno
/// Código que explica a recusa.
pub fn pc_action_allowed(
    card: &GadgetsWidgetPlacementV1,
    general: &GadgetsGeneralConfigV1,
    action: &str,
    target: &str,
) -> Result<(), &'static str> {
    let power = if general.allow_power_opt_in { Ok(()) } else { Err("power_opt_in_required") };
    let chosen = || {
        let ids = chosen_ids(card);
        let listed = if card.widget_type == "command" { ids.first().is_some_and(|id| id == target) } else { ids.iter().any(|id| id == target) };
        if card_control(card) && listed { Ok(()) } else { Err("pc_control_not_allowed") }
    };
    match (card.widget_type.as_str(), action) {
        ("system-keys", "lock" | "screen_off") | ("power-controls", "sleep" | "restart" | "shutdown") => power,
        // Desistir de desligar nunca depende de permissão.
        ("power-controls", "power_cancel") => Ok(()),
        ("processes", "close_process" | "end_process") if !general.allow_process_kill_opt_in => Err("process_opt_in_required"),
        ("processes", "close_process" | "end_process") if protected_process(target) => Err("process_protected"),
        ("processes", "close_process") => Ok(()),
        ("processes", "end_process") if card.options.get("endMode").is_some_and(|mode| mode == "force") => Ok(()),
        ("snippets", "type_snippet") | ("script-pad" | "command", "run_script") => chosen(),
        ("trackpad", "pointer") | ("dictate", "type_dictation" | "windows_dictation") => {
            if !general.allow_trackpad_opt_in {
                Err("input_opt_in_required")
            } else if card_control(card) {
                Ok(())
            } else {
                Err("input_control_not_allowed")
            }
        }
        ("services", "service_start" | "service_stop" | "service_restart")
            if card_control(card) && chosen_services(card).iter().any(|name| name == target) => Ok(()),
        _ => Err("pc_control_not_allowed"),
    }
}

/// Situação do script em uma ou duas palavras.
#[must_use]
pub fn script_status(script: &GadgetsPcScriptV1) -> &'static str {
    match script.status.as_str() {
        "running" => "Executando",
        "ok" => "Concluído",
        "failed" => "Falhou",
        "timeout" => "Tempo esgotado",
        "changed" => "Autorize de novo",
        "missing" => "Arquivo ausente",
        _ => "Pronto",
    }
}

/// Aviso da placa quando o cartão não tem teclas.
#[must_use]
pub fn pc_note(card: &GadgetsWidgetPlacementV1, pc: &GadgetsPcStateV1) -> &'static str {
    match card.widget_type.as_str() {
        "system-keys" if !pc.power_allowed => "Ative em Conexões",
        "trackpad" => "Use este cartão no celular",
        "dictate" if !pc.input_allowed => "Ative em Conexões",
        "dictate" => "Ligue o controle do cartão",
        "script-pad" if needs_confirm(card) => "Desligue a confirmação",
        "snippets" | "script-pad" | "command" if !card_control(card) => "Ligue o controle do cartão",
        _ => "Escolha os itens nas opções",
    }
}

/// O Pad de scripts pede um segundo toque, a menos que a opção seja desligada.
fn needs_confirm(card: &GadgetsWidgetPlacementV1) -> bool {
    card.options.get("confirm").is_none_or(|value| value != "false")
}

/// Teclas do cartão na placa: nome, situação e comando.
///
/// # Retorno
/// `None` quando o tipo não é de teclas. O que pede confirmação fica de fora, porque a placa não a mostra.
#[must_use]
pub fn pc_board_keys(card: &GadgetsWidgetPlacementV1, pc: &GadgetsPcStateV1) -> Option<Vec<(String, bool, GadgetsDeckCommandV1)>> {
    let key = |label: &str, on: bool, action: &str, target: &str| {
        (label.to_owned(), on, GadgetsDeckCommandV1::Pc { widget_id: card.id.clone(), action: action.to_owned(), target: target.to_owned() })
    };
    Some(match card.widget_type.as_str() {
        "system-keys" if pc.power_allowed => vec![key("Bloquear", false, "lock", ""), key("Apagar telas", false, "screen_off", "")],
        "snippets" if card_control(card) => chosen_ids(card)
            .iter()
            .filter_map(|id| pc.snippets.iter().find(|item| item.id == *id))
            .map(|item| key(&item.label, false, "type_snippet", &item.id))
            .collect(),
        "script-pad" if card_control(card) && !needs_confirm(card) => chosen_ids(card)
            .iter()
            .filter_map(|id| pc.scripts.iter().find(|item| item.id == *id))
            .map(|item| key(&item.label, item.status == "running", "run_script", &item.id))
            .collect(),
        // A placa não tem microfone: a tecla abre o ditado do Windows.
        "dictate" if pc.input_allowed && card_control(card) => vec![key("Ditar no PC", false, "windows_dictation", "")],
        "system-keys" | "snippets" | "script-pad" | "dictate" => Vec::new(),
        _ => return None,
    })
}

/// Limpa a saída de um script para as telas: sem códigos de cor, sem controles e com no máximo `max` caracteres do fim.
#[must_use]
pub fn clean_output(raw: &str, max: usize) -> String {
    let mut text = String::with_capacity(raw.len());
    let mut chars = raw.trim_start_matches('\u{feff}').chars().peekable();
    while let Some(c) = chars.next() {
        if c == '\u{1b}' {
            // Pula `ESC [ ... letra`, usado para cores e posição do cursor.
            if chars.peek() == Some(&'[') {
                chars.next();
                while chars.next().is_some_and(|c| !c.is_ascii_alphabetic()) {}
            }
        } else if c == '\n' || !c.is_control() {
            text.push(c);
        } else if c == '\t' {
            text.push(' ');
        }
    }
    let lines: Vec<&str> = text.lines().map(str::trim_end).collect();
    let text = lines.join("\n");
    let text = text.trim_matches('\n');
    let skip = text.chars().count().saturating_sub(max);
    text.chars().skip(skip).collect()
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
    fn nada_e_liberado_por_padrao() {
        let general = GadgetsGeneralConfigV1::default();
        for (kind, action, target) in [
            ("system-keys", "lock", ""), ("power-controls", "shutdown", ""), ("processes", "close_process", "jogo.exe"),
            ("snippets", "type_snippet", "a-1"), ("script-pad", "run_script", "a-1"), ("command", "run_script", "a-1"),
            ("clock", "lock", ""),
        ] {
            assert!(pc_action_allowed(&card(kind, &[("ids", "[\"a-1\"]")]), &general, action, target).is_err(), "{kind}");
        }
        assert!(pc_action_allowed(&card("power-controls", &[]), &general, "power_cancel", "").is_ok());
    }

    #[test]
    fn cada_cartao_so_alcanca_o_que_foi_escolhido() {
        let mut general = GadgetsGeneralConfigV1::default();
        let pad = card("script-pad", &[("control", "true"), ("ids", "[\"a-1\",\"b-2\"]")]);
        assert!(pc_action_allowed(&pad, &general, "run_script", "b-2").is_ok());
        assert!(pc_action_allowed(&pad, &general, "run_script", "c-3").is_err());
        assert!(pc_action_allowed(&pad, &general, "type_snippet", "a-1").is_err());
        let one = card("command", &[("control", "true"), ("ids", "[\"a-1\",\"b-2\"]")]);
        assert!(pc_action_allowed(&one, &general, "run_script", "b-2").is_err());
        general.allow_process_kill_opt_in = true;
        let processes = card("processes", &[]);
        assert!(pc_action_allowed(&processes, &general, "close_process", "jogo.exe").is_ok());
        assert_eq!(pc_action_allowed(&processes, &general, "close_process", "LSASS.exe"), Err("process_protected"));
        assert!(pc_action_allowed(&processes, &general, "end_process", "jogo.exe").is_err());
        assert!(pc_action_allowed(&card("processes", &[("endMode", "force")]), &general, "end_process", "jogo.exe").is_ok());
    }

    #[test]
    fn a_placa_so_mostra_o_que_dispensa_confirmacao() {
        let pc = GadgetsPcStateV1 {
            scripts: vec![GadgetsPcScriptV1 { id: "a-1".into(), label: "Backup".into(), ..GadgetsPcScriptV1::default() }],
            ..GadgetsPcStateV1::default()
        };
        let mut pad = card("script-pad", &[("control", "true"), ("ids", "[\"a-1\"]")]);
        assert!(pc_board_keys(&pad, &pc).unwrap().is_empty());
        assert_eq!(pc_note(&pad, &pc), "Desligue a confirmação");
        pad.options.insert("confirm".into(), "false".into());
        assert_eq!(pc_board_keys(&pad, &pc).unwrap()[0].0, "Backup");
        assert!(pc_board_keys(&card("power-controls", &[]), &pc).is_none());
        assert_eq!(pc_note(&card("system-keys", &[]), &pc), "Ative em Conexões");
    }

    #[test]
    fn mouse_e_ditado_pedem_as_duas_permissoes() {
        let mut general = GadgetsGeneralConfigV1::default();
        let on = [("control", "true")];
        assert_eq!(pc_action_allowed(&card("trackpad", &on), &general, "pointer", ""), Err("input_opt_in_required"));
        general.allow_trackpad_opt_in = true;
        assert!(pc_action_allowed(&card("trackpad", &on), &general, "pointer", "").is_ok());
        assert!(pc_action_allowed(&card("trackpad", &on), &general, "type_dictation", "oi").is_err());
        assert_eq!(pc_action_allowed(&card("dictate", &[]), &general, "type_dictation", "oi"), Err("input_control_not_allowed"));
        assert!(pc_action_allowed(&card("dictate", &on), &general, "type_dictation", "oi").is_ok());
        let mut pc = GadgetsPcStateV1::default();
        assert!(pc_board_keys(&card("dictate", &on), &pc).unwrap().is_empty());
        pc.input_allowed = true;
        assert_eq!(pc_board_keys(&card("dictate", &on), &pc).unwrap().len(), 1);
        assert_eq!(clean_dictation(" olá,\n mundo\u{1b} ").as_deref(), Some("olá, mundo"));
        assert!(clean_dictation("\n\t").is_none() && clean_dictation(&"a".repeat(1_001)).is_none());
    }

    #[test]
    fn servicos_so_os_escolhidos() {
        let general = GadgetsGeneralConfigV1::default();
        let list = r#"["MSSQL$SQL EXPRESS","Spooler","Spooler"]"#;
        let services = card("services", &[("control", "true"), ("ids", list)]);
        assert_eq!(chosen_services(&services), ["MSSQL$SQL EXPRESS", "Spooler"]);
        assert!(pc_action_allowed(&services, &general, "service_stop", "Spooler").is_ok());
        assert!(pc_action_allowed(&services, &general, "service_stop", "Audiosrv").is_err());
        assert!(pc_action_allowed(&card("services", &[("ids", list)]), &general, "service_start", "Spooler").is_err());
    }

    #[test]
    fn a_saida_fica_legivel() {
        assert_eq!(clean_output("\u{feff}\u{1b}[32mok\u{1b}[0m\tfeito  \r\n\n", 50), "ok feito");
        assert_eq!(clean_output("abcdef", 3), "def");
    }
}
