//! Adaptador nativo Windows para coleta de telemetria de hardware, processos, energia, áudio e brilho (`Onda 2`).
//!
//! Isola todas as chamadas COM/WASAPI/WMI em uma única thread MTA em segundo plano, protegida por
//! guardas RAII e canais síncronos com timeout, mantendo a thread da WebView2 livre de bloqueios e
//! de conflitos de apartment COM. Nunca executa shell genérico nem registra caminhos de usuário.

use crate::operational_logging::{LogEvent, LogSeverity, OperationalLogger};
use std::sync::{Arc, Mutex};
use tokibi_contracts::gadgets_hub::{
    GadgetsAudioControlCommandV1, GadgetsSystemTelemetryV1,
};

#[cfg(windows)]
use base64::{engine::general_purpose::STANDARD as BASE64_STANDARD, Engine};
#[cfg(windows)]
use std::collections::{BTreeMap, HashMap, HashSet};
#[cfg(windows)]
use std::ffi::c_void;
#[cfg(windows)]
use std::net::{IpAddr, SocketAddr, SocketAddrV6, TcpStream, ToSocketAddrs};
#[cfg(windows)]
use std::ptr;
#[cfg(windows)]
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
#[cfg(windows)]
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
#[cfg(windows)]
use tokibi_contracts::gadgets_hub::{
    GadgetsDeviceBatteryV1,
    GadgetsAudioEndpointV1, GadgetsAudioSessionV1, GadgetsAudioTelemetryV1,
    GadgetsDiskTelemetryV1, GadgetsGpuV1, GadgetsMonitorBrightnessV1, GadgetsNetworkAdapterV1,
    GadgetsPowerPlanV1, GadgetsProcessSampleV1, GADGETS_TELEMETRY_HISTORY_LEN,
};
#[cfg(windows)]
use tokibi_core::card_choices::{gpu_key, main_gpu, number_twins, sum_by_gpu};
#[cfg(windows)]
use tokibi_core::deck_lists::{audio_profile, AudioPart};
use tokibi_core::gadgets_hub::{
    push_telemetry_history, sanitize_ping_host, sanitize_plain_text,
};

#[cfg(windows)]
use windows::core::{IUnknown, Interface, BOOL, BSTR, GUID, HRESULT, PCWSTR, PWSTR};
#[cfg(windows)]
use windows::Graphics::Imaging::{BitmapAlphaMode, BitmapEncoder, BitmapPixelFormat};
#[cfg(windows)]
use windows::Storage::Streams::{DataReader, InMemoryRandomAccessStream};
#[cfg(windows)]
use windows::Win32::Devices::Display::{
    DestroyPhysicalMonitors, GetMonitorBrightness, GetNumberOfPhysicalMonitorsFromHMONITOR,
    GetPhysicalMonitorsFromHMONITOR, SetMonitorBrightness, PHYSICAL_MONITOR,
};
#[cfg(windows)]
use windows::Win32::Devices::FunctionDiscovery::PKEY_Device_FriendlyName;
#[cfg(windows)]
use windows::Win32::Foundation::{
    CloseHandle, LocalFree, FILETIME, HANDLE, HLOCAL, LPARAM, RECT, S_OK,
};
#[cfg(windows)]
use windows::Win32::Graphics::Dxgi::{
    CreateDXGIFactory1, IDXGIFactory1, DXGI_ADAPTER_FLAG_SOFTWARE,
};
#[cfg(windows)]
use windows::Win32::Graphics::Gdi::{
    CreateCompatibleDC, CreateDIBSection, DeleteDC, DeleteObject, EnumDisplayMonitors, GdiFlush,
    GetMonitorInfoW, SelectObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, HBITMAP,
    HDC, HGDIOBJ, HMONITOR, MONITORINFOEXW,
};
#[cfg(windows)]
use windows::Win32::Media::Audio::Endpoints::{IAudioEndpointVolume, IAudioMeterInformation};
#[cfg(windows)]
use windows::Win32::Media::Audio::{
    eCapture, eCommunications, eConsole, eMultimedia, eRender, AudioSessionStateActive, EDataFlow, ERole,
    IAudioSessionControl2, IAudioSessionEnumerator, IAudioSessionManager2, IMMDevice,
    IMMDeviceEnumerator, ISimpleAudioVolume, MMDeviceEnumerator, DEVICE_STATE_ACTIVE,
};
#[cfg(windows)]
use windows::Win32::NetworkManagement::IpHelper::{
    FreeMibTable, GetIfTable2, IcmpCloseHandle, IcmpCreateFile, IcmpSendEcho, ICMP_ECHO_REPLY,
    MIB_IF_TABLE2,
};
#[cfg(windows)]
use windows::Win32::NetworkManagement::Ndis::IfOperStatusUp;
#[cfg(windows)]
use windows::Win32::Storage::FileSystem::{
    GetDiskFreeSpaceExW, GetDriveTypeW, GetLogicalDrives, GetVolumeInformationW,
    FILE_ATTRIBUTE_NORMAL,
};
#[cfg(windows)]
use windows::Win32::System::Com::StructuredStorage::{PropVariantClear, PROPVARIANT};
#[cfg(windows)]
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoSetProxyBlanket, CoTaskMemFree, CoUninitialize,
    CLSCTX_ALL, COINIT_MULTITHREADED, EOAC_NONE, RPC_C_AUTHN_LEVEL_CALL,
    RPC_C_IMP_LEVEL_IMPERSONATE, STGM_READ,
};
#[cfg(windows)]
use windows::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
};
#[cfg(windows)]
use windows::Win32::System::Performance::{
    PdhAddEnglishCounterW, PdhCloseQuery, PdhCollectQueryData, PdhGetFormattedCounterArrayW,
    PdhOpenQueryW, PDH_FMT_COUNTERVALUE_ITEM_W, PDH_FMT_DOUBLE, PDH_HCOUNTER, PDH_HQUERY,
    PDH_MORE_DATA,
};
#[cfg(windows)]
use windows::Win32::System::Power::{
    GetSystemPowerStatus, PowerEnumerate, PowerGetActiveScheme, PowerReadFriendlyName,
    PowerSetActiveScheme, ACCESS_SCHEME, SYSTEM_POWER_STATUS,
};
#[cfg(windows)]
use windows::Win32::System::ProcessStatus::{GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS};
#[cfg(windows)]
use windows::Win32::System::Registry::{
    RegCloseKey, RegOpenKeyExW, RegQueryValueExW, HKEY, HKEY_LOCAL_MACHINE, KEY_READ, REG_SZ,
    REG_VALUE_TYPE,
};
#[cfg(windows)]
use windows::Win32::System::SystemInformation::{
    GetSystemInfo, GetTickCount64, GlobalMemoryStatusEx, MEMORYSTATUSEX, SYSTEM_INFO,
};
#[cfg(windows)]
use windows::Win32::System::Threading::{
    GetProcessTimes, GetSystemTimes, OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
    PROCESS_QUERY_LIMITED_INFORMATION,
};
#[cfg(windows)]
use windows::Win32::System::Variant::{VariantClear, VARIANT, VT_BSTR, VT_I4, VT_LPWSTR, VT_UI1, VT_UI4};
#[cfg(windows)]
use windows::Win32::System::Wmi::{
    IWbemClassObject, IWbemLocator, IWbemServices, WbemLocator, WBEM_FLAG_FORWARD_ONLY,
    WBEM_FLAG_RETURN_IMMEDIATELY, WBEM_INFINITE,
};
#[cfg(windows)]
use windows::Win32::UI::Shell::{
    ExtractIconExW, SHGetFileInfoW, ShellExecuteW, SHFILEINFOW, SHGFI_ICON, SHGFI_LARGEICON,
};
#[cfg(windows)]
use windows::Win32::UI::WindowsAndMessaging::{
    DestroyIcon, DrawIconEx, DI_NORMAL, HICON, SW_SHOWNORMAL,
};

/// Intervalo entre leituras da bateria dos aparelhos Bluetooth.
#[cfg(windows)]
const DEVICE_BATTERY_INTERVAL: Duration = Duration::from_secs(60);

/// Prazo sem renovação para o apertar-para-falar devolver o microfone ao estado anterior.
#[cfg(windows)]
const PUSH_TO_TALK_LEASE: Duration = Duration::from_millis(5_000);

/// Espera para tentar de novo devolver o mudo a um microfone que não respondeu.
#[cfg(windows)]
const PTT_RESTORE_RETRY: Duration = Duration::from_secs(10);

/// Quantidade de picos de áudio guardados para o histórico de níveis.
#[cfg(windows)]
const AUDIO_PEAK_HISTORY_LEN: usize = 48;

/// Classe COM `PolicyConfigClient`, usada pelo Painel de Controle de som. Não é documentada pela Microsoft.
#[cfg(windows)]
const CLSID_POLICY_CONFIG_CLIENT: GUID = GUID::from_u128(0x870af99c_171d_4f9e_af0d_e63df40c2bc9);

/// Interface `IPolicyConfig` do Windows 7 em diante.
#[cfg(windows)]
const IID_POLICY_CONFIG: GUID = GUID::from_u128(0xf8679f50_850a_41cf_9c72_430f290290c8);

/// Posição de `SetDefaultEndpoint` na tabela de `IPolicyConfig`: três métodos de `IUnknown` e dez anteriores.
#[cfg(windows)]
const POLICY_CONFIG_SET_DEFAULT_SLOT: usize = 13;

/// Intervalo rápido de amostragem enquanto a aba `Gadgets` está aberta em primeiro plano.
#[cfg(windows)]
const FAST_POLL_INTERVAL: Duration = Duration::from_millis(2_000);
/// Intervalo mínimo entre sondagens de ping para evitar tráfego excessivo nos ticks rápidos.
#[cfg(windows)]
const PING_MEASURE_INTERVAL: Duration = Duration::from_millis(5_000);
/// Tempo limite em milissegundos de cada sondagem ICMP/TCP sem bloquear o loop.
#[cfg(windows)]
const PING_TIMEOUT_MS: u32 = 900;
/// Intervalo econômico quando a aba `Gadgets` não está visível no Desktop (`30 s`).
#[cfg(windows)]
const IDLE_POLL_INTERVAL: Duration = Duration::from_millis(30_000);
/// Timeout máximo aguardado pelos comandos síncronos enviados à thread MTA do coletor.
#[cfg(windows)]
const CONTROL_RPC_TIMEOUT: Duration = Duration::from_millis(2_500);
/// Constante Win32 `DRIVE_FIXED` indicando unidade de armazenamento local fixa.
#[cfg(windows)]
const WIN32_DRIVE_FIXED: u32 = 3;
/// Tipo NDIS `IF_TYPE_SOFTWARE_LOOPBACK` ignorado nas estatísticas de tráfego físico.
#[cfg(windows)]
const IF_TYPE_LOOPBACK: u32 = 24;
/// Constante COM `RPC_C_AUTHN_WINNT` utilizada em `CoSetProxyBlanket` para consultas WMI locais.
#[cfg(windows)]
const RPC_C_AUTHN_WINNT: u32 = 10;
/// Constante COM `RPC_C_AUTHZ_NONE` utilizada em `CoSetProxyBlanket`.
#[cfg(windows)]
const RPC_C_AUTHZ_NONE: u32 = 0;

/// Configuração ativa de monitoramento de ping e filtro de adaptadores compartilhada com a thread Win32.
#[cfg(windows)]
#[derive(Debug, Clone, PartialEq, Eq)]
struct NetworkMonitorConfig {
    /// Destino ICMP/TCP validado (`""` desativa monitoramento).
    ping_host: String,
    /// Identificadores (`luid:<hex>`) ou nomes selecionados manualmente (`[]` = automático).
    selected_adapters: Vec<String>,
}

#[cfg(windows)]
impl Default for NetworkMonitorConfig {
    fn default() -> Self {
        Self {
            ping_host: "1.1.1.1".to_owned(),
            selected_adapters: Vec::new(),
        }
    }
}

/// Mensagens fechadas aceitas pela fila serializada da thread de telemetria/controles Windows.
#[cfg(windows)]
enum TelemetryWorkerMsg {
    /// Alterna entre taxa rápida (`2s`) quando a aba está aberta e lenta (`10s`) em repouso.
    SetStreaming(bool),
    /// Atualiza imediatamente host de ping ou filtro de adaptadores de rede sem aguardar próximo ciclo.
    RefreshNetwork,
    /// Aplica ação fechada no sistema WASAPI do Windows e responde ao chamador com confirmação ou código de erro.
    AudioControl {
        cmd: GadgetsAudioControlCommandV1,
        reply: Sender<Result<(), &'static str>>,
    },
    /// Ajusta o brilho de um monitor validado via DDC/CI ou WMI (`0..=100`).
    BrightnessControl {
        monitor_id: String,
        percent: u8,
        reply: Sender<Result<(), &'static str>>,
    },
    /// Troca o plano de energia ativo entre os GUIDs previamente enumerados pelo Windows.
    PowerPlanControl {
        guid: String,
        reply: Sender<Result<(), &'static str>>,
    },
    /// Encerra ordenadamente a thread de coleta no fechamento da aplicação.
    Shutdown,
}

/// Callback invocado após cada atualização concluída do snapshot de telemetria Windows.
type SampleObserver = Arc<dyn Fn(&GadgetsSystemTelemetryV1) + Send + Sync>;

/// Gerenciador seguro do ciclo de vida do coletor nativo Windows (`PDH`/`DXGI`/`WASAPI`/`DDC-CI`/`WMI`).
#[derive(Clone)]
pub(crate) struct SystemTelemetryHandle {
    /// Último snapshot completo sanitizado disponível para leitura instantânea sem travar a UI.
    latest: Arc<Mutex<GadgetsSystemTelemetryV1>>,
    /// Último aplicativo/título em primeiro plano observado (`app-console`, nunca caminho completo).
    latest_foreground: Arc<Mutex<(String, String)>>,
    /// Canal de envio de controle e ciclo de vida para a thread MTA proprietária dos recursos Win32/COM.
    #[cfg(windows)]
    tx: Sender<TelemetryWorkerMsg>,
    /// Configuração compartilhada de destino de ping e filtro de adaptadores de rede.
    #[cfg(windows)]
    net_config: Arc<Mutex<NetworkMonitorConfig>>,
    /// Logger operacional compartilhado para auditar início, degradações e comandos de controle.
    diagnostics: OperationalLogger,
}

impl SystemTelemetryHandle {
    /// Projeta somente cinco números da última amostra em memória para os cartões do Notch.
    pub(crate) fn notch_metrics(&self) -> Option<crate::top_notch::WidgetMetrics> {
        let sample = self.latest.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        (sample.collected_at_epoch > 0).then(|| crate::top_notch::WidgetMetrics {
            cpu: sample.cpu_percent,
            gpu: (!sample.gpu_name.is_empty()).then_some(sample.gpu_percent),
            ram_mib: sample.memory_used_mb,
            ram_total_mib: sample.memory_total_mb,
            rx_kib: sample.net_rx_kbps,
            tx_kib: sample.net_tx_kbps,
            // Sem bateria (desktop) o percentual vai vazio e o widget mostra "Sem bateria".
            battery_percent: if sample.battery_present { sample.battery_percent } else { None },
            battery_charging: sample.battery_present && sample.battery_charging,
        })
    }

    /// Projeta somente os volumes da última amostra em memória para o widget de armazenamento.
    pub(crate) fn notch_disks(&self) -> Vec<crate::top_notch::GlanceDisk> {
        let sample = self.latest.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        sample
            .disks
            .iter()
            .take(crate::top_notch::GLANCE_MAX_DISKS)
            .map(|disk| crate::top_notch::GlanceDisk {
                mount: disk.mount.chars().take(8).collect(),
                label: disk.label.chars().take(24).collect(),
                used_gb_tenths: disk.used_gb_tenths,
                total_gb_tenths: disk.total_gb_tenths,
                used_percent: disk.used_percent.min(100),
            })
            .collect()
    }

    /// Inicializa o coletor Windows em thread dedicada com COM MTA e retorna o handle gerenciado.
    ///
    /// # Parâmetros
    /// - `diagnostics`: logger operacional já aberto pelo backend para registrar transições sem segredos (entrada).
    /// - `on_sample`: callback executado fora de locks quando uma nova amostra fica pronta (entrada).
    ///
    /// # Retorno
    /// Handle clonável de leitura rápida e envio seguro de comandos WASAPI / DDC-CI / Energia / Rede.
    #[cfg(windows)]
    pub(crate) fn start<F>(diagnostics: OperationalLogger, on_sample: F) -> Self
    where
        F: Fn(&GadgetsSystemTelemetryV1) + Send + Sync + 'static,
    {
        let latest = Arc::new(Mutex::new(GadgetsSystemTelemetryV1::default()));
        let latest_foreground = Arc::new(Mutex::new((String::new(), String::new())));
        let net_config = Arc::new(Mutex::new(NetworkMonitorConfig::default()));
        let (tx, rx) = mpsc::channel::<TelemetryWorkerMsg>();
        let observer: SampleObserver = Arc::new(on_sample);

        let latest_worker = Arc::clone(&latest);
        let fg_worker = Arc::clone(&latest_foreground);
        let net_cfg_worker = Arc::clone(&net_config);
        let diag_worker = diagnostics.clone();
        let spawn_res = std::thread::Builder::new()
            .name("tokibi-gadgets-telemetry".to_owned())
            .spawn(move || {
                run_windows_telemetry_worker(
                    latest_worker,
                    fg_worker,
                    net_cfg_worker,
                    rx,
                    observer,
                    diag_worker,
                );
            });

        if spawn_res.is_err() {
            let op_id = OperationalLogger::new_operation_id();
            let _ = diagnostics.record(LogEvent {
                component: "gadgets_telemetry",
                event: "gadgets_hub.telemetry.collector",
                severity: LogSeverity::Error,
                operation_id: &op_id,
                stage: "startup",
                outcome: "spawn_failed",
                error_code: Some("telemetry_thread_spawn_failed"),
                provider_id: None,
                platform_code: None,
                duration_ms: None,
            });
        }

        Self {
            latest,
            latest_foreground,
            tx,
            net_config,
            diagnostics,
        }
    }

    /// Inicializa stub neutro fora do Windows mantendo os mesmos contratos compiláveis.
    #[cfg(not(windows))]
    pub(crate) fn start<F>(diagnostics: OperationalLogger, _on_sample: F) -> Self
    where
        F: Fn(&GadgetsSystemTelemetryV1) + Send + Sync + 'static,
    {
        let mut init = GadgetsSystemTelemetryV1::default();
        init.collector_backend = "unavailable_non_windows".to_owned();
        Self {
            latest: Arc::new(Mutex::new(init)),
            latest_foreground: Arc::new(Mutex::new((String::new(), String::new()))),
            diagnostics,
        }
    }

    /// Retorna cópia instantânea da última amostra coletada pelo adaptador Windows.
    pub(crate) fn current_snapshot(&self) -> GadgetsSystemTelemetryV1 {
        let guard = match self.latest.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        guard.clone()
    }

    /// Retorna executável e título sanitizado da janela em foco mais recente (`app-console`).
    pub(crate) fn current_foreground_app(&self) -> (String, String) {
        let guard = match self.latest_foreground.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        guard.clone()
    }

    /// Notifica se a aba `Gadgets` está visível para acelerar a coleta (`2s`) ou economizar energia (`10s`).
    ///
    /// # Parâmetros
    /// - `active`: `true` quando a aba `#tab-gadgets` está aberta na moldura principal (entrada).
    pub(crate) fn set_streaming_active(&self, active: bool) {
        #[cfg(windows)]
        {
            let _ = self.tx.send(TelemetryWorkerMsg::SetStreaming(active));
        }
        #[cfg(not(windows))]
        let _ = active;
    }

