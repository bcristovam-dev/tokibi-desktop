//! Sessão Pomodoro compartilhada pelo Painel, Companion e placa.

use std::collections::BTreeMap;

use tokibi_contracts::focus::{FocusCueKindV1, FocusPersistedDataV1, FocusPhaseV1};
use tokibi_contracts::gadgets_hub::GadgetsLiveSignalsV1;

use crate::focus::{FocusEngine, sanitize_intention_draft};

/// Etapa de uma sequência configurada no cartão salvo.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Step {
    Focus(u32),
    Break(u32, bool),
}

/// Durações e regras lidas das opções salvas. Um perfil usa as mesmas regras do cartão Pomodoro.
#[derive(Clone, PartialEq, Eq)]
struct Plan {
    focus: u32,
    rest: u32,
    long: u32,
    long_every: u32,
    sequence: Vec<Step>,
    rounds: u32,
    volume: u8,
}

impl Plan {
    /// Lê `options` já salvas, usando o padrão de cada campo numérico ausente ou fora da faixa.
    fn from_options(options: &BTreeMap<String, String>) -> Result<Self, &'static str> {
        let bounded = |key: &str, min, max, fallback| {
            options
                .get(key)
                .and_then(|value| value.parse::<u32>().ok())
                .filter(|value| (min..=max).contains(value))
                .unwrap_or(fallback)
        };
        let mut sequence = Vec::new();
        let raw = options.get("sequence").map_or("", |value| value.trim());
        if !raw.is_empty() {
            // Cada item deve ser completo. Uma sequência inválida não começa com etapas parciais.
            for item in raw.split(',') {
                let mut fields = item.split_whitespace();
                let minutes = fields.next().and_then(|value| value.parse::<u32>().ok());
                let step = match (minutes, fields.next()) {
                    (Some(m @ 1..=180), Some("focus")) => Step::Focus(m),
                    (Some(m @ 1..=60), Some("break")) => Step::Break(m, false),
                    (Some(m @ 1..=60), Some("long")) => Step::Break(m, true),
                    _ => return Err("focus_invalid_sequence"),
                };
                if fields.next().is_some() || sequence.len() == 32 {
                    return Err("focus_invalid_sequence");
                }
                sequence.push(step);
            }
            if !matches!(sequence.first(), Some(Step::Focus(_))) {
                return Err("focus_invalid_sequence");
            }
        }
        Ok(Self {
            focus: bounded("focus", 1, 180, 25),
            rest: bounded("break", 1, 60, 5),
            long: bounded("longBreak", 1, 60, 15),
            long_every: bounded("longEvery", 0, 12, 0),
            sequence,
            rounds: bounded("rounds", 0, 99, 0),
            volume: if options.get("sound").is_some_and(|value| value == "true") {
                bounded("soundVolume", 0, 100, 60) as u8
            } else {
                0
            },
        })
    }

    /// Duração do primeiro bloco oferecido quando a sessão está pronta.
    fn first_minutes(&self) -> u32 {
        match self.sequence.first() {
            Some(Step::Focus(minutes)) => *minutes,
            _ => self.focus,
        }
    }
}

/// Controles explícitos compartilhados por IPC e Companion, além do toque contextual da placa.
pub enum PanelFocusAction {
    Start,
    Pause,
    Resume,
    Reset,
    Skip,
    Toggle,
    Profile(usize),
}

/// Retorna a duração inicial para a tela pronta do cartão com estas `options`.
pub(crate) fn panel_ready_minutes(options: &BTreeMap<String, String>) -> u32 {
    Plan::from_options(options).map_or(25, |plan| plan.first_minutes())
}

/// Estado único em memória. O motor do Core fornece prazos, suspensão e transições do cronômetro.
pub struct PanelFocus {
    engine: FocusEngine,
    plan: Plan,
    /// Perfil selecionado pelo usuário. Enquanto ativo, prevalece sobre as opções individuais dos cartões.
    profile: String,
    completed: u32,
    step: usize,
    round: u32,
    cue: u64,
    cue_volume: u8,
}

#[cfg(test)]
mod tests {
    use super::*;

    const DAY: &str = "2026-12-21";
    const TIME: &str = "12:00";

