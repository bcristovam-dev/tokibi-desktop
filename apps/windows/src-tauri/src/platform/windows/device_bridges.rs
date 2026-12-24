//! Bridges físicas da **Onda 2 Frente 3** para pareamento USB **ADB (`Android 12×6`)** e
//! transmissão **Serial COM / Wi-Fi TCP `RGB565` (`ESP32-S3 480×320`)** no Windows.
//!
//! Executa binários explicitamente restritos (`adb.exe`, sem shell `cmd.exe`), lê portas seriais via
//! `HKEY_LOCAL_MACHINE\HARDWARE\DEVICEMAP\SERIALCOMM`, usa Win32 `CreateFileW` + `SetCommState` +
//! `WriteFile` protegido por guarda RAII e transmite pacotes `TKB1` com checksum CRC-32 IEEE.

use crate::gadgets_compat::current_unix_epoch_seconds;
use crate::operational_logging::{LogEvent, LogSeverity, OperationalLogger};
use std::io::Write;
use std::net::{SocketAddr, TcpStream, ToSocketAddrs};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use tokibi_contracts::gadgets_hub::{
    GadgetsAdbDeviceV1, GadgetsConnectionConfigV1, GadgetsDeviceBridgesStatusV1,
    GadgetsLiveSignalsV1, GadgetsPageV1, GadgetsPersistedConfigV1, GadgetsSerialPortInfoV1,
    GadgetsSystemTelemetryV1, GadgetsWidgetDependencyStatusV1,
};
use tokibi_core::agent_approval::{
    approval_broker, encode_permission_clear, encode_permission_request, BrokerEvent, DeckAnswerReader,
};
use tokibi_core::agent_deck::deck_board;
use tokibi_core::deck_board_link::{board_actions, BoardActionReader};
use tokibi_core::deck_pet::{deck_pet, PetEventReader};
use super::esp32_cover::DeckCover;
use tokibi_core::esp32_rgb565::build_esp32_wire_packet;
use tokibi_core::gadgets_hub::{
    lookup_widget_dependency_spec, sanitize_adb_executable_path, sanitize_adb_serial,
    sanitize_esp32_baud_rate, sanitize_ping_host, sanitize_plain_text, sanitize_serial_port_name,
    GadgetsWidgetDependencySpec, WIDGET_DEPENDENCY_SPECS,
};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

/// Flag Win32 `CREATE_NO_WINDOW` impedindo abertura de janelas de console ao consultar `adb.exe`.
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
/// Limite de espera para comandos `adb.exe` (folgado para subida inicial do daemon e handshake USB).
const ADB_CMD_TIMEOUT: Duration = Duration::from_secs(12);
/// Limite de espera para instalação USB do APK oficial via `adb install -r`.
const ADB_INSTALL_TIMEOUT: Duration = Duration::from_secs(45);
/// Limite de espera para instalação automática do Android Platform Tools (`adb.exe`) via `winget`.
const ADB_WINGET_INSTALL_TIMEOUT: Duration = Duration::from_secs(120);
/// Limite de espera para instalação silenciosa de dependências de widgets (`gh`, `OBS`, `Docker`, etc.) via `winget`.
const WIDGET_DEP_WINGET_INSTALL_TIMEOUT: Duration = Duration::from_secs(180);
/// Identificador oficial do aplicativo companheiro Android `Tokibi`.
const TOKIBI_ANDROID_PACKAGE: &str = "com.tokibi.companion";
/// Teto de bytes aceito da saída padrão ou erro do `adb.exe`.
const MAX_ADB_OUTPUT_BYTES: usize = 16 * 1024;
/// Limite máximo para conexão e escrita TCP no firmware `ESP32-S3` em rede local.
const ESP32_TCP_TIMEOUT: Duration = Duration::from_millis(2_000);
/// Bytes por escrita serial nos pacotes do deck. Cada fatia cabe inteira no buffer USB de 16 KiB da placa.
///
/// Cada escrita também espera a leitura pendente da mesma porta. Com fatias de 2 KiB, a capa levava cerca de 3 s.
const ESP32_PACED_CHUNK_BYTES: usize = 12 * 1024;
/// Espera entre escritas do deck, para a placa esvaziar o buffer antes da próxima fatia.
const ESP32_PACED_CHUNK_PAUSE: Duration = Duration::from_millis(10);
/// Acima disto o pacote é um quadro `RGB565` completo, enviado sem espera em fatias de 16 KiB.
const ESP32_PACED_MAX_BYTES: usize = 64 * 1024;
/// Arquivo (em `%LOCALAPPDATA%\com.tokibi.desktop`) que, se existir, desliga a aprovação pelo deck e libera a porta COM.
///
/// Serve para gravar o firmware (`idf.py flash`) ou abrir o monitor serial sem fechar o Tokibi.
const DECK_APPROVALS_OFF_FLAG: &str = "deck-approvals-off.flag";

/// Gerenciador thread-safe de sondagem e envio para `Android (ADB)`, `ESP32-S3` e dependências externas dos widgets.
#[derive(Clone)]
pub(crate) struct GadgetsDeviceBridgeHandle {
    status: Arc<Mutex<GadgetsDeviceBridgesStatusV1>>,
    deps: Arc<Mutex<Vec<GadgetsWidgetDependencyStatusV1>>>,
    diagnostics: OperationalLogger,
    /// Sessão serial persistente com o deck (envio de pedidos e leitura das respostas de aprovação).
    link: Arc<Mutex<Option<DeckSerialLink>>>,
    /// Capa do álbum já convertida e quando foi enviada à placa.
    cover: Arc<Mutex<DeckCover>>,
}

impl GadgetsDeviceBridgeHandle {
    /// Cria instância inicial vazia com logging operacional local e sondagem inicial leve das dependências de widgets.
    pub(crate) fn new(diagnostics: OperationalLogger) -> Self {
        let initial_deps = collect_widget_dependency_statuses("", None);
        let link: Arc<Mutex<Option<DeckSerialLink>>> = Arc::new(Mutex::new(None));
        install_approval_listener(&link);
        Self {
            cover: Arc::default(),
            status: Arc::new(Mutex::new(GadgetsDeviceBridgesStatusV1 {
                adb_last_sync_status: "idle".to_owned(),
                esp32_last_transport: "none".to_owned(),
                esp32_last_sync_status: "idle".to_owned(),
                apk_bundled: resolve_tokibi_companion_apk().is_some(),
                apk_install_status: "idle".to_owned(),
                ..Default::default()
            })),
            deps: Arc::new(Mutex::new(initial_deps)),
            diagnostics,
            link,
        }
    }

    /// Retorna cópia em cache do estado atual das dependências externas detectadas para os widgets.
    pub(crate) fn current_dependencies(&self) -> Vec<GadgetsWidgetDependencyStatusV1> {
        let guard = match self.deps.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        guard.clone()
    }

    /// Reavalia localmente todas as dependências da permit-list sem invocar shell externo e atualiza o cache em RAM.
    ///
    /// # Parâmetros
    /// - `adb_override`: caminho opcional configurado para `adb.exe` pelo usuário (entrada).
    ///
    /// # Retorno
    /// Lista atualizada de `GadgetsWidgetDependencyStatusV1` na ordem oficial do catálogo.
    pub(crate) fn probe_widget_dependencies(
        &self,
        adb_override: &str,
    ) -> Vec<GadgetsWidgetDependencyStatusV1> {
        let next = collect_widget_dependency_statuses(adb_override, None);
        let mut guard = match self.deps.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        *guard = next.clone();
        next
    }

    /// Instala silenciosamente via `winget.exe` uma dependência estritamente contida na permit-list fechada do Rust.
    ///
    /// # Parâmetros
    /// - `dependency_id`: identificador curto validado contra `WIDGET_DEPENDENCY_SPECS` (entrada).
    /// - `adb_override`: caminho opcional de `adb.exe` configurado nas preferências (entrada).
    ///
    /// # Retorno
    /// Lista atualizada das dependências quando instalada ou erro fechado em caso de indisponibilidade/falha do `winget`.
    pub(crate) fn install_widget_dependency(
        &self,
        dependency_id: &str,
        adb_override: &str,
    ) -> Result<Vec<GadgetsWidgetDependencyStatusV1>, String> {
        let started = Instant::now();
        let op_id = OperationalLogger::new_operation_id();
        let spec = lookup_widget_dependency_spec(dependency_id)
            .ok_or_else(|| "unknown_widget_dependency".to_owned())?;

        if probe_single_dependency_installed(spec.id, adb_override) {
            return Ok(self.probe_widget_dependencies(adb_override));
        }

        let install_res = run_winget_exact_install(spec.winget_id, WIDGET_DEP_WINGET_INSTALL_TIMEOUT);
        let now_installed = probe_single_dependency_installed(spec.id, adb_override);

        if now_installed {
            let next = collect_widget_dependency_statuses(adb_override, None);
            {
                let mut guard = match self.deps.lock() {
                    Ok(g) => g,
                    Err(poisoned) => poisoned.into_inner(),
                };
                *guard = next.clone();
            }
            let _ = self.diagnostics.record(LogEvent {
                component: "gadgets_dependency_installer",
                event: "gadgets_hub.dependency.install",
                severity: LogSeverity::Info,
                operation_id: &op_id,
                stage: "winget_install",
                outcome: "succeeded",
                error_code: None,
                provider_id: Some(spec.id),
                platform_code: None,
                duration_ms: Some(started.elapsed().as_millis() as u64),
            });
            return Ok(next);
        }

        let err_code = match install_res {
            Err(code) => code,
            Ok(()) => "dependency_not_detected_after_install",
        };
        let next = collect_widget_dependency_statuses(adb_override, Some((spec.id, err_code)));
        {
            let mut guard = match self.deps.lock() {
                Ok(g) => g,
                Err(poisoned) => poisoned.into_inner(),
            };
            *guard = next;
        }
        let _ = self.diagnostics.record(LogEvent {
            component: "gadgets_dependency_installer",
            event: "gadgets_hub.dependency.install",
            severity: LogSeverity::Warn,
            operation_id: &op_id,
            stage: "winget_install",
            outcome: "failed",
            error_code: Some(err_code),
            provider_id: Some(spec.id),
            platform_code: None,
            duration_ms: Some(started.elapsed().as_millis() as u64),
        });
        Err(err_code.to_owned())
    }

    /// Registra qual página da placa está em exibição, para o Painel acompanhar o arrasto feito na própria placa.
    ///
    /// # Parâmetros
    /// - `page_id`: identificador da página da placa que o PC passou a enviar (entrada).
    pub(crate) fn set_esp32_board_page(&self, page_id: &str) {
        let mut guard = match self.status.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        if guard.esp32_board_page_id != page_id {
            page_id.clone_into(&mut guard.esp32_board_page_id);
        }
    }

    /// Retorna cópia atual sanitizada do estado das bridges sem bloquear hardware externo.
    pub(crate) fn current_status(&self) -> GadgetsDeviceBridgesStatusV1 {
        let guard = match self.status.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        guard.clone()
    }