    /// Encaminha um comando fechado de áudio WASAPI à thread MTA e aguarda confirmação limitada.
    ///
    /// # Parâmetros
    /// - `cmd`: operação fechada validada na fronteira IPC (`MasterVolume`, `MicMute`, `AppVolume`, etc., entrada).
    ///
    /// # Retorno
    /// `Ok(())` após aplicar e atualizar a telemetria, ou código estável em falha/timeout.
    pub(crate) fn apply_audio_control(
        &self,
        cmd: GadgetsAudioControlCommandV1,
    ) -> Result<(), &'static str> {
        #[cfg(windows)]
        {
            let (reply_tx, reply_rx) = mpsc::channel();
            if self
                .tx
                .send(TelemetryWorkerMsg::AudioControl {
                    cmd,
                    reply: reply_tx,
                })
                .is_err()
            {
                return Err("telemetry_worker_unavailable");
            }
            match reply_rx.recv_timeout(CONTROL_RPC_TIMEOUT) {
                Ok(res) => res,
                Err(_) => Err("telemetry_control_timeout"),
            }
        }
        #[cfg(not(windows))]
        {
            let _ = cmd;
            Err("telemetry_windows_only")
        }
    }

    /// Ajusta o brilho percentual (`0..=100`) de um monitor conhecido via DDC/CI ou WMI.
    ///
    /// # Parâmetros
    /// - `monitor_id`: identificador curto enumerado pela última amostra (`"ddc_0"`, `"wmi_0"`, entrada).
    /// - `percent`: novo brilho desejado (`0..=100`, entrada).
    pub(crate) fn apply_display_brightness(
        &self,
        monitor_id: &str,
        percent: u8,
    ) -> Result<(), &'static str> {
        #[cfg(windows)]
        {
            let clean_id = sanitize_plain_text(monitor_id, 24);
            if clean_id.is_empty() {
                return Err("invalid_monitor_id");
            }
            let (reply_tx, reply_rx) = mpsc::channel();
            if self
                .tx
                .send(TelemetryWorkerMsg::BrightnessControl {
                    monitor_id: clean_id,
                    percent: percent.min(100),
                    reply: reply_tx,
                })
                .is_err()
            {
                return Err("telemetry_worker_unavailable");
            }
            match reply_rx.recv_timeout(CONTROL_RPC_TIMEOUT) {
                Ok(res) => res,
                Err(_) => Err("telemetry_control_timeout"),
            }
        }
        #[cfg(not(windows))]
        {
            let _ = (monitor_id, percent);
            Err("telemetry_windows_only")
        }
    }

    /// Alterna o plano de energia ativo do Windows para um GUID válido previamente enumerado.
    ///
    /// # Parâmetros
    /// - `plan_guid`: string UUID canônica retornada na lista `powerPlans` (entrada).
    pub(crate) fn apply_power_plan(&self, plan_guid: &str) -> Result<(), &'static str> {
        #[cfg(windows)]
        {
            let clean_guid = sanitize_plain_text(plan_guid, 48);
            if clean_guid.is_empty() {
                return Err("invalid_power_plan_guid");
            }
            let (reply_tx, reply_rx) = mpsc::channel();
            if self
                .tx
                .send(TelemetryWorkerMsg::PowerPlanControl {
                    guid: clean_guid,
                    reply: reply_tx,
                })
                .is_err()
            {
                return Err("telemetry_worker_unavailable");
            }
            match reply_rx.recv_timeout(CONTROL_RPC_TIMEOUT) {
                Ok(res) => res,
                Err(_) => Err("telemetry_control_timeout"),
            }
        }
        #[cfg(not(windows))]
        {
            let _ = plan_guid;
            Err("telemetry_windows_only")
        }
    }

    /// Solicita atualização da configuração de Ping e filtro de adaptadores de rede ao coletor.
    ///
    /// # Parâmetros
    /// - `ping_host`: hostname ou endereço IPv4/IPv6 validado (`""` desativa monitoramento, entrada).
    /// - `selected_adapters`: identificadores (`luid:<hex>`) ou nomes selecionados (`[]` = automático, entrada).
    pub(crate) fn apply_network_monitoring_config(
        &self,
        ping_host: &str,
        selected_adapters: &[String],
    ) {
        #[cfg(windows)]
        {
            let clean_host = sanitize_ping_host(ping_host).unwrap_or_default();
            let mut clean_selected = Vec::new();
            for item in selected_adapters.iter().take(16) {
                let s = sanitize_plain_text(item, 64);
                if !s.is_empty() {
                    clean_selected.push(s);
                }
            }
            {
                let mut guard = match self.net_config.lock() {
                    Ok(g) => g,
                    Err(poisoned) => poisoned.into_inner(),
                };
                if guard.ping_host == clean_host && guard.selected_adapters == clean_selected {
                    return;
                }
                guard.ping_host = clean_host;
                guard.selected_adapters = clean_selected;
            }
            let _ = self.tx.send(TelemetryWorkerMsg::RefreshNetwork);
        }
        #[cfg(not(windows))]
        let _ = (ping_host, selected_adapters);
    }

    /// Solicita parada limpa da thread em segundo plano ao encerrar a aplicação Tauri.
    pub(crate) fn shutdown(&self) {
        #[cfg(windows)]
        {
            let _ = self.tx.send(TelemetryWorkerMsg::Shutdown);
        }
        let op_id = OperationalLogger::new_operation_id();
        let _ = self.diagnostics.record(LogEvent {
            component: "gadgets_telemetry",
            event: "gadgets_hub.telemetry.collector",
            severity: LogSeverity::Info,
            operation_id: &op_id,
            stage: "shutdown",
            outcome: "requested",
            error_code: None,
            provider_id: None,
            platform_code: None,
            duration_ms: None,
        });
    }
}

/// Guarda RAII para garantir chamada balanceada de `CoUninitialize` na thread MTA de telemetria.
#[cfg(windows)]
struct ComMtaGuard(bool);

#[cfg(windows)]
impl ComMtaGuard {
    /// Inicializa COM no modo `COINIT_MULTITHREADED` apenas para a thread corrente.
    fn init() -> Result<Self, i32> {
        // SAFETY: chamada na abertura de nossa thread dedicada sem compartilhamento com a thread STA da UI.
        let hr = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
        if hr.is_ok() {
            Ok(Self(true))
        } else {
            Err(hr.0)
        }
    }
}

#[cfg(windows)]
impl Drop for ComMtaGuard {
    fn drop(&mut self) {
        if self.0 {
            // SAFETY: pareado exclusivamente com `CoInitializeEx` bem-sucedido na mesma thread.
            unsafe { CoUninitialize() };
            self.0 = false;
        }
    }
}

/// Guarda RAII para fechamento automático de `HANDLE` Win32 (snapshots e processos).
#[cfg(windows)]
struct HandleGuard(HANDLE);

#[cfg(windows)]
impl Drop for HandleGuard {
    fn drop(&mut self) {
        if !self.0.is_invalid() && !self.0.0.is_null() {
            // SAFETY: handle pertence exclusivamente a este guarda local e ainda não foi fechado.
            unsafe {
                let _ = CloseHandle(self.0);
            }
        }
    }
}

/// Guarda RAII para chave aberta do Registro Windows (`HKEY`).
#[cfg(windows)]
struct RegKeyGuard(HKEY);

#[cfg(windows)]
impl Drop for RegKeyGuard {
    fn drop(&mut self) {
        if !self.0.is_invalid() {
            // SAFETY: `self.0` veio de `RegOpenKeyExW` bem-sucedido.
            unsafe {
                let _ = RegCloseKey(self.0);
            }
        }
    }
}

/// Guarda RAII para tabela de interfaces alocada por `GetIfTable2`.
#[cfg(windows)]
struct MibTableGuard(*mut MIB_IF_TABLE2);

#[cfg(windows)]
impl Drop for MibTableGuard {
    fn drop(&mut self) {
        if !self.0.is_null() {
            // SAFETY: ponteiro alocado exclusivamente por `GetIfTable2`.
            unsafe { FreeMibTable(self.0 as *const c_void) };
        }
    }
}

/// Guarda RAII para lista de monitores físicos obtidos por `GetPhysicalMonitorsFromHMONITOR`.
#[cfg(windows)]
struct PhysicalMonitorsGuard(Vec<PHYSICAL_MONITOR>);

#[cfg(windows)]
impl Drop for PhysicalMonitorsGuard {
    fn drop(&mut self) {
        if !self.0.is_empty() {
            // SAFETY: os handles físicos retornados por `GetPhysicalMonitorsFromHMONITOR` são liberados juntos aqui.
            unsafe {
                let _ = DestroyPhysicalMonitors(&self.0);
            }
        }
    }
}

/// Guarda RAII para ponteiramento de GUID retornado por `PowerGetActiveScheme` (`LocalFree`).
#[cfg(windows)]
struct LocalGuidGuard(*mut GUID);

#[cfg(windows)]
impl Drop for LocalGuidGuard {
    fn drop(&mut self) {
        if !self.0.is_null() {
            // SAFETY: memória alocada pelo subsistema `powrprof` liberável com `LocalFree`.
            unsafe {
                let _ = LocalFree(Some(HLOCAL(self.0 as *mut c_void)));
            }
        }
    }
}

/// Guarda RAII garantindo limpeza de `PROPVARIANT` após leitura de propriedades COM.
#[cfg(windows)]
struct PropVariantGuard(PROPVARIANT);

#[cfg(windows)]
impl Drop for PropVariantGuard {
    fn drop(&mut self) {
        // SAFETY: `self.0` é uma struct COM inicializada que precisa liberar alocações internas.
        unsafe {
            let _ = PropVariantClear(&mut self.0);
        }
    }
}

/// Guarda RAII garantindo limpeza de `VARIANT` em leituras e invocações WMI.
#[cfg(windows)]
struct VariantGuard(VARIANT);

#[cfg(windows)]
impl Drop for VariantGuard {
    fn drop(&mut self) {
        // SAFETY: libera eventuais `BSTR` ou arrays contidos no `VARIANT`.
        unsafe {
            let _ = VariantClear(&mut self.0);
        }
    }
}

/// Guarda RAII para fechar handle nativo criado por `IcmpCreateFile`.
#[cfg(windows)]
struct IcmpHandleGuard(HANDLE);

#[cfg(windows)]
impl Drop for IcmpHandleGuard {
    fn drop(&mut self) {
        // SAFETY: handle válido retornado por `IcmpCreateFile` sem aliases externos.
        unsafe {
            let _ = IcmpCloseHandle(self.0);
        }
    }
}

/// Estado persistente entre ticks dos contadores incrementais do adaptador Windows.
#[cfg(windows)]
struct WindowsTelemetryCollector {
    /// Marca estática do processador lida uma única vez no Registro local.
    cpu_brand: String,
    /// Quantidade de processadores lógicos relatada pelo Windows.
    logical_cores: u16,
    /// Amostra anterior `(idle, kernel, user)` para cálculo exato de delta de CPU global.
    prev_cpu_times: Option<(u64, u64, u64)>,
    /// Query PDH persistente para GPU Engine e zona térmica opcional (`None` se indisponível).
    pdh_query: Option<PdhState>,
    /// Contadores anteriores `(in_octets, out_octets)` indexados por `InterfaceLuid` para KiB/s.
    prev_net_bytes: HashMap<u64, (u64, u64)>,
    /// Timestamp da medição anterior de rede para dividir exatamente pelo delta real de segundos.
    prev_net_at: Option<Instant>,
    /// Último host efetivamente medido via ICMP/TCP para invalidar cache em troca de alvo.
    last_ping_host: String,
    /// Timestamp da última sondagem de ping para respeitar cadência mínima `PING_MEASURE_INTERVAL`.
    last_ping_at: Option<Instant>,
    /// Última latência em milissegundos obtida para `last_ping_host`.
    last_ping_ms: Option<u32>,
    /// Estado de sucesso da última sondagem de ping.
    last_ping_ok: bool,
    /// Tempos anteriores de CPU por processo `(pid, creation_100ns)` para calcular `%` real e detectar reuso de PID.
    prev_proc_cpu: HashMap<(u32, u64), u64>,
    /// Timestamp da medição anterior de processos.
    prev_proc_at: Option<Instant>,
    /// Cache em RAM de ícones PNG `24×24` indexados por executável em minúsculas (nunca grava caminhos).
    proc_icons: HashMap<String, Option<String>>,
    /// Ciclos restantes antes de tentar novamente processos sem ícone resolvido (`None`).
    proc_icon_retry_after: HashMap<String, u8>,
    /// Último mapa curto `"out_0"` / `"in_0"` -> ID interno WASAPI (mantido fora da UI).
    audio_endpoint_map: HashMap<String, String>,
    /// Mapa curto `"wmi_0"` -> `InstanceName` WMI para monitores internos de notebook.
    wmi_display_instances: HashMap<String, String>,
    /// Sessão WMI `root\WMI` reaproveitada entre ciclos para evitar reconexão COM repetida a cada 2s.
    wmi_services: Option<IWbemServices>,
    /// Conjunto de GUIDs válidos de planos de energia enumerados na última coleta.
    known_power_guids: HashMap<String, GUID>,
    /// Históricos rolantes acumulados em memória (`36` amostras + `48` picos WASAPI).
    cpu_history: Vec<u8>,
    gpu_history: Vec<u8>,
    /// Histórico de cada placa de vídeo, pela chave dela nos contadores do Windows.
    gpu_card_history: HashMap<String, Vec<u8>>,
    memory_history: Vec<u8>,
    net_history_kbps: Vec<u32>,
    audio_peak_history: Vec<u8>,
    /// Último perfil de áudio aplicado (`balanced`, `call_focus`, `music_hi`, `silent_night` ou `""`).
    active_profile_id: String,
    /// Estado de transmissão ativa por apertar-para-falar (`push-to-talk`) e backup do mudo prévio.
    push_to_talk_active: bool,
    /// Entrada aberta pelo apertar-para-falar: ID interno WASAPI e mudo que ela tinha antes.
    ptt_saved: Option<(String, bool)>,
    /// Mudo a devolver aos microfones que falharam ao encerrar a fala, pelo ID interno WASAPI.
    ptt_restore: HashMap<String, bool>,
    /// Instante em que a fala termina sem renovação ou em que a devolução pendente é tentada de novo.
    ptt_deadline: Option<Instant>,
    /// Mudo de cada endpoint antes do silêncio de emergência, pelo ID interno WASAPI.
    panic_saved: HashMap<String, bool>,
    /// Preferências e volumes salvos para redução automática durante fala (`audio-ducking`).
    ducking_enabled: bool,
    ducking_level_percent: u8,
    ducking_saved_volumes: HashMap<String, f32>,
    /// Preferências e backup reversível de roteamento/priorização WASAPI (`audio-routing`).
    routing_mode: String,
    routing_target_key: Option<String>,
    routing_saved: HashMap<String, (f32, bool)>,
    /// Última leitura das baterias Bluetooth e o instante em que foi feita.
    device_batteries: Vec<GadgetsDeviceBatteryV1>,
    device_batteries_at: Option<Instant>,
    /// Pede a restauração das sessões antes de aplicar outro modo ou outro aplicativo.
    routing_changed: bool,
}

/// Ponteiros PDH encapsulados com fechamento garantido no `Drop`.
#[cfg(windows)]
struct PdhState {
    query: PDH_HQUERY,
    gpu_counter: Option<PDH_HCOUNTER>,
    /// Memória dedicada e compartilhada em uso por placa de vídeo, somando todos os programas.
    gpu_dedicated_counter: Option<PDH_HCOUNTER>,
    gpu_shared_counter: Option<PDH_HCOUNTER>,
    temp_counter: Option<PDH_HCOUNTER>,
}

#[cfg(windows)]
impl Drop for PdhState {
    fn drop(&mut self) {
        if !self.query.is_invalid() {
            // SAFETY: `self.query` pertence exclusivamente a esta estrutura.
            unsafe {
                let _ = PdhCloseQuery(self.query);
            }
        }
    }
}

