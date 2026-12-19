//! Troca automática de páginas do Painel: regras "ir para página", retorno à inicial e bloqueio manual.
//!
//! Módulo puro (somente `std`): recebe o relógio e os dados por parâmetro para ser testável isoladamente.

use std::collections::{BTreeMap, BTreeSet};

/// Preferências de "Páginas & Retorno" usadas em cada avaliação.
#[derive(Debug, Clone)]
pub struct PagingSettings {
    /// Página inicial para onde o retorno automático leva.
    pub home_page: String,
    /// Segundos sem toque até voltar à inicial (`0` desativa).
    pub idle_return_sec: u32,
    /// Contagem regressiva padrão antes de uma regra trocar a página.
    pub switch_countdown_sec: u32,
    /// Segundos após um toque em que nenhuma troca automática acontece.
    pub touch_grace_sec: u32,
    /// Segundos mínimos em uma página antes de outra troca automática.
    pub min_dwell_sec: u32,
}

/// Regra "ir para página" cujo gatilho está ativo agora.
#[derive(Debug, Clone)]
pub struct PagingRule {
    /// Identificador da regra.
    pub id: String,
    /// Página de destino.
    pub page_id: String,
    /// Prioridade relativa; o maior número vence.
    pub priority: u8,
    /// Contagem própria da regra; `None` usa a preferência geral.
    pub countdown_sec: Option<u32>,
    /// Quando `true`, volta à página anterior assim que o gatilho terminar.
    pub while_active: bool,
    /// Minutos de descanso entre dois disparos da mesma regra.
    pub cooldown_min: u32,
}

/// Troca aguardando o fim da contagem regressiva.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PendingSwitch {
    /// Regra que pediu a troca.
    pub rule_id: String,
    /// Página de destino.
    pub page_id: String,
    /// Instante UNIX em que a troca acontece.
    pub fire_at: i64,
}

/// Regra que trouxe o aparelho para a página atual.
#[derive(Debug, Clone)]
struct RuleOwner {
    /// Identificador da regra dona da página.
    rule_id: String,
    /// Página aberta pela regra.
    page_id: String,
    /// Página que estava aberta antes da regra.
    origin_page: String,
    /// Prioridade da regra, para impedir que uma menor tome o lugar.
    priority: u8,
    /// Se a página deve ser devolvida quando o gatilho terminar.
    while_active: bool,
    /// Instante da troca, para saber se houve toque depois dela.
    switched_at: i64,
}

/// Resultado de uma avaliação.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PagingOutcome {
    /// Nada mudou.
    Unchanged,
    /// A contagem ou o bloqueio mudou; os aparelhos precisam ser avisados.
    StatusChanged,
    /// A página deve ser trocada para o identificador informado.
    Switch(String),
}

/// Memória entre avaliações.
#[derive(Debug, Clone, Default)]
pub struct PagingState {
    /// Último toque ou navegação manual.
    last_interaction: Option<i64>,
    /// Última troca de página, manual ou automática.
    last_change: Option<i64>,
    /// Contagem regressiva em andamento.
    pending: Option<PendingSwitch>,
    /// Fim do bloqueio manual.
    hold_until: Option<i64>,
    /// Regra dona da página atual.
    owner: Option<RuleOwner>,
    /// Regras já atendidas (ou recusadas) enquanto o gatilho continua ativo.
    handled: BTreeSet<String>,
    /// Último disparo de cada regra, para o descanso.
    fired_at: BTreeMap<String, i64>,
}

/// Segundos decorridos desde `since`, ou um valor enorme quando nunca aconteceu.
fn elapsed(now: i64, since: Option<i64>) -> i64 {
    since.map_or(i64::MAX, |t| now.saturating_sub(t))
}

impl PagingState {
    /// Contagem em andamento, se houver.
    pub fn pending(&self) -> Option<&PendingSwitch> {
        self.pending.as_ref()
    }

    /// Segundos restantes do bloqueio manual, ou `None` quando destravado.
    ///
    /// # Parâmetros
    /// - `now`: instante UNIX atual (entrada).
    pub fn hold_remaining(&self, now: i64) -> Option<i64> {
        self.hold_until
            .map(|until| until - now)
            .filter(|left| *left > 0)
    }

