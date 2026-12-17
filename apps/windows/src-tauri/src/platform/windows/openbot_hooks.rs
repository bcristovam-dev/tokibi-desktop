//! Instalador opt-in dos hooks do Tokibi nas pastas dos agentes do OpenBot.
//!
//! # Por que existe
//! O OpenBot abre o Claude Code com `--setting-sources=project,local`, então os hooks globais de
//! `~/.claude/settings.json` NÃO valem para os agentes dele. Já o arquivo de configuração local da pasta do
//! agente (`<pasta do agente>\.claude\settings.local.json`) vale, e o Claude o relê sem reiniciar a sessão.
//! Com o hook nessa pasta o agente avisa o Tokibi na hora (início, trabalho, fim), sem varrer arquivos.
//!
//! # Regras de segurança (skill `desktop-security`)
//! - Opt-in: nada é gravado sem o clique do usuário; antes há prévia (diff) e depois há desfazer.
//! - Só grava em `<raiz>\agent-<id>\.claude\settings.local.json`. A raiz é a pasta padrão do OpenBot
//!   (`%USERPROFILE%\OpenBot\Agents`) ou a que o usuário escolher (validada: caminho absoluto, sem `..`, pasta
//!   real e não atalho). Só entram pastas filhas com nome `agent-<letras/números/->`; atalhos (link
//!   simbólico) em `.claude` ou no arquivo são recusados.
//! - Mescla sem apagar nada do usuário (reaproveita o mesmo mesclador dos hooks globais), faz backup
//!   `.tokibi-bak` e grava por arquivo temporário + rename. JSON inválido ou grande demais NÃO é tocado.
//! - Não instala `PermissionRequest`: esse hook é bloqueante (espera até ~85 s) e atrasaria o fluxo de
//!   permissão do próprio OpenBot; o "esperando você" do OpenBot já vem do leitor da API local.
//! - Não lê token nem conteúdo de conversa; só os JSON de configuração do agente (até 2 MiB cada).
//! - Nada disso passa pela rede.
//!
//! # Codex (mesmo fluxo, outro arquivo)
//! O OpenBot roda o Codex num processo único (`codex app-server`) com a pasta do agente como `cwd`. O Codex 0.174
//! lê hooks de `<pasta do agente>\.codex\hooks.json` (formato `{"hooks": {"<Evento>": [...]}}`). Instalamos só
//! o necessário para a presença: `SessionStart` (abre), `UserPromptSubmit` (trabalhando), `Stop` e `Interrupt`
//! (fim de turno: o agente continua online) e `SessionEnd` (fecha). `PermissionRequest` (bloqueante) e
//! `PostToolUse` (um processo por ferramenta, sem ganho de estado) ficam de fora.
//! O Codex só carrega esse arquivo se a pasta for projeto confiável e só roda o hook depois de ele ser aprovado
//! (hash de confiança em `CODEX_HOME/config.toml`). O Tokibi NUNCA grava nesse `config.toml`: a aprovação é um
//! passo do usuário (comando `/hooks` do Codex).

use std::fs;
use std::path::{Component, Path, PathBuf};

use serde::Serialize;
use serde_json::Value;

use crate::ai_telemetry::{
    atomic_write_bytes, build_hook_install_plan_filtered, build_hook_remove_plan, create_backup_file,
    inspect_hooks_json_counts, read_optional_config_string, MAX_HOOK_CONFIG_BYTES,
};

/// Qual CLI de agente recebe os hooks na pasta do agente do OpenBot.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Provider {
    Claude,
    Codex,
}

impl Provider {
    /// Nome usado pelo instalador comum e pelo relé `--agent-hook <nome>`.
    fn name(self) -> &'static str {
        match self {
            Provider::Claude => "claude",
            Provider::Codex => "codex",
        }
    }

    /// Pasta de configuração dentro da pasta do agente.
    fn dir_name(self) -> &'static str {
        match self {
            Provider::Claude => ".claude",
            Provider::Codex => ".codex",
        }
    }

    /// Arquivo de hooks dentro da pasta de configuração.
    fn file_name(self) -> &'static str {
        match self {
            Provider::Claude => "settings.local.json",
            Provider::Codex => "hooks.json",
        }
    }

    /// Eventos que NÃO entram nos agentes do OpenBot (ver cabeçalho).
    fn skip_events(self) -> &'static [&'static str] {
        match self {
            Provider::Claude => SKIP_EVENTS_CLAUDE,
            Provider::Codex => SKIP_EVENTS_CODEX,
        }
    }

    /// No "Desfazer", apaga o arquivo que o próprio Tokibi criou e que ficou vazio (sem backup = não havia original).
    /// Só no Codex: um `hooks.json` vazio mudaria o hash de confiança à toa; o fluxo do Claude fica como era.
    fn remove_empty_file_on_undo(self) -> bool {
        matches!(self, Provider::Codex)
    }

    /// Texto curto da prévia (o que acontece depois de instalar).
    fn preview_note(self) -> &'static str {
        match self {
            Provider::Claude => {
                "Não instala PermissionRequest (bloqueante). Agentes já abertos passam a avisar sem reiniciar. \
                 Agentes criados depois precisam de nova instalação."
            }
            Provider::Codex => {
                "Só os eventos de presença (início, prompt, fim de turno, interrupção, fim de sessão); sem \
                 PermissionRequest e sem PostToolUse. O Codex só usa o arquivo se a pasta do agente for projeto \
                 confiável e se você aprovar o hook (/hooks no Codex). O Tokibi não mexe no config.toml do Codex."
            }
        }
    }
}

/// Eventos que NÃO entram nos agentes do OpenBot com Claude (ver cabeçalho).
const SKIP_EVENTS_CLAUDE: &[&str] = &["PermissionRequest"];
/// Eventos do Codex fora da presença: o de permissão é bloqueante e o de ferramenta custa um processo por uso.
const SKIP_EVENTS_CODEX: &[&str] = &["PermissionRequest", "PostToolUse"];
/// Arquivo (em `%LOCALAPPDATA%\com.tokibi.desktop`) com a raiz escolhida pelo usuário. Sem ele, vale a padrão.
const ROOT_OVERRIDE_FILE: &str = "openbot-agents-root.txt";
/// Teto de pastas de agente olhadas.
const MAX_AGENT_DIRS: usize = 256;
/// Teto de bytes do arquivo da raiz escolhida.
const MAX_ROOT_FILE_BYTES: usize = 1024;

