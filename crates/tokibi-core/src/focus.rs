use tokibi_contracts::focus::{
    FocusCueEventV1, FocusCueKindV1, FocusHistoryBucketV1, FocusHistoryRangeV1,
    FocusPersistedDataV1, FocusPhaseV1, FocusPreferencesV1, FocusSessionOutcomeV1,
    FocusSessionRecordV1, FocusStateV1, FocusStreakStatsV1, FOCUS_CONTRACT_ID,
    FOCUS_MAX_INTENTION_CHARS, FOCUS_SCHEMA_VERSION,
};

/// Duração padrão inicial para um bloco de foco em minutos.
pub const DEFAULT_FOCUS_MINUTES: u32 = 25;
/// Limite mínimo aceito para blocos de foco em minutos.
pub const MIN_FOCUS_MINUTES: u32 = 1;
/// Limite máximo aceito para blocos de foco em minutos (3 horas).
pub const MAX_FOCUS_MINUTES: u32 = 180;
/// Duração padrão da pausa curta em minutos.
pub const DEFAULT_SHORT_BREAK_MINUTES: u32 = 5;
/// Duração padrão da pausa longa após o 4º bloco do ciclo em minutos.
pub const DEFAULT_LONG_BREAK_MINUTES: u32 = 15;
/// Limite mínimo aceito para durações de pausa em minutos.
pub const MIN_BREAK_MINUTES: u32 = 1;
/// Limite máximo aceito para durações de pausa em minutos.
pub const MAX_BREAK_MINUTES: u32 = 15;
/// Tempo mínimo de uma pausa manual única em segundos antes de contar uma interrupção.
pub const LONG_PAUSE_PENALTY_SECONDS: i64 = 60;
/// Quantidade máxima de sessões mantidas no histórico persistido em disco.
pub const MAX_HISTORY_RECORDS: usize = 500;
/// Meta diária mínima permitida nas preferências em minutos.
pub const MIN_DAILY_GOAL_MINUTES: u32 = 15;
/// Meta diária máxima permitida nas preferências em minutos.
pub const MAX_DAILY_GOAL_MINUTES: u32 = 720;

/// Resultado de um passo de atualização do cronômetro pelo loop de segundo em segundo.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FocusTickOutcome {
    /// `true` quando segundos restantes ou fase mudaram em relação ao último estado emitido.
    pub changed: bool,
    /// Indica que uma sessão ou pausa acabou de terminar e requer emissão de aviso visual/sonoro.
    pub cue: Option<FocusCueEventV1>,
    /// Indica que o histórico ou ciclo mudou e deve ser gravado em disco pelo backend.
    pub should_persist: bool,
}

/// Motor puro e determinístico do módulo Foco + Pomodoro (sem dependência de Tauri ou APIs de SO).
#[derive(Debug, Clone)]
pub struct FocusEngine {
    /// Fase atual da máquina de estados.
    phase: FocusPhaseV1,
    /// Verdadeiro quando o relógio está decrementando ativamente durante `Focusing` ou pausa em curso.
    timer_running: bool,
    /// Blocos concluídos no ciclo atual de 4 (`0..=4`).
    cycle_completed: u8,
    /// Texto da intenção configurada para o bloco.
    intention: String,
    /// Duração configurada para blocos de foco em minutos (`1..=180`).
    focus_minutes: u32,
    /// Duração configurada para a pausa atual/próxima em minutos (`1..=15`).
    break_minutes: u32,
    /// Total de segundos planejados do bloco ou descanso corrente.
    total_seconds: u32,
    /// Segundos restantes exibidos no contador.
    remaining_seconds: u32,
    /// Instante UNIX (segundos) em que a etapa ativa começou.
    active_started_epoch: i64,
    /// Instante UNIX alvo (segundos) em que o contador ativo chega a zero.
    deadline_epoch: Option<i64>,
    /// Instante UNIX em que a pausa manual mais recente iniciou.
    pause_started_epoch: Option<i64>,
    /// Número de pausas manuais acionadas dentro do bloco atual.
    pause_count: u32,
    /// Total de interrupções contabilizadas no bloco atual.
    current_interruptions: u32,
    /// Contador monotônico local para gerar IDs estáveis dentro da mesma sessão.
    record_sequence: u64,
    /// Preferências ativas do usuário.
    preferences: FocusPreferencesV1,
    /// Histórico recente limitado a `MAX_HISTORY_RECORDS`.
    history: Vec<FocusSessionRecordV1>,
    /// Estatísticas calculadas de dias consecutivos.
    streak: FocusStreakStatsV1,
}

impl FocusEngine {
    /// Leitura leve do relógio para superfícies que não exibem o histórico. Usa segundos UNIX.
    pub fn clock(&self, now_epoch: i64) -> (FocusPhaseV1, u32, u32, Option<i64>) {
        let left = self.deadline_epoch.map_or(self.remaining_seconds, |deadline| {
            deadline.saturating_sub(now_epoch).clamp(0, i64::from(self.total_seconds)) as u32
        });
        (self.phase, left, self.total_seconds, self.deadline_epoch)
    }

    /// Prepara o intervalo do plano do Painel. `minutes` já foi validado pelo plano.
    pub(crate) fn prepare_panel_break(&mut self, minutes: u32, long: bool, now_epoch: i64) {
        self.phase = if long { FocusPhaseV1::LongBreak } else { FocusPhaseV1::ShortBreak };
        self.break_minutes = minutes;
        self.total_seconds = minutes * 60;
        self.remaining_seconds = self.total_seconds;
        self.timer_running = false;
        self.deadline_epoch = None;
        let _ = self.start_break(now_epoch);
    }

