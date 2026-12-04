use std::{
    collections::HashMap,
    io::{self, BufRead, BufReader, Read, Write},
    path::PathBuf,
    process::{Child, ChildStdin, Command, Stdio},
    sync::{Arc, Mutex},
    thread,
    time::Duration,
};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager, State, Wry};

// IDs aceitos no comando de wallpaper, vinculados a recursos empacotados pelo host.
const THEMES: [&str; 9] = [
    "city",
    "scriptorium",
    "forest",
    "harbor",
    "sanctuary",
    "cloister",
    "lagoon",
    "polar-village",
    "natal-em-sao-paulo",
];
const STATUS_EVENT: &str = "wallpaper-status";
const MAX_GROUP_TITLES: usize = 32;

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct GroupTitle {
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
        if state.session.is_some() {
            return Err("host_already_running".into());
        }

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
        if let Err(error) = write_message(
            &mut stdin,
            &json!({
                "v": 1, "id": 1, "command": "start", "themeId": theme, "monitorId": state.monitor_id,
                "intensity": intensity, "clearance": clearance, "reducedMotion": reduced_motion,
                "groupTitles": group_titles,
            }),
        ) {
            terminate(&mut child);
            return Err(error);
        }

        state.generation += 1;
        let generation = state.generation;
        state.session = Some(Session {
            child,
            stdin,
            next_id: 2,
        });
        state.phase = "starting";
        state.code = None;
        state.layer = None;
        state.groups = None;
        state.diagnostics = None;
        state.notify(app);
        drop(state);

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
            fields,
        )
    }

    fn stop(&self, app: &AppHandle) -> Result<(), String> {
        let mut state = self.0.lock().map_err(|_| "host_state_unavailable")?;
        if state.phase == "stopping" {
            return Ok(());
        }
        let Some(session) = state.session.as_mut() else {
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

    fn watch(&self, stdout: impl Read, app: &AppHandle, generation: u64) {
        let mut reader = BufReader::new(stdout);
        loop {
            // Bound the amount read into memory for each JSON Lines message.
            let mut line = Vec::with_capacity(256);
            let read = reader.by_ref().take(4097).read_until(b'\n', &mut line);
            if matches!(read, Ok(0)) {
                break;
            }

            let message = match read {
                Ok(1..=4096) if line.last() == Some(&b'\n') => {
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
        if state.phase == "stopping" && state.code.is_none() {
            state.phase = "idle";
        } else {
            state.phase = "error";
            state.code.get_or_insert_with(|| "host_exited".into());
        }
        state.layer = None;
        state.groups = None;
        state.diagnostics = None;
        state.notify(app);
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

fn validate_group_titles(titles: &mut Vec<GroupTitle>) -> Result<(), String> {
    if titles.len() > MAX_GROUP_TITLES {
        return Err("invalid_group_titles".into());
    }
    for title in titles {
        if !title.x.is_finite()
            || !(0.0..=1.0).contains(&title.x)
            || !title.y.is_finite()
            || !(0.0..=1.0).contains(&title.y)
        {
            return Err("invalid_group_titles".into());
        }
        title.title = title.title.trim().to_owned();
        let length = title.title.encode_utf16().count();
        if length == 0 || length > 32 {
            return Err("invalid_group_titles".into());
        }
    }
    Ok(())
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
fn wallpaper_monitors(app: AppHandle) -> Result<Value, String> {
    let primary = app.primary_monitor().map_err(|_| "monitor_unavailable")?;
    let primary_name = primary.as_ref().and_then(|monitor| monitor.name());
    let mut displays = app.available_monitors().map_err(|_| "monitor_unavailable")?;
    displays.sort_by_key(|monitor| (monitor.name() != primary_name, monitor.position().x, monitor.position().y));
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
    crate::taskbar::install(builder)
        .manage(WallpaperHosts::default())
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
            crate::taskbar::taskbar_settings,
            crate::taskbar::taskbar_layout,
            crate::taskbar::taskbar_action,
            crate::taskbar::taskbar_geometry
        ])
        .on_window_event(|window, event| {
            if window.label() == "main" && matches!(event, tauri::WindowEvent::Destroyed) {
                let hosts = window.state::<WallpaperHosts>();
                if let Ok(hosts) = hosts.0.lock() {
                    for host in hosts.values() {
                        let _ = host.stop(window.app_handle());
                    }
                };
            }
        })
}
