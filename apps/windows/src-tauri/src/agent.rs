//! Orquestra o sidecar Windows-Use, a memória de rotina local, o cofre de credenciais e os atalhos globais.

use std::{
    collections::HashSet,
    fs,
    io::{BufRead, BufReader, Read, Write},
    net::{SocketAddr, TcpStream},
    path::{Path, PathBuf},
    process::{Child, ChildStdin, Command, Stdio},
    ptr::null_mut,
    sync::{
        atomic::{AtomicBool, AtomicU32, Ordering},
        Arc, Mutex, OnceLock,
    },
    thread,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, EventTarget, Manager, State, WebviewWindow};
use windows_sys::Win32::{
    Foundation::{CloseHandle, HWND},
    Security::Credentials::{
        CredDeleteW, CredFree, CredReadW, CredWriteW, CREDENTIALW, CRED_PERSIST_LOCAL_MACHINE,
        CRED_TYPE_GENERIC,
    },
    System::Threading::{
        GetCurrentThreadId, OpenProcess, QueryFullProcessImageNameW,
        PROCESS_QUERY_LIMITED_INFORMATION,
    },
    UI::WindowsAndMessaging::{
        GetForegroundWindow, GetMessageW, GetWindowThreadProcessId, PostThreadMessageW, MSG,
        WM_QUIT,
    },
};

const MAX_PROMPT_CHARS: usize = 2_000;
const MAX_FACTS: usize = 64;
const MAX_HISTORY: usize = 100;
const MAX_PINNED: usize = 16;
const MAX_LINE_BYTES: usize = 65_536;
const CREDENTIAL_PREFIX: &str = "Tokibi.Desktop.Agent.";
const VALID_PROVIDERS: [&str; 4] = ["gemini", "anthropic", "openai", "ollama"];
const VALID_AUTH_MODES: [&str; 2] = ["subscription", "api_key"];
const VALID_HOTKEYS: [&str; 2] = ["alt-space", "ctrl-shift-space"];

const HOTKEY_LAUNCHER_ID: i32 = 0x544B_0001;
const HOTKEY_ESCAPE_ID: i32 = 0x544B_0002;
const WM_HOTKEY_MSG: u32 = 0x0312;
const WM_SYNC_HOTKEYS: u32 = 0x8001;
const MOD_ALT_KEY: u32 = 0x0001;
const MOD_CONTROL_KEY: u32 = 0x0002;
const MOD_SHIFT_KEY: u32 = 0x0004;
const MOD_NOREPEAT_KEY: u32 = 0x4000;
const VK_SPACE_KEY: u32 = 0x20;
const VK_ESCAPE_KEY: u32 = 0x1B;

#[repr(C)]
#[derive(Default)]
struct SystemTimeWin {
    year: u16,
    month: u16,
    day_of_week: u16,
    day: u16,
    hour: u16,
    minute: u16,
    second: u16,
    milliseconds: u16,
}

#[link(name = "kernel32")]
unsafe extern "system" {
    fn GetLocalTime(lp_system_time: *mut SystemTimeWin);
}

#[link(name = "user32")]
unsafe extern "system" {
    fn RegisterHotKey(h_wnd: HWND, id: i32, fs_modifiers: u32, vk: u32) -> i32;
    fn UnregisterHotKey(h_wnd: HWND, id: i32) -> i32;
}

/// Preferências de aprendizado e execução do agente salvas localmente.
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LearningConfig {
    pub enabled: bool,
    pub capture_active_app_name: bool,
    pub retention_days: u16,
    pub hotkey: String,
    #[serde(default = "default_auth_mode")]
    pub auth_mode: String,
    pub provider: String,
    pub model_id: String,
}

fn default_auth_mode() -> String {
    "subscription".to_owned()
}

impl Default for LearningConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            capture_active_app_name: false,
            retention_days: 90,
            hotkey: "alt-space".to_owned(),
            auth_mode: default_auth_mode(),
            provider: "gemini".to_owned(),
            model_id: "gemini-2.5-flash".to_owned(),
        }
    }
}

/// Fato resumido sobre a rotina do usuário, sempre editável e removível.
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RoutineFact {
    pub id: String,
    pub category: String,
    pub summary: String,
    pub confidence: f64,
    pub source: String,
    pub time_window: String,
    #[serde(default)]
    pub days_of_week: Vec<String>,
    #[serde(default)]
    pub related_apps: Vec<String>,
    #[serde(default = "default_one")]
    pub occurrences: u32,
    pub last_seen_at: String,
    #[serde(default)]
    pub pinned_by_user: bool,
}

fn default_one() -> u32 {
    1
}

/// Registro sanitizado de pedido anterior para alimentar a adaptação gradual.
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskHistoryItem {
    pub id: String,
    pub timestamp: String,
    pub mode: String,
    pub intent_tag: String,
    pub prompt_summary: String,
    pub outcome: String,
    pub active_app_at_trigger: Option<String>,
}

/// Atalho fixado de 1 clique criado pelo usuário no painel do Notch.
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PinnedRoutine {
    pub id: String,
    pub label: String,
    pub prompt: String,
}

/// Estrutura persistida em `routine_memory.json`.
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RoutineMemoryFile {
    pub schema_version: u8,
    pub updated_at: String,
    pub learning_config: LearningConfig,
    #[serde(default)]
    pub facts: Vec<RoutineFact>,
    #[serde(default)]
    pub task_history: Vec<TaskHistoryItem>,
    #[serde(default)]
    pub pinned_routines: Vec<PinnedRoutine>,
}

impl Default for RoutineMemoryFile {
    fn default() -> Self {
        Self {
            schema_version: 1,
            updated_at: current_iso_timestamp(),
            learning_config: LearningConfig::default(),
            facts: Vec::new(),
            task_history: Vec::new(),
            pinned_routines: vec![
                PinnedRoutine {
                    id: "pin-downloads".to_owned(),
                    label: "Limpar Downloads".to_owned(),
                    prompt: "Organizar os arquivos recentes da minha pasta Downloads por tipo"
                        .to_owned(),
                },
                PinnedRoutine {
                    id: "pin-windows".to_owned(),
                    label: "Organizar janelas".to_owned(),
                    prompt: "Organizar as janelas abertas lado a lado neste monitor".to_owned(),
                },
            ],
        }
    }
}

/// Regras leves de correspondência usadas pelo ranqueador local de sugestões.
#[derive(Clone, Deserialize, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SuggestionMatch {
    #[serde(default)]
    pub time_windows: Vec<String>,
    #[serde(default)]
    pub apps: Vec<String>,
    #[serde(default)]
    pub min_confidence: f64,
}

/// Candidata armazenada em `suggestions_cache.json`.
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SuggestionCandidate {
    pub id: String,
    pub mode: String,
    pub slot_kind: String,
    pub title: String,
    pub prompt: String,
    pub icon: String,
    #[serde(default)]
    pub requires_confirmation: bool,
    #[serde(default)]
    pub r#match: SuggestionMatch,
    #[serde(default = "default_score")]
    pub base_score: f64,
    #[serde(default)]
    pub dismissed_count: u32,
}

fn default_score() -> f64 {
    0.6
}

/// Estrutura persistida em `suggestions_cache.json`.
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SuggestionsCacheFile {
    pub schema_version: u8,
    pub generated_at: String,
    pub maturity_stage: String,
    #[serde(default)]
    pub candidates: Vec<SuggestionCandidate>,
}

impl Default for SuggestionsCacheFile {
    fn default() -> Self {
        Self {
            schema_version: 1,
            generated_at: current_iso_timestamp(),
            maturity_stage: "cold_start".to_owned(),
            candidates: default_cold_start_candidates(),
        }
    }
}

/// Resposta pública devolvida para `agent_suggestions`.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RankedSuggestionsReply {
    pub stage: String,
    pub time_window: String,
    pub active_app: Option<String>,
    pub suggestions: Vec<SuggestionCandidate>,
}

/// Estado resumido de chave por provedor para a tela de ajustes, sem expor o segredo.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderStatus {
    pub provider: String,
    pub configured: bool,
}

/// Opção de modelo detectada na conta do usuário ou servidor local.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelOption {
    pub id: String,
    pub label: String,
}

/// Estado resumido de um conector por assinatura (CLI oficial) ou Ollama local.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HookStatus {
    pub id: String,
    pub label: String,
    pub installed: bool,
    pub ready: bool,
    pub detail: String,
    pub models: Vec<String>,
    pub model_options: Vec<ModelOption>,
    pub default_model: Option<String>,
}

/// Estado do runtime do agente e disponibilidade do sidecar Python.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentHostStatus {
    pub sidecar_found: bool,
    pub sidecar_kind: String,
    pub api_key_configured: bool,
    pub auth_mode: String,
    pub auth_ready: bool,
    pub active_phase: String,
    pub active_task_id: Option<String>,
    pub hotkey: String,
    pub provider: String,
    pub model_id: String,
}

/// Conjunto completo entregue à aba de ajustes da janela principal.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentMemorySnapshot {
    pub memory: RoutineMemoryFile,
    pub host_status: AgentHostStatus,
    pub providers: Vec<ProviderStatus>,
    pub hooks: Vec<HookStatus>,
}

/// Descrição de anexo escolhido explicitamente pelo usuário na UI.
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AttachmentRef {
    pub kind: String,
    pub label: String,
}

/// Entrada validada para criar ou editar manualmente um fato de rotina.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MemoryUpsertInput {
    pub id: Option<String>,
    pub summary: String,
    pub category: Option<String>,
    pub time_window: Option<String>,
    pub pinned: Option<bool>,
}

/// Entrada validada para salvar preferências de aprendizado e modelo.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct LearningConfigInput {
    pub enabled: bool,
    pub capture_active_app_name: bool,
    pub retention_days: u16,
    pub hotkey: String,
    #[serde(default = "default_auth_mode")]
    pub auth_mode: String,
    pub provider: String,
    pub model_id: String,
}

struct SidecarSession {
    child: Child,
    stdin: ChildStdin,
    provider: String,
    auth_mode: String,
    next_id: u64,
}

struct AgentInner {
    data_dir: Option<PathBuf>,
    memory: RoutineMemoryFile,
    cache: SuggestionsCacheFile,
    session: Option<SidecarSession>,
    active_phase: String,
    active_task_id: Option<String>,
    active_mode: Option<String>,
    last_prompt: Option<String>,
    hotkey_thread_id: AtomicU32,
    escape_hotkey_armed: AtomicBool,
}

impl Default for AgentInner {
    fn default() -> Self {
        Self {
            data_dir: None,
            memory: RoutineMemoryFile::default(),
            cache: SuggestionsCacheFile::default(),
            session: None,
            active_phase: "idle".to_owned(),
            active_task_id: None,
            active_mode: None,
            last_prompt: None,
            hotkey_thread_id: AtomicU32::new(0),
            escape_hotkey_armed: AtomicBool::new(false),
        }
    }
}

/// Estado gerenciado do agente Windows-Use compartilhado com os comandos Tauri.
#[derive(Default)]
pub struct AgentState(Arc<Mutex<AgentInner>>);

/// Inicia o estado persistido do agente e o thread de atalhos globais do Windows.
///
/// # Parâmetros
/// - `app`: instância da aplicação Tauri usada para localizar `app_local_data_dir` e emitir eventos.
pub fn start(app: AppHandle) -> AgentState {
    let data_dir = app.path().app_local_data_dir().ok();
    let (memory, cache) = match data_dir.as_deref() {
        Some(dir) => (load_memory(dir), load_cache(dir)),
        None => (
            RoutineMemoryFile::default(),
            SuggestionsCacheFile::default(),
        ),
    };
    let state = AgentState(Arc::new(Mutex::new(AgentInner {
        data_dir,
        memory,
        cache,
        ..AgentInner::default()
    })));
    spawn_hotkey_loop(app, Arc::clone(&state.0));
    state
}