/// Converte texto Rust para UTF-16 terminado por `\0` para chamadas Win32 `*W`.
#[cfg(windows)]
fn to_wide_null(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

/// Converte um slice UTF-16 terminado em zero para `String` sanitizada sem espaços extras.
#[cfg(windows)]
fn utf16_z_to_sanitized(buf: &[u16], max_chars: usize) -> String {
    let end = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    let raw = String::from_utf16_lossy(&buf[..end]);
    let normalized = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    sanitize_plain_text(&normalized, max_chars)
}

/// Converte `FILETIME` Win32 em inteiro `u64` de unidades de 100 nanossegundos.
#[cfg(windows)]
fn filetime_to_u64(ft: FILETIME) -> u64 {
    (u64::from(ft.dwHighDateTime) << 32) | u64::from(ft.dwLowDateTime)
}

/// Retorna época UNIX atual em segundos para carimbo da amostra.
#[cfg(windows)]
fn now_unix_epoch_sec() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

/// Lê o nome do processador no Registro (`HKLM\HARDWARE\DESCRIPTION\System\CentralProcessor\0`).
#[cfg(windows)]
fn read_cpu_brand_from_registry() -> String {
    let subkey = to_wide_null(r"HARDWARE\DESCRIPTION\System\CentralProcessor\0");
    let value_name = to_wide_null("ProcessorNameString");
    let mut hkey = HKEY::default();
    // SAFETY: ponteiros válidos e acesso estritamente `KEY_READ`.
    let status = unsafe {
        RegOpenKeyExW(
            HKEY_LOCAL_MACHINE,
            PCWSTR(subkey.as_ptr()),
            Some(0),
            KEY_READ,
            &mut hkey,
        )
    };
    if status.is_err() {
        return "Processador Windows".to_owned();
    }
    let _key_guard = RegKeyGuard(hkey);

    let mut reg_type = REG_SZ;
    let mut buf = [0u16; 128];
    let mut byte_len = (buf.len() * 2) as u32;
    // SAFETY: `byte_len` reflete exatamente o tamanho em bytes do buffer stack gravável.
    let q_status = unsafe {
        RegQueryValueExW(
            hkey,
            PCWSTR(value_name.as_ptr()),
            None,
            Some(&mut reg_type as *mut REG_VALUE_TYPE),
            Some(buf.as_mut_ptr() as *mut u8),
            Some(&mut byte_len),
        )
    };
    if q_status.is_err() || reg_type != REG_SZ {
        return "Processador Windows".to_owned();
    }
    let count = ((byte_len as usize) / 2).min(buf.len());
    let name = utf16_z_to_sanitized(&buf[..count], 64);
    if name.is_empty() {
        "Processador Windows".to_owned()
    } else {
        name
    }
}

/// Consulta quantidade de processadores lógicos no sistema.
#[cfg(windows)]
fn read_logical_core_count() -> u16 {
    let mut info = SYSTEM_INFO::default();
    // SAFETY: ponteiro válido em stack; API de leitura simples sem efeitos colaterais.
    unsafe { GetSystemInfo(&mut info) };
    (info.dwNumberOfProcessors.clamp(1, u16::MAX as u32)) as u16
}

/// Inicializa query PDH em inglês para GPU Engine e zona térmica ACPI opcional.
#[cfg(windows)]
fn init_pdh_sampler() -> Option<PdhState> {
    let mut query = PDH_HQUERY::default();
    // SAFETY: ponteiro de saída válido inicializado antes do uso.
    if unsafe { PdhOpenQueryW(PCWSTR::null(), 0, &mut query) } != 0 || query.is_invalid() {
        return None;
    }

    // Um contador que este Windows não oferece fica de fora, e os outros continuam valendo.
    let add = |path: &str| {
        let path = to_wide_null(path);
        let mut counter = PDH_HCOUNTER::default();
        // SAFETY: `query` está aberta, `path` termina em zero e `counter` é gravável durante a chamada.
        (unsafe { PdhAddEnglishCounterW(query, PCWSTR(path.as_ptr()), 0, &mut counter) } == 0).then_some(counter)
    };
    let gpu_counter = add(r"\GPU Engine(*engtype_3D*)\Utilization Percentage");
    let gpu_dedicated_counter = add(r"\GPU Adapter Memory(*)\Dedicated Usage");
    let gpu_shared_counter = add(r"\GPU Adapter Memory(*)\Shared Usage");
    let temp_counter = add(r"\Thermal Zone Information(*)\Temperature");

    // Primeira coleta inicializa a linha de base necessária aos contadores de taxa PDH.
    unsafe {
        let _ = PdhCollectQueryData(query);
    }

    Some(PdhState {
        query,
        gpu_counter,
        gpu_dedicated_counter,
        gpu_shared_counter,
        temp_counter,
    })
}

/// Lê os valores formatados de um contador PDH wildcard em vetor heap reutilizável.
#[cfg(windows)]
fn read_pdh_counter_array(counter: PDH_HCOUNTER) -> Vec<(String, f64)> {
    let mut buf_size: u32 = 0;
    let mut item_count: u32 = 0;
    // SAFETY: consulta inicial do tamanho necessário passando buffer nulo conforme documentação PDH.
    let status = unsafe {
        PdhGetFormattedCounterArrayW(
            counter,
            PDH_FMT_DOUBLE,
            &mut buf_size,
            &mut item_count,
            None,
        )
    };
    if status != PDH_MORE_DATA || buf_size == 0 || item_count == 0 {
        return Vec::new();
    }
    let item_size = std::mem::size_of::<PDH_FMT_COUNTERVALUE_ITEM_W>().max(1);
    let cap_items = (buf_size as usize).div_ceil(item_size).min(4096);
    let mut raw_buf = vec![PDH_FMT_COUNTERVALUE_ITEM_W::default(); cap_items];
    buf_size = (raw_buf.len() * item_size) as u32;
    item_count = 0;

    // SAFETY: buffer alinhado e dimensionado para comportar `raw_buf.len()` elementos PDH.
    let status2 = unsafe {
        PdhGetFormattedCounterArrayW(
            counter,
            PDH_FMT_DOUBLE,
            &mut buf_size,
            &mut item_count,
            Some(raw_buf.as_mut_ptr()),
        )
    };
    if status2 != 0 {
        return Vec::new();
    }
    let count = (item_count as usize).min(raw_buf.len());
    let mut out = Vec::with_capacity(count);
    // Extrai apenas itens cujo código PDH indica amostra válida ou nova (`0` ou `1`).
    for item in &raw_buf[..count] {
        // SAFETY: `szName` aponta para string terminada em nulo dentro do mesmo buffer `raw_buf`.
        let name = if !item.szName.is_null() {
            unsafe { item.szName.to_string().unwrap_or_default() }
        } else {
            String::new()
        };
        // SAFETY: solicitamos explicitamente formato `PDH_FMT_DOUBLE`.
        let val = unsafe { item.FmtValue.Anonymous.doubleValue };
        if item.FmtValue.CStatus <= 1 && val.is_finite() {
            out.push((name, val));
        }
    }
    out
}

/// Leituras dos contadores do Windows somadas por placa de vídeo, com a chave de `gpu_key`.
#[cfg(windows)]
#[derive(Default)]
struct GpuCounters {
    /// Uso do motor 3D em porcentagem.
    load: BTreeMap<String, f64>,
    /// Memória dedicada em uso, em bytes.
    dedicated: BTreeMap<String, f64>,
    /// Memória compartilhada em uso, em bytes.
    shared: BTreeMap<String, f64>,
}

/// Lista as placas de vídeo do PC com o uso de cada uma. O adaptador por software só entra quando não há outro.
///
/// # Parâmetros
/// - `counters`: leituras do ciclo atual (entrada).
/// - `history`: amostras anteriores de cada placa; as que saíram do PC são descartadas (entrada/saída).
#[cfg(windows)]
fn collect_gpus(counters: &GpuCounters, history: &mut HashMap<String, Vec<u8>>) -> Vec<GadgetsGpuV1> {
    // SAFETY: instancia factory DXGI 1.1 apenas para leitura local de propriedades do adaptador.
    let Ok(factory) = (unsafe { CreateDXGIFactory1::<IDXGIFactory1>() }) else {
        return Vec::new();
    };
    let mut hardware: Vec<(String, GadgetsGpuV1)> = Vec::new();
    let mut software = Vec::new();
    // Percorre até 8 adaptadores, na ordem em que o Windows os lista.
    for index in 0..8u32 {
        // SAFETY: iteração padrão DXGI até `DXGI_ERROR_NOT_FOUND`.
        let Ok(adapter) = (unsafe { factory.EnumAdapters1(index) }) else {
            break;
        };
        // SAFETY: leitura de descritor DXGI pertencente ao adaptador enumerado.
        let Ok(desc) = (unsafe { adapter.GetDesc1() }) else {
            continue;
        };
        let key = gpu_key(desc.AdapterLuid.HighPart, desc.AdapterLuid.LowPart);
        if hardware.iter().any(|(known, _)| *known == key) {
            continue;
        }
        let megabytes = |used: &BTreeMap<String, f64>| used.get(&key).map_or(0, |bytes| (*bytes / (1024.0 * 1024.0)) as u64);
        let name = utf16_z_to_sanitized(&desc.Description, 64);
        let gpu = GadgetsGpuV1 {
            name: if name.is_empty() { "Placa de vídeo".to_owned() } else { name },
            percent: counters.load.get(&key).map_or(0, |load| load.round().clamp(0.0, 100.0) as u8),
            history: Vec::new(),
            vram_used_mb: megabytes(&counters.dedicated),
            vram_total_mb: (desc.DedicatedVideoMemory as u64) / (1024 * 1024),
            shared_mb: megabytes(&counters.shared),
        };
        if (desc.Flags & (DXGI_ADAPTER_FLAG_SOFTWARE.0 as u32)) == 0 { hardware.push((key, gpu)) } else { software.push((key, gpu)) }
    }
    let mut found = if hardware.is_empty() { software } else { hardware };
    history.retain(|key, _| found.iter().any(|(known, _)| known == key));
    for (key, gpu) in &mut found {
        let samples = history.entry(key.clone()).or_default();
        push_telemetry_history(samples, gpu.percent, GADGETS_TELEMETRY_HISTORY_LEN);
        gpu.history = samples.clone();
    }
    let mut gpus: Vec<GadgetsGpuV1> = found.into_iter().map(|(_, gpu)| gpu).collect();
    number_twins(&mut gpus);
    gpus
}

/// Coleta espaço livre e ocupado das unidades locais fixas (`C:`, `D:`, ...).
#[cfg(windows)]
fn collect_fixed_disks() -> Vec<GadgetsDiskTelemetryV1> {
    // SAFETY: consulta rápida de bitmask de letras de unidade montadas.
    let mask = unsafe { GetLogicalDrives() };
    let mut disks = Vec::new();
    // Itera letras `A`..`Z` limitando a saída final a 12 volumes fixos relevantes.
    for bit in 0u32..26u32 {
        if (mask & (1 << bit)) == 0 {
            continue;
        }
        let letter = (b'A' + bit as u8) as char;
        let root_path = format!("{letter}:\\");
        let root_w = to_wide_null(&root_path);
        // SAFETY: `root_w` é nulo-terminado UTF-16 válido.
        let dtype = unsafe { GetDriveTypeW(PCWSTR(root_w.as_ptr())) };
        if dtype != WIN32_DRIVE_FIXED {
            continue;
        }
        let mut free_avail = 0u64;
        let mut total_bytes = 0u64;
        let mut total_free = 0u64;
        // SAFETY: ponteiros de saída válidos graváveis na stack.
        let ok = unsafe {
            GetDiskFreeSpaceExW(
                PCWSTR(root_w.as_ptr()),
                Some(&mut free_avail),
                Some(&mut total_bytes),
                Some(&mut total_free),
            )
        }
        .is_ok();
        if !ok || total_bytes == 0 {
            continue;
        }
        let mut vol_name_buf = [0u16; 64];
        // SAFETY: consulta opcional somente do rótulo do volume local.
        let vol_ok = unsafe {
            GetVolumeInformationW(
                PCWSTR(root_w.as_ptr()),
                Some(&mut vol_name_buf),
                None,
                None,
                None,
                None,
            )
        }
        .is_ok();
        let label = if vol_ok {
            let clean = utf16_z_to_sanitized(&vol_name_buf, 28);
            if clean.is_empty() {
                "Disco local".to_owned()
            } else {
                clean
            }
        } else {
            "Disco local".to_owned()
        };

        let used_bytes = total_bytes.saturating_sub(total_free);
        const ONE_GIB: u64 = 1_073_741_824;
        let total_gb_tenths = ((total_bytes.saturating_mul(10)) / ONE_GIB).min(u32::MAX as u64) as u32;
        let used_gb_tenths = ((used_bytes.saturating_mul(10)) / ONE_GIB).min(u32::MAX as u64) as u32;
        let used_percent = ((used_bytes.saturating_mul(100)) / total_bytes).min(100) as u8;

        disks.push(GadgetsDiskTelemetryV1 {
            mount: format!("{letter}:"),
            label,
            used_gb_tenths,
            total_gb_tenths,
            used_percent,
        });
        if disks.len() >= 12 {
            break;
        }
    }
    disks
}

/// Dimensão lateral fixa dos ícones de processo exportados em PNG (`24×24` px).
#[cfg(windows)]
const PROC_ICON_EDGE_PX: usize = 24;
/// Quantidade padrão de processos retornados ao snapshot para cobrir ao menos 20 itens na UI.
#[cfg(windows)]
const MAX_TOP_PROCESSES: usize = 24;
/// Teto máximo de executáveis distintos mantidos em cache de ícones na RAM.
#[cfg(windows)]
const MAX_CACHED_PROC_ICONS: usize = 192;
/// Ciclos de espera antes de tentar extrair novamente um ícone que falhou temporariamente (`~30 s`).
#[cfg(windows)]
const ICON_RETRY_CYCLES: u8 = 15;

/// Guarda RAII para destruir `HICON` Win32 ao sair do escopo.
#[cfg(windows)]
struct IconGuard(HICON);

#[cfg(windows)]
impl Drop for IconGuard {
    fn drop(&mut self) {
        if !self.0.is_invalid() {
            // SAFETY: `self.0` é um handle exclusivo obtido via `ExtractIconExW` ou `SHGetFileInfoW`.
            unsafe {
                let _ = DestroyIcon(self.0);
            }
        }
    }
}

/// Guarda RAII para liberar `HDC` de memória criado por `CreateCompatibleDC`.
#[cfg(windows)]
struct MemDcGuard(HDC);

#[cfg(windows)]
impl Drop for MemDcGuard {
    fn drop(&mut self) {
        if !self.0.is_invalid() {
            // SAFETY: `self.0` pertence a esta função e não tem objetos próprios selecionados após o drop de `GdiBitmapGuard`.
            unsafe {
                let _ = DeleteDC(self.0);
            }
        }
    }
}

/// Guarda RAII para restaurar a seleção anterior no DC e liberar `HBITMAP` de seção DIB.
#[cfg(windows)]
struct GdiBitmapGuard {
    dc: HDC,
    prev_obj: HGDIOBJ,
    bmp: HBITMAP,
}

#[cfg(windows)]
impl Drop for GdiBitmapGuard {
    fn drop(&mut self) {
        if !self.dc.is_invalid() && !self.prev_obj.is_invalid() {
            // SAFETY: restaura o bitmap original antes de excluir `self.bmp`.
            unsafe {
                let _ = SelectObject(self.dc, self.prev_obj);
            }
        }
        if !self.bmp.is_invalid() {
            // SAFETY: `self.bmp` foi criado nesta função e já não está selecionado em nenhum DC.
            unsafe {
                let _ = DeleteObject(HGDIOBJ(self.bmp.0));
            }
        }
    }
}

/// Rasteriza `hicon` em fundo preto e branco recuperando o canal alfa real para qualquer ícone Win32 e codifica PNG `24×24`.
///
/// # Parâmetros
/// - `hicon`: identificador Win32 do ícone carregado; continua pertencendo ao chamador (entrada).
///
/// # Retorno
/// `Some("data:image/png;base64,...")` validado dentro de `6 KiB`, ou `None` em falha GDI/WinRT.
#[cfg(windows)]
fn draw_hicon_to_png_data_url(hicon: HICON) -> Option<String> {
    if hicon.is_invalid() {
        return None;
    }
    let edge = PROC_ICON_EDGE_PX;
    let px_count = edge * edge;

    // SAFETY: cria DC de memória efêmero fechado pelo `MemDcGuard`.
    let hdc = unsafe { CreateCompatibleDC(None) };
    if hdc.is_invalid() {
        return None;
    }
    let _dc_guard = MemDcGuard(hdc);

    let bmi = BITMAPINFO {
        bmiHeader: BITMAPINFOHEADER {
            biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: edge as i32,
            biHeight: -(edge as i32),
            biPlanes: 1,
            biBitCount: 32,
            biCompression: BI_RGB.0,
            ..Default::default()
        },
        ..Default::default()
    };

    let mut bits_raw: *mut c_void = ptr::null_mut();
    // SAFETY: `bmi` descreve DIB top-down 32bpp de `edge × edge`; `bits_raw` permanece válido até o drop do `GdiBitmapGuard`.
    let bmp = unsafe { CreateDIBSection(Some(hdc), &bmi, DIB_RGB_COLORS, &mut bits_raw, None, 0) }
        .ok()?;
    if bmp.is_invalid() || bits_raw.is_null() {
        return None;
    }
    // SAFETY: seleciona o DIB no DC de memória e garante restauração antes de `DeleteObject`.
    let prev_obj = unsafe { SelectObject(hdc, HGDIOBJ(bmp.0)) };
    let _bmp_guard = GdiBitmapGuard {
        dc: hdc,
        prev_obj,
        bmp,
    };

    // Passagem 1: desenha sobre preto opaco (`0xFF000000`) para obter `src * alpha`.
    let black_buf = {
        // SAFETY: seção DIB contém exatamente `px_count` palavras `u32` contíguas em memória gravável.
        let pixels = unsafe { std::slice::from_raw_parts_mut(bits_raw as *mut u32, px_count) };
        pixels.fill(0xFF00_0000);
        // SAFETY: `hdc`, `bmp` e `hicon` válidos na thread corrente.
        if unsafe { DrawIconEx(hdc, 0, 0, hicon, edge as i32, edge as i32, 0, None, DI_NORMAL) }
            .is_err()
        {
            return None;
        }
        // SAFETY: força conclusão das operações GDI pendentes antes da leitura direta dos bits.
        unsafe {
            let _ = GdiFlush();
        }
        // SAFETY: lê cópia imediata dos `px_count * 4` bytes BGRx resultantes.
        unsafe { std::slice::from_raw_parts(bits_raw as *const u8, px_count * 4) }.to_vec()
    };

    // Passagem 2: desenha sobre branco opaco (`0xFFFFFFFF`) para recuperar alfa real pela diferença `branco - preto`.
    let white_buf = {
        // SAFETY: sobrescreve a mesma seção DIB já alocada com branco sólido.
        let pixels = unsafe { std::slice::from_raw_parts_mut(bits_raw as *mut u32, px_count) };
        pixels.fill(0xFFFF_FFFF);
        // SAFETY: segunda rasterização idêntica sobre branco.
        if unsafe { DrawIconEx(hdc, 0, 0, hicon, edge as i32, edge as i32, 0, None, DI_NORMAL) }
            .is_err()
        {
            return None;
        }
        // SAFETY: sincroniza desenho GDI antes de ler memória do DIB.
        unsafe {
            let _ = GdiFlush();
        }
        // SAFETY: ponteiro válido para `px_count * 4` bytes.
        unsafe { std::slice::from_raw_parts(bits_raw as *const u8, px_count * 4) }.to_vec()
    };

    let mut bgra = vec![0u8; px_count * 4];
    let mut any_visible = false;
    // Percorre cada pixel BGRA combinando as duas passagens em alfa pré-multiplicado limpo.
    for i in 0..px_count {
        let off = i * 4;
        let b_b = black_buf[off];
        let b_g = black_buf[off + 1];
        let b_r = black_buf[off + 2];

        let w_b = white_buf[off];
        let w_g = white_buf[off + 1];
        let w_r = white_buf[off + 2];

        let diff_max = w_b
            .saturating_sub(b_b)
            .max(w_g.saturating_sub(b_g))
            .max(w_r.saturating_sub(b_r));
        let alpha = 255u8.saturating_sub(diff_max);
        if alpha > 0 {
            any_visible = true;
        }
        bgra[off] = b_b.min(alpha);
        bgra[off + 1] = b_g.min(alpha);
        bgra[off + 2] = b_r.min(alpha);
        bgra[off + 3] = alpha;
    }

    if !any_visible {
        return None;
    }

    let out_stream = InMemoryRandomAccessStream::new().ok()?;
    let encoder_id = BitmapEncoder::PngEncoderId().ok()?;
    let encoder = BitmapEncoder::CreateAsync(encoder_id, &out_stream)
        .ok()?
        .join()
        .ok()?;
    encoder
        .SetPixelData(
            BitmapPixelFormat::Bgra8,
            BitmapAlphaMode::Premultiplied,
            edge as u32,
            edge as u32,
            96.0,
            96.0,
            &bgra,
        )
        .ok()?;
    encoder.FlushAsync().ok()?.join().ok()?;

    let out_size = out_stream.Size().ok()?;
    if out_size == 0 || out_size > 4_400 {
        return None;
    }
    let input_stream = out_stream.GetInputStreamAt(0).ok()?;
    let reader = DataReader::CreateDataReader(&input_stream).ok()?;
    reader.LoadAsync(out_size as u32).ok()?.join().ok()?;
    let mut png_bytes = vec![0u8; out_size as usize];
    reader.ReadBytes(&mut png_bytes).ok()?;
    let data_url = format!("data:image/png;base64,{}", BASE64_STANDARD.encode(&png_bytes));
    crate::gadgets_compat::sanitize_process_icon_data_url(Some(&data_url))
}

/// Extrai o ícone do executável indicado pelos PIDs candidatos sem nunca expor nem registrar caminhos locais.
///
/// # Parâmetros
/// - `candidate_pids`: lista curta de PIDs representantes do mesmo executável (entrada).
///
/// # Retorno
/// `Some(data_url)` PNG `24×24` ou `None` quando protegido/indisponível.
#[cfg(windows)]
fn extract_process_icon_data_url(candidate_pids: &[u32]) -> Option<String> {
    // Tenta cada PID candidato em ordem até conseguir ler o caminho do binário em memória local.
    for &pid in candidate_pids {
        // SAFETY: acesso limitado somente leitura para consultar o caminho do executável localmente.
        let Ok(proc_h) = (unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) }) else {
            continue;
        };
        let _proc_guard = HandleGuard(proc_h);
        let mut path_buf = [0u16; 1024];
        let mut path_len = path_buf.len() as u32;
        // SAFETY: `path_buf` gravável terminado em zero por `QueryFullProcessImageNameW`.
        if unsafe {
            QueryFullProcessImageNameW(
                proc_h,
                PROCESS_NAME_WIN32,
                PWSTR(path_buf.as_mut_ptr()),
                &mut path_len,
            )
        }
        .is_err()
            || path_len == 0
        {
            continue;
        }
        let end = (path_len as usize).min(path_buf.len().saturating_sub(1));
        path_buf[end] = 0;

        // 1. Leitura direta de recurso de ícone do PE (.exe) sem invocar extensões de shell.
        let mut large_icon = HICON::default();
        // SAFETY: `path_buf` terminado em zero na stack; handle retornado é liberado por `IconGuard`.
        let extracted = unsafe {
            ExtractIconExW(
                PCWSTR(path_buf.as_ptr()),
                0,
                Some(&mut large_icon),
                None,
                1,
            )
        };
        if extracted > 0 && !large_icon.is_invalid() {
            let _icon_guard = IconGuard(large_icon);
            if let Some(url) = draw_hicon_to_png_data_url(large_icon) {
                return Some(url);
            }
        }

        // 2. Fallback via Shell para aplicativos sem índice 0 direto ou pacotes registrados no Windows.
        let mut shfi = SHFILEINFOW::default();
        // SAFETY: `shfi.hIcon` retornado será destruído por `IconGuard`.
        let sh_ok = unsafe {
            SHGetFileInfoW(
                PCWSTR(path_buf.as_ptr()),
                FILE_ATTRIBUTE_NORMAL,
                Some(&mut shfi),
                std::mem::size_of::<SHFILEINFOW>() as u32,
                SHGFI_ICON | SHGFI_LARGEICON,
            )
        };
        if sh_ok != 0 && !shfi.hIcon.is_invalid() {
            let _icon_guard = IconGuard(shfi.hIcon);
            if let Some(url) = draw_hicon_to_png_data_url(shfi.hIcon) {
                return Some(url);
            }
        }
    }
    None
}

/// Resolve ícone PNG do cache em memória do coletor ou realiza extração única protegida por cooldown de falhas.
///
/// # Parâmetros
/// - `collector`: estado persistente do coletor nesta thread MTA contendo `proc_icons` e contadores (entrada/saída).
/// - `exe_key`: nome normalizado em minúsculas do executável (entrada).
/// - `candidate_pids`: lista curta de PIDs candidatos do grupo para tentativa sob falha (entrada).
///
/// # Retorno
/// `Some(data_url)` PNG sanitizado quando disponível ou `None`.
#[cfg(windows)]
fn resolve_cached_process_icon(
    collector: &mut WindowsTelemetryCollector,
    exe_key: &str,
    candidate_pids: &[u32],
) -> Option<String> {
    if let Some(cached) = collector.proc_icons.get(exe_key) {
        if let Some(url) = cached {
            return Some(url.clone());
        }
        let rem = collector.proc_icon_retry_after.entry(exe_key.to_owned()).or_insert(0);
        if *rem > 0 {
            *rem -= 1;
            return None;
        }
    }

    if collector.proc_icons.len() >= MAX_CACHED_PROC_ICONS {
        collector.proc_icons.clear();
        collector.proc_icon_retry_after.clear();
    }

    let extracted = extract_process_icon_data_url(candidate_pids);
    if extracted.is_none() {
        collector
            .proc_icon_retry_after
            .insert(exe_key.to_owned(), ICON_RETRY_CYCLES);
    } else {
        collector.proc_icon_retry_after.remove(exe_key);
    }
    collector.proc_icons.insert(exe_key.to_owned(), extracted.clone());
    extracted
}

