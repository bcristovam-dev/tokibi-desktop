//! Leitor local e SOMENTE LEITURA do OpenBot para o quadro de agentes do deck (fase 1).
//!
//! O OpenBot, quando o agente tem "Local scripts" ligado, abre uma API em `127.0.0.1` e guarda o endereço e o
//! token em `%APPDATA%\OpenBot\automation\`. Este módulo consulta só duas rotas de leitura:
//! `GET /v1/agents` (quem existe) e `GET /v1/agents/<id>/pending` (há pedido esperando o usuário?).
//!
//! # Regras de segurança (docs/openbot-prompt-mestre.md e prompt de continuação)
//! - Só fala com `127.0.0.1`; qualquer outro endereço no arquivo `url` é recusado.
//! - O token é lido do arquivo, fica só em memória e NUNCA é gravado, logado ou enviado a outro lugar.
//! - Só `GET`. Não aprova, não responde e não envia nada ao OpenBot além desses dois GET de leitura (o
//!   token vai no cabeçalho `Authorization` deles, só para `127.0.0.1`).
//! - Do `pending` só se conta se há itens: cada item é pulado sem ser interpretado nem guardado. Os bytes da
//!   resposta passam pela memória durante a leitura (não há como evitar), mas o texto dos pedidos nunca é
//!   interpretado, gravado, logado nem enviado.
//! - Limites: arquivos `url`/`token` lidos com teto de tamanho; cada resposta tem teto de bytes e cada rodada
//!   tem prazo total e teto total de bytes.
//! - Falha aberta: OpenBot fechado, token ausente ou resposta estranha apenas tiram os barcos do OpenBot do
//!   quadro; o resto do Tokibi segue normal.
//! - Desligado por padrão. Liga pelo botão da aba "ESP32 Deck" (comando `set_openbot_adapter`), que guarda a
//!   escolha no arquivo-chave `openbot-adapter.on` em `%LOCALAPPDATA%\com.tokibi.desktop` (sem conteúdo; apagar
//!   o arquivo desliga). A variável de ambiente `TOKIBI_OPENBOT_ADAPTER=1` também liga, para teste.
//! - O token nunca chega à interface: o frontend só liga/desliga e lê "ligado ou não".
//!
//! # Quem prova "trabalhando"
//! A API local não diz se o agente está trabalhando. Isso vem dos HOOKS do Tokibi instalados na pasta do agente
//! (módulo `openbot_hooks`), que avisam em tempo real, e também quem está ONLINE (sessão aberta). Este leitor
//! só prova um estado: "esperando" (há pedido pendente). A API só lista os agentes e não diz quem está
//! online, então agente sem sessão de hook e sem pedido NÃO aparece (nada de barco "descansando" fantasma).
//! Quando o hook já desenha um barco do mesmo agente (mesmo nome), o leitor NÃO desenha um segundo: com pedido
//! pendente, só marca o barco do hook como "quer atenção". Para o barco do hook sair com o nome
//! amigável em vez de `agent-<id>`, o leitor guarda a tabela id -> nome (só em memória, só nomes que o próprio
//! OpenBot lista) e o relé de hooks consulta `friendly_name_for_project`.
//!
//! # Limite conhecido
//! Sem hook instalado, o único estado provado é "esperando" (pedido pendente). "Terminou", "trabalhando" e
//! "online" nunca vêm deste leitor; vêm dos hooks.

use std::fs::File;
use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::de::IgnoredAny;
use serde::Deserialize;
use serde_json::Value;
use tokibi_core::agent_deck::{deck_board, DeckStatus};