/// Solicita encerramento limpo do sidecar e finaliza o thread de atalhos globais ao fechar o app.
///
/// # Parâmetros
/// - `state`: estado compartilhado gerenciado pelo Tauri.
pub fn shutdown(state: &AgentState) {
    let (thread_id, session) = {
        let Ok(mut inner) = state.0.lock() else {
            return;
        };
        inner.escape_hotkey_armed.store(false, Ordering::Relaxed);
        (
            inner.hotkey_thread_id.load(Ordering::Relaxed),
            inner.session.take(),
        )
    };

    if thread_id != 0 {
        unsafe { PostThreadMessageW(thread_id, WM_QUIT, 0, 0) };
    }
    if let Some(mut session) = session {
        let _ = write_json_line(
            &mut session.stdin,
            json!({ "v": 1, "id": session.next_id, "command": "shutdown" }),
        );
        let deadline = Instant::now() + Duration::from_secs(3);
        // Aguarda até 3 s pelo término limpo antes de encerrar o processo Python à força.
        while Instant::now() < deadline {
            if matches!(session.child.try_wait(), Ok(Some(_))) {
                return;
            }
            thread::sleep(Duration::from_millis(60));
        }
        let _ = session.child.kill();
    }
}

/// Cria o thread com fila de mensagens Win32 responsável por `Alt + Space` e `Esc` durante tarefas.
///
/// # Parâmetros
/// - `app`: handle usado para abrir o Top Notch e cancelar tarefas no `WM_HOTKEY`.
/// - `inner`: estado compartilhado para consultar o atalho configurado e se há tarefa ativa.
fn spawn_hotkey_loop(app: AppHandle, inner: Arc<Mutex<AgentInner>>) {
    let _ = thread::Builder::new()
        .name("tokibi-agent-hotkey".into())
        .spawn(move || {
            let tid = unsafe { GetCurrentThreadId() };
            if let Ok(guard) = inner.lock() {
                guard.hotkey_thread_id.store(tid, Ordering::Relaxed);
            }

            let mut current_hotkey = inner
                .lock()
                .map(|g| g.memory.learning_config.hotkey.clone())
                .unwrap_or_else(|_| "alt-space".to_owned());
            let _ = register_launcher_hotkey(&current_hotkey);

            let mut msg = MSG::default();
            // Loop nativo de mensagens Win32; processa atalhos globais e atualizações até WM_QUIT.
            loop {
                let status = unsafe { GetMessageW(&mut msg, null_mut(), 0, 0) };
                if status <= 0 {
                    break;
                }
                if msg.message == WM_SYNC_HOTKEYS {
                    let (desired_hotkey, arm_escape) = inner
                        .lock()
                        .map(|g| {
                            (
                                g.memory.learning_config.hotkey.clone(),
                                g.escape_hotkey_armed.load(Ordering::Relaxed),
                            )
                        })
                        .unwrap_or_else(|_| (current_hotkey.clone(), false));

                    if desired_hotkey != current_hotkey {
                        unsafe { UnregisterHotKey(null_mut(), HOTKEY_LAUNCHER_ID) };
                        let _ = register_launcher_hotkey(&desired_hotkey);
                        current_hotkey = desired_hotkey;
                    }
                    unsafe { UnregisterHotKey(null_mut(), HOTKEY_ESCAPE_ID) };
                    if arm_escape {
                        unsafe {
                            RegisterHotKey(
                                null_mut(),
                                HOTKEY_ESCAPE_ID,
                                MOD_NOREPEAT_KEY,
                                VK_ESCAPE_KEY,
                            )
                        };
                    }
                } else if msg.message == WM_HOTKEY_MSG {
                    if msg.wParam as i32 == HOTKEY_LAUNCHER_ID {
                        let _ = crate::top_notch::open_agent_surface(&app);
                    } else if msg.wParam as i32 == HOTKEY_ESCAPE_ID {
                        cancel_active_task_internal(&app, &inner, "Interrompido com Esc");
                    }
                }
            }

            unsafe {
                UnregisterHotKey(null_mut(), HOTKEY_LAUNCHER_ID);
                UnregisterHotKey(null_mut(), HOTKEY_ESCAPE_ID);
            }
        });
}

/// Registra no Windows o atalho escolhido para abrir o launcher do agente.
///
/// # Parâmetros
/// - `hotkey_id`: `"alt-space"` ou `"ctrl-shift-space"`.
fn register_launcher_hotkey(hotkey_id: &str) -> bool {
    let modifiers = match hotkey_id {
        "ctrl-shift-space" => MOD_CONTROL_KEY | MOD_SHIFT_KEY | MOD_NOREPEAT_KEY,
        _ => MOD_ALT_KEY | MOD_NOREPEAT_KEY,
    };
    unsafe { RegisterHotKey(null_mut(), HOTKEY_LAUNCHER_ID, modifiers, VK_SPACE_KEY) != 0 }
}

/// Notifica o thread de atalhos para reavaliar o registro do launcher e do `Esc` de emergência.
///
/// # Parâmetros
/// - `inner`: estado compartilhado que guarda o ID da thread Win32.
fn request_hotkey_sync(inner: &AgentInner) {
    let tid = inner.hotkey_thread_id.load(Ordering::Relaxed);
    if tid != 0 {
        unsafe { PostThreadMessageW(tid, WM_SYNC_HOTKEYS, 0, 0) };
    }
}

/// Confere que comandos administrativos de memória e cofre partem apenas da janela principal.
///
/// # Parâmetros
/// - `window`: janela WebView solicitante.
fn require_main(window: &WebviewWindow) -> Result<(), String> {
    if window.label() == "main" {
        Ok(())
    } else {
        Err("Operação indisponível nesta janela.".into())
    }
}

/// Confere que comandos operacionais do Notch vêm do Top Notch, da barra ou da janela principal.
///
/// # Parâmetros
/// - `window`: janela WebView solicitante.
fn require_agent_surface(window: &WebviewWindow) -> Result<(), String> {
    let label = window.label();
    if label == "tokibi-top-notch" || label == "main" || crate::taskbar::is_surface_label(label) {
        Ok(())
    } else {
        Err("Superfície não autorizada para o agente.".into())
    }
}

/// Abre a tela Rotinas na janela principal a partir do atalho das superfícies do Notch.
///
/// # Parâmetros
/// - `window`: superfície solicitante autorizada; o comando usa uma rota fixa e não recebe dados da tarefa.
#[tauri::command]
pub fn agent_open_routines(window: WebviewWindow) -> Result<(), String> {
    require_agent_surface(&window)?;
    let app = window.app_handle();
    let main = app
        .get_webview_window("main")
        .ok_or("Janela principal indisponível.")?;
    crate::main_rest::wake(&main);
    main.show()
        .and_then(|_| main.unminimize())
        .and_then(|_| main.set_focus())
        .and_then(|_| app.emit_to(EventTarget::webview_window("main"), "agent-open-routines", ()))
        .map_err(|error| error.to_string())
}

/// Devolve memória de rotina, status do sidecar e estado das chaves para a aba Ajustes (`main`).
///
/// # Parâmetros
/// - `window`: origem validada como `main`.
/// - `state`: estado compartilhado do agente.
#[tauri::command]
pub fn agent_memory_list(
    window: WebviewWindow,
    state: State<'_, AgentState>,
) -> Result<AgentMemorySnapshot, String> {
    require_main(&window)?;
    let inner = state.0.lock().map_err(|e| e.to_string())?;
    Ok(AgentMemorySnapshot {
        memory: inner.memory.clone(),
        host_status: build_host_status(window.app_handle(), &inner),
        providers: provider_statuses(),
        hooks: collect_hooks_status(),
    })
}

/// Cria ou atualiza manualmente um fato aprendido na rotina do usuário (`main`).
///
/// # Parâmetros
/// - `window`: origem validada como `main`.
/// - `state`: estado compartilhado do agente.
/// - `input`: texto e metadados do fato validado.
#[tauri::command]
pub fn agent_memory_upsert(
    window: WebviewWindow,
    state: State<'_, AgentState>,
    input: MemoryUpsertInput,
) -> Result<RoutineMemoryFile, String> {
    require_main(&window)?;
    let summary = input.summary.trim();
    if summary.is_empty() || summary.chars().count() > 240 {
        return Err("O resumo do fato deve ter entre 1 e 240 caracteres.".into());
    }

    let mut inner = state.0.lock().map_err(|e| e.to_string())?;
    let now = current_iso_timestamp();
    let category = input
        .category
        .as_deref()
        .filter(|c| {
            matches!(
                *c,
                "routine" | "preference" | "workflow" | "topic" | "manual"
            )
        })
        .unwrap_or("manual")
        .to_owned();
    let time_window = input
        .time_window
        .as_deref()
        .filter(|w| matches!(*w, "morning" | "afternoon" | "evening" | "night" | "any"))
        .unwrap_or("any")
        .to_owned();

    if let Some(id) = input.id.as_deref().filter(|s| !s.is_empty()) {
        if let Some(existing) = inner.memory.facts.iter_mut().find(|f| f.id == id) {
            existing.summary = summary.to_owned();
            existing.category = category;
            existing.time_window = time_window;
            existing.last_seen_at = now.clone();
            existing.pinned_by_user = input.pinned.unwrap_or(existing.pinned_by_user);
        } else {
            return Err("Fato não encontrado.".into());
        }
    } else {
        if inner.memory.facts.len() >= MAX_FACTS {
            inner.memory.facts.pop();
        }
        inner.memory.facts.insert(
            0,
            RoutineFact {
                id: format!("fact-{}", unique_suffix()),
                category,
                summary: summary.to_owned(),
                confidence: 1.0,
                source: "manual".to_owned(),
                time_window,
                days_of_week: Vec::new(),
                related_apps: Vec::new(),
                occurrences: 1,
                last_seen_at: now.clone(),
                pinned_by_user: input.pinned.unwrap_or(true),
            },
        );
    }

    inner.memory.updated_at = now;
    if let Some(dir) = inner.data_dir.clone() {
        save_memory(&dir, &inner.memory)?;
    }
    Ok(inner.memory.clone())
}

/// Remove um fato específico ou limpa toda a memória de rotina (`id == "*"`) a pedido do usuário.
///
/// # Parâmetros
/// - `window`: origem validada como `main`.
/// - `state`: estado compartilhado do agente.
/// - `id`: identificador do fato ou `"*"` para reset completo.
#[tauri::command]
pub fn agent_memory_delete(
    window: WebviewWindow,
    state: State<'_, AgentState>,
    id: String,
) -> Result<RoutineMemoryFile, String> {
    require_main(&window)?;
    let mut inner = state.0.lock().map_err(|e| e.to_string())?;
    if id == "*" {
        inner.memory.facts.clear();
        inner.memory.task_history.clear();
        inner.cache = SuggestionsCacheFile::default();
        if let Some(dir) = inner.data_dir.clone() {
            save_cache(&dir, &inner.cache)?;
        }
    } else {
        let before = inner.memory.facts.len();
        inner.memory.facts.retain(|f| f.id != id);
        if inner.memory.facts.len() == before {
            return Err("Fato não encontrado para exclusão.".into());
        }
    }
    inner.memory.updated_at = current_iso_timestamp();
    if let Some(dir) = inner.data_dir.clone() {
        save_memory(&dir, &inner.memory)?;
    }
    let _ = window.app_handle().emit(
        "agent-suggestions-updated",
        json!({ "stage": maturity_stage(&inner.memory) }),
    );
    Ok(inner.memory.clone())
}

