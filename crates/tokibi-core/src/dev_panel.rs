use crate::focus::{civil_from_days, parse_date_serial};
use std::collections::HashMap;
use tokibi_contracts::dev_panel::{
    DevPanelAgentSessionV1, DevPanelAgentStateV1, DevPanelAgentTimelineItemV1,
    DevPanelDailyCommitV1, DevPanelDataModeV1, DevPanelDeliveryDayV1, DevPanelHeatmapCellV1,
    DevPanelHourlySlotV1, DevPanelLanguageShareV1, DevPanelPersistedConfigV1,
    DevPanelRepoSummaryV1, DevPanelReportFormatV1, DevPanelRepositoryConfigV1, DevPanelSnapshotV1,
    DEV_PANEL_CONTRACT_ID, DEV_PANEL_MAX_EMAILS, DEV_PANEL_MAX_PATH_CHARS, DEV_PANEL_MAX_REPOS,
    DEV_PANEL_SCHEMA_VERSION,
};

/// Quantidade fixa de dias no recorte do gráfico Ritmo de entregas.
pub const DELIVERY_DAYS_WINDOW: usize = 60;
/// Quantidade fixa de dias no heatmap cristalino de Contribuições locais.
pub const HEATMAP_DAYS_WINDOW: usize = 90;

/// Dados consolidados de foco e pausas lidos do runtime do Tokibi para compor a jornada.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct FocusAndRitualTelemetry {
    /// Minutos focados concluídos ou acumulados na data civil corrente.
    pub focus_minutes_today: u32,
    /// Quantidade de sessões de foco concluídas hoje.
    pub focus_sessions_today: u32,
    /// Ofensiva atual em dias de foco.
    pub focus_streak_days: u32,
    /// Pausas ergonômicas registradas hoje pelo módulo Ritual Diário.
    pub health_breaks_today: u32,
}

/// Observação somente leitura de um repositório Git local coletada pelo adaptador do backend.
#[derive(Debug, Clone, Default)]
pub struct GitRepoObservation {
    /// Identificador estável configurado para o repositório.
    pub id: String,
    /// Nome curto exibido na interface.
    pub name: String,
    /// Caminho local normalizado (exibido apenas no diálogo local do usuário).
    pub path: String,
    /// Branch atual observada (`HEAD`) ou `"—"` se indisponível.
    pub branch: String,
    /// `true` quando o diretório e `.git` responderam sem falha.
    pub ready: bool,
    /// Commits do autor filtrados na data civil de hoje.
    pub commits_today: u32,
    /// Linhas adicionadas hoje (commitadas e working tree local).
    pub lines_added_today: u32,
    /// Linhas removidas hoje (commitadas e working tree local).
    pub lines_removed_today: u32,
    /// Quantidade de arquivos modificados ainda não commitados (`WIP`).
    pub dirty_files: u32,
    /// Títulos recentes de commits hoje (`(assunto, hhmm)`).
    pub daily_commits: Vec<(String, String)>,
    /// Contagem de commits por data civil (`"YYYY-MM-DD"`) nos últimos 90 dias.
    pub commit_counts_by_date: HashMap<String, u32>,
    /// Volume em linhas/bytes aproximados por extensão de linguagem no trabalho do dia.
    pub language_weights: HashMap<String, u64>,
    /// Horas do dia (`0..=23`) em que houve atividade registrada nos commits locais.
    pub commit_hours_today: Vec<u8>,
}

/// Motor puro e determinístico do Painel do Desenvolvedor em `tokibi-core`.
#[derive(Debug, Clone)]
pub struct DevPanelEngine {
    /// Configuração persistida (`author_emails`, `repositories`, `selected_report_format`).
    config: DevPanelPersistedConfigV1,
}

impl DevPanelEngine {
    /// Reidrata o motor a partir da configuração salva ou inicia estado padrão limpo.
    ///
    /// # Parâmetros
    /// - `persisted`: configuração opcional carregada do disco; versões divergentes voltam ao padrão.
    pub fn from_persisted(persisted: Option<DevPanelPersistedConfigV1>) -> Self {
        let config = match persisted {
            Some(cfg) if cfg.schema_version == DEV_PANEL_SCHEMA_VERSION => {
                sanitize_persisted_config(cfg)
            }
            _ => DevPanelPersistedConfigV1::default(),
        };
        Self { config }
    }

    /// Retorna cópia da configuração persistida atual para gravação atômica.
    pub fn persisted_config(&self) -> DevPanelPersistedConfigV1 {
        self.config.clone()
    }

