//! Regras dos cartões Docker, Workflows do GitHub e Todos os aplicativos, comuns ao Windows e à placa.

use crate::device_cards::names;
use tokibi_contracts::gadgets_hub::{
    GadgetsContainerV1, GadgetsDeckCommandV1, GadgetsPcAppV1, GadgetsToolStateV1, GadgetsWidgetPlacementV1, GadgetsWorkflowV1,
};

const MAX_WORKFLOWS: usize = 24;

fn option<'a>(card: &'a GadgetsWidgetPlacementV1, key: &str) -> &'a str {
    card.options.get(key).map_or("", |value| value.trim())
}

fn plain_name(text: &str, max: usize) -> bool {
    !text.is_empty() && text.len() <= max && !text.starts_with(['-', '.']) && text.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.'))
}

/// Confere um repositório no formato `dono/nome`.
#[must_use]
pub fn valid_repo(text: &str) -> bool {
    text.split_once('/').is_some_and(|(owner, name)| plain_name(owner, 40) && plain_name(name, 100))
}

/// Confere um ramo ou uma etiqueta do Git.
#[must_use]
pub fn valid_ref(text: &str) -> bool {
    !text.contains("..") && text.len() <= 120 && !text.is_empty() && text.split('/').all(|part| plain_name(part, 100))
}

/// Separa o código `dono/repo|arquivo.yml` de um workflow.
#[must_use]
pub fn workflow_parts(id: &str) -> Option<(&str, &str)> {
    let (repo, file) = id.split_once('|')?;
    let yaml = file.ends_with(".yml") || file.ends_with(".yaml");
    (valid_repo(repo) && yaml && plain_name(file, 100)).then_some((repo, file))
}

/// Workflows marcados na opção `ids`, uma lista JSON de `dono/repo|arquivo.yml|Nome`.
///
/// # Retorno
/// Código e nome de cada um.
#[must_use]
pub fn chosen_workflows(card: &GadgetsWidgetPlacementV1) -> Vec<(String, String)> {
    let mut out: Vec<(String, String)> = Vec::new();
    for item in option(card, "ids").split('"').skip(1).step_by(2) {
        let mut parts = item.splitn(3, '|');
        let (repo, file, name) = (parts.next().unwrap_or(""), parts.next().unwrap_or(""), parts.next().unwrap_or(""));
        let id = format!("{repo}|{file}");
        if workflow_parts(&id).is_some() && out.len() < MAX_WORKFLOWS && !out.iter().any(|(known, _)| *known == id) {
            out.push((id, if name.is_empty() { file } else { name }.to_owned()));
        }
    }
    out
}

/// Confere se o cartão pode executar `action` sobre `target`.
///
/// # Retorno
/// Código que explica a recusa.
pub fn tool_action_allowed(card: &GadgetsWidgetPlacementV1, action: &str, target: &str) -> Result<(), &'static str> {
    let known = match (card.widget_type.as_str(), action) {
        ("docker", "docker_start" | "docker_stop" | "docker_restart") | ("apps", "app_open") => true,
        ("workflow-runner", "workflow_run") => chosen_workflows(card).iter().any(|(id, _)| id == target),
        _ => false,
    };
    if !known {
        Err("tool_action_unknown")
    } else if option(card, "control") == "true" {
        Ok(())
    } else {
        Err("tool_control_not_allowed")
    }
}

/// Containers do cartão, conforme o filtro e a opção de mostrar os parados.
#[must_use]
pub fn card_containers<'a>(card: &GadgetsWidgetPlacementV1, tools: &'a GadgetsToolStateV1) -> Vec<&'a GadgetsContainerV1> {
    let filter = option(card, "filter").to_lowercase();
    let stopped = option(card, "stopped") != "false";
    let fits = |item: &&GadgetsContainerV1| {
        (stopped || item.running) && (filter.is_empty() || format!("{} {}", item.name, item.project).to_lowercase().contains(&filter))
    };
    tools.containers.iter().filter(fits).collect()
}

/// Aplicativos na ordem do cartão: primeiro os fixados, depois os demais.
#[must_use]
pub fn pinned_apps<'a>(card: &GadgetsWidgetPlacementV1, tools: &'a GadgetsToolStateV1) -> Vec<&'a GadgetsPcAppV1> {
    names(option(card, "pinned")).into_iter().filter_map(|name| tools.apps.iter().find(|app| app.name.to_lowercase() == name)).collect()
}

/// Situação da última execução em uma palavra.
#[must_use]
pub fn workflow_status(item: &GadgetsWorkflowV1) -> &'static str {
    match item.status.as_str() {
        "running" => "Executando",
        "ok" => "Passou",
        "failed" => "Falhou",
        "cancelled" => "Cancelado",
        "none" => "Nunca executado",
        _ => "Sem dados",
    }
}