/// Coleta processos ativos agregados por executável (sem expor caminhos completos ou argumentos).
#[cfg(windows)]
fn collect_top_processes(
    collector: &mut WindowsTelemetryCollector,
) -> (Vec<GadgetsProcessSampleV1>, HashMap<u32, String>) {
    // SAFETY: snapshot local somente leitura dos processos atualmente visíveis ao usuário.
    let Ok(snap) = (unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) }) else {
        return (Vec::new(), HashMap::new());
    };
    let _snap_guard = HandleGuard(snap);

    let now = Instant::now();
    let elapsed_100ns = collector
        .prev_proc_at
        .map(|prev| (now.saturating_duration_since(prev).as_nanos() / 100) as u64)
        .unwrap_or(0);
    collector.prev_proc_at = Some(now);

    let mut entry = PROCESSENTRY32W {
        dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
        ..Default::default()
    };
    let mut pid_names: HashMap<u32, String> = HashMap::new();
    let mut next_prev_cpu: HashMap<(u32, u64), u64> = HashMap::new();
    let mut grouped: HashMap<String, GadgetsProcessSampleV1> = HashMap::new();
    let mut group_pids: HashMap<String, Vec<u32>> = HashMap::new();

    // SAFETY: `entry.dwSize` inicializado exatamente como exigido pela API Toolhelp.
    if unsafe { Process32FirstW(snap, &mut entry) }.is_ok() {
        let mut iter_count = 0usize;
        // Percorre a lista de processos encerrando com teto defensivo para nunca rodar indefinidamente.
        loop {
            iter_count += 1;
            let pid = entry.th32ProcessID;
            if pid > 4 {
                let raw_name = utf16_z_to_sanitized(&entry.szExeFile, 40);
                if !raw_name.is_empty() {
                    pid_names.insert(pid, raw_name.clone());
                    let mut mem_mb = 0u64;
                    let mut cpu_tenths = 0u16;

                    // SAFETY: abertura restrita com `PROCESS_QUERY_LIMITED_INFORMATION` apenas para RAM/CPU.
                    if let Ok(proc_h) = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) }
                    {
                        let _proc_guard = HandleGuard(proc_h);
                        let mut pmc = PROCESS_MEMORY_COUNTERS {
                            cb: std::mem::size_of::<PROCESS_MEMORY_COUNTERS>() as u32,
                            ..Default::default()
                        };
                        // SAFETY: struct de memória dimensionada corretamente na stack.
                        if unsafe { GetProcessMemoryInfo(proc_h, &mut pmc, pmc.cb) }.is_ok() {
                            mem_mb = (pmc.WorkingSetSize as u64) / (1024 * 1024);
                        }
                        let mut c_ft = FILETIME::default();
                        let mut e_ft = FILETIME::default();
                        let mut k_ft = FILETIME::default();
                        let mut u_ft = FILETIME::default();
                        // SAFETY: leitura dos contadores temporais do processo sem alterar estado.
                        if unsafe {
                            GetProcessTimes(proc_h, &mut c_ft, &mut e_ft, &mut k_ft, &mut u_ft)
                        }
                        .is_ok()
                        {
                            let key = (pid, filetime_to_u64(c_ft));
                            let total_cpu = filetime_to_u64(k_ft).saturating_add(filetime_to_u64(u_ft));
                            if elapsed_100ns > 0 {
                                if let Some(prev_cpu) = collector.prev_proc_cpu.get(&key) {
                                    let delta = total_cpu.saturating_sub(*prev_cpu);
                                    let denom =
                                        (elapsed_100ns as f64) * f64::from(collector.logical_cores.max(1));
                                    if denom > 0.0 {
                                        let pct10 = ((delta as f64 / denom) * 1000.0).round();
                                        cpu_tenths = (pct10.clamp(0.0, 1000.0)) as u16;
                                    }
                                }
                            }
                            next_prev_cpu.insert(key, total_cpu);
                        }
                    }

                    let gkey = raw_name.to_ascii_lowercase();
                    let cand_list = group_pids.entry(gkey.clone()).or_default();
                    if cand_list.len() < 3 {
                        cand_list.push(pid);
                    }
                    let slot = grouped.entry(gkey).or_insert_with(|| GadgetsProcessSampleV1 {
                        pid,
                        name: raw_name,
                        memory_mb: 0,
                        cpu_percent_tenths: 0,
                        instance_count: 0,
                        icon_data_url: None,
                    });
                    slot.memory_mb = slot.memory_mb.saturating_add(mem_mb);
                    slot.cpu_percent_tenths =
                        slot.cpu_percent_tenths.saturating_add(cpu_tenths).min(1000);
                    slot.instance_count = slot.instance_count.saturating_add(1);
                }
            }

            if iter_count >= 2048 {
                break;
            }
            // SAFETY: reutiliza a mesma estrutura `PROCESSENTRY32W` devidamente dimensionada.
            if unsafe { Process32NextW(snap, &mut entry) }.is_err() {
                break;
            }
        }
    }

    collector.prev_proc_cpu = next_prev_cpu;
    let all_items: Vec<GadgetsProcessSampleV1> = grouped.into_values().collect();
    let mut by_ram = all_items.clone();
    by_ram.sort_by(|a, b| {
        b.memory_mb
            .cmp(&a.memory_mb)
            .then_with(|| b.cpu_percent_tenths.cmp(&a.cpu_percent_tenths))
    });

    let mut by_cpu = all_items;
    by_cpu.sort_by(|a, b| {
        b.cpu_percent_tenths
            .cmp(&a.cpu_percent_tenths)
            .then_with(|| b.memory_mb.cmp(&a.memory_mb))
    });

    // Preserva os 20 principais por RAM mais picos de CPU ativos até `MAX_TOP_PROCESSES` (`24`).
    let mut selected_keys: HashSet<String> = HashSet::new();
    let mut ranked: Vec<GadgetsProcessSampleV1> = Vec::with_capacity(MAX_TOP_PROCESSES);
    for item in by_ram.iter().take(20) {
        let key = item.name.to_ascii_lowercase();
        if selected_keys.insert(key) {
            ranked.push(item.clone());
        }
    }
    for item in by_cpu.iter().take(8) {
        if ranked.len() >= MAX_TOP_PROCESSES {
            break;
        }
        let key = item.name.to_ascii_lowercase();
        if selected_keys.insert(key) {
            ranked.push(item.clone());
        }
    }
    for item in by_ram {
        if ranked.len() >= MAX_TOP_PROCESSES {
            break;
        }
        let key = item.name.to_ascii_lowercase();
        if selected_keys.insert(key) {
            ranked.push(item);
        }
    }

    ranked.sort_by(|a, b| {
        b.memory_mb
            .cmp(&a.memory_mb)
            .then_with(|| b.cpu_percent_tenths.cmp(&a.cpu_percent_tenths))
    });
    ranked.truncate(MAX_TOP_PROCESSES);

    // Resolve e anexa os ícones PNG em cache apenas para os executáveis finais do ranking.
    for item in &mut ranked {
        let gkey = item.name.to_ascii_lowercase();
        let pids = group_pids.get(&gkey).map(Vec::as_slice).unwrap_or(&[]);
        item.icon_data_url = resolve_cached_process_icon(collector, &gkey, pids);
    }

    (ranked, pid_names)
}

/// Avalia se um adaptador enumerado participa do cálculo de tráfego segundo a seleção do usuário.
///
/// # Parâmetros
/// - `adapter_id`: identificador estável `luid:<hex>` da interface Windows (entrada).
/// - `adapter_name`: nome curto sanitizado exibido na interface (entrada).
/// - `selected`: lista configurada em `general.ping.selectedAdapters` (`[]` = automático, entrada).
///
/// # Retorno
/// `true` quando todos os adaptadores estão liberados (`selected` vazio) ou há correspondência exata.
#[cfg(windows)]
fn adapter_matches_selection(adapter_id: &str, adapter_name: &str, selected: &[String]) -> bool {
    if selected.is_empty() {
        return true;
    }
    selected
        .iter()
        .any(|item| item.eq_ignore_ascii_case(adapter_id) || item.eq_ignore_ascii_case(adapter_name))
}

/// Coleta taxas instantâneas RX/TX de rede via `GetIfTable2` e enumera adaptadores ativos.
///
/// # Parâmetros
/// - `collector`: estado incremental com bytes anteriores por `InterfaceLuid` (entrada/saída).
/// - `selected_adapters`: filtro opcional de adaptadores configurados (`[]` soma todas ativas, entrada).
///
/// # Retorno
/// Tupla `(rx_kbps, tx_kbps, melhor_nome, lista_adaptadores_ordenados)`.
#[cfg(windows)]
fn collect_network_rates(
    collector: &mut WindowsTelemetryCollector,
    selected_adapters: &[String],
) -> (u32, u32, String, Vec<GadgetsNetworkAdapterV1>) {
    let mut table_ptr: *mut MIB_IF_TABLE2 = ptr::null_mut();
    // SAFETY: `table_ptr` será liberado pelo `MibTableGuard` ao final da função.
    if unsafe { GetIfTable2(&mut table_ptr) }.0 != 0 || table_ptr.is_null() {
        return (0, 0, "Rede local".to_owned(), Vec::new());
    }
    let _guard = MibTableGuard(table_ptr);
    // SAFETY: `table_ptr` validado não nulo após retorno bem-sucedido de `GetIfTable2`.
    let table = unsafe { &*table_ptr };
    let num = table.NumEntries as usize;
    // SAFETY: `table.Table` inicia um array contíguo com exatamente `NumEntries` elementos `MIB_IF_ROW2`.
    let rows = unsafe { std::slice::from_raw_parts(table.Table.as_ptr(), num) };

    let now = Instant::now();
    let elapsed_sec = collector
        .prev_net_at
        .map(|prev| now.saturating_duration_since(prev).as_secs_f64())
        .unwrap_or(0.0);
    collector.prev_net_at = Some(now);

    let mut next_bytes = HashMap::new();
    let mut adapters = Vec::new();
    let mut total_rx_kbps: f64 = 0.0;
    let mut total_tx_kbps: f64 = 0.0;
    let mut best_adapter = ("Rede local".to_owned(), 0u64);

    // Filtra apenas interfaces ativas não-loopback/não-túnel para somar variação real em bytes.
    for row in rows {
        if row.OperStatus != IfOperStatusUp || row.Type == IF_TYPE_LOOPBACK || row.TunnelType.0 != 0
        {
            continue;
        }
        // SAFETY: `InterfaceLuid.Value` é o identificador inteiro único da interface de rede.
        let luid = unsafe { row.InterfaceLuid.Value };
        let desc = utf16_z_to_sanitized(&row.Description, 48);
        let desc_lower = desc.to_ascii_lowercase();
        if desc_lower.contains("pseudo-interface") || desc_lower.contains("hyper-v virtual") {
            continue;
        }
        let adapter_id = format!("luid:{luid:016x}");
        let adapter_name = if desc.is_empty() {
            format!("Adaptador {:04x}", luid & 0xffff)
        } else {
            desc.clone()
        };
        let active = adapter_matches_selection(&adapter_id, &adapter_name, selected_adapters);

        let in_b = row.InOctets;
        let out_b = row.OutOctets;
        let mut item_rx = 0.0f64;
        let mut item_tx = 0.0f64;
        let mut traffic = 0u64;
        if let Some(&(prev_in, prev_out)) = collector.prev_net_bytes.get(&luid) {
            if elapsed_sec > 0.05 {
                let d_in = in_b.saturating_sub(prev_in);
                let d_out = out_b.saturating_sub(prev_out);
                item_rx = (d_in as f64) / 1024.0 / elapsed_sec;
                item_tx = (d_out as f64) / 1024.0 / elapsed_sec;
                traffic = d_in.saturating_add(d_out);
            }
        } else if in_b > 0 || out_b > 0 {
            traffic = 1;
        }

        if active {
            total_rx_kbps += item_rx;
            total_tx_kbps += item_tx;
            if traffic > best_adapter.1 || (best_adapter.0 == "Rede local" && !adapter_name.is_empty())
            {
                best_adapter = (adapter_name.clone(), traffic);
            }
        }

        adapters.push(GadgetsNetworkAdapterV1 {
            id: adapter_id,
            name: adapter_name,
            rx_kbps: item_rx.round().clamp(0.0, u32::MAX as f64) as u32,
            tx_kbps: item_tx.round().clamp(0.0, u32::MAX as f64) as u32,
            active,
        });
        next_bytes.insert(luid, (in_b, out_b));
    }

    collector.prev_net_bytes = next_bytes;
    adapters.sort_by(|a, b| {
        b.active
            .cmp(&a.active)
            .then_with(|| b.rx_kbps.saturating_add(b.tx_kbps).cmp(&a.rx_kbps.saturating_add(a.tx_kbps)))
            .then_with(|| a.name.cmp(&b.name))
    });
    adapters.truncate(16);

    let label = if best_adapter.0 == "Rede local" && !selected_adapters.is_empty() {
        "Sem adaptador selecionado ativo".to_owned()
    } else {
        best_adapter.0
    };

    (
        total_rx_kbps.round().clamp(0.0, u32::MAX as f64) as u32,
        total_tx_kbps.round().clamp(0.0, u32::MAX as f64) as u32,
        label,
        adapters,
    )
}

/// Estrutura com alinhamento estrito para receber o cabeçalho e payload de resposta `IcmpSendEcho`.
#[cfg(windows)]
#[repr(C)]
struct IcmpReplyStorage {
    header: ICMP_ECHO_REPLY,
    payload: [u8; 64],
}

/// Mede latência de um destino validado via ICMP nativo (`IcmpSendEcho` IPv4) ou conexão TCP limitada para IPv6.
///
/// # Parâmetros
/// - `host`: IPv4, IPv6 ou hostname já higienizado (`""` retorna desativado imediatamente, entrada).
///
/// # Retorno
/// Par `(ping_ms, ping_ok)` dentro do limite de `PING_TIMEOUT_MS`, nunca invocando processos externos.
#[cfg(windows)]
fn probe_host_latency(host: &str) -> (Option<u32>, bool) {
    let clean = match sanitize_ping_host(host) {
        Ok(h) if !h.is_empty() => h,
        _ => return (None, false),
    };
    let resolved_ip = if let Ok(ip) = clean.parse::<IpAddr>() {
        Some(ip)
    } else if let Ok(addrs) = (clean.as_str(), 443u16).to_socket_addrs() {
        let list: Vec<SocketAddr> = addrs.collect();
        list.iter()
            .find(|a| a.is_ipv4())
            .or_else(|| list.first())
            .map(SocketAddr::ip)
    } else {
        None
    };

    let Some(target_ip) = resolved_ip else {
        return (None, false);
    };

    match target_ip {
        IpAddr::V4(v4) => {
            // SAFETY: abre handle ICMP do kernel Win32 protegido pelo guarda `IcmpHandleGuard`.
            let Ok(handle) = (unsafe { IcmpCreateFile() }) else {
                return (None, false);
            };
            let _guard = IcmpHandleGuard(handle);
            let req_data = b"tokibi";
            let mut storage = IcmpReplyStorage {
                header: ICMP_ECHO_REPLY::default(),
                payload: [0u8; 64],
            };
            let dest_u32 = u32::from_ne_bytes(v4.octets());
            // SAFETY: ponteiros de entrada/saída válidos e tamanhos exatos passados à API `IcmpSendEcho`.
            let count = unsafe {
                IcmpSendEcho(
                    handle,
                    dest_u32,
                    req_data.as_ptr() as *const c_void,
                    req_data.len() as u16,
                    None,
                    (&mut storage as *mut IcmpReplyStorage) as *mut c_void,
                    std::mem::size_of::<IcmpReplyStorage>() as u32,
                    PING_TIMEOUT_MS,
                )
            };
            if count > 0 && storage.header.Status == 0 {
                (Some(storage.header.RoundTripTime), true)
            } else {
                (None, false)
            }
        }
        IpAddr::V6(v6) => {
            let timeout = Duration::from_millis(u64::from(PING_TIMEOUT_MS));
            // Tenta portas comuns TCP em sequência curta apenas para destinos IPv6 sem suporte ICMPv4.
            for port in [443u16, 80u16, 53u16] {
                let start = Instant::now();
                let addr = SocketAddr::V6(SocketAddrV6::new(v6, port, 0, 0));
                if TcpStream::connect_timeout(&addr, timeout).is_ok() {
                    let ms = start.elapsed().as_millis().min(u128::from(u32::MAX)) as u32;
                    return (Some(ms), true);
                }
            }
            (None, false)
        }
    }
}

/// Atualiza medição de ping respeitando cadência mínima de `5s` e invalidação imediata ao trocar alvo.
///
/// # Parâmetros
/// - `collector`: estado incremental que guarda host anterior, timestamp e última latência (entrada/saída).
/// - `ping_host`: alvo validado em `general.ping.host` (`""` desativa monitoramento, entrada).
///
/// # Retorno
/// Tupla `(host_normalizado, ping_ms_opcional, ping_ok)`.
#[cfg(windows)]
fn collect_ping_status(
    collector: &mut WindowsTelemetryCollector,
    ping_host: &str,
) -> (String, Option<u32>, bool) {
    let clean_host = sanitize_ping_host(ping_host).unwrap_or_default();
    if clean_host.is_empty() {
        collector.last_ping_host.clear();
        collector.last_ping_at = None;
        collector.last_ping_ms = None;
        collector.last_ping_ok = false;
        return (String::new(), None, false);
    }
    let host_changed = collector.last_ping_host != clean_host;
    let expired = collector
        .last_ping_at
        .is_none_or(|prev| prev.elapsed() >= PING_MEASURE_INTERVAL);
    if host_changed || expired {
        let (ms, ok) = probe_host_latency(&clean_host);
        collector.last_ping_host = clean_host.clone();
        collector.last_ping_at = Some(Instant::now());
        collector.last_ping_ms = ms;
        collector.last_ping_ok = ok;
    }
    (clean_host, collector.last_ping_ms, collector.last_ping_ok)
}

/// Formata `GUID` Win32 como UUID hex canônico minúsculo (`381b4222-...`) para controle seguro de planos.
#[cfg(windows)]
fn format_guid_canonical(g: &GUID) -> String {
    format!(
        "{:08x}-{:04x}-{:04x}-{:02x}{:02x}-{:02x}{:02x}{:02x}{:02x}{:02x}{:02x}",
        g.data1,
        g.data2,
        g.data3,
        g.data4[0],
        g.data4[1],
        g.data4[2],
        g.data4[3],
        g.data4[4],
        g.data4[5],
        g.data4[6],
        g.data4[7],
    )
}

