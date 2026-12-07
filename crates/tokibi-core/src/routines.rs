//! Máquina de estados pura, validação de allowlist, analisador de migração legada
//! e formatação COMM do módulo Rotinas do Usuário.
//!
//! Não acessa Win32, processos filhos, sistema de arquivos ou Tauri: concentra
//! invariantes determinísticas, classificação de comandos legados, agendamento diário
//! idempotente, ROI semanal, templates e geração de resumo semanal Markdown.

use crate::focus::{civil_from_days, parse_date_serial};
use std::collections::{BTreeMap, BTreeSet};
use tokibi_contracts::routines::{
    CommClickUpConfigViewV1, CommCreateDemandInputV1, CommDemandEntryV1, CommWeeklySummaryV1,
    LegacyConfigRoutineInputV1, PersistedRoutineItemV1, RoutineActiveRunV1, RoutineBottleneckV1,
    RoutineDefinitionV1, RoutineExecutionStatusV1, RoutineGlobalLogEntryV1, RoutineKindV1,
    RoutineLegacyMigrationItemV1, RoutineLegacyMigrationStatusV1, RoutineLogLevelV1,
    RoutineMinutesByKindV1, RoutineNextScheduledV1, RoutineRunHistoryItemV1, RoutineSafeFolderV1,
    RoutineStepKindV1, RoutineStepV1, RoutineTemplateV1, RoutineUpsertInputV1,
    RoutinesPersistedConfigV1, RoutinesPersistedHistoryV1, RoutinesSnapshotV1,
    RoutinesTerminalLineV1, RoutinesVaultStatusV1, ROUTINES_DEFAULT_TIMEOUT_MS,
    ROUTINES_MAX_COMM_HISTORY, ROUTINES_MAX_GLOBAL_LOG, ROUTINES_MAX_ITEMS,
    ROUTINES_MAX_PINNED_NOTCH, ROUTINES_MAX_SAFE_FOLDERS, ROUTINES_MAX_STDOUT_PREVIEW_CHARS,
    ROUTINES_MAX_STEPS, ROUTINES_MAX_TERMINAL_LINES, ROUTINES_SCHEMA_VERSION,
};

/// Teto de chaves idempotentes retidas para deduplicar agendamentos e comandos repetidos.
const MAX_PROCESSED_KEYS: usize = 256;
/// Extensões permitidas pelo executor estruturado de scripts no Windows.
const WINDOWS_SCRIPT_EXTENSIONS: &[&str] = &[".ps1", ".js", ".py", ".bat", ".cmd"];
/// Built-ins de interpretadores de comando bloqueados na conversão automática do legado.
const SHELL_BUILTINS: &[&str] = &[
    "assoc", "break", "call", "cd", "chcp", "cls", "copy", "date", "del", "dir", "echo",
    "endlocal", "erase", "exit", "for", "ftype", "if", "md", "mkdir", "move", "path", "pause",
    "popd", "prompt", "pushd", "rd", "ren", "rename", "rmdir", "set", "shift", "start", "time",
    "title", "type", "ver", "verify", "vol", ".", "..", "alias", "command", "eval", "exec",
    "export", "readonly", "return", "source", "test", "trap", "umask", "unalias", "unset",
];
/// Nomes de launchers de shell bloqueados como executável direto na conversão legada.
const SHELL_LAUNCHERS: &[&str] = &[
    "cmd",
    "cmd.exe",
    "command.com",
    "powershell",
    "powershell.exe",
    "pwsh",
    "pwsh.exe",
    "sh",
    "bash",
    "zsh",
];
/// Prefixos fechados de ações internas Tokibi aceitas em passos `internal`.
const ALLOWED_INTERNAL_PREFIXES: &[&str] = &[
    "focus:start:25",
    "focus:start:50",
    "focus:pause",
    "ritual:pause",
    "ritual:check:",
    "social:mute",
    "music:pause",
    "music:lo-fi",
    "companion:focus",
    "companion:sleeping",
    "companion:cast",
    "comm:weekly-preview",
    "devpanel:snapshot",
];

/// Motor puro do domínio Rotinas + COMM sem efeitos colaterais de sistema ou rede.
#[derive(Debug, Clone)]
pub struct RoutinesEngine {
    /// Sequenciador incremental empregado ao gerar IDs estáveis locais.
    next_sequence: u64,
    /// Rotinas persistidas mantendo opcionalmente `legacy_command` somente para diagnóstico/migração.
    routines: Vec<PersistedRoutineItemV1>,
    /// Pastas explicitamente autorizadas pelo usuário para organização reversível segura.
    safe_folders: Vec<RoutineSafeFolderV1>,
    /// Sugestões de gargalo explicitamente dispensadas pelo usuário.
    dismissed_bottlenecks: Vec<String>,
    /// Marca se a importação inicial/explícita do legado já foi realizada.
    legacy_import_done: bool,
    /// Estado booleano de habilitação do envio COMM para o ClickUp.
    comm_enabled: bool,
    /// Identificador da lista ClickUp configurada para COMM.
    comm_list_id: String,
    /// Rótulo cacheado da última lista validada na API do ClickUp.
    comm_last_validated_list_name: String,
    /// Histórico local de demandas COMM (mais recentes primeiro, limitado a `300`).
    comm_history: Vec<CommDemandEntryV1>,
    /// Data civil da segunda-feira que iniciou a semana contabilizada para ROI.
    current_week_start: String,
    /// Minutos economizados acumulados na semana atual.
    minutes_saved_week: u32,
    /// Pontos XP acumulados por rotinas na semana atual.
    xp_earned_week: u32,
    /// Último resumo por identificador de rotina.
    history_by_id: BTreeMap<String, RoutineRunHistoryItemV1>,
    /// Trilha cronológica global de execuções concluídas/falhas (máximo `50`).
    global_log: Vec<RoutineGlobalLogEntryV1>,
    /// Registro limitado de chaves idempotentes já processadas.
    processed_keys: Vec<String>,
    /// Execução em andamento no runtime (volátil; nunca persistida como ativa após reinício).
    active_run: Option<RoutineActiveRunV1>,
    /// Linhas voláteis exibidas no terminal ao vivo do módulo.
    terminal_lines: Vec<RoutinesTerminalLineV1>,
    /// Indica presença local do arquivo `~/.tokibi/config.json` informada pelo adaptador Windows.
    legacy_config_detected: bool,
    /// Diagnóstico pré-computado opcional das rotinas lidas do legado para o banner de importação.
    legacy_external_candidates: Vec<PersistedRoutineItemV1>,
}

impl RoutinesEngine {
    /// Inicializa o motor de Rotinas a partir da configuração e do histórico persistidos em disco.
    ///
    /// # Parâmetros
    /// - `config`: carga já lida e validada de `routines-v1.json`; quando `None`, semeia o catálogo inicial de usuário.
    /// - `history`: carga já lida e validada de `routines-history-v1.json`; quando `None`, inicia contadores zerados.
    /// - `today_date`: data civil local `"YYYY-MM-DD"` usada para calcular a virada semanal na segunda-feira.
    /// - `now_epoch_ms`: instante Unix atual em milissegundos apenas para linha inicial do console.
    pub fn from_persisted(
        config: Option<RoutinesPersistedConfigV1>,
        history: Option<RoutinesPersistedHistoryV1>,
        today_date: &str,
        now_epoch_ms: i64,
    ) -> Self {
        let week_start = monday_of_week_str(today_date);
        let (
            next_sequence,
            routines,
            safe_folders,
            dismissed_bottlenecks,
            legacy_import_done,
            comm_enabled,
            comm_list_id,
            comm_last_validated_list_name,
            comm_history,
        ) = match config {
            Some(cfg) if cfg.schema_version == ROUTINES_SCHEMA_VERSION => (
                cfg.next_sequence.max(10),
                cfg.routines
                    .into_iter()
                    .take(ROUTINES_MAX_ITEMS)
                    .map(sanitize_persisted_routine)
                    .collect(),
                cfg.safe_folders
                    .into_iter()
                    .take(ROUTINES_MAX_SAFE_FOLDERS)
                    .collect(),
                cfg.dismissed_bottlenecks,
                cfg.legacy_import_done,
                cfg.comm_enabled,
                sanitize_plain_text(&cfg.comm_list_id, 64),
                sanitize_plain_text(&cfg.comm_last_validated_list_name, 80),
                cfg.comm_history
                    .into_iter()
                    .take(ROUTINES_MAX_COMM_HISTORY)
                    .collect(),
            ),
            _ => (
                10,
                seed_initial_routines(),
                Vec::new(),
                Vec::new(),
                false,
                false,
                String::new(),
                String::new(),
                Vec::new(),
            ),
        };

        let (minutes_saved_week, xp_earned_week, history_by_id, global_log, processed_keys, stored_week) =
            match history {
                Some(hist) if hist.schema_version == ROUTINES_SCHEMA_VERSION => (
                    hist.minutes_saved_week,
                    hist.xp_earned_week,
                    hist.history_by_id,
                    hist.global_log
                        .into_iter()
                        .take(ROUTINES_MAX_GLOBAL_LOG)
                        .collect(),
                    hist.processed_keys
                        .into_iter()
                        .take(MAX_PROCESSED_KEYS)
                        .collect(),
                    hist.current_week_start,
                ),
                _ => (
                    0,
                    0,
                    BTreeMap::new(),
                    Vec::new(),
                    Vec::new(),
                    week_start.clone(),
                ),
            };

        let mut engine = Self {
            next_sequence,
            routines,
            safe_folders,
            dismissed_bottlenecks,
            legacy_import_done,
            comm_enabled,
            comm_list_id,
            comm_last_validated_list_name,
            comm_history,
            current_week_start: stored_week,
            minutes_saved_week,
            xp_earned_week,
            history_by_id,
            global_log,
            processed_keys,
            active_run: None,
            terminal_lines: vec![RoutinesTerminalLineV1 {
                routine_id: None,
                level: RoutineLogLevelV1::Info,
                text: "> Console Rotinas pronto. Execute um Fluxo do Usuário, Script Windows (.ps1/.py/.js/.bat/.cmd) ou registre Demandas COMM.\n".to_owned(),
                timestamp_ms: now_epoch_ms,
            }],
            legacy_config_detected: false,
            legacy_external_candidates: Vec::new(),
        };
        engine.rollover_week_if_needed(today_date);
        engine
    }

    /// Informa detecção do arquivo legado `~/.tokibi/config.json` para exibição do banner opcional read-only.
    ///
    /// # Parâmetros
    /// - `detected`: `true` quando `~/.tokibi/config.json` existe com candidatos válidos.
    /// - `candidates`: rotinas convertidas para visualização diagnóstica (nunca alteram a lista antes de confirmação).
    pub fn set_legacy_probe(
        &mut self,
        detected: bool,
        candidates: Vec<PersistedRoutineItemV1>,
    ) {
        self.legacy_config_detected = detected;
        self.legacy_external_candidates = candidates
            .into_iter()
            .take(ROUTINES_MAX_ITEMS)
            .collect();
    }

