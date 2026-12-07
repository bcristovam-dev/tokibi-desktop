//! Máquina de estados pura e regras de negócio do módulo unificado Ritual Diário.
//!
//! Centraliza criação, edição, exclusão, conclusão por check/contador/timer,
//! adiamento, virada diária, cálculo de ofensivas, histórico real (semana e 84 dias)
//! e pausa automática quando o sistema operacional reporta ociosidade (>= 5 min).

use crate::focus::{civil_from_days, parse_date_serial, weekday_short_pt};
use std::collections::{BTreeMap, BTreeSet};
use tokibi_contracts::ritual::{
    RitualCueEventV1, RitualCueKindV1, RitualDayBucketV1, RitualHeatmapCellV1, RitualItemV1,
    RitualMechanicV1, RitualNextReminderV1, RitualPersistedDataV1, RitualPersistedItemV1,
    RitualPillarDefinitionV1, RitualPillarUpsertInputV1, RitualPillarV1, RitualPreferencesV1,
    RitualRulesV1, RitualRuntimeStateV1, RitualSnapshotV1, RitualStatusV1, RitualSummaryV1,
    RitualTelemetryV1, RitualTriggerV1, RitualUpsertInputV1, RitualWeekStartV1, RITUAL_CONTRACT_ID,
    RITUAL_CUE_CONTRACT_ID, RITUAL_MAX_ITEMS, RITUAL_MAX_PILLARS, RITUAL_MAX_PILLAR_LABEL_CHARS,
    RITUAL_MAX_TITLE_CHARS, RITUAL_SCHEMA_VERSION,
};

/// Limite de retenção histórica por ritual e por dia no JSON local (`120` dias).
const MAX_HISTORY_DAYS_STORED: usize = 120;
/// Quantidade de dias exibida na grade de consistência lateral (`12` semanas).
const HEATMAP_DAYS: usize = 84;
/// Limite de segundos em um único salto de tick defensivo (`60` s por iteração).
const MAX_TICK_STEP_SECONDS: u32 = 60;

/// Conjunto fechado de ícones permitidos pelo formulário do Ritual Diário.
const ALLOWED_ICONS: &[&str] = &[
    "💧", "👁️", "💊", "☕", "🏋️", "🧍", "📖", "✍️", "✓", "🌙", "⌘", "🔎", "🌿", "☑️",
];

/// Chaves fechadas das relíquias Dark Fantasy que podem representar um pilar na UI.
const ALLOWED_RELIC_KEYS: &[&str] = &[
    "water", "eyes", "posture", "workout", "pill", "coffee", "leaf", "checklist", "code", "check",
    "search", "book", "pen", "moon",
];

/// Resultado de um passo periódico do motor (`tick`), sinalizando mudanças e eventuais avisos.
#[derive(Debug, Clone)]
pub struct RitualTickOutcome {
    /// `true` quando qualquer contagem, estado ou minuto contínuo relevante pede reemissão à UI.
    pub should_emit_state: bool,
    /// `true` quando há alteração durável que deve ser salva atomicamente em disco.
    pub should_persist: bool,
    /// Eventos discretos ocorridos nesta iteração (vencimento, pausa ou retomada de ociosidade).
    pub cues: Vec<RitualCueEventV1>,
}

/// Motor puro do módulo Ritual Diário sem dependências de Win32, sistema de arquivos ou Tauri.
#[derive(Debug, Clone)]
pub struct RitualEngine {
    rituals: Vec<RitualPersistedItemV1>,
    pillars: Vec<RitualPillarDefinitionV1>,
    preferences: RitualPreferencesV1,
    completion_dates_by_ritual: BTreeMap<String, Vec<String>>,
    daily_counts_by_date: BTreeMap<String, u32>,
    last_reset_date: String,
    continuous_work_seconds: u32,
    os_idle: bool,
    next_sequence: u64,
}

impl RitualEngine {
    /// Inicializa o motor com os rituais padrão na primeira execução ou restaura do JSON persistido.
    ///
    /// # Parâmetros
    /// - `persisted`: carga já lida e validada de `AppLocalData/ritual-daily-v1.json`; `None` semeia catálogo inicial.
    /// - `today_date`: data civil local atual (`"YYYY-MM-DD"`) usada para alinhar a virada diária.
    pub fn from_persisted(persisted: Option<RitualPersistedDataV1>, today_date: &str) -> Self {
        let mut engine = match persisted {
            Some(data) if data.schema_version == RITUAL_SCHEMA_VERSION => {
                let pillars = sanitize_pillars(data.pillars);
                let rituals = data
                    .rituals
                    .into_iter()
                    .take(RITUAL_MAX_ITEMS)
                    .map(|item| sanitize_persisted_item(item, &pillars))
                    .collect();
                Self {
                    rituals,
                    pillars,
                    preferences: sanitize_preferences(data.preferences),
                    completion_dates_by_ritual: data.completion_dates_by_ritual,
                    daily_counts_by_date: data.daily_counts_by_date,
                    last_reset_date: data.last_reset_date,
                    continuous_work_seconds: data.continuous_work_seconds,
                    os_idle: false,
                    next_sequence: data.next_sequence.max(1),
                }
            }
            _ => Self {
                rituals: default_starter_rituals(),
                pillars: default_builtin_pillars(),
                preferences: RitualPreferencesV1::default(),
                completion_dates_by_ritual: BTreeMap::new(),
                daily_counts_by_date: BTreeMap::new(),
                last_reset_date: today_date.to_owned(),
                continuous_work_seconds: 0,
                os_idle: false,
                next_sequence: 1,
            },
        };

        engine.ensure_day_rollover(today_date);
        engine
    }

    /// Converte o estado interno atual para gravação atômica em disco.
    pub fn to_persisted(&self) -> RitualPersistedDataV1 {
        RitualPersistedDataV1 {
            schema_version: RITUAL_SCHEMA_VERSION,
            rituals: self.rituals.clone(),
            pillars: self.pillars.clone(),
            preferences: self.preferences.clone(),
            completion_dates_by_ritual: self.completion_dates_by_ritual.clone(),
            daily_counts_by_date: self.daily_counts_by_date.clone(),
            last_reset_date: self.last_reset_date.clone(),
            continuous_work_seconds: self.continuous_work_seconds,
            next_sequence: self.next_sequence,
        }
    }