/// Uma pasta de agente do OpenBot encontrada.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct AgentTarget {
    pub id: String,
    pub dir: PathBuf,
}

/// Um agente na lista da interface.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct OpenBotHooksAgentDto {
    pub id: String,
    /// Nome amigável (do leitor da API) ou o id curto.
    pub name: String,
    pub installed: bool,
    /// Hooks de outros programas neste arquivo (ficam intactos).
    pub foreign_hooks: u16,
    /// Vazio se está tudo bem; senão um código curto (ex.: `ai_hook_config_invalid_json`).
    pub problem: String,
}

/// Estado geral mostrado na interface.
#[derive(Debug, Clone, Serialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub(crate) struct OpenBotHooksStatusDto {
    /// Raiz das pastas de agentes, com o caminho do usuário trocado por `~`.
    pub root_masked: String,
    /// `true` se a raiz foi escolhida pelo usuário (não é a padrão).
    pub root_is_custom: bool,
    pub root_exists: bool,
    pub agents: Vec<OpenBotHooksAgentDto>,
    /// Quantos arquivos esta operação mudou (0 numa leitura simples).
    pub changed: u32,
    /// Quantos agentes falharam nesta operação (os demais seguem).
    pub failed: u32,
}

/// Prévia agregada da instalação em todos os agentes.
#[derive(Debug, Clone, Serialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub(crate) struct OpenBotHooksPreviewDto {
    pub agents_total: u32,
    pub agents_to_change: u32,
    pub agents_already_ok: u32,
    /// Agentes que serão pulados (arquivo ilegível, JSON inválido, atalho...).
    pub agents_blocked: u32,
    pub will_create_files: u32,
    pub events_to_add: Vec<String>,
    pub preserved_third_party_count: u16,
    /// Recorte do primeiro agente que vai mudar (exemplo do antes/depois).
    pub example_path_masked: String,
    pub before_excerpt: String,
    pub after_excerpt: String,
    pub note: String,
}

/// Pasta de dados do Tokibi (`%LOCALAPPDATA%\com.tokibi.desktop`).
fn data_dir() -> Option<PathBuf> {
    std::env::var_os("LOCALAPPDATA").map(|d| PathBuf::from(d).join("com.tokibi.desktop"))
}

fn home_dir() -> Option<PathBuf> {
    std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME")).map(PathBuf::from)
}

/// Raiz padrão do OpenBot: `%USERPROFILE%\OpenBot\Agents`.
fn default_root() -> Option<PathBuf> {
    home_dir().map(|h| h.join("OpenBot").join("Agents"))
}

/// Caminho com a pasta do usuário trocada por `~` (para mostrar sem expor o nome da conta).
fn mask_path(p: &Path) -> String {
    let txt = p.to_string_lossy().replace('\\', "/");
    if let Some(home) = home_dir() {
        let h = home.to_string_lossy().replace('\\', "/");
        // `get` (e não `[..]`): o corte por byte não pode cair no meio de uma letra acentuada.
        if !h.is_empty() {
            if let (Some(head), Some(rest)) = (txt.get(..h.len()), txt.get(h.len()..)) {
                if head.eq_ignore_ascii_case(&h) {
                    return format!("~{rest}");
                }
            }
        }
    }
    txt
}

/// Valida uma raiz escolhida: absoluta, sem `..`, existente, pasta real (não atalho).
fn validate_root(p: &Path) -> Result<PathBuf, &'static str> {
    if !p.is_absolute() || p.components().any(|c| matches!(c, Component::ParentDir)) {
        return Err("openbot_hooks_root_invalid");
    }
    let meta = fs::symlink_metadata(p).map_err(|_| "openbot_hooks_root_invalid")?;
    if !meta.is_dir() || meta.file_type().is_symlink() {
        return Err("openbot_hooks_root_invalid");
    }
    Ok(p.to_path_buf())
}

/// Guarda (ou, com `None`/vazio, apaga) a raiz escolhida pelo usuário.
pub(crate) fn set_root(path: Option<&str>) -> Result<(), &'static str> {
    let file = data_dir().ok_or("openbot_hooks_root_unavailable")?.join(ROOT_OVERRIDE_FILE);
    match path.map(str::trim).filter(|s| !s.is_empty()) {
        None => match fs::remove_file(&file) {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(_) => Err("openbot_hooks_root_write_failed"),
        },
        Some(raw) => {
            let root = validate_root(Path::new(raw))?;
            if let Some(dir) = file.parent() {
                fs::create_dir_all(dir).map_err(|_| "openbot_hooks_root_write_failed")?;
            }
            atomic_write_bytes(&file, root.to_string_lossy().as_bytes()).map_err(|_| "openbot_hooks_root_write_failed")
        }
    }
}

/// Raiz em uso: a escolhida (revalidada) ou a padrão. O `bool` diz se é a escolhida.
fn effective_root() -> Result<(PathBuf, bool), &'static str> {
    if let Some(file) = data_dir().map(|d| d.join(ROOT_OVERRIDE_FILE)) {
        if let Some(raw) = read_optional_config_string(&file, MAX_ROOT_FILE_BYTES)? {
            let raw = raw.trim();
            if !raw.is_empty() {
                return Ok((validate_root(Path::new(raw))?, true));
            }
        }
    }
    default_root().map(|r| (r, false)).ok_or("openbot_hooks_root_unavailable")
}