    /// Exporta o bloco durável de configuração para gravação em `AppLocalData/routines-v1.json`.
    pub fn to_persisted_config(&self) -> RoutinesPersistedConfigV1 {
        RoutinesPersistedConfigV1 {
            schema_version: ROUTINES_SCHEMA_VERSION,
            next_sequence: self.next_sequence,
            routines: self.routines.clone(),
            safe_folders: self.safe_folders.clone(),
            dismissed_bottlenecks: self.dismissed_bottlenecks.clone(),
            legacy_import_done: self.legacy_import_done,
            comm_enabled: self.comm_enabled,
            comm_list_id: self.comm_list_id.clone(),
            comm_last_validated_list_name: self.comm_last_validated_list_name.clone(),
            comm_history: self.comm_history.clone(),
        }
    }

    /// Exporta o bloco durável de histórico/ROI para gravação em `AppLocalData/routines-history-v1.json`.
    pub fn to_persisted_history(&self) -> RoutinesPersistedHistoryV1 {
        RoutinesPersistedHistoryV1 {
            schema_version: ROUTINES_SCHEMA_VERSION,
            current_week_start: self.current_week_start.clone(),
            minutes_saved_week: self.minutes_saved_week,
            xp_earned_week: self.xp_earned_week,
            history_by_id: self.history_by_id.clone(),
            global_log: self.global_log.clone(),
            processed_keys: self.processed_keys.clone(),
        }
    }

    /// Monta o snapshot seguro completo entregue ao frontend e às superfícies do Notch.
    ///
    /// # Parâmetros
    /// - `today_date`: data civil local atual (`"YYYY-MM-DD"`) usada na agregação semanal COMM e ROI.
    /// - `vault_status`: apenas booleanos de presença das credenciais no Cofre Windows (sem valores secretos).
    pub fn snapshot(
        &mut self,
        today_date: &str,
        vault_status: RoutinesVaultStatusV1,
    ) -> RoutinesSnapshotV1 {
        self.rollover_week_if_needed(today_date);
        let defs: Vec<RoutineDefinitionV1> = self
            .routines
            .iter()
            .map(|item| item.definition.clone())
            .collect();
        let minutes_by_kind = compute_minutes_by_kind(&defs);
        let legacy_migrations = self.collect_legacy_diagnostics();
        let next_scheduled = compute_next_scheduled(&defs);
        let comm_weekly = build_comm_weekly_summary(&self.comm_history, today_date);
        let comm_config = CommClickUpConfigViewV1 {
            enabled: self.comm_enabled,
            list_id: self.comm_list_id.clone(),
            has_token: vault_status.has_clickup_token,
            configured: self.comm_enabled
                && !self.comm_list_id.is_empty()
                && vault_status.has_clickup_token,
            last_validated_list_name: self.comm_last_validated_list_name.clone(),
        };

        RoutinesSnapshotV1 {
            contract: "tokibi.routines".to_owned(),
            schema_version: ROUTINES_SCHEMA_VERSION,
            routines: defs.clone(),
            active_run: self.active_run.clone(),
            history_by_id: self.history_by_id.clone(),
            global_log: self.global_log.clone(),
            terminal_lines: self.terminal_lines.clone(),
            templates: build_routine_templates(),
            bottlenecks: compute_bottlenecks(&defs, &self.dismissed_bottlenecks, &self.comm_history),
            legacy_migrations,
            legacy_config_detected: self.legacy_config_detected,
            legacy_import_done: self.legacy_import_done,
            safe_folders: self.safe_folders.clone(),
            dismissed_bottlenecks: self.dismissed_bottlenecks.clone(),
            minutes_saved_week: self.minutes_saved_week,
            xp_earned_week: self.xp_earned_week,
            minutes_by_kind,
            next_scheduled,
            comm_config,
            comm_history: self.comm_history.clone(),
            comm_weekly,
            vault_status,
        }
    }

    /// Cria ou atualiza uma rotina após validação estrita de contrato, horário, passos e segurança.
    ///
    /// # Parâmetros
    /// - `input`: entrada tipada vinda da UI (nunca aceita campo legado `command` em cadastros novos).
    ///
    /// # Retorno
    /// `Ok(RoutineDefinitionV1)` já normalizada ou código de erro estável (`ROUTINE_*`).
    pub fn upsert_routine(
        &mut self,
        input: RoutineUpsertInputV1,
    ) -> Result<RoutineDefinitionV1, &'static str> {
        if let Some(legacy_cmd) = input.legacy_command.as_deref() {
            if !legacy_cmd.trim().is_empty() {
                return Err("ROUTINE_COMMAND_DEPRECATED");
            }
        }

        let name = sanitize_plain_text(&input.name, 80);
        if name.chars().count() < 2 {
            return Err("ROUTINE_NAME_INVALID");
        }
        let schedule_time = normalize_schedule_time(&input.schedule_time)?;
        let schedule_days = normalize_schedule_days(&input.schedule_days);
        let manual_minutes_estimate = input.manual_minutes_estimate.clamp(1, 120);
        let timeout_ms = input
            .timeout_ms
            .unwrap_or(ROUTINES_DEFAULT_TIMEOUT_MS)
            .clamp(1_000, 3_600_000);
        let category = input
            .category
            .as_deref()
            .map(|c| sanitize_plain_text(c, 40))
            .filter(|c| !c.is_empty())
            .unwrap_or_else(|| default_category_for_kind(input.routine_type).to_owned());

        let mut steps = Vec::new();
        let mut file_path = String::new();
        let executable = sanitize_plain_text(&input.executable, 360);
        let mut command_args: Vec<String> = input
            .command_args
            .into_iter()
            .take(32)
            .map(|a| strip_controls(&a, 240))
            .filter(|a| !a.is_empty())
            .collect();
        let args = strip_controls(&input.args, 240);
        let prompt = strip_controls_preserve_newlines(&input.prompt, 8000);

        match input.routine_type {
            RoutineKindV1::UserFlow => {
                if input.steps.is_empty() {
                    return Err("ROUTINE_STEPS_REQUIRED");
                }
                if input.steps.len() > ROUTINES_MAX_STEPS {
                    return Err("ROUTINE_TOO_MANY_STEPS");
                }
                // Valida cada passo individualmente contra as variantes permitidas da allowlist.
                for (idx, step) in input.steps.into_iter().enumerate() {
                    steps.push(validate_step(step, idx, &self.safe_folders)?);
                }
            }
            RoutineKindV1::Script => {
                let raw_path = strip_controls(&input.file_path, 400).trim().to_owned();
                if executable.is_empty() {
                    if raw_path.is_empty() {
                        return Err("ROUTINE_FILE_REQUIRED");
                    }
                    validate_script_extension(&raw_path)?;
                }
                file_path = raw_path;
            }
            RoutineKindV1::Claude | RoutineKindV1::Gemini => {
                if prompt.trim().is_empty() {
                    return Err("ROUTINE_PROMPT_REQUIRED");
                }
            }
        }

