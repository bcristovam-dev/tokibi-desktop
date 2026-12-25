use std::{
    collections::HashMap,
    io::{self, BufRead, BufReader, Read, Write},
    path::PathBuf,
    process::{Child, ChildStdin, Command, Stdio},
    sync::{Arc, Mutex},
    thread,
    time::{Duration, Instant},
};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager, State, Wry};

// IDs aceitos no comando de wallpaper, vinculados a recursos empacotados pelo host.
const THEMES: [&str; 3] = ["lagoon", "polar-village", "natal-em-sao-paulo"];
const STATUS_EVENT: &str = "wallpaper-status";
const GROUP_TITLE_EVENT: &str = "wallpaper-group-title";
const MAX_GROUP_TITLES: usize = 32;
const MAX_HOST_EVENT_BYTES: usize = 16_384;
const RECOVERY_DELAYS: [u64; 4] = [1, 3, 8, 20];

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct GroupTitle {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    id: Option<String>,
    x: f64,
    y: f64,
    title: String,
}

#[derive(Default, Clone)]
struct WallpaperHost(Arc<Mutex<HostState>>);

#[derive(Default)]
struct WallpaperHosts(Mutex<HashMap<String, WallpaperHost>>);

struct Session {
    child: Child,
    stdin: ChildStdin,
    next_id: u64,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct WallpaperDiagnostics {
    width: u32,
    height: u32,
    artwork: ArtworkQuality,
    automatic_paused: bool,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
enum ArtworkQuality {
    Standard,
    Qhd,
    Procedural,
}

struct HostState {
    monitor_id: String,
    session: Option<Session>,
    generation: u64,
    revision: u64,
    phase: &'static str,
    code: Option<String>,
    layer: Option<String>,
    groups: Option<Vec<Value>>,
    diagnostics: Option<WallpaperDiagnostics>,
    // Configuração validada da última ativação, mantida apenas enquanto ela é desejada.
    desired: Option<Value>,
    manually_paused: bool,
    has_played: bool,
    healthy_since: Option<Instant>,
    recovery_attempts: usize,
    monitor_absent_after_error: bool,
}

impl Default for HostState {
    fn default() -> Self {
        Self {
            monitor_id: String::new(),
            session: None,
            generation: 0,
            revision: 0,
            phase: "idle",
            code: None,
            layer: None,
            groups: None,
            diagnostics: None,
            desired: None,
            manually_paused: false,
            has_played: false,
            healthy_since: None,
            recovery_attempts: 0,
            monitor_absent_after_error: false,
        }
    }
}

impl HostState {
    fn snapshot(&self) -> Value {
        json!({
            "monitorId": self.monitor_id, "revision": self.revision, "phase": self.phase, "code": self.code, "layer": self.layer,
            "groups": self.groups, "diagnostics": self.diagnostics,
        })
    }

    fn notify(&mut self, app: &AppHandle) {
        self.revision += 1;
        let _ = app.emit_to("main", STATUS_EVENT, self.snapshot());
    }

    /// Retorna o próximo intervalo de recuperação para uma sessão previamente ativa.
    fn recovery_delay(&self) -> Option<Duration> {
        let recoverable = matches!(self.code.as_deref(),
            Some("desktop_layer_lost" | "desktop_shell_unavailable" | "desktop_layer_unavailable"
                | "desktop_attach_failed" | "desktop_position_failed" | "monitor_unavailable"
                | "renderer_unavailable" | "renderer_timeout" | "renderer_navigation_failed"
                | "host_exited" | "host_start_failed" | "host_protocol_write_failed"));
        RECOVERY_DELAYS.get(self.recovery_attempts).copied()
            .filter(|_| recoverable && self.has_played && self.desired.is_some())
            .map(Duration::from_secs)
    }

    /// Cancela o desejo ativo de wallpaper e invalida recuperações pendentes em estado de erro ou início.
    fn cancel_desired(&mut self) -> bool {
        self.desired = None;
        self.monitor_absent_after_error = false;
        if self.session.is_none() && matches!(self.phase, "starting" | "error") {
            self.generation += 1;
            self.phase = "idle";
            self.code = None;
            return true;
        }
        false
    }
}

impl WallpaperHost {
    fn start(
        &self,
        app: &AppHandle,
        theme: &str,
        intensity: u8,
        clearance: u8,
        reduced_motion: bool,
        mut group_titles: Vec<GroupTitle>,
    ) -> Result<(), String> {
        validate_theme(theme)?;
        validate_intensity(intensity)?;
        validate_clearance(clearance)?;
        validate_group_titles(&mut group_titles)?;
        let mut state = self.0.lock().map_err(|_| "host_state_unavailable")?;
        if state.session.is_some() || state.phase == "starting" {
            return Err("host_already_running".into());
        }

        state.desired = Some(json!({
            "themeId": theme, "monitorId": state.monitor_id, "intensity": intensity,
            "clearance": clearance, "reducedMotion": reduced_motion, "groupTitles": group_titles,
        }));
        state.manually_paused = false;
        state.has_played = false;
        state.healthy_since = None;
        state.recovery_attempts = 0;
        state.monitor_absent_after_error = false;
        let result = self.launch(app, &mut state);
        if result.is_err() {
            state.desired = None;
        }
        result
    }

    /// Abre um novo auxiliar e reaplica a configuração validada para o monitor.
    ///
    /// # Parâmetros
    /// - `app`: acesso aos recursos empacotados e aos eventos da janela principal.
    /// - `state`: estado do monitor, bloqueado pelo chamador durante toda a troca de processo.
    fn launch(&self, app: &AppHandle, state: &mut HostState) -> Result<(), String> {
        let mut request = state.desired.clone().ok_or("host_not_running")?;
        request["v"] = json!(1);
        request["id"] = json!(1);
        request["command"] = json!("start");
        let exe = host_path(app).ok_or("host_executable_not_found")?;
        let mut child = Command::new(exe)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|_| "host_start_failed")?;
        let pipes = (child.stdin.take(), child.stdout.take(), child.stderr.take());
        let (Some(mut stdin), Some(stdout), Some(stderr)) = pipes else {
            terminate(&mut child);
            return Err("host_start_failed".into());
        };
        if let Err(error) = write_message(&mut stdin, &request) {
            terminate(&mut child);
            return Err(error);
        }

        state.generation += 1;
        let generation = state.generation;
        let mut session = Session {
            child,
            stdin,
            next_id: 2,
        };
        if state.manually_paused {
            if let Err(error) = send_to_session(&mut session, "pause", json!({})) {
                terminate(&mut session.child);
                return Err(error);
            }
        }
        state.session = Some(session);
        state.phase = "starting";
        state.code = (state.recovery_attempts > 0).then(|| "host_reconnecting".into());
        state.layer = None;
        state.groups = None;
        state.diagnostics = None;
        state.notify(app);
        let host = self.clone();
        let app_for_reader = app.clone();
        thread::spawn(move || host.watch(stdout, &app_for_reader, generation));
        thread::spawn(move || {
            let _ = io::copy(&mut BufReader::new(stderr), &mut io::sink());
        });
        self.deadline(
            app.clone(),
            generation,
            "starting",
            Duration::from_secs(25),
            Some("renderer_timeout"),
        );
        Ok(())
    }

    fn send(&self, command: &'static str, fields: Value) -> Result<(), String> {
        let mut state = self.0.lock().map_err(|_| "host_state_unavailable")?;
        if !matches!(state.phase, "active" | "paused") {
            return Err("host_not_running".into());
        }
        send_to_session(
            state.session.as_mut().ok_or("host_not_running")?,
            command,
            fields.clone(),
        )?;
        if matches!(command, "pause" | "resume") {
            state.manually_paused = command == "pause";
        } else if let (Some(desired), Some(updated)) = (state.desired.as_mut().and_then(Value::as_object_mut), fields.as_object()) {
            desired.extend(updated.clone());
        }
        Ok(())
    }

    fn stop(&self, app: &AppHandle) -> Result<(), String> {
        let mut state = self.0.lock().map_err(|_| "host_state_unavailable")?;
        if state.phase == "stopping" {
            state.desired = None;
            state.monitor_absent_after_error = false;
            return Ok(());
        }
        let cancelled = state.cancel_desired();
        let Some(session) = state.session.as_mut() else {
            if cancelled {
                state.notify(app);
            }
            return Ok(());
        };
        if send_to_session(session, "shutdown", json!({})).is_err() {
            let _ = session.child.kill();
        }
        state.phase = "stopping";
        state.code = None;
        state.notify(app);
        let generation = state.generation;
        drop(state);
        self.deadline(
            app.clone(),
            generation,
            "stopping",
            Duration::from_secs(3),
            None,
        );
        Ok(())
    }

    fn deadline(
        &self,
        app: AppHandle,
        generation: u64,
        phase: &'static str,
        duration: Duration,
        code: Option<&'static str>,
    ) {
        let host = self.clone();
        thread::spawn(move || {
            thread::sleep(duration);
            let Ok(mut state) = host.0.lock() else { return };
            if state.generation != generation || state.phase != phase {
                return;
            }
            let Some(session) = state.session.as_mut() else {
                return;
            };
            let _ = session.child.kill();
            if let Some(code) = code {
                state.code = Some(code.into());
                state.phase = "stopping";
                state.notify(&app);
            }
        });
    }

    /// Acompanha os eventos do auxiliar e decide a recuperação somente depois de recolher o processo anterior.
    ///
    /// # Parâmetros
    /// - `stdout`: canal exclusivo de eventos JSON do auxiliar.
    /// - `app`: janela que recebe o estado da sessão.
    /// - `generation`: geração do auxiliar para descartar eventos de sessões substituídas.
    fn watch(&self, stdout: impl Read, app: &AppHandle, generation: u64) {
        let mut reader = BufReader::new(stdout);
        // Lê até EOF, erro de protocolo ou substituição desta sessão.
        loop {
            // Bound the amount read into memory for each JSON Lines message.
            let mut line = Vec::with_capacity(256);
            let read = reader.by_ref().take((MAX_HOST_EVENT_BYTES + 1) as u64).read_until(b'\n', &mut line);
            if matches!(read, Ok(0)) {
                break;
            }

            let message = match read {
                Ok(size) if size <= MAX_HOST_EVENT_BYTES && line.last() == Some(&b'\n') => {
                    serde_json::from_slice::<Value>(&line).ok()
                }
                _ => None,
            };
            let Ok(mut state) = self.0.lock() else { return };
            if state.generation != generation {
                return;
            }
            let Some(event) = message.filter(|event| event["v"].as_u64() == Some(1)) else {
                state.code = Some("host_protocol_error".into());
                break;
            };
            if self.consume_event(&mut state, app, generation, &event) {
                break;
            }
        }

        let Ok(mut state) = self.0.lock() else { return };
        if state.generation != generation {
            return;
        }
        if let Some(mut session) = state.session.take() {
            terminate(&mut session.child);
        }
        if state.healthy_since.take().is_some_and(|started| started.elapsed() >= Duration::from_secs(60)) {
            state.recovery_attempts = 0;
        }
        state.layer = None;
        state.groups = None;
        state.diagnostics = None;
        if state.desired.is_none() {
            state.phase = "idle";
            state.code = None;
        } else {
            state.phase = "error";
            if state.code.as_deref().is_none_or(|code| code == "host_reconnecting") {
                state.code = Some("host_exited".into());
            }
            if self.schedule_recovery(app, &mut state) {
                return;
            }
            if state.code.as_deref() == Some("monitor_unavailable") && state.has_played && state.desired.is_some() {
                self.watch_monitor_return(app, &mut state);
            }
        }
        state.notify(app);
    }

    /// Reativa o host se o monitor ficou ausente após `monitor_unavailable` e voltou a ficar disponível.
    ///
    /// # Parâmetros
    /// - `app`: acesso aos recursos e eventos da janela principal.
    /// - `state`: estado do monitor bloqueado pelo chamador.
    /// - `present`: indica se o monitor existe atualmente na lista do sistema.
    ///
    /// # Retorno
    /// `true` quando a espera por retorno foi encerrada (por retorno ou cancelamento) e não precisa continuar.
    fn reconcile_monitor_return(&self, app: &AppHandle, state: &mut HostState, present: bool) -> bool {
        if state.phase != "error"
            || state.session.is_some()
            || state.desired.is_none()
            || state.code.as_deref() != Some("monitor_unavailable")
        {
            return true;
        }
        if !present {
            state.monitor_absent_after_error = true;
            return false;
        }
        if !state.monitor_absent_after_error {
            return false;
        }
        state.monitor_absent_after_error = false;
        state.recovery_attempts = 0;
        if let Err(error) = self.launch(app, state) {
            state.phase = "error";
            state.code = Some(error);
            if !self.schedule_recovery(app, state) {
                state.notify(app);
            }
        }
        true
    }

    /// Observa o retorno de um monitor que adormeceu ou foi desconectado além da janela inicial de retentativas.
    ///
    /// # Parâmetros
    /// - `app`: acesso à enumeração de monitores do Tauri e aos eventos da janela principal.
    /// - `state`: estado do monitor bloqueado pelo chamador após esgotar as tentativas imediatas.
    fn watch_monitor_return(&self, app: &AppHandle, state: &mut HostState) {
        let generation = state.generation;
        let monitor_id = state.monitor_id.clone();
        let host = self.clone();
        let app = app.clone();
        thread::spawn(move || {
            // Verifica periodicamente se o monitor ausente voltou a aparecer, encerrando se a sessão for cancelada ou substituída.
            loop {
                thread::sleep(Duration::from_secs(5));
                let present = app
                    .available_monitors()
                    .map(|displays| displays.iter().any(|monitor| monitor.name().is_some_and(|name| *name == monitor_id)))
                    .unwrap_or(false);
                let Ok(mut state) = host.0.lock() else { return };
                if state.generation != generation || host.reconcile_monitor_return(&app, &mut state, present) {
                    return;
                }
            }
        });
    }

    /// Agenda uma tentativa limitada para falhas transitórias depois da primeira ativação bem-sucedida.
    ///
    /// # Parâmetros
    /// - `app`: acesso aos recursos locais e aos eventos de estado.
    /// - `state`: estado do mesmo monitor, bloqueado pelo chamador.
    fn schedule_recovery(&self, app: &AppHandle, state: &mut HostState) -> bool {
        let Some(delay) = state.recovery_delay() else { return false };
        state.recovery_attempts += 1;
        state.phase = "starting";
        state.code = Some("host_reconnecting".into());
        state.notify(app);
        let generation = state.generation;
        let host = self.clone();
        let app = app.clone();
        thread::spawn(move || {
            thread::sleep(delay);
            let Ok(mut state) = host.0.lock() else { return };
            if state.generation != generation || state.phase != "starting" || state.desired.is_none() {
                return;
            }
            if let Err(error) = host.launch(&app, &mut state) {
                state.phase = "error";
                state.code = Some(error);
                if !host.schedule_recovery(&app, &mut state) {
                    if state.code.as_deref() == Some("monitor_unavailable") && state.has_played && state.desired.is_some() {
                        host.watch_monitor_return(&app, &mut state);
                    }
                    state.notify(&app);
                }
            }
        });
        true
    }

    fn consume_event(
        &self,
        state: &mut HostState,
        app: &AppHandle,
        generation: u64,
        event: &Value,
    ) -> bool {
        match event["type"].as_str() {
            Some("hostReady" | "ack") => {}
            Some("desktopLayout") => {
                if !matches!(state.phase, "active" | "paused") {
                    return false;
                }
                let Some(groups) = parse_desktop_groups(&event["groups"]) else {
                    return false;
                };
                if state.groups.as_ref() != Some(&groups) {
                    state.groups = Some(groups);
                    state.notify(app);
                }
            }
            Some("groupTitle") => {
                if !matches!(state.phase, "active" | "paused") {
                    return false;
                }
                // Quem guarda os nomes é a janela principal; o Core só entrega a mudança já conferida.
                if let Some(mut change) = parse_group_title(event) {
                    change["monitorId"] = json!(state.monitor_id);
                    let _ = app.emit_to("main", GROUP_TITLE_EVENT, change);
                }
            }
            Some("wallpaperState") => {
                let reported = event["state"].as_str();
                if reported == Some("stopped") {
                    // Keep stopping until EOF ensures the process has actually exited.
                    return false;
                }
                if state.phase == "stopping" {
                    return false;
                }
                let layer = match event["layer"].as_str() {
                    Some("progman") => "progman",
                    Some("workerw") => "workerw",
                    _ => {
                        state.code = Some("host_protocol_error".into());
                        return true;
                    }
                };
                state.phase = match reported {
                    Some("active") => "active",
                    Some("paused") if state.phase != "starting" => "paused",
                    _ => {
                        state.code = Some("host_protocol_error".into());
                        return true;
                    }
                };
                state.has_played = true;
                state.healthy_since.get_or_insert_with(Instant::now);
                state.layer = Some(layer.into());
                state.diagnostics = serde_json::from_value::<WallpaperDiagnostics>(event["diagnostics"].clone())
                    .ok()
                    .filter(|display| display.width > 0 && display.height > 0);
                state.code = None;
                state.notify(app);
            }
            Some("error") => {
                state.code = Some(
                    event["code"]
                        .as_str()
                        .filter(|code| {
                            code.len() <= 64
                                && code
                                    .bytes()
                                    .all(|byte| byte.is_ascii_lowercase() || byte == b'_')
                        })
                        .unwrap_or("host_protocol_error")
                        .to_owned(),
                );
                if state.phase == "starting" || event["id"].as_u64() == Some(0) {
                    state.phase = "stopping";
                    self.deadline(
                        app.clone(),
                        generation,
                        "stopping",
                        Duration::from_secs(3),
                        None,
                    );
                }
                state.notify(app);
            }
            _ => {
                state.code = Some("host_protocol_error".into());
                return true;
            }
        }
        false
    }
}

#[cfg(test)]
mod recovery_tests {
    use super::*;