    /// Atualiza o filtro de e-mails de autoria Git a partir de entrada separada por vírgulas.
    ///
    /// # Parâmetros
    /// - `raw_csv`: texto digitado pelo usuário no campo de identidade Git; limitado e sanitizado.
    ///
    /// # Retorno
    /// Lista normalizada salva ou erro nomeado caso todos os endereços informados sejam inválidos.
    pub fn set_author_emails(&mut self, raw_csv: &str) -> Result<Vec<String>, &'static str> {
        let parsed = parse_author_emails(raw_csv)?;
        self.config.author_emails = parsed.clone();
        Ok(parsed)
    }

    /// Adiciona um repositório local validado à lista de monitoramento sem duplicar caminhos.
    ///
    /// # Parâmetros
    /// - `normalized_path`: caminho local canônico já verificado no backend Windows.
    /// - `custom_name`: nome opcional curto; quando vazio usa o último segmento da pasta.
    pub fn add_repository(
        &mut self,
        normalized_path: &str,
        custom_name: Option<&str>,
    ) -> Result<DevPanelRepositoryConfigV1, &'static str> {
        let clean_path = sanitize_repo_path(normalized_path)?;
        if self.config.repositories.len() >= DEV_PANEL_MAX_REPOS {
            return Err("dev_panel_repo_limit_reached");
        }
        let lower_target = clean_path.to_ascii_lowercase();
        if self
            .config
            .repositories
            .iter()
            .any(|item| item.path.to_ascii_lowercase() == lower_target)
        {
            return Err("dev_panel_repo_duplicate");
        }

        let name = derive_repo_display_name(&clean_path, custom_name);
        let id = next_repository_id(&self.config.repositories);
        let entry = DevPanelRepositoryConfigV1 {
            id,
            name,
            path: clean_path,
        };
        self.config.repositories.push(entry.clone());
        Ok(entry)
    }

    /// Remove um repositório configurado pelo identificador fechado.
    ///
    /// # Parâmetros
    /// - `repo_id`: identificador curto pertencente à lista configurada.
    pub fn remove_repository(&mut self, repo_id: &str) -> Result<(), &'static str> {
        let trimmed = repo_id.trim();
        let before = self.config.repositories.len();
        self.config.repositories.retain(|repo| repo.id != trimmed);
        if self.config.repositories.len() == before {
            return Err("dev_panel_repo_not_found");
        }
        Ok(())
    }

    /// Atualiza e persiste o formato selecionado para geração do Report Diário.
    pub fn set_report_format(&mut self, format: DevPanelReportFormatV1) {
        self.config.selected_report_format = format;
    }

    /// Constrói o snapshot completo do Painel do Desenvolvedor combinando repositórios locais e módulos Tokibi.
    ///
    /// # Parâmetros
    /// - `today_date`: data civil local `"YYYY-MM-DD"`.
    /// - `updated_label`: etiqueta curta de horário (`"Atualizado às HH:MM"`).
    /// - `telemetry`: dados reais atuais dos módulos Foco + Pomodoro e Ritual Diário.
    /// - `observations`: observações somente leitura de cada repositório local configurado.
    pub fn build_snapshot(
        &self,
        today_date: &str,
        updated_label: &str,
        telemetry: FocusAndRitualTelemetry,
        observations: &[GitRepoObservation],
    ) -> DevPanelSnapshotV1 {
        let has_real_repos = !self.config.repositories.is_empty();
        if !has_real_repos {
            return self.build_demonstrative_snapshot(today_date, updated_label, telemetry);
        }

        self.build_local_git_snapshot(today_date, updated_label, telemetry, observations)
    }

    /// Monta o estado demonstrativo fiel à prévia aprovada quando ainda não há pastas Git vinculadas.
    fn build_demonstrative_snapshot(
        &self,
        today_date: &str,
        updated_label: &str,
        telemetry: FocusAndRitualTelemetry,
    ) -> DevPanelSnapshotV1 {
        let series = build_demo_delivery_series(today_date);
        let heatmap_90d = build_demo_heatmap(today_date);
        let heatmap_weeks = (heatmap_90d.len() / 7).max(1) as u32;
        let active_days_60d = series.iter().filter(|d| d.commits > 0).count() as u32;
        let total_commits_60d: u32 = series.iter().map(|d| d.commits).sum();
        let best_day = series
            .iter()
            .max_by_key(|d| d.commits)
            .cloned()
            .unwrap_or_else(|| DevPanelDeliveryDayV1 {
                date: today_date.to_owned(),
                label_short: "--".to_owned(),
                label_full: "--".to_owned(),
                commits: 0,
            });
        let avg_val = if active_days_60d == 0 {
            0.0
        } else {
            total_commits_60d as f64 / active_days_60d as f64
        };

        let focus_minutes = if telemetry.focus_minutes_today > 0 {
            telemetry.focus_minutes_today
        } else {
            222
        };
        let focus_sessions = if telemetry.focus_sessions_today > 0 {
            telemetry.focus_sessions_today
        } else {
            4
        };
        let focus_streak = if telemetry.focus_streak_days > 0 {
            telemetry.focus_streak_days
        } else {
            6
        };
        let health_breaks = if telemetry.health_breaks_today > 0 {
            telemetry.health_breaks_today
        } else {
            2
        };

        let daily_commits = vec![
            DevPanelDailyCommitV1 {
                kind: "fix".to_owned(),
                summary: "fix(taskbar): estabiliza o retorno do widget após restaurar a moldura"
                    .to_owned(),
                repo_name: "Atlas".to_owned(),
            },
            DevPanelDailyCommitV1 {
                kind: "docs".to_owned(),
                summary: "docs(taskbar): registra o fluxo de interação e encerramento".to_owned(),
                repo_name: "Atlas".to_owned(),
            },
            DevPanelDailyCommitV1 {
                kind: "sec".to_owned(),
                summary: "sec: valida permissões do canal da barra de tarefas".to_owned(),
                repo_name: "Orion".to_owned(),
            },
            DevPanelDailyCommitV1 {
                kind: "feat".to_owned(),
                summary: "feat(music): mantém o estado da faixa entre provedores".to_owned(),
                repo_name: "Orion".to_owned(),
            },
            DevPanelDailyCommitV1 {
                kind: "refactor".to_owned(),
                summary: "refactor(panel): separa o estado dos cartões de contribuição".to_owned(),
                repo_name: "Nimbus".to_owned(),
            },
        ];

        let daily_summary = "Hoje, o trabalho estabilizou a interação do widget na barra de tarefas, registrou seu fluxo e reforçou as permissões do canal. Também preservou o estado musical ao trocar de provedor e organizou o estado dos cartões do painel.".to_owned();
        let report_preview = format_report_text(
            self.config.selected_report_format,
            today_date,
            &daily_commits,
            &daily_summary,
            focus_minutes,
            6,
        );

        let repo_summaries = vec![
            DevPanelRepoSummaryV1 {
                id: "atlas".to_owned(),
                name: "Atlas".to_owned(),
                path: "Exemplo demonstrativo · main".to_owned(),
                branch: "main".to_owned(),
                commits_today: 3,
                commits_90d: 62,
                active_days_90d: 38,
                dirty_files: 3,
                ready: true,
                status_label: "Exemplo local".to_owned(),
                accent: "#83a8ff".to_owned(),
            },
            DevPanelRepoSummaryV1 {
                id: "orion".to_owned(),
                name: "Orion".to_owned(),
                path: "Exemplo demonstrativo · develop".to_owned(),
                branch: "develop".to_owned(),
                commits_today: 3,
                commits_90d: 41,
                active_days_90d: 26,
                dirty_files: 2,
                ready: true,
                status_label: "Exemplo local".to_owned(),
                accent: "#a99cff".to_owned(),
            },
            DevPanelRepoSummaryV1 {
                id: "nimbus".to_owned(),
                name: "Nimbus".to_owned(),
                path: "Exemplo demonstrativo · main".to_owned(),
                branch: "main".to_owned(),
                commits_today: 2,
                commits_90d: 28,
                active_days_90d: 19,
                dirty_files: 1,
                ready: true,
                status_label: "Exemplo local".to_owned(),
                accent: "#70cbb1".to_owned(),
            },
        ];

        let languages = vec![
            DevPanelLanguageShareV1 {
                name: "TypeScript".to_owned(),
                percent: 34,
                accent: "#59aaff".to_owned(),
            },
            DevPanelLanguageShareV1 {
                name: "Rust".to_owned(),
                percent: 24,
                accent: "#c44252".to_owned(),
            },
            DevPanelLanguageShareV1 {
                name: "CSS".to_owned(),
                percent: 14,
                accent: "#58d6a0".to_owned(),
            },
            DevPanelLanguageShareV1 {
                name: "HTML".to_owned(),
                percent: 9,
                accent: "#a99cff".to_owned(),
            },
            DevPanelLanguageShareV1 {
                name: "JavaScript".to_owned(),
                percent: 8,
                accent: "#f0ae60".to_owned(),
            },
            DevPanelLanguageShareV1 {
                name: "JSON".to_owned(),
                percent: 5,
                accent: "#8bb9ff".to_owned(),
            },
            DevPanelLanguageShareV1 {
                name: "TOML".to_owned(),
                percent: 3,
                accent: "#c49c5e".to_owned(),
            },
            DevPanelLanguageShareV1 {
                name: "Shell".to_owned(),
                percent: 3,
                accent: "#70cbb1".to_owned(),
            },
        ];

        DevPanelSnapshotV1 {
            contract: DEV_PANEL_CONTRACT_ID.to_owned(),
            schema_version: DEV_PANEL_SCHEMA_VERSION,
            data_mode: DevPanelDataModeV1::Demonstrative,
            updated_label: updated_label.to_owned(),
            author_emails: self.config.author_emails.clone(),
            repositories_config: self.config.repositories.clone(),
            commits_today: 8,
            commits_delta_label: "+2 esta semana (exemplo)".to_owned(),
            focus_minutes_today: focus_minutes,
            focus_sessions_today: focus_sessions,
            focus_streak_days: focus_streak,
            pc_active_minutes_today: 408,
            health_breaks_today: health_breaks,
            context_switches_today: 14,
            sustainability_score: 82,
            sustainability_label: "Ritmo sustentável".to_owned(),
            lines_added_today: 214,
            lines_removed_today: 37,
            wip_files_count: 6,
            active_branch_summary: "demo/painel-dev".to_owned(),
            hourly_timeline: build_demo_timeline(),
            delivery_series: series,
            active_days_60d,
            total_commits_60d,
            avg_per_active_day: format_decimal_pt(avg_val),
            best_day_count: best_day.commits,
            best_day_label: best_day.label_full,
            active_repo_count: 3,
            heatmap_weeks,
            heatmap_90d,
            repo_summaries,
            total_commits_90d: 131,
            languages_today: languages,
            daily_commits,
            daily_summary_text: daily_summary,
            selected_report_format: self.config.selected_report_format,
            report_preview,
            agent_sessions: build_demo_agent_sessions(),
            agent_mode_note: "Visão demonstrativa (plano 14.28): nenhum adaptador de hook externo conectado ainda."
                .to_owned(),
        }
    }

    /// Agrega métricas reais somente leitura dos repositórios locais configurados + Foco/Ritual.
    fn build_local_git_snapshot(
        &self,
        today_date: &str,
        updated_label: &str,
        telemetry: FocusAndRitualTelemetry,
        observations: &[GitRepoObservation],
    ) -> DevPanelSnapshotV1 {
        let mut commits_today = 0_u32;
        let mut lines_added_today = 0_u32;
        let mut lines_removed_today = 0_u32;
        let mut wip_files_count = 0_u32;
        let mut combined_dates: HashMap<String, u32> = HashMap::new();
        let mut combined_langs: HashMap<String, u64> = HashMap::new();
        let mut daily_commits: Vec<DevPanelDailyCommitV1> = Vec::new();
        let mut repo_summaries: Vec<DevPanelRepoSummaryV1> = Vec::new();
        let mut active_hours = [0_u8; 24];
        let mut first_branch = "HEAD".to_owned();

        let repo_accents = ["#59aaff", "#58d6a0", "#f0ae60", "#a99cff", "#70cbb1", "#c49c5e"];

        // Consolida as métricas lidas de cada repositório configurado.
        for (idx, repo) in observations.iter().enumerate() {
            if idx == 0 && !repo.branch.is_empty() {
                first_branch = repo.branch.clone();
            }
            commits_today = commits_today.saturating_add(repo.commits_today);
            lines_added_today = lines_added_today.saturating_add(repo.lines_added_today);
            lines_removed_today = lines_removed_today.saturating_add(repo.lines_removed_today);
            wip_files_count = wip_files_count.saturating_add(repo.dirty_files);

            let mut repo_commits_90d = 0_u32;
            let mut repo_active_days_90d = 0_u32;
            for (date_k, cnt) in &repo.commit_counts_by_date {
                if *cnt > 0 {
                    repo_commits_90d = repo_commits_90d.saturating_add(*cnt);
                    repo_active_days_90d = repo_active_days_90d.saturating_add(1);
                    let entry = combined_dates.entry(date_k.clone()).or_insert(0);
                    *entry = entry.saturating_add(*cnt);
                }
            }

            for (lang_k, weight) in &repo.language_weights {
                let entry = combined_langs.entry(lang_k.clone()).or_insert(0);
                *entry = entry.saturating_add(*weight);
            }

            for (subject, _) in &repo.daily_commits {
                if daily_commits.len() < 12 {
                    daily_commits.push(DevPanelDailyCommitV1 {
                        kind: classify_commit_kind(subject),
                        summary: subject.clone(),
                        repo_name: repo.name.clone(),
                    });
                }
            }

            for &hr in &repo.commit_hours_today {
                if let Some(slot) = active_hours.get_mut(hr as usize) {
                    *slot = slot.saturating_add(15).min(58);
                }
            }

            repo_summaries.push(DevPanelRepoSummaryV1 {
                id: repo.id.clone(),
                name: repo.name.clone(),
                path: repo.path.clone(),
                branch: if repo.branch.is_empty() {
                    "—".to_owned()
                } else {
                    repo.branch.clone()
                },
                commits_today: repo.commits_today,
                commits_90d: repo_commits_90d,
                active_days_90d: repo_active_days_90d,
                dirty_files: repo.dirty_files,
                ready: repo.ready,
                status_label: if repo.ready {
                    "Git local ativo".to_owned()
                } else {
                    "Pasta inacessível".to_owned()
                },
                accent: repo_accents[idx % repo_accents.len()].to_owned(),
            });
        }

        let delivery_series = build_delivery_series_from_counts(today_date, &combined_dates);
        let heatmap_90d = build_heatmap_from_counts(today_date, &combined_dates);
        let heatmap_weeks = (heatmap_90d.len() / 7).max(1) as u32;
        let total_commits_90d: u32 = repo_summaries.iter().map(|r| r.commits_90d).sum();
        let active_days_60d = delivery_series.iter().filter(|d| d.commits > 0).count() as u32;
        let total_commits_60d: u32 = delivery_series.iter().map(|d| d.commits).sum();
        let best_day = delivery_series
            .iter()
            .max_by_key(|d| d.commits)
            .cloned()
            .unwrap_or_else(|| DevPanelDeliveryDayV1 {
                date: today_date.to_owned(),
                label_short: "--".to_owned(),
                label_full: "--".to_owned(),
                commits: 0,
            });
        let avg_val = if active_days_60d == 0 {
            0.0
        } else {
            total_commits_60d as f64 / active_days_60d as f64
        };
        let active_repo_count = repo_summaries.iter().filter(|r| r.commits_90d > 0 || r.ready).count() as u32;

        let languages_today = build_language_shares(&combined_langs);
        let context_switches = observations.iter().filter(|o| o.commits_today > 0 || o.dirty_files > 0).count() as u32;
        let active_hours_count = active_hours.iter().filter(|&&m| m > 0).count() as u32;
        let pc_active_minutes = telemetry
            .focus_minutes_today
            .max(active_hours_count.saturating_mul(38))
            .max(if wip_files_count > 0 || commits_today > 0 { 45 } else { 0 });

        let (score, score_label) = compute_sustainability_score(
            pc_active_minutes,
            telemetry.health_breaks_today,
            context_switches,
        );

        let hourly_timeline = build_timeline_from_hours(&active_hours, telemetry);
        let daily_summary_text = build_daily_summary_sentence(
            commits_today,
            wip_files_count,
            telemetry.focus_minutes_today,
            &daily_commits,
            repo_summaries.len(),
        );
        let report_preview = format_report_text(
            self.config.selected_report_format,
            today_date,
            &daily_commits,
            &daily_summary_text,
            telemetry.focus_minutes_today,
            wip_files_count,
        );

        DevPanelSnapshotV1 {
            contract: DEV_PANEL_CONTRACT_ID.to_owned(),
            schema_version: DEV_PANEL_SCHEMA_VERSION,
            data_mode: DevPanelDataModeV1::LocalGit,
            updated_label: updated_label.to_owned(),
            author_emails: self.config.author_emails.clone(),
            repositories_config: self.config.repositories.clone(),
            commits_today,
            commits_delta_label: if self.config.author_emails.is_empty() {
                "Sem filtro de e-mail".to_owned()
            } else {
                format!("{} autor(es) filtrado(s)", self.config.author_emails.len())
            },
            focus_minutes_today: telemetry.focus_minutes_today,
            focus_sessions_today: telemetry.focus_sessions_today,
            focus_streak_days: telemetry.focus_streak_days,
            pc_active_minutes_today: pc_active_minutes,
            health_breaks_today: telemetry.health_breaks_today,
            context_switches_today: context_switches,
            sustainability_score: score,
            sustainability_label: score_label,
            lines_added_today,
            lines_removed_today,
            wip_files_count,
            active_branch_summary: if observations.len() > 1 {
                format!("{first_branch} +{} repos", observations.len() - 1)
            } else {
                first_branch
            },
            hourly_timeline,
            delivery_series,
            active_days_60d,
            total_commits_60d,
            avg_per_active_day: format_decimal_pt(avg_val),
            best_day_count: best_day.commits,
            best_day_label: best_day.label_full,
            active_repo_count,
            heatmap_weeks,
            heatmap_90d,
            repo_summaries,
            total_commits_90d,
            languages_today,
            daily_commits,
            daily_summary_text,
            selected_report_format: self.config.selected_report_format,
            report_preview,
            agent_sessions: build_demo_agent_sessions(),
            agent_mode_note: "Visão demonstrativa (plano 14.28): nenhum adaptador de hook externo conectado ainda."
                .to_owned(),
        }
    }
}

