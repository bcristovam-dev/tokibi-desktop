import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { createDesktopPreview } from "./desktop-preview";
import { allowsMotion, cancelMotion, playMotion, setMotionPreference } from "./interface-motion";
import { setupWallpaperControls } from "./wallpaper-controls";
import { createSceneMotion, isPaintedScene } from "./scene-motion.js";
import { setupWallpaperGroups } from "./wallpaper-groups";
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

/** Catálogo local de cenas próprias; nenhum item lê assets remotos ou do Deskland. */
const WORLD_THEMES: readonly WorldTheme[] = [
  { id: "lagoon", title: "Enseada do Sonho", description: "Uma canoa à deriva entre águas turquesa e margens de calcário.", clearance: 20 },
  { id: "sanctuary", title: "Santuário das Águas Azuis", description: "Ruínas submersas e reflexos que atravessam a água, vistos de cima.", clearance: 20 },
  { id: "cloister", title: "Claustro do Eclipse", description: "Arcos de pedra, folhagem cor de vinho e velas sob a bruma.", clearance: 18 },
  { id: "city", title: "Cidade sob a Vigília", description: "Torres antigas, névoa fria e janelas de âmbar.", clearance: 16 },
  { id: "scriptorium", title: "Scriptorium de Âmbar", description: "Pedra antiga, madeira escura e um vitral que derrama luz sobre a sala.", clearance: 20 },
  { id: "forest", title: "Bosque da Bruma", description: "Galhos antigos cercam uma trilha de luzes sob a neblina noturna.", clearance: 22 },
  { id: "harbor", title: "Porto Lunar", description: "Água profunda, torres distantes e reflexos de lua em silêncio.", clearance: 26 },
];

const PREFERENCES_KEY = "tokibi-desktop.preview.v1";
const DEFAULT_PREFERENCES: PreviewPreferences = {
  schemaVersion: 1,
  themeId: "sanctuary",
  intensity: 76,
  reducedMotion: false,
  themeClearance: {},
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
const pauseButton = requireElement<HTMLButtonElement>("#scene-pause");
const pauseLabel = requireElement<HTMLElement>("#scene-pause span");
const appNotice = requireElement<HTMLElement>("#app-notice");
const liveRegion = requireElement<HTMLElement>("#live-region");
const viewport = requireElement<HTMLElement>(".module-viewport");
const moduleNavigation = requireElement<HTMLElement>(".module-nav-track");
const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-view]"));
const views = Array.from(viewport.querySelectorAll<HTMLElement>(".module-view"));
const savedPreferences = readPreviewPreferences();
const themeClearance = { ...savedPreferences.themeClearance };
const wallpaperGroups = setupWallpaperGroups(announce);
const wallpaper = setupWallpaperControls(() => ({
  themeId: scene.dataset.theme ?? DEFAULT_PREFERENCES.themeId,
  intensity: lightInput.valueAsNumber,
  clearance: clearanceInput.valueAsNumber,
  reducedMotion: !allowsMotion(),
  groupTitles: wallpaperGroups.getTitles(),
}), wallpaperGroups.setGroups);
wallpaperGroups.onTitlesChanged(wallpaper.syncPreferences);
let persistenceTimer = 0;
let noticeTimer = 0;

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
  desktopPreview.setTerrainTheme(desktopDemo.hidden ? null : painted, animate);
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
  syncPaintedScene();
  sceneTitle.textContent = theme.title;
  sceneDescription.textContent = theme.description;
  themeControlsTitle.textContent = theme.title;
  setIconClearance(themeClearance[theme.id] ?? theme.clearance);
}

function setDesktopMode(showIcons: boolean): void {
  scene.dataset.mode = showIcons ? "desktop" : "scenery";
  desktopDemo.hidden = !showIcons;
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
    schedulePreferenceSave();
    wallpaper.syncPreferences();
    announce(theme.title + " selecionado para prévia local.", false);
  }
}

/** Converte o range de intensidade em brilho somente para a cena desta janela.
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
    schedulePreferenceSave();
    wallpaper.syncPreferences();
  }
}

/** Alterna a preferência visual efêmera de movimento reduzido.
 * @param reduced Valor booleano lido do botão após a interação.
 */
function setReducedMotion(reduced: boolean, persist = true): void {
  scene.dataset.motion = reduced ? "reduced" : "full";
  setMotionPreference(reduced);
  syncPaintedScene();
  motionToggle.setAttribute("aria-pressed", String(reduced));
  if (persist) {
    schedulePreferenceSave();
    wallpaper.syncPreferences();
    announce(reduced ? "Movimento reduzido nesta prévia." : "Movimento normal nesta prévia.");
  }
}