    /// O nome vindo da área de trabalho só passa com chave, posição e tamanho válidos.
    #[test]
    fn group_titles_from_the_desktop_are_checked() {
        let id = format!("m-{}", "a1".repeat(16));
        let old = format!("m-{}", "b2".repeat(16));
        let named = parse_group_title(&json!({ "id": id, "x": 0.5, "y": 0.25, "title": " Trabalho " })).unwrap();
        assert_eq!(named["title"], "Trabalho");
        assert_eq!(named["from"], Value::Null);
        let moved = parse_group_title(&json!({ "id": id, "x": 0.5, "y": 0.25, "title": "Jogos", "from": old })).unwrap();
        assert_eq!(moved["from"], json!(old));
        assert!(parse_group_title(&json!({ "id": id, "x": 0, "y": 1, "title": "" })).is_some());
        for wrong in [
            json!({ "id": "m-XYZ", "x": 0.5, "y": 0.5, "title": "A" }),
            json!({ "id": id, "x": 1.5, "y": 0.5, "title": "A" }),
            json!({ "id": id, "x": 0.5, "y": 0.5, "title": "A".repeat(33) }),
            json!({ "id": id, "x": 0.5, "y": 0.5, "title": "A", "from": "outro" }),
            json!({ "id": id, "x": 0.5, "y": 0.5, "title": "", "from": old }),
            json!({ "id": id, "x": 0.5, "y": 0.5 }),
        ] {
            assert!(parse_group_title(&wrong).is_none(), "{wrong}");
        }
    }