    /// Sonda `adb.exe` / aparelhos USB autorizados e portas seriais Win32 ativas sem modificar estado externo.
    ///
    /// # Parâmetros
    /// - `conn`: preferências configuradas pelo usuário (`adbPath`, etc., entrada).
    ///
    /// # Retorno
    /// Snapshot atualizado das portas COM e aparelhos ADB encontrados.
    pub(crate) fn probe_bridges(
        &self,
        conn: &GadgetsConnectionConfigV1,
    ) -> GadgetsDeviceBridgesStatusV1 {
        let started = Instant::now();
        let op_id = OperationalLogger::new_operation_id();

        let adb_exe = resolve_adb_executable(&conn.adb_path);
        let apk_bundled = resolve_tokibi_companion_apk().is_some();
        let serial_ports = list_windows_serial_ports();
        let (adb_available, detected_adb_path, mut adb_devices, adb_status, adb_err) = match adb_exe {
            Some(ref exe_path) => {
                ensure_adb_server_started(exe_path);
                match run_adb_devices_probe(exe_path) {
                    Ok(devices) => {
                        let st = if devices.iter().any(|d| d.state == "device") {
                            "ready".to_owned()
                        } else {
                            "no_device".to_owned()
                        };
                        (
                            true,
                            sanitize_plain_text(&exe_path.to_string_lossy(), 200),
                            devices,
                            st,
                            None,
                        )
                    }
                    Err(code) => (
                        true,
                        sanitize_plain_text(&exe_path.to_string_lossy(), 200),
                        Vec::new(),
                        "error".to_owned(),
                        Some(code),
                    ),
                }
            }
            None => (
                false,
                String::new(),
                Vec::new(),
                "adb_missing".to_owned(),
                Some("adb_executable_not_found"),
            ),
        };

        if let Some(ref exe_path) = adb_exe {
            // Verifica túneis adb reverse já ativos nos aparelhos autorizados para refletir estado real na UI.
            for dev in &mut adb_devices {
                if dev.state == "device" {
                    dev.reverse_bound = is_device_reverse_bound(exe_path, &dev.serial);
                }
            }
        }

        let apk_installed_on_target = match (adb_exe.as_ref(), adb_devices.iter().find(|d| d.state == "device")) {
            (Some(exe), Some(dev)) => {
                let wanted = sanitize_adb_serial(&conn.selected_adb_serial)
                    .ok()
                    .filter(|s| !s.is_empty())
                    .unwrap_or_else(|| dev.serial.clone());
                is_tokibi_apk_installed_on_device(exe, &wanted)
            }
            _ => false,
        };

        let _ = self.diagnostics.record(LogEvent {
            component: "gadgets_device_bridge",
            event: "gadgets_hub.bridge.probe",
            severity: if adb_err.is_none() {
                LogSeverity::Info
            } else {
                LogSeverity::Warn
            },
            operation_id: &op_id,
            stage: "probe",
            outcome: if adb_err.is_none() {
                "completed"
            } else {
                "degraded"
            },
            error_code: adb_err,
            provider_id: Some("adb_serial"),
            platform_code: Some((serial_ports.len() as i64) * 100 + adb_devices.len() as i64),
            duration_ms: Some(started.elapsed().as_millis() as u64),
        });

        let mut guard = match self.status.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        guard.detected_adb_path = detected_adb_path;
        guard.adb_available = adb_available;
        guard.adb_devices = adb_devices;
        guard.adb_last_sync_status = adb_status;
        guard.adb_last_error_code = adb_err.map(str::to_owned);
        guard.serial_ports = serial_ports;
        guard.apk_bundled = apk_bundled;
        guard.apk_installed_on_target = apk_installed_on_target;
        guard.clone()
    }

    /// Pareia o aparelho Android via USB `adb reverse tcp:<remote> tcp:<local>`,
    /// instala automaticamente o `.apk` oficial embutido caso ausente (quando `auto_install_apk = true`)
    /// e opcionalmente abre a página no WebView do aplicativo companheiro.
    ///
    /// # Parâmetros
    /// - `conn`: preferências ADB configuradas (`adbPath`, `selectedAdbSerial`, `adbReversePort`, entrada).
    /// - `loopback_port`: porta real onde o listener HTTP `127.0.0.1` do Tokibi está ativo (entrada).
    /// - `active_page_id`: página atual sanitizada selecionada para exibição imediata no Android (entrada).
    /// - `open_on_device`: força lançamento seguro da URL loopback local `am start ...VIEW` (entrada).
    /// - `auto_install_apk`: quando `true`, instala `tokibi-companion.apk` antes de abrir caso ainda não esteja no celular (entrada).
    ///
    /// # Retorno
    /// Estado atualizado das bridges em `Ok(...)` ou código de erro estável na falha.
    pub(crate) fn sync_adb_device(
        &self,
        conn: &GadgetsConnectionConfigV1,
        loopback_port: u16,
        active_page_id: &str,
        open_on_device: bool,
        auto_install_apk: bool,
    ) -> Result<GadgetsDeviceBridgesStatusV1, String> {
        let started = Instant::now();
        let op_id = OperationalLogger::new_operation_id();

        let Some(adb_exe) = resolve_adb_executable(&conn.adb_path) else {
            self.record_adb_failure(&op_id, "adb_missing", "adb_executable_not_found", started);
            return Err("adb_executable_not_found".to_owned());
        };
        ensure_adb_server_started(&adb_exe);
        let mut devices = run_adb_devices_probe(&adb_exe).map_err(|e| {
            self.record_adb_failure(&op_id, "error", e, started);
            e.to_owned()
        })?;

        let selected = sanitize_adb_serial(&conn.selected_adb_serial).unwrap_or_default();
        let target_serial = if !selected.is_empty() {
            devices
                .iter()
                .find(|d| d.serial == selected && d.state == "device")
                .map(|d| d.serial.clone())
        } else {
            devices
                .iter()
                .find(|d| d.state == "device")
                .map(|d| d.serial.clone())
        };

        let Some(serial) = target_serial else {
            let err_code = if devices.iter().any(|d| d.state == "unauthorized") {
                "adb_device_unauthorized"
            } else {
                "adb_no_online_device"
            };
            {
                let mut guard = match self.status.lock() {
                    Ok(g) => g,
                    Err(poisoned) => poisoned.into_inner(),
                };
                guard.adb_available = true;
                guard.detected_adb_path = sanitize_plain_text(&adb_exe.to_string_lossy(), 200);
                guard.adb_devices = devices;
                guard.adb_last_sync_status = "no_device".to_owned();
                guard.adb_last_error_code = Some(err_code.to_owned());
            }
            self.record_adb_failure(&op_id, "no_device", err_code, started);
            return Err(err_code.to_owned());
        };

        let mut apk_installed = is_tokibi_apk_installed_on_device(&adb_exe, &serial);
        let apk_bundled = resolve_tokibi_companion_apk();
        if !apk_installed && auto_install_apk {
            if let Some(ref apk_path) = apk_bundled {
                let apk_arg = apk_path.to_string_lossy().into_owned();
                if let Err(code) = install_apk_with_signature_fallback(&adb_exe, &serial, &apk_arg) {
                    let mut guard = match self.status.lock() {
                        Ok(g) => g,
                        Err(poisoned) => poisoned.into_inner(),
                    };
                    guard.adb_available = true;
                    guard.detected_adb_path = sanitize_plain_text(&adb_exe.to_string_lossy(), 200);
                    guard.adb_devices = devices;
                    guard.apk_bundled = true;
                    guard.apk_install_status = "error".to_owned();
                    guard.apk_last_error_code = Some(code.to_owned());
                    self.record_adb_failure(&op_id, "error", code, started);
                    return Err(code.to_owned());
                }
                apk_installed = true;
            }
        }

        let local_port = loopback_port.max(1024);
        let remote_port = if conn.adb_reverse_port >= 1024 {
            conn.adb_reverse_port
        } else {
            local_port
        };
        let remote_spec = format!("tcp:{remote_port}");
        let local_spec = format!("tcp:{local_port}");
        if let Err(code) = run_adb_bounded(
            &adb_exe,
            &["-s", &serial, "reverse", &remote_spec, &local_spec],
        ) {
            self.record_adb_failure(&op_id, "error", code, started);
            return Err(code.to_owned());
        }

        if open_on_device || conn.adb_auto_open_url {
            let clean_page: String = active_page_id
                .chars()
                .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_'))
                .take(48)
                .collect();
            let page_suffix = if clean_page.is_empty() {
                "home".to_owned()
            } else {
                clean_page
            };
            let deep_link = format!("tokibi://companion?page={page_suffix}");
            let host_extra = format!("http://127.0.0.1:{remote_port}");
            let launched_apk = if apk_installed {
                run_adb_bounded(
                    &adb_exe,
                    &[
                        "-s",
                        &serial,
                        "shell",
                        "am",
                        "start",
                        "-a",
                        "android.intent.action.VIEW",
                        "-n",
                        "com.tokibi.companion/.MainActivity",
                        "-d",
                        &deep_link,
                        "--es",
                        "tokibi_host",
                        &host_extra,
                    ],
                )
                .is_ok()
            } else {
                false
            };
            if !launched_apk {
                apk_installed = false;
                let browser_url = format!("http://127.0.0.1:{remote_port}/?page={page_suffix}");
                let _ = run_adb_bounded(
                    &adb_exe,
                    &[
                        "-s",
                        &serial,
                        "shell",
                        "am",
                        "start",
                        "-a",
                        "android.intent.action.VIEW",
                        "-d",
                        &browser_url,
                    ],
                );
            }
        }

        for d in &mut devices {
            if d.serial == serial {
                d.reverse_bound = true;
            }
        }

        let _ = self.diagnostics.record(LogEvent {
            component: "gadgets_device_bridge",
            event: "gadgets_hub.bridge.adb_sync",
            severity: LogSeverity::Info,
            operation_id: &op_id,
            stage: "reverse",
            outcome: "succeeded",
            error_code: None,
            provider_id: Some("adb"),
            platform_code: Some(i64::from(remote_port)),
            duration_ms: Some(started.elapsed().as_millis() as u64),
        });

        let mut guard = match self.status.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        guard.adb_available = true;
        guard.detected_adb_path = sanitize_plain_text(&adb_exe.to_string_lossy(), 200);
        guard.adb_devices = devices;
        guard.adb_last_sync_epoch = Some(current_unix_epoch_seconds());
        guard.adb_last_sync_status = "synced".to_owned();
        guard.adb_last_error_code = None;
        guard.apk_bundled = apk_bundled.is_some();
        guard.apk_installed_on_target = apk_installed;
        if apk_installed {
            guard.apk_install_status = "installed".to_owned();
            guard.apk_last_error_code = None;
        }
        Ok(guard.clone())
    }

