import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { createDesktopPreview } from "./desktop-preview";
import { allowsMotion, cancelMotion, playMotion, setMotionPreference } from "./interface-motion";
import { setupWallpaperControls, type WallpaperMonitor } from "./wallpaper-controls";
import { createSceneMotion, isPaintedScene } from "./scene-motion.js";
import { setupWallpaperGroups } from "./wallpaper-groups";
import { setupNotchSettings, DEFAULT_NOTCH_PREFERENCES, parseNotchPreferences, type NotchPreferences } from "./notch-settings";
import { setupAgentSettings } from "./agent-settings";
import { setupGadgetsHubModule, type GadgetsHubModuleController } from "./components/gadgets-hub-module";
import { setupPetsModule, type PetsModuleController } from "./components/pets-module";
import { setupDeckModule, type DeckModuleController } from "./components/deck-module";
import { setupPetsXpSources } from "./components/pets-xp-sources";
import "./styles.css";

/** Contrato de apresentação fechado para cada ambiente desta prévia do Tokibi Desktop. */
interface WorldTheme {
  /** ID curto usado para escolher os recursos locais do cenário. */
  id: string;
  /** Título apresentado sobre a cena. */
  title: string;
  /** Descrição curta da atmosfera visual. */
  description: string;
  clearance: number;
}

/** Preferências pequenas da prévia, versionadas para permitir evolução do formato local. */
interface PreviewPreferences {
  schemaVersion: 1;
  themeId: string;
  intensity: number;
  reducedMotion: boolean;
  themeClearance: Record<string, number>;
}

type TaskbarStyleId = "dark" | "glass" | "natal";
type TaskbarFormatId = "enseada" | "obsidiana" | "prisma";
type TaskbarHeightId = "comfortable" | "compact";

interface AppModulePreferences {
  schemaVersion: 1;
  taskbarStyle: TaskbarStyleId;
  taskbarFormat: TaskbarFormatId;
  taskbarHeight: TaskbarHeightId;
  widgets: { music: boolean; focus: boolean; clock: boolean };
  gadgets: { weather: boolean; calendar: boolean };
  notch: NotchPreferences;
}

/** Catálogo local de cenas próprias; nenhum item lê assets remotos ou do Deskland. */
const WORLD_THEMES: readonly WorldTheme[] = [
  { id: "lagoon", title: "Enseada do Sonho", description: "Uma canoa à deriva entre águas turquesa e margens de calcário.", clearance: 20 },
  { id: "polar-village", title: "Vila da Virada", description: "Estrelas de palha na praça, jangadas no mar e luzes de Réveillon.", clearance: 20 },
  { id: "natal-em-sao-paulo", title: "Natal em São Paulo", description: "A árvore do Ibirapuera ilumina o lago enquanto São Paulo acende ao fundo.", clearance: 20 },
];

const PREFERENCES_KEY = "tokibi-desktop.preview.v1";
const MONITOR_PREFERENCES_KEY = "tokibi-desktop.monitor-preferences.v1.";
const LEGACY_MONITOR_THEME_KEY = "tokibi-desktop.monitor-theme.v1.";
const APP_MODULE_PREFERENCES_KEY = "tokibi-desktop.modules.v1";
const DEFAULT_PREFERENCES: PreviewPreferences = {
  schemaVersion: 1,
  themeId: "lagoon",
  intensity: 76,
  reducedMotion: false,
  themeClearance: {},
};
const DEFAULT_APP_MODULE_PREFERENCES: AppModulePreferences = {
  schemaVersion: 1,
  taskbarStyle: "glass",
  taskbarFormat: "enseada",
  taskbarHeight: "comfortable",
  widgets: { music: true, focus: true, clock: false },
  gadgets: { weather: false, calendar: false },
  notch: { ...DEFAULT_NOTCH_PREFERENCES },
};