    /// Constrói o snapshot completo consumido por moldura principal, Top Notch e `notch-widget`.
    ///
    /// # Parâmetros
    /// - `today_date`: data civil local corrente `"YYYY-MM-DD"`.
    pub fn snapshot(&self, today_date: &str) -> RitualSnapshotV1 {
        let today_serial = parse_date_serial(today_date).unwrap_or(0);
        let (week_start_serial, today_weekday_index) =
            current_week_window(today_serial, self.preferences.week_start);

        let mut items = Vec::with_capacity(self.rituals.len());
        let mut completed_today = 0u32;
        let mut total_active = 0u32;
        let mut best_streak = 0u32;
        let mut active_due_ritual_id: Option<String> = None;

        // Monta os cartões com semana e sequência derivadas exclusivamente das datas persistidas.
        for item in &self.rituals {
            let streak = compute_ritual_streak(
                self.completion_dates_by_ritual
                    .get(&item.id)
                    .map(Vec::as_slice)
                    .unwrap_or(&[]),
                today_serial,
            );
            let week = compute_ritual_week_flags(
                self.completion_dates_by_ritual
                    .get(&item.id)
                    .map(Vec::as_slice)
                    .unwrap_or(&[]),
                week_start_serial,
            );

            if item.rules.enabled {
                total_active = total_active.saturating_add(1);
                if is_item_complete(item) {
                    completed_today = completed_today.saturating_add(1);
                }
            }
            best_streak = best_streak.max(streak);

            if active_due_ritual_id.is_none()
                && item.rules.enabled
                && item.mechanic == RitualMechanicV1::Timer
                && item.status == RitualStatusV1::Due
            {
                active_due_ritual_id = Some(item.id.clone());
            }

            items.push(RitualItemV1 {
                id: item.id.clone(),
                title: item.title.clone(),
                icon: item.icon.clone(),
                pillar: item.pillar.clone(),
                mechanic: item.mechanic,
                detail: describe_ritual_detail(item),
                trigger: item.trigger.clone(),
                rules: item.rules.clone(),
                state: RitualRuntimeStateV1 {
                    status: item.status,
                    current_count: item.current_count,
                    daily_target: item.daily_target,
                    streak_days: streak,
                    remaining_seconds: item.remaining_seconds,
                    snoozed_until_epoch: item.snoozed_until_epoch,
                    week,
                },
            });
        }

        let percent = if total_active == 0 {
            0
        } else {
            ((u64::from(completed_today) * 100) / u64::from(total_active)).min(100) as u8
        };

        let next_up = build_next_reminders(&self.rituals);
        let (next_reminder_ritual_id, next_reminder_title, next_reminder_seconds) =
            if let Some(first) = next_up.first() {
                (
                    Some(first.ritual_id.clone()),
                    Some(first.title.clone()),
                    first.remaining_seconds,
                )
            } else {
                (None, None, None)
            };

        let week_chart = build_week_chart(
            &self.daily_counts_by_date,
            week_start_serial,
            today_serial,
            total_active.max(1),
        );
        let heatmap_84 = build_heatmap_84(&self.daily_counts_by_date, today_serial, total_active);

        RitualSnapshotV1 {
            contract: RITUAL_CONTRACT_ID,
            schema_version: RITUAL_SCHEMA_VERSION,
            today_date: today_date.to_owned(),
            summary: RitualSummaryV1 {
                completed_today,
                total_active,
                percent,
                best_streak_days: best_streak,
                today_weekday_index,
            },
            telemetry: RitualTelemetryV1 {
                is_idle: self.os_idle,
                continuous_work_seconds: self.continuous_work_seconds,
                continuous_limit_minutes: self.preferences.continuous_limit_minutes,
                active_due_ritual_id,
                next_reminder_ritual_id,
                next_reminder_title,
                next_reminder_seconds,
            },
            rituals: items,
            pillars: self.pillars.clone(),
            week_chart,
            heatmap_84,
            next_up,
            preferences: self.preferences.clone(),
        }
    }

    /// Avança timers, tempo contínuo sem pausa, ociosidade do sistema e virada diária.
    ///
    /// # Parâmetros
    /// - `elapsed_seconds`: segundos decorridos desde o último tick (limitados internamente para tolerar suspensão).
    /// - `is_os_idle`: `true` quando o Windows reportou ociosidade >= 5 minutos sem input.
    /// - `now_epoch`: timestamp UNIX atual em segundos.
    /// - `today_date`: data local `"YYYY-MM-DD"`.
    /// - `time_hhmm`: hora local `"HH:MM"` usada em triggers de horário fixo.
    pub fn tick(
        &mut self,
        elapsed_seconds: u32,
        is_os_idle: bool,
        now_epoch: i64,
        today_date: &str,
        time_hhmm: &str,
    ) -> RitualTickOutcome {
        let mut outcome = RitualTickOutcome {
            should_emit_state: false,
            should_persist: false,
            cues: Vec::new(),
        };

        if self.ensure_day_rollover(today_date) {
            outcome.should_emit_state = true;
            outcome.should_persist = true;
        }

        let idle_guard = is_os_idle && self.preferences.pause_on_idle;
        if idle_guard != self.os_idle {
            self.os_idle = idle_guard;
            outcome.should_emit_state = true;
            outcome.should_persist = true;

            if idle_guard {
                self.continuous_work_seconds = 0;
                // Pausa todos os timers elegíveis e zera tempo contínuo quando o usuário fica ausente.
                for item in &mut self.rituals {
                    if item.mechanic == RitualMechanicV1::Timer
                        && item.rules.pause_on_idle
                        && matches!(item.status, RitualStatusV1::Active | RitualStatusV1::Snoozed)
                    {
                        item.status = RitualStatusV1::IdlePaused;
                    }
                }
                outcome.cues.push(global_cue(
                    RitualCueKindV1::IdlePaused,
                    self.preferences.notifications_enabled,
                ));
            } else {
                // Retoma timers pausados automaticamente ao retornar ao teclado/mouse.
                for item in &mut self.rituals {
                    if item.status == RitualStatusV1::IdlePaused {
                        item.status = if item.snoozed_until_epoch.is_some() {
                            RitualStatusV1::Snoozed
                        } else {
                            RitualStatusV1::Active
                        };
                    }
                }
                outcome.cues.push(global_cue(
                    RitualCueKindV1::IdleResumed,
                    self.preferences.notifications_enabled,
                ));
            }
        }

        let step = elapsed_seconds.min(MAX_TICK_STEP_SECONDS);
        if step == 0 {
            return outcome;
        }

        if !self.os_idle {
            let prev_minute = self.continuous_work_seconds / 60;
            self.continuous_work_seconds = self.continuous_work_seconds.saturating_add(step);
            if (self.continuous_work_seconds / 60) != prev_minute {
                outcome.should_persist = true;
            }
            outcome.should_emit_state = true;
        }

        // Atualiza apenas timers habilitados cuja contagem não esteja pausada por ociosidade ou concluída hoje.
        for item in &mut self.rituals {
            if !item.rules.enabled || item.mechanic != RitualMechanicV1::Timer {
                continue;
            }
            if item.status == RitualStatusV1::IdlePaused && self.os_idle && item.rules.pause_on_idle
            {
                continue;
            }
            if is_item_complete(item) || item.status == RitualStatusV1::Due {
                continue;
            }

            let mut became_due = false;

            if item.status == RitualStatusV1::Snoozed {
                if let Some(until) = item.snoozed_until_epoch {
                    if now_epoch >= until {
                        item.remaining_seconds = Some(0);
                        item.snoozed_until_epoch = None;
                        became_due = true;
                    } else {
                        let remain = (until - now_epoch).clamp(0, i64::from(u32::MAX)) as u32;
                        item.remaining_seconds = Some(remain);
                        outcome.should_emit_state = true;
                    }
                }
            } else if !item.trigger.fixed_times.is_empty() {
                if item
                    .trigger
                    .fixed_times
                    .iter()
                    .any(|hhmm| hhmm == time_hhmm)
                    && item.fixed_fired_date.as_deref() != Some(today_date)
                {
                    item.fixed_fired_date = Some(today_date.to_owned());
                    item.remaining_seconds = Some(0);
                    became_due = true;
                } else if let Some(secs) = seconds_until_next_fixed_time(time_hhmm, &item.trigger.fixed_times) {
                    item.remaining_seconds = Some(secs);
                }
            } else if let Some(remain) = item.remaining_seconds {
                let next_remain = remain.saturating_sub(step);
                item.remaining_seconds = Some(next_remain);
                outcome.should_emit_state = true;
                if next_remain == 0 {
                    became_due = true;
                }
            }

            if became_due {
                item.status = RitualStatusV1::Due;
                outcome.should_emit_state = true;
                outcome.should_persist = true;
                outcome.cues.push(RitualCueEventV1 {
                    contract: RITUAL_CUE_CONTRACT_ID,
                    schema_version: RITUAL_SCHEMA_VERSION,
                    kind: RitualCueKindV1::RitualDue,
                    ritual_id: item.id.clone(),
                    title: item.title.clone(),
                    pillar: item.pillar.clone(),
                    guided_duration_sec: item.rules.guided_duration_sec,
                    notifications_enabled: self.preferences.notifications_enabled && item.rules.enabled,
                    is_persistent: item.rules.is_persistent,
                });
            }
        }

        outcome
    }