    /// Confere que os comandos dos clientes e o toque contextual mudam o mesmo relógio.
    #[test]
    fn clients_share_the_deadline_and_the_selected_profile() {
        let mut focus = PanelFocus::default();
        let options = [("focus".to_owned(), "20".to_owned())].into();
        focus
            .apply(
                PanelFocusAction::Profile(0),
                &options,
                Some("Estudo | 2 | 3 | 1 | 8"),
                100,
                DAY,
                TIME,
            )
            .unwrap();
        focus
            .apply(PanelFocusAction::Toggle, &options, None, 100, DAY, TIME)
            .unwrap();
        let mut signals = GadgetsLiveSignalsV1::default();
        focus.fill_signals(&mut signals, 100);
        assert_eq!(signals.focus_intention, "Estudo");
        assert_eq!(signals.focus_deadline_ms, Some(220_000));
        assert_eq!(signals.focus_total_sec, 120);
        focus
            .apply(PanelFocusAction::Pause, &options, None, 140, DAY, TIME)
            .unwrap();
        focus.fill_signals(&mut signals, 200);
        assert_eq!(
            (signals.focus_phase.as_str(), signals.focus_remaining_sec),
            ("paused", 80)
        );
        focus
            .apply(PanelFocusAction::Resume, &options, None, 200, DAY, TIME)
            .unwrap();
        assert_eq!(focus.tick(280, DAY, TIME), Some("Foco concluído"));
        focus.fill_signals(&mut signals, 280);
        assert_eq!(
            (signals.focus_phase.as_str(), signals.focus_remaining_sec),
            ("long_break", 480)
        );
        assert_eq!(signals.focus_cue_seq, 1);
        focus
            .apply(PanelFocusAction::Toggle, &options, None, 310, DAY, TIME)
            .unwrap();
        focus.fill_signals(&mut signals, 800);
        assert_eq!(signals.focus_deadline_ms, None);
        assert_eq!(signals.focus_remaining_sec, 450);
    }

    /// Confere uma rodada finita e a rejeição de sequência incompleta antes de iniciar.
    #[test]
    fn runs_a_finite_sequence_with_configured_steps() {
        let mut focus = PanelFocus::default();
        let mut options = BTreeMap::from([("sequence".to_owned(), "1 break".to_owned())]);
        assert_eq!(
            focus.apply(PanelFocusAction::Start, &options, None, 0, DAY, TIME),
            Err("focus_invalid_sequence")
        );
        options.insert("sequence".into(), "1 focus, 2 break, 1 focus".into());
        options.insert("rounds".into(), "1".into());
        focus
            .apply(PanelFocusAction::Start, &options, None, 0, DAY, TIME)
            .unwrap();
        let mut signals = GadgetsLiveSignalsV1::default();
        focus.tick(60, DAY, TIME);
        focus.fill_signals(&mut signals, 60);
        assert_eq!(
            (signals.focus_phase.as_str(), signals.focus_remaining_sec),
            ("break", 120)
        );
        focus.tick(180, DAY, TIME);
        focus.fill_signals(&mut signals, 180);
        assert_eq!(
            (signals.focus_phase.as_str(), signals.focus_remaining_sec),
            ("focusing", 60)
        );
        focus.tick(240, DAY, TIME);
        focus.fill_signals(&mut signals, 240);
        assert_eq!(signals.focus_phase, "ready");
        assert_eq!(signals.focus_deadline_ms, None);
    }
}

impl Default for PanelFocus {
    fn default() -> Self {
        Self {
            engine: FocusEngine::from_persisted(FocusPersistedDataV1::default(), ""),
            plan: Plan::from_options(&BTreeMap::new()).expect("opções padrão válidas"),
            profile: String::new(),
            completed: 0,
            step: 0,
            round: 0,
            cue: 0,
            cue_volume: 0,
        }
    }
}

impl PanelFocus {
    /// Publica o mesmo prazo absoluto de `now` (segundos UNIX) para todos os leitores.
    pub fn fill_signals(&self, signals: &mut GadgetsLiveSignalsV1, now: i64) {
        let (phase, left, total, deadline) = self.engine.clock(now);
        signals.focus_phase = match phase {
            FocusPhaseV1::Ready => "ready",
            FocusPhaseV1::Focusing => "focusing",
            FocusPhaseV1::Paused => "paused",
            FocusPhaseV1::ShortBreak => "break",
            FocusPhaseV1::LongBreak => "long_break",
        }
        .to_owned();
        signals.focus_remaining_sec = if phase == FocusPhaseV1::Ready {
            self.plan.first_minutes() * 60
        } else {
            left
        };
        signals.focus_total_sec = if phase == FocusPhaseV1::Ready {
            signals.focus_remaining_sec
        } else {
            total
        };
        signals.focus_deadline_ms = deadline.map(|epoch| epoch.saturating_mul(1000));
        signals.focus_intention = self.profile.clone();
        signals.focus_cue_seq = self.cue;
        signals.focus_cue_volume = self.cue_volume;
    }

