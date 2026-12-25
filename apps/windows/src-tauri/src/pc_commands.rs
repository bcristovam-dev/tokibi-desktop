//! Scripts, trechos de texto e energia dos cartões de comandos do PC.
//!
//! Regras de segurança:
//! - nenhum texto digitado na interface ou recebido da rede vira comando: um script só entra na lista quando a
//!   pessoa escolhe o arquivo em uma janela do Windows;
//! - o conteúdo autorizado é identificado por SHA-256. Se o arquivo mudar, ele não roda até ser autorizado de novo;
//! - os trechos ficam cifrados para o usuário do Windows (DPAPI), e as telas recebem só o nome;
//! - ações de energia esperam uma contagem, que pode ser cancelada.

use std::collections::{BTreeSet, HashMap};
use std::fs;
use std::io::{Read, Write as _};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex, MutexGuard, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use aws_lc_rs::digest::{SHA256, digest};
use base64::{Engine as _, engine::general_purpose::STANDARD};
use serde::{Deserialize, Serialize};
use tokibi_contracts::gadgets_hub::{GadgetsPcScriptV1, GadgetsPcSnippetV1, GadgetsPcStateV1, GadgetsPersistedConfigV1};
use tokibi_core::gadgets_hub::sanitize_plain_text;
use tokibi_core::pc_cards::{card_control, chosen_ids, chosen_services, clean_output, command_interval};

use crate::native_dialog::pick_path;
use crate::panel_widgets::saved_cards;

const MAX_ITEMS: usize = 60;
const MAX_SCRIPT: u64 = 1024 * 1024;
const MAX_SNIPPET: usize = 4_000;
/// Saída guardada enquanto o script roda e a parte enviada às telas.
const MAX_CAPTURE: usize = 64 * 1024;
const MAX_OUTPUT: usize = 1_500;
const PAD_TIMEOUT: Duration = Duration::from_secs(15 * 60);
/// O cartão Comando se repete, então cada execução precisa ser curta.
const COMMAND_TIMEOUT: Duration = Duration::from_secs(30);
/// Tempo para desistir de suspender, reiniciar ou desligar.
const POWER_DELAY: Duration = Duration::from_secs(10);

/// Script autorizado.
#[derive(Clone, Serialize, Deserialize)]
struct Script {
    id: String,
    label: String,
    path: PathBuf,
    /// SHA-256 do conteúdo autorizado, em base64.
    hash: String,
}

/// Trecho guardado. `sealed` é o texto cifrado, em base64.
#[derive(Clone, Serialize, Deserialize)]
struct Snippet {
    id: String,
    label: String,
    sealed: String,
}

#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(default)]
struct Library {
    scripts: Vec<Script>,
    snippets: Vec<Snippet>,
}

/// Última execução de um script.
#[derive(Clone, Default)]
struct Run {
    running: bool,
    status: &'static str,
    output: String,
    ran_at: i64,
    started: Option<Instant>,
}

/// Ação de energia em contagem.
struct Pending {
    action: &'static str,
    at: Instant,
    /// Identifica esta contagem, para um cancelamento não atingir a próxima.
    turn: u64,
}

#[derive(Default)]
struct State {
    library: Option<Library>,
    runs: HashMap<String, Run>,
    power: Option<Pending>,
    turn: u64,
}

static STATE: Mutex<Option<State>> = Mutex::new(None);
static FILE: OnceLock<PathBuf> = OnceLock::new();

fn state() -> MutexGuard<'static, Option<State>> {
    STATE.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// Executa `change` com o estado e o cadastro já lido do disco.
fn with_state<T>(change: impl FnOnce(&mut State, &mut Library) -> T) -> T {
    let mut guard = state();
    let state = guard.get_or_insert_with(State::default);
    let mut library = state.library.take().unwrap_or_else(|| FILE.get().map(|file| read_library(file)).unwrap_or_default());
    let out = change(state, &mut library);
    state.library = Some(library);
    out
}

/// Define onde fica o cadastro de scripts e trechos.
pub(crate) fn set_storage_dir(dir: &Path) {
    let _ = FILE.set(dir.join("pc-commands-v1.json"));
}