/// Nome do provedor exibido na placa e no app.
const PROVIDER: &str = "openbot";
/// Intervalo entre consultas.
const POLL_INTERVAL: Duration = Duration::from_secs(3);
/// Tempo máximo para conectar e para cada leitura/escrita parada (a API é local; passar disso é sinal de problema).
const IO_TIMEOUT: Duration = Duration::from_millis(500);
/// Prazo total de uma rodada inteira (todas as consultas). Passou disso, a rodada é abandonada.
const ROUND_DEADLINE: Duration = Duration::from_secs(4);
/// Teto de bytes lidos por resposta, contra respostas inesperadas.
const MAX_RESPONSE_BYTES: usize = 64 * 1024;
/// Teto de bytes lidos em uma rodada inteira (somando todas as respostas).
const MAX_ROUND_BYTES: usize = 256 * 1024;
/// Teto de bytes lidos de cada arquivo `url`/`token` (o token real é bem menor; o limite exato é validado depois).
const MAX_FILE_BYTES: usize = 1024;
/// Quantos agentes do OpenBot entram no quadro (igual ao máximo da placa).
const MAX_OPENBOT_AGENTS: usize = 12;
/// Variável de ambiente que liga o leitor sem passar pelo botão (teste).
const ENABLE_ENV: &str = "TOKIBI_OPENBOT_ADAPTER";
/// Arquivo-chave (em `%LOCALAPPDATA%\com.tokibi.desktop`): se existir, a opção está ligada. Sem conteúdo.
const ENABLED_FLAG: &str = "openbot-adapter.on";

static ENABLED: AtomicBool = AtomicBool::new(false);
/// Sobe a cada liga/desliga: uma rodada que começou antes da mudança não pode mais escrever no quadro.
static GENERATION: AtomicU64 = AtomicU64::new(0);
/// Serializa "liga/desliga" com "escrever no quadro", para uma rodada atrasada não repovoar os barcos.
static BOARD_WRITE: Mutex<()> = Mutex::new(());

/// Tabela id -> nome amigável dos agentes que o próprio OpenBot listou (só em memória).
static NAMES: Mutex<Vec<(String, String)>> = Mutex::new(Vec::new());

fn set_names(list: Vec<(String, String)>) {
    *NAMES.lock().unwrap_or_else(|p| p.into_inner()) = list;
}

/// Nome amigável de um agente pelo id, se o leitor já o viu.
pub(crate) fn friendly_name_for_id(id: &str) -> Option<String> {
    let names = NAMES.lock().unwrap_or_else(|p| p.into_inner());
    names.iter().find(|(i, _)| i == id).map(|(_, n)| n.clone()).filter(|n| !n.trim().is_empty())
}

/// Nome amigável para o rótulo de projeto de um hook. O rótulo é o nome da pasta do agente (`agent-<id>`),
/// cortado em 36 caracteres; por isso a busca é por prefixo (e só para rótulos longos o bastante).
pub(crate) fn friendly_name_for_project(label: &str) -> Option<String> {
    let names = NAMES.lock().unwrap_or_else(|p| p.into_inner());
    lookup_project(&names, label)
}

/// O rótulo de projeto é uma pasta de agente do OpenBot (`agent-<id>`, id em hexadecimal com hifens)?
/// Quem usa: o hook trata essa sessão como "online enquanto a sessão existir" (sem prazos).
pub(crate) fn is_agent_folder_label(label: &str) -> bool {
    label.len() >= 20
        && label
            .strip_prefix("agent-")
            .is_some_and(|rest| rest.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-'))
}

fn lookup_project(names: &[(String, String)], label: &str) -> Option<String> {
    if !is_agent_folder_label(label) {
        return None;
    }
    names
        .iter()
        .find(|(id, _)| id.starts_with(label))
        .map(|(_, n)| n.clone())
        .filter(|n| !n.trim().is_empty())
}

/// Liga ou desliga o leitor. Ao desligar, os barcos do OpenBot saem do quadro na hora.
fn set_enabled(on: bool) {
    let _guard = BOARD_WRITE.lock().unwrap_or_else(|p| p.into_inner());
    GENERATION.fetch_add(1, Ordering::SeqCst);
    ENABLED.store(on, Ordering::SeqCst);
    if !on {
        deck_board().retain_external(PROVIDER, &[]);
        deck_board().set_wait_overlay(&[]);
        set_names(Vec::new());
    }
}

/// Diz se o leitor está ligado agora.
pub(crate) fn is_enabled() -> bool {
    ENABLED.load(Ordering::SeqCst)
}

/// Caminho do arquivo-chave da opção.
fn flag_path() -> Option<PathBuf> {
    std::env::var_os("LOCALAPPDATA").map(|d| PathBuf::from(d).join("com.tokibi.desktop").join(ENABLED_FLAG))
}

/// Liga ou desliga o leitor e guarda a escolha no arquivo-chave. Se não der para guardar, nada muda e o
/// erro é devolvido (a opção nunca fica ligada sem estar salva, nem o contrário).
pub(crate) fn set_enabled_persistent(on: bool) -> Result<(), String> {
    let path = flag_path().ok_or_else(|| "openbot_adapter_flag_path_missing".to_owned())?;
    if on {
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir).map_err(|_| "openbot_adapter_flag_write_failed".to_owned())?;
        }
        File::create(&path).map_err(|_| "openbot_adapter_flag_write_failed".to_owned())?;
    } else {
        // Só "não existe" conta como já desligado; qualquer outro erro (acesso negado, caminho ilegível)
        // é devolvido, senão o marcador ficaria no disco e o leitor religaria na próxima partida.
        match std::fs::remove_file(&path) {
            Ok(()) => {}
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(_) => return Err("openbot_adapter_flag_remove_failed".to_owned()),
        }
    }
    set_enabled(on);
    Ok(())
}