        // Em atualização, preserva runs_this_week existente e verifica se a rotina ainda possui command legado bloqueado.
        if let Some(target_id) = input.id.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            let pinned_others = self
                .routines
                .iter()
                .filter(|item| item.definition.pinned_notch && item.definition.id != target_id)
                .count();
            if input.pinned_notch && pinned_others >= ROUTINES_MAX_PINNED_NOTCH {
                return Err("ROUTINE_PIN_LIMIT_REACHED");
            }
            let pos = self
                .routines
                .iter()
                .position(|item| item.definition.id == target_id)
                .ok_or("ROUTINE_NOT_FOUND")?;
            let existing = self.routines[pos].clone();
            if existing.legacy_command.as_deref().is_some_and(|c| !c.trim().is_empty()) {
                return Err("ROUTINE_COMMAND_DEPRECATED");
            }
            let updated = RoutineDefinitionV1 {
                id: existing.definition.id,
                name,
                category,
                routine_type: input.routine_type,
                manual_minutes_estimate,
                runs_this_week: existing.definition.runs_this_week,
                pinned_notch: input.pinned_notch,
                skip_if_idle: input.skip_if_idle,
                schedule_time,
                schedule_days,
                steps,
                file_path: if executable.is_empty() { file_path } else { existing.definition.file_path },
                executable: if executable.is_empty() { existing.definition.executable } else { executable },
                command_args: if command_args.is_empty() && input.routine_type == RoutineKindV1::UserFlow {
                    Vec::new()
                } else {
                    std::mem::take(&mut command_args)
                },
                args,
                prompt,
                timeout_ms,
                has_legacy_command: false,
            };
            self.routines[pos].definition = updated.clone();
            return Ok(updated);
        }

        if self.routines.len() >= ROUTINES_MAX_ITEMS {
            return Err("ROUTINE_MAX_ITEMS_REACHED");
        }
        let pinned_count = self
            .routines
            .iter()
            .filter(|item| item.definition.pinned_notch)
            .count();
        if input.pinned_notch && pinned_count >= ROUTINES_MAX_PINNED_NOTCH {
            return Err("ROUTINE_PIN_LIMIT_REACHED");
        }

        self.next_sequence += 1;
        let new_id = format!("rt_{}", self.next_sequence);
        let def = RoutineDefinitionV1 {
            id: new_id,
            name,
            category,
            routine_type: input.routine_type,
            manual_minutes_estimate,
            runs_this_week: 0,
            pinned_notch: input.pinned_notch,
            skip_if_idle: input.skip_if_idle,
            schedule_time,
            schedule_days,
            steps,
            file_path,
            executable,
            command_args,
            args,
            prompt,
            timeout_ms,
            has_legacy_command: false,
        };
        self.routines.push(PersistedRoutineItemV1 {
            definition: def.clone(),
            legacy_command: None,
        });
        Ok(def)
    }

    /// Alterna o estado de fixação de uma rotina no Top Notch e `notch-widget` respeitando o teto de 4 itens.
    pub fn toggle_pin(&mut self, routine_id: &str) -> Result<bool, &'static str> {
        let pinned_others = self
            .routines
            .iter()
            .filter(|item| item.definition.pinned_notch && item.definition.id != routine_id)
            .count();
        let target = self
            .routines
            .iter_mut()
            .find(|item| item.definition.id == routine_id)
            .ok_or("ROUTINE_NOT_FOUND")?;
        if !target.definition.pinned_notch && pinned_others >= ROUTINES_MAX_PINNED_NOTCH {
            return Err("ROUTINE_PIN_LIMIT_REACHED");
        }
        target.definition.pinned_notch = !target.definition.pinned_notch;
        Ok(target.definition.pinned_notch)
    }

    /// Remove uma rotina cadastrada e limpa referência volátil se ela não estiver rodando.
    pub fn delete_routine(&mut self, routine_id: &str) -> Result<(), &'static str> {
        if self
            .active_run
            .as_ref()
            .is_some_and(|run| run.routine_id == routine_id)
        {
            return Err("ROUTINE_CURRENTLY_RUNNING");
        }
        let before = self.routines.len();
        self.routines.retain(|item| item.definition.id != routine_id);
        if self.routines.len() == before {
            return Err("ROUTINE_NOT_FOUND");
        }
        self.history_by_id.remove(routine_id);
        Ok(())
    }

    /// Adota um dos templates curados pela UI como rotina real sem duplicar nome existente.
    pub fn adopt_template(&mut self, template_id: &str) -> Result<RoutineDefinitionV1, &'static str> {
        let tpl = build_routine_templates()
            .into_iter()
            .find(|item| item.id == template_id)
            .ok_or("ROUTINE_TEMPLATE_NOT_FOUND")?;
        if self.routines.iter().any(|r| r.definition.name == tpl.name) {
            return Err("ROUTINE_TEMPLATE_ALREADY_ADOPTED");
        }
        let pinned = tpl.pinned_notch
            && self
                .routines
                .iter()
                .filter(|item| item.definition.pinned_notch)
                .count()
                < ROUTINES_MAX_PINNED_NOTCH;

        self.upsert_routine(RoutineUpsertInputV1 {
            id: None,
            name: tpl.name,
            category: Some(tpl.category),
            routine_type: tpl.routine_type,
            manual_minutes_estimate: tpl.manual_minutes_estimate,
            pinned_notch: pinned,
            skip_if_idle: true,
            schedule_time: tpl.schedule_time,
            schedule_days: tpl.schedule_days,
            steps: tpl.steps,
            file_path: tpl.file_path,
            executable: String::new(),
            command_args: tpl.command_args,
            args: tpl.args,
            prompt: tpl.prompt,
            timeout_ms: Some(ROUTINES_DEFAULT_TIMEOUT_MS),
            legacy_command: None,
        })
    }

    /// Oculta uma sugestão específica do Otimizador de Tempo após dispensa do usuário.
    pub fn dismiss_bottleneck(&mut self, bottleneck_id: &str) {
        let clean = sanitize_plain_text(bottleneck_id, 64);
        if !clean.is_empty() && !self.dismissed_bottlenecks.iter().any(|x| x == &clean) {
            self.dismissed_bottlenecks.push(clean);
            if self.dismissed_bottlenecks.len() > 64 {
                self.dismissed_bottlenecks.remove(0);
            }
        }
    }

    /// Registra uma pasta explicitamente escolhida pelo usuário para ações reversíveis (`SafeFolderTidy`).
    pub fn register_safe_folder(
        &mut self,
        label: &str,
        canonical_path: &str,
        min_age_days: u16,
        extensions: Vec<String>,
    ) -> Result<RoutineSafeFolderV1, &'static str> {
        let clean_label = sanitize_plain_text(label, 48);
        let clean_path = strip_controls(canonical_path, 360).trim().to_owned();
        if clean_label.is_empty() || clean_path.is_empty() {
            return Err("ROUTINE_FOLDER_SCOPE_DENIED");
        }
        let exts: Vec<String> = extensions
            .into_iter()
            .map(|e| e.trim().trim_start_matches('.').to_ascii_lowercase())
            .filter(|e| !e.is_empty() && e.chars().all(|c| c.is_ascii_alphanumeric()))
            .take(12)
            .collect();
        if self.safe_folders.len() >= ROUTINES_MAX_SAFE_FOLDERS {
            return Err("ROUTINE_MAX_SAFE_FOLDERS");
        }
        if let Some(existing) = self
            .safe_folders
            .iter_mut()
            .find(|f| f.path.eq_ignore_ascii_case(&clean_path))
        {
            existing.label = clean_label;
            existing.min_age_days = min_age_days.clamp(1, 365);
            if !exts.is_empty() {
                existing.extensions = exts;
            }
            return Ok(existing.clone());
        }
        self.next_sequence += 1;
        let folder = RoutineSafeFolderV1 {
            id: format!("sf_{}", self.next_sequence),
            label: clean_label,
            path: clean_path,
            min_age_days: min_age_days.clamp(1, 365),
            extensions: if exts.is_empty() {
                vec!["pdf".to_owned(), "zip".to_owned(), "msi".to_owned()]
            } else {
                exts
            },
        };
        self.safe_folders.push(folder.clone());
        Ok(folder)
    }

    /// Remove uma pasta autorizada da lista segura de limpeza reversível.
    pub fn remove_safe_folder(&mut self, folder_id: &str) -> Result<(), &'static str> {
        let before = self.safe_folders.len();
        self.safe_folders.retain(|f| f.id != folder_id);
        if self.safe_folders.len() == before {
            return Err("ROUTINE_FOLDER_SCOPE_DENIED");
        }
        Ok(())
    }

    /// Retorna as pastas seguras cadastradas para execução no adaptador nativo.
    pub fn safe_folders(&self) -> &[RoutineSafeFolderV1] {
        &self.safe_folders
    }

    /// Indica se o envio automático ao ClickUp está habilitado nas preferências COMM.
    pub fn comm_enabled(&self) -> bool {
        self.comm_enabled
    }

    /// Retorna o ID da lista ClickUp configurada para criação de demandas COMM.
    pub fn comm_list_id(&self) -> &str {
        &self.comm_list_id
    }

    /// Verifica sem mutar se a chave idempotente já foi consumida recentemente.
    pub fn is_idempotency_key_processed(&self, key: &str) -> bool {
        let clean = sanitize_plain_text(key, 128);
        !clean.is_empty() && self.processed_keys.iter().any(|existing| existing == &clean)
    }

    /// Avança e retorna o próximo sequencial monotônico do catálogo.
    pub fn allocate_sequence(&mut self) -> u64 {
        self.next_sequence = self.next_sequence.saturating_add(1);
        self.next_sequence
    }

    /// Retorna o item persistido completo para validação e execução no adaptador nativo.
    pub fn find_persisted(&self, routine_id: &str) -> Option<&PersistedRoutineItemV1> {
        self.routines
            .iter()
            .find(|item| item.definition.id == routine_id)
    }

    /// Registra a importação explícita de rotinas vindas de `~/.tokibi/config.json` sem duplicar IDs/nomes.
    ///
    /// # Retorno
    /// Quantidade de novas rotinas adicionadas pela importação somente leitura.
    pub fn import_legacy_candidates(&mut self) -> Result<usize, &'static str> {
        if self.legacy_external_candidates.is_empty() {
            return Err("ROUTINE_LEGACY_EMPTY");
        }
        let mut added = 0usize;
        let candidates = self.legacy_external_candidates.clone();
        // Incorpora itens inéditos até atingir o teto máximo do módulo preservando cadastros existentes.
        for candidate in candidates {
            if self.routines.len() >= ROUTINES_MAX_ITEMS {
                break;
            }
            let duplicate = self.routines.iter().any(|r| {
                r.definition.id == candidate.definition.id
                    || r.definition.name.eq_ignore_ascii_case(&candidate.definition.name)
            });
            if duplicate {
                continue;
            }
            self.routines.push(candidate);
            added += 1;
        }
        self.legacy_import_done = true;
        Ok(added)
    }

    /// Converte uma rotina específica com campo `command` legado para `executable` + `commandArgs`.
    ///
    /// Bloqueia itens classificados como `manual-review` com erro `ROUTINE_MIGRATION_REQUIRES_REVIEW`.
    ///
    /// # Parâmetros
    /// - `routine_id`: identificador da rotina a migrar.
    /// - `executable_exists`: resultado de checagem no filesystem pelo adaptador Windows quando houver caminho com `/`/`\`.
    pub fn migrate_legacy_routine(
        &mut self,
        routine_id: &str,
        executable_exists: impl Fn(&str) -> bool,
    ) -> Result<RoutineLegacyMigrationItemV1, &'static str> {
        let pos = self
            .routines
            .iter()
            .position(|item| item.definition.id == routine_id)
            .ok_or("ROUTINE_NOT_FOUND")?;
        let item = &mut self.routines[pos];
        let legacy_cmd = item.legacy_command.as_deref().unwrap_or("").trim();
        if legacy_cmd.is_empty() {
            return Err("ROUTINE_ALREADY_MIGRATED");
        }
        let analysis = analyze_legacy_command(
            &item.definition.id,
            &item.definition.name,
            legacy_cmd,
            &item.definition.command_args,
            !item.definition.args.trim().is_empty(),
            executable_exists,
        );
        if analysis.status != RoutineLegacyMigrationStatusV1::Ready {
            return Err("ROUTINE_MIGRATION_REQUIRES_REVIEW");
        }
        if let Some(exec) = analysis.executable.clone() {
            item.definition.executable = exec;
        }
        item.definition.command_args = analysis.command_args.clone();
        item.definition.has_legacy_command = false;
        item.legacy_command = None;
        Ok(analysis)
    }

    /// Registra chave de idempotência para evitar repetição dupla por clique ou disparo de agenda.
    ///
    /// # Retorno
    /// `true` se a chave é inédita e foi gravada; `false` se já havia sido processada.
    pub fn mark_idempotency_key(&mut self, key: &str) -> bool {
        let clean = sanitize_plain_text(key, 128);
        if clean.is_empty() {
            return true;
        }
        if self.processed_keys.iter().any(|existing| existing == &clean) {
            return false;
        }
        self.processed_keys.push(clean);
        if self.processed_keys.len() > MAX_PROCESSED_KEYS {
            self.processed_keys.remove(0);
        }
        true
    }

    /// Inicia registro de execução em andamento e bloqueia execução concorrente simultânea ou legado não migrado.
    pub fn begin_execution(
        &mut self,
        routine_id: &str,
        total_steps: u16,
        first_step_label: &str,
        started_at_epoch_ms: i64,
        idempotency_key: Option<&str>,
    ) -> Result<RoutineDefinitionV1, &'static str> {
        if self.active_run.is_some() {
            return Err("ROUTINE_EXECUTION_BUSY");
        }
        let persisted = self
            .routines
            .iter()
            .find(|item| item.definition.id == routine_id)
            .ok_or("ROUTINE_NOT_FOUND")?
            .clone();
        if persisted
            .legacy_command
            .as_deref()
            .is_some_and(|c| !c.trim().is_empty())
        {
            return Err("ROUTINE_COMMAND_REMOVED");
        }
        if let Some(key) = idempotency_key {
            if !self.mark_idempotency_key(key) {
                return Err("ROUTINE_IDEMPOTENCY_DUPLICATE");
            }
        }
        self.active_run = Some(RoutineActiveRunV1 {
            routine_id: persisted.definition.id.clone(),
            routine_name: persisted.definition.name.clone(),
            step_idx: 1,
            total_steps: total_steps.max(1),
            started_at_epoch_ms,
            step_label: sanitize_plain_text(first_step_label, 120),
        });
        Ok(persisted.definition)
    }

    /// Atualiza etapa atual da rotina em andamento para feedback em UI, Top Notch e `notch-widget`.
    pub fn advance_active_step(&mut self, step_idx: u16, label: &str) {
        if let Some(active) = &mut self.active_run {
            active.step_idx = step_idx.min(active.total_steps.max(1));
            active.step_label = sanitize_plain_text(label, 120);
        }
    }

    /// Anexa linha sanitizada ao buffer do terminal ao vivo mantendo teto circular de `120` linhas.
    pub fn push_terminal_line(
        &mut self,
        routine_id: Option<&str>,
        level: RoutineLogLevelV1,
        text: &str,
        timestamp_ms: i64,
    ) -> RoutinesTerminalLineV1 {
        let entry = RoutinesTerminalLineV1 {
            routine_id: routine_id.map(|s| sanitize_plain_text(s, 64)),
            level,
            text: strip_controls_preserve_newlines(text, 2000),
            timestamp_ms,
        };
        self.terminal_lines.push(entry.clone());
        if self.terminal_lines.len() > ROUTINES_MAX_TERMINAL_LINES {
            let overflow = self.terminal_lines.len() - ROUTINES_MAX_TERMINAL_LINES;
            self.terminal_lines.drain(0..overflow);
        }
        entry
    }

    /// Limpa o terminal e/ou o histórico global conforme solicitação explícita da UI.
    pub fn clear_terminal(&mut self, timestamp_ms: i64) {
        self.terminal_lines.clear();
        self.terminal_lines.push(RoutinesTerminalLineV1 {
            routine_id: None,
            level: RoutineLogLevelV1::Info,
            text: "> Terminal limpo pelo usuário.\n".to_owned(),
            timestamp_ms,
        });
    }

    /// Limpa o histórico de execuções mantendo o catálogo e as configurações intactos.
    pub fn clear_global_history(&mut self) {
        self.history_by_id.clear();
        self.global_log.clear();
    }

    /// Conclui a execução ativa (sucesso, erro ou cancelamento) atualizando ROI semanal, histórico e teto de 50 logs.
    #[allow(clippy::too_many_arguments)]
    pub fn finish_execution(
        &mut self,
        routine_id: &str,
        status: RoutineExecutionStatusV1,
        args_label: &str,
        stdout_raw: &str,
        error_code: Option<&str>,
        error_message: Option<&str>,
        finished_at_epoch_ms: i64,
        today_date: &str,
    ) -> Option<RoutineGlobalLogEntryV1> {
        self.rollover_week_if_needed(today_date);
        let started_at = self
            .active_run
            .as_ref()
            .filter(|run| run.routine_id == routine_id)
            .map(|run| run.started_at_epoch_ms)
            .unwrap_or(finished_at_epoch_ms);
        self.active_run = None;

        let duration_ms = finished_at_epoch_ms.saturating_sub(started_at).max(1) as u64;
        let preview: String = strip_controls_preserve_newlines(stdout_raw, ROUTINES_MAX_STDOUT_PREVIEW_CHARS);

        let (routine_name, routine_type, est_min) = {
            let item = self
                .routines
                .iter_mut()
                .find(|r| r.definition.id == routine_id)?;
            if status == RoutineExecutionStatusV1::Success {
                item.definition.runs_this_week = item.definition.runs_this_week.saturating_add(1);
            }
            (
                item.definition.name.clone(),
                item.definition.routine_type,
                item.definition.manual_minutes_estimate,
            )
        };

        let (saved_minutes, xp_awarded) = if status == RoutineExecutionStatusV1::Success {
            let xp = if routine_type == RoutineKindV1::UserFlow {
                50
            } else {
                150
            };
            self.minutes_saved_week = self.minutes_saved_week.saturating_add(u32::from(est_min));
            self.xp_earned_week = self.xp_earned_week.saturating_add(xp);
            (est_min, xp)
        } else {
            (0, 0)
        };

        self.history_by_id.insert(
            routine_id.to_owned(),
            RoutineRunHistoryItemV1 {
                last_run_at_epoch_ms: finished_at_epoch_ms,
                duration_ms,
                status,
                stdout_preview: preview,
                error_code: error_code.map(|c| sanitize_plain_text(c, 64)),
                error_message: error_message.map(|m| sanitize_plain_text(m, 240)),
            },
        );

        self.next_sequence += 1;
        let log_entry = RoutineGlobalLogEntryV1 {
            entry_id: format!("log_{}", self.next_sequence),
            routine_id: routine_id.to_owned(),
            name: routine_name,
            kind_label: routine_type.badge_label().to_owned(),
            args_label: sanitize_plain_text(args_label, 48),
            ran_at_epoch_ms: finished_at_epoch_ms,
            duration_ms,
            saved_minutes,
            xp_awarded,
            status,
            error_code: error_code.map(|c| sanitize_plain_text(c, 64)),
        };

        self.global_log.insert(0, log_entry.clone());
        if self.global_log.len() > ROUTINES_MAX_GLOBAL_LOG {
            self.global_log.truncate(ROUTINES_MAX_GLOBAL_LOG);
        }
        Some(log_entry)
    }

    /// Retorna pares `(routine_id, idempotency_key)` que devem disparar neste minuto civil conforme agenda e ociosidade.
    ///
    /// # Parâmetros
    /// - `today_date`: data local `"YYYY-MM-DD"`.
    /// - `now_hhmm`: hora local `"HH:MM"`.
    /// - `weekday_sun0`: dia da semana (`0=Dom .. 6=Sáb`).
    /// - `os_idle`: `true` se o computador estiver ocioso (`>= 5 min`).
    pub fn collect_due_scheduled_runs(
        &mut self,
        today_date: &str,
        now_hhmm: &str,
        weekday_sun0: u8,
        os_idle: bool,
    ) -> Vec<(String, String)> {
        if self.active_run.is_some() {
            return Vec::new();
        }
        let date_compact = today_date.replace('-', "");
        let mut due = Vec::new();
        // Percorre rotinas agendadas comparando horário HH:MM, dia permitido, ociosidade e chave única diária.
        for item in &self.routines {
            let def = &item.definition;
            if def.has_legacy_command || def.schedule_time.is_empty() || def.schedule_days.is_empty() {
                continue;
            }
            if def.schedule_time != now_hhmm || !def.schedule_days.contains(&weekday_sun0) {
                continue;
            }
            if def.skip_if_idle && os_idle {
                continue;
            }
            let key = format!("schedule-{}-{date_compact}", def.id);
            if self.processed_keys.iter().any(|k| k == &key) {
                continue;
            }
            due.push((def.id.clone(), key));
        }
        due
    }

    /// Atualiza as preferências não secretas de ClickUp para o subdomínio COMM.
    pub fn save_comm_config(
        &mut self,
        enabled: bool,
        list_id: &str,
        validated_name: Option<&str>,
    ) {
        self.comm_enabled = enabled;
        self.comm_list_id = sanitize_plain_text(list_id, 64);
        if let Some(name) = validated_name {
            self.comm_last_validated_list_name = sanitize_plain_text(name, 80);
        }
    }

    /// Registra uma nova demanda COMM no histórico limitado a `300` itens (mais recente primeiro).
    pub fn append_comm_demand(&mut self, entry: CommDemandEntryV1) {
        self.comm_history.insert(0, entry);
        if self.comm_history.len() > ROUTINES_MAX_COMM_HISTORY {
            self.comm_history.truncate(ROUTINES_MAX_COMM_HISTORY);
        }
    }

    /// Analisa rotinas internas com `command` legado e rotinas detectadas no perfil legado.
    fn collect_legacy_diagnostics(&self) -> Vec<RoutineLegacyMigrationItemV1> {
        let mut list = Vec::new();
        // Analisa itens persistidos dentro do próprio motor que ainda tragam `legacy_command`.
        for item in &self.routines {
            let Some(cmd) = item.legacy_command.as_deref().map(str::trim).filter(|c| !c.is_empty()) else {
                continue;
            };
            list.push(analyze_legacy_command(
                &item.definition.id,
                &item.definition.name,
                cmd,
                &item.definition.command_args,
                !item.definition.args.trim().is_empty(),
                |_| true,
            ));
        }
        if !self.legacy_import_done && !self.legacy_external_candidates.is_empty() {
            // Inclui resumo dos candidatos detectados em `~/.tokibi/config.json` antes de importar.
            for candidate in &self.legacy_external_candidates {
                if list.iter().any(|x| x.id == candidate.definition.id) {
                    continue;
                }
                if let Some(cmd) = candidate
                    .legacy_command
                    .as_deref()
                    .map(str::trim)
                    .filter(|c| !c.is_empty())
                {
                    list.push(analyze_legacy_command(
                        &candidate.definition.id,
                        &candidate.definition.name,
                        cmd,
                        &candidate.definition.command_args,
                        !candidate.definition.args.trim().is_empty(),
                        |_| true,
                    ));
                }
            }
        }
        list
    }

    /// Zera contadores semanais de ROI e execuções quando uma nova segunda-feira civil se inicia.
    fn rollover_week_if_needed(&mut self, today_date: &str) {
        let current_monday = monday_of_week_str(today_date);
        if self.current_week_start == current_monday {
            return;
        }
        self.current_week_start = current_monday;
        self.minutes_saved_week = 0;
        self.xp_earned_week = 0;
        // Zera a contagem semanal em cada rotina preservando configurações e histórico geral.
        for item in &mut self.routines {
            item.definition.runs_this_week = 0;
        }
    }
}

