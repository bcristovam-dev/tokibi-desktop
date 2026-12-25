//! Ajustes que um widget resolve ali mesmo: ligar a agenda pelo endereço copiado, entrar no GitHub e mostrar os limites
//! do Claude. A janela só escolhe um ajuste desta lista; páginas, programas e argumentos são fixos.
//!
//! Regras de segurança:
//! - a área de transferência só é lida enquanto a pessoa está ligando a agenda, e só o endereço de um calendário é usado;
//! - o endereço da agenda não volta para as telas: elas recebem o nome do calendário;
//! - o GitHub é ligado pelo programa oficial, que guarda a chave dele. O Tokibi só mostra o código de uso único.

use std::{
    io::{BufRead, BufReader, Read},
    path::Path,
    sync::{Mutex, MutexGuard},
    time::{Duration, Instant},
};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};
use tokibi_core::calendar_feeds::copied_calendar_link;

use crate::gadgets_hub_engine::GadgetsHubRuntimeManager;

/// Páginas em que a pessoa copia o endereço da agenda.
const GOOGLE_PAGE: &str = "https://calendar.google.com/calendar/u/0/r/settings";
const OUTLOOK_PAGE: &str = "https://outlook.live.com/calendar/0/options/calendar/SharedCalendars";
/// Página em que a pessoa digita o código do GitHub.
const GITHUB_PAGE: &str = "https://github.com/login/device";
/// Tempo máximo de um ajuste à espera da pessoa.
const PATIENCE: Duration = Duration::from_secs(15 * 60);
/// Maior texto copiado que pode ser o endereço de uma agenda.
const MAX_COPIED: usize = 1_024;
/// Argumentos do programa oficial do GitHub. Sem um terminal, ele escreve o código e espera.
const GITHUB_LOGIN: [&str; 7] = ["auth", "login", "--hostname", "github.com", "--git-protocol", "https", "--web"];

/// Evento que faz os widgets lerem de novo os limites do Claude e o GitHub.
const HUB_CHANGED: &str = "widget-hub-changed";

/// Situação de um ajuste, como a tela a vê.
#[derive(Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SetupView {
    /// `calendar-google`, `calendar-outlook`, `github` ou `claude`; vazio sem nenhum ajuste.
    step: &'static str,
    /// `waiting`, `checking`, `installing`, `code`, `done` ou `failed`.
    phase: &'static str,
    /// Código de uso único do GitHub.
    code: String,
    /// Código curto do motivo, quando algo precisa de atenção.
    problem: String,
    /// Nome do calendário ligado.
    name: String,
}

/// Ajuste em andamento. `turn` cresce a cada pedido: a thread de um pedido antigo para sozinha.
struct Job {
    turn: u64,
    view: SetupView,
}

static JOB: Mutex<Option<Job>> = Mutex::new(None);

fn job() -> MutexGuard<'static, Option<Job>> {
    JOB.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// Começa o ajuste `step` no lugar do anterior e devolve o número dele.
fn begin(step: &'static str, phase: &'static str) -> u64 {
    let mut guard = job();
    let turn = guard.as_ref().map_or(0, |job| job.turn) + 1;
    *guard = Some(Job { turn, view: SetupView { step, phase, ..SetupView::default() } });
    turn
}

/// Muda a situação do ajuste `turn`. Devolve `false` se ele já foi trocado ou cancelado.
fn change(turn: u64, edit: impl FnOnce(&mut SetupView)) -> bool {
    match job().as_mut() {
        Some(job) if job.turn == turn && !job.view.step.is_empty() => {
            edit(&mut job.view);
            true
        }
        _ => false,
    }
}

/// Diz se o ajuste `turn` ainda é o atual.
fn is_current(turn: u64) -> bool {
    change(turn, |_| {})
}

/// Encerra o ajuste `turn` com um motivo.
fn fail(turn: u64, problem: &str) {
    change(turn, |view| {
        view.phase = "failed";
        view.problem = problem.to_owned();
    });
}

/// Situação atual, para a resposta de um comando.
fn view() -> SetupView {
    job().as_ref().map(|job| job.view.clone()).unwrap_or_default()
}