const scene = requireElement<HTMLElement>("#desktop-scene");
const sceneArt = requireElement<HTMLElement>(".scene-art");
const paintedMotion = createSceneMotion(requireElement<HTMLCanvasElement>(".scene-ambient-motion"), 16);
const sceneCopy = requireElement<HTMLElement>(".scene-copy");
const sceneTitle = requireElement<HTMLElement>("#scene-title");
const sceneDescription = requireElement<HTMLElement>("#scene-description");
const themeControlsTitle = requireElement<HTMLElement>("#theme-controls-title");
const desktopDemo = requireElement<HTMLElement>("#desktop-demo");
const sceneMode = requireElement<HTMLButtonElement>("#scene-mode");
const sceneModeLabel = requireElement<HTMLElement>("#scene-mode span");
const sceneOptions = requireElement<HTMLDetailsElement>("#scene-options");
const sceneOptionsTrigger = requireElement<HTMLElement>("#scene-options summary");
const clearanceInput = requireElement<HTMLInputElement>("#icon-clearance");
const clearanceOutput = requireElement<HTMLOutputElement>("#icon-clearance-value");
const desktopPreview = createDesktopPreview(
  requireElement<HTMLElement>("#demo-surface"),
  requireElement<SVGSVGElement>(".demo-terrain"),
  requireElement<HTMLCanvasElement>(".demo-reactive-terrain"),
  requireElement<HTMLDialogElement>("#group-editor"),
  announce,
);
const worldGrid = requireElement<HTMLElement>("#world-grid");
const worldButtons = Array.from(worldGrid.querySelectorAll<HTMLButtonElement>("[data-theme]"));
const lightInput = requireElement<HTMLInputElement>("#light-level");
const lightOutput = requireElement<HTMLOutputElement>("#light-output");
const motionToggle = requireElement<HTMLButtonElement>("#motion-toggle");
const systemMotionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
const settingsResetDialog = requireElement<HTMLDialogElement>("#settings-reset-dialog");
const pauseButton = requireElement<HTMLButtonElement>("#scene-pause");
const pauseLabel = requireElement<HTMLElement>("#scene-pause span");
const appNotice = requireElement<HTMLElement>("#app-notice");
const liveRegion = requireElement<HTMLElement>("#live-region");
const viewport = requireElement<HTMLElement>(".module-viewport");
const moduleNavigation = requireElement<HTMLElement>(".module-nav-track");
const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>(".module-tab[data-view]"));
const taskbarStyleOptions = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-taskbar-style]"));
const taskbarStylePreviews = Array.from(document.querySelectorAll<HTMLElement>(".taskbar-style-preview[data-style]"));
const taskbarFormatOptions = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-taskbar-format]"));
const taskbarHeightOptions = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-taskbar-height]"));
const taskbarScenePreview = requireElement<HTMLElement>("#taskbar-scene-preview");
const taskbarPreviews = [taskbarScenePreview, ...taskbarStylePreviews];
const taskbarPreviewTemplate = requireElement<HTMLTemplateElement>("#taskbar-preview-template");
for (const preview of taskbarPreviews) {
  preview.append(taskbarPreviewTemplate.content.cloneNode(true));
}
const taskbarPreviewWidgets = document.querySelectorAll<HTMLElement>("[data-preview-widget]");
const taskbarSelectedStyle = requireElement<HTMLElement>("#taskbar-selected-style");
const widgetOptions = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-widget-option]"));
const gadgetOptions = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-gadget-option]"));
const appModulePreferences = loadAppModulePreferences();
const taskbarToggle = requireElement<HTMLButtonElement>("#desktop-taskbar-toggle");
const taskbarNote = requireElement<HTMLElement>("#desktop-taskbar-note");
let taskbarEnabled = false;
let taskbarUpdate = Promise.resolve();
let gadgetsHubController: GadgetsHubModuleController = { setActive: () => {} };
let petsController: PetsModuleController = { setActive: () => {} };
let deckController: DeckModuleController = { setActive: () => {} };
const settingsButton = requireElement<HTMLButtonElement>("#window-settings");
const views = Array.from(viewport.querySelectorAll<HTMLElement>(".module-view"));
const legacyPreferences = readVisualPreferences(PREFERENCES_KEY) ?? DEFAULT_PREFERENCES;
const previewPreferences = { ...legacyPreferences };
const monitorPreferences = new Map<string, PreviewPreferences>();
const wallpaperGroups = setupWallpaperGroups(announce);
let selectedMonitor: WallpaperMonitor | undefined;
const wallpaper = setupWallpaperControls((display) => {
  const target = display ?? selectedMonitor;
  const settings = preferencesForMonitor(target);
  const theme = WORLD_THEMES.find(({ id }) => id === settings.themeId) ?? WORLD_THEMES[0];
  return {
    themeId: theme.id,
    intensity: settings.intensity,
    clearance: settings.themeClearance[theme.id] ?? theme.clearance,
    reducedMotion: settings.reducedMotion || systemMotionPreference.matches,
    groupTitles: wallpaperGroups.getTitles(),
  };
}, wallpaperGroups.setGroups, (display) => {
  if (settingsResetDialog.open) settingsResetDialog.close("cancel");
  selectedMonitor = display;
  wallpaperGroups.selectMonitor(display);
  applyVisualPreferences(preferencesForMonitor(display));
}, announce);
wallpaperGroups.onTitlesChanged(wallpaper.syncAllPreferences);
let noticeTimer = 0;

function preferencesForMonitor(display?: WallpaperMonitor): PreviewPreferences {
  if (!display) return previewPreferences;
  const cached = monitorPreferences.get(display.id);
  if (cached) return cached;

  const key = MONITOR_PREFERENCES_KEY + display.id;
  let saved = readVisualPreferences(key);
  if (!saved) {
    // Older versions shared visual controls and stored only the theme per monitor.
    let themeId = display.primary ? legacyPreferences.themeId : DEFAULT_PREFERENCES.themeId;
    try {
      const oldTheme = window.localStorage.getItem(LEGACY_MONITOR_THEME_KEY + display.id);
      themeId = WORLD_THEMES.find(({ id }) => id === oldTheme)?.id ?? themeId;
    } catch {
      // Use the last valid defaults when storage is unavailable.
    }
    saved = { ...legacyPreferences, themeId };
  }
  monitorPreferences.set(display.id, saved);
  return saved;
}

/** Exige um elemento da janela e encerra cedo se a estrutura HTML estiver incompleta.
 * @param selector Seletor CSS local consultado na montagem.
 * @returns Elemento encontrado, preservando o tipo solicitado pelo chamador.
 */
function requireElement<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error("Elemento obrigatório ausente em Tokibi Desktop: " + selector);
  return element;
}

