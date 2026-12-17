//! Quadro de agentes do ESP32 Deck: resume as sessões vistas pelos hooks e codifica o pacote `0x06`.
//!
//! Só usa a biblioteca padrão. O app alimenta o quadro a cada evento de hook; a ponte USB pede o pacote
//! a cada envio. Cada agente vira um "Diabrete" na Enseada da placa (um barco por sessão).

use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};

use crate::agent_approval::{encode_tkb1, json_escape};

/// Tipo do pacote TKB1 PC -> deck com o resumo dos agentes.
pub const ESP32_PKT_AGENTS: u8 = 0x06;
/// Máximo de agentes enviados (a Enseada da ES3C35P mostra 8 por página; o baralho mostra 12).
pub const DECK_MAX_AGENTS: usize = 12;
/// Sessões sem evento por mais tempo que isto saem do quadro.
const DROP_AFTER_SEC: i64 = 60 * 60;
/// Trabalhando sem notícias por este tempo vira "descansando".
const WORK_STALE_SEC: i64 = 5 * 60;
/// "Terminou" some para "descansando" depois deste tempo.
const DONE_STALE_SEC: i64 = 10 * 60;
/// Nível exibido enquanto o app não calcula o nível por tokens (porte "kid": já usa chapéu).
pub const DEFAULT_AGENT_LEVEL: u8 = 12;

/// Estado resumido de um agente na Enseada.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DeckStatus {
    Wait,
    Error,
    Done,
    Work,
    Idle,
}

impl DeckStatus {
    /// Código curto enviado à placa.
    pub fn code(self) -> &'static str {
        match self {
            DeckStatus::Wait => "wait",
            DeckStatus::Error => "error",
            DeckStatus::Done => "done",
            DeckStatus::Work => "work",
            DeckStatus::Idle => "idle",
        }
    }

    fn rank(self) -> u8 {
        match self {
            DeckStatus::Wait => 0,
            DeckStatus::Error => 1,
            DeckStatus::Done => 2,
            DeckStatus::Work => 3,
            DeckStatus::Idle => 4,
        }
    }
}

/// Transformação de um evento de hook em estado do agente. `None` = a sessão acabou.
pub fn status_for_event(event_kind: &str) -> Option<(DeckStatus, &'static str, &'static str)> {
    let lower = event_kind.trim().to_ascii_lowercase();
    if lower == "sessionend" {
        return None;
    }
    // (estado, pose do Diabrete, texto curto)
    Some(if lower.contains("permission") {
        (DeckStatus::Wait, "wait", "pede permissao")
    } else if lower.contains("idle_prompt") {
        (DeckStatus::Done, "party", "terminou")
    } else {
        match lower.as_str() {
            "userpromptsubmit" | "beforeagent" => (DeckStatus::Work, "think", "pensando"),
            "pretooluse" => (DeckStatus::Work, "bash", "usando ferramenta"),
            "posttooluse" => (DeckStatus::Work, "think", "pensando"),
            "stop" | "afteragent" => (DeckStatus::Done, "party", "terminou"),
            "interrupt" => (DeckStatus::Idle, "idle", "interrompido"),
            "notification" => (DeckStatus::Wait, "wait", "quer atencao"),
            _ => (DeckStatus::Idle, "idle", "descansando"),
        }
    })
}

/// Estado de um agente que fica ONLINE enquanto a sessão existe (agentes do OpenBot, sessões persistentes).
///
/// Sem prazos: só os eventos mandam. `SessionStart` = online; trabalho = trabalhando; fim do turno
/// (`Stop`, `idle_prompt`, `interrupt`) = online e parado; `SessionEnd` = saiu (`None`, o barco some).
/// Pedido de permissão ou aviso = esperando você.
pub fn status_for_presence_event(event_kind: &str) -> Option<(DeckStatus, &'static str, &'static str)> {
    let lower = event_kind.trim().to_ascii_lowercase();
    if lower == "sessionend" {
        return None;
    }
    Some(if lower.contains("permission") {
        (DeckStatus::Wait, "wait", "pede permissao")
    } else if lower.contains("idle_prompt") {
        (DeckStatus::Idle, "idle", "online")
    } else {
        match lower.as_str() {
            "userpromptsubmit" | "beforeagent" | "posttooluse" => (DeckStatus::Work, "think", "pensando"),
            "pretooluse" => (DeckStatus::Work, "bash", "usando ferramenta"),
            "notification" => (DeckStatus::Wait, "wait", "quer atencao"),
            // "sessionstart", "stop", "afteragent", "interrupt" e o resto: conectado e parado.
            _ => (DeckStatus::Idle, "idle", "online"),
        }
    })
}

