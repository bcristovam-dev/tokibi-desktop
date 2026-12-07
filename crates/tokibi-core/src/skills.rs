use std::collections::{BTreeMap, BTreeSet};
use tokibi_contracts::skills::{
    ActivePerksSummaryV1, CompanionReactionKindV1, DailyBountyCategoryV1, DailyBountyV1,
    FlowComboSnapshotV1, PersistedBountyProgressV1, PersistedTrackProgressV1,
    SkillNodeSnapshotV1, SkillNodeStateV1, SkillPrerequisiteV1, SkillTrackGroupV1,
    SkillTrackIdV1, SkillTrackSnapshotV1, SkillsActivityItemV1, SkillsPersistedDataV1,
    SkillsProfileModeV1, SkillsRewardEventV1, SkillsRewardSourceV1, SkillsSnapshotV1,
    VitalityBuffSnapshotV1, SKILLS_CONTRACT_ID, SKILLS_MAX_PROCESSED_KEYS,
    SKILLS_MAX_RECENT_ACTIVITY, SKILLS_REWARD_CONTRACT_ID, SKILLS_SCHEMA_VERSION,
};

/// Definição estática da geometria e pré-requisitos de cada um dos 10 nós da árvore RPG em DAG.
struct NodeLayoutSpec {
    id: &'static str,
    tier: u8,
    x: f32,
    y: f32,
    max_rank: u8,
    cost: u8,
    prerequisites: &'static [(&'static str, u8)],
}

/// Definição estática de metadados e títulos de habilidades de cada uma das 12 trilhas.
struct TrackCatalogSpec {
    id: SkillTrackIdV1,
    name: &'static str,
    short_name: &'static str,
    subtitle: &'static str,
    icon: &'static str,
    accent_color: &'static str,
    node_titles: [&'static str; 10],
}

const NODE_LAYOUT: [NodeLayoutSpec; 10] = [
    NodeLayoutSpec {
        id: "skill_1",
        tier: 1,
        x: 48.0,
        y: 312.0,
        max_rank: 5,
        cost: 1,
        prerequisites: &[],
    },
    NodeLayoutSpec {
        id: "skill_2",
        tier: 2,
        x: 356.0,
        y: 156.0,
        max_rank: 5,
        cost: 1,
        prerequisites: &[("skill_1", 1)],
    },
    NodeLayoutSpec {
        id: "skill_3",
        tier: 2,
        x: 356.0,
        y: 472.0,
        max_rank: 5,
        cost: 1,
        prerequisites: &[("skill_1", 1)],
    },
    NodeLayoutSpec {
        id: "skill_4",
        tier: 3,
        x: 668.0,
        y: 72.0,
        max_rank: 5,
        cost: 1,
        prerequisites: &[("skill_2", 1)],
    },
    NodeLayoutSpec {
        id: "skill_5",
        tier: 3,
        x: 668.0,
        y: 312.0,
        max_rank: 5,
        cost: 1,
        prerequisites: &[("skill_2", 1)],
    },
    NodeLayoutSpec {
        id: "skill_6",
        tier: 3,
        x: 668.0,
        y: 552.0,
        max_rank: 5,
        cost: 1,
        prerequisites: &[("skill_3", 1)],
    },
    NodeLayoutSpec {
        id: "skill_7",
        tier: 4,
        x: 984.0,
        y: 72.0,
        max_rank: 5,
        cost: 1,
        prerequisites: &[("skill_4", 1)],
    },
    NodeLayoutSpec {
        id: "skill_8",
        tier: 4,
        x: 984.0,
        y: 312.0,
        max_rank: 5,
        cost: 1,
        prerequisites: &[("skill_5", 1)],
    },
    NodeLayoutSpec {
        id: "skill_9",
        tier: 4,
        x: 984.0,
        y: 552.0,
        max_rank: 5,
        cost: 1,
        prerequisites: &[("skill_6", 1)],
    },
    NodeLayoutSpec {
        id: "skill_10",
        tier: 5,
        x: 1300.0,
        y: 312.0,
        max_rank: 5,
        cost: 1,
        prerequisites: &[("skill_9", 1)],
    },
];

const TRACK_CATALOG: [TrackCatalogSpec; 12] = [
    TrackCatalogSpec {
        id: SkillTrackIdV1::FocusMastery,
        name: "Foco & Maestria",
        short_name: "Foco",
        subtitle: "Atenção sustentada e blocos de trabalho profundo no PC",
        icon: "◷",
        accent_color: "#59aaff",
        node_titles: [
            "Atenção Plena",
            "Blocos de 50 min",
            "Retomada Rápida",
            "Ritmo Profundo",
            "Fôlego Mental",
            "Escudo Anti-Distração",
            "Mente Inabalável",
            "Fluxo Constante",
            "Clareza de Sessão",
            "Mestre do Foco",
        ],
    },
    TrackCatalogSpec {
        id: SkillTrackIdV1::VitalityErgonomics,
        name: "Vitalidade & Ergonomia",
        short_name: "Vitalidade",
        subtitle: "Hidratação, visão 20-20-20, postura e pausas reais longe da tela",
        icon: "⌁",
        accent_color: "#59aaff",
        node_titles: [
            "Consciência Corporal",
            "Hidratação Ativa",
            "Visão 20-20-20",
            "Buff Vitalidade Estendido",
            "Combo Equilibrado",
            "Postura & Alongamento",
            "Pausa Real Recuperada",
            "Ciclo de Energia",
            "Recuperação Ocular",
            "Guardião da Energia",
        ],
    },
    TrackCatalogSpec {
        id: SkillTrackIdV1::OrganizationFlow,
        name: "Organização & Fluxo",
        short_name: "Organização",
        subtitle: "Planejamento diário, revisão e constância sem falhas",
        icon: "✦",
        accent_color: "#64d695",
        node_titles: [
            "Prioridade Clara",
            "Fechamento Diário",
            "Checklist Enxuto",
            "Escudo de Ofensiva",
            "Revisão Semanal",
            "Cadência Previsível",
            "Metas Verificáveis",
            "Ritmo Sustentado",
            "Mapa de Entregas",
            "Arquiteto de Rotina",
        ],
    },
    TrackCatalogSpec {
        id: SkillTrackIdV1::CreationStudy,
        name: "Criação & Estudo",
        short_name: "Criação",
        subtitle: "Leitura, escrita, design, pesquisa e aprendizado contínuo",
        icon: "✎",
        accent_color: "#d8b374",
        node_titles: [
            "Curiosidade Ativa",
            "Leitura Focada",
            "Síntese & Notas",
            "Acervo Vivo",
            "Prática Deliberada",
            "Repertório Aplicado",
            "Critério Estético",
            "Profundidade Criativa",
            "Visão Sistêmica",
            "Mestre Aprendiz",
        ],
    },
    TrackCatalogSpec {
        id: SkillTrackIdV1::AgilityStealth,
        name: "Agilidade & Foco",
        short_name: "Agilidade",
        subtitle: "Sprints curtos, atalhos velozes e defesa contra interrupções",
        icon: "⚡",
        accent_color: "#59aaff",
        node_titles: [
            "Entrada Silenciosa",
            "Sprint Tático",
            "Ritmo Leve",
            "Desbloqueio Rápido",
            "Janela Blindada",
            "Precisão Cirúrgica",
            "Sinal Limpo",
            "Corte de Ruído",
            "Passo Ágil",
            "Contrato Selado",
        ],
    },
    TrackCatalogSpec {
        id: SkillTrackIdV1::StrategyTracking,
        name: "Metas & Rota",
        short_name: "Metas",
        subtitle: "Rastreamento de objetivos, bússola diária e precisão na rota",
        icon: "⌖",
        accent_color: "#58d6a0",
        node_titles: [
            "Passo Constante",
            "Bússola Diária",
            "Foco Camuflado",
            "Recarga Natural",
            "Visão de Campo",
            "Tensão Focada",
            "Sequência Tripla",
            "Defesa de Rota",
            "Alvo Certeiro",
            "Mestre da Trilha",
        ],
    },
    TrackCatalogSpec {
        id: SkillTrackIdV1::ResilienceArchive,
        name: "Retomada & Tempo",
        short_name: "Retomada",
        subtitle: "Recuperação de contexto, gestão do tempo e reinício disciplinado",
        icon: "⌛",
        accent_color: "#64d695",
        node_titles: [
            "Memória Viva",
            "Coleta Rápida",
            "Arquivo Seguro",
            "Pulso Longo",
            "Registro Antigo",
            "Pilar de Tempo",
            "Resgate de Contexto",
            "Ciclo Contínuo",
            "Ampulheta Plena",
            "Guardião do Tempo",
        ],
    },
    TrackCatalogSpec {
        id: SkillTrackIdV1::Developer,
        name: "Desenvolvedor",
        short_name: "Dev",
        subtitle: "Especialização em criação de software",
        icon: "⌘",
        accent_color: "#e8895a",
        node_titles: [
            "Código Limpo",
            "Git Fluente",
            "APIs Confiáveis",
            "Documentação Viva",
            "Refatoração",
            "Testes de Unidade",
            "Design System",
            "Arquitetura",
            "Observabilidade",
            "Mestre do Código",
        ],
    },
    TrackCatalogSpec {
        id: SkillTrackIdV1::Qa,
        name: "QA & Qualidade",
        short_name: "QA",
        subtitle: "Especialização em confiança e testes",
        icon: "✓",
        accent_color: "#59aaff",
        node_titles: [
            "Casos de Teste",
            "Regressão",
            "Automação",
            "Cobertura",
            "Qualidade de API",
            "Testes E2E",
            "Performance",
            "Acessibilidade",
            "Estratégia de Testes",
            "Guardião da Qualidade",
        ],
    },
    TrackCatalogSpec {
        id: SkillTrackIdV1::DataAnalyst,
        name: "Analista de Dados",
        short_name: "Dados",
        subtitle: "Especialização em dados úteis e confiáveis",
        icon: "◫",
        accent_color: "#64d695",
        node_titles: [
            "SQL Essencial",
            "Modelagem",
            "Dashboards",
            "Métricas",
            "Storytelling",
            "Qualidade de Dados",
            "ETL",
            "Análise Exploratória",
            "Forecast",
            "Mestre dos Dados",
        ],
    },
    TrackCatalogSpec {
        id: SkillTrackIdV1::SoftwareEngineer,
        name: "Engenheiro de Software",
        short_name: "Sistemas",
        subtitle: "Especialização em plataformas e arquitetura",
        icon: "⌬",
        accent_color: "#86b8ea",
        node_titles: [
            "Builds",
            "Automação",
            "CI/CD",
            "Infraestrutura",
            "Performance",
            "Escalabilidade",
            "Observabilidade",
            "Resiliência",
            "Segurança de Plataforma",
            "Arquiteto de Sistemas",
        ],
    },
    TrackCatalogSpec {
        id: SkillTrackIdV1::Security,
        name: "Segurança da Informação",
        short_name: "Segurança",
        subtitle: "Especialização em proteção e prevenção",
        icon: "⬡",
        accent_color: "#ef7679",
        node_titles: [
            "Superfície de Ataque",
            "SAST",
            "DAST",
            "Autenticação",
            "OWASP",
            "Triagem",
            "Segredos",
            "Threat Modeling",
            "Resposta a Incidentes",
            "Mestre CyberSecs",
        ],
    },
];

/// Motor puro e determinístico do módulo Skills (Guilda Tokibi).
///
/// Mantém o perfil do usuário, curvas de XP, multiplicadores de vitalidade/combo/ofensiva,
/// contratos diários adaptativos, árvores DAG e efeitos reais de perks desbloqueados.
pub struct SkillsEngine {
    data: SkillsPersistedDataV1,
}

impl SkillsEngine {
    /// Inicializa o motor a partir dos dados persistidos (ou cria um perfil inicial limpo).
    ///
    /// # Parâmetros
    /// - `persisted`: estado opcional carregado do disco; quando `None`, inicia no nível 1 com trilhas zeradas.
    /// - `today_date`: data local atual no formato `YYYY-MM-DD` usada para alinhar contratos do dia.
    /// - `now_epoch`: instante Unix atual em segundos para avaliar decaimento do combo/buff.
    pub fn from_persisted(
        persisted: Option<SkillsPersistedDataV1>,
        today_date: &str,
        now_epoch: i64,
    ) -> Self {
        let mut data = match persisted {
            Some(existing) if existing.schema_version == SKILLS_SCHEMA_VERSION => existing,
            _ => default_persisted_data(today_date),
        };
        normalize_persisted_data(&mut data, today_date, now_epoch);
        Self { data }
    }