    /// Suspende um intervalo em `now_epoch`, preservando seu tipo e seu saldo.
    pub(crate) fn pause_panel_break(&mut self, now_epoch: i64) -> Result<(), &'static str> {
        if !matches!(self.phase, FocusPhaseV1::ShortBreak | FocusPhaseV1::LongBreak) || !self.timer_running {
            return Err("focus_invalid_phase_transition");
        }
        self.refresh_remaining_from_deadline(now_epoch);
        self.timer_running = false;
        self.deadline_epoch = None;
        Ok(())
    }

    /// Inicializa o motor a partir dos dados persistidos validados e recalcula a ofensiva na data local.
    ///
    /// # Parâmetros
    /// - `persisted`: estado restaurado do armazenamento local (ou padrão na primeira abertura).
    /// - `today_date`: data local atual no formato `"YYYY-MM-DD"` usada para validar se a ofensiva continua ativa.
    ///
    /// # Retorno
    /// Instância pronta na fase `Ready` com preferências e durações sanitizadas.
    pub fn from_persisted(mut persisted: FocusPersistedDataV1, today_date: &str) -> Self {
        let focus_minutes = persisted
            .focus_minutes
            .clamp(MIN_FOCUS_MINUTES, MAX_FOCUS_MINUTES);
        persisted.preferences.daily_goal_minutes = persisted
            .preferences
            .daily_goal_minutes
            .clamp(MIN_DAILY_GOAL_MINUTES, MAX_DAILY_GOAL_MINUTES);
        persisted.history.truncate(MAX_HISTORY_RECORDS);
        let cycle_completed = persisted.cycle_completed.min(3);
        let streak = recompute_streak(&persisted.history, today_date);
        let next_break = if cycle_completed == 3 {
            DEFAULT_LONG_BREAK_MINUTES
        } else {
            DEFAULT_SHORT_BREAK_MINUTES
        };

        Self {
            phase: FocusPhaseV1::Ready,
            timer_running: false,
            cycle_completed,
            intention: sanitize_intention_draft(&persisted.intention),
            focus_minutes,
            break_minutes: next_break,
            total_seconds: focus_minutes * 60,
            remaining_seconds: focus_minutes * 60,
            active_started_epoch: 0,
            deadline_epoch: None,
            pause_started_epoch: None,
            pause_count: 0,
            current_interruptions: 0,
            record_sequence: 1,
            preferences: persisted.preferences,
            history: persisted.history,
            streak,
        }
    }

    /// Gera o retrato serializável para persistência segura em disco.
    ///
    /// # Retorno
    /// Estrutura v1 com preferências, histórico truncado e ciclo sanitizado.
    pub fn to_persisted(&self) -> FocusPersistedDataV1 {
        FocusPersistedDataV1 {
            schema_version: 1,
            focus_minutes: self.focus_minutes,
            intention: self.intention.clone(),
            cycle_completed: self.cycle_completed,
            preferences: self.preferences.clone(),
            history: self.history.clone(),
            streak: self.streak.clone(),
        }
    }

    /// Monta o snapshot imutável do estado atual para moldura, Top Notch e Notch da taskbar.
    ///
    /// # Parâmetros
    /// - `today_date`: data local corrente (`"YYYY-MM-DD"`) usada para filtrar sessões de hoje e validar a ofensiva.
    ///
    /// # Retorno
    /// Contrato `FocusStateV1` pronto para serialização JSON.
    pub fn snapshot(&self, today_date: &str) -> FocusStateV1 {
        let elapsed = self.total_seconds.saturating_sub(self.remaining_seconds);
        let progress_ratio = if self.total_seconds > 0 {
            (f64::from(elapsed) / f64::from(self.total_seconds)).clamp(0.0, 1.0)
        } else {
            0.0
        };
        let can_complete_early = matches!(self.phase, FocusPhaseV1::Focusing | FocusPhaseV1::Paused)
            && self.total_seconds > 0
            && u64::from(elapsed) * 100 >= u64::from(self.total_seconds) * 80;

        let mut today_sessions_count: u32 = 0;
        let mut today_minutes: u32 = 0;
        let mut today_interruptions: u32 = 0;
        let mut today_sessions = Vec::new();

        // Percorre o histórico ordenado do mais recente ao mais antigo para extrair totais e últimas 10 sessões de hoje.
        for record in &self.history {
            if record.date == today_date {
                today_interruptions =
                    today_interruptions.saturating_add(record.interruptions_count);
                if record.outcome == FocusSessionOutcomeV1::Completed {
                    today_sessions_count = today_sessions_count.saturating_add(1);
                    today_minutes = today_minutes.saturating_add(record.completed_minutes);
                }
                if today_sessions.len() < 10 {
                    today_sessions.push(record.clone());
                }
            }
        }

        let streak = recompute_streak(&self.history, today_date);
        let next_break_minutes = match self.phase {
            FocusPhaseV1::LongBreak => DEFAULT_LONG_BREAK_MINUTES,
            FocusPhaseV1::ShortBreak => DEFAULT_SHORT_BREAK_MINUTES,
            _ if self.cycle_completed >= 3 => DEFAULT_LONG_BREAK_MINUTES,
            _ => DEFAULT_SHORT_BREAK_MINUTES,
        };

        FocusStateV1 {
            contract: FOCUS_CONTRACT_ID.to_owned(),
            schema_version: FOCUS_SCHEMA_VERSION,
            phase: self.phase,
            is_running: self.timer_running,
            cycle_completed: self.cycle_completed,
            cycle_step: (self.cycle_completed + 1).min(4),
            intention: self.intention.clone(),
            focus_minutes: self.focus_minutes,
            break_minutes: self.break_minutes,
            next_break_minutes,
            total_seconds: self.total_seconds,
            remaining_seconds: self.remaining_seconds,
            progress_ratio,
            current_interruptions: self.current_interruptions,
            can_complete_early,
            today_sessions_count,
            today_minutes,
            today_interruptions,
            preferences: self.preferences.clone(),
            streak,
            today_sessions,
        }
    }

    /// Atualiza a intenção da sessão enquanto o bloco ainda não está em curso (ou antes de salvar).
    ///
    /// # Parâmetros
    /// - `raw`: texto enviado pelo usuário; caracteres de controle são removidos e truncados a 80 caracteres.
    ///
    /// # Retorno
    /// `Ok(())` após aplicar a versão sanitizada; não altera cronômetros ativos em andamento.
    pub fn set_intention(&mut self, raw: &str) -> Result<(), &'static str> {
        if matches!(self.phase, FocusPhaseV1::Focusing | FocusPhaseV1::Paused) {
            return Err("focus_invalid_phase_transition");
        }
        self.intention = sanitize_intention_draft(raw);
        Ok(())
    }

    /// Ajusta a duração de foco ou de pausa quando o cronômetro correspondente está parado.
    ///
    /// # Parâmetros
    /// - `minutes`: nova duração solicitada em minutos (`1..=180` para foco e `1..=15` para pausa).
    ///
    /// # Retorno e falhas
    /// `Ok(())` se o estado permitir ajuste e `minutes` estiver no intervalo válido; erro estável caso contrário.
    pub fn set_duration(&mut self, minutes: u32) -> Result<(), &'static str> {
        let is_break = matches!(
            self.phase,
            FocusPhaseV1::ShortBreak | FocusPhaseV1::LongBreak
        );
        if self.phase != FocusPhaseV1::Ready && (!is_break || self.timer_running) {
            return Err("focus_invalid_phase_transition");
        }

        if is_break {
            if !(MIN_BREAK_MINUTES..=MAX_BREAK_MINUTES).contains(&minutes) {
                return Err("focus_invalid_duration");
            }
            self.break_minutes = minutes;
            self.total_seconds = minutes * 60;
            self.remaining_seconds = self.total_seconds;
        } else {
            if !(MIN_FOCUS_MINUTES..=MAX_FOCUS_MINUTES).contains(&minutes) {
                return Err("focus_invalid_duration");
            }
            self.focus_minutes = minutes;
            self.total_seconds = minutes * 60;
            self.remaining_seconds = self.total_seconds;
        }
        Ok(())
    }

    /// Atualiza as preferências persistentes de ciclo, alerta e meta diária.
    ///
    /// # Parâmetros
    /// - `preferences`: nova configuração enviada pela interface; `daily_goal_minutes` é limitado entre `15` e `720`.
    pub fn set_preferences(&mut self, mut preferences: FocusPreferencesV1) {
        preferences.daily_goal_minutes = preferences
            .daily_goal_minutes
            .clamp(MIN_DAILY_GOAL_MINUTES, MAX_DAILY_GOAL_MINUTES);
        self.preferences = preferences;
    }

    /// Inicia um bloco de foco usando a duração configurada e a intenção informada.
    ///
    /// # Parâmetros
    /// - `now_epoch`: timestamp UNIX atual em segundos usada como âncora monotônica do término.
    /// - `optional_intention`: intenção opcional vinda da ação; se `Some`, substitui o rascunho atual antes de iniciar.
    /// - `optional_minutes`: duração opcional em minutos (`1..=180`); se `Some`, valida e atualiza `focus_minutes`.
    ///
    /// # Retorno e falhas
    /// `Ok(())` quando entrou em `Focusing`; `Err("focus_invalid_phase_transition")` se já houver foco rodando/pausado ou `Err("focus_invalid_duration")` se duração estiver fora da faixa.
    pub fn start_focus(
        &mut self,
        now_epoch: i64,
        optional_intention: Option<&str>,
        optional_minutes: Option<u32>,
    ) -> Result<(), &'static str> {
        if !matches!(
            self.phase,
            FocusPhaseV1::Ready | FocusPhaseV1::ShortBreak | FocusPhaseV1::LongBreak
        ) {
            return Err("focus_invalid_phase_transition");
        }

        if let Some(minutes) = optional_minutes {
            if !(MIN_FOCUS_MINUTES..=MAX_FOCUS_MINUTES).contains(&minutes) {
                return Err("focus_invalid_duration");
            }
            self.focus_minutes = minutes;
        }

        if let Some(raw_intention) = optional_intention {
            self.intention = sanitize_intention_draft(raw_intention);
        }

        if self.phase == FocusPhaseV1::LongBreak && self.cycle_completed >= 4 {
            self.cycle_completed = 0;
        }

        self.phase = FocusPhaseV1::Focusing;
        self.timer_running = true;
        self.total_seconds = self.focus_minutes * 60;
        self.remaining_seconds = self.total_seconds;
        self.active_started_epoch = now_epoch;
        self.deadline_epoch = Some(now_epoch.saturating_add(i64::from(self.total_seconds)));
        self.pause_started_epoch = None;
        self.pause_count = 0;
        self.current_interruptions = 0;
        Ok(())
    }

    /// Pausa manualmente um bloco em andamento e grava o instante para avaliar o limite de 60s.
    ///
    /// # Parâmetros
    /// - `now_epoch`: instante UNIX atual para fixar o segundo restante exato e o início da pausa.
    ///
    /// # Retorno
    /// `Ok(())` quando entrou em `Paused`; erro estável se não estiver em `Focusing`.
    pub fn pause_focus(&mut self, now_epoch: i64) -> Result<(), &'static str> {
        if self.phase != FocusPhaseV1::Focusing {
            return Err("focus_invalid_phase_transition");
        }
        self.refresh_remaining_from_deadline(now_epoch);
        self.phase = FocusPhaseV1::Paused;
        self.timer_running = false;
        self.deadline_epoch = None;
        self.pause_started_epoch = Some(now_epoch);
        self.pause_count = self.pause_count.saturating_add(1);
        Ok(())
    }

    /// Retoma um bloco pausado e aplica a regra de interrupção para pausa >= 60s ou múltiplas pausas.
    ///
    /// # Parâmetros
    /// - `now_epoch`: instante UNIX atual usado para medir a duração da pausa e recalcular `deadline_epoch`.
    ///
    /// # Retorno
    /// `Ok(())` quando voltou a `Focusing`; erro estável se não estiver em `Paused`.
    pub fn resume_focus(&mut self, now_epoch: i64) -> Result<(), &'static str> {
        if self.phase != FocusPhaseV1::Paused {
            return Err("focus_invalid_phase_transition");
        }
        let pause_elapsed = self
            .pause_started_epoch
            .map(|started| now_epoch.saturating_sub(started).max(0))
            .unwrap_or(0);
        if pause_elapsed >= LONG_PAUSE_PENALTY_SECONDS || self.pause_count > 1 {
            self.current_interruptions = self.current_interruptions.saturating_add(1).max(1);
        }

        self.phase = FocusPhaseV1::Focusing;
        self.timer_running = true;
        self.pause_started_epoch = None;
        self.deadline_epoch = Some(now_epoch.saturating_add(i64::from(self.remaining_seconds)));
        Ok(())
    }

    /// Encerra um bloco antes do fim como interrompido ou concluído antecipadamente (>= 80%).
    ///
    /// # Parâmetros
    /// - `complete_early`: quando `true`, exige >= 80% decorrido e salva como `Completed` avançando o ciclo.
    /// - `now_epoch`: timestamp UNIX atual do encerramento.
    /// - `today_date`: data local `"YYYY-MM-DD"` associada ao registro no histórico.
    /// - `time_label`: horário `"HH:MM"` exibido no histórico e no cartão Ritmo Recente.
    ///
    /// # Retorno e falhas
    /// `Ok(Option<FocusCueEventV1>)` (contém cue `FocusCompleted` quando concluído antecipadamente); retorna `focus_early_completion_not_reached` se `complete_early = true` abaixo de 80%.
    pub fn abort_focus(
        &mut self,
        complete_early: bool,
        now_epoch: i64,
        today_date: &str,
        time_label: &str,
    ) -> Result<Option<FocusCueEventV1>, &'static str> {
        if !matches!(self.phase, FocusPhaseV1::Focusing | FocusPhaseV1::Paused) {
            return Err("focus_invalid_phase_transition");
        }
        if self.phase == FocusPhaseV1::Focusing {
            self.refresh_remaining_from_deadline(now_epoch);
        }

        let elapsed = self.total_seconds.saturating_sub(self.remaining_seconds);
        let reached_80_pct =
            self.total_seconds > 0 && u64::from(elapsed) * 100 >= u64::from(self.total_seconds) * 80;

        if complete_early {
            if !reached_80_pct {
                return Err("focus_early_completion_not_reached");
            }
            let worked_minutes = (elapsed / 60).max(1);
            let cue = self.finish_focus_session(
                worked_minutes,
                now_epoch,
                today_date,
                time_label,
            );
            return Ok(Some(cue));
        }

        let worked_minutes = elapsed / 60;
        let title = effective_session_title(&self.intention);
        self.record_sequence = self.record_sequence.saturating_add(1);
        let record = FocusSessionRecordV1 {
            id: format!("focus-{}-{}", now_epoch, self.record_sequence),
            date: today_date.to_owned(),
            time_label: time_label.to_owned(),
            intention: title,
            planned_minutes: self.focus_minutes,
            completed_minutes: worked_minutes,
            interruptions_count: self.current_interruptions,
            outcome: FocusSessionOutcomeV1::Interrupted,
            started_at_epoch: self.active_started_epoch,
            finished_at_epoch: now_epoch,
        };
        self.push_history_record(record, today_date);
        self.reset_to_ready();
        Ok(None)
    }

    /// Inicia o cronômetro do intervalo quando o motor está aguardando clique em `ShortBreak` ou `LongBreak`.
    ///
    /// # Parâmetros
    /// - `now_epoch`: timestamp UNIX atual usada para calcular o término da pausa.
    pub fn start_break(&mut self, now_epoch: i64) -> Result<(), &'static str> {
        if !matches!(
            self.phase,
            FocusPhaseV1::ShortBreak | FocusPhaseV1::LongBreak
        ) || self.timer_running
        {
            return Err("focus_invalid_phase_transition");
        }
        self.timer_running = true;
        self.active_started_epoch = now_epoch;
        self.deadline_epoch = Some(now_epoch.saturating_add(i64::from(self.remaining_seconds)));
        Ok(())
    }

    /// Pula a pausa atual e prepara imediatamente o próximo bloco (reiniciando o ciclo após pausa longa).
    pub fn skip_break(&mut self) -> Result<(), &'static str> {
        if !matches!(
            self.phase,
            FocusPhaseV1::ShortBreak | FocusPhaseV1::LongBreak
        ) {
            return Err("focus_invalid_phase_transition");
        }
        if self.phase == FocusPhaseV1::LongBreak || self.cycle_completed >= 4 {
            self.cycle_completed = 0;
        }
        self.reset_to_ready();
        Ok(())
    }

    /// Atualiza o contador ativo com base no tempo monotônico e executa transições quando atinge zero.
    ///
    /// # Parâmetros
    /// - `now_epoch`: instante UNIX atual em segundos.
    /// - `today_date`: data civil local (`"YYYY-MM-DD"`) usada caso o bloco termine neste tick.
    /// - `time_label`: hora local (`"HH:MM"`) gravada no histórico caso o bloco termine neste tick.
    ///
    /// # Retorno
    /// Indica se a UI precisa atualizar, se houve aviso sonoro/visual (`cue`) e se precisa persistir em disco.
    pub fn tick(&mut self, now_epoch: i64, today_date: &str, time_label: &str) -> FocusTickOutcome {
        if !self.timer_running {
            return FocusTickOutcome {
                changed: false,
                cue: None,
                should_persist: false,
            };
        }

        let previous_remaining = self.remaining_seconds;
        self.refresh_remaining_from_deadline(now_epoch);

        if self.remaining_seconds > 0 {
            return FocusTickOutcome {
                changed: self.remaining_seconds != previous_remaining,
                cue: None,
                should_persist: false,
            };
        }

        match self.phase {
            FocusPhaseV1::Focusing => {
                let cue = self.finish_focus_session(
                    self.focus_minutes,
                    now_epoch,
                    today_date,
                    time_label,
                );
                FocusTickOutcome {
                    changed: true,
                    cue: Some(cue),
                    should_persist: true,
                }
            }
            FocusPhaseV1::ShortBreak | FocusPhaseV1::LongBreak => {
                let break_mins = self.break_minutes;
                if self.phase == FocusPhaseV1::LongBreak || self.cycle_completed >= 4 {
                    self.cycle_completed = 0;
                }
                let next_phase = if self.preferences.auto_start {
                    let _ = self.start_next_focus_after_break(now_epoch);
                    self.phase
                } else {
                    self.reset_to_ready();
                    self.phase
                };
                FocusTickOutcome {
                    changed: true,
                    cue: Some(FocusCueEventV1 {
                        kind: FocusCueKindV1::BreakCompleted,
                        next_phase,
                        minutes: break_mins,
                        intention: "Descanso concluído".to_owned(),
                        sound_enabled: self.preferences.sound_enabled,
                    }),
                    should_persist: true,
                }
            }
            FocusPhaseV1::Ready | FocusPhaseV1::Paused => FocusTickOutcome {
                changed: false,
                cue: None,
                should_persist: false,
            },
        }
    }

    /// Consolida o histórico por período (`"today"`, `"7"` ou `"30"` dias) com colunas de gráfico e sessões.
    ///
    /// # Parâmetros
    /// - `period`: janela solicitada (`"today"`, `"7"` ou `"30"`).
    /// - `today_date`: data local corrente no formato `"YYYY-MM-DD"`.
    ///
    /// # Retorno e falhas
    /// `Ok(FocusHistoryRangeV1)` ou `Err("focus_invalid_history_range")` se `period` estiver fora da lista fechada.
    pub fn history_range(
        &self,
        period: &str,
        today_date: &str,
    ) -> Result<FocusHistoryRangeV1, &'static str> {
        let today_serial = parse_date_serial(today_date).ok_or("focus_invalid_history_range")?;
        let window_days: i64 = match period {
            "today" => 1,
            "7" => 7,
            "30" => 30,
            _ => return Err("focus_invalid_history_range"),
        };

        let mut entries = Vec::new();
        let mut total_minutes: u32 = 0;
        let mut completed_sessions: u32 = 0;

        // Filtra as sessões cuja distância em dias civis cabe na janela solicitada (0..window_days).
        for record in &self.history {
            let Some(record_serial) = parse_date_serial(&record.date) else {
                continue;
            };
            let delta = today_serial - record_serial;
            if delta >= 0 && delta < window_days {
                if record.outcome == FocusSessionOutcomeV1::Completed {
                    completed_sessions = completed_sessions.saturating_add(1);
                    total_minutes = total_minutes.saturating_add(record.completed_minutes);
                }
                entries.push(record.clone());
            }
        }

        let buckets = if period == "today" {
            build_today_buckets(&entries)
        } else {
            build_daily_buckets(&entries, today_serial, window_days as usize)
        };

        Ok(FocusHistoryRangeV1 {
            period: period.to_owned(),
            total_sessions: entries.len() as u32,
            completed_sessions,
            total_minutes,
            buckets,
            entries,
        })
    }

    /// Indica se existe contagem regressiva em andamento exigindo ticks do loop de fundo.
    pub fn is_timer_running(&self) -> bool {
        self.timer_running
    }

    /// Recalcula `remaining_seconds` comparando o prazo alvo com o instante atual.
    fn refresh_remaining_from_deadline(&mut self, now_epoch: i64) {
        if let Some(deadline) = self.deadline_epoch {
            let remaining = deadline.saturating_sub(now_epoch).max(0);
            self.remaining_seconds = remaining.min(i64::from(u32::MAX)) as u32;
        }
    }

    /// Registra uma sessão concluída no histórico, avança o ciclo Pomodoro e entra em pausa curta/longa.
    fn finish_focus_session(
        &mut self,
        worked_minutes: u32,
        now_epoch: i64,
        today_date: &str,
        time_label: &str,
    ) -> FocusCueEventV1 {
        let title = effective_session_title(&self.intention);
        self.record_sequence = self.record_sequence.saturating_add(1);
        let record = FocusSessionRecordV1 {
            id: format!("focus-{}-{}", now_epoch, self.record_sequence),
            date: today_date.to_owned(),
            time_label: time_label.to_owned(),
            intention: title.clone(),
            planned_minutes: self.focus_minutes,
            completed_minutes: worked_minutes,
            interruptions_count: self.current_interruptions,
            outcome: FocusSessionOutcomeV1::Completed,
            started_at_epoch: self.active_started_epoch,
            finished_at_epoch: now_epoch,
        };
        self.push_history_record(record, today_date);

        self.cycle_completed = (self.cycle_completed + 1).min(4);
        let is_long = self.cycle_completed >= 4;
        self.phase = if is_long {
            FocusPhaseV1::LongBreak
        } else {
            FocusPhaseV1::ShortBreak
        };
        self.break_minutes = if is_long {
            DEFAULT_LONG_BREAK_MINUTES
        } else {
            DEFAULT_SHORT_BREAK_MINUTES
        };
        self.total_seconds = self.break_minutes * 60;
        self.remaining_seconds = self.total_seconds;
        self.pause_started_epoch = None;
        self.pause_count = 0;
        self.current_interruptions = 0;

        if self.preferences.auto_start {
            self.timer_running = true;
            self.active_started_epoch = now_epoch;
            self.deadline_epoch = Some(now_epoch.saturating_add(i64::from(self.total_seconds)));
        } else {
            self.timer_running = false;
            self.deadline_epoch = None;
        }

        FocusCueEventV1 {
            kind: FocusCueKindV1::FocusCompleted,
            next_phase: self.phase,
            minutes: worked_minutes,
            intention: title,
            sound_enabled: self.preferences.sound_enabled,
        }
    }

    /// Inicia o próximo bloco de foco automaticamente quando `auto_start` está ativo ao fim da pausa.
    fn start_next_focus_after_break(&mut self, now_epoch: i64) -> Result<(), &'static str> {
        self.phase = FocusPhaseV1::Ready;
        self.timer_running = false;
        self.start_focus(now_epoch, None, None)
    }

    /// Insere novo registro na frente do histórico, aplica limite máximo e atualiza a ofensiva.
    fn push_history_record(&mut self, record: FocusSessionRecordV1, today_date: &str) {
        self.history.insert(0, record);
        self.history.truncate(MAX_HISTORY_RECORDS);
        self.streak = recompute_streak(&self.history, today_date);
    }

    /// Retorna ao estado `Ready` preservando duração configurada e rascunho de intenção.
    fn reset_to_ready(&mut self) {
        self.phase = FocusPhaseV1::Ready;
        self.timer_running = false;
        self.total_seconds = self.focus_minutes * 60;
        self.remaining_seconds = self.total_seconds;
        self.deadline_epoch = None;
        self.pause_started_epoch = None;
        self.pause_count = 0;
        self.current_interruptions = 0;
    }
}