/// Só a janela principal e o painel de opções de um widget fazem ajustes.
fn require_setup_window(window: &WebviewWindow) -> Result<(), String> {
    if window.label() == "main" || crate::desktop_area::is_options_label(window.label()) { Ok(()) } else { Err("Operação indisponível nesta janela.".into()) }
}

/// Começa um ajuste. A situação é acompanhada por `widget_setup_state`.
///
/// # Parâmetros
/// - `window`: janela principal ou painel de opções.
/// - `step`: `calendar-google`, `calendar-outlook`, `github`, `claude`, `recent` ou `capture`. Os dois últimos só abrem
///   uma tela do Windows.
#[tauri::command]
pub async fn widget_setup_start(window: WebviewWindow, step: String) -> Result<SetupView, String> {
    require_setup_window(&window)?;
    let app = window.app_handle().clone();
    match step.as_str() {
        "calendar-google" => watch_calendar(app, "calendar-google", GOOGLE_PAGE, "Google")?,
        "calendar-outlook" => watch_calendar(app, "calendar-outlook", OUTLOOK_PAGE, "Outlook")?,
        "github" => {
            let turn = begin("github", "checking");
            run(turn, move || link_github(&app, turn))?;
        }
        "claude" => {
            let turn = begin("claude", "checking");
            run(turn, move || show_claude_limits(&app, turn))?;
        }
        "recent" => crate::widget_launch::open_recent_settings()?,
        "capture" => crate::widget_launch::start_capture()?,
        _ => return Err("Ajuste desconhecido.".into()),
    }
    Ok(view())
}

/// Situação do ajuste em andamento ou do último que terminou.
/// `window` precisa ser a janela principal ou o painel de opções.
#[tauri::command]
pub fn widget_setup_state(window: WebviewWindow) -> Result<SetupView, String> {
    require_setup_window(&window)?;
    Ok(view())
}

/// Desiste do ajuste em andamento.
/// `window` precisa ser a janela principal ou o painel de opções.
#[tauri::command]
pub fn widget_setup_cancel(window: WebviewWindow) -> Result<SetupView, String> {
    require_setup_window(&window)?;
    begin("", "");
    Ok(view())
}

/// Programa do menu Iniciar que um widget pode abrir.
#[derive(Serialize)]
pub struct AppChoice {
    id: String,
    label: String,
    /// Código do programa no Windows, guardado na configuração do widget.
    open: String,
}

/// Programas instalados neste PC, para a pessoa escolher o que o widget abre.
/// `window` precisa ser a janela principal ou o painel de opções.
#[tauri::command]
pub async fn widget_app_choices(window: WebviewWindow) -> Result<Vec<AppChoice>, String> {
    require_setup_window(&window)?;
    let list = tauri::async_runtime::spawn_blocking(crate::tool_cards::installed_apps)
        .await
        .map_err(|error| error.to_string())?
        .ok_or("O Windows não informou os programas deste PC.")?;
    Ok(list.into_iter().map(|(app, code)| AppChoice { id: format!("app-{}", app.id), label: app.name, open: code }).collect())
}

/// Roda um ajuste em uma thread própria.
fn run(turn: u64, work: impl FnOnce() + Send + 'static) -> Result<(), String> {
    std::thread::Builder::new().name("tokibi-setup".to_owned()).spawn(work).map(|_| ()).map_err(|_| {
        fail(turn, "setup_failed");
        "Não foi possível começar. Tente de novo.".to_owned()
    })
}