    /// Exporta uma cópia pronta para gravação atômica no disco.
    pub fn to_persisted(&self) -> SkillsPersistedDataV1 {
        self.data.clone()
    }

    /// Constrói o snapshot completo consumido pela janela principal, Top Notch e `notch-widget`.
    ///
    /// # Parâmetros
    /// - `today_date`: data local (`YYYY-MM-DD`) para rolar contratos caso o dia tenha virado.
    /// - `now_epoch`: timestamp Unix em segundos para calcular tempo restante de buff e combo.
    pub fn snapshot(&mut self, today_date: &str, now_epoch: i64) -> SkillsSnapshotV1 {
        self.rollover_day_if_needed(today_date);
        self.apply_combo_decay(now_epoch);

        let perks = self.compute_active_perks();
        let vitality_remaining_sec = (self.data.vitality_expires_at_epoch - now_epoch).max(0);
        let vitality_active = vitality_remaining_sec > 0;
        let vitality_minutes = if vitality_active {
            ((vitality_remaining_sec + 59) / 60) as u32
        } else {
            0
        };

        let combo_bonus_percent = u32::from(self.data.combo_tier.saturating_sub(1)) * 10;
        let combo_multiplier = 1.0 + f32::from(self.data.combo_tier.saturating_sub(1)) * 0.1;
        let combo_decay_minutes = if self.data.combo_tier > 1 {
            let last_health = self.data.last_health_epoch.max(self.data.last_work_epoch);
            let decay_secs = i64::from(perks.combo_decay_minutes) * 60;
            let remaining = (last_health + decay_secs - now_epoch).max(0);
            ((remaining + 59) / 60) as u32
        } else {
            0
        };

        let streak_bonus_percent = (self.data.streak_days * 2).min(15);

        let tracks = TRACK_CATALOG
            .iter()
            .filter(|spec| {
                self.data.profile_mode == SkillsProfileModeV1::Developer
                    || spec.id.is_universal()
            })
            .map(|spec| self.build_track_snapshot(spec))
            .collect();

        SkillsSnapshotV1 {
            contract: SKILLS_CONTRACT_ID,
            schema_version: SKILLS_SCHEMA_VERSION,
            profile_mode: self.data.profile_mode,
            base_level: self.data.base_level,
            base_current_xp: self.data.base_current_xp,
            base_next_level_xp: base_xp_threshold(self.data.base_level),
            active_title: resolve_journey_title(self.data.base_level, self.data.profile_mode),
            streak_days: self.data.streak_days,
            streak_bonus_percent,
            pinned_track: self.data.pinned_track,
            vitality_buff: VitalityBuffSnapshotV1 {
                is_active: vitality_active,
                bonus_percent: if vitality_active { 15 } else { 0 },
                remaining_minutes: vitality_minutes,
            },
            flow_combo: FlowComboSnapshotV1 {
                tier: self.data.combo_tier,
                multiplier: combo_multiplier,
                bonus_percent: combo_bonus_percent,
                decay_remaining_minutes: combo_decay_minutes,
            },
            active_perks: perks,
            daily_bounties: self.build_daily_bounties(),
            tracks,
            recent_activity: self.data.recent_activity.clone(),
        }
    }

    /// Alterna entre `General` (7 trilhas universais) e `Developer` (ambos os grupos ativos).
    ///
    /// # Parâmetros
    /// - `mode`: novo modo escolhido pelo usuário; todo progresso das trilhas ocultadas é mantido.
    /// - `today_date`: data local (`YYYY-MM-DD`) usada na atualização dos contratos adaptativos.
    /// - `now_epoch`: instante Unix em segundos para atualizar snapshot.
    pub fn set_profile_mode(
        &mut self,
        mode: SkillsProfileModeV1,
        today_date: &str,
        now_epoch: i64,
    ) -> SkillsSnapshotV1 {
        self.rollover_day_if_needed(today_date);
        self.data.profile_mode = mode;
        if mode == SkillsProfileModeV1::General && !self.data.pinned_track.is_universal() {
            self.data.pinned_track = SkillTrackIdV1::FocusMastery;
        }
        self.snapshot(today_date, now_epoch)
    }

