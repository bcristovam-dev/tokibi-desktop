//! Contadores lock-free e medição sob demanda do consumo de memória e economia em repouso do Tokibi Desktop.

use std::{
    collections::{HashMap, HashSet, VecDeque},
    ffi::OsString,
    mem::size_of,
    os::windows::ffi::OsStringExt,
    sync::{
        atomic::{AtomicU64, Ordering},
        OnceLock,
    },
    time::Instant,
};

use serde::Serialize;
use tauri::WebviewWindow;
use windows::Win32::{
    Foundation::{CloseHandle, HANDLE},
    System::{
        Diagnostics::ToolHelp::{
            CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
            TH32CS_SNAPPROCESS,
        },
        ProcessStatus::{GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS},
        Threading::{OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_VM_READ},
    },
};

/// Instante de inicialização usado para calcular o tempo de atividade sem manter threads extras.
static STARTED_AT: OnceLock<Instant> = OnceLock::new();
/// Contadores atômicos globais sem bloqueio para observabilidade contínua em custo mínimo.
static SMTC_POLLS_EXECUTED: AtomicU64 = AtomicU64::new(0);
static SMTC_IDLE_SKIPS: AtomicU64 = AtomicU64::new(0);
static WAVE_SAMPLES_EXECUTED: AtomicU64 = AtomicU64::new(0);
static WAVE_IDLE_PARKS: AtomicU64 = AtomicU64::new(0);
static TELEMETRY_SAMPLES_EXECUTED: AtomicU64 = AtomicU64::new(0);
static TELEMETRY_IDLE_RUNS: AtomicU64 = AtomicU64::new(0);
static TARGETED_IPC_EMITS: AtomicU64 = AtomicU64::new(0);

/// Registra o instante inicial do processo desktop uma única vez.
pub(crate) fn mark_started() {
    let _ = STARTED_AT.get_or_init(Instant::now);
}

/// Incrementa o contador de leituras completas no worker unificado de mídia.
pub(crate) fn record_smtc_poll() {
    SMTC_POLLS_EXECUTED.fetch_add(1, Ordering::Relaxed);
}

/// Incrementa o contador de ciclos pulados pelo worker de mídia quando nenhuma superfície está ativa.
pub(crate) fn record_smtc_idle_skip() {
    SMTC_IDLE_SKIPS.fetch_add(1, Ordering::Relaxed);
}

/// Incrementa o contador de quadros WASAPI amostrados para as ondas do Notch.
pub(crate) fn record_wave_sample() {
    WAVE_SAMPLES_EXECUTED.fetch_add(1, Ordering::Relaxed);
}

/// Incrementa o contador de estacionamentos em `Condvar` com CPU zero na leitura de ondas.
pub(crate) fn record_wave_idle_park() {
    WAVE_IDLE_PARKS.fetch_add(1, Ordering::Relaxed);
}

/// Incrementa o contador de amostras emitidas em streaming ativo de telemetria.
pub(crate) fn record_telemetry_sample() {
    TELEMETRY_SAMPLES_EXECUTED.fetch_add(1, Ordering::Relaxed);
}

/// Incrementa o contador de leituras de manutenção em repouso da telemetria.
pub(crate) fn record_telemetry_idle_run() {
    TELEMETRY_IDLE_RUNS.fetch_add(1, Ordering::Relaxed);
}

/// Incrementa o contador de eventos IPC enviados exclusivamente à janela consumidora.
pub(crate) fn record_targeted_ipc_emit() {
    TARGETED_IPC_EMITS.fetch_add(1, Ordering::Relaxed);
}

/// Contadores acumulados de execução ativa e economia de ciclos em repouso.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PerformanceCounters {
    pub smtc_polls_executed: u64,
    pub smtc_idle_skips: u64,
    pub wave_samples_executed: u64,
    pub wave_idle_parks: u64,
    pub telemetry_samples_executed: u64,
    pub telemetry_idle_runs: u64,
    pub targeted_ipc_emits: u64,
}

