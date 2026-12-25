//! Coletor nativo Windows de sessão de jogo e biblioteca local da Steam via Registro e manifestos `.acf`/`.vdf`.
//!
//! Opera 100% localmente sem chave da Steam Web API nem invocação de shell:
//! lê `HKCU\Software\Valve\Steam` (`RunningAppID` e `SteamPath`), varre `libraryfolders.vdf`,
//! `appmanifest_<AppID>.acf` e `localconfig.vdf` sob limites rígidos de bytes e reaproveita
//! o cache de capas em `appcache/librarycache/<AppID>/` reamostrado para `<= 16 KiB`.

use crate::gadgets_compat::current_unix_epoch_seconds;
use crate::gadgets_media_smtc::transcode_image_bytes_to_jpeg_data_url;
use std::collections::{BTreeSet, HashMap};
use std::fs::{self, File};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tokibi_contracts::gadgets_hub::{
    GadgetsSteamActiveGameV1, GadgetsSteamGameItemV1, GadgetsSteamRuntimeV1,
};
use tokibi_core::gadgets_hub::{
    parse_steam_appmanifest_acf, parse_steam_library_paths, parse_steam_localconfig_playtimes,
    sanitize_plain_text, ParsedSteamAppManifest,
};

#[cfg(windows)]
use windows::core::PCWSTR;
#[cfg(windows)]
use windows::Win32::System::Registry::{
    RegCloseKey, RegOpenKeyExW, RegQueryValueExW, HKEY, HKEY_CURRENT_USER, KEY_READ, REG_DWORD,
    REG_SZ, REG_VALUE_TYPE,
};
#[cfg(windows)]
use windows::Win32::UI::Shell::ShellExecuteW;
#[cfg(windows)]
use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

/// Intervalo mínimo para reavaliar o Registro `RunningAppID` (`2 s`).
const STEAM_RUNNING_PROBE_TTL: Duration = Duration::from_secs(2);
/// Intervalo mínimo para reescanear bibliotecas `.acf`/`.vdf` em disco (`60 s`).
const STEAM_LIBRARY_SCAN_TTL: Duration = Duration::from_secs(60);
/// Limite de bytes ao ler `libraryfolders.vdf` (`512 KiB`).
const MAX_LIBRARY_VDF_BYTES: usize = 512 * 1024;
/// Limite de bytes ao ler cada `appmanifest_*.acf` (`128 KiB`).
const MAX_APPMANIFEST_BYTES: usize = 128 * 1024;
/// Limite de bytes ao ler `localconfig.vdf` para tempos totais de jogo (`8 MiB`).
const MAX_LOCALCONFIG_BYTES: usize = 8 * 1024 * 1024;
/// Limite máximo de arquivos `.acf` analisados por varredura de biblioteca.
const MAX_MANIFEST_FILES: usize = 512;
/// Quantidade máxima de jogos recentes mantidos no snapshot compartilhado.
const MAX_RECENT_STEAM_GAMES: usize = 12;

/// Guarda RAII para garantir fechamento de `HKEY` aberto em `KEY_READ`.
#[cfg(windows)]
struct RegKeyGuard(HKEY);

#[cfg(windows)]
impl Drop for RegKeyGuard {
    fn drop(&mut self) {
        // SAFETY: `self.0` foi retornado por `RegOpenKeyExW` e ainda não foi fechado.
        unsafe {
            let _ = RegCloseKey(self.0);
        }
    }
}

/// Estado interno protegido por mutex para evitar leituras repetidas em disco a cada tick.
#[derive(Default)]
struct SteamCacheInner {
    last_running_probe: Option<Instant>,
    last_library_scan: Option<Instant>,
    steam_root: Option<PathBuf>,
    running_app_id: u32,
    session_app_id: u32,
    session_started_at: Option<Instant>,
    manifests_by_id: HashMap<u32, ParsedSteamAppManifest>,
    playtimes_by_id: HashMap<u32, (u32, i64)>,
    covers_by_id: HashMap<u32, Option<String>>,
    installed_ids: BTreeSet<u32>,
    cached_runtime: GadgetsSteamRuntimeV1,
}

