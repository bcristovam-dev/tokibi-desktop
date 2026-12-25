//! Leitura e controle dos serviços do Windows pelo cartão Serviços.
//!
//! O Tokibi não pede privilégios de administrador aqui. Quando o Windows recusa, a recusa é informada.
//! A permissão do cartão e o nome do serviço já chegam conferidos.

use std::sync::Mutex;
use std::time::{Duration, Instant};

use tokibi_contracts::gadgets_hub::GadgetsPcServiceV1;
use windows_sys::Win32::System::Services::{
    CloseServiceHandle, ControlService, ENUM_SERVICE_STATUS_PROCESSW, EnumServicesStatusExW, OpenSCManagerW, OpenServiceW,
    QueryServiceStatus, SC_ENUM_PROCESS_INFO, SC_HANDLE, SC_MANAGER_CONNECT, SC_MANAGER_ENUMERATE_SERVICE,
    SERVICE_CONTINUE_PENDING, SERVICE_CONTROL_STOP, SERVICE_PAUSE_PENDING, SERVICE_PAUSED, SERVICE_QUERY_STATUS,
    SERVICE_RUNNING, SERVICE_START, SERVICE_START_PENDING, SERVICE_STATE_ALL, SERVICE_STATUS, SERVICE_STOP,
    SERVICE_STOP_PENDING, SERVICE_STOPPED, SERVICE_WIN32, StartServiceW,
};

/// Tamanho máximo que o Windows aceita em uma leitura da lista.
const LIST_BYTES: usize = 256 * 1024;
/// Validade da última leitura.
const FRESH: Duration = Duration::from_secs(3);
/// Tempo de espera pela parada antes de iniciar de novo.
const STOP_WAIT: Duration = Duration::from_secs(20);

const ERROR_ACCESS_DENIED: i32 = 5;
const ERROR_MORE_DATA: i32 = 234;
const ERROR_DEPENDENT_SERVICES_RUNNING: i32 = 1051;
const ERROR_INVALID_SERVICE_CONTROL: i32 = 1052;
const ERROR_SERVICE_ALREADY_RUNNING: i32 = 1056;
const ERROR_SERVICE_DISABLED: i32 = 1058;
const ERROR_SERVICE_DOES_NOT_EXIST: i32 = 1060;
const ERROR_SERVICE_CANNOT_ACCEPT_CTRL: i32 = 1061;
const ERROR_SERVICE_NOT_ACTIVE: i32 = 1062;

static CACHE: Mutex<Option<(Instant, Vec<GadgetsPcServiceV1>)>> = Mutex::new(None);

/// Fecha o identificador ao sair do escopo.
struct Handle(SC_HANDLE);

impl Drop for Handle {
    fn drop(&mut self) {
        // SAFETY: identificador válido e pertencente a este guarda.
        unsafe { CloseServiceHandle(self.0) };
    }
}

fn last_error() -> i32 {
    std::io::Error::last_os_error().raw_os_error().unwrap_or(0)
}

/// Explica a última recusa do Windows. Precisa vir logo depois da chamada que falhou.
fn refusal() -> &'static str {
    match last_error() {
        ERROR_ACCESS_DENIED => "service_denied",
        ERROR_DEPENDENT_SERVICES_RUNNING => "service_has_dependents",
        ERROR_INVALID_SERVICE_CONTROL | ERROR_SERVICE_CANNOT_ACCEPT_CTRL => "service_refused",
        ERROR_SERVICE_DISABLED => "service_disabled",
        ERROR_SERVICE_DOES_NOT_EXIST => "service_missing",
        _ => "service_failed",
    }
}

fn manager(access: u32) -> Result<Handle, &'static str> {
    // SAFETY: ponteiros nulos pedem o gerenciador deste computador e a base padrão.
    let handle = unsafe { OpenSCManagerW(std::ptr::null(), std::ptr::null(), access) };
    if handle.is_null() { Err(refusal()) } else { Ok(Handle(handle)) }
}

/// Todos os serviços do Windows, em ordem alfabética.
pub(crate) fn list_services() -> Result<Vec<GadgetsPcServiceV1>, &'static str> {
    let manager = manager(SC_MANAGER_CONNECT | SC_MANAGER_ENUMERATE_SERVICE)?;
    // `u64` garante o alinhamento que a estrutura exige.
    let mut buffer = vec![0_u64; LIST_BYTES / 8];
    let mut resume = 0_u32;
    let mut services = Vec::new();
    loop {
        let (mut needed, mut count) = (0_u32, 0_u32);
        // SAFETY: o buffer tem o tamanho informado e vive durante a leitura; os contadores são locais.
        let done = unsafe {
            EnumServicesStatusExW(
                manager.0,
                SC_ENUM_PROCESS_INFO,
                SERVICE_WIN32,
                SERVICE_STATE_ALL,
                buffer.as_mut_ptr().cast(),
                LIST_BYTES as u32,
                &mut needed,
                &mut count,
                &mut resume,
                std::ptr::null(),
            )
        } != 0;
        let more = !done && last_error() == ERROR_MORE_DATA;
        if !done && !more {
            return Err("service_list_failed");
        }
        // SAFETY: o Windows gravou `count` estruturas no início do buffer, que continua vivo.
        let items = unsafe { std::slice::from_raw_parts(buffer.as_ptr().cast::<ENUM_SERVICE_STATUS_PROCESSW>(), count as usize) };
        services.extend(items.iter().map(|item| GadgetsPcServiceV1 {
            id: wide_text(item.lpServiceName),
            label: wide_text(item.lpDisplayName),
            status: status_name(item.ServiceStatusProcess.dwCurrentState).to_owned(),
        }));
        if done || count == 0 {
            break;
        }
    }
    services.sort_by_cached_key(|item| item.label.to_lowercase());
    Ok(services)
}

