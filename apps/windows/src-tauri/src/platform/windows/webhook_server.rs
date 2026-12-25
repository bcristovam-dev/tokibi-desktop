//! Servidor HTTP loopback (`127.0.0.1`) e HTTPS TLS LAN (`rustls` autoassinado) para o módulo `Tokibi Gadgets`.
//!
//! Expõe exclusivamente rotas explícitas de ingestão e controle de visualização (`/api/health`, `/api/state`,
//! `/api/push/<key>`, `/api/notify`, `/api/goto/<page>`, `/api/refresh`, `/api/reload` e `DELETE /api/push`),
//! bloqueia CSRF/DNS-rebinding em loopback, exige autenticação Bearer com tempo constante e rate limiting
//! por IP em LAN TLS, e nunca executa comandos de shell nem expõe segredos do Cofre Windows.

use crate::credential_vault::{load_lan_tls_pkcs8_b64, save_lan_tls_pkcs8_b64};
use crate::gadgets_compat::{current_local_date_and_time, current_unix_epoch_seconds};
use crate::operational_logging::{LogEvent, LogSeverity, OperationalLogger};
use crate::panel_widgets::PanelWidgetRequest;
use aws_lc_rs::digest::{digest, SHA256};
use aws_lc_rs::rand::{SecureRandom, SystemRandom};
use aws_lc_rs::signature::{EcdsaKeyPair, KeyPair, ECDSA_P256_SHA256_ASN1_SIGNING};
use base64::engine::general_purpose::STANDARD as BASE64_STANDARD;
use base64::Engine as _;
use rustls::pki_types::{CertificateDer, PrivateKeyDer, PrivatePkcs8KeyDer};
use rustls::{ServerConfig, ServerConnection, StreamOwned};
use serde_json::{json, Value};
use std::cell::Cell;
use std::collections::HashMap;
use std::io::{Read, Write};
use std::net::{IpAddr, Ipv4Addr, SocketAddr, TcpListener, TcpStream, UdpSocket};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Condvar, Mutex};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};
use tokibi_contracts::gadgets_hub::{
    GadgetsAudioControlCommandV1, GadgetsDeckCommandV1, GadgetsNotificationItemV1, GadgetsPointerInputV1,
    GadgetsWebhookServerStatusV1, GadgetsWebhookValueV1, GADGETS_HUB_CONTRACT_ID,
    GADGETS_HUB_SCHEMA_VERSION, GADGETS_WEBHOOK_MAX_BODY_BYTES,
};
use tokibi_contracts::weather::WeatherCityCandidate;
use tokibi_core::gadgets_hub::{
    build_sanitized_notification, build_sanitized_webhook_value, sanitize_plain_text,
    sanitize_webhook_key,
};
use zeroize::Zeroizing;

use crate::pc_audio::{stream as stream_pc_audio, Quality, Seat};

/// Limite rígido para cabeçalhos HTTP recebidos em uma conexão (`4 KiB`).
const MAX_HTTP_HEADER_BYTES: usize = 4_096;
/// Teto simultâneo de workers atendendo conexões HTTP/TLS de entrada.
const MAX_CONCURRENT_HTTP_WORKERS: usize = 32;
/// Máximo simultâneo de clientes em long-poll (`/api/state?sinceRev=`) ou SSE (`/api/stream`) para nunca exaurir o pool.
const MAX_CONCURRENT_WATCHERS: usize = 8;
/// Tempo máximo de espera de um long-poll `/api/state?sinceRev=` antes de devolver o snapshot atual (`4,5 s`).
const LONG_POLL_MAX_WAIT: Duration = Duration::from_millis(4_500);
/// Intervalo de keepalive para conexões SSE `/api/stream` ociosas (`10 s`).
const SSE_HEARTBEAT_INTERVAL: Duration = Duration::from_secs(10);
/// Limite de falhas de autenticação Bearer permitidas antes de aplicar bloqueio temporário por IP (`60s`).
const MAX_AUTH_FAILURES_PER_WINDOW: u32 = 10;
/// Janela de contagem e bloqueio temporário de falhas Bearer por endereço remoto.
const AUTH_RATE_WINDOW: Duration = Duration::from_secs(60);
/// Tempo máximo de espera de leitura/escrita por conexão HTTP/TLS.
const SOCKET_IO_TIMEOUT: Duration = Duration::from_secs(5);

/// Fronteira abstrata entre o servidor de rede HTTP/TLS e o motor `GadgetsHubRuntimeManager`.
///
/// Desacopla o protocolo de rede do estado Tauri e permite testes determinísticos com TLS e loopback reais.
pub(crate) trait WebhookCommandSink: Send + Sync + 'static {
    /// Retorna JSON sanitizado do estado atual visível (`/api/state` e `/api/health`) sem segredos.
    fn state_snapshot_json(&self) -> Result<Value, &'static str>;

    /// Imagem de um cartão em data URL (`GET /api/image/<id>`), quando `id` está em uso.
    fn card_image(&self, _id: &str) -> Option<String> {
        None
    }

    /// Registra ou atualiza uma chave empurrada já sanitizada via `POST /api/push/<key>`.
    fn apply_push(&self, item: GadgetsWebhookValueV1) -> Result<(), &'static str>;

    /// Remove uma chave específica (`Some(key)`) ou todos os valores push (`None`).
    fn delete_push(&self, key: Option<&str>) -> Result<bool, &'static str>;

    /// Adiciona notificação sanitizada na fila local via `POST /api/notify`.
    fn apply_notify(&self, item: GadgetsNotificationItemV1) -> Result<(), &'static str>;

    /// Alterna a página ativa do Hub para um ID configurado existente (`POST /api/goto/<page>`).
    fn apply_goto(&self, page_id: &str) -> Result<String, &'static str>;

    /// Registra um toque na tela do aparelho (`POST /api/touch`); `true` quando cancelou uma contagem.
    fn apply_touch(&self) -> Result<bool, &'static str> {
        Ok(false)
    }

    /// Trava ou destrava a página atual contra trocas automáticas (`POST /api/hold`).
    fn apply_page_hold(&self) -> Result<Option<i64>, &'static str> {
        Err("page_hold_unavailable")
    }

    /// Aciona de forma segura um atalho cadastrado apenas por `shortcut_id` (`POST /api/shortcut/<id>`), sem expor comandos locais.
    fn apply_shortcut(&self, shortcut_id: &str) -> Result<String, &'static str>;

    /// Solicita reavaliação imediata de regras e emissão de snapshot (`POST /api/refresh` / `/api/reload`).
    fn apply_refresh(&self, kind: &str) -> Result<(), &'static str>;

    /// Executa ação fechada de controle de mídia no sistema (`playpause`, `next`, `prev`, `seek`).
    fn apply_media_control(&self, _action: &str, _position_sec: Option<u32>) -> Result<bool, &'static str> {
        Err("media_control_unavailable")
    }

    /// Ajusta volume mestre ou mudo do Windows via WASAPI (`op` = `"mute"|"unmute"|"toggle"` ou `level` = `0..=100`).
    fn apply_volume_control(&self, _op: Option<&str>, _level: Option<u8>) -> Result<bool, &'static str> {
        Err("volume_control_unavailable")
    }

    /// Executa comando completo WASAPI tipado (`MasterVolume`, `MicMute`, `ChannelBalance`, `PushToTalk`, `ApplyAudioProfile`, `SetDucking`, `SetAppRouting`, etc.).
    fn apply_audio_control(&self, _cmd: GadgetsAudioControlCommandV1) -> Result<(), &'static str> {
        Err("audio_control_unavailable")
    }

    /// Ajusta brilho percentual (`0..=100`) de um monitor válido enumerado pela telemetria.
    fn apply_display_brightness(&self, _monitor_id: &str, _percent: u8) -> Result<(), &'static str> {
        Err("display_brightness_unavailable")
    }

    /// Alterna plano de energia Windows para um GUID válido previamente enumerado.
    fn apply_power_plan(&self, _plan_guid: &str) -> Result<(), &'static str> {
        Err("power_plan_unavailable")
    }

    /// Executa comando fechado do Control Deck Onda 2 (`DesktopAction`, `WindowLayout`, `Presentation`, `SoundCue`, etc.).
    fn apply_deck_command(&self, _cmd: GadgetsDeckCommandV1) -> Result<String, &'static str> {
        Err("deck_command_unavailable")
    }

    /// Move o cursor e aciona os botões pelo cartão Trackpad, se ele estiver salvo e autorizado.
    fn apply_pointer(&self, _input: &GadgetsPointerInputV1) -> Result<(), &'static str> {
        Err("pointer_unsupported")
    }

    /// Formato do som enviado ao cartão `_widget_id`, quando ele pode ouvir este PC (`GET /api/listen`).
    fn listen_quality(&self, _widget_id: &str) -> Result<Quality, &'static str> {
        Err("listen_unsupported")
    }

    /// Avisa as telas que um aparelho começou ou parou de ouvir.
    fn listeners_changed(&self) {}

    /// Aplica `_request` somente sobre um cartão publicado por um adaptador que tenha estado do Painel.
    fn apply_panel_widget(&self, _request: PanelWidgetRequest) -> Result<(), &'static str> {
        Err("panel_widgets_unavailable")
    }

    /// Dispara reação `"cast"` + toast sincronizado ao tocar no Companion entre Mobile e Preview Desktop.
    fn apply_companion_interact(&self) -> Result<(), &'static str> {
        Err("companion_interact_unavailable")
    }

    /// Alterna ou define pausa global das regras automáticas por `1 hora` (`paused = None` inverte estado atual).
    fn apply_rules_pause(&self, _paused: Option<bool>) -> Result<Option<i64>, &'static str> {
        Err("rules_pause_unavailable")
    }

    /// Dispara atualização forçada da previsão do tempo Open-Meteo a partir do Hub/Mobile.
    fn apply_weather_refresh(&self) -> Result<(), &'static str> {
        Err("weather_unavailable")
    }

    /// Consulta candidatos válidos de cidades no geocoding Open-Meteo mantendo rede isolada no backend.
    fn apply_weather_search(&self, _query: &str) -> Result<Value, &'static str> {
        Err("weather_unavailable")
    }

    /// Alterna localização da previsão do tempo entre `"auto"` e cidade manual validada.
    fn apply_weather_select(
        &self,
        _mode: &str,
        _city: Option<WeatherCityCandidate>,
    ) -> Result<(), &'static str> {
        Err("weather_unavailable")
    }

    /// Verifica token Bearer recebido em tempo constante contra o Cofre de Credenciais.
    fn verify_bearer_token(&self, candidate: &str) -> Result<bool, &'static str>;

    /// Verifica token efêmero local enviado via cabeçalho `X-Tokibi-Hook-Token` pelo relé `--agent-hook`.
    fn verify_ai_hook_token(&self, _candidate: &str) -> bool {
        false
    }

    /// Incorpora evento de sessão/status-line sanitizado entregue pelo relé `--agent-hook` em `127.0.0.1`.
    fn apply_ai_hook_event(&self, _raw_body: &[u8]) -> Result<(), &'static str> {
        Err("ai_hook_unavailable")
    }

    /// Registra um pedido de permissão do agente e **bloqueia** até o deck decidir (ou o prazo acabar).
    ///
    /// Devolve `{"ok":true,"decision":"allow"|"deny"|"none"}`; `none` significa "sem decisão" e faz o CLI
    /// seguir para o diálogo normal. Só é chamado por `--agent-hook` via loopback autenticado.
    fn apply_ai_permission_request(
        &self,
        _raw_body: &[u8],
        _peer_gone: &dyn Fn() -> bool,
    ) -> Result<Value, &'static str> {
        Err("ai_permission_unavailable")
    }

    /// Solicita atualização imediata da telemetria local/CLI de Cotas de IA e GitHub.
    fn apply_ai_refresh(&self) -> Result<(), &'static str> {
        Err("ai_refresh_unavailable")
    }

    /// Notifica resumo sanitizado da última rota atendida para telemetria local de UI (`accepted = true` em 2xx).
    fn on_status_changed(&self, accepted: bool) {
        let _ = accepted;
    }
}

/// Parâmetros desejados pelo motor para reconciliar listeners loopback e LAN TLS.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct WebhookListenerTarget {
    /// Porta do servidor HTTP local `127.0.0.1` (`1024..=65534` em produção, ou `0` em testes isolados).
    pub loopback_port: u16,
    /// Habilita listener secundário HTTPS TLS para a rede local (`0.0.0.0:<lan_port>`).
    pub lan_enabled: bool,
    /// Porta explicitamente associada ao listener HTTPS TLS LAN (`loopback_port + 1` no runtime padrão).
    pub lan_port: u16,
    /// Define se a chave ECDSA P-256 gerada para TLS LAN é persistida no Cofre Windows (`false` em testes isolados).
    pub persist_tls_key_in_vault: bool,
}

/// Material TLS autoassinado ECDSA P-256 gerado ou restaurado a partir do Cofre Windows.
struct LanTlsMaterial {
    /// Configuração pronta do servidor `rustls` utilizando exclusivamente `aws-lc-rs`.
    server_config: Arc<ServerConfig>,
    /// Impressão digital SHA-256 formatada (`AA:BB:...`) do certificado foliar para conferência na UI.
    fingerprint_sha256: String,
    /// IPv4 privado ativo incorporado ao SubjectAltName do certificado no momento da geração.
    bound_lan_ip: String,
}

/// Estado individual de um listener ativo (loopback HTTP ou LAN HTTPS TLS) para encerramento limpo.
struct ActiveListenerSlot {
    /// Porta realmente associada pelo sistema operacional (suporta `0` em testes).
    port: u16,
    /// Porta de configuração esperada para detectar alterações reais na reconfiguração.
    configured_port: u16,
    /// Endereço usado para acordar `accept()` com segurança durante parada/troca de porta.
    wake_ip: IpAddr,
    /// Bandeira atômica observada pela thread aceitadora para encerrar sem erro.
    stop_flag: Arc<AtomicBool>,
    /// Handle da thread responsável pelo loop `TcpListener::accept()`.
    join: Option<JoinHandle<()>>,
}

impl ActiveListenerSlot {
    /// Solicita término limpo da thread aceitadora acordando a chamada bloqueante `accept()`.
    fn stop_and_join(&mut self) {
        self.stop_flag.store(true, Ordering::SeqCst);
        let wake_addr = SocketAddr::new(self.wake_ip, self.port);
        let _ = TcpStream::connect_timeout(&wake_addr, Duration::from_millis(150));
        if let Some(handle) = self.join.take() {
            let _ = handle.join();
        }
    }
}

/// Registro simples de limitação de taxa para tentativas inválidas de autenticação Bearer por IP.
struct RateLimitState {
    failures: HashMap<IpAddr, (u32, Instant)>,
}

impl RateLimitState {
    fn new() -> Self {
        Self {
            failures: HashMap::new(),
        }
    }

    /// Retorna `true` se o endereço atingiu o teto na janela corrente devendo receber HTTP `429`.
    fn is_blocked(&mut self, ip: IpAddr, now: Instant) -> bool {
        self.prune(now);
        self.failures
            .get(&ip)
            .is_some_and(|(count, _)| *count >= MAX_AUTH_FAILURES_PER_WINDOW)
    }

    /// Incrementa falhas consecutivas de autenticação para o endereço remoto.
    fn record_failure(&mut self, ip: IpAddr, now: Instant) {
        self.prune(now);
        if self.failures.len() >= 128 && !self.failures.contains_key(&ip) {
            self.failures.clear();
        }
        let entry = self.failures.entry(ip).or_insert((0, now));
        if now.duration_since(entry.1) >= AUTH_RATE_WINDOW {
            *entry = (1, now);
        } else {
            entry.0 = entry.0.saturating_add(1);
        }
    }

    /// Limpa histórico ao confirmar uma requisição autenticada legítima.
    fn clear_ip(&mut self, ip: IpAddr) {
        self.failures.remove(&ip);
    }

    /// Remove entradas cuja janela de bloqueio expirou.
    fn prune(&mut self, now: Instant) {
        self.failures
            .retain(|_, (_, first_seen)| now.duration_since(*first_seen) < AUTH_RATE_WINDOW);
    }
}

/// Ticket efêmero de uso único (`120 s`) mantido exclusivamente em RAM para pareamento por QR Code LAN.
struct PairingTicketEntry {
    code: Zeroizing<String>,
    expires_at: Instant,
}

/// Estado em memória dos tickets QR efêmeros e sessões móveis escopadas (`tkb_mob_*`), nunca gravado em disco.
struct MobileAuthState {
    tickets: Vec<PairingTicketEntry>,
    sessions: Vec<Zeroizing<String>>,
}

impl MobileAuthState {
    fn new() -> Self {
        Self {
            tickets: Vec::new(),
            sessions: Vec::new(),
        }
    }
}

/// Coordena ciclo de vida das threads de escuta HTTP/TLS e mantém estado observável seguro.
pub(crate) struct WebhookServerHandle {
    /// Estado atômico consultado pelo snapshot da UI sem jamais conter segredos ou chaves privadas.
    status: Arc<Mutex<GadgetsWebhookServerStatusV1>>,
    /// Canal de proteção contra rajadas de erro de autenticação em LAN.
    rate_limiter: Arc<Mutex<RateLimitState>>,
    /// Tickets temporários de QR Code (`120s`) e tokens de sessão móvel escopada mantidos só em RAM.
    mobile_auth: Mutex<MobileAuthState>,
    /// Contador compartilhado de threads trabalhadoras ativas para limitar uso de memória/soquetes.
    active_workers: Arc<AtomicUsize>,
    /// Contador específico para conexões em espera (`sinceRev` long-poll e `/api/stream` SSE).
    active_watchers: Arc<AtomicUsize>,
    /// Sinal monotônico de revisão e variável condicional que acorda clientes instantaneamente em qualquer evento.
    state_signal: Arc<(Mutex<u64>, Condvar)>,
    /// Bandeira atômica de encerramento do servidor para acordar imediatamente SSE e long-polls.
    shutdown_flag: Arc<AtomicBool>,
    /// Slot ativo do listener loopback (`127.0.0.1`).
    loopback_slot: Mutex<Option<ActiveListenerSlot>>,
    /// Slot ativo opcional do listener HTTPS LAN (`0.0.0.0`).
    lan_slot: Mutex<Option<ActiveListenerSlot>>,
    /// Cache em memória do par certificado/configuração TLS reutilizado ao religar LAN na mesma seção.
    tls_cache: Mutex<Option<LanTlsMaterial>>,
    /// Callback de execução sincronizada no motor Core / Tauri.
    sink: Arc<dyn WebhookCommandSink>,
    /// Logger operacional estruturado para registrar binds, paradas e rejeições seguras.
    diagnostics: OperationalLogger,
}