/// Coleta status da bateria (`GetSystemPowerStatus`) e lista de planos de energia (`powrprof`).
#[cfg(windows)]
fn collect_power_and_plans(
    collector: &mut WindowsTelemetryCollector,
) -> (bool, Option<u8>, bool, bool, Vec<GadgetsPowerPlanV1>) {
    let mut pstat = SYSTEM_POWER_STATUS::default();
    let mut battery_present = false;
    let mut battery_percent = None;
    let mut battery_charging = false;
    let mut ac_online = true;

    // SAFETY: struct de saída alocada na stack e preenchida pelo kernel.
    if unsafe { GetSystemPowerStatus(&mut pstat) }.is_ok() {
        ac_online = pstat.ACLineStatus != 0;
        battery_present = pstat.BatteryFlag != 128 && pstat.BatteryFlag != 255;
        battery_charging = (pstat.BatteryFlag & 8) != 0;
        if battery_present && pstat.BatteryLifePercent <= 100 {
            battery_percent = Some(pstat.BatteryLifePercent);
        }
    }

    let mut active_ptr: *mut GUID = ptr::null_mut();
    let active_guid = if unsafe { PowerGetActiveScheme(None, &mut active_ptr) }.0 == 0
        && !active_ptr.is_null()
    {
        let _guard = LocalGuidGuard(active_ptr);
        // SAFETY: ponteiro válido retornado por `PowerGetActiveScheme`.
        Some(unsafe { *active_ptr })
    } else {
        None
    };

    let mut plans = Vec::new();
    let mut new_map = HashMap::new();
    let mut index = 0u32;
    // Enumera até 8 esquemas de energia registrados no sistema Windows.
    while plans.len() < 8 && index < 32 {
        let mut guid = GUID::default();
        let mut guid_size = std::mem::size_of::<GUID>() as u32;
        // SAFETY: passa tamanho exato de `GUID` e lê apenas esquemas de energia da máquina.
        let err = unsafe {
            PowerEnumerate(
                None,
                None,
                None,
                ACCESS_SCHEME,
                index,
                Some((&mut guid as *mut GUID) as *mut u8),
                &mut guid_size,
            )
        };
        index += 1;
        if err.0 != 0 {
            break;
        }
        let mut name_buf = [0u16; 96];
        let mut name_bytes = (name_buf.len() * 2) as u32;
        let name_ok = unsafe {
            PowerReadFriendlyName(
                None,
                Some(&guid),
                None,
                None,
                Some(name_buf.as_mut_ptr() as *mut u8),
                &mut name_bytes,
            )
        }
        .0 == 0;
        let friendly = if name_ok {
            let clean = utf16_z_to_sanitized(&name_buf, 40);
            if clean.is_empty() {
                "Plano de energia".to_owned()
            } else {
                clean
            }
        } else {
            "Plano de energia".to_owned()
        };
        let guid_str = format_guid_canonical(&guid);
        let is_active = active_guid.as_ref().is_some_and(|a| *a == guid);
        new_map.insert(guid_str.clone(), guid);
        plans.push(GadgetsPowerPlanV1 {
            guid: guid_str,
            name: friendly,
            active: is_active,
        });
    }
    collector.known_power_guids = new_map;

    (battery_present, battery_percent, battery_charging, ac_online, plans)
}

/// Lê o nome amigável sanitizado de um endpoint WASAPI via `IPropertyStore::GetValue(PKEY_Device_FriendlyName)`.
#[cfg(windows)]
fn read_audio_device_friendly_name(device: &IMMDevice, fallback: &str) -> String {
    // SAFETY: acesso estritamente `STGM_READ` à propriedade pública do dispositivo de áudio.
    let Ok(store) = (unsafe { device.OpenPropertyStore(STGM_READ) }) else {
        return fallback.to_owned();
    };
    // SAFETY: `PKEY_Device_FriendlyName` é constante conhecida do Function Discovery.
    let Ok(pvar) = (unsafe { store.GetValue(&PKEY_Device_FriendlyName) }) else {
        return fallback.to_owned();
    };
    let guard = PropVariantGuard(pvar);
    // SAFETY: valida explicitamente `vt == VT_LPWSTR` antes de ler `pwszVal`.
    if unsafe { guard.0.Anonymous.Anonymous.vt } == VT_LPWSTR {
        let pwsz = unsafe { guard.0.Anonymous.Anonymous.Anonymous.pwszVal };
        if !pwsz.is_null() {
            let txt = unsafe { pwsz.to_string().unwrap_or_default() };
            let clean = sanitize_plain_text(&txt, 48);
            if !clean.is_empty() {
                return clean;
            }
        }
    }
    fallback.to_owned()
}

/// Lê o identificador interno do endpoint WASAPI convertendo o ponteiro COM com liberação via `CoTaskMemFree`.
#[cfg(windows)]
fn read_audio_device_id(device: &IMMDevice) -> Option<String> {
    // SAFETY: string alocada pelo Task Allocator COM, liberada explicitamente ao sair do escopo.
    let Ok(pwstr) = (unsafe { device.GetId() }) else {
        return None;
    };
    let text = unsafe { pwstr.to_string().ok() };
    // SAFETY: `pwstr` foi alocado por `CoTaskMemAlloc` dentro de `IMMDevice::GetId`.
    unsafe { CoTaskMemFree(Some(pwstr.0 as *const c_void)) };
    text
}

/// Coleta telemetria e estados reais do subsistema WASAPI (saída, entrada, picos e sessões por aplicativo).
#[cfg(windows)]
fn collect_wasapi_audio(
    collector: &mut WindowsTelemetryCollector,
    pid_names: &HashMap<u32, String>,
) -> GadgetsAudioTelemetryV1 {
    let mut audio = GadgetsAudioTelemetryV1::default();
    audio.default_output_name = "Saída padrão".to_owned();
    audio.default_input_name = "Sem microfone ativo".to_owned();
    audio.active_profile_id = collector.active_profile_id.clone();
    audio.push_to_talk_active = collector.push_to_talk_active;
    audio.ducking_enabled = collector.ducking_enabled;
    audio.ducking_level_percent = collector.ducking_level_percent;
    audio.app_routing_mode = collector.routing_mode.clone();
    audio.app_routing_target_key = collector.routing_target_key.clone();

    // SAFETY: executado exclusivamente na thread MTA proprietária do coletor.
    let Ok(enumerator) = (unsafe {
        CoCreateInstance::<_, IMMDeviceEnumerator>(&MMDeviceEnumerator, None, CLSCTX_ALL)
    }) else {
        return audio;
    };

    // 1. Dispositivo padrão de saída + Volume Mestre + Balanço L/R + Picos + Sessões
    let mut render_sess_mgr: Option<IAudioSessionManager2> = None;
    let default_out_id = if let Ok(def_out) =
        // SAFETY: consulta padrão multimídia Win32 Core Audio.
        unsafe { enumerator.GetDefaultAudioEndpoint(eRender, eMultimedia) }
    {
        audio.default_output_name = read_audio_device_friendly_name(&def_out, "Saída padrão");
        // SAFETY: ativa interface padrão de volume no dispositivo de saída e lê canais L/R.
        if let Ok(ep_vol) = unsafe { def_out.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None) } {
            if let Ok(scalar) = unsafe { ep_vol.GetMasterVolumeLevelScalar() } {
                audio.master_volume_percent = (scalar * 100.0).round().clamp(0.0, 100.0) as u8;
            }
            if let Ok(muted) = unsafe { ep_vol.GetMute() } {
                audio.master_muted = muted.as_bool();
            }
            let ch_count = unsafe { ep_vol.GetChannelCount() }.unwrap_or(0);
            if ch_count >= 2 {
                if let (Ok(l), Ok(r)) = (
                    unsafe { ep_vol.GetChannelVolumeLevelScalar(0) },
                    unsafe { ep_vol.GetChannelVolumeLevelScalar(1) },
                ) {
                    audio.left_balance_percent = (l * 100.0).round().clamp(0.0, 100.0) as u8;
                    audio.right_balance_percent = (r * 100.0).round().clamp(0.0, 100.0) as u8;
                }
            } else {
                audio.left_balance_percent = audio.master_volume_percent;
                audio.right_balance_percent = audio.master_volume_percent;
            }
        }
        // SAFETY: lê picos reais mono e estéreo no medidor de pico WASAPI.
        if let Ok(meter) = unsafe { def_out.Activate::<IAudioMeterInformation>(CLSCTX_ALL, None) } {
            if let Ok(peak) = unsafe { meter.GetPeakValue() } {
                audio.master_peak_percent = (peak * 100.0).round().clamp(0.0, 100.0) as u8;
            }
            let mut ch_peaks = [0.0f32; 2];
            if unsafe { meter.GetChannelsPeakValues(&mut ch_peaks) }.is_ok() {
                audio.left_peak_percent = (ch_peaks[0] * 100.0).round().clamp(0.0, 100.0) as u8;
                audio.right_peak_percent = (ch_peaks[1] * 100.0).round().clamp(0.0, 100.0) as u8;
            } else {
                audio.left_peak_percent = audio.master_peak_percent;
                audio.right_peak_percent = audio.master_peak_percent;
            }
        }
        if let Ok(sess_mgr) = unsafe { def_out.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None) } {
            if let Ok(sess_enum) = unsafe { sess_mgr.GetSessionEnumerator() } {
                if let Ok(count) = unsafe { sess_enum.GetCount() } {
                    let mut seen_keys = std::collections::BTreeSet::new();
                    // Enumera até 8 sessões ativas no mixer por aplicativo mantendo ordem determinística.
                    for idx in 0..count.min(24) {
                        let Ok(ctrl) = (unsafe { sess_enum.GetSession(idx) }) else {
                            continue;
                        };
                        let active = unsafe { ctrl.GetState() }
                            .map(|st| st == AudioSessionStateActive)
                            .unwrap_or(false);
                        let Ok(ctrl2) = ctrl.cast::<IAudioSessionControl2>() else {
                            continue;
                        };
                        let is_sys = is_system_sounds(&ctrl2);
                        let pid = unsafe { ctrl2.GetProcessId() }.unwrap_or(0);
                        let session_key = if is_sys {
                            "sys".to_owned()
                        } else if pid > 0 {
                            format!("pid_{pid}")
                        } else {
                            continue;
                        };
                        if seen_keys.contains(&session_key) {
                            continue;
                        }
                        let raw_app = if is_sys {
                            "Sons do sistema".to_owned()
                        } else {
                            pid_names
                                .get(&pid)
                                .map(|n| n.trim_end_matches(".exe").to_owned())
                                .unwrap_or_else(|| format!("App {pid}"))
                        };
                        let app_name = sanitize_plain_text(&raw_app, 36);
                        let (mut vol_pct, mut muted) = (100u8, false);
                        if let Ok(sv) = ctrl.cast::<ISimpleAudioVolume>() {
                            if let Ok(v) = unsafe { sv.GetMasterVolume() } {
                                vol_pct = (v * 100.0).round().clamp(0.0, 100.0) as u8;
                            }
                            if let Ok(m) = unsafe { sv.GetMute() } {
                                muted = m.as_bool();
                            }
                        }
                        let peak_pct = ctrl
                            .cast::<IAudioMeterInformation>()
                            .ok()
                            .and_then(|m| unsafe { m.GetPeakValue() }.ok())
                            .map(|p| (p * 100.0).round().clamp(0.0, 100.0) as u8)
                            .unwrap_or(0);

                        if active || peak_pct > 0 || is_sys {
                            // Marca só a sessão listada, porque um aplicativo pode ter outra inativa antes dela.
                            seen_keys.insert(session_key.clone());
                            audio.app_sessions.push(GadgetsAudioSessionV1 {
                                session_key,
                                app_name,
                                volume_percent: vol_pct,
                                muted,
                                active,
                                peak_percent: peak_pct,
                            });
                            if audio.app_sessions.len() >= 8 {
                                break;
                            }
                        }
                    }
                }
            }
            render_sess_mgr = Some(sess_mgr);
        }
        read_audio_device_id(&def_out)
    } else {
        None
    };

    // Histórico curto de picos reais WASAPI sem inventar bandas FFT.
    collector.audio_peak_history.push(audio.master_peak_percent);
    if collector.audio_peak_history.len() > AUDIO_PEAK_HISTORY_LEN {
        let excess = collector.audio_peak_history.len() - AUDIO_PEAK_HISTORY_LEN;
        collector.audio_peak_history.drain(0..excess);
    }
    audio.peak_history = collector.audio_peak_history.clone();

    // 2. Dispositivo padrão de entrada (microfone) + detecção real de sessão de captura ativa
    let default_in_id = if let Ok(def_in) =
        unsafe { enumerator.GetDefaultAudioEndpoint(eCapture, eMultimedia) }
    {
        audio.mic_available = true;
        audio.default_input_name = read_audio_device_friendly_name(&def_in, "Microfone padrão");
        if let Ok(ep_vol) = unsafe { def_in.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None) } {
            if let Ok(scalar) = unsafe { ep_vol.GetMasterVolumeLevelScalar() } {
                audio.mic_volume_percent = (scalar * 100.0).round().clamp(0.0, 100.0) as u8;
            }
            if let Ok(muted) = unsafe { ep_vol.GetMute() } {
                audio.mic_muted = muted.as_bool();
            }
        }
        if let Ok(meter) = unsafe { def_in.Activate::<IAudioMeterInformation>(CLSCTX_ALL, None) } {
            if let Ok(peak) = unsafe { meter.GetPeakValue() } {
                audio.mic_peak_percent = (peak * 100.0).round().clamp(0.0, 100.0) as u8;
            }
        }
        if let Ok(sess_mgr) = unsafe { def_in.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None) } {
            if let Ok(sess_enum) = unsafe { sess_mgr.GetSessionEnumerator() } {
                if let Ok(count) = unsafe { sess_enum.GetCount() } {
                    // Verifica se algum aplicativo mantém sessão de captura ativa neste microfone.
                    for idx in 0..count.min(24) {
                        if let Ok(ctrl) = unsafe { sess_enum.GetSession(idx) } {
                            if unsafe { ctrl.GetState() }
                                .map(|st| st == AudioSessionStateActive)
                                .unwrap_or(false)
                            {
                                audio.mic_in_use = !audio.mic_muted;
                                break;
                            }
                        }
                    }
                }
            }
        }
        if collector.push_to_talk_active && !audio.mic_muted {
            audio.mic_in_use = true;
        }
        read_audio_device_id(&def_in)
    } else {
        None
    };

    // 2B. Sincroniza atenuação automática (`audio-ducking`) e roteamento de sessão (`audio-routing`) no WASAPI.
    if let Some(ref mgr) = render_sess_mgr {
        audio.ducking_active = sync_wasapi_session_overrides(collector, mgr, audio.mic_in_use);
    }

    // 3. Enumera até 8 dispositivos de saída e 8 de entrada com IDs curtos opacos `out_i` / `in_i`.
    let mut new_ep_map = HashMap::new();
    for (flow, prefix, def_id_opt, target_vec) in [
        (eRender, "out", &default_out_id, &mut audio.outputs),
        (eCapture, "in", &default_in_id, &mut audio.inputs),
    ] {
        let call_id = unsafe { enumerator.GetDefaultAudioEndpoint(flow, eCommunications) }
            .ok()
            .and_then(|dev| read_audio_device_id(&dev));
        if let Ok(col) = unsafe { enumerator.EnumAudioEndpoints(flow, DEVICE_STATE_ACTIVE) } {
            if let Ok(count) = unsafe { col.GetCount() } {
                for idx in 0..count.min(8) {
                    let Ok(dev) = (unsafe { col.Item(idx) }) else {
                        continue;
                    };
                    let Some(real_id) = read_audio_device_id(&dev) else {
                        continue;
                    };
                    let short_id = format!("{prefix}_{idx}");
                    let friendly = read_audio_device_friendly_name(&dev, &short_id);
                    let to_percent = |v: f32| (v * 100.0).round().clamp(0.0, 100.0) as u8;
                    let (mut vol, mut muted) = (100u8, false);
                    let mut balance: Option<(u8, u8)> = None;
                    if let Ok(ep_vol) = unsafe { dev.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None) } {
                        if let Ok(s) = unsafe { ep_vol.GetMasterVolumeLevelScalar() } {
                            vol = to_percent(s);
                        }
                        if let Ok(m) = unsafe { ep_vol.GetMute() } {
                            muted = m.as_bool();
                        }
                        if unsafe { ep_vol.GetChannelCount() }.unwrap_or(0) >= 2 {
                            if let (Ok(l), Ok(r)) = (
                                unsafe { ep_vol.GetChannelVolumeLevelScalar(0) },
                                unsafe { ep_vol.GetChannelVolumeLevelScalar(1) },
                            ) {
                                balance = Some((to_percent(l), to_percent(r)));
                            }
                        }
                    }
                    let mut peaks = (0u8, 0u8, 0u8);
                    // SAFETY: leitura do medidor na mesma thread MTA que ativou o endpoint.
                    if let Ok(meter) = unsafe { dev.Activate::<IAudioMeterInformation>(CLSCTX_ALL, None) } {
                        let peak = unsafe { meter.GetPeakValue() }.map(to_percent).unwrap_or(0);
                        let mut channels = [0.0f32; 2];
                        peaks = if unsafe { meter.GetChannelsPeakValues(&mut channels) }.is_ok() {
                            (peak, to_percent(channels[0]), to_percent(channels[1]))
                        } else {
                            (peak, peak, peak)
                        };
                    }
                    let (left_balance_percent, right_balance_percent) = balance.unwrap_or((vol, vol));
                    let is_def = def_id_opt.as_deref() == Some(real_id.as_str());
                    let is_call_def = call_id.as_deref() == Some(real_id.as_str());
                    new_ep_map.insert(short_id.clone(), real_id);
                    target_vec.push(GadgetsAudioEndpointV1 {
                        id: short_id,
                        name: friendly,
                        volume_percent: vol,
                        muted,
                        is_default: is_def,
                        is_default_communications: is_call_def,
                        peak_percent: peaks.0,
                        left_peak_percent: peaks.1,
                        right_peak_percent: peaks.2,
                        left_balance_percent,
                        right_balance_percent,
                    });
                }
            }
        }
    }
    collector.audio_endpoint_map = new_ep_map;
    audio
}

/// Indica se a sessão é a dos sons do Windows. A chamada responde `S_FALSE`, que também conta como sucesso, para as demais.
#[cfg(windows)]
fn is_system_sounds(ctrl2: &IAudioSessionControl2) -> bool {
    // SAFETY: consulta de leitura na thread MTA proprietária da sessão.
    unsafe { ctrl2.IsSystemSoundsSession() == S_OK }
}

/// Chave fechada (`sys` ou `pid_N`) de uma sessão do mixer.
#[cfg(windows)]
fn audio_session_key(ctrl2: &IAudioSessionControl2) -> String {
    // SAFETY: consultas de leitura na thread MTA proprietária da sessão.
    if is_system_sounds(ctrl2) {
        "sys".to_owned()
    } else {
        format!("pid_{}", unsafe { ctrl2.GetProcessId() }.unwrap_or(0))
    }
}

/// Devolve volume e mudo às sessões alteradas pelo foco de aplicativo.
///
/// # Parâmetros
/// - `collector`: guarda os valores anteriores, esvaziados ao final (entrada/saída).
/// - `sess_enum`: sessões da saída padrão (entrada).
#[cfg(windows)]
fn restore_routed_sessions(collector: &mut WindowsTelemetryCollector, sess_enum: &IAudioSessionEnumerator) {
    let count = unsafe { sess_enum.GetCount() }.unwrap_or(0).min(32);
    // Um aplicativo pode ter várias sessões com a mesma chave; todas voltam ao valor guardado.
    for idx in 0..count {
        let Ok(ctrl) = (unsafe { sess_enum.GetSession(idx) }) else {
            continue;
        };
        let Ok(ctrl2) = ctrl.cast::<IAudioSessionControl2>() else {
            continue;
        };
        if let Some((orig_v, orig_m)) = collector.routing_saved.get(&audio_session_key(&ctrl2)) {
            if let Ok(sv) = ctrl.cast::<ISimpleAudioVolume>() {
                let _ = unsafe { sv.SetMasterVolume(orig_v.clamp(0.0, 1.0), ptr::null()) };
                let _ = unsafe { sv.SetMute(*orig_m, ptr::null()) };
            }
        }
    }
    collector.routing_saved.clear();
}

/// Devolve às sessões o volume anterior à redução automática durante a fala.
///
/// # Parâmetros
/// - `collector`: guarda os volumes anteriores, esvaziados ao final (entrada/saída).
/// - `sess_enum`: sessões da saída padrão (entrada).
#[cfg(windows)]
fn restore_ducked_sessions(collector: &mut WindowsTelemetryCollector, sess_enum: &IAudioSessionEnumerator) {
    let count = unsafe { sess_enum.GetCount() }.unwrap_or(0).min(32);
    // Só a primeira sessão de cada chave foi atenuada, por isso cada valor é usado uma vez.
    for idx in 0..count {
        let Ok(ctrl) = (unsafe { sess_enum.GetSession(idx) }) else {
            continue;
        };
        let Ok(ctrl2) = ctrl.cast::<IAudioSessionControl2>() else {
            continue;
        };
        if let Some(orig_v) = collector.ducking_saved_volumes.remove(&audio_session_key(&ctrl2)) {
            if let Ok(sv) = ctrl.cast::<ISimpleAudioVolume>() {
                let _ = unsafe { sv.SetMasterVolume(orig_v.clamp(0.0, 1.0), ptr::null()) };
            }
        }
    }
    collector.ducking_saved_volumes.clear();
}