/** Publica a mensagem no leitor de tela e, quando necessário, em um aviso breve. */
function announce(message: string, showNotice = true): void {
  liveRegion.textContent = message;
  if (!showNotice) return;

  window.clearTimeout(noticeTimer);
  appNotice.textContent = message;
  appNotice.hidden = false;
  noticeTimer = window.setTimeout(() => { appNotice.hidden = true; }, 4200);
}

function finishSceneTransition(): void {
  const outgoing = scene.querySelector<HTMLElement>(".scene-art-outgoing");
  if (outgoing) cancelMotion(outgoing);
  cancelMotion(sceneCopy);
}

function syncPaintedScene(): void {
  const theme = scene.dataset.theme;
  const reduced = !allowsMotion();
  const animate = scene.dataset.paused !== "true" && !reduced;
  const painted = isPaintedScene(theme) ? theme : null;
  paintedMotion.setScene(painted, animate, reduced);
  const showDesktop = !desktopDemo.hidden && scene.dataset.activeView !== "taskbar";
  desktopPreview.setTerrainTheme(showDesktop ? painted : null, animate);
}

function syncTaskbarWallpaperPreviews(): void {
  const wallpaperBackground = getComputedStyle(sceneArt).backgroundImage;
  const shadeByStyle: Record<TaskbarStyleId, string> = {
    dark: "linear-gradient(180deg, #0a0a0b30 15%, #08090be8 100%)",
    glass: "linear-gradient(135deg, #0d171733, #1e2e3930 50%, #0307097c)",
    natal: "linear-gradient(180deg, #111c2b23, #091322a8)",
  };
  const imagePositionByStyle: Record<TaskbarStyleId, string> = {
    dark: "44% 54%",
    glass: "center 54%",
    natal: "64% 45%",
  };

  for (const preview of taskbarStylePreviews) {
    const style = preview.dataset.style;
    if (style !== "dark" && style !== "glass" && style !== "natal") continue;
    preview.style.backgroundImage = `${shadeByStyle[style]}, ${wallpaperBackground}`;
    preview.style.backgroundSize = "cover, cover";
    preview.style.backgroundPosition = `center, ${imagePositionByStyle[style]}`;
    preview.style.backgroundRepeat = "no-repeat, no-repeat";
  }
}

function changeScene(theme: WorldTheme, animateChange: boolean): void {
  finishSceneTransition();
  if (animateChange && allowsMotion() && scene.dataset.paused !== "true") {
    const outgoing = sceneArt.cloneNode(true) as HTMLElement;
    outgoing.classList.add("scene-art-outgoing");
    sceneArt.after(outgoing);
    playMotion(outgoing, { opacity: [1, 0] }, 0.48, () => outgoing.remove());
    playMotion(sceneCopy, { opacity: [0.6, 1], transform: ["translateY(5px)", "translateY(0)"] }, 0.32);
  }

  sceneArt.dataset.theme = theme.id;
  scene.dataset.theme = theme.id;
  syncTaskbarWallpaperPreviews();
  syncPaintedScene();
  sceneTitle.textContent = theme.title;
  sceneDescription.textContent = theme.description;
  themeControlsTitle.textContent = theme.title;
  const settings = preferencesForMonitor(selectedMonitor);
  setIconClearance(settings.themeClearance[theme.id] ?? theme.clearance);
}

function setDesktopMode(showIcons: boolean): void {
  scene.dataset.mode = showIcons ? "desktop" : "scenery";
  desktopDemo.hidden = !showIcons;
  sceneOptions.hidden = !showIcons;
  if (!showIcons) sceneOptions.open = false;
  sceneMode.setAttribute("aria-expanded", String(showIcons));
  syncPaintedScene();
  sceneModeLabel.textContent = showIcons ? "Ver cena limpa" : "Ver área de trabalho";
}

function setIconClearance(value: number): void {
  clearanceInput.value = String(value);
  clearanceOutput.value = value + " px";
  clearanceInput.style.setProperty("--range-fill", ((value - 8) / 32) * 100 + "%");
  desktopPreview.setClearance(value);
}

/** Aplica uma cena do catálogo fechado ao artwork e às opções acessíveis.
 * @param themeId ID lido do botão; somente IDs do catálogo local são aceitos.
 */
function selectWorld(themeId: string, persist = true): void {
  const theme = WORLD_THEMES.find((candidate) => candidate.id === themeId);
  if (!theme) {
    announce("Esse ambiente não está disponível nesta prévia.");
    return;
  }

  if (persist && scene.dataset.theme === theme.id) return;
  changeScene(theme, persist);

  // Mantém um único ambiente selecionado no catálogo e o anuncia à tecnologia assistiva.
  for (const button of worldButtons) {
    const selected = button.dataset.theme === theme.id;
    button.setAttribute("aria-pressed", String(selected));
    const cover = button.querySelector<HTMLElement>(".world-cover");
    if (!cover) continue;
    if (selected && persist) {
      playMotion(cover, { transform: ["scale(0.975)", "scale(1)"] }, 0.25);
    } else {
      cancelMotion(cover);
    }
  }

  if (persist) {
    saveVisualPreferences({ themeId: theme.id });
    announce(theme.title + (selectedMonitor ? " selecionado para este monitor." : " selecionado para prévia local."), false);
  }
}