/// Inicia a thread do leitor. Sem a opção ligada ela só acorda a cada intervalo e não toca na rede.
pub(crate) fn spawn_openbot_adapter() {
    let by_env = std::env::var(ENABLE_ENV).is_ok_and(|v| v.trim() == "1");
    if by_env || flag_path().is_some_and(|p| p.exists()) {
        ENABLED.store(true, Ordering::SeqCst);
    }
    let _ = std::thread::Builder::new()
        .name("tokibi-openbot-adapter".to_owned())
        .spawn(|| loop {
            std::thread::sleep(POLL_INTERVAL);
            if !ENABLED.load(Ordering::SeqCst) {
                continue;
            }
            let generation = GENERATION.load(Ordering::SeqCst);
            let result = poll_once();
            let now = crate::gadgets_compat::current_unix_epoch_seconds();
            // Só escreve se a opção continua ligada e não houve liga/desliga durante a consulta.
            let _guard = BOARD_WRITE.lock().unwrap_or_else(|p| p.into_inner());
            if !ENABLED.load(Ordering::SeqCst) || GENERATION.load(Ordering::SeqCst) != generation {
                continue;
            }
            match result {
                Some(agents) => {
                    set_names(agents.iter().map(|a| (a.id.clone(), a.name.clone())).collect());
                    let mut ids: Vec<String> = Vec::new();
                    let mut waiting_hook_names: Vec<String> = Vec::new();
                    for a in &agents {
                        // O hook já cobre este agente (pelo nome, ou pelo rótulo `agent-<id>` enquanto o nome não
                        // chega ao hook): sem barco duplicado. Com pedido pendente, o barco do hook vira "quer atencao".
                        if deck_board().has_hook_boat(PROVIDER, &a.name) || deck_board().has_hook_boat(PROVIDER, &a.id) {
                            if a.status == DeckStatus::Wait {
                                waiting_hook_names.push(a.name.clone());
                                waiting_hook_names.push(a.id.clone());
                            }
                            continue;
                        }
                        // Sem hook e sem pedido pendente: a API não diz se o agente está online, então não há barco
                        // (online = tem sessão com hook). Só o pedido esperando você aparece sem hook.
                        if a.status != DeckStatus::Wait {
                            continue;
                        }
                        ids.push(a.id.clone());
                        deck_board().set_external(PROVIDER, &a.id, &a.name, a.status, now);
                    }
                    deck_board().set_wait_overlay(&waiting_hook_names);
                    deck_board().retain_external(PROVIDER, &ids);
                }
                // Falha aberta: some só o que veio do OpenBot.
                None => {
                    deck_board().retain_external(PROVIDER, &[]);
                    deck_board().set_wait_overlay(&[]);
                    set_names(Vec::new());
                }
            }
        });
}

/// Agente do OpenBot já resumido para o quadro.
#[derive(Debug, PartialEq, Eq)]
struct OpenBotAgent {
    id: String,
    name: String,
    status: DeckStatus,
}

/// Prazo e orçamento de bytes de uma rodada de consultas.
struct Round {
    deadline: Instant,
    bytes_left: usize,
}