/// Tokeniza argumentos mantendo comportamento Windows sem expandir variáveis ou redirecionamentos.
///
/// # Parâmetros
/// - `value`: cadeia bruta de argumentos opcionais (entrada).
///
/// # Retorno
/// Vetor de tokens individuais pronto para `Command::args` ou erro `"ROUTINE_INVALID_ARGS"`.
pub fn parse_argument_string(value: &str) -> Result<Vec<String>, &'static str> {
    if value.trim().is_empty() {
        return Ok(Vec::new());
    }
    let mut tokens = Vec::new();
    let mut current = String::new();
    let mut active_quote: Option<char> = None;
    let mut has_token = false;

    // Separa argumentos preservando barras invertidas Windows e respeitando aspas simples/duplas.
    for ch in value.chars() {
        if let Some(q) = active_quote {
            if ch == q {
                active_quote = None;
            } else {
                current.push(ch);
            }
            has_token = true;
            continue;
        }
        if ch == '\'' || ch == '"' {
            active_quote = Some(ch);
            has_token = true;
            continue;
        }
        if ch.is_whitespace() {
            if has_token {
                tokens.push(std::mem::take(&mut current));
                has_token = false;
            }
            continue;
        }
        current.push(ch);
        has_token = true;
    }

    if active_quote.is_some() {
        return Err("ROUTINE_INVALID_ARGS");
    }
    if has_token {
        tokens.push(current);
    }
    Ok(tokens)
}

