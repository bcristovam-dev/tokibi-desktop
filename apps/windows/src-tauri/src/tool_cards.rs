//! Docker, workflows do GitHub e aplicativos do menu Iniciar dos cartões salvos.
//!
//! Regras de segurança:
//! - só rodam o Docker, o GitHub CLI e um comando fixo do PowerShell, sem shell e sem texto livre nos argumentos;
//! - nada é consultado sem um cartão salvo que use o dado;
//! - cada comando exige o cartão salvo, o controle ligado e um item que o próprio host listou;
//! - a conta do GitHub continua no GitHub CLI: o Tokibi não vê o token.

use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};

use serde_json::Value;
use tokibi_contracts::gadgets_hub::{GadgetsContainerV1, GadgetsPcAppV1, GadgetsPersistedConfigV1, GadgetsToolStateV1, GadgetsWorkflowV1};
use tokibi_core::gadgets_hub::sanitize_plain_text;
use tokibi_core::tool_cards::{chosen_workflows, valid_ref, valid_repo, workflow_parts};
use tokibi_core::web_feeds::feed_date;

use crate::github_contrib::needs_login;
use crate::panel_widgets::saved_cards;
use crate::tool_process::{find_on_path, run_tool};

const MAX_OUTPUT: u64 = 2 * 1024 * 1024;
const READ_TIMEOUT: Duration = Duration::from_secs(20);
/// Parar um container pode levar os 10 segundos que o Docker dá a ele.
const ACTION_TIMEOUT: Duration = Duration::from_secs(60);
const DOCKER_REFRESH: Duration = Duration::from_secs(15);
const WORKFLOW_REFRESH: Duration = Duration::from_secs(90);
/// Intervalo enquanto algum workflow está em execução.
const WORKFLOW_BUSY: Duration = Duration::from_secs(20);
const APPS_REFRESH: Duration = Duration::from_secs(10 * 60);
const MAX_CONTAINERS: usize = 60;
const MAX_APPS: usize = 400;
/// Comando fixo: nome e código de cada aplicativo do menu Iniciar, inclusive os da Microsoft Store.
const LIST_APPS: &str = "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-StartApps | Select-Object Name,AppID | ConvertTo-Json -Compress";

/// O que os cartões salvos usam.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(crate) struct ToolNeeds {
    docker: bool,
    apps: bool,
    /// O acompanhamento do GitHub está ligado em Geral.
    github: bool,
    workflows: Vec<String>,
}

/// Momento da última leitura de uma fonte.
#[derive(Default)]
struct Turn {
    at: Option<Instant>,
    loading: bool,
}

impl Turn {
    /// Reserva a leitura se ela venceu e nenhuma outra está em andamento.
    fn due(&mut self, every: Duration) -> bool {
        let due = !self.loading && self.at.is_none_or(|at| at.elapsed() >= every);
        self.loading |= due;
        due
    }

    fn done(&mut self) {
        self.loading = false;
        self.at = Some(Instant::now());
    }
}

#[derive(Default)]
struct Store {
    docker: Turn,
    docker_status: &'static str,
    containers: Vec<GadgetsContainerV1>,
    github: Turn,
    github_status: &'static str,
    runs: BTreeMap<String, GadgetsWorkflowV1>,
    apps: Turn,
    /// Aplicativos e o código do Windows de cada um.
    app_list: Vec<(GadgetsPcAppV1, String)>,
}

static STORE: Mutex<Option<Store>> = Mutex::new(None);

fn store() -> MutexGuard<'static, Option<Store>> {
    STORE.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

fn with_store<T>(change: impl FnOnce(&mut Store) -> T) -> T {
    change(store().get_or_insert_with(Store::default))
}

