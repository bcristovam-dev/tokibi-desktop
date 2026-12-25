//! Estado persistente dos relógios, listas, contadores e tarefas manuais de Rotinas.

use std::{
    borrow::Cow,
    collections::BTreeMap,
    fs,
    io::{self, Read, Write},
    path::PathBuf,
};

use serde::{Deserialize, Serialize};
use tokibi_contracts::gadgets_hub::{
    GadgetsPageV1, GadgetsPersistedConfigV1, GadgetsShortcutV1, GadgetsWidgetPlacementV1, PanelTaskViewV1, PanelWidgetViewV1,
};
use tokibi_core::call_cards::call_action_allowed;
use tokibi_core::device_cards::device_action_allowed;
use tokibi_core::music_cards::music_action_allowed;
use tokibi_core::obs_cards::obs_action_allowed;
use tokibi_core::pc_cards::pc_action_allowed;
use tokibi_core::tool_cards::tool_action_allowed;
use tokibi_core::gadgets_hub::external_shortcut_url;

const MAX_FILE: u64 = 2 * 1024 * 1024;
const MAX_TASKS: usize = 8_192;
const MAX_CARD_ITEMS: usize = 64;
const MAX_ROUTINE_ROWS: usize = 32;
const MAX_LAPS: usize = 50;
const MAX_COUNTER: u32 = 999_999_999;
const MAX_COUNTER_STEP: u32 = 100;
const MINUTE_MS: i64 = 60_000;
/// Começo da chave das listas da placa. Nenhum ID salvo aceita esse caractere, então elas não se misturam com as do celular.
const BOARD_KEY: char = '\u{1e}';
const DEFAULT_PRESETS: [i64; 6] = [1, 3, 5, 10, 15, 25];

pub(crate) type PanelViews = BTreeMap<String, BTreeMap<String, PanelWidgetViewV1>>;

/// Ação admitida apenas sobre um cartão existente da página identificada.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct PanelWidgetRequest {
    pub page_id: String,
    pub widget_id: String,
    /// Tipo da camada quando o cartão salvo é um Smart Stack.
    pub layer: Option<String>,
    pub action: PanelWidgetAction,
}

/// Operações fechadas dos cartões. Os parâmetros são conferidos na configuração salva.
#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub(crate) enum PanelWidgetAction {
    Start,
    Pause,
    Reset,
    Preset {
        minutes: i64,
    },
    Lap,
    SetTask {
        id: String,
        done: bool,
    },
    CountUp,
    CountDown,
    CountReset,
    FocusStart,
    FocusPause,
    FocusResume,
    FocusReset,
    FocusSkip,
    FocusProfile {
        index: usize,
    },
    FocusClearProfile,
    OpenPlaylist {
        #[serde(rename = "shortcutId")]
        shortcut_id: String,
    },
}

/// Registro das tarefas manuais, preservando o identificador e a data da instalação anterior.
#[derive(Clone, Serialize, Deserialize, PartialEq, Eq)]
pub(crate) struct RoutineTask {
    id: String,
    day: String,
    title: String,
    done: bool,
}

/// Leitura de Rotinas ou alteração pontual, para evitar sobrescrever outras tarefas em outra janela.
#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub(crate) enum RoutineAction {
    Read,
    Import { tasks: Vec<RoutineTask> },
    Add { task: RoutineTask },
    Rename { id: String, title: String },
    SetDone { id: String, done: bool },
    Remove { id: String },
}

/// Cópia local de Rotinas, com revisão para ordenar respostas e eventos concorrentes.
#[derive(Clone, Serialize)]
pub(crate) struct RoutineView {
    pub revision: u64,
    pub tasks: Vec<RoutineTask>,
}

/// Relógio sem tick no backend. O prazo ou início absoluto deixa o estado recuperável após reiniciar.
#[derive(Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
struct Clock {
    duration_ms: Option<i64>,
    stored_ms: i64,
    anchor_ms: Option<i64>,
    laps: Vec<i64>,
}

impl Clock {
    /// Calcula o saldo do timer ou o tempo do cronômetro em `now`, sem alterar o relógio.
    fn elapsed_or_left(&self, now: i64) -> i64 {
        match (self.duration_ms, self.anchor_ms) {
            (Some(_), Some(end)) => end.saturating_sub(now).max(0),
            (None, Some(start)) => self
                .stored_ms
                .saturating_add(now.saturating_sub(start).max(0)),
            (_, None) => self.stored_ms,
        }
    }

    /// Usa `widget` para escolher o relógio inicial e os presets válidos. `now` é o tempo UNIX em ms.
    fn apply(
        &mut self,
        widget: &GadgetsWidgetPlacementV1,
        action: PanelWidgetAction,
        now: i64,
    ) -> Result<(), &'static str> {
        match action {
            PanelWidgetAction::Start => {
                let elapsed_or_left = self.elapsed_or_left(now);
                if let Some(duration) = self.duration_ms {
                    if self.anchor_ms.is_none_or(|end| end <= now) {
                        self.stored_ms = if elapsed_or_left > 0 {
                            elapsed_or_left
                        } else {
                            duration
                        };
                        self.anchor_ms = Some(now.saturating_add(self.stored_ms));
                    }
                } else if self.anchor_ms.is_none() {
                    self.anchor_ms = Some(now);
                }
            }
            PanelWidgetAction::Pause => {
                self.stored_ms = self.elapsed_or_left(now);
                self.anchor_ms = None;
            }
            PanelWidgetAction::Reset => {
                self.stored_ms = self.duration_ms.unwrap_or(0);
                self.anchor_ms = None;
                self.laps.clear();
            }
            PanelWidgetAction::Preset { minutes }
                if self.duration_ms.is_some() && timer_presets(widget).contains(&minutes) =>
            {
                let duration = minutes * MINUTE_MS;
                self.duration_ms = Some(duration);
                self.stored_ms = duration;
                self.anchor_ms = Some(now.saturating_add(duration));
            }
            PanelWidgetAction::Lap if self.duration_ms.is_none() && self.anchor_ms.is_some() => {
                if self.laps.len() >= MAX_LAPS {
                    return Err("panel_lap_limit");
                }
                self.laps.push(self.elapsed_or_left(now));
            }
            _ => return Err("panel_widget_action_invalid"),
        }
        Ok(())
    }
}

/// Marcações vinculadas à data local ou preservadas entre dias pela opção do cartão.
#[derive(Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
struct Checklist {
    day: String,
    checked: std::collections::BTreeSet<String>,
}

/// Valor exibido no contador e data local da última alteração.
#[derive(Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
struct Counter {
    day: String,
    value: u32,
}

impl Counter {
    /// Retorna o valor atual do `widget`, considerando seu reinício diário na data `today`.
    fn visible_value(&self, widget: &GadgetsWidgetPlacementV1, today: &str) -> u32 {
        if is_daily(widget) && self.day != today {
            0
        } else {
            self.value.min(MAX_COUNTER)
        }
    }

    /// Aplica `action` com o passo do `widget` salvo e usa `today` para a virada do dia.
    fn apply(
        &mut self,
        widget: &GadgetsWidgetPlacementV1,
        action: PanelWidgetAction,
        today: &str,
    ) -> Result<(), &'static str> {
        let value = self.visible_value(widget, today);
        let step = widget
            .options
            .get("step")
            .and_then(|step| step.parse::<u32>().ok())
            .filter(|step| (1..=MAX_COUNTER_STEP).contains(step))
            .unwrap_or(1);
        self.value = match action {
            PanelWidgetAction::CountUp => value.saturating_add(step).min(MAX_COUNTER),
            PanelWidgetAction::CountDown => value.saturating_sub(step),
            PanelWidgetAction::CountReset => 0,
            _ => return Err("panel_widget_action_invalid"),
        };
        self.day = today.to_owned();
        Ok(())
    }
}