/// Reduz o texto a ASCII imprimível (a fonte da placa não tem acentos) e limita o tamanho.
pub fn ascii_label(raw: &str, max: usize) -> String {
    let mut out = String::new();
    for ch in raw.chars() {
        let mapped = match ch {
            'á' | 'à' | 'â' | 'ã' | 'ä' => 'a',
            'Á' | 'À' | 'Â' | 'Ã' | 'Ä' => 'A',
            'é' | 'è' | 'ê' | 'ë' => 'e',
            'É' | 'È' | 'Ê' | 'Ë' => 'E',
            'í' | 'ì' | 'î' | 'ï' => 'i',
            'Í' | 'Ì' | 'Î' | 'Ï' => 'I',
            'ó' | 'ò' | 'ô' | 'õ' | 'ö' => 'o',
            'Ó' | 'Ò' | 'Ô' | 'Õ' | 'Ö' => 'O',
            'ú' | 'ù' | 'û' | 'ü' => 'u',
            'Ú' | 'Ù' | 'Û' | 'Ü' => 'U',
            'ç' => 'c',
            'Ç' => 'C',
            c if c.is_ascii_graphic() || c == ' ' => c,
            _ => continue,
        };
        if out.chars().count() >= max {
            break;
        }
        out.push(mapped);
    }
    out.trim().to_owned()
}

#[derive(Debug, Clone)]
struct Entry {
    name: String,
    provider: String,
    status: DeckStatus,
    pose: &'static str,
    doing: &'static str,
    first_seen: i64,
    updated: i64,
    level: u8,
    /// Sessão que vale enquanto estiver conectada: não decai por tempo, só sai com `SessionEnd`.
    presence: bool,
}

/// Agente já resolvido para exibição.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DeckAgent {
    pub name: String,
    pub provider: String,
    pub status: DeckStatus,
    pub pose: &'static str,
    pub doing: &'static str,
    pub minutes: u32,
    pub level: u8,
    /// Segundos desde o último evento da sessão (para a tela "Sessões" do app).
    pub idle_sec: u32,
}

/// Último evento de hook recebido (qualquer tipo, inclusive ping), para diagnóstico na tela do app.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct HookStats {
    /// Quantos eventos de hook chegaram desde que o app abriu.
    pub total: u64,
    /// Segundo (epoch) do último evento; 0 = nenhum ainda.
    pub last_at: i64,
    pub last_provider: String,
    pub last_kind: String,
    pub last_project: String,
}

/// Quadro compartilhado entre os hooks (escrita) e a ponte serial (leitura).
#[derive(Default)]
pub struct DeckBoard {
    inner: Mutex<HashMap<String, Entry>>,
    version: AtomicU64,
    hooks: Mutex<HookStats>,
    /// Nomes de agentes online (sessão de hook) que têm pedido esperando você, segundo o leitor do OpenBot.
    wait_overlay: Mutex<Vec<String>>,
}

impl DeckBoard {
    /// Cria um quadro vazio.
    pub fn new() -> Self {
        Self::default()
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, HashMap<String, Entry>> {
        match self.inner.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        }
    }

    /// Contador que aumenta a cada evento registrado; o envio automático usa para reagir sem esperar o ciclo.
    pub fn version(&self) -> u64 {
        self.version.load(Ordering::Relaxed)
    }

    /// Conta um evento de hook recebido (todos, inclusive ping e statusline). Só serve de diagnóstico.
    pub fn note_hook(&self, provider: &str, event_kind: &str, project: &str, now: i64) {
        let mut h = match self.hooks.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        h.total = h.total.saturating_add(1);
        h.last_at = now;
        h.last_provider = ascii_label(provider, 12);
        h.last_kind = ascii_label(event_kind, 32);
        h.last_project = ascii_label(project, 24);
    }