/// Analisa lista de e-mails separados por vírgula aplicando limpeza e validação básica de segurança.
///
/// # Parâmetros
/// - `raw_csv`: texto informado pelo usuário; aceita lista vazia para limpar filtro.
pub fn parse_author_emails(raw_csv: &str) -> Result<Vec<String>, &'static str> {
    let trimmed = raw_csv.trim();
    if trimmed.is_empty() {
        return Ok(Vec::new());
    }
    let mut emails: Vec<String> = Vec::new();
    // Divide cada entrada separada por vírgula e rejeita caracteres de controle ou formato inválido.
    for part in trimmed.split(',') {
        let candidate = part.trim().to_ascii_lowercase();
        if candidate.is_empty() {
            continue;
        }
        if candidate.len() > 120
            || candidate.chars().any(|ch| ch.is_control() || ch.is_whitespace())
            || !candidate.contains('@')
        {
            return Err("dev_panel_invalid_author_email");
        }
        if let Some((local, domain)) = candidate.split_once('@') {
            if local.is_empty() || domain.is_empty() || !domain.contains('.') {
                return Err("dev_panel_invalid_author_email");
            }
        }
        if !emails.contains(&candidate) {
            if emails.len() >= DEV_PANEL_MAX_EMAILS {
                return Err("dev_panel_email_limit_reached");
            }
            emails.push(candidate);
        }
    }
    Ok(emails)
}