    /// Conclui um ritual (`check`), adiciona uma unidade (`counter`) ou conclui um ciclo (`timer`).
    ///
    /// # Parâmetros
    /// - `id`: identificador do ritual alvo; retorna erro estável `"ritual_not_found"` caso inexistente.
    /// - `today_date`: data local `"YYYY-MM-DD"` associada ao histórico diário.
    pub fn complete_step(
        &mut self,
        id: &str,
        today_date: &str,
    ) -> Result<Option<RitualCueEventV1>, &'static str> {
        self.ensure_day_rollover(today_date);
        let Some(pos) = self.rituals.iter().position(|item| item.id == id) else {
            return Err("ritual_not_found");
        };

        let (became_completed, cue_info) = {
            let item = &mut self.rituals[pos];
            let was_completed = is_item_complete(item);

            match item.mechanic {
                RitualMechanicV1::Check => {
                    item.current_count = 1;
                    item.daily_target = 1;
                    item.status = RitualStatusV1::CompletedToday;
                }
                RitualMechanicV1::Counter => {
                    item.current_count = item.daily_target.min(item.current_count.saturating_add(1));
                    item.status = if item.current_count >= item.daily_target {
                        RitualStatusV1::CompletedToday
                    } else {
                        RitualStatusV1::Active
                    };
                }
                RitualMechanicV1::Timer => {
                    item.current_count = item.daily_target.min(item.current_count.saturating_add(1));
                    item.snoozed_until_epoch = None;
                    if item.current_count >= item.daily_target {
                        item.status = RitualStatusV1::CompletedToday;
                        item.remaining_seconds = None;
                    } else {
                        item.status = RitualStatusV1::Active;
                        item.remaining_seconds = item.trigger.interval_minutes.map(|mins| mins * 60);
                    }
                }
            }

            let now_completed = is_item_complete(item);
            let cue = if !was_completed && now_completed {
                Some((
                    item.id.clone(),
                    item.title.clone(),
                    item.pillar.clone(),
                    item.rules.is_persistent,
                ))
            } else {
                None
            };
            (!was_completed && now_completed, cue)
        };

        if became_completed {
            self.record_completion_date(id, today_date);
        }

        if let Some((ritual_id, title, pillar, is_persistent)) = cue_info {
            return Ok(Some(RitualCueEventV1 {
                contract: RITUAL_CUE_CONTRACT_ID,
                schema_version: RITUAL_SCHEMA_VERSION,
                kind: RitualCueKindV1::RitualCompleted,
                ritual_id,
                title,
                pillar,
                guided_duration_sec: 0,
                notifications_enabled: self.preferences.notifications_enabled,
                is_persistent,
            }));
        }