/// Remove espaços excedentes e caracteres de controle da intenção, limitando a 80 caracteres Unicode.
pub fn sanitize_intention_draft(raw: &str) -> String {
    raw.trim()
        .chars()
        .filter(|ch| !ch.is_control())
        .take(FOCUS_MAX_INTENTION_CHARS)
        .collect::<String>()
        .trim()
        .to_owned()
}

/// Garante título legível no histórico quando o campo de intenção estiver em branco.
fn effective_session_title(draft: &str) -> String {
    let clean = sanitize_intention_draft(draft);
    if clean.is_empty() {
        "Sessão de foco".to_owned()
    } else {
        clean
    }
}

/// Calcula `current_streak_days`, `best_streak_days` e `last_valid_date` pelo critério da especificação §3.4.
///
/// Regra: um dia é válido quando contém ao menos 1 sessão `Completed` >= 15 min ou soma diária `Completed` >= 25 min.
fn recompute_streak(history: &[FocusSessionRecordV1], today_date: &str) -> FocusStreakStatsV1 {
    let Some(today_serial) = parse_date_serial(today_date) else {
        return FocusStreakStatsV1::default();
    };

    // Agrupa os dias distintos que atingiram o critério mínimo de foco válido.
    let mut day_totals: std::collections::BTreeMap<i64, (u32, bool, String)> =
        std::collections::BTreeMap::new();
    for record in history {
        if record.outcome != FocusSessionOutcomeV1::Completed {
            continue;
        }
        let Some(serial) = parse_date_serial(&record.date) else {
            continue;
        };
        let entry = day_totals
            .entry(serial)
            .or_insert_with(|| (0, false, record.date.clone()));
        entry.0 = entry.0.saturating_add(record.completed_minutes);
        if record.completed_minutes >= 15 {
            entry.1 = true;
        }
    }

    let valid_days: Vec<(i64, String)> = day_totals
        .into_iter()
        .filter_map(|(serial, (total_min, has_single_15m, date_str))| {
            if has_single_15m || total_min >= 25 {
                Some((serial, date_str))
            } else {
                None
            }
        })
        .collect();

    if valid_days.is_empty() {
        return FocusStreakStatsV1::default();
    }

    let mut best_streak: u32 = 0;
    let mut run: u32 = 0;
    let mut prev_serial: Option<i64> = None;

    // Percorre os dias válidos ordenados para encontrar a maior sequência contígua.
    for (serial, _) in &valid_days {
        if prev_serial.is_some_and(|prev| *serial == prev + 1) {
            run = run.saturating_add(1);
        } else {
            run = 1;
        }
        best_streak = best_streak.max(run);
        prev_serial = Some(*serial);
    }

    let (last_serial, last_date) = valid_days
        .last()
        .expect("valid_days não está vazio após verificação anterior")
        .clone();

    // A ofensiva atual continua viva se o último dia válido foi hoje ou ontem.
    let current_streak = if last_serial == today_serial || last_serial == today_serial - 1 {
        let mut current: u32 = 1;
        let mut cursor = last_serial;
        // Retrocede dia a dia enquanto houver registro válido imediatamente anterior.
        for (serial, _) in valid_days.iter().rev().skip(1) {
            if *serial == cursor - 1 {
                current = current.saturating_add(1);
                cursor = *serial;
            } else {
                break;
            }
        }
        current
    } else {
        0
    };

    FocusStreakStatsV1 {
        current_streak_days: current_streak,
        best_streak_days: best_streak.max(current_streak),
        last_valid_date: Some(last_date),
    }
}