fn sanitize_persisted_config(mut cfg: DevPanelPersistedConfigV1) -> DevPanelPersistedConfigV1 {
    cfg.author_emails = cfg
        .author_emails
        .into_iter()
        .filter(|e| parse_author_emails(e).map(|v| !v.is_empty()).unwrap_or(false))
        .take(DEV_PANEL_MAX_EMAILS)
        .collect();
    cfg.repositories = cfg
        .repositories
        .into_iter()
        .filter(|r| !r.id.trim().is_empty() && sanitize_repo_path(&r.path).is_ok())
        .take(DEV_PANEL_MAX_REPOS)
        .collect();
    cfg
}

fn sanitize_repo_path(raw: &str) -> Result<String, &'static str> {
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || trimmed.chars().count() > DEV_PANEL_MAX_PATH_CHARS
        || trimmed.chars().any(|ch| ch.is_control())
    {
        return Err("dev_panel_invalid_repo_path");
    }
    if trimmed.starts_with(r"\\") || trimmed.starts_with("//") {
        return Err("dev_panel_unc_path_blocked");
    }
    Ok(trimmed.to_owned())
}

fn derive_repo_display_name(clean_path: &str, custom_name: Option<&str>) -> String {
    if let Some(name) = custom_name {
        let clean: String = name
            .chars()
            .filter(|ch| !ch.is_control())
            .take(40)
            .collect::<String>()
            .trim()
            .to_owned();
        if !clean.is_empty() {
            return clean;
        }
    }
    let last_seg = clean_path
        .rsplit(['/', '\\'])
        .find(|seg| !seg.is_empty())
        .unwrap_or("Repositório");
    last_seg.chars().take(40).collect()
}