/// Desfaz foco e ducking na saída padrão atual, antes de trocar de saída ou encerrar o coletor.
#[cfg(windows)]
fn release_session_overrides(collector: &mut WindowsTelemetryCollector, enumerator: &IMMDeviceEnumerator) {
    if collector.routing_saved.is_empty() && collector.ducking_saved_volumes.is_empty() {
        return;
    }
    // SAFETY: executado exclusivamente na thread MTA proprietária do coletor.
    let sessions = unsafe { enumerator.GetDefaultAudioEndpoint(eRender, eMultimedia) }
        .and_then(|dev| unsafe { dev.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None) })
        .and_then(|mgr| unsafe { mgr.GetSessionEnumerator() });
    if let Ok(sess_enum) = sessions {
        // O ducking foi aplicado por cima do foco, então sai primeiro.
        restore_ducked_sessions(collector, &sess_enum);
        restore_routed_sessions(collector, &sess_enum);
    }
}

/// Encerra a fala em andamento e devolve ao microfone usado o mudo que ele tinha.
///
/// # Retorno
/// `Ok(())` quando não havia fala ou o mudo foi restaurado; código estável em falha.
#[cfg(windows)]
fn release_push_to_talk(
    collector: &mut WindowsTelemetryCollector,
    enumerator: &IMMDeviceEnumerator,
) -> Result<(), &'static str> {
    collector.push_to_talk_active = false;
    if let Some((real_id, prev_muted)) = collector.ptt_saved.take() {
        collector.ptt_restore.entry(real_id).or_insert(prev_muted);
    }
    let mut result = Ok(());
    // O valor original só é descartado depois que o Windows o aceita de volta.
    for (real_id, prev_muted) in std::mem::take(&mut collector.ptt_restore) {
        if let Err(code) = restore_endpoint_mute(enumerator, &real_id, prev_muted) {
            collector.ptt_restore.insert(real_id, prev_muted);
            result = Err(code);
        }
    }
    collector.ptt_deadline = result.is_err().then(|| Instant::now() + PTT_RESTORE_RETRY);
    result
}

/// Devolve o mudo `muted` ao endpoint `real_id`.
#[cfg(windows)]
fn restore_endpoint_mute(enumerator: &IMMDeviceEnumerator, real_id: &str, muted: bool) -> Result<(), &'static str> {
    let ep = open_endpoint_volume(enumerator, real_id)?;
    // SAFETY: endpoint ativado nesta mesma thread MTA.
    unsafe { ep.SetMute(muted, ptr::null()) }.map_err(|_| "wasapi_set_mic_mute_failed")
}

/// Ativa o controle de volume do endpoint pelo ID interno WASAPI.
#[cfg(windows)]
fn open_endpoint_volume(
    enumerator: &IMMDeviceEnumerator,
    real_id: &str,
) -> Result<IAudioEndpointVolume, &'static str> {
    let wid = to_wide_null(real_id);
    // SAFETY: `wid` termina em NUL e vive durante a chamada.
    let dev = unsafe { enumerator.GetDevice(PCWSTR(wid.as_ptr())) }
        .map_err(|_| "wasapi_device_not_found")?;
    unsafe { dev.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None) }
        .map_err(|_| "wasapi_endpoint_volume_failed")
}

/// Pede ao Windows que `real_id` seja o endpoint padrão em `role`, pela interface não documentada `IPolicyConfig`.
///
/// # Parâmetros
/// - `real_id`: ID interno obtido na enumeração WASAPI, nunca texto recebido da interface (entrada).
/// - `role`: função do Windows que muda (entrada).
///
/// # Retorno
/// `Ok(())` quando o Windows aceita o pedido; o chamador confirma lendo o padrão novamente.
#[cfg(windows)]
fn set_default_endpoint(real_id: &str, role: ERole) -> Result<(), &'static str> {
    /// Assinatura de `IPolicyConfig::SetDefaultEndpoint`.
    type SetDefaultEndpointFn = unsafe extern "system" fn(*mut c_void, PCWSTR, i32) -> HRESULT;
    const FAILED: &str = "audio_default_switch_failed";

    // SAFETY: executado na thread MTA do coletor. `query` só devolve ponteiro se a classe implementar o IID.
    let client = unsafe { CoCreateInstance::<_, IUnknown>(&CLSID_POLICY_CONFIG_CLIENT, None, CLSCTX_ALL) }
        .map_err(|_| FAILED)?;
    let mut raw: *mut c_void = ptr::null_mut();
    let found = unsafe { client.query(&IID_POLICY_CONFIG, &mut raw) };
    if found.is_err() || raw.is_null() {
        return Err(FAILED);
    }
    // SAFETY: `raw` recebeu uma referência COM própria, liberada quando `policy` sai de escopo.
    let policy = unsafe { IUnknown::from_raw(raw) };
    let wid = to_wide_null(real_id);
    // SAFETY: a tabela pertence ao IID confirmado acima, cuja posição 13 é `SetDefaultEndpoint`.
    let result = unsafe {
        let vtable = *policy.as_raw().cast::<*const *const c_void>();
        let method: SetDefaultEndpointFn =
            std::mem::transmute::<*const c_void, SetDefaultEndpointFn>(*vtable.add(POLICY_CONFIG_SET_DEFAULT_SLOT));
        method(policy.as_raw(), PCWSTR(wid.as_ptr()), role.0)
    };
    if result.is_ok() { Ok(()) } else { Err(FAILED) }
}

/// Abre a página de som das Configurações do Windows. O endereço é fixo e não recebe dados da interface.
#[cfg(windows)]
fn open_sound_settings() {
    let verb = to_wide_null("open");
    let target = to_wide_null("ms-settings:sound");
    // SAFETY: textos terminados em NUL e válidos durante a chamada.
    let _ = unsafe {
        ShellExecuteW(
            None,
            PCWSTR(verb.as_ptr()),
            PCWSTR(target.as_ptr()),
            PCWSTR::null(),
            PCWSTR::null(),
            SW_SHOWNORMAL,
        )
    };
}

/// Aplica e restaura atenuação reversível de sessões WASAPI para `audio-ducking` e `audio-routing`.
#[cfg(windows)]
fn sync_wasapi_session_overrides(
    collector: &mut WindowsTelemetryCollector,
    mgr: &IAudioSessionManager2,
    mic_in_use: bool,
) -> bool {
    let should_duck = collector.ducking_enabled && mic_in_use;
    let should_route = collector.routing_mode != "normal" && collector.routing_target_key.is_some();

    let Ok(sess_enum) = (unsafe { mgr.GetSessionEnumerator() }) else {
        return false;
    };
    let count = unsafe { sess_enum.GetCount() }.unwrap_or(0).min(32);

    let routing_ends = !should_route || collector.routing_changed;
    collector.routing_changed = false;
    // O ducking foi aplicado por cima do foco: sai primeiro e, se ainda valer, volta neste mesmo ciclo.
    if (!should_duck || (routing_ends && !collector.routing_saved.is_empty()))
        && !collector.ducking_saved_volumes.is_empty()
    {
        restore_ducked_sessions(collector, &sess_enum);
    }
    // Restaura as sessões quando o foco termina ou muda de modo ou de aplicativo.
    if routing_ends && !collector.routing_saved.is_empty() {
        restore_routed_sessions(collector, &sess_enum);
    }

    // Aplica solo / redução aos concorrentes quando `audio-routing` está selecionado.
    if should_route {
        let target_key = collector.routing_target_key.as_deref().unwrap_or("");
        for idx in 0..count {
            let Ok(ctrl) = (unsafe { sess_enum.GetSession(idx) }) else {
                continue;
            };
            let Ok(ctrl2) = ctrl.cast::<IAudioSessionControl2>() else {
                continue;
            };
            let is_sys = is_system_sounds(&ctrl2);
            let pid = unsafe { ctrl2.GetProcessId() }.unwrap_or(0);
            if is_sys || pid == 0 {
                continue;
            }
            let key = format!("pid_{pid}");
            let Ok(sv) = ctrl.cast::<ISimpleAudioVolume>() else {
                continue;
            };
            let cur_v = unsafe { sv.GetMasterVolume() }.unwrap_or(1.0);
            let cur_m = unsafe { sv.GetMute() }.map(|b| b.as_bool()).unwrap_or(false);
            // A redução vale uma vez por aplicativo; repeti-la a cada coleta levaria o volume a zero.
            let first_time = !collector.routing_saved.contains_key(&key);
            if first_time {
                collector.routing_saved.insert(key.clone(), (cur_v, cur_m));
            }
            if key == target_key {
                let _ = unsafe { sv.SetMute(false, ptr::null()) };
            } else if collector.routing_mode == "solo" {
                let _ = unsafe { sv.SetMute(true, ptr::null()) };
            } else if collector.routing_mode == "duck_others" && first_time {
                let _ = unsafe { sv.SetMasterVolume((cur_v * 0.25).min(0.25), ptr::null()) };
            }
        }
    }

    // Aplica ducking enquanto microfone ativo sem pisar repetidamente em sessões já reduzidas.
    if should_duck {
        let factor = f32::from(collector.ducking_level_percent.clamp(10, 90)) / 100.0;
        for idx in 0..count {
            let Ok(ctrl) = (unsafe { sess_enum.GetSession(idx) }) else {
                continue;
            };
            let Ok(ctrl2) = ctrl.cast::<IAudioSessionControl2>() else {
                continue;
            };
            let is_sys = is_system_sounds(&ctrl2);
            let pid = unsafe { ctrl2.GetProcessId() }.unwrap_or(0);
            if is_sys || pid == 0 {
                continue;
            }
            let key = format!("pid_{pid}");
            if collector.ducking_saved_volumes.contains_key(&key) {
                continue;
            }
            if let Ok(sv) = ctrl.cast::<ISimpleAudioVolume>() {
                let cur_v = unsafe { sv.GetMasterVolume() }.unwrap_or(1.0);
                collector.ducking_saved_volumes.insert(key, cur_v);
                let target_v = (cur_v * factor).clamp(0.05, 1.0);
                let _ = unsafe { sv.SetMasterVolume(target_v, ptr::null()) };
            }
        }
        return true;
    }

    false
}

/// Acha um dispositivo ligado pelo nome que as telas mostram.
#[cfg(windows)]
fn find_endpoint_id(enumerator: &IMMDeviceEnumerator, flow: EDataFlow, name: &str) -> Option<String> {
    // SAFETY: enumeração de leitura na thread MTA proprietária do coletor.
    let list = unsafe { enumerator.EnumAudioEndpoints(flow, DEVICE_STATE_ACTIVE) }.ok()?;
    let count = unsafe { list.GetCount() }.ok()?;
    (0..count)
        .filter_map(|index| unsafe { list.Item(index) }.ok())
        .find(|dev| read_audio_device_friendly_name(dev, "").eq_ignore_ascii_case(name))
        .and_then(|dev| read_audio_device_id(&dev))
}

/// Torna `real_id` o dispositivo padrão nas funções pedidas e confere se o Windows aceitou.
#[cfg(windows)]
fn switch_default_endpoint(
    collector: &mut WindowsTelemetryCollector,
    enumerator: &IMMDeviceEnumerator,
    flow: EDataFlow,
    real_id: &str,
    roles: &[ERole],
) -> Result<(), &'static str> {
    let is_default = |role: ERole| {
        // SAFETY: leitura na thread MTA proprietária do coletor.
        unsafe { enumerator.GetDefaultAudioEndpoint(flow, role) }
            .ok()
            .and_then(|dev| read_audio_device_id(&dev))
            .is_some_and(|id| id == real_id)
    };
    // Repetir a troca para o dispositivo já em uso causaria um corte no som.
    if roles.iter().all(|role| is_default(*role)) {
        return Ok(());
    }
    // As sessões alteradas pertencem à saída atual e precisam voltar antes da troca.
    if flow == eRender {
        release_session_overrides(collector, enumerator);
    }
    let mut switched = true;
    for role in roles {
        // Confere no próprio Windows, porque a interface não documentada pode aceitar o pedido sem aplicá-lo.
        switched &= set_default_endpoint(real_id, *role).is_ok() && is_default(*role);
    }
    if switched {
        Ok(())
    } else {
        open_sound_settings();
        Err("audio_default_switch_failed")
    }
}

/// Aplica o volume e o mudo de um perfil no dispositivo padrão. Um PC sem microfone segue sem erro.
#[cfg(windows)]
fn apply_profile_level(
    collector: &mut WindowsTelemetryCollector,
    enumerator: &IMMDeviceEnumerator,
    flow: EDataFlow,
    part: &AudioPart,
) {
    let Some((percent, muted)) = part.level else {
        return;
    };
    // SAFETY: chamadas COM na thread MTA proprietária do coletor.
    let Ok(dev) = (unsafe { enumerator.GetDefaultAudioEndpoint(flow, eMultimedia) }) else {
        return;
    };
    let Ok(ep) = (unsafe { dev.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None) }) else {
        return;
    };
    let _ = unsafe { ep.SetMasterVolumeLevelScalar(f32::from(percent) / 100.0, ptr::null()) };
    if unsafe { ep.SetMute(muted, ptr::null()) }.is_ok() && flow == eCapture {
        // A escolha do perfil vale mais que uma devolução pendente no mesmo microfone.
        if let Some(real_id) = read_audio_device_id(&dev) {
            collector.ptt_restore.remove(&real_id);
        }
    }
}

/// Executa um comando fechado de controle WASAPI dentro da thread MTA.
#[cfg(windows)]
fn execute_wasapi_control(
    collector: &mut WindowsTelemetryCollector,
    cmd: &GadgetsAudioControlCommandV1,
) -> Result<(), &'static str> {
    // SAFETY: executado exclusivamente na thread MTA proprietária do coletor.
    let enumerator = unsafe {
        CoCreateInstance::<_, IMMDeviceEnumerator>(&MMDeviceEnumerator, None, CLSCTX_ALL)
    }
    .map_err(|_| "wasapi_enumerator_unavailable")?;

    match cmd {
        GadgetsAudioControlCommandV1::MasterVolume { percent } => {
            collector.active_profile_id.clear();
            let dev = unsafe { enumerator.GetDefaultAudioEndpoint(eRender, eMultimedia) }
                .map_err(|_| "wasapi_output_unavailable")?;
            let ep = unsafe { dev.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None) }
                .map_err(|_| "wasapi_endpoint_volume_failed")?;
            let scalar = f32::from((*percent).min(100)) / 100.0;
            unsafe { ep.SetMasterVolumeLevelScalar(scalar, ptr::null()) }
                .map_err(|_| "wasapi_set_volume_failed")
        }
        GadgetsAudioControlCommandV1::MasterMute { muted } => {
            collector.active_profile_id.clear();
            let dev = unsafe { enumerator.GetDefaultAudioEndpoint(eRender, eMultimedia) }
                .map_err(|_| "wasapi_output_unavailable")?;
            let ep = unsafe { dev.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None) }
                .map_err(|_| "wasapi_endpoint_volume_failed")?;
            unsafe { ep.SetMute(*muted, ptr::null()) }.map_err(|_| "wasapi_set_mute_failed")
        }
        GadgetsAudioControlCommandV1::MicMute { muted } => {
            // A fala termina primeiro; o que falhar fica guardado para nova tentativa.
            let _ = release_push_to_talk(collector, &enumerator);
            let dev = unsafe { enumerator.GetDefaultAudioEndpoint(eCapture, eMultimedia) }
                .map_err(|_| "wasapi_input_unavailable")?;
            let ep = unsafe { dev.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None) }
                .map_err(|_| "wasapi_endpoint_volume_failed")?;
            unsafe { ep.SetMute(*muted, ptr::null()) }.map_err(|_| "wasapi_set_mic_mute_failed")?;
            // A escolha feita agora vale mais que uma devolução pendente no mesmo microfone.
            if let Some(real_id) = read_audio_device_id(&dev) {
                collector.ptt_restore.remove(&real_id);
            }
            Ok(())
        }
        GadgetsAudioControlCommandV1::MicVolume { percent } => {
            let dev = unsafe { enumerator.GetDefaultAudioEndpoint(eCapture, eMultimedia) }
                .map_err(|_| "wasapi_input_unavailable")?;
            let ep = unsafe { dev.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None) }
                .map_err(|_| "wasapi_endpoint_volume_failed")?;
            let scalar = f32::from((*percent).min(100)) / 100.0;
            unsafe { ep.SetMasterVolumeLevelScalar(scalar, ptr::null()) }
                .map_err(|_| "wasapi_set_mic_volume_failed")
        }
        GadgetsAudioControlCommandV1::PanicMute { muted } => {
            collector.active_profile_id.clear();
            let _ = release_push_to_talk(collector, &enumerator);
            if *muted {
                // Um microfone que ainda esperava a devolução volta ao estado original junto com o resto.
                for (real_id, prev_muted) in std::mem::take(&mut collector.ptt_restore) {
                    collector.panic_saved.entry(real_id).or_insert(prev_muted);
                }
                collector.ptt_deadline = None;
            } else if !collector.panic_saved.is_empty() {
                // Cada dispositivo volta ao mudo que tinha. Quem falhar continua guardado para o próximo toque.
                let before = collector.panic_saved.len();
                for (real_id, prev_muted) in std::mem::take(&mut collector.panic_saved) {
                    if restore_endpoint_mute(&enumerator, &real_id, prev_muted).is_err() {
                        collector.panic_saved.insert(real_id, prev_muted);
                    }
                }
                if collector.panic_saved.is_empty() {
                    return Ok(());
                }
                if collector.panic_saved.len() < before {
                    return Err("wasapi_panic_mute_incomplete");
                }
                // Só restaram dispositivos desconectados: religa os padrão para o usuário não ficar sem som.
            }
            let mut targets = Vec::new();
            for flow in [eRender, eCapture] {
                if !*muted {
                    // Sem estado guardado, o usuário silenciou à mão: religa somente os dispositivos padrão.
                    if let Ok(dev) = unsafe { enumerator.GetDefaultAudioEndpoint(flow, eMultimedia) } {
                        targets.push(dev);
                    }
                    continue;
                }
                let Ok(col) = (unsafe { enumerator.EnumAudioEndpoints(flow, DEVICE_STATE_ACTIVE) }) else {
                    continue;
                };
                for idx in 0..unsafe { col.GetCount() }.unwrap_or(0) {
                    if let Ok(dev) = unsafe { col.Item(idx) } {
                        targets.push(dev);
                    }
                }
            }
            let mut failed = targets.is_empty() || (!*muted && !collector.panic_saved.is_empty());
            for dev in targets {
                let Ok(ep) = (unsafe { dev.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None) }) else {
                    failed = true;
                    continue;
                };
                if *muted {
                    // Sem o estado original guardado não há como desfazer, então o dispositivo fica como está.
                    let Some(real_id) = read_audio_device_id(&dev) else {
                        failed = true;
                        continue;
                    };
                    // Um segundo toque não pode trocar o estado original pelo mudo já aplicado.
                    if !collector.panic_saved.contains_key(&real_id) {
                        let Ok(prev) = (unsafe { ep.GetMute() }) else {
                            failed = true;
                            continue;
                        };
                        collector.panic_saved.insert(real_id, prev.as_bool());
                    }
                }
                failed |= unsafe { ep.SetMute(*muted, ptr::null()) }.is_err();
            }
            if failed { Err("wasapi_panic_mute_incomplete") } else { Ok(()) }
        }
        GadgetsAudioControlCommandV1::DeviceVolume { device_id, percent } => {
            let Some(real_id) = collector.audio_endpoint_map.get(device_id) else {
                return Err("unknown_audio_device_id");
            };
            let wid = to_wide_null(real_id);
            let dev = unsafe { enumerator.GetDevice(PCWSTR(wid.as_ptr())) }
                .map_err(|_| "wasapi_device_not_found")?;
            let ep = unsafe { dev.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None) }
                .map_err(|_| "wasapi_endpoint_volume_failed")?;
            let scalar = f32::from((*percent).min(100)) / 100.0;
            unsafe { ep.SetMasterVolumeLevelScalar(scalar, ptr::null()) }
                .map_err(|_| "wasapi_set_volume_failed")
        }
        GadgetsAudioControlCommandV1::DeviceMute { device_id, muted } => {
            let Some(real_id) = collector.audio_endpoint_map.get(device_id) else {
                return Err("unknown_audio_device_id");
            };
            let wid = to_wide_null(real_id);
            let dev = unsafe { enumerator.GetDevice(PCWSTR(wid.as_ptr())) }
                .map_err(|_| "wasapi_device_not_found")?;
            let ep = unsafe { dev.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None) }
                .map_err(|_| "wasapi_endpoint_volume_failed")?;
            unsafe { ep.SetMute(*muted, ptr::null()) }.map_err(|_| "wasapi_set_mute_failed")
        }
        GadgetsAudioControlCommandV1::SetDefaultDevice { device_id, role } => {
            let real_id = collector
                .audio_endpoint_map
                .get(device_id)
                .cloned()
                .ok_or("unknown_audio_device_id")?;
            let roles: &[ERole] = match role.as_str() {
                "all" => &[eConsole, eMultimedia, eCommunications],
                "console" => &[eConsole, eMultimedia],
                "communications" => &[eCommunications],
                _ => return Err("unknown_audio_role"),
            };
            let flow = if device_id.starts_with("in_") { eCapture } else { eRender };
            switch_default_endpoint(collector, &enumerator, flow, &real_id, roles)
        }
        GadgetsAudioControlCommandV1::ChannelBalance {
            left_percent,
            right_percent,
            device_id,
        } => {
            let ep = match device_id {
                Some(id) => {
                    let real_id = collector.audio_endpoint_map.get(id).ok_or("unknown_audio_device_id")?;
                    open_endpoint_volume(&enumerator, real_id)?
                }
                None => {
                    let dev = unsafe { enumerator.GetDefaultAudioEndpoint(eRender, eMultimedia) }
                        .map_err(|_| "wasapi_output_unavailable")?;
                    unsafe { dev.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None) }
                        .map_err(|_| "wasapi_endpoint_volume_failed")?
                }
            };
            let ch_count = unsafe { ep.GetChannelCount() }.unwrap_or(0);
            let l_sc = f32::from((*left_percent).min(100)) / 100.0;
            let r_sc = f32::from((*right_percent).min(100)) / 100.0;
            if ch_count >= 2 {
                unsafe { ep.SetChannelVolumeLevelScalar(0, l_sc, ptr::null()) }
                    .map_err(|_| "wasapi_channel_balance_failed")?;
                unsafe { ep.SetChannelVolumeLevelScalar(1, r_sc, ptr::null()) }
                    .map_err(|_| "wasapi_channel_balance_failed")
            } else {
                unsafe { ep.SetMasterVolumeLevelScalar((l_sc + r_sc) * 0.5, ptr::null()) }
                    .map_err(|_| "wasapi_set_volume_failed")
            }
        }
        GadgetsAudioControlCommandV1::PushToTalk { active, device_id, hold } => {
            if !*active {
                return release_push_to_talk(collector, &enumerator);
            }
            let real_id = match device_id {
                Some(id) if id.starts_with("in_") => {
                    collector.audio_endpoint_map.get(id).cloned().ok_or("unknown_audio_device_id")?
                }
                Some(_) => return Err("unknown_audio_device_id"),
                None => unsafe { enumerator.GetDefaultAudioEndpoint(eCapture, eMultimedia) }
                    .ok()
                    .and_then(|dev| read_audio_device_id(&dev))
                    .ok_or("wasapi_input_unavailable")?,
            };
            // Falar por outro microfone encerra antes a fala do anterior.
            if collector.ptt_saved.as_ref().is_some_and(|(id, _)| *id != real_id) {
                // Um microfone desconectado não impede a fala; a devolução dele fica pendente.
                let _ = release_push_to_talk(collector, &enumerator);
            }
            let ep = open_endpoint_volume(&enumerator, &real_id)?;
            if collector.ptt_saved.is_none() {
                let prev_m = collector
                    .ptt_restore
                    .remove(&real_id)
                    .unwrap_or_else(|| unsafe { ep.GetMute() }.map(|m| m.as_bool()).unwrap_or(true));
                collector.ptt_saved = Some((real_id, prev_m));
            }
            collector.push_to_talk_active = true;
            collector.ptt_deadline = hold.then(|| Instant::now() + PUSH_TO_TALK_LEASE);
            unsafe { ep.SetMute(false, ptr::null()) }.map_err(|_| "wasapi_set_mic_mute_failed")
        }
        GadgetsAudioControlCommandV1::ApplyAudioProfile { profile_id } => {
            let profile = audio_profile(profile_id).ok_or("unknown_audio_profile_id")?;
            // Os dispositivos são achados antes de qualquer mudança: com o fone desligado, nada fica pela metade.
            let mut switches = Vec::new();
            for (flow, part) in [(eRender, &profile.output), (eCapture, &profile.mic)] {
                if !part.device.is_empty() {
                    switches.push((flow, find_endpoint_id(&enumerator, flow, &part.device).ok_or("audio_profile_device_missing")?));
                }
            }
            let _ = release_push_to_talk(collector, &enumerator);
            for (flow, real_id) in switches {
                switch_default_endpoint(collector, &enumerator, flow, &real_id, &[eConsole, eMultimedia, eCommunications])?;
            }
            for (flow, part) in [(eRender, &profile.output), (eCapture, &profile.mic)] {
                apply_profile_level(collector, &enumerator, flow, part);
            }
            collector.active_profile_id = profile_id.trim().to_owned();
            Ok(())
        }
        GadgetsAudioControlCommandV1::SetDucking {
            enabled,
            level_percent,
        } => {
            collector.ducking_enabled = *enabled;
            collector.ducking_level_percent = (*level_percent).clamp(10, 90);
            Ok(())
        }
        GadgetsAudioControlCommandV1::SetAppRouting { mode, session_key } => {
            let clean_mode = match mode.trim().to_ascii_lowercase().as_str() {
                "normal" | "clear" => "normal",
                "solo" => "solo",
                "duck_others" => "duck_others",
                _ => return Err("unknown_app_routing_mode"),
            };
            collector.routing_changed = true;
            collector.routing_mode = clean_mode.to_owned();
            collector.routing_target_key = if clean_mode == "normal" {
                None
            } else {
                let k = session_key
                    .as_deref()
                    .map(|s| sanitize_plain_text(s, 32))
                    .filter(|s| !s.is_empty());
                if k.is_none() {
                    collector.routing_mode = "normal".to_owned();
                }
                k
            };
            Ok(())
        }
        GadgetsAudioControlCommandV1::AppVolume { session_key, .. }
        | GadgetsAudioControlCommandV1::AppMute { session_key, .. } => {
            let dev = unsafe { enumerator.GetDefaultAudioEndpoint(eRender, eMultimedia) }
                .map_err(|_| "wasapi_output_unavailable")?;
            let mgr = unsafe { dev.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None) }
                .map_err(|_| "wasapi_session_mgr_unavailable")?;
            let sess_enum = unsafe { mgr.GetSessionEnumerator() }
                .map_err(|_| "wasapi_session_enum_failed")?;
            let count = unsafe { sess_enum.GetCount() }.unwrap_or(0);
            let mut found = false;
            // Navegadores e jogos podem abrir várias sessões; o ajuste vale para todas do aplicativo.
            for idx in 0..count.min(32) {
                let Ok(ctrl) = (unsafe { sess_enum.GetSession(idx) }) else {
                    continue;
                };
                let Ok(ctrl2) = ctrl.cast::<IAudioSessionControl2>() else {
                    continue;
                };
                if audio_session_key(&ctrl2) != *session_key {
                    continue;
                }
                let sv = ctrl
                    .cast::<ISimpleAudioVolume>()
                    .map_err(|_| "wasapi_simple_volume_unavailable")?;
                match cmd {
                    GadgetsAudioControlCommandV1::AppVolume { percent: p, .. } => {
                        let scalar = f32::from((*p).min(100)) / 100.0;
                        unsafe { sv.SetMasterVolume(scalar, ptr::null()) }
                            .map_err(|_| "wasapi_app_volume_failed")?;
                    }
                    GadgetsAudioControlCommandV1::AppMute { muted: m, .. } => {
                        unsafe { sv.SetMute(*m, ptr::null()) }
                            .map_err(|_| "wasapi_app_mute_failed")?;
                    }
                    _ => unreachable!(),
                }
                found = true;
            }
            if found {
                return Ok(());
            }
            Err("unknown_audio_session_key")
        }
    }
}

