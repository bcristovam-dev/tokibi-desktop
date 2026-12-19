import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { createDesktopPreview } from "./desktop-preview";
import { setupAreaEditor } from "./desktop-widgets/area-editor";
import { widgetById } from "./desktop-widgets/catalog";
import { MAX_AREA_MONITORS, defaultAreaPreferences, parseAreaLayout, parseAreaPreferences, type AreaPreferences } from "./desktop-widgets/area-model";
import { setupAreaModule } from "./desktop-widgets/area-module";
import { createSampleFeeds } from "./desktop-widgets/bar-feeds";
import { mountBarWidgets, type BarWidgetsHandle } from "./desktop-widgets/bar-widgets";
import { BAR_PREVIEW_ROOM, defaultTaskbarWidgets, migrateLegacyBarWidgets, parseTaskbarWidgets, type TaskbarWidgetEntry } from "./desktop-widgets/model";
import { allowsMotion, cancelMotion, playMotion, setMotionPreference } from "./interface-motion";
import { setupWallpaperControls, type WallpaperMonitor } from "./wallpaper-controls";
import { createSceneMotion, isPaintedScene } from "./scene-motion.js";
import { setupWallpaperGroups } from "./wallpaper-groups";
import { setupNotchSettings, DEFAULT_NOTCH_PREFERENCES, parseNotchPreferences, taskbarNotchPreferences, type NotchPreferences } from "./settings/notch-settings";
import { setupAgentSettings } from "./settings/agent-settings";
import { setupSettingsNavigation } from "./settings/navigation";
import { setupGadgetsHubModule, type GadgetsHubModuleController, type GadgetsSettingsDestination } from "./components/gadgets-hub-module";
import { setupPetsModule, type PetsModuleController } from "./components/pets-module";
import { setupDeckModule, type DeckModuleController } from "./components/deck-module";
import { setupPetsXpSources } from "./components/pets-xp-sources";
import { setupRoutinesAgent } from "./components/routines-agent";
import { setupRoutinesModule } from "./components/routines-module";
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
type TaskbarFormatId = "enseada" | "obsidiana" | "prisma" | "mosaico";
type TaskbarHeightId = "comfortable" | "compact";
/** Tom dos blocos de ícone do formato Mosaico. */
type TaskbarTileToneId = "branco" | "claro" | "azulado" | "grafite";

interface AppModulePreferences {
  schemaVersion: 1;
  taskbarStyle: TaskbarStyleId;
  taskbarFormat: TaskbarFormatId;
  taskbarHeight: TaskbarHeightId;
  taskbarTileTone: TaskbarTileToneId;
  /** Chaves antigas (Música/Foco/Relógio), mantidas só para o Core de versões anteriores e para a migração. */
  widgets: { music: boolean; focus: boolean; clock: boolean };
  /** Widgets da barra de tarefas, na ordem em que aparecem (Área de Trabalho › Barra de tarefas). */
  taskbarWidgets: TaskbarWidgetEntry[];
  /** Widgets da área de trabalho, com um layout por monitor (Área de Trabalho › Widgets na área). */
  area: AreaPreferences;
  /** Succubus passeando em cima da barra de tarefas. */
  taskbarPet: boolean;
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
  taskbarTileTone: "azulado",
  widgets: { music: true, focus: true, clock: false },
  taskbarWidgets: defaultTaskbarWidgets(),
  area: defaultAreaPreferences(),
  taskbarPet: true,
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
const taskbarTileToneOptions = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-taskbar-tile-tone]"));
const taskbarTileToneBlock = requireElement<HTMLElement>("#taskbar-tile-tone-block");
const taskbarScenePreview = requireElement<HTMLElement>("#taskbar-scene-preview");
/** Faixa da aba "Widgets na barra": mostra a barra com os widgets ligados, na mesma ordem da lista. */
const taskbarBarStrip = requireElement<HTMLElement>("#area-bar-strip");
const taskbarPreviews = [taskbarScenePreview, taskbarBarStrip, ...taskbarStylePreviews];
const taskbarPreviewTemplate = requireElement<HTMLTemplateElement>("#taskbar-preview-template");
for (const preview of taskbarPreviews) {
  preview.append(taskbarPreviewTemplate.content.cloneNode(true));
}
const taskbarSelectedStyle = requireElement<HTMLElement>("#taskbar-selected-style");
const taskbarPetOption = document.querySelector<HTMLButtonElement>("[data-taskbar-pet]");
const gadgetOptions = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-gadget-option]"));
const appModulePreferences = loadAppModulePreferences();
/** Widgets de exemplo das prévias: o cartão da cena mostra a lista inteira; os cartões de estilo, só o começo. */
const taskbarPreviewWidgetHandles: Array<{ handle: BarWidgetsHandle; room: number }> = taskbarPreviews.flatMap((preview) => {
  const host = preview.querySelector<HTMLElement>(".taskbar-preview-widgets");
  return host ? [{ handle: mountBarWidgets(host, { feeds: createSampleFeeds(), interactive: false }), room: preview === taskbarScenePreview ? 340 : preview === taskbarBarStrip ? BAR_PREVIEW_ROOM : 90 }] : [];
});
/** Temporizador que agrupa mudanças seguidas da área de trabalho antes de enviá-las ao Core. */
let areaPushTimer = 0;
/**
 * Envia ao Core o layout da área de trabalho (o Core valida, abre ou fecha as janelas dos monitores).
 * Mudanças em sequência (arrastar, trocar tamanho) viram um só envio, 200 ms depois da última.
 */