    /// Instala o pacote oficial `Google.PlatformTools` (`adb.exe`) sem shell via `winget.exe` com argumentos estáticos.
    ///
    /// # Parâmetros
    /// - `conn`: configuração atual das bridges usada para sondar dispositivos após a instalação (entrada).
    ///
    /// # Retorno
    /// Snapshot atualizado das bridges com `adbAvailable = true` ou código de erro fechado.
    pub(crate) fn install_adb_platform_tools(
        &self,
        conn: &GadgetsConnectionConfigV1,
    ) -> Result<GadgetsDeviceBridgesStatusV1, String> {
        let started = Instant::now();
        let op_id = OperationalLogger::new_operation_id();

        if resolve_adb_executable(&conn.adb_path).is_some() || resolve_adb_executable("").is_some() {
            let _ = self.probe_widget_dependencies(&conn.adb_path);
            return Ok(self.probe_bridges(conn));
        }

        let install_res = run_winget_exact_install("Google.PlatformTools", ADB_WINGET_INSTALL_TIMEOUT);

        if resolve_adb_executable("").is_some() {
            let _ = self.probe_widget_dependencies(&conn.adb_path);
            let _ = self.diagnostics.record(LogEvent {
                component: "gadgets_device_bridge",
                event: "gadgets_hub.bridge.install_adb_tools",
                severity: LogSeverity::Info,
                operation_id: &op_id,
                stage: "winget_install",
                outcome: "succeeded",
                error_code: None,
                provider_id: Some("winget"),
                platform_code: None,
                duration_ms: Some(started.elapsed().as_millis() as u64),
            });
            return Ok(self.probe_bridges(conn));
        }

        let code = install_res.err().unwrap_or("adb_platform_tools_install_failed");
        self.record_adb_failure(&op_id, "error", code, started);
        Err(code.to_owned())
    }

    /// Instala o pacote oficial `.apk` companheiro (`com.tokibi.companion`) no Android conectado via `adb install -r`
    /// e já vincula o túnel `adb reverse` para a porta loopback ativa do Desktop.
    ///
    /// # Parâmetros
    /// - `conn`: configuração atual das bridges (`adbPath`, `selectedAdbSerial`, `adbReversePort`, entrada).
    /// - `loopback_port`: porta loopback HTTP ativa no Desktop (`1024..=65534`, entrada).
    ///
    /// # Retorno
    /// Snapshot atualizado com `apkInstalledOnTarget = true` ou código de falha estável.
    pub(crate) fn install_android_apk(
        &self,
        conn: &GadgetsConnectionConfigV1,
        loopback_port: u16,
    ) -> Result<GadgetsDeviceBridgesStatusV1, String> {
        let started = Instant::now();
        let op_id = OperationalLogger::new_operation_id();

        let Some(apk_path) = resolve_tokibi_companion_apk() else {
            let mut guard = match self.status.lock() {
                Ok(g) => g,
                Err(poisoned) => poisoned.into_inner(),
            };
            guard.apk_bundled = false;
            guard.apk_install_status = "error".to_owned();
            guard.apk_last_error_code = Some("android_apk_not_built".to_owned());
            return Err("android_apk_not_built".to_owned());
        };
        let Some(adb_exe) = resolve_adb_executable(&conn.adb_path) else {
            self.record_adb_failure(&op_id, "adb_missing", "adb_executable_not_found", started);
            return Err("adb_executable_not_found".to_owned());
        };
        ensure_adb_server_started(&adb_exe);
        let mut devices = run_adb_devices_probe(&adb_exe).map_err(|e| {
            self.record_adb_failure(&op_id, "error", e, started);
            e.to_owned()
        })?;
        let selected = sanitize_adb_serial(&conn.selected_adb_serial).unwrap_or_default();
        let target_serial = if !selected.is_empty() {
            devices
                .iter()
                .find(|d| d.serial == selected && d.state == "device")
                .map(|d| d.serial.clone())
        } else {
            devices
                .iter()
                .find(|d| d.state == "device")
                .map(|d| d.serial.clone())
        };
        let Some(serial) = target_serial else {
            let err_code = if devices.iter().any(|d| d.state == "unauthorized") {
                "adb_device_unauthorized"
            } else {
                "adb_no_online_device"
            };
            let mut guard = match self.status.lock() {
                Ok(g) => g,
                Err(poisoned) => poisoned.into_inner(),
            };
            guard.adb_available = true;
            guard.adb_devices = devices;
            guard.apk_bundled = true;
            guard.apk_install_status = "error".to_owned();
            guard.apk_last_error_code = Some(err_code.to_owned());
            return Err(err_code.to_owned());
        };

        let apk_arg = apk_path.to_string_lossy().into_owned();
        if let Err(code) = install_apk_with_signature_fallback(&adb_exe, &serial, &apk_arg) {
            let mut guard = match self.status.lock() {
                Ok(g) => g,
                Err(poisoned) => poisoned.into_inner(),
            };
            guard.apk_bundled = true;
            guard.apk_install_status = "error".to_owned();
            guard.apk_last_error_code = Some(code.to_owned());
            self.record_adb_failure(&op_id, "error", code, started);
            return Err(code.to_owned());
        }

        let local_port = loopback_port.max(1024);
        let remote_port = if conn.adb_reverse_port >= 1024 {
            conn.adb_reverse_port
        } else {
            local_port
        };
        let remote_spec = format!("tcp:{remote_port}");
        let local_spec = format!("tcp:{local_port}");
        let reverse_ok = run_adb_bounded(
            &adb_exe,
            &["-s", &serial, "reverse", &remote_spec, &local_spec],
        )
        .is_ok();
        if reverse_ok {
            for dev in &mut devices {
                if dev.serial == serial {
                    dev.reverse_bound = true;
                }
            }
        }

        let _ = self.diagnostics.record(LogEvent {
            component: "gadgets_device_bridge",
            event: "gadgets_hub.bridge.adb_install_apk",
            severity: LogSeverity::Info,
            operation_id: &op_id,
            stage: "install",
            outcome: "succeeded",
            error_code: None,
            provider_id: Some("adb"),
            platform_code: None,
            duration_ms: Some(started.elapsed().as_millis() as u64),
        });

        let mut guard = match self.status.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        guard.adb_available = true;
        guard.detected_adb_path = sanitize_plain_text(&adb_exe.to_string_lossy(), 200);
        guard.adb_devices = devices;
        if reverse_ok {
            guard.adb_last_sync_status = "synced".to_owned();
            guard.adb_last_sync_epoch = Some(current_unix_epoch_seconds());
        }
        guard.apk_bundled = true;
        guard.apk_installed_on_target = true;
        guard.apk_install_status = "installed".to_owned();
        guard.apk_last_error_code = None;
        Ok(guard.clone())
    }

    /// Renderiza a página em quadro `480×320 RGB565` (ou JSON compacto `TKB1`) e envia ao `ESP32-S3` via Serial COM ou Wi-Fi TCP.
    ///
    /// # Parâmetros
    /// - `page`: página selecionada no configurador do Hub (entrada).
    /// - `config`: configuração persistida completa incluindo tema e bridge `connection` (entrada).
    /// - `signals`: sinais ao vivo de clima, mídia, foco e Companion `1:1` (entrada).
    /// - `system`: telemetria nativa Windows atual (entrada).
    /// - `hhmm`: relógio local `"HH:MM"` formatado (entrada).
    /// - `frame_format_override`: formato opcional (`"rgb565_full"` ou `"state_json"`, entrada).
    ///
    /// # Retorno
    /// Estado atualizado com transporte utilizado, porta/host e bytes enviados.
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn push_esp32_frame(
        &self,
        page: &GadgetsPageV1,
        config: &GadgetsPersistedConfigV1,
        signals: &GadgetsLiveSignalsV1,
        system: &GadgetsSystemTelemetryV1,
        hhmm: &str,
        frame_format_override: Option<&str>,
    ) -> Result<GadgetsDeviceBridgesStatusV1, String> {
        let started = Instant::now();
        let op_id = OperationalLogger::new_operation_id();
        let conn = &config.general.connection;
        let fmt = frame_format_override
            .filter(|s| !s.trim().is_empty())
            .unwrap_or(&conn.esp32_frame_format);
        let mut packet = build_esp32_wire_packet(fmt, page, config, signals, system, hhmm)
            .map_err(str::to_owned)?;
        // O deck só entende o estado em JSON; nele segue também o quadro de agentes (pacote 0x06).
        if fmt.trim().eq_ignore_ascii_case("state_json") {
            packet.extend(deck_board().encode_packet(current_unix_epoch_seconds()));
            // Com o app mandando o estado do pet, segue também o pacote 0x07 (a placa passa ao modo conectado).
            if let Some(pet) = deck_pet().encode_packet() {
                packet.extend(pet);
            }
        }
        // Capa do álbum (pacote 0x08): só quando a página mostra mídia, na troca de faixa e de tempos em tempos.
        let art_sent = fmt
            .trim()
            .eq_ignore_ascii_case("state_json")
            .then(|| self.cover.lock().ok()?.packet_for(page, signals))
            .flatten();
        if let Some((_, art)) = &art_sent {
            packet.extend_from_slice(art);
        }
        // Capa que o PC não conseguiu converter: sem isso a placa só mostra o quadrado lilás e ninguém sabe o motivo.
        if let Some(code) = self.cover.lock().ok().and_then(|mut cover| cover.take_failure()) {
            let _ = self.diagnostics.record(LogEvent {
                component: "gadgets_device_bridge",
                event: "gadgets_hub.bridge.esp32_cover",
                severity: LogSeverity::Warn,
                operation_id: &op_id,
                stage: "decode",
                outcome: "failed",
                error_code: Some(code),
                provider_id: Some("esp32_s3"),
                platform_code: None,
                duration_ms: None,
            });
        }
        let packet_bytes = u32::try_from(packet.len()).unwrap_or(u32::MAX);

        let serial_ports = list_windows_serial_ports();
        let resolved_port = if !conn.esp32_serial_port.trim().is_empty() {
            sanitize_serial_port_name(&conn.esp32_serial_port).ok()
        } else {
            serial_ports.first().map(|p| p.port_name.clone())
        };
        let resolved_wifi_host = sanitize_ping_host(&conn.esp32_wifi_host).unwrap_or_default();
        let wifi_port = if conn.esp32_wifi_port >= 1024 {
            conn.esp32_wifi_port
        } else {
            8_765
        };

        let mode = conn.esp32_transport.as_str();
        let use_serial = match mode {
            "serial" => true,
            "wifi" => false,
            _ => resolved_port.is_some(),
        };

        let (transport_name, target_label, send_res) = if use_serial {
            if let Some(port) = resolved_port {
                let baud = sanitize_esp32_baud_rate(conn.esp32_baud_rate);
                let res = self.write_serial_via_link(&port, baud, &packet);
                ("serial".to_owned(), port, res)
            } else {
                (
                    "none".to_owned(),
                    String::new(),
                    Err("esp32_serial_port_not_found"),
                )
            }
        } else if !resolved_wifi_host.is_empty() {
            let label = format!("{resolved_wifi_host}:{wifi_port}");
            let res = write_wifi_tcp_frame(&resolved_wifi_host, wifi_port, &packet);
            ("wifi".to_owned(), label, res)
        } else {
            (
                "none".to_owned(),
                String::new(),
                Err("esp32_no_transport_target"),
            )
        };

        match send_res {
            Ok(()) => {
                if let (Some((art_id, _)), Ok(mut cover)) = (&art_sent, self.cover.lock()) {
                    cover.mark_sent(*art_id);
                }
                let _ = self.diagnostics.record(LogEvent {
                    component: "gadgets_device_bridge",
                    event: "gadgets_hub.bridge.esp32_push",
                    severity: LogSeverity::Info,
                    operation_id: &op_id,
                    stage: if transport_name == "serial" {
                        "serial_write"
                    } else {
                        "wifi_tcp_write"
                    },
                    outcome: "succeeded",
                    error_code: None,
                    provider_id: Some("esp32_s3"),
                    platform_code: Some(i64::from(packet_bytes)),
                    duration_ms: Some(started.elapsed().as_millis() as u64),
                });
                let mut guard = match self.status.lock() {
                    Ok(g) => g,
                    Err(poisoned) => poisoned.into_inner(),
                };
                guard.serial_ports = serial_ports;
                guard.esp32_last_sync_epoch = Some(current_unix_epoch_seconds());
                guard.esp32_last_transport = transport_name;
                guard.esp32_last_target = target_label;
                guard.esp32_last_bytes = packet_bytes;
                guard.esp32_last_sync_status = "sent".to_owned();
                guard.esp32_last_error_code = None;
                Ok(guard.clone())
            }
            Err(code) => {
                // A placa pode ter reiniciado ou trocado de cabo: a próxima entrega leva a capa de novo.
                if let Ok(mut cover) = self.cover.lock() {
                    cover.forget_sent();
                }
                let _ = self.diagnostics.record(LogEvent {
                    component: "gadgets_device_bridge",
                    event: "gadgets_hub.bridge.esp32_push",
                    severity: LogSeverity::Warn,
                    operation_id: &op_id,
                    stage: "write",
                    outcome: "failed",
                    error_code: Some(code),
                    provider_id: Some("esp32_s3"),
                    platform_code: Some(i64::from(packet_bytes)),
                    duration_ms: Some(started.elapsed().as_millis() as u64),
                });
                let mut guard = match self.status.lock() {
                    Ok(g) => g,
                    Err(poisoned) => poisoned.into_inner(),
                };
                guard.serial_ports = serial_ports;
                guard.esp32_last_transport = transport_name;
                guard.esp32_last_target = target_label;
                guard.esp32_last_sync_status = if code.contains("not_found") || code.contains("no_transport") {
                    "no_target".to_owned()
                } else {
                    "error".to_owned()
                };
                guard.esp32_last_error_code = Some(code.to_owned());
                Err(code.to_owned())
            }
        }
    }