fn next_repository_id(existing: &[DevPanelRepositoryConfigV1]) -> String {
    let mut seq = existing.len() + 1;
    // Busca o menor sufixo numérico ainda livre para garantir ID único após remoções.
    loop {
        let candidate = format!("repo-{seq}");
        if !existing.iter().any(|item| item.id == candidate) {
            return candidate;
        }
        seq += 1;
    }
}

fn classify_commit_kind(subject: &str) -> String {
    let lower = subject.trim().to_ascii_lowercase();
    for kind in ["fix", "feat", "docs", "sec", "refactor"] {
        if lower.starts_with(kind) {
            return kind.to_owned();
        }
    }
    "chore".to_owned()
}

fn build_language_shares(weights: &HashMap<String, u64>) -> Vec<DevPanelLanguageShareV1> {
    if weights.is_empty() {
        return Vec::new();
    }
    let total: u64 = weights.values().sum::<u64>().max(1);
    let mut items: Vec<(String, u64)> = weights.iter().map(|(k, v)| (k.clone(), *v)).collect();
    items.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    items.truncate(8);

    items
        .into_iter()
        .map(|(name, weight)| {
            let pct = ((weight * 100) / total).clamp(1, 100) as u8;
            DevPanelLanguageShareV1 {
                accent: language_accent_hex(&name).to_owned(),
                name,
                percent: pct,
            }
        })
        .collect()
}

fn language_accent_hex(name: &str) -> &'static str {
    match name {
        "TypeScript" => "#59aaff",
        "Rust" => "#c44252",
        "CSS" => "#58d6a0",
        "HTML" => "#a99cff",
        "JavaScript" => "#f0ae60",
        "JSON" => "#8bb9ff",
        "TOML" => "#c49c5e",
        "Python" => "#70cbb1",
        "C#" => "#83a8ff",
        _ => "#a7a6ae",
    }
}

fn compute_sustainability_score(
    pc_active_minutes: u32,
    health_breaks: u32,
    context_switches: u32,
) -> (u8, String) {
    let base = 86_i32;
    let overwork_penalty = (pc_active_minutes.saturating_sub(540) / 30) as i32 * 4;
    let switch_penalty = (context_switches.saturating_sub(6) / 3) as i32 * 3;
    let break_bonus = (health_breaks.min(6) * 4) as i32;
    let score = (base - overwork_penalty - switch_penalty + break_bonus).clamp(25, 98) as u8;
    let label = if score >= 75 {
        "Ritmo sustentável"
    } else if score >= 50 {
        "Atenção às pausas"
    } else {
        "Carga elevada"
    };
    (score, label.to_owned())
}

fn build_timeline_from_hours(
    active_hours: &[u8; 24],
    telemetry: FocusAndRitualTelemetry,
) -> Vec<DevPanelHourlySlotV1> {
    let mut slots = Vec::with_capacity(24);
    for (hr, &mins) in active_hours.iter().enumerate() {
        let focus_slot = telemetry.focus_minutes_today > 0 && mins > 0 && hr % 2 == 1;
        let break_slot = telemetry.health_breaks_today > 0 && mins > 0 && hr == 16;
        slots.push(DevPanelHourlySlotV1 {
            hour: hr as u8,
            active_minutes: mins,
            is_focus: focus_slot,
            has_health_break: break_slot,
            context_switches: if mins > 0 { 1 } else { 0 },
        });
    }
    slots
}