/// Classifica com segurança uma string `command` vinda do legado Windows entre elegível e revisão manual.
///
/// # Parâmetros
/// - `id`: identificador da rotina avaliada.
/// - `name`: nome exibido da rotina.
/// - `command`: string `command` legada para inspeção.
/// - `existing_args`: lista prévia de `commandArgs` para cálculo de contagem total.
/// - `has_dynamic_args`: indica existência de campo dinâmico `args`.
/// - `executable_exists`: função fornecida pelo adaptador nativo quando o executável contém caminho.
pub fn analyze_legacy_command(
    id: &str,
    name: &str,
    command: &str,
    existing_args: &[String],
    has_dynamic_args: bool,
    executable_exists: impl Fn(&str) -> bool,
) -> RoutineLegacyMigrationItemV1 {
    let trimmed = command.trim();
    if trimmed.is_empty() {
        return RoutineLegacyMigrationItemV1 {
            id: id.to_owned(),
            name: name.to_owned(),
            status: RoutineLegacyMigrationStatusV1::NotNeeded,
            reason: "Rotina já usa formato estruturado.".to_owned(),
            executable: None,
            command_args: existing_args.to_vec(),
            has_dynamic_args,
        };
    }

    if has_shell_syntax(trimmed) {
        return RoutineLegacyMigrationItemV1 {
            id: id.to_owned(),
            name: name.to_owned(),
            status: RoutineLegacyMigrationStatusV1::ManualReview,
            reason: "Contém operadores de shell ou expansão de ambiente (%VAR%).".to_owned(),
            executable: None,
            command_args: Vec::new(),
            has_dynamic_args,
        };
    }

    let Ok(parts) = parse_argument_string(trimmed) else {
        return RoutineLegacyMigrationItemV1 {
            id: id.to_owned(),
            name: name.to_owned(),
            status: RoutineLegacyMigrationStatusV1::ManualReview,
            reason: "Aspas não fechadas ou argumentos inválidos.".to_owned(),
            executable: None,
            command_args: Vec::new(),
            has_dynamic_args,
        };
    };

    let Some(executable) = parts.first().cloned() else {
        return RoutineLegacyMigrationItemV1 {
            id: id.to_owned(),
            name: name.to_owned(),
            status: RoutineLegacyMigrationStatusV1::ManualReview,
            reason: "Comando legado vazio.".to_owned(),
            executable: None,
            command_args: Vec::new(),
            has_dynamic_args,
        };
    };

    let base_name = executable
        .rsplit(['\\', '/'])
        .next()
        .unwrap_or(&executable)
        .to_ascii_lowercase();
    if executable.starts_with('-')
        || SHELL_BUILTINS.contains(&base_name.as_str())
        || SHELL_LAUNCHERS.contains(&base_name.as_str())
    {
        return RoutineLegacyMigrationItemV1 {
            id: id.to_owned(),
            name: name.to_owned(),
            status: RoutineLegacyMigrationStatusV1::ManualReview,
            reason: "Comando usa built-in ou launcher de shell que requer revisão manual.".to_owned(),
            executable: None,
            command_args: Vec::new(),
            has_dynamic_args,
        };
    }

    if (executable.contains('\\') || executable.contains('/')) && !executable_exists(&executable) {
        return RoutineLegacyMigrationItemV1 {
            id: id.to_owned(),
            name: name.to_owned(),
            status: RoutineLegacyMigrationStatusV1::ManualReview,
            reason: "Caminho de executável não encontrado no Windows atual.".to_owned(),
            executable: None,
            command_args: Vec::new(),
            has_dynamic_args,
        };
    }

    let mut merged_args = parts[1..].to_vec();
    merged_args.extend(existing_args.iter().cloned());
    RoutineLegacyMigrationItemV1 {
        id: id.to_owned(),
        name: name.to_owned(),
        status: RoutineLegacyMigrationStatusV1::Ready,
        reason: "Comando simples elegível para conversão em executable + commandArgs.".to_owned(),
        executable: Some(executable),
        command_args: merged_args,
        has_dynamic_args,
    }
}

/// Verifica presença de metacaracteres de shell Windows/POSIX que invalidam execução direta sem shell.
pub fn has_shell_syntax(command: &str) -> bool {
    command.chars().any(|c| {
        matches!(
            c,
            '%' | '!' | '^' | ';' | '&' | '|' | '<' | '>' | '`' | '$' | '(' | ')' | '*' | '?'
        )
    })
}

/// Valida que um arquivo de script local termina com uma das extensões Windows permitidas.
///
/// # Retorno
/// `Ok(())` apenas para `.ps1`, `.js`, `.py`, `.bat` e `.cmd`; rejeita `.sh` e demais extensões.
pub fn validate_script_extension(file_path: &str) -> Result<(), &'static str> {
    let lower = file_path.trim().to_ascii_lowercase();
    if WINDOWS_SCRIPT_EXTENSIONS
        .iter()
        .any(|ext| lower.ends_with(ext))
    {
        Ok(())
    } else {
        Err("ROUTINE_FILE_EXTENSION_UNSUPPORTED")
    }
}

/// Valida URL segura permitida em passos `url` (apenas `https://` ou `tokibi://` sem controles).
pub fn validate_https_url(url: &str) -> Result<String, &'static str> {
    let clean = strip_controls(url, 512).trim().to_owned();
    if clean.contains(char::is_whitespace) {
        return Err("ROUTINE_URL_INVALID");
    }
    let lower = clean.to_ascii_lowercase();
    if (lower.starts_with("https://") && clean.len() > 10)
        || (lower.starts_with("tokibi://") && clean.len() > 10)
    {
        Ok(clean)
    } else {
        Err("ROUTINE_URL_INVALID")
    }
}

/// Normaliza e valida um registro de Demanda COMM segundo os limites do legado (`commTasks.js`).
///
/// # Parâmetros
/// - `input`: entrada bruta da interface (`title`, `origin`, `priority`, `context`, `due_date`, `tags`).
/// - `created_at_iso`: timestamp UTC ISO-8601 atribuído pelo backend.
/// - `id`: identificador estável atribuído pelo backend.
/// - `clickup_id` / `clickup_url`: resultado remoto somente preenchido após criação confirmada no ClickUp.
pub fn normalize_comm_demand(
    input: &CommCreateDemandInputV1,
    id: String,
    created_at_iso: String,
    clickup_id: String,
    clickup_url: String,
) -> Result<CommDemandEntryV1, &'static str> {
    let title = sanitize_plain_text(&input.title, 180);
    if title.is_empty() {
        return Err("COMM_TITLE_REQUIRED");
    }
    let context = strip_controls_preserve_newlines(&input.context, 6000)
        .trim()
        .to_owned();
    if context.is_empty() {
        return Err("COMM_CONTEXT_REQUIRED");
    }
    let requester = sanitize_plain_text(&input.requester, 120);
    let due_date = if is_valid_iso_date(&input.due_date) {
        input.due_date.trim().to_owned()
    } else {
        String::new()
    };

    let mut seen = BTreeSet::new();
    let mut tags = Vec::new();
    // Deduplica e higieniza até 12 tags COMM preservando ordem de entrada.
    for raw in &input.tags {
        let clean = sanitize_plain_text(raw, 40);
        if !clean.is_empty() && seen.insert(clean.to_ascii_lowercase()) {
            tags.push(clean);
            if tags.len() >= 12 {
                break;
            }
        }
    }

    Ok(CommDemandEntryV1 {
        id,
        title,
        origin: input.origin,
        priority: input.priority,
        requester,
        due_date,
        tags,
        context,
        created_at_iso,
        clickup_id,
        clickup_url,
    })
}

/// Gera corpo Markdown formatado para card ClickUp / registro local de uma demanda COMM.
pub fn build_comm_demand_markdown(demand: &CommDemandEntryV1) -> String {
    let due = if demand.due_date.is_empty() {
        "Não definido".to_owned()
    } else {
        format_br_date(&demand.due_date)
    };
    let mut lines = vec![
        "# Demanda COMM".to_owned(),
        String::new(),
        format!("- **Origem:** {}", demand.origin.as_str()),
        format!("- **Prioridade:** {}", demand.priority.as_str()),
        format!(
            "- **Solicitante / contexto:** {}",
            if demand.requester.is_empty() {
                "Não informado"
            } else {
                &demand.requester
            }
        ),
        format!("- **Prazo:** {due}"),
        format!("- **Registrada em:** {}", demand.created_at_iso),
    ];
    if !demand.tags.is_empty() {
        let tag_str = demand
            .tags
            .iter()
            .map(|t| format!("`{t}`"))
            .collect::<Vec<_>>()
            .join(", ");
        lines.push(format!("- **Tags:** {tag_str}"));
    }
    lines.push(String::new());
    lines.push("## Contexto e próxima ação".to_owned());
    lines.push(demand.context.clone());
    lines.join("\n")
}

/// Consolida as demandas COMM registradas na semana civil corrente (segunda a domingo) em Markdown.
pub fn build_comm_weekly_summary(
    history: &[CommDemandEntryV1],
    today_date: &str,
) -> CommWeeklySummaryV1 {
    let monday_serial = monday_serial_of(today_date);
    let sunday_serial = monday_serial + 6;
    let period_label = format!(
        "{} a {}",
        format_serial_br(monday_serial),
        format_serial_br(sunday_serial)
    );

    let mut week_entries = Vec::new();
    let mut by_origin: BTreeMap<&str, u32> = BTreeMap::new();
    let mut by_priority: BTreeMap<&str, u32> = BTreeMap::new();

    // Filtra entradas criadas dentro dos 7 dias da semana atual para o resumo semanal.
    for entry in history {
        let date_part = entry.created_at_iso.get(0..10).unwrap_or("");
        let Some(serial) = parse_date_serial(date_part) else {
            continue;
        };
        if serial < monday_serial || serial > sunday_serial {
            continue;
        }
        *by_origin.entry(entry.origin.as_str()).or_insert(0) += 1;
        *by_priority.entry(entry.priority.as_str()).or_insert(0) += 1;
        week_entries.push(entry);
    }

    let orig_text = if by_origin.is_empty() {
        "nenhuma".to_owned()
    } else {
        by_origin
            .iter()
            .map(|(k, v)| format!("{k} ({v})"))
            .collect::<Vec<_>>()
            .join(" · ")
    };
    let prio_text = if by_priority.is_empty() {
        "nenhuma".to_owned()
    } else {
        by_priority
            .iter()
            .map(|(k, v)| format!("{k} ({v})"))
            .collect::<Vec<_>>()
            .join(" · ")
    };

    let mut lines = vec![
        "# Resumo semanal · Demandas COMM".to_owned(),
        String::new(),
        format!("**Período:** {period_label}"),
        format!("**Demandas registradas:** {}", week_entries.len()),
        String::new(),
        "## Distribuição".to_owned(),
        format!("- Por origem: {orig_text}"),
        format!("- Por prioridade: {prio_text}"),
        String::new(),
        "## Atividades".to_owned(),
    ];

    if week_entries.is_empty() {
        lines.push("- Nenhuma demanda registrada nesta semana.".to_owned());
    } else {
        // Lista cada demanda semanal com link opcional confirmado pelo ClickUp.
        for item in &week_entries {
            let due_part = if item.due_date.is_empty() {
                String::new()
            } else {
                format!(" · prazo {}", format_br_date(&item.due_date))
            };
            let cu_part = if item.clickup_url.is_empty() {
                String::new()
            } else {
                format!(" · [ClickUp]({})", item.clickup_url)
            };
            lines.push(format!(
                "- [{}] {} — {}{}{}",
                item.priority.as_str(),
                item.title,
                item.origin.as_str(),
                due_part,
                cu_part
            ));
        }
    }

    CommWeeklySummaryV1 {
        count: week_entries.len() as u32,
        period_label,
        markdown: lines.join("\n"),
    }
}