    /// Indica se o envio automático ao deck pode rodar agora: porta serial escolhida pelo usuário e sem a chave de desligar.
    ///
    /// Não registra log nem abre a porta, para poder ser consultado com frequência.
    pub(crate) fn esp32_autopush_ready(&self, config: &GadgetsPersistedConfigV1) -> bool {
        if deck_approvals_disabled_by_flag() {
            return false;
        }
        let conn = &config.general.connection;
        if conn.esp32_transport.as_str() == "wifi" {
            return false;
        }
        // Só envia sozinho para a porta que o usuário escolheu: nunca adivinha, para não escrever em
        // outro dispositivo serial (Arduino, adaptador etc.).
        !conn.esp32_serial_port.trim().is_empty()
            && sanitize_serial_port_name(&conn.esp32_serial_port).is_ok()
    }

    /// Envia o pacote pela sessão serial persistente, abrindo-a (ou reabrindo-a) quando necessário.
    ///
    /// Mantém a porta aberta para ler as respostas de aprovação do deck. Se o arquivo
    /// [`DECK_APPROVALS_OFF_FLAG`] existir, usa o envio pontual antigo (abre, grava, fecha) e libera a porta.
    fn write_serial_via_link(&self, port: &str, baud: u32, packet: &[u8]) -> Result<(), &'static str> {
        if deck_approvals_disabled_by_flag() {
            approval_broker().set_enabled(false);
            approval_broker().set_deck_online(false);
            if let Ok(mut guard) = self.link.lock() {
                *guard = None;
            }
            return write_serial_frame_win32(port, baud, packet);
        }
        approval_broker().set_enabled(true);

        let result = {
            let mut guard = match self.link.lock() {
                Ok(g) => g,
                Err(poisoned) => poisoned.into_inner(),
            };
            let reusable = guard
                .as_ref()
                .is_some_and(|l| l.is_alive() && l.matches(port, baud));
            let opened = if reusable {
                Ok(())
            } else {
                // Descarta a sessão antiga (o `Drop` sinaliza parada à thread leitora) antes de reabrir.
                *guard = None;
                DeckSerialLink::open(port, baud).map(|l| *guard = Some(l))
            };
            let written = match (opened, guard.as_ref()) {
                (Ok(()), Some(l)) => l.write(packet),
                (Err(code), _) => Err(code),
                (Ok(()), None) => Err("esp32_link_missing"),
            };
            if written.is_err() {
                *guard = None;
            }
            written
        };
        // Fora do lock: `set_deck_online(false)` cancela pedidos e o ouvinte volta a travar `link`.
        approval_broker().set_deck_online(result.is_ok());
        result
    }

    /// Registra falha ou ausência de dispositivo ADB no logger operacional local sem dados pessoais.
    ///
    /// # Parâmetros
    /// - `op_id`: identificador correlacionado da operação (entrada).
    /// - `status`: desfecho resumido (`"adb_missing"`, `"no_device"` ou `"error"`, entrada).
    /// - `err_code`: código estável fechado da falha (entrada).
    /// - `started`: instante inicial para calcular duração total em ms (entrada).
    fn record_adb_failure(
        &self,
        op_id: &str,
        status: &'static str,
        err_code: &'static str,
        started: Instant,
    ) {
        let _ = self.diagnostics.record(LogEvent {
            component: "gadgets_device_bridge",
            event: "gadgets_hub.bridge.adb_sync",
            severity: LogSeverity::Warn,
            operation_id: op_id,
            stage: "reverse",
            outcome: status,
            error_code: Some(err_code),
            provider_id: Some("adb"),
            platform_code: None,
            duration_ms: Some(started.elapsed().as_millis() as u64),
        });
    }
}

/// Resolve caminho seguro e existente do binário `adb.exe` sem abrir shell nem aceitar caminhos UNC.
fn resolve_adb_executable(configured_path: &str) -> Option<PathBuf> {
    if let Ok(clean) = sanitize_adb_executable_path(configured_path) {
        if !clean.is_empty() {
            let p = PathBuf::from(clean);
            if p.is_file() {
                return Some(p);
            }
            return None;
        }
    } else if !configured_path.trim().is_empty() {
        return None;
    }

    let mut candidates = Vec::new();
    for env_key in ["ANDROID_HOME", "ANDROID_SDK_ROOT"] {
        if let Some(sdk_dir) = std::env::var_os(env_key) {
            candidates.push(PathBuf::from(sdk_dir).join("platform-tools").join("adb.exe"));
        }
    }
    if let Some(local_app) = std::env::var_os("LOCALAPPDATA") {
        let local_root = PathBuf::from(local_app);
        candidates.push(local_root.join("Android").join("Sdk").join("platform-tools").join("adb.exe"));
        candidates.push(local_root.join("Microsoft").join("WinGet").join("Links").join("adb.exe"));
        candidates.push(local_root.join("Tokibi").join("platform-tools").join("adb.exe"));
        // Procura também na pasta direta de pacotes do WinGet caso o link em `WinGet\Links` ainda não exista.
        let winget_pkgs = local_root.join("Microsoft").join("WinGet").join("Packages");
        if let Ok(entries) = std::fs::read_dir(&winget_pkgs) {
            for entry in entries.flatten() {
                let name = entry.file_name();
                if name
                    .to_string_lossy()
                    .to_ascii_lowercase()
                    .starts_with("google.platformtools")
                {
                    candidates.push(entry.path().join("platform-tools").join("adb.exe"));
                }
            }
        }
    }
    if let Some(user_home) = std::env::var_os("USERPROFILE") {
        let home_root = PathBuf::from(user_home);
        candidates.push(home_root.join("scoop").join("shims").join("adb.exe"));
        candidates.push(home_root.join("scoop").join("apps").join("adb").join("current").join("adb.exe"));
    }
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            candidates.push(exe_dir.join("resources").join("platform-tools").join("adb.exe"));
            candidates.push(exe_dir.join("resources").join("adb.exe"));
        }
    }
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    candidates.push(manifest_dir.join("resources").join("platform-tools").join("adb.exe"));
    candidates.push(manifest_dir.join("resources").join("adb.exe"));
    candidates.push(PathBuf::from(r"C:\Program Files\Android\Android Studio\platform-tools\adb.exe"));
    candidates.push(PathBuf::from(r"C:\Android\platform-tools\adb.exe"));
    candidates.push(PathBuf::from(r"C:\platform-tools\adb.exe"));
    if let Some(path_var) = std::env::var_os("PATH") {
        // Inspeciona somente entradas locais do PATH que contenham `adb.exe` regular (ignora UNC).
        for entry in std::env::split_paths(&path_var) {
            let s = entry.to_string_lossy();
            if s.starts_with(r"\\") {
                continue;
            }
            candidates.push(entry.join("adb.exe"));
        }
    }
    candidates.into_iter().find(|p| p.is_file())
}

/// Resolve caminho local seguro do `winget.exe` sem recorrer a shell nem caminhos UNC.
///
/// # Retorno
/// `Some(PathBuf)` quando `winget.exe` é encontrado em `%LOCALAPPDATA%\Microsoft\WindowsApps` ou no `PATH`.
fn resolve_winget_executable() -> Option<PathBuf> {
    let mut candidates = Vec::new();
    if let Some(local_app) = std::env::var_os("LOCALAPPDATA") {
        candidates.push(
            PathBuf::from(local_app)
                .join("Microsoft")
                .join("WindowsApps")
                .join("winget.exe"),
        );
    }
    if let Some(path_var) = std::env::var_os("PATH") {
        // Verifica apenas pastas locais do PATH ignorando caminhos de rede UNC.
        for entry in std::env::split_paths(&path_var) {
            let s = entry.to_string_lossy();
            if s.starts_with(r"\\") {
                continue;
            }
            candidates.push(entry.join("winget.exe"));
        }
    }
    candidates.into_iter().find(|p| p.is_file())
}