fn read_library(file: &Path) -> Library {
    fs::read(file).ok().and_then(|raw| serde_json::from_slice(&raw).ok()).unwrap_or_default()
}

/// Altera o cadastro e grava. Se a gravação falhar, nada muda.
fn update_library(change: impl FnOnce(&mut Library) -> Result<(), &'static str>) -> Result<(), &'static str> {
    let file = FILE.get().ok_or("pc_library_unavailable")?;
    with_state(|_, library| {
        let mut next = library.clone();
        change(&mut next)?;
        let raw = serde_json::to_vec(&next).map_err(|_| "pc_library_save_failed")?;
        let temp = file.with_extension("json.tmp");
        let write = || -> std::io::Result<()> {
            let mut out = fs::File::create(&temp)?;
            out.write_all(&raw)?;
            out.sync_all()?;
            fs::rename(&temp, file)
        };
        write().map_err(|_| "pc_library_save_failed")?;
        *library = next;
        Ok(())
    })
}

/// O que os cartões salvos usam.
#[derive(Default)]
pub(crate) struct PcNeeds {
    power_allowed: bool,
    process_allowed: bool,
    input_allowed: bool,
    /// Serviços do Windows escolhidos nos cartões.
    services: BTreeSet<String>,
    /// Scripts cuja saída pode ir para as telas.
    visible: BTreeSet<String>,
    /// Scripts do cartão Comando e o intervalo de cada um.
    periodic: Vec<(String, Duration)>,
}

/// Reúne as permissões gerais e os scripts usados por cartões com o controle ligado.
pub(crate) fn pc_needs(config: &GadgetsPersistedConfigV1) -> PcNeeds {
    let mut needs = PcNeeds {
        power_allowed: config.general.allow_power_opt_in,
        process_allowed: config.general.allow_process_kill_opt_in,
        input_allowed: config.general.allow_trackpad_opt_in,
        ..PcNeeds::default()
    };
    // Ver a situação de um serviço não exige o controle do cartão.
    for card in saved_cards(config).filter(|card| card.widget_type == "services") {
        needs.services.extend(chosen_services(&card));
    }
    for card in saved_cards(config).filter(|card| card_control(card)) {
        match card.widget_type.as_str() {
            "script-pad" => needs.visible.extend(chosen_ids(&card)),
            "command" => {
                if let Some(id) = chosen_ids(&card).into_iter().next() {
                    let interval = Duration::from_secs(command_interval(&card));
                    needs.visible.insert(id.clone());
                    // Dois cartões com o mesmo script usam o menor intervalo.
                    match needs.periodic.iter_mut().find(|(known, _)| *known == id) {
                        Some((_, known)) => *known = interval.min(*known),
                        None => needs.periodic.push((id, interval)),
                    }
                }
            }
            _ => {}
        }
    }
    needs
}

/// Devolve o estado para as telas e dispara os scripts do cartão Comando que venceram.
///
/// # Parâmetros
/// - `on_change`: chamado quando uma execução começa ou termina (entrada).
pub(crate) fn pc_state(needs: &PcNeeds, on_change: impl Fn() + Clone + Send + 'static) -> GadgetsPcStateV1 {
    let (mut view, due) = with_state(|state, library| {
        let due: Vec<String> = needs
            .periodic
            .iter()
            .filter(|(id, interval)| {
                library.scripts.iter().any(|script| script.id == *id)
                    && state.runs.get(id).is_none_or(|run| !run.running && run.started.is_none_or(|at| at.elapsed() >= *interval))
            })
            .map(|(id, _)| id.clone())
            .collect();
        let scripts = library.scripts.iter().map(|script| {
            let run = state.runs.get(&script.id).cloned().unwrap_or_default();
            let shown = needs.visible.contains(&script.id);
            GadgetsPcScriptV1 {
                id: script.id.clone(),
                label: script.label.clone(),
                status: if run.running { "running" } else if run.status.is_empty() { "idle" } else { run.status }.to_owned(),
                output: if shown { run.output } else { String::new() },
                ran_at: run.ran_at,
            }
        });
        let view = GadgetsPcStateV1 {
            power_allowed: needs.power_allowed,
            process_allowed: needs.process_allowed,
            input_allowed: needs.input_allowed,
            pending_power: state.power.as_ref().map_or("", |power| power.action).to_owned(),
            pending_sec: state.power.as_ref().map_or(0, |power| {
                u32::try_from(power.at.saturating_duration_since(Instant::now()).as_millis().div_ceil(1_000)).unwrap_or(0)
            }),
            scripts: scripts.collect(),
            snippets: library
                .snippets
                .iter()
                .map(|item| GadgetsPcSnippetV1 { id: item.id.clone(), label: item.label.clone() })
                .collect(),
            services: Vec::new(),
        };
        (view, due)
    });
    // Fora da trava: a leitura do Windows não pode atrasar um comando.
    view.services = crate::service_control::chosen_service_states(needs.services.iter());
    for id in due {
        let _ = start_script(&id, COMMAND_TIMEOUT, on_change.clone());
    }
    view
}

/// Só os nomes cadastrados, para o editor do Painel.
pub(crate) fn pc_library() -> GadgetsPcStateV1 {
    pc_state(&PcNeeds::default(), || {})
}

/// Abre a janela do Windows e autoriza o script escolhido. Um arquivo já autorizado mantém o código.
///
/// # Parâmetros
/// - `owner`: janela do Tokibi (entrada).
/// - `new_id`: código de um script novo (entrada).
///
/// # Retorno
/// Código do script, ou `None` se a pessoa cancelou.
pub(crate) fn pick_script(owner: isize, new_id: String) -> Result<Option<String>, &'static str> {
    pick_path(owner, false)?.map(|path| authorize_script(&path, new_id)).transpose()
}