/// Atualiza configurações de aprendizado, provedor, modelo e atalho global.
///
/// # Parâmetros
/// - `window`: origem validada como `main`.
/// - `state`: estado compartilhado do agente.
/// - `config`: preferências validadas antes de persistir.
#[tauri::command]
pub fn agent_learning_config_set(
    window: WebviewWindow,
    state: State<'_, AgentState>,
    config: LearningConfigInput,
) -> Result<LearningConfig, String> {
    require_main(&window)?;
    if !VALID_PROVIDERS.contains(&config.provider.as_str()) {
        return Err("Provedor de IA não suportado.".into());
    }
    if !VALID_AUTH_MODES.contains(&config.auth_mode.as_str()) {
        return Err("Modo de autenticação não suportado.".into());
    }
    if !VALID_HOTKEYS.contains(&config.hotkey.as_str()) {
        return Err("Atalho global não suportado.".into());
    }
    let model_id = config.model_id.trim();
    if model_id.is_empty() || model_id.len() > 80 {
        return Err("Identificador de modelo inválido.".into());
    }
    let retention_days = config.retention_days.clamp(7, 365);

    let mut inner = state.0.lock().map_err(|e| e.to_string())?;
    inner.memory.learning_config = LearningConfig {
        enabled: config.enabled,
        capture_active_app_name: config.capture_active_app_name,
        retention_days,
        hotkey: config.hotkey,
        auth_mode: config.auth_mode,
        provider: config.provider,
        model_id: model_id.to_owned(),
    };
    inner.memory.updated_at = current_iso_timestamp();
    if let Some(dir) = inner.data_dir.clone() {
        save_memory(&dir, &inner.memory)?;
    }
    request_hotkey_sync(&inner);
    let _ = window
        .app_handle()
        .emit("agent-suggestions-updated", json!({}));
    Ok(inner.memory.learning_config.clone())
}

/// Grava ou remove a chave de API do provedor no Gerenciador de Credenciais do Windows.
///
/// # Parâmetros
/// - `window`: origem validada como `main`.
/// - `provider`: `"gemini"`, `"anthropic"` ou `"openai"`.
/// - `secret`: chave digitada pelo usuário; vazio remove do cofre.
#[tauri::command]
pub fn agent_set_api_key(
    window: WebviewWindow,
    provider: String,
    secret: String,
) -> Result<ProviderStatus, String> {
    require_main(&window)?;
    if !matches!(provider.as_str(), "gemini" | "anthropic" | "openai") {
        return Err("Somente Gemini, Claude ou OpenAI usam chave no cofre.".into());
    }
    let trimmed = secret.trim();
    if trimmed.is_empty() {
        delete_provider_secret(&provider)?;
        let _ = window
            .app_handle()
            .emit("agent-suggestions-updated", json!({}));
        return Ok(ProviderStatus {
            provider,
            configured: false,
        });
    }
    if trimmed.len() > 512 {
        return Err("Chave excede o limite esperado.".into());
    }
    write_provider_secret(&provider, trimmed)?;
    let _ = window
        .app_handle()
        .emit("agent-suggestions-updated", json!({}));
    Ok(ProviderStatus {
        provider,
        configured: true,
    })
}

/// Informa quais provedores possuem chave salva no cofre sem retornar os segredos.
///
/// # Parâmetros
/// - `window`: origem validada como `main`.
#[tauri::command]
pub fn agent_provider_status(window: WebviewWindow) -> Result<Vec<ProviderStatus>, String> {
    require_main(&window)?;
    Ok(provider_statuses())
}

/// Consulta o estado atual dos conectores por assinatura (Gemini CLI, Codex CLI) e do Ollama local (`main`).
///
/// # Parâmetros
/// - `window`: origem validada como `main`.
#[tauri::command]
pub fn agent_hooks_status(window: WebviewWindow) -> Result<Vec<HookStatus>, String> {
    require_main(&window)?;
    Ok(collect_hooks_status_inner(true, true))
}

/// Abre o fluxo oficial de login do CLI escolhido em um terminal interativo para autenticar a assinatura (`main`).
///
/// # Parâmetros
/// - `window`: origem validada como `main`.
/// - `provider`: somente `"gemini"` (Login with Google) ou `"openai"` (Codex Sign in with ChatGPT).
#[tauri::command]
pub fn agent_hook_login(window: WebviewWindow, provider: String) -> Result<(), String> {
    require_main(&window)?;
    launch_official_cli_login(&provider)
}

/// Instala o pacote CLI oficial permitido via `npm` (se ausente) e abre o login oficial no navegador (`main`).
///
/// # Parâmetros
/// - `window`: origem validada como `main`.
/// - `provider`: somente `"gemini"` (`@google/gemini-cli`) ou `"openai"` (`@openai/codex`).
#[tauri::command]
pub async fn agent_hook_install_and_login(
    window: WebviewWindow,
    provider: String,
) -> Result<Vec<HookStatus>, String> {
    require_main(&window)?;
    if !matches!(provider.as_str(), "gemini" | "openai") {
        return Err(
            "Instalação guiada disponível apenas para Antigravity CLI (Google) e OpenAI Codex CLI."
                .into(),
        );
    }

    let app = window.app_handle().clone();
    let provider_owned = provider.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<Vec<HookStatus>, String> {
        if provider_owned == "gemini" {
            if find_cli_binary(&["agy.exe", "agy.cmd", "agy"]).is_none() {
                let mut install_cmd = Command::new("powershell");
                install_cmd
                    .args([
                        "-NoProfile",
                        "-ExecutionPolicy",
                        "Bypass",
                        "-Command",
                        "irm https://antigravity.google/cli/install.ps1 | iex",
                    ])
                    .stdin(Stdio::null())
                    .stdout(Stdio::piped())
                    .stderr(Stdio::piped());

                #[cfg(windows)]
                {
                    use std::os::windows::process::CommandExt;
                    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
                    install_cmd.creation_flags(CREATE_NO_WINDOW);
                }

                let output = install_cmd
                    .output()
                    .map_err(|e| format!("Falha ao instalar Antigravity CLI (agy): {e}"))?;
                if !output.status.success() {
                    let err_text = String::from_utf8_lossy(&output.stderr);
                    let safe_err = redact_secrets(err_text.trim())
                        .chars()
                        .take(180)
                        .collect::<String>();
                    return Err(format!(
                        "Não foi possível instalar Antigravity CLI: {safe_err}"
                    ));
                }
            }
        } else if find_cli_binary(&["codex.cmd", "codex.exe", "codex"]).is_none() {
            let npm = find_cli_binary(&["npm.cmd", "npm.exe"]).ok_or(
                "npm não encontrado no Windows. Instale o Node.js LTS para instalar o CLI oficial.",
            )?;

            let mut install_cmd = Command::new("cmd");
            install_cmd
                .arg("/d")
                .arg("/s")
                .arg("/c")
                .arg(&npm)
                .arg("install")
                .arg("-g")
                .arg("@openai/codex")
                .stdin(Stdio::null())
                .stdout(Stdio::piped())
                .stderr(Stdio::piped());

            #[cfg(windows)]
            {
                use std::os::windows::process::CommandExt;
                const CREATE_NO_WINDOW: u32 = 0x0800_0000;
                install_cmd.creation_flags(CREATE_NO_WINDOW);
            }

            let output = install_cmd
                .output()
                .map_err(|e| format!("Falha ao executar npm install: {e}"))?;
            if !output.status.success() {
                let err_text = String::from_utf8_lossy(&output.stderr);
                let safe_err = redact_secrets(err_text.trim())
                    .chars()
                    .take(180)
                    .collect::<String>();
                return Err(format!(
                    "Não foi possível instalar @openai/codex: {safe_err}"
                ));
            }
        }

        launch_official_cli_login(&provider_owned)?;
        let _ = app.emit("agent-suggestions-updated", json!({}));
        Ok(collect_hooks_status_inner(true, true))
    })
    .await
    .map_err(|e| format!("Falha na tarefa de instalação: {e}"))?
}

/// Abre um terminal visível executando apenas o comando oficial permitido de autenticação do CLI.
///
/// # Parâmetros
/// - `provider`: `"gemini"` ou `"openai"`.
fn launch_official_cli_login(provider: &str) -> Result<(), String> {
    let (cli, args): (PathBuf, Vec<&str>) = match provider {
        "gemini" => (
            find_cli_binary(&["agy.exe", "agy.cmd", "agy"]).ok_or(
                "Antigravity CLI (agy) não encontrado. Instale em https://antigravity.google",
            )?,
            Vec::new(),
        ),
        "openai" => (
            find_cli_binary(&["codex.cmd", "codex.exe", "codex"])
                .ok_or("Codex CLI não encontrado. Instale com: npm i -g @openai/codex")?,
            vec!["login"],
        ),
        _ => {
            return Err(
                "Login interativo disponível apenas para Gemini CLI e OpenAI Codex CLI.".into(),
            )
        }
    };

    let mut command = Command::new("cmd");
    command.arg("/c").arg("start").arg("").arg(&cli);
    for arg in args {
        command.arg(arg);
    }
    command
        .spawn()
        .map_err(|e| format!("Não foi possível abrir o terminal de login oficial: {e}"))?;
    Ok(())
}

/// Devolve o estado do sidecar Python e configuração resumida às superfícies autorizadas.
///
/// # Parâmetros
/// - `window`: janela autorizada (`main`, `tokibi-top-notch` ou `tokibi-taskbar`).
/// - `state`: estado compartilhado do agente.
#[tauri::command]
pub fn agent_host_status(
    window: WebviewWindow,
    state: State<'_, AgentState>,
) -> Result<AgentHostStatus, String> {
    require_agent_surface(&window)?;
    let inner = state.0.lock().map_err(|e| e.to_string())?;
    Ok(build_host_status(window.app_handle(), &inner))
}

/// Retorna até 3 sugestões ranqueadas localmente do cache em menos de 20 ms.
///
/// # Parâmetros
/// - `window`: superfície autorizada que está exibindo o launcher do Notch.
/// - `state`: estado compartilhado contendo memória e cache.
/// - `active_app_hint`: processo opcional informado em teste; ignorado se opt-in estiver desligado.
#[tauri::command]
pub fn agent_suggestions(
    window: WebviewWindow,
    state: State<'_, AgentState>,
    active_app_hint: Option<String>,
) -> Result<RankedSuggestionsReply, String> {
    require_agent_surface(&window)?;
    let inner = state.0.lock().map_err(|e| e.to_string())?;
    let time_window = current_time_window().to_owned();
    let active_app = if inner.memory.learning_config.capture_active_app_name {
        active_app_hint
            .map(|s| sanitize_exe_name(&s))
            .filter(|s| !s.is_empty())
            .or_else(foreground_process_name)
    } else {
        None
    };

    let stage = maturity_stage(&inner.memory).to_owned();
    let suggestions = rank_candidates_local(
        &inner.cache.candidates,
        &inner.memory.facts,
        &stage,
        &time_window,
        active_app.as_deref(),
        3,
    );

    Ok(RankedSuggestionsReply {
        stage,
        time_window,
        active_app,
        suggestions,
    })
}