function pushDesktopArea(): void {
  if (!isTauri()) return;
  window.clearTimeout(areaPushTimer);
  areaPushTimer = window.setTimeout(() => {
    void invoke("desktop_area_set", { area: appModulePreferences.area })
      .catch(() => announce("Não foi possível atualizar os widgets da área de trabalho."));
  }, 200);
}
/** Editor dos widgets da área de trabalho (miniatura do monitor); criado antes da aba, que o consulta. */
const areaEditor = setupAreaEditor({
  getPreferences: () => appModulePreferences.area,
  setPreferences(next) {
    appModulePreferences.area = next;
    saveAppModulePreferences();
    pushDesktopArea();
  },
  announce: (message) => announce(message),
});
/** Aba Área de Trabalho: sub-abas, lista de widgets da barra e Galeria. */
const areaModule = setupAreaModule({
  getEntries: () => appModulePreferences.taskbarWidgets,
  setEntries(next) {
    appModulePreferences.taskbarWidgets = next;
    syncAppModuleControls();
    saveAppModulePreferences();
  },
  announce: (message) => announce(message),
  addToArea: (id, choice) => areaEditor.add(id, choice),
  areaReason: (id) => areaEditor.blockedReason(id),
  areaCount: (id) => areaEditor.count(id),
  removeFromArea: (id) => areaEditor.removeAll(id),
  areaMonitor: () => areaEditor.monitorLabel(),
  onRoute: () => areaEditor.syncVisibility(),
});
// Se os widgets da área estavam ligados na última sessão, abre as janelas dos monitores agora.
if (appModulePreferences.area.visible) pushDesktopArea();
const taskbarToggle = requireElement<HTMLButtonElement>("#desktop-taskbar-toggle");
const taskbarNote = requireElement<HTMLElement>("#desktop-taskbar-note");
let taskbarEnabled = false;
let taskbarUpdate = Promise.resolve();
let gadgetsHubController: GadgetsHubModuleController = { setSurface: () => {} };
let petsController: PetsModuleController = { setActive: () => {} };
let deckController: DeckModuleController = { setActive: () => {}, setPetView: () => {} };
let refreshRoutines = () => {};
const settingsButton = requireElement<HTMLButtonElement>("#window-settings");
const views = Array.from(viewport.querySelectorAll<HTMLElement>(".module-view"));