    /// Cópia do contador de eventos de hook.
    pub fn hook_stats(&self) -> HookStats {
        match self.hooks.lock() {
            Ok(g) => g.clone(),
            Err(p) => p.into_inner().clone(),
        }
    }

    /// Registra um evento da sessão. `project` já vem sem caminho (nome da pasta).
    pub fn on_event(&self, provider: &str, session_id: &str, project: &str, event_kind: &str, now: i64) {
        self.record(provider, session_id, project, event_kind, now, false);
    }

    /// Como `on_event`, para sessões que ficam ONLINE (OpenBot): o estado vem só dos eventos, sem prazo
    /// para "terminou", "trabalhando" ou sumir do quadro. Quem tira o barco é o `SessionEnd`.
    pub fn on_presence_event(&self, provider: &str, session_id: &str, project: &str, event_kind: &str, now: i64) {
        self.record(provider, session_id, project, event_kind, now, true);
    }

    fn record(&self, provider: &str, session_id: &str, project: &str, event_kind: &str, now: i64, presence: bool) {
        let key = if session_id.is_empty() {
            format!("{provider}:{project}")
        } else {
            format!("{provider}:{session_id}")
        };
        self.version.fetch_add(1, Ordering::Relaxed);
        let mut map = self.lock();
        let mapped = if presence { status_for_presence_event(event_kind) } else { status_for_event(event_kind) };
        let Some((status, pose, doing)) = mapped else {
            map.remove(&key);
            return;
        };
        let name = ascii_label(project, 14);
        let prev_seen = map.get(&key).map(|e| e.first_seen);
        let prev_name = map.get(&key).map(|e| e.name.clone());
        if map.len() >= 24 && !map.contains_key(&key) {
            if let Some(oldest) = map.iter().min_by_key(|(_, e)| e.updated).map(|(k, _)| k.clone()) {
                map.remove(&oldest);
            }
        }
        map.insert(
            key,
            Entry {
                // "workspace" é o rótulo genérico: não sobrescreve um nome melhor já conhecido.
                name: if name.is_empty() || (name == "workspace" && prev_name.is_some()) {
                    prev_name.unwrap_or_else(|| "agente".to_owned())
                } else {
                    name
                },
                provider: ascii_label(provider, 12),
                status,
                pose,
                doing,
                first_seen: prev_seen.unwrap_or(now),
                updated: now,
                level: DEFAULT_AGENT_LEVEL,
                presence,
            },
        );
    }

    /// Define direto o estado de um agente vindo de uma fonte externa (hoje, o OpenBot), sem passar por hook.
    ///
    /// Só aceita `Wait` ("quer atencao", provado pelo pedido pendente); qualquer outro vira `Idle`
    /// ("descansando"). "Trabalhando", "terminou" e "erro" vêm dos hooks, que são a fonte que prova esses
    /// estados; a fonte externa não consegue provar nenhum deles.
    /// O contador de versão só sobe quando algo muda, para não disparar envio à placa a cada consulta.
    pub fn set_external(&self, provider: &str, id: &str, name: &str, status: DeckStatus, now: i64) {
        let key = format!("{provider}:{id}");
        let (status, pose, doing) = match status {
            DeckStatus::Wait => (DeckStatus::Wait, "wait", "quer atencao"),
            _ => (DeckStatus::Idle, "idle", "descansando"),
        };
        let clean_name = ascii_label(name, 14);
        let clean_name = if clean_name.is_empty() { "agente".to_owned() } else { clean_name };
        let label = ascii_label(provider, 12);
        let mut map = self.lock();
        if !map.contains_key(&key) {
            // Fonte externa nunca expulsa sessão de hook: com o quadro cheio (24) ou com o limite da própria
            // fonte (12) atingido, só troca o mais antigo do mesmo provedor; sem nenhum, o novo fica de fora.
            let same = map.values().filter(|e| e.provider == label).count();
            if map.len() >= 24 || same >= DECK_MAX_AGENTS {
                let oldest = map
                    .iter()
                    .filter(|(_, e)| e.provider == label)
                    .min_by_key(|(_, e)| e.updated)
                    .map(|(k, _)| k.clone());
                match oldest {
                    Some(k) => {
                        map.remove(&k);
                    }
                    None => return,
                }
            }
        }
        let prev = map.get(&key);
        let changed = prev.is_none_or(|e| e.status != status || e.name != clean_name);
        let first_seen = prev.map_or(now, |e| e.first_seen);
        map.insert(
            key,
            Entry {
                name: clean_name,
                provider: label,
                status,
                pose,
                doing,
                first_seen,
                updated: now,
                level: DEFAULT_AGENT_LEVEL,
                presence: false,
            },
        );
        if changed {
            self.version.fetch_add(1, Ordering::Relaxed);
        }
    }