/// Abre a página da agenda e espera a pessoa copiar o endereço dela.
///
/// # Parâmetros
/// - `step`: ajuste mostrado na tela.
/// - `page`: página fixa a abrir.
/// - `fallback`: nome do calendário quando ele não informa um.
fn watch_calendar(app: AppHandle, step: &'static str, page: &'static str, fallback: &'static str) -> Result<(), String> {
    // O que já estava copiado não conta: vale só a cópia feita depois deste ponto.
    let mut seen = crate::clipboard_history::sequence();
    let turn = begin(step, "waiting");
    if let Err(problem) = crate::deck_actions::open_account_page(page) {
        fail(turn, problem);
        return Err("O navegador não abriu. Tente de novo.".into());
    }
    run(turn, move || {
        let limit = Instant::now() + PATIENCE;
        while Instant::now() < limit {
            std::thread::sleep(Duration::from_millis(350));
            if !is_current(turn) {
                return;
            }
            let now = crate::clipboard_history::sequence();
            if now == seen {
                continue;
            }
            seen = now;
            let Some(text) = crate::clipboard_history::read_text(MAX_COPIED).map(zeroize::Zeroizing::new) else { continue };
            let Some(url) = copied_calendar_link(&text).map(zeroize::Zeroizing::new) else {
                // Copiou outro endereço da mesma página: dizer qual é o certo ajuda mais que o silêncio.
                if text.trim_start().starts_with("https://calendar.google.com/") || text.trim_start().starts_with("https://outlook.") {
                    change(turn, |view| view.problem = "calendar_other_link".to_owned());
                }
                continue;
            };
            change(turn, |view| {
                view.phase = "checking";
                view.problem = String::new();
            });
            let id = crate::operational_logging::OperationalLogger::new_operation_id();
            match crate::agenda_feeds::connect_link(&url, fallback, id) {
                Ok(name) => {
                    crate::gadgets_hub_engine::agenda_notifier(&app)();
                    change(turn, |view| {
                        view.phase = "done";
                        view.name = name;
                    });
                    return;
                }
                Err(problem) => {
                    let public = problem == "calendar_no_answer" && url.contains("/public/");
                    change(turn, |view| {
                        view.phase = "waiting";
                        view.problem = if public { "calendar_public_link" } else { problem }.to_owned();
                    });
                }
            }
        }
        fail(turn, "setup_timeout");
    })
}

/// Liga o GitHub: instala o programa oficial, se faltar, e entra na conta pelo navegador.
fn link_github(app: &AppHandle, turn: u64) {
    let Some(hub) = app.try_state::<GadgetsHubRuntimeManager>() else { return fail(turn, "setup_failed") };
    if hub.enable_ai(app, "github").is_err() {
        return fail(turn, "setup_failed");
    }
    if crate::ai_telemetry::resolve_gh_executable().is_none() {
        change(turn, |view| view.phase = "installing");
        if hub.install_dependency("github_cli").is_err() {
            return fail(turn, "install_failed");
        }
    }
    let Some(gh) = crate::ai_telemetry::resolve_gh_executable() else { return fail(turn, "install_failed") };
    // Quem já entrou só precisava ligar a leitura.
    let ready = crate::tool_process::run_tool(&gh, &["auth", "status", "--hostname", "github.com"], Duration::from_secs(15), 64 * 1024).is_some_and(|out| out.ok);
    if !ready {
        if let Err(problem) = github_login(&gh, turn) {
            return fail(turn, problem);
        }
    }
    change(turn, |view| {
        view.phase = "checking";
        view.code = String::new();
    });
    crate::github_contrib::forget();
    // Os números chegam em alguns segundos. Uma leitura que já estava em andamento pode ser de antes da entrada.
    let limit = Instant::now() + Duration::from_secs(20);
    while is_current(turn) && Instant::now() < limit && !hub.github_ready() {
        hub.refresh_ai(true);
        std::thread::sleep(Duration::from_secs(2));
    }
    let _ = app.emit(HUB_CHANGED, ());
    change(turn, |view| view.phase = "done");
}

/// Pede a entrada ao programa do GitHub, mostra o código e espera a pessoa autorizar no navegador.
fn github_login(gh: &Path, turn: u64) -> Result<(), &'static str> {
    let mut child = crate::tool_process::start_tool(gh, &GITHUB_LOGIN).ok_or("github_login_failed")?;
    // O código pode sair em qualquer um dos dois canais, conforme a versão do programa.
    for source in [child.stdout.take().map(|out| Box::new(out) as Box<dyn Read + Send>), child.stderr.take().map(|err| Box::new(err) as Box<dyn Read + Send>)].into_iter().flatten() {
        std::thread::spawn(move || {
            for line in BufReader::new(source).lines().map_while(Result::ok) {
                let Some(code) = one_time_code(&line) else { continue };
                let shown = change(turn, |view| {
                    view.phase = "code";
                    view.code.clone_from(&code);
                });
                if shown {
                    let _ = crate::widget_launch::copy_text(&code);
                    let _ = crate::deck_actions::open_account_page(GITHUB_PAGE);
                }
            }
        });
    }
    let limit = Instant::now() + PATIENCE;
    loop {
        match child.try_wait() {
            Ok(Some(status)) if status.success() => return Ok(()),
            Ok(None) if is_current(turn) && Instant::now() < limit => std::thread::sleep(Duration::from_millis(250)),
            Ok(Some(_)) | Err(_) => return Err("github_login_failed"),
            Ok(None) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err("setup_timeout");
            }
        }
    }
}