        Ok(None)
    }

    /// Incrementa automaticamente o ritual padrão `"focus-blocks"` quando o usuário finaliza um bloco de Foco + Pomodoro.
    pub fn record_focus_block_completion(&mut self, today_date: &str) -> bool {
        if self.rituals.iter().any(|item| item.id == "focus-blocks" && item.mechanic == RitualMechanicV1::Counter) {
            self.complete_step("focus-blocks", today_date).is_ok()
        } else {
            false
        }
    }

    /// Desfaz uma conclusão de `check` ou decrementa uma unidade de `counter`/`timer` sem ficar negativo.
    pub fn undo_step(&mut self, id: &str, today_date: &str) -> Result<(), &'static str> {
        self.ensure_day_rollover(today_date);
        let Some(item) = self.rituals.iter_mut().find(|item| item.id == id) else {
            return Err("ritual_not_found");
        };

        let was_completed = is_item_complete(item);
        if item.mechanic == RitualMechanicV1::Timer && item.current_count > 0 {
            item.remaining_seconds = item.trigger.interval_minutes.map(|mins| mins * 60);
        }
        item.current_count = item.current_count.saturating_sub(1);
        item.snoozed_until_epoch = None;
        item.status = RitualStatusV1::Active;

        if was_completed && !is_item_complete(item) {
            self.remove_completion_date(id, today_date);
        }
        Ok(())
    }

    /// Adia um timer vencido pelos minutos configurados na regra do item ou nas preferências globais.
    pub fn snooze_ritual(&mut self, id: &str, now_epoch: i64, today_date: &str) -> Result<(), &'static str> {
        self.ensure_day_rollover(today_date);
        let Some(item) = self.rituals.iter_mut().find(|item| item.id == id) else {
            return Err("ritual_not_found");
        };
        if item.mechanic != RitualMechanicV1::Timer {
            return Err("ritual_snooze_not_supported");
        }
        let snooze_mins = self.preferences.snooze_minutes.clamp(1, 120);
        let snooze_secs = snooze_mins * 60;
        item.status = RitualStatusV1::Snoozed;
        item.remaining_seconds = Some(snooze_secs);
        item.snoozed_until_epoch = Some(now_epoch.saturating_add(i64::from(snooze_secs)));
        Ok(())
    }

    /// Registra uma pausa consciente explícita zerando o tempo contínuo em atividade no PC.
    pub fn register_pause(&mut self, today_date: &str) -> RitualCueEventV1 {
        self.ensure_day_rollover(today_date);
        self.continuous_work_seconds = 0;
        global_cue(
            RitualCueKindV1::PauseRegistered,
            self.preferences.notifications_enabled,
        )
    }

    /// Cria um novo ritual ou atualiza um existente após validação estrita de limites.
    pub fn upsert_ritual(
        &mut self,
        input: RitualUpsertInputV1,
        today_date: &str,
    ) -> Result<String, &'static str> {
        self.ensure_day_rollover(today_date);
        let title = input.title.trim().to_owned();
        let char_len = title.chars().count();
        if !(2..=RITUAL_MAX_TITLE_CHARS).contains(&char_len) {
            return Err("ritual_invalid_title");
        }

        let icon = sanitize_icon(&input.icon);
        let pillar = input.pillar.trim().to_owned();
        if !self.pillars.iter().any(|p| p.id == pillar) {
            return Err("ritual_invalid_pillar");
        }
        let max_target = if input.mechanic == RitualMechanicV1::Timer {
            24
        } else {
            99
        };
        let daily_target = if input.mechanic == RitualMechanicV1::Check {
            1
        } else if (1..=max_target).contains(&input.daily_target) {
            input.daily_target
        } else {
            return Err("ritual_invalid_target");
        };

        let fixed_times = match input.fixed_time.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            Some(hhmm) if is_valid_hhmm(hhmm) => vec![hhmm.to_owned()],
            Some(_) => return Err("ritual_invalid_fixed_time"),
            None => Vec::new(),
        };

        let interval_minutes = match input.mechanic {
            RitualMechanicV1::Timer if fixed_times.is_empty() => {
                let Some(mins) = input.interval_minutes else {
                    return Err("ritual_invalid_interval");
                };
                if !(1..=1440).contains(&mins) {
                    return Err("ritual_invalid_interval");
                }
                Some(mins)
            }
            RitualMechanicV1::Counter => match input.interval_minutes {
                Some(0) | None => None,
                Some(mins) if (1..=1440).contains(&mins) => Some(mins),
                Some(_) => return Err("ritual_invalid_interval"),
            },
            _ => None,
        };

        if input.guided_duration_sec > 600 {
            return Err("ritual_invalid_guided_duration");
        }

        let rules = RitualRulesV1 {
            enabled: input.enabled,
            pause_on_idle: input.pause_on_idle,
            is_persistent: input.is_persistent,
            guided_duration_sec: input.guided_duration_sec,
            snooze_minutes: self.preferences.snooze_minutes,
        };
        let trigger = RitualTriggerV1 {
            interval_minutes,
            fixed_times: fixed_times.clone(),
            days_of_week: vec![0, 1, 2, 3, 4, 5, 6],
        };

        if let Some(existing_id) = input.id.as_deref().filter(|id| !id.is_empty()) {
            let Some(existing) = self.rituals.iter_mut().find(|r| r.id == existing_id) else {
                return Err("ritual_not_found");
            };
            let reset_runtime = existing.mechanic != input.mechanic;
            existing.title = title;
            existing.icon = icon;
            existing.pillar = pillar;
            existing.mechanic = input.mechanic;
            existing.trigger = trigger;
            existing.rules = rules;
            existing.daily_target = daily_target;

            if reset_runtime {
                existing.current_count = 0;
                existing.status = RitualStatusV1::Active;
                existing.snoozed_until_epoch = None;
                existing.fixed_fired_date = None;
                existing.remaining_seconds = match input.mechanic {
                    RitualMechanicV1::Timer => interval_minutes.map(|mins| mins * 60).or(Some(60)),
                    _ => None,
                };
            } else {
                existing.current_count = existing.current_count.min(daily_target);
                if existing.current_count >= daily_target && input.mechanic != RitualMechanicV1::Timer {
                    existing.status = RitualStatusV1::CompletedToday;
                } else if existing.status == RitualStatusV1::CompletedToday && existing.current_count < daily_target {
                    existing.status = RitualStatusV1::Active;
                }
                if input.mechanic == RitualMechanicV1::Timer && fixed_times.is_empty() {
                    if let Some(mins) = interval_minutes {
                        existing.remaining_seconds = Some(
                            existing
                                .remaining_seconds
                                .unwrap_or(mins * 60)
                                .min(mins * 60),
                        );
                    }
                }
            }
            return Ok(existing.id.clone());
        }

        if self.rituals.len() >= RITUAL_MAX_ITEMS {
            return Err("ritual_limit_reached");
        }

        self.next_sequence = self.next_sequence.saturating_add(1);
        let new_id = format!("ritual-{}", self.next_sequence);
        let remaining_seconds = match input.mechanic {
            RitualMechanicV1::Timer => interval_minutes.map(|mins| mins * 60).or(Some(3600)),
            _ => None,
        };
        self.rituals.push(RitualPersistedItemV1 {
            id: new_id.clone(),
            title,
            icon,
            pillar,
            mechanic: input.mechanic,
            trigger,
            rules,
            status: RitualStatusV1::Active,
            current_count: 0,
            daily_target,
            remaining_seconds,
            snoozed_until_epoch: None,
            fixed_fired_date: None,
        });
        Ok(new_id)
    }

    /// Remove um ritual e limpa seu histórico de conclusões diárias.
    pub fn delete_ritual(&mut self, id: &str) -> Result<(), &'static str> {
        let Some(pos) = self.rituals.iter().position(|item| item.id == id) else {
            return Err("ritual_not_found");
        };
        self.rituals.remove(pos);
        self.completion_dates_by_ritual.remove(id);
        Ok(())
    }

    /// Cadastra um novo pilar personalizado ou atualiza nome/cor/relíquia de um pilar existente.
    ///
    /// # Parâmetros
    /// - `input`: identificador opcional (ao editar), rótulo (`2..=32` chars), cor `#RRGGBB` e chave de relíquia.
    /// # Retorno e falhas
    /// Retorna a definição persistida atualizada ou erro estável (`ritual_invalid_pillar_label`,
    /// `ritual_invalid_pillar_color`, `ritual_duplicate_pillar`, `ritual_pillar_not_found`, `ritual_pillar_limit_reached`).
    pub fn upsert_pillar(
        &mut self,
        input: RitualPillarUpsertInputV1,
    ) -> Result<RitualPillarDefinitionV1, &'static str> {
        let label = input.label.trim().to_owned();
        let char_len = label.chars().count();
        if !(2..=RITUAL_MAX_PILLAR_LABEL_CHARS).contains(&char_len) {
            return Err("ritual_invalid_pillar_label");
        }

        let Some(color) = normalize_hex_color(&input.color) else {
            return Err("ritual_invalid_pillar_color");
        };

        let existing_id = input.id.as_deref().map(str::trim).filter(|id| !id.is_empty());
        let label_lower = label.to_lowercase();
        let duplicate = self.pillars.iter().any(|p| {
            Some(p.id.as_str()) != existing_id && p.label.trim().to_lowercase() == label_lower
        });
        if duplicate {
            return Err("ritual_duplicate_pillar");
        }

        if let Some(target_id) = existing_id {
            let Some(existing) = self.pillars.iter_mut().find(|p| p.id == target_id) else {
                return Err("ritual_pillar_not_found");
            };
            existing.label = label;
            existing.color = color;
            if let Some(raw_relic) = input.relic_key.as_deref() {
                existing.relic_key = sanitize_relic_key(raw_relic, &existing.relic_key);
            }
            return Ok(existing.clone());
        }

        if self.pillars.len() >= RITUAL_MAX_PILLARS {
            return Err("ritual_pillar_limit_reached");
        }

        self.next_sequence = self.next_sequence.saturating_add(1);
        let new_id = format!("pillar-{}", self.next_sequence);
        let relic_key = sanitize_relic_key(input.relic_key.as_deref().unwrap_or("book"), "book");
        let created = RitualPillarDefinitionV1 {
            id: new_id,
            label,
            color,
            relic_key,
            is_builtin: false,
        };
        self.pillars.push(created.clone());
        Ok(created)
    }

    /// Remove um pilar personalizado criado pelo usuário e move seus rituais para o pilar `"personal"`.
    ///
    /// # Parâmetros
    /// - `id`: identificador do pilar personalizado; rejeita pilares modelos padrão com `"ritual_builtin_pillar_protected"`.
    pub fn delete_pillar(&mut self, id: &str) -> Result<(), &'static str> {
        let Some(pos) = self.pillars.iter().position(|p| p.id == id) else {
            return Err("ritual_pillar_not_found");
        };
        if self.pillars[pos].is_builtin {
            return Err("ritual_builtin_pillar_protected");
        }
        self.pillars.remove(pos);
        // Garante que nenhum ritual fique órfão após excluir um pilar personalizado.
        for item in &mut self.rituals {
            if item.pillar == id {
                item.pillar = RitualPillarV1::Personal.as_str().to_owned();
            }
        }
        Ok(())
    }

    /// Valida e salva preferências globais do módulo (`notifications`, `pause_on_idle`, `snooze`, `week_start`, `continuous_limit`).
    pub fn set_preferences(
        &mut self,
        preferences: RitualPreferencesV1,
    ) -> Result<(), &'static str> {
        if !(1..=120).contains(&preferences.snooze_minutes) {
            return Err("ritual_invalid_snooze_minutes");
        }
        if !(15..=240).contains(&preferences.continuous_limit_minutes) {
            return Err("ritual_invalid_continuous_limit");
        }
        self.preferences = preferences;
        for item in &mut self.rituals {
            item.rules.snooze_minutes = self.preferences.snooze_minutes;
        }
        Ok(())
    }

    /// Detecta mudança de dia civil (`YYYY-MM-DD`) e reinicia apenas contadores e estados diários.
    fn ensure_day_rollover(&mut self, today_date: &str) -> bool {
        if self.last_reset_date == today_date {
            return false;
        }
        self.last_reset_date = today_date.to_owned();
        self.continuous_work_seconds = 0;

        for item in &mut self.rituals {
            item.current_count = 0;
            item.snoozed_until_epoch = None;
            item.fixed_fired_date = None;
            item.status = if self.os_idle && item.rules.pause_on_idle && item.mechanic == RitualMechanicV1::Timer {
                RitualStatusV1::IdlePaused
            } else {
                RitualStatusV1::Active
            };
            if item.mechanic == RitualMechanicV1::Timer {
                item.remaining_seconds = item.trigger.interval_minutes.map(|mins| mins * 60);
            }
        }
        true
    }

    fn record_completion_date(&mut self, ritual_id: &str, today_date: &str) {
        let list = self
            .completion_dates_by_ritual
            .entry(ritual_id.to_owned())
            .or_default();
        if !list.iter().any(|d| d == today_date) {
            list.push(today_date.to_owned());
            list.sort();
            if list.len() > MAX_HISTORY_DAYS_STORED {
                let excess = list.len() - MAX_HISTORY_DAYS_STORED;
                list.drain(0..excess);
            }
        }

        let daily_total = self
            .daily_counts_by_date
            .entry(today_date.to_owned())
            .or_insert(0);
        *daily_total = daily_total.saturating_add(1);
        prune_old_daily_counts(&mut self.daily_counts_by_date);
    }

    fn remove_completion_date(&mut self, ritual_id: &str, today_date: &str) {
        if let Some(list) = self.completion_dates_by_ritual.get_mut(ritual_id) {
            if let Some(pos) = list.iter().position(|d| d == today_date) {
                list.remove(pos);
            }
        }
        if let Some(count) = self.daily_counts_by_date.get_mut(today_date) {
            *count = count.saturating_sub(1);
            if *count == 0 {
                self.daily_counts_by_date.remove(today_date);
            }
        }
    }
}