const panelTab = requireElement<HTMLButtonElement>("#tab-panel");
const panelHeading = requireElement<HTMLElement>("#panel-heading");
const panelNav = requireElement<HTMLElement>("#panel-navigation");
const panelSettings = requireElement<HTMLButtonElement>("#panel-open-settings");
const panelBack = requireElement<HTMLButtonElement>("#panel-back");
const panelHub = requireElement<HTMLElement>("#panel-hub");
const panelEditorHost = requireElement<HTMLElement>("#panel-editor-host");
const panelMapHost = requireElement<HTMLElement>("#widgets-map-host");
const panelTaskbarWidgets = requireElement<HTMLElement>("#panel-taskbar-widgets");
const panelPet = requireElement<HTMLElement>("#panel-pet");
const panelPetsModule = requireElement<HTMLElement>("#pets-module-panel");
const panelDevices = requireElement<HTMLElement>("#panel-devices");
const panelAndroid = requireElement<HTMLElement>("#panel-android");
const panelDeviceNav = requireElement<HTMLElement>("#panel-device-navigation");
const panelDeckModule = requireElement<HTMLElement>("#deck-module-panel");
const panelDeckHost = requireElement<HTMLElement>("#panel-deck-host");
const panelDeckPetHost = requireElement<HTMLElement>("#panel-deck-pet-host");
/** Áreas do Painel que podem ser abertas pelo menu ou pelos atalhos internos. */
type PanelRoute = "pages" | "map" | "taskbar-widgets" | "pet" | "deck-pet" | "devices" | "android" | "settings";
let panelRoute: PanelRoute = "pages";
let panelReturnRoute: Exclude<PanelRoute, "settings"> = "pages";
let panelReturnFocus: HTMLElement | null = null;

/** Exibe a área ativa do Painel e preserva as instâncias do Hub e do Deck ao alternar a navegação.
 * @param destination Destino explícito dos atalhos de configuração do Painel.
 */
