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
        let key = if session_id.is_empty() {
            format!("{provider}:{project}")
        } else {
            format!("{provider}:{session_id}")
        };
        self.version.fetch_add(1, Ordering::Relaxed);
        let mut map = self.lock();
        let Some((status, pose, doing)) = status_for_event(event_kind) else {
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
            },
        );
    }

    /// Agentes para exibir, do que mais precisa de atenção para o que descansa.
    pub fn snapshot(&self, now: i64) -> Vec<DeckAgent> {
        self.snapshot_limit(now, DECK_MAX_AGENTS)
    }

    /// Como `snapshot`, com limite próprio (o app do PC mostra mais agentes que a placa).
    pub fn snapshot_limit(&self, now: i64, limit: usize) -> Vec<DeckAgent> {
        let mut map = self.lock();
        map.retain(|_, e| now - e.updated <= DROP_AFTER_SEC);
        let mut out: Vec<(i64, DeckAgent)> = map
            .values()
            .map(|e| {
                let age = now - e.updated;
                let (status, pose, doing) = match e.status {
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
    fn nunca_passa_de_doze_agentes_nem_estoura_o_payload() {
        let b = DeckBoard::new();
        for i in 0..30 {
            b.on_event("claude", &format!("s{i}"), &format!("projeto-numero-{i}"), "PreToolUse", i);
        }
        let snap = b.snapshot(40);
        assert_eq!(snap.len(), DECK_MAX_AGENTS);
        assert!(b.encode_packet(40).len() - 19 < 4096);
    }
}