/// Guarda o caminho e o SHA-256 do script.
fn authorize_script(path: &Path, new_id: String) -> Result<String, &'static str> {
    runner(path)?;
    let (_, raw) = open_script(path).map_err(|_| "script_unreadable")?;
    let hash = fingerprint(&raw);
    let label = path.file_stem().map(|name| sanitize_plain_text(&name.to_string_lossy(), 40)).unwrap_or_default();
    let mut id = new_id;
    update_library(|library| {
        if let Some(known) = library.scripts.iter_mut().find(|script| script.path == path) {
            known.hash.clone_from(&hash);
            id.clone_from(&known.id);
            return Ok(());
        }
        if library.scripts.len() >= MAX_ITEMS {
            return Err("pc_library_full");
        }
        library.scripts.push(Script { id: id.clone(), label, path: path.to_owned(), hash: hash.clone() });
        Ok(())
    })?;
    with_state(|state, _| state.runs.remove(&id));
    Ok(id)
}

/// Guarda um trecho cifrado e devolve seu código.
pub(crate) fn add_snippet(label: &str, text: &str, id: String) -> Result<String, &'static str> {
    let label = sanitize_plain_text(label, 40);
    let text = text.replace("\r\n", "\n");
    if label.is_empty() || text.is_empty() || text.chars().count() > MAX_SNIPPET || text.contains('\0') {
        return Err("snippet_invalid");
    }
    let sealed = STANDARD.encode(seal(text.as_bytes())?);
    update_library(|library| {
        if library.snippets.len() >= MAX_ITEMS {
            return Err("pc_library_full");
        }
        library.snippets.push(Snippet { id: id.clone(), label, sealed });
        Ok(())
    })?;
    Ok(id)
}

/// Remove um script ou trecho da lista. O arquivo do script não é apagado.
pub(crate) fn remove_item(id: &str) -> Result<(), &'static str> {
    update_library(|library| {
        library.scripts.retain(|item| item.id != id);
        library.snippets.retain(|item| item.id != id);
        Ok(())
    })
}

/// Texto original de um trecho.
pub(crate) fn snippet_text(id: &str) -> Result<zeroize::Zeroizing<String>, &'static str> {
    let sealed = with_state(|_, library| library.snippets.iter().find(|item| item.id == id).map(|item| item.sealed.clone()));
    let raw = STANDARD.decode(sealed.ok_or("pc_item_missing")?).map_err(|_| "snippet_unreadable")?;
    String::from_utf8(open(&raw)?).map(zeroize::Zeroizing::new).map_err(|_| "snippet_unreadable")
}