/// Reúne o que os cartões salvos precisam.
pub(crate) fn tool_needs(config: &GadgetsPersistedConfigV1) -> ToolNeeds {
    let mut needs = ToolNeeds { github: config.general.ai.github_enabled, ..ToolNeeds::default() };
    for card in saved_cards(config) {
        match card.widget_type.as_str() {
            "docker" => needs.docker = true,
            "apps" => needs.apps = true,
            "workflow-runner" => {
                for (id, _) in chosen_workflows(&card) {
                    if !needs.workflows.contains(&id) {
                        needs.workflows.push(id);
                    }
                }
            }
            _ => {}
        }
    }
    needs
}

/// Devolve o que já foi lido e atualiza em segundo plano o que venceu.
///
/// # Parâmetros
/// - `on_change`: chamado quando uma leitura termina (entrada).
pub(crate) fn tool_state(needs: &ToolNeeds, on_change: impl Fn() + Clone + Send + 'static) -> GadgetsToolStateV1 {
    let (state, docker, github, apps) = with_store(|store| {
        let docker = needs.docker && store.docker.due(DOCKER_REFRESH);
        let busy = store.runs.values().any(|run| run.status == "running");
        // Um workflow recém-escolhido não espera a próxima rodada.
        if needs.workflows.iter().any(|id| !store.runs.contains_key(id)) && store.github_status == "ready" {
            store.github.at = None;
        }
        let github = needs.github && !needs.workflows.is_empty() && store.github.due(if busy { WORKFLOW_BUSY } else { WORKFLOW_REFRESH });
        let apps = needs.apps && store.apps.due(APPS_REFRESH);
        // Um cartão removido também encerra o que ficou guardado dele.
        store.runs.retain(|id, _| needs.workflows.contains(id));
        if !needs.docker {
            store.containers.clear();
        }
        if !needs.apps && !store.apps.loading {
            store.app_list.clear();
            store.apps.at = None;
        }
        let shown = |used: bool, status: &'static str| if !used { "" } else if status.is_empty() { "loading" } else { status }.to_owned();
        let state = GadgetsToolStateV1 {
            docker_status: shown(needs.docker, store.docker_status),
            containers: store.containers.clone(),
            github_status: if needs.github { shown(!needs.workflows.is_empty(), store.github_status) } else { "disabled".to_owned() },
            workflows: store.runs.values().cloned().collect(),
            apps: store.app_list.iter().map(|(app, _)| app.clone()).collect(),
        };
        (state, docker, github, apps)
    });
    if docker {
        spawn(refresh_docker, on_change.clone(), |store| store.docker.done());
    }
    if github {
        let ids = needs.workflows.clone();
        spawn(move || refresh_workflows(&ids), on_change.clone(), |store| store.github.done());
    }
    if apps {
        spawn(refresh_apps, on_change, |store| store.apps.done());
    }
    state
}

/// Executa uma leitura em segundo plano. `done` libera a próxima, mesmo se a thread não iniciar.
fn spawn(read: impl FnOnce() + Send + 'static, on_change: impl Fn() + Send + 'static, done: fn(&mut Store)) {
    let work = move || {
        read();
        with_store(done);
        on_change();
    };
    if std::thread::Builder::new().name("tokibi-tools".to_owned()).spawn(work).is_err() {
        with_store(done);
    }
}

/// Localiza o Docker ou, sem ele, o Podman.
fn docker_program() -> Option<PathBuf> {
    let desktop = || {
        let folder = std::env::var_os("ProgramFiles").map(PathBuf::from)?;
        Some(folder.join(r"Docker\Docker\resources\bin\docker.exe")).filter(|file| file.is_file())
    };
    let name = |tool: &str| format!("{tool}{}", std::env::consts::EXE_SUFFIX);
    find_on_path(&name("docker")).or_else(desktop).or_else(|| find_on_path(&name("podman")))
}