/// Conecta ao namespace local WMI `root\WMI` com segurança de proxy padrão para ler/gravar brilho interno.
#[cfg(windows)]
fn connect_wmi_root() -> Option<IWbemServices> {
    // SAFETY: executado somente na thread COM MTA para consulta ao namespace `root\WMI`.
    let locator: IWbemLocator =
        unsafe { CoCreateInstance(&WbemLocator, None, CLSCTX_ALL) }.ok()?;
    let ns = BSTR::from(r"ROOT\WMI");
    let services = unsafe {
        locator.ConnectServer(
            &ns,
            &BSTR::new(),
            &BSTR::new(),
            &BSTR::new(),
            0,
            &BSTR::new(),
            None,
        )
    }
    .ok()?;
    // SAFETY: configura nível de autenticação padrão exigido por consultas WMI locais.
    let _ = unsafe {
        CoSetProxyBlanket(
            &services,
            RPC_C_AUTHN_WINNT,
            RPC_C_AUTHZ_NONE,
            PCWSTR::null(),
            RPC_C_AUTHN_LEVEL_CALL,
            RPC_C_IMP_LEVEL_IMPERSONATE,
            None,
            EOAC_NONE,
        )
    };
    Some(services)
}

/// Extrai string ou inteiro seguro de uma propriedade retornada por `IWbemClassObject::Get`.
#[cfg(windows)]
fn read_wmi_prop_string(obj: &IWbemClassObject, prop: &str) -> Option<String> {
    let wprop = to_wide_null(prop);
    let mut var = VARIANT::default();
    // SAFETY: lê propriedade somente leitura e libera `VARIANT` pelo guarda ao sair do escopo.
    unsafe { obj.Get(PCWSTR(wprop.as_ptr()), 0, &mut var, None, None) }.ok()?;
    let guard = VariantGuard(var);
    // SAFETY: inspeciona `vt == VT_BSTR` antes de acessar `bstrVal`.
    if unsafe { guard.0.Anonymous.Anonymous.vt } == VT_BSTR {
        let s = unsafe { guard.0.Anonymous.Anonymous.Anonymous.bstrVal.display().to_string() };
        return Some(s);
    }
    None
}

/// Extrai inteiro seguro (`0..=100`) de uma propriedade escalar WMI (`VT_UI1` / `VT_I4` / `VT_UI4`).
#[cfg(windows)]
fn read_wmi_prop_u8(obj: &IWbemClassObject, prop: &str) -> Option<u8> {
    let wprop = to_wide_null(prop);
    let mut var = VARIANT::default();
    unsafe { obj.Get(PCWSTR(wprop.as_ptr()), 0, &mut var, None, None) }.ok()?;
    let guard = VariantGuard(var);
    // SAFETY: inspeciona `vt` exatamente correspondente antes de desreferenciar a união `VARIANT`.
    unsafe {
        let vt = guard.0.Anonymous.Anonymous.vt;
        if vt == VT_UI1 {
            Some(guard.0.Anonymous.Anonymous.Anonymous.bVal.min(100))
        } else if vt == VT_I4 {
            Some((guard.0.Anonymous.Anonymous.Anonymous.lVal.clamp(0, 100)) as u8)
        } else if vt == VT_UI4 {
            Some((guard.0.Anonymous.Anonymous.Anonymous.ulVal).min(100) as u8)
        } else {
            None
        }
    }
}

/// Coleta monitores físicos via `dxva2.dll` DDC/CI e telas internas via WMI `WmiMonitorBrightness`.
#[cfg(windows)]
fn collect_displays_brightness(
    collector: &mut WindowsTelemetryCollector,
) -> Vec<GadgetsMonitorBrightnessV1> {
    let mut displays = Vec::new();
    let mut new_wmi_instances = HashMap::new();

    // 1. Telas internas compatíveis com ACPI/WMI (`WmiMonitorBrightness`)
    if let Some(services) = collector.wmi_services.as_ref() {
        let wql = BSTR::from("WQL");
        let query = BSTR::from("SELECT InstanceName, CurrentBrightness FROM WmiMonitorBrightness");
        if let Ok(enumerator) = unsafe {
            services.ExecQuery(
                &wql,
                &query,
                WBEM_FLAG_FORWARD_ONLY | WBEM_FLAG_RETURN_IMMEDIATELY,
                None,
            )
        } {
            let mut objs: [Option<IWbemClassObject>; 4] = [None, None, None, None];
            let mut returned = 0u32;
            let _ = unsafe { enumerator.Next(WBEM_INFINITE, &mut objs, &mut returned) };
            let mut wmi_idx = 0usize;
            for obj_opt in objs.iter().take((returned as usize).min(4)) {
                let Some(obj) = obj_opt.as_ref() else {
                    continue;
                };
                if let (Some(inst), Some(cur)) = (
                    read_wmi_prop_string(obj, "InstanceName"),
                    read_wmi_prop_u8(obj, "CurrentBrightness"),
                ) {
                    let mid = format!("wmi_{wmi_idx}");
                    wmi_idx += 1;
                    new_wmi_instances.insert(mid.clone(), inst);
                    displays.push(GadgetsMonitorBrightnessV1 {
                        monitor_id: mid,
                        name: format!("Tela interna {}", wmi_idx),
                        brightness_percent: cur,
                        supports_control: true,
                        backend: "wmi".to_owned(),
                    });
                }
            }
        }
    }
    collector.wmi_display_instances = new_wmi_instances;

    // 2. Monitores externos DDC/CI e fallback de leitura GDI
    let mut hmonitors: Vec<HMONITOR> = Vec::new();
    extern "system" fn enum_mon_proc(
        hmon: HMONITOR,
        _hdc: HDC,
        _rect: *mut RECT,
        data: LPARAM,
    ) -> BOOL {
        if data.0 == 0 {
            return BOOL(0);
        }
        // SAFETY: `data.0` aponta para nosso `Vec<HMONITOR>` ativo na stack enquanto `EnumDisplayMonitors` roda.
        let list = unsafe { &mut *(data.0 as *mut Vec<HMONITOR>) };
        if list.len() < 6 {
            list.push(hmon);
        }
        BOOL(1)
    }
    // SAFETY: função síncrona no próprio escopo mantendo `hmonitors` válido até seu retorno.
    unsafe {
        let _ = EnumDisplayMonitors(
            None,
            None,
            Some(enum_mon_proc),
            LPARAM((&mut hmonitors as *mut Vec<HMONITOR>) as isize),
        );
    }

    let mut ddc_idx = 0usize;
    for (mon_idx, &hmon) in hmonitors.iter().enumerate() {
        let mut mi = MONITORINFOEXW::default();
        mi.monitorInfo.cbSize = std::mem::size_of::<MONITORINFOEXW>() as u32;
        // SAFETY: `MONITORINFOEXW` possui `MONITORINFO` no início (`repr(C)`), aceito por `GetMonitorInfoW`.
        let got_info = unsafe {
            GetMonitorInfoW(hmon, &mut mi.monitorInfo as *mut _)
        }
        .as_bool();
        let fallback_name = if got_info {
            let clean = utf16_z_to_sanitized(&mi.szDevice, 32);
            if clean.is_empty() {
                format!("Monitor {}", mon_idx + 1)
            } else {
                clean.trim_start_matches(r"\\.\").to_owned()
            }
        } else {
            format!("Monitor {}", mon_idx + 1)
        };

        let mut phys_count = 0u32;
        // SAFETY: consulta quantidade de monitores físicos ligados a este `HMONITOR`.
        if unsafe { GetNumberOfPhysicalMonitorsFromHMONITOR(hmon, &mut phys_count) }.is_ok()
            && phys_count > 0
            && phys_count <= 4
        {
            let mut phys = vec![PHYSICAL_MONITOR::default(); phys_count as usize];
            // SAFETY: `phys` pré-alocado com exatamente `phys_count` posições.
            if unsafe { GetPhysicalMonitorsFromHMONITOR(hmon, &mut phys) }.is_ok() {
                let _phys_guard = PhysicalMonitorsGuard(phys.clone());
                for pm in &phys {
                    let desc_aligned = pm.szPhysicalMonitorDescription;
                    let pname = utf16_z_to_sanitized(&desc_aligned, 42);
                    let mut min_b = 0u32;
                    let mut cur_b = 0u32;
                    let mut max_b = 0u32;
                    // SAFETY: consulta síncrona DDC/CI sobre monitor físico enquanto `_phys_guard` vive.
                    let ddc_ok = unsafe {
                        GetMonitorBrightness(pm.hPhysicalMonitor, &mut min_b, &mut cur_b, &mut max_b)
                    } != 0;
                    if ddc_ok && max_b > min_b {
                        let span = max_b - min_b;
                        let pct = (((cur_b.saturating_sub(min_b)) * 100) / span).min(100) as u8;
                        displays.push(GadgetsMonitorBrightnessV1 {
                            monitor_id: format!("ddc_{ddc_idx}"),
                            name: if pname.is_empty() {
                                fallback_name.clone()
                            } else {
                                pname
                            },
                            brightness_percent: pct,
                            supports_control: true,
                            backend: "ddc_ci".to_owned(),
                        });
                    } else if displays.is_empty() || mon_idx > 0 {
                        displays.push(GadgetsMonitorBrightnessV1 {
                            monitor_id: format!("ddc_{ddc_idx}"),
                            name: if pname.is_empty() {
                                fallback_name.clone()
                            } else {
                                pname
                            },
                            brightness_percent: 100,
                            supports_control: false,
                            backend: "gdi_readonly".to_owned(),
                        });
                    }
                    ddc_idx += 1;
                    if displays.len() >= 6 {
                        break;
                    }
                }
            }
        }
        if displays.len() >= 6 {
            break;
        }
    }

    displays.truncate(6);
    displays
}

/// Aplica novo percentual de brilho (`0..=100`) no monitor selecionado via WMI ou `dxva2` DDC/CI.
#[cfg(windows)]
fn execute_display_brightness(
    collector: &WindowsTelemetryCollector,
    monitor_id: &str,
    percent: u8,
) -> Result<(), &'static str> {
    if let Some(inst_name) = collector.wmi_display_instances.get(monitor_id) {
        let services = collector
            .wmi_services
            .as_ref()
            .ok_or("wmi_brightness_unavailable")?;
        let cls_path = BSTR::from("WmiMonitorBrightnessMethods");
        let mut cls_opt: Option<IWbemClassObject> = None;
        unsafe {
            services.GetObject(
                &cls_path,
                WBEM_FLAG_RETURN_IMMEDIATELY,
                None,
                Some(&mut cls_opt),
                None,
            )
        }
        .map_err(|_| "wmi_brightness_class_missing")?;
        let cls = cls_opt.ok_or("wmi_brightness_class_null")?;
        let method_w = to_wide_null("WmiSetBrightness");
        let mut in_sig: Option<IWbemClassObject> = None;
        unsafe { cls.GetMethod(PCWSTR(method_w.as_ptr()), 0, &mut in_sig, ptr::null_mut()) }
            .map_err(|_| "wmi_brightness_sig_failed")?;
        let sig = in_sig.ok_or("wmi_brightness_sig_null")?;
        let in_inst = unsafe { sig.SpawnInstance(0) }.map_err(|_| "wmi_spawn_failed")?;

        let mut timeout_var = VARIANT::default();
        // SAFETY: inicializa `VARIANT` inteiro `VT_I4` = `0` (aplicação imediata).
        unsafe {
            let inner = &mut *timeout_var.Anonymous.Anonymous;
            inner.vt = VT_I4;
            inner.Anonymous.lVal = 0;
            let tw = to_wide_null("Timeout");
            let _ = in_inst.Put(PCWSTR(tw.as_ptr()), 0, &timeout_var, 0);
        }
        let _t_guard = VariantGuard(timeout_var);

        let mut bright_var = VARIANT::default();
        // SAFETY: inicializa `VARIANT` byte `VT_UI1` (`0..=100`).
        unsafe {
            let inner = &mut *bright_var.Anonymous.Anonymous;
            inner.vt = VT_UI1;
            inner.Anonymous.bVal = percent.min(100);
            let bw = to_wide_null("Brightness");
            let _ = in_inst.Put(PCWSTR(bw.as_ptr()), 0, &bright_var, 0);
        }
        let _b_guard = VariantGuard(bright_var);

        let safe_inst = inst_name.replace('\\', "\\\\").replace('\'', "\\'");
        let obj_path = BSTR::from(format!("WmiMonitorBrightnessMethods.InstanceName='{safe_inst}'"));
        let meth_bstr = BSTR::from("WmiSetBrightness");
        return unsafe {
            services.ExecMethod(
                &obj_path,
                &meth_bstr,
                Default::default(),
                None,
                &in_inst,
                None,
                None,
            )
        }
        .map_err(|_| "wmi_set_brightness_failed");
    }

    if let Some(target_idx_str) = monitor_id.strip_prefix("ddc_") {
        let target_idx: usize = target_idx_str.parse().map_err(|_| "invalid_monitor_id")?;
        let mut hmonitors: Vec<HMONITOR> = Vec::new();
        extern "system" fn enum_mon_proc(
            hmon: HMONITOR,
            _hdc: HDC,
            _rect: *mut RECT,
            data: LPARAM,
        ) -> BOOL {
            if data.0 == 0 {
                return BOOL(0);
            }
            let list = unsafe { &mut *(data.0 as *mut Vec<HMONITOR>) };
            if list.len() < 6 {
                list.push(hmon);
            }
            BOOL(1)
        }
        unsafe {
            let _ = EnumDisplayMonitors(
                None,
                None,
                Some(enum_mon_proc),
                LPARAM((&mut hmonitors as *mut Vec<HMONITOR>) as isize),
            );
        }

        let mut cur_idx = 0usize;
        for &hmon in &hmonitors {
            let mut count = 0u32;
            if unsafe { GetNumberOfPhysicalMonitorsFromHMONITOR(hmon, &mut count) }.is_err()
                || count == 0
                || count > 4
            {
                continue;
            }
            let mut phys = vec![PHYSICAL_MONITOR::default(); count as usize];
            if unsafe { GetPhysicalMonitorsFromHMONITOR(hmon, &mut phys) }.is_err() {
                continue;
            }
            let _phys_guard = PhysicalMonitorsGuard(phys.clone());
            for pm in &phys {
                if cur_idx == target_idx {
                    let mut min_b = 0u32;
                    let mut cur_b = 0u32;
                    let mut max_b = 0u32;
                    if unsafe {
                        GetMonitorBrightness(pm.hPhysicalMonitor, &mut min_b, &mut cur_b, &mut max_b)
                    } == 0
                        || max_b <= min_b
                    {
                        return Err("ddc_brightness_unsupported");
                    }
                    let next_raw = min_b + (((max_b - min_b) * u32::from(percent.min(100))) / 100);
                    let ok = unsafe { SetMonitorBrightness(pm.hPhysicalMonitor, next_raw) } != 0;
                    return if ok {
                        Ok(())
                    } else {
                        Err("ddc_set_brightness_failed")
                    };
                }
                cur_idx += 1;
            }
        }
        return Err("monitor_id_not_found");
    }

    Err("unknown_monitor_id")
}