    /// Registra um toque na tela e cancela a contagem em andamento.
    ///
    /// # Parâmetros
    /// - `now`: instante UNIX atual (entrada).
    ///
    /// # Retorno
    /// `true` quando havia uma contagem cancelada.
    pub fn note_interaction(&mut self, now: i64) -> bool {
        self.last_interaction = Some(now);
        match self.pending.take() {
            Some(pending) => {
                // Quem tocou recusou esta troca: a regra só volta a valer depois de desativar.
                self.handled.insert(pending.rule_id);
                true
            }
            None => false,
        }
    }

    /// Registra uma navegação feita pela pessoa (celular ou computador).
    ///
    /// # Parâmetros
    /// - `now`: instante UNIX atual (entrada).
    pub fn note_manual_change(&mut self, now: i64) {
        self.note_interaction(now);
        self.last_change = Some(now);
        self.owner = None;
    }

    /// Trava ou destrava a página atual.
    ///
    /// # Parâmetros
    /// - `now`: instante UNIX atual (entrada).
    /// - `hold_max_min`: duração máxima do bloqueio em minutos; `0` desativa o recurso (entrada).
    ///
    /// # Retorno
    /// Segundos de bloqueio quando travou, ou `None` quando destravou ou o recurso está desativado.
    pub fn toggle_hold(&mut self, now: i64, hold_max_min: u32) -> Option<i64> {
        self.last_interaction = Some(now);
        if self.hold_remaining(now).is_some() || hold_max_min == 0 {
            self.hold_until = None;
            return None;
        }
        if let Some(pending) = self.pending.take() {
            self.handled.insert(pending.rule_id);
        }
        let seconds = i64::from(hold_max_min) * 60;
        self.hold_until = Some(now + seconds);
        Some(seconds)
    }