fn refresh_docker() {
    let Some(program) = docker_program() else {
        return with_store(|store| {
            store.docker_status = "missing";
            store.containers.clear();
        });
    };
    let listed = run_tool(&program, &["ps", "-a", "--format", "{{json .}}"], READ_TIMEOUT, MAX_OUTPUT).filter(|out| out.ok);
    let Some(listed) = listed else {
        return with_store(|store| {
            store.docker_status = "closed";
            store.containers.clear();
        });
    };
    let mut containers = parse_containers(&listed.stdout);
    if containers.iter().any(|item| item.running) {
        // O uso é um complemento: sem ele, a lista continua valendo.
        if let Some(usage) = run_tool(&program, &["stats", "--no-stream", "--format", "{{json .}}"], READ_TIMEOUT, MAX_OUTPUT).filter(|out| out.ok) {
            add_usage(&mut containers, &usage.stdout);
        }
    }
    with_store(|store| {
        store.docker_status = "ready";
        store.containers = containers;
    });
}

/// Lê um objeto JSON por linha.
fn json_lines(raw: &[u8]) -> Vec<Value> {
    String::from_utf8_lossy(raw).lines().filter_map(|line| serde_json::from_str(line.trim()).ok()).collect()
}

/// Texto do primeiro campo presente. O Podman muda alguns nomes e devolve listas em outros.
fn field(item: &Value, names: &[&str]) -> String {
    let text = |value: &Value| value.as_str().map(str::to_owned).or_else(|| value.as_array()?.first()?.as_str().map(str::to_owned));
    names.iter().find_map(|name| item.get(name).and_then(text)).unwrap_or_default()
}

/// Código curto de um container, igual na lista e no uso.
fn container_id(item: &Value) -> String {
    field(item, &["ID", "Id", "id", "ContainerID"]).chars().take(12).filter(char::is_ascii_hexdigit).collect()
}

fn parse_containers(raw: &[u8]) -> Vec<GadgetsContainerV1> {
    let mut list: Vec<GadgetsContainerV1> = json_lines(raw)
        .iter()
        .filter_map(|item| {
            let id = container_id(item);
            // No Docker os rótulos são um texto só; no Podman, um objeto.
            let labels = item.get("Labels");
            let project = labels.and_then(|value| value.get("com.docker.compose.project")).and_then(Value::as_str).or_else(|| {
                labels.and_then(Value::as_str)?.split(',').find_map(|label| label.strip_prefix("com.docker.compose.project="))
            });
            Some(GadgetsContainerV1 {
                name: sanitize_plain_text(field(item, &["Names", "Name"]).trim_start_matches('/'), 48),
                image: sanitize_plain_text(&field(item, &["Image"]), 60),
                project: sanitize_plain_text(project.unwrap_or(""), 40),
                running: field(item, &["State"]).eq_ignore_ascii_case("running"),
                detail: sanitize_plain_text(&field(item, &["Status"]), 48),
                id,
                ..GadgetsContainerV1::default()
            })
            .filter(|item| item.id.len() == 12 && !item.name.is_empty())
        })
        .take(MAX_CONTAINERS)
        .collect();
    list.sort_by_key(|item| (!item.running, item.project.to_lowercase(), item.name.to_lowercase()));
    list
}

fn add_usage(containers: &mut [GadgetsContainerV1], raw: &[u8]) {
    for item in json_lines(raw) {
        let id = container_id(&item);
        if let Some(container) = containers.iter_mut().find(|container| container.id == id) {
            let percent = field(&item, &["CPUPerc", "CPU"]);
            let percent = percent.trim().trim_end_matches('%').parse::<f64>().ok().filter(|value| (0.0..=100_000.0).contains(value));
            container.cpu_tenths = percent.map(|value| (value * 10.0).round() as u32);
            // Vem como `120MiB / 7.6GiB`; o limite não cabe no cartão.
            container.memory = sanitize_plain_text(field(&item, &["MemUsage"]).split('/').next().unwrap_or(""), 16);
        }
    }
}