/// Handle thread-safe compartilhado entre o Notch/SMTC e o Gadgets Hub para leitura e abertura segura de jogos Steam.
#[derive(Clone, Default)]
pub(crate) struct SteamTelemetryHandle {
    inner: Arc<Mutex<SteamCacheInner>>,
}

impl SteamTelemetryHandle {
    /// Cria instância com cache vazio pronto para consulta sob demanda ou no loop de telemetria.
    pub(crate) fn new() -> Self {
        Self::default()
    }

    /// Atualiza `RunningAppID` (máx. 1× a cada `2 s`) e reescaneia a biblioteca (máx. 1× a cada `60 s` ou troca de jogo).
    pub(crate) fn probe(&self) -> GadgetsSteamRuntimeV1 {
        let now = Instant::now();
        let (needs_running, needs_library) = {
            let guard = match self.inner.lock() {
                Ok(g) => g,
                Err(poisoned) => poisoned.into_inner(),
            };
            let run_due = guard
                .last_running_probe
                .is_none_or(|t| now.saturating_duration_since(t) >= STEAM_RUNNING_PROBE_TTL);
            let lib_due = guard
                .last_library_scan
                .is_none_or(|t| now.saturating_duration_since(t) >= STEAM_LIBRARY_SCAN_TTL);
            (run_due, lib_due)
        };

        if !needs_running && !needs_library {
            let mut guard = match self.inner.lock() {
                Ok(g) => g,
                Err(poisoned) => poisoned.into_inner(),
            };
            refresh_session_elapsed(&mut guard, now);
            return guard.cached_runtime.clone();
        }

        let (reg_running, reg_root) = read_steam_registry_state();
        let root_opt = reg_root.or_else(fallback_steam_root_dir);

        let running_changed = {
            let guard = match self.inner.lock() {
                Ok(g) => g,
                Err(poisoned) => poisoned.into_inner(),
            };
            guard.running_app_id != reg_running
                || guard.steam_root.as_deref() != root_opt.as_deref()
        };

        let scanned_lib = if (needs_library || running_changed) && root_opt.is_some() {
            root_opt.as_deref().map(scan_steam_libraries)
        } else {
            None
        };

        let mut guard = match self.inner.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        guard.last_running_probe = Some(now);
        guard.steam_root = root_opt.clone();
        guard.running_app_id = reg_running;

        if reg_running > 0 {
            if guard.session_app_id != reg_running || guard.session_started_at.is_none() {
                guard.session_app_id = reg_running;
                guard.session_started_at = Some(now);
            }
        } else {
            guard.session_app_id = 0;
            guard.session_started_at = None;
        }

        if let Some((manifests, playtimes, installed_ids)) = scanned_lib {
            guard.last_library_scan = Some(now);
            guard.manifests_by_id = manifests;
            guard.playtimes_by_id = playtimes;
            guard.installed_ids = installed_ids;
        } else if root_opt.is_none() {
            guard.last_library_scan = Some(now);
            guard.manifests_by_id.clear();
            guard.playtimes_by_id.clear();
            guard.installed_ids.clear();
        }

        let mut sorted_items = build_sorted_steam_items(&guard);
        // Carrega capas em cache apenas para o jogo ativo e para a lista compacta exibida na UI (`<= 12` itens).
        if let Some(root) = guard.steam_root.clone() {
            let active_id = guard.running_app_id;
            if active_id > 0 && !guard.covers_by_id.contains_key(&active_id) {
                let cov = load_steam_cover_data_url(&root, active_id);
                guard.covers_by_id.insert(active_id, cov);
            }
            for item in &mut sorted_items {
                if !guard.covers_by_id.contains_key(&item.app_id) {
                    let cov = load_steam_cover_data_url(&root, item.app_id);
                    guard.covers_by_id.insert(item.app_id, cov);
                }
                item.cover_data_url = guard
                    .covers_by_id
                    .get(&item.app_id)
                    .cloned()
                    .flatten();
            }
        }

        let active_game = build_active_game_entry(&guard, now);
        guard.cached_runtime = GadgetsSteamRuntimeV1 {
            steam_installed: guard.steam_root.is_some(),
            installed_count: guard.installed_ids.len().min(u16::MAX as usize) as u16,
            active_game,
            recent_games: sorted_items,
        };
        guard.cached_runtime.clone()
    }