/// Uma rodada de consulta. `None` = OpenBot inacessível ou resposta inválida.
fn poll_once() -> Option<Vec<OpenBotAgent>> {
    let dir = automation_dir()?;
    let port = parse_loopback_port(&read_small_file(&dir.join("url"))?)?;
    let token = validate_token(&read_small_file(&dir.join("token"))?)?;
    let mut round = Round { deadline: Instant::now() + ROUND_DEADLINE, bytes_left: MAX_ROUND_BYTES };

    let body = http_get(port, "/v1/agents", &token, &mut round)?;
    let listed = parse_agents(&body)?;
    let mut checked: Vec<(String, String, bool)> = Vec::new();
    for (id, name) in listed.into_iter().take(MAX_OPENBOT_AGENTS) {
        // Se não deu para saber (erro nessa consulta), o agente fica de fora em vez de aparecer com um estado sem prova.
        let Some(pending_body) = http_get(port, &format!("/v1/agents/{id}/pending"), &token, &mut round) else {
            continue;
        };
        let Some(has_pending) = has_pending_items(&pending_body) else {
            continue;
        };
        checked.push((id, name, has_pending));
    }
    Some(
        checked
            .into_iter()
            .map(|(id, name, has_pending)| OpenBotAgent {
                id,
                name,
                status: if has_pending { DeckStatus::Wait } else { DeckStatus::Idle },
            })
            .collect(),
    )
}

/// Lê um arquivo pequeno como texto, recusando o que passar de [`MAX_FILE_BYTES`] sem carregar o resto.
fn read_small_file(path: &Path) -> Option<String> {
    let mut buf = Vec::new();
    File::open(path).ok()?.take(MAX_FILE_BYTES as u64 + 1).read_to_end(&mut buf).ok()?;
    if buf.len() > MAX_FILE_BYTES {
        return None;
    }
    String::from_utf8(buf).ok()
}

/// Pasta onde o OpenBot guarda `url` e `token` da automação local.
fn automation_dir() -> Option<PathBuf> {
    let appdata = std::env::var_os("APPDATA")?;
    Some(PathBuf::from(appdata).join("OpenBot").join("automation"))
}

/// Aceita só `http://127.0.0.1:<porta>` (com barra final opcional). Qualquer outra coisa é recusada.
fn parse_loopback_port(raw: &str) -> Option<u16> {
    let rest = raw.trim().strip_prefix("http://127.0.0.1:")?;
    let rest = rest.strip_suffix('/').unwrap_or(rest);
    if rest.is_empty() || !rest.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    let port: u16 = rest.parse().ok()?;
    (port >= 1024).then_some(port)
}

/// O token vai num cabeçalho HTTP: só aceita texto ASCII visível, sem espaço, para impedir injeção de cabeçalho.
fn validate_token(raw: &str) -> Option<String> {
    let t = raw.trim();
    (!t.is_empty() && t.len() <= 512 && t.bytes().all(|b| b.is_ascii_graphic())).then(|| t.to_owned())
}

/// O id entra no caminho da URL: só letras, números, `-` e `_`.
fn is_safe_agent_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 80 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

/// Lê `[{"id","name",...}]` (ou `{"agents":[...]}`) e devolve `(id, nome)` dos itens válidos.
fn parse_agents(body: &str) -> Option<Vec<(String, String)>> {
    let json: Value = serde_json::from_str(body).ok()?;
    let items = match &json {
        Value::Array(a) => a,
        Value::Object(o) => o.get("agents")?.as_array()?,
        _ => return None,
    };
    Some(
        items
            .iter()
            .filter_map(|v| {
                let id = v.get("id")?.as_str()?;
                if !is_safe_agent_id(id) {
                    return None;
                }
                let name = v.get("name").and_then(Value::as_str).unwrap_or("");
                Some((id.to_owned(), name.to_owned()))
            })
            .collect(),
    )
}

/// Formato do `pending`: cada item é pulado sem ser interpretado nem guardado (`IgnoredAny`), então o texto
/// dos pedidos nunca vira dado do programa. Campos desconhecidos são ignorados.
#[derive(Deserialize)]
struct PendingShape {
    prompts: Option<Vec<IgnoredAny>>,
    approvals: Option<Vec<IgnoredAny>>,
    #[serde(rename = "browserTakeovers")]
    browser_takeovers: Option<Vec<IgnoredAny>>,
}

/// Diz se `prompts`, `approvals` ou `browserTakeovers` têm algum item. Só conta; não interpreta o conteúdo.
/// `None` = resposta sem nenhuma das três listas (formato inesperado).
fn has_pending_items(body: &str) -> Option<bool> {
    let shape: PendingShape = serde_json::from_str(body).ok()?;
    let lists = [&shape.prompts, &shape.approvals, &shape.browser_takeovers];
    lists.iter().any(|l| l.is_some()).then(|| lists.iter().any(|l| l.as_ref().is_some_and(|v| !v.is_empty())))
}