/// Realiza uma coleta completa combinando todas as fontes Win32 sem elevação e atualiza os históricos.
#[cfg(windows)]
fn collect_full_sample(
    collector: &mut WindowsTelemetryCollector,
    net_cfg: &NetworkMonitorConfig,
) -> (GadgetsSystemTelemetryV1, (String, String)) {
    // 1. CPU % global por delta de `GetSystemTimes`
    let mut cpu_pct = collector.cpu_history.last().copied().unwrap_or(0);
    let mut idle_ft = FILETIME::default();
    let mut kernel_ft = FILETIME::default();
    let mut user_ft = FILETIME::default();
    // SAFETY: consulta direta ao kernel de tempos acumulados do sistema.
    if unsafe { GetSystemTimes(Some(&mut idle_ft), Some(&mut kernel_ft), Some(&mut user_ft)) }
        .is_ok()
    {
        let idle = filetime_to_u64(idle_ft);
        let kernel = filetime_to_u64(kernel_ft);
        let user = filetime_to_u64(user_ft);
        if let Some((pi, pk, pu)) = collector.prev_cpu_times {
            let d_idle = idle.saturating_sub(pi);
            let d_total = kernel.saturating_sub(pk).saturating_add(user.saturating_sub(pu));
            if d_total > 0 {
                let d_busy = d_total.saturating_sub(d_idle);
                cpu_pct = ((d_busy.saturating_mul(100)) / d_total).min(100) as u8;
            }
        }
        collector.prev_cpu_times = Some((idle, kernel, user));
    }
    push_telemetry_history(&mut collector.cpu_history, cpu_pct, GADGETS_TELEMETRY_HISTORY_LEN);

    // 2. Memória física e tempo de atividade
    let mut mem_ex = MEMORYSTATUSEX {
        dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32,
        ..Default::default()
    };
    let mut mem_pct = 0u8;
    let mut mem_used_mb = 0u64;
    let mut mem_total_mb = 0u64;
    // SAFETY: `dwLength` inicializado exatamente como exigido por `GlobalMemoryStatusEx`.
    if unsafe { GlobalMemoryStatusEx(&mut mem_ex) }.is_ok() && mem_ex.ullTotalPhys > 0 {
        mem_total_mb = mem_ex.ullTotalPhys / (1024 * 1024);
        let avail_mb = mem_ex.ullAvailPhys / (1024 * 1024);
        mem_used_mb = mem_total_mb.saturating_sub(avail_mb);
        mem_pct = (mem_ex.dwMemoryLoad.min(100)) as u8;
        // Uma consulta que falhou fica fora do histórico para não criar uma queda falsa até zero.
        push_telemetry_history(&mut collector.memory_history, mem_pct, GADGETS_TELEMETRY_HISTORY_LEN);
    }
    // SAFETY: função somente leitura de contagem monotônica de boot.
    let uptime_seconds = unsafe { GetTickCount64() } / 1000;

    // 3. PDH GPU Engine & Temperatura ACPI opcional
    let mut gpu_pct = 0u8;
    let mut gpu_counters = GpuCounters::default();
    let mut cpu_temp_c: Option<i16> = None;
    if let Some(pdh) = collector.pdh_query.as_ref() {
        // SAFETY: `pdh.query` pertence ao coletor nesta thread.
        if unsafe { PdhCollectQueryData(pdh.query) } == 0 {
            if let Some(gpu_c) = pdh.gpu_counter {
                let items = read_pdh_counter_array(gpu_c);
                let mut sum_3d = 0.0f64;
                for (_, v) in &items {
                    sum_3d += v.max(0.0);
                }
                gpu_counters.load = sum_by_gpu(&items);
                gpu_pct = sum_3d.round().clamp(0.0, 100.0) as u8;
            }
            let used = |counter: Option<PDH_HCOUNTER>| counter.map(|c| sum_by_gpu(&read_pdh_counter_array(c))).unwrap_or_default();
            gpu_counters.dedicated = used(pdh.gpu_dedicated_counter);
            gpu_counters.shared = used(pdh.gpu_shared_counter);
            if let Some(temp_c) = pdh.temp_counter {
                let items = read_pdh_counter_array(temp_c);
                let mut max_temp: Option<i16> = None;
                for (_, kelvin) in items {
                    if (250.0..=395.0).contains(&kelvin) {
                        let c = (kelvin - 273.15).round() as i16;
                        max_temp = Some(max_temp.map_or(c, |prev| prev.max(c)));
                    }
                }
                cpu_temp_c = max_temp;
            }
        }
    }
    push_telemetry_history(&mut collector.gpu_history, gpu_pct, GADGETS_TELEMETRY_HISTORY_LEN);

    let gpus = collect_gpus(&gpu_counters, &mut collector.gpu_card_history);
    let primary = main_gpu(&gpus).map(|index| gpus[index].clone()).unwrap_or_else(|| GadgetsGpuV1 {
        name: "Adaptador gráfico local".to_owned(),
        ..Default::default()
    });
    let (net_rx_kbps, net_tx_kbps, net_adapter_name, net_adapters) =
        collect_network_rates(collector, &net_cfg.selected_adapters);
    let (ping_host, ping_ms, ping_ok) = collect_ping_status(collector, &net_cfg.ping_host);
    push_telemetry_history(
        &mut collector.net_history_kbps,
        net_rx_kbps.saturating_add(net_tx_kbps),
        GADGETS_TELEMETRY_HISTORY_LEN,
    );
    let disks = collect_fixed_disks();
    let (top_processes, pid_names) = collect_top_processes(collector);
    let fg_info = crate::deck_actions::read_foreground_window_info(&pid_names);
    let (battery_present, battery_percent, battery_charging, ac_online, power_plans) =
        collect_power_and_plans(collector);
    // A carga muda devagar e a consulta percorre os dispositivos do Windows.
    if collector.device_batteries_at.is_none_or(|at| at.elapsed() >= DEVICE_BATTERY_INTERVAL) {
        collector.device_batteries = crate::device_batteries::read_device_batteries();
        collector.device_batteries_at = Some(Instant::now());
    }
    let audio = collect_wasapi_audio(collector, &pid_names);
    let displays = collect_displays_brightness(collector);
    let display_profiles = crate::deck_actions::collect_display_modes();
    let idle_seconds = crate::idle_detector::os_idle_seconds();

    let telemetry = GadgetsSystemTelemetryV1 {
        collected_at_epoch: now_unix_epoch_sec(),
        collector_backend: "win32_pdh_dxgi_wasapi_ddcci".to_owned(),
        cpu_percent: cpu_pct,
        cpu_history: collector.cpu_history.clone(),
        cpu_brand: collector.cpu_brand.clone(),
        cpu_logical_cores: collector.logical_cores,
        cpu_temp_c,
        memory_used_percent: mem_pct,
        memory_used_mb: mem_used_mb,
        memory_total_mb: mem_total_mb,
        memory_history: collector.memory_history.clone(),
        uptime_seconds,
        gpu_name: primary.name,
        gpu_percent: gpu_pct,
        gpu_history: collector.gpu_history.clone(),
        gpu_vram_used_mb: primary.vram_used_mb,
        gpu_vram_total_mb: primary.vram_total_mb,
        gpu_shared_mb: primary.shared_mb,
        gpus,
        net_rx_kbps,
        net_tx_kbps,
        net_history_kbps: collector.net_history_kbps.clone(),
        net_adapter_name,
        disks,
        top_processes,
        battery_present,
        battery_percent,
        battery_charging,
        camera_in_use: crate::camera_usage::camera_in_use(),
        device_batteries: collector.device_batteries.clone(),
        ac_online,
        idle_seconds,
        audio,
        displays,
        power_plans,
        net_adapters,
        ping_host,
        ping_ms,
        ping_ok,
        display_profiles,
        dev_tasks: Vec::new(),
    };
    (telemetry, fg_info)
}

/// Loop principal executado em thread dedicada MTA até o recebimento explícito de `Shutdown`.
#[cfg(windows)]
fn run_windows_telemetry_worker(
    latest: Arc<Mutex<GadgetsSystemTelemetryV1>>,
    latest_foreground: Arc<Mutex<(String, String)>>,
    net_config: Arc<Mutex<NetworkMonitorConfig>>,
    rx: Receiver<TelemetryWorkerMsg>,
    observer: SampleObserver,
    diagnostics: OperationalLogger,
) {
    let _com_guard = match ComMtaGuard::init() {
        Ok(g) => Some(g),
        Err(hr) => {
            let op_id = OperationalLogger::new_operation_id();
            let _ = diagnostics.record(LogEvent {
                component: "gadgets_telemetry",
                event: "gadgets_hub.telemetry.com_init",
                severity: LogSeverity::Warn,
                operation_id: &op_id,
                stage: "startup",
                outcome: "degraded",
                error_code: Some("win32_com_mta_init_failed"),
                provider_id: None,
                platform_code: Some(hr as i64),
                duration_ms: None,
            });
            None
        }
    };

    let pdh_query = init_pdh_sampler();
    let pdh_ok = pdh_query.is_some();
    let mut collector = WindowsTelemetryCollector {
        cpu_brand: read_cpu_brand_from_registry(),
        logical_cores: read_logical_core_count(),
        prev_cpu_times: None,
        pdh_query,
        prev_net_bytes: HashMap::new(),
        prev_net_at: None,
        last_ping_host: String::new(),
        last_ping_at: None,
        last_ping_ms: None,
        last_ping_ok: false,
        prev_proc_cpu: HashMap::new(),
        prev_proc_at: None,
        proc_icons: HashMap::new(),
        proc_icon_retry_after: HashMap::new(),
        audio_endpoint_map: HashMap::new(),
        wmi_display_instances: HashMap::new(),
        wmi_services: connect_wmi_root(),
        known_power_guids: HashMap::new(),
        cpu_history: Vec::with_capacity(GADGETS_TELEMETRY_HISTORY_LEN),
        gpu_history: Vec::with_capacity(GADGETS_TELEMETRY_HISTORY_LEN),
        gpu_card_history: HashMap::new(),
        memory_history: Vec::with_capacity(GADGETS_TELEMETRY_HISTORY_LEN),
        net_history_kbps: Vec::with_capacity(GADGETS_TELEMETRY_HISTORY_LEN),
        audio_peak_history: Vec::with_capacity(AUDIO_PEAK_HISTORY_LEN),
        active_profile_id: String::new(),
        push_to_talk_active: false,
        ptt_saved: None,
        ptt_restore: HashMap::new(),
        ptt_deadline: None,
        panic_saved: HashMap::new(),
        ducking_enabled: false,
        ducking_level_percent: 30,
        ducking_saved_volumes: HashMap::new(),
        routing_mode: "normal".to_owned(),
        routing_target_key: None,
        routing_saved: HashMap::new(),
        routing_changed: false,
        device_batteries: Vec::new(),
        device_batteries_at: None,
    };

    let startup_op = OperationalLogger::new_operation_id();
    let _ = diagnostics.record(LogEvent {
        component: "gadgets_telemetry",
        event: "gadgets_hub.telemetry.collector",
        severity: if pdh_ok {
            LogSeverity::Info
        } else {
            LogSeverity::Warn
        },
        operation_id: &startup_op,
        stage: "startup",
        outcome: if pdh_ok {
            "started"
        } else {
            "started_without_pdh"
        },
        error_code: if pdh_ok {
            None
        } else {
            Some("pdh_query_unavailable")
        },
        provider_id: None,
        platform_code: None,
        duration_ms: None,
    });

    let read_net_cfg = || -> NetworkMonitorConfig {
        match net_config.lock() {
            Ok(g) => g.clone(),
            Err(poisoned) => poisoned.into_inner().clone(),
        }
    };

    // Coleta inicial imediata para popular o primeiro snapshot do módulo sem aguardar o próximo tick.
    let (first_sample, first_fg) = collect_full_sample(&mut collector, &read_net_cfg());
    {
        let mut guard = match latest.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        *guard = first_sample.clone();
    }
    {
        let mut fg_g = match latest_foreground.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        *fg_g = first_fg;
    }
    observer(&first_sample);

    let mut streaming = false;
    // Loop de eventos com `recv_timeout`, encerrado assim que `Shutdown` ou fechamento do canal ocorrer.
    loop {
        let wait = if streaming {
            FAST_POLL_INTERVAL
        } else {
            IDLE_POLL_INTERVAL
        };
        // Durante a fala, acorda no prazo para devolver o microfone se a interface sumir.
        let wait = collector
            .ptt_deadline
            .map_or(wait, |end| wait.min(end.saturating_duration_since(Instant::now())));
        let force_emit_sample = match rx.recv_timeout(wait) {
            Ok(TelemetryWorkerMsg::Shutdown) | Err(RecvTimeoutError::Disconnected) => break,
            Ok(TelemetryWorkerMsg::SetStreaming(next_streaming)) => {
                streaming = next_streaming;
                if !streaming {
                    continue;
                }
                false
            }
            Ok(TelemetryWorkerMsg::RefreshNetwork) => true,
            Ok(TelemetryWorkerMsg::AudioControl { cmd, reply }) => {
                let res = execute_wasapi_control(&mut collector, &cmd);
                let _ = reply.send(res);
                false
            }
            Ok(TelemetryWorkerMsg::BrightnessControl {
                monitor_id,
                percent,
                reply,
            }) => {
                let res = execute_display_brightness(&collector, &monitor_id, percent);
                let _ = reply.send(res);
                false
            }
            Ok(TelemetryWorkerMsg::PowerPlanControl { guid, reply }) => {
                let res = match collector.known_power_guids.get(&guid) {
                    Some(g) => {
                        if unsafe { PowerSetActiveScheme(None, Some(g as *const GUID)) }.0 == 0 {
                            Ok(())
                        } else {
                            Err("win32_power_scheme_failed")
                        }
                    }
                    None => Err("unknown_power_plan_guid"),
                };
                let _ = reply.send(res);
                false
            }
            Err(RecvTimeoutError::Timeout) => false,
        };
        let ptt_expired = collector.ptt_deadline.is_some_and(|end| Instant::now() >= end);
        if ptt_expired {
            if let Some(enumerator) = open_device_enumerator() {
                let _ = release_push_to_talk(&mut collector, &enumerator);
            }
        }
        let force_emit_sample = force_emit_sample || ptt_expired;

        let (sample, fg_info) = collect_full_sample(&mut collector, &read_net_cfg());
        {
            let mut guard = match latest.lock() {
                Ok(g) => g,
                Err(poisoned) => poisoned.into_inner(),
            };
            *guard = sample.clone();
        }
        {
            let mut fg_g = match latest_foreground.lock() {
                Ok(g) => g,
                Err(poisoned) => poisoned.into_inner(),
            };
            *fg_g = fg_info;
        }
        if streaming || force_emit_sample {
            crate::performance_observability::record_telemetry_sample();
            observer(&sample);
        } else {
            crate::performance_observability::record_telemetry_idle_run();
        }
    }

    // Ao encerrar, microfone e aplicativos voltam ao estado anterior aos ajustes temporários.
    if let Some(enumerator) = open_device_enumerator() {
        let _ = release_push_to_talk(&mut collector, &enumerator);
        release_session_overrides(&mut collector, &enumerator);
    }
}

/// Abre o enumerador de dispositivos de áudio na thread MTA atual.
#[cfg(windows)]
fn open_device_enumerator() -> Option<IMMDeviceEnumerator> {
    // SAFETY: chamado somente na thread do coletor, com COM já inicializado.
    unsafe { CoCreateInstance::<_, IMMDeviceEnumerator>(&MMDeviceEnumerator, None, CLSCTX_ALL) }.ok()
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;
    use crate::operational_logging::OperationalLogger;
    use std::sync::atomic::{AtomicUsize, Ordering};

    #[test]
    fn coletor_nativo_windows_coleta_cpu_ram_discos_rede_e_audio_sem_elevacao() {
        let dir = std::env::temp_dir().join(format!("tokibi_telemetry_test_{}", std::process::id()));
        let logger = OperationalLogger::open(&dir).expect("logger operacional de teste");
        let hits = Arc::new(AtomicUsize::new(0));
        let hits_cb = Arc::clone(&hits);
        let handle = SystemTelemetryHandle::start(logger, move |_| {
            hits_cb.fetch_add(1, Ordering::Relaxed);
        });

        let mut snap = handle.current_snapshot();
        // Aguarda até 4s para inicialização fria do PDH wildcard GPU Engine e primeira leitura Win32.
        for _ in 0..80 {
            if snap.collected_at_epoch > 0 {
                break;
            }
            std::thread::sleep(Duration::from_millis(50));
            snap = handle.current_snapshot();
        }
        handle.shutdown();
        let _ = std::fs::remove_dir_all(&dir);

        assert_eq!(snap.collector_backend, "win32_pdh_dxgi_wasapi_ddcci");
        assert!(snap.memory_total_mb > 0, "RAM total deve ser positiva");
        assert!(snap.cpu_logical_cores >= 1, "Deve detectar núcleos lógicos");
        assert!(!snap.disks.is_empty(), "Deve detectar ao menos C:");
        assert!(
            snap.top_processes.len() >= 10,
            "Deve listar processos locais suficientes (coletado: {})",
            snap.top_processes.len()
        );
        assert!(
            snap.top_processes.iter().any(|p| {
                p.icon_data_url
                    .as_deref()
                    .is_some_and(|u| u.starts_with("data:image/png;base64,"))
            }),
            "Ao menos um processo ativo Windows deve exportar ícone PNG válido"
        );
        assert!(hits.load(Ordering::Relaxed) >= 1);
    }

    #[test]
    fn filtro_adaptadores_e_sondagem_icmp_local_funcionam_sem_shell_ou_internet() {
        assert!(adapter_matches_selection("luid:00000001", "Ethernet", &[]));
        assert!(adapter_matches_selection(
            "luid:00000001",
            "Ethernet",
            &["LUID:00000001".to_owned()]
        ));
        assert!(adapter_matches_selection(
            "luid:00000002",
            "Wi-Fi",
            &["wi-fi".to_owned()]
        ));
        assert!(!adapter_matches_selection(
            "luid:00000002",
            "Wi-Fi",
            &["Ethernet".to_owned()]
        ));

        let (ms, ok) = probe_host_latency("127.0.0.1");
        assert!(ok, "Ping ICMP local para 127.0.0.1 deve responder");
        assert!(ms.is_some_and(|v| v < 500));

        assert_eq!(probe_host_latency(""), (None, false));
        assert_eq!(probe_host_latency("http://127.0.0.1"), (None, false));
    }
}