/** Converte o range de intensidade no brilho da prévia.
 * @param rawValue Valor em porcentagem vindo do controle HTML.
 */
function setPreviewBrightness(rawValue: number, persist = true): void {
  const value = Number.isFinite(rawValue) ? Math.min(100, Math.max(30, Math.round(rawValue))) : 30;
  const fill = ((value - 30) / 70) * 100;
  lightInput.value = String(value);
  lightOutput.value = value + "%";
  lightOutput.textContent = value + "%";
  lightInput.style.setProperty("--range-fill", fill + "%");
  scene.style.setProperty("--scene-brightness", String(0.72 + value / 360));
  scene.style.setProperty("--painted-shade", String(Math.max(0, 1 - (0.72 + value / 360))));
  if (persist) {
    saveVisualPreferences({ intensity: value });
  }
}

/** Ativa a preferência de movimento reduzido para a prévia.
 * @param reduced Valor booleano lido do botão após a interação.
 */
function setReducedMotion(reduced: boolean, persist = true): void {
  scene.dataset.motion = reduced ? "reduced" : "full";
  setMotionPreference(reduced);
  syncPaintedScene();
  motionToggle.setAttribute("aria-pressed", String(reduced));
  if (persist) {
    if (saveVisualPreferences({ reducedMotion: reduced })) {
      announce(reduced ? "Movimento reduzido." : "Movimento normal.");
    }
  }
}

/** Lê somente preferências reconhecidas; conteúdo local inválido volta aos valores seguros. */
function readVisualPreferences(key: string): PreviewPreferences | undefined {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return;

    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return;
    const value = parsed as Partial<PreviewPreferences>;
    const themeId = WORLD_THEMES.find((theme) => theme.id === value.themeId)?.id ?? DEFAULT_PREFERENCES.themeId;
    const validIntensity = typeof value.intensity === "number" && Number.isInteger(value.intensity)
      && value.intensity >= 30 && value.intensity <= 100;

    if (value.schemaVersion !== 1 || !validIntensity || typeof value.reducedMotion !== "boolean") {
      return;
    }

    const clearances: Record<string, number> = {};
    const storedClearances = value.themeClearance;
    if (storedClearances && typeof storedClearances === "object" && !Array.isArray(storedClearances)) {
      for (const theme of WORLD_THEMES) {
        const clearance = storedClearances[theme.id];
        if (Number.isInteger(clearance) && clearance >= 8 && clearance <= 40) {
          clearances[theme.id] = clearance;
        }
      }
    }

    return {
      schemaVersion: 1,
      themeId,
      intensity: value.intensity as number,
      reducedMotion: value.reducedMotion,
      themeClearance: clearances,
    };
  } catch {
    return;
  }
}

function loadAppModulePreferences(): AppModulePreferences {
  const fallback: AppModulePreferences = {
    ...DEFAULT_APP_MODULE_PREFERENCES,
    widgets: { ...DEFAULT_APP_MODULE_PREFERENCES.widgets },
    gadgets: { ...DEFAULT_APP_MODULE_PREFERENCES.gadgets },
    notch: { ...DEFAULT_APP_MODULE_PREFERENCES.notch },
  };
  try {
    const raw = window.localStorage.getItem(APP_MODULE_PREFERENCES_KEY);
    if (!raw) return fallback;

    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return fallback;
    const value = parsed as Record<string, unknown>;
    const widgets = value.widgets && typeof value.widgets === "object" && !Array.isArray(value.widgets)
      ? value.widgets as Record<string, unknown>
      : {};
    const gadgets = value.gadgets && typeof value.gadgets === "object" && !Array.isArray(value.gadgets)
      ? value.gadgets as Record<string, unknown>
      : {};
    const styles: readonly TaskbarStyleId[] = ["dark", "glass", "natal"];
    const formats: readonly TaskbarFormatId[] = ["enseada", "obsidiana", "prisma"];
    const heights: readonly TaskbarHeightId[] = ["comfortable", "compact"];

    return {
      schemaVersion: 1,
      taskbarStyle: styles.includes(value.taskbarStyle as TaskbarStyleId)
        ? value.taskbarStyle as TaskbarStyleId
        : fallback.taskbarStyle,
      taskbarFormat: formats.includes(value.taskbarFormat as TaskbarFormatId)
        ? value.taskbarFormat as TaskbarFormatId
        : fallback.taskbarFormat,
      taskbarHeight: heights.includes(value.taskbarHeight as TaskbarHeightId)
        ? value.taskbarHeight as TaskbarHeightId
        : fallback.taskbarHeight,
      widgets: {
        music: typeof widgets.music === "boolean" ? widgets.music : fallback.widgets.music,
        focus: typeof widgets.focus === "boolean" ? widgets.focus : fallback.widgets.focus,
        clock: typeof widgets.clock === "boolean" ? widgets.clock : fallback.widgets.clock,
      },
      gadgets: {
        weather: typeof gadgets.weather === "boolean" ? gadgets.weather : fallback.gadgets.weather,
        calendar: typeof gadgets.calendar === "boolean" ? gadgets.calendar : fallback.gadgets.calendar,
      },
      notch: parseNotchPreferences(value.notch),
    };
  } catch {
    return fallback;
  }
}