/// Dados privados do arquivo, separados do layout exportável do Hub.
#[derive(Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(default)]
struct PanelData {
    clocks: BTreeMap<String, Clock>,
    checklists: BTreeMap<String, Checklist>,
    counters: BTreeMap<String, Counter>,
    routines: Option<Vec<RoutineTask>>,
    routine_revision: u64,
}

/// Armazena a última gravação confirmada. O mutex do Hub serializa leituras e alterações.
pub(crate) struct PanelStore {
    path: Option<PathBuf>,
    data: Result<PanelData, &'static str>,
}

impl PanelStore {
    /// Identifica se alguma das `pages` precisa de uma nova projeção na virada do dia.
    pub(crate) fn has_daily_cards(pages: &[GadgetsPageV1]) -> bool {
        pages.iter().flat_map(|page| &page.widgets).any(|widget| {
            matches!(widget.widget_type.as_str(), "checklist" | "counter") && is_daily(widget)
                || stack_layers(widget).into_iter().any(|layer| {
                    layer.enabled
                        && matches!(layer.kind.as_str(), "checklist" | "counter")
                        && is_daily(&stack_widget(widget, &layer.kind))
                })
        })
    }

    /// Carrega o arquivo `path` resolvido no diretório privado do app, com leitura limitada a `MAX_FILE`.
    pub(crate) fn load(path: Option<PathBuf>) -> Self {
        let data = path.as_deref().map_or_else(
            || Ok(PanelData::default()),
            |path| {
                let file = match fs::File::open(path) {
                    Ok(file) => file,
                    Err(err) if err.kind() == io::ErrorKind::NotFound => {
                        return Ok(PanelData::default());
                    }
                    Err(_) => return Err("panel_store_read_failed"),
                };
                let mut bytes = Vec::new();
                file.take(MAX_FILE + 1)
                    .read_to_end(&mut bytes)
                    .map_err(|_| "panel_store_read_failed")?;
                if bytes.len() as u64 > MAX_FILE {
                    return Err("panel_store_limit");
                }
                serde_json::from_slice(&bytes).map_err(|_| "panel_store_invalid")
            },
        );
        Self { path, data }
    }