/// Constrói 7 faixas de 3 horas para o gráfico do período `"today"` (`06` até `24`).
fn build_today_buckets(entries: &[FocusSessionRecordV1]) -> Vec<FocusHistoryBucketV1> {
    let ranges = [
        ("06h", 0, 8),
        ("09h", 9, 11),
        ("12h", 12, 13),
        ("14h", 14, 15),
        ("16h", 16, 17),
        ("18h", 18, 20),
        ("21h", 21, 23),
    ];
    let mut totals = [0u32; 7];
    for record in entries {
        if record.outcome != FocusSessionOutcomeV1::Completed {
            continue;
        }
        let hour = record
            .time_label
            .split(':')
            .next()
            .and_then(|part| part.parse::<u32>().ok())
            .unwrap_or(12);
        for (idx, (_, start_h, end_h)) in ranges.iter().enumerate() {
            if hour >= *start_h && hour <= *end_h {
                totals[idx] = totals[idx].saturating_add(record.completed_minutes);
                break;
            }
        }
    }
    ranges
        .iter()
        .enumerate()
        .map(|(idx, (label, _, _))| FocusHistoryBucketV1 {
            label: (*label).to_owned(),
            minutes: totals[idx],
        })
        .collect()
}

/// Constrói colunas diárias alinhadas cronologicamente para `7` ou `30` dias.
fn build_daily_buckets(
    entries: &[FocusSessionRecordV1],
    today_serial: i64,
    days: usize,
) -> Vec<FocusHistoryBucketV1> {
    let mut buckets = Vec::with_capacity(days);
    let mut by_serial: std::collections::HashMap<i64, u32> = std::collections::HashMap::new();
    for record in entries {
        if record.outcome != FocusSessionOutcomeV1::Completed {
            continue;
        }
        if let Some(serial) = parse_date_serial(&record.date) {
            *by_serial.entry(serial).or_insert(0) += record.completed_minutes;
        }
    }

    // Avança do dia mais antigo para o mais recente dentro da janela solicitada.
    for offset in (0..days).rev() {
        let serial = today_serial - offset as i64;
        let minutes = *by_serial.get(&serial).unwrap_or(&0);
        let (_, _, day) = civil_from_days(serial);
        let label = if days <= 7 {
            weekday_short_pt(serial).to_owned()
        } else if offset == days - 1 || offset == 0 || (days - offset).is_multiple_of(5) {
            format!("{day:02}")
        } else {
            String::new()
        };
        buckets.push(FocusHistoryBucketV1 { label, minutes });
    }
    buckets
}