/// Remove entradas mais antigas que `MAX_HISTORY_DAYS_STORED` do mapa de contagens diárias.
fn prune_old_daily_counts(map: &mut BTreeMap<String, u32>) {
    while map.len() > MAX_HISTORY_DAYS_STORED {
        let Some(first_key) = map.keys().next().cloned() else {
            break;
        };
        map.remove(&first_key);
    }
}

/// Calcula se o ritual cumpriu a meta diária atual.
fn is_item_complete(item: &RitualPersistedItemV1) -> bool {
    if item.mechanic == RitualMechanicV1::Check {
        item.status == RitualStatusV1::CompletedToday || item.current_count >= 1
    } else {
        item.current_count >= item.daily_target
    }
}

/// Garante limites consistentes ao carregar dados possivelmente editados externamente.
fn sanitize_persisted_item(
    mut item: RitualPersistedItemV1,
    pillars: &[RitualPillarDefinitionV1],
) -> RitualPersistedItemV1 {
    item.title = item.title.trim().chars().take(RITUAL_MAX_TITLE_CHARS).collect();
    if item.title.chars().count() < 2 {
        item.title = "Ritual".to_owned();
    }
    item.icon = sanitize_icon(&item.icon);
    let trimmed_pillar = item.pillar.trim();
    item.pillar = if pillars.iter().any(|p| p.id == trimmed_pillar) {
        trimmed_pillar.to_owned()
    } else {
        RitualPillarV1::Personal.as_str().to_owned()
    };
    item.daily_target = item.daily_target.clamp(1, 99);
    item.current_count = item.current_count.min(item.daily_target);
    item.rules.guided_duration_sec = item.rules.guided_duration_sec.min(600);
    item.rules.snooze_minutes = item.rules.snooze_minutes.clamp(1, 120);
    if item.status == RitualStatusV1::IdlePaused {
        item.status = RitualStatusV1::Active;
    }
    item
}

/// Garante que todos os pilares modelo padrão existam e saneia pilares personalizados carregados do JSON.
fn sanitize_pillars(persisted: Vec<RitualPillarDefinitionV1>) -> Vec<RitualPillarDefinitionV1> {
    let builtins = default_builtin_pillars();
    if persisted.is_empty() {
        return builtins;
    }

    let mut result = Vec::with_capacity(builtins.len().max(persisted.len()).min(RITUAL_MAX_PILLARS));
    let mut seen_ids = BTreeSet::new();

    // Preserva primeiro eventuais personalizações salvas sobre os cinco pilares modelo padrão.
    for def_builtin in &builtins {
        let saved = persisted.iter().find(|p| p.id == def_builtin.id);
        let merged = match saved {
            Some(entry) => {
                let label: String = entry.label.trim().chars().take(RITUAL_MAX_PILLAR_LABEL_CHARS).collect();
                RitualPillarDefinitionV1 {
                    id: def_builtin.id.clone(),
                    label: if label.chars().count() >= 2 { label } else { def_builtin.label.clone() },
                    color: normalize_hex_color(&entry.color).unwrap_or_else(|| def_builtin.color.clone()),
                    relic_key: sanitize_relic_key(&entry.relic_key, &def_builtin.relic_key),
                    is_builtin: true,
                }
            }
            None => def_builtin.clone(),
        };
        seen_ids.insert(merged.id.clone());
        result.push(merged);
    }

    // Adiciona pilares personalizados válidos sem ultrapassar o limite fechado de armazenamento.
    for entry in persisted {
        if result.len() >= RITUAL_MAX_PILLARS {
            break;
        }
        let id = entry.id.trim().to_owned();
        if id.is_empty() || seen_ids.contains(&id) {
            continue;
        }
        let label: String = entry.label.trim().chars().take(RITUAL_MAX_PILLAR_LABEL_CHARS).collect();
        if label.chars().count() < 2 {
            continue;
        }
        let Some(color) = normalize_hex_color(&entry.color) else {
            continue;
        };
        seen_ids.insert(id.clone());
        result.push(RitualPillarDefinitionV1 {
            id,
            label,
            color,
            relic_key: sanitize_relic_key(&entry.relic_key, "book"),
            is_builtin: false,
        });
    }

    result
}