/// Executa `winget.exe install --id <package_id>` de modo silencioso e sem shell para pacotes da permit-list.
///
/// # Parâmetros
/// - `package_id`: identificador exato de pacote validado em tabela estática Rust (entrada).
/// - `timeout`: prazo máximo aguardado antes de cancelar o instalador (entrada).
///
/// # Retorno
/// `Ok(())` quando o `winget` terminou sem erro ou código fechado (`winget_not_found`, `winget_command_failed`, etc.).
fn run_winget_exact_install(package_id: &str, timeout: Duration) -> Result<(), &'static str> {
    let Some(winget_exe) = resolve_winget_executable() else {
        return Err("winget_not_found");
    };
    run_process_with_timeout(
        &winget_exe,
        &[
            "install",
            "--id",
            package_id,
            "--exact",
            "--silent",
            "--accept-package-agreements",
            "--accept-source-agreements",
            "--disable-interactivity",
        ],
        timeout,
        "winget",
    )
    .map(|_| ())
}

/// Constrói a lista de status de todas as dependências externas da permit-list para envio seguro ao frontend.
///
/// # Parâmetros
/// - `adb_override`: caminho opcional configurado para o executável `adb.exe` (entrada).
/// - `failed`: par opcional `(dependency_id, error_code)` referente a tentativa recém-falhada (entrada).
///
/// # Retorno
/// Vetor na mesma ordem de `WIDGET_DEPENDENCY_SPECS` indicando instalação atual e links oficiais.
fn collect_widget_dependency_statuses(
    adb_override: &str,
    failed: Option<(&str, &str)>,
) -> Vec<GadgetsWidgetDependencyStatusV1> {
    let mut out = Vec::with_capacity(WIDGET_DEPENDENCY_SPECS.len());
    // Percorre todas as dependências auditadas da permit-list para produzir o retrato de instalação da máquina.
    for spec in WIDGET_DEPENDENCY_SPECS {
        out.push(build_single_dependency_status(spec, adb_override, failed));
    }
    out
}

/// Monta o registro serializável de uma entrada individual da permit-list de dependências.
fn build_single_dependency_status(
    spec: &GadgetsWidgetDependencySpec,
    adb_override: &str,
    failed: Option<(&str, &str)>,
) -> GadgetsWidgetDependencyStatusV1 {
    let installed = probe_single_dependency_installed(spec.id, adb_override);
    let err_code = if installed {
        None
    } else {
        failed.and_then(|(fid, code)| {
            if fid == spec.id {
                Some(code.to_owned())
            } else {
                None
            }
        })
    };
    let status = if installed {
        "installed".to_owned()
    } else if err_code.is_some() {
        "failed".to_owned()
    } else {
        "missing".to_owned()
    };
    GadgetsWidgetDependencyStatusV1 {
        id: spec.id.to_owned(),
        name: spec.name.to_owned(),
        winget_id: spec.winget_id.to_owned(),
        download_url: spec.download_url.to_owned(),
        post_install_note: spec.post_install_note.to_owned(),
        installed,
        status,
        last_error_code: err_code,
    }
}

/// Procura um binário apenas em diretórios locais do `PATH` e na pasta de links do `WinGet` (sem UNC nem shell).
fn find_in_local_path_or_winget_links(bin_names: &[&str]) -> bool {
    if let Some(local_app) = std::env::var_os("LOCALAPPDATA") {
        let links_dir = PathBuf::from(&local_app)
            .join("Microsoft")
            .join("WinGet")
            .join("Links");
        let win_apps_dir = PathBuf::from(local_app)
            .join("Microsoft")
            .join("WindowsApps");
        // Confere atalhos criados pelo WinGet e WindowsApps antes mesmo de reiniciar variáveis de ambiente.
        for bin in bin_names {
            if links_dir.join(bin).is_file() || win_apps_dir.join(bin).is_file() {
                return true;
            }
        }
    }
    if let Some(path_var) = std::env::var_os("PATH") {
        // Inspeciona pastas do PATH ignorando caminhos de rede UNC (`\\servidor\...`).
        for entry in std::env::split_paths(&path_var) {
            if entry.to_string_lossy().starts_with(r"\\") {
                continue;
            }
            for bin in bin_names {
                if entry.join(bin).is_file() {
                    return true;
                }
            }
        }
    }
    false
}

/// Verifica se qualquer caminho absoluto conhecido existe como arquivo regular na máquina Windows.
fn any_regular_file(paths: &[PathBuf]) -> bool {
    paths.iter().any(|p| p.is_file())
}

/// Sonda localmente se uma dependência fechada está presente em caminhos padrão de instalação ou `PATH`.
///
/// # Parâmetros
/// - `dependency_id`: chave da dependência em `WIDGET_DEPENDENCY_SPECS` (entrada).
/// - `adb_override`: caminho opcional do executável `adb.exe` configurado (entrada).
///
/// # Retorno
/// `true` quando um executável compatível é encontrado em disco local.
fn probe_single_dependency_installed(dependency_id: &str, adb_override: &str) -> bool {
    let local_app = std::env::var_os("LOCALAPPDATA").map(PathBuf::from);
    let app_data = std::env::var_os("APPDATA").map(PathBuf::from);
    let user_home = std::env::var_os("USERPROFILE").map(PathBuf::from);
    let prog_files = std::env::var_os("ProgramFiles")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(r"C:\Program Files"));
    let prog_files_x86 = std::env::var_os("ProgramFiles(x86)")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(r"C:\Program Files (x86)"));

    match dependency_id {
        "github_cli" => {
            if find_in_local_path_or_winget_links(&["gh.exe"]) {
                return true;
            }
            let mut paths = vec![
                prog_files.join("GitHub CLI").join("gh.exe"),
                prog_files_x86.join("GitHub CLI").join("gh.exe"),
            ];
            if let Some(la) = local_app.as_ref() {
                paths.push(la.join("Programs").join("GitHub CLI").join("gh.exe"));
            }
            any_regular_file(&paths)
        }
        "claude_code" => {
            if find_in_local_path_or_winget_links(&["claude.exe", "claude.cmd"]) {
                return true;
            }
            let mut paths = Vec::new();
            if let Some(ad) = app_data.as_ref() {
                paths.push(ad.join("npm").join("claude.cmd"));
                paths.push(
                    ad.join("npm")
                        .join("node_modules")
                        .join("@anthropic-ai")
                        .join("claude-code")
                        .join("bin")
                        .join("claude.exe"),
                );
            }
            if let Some(uh) = user_home.as_ref() {
                paths.push(uh.join(".local").join("bin").join("claude.exe"));
            }
            if let Some(la) = local_app.as_ref() {
                paths.push(la.join("Programs").join("ClaudeCode").join("claude.exe"));
                paths.push(la.join("Programs").join("claude").join("claude.exe"));
            }
            any_regular_file(&paths)
        }
        "codex_cli" => {
            if find_in_local_path_or_winget_links(&["codex.exe", "codex.cmd"]) {
                return true;
            }
            let mut paths = Vec::new();
            if let Some(ad) = app_data.as_ref() {
                paths.push(ad.join("npm").join("codex.cmd"));
            }
            if let Some(uh) = user_home.as_ref() {
                paths.push(uh.join(".local").join("bin").join("codex.exe"));
            }
            if let Some(la) = local_app.as_ref() {
                paths.push(
                    la.join("Programs")
                        .join("OpenAI")
                        .join("Codex")
                        .join("bin")
                        .join("codex.exe"),
                );
            }
            any_regular_file(&paths)
        }
        "ollama" => {
            if find_in_local_path_or_winget_links(&["ollama.exe"]) {
                return true;
            }
            let mut paths = vec![prog_files.join("Ollama").join("ollama.exe")];
            if let Some(la) = local_app.as_ref() {
                paths.push(la.join("Programs").join("Ollama").join("ollama.exe"));
            }
            any_regular_file(&paths)
        }
        "docker_desktop" => {
            if find_in_local_path_or_winget_links(&["docker.exe"]) {
                return true;
            }
            any_regular_file(&[
                prog_files.join("Docker").join("Docker").join("Docker Desktop.exe"),
                prog_files
                    .join("Docker")
                    .join("Docker")
                    .join("resources")
                    .join("bin")
                    .join("docker.exe"),
            ])
        }
        "obs_studio" => {
            if find_in_local_path_or_winget_links(&["obs64.exe"]) {
                return true;
            }
            any_regular_file(&[
                prog_files
                    .join("obs-studio")
                    .join("bin")
                    .join("64bit")
                    .join("obs64.exe"),
                prog_files_x86
                    .join("obs-studio")
                    .join("bin")
                    .join("64bit")
                    .join("obs64.exe"),
            ])
        }
        "discord" => {
            if find_in_local_path_or_winget_links(&["Discord.exe"]) {
                return true;
            }
            let mut paths = Vec::new();
            if let Some(la) = local_app.as_ref() {
                paths.push(la.join("Discord").join("Update.exe"));
                paths.push(la.join("DiscordPTB").join("Update.exe"));
                paths.push(la.join("DiscordCanary").join("Update.exe"));
            }
            any_regular_file(&paths)
        }
        "steam" => {
            if find_in_local_path_or_winget_links(&["steam.exe"]) {
                return true;
            }
            any_regular_file(&[
                prog_files_x86.join("Steam").join("steam.exe"),
                prog_files.join("Steam").join("steam.exe"),
            ])
        }
        "spotify" => {
            if find_in_local_path_or_winget_links(&["Spotify.exe"]) {
                return true;
            }
            let mut paths = Vec::new();
            if let Some(ad) = app_data.as_ref() {
                paths.push(ad.join("Spotify").join("Spotify.exe"));
            }
            any_regular_file(&paths)
        }
        "plex" => {
            if find_in_local_path_or_winget_links(&["Plex.exe", "Plex Media Server.exe"]) {
                return true;
            }
            any_regular_file(&[
                prog_files.join("Plex").join("Plex").join("Plex.exe"),
                prog_files_x86.join("Plex").join("Plex").join("Plex.exe"),
                prog_files
                    .join("Plex")
                    .join("Plex Media Server")
                    .join("Plex Media Server.exe"),
                prog_files_x86
                    .join("Plex")
                    .join("Plex Media Server")
                    .join("Plex Media Server.exe"),
            ])
        }
        "android_adb" => resolve_adb_executable(adb_override).is_some(),
        _ => false,
    }
}

/// Executa `adb.exe devices -l` e converte a lista textual retornada pelo servidor ADB.
fn run_adb_devices_probe(adb_exe: &Path) -> Result<Vec<GadgetsAdbDeviceV1>, &'static str> {
    let stdout = run_adb_bounded(adb_exe, &["devices", "-l"])?;
    Ok(parse_adb_devices_output(&stdout))
}