/// O id vira nome de pasta: só letras, números, `-` e `_`, e começa com `agent-`.
fn is_agent_dir_name(name: &str) -> bool {
    name.len() > "agent-".len()
        && name.len() <= 80
        && name.starts_with("agent-")
        && name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

/// Lista as pastas `agent-*` (só pastas de verdade, nunca atalhos). Raiz inexistente = lista vazia.
fn list_agents(root: &Path) -> Vec<AgentTarget> {
    let Ok(entries) = fs::read_dir(root) else {
        return Vec::new();
    };
    let mut out: Vec<AgentTarget> = entries
        .take(MAX_AGENT_DIRS)
        .flatten()
        .filter(|e| e.file_type().is_ok_and(|t| t.is_dir()))
        .filter_map(|e| {
            let name = e.file_name().into_string().ok()?;
            is_agent_dir_name(&name).then(|| AgentTarget { dir: e.path(), id: name })
        })
        .collect();
    out.sort_by(|a, b| a.id.cmp(&b.id));
    out
}

/// Arquivo de configuração local do agente (Claude: `.claude\settings.local.json`; Codex: `.codex\hooks.json`).
fn settings_path(agent_dir: &Path, p: Provider) -> PathBuf {
    agent_dir.join(p.dir_name()).join(p.file_name())
}

/// Caminho mostrado na prévia (sem unidade nem conta do usuário).
fn masked_config_path(id: &str, p: Provider) -> String {
    format!("{id}/{}/{}", p.dir_name(), p.file_name())
}

/// A pasta de configuração e o arquivo, quando existem, precisam ser de verdade (nada de atalho que desvie a gravação).
fn target_is_safe(agent_dir: &Path, p: Provider) -> bool {
    let is_real = |path: &Path, want_dir: bool| match fs::symlink_metadata(path) {
        Ok(m) => !m.file_type().is_symlink() && if want_dir { m.is_dir() } else { m.is_file() },
        Err(e) => e.kind() == std::io::ErrorKind::NotFound,
    };
    is_real(&agent_dir.join(p.dir_name()), true) && is_real(&settings_path(agent_dir, p), false)
}

fn short_id(id: &str) -> String {
    id.strip_prefix("agent-").unwrap_or(id).chars().take(8).collect()
}

/// Estado de um agente (só leitura).
fn agent_dto(t: &AgentTarget, p: Provider, name_of: &dyn Fn(&str) -> Option<String>) -> OpenBotHooksAgentDto {
    let name = name_of(&t.id).unwrap_or_else(|| short_id(&t.id));
    let mut dto = OpenBotHooksAgentDto { id: t.id.clone(), name, installed: false, foreign_hooks: 0, problem: String::new() };
    if !target_is_safe(&t.dir, p) {
        dto.problem = "openbot_hooks_target_unsafe".to_owned();
        return dto;
    }
    match read_optional_config_string(&settings_path(&t.dir, p), MAX_HOOK_CONFIG_BYTES) {
        Ok(None) => {}
        Ok(Some(raw)) => {
            if serde_json::from_str::<Value>(raw.trim_start_matches('\u{feff}').trim()).is_ok() {
                let (tokibi, foreign) = inspect_hooks_json_counts(&raw);
                dto.installed = tokibi > 0;
                dto.foreign_hooks = foreign;
            } else {
                dto.problem = "ai_hook_config_invalid_json".to_owned();
            }
        }
        Err(code) => dto.problem = code.to_owned(),
    }
    dto
}

/// Estado atual de todos os agentes da raiz em uso (hooks do Claude).
pub(crate) fn status(name_of: &dyn Fn(&str) -> Option<String>) -> Result<OpenBotHooksStatusDto, &'static str> {
    status_for(Provider::Claude, name_of)
}

/// Estado atual de todos os agentes da raiz em uso para o CLI escolhido.
pub(crate) fn status_for(p: Provider, name_of: &dyn Fn(&str) -> Option<String>) -> Result<OpenBotHooksStatusDto, &'static str> {
    let (root, custom) = effective_root()?;
    Ok(status_at(&root, custom, p, name_of))
}

fn status_at(root: &Path, custom: bool, p: Provider, name_of: &dyn Fn(&str) -> Option<String>) -> OpenBotHooksStatusDto {
    OpenBotHooksStatusDto {
        root_masked: mask_path(root),
        root_is_custom: custom,
        root_exists: fs::symlink_metadata(root).is_ok_and(|m| m.is_dir() && !m.file_type().is_symlink()),
        agents: list_agents(root).iter().map(|t| agent_dto(t, p, name_of)).collect(),
        changed: 0,
        failed: 0,
    }
}

/// Resultado de planejar um agente.
enum Plan {
    /// Já está instalado exatamente como seria gravado.
    AlreadyOk,
    /// Vai gravar `merged` (`existing` é o conteúdo atual, se houver).
    Change { existing: Option<String>, merged: String, preview: tokibi_contracts::gadgets_hub::GadgetsAiHookPreviewV1 },
    /// Não dá para mexer (motivo em código curto).
    Blocked,
}

fn plan_agent(t: &AgentTarget, p: Provider, exe: &str) -> Plan {
    if !target_is_safe(&t.dir, p) {
        return Plan::Blocked;
    }
    let path = settings_path(&t.dir, p);
    let Ok(existing) = read_optional_config_string(&path, MAX_HOOK_CONFIG_BYTES) else {
        return Plan::Blocked;
    };
    let masked = masked_config_path(&t.id, p);
    let Ok((merged, preview)) = build_hook_install_plan_filtered(p.name(), existing.as_deref(), exe, &masked, p.skip_events()) else {
        return Plan::Blocked;
    };
    if let Some(old) = existing.as_deref() {
        let same = match (
            serde_json::from_str::<Value>(old.trim_start_matches('\u{feff}').trim()),
            serde_json::from_str::<Value>(&merged),
        ) {
            (Ok(a), Ok(b)) => a == b,
            _ => false,
        };
        if same {
            return Plan::AlreadyOk;
        }
    }
    Plan::Change { existing, merged, preview }
}

/// Prévia (diff) da instalação em todos os agentes, sem gravar nada.
pub(crate) fn preview_install(exe: &str) -> Result<OpenBotHooksPreviewDto, &'static str> {
    preview_install_for(Provider::Claude, exe)
}

/// Prévia da instalação para o CLI escolhido (Claude ou Codex), sem gravar nada.
pub(crate) fn preview_install_for(p: Provider, exe: &str) -> Result<OpenBotHooksPreviewDto, &'static str> {
    let (root, _) = effective_root()?;
    Ok(preview_install_at(&root, p, exe))
}

fn preview_install_at(root: &Path, p: Provider, exe: &str) -> OpenBotHooksPreviewDto {
    let mut out = OpenBotHooksPreviewDto { note: p.preview_note().to_owned(), ..Default::default() };
    for t in list_agents(root) {
        out.agents_total += 1;
        match plan_agent(&t, p, exe) {
            Plan::AlreadyOk => out.agents_already_ok += 1,
            Plan::Blocked => out.agents_blocked += 1,
            Plan::Change { existing, preview, .. } => {
                out.agents_to_change += 1;
                if existing.is_none() {
                    out.will_create_files += 1;
                }
                out.preserved_third_party_count = out.preserved_third_party_count.saturating_add(preview.preserved_third_party_count);
                if out.events_to_add.is_empty() {
                    out.events_to_add = preview.events_to_add.clone();
                    out.example_path_masked = preview.config_path_masked.clone();
                    out.before_excerpt = preview.before_excerpt.clone();
                    out.after_excerpt = preview.after_excerpt.clone();
                }
            }
        }
    }
    out
}