/// Retrato enxuto sob demanda com memória da árvore do aplicativo e contadores de observabilidade.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimePerformanceSnapshot {
    pub uptime_seconds: u64,
    pub main_working_set_mb: f64,
    pub wallpaper_hosts_working_set_mb: f64,
    pub webview_children_working_set_mb: f64,
    pub total_tree_working_set_mb: f64,
    pub wallpaper_host_count: u32,
    pub webview_process_count: u32,
    pub counters: PerformanceCounters,
}

/// Guarda RAII para garantir fechamento de `HANDLE` Win32 durante a medição de memória.
struct OwnedHandle(HANDLE);

impl Drop for OwnedHandle {
    fn drop(&mut self) {
        if !self.0.is_invalid() && !self.0.0.is_null() {
            // SAFETY: o handle pertence exclusivamente a esta função local e ainda não foi fechado.
            unsafe {
                let _ = CloseHandle(self.0);
            }
        }
    }
}

/// Converte bytes em megabytes binários arredondados para duas casas decimais.
///
/// # Parâmetros
/// - `bytes`: total de bytes de Working Set lido pelo Windows.
fn bytes_to_mb(bytes: u64) -> f64 {
    let mb = bytes as f64 / (1024.0 * 1024.0);
    (mb * 100.0).round() / 100.0
}

/// Lê o `WorkingSetSize` em bytes de um processo específico quando acessível pelo usuário atual.
///
/// # Parâmetros
/// - `pid`: identificador numérico do processo pertencente à árvore do aplicativo.
fn read_working_set_bytes(pid: u32) -> u64 {
    // SAFETY: consulta somente metadados de memória do próprio usuário sem privilégios extras.
    let Ok(handle) = (unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_VM_READ, false, pid) }) else {
        return 0;
    };
    let guard = OwnedHandle(handle);
    let mut counters = PROCESS_MEMORY_COUNTERS {
        cb: size_of::<PROCESS_MEMORY_COUNTERS>() as u32,
        ..Default::default()
    };
    // SAFETY: `counters.cb` corresponde ao tamanho exato da struct `PROCESS_MEMORY_COUNTERS`.
    let ok = unsafe { GetProcessMemoryInfo(guard.0, &mut counters, counters.cb) };
    if ok.is_ok() {
        counters.WorkingSetSize as u64
    } else {
        0
    }
}

/// Extrai o nome em minúsculas do executável registrado em `PROCESSENTRY32W`.
///
/// # Parâmetros
/// - `entry`: registro preenchido por `Process32FirstW`/`Process32NextW`.
fn entry_exe_lower(entry: &PROCESSENTRY32W) -> String {
    let end = entry
        .szExeFile
        .iter()
        .position(|&ch| ch == 0)
        .unwrap_or(entry.szExeFile.len());
    OsString::from_wide(&entry.szExeFile[..end])
        .to_string_lossy()
        .to_ascii_lowercase()
}