/** Lê somente preferências reconhecidas; conteúdo local inválido volta aos valores seguros. */
function readPreviewPreferences(): PreviewPreferences {
  try {
    const raw = window.localStorage.getItem(PREFERENCES_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };

    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { ...DEFAULT_PREFERENCES };
    const value = parsed as Partial<PreviewPreferences>;
    const knownTheme = WORLD_THEMES.some((theme) => theme.id === value.themeId);
    const validIntensity = typeof value.intensity === "number" && Number.isInteger(value.intensity)
      && value.intensity >= 30 && value.intensity <= 100;

    if (value.schemaVersion !== 1 || !knownTheme || !validIntensity || typeof value.reducedMotion !== "boolean") {
      return { ...DEFAULT_PREFERENCES };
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
      themeId: value.themeId as string,
      intensity: value.intensity as number,
      reducedMotion: value.reducedMotion,
      themeClearance: clearances,
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

/** Grava apenas IDs e controles do catálogo local, sem dados do Windows ou dos arquivos. */
function schedulePreferenceSave(): void {
  window.clearTimeout(persistenceTimer);
  persistenceTimer = window.setTimeout(() => {
    const preferences: PreviewPreferences = {
      schemaVersion: 1,
      themeId: scene.dataset.theme ?? DEFAULT_PREFERENCES.themeId,
      intensity: Number(lightInput.value),
      reducedMotion: scene.dataset.motion === "reduced",
      themeClearance,
    };

    try {
      window.localStorage.setItem(PREFERENCES_KEY, JSON.stringify(preferences));
    } catch {
      announce("Não foi possível salvar as preferências desta prévia.");
    }
  }, 180);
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

/** Alterna a navegação entre páginas reais desta janela independente.
 * @param tab Botão selecionado na faixa de módulos.
 */
function selectView(tab: HTMLButtonElement): void {
  if (tab.getAttribute("aria-selected") === "true") return;
  moduleNavigation.dataset.active = tab.dataset.view ?? "worlds";
  // Sincroniza a aba e o painel correspondente sem desmontar a cena persistente.
  for (const candidate of tabs) {
    const active = candidate === tab;
    candidate.classList.toggle("is-active", active);
    candidate.setAttribute("aria-selected", String(active));
    candidate.tabIndex = active ? 0 : -1;
  }
  for (const view of views) {
    cancelMotion(view);
    view.hidden = view.id !== tab.getAttribute("aria-controls");
    if (!view.hidden) {
      playMotion(view, { opacity: [0.72, 1], transform: ["translateY(6px)", "translateY(0)"] }, 0.26);
    }
  }
  viewport.scrollTop = 0;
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
window.matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", () => {
  syncPaintedScene();
  wallpaper.syncPreferences();
});
sceneMode.addEventListener("click", () => setDesktopMode(desktopDemo.hidden));
requireElement<HTMLButtonElement>("#demo-reset").addEventListener("click", () => {
  if (desktopPreview.reset()) announce("Ícones de exemplo repostos.");
});
clearanceInput.addEventListener("input", () => {
  const themeId = scene.dataset.theme ?? DEFAULT_PREFERENCES.themeId;
  const value = clearanceInput.valueAsNumber;
  themeClearance[themeId] = value;
  setDesktopMode(true);
  setIconClearance(value);
  schedulePreferenceSave();
  wallpaper.syncPreferences();
});
motionToggle.addEventListener("click", () => {
  setReducedMotion(motionToggle.getAttribute("aria-pressed") !== "true");
});
pauseButton.addEventListener("click", () => {
  setPreviewPaused(scene.dataset.paused !== "true");
});

tabs.forEach((tab, index) => {
  tab.addEventListener("click", () => selectView(tab));
  tab.addEventListener("keydown", (event) => {
    let next: number;
    switch (event.key) {
      case "ArrowLeft": next = (index - 1 + tabs.length) % tabs.length; break;
      case "ArrowRight": next = (index + 1) % tabs.length; break;
      case "Home": next = 0; break;
      case "End": next = tabs.length - 1; break;
      default: return;
    }
    event.preventDefault();
    selectView(tabs[next]);
    tabs[next].focus();
  });
});

if (isTauri()) {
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
}

selectWorld(savedPreferences.themeId, false);
setPreviewBrightness(savedPreferences.intensity, false);
setReducedMotion(savedPreferences.reducedMotion, false);