    /// Persiste `next` e só troca o estado em memória após a substituição do arquivo completo.
    fn commit(&mut self, next: PanelData) -> Result<(), &'static str> {
        if self.data.as_ref().is_ok_and(|old| *old == next) {
            return Ok(());
        }
        let path = self.path.as_ref().ok_or("panel_store_unavailable")?;
        let bytes = serde_json::to_vec(&next).map_err(|_| "panel_store_invalid")?;
        if bytes.len() as u64 > MAX_FILE {
            return Err("panel_store_limit");
        }
        let parent = path.parent().ok_or("panel_store_unavailable")?;
        fs::create_dir_all(parent).map_err(|_| "panel_store_write_failed")?;
        let tmp = path.with_extension("tmp");
        {
            let mut file = fs::File::create(&tmp).map_err(|_| "panel_store_write_failed")?;
            file.write_all(&bytes)
                .and_then(|()| file.sync_all())
                .map_err(|_| "panel_store_write_failed")?;
        }
        fs::rename(&tmp, path).map_err(|_| "panel_store_replace_failed")?;
        self.data = Ok(next);
        Ok(())
    }

    /// Projeta apenas cartões das `pages` fornecidas. Em `today`, listas diárias iniciam desmarcadas.
    pub(crate) fn views<'a>(
        &self,
        pages: impl Iterator<Item = &'a GadgetsPageV1>,
        today: &str,
    ) -> PanelViews {
        let Ok(data) = &self.data else {
            return BTreeMap::new();
        };
        let mut result = BTreeMap::new();
        // Percorre páginas e cartões salvos, incluindo apenas os tipos que mantêm estado no host.
        for page in pages {
            let mut widgets = BTreeMap::new();
            for widget in page.widgets.iter().flat_map(|widget| {
                std::iter::once(Cow::Borrowed(widget)).chain(
                    stack_layers(widget)
                        .into_iter()
                        .filter(|layer| layer.enabled)
                        .map(|layer| Cow::Owned(stack_widget(widget, &layer.kind))),
                )
            }) {
                let key = state_key(&page.id, &widget);
                let view = match widget.widget_type.as_str() {
                    "timer" | "stopwatch" | "meeting-timer" => {
                        let clock = current_clock(data.clocks.get(&key), &widget);
                        PanelWidgetViewV1 {
                            duration_ms: clock.duration_ms,
                            stored_ms: Some(clock.stored_ms),
                            anchor_ms: clock.anchor_ms,
                            laps: clock.laps,
                            ..Default::default()
                        }
                    }
                    "checklist" => PanelWidgetViewV1 {
                        tasks: Some(task_rows(data, &widget, &key, today)),
                        ..Default::default()
                    },
                    "counter" => PanelWidgetViewV1 {
                        count: Some(
                            data.counters
                                .get(&key)
                                .map_or(0, |counter| counter.visible_value(&widget, today)),
                        ),
                        ..Default::default()
                    },
                    _ => continue,
                };
                widgets.insert(widget.id.clone(), view);
            }
            if !widgets.is_empty() {
                result.insert(page.id.clone(), widgets);
            }
        }
        result
    }

    /// Tarefas de cada Lista de tarefas da `page` da placa em `today`.
    pub(crate) fn board_checklists(
        &self,
        page: &GadgetsPageV1,
        today: &str,
    ) -> BTreeMap<String, Vec<PanelTaskViewV1>> {
        self.board_tasks(&page.id, &page.board_widgets, today)
    }

    /// Tarefas das listas em `widgets`, da página `page` da placa, em `today`.
    fn board_tasks(&self, page: &str, widgets: &[GadgetsWidgetPlacementV1], today: &str) -> BTreeMap<String, Vec<PanelTaskViewV1>> {
        let Ok(data) = &self.data else {
            return BTreeMap::new();
        };
        widgets
            .iter()
            .filter(|w| w.widget_type == "checklist")
            .map(|widget| (widget.id.clone(), task_rows(data, widget, &board_key(page, &widget.id), today)))
            .collect()
    }

    /// Estado dos cartões do celular e da placa para o editor da janela principal, a partir de `config` em `today`.
    pub(crate) fn editor_views(&self, config: &GadgetsPersistedConfigV1, today: &str) -> PanelViews {
        let mut views = self.views(config.pages.iter(), today);
        for page in &config.board_pages {
            for (id, tasks) in self.board_tasks(&page.id, &page.board_widgets, today) {
                let view = PanelWidgetViewV1 { tasks: Some(tasks), ..Default::default() };
                views.entry(page.id.clone()).or_default().entry(id).or_insert(view);
            }
        }
        views
    }

    /// Marca uma tarefa pelo toque na placa. Devolve Rotinas quando a lista vem de lá.
    ///
    /// # Parâmetros
    /// - `config`: páginas salvas; o cartão precisa continuar nelas.
    /// - `page` e `widget`: página da placa e cartão tocado.
    /// - `id` e `done`: tarefa e situação nova.
    /// - `today`: data local.
    pub(crate) fn board_task(
        &mut self,
        config: &GadgetsPersistedConfigV1,
        page: &str,
        widget: &str,
        id: &str,
        done: bool,
        today: &str,
    ) -> Result<Option<RoutineView>, &'static str> {
        let card = config
            .board_pages
            .iter()
            .find(|item| item.id == page)
            .and_then(|item| item.board_widgets.iter().find(|card| card.id == widget && card.widget_type == "checklist"))
            .ok_or("panel_widget_unavailable")?;
        let mut next = self.data.as_ref().map_err(|e| *e)?.clone();
        let routines = set_task(&mut next, card, &board_key(page, widget), id, done, today)?;
        // Descarta as listas de cartões que já saíram da placa.
        let present: std::collections::BTreeSet<String> = config
            .board_pages
            .iter()
            .flat_map(|page| page.board_widgets.iter().filter(|card| card.widget_type == "checklist").map(|card| board_key(&page.id, &card.id)))
            .collect();
        next.checklists.retain(|key, _| !key.starts_with(BOARD_KEY) || present.contains(key));
        self.commit(next)?;
        Ok(routines)
    }

    /// Resolve `request` contra as páginas salvas. `remote` limita a páginas publicadas.
    /// Camadas são aceitas apenas quando o tipo está habilitado naquele Smart Stack.
    pub(crate) fn resolve_widget<'a>(
        pages: &'a [GadgetsPageV1],
        request: &PanelWidgetRequest,
        remote: bool,
    ) -> Result<(&'a GadgetsPageV1, Cow<'a, GadgetsWidgetPlacementV1>), &'static str> {
        let page = pages
            .iter()
            .find(|page| page.id == request.page_id && (!remote || page.shown))
            .ok_or("panel_widget_page_unavailable")?;
        let widget = page
            .widgets
            .iter()
            .find(|item| item.id == request.widget_id)
            .ok_or("panel_widget_unavailable")?;
        let Some(kind) = &request.layer else {
            return Ok((page, Cow::Borrowed(widget)));
        };
        if !stack_layers(widget)
            .iter()
            .any(|layer| layer.enabled && &layer.kind == kind)
        {
            return Err("panel_widget_layer_unavailable");
        }
        Ok((page, Cow::Owned(stack_widget(widget, kind))))
    }

    /// Aplica `request` sobre um cartão de `pages`. `now` usa ms UNIX e `today` é a data local.
    /// `remote` restringe as ações às páginas publicadas. Retorna a atualização de Rotinas quando aplicável.
    pub(crate) fn widget_action(
        &mut self,
        pages: &[GadgetsPageV1],
        request: PanelWidgetRequest,
        now: i64,
        today: &str,
        remote: bool,
    ) -> Result<Option<RoutineView>, &'static str> {
        let (page, widget) = Self::resolve_widget(pages, &request, remote)?;
        let widget = widget.as_ref();
        let key = state_key(&page.id, widget);
        let mut next = self.data.as_ref().map_err(|e| *e)?.clone();
        let routines = match widget.widget_type.as_str() {
            "timer" | "stopwatch" | "meeting-timer" => {
                let mut clock = current_clock(next.clocks.get(&key), widget);
                clock.apply(widget, request.action, now)?;
                next.clocks.insert(key, clock);
                None
            }
            "checklist" => {
                let PanelWidgetAction::SetTask { id, done } = request.action else {
                    return Err("panel_widget_action_invalid");
                };
                set_task(&mut next, widget, &key, &id, done, today)?
            }
            "counter" => {
                next.counters
                    .entry(key)
                    .or_default()
                    .apply(widget, request.action, today)?;
                None
            }
            _ => return Err("panel_widget_type_invalid"),
        };
        // Descarta dados de cartões ou páginas que já saíram da configuração salva.
        let present = |key: &str, kind: &str| {
            key.split_once(':').is_some_and(|(page_id, widget_id)| {
                pages
                    .iter()
                    .find(|page| page.id == page_id)
                    .is_some_and(|page| {
                        let matches_kind = |widget_kind: &str| {
                            if kind == "clock" {
                                matches!(widget_kind, "timer" | "stopwatch")
                            } else {
                                widget_kind == kind
                            }
                        };
                        page.widgets.iter().any(|w| {
                            if let Some((parent, layer)) = widget_id.split_once('\u{1f}') {
                                w.id == parent
                                    && matches_kind(layer)
                                    && stack_layers(w).iter().any(|item| item.kind == layer)
                            } else {
                                w.id == widget_id && matches_kind(&w.widget_type)
                            }
                        })
                    })
            })
        };
        // O timer de reunião vale enquanto algum cartão usar o mesmo ID, em qualquer página.
        let meetings: std::collections::BTreeSet<String> = pages
            .iter()
            .flat_map(|page| &page.widgets)
            .flat_map(|widget| {
                std::iter::once(Cow::Borrowed(widget)).chain(
                    stack_layers(widget)
                        .into_iter()
                        .map(|layer| Cow::Owned(stack_widget(widget, &layer.kind))),
                )
            })
            .filter(|widget| widget.widget_type == "meeting-timer")
            .map(|widget| state_key("", &widget))
            .collect();
        next.clocks
            .retain(|key, _| meetings.contains(key) || present(key, "clock"));
        next.checklists.retain(|key, _| key.starts_with(BOARD_KEY) || present(key, "checklist"));
        next.counters.retain(|key, _| present(key, "counter"));
        self.commit(next)?;
        Ok(routines)
    }

    /// Lê ou modifica uma tarefa manual com `action`. A importação do armazenamento antigo ocorre uma vez.
    pub(crate) fn routines(
        &mut self,
        action: RoutineAction,
    ) -> Result<(RoutineView, bool), &'static str> {
        let current = self.data.as_ref().map_err(|e| *e)?;
        if matches!(action, RoutineAction::Read) {
            return Ok((routine_view(current), false));
        }
        let mut next = current.clone();
        match action {
            RoutineAction::Import { tasks } if next.routines.is_none() => {
                if tasks.len() > MAX_TASKS {
                    return Err("panel_task_limit");
                }
                let mut seen = std::collections::BTreeSet::new();
                // Preserva a ordem original e descarta entradas inválidas ou IDs repetidos.
                next.routines = Some(
                    tasks
                        .into_iter()
                        .filter(|task| valid_task(task) && seen.insert(task.id.clone()))
                        .collect(),
                );
            }
            RoutineAction::Import { .. } => (),
            RoutineAction::Add { task } => {
                if !valid_task(&task) {
                    return Err("panel_task_invalid");
                }
                let tasks = next.routines.get_or_insert_with(Vec::new);
                if tasks.len() >= MAX_TASKS {
                    return Err("panel_task_limit");
                }
                if tasks.iter().all(|old| old.id != task.id) {
                    tasks.push(task);
                }
            }
            RoutineAction::Rename { id, title } => {
                if !valid_title(&title) {
                    return Err("panel_task_invalid");
                }
                find_task(next.routines.get_or_insert_with(Vec::new), &id)?.title = title;
            }
            RoutineAction::SetDone { id, done } => {
                find_task(next.routines.get_or_insert_with(Vec::new), &id)?.done = done
            }
            RoutineAction::Remove { id } => next
                .routines
                .get_or_insert_with(Vec::new)
                .retain(|task| task.id != id),
            RoutineAction::Read => unreachable!(),
        }
        let changed = next.routines != current.routines;
        if changed {
            next.routine_revision = next.routine_revision.saturating_add(1);
        }
        let view = routine_view(&next);
        self.commit(next)?;
        Ok((view, changed))
    }
}