impl WebhookServerHandle {
    /// Inicializa o controlador e já aplica os listeners configurados inicialmente em segundo plano.
    ///
    /// # Parâmetros
    /// - `initial`: portas iniciais e flag `lan_enabled` vindas da configuração persistida (entrada).
    /// - `sink`: implementação thread-safe ligada ao motor do Hub (entrada).
    /// - `diagnostics`: logger operacional compartilhado da aplicação (entrada).
    pub(crate) fn start(
        initial: WebhookListenerTarget,
        sink: Arc<dyn WebhookCommandSink>,
        diagnostics: OperationalLogger,
    ) -> Arc<Self> {
        let lan_ip = detect_primary_lan_ipv4();
        let status = Arc::new(Mutex::new(GadgetsWebhookServerStatusV1 {
            loopback_active: false,
            loopback_port: initial.loopback_port,
            loopback_error: None,
            lan_enabled: initial.lan_enabled,
            lan_active: false,
            lan_port: initial.lan_port,
            lan_host_ip: lan_ip,
            lan_cert_fingerprint: String::new(),
            lan_error: None,
            active_page_id: "home".to_owned(),
            requests_accepted: 0,
            requests_rejected: 0,
            last_event_label: String::new(),
        }));
        let handle = Arc::new(Self {
            status,
            rate_limiter: Arc::new(Mutex::new(RateLimitState::new())),
            mobile_auth: Mutex::new(MobileAuthState::new()),
            active_workers: Arc::new(AtomicUsize::new(0)),
            active_watchers: Arc::new(AtomicUsize::new(0)),
            state_signal: Arc::new((Mutex::new(1), Condvar::new())),
            shutdown_flag: Arc::new(AtomicBool::new(false)),
            loopback_slot: Mutex::new(None),
            lan_slot: Mutex::new(None),
            tls_cache: Mutex::new(None),
            sink,
            diagnostics,
        });
        handle.reconfigure(initial);
        handle
    }