/// Executa um script pelo Pad de scripts ou pelo cartão Comando.
pub(crate) fn run_script(id: &str, on_change: impl Fn() + Clone + Send + 'static) -> Result<(), &'static str> {
    start_script(id, PAD_TIMEOUT, on_change)
}

/// Inicia o script em segundo plano. Cada um roda uma vez por vez.
fn start_script(id: &str, timeout: Duration, on_change: impl Fn() + Clone + Send + 'static) -> Result<(), &'static str> {
    let script = with_state(|state, library| {
        let script = library.scripts.iter().find(|script| script.id == id).cloned().ok_or("pc_item_missing")?;
        let run = state.runs.entry(id.to_owned()).or_default();
        if run.running {
            return Err("script_running");
        }
        run.running = true;
        run.started = Some(Instant::now());
        Ok(script)
    })?;
    let id = id.to_owned();
    let done = id.clone();
    let started = std::thread::Builder::new().name("tokibi-script".to_owned()).spawn(move || {
        on_change();
        let (status, output) = execute(&script, timeout);
        finish(&id, status, clean_output(&output, MAX_OUTPUT));
        on_change();
    });
    if started.is_err() {
        finish(&done, "failed", String::new());
        return Err("script_start_failed");
    }
    Ok(())
}

fn finish(id: &str, status: &'static str, output: String) {
    let now = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |now| now.as_secs());
    with_state(|state, _| {
        let run = state.runs.entry(id.to_owned()).or_default();
        run.running = false;
        run.status = status;
        run.output = output;
        run.ran_at = i64::try_from(now).unwrap_or(0);
    });
}

fn fingerprint(raw: &[u8]) -> String {
    STANDARD.encode(digest(&SHA256, raw))
}

/// Abre e lê o script. No Windows, enquanto o arquivo devolvido existir, ninguém altera nem troca o conteúdo.
fn open_script(path: &Path) -> std::io::Result<(fs::File, Vec<u8>)> {
    let mut options = fs::OpenOptions::new();
    options.read(true);
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt as _;
        /// Outros programas podem ler, mas não gravar nem apagar.
        const FILE_SHARE_READ: u32 = 1;
        options.share_mode(FILE_SHARE_READ);
    }
    let mut file = options.open(path)?;
    let mut raw = Vec::new();
    Read::by_ref(&mut file).take(MAX_SCRIPT + 1).read_to_end(&mut raw)?;
    if raw.len() as u64 > MAX_SCRIPT {
        return Err(std::io::ErrorKind::InvalidData.into());
    }
    Ok((file, raw))
}

/// Confere o conteúdo autorizado e executa. Bloqueia a thread que chama.
///
/// # Retorno
/// Situação final e saída do script.
fn execute(script: &Script, timeout: Duration) -> (&'static str, String) {
    // `_locked` impede a troca do arquivo entre a conferência e a leitura pelo interpretador.
    let Ok((_locked, raw)) = open_script(&script.path) else {
        return ("missing", String::new());
    };
    if fingerprint(&raw) != script.hash {
        return ("changed", String::new());
    }
    let Ok(mut command) = runner(&script.path) else {
        return ("failed", String::new());
    };
    if let Some(folder) = script.path.parent() {
        command.current_dir(folder);
    }
    let spawned = command.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn();
    let Ok(mut child) = spawned else {
        return ("failed", "O Windows não iniciou o script.".to_owned());
    };
    let output = Arc::new(Mutex::new(Vec::new()));
    let readers = [
        child.stdout.take().map(|pipe| capture(pipe, &output)),
        child.stderr.take().map(|pipe| capture(pipe, &output)),
    ];
    let status = wait(&mut child, timeout);
    // Um programa deixado aberto pelo script pode segurar a saída, então a espera por ela é curta.
    let until = Instant::now() + Duration::from_millis(500);
    while Instant::now() < until && readers.iter().flatten().any(|reader| !reader.is_finished()) {
        std::thread::sleep(Duration::from_millis(20));
    }
    let text = output.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    (status, String::from_utf8_lossy(&text).into_owned())
}