/// Gera a chave de armazenamento para os IDs já validados de `page` e `widget`.
fn widget_key(page: &str, widget: &str) -> String {
    format!("{page}:{widget}")
}

/// Chave do estado de `widget` na página `page`. Timers de reunião com o mesmo ID compartilham a contagem.
fn state_key(page: &str, widget: &GadgetsWidgetPlacementV1) -> String {
    if widget.widget_type != "meeting-timer" {
        return widget_key(page, &widget.id);
    }
    let id: String = widget
        .options
        .get("timerId")
        .map_or("", |id| id.trim())
        .chars()
        .take(40)
        .collect();
    format!("@meeting:{}", if id.is_empty() { "default" } else { &id })
}

/// Camada que pode alterar estado no host. Tipos somente de leitura são selecionados no cliente.
#[derive(Deserialize)]
struct StackLayer {
    #[serde(rename = "type")]
    kind: String,
    #[serde(default = "enabled_by_default")]
    enabled: bool,
}

/// Camadas antigas sem a propriedade `enabled` ficam disponíveis.
fn enabled_by_default() -> bool {
    true
}

/// Lê as camadas salvas do `widget`, sem repetir o tipo.
fn all_stack_layers(widget: &GadgetsWidgetPlacementV1) -> Vec<StackLayer> {
    if widget.widget_type != "stack" {
        return Vec::new();
    }
    let Some(raw) = widget.options.get("widgets") else {
        return Vec::new();
    };
    let Ok(values) = serde_json::from_str::<Vec<serde_json::Value>>(raw) else {
        return Vec::new();
    };
    let mut seen = std::collections::BTreeSet::new();
    values
        .into_iter()
        .filter_map(|value| {
            if let Some(kind) = value.as_str() {
                Some(StackLayer {
                    kind: kind.trim().to_owned(),
                    enabled: true,
                })
            } else {
                serde_json::from_value::<StackLayer>(value)
                    .ok()
                    .map(|mut layer| {
                        layer.kind = layer.kind.trim().to_owned();
                        layer
                    })
            }
        })
        .filter(|layer| seen.insert(layer.kind.clone()))
        .collect()
}

/// Lê somente as camadas do `widget` que aceitam comandos validados pelo host.
fn stack_layers(widget: &GadgetsWidgetPlacementV1) -> Vec<StackLayer> {
    all_stack_layers(widget)
        .into_iter()
        .filter(|layer| {
            matches!(
                layer.kind.as_str(),
                "timer"
                    | "stopwatch"
                    | "meeting-timer"
                    | "counter"
                    | "checklist"
                    | "pomodoro"
                    | "focus-profile"
                    | "playlists"
            )
        })
        .collect()
}

/// Devolve o próprio cartão ou, em um Smart Stack, as camadas ligadas com suas opções.
fn effective_cards(widget: &GadgetsWidgetPlacementV1) -> Vec<Cow<'_, GadgetsWidgetPlacementV1>> {
    if widget.widget_type != "stack" {
        return vec![Cow::Borrowed(widget)];
    }
    all_stack_layers(widget)
        .into_iter()
        .filter(|layer| layer.enabled)
        .map(|layer| Cow::Owned(stack_widget(widget, &layer.kind)))
        .collect()
}

/// Todos os cartões em vigor nas páginas do celular e da placa, com as camadas ligadas de cada Smart Stack.
pub(crate) fn saved_cards(config: &GadgetsPersistedConfigV1) -> impl Iterator<Item = Cow<'_, GadgetsWidgetPlacementV1>> {
    let phone = config
        .pages
        .iter()
        .flat_map(|page| page.widgets.iter().chain(&page.board_widgets));
    let board = config.board_pages.iter().flat_map(|page| &page.board_widgets);
    phone.chain(board).flat_map(effective_cards)
}

/// Indica se algum cartão salvo mostra o clima, para a previsão se manter em dia só enquanto alguém a vê.
pub(crate) fn uses_weather(config: &GadgetsPersistedConfigV1) -> bool {
    saved_cards(config).any(|card| match card.widget_type.as_str() {
        "weather" | "forecast" | "sun" | "air" => true,
        "clock" => card.options.get("weather").is_none_or(|v| v != "false"),
        "html" => card.options.get("html").is_some_and(|code| code.contains("weather")),
        _ => false,
    })
}

/// Indica se algum cartão de letras salvo, ou camada ligada, autoriza a busca no LRCLIB.
pub(crate) fn lyrics_lookup_enabled(config: &GadgetsPersistedConfigV1) -> bool {
    saved_cards(config).any(|card| {
        card.widget_type == "lyrics" && card.options.get("lookup").is_some_and(|v| v == "true")
    })
}

/// Cartão `widget_id` de uma página publicada, se ele tiver a opção `key` ligada.
fn permitted_card<'a>(
    pages: &'a [GadgetsPageV1],
    widget_id: &str,
    key: &str,
) -> Option<Cow<'a, GadgetsWidgetPlacementV1>> {
    pages
        .iter()
        .filter(|page| page.shown)
        .flat_map(|page| &page.widgets)
        .flat_map(effective_cards)
        .find(|card| card.id == widget_id && card.options.get(key).is_some_and(|v| v == "true"))
}

/// Indica se o cartão `widget_id`, em uma página publicada, permite abrir jogos da Steam.
pub(crate) fn steam_launch_allowed(pages: &[GadgetsPageV1], widget_id: &str) -> bool {
    permitted_card(pages, widget_id, "allowLaunch")
        .is_some_and(|card| matches!(card.widget_type.as_str(), "steam-playing" | "steam-library"))
}

/// Cartão de notícias `widget_id` que permite abrir artigos no PC.
pub(crate) fn article_card<'a>(pages: &'a [GadgetsPageV1], widget_id: &str) -> Option<Cow<'a, GadgetsWidgetPlacementV1>> {
    permitted_card(pages, widget_id, "open")
        .filter(|card| matches!(card.widget_type.as_str(), "hackernews" | "feeds"))
}

/// Confere se algum cartão salvo `widget_id`, do celular ou da placa, pode executar `action` sobre `target`.
///
/// # Retorno
/// Código que explica a recusa.
pub(crate) fn pc_command_allowed(
    config: &GadgetsPersistedConfigV1,
    widget_id: &str,
    action: &str,
    target: &str,
) -> Result<(), &'static str> {
    let mut reason = "pc_control_not_allowed";
    for card in saved_cards(config).filter(|card| card.id == widget_id) {
        match pc_action_allowed(&card, &config.general, action, target) {
            Ok(()) => return Ok(()),
            Err(code) => reason = code,
        }
    }
    Err(reason)
}

/// Cartão salvo `widget_id` que pode executar `action` de agenda, Discord ou reunião.
pub(crate) fn call_card<'a>(config: &'a GadgetsPersistedConfigV1, widget_id: &str, action: &str) -> Result<Cow<'a, GadgetsWidgetPlacementV1>, &'static str> {
    let mut reason = "call_card_missing";
    for card in saved_cards(config).filter(|card| card.id == widget_id) {
        match call_action_allowed(&card, action) {
            Ok(()) => return Ok(card),
            Err(code) => reason = code,
        }
    }
    Err(reason)
}