    /// Decide se a página deve mudar agora.
    ///
    /// # Parâmetros
    /// - `now`: instante UNIX atual (entrada).
    /// - `settings`: preferências de "Páginas & Retorno" (entrada).
    /// - `active_page`: página exibida no momento (entrada).
    /// - `page_idle_return`: retorno próprio da página atual: `default`, `30`, `180` ou `never` (entrada).
    /// - `rules`: regras "ir para página" com gatilho ativo, já filtradas para páginas existentes (entrada).
    ///
    /// # Retorno
    /// O que mudou; em `Switch`, o chamador aplica a página.
    pub fn tick(
        &mut self,
        now: i64,
        settings: &PagingSettings,
        active_page: &str,
        page_idle_return: &str,
        rules: &[PagingRule],
    ) -> PagingOutcome {
        let mut status_changed = false;
        if self.hold_until.is_some_and(|until| now >= until) {
            self.hold_until = None;
            // O tempo de inatividade passa a contar do fim do bloqueio.
            self.last_interaction = Some(now);
            status_changed = true;
        }

        // Regras desativadas podem voltar a disparar numa próxima ativação.
        self.handled.retain(|id| rules.iter().any(|r| &r.id == id));

        if self
            .pending
            .as_ref()
            .is_some_and(|p| !rules.iter().any(|r| r.id == p.rule_id))
        {
            self.pending = None;
            status_changed = true;
        }

        let idle = |status_changed: bool| {
            if status_changed {
                PagingOutcome::StatusChanged
            } else {
                PagingOutcome::Unchanged
            }
        };

        if self.hold_until.is_some() {
            return idle(status_changed);
        }

        let owner_active = self
            .owner
            .as_ref()
            .is_some_and(|o| o.while_active && rules.iter().any(|r| r.id == o.rule_id));
        let owner_priority = self
            .owner
            .as_ref()
            .filter(|_| owner_active)
            .map_or(0, |o| o.priority);

        // Maior prioridade entre as regras ainda não atendidas; no empate, vale a ordem da lista.
        let mut candidate: Option<&PagingRule> = None;
        for rule in rules {
            if self.handled.contains(&rule.id) || rule.priority < owner_priority {
                continue;
            }
            let resting = self
                .fired_at
                .get(&rule.id)
                .is_some_and(|at| now - at < i64::from(rule.cooldown_min) * 60);
            if resting {
                continue;
            }
            if candidate.map_or(true, |best| rule.priority > best.priority) {
                candidate = Some(rule);
            }
        }

        let touch_ok = elapsed(now, self.last_interaction) >= i64::from(settings.touch_grace_sec);
        let dwell_ok = elapsed(now, self.last_change) >= i64::from(settings.min_dwell_sec);

        // Uma contagem já iniciada termina, a menos que apareça regra mais importante.
        if let Some(pending) = self.pending.clone() {
            let pending_priority = rules
                .iter()
                .find(|r| r.id == pending.rule_id)
                .map_or(0, |r| r.priority);
            let outranked =
                candidate.is_some_and(|c| c.id != pending.rule_id && c.priority > pending_priority);
            if !outranked {
                if now < pending.fire_at {
                    return idle(status_changed);
                }
                self.pending = None;
                if let Some(rule) = rules.iter().find(|r| r.id == pending.rule_id) {
                    return self.apply_rule(now, rule, active_page);
                }
                return PagingOutcome::StatusChanged;
            }
            self.pending = None;
            status_changed = true;
        }

        if let Some(rule) = candidate {
            if rule.page_id == active_page {
                // Já está na página: a regra passa a ser dona sem precisar trocar.
                self.handled.insert(rule.id.clone());
                if !owner_active {
                    self.owner = None;
                }
            } else if touch_ok && dwell_ok {
                let countdown = rule.countdown_sec.unwrap_or(settings.switch_countdown_sec);
                if countdown == 0 {
                    return self.apply_rule(now, rule, active_page);
                }
                self.pending = Some(PendingSwitch {
                    rule_id: rule.id.clone(),
                    page_id: rule.page_id.clone(),
                    fire_at: now + i64::from(countdown),
                });
                return PagingOutcome::StatusChanged;
            }
            return idle(status_changed);
        }

        if !touch_ok {
            return idle(status_changed);
        }

        // Gatilho "enquanto ativo" terminou: devolve a página anterior, se ninguém mexeu.
        if let Some(owner) = self.owner.clone() {
            if owner.while_active && !owner_active {
                let untouched = self
                    .last_interaction
                    .map_or(true, |t| t < owner.switched_at);
                if owner.page_id != active_page || !untouched {
                    self.owner = None;
                } else if dwell_ok {
                    self.owner = None;
                    self.last_change = Some(now);
                    return PagingOutcome::Switch(owner.origin_page);
                } else {
                    return idle(status_changed);
                }
            }
        }

        if owner_active || active_page == settings.home_page {
            return idle(status_changed);
        }
        let idle_limit = match page_idle_return {
            "never" => 0,
            "30" => 30,
            "180" => 180,
            _ => settings.idle_return_sec,
        };
        let still = elapsed(now, self.last_interaction).min(elapsed(now, self.last_change));
        // Sem nenhum registro ainda, começa a contar agora em vez de saltar imediatamente.
        if still == i64::MAX {
            self.last_change = Some(now);
            return idle(status_changed);
        }
        if idle_limit > 0 && still >= i64::from(idle_limit) {
            self.owner = None;
            self.last_change = Some(now);
            return PagingOutcome::Switch(settings.home_page.clone());
        }
        idle(status_changed)
    }