/// Agrega memória Working Set apenas da árvore de processos iniciada por esta instância do Tokibi Desktop.
pub(crate) fn collect_snapshot() -> RuntimePerformanceSnapshot {
    let root_pid = std::process::id();
    let main_bytes = read_working_set_bytes(root_pid);
    let mut wallpaper_bytes = 0u64;
    let mut webview_bytes = 0u64;
    let mut wallpaper_host_count = 0u32;
    let mut webview_process_count = 0u32;

    // SAFETY: cria snapshot momentâneo dos processos do sistema para percorrer apenas descendentes desta instância.
    if let Ok(snap_handle) = unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) } {
        let _guard = OwnedHandle(snap_handle);
        let mut children_by_parent: HashMap<u32, Vec<(u32, String)>> = HashMap::new();
        let mut entry = PROCESSENTRY32W {
            dwSize: size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };

        // Percorre a lista de processos uma vez até o fim da enumeração para indexar pais e filhos.
        if unsafe { Process32FirstW(_guard.0, &mut entry) }.is_ok() {
            loop {
                children_by_parent
                    .entry(entry.th32ParentProcessID)
                    .or_default()
                    .push((entry.th32ProcessID, entry_exe_lower(&entry)));
                if unsafe { Process32NextW(_guard.0, &mut entry) }.is_err() {
                    break;
                }
            }
        }

        let mut visited = HashSet::from([root_pid]);
        let mut queue = VecDeque::from([root_pid]);
        // Percorre em largura somente descendentes do PID atual, evitando tocar processos de outros apps.
        while let Some(parent_pid) = queue.pop_front() {
            if let Some(children) = children_by_parent.get(&parent_pid) {
                for (child_pid, exe_name) in children {
                    if !visited.insert(*child_pid) {
                        continue;
                    }
                    queue.push_back(*child_pid);
                    let mem = read_working_set_bytes(*child_pid);
                    if exe_name == "tokibiwallpaperhost.exe" {
                        wallpaper_host_count = wallpaper_host_count.saturating_add(1);
                        wallpaper_bytes = wallpaper_bytes.saturating_add(mem);
                    } else if exe_name == "msedgewebview2.exe" {
                        webview_process_count = webview_process_count.saturating_add(1);
                        webview_bytes = webview_bytes.saturating_add(mem);
                    }
                }
            }
        }
    }

    let total_bytes = main_bytes
        .saturating_add(wallpaper_bytes)
        .saturating_add(webview_bytes);
    RuntimePerformanceSnapshot {
        uptime_seconds: STARTED_AT.get().map_or(0, |t| t.elapsed().as_secs()),
        main_working_set_mb: bytes_to_mb(main_bytes),
        wallpaper_hosts_working_set_mb: bytes_to_mb(wallpaper_bytes),
        webview_children_working_set_mb: bytes_to_mb(webview_bytes),
        total_tree_working_set_mb: bytes_to_mb(total_bytes),
        wallpaper_host_count,
        webview_process_count,
        counters: PerformanceCounters {
            smtc_polls_executed: SMTC_POLLS_EXECUTED.load(Ordering::Relaxed),
            smtc_idle_skips: SMTC_IDLE_SKIPS.load(Ordering::Relaxed),
            wave_samples_executed: WAVE_SAMPLES_EXECUTED.load(Ordering::Relaxed),
            wave_idle_parks: WAVE_IDLE_PARKS.load(Ordering::Relaxed),
            telemetry_samples_executed: TELEMETRY_SAMPLES_EXECUTED.load(Ordering::Relaxed),
            telemetry_idle_runs: TELEMETRY_IDLE_RUNS.load(Ordering::Relaxed),
            targeted_ipc_emits: TARGETED_IPC_EMITS.load(Ordering::Relaxed),
        },
    }
}

/// Devolve sob demanda o retrato de memória da árvore Tokibi e contadores de economia em repouso para a janela `main`.
///
/// # Parâmetros
/// - `window`: janela chamadora validada como `main` para restringir leitura diagnóstica à UI principal.
///
/// # Retorno
/// Snapshot numérico sem caminhos pessoais ou tokens locais, ou erro quando invocado por outra janela.
#[tauri::command]
pub fn runtime_performance_snapshot(
    window: WebviewWindow,
) -> Result<RuntimePerformanceSnapshot, String> {
    if window.label() != "main" {
        return Err("Operação indisponível nesta janela.".into());
    }
    Ok(collect_snapshot())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn coleta_snapshot_proprio_sem_expor_caminhos() {
        mark_started();
        record_smtc_idle_skip();
        record_wave_idle_park();
        let snap = collect_snapshot();
        assert!(snap.main_working_set_mb > 0.0);
        assert!(snap.counters.smtc_idle_skips >= 1);
        assert!(snap.counters.wave_idle_parks >= 1);
    }
}