/// Cartão salvo `widget_id` que pode executar `action` sobre `target` no Docker, no GitHub ou nos aplicativos.
pub(crate) fn tool_card<'a>(config: &'a GadgetsPersistedConfigV1, widget_id: &str, action: &str, target: &str) -> Result<Cow<'a, GadgetsWidgetPlacementV1>, &'static str> {
    let mut reason = "tool_card_missing";
    for card in saved_cards(config).filter(|card| card.id == widget_id) {
        match tool_action_allowed(&card, action, target) {
            Ok(()) => return Ok(card),
            Err(code) => reason = code,
        }
    }
    Err(reason)
}

/// Cartão salvo `widget_id` que pode executar `action` sobre `target` em um aparelho da rede local.
pub(crate) fn device_card<'a>(config: &'a GadgetsPersistedConfigV1, widget_id: &str, action: &str, target: &str) -> Result<Cow<'a, GadgetsWidgetPlacementV1>, &'static str> {
    let mut reason = "device_card_missing";
    for card in saved_cards(config).filter(|card| card.id == widget_id) {
        match device_action_allowed(&card, action, target) {
            Ok(()) => return Ok(card),
            Err(code) => reason = code,
        }
    }
    Err(reason)
}

/// Cartão salvo `widget_id` que pode executar `action` sobre `target` na rádio, no Spotify, no Plex ou no som do PC.
pub(crate) fn music_card<'a>(config: &'a GadgetsPersistedConfigV1, widget_id: &str, action: &str, target: &str) -> Result<Cow<'a, GadgetsWidgetPlacementV1>, &'static str> {
    let mut reason = "music_card_missing";
    for card in saved_cards(config).filter(|card| card.id == widget_id) {
        match music_action_allowed(&card, action, target) {
            Ok(()) => return Ok(card),
            Err(code) => reason = code,
        }
    }
    Err(reason)
}

/// Indica se o cartão de ditado `widget_id` pede Enter depois do texto.
pub(crate) fn dictation_enter(config: &GadgetsPersistedConfigV1, widget_id: &str) -> bool {
    saved_cards(config).any(|card| {
        card.id == widget_id && card.widget_type == "dictate" && card.options.get("enter").is_some_and(|value| value == "true")
    })
}

/// Indica se o cartão `widget_id`, do celular ou da placa, permite `action` no OBS.
pub(crate) fn obs_control_allowed(config: &GadgetsPersistedConfigV1, widget_id: &str, action: &str) -> bool {
    saved_cards(config).any(|card| card.id == widget_id && obs_action_allowed(&card, action))
}

/// Lê uma lista gravada pelo editor em JSON ou, em páginas antigas, uma linha por item.
pub(crate) fn option_lines(widget: &GadgetsWidgetPlacementV1, key: &str) -> Vec<String> {
    let raw = widget.options.get(key).map_or("", String::as_str);
    serde_json::from_str::<Vec<String>>(raw)
        .unwrap_or_else(|_| raw.lines().map(str::to_owned).collect())
        .into_iter()
        .map(|line| line.trim().to_owned())
        .filter(|line| !line.is_empty())
        .collect()
}

/// Recria o cartão da camada `kind` com as opções daquele `parent` e ID separado dos cartões comuns.
fn stack_widget(parent: &GadgetsWidgetPlacementV1, kind: &str) -> GadgetsWidgetPlacementV1 {
    GadgetsWidgetPlacementV1 {
        id: format!("{}\u{1f}{kind}", parent.id),
        widget_type: kind.to_owned(),
        title: String::new(),
        sub: String::new(),
        options: parent
            .options
            .get(&format!("layer-{kind}"))
            .and_then(|options| serde_json::from_str(options).ok())
            .unwrap_or_default(),
        ..parent.clone()
    }
}

/// Resolve `shortcut_id` entre os atalhos de URL selecionados no cartão salvo `widget`.
/// `shortcuts` é o cadastro atual do host, que pode ter mudado desde a última renderização.
pub(crate) fn playlist_shortcut_url(
    widget: &GadgetsWidgetPlacementV1,
    shortcut_id: &str,
    shortcuts: &[GadgetsShortcutV1],
) -> Result<String, &'static str> {
    if widget.widget_type != "playlists" {
        return Err("panel_widget_action_invalid");
    }
    let raw = widget.options.get("ids").map_or("", String::as_str);
    let ids = serde_json::from_str::<Vec<String>>(raw)
        .unwrap_or_else(|_| raw.lines().map(str::to_owned).collect());
    if shortcut_id.is_empty() || !ids.iter().any(|id| id.trim() == shortcut_id) {
        return Err("playlist_shortcut_not_selected");
    }
    let shortcut = shortcuts
        .iter()
        .find(|shortcut| shortcut.id == shortcut_id)
        .ok_or("playlist_shortcut_unavailable")?;
    external_shortcut_url(shortcut)
}

/// Lê até 12 perfis, com a mesma ordem de botões do cartão.
pub(crate) fn panel_profile_lines(raw: Option<&str>) -> Vec<String> {
    let raw = raw.unwrap_or_default();
    let mut lines: Vec<String> = serde_json::from_str::<Vec<String>>(raw)
        .unwrap_or_else(|_| raw.lines().map(str::to_owned).collect())
        .into_iter()
        .map(|line| line.trim().to_owned())
        .filter(|line| !line.is_empty())
        .take(12)
        .collect();
    if lines.is_empty() {
        lines = [
            "Foco | 25 | 5 | 4 | 15",
            "Estudo | 50 | 10 | 3 | 20",
            "Leitura | 15 | 3",
        ]
        .map(str::to_owned)
        .into();
    }
    lines
}

/// Seleciona presets suportados do `widget`, aceitando a lista JSON ou em linhas de versões anteriores.
fn timer_presets(widget: &GadgetsWidgetPlacementV1) -> Vec<i64> {
    let raw = widget.options.get("presets").map_or("", String::as_str);
    let configured = serde_json::from_str::<Vec<String>>(raw)
        .unwrap_or_else(|_| raw.lines().map(str::to_owned).collect());
    let mut minutes = Vec::new();
    // Conserva a ordem configurada e limita cada duração a três horas, como na barra.
    for value in configured {
        if let Ok(value) = value.trim().parse::<i64>() {
            if (1..=180).contains(&value) && !minutes.contains(&value) {
                minutes.push(value);
            }
        }
    }
    if minutes.is_empty() {
        DEFAULT_PRESETS.to_vec()
    } else {
        minutes
    }
}

/// Recupera o `clock` do tipo esperado ou inicializa a partir das opções do `widget`.
fn current_clock(clock: Option<&Clock>, widget: &GadgetsWidgetPlacementV1) -> Clock {
    let is_timer = widget.widget_type == "timer";
    if let Some(clock) = clock.filter(|clock| clock.duration_ms.is_some() == is_timer) {
        return clock.clone();
    }
    let duration_ms = is_timer.then(|| timer_presets(widget)[0] * MINUTE_MS);
    Clock {
        duration_ms,
        stored_ms: duration_ms.unwrap_or(0),
        ..Default::default()
    }
}

/// Verifica a origem Rotinas nas opções do `widget` salvo.
fn is_routines(widget: &GadgetsWidgetPlacementV1) -> bool {
    widget
        .options
        .get("source")
        .is_some_and(|s| s == "routines")
}

/// Lê a opção de reinício a cada dia do `widget` salvo.
fn is_daily(widget: &GadgetsWidgetPlacementV1) -> bool {
    widget.options.get("daily").is_none_or(|s| s != "false")
}