    /// Inicia um jogo Steam previamente detectado na biblioteca local através de `steam://rungameid/<app_id>`.
    ///
    /// # Parâmetros
    /// - `app_id`: identificador numérico positivo pertencente obrigatoriamente aos manifestos locais detectados (entrada).
    ///
    /// # Retorno
    /// Título do jogo iniciado quando aceito pelo Windows ou erro fechado caso não esteja instalado localmente.
    #[cfg(windows)]
    pub(crate) fn launch_installed_game(&self, app_id: u32) -> Result<String, &'static str> {
        if app_id == 0 {
            return Err("invalid_steam_app_id");
        }
        let _ = self.probe();
        let title = {
            let guard = match self.inner.lock() {
                Ok(g) => g,
                Err(poisoned) => poisoned.into_inner(),
            };
            if !guard.installed_ids.contains(&app_id) {
                return Err("steam_game_not_installed");
            }
            guard
                .manifests_by_id
                .get(&app_id)
                .map(|m| m.name.clone())
                .unwrap_or_else(|| format!("Jogo Steam #{app_id}"))
        };

        let uri = format!("steam://rungameid/{app_id}");
        let op_w: Vec<u16> = "open".encode_utf16().chain(std::iter::once(0)).collect();
        let uri_w: Vec<u16> = uri.encode_utf16().chain(std::iter::once(0)).collect();
        // SAFETY: strings UTF-16 terminadas em NUL e esquema fechado `steam://rungameid/<u32>` validado na biblioteca local.
        let res = unsafe {
            ShellExecuteW(
                None,
                PCWSTR(op_w.as_ptr()),
                PCWSTR(uri_w.as_ptr()),
                PCWSTR::null(),
                PCWSTR::null(),
                SW_SHOWNORMAL,
            )
        };
        if (res.0 as isize) > 32 {
            Ok(title)
        } else {
            Err("steam_launch_failed")
        }
    }

    #[cfg(not(windows))]
    pub(crate) fn launch_installed_game(&self, _app_id: u32) -> Result<String, &'static str> {
        Err("steam_launch_unsupported_platform")
    }
}

/// Atualiza o contador de sessão do jogo ativo entre intervalos de sondagem em disco.
fn refresh_session_elapsed(guard: &mut SteamCacheInner, now: Instant) {
    if let (Some(started), Some(active)) =
        (guard.session_started_at, guard.cached_runtime.active_game.as_mut())
    {
        active.session_sec = now
            .saturating_duration_since(started)
            .as_secs()
            .min(86_400) as u32;
    }
}

/// Constrói a estrutura `GadgetsSteamActiveGameV1` a partir do estado atual cacheado.
fn build_active_game_entry(
    guard: &SteamCacheInner,
    now: Instant,
) -> Option<GadgetsSteamActiveGameV1> {
    if guard.running_app_id == 0 {
        return None;
    }
    let manifest = guard.manifests_by_id.get(&guard.running_app_id);
    let (playtime_minutes, _) = guard
        .playtimes_by_id
        .get(&guard.running_app_id)
        .copied()
        .unwrap_or((0, 0));
    let session_sec = guard
        .session_started_at
        .map(|s| now.saturating_duration_since(s).as_secs().min(86_400) as u32)
        .unwrap_or(0);
    let title = manifest
        .map(|m| m.name.clone())
        .filter(|t| !t.is_empty())
        .unwrap_or_else(|| format!("Steam App #{}", guard.running_app_id));
    let state_label = if manifest.is_some_and(|m| m.is_updating) {
        "Atualizando".to_owned()
    } else {
        "Jogando agora".to_owned()
    };
    let cover_data_url = guard
        .covers_by_id
        .get(&guard.running_app_id)
        .cloned()
        .flatten();
    Some(GadgetsSteamActiveGameV1 {
        app_id: guard.running_app_id,
        title,
        cover_data_url,
        session_sec,
        playtime_minutes,
        state_label,
    })
}