/// Analisa puramente a saída de `adb devices -l` extraindo serial, estado (`device`/`unauthorized`/`offline`) e modelo.
///
/// # Parâmetros
/// - `stdout`: saída textual emitida pelo binário `adb.exe` (entrada).
///
/// # Retorno
/// Lista limitada a `8` entradas higienizadas sem flags ou caminhos perigosos.
pub(crate) fn parse_adb_devices_output(stdout: &str) -> Vec<GadgetsAdbDeviceV1> {
    let mut devices = Vec::new();
    // Percorre linhas válidas ignorando cabeçalho "List of devices attached" e avisos de inicialização do daemon.
    for raw_line in stdout.lines() {
        let line = raw_line.trim();
        if line.is_empty()
            || line.starts_with("List of devices")
            || line.starts_with('*')
        {
            continue;
        }
        let mut parts = line.split_whitespace();
        let Some(raw_serial) = parts.next() else {
            continue;
        };
        let Ok(serial) = sanitize_adb_serial(raw_serial) else {
            continue;
        };
        if serial.is_empty() {
            continue;
        }
        let raw_state = parts.next().unwrap_or("offline");
        let state = match raw_state {
            "device" | "unauthorized" | "offline" | "recovery" => raw_state.to_owned(),
            _ => sanitize_plain_text(raw_state, 24),
        };
        let mut model = String::new();
        let mut transport_id = String::new();
        for tok in parts {
            if let Some(v) = tok.strip_prefix("model:") {
                model = sanitize_plain_text(&v.replace('_', " "), 40);
            } else if let Some(v) = tok.strip_prefix("transport_id:") {
                transport_id = sanitize_plain_text(v, 16);
            }
        }
        devices.push(GadgetsAdbDeviceV1 {
            serial,
            state,
            model,
            transport_id,
            reverse_bound: false,
        });
        if devices.len() >= 8 {
            break;
        }
    }
    devices
}

/// Resolve caminho fixo seguro do `.apk` companheiro oficial sem aceitar caminhos vindos da UI.
fn resolve_tokibi_companion_apk() -> Option<PathBuf> {
    let mut candidates = Vec::new();
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.push(dir.join("resources").join("tokibi-companion.apk"));
            candidates.push(dir.join("tokibi-companion.apk"));
        }
    }
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    candidates.push(manifest_dir.join("resources").join("tokibi-companion.apk"));
    candidates.push(manifest_dir.join("../../android/app/build/outputs/apk/release/app-release-unsigned.apk"));
    candidates.push(manifest_dir.join("../../android/app/build/outputs/apk/debug/app-debug.apk"));
    candidates.into_iter().find(|p| p.is_file())
}

/// Verifica se o pacote oficial `com.tokibi.companion` já está instalado no aparelho Android alvo.
fn is_tokibi_apk_installed_on_device(adb_exe: &Path, serial: &str) -> bool {
    if sanitize_adb_serial(serial).is_err() || serial.is_empty() {
        return false;
    }
    match run_adb_bounded(adb_exe, &["-s", serial, "shell", "pm", "path", TOKIBI_ANDROID_PACKAGE]) {
        Ok(out) => out.contains("package:"),
        Err(_) => false,
    }
}

/// Verifica se existe ao menos um redirecionamento `tcp:` ativo via `adb reverse --list`.
fn is_device_reverse_bound(adb_exe: &Path, serial: &str) -> bool {
    if sanitize_adb_serial(serial).is_err() || serial.is_empty() {
        return false;
    }
    match run_adb_bounded(adb_exe, &["-s", serial, "reverse", "--list"]) {
        Ok(out) => out.contains("tcp:"),
        Err(_) => false,
    }
}

/// Invoca `adb.exe` diretamente sem shell intermediário, usando o timeout padrão curto.
fn run_adb_bounded(adb_exe: &Path, args: &[&str]) -> Result<String, &'static str> {
    run_adb_with_timeout(adb_exe, args, ADB_CMD_TIMEOUT)
}

/// Inicia previamente `adb.exe start-server` com `Stdio::null()` evitando herança de pipes no daemon background.
fn ensure_adb_server_started(adb_exe: &Path) {
    let mut cmd = Command::new(adb_exe);
    cmd.arg("start-server")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let Ok(mut child) = cmd.spawn() else {
        return;
    };
    let deadline = Instant::now() + Duration::from_secs(10);
    // Aguarda encerramento do lançador `start-server` sem matar o daemon em caso de inicialização lenta.
    while Instant::now() < deadline {
        match child.try_wait() {
            Ok(Some(_)) | Err(_) => return,
            Ok(None) => std::thread::sleep(Duration::from_millis(50)),
        }
    }
}

/// Instala o `.apk` via `adb install -r` e, em caso de assinatura incompatível ou downgrade,
/// remove o pacote `com.tokibi.companion` anterior e reinstala de forma limpa.
///
/// # Parâmetros
/// - `adb_exe`: caminho validado para `adb.exe` (entrada).
/// - `serial`: serial sanitizado do aparelho Android alvo (entrada).
/// - `apk_arg`: caminho completo do `.apk` local oficial (entrada).
///
/// # Retorno
/// `Ok(())` após instalação bem-sucedida ou código de erro estável fechado.
fn install_apk_with_signature_fallback(
    adb_exe: &Path,
    serial: &str,
    apk_arg: &str,
) -> Result<(), &'static str> {
    match run_adb_with_timeout(adb_exe, &["-s", serial, "install", "-r", apk_arg], ADB_INSTALL_TIMEOUT) {
        Ok(_) => Ok(()),
        Err("adb_apk_signature_mismatch") | Err("adb_apk_version_downgrade") => {
            let _ = run_adb_bounded(adb_exe, &["-s", serial, "uninstall", TOKIBI_ANDROID_PACKAGE]);
            run_adb_with_timeout(adb_exe, &["-s", serial, "install", apk_arg], ADB_INSTALL_TIMEOUT)
                .map(|_| ())
        }
        Err(code) => Err(code),
    }
}

/// Invoca `adb.exe` diretamente sem shell intermediário com limite configurável de tempo e saída.
fn run_adb_with_timeout(
    adb_exe: &Path,
    args: &[&str],
    timeout: Duration,
) -> Result<String, &'static str> {
    run_process_with_timeout(adb_exe, args, timeout, "adb")
}

/// Executa um binário local explicitamente permitido sem shell intermediário (`CREATE_NO_WINDOW`) e com timeout rígido.
///
/// # Parâmetros
/// - `exe`: caminho absoluto ou local do executável autorizado (entrada).
/// - `args`: argumentos fixos passados diretamente ao processo filho (entrada).
/// - `timeout`: limite máximo de espera antes de encerrar o processo à força (entrada).
/// - `kind`: categoria de diagnóstico para mapear códigos de erro (`"adb"` ou `"winget"`, entrada).
///
/// # Retorno
/// Saída padrão capturada até `MAX_ADB_OUTPUT_BYTES` ou código de erro estável fechado.
fn run_process_with_timeout(
    exe: &Path,
    args: &[&str],
    timeout: Duration,
    kind: &str,
) -> Result<String, &'static str> {
    let mut cmd = Command::new(exe);
    cmd.args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = cmd.spawn().map_err(|_| {
        if kind == "winget" {
            "winget_spawn_failed"
        } else {
            "adb_spawn_failed"
        }
    })?;
    let deadline = Instant::now() + timeout;
    // Aguarda encerramento do processo até o timeout sem bloquear indefinidamente a thread do backend.
    loop {
        match child.try_wait() {
            Ok(Some(status)) => {
                let output = child.wait_with_output().map_err(|_| {
                    if kind == "winget" {
                        "winget_read_output_failed"
                    } else {
                        "adb_read_output_failed"
                    }
                })?;
                let mut text = output.stdout;
                text.truncate(MAX_ADB_OUTPUT_BYTES);
                if !status.success() {
                    if kind == "winget" {
                        return Err("winget_command_failed");
                    }
                    let err_txt = format!(
                        "{}\n{}",
                        String::from_utf8_lossy(&output.stderr),
                        String::from_utf8_lossy(&text)
                    )
                    .to_ascii_lowercase();
                    if err_txt.contains("install_failed_update_incompatible")
                        || err_txt.contains("signatures do not match")
                    {
                        return Err("adb_apk_signature_mismatch");
                    }
                    if err_txt.contains("install_failed_version_downgrade") {
                        return Err("adb_apk_version_downgrade");
                    }
                    if err_txt.contains("install_failed_user_restricted") {
                        return Err("adb_apk_user_restricted");
                    }
                    if err_txt.contains("unauthorized") {
                        return Err("adb_device_unauthorized");
                    }
                    if err_txt.contains("not found") || err_txt.contains("no devices") {
                        return Err("adb_no_online_device");
                    }
                    if err_txt.contains("daemon") || err_txt.contains("5037") {
                        return Err("adb_daemon_error");
                    }
                    return Err("adb_command_failed");
                }
                return Ok(String::from_utf8_lossy(&text).into_owned());
            }
            Ok(None) => {
                if Instant::now() >= deadline {
                    let _ = child.kill();
                    let _ = child.wait();
                    return Err(if kind == "winget" {
                        "winget_command_timeout"
                    } else {
                        "adb_command_timeout"
                    });
                }
                std::thread::sleep(Duration::from_millis(25));
            }
            Err(_) => {
                let _ = child.kill();
                return Err(if kind == "winget" {
                    "winget_wait_failed"
                } else {
                    "adb_wait_failed"
                });
            }
        }
    }
}

/// Guarda RAII garantindo fechamento de chave aberta no Registro Windows.
#[cfg(windows)]
struct RegKeyGuard(windows::Win32::System::Registry::HKEY);

#[cfg(windows)]
impl Drop for RegKeyGuard {
    fn drop(&mut self) {
        // SAFETY: chave aberta com `KEY_READ` exclusivamente neste escopo.
        unsafe {
            let _ = windows::Win32::System::Registry::RegCloseKey(self.0);
        }
    }
}

/// Enumera portas seriais ativas (`COMn`) diretamente do Registro Windows sem executar PowerShell/WMIC.
#[cfg(windows)]
pub(crate) fn list_windows_serial_ports() -> Vec<GadgetsSerialPortInfoV1> {
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::WIN32_ERROR;
    use windows::Win32::System::Registry::{
        RegEnumValueW, RegOpenKeyExW, HKEY, HKEY_LOCAL_MACHINE, KEY_READ, REG_SZ,
    };

    let subkey: Vec<u16> = r"HARDWARE\DEVICEMAP\SERIALCOMM"
        .encode_utf16()
        .chain(std::iter::once(0))
        .collect();
    let mut hkey = HKEY::default();
    // SAFETY: consulta somente leitura à árvore pública de mapeamento serial do kernel Windows.
    let err = unsafe {
        RegOpenKeyExW(
            HKEY_LOCAL_MACHINE,
            PCWSTR(subkey.as_ptr()),
            Some(0),
            KEY_READ,
            &mut hkey,
        )
    };
    if err != WIN32_ERROR(0) {
        return Vec::new();
    }
    let _guard = RegKeyGuard(hkey);

    let mut ports = Vec::new();
    // Percorre até 64 entradas de registro serial enumerando nome de driver e porta COM alocada.
    for idx in 0..64u32 {
        let mut name_buf = [0u16; 128];
        let mut name_len = name_buf.len() as u32;
        let mut data_buf = [0u8; 64];
        let mut data_len = data_buf.len() as u32;
        let mut val_type = 0u32;
        // SAFETY: passa buffers dimensionados com comprimentos atualizados a cada iteração.
        let r = unsafe {
            RegEnumValueW(
                hkey,
                idx,
                Some(windows::core::PWSTR(name_buf.as_mut_ptr())),
                &mut name_len,
                None,
                Some(&mut val_type),
                Some(data_buf.as_mut_ptr()),
                Some(&mut data_len),
            )
        };
        if r != WIN32_ERROR(0) {
            break;
        }
        if val_type != REG_SZ.0 || data_len < 2 {
            continue;
        }
        let u16_len = (data_len as usize) / 2;
        let port_u16: Vec<u16> = data_buf[..u16_len * 2]
            .chunks_exact(2)
            .map(|c| u16::from_le_bytes([c[0], c[1]]))
            .take_while(|&w| w != 0)
            .collect();
        let raw_port = String::from_utf16_lossy(&port_u16);
        let Ok(clean_port) = sanitize_serial_port_name(&raw_port) else {
            continue;
        };
        let raw_dev = String::from_utf16_lossy(&name_buf[..(name_len as usize).min(name_buf.len())]);
        let dev_short = sanitize_plain_text(raw_dev.rsplit('\\').next().unwrap_or("Serial Win32"), 40);
        if !ports.iter().any(|p: &GadgetsSerialPortInfoV1| p.port_name == clean_port) {
            ports.push(GadgetsSerialPortInfoV1 {
                port_name: clean_port,
                device_label: if dev_short.is_empty() {
                    "USB Serial Win32".to_owned()
                } else {
                    dev_short
                },
            });
        }
    }
    ports.sort_by_key(|p| {
        p.port_name
            .strip_prefix("COM")
            .and_then(|n| n.parse::<u16>().ok())
            .unwrap_or(999)
    });
    ports
}