/// `GET` HTTP/1.1 em `127.0.0.1:<porta>`; devolve o corpo só quando o status é 200.
///
/// Respeita o prazo e o orçamento de bytes da rodada: um servidor que mande bytes devagar não segura a thread.
fn http_get(port: u16, path: &str, token: &str, round: &mut Round) -> Option<String> {
    let addr: SocketAddr = format!("127.0.0.1:{port}").parse().ok()?;
    let mut stream = TcpStream::connect_timeout(&addr, IO_TIMEOUT.min(remaining(round)?)).ok()?;
    let _ = stream.set_write_timeout(Some(IO_TIMEOUT));
    let req = format!(
        "GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nAuthorization: Bearer {token}\r\nAccept: application/json\r\nConnection: close\r\n\r\n"
    );
    stream.write_all(req.as_bytes()).ok()?;
    let cap = MAX_RESPONSE_BYTES.min(round.bytes_left);
    let mut raw: Vec<u8> = Vec::new();
    let mut chunk = [0u8; 4096];
    // Lê até o servidor fechar (Connection: close), até o teto de bytes ou até o prazo da rodada.
    while raw.len() < cap {
        let _ = stream.set_read_timeout(Some(IO_TIMEOUT.min(remaining(round)?)));
        let want = chunk.len().min(cap - raw.len());
        match stream.read(&mut chunk[..want]) {
            Ok(0) => break,
            Ok(n) => raw.extend_from_slice(&chunk[..n]),
            // Prazo da rodada estourado: descarta. Só parou de chegar dado (servidor que não fecha a conexão):
            // usa o que já chegou, e a validação do JSON decide se serve.
            Err(_) if remaining(round).is_none() => return None,
            Err(_) => break,
        }
    }
    round.bytes_left = round.bytes_left.saturating_sub(raw.len());
    parse_http_response(&raw)
}

/// Tempo que ainda resta da rodada; `None` quando o prazo acabou.
fn remaining(round: &Round) -> Option<Duration> {
    let left = round.deadline.checked_duration_since(Instant::now())?;
    (!left.is_zero()).then_some(left)
}

/// Separa cabeçalho e corpo; só devolve o corpo se o status for 200. Entende `Transfer-Encoding: chunked`.
fn parse_http_response(raw: &[u8]) -> Option<String> {
    let text = String::from_utf8_lossy(raw);
    let (head, body) = text.split_once("\r\n\r\n")?;
    let mut lines = head.lines();
    let status_line = lines.next()?;
    if status_line.split_whitespace().nth(1)? != "200" {
        return None;
    }
    let chunked = lines.any(|l| {
        let l = l.to_ascii_lowercase();
        l.starts_with("transfer-encoding:") && l.contains("chunked")
    });
    if chunked {
        decode_chunked(body)
    } else {
        Some(body.to_owned())
    }
}