/// O que falta para o cartão funcionar, em poucas palavras.
#[must_use]
pub fn tool_note(card: &GadgetsWidgetPlacementV1, tools: &GadgetsToolStateV1) -> &'static str {
    match card.widget_type.as_str() {
        "docker" => match tools.docker_status.as_str() {
            "ready" => "Nenhum container",
            "missing" => "Docker não encontrado",
            "closed" => "Abra o Docker",
            _ => "Carregando",
        },
        "workflow-runner" if chosen_workflows(card).is_empty() => "Escolha os workflows",
        "workflow-runner" => match tools.github_status.as_str() {
            "missing" | "auth" => "Ligue o GitHub no PC",
            "disabled" => "GitHub desligado em Geral",
            _ => "Carregando",
        },
        "apps" if option(card, "control") != "true" => "Ligue o controle do cartão",
        "apps" if option(card, "confirm") != "false" => "Desligue a confirmação",
        _ => "Escolha os fixados nas opções",
    }
}

/// Teclas da placa: só os aplicativos fixados, e só sem confirmação, porque a placa não a mostra.
#[must_use]
pub fn tool_board_keys(card: &GadgetsWidgetPlacementV1, tools: &GadgetsToolStateV1) -> Option<Vec<(String, GadgetsDeckCommandV1)>> {
    if card.widget_type != "apps" {
        return None;
    }
    if option(card, "control") != "true" || option(card, "confirm") != "false" {
        return Some(Vec::new());
    }
    let key = |app: &GadgetsPcAppV1| {
        (app.name.clone(), GadgetsDeckCommandV1::Tool { widget_id: card.id.clone(), action: "app_open".to_owned(), target: app.id.clone() })
    };
    Some(pinned_apps(card, tools).into_iter().map(key).collect())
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
    fn nomes_que_virariam_opcoes_do_programa_sao_recusados() {
        assert!(valid_repo("bcristovam-dev/tokibi.app") && valid_ref("feat/x-1"));
        for bad in ["-R/x", "a/-b", "a/b/c", "a", "a/b c", "", "a/..", "a/b;c"] {
            assert!(!valid_repo(bad), "{bad}");
        }
        assert!(!valid_ref("--help") && !valid_ref("a..b") && !valid_ref("a/") && !valid_ref(""));
        assert_eq!(workflow_parts("a/b|ci.yml"), Some(("a/b", "ci.yml")));
        assert!(workflow_parts("a/b|--x.yml").is_none() && workflow_parts("a/b|../ci.yml").is_none() && workflow_parts("a/b|ci").is_none());
    }

    #[test]
    fn cada_cartao_precisa_do_controle_e_do_item_escolhido() {
        let ids = r#"["a/b|ci.yml|Testes","a/b|ci.yml|De novo","x|y","a/b|rel.yaml"]"#;
        let on = card("workflow-runner", &[("ids", ids), ("control", "true")]);
        assert_eq!(chosen_workflows(&on), [("a/b|ci.yml".to_owned(), "Testes".to_owned()), ("a/b|rel.yaml".to_owned(), "rel.yaml".to_owned())]);
        assert!(tool_action_allowed(&on, "workflow_run", "a/b|ci.yml").is_ok());
        assert_eq!(tool_action_allowed(&on, "workflow_run", "a/b|x.yml"), Err("tool_action_unknown"));
        assert_eq!(tool_action_allowed(&card("workflow-runner", &[("ids", ids)]), "workflow_run", "a/b|ci.yml"), Err("tool_control_not_allowed"));
        assert_eq!(tool_action_allowed(&card("docker", &[]), "docker_stop", "x"), Err("tool_control_not_allowed"));
        assert!(tool_action_allowed(&card("clock", &[("control", "true")]), "app_open", "x").is_err());
    }

    #[test]
    fn filtros_e_placa() {
        let item = |name: &str, project: &str, running: bool| GadgetsContainerV1 { name: name.into(), project: project.into(), running, ..GadgetsContainerV1::default() };
        let mut tools = GadgetsToolStateV1 { containers: vec![item("db", "Loja", true), item("web", "loja", false), item("x", "", true)], ..GadgetsToolStateV1::default() };
        assert_eq!(card_containers(&card("docker", &[("filter", "LOJA")]), &tools).len(), 2);
        assert_eq!(card_containers(&card("docker", &[("stopped", "false")]), &tools).len(), 2);
        tools.apps = ["Bloco de Notas", "Spotify"].iter().map(|name| GadgetsPcAppV1 { id: (*name).into(), name: (*name).into() }).collect();
        let apps = card("apps", &[("pinned", "spotify, Nada ,bloco de notas"), ("control", "true"), ("confirm", "false")]);
        assert_eq!(tool_board_keys(&apps, &tools).unwrap().iter().map(|(name, _)| name.as_str()).collect::<Vec<_>>(), ["Spotify", "Bloco de Notas"]);
        let quoted = card("apps", &[("pinned", r#"["Spotify"]"#), ("control", "true"), ("confirm", "false")]);
        assert_eq!(tool_board_keys(&quoted, &tools).unwrap().len(), 1);
        assert!(tool_board_keys(&card("apps", &[("pinned", "Spotify"), ("control", "true")]), &tools).unwrap().is_empty());
        assert!(tool_board_keys(&card("docker", &[]), &tools).is_none());
    }
}