#[cfg(not(windows))]
pub(crate) fn list_windows_serial_ports() -> Vec<GadgetsSerialPortInfoV1> {
    Vec::new()
}

/// Guarda RAII para fechar handle de porta serial COM aberta por `CreateFileW`.
#[cfg(windows)]
struct SerialHandleGuard(windows::Win32::Foundation::HANDLE);

#[cfg(windows)]
impl Drop for SerialHandleGuard {
    fn drop(&mut self) {
        // SAFETY: handle exclusivo retornado por `CreateFileW` fechado uma única vez.
        unsafe {
            let _ = windows::Win32::Foundation::CloseHandle(self.0);
        }
    }
}

/// Indica se o usuário desligou a aprovação pelo deck criando [`DECK_APPROVALS_OFF_FLAG`].
pub(crate) fn deck_approvals_disabled_by_flag() -> bool {
    std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .map(|d| d.join("com.tokibi.desktop").join(DECK_APPROVALS_OFF_FLAG))
        .is_some_and(|p| p.exists())
}

/// Liga o broker de aprovações à sessão serial: pedidos novos e encerramentos viram pacotes para o deck.
fn install_approval_listener(link: &Arc<Mutex<Option<DeckSerialLink>>>) {
    let link = Arc::clone(link);
    approval_broker().set_listener(Some(Arc::new(move |event: BrokerEvent| {
        let packet = match &event {
            BrokerEvent::Requested { view, queued } => encode_permission_request(view, *queued),
            BrokerEvent::Cleared { id, reason } => encode_permission_clear(*id, reason),
        };
        let guard = match link.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        if let Some(active) = guard.as_ref() {
            // Falha de escrita aqui é tolerada: sem resposta o relé expira e o CLI usa o diálogo normal.
            let _ = active.write(&packet);
        }
    })));
}

/// Handle de porta serial compartilhado entre a thread leitora e as escritas; fecha quando o último `Arc` cai.
#[cfg(windows)]
struct SharedSerialHandle(windows::Win32::Foundation::HANDLE);

// SAFETY: handle de dispositivo Win32 pode ser usado por várias threads; as escritas são serializadas por
// `DeckSerialLink::write_lock` e a única outra operação é a leitura da thread dedicada.
#[cfg(windows)]
unsafe impl Send for SharedSerialHandle {}
#[cfg(windows)]
unsafe impl Sync for SharedSerialHandle {}

#[cfg(windows)]
impl Drop for SharedSerialHandle {
    fn drop(&mut self) {
        // SAFETY: handle exclusivo retornado por `CreateFileW` fechado uma única vez.
        unsafe {
            let _ = windows::Win32::Foundation::CloseHandle(self.0);
        }
    }
}

/// Sessão serial persistente com o deck: escrita sob demanda e leitura contínua das respostas `TKB1 0x10`.
#[cfg(windows)]
struct DeckSerialLink {
    port: String,
    baud: u32,
    handle: Arc<SharedSerialHandle>,
    write_lock: Mutex<()>,
    stop: Arc<AtomicBool>,
    alive: Arc<AtomicBool>,
}

#[cfg(windows)]
impl Drop for DeckSerialLink {
    fn drop(&mut self) {
        // A thread leitora termina em até ~100 ms e então o último `Arc` fecha a porta.
        self.stop.store(true, Ordering::SeqCst);
    }
}

#[cfg(windows)]
impl DeckSerialLink {
    /// Abre `COMn` (8N1, DTR/RTS desligados para não reiniciar o ESP32) e inicia a thread leitora.
    fn open(port_name: &str, baud_rate: u32) -> Result<Self, &'static str> {
        use windows::core::PCWSTR;
        use windows::Win32::Devices::Communication::{
            GetCommState, PurgeComm, SetCommState, SetCommTimeouts, COMMTIMEOUTS, DCB, DCB_PARITY,
            DCB_STOP_BITS, PURGE_RXCLEAR, PURGE_TXCLEAR,
        };
        use windows::Win32::Foundation::{GENERIC_READ, GENERIC_WRITE};
        use windows::Win32::Storage::FileSystem::{
            CreateFileW, FILE_ATTRIBUTE_NORMAL, FILE_SHARE_MODE, OPEN_EXISTING,
        };

        let clean_port = sanitize_serial_port_name(port_name)?;
        let device_path: Vec<u16> = format!(r"\\.\{clean_port}")
            .encode_utf16()
            .chain(std::iter::once(0))
            .collect();
        // SAFETY: abre exatamente o dispositivo serial `\\.\COMn` validado em modo exclusivo.
        let raw = unsafe {
            CreateFileW(
                PCWSTR(device_path.as_ptr()),
                GENERIC_READ.0 | GENERIC_WRITE.0,
                FILE_SHARE_MODE(0),
                None,
                OPEN_EXISTING,
                FILE_ATTRIBUTE_NORMAL,
                None,
            )
        }
        .map_err(|_| "esp32_serial_open_failed")?;
        let handle = Arc::new(SharedSerialHandle(raw));

        let mut dcb = DCB {
            DCBlength: std::mem::size_of::<DCB>() as u32,
            ..Default::default()
        };
        // SAFETY: lê e aplica 8N1 com `_bitfield = 1` (`fBinary = 1`, DTR/RTS desativados).
        unsafe {
            GetCommState(raw, &mut dcb).map_err(|_| "esp32_serial_dcb_get_failed")?;
            dcb.BaudRate = baud_rate;
            dcb.ByteSize = 8;
            dcb.Parity = DCB_PARITY(0);
            dcb.StopBits = DCB_STOP_BITS(0);
            dcb._bitfield = 1;
            SetCommState(raw, &dcb).map_err(|_| "esp32_serial_dcb_set_failed")?;
            // Leitura retorna em até 100 ms mesmo sem dados, para a thread leitora poder encerrar.
            let timeouts = COMMTIMEOUTS {
                ReadIntervalTimeout: 20,
                ReadTotalTimeoutMultiplier: 0,
                ReadTotalTimeoutConstant: 100,
                WriteTotalTimeoutMultiplier: 0,
                WriteTotalTimeoutConstant: 2_500,
            };
            SetCommTimeouts(raw, &timeouts).map_err(|_| "esp32_serial_timeouts_failed")?;
            let _ = PurgeComm(raw, PURGE_RXCLEAR | PURGE_TXCLEAR);
        }

        let stop = Arc::new(AtomicBool::new(false));
        let alive = Arc::new(AtomicBool::new(true));
        let reader_handle = Arc::clone(&handle);
        let reader_stop = Arc::clone(&stop);
        let reader_alive = Arc::clone(&alive);
        thread::Builder::new()
            .name("tokibi-deck-link-rx".to_owned())
            .spawn(move || deck_link_read_loop(&reader_handle, &reader_stop, &reader_alive))
            .map_err(|_| "esp32_link_thread_failed")?;

        Ok(Self {
            port: clean_port,
            baud: baud_rate,
            handle,
            write_lock: Mutex::new(()),
            stop,
            alive,
        })
    }

    /// Verdadeiro quando a sessão aponta para a mesma porta e velocidade.
    fn matches(&self, port: &str, baud: u32) -> bool {
        self.port.eq_ignore_ascii_case(port) && self.baud == baud
    }

    /// Verdadeiro enquanto a thread leitora não encontrou erro de porta (cabo removido, por exemplo).
    fn is_alive(&self) -> bool {
        self.alive.load(Ordering::SeqCst)
    }

    /// Grava o pacote inteiro no ritmo de [`write_paced`], uma escrita por vez.
    fn write(&self, payload: &[u8]) -> Result<(), &'static str> {
        use windows::Win32::Storage::FileSystem::WriteFile;
        let _serial = match self.write_lock.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        write_paced(payload, |chunk| {
            let mut written = 0u32;
            // SAFETY: fatia válida e `written` inicializado na stack; o handle vive enquanto `self` existir.
            unsafe {
                WriteFile(self.handle.0, Some(chunk), Some(&mut written), None)
                    .map_err(|_| "esp32_serial_write_failed")?;
            }
            if (written as usize) != chunk.len() {
                return Err("esp32_serial_short_write");
            }
            Ok(())
        })
    }
}

/// Lê a porta até a parada ou erro e entrega cada resposta de aprovação ao broker.
///
/// Se terminar por erro (e não por substituição da sessão), marca o deck como desconectado.
#[cfg(windows)]
fn deck_link_read_loop(handle: &SharedSerialHandle, stop: &AtomicBool, alive: &AtomicBool) {
    use windows::Win32::Storage::FileSystem::ReadFile;
    let mut reader = DeckAnswerReader::new();
    let mut pet_reader = PetEventReader::new();
    let mut board_reader = BoardActionReader::new();
    let mut buf = [0u8; 256];
    while !stop.load(Ordering::SeqCst) {
        let mut read = 0u32;
        // SAFETY: buffer local válido; o handle é mantido vivo pelo `Arc` desta thread.
        let outcome = unsafe { ReadFile(handle.0, Some(&mut buf), Some(&mut read), None) };
        if outcome.is_err() {
            break;
        }
        if read > 0 {
            for answer in reader.feed(&buf[..read as usize]) {
                // Resposta de pedido já expirado ou cancelado é ignorada pelo broker.
                let _ = approval_broker().answer(answer.id, answer.decision);
            }
            // Toques e `hello` do pet (pacote 0x11): ficam na fila até o app buscar.
            for event in pet_reader.feed(&buf[..read as usize]) {
                deck_pet().push_event(event);
            }
            // Toques nos cartões (pacote 0x12): a thread de envio automático executa e devolve o resultado.
            for action in board_reader.feed(&buf[..read as usize]) {
                board_actions().push(action);
            }
        }
    }
    alive.store(false, Ordering::SeqCst);
    if !stop.load(Ordering::SeqCst) {
        approval_broker().set_deck_online(false);
    }
}