/// Registra aceitação ou dispensa de uma sugestão para ajustar o ranqueamento local.
///
/// # Parâmetros
/// - `window`: superfície autorizada do Notch.
/// - `state`: estado compartilhado do agente.
/// - `suggestion_id`: identificador da sugestão apresentada.
/// - `action`: `"accepted"` ou `"dismissed"`.
#[tauri::command]
pub fn agent_suggestion_feedback(
    window: WebviewWindow,
    state: State<'_, AgentState>,
    suggestion_id: String,
    action: String,
) -> Result<(), String> {
    require_agent_surface(&window)?;
    if action != "accepted" && action != "dismissed" {
        return Err("Ação de feedback inválida.".into());
    }
    let mut inner = state.0.lock().map_err(|e| e.to_string())?;
    if let Some(candidate) = inner
        .cache
        .candidates
        .iter_mut()
        .find(|c| c.id == suggestion_id)
    {
        if action == "dismissed" {
            candidate.dismissed_count = candidate.dismissed_count.saturating_add(1);
            candidate.base_score = (candidate.base_score - 0.2).max(0.05);
        } else {
            candidate.base_score = (candidate.base_score + 0.08).min(1.0);
        }
        if let Some(dir) = inner.data_dir.clone() {
            save_cache(&dir, &inner.cache)?;
        }
    }
    Ok(())
}

/// Lista os atalhos fixados de 1 clique salvos localmente pelo usuário.
///
/// # Parâmetros
/// - `window`: superfície autorizada.
/// - `state`: estado compartilhado do agente.
#[tauri::command]
pub fn agent_pinned_list(
    window: WebviewWindow,
    state: State<'_, AgentState>,
) -> Result<Vec<PinnedRoutine>, String> {
    require_agent_surface(&window)?;
    let inner = state.0.lock().map_err(|e| e.to_string())?;
    Ok(inner.memory.pinned_routines.clone())
}

/// Adiciona um novo atalho fixado de 1 clique no painel do Notch.
///
/// # Parâmetros
/// - `window`: superfície autorizada.
/// - `state`: estado compartilhado do agente.
/// - `label`: rótulo curto do botão.
/// - `prompt`: comando completo associado ao atalho.
#[tauri::command]
pub fn agent_pinned_upsert(
    window: WebviewWindow,
    state: State<'_, AgentState>,
    label: String,
    prompt: String,
) -> Result<Vec<PinnedRoutine>, String> {
    require_agent_surface(&window)?;
    let clean_label = label.trim();
    let clean_prompt = prompt.trim();
    if clean_label.is_empty() || clean_label.chars().count() > 40 {
        return Err("O rótulo do atalho deve ter até 40 caracteres.".into());
    }
    if clean_prompt.is_empty() || clean_prompt.chars().count() > MAX_PROMPT_CHARS {
        return Err("O prompt do atalho é inválido.".into());
    }

    let mut inner = state.0.lock().map_err(|e| e.to_string())?;
    if inner.memory.pinned_routines.len() >= MAX_PINNED {
        return Err("Limite máximo de atalhos fixados atingido.".into());
    }
    inner.memory.pinned_routines.push(PinnedRoutine {
        id: format!("pin-{}", unique_suffix()),
        label: clean_label.to_owned(),
        prompt: clean_prompt.to_owned(),
    });
    if let Some(dir) = inner.data_dir.clone() {
        save_memory(&dir, &inner.memory)?;
    }
    Ok(inner.memory.pinned_routines.clone())
}

/// Remove um atalho fixado de 1 clique pelo seu identificador.
///
/// # Parâmetros
/// - `window`: origem validada como `main` ou superfície autorizada.
/// - `state`: estado compartilhado do agente.
/// - `id`: identificador do atalho a remover.
#[tauri::command]
pub fn agent_pinned_delete(
    window: WebviewWindow,
    state: State<'_, AgentState>,
    id: String,
) -> Result<Vec<PinnedRoutine>, String> {
    require_agent_surface(&window)?;
    let mut inner = state.0.lock().map_err(|e| e.to_string())?;
    inner.memory.pinned_routines.retain(|p| p.id != id);
    if let Some(dir) = inner.data_dir.clone() {
        save_memory(&dir, &inner.memory)?;
    }
    Ok(inner.memory.pinned_routines.clone())
}

/// Inicia uma execução no modo `chat` ou `tasks` encaminhando ao sidecar Python `TokibiAgentHost`.
///
/// # Parâmetros
/// - `window`: superfície autorizada que disparou o comando.
/// - `state`: estado compartilhado do agente.
/// - `mode`: `"chat"` ou `"tasks"`.
/// - `prompt`: instrução digitada pelo usuário.
/// - `provider`: provedor opcional; usa o configurado caso omitido.
/// - `model_id`: modelo opcional; usa o configurado caso omitido.
/// - `attachments`: referências curtas de anexos selecionados pelo botão `+`.
#[tauri::command]
pub fn agent_run(
    window: WebviewWindow,
    state: State<'_, AgentState>,
    mode: String,
    prompt: String,
    provider: Option<String>,
    model_id: Option<String>,
    attachments: Option<Vec<AttachmentRef>>,
) -> Result<String, String> {
    require_agent_surface(&window)?;
    if mode != "chat" && mode != "tasks" {
        return Err("Modo inválido para execução.".into());
    }
    let clean_prompt = prompt.trim();
    if clean_prompt.is_empty() || clean_prompt.chars().count() > MAX_PROMPT_CHARS {
        return Err("O comando deve ter entre 1 e 2.000 caracteres.".into());
    }

    let app = window.app_handle().clone();
    let task_id = format!("tsk-{}", unique_suffix());
    let attachment_note = attachments
        .unwrap_or_default()
        .into_iter()
        .take(4)
        .map(|a| format!("[Anexo: {}]", a.label.chars().take(60).collect::<String>()))
        .collect::<Vec<_>>()
        .join(" ");
    let final_prompt = if attachment_note.is_empty() {
        clean_prompt.to_owned()
    } else {
        format!("{clean_prompt}\n{attachment_note}")
    };

    let (chosen_provider, chosen_model, facts_summary, cmd_id) = {
        let mut inner = state.0.lock().map_err(|e| e.to_string())?;
        if inner.active_task_id.is_some() {
            return Err("Já existe uma execução em andamento. Pressione Esc para parar.".into());
        }
        let chosen_provider = provider
            .as_deref()
            .filter(|p| VALID_PROVIDERS.contains(p))
            .map(str::to_owned)
            .unwrap_or_else(|| inner.memory.learning_config.provider.clone());
        let chosen_model = model_id
            .as_deref()
            .map(str::trim)
            .filter(|m| !m.is_empty() && m.len() <= 80)
            .map(str::to_owned)
            .unwrap_or_else(|| inner.memory.learning_config.model_id.clone());
        let chosen_auth_mode = inner.memory.learning_config.auth_mode.clone();

        ensure_sidecar_running(
            &app,
            &state.0,
            &mut inner,
            &chosen_provider,
            &chosen_model,
            &chosen_auth_mode,
        )?;

        inner.active_task_id = Some(task_id.clone());
        inner.active_mode = Some(mode.clone());
        inner.active_phase = if mode == "tasks" {
            "acting"
        } else {
            "thinking"
        }
        .to_owned();
        inner.last_prompt = Some(clean_prompt.to_owned());
        if mode == "tasks" {
            inner.escape_hotkey_armed.store(true, Ordering::Relaxed);
            request_hotkey_sync(&inner);
        }

        let facts_summary: Vec<String> = inner
            .memory
            .facts
            .iter()
            .take(16)
            .map(|f| f.summary.clone())
            .collect();

        let session = inner.session.as_mut().ok_or("Sidecar indisponível.")?;
        session.next_id += 1;
        let cmd_id = session.next_id;
        let payload = json!({
            "v": 1,
            "id": cmd_id,
            "command": "runTask",
            "taskId": task_id,
            "mode": mode,
            "prompt": final_prompt,
            "memoryFacts": facts_summary,
            "attachments": []
        });
        if let Err(err) = write_json_line(&mut session.stdin, payload) {
            inner.active_task_id = None;
            inner.active_phase = "idle".to_owned();
            inner.escape_hotkey_armed.store(false, Ordering::Relaxed);
            request_hotkey_sync(&inner);
            return Err(err);
        }
        (chosen_provider, chosen_model, facts_summary, cmd_id)
    };

    let _ = (chosen_provider, chosen_model, facts_summary, cmd_id);
    emit_agent_status(
        &app,
        &task_id,
        if mode == "tasks" {
            "acting"
        } else {
            "thinking"
        },
        if mode == "tasks" {
            "Iniciando Windows-Use..."
        } else {
            "Consultando assistente..."
        },
    );
    Ok(task_id)
}

/// Cancela uma tarefa em andamento e desarma o `Esc` global.
///
/// # Parâmetros
/// - `window`: superfície autorizada.
/// - `state`: estado compartilhado do agente.
/// - `task_id`: identificador da tarefa a interromper.
#[tauri::command]
pub fn agent_cancel(
    window: WebviewWindow,
    state: State<'_, AgentState>,
    task_id: String,
) -> Result<(), String> {
    require_agent_surface(&window)?;
    let _ = task_id;
    cancel_active_task_internal(window.app_handle(), &state.0, "Interrompido pelo usuário");
    Ok(())
}

/// Responde a um pedido de aprovação humana (`allow` ou `deny`) para um passo sensível.
///
/// # Parâmetros
/// - `window`: superfície autorizada onde o usuário clicou em Permitir ou Negar.
/// - `state`: estado compartilhado do agente.
/// - `task_id`: tarefa que aguarda confirmação.
/// - `step_id`: identificador do passo sensível.
/// - `decision`: `"allow"` ou `"deny"`.
#[tauri::command]
pub fn agent_confirm_step(
    window: WebviewWindow,
    state: State<'_, AgentState>,
    task_id: String,
    step_id: String,
    decision: String,
) -> Result<(), String> {
    require_agent_surface(&window)?;
    if decision != "allow" && decision != "deny" {
        return Err("Decisão de aprovação inválida.".into());
    }
    let mut inner = state.0.lock().map_err(|e| e.to_string())?;
    let Some(session) = inner.session.as_mut() else {
        return Err("Nenhuma sessão de agente ativa.".into());
    };
    session.next_id += 1;
    let id = session.next_id;
    write_json_line(
        &mut session.stdin,
        json!({
            "v": 1,
            "id": id,
            "command": "approvalResponse",
            "taskId": task_id,
            "stepId": step_id,
            "decision": decision
        }),
    )?;
    inner.active_phase = if decision == "allow" {
        "acting"
    } else {
        "cancelled"
    }
    .to_owned();
    emit_agent_status(
        window.app_handle(),
        &task_id,
        &inner.active_phase,
        if decision == "allow" {
            "Executando passo aprovado..."
        } else {
            "Passo recusado"
        },
    );
    Ok(())
}

/// Cancela a tarefa ativa no Core e envia `cancelTask` ao sidecar Python se estiver conectado.
///
/// # Parâmetros
/// - `app`: instância Tauri para emitir evento de cancelamento à UI.
/// - `inner`: estado compartilhado do agente.
/// - `reason`: mensagem curta para exibição na pílula do Notch.
fn cancel_active_task_internal(app: &AppHandle, inner: &Arc<Mutex<AgentInner>>, reason: &str) {
    let cancelled_id = {
        let Ok(mut guard) = inner.lock() else {
            return;
        };
        guard.escape_hotkey_armed.store(false, Ordering::Relaxed);
        request_hotkey_sync(&guard);
        let task_id = guard.active_task_id.take();
        guard.active_mode = None;
        guard.active_phase = "idle".to_owned();
        if let (Some(id_str), Some(session)) = (task_id.as_ref(), guard.session.as_mut()) {
            session.next_id += 1;
            let cmd_id = session.next_id;
            let _ = write_json_line(
                &mut session.stdin,
                json!({
                    "v": 1,
                    "id": cmd_id,
                    "command": "cancelTask",
                    "taskId": id_str
                }),
            );
        }
        task_id
    };

    if let Some(id) = cancelled_id {
        emit_agent_status(app, &id, "cancelled", reason);
    }
}