/// Instala os hooks em todos os agentes. Um agente com problema não impede os outros.
pub(crate) fn install_all(exe: &str, name_of: &dyn Fn(&str) -> Option<String>) -> Result<OpenBotHooksStatusDto, &'static str> {
    install_all_for(Provider::Claude, exe, name_of)
}

/// Instala os hooks do CLI escolhido em todos os agentes (Codex: só depois do clique do usuário, nunca sozinho).
pub(crate) fn install_all_for(p: Provider, exe: &str, name_of: &dyn Fn(&str) -> Option<String>) -> Result<OpenBotHooksStatusDto, &'static str> {
    if exe.trim().is_empty() {
        return Err("ai_hook_executable_missing");
    }
    let (root, custom) = effective_root()?;
    let (mut changed, mut failed) = (0u32, 0u32);
    for t in list_agents(&root) {
        match plan_agent(&t, p, exe) {
            Plan::AlreadyOk => {}
            Plan::Blocked => failed += 1,
            Plan::Change { existing, merged, .. } => {
                if write_with_backup(&t, p, existing.as_deref(), &merged).is_ok() {
                    changed += 1;
                } else {
                    failed += 1;
                }
            }
        }
    }
    let mut st = status_at(&root, custom, p, name_of);
    st.changed = changed;
    st.failed = failed;
    Ok(st)
}

/// Remove só os hooks do Tokibi de todos os agentes (o que é de outros programas fica).
pub(crate) fn uninstall_all(name_of: &dyn Fn(&str) -> Option<String>) -> Result<OpenBotHooksStatusDto, &'static str> {
    uninstall_all_for(Provider::Claude, name_of)
}

/// Desfaz a instalação do CLI escolhido: tira só o que é do Tokibi.
pub(crate) fn uninstall_all_for(p: Provider, name_of: &dyn Fn(&str) -> Option<String>) -> Result<OpenBotHooksStatusDto, &'static str> {
    let (root, custom) = effective_root()?;
    Ok(uninstall_at(&root, custom, p, name_of))
}

fn uninstall_at(root: &Path, custom: bool, p: Provider, name_of: &dyn Fn(&str) -> Option<String>) -> OpenBotHooksStatusDto {
    let (mut changed, mut failed) = (0u32, 0u32);
    for t in list_agents(root) {
        if !target_is_safe(&t.dir, p) {
            failed += 1;
            continue;
        }
        let path = settings_path(&t.dir, p);
        let Ok(existing) = read_optional_config_string(&path, MAX_HOOK_CONFIG_BYTES) else {
            failed += 1;
            continue;
        };
        let Some(existing) = existing else { continue };
        if inspect_hooks_json_counts(&existing).0 == 0 {
            continue;
        }
        match build_hook_remove_plan(p.name(), &existing) {
            Ok((cleaned, _)) => {
                // Arquivo criado pelo Tokibi (sem `.tokibi-bak` = não havia original) que ficou vazio: apaga,
                // em vez de deixar um `{}` solto. Com backup, ou com qualquer conteúdo de outro programa, só reescreve.
                let bak = path.with_file_name(format!("{}.tokibi-bak", p.file_name()));
                if p.remove_empty_file_on_undo() && !bak.exists() && is_empty_hooks_config(&cleaned) {
                    if fs::remove_file(&path).is_ok() {
                        changed += 1;
                    } else {
                        failed += 1;
                    }
                } else if write_with_backup(&t, p, Some(&existing), &cleaned).is_ok() {
                    changed += 1;
                } else {
                    failed += 1;
                }
            }
            Err(_) => failed += 1,
        }
    }
    let mut st = status_at(root, custom, p, name_of);
    st.changed = changed;
    st.failed = failed;
    st
}

/// `true` se o JSON é só `{}` (nenhuma chave: nem hooks, nem descrição, nem nada de outro programa).
fn is_empty_hooks_config(json: &str) -> bool {
    serde_json::from_str::<Value>(json.trim_start_matches('\u{feff}').trim())
        .ok()
        .and_then(|v| v.as_object().map(|o| o.is_empty()))
        .unwrap_or(false)
}

/// Backup `.tokibi-bak` (se já havia arquivo) e gravação atômica.
fn write_with_backup(t: &AgentTarget, p: Provider, existing: Option<&str>, new_json: &str) -> Result<(), &'static str> {
    let path = settings_path(&t.dir, p);
    fs::create_dir_all(path.parent().ok_or("ai_hook_dir_create_failed")?).map_err(|_| "ai_hook_dir_create_failed")?;
    // Revalida depois de criar a pasta: se virou atalho no meio do caminho, não grava.
    if !target_is_safe(&t.dir, p) {
        return Err("openbot_hooks_target_unsafe");
    }
    // Guarda só o PRIMEIRO backup: depois de "Desfazer" ou de uma reinstalação, ele continua sendo o original do usuário.
    if let Some(orig) = existing {
        let bak = path.with_file_name(format!("{}.tokibi-bak", p.file_name()));
        if !bak.exists() {
            create_backup_file(&path, orig.as_bytes())?;
        }
    }
    atomic_write_bytes(&path, new_json.as_bytes()).map_err(|_| "ai_hook_write_failed")
}

/// Teto de linhas comparadas no diff do dry-run (acima disso mostra só o resultado, sem comparar).
const MAX_DIFF_LINES: usize = 1500;

/// Diff de linhas (`-` saiu, `+` entrou, espaço = igual), por maior subsequência comum. `None` se for grande demais.
fn line_diff(old: &str, new: &str) -> Option<String> {
    let a: Vec<&str> = old.lines().collect();
    let b: Vec<&str> = new.lines().collect();
    if a.len() > MAX_DIFF_LINES || b.len() > MAX_DIFF_LINES {
        return None;
    }
    // Tabela do comprimento da maior subsequência comum dos sufixos.
    let mut lcs = vec![vec![0u32; b.len() + 1]; a.len() + 1];
    for i in (0..a.len()).rev() {
        for j in (0..b.len()).rev() {
            lcs[i][j] = if a[i] == b[j] { lcs[i + 1][j + 1] + 1 } else { lcs[i + 1][j].max(lcs[i][j + 1]) };
        }
    }
    let (mut i, mut j) = (0usize, 0usize);
    let mut out = String::new();
    while i < a.len() || j < b.len() {
        if i < a.len() && j < b.len() && a[i] == b[j] {
            out.push_str(&format!("  {}\n", a[i]));
            i += 1;
            j += 1;
        } else if j < b.len() && (i == a.len() || lcs[i][j + 1] >= lcs[i + 1][j]) {
            out.push_str(&format!("+ {}\n", b[j]));
            j += 1;
        } else {
            out.push_str(&format!("- {}\n", a[i]));
            i += 1;
        }
    }
    Some(out)
}