/// Lê um texto terminado em zero gravado pelo Windows.
fn wide_text(text: *const u16) -> String {
    if text.is_null() {
        return String::new();
    }
    let mut size = 0;
    // SAFETY: `text` aponta para um texto terminado em zero dentro do buffer da leitura.
    unsafe {
        while *text.add(size) != 0 {
            size += 1;
        }
        String::from_utf16_lossy(std::slice::from_raw_parts(text, size))
    }
}

fn status_name(state: u32) -> &'static str {
    match state {
        SERVICE_RUNNING => "running",
        SERVICE_START_PENDING | SERVICE_CONTINUE_PENDING => "starting",
        SERVICE_STOP_PENDING => "stopping",
        SERVICE_PAUSED | SERVICE_PAUSE_PENDING => "paused",
        _ => "stopped",
    }
}

/// Situação dos serviços em `names`. Um serviço que não existe mais fica de fora.
pub(crate) fn chosen_service_states<'a>(names: impl Iterator<Item = &'a String>) -> Vec<GadgetsPcServiceV1> {
    let mut names = names.peekable();
    if names.peek().is_none() {
        return Vec::new();
    }
    let mut cache = CACHE.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    if cache.as_ref().is_none_or(|(at, _)| at.elapsed() >= FRESH) {
        *cache = Some((Instant::now(), list_services().unwrap_or_default()));
    }
    let services = cache.as_ref().map_or(&[][..], |(_, services)| services);
    names.filter_map(|name| services.iter().find(|item| item.id.eq_ignore_ascii_case(name)).cloned()).collect()
}

fn forget_states() {
    *CACHE.lock().unwrap_or_else(|poisoned| poisoned.into_inner()) = None;
}

/// Inicia, para ou reinicia o serviço `name`.
///
/// # Parâmetros
/// - `action`: `service_start`, `service_stop` ou `service_restart` (entrada).
/// - `on_change`: chamado em segundo plano quando a situação muda (entrada).
pub(crate) fn control_service(name: &str, action: &str, on_change: impl Fn() + Send + 'static) -> Result<&'static str, &'static str> {
    let access = match action {
        "service_start" => SERVICE_START,
        "service_stop" => SERVICE_STOP,
        "service_restart" => SERVICE_START | SERVICE_STOP,
        _ => return Err("pc_control_not_allowed"),
    };
    let name: Vec<u16> = name.encode_utf16().chain(Some(0)).collect();
    // Pede de uma vez todos os acessos: um reinício não pode parar o serviço e ser recusado ao iniciar.
    let service = open_service(&name, access)?;
    if action == "service_start" {
        start(&service)?;
    } else {
        stop(&service)?;
    }
    forget_states();
    let restart = action == "service_restart";
    let target = if action == "service_start" { SERVICE_RUNNING } else { SERVICE_STOPPED };
    let follow = move || {
        // Um identificador não atravessa threads, então a espera abre o seu.
        let Ok(service) = open_service(&name, access) else { return };
        let settled = wait_for(&service, target);
        if restart && settled {
            let _ = start(&service);
            wait_for(&service, SERVICE_RUNNING);
        }
        forget_states();
        on_change();
    };
    if std::thread::Builder::new().name("tokibi-service".to_owned()).spawn(follow).is_err() {
        return Err("service_failed");
    }
    Ok(match action {
        "service_start" => "Iniciando o serviço",
        "service_stop" => "Parando o serviço",
        _ => "Reiniciando o serviço",
    })
}

fn open_service(name: &[u16], access: u32) -> Result<Handle, &'static str> {
    let manager = manager(SC_MANAGER_CONNECT)?;
    // SAFETY: `name` termina em zero e vive durante a chamada.
    let handle = unsafe { OpenServiceW(manager.0, name.as_ptr(), access | SERVICE_QUERY_STATUS) };
    if handle.is_null() { Err(refusal()) } else { Ok(Handle(handle)) }
}

fn start(service: &Handle) -> Result<(), &'static str> {
    // SAFETY: identificador aberto com o acesso de iniciar, sem argumentos.
    if unsafe { StartServiceW(service.0, 0, std::ptr::null()) } != 0 || last_error() == ERROR_SERVICE_ALREADY_RUNNING {
        return Ok(());
    }
    Err(refusal())
}

fn stop(service: &Handle) -> Result<(), &'static str> {
    // SAFETY: estrutura de números, para a qual zero é um valor válido.
    let mut status: SERVICE_STATUS = unsafe { std::mem::zeroed() };
    // SAFETY: identificador aberto com o acesso de parar; `status` vive durante a chamada.
    if unsafe { ControlService(service.0, SERVICE_CONTROL_STOP, &mut status) } != 0 || last_error() == ERROR_SERVICE_NOT_ACTIVE {
        return Ok(());
    }
    Err(refusal())
}

/// Espera o serviço chegar a `target`, até [`STOP_WAIT`].
fn wait_for(service: &Handle, target: u32) -> bool {
    let until = Instant::now() + STOP_WAIT;
    while Instant::now() < until {
        // SAFETY: estrutura de números, para a qual zero é um valor válido.
        let mut status: SERVICE_STATUS = unsafe { std::mem::zeroed() };
        // SAFETY: identificador aberto com leitura; `status` vive durante a chamada.
        if unsafe { QueryServiceStatus(service.0, &mut status) } == 0 {
            return false;
        }
        if status.dwCurrentState == target {
            return true;
        }
        std::thread::sleep(Duration::from_millis(150));
    }
    false
}