/// Localiza o binário/script do sidecar e inicia a sessão caso o provedor tenha mudado ou não exista processo vivo.
///
/// # Parâmetros
/// - `app`: handle usado pelos leitores de stdout para encaminhar eventos à UI.
/// - `arc_inner`: referência compartilhada mantida pelas threads de leitura.
/// - `inner`: lock atual do estado interno.
/// - `provider`: provedor de IA desejado (`gemini`, `anthropic`, `openai`, `ollama`).
/// - `model_id`: identificador do modelo escolhido.
fn ensure_sidecar_running(
    app: &AppHandle,
    arc_inner: &Arc<Mutex<AgentInner>>,
    inner: &mut AgentInner,
    provider: &str,
    model_id: &str,
    auth_mode: &str,
) -> Result<(), String> {
    let needs_restart = match inner.session.as_mut() {
        Some(existing) => {
            matches!(existing.child.try_wait(), Ok(Some(_)) | Err(_))
                || existing.provider != provider
                || existing.auth_mode != auth_mode
        }
        None => true,
    };

    let cli_path = if auth_mode == "subscription" {
        match provider {
            "gemini" => find_cli_binary(&["agy.exe", "agy.cmd", "agy"])
                .map(|p| p.to_string_lossy().into_owned()),
            "openai" => find_cli_binary(&["codex.cmd", "codex.exe", "codex"])
                .map(|p| p.to_string_lossy().into_owned()),
            _ => None,
        }
    } else {
        None
    };

    if auth_mode == "subscription" && matches!(provider, "gemini" | "openai") && cli_path.is_none()
    {
        let label = if provider == "gemini" {
            "Antigravity CLI (agy)"
        } else {
            "OpenAI Codex (@openai/codex)"
        };
        return Err(format!(
            "hook_not_installed:Instale e autorize {label} em Ajustes → Agente Windows-Use (ou mude para Ollama / Chave de API)."
        ));
    }
    if auth_mode == "subscription" && provider == "anthropic" {
        return Err("hook_unsupported:Anthropic/Claude usa Chave de API em Ajustes (ou selecione Gemini/OpenAI/Ollama).".into());
    }

    if needs_restart {
        if let Some(mut old) = inner.session.take() {
            let _ = old.child.kill();
        }
        let launch = resolve_sidecar_launch(app)
            .ok_or_else(|| "sidecar_not_installed:Execute 'uv sync' em apps/windows/platform/windows/TokibiAgentHost para habilitar o Windows-Use.".to_owned())?;

        let mut cmd = Command::new(&launch.program);
        cmd.args(&launch.args)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            cmd.creation_flags(CREATE_NO_WINDOW);
        }

        // Só lê e entrega chave do Cofre quando o modo selecionado for api_key (exceto Ollama local).
        if auth_mode == "api_key" && provider != "ollama" {
            let secret = read_provider_secret(provider).ok_or_else(|| {
                format!("missing_api_key:Configure sua chave de {provider} em Ajustes do Tokibi.")
            })?;
            cmd.env("TOKIBI_AGENT_API_KEY", secret);
        }

        let mut child = cmd
            .spawn()
            .map_err(|e| format!("Falha ao iniciar TokibiAgentHost: {e}"))?;
        let mut stdin = child
            .stdin
            .take()
            .ok_or("Pipe de entrada indisponível no TokibiAgentHost.")?;
        let stdout = child
            .stdout
            .take()
            .ok_or("Pipe de saída indisponível no TokibiAgentHost.")?;
        let stderr = child.stderr.take();

        write_json_line(
            &mut stdin,
            json!({
                "v": 1,
                "id": 1,
                "command": "init",
                "authMode": auth_mode,
                "provider": provider,
                "modelId": model_id,
                "cliPath": cli_path,
                "maxSteps": 25,
                "blockedWindowTitles": ["Tokibi Desktop", "Tokibi Top Notch", "Barra do Tokibi", "TokibiWallpaperHost"]
            }),
        )?;

        spawn_stdout_reader(app.clone(), Arc::clone(arc_inner), stdout);
        if let Some(err_stream) = stderr {
            spawn_stderr_drainer(err_stream);
        }

        inner.session = Some(SidecarSession {
            child,
            stdin,
            provider: provider.to_owned(),
            auth_mode: auth_mode.to_owned(),
            next_id: 1,
        });
    } else if let Some(existing) = inner.session.as_mut() {
        existing.next_id += 1;
        let id = existing.next_id;
        write_json_line(
            &mut existing.stdin,
            json!({
                "v": 1,
                "id": id,
                "command": "init",
                "authMode": auth_mode,
                "provider": provider,
                "modelId": model_id,
                "cliPath": cli_path,
                "maxSteps": 25,
                "blockedWindowTitles": ["Tokibi Desktop", "Tokibi Top Notch", "Barra do Tokibi", "TokibiWallpaperHost"]
            }),
        )?;
    }
    Ok(())
}

/// Lê os eventos JSON Lines emitidos pelo sidecar Python e propaga para o Core e janelas do Notch.
///
/// # Parâmetros
/// - `app`: handle Tauri usado para emitir eventos às janelas autorizadas.
/// - `inner`: estado compartilhado atualizado ao concluir ou falhar uma tarefa.
/// - `stdout`: pipe de saída do processo filho.
fn spawn_stdout_reader(
    app: AppHandle,
    inner: Arc<Mutex<AgentInner>>,
    stdout: std::process::ChildStdout,
) {
    let _ = thread::Builder::new()
        .name("tokibi-agent-stdout".into())
        .spawn(move || {
            let mut reader = BufReader::new(stdout);
            let mut line = String::new();
            // Lê eventos linha a linha respeitando o limite de 64 KiB por mensagem até o EOF do processo.
            loop {
                line.clear();
                let Ok(read) = reader
                    .by_ref()
                    .take(MAX_LINE_BYTES as u64 + 1)
                    .read_line(&mut line)
                else {
                    break;
                };
                if read == 0 {
                    break;
                }
                if line.len() > MAX_LINE_BYTES {
                    continue;
                }
                let Ok(event) = serde_json::from_str::<Value>(line.trim()) else {
                    continue;
                };
                handle_sidecar_event(&app, &inner, &event);
            }
        });
}

/// Drena o stderr do sidecar em memória com redaction de chaves para evitar bloqueio de buffer.
///
/// # Parâmetros
/// - `stderr`: fluxo de erro do processo filho.
fn spawn_stderr_drainer(stderr: std::process::ChildStderr) {
    let _ = thread::Builder::new()
        .name("tokibi-agent-stderr".into())
        .spawn(move || {
            let mut reader = BufReader::new(stderr);
            let mut buf = String::new();
            // Consome linhas de stderr até o processo encerrar, aplicando redaction sem gravar em disco.
            while reader.read_line(&mut buf).unwrap_or(0) > 0 {
                let _sanitized = redact_secrets(&buf);
                buf.clear();
            }
        });
}

/// Processa um evento JSON vindo do sidecar Python, atualiza o histórico e notifica a UI.
///
/// # Parâmetros
/// - `app`: instância Tauri usada para emitir eventos direcionados.
/// - `inner`: estado compartilhado para encerramento de fase e atualização de histórico/cache.
/// - `event`: objeto JSON validado vindo do stdout do sidecar.
fn handle_sidecar_event(app: &AppHandle, inner: &Arc<Mutex<AgentInner>>, event: &Value) {
    let Some(event_type) = event.get("type").and_then(Value::as_str) else {
        return;
    };
    let task_id = event
        .get("taskId")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_owned();

    match event_type {
        "step" => {
            let _ = app.emit("agent-step", event.clone());
        }
        "approvalRequest" => {
            if let Ok(mut guard) = inner.lock() {
                guard.active_phase = "awaiting_approval".to_owned();
            }
            let tool = event
                .get("tool")
                .and_then(Value::as_str)
                .unwrap_or("passo sensível");
            let _ = crate::top_notch::open_approval_surface(app);
            emit_agent_status(
                app,
                &task_id,
                "awaiting_approval",
                &format!("Aprovar {tool}"),
            );
            let _ = app.emit("agent-approval-request", event.clone());
        }
        "chatDelta" => {
            let _ = app.emit("agent-chat-delta", event.clone());
        }
        "taskCompleted" => {
            let summary = event
                .get("summary")
                .and_then(Value::as_str)
                .unwrap_or("Tarefa concluída.");
            finish_task_state(app, inner, &task_id, "done", summary, true);
        }
        "error" => {
            let msg = event
                .get("safeMessage")
                .and_then(Value::as_str)
                .unwrap_or("Falha na execução.");
            if !task_id.is_empty() {
                finish_task_state(app, inner, &task_id, "error", msg, false);
            }
        }
        "suggestionsReady" => {
            if let Some(raw_list) = event.get("candidates").and_then(Value::as_array) {
                if let Ok(mut guard) = inner.lock() {
                    let parsed: Vec<SuggestionCandidate> = raw_list
                        .iter()
                        .filter_map(|v| {
                            serde_json::from_value::<SuggestionCandidate>(v.clone()).ok()
                        })
                        .take(12)
                        .collect();
                    if !parsed.is_empty() {
                        guard.cache.candidates = parsed;
                        guard.cache.generated_at = current_iso_timestamp();
                        guard.cache.maturity_stage = maturity_stage(&guard.memory).to_owned();
                        if let Some(dir) = guard.data_dir.clone() {
                            let _ = save_cache(&dir, &guard.cache);
                        }
                        let _ = app.emit(
                            "agent-suggestions-updated",
                            json!({ "stage": guard.cache.maturity_stage, "updatedAt": guard.cache.generated_at }),
                        );
                    }
                }
            }
        }
        "routineFactsExtracted" => {
            if let Some(facts) = event.get("facts").and_then(Value::as_array) {
                if let Ok(mut guard) = inner.lock() {
                    let now = current_iso_timestamp();
                    let window = current_time_window().to_owned();
                    for raw in facts.iter().take(2) {
                        if let Some(text) = raw.as_str().map(str::trim).filter(|s| !s.is_empty()) {
                            if guard.memory.facts.len() >= MAX_FACTS {
                                guard.memory.facts.pop();
                            }
                            guard.memory.facts.insert(
                                0,
                                RoutineFact {
                                    id: format!("fact-{}", unique_suffix()),
                                    category: "routine".to_owned(),
                                    summary: text.chars().take(180).collect(),
                                    confidence: 0.68,
                                    source: "task_history".to_owned(),
                                    time_window: window.clone(),
                                    days_of_week: Vec::new(),
                                    related_apps: Vec::new(),
                                    occurrences: 1,
                                    last_seen_at: now.clone(),
                                    pinned_by_user: false,
                                },
                            );
                        }
                    }
                    if let Some(dir) = guard.data_dir.clone() {
                        let _ = save_memory(&dir, &guard.memory);
                    }
                }
            }
        }
        _ => {}
    }
}