    /// Gera um ticket aleatório CSPRNG válido por `120 s` (uso único) para login direto no celular via QR Code.
    pub(crate) fn issue_qr_pairing_ticket(
        &self,
    ) -> Result<(String, String, String, u16), &'static str> {
        let snap = self.current_status();
        if !snap.lan_active || snap.lan_port == 0 {
            return Err("lan_https_not_active");
        }
        let code = generate_ephemeral_hex_token("tkb_pair_")?;
        let now = Instant::now();
        let mut auth = match self.mobile_auth.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        auth.tickets.retain(|t| t.expires_at > now);
        if auth.tickets.len() >= 4 {
            auth.tickets.remove(0);
        }
        auth.tickets.push(PairingTicketEntry {
            code: Zeroizing::new(code.clone()),
            expires_at: now + Duration::from_secs(120),
        });
        Ok((
            code,
            snap.lan_host_ip,
            snap.lan_cert_fingerprint,
            snap.lan_port,
        ))
    }

    /// Revoga imediatamente todos os tickets pendentes e sessões móveis escopadas mantidos em memória.
    pub(crate) fn revoke_mobile_sessions(&self) {
        let mut auth = match self.mobile_auth.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        auth.tickets.clear();
        auth.sessions.clear();
    }

    /// Consome exatamente uma vez um ticket QR válido e emite token escopado `tkb_mob_*` para o app móvel.
    fn consume_pairing_and_mint_session(&self, candidate_code: &str) -> Option<String> {
        let clean = candidate_code.trim();
        if clean.is_empty() || clean.len() > 128 {
            return None;
        }
        let now = Instant::now();
        let mut auth = match self.mobile_auth.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        auth.tickets.retain(|t| t.expires_at > now);
        let mut matched_idx = None;
        // Percorre os slots ativos em tempo constante sobre cada candidato sem vazar o conteúdo fora da RAM.
        for (idx, entry) in auth.tickets.iter().enumerate() {
            if crate::credential_vault::constant_time_token_eq(clean, entry.code.as_str()) {
                matched_idx = Some(idx);
            }
        }
        let idx = matched_idx?;
        auth.tickets.swap_remove(idx);
        let session_token = generate_ephemeral_hex_token("tkb_mob_").ok()?;
        if auth.sessions.len() >= 16 {
            auth.sessions.remove(0);
        }
        auth.sessions.push(Zeroizing::new(session_token.clone()));
        Some(session_token)
    }

    /// Valida token escopado `tkb_mob_*` apenas para rotas seguras de controle da UI móvel.
    fn verify_mobile_session_token(&self, candidate: &str, path: &str) -> bool {
        if !is_allowed_mobile_session_route(path) {
            return false;
        }
        let auth = match self.mobile_auth.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        let mut matched = false;
        for sess in &auth.sessions {
            if crate::credential_vault::constant_time_token_eq(candidate, sess.as_str()) {
                matched = true;
            }
        }
        matched
    }

    /// Retorna cópia atual do estado de rede e métricas de requisição sem dados sensíveis.
    pub(crate) fn current_status(&self) -> GadgetsWebhookServerStatusV1 {
        let mut snap = match self.status.lock() {
            Ok(g) => g.clone(),
            Err(p) => p.into_inner().clone(),
        };
        if snap.lan_host_ip.is_empty() {
            snap.lan_host_ip = detect_primary_lan_ipv4();
        }
        snap
    }

    /// Reconcilia os listeners loopback e LAN HTTPS de acordo com a configuração atual do usuário.
    ///
    /// Alterar portas ou desligar o acesso LAN encerra o socket anterior imediatamente antes do novo bind.
    ///
    /// # Parâmetros
    /// - `target`: portas alvo e sinalizador `lan_enabled` (entrada).
    pub(crate) fn reconfigure(self: &Arc<Self>, target: WebhookListenerTarget) {
        let lan_ip = detect_primary_lan_ipv4();
        let op_id = OperationalLogger::new_operation_id();

        // 1. Reconcilia listener loopback (`127.0.0.1`).
        {
            let mut loop_guard = match self.loopback_slot.lock() {
                Ok(g) => g,
                Err(p) => p.into_inner(),
            };
            let need_rebind = loop_guard
                .as_ref()
                .is_none_or(|slot| slot.configured_port != target.loopback_port);
            if need_rebind {
                if let Some(mut old) = loop_guard.take() {
                    old.stop_and_join();
                }
                match self.spawn_listener(IpAddr::V4(Ipv4Addr::LOCALHOST), target.loopback_port, None)
                {
                    Ok(slot) => {
                        let actual_port = slot.port;
                        *loop_guard = Some(slot);
                        if let Ok(mut st) = self.status.lock() {
                            st.loopback_active = true;
                            st.loopback_port = actual_port;
                            st.loopback_error = None;
                        }
                        let _ = self.diagnostics.record(LogEvent {
                            component: "gadgets_webhook_server",
                            event: "gadgets_hub.webhook_server.loopback_bound",
                            severity: LogSeverity::Info,
                            operation_id: &op_id,
                            stage: "listen",
                            outcome: "succeeded",
                            error_code: None,
                            provider_id: None,
                            platform_code: None,
                            duration_ms: None,
                        });
                    }
                    Err(code) => {
                        if let Ok(mut st) = self.status.lock() {
                            st.loopback_active = false;
                            st.loopback_port = target.loopback_port;
                            st.loopback_error = Some(code.to_owned());
                        }
                        let _ = self.diagnostics.record(LogEvent {
                            component: "gadgets_webhook_server",
                            event: "gadgets_hub.webhook_server.loopback_bound",
                            severity: LogSeverity::Warn,
                            operation_id: &op_id,
                            stage: "listen",
                            outcome: "failed",
                            error_code: Some(code),
                            provider_id: None,
                            platform_code: None,
                            duration_ms: None,
                        });
                    }
                }
            }
        }

        // 2. Reconcilia listener HTTPS TLS LAN (`0.0.0.0:<lan_port>`) conforme opt-in explícito.
        {
            let mut lan_guard = match self.lan_slot.lock() {
                Ok(g) => g,
                Err(p) => p.into_inner(),
            };
            if !target.lan_enabled {
                self.revoke_mobile_sessions();
                if let Some(mut old) = lan_guard.take() {
                    old.stop_and_join();
                    let _ = self.diagnostics.record(LogEvent {
                        component: "gadgets_webhook_server",
                        event: "gadgets_hub.webhook_server.lan_stopped",
                        severity: LogSeverity::Info,
                        operation_id: &op_id,
                        stage: "shutdown",
                        outcome: "succeeded",
                        error_code: None,
                        provider_id: None,
                        platform_code: None,
                        duration_ms: None,
                    });
                }
                if let Ok(mut st) = self.status.lock() {
                    st.lan_enabled = false;
                    st.lan_active = false;
                    st.lan_port = target.lan_port;
                    st.lan_host_ip = lan_ip.clone();
                    st.lan_error = None;
                }
            } else {
                let need_rebind = lan_guard
                    .as_ref()
                    .is_none_or(|slot| slot.configured_port != target.lan_port);
                if need_rebind {
                    if let Some(mut old) = lan_guard.take() {
                        old.stop_and_join();
                    }
                    match self.ensure_lan_tls_material(&lan_ip, target.persist_tls_key_in_vault) {
                        Ok((tls_cfg, fingerprint)) => {
                            let bind_ip = if target.lan_port == 0 {
                                IpAddr::V4(Ipv4Addr::LOCALHOST)
                            } else {
                                IpAddr::V4(Ipv4Addr::UNSPECIFIED)
                            };
                            match self.spawn_listener(bind_ip, target.lan_port, Some(tls_cfg)) {
                                Ok(slot) => {
                                    let actual_port = slot.port;
                                    *lan_guard = Some(slot);
                                    if let Ok(mut st) = self.status.lock() {
                                        st.lan_enabled = true;
                                        st.lan_active = true;
                                        st.lan_port = actual_port;
                                        st.lan_host_ip = lan_ip;
                                        st.lan_cert_fingerprint = fingerprint;
                                        st.lan_error = None;
                                    }
                                    let _ = self.diagnostics.record(LogEvent {
                                        component: "gadgets_webhook_server",
                                        event: "gadgets_hub.webhook_server.lan_bound",
                                        severity: LogSeverity::Info,
                                        operation_id: &op_id,
                                        stage: "listen",
                                        outcome: "succeeded",
                                        error_code: None,
                                        provider_id: None,
                                        platform_code: None,
                                        duration_ms: None,
                                    });
                                }
                                Err(code) => {
                                    if let Ok(mut st) = self.status.lock() {
                                        st.lan_enabled = true;
                                        st.lan_active = false;
                                        st.lan_port = target.lan_port;
                                        st.lan_host_ip = lan_ip;
                                        st.lan_error = Some(code.to_owned());
                                    }
                                    let _ = self.diagnostics.record(LogEvent {
                                        component: "gadgets_webhook_server",
                                        event: "gadgets_hub.webhook_server.lan_bound",
                                        severity: LogSeverity::Warn,
                                        operation_id: &op_id,
                                        stage: "listen",
                                        outcome: "failed",
                                        error_code: Some(code),
                                        provider_id: None,
                                        platform_code: None,
                                        duration_ms: None,
                                    });
                                }
                            }
                        }
                        Err(code) => {
                            if let Ok(mut st) = self.status.lock() {
                                st.lan_enabled = true;
                                st.lan_active = false;
                                st.lan_port = target.lan_port;
                                st.lan_host_ip = lan_ip;
                                st.lan_error = Some(code.to_owned());
                            }
                        }
                    }
                }
            }
        }
    }

    /// Incrementa revisão global de estado e acorda imediatamente clientes Mobile em long-poll (`/api/state?sinceRev=`) ou SSE (`/api/stream`).
    pub(crate) fn notify_state_changed(&self) -> u64 {
        let mut guard = match self.state_signal.0.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        *guard = guard.saturating_add(1);
        let rev = *guard;
        self.state_signal.1.notify_all();
        rev
    }

    /// Consulta a revisão monotônica atual de eventos sincronizados sem bloquear o chamador.
    pub(crate) fn current_state_revision(&self) -> u64 {
        let guard = match self.state_signal.0.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        *guard
    }

    /// Encerra ambas as threads aceitadoras imediatamente durante o desligamento da aplicação.
    pub(crate) fn shutdown(&self) {
        self.shutdown_flag.store(true, Ordering::SeqCst);
        self.state_signal.1.notify_all();
        if let Ok(mut guard) = self.loopback_slot.lock() {
            if let Some(mut slot) = guard.take() {
                slot.stop_and_join();
            }
        }
        if let Ok(mut guard) = self.lan_slot.lock() {
            if let Some(mut slot) = guard.take() {
                slot.stop_and_join();
            }
        }
    }

    /// Obtém ou cria certificado ECDSA P-256 X.509 autoassinado e configuração `rustls::ServerConfig`.
    fn ensure_lan_tls_material(
        &self,
        lan_ip: &str,
        persist_tls_key_in_vault: bool,
    ) -> Result<(Arc<ServerConfig>, String), &'static str> {
        let mut cache = match self.tls_cache.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        if let Some(existing) = cache.as_ref() {
            if existing.bound_lan_ip == lan_ip {
                return Ok((
                    Arc::clone(&existing.server_config),
                    existing.fingerprint_sha256.clone(),
                ));
            }
        }

        let created = build_self_signed_lan_tls(lan_ip, persist_tls_key_in_vault)?;
        let res = (
            Arc::clone(&created.server_config),
            created.fingerprint_sha256.clone(),
        );
        *cache = Some(created);
        Ok(res)
    }

    /// Abre o socket TCP desejado e inicia a thread dedicada que despacha cada conexão recebida.
    fn spawn_listener(
        self: &Arc<Self>,
        bind_ip: IpAddr,
        configured_port: u16,
        tls_config: Option<Arc<ServerConfig>>,
    ) -> Result<ActiveListenerSlot, &'static str> {
        let listener = TcpListener::bind(SocketAddr::new(bind_ip, configured_port))
            .map_err(|_| "webhook_port_bind_failed")?;
        let local_port = listener
            .local_addr()
            .map(|a| a.port())
            .map_err(|_| "webhook_local_addr_failed")?;
        let stop_flag = Arc::new(AtomicBool::new(false));
        let stop_for_thread = Arc::clone(&stop_flag);
        let me = Arc::clone(self);
        let is_tls = tls_config.is_some();

        let join = thread::Builder::new()
            .name(if is_tls {
                "tokibi-webhook-tls".to_owned()
            } else {
                "tokibi-webhook-loop".to_owned()
            })
            .spawn(move || {
                // Aceita novas conexões TCP até que `stop_flag` sinalize encerramento ou troca de porta.
                while !stop_for_thread.load(Ordering::SeqCst) {
                    let accepted = match listener.accept() {
                        Ok(pair) => pair,
                        Err(_) => {
                            if stop_for_thread.load(Ordering::SeqCst) {
                                break;
                            }
                            thread::sleep(Duration::from_millis(25));
                            continue;
                        }
                    };
                    if stop_for_thread.load(Ordering::SeqCst) {
                        break;
                    }
                    let (stream, peer) = accepted;
                    if me.active_workers.load(Ordering::SeqCst) >= MAX_CONCURRENT_HTTP_WORKERS {
                        let _ = send_plain_http_busy(stream);
                        continue;
                    }
                    me.active_workers.fetch_add(1, Ordering::SeqCst);
                    let worker_self = Arc::clone(&me);
                    let worker_tls = tls_config.clone();
                    let _ = thread::Builder::new()
                        .name("tokibi-webhook-req".to_owned())
                        .spawn(move || {
                            worker_self.handle_connection(stream, peer.ip(), worker_tls);
                            worker_self.active_workers.fetch_sub(1, Ordering::SeqCst);
                        });
                }
            })
            .map_err(|_| "webhook_thread_spawn_failed")?;

        Ok(ActiveListenerSlot {
            port: local_port,
            configured_port,
            wake_ip: IpAddr::V4(Ipv4Addr::LOCALHOST),
            stop_flag,
            join: Some(join),
        })
    }

    /// Executa leitura/autenticação/roteamento sobre TCP puro (loopback) ou `rustls` (HTTPS LAN).
    ///
    /// Só `POST /api/pointer` mantém a conexão aberta. O trackpad manda dezenas de pedidos por segundo, e um
    /// novo aperto de mão TLS em cada um atrasaria o cursor. Cada pedido repete todas as conferências.
    fn handle_connection(
        &self,
        stream: TcpStream,
        peer_ip: IpAddr,
        tls_config: Option<Arc<ServerConfig>>,
    ) {
        let _ = stream.set_read_timeout(Some(SOCKET_IO_TIMEOUT));
        let _ = stream.set_write_timeout(Some(SOCKET_IO_TIMEOUT));
        // Cabeçalho e corpo saem em escritas separadas; sem isto, a segunda espera a confirmação da primeira.
        let _ = stream.set_nodelay(true);
        let keep_open = Cell::new(false);

        if let Some(cfg) = tls_config {
            let Ok(conn) = ServerConnection::new(cfg) else {
                self.record_outcome(false, "TLS erro de sessão", "webhook_tls_init_failed");
                return;
            };
            let mut tls_stream = StreamOwned::new(conn, stream);
            self.process_http_io(&mut tls_stream, peer_ip, true, None, &keep_open);
            while keep_open.get() {
                self.process_http_io(&mut tls_stream, peer_ip, true, None, &keep_open);
            }
            tls_stream.conn.send_close_notify();
            let _ = tls_stream.flush();
        } else {
            // Segundo handle do mesmo socket, só para detectar fechamento pelo cliente durante esperas longas.
            let probe = stream.try_clone().ok();
            let mut tcp = stream;
            self.process_http_io(&mut tcp, peer_ip, false, probe.as_ref(), &keep_open);
            while keep_open.get() {
                self.process_http_io(&mut tcp, peer_ip, false, probe.as_ref(), &keep_open);
            }
        }
    }

    /// Processa uma única requisição HTTP/1.1 dentro do stream já autenticado por transporte.
    ///
    /// # Parâmetros
    /// - `keep_open`: entra ligado quando a conexão já atendeu um pedido e sai ligado se deve esperar outro.
    fn process_http_io<RW: Read + Write>(
        &self,
        io: &mut RW,
        peer_ip: IpAddr,
        is_lan_tls: bool,
        peer: Option<&TcpStream>,
        keep_open: &Cell<bool>,
    ) {
        let reused = keep_open.replace(false);
        let req = match read_bounded_http_request(io) {
            Ok(parsed) => parsed,
            Err((status_code, reason, err_code)) => {
                // Uma conexão reaproveitada termina por inatividade, o que não é uma falha.
                if err_code == "http_empty_probe" || (reused && err_code == "http_read_failed") {
                    return;
                }
                self.record_outcome(false, reason, err_code);
                let _ = write_json_response(
                    io,
                    status_code,
                    reason,
                    &json!({ "ok": false, "error": err_code }),
                    None,
                    None,
                );
                return;
            }
        };

        let origin_hdr = req.headers.get("origin").map(String::as_str);
        let host_hdr = req.headers.get("host").map(String::as_str);
        let allowed_cors = resolve_allowed_cors_origin(origin_hdr, host_hdr, is_lan_tls);

        // Bloqueia ataques CSRF originados de navegadores externos e DNS rebinding contra o socket localhost.
        if !is_lan_tls {
            if let Some(host) = host_hdr {
                if !is_allowed_loopback_host(host) {
                    self.record_outcome(false, "Host inválido em loopback", "invalid_host_header");
                    let _ = write_json_response(
                        io,
                        403,
                        "Forbidden",
                        &json!({ "ok": false, "error": "invalid_host_header" }),
                        None,
                        None,
                    );
                    return;
                }
            }
            if origin_hdr.is_some() && allowed_cors.is_none() {
                self.record_outcome(false, "Origem bloqueada (CSRF)", "forbidden_origin");
                let _ = write_json_response(
                    io,
                    403,
                    "Forbidden",
                    &json!({ "ok": false, "error": "forbidden_origin" }),
                    None,
                    None,
                );
                return;
            }
            if req
                .headers
                .get("sec-fetch-site")
                .is_some_and(|v| v.trim().eq_ignore_ascii_case("cross-site"))
                && !is_trusted_companion_origin(origin_hdr)
            {
                self.record_outcome(false, "Cross-site bloqueado (CSRF)", "forbidden_origin");
                let _ = write_json_response(
                    io,
                    403,
                    "Forbidden",
                    &json!({ "ok": false, "error": "forbidden_origin" }),
                    None,
                    None,
                );
                return;
            }
        }

        // Responde preflight CORS OPTIONS apenas para origens autorizadas antes do gate Bearer.
        if req.method == "OPTIONS" {
            let _ = write_cors_preflight_response(io, allowed_cors.as_deref());
            return;
        }

        let is_public_companion_asset =
            req.method == "GET" && lookup_mobile_static_asset(req.path.as_str()).is_some();

        if is_lan_tls && !is_public_companion_asset {
            let blocked = match self.rate_limiter.lock() {
                Ok(mut rl) => rl.is_blocked(peer_ip, Instant::now()),
                Err(p) => p.into_inner().is_blocked(peer_ip, Instant::now()),
            };
            if blocked {
                self.record_outcome(false, "LAN bloqueado temporariamente (429)", "rate_limited");
                let _ = write_json_response(
                    io,
                    429,
                    "Too Many Requests",
                    &json!({ "ok": false, "error": "rate_limited" }),
                    None,
                    allowed_cors.as_deref(),
                );
                return;
            }
        }

        if req.method == "POST" && req.path == "/api/pair" {
            let candidate_code = serde_json::from_slice::<Value>(&req.body)
                .ok()
                .and_then(|v| v.get("code").and_then(Value::as_str).map(str::to_owned))
                .unwrap_or_default();
            if let Some(session_token) = self.consume_pairing_and_mint_session(&candidate_code) {
                if is_lan_tls {
                    let mut rl = match self.rate_limiter.lock() {
                        Ok(g) => g,
                        Err(p) => p.into_inner(),
                    };
                    rl.clear_ip(peer_ip);
                }
                self.record_outcome(true, "POST /api/pair", "");
                let _ = write_json_response(
                    io,
                    200,
                    "OK",
                    &json!({ "ok": true, "sessionToken": session_token }),
                    None,
                    allowed_cors.as_deref(),
                );
            } else {
                if is_lan_tls {
                    let mut rl = match self.rate_limiter.lock() {
                        Ok(g) => g,
                        Err(p) => p.into_inner(),
                    };
                    rl.record_failure(peer_ip, Instant::now());
                }
                self.record_outcome(false, "Código QR de pareamento inválido ou expirado", "unauthorized");
                let _ = write_json_response(
                    io,
                    401,
                    "Unauthorized",
                    &json!({ "ok": false, "error": "invalid_or_expired_pair_code" }),
                    None,
                    allowed_cors.as_deref(),
                );
            }
            return;
        }

        // Canal local restrito a `127.0.0.1` sem `Origin` de navegador para eventos sanitizados do `--agent-hook`.
        if req.method == "POST" && req.path == "/api/ai/hook" {
            if is_lan_tls || origin_hdr.is_some() {
                self.record_outcome(false, "Canal /api/ai/hook bloqueado fora de CLI loopback", "forbidden");
                let _ = write_json_response(
                    io,
                    403,
                    "Forbidden",
                    &json!({ "ok": false, "error": "ai_hook_loopback_only" }),
                    None,
                    None,
                );
                return;
            }
            let hook_tok = req
                .headers
                .get("x-tokibi-hook-token")
                .map(String::as_str)
                .unwrap_or("");
            if !self.sink.verify_ai_hook_token(hook_tok) {
                self.record_outcome(false, "Token inválido em /api/ai/hook (401)", "unauthorized");
                let _ = write_json_response(
                    io,
                    401,
                    "Unauthorized",
                    &json!({ "ok": false, "error": "unauthorized" }),
                    None,
                    None,
                );
                return;
            }
            match self.sink.apply_ai_hook_event(&req.body) {
                Ok(()) => {
                    self.notify_state_changed();
                    self.record_outcome(true, "POST /api/ai/hook", "");
                    let _ = write_json_response(io, 200, "OK", &json!({ "ok": true }), None, None);
                }
                Err(code) => {
                    self.record_outcome(false, "Payload inválido em /api/ai/hook", code);
                    let _ = write_json_response(
                        io,
                        400,
                        "Bad Request",
                        &json!({ "ok": false, "error": code }),
                        None,
                        None,
                    );
                }
            }
            return;
        }

        // Pedido de permissão do agente: mesmo canal restrito do `--agent-hook`, porém bloqueante até a decisão do deck.
        if req.method == "POST" && req.path == "/api/ai/permission" {
            if is_lan_tls || origin_hdr.is_some() {
                self.record_outcome(false, "Canal /api/ai/permission bloqueado fora de CLI loopback", "forbidden");
                let _ = write_json_response(
                    io,
                    403,
                    "Forbidden",
                    &json!({ "ok": false, "error": "ai_permission_loopback_only" }),
                    None,
                    None,
                );
                return;
            }
            let hook_tok = req
                .headers
                .get("x-tokibi-hook-token")
                .map(String::as_str)
                .unwrap_or("");
            if !self.sink.verify_ai_hook_token(hook_tok) {
                self.record_outcome(false, "Token inválido em /api/ai/permission (401)", "unauthorized");
                let _ = write_json_response(
                    io,
                    401,
                    "Unauthorized",
                    &json!({ "ok": false, "error": "unauthorized" }),
                    None,
                    None,
                );
                return;
            }
            // Se o CLI encerrar o processo do hook (usuário respondeu no terminal), o socket fecha: é o sinal
            // para avisar o deck. Em TLS (LAN) a rota já é recusada acima, então só o TCP puro chega aqui.
            let peer_gone = || peer.is_some_and(tcp_peer_closed);
            match self.sink.apply_ai_permission_request(&req.body, &peer_gone) {
                Ok(payload) => {
                    self.notify_state_changed();
                    self.record_outcome(true, "POST /api/ai/permission", "");
                    let _ = write_json_response(io, 200, "OK", &payload, None, None);
                }
                Err(code) => {
                    self.record_outcome(false, "Payload inválido em /api/ai/permission", code);
                    let _ = write_json_response(
                        io,
                        400,
                        "Bad Request",
                        &json!({ "ok": false, "error": code }),
                        None,
                        None,
                    );
                }
            }
            return;
        }

        // Autenticação Bearer obrigatória em toda rota /api/* sobre LAN HTTPS (em USB loopback 127.0.0.1 não exige chave nem bloqueia por token antigo).
        let candidate_token = extract_bearer_or_query_token(&req, is_lan_tls);
        if !is_public_companion_asset && is_lan_tls {
            let auth_ok = candidate_token.as_deref().is_some_and(|tok| {
                self.sink.verify_bearer_token(tok).unwrap_or(false)
                    || self.verify_mobile_session_token(tok, req.path.as_str())
            });
            if !auth_ok {
                if is_lan_tls {
                    let mut rl = match self.rate_limiter.lock() {
                        Ok(g) => g,
                        Err(p) => p.into_inner(),
                    };
                    rl.record_failure(peer_ip, Instant::now());
                }
                self.record_outcome(false, "Falha de autenticação Bearer (401)", "unauthorized");
                let _ = write_json_response(
                    io,
                    401,
                    "Unauthorized",
                    &json!({ "ok": false, "error": "unauthorized" }),
                    Some("Bearer realm=\"TokibiGadgets\""),
                    allowed_cors.as_deref(),
                );
                return;
            }
            if is_lan_tls {
                let mut rl = match self.rate_limiter.lock() {
                    Ok(g) => g,
                    Err(p) => p.into_inner(),
                };
                rl.clear_ip(peer_ip);
            }
        }

        if req.method == "POST" && req.path == "/api/pointer" {
            keep_open.set(self.serve_pointer(io, &req.body, allowed_cors.as_deref()));
            return;
        }

        self.dispatch_route(io, &req, allowed_cors.as_deref());
    }

    /// Aplica um pedido do Trackpad. O sucesso não entra no histórico nem atualiza as telas, porque se repete muito.
    ///
    /// # Retorno
    /// `true` se a conexão deve esperar o próximo pedido.
    fn serve_pointer<RW: Read + Write>(&self, io: &mut RW, body: &[u8], cors_origin: Option<&str>) -> bool {
        let done = serde_json::from_slice::<GadgetsPointerInputV1>(body)
            .map_err(|_| "pointer_payload_invalid")
            .and_then(|input| self.sink.apply_pointer(&input));
        if let Err(code) = done {
            self.record_outcome(false, "Erro em /api/pointer", code);
            let _ = write_json_response(io, 400, "Bad Request", &json!({ "ok": false, "error": code }), None, cors_origin);
            return false;
        }
        let cors = cors_origin.map(|origin| format!("Access-Control-Allow-Origin: {origin}\r\nVary: Origin\r\n")).unwrap_or_default();
        let reply = format!(
            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 11\r\nCache-Control: no-store\r\n\
             X-Content-Type-Options: nosniff\r\nConnection: keep-alive\r\n{cors}\r\n{{\"ok\":true}}"
        );
        io.write_all(reply.as_bytes()).and_then(|()| io.flush()).is_ok()
    }

    /// Executa apenas rotas fechadas e sanitizadas do Hub (`push`, `notify`, `goto`, `shortcut`, `refresh`, `reload`, `health`, `state`).
    fn dispatch_route<RW: Read + Write>(
        &self,
        io: &mut RW,
        req: &ParsedHttpRequest,
        cors_origin: Option<&str>,
    ) {
        let method = req.method.as_str();
        let path = req.path.as_str();

        if method == "GET" {
            if let Some((content_type, body_bytes, is_html)) = lookup_mobile_static_asset(path) {
                self.record_outcome(true, &format!("GET {path}"), "");
                let _ = write_static_response(io, content_type, body_bytes, is_html);
                return;
            }
        }

        if method == "GET" && (path == "/api" || path == "/api/") {
            self.record_outcome(true, "GET /api", "");
            let _ = write_json_response(
                io,
                200,
                "OK",
                &json!({
                    "ok": true,
                    "contract": GADGETS_HUB_CONTRACT_ID,
                    "schemaVersion": GADGETS_HUB_SCHEMA_VERSION,
                    "endpoints": {
                        "health": "GET /api/health",
                        "state": "GET /api/state (?sinceRev=N)",
                        "stream": "GET /api/stream (SSE)",
                        "image": "GET /api/image/<id>",
                        "readPush": "GET /api/push/<chave>",
                        "writePush": "POST /api/push/<chave> (corpo: 21.5 ou JSON)",
                        "deletePush": "DELETE /api/push[/<chave>]",
                        "notify": "POST /api/notify",
                        "goto": "POST /api/goto/<pagina>",
                        "shortcut": "POST /api/shortcut/<id>",
                        "media": "POST /api/media/<playpause|next|prev|seek>",
                        "volume": "POST /api/volume",
                        "companionInteract": "POST /api/companion/interact",
                        "rulesPause": "POST /api/rules/pause",
                        "weatherRefresh": "POST /api/weather/refresh",
                        "weatherSearch": "POST /api/weather/search",
                        "weatherSelect": "POST /api/weather/select",
                        "aiRefresh": "POST /api/ai/refresh",
                        "refresh": "POST /api/refresh"
                    }
                }),
                None,
                cors_origin,
            );
            return;
        }

        if method == "GET" && path == "/api/listen" {
            // O separador das camadas do Smart Stack chega codificado no endereço.
            let widget = req.query.get("widget").map(|id| id.replace("%1F", "\u{1f}")).unwrap_or_default();
            self.serve_listen(io, &widget, cors_origin);
            return;
        }

        if method == "GET" && path == "/api/stream" {
            self.serve_sse_stream(io, cors_origin);
            return;
        }

        if method == "GET" && (path == "/api/health" || path == "/api/state" || path == "/api/values" || path == "/api/push") {
            let route_label = format!("GET {path}");
            let since_rev = if path == "/api/state" {
                req.query.get("sinceRev").and_then(|s| s.parse::<u64>().ok())
            } else {
                None
            };
            let current_rev = if let Some(expected_rev) = since_rev {
                self.wait_for_revision_change(expected_rev, LONG_POLL_MAX_WAIT)
            } else {
                self.current_state_revision()
            };
            match self.sink.state_snapshot_json() {
                Ok(mut snap) => {
                    if let Some(obj) = snap.as_object_mut() {
                        obj.insert("ok".to_owned(), Value::Bool(true));
                        obj.insert("stateRevision".to_owned(), Value::Number(current_rev.into()));
                    }
                    self.record_read_outcome(&route_label);
                    let _ = write_json_response(io, 200, "OK", &snap, None, cors_origin);
                }
                Err(code) => {
                    self.record_outcome(false, &route_label, code);
                    let _ = write_json_response(
                        io,
                        500,
                        "Internal Server Error",
                        &json!({ "ok": false, "error": code }),
                        None,
                        cors_origin,
                    );
                }
            }
            return;
        }

        if let Some(id) = path.strip_prefix("/api/image/").filter(|_| method == "GET") {
            let found = Some(id)
                .filter(|id| id.len() == 8 && id.bytes().all(|b| b.is_ascii_hexdigit()))
                .and_then(|id| self.sink.card_image(id));
            self.record_read_outcome("GET /api/image");
            let _ = match found {
                Some(url) => write_json_response(io, 200, "OK", &json!({ "ok": true, "dataUrl": url }), None, cors_origin),
                None => write_json_response(io, 404, "Not Found", &json!({ "ok": false, "error": "image_not_found" }), None, cors_origin),
            };
            return;
        }

        if let Some(raw_key) = path.strip_prefix("/api/push/") {
            let clean_key = match sanitize_webhook_key(raw_key) {
                Ok(k) => k,
                Err(code) => {
                    self.record_outcome(false, "Chave /api/push inválida", code);
                    let _ = write_json_response(
                        io,
                        400,
                        "Bad Request",
                        &json!({ "ok": false, "error": code }),
                        None,
                        cors_origin,
                    );
                    return;
                }
            };
            if method == "GET" {
                match self.sink.state_snapshot_json() {
                    Ok(snap) => {
                        let existing = snap
                            .get("webhooks")
                            .and_then(Value::as_array)
                            .and_then(|arr| {
                                arr.iter().find(|item| {
                                    item.get("key").and_then(Value::as_str) == Some(clean_key.as_str())
                                })
                            })
                            .cloned();
                        self.record_outcome(true, &format!("GET /api/push/{clean_key}"), "");
                        let _ = write_json_response(
                            io,
                            200,
                            "OK",
                            &json!({
                                "ok": true,
                                "key": clean_key,
                                "exists": existing.is_some(),
                                "webhook": existing,
                                "usage": format!("GET consulta o valor atual. Para gravar, envie POST /api/push/{clean_key} com corpo (ex.: curl.exe -X POST ... -d 21.5)."),
                            }),
                            None,
                            cors_origin,
                        );
                    }
                    Err(code) => {
                        self.record_outcome(false, "Erro em GET /api/push", code);
                        let _ = write_json_response(
                            io,
                            500,
                            "Internal Server Error",
                            &json!({ "ok": false, "error": code }),
                            None,
                            cors_origin,
                        );
                    }
                }
                return;
            }
            if method == "POST" || method == "PUT" {
                let query_ttl = req
                    .query
                    .get("ttl")
                    .and_then(|s| s.parse::<u32>().ok());
                let (today, hhmm) = current_local_date_and_time();
                let now_epoch = current_unix_epoch_seconds();
                let stamp = format!("{today} {hhmm}");
                match parse_push_http_body(&clean_key, &req.body, query_ttl, now_epoch, &stamp) {
                    Ok(item) => {
                        let summary = format!("POST /api/push/{clean_key}");
                        match self.sink.apply_push(item.clone()) {
                            Ok(()) => {
                                self.notify_state_changed();
                                self.record_outcome(true, &summary, "");
                                let _ = write_json_response(
                                    io,
                                    200,
                                    "OK",
                                    &json!({ "ok": true, "webhook": item }),
                                    None,
                                    cors_origin,
                                );
                            }
                            Err(code) => {
                                self.record_outcome(false, &summary, code);
                                let _ = write_json_response(
                                    io,
                                    500,
                                    "Internal Server Error",
                                    &json!({ "ok": false, "error": code }),
                                    None,
                                    cors_origin,
                                );
                            }
                        }
                    }
                    Err(code) => {
                        self.record_outcome(false, "Payload inválido em /api/push", code);
                        let _ = write_json_response(
                            io,
                            400,
                            "Bad Request",
                            &json!({ "ok": false, "error": code }),
                            None,
                            cors_origin,
                        );
                    }
                }
                return;
            }
            if method == "DELETE" {
                match self.sink.delete_push(Some(&clean_key)) {
                    Ok(removed) => {
                        self.notify_state_changed();
                        self.record_outcome(true, &format!("DELETE /api/push/{clean_key}"), "");
                        let _ = write_json_response(
                            io,
                            200,
                            "OK",
                            &json!({ "ok": true, "removed": removed }),
                            None,
                            cors_origin,
                        );
                    }
                    Err(code) => {
                        self.record_outcome(false, "Erro em DELETE /api/push", code);
                        let _ = write_json_response(
                            io,
                            500,
                            "Internal Server Error",
                            &json!({ "ok": false, "error": code }),
                            None,
                            cors_origin,
                        );
                    }
                }
                return;
            }
            self.record_outcome(false, "Método HTTP não suportado em /api/push", "method_not_allowed");
            let _ = write_json_response(
                io,
                405,
                "Method Not Allowed",
                &json!({
                    "ok": false,
                    "error": "method_not_allowed",
                    "allowedMethods": ["GET", "POST", "PUT", "DELETE"],
                }),
                None,
                cors_origin,
            );
            return;
        }

        if method == "DELETE" && path == "/api/push" {
            match self.sink.delete_push(None) {
                Ok(_) => {
                    self.notify_state_changed();
                    self.record_outcome(true, "DELETE /api/push", "");
                    let _ = write_json_response(io, 200, "OK", &json!({ "ok": true }), None, cors_origin);
                }
                Err(code) => {
                    self.record_outcome(false, "Erro em DELETE /api/push", code);
                    let _ = write_json_response(
                        io,
                        500,
                        "Internal Server Error",
                        &json!({ "ok": false, "error": code }),
                        None,
                        cors_origin,
                    );
                }
            }
            return;
        }

        if method == "POST" && path == "/api/notify" {
            let (_, hhmm) = current_local_date_and_time();
            match parse_notify_http_body(&req.body, &hhmm) {
                Ok(item) => match self.sink.apply_notify(item.clone()) {
                    Ok(()) => {
                        self.notify_state_changed();
                        self.record_outcome(true, "POST /api/notify", "");
                        let _ = write_json_response(
                            io,
                            200,
                            "OK",
                            &json!({ "ok": true, "notification": item }),
                            None,
                            cors_origin,
                        );
                    }
                    Err(code) => {
                        self.record_outcome(false, "Erro em /api/notify", code);
                        let _ = write_json_response(
                            io,
                            500,
                            "Internal Server Error",
                            &json!({ "ok": false, "error": code }),
                            None,
                            cors_origin,
                        );
                    }
                },
                Err(code) => {
                    self.record_outcome(false, "Payload inválido em /api/notify", code);
                    let _ = write_json_response(
                        io,
                        400,
                        "Bad Request",
                        &json!({ "ok": false, "error": code }),
                        None,
                        cors_origin,
                    );
                }
            }
            return;
        }

        if method == "POST" {
            if let Some(page_target) = path.strip_prefix("/api/goto/") {
                let clean_target = sanitize_plain_text(page_target, 48);
                match self.sink.apply_goto(&clean_target) {
                    Ok(resolved_page) => {
                        self.notify_state_changed();
                        self.record_outcome(true, &format!("POST /api/goto/{resolved_page}"), "");
                        let _ = write_json_response(
                            io,
                            200,
                            "OK",
                            &json!({ "ok": true, "activePageId": resolved_page }),
                            None,
                            cors_origin,
                        );
                    }
                    Err(code) => {
                        self.record_outcome(false, "Página desconhecida em /api/goto", code);
                        let _ = write_json_response(
                            io,
                            404,
                            "Not Found",
                            &json!({ "ok": false, "error": code }),
                            None,
                            cors_origin,
                        );
                    }
                }
                return;
            }
            if let Some(sc_target) = path.strip_prefix("/api/shortcut/") {
                let clean_id = sanitize_webhook_key(sc_target).unwrap_or_default();
                if clean_id.is_empty() {
                    self.record_outcome(false, "ID inválido em /api/shortcut", "invalid_shortcut_id");
                    let _ = write_json_response(
                        io,
                        400,
                        "Bad Request",
                        &json!({ "ok": false, "error": "invalid_shortcut_id" }),
                        None,
                        cors_origin,
                    );
                    return;
                }
                match self.sink.apply_shortcut(&clean_id) {
                    Ok(label) => {
                        self.notify_state_changed();
                        self.record_outcome(true, &format!("POST /api/shortcut/{clean_id}"), "");
                        let _ = write_json_response(
                            io,
                            200,
                            "OK",
                            &json!({
                                "ok": true,
                                "shortcutId": clean_id,
                                "message": format!("Atalho acionado no Hub: {label}"),
                            }),
                            None,
                            cors_origin,
                        );
                    }
                    Err(code) => {
                        let (status, reason, detail) = if code == "power_opt_in_required" {
                            (403, "Forbidden", "Controles de energia desmarcados no Painel")
                        } else {
                            (404, "Not Found", "Atalho desconhecido em /api/shortcut")
                        };
                        self.record_outcome(false, detail, code);
                        let _ = write_json_response(
                            io,
                            status,
                            reason,
                            &json!({ "ok": false, "error": code }),
                            None,
                            cors_origin,
                        );
                    }
                }
                return;
            }
            if let Some(raw_media_action) = path.strip_prefix("/api/media/") {
                let clean_action = sanitize_plain_text(raw_media_action, 24).to_ascii_lowercase();
                let pos_sec = parse_media_seek_sec(req);
                match self.sink.apply_media_control(&clean_action, pos_sec) {
                    Ok(applied) => {
                        self.notify_state_changed();
                        self.record_outcome(true, &format!("POST /api/media/{clean_action}"), "");
                        let _ = write_json_response(
                            io,
                            200,
                            "OK",
                            &json!({ "ok": true, "action": clean_action, "applied": applied }),
                            None,
                            cors_origin,
                        );
                    }
                    Err(code) => {
                        let status = if code.contains("invalid") { 400 } else { 500 };
                        let reason = if status == 400 { "Bad Request" } else { "Internal Server Error" };
                        self.record_outcome(false, "Erro em /api/media", code);
                        let _ = write_json_response(
                            io,
                            status,
                            reason,
                            &json!({ "ok": false, "error": code }),
                            None,
                            cors_origin,
                        );
                    }
                }
                return;
            }
            if path == "/api/volume" {
                let (op, level) = parse_volume_control_req(req);
                match self.sink.apply_volume_control(op.as_deref(), level) {
                    Ok(applied) => {
                        self.notify_state_changed();
                        self.record_outcome(true, "POST /api/volume", "");
                        let _ = write_json_response(
                            io,
                            200,
                            "OK",
                            &json!({ "ok": true, "applied": applied }),
                            None,
                            cors_origin,
                        );
                    }
                    Err(code) => {
                        let status = if code.contains("invalid") { 400 } else { 500 };
                        let reason = if status == 400 { "Bad Request" } else { "Internal Server Error" };
                        self.record_outcome(false, "Erro em /api/volume", code);
                        let _ = write_json_response(
                            io,
                            status,
                            reason,
                            &json!({ "ok": false, "error": code }),
                            None,
                            cors_origin,
                        );
                    }
                }
                return;
            }
            if path == "/api/audio" {
                match serde_json::from_slice::<GadgetsAudioControlCommandV1>(&req.body) {
                    Ok(cmd) => match self.sink.apply_audio_control(cmd) {
                        Ok(()) => {
                            self.notify_state_changed();
                            self.record_outcome(true, "POST /api/audio", "");
                            let _ = write_json_response(
                                io,
                                200,
                                "OK",
                                &json!({ "ok": true }),
                                None,
                                cors_origin,
                            );
                        }
                        Err(code) => {
                            self.record_outcome(false, "Erro em /api/audio", code);
                            let _ = write_json_response(
                                io,
                                400,
                                "Bad Request",
                                &json!({ "ok": false, "error": code }),
                                None,
                                cors_origin,
                            );
                        }
                    },
                    Err(_) => {
                        self.record_outcome(false, "Payload inválido em /api/audio", "audio_payload_invalid");
                        let _ = write_json_response(
                            io,
                            400,
                            "Bad Request",
                            &json!({ "ok": false, "error": "audio_payload_invalid" }),
                            None,
                            cors_origin,
                        );
                    }
                }
                return;
            }
            if path == "/api/display/brightness" {
                let parsed = serde_json::from_slice::<Value>(&req.body).ok();
                let monitor_id = parsed
                    .as_ref()
                    .and_then(|v| v.get("monitorId").and_then(Value::as_str))
                    .map(|s| sanitize_plain_text(s, 24))
                    .unwrap_or_default();
                let percent = parsed
                    .as_ref()
                    .and_then(|v| v.get("percent").and_then(Value::as_u64))
                    .map(|n| n.min(100) as u8);
                match (monitor_id.is_empty(), percent) {
                    (false, Some(pct)) => match self.sink.apply_display_brightness(&monitor_id, pct) {
                        Ok(()) => {
                            self.notify_state_changed();
                            self.record_outcome(true, "POST /api/display/brightness", "");
                            let _ = write_json_response(
                                io,
                                200,
                                "OK",
                                &json!({ "ok": true, "percent": pct }),
                                None,
                                cors_origin,
                            );
                        }
                        Err(code) => {
                            self.record_outcome(false, "Erro em /api/display/brightness", code);
                            let _ = write_json_response(
                                io,
                                400,
                                "Bad Request",
                                &json!({ "ok": false, "error": code }),
                                None,
                                cors_origin,
                            );
                        }
                    },
                    _ => {
                        self.record_outcome(false, "Parâmetros inválidos em /api/display/brightness", "invalid_brightness_payload");
                        let _ = write_json_response(
                            io,
                            400,
                            "Bad Request",
                            &json!({ "ok": false, "error": "invalid_brightness_payload" }),
                            None,
                            cors_origin,
                        );
                    }
                }
                return;
            }
            if path == "/api/power/plan" {
                let plan_guid = serde_json::from_slice::<Value>(&req.body)
                    .ok()
                    .and_then(|v| v.get("planGuid").and_then(Value::as_str).map(|s| sanitize_plain_text(s, 48)))
                    .unwrap_or_default();
                if plan_guid.is_empty() {
                    self.record_outcome(false, "GUID ausente em /api/power/plan", "invalid_power_plan_guid");
                    let _ = write_json_response(
                        io,
                        400,
                        "Bad Request",
                        &json!({ "ok": false, "error": "invalid_power_plan_guid" }),
                        None,
                        cors_origin,
                    );
                    return;
                }
                match self.sink.apply_power_plan(&plan_guid) {
                    Ok(()) => {
                        self.notify_state_changed();
                        self.record_outcome(true, "POST /api/power/plan", "");
                        let _ = write_json_response(
                            io,
                            200,
                            "OK",
                            &json!({ "ok": true }),
                            None,
                            cors_origin,
                        );
                    }
                    Err(code) => {
                        let (status, reason) = if code == "power_opt_in_required" {
                            (403, "Forbidden")
                        } else {
                            (400, "Bad Request")
                        };
                        self.record_outcome(false, "Erro em /api/power/plan", code);
                        let _ = write_json_response(
                            io,
                            status,
                            reason,
                            &json!({ "ok": false, "error": code }),
                            None,
                            cors_origin,
                        );
                    }
                }
                return;
            }
            if path == "/api/panel/widget" {
                let action = serde_json::from_slice::<PanelWidgetRequest>(&req.body)
                    .map_err(|_| "panel_widget_payload_invalid")
                    .and_then(|request| self.sink.apply_panel_widget(request));
                let (status, reason, body) = match action {
                    Ok(()) => {
                        self.notify_state_changed();
                        (200, "OK", json!({ "ok": true }))
                    }
                    Err(code) => (400, "Bad Request", json!({ "ok": false, "error": code })),
                };
                let _ = write_json_response(io, status, reason, &body, None, cors_origin);
                return;
            }
            if path == "/api/deck" {
                match serde_json::from_slice::<GadgetsDeckCommandV1>(&req.body) {
                    Ok(cmd) => match self.sink.apply_deck_command(cmd) {
                        Ok(message) => {
                            self.notify_state_changed();
                            self.record_outcome(true, "POST /api/deck", "");
                            let _ = write_json_response(
                                io,
                                200,
                                "OK",
                                &json!({ "ok": true, "message": message }),
                                None,
                                cors_origin,
                            );
                        }
                        Err(code) => {
                            self.record_outcome(false, "Erro em /api/deck", code);
                            let _ = write_json_response(
                                io,
                                400,
                                "Bad Request",
                                &json!({ "ok": false, "error": code }),
                                None,
                                cors_origin,
                            );
                        }
                    },
                    Err(_) => {
                        self.record_outcome(false, "Payload inválido em /api/deck", "deck_payload_invalid");
                        let _ = write_json_response(
                            io,
                            400,
                            "Bad Request",
                            &json!({ "ok": false, "error": "deck_payload_invalid" }),
                            None,
                            cors_origin,
                        );
                    }
                }
                return;
            }
            if path == "/api/touch" {
                match self.sink.apply_touch() {
                    Ok(cancelled) => {
                        if cancelled {
                            self.notify_state_changed();
                        }
                        let _ = write_json_response(
                            io,
                            200,
                            "OK",
                            &json!({ "ok": true, "cancelled": cancelled }),
                            None,
                            cors_origin,
                        );
                    }
                    Err(code) => {
                        self.record_outcome(false, "Erro em /api/touch", code);
                        let _ = write_json_response(
                            io,
                            500,
                            "Internal Server Error",
                            &json!({ "ok": false, "error": code }),
                            None,
                            cors_origin,
                        );
                    }
                }
                return;
            }
            if path == "/api/hold" {
                match self.sink.apply_page_hold() {
                    Ok(held_seconds) => {
                        self.notify_state_changed();
                        self.record_outcome(true, "POST /api/hold", "");
                        let _ = write_json_response(
                            io,
                            200,
                            "OK",
                            &json!({ "ok": true, "holdRemainingSec": held_seconds }),
                            None,
                            cors_origin,
                        );
                    }
                    Err(code) => {
                        self.record_outcome(false, "Erro em /api/hold", code);
                        let _ = write_json_response(
                            io,
                            500,
                            "Internal Server Error",
                            &json!({ "ok": false, "error": code }),
                            None,
                            cors_origin,
                        );
                    }
                }
                return;
            }
            if path == "/api/companion/interact" {
                match self.sink.apply_companion_interact() {
                    Ok(()) => {
                        self.notify_state_changed();
                        self.record_outcome(true, "POST /api/companion/interact", "");
                        let _ = write_json_response(
                            io,
                            200,
                            "OK",
                            &json!({ "ok": true }),
                            None,
                            cors_origin,
                        );
                    }
                    Err(code) => {
                        self.record_outcome(false, "Erro em /api/companion/interact", code);
                        let _ = write_json_response(
                            io,
                            500,
                            "Internal Server Error",
                            &json!({ "ok": false, "error": code }),
                            None,
                            cors_origin,
                        );
                    }
                }
                return;
            }
            if path == "/api/rules/pause" {
                let paused_opt = parse_rules_pause_req(req);
                match self.sink.apply_rules_pause(paused_opt) {
                    Ok(paused_until) => {
                        self.notify_state_changed();
                        self.record_outcome(true, "POST /api/rules/pause", "");
                        let _ = write_json_response(
                            io,
                            200,
                            "OK",
                            &json!({ "ok": true, "pausedUntil": paused_until }),
                            None,
                            cors_origin,
                        );
                    }
                    Err(code) => {
                        self.record_outcome(false, "Erro em /api/rules/pause", code);
                        let _ = write_json_response(
                            io,
                            500,
                            "Internal Server Error",
                            &json!({ "ok": false, "error": code }),
                            None,
                            cors_origin,
                        );
                    }
                }
                return;
            }
            if path == "/api/weather/refresh" {
                match self.sink.apply_weather_refresh() {
                    Ok(()) => {
                        self.notify_state_changed();
                        self.record_outcome(true, "POST /api/weather/refresh", "");
                        let _ = write_json_response(
                            io,
                            200,
                            "OK",
                            &json!({ "ok": true }),
                            None,
                            cors_origin,
                        );
                    }
                    Err(code) => {
                        self.record_outcome(false, "Erro em /api/weather/refresh", code);
                        let _ = write_json_response(
                            io,
                            500,
                            "Internal Server Error",
                            &json!({ "ok": false, "error": code }),
                            None,
                            cors_origin,
                        );
                    }
                }
                return;
            }
            if path == "/api/weather/search" {
                let query = serde_json::from_slice::<Value>(&req.body)
                    .ok()
                    .and_then(|v| v.get("query").and_then(Value::as_str).map(|s| s.to_owned()))
                    .unwrap_or_default();
                match self.sink.apply_weather_search(&query) {
                    Ok(payload) => {
                        self.record_outcome(true, "POST /api/weather/search", "");
                        let _ = write_json_response(
                            io,
                            200,
                            "OK",
                            &payload,
                            None,
                            cors_origin,
                        );
                    }
                    Err(code) => {
                        self.record_outcome(false, "Erro em /api/weather/search", code);
                        let status = if matches!(code, "weather_query_too_short" | "weather_query_invalid") {
                            400
                        } else {
                            502
                        };
                        let label = if status == 400 { "Bad Request" } else { "Bad Gateway" };
                        let _ = write_json_response(
                            io,
                            status,
                            label,
                            &json!({ "ok": false, "error": code }),
                            None,
                            cors_origin,
                        );
                    }
                }
                return;
            }
            if path == "/api/weather/select" {
                let parsed = serde_json::from_slice::<Value>(&req.body).ok();
                let mode = parsed
                    .as_ref()
                    .and_then(|v| v.get("mode").and_then(Value::as_str))
                    .unwrap_or("auto")
                    .trim()
                    .to_ascii_lowercase();
                let city = parsed
                    .as_ref()
                    .and_then(|v| v.get("city"))
                    .filter(|c| !c.is_null())
                    .and_then(|c| serde_json::from_value::<WeatherCityCandidate>(c.clone()).ok());
                match self.sink.apply_weather_select(&mode, city) {
                    Ok(()) => {
                        self.notify_state_changed();
                        self.record_outcome(true, "POST /api/weather/select", "");
                        let _ = write_json_response(
                            io,
                            200,
                            "OK",
                            &json!({ "ok": true, "mode": mode }),
                            None,
                            cors_origin,
                        );
                    }
                    Err(code) => {
                        self.record_outcome(false, "Erro em /api/weather/select", code);
                        let _ = write_json_response(
                            io,
                            400,
                            "Bad Request",
                            &json!({ "ok": false, "error": code }),
                            None,
                            cors_origin,
                        );
                    }
                }
                return;
            }
            if path == "/api/ai/refresh" {
                match self.sink.apply_ai_refresh() {
                    Ok(()) => {
                        self.notify_state_changed();
                        self.record_outcome(true, "POST /api/ai/refresh", "");
                        let _ = write_json_response(
                            io,
                            200,
                            "OK",
                            &json!({ "ok": true }),
                            None,
                            cors_origin,
                        );
                    }
                    Err(code) => {
                        self.record_outcome(false, "Erro em /api/ai/refresh", code);
                        let _ = write_json_response(
                            io,
                            500,
                            "Internal Server Error",
                            &json!({ "ok": false, "error": code }),
                            None,
                            cors_origin,
                        );
                    }
                }
                return;
            }
            if path == "/api/refresh" || path == "/api/reload" {
                let kind = if path == "/api/reload" {
                    "reload"
                } else {
                    "refresh"
                };
                match self.sink.apply_refresh(kind) {
                    Ok(()) => {
                        self.notify_state_changed();
                        self.record_outcome(true, &format!("POST /api/{kind}"), "");
                        let _ = write_json_response(
                            io,
                            200,
                            "OK",
                            &json!({
                                "ok": true,
                                "contract": GADGETS_HUB_CONTRACT_ID,
                                "schemaVersion": GADGETS_HUB_SCHEMA_VERSION,
                                "action": kind,
                            }),
                            None,
                            cors_origin,
                        );
                    }
                    Err(code) => {
                        self.record_outcome(false, &format!("POST /api/{kind}"), code);
                        let _ = write_json_response(
                            io,
                            500,
                            "Internal Server Error",
                            &json!({ "ok": false, "error": code }),
                            None,
                            cors_origin,
                        );
                    }
                }
                return;
            }
        }

        if path == "/api/notify"
            || path == "/api/refresh"
            || path == "/api/reload"
            || path == "/api/volume"
            || path == "/api/audio"
            || path == "/api/display/brightness"
            || path == "/api/power/plan"
            || path == "/api/deck"
            || path == "/api/pointer"
            || path == "/api/panel/widget"
            || path == "/api/companion/interact"
            || path == "/api/touch"
            || path == "/api/hold"
            || path == "/api/rules/pause"
            || path == "/api/weather/refresh"
            || path == "/api/weather/search"
            || path == "/api/weather/select"
            || path == "/api/ai/refresh"
            || path == "/api/ai/hook"
            || path == "/api/ai/permission"
            || path.starts_with("/api/goto/")
            || path.starts_with("/api/shortcut/")
            || path.starts_with("/api/media/")
        {
            self.record_outcome(false, "Use método POST nesta rota", "method_not_allowed");
            let _ = write_json_response(
                io,
                405,
                "Method Not Allowed",
                &json!({
                    "ok": false,
                    "error": "method_not_allowed",
                    "expectedMethod": "POST",
                }),
                None,
                cors_origin,
            );
            return;
        }

        self.record_outcome(false, "Rota não suportada", "route_not_found");
        let _ = write_json_response(
            io,
            404,
            "Not Found",
            &json!({ "ok": false, "error": "route_not_found" }),
            None,
            cors_origin,
        );
    }

    /// Aguarda até `max_wait` pela mudança de `state_signal` quando cliente envia `?sinceRev=N`.
    ///
    /// # Parâmetros
    /// - `since_rev`: revisão que o cliente já possui localmente (entrada).
    /// - `max_wait`: prazo limite de espera bloqueante do long-poll (entrada).
    ///
    /// # Retorno
    /// Revisão atual observada após o despertar ou esgotamento do tempo limite.
    fn wait_for_revision_change(&self, since_rev: u64, max_wait: Duration) -> u64 {
        let Some(_watcher) = WatcherSlotGuard::try_acquire(&self.active_watchers, MAX_CONCURRENT_WATCHERS) else {
            return self.current_state_revision();
        };
        let deadline = Instant::now() + max_wait;
        let mut guard = match self.state_signal.0.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        // Aguarda Condvar somente enquanto a revisão seguir igual e o prazo do long-poll não expirar.
        while *guard == since_rev && !self.shutdown_flag.load(Ordering::SeqCst) {
            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() {
                break;
            }
            let (next_guard, timeout_res) = match self.state_signal.1.wait_timeout(guard, remaining) {
                Ok(res) => res,
                Err(p) => p.into_inner(),
            };
            guard = next_guard;
            if timeout_res.timed_out() {
                break;
            }
        }
        *guard
    }

    /// Envia o som deste PC até o aparelho sair (`GET /api/listen`).
    ///
    /// # Parâmetros
    /// - `widget`: cartão salvo que autoriza a escuta (entrada).
    fn serve_listen<RW: Write>(&self, io: &mut RW, widget: &str, cors_origin: Option<&str>) {
        let ready = self.sink.listen_quality(widget).and_then(|quality| Seat::take().map(|seat| (quality, seat)).ok_or("listen_busy"));
        let (quality, seat) = match ready {
            Ok(ready) => ready,
            Err(code) => {
                self.record_outcome(false, "Erro em /api/listen", code);
                let _ = write_json_response(io, 403, "Forbidden", &json!({ "ok": false, "error": code }), None, cors_origin);
                return;
            }
        };
        let cors = cors_origin.map(|origin| format!("Access-Control-Allow-Origin: {origin}\r\nVary: Origin\r\n")).unwrap_or_default();
        let header = format!(
            "HTTP/1.1 200 OK\r\nContent-Type: audio/x-tokibi-pcm;rate={};channels={}\r\nCache-Control: no-store\r\n\
             X-Content-Type-Options: nosniff\r\nConnection: close\r\n{cors}\r\n",
            quality.rate, quality.channels
        );
        if io.write_all(header.as_bytes()).and_then(|()| io.flush()).is_ok() {
            self.record_outcome(true, "GET /api/listen", "");
            self.sink.listeners_changed();
            // A permissão é conferida durante a escuta: desligar a opção no Painel encerra o envio.
            let mut checked = Instant::now();
            let send = |chunk: &[u8]| {
                if checked.elapsed() >= Duration::from_secs(2) {
                    checked = Instant::now();
                    if self.sink.listen_quality(widget).is_err() {
                        return false;
                    }
                }
                io.write_all(chunk).and_then(|()| io.flush()).is_ok()
            };
            if let Err(code) = stream_pc_audio(quality, send, || self.shutdown_flag.load(Ordering::SeqCst)) {
                self.record_outcome(false, "Erro em /api/listen", code);
            }
        }
        drop(seat);
        self.sink.listeners_changed();
    }

    /// Mantém stream SSE `GET /api/stream` enviando `event: state` em cada mudança de revisão do backend.
    ///
    /// # Parâmetros
    /// - `io`: socket HTTP ou TLS já autenticado para escrita de eventos SSE (entrada/saída).
    /// - `cors_origin`: origem confiável opcional para cabeçalho CORS em navegadores autorizados (entrada).
    fn serve_sse_stream<RW: Write>(&self, io: &mut RW, cors_origin: Option<&str>) {
        let Some(_watcher) = WatcherSlotGuard::try_acquire(&self.active_watchers, MAX_CONCURRENT_WATCHERS) else {
            let _ = write_json_response(
                io,
                503,
                "Service Unavailable",
                &json!({ "ok": false, "error": "stream_capacity_reached" }),
                None,
                cors_origin,
            );
            return;
        };
        let mut header = String::from(
            "HTTP/1.1 200 OK\r\n\
             Content-Type: text/event-stream; charset=utf-8\r\n\
             Cache-Control: no-store\r\n\
             X-Content-Type-Options: nosniff\r\n\
             X-Accel-Buffering: no\r\n\
             Connection: close\r\n",
        );
        if let Some(origin) = cors_origin {
            header.push_str(&format!(
                "Access-Control-Allow-Origin: {origin}\r\nVary: Origin\r\n"
            ));
        }
        header.push_str("\r\n");
        let mut sent_rev = self.current_state_revision();
        let initial_frame = if let Ok(mut initial) = self.sink.state_snapshot_json() {
            if let Some(obj) = initial.as_object_mut() {
                obj.insert("ok".to_owned(), Value::Bool(true));
                obj.insert("stateRevision".to_owned(), Value::Number(sent_rev.into()));
            }
            format!(
                "event: state\ndata: {}\n\n",
                serde_json::to_string(&initial).unwrap_or_else(|_| "{}".to_owned())
            )
        } else {
            String::new()
        };
        let mut first_burst = header;
        first_burst.push_str(&initial_frame);
        if io.write_all(first_burst.as_bytes()).is_err() || io.flush().is_err() {
            return;
        }
        self.record_read_outcome("GET /api/stream");

        // Mantém stream aberto aguardando mudanças no Condvar ou enviando comentário keepalive periódico até desconectar.
        while !self.shutdown_flag.load(Ordering::SeqCst) {
            let next_rev = {
                let guard = match self.state_signal.0.lock() {
                    Ok(g) => g,
                    Err(p) => p.into_inner(),
                };
                if *guard == sent_rev && !self.shutdown_flag.load(Ordering::SeqCst) {
                    let (g_after, _) = match self
                        .state_signal
                        .1
                        .wait_timeout(guard, SSE_HEARTBEAT_INTERVAL)
                    {
                        Ok(res) => res,
                        Err(p) => p.into_inner(),
                    };
                    *g_after
                } else {
                    *guard
                }
            };
            if self.shutdown_flag.load(Ordering::SeqCst) {
                break;
            }
            if next_rev != sent_rev {
                sent_rev = next_rev;
                if let Ok(mut snap) = self.sink.state_snapshot_json() {
                    if let Some(obj) = snap.as_object_mut() {
                        obj.insert("ok".to_owned(), Value::Bool(true));
                        obj.insert("stateRevision".to_owned(), Value::Number(sent_rev.into()));
                    }
                    let frame = format!(
                        "event: state\ndata: {}\n\n",
                        serde_json::to_string(&snap).unwrap_or_else(|_| "{}".to_owned())
                    );
                    if io.write_all(frame.as_bytes()).is_err() || io.flush().is_err() {
                        break;
                    }
                }
            } else if io.write_all(b": keepalive\n\n").is_err() || io.flush().is_err() {
                break;
            }
        }
    }

    /// Contabiliza leitura rotineira (`/api/state`, `/api/stream`) sem disparar evento redundante de mutação no Desktop.
    fn record_read_outcome(&self, summary: &str) {
        if let Ok(mut st) = self.status.lock() {
            st.requests_accepted = st.requests_accepted.saturating_add(1);
            st.last_event_label = sanitize_plain_text(summary, 64);
        }
    }

    /// Atualiza contadores observáveis e notifica UI apenas com resumo seguro sem segredos.
    fn record_outcome(&self, accepted: bool, summary: &str, err_code: &str) {
        if let Ok(mut st) = self.status.lock() {
            if accepted {
                st.requests_accepted = st.requests_accepted.saturating_add(1);
            } else {
                st.requests_rejected = st.requests_rejected.saturating_add(1);
            }
            st.last_event_label = sanitize_plain_text(summary, 64);
        }
        if !accepted && !err_code.is_empty() {
            let op_id = OperationalLogger::new_operation_id();
            let _ = self.diagnostics.record(LogEvent {
                component: "gadgets_webhook_server",
                event: "gadgets_hub.webhook_server.request",
                severity: LogSeverity::Warn,
                operation_id: &op_id,
                stage: "dispatch",
                outcome: "rejected",
                error_code: Some(if err_code.len() <= 40 {
                    // Emite apenas código estático conhecido para nunca registrar entrada livre.
                    match err_code {
                        "unauthorized" => "unauthorized",
                        "rate_limited" => "rate_limited",
                        "forbidden_origin" => "forbidden_origin",
                        "invalid_host_header" => "invalid_host_header",
                        "webhook_body_too_large" => "webhook_body_too_large",
                        "invalid_webhook_key" => "invalid_webhook_key",
                        "unknown_page_id" => "unknown_page_id",
                        "method_not_allowed" => "method_not_allowed",
                        "route_not_found" => "route_not_found",
                        _ => "webhook_request_rejected",
                    }
                } else {
                    "webhook_request_rejected"
                }),
                provider_id: None,
                platform_code: None,
                duration_ms: None,
            });
        }
        self.sink.on_status_changed(accepted);
    }
}

/// Guarda RAII limitando o total simultâneo de threads em espera (`sinceRev` / SSE) contra exaustão do pool.
struct WatcherSlotGuard<'a> {
    counter: &'a AtomicUsize,
}