    /// Define qual trilha receberá drops de SP vindos de contratos diários e rituais.
    ///
    /// # Parâmetros
    /// - `track_id`: identificador fechado da trilha a fixar; deve estar visível no modo de perfil ativo.
    pub fn pin_track(&mut self, track_id: SkillTrackIdV1) -> Result<(), &'static str> {
        if self.data.profile_mode == SkillsProfileModeV1::General && !track_id.is_universal() {
            return Err("skills_track_unavailable_in_general_mode");
        }
        self.data.pinned_track = track_id;
        Ok(())
    }

    /// Investe 1 ponto de habilidade no nó escolhido dentro da trilha informada.
    ///
    /// # Parâmetros
    /// - `track_id`: trilha dona do nó.
    /// - `node_id`: identificador fechado do nó (`skill_1`..=`skill_10`).
    /// - `time_label`: horário local `HH:MM` exibido no histórico recente.
    pub fn invest_skill_point(
        &mut self,
        track_id: SkillTrackIdV1,
        node_id: &str,
        time_label: &str,
    ) -> Result<SkillsRewardEventV1, &'static str> {
        if self.data.profile_mode == SkillsProfileModeV1::General && !track_id.is_universal() {
            return Err("skills_track_unavailable_in_general_mode");
        }
        let spec = find_track_spec(track_id).ok_or("skills_track_not_found")?;
        let node_index = NODE_LAYOUT
            .iter()
            .position(|node| node.id == node_id)
            .ok_or("skills_node_not_found")?;
        let layout = &NODE_LAYOUT[node_index];
        let node_title = spec.node_titles[node_index];

        let track = self
            .data
            .tracks
            .get(&track_id)
            .ok_or("skills_track_not_found")?;
        let current_rank = *track.unlocked_ranks.get(layout.id).unwrap_or(&0);
        if current_rank >= layout.max_rank {
            return Err("skills_node_already_mastered");
        }
        for (req_id, req_rank) in layout.prerequisites {
            let have_rank = *track.unlocked_ranks.get(*req_id).unwrap_or(&0);
            if have_rank < *req_rank {
                return Err("skills_node_prerequisites_unmet");
            }
        }
        if track.available_sp < u32::from(layout.cost) {
            return Err("skills_insufficient_sp");
        }

        let new_rank = current_rank + 1;
        let track_mut = self
            .data
            .tracks
            .get_mut(&track_id)
            .ok_or("skills_track_not_found")?;
        track_mut.available_sp -= u32::from(layout.cost);
        track_mut
            .unlocked_ranks
            .insert(layout.id.to_owned(), new_rank);

        let label = format!("Rank {new_rank} · {node_title}");
        self.push_activity(
            label.clone(),
            format!("{} · {time_label}", spec.short_name),
            "-1 SP".to_owned(),
            SkillsRewardSourceV1::Skill,
        );