    /// Garante que uma perda da camada reaparece com retentativas limitadas e que Desativar as cancela.
    #[test]
    fn recovers_only_while_the_wallpaper_is_desired() {
        let mut state = HostState {
            desired: Some(json!({ "themeId": "lagoon" })),
            code: Some("desktop_layer_lost".into()),
            ..HostState::default()
        };
        assert_eq!(state.recovery_delay(), None);
        state.has_played = true;
        assert_eq!(state.recovery_delay(), Some(Duration::from_secs(1)));
        state.recovery_attempts = 3;
        assert_eq!(state.recovery_delay(), Some(Duration::from_secs(20)));
        state.recovery_attempts = 4;
        assert_eq!(state.recovery_delay(), None);
        state.recovery_attempts = 1;
        state.desired = None;
        assert_eq!(state.recovery_delay(), None);
    }

    /// Uma resposta incompatível no canal não inicia um ciclo de reabertura do mesmo auxiliar.
    #[test]
    fn protocol_errors_do_not_restart_the_host() {
        let state = HostState {
            desired: Some(json!({ "themeId": "lagoon" })),
            code: Some("host_protocol_error".into()),
            has_played: true,
            ..HostState::default()
        };
        assert_eq!(state.recovery_delay(), None);
    }

    /// Garante que Desativar sobre uma sessão já em erro zera o desejo e invalida a geração pendente.
    #[test]
    fn stop_from_error_clears_desired_and_advances_generation() {
        let mut state = HostState {
            generation: 2,
            phase: "error",
            code: Some("monitor_unavailable".into()),
            desired: Some(json!({ "themeId": "lagoon" })),
            monitor_absent_after_error: true,
            ..HostState::default()
        };
        assert!(state.cancel_desired());
        assert_eq!(state.generation, 3);
        assert_eq!(state.phase, "idle");
        assert_eq!(state.code, None);
        assert!(!state.monitor_absent_after_error);
        assert_eq!(state.recovery_delay(), None);
    }
}

fn host_path(app: &AppHandle) -> Option<PathBuf> {
    let bundled = app.path().resource_dir().ok().map(|dir| {
        dir.join("TokibiWallpaperHost")
            .join("TokibiWallpaperHost.exe")
    });
    let debug = cfg!(debug_assertions).then(|| PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../platform/windows/TokibiWallpaperHost/bin/Debug/net10.0-windows/TokibiWallpaperHost.exe"));
    [bundled, debug]
        .into_iter()
        .flatten()
        .find(|path| path.is_file())
}

fn validate_theme(theme: &str) -> Result<(), String> {
    THEMES
        .contains(&theme)
        .then_some(())
        .ok_or_else(|| "invalid_theme".into())
}

fn validate_intensity(intensity: u8) -> Result<(), String> {
    (30..=100)
        .contains(&intensity)
        .then_some(())
        .ok_or_else(|| "invalid_intensity".into())
}

fn validate_clearance(clearance: u8) -> Result<(), String> {
    (8..=40)
        .contains(&clearance)
        .then_some(())
        .ok_or_else(|| "invalid_clearance".into())
}

/// Valida chaves e títulos antes de enviá-los ao host do Explorer.
///
/// # Parâmetros
/// - `titles`: títulos locais recebidos da interface, com espaços externos removidos no lugar.
fn validate_group_titles(titles: &mut Vec<GroupTitle>) -> Result<(), String> {
    if titles.len() > MAX_GROUP_TITLES {
        return Err("invalid_group_titles".into());
    }
    let mut used = std::collections::HashSet::new();
    // Valida os títulos enviados e rejeita chaves duplicadas no mesmo conjunto.
    for title in titles {
        if !title.x.is_finite()
            || !(0.0..=1.0).contains(&title.x)
            || !title.y.is_finite()
            || !(0.0..=1.0).contains(&title.y)
        {
            return Err("invalid_group_titles".into());
        }
        if let Some(id) = title.id.as_deref() {
            if !is_group_identity(id) || !used.insert(id) {
                return Err("invalid_group_titles".into());
            }
        }
        title.title = title.title.trim().to_owned();
        let length = title.title.encode_utf16().count();
        if length == 0 || length > 32 {
            return Err("invalid_group_titles".into());
        }
    }
    Ok(())
}

/// Confere a chave de composição de um grupo: `m-` seguido de 32 dígitos hexadecimais minúsculos.
///
/// # Parâmetros
/// - `id`: chave recebida da interface ou do host.
fn is_group_identity(id: &str) -> bool {
    id.len() == 34
        && id.starts_with("m-")
        && id.as_bytes()[2..].iter().all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(byte))
}

/// Confere o nome dado a um grupo na própria área de trabalho.
///
/// # Parâmetros
/// - `event`: evento do host com a chave, a posição, o nome (vazio remove) e, quando o nome apenas
///   acompanhou o grupo, a chave da composição anterior em `from`.
fn parse_group_title(event: &Value) -> Option<Value> {
    let id = event["id"].as_str().filter(|id| is_group_identity(id))?;
    let unit = |key: &str| event[key].as_f64().filter(|value| (0.0..=1.0).contains(value));
    let (x, y) = (unit("x")?, unit("y")?);
    let title = event["title"].as_str()?.trim();
    if title.encode_utf16().count() > 32 {
        return None;
    }
    let from = match &event["from"] {
        Value::Null => None,
        previous => Some(previous.as_str().filter(|id| is_group_identity(id))?),
    };
    if from.is_some() && title.is_empty() {
        return None;
    }
    Some(json!({ "id": id, "x": x, "y": y, "title": title, "from": from }))
}

fn parse_desktop_groups(value: &Value) -> Option<Vec<Value>> {
    let groups = value.as_array()?;
    if groups.len() > MAX_GROUP_TITLES {
        return None;
    }
    groups
        .iter()
        .map(|group| {
            let id = group["id"].as_str()?;
            let x = group["x"].as_f64()?;
            let y = group["y"].as_f64()?;
            let count = group["count"].as_u64()?;
            (id.len() <= 64
                && !id.is_empty()
                && x.is_finite()
                && (0.0..=1.0).contains(&x)
                && y.is_finite()
                && (0.0..=1.0).contains(&y)
                && (2..=512).contains(&count))
            .then(|| json!({ "id": id, "x": x, "y": y, "count": count }))
        })
        .collect()
}

fn terminate(child: &mut Child) {
    if !matches!(child.try_wait(), Ok(Some(_))) {
        let _ = child.kill();
        let _ = child.wait();
    }
}

fn write_message(stdin: &mut ChildStdin, message: &Value) -> Result<(), String> {
    let mut bytes = serde_json::to_vec(message).map_err(|_| "host_protocol_write_failed")?;
    bytes.push(b'\n');
    stdin
        .write_all(&bytes)
        .map_err(|_| "host_protocol_write_failed".into())
}

fn send_to_session(
    session: &mut Session,
    command: &'static str,
    fields: Value,
) -> Result<(), String> {
    let id = session.next_id;
    session.next_id += 1;
    let mut request = json!({ "v": 1, "id": id, "command": command });
    if let Some(fields) = fields.as_object() {
        request.as_object_mut().unwrap().extend(fields.clone());
    }
    write_message(&mut session.stdin, &request)
}

impl WallpaperHosts {
    fn for_monitor(&self, app: &AppHandle, id: &str) -> Result<WallpaperHost, String> {
        let displays = app.available_monitors().map_err(|_| "monitor_unavailable")?;
        if !displays.iter().any(|monitor| monitor.name().is_some_and(|name| name == id)) {
            return Err("monitor_unavailable".into());
        }
        let mut hosts = self.0.lock().map_err(|_| "host_state_unavailable")?;
        let host = hosts.entry(id.into()).or_insert_with(|| {
            WallpaperHost(Arc::new(Mutex::new(HostState {
                monitor_id: id.into(),
                ..HostState::default()
            })))
        });
        Ok(host.clone())
    }
}

#[tauri::command]
fn wallpaper_monitors(app: AppHandle, hosts: State<'_, WallpaperHosts>) -> Result<Value, String> {
    let primary = app.primary_monitor().map_err(|_| "monitor_unavailable")?;
    let primary_name = primary.as_ref().and_then(|monitor| monitor.name());
    let mut displays = app.available_monitors().map_err(|_| "monitor_unavailable")?;
    displays.sort_by_key(|monitor| (monitor.name() != primary_name, monitor.position().x, monitor.position().y));
    let present_ids: std::collections::HashSet<&str> = displays
        .iter()
        .filter_map(|monitor| monitor.name().map(String::as_str))
        .collect();
    if let Ok(tracked) = hosts.0.lock() {
        // Reativa imediatamente monitores que voltaram após ausência em erro por suspensão ou desconexão.
        for (id, host) in tracked.iter() {
            if let Ok(mut state) = host.0.lock() {
                let _ = host.reconcile_monitor_return(&app, &mut state, present_ids.contains(id.as_str()));
            }
        }
    }
    let monitors: Vec<Value> = displays.iter().filter_map(|monitor| {
        let id = monitor.name()?;
        Some(json!({
            "id": id, "primary": Some(id) == primary_name,
            "width": monitor.size().width, "height": monitor.size().height,
        }))
    }).collect();
    Ok(json!({ "monitors": monitors, "available": host_path(&app).is_some() }))
}

#[tauri::command]
fn wallpaper_status(app: AppHandle, hosts: State<'_, WallpaperHosts>, monitor_id: String) -> Result<Value, String> {
    let host = hosts.for_monitor(&app, &monitor_id)?;
    let state = host.0.lock().map_err(|_| "host_state_unavailable")?;
    let mut info = state.snapshot();
    info["available"] = json!(host_path(&app).is_some());
    Ok(info)
}

#[tauri::command]
fn wallpaper_start(
    app: AppHandle,
    hosts: State<'_, WallpaperHosts>, monitor_id: String,
    theme_id: String,
    intensity: u8,
    clearance: u8,
    reduced_motion: bool,
    group_titles: Vec<GroupTitle>,
) -> Result<(), String> {
    hosts.for_monitor(&app, &monitor_id)?.start(
        &app,
        &theme_id,
        intensity,
        clearance,
        reduced_motion,
        group_titles,
    )
}

#[tauri::command]
fn wallpaper_set_group_titles(
    app: AppHandle,
    hosts: State<'_, WallpaperHosts>, monitor_id: String,
    mut group_titles: Vec<GroupTitle>,
) -> Result<(), String> {
    validate_group_titles(&mut group_titles)?;
    hosts.for_monitor(&app, &monitor_id)?.send("setGroupTitles", json!({ "groupTitles": group_titles }))
}

#[tauri::command]
fn wallpaper_stop(app: AppHandle, hosts: State<'_, WallpaperHosts>, monitor_id: String) -> Result<(), String> {
    hosts.for_monitor(&app, &monitor_id)?.stop(&app)
}

#[tauri::command]
fn wallpaper_pause(app: AppHandle, hosts: State<'_, WallpaperHosts>, monitor_id: String, paused: bool) -> Result<(), String> {
    hosts.for_monitor(&app, &monitor_id)?.send(if paused { "pause" } else { "resume" }, json!({}))
}

#[tauri::command]
fn wallpaper_set_theme(app: AppHandle, hosts: State<'_, WallpaperHosts>, monitor_id: String, theme_id: String) -> Result<(), String> {
    validate_theme(&theme_id)?;
    hosts.for_monitor(&app, &monitor_id)?.send("setTheme", json!({ "themeId": theme_id }))
}

#[tauri::command]
fn wallpaper_set_intensity(app: AppHandle, hosts: State<'_, WallpaperHosts>, monitor_id: String, intensity: u8) -> Result<(), String> {
    validate_intensity(intensity)?;
    hosts.for_monitor(&app, &monitor_id)?.send("setIntensity", json!({ "intensity": intensity }))
}

#[tauri::command]
fn wallpaper_set_clearance(app: AppHandle, hosts: State<'_, WallpaperHosts>, monitor_id: String, clearance: u8) -> Result<(), String> {
    validate_clearance(clearance)?;
    hosts.for_monitor(&app, &monitor_id)?.send("setClearance", json!({ "clearance": clearance }))
}

#[tauri::command]
fn wallpaper_set_motion(
    app: AppHandle,
    hosts: State<'_, WallpaperHosts>, monitor_id: String,
    reduced_motion: bool,
) -> Result<(), String> {
    hosts.for_monitor(&app, &monitor_id)?.send(
        "setReducedMotion",
        json!({ "reducedMotion": reduced_motion }),
    )
}

pub fn install(builder: tauri::Builder<Wry>) -> tauri::Builder<Wry> {
    crate::desktop_area::install(crate::taskbar::install(builder))
        .manage(WallpaperHosts::default())
        .manage(crate::top_notch::TopNotchState::default())
        .manage(crate::top_notch::NotchPreviewActive::default())
        .invoke_handler(tauri::generate_handler![
            wallpaper_monitors,
            wallpaper_status,
            wallpaper_start,
            wallpaper_stop,
            wallpaper_pause,
            wallpaper_set_theme,
            wallpaper_set_intensity,
            wallpaper_set_clearance,
            wallpaper_set_motion,
            wallpaper_set_group_titles,
            crate::taskbar::taskbar_set,
            crate::taskbar::taskbar_status,
            crate::taskbar::taskbar_windows_preferences_command,
            crate::taskbar::taskbar_settings,
            crate::taskbar::taskbar_layout,
            crate::taskbar::taskbar_notch_bounds,
            crate::taskbar::taskbar_action,
            crate::taskbar::taskbar_widgets_move,
            crate::taskbar::taskbar_geometry,
            crate::desktop_area::desktop_area_monitors,
            crate::desktop_area::desktop_area_set,
            crate::desktop_area::desktop_area_settings,
            crate::desktop_area::desktop_area_layout,
            crate::desktop_area::desktop_area_move,
            crate::desktop_area::desktop_area_carry,
            crate::desktop_area::desktop_edit_open,
            crate::desktop_area::desktop_edit_state,
            crate::desktop_area::desktop_edit_commit,
            crate::desktop_area::desktop_edit_close,
            crate::desktop_area::desktop_edit_options,
            crate::desktop_area::desktop_options_request,
            crate::desktop_area::desktop_options_prepare,
            crate::desktop_area::taskbar_options_request,
            crate::desktop_area::desktop_options_ready,
            crate::desktop_area::desktop_options_update,
            crate::desktop_area::desktop_options_state,
            crate::desktop_area::desktop_options_commit,
            crate::desktop_area::desktop_options_close,
            crate::top_notch::top_notch_set,
            crate::top_notch::top_notch_preview_active,
            crate::top_notch::top_notch_browser_pair,
            crate::top_notch::top_notch_browser_pair_window,
            crate::top_notch::top_notch_browser_pair_decision,
            crate::top_notch::top_notch_browser_status,
            crate::top_notch::top_notch_browser_setup,
            crate::top_notch::top_notch_settings,
            crate::top_notch::top_notch_layout,
            crate::top_notch::notch_card_options,
            crate::top_notch::top_notch_weather,
            crate::top_notch::top_notch_widget_metrics,
            crate::top_notch::top_notch_widget_glance,
            crate::top_notch::widget_run_shortcut,
            crate::top_notch::widget_open_folder,
            crate::top_notch::top_notch_widget_recent,
            crate::top_notch::widget_open_recent,
            crate::top_notch::widget_copy_emoji,
            crate::top_notch::top_notch_widget_shots,
            crate::top_notch::widget_open_shot,
            crate::top_notch::widget_start_capture,
            crate::top_notch::widget_open_shelf,
            crate::widget_paths::widget_paths_pick,
            crate::widget_paths::widget_paths_remove,
            crate::top_notch::widget_keyboard_lock,
            crate::top_notch::widget_pick_color,
            crate::top_notch::widget_copy_color,
            crate::top_notch::widget_clipboard_state,
            crate::top_notch::top_notch_widget_contrib,
            crate::top_notch::widget_currency_rates,
            crate::top_notch::top_notch_widget_agenda,
            crate::top_notch::widget_open_event,
            crate::top_notch::widget_clipboard_paste,
            crate::top_notch::widget_clipboard_control,
            crate::top_notch::top_notch_media_control,
            crate::top_notch::top_notch_media_snapshot,
            crate::top_notch::top_notch_agent_focus,
            crate::agent::agent_memory_list,
            crate::agent::agent_memory_upsert,
            crate::agent::agent_memory_delete,
            crate::agent::agent_learning_config_set,
            crate::agent::agent_set_api_key,
            crate::agent::agent_provider_status,
            crate::agent::agent_hooks_status,
            crate::agent::agent_hook_login,
            crate::agent::agent_hook_install_and_login,
            crate::agent::agent_host_status,
            crate::agent::agent_suggestions,
            crate::agent::agent_suggestion_feedback,
            crate::agent::agent_pinned_list,
            crate::agent::agent_pinned_upsert,
            crate::agent::agent_pinned_delete,
            crate::agent::agent_run,
            crate::agent::agent_cancel,
            crate::agent::agent_confirm_step,
            crate::agent::agent_open_routines,
            crate::weather_engine::get_weather_state,
            crate::weather_engine::refresh_weather,
            crate::weather_engine::search_weather_cities,
            crate::weather_engine::set_weather_location,
            crate::weather_engine::set_weather_preferences,
            crate::gadgets_hub_engine::get_gadgets_hub_state,
            crate::gadgets_hub_engine::add_gadgets_pc_script,
            crate::gadgets_hub_engine::add_gadgets_pc_snippet,
            crate::gadgets_hub_engine::remove_gadgets_pc_item,
            crate::gadgets_hub_engine::list_gadgets_pc_services,
            crate::gadgets_hub_engine::set_gadgets_obs_connection,
            crate::gadgets_hub_engine::add_gadgets_calendar,
            crate::gadgets_hub_engine::remove_gadgets_calendar,
            crate::gadgets_hub_engine::get_gadgets_calendar_accounts,
            crate::gadgets_hub_engine::connect_gadgets_calendar_account,
            crate::gadgets_hub_engine::set_gadgets_calendar_account,
            crate::gadgets_hub_engine::set_gadgets_discord_connection,
            crate::gadgets_hub_engine::list_gadgets_workflows,
            crate::gadgets_hub_engine::set_gadgets_ha_connection,
            crate::gadgets_hub_engine::list_gadgets_ha_entities,
            crate::gadgets_hub_engine::add_gadgets_camera,
            crate::gadgets_hub_engine::remove_gadgets_camera,
            crate::gadgets_hub_engine::list_gadgets_midi_outputs,
            crate::gadgets_hub_engine::get_gadgets_connections,
            crate::gadgets_hub_engine::test_gadgets_connection,
            crate::gadgets_hub_engine::connect_gadgets_spotify,
            crate::gadgets_hub_engine::connect_gadgets_plex,
            crate::gadgets_hub_engine::set_gadgets_steam_connection,
            crate::gadgets_hub_engine::get_gadgets_card_image,
            crate::gadgets_hub_engine::pick_gadgets_photo_folder,
            crate::gadgets_hub_engine::pick_gadgets_sounds,
            crate::source_search::search_gadgets_radio,
            crate::source_search::find_gadgets_feeds,
            crate::gadgets_hub_engine::test_gadgets_sound,
            crate::gadgets_hub_engine::get_deck_agents,
            crate::gadgets_hub_engine::set_openbot_adapter,
            crate::gadgets_hub_engine::get_openbot_hooks_status,
            crate::gadgets_hub_engine::preview_openbot_hooks_install,
            crate::gadgets_hub_engine::install_openbot_hooks,
            crate::gadgets_hub_engine::uninstall_openbot_hooks,
            crate::gadgets_hub_engine::get_openbot_codex_hooks_status,
            crate::gadgets_hub_engine::preview_openbot_codex_hooks_install,
            crate::gadgets_hub_engine::install_openbot_codex_hooks,
            crate::gadgets_hub_engine::uninstall_openbot_codex_hooks,
            crate::gadgets_hub_engine::set_openbot_agents_root,
            crate::gadgets_hub_engine::deck_pet_exchange,
            crate::gadgets_hub_engine::get_gadgets_media_playback_state,
            crate::gadgets_hub_engine::save_gadgets_hub_config,
            crate::gadgets_hub_engine::reset_gadgets_hub_config,
            crate::gadgets_hub_engine::apply_gadgets_hub_json,
            crate::gadgets_hub_engine::test_gadgets_shortcut,
            crate::gadgets_hub_engine::test_gadgets_rule,
            crate::gadgets_hub_engine::toggle_gadgets_rules_pause,
            crate::gadgets_hub_engine::rotate_gadgets_webhook_token,
            crate::gadgets_hub_engine::issue_gadgets_qr_pairing_ticket,
            crate::gadgets_hub_engine::push_gadgets_webhook_test,
            crate::gadgets_hub_engine::copy_gadgets_webhook_token,
            crate::gadgets_hub_engine::delete_gadgets_webhook_value,
            crate::gadgets_hub_engine::set_gadgets_webhook_lan,
            crate::gadgets_hub_engine::set_gadgets_active_page,
            crate::gadgets_hub_engine::set_gadgets_telemetry_streaming,
            crate::gadgets_hub_engine::set_gadgets_audio_control,
            crate::gadgets_hub_engine::control_gadgets_media,
            crate::gadgets_hub_engine::trigger_gadgets_companion_interact,
            crate::gadgets_hub_engine::set_gadgets_display_brightness,
            crate::gadgets_hub_engine::set_gadgets_power_plan,
            crate::gadgets_hub_engine::execute_gadgets_deck_command,
            crate::gadgets_hub_engine::apply_gadgets_panel_widget,
            crate::gadgets_hub_engine::panel_routines,
            crate::gadgets_hub_engine::probe_gadgets_device_bridges,
            crate::gadgets_hub_engine::sync_gadgets_adb_device,
            crate::gadgets_hub_engine::install_gadgets_android_apk,
            crate::gadgets_hub_engine::install_adb_platform_tools,
            crate::gadgets_hub_engine::probe_gadgets_widget_dependencies,
            crate::gadgets_hub_engine::install_gadgets_widget_dependency,
            crate::gadgets_hub_engine::open_gadgets_dependency_url,
            crate::gadgets_hub_engine::launch_gadgets_steam_game,
            crate::gadgets_hub_engine::set_gadgets_board_zones,
            crate::gadgets_hub_engine::push_gadgets_esp32_frame,
            crate::gadgets_hub_engine::refresh_gadgets_ai_telemetry,
            crate::gadgets_hub_engine::preview_gadgets_ai_hook_install,
            crate::gadgets_hub_engine::install_gadgets_ai_hooks,
            crate::gadgets_hub_engine::uninstall_gadgets_ai_hooks,
            crate::widget_setup::widget_setup_start,
            crate::widget_setup::widget_setup_state,
            crate::widget_setup::widget_setup_cancel,
            crate::widget_setup::widget_app_choices,
            crate::performance_observability::runtime_performance_snapshot
        ])
        .on_window_event(|window, event| {
            if window.label() == "main" && matches!(event, tauri::WindowEvent::Destroyed) {
                let hosts = window.state::<WallpaperHosts>();
                if let Ok(hosts) = hosts.0.lock() {
                    for host in hosts.values() {
                        let _ = host.stop(window.app_handle());
                    }
                };
                let agent = window.state::<crate::agent::AgentState>();
                crate::agent::shutdown(&agent);
                if let Some(gadgets) =
                    window.try_state::<crate::gadgets_hub_engine::GadgetsHubRuntimeManager>()
                {
                    gadgets.shutdown();
                }
            }
        })
}