/// Atualiza o estado interno ao finalizar ou falhar uma tarefa e grava resumo sanitizado no histórico.
///
/// # Parâmetros
/// - `app`: instância Tauri para emitir evento final à interface.
/// - `inner`: estado compartilhado protegido por mutex.
/// - `task_id`: identificador da tarefa finalizada.
/// - `phase`: fase final (`"done"` ou `"error"`).
/// - `message`: resumo seguro retornado ao usuário.
/// - `record_history`: indica se a execução concluída deve entrar no histórico de aprendizado.
fn finish_task_state(
    app: &AppHandle,
    inner: &Arc<Mutex<AgentInner>>,
    task_id: &str,
    phase: &str,
    message: &str,
    record_history: bool,
) {
    if let Ok(mut guard) = inner.lock() {
        guard.escape_hotkey_armed.store(false, Ordering::Relaxed);
        request_hotkey_sync(&guard);
        let prompt = guard.last_prompt.take();
        let mode = guard
            .active_mode
            .take()
            .unwrap_or_else(|| "tasks".to_owned());
        guard.active_task_id = None;
        guard.active_phase = "idle".to_owned();

        if record_history && guard.memory.learning_config.enabled {
            if let Some(prompt_text) = prompt {
                if guard.memory.task_history.len() >= MAX_HISTORY {
                    guard.memory.task_history.pop();
                }
                let active_app_at_trigger = if guard.memory.learning_config.capture_active_app_name
                {
                    foreground_process_name()
                } else {
                    None
                };
                guard.memory.task_history.insert(
                    0,
                    TaskHistoryItem {
                        id: format!("hist-{}", unique_suffix()),
                        timestamp: current_iso_timestamp(),
                        mode: mode.clone(),
                        intent_tag: infer_intent_tag(&prompt_text).to_owned(),
                        prompt_summary: redact_secrets(&prompt_text).chars().take(160).collect(),
                        outcome: "completed".to_owned(),
                        active_app_at_trigger,
                    },
                );
                guard.memory.updated_at = current_iso_timestamp();
                if let Some(dir) = guard.data_dir.clone() {
                    let _ = save_memory(&dir, &guard.memory);
                }
            }
        }
    }
    emit_agent_status(app, task_id, phase, &redact_secrets(message));
}

/// Emite o evento padronizado `agent-status` para todas as superfícies autorizadas.
///
/// # Parâmetros
/// - `app`: handle da aplicação Tauri.
/// - `task_id`: identificador da tarefa associada.
/// - `phase`: fase atual (`idle`, `thinking`, `acting`, `awaiting_approval`, `done`, `cancelled`, `error`).
/// - `message`: texto curto pronto para exibição.
fn emit_agent_status(app: &AppHandle, task_id: &str, phase: &str, message: &str) {
    let payload = json!({
        "taskId": task_id,
        "phase": phase,
        "message": message
    });
    let _ = app.emit_to(
        EventTarget::webview_window("tokibi-top-notch"),
        "agent-status",
        payload.clone(),
    );
    let _ = app.emit_to(
        EventTarget::webview_window("main"),
        "agent-status",
        payload.clone(),
    );
    let _ = app.emit("agent-status", payload);
}

struct SidecarLaunch {
    kind: &'static str,
    program: PathBuf,
    args: Vec<String>,
}

/// Resolve o executável ou ambiente Python do `TokibiAgentHost` apenas em caminhos fixos do projeto/pacote.
///
/// # Parâmetros
/// - `app`: instância Tauri usada para consultar `resource_dir`.
///
/// # Retorno
/// Comando e argumentos seguros ou `None` quando o ambiente ainda não foi preparado.
fn resolve_sidecar_launch(app: &AppHandle) -> Option<SidecarLaunch> {
    let mut candidates = Vec::new();
    if let Ok(resource_dir) = app.path().resource_dir() {
        candidates.push(resource_dir.join("TokibiAgentHost"));
    }
    if cfg!(debug_assertions) {
        candidates.push(
            PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../platform/windows/TokibiAgentHost"),
        );
    }
    if let Ok(exe) = std::env::current_exe() {
        let mut dir = exe.parent();
        let mut depth = 0;
        // Sobe até quatro níveis do executável para cobrir target/debug ou execução direta da raiz.
        while let Some(current) = dir {
            if depth > 4 {
                break;
            }
            candidates.push(current.join("TokibiAgentHost"));
            candidates.push(current.join("platform/windows/TokibiAgentHost"));
            candidates.push(current.join("apps/windows/platform/windows/TokibiAgentHost"));
            dir = current.parent();
            depth += 1;
        }
    }
    if let Ok(cwd) = std::env::current_dir() {
        candidates.push(cwd.join("platform/windows/TokibiAgentHost"));
        candidates.push(cwd.join("../platform/windows/TokibiAgentHost"));
        candidates.push(cwd.join("apps/windows/platform/windows/TokibiAgentHost"));
    }

    // Procura primeiro um executável empacotado/publicado e, em desenvolvimento, o venv local do sidecar.
    for base in candidates {
        for exe in [
            base.join("TokibiAgentHost.exe"),
            base.join("publish/win-x64/TokibiAgentHost.exe"),
        ] {
            if exe.exists() {
                return Some(SidecarLaunch {
                    kind: "bundled-exe",
                    program: exe,
                    args: Vec::new(),
                });
            }
        }
        let script = base.join("agent_host.py");
        let venv_python = base.join(".venv/Scripts/python.exe");
        if script.exists() && venv_python.exists() {
            return Some(SidecarLaunch {
                kind: "venv-python",
                program: venv_python,
                args: vec![script.to_string_lossy().into_owned()],
            });
        }
    }
    None
}

/// Constrói o status atual do host de agente sem iniciar processos nem expor segredos.
///
/// # Parâmetros
/// - `app`: instância Tauri usada para consultar caminhos de recursos e desenvolvimento.
/// - `inner`: estado interno protegido por mutex.
fn build_host_status(app: &AppHandle, inner: &AgentInner) -> AgentHostStatus {
    let launch = resolve_sidecar_launch(app);
    let (sidecar_found, sidecar_kind) = match launch {
        Some(resolved) => (true, resolved.kind),
        None => (false, "not-installed"),
    };
    let provider = inner.memory.learning_config.provider.clone();
    let auth_mode = inner.memory.learning_config.auth_mode.clone();
    let api_key_configured = provider == "ollama" || read_provider_secret(&provider).is_some();
    let auth_ready = if auth_mode == "subscription" {
        collect_hooks_status_inner(false, false)
            .into_iter()
            .find(|h| h.id == provider)
            .is_some_and(|h| h.ready)
    } else {
        api_key_configured
    };

    AgentHostStatus {
        sidecar_found,
        sidecar_kind: sidecar_kind.to_owned(),
        api_key_configured,
        auth_mode,
        auth_ready,
        active_phase: inner.active_phase.clone(),
        active_task_id: inner.active_task_id.clone(),
        hotkey: inner.memory.learning_config.hotkey.clone(),
        provider,
        model_id: inner.memory.learning_config.model_id.clone(),
    }
}