/// Chave da lista do cartão `widget` na página `page` da placa.
fn board_key(page: &str, widget: &str) -> String {
    format!("{BOARD_KEY}{}", widget_key(page, widget))
}

/// Marca ou desmarca uma tarefa em `data`. Devolve Rotinas quando a lista vem de lá.
///
/// # Parâmetros
/// - `widget` e `key`: cartão salvo e a chave da lista própria dele.
/// - `id` e `done`: tarefa e situação nova.
/// - `today`: data local; uma lista diária de outro dia começa desmarcada.
fn set_task(
    data: &mut PanelData,
    widget: &GadgetsWidgetPlacementV1,
    key: &str,
    id: &str,
    done: bool,
    today: &str,
) -> Result<Option<RoutineView>, &'static str> {
    let rows = task_rows(data, widget, key, today);
    let row = rows.iter().find(|row| row.id == id).ok_or("panel_task_unavailable")?;
    if is_routines(widget) {
        if row.done != done {
            find_task(data.routines.as_mut().ok_or("panel_task_unavailable")?, id)?.done = done;
            data.routine_revision = data.routine_revision.saturating_add(1);
        }
        return Ok(Some(routine_view(data)));
    }
    let list = data.checklists.entry(key.to_owned()).or_default();
    if is_daily(widget) && list.day != today {
        list.checked.clear();
    }
    list.day = today.to_owned();
    list.checked.retain(|checked| rows.iter().any(|row| row.id == *checked));
    if done {
        list.checked.insert(id.to_owned());
    } else {
        list.checked.remove(id);
    }
    Ok(None)
}

/// Filtra os itens visíveis do `widget` salvo usando `key`, a data `today` e o estado `data`.
fn task_rows(
    data: &PanelData,
    widget: &GadgetsWidgetPlacementV1,
    key: &str,
    today: &str,
) -> Vec<PanelTaskViewV1> {
    if is_routines(widget) {
        let mut items: Vec<_> = data
            .routines
            .as_deref()
            .unwrap_or_default()
            .iter()
            .filter(|task| task.day.as_str() <= today && (!task.done || task.day == today))
            .collect();
        items.sort_by(|a, b| a.day.cmp(&b.day));
        return items
            .into_iter()
            .take(MAX_ROUTINE_ROWS)
            .map(|task| PanelTaskViewV1 {
                id: task.id.clone(),
                title: task.title.chars().take(80).collect(),
                done: task.done,
            })
            .collect();
    }
    let raw = widget.options.get("items").map_or("", String::as_str);
    let items = serde_json::from_str::<Vec<String>>(raw)
        .unwrap_or_else(|_| raw.lines().map(str::to_owned).collect());
    let checked = data
        .checklists
        .get(key)
        .filter(|list| !is_daily(widget) || list.day == today);
    let mut occurrences = BTreeMap::<String, usize>::new();
    items
        .into_iter()
        .map(|item| item.trim().to_owned())
        .filter(|item| !item.is_empty())
        .take(MAX_CARD_ITEMS)
        .map(|title| {
            let count = occurrences.entry(title.clone()).or_default();
            *count += 1;
            let id = format!("{count}:{title}");
            let done = checked.is_some_and(|list| list.checked.contains(&id));
            PanelTaskViewV1 { id, title, done }
        })
        .collect()
}

/// Monta a visão local de Rotinas a partir do `data` confirmado.
fn routine_view(data: &PanelData) -> RoutineView {
    RoutineView {
        revision: data.routine_revision,
        tasks: data.routines.clone().unwrap_or_default(),
    }
}

/// Resolve `id` dentro da lista de `tasks` sem aceitar a criação implícita de itens.
fn find_task<'a>(
    tasks: &'a mut [RoutineTask],
    id: &str,
) -> Result<&'a mut RoutineTask, &'static str> {
    tasks
        .iter_mut()
        .find(|task| task.id == id)
        .ok_or("panel_task_unavailable")
}

/// Aceita `title` não vazio e com tamanho compatível com tarefas legadas e o limite de armazenamento.
fn valid_title(title: &str) -> bool {
    !title.trim().is_empty() && title.len() <= 4_096 && !title.contains('\0')
}

/// Valida a identidade, a data local e o título da `task` antes de salvar ou importar.
fn valid_task(task: &RoutineTask) -> bool {
    !task.id.is_empty()
        && task.id.len() <= 128
        && task
            .id
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'-' | b'_'))
        && tokibi_core::focus::parse_date_serial(&task.day).is_some()
        && valid_title(&task.title)
}

#[cfg(test)]
mod tests {
    use super::*;

    const TODAY: &str = "2026-12-21";

    /// Cria uma página publicada usando os pares `(id, tipo)` fornecidos em `cards`.
    fn page(cards: &[(&str, &str)]) -> GadgetsPageV1 {
        let mut page = tokibi_core::gadgets_hub::default_gadgets_config()
            .pages
            .remove(0);
        page.id = "test-page".into();
        page.shown = true;
        page.widgets = cards
            .iter()
            .map(|(id, kind)| GadgetsWidgetPlacementV1 {
                id: (*id).into(),
                widget_type: (*kind).into(),
                title: String::new(),
                sub: String::new(),
                col: 0,
                row: 0,
                w: 4,
                h: 2,
                options: BTreeMap::new(),
            })
            .collect();
        page
    }

    /// Cria armazenamento isolado para `name`, com caminho diferente para cada processo de teste.
    fn store(name: &str) -> (PathBuf, PanelStore) {
        let path =
            std::env::temp_dir().join(format!("tokibi-panel-{}-{name}.json", std::process::id()));
        (path.clone(), PanelStore::load(Some(path)))
    }

    /// Aplica `action` ao `id` da página de teste.
    fn request(id: &str, action: PanelWidgetAction) -> PanelWidgetRequest {
        PanelWidgetRequest {
            page_id: "test-page".into(),
            widget_id: id.into(),
            layer: None,
            action,
        }
    }