fn wait(child: &mut Child, timeout: Duration) -> &'static str {
    let started = Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(status)) => return if status.success() { "ok" } else { "failed" },
            Ok(None) if started.elapsed() < timeout => std::thread::sleep(Duration::from_millis(60)),
            Ok(None) => {
                let _ = child.kill();
                let _ = child.wait();
                return "timeout";
            }
            Err(_) => return "failed",
        }
    }
}

/// Copia a saída em segundo plano e guarda só o fim, até [`MAX_CAPTURE`].
fn capture(mut pipe: impl Read + Send + 'static, output: &Arc<Mutex<Vec<u8>>>) -> std::thread::JoinHandle<()> {
    let output = Arc::clone(output);
    std::thread::spawn(move || {
        let mut chunk = [0_u8; 4_096];
        while let Ok(size @ 1..) = pipe.read(&mut chunk) {
            let mut all = output.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
            all.extend_from_slice(&chunk[..size]);
            let extra = all.len().saturating_sub(MAX_CAPTURE);
            all.drain(..extra);
        }
    })
}

/// Pasta do Windows, para chamar os programas do sistema pelo caminho completo.
#[cfg(windows)]
pub(crate) fn system32() -> PathBuf {
    let root = std::env::var_os("SystemRoot").map_or_else(|| PathBuf::from("C:\\Windows"), PathBuf::from);
    root.join("System32")
}

/// Comando que executa o arquivo, sem janela. Só aceita scripts do PowerShell e do Prompt.
#[cfg(windows)]
fn runner(path: &Path) -> Result<Command, &'static str> {
    use std::os::windows::process::CommandExt as _;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    let text = path.to_str().ok_or("script_type_invalid")?;
    let kind = path.extension().and_then(|kind| kind.to_str()).unwrap_or("").to_ascii_lowercase();
    let mut command = match kind.as_str() {
        "ps1" => {
            let mut command = Command::new(system32().join("WindowsPowerShell\\v1.0\\powershell.exe"));
            // Dentro de aspas simples, o PowerShell só trata a própria aspa como especial.
            let quoted = text.replace('\'', "''");
            command.args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command"]).arg(format!(
                "[Console]::OutputEncoding = [Text.Encoding]::UTF8; try {{ & '{quoted}' }} catch {{ Write-Error $_; exit 1 }}; exit $LASTEXITCODE"
            ));
            command
        }
        "bat" | "cmd" => {
            // O Prompt expande `%nome%` mesmo entre aspas.
            if text.contains('%') {
                return Err("script_type_invalid");
            }
            let mut command = Command::new(system32().join("cmd.exe"));
            command.raw_arg(format!("/d /s /c \"chcp 65001 >nul & \"{text}\"\""));
            command
        }
        _ => return Err("script_type_invalid"),
    };
    command.creation_flags(CREATE_NO_WINDOW);
    Ok(command)
}

/// Fora do Windows, usado só nos testes.
#[cfg(not(windows))]
fn runner(path: &Path) -> Result<Command, &'static str> {
    if path.extension().is_none_or(|kind| kind != "sh") {
        return Err("script_type_invalid");
    }
    let mut command = Command::new("sh");
    command.arg(path);
    Ok(command)
}

/// Começa a contagem de uma ação de energia. Uma nova escolha substitui a anterior.
///
/// # Parâmetros
/// - `action`: `sleep`, `restart` ou `shutdown` (entrada).
/// - `on_change`: chamado quando a contagem começa e termina (entrada).
pub(crate) fn schedule_power(action: &str, on_change: impl Fn() + Send + 'static) -> Result<&'static str, &'static str> {
    let (action, notice) = match action {
        "sleep" => ("sleep", "Suspendendo em 10 segundos"),
        "restart" => ("restart", "Reiniciando em 10 segundos"),
        "shutdown" => ("shutdown", "Desligando em 10 segundos"),
        _ => return Err("pc_action_unknown"),
    };
    let turn = with_state(|state, _| {
        state.turn += 1;
        state.power = Some(Pending { action, at: Instant::now() + POWER_DELAY, turn: state.turn });
        state.turn
    });
    let started = std::thread::Builder::new().name("tokibi-power".to_owned()).spawn(move || {
        on_change();
        std::thread::sleep(POWER_DELAY);
        let due = with_state(|state, _| {
            let due = state.power.as_ref().is_some_and(|power| power.turn == turn);
            if due {
                state.power = None;
            }
            due
        });
        if due {
            on_change();
            let _ = apply_power(action);
        }
    });
    if started.is_err() {
        cancel_power();
        return Err("pc_action_failed");
    }
    Ok(notice)
}