/// Decodifica corpo em pedaços (`<tamanho hex>\r\n<dados>\r\n ... 0\r\n\r\n`). `None` se o formato estiver quebrado.
fn decode_chunked(body: &str) -> Option<String> {
    let mut rest = body;
    let mut out = String::new();
    loop {
        let (size_line, after) = rest.split_once("\r\n")?;
        let size = usize::from_str_radix(size_line.split(';').next()?.trim(), 16).ok()?;
        if size == 0 {
            return Some(out);
        }
        // O corte precisa cair em fronteira de caractere; se não cair, o corpo veio cortado.
        let chunk = after.get(..size)?;
        out.push_str(chunk);
        rest = after.get(size..)?.strip_prefix("\r\n")?;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn so_pasta_de_agente_do_openbot_conta_como_sessao_online() {
        assert!(is_agent_folder_label("agent-bb1134b1-d3a8-420b-9666-00204700b1e7"));
        assert!(is_agent_folder_label("agent-bb1134b1-d3a8-420b-9666-00204700b1"));
        // Curto, de outro projeto ou com letras fora do hexadecimal: segue o comportamento de sempre.
        assert!(!is_agent_folder_label("agent-bb1134b1"));
        assert!(!is_agent_folder_label("agent-framework-do-meu-projeto"));
        assert!(!is_agent_folder_label("tokibi-desktop-projeto-longo"));
    }

    #[test]
    fn nome_amigavel_do_hook_casa_por_prefixo_so_para_rotulo_de_agente() {
        let id = "agent-bb1134b1-d3a8-420b-9666-00204700b1e7".to_owned();
        let names = vec![(id.clone(), "tkb.Trevisan".to_owned()), ("agent-semnome-0000-0000-0000-000000000000".to_owned(), " ".to_owned())];
        // O hook corta o rótulo em 36 caracteres: ainda casa por prefixo.
        let cortado: String = id.chars().take(36).collect();
        assert_eq!(lookup_project(&names, &cortado).as_deref(), Some("tkb.Trevisan"));
        assert_eq!(lookup_project(&names, &id).as_deref(), Some("tkb.Trevisan"));
        // Rótulo curto/genérico, de outro projeto, ou agente com nome vazio: sem nome amigável.
        assert_eq!(lookup_project(&names, "agent-bb1134b1"), None);
        assert_eq!(lookup_project(&names, "tokibi-desktop-projeto-longo"), None);
        assert_eq!(lookup_project(&names, "agent-semnome-0000-0000-0000-000000000000"), None);
        assert_eq!(lookup_project(&[], &cortado), None);
    }

    #[test]
    fn so_aceita_endereco_127_0_0_1() {
        assert_eq!(parse_loopback_port("http://127.0.0.1:51234\n"), Some(51234));
        assert_eq!(parse_loopback_port(" http://127.0.0.1:51234/ "), Some(51234));
        for ruim in [
            "http://localhost:51234",
            "http://192.168.0.5:51234",
            "https://127.0.0.1:51234",
            "http://127.0.0.1.evil.com:51234",
            "http://127.0.0.1:51234/v1",
            "http://127.0.0.1:80",
            "http://127.0.0.1:",
            "http://user@127.0.0.1:51234",
            "",
        ] {
            assert_eq!(parse_loopback_port(ruim), None, "{ruim}");
        }
    }

    #[test]
    fn token_com_espaco_ou_quebra_de_linha_e_recusado() {
        assert_eq!(validate_token(" abc123_-.\n").as_deref(), Some("abc123_-."));
        assert_eq!(validate_token("abc\r\nX-Evil: 1"), None);
        assert_eq!(validate_token("a b"), None);
        assert_eq!(validate_token("   "), None);
        assert_eq!(validate_token(&"a".repeat(513)), None);
    }

    #[test]
    fn lista_de_agentes_aceita_array_ou_objeto_e_barra_id_perigoso() {
        let a = r#"[{"id":"agent-1","name":"tkb.Nora","routines":[]},{"id":"../x","name":"mau"},{"name":"sem id"}]"#;
        assert_eq!(parse_agents(a), Some(vec![("agent-1".to_owned(), "tkb.Nora".to_owned())]));
        let o = r#"{"agents":[{"id":"agent-2","name":"tkb.Ferro"}]}"#;
        assert_eq!(parse_agents(o), Some(vec![("agent-2".to_owned(), "tkb.Ferro".to_owned())]));
        assert_eq!(parse_agents("lixo"), None);
        assert_eq!(parse_agents("42"), None);
    }

    #[test]
    fn pendente_so_conta_itens_e_exige_o_formato_esperado() {
        let vazio = r#"{"prompts":[],"approvals":[],"browserTakeovers":[]}"#;
        assert_eq!(has_pending_items(vazio), Some(false));
        let com_aprovacao = r#"{"prompts":[],"approvals":[{"id":"x","summary":"segredo"}],"browserTakeovers":[]}"#;
        assert_eq!(has_pending_items(com_aprovacao), Some(true));
        assert_eq!(has_pending_items(r#"{"outra":1}"#), None);
        assert_eq!(has_pending_items("[]"), None);
    }

    #[test]
    fn resposta_http_so_vale_com_status_200_e_entende_chunked() {
        let ok = b"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\n\r\n{\"a\":1}";
        assert_eq!(parse_http_response(ok).as_deref(), Some("{\"a\":1}"));
        let erro = b"HTTP/1.1 401 Unauthorized\r\n\r\n{}";
        assert_eq!(parse_http_response(erro), None);
        let chunked = b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n4\r\n{\"a\"\r\n3\r\n:1}\r\n0\r\n\r\n";
        assert_eq!(parse_http_response(chunked).as_deref(), Some("{\"a\":1}"));
        let quebrado = b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\nzz\r\nxx";
        assert_eq!(parse_http_response(quebrado), None);
    }

    #[test]
    fn arquivo_maior_que_o_teto_e_recusado_sem_ser_carregado() {
        let dir = std::env::temp_dir().join(format!("tokibi-openbot-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let pequeno = dir.join("pequeno");
        std::fs::write(&pequeno, "http://127.0.0.1:51234\n").unwrap();
        assert_eq!(read_small_file(&pequeno).as_deref(), Some("http://127.0.0.1:51234\n"));
        let grande = dir.join("grande");
        std::fs::write(&grande, vec![b'a'; MAX_FILE_BYTES + 1]).unwrap();
        assert_eq!(read_small_file(&grande), None);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn servidor_lento_nao_segura_a_rodada_alem_do_prazo() {
        use std::net::TcpListener;
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        // Servidor que pinga um byte a cada 100 ms e nunca termina.
        std::thread::spawn(move || {
            if let Ok((mut s, _)) = listener.accept() {
                let mut buf = [0u8; 512];
                let _ = s.read(&mut buf);
                let _ = s.write_all(b"HTTP/1.1 200 OK\r\n\r\n");
                for _ in 0..200 {
                    if s.write_all(b" ").is_err() {
                        break;
                    }
                    std::thread::sleep(Duration::from_millis(100));
                }
            }
        });
        let mut round = Round { deadline: Instant::now() + Duration::from_millis(700), bytes_left: MAX_ROUND_BYTES };
        let inicio = Instant::now();
        let r = http_get(port, "/v1/agents", "tok", &mut round);
        assert!(inicio.elapsed() < Duration::from_millis(1600), "demorou {:?}", inicio.elapsed());
        assert_eq!(r, None);
    }

    #[test]
    fn servidor_ok_responde_e_o_orcamento_de_bytes_diminui() {
        use std::net::TcpListener;
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        std::thread::spawn(move || {
            if let Ok((mut s, _)) = listener.accept() {
                let mut buf = [0u8; 1024];
                let n = s.read(&mut buf).unwrap_or(0);
                let req = String::from_utf8_lossy(&buf[..n]).to_string();
                assert!(req.starts_with("GET /v1/agents HTTP/1.1\r\n"));
                assert!(req.contains("Authorization: Bearer tok\r\n"));
                let _ = s.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\n[]");
            }
        });
        let mut round = Round { deadline: Instant::now() + Duration::from_secs(2), bytes_left: MAX_ROUND_BYTES };
        assert_eq!(http_get(port, "/v1/agents", "tok", &mut round).as_deref(), Some("[]"));
        assert!(round.bytes_left < MAX_ROUND_BYTES);
    }

    #[test]
    fn ligar_e_desligar_guarda_o_arquivo_chave_e_limpa_os_barcos() {
        let dir = std::env::temp_dir().join(format!("tokibi-openbot-flag-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        // Único teste que mexe nesta variável de ambiente.
        std::env::set_var("LOCALAPPDATA", &dir);
        let flag = dir.join("com.tokibi.desktop").join(ENABLED_FLAG);
        assert!(!is_enabled() && !flag.exists());

        set_enabled_persistent(true).unwrap();
        assert!(is_enabled() && flag.exists());

        deck_board().set_external(PROVIDER, "a1", "tkb.Nora", DeckStatus::Wait, 0);
        assert!(deck_board().snapshot(1).iter().any(|a| a.provider == PROVIDER));

        set_enabled_persistent(false).unwrap();
        assert!(!is_enabled() && !flag.exists());
        assert!(deck_board().snapshot(1).iter().all(|a| a.provider != PROVIDER));
        // Desligar de novo (sem arquivo) não dá erro.
        set_enabled_persistent(false).unwrap();

        // Se o marcador não puder ser removido (aqui: o caminho é uma pasta), devolve erro e o estado
        // em memória não muda.
        set_enabled(true);
        std::fs::create_dir_all(flag.join("x")).unwrap();
        assert!(set_enabled_persistent(false).is_err());
        assert!(is_enabled());
        set_enabled(false);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