/// Normaliza cores hexadecimais `#RRGGBB` para minúsculas rejeitando valores fora do formato estrito.
fn normalize_hex_color(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.len() != 7 || !trimmed.starts_with('#') {
        return None;
    }
    if !trimmed[1..].bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    Some(trimmed.to_ascii_lowercase())
}

/// Garante chave fechada de relíquia Dark Fantasy para exibição segura no ícone do pilar.
fn sanitize_relic_key(raw: &str, fallback: &str) -> String {
    let trimmed = raw.trim();
    if let Some(found) = ALLOWED_RELIC_KEYS.iter().find(|k| **k == trimmed) {
        return (*found).to_owned();
    }
    fallback.to_owned()
}

/// Retorna os cinco pilares modelo iniciais do módulo Ritual Diário.
fn default_builtin_pillars() -> Vec<RitualPillarDefinitionV1> {
    vec![
        RitualPillarDefinitionV1 {
            id: RitualPillarV1::Health.as_str().to_owned(),
            label: "Saúde".to_owned(),
            color: "#f19a72".to_owned(),
            relic_key: "pill".to_owned(),
            is_builtin: true,
        },
        RitualPillarDefinitionV1 {
            id: RitualPillarV1::Focus.as_str().to_owned(),
            label: "Foco".to_owned(),
            color: "#b29aff".to_owned(),
            relic_key: "coffee".to_owned(),
            is_builtin: true,
        },
        RitualPillarDefinitionV1 {
            id: RitualPillarV1::Dev.as_str().to_owned(),
            label: "Desenvolvimento".to_owned(),
            color: "#69adff".to_owned(),
            relic_key: "code".to_owned(),
            is_builtin: true,
        },
        RitualPillarDefinitionV1 {
            id: RitualPillarV1::Quality.as_str().to_owned(),
            label: "Qualidade".to_owned(),
            color: "#58d6a0".to_owned(),
            relic_key: "check".to_owned(),
            is_builtin: true,
        },
        RitualPillarDefinitionV1 {
            id: RitualPillarV1::Personal.as_str().to_owned(),
            label: "Pessoal".to_owned(),
            color: "#e88ab5".to_owned(),
            relic_key: "book".to_owned(),
            is_builtin: true,
        },
    ]
}

fn sanitize_preferences(mut prefs: RitualPreferencesV1) -> RitualPreferencesV1 {
    prefs.snooze_minutes = prefs.snooze_minutes.clamp(1, 120);
    prefs.continuous_limit_minutes = prefs.continuous_limit_minutes.clamp(15, 240);
    prefs
}

fn sanitize_icon(raw: &str) -> String {
    let trimmed = raw.trim();
    if let Some(found) = ALLOWED_ICONS.iter().find(|allowed| **allowed == trimmed) {
        return (*found).to_owned();
    }
    "✓".to_owned()
}

fn is_valid_hhmm(raw: &str) -> bool {
    let mut parts = raw.split(':');
    let Some(h) = parts.next().and_then(|v| v.parse::<u32>().ok()) else {
        return false;
    };
    let Some(m) = parts.next().and_then(|v| v.parse::<u32>().ok()) else {
        return false;
    };
    parts.next().is_none() && h <= 23 && m <= 59 && raw.len() == 5
}

fn parse_hhmm_minutes(raw: &str) -> Option<u32> {
    if !is_valid_hhmm(raw) {
        return None;
    }
    let mut parts = raw.split(':');
    let h: u32 = parts.next()?.parse().ok()?;
    let m: u32 = parts.next()?.parse().ok()?;
    Some(h * 60 + m)
}

fn seconds_until_next_fixed_time(now_hhmm: &str, fixed_times: &[String]) -> Option<u32> {
    let now_mins = parse_hhmm_minutes(now_hhmm)?;
    let mut best_secs: Option<u32> = None;
    for target in fixed_times {
        let Some(target_mins) = parse_hhmm_minutes(target) else {
            continue;
        };
        let diff_mins = if target_mins >= now_mins {
            target_mins - now_mins
        } else {
            (24 * 60 - now_mins) + target_mins
        };
        let secs = diff_mins * 60;
        best_secs = Some(best_secs.map_or(secs, |cur| cur.min(secs)));
    }
    best_secs
}

fn describe_ritual_detail(item: &RitualPersistedItemV1) -> String {
    match item.mechanic {
        RitualMechanicV1::Check => match item.trigger.fixed_times.first() {
            Some(hhmm) => format!("Uma vez por dia · lembrete {hhmm}"),
            None => "Uma vez por dia".to_owned(),
        },
        RitualMechanicV1::Counter => match item.trigger.interval_minutes {
            Some(mins) => format!("Meta de {} · lembrar a cada {mins} min", item.daily_target),
            None => format!("Meta diária de {}", item.daily_target),
        },
        RitualMechanicV1::Timer => {
            let suffix = if item.rules.guided_duration_sec > 0 {
                format!(" · guia de {} s", item.rules.guided_duration_sec)
            } else if item.rules.pause_on_idle {
                " · pausa se ausente".to_owned()
            } else {
                String::new()
            };
            if let Some(hhmm) = item.trigger.fixed_times.first() {
                format!("Horário fixo {hhmm}{suffix}")
            } else {
                format!(
                    "A cada {} min{suffix}",
                    item.trigger.interval_minutes.unwrap_or(30)
                )
            }
        }
    }
}

/// Retorna `(serial_inicio_da_semana, indice_de_hoje_0_a_6)` alinhado a Segunda ou Domingo.
fn current_week_window(today_serial: i64, week_start: RitualWeekStartV1) -> (i64, u8) {
    // Em Howard Hinnant, `(serial + 4).rem_euclid(7)` dá 0 = Domingo, 1 = Segunda .. 6 = Sábado.
    let sunday_based = (today_serial + 4).rem_euclid(7);
    let offset_from_start = match week_start {
        RitualWeekStartV1::Sunday => sunday_based,
        RitualWeekStartV1::Monday => (sunday_based + 6).rem_euclid(7),
    };
    (today_serial - offset_from_start, offset_from_start as u8)
}

fn compute_ritual_streak(dates: &[String], today_serial: i64) -> u32 {
    let mut serials: BTreeSet<i64> = BTreeSet::new();
    for d in dates {
        if let Some(serial) = parse_date_serial(d) {
            serials.insert(serial);
        }
    }
    let Some(&last) = serials.iter().next_back() else {
        return 0;
    };
    if last < today_serial - 1 {
        return 0;
    }
    let mut streak = 0u32;
    let mut cursor = last;
    // Conta dias consecutivos regressivamente até a primeira lacuna.
    while serials.contains(&cursor) {
        streak = streak.saturating_add(1);
        cursor -= 1;
    }
    streak
}

fn compute_ritual_week_flags(dates: &[String], week_start_serial: i64) -> [bool; 7] {
    let mut flags = [false; 7];
    let serials: BTreeSet<i64> = dates.iter().filter_map(|d| parse_date_serial(d)).collect();
    for (idx, flag) in flags.iter_mut().enumerate() {
        *flag = serials.contains(&(week_start_serial + idx as i64));
    }
    flags
}