/// Procura um executável/script CLI oficial apenas no PATH e nas pastas padrão de instalação no Windows.
///
/// # Parâmetros
/// - `names`: lista de nomes de arquivo permitidos (ex.: `["gemini.cmd", "gemini.exe"]`).
fn find_cli_binary(names: &[&str]) -> Option<PathBuf> {
    let mut dirs: Vec<PathBuf> = std::env::var_os("PATH")
        .map(|raw| std::env::split_paths(&raw).collect())
        .unwrap_or_default();

    if let Some(appdata) = std::env::var_os("APPDATA") {
        dirs.push(PathBuf::from(appdata).join("npm"));
    }
    if let Some(local) = std::env::var_os("LOCALAPPDATA") {
        let local_path = PathBuf::from(local);
        dirs.push(local_path.join("agy/bin"));
        dirs.push(local_path.join("Google/Antigravity/bin"));
        dirs.push(local_path.join("pnpm"));
        dirs.push(local_path.join("Programs/Ollama"));
        dirs.push(local_path.join("Programs/Antigravity"));
        dirs.push(local_path.join("Programs/agy"));
        dirs.push(local_path.join("antigravity-cli"));
        dirs.push(local_path.join("Microsoft/WinGet/Links"));
    }
    if let Some(profile) = std::env::var_os("USERPROFILE") {
        let home = PathBuf::from(profile);
        dirs.push(home.join(".antigravity/bin"));
        dirs.push(home.join(".local/bin"));
        dirs.push(home.join(".bun/bin"));
        dirs.push(home.join(".volta/bin"));
        dirs.push(home.join("scoop/shims"));
    }
    if let Some(nvm_sym) = std::env::var_os("NVM_SYMLINK") {
        dirs.push(PathBuf::from(nvm_sym));
    }
    dirs.push(PathBuf::from(r"C:\Program Files\nodejs"));

    // Percorre cada diretório conhecido verificando apenas os nomes de executáveis permitidos.
    for dir in dirs {
        for name in names {
            let candidate = dir.join(name);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    None
}

static AGY_MODELS_CACHE: OnceLock<Mutex<(Option<Instant>, Vec<ModelOption>)>> = OnceLock::new();

/// Valida um identificador de modelo retornado por CLI oficial ou serviço local.
fn is_safe_model_slug(raw: &str) -> bool {
    !raw.is_empty()
        && raw.len() <= 80
        && raw
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.' | ':'))
}

/// Consulta `agy models` sem janela de console, mantendo cache curto em memória para agilizar a aba Ajustes.
///
/// # Parâmetros
/// - `agy_bin`: caminho do executável `agy.exe` já validado.
/// - `force_refresh`: quando `true`, ignora o cache em memória e consulta o CLI novamente.
fn query_antigravity_models(
    agy_bin: &Path,
    force_refresh: bool,
) -> (Option<String>, Vec<ModelOption>) {
    let cache = AGY_MODELS_CACHE.get_or_init(|| Mutex::new((None, Vec::new())));
    if !force_refresh {
        if let Ok(guard) = cache.lock() {
            if let (Some(ts), cached) = &*guard {
                if ts.elapsed() < Duration::from_secs(120) && !cached.is_empty() {
                    let default_model = pick_preferred_agy_model(cached);
                    return (default_model, cached.clone());
                }
            }
        }
    }

    let mut cmd = Command::new(agy_bin);
    cmd.arg("models")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }

    let mut options: Vec<ModelOption> = Vec::new();
    if let Ok(output) = cmd.output() {
        if output.status.success() {
            let text = String::from_utf8_lossy(&output.stdout);
            for line in text.lines() {
                let Some((raw_id, raw_label)) = line.split_once('\t') else {
                    continue;
                };
                let id = raw_id.trim();
                let label = raw_label.trim();
                if is_safe_model_slug(id) && !options.iter().any(|m| m.id == id) {
                    options.push(ModelOption {
                        id: id.to_owned(),
                        label: if label.is_empty() {
                            id.to_owned()
                        } else {
                            label.chars().take(80).collect()
                        },
                    });
                }
            }
        }
    }

    if !options.is_empty() {
        if let Ok(mut guard) = cache.lock() {
            *guard = (Some(Instant::now()), options.clone());
        }
    }
    let default_model = pick_preferred_agy_model(&options);
    (default_model, options)
}

/// Seleciona um modelo padrão equilibrado dentre os liberados na conta Antigravity.
fn pick_preferred_agy_model(options: &[ModelOption]) -> Option<String> {
    for preferred in [
        "gemini-4-carbon-medium",
        "gemini-4-hydrogen-medium",
        "gemini-4-neon-medium",
    ] {
        if options.iter().any(|m| m.id == preferred) {
            return Some(preferred.to_owned());
        }
    }
    options.first().map(|m| m.id.clone())
}

/// Lê o modelo padrão configurado e os modelos visíveis para a conta em `~/.codex/config.toml` e `models_cache.json`.
fn query_codex_models(home: Option<&Path>) -> (Option<String>, Vec<ModelOption>) {
    let Some(home_dir) = home else {
        return (None, Vec::new());
    };
    let codex_dir = home_dir.join(".codex");

    // Extrai apenas a chave de nível raiz `model = "..."` sem ler segredos de `auth.json`.
    let default_model = fs::read_to_string(codex_dir.join("config.toml"))
        .ok()
        .and_then(|raw| {
            for line in raw.lines() {
                let trimmed = line.trim();
                if trimmed.starts_with('[') {
                    break;
                }
                if let Some(rest) = trimmed.strip_prefix("model") {
                    let rest = rest.trim_start();
                    if let Some(val) = rest.strip_prefix('=') {
                        let cleaned = val.trim().trim_matches('"').trim_matches('\'');
                        if is_safe_model_slug(cleaned) {
                            return Some(cleaned.to_owned());
                        }
                    }
                }
            }
            None
        });

    let mut options: Vec<ModelOption> = Vec::new();
    if let Ok(raw_cache) = fs::read_to_string(codex_dir.join("models_cache.json")) {
        if let Ok(parsed) = serde_json::from_str::<Value>(&raw_cache) {
            if let Some(items) = parsed.get("models").and_then(Value::as_array) {
                for item in items {
                    let visibility = item
                        .get("visibility")
                        .and_then(Value::as_str)
                        .unwrap_or("list");
                    let supported = item
                        .get("supported_in_api")
                        .and_then(Value::as_bool)
                        .unwrap_or(true);
                    if visibility == "hide" || !supported {
                        continue;
                    }
                    let Some(slug) = item.get("slug").and_then(Value::as_str).map(str::trim) else {
                        continue;
                    };
                    if !is_safe_model_slug(slug) || options.iter().any(|m| m.id == slug) {
                        continue;
                    }
                    let label = item
                        .get("display_name")
                        .and_then(Value::as_str)
                        .map(str::trim)
                        .filter(|s| !s.is_empty())
                        .unwrap_or(slug);
                    options.push(ModelOption {
                        id: slug.to_owned(),
                        label: label.chars().take(80).collect(),
                    });
                }
            }
        }
    }

    // Garante que o modelo ativo do config.toml fique listado no topo mesmo se marcado como oculto.
    if let Some(ref def) = default_model {
        if let Some(pos) = options.iter().position(|m| &m.id == def) {
            let item = options.remove(pos);
            options.insert(0, item);
        } else {
            options.insert(
                0,
                ModelOption {
                    id: def.clone(),
                    label: def.clone(),
                },
            );
        }
    }

    (
        default_model.or_else(|| options.first().map(|m| m.id.clone())),
        options,
    )
}

/// Consulta os três conectores suportados (Antigravity CLI, OpenAI Codex CLI e Ollama local) sem ler segredos.
fn collect_hooks_status() -> Vec<HookStatus> {
    collect_hooks_status_inner(true, false)
}

/// Consulta os conectores controlando se deve inspecionar modelos liberados nas contas e atualizar cache.
///
/// # Parâmetros
/// - `include_models`: quando `false`, evita invocar subprocessos (`agy models`) para abertura instantânea do Notch.
/// - `force_refresh`: quando `true`, força atualização da lista de modelos da conta Antigravity.
fn collect_hooks_status_inner(include_models: bool, force_refresh: bool) -> Vec<HookStatus> {
    let home = std::env::var_os("USERPROFILE").map(PathBuf::from);

    let agy_bin = find_cli_binary(&["agy.exe", "agy.cmd", "agy"]);
    let agy_logged = home.as_ref().is_some_and(|h| {
        h.join(".gemini/antigravity-cli/settings.json").is_file()
            || h.join(".gemini/antigravity").is_dir()
            || h.join(".antigravity").is_dir()
    });
    let (agy_default, agy_options) = if include_models && agy_logged {
        if let Some(ref bin) = agy_bin {
            query_antigravity_models(bin, force_refresh)
        } else {
            (None, Vec::new())
        }
    } else {
        (None, Vec::new())
    };
    let agy_models: Vec<String> = agy_options.iter().map(|m| m.id.clone()).collect();
    let gemini_hook = HookStatus {
        id: "gemini".to_owned(),
        label: "Antigravity CLI · Gemini (Conta Google)".to_owned(),
        installed: agy_bin.is_some(),
        ready: agy_bin.is_some() && agy_logged,
        detail: match (agy_bin.is_some(), agy_logged) {
            (false, _) => {
                "CLI agy ausente (substituto oficial do gemini-cli para contas pessoais)".to_owned()
            }
            (true, false) => "Instalado · falta concluir login no Antigravity CLI".to_owned(),
            (true, true) => {
                if agy_models.is_empty() {
                    "Conectado via Antigravity CLI (Conta Google)".to_owned()
                } else {
                    format!("Conectado · {} modelo(s) liberado(s)", agy_models.len())
                }
            }
        },
        models: agy_models,
        model_options: agy_options,
        default_model: agy_default,
    };

    let codex_bin = find_cli_binary(&["codex.cmd", "codex.exe", "codex"]);
    let codex_logged = home
        .as_ref()
        .is_some_and(|h| h.join(".codex/auth.json").is_file());
    let (codex_default, codex_options) = if include_models && codex_logged {
        query_codex_models(home.as_deref())
    } else {
        (None, Vec::new())
    };
    let codex_models: Vec<String> = codex_options.iter().map(|m| m.id.clone()).collect();
    let codex_hook = HookStatus {
        id: "openai".to_owned(),
        label: "OpenAI Codex CLI (ChatGPT Plus/Pro)".to_owned(),
        installed: codex_bin.is_some(),
        ready: codex_bin.is_some() && codex_logged,
        detail: match (codex_bin.is_some(), codex_logged) {
            (false, _) => "CLI ausente (npm i -g @openai/codex)".to_owned(),
            (true, false) => "Instalado · falta entrar com ChatGPT".to_owned(),
            (true, true) => {
                if codex_models.is_empty() {
                    "Conectado à assinatura ChatGPT".to_owned()
                } else {
                    format!("Conectado · {} modelo(s) liberado(s)", codex_models.len())
                }
            }
        },
        models: codex_models,
        model_options: codex_options,
        default_model: codex_default,
    };

    let ollama_bin = find_cli_binary(&["ollama.exe", "ollama"]);
    let ollama_models = if include_models {
        query_ollama_local_models()
    } else {
        Vec::new()
    };
    let ollama_running = !ollama_models.is_empty() || ollama_port_open();
    let ollama_options: Vec<ModelOption> = ollama_models
        .iter()
        .map(|id| ModelOption {
            id: id.clone(),
            label: id.clone(),
        })
        .collect();
    let ollama_default = ollama_models.first().cloned();
    let ollama_hook = HookStatus {
        id: "ollama".to_owned(),
        label: "Ollama Local (100% offline)".to_owned(),
        installed: ollama_bin.is_some() || ollama_running,
        ready: ollama_running,
        detail: if ollama_running {
            if ollama_models.is_empty() {
                "Ativo em 127.0.0.1:11434 (baixe um modelo com: ollama pull llama3.2)".to_owned()
            } else {
                format!("Ativo · {} modelo(s) local(is)", ollama_models.len())
            }
        } else if ollama_bin.is_some() {
            "Instalado · serviço local parado (inicie o Ollama)".to_owned()
        } else {
            "Não instalado (ollama.com)".to_owned()
        },
        models: ollama_models,
        model_options: ollama_options,
        default_model: ollama_default,
    };

    vec![gemini_hook, codex_hook, ollama_hook]
}

fn ollama_port_open() -> bool {
    let addr = SocketAddr::from(([127, 0, 0, 1], 11434));
    TcpStream::connect_timeout(&addr, Duration::from_millis(250)).is_ok()
}

/// Consulta `GET /api/tags` somente em `127.0.0.1:11434` para listar modelos locais do Ollama.
fn query_ollama_local_models() -> Vec<String> {
    let addr = SocketAddr::from(([127, 0, 0, 1], 11434));
    let Ok(mut stream) = TcpStream::connect_timeout(&addr, Duration::from_millis(300)) else {
        return Vec::new();
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(500)));
    let _ = stream.set_write_timeout(Some(Duration::from_millis(300)));
    if stream
        .write_all(b"GET /api/tags HTTP/1.0\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n")
        .is_err()
    {
        return Vec::new();
    }
    let mut raw = Vec::new();
    if stream.take(131_072).read_to_end(&mut raw).is_err() {
        return Vec::new();
    }
    let text = String::from_utf8_lossy(&raw);
    let Some((_, body)) = text.split_once("\r\n\r\n") else {
        return Vec::new();
    };
    let Ok(json_val) = serde_json::from_str::<Value>(body) else {
        return Vec::new();
    };
    json_val
        .get("models")
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(|item| item.get("name").and_then(Value::as_str).map(str::to_owned))
                .take(16)
                .collect()
        })
        .unwrap_or_default()
}

/// Escreve uma única linha JSON UTF-8 no stdin do sidecar Python.
///
/// # Parâmetros
/// - `stdin`: pipe de escrita aberto com o processo filho.
/// - `payload`: objeto JSON serializável.
fn write_json_line(stdin: &mut ChildStdin, payload: Value) -> Result<(), String> {
    let line = serde_json::to_string(&payload).map_err(|e| e.to_string())?;
    stdin
        .write_all(line.as_bytes())
        .and_then(|_| stdin.write_all(b"\n"))
        .and_then(|_| stdin.flush())
        .map_err(|e| format!("Falha ao enviar comando ao TokibiAgentHost: {e}"))
}

/// Determina o estágio de maturidade da rotina com base na quantidade de fatos e histórico.
///
/// # Parâmetros
/// - `memory`: registro atual da memória local.
fn maturity_stage(memory: &RoutineMemoryFile) -> &'static str {
    if memory.facts.is_empty() && memory.task_history.is_empty() {
        "cold_start"
    } else if memory.facts.len() < 3 && memory.task_history.len() < 6 {
        "learning"
    } else {
        "mature"
    }
}

/// Classifica o período atual do dia pela hora local do sistema.
fn current_time_window() -> &'static str {
    let mut st = SystemTimeWin::default();
    unsafe { GetLocalTime(&mut st) };
    match st.hour {
        5..=11 => "morning",
        12..=17 => "afternoon",
        18..=21 => "evening",
        _ => "night",
    }
}

/// Formata um timestamp curto em formato ISO-8601 a partir do relógio local.
fn current_iso_timestamp() -> String {
    let mut st = SystemTimeWin::default();
    unsafe { GetLocalTime(&mut st) };
    format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}",
        st.year, st.month, st.day, st.hour, st.minute, st.second
    )
}

/// Gera sufixo curto monotônico/único para IDs locais de tarefas, fatos e histórico.
fn unique_suffix() -> String {
    let millis = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    format!("{millis:x}")
}

/// Consulta apenas o nome do executável da janela em foco (sem título, URL ou conteúdo) quando autorizado.
fn foreground_process_name() -> Option<String> {
    let hwnd = unsafe { GetForegroundWindow() };
    if hwnd.is_null() {
        return None;
    }
    let mut pid = 0u32;
    unsafe { GetWindowThreadProcessId(hwnd, &mut pid) };
    if pid == 0 {
        return None;
    }
    let handle = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid) };
    if handle.is_null() {
        return None;
    }
    let mut buffer = vec![0u16; 512];
    let mut len = buffer.len() as u32;
    let ok = unsafe { QueryFullProcessImageNameW(handle, 0, buffer.as_mut_ptr(), &mut len) };
    unsafe { CloseHandle(handle) };
    if ok == 0 || len == 0 {
        return None;
    }
    let full = String::from_utf16_lossy(&buffer[..len as usize]);
    let file_name = Path::new(&full).file_name()?.to_string_lossy().into_owned();
    Some(sanitize_exe_name(&file_name))
}

/// Mantém somente caracteres seguros de nome de executável.
///
/// # Parâmetros
/// - `name`: nome candidato do processo em foco.
fn sanitize_exe_name(name: &str) -> String {
    name.trim()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
        .take(64)
        .collect()
}