    /// Há um barco de HOOK (provedor diferente de `external_provider`) com este nome? Serve para a fonte
    /// externa não desenhar um segundo barco do mesmo agente quando o hook já o cobre.
    pub fn has_hook_boat(&self, external_provider: &str, name: &str) -> bool {
        let label = ascii_label(external_provider, 12);
        let clean = ascii_label(name, 14);
        self.lock().values().any(|e| e.provider != label && e.name == clean)
    }

    /// Define quais agentes online (barcos de hook "presence") têm pedido pendente: eles aparecem como
    /// "quer atencao" no próprio barco, em vez de a fonte externa criar um segundo barco do mesmo agente.
    /// Substitui a lista anterior; lista vazia limpa tudo.
    pub fn set_wait_overlay(&self, names: &[String]) {
        let mut clean: Vec<String> = names.iter().map(|n| ascii_label(n, 14)).filter(|n| !n.is_empty()).collect();
        clean.sort();
        clean.dedup();
        let mut cur = match self.wait_overlay.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        if *cur != clean {
            *cur = clean;
            self.version.fetch_add(1, Ordering::Relaxed);
        }
    }

    /// Mantém só os agentes externos do `provider` cujo `id` está em `keep_ids`; remove os demais.
    /// Com `keep_ids` vazio, remove todos (OpenBot fechou ou a opção foi desligada).
    pub fn retain_external(&self, provider: &str, keep_ids: &[String]) {
        let label = ascii_label(provider, 12);
        let keep: Vec<String> = keep_ids.iter().map(|id| format!("{provider}:{id}")).collect();
        let mut map = self.lock();
        let before = map.len();
        map.retain(|k, e| e.provider != label || keep.contains(k));
        if map.len() != before {
            self.version.fetch_add(1, Ordering::Relaxed);
        }
    }

    /// Agentes para exibir, do que mais precisa de atenção para o que descansa.
    pub fn snapshot(&self, now: i64) -> Vec<DeckAgent> {
        self.snapshot_limit(now, DECK_MAX_AGENTS)
    }

    /// Como `snapshot`, com limite próprio (o app do PC mostra mais agentes que a placa).
    pub fn snapshot_limit(&self, now: i64, limit: usize) -> Vec<DeckAgent> {
        let overlay: Vec<String> = match self.wait_overlay.lock() {
            Ok(g) => g.clone(),
            Err(p) => p.into_inner().clone(),
        };
        let mut map = self.lock();
        // Sessão "online" (presence) não expira por tempo: só o `SessionEnd` a tira.
        map.retain(|_, e| e.presence || now - e.updated <= DROP_AFTER_SEC);
        let mut out: Vec<(i64, DeckAgent)> = map
            .values()
            .map(|e| {
                let age = now - e.updated;
                let (status, pose, doing) = match e.status {
                    // Pedido pendente (visto pela API do OpenBot) vale mais que o estado do hook.
                    _ if e.presence && overlay.contains(&e.name) => (DeckStatus::Wait, "wait", "quer atencao"),
                    _ if e.presence => (e.status, e.pose, e.doing),
                    DeckStatus::Work if age > WORK_STALE_SEC => (DeckStatus::Idle, "idle", "descansando"),
                    DeckStatus::Done if age > DONE_STALE_SEC => (DeckStatus::Idle, "idle", "descansando"),
                    s => (s, e.pose, e.doing),
                };
                (
                    e.first_seen,
                    DeckAgent {
                        name: e.name.clone(),
                        provider: e.provider.clone(),
                        status,
                        pose,
                        doing,
                        minutes: u32::try_from(((now - e.first_seen) / 60).max(0)).unwrap_or(0),
                        level: e.level,
                        idle_sec: u32::try_from(age.max(0)).unwrap_or(u32::MAX),
                    },
                )
            })
            .collect();
        // Ordem estável: mais urgente primeiro; dentro do mesmo estado, o mais antigo primeiro.
        out.sort_by(|a, b| {
            a.1.status
                .rank()
                .cmp(&b.1.status.rank())
                .then(a.0.cmp(&b.0))
                .then(a.1.name.cmp(&b.1.name))
        });
        out.into_iter().map(|(_, a)| a).take(limit).collect()
    }