function saveAppModulePreferences(): boolean {
  try {
    window.localStorage.setItem(APP_MODULE_PREFERENCES_KEY, JSON.stringify(appModulePreferences));
    return true;
  } catch {
    announce("Não foi possível salvar as opções dos módulos neste dispositivo.");
    return false;
  }
}

function isWidgetPreferenceKey(value: string | undefined): value is keyof AppModulePreferences["widgets"] {
  return value === "music" || value === "focus" || value === "clock";
}

function isGadgetPreferenceKey(value: string | undefined): value is keyof AppModulePreferences["gadgets"] {
  return value === "weather" || value === "calendar";
}

function isTaskbarFormat(value: string | undefined): value is TaskbarFormatId {
  return value === "enseada" || value === "obsidiana" || value === "prisma";
}

function isTaskbarHeight(value: string | undefined): value is TaskbarHeightId {
  return value === "comfortable" || value === "compact";
}

function syncAppModuleControls(): void {
  for (const button of taskbarStyleOptions) {
    button.setAttribute("aria-pressed", String(button.dataset.taskbarStyle === appModulePreferences.taskbarStyle));
  }
  const selectedStyleButton = taskbarStyleOptions.find(({ dataset }) => dataset.taskbarStyle === appModulePreferences.taskbarStyle);
  taskbarSelectedStyle.textContent = selectedStyleButton?.querySelector(".taskbar-style-copy strong")?.textContent?.trim() ?? "Glass";
  taskbarScenePreview.dataset.style = appModulePreferences.taskbarStyle;
  for (const preview of taskbarPreviews) {
    preview.dataset.format = appModulePreferences.taskbarFormat;
    preview.dataset.height = appModulePreferences.taskbarHeight;
  }
  for (const sampleWidget of taskbarPreviewWidgets) {
    const key = sampleWidget.dataset.previewWidget;
    if (isWidgetPreferenceKey(key)) sampleWidget.hidden = !appModulePreferences.widgets[key];
  }
  syncTaskbarWallpaperPreviews();
  for (const button of taskbarFormatOptions) {
    button.setAttribute("aria-pressed", String(button.dataset.taskbarFormat === appModulePreferences.taskbarFormat));
  }
  for (const button of taskbarHeightOptions) {
    button.setAttribute("aria-pressed", String(button.dataset.taskbarHeight === appModulePreferences.taskbarHeight));
  }
  for (const button of widgetOptions) {
    const key = button.dataset.widgetOption;
    if (!isWidgetPreferenceKey(key)) continue;
    button.setAttribute("aria-pressed", String(appModulePreferences.widgets[key]));
  }
  for (const button of gadgetOptions) {
    const key = button.dataset.gadgetOption;
    if (!isGadgetPreferenceKey(key)) continue;
    button.setAttribute("aria-pressed", String(appModulePreferences.gadgets[key]));
  }
  if (taskbarEnabled) {
    taskbarUpdate = taskbarUpdate.then(async () => {
      if (taskbarEnabled) {
        await invoke("taskbar_set", { enabled: true, activate: false, settings: appModulePreferences });
      }
    }).catch(() => announce("Não foi possível atualizar a barra do Tokibi."));
  }
}