        Ok(SkillsRewardEventV1 {
            contract: SKILLS_REWARD_CONTRACT_ID,
            schema_version: SKILLS_SCHEMA_VERSION,
            source_kind: SkillsRewardSourceV1::Skill,
            source_label: label,
            base_xp_gained: 0,
            track_xp_gained: 0,
            target_track: track_id,
            sp_dropped: 0,
            leveled_up: false,
            reaction: CompanionReactionKindV1::Happy,
        })
    }

    /// Zera todos os nós da trilha selecionada e reembolsa 100% dos SP investidos.
    pub fn reset_track(&mut self, track_id: SkillTrackIdV1) -> Result<u32, &'static str> {
        if self.data.profile_mode == SkillsProfileModeV1::General && !track_id.is_universal() {
            return Err("skills_track_unavailable_in_general_mode");
        }
        let track = self
            .data
            .tracks
            .get_mut(&track_id)
            .ok_or("skills_track_not_found")?;
        let refunded = sum_invested_sp(&track.unlocked_ranks);
        if refunded == 0 {
            return Err("skills_track_nothing_to_reset");
        }
        track.available_sp += refunded;
        track.unlocked_ranks.clear();
        Ok(refunded)
    }

    /// Ativa o Prestígio quando todos os 8 nós da trilha atingem o rank máximo (`+5%` XP global permanente).
    pub fn prestige_track(
        &mut self,
        track_id: SkillTrackIdV1,
        time_label: &str,
    ) -> Result<u32, &'static str> {
        if self.data.profile_mode == SkillsProfileModeV1::General && !track_id.is_universal() {
            return Err("skills_track_unavailable_in_general_mode");
        }
        let spec = find_track_spec(track_id).ok_or("skills_track_not_found")?;
        let track = self
            .data
            .tracks
            .get_mut(&track_id)
            .ok_or("skills_track_not_found")?;
        let all_mastered = NODE_LAYOUT.iter().all(|node| {
            track.unlocked_ranks.get(node.id).copied().unwrap_or(0) >= node.max_rank
        });
        if !all_mastered {
            return Err("skills_track_not_fully_mastered");
        }
        track.prestige_rank = track.prestige_rank.saturating_add(1);
        track.unlocked_ranks.clear();
        let next_prestige = track.prestige_rank;
        self.push_activity(
            format!("Prestígio {next_prestige} · {}", spec.name),
            format!("Renascimento · {time_label}"),
            "+5% XP".to_owned(),
            SkillsRewardSourceV1::Skill,
        );
        Ok(next_prestige)
    }

    /// Registra conclusão de um bloco de foco (`focus_engine`), atualiza combo e Contrato 2.
    ///
    /// # Parâmetros
    /// - `event_key`: chave idempotente única do bloco concluído (`focus:<session_id>`).
    /// - `duration_minutes`: duração efetiva concluída em minutos.
    /// - `intention`: texto opcional sanitizado da sessão para rotear à trilha mais coerente.
    /// - `now_epoch`: timestamp Unix atual em segundos.
    /// - `today_date`: data local (`YYYY-MM-DD`).
    /// - `time_label`: horário local (`HH:MM`).
    pub fn record_focus_completion(
        &mut self,
        event_key: &str,
        duration_minutes: u32,
        intention: Option<&str>,
        now_epoch: i64,
        today_date: &str,
        time_label: &str,
    ) -> Option<SkillsRewardEventV1> {
        self.rollover_day_if_needed(today_date);
        if !self.mark_processed_key(event_key) {
            return None;
        }
        self.record_active_day(today_date);
        self.apply_combo_decay(now_epoch);

        let perks = self.compute_active_perks();
        let target_track = resolve_focus_target_track(
            self.data.profile_mode,
            self.data.pinned_track,
            intention,
        );

        let mut raw_base_xp: u64 = if duration_minutes >= 45 { 50 } else { 40 };
        let mut raw_track_xp: u64 = if duration_minutes >= 45 { 45 } else { 35 };
        if duration_minutes >= 45 && perks.long_focus_bonus_percent > 0 {
            let bonus = 1.0 + (perks.long_focus_bonus_percent as f64 / 100.0);
            raw_base_xp = ((raw_base_xp as f64) * bonus).floor() as u64;
            raw_track_xp = ((raw_track_xp as f64) * bonus).floor() as u64;
        }

        // Atualiza Contrato 2 (Produção / Engenharia).
        let prod = self
            .data
            .bounties
            .entry("production".to_owned())
            .or_default();
        let prod_target = if self.data.profile_mode == SkillsProfileModeV1::Developer {
            3
        } else {
            2
        };
        if prod.current < prod_target {
            prod.current += 1;
        }

        // Alternância de trabalho com saúde recente promove o Combo de Fluxo.
        self.advance_combo_from_work(now_epoch, perks.combo_decay_minutes);

        let label = format!("Bloco de foco ({duration_minutes} min)");
        let detail = format!("Foco + Pomodoro · {time_label}");
        Some(self.grant_experience(
            raw_base_xp,
            raw_track_xp,
            target_track,
            0,
            label,
            detail,
            SkillsRewardSourceV1::Focus,
            CompanionReactionKindV1::Forge,
            now_epoch,
        ))
    }

    /// Registra passo/conclusão de ritual de saúde ou hábito (`ritual_engine`) no motor de Skills.
    ///
    /// # Parâmetros
    /// - `event_key`: chave idempotente da etapa (`ritual:<id>:<date>:<step>`).
    /// - `ritual_title`: título curto do ritual concluído.
    /// - `pillar`: pilar fechado (`health`, `focus`, `dev`, `quality`, `personal`).
    /// - `is_counter_water`: indica se é registro incremental de hidratação (`+1 Água`).
    /// - `daily_goal_met`: indica se o ritual fechou sua meta diária nesta etapa.
    /// - `now_epoch`: timestamp Unix atual.
    /// - `today_date`: data local (`YYYY-MM-DD`).
    /// - `time_label`: horário local (`HH:MM`).
    #[allow(clippy::too_many_arguments)]
    pub fn record_ritual_completion(
        &mut self,
        event_key: &str,
        ritual_title: &str,
        pillar: &str,
        is_counter_water: bool,
        daily_goal_met: bool,
        now_epoch: i64,
        today_date: &str,
        time_label: &str,
    ) -> Option<SkillsRewardEventV1> {
        self.rollover_day_if_needed(today_date);
        if !self.mark_processed_key(event_key) {
            return None;
        }
        self.record_active_day(today_date);
        self.apply_combo_decay(now_epoch);

        let perks = self.compute_active_perks();
        let is_health = pillar == "health";
        let (raw_base_xp, raw_track_xp, target_track, source_kind) = if is_health {
            let base = if is_counter_water {
                if daily_goal_met { 40 } else { 10 }
            } else {
                15
            };
            (
                base,
                12,
                SkillTrackIdV1::VitalityErgonomics,
                SkillsRewardSourceV1::Health,
            )
        } else {
            let track = resolve_ritual_target_track(
                self.data.profile_mode,
                self.data.pinned_track,
                pillar,
            );
            (25, 18, track, SkillsRewardSourceV1::Habit)
        };

        if is_health {
            let vitality = self
                .data
                .bounties
                .entry("vitality".to_owned())
                .or_default();
            if is_counter_water {
                if vitality.current < 6 {
                    vitality.current += 1;
                }
            } else if vitality.secondary_current < 3 {
                vitality.secondary_current += 1;
            }
            self.activate_vitality_buff(now_epoch, perks.vitality_buff_duration_minutes);
            self.advance_combo_from_health(now_epoch, perks.combo_decay_minutes);
        }

        if daily_goal_met {
            let consistency = self
                .data
                .bounties
                .entry("consistency".to_owned())
                .or_default();
            if consistency.current < 5 {
                consistency.current += 1;
            }
        }

        // Loteria determinística (20%) quando fecha a meta diária de um ritual, sem RNG não reproduzível.
        let sp_dropped = if daily_goal_met && deterministic_sp_drop_hit(event_key) {
            1
        } else {
            0
        };

        let reaction = if sp_dropped > 0 {
            CompanionReactionKindV1::Levelup
        } else {
            CompanionReactionKindV1::Happy
        };

        Some(self.grant_experience(
            raw_base_xp,
            raw_track_xp,
            target_track,
            sp_dropped,
            sanitize_short_label(ritual_title),
            format!("Ritual Diário · {time_label}"),
            source_kind,
            reaction,
            now_epoch,
        ))
    }

    /// Recompensa uma pausa real longe do computador detectada via `idle_detector.rs` (`>= 5 min`).
    ///
    /// # Parâmetros
    /// - `break_key`: identificador único da pausa recuperada (limite diário para evitar abuso).
    /// - `away_minutes`: tempo em minutos que o usuário ficou ausente.
    /// - `now_epoch`: timestamp Unix do retorno.
    /// - `today_date`: data local (`YYYY-MM-DD`).
    /// - `time_label`: horário local (`HH:MM`).
    pub fn record_idle_break_recovered(
        &mut self,
        break_key: &str,
        away_minutes: u32,
        now_epoch: i64,
        today_date: &str,
        time_label: &str,
    ) -> Option<SkillsRewardEventV1> {
        self.rollover_day_if_needed(today_date);
        if !self.mark_processed_key(break_key) {
            return None;
        }
        self.record_active_day(today_date);
        self.apply_combo_decay(now_epoch);

        let perks = self.compute_active_perks();
        let bonus_factor = 1.0 + (perks.idle_break_bonus_percent as f64 / 100.0);
        let raw_base_xp = ((20.0) * bonus_factor).floor() as u64;
        let raw_track_xp = ((15.0) * bonus_factor).floor() as u64;

        let vitality = self
            .data
            .bounties
            .entry("vitality".to_owned())
            .or_default();
        if vitality.secondary_current < 3 {
            vitality.secondary_current += 1;
        }

        self.activate_vitality_buff(now_epoch, perks.vitality_buff_duration_minutes);
        self.advance_combo_from_health(now_epoch, perks.combo_decay_minutes);

        Some(self.grant_experience(
            raw_base_xp,
            raw_track_xp,
            SkillTrackIdV1::VitalityErgonomics,
            0,
            format!("Pausa real recuperada ({away_minutes} min)"),
            format!("Descanso no Windows · {time_label}"),
            SkillsRewardSourceV1::IdleBreak,
            CompanionReactionKindV1::Happy,
            now_epoch,
        ))
    }

    /// Resgata a recompensa de um contrato diário concluído e ainda não coletado.
    ///
    /// # Parâmetros
    /// - `bounty_id`: identificador fechado do contrato (`"vitality"`, `"production"` ou `"consistency"`).
    /// - `now_epoch`: timestamp Unix atual em segundos.
    /// - `today_date`: data local (`YYYY-MM-DD`).
    /// - `time_label`: horário local (`HH:MM`).
    pub fn claim_bounty(
        &mut self,
        bounty_id: &str,
        now_epoch: i64,
        today_date: &str,
        time_label: &str,
    ) -> Result<SkillsRewardEventV1, &'static str> {
        self.rollover_day_if_needed(today_date);
        let bounty = self
            .build_daily_bounties()
            .into_iter()
            .find(|item| item.id == bounty_id)
            .ok_or("skills_bounty_not_found")?;

        if bounty.claimed {
            return Err("skills_bounty_already_claimed");
        }
        if !bounty.is_complete {
            return Err("skills_bounty_incomplete");
        }

        if let Some(entry) = self.data.bounties.get_mut(bounty_id) {
            entry.claimed = true;
        }

        self.record_active_day(today_date);
        let perks = self.compute_active_perks();

        let target_track = match bounty_id {
            "vitality" => {
                self.activate_vitality_buff(now_epoch, perks.vitality_buff_duration_minutes);
                SkillTrackIdV1::VitalityErgonomics
            }
            "production" => {
                if self.data.profile_mode == SkillsProfileModeV1::Developer {
                    if self.data.pinned_track.group() == SkillTrackGroupV1::Developer {
                        self.data.pinned_track
                    } else {
                        SkillTrackIdV1::Developer
                    }
                } else {
                    SkillTrackIdV1::FocusMastery
                }
            }
            _ => self.data.pinned_track,
        };

        Ok(self.grant_experience(
            bounty.reward_xp,
            bounty.reward_track_xp,
            target_track,
            bounty.reward_sp,
            format!("Contrato: {}", bounty.title),
            format!("Contrato diário · {time_label}"),
            SkillsRewardSourceV1::Bounty,
            CompanionReactionKindV1::Levelup,
            now_epoch,
        ))
    }

    /// Aplica multiplicadores ativos, promove níveis base e de trilha, credita SP e registra atividade.
    #[allow(clippy::too_many_arguments)]
    fn grant_experience(
        &mut self,
        raw_base_xp: u64,
        raw_track_xp: u64,
        target_track: SkillTrackIdV1,
        guaranteed_sp: u32,
        activity_title: String,
        activity_detail: String,
        source_kind: SkillsRewardSourceV1,
        reaction: CompanionReactionKindV1,
        now_epoch: i64,
    ) -> SkillsRewardEventV1 {
        let multiplier = self.total_multiplier(now_epoch);
        let base_award = ((raw_base_xp as f64) * multiplier).floor() as u64;
        let track_award = ((raw_track_xp as f64) * multiplier).floor() as u64;

        self.data.base_current_xp = self.data.base_current_xp.saturating_add(base_award);
        let mut leveled_up = false;

        // Converte XP global acumulado em níveis base enquanto atingir o limiar da curva.
        while self.data.base_current_xp >= base_xp_threshold(self.data.base_level) {
            self.data.base_current_xp -= base_xp_threshold(self.data.base_level);
            self.data.base_level = self.data.base_level.saturating_add(1);
            leveled_up = true;
        }

        let mut total_sp_gained = guaranteed_sp;
        if let Some(track) = self.data.tracks.get_mut(&target_track) {
            track.current_xp = track.current_xp.saturating_add(track_award);
            // Converte XP de trilha em níveis da trilha e concede +1 SP por nível subido.
            while track.current_xp >= track_xp_threshold(track.level) {
                track.current_xp -= track_xp_threshold(track.level);
                track.level = track.level.saturating_add(1);
                track.available_sp = track.available_sp.saturating_add(1);
                total_sp_gained = total_sp_gained.saturating_add(1);
                leveled_up = true;
            }
            if guaranteed_sp > 0 {
                track.available_sp = track.available_sp.saturating_add(guaranteed_sp);
            }
        }

        let reward_label = match (base_award > 0, total_sp_gained > 0) {
            (true, true) => format!("+{base_award} XP · +{total_sp_gained} SP"),
            (true, false) => format!("+{base_award} XP"),
            (false, true) => format!("+{total_sp_gained} SP"),
            (false, false) => "Concluído".to_owned(),
        };
        self.push_activity(
            activity_title.clone(),
            activity_detail,
            reward_label,
            source_kind,
        );

        SkillsRewardEventV1 {
            contract: SKILLS_REWARD_CONTRACT_ID,
            schema_version: SKILLS_SCHEMA_VERSION,
            source_kind,
            source_label: activity_title,
            base_xp_gained: base_award,
            track_xp_gained: track_award,
            target_track,
            sp_dropped: total_sp_gained,
            leveled_up,
            reaction: if leveled_up {
                CompanionReactionKindV1::Levelup
            } else {
                reaction
            },
        }
    }

    /// Calcula o multiplicador somado (Vitalidade + Combo + Ofensiva + Prestígio).
    fn total_multiplier(&self, now_epoch: i64) -> f64 {
        let vitality = if self.data.vitality_expires_at_epoch > now_epoch {
            0.15
        } else {
            0.0
        };
        let combo = f64::from(self.data.combo_tier.saturating_sub(1)) * 0.10;
        let streak = (f64::from(self.data.streak_days) * 0.02).min(0.15);
        let prestige = f64::from(self.compute_active_perks().global_prestige_bonus_percent) / 100.0;
        1.0 + vitality + combo + streak + prestige
    }

    /// Soma os efeitos práticos desbloqueados nas árvores de habilidades do usuário.
    fn compute_active_perks(&self) -> ActivePerksSummaryV1 {
        let vitality_rank = self.node_rank(SkillTrackIdV1::VitalityErgonomics, "skill_4");
        let vitality_buff_duration_minutes = if vitality_rank >= 4 {
            90
        } else if vitality_rank >= 1 {
            75
        } else {
            60
        };

        let combo_rank = self.node_rank(SkillTrackIdV1::VitalityErgonomics, "skill_5");
        let combo_decay_minutes = if combo_rank >= 4 {
            120
        } else if combo_rank >= 1 {
            105
        } else {
            90
        };

        let long_focus_rank = self.node_rank(SkillTrackIdV1::FocusMastery, "skill_2");
        let long_focus_bonus_percent = u32::from(long_focus_rank) * 5;

        let idle_break_rank = self.node_rank(SkillTrackIdV1::VitalityErgonomics, "skill_7");
        let idle_break_bonus_percent = u32::from(idle_break_rank) * 5;

        let shield_rank = self.node_rank(SkillTrackIdV1::OrganizationFlow, "skill_4");
        let current_week = self
            .data
            .last_active_date
            .as_deref()
            .and_then(week_key_from_ymd);
        let shield_used_this_week =
            current_week.is_some() && current_week == self.data.streak_shield_used_week;
        let streak_shields_available = if shield_rank >= 1 && !shield_used_this_week {
            1
        } else {
            0
        };

        let total_prestige: u32 = self
            .data
            .tracks
            .values()
            .map(|track| track.prestige_rank)
            .sum();
        let global_prestige_bonus_percent = (total_prestige * 5).min(25);

        ActivePerksSummaryV1 {
            vitality_buff_duration_minutes,
            combo_decay_minutes,
            long_focus_bonus_percent,
            idle_break_bonus_percent,
            streak_shields_available,
            global_prestige_bonus_percent,
        }
    }

    fn node_rank(&self, track_id: SkillTrackIdV1, node_id: &str) -> u8 {
        self.data
            .tracks
            .get(&track_id)
            .and_then(|track| track.unlocked_ranks.get(node_id).copied())
            .unwrap_or(0)
    }

    fn activate_vitality_buff(&mut self, now_epoch: i64, duration_minutes: u32) {
        self.data.vitality_expires_at_epoch =
            now_epoch.saturating_add(i64::from(duration_minutes) * 60);
    }

    fn advance_combo_from_work(&mut self, now_epoch: i64, decay_minutes: u32) {
        let window_secs = i64::from(decay_minutes.min(60)) * 60;
        if self.data.last_health_epoch > 0
            && now_epoch.saturating_sub(self.data.last_health_epoch) <= window_secs
            && self.data.combo_tier < 4
        {
            self.data.combo_tier += 1;
        }
        self.data.last_work_epoch = now_epoch;
    }

    fn advance_combo_from_health(&mut self, now_epoch: i64, decay_minutes: u32) {
        let window_secs = i64::from(decay_minutes.min(60)) * 60;
        if self.data.last_work_epoch > 0
            && now_epoch.saturating_sub(self.data.last_work_epoch) <= window_secs
            && self.data.combo_tier < 4
        {
            self.data.combo_tier += 1;
        }
        self.data.last_health_epoch = now_epoch;
    }

    fn apply_combo_decay(&mut self, now_epoch: i64) {
        if self.data.combo_tier <= 1 {
            return;
        }
        let decay_secs = i64::from(self.compute_active_perks().combo_decay_minutes) * 60;
        let last_health = self.data.last_health_epoch.max(self.data.last_work_epoch);
        if last_health > 0 && now_epoch.saturating_sub(last_health) > decay_secs {
            self.data.combo_tier = self.data.combo_tier.saturating_sub(1).max(1);
            self.data.last_health_epoch = now_epoch;
        }
    }

    /// Atualiza o contador civil de ofensiva com suporte a Escudo de Ofensiva semanal.
    fn record_active_day(&mut self, today_date: &str) {
        let Some(today_days) = parse_ymd_days(today_date) else {
            return;
        };
        match self.data.last_active_date.as_deref().and_then(parse_ymd_days) {
            None => {
                self.data.streak_days = 1;
                self.data.last_active_date = Some(today_date.to_owned());
            }
            Some(prev_days) if today_days <= prev_days => {}
            Some(prev_days) if today_days == prev_days + 1 => {
                self.data.streak_days = self.data.streak_days.saturating_add(1);
                self.data.last_active_date = Some(today_date.to_owned());
            }
            Some(prev_days) if today_days == prev_days + 2 => {
                let has_shield = self.node_rank(SkillTrackIdV1::OrganizationFlow, "skill_4") >= 1;
                let week_key = week_key_from_ymd(today_date);
                let already_used =
                    week_key.is_some() && week_key == self.data.streak_shield_used_week;
                if has_shield && !already_used {
                    self.data.streak_shield_used_week = week_key;
                    self.data.streak_days = self.data.streak_days.saturating_add(1);
                } else {
                    self.data.streak_days = 1;
                }
                self.data.last_active_date = Some(today_date.to_owned());
            }
            Some(_) => {
                self.data.streak_days = 1;
                self.data.last_active_date = Some(today_date.to_owned());
            }
        }
    }

    fn rollover_day_if_needed(&mut self, today_date: &str) {
        if self.data.bounties_date == today_date {
            return;
        }
        self.data.bounties_date = today_date.to_owned();
        self.data.bounties.clear();
        for id in ["vitality", "production", "consistency"] {
            self.data
                .bounties
                .insert(id.to_owned(), PersistedBountyProgressV1::default());
        }
    }

    fn build_track_snapshot(&self, spec: &TrackCatalogSpec) -> SkillTrackSnapshotV1 {
        let progress = self.data.tracks.get(&spec.id);
        let level = progress.map(|p| p.level).unwrap_or(1);
        let current_xp = progress.map(|p| p.current_xp).unwrap_or(0);
        let available_sp = progress.map(|p| p.available_sp).unwrap_or(0);
        let prestige_rank = progress.map(|p| p.prestige_rank).unwrap_or(0);
        let empty_ranks = BTreeMap::new();
        let ranks = progress.map(|p| &p.unlocked_ranks).unwrap_or(&empty_ranks);
        let invested_sp = sum_invested_sp(ranks);
        let skill_level = 1 + (invested_sp / 3);
        let group = spec.id.group();

        let nodes: Vec<SkillNodeSnapshotV1> = NODE_LAYOUT
            .iter()
            .enumerate()
            .map(|(idx, layout)| {
                let rank = ranks.get(layout.id).copied().unwrap_or(0);
                let prereqs_met = layout
                    .prerequisites
                    .iter()
                    .all(|(req_id, req_rank)| ranks.get(*req_id).copied().unwrap_or(0) >= *req_rank);
                let state = if rank >= layout.max_rank {
                    SkillNodeStateV1::Mastered
                } else if !prereqs_met {
                    SkillNodeStateV1::Locked
                } else if rank == 0 {
                    SkillNodeStateV1::Available
                } else {
                    SkillNodeStateV1::InProgress
                };
                let (description, perk_summary) = describe_node_for_track(spec.id, group, layout.id);
                let prerequisites = layout
                    .prerequisites
                    .iter()
                    .map(|(req_id, req_rank)| {
                        let req_title = NODE_LAYOUT
                            .iter()
                            .position(|candidate| candidate.id == *req_id)
                            .map(|pos| spec.node_titles[pos])
                            .unwrap_or(*req_id);
                        SkillPrerequisiteV1 {
                            node_id: (*req_id).to_owned(),
                            node_title: req_title.to_owned(),
                            required_rank: *req_rank,
                        }
                    })
                    .collect();

                SkillNodeSnapshotV1 {
                    id: layout.id.to_owned(),
                    tier: layout.tier,
                    x: layout.x,
                    y: layout.y,
                    title: spec.node_titles[idx].to_owned(),
                    description: description.to_owned(),
                    perk_summary: perk_summary.to_owned(),
                    rank,
                    max_rank: layout.max_rank,
                    cost_per_rank: layout.cost,
                    state,
                    prerequisites,
                }
            })
            .collect();

        let can_prestige = nodes.iter().all(|node| node.rank >= node.max_rank);

        SkillTrackSnapshotV1 {
            track_id: spec.id,
            group,
            name: spec.name.to_owned(),
            short_name: spec.short_name.to_owned(),
            subtitle: spec.subtitle.to_owned(),
            icon: spec.icon.to_owned(),
            accent_color: spec.accent_color.to_owned(),
            level,
            current_xp,
            next_level_xp: track_xp_threshold(level),
            available_sp,
            invested_sp,
            skill_level,
            prestige_rank,
            can_prestige,
            nodes,
        }
    }

    fn build_daily_bounties(&self) -> Vec<DailyBountyV1> {
        let vit = self
            .data
            .bounties
            .get("vitality")
            .cloned()
            .unwrap_or_default();
        let prod = self
            .data
            .bounties
            .get("production")
            .cloned()
            .unwrap_or_default();
        let cons = self
            .data
            .bounties
            .get("consistency")
            .cloned()
            .unwrap_or_default();

        let vit_cur = vit.current.min(6);
        let vit_sec = vit.secondary_current.min(3);
        let vit_complete = vit_cur >= 6 && vit_sec >= 3;

        let (prod_cat, prod_cat_label, prod_title, prod_desc, prod_target) =
            if self.data.profile_mode == SkillsProfileModeV1::Developer {
                (
                    DailyBountyCategoryV1::Engineering,
                    "Engenharia",
                    "Forje novas entregas",
                    "Conclua 3 blocos de foco ou entregas técnicas.",
                    3,
                )
            } else {
                (
                    DailyBountyCategoryV1::DeepWork,
                    "Produção",
                    "Fluxo profundo do dia",
                    "Conclua 2 blocos de foco sem interrupção.",
                    2,
                )
            };
        let prod_cur = prod.current.min(prod_target);
        let prod_complete = prod_cur >= prod_target;

        let cons_cur = cons.current.min(5);
        let cons_complete = cons_cur >= 4;

        vec![
            DailyBountyV1 {
                id: "vitality".to_owned(),
                category: DailyBountyCategoryV1::Vitality,
                category_label: "Vitalidade".to_owned(),
                title: "Cuide da sua energia".to_owned(),
                description: "Registre 6 copos de água e 3 pausas visuais ou reais.".to_owned(),
                current: vit_cur,
                target: 6,
                completion_target: 6,
                progress_label: Some("Água".to_owned()),
                secondary_current: Some(vit_sec),
                secondary_target: Some(3),
                secondary_progress_label: Some("Pausas".to_owned()),
                reward_xp: 60,
                reward_track_xp: 25,
                reward_sp: 0,
                is_complete: vit_complete,
                claimed: vit.claimed,
            },
            DailyBountyV1 {
                id: "production".to_owned(),
                category: prod_cat,
                category_label: prod_cat_label.to_owned(),
                title: prod_title.to_owned(),
                description: prod_desc.to_owned(),
                current: prod_cur,
                target: prod_target,
                completion_target: prod_target,
                progress_label: None,
                secondary_current: None,
                secondary_target: None,
                secondary_progress_label: None,
                reward_xp: 75,
                reward_track_xp: 50,
                reward_sp: 0,
                is_complete: prod_complete,
                claimed: prod.claimed,
            },
            DailyBountyV1 {
                id: "consistency".to_owned(),
                category: DailyBountyCategoryV1::Consistency,
                category_label: "Consistência".to_owned(),
                title: "Feche seu ciclo diário".to_owned(),
                description: "Conclua 80% dos rituais planejados para hoje.".to_owned(),
                current: cons_cur,
                target: 5,
                completion_target: 4,
                progress_label: None,
                secondary_current: None,
                secondary_target: None,
                secondary_progress_label: None,
                reward_xp: 100,
                reward_track_xp: 35,
                reward_sp: 1,
                is_complete: cons_complete,
                claimed: cons.claimed,
            },
        ]
    }

    fn mark_processed_key(&mut self, key: &str) -> bool {
        let trimmed = key.trim();
        if trimmed.is_empty() || self.data.processed_event_keys.contains(trimmed) {
            return false;
        }
        // Mantém o conjunto limitado ao teto seguro removendo as chaves mais antigas lexicograficamente se exceder.
        while self.data.processed_event_keys.len() >= SKILLS_MAX_PROCESSED_KEYS {
            let Some(first) = self.data.processed_event_keys.iter().next().cloned() else {
                break;
            };
            self.data.processed_event_keys.remove(&first);
        }
        self.data.processed_event_keys.insert(trimmed.to_owned());
        true
    }

    fn push_activity(
        &mut self,
        title: String,
        detail: String,
        reward_label: String,
        source: SkillsRewardSourceV1,
    ) {
        self.data.recent_activity.insert(
            0,
            SkillsActivityItemV1 {
                title,
                detail,
                reward_label,
                source,
            },
        );
        self.data
            .recent_activity
            .truncate(SKILLS_MAX_RECENT_ACTIVITY);
    }
}