/// Ordena os jogos locais priorizando o título em execução, último uso e tempo jogado.
fn build_sorted_steam_items(guard: &SteamCacheInner) -> Vec<GadgetsSteamGameItemV1> {
    let mut items: Vec<GadgetsSteamGameItemV1> = guard
        .manifests_by_id
        .values()
        // Ignora redistributáveis comuns do Steamworks sem utilidade como jogo exibível.
        .filter(|m| m.app_id != 228_980 && m.app_id != 1_070_560 && m.app_id != 1_391_110)
        .map(|m| {
            let (playtime_minutes, vdf_last_played) = guard
                .playtimes_by_id
                .get(&m.app_id)
                .copied()
                .unwrap_or((0, 0));
            let last_played_epoch = m.last_played_epoch.max(vdf_last_played);
            let running_now = guard.running_app_id > 0 && guard.running_app_id == m.app_id;
            GadgetsSteamGameItemV1 {
                app_id: m.app_id,
                title: m.name.clone(),
                cover_data_url: None,
                playtime_minutes,
                last_played_epoch,
                size_on_disk_mb: m.size_on_disk_mb,
                running_now,
            }
        })
        .collect();

    items.sort_by(|a, b| {
        b.running_now
            .cmp(&a.running_now)
            .then_with(|| b.last_played_epoch.cmp(&a.last_played_epoch))
            .then_with(|| b.playtime_minutes.cmp(&a.playtime_minutes))
            .then_with(|| a.title.cmp(&b.title))
    });
    items.truncate(MAX_RECENT_STEAM_GAMES);
    items
}

/// Lê `RunningAppID` (`DWORD`) e `SteamPath` (`SZ`) diretamente de `HKCU\Software\Valve\Steam`.
#[cfg(windows)]
fn read_steam_registry_state() -> (u32, Option<PathBuf>) {
    let subkey: Vec<u16> = r"Software\Valve\Steam"
        .encode_utf16()
        .chain(std::iter::once(0))
        .collect();
    let mut hkey = HKEY::default();
    // SAFETY: ponteiros válidos terminados em NUL e abertura somente leitura `KEY_READ`.
    let opened = unsafe {
        RegOpenKeyExW(
            HKEY_CURRENT_USER,
            PCWSTR(subkey.as_ptr()),
            Some(0),
            KEY_READ,
            &mut hkey,
        )
    };
    if opened.is_err() {
        return (0, None);
    }
    let _guard = RegKeyGuard(hkey);

    let running_id = read_reg_dword(hkey, "RunningAppID").unwrap_or(0);
    let steam_path = read_reg_sz(hkey, "SteamPath")
        .or_else(|| read_reg_sz(hkey, "SteamExe").and_then(|exe| {
            Path::new(&exe)
                .parent()
                .map(|p| p.to_string_lossy().into_owned())
        }))
        .map(PathBuf::from)
        .filter(|p| p.is_dir());

    (running_id, steam_path)
}

#[cfg(not(windows))]
fn read_steam_registry_state() -> (u32, Option<PathBuf>) {
    (0, None)
}

/// SteamID da conta aberta na Steam deste PC.
///
/// # Retorno
/// `None` quando a Steam está fechada ou sem ninguém conectado.
#[cfg(windows)]
pub(crate) fn signed_in_account() -> Option<u64> {
    let subkey: Vec<u16> = r"Software\Valve\Steam\ActiveProcess".encode_utf16().chain(std::iter::once(0)).collect();
    let mut hkey = HKEY::default();
    // SAFETY: ponteiros válidos terminados em NUL e abertura somente leitura `KEY_READ`.
    let opened = unsafe { RegOpenKeyExW(HKEY_CURRENT_USER, PCWSTR(subkey.as_ptr()), Some(0), KEY_READ, &mut hkey) };
    if opened.is_err() {
        return None;
    }
    let _guard = RegKeyGuard(hkey);
    // O registro guarda só o número da conta; o SteamID soma a base das contas de pessoas.
    read_reg_dword(hkey, "ActiveUser").filter(|id| *id > 0).map(|id| 76_561_197_960_265_728 + u64::from(id))
}