    /// Codifica o pacote `0x06` com o retrato atual.
    pub fn encode_packet(&self, now: i64) -> Vec<u8> {
        encode_agents_packet(&self.snapshot(now))
    }
}

/// Monta o pacote `0x06`: `{"w":esperando,"r":trabalhando,"a":[{n,s,p,l,d,m,k}]}`.
pub fn encode_agents_packet(agents: &[DeckAgent]) -> Vec<u8> {
    let waiting = agents.iter().filter(|a| a.status == DeckStatus::Wait).count();
    let running = agents.iter().filter(|a| a.status == DeckStatus::Work).count();
    let mut payload = format!("{{\"w\":{waiting},\"r\":{running},\"a\":[");
    for (i, a) in agents.iter().take(DECK_MAX_AGENTS).enumerate() {
        if i > 0 {
            payload.push(',');
        }
        payload.push_str(&format!(
            "{{\"n\":\"{}\",\"s\":\"{}\",\"p\":\"{}\",\"l\":{},\"d\":\"{}\",\"m\":{},\"k\":\"{}\"}}",
            json_escape(&a.name),
            a.status.code(),
            a.pose,
            a.level,
            json_escape(a.doing),
            a.minutes.min(9999),
            json_escape(&a.provider)
        ));
    }
    payload.push_str("]}");
    encode_tkb1(ESP32_PKT_AGENTS, payload.as_bytes())
}