/// Classifica uma intenção curta para agrupar padrões de uso sem guardar dados brutos.
///
/// # Parâmetros
/// - `prompt`: texto sanitizado enviado pelo usuário.
fn infer_intent_tag(prompt: &str) -> &'static str {
    let lower = prompt.to_lowercase();
    if lower.contains("download") || lower.contains("pdf") || lower.contains("arquivo") {
        "file_organization"
    } else if lower.contains("janela") || lower.contains("abrir") || lower.contains("figma") {
        "workspace_setup"
    } else if lower.contains("git") || lower.contains("code") || lower.contains("terminal") {
        "developer_flow"
    } else {
        "general_task"
    }
}

/// Remove chaves e tokens acidentais antes de salvar histórico ou emitir mensagens.
///
/// # Parâmetros
/// - `text`: cadeia de entrada que pode conter padrões como `AIza...` ou `sk-...`.
pub(crate) fn redact_secrets(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let bytes = text.as_bytes();
    let mut i = 0;
    // Varre a string em busca de prefixos conhecidos de credenciais e substitui até o próximo delimitador.
    while i < bytes.len() {
        let rest = &text[i..];
        if rest.starts_with("AIza") || rest.starts_with("sk-") {
            out.push_str("[REDACTED]");
            while i < bytes.len()
                && (bytes[i].is_ascii_alphanumeric() || matches!(bytes[i], b'-' | b'_'))
            {
                i += 1;
            }
            continue;
        }
        if let Some(ch) = rest.chars().next() {
            out.push(ch);
            i += ch.len_utf8();
        } else {
            break;
        }
    }
    out
}

/// Ranqueia localmente as candidatas em cache em tempo determinístico (`< 20 ms`), priorizando diversidade de slots.
///
/// # Parâmetros
/// - `candidates`: pool de sugestões em cache.
/// - `facts`: fatos aprendidos para dar reforço ao turno/aplicativo atual.
/// - `stage`: estágio atual (`cold_start`, `learning`, `mature`).
/// - `time_window`: turno atual (`morning`, `afternoon`, `evening`, `night`).
/// - `active_app`: executável em foco quando opt-in está ativo.
/// - `limit`: quantidade máxima retornada (3 por padrão).
pub(crate) fn rank_candidates_local(
    candidates: &[SuggestionCandidate],
    facts: &[RoutineFact],
    stage: &str,
    time_window: &str,
    active_app: Option<&str>,
    limit: usize,
) -> Vec<SuggestionCandidate> {
    let mut scored: Vec<(f64, &SuggestionCandidate)> = candidates
        .iter()
        .filter(|c| !(stage != "cold_start" && c.id.starts_with("cold-")))
        .map(|candidate| {
            let mut score = candidate.base_score;
            if candidate.r#match.time_windows.is_empty()
                || candidate
                    .r#match
                    .time_windows
                    .iter()
                    .any(|w| w == time_window)
            {
                score += 0.28;
            }
            if let Some(app) = active_app {
                if candidate
                    .r#match
                    .apps
                    .iter()
                    .any(|a| a.eq_ignore_ascii_case(app))
                {
                    score += 0.42;
                }
            }
            for fact in facts {
                if fact.time_window == time_window {
                    score += 0.05;
                }
                if let Some(app) = active_app {
                    if fact
                        .related_apps
                        .iter()
                        .any(|a| a.eq_ignore_ascii_case(app))
                    {
                        score += 0.08;
                    }
                }
            }
            score -= f64::from(candidate.dismissed_count) * 0.35;
            (score, candidate)
        })
        .collect();

    scored.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));

    let mut picked = Vec::new();
    let mut used_slots = HashSet::new();

    // Seleciona primeiro 1 sugestão por categoria (`habit`, `context`, `discovery`) para manter variedade.
    for (_, item) in &scored {
        if picked.len() >= limit {
            break;
        }
        if used_slots.insert(item.slot_kind.clone()) {
            picked.push((*item).clone());
        }
    }

    // Completa até `limit` caso algum slot não tenha candidato compatível.
    for (_, item) in &scored {
        if picked.len() >= limit {
            break;
        }
        if !picked.iter().any(|p| p.id == item.id) {
            picked.push((*item).clone());
        }
    }

    picked
}

/// Sugestões iniciais neutras usadas no Dia 0 antes de existir histórico do usuário.
fn default_cold_start_candidates() -> Vec<SuggestionCandidate> {
    vec![
        SuggestionCandidate {
            id: "cold-downloads".to_owned(),
            mode: "tasks".to_owned(),
            slot_kind: "habit".to_owned(),
            title: "Organizar os arquivos recentes da minha pasta Downloads por tipo".to_owned(),
            prompt: "Organizar os arquivos recentes da minha pasta Downloads por tipo".to_owned(),
            icon: "folder".to_owned(),
            requires_confirmation: true,
            r#match: SuggestionMatch {
                time_windows: vec![
                    "morning".into(),
                    "afternoon".into(),
                    "evening".into(),
                    "night".into(),
                ],
                apps: vec!["explorer.exe".into()],
                min_confidence: 0.0,
            },
            base_score: 0.78,
            dismissed_count: 0,
        },
        SuggestionCandidate {
            id: "cold-windows".to_owned(),
            mode: "tasks".to_owned(),
            slot_kind: "context".to_owned(),
            title: "Organizar as janelas abertas lado a lado neste monitor".to_owned(),
            prompt: "Organizar as janelas abertas lado a lado neste monitor".to_owned(),
            icon: "window".to_owned(),
            requires_confirmation: false,
            r#match: SuggestionMatch::default(),
            base_score: 0.74,
            dismissed_count: 0,
        },
        SuggestionCandidate {
            id: "cold-chat".to_owned(),
            mode: "chat".to_owned(),
            slot_kind: "discovery".to_owned(),
            title: "Me ajudar a planejar prioridades para este turno sem mexer na tela".to_owned(),
            prompt: "Me ajude a planejar prioridades para este turno sem mexer na tela".to_owned(),
            icon: "spark".to_owned(),
            requires_confirmation: false,
            r#match: SuggestionMatch::default(),
            base_score: 0.70,
            dismissed_count: 0,
        },
    ]
}

fn load_memory(dir: &Path) -> RoutineMemoryFile {
    let path = dir.join("routine_memory.json");
    let Ok(bytes) = fs::read(path) else {
        return RoutineMemoryFile::default();
    };
    serde_json::from_slice(&bytes).unwrap_or_default()
}

fn save_memory(dir: &Path, memory: &RoutineMemoryFile) -> Result<(), String> {
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let target = dir.join("routine_memory.json");
    let temp = dir.join("routine_memory.json.tmp");
    let json_bytes = serde_json::to_vec_pretty(memory).map_err(|e| e.to_string())?;
    fs::write(&temp, json_bytes).map_err(|e| e.to_string())?;
    fs::rename(temp, target).map_err(|e| e.to_string())
}

fn load_cache(dir: &Path) -> SuggestionsCacheFile {
    let path = dir.join("suggestions_cache.json");
    let Ok(bytes) = fs::read(path) else {
        return SuggestionsCacheFile::default();
    };
    serde_json::from_slice(&bytes).unwrap_or_default()
}

fn save_cache(dir: &Path, cache: &SuggestionsCacheFile) -> Result<(), String> {
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let target = dir.join("suggestions_cache.json");
    let temp = dir.join("suggestions_cache.json.tmp");
    let json_bytes = serde_json::to_vec_pretty(cache).map_err(|e| e.to_string())?;
    fs::write(&temp, json_bytes).map_err(|e| e.to_string())?;
    fs::rename(temp, target).map_err(|e| e.to_string())
}

fn credential_target_for(provider: &str) -> Vec<u16> {
    format!("{CREDENTIAL_PREFIX}{provider}")
        .encode_utf16()
        .chain(std::iter::once(0))
        .collect()
}

fn write_provider_secret(provider: &str, secret: &str) -> Result<(), String> {
    let mut target = credential_target_for(provider);
    let mut bytes = secret.as_bytes().to_vec();
    let cred = CREDENTIALW {
        Type: CRED_TYPE_GENERIC,
        TargetName: target.as_mut_ptr(),
        CredentialBlobSize: bytes.len() as u32,
        CredentialBlob: bytes.as_mut_ptr(),
        Persist: CRED_PERSIST_LOCAL_MACHINE,
        ..Default::default()
    };
    if unsafe { CredWriteW(&cred, 0) } == 0 {
        return Err("Não foi possível salvar a chave no cofre do Windows.".into());
    }
    Ok(())
}

fn read_provider_secret(provider: &str) -> Option<String> {
    let mut raw = null_mut();
    let target = credential_target_for(provider);
    if unsafe { CredReadW(target.as_ptr(), CRED_TYPE_GENERIC, 0, &mut raw) } == 0 || raw.is_null() {
        return None;
    }
    // CredReadW mantém o bloco alocado até CredFree; copiamos somente os bytes UTF-8 válidos.
    unsafe {
        let cred = &*raw;
        let result = (!cred.CredentialBlob.is_null() && cred.CredentialBlobSize > 0)
            .then(|| {
                let slice = std::slice::from_raw_parts(
                    cred.CredentialBlob,
                    cred.CredentialBlobSize as usize,
                );
                String::from_utf8(slice.to_vec()).ok()
            })
            .flatten();
        CredFree(raw.cast());
        result
    }
}

fn delete_provider_secret(provider: &str) -> Result<(), String> {
    let target = credential_target_for(provider);
    let ok = unsafe { CredDeleteW(target.as_ptr(), CRED_TYPE_GENERIC, 0) };
    if ok == 0 && read_provider_secret(provider).is_some() {
        return Err("Não foi possível remover a chave do cofre do Windows.".into());
    }
    Ok(())
}

fn provider_statuses() -> Vec<ProviderStatus> {
    vec![
        ProviderStatus {
            provider: "gemini".to_owned(),
            configured: read_provider_secret("gemini").is_some(),
        },
        ProviderStatus {
            provider: "anthropic".to_owned(),
            configured: read_provider_secret("anthropic").is_some(),
        },
        ProviderStatus {
            provider: "openai".to_owned(),
            configured: read_provider_secret("openai").is_some(),
        },
        ProviderStatus {
            provider: "ollama".to_owned(),
            configured: true,
        },
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn redact_secrets_hides_api_keys() {
        let input = "Erro com chave AIzaSyDummyKey123456789012345 e sk-proj-abcdef1234567890";
        let sanitized = redact_secrets(input);
        assert!(!sanitized.contains("AIzaSy"));
        assert!(!sanitized.contains("sk-proj-"));
        assert!(sanitized.contains("[REDACTED]"));
    }

    #[test]
    fn cold_start_ranking_picks_diverse_slots_and_respects_dismissal() {
        let mut candidates = default_cold_start_candidates();
        candidates[0].dismissed_count = 3;
        let ranked = rank_candidates_local(&candidates, &[], "cold_start", "morning", None, 3);
        assert_eq!(ranked.len(), 3);
        assert_ne!(ranked[0].id, "cold-downloads");
    }

    #[test]
    fn mature_ranking_boosts_matching_active_app() {
        let mut candidates = default_cold_start_candidates();
        candidates.push(SuggestionCandidate {
            id: "mat-code".to_owned(),
            mode: "tasks".to_owned(),
            slot_kind: "context".to_owned(),
            title: "Checar git status".to_owned(),
            prompt: "Checar git status".to_owned(),
            icon: "code".to_owned(),
            requires_confirmation: false,
            r#match: SuggestionMatch {
                time_windows: vec!["morning".into()],
                apps: vec!["Code.exe".into()],
                min_confidence: 0.5,
            },
            base_score: 0.72,
            dismissed_count: 0,
        });
        let ranked =
            rank_candidates_local(&candidates, &[], "mature", "morning", Some("Code.exe"), 3);
        assert!(ranked.iter().any(|c| c.id == "mat-code"));
    }
}