#[cfg(not(windows))]
pub(crate) fn signed_in_account() -> Option<u64> {
    None
}

/// Lê um `REG_DWORD` sanitizado de uma chave já aberta.
#[cfg(windows)]
fn read_reg_dword(hkey: HKEY, value_name: &str) -> Option<u32> {
    let name_w: Vec<u16> = value_name.encode_utf16().chain(std::iter::once(0)).collect();
    let mut reg_type = REG_DWORD;
    let mut data: u32 = 0;
    let mut byte_len = std::mem::size_of::<u32>() as u32;
    // SAFETY: `data` possui exatamente 4 bytes graváveis refletidos em `byte_len`.
    let status = unsafe {
        RegQueryValueExW(
            hkey,
            PCWSTR(name_w.as_ptr()),
            None,
            Some(&mut reg_type as *mut REG_VALUE_TYPE),
            Some((&mut data as *mut u32).cast::<u8>()),
            Some(&mut byte_len),
        )
    };
    if status.is_ok() && reg_type == REG_DWORD {
        Some(data)
    } else {
        None
    }
}

/// Lê um `REG_SZ` UTF-16 de uma chave já aberta limitando o comprimento e removendo controles.
#[cfg(windows)]
fn read_reg_sz(hkey: HKEY, value_name: &str) -> Option<String> {
    let name_w: Vec<u16> = value_name.encode_utf16().chain(std::iter::once(0)).collect();
    let mut reg_type = REG_SZ;
    let mut buf = [0u16; 260];
    let mut byte_len = (buf.len() * 2) as u32;
    // SAFETY: `buf` tem 260 elementos UTF-16 graváveis correspondentes a `byte_len`.
    let status = unsafe {
        RegQueryValueExW(
            hkey,
            PCWSTR(name_w.as_ptr()),
            None,
            Some(&mut reg_type as *mut REG_VALUE_TYPE),
            Some(buf.as_mut_ptr().cast::<u8>()),
            Some(&mut byte_len),
        )
    };
    if status.is_err() || reg_type != REG_SZ {
        return None;
    }
    let count = ((byte_len as usize) / 2).min(buf.len());
    let z = buf[..count].iter().position(|&c| c == 0).unwrap_or(count);
    let clean = sanitize_plain_text(&String::from_utf16_lossy(&buf[..z]), 260);
    if clean.is_empty() {
        None
    } else {
        Some(clean)
    }
}

/// Localiza a pasta padrão da Steam quando o Registro não informa `SteamPath`.
fn fallback_steam_root_dir() -> Option<PathBuf> {
    let mut candidates = Vec::new();
    if let Some(pf86) = std::env::var_os("ProgramFiles(x86)") {
        candidates.push(PathBuf::from(pf86).join("Steam"));
    }
    if let Some(pf) = std::env::var_os("ProgramFiles") {
        candidates.push(PathBuf::from(pf).join("Steam"));
    }
    candidates.push(PathBuf::from(r"C:\Program Files (x86)\Steam"));
    candidates.into_iter().find(|p| p.join("steam.exe").is_file() || p.join("steamapps").is_dir())
}

/// Lê arquivo texto local respeitando estritamente o limite de bytes para evitar consumo excessivo de RAM.
fn read_bounded_utf8_file(path: &Path, max_bytes: usize) -> Option<String> {
    let file = File::open(path).ok()?;
    let meta_len = file.metadata().ok().map(|m| m.len()).unwrap_or(0);
    if meta_len > max_bytes as u64 {
        return None;
    }
    let mut buf = Vec::with_capacity(meta_len.min(max_bytes as u64) as usize);
    file.take(max_bytes as u64).read_to_end(&mut buf).ok()?;
    Some(String::from_utf8_lossy(&buf).into_owned())
}