/// Calcula o XP total exigido para avançar do nível base atual.
pub fn base_xp_threshold(level: u32) -> u64 {
    let l = f64::from(level.max(1));
    (100.0 * l.powf(1.45)).floor() as u64
}

/// Calcula o XP exigido para avançar do nível de trilha atual.
pub fn track_xp_threshold(level: u32) -> u64 {
    let l = f64::from(level.max(1));
    (80.0 * l.powf(1.35)).floor() as u64
}

fn default_persisted_data(today_date: &str) -> SkillsPersistedDataV1 {
    let mut tracks = BTreeMap::new();
    for id in SkillTrackIdV1::all_ordered() {
        tracks.insert(
            id,
            PersistedTrackProgressV1 {
                level: 1,
                current_xp: 0,
                available_sp: 0,
                prestige_rank: 0,
                unlocked_ranks: BTreeMap::new(),
            },
        );
    }
    let mut bounties = BTreeMap::new();
    for id in ["vitality", "production", "consistency"] {
        bounties.insert(id.to_owned(), PersistedBountyProgressV1::default());
    }
    SkillsPersistedDataV1 {
        schema_version: SKILLS_SCHEMA_VERSION,
        profile_mode: SkillsProfileModeV1::Developer,
        base_level: 1,
        base_current_xp: 0,
        streak_days: 0,
        last_active_date: None,
        streak_shield_used_week: None,
        pinned_track: SkillTrackIdV1::Developer,
        vitality_expires_at_epoch: 0,
        combo_tier: 1,
        last_work_epoch: 0,
        last_health_epoch: 0,
        bounties_date: today_date.to_owned(),
        bounties,
        tracks,
        recent_activity: Vec::new(),
        processed_event_keys: BTreeSet::new(),
    }
}