/// Converte data civil `"YYYY-MM-DD"` em número inteiro de dias desde `1970-01-01`.
pub fn parse_date_serial(date: &str) -> Option<i64> {
    let mut parts = date.split('-');
    let y: i64 = parts.next()?.parse().ok()?;
    let m: i64 = parts.next()?.parse().ok()?;
    let d: i64 = parts.next()?.parse().ok()?;
    if parts.next().is_some() || !(1..=12).contains(&m) || !(1..=31).contains(&d) {
        return None;
    }
    Some(days_from_civil(y, m, d))
}

/// Algoritmo civil -> dias desde Unix epoch (Howard Hinnant), evitando dependência externa.
pub(crate) fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = y - if m <= 2 { 1 } else { 0 };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let doy = (153 * (m + if m > 2 { -3 } else { 9 }) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

/// Inverso do cálculo civil para obter `(ano, mês, dia)` a partir de dias desde Unix epoch.
pub fn civil_from_days(z: i64) -> (i64, u32, u32) {
    let z = z + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = mp + if mp < 10 { 3 } else { -9 };
    (y + if m <= 2 { 1 } else { 0 }, m as u32, d as u32)
}

/// Devolve abreviação PT-BR do dia da semana (`1970-01-01` foi quinta-feira).
pub(crate) fn weekday_short_pt(serial: i64) -> &'static str {
    match (serial + 4).rem_euclid(7) {
        0 => "Dom",
        1 => "Seg",
        2 => "Ter",
        3 => "Qua",
        4 => "Qui",
        5 => "Sex",
        _ => "Sáb",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn full_four_pomodoro_cycle_transitions_between_short_and_long_breaks() {
        let mut engine = FocusEngine::from_persisted(FocusPersistedDataV1::default(), "2026-11-17");
        engine.set_duration(25).unwrap();

        for cycle in 1..=4u8 {
            engine.start_focus(1000, Some("Bloco de ciclo"), None).unwrap();
            let outcome = engine.tick(1000 + 25 * 60, "2026-11-17", "08:30");
            assert!(outcome.should_persist);
            let cue = outcome.cue.expect("cue na conclusão");
            assert_eq!(cue.kind, FocusCueKindV1::FocusCompleted);
            let snap = engine.snapshot("2026-11-17");
            assert_eq!(snap.cycle_completed, cycle);
            if cycle < 4 {
                assert_eq!(snap.phase, FocusPhaseV1::ShortBreak);
                assert_eq!(snap.break_minutes, 5);
                engine.skip_break().unwrap();
            } else {
                assert_eq!(snap.phase, FocusPhaseV1::LongBreak);
                assert_eq!(snap.break_minutes, 15);
                engine.skip_break().unwrap();
                assert_eq!(engine.snapshot("2026-11-17").cycle_completed, 0);
            }
        }
    }

    #[test]
    fn pause_penalty_counts_interruption_after_60s_or_second_pause() {
        let mut engine = FocusEngine::from_persisted(FocusPersistedDataV1::default(), "2026-11-17");
        engine.start_focus(1000, None, Some(25)).unwrap();

        // Pausa breve de 30s não penaliza.
        engine.pause_focus(1100).unwrap();
        engine.resume_focus(1130).unwrap();
        assert_eq!(engine.snapshot("2026-11-17").current_interruptions, 0);

        // Segunda pausa conta interrupção mesmo sendo curta.
        engine.pause_focus(1200).unwrap();
        engine.resume_focus(1205).unwrap();
        assert_eq!(engine.snapshot("2026-11-17").current_interruptions, 1);

        // Nova sessão com única pausa >= 60s também penaliza.
        engine.abort_focus(false, 1300, "2026-11-17", "09:00").unwrap();
        engine.start_focus(2000, None, Some(25)).unwrap();
        engine.pause_focus(2100).unwrap();
        engine.resume_focus(2160).unwrap();
        assert_eq!(engine.snapshot("2026-11-17").current_interruptions, 1);
    }

    #[test]
    fn abort_before_80_pct_cannot_complete_early_but_after_80_pct_can() {
        let mut engine = FocusEngine::from_persisted(FocusPersistedDataV1::default(), "2026-11-17");
        engine.start_focus(1000, Some("Teste 80%"), Some(50)).unwrap();
        let _ = engine.tick(1000 + 20 * 60, "2026-11-17", "09:20");
        assert!(!engine.snapshot("2026-11-17").can_complete_early);
        assert_eq!(
            engine.abort_focus(true, 1000 + 20 * 60, "2026-11-17", "09:20"),
            Err("focus_early_completion_not_reached")
        );

        let _ = engine.tick(1000 + 40 * 60, "2026-11-17", "09:40");
        assert!(engine.snapshot("2026-11-17").can_complete_early);
        let cue = engine
            .abort_focus(true, 1000 + 40 * 60, "2026-11-17", "09:40")
            .unwrap()
            .expect("deve emitir cue");
        assert_eq!(cue.minutes, 40);
        let snap = engine.snapshot("2026-11-17");
        assert_eq!(snap.phase, FocusPhaseV1::ShortBreak);
        assert_eq!(snap.today_sessions_count, 1);
        assert_eq!(snap.today_minutes, 40);
    }

    #[test]
    fn streak_requires_single_15m_or_25m_daily_total_across_consecutive_days() {
        let mut persisted = FocusPersistedDataV1::default();
        persisted.history.push(FocusSessionRecordV1 {
            id: "1".to_owned(),
            date: "2026-11-17".to_owned(),
            time_label: "10:00".to_owned(),
            intention: "Bloco curto".to_owned(),
            planned_minutes: 15,
            completed_minutes: 15,
            interruptions_count: 0,
            outcome: FocusSessionOutcomeV1::Completed,
            started_at_epoch: 100,
            finished_at_epoch: 1000,
        });
        persisted.history.push(FocusSessionRecordV1 {
            id: "2".to_owned(),
            date: "2026-11-16".to_owned(),
            time_label: "10:00".to_owned(),
            intention: "Ontem soma 1".to_owned(),
            planned_minutes: 10,
            completed_minutes: 10,
            interruptions_count: 0,
            outcome: FocusSessionOutcomeV1::Completed,
            started_at_epoch: 50,
            finished_at_epoch: 600,
        });
        persisted.history.push(FocusSessionRecordV1 {
            id: "3".to_owned(),
            date: "2026-11-16".to_owned(),
            time_label: "11:00".to_owned(),
            intention: "Ontem soma 2".to_owned(),
            planned_minutes: 15,
            completed_minutes: 15,
            interruptions_count: 0,
            outcome: FocusSessionOutcomeV1::Completed,
            started_at_epoch: 70,
            finished_at_epoch: 900,
        });

        let engine = FocusEngine::from_persisted(persisted, "2026-11-17");
        let snap = engine.snapshot("2026-11-17");
        assert_eq!(snap.streak.current_streak_days, 2);
        assert_eq!(snap.streak.best_streak_days, 2);
    }
}