/// Varre bibliotecas locais listadas em `libraryfolders.vdf`, manifestos `appmanifest_*.acf` e `localconfig.vdf`.
fn scan_steam_libraries(
    steam_root: &Path,
) -> (
    HashMap<u32, ParsedSteamAppManifest>,
    HashMap<u32, (u32, i64)>,
    BTreeSet<u32>,
) {
    let mut lib_roots: Vec<PathBuf> = vec![steam_root.to_path_buf()];
    let lib_vdf_path = steam_root.join("steamapps").join("libraryfolders.vdf");
    if let Some(raw_vdf) = read_bounded_utf8_file(&lib_vdf_path, MAX_LIBRARY_VDF_BYTES) {
        // Adiciona bibliotecas extras (outros discos) mantendo a raiz principal sem duplicatas.
        for dir_str in parse_steam_library_paths(&raw_vdf) {
            let p = PathBuf::from(&dir_str);
            if p.is_dir() && !lib_roots.iter().any(|existing| existing == &p) {
                lib_roots.push(p);
            }
        }
    }

    let mut manifests = HashMap::new();
    let mut installed_ids = BTreeSet::new();
    let mut scanned = 0usize;

    // Lê os arquivos `appmanifest_*.acf` encontrados em cada biblioteca local até o limite de segurança.
    for lib_dir in &lib_roots {
        let steamapps = lib_dir.join("steamapps");
        let Ok(entries) = fs::read_dir(&steamapps) else {
            continue;
        };
        for entry in entries.flatten() {
            if scanned >= MAX_MANIFEST_FILES {
                break;
            }
            let path = entry.path();
            let Some(file_name) = path.file_name().and_then(|n| n.to_str()) else {
                continue;
            };
            if !file_name.starts_with("appmanifest_") || !file_name.ends_with(".acf") {
                continue;
            }
            scanned += 1;
            let Some(raw_acf) = read_bounded_utf8_file(&path, MAX_APPMANIFEST_BYTES) else {
                continue;
            };
            if let Some(parsed) = parse_steam_appmanifest_acf(&raw_acf) {
                installed_ids.insert(parsed.app_id);
                manifests.insert(parsed.app_id, parsed);
            }
        }
    }

    let playtimes = read_latest_localconfig_playtimes(steam_root);
    let _now = current_unix_epoch_seconds();
    (manifests, playtimes, installed_ids)
}

/// Procura o `userdata/<id>/config/localconfig.vdf` modificado mais recentemente e extrai horas jogadas.
fn read_latest_localconfig_playtimes(steam_root: &Path) -> HashMap<u32, (u32, i64)> {
    let userdata = steam_root.join("userdata");
    let Ok(entries) = fs::read_dir(&userdata) else {
        return HashMap::new();
    };
    let mut newest_cfg: Option<(std::time::SystemTime, PathBuf)> = None;
    // Percorre perfis em `userdata/` buscando o `localconfig.vdf` mais recente do usuário logado.
    for entry in entries.flatten().take(16) {
        let cfg_path = entry.path().join("config").join("localconfig.vdf");
        if !cfg_path.is_file() {
            continue;
        }
        let mtime = fs::metadata(&cfg_path)
            .and_then(|m| m.modified())
            .unwrap_or(std::time::UNIX_EPOCH);
        if newest_cfg.as_ref().is_none_or(|(best, _)| mtime > *best) {
            newest_cfg = Some((mtime, cfg_path));
        }
    }
    let Some((_, cfg_path)) = newest_cfg else {
        return HashMap::new();
    };
    let Some(raw) = read_bounded_utf8_file(&cfg_path, MAX_LOCALCONFIG_BYTES) else {
        return HashMap::new();
    };
    parse_steam_localconfig_playtimes(&raw).into_iter().collect()
}

/// Verifica se o arquivo tem extensão de imagem compatível com a decodificação local.
fn is_supported_cover_ext(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|ext| {
            ext.eq_ignore_ascii_case("jpg")
                || ext.eq_ignore_ascii_case("jpeg")
                || ext.eq_ignore_ascii_case("png")
        })
}