fn normalize_persisted_data(
    data: &mut SkillsPersistedDataV1,
    today_date: &str,
    now_epoch: i64,
) {
    data.base_level = data.base_level.max(1);
    data.combo_tier = data.combo_tier.clamp(1, 4);
    for id in SkillTrackIdV1::all_ordered() {
        let entry = data.tracks.entry(id).or_insert_with(|| PersistedTrackProgressV1 {
            level: 1,
            current_xp: 0,
            available_sp: 0,
            prestige_rank: 0,
            unlocked_ranks: BTreeMap::new(),
        });
        entry.level = entry.level.max(1);
    }
    if data.profile_mode == SkillsProfileModeV1::General && !data.pinned_track.is_universal() {
        data.pinned_track = SkillTrackIdV1::FocusMastery;
    }
    if data.bounties_date != today_date {
        data.bounties_date = today_date.to_owned();
        data.bounties.clear();
    }
    for id in ["vitality", "production", "consistency"] {
        data.bounties.entry(id.to_owned()).or_default();
    }
    if data.vitality_expires_at_epoch < now_epoch {
        data.vitality_expires_at_epoch = 0;
    }
    data.recent_activity.truncate(SKILLS_MAX_RECENT_ACTIVITY);
}

fn find_track_spec(track_id: SkillTrackIdV1) -> Option<&'static TrackCatalogSpec> {
    TRACK_CATALOG.iter().find(|spec| spec.id == track_id)
}