/// Converte entradas já extraídas do JSON legado (`~/.tokibi/config.json`) em itens normalizados do módulo Rotinas.
///
/// Nunca recebe ou repassa credenciais/chaves de API; preserva `command` somente para inspeção e migração explícita.
///
/// # Parâmetros
/// - `entries`: lista de registros legados previamente filtrados sem segredos pelo adaptador runtime (entrada).
///
/// # Retorno
/// Vetor limitado a `ROUTINES_MAX_ITEMS` contendo definições higienizadas prontas para análise de migração.
pub fn normalize_legacy_routine_entries(
    entries: &[LegacyConfigRoutineInputV1],
) -> Vec<PersistedRoutineItemV1> {
    let mut out = Vec::new();
    // Converte cada item legado de forma defensiva preservando `command` para revisão explícita antes de rodar.
    for (idx, item) in entries.iter().take(ROUTINES_MAX_ITEMS).enumerate() {
        let clean_id = sanitize_plain_text(&item.id, 64);
        let raw_id = if clean_id.is_empty() {
            format!("legacy_rt_{}", idx + 1)
        } else {
            clean_id
        };
        let clean_name = sanitize_plain_text(&item.name, 80);
        let name = if clean_name.is_empty() {
            format!("Rotina legada {}", idx + 1)
        } else {
            clean_name
        };
        let routine_type = match item.routine_type.trim() {
            "claude" => RoutineKindV1::Claude,
            "gemini" => RoutineKindV1::Gemini,
            "user_flow" => RoutineKindV1::UserFlow,
            _ => RoutineKindV1::Script,
        };
        let file_path = strip_controls(&item.file_path, 400);
        let executable = strip_controls(&item.executable, 400);
        let command_args = item
            .command_args
            .iter()
            .map(|s| strip_controls(s, 240))
            .take(32)
            .collect();
        let args = strip_controls(&item.args, 240);
        let prompt = strip_controls_preserve_newlines(&item.prompt, 8000);
        let schedule_time = normalize_schedule_time(&item.schedule_time).unwrap_or_default();
        let schedule_days = normalize_schedule_days(&item.schedule_days);
        let legacy_command = Some(strip_controls(&item.legacy_command, 600).trim().to_owned())
            .filter(|s| !s.is_empty());

        let has_legacy_command = legacy_command.is_some();
        out.push(PersistedRoutineItemV1 {
            definition: RoutineDefinitionV1 {
                id: raw_id,
                name,
                category: default_category_for_kind(routine_type).to_owned(),
                routine_type,
                manual_minutes_estimate: 5,
                runs_this_week: 0,
                pinned_notch: false,
                skip_if_idle: true,
                schedule_time,
                schedule_days,
                steps: Vec::new(),
                file_path,
                executable,
                command_args,
                args,
                prompt,
                timeout_ms: ROUTINES_DEFAULT_TIMEOUT_MS,
                has_legacy_command,
            },
            legacy_command,
        });
    }
    out
}

/// Catálogo curado de templates prontos para adoção rápida sem código.
pub fn build_routine_templates() -> Vec<RoutineTemplateV1> {
    vec![
        RoutineTemplateV1 {
            id: "tpl-call-ready".to_owned(),
            name: "Pré-Reunião · Call Ready".to_owned(),
            category: "Fluxos do Usuário".to_owned(),
            routine_type: RoutineKindV1::UserFlow,
            manual_minutes_estimate: 4,
            summary: "Silencia redes no Social, pausa música ativa e abre sala de reunião HTTPS.".to_owned(),
            pinned_notch: true,
            schedule_time: String::new(),
            schedule_days: Vec::new(),
            steps: vec![
                RoutineStepV1 {
                    id: "st_call_1".to_owned(),
                    kind: RoutineStepKindV1::Internal,
                    target: "social:mute".to_owned(),
                    note: "Ocultar feeds sociais durante chamada".to_owned(),
                    args: Vec::new(),
                },
                RoutineStepV1 {
                    id: "st_call_2".to_owned(),
                    kind: RoutineStepKindV1::Internal,
                    target: "music:pause".to_owned(),
                    note: "Pausar áudio no WebView2".to_owned(),
                    args: Vec::new(),
                },
                RoutineStepV1 {
                    id: "st_call_3".to_owned(),
                    kind: RoutineStepKindV1::Url,
                    target: "https://meet.google.com".to_owned(),
                    note: "Abrir sala de reunião padrão".to_owned(),
                    args: Vec::new(),
                },
            ],
            file_path: String::new(),
            command_args: Vec::new(),
            args: String::new(),
            prompt: String::new(),
        },
        RoutineTemplateV1 {
            id: "tpl-deep-study".to_owned(),
            name: "Estudo & Foco Sem Distração".to_owned(),
            category: "Fluxos do Usuário".to_owned(),
            routine_type: RoutineKindV1::UserFlow,
            manual_minutes_estimate: 5,
            summary: "Silencia distrações, inicia bloco de Foco 50m e prepara postura do Companion.".to_owned(),
            pinned_notch: true,
            schedule_time: String::new(),
            schedule_days: Vec::new(),
            steps: vec![
                RoutineStepV1 {
                    id: "st_study_1".to_owned(),
                    kind: RoutineStepKindV1::Internal,
                    target: "social:mute".to_owned(),
                    note: "Evitar notificações sociais".to_owned(),
                    args: Vec::new(),
                },
                RoutineStepV1 {
                    id: "st_study_2".to_owned(),
                    kind: RoutineStepKindV1::Internal,
                    target: "focus:start:50".to_owned(),
                    note: "Iniciar ciclo de Foco 50 min".to_owned(),
                    args: Vec::new(),
                },
                RoutineStepV1 {
                    id: "st_study_3".to_owned(),
                    kind: RoutineStepKindV1::Internal,
                    target: "companion:focus".to_owned(),
                    note: "Sinalizar vigília no palco do Companion".to_owned(),
                    args: Vec::new(),
                },
            ],
            file_path: String::new(),
            command_args: Vec::new(),
            args: String::new(),
            prompt: String::new(),
        },
        RoutineTemplateV1 {
            id: "tpl-end-day".to_owned(),
            name: "Fim do Dia · Fechamento Seguro".to_owned(),
            category: "Fluxos do Usuário".to_owned(),
            routine_type: RoutineKindV1::UserFlow,
            manual_minutes_estimate: 7,
            summary: "Registra pausa consciente, consolida snapshot diário Dev e encerra jornada.".to_owned(),
            pinned_notch: true,
            schedule_time: "18:30".to_owned(),
            schedule_days: vec![1, 2, 3, 4, 5],
            steps: vec![
                RoutineStepV1 {
                    id: "st_end_1".to_owned(),
                    kind: RoutineStepKindV1::Internal,
                    target: "comm:weekly-preview".to_owned(),
                    note: "Atualizar consolidação COMM".to_owned(),
                    args: Vec::new(),
                },
                RoutineStepV1 {
                    id: "st_end_2".to_owned(),
                    kind: RoutineStepKindV1::Internal,
                    target: "devpanel:snapshot".to_owned(),
                    note: "Atualizar leitura Git local".to_owned(),
                    args: Vec::new(),
                },
                RoutineStepV1 {
                    id: "st_end_3".to_owned(),
                    kind: RoutineStepKindV1::Internal,
                    target: "companion:sleeping".to_owned(),
                    note: "Sinalizar encerramento noturno".to_owned(),
                    args: Vec::new(),
                },
            ],
            file_path: String::new(),
            command_args: Vec::new(),
            args: String::new(),
            prompt: String::new(),
        },
        RoutineTemplateV1 {
            id: "tpl-gemini-morning".to_owned(),
            name: "Gemini · Resumo Matinal Executivo".to_owned(),
            category: "Automação com IA".to_owned(),
            routine_type: RoutineKindV1::Gemini,
            manual_minutes_estimate: 8,
            summary: "Usa a chave Gemini do Cofre Windows para priorizar entregas e prazos COMM do dia.".to_owned(),
            pinned_notch: false,
            schedule_time: "08:45".to_owned(),
            schedule_days: vec![1, 2, 3, 4, 5],
            steps: Vec::new(),
            file_path: String::new(),
            command_args: Vec::new(),
            args: "MANHA".to_owned(),
            prompt: "Organize 3 prioridades objetivas do dia com sugestão de blocos Foco 50m e pausas ergonômicas.".to_owned(),
        },
        RoutineTemplateV1 {
            id: "tpl-claude-review".to_owned(),
            name: "Claude Code · Checklist Rápido de Segurança".to_owned(),
            category: "Automação com IA".to_owned(),
            routine_type: RoutineKindV1::Claude,
            manual_minutes_estimate: 10,
            summary: "Executa Claude CLI não interativo com revisão focada em contratos IPC e segurança.".to_owned(),
            pinned_notch: false,
            schedule_time: String::new(),
            schedule_days: Vec::new(),
            steps: Vec::new(),
            file_path: String::new(),
            command_args: Vec::new(),
            args: String::new(),
            prompt: "Liste verificações críticas para alterações locais de frontend, IPC Tauri e persistência em Rust.".to_owned(),
        },
        RoutineTemplateV1 {
            id: "tpl-focus-break".to_owned(),
            name: "Pausa Rápida · Foco + Ritual".to_owned(),
            category: "Fluxos do Usuário".to_owned(),
            routine_type: RoutineKindV1::UserFlow,
            manual_minutes_estimate: 3,
            summary: "Pausa o bloco atual de Foco, registra pausa no Ritual Diário e silencia alertas.".to_owned(),
            pinned_notch: false,
            schedule_time: String::new(),
            schedule_days: Vec::new(),
            steps: vec![
                RoutineStepV1 {
                    id: "st_brk_1".to_owned(),
                    kind: RoutineStepKindV1::Internal,
                    target: "focus:pause".to_owned(),
                    note: "Pausar cronômetro de foco".to_owned(),
                    args: Vec::new(),
                },
                RoutineStepV1 {
                    id: "st_brk_2".to_owned(),
                    kind: RoutineStepKindV1::Internal,
                    target: "ritual:pause".to_owned(),
                    note: "Registrar pausa consciente no Ritual".to_owned(),
                    args: Vec::new(),
                },
            ],
            file_path: String::new(),
            command_args: Vec::new(),
            args: String::new(),
            prompt: String::new(),
        },
    ]
}

/// Semeia três rotinas iniciais não destrutivas na primeira inicialização limpa do módulo.
fn seed_initial_routines() -> Vec<PersistedRoutineItemV1> {
    vec![
        PersistedRoutineItemV1 {
            definition: RoutineDefinitionV1 {
                id: "rt_work_start".to_owned(),
                name: "Modo Trabalho · Início do Dia".to_owned(),
                category: "Fluxos do Usuário".to_owned(),
                routine_type: RoutineKindV1::UserFlow,
                manual_minutes_estimate: 6,
                runs_this_week: 0,
                pinned_notch: true,
                skip_if_idle: true,
                schedule_time: "08:30".to_owned(),
                schedule_days: vec![1, 2, 3, 4, 5],
                steps: vec![
                    RoutineStepV1 {
                        id: "st_seed_1".to_owned(),
                        kind: RoutineStepKindV1::Internal,
                        target: "devpanel:snapshot".to_owned(),
                        note: "Atualizar leitura local de commits e WIP".to_owned(),
                        args: Vec::new(),
                    },
                    RoutineStepV1 {
                        id: "st_seed_2".to_owned(),
                        kind: RoutineStepKindV1::Internal,
                        target: "focus:start:25".to_owned(),
                        note: "Abrir primeiro ciclo de Foco 25m".to_owned(),
                        args: Vec::new(),
                    },
                    RoutineStepV1 {
                        id: "st_seed_3".to_owned(),
                        kind: RoutineStepKindV1::Internal,
                        target: "companion:focus".to_owned(),
                        note: "Sincronizar estado ativo do Companion".to_owned(),
                        args: Vec::new(),
                    },
                ],
                file_path: String::new(),
                executable: String::new(),
                command_args: Vec::new(),
                args: String::new(),
                prompt: String::new(),
                timeout_ms: ROUTINES_DEFAULT_TIMEOUT_MS,
                has_legacy_command: false,
            },
            legacy_command: None,
        },
        PersistedRoutineItemV1 {
            definition: RoutineDefinitionV1 {
                id: "rt_call_ready".to_owned(),
                name: "Pré-Reunião · Call Ready".to_owned(),
                category: "Fluxos do Usuário".to_owned(),
                routine_type: RoutineKindV1::UserFlow,
                manual_minutes_estimate: 4,
                runs_this_week: 0,
                pinned_notch: true,
                skip_if_idle: false,
                schedule_time: String::new(),
                schedule_days: Vec::new(),
                steps: vec![
                    RoutineStepV1 {
                        id: "st_seed_4".to_owned(),
                        kind: RoutineStepKindV1::Internal,
                        target: "social:mute".to_owned(),
                        note: "Ocultar redes abertas".to_owned(),
                        args: Vec::new(),
                    },
                    RoutineStepV1 {
                        id: "st_seed_5".to_owned(),
                        kind: RoutineStepKindV1::Internal,
                        target: "music:pause".to_owned(),
                        note: "Pausar reprodução ativa".to_owned(),
                        args: Vec::new(),
                    },
                ],
                file_path: String::new(),
                executable: String::new(),
                command_args: Vec::new(),
                args: String::new(),
                prompt: String::new(),
                timeout_ms: ROUTINES_DEFAULT_TIMEOUT_MS,
                has_legacy_command: false,
            },
            legacy_command: None,
        },
    ]
}