/// Calcula prioridade de capa (menor = melhor: header/capsule antes de hero/logo/ícone).
fn cover_candidate_rank(path: &Path) -> u8 {
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    if name.contains("header") {
        0
    } else if name.contains("library_capsule") || name.contains("capsule_616x353") || name.contains("capsule_231x87") {
        1
    } else if name.contains("library_600x900") {
        2
    } else if name.contains("library_hero") {
        3
    } else if name.contains("logo") {
        7
    } else if name.contains("icon") {
        6
    } else {
        4
    }
}

/// Localiza capa em `appcache/librarycache` para o `AppID` e converte em `data:image/jpeg;base64,...` compacto.
#[cfg(windows)]
fn load_steam_cover_data_url(steam_root: &Path, app_id: u32) -> Option<String> {
    let cache_dir = steam_root.join("appcache").join("librarycache");
    let nested_dir = cache_dir.join(app_id.to_string());
    let prefix = format!("{app_id}_");
    let mut candidates = vec![
        nested_dir.join("header.jpg"),
        nested_dir.join("header.png"),
        nested_dir.join("library_capsule.jpg"),
        nested_dir.join("library_capsule.png"),
        nested_dir.join("library_600x900.jpg"),
        nested_dir.join("library_600x900.png"),
        nested_dir.join("library_hero.jpg"),
        cache_dir.join(format!("{app_id}_header.jpg")),
        cache_dir.join(format!("{app_id}_header.png")),
        cache_dir.join(format!("{app_id}_library_capsule.jpg")),
        cache_dir.join(format!("{app_id}_library_600x900.jpg")),
        cache_dir.join(format!("{app_id}_capsule_231x87.jpg")),
        cache_dir.join(format!("{app_id}_library_hero.jpg")),
    ];

    let mut extra: Vec<PathBuf> = Vec::new();
    // Percorre subpasta do AppID (inclui subpastas com hash criadas pelas versões recentes da Steam).
    if nested_dir.is_dir() {
        if let Ok(entries) = fs::read_dir(&nested_dir) {
            for entry in entries.flatten().take(24) {
                let p = entry.path();
                if p.is_file() && is_supported_cover_ext(&p) {
                    extra.push(p);
                } else if p.is_dir() {
                    if let Ok(sub_entries) = fs::read_dir(&p) {
                        for sub in sub_entries.flatten().take(12) {
                            let sp = sub.path();
                            if sp.is_file() && is_supported_cover_ext(&sp) {
                                extra.push(sp);
                            }
                        }
                    }
                }
            }
        }
    }

    // Também verifica arquivos legados no formato `<app_id>_*.jpg|png` direto na raiz do `librarycache`.
    if cache_dir.is_dir() {
        if let Ok(entries) = fs::read_dir(&cache_dir) {
            for entry in entries.flatten().take(2500) {
                let p = entry.path();
                let matches_prefix = p
                    .file_name()
                    .and_then(|n| n.to_str())
                    .is_some_and(|n| n.starts_with(&prefix));
                if matches_prefix && p.is_file() && is_supported_cover_ext(&p) {
                    extra.push(p);
                }
            }
        }
    }

    extra.sort_by_key(|p| cover_candidate_rank(p));
    for p in extra {
        if !candidates.iter().any(|c| c == &p) {
            candidates.push(p);
        }
    }

    // Tenta decodificar o primeiro arquivo válido até produzir JPEG compacto compatível.
    for img_path in candidates.into_iter().filter(|p| p.is_file()) {
        let Ok(file) = File::open(&img_path) else {
            continue;
        };
        let mut raw_bytes = Vec::new();
        if file.take(2 * 1024 * 1024).read_to_end(&mut raw_bytes).is_err() {
            continue;
        }
        if let Some(data_url) = transcode_image_bytes_to_jpeg_data_url(&raw_bytes) {
            return Some(data_url);
        }
    }
    None
}

#[cfg(not(windows))]
fn load_steam_cover_data_url(_steam_root: &Path, _app_id: u32) -> Option<String> {
    None
}