fn build_week_chart(
    daily_counts: &BTreeMap<String, u32>,
    week_start_serial: i64,
    today_serial: i64,
    reference_total: u32,
) -> Vec<RitualDayBucketV1> {
    let mut by_serial: BTreeMap<i64, u32> = BTreeMap::new();
    for (date, count) in daily_counts {
        if let Some(serial) = parse_date_serial(date) {
            by_serial.insert(serial, *count);
        }
    }
    let mut out = Vec::with_capacity(7);
    for idx in 0..7 {
        let serial = week_start_serial + idx as i64;
        out.push(RitualDayBucketV1 {
            label: weekday_short_pt(serial).to_owned(),
            completed_count: *by_serial.get(&serial).unwrap_or(&0),
            total_count: reference_total,
            is_today: serial == today_serial,
        });
    }
    out
}

fn build_heatmap_84(
    daily_counts: &BTreeMap<String, u32>,
    today_serial: i64,
    total_active: u32,
) -> Vec<RitualHeatmapCellV1> {
    let mut by_serial: BTreeMap<i64, u32> = BTreeMap::new();
    for (date, count) in daily_counts {
        if let Some(serial) = parse_date_serial(date) {
            by_serial.insert(serial, *count);
        }
    }
    let denom = total_active.max(4) as f32;
    let mut cells = Vec::with_capacity(HEATMAP_DAYS);
    for offset in (0..HEATMAP_DAYS).rev() {
        let serial = today_serial - offset as i64;
        let (y, m, d) = civil_from_days(serial);
        let count = *by_serial.get(&serial).unwrap_or(&0);
        let level = if count == 0 {
            0
        } else {
            let ratio = count as f32 / denom;
            if ratio >= 0.85 {
                4
            } else if ratio >= 0.55 {
                3
            } else if ratio >= 0.25 {
                2
            } else {
                1
            }
        };
        cells.push(RitualHeatmapCellV1 {
            date: format!("{y:04}-{m:02}-{d:02}"),
            count,
            level,
        });
    }
    cells
}

fn build_next_reminders(rituals: &[RitualPersistedItemV1]) -> Vec<RitualNextReminderV1> {
    let mut list: Vec<RitualNextReminderV1> = rituals
        .iter()
        .filter(|item| {
            item.rules.enabled
                && !is_item_complete(item)
                && (item.mechanic == RitualMechanicV1::Timer || item.trigger.interval_minutes.is_some())
        })
        .map(|item| RitualNextReminderV1 {
            ritual_id: item.id.clone(),
            title: item.title.clone(),
            pillar: item.pillar.clone(),
            status: item.status,
            remaining_seconds: if item.status == RitualStatusV1::Due {
                Some(0)
            } else {
                item.remaining_seconds
            },
            due_now: item.status == RitualStatusV1::Due,
        })
        .collect();

    list.sort_by_key(|entry| {
        if entry.due_now {
            0
        } else {
            entry.remaining_seconds.unwrap_or(u32::MAX)
        }
    });
    list.truncate(3);
    list
}

fn global_cue(kind: RitualCueKindV1, notifications_enabled: bool) -> RitualCueEventV1 {
    RitualCueEventV1 {
        contract: RITUAL_CUE_CONTRACT_ID,
        schema_version: RITUAL_SCHEMA_VERSION,
        kind,
        ritual_id: String::new(),
        title: String::new(),
        pillar: RitualPillarV1::Health.as_str().to_owned(),
        guided_duration_sec: 0,
        notifications_enabled,
        is_persistent: false,
    }
}

/// Semeia o conjunto inicial fiel à prévia unificada aprovada na primeira inicialização.
fn default_starter_rituals() -> Vec<RitualPersistedItemV1> {
    vec![
        starter("water", "Beber água", "💧", RitualPillarV1::Health, RitualMechanicV1::Counter, 6, Some(90), None, 0, true, true),
        starter("eyes", "Descansar os olhos (20-20-20)", "👁️", RitualPillarV1::Health, RitualMechanicV1::Timer, 4, Some(20), None, 20, true, true),
        starter("posture", "Ajustar postura", "🧍", RitualPillarV1::Health, RitualMechanicV1::Timer, 4, Some(45), None, 0, true, true),
        starter("gym", "Movimentar o corpo", "🏋️", RitualPillarV1::Health, RitualMechanicV1::Check, 1, None, Some("18:00"), 0, true, false),
        starter("focus-blocks", "Concluir blocos de foco", "☕", RitualPillarV1::Focus, RitualMechanicV1::Counter, 2, None, None, 0, true, true),
        starter("breathe", "Respirar por alguns minutos", "🌿", RitualPillarV1::Focus, RitualMechanicV1::Timer, 1, None, Some("14:00"), 60, true, false),
        starter("priorities", "Definir prioridades do dia", "☑️", RitualPillarV1::Dev, RitualMechanicV1::Check, 1, None, Some("09:00"), 0, true, false),
        starter("commit", "Fazer um commit com mensagem clara", "⌘", RitualPillarV1::Dev, RitualMechanicV1::Check, 1, None, None, 0, true, false),
        starter("tests", "Executar testes antes de integrar", "✓", RitualPillarV1::Quality, RitualMechanicV1::Check, 1, None, Some("16:00"), 0, true, false),
        starter("review", "Revisar uma alteração com atenção", "🔎", RitualPillarV1::Quality, RitualMechanicV1::Check, 1, None, None, 0, true, false),
        starter("read", "Ler algumas páginas", "📖", RitualPillarV1::Personal, RitualMechanicV1::Counter, 20, None, None, 0, true, false),
        starter("journal", "Registrar uma ideia no diário", "✍️", RitualPillarV1::Personal, RitualMechanicV1::Check, 1, None, Some("21:00"), 0, true, false),
    ]
}