impl<'a> WatcherSlotGuard<'a> {
    /// Tenta reservar um slot de espera retornando `None` caso o limite `max` já esteja ocupado.
    fn try_acquire(counter: &'a AtomicUsize, max: usize) -> Option<Self> {
        let ok = counter
            .try_update(Ordering::SeqCst, Ordering::SeqCst, |cur| {
                (cur < max).then_some(cur + 1)
            })
            .is_ok();
        ok.then_some(Self { counter })
    }
}

impl Drop for WatcherSlotGuard<'_> {
    fn drop(&mut self) {
        self.counter.fetch_sub(1, Ordering::SeqCst);
    }
}

/// Extrai posição em segundos para `POST /api/media/seek` a partir de query `?sec=`/`?ms=` ou JSON `positionSec`.
fn parse_media_seek_sec(req: &ParsedHttpRequest) -> Option<u32> {
    if let Some(sec) = req.query.get("sec").and_then(|s| s.parse::<u32>().ok()) {
        return Some(sec.min(86_400));
    }
    if let Some(ms) = req.query.get("ms").and_then(|s| s.parse::<u64>().ok()) {
        return Some((ms / 1_000).min(86_400) as u32);
    }
    if let Ok(v) = serde_json::from_slice::<Value>(&req.body) {
        if let Some(sec) = v.get("positionSec").and_then(Value::as_u64) {
            return Some(sec.min(86_400) as u32);
        }
        if let Some(ms) = v.get("ms").and_then(Value::as_u64) {
            return Some((ms / 1_000).min(86_400) as u32);
        }
    }
    None
}