/// Quadro único do processo.
pub fn deck_board() -> &'static DeckBoard {
    static BOARD: OnceLock<DeckBoard> = OnceLock::new();
    BOARD.get_or_init(DeckBoard::new)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn evento_vira_estado_e_ordem_prioriza_quem_espera() {
        let b = DeckBoard::new();
        b.on_event("claude", "s1", "tokibi", "UserPromptSubmit", 100);
        b.on_event("codex", "s2", "api", "PermissionRequest", 110);
        b.on_event("claude", "s3", "site", "Stop", 120);
        let snap = b.snapshot(130);
        let order: Vec<_> = snap.iter().map(|a| (a.name.as_str(), a.status)).collect();
        assert_eq!(
            order,
            vec![("api", DeckStatus::Wait), ("site", DeckStatus::Done), ("tokibi", DeckStatus::Work)]
        );
    }

    #[test]
    fn fim_de_sessao_remove_e_o_tempo_acalma_o_estado() {
        let b = DeckBoard::new();
        b.on_event("claude", "s1", "tokibi", "PreToolUse", 0);
        b.on_event("claude", "s2", "api", "Stop", 0);
        assert_eq!(b.snapshot(60)[0].status, DeckStatus::Done);
        let later = b.snapshot(WORK_STALE_SEC + 1);
        assert!(later.iter().any(|a| a.name == "tokibi" && a.status == DeckStatus::Idle));
        let much_later = b.snapshot(DONE_STALE_SEC + 1);
        assert!(much_later.iter().all(|a| a.status == DeckStatus::Idle));
        b.on_event("claude", "s1", "tokibi", "SessionEnd", DONE_STALE_SEC + 2);
        assert_eq!(b.snapshot(DONE_STALE_SEC + 3).len(), 1);
        assert!(b.snapshot(DROP_AFTER_SEC + 1).is_empty());
    }

    #[test]
    fn nome_generico_nao_apaga_nome_melhor_e_acentos_viram_ascii() {
        let b = DeckBoard::new();
        b.on_event("claude", "s1", "Coração-Ação", "UserPromptSubmit", 0);
        b.on_event("claude", "s1", "workspace", "PreToolUse", 5);
        assert_eq!(b.snapshot(6)[0].name, "Coracao-Acao");
        assert_eq!(ascii_label("áé 日本 x", 20), "ae  x");
    }

    #[test]
    fn pacote_tem_cabecalho_tipo_6_e_json_valido() {
        let b = DeckBoard::new();
        b.on_event("claude", "s1", "tokibi\"x", "PermissionRequest", 0);
        let pkt = b.encode_packet(1);
        assert_eq!(&pkt[..4], b"TKB1");
        assert_eq!(pkt[4], ESP32_PKT_AGENTS);
        let json = std::str::from_utf8(&pkt[19..]).unwrap();
        assert!(json.starts_with("{\"w\":1,\"r\":0,\"a\":[{\"n\":\"tokibi\\\"x\""));
        assert!(json.contains("\"s\":\"wait\""));
        assert!(pkt.len() - 19 <= 4096);
    }

    #[test]
    fn contador_de_hooks_guarda_o_ultimo_evento() {
        let b = DeckBoard::new();
        assert_eq!(b.hook_stats().total, 0);
        b.note_hook("claude", "SessionStart", "Coração", 50);
        b.note_hook("codex", "ping", "api", 60);
        let h = b.hook_stats();
        assert_eq!((h.total, h.last_at), (2, 60));
        assert_eq!((h.last_provider.as_str(), h.last_kind.as_str()), ("codex", "ping"));
        b.on_event("claude", "s1", "tokibi", "PreToolUse", 0);
        assert_eq!(b.snapshot_limit(10, 24)[0].idle_sec, 10);
    }

    #[test]
    fn agente_externo_so_mostra_esperando_ou_parado_e_nao_mexe_na_versao_sem_mudanca() {
        let b = DeckBoard::new();
        b.set_external("openbot", "a1", "tkb.Nora", DeckStatus::Wait, 0);
        let v = b.version();
        // Mesmo estado e mesmo nome: nada muda, a placa não precisa de reenvio.
        b.set_external("openbot", "a1", "tkb.Nora", DeckStatus::Wait, 5);
        assert_eq!(b.version(), v);
        // "Terminou" e "erro" nunca são aceitos de fonte externa: viram parado.
        b.set_external("openbot", "a2", "tkb.Ferro", DeckStatus::Done, 5);
        b.set_external("openbot", "a3", "tkb.Kenzo", DeckStatus::Error, 5);
        let snap = b.snapshot(10);
        assert_eq!(snap[0].name, "tkb.Nora");
        assert_eq!(snap[0].status, DeckStatus::Wait);
        assert_eq!(snap[1].status, DeckStatus::Idle);
        assert_eq!(snap[2].status, DeckStatus::Idle);
        assert_eq!(snap[1].provider, "openbot");
        // Espera externa não decai com o tempo enquanto o leitor renova.
        b.set_external("openbot", "a1", "tkb.Nora", DeckStatus::Wait, WORK_STALE_SEC + DONE_STALE_SEC);
        assert_eq!(b.snapshot(WORK_STALE_SEC + DONE_STALE_SEC)[0].status, DeckStatus::Wait);
    }

    #[test]
    fn fonte_externa_nao_prova_trabalho_e_hook_cobre_o_mesmo_nome() {
        let b = DeckBoard::new();
        // "Trabalhando" vindo de fora não é aceito: vira parado (quem prova trabalho é o hook).
        b.set_external("openbot", "a1", "tkb.Trevisan", DeckStatus::Work, 0);
        assert_eq!(b.snapshot(1)[0].status, DeckStatus::Idle);
        // Barco de hook com o mesmo nome? `has_hook_boat` enxerga só o de hook, nunca o próprio externo.
        assert!(!b.has_hook_boat("openbot", "tkb.Trevisan"));
        b.on_event("claude", "s1", "tkb.Trevisan", "UserPromptSubmit", 1);
        assert!(b.has_hook_boat("openbot", "tkb.Trevisan"));
        assert!(!b.has_hook_boat("openbot", "tkb.Outro"));
    }

    #[test]
    fn limpar_externos_nao_mexe_nos_barcos_de_hook() {
        let b = DeckBoard::new();
        b.on_event("claude", "s1", "tokibi", "UserPromptSubmit", 0);
        b.set_external("openbot", "a1", "tkb.Nora", DeckStatus::Wait, 0);
        b.set_external("openbot", "a2", "tkb.Ferro", DeckStatus::Idle, 0);
        b.retain_external("openbot", &["a2".to_owned()]);
        let names: Vec<_> = b.snapshot(1).into_iter().map(|a| a.name).collect();
        assert_eq!(names, vec!["tokibi".to_owned(), "tkb.Ferro".to_owned()]);
        b.retain_external("openbot", &[]);
        let names: Vec<_> = b.snapshot(1).into_iter().map(|a| a.name).collect();
        assert_eq!(names, vec!["tokibi".to_owned()]);
    }

    #[test]
    fn agente_externo_nao_expulsa_sessao_de_hook_com_o_quadro_cheio() {
        let b = DeckBoard::new();
        for i in 0..24 {
            b.on_event("claude", &format!("s{i}"), &format!("proj{i}"), "PreToolUse", i);
        }
        b.set_external("openbot", "a1", "tkb.Nora", DeckStatus::Wait, 100);
        let snap = b.snapshot_limit(101, 30);
        assert_eq!(snap.len(), 24);
        assert!(snap.iter().all(|a| a.provider == "claude"));
        // Com espaço livre, entra; e o próprio provedor nunca passa de 12.
        let c = DeckBoard::new();
        for i in 0..20 {
            c.set_external("openbot", &format!("a{i}"), &format!("agente{i}"), DeckStatus::Idle, i);
        }
        let snap = c.snapshot_limit(30, 30);
        assert_eq!(snap.len(), DECK_MAX_AGENTS);
        assert!(snap.iter().any(|a| a.name == "agente19"));
    }

    #[test]
    fn nunca_passa_de_doze_agentes_nem_estoura_o_payload() {
        let b = DeckBoard::new();
        for i in 0..30 {
            b.on_event("claude", &format!("s{i}"), &format!("projeto-numero-{i}"), "PreToolUse", i);
        }
        let snap = b.snapshot(40);
        assert_eq!(snap.len(), DECK_MAX_AGENTS);
        assert!(b.encode_packet(40).len() - 19 < 4096);
    }

    #[test]
    fn sessao_online_so_muda_por_evento_e_nao_expira_por_tempo() {
        let b = DeckBoard::new();
        b.on_presence_event("claude", "o1", "tkb.Nora", "SessionStart", 0);
        assert_eq!(b.snapshot(1)[0].status, DeckStatus::Idle);
        assert_eq!(b.snapshot(1)[0].doing, "online");
        b.on_presence_event("claude", "o1", "tkb.Nora", "PreToolUse", 2);
        assert_eq!(b.snapshot(3)[0].status, DeckStatus::Work);
        // Fim do turno: online e parado na hora, sem "terminou" (nem festa) e sem prazo.
        b.on_presence_event("claude", "o1", "tkb.Nora", "Stop", 4);
        let a = &b.snapshot(5)[0];
        assert_eq!((a.status, a.doing, a.pose), (DeckStatus::Idle, "online", "idle"));
        // Horas depois, sem evento nenhum, continua online (nada de timer).
        let much_later = b.snapshot(DROP_AFTER_SEC * 5);
        assert_eq!(much_later.len(), 1);
        assert_eq!(much_later[0].doing, "online");
        // Trabalhando também não decai sozinho: quem manda é o próximo evento.
        b.on_presence_event("claude", "o1", "tkb.Nora", "UserPromptSubmit", DROP_AFTER_SEC * 5);
        assert_eq!(b.snapshot(DROP_AFTER_SEC * 9)[0].status, DeckStatus::Work);
        // Saiu: o barco some.
        b.on_presence_event("claude", "o1", "tkb.Nora", "SessionEnd", DROP_AFTER_SEC * 9 + 1);
        assert!(b.snapshot(DROP_AFTER_SEC * 9 + 2).is_empty());
    }

    #[test]
    fn sessao_codex_abre_com_start_trabalha_no_prompt_e_so_fecha_no_session_end() {
        let b = DeckBoard::new();
        let nome = "tkb.Codex";
        // Os eventos do Codex chegam com os mesmos nomes (PascalCase) que os do Claude.
        b.on_presence_event("codex", "019e-1", nome, "SessionStart", 0);
        let s = &b.snapshot(1);
        assert_eq!((s.len(), s[0].status, s[0].doing), (1, DeckStatus::Idle, "online"));
        assert_eq!(s[0].provider, "codex");
        b.on_presence_event("codex", "019e-1", nome, "UserPromptSubmit", 2);
        assert_eq!(b.snapshot(3)[0].status, DeckStatus::Work);
        // Stop e Interrupt são fim de turno: o agente continua online, parado, sem prazo.
        b.on_presence_event("codex", "019e-1", nome, "Stop", 4);
        assert_eq!((b.snapshot(5)[0].status, b.snapshot(5)[0].doing), (DeckStatus::Idle, "online"));
        b.on_presence_event("codex", "019e-1", nome, "UserPromptSubmit", 6);
        b.on_presence_event("codex", "019e-1", nome, "Interrupt", 7);
        let depois = b.snapshot(DROP_AFTER_SEC * 3);
        assert_eq!((depois.len(), depois[0].status, depois[0].doing), (1, DeckStatus::Idle, "online"));
        // Só o SessionEnd tira o barco.
        b.on_presence_event("codex", "019e-1", nome, "SessionEnd", DROP_AFTER_SEC * 3 + 1);
        assert!(b.snapshot(DROP_AFTER_SEC * 3 + 2).is_empty());
    }

    #[test]
    fn sessao_comum_de_hook_continua_com_os_prazos_de_antes() {
        let b = DeckBoard::new();
        b.on_event("claude", "c1", "api", "Stop", 0);
        assert_eq!(b.snapshot(1)[0].status, DeckStatus::Done);
        assert_eq!(b.snapshot(DONE_STALE_SEC + 1)[0].status, DeckStatus::Idle);
        assert!(b.snapshot(DROP_AFTER_SEC + 1).is_empty());
    }

    #[test]
    fn pedido_de_permissao_numa_sessao_online_vira_esperando() {
        let b = DeckBoard::new();
        b.on_presence_event("claude", "o2", "tkb.Katrynne", "Notification:permission_prompt", 0);
        assert_eq!(b.snapshot(1)[0].status, DeckStatus::Wait);
        b.on_presence_event("claude", "o2", "tkb.Katrynne", "Notification:idle_prompt", 2);
        assert_eq!(b.snapshot(3)[0].status, DeckStatus::Idle);
    }

    #[test]
    fn pedido_pendente_marca_o_proprio_barco_online_sem_criar_outro() {
        let b = DeckBoard::new();
        b.on_presence_event("claude", "o3", "tkb.Nora", "Stop", 0);
        b.set_wait_overlay(&["tkb.Nora".to_owned()]);
        let snap = b.snapshot(1);
        assert_eq!(snap.len(), 1);
        assert_eq!((snap[0].status, snap[0].doing), (DeckStatus::Wait, "quer atencao"));
        // Pedido resolvido: volta ao estado do hook (online), ainda um barco só.
        b.set_wait_overlay(&[]);
        let snap = b.snapshot(2);
        assert_eq!(snap.len(), 1);
        assert_eq!(snap[0].status, DeckStatus::Idle);
        // Sessão comum de hook não é afetada pela lista.
        b.on_event("claude", "c9", "api", "Stop", 3);
        b.set_wait_overlay(&["api".to_owned()]);
        assert_eq!(b.snapshot(4).iter().find(|a| a.name == "api").unwrap().status, DeckStatus::Done);
    }
}