fn sum_invested_sp(ranks: &BTreeMap<String, u8>) -> u32 {
    NODE_LAYOUT
        .iter()
        .map(|layout| u32::from(ranks.get(layout.id).copied().unwrap_or(0)) * u32::from(layout.cost))
        .sum()
}

fn resolve_journey_title(base_level: u32, mode: SkillsProfileModeV1) -> String {
    match (base_level, mode) {
        (1..=4, _) => "Aprendiz constante".to_owned(),
        (5..=9, SkillsProfileModeV1::General) => "Guardião do ritmo".to_owned(),
        (5..=9, SkillsProfileModeV1::Developer) => "Construtor disciplinado".to_owned(),
        (10..=19, SkillsProfileModeV1::General) => "Arquiteto de hábitos".to_owned(),
        (10..=19, SkillsProfileModeV1::Developer) => "Engenheiro equilibrado".to_owned(),
        (_, SkillsProfileModeV1::General) => "Mestre do equilíbrio".to_owned(),
        (_, SkillsProfileModeV1::Developer) => "Mestre da Guilda".to_owned(),
    }
}

fn resolve_focus_target_track(
    mode: SkillsProfileModeV1,
    pinned: SkillTrackIdV1,
    intention: Option<&str>,
) -> SkillTrackIdV1 {
    if let Some(raw) = intention {
        let lower = raw.to_ascii_lowercase();
        if lower.contains("estud")
            || lower.contains("leitura")
            || lower.contains("design")
            || lower.contains("cria")
            || lower.contains("escrita")
        {
            return SkillTrackIdV1::CreationStudy;
        }
        if lower.contains("planej") || lower.contains("organiz") || lower.contains("revis") {
            return SkillTrackIdV1::OrganizationFlow;
        }
        if lower.contains("agil") || lower.contains("sprint") || lower.contains("atalho") {
            return SkillTrackIdV1::AgilityStealth;
        }
        if lower.contains("meta") || lower.contains("rota") || lower.contains("objetiv") {
            return SkillTrackIdV1::StrategyTracking;
        }
        if lower.contains("retom") || lower.contains("tempo") || lower.contains("hist") {
            return SkillTrackIdV1::ResilienceArchive;
        }
        if mode == SkillsProfileModeV1::Developer {
            if lower.contains("test") || lower.contains("qa") || lower.contains("e2e") {
                return SkillTrackIdV1::Qa;
            }
            if lower.contains("sql") || lower.contains("dado") || lower.contains("etl") {
                return SkillTrackIdV1::DataAnalyst;
            }
            if lower.contains("arq") || lower.contains("infra") || lower.contains("sistema") {
                return SkillTrackIdV1::SoftwareEngineer;
            }
            if lower.contains("segur") || lower.contains("auth") || lower.contains("audit") {
                return SkillTrackIdV1::Security;
            }
            if lower.contains("cod")
                || lower.contains("feat")
                || lower.contains("fix")
                || lower.contains("api")
                || lower.contains("dev")
            {
                return SkillTrackIdV1::Developer;
            }
        }
    }
    if mode == SkillsProfileModeV1::General && !pinned.is_universal() {
        SkillTrackIdV1::FocusMastery
    } else {
        pinned
    }
}

fn resolve_ritual_target_track(
    mode: SkillsProfileModeV1,
    pinned: SkillTrackIdV1,
    pillar: &str,
) -> SkillTrackIdV1 {
    match pillar {
        "health" => SkillTrackIdV1::VitalityErgonomics,
        "focus" => SkillTrackIdV1::FocusMastery,
        "quality" if mode == SkillsProfileModeV1::Developer => SkillTrackIdV1::Qa,
        "dev" if mode == SkillsProfileModeV1::Developer => SkillTrackIdV1::Developer,
        "personal" | "quality" | "dev" => SkillTrackIdV1::OrganizationFlow,
        _ => pinned,
    }
}

fn describe_node_for_track(
    track_id: SkillTrackIdV1,
    group: SkillTrackGroupV1,
    node_id: &str,
) -> (&'static str, &'static str) {
    match (track_id, node_id) {
        (SkillTrackIdV1::FocusMastery, "skill_2") => (
            "Sustente blocos profundos iguais ou superiores a 45 minutos.",
            "Concede +5% de XP por rank em sessões de foco longas (>= 45 min).",
        ),
        (SkillTrackIdV1::VitalityErgonomics, "skill_4") => (
            "Mantenha energia estável entre pausas visuais e hidratação.",
            "Estende a duração do Buff Vitalidade (75 min no rank 1; 90 min no rank 4+).",
        ),
        (SkillTrackIdV1::VitalityErgonomics, "skill_5") => (
            "Sustente alternância saudável sem perder o ritmo diário.",
            "Amplia a janela de decaimento do Combo de Fluxo (105 min no rank 1; 120 min no rank 4+).",
        ),
        (SkillTrackIdV1::VitalityErgonomics, "skill_7") => (
            "Reconheça sinais de fadiga e aproveite pausas reais longe da tela.",
            "Concede +5% de XP por rank em pausas reais detectadas pelo sistema.",
        ),
        (SkillTrackIdV1::OrganizationFlow, "skill_4") => (
            "Proteja sua constância semanal contra imprevistos ocasionais.",
            "Ativa o Escudo de Ofensiva: 1 dia sem registro na semana não zera o streak.",
        ),
        (_, _) if group == SkillTrackGroupV1::Universal => match node_id {
            "skill_1" => (
                "Crie uma base sólida para sustentar atenção e bem-estar nas horas no PC.",
                "Consolida a trilha universal e abre os ramos iniciais de evolução.",
            ),
            "skill_2" | "skill_3" => (
                "Melhore hábitos diários preservando seu ritmo natural de trabalho e descanso.",
                "Reforça a cadência entre blocos de foco, pausas e rituais do dia.",
            ),
            "skill_4" | "skill_5" | "skill_6" => (
                "Aprofunde a estabilidade física e mental para jornadas longas diante da tela.",
                "Sustenta o Combo de Fluxo ao alternar concentração e cuidado físico.",
            ),
            "skill_7" | "skill_8" | "skill_9" => (
                "Una saúde, ritmo e consistência semanal com sinais visíveis de progresso.",
                "Fortalece o domínio avançado da trilha antes do ápice.",
            ),
            _ => (
                "Consolide o equilíbrio completo entre produtividade e saúde no computador.",
                "Libera o Prestígio da trilha (+5% permanente de XP global ao renascer).",
            ),
        },
        (_, _) => match node_id {
            "skill_1" => (
                "Estabeleça fundamentos sólidos para a prática principal desta especialização.",
                "Consolida a raiz da trilha e libera os dois ramos técnicos iniciais.",
            ),
            "skill_2" | "skill_3" => (
                "Construa fluência cotidiana em ferramentas, contratos e fluxo de entrega.",
                "Aumenta consistência e clareza técnica no dia a dia de engenharia.",
            ),
            "skill_4" | "skill_5" | "skill_6" => (
                "Eleve qualidade, automatização, modelagem e legibilidade das soluções.",
                "Reduz retrabalho e fortalece a base arquitetural das entregas.",
            ),
            "skill_7" | "skill_8" | "skill_9" => (
                "Domine decisões sistêmicas, observabilidade, segurança e escala de longo prazo.",
                "Prepara toda a especialização para o nível máximo da classe.",
            ),
            _ => (
                "Reúna todas as especializações da classe numa prática madura e consistente.",
                "Libera o Prestígio da classe (+5% permanente de XP global ao renascer).",
            ),
        },
    }
}