/// Extrai operação de mudo (`op`) e nível percentual (`level` `0..=100`) para `POST /api/volume`.
fn parse_volume_control_req(req: &ParsedHttpRequest) -> (Option<String>, Option<u8>) {
    let mut op = req
        .query
        .get("op")
        .map(|s| sanitize_plain_text(s, 16).to_ascii_lowercase());
    let mut level = req
        .query
        .get("level")
        .and_then(|s| s.parse::<u16>().ok())
        .map(|v| v.min(100) as u8);
    if let Ok(v) = serde_json::from_slice::<Value>(&req.body) {
        if op.is_none() {
            op = v
                .get("op")
                .and_then(Value::as_str)
                .map(|s| sanitize_plain_text(s, 16).to_ascii_lowercase());
        }
        if level.is_none() {
            level = v
                .get("level")
                .and_then(Value::as_u64)
                .map(|n| n.min(100) as u8);
        }
    }
    (op.filter(|s| !s.is_empty()), level)
}

/// Extrai estado desejado opcional (`paused`) para `POST /api/rules/pause`.
fn parse_rules_pause_req(req: &ParsedHttpRequest) -> Option<bool> {
    if let Some(raw) = req.query.get("paused") {
        if raw.eq_ignore_ascii_case("true") || raw == "1" {
            return Some(true);
        }
        if raw.eq_ignore_ascii_case("false") || raw == "0" {
            return Some(false);
        }
    }
    if let Ok(v) = serde_json::from_slice::<Value>(&req.body) {
        if let Some(b) = v.get("paused").and_then(Value::as_bool) {
            return Some(b);
        }
    }
    None
}

/// Representação já limitada e normalizada de uma requisição HTTP/1.1 recebida pelo servidor.
struct ParsedHttpRequest {
    method: String,
    path: String,
    query: HashMap<String, String>,
    headers: HashMap<String, String>,
    body: Vec<u8>,
}

/// Lê cabeçalho e corpo HTTP/1.1 aplicando tetos rígidos (`4 KiB` header, `16 KiB` body).
fn read_bounded_http_request<R: Read>(
    reader: &mut R,
) -> Result<ParsedHttpRequest, (u16, &'static str, &'static str)> {
    let mut header_buf = Vec::with_capacity(1024);
    let mut chunk = [0u8; 512];
    let mut header_end: Option<usize> = None;

    // Lê bytes até localizar o terminador `\r\n\r\n` ou atingir o teto defensivo de cabeçalhos.
    while header_end.is_none() {
        let n = match reader.read(&mut chunk) {
            Ok(n) => n,
            Err(e) => {
                if header_buf.is_empty()
                    && matches!(
                        e.kind(),
                        std::io::ErrorKind::UnexpectedEof
                            | std::io::ErrorKind::ConnectionAborted
                            | std::io::ErrorKind::ConnectionReset
                    )
                {
                    return Err((400u16, "Bad Request", "http_empty_probe"));
                }
                return Err((400u16, "Bad Request", "http_read_failed"));
            }
        };
        if n == 0 {
            if header_buf.is_empty() {
                return Err((400, "Bad Request", "http_empty_probe"));
            }
            return Err((400, "Bad Request", "http_unexpected_eof"));
        }
        let prev_len = header_buf.len();
        header_buf.extend_from_slice(&chunk[..n]);
        let search_from = prev_len.saturating_sub(3);
        if let Some(pos) = find_crlfcrlf(&header_buf[search_from..]) {
            header_end = Some(search_from + pos);
            break;
        }
        if header_buf.len() > MAX_HTTP_HEADER_BYTES {
            return Err((431, "Request Header Fields Too Large", "http_headers_too_large"));
        }
    }

    let hdr_split = header_end.unwrap_or(header_buf.len());
    let header_text = std::str::from_utf8(&header_buf[..hdr_split])
        .map_err(|_| (400u16, "Bad Request", "http_header_invalid_utf8"))?;
    let mut lines = header_text.split("\r\n");
    let request_line = lines
        .next()
        .ok_or((400u16, "Bad Request", "http_missing_request_line"))?;
    let mut rl_parts = request_line.split_whitespace();
    let method = rl_parts
        .next()
        .ok_or((400u16, "Bad Request", "http_missing_method"))?
        .to_ascii_uppercase();
    let raw_target = rl_parts
        .next()
        .ok_or((400u16, "Bad Request", "http_missing_target"))?;
    let version = rl_parts
        .next()
        .ok_or((400u16, "Bad Request", "http_missing_version"))?;
    if !version.starts_with("HTTP/1.") {
        return Err((505, "HTTP Version Not Supported", "http_unsupported_version"));
    }

    let mut headers = HashMap::new();
    // Processa linhas de cabeçalho com limite de 64 pares para impedir exaustão de mapa.
    for line in lines.take(64) {
        if let Some((name, val)) = line.split_once(':') {
            let key = name.trim().to_ascii_lowercase();
            let value = val.trim().to_owned();
            if !key.is_empty() && value.len() <= 512 {
                headers.insert(key, value);
            }
        }
    }

    if headers
        .get("transfer-encoding")
        .is_some_and(|v| v.to_ascii_lowercase().contains("chunked"))
    {
        return Err((501, "Not Implemented", "chunked_encoding_unsupported"));
    }

    let content_length = headers
        .get("content-length")
        .and_then(|v| v.parse::<usize>().ok())
        .unwrap_or(0);
    if content_length > GADGETS_WEBHOOK_MAX_BODY_BYTES {
        return Err((413, "Payload Too Large", "webhook_body_too_large"));
    }

    let mut body = Vec::with_capacity(content_length);
    let already_read = &header_buf[(hdr_split + 4).min(header_buf.len())..];
    let take_initial = already_read.len().min(content_length);
    body.extend_from_slice(&already_read[..take_initial]);

    // Completa a leitura até atingir exatamente `content_length` bytes do corpo da requisição.
    while body.len() < content_length {
        let remaining = content_length - body.len();
        let to_read = remaining.min(chunk.len());
        let n = reader
            .read(&mut chunk[..to_read])
            .map_err(|_| (400u16, "Bad Request", "http_body_read_failed"))?;
        if n == 0 {
            return Err((400, "Bad Request", "http_body_truncated"));
        }
        body.extend_from_slice(&chunk[..n]);
    }

    let (path, query) = split_target_path_and_query(raw_target);
    Ok(ParsedHttpRequest {
        method,
        path,
        query,
        headers,
        body,
    })
}

/// Localiza a sequência `\r\n\r\n` marcando fim dos cabeçalhos HTTP.
fn find_crlfcrlf(buf: &[u8]) -> Option<usize> {
    buf.windows(4).position(|w| w == b"\r\n\r\n")
}