    /// Aplica `action` ao cartão salvo. `profile_line` vem da opção salva, nunca da requisição remota.
    /// `now`, `day` e `time` são o instante UNIX em segundos e os rótulos locais do host.
    pub fn apply(
        &mut self,
        action: PanelFocusAction,
        options: &BTreeMap<String, String>,
        profile_line: Option<&str>,
        now: i64,
        day: &str,
        time: &str,
    ) -> Result<(), &'static str> {
        // Resolve o prazo vencido antes de interpretar um toque recebido entre dois ticks.
        self.tick(now, day, time);
        let (phase, _, _, deadline) = self.engine.clock(now);
        let resting = matches!(phase, FocusPhaseV1::ShortBreak | FocusPhaseV1::LongBreak);
        let action = match (action, phase, deadline) {
            (PanelFocusAction::Toggle, FocusPhaseV1::Ready, _) => PanelFocusAction::Start,
            (PanelFocusAction::Toggle, _, Some(_)) => PanelFocusAction::Pause,
            (PanelFocusAction::Toggle, _, None) => PanelFocusAction::Resume,
            (action, _, _) => action,
        };
        match action {
            PanelFocusAction::Start if phase == FocusPhaseV1::Ready => {
                if self.profile.is_empty() {
                    let plan = Plan::from_options(options)?;
                    if self.plan != plan {
                        self.completed = 0;
                    }
                    self.plan = plan;
                }
                self.step = 0;
                self.round = 0;
                self.engine
                    .start_focus(now, Some(&self.profile), Some(self.plan.first_minutes()))
            }
            PanelFocusAction::Pause if resting => self.engine.pause_panel_break(now),
            PanelFocusAction::Pause => self.engine.pause_focus(now),
            PanelFocusAction::Resume if resting => self.engine.start_break(now),
            PanelFocusAction::Resume => self.engine.resume_focus(now),
            PanelFocusAction::Skip if resting => {
                self.engine.skip_break()?;
                if !self.plan.sequence.is_empty() {
                    self.advance_sequence(now)?;
                }
                Ok(())
            }
            PanelFocusAction::Reset => {
                if resting {
                    self.engine.skip_break()?;
                } else if phase != FocusPhaseV1::Ready {
                    self.engine.abort_focus(false, now, day, time)?;
                }
                self.completed = 0;
                self.step = 0;
                self.round = 0;
                Ok(())
            }
            PanelFocusAction::Profile(_) if phase == FocusPhaseV1::Ready => {
                let line = profile_line.ok_or("focus_profile_unavailable")?;
                let mut fields = line.split('|').map(str::trim);
                let name = sanitize_intention_draft(fields.next().unwrap_or_default());
                if name.is_empty() {
                    return Err("focus_profile_unavailable");
                }
                let mut profile = BTreeMap::new();
                // A ordem acompanha a ajuda do editor. Campos vazios herdam o padrão do Pomodoro.
                for (key, value) in ["focus", "break", "longEvery", "longBreak"]
                    .into_iter()
                    .zip(fields)
                {
                    profile.insert(key.to_owned(), value.to_owned());
                }
                self.plan = Plan::from_options(&profile)?;
                self.completed = 0;
                self.profile = name;
                Ok(())
            }
            _ => Err("focus_invalid_phase_transition"),
        }
    }

    /// Limpa a seleção de perfil apenas entre sessões. A próxima partida volta a ler seu cartão.
    pub fn clear_profile(&mut self, now: i64) -> Result<(), &'static str> {
        if self.engine.clock(now).0 != FocusPhaseV1::Ready {
            return Err("focus_invalid_phase_transition");
        }
        self.profile.clear();
        self.plan = Plan::from_options(&BTreeMap::new())?;
        self.completed = 0;
        Ok(())
    }

    /// Avança a sessão no tick existente. Emite uma mensagem apenas quando termina uma etapa.
    pub fn tick(&mut self, now: i64, day: &str, time: &str) -> Option<&'static str> {
        let cue = self.engine.tick(now, day, time).cue?;
        self.cue = self.cue.saturating_add(1);
        self.cue_volume = self.plan.volume;
        if !self.plan.sequence.is_empty() {
            let _ = self.advance_sequence(now);
        } else if cue.kind == FocusCueKindV1::FocusCompleted {
            self.completed = self.completed.saturating_add(1);
            let long = self.plan.long_every > 0 && self.completed % self.plan.long_every == 0;
            self.engine.prepare_panel_break(
                if long { self.plan.long } else { self.plan.rest },
                long,
                now,
            );
        }
        Some(match cue.kind {
            FocusCueKindV1::FocusCompleted => "Foco concluído",
            FocusCueKindV1::BreakCompleted => "Pausa concluída",
        })
    }

    /// Avança para a próxima etapa da sequência. `now` ancora o prazo do novo bloco.
    fn advance_sequence(&mut self, now: i64) -> Result<(), &'static str> {
        self.step += 1;
        if self.step == self.plan.sequence.len() {
            self.step = 0;
            self.round = self.round.saturating_add(1);
            if self.plan.rounds > 0 && self.round >= self.plan.rounds {
                if matches!(
                    self.engine.clock(now).0,
                    FocusPhaseV1::ShortBreak | FocusPhaseV1::LongBreak
                ) {
                    self.engine.skip_break()?;
                }
                return Ok(());
            }
        }
        match self.plan.sequence[self.step] {
            Step::Focus(minutes) => {
                self.engine
                    .start_focus(now, Some(&self.profile), Some(minutes))
            }
            Step::Break(minutes, long) => {
                self.engine.prepare_panel_break(minutes, long, now);
                Ok(())
            }
        }
    }
}