/// Inicia, para ou reinicia um container que está na última lista.
///
/// # Parâmetros
/// - `action`: `docker_start`, `docker_stop` ou `docker_restart` (entrada).
/// - `on_change`: chamado depois da nova leitura (entrada).
pub(crate) fn docker_action(id: &str, action: &str, on_change: impl Fn() + Clone + Send + 'static) -> Result<&'static str, &'static str> {
    if !with_store(|store| store.containers.iter().any(|item| item.id == id)) {
        return Err("container_missing");
    }
    let (verb, done) = match action {
        "docker_start" => ("start", "Container iniciado"),
        "docker_stop" => ("stop", "Container parado"),
        "docker_restart" => ("restart", "Container reiniciado"),
        _ => return Err("tool_action_unknown"),
    };
    let program = docker_program().ok_or("docker_missing")?;
    let result = run_tool(&program, &[verb, id], ACTION_TIMEOUT, 64 * 1024);
    if with_store(|store| {
        store.docker.at = None;
        store.docker.due(DOCKER_REFRESH)
    }) {
        spawn(refresh_docker, on_change, |store| store.docker.done());
    }
    if result.is_some_and(|out| out.ok) { Ok(done) } else { Err("docker_refused") }
}

/// Lê a última execução de cada workflow. Uma falha isolada não esconde as outras.
fn refresh_workflows(ids: &[String]) {
    let Some(gh) = crate::ai_telemetry::resolve_gh_executable() else {
        return with_store(|store| store.github_status = "missing");
    };
    let mut status = "error";
    for id in ids {
        let Some((repo, file)) = workflow_parts(id) else { continue };
        let args = ["run", "list", "--repo", repo, "--workflow", file, "--limit", "1", "--json", "status,conclusion,createdAt,headBranch"];
        match run_tool(&gh, &args, READ_TIMEOUT, MAX_OUTPUT) {
            Some(out) if out.ok => {
                status = "ready";
                let run = parse_run(id, &out.stdout);
                with_store(|store| store.runs.insert(id.clone(), run));
            }
            Some(out) if needs_login(&out.stderr) => {
                status = "auth";
                break;
            }
            _ => {
                with_store(|store| {
                    store.runs.entry(id.clone()).or_insert_with(|| GadgetsWorkflowV1 { id: id.clone(), ..GadgetsWorkflowV1::default() });
                });
            }
        }
    }
    with_store(|store| store.github_status = status);
}

fn parse_run(id: &str, raw: &[u8]) -> GadgetsWorkflowV1 {
    let root: Value = serde_json::from_slice(raw).unwrap_or(Value::Null);
    let Some(run) = root.as_array().and_then(|list| list.first()) else {
        let status = if root.is_null() { "" } else { "none" };
        return GadgetsWorkflowV1 { id: id.to_owned(), status: status.to_owned(), ..GadgetsWorkflowV1::default() };
    };
    let text = |key: &str| run.get(key).and_then(Value::as_str).unwrap_or("");
    let status = match (text("status"), text("conclusion")) {
        ("completed", "success" | "neutral") => "ok",
        ("completed", "cancelled" | "skipped" | "stale") => "cancelled",
        ("completed", _) => "failed",
        _ => "running",
    };
    GadgetsWorkflowV1 { id: id.to_owned(), status: status.to_owned(), branch: sanitize_plain_text(text("headBranch"), 60), epoch: feed_date(text("createdAt")) }
}

/// Workflows ativos de um repositório, para o editor do cartão.
///
/// # Retorno
/// Arquivo e nome de cada um.
pub(crate) fn list_workflows(repo: &str) -> Result<Vec<(String, String)>, &'static str> {
    if !valid_repo(repo) {
        return Err("repo_invalid");
    }
    let gh = crate::ai_telemetry::resolve_gh_executable().ok_or("github_missing")?;
    let out = run_tool(&gh, &["workflow", "list", "--repo", repo, "--limit", "50", "--json", "path,name"], READ_TIMEOUT, MAX_OUTPUT).ok_or("github_failed")?;
    if !out.ok {
        return Err(if needs_login(&out.stderr) { "github_auth" } else { "repo_not_found" });
    }
    let root: Value = serde_json::from_slice(&out.stdout).map_err(|_| "github_failed")?;
    let text = |item: &Value, key: &str| item.get(key).and_then(Value::as_str).unwrap_or("").to_owned();
    let items = root.as_array().ok_or("github_failed")?.iter().filter_map(|item| {
        let path = text(item, "path");
        // Workflows criados pelo próprio GitHub não têm arquivo e não podem ser iniciados.
        let file = path.strip_prefix(".github/workflows/")?.to_owned();
        workflow_parts(&format!("{repo}|{file}"))?;
        // Aspas e barras verticais separam os campos da opção salva.
        let name = sanitize_plain_text(&text(item, "name").replace(['"', '|', '\\'], " "), 60);
        Some((file, name))
    });
    Ok(items.collect())
}