/// Separa caminho da URI e mapa simples de parâmetros de consulta aceitando também URIs absolutas.
fn split_target_path_and_query(raw_target: &str) -> (String, HashMap<String, String>) {
    let normalized = if let Some(after_scheme) = raw_target
        .strip_prefix("http://")
        .or_else(|| raw_target.strip_prefix("https://"))
    {
        if let Some(slash_idx) = after_scheme.find('/') {
            &after_scheme[slash_idx..]
        } else {
            "/"
        }
    } else {
        raw_target
    };
    let mut query = HashMap::new();
    let (raw_path, raw_qs) = normalized.split_once('?').unwrap_or((normalized, ""));
    // Extrai pares `chave=valor` da query mantendo apenas comprimentos seguros.
    for pair in raw_qs.split('&').take(16) {
        if pair.is_empty() {
            continue;
        }
        let (k, v) = pair.split_once('=').unwrap_or((pair, ""));
        if !k.is_empty() && k.len() <= 32 && v.len() <= 128 {
            query.insert(k.to_owned(), v.to_owned());
        }
    }
    (raw_path.to_owned(), query)
}

/// Extrai o token Bearer do cabeçalho `Authorization` ou `?token=` em conexões protegidas.
fn extract_bearer_or_query_token(req: &ParsedHttpRequest, allow_query: bool) -> Option<String> {
    if let Some(auth) = req.headers.get("authorization") {
        let trimmed = auth.trim();
        if trimmed.len() > 7 && trimmed[..7].eq_ignore_ascii_case("bearer ") {
            return Some(trimmed[7..].trim().to_owned());
        }
    }
    if allow_query {
        if let Some(tok) = req.query.get("token") {
            return Some(tok.trim().to_owned());
        }
    }
    None
}

/// Valida cabeçalho `Host` aceitando apenas aliases de loopback local contra ataques DNS rebinding.
fn is_allowed_loopback_host(host_header: &str) -> bool {
    let clean = host_header.trim().to_ascii_lowercase();
    let host_only = if clean.starts_with("[::1]") {
        "[::1]"
    } else if let Some((name, _port)) = clean.rsplit_once(':') {
        name
    } else {
        clean.as_str()
    };
    matches!(host_only, "127.0.0.1" | "localhost" | "[::1]")
}

/// Restringe tokens temporários `tkb_mob_*` emitidos por QR Code às rotas seguras da UI móvel do Hub.
fn is_allowed_mobile_session_route(path: &str) -> bool {
    path == "/api/health"
        || path == "/api/state"
        || path == "/api/stream"
        || path == "/api/values"
        || path == "/api/push/phone_battery"
        || path.starts_with("/api/goto/")
        || path.starts_with("/api/shortcut/")
        || path.starts_with("/api/media/")
        || path == "/api/volume"
        || path == "/api/audio"
        || path == "/api/display/brightness"
        || path == "/api/power/plan"
        || path == "/api/deck"
        || path == "/api/pointer"
        || path == "/api/listen"
        || path.starts_with("/api/image/")
        || path == "/api/touch"
        || path == "/api/hold"
        || path == "/api/panel/widget"
        || path == "/api/companion/interact"
        || path == "/api/rules/pause"
        || path == "/api/weather/refresh"
        || path == "/api/weather/search"
        || path == "/api/weather/select"
        || path == "/api/ai/refresh"
}

/// Gera token hexadecimal CSPRNG com prefixo fixo usando `aws_lc_rs::rand::SystemRandom`.
fn generate_ephemeral_hex_token(prefix: &str) -> Result<String, &'static str> {
    let mut raw = [0u8; 20];
    SystemRandom::new()
        .fill(&mut raw)
        .map_err(|_| "csprng_failed")?;
    let mut out = String::with_capacity(prefix.len() + raw.len() * 2);
    out.push_str(prefix);
    for b in raw {
        out.push_str(&format!("{b:02x}"));
    }
    Ok(out)
}

/// Identifica origens confiáveis internas da casca Tauri ou do Companion offline (`https://tokibi.local`).
fn is_trusted_companion_origin(origin_header: Option<&str>) -> bool {
    let Some(raw) = origin_header else {
        return false;
    };
    let clean = raw.trim().to_ascii_lowercase();
    matches!(
        clean.as_str(),
        "tauri://localhost" | "http://tauri.localhost" | "https://tokibi.local"
    )
}

/// Resolve origem CORS permitida sem jamais emitir curinga `*` para sites arbitrários.
fn resolve_allowed_cors_origin(
    origin_header: Option<&str>,
    host_header: Option<&str>,
    is_lan_tls: bool,
) -> Option<String> {
    let clean = origin_header?.trim().to_ascii_lowercase();
    if clean.is_empty() || clean.len() > 128 || clean.contains('\r') || clean.contains('\n') {
        return None;
    }
    if is_trusted_companion_origin(Some(&clean)) {
        return Some(clean);
    }
    let host_val = host_header?.trim().to_ascii_lowercase();
    if !is_lan_tls {
        if is_allowed_loopback_host(&host_val)
            && (clean == format!("http://{host_val}")
                || clean == "http://127.0.0.1"
                || clean == "http://localhost")
        {
            return Some(clean);
        }
    } else if clean == format!("https://{host_val}") {
        return Some(clean);
    }
    None
}

/// Retorna asset estático da UI móvel PWA `12×6` compilada em compile-time (`generated-mobile/`).
///
/// # Parâmetros
/// - `path`: caminho da URI normalizado sem query string (entrada).
///
/// # Retorno
/// Tupla `(content_type, bytes, is_html)` ou `None` quando não for rota de asset companheiro.
fn lookup_mobile_static_asset(path: &str) -> Option<(&'static str, &'static [u8], bool)> {
    Some(match path {
        "/" | "/index.html" => (
            "text/html; charset=utf-8",
            include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"), "/generated-mobile/index.html")),
            true,
        ),
        // Página vazia onde roda o código do cartão HTML personalizado, sem acesso ao Companion nem à rede.
        "/card-frame.html" => (
            "text/html; charset=utf-8",
            include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"), "/generated-mobile/card-frame.html")),
            false,
        ),
        "/mobile.css" => (
            "text/css; charset=utf-8",
            include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"), "/generated-mobile/mobile.css")),
            false,
        ),
        "/mobile.js" => (
            "application/javascript; charset=utf-8",
            include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"), "/generated-mobile/mobile.js")),
            false,
        ),
        "/manifest.webmanifest" => (
            "application/manifest+json; charset=utf-8",
            include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"), "/generated-mobile/manifest.webmanifest")),
            false,
        ),
        "/sw.js" => (
            "application/javascript; charset=utf-8",
            include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"), "/generated-mobile/sw.js")),
            false,
        ),
        "/tokibi-icon-192.png" | "/favicon.ico" => (
            "image/png",
            include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"), "/generated-mobile/tokibi-icon-192.png")),
            false,
        ),
        "/tokibi-icon-512.png" => (
            "image/png",
            include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"), "/generated-mobile/tokibi-icon-512.png")),
            false,
        ),
        _ => return lookup_mobile_sprite(path).map(|bytes| ("image/png", bytes, false)),
    })
}

/// Serve apenas as folhas de animação empacotadas. `path` deve coincidir com um nome completo da lista.
fn lookup_mobile_sprite(path: &str) -> Option<&'static [u8]> {
    macro_rules! embedded_sprites {
        ($($file:literal),+ $(,)?) => {
            match path {
                $(concat!("/sprites/", $file) => Some(include_bytes!(concat!(
                    env!("CARGO_MANIFEST_DIR"), "/generated-mobile/sprites/", $file
                ))),)+
                _ => None,
            }
        };
    }
    embedded_sprites!(
        "tokibi_maguinho_marfim_solar_64_idle_grid.png",
        "tokibi_maguinho_marfim_solar_64_dancing_grid.png",
        "tokibi_maguinho_marfim_solar_64_working_grid.png",
        "tokibi_maguinho_marfim_solar_64_cast_grid.png",
        "tokibi_maguinho_marfim_solar_64_sleeping_grid.png",
        "tokibi_maguinho_musgo_relicario_64_idle_grid.png",
        "tokibi_maguinho_musgo_relicario_64_dancing_grid.png",
        "tokibi_maguinho_musgo_relicario_64_working_grid.png",
        "tokibi_maguinho_musgo_relicario_64_cast_grid.png",
        "tokibi_maguinho_musgo_relicario_64_sleeping_grid.png",
        "tokibi_maguinho_obsidiana_arcana_64_idle_grid.png",
        "tokibi_maguinho_obsidiana_arcana_64_dancing_grid.png",
        "tokibi_maguinho_obsidiana_arcana_64_working_grid.png",
        "tokibi_maguinho_obsidiana_arcana_64_cast_grid.png",
        "tokibi_maguinho_obsidiana_arcana_64_sleeping_grid.png",
        "tokibi_maguinho_carmesim_forja_64_idle_grid.png",
        "tokibi_maguinho_carmesim_forja_64_dancing_grid.png",
        "tokibi_maguinho_carmesim_forja_64_working_grid.png",
        "tokibi_maguinho_carmesim_forja_64_cast_grid.png",
        "tokibi_maguinho_carmesim_forja_64_sleeping_grid.png",
        "tokibi_pearl_64_idle_grid.png",
        "tokibi_obsidian_64_idle_grid.png",
        "tokibi_64_idle_grid.png",
    )
}

/// Escreve resposta estática HTTP/1.1 para os arquivos do Companion Mobile com cabeçalhos restritivos.
fn write_static_response<W: Write>(
    writer: &mut W,
    content_type: &str,
    body_bytes: &[u8],
    is_html: bool,
) -> std::io::Result<()> {
    let csp = if is_html {
        "Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'\r\n"
    } else if content_type.starts_with("text/html") {
        "Content-Security-Policy: sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'; base-uri 'none'; frame-ancestors 'self'\r\n"
    } else {
        ""
    };
    let header = format!(
        "HTTP/1.1 200 OK\r\n\
         Content-Type: {content_type}\r\n\
         Content-Length: {}\r\n\
         {csp}\
         Cache-Control: no-store\r\n\
         X-Content-Type-Options: nosniff\r\n\
         Connection: close\r\n\r\n",
        body_bytes.len()
    );
    writer.write_all(header.as_bytes())?;
    writer.write_all(body_bytes)?;
    writer.flush()
}

/// Responde preflight CORS `OPTIONS` mantendo cabeçalhos estritamente limitados à origem autorizada.
fn write_cors_preflight_response<W: Write>(
    writer: &mut W,
    cors_origin: Option<&str>,
) -> std::io::Result<()> {
    let mut header = String::from(
        "HTTP/1.1 204 No Content\r\n\
         Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS\r\n\
         Access-Control-Allow-Headers: Authorization, Content-Type\r\n\
         Access-Control-Max-Age: 600\r\n\
         Content-Length: 0\r\n\
         Connection: close\r\n",
    );
    if let Some(origin) = cors_origin {
        header.push_str(&format!(
            "Access-Control-Allow-Origin: {origin}\r\nVary: Origin\r\n"
        ));
    }
    header.push_str("\r\n");
    writer.write_all(header.as_bytes())?;
    writer.flush()
}

/// Escreve resposta JSON padrão HTTP/1.1 `Connection: close` e cabeçalhos defensivos sem CORS aberto.
fn write_json_response<W: Write>(
    writer: &mut W,
    status_code: u16,
    reason: &str,
    payload: &Value,
    www_authenticate: Option<&str>,
    cors_origin: Option<&str>,
) -> std::io::Result<()> {
    let body_bytes = serde_json::to_vec(payload).unwrap_or_else(|_| b"{}".to_vec());
    let mut header = format!(
        "HTTP/1.1 {status_code} {reason}\r\n\
         Content-Type: application/json; charset=utf-8\r\n\
         Content-Length: {}\r\n\
         Cache-Control: no-store\r\n\
         X-Content-Type-Options: nosniff\r\n\
         Connection: close\r\n",
        body_bytes.len()
    );
    if let Some(origin) = cors_origin {
        header.push_str(&format!(
            "Access-Control-Allow-Origin: {origin}\r\nVary: Origin\r\n"
        ));
    }
    if let Some(auth_challenge) = www_authenticate {
        header.push_str(&format!("WWW-Authenticate: {auth_challenge}\r\n"));
    }
    header.push_str("\r\n");
    writer.write_all(header.as_bytes())?;
    writer.write_all(&body_bytes)?;
    writer.flush()
}

/// Resposta rápida `503 Service Unavailable` caso o limite de workers paralelos seja atingido.
/// Indica se o cliente já fechou a conexão (FIN/RST), sem consumir bytes.
///
/// Usa `peek` em modo não bloqueante e restaura o modo bloqueante antes de voltar. Só deve ser chamada
/// pela thread que atende a conexão, enquanto ela não lê nem escreve no socket.
fn tcp_peer_closed(stream: &TcpStream) -> bool {
    if stream.set_nonblocking(true).is_err() {
        return false;
    }
    let mut byte = [0u8; 1];
    let closed = match stream.peek(&mut byte) {
        Ok(0) => true,
        Ok(_) => false,
        Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => false,
        Err(e) if e.kind() == std::io::ErrorKind::Interrupted => false,
        Err(_) => true,
    };
    let _ = stream.set_nonblocking(false);
    closed
}

fn send_plain_http_busy(mut stream: TcpStream) -> std::io::Result<()> {
    let _ = stream.set_write_timeout(Some(Duration::from_secs(1)));
    let payload = json!({ "ok": false, "error": "server_busy" });
    write_json_response(&mut stream, 503, "Service Unavailable", &payload, None, None)
}

/// Converte payload HTTP textual ou JSON recebido em `/api/push/<key>` em registro seguro para o Core.
///
/// # Parâmetros
/// - `key`: nome sanitizado da métrica na rota (entrada).
/// - `body`: bytes brutos já limitados a `16 KiB` (entrada).
/// - `query_ttl`: TTL opcional recebido por `?ttl=...` na URL (entrada).
/// - `now_epoch`: instante UNIX atual em segundos (entrada).
/// - `stamp`: texto formatado de data/hora local (entrada).
pub(crate) fn parse_push_http_body(
    key: &str,
    body: &[u8],
    query_ttl: Option<u32>,
    now_epoch: i64,
    stamp: &str,
) -> Result<GadgetsWebhookValueV1, &'static str> {
    let raw_text = std::str::from_utf8(body).map_err(|_| "webhook_invalid_utf8")?;
    let trimmed = raw_text.trim();
    if trimmed.is_empty() {
        return Err("webhook_body_empty");
    }

    if trimmed.starts_with('{') || trimmed.starts_with('[') {
        if let Ok(val) = serde_json::from_str::<Value>(trimmed) {
            match val {
                Value::Array(items) => {
                    let joined: Vec<String> = items
                        .into_iter()
                        .take(4)
                        .filter_map(|el| json_scalar_to_text(&el))
                        .collect();
                    let display = joined.join(" · ");
                    return build_sanitized_webhook_value(
                        key,
                        &display,
                        "",
                        "lista",
                        "info",
                        query_ttl,
                        now_epoch,
                        stamp,
                    );
                }
                Value::Object(obj) => {
                    let raw_val = obj
                        .get("value")
                        .or_else(|| obj.get("text"))
                        .or_else(|| obj.get("status"))
                        .or_else(|| obj.get("label"))
                        .and_then(json_scalar_to_text)
                        .unwrap_or_default();
                    let raw_unit = obj
                        .get("unit")
                        .and_then(Value::as_str)
                        .unwrap_or_default();
                    let raw_sub = obj
                        .get("sub")
                        .or_else(|| obj.get("subtitle"))
                        .and_then(Value::as_str)
                        .unwrap_or_default();
                    let raw_level = obj
                        .get("level")
                        .and_then(Value::as_str)
                        .unwrap_or_default();
                    let body_ttl = obj
                        .get("ttl")
                        .and_then(Value::as_u64)
                        .and_then(|v| u32::try_from(v).ok());
                    return build_sanitized_webhook_value(
                        key,
                        &raw_val,
                        raw_unit,
                        raw_sub,
                        raw_level,
                        query_ttl.or(body_ttl),
                        now_epoch,
                        stamp,
                    );
                }
                other => {
                    let scalar = json_scalar_to_text(&other).unwrap_or_default();
                    return build_sanitized_webhook_value(
                        key,
                        &scalar,
                        "",
                        "",
                        "info",
                        query_ttl,
                        now_epoch,
                        stamp,
                    );
                }
            }
        }
    }

    build_sanitized_webhook_value(
        key,
        trimmed,
        "",
        "http",
        "ok",
        query_ttl,
        now_epoch,
        stamp,
    )
}

/// Converte payload textual ou JSON recebido em `/api/notify` em notificação segura.
pub(crate) fn parse_notify_http_body(
    body: &[u8],
    hhmm: &str,
) -> Result<GadgetsNotificationItemV1, &'static str> {
    let raw_text = std::str::from_utf8(body).map_err(|_| "webhook_invalid_utf8")?;
    let trimmed = raw_text.trim();
    if trimmed.is_empty() {
        return Err("webhook_body_empty");
    }

    if trimmed.starts_with('{') {
        if let Ok(Value::Object(obj)) = serde_json::from_str::<Value>(trimmed) {
            let title = obj
                .get("title")
                .and_then(Value::as_str)
                .unwrap_or("Webhook");
            let text = obj
                .get("text")
                .or_else(|| obj.get("message"))
                .or_else(|| obj.get("body"))
                .and_then(json_scalar_to_text)
                .unwrap_or_default();
            let level = obj
                .get("level")
                .and_then(Value::as_str)
                .unwrap_or("info");
            return build_sanitized_notification(title, &text, level, hhmm);
        }
    }

    build_sanitized_notification("Webhook", trimmed, "info", hhmm)
}

/// Converte um nó JSON simples (texto, número ou booleano) para representação textual curta.
fn json_scalar_to_text(value: &Value) -> Option<String> {
    match value {
        Value::String(s) => Some(s.clone()),
        Value::Number(n) => Some(n.to_string()),
        Value::Bool(b) => Some(if *b { "true".to_owned() } else { "false".to_owned() }),
        _ => None,
    }
}

/// Descobre o endereço IPv4 privado ativo local via roteamento UDP kernel sem transmitir nenhum pacote na rede.
fn detect_primary_lan_ipv4() -> String {
    let Ok(sock) = UdpSocket::bind("0.0.0.0:0") else {
        return "127.0.0.1".to_owned();
    };
    if sock.connect("192.0.2.1:80").is_ok() {
        if let Ok(SocketAddr::V4(v4)) = sock.local_addr() {
            let ip = *v4.ip();
            if !ip.is_loopback() && !ip.is_unspecified() && ip.is_private() {
                return ip.to_string();
            }
        }
    }
    "127.0.0.1".to_owned()
}