fn sanitize_short_label(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return "Atividade registrada".to_owned();
    }
    trimmed.chars().take(48).collect()
}

/// Rolagem determinística de 20% para drop de SP em metas diárias de rituais (hash FNV-1a).
fn deterministic_sp_drop_hit(key: &str) -> bool {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in key.as_bytes() {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(0x0100_0000_01b3);
    }
    (hash % 5) == 0
}

fn parse_ymd_days(date: &str) -> Option<i64> {
    let mut parts = date.split('-');
    let year: i64 = parts.next()?.parse().ok()?;
    let month: i64 = parts.next()?.parse().ok()?;
    let day: i64 = parts.next()?.parse().ok()?;
    if parts.next().is_some() || !(1..=12).contains(&month) || !(1..=31).contains(&day) {
        return None;
    }
    let y = if month <= 2 { year - 1 } else { year };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let m = month + if month > 2 { -3 } else { 9 };
    let doy = (153 * m + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    Some(era * 146_097 + doe - 719_468)
}

fn week_key_from_ymd(date: &str) -> Option<String> {
    let days = parse_ymd_days(date)?;
    // 1970-01-01 foi quinta-feira (índice 3 considerando segunda = 0).
    let weekday_mon0 = (days + 3).rem_euclid(7);
    let monday_index = (days - weekday_mon0) / 7;
    Some(format!("w-{monday_index}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn developer_mode_exposes_both_universal_and_engineering_tracks() {
        let mut engine = SkillsEngine::from_persisted(None, "2026-11-18", 1_000);
        let dev_snap = engine.snapshot("2026-11-18", 1_000);
        assert_eq!(dev_snap.profile_mode, SkillsProfileModeV1::Developer);
        assert_eq!(dev_snap.tracks.len(), 12);
        assert_eq!(dev_snap.daily_bounties[1].category, DailyBountyCategoryV1::Engineering);

        let gen_snap = engine.set_profile_mode(SkillsProfileModeV1::General, "2026-11-18", 1_001);
        assert_eq!(gen_snap.profile_mode, SkillsProfileModeV1::General);
        assert_eq!(gen_snap.tracks.len(), 7);
        assert!(gen_snap.tracks.iter().all(|t| t.group == SkillTrackGroupV1::Universal));
        assert_eq!(gen_snap.pinned_track, SkillTrackIdV1::FocusMastery);
        assert_eq!(gen_snap.daily_bounties[1].category, DailyBountyCategoryV1::DeepWork);

        // Garante que as 3 novas classes Universais também funcionam no modo General e evoluem normalmente.
        for new_universal in [
            SkillTrackIdV1::AgilityStealth,
            SkillTrackIdV1::StrategyTracking,
            SkillTrackIdV1::ResilienceArchive,
        ] {
            assert!(engine.pin_track(new_universal).is_ok());
            assert_eq!(
                gen_snap.tracks.iter().find(|t| t.track_id == new_universal).map(|t| t.nodes.len()),
                Some(10)
            );
        }
    }

    #[test]
    fn focus_and_idle_break_advance_combo_vitality_and_sp_invest_reset() {
        let mut engine = SkillsEngine::from_persisted(None, "2026-11-18", 10_000);

        // Conclui foco com intenção de estudo -> direciona para Criação & Estudo.
        let focus_ev = engine
            .record_focus_completion(
                "focus:1",
                50,
                Some("Estudo de arquitetura"),
                10_100,
                "2026-11-18",
                "10:00",
            )
            .expect("evento de foco deve gerar recompensa");
        assert_eq!(focus_ev.target_track, SkillTrackIdV1::CreationStudy);
        // Duplicata idempotente deve ser ignorada.
        assert!(engine
            .record_focus_completion("focus:1", 50, Some("Estudo"), 10_105, "2026-11-18", "10:00")
            .is_none());

        // Pausa real recuperada dentro da janela de 60 min eleva Flow Combo para tier 2 e ativa buff.
        let break_ev = engine
            .record_idle_break_recovered("idle:2026-11-18:1", 7, 10_600, "2026-11-18", "10:10")
            .expect("pausa real deve gerar recompensa");
        assert_eq!(break_ev.target_track, SkillTrackIdV1::VitalityErgonomics);

        let snap = engine.snapshot("2026-11-18", 10_605);
        assert_eq!(snap.flow_combo.tier, 2);
        assert!(snap.vitality_buff.is_active);
        assert_eq!(snap.daily_bounties[1].current, 1);

        // Conclui 4 metas diárias para liberar Contrato de Consistência (+1 SP garantido).
        for idx in 0..4 {
            let key = format!("ritual:habit-{idx}:2026-11-18:1");
            engine.record_ritual_completion(
                &key,
                "Hábito concluído",
                "personal",
                false,
                true,
                10_700 + idx,
                "2026-11-18",
                "10:12",
            );
        }
        let claim = engine
            .claim_bounty("consistency", 10_800, "2026-11-18", "10:15")
            .expect("contrato de consistência concluído deve permitir resgate");
        assert!(claim.sp_dropped >= 1);

        // Investe SP na raiz da trilha fixada (Developer) e reembolsa 100% no reset.
        let invest = engine
            .invest_skill_point(SkillTrackIdV1::Developer, "skill_1", "10:16")
            .expect("deve investir SP no nó raiz");
        assert_eq!(invest.source_kind, SkillsRewardSourceV1::Skill);
        let snap_after_invest = engine.snapshot("2026-11-18", 10_805);
        let dev_track = snap_after_invest
            .tracks
            .iter()
            .find(|t| t.track_id == SkillTrackIdV1::Developer)
            .expect("trilha developer presente");
        assert_eq!(dev_track.nodes.len(), 10);
        assert_eq!(dev_track.nodes[0].title, "Código Limpo");
        assert_eq!(dev_track.nodes[1].title, "Git Fluente");
        assert_eq!(dev_track.nodes[1].state, SkillNodeStateV1::Available);
        let refunded = engine
            .reset_track(SkillTrackIdV1::Developer)
            .expect("reset deve devolver SP investidos");
        assert_eq!(refunded, 1);
    }

    #[test]
    fn streak_shield_preserves_streak_when_one_day_is_missed() {
        let mut engine = SkillsEngine::from_persisted(None, "2026-11-16", 1_000);
        // Dia 1: segunda-feira 2026-11-16.
        engine.record_focus_completion("f1", 25, None, 1_000, "2026-11-16", "09:00");
        // Desbloqueia Escudo de Ofensiva (OrganizationFlow -> skill_4) manualmente no estado persistido de teste.
        let mut persisted = engine.to_persisted();
        if let Some(org) = persisted.tracks.get_mut(&SkillTrackIdV1::OrganizationFlow) {
            org.unlocked_ranks.insert("skill_4".to_owned(), 1);
        }
        let mut engine = SkillsEngine::from_persisted(Some(persisted), "2026-11-18", 200_000);
        // Pula terça (17) e registra na quarta (18): escudo preserva e avança ofensiva para 2.
        engine.record_focus_completion("f2", 25, None, 200_000, "2026-11-18", "09:00");
        let snap = engine.snapshot("2026-11-18", 200_000);
        assert_eq!(snap.streak_days, 2);
        assert_eq!(snap.active_perks.streak_shields_available, 0);
    }
}