    /// Executa a troca pedida por uma regra, lembrando de onde veio.
    fn apply_rule(&mut self, now: i64, rule: &PagingRule, active_page: &str) -> PagingOutcome {
        self.handled.insert(rule.id.clone());
        self.fired_at.insert(rule.id.clone(), now);
        if rule.page_id == active_page {
            return PagingOutcome::StatusChanged;
        }
        // Regras em sequência devolvem para a página em que a pessoa estava antes da primeira.
        let origin_page = self
            .owner
            .as_ref()
            .filter(|o| o.page_id == active_page)
            .map_or_else(|| active_page.to_owned(), |o| o.origin_page.clone());
        self.owner = Some(RuleOwner {
            rule_id: rule.id.clone(),
            page_id: rule.page_id.clone(),
            origin_page,
            priority: rule.priority,
            while_active: rule.while_active,
            switched_at: now,
        });
        self.last_change = Some(now);
        PagingOutcome::Switch(rule.page_id.clone())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Preferências iguais aos padrões de fábrica do Painel.
    fn settings() -> PagingSettings {
        PagingSettings {
            home_page: "home".into(),
            idle_return_sec: 90,
            switch_countdown_sec: 3,
            touch_grace_sec: 20,
            min_dwell_sec: 15,
        }
    }

    /// Regra de exemplo com contagem padrão.
    fn rule(id: &str, page: &str, priority: u8, while_active: bool) -> PagingRule {
        PagingRule {
            id: id.into(),
            page_id: page.into(),
            priority,
            countdown_sec: None,
            while_active,
            cooldown_min: 0,
        }
    }

    /// Aparelho simulado: aplica as trocas pedidas, um passo por segundo.
    struct Device {
        state: PagingState,
        page: String,
        now: i64,
    }

    impl Device {
        fn new(page: &str) -> Self {
            Self {
                state: PagingState::default(),
                page: page.into(),
                now: 1_000,
            }
        }

        fn run(&mut self, seconds: i64, set: &PagingSettings, idle: &str, rules: &[PagingRule]) {
            for _ in 0..seconds {
                self.now += 1;
                if let PagingOutcome::Switch(p) =
                    self.state.tick(self.now, set, &self.page, idle, rules)
                {
                    self.page = p;
                }
            }
        }

        fn goto(&mut self, page: &str) {
            self.state.note_manual_change(self.now);
            self.page = page.into();
        }
    }

    #[test]
    fn countdown_then_switch_and_return_when_trigger_ends() {
        let mut d = Device::new("home");
        let r = [rule("r1", "agents", 5, true)];
        d.run(1, &settings(), "default", &r);
        assert_eq!(d.page, "home");
        assert_eq!(d.state.pending().unwrap().page_id, "agents");
        d.run(2, &settings(), "default", &r);
        assert_eq!(d.page, "home");
        d.run(1, &settings(), "default", &r);
        assert_eq!(d.page, "agents");
        // Enquanto o gatilho vale, o retorno por inatividade não tira da página.
        d.run(300, &settings(), "default", &r);
        assert_eq!(d.page, "agents");
        d.run(1, &settings(), "default", &[]);
        assert_eq!(d.page, "home");
    }

    #[test]
    fn zero_countdown_switches_at_once() {
        let mut d = Device::new("home");
        let mut set = settings();
        set.switch_countdown_sec = 0;
        d.run(1, &set, "default", &[rule("r1", "agents", 5, true)]);
        assert_eq!(d.page, "agents");
    }

    #[test]
    fn touch_grace_delays_rule() {
        let mut d = Device::new("home");
        d.state.note_interaction(d.now);
        let r = [rule("r1", "agents", 5, true)];
        d.run(19, &settings(), "default", &r);
        assert!(d.state.pending().is_none());
        d.run(1, &settings(), "default", &r);
        assert!(d.state.pending().is_some());
    }

    #[test]
    fn touching_during_countdown_cancels_until_trigger_rearms() {
        let mut d = Device::new("home");
        let r = [rule("r1", "agents", 5, true)];
        d.run(1, &settings(), "default", &r);
        assert!(d.state.note_interaction(d.now));
        d.run(120, &settings(), "default", &r);
        assert_eq!(d.page, "home");
        d.run(1, &settings(), "default", &[]);
        d.run(4, &settings(), "default", &r);
        assert_eq!(d.page, "agents");
    }

    #[test]
    fn min_dwell_holds_the_next_rule() {
        let mut d = Device::new("home");
        let mut set = settings();
        set.switch_countdown_sec = 0;
        let a = rule("a", "agents", 5, false);
        let b = rule("b", "music", 6, false);
        d.run(1, &set, "default", &[a.clone()]);
        assert_eq!(d.page, "agents");
        d.run(14, &set, "default", &[a.clone(), b.clone()]);
        assert_eq!(d.page, "agents");
        d.run(1, &set, "default", &[a, b]);
        assert_eq!(d.page, "music");
    }

    #[test]
    fn lower_priority_waits_for_the_owner() {
        let mut d = Device::new("home");
        let a = rule("a", "agents", 5, true);
        let b = rule("b", "focus", 4, true);
        d.run(5, &settings(), "default", &[a.clone()]);
        d.run(60, &settings(), "default", &[a.clone(), b.clone()]);
        assert_eq!(d.page, "agents");
        d.run(10, &settings(), "default", &[b.clone()]);
        assert_eq!(d.page, "focus");
        d.run(20, &settings(), "default", &[]);
        assert_eq!(d.page, "home");
    }

    #[test]
    fn manual_navigation_wins_over_a_rule_still_active() {
        let mut d = Device::new("home");
        let r = [rule("r1", "agents", 5, true)];
        d.run(5, &settings(), "never", &r);
        d.goto("music");
        d.run(600, &settings(), "never", &r);
        assert_eq!(d.page, "music");
        d.run(5, &settings(), "never", &[]);
        assert_eq!(d.page, "music");
    }

    #[test]
    fn idle_return_respects_global_and_page_values() {
        for (page_value, stays) in [("default", 89), ("30", 29), ("180", 179)] {
            let mut d = Device::new("home");
            d.goto("music");
            d.run(stays, &settings(), page_value, &[]);
            assert_eq!(d.page, "music", "{page_value}");
            d.run(1, &settings(), page_value, &[]);
            assert_eq!(d.page, "home", "{page_value}");
        }
        let mut d = Device::new("home");
        d.goto("music");
        d.run(4_000, &settings(), "never", &[]);
        assert_eq!(d.page, "music");
        let mut off = settings();
        off.idle_return_sec = 0;
        d.run(4_000, &off, "default", &[]);
        assert_eq!(d.page, "music");
    }

    #[test]
    fn touching_restarts_idle_timer() {
        let mut d = Device::new("home");
        d.goto("music");
        d.run(80, &settings(), "default", &[]);
        d.state.note_interaction(d.now);
        d.run(89, &settings(), "default", &[]);
        assert_eq!(d.page, "music");
        d.run(1, &settings(), "default", &[]);
        assert_eq!(d.page, "home");
    }

    #[test]
    fn hold_blocks_everything_until_it_expires_or_is_released() {
        let mut d = Device::new("home");
        d.goto("music");
        assert_eq!(d.state.toggle_hold(d.now, 30), Some(1_800));
        let r = [rule("r1", "agents", 9, true)];
        d.run(1_799, &settings(), "default", &r);
        assert_eq!(d.page, "music");
        d.run(30, &settings(), "default", &r);
        assert_eq!(d.page, "agents");
        d.state.toggle_hold(d.now, 30);
        assert_eq!(d.state.toggle_hold(d.now, 30), None);
        assert!(d.state.hold_remaining(d.now).is_none());
        assert_eq!(d.state.toggle_hold(d.now, 0), None);
    }

    #[test]
    fn cooldown_blocks_refire() {
        let mut d = Device::new("home");
        let mut set = settings();
        set.switch_countdown_sec = 0;
        set.min_dwell_sec = 0;
        let mut r = rule("r1", "agents", 5, true);
        r.cooldown_min = 1;
        d.run(1, &set, "default", &[r.clone()]);
        d.run(1, &set, "default", &[]);
        assert_eq!(d.page, "home");
        d.run(30, &set, "default", &[r.clone()]);
        assert_eq!(d.page, "home");
        d.run(40, &set, "default", &[r]);
        assert_eq!(d.page, "agents");
    }

    #[test]
    fn first_tick_on_other_page_does_not_jump_home() {
        let mut d = Device::new("music");
        d.run(1, &settings(), "default", &[]);
        assert_eq!(d.page, "music");
    }
}