/// Gera ou recupera chave privada P-256 do Cofre Windows e constrói certificado X.509 v3 DER autoassinado válido.
fn build_self_signed_lan_tls(
    lan_ip: &str,
    persist_in_vault: bool,
) -> Result<LanTlsMaterial, &'static str> {
    let rng = SystemRandom::new();
    let (pkcs8_bytes, key_pair) = load_or_generate_p256_keypair(&rng, persist_in_vault)?;

    let pub_bytes = key_pair.public_key().as_ref();
    let cert_der = encode_x509_v3_self_signed(&key_pair, pub_bytes, &rng, lan_ip)?;
    let fp_digest = digest(&SHA256, &cert_der);
    let fingerprint = format_sha256_colon(fp_digest.as_ref());

    let cert_chain = vec![CertificateDer::from(cert_der)];
    let private_key = PrivateKeyDer::Pkcs8(PrivatePkcs8KeyDer::from(pkcs8_bytes.to_vec()));
    let provider = Arc::new(rustls::crypto::aws_lc_rs::default_provider());
    let server_config = ServerConfig::builder_with_provider(provider)
        .with_safe_default_protocol_versions()
        .map_err(|_| "tls_protocol_config_failed")?
        .with_no_client_auth()
        .with_single_cert(cert_chain, private_key)
        .map_err(|_| "tls_cert_install_failed")?;

    Ok(LanTlsMaterial {
        server_config: Arc::new(server_config),
        fingerprint_sha256: fingerprint,
        bound_lan_ip: lan_ip.to_owned(),
    })
}

/// Carrega chave PKCS#8 Base64 do Cofre Windows ou gera novo par P-256 gravando-o no Cofre quando habilitado.
fn load_or_generate_p256_keypair(
    rng: &SystemRandom,
    persist_in_vault: bool,
) -> Result<(Zeroizing<Vec<u8>>, EcdsaKeyPair), &'static str> {
    if persist_in_vault {
        if let Ok(Some(saved_b64)) = load_lan_tls_pkcs8_b64() {
            if let Ok(decoded) = BASE64_STANDARD.decode(saved_b64.trim().as_bytes()) {
                let guarded = Zeroizing::new(decoded);
                if let Ok(kp) = EcdsaKeyPair::from_pkcs8(&ECDSA_P256_SHA256_ASN1_SIGNING, &guarded)
                {
                    return Ok((guarded, kp));
                }
            }
        }
    }

    let doc = EcdsaKeyPair::generate_pkcs8(&ECDSA_P256_SHA256_ASN1_SIGNING, rng)
        .map_err(|_| "tls_keygen_failed")?;
    let guarded = Zeroizing::new(doc.as_ref().to_vec());
    let kp = EcdsaKeyPair::from_pkcs8(&ECDSA_P256_SHA256_ASN1_SIGNING, &guarded)
        .map_err(|_| "tls_keypair_parse_failed")?;
    if persist_in_vault {
        let encoded_b64 = Zeroizing::new(BASE64_STANDARD.encode(&guarded));
        let _ = save_lan_tls_pkcs8_b64(&encoded_b64);
    }
    Ok((guarded, kp))
}

/// Formata digest SHA-256 em hex maiúsculo separado por dois-pontos para exibição na interface.
fn format_sha256_colon(bytes: &[u8]) -> String {
    bytes
        .iter()
        .map(|b| format!("{b:02X}"))
        .collect::<Vec<_>>()
        .join(":")
}

/// Constrói estrutura ASN.1 DER completa para um certificado X.509 v3 P-256 autoassinado (`localhost` + LAN IP).
fn encode_x509_v3_self_signed(
    key_pair: &EcdsaKeyPair,
    public_key_bytes: &[u8],
    rng: &SystemRandom,
    lan_ip: &str,
) -> Result<Vec<u8>, &'static str> {
    // OIDs fixos padronizados (RFC 5758 / RFC 5480 / RFC 5280)
    const OID_ECDSA_WITH_SHA256: &[u8] = &[0x2A, 0x86, 0x48, 0xCE, 0x3D, 0x04, 0x03, 0x02];
    const OID_EC_PUBLIC_KEY: &[u8] = &[0x2A, 0x86, 0x48, 0xCE, 0x3D, 0x02, 0x01];
    const OID_PRIME256V1: &[u8] = &[0x2A, 0x86, 0x48, 0xCE, 0x3D, 0x03, 0x01, 0x07];
    const OID_COMMON_NAME: &[u8] = &[0x55, 0x04, 0x03];
    const OID_BASIC_CONSTRAINTS: &[u8] = &[0x55, 0x1D, 0x13];
    const OID_KEY_USAGE: &[u8] = &[0x55, 0x1D, 0x0F];
    const OID_EXT_KEY_USAGE: &[u8] = &[0x55, 0x1D, 0x25];
    const OID_SERVER_AUTH: &[u8] = &[0x2B, 0x06, 0x01, 0x05, 0x05, 0x07, 0x03, 0x01];
    const OID_SUBJECT_ALT_NAME: &[u8] = &[0x55, 0x1D, 0x11];

    let mut serial = [0u8; 16];
    rng.fill(&mut serial).map_err(|_| "tls_serial_rng_failed")?;
    serial[0] &= 0x7F;
    if serial[0] == 0 {
        serial[0] = 0x01;
    }

    let sig_alg = der_seq(&der_oid(OID_ECDSA_WITH_SHA256));

    // Name ::= SEQUENCE { SET { SEQUENCE { OID commonName, UTF8String "Tokibi Gadgets Hub LAN" } } }
    let cn_attr = der_seq(&[der_oid(OID_COMMON_NAME), der_tlv(0x0C, b"Tokibi Gadgets Hub LAN")].concat());
    let name_der = der_seq(&der_tlv(0x31, &cn_attr));

    // Validity ::= SEQUENCE { notBefore UTCTime "250101000000Z", notAfter UTCTime "351231235959Z" }
    let validity_der = der_seq(&[der_tlv(0x17, b"250101000000Z"), der_tlv(0x17, b"351231235959Z")].concat());

    // SubjectPublicKeyInfo ::= SEQUENCE { SEQUENCE { ecPublicKey, prime256v1 }, BIT STRING (0 unused || pub) }
    let spki_alg = der_seq(&[der_oid(OID_EC_PUBLIC_KEY), der_oid(OID_PRIME256V1)].concat());
    let mut pub_bits = Vec::with_capacity(1 + public_key_bytes.len());
    pub_bits.push(0x00);
    pub_bits.extend_from_slice(public_key_bytes);
    let spki_der = der_seq(&[spki_alg, der_tlv(0x03, &pub_bits)].concat());

    // Extensions: BasicConstraints(CA=false), KeyUsage(digitalSignature), ExtKeyUsage(serverAuth), SAN
    let ext_basic = der_extension(OID_BASIC_CONSTRAINTS, true, &der_seq(&[]));
    let ext_key_usage = der_extension(OID_KEY_USAGE, true, &der_tlv(0x03, &[0x07, 0x80]));
    let ext_eku = der_extension(OID_EXT_KEY_USAGE, false, &der_seq(&der_oid(OID_SERVER_AUTH)));

    let mut san_items = Vec::new();
    san_items.extend_from_slice(&der_tlv(0x82, b"localhost"));
    san_items.extend_from_slice(&der_tlv(0x87, &[127, 0, 0, 1]));
    if let Ok(parsed_ip) = lan_ip.parse::<Ipv4Addr>() {
        if parsed_ip != Ipv4Addr::LOCALHOST {
            san_items.extend_from_slice(&der_tlv(0x87, &parsed_ip.octets()));
        }
    }
    let ext_san = der_extension(OID_SUBJECT_ALT_NAME, false, &der_seq(&san_items));

    let extensions_seq = der_seq(&[ext_basic, ext_key_usage, ext_eku, ext_san].concat());
    let extensions_ctx = der_tlv(0xA3, &extensions_seq);

    let version_ctx = der_tlv(0xA0, &der_integer(&[0x02]));
    let tbs_inner = [
        version_ctx,
        der_integer(&serial),
        sig_alg.clone(),
        name_der.clone(),
        validity_der,
        name_der,
        spki_der,
        extensions_ctx,
    ]
    .concat();
    let tbs_der = der_seq(&tbs_inner);

    let sig = key_pair
        .sign(rng, &tbs_der)
        .map_err(|_| "tls_cert_sign_failed")?;
    let mut sig_bits = Vec::with_capacity(1 + sig.as_ref().len());
    sig_bits.push(0x00);
    sig_bits.extend_from_slice(sig.as_ref());

    Ok(der_seq(
        &[tbs_der, sig_alg, der_tlv(0x03, &sig_bits)].concat(),
    ))
}

fn der_extension(oid: &[u8], critical: bool, value_der: &[u8]) -> Vec<u8> {
    let mut parts = der_oid(oid);
    if critical {
        parts.extend_from_slice(&der_tlv(0x01, &[0xFF]));
    }
    parts.extend_from_slice(&der_tlv(0x04, value_der));
    der_seq(&parts)
}

fn der_oid(oid_bytes: &[u8]) -> Vec<u8> {
    der_tlv(0x06, oid_bytes)
}

fn der_integer(raw_unsigned: &[u8]) -> Vec<u8> {
    if raw_unsigned.first().is_some_and(|b| *b & 0x80 != 0) {
        let mut padded = Vec::with_capacity(1 + raw_unsigned.len());
        padded.push(0x00);
        padded.extend_from_slice(raw_unsigned);
        der_tlv(0x02, &padded)
    } else {
        der_tlv(0x02, raw_unsigned)
    }
}

fn der_seq(content: &[u8]) -> Vec<u8> {
    der_tlv(0x30, content)
}