/// Sem Windows não há sessão persistente: o envio pontual devolve o erro estável.
#[cfg(not(windows))]
struct DeckSerialLink;

#[cfg(not(windows))]
impl DeckSerialLink {
    fn open(_port_name: &str, _baud_rate: u32) -> Result<Self, &'static str> {
        Err("esp32_serial_windows_only")
    }
    fn matches(&self, _port: &str, _baud: u32) -> bool {
        false
    }
    fn is_alive(&self) -> bool {
        false
    }
    fn write(&self, _payload: &[u8]) -> Result<(), &'static str> {
        Err("esp32_serial_windows_only")
    }
}

/// Divide `payload` nas escritas seriais e chama `write` para cada fatia, na ordem.
///
/// O driver USB da placa perde bytes quando recebe uma capa de 25 KB de uma vez. As esperas entre as
/// fatias dão tempo de ela ler. Pacotes pequenos cabem em uma fatia e seguem sem espera.
///
/// # Parâmetros
/// - `payload`: pacotes `TKB1` já montados (entrada).
/// - `write`: grava uma fatia e devolve erro se ela não foi aceita inteira (entrada).
///
/// # Retorno
/// O primeiro erro de escrita, sem tentar as fatias seguintes.
fn write_paced(
    payload: &[u8],
    mut write: impl FnMut(&[u8]) -> Result<(), &'static str>,
) -> Result<(), &'static str> {
    let paced = payload.len() <= ESP32_PACED_MAX_BYTES;
    let size = if paced { ESP32_PACED_CHUNK_BYTES } else { 16 * 1024 };
    // Percorre as fatias até a última ou o primeiro erro, esperando somente entre duas escritas.
    for (index, chunk) in payload.chunks(size).enumerate() {
        if paced && index > 0 {
            thread::sleep(ESP32_PACED_CHUNK_PAUSE);
        }
        write(chunk)?;
    }
    Ok(())
}

/// Abre porta `COMn` via Win32 (`CreateFileW` + `SetCommState` + `WriteFile`) enviando pacote binário `TKB1`.
#[cfg(windows)]
fn write_serial_frame_win32(port_name: &str, baud_rate: u32, payload: &[u8]) -> Result<(), &'static str> {
    use windows::core::PCWSTR;
    use windows::Win32::Devices::Communication::{
        GetCommState, PurgeComm, SetCommState, SetCommTimeouts, COMMTIMEOUTS, DCB, DCB_PARITY,
        DCB_STOP_BITS, PURGE_RXCLEAR, PURGE_TXCLEAR,
    };
    use windows::Win32::Foundation::{GENERIC_READ, GENERIC_WRITE};
    use windows::Win32::Storage::FileSystem::{
        CreateFileW, WriteFile, FILE_ATTRIBUTE_NORMAL, FILE_SHARE_MODE, OPEN_EXISTING,
    };

    let clean_port = sanitize_serial_port_name(port_name)?;
    let device_path: Vec<u16> = format!(r"\\.\{clean_port}")
        .encode_utf16()
        .chain(std::iter::once(0))
        .collect();
    // SAFETY: abre exatamente o dispositivo serial `\\.\COMn` validado em modo exclusivo.
    let handle = unsafe {
        CreateFileW(
            PCWSTR(device_path.as_ptr()),
            GENERIC_READ.0 | GENERIC_WRITE.0,
            FILE_SHARE_MODE(0),
            None,
            OPEN_EXISTING,
            FILE_ATTRIBUTE_NORMAL,
            None,
        )
    }
    .map_err(|_| "esp32_serial_open_failed")?;
    let _guard = SerialHandleGuard(handle);

    let mut dcb = DCB {
        DCBlength: std::mem::size_of::<DCB>() as u32,
        ..Default::default()
    };
    // SAFETY: lê e aplica configuração 8N1 limpa com `_bitfield = 1` (`fBinary = 1`).
    unsafe {
        GetCommState(handle, &mut dcb).map_err(|_| "esp32_serial_dcb_get_failed")?;
        dcb.BaudRate = baud_rate;
        dcb.ByteSize = 8;
        dcb.Parity = DCB_PARITY(0);
        dcb.StopBits = DCB_STOP_BITS(0);
        dcb._bitfield = 1;
        SetCommState(handle, &dcb).map_err(|_| "esp32_serial_dcb_set_failed")?;
        let timeouts = COMMTIMEOUTS {
            ReadIntervalTimeout: 50,
            ReadTotalTimeoutMultiplier: 0,
            ReadTotalTimeoutConstant: 300,
            WriteTotalTimeoutMultiplier: 0,
            WriteTotalTimeoutConstant: 2_500,
        };
        SetCommTimeouts(handle, &timeouts).map_err(|_| "esp32_serial_timeouts_failed")?;
        let _ = PurgeComm(handle, PURGE_RXCLEAR | PURGE_TXCLEAR);
    }

    write_paced(payload, |chunk| {
        let mut written = 0u32;
        // SAFETY: slice válida na stack/heap acompanhada de `written` inicializado na stack.
        unsafe {
            WriteFile(handle, Some(chunk), Some(&mut written), None)
                .map_err(|_| "esp32_serial_write_failed")?;
        }
        if (written as usize) != chunk.len() {
            return Err("esp32_serial_short_write");
        }
        Ok(())
    })
}

#[cfg(not(windows))]
fn write_serial_frame_win32(_port_name: &str, _baud_rate: u32, _payload: &[u8]) -> Result<(), &'static str> {
    Err("esp32_serial_windows_only")
}

/// Envia quadro binário `TKB1` pela rede local TCP com conexão e I/O limitados para o firmware `ESP32-S3`.
fn write_wifi_tcp_frame(host: &str, port: u16, payload: &[u8]) -> Result<(), &'static str> {
    let clean_host = sanitize_ping_host(host)?;
    if clean_host.is_empty() || port < 1024 {
        return Err("esp32_wifi_target_invalid");
    }
    let addrs: Vec<SocketAddr> = (clean_host.as_str(), port)
        .to_socket_addrs()
        .map_err(|_| "esp32_wifi_resolve_failed")?
        .collect();
    let Some(target) = addrs.first() else {
        return Err("esp32_wifi_resolve_failed");
    };
    let mut stream =
        TcpStream::connect_timeout(target, ESP32_TCP_TIMEOUT).map_err(|_| "esp32_wifi_connect_failed")?;
    let _ = stream.set_write_timeout(Some(ESP32_TCP_TIMEOUT));
    let _ = stream.set_read_timeout(Some(Duration::from_millis(800)));
    stream
        .write_all(payload)
        .map_err(|_| "esp32_wifi_write_failed")?;
    stream.flush().map_err(|_| "esp32_wifi_flush_failed")?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Read;
    use std::net::TcpListener;
    use tokibi_core::esp32_rgb565::{crc32_ieee, ESP32_FRAMEBUFFER_BYTES};
    use tokibi_core::gadgets_hub::default_gadgets_config;

    /// Confere que a capa sai em fatias menores que o buffer da placa, sem perder bytes, e que um erro interrompe o envio.
    #[test]
    fn capa_sai_em_fatias_que_a_placa_consegue_ler() {
        let packet: Vec<u8> = (0..26_600u32).map(|i| i as u8).collect();
        let mut sizes = Vec::new();
        let mut sent = Vec::new();
        write_paced(&packet, |chunk| {
            sizes.push(chunk.len());
            sent.extend_from_slice(chunk);
            Ok(())
        })
        .expect("envio");
        assert_eq!(sizes, [12_288, 12_288, 2_024]);
        assert_eq!(sent, packet);
        let mut calls = 0;
        let failed = write_paced(&packet, |_| {
            calls += 1;
            Err("esp32_serial_write_failed")
        });
        assert_eq!((failed, calls), (Err("esp32_serial_write_failed"), 1));
    }

    #[test]
    fn parser_adb_devices_extrai_aparelhos_e_rejeita_linhas_ruido() {
        let sample = "\
* daemon not running; starting now at tcp:5037\n\
* daemon started successfully\n\
List of devices attached\n\
RZ8M90XXXXX\tdevice product:beyond1 model:SM_G973F device:beyond1 transport_id:2\n\
192.168.15.88:5555\tunauthorized transport_id:4\n\
-flag-invalida\tdevice\n\
";
        let list = parse_adb_devices_output(sample);
        assert_eq!(list.len(), 2);
        assert_eq!(list[0].serial, "RZ8M90XXXXX");
        assert_eq!(list[0].state, "device");
        assert_eq!(list[0].model, "SM G973F");
        assert_eq!(list[0].transport_id, "2");
        assert_eq!(list[1].serial, "192.168.15.88:5555");
        assert_eq!(list[1].state, "unauthorized");
    }

    #[test]
    fn bridge_esp32_envia_quadro_rgb565_480x320_completo_via_tcp_loopback_com_crc32() {
        let listener = TcpListener::bind("127.0.0.1:0").expect("listener loopback efêmero");
        let port = listener.local_addr().expect("addr local").port();

        let server_join = std::thread::spawn(move || {
            let (mut conn, _) = listener.accept().expect("aceitar conexao esp32 teste");
            let mut buf = Vec::with_capacity(19 + ESP32_FRAMEBUFFER_BYTES);
            conn.read_to_end(&mut buf).expect("ler quadro completo");
            buf
        });

        let mut cfg = default_gadgets_config();
        cfg.general.connection.esp32_transport = "wifi".to_owned();
        cfg.general.connection.esp32_wifi_host = "127.0.0.1".to_owned();
        cfg.general.connection.esp32_wifi_port = port;
        cfg.general.connection.esp32_frame_format = "rgb565_full".to_owned();

        let bridge = GadgetsDeviceBridgeHandle::new(OperationalLogger::unavailable());
        let st = bridge
            .push_esp32_frame(
                &cfg.pages[0],
                &cfg,
                &GadgetsLiveSignalsV1::default(),
                &GadgetsSystemTelemetryV1::default(),
                "21:00",
                None,
            )
            .expect("envio Wi-Fi RGB565 loopback deve concluir");

        let received = server_join.join().expect("thread servidora");
        assert_eq!(st.esp32_last_transport, "wifi");
        assert_eq!(st.esp32_last_bytes as usize, 19 + ESP32_FRAMEBUFFER_BYTES);
        assert_eq!(received.len(), 19 + ESP32_FRAMEBUFFER_BYTES);
        assert_eq!(&received[0..4], b"TKB1");
        let crc = u32::from_le_bytes([received[15], received[16], received[17], received[18]]);
        assert_eq!(crc32_ieee(&received[19..]), crc);
    }
}