/** Liga o controle de substituição aos eventos da barra e do Explorer na janela nativa. */
async function setupTaskbarWindow(): Promise<void> {
  const windowsPreferences = requireElement<HTMLElement>("#taskbar-windows-preferences");
  const windowsStatus = requireElement<HTMLElement>("#taskbar-windows-status");
  const positionPreference = requireElement<HTMLElement>("#taskbar-windows-position");
  const alignmentPreference = requireElement<HTMLElement>("#taskbar-windows-alignment");
  const sizePreference = requireElement<HTMLElement>("#taskbar-windows-size");
  const autoHidePreference = requireElement<HTMLElement>("#taskbar-windows-auto-hide");
  const monitorsPreference = requireElement<HTMLElement>("#taskbar-windows-monitors");
  const primaryPreference = requireElement<HTMLElement>("#taskbar-windows-primary");
  const secondaryPreference = requireElement<HTMLElement>("#taskbar-windows-secondary");
  windowsStatus.textContent = "Lendo as preferências do Windows…";
  /** Evita mutações redundantes no DOM quando o texto calculado permanece idêntico.
   * @param element Elemento alvo cujo conteúdo textual será sincronizado.
   * @param value Novo texto desejado para exibição.
   */
  function setTextIfChanged(element: HTMLElement, value: string): void {
    if (element.textContent !== value) element.textContent = value;
  }
  /** Atualiza o resumo para refletir valores que o Windows pode alterar enquanto a aba está ativa. */
  async function syncWindowsTaskbarPreferences(): Promise<void> {
    try {
      const preference = await invoke<{
        position: string;
        alignment: string;
        iconSize: string;
        autoHide: boolean;
        appsOnMonitors: string;
        combineLabels: string;
        combineLabelsSecondary: string;
      }>("taskbar_windows_preferences_command");
      setTextIfChanged(positionPreference, preference.position);
      setTextIfChanged(alignmentPreference, preference.alignment);
      setTextIfChanged(sizePreference, preference.iconSize);
      const autoHideLabel = preference.autoHide ? "Ativada" : "Desativada";
      setTextIfChanged(autoHidePreference, autoHideLabel);
      const autoHideFlag = String(preference.autoHide);
      if (autoHidePreference.dataset.enabled !== autoHideFlag) {
        autoHidePreference.dataset.enabled = autoHideFlag;
      }
      setTextIfChanged(monitorsPreference, preference.appsOnMonitors);
      setTextIfChanged(primaryPreference, preference.combineLabels);
      setTextIfChanged(secondaryPreference, preference.combineLabelsSecondary);
      windowsPreferences.hidden = false;
      windowsStatus.hidden = true;
      setTextIfChanged(
        taskbarNote,
        preference.autoHide
          ? "O Tokibi se recolhe e reaparece junto com a barra do Windows."
          : "O Tokibi acompanha a posição, os ícones e as barras de monitores do Windows.",
      );
    } catch {
      windowsPreferences.hidden = true;
      setTextIfChanged(windowsStatus, "Não foi possível ler as preferências da barra do Windows.");
      windowsStatus.hidden = false;
    }
  }
  /** Atualiza o texto do botão a partir do estado confirmado pelo Core. */
  function updateToggle(): void {
    taskbarToggle.textContent = taskbarEnabled ? "Restaurar visual do Windows" : "Aplicar visual do Tokibi";
  }
  await listen("taskbar-closed", () => {
    taskbarEnabled = false;
    updateToggle();
  });
  await listen("taskbar-ready", () => {
    const wasEnabled = taskbarEnabled;
    taskbarEnabled = true;
    updateToggle();
    if (!wasEnabled) announce("Visual da barra do Tokibi ativo.");
  });
  await listen<string>("taskbar-failed", ({ payload }) => {
    taskbarEnabled = false;
    updateToggle();
    announce(payload || "Não foi possível aplicar o visual preservando os controles do Windows.");
  });
  await listen<string>("taskbar-open-module", ({ payload }) => {
    if (payload !== "widgets" && payload !== "taskbar" && payload !== "gadgets") return;
    const tab = tabs.find(({ dataset }) => dataset.view === payload);
    if (tab) selectView(tab);
  });
  taskbarEnabled = await invoke<boolean>("taskbar_status");
  updateToggle();
  taskbarToggle.hidden = false;
  taskbarNote.textContent = "O visual do Tokibi acompanha as barras do Windows. Nos monitores complementares, o formato é Obsidiana.";
  void syncWindowsTaskbarPreferences();
  const shouldSyncTaskbarPreferences = (): boolean =>
    document.visibilityState === "visible" && (scene.dataset.activeView === "taskbar" || taskbarEnabled);
  window.setInterval(() => {
    if (shouldSyncTaskbarPreferences()) void syncWindowsTaskbarPreferences();
  }, 3000);
  document.addEventListener("visibilitychange", () => {
    if (shouldSyncTaskbarPreferences()) void syncWindowsTaskbarPreferences();
  });
  scene.addEventListener("tokibi-view-changed", () => {
    if (scene.dataset.activeView === "taskbar") void syncWindowsTaskbarPreferences();
  });

  // Enquanto o Core abre ou fecha a janela, bloqueia uma segunda solicitação no botão.
  taskbarToggle.addEventListener("click", async () => {
    const enabled = !taskbarEnabled;
    taskbarToggle.disabled = true;
    try {
      await invoke("taskbar_set", { enabled, activate: enabled, settings: appModulePreferences });
      taskbarEnabled = await invoke<boolean>("taskbar_status");
      updateToggle();
    } catch {
      announce("Não foi possível alterar a barra do Tokibi.");
    } finally {
      taskbarToggle.disabled = false;
    }
  });
}

function saveVisualPreferences(changes: Partial<Omit<PreviewPreferences, "schemaVersion">>): boolean {
  const settings = preferencesForMonitor(selectedMonitor);
  Object.assign(settings, changes);
  const key = selectedMonitor ? MONITOR_PREFERENCES_KEY + selectedMonitor.id : PREFERENCES_KEY;
  wallpaper.syncPreferences();
  try {
    window.localStorage.setItem(key, JSON.stringify(settings));
    return true;
  } catch {
    announce("Não foi possível salvar as opções visuais neste dispositivo.");
    return false;
  }
}

function applyVisualPreferences(settings: PreviewPreferences): void {
  setReducedMotion(settings.reducedMotion, false);
  selectWorld(settings.themeId, false);
  setPreviewBrightness(settings.intensity, false);
}

/** Pausa ou retoma as animações decorativas da prévia nesta janela.
 * @param paused Valor booleano que define o estado visual da cena local.
 */
function setPreviewPaused(paused: boolean): void {
  scene.dataset.paused = String(paused);
  syncPaintedScene();
  if (paused) finishSceneTransition();
  pauseLabel.textContent = paused ? "Retomar prévia" : "Pausar prévia";
  announce(paused ? "Prévia pausada." : "Prévia retomada.");
}

function resetDemoLayout(): void {
  announce(desktopPreview.reset()
    ? "Posições dos ícones de demonstração restauradas."
    : "Não foi possível salvar a organização da prévia.");
}