    /// Camada desligada, texto parecido com `true` e outro cartão não autorizam nada.
    #[test]
    fn board_lists_are_ticked_apart_from_the_phone() {
        let (path, mut store) = store("board");
        let mut config = tokibi_core::gadgets_hub::default_gadgets_config();
        let phone = page(&[("lista", "checklist")]);
        config.pages = vec![phone.clone()];
        let mut own = phone.widgets[0].clone();
        own.options.insert("items".into(), "Pão\nPão\nLeite".into());
        config.pages[0].widgets[0].options = own.options.clone();
        let mut routine = own.clone();
        routine.id = "rotinas".into();
        routine.options.insert("source".into(), "routines".into());
        config.board_pages = vec![tokibi_contracts::gadgets_hub::GadgetsBoardPageV1 {
            id: "test-page".into(), name: "Placa".into(), icon: String::new(), board_widgets: vec![own, routine],
        }];
        assert!(store.board_task(&config, "test-page", "lista", "2:Pão", true, TODAY).unwrap().is_none());
        assert_eq!(store.board_task(&config, "test-page", "lista", "1:Queijo", true, TODAY).err(), Some("panel_task_unavailable"));
        assert_eq!(store.board_task(&config, "outra", "lista", "2:Pão", true, TODAY).err(), Some("panel_widget_unavailable"));
        // Mesmo com IDs iguais aos do celular, cada lista tem as próprias marcas.
        let board = tokibi_core::esp32_board::esp32_board_page(&config, "test-page");
        let marks = |store: &PanelStore, day: &str| store.board_checklists(&board, day)["lista"].iter().map(|task| task.done).collect::<Vec<_>>();
        assert_eq!(marks(&store, TODAY), [false, true, false]);
        assert_eq!(marks(&store, "2026-12-22"), [false, false, false]);
        assert!(store.views(config.pages.iter(), TODAY)["test-page"]["lista"].tasks.as_ref().unwrap().iter().all(|task| !task.done));
        // Marcar no celular não apaga as marcas da placa.
        let mark = PanelWidgetAction::SetTask { id: "1:Pão".into(), done: true };
        store.widget_action(&config.pages, request("lista", mark), 0, TODAY, true).unwrap();
        assert_eq!(marks(&store, TODAY), [false, true, false]);
        // Rotinas são as mesmas em todo lugar.
        store.routines(RoutineAction::Add { task: RoutineTask { id: "r1".into(), title: "Regar".into(), day: TODAY.into(), done: false } }).unwrap();
        let view = store.board_task(&config, "test-page", "rotinas", "r1", true, TODAY).unwrap();
        assert!(view.is_some());
        let views = store.editor_views(&config, TODAY);
        assert!(views["test-page"]["rotinas"].tasks.as_ref().unwrap()[0].done);
        // Tirar o cartão da placa descarta as marcas dele na próxima mudança.
        config.board_pages[0].board_widgets.remove(0);
        store.board_task(&config, "test-page", "rotinas", "r1", false, TODAY).unwrap();
        assert!(store.data.as_ref().unwrap().checklists.keys().all(|key| !key.starts_with(BOARD_KEY)));
        let _ = fs::remove_file(path);
    }