/// Dry-run: mostra o diff EXATO que a instalação gravaria na pasta de UM agente, sem gravar nada.
///
/// Só lê o arquivo de hooks do agente (até 2 MiB). Recusa pasta que não seja `agent-<id>` real (sem atalho).
fn dry_run_report(p: Provider, agent_dir: &Path, exe: &str) -> Result<String, &'static str> {
    if !agent_dir.is_absolute() || agent_dir.components().any(|c| matches!(c, Component::ParentDir)) {
        return Err("openbot_hooks_root_invalid");
    }
    let meta = fs::symlink_metadata(agent_dir).map_err(|_| "openbot_hooks_root_invalid")?;
    let id = agent_dir.file_name().and_then(|n| n.to_str()).unwrap_or("").to_owned();
    if !meta.is_dir() || meta.file_type().is_symlink() || !is_agent_dir_name(&id) {
        return Err("openbot_hooks_root_invalid");
    }
    if exe.trim().is_empty() {
        return Err("ai_hook_executable_missing");
    }
    let t = AgentTarget { id: id.clone(), dir: agent_dir.to_path_buf() };
    let masked = masked_config_path(&id, p);
    let mut out = format!("DRY-RUN: nada foi gravado.\nCLI: {}\nArquivo: {masked}\n", p.name());
    match plan_agent(&t, p, exe) {
        Plan::Blocked => out.push_str("Resultado: BLOQUEADO (arquivo ilegível, JSON inválido, grande demais ou atalho). Nada seria tocado.\n"),
        Plan::AlreadyOk => out.push_str("Resultado: já está instalado exatamente assim. Nada mudaria.\n"),
        Plan::Change { existing, merged, preview } => {
            let before = existing.as_deref().unwrap_or("");
            out.push_str(&format!(
                "Resultado: {}\nEventos que seriam adicionados: {}\nHooks de outros programas preservados: {}\n",
                if existing.is_some() { "o arquivo seria ALTERADO" } else { "o arquivo seria CRIADO" },
                preview.events_to_add.join(", "),
                preview.preserved_third_party_count
            ));
            if existing.is_some() {
                out.push_str(&format!("Backup antes de gravar: {}.tokibi-bak (só o primeiro; nunca é sobrescrito)\n", p.file_name()));
            }
            out.push_str(&format!("Desfazer: remove só as entradas do Tokibi ({} --agent-hook).\n", p.name()));
            out.push_str("--- diff (- sai, + entra) ---\n");
            match line_diff(before, &merged) {
                Some(d) => out.push_str(&d),
                None => out.push_str(&merged),
            }
        }
    }
    out.push_str(&format!("Observação: {}\n", p.preview_note()));
    Ok(out)
}