function restoreVisualPreferences(): void {
  const saved = saveVisualPreferences(DEFAULT_PREFERENCES);
  applyVisualPreferences(preferencesForMonitor(selectedMonitor));
  if (saved) {
    announce(selectedMonitor ? "Opções visuais deste monitor restauradas." : "Opções visuais da prévia restauradas.");
  }
}

/** Alterna a página sem desmontar a cena persistente desta janela.
 * @param viewId Identificador da página que será exibida.
 * @param activeTab Botão de navegação que representa a página, quando existir.
 */
function showView(viewId: string, activeTab: HTMLButtonElement | null): void {
  if (moduleNavigation.dataset.active === viewId) return;
  const wasTaskbar = scene.dataset.activeView === "taskbar";
  moduleNavigation.dataset.active = viewId;
  scene.dataset.activeView = viewId;
  const isTaskbar = viewId === "taskbar";
  if (isTaskbar) sceneOptions.open = false;
  if (isTaskbar !== wasTaskbar) syncPaintedScene();
  settingsButton.classList.toggle("is-active", viewId === "settings");
  settingsButton.setAttribute("aria-pressed", String(viewId === "settings"));
  // Sincroniza a navegação e o painel sem desmontar a cena persistente.
  for (const candidate of tabs) {
    const active = candidate === activeTab;
    candidate.classList.toggle("is-active", active);
    if (active) candidate.setAttribute("aria-current", "page");
    else candidate.removeAttribute("aria-current");
  }
  for (const view of views) {
    cancelMotion(view);
    view.hidden = view.id !== `view-${viewId}`;
    if (!view.hidden) {
      playMotion(view, { opacity: [0.72, 1], transform: ["translateY(6px)", "translateY(0)"] }, 0.26);
    }
  }
  gadgetsHubController.setActive(viewId === "gadgets");
  petsController.setActive(viewId === "pets");
  deckController.setActive(viewId === "deck");
  if (isTaskbar) scene.dispatchEvent(new CustomEvent("tokibi-view-changed"));
  viewport.scrollTop = 0;
}

function selectView(tab: HTMLButtonElement): void {
  showView(tab.dataset.view ?? "worlds", tab);
}

/** Executa uma ação permitida da janela e informa falhas sem interromper o renderer.
 * @param action Operação Tauri de janela chamada pelo botão correspondente.
 * @param failureMessage Mensagem local exibida quando a operação falha.
 */
function runWindowAction(action: () => Promise<void>, failureMessage: string): void {
  void action().catch(() => announce(failureMessage));
}

worldGrid.addEventListener("click", (event: MouseEvent) => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest<HTMLButtonElement>("[data-theme]");
  if (button && worldGrid.contains(button)) selectWorld(button.dataset.theme ?? "");
});

lightInput.addEventListener("input", () => setPreviewBrightness(Number(lightInput.value)));
systemMotionPreference.addEventListener("change", () => {
  syncPaintedScene();
  wallpaper.syncAllPreferences();
});
sceneMode.addEventListener("click", () => setDesktopMode(desktopDemo.hidden));
sceneOptions.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !sceneOptions.open) return;
  event.preventDefault();
  sceneOptions.open = false;
  sceneOptionsTrigger.focus();
});
document.addEventListener("pointerdown", (event) => {
  const target = event.target;
  if (!(target instanceof Element) || sceneOptions.contains(target) || target.closest("dialog[open]")) return;
  sceneOptions.open = false;
});
requireElement<HTMLButtonElement>("#demo-reset").addEventListener("click", resetDemoLayout);
requireElement<HTMLButtonElement>("#settings-reset-layout").addEventListener("click", resetDemoLayout);
requireElement<HTMLButtonElement>("#settings-reset-preferences").addEventListener("click", () => settingsResetDialog.showModal());
settingsResetDialog.addEventListener("close", () => {
  if (settingsResetDialog.returnValue === "restore") restoreVisualPreferences();
});
clearanceInput.addEventListener("input", () => {
  const themeId = scene.dataset.theme ?? DEFAULT_PREFERENCES.themeId;
  const value = clearanceInput.valueAsNumber;
  const { themeClearance } = preferencesForMonitor(selectedMonitor);
  setIconClearance(value);
  saveVisualPreferences({ themeClearance: { ...themeClearance, [themeId]: value } });
});
motionToggle.addEventListener("click", () => {
  setReducedMotion(motionToggle.getAttribute("aria-pressed") !== "true");
});
pauseButton.addEventListener("click", () => {
  setPreviewPaused(scene.dataset.paused !== "true");
});