function syncPanelRoute(destination?: GadgetsSettingsDestination): void {
  const active = moduleNavigation.dataset.active === "panel";
  const hub = panelRoute === "pages" || panelRoute === "map" || panelRoute === "settings" ? panelRoute : null;
  const deckPet = panelRoute === "deck-pet";
  const deck = panelRoute === "devices";
  const android = panelRoute === "android";
  const settings = panelRoute === "settings";
  if (active) {
    panelHeading.textContent = settings ? "Configurações do Painel" : "Painel";
    panelNav.hidden = settings;
    panelSettings.hidden = settings;
    panelBack.hidden = !settings;
    panelHub.hidden = hub === null;
    panelEditorHost.hidden = hub === "map";
    panelMapHost.hidden = hub !== "map";
    panelTaskbarWidgets.hidden = panelRoute !== "taskbar-widgets";
    panelPet.hidden = panelRoute !== "pet" && !deckPet;
    panelPetsModule.hidden = panelRoute !== "pet";
    panelDeckPetHost.hidden = !deckPet;
    panelDevices.hidden = !deck && !android;
    panelAndroid.hidden = !android;
    panelDeckHost.hidden = !deck;
    const deckHost = deckPet ? panelDeckPetHost : panelDeckHost;
    if (panelDeckModule.parentElement !== deckHost) deckHost.append(panelDeckModule);
    deckController.setPetView(deckPet);
    const panelSection = deckPet ? "pet" : android ? "devices" : panelRoute;
    // Sincroniza o menu principal e os seletores internos de Pet e Dispositivos com a rota atual.
    document.querySelectorAll<HTMLButtonElement>("[data-panel-route]").forEach((button) => {
      // Os botões do menu principal (inclusive "Dispositivos", que agora vem dentro do seu bloco) seguem a seção;
      // ESP32 Deck e Android, no submenu, seguem a rota.
      const selected = button.dataset.panelRoute === (panelNav.contains(button) && !panelDeviceNav.contains(button) ? panelSection : panelRoute);
      if (selected) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
  }
  gadgetsHubController.setSurface(active ? hub : null, destination);
  petsController.setActive(active && panelRoute === "pet");
  deckController.setActive(active && (deckPet || deck));
}

/** Navega dentro da moldura do Painel e guarda a origem ao abrir as configurações.
 * @param route Área que deve ficar visível.
 * @param destination Destino específico quando a rota abre as configurações.
 */
function openPanel(route: PanelRoute, destination?: GadgetsSettingsDestination): void {
  if (route === "settings" && panelRoute !== "settings") {
    panelReturnRoute = panelRoute;
    panelReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }
  panelRoute = route;
  if (moduleNavigation.dataset.active === "panel") {
    syncPanelRoute(destination);
    viewport.scrollTop = 0;
  } else {
    showView("panel", panelTab, destination);
  }
}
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
function announce(message: string, showNotice = true, isError = false): void {
  liveRegion.textContent = message;
  if (!showNotice) return;

  window.clearTimeout(noticeTimer);
  // Repetir a mesma mensagem de erro não pode tirar o destaque vermelho.
  const error = isError || (!appNotice.hidden && appNotice.textContent === message && appNotice.classList.contains("is-err"));
  appNotice.classList.toggle("is-err", error);
  appNotice.textContent = message;
  appNotice.hidden = false;
  noticeTimer = window.setTimeout(() => { appNotice.hidden = true; }, error ? 6500 : 4200);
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

/**
 * Lê as preferências dos módulos salvas neste dispositivo e valida cada campo.
 * A lista de widgets da barra (`taskbarWidgets`) vem da versão nova; quem só tinha as chaves antigas
 * (Música, Foco, Relógio) recebe a migração para "Tocando agora", "Pomodoro" e "Relógio".
 *
 * @returns Preferências válidas; qualquer campo ausente ou corrompido volta ao padrão.
 */
function loadAppModulePreferences(): AppModulePreferences {
  const fallback: AppModulePreferences = {
    ...DEFAULT_APP_MODULE_PREFERENCES,
    widgets: { ...DEFAULT_APP_MODULE_PREFERENCES.widgets },
    taskbarWidgets: defaultTaskbarWidgets(),
    area: defaultAreaPreferences(),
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
    const formats: readonly TaskbarFormatId[] = ["enseada", "obsidiana", "prisma", "mosaico"];
    const heights: readonly TaskbarHeightId[] = ["comfortable", "compact"];
    const tileTones: readonly TaskbarTileToneId[] = ["branco", "claro", "azulado", "grafite"];
    const legacyWidgets = {
      music: typeof widgets.music === "boolean" ? widgets.music : fallback.widgets.music,
      focus: typeof widgets.focus === "boolean" ? widgets.focus : fallback.widgets.focus,
      clock: typeof widgets.clock === "boolean" ? widgets.clock : fallback.widgets.clock,
    };
    // Lista nova salva > migração das três chaves antigas (quem já tinha preferências) > lista padrão.
    const taskbarWidgets = parseTaskbarWidgets(value.taskbarWidgets)
      ?? (value.widgets && typeof value.widgets === "object" ? migrateLegacyBarWidgets(legacyWidgets) : fallback.taskbarWidgets);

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
      taskbarTileTone: tileTones.includes(value.taskbarTileTone as TaskbarTileToneId)
        ? value.taskbarTileTone as TaskbarTileToneId
        : fallback.taskbarTileTone,
      widgets: legacyWidgets,
      taskbarWidgets,
      area: parseAreaPreferences(value.area),
      taskbarPet: typeof value.taskbarPet === "boolean" ? value.taskbarPet : fallback.taskbarPet,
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

/**
 * Grava as preferências dos módulos (inclusive a lista de widgets da barra) no armazenamento local.
 *
 * @returns `true` se gravou; `false` (com aviso ao usuário) se o armazenamento recusou.
 */
function saveAppModulePreferences(): boolean {
  try {
    window.localStorage.setItem(APP_MODULE_PREFERENCES_KEY, JSON.stringify(appModulePreferences));
    return true;
  } catch {
    announce("Não foi possível salvar as opções dos módulos neste dispositivo.");
    return false;
  }
}

function isGadgetPreferenceKey(value: string | undefined): value is keyof AppModulePreferences["gadgets"] {
  return value === "weather" || value === "calendar";
}

function isTaskbarFormat(value: string | undefined): value is TaskbarFormatId {
  return value === "enseada" || value === "obsidiana" || value === "prisma" || value === "mosaico";
}

function isTaskbarHeight(value: string | undefined): value is TaskbarHeightId {
  return value === "comfortable" || value === "compact";
}

function isTaskbarTileTone(value: string | undefined): value is TaskbarTileToneId {
  return value === "branco" || value === "claro" || value === "azulado" || value === "grafite";
}

/**
 * Reflete as preferências nos controles, nas prévias (inclusive os widgets de exemplo e a lista da aba
 * Área de Trabalho) e reenvia a configuração à barra real quando ela está ativa.
 */
function syncAppModuleControls(): void {
  for (const button of taskbarStyleOptions) {
    button.setAttribute("aria-pressed", String(button.dataset.taskbarStyle === appModulePreferences.taskbarStyle));
  }
  const selectedStyleButton = taskbarStyleOptions.find(({ dataset }) => dataset.taskbarStyle === appModulePreferences.taskbarStyle);
  taskbarSelectedStyle.textContent = selectedStyleButton?.querySelector(".taskbar-style-copy strong")?.textContent?.trim() ?? "Glass";
  taskbarScenePreview.dataset.style = appModulePreferences.taskbarStyle;
  taskbarBarStrip.dataset.style = appModulePreferences.taskbarStyle;
  for (const preview of taskbarPreviews) {
    preview.dataset.format = appModulePreferences.taskbarFormat;
    preview.dataset.height = appModulePreferences.taskbarHeight;
    preview.dataset.tileTone = appModulePreferences.taskbarTileTone;
  }
  // O tom dos blocos só existe no Mosaico; nos outros formatos a opção fica escondida.
  taskbarTileToneBlock.hidden = appModulePreferences.taskbarFormat !== "mosaico";
  for (const button of taskbarTileToneOptions) {
    button.setAttribute("aria-pressed", String(button.dataset.taskbarTileTone === appModulePreferences.taskbarTileTone));
  }
  // As prévias usam dados de exemplo; a barra real recebe a mesma lista pelo Core.
  for (const { handle, room } of taskbarPreviewWidgetHandles) handle.update(appModulePreferences.taskbarWidgets, room);
  areaModule.sync();
  syncTaskbarWallpaperPreviews();
  for (const button of taskbarFormatOptions) {
    button.setAttribute("aria-pressed", String(button.dataset.taskbarFormat === appModulePreferences.taskbarFormat));
  }
  for (const button of taskbarHeightOptions) {
    button.setAttribute("aria-pressed", String(button.dataset.taskbarHeight === appModulePreferences.taskbarHeight));
  }
  for (const button of gadgetOptions) {
    const key = button.dataset.gadgetOption;
    if (!isGadgetPreferenceKey(key)) continue;
    button.setAttribute("aria-pressed", String(appModulePreferences.gadgets[key]));
  }
  taskbarPetOption?.setAttribute("aria-pressed", String(appModulePreferences.taskbarPet));
  if (taskbarEnabled) {
    taskbarUpdate = taskbarUpdate.then(async () => {
      if (taskbarEnabled) {
        await invoke("taskbar_set", { enabled: true, activate: false, settings: { ...appModulePreferences, notch: taskbarNotchPreferences(appModulePreferences.notch) } });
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
  // O usuário arrastou widgets na própria barra: a ordem e o lado novos entram na lista guardada aqui.
  await listen<Array<{ id: string; side?: string | null }>>("taskbar-widgets-moved", ({ payload }) => {
    if (!Array.isArray(payload)) return;
    const current = appModulePreferences.taskbarWidgets;
    const byId = new Map(current.map((entry) => [entry.id, entry] as const));
    const next: TaskbarWidgetEntry[] = [];
    for (const item of payload) {
      const entry = byId.get(item.id);
      if (!entry) continue;
      byId.delete(item.id);
      const { side: _previous, ...plain } = entry;
      next.push(item.side === "left" ? { ...plain, side: "left" } : plain);
    }
    // Itens que o aviso não trazia (adicionados enquanto isso) ficam no fim, na ordem em que já estavam.
    for (const entry of current) if (byId.has(entry.id)) next.push(entry);
    appModulePreferences.taskbarWidgets = next;
    syncAppModuleControls();
    saveAppModulePreferences();
    announce("Ordem dos widgets da barra atualizada.");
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
  // Mantém os destinos fixos do evento da barra. O atalho de widgets foca o título da seção no Painel.
  await listen<string>("taskbar-open-module", ({ payload }) => {
    if (payload === "widgets") {
      const tab = tabs.find(({ dataset }) => dataset.view === "taskbar");
      if (tab) selectView(tab);
      areaModule.openRoute("gallery");
      requireElement<HTMLElement>("#area-gallery-heading").focus();
      return;
    }
    if (payload === "gadgets") {
      openPanel("pages");
      panelTab.focus();
      return;
    }
    if (payload === "taskbar") {
      const tab = tabs.find(({ dataset }) => dataset.view === "taskbar");
      if (tab) selectView(tab);
    }
  });
  // Clique num widget ainda sem configuração: o Core traz a janela para a frente e diz qual widget e de onde veio.
  await listen<{ id?: unknown; target?: unknown; uid?: unknown }>("widget-open-settings", ({ payload }) => {
    const id = typeof payload.id === "string" ? payload.id : "";
    if (!widgetById(id)) return;
    const tab = tabs.find(({ dataset }) => dataset.view === "taskbar");
    if (tab) selectView(tab);
    if (payload.target === "area") {
      areaModule.openRoute("area");
      if (typeof payload.uid === "string" && /^[a-z0-9]{1,24}$/.test(payload.uid)) areaEditor.selectCard(payload.uid);
      return;
    }
    areaModule.openBarConfig(id);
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
      await invoke("taskbar_set", { enabled, activate: enabled, settings: { ...appModulePreferences, notch: taskbarNotchPreferences(appModulePreferences.notch) } });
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
 * @param destination Destino interno quando um atalho abre as configurações do Painel.
 */
function showView(viewId: string, activeTab: HTMLButtonElement | null, destination?: GadgetsSettingsDestination): void {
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
  syncPanelRoute(destination);
  // O editor da área só desenha enquanto a sua seção está à vista.
  areaEditor.syncVisibility();
  if (viewId === "routines") refreshRoutines();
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
taskbarTileToneOptions.forEach((button) => button.addEventListener("click", () => {
  const tone = button.dataset.taskbarTileTone;
  if (!isTaskbarTileTone(tone)) return;
  appModulePreferences.taskbarTileTone = tone;
  syncAppModuleControls();
  const label = button.textContent?.trim() ?? tone;
  if (saveAppModulePreferences()) announce(`Tom dos blocos ${label} salvo nas preferências do Tokibi.`);
}));
document.querySelectorAll<HTMLButtonElement>("[data-go-page]").forEach((button) => {
  // Leva o foco à navegação principal quando o atalho fecha a página de origem.
  button.addEventListener("click", () => {
    const target = button.dataset.goPage;
    if (!target) return;
    const targetTab = tabs.find(({ dataset }) => dataset.view === target);
    if (!targetTab) return;
    showView(target, targetTab);
    targetTab.focus();
  });
});
document.querySelectorAll<HTMLButtonElement>("[data-panel-route]").forEach((button) => {
  // Os botões do menu só abrem áreas conhecidas do Painel.
  button.addEventListener("click", () => {
    const route = button.dataset.panelRoute;
    if (route === "pages" || route === "map" || route === "taskbar-widgets" || route === "pet" || route === "deck-pet" || route === "devices" || route === "android") {
      openPanel(route);
      // Escolher no submenu de Dispositivos o fecha (ele abre ao passar o mouse ou ao focar a aba).
      if (panelDeviceNav.contains(button)) button.blur();
    }
  });
});
document.querySelectorAll<HTMLButtonElement>("[data-panel-settings]").forEach((button) => {
  button.addEventListener("click", () => {
    const target = button.dataset.panelSettings;
    openPanel("settings", target === "devices" || target === "pairing" ? target : "general");
    panelHeading.focus();
  });
});
panelBack.addEventListener("click", () => {
  openPanel(panelReturnRoute);
  const previous = panelReturnFocus?.id ? document.getElementById(panelReturnFocus.id) : panelReturnFocus;
  (previous?.getClientRects().length ? previous : panelSettings).focus();
});
// Atalho do Painel antigo: leva à aba Área de Trabalho, na seção pedida.
document.querySelectorAll<HTMLElement>("[data-open-area]").forEach((trigger) => trigger.addEventListener("click", () => {
  const tab = tabs.find(({ dataset }) => dataset.view === "taskbar");
  if (tab) selectView(tab);
  areaModule.openRoute(trigger.dataset.openArea === "gallery" ? "gallery" : "bar");
}));
taskbarPetOption?.addEventListener("click", () => {
  appModulePreferences.taskbarPet = !appModulePreferences.taskbarPet;
  syncAppModuleControls();
  if (saveAppModulePreferences()) announce(`Succubus na barra de tarefas ${appModulePreferences.taskbarPet ? "ativada" : "desativada"}.`);
});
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
setupSettingsNavigation(requireElement<HTMLElement>("#view-settings"));
setupAgentSettings(announce);
const routinesView = requireElement<HTMLElement>("#view-routines");
const refreshRoutineList = setupRoutinesModule(routinesView, announce);
const refreshRoutineAgent = setupRoutinesAgent(routinesView);
/** Atualiza a data local e consulta o estado do agente ao entrar na tela Rotinas. */
refreshRoutines = () => {
  refreshRoutineList();
  refreshRoutineAgent();
};
requireElement<HTMLButtonElement>("#routine-agent-settings").addEventListener("click", () => {
  showView("settings", null);
  const section = requireElement<HTMLButtonElement>("#settings-nav-agent");
  section.click();
  section.focus();
});
if (isTauri()) {
  // Recebe a navegação do Notch na janela principal sem encaminhar dados da tarefa.
  void listen("agent-open-routines", () => {
    const tab = requireElement<HTMLButtonElement>("#tab-routines");
    selectView(tab);
    tab.focus();
  }, { target: { kind: "WebviewWindow", label: "main" } }).catch(() => {
    announce("O atalho do Notch para a tela Rotinas está indisponível.");
  });
}
gadgetsHubController = setupGadgetsHubModule(
  announce,
  () => {
    openPanel("pages");
    panelNav.querySelector<HTMLButtonElement>('[data-panel-route="pages"]')?.focus();
  },
  () => {
    openPanel("settings", "shortcuts");
    panelHeading.focus();
  },
);
petsController = setupPetsModule(announce);
// A configuração real da conexão mantém o rascunho compartilhado do Painel.
deckController = setupDeckModule(
  announce,
  () => {
    openPanel("settings", "devices");
    panelHeading.focus();
  },
);
syncPanelRoute();
setupPetsXpSources(isTauri());
if (isTauri()) void setupDesktopEdit().catch(() => announce("A edição na área de trabalho está indisponível nesta sessão."));

/**
 * Liga o modo de edição na área de trabalho: os botões "Editar na área de trabalho" abrem uma janela por cima do
 * monitor escolhido (o Core a cria), onde o usuário mexe nos widgets da área e da barra. Esta janela guarda o que
 * a edição manda, no mesmo formato das outras telas, e volta para a frente quando a edição fecha.
 */
async function setupDesktopEdit(): Promise<void> {
  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-edit-desktop]"));
  /** Monitor aberto na edição; só mudanças dele são aceitas. */
  let editedMonitor = "";
  let editing = false;

  /** Liga ou desliga os botões conforme a edição esteja aberta. */
  function syncButtons(): void {
    for (const button of buttons) {
      button.hidden = false;
      button.disabled = editing;
    }
  }

  /** Traz a janela principal de volta depois da edição. */
  async function restoreMain(): Promise<void> {
    const appWindow = getCurrentWindow();
    try {
      await appWindow.unminimize();
      await appWindow.setFocus();
    } catch {
      /* sem janela para restaurar */
    }
  }

  /** Abre a edição no monitor escolhido na aba Área de Trabalho. */
  async function start(): Promise<void> {
    if (editing) return;
    const target = await areaEditor.editTarget();
    if (!target) {
      announce("Não foi possível ler os monitores para editar.");
      return;
    }
    editing = true;
    editedMonitor = target.id;
    syncButtons();
    try {
      await invoke("desktop_edit_open", {
        monitor: target.id,
        state: {
          monitor: target,
          layout: appModulePreferences.area.layouts[target.id] ?? { style: "vidro", widgets: [] },
          bar: appModulePreferences.taskbarWidgets,
          barLook: {
            style: appModulePreferences.taskbarStyle,
            format: appModulePreferences.taskbarFormat,
            height: appModulePreferences.taskbarHeight,
            tone: appModulePreferences.taskbarTileTone,
          },
        },
      });
      // O Core minimiza os programas (e esta janela) antes de abrir a edição.
    } catch {
      editing = false;
      syncButtons();
      announce("Não foi possível abrir a edição na área de trabalho.");
    }
  }

  /**
   * Guarda uma mudança vinda da edição. O conteúdo vem de outra janela, então tudo passa pela validação de sempre.
   * @param payload Mudança enviada pela edição.
   */
  function accept(payload: unknown): void {
    if (!payload || typeof payload !== "object") return;
    const change = payload as Record<string, unknown>;
    if (change.kind === "area" && change.monitor === editedMonitor && editedMonitor) {
      const layout = parseAreaLayout(change.layout);
      const area = appModulePreferences.area;
      if (!(editedMonitor in area.layouts) && Object.keys(area.layouts).length >= MAX_AREA_MONITORS) return;
      // Quem põe widgets na edição quer vê-los na área de trabalho: o primeiro widget liga a exibição.
      appModulePreferences.area = { ...area, visible: area.visible || layout.widgets.length > 0, layouts: { ...area.layouts, [editedMonitor]: layout } };
      saveAppModulePreferences();
      pushDesktopArea();
      areaEditor.refresh();
      return;
    }
    if (change.kind === "bar") {
      const widgets = parseTaskbarWidgets(change.widgets);
      if (!widgets) return;
      appModulePreferences.taskbarWidgets = widgets;
      syncAppModuleControls();
      saveAppModulePreferences();
      return;
    }
    if (change.kind === "options" && typeof change.id === "string" && widgetById(change.id)) {
      // Os ajustes do widget ficam na janela principal: fecha a edição e abre o formulário dele.
      void invoke("desktop_edit_close").catch(() => undefined);
      const tab = tabs.find(({ dataset }) => dataset.view === "taskbar");
      if (tab) selectView(tab);
      if (change.target === "area") {
        areaModule.openRoute("area");
        if (typeof change.uid === "string" && /^[a-z0-9]{1,24}$/.test(change.uid)) areaEditor.selectCard(change.uid);
        return;
      }
      areaModule.openBarConfig(change.id);
    }
  }

  await listen<unknown>("desktop-edit-commit", ({ payload }) => accept(payload));
  await listen("desktop-edit-closed", () => {
    editing = false;
    editedMonitor = "";
    syncButtons();
    areaEditor.refresh();
    void restoreMain();
  });
  for (const button of buttons) button.addEventListener("click", () => void start());
  syncButtons();
}