/// Sugere otimizações locais acionáveis sem ler tela ou conteúdo externo privado.
fn compute_bottlenecks(
    routines: &[RoutineDefinitionV1],
    dismissed: &[String],
    comm_history: &[CommDemandEntryV1],
) -> Vec<RoutineBottleneckV1> {
    let mut out = Vec::new();
    let has_study = routines.iter().any(|r| r.name.contains("Estudo"));
    if !has_study && !dismissed.iter().any(|id| id == "opt-study-flow") {
        out.push(RoutineBottleneckV1 {
            id: "opt-study-flow".to_owned(),
            title: "Entrada repetitiva em bloco de estudo/concentração".to_owned(),
            detail: "Adote um fluxo único que silencia distrações e dispara Foco 50m automaticamente.".to_owned(),
            est_weekly_min: 25,
            action_kind: "adopt".to_owned(),
            template_id: Some("tpl-deep-study".to_owned()),
        });
    }
    let has_end_day = routines.iter().any(|r| r.name.contains("Fim do Dia"));
    if !has_end_day && !dismissed.iter().any(|id| id == "opt-end-day") {
        out.push(RoutineBottleneckV1 {
            id: "opt-end-day".to_owned(),
            title: "Fechamento diário manual em múltiplas abas".to_owned(),
            detail: "Consolide commits locais e resumo semanal COMM em um único clique às 18:30.".to_owned(),
            est_weekly_min: 35,
            action_kind: "adopt".to_owned(),
            template_id: Some("tpl-end-day".to_owned()),
        });
    }
    if comm_history.is_empty() && !dismissed.iter().any(|id| id == "opt-comm-capture") {
        out.push(RoutineBottleneckV1 {
            id: "opt-comm-capture".to_owned(),
            title: "Pedidos avulsos fora do fluxo semanal".to_owned(),
            detail: "Use Demandas COMM para centralizar pendências de WhatsApp/Teams e gerar Markdown semanal.".to_owned(),
            est_weekly_min: 20,
            action_kind: "open-comm".to_owned(),
            template_id: None,
        });
    }
    out
}

/// Calcula minutos economizados por categoria com base nas execuções confirmadas na semana.
fn compute_minutes_by_kind(routines: &[RoutineDefinitionV1]) -> RoutineMinutesByKindV1 {
    let mut totals = RoutineMinutesByKindV1::default();
    // Soma minutos economizados por categoria somente das execuções concluídas nesta semana.
    for r in routines {
        let mins = r.runs_this_week.saturating_mul(u32::from(r.manual_minutes_estimate));
        match r.routine_type {
            RoutineKindV1::UserFlow => totals.user_flows = totals.user_flows.saturating_add(mins),
            RoutineKindV1::Script => totals.scripts = totals.scripts.saturating_add(mins),
            RoutineKindV1::Claude | RoutineKindV1::Gemini => {
                totals.ai_prompts = totals.ai_prompts.saturating_add(mins)
            }
        }
    }
    totals
}

/// Seleciona a primeira rotina agendada por horário para exibir no card resumo.
fn compute_next_scheduled(routines: &[RoutineDefinitionV1]) -> RoutineNextScheduledV1 {
    let mut scheduled: Vec<&RoutineDefinitionV1> = routines
        .iter()
        .filter(|r| !r.schedule_time.is_empty() && !r.schedule_days.is_empty())
        .collect();
    scheduled.sort_by(|a, b| a.schedule_time.cmp(&b.schedule_time));
    let Some(first) = scheduled.first() else {
        return RoutineNextScheduledV1 {
            routine_id: None,
            name: "Nenhuma agendada".to_owned(),
            time: "—".to_owned(),
            days_label: "Configure horário e dias no cartão".to_owned(),
        };
    };
    let days_label = if first.schedule_days == vec![1, 2, 3, 4, 5] {
        "Seg–Sex".to_owned()
    } else {
        first
            .schedule_days
            .iter()
            .map(|d| day_short_pt(*d))
            .collect::<Vec<_>>()
            .join(" · ")
    };
    RoutineNextScheduledV1 {
        routine_id: Some(first.id.clone()),
        name: first.name.clone(),
        time: first.schedule_time.clone(),
        days_label,
    }
}

/// Valida e normaliza um passo de `user_flow` contra a allowlist estrita.
fn validate_step(
    step: RoutineStepV1,
    index: usize,
    safe_folders: &[RoutineSafeFolderV1],
) -> Result<RoutineStepV1, &'static str> {
    let id = if step.id.trim().is_empty() {
        format!("step_{}", index + 1)
    } else {
        sanitize_plain_text(&step.id, 64)
    };
    let note = sanitize_plain_text(&step.note, 140);
    let args: Vec<String> = step
        .args
        .into_iter()
        .take(16)
        .map(|a| strip_controls(&a, 180))
        .filter(|a| !a.is_empty())
        .collect();

    let target = match step.kind {
        RoutineStepKindV1::Internal => {
            let clean = sanitize_plain_text(&step.target, 80);
            if !ALLOWED_INTERNAL_PREFIXES
                .iter()
                .any(|prefix| clean == *prefix || (prefix.ends_with(':') && clean.starts_with(prefix)))
            {
                return Err("ROUTINE_STEP_ACTION_UNSUPPORTED");
            }
            clean
        }
        RoutineStepKindV1::App => {
            let clean = strip_controls(&step.target, 320).trim().to_owned();
            if clean.is_empty() || has_shell_syntax(&clean) {
                return Err("ROUTINE_APP_NOT_ALLOWED");
            }
            clean
        }
        RoutineStepKindV1::Url => validate_https_url(&step.target)?,
        RoutineStepKindV1::Folder => {
            let clean = strip_controls(&step.target, 320).trim().to_owned();
            let registered = safe_folders
                .iter()
                .any(|f| f.id == clean || f.path.eq_ignore_ascii_case(&clean));
            if clean.is_empty() || !registered {
                return Err("ROUTINE_FOLDER_SCOPE_DENIED");
            }
            clean
        }
        RoutineStepKindV1::Script => {
            let clean = strip_controls(&step.target, 400).trim().to_owned();
            validate_script_extension(&clean)?;
            clean
        }
        RoutineStepKindV1::Ai => {
            let clean = sanitize_plain_text(&step.target, 80);
            if clean.is_empty() {
                return Err("ROUTINE_PROMPT_REQUIRED");
            }
            clean
        }
    };

    Ok(RoutineStepV1 {
        id,
        kind: step.kind,
        target,
        note,
        args,
    })
}

/// Higieniza item persistido após leitura de JSON para conservar limites de UI e segurança.
fn sanitize_persisted_routine(mut item: PersistedRoutineItemV1) -> PersistedRoutineItemV1 {
    item.definition.name = sanitize_plain_text(&item.definition.name, 80);
    if item.definition.name.is_empty() {
        item.definition.name = "Rotina".to_owned();
    }
    item.definition.category = sanitize_plain_text(&item.definition.category, 40);
    if item.definition.category.is_empty() {
        item.definition.category = default_category_for_kind(item.definition.routine_type).to_owned();
    }
    item.definition.manual_minutes_estimate = item.definition.manual_minutes_estimate.clamp(1, 120);
    item.definition.schedule_time = normalize_schedule_time(&item.definition.schedule_time)
        .unwrap_or_default();
    item.definition.schedule_days = normalize_schedule_days(&item.definition.schedule_days);
    item.definition.timeout_ms = item.definition.timeout_ms.clamp(1_000, 3_600_000);
    item.definition.has_legacy_command = item
        .legacy_command
        .as_deref()
        .is_some_and(|c| !c.trim().is_empty());
    item
}

fn default_category_for_kind(kind: RoutineKindV1) -> &'static str {
    match kind {
        RoutineKindV1::UserFlow => "Fluxos do Usuário",
        RoutineKindV1::Claude | RoutineKindV1::Gemini => "Automação com IA",
        RoutineKindV1::Script => "Scripts Windows",
    }
}

fn normalize_schedule_time(raw: &str) -> Result<String, &'static str> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok(String::new());
    }
    let mut parts = trimmed.split(':');
    let hh: u8 = parts
        .next()
        .and_then(|v| v.parse().ok())
        .ok_or("ROUTINE_SCHEDULE_INVALID")?;
    let mm: u8 = parts
        .next()
        .and_then(|v| v.parse().ok())
        .ok_or("ROUTINE_SCHEDULE_INVALID")?;
    if parts.next().is_some() || hh > 23 || mm > 59 {
        return Err("ROUTINE_SCHEDULE_INVALID");
    }
    Ok(format!("{hh:02}:{mm:02}"))
}

fn normalize_schedule_days(raw: &[u8]) -> Vec<u8> {
    let mut set = BTreeSet::new();
    // Deduplica e restringe dias válidos de domingo (0) a sábado (6).
    for &d in raw {
        if d <= 6 {
            set.insert(d);
        }
    }
    set.into_iter().collect()
}

fn day_short_pt(day_sun0: u8) -> &'static str {
    match day_sun0 {
        0 => "Dom",
        1 => "Seg",
        2 => "Ter",
        3 => "Qua",
        4 => "Qui",
        5 => "Sex",
        _ => "Sáb",
    }
}

fn monday_serial_of(date_iso: &str) -> i64 {
    let serial = parse_date_serial(date_iso).unwrap_or(20_774);
    let weekday_mon0 = (serial + 3).rem_euclid(7);
    serial - weekday_mon0
}

fn monday_of_week_str(date_iso: &str) -> String {
    let (y, m, d) = civil_from_days(monday_serial_of(date_iso));
    format!("{y:04}-{m:02}-{d:02}")
}

fn format_serial_br(serial: i64) -> String {
    let (y, m, d) = civil_from_days(serial);
    format!("{d:02}/{m:02}/{y:04}")
}

fn format_br_date(iso: &str) -> String {
    let mut parts = iso.trim().split('-');
    if let (Some(y), Some(m), Some(d), None) = (parts.next(), parts.next(), parts.next(), parts.next()) {
        return format!("{d}/{m}/{y}");
    }
    iso.to_owned()
}

fn is_valid_iso_date(raw: &str) -> bool {
    parse_date_serial(raw.trim()).is_some()
}

/// Remove caracteres de controle e limita comprimento Unicode mantendo texto em linha única.
pub fn sanitize_plain_text(raw: &str, max_chars: usize) -> String {
    raw.trim()
        .chars()
        .filter(|ch| !ch.is_control())
        .take(max_chars)
        .collect()
}