    #[test]
    fn card_permissions_follow_the_enabled_layer() {
        let mut config = tokibi_core::gadgets_hub::default_gadgets_config();
        config.board_pages.clear();
        config.pages = vec![page(&[("pilha", "stack"), ("steam", "steam-playing")])];
        let set = |config: &mut GadgetsPersistedConfigV1, key: &str, value: &str| {
            config.pages[0].widgets[0].options.insert(key.into(), value.into());
        };
        set(&mut config, "widgets", r#"[{"type":"lyrics","enabled":true},{"type":"steam-playing","enabled":true}]"#);
        set(&mut config, "layer-lyrics", r#"{"lookup": "tr ue"}"#);
        set(&mut config, "layer-steam-playing", r#"{"allowLaunch": "true"}"#);
        assert!(!lyrics_lookup_enabled(&config));
        set(&mut config, "layer-lyrics", r#"{"lookup": "true"}"#);
        assert!(lyrics_lookup_enabled(&config));
        assert!(steam_launch_allowed(&config.pages, "pilha\u{1f}steam-playing"));
        assert!(!steam_launch_allowed(&config.pages, "steam"));
        assert!(!steam_launch_allowed(&config.pages, ""));
        set(&mut config, "widgets", r#"[{"type":"lyrics","enabled":false},{"type":"steam-playing","enabled":false}]"#);
        assert!(!lyrics_lookup_enabled(&config));
        assert!(!steam_launch_allowed(&config.pages, "pilha\u{1f}steam-playing"));
    }

    /// Confere o payload dos clientes e bloqueia atalhos apagados, não selecionados ou trocados por rotas internas.
    #[test]
    fn playlist_resolves_only_selected_external_shortcut_ids() {
        use tokibi_contracts::gadgets_hub::GadgetsShortcutActionV1;

        let mut page = page(&[("music", "playlists")]);
        page.widgets[0]
            .options
            .insert("ids".into(), r#"["radio"]"#.into());
        let req: PanelWidgetRequest = serde_json::from_str(
            r#"{"pageId":"test-page","widgetId":"music","action":{"kind":"open_playlist","shortcutId":"radio"}}"#,
        ).unwrap();
        let PanelWidgetAction::OpenPlaylist { shortcut_id } = &req.action else {
            panic!("ação de playlist esperada");
        };
        let mut shortcut = tokibi_core::gadgets_hub::default_gadgets_config()
            .shortcuts
            .remove(0);
        shortcut.id = "radio".into();
        shortcut.action = GadgetsShortcutActionV1::Url;
        shortcut.target = "https://music.example/lists/reading".into();
        let (_, widget) =
            PanelStore::resolve_widget(std::slice::from_ref(&page), &req, true).unwrap();
        assert_eq!(
            playlist_shortcut_url(&widget, shortcut_id, std::slice::from_ref(&shortcut)).unwrap(),
            shortcut.target
        );
        assert_eq!(
            playlist_shortcut_url(&widget, "desconhecido", std::slice::from_ref(&shortcut)),
            Err("playlist_shortcut_not_selected")
        );
        assert_eq!(
            playlist_shortcut_url(&widget, shortcut_id, &[]),
            Err("playlist_shortcut_unavailable")
        );
        shortcut.target = "tokibi://focus/start/25".into();
        assert_eq!(
            playlist_shortcut_url(&widget, shortcut_id, std::slice::from_ref(&shortcut)),
            Err("shortcut_not_external_url")
        );
        shortcut.target = "https://".into();
        assert_eq!(
            playlist_shortcut_url(&widget, shortcut_id, std::slice::from_ref(&shortcut)),
            Err("shortcut_not_external_url")
        );
        shortcut.target = "https://music.example/lists/reading".into();
        shortcut.action = GadgetsShortcutActionV1::Command;
        assert_eq!(
            playlist_shortcut_url(&widget, shortcut_id, &[shortcut]),
            Err("shortcut_not_external_url")
        );
        page.shown = false;
        assert_eq!(
            PanelStore::resolve_widget(&[page], &req, true).err(),
            Some("panel_widget_page_unavailable")
        );
    }

    #[test]
    fn clocks_survive_reopening_and_validate_presets() {
        let (path, mut store) = store("clocks");
        let page = page(&[("timer", "timer"), ("stopwatch", "stopwatch")]);
        let pages = std::slice::from_ref(&page);
        assert_eq!(
            store
                .widget_action(
                    pages,
                    request("timer", PanelWidgetAction::Preset { minutes: 8 }),
                    1000,
                    TODAY,
                    true
                )
                .err(),
            Some("panel_widget_action_invalid")
        );
        store
            .widget_action(
                pages,
                request("timer", PanelWidgetAction::Preset { minutes: 3 }),
                1000,
                TODAY,
                true,
            )
            .unwrap();
        store
            .widget_action(
                pages,
                request("timer", PanelWidgetAction::Pause),
                3000,
                TODAY,
                false,
            )
            .unwrap();
        store
            .widget_action(
                pages,
                request("stopwatch", PanelWidgetAction::Start),
                1000,
                TODAY,
                false,
            )
            .unwrap();
        store
            .widget_action(
                pages,
                request("stopwatch", PanelWidgetAction::Start),
                4000,
                TODAY,
                true,
            )
            .unwrap();
        store
            .widget_action(
                pages,
                request("stopwatch", PanelWidgetAction::Lap),
                6000,
                TODAY,
                true,
            )
            .unwrap();

        let store = PanelStore::load(Some(path.clone()));
        let views = store.views(pages.iter(), TODAY);
        assert_eq!(views["test-page"]["timer"].stored_ms, Some(178_000));
        assert_eq!(views["test-page"]["timer"].anchor_ms, None);
        assert_eq!(views["test-page"]["stopwatch"].anchor_ms, Some(1000));
        assert_eq!(views["test-page"]["stopwatch"].laps, vec![5000]);
        fs::remove_file(path).unwrap();
    }

    #[test]
    fn meeting_timers_with_same_id_share_the_count() {
        let (path, mut store) = store("meeting");
        let mut page = page(&[("a", "meeting-timer"), ("b", "meeting-timer"), ("c", "meeting-timer")]);
        page.widgets[2].options.insert("timerId".into(), "outra".into());
        let pages = std::slice::from_ref(&page);
        store
            .widget_action(pages, request("a", PanelWidgetAction::Start), 1000, TODAY, true)
            .unwrap();
        let views = store.views(pages.iter(), TODAY);
        assert_eq!(views["test-page"]["a"].anchor_ms, Some(1000));
        assert_eq!(views["test-page"]["b"].anchor_ms, Some(1000));
        assert_eq!(views["test-page"]["c"].anchor_ms, None);
        fs::remove_file(path).unwrap();
    }

    #[test]
    fn own_list_uses_stable_items_and_resets_at_local_midnight() {
        let (path, mut store) = store("checklist");
        let mut page = page(&[("tasks", "checklist")]);
        page.widgets[0]
            .options
            .insert("items".into(), r#"["Um","Dois"]"#.into());
        let mark = request(
            "tasks",
            PanelWidgetAction::SetTask {
                id: "1:Dois".into(),
                done: true,
            },
        );
        store
            .widget_action(std::slice::from_ref(&page), mark, 0, TODAY, true)
            .unwrap();
        page.widgets[0]
            .options
            .insert("items".into(), "Dois\nUm".into());
        let view = store.views(std::iter::once(&page), TODAY);
        assert!(view["test-page"]["tasks"].tasks.as_ref().unwrap()[0].done);
        let tomorrow = store.views(std::iter::once(&page), "2026-12-22");
        assert!(!tomorrow["test-page"]["tasks"].tasks.as_ref().unwrap()[0].done);
        fs::remove_file(path).unwrap();
    }

    #[test]
    /// Verifica o passo, a persistência e o reinício na data local de dois cartões independentes.
    fn counters_keep_their_values_and_apply_daily_reset_independently() {
        let (path, mut store) = store("counters");
        let mut page = page(&[("daily", "counter"), ("permanent", "counter")]);
        page.widgets[0].options.insert("step".into(), "3".into());
        page.widgets[1]
            .options
            .insert("daily".into(), "false".into());
        let pages = std::slice::from_ref(&page);
        let tomorrow = "2026-12-22";
        // Alterna o dispositivo de origem e confere as ações após recarregar o arquivo.
        for (id, action, day, remote) in [
            ("daily", PanelWidgetAction::CountDown, TODAY, true),
            ("daily", PanelWidgetAction::CountUp, TODAY, false),
            ("daily", PanelWidgetAction::CountUp, TODAY, true),
            ("daily", PanelWidgetAction::CountDown, TODAY, false),
            ("permanent", PanelWidgetAction::CountUp, TODAY, true),
        ] {
            store
                .widget_action(pages, request(id, action), 0, day, remote)
                .unwrap();
        }
        let mut store = PanelStore::load(Some(path.clone()));
        assert_eq!(
            store.views(pages.iter(), TODAY)["test-page"]["daily"].count,
            Some(3)
        );
        let next = store.views(pages.iter(), tomorrow);
        assert_eq!(next["test-page"]["daily"].count, Some(0));
        assert_eq!(next["test-page"]["permanent"].count, Some(1));
        store
            .widget_action(
                pages,
                request("daily", PanelWidgetAction::CountUp),
                0,
                tomorrow,
                true,
            )
            .unwrap();
        assert_eq!(
            store.views(pages.iter(), tomorrow)["test-page"]["daily"].count,
            Some(3)
        );
        store
            .widget_action(
                pages,
                request("daily", PanelWidgetAction::CountReset),
                0,
                tomorrow,
                false,
            )
            .unwrap();
        assert_eq!(
            store.views(pages.iter(), tomorrow)["test-page"]["daily"].count,
            Some(0)
        );
        fs::remove_file(path).unwrap();
    }

    /// Uma camada recebe as opções do pai e guarda estado separado do cartão comum.
    #[test]
    fn stack_layer_uses_saved_settings_and_must_be_enabled_for_remote_actions() {
        let (path, mut store) = store("stack");
        let mut page = page(&[("stack", "stack"), ("counter", "counter")]);
        page.widgets[0].options.insert(
            "widgets".into(),
            r#"[{"type":"counter","enabled":true}]"#.into(),
        );
        page.widgets[0]
            .options
            .insert("layer-counter".into(), r#"{"step":"4"}"#.into());
        let action = || PanelWidgetRequest {
            page_id: "test-page".into(),
            widget_id: "stack".into(),
            layer: Some("counter".into()),
            action: PanelWidgetAction::CountUp,
        };
        store
            .widget_action(std::slice::from_ref(&page), action(), 0, TODAY, true)
            .unwrap();
        let views = store.views(std::iter::once(&page), TODAY);
        assert_eq!(views["test-page"]["stack\u{1f}counter"].count, Some(4));
        assert_eq!(views["test-page"]["counter"].count, Some(0));
        page.widgets[0].options.insert(
            "widgets".into(),
            r#"[{"type":"counter","enabled":false}]"#.into(),
        );
        assert_eq!(
            store
                .widget_action(std::slice::from_ref(&page), action(), 0, TODAY, true)
                .err(),
            Some("panel_widget_layer_unavailable")
        );
        assert!(
            !store.views(std::iter::once(&page), TODAY)["test-page"]
                .contains_key("stack\u{1f}counter")
        );
        fs::remove_file(path).unwrap();
    }

    #[test]
    fn routines_import_once_and_companion_only_marks_visible_tasks() {
        let (path, mut store) = store("routines");
        let mut page = page(&[("rotinas", "checklist")]);
        page.widgets[0]
            .options
            .insert("source".into(), "routines".into());
        let tasks = vec![
            RoutineTask {
                id: "today".into(),
                day: TODAY.into(),
                title: "Hoje".into(),
                done: false,
            },
            RoutineTask {
                id: "tomorrow".into(),
                day: "2026-12-22".into(),
                title: "Amanhã".into(),
                done: false,
            },
        ];
        store.routines(RoutineAction::Import { tasks }).unwrap();
        store
            .routines(RoutineAction::Import { tasks: vec![] })
            .unwrap();
        let pages = std::slice::from_ref(&page);
        let future = request(
            "rotinas",
            PanelWidgetAction::SetTask {
                id: "tomorrow".into(),
                done: true,
            },
        );
        assert_eq!(
            store.widget_action(pages, future, 0, TODAY, true).err(),
            Some("panel_task_unavailable")
        );
        // Reenviar a mesma conclusão mantém o valor e a revisão de Rotinas.
        for _ in 0..2 {
            let mark = request(
                "rotinas",
                PanelWidgetAction::SetTask {
                    id: "today".into(),
                    done: true,
                },
            );
            let view = store
                .widget_action(pages, mark, 0, TODAY, true)
                .unwrap()
                .unwrap();
            assert_eq!(view.revision, 2);
            assert!(view.tasks[0].done);
            assert_eq!(view.tasks.len(), 2);
        }
        let mut store = PanelStore::load(Some(path.clone()));
        let (view, _) = store.routines(RoutineAction::Read).unwrap();
        assert!(view.tasks[0].done);
        fs::remove_file(path).unwrap();
    }
}