/// Ponto de entrada do dry-run por linha de comando: `--openbot-hooks-dry-run <claude|codex> <pasta-do-agente> [exe]`.
///
/// Só imprime o diff na saída padrão; não grava arquivo, não usa a rede e não abre a interface.
///
/// # Retorno
/// `Some(codigo)` se a flag estava presente (0 = ok, 2 = erro); `None` no fluxo normal do aplicativo.
pub(crate) fn try_run_dry_run_cli_from_args() -> Option<i32> {
    let args: Vec<String> = std::env::args().collect();
    let idx = args.iter().position(|a| a == "--openbot-hooks-dry-run")?;
    let provider = match args.get(idx + 1).map(String::as_str) {
        Some("claude") => Provider::Claude,
        Some("codex") => Provider::Codex,
        _ => {
            eprintln!("uso: --openbot-hooks-dry-run <claude|codex> <pasta-do-agente> [exe]");
            return Some(2);
        }
    };
    let Some(dir) = args.get(idx + 2) else {
        eprintln!("uso: --openbot-hooks-dry-run <claude|codex> <pasta-do-agente> [exe]");
        return Some(2);
    };
    let exe = match args.get(idx + 3) {
        Some(e) => e.clone(),
        None => match std::env::current_exe() {
            Ok(e) => e.to_string_lossy().to_string(),
            Err(_) => {
                eprintln!("ai_hook_executable_missing");
                return Some(2);
            }
        },
    };
    match dry_run_report(provider, Path::new(dir), &exe) {
        Ok(report) => {
            print!("{report}");
            Some(0)
        }
        Err(code) => {
            eprintln!("{code}");
            Some(2)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const C: Provider = Provider::Claude;
    const X: Provider = Provider::Codex;

    fn tmp(tag: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("tokibi-obhooks-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(&p).unwrap();
        p
    }

    fn no_names(_: &str) -> Option<String> {
        None
    }

    const EXE: &str = "C:\\Tokibi\\tokibi.exe";

    #[test]
    fn so_pastas_agent_com_nome_seguro_entram() {
        let root = tmp("lista");
        for d in ["agent-aaa", "agent-b_2", "agent-", "agente-x", "outra", "agent-ruim nome", "agent-a.b"] {
            fs::create_dir_all(root.join(d)).unwrap();
        }
        fs::write(root.join("agent-arquivo"), b"x").unwrap();
        let ids: Vec<_> = list_agents(&root).into_iter().map(|t| t.id).collect();
        assert_eq!(ids, vec!["agent-aaa".to_owned(), "agent-b_2".to_owned()]);
        assert!(list_agents(&root.join("nao-existe")).is_empty());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn instala_sem_permission_request_preserva_terceiros_e_faz_backup() {
        let root = tmp("instala");
        let a = root.join("agent-novo");
        let b = root.join("agent-antigo");
        fs::create_dir_all(&a).unwrap();
        fs::create_dir_all(b.join(".claude")).unwrap();
        let original = r#"{"permissions":{"allow":["Bash(ls)"]},"hooks":{"Stop":[{"hooks":[{"type":"command","command":"meu-script.cmd"}]}]}}"#;
        fs::write(settings_path(&b, C), original).unwrap();

        let prev = preview_install_at(&root, C, EXE);
        assert_eq!((prev.agents_total, prev.agents_to_change, prev.will_create_files, prev.agents_blocked), (2, 2, 1, 0));
        assert!(!prev.events_to_add.iter().any(|e| e == "PermissionRequest"));
        assert!(prev.events_to_add.iter().any(|e| e == "Stop"));
        // A prévia não grava nada.
        assert!(!settings_path(&a, C).exists());
        assert_eq!(fs::read_to_string(settings_path(&b, C)).unwrap(), original);

        let st = {
            let (mut changed, mut failed) = (0, 0);
            for t in list_agents(&root) {
                match plan_agent(&t, C, EXE) {
                    Plan::Change { existing, merged, .. } => {
                        write_with_backup(&t, C, existing.as_deref(), &merged).unwrap();
                        changed += 1;
                    }
                    _ => failed += 1,
                }
            }
            (changed, failed)
        };
        assert_eq!(st, (2, 0));
        let novo: Value = serde_json::from_str(&fs::read_to_string(settings_path(&a, C)).unwrap()).unwrap();
        assert!(novo["hooks"].get("PermissionRequest").is_none());
        assert!(novo["hooks"].get("SessionStart").is_some());
        let antigo: Value = serde_json::from_str(&fs::read_to_string(settings_path(&b, C)).unwrap()).unwrap();
        assert_eq!(antigo["permissions"]["allow"][0], "Bash(ls)");
        let stop = antigo["hooks"]["Stop"].as_array().unwrap();
        assert!(stop.iter().any(|g| g.to_string().contains("meu-script.cmd")));
        assert!(stop.iter().any(|g| g.to_string().contains("--agent-hook")));
        assert_eq!(fs::read_to_string(b.join(".claude").join("settings.local.json.tokibi-bak")).unwrap(), original);

        // Instalar de novo é no-op (não reescreve nem refaz o backup).
        let again = preview_install_at(&root, C, EXE);
        assert_eq!((again.agents_to_change, again.agents_already_ok), (0, 2));
        let s = status_at(&root, false, C, &no_names);
        assert!(s.agents.iter().all(|x| x.installed && x.problem.is_empty()));
        assert_eq!(s.agents.iter().find(|x| x.id == "agent-antigo").unwrap().foreign_hooks, 1);

        // Desfazer: tira só o do Tokibi, o script do usuário e as permissões ficam.
        for t in list_agents(&root) {
            let ex = read_optional_config_string(&settings_path(&t.dir, C), MAX_HOOK_CONFIG_BYTES).unwrap().unwrap();
            let (cleaned, n) = build_hook_remove_plan("claude", &ex).unwrap();
            assert!(n > 0);
            write_with_backup(&t, C, Some(&ex), &cleaned).unwrap();
        }
        let depois: Value = serde_json::from_str(&fs::read_to_string(settings_path(&b, C)).unwrap()).unwrap();
        assert_eq!(depois, serde_json::from_str::<Value>(original).unwrap());
        assert!(status_at(&root, false, C, &no_names).agents.iter().all(|x| !x.installed));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn json_invalido_nao_e_tocado_e_nao_derruba_os_outros() {
        let root = tmp("invalido");
        let ruim = root.join("agent-ruim");
        let bom = root.join("agent-bom");
        fs::create_dir_all(ruim.join(".claude")).unwrap();
        fs::create_dir_all(&bom).unwrap();
        fs::write(settings_path(&ruim, C), "{ isso nao e json").unwrap();
        let p = preview_install_at(&root, C, EXE);
        assert_eq!((p.agents_to_change, p.agents_blocked), (1, 1));
        let s = status_at(&root, false, C, &no_names);
        assert_eq!(s.agents.iter().find(|x| x.id == "agent-ruim").unwrap().problem, "ai_hook_config_invalid_json");
        assert_eq!(fs::read_to_string(settings_path(&ruim, C)).unwrap(), "{ isso nao e json");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn raiz_escolhida_precisa_ser_absoluta_sem_ponto_ponto_e_pasta_real() {
        let root = tmp("raiz");
        assert!(validate_root(&root).is_ok());
        assert!(validate_root(Path::new("relativo/agentes")).is_err());
        assert!(validate_root(&root.join("..").join("x")).is_err());
        assert!(validate_root(&root.join("nao-existe")).is_err());
        let arq = root.join("arquivo.txt");
        fs::write(&arq, b"x").unwrap();
        assert!(validate_root(&arq).is_err());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn nome_amigavel_vem_do_leitor_e_o_caminho_mostrado_esconde_a_conta() {
        let root = tmp("nome");
        fs::create_dir_all(root.join("agent-bb1134b1-d3a8")).unwrap();
        let s = status_at(&root, false, C, &|id| (id == "agent-bb1134b1-d3a8").then(|| "tkb.Trevisan".to_owned()));
        assert_eq!(s.agents[0].name, "tkb.Trevisan");
        assert_eq!(status_at(&root, false, C, &no_names).agents[0].name, "bb1134b1");
        if let Some(home) = home_dir() {
            assert_eq!(mask_path(&home.join("OpenBot").join("Agents")), "~/OpenBot/Agents");
        }
        let _ = fs::remove_dir_all(&root);
    }

    /// Refaz o arquivo novo a partir do diff (linhas ` ` e `+`), para provar que o diff é exato.
    fn aplicar_diff(diff: &str) -> String {
        diff.lines()
            .filter_map(|l| l.strip_prefix("+ ").or_else(|| l.strip_prefix("  ")))
            .collect::<Vec<_>>()
            .join("\n")
    }

    #[test]
    fn codex_instala_so_eventos_de_presenca_preserva_terceiros_e_desfaz() {
        let root = tmp("codex-instala");
        let a = root.join("agent-novo");
        let b = root.join("agent-antigo");
        fs::create_dir_all(&a).unwrap();
        fs::create_dir_all(b.join(".codex")).unwrap();
        let original = r#"{"description":"meu","hooks":{"Stop":[{"hooks":[{"type":"command","command":"meu-script.cmd"}]}]}}"#;
        fs::write(settings_path(&b, X), original).unwrap();

        let prev = preview_install_at(&root, X, EXE);
        assert_eq!((prev.agents_total, prev.agents_to_change, prev.will_create_files, prev.agents_blocked), (2, 2, 1, 0));
        // Só presença: sem PermissionRequest (bloqueante) e sem PostToolUse (um processo por ferramenta).
        assert_eq!(prev.events_to_add, vec!["SessionStart", "UserPromptSubmit", "Interrupt", "Stop", "SessionEnd"]);
        // A prévia não grava nada, nem cria a pasta `.codex`.
        assert!(!a.join(".codex").exists());
        assert_eq!(fs::read_to_string(settings_path(&b, X)).unwrap(), original);

        for t in list_agents(&root) {
            match plan_agent(&t, X, EXE) {
                Plan::Change { existing, merged, .. } => write_with_backup(&t, X, existing.as_deref(), &merged).unwrap(),
                _ => panic!("todos deveriam mudar"),
            }
        }
        // Formato do Codex: só `description` e `hooks` no topo (o Codex rejeita campo desconhecido).
        let novo: Value = serde_json::from_str(&fs::read_to_string(settings_path(&a, X)).unwrap()).unwrap();
        let chaves: Vec<&str> = novo.as_object().unwrap().keys().map(String::as_str).collect();
        assert_eq!(chaves, vec!["hooks"]);
        let hooks = novo["hooks"].as_object().unwrap();
        for ev in ["SessionStart", "UserPromptSubmit", "Interrupt", "Stop", "SessionEnd"] {
            let h = &hooks[ev][0]["hooks"][0];
            assert_eq!(h["type"], "command");
            assert_eq!(h["timeout"], 3);
            // Grafia exata do handler do `hooks.json` no Codex (`HookHandlerConfig::Command`): `timeout` em
            // segundos e `commandWindows` para o PowerShell. `timeoutSec` é de OUTRO tipo (requisitos
            // gerenciados / metadados do app-server).
            let mut chaves_h: Vec<&str> = h.as_object().unwrap().keys().map(String::as_str).collect();
            chaves_h.sort_unstable();
            assert_eq!(chaves_h, vec!["command", "commandWindows", "timeout", "type"]);
            assert!(h["commandWindows"].as_str().unwrap().starts_with("& '"));
            assert!(h.get("timeoutSec").is_none());
            assert!(h.get("async").is_none());
            assert!(h["command"].as_str().unwrap().ends_with("--agent-hook codex"));
        }
        assert!(hooks.get("PermissionRequest").is_none() && hooks.get("PostToolUse").is_none());
        // O arquivo do Claude não é tocado nem criado.
        assert!(!a.join(".claude").exists());

        let antigo: Value = serde_json::from_str(&fs::read_to_string(settings_path(&b, X)).unwrap()).unwrap();
        assert_eq!(antigo["description"], "meu");
        let stop = antigo["hooks"]["Stop"].as_array().unwrap();
        assert!(stop.iter().any(|g| g.to_string().contains("meu-script.cmd")));
        assert!(stop.iter().any(|g| g.to_string().contains("--agent-hook codex")));
        assert_eq!(fs::read_to_string(b.join(".codex").join("hooks.json.tokibi-bak")).unwrap(), original);

        // Instalar de novo é no-op.
        let again = preview_install_at(&root, X, EXE);
        assert_eq!((again.agents_to_change, again.agents_already_ok), (0, 2));

        // Desfazer: o arquivo do usuário volta ao que era.
        for t in list_agents(&root) {
            let ex = read_optional_config_string(&settings_path(&t.dir, X), MAX_HOOK_CONFIG_BYTES).unwrap().unwrap();
            let (cleaned, n) = build_hook_remove_plan("codex", &ex).unwrap();
            assert_eq!(n, 5);
            write_with_backup(&t, X, Some(&ex), &cleaned).unwrap();
        }
        let depois: Value = serde_json::from_str(&fs::read_to_string(settings_path(&b, X)).unwrap()).unwrap();
        assert_eq!(depois, serde_json::from_str::<Value>(original).unwrap());
        assert!(status_at(&root, false, X, &no_names).agents.iter().all(|x| !x.installed));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn desfazer_no_codex_apaga_so_o_arquivo_que_o_tokibi_criou_e_ficou_vazio() {
        let root = tmp("codex-desfaz");
        let criado = root.join("agent-criado"); // sem arquivo antes: o Tokibi cria
        let original = root.join("agent-original"); // já tinha hooks.json só com o hook do usuário
        let so_dele = root.join("agent-so-dele"); // arquivo do usuário sem nada do Tokibi
        let vazio_dele = root.join("agent-vazio-dele"); // original `{}` do usuário: tem backup
        for d in [&criado, &original, &so_dele, &vazio_dele] {
            fs::create_dir_all(d.join(".codex")).unwrap();
        }
        let _ = fs::remove_dir_all(criado.join(".codex"));
        let dele = r#"{"hooks":{"Stop":[{"hooks":[{"type":"command","command":"meu-script.cmd"}]}]}}"#;
        fs::write(settings_path(&original, X), dele).unwrap();
        fs::write(settings_path(&so_dele, X), dele).unwrap();
        fs::write(settings_path(&vazio_dele, X), "{}").unwrap();

        for t in list_agents(&root) {
            if t.id == "agent-so-dele" {
                continue; // este nunca recebe instalação
            }
            match plan_agent(&t, X, EXE) {
                Plan::Change { existing, merged, .. } => write_with_backup(&t, X, existing.as_deref(), &merged).unwrap(),
                _ => panic!("deveria mudar"),
            }
        }
        assert!(settings_path(&criado, X).exists());
        assert!(!criado.join(".codex").join("hooks.json.tokibi-bak").exists());

        let st = uninstall_at(&root, false, X, &no_names);
        assert_eq!((st.changed, st.failed), (3, 0));
        // Criado pelo Tokibi e vazio: o arquivo some (sem `{}` solto e sem backup inventado).
        assert!(!settings_path(&criado, X).exists());
        assert!(!criado.join(".codex").join("hooks.json.tokibi-bak").exists());
        // Original com conteúdo: continua, só com o hook do usuário, e o backup fica.
        let o: Value = serde_json::from_str(&fs::read_to_string(settings_path(&original, X)).unwrap()).unwrap();
        assert_eq!(o, serde_json::from_str::<Value>(dele).unwrap());
        assert_eq!(fs::read_to_string(original.join(".codex").join("hooks.json.tokibi-bak")).unwrap(), dele);
        // Original `{}` do usuário: tinha backup, então o arquivo NÃO é apagado.
        assert_eq!(fs::read_to_string(settings_path(&vazio_dele, X)).unwrap().trim(), "{}");
        assert_eq!(fs::read_to_string(vazio_dele.join(".codex").join("hooks.json.tokibi-bak")).unwrap(), "{}");
        // Arquivo do usuário sem hooks do Tokibi: nem é tocado.
        assert_eq!(fs::read_to_string(settings_path(&so_dele, X)).unwrap(), dele);
        // Desfazer de novo é no-op.
        let st2 = uninstall_at(&root, false, X, &no_names);
        assert_eq!((st2.changed, st2.failed), (0, 0));

        assert!(is_empty_hooks_config("{}") && is_empty_hooks_config("\u{feff} {} "));
        assert!(!is_empty_hooks_config(r#"{"description":"x"}"#) && !is_empty_hooks_config("[]") && !is_empty_hooks_config("lixo"));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn claude_e_codex_nao_se_misturam_na_mesma_pasta() {
        let root = tmp("misto");
        let ag = root.join("agent-misto");
        fs::create_dir_all(&ag).unwrap();
        let t = AgentTarget { id: "agent-misto".into(), dir: ag.clone() };
        for p in [C, X] {
            match plan_agent(&t, p, EXE) {
                Plan::Change { existing, merged, .. } => write_with_backup(&t, p, existing.as_deref(), &merged).unwrap(),
                _ => panic!("deveria mudar"),
            }
        }
        let claude = fs::read_to_string(settings_path(&ag, C)).unwrap();
        let codex = fs::read_to_string(settings_path(&ag, X)).unwrap();
        assert!(claude.contains("--agent-hook claude") && !claude.contains("--agent-hook codex"));
        assert!(codex.contains("--agent-hook codex") && !codex.contains("--agent-hook claude"));
        // Só o Claude leva PostToolUse; o Codex não.
        assert!(claude.contains("PostToolUse") && !codex.contains("PostToolUse"));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn dry_run_do_codex_mostra_o_diff_exato_e_nao_grava() {
        let root = tmp("dryrun");
        let novo = root.join("agent-teste-novo");
        let velho = root.join("agent-teste-velho");
        fs::create_dir_all(&novo).unwrap();
        fs::create_dir_all(velho.join(".codex")).unwrap();
        // Arquivo já no formato que o Tokibi grava (JSON com recuo), para o diff mostrar só o que entra.
        let original = serde_json::to_string_pretty(&serde_json::json!({
            "hooks": {"Stop": [{"hooks": [{"type": "command", "command": "meu-script.cmd"}]}]}
        }))
        .unwrap();
        fs::write(settings_path(&velho, X), &original).unwrap();

        let r_novo = dry_run_report(X, &novo, EXE).unwrap();
        assert!(r_novo.contains("DRY-RUN: nada foi gravado.") && r_novo.contains("o arquivo seria CRIADO"));
        // O diff mostrado ao usuário traz a grafia exata do timeout aceita pelo Codex 0.174.0.
        assert!(r_novo.contains("\"timeout\": 3") && !r_novo.contains("timeoutSec"));
        assert!(!novo.join(".codex").exists());

        let r_velho = dry_run_report(X, &velho, EXE).unwrap();
        assert!(r_velho.contains("o arquivo seria ALTERADO") && r_velho.contains("hooks.json.tokibi-bak"));
        assert!(r_velho.contains("Hooks de outros programas preservados: 1"));
        assert_eq!(fs::read_to_string(settings_path(&velho, X)).unwrap(), original);
        assert!(!velho.join(".codex").join("hooks.json.tokibi-bak").exists());

        // O diff reproduz exatamente o que a instalação grava.
        let t = AgentTarget { id: "agent-teste-velho".into(), dir: velho.clone() };
        let Plan::Change { merged, .. } = plan_agent(&t, X, EXE) else { panic!("deveria mudar") };
        let diff = r_velho.split("--- diff (- sai, + entra) ---\n").nth(1).unwrap().split("Observação:").next().unwrap();
        assert_eq!(aplicar_diff(diff), merged);
        // Nada do que o usuário já tinha é removido neste caso.
        assert!(!diff.lines().any(|l| l.starts_with("- ")));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn dry_run_recusa_pasta_que_nao_e_de_agente_ou_relativa() {
        let root = tmp("dryrun-ruim");
        fs::create_dir_all(root.join("qualquer-pasta")).unwrap();
        assert!(dry_run_report(X, &root.join("qualquer-pasta"), EXE).is_err());
        assert!(dry_run_report(X, &root.join("agent-nao-existe"), EXE).is_err());
        assert!(dry_run_report(X, Path::new("agent-relativo"), EXE).is_err());
        assert!(dry_run_report(X, &root.join("..").join("agent-x"), EXE).is_err());
        fs::create_dir_all(root.join("agent-ok")).unwrap();
        assert!(dry_run_report(X, &root.join("agent-ok"), " ").is_err());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn dry_run_de_json_invalido_diz_bloqueado_e_nao_toca() {
        let root = tmp("dryrun-invalido");
        let ag = root.join("agent-ruim");
        fs::create_dir_all(ag.join(".codex")).unwrap();
        fs::write(settings_path(&ag, X), "{ nao e json").unwrap();
        let r = dry_run_report(X, &ag, EXE).unwrap();
        assert!(r.contains("BLOQUEADO"));
        assert_eq!(fs::read_to_string(settings_path(&ag, X)).unwrap(), "{ nao e json");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn line_diff_marca_o_que_entra_e_o_que_sai() {
        assert_eq!(line_diff("a\nb\nc", "a\nx\nc").unwrap(), "  a\n+ x\n- b\n  c\n");
        assert_eq!(line_diff("", "a\nb").unwrap(), "+ a\n+ b\n");
        let grande = "x\n".repeat(MAX_DIFF_LINES + 1);
        assert!(line_diff(&grande, "y").is_none());
    }

    #[cfg(windows)]
    #[test]
    fn atalho_em_claude_e_recusado() {
        let root = tmp("atalho");
        let alvo = tmp("atalho-alvo");
        let ag = root.join("agent-x");
        fs::create_dir_all(&ag).unwrap();
        // Junção de diretório (não exige privilégio): `.claude` aponta para outra pasta.
        let ok = std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(ag.join(".claude"))
            .arg(&alvo)
            .output()
            .map(|o| o.status.success())
            .unwrap_or(false);
        if ok {
            assert!(!target_is_safe(&ag, C));
            assert!(matches!(plan_agent(&AgentTarget { id: "agent-x".into(), dir: ag.clone() }, C, EXE), Plan::Blocked));
            assert!(fs::read_dir(&alvo).unwrap().next().is_none());
        }
        let _ = fs::remove_dir(ag.join(".claude"));
        let _ = fs::remove_dir_all(&root);
        let _ = fs::remove_dir_all(&alvo);
    }
}