/// Código no formato `ABCD-1234` em uma linha do programa do GitHub.
fn one_time_code(line: &str) -> Option<String> {
    let valid = |word: &&str| {
        let bytes = word.as_bytes();
        bytes.len() == 9 && bytes[4] == b'-' && bytes.iter().enumerate().all(|(index, byte)| index == 4 || byte.is_ascii_uppercase() || byte.is_ascii_digit())
    };
    line.split(|c: char| !(c.is_ascii_alphanumeric() || c == '-')).find(valid).map(str::to_owned)
}

/// Mostra os limites do Claude: instala o Claude Code, se faltar, abre a tela de uso e espera ela publicar os números.
fn show_claude_limits(app: &AppHandle, turn: u64) {
    let Some(hub) = app.try_state::<GadgetsHubRuntimeManager>() else { return fail(turn, "setup_failed") };
    if hub.enable_ai(app, "claude").is_err() {
        return fail(turn, "setup_failed");
    }
    if crate::ai_telemetry::resolve_claude_executable().is_none() {
        change(turn, |view| view.phase = "installing");
        if hub.install_dependency("claude_code").is_err() {
            return fail(turn, "install_failed");
        }
    }
    let Some(claude) = crate::ai_telemetry::resolve_claude_executable() else { return fail(turn, "install_failed") };
    // Uma pasta vazia só para isto: o Claude Code pergunta se pode confiar na pasta em que abre.
    let Ok(folder) = app.path().app_local_data_dir().map(|dir| dir.join("limites-do-claude")) else { return fail(turn, "setup_failed") };
    let since = crate::gadgets_compat::current_unix_epoch_seconds();
    if std::fs::create_dir_all(&folder).is_err() || crate::widget_launch::open_terminal_program(&claude, "/usage", &folder).is_err() {
        return fail(turn, "claude_open_failed");
    }
    change(turn, |view| view.phase = "waiting");
    let limit = Instant::now() + PATIENCE;
    while is_current(turn) && Instant::now() < limit {
        std::thread::sleep(Duration::from_secs(3));
        if hub.claude_limits_since(since) {
            // A conta pode ter acabado de entrar: confere a situação dela antes de avisar os widgets.
            hub.refresh_ai(true);
            std::thread::sleep(Duration::from_secs(3));
            let _ = app.emit(HUB_CHANGED, ());
            change(turn, |view| view.phase = "done");
            return;
        }
        hub.refresh_ai(false);
    }
    fail(turn, "setup_timeout");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_the_github_code() {
        assert_eq!(one_time_code("! First copy your one-time code: 9B5A-1F0C").as_deref(), Some("9B5A-1F0C"));
        assert_eq!(one_time_code("! One-time code (ABCD-1234) copied to clipboard").as_deref(), Some("ABCD-1234"));
        for other in ["Open this URL to continue in your web browser: https://github.com/login/device", "one-time code", "abcd-1234", "ABCDE-123"] {
            assert_eq!(one_time_code(other), None, "{other}");
        }
    }

    #[test]
    fn an_old_step_does_not_touch_the_new_one() {
        let first = begin("github", "checking");
        let second = begin("claude", "checking");
        assert!(!is_current(first) && is_current(second));
        fail(first, "x");
        assert!(view().phase == "checking" && view().step == "claude");
        assert!(change(second, |view| view.phase = "done"));
        // Cancelar também encerra o atual.
        let idle = begin("", "");
        assert!(!is_current(second) && !is_current(idle) && view().step.is_empty());
    }
}