syncAppModuleControls();
// Repassa as preferências da aba Notch à barra ativa antes de persistir a edição.
setupNotchSettings(appModulePreferences.notch, (message) => {
  syncAppModuleControls();
  if (saveAppModulePreferences()) announce(message);
});
tabs.forEach((tab, index) => {
  tab.addEventListener("click", () => selectView(tab));
  tab.addEventListener("keydown", (event: KeyboardEvent) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const nextIndex = event.key === "Home" ? 0
      : event.key === "End" ? tabs.length - 1
        : (index + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length;
    const nextTab = tabs[nextIndex];
    selectView(nextTab);
    nextTab.focus();
  });
});
taskbarStyleOptions.forEach((button) => button.addEventListener("click", () => {
  const style = button.dataset.taskbarStyle;
  if (style !== "dark" && style !== "glass" && style !== "natal") return;
  appModulePreferences.taskbarStyle = style;
  syncAppModuleControls();
  const label = button.querySelector(".taskbar-style-copy strong")?.textContent?.trim() ?? "Estilo da barra";
  if (saveAppModulePreferences()) announce(`${label} salvo nas preferências do Tokibi Desktop.`);
}));
taskbarFormatOptions.forEach((button) => button.addEventListener("click", () => {
  const format = button.dataset.taskbarFormat;
  if (!isTaskbarFormat(format)) return;
  appModulePreferences.taskbarFormat = format;
  syncAppModuleControls();
  const label = button.textContent?.trim() ?? format;
  if (saveAppModulePreferences()) announce(`Formato ${label} salvo nas preferências do Tokibi.`);
}));
taskbarHeightOptions.forEach((button) => button.addEventListener("click", () => {
  const height = button.dataset.taskbarHeight;
  if (!isTaskbarHeight(height)) return;
  appModulePreferences.taskbarHeight = height;
  syncAppModuleControls();
  const label = button.textContent?.trim() ?? height;
  if (saveAppModulePreferences()) announce(`Altura ${label} salva nas preferências do Tokibi.`);
}));
document.querySelectorAll<HTMLButtonElement>("[data-go-page]").forEach((button) => {
  button.addEventListener("click", () => {
    const target = button.dataset.goPage;
    if (!target) return;
    const targetTab = tabs.find(({ dataset }) => dataset.view === target);
    if (targetTab) showView(target, targetTab);
  });
});
widgetOptions.forEach((button) => button.addEventListener("click", () => {
  const key = button.dataset.widgetOption;
  if (!isWidgetPreferenceKey(key)) return;
  appModulePreferences.widgets[key] = !appModulePreferences.widgets[key];
  syncAppModuleControls();
  const label = button.querySelector(".toggle-copy strong")?.textContent?.trim() ?? "Widget";
  if (saveAppModulePreferences()) announce(`${label} ${appModulePreferences.widgets[key] ? "ativado" : "desativado"} nas preferências do Tokibi.`);
}));
gadgetOptions.forEach((button) => button.addEventListener("click", () => {
  const key = button.dataset.gadgetOption;
  if (!isGadgetPreferenceKey(key)) return;
  appModulePreferences.gadgets[key] = !appModulePreferences.gadgets[key];
  syncAppModuleControls();
  const label = button.querySelector(".toggle-copy strong")?.textContent?.trim() ?? "Gadget";
  if (saveAppModulePreferences()) announce(`${label} ${appModulePreferences.gadgets[key] ? "ativado" : "desativado"} nas preferências do Tokibi.`);
}));
settingsButton.addEventListener("click", () => showView("settings", null));

const windowDimensions = requireElement<HTMLOutputElement>("#window-dimensions");

/** Mostra as dimensões da área da moldura em pixels CSS, sem depender da escala física do monitor. */
function updateWindowDimensions(): void {
  windowDimensions.value = `${window.innerWidth} × ${window.innerHeight} px`;
}

window.addEventListener("resize", updateWindowDimensions);
updateWindowDimensions();

if (isTauri()) {
  void listen("browser-pair-requested", () => {
    const notchTab = tabs.find(({ dataset }) => dataset.view === "notch");
    if (notchTab) showView("notch", notchTab);
  });
  void setupTaskbarWindow().catch(() => {
    taskbarNote.textContent = "A barra do Tokibi está indisponível nesta sessão.";
  });
  const appWindow = getCurrentWindow();
  const minimize = requireElement<HTMLButtonElement>("#window-minimize");
  const maximize = requireElement<HTMLButtonElement>("#window-maximize");
  const close = requireElement<HTMLButtonElement>("#window-close");
  for (const button of [minimize, maximize, close]) button.disabled = false;

  let resizeRevision = 0;
  async function syncFrame(): Promise<void> {
    const revision = ++resizeRevision;
    const maximized = await appWindow.isMaximized();
    if (revision !== resizeRevision) return;
    document.documentElement.toggleAttribute("data-maximized", maximized);
    const label = maximized ? "Restaurar janela" : "Maximizar";
    maximize.title = label;
    maximize.setAttribute("aria-label", label);
  }

  const frameError = "Não foi possível atualizar o estado da janela.";
  runWindowAction(async () => {
    await appWindow.onResized(() => runWindowAction(syncFrame, frameError));
    await syncFrame();
  }, frameError);
  minimize.addEventListener("click", () => runWindowAction(() => appWindow.minimize(), "Não foi possível minimizar a janela."));
  maximize.addEventListener("click", () => runWindowAction(async () => {
    await appWindow.toggleMaximize();
    await syncFrame();
  }, "Não foi possível alternar o tamanho da janela."));
  close.addEventListener("click", () => runWindowAction(() => appWindow.close(), "Não foi possível fechar a janela."));
} else {
  requireElement<HTMLElement>("#browser-preview-label").hidden = false;
}

applyVisualPreferences(previewPreferences);
setupAgentSettings(announce);
gadgetsHubController = setupGadgetsHubModule(moduleNavigation.dataset.active === "gadgets", announce);
petsController = setupPetsModule(announce);
deckController = setupDeckModule(announce);
setupPetsXpSources(isTauri());