fn build_daily_summary_sentence(
    commits_today: u32,
    wip_files: u32,
    focus_minutes: u32,
    commits: &[DevPanelDailyCommitV1],
    repo_count: usize,
) -> String {
    if commits.is_empty() && wip_files == 0 {
        return format!(
            "Nenhum commit do autor filtrado hoje nos {repo_count} repositório(s) configurado(s); {focus_minutes} min de foco acumulados no Tokibi."
        );
    }
    let highlights: Vec<&str> = commits
        .iter()
        .take(3)
        .map(|c| c.summary.as_str())
        .collect();
    if highlights.is_empty() {
        return format!(
            "{wip_files} arquivo(s) em andamento (WIP) nos {repo_count} repositório(s) locais e {focus_minutes} min de foco hoje."
        );
    }
    format!(
        "Hoje foram registrados {commits_today} commit(s) ({wip_files} arquivo(s) WIP) e {focus_minutes} min de foco. Destaques: {}.",
        highlights.join("; ")
    )
}

/// Formata o relatório do dia em `Markdown`, `Slack` ou `Texto`.
pub fn format_report_text(
    format: DevPanelReportFormatV1,
    today_date: &str,
    commits: &[DevPanelDailyCommitV1],
    summary_text: &str,
    focus_minutes: u32,
    wip_files: u32,
) -> String {
    let commit_lines_md = if commits.is_empty() {
        "- Nenhuma entrega commitada hoje até o momento".to_owned()
    } else {
        commits
            .iter()
            .map(|c| format!("- [{}] {}", c.repo_name, c.summary))
            .collect::<Vec<_>>()
            .join("\n")
    };
    let commit_lines_slack = if commits.is_empty() {
        "• Nenhuma entrega commitada hoje até o momento".to_owned()
    } else {
        commits
            .iter()
            .map(|c| format!("• [{}] {}", c.repo_name, c.summary))
            .collect::<Vec<_>>()
            .join("\n")
    };

    match format {
        DevPanelReportFormatV1::Markdown => format!(
            "## Daily · {today_date}\n\n### Commits e WIP ({wip_files} em andamento · {focus_minutes} min foco)\n{commit_lines_md}\n\n### Resumo do dia\n{summary_text}"
        ),
        DevPanelReportFormatV1::Slack => format!(
            "*Daily · {today_date}* ({focus_minutes} min foco · {wip_files} arquivos WIP)\n{commit_lines_slack}\n\n*Resumo:* {summary_text}"
        ),
        DevPanelReportFormatV1::Plain => format!(
            "Daily de {today_date} ({focus_minutes} min foco, {wip_files} arquivos WIP).\n\nCommits do dia:\n{commit_lines_md}\n\nResumo:\n{summary_text}"
        ),
    }
}

fn format_date_short_pt(serial: i64) -> String {
    let (_, m, d) = civil_from_days(serial);
    format!("{d:02} {}", month_short_pt(m))
}

fn format_date_full_pt(serial: i64) -> String {
    let (_, m, d) = civil_from_days(serial);
    let wd = weekday_full_pt(serial);
    format!("{wd}, {d} de {}", month_full_pt(m))
}

fn month_short_pt(m: u32) -> &'static str {
    match m {
        1 => "jan",
        2 => "fev",
        3 => "mar",
        4 => "abr",
        5 => "mai",
        6 => "jun",
        7 => "jul",
        8 => "ago",
        9 => "set",
        10 => "out",
        11 => "nov",
        _ => "dez",
    }
}

fn month_full_pt(m: u32) -> &'static str {
    match m {
        1 => "janeiro",
        2 => "fevereiro",
        3 => "março",
        4 => "abril",
        5 => "maio",
        6 => "junho",
        7 => "julho",
        8 => "agosto",
        9 => "setembro",
        10 => "outubro",
        11 => "novembro",
        _ => "dezembro",
    }
}

/// Calcula dia da semana em português (`1970-01-01` foi quinta-feira).
fn weekday_full_pt(serial: i64) -> &'static str {
    match (serial + 4).rem_euclid(7) {
        0 => "domingo",
        1 => "segunda-feira",
        2 => "terça-feira",
        3 => "quarta-feira",
        4 => "quinta-feira",
        5 => "sexta-feira",
        _ => "sábado",
    }
}

fn format_ymd_from_serial(serial: i64) -> String {
    let (y, m, d) = civil_from_days(serial);
    format!("{y:04}-{m:02}-{d:02}")
}

fn format_decimal_pt(value: f64) -> String {
    format!("{value:.1}").replace('.', ",")
}

fn build_delivery_series_from_counts(
    today_date: &str,
    counts: &HashMap<String, u32>,
) -> Vec<DevPanelDeliveryDayV1> {
    let end_serial = parse_date_serial(today_date).unwrap_or(20_776);
    let start_serial = end_serial - (DELIVERY_DAYS_WINDOW as i64 - 1);
    let mut out = Vec::with_capacity(DELIVERY_DAYS_WINDOW);
    for offset in 0..DELIVERY_DAYS_WINDOW {
        let serial = start_serial + offset as i64;
        let ymd = format_ymd_from_serial(serial);
        let commits = *counts.get(&ymd).unwrap_or(&0);
        out.push(DevPanelDeliveryDayV1 {
            date: ymd,
            label_short: format_date_short_pt(serial),
            label_full: format_date_full_pt(serial),
            commits,
        });
    }
    out
}