/// Desiste da ação de energia em contagem.
pub(crate) fn cancel_power() {
    with_state(|state, _| state.power = None);
}

/// Suspende, reinicia ou desliga. O Windows ainda avisa sobre programas com trabalho não salvo.
#[cfg(windows)]
fn apply_power(action: &str) -> Result<(), &'static str> {
    use std::os::windows::process::CommandExt as _;

    #[link(name = "powrprof")]
    extern "system" {
        /// Suspende o PC: hibernar, forçar e desativar eventos de despertar, nesta ordem.
        fn SetSuspendState(hibernate: u8, force: u8, wake_disabled: u8) -> u8;
    }

    if action == "sleep" {
        // SAFETY: função do sistema sem ponteiros. Os três valores são booleanos de um byte.
        return if unsafe { SetSuspendState(0, 0, 0) } == 0 { Err("pc_action_failed") } else { Ok(()) };
    }
    // Com `/t 0`, o Windows não força o fechamento dos programas.
    let mode = if action == "restart" { "/r" } else { "/s" };
    let mut command = Command::new(system32().join("shutdown.exe"));
    command.args([mode, "/t", "0"]).creation_flags(0x0800_0000);
    command.spawn().map(|_| ()).map_err(|_| "pc_action_failed")
}

#[cfg(not(windows))]
fn apply_power(action: &str) -> Result<(), &'static str> {
    println!("energia: {action}");
    Ok(())
}

/// Cifra para o usuário atual do Windows.
#[cfg(windows)]
pub(crate) fn seal(raw: &[u8]) -> Result<Vec<u8>, &'static str> {
    dpapi(raw, true)
}

/// Decifra o que [`seal`] guardou.
#[cfg(windows)]
pub(crate) fn open(raw: &[u8]) -> Result<Vec<u8>, &'static str> {
    dpapi(raw, false)
}

/// Cifra (`protect`) ou decifra dados com a proteção do Windows para o usuário atual.
#[cfg(windows)]
fn dpapi(raw: &[u8], protect: bool) -> Result<Vec<u8>, &'static str> {
    use std::ptr::{null, null_mut};
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{CRYPT_INTEGER_BLOB, CryptProtectData, CryptUnprotectData};

    /// O Windows não pode abrir janelas durante a operação.
    const UI_FORBIDDEN: u32 = 1;
    let input = CRYPT_INTEGER_BLOB { cbData: u32::try_from(raw.len()).map_err(|_| "snippet_invalid")?, pbData: raw.as_ptr().cast_mut() };
    let mut output = CRYPT_INTEGER_BLOB { cbData: 0, pbData: null_mut() };
    // SAFETY: `input` aponta para `raw`, que não é alterado, e os demais ponteiros são nulos ou locais.
    let done = unsafe {
        if protect {
            CryptProtectData(&input, null(), null(), null(), null(), UI_FORBIDDEN, &mut output)
        } else {
            CryptUnprotectData(&input, null_mut(), null(), null(), null(), UI_FORBIDDEN, &mut output)
        }
    };
    if done == 0 || output.pbData.is_null() {
        return Err("snippet_unreadable");
    }
    // SAFETY: o Windows alocou `cbData` bytes em `pbData`, liberados uma única vez depois da cópia.
    unsafe {
        let out = std::slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec();
        std::ptr::write_bytes(output.pbData, 0, output.cbData as usize);
        LocalFree(output.pbData.cast());
        Ok(out)
    }
}

/// Fora do Windows, usado só nos testes.
#[cfg(not(windows))]
pub(crate) fn seal(raw: &[u8]) -> Result<Vec<u8>, &'static str> {
    Ok(raw.iter().map(|byte| byte ^ 0x5A).collect())
}

#[cfg(not(windows))]
pub(crate) fn open(raw: &[u8]) -> Result<Vec<u8>, &'static str> {
    seal(raw)
}