/// Inicia um workflow já autorizado pelo cartão.
///
/// # Parâmetros
/// - `branch`: ramo escolhido no cartão, ou vazio para o padrão do repositório (entrada).
pub(crate) fn run_workflow(id: &str, branch: &str, on_change: impl Fn() + Clone + Send + 'static) -> Result<&'static str, &'static str> {
    let (repo, file) = workflow_parts(id).ok_or("tool_action_unknown")?;
    let gh = crate::ai_telemetry::resolve_gh_executable().ok_or("github_missing")?;
    let mut args = vec!["workflow", "run", file, "--repo", repo];
    if !branch.is_empty() {
        if !valid_ref(branch) {
            return Err("branch_invalid");
        }
        args.extend(["--ref", branch]);
    }
    let out = run_tool(&gh, &args, ACTION_TIMEOUT, 64 * 1024).ok_or("github_failed")?;
    if !out.ok {
        return Err(if needs_login(&out.stderr) {
            "github_auth"
        } else if out.stderr.contains("workflow_dispatch") {
            "workflow_not_manual"
        } else if out.stderr.contains("403") {
            "github_denied"
        } else {
            "github_failed"
        });
    }
    // A execução leva alguns segundos para aparecer na lista do GitHub.
    let id = id.to_owned();
    let reserved = with_store(|store| {
        store.github.at = None;
        store.github.due(WORKFLOW_BUSY)
    });
    if reserved {
        let read = move || {
            std::thread::sleep(Duration::from_secs(5));
            refresh_workflows(&[id]);
        };
        spawn(read, on_change, |store| {
            store.github.done();
            // Deixa a próxima leitura completa vir logo.
            store.github.at = Instant::now().checked_sub(WORKFLOW_REFRESH.saturating_sub(WORKFLOW_BUSY)).or(store.github.at);
        });
    }
    Ok("Workflow iniciado")
}

/// Programas do menu Iniciar com o código do Windows de cada um. Bloqueia a thread que chama.
pub(crate) fn installed_apps() -> Option<Vec<(GadgetsPcAppV1, String)>> {
    let program = std::env::var_os("SystemRoot").map(|root| PathBuf::from(root).join(r"System32\WindowsPowerShell\v1.0\powershell.exe"));
    let args = ["-NoProfile", "-NonInteractive", "-Command", LIST_APPS];
    let out = program.and_then(|program| run_tool(&program, &args, READ_TIMEOUT, MAX_OUTPUT)).filter(|out| out.ok);
    out.map(|out| parse_apps(&out.stdout))
}

fn refresh_apps() {
    if let Some(list) = installed_apps() {
        with_store(|store| store.app_list = list);
    }
}

/// Lê a lista do menu Iniciar, sem desinstaladores, manuais e atalhos de sites.
fn parse_apps(raw: &[u8]) -> Vec<(GadgetsPcAppV1, String)> {
    let text = String::from_utf8_lossy(raw);
    let root: Value = serde_json::from_str(text.trim_start_matches('\u{feff}').trim()).unwrap_or(Value::Null);
    let single = std::slice::from_ref(&root);
    let mut list: Vec<(GadgetsPcAppV1, String)> = Vec::new();
    for item in root.as_array().map_or(single, Vec::as_slice) {
        let text = |key: &str| item.get(key).and_then(Value::as_str).unwrap_or("");
        let (name, code) = (sanitize_plain_text(text("Name"), 48), text("AppID"));
        let lower = name.to_lowercase();
        let noise = ["uninstall", "desinstalar", "readme", "leia-me", "release notes", "manual"].iter().any(|word| lower.contains(word));
        let valid = !code.is_empty() && code.len() <= 400 && !code.contains("://") && !code.chars().any(|c| c.is_control() || c == '"');
        if name.is_empty() || noise || !valid || list.len() >= MAX_APPS || list.iter().any(|(app, _)| app.name.to_lowercase() == lower) {
            continue;
        }
        list.push((GadgetsPcAppV1 { id: app_id(code), name }, code.to_owned()));
    }
    list.sort_by_key(|(app, _)| app.name.to_lowercase());
    list
}