/// Remove controles exceto quebras de linha `\n` e `\t` para prompts, contextos e console.
fn strip_controls_preserve_newlines(raw: &str, max_chars: usize) -> String {
    raw.chars()
        .filter(|ch| !ch.is_control() || *ch == '\n' || *ch == '\t')
        .take(max_chars)
        .collect()
}

fn strip_controls(raw: &str, max_chars: usize) -> String {
    raw.chars()
        .filter(|ch| !ch.is_control())
        .take(max_chars)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_argument_string_preserves_windows_backslashes_and_quotes() {
        let parsed =
            parse_argument_string(r#"--repo "H:\Meu Projeto\src" --flag 'ok'"#).unwrap();
        assert_eq!(parsed, vec!["--repo", r"H:\Meu Projeto\src", "--flag", "ok"]);
        assert_eq!(parse_argument_string(r#"--bad "unclosed"#), Err("ROUTINE_INVALID_ARGS"));
    }

    #[test]
    fn analyze_legacy_command_blocks_shell_builtins_and_allows_simple_commands() {
        let ready = analyze_legacy_command(
            "r1",
            "Git status",
            r#""C:\Program Files\Git\cmd\git.exe" -C "H:\Repo" status --short"#,
            &[],
            false,
            |_| true,
        );
        assert_eq!(ready.status, RoutineLegacyMigrationStatusV1::Ready);
        assert_eq!(ready.executable.as_deref(), Some(r"C:\Program Files\Git\cmd\git.exe"));
        assert_eq!(ready.command_args, vec!["-C", r"H:\Repo", "status", "--short"]);

        let shell_var = analyze_legacy_command(
            "r2",
            "Env shell",
            "set NODE_ENV=%TARGET% && npm run build",
            &[],
            false,
            |_| true,
        );
        assert_eq!(shell_var.status, RoutineLegacyMigrationStatusV1::ManualReview);

        let cmd_launcher = analyze_legacy_command(
            "r3",
            "Cmd call",
            "cmd.exe /c echo ok",
            &[],
            false,
            |_| true,
        );
        assert_eq!(cmd_launcher.status, RoutineLegacyMigrationStatusV1::ManualReview);
    }

    #[test]
    fn script_validation_rejects_sh_and_deprecated_command() {
        assert!(validate_script_extension(r"C:\Scripts\ok.ps1").is_ok());
        assert!(validate_script_extension(r"C:\Scripts\ok.py").is_ok());
        assert_eq!(
            validate_script_extension(r"C:\Scripts\bad.sh"),
            Err("ROUTINE_FILE_EXTENSION_UNSUPPORTED")
        );

        let mut engine = RoutinesEngine::from_persisted(None, None, "2026-11-27", 1_000);
        let rejected = engine.upsert_routine(RoutineUpsertInputV1 {
            id: None,
            name: "Tentativa legada".to_owned(),
            category: None,
            routine_type: RoutineKindV1::Script,
            manual_minutes_estimate: 5,
            pinned_notch: false,
            skip_if_idle: false,
            schedule_time: String::new(),
            schedule_days: Vec::new(),
            steps: Vec::new(),
            file_path: r"C:\Scripts\ok.ps1".to_owned(),
            executable: String::new(),
            command_args: Vec::new(),
            args: String::new(),
            prompt: String::new(),
            timeout_ms: None,
            legacy_command: Some("echo antigo".to_owned()),
        });
        assert_eq!(rejected, Err("ROUTINE_COMMAND_DEPRECATED"));
    }

    #[test]
    fn user_flow_validates_https_urls_and_enforces_four_pinned_notch_limit() {
        let mut engine = RoutinesEngine::from_persisted(None, None, "2026-11-27", 1_000);
        let bad_url = engine.upsert_routine(RoutineUpsertInputV1 {
            id: None,
            name: "Link inseguro".to_owned(),
            category: None,
            routine_type: RoutineKindV1::UserFlow,
            manual_minutes_estimate: 3,
            pinned_notch: false,
            skip_if_idle: false,
            schedule_time: String::new(),
            schedule_days: Vec::new(),
            steps: vec![RoutineStepV1 {
                id: "1".to_owned(),
                kind: RoutineStepKindV1::Url,
                target: "javascript:alert(1)".to_owned(),
                note: String::new(),
                args: Vec::new(),
            }],
            file_path: String::new(),
            executable: String::new(),
            command_args: Vec::new(),
            args: String::new(),
            prompt: String::new(),
            timeout_ms: None,
            legacy_command: None,
        });
        assert_eq!(bad_url, Err("ROUTINE_URL_INVALID"));

        // Seed inicia com 2 fixadas no Notch; criar +2 funciona e a 5a deve falhar.
        for idx in 1..=2 {
            engine
                .upsert_routine(RoutineUpsertInputV1 {
                    id: None,
                    name: format!("Fluxo extra {idx}"),
                    category: None,
                    routine_type: RoutineKindV1::UserFlow,
                    manual_minutes_estimate: 4,
                    pinned_notch: true,
                    skip_if_idle: false,
                    schedule_time: String::new(),
                    schedule_days: Vec::new(),
                    steps: vec![RoutineStepV1 {
                        id: "s".to_owned(),
                        kind: RoutineStepKindV1::Internal,
                        target: "focus:start:25".to_owned(),
                        note: String::new(),
                        args: Vec::new(),
                    }],
                    file_path: String::new(),
                    executable: String::new(),
                    command_args: Vec::new(),
                    args: String::new(),
                    prompt: String::new(),
                    timeout_ms: None,
                    legacy_command: None,
                })
                .unwrap();
        }
        let fifth_pin = engine.upsert_routine(RoutineUpsertInputV1 {
            id: None,
            name: "Quinta fixada".to_owned(),
            category: None,
            routine_type: RoutineKindV1::UserFlow,
            manual_minutes_estimate: 4,
            pinned_notch: true,
            skip_if_idle: false,
            schedule_time: String::new(),
            schedule_days: Vec::new(),
            steps: vec![RoutineStepV1 {
                id: "s".to_owned(),
                kind: RoutineStepKindV1::Internal,
                target: "social:mute".to_owned(),
                note: String::new(),
                args: Vec::new(),
            }],
            file_path: String::new(),
            executable: String::new(),
            command_args: Vec::new(),
            args: String::new(),
            prompt: String::new(),
            timeout_ms: None,
            legacy_command: None,
        });
        assert_eq!(fifth_pin, Err("ROUTINE_PIN_LIMIT_REACHED"));
    }

    #[test]
    fn scheduler_triggers_once_per_day_and_skips_when_os_idle() {
        let mut engine = RoutinesEngine::from_persisted(None, None, "2026-11-27", 1_000);
        // Sexta-feira = 5 às 08:30 (rt_work_start tem skip_if_idle=true).
        assert!(engine.collect_due_scheduled_runs("2026-11-27", "08:30", 5, true).is_empty());
        let due = engine.collect_due_scheduled_runs("2026-11-27", "08:30", 5, false);
        assert_eq!(due, vec![("rt_work_start".to_owned(), "schedule-rt_work_start-20261127".to_owned())]);
        engine
            .begin_execution("rt_work_start", 1, "Passo 1", 10_000, Some(&due[0].1))
            .unwrap();
        engine.finish_execution(
            "rt_work_start",
            RoutineExecutionStatusV1::Success,
            "3 passos",
            "ok",
            None,
            None,
            12_000,
            "2026-11-27",
        );
        // Repetir no mesmo minuto/dia não dispara duas vezes.
        assert!(engine.collect_due_scheduled_runs("2026-11-27", "08:30", 5, false).is_empty());
    }

    #[test]
    fn execution_records_global_log_capped_at_50_and_resets_on_new_week() {
        let mut engine = RoutinesEngine::from_persisted(None, None, "2026-11-27", 1_000);
        for n in 0..55 {
            engine
                .begin_execution("rt_work_start", 1, "Etapa", 1000 + n, None)
                .unwrap();
            engine.finish_execution(
                "rt_work_start",
                RoutineExecutionStatusV1::Success,
                "3 passos",
                "done",
                None,
                None,
                1500 + n,
                "2026-11-27",
            );
        }
        assert_eq!(engine.global_log.len(), ROUTINES_MAX_GLOBAL_LOG);
        assert_eq!(engine.minutes_saved_week, 55 * 6);
        // Na segunda-feira seguinte ("2026-11-30"), os contadores semanais zeram.
        let next_week = engine.snapshot("2026-11-30", RoutinesVaultStatusV1::default());
        assert_eq!(next_week.minutes_saved_week, 0);
        assert_eq!(next_week.xp_earned_week, 0);
    }

    #[test]
    fn comm_demand_builds_markdown_weekly_summary_and_caps_history() {
        use tokibi_contracts::routines::{CommOriginV1, CommPriorityV1};
        let mut engine = RoutinesEngine::from_persisted(None, None, "2026-11-27", 1_000);
        let demand = normalize_comm_demand(
            &CommCreateDemandInputV1 {
                title: "Revisar payload COMM".to_owned(),
                origin: CommOriginV1::WhatsApp,
                priority: CommPriorityV1::High,
                requester: "Bryan".to_owned(),
                due_date: "2026-11-28".to_owned(),
                tags: vec!["COMM".to_owned(), "comm".to_owned(), "Windows".to_owned()],
                context: "Ajustar envio para lista sprint.".to_owned(),
                idempotency_key: None,
            },
            "comm_1".to_owned(),
            "2026-11-27T12:00:00Z".to_owned(),
            "CU-9".to_owned(),
            "https://app.clickup.com/t/9".to_owned(),
        )
        .unwrap();
        assert_eq!(demand.tags, vec!["COMM", "Windows"]);
        engine.append_comm_demand(demand);
        let snap = engine.snapshot("2026-11-27", RoutinesVaultStatusV1::default());
        assert_eq!(snap.comm_weekly.count, 1);
        assert!(snap.comm_weekly.markdown.contains("WhatsApp (1)"));
        assert!(snap.comm_weekly.markdown.contains("[ClickUp](https://app.clickup.com/t/9)"));
    }

    #[test]
    fn legacy_routine_entries_normalizer_extracts_definitions_without_secrets() {
        let items = normalize_legacy_routine_entries(&[LegacyConfigRoutineInputV1 {
            id: "git_sync".to_owned(),
            name: "Pull workspace".to_owned(),
            routine_type: "script".to_owned(),
            file_path: r"C:\Scripts\git.bat".to_owned(),
            executable: String::new(),
            command_args: Vec::new(),
            args: String::new(),
            prompt: String::new(),
            schedule_time: String::new(),
            schedule_days: Vec::new(),
            legacy_command: r#""C:\Program Files\Git\cmd\git.exe" status --short"#.to_owned(),
        }]);
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].definition.id, "git_sync");
        assert!(items[0].definition.has_legacy_command);

        let mut engine = RoutinesEngine::from_persisted(None, None, "2026-11-27", 1_000);
        engine.set_legacy_probe(true, items);
        assert_eq!(engine.import_legacy_candidates().unwrap(), 1);
        let mig = engine.migrate_legacy_routine("git_sync", |_| true).unwrap();
        assert_eq!(mig.status, RoutineLegacyMigrationStatusV1::Ready);
        assert_eq!(mig.executable.as_deref(), Some(r"C:\Program Files\Git\cmd\git.exe"));
        assert_eq!(mig.command_args, vec!["status", "--short"]);
    }
}