fn der_tlv(tag: u8, content: &[u8]) -> Vec<u8> {
    let len = content.len();
    let mut out = Vec::with_capacity(4 + len);
    out.push(tag);
    if len < 0x80 {
        out.push(len as u8);
    } else if len <= 0xFF {
        out.push(0x81);
        out.push(len as u8);
    } else {
        out.push(0x82);
        out.push((len >> 8) as u8);
        out.push(len as u8);
    }
    out.extend_from_slice(content);
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::credential_vault::constant_time_token_eq;
    use rustls::client::danger::{HandshakeSignatureValid, ServerCertVerified, ServerCertVerifier};
    use rustls::pki_types::{ServerName, UnixTime};
    use rustls::{ClientConfig, ClientConnection, DigitallySignedStruct, Error as TlsError, SignatureScheme};
    use std::sync::RwLock;
    use tokibi_core::gadgets_hub::GadgetsHubEngine;

    /// Sink isolado inteiramente em memória para testar HTTP loopback e HTTPS LAN sem tocar o Cofre Windows do usuário.
    struct MockWebhookSink {
        expected_token: &'static str,
        engine: Mutex<GadgetsHubEngine>,
        last_refresh: Mutex<String>,
    }

    impl MockWebhookSink {
        fn new(expected_token: &'static str) -> Self {
            Self {
                expected_token,
                engine: Mutex::new(GadgetsHubEngine::from_persisted(None)),
                last_refresh: Mutex::new(String::new()),
            }
        }
    }

    impl WebhookCommandSink for MockWebhookSink {
        fn state_snapshot_json(&self) -> Result<Value, &'static str> {
            let guard = self.engine.lock().map_err(|_| "lock")?;
            Ok(json!({
                "contract": GADGETS_HUB_CONTRACT_ID,
                "schemaVersion": GADGETS_HUB_SCHEMA_VERSION,
                "activePageId": guard.active_page_id(),
                "webhooks": guard.webhooks(),
                "notifications": guard.notifications(),
            }))
        }

        fn apply_push(&self, item: GadgetsWebhookValueV1) -> Result<(), &'static str> {
            let mut guard = self.engine.lock().map_err(|_| "lock")?;
            guard.record_webhook_value(item);
            Ok(())
        }

        fn delete_push(&self, key: Option<&str>) -> Result<bool, &'static str> {
            let mut guard = self.engine.lock().map_err(|_| "lock")?;
            Ok(match key {
                Some(k) => guard.delete_webhook_value(k),
                None => {
                    guard.clear_webhook_values();
                    true
                }
            })
        }

        fn apply_notify(&self, item: GadgetsNotificationItemV1) -> Result<(), &'static str> {
            let mut guard = self.engine.lock().map_err(|_| "lock")?;
            guard.record_notification(item);
            Ok(())
        }

        fn apply_goto(&self, page_id: &str) -> Result<String, &'static str> {
            let mut guard = self.engine.lock().map_err(|_| "lock")?;
            guard.set_active_page(page_id)
        }

        fn apply_shortcut(&self, shortcut_id: &str) -> Result<String, &'static str> {
            let mut guard = self.engine.lock().map_err(|_| "lock")?;
            let sc = guard.trigger_shortcut(shortcut_id)?;
            Ok(sc.label)
        }

        fn apply_refresh(&self, kind: &str) -> Result<(), &'static str> {
            let mut r = self.last_refresh.lock().map_err(|_| "lock")?;
            *r = kind.to_owned();
            Ok(())
        }

        fn verify_bearer_token(&self, candidate: &str) -> Result<bool, &'static str> {
            Ok(constant_time_token_eq(candidate, self.expected_token))
        }

        fn verify_ai_hook_token(&self, candidate: &str) -> bool {
            constant_time_token_eq(candidate, "tokibi_hook_test_token_123456")
        }

        fn apply_ai_hook_event(&self, raw_body: &[u8]) -> Result<(), &'static str> {
            serde_json::from_slice::<Value>(raw_body)
                .map(|_| ())
                .map_err(|_| "ai_hook_payload_invalid")
        }

        fn apply_ai_refresh(&self) -> Result<(), &'static str> {
            Ok(())
        }

        fn apply_media_control(&self, action: &str, _position_sec: Option<u32>) -> Result<bool, &'static str> {
            match action {
                "playpause" | "next" | "prev" | "seek" => Ok(true),
                _ => Err("media_action_invalid"),
            }
        }

        fn apply_volume_control(&self, op: Option<&str>, level: Option<u8>) -> Result<bool, &'static str> {
            if op.is_none() && level.is_none() {
                return Err("volume_invalid_request");
            }
            Ok(true)
        }

        fn apply_companion_interact(&self) -> Result<(), &'static str> {
            Ok(())
        }

        fn apply_rules_pause(&self, paused: Option<bool>) -> Result<Option<i64>, &'static str> {
            let mut guard = self.engine.lock().map_err(|_| "lock")?;
            let next = paused.unwrap_or(true);
            guard.set_rules_paused(next, 1_700_000_000);
            Ok(if next { Some(1_700_003_600) } else { None })
        }

        fn apply_audio_control(&self, _cmd: GadgetsAudioControlCommandV1) -> Result<(), &'static str> {
            Ok(())
        }

        fn apply_display_brightness(&self, _monitor_id: &str, _percent: u8) -> Result<(), &'static str> {
            Ok(())
        }

        fn apply_power_plan(&self, _plan_guid: &str) -> Result<(), &'static str> {
            Ok(())
        }

        fn apply_deck_command(&self, _cmd: GadgetsDeckCommandV1) -> Result<String, &'static str> {
            Ok("deck_ok".to_owned())
        }

        fn apply_pointer(&self, input: &GadgetsPointerInputV1) -> Result<(), &'static str> {
            if input.widget_id == "pad" { Ok(()) } else { Err("pc_control_not_allowed") }
        }

        fn apply_weather_refresh(&self) -> Result<(), &'static str> {
            Ok(())
        }

        fn apply_weather_search(&self, query: &str) -> Result<Value, &'static str> {
            Ok(json!({
                "ok": true,
                "candidates": [{
                    "name": sanitize_plain_text(query, 40),
                    "region": "SP",
                    "countryCode": "BR",
                    "latitude": -23.5475,
                    "longitude": -46.6361,
                }]
            }))
        }

        fn apply_weather_select(
            &self,
            mode: &str,
            _city: Option<WeatherCityCandidate>,
        ) -> Result<(), &'static str> {
            if mode == "auto" || mode == "manual" {
                Ok(())
            } else {
                Err("weather_location_mode_invalid")
            }
        }
    }

    /// Verificador TLS de teste que aceita apenas certificado cujo SHA-256 coincida com o gerado na sessão.
    #[derive(Debug)]
    struct PinnedFingerprintVerifier {
        expected_fp_hex: RwLock<String>,
    }

    impl ServerCertVerifier for PinnedFingerprintVerifier {
        fn verify_server_cert(
            &self,
            end_entity: &CertificateDer<'_>,
            _intermediates: &[CertificateDer<'_>],
            _server_name: &ServerName<'_>,
            _ocsp_response: &[u8],
            _now: UnixTime,
        ) -> Result<ServerCertVerified, TlsError> {
            let fp = format_sha256_colon(digest(&SHA256, end_entity.as_ref()).as_ref());
            let expected = self.expected_fp_hex.read().unwrap().clone();
            if fp == expected {
                Ok(ServerCertVerified::assertion())
            } else {
                Err(TlsError::General("fingerprint_mismatch".to_owned()))
            }
        }

        fn verify_tls12_signature(
            &self,
            message: &[u8],
            cert: &CertificateDer<'_>,
            dss: &DigitallySignedStruct,
        ) -> Result<HandshakeSignatureValid, TlsError> {
            rustls::crypto::verify_tls12_signature(
                message,
                cert,
                dss,
                &rustls::crypto::aws_lc_rs::default_provider().signature_verification_algorithms,
            )
        }

        fn verify_tls13_signature(
            &self,
            message: &[u8],
            cert: &CertificateDer<'_>,
            dss: &DigitallySignedStruct,
        ) -> Result<HandshakeSignatureValid, TlsError> {
            rustls::crypto::verify_tls13_signature(
                message,
                cert,
                dss,
                &rustls::crypto::aws_lc_rs::default_provider().signature_verification_algorithms,
            )
        }

        fn supported_verify_schemes(&self) -> Vec<SignatureScheme> {
            rustls::crypto::aws_lc_rs::default_provider()
                .signature_verification_algorithms
                .supported_schemes()
        }
    }

    fn build_http_post_req(path: &str, host: &str, auth_bearer: Option<&str>, body: &str) -> Vec<u8> {
        let mut req = format!(
            "POST {path} HTTP/1.1\r\nHost: {host}\r\nContent-Length: {}\r\n",
            body.len()
        );
        if let Some(tok) = auth_bearer {
            req.push_str(&format!("Authorization: Bearer {tok}\r\n"));
        }
        req.push_str("\r\n");
        req.push_str(body);
        req.into_bytes()
    }

    fn send_raw_http_over_tcp(port: u16, req_bytes: &[u8]) -> String {
        let mut sock = TcpStream::connect(("127.0.0.1", port)).expect("connect loopback");
        sock.set_read_timeout(Some(Duration::from_secs(3))).ok();
        sock.write_all(req_bytes).unwrap();
        let mut out = Vec::new();
        let _ = sock.read_to_end(&mut out);
        String::from_utf8_lossy(&out).into_owned()
    }

    fn send_raw_https_over_tls(port: u16, expected_fp: &str, req_bytes: &[u8]) -> String {
        let provider = Arc::new(rustls::crypto::aws_lc_rs::default_provider());
        let verifier = Arc::new(PinnedFingerprintVerifier {
            expected_fp_hex: RwLock::new(expected_fp.to_owned()),
        });
        let cfg = Arc::new(
            ClientConfig::builder_with_provider(provider)
                .with_safe_default_protocol_versions()
                .unwrap()
                .dangerous()
                .with_custom_certificate_verifier(verifier)
                .with_no_client_auth(),
        );
        let server_name = ServerName::try_from("localhost").unwrap();
        let conn = ClientConnection::new(cfg, server_name).unwrap();
        let tcp = TcpStream::connect(("127.0.0.1", port)).expect("connect tls");
        tcp.set_read_timeout(Some(Duration::from_secs(3))).ok();
        let mut tls = StreamOwned::new(conn, tcp);
        tls.write_all(req_bytes).unwrap();
        tls.flush().unwrap();
        let mut out = Vec::new();
        let _ = tls.read_to_end(&mut out);
        String::from_utf8_lossy(&out).into_owned()
    }

    #[test]
    fn so_o_trackpad_reaproveita_a_conexao() {
        let srv = WebhookServerHandle::start(
            WebhookListenerTarget { loopback_port: 0, lan_enabled: false, lan_port: 0, persist_tls_key_in_vault: false },
            Arc::new(MockWebhookSink::new("tkb_wh_test_secret_123456")) as Arc<dyn WebhookCommandSink>,
            OperationalLogger::unavailable(),
        );
        let mut tcp = TcpStream::connect(("127.0.0.1", srv.current_status().loopback_port)).unwrap();
        let mut send = |path: &str, body: &str| {
            tcp.write_all(&build_http_post_req(path, "127.0.0.1", None, body)).unwrap();
            let mut out = [0_u8; 1024];
            let size = tcp.read(&mut out).unwrap();
            String::from_utf8_lossy(&out[..size]).into_owned()
        };
        let step = r#"{"widgetId":"pad","steps":[{"dx":4,"act":"left"}]}"#;
        // Dois pedidos na mesma conexão; o terceiro é recusado e a encerra.
        assert!(send("/api/pointer", step).contains("Connection: keep-alive"));
        assert!(send("/api/pointer", step).ends_with("{\"ok\":true}"));
        let refused = send("/api/pointer", r#"{"widgetId":"outro","steps":[]}"#);
        assert!(refused.starts_with("HTTP/1.1 400") && refused.contains("Connection: close"));
        srv.shutdown();
    }

    #[test]
    fn servidor_loopback_e_https_lan_processam_push_notify_goto_bloqueiam_csrf_e_validam_bearer() {
        let sink = Arc::new(MockWebhookSink::new("tkb_wh_test_secret_123456"));
        let logger = OperationalLogger::unavailable();
        let srv = WebhookServerHandle::start(
            WebhookListenerTarget {
                loopback_port: 0,
                lan_enabled: true,
                lan_port: 0,
                persist_tls_key_in_vault: false,
            },
            Arc::clone(&sink) as Arc<dyn WebhookCommandSink>,
            logger,
        );

        let st = srv.current_status();
        assert!(st.loopback_active, "Loopback HTTP deve subir na porta efêmera");
        assert!(st.lan_active, "HTTPS LAN deve subir quando lan_enabled=true");
        assert!(!st.lan_cert_fingerprint.is_empty());

        // 1. POST /api/push/temperature via loopback local grava valor sanitizado + TTL e GET lê com segurança
        let resp_push = send_raw_http_over_tcp(
            st.loopback_port,
            b"POST /api/push/temperature?ttl=600 HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Length: 4\r\n\r\n21.5",
        );
        assert!(resp_push.starts_with("HTTP/1.1 200 OK"), "Esperado 200 em /api/push: {resp_push}");
        assert!(resp_push.contains("\"valueDisplay\":\"21.5\""));

        let resp_get_push = send_raw_http_over_tcp(
            st.loopback_port,
            b"GET /api/push/temperature HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n",
        );
        assert!(resp_get_push.starts_with("HTTP/1.1 200 OK"), "GET /api/push/temperature deve consultar valor: {resp_get_push}");
        assert!(resp_get_push.contains("\"exists\":true"));
        assert!(resp_get_push.contains("\"valueDisplay\":\"21.5\""));

        let resp_get_notify = send_raw_http_over_tcp(
            st.loopback_port,
            b"GET /api/notify HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n",
        );
        assert!(resp_get_notify.starts_with("HTTP/1.1 405 Method Not Allowed"));

        // 2. DNS rebinding / Origin / Sec-Fetch-Site malicioso no loopback é rejeitado com 403
        let resp_evil_host = send_raw_http_over_tcp(
            st.loopback_port,
            b"POST /api/goto/music HTTP/1.1\r\nHost: evil.attacker.example\r\nContent-Length: 0\r\n\r\n",
        );
        assert!(resp_evil_host.starts_with("HTTP/1.1 403 Forbidden"));

        let resp_csrf = send_raw_http_over_tcp(
            st.loopback_port,
            b"POST /api/goto/music HTTP/1.1\r\nHost: 127.0.0.1\r\nOrigin: https://evil.example\r\nContent-Length: 0\r\n\r\n",
        );
        assert!(resp_csrf.starts_with("HTTP/1.1 403 Forbidden"));

        let resp_sec_fetch = send_raw_http_over_tcp(
            st.loopback_port,
            b"POST /api/goto/music HTTP/1.1\r\nHost: 127.0.0.1\r\nSec-Fetch-Site: cross-site\r\nContent-Length: 0\r\n\r\n",
        );
        assert!(resp_sec_fetch.starts_with("HTTP/1.1 403 Forbidden"));

        // 3. HTTPS TLS LAN rejeita sem token (401) e aceita Bearer válido para /api/notify + /api/goto
        let tls_unauth = send_raw_https_over_tls(
            st.lan_port,
            &st.lan_cert_fingerprint,
            &build_http_post_req("/api/notify", "localhost", None, "{\"title\":\"CI\",\"text\":\"OK\"}"),
        );
        assert!(tls_unauth.starts_with("HTTP/1.1 401 Unauthorized"), "Esperado 401 sem Bearer: {tls_unauth}");

        let tls_notify = send_raw_https_over_tls(
            st.lan_port,
            &st.lan_cert_fingerprint,
            &build_http_post_req(
                "/api/notify",
                "localhost",
                Some("tkb_wh_test_secret_123456"),
                "{\"title\":\"Deploy\",\"text\":\"OK\",\"level\":\"ok\"}",
            ),
        );
        assert!(tls_notify.starts_with("HTTP/1.1 200 OK"), "Esperado 200 com Bearer no TLS LAN: {tls_notify}");

        let tls_goto = send_raw_https_over_tls(
            st.lan_port,
            &st.lan_cert_fingerprint,
            &build_http_post_req(
                "/api/goto/music",
                "localhost",
                Some("tkb_wh_test_secret_123456"),
                "",
            ),
        );
        assert!(tls_goto.starts_with("HTTP/1.1 200 OK"));

        let state_after = sink.state_snapshot_json().unwrap();
        assert_eq!(state_after["activePageId"], "music");
        assert!(state_after["notifications"].as_array().unwrap().len() >= 1);

        // 3B. Companion Mobile PWA (GET /) e acionamento pareado /api/shortcut/<id>
        let pwa_html = send_raw_http_over_tcp(
            st.loopback_port,
            b"GET / HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n",
        );
        assert!(pwa_html.starts_with("HTTP/1.1 200 OK"));
        assert!(pwa_html.contains("Tokibi Hub Mobile"));
        assert!(pwa_html.contains("apple-mobile-web-app-capable"));

        let pwa_lan_public = send_raw_https_over_tls(
            st.lan_port,
            &st.lan_cert_fingerprint,
            b"GET /manifest.webmanifest HTTP/1.1\r\nHost: localhost\r\n\r\n",
        );
        assert!(pwa_lan_public.starts_with("HTTP/1.1 200 OK"));
        assert!(pwa_lan_public.contains("Tokibi Hub Mobile"));

        let tls_sc = send_raw_https_over_tls(
            st.lan_port,
            &st.lan_cert_fingerprint,
            &build_http_post_req(
                "/api/shortcut/terminal",
                "localhost",
                Some("tkb_wh_test_secret_123456"),
                "",
            ),
        );
        assert!(tls_sc.starts_with("HTTP/1.1 200 OK"), "Esperado 200 em /api/shortcut/terminal: {tls_sc}");

        // 3C. CORS preflight OPTIONS em LAN (sem Bearer) e Origin confiável https://tokibi.local em loopback
        let tls_options = send_raw_https_over_tls(
            st.lan_port,
            &st.lan_cert_fingerprint,
            b"OPTIONS /api/state HTTP/1.1\r\nHost: localhost\r\nOrigin: https://tokibi.local\r\nAccess-Control-Request-Method: GET\r\nAccess-Control-Request-Headers: Authorization\r\n\r\n",
        );
        assert!(tls_options.starts_with("HTTP/1.1 204 No Content"), "OPTIONS preflight não deve exigir Bearer: {tls_options}");
        assert!(tls_options.contains("Access-Control-Allow-Origin: https://tokibi.local"));

        let loop_tokibi_origin = send_raw_http_over_tcp(
            st.loopback_port,
            b"GET /api/state HTTP/1.1\r\nHost: 127.0.0.1\r\nOrigin: https://tokibi.local\r\nSec-Fetch-Site: cross-site\r\n\r\n",
        );
        assert!(loop_tokibi_origin.starts_with("HTTP/1.1 200 OK"), "https://tokibi.local deve poder consultar loopback: {loop_tokibi_origin}");
        assert!(loop_tokibi_origin.contains("Access-Control-Allow-Origin: https://tokibi.local"));

        // 3D. Ticket QR de uso único (`POST /api/pair`) emite sessão escopada `tkb_mob_` e revoga corretamente
        let (pair_code, _ip, _fp, _lan_port) = srv.issue_qr_pairing_ticket().expect("ticket QR");
        let pair_body = format!("{{\"code\":\"{pair_code}\"}}");
        let pair_ok = send_raw_https_over_tls(
            st.lan_port,
            &st.lan_cert_fingerprint,
            &build_http_post_req("/api/pair", "localhost", None, &pair_body),
        );
        assert!(pair_ok.starts_with("HTTP/1.1 200 OK"), "POST /api/pair deve emitir sessionToken: {pair_ok}");
        let pair_json_str = pair_ok.split("\r\n\r\n").nth(1).unwrap_or("{}");
        let pair_json: Value = serde_json::from_str(pair_json_str).unwrap();
        let mob_tok = pair_json["sessionToken"].as_str().unwrap();
        assert!(mob_tok.starts_with("tkb_mob_"));

        let pair_reuse = send_raw_https_over_tls(
            st.lan_port,
            &st.lan_cert_fingerprint,
            &build_http_post_req("/api/pair", "localhost", None, &pair_body),
        );
        assert!(pair_reuse.starts_with("HTTP/1.1 401 Unauthorized"), "Ticket QR deve ser uso único");

        let mob_state = send_raw_https_over_tls(
            st.lan_port,
            &st.lan_cert_fingerprint,
            format!("GET /api/state HTTP/1.1\r\nHost: localhost\r\nAuthorization: Bearer {mob_tok}\r\n\r\n").as_bytes(),
        );
        assert!(mob_state.starts_with("HTTP/1.1 200 OK"), "Token móvel escopado deve ler /api/state");

        let mob_admin = send_raw_https_over_tls(
            st.lan_port,
            &st.lan_cert_fingerprint,
            &build_http_post_req("/api/notify", "localhost", Some(mob_tok), "{\"title\":\"X\",\"text\":\"Y\"}"),
        );
        assert!(mob_admin.starts_with("HTTP/1.1 401 Unauthorized"), "Token móvel não pode disparar /api/notify");

        srv.revoke_mobile_sessions();
        let mob_revoked = send_raw_https_over_tls(
            st.lan_port,
            &st.lan_cert_fingerprint,
            format!("GET /api/state HTTP/1.1\r\nHost: localhost\r\nAuthorization: Bearer {mob_tok}\r\n\r\n").as_bytes(),
        );
        assert!(mob_revoked.starts_with("HTTP/1.1 401 Unauthorized"), "Token móvel revogado deve falhar com 401");

        // 3E. Rotas de mídia/volume/companion/regras & Stream SSE (/api/stream) + Long-Poll sinceRev
        let media_resp = send_raw_http_over_tcp(
            st.loopback_port,
            b"POST /api/media/playpause HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Length: 0\r\n\r\n",
        );
        assert!(media_resp.starts_with("HTTP/1.1 200 OK"));
        assert!(media_resp.contains("\"applied\":true"));

        let comp_resp = send_raw_http_over_tcp(
            st.loopback_port,
            b"POST /api/companion/interact HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Length: 0\r\n\r\n",
        );
        assert!(comp_resp.starts_with("HTTP/1.1 200 OK"));

        // 3F. Rotas Onda 2 de áudio/deck com payloads camelCase validados via Serde
        let bal_body = r#"{"kind":"channel_balance","leftPercent":75,"rightPercent":100}"#;
        let audio_resp = send_raw_http_over_tcp(
            st.loopback_port,
            &build_http_post_req("/api/audio", "127.0.0.1", None, bal_body),
        );
        assert!(audio_resp.starts_with("HTTP/1.1 200 OK"), "Esperado 200 em /api/audio: {audio_resp}");

        let deck_body = r#"{"kind":"dev_task_action","taskId":"tokibi_core_test","op":"run"}"#;
        let deck_resp = send_raw_http_over_tcp(
            st.loopback_port,
            &build_http_post_req("/api/deck", "127.0.0.1", None, deck_body),
        );
        assert!(deck_resp.starts_with("HTTP/1.1 200 OK"), "Esperado 200 em /api/deck: {deck_resp}");
        assert!(deck_resp.contains("\"deck_ok\""));

        assert!(is_allowed_mobile_session_route("/api/weather/refresh"));
        assert!(is_allowed_mobile_session_route("/api/weather/search"));
        assert!(is_allowed_mobile_session_route("/api/weather/select"));

        let wx_refresh_resp = send_raw_http_over_tcp(
            st.loopback_port,
            b"POST /api/weather/refresh HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Length: 0\r\n\r\n",
        );
        assert!(wx_refresh_resp.starts_with("HTTP/1.1 200 OK"), "Esperado 200 em /api/weather/refresh: {wx_refresh_resp}");

        let wx_search_resp = send_raw_http_over_tcp(
            st.loopback_port,
            &build_http_post_req("/api/weather/search", "127.0.0.1", None, r#"{"query":"Curitiba"}"#),
        );
        assert!(wx_search_resp.starts_with("HTTP/1.1 200 OK"), "Esperado 200 em /api/weather/search: {wx_search_resp}");
        assert!(wx_search_resp.contains("\"Curitiba\""));

        let wx_select_resp = send_raw_http_over_tcp(
            st.loopback_port,
            &build_http_post_req("/api/weather/select", "127.0.0.1", None, r#"{"mode":"auto"}"#),
        );
        assert!(wx_select_resp.starts_with("HTTP/1.1 200 OK"), "Esperado 200 em /api/weather/select: {wx_select_resp}");

        assert!(is_allowed_mobile_session_route("/api/ai/refresh"));
        for route in ["/api/image/0000000a", "/api/listen", "/api/touch", "/api/hold", "/api/pointer"] {
            assert!(is_allowed_mobile_session_route(route), "{route}");
        }
        assert!(!is_allowed_mobile_session_route("/api/ai/hook"));
        assert!(!is_allowed_mobile_session_route("/api/ai/permission"));
        let hook_unauth = send_raw_http_over_tcp(
            st.loopback_port,
            &build_http_post_req("/api/ai/hook", "127.0.0.1", None, r#"{"provider":"codex"}"#),
        );
        assert!(hook_unauth.starts_with("HTTP/1.1 401"), "Esperado 401 sem token hook: {hook_unauth}");

        let hook_body = r#"{"provider":"codex","eventKind":"Stop","projectLabel":"demo"}"#;
        let hook_req = format!(
            "POST /api/ai/hook HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nX-Tokibi-Hook-Token: tokibi_hook_test_token_123456\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
            hook_body.len(),
            hook_body
        );
        let hook_ok = send_raw_http_over_tcp(st.loopback_port, hook_req.as_bytes());
        assert!(hook_ok.starts_with("HTTP/1.1 200 OK"), "Esperado 200 em /api/ai/hook autenticado: {hook_ok}");

        let ai_refresh_ok = send_raw_http_over_tcp(
            st.loopback_port,
            b"POST /api/ai/refresh HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Length: 0\r\n\r\n",
        );
        assert!(ai_refresh_ok.starts_with("HTTP/1.1 200 OK"), "Esperado 200 em /api/ai/refresh: {ai_refresh_ok}");

        // Lê cabeçalho e evento inicial do stream SSE em loop até fechar o frame sem depender de leitura única.
        let mut sse_sock = TcpStream::connect(("127.0.0.1", st.loopback_port)).expect("connect sse");
        sse_sock.set_read_timeout(Some(Duration::from_secs(2))).ok();
        sse_sock
            .write_all(b"GET /api/stream HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n")
            .unwrap();
        let mut sse_head = String::new();
        let mut sse_chunk = [0u8; 2048];
        // Acumula leituras limitadas do socket SSE até receber o bloco `event: state` completo ou esgotar tentativas.
        for _ in 0..8 {
            match sse_sock.read(&mut sse_chunk) {
                Ok(0) => break,
                Ok(n) => {
                    sse_head.push_str(&String::from_utf8_lossy(&sse_chunk[..n]));
                    if sse_head.contains("event: state") && sse_head.contains("data: ") {
                        break;
                    }
                }
                Err(_) => break,
            }
        }
        assert!(sse_head.contains("text/event-stream"), "Esperado header SSE: {sse_head}");
        assert!(sse_head.contains("event: state"), "Esperado evento inicial SSE: {sse_head}");
        drop(sse_sock);

        // Long-poll sinceRev deve acordar imediatamente quando outra requisição mutar estado
        let cur_rev = srv.current_state_revision();
        let lp_port = st.loopback_port;
        let lp_handle = std::thread::spawn(move || {
            send_raw_http_over_tcp(
                lp_port,
                format!("GET /api/state?sinceRev={cur_rev} HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n").as_bytes(),
            )
        });
        std::thread::sleep(Duration::from_millis(60));
        let _ = send_raw_http_over_tcp(
            st.loopback_port,
            b"POST /api/companion/interact HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Length: 0\r\n\r\n",
        );
        let lp_resp = lp_handle.join().unwrap();
        assert!(lp_resp.starts_with("HTTP/1.1 200 OK"), "Long-poll sinceRev deve retornar 200: {lp_resp}");
        assert!(lp_resp.contains("\"stateRevision\""));

        // 4. Desligar LAN fecha listener TLS imediatamente mantendo loopback intacto
        srv.reconfigure(WebhookListenerTarget {
            loopback_port: st.loopback_port,
            lan_enabled: false,
            lan_port: 0,
            persist_tls_key_in_vault: false,
        });
        let st_off = srv.current_status();
        assert!(st_off.loopback_active);
        assert!(!st_off.lan_active);

        srv.shutdown();
    }
}