#[allow(clippy::too_many_arguments)]
fn starter(
    id: &str,
    title: &str,
    icon: &str,
    pillar: RitualPillarV1,
    mechanic: RitualMechanicV1,
    daily_target: u32,
    interval_minutes: Option<u32>,
    fixed_time: Option<&str>,
    guided_duration_sec: u32,
    enabled: bool,
    pause_on_idle: bool,
) -> RitualPersistedItemV1 {
    let remaining_seconds = match mechanic {
        RitualMechanicV1::Timer => interval_minutes.map(|mins| mins * 60),
        _ => None,
    };
    RitualPersistedItemV1 {
        id: id.to_owned(),
        title: title.to_owned(),
        icon: icon.to_owned(),
        pillar: pillar.as_str().to_owned(),
        mechanic,
        trigger: RitualTriggerV1 {
            interval_minutes,
            fixed_times: fixed_time.map(|v| vec![v.to_owned()]).unwrap_or_default(),
            days_of_week: vec![0, 1, 2, 3, 4, 5, 6],
        },
        rules: RitualRulesV1 {
            enabled,
            pause_on_idle,
            is_persistent: false,
            guided_duration_sec,
            snooze_minutes: 10,
        },
        status: RitualStatusV1::Active,
        current_count: 0,
        daily_target,
        remaining_seconds,
        snoozed_until_epoch: None,
        fixed_fired_date: None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn check_counter_and_timer_complete_and_update_streak_across_days() {
        let mut engine = RitualEngine::from_persisted(None, "2026-11-16");
        engine.complete_step("priorities", "2026-11-16").unwrap();
        let snap1 = engine.snapshot("2026-11-16");
        let prio1 = snap1.rituals.iter().find(|r| r.id == "priorities").unwrap();
        assert_eq!(prio1.state.status, RitualStatusV1::CompletedToday);
        assert_eq!(prio1.state.streak_days, 1);

        // Virada de dia zera contagens do dia seguinte mantendo sequência se concluir novamente.
        let tick_day2 = engine.tick(1, false, 1000, "2026-11-17", "09:00");
        assert!(tick_day2.should_persist);
        engine.complete_step("priorities", "2026-11-17").unwrap();
        let snap2 = engine.snapshot("2026-11-17");
        let prio2 = snap2.rituals.iter().find(|r| r.id == "priorities").unwrap();
        assert_eq!(prio2.state.streak_days, 2);
        assert_eq!(snap2.week_chart.iter().find(|b| b.is_today).unwrap().completed_count, 1);
    }

    #[test]
    fn os_idle_pauses_timers_and_resets_continuous_work() {
        let mut engine = RitualEngine::from_persisted(None, "2026-11-17");
        engine.tick(30, false, 1000, "2026-11-17", "10:00");
        assert_eq!(engine.snapshot("2026-11-17").telemetry.continuous_work_seconds, 30);

        let idle_outcome = engine.tick(5, true, 1005, "2026-11-17", "10:01");
        assert!(idle_outcome.cues.iter().any(|c| c.kind == RitualCueKindV1::IdlePaused));
        let snap_idle = engine.snapshot("2026-11-17");
        assert!(snap_idle.telemetry.is_idle);
        assert_eq!(snap_idle.telemetry.continuous_work_seconds, 0);
        let eyes = snap_idle.rituals.iter().find(|r| r.id == "eyes").unwrap();
        assert_eq!(eyes.state.status, RitualStatusV1::IdlePaused);

        let resume_outcome = engine.tick(2, false, 1010, "2026-11-17", "10:06");
        assert!(resume_outcome.cues.iter().any(|c| c.kind == RitualCueKindV1::IdleResumed));
        assert_eq!(
            engine.snapshot("2026-11-17").rituals.iter().find(|r| r.id == "eyes").unwrap().state.status,
            RitualStatusV1::Active
        );
    }

    #[test]
    fn timer_due_emits_cue_supports_snooze_and_restarts_cycle() {
        let mut engine = RitualEngine::from_persisted(None, "2026-11-17");
        // Avança 20 minutos em passos válidos de 60s para disparar Descansar os olhos (20m).
        let mut due_seen = false;
        for step in 0..20 {
            let outcome = engine.tick(60, false, 1000 + step * 60, "2026-11-17", "10:15");
            if outcome.cues.iter().any(|c| c.kind == RitualCueKindV1::RitualDue && c.ritual_id == "eyes") {
                due_seen = true;
            }
        }
        assert!(due_seen);
        assert_eq!(engine.snapshot("2026-11-17").telemetry.active_due_ritual_id.as_deref(), Some("eyes"));

        engine.snooze_ritual("eyes", 2200, "2026-11-17").unwrap();
        let eyes_snoozed = engine.snapshot("2026-11-17");
        assert_eq!(
            eyes_snoozed.rituals.iter().find(|r| r.id == "eyes").unwrap().state.status,
            RitualStatusV1::Snoozed
        );

        engine.complete_step("eyes", "2026-11-17").unwrap();
        let eyes_after = engine.snapshot("2026-11-17");
        let item = eyes_after.rituals.iter().find(|r| r.id == "eyes").unwrap();
        assert_eq!(item.state.current_count, 1);
        assert_eq!(item.state.status, RitualStatusV1::Active);
        assert_eq!(item.state.remaining_seconds, Some(20 * 60));
    }

    #[test]
    fn upsert_and_delete_validate_inputs_strictly() {
        let mut engine = RitualEngine::from_persisted(None, "2026-11-17");
        let bad = engine.upsert_ritual(
            RitualUpsertInputV1 {
                id: None,
                title: "A".to_owned(),
                icon: "💧".to_owned(),
                pillar: RitualPillarV1::Health.as_str().to_owned(),
                mechanic: RitualMechanicV1::Check,
                daily_target: 1,
                interval_minutes: None,
                fixed_time: None,
                guided_duration_sec: 0,
                enabled: true,
                pause_on_idle: false,
                is_persistent: false,
            },
            "2026-11-17",
        );
        assert_eq!(bad, Err("ritual_invalid_title"));

        let created_id = engine
            .upsert_ritual(
                RitualUpsertInputV1 {
                    id: None,
                    title: "Alongar punhos".to_owned(),
                    icon: "🧍".to_owned(),
                    pillar: RitualPillarV1::Health.as_str().to_owned(),
                    mechanic: RitualMechanicV1::Timer,
                    daily_target: 3,
                    interval_minutes: Some(30),
                    fixed_time: None,
                    guided_duration_sec: 15,
                    enabled: true,
                    pause_on_idle: true,
                    is_persistent: false,
                },
                "2026-11-17",
            )
            .unwrap();
        assert!(engine.snapshot("2026-11-17").rituals.iter().any(|r| r.id == created_id));
        engine.delete_ritual(&created_id).unwrap();
        assert!(!engine.snapshot("2026-11-17").rituals.iter().any(|r| r.id == created_id));
    }

    #[test]
    fn custom_pillars_validate_color_persist_and_reassign_on_delete() {
        let mut engine = RitualEngine::from_persisted(None, "2026-11-18");
        assert_eq!(engine.snapshot("2026-11-18").pillars.len(), 5);

        let bad_color = engine.upsert_pillar(RitualPillarUpsertInputV1 {
            id: None,
            label: "Estudos".to_owned(),
            color: "azul".to_owned(),
            relic_key: None,
        });
        assert_eq!(bad_color, Err("ritual_invalid_pillar_color"));

        let created = engine
            .upsert_pillar(RitualPillarUpsertInputV1 {
                id: None,
                label: "Estudos".to_owned(),
                color: "#D8A852".to_owned(),
                relic_key: Some("book".to_owned()),
            })
            .unwrap();
        assert_eq!(created.color, "#d8a852");
        assert!(!created.is_builtin);

        let ritual_id = engine
            .upsert_ritual(
                RitualUpsertInputV1 {
                    id: None,
                    title: "Ler documentação Rust".to_owned(),
                    icon: "📖".to_owned(),
                    pillar: created.id.clone(),
                    mechanic: RitualMechanicV1::Check,
                    daily_target: 1,
                    interval_minutes: None,
                    fixed_time: None,
                    guided_duration_sec: 0,
                    enabled: true,
                    pause_on_idle: false,
                    is_persistent: false,
                },
                "2026-11-18",
            )
            .unwrap();

        let restored = RitualEngine::from_persisted(Some(engine.to_persisted()), "2026-11-18");
        let snap = restored.snapshot("2026-11-18");
        assert!(snap.pillars.iter().any(|p| p.id == created.id && p.color == "#d8a852"));
        assert_eq!(
            snap.rituals.iter().find(|r| r.id == ritual_id).unwrap().pillar,
            created.id
        );

        let mut engine_del = restored;
        assert_eq!(engine_del.delete_pillar("health"), Err("ritual_builtin_pillar_protected"));
        engine_del.delete_pillar(&created.id).unwrap();
        assert_eq!(
            engine_del.snapshot("2026-11-18").rituals.iter().find(|r| r.id == ritual_id).unwrap().pillar,
            "personal"
        );
    }
}