/// Código enviado às telas no lugar do endereço do aplicativo (FNV-1a de 64 bits).
fn app_id(code: &str) -> String {
    let hash = code.bytes().fold(0xcbf2_9ce4_8422_2325_u64, |hash, byte| (hash ^ u64::from(byte)).wrapping_mul(0x0100_0000_01b3));
    format!("{hash:016x}")
}

/// Endereço do Windows para o aplicativo `id` da última lista.
pub(crate) fn app_target(id: &str) -> Result<String, &'static str> {
    with_store(|store| store.app_list.iter().find(|(app, _)| app.id == id).map(|(_, code)| format!(r"shell:AppsFolder\{code}"))).ok_or("app_missing")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn le_containers_do_docker_e_do_podman() {
        let raw = br#"{"ID":"aaaaaaaaaaaa","Names":"web","Image":"nginx","State":"exited","Status":"Exited (0) 2 hours ago","Labels":"a=b,com.docker.compose.project=loja,c=d"}
nada
{"Id":"bbbbbbbbbbbbffff","Names":["db"],"Image":"postgres:16","State":"running","Status":"Up 3 hours","Labels":{"com.docker.compose.project":"loja"}}
{"ID":"--help","Names":"x"}"#;
        let mut list = parse_containers(raw);
        assert_eq!(list.iter().map(|item| (item.name.as_str(), item.project.as_str(), item.running)).collect::<Vec<_>>(), [("db", "loja", true), ("web", "loja", false)]);
        add_usage(&mut list, br#"{"ID":"bbbbbbbbbbbb","CPUPerc":"12.34%","MemUsage":"120MiB / 7.6GiB"}"#);
        assert_eq!((list[0].cpu_tenths, list[0].memory.as_str(), list[1].cpu_tenths), (Some(123), "120MiB", None));
    }

    #[test]
    fn le_a_ultima_execucao() {
        let run = parse_run("a/b|ci.yml", br#"[{"status":"completed","conclusion":"timed_out","createdAt":"2026-12-23T12:00:00Z","headBranch":"main"}]"#);
        assert_eq!((run.status.as_str(), run.branch.as_str(), run.epoch), ("failed", "main", 1_798_027_200));
        assert_eq!(parse_run("x", br#"[{"status":"queued","conclusion":""}]"#).status, "running");
        assert_eq!(parse_run("x", b"[]").status, "none");
        assert_eq!(parse_run("x", b"erro").status, "");
    }

    #[test]
    fn a_lista_de_aplicativos_ignora_o_que_nao_abre_um_programa() {
        let raw = "\u{feff}[{\"Name\":\"Spotify\",\"AppID\":\"Spotify.exe!App\"},{\"Name\":\"spotify\",\"AppID\":\"b\"},{\"Name\":\"Desinstalar X\",\"AppID\":\"c\"},{\"Name\":\"Site\",\"AppID\":\"https://a.dev\"},{\"Name\":\"Bloco de Notas\",\"AppID\":\"n\"}]";
        let list = parse_apps(raw.as_bytes());
        assert_eq!(list.iter().map(|(app, _)| app.name.as_str()).collect::<Vec<_>>(), ["Bloco de Notas", "Spotify"]);
        assert_eq!(parse_apps(br#"{"Name":"Um","AppID":"x"}"#).len(), 1);
        assert!(parse_apps(b"").is_empty());
    }
}