fn build_heatmap_from_counts(
    today_date: &str,
    counts: &HashMap<String, u32>,
) -> Vec<DevPanelHeatmapCellV1> {
    let end_serial = parse_date_serial(today_date).unwrap_or(20_776);
    let start_serial = end_serial - (HEATMAP_DAYS_WINDOW as i64 - 1);
    // Seg=0 .. Dom=6: `1970-01-01` (serial 0) é quinta-feira (`+3` relativo a segunda).
    let leading_blank = ((start_serial + 3).rem_euclid(7)) as usize;
    let total_cells = leading_blank + HEATMAP_DAYS_WINDOW;
    let weeks = (total_cells + 6) / 7;
    let trailing_blank = weeks * 7 - total_cells;

    let max_count = counts.values().copied().max().unwrap_or(1).max(1);
    let mut cells = Vec::with_capacity(weeks * 7);

    for _ in 0..leading_blank {
        cells.push(DevPanelHeatmapCellV1 {
            date: String::new(),
            label_full: String::new(),
            count: 0,
            level: 0,
            is_placeholder: true,
        });
    }
    for offset in 0..HEATMAP_DAYS_WINDOW {
        let serial = start_serial + offset as i64;
        let ymd = format_ymd_from_serial(serial);
        let count = *counts.get(&ymd).unwrap_or(&0);
        let level = if count == 0 {
            0
        } else {
            (((count * 4) + max_count - 1) / max_count).clamp(1, 4) as u8
        };
        let label_full = if count == 0 {
            format!("{} · sem commits", format_date_full_pt(serial))
        } else {
            format!("{} · {} commit(s)", format_date_full_pt(serial), count)
        };
        cells.push(DevPanelHeatmapCellV1 {
            date: ymd,
            label_full,
            count,
            level,
            is_placeholder: false,
        });
    }
    for _ in 0..trailing_blank {
        cells.push(DevPanelHeatmapCellV1 {
            date: String::new(),
            label_full: String::new(),
            count: 0,
            level: 0,
            is_placeholder: true,
        });
    }
    cells
}

fn build_demo_delivery_series(today_date: &str) -> Vec<DevPanelDeliveryDayV1> {
    let end_serial = parse_date_serial(today_date).unwrap_or(20_776);
    let start_serial = end_serial - (DELIVERY_DAYS_WINDOW as i64 - 1);
    let inactive_days = [1_usize, 8, 15, 22, 29, 36, 43];
    let mut out = Vec::with_capacity(DELIVERY_DAYS_WINDOW);
    let mut active_slot = 0_u32;

    for day_idx in 0..DELIVERY_DAYS_WINDOW {
        let serial = start_serial + day_idx as i64;
        let dow = (serial + 4).rem_euclid(7);
        let commits = if day_idx == 54 {
            13
        } else if dow != 0 && dow != 6 && !inactive_days.contains(&day_idx) {
            let slot = (active_slot * 17) % 37;
            active_slot += 1;
            if slot < 2 {
                2
            } else if slot < 6 {
                3
            } else if slot < 20 {
                4
            } else if slot < 32 {
                5
            } else {
                6
            }
        } else {
            0
        };
        out.push(DevPanelDeliveryDayV1 {
            date: format_ymd_from_serial(serial),
            label_short: format_date_short_pt(serial),
            label_full: format_date_full_pt(serial),
            commits,
        });
    }
    out
}

fn build_demo_heatmap(today_date: &str) -> Vec<DevPanelHeatmapCellV1> {
    let end_serial = parse_date_serial(today_date).unwrap_or(20_776);
    let start_serial = end_serial - (HEATMAP_DAYS_WINDOW as i64 - 1);
    let mut counts = HashMap::new();
    for day_idx in 0..HEATMAP_DAYS_WINDOW {
        let serial = start_serial + day_idx as i64;
        let noise = (day_idx * 7 + 6 + (day_idx / 5)) % 11;
        let c = if noise < 3 {
            0
        } else if noise < 5 {
            1
        } else if noise < 7 {
            3
        } else if noise < 9 {
            5
        } else {
            7
        };
        counts.insert(format_ymd_from_serial(serial), c);
    }
    build_heatmap_from_counts(today_date, &counts)
}

fn build_demo_timeline() -> Vec<DevPanelHourlySlotV1> {
    let activity = [0_u8, 0, 0, 0, 0, 0, 0, 0, 22, 48, 54, 35, 0, 31, 47, 42, 31, 28, 17, 53, 0, 0, 0, 0];
    let switches = [0_u8, 0, 0, 0, 0, 0, 0, 0, 1, 1, 2, 1, 0, 1, 1, 2, 1, 2, 1, 1, 0, 0, 0, 0];
    let mut out = Vec::with_capacity(24);
    for hr in 0..24_usize {
        out.push(DevPanelHourlySlotV1 {
            hour: hr as u8,
            active_minutes: activity[hr],
            is_focus: matches!(hr, 9 | 10 | 14 | 15 | 16),
            has_health_break: matches!(hr, 11 | 16),
            context_switches: switches[hr],
        });
    }
    out
}

fn build_demo_agent_sessions() -> Vec<DevPanelAgentSessionV1> {
    vec![
        DevPanelAgentSessionV1 {
            id: "claude-working".to_owned(),
            provider: "Claude Code".to_owned(),
            project: "Tokibi · Painel do Desenvolvedor".to_owned(),
            status_label: "Trabalhando".to_owned(),
            state: DevPanelAgentStateV1::Working,
            task: "Refinando a visualização de agentes".to_owned(),
            category: "Categoria segura · edição de interface".to_owned(),
            last_seen: "Atualização demonstrativa · 14:32".to_owned(),
            timeline: vec![
                DevPanelAgentTimelineItemV1 {
                    time: "14:32".to_owned(),
                    title: "Ferramenta em execução".to_owned(),
                    detail: "Edição de interface · conteúdo omitido".to_owned(),
                },
                DevPanelAgentTimelineItemV1 {
                    time: "14:31".to_owned(),
                    title: "Analisando contexto".to_owned(),
                    detail: "Detalhes da solicitação não exibidos".to_owned(),
                },
                DevPanelAgentTimelineItemV1 {
                    time: "14:30".to_owned(),
                    title: "Sessão iniciada".to_owned(),
                    detail: "Claude Code · demonstração".to_owned(),
                },
            ],
        },
        DevPanelAgentSessionV1 {
            id: "codex-thinking".to_owned(),
            provider: "Codex CLI".to_owned(),
            project: "Atlas · workspace de exemplo".to_owned(),
            status_label: "Pensando".to_owned(),
            state: DevPanelAgentStateV1::Thinking,
            task: "Analisando solicitações recentes".to_owned(),
            category: "Categoria segura · leitura de contexto".to_owned(),
            last_seen: "Atualização demonstrativa · 14:28".to_owned(),
            timeline: vec![
                DevPanelAgentTimelineItemV1 {
                    time: "14:28".to_owned(),
                    title: "Contexto em análise".to_owned(),
                    detail: "Conteúdo de entrada omitido".to_owned(),
                },
                DevPanelAgentTimelineItemV1 {
                    time: "14:27".to_owned(),
                    title: "Sessão retomada".to_owned(),
                    detail: "Codex CLI · demonstração".to_owned(),
                },
                DevPanelAgentTimelineItemV1 {
                    time: "14:26".to_owned(),
                    title: "Sessão iniciada".to_owned(),
                    detail: "Projeto de exemplo".to_owned(),
                },
            ],
        },
        DevPanelAgentSessionV1 {
            id: "claude-waiting".to_owned(),
            provider: "Claude Code".to_owned(),
            project: "Workspace de demonstração".to_owned(),
            status_label: "Aguardando".to_owned(),
            state: DevPanelAgentStateV1::Waiting,
            task: "Aguardando orientação".to_owned(),
            category: "Sem ferramenta em execução".to_owned(),
            last_seen: "Atualização demonstrativa · 14:12".to_owned(),
            timeline: vec![
                DevPanelAgentTimelineItemV1 {
                    time: "14:12".to_owned(),
                    title: "Aguardando orientação".to_owned(),
                    detail: "Nenhuma solicitação exibida".to_owned(),
                },
                DevPanelAgentTimelineItemV1 {
                    time: "14:10".to_owned(),
                    title: "Atividade concluída".to_owned(),
                    detail: "Resumo omitido nesta prévia".to_owned(),
                },
                DevPanelAgentTimelineItemV1 {
                    time: "14:04".to_owned(),
                    title: "Sessão iniciada".to_owned(),
                    detail: "Claude Code · demonstração".to_owned(),
                },
            ],
        },
        DevPanelAgentSessionV1 {
            id: "codex-completed".to_owned(),
            provider: "Codex CLI".to_owned(),
            project: "Projeto de exemplo".to_owned(),
            status_label: "Concluída".to_owned(),
            state: DevPanelAgentStateV1::Completed,
            task: "Revisão de contexto concluída".to_owned(),
            category: "Sessão demonstrativa encerrada".to_owned(),
            last_seen: "Atualização demonstrativa · 13:54".to_owned(),
            timeline: vec![
                DevPanelAgentTimelineItemV1 {
                    time: "13:54".to_owned(),
                    title: "Sessão concluída".to_owned(),
                    detail: "Resultado omitido nesta prévia".to_owned(),
                },
                DevPanelAgentTimelineItemV1 {
                    time: "13:51".to_owned(),
                    title: "Revisando contexto".to_owned(),
                    detail: "Conteúdo de ferramenta omitido".to_owned(),
                },
                DevPanelAgentTimelineItemV1 {
                    time: "13:48".to_owned(),
                    title: "Sessão iniciada".to_owned(),
                    detail: "Codex CLI · demonstração".to_owned(),
                },
            ],
        },
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_author_emails_normaliza_e_rejeita_invalidos() {
        let parsed = parse_author_emails("Dev@Exemplo.com, outro@tokibi.ai, Dev@exemplo.com").unwrap();
        assert_eq!(parsed, vec!["dev@exemplo.com", "outro@tokibi.ai"]);
        assert!(parse_author_emails("sem_arroba").is_err());
        assert!(parse_author_emails("dev@sem_ponto").is_err());
        assert_eq!(parse_author_emails("   ").unwrap(), Vec::<String>::new());
    }

    #[test]
    fn engine_alterna_demonstrativo_e_git_local_com_relatorios() {
        let mut engine = DevPanelEngine::from_persisted(None);
        let demo = engine.build_snapshot(
            "2026-11-19",
            "Atualizado às 14:30",
            FocusAndRitualTelemetry {
                focus_minutes_today: 75,
                focus_sessions_today: 3,
                focus_streak_days: 4,
                health_breaks_today: 2,
            },
            &[],
        );
        assert_eq!(demo.data_mode, DevPanelDataModeV1::Demonstrative);
        assert_eq!(demo.focus_minutes_today, 75);
        assert_eq!(demo.delivery_series.len(), 60);
        assert_eq!(demo.heatmap_90d.len() % 7, 0);

        let added = engine.add_repository(r"F:\.Projetos\tokibi-dock-ai", None).unwrap();
        assert_eq!(added.name, "tokibi-dock-ai");
        assert!(engine.add_repository(r"f:\.projetos\tokibi-dock-ai", None).is_err());

        let mut counts = HashMap::new();
        counts.insert("2026-11-19".to_owned(), 4);
        let mut langs = HashMap::new();
        langs.insert("Rust".to_owned(), 300);
        langs.insert("TypeScript".to_owned(), 700);

        let obs = vec![GitRepoObservation {
            id: added.id.clone(),
            name: added.name.clone(),
            path: added.path.clone(),
            branch: "main".to_owned(),
            ready: true,
            commits_today: 4,
            lines_added_today: 180,
            lines_removed_today: 42,
            dirty_files: 3,
            daily_commits: vec![("feat(devpanel): integra motor".to_owned(), "14:15".to_owned())],
            commit_counts_by_date: counts,
            language_weights: langs,
            commit_hours_today: vec![10, 14],
        }];

        let local = engine.build_snapshot(
            "2026-11-19",
            "Atualizado às 14:30",
            FocusAndRitualTelemetry::default(),
            &obs,
        );
        assert_eq!(local.data_mode, DevPanelDataModeV1::LocalGit);
        assert_eq!(local.commits_today, 4);
        assert_eq!(local.wip_files_count, 3);
        assert_eq!(local.languages_today[0].name, "TypeScript");
        assert_eq!(local.languages_today[0].percent, 70);
        assert!(local.report_preview.contains("feat(devpanel): integra motor"));

        let slack = format_report_text(
            DevPanelReportFormatV1::Slack,
            "2026-11-19",
            &local.daily_commits,
            &local.daily_summary_text,
            50,
            3,
        );
        assert!(slack.contains("*Daily · 2026-11-19*"));
    }
}
