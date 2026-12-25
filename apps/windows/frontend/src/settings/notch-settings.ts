import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { animate } from "motion";
import { isTokibiMotionReduced } from "../components/tokibi-motion";
import {
  createTaskbarCapsule,
  formatMediaSourceLabel,
  parseMediaSnapshot,
  parseMediaWave,
  type TopNotchMediaSnapshot,
} from "../notch-media";
import { mountTopNotchFrame, parseTopNotchPresentation, type NotchCardChange, type TopNotchPresentation } from "../top-notch-content";
import "../notch-card-form.js";
import { setupTopNotchWeather } from "../top-notch-weather";
import {
  isKnownNotchTab, isNotchModule, NOTCH_MODULES, notchPanelId, parseNotchTabProfile, visibleNotchTabs,
  type NotchTabId, type NotchTabProfile,
} from "./notch-tabs";
import {
  isNotchWidget, notchWidgetLabel, parseNotchWidgets, type NotchWidgetId,
} from "./notch-widgets";
import { notchCardCity } from "./notch-card-city";
import {
  NOTCH_CARD_FIELDS, notchZoneChoices, parseNotchCardOptions, parseNotchCardOptionsMap, resolveNotchCardOptions,
  type NotchCardOptionsMap,
} from "./notch-card-options";
import { isNotchPageId, MAX_NOTCH_PAGES, type NotchPage, type NotchPageId } from "./notch-pages";
import { createNotchPageEditor } from "./notch-page-editor";
import { createNotchPageIcon, DEFAULT_NOTCH_PAGE_ICON } from "./notch-page-icons";

/** Modo de abertura de uma superfície do Notch. */
export type NotchOpenMode = "click" | "hover";

/** Posicionamento do widget do Notch em relação aos ícones da barra de tarefas. */
export type NotchBottomPosition = "side" | "balanced" | "after-1" | "after-2" | "after-3" | "after-4";

/** Preferências persistidas para as duas superfícies do Notch. */
export interface NotchPreferences {
  topEnabled: boolean;
  topState: TopNotchPresentation;
  bottomEnabled: boolean;
  bottomMode: NotchOpenMode;
  bottomPosition: NotchBottomPosition;
  topTabs: NotchTabProfile;
  bottomTabs: NotchTabProfile;
  topWidgets: NotchWidgetId[];
  bottomWidgets: NotchWidgetId[];
  /** Opções dos cartões da aba Widgets de cada Notch. Os das abas próprias levam as suas na página. */
  topWidgetOptions: NotchCardOptionsMap;
  bottomWidgetOptions: NotchCardOptionsMap;
  showSteamGame: boolean;
}

type PreviewScene = "rest" | "top" | "bottom" | "both";

const NOTCH_BOTTOM_POSITIONS = new Set<NotchBottomPosition>([
  "side",
  "balanced",
  "after-1",
  "after-2",
  "after-3",
  "after-4",
]);

export const DEFAULT_NOTCH_PREFERENCES: NotchPreferences = {
  topEnabled: true,
  topState: "auto",
  bottomEnabled: true,
  bottomMode: "click",
  bottomPosition: "side",
  topTabs: parseNotchTabProfile(),
  bottomTabs: parseNotchTabProfile(),
  topWidgets: [],
  bottomWidgets: [],
  topWidgetOptions: {},
  bottomWidgetOptions: {},
  showSteamGame: true,
};

/** Configuração do Notch inferior transmitida à barra pelo Core. */
export type TaskbarNotchPreferences = Pick<NotchPreferences, "bottomEnabled" | "bottomMode" | "bottomPosition"> & {
  initialModule: NotchTabId;
  visibleTabs?: NotchTabId[];
  widgets?: NotchWidgetId[];
  widgetOptions?: NotchCardOptionsMap;
  pages?: NotchPage[];
};

/** Seleciona somente a apresentação e as abas necessárias à janela da barra.
 * @param preferences Preferências persistidas na janela principal.
 */
export function taskbarNotchPreferences(preferences: NotchPreferences): TaskbarNotchPreferences {
  return {
    bottomEnabled: preferences.bottomEnabled,
    bottomMode: preferences.bottomMode,
    bottomPosition: preferences.bottomPosition,
    initialModule: preferences.bottomTabs.initialModule,
    visibleTabs: visibleNotchTabs(preferences.bottomTabs),
    widgets: preferences.bottomWidgets,
    widgetOptions: preferences.bottomWidgetOptions,
    pages: preferences.bottomTabs.pages,
  };
}

/**
 * Normaliza preferências incompletas ou antigas lidas do armazenamento local.
 * @param raw Valor bruto recebido do armazenamento.
 * @returns Preferências validadas com os padrões do Notch como reserva.
 */
export function parseNotchPreferences(raw: unknown): NotchPreferences {
  const value = raw && typeof raw === "object" && !Array.isArray(raw)
    ? raw as Record<string, unknown>
    : {};
  const bottomPosition = typeof value.bottomPosition === "string" && NOTCH_BOTTOM_POSITIONS.has(value.bottomPosition as NotchBottomPosition)
    ? value.bottomPosition as NotchBottomPosition
    : DEFAULT_NOTCH_PREFERENCES.bottomPosition;
  const topWidgets = parseNotchWidgets(value.topWidgets);
  const bottomWidgets = parseNotchWidgets(value.bottomWidgets);
  return {
    topEnabled: typeof value.topEnabled === "boolean" ? value.topEnabled : DEFAULT_NOTCH_PREFERENCES.topEnabled,
    topState: parseTopNotchPresentation(value.topState) ?? (value.topMode === "click" ? "compact" : "auto"),
    bottomEnabled: typeof value.bottomEnabled === "boolean" ? value.bottomEnabled : DEFAULT_NOTCH_PREFERENCES.bottomEnabled,
    bottomMode: value.bottomMode === "hover" ? "hover" : "click",
    bottomPosition,
    topTabs: parseNotchTabProfile(value.topTabs, value.initialModule, topWidgets.length > 0),
    bottomTabs: parseNotchTabProfile(value.bottomTabs, value.initialModule, bottomWidgets.length > 0),
    topWidgets,
    bottomWidgets,
    topWidgetOptions: parseNotchCardOptionsMap(value.topWidgetOptions),
    bottomWidgetOptions: parseNotchCardOptionsMap(value.bottomWidgetOptions),
    showSteamGame: typeof value.showSteamGame === "boolean" ? value.showSteamGame : DEFAULT_NOTCH_PREFERENCES.showSteamGame,
  };
}

/** Cartões dos Notches, para a aba Widgets marcar e trocar sem abrir esta tela. */
export interface NotchSettingsController {
  /** Diz se o cartão está no Notch. @param id Cartão. @param surface Notch de cima ou da barra. */
  hasWidget(id: NotchWidgetId, surface: "top" | "bottom"): boolean;
  /** Coloca o cartão no fim da lista do Notch ou o tira. @param id Cartão. @param surface Notch. @param on `true` para colocar. */
  setWidget(id: NotchWidgetId, surface: "top" | "bottom", on: boolean): void;
}

/**
 * Abre a prévia aprovada em um documento isolado e vincula os ajustes da aba Notch.
 * @param preferences Preferências do app atualizadas pelo formulário.
 * @param onSave Callback que persiste as preferências e anuncia a alteração.
 * @param openWidgets Abre a aba Widgets filtrada pelo Notch.
 * @returns Leitura e troca dos cartões de cada Notch, usadas pela aba Widgets.
 */
export function setupNotchSettings(
  preferences: NotchPreferences,
  onSave: (message: string) => void,
  openWidgets: () => void,
): NotchSettingsController {
  const form = document.querySelector<HTMLFormElement>("#notch-preferences")!;
  const viewNotch = document.querySelector<HTMLElement>("#view-notch")!;
  const previewStatus = document.querySelector<HTMLElement>("#notch-preview-status")!;
  const topFrame = document.querySelector<HTMLIFrameElement>("#notch-top-preview")!;
  const bottomFrame = document.querySelector<HTMLIFrameElement>("#notch-bottom-preview")!;
  const stage = topFrame.closest<HTMLElement>(".notch-preview-stage")!;
  const wallpaperLayer = stage.querySelector<HTMLElement>(".notch-preview-wallpaper")!;
  const taskbarCenter = stage.querySelector<HTMLElement>(".notch-preview-taskbar-center")!;
  const dockLeft = stage.querySelector<HTMLElement>("#notch-preview-dock-left")!;
  const dockRight = stage.querySelector<HTMLElement>("#notch-preview-dock-right")!;
  const dockActions = stage.querySelector<HTMLElement>(".notch-preview-dock-actions")!;
  const taskbarBar = stage.querySelector<HTMLElement>(".notch-preview-taskbar")!;
  const timeOutput = stage.querySelector<HTMLElement>("#notch-preview-time")!;
  const dateOutput = stage.querySelector<HTMLElement>("#notch-preview-date")!;
  const segments = document.querySelector<HTMLElement>(".notch-segments")!;
  const sceneButtons = Array.from(segments.querySelectorAll<HTMLButtonElement>("[data-notch-scene]"));
  const topEnabled = form.querySelector<HTMLInputElement>("#notch-top-enabled")!;
  const topState = form.querySelector<HTMLSelectElement>("#notch-top-state")!;
  const bottomEnabled = form.querySelector<HTMLInputElement>("#notch-bottom-enabled")!;
  const bottomMode = form.querySelector<HTMLSelectElement>("#notch-bottom-mode")!;
  const bottomPosition = form.querySelector<HTMLSelectElement>("#notch-bottom-position")!;
  const moduleSelect = form.querySelector<HTMLSelectElement>("#notch-initial-module")!;
  const tabList = form.querySelector<HTMLOListElement>("#notch-tab-list")!;
  const newPage = form.querySelector<HTMLButtonElement>("#notch-page-new")!;
  const pageDialog = document.querySelector<HTMLDialogElement>("#notch-page-editor")!;
  const editPage = createNotchPageEditor(pageDialog);
  const widgetCatalogOpen = form.querySelector<HTMLButtonElement>("#notch-widget-open-catalog")!;
  const widgetList = form.querySelector<HTMLOListElement>("#notch-widget-list")!;
  const widgetPreview = form.querySelector<HTMLButtonElement>("#notch-preview-widgets")!;
  const widgetEmpty = form.querySelector<HTMLElement>("#notch-widget-empty")!;
  const surfaceButtons = [...form.querySelectorAll<HTMLButtonElement>("[data-notch-surface]")];
  const surfaceFields = [...form.querySelectorAll<HTMLElement>("[data-notch-surface-fields]")];
  const sectionButtons = [...form.querySelectorAll<HTMLButtonElement>(".notch-section-selector button")];
  const sections = [...form.querySelectorAll<HTMLElement>(":scope > section")];
  let selectedSurface: "top" | "bottom" = "top";
  /** Cartão com as opções abertas na lista da aba Widgets. */
  let openedCard: NotchWidgetId | undefined;
  const showSteamToggle = viewNotch.querySelector<HTMLInputElement>("#notch-show-steam")!;
  const status = form.querySelector<HTMLOutputElement>("#notch-status")!;

  const capsule = createTaskbarCapsule("notch-bottom-preview");
  taskbarCenter.insertBefore(capsule.slot, dockRight);

  if (isTauri()) setupBrowserIntegration(document.querySelector<HTMLElement>("#notch-browser")!);
  let topOpen = preferences.topEnabled && preferences.topState === "open";
  let bottomOpen = false;
  let bottomPinned = false;
  let bottomCloseTimer = 0;
  let previewPresentation = preferences.topState;
  let currentMedia: TopNotchMediaSnapshot | undefined;
  let topWidth = 262;
  let topHeight = 34;
  let bottomWidth = 480;
  let bottomHeight = 320;
  let runtimeUpdate = Promise.resolve();
  let previewVisible = !viewNotch.hidden;

  /** Encaixa os painéis visíveis na área acima da barra, inclusive quando ambos estão abertos. */
  function fitFrames(): void {
    const availableWidth = stage.clientWidth;
    const availableHeight = stage.clientHeight - taskbarBar.offsetHeight - 12;
    if (availableWidth <= 20 || availableHeight <= 0) return;
    const topScale = Math.min(1, (availableWidth - 16) / topWidth);
    const bottomScale = Math.min(1, (availableWidth - 20) / bottomWidth);
    const totalHeight = (topFrame.hidden ? 0 : topHeight * topScale)
      + (bottomFrame.hidden ? 0 : bottomHeight * bottomScale);
    const heightScale = Math.min(1, availableHeight / Math.max(1, totalHeight));
    stage.style.setProperty("--notch-top-scale", String(topScale * heightScale));
    stage.style.setProperty("--notch-bottom-scale", String(bottomScale * heightScale));
  }

  /** Reenvia a última leitura real de mídia aos dois painéis isolados da prévia. */
  function sendMedia(): void {
    if (!currentMedia) return;
    const message = { type: "tokibi-top-notch-media", payload: currentMedia };
    topFrame.contentWindow?.postMessage(message, "*");
    bottomFrame.contentWindow?.postMessage(message, "*");
  }

  const liveHooks = isTauri() ? { onReady: sendMedia } : undefined;
  const bottomHooks = { onReady: sendMedia, taskbar: true };

  // Redimensiona a prévia superior sem remontar o documento quando o usuário abre ou recolhe o Top Notch.
  const updateTopPreview = mountTopNotchFrame(topFrame, ({ width, height, state }) => {
    topWidth = width;
    topHeight = height;
    topFrame.style.width = `${width}px`;
    topFrame.style.height = `${height}px`;
    topOpen = state === "open";
    fitFrames();
    renderControls();
  }, liveHooks, { change: (change) => receiveCardOptions("top", change) });

  // Redimensiona o popover da barra com as medidas reais do módulo selecionado.
  const updateBottomPreview = mountTopNotchFrame(bottomFrame, (layout) => {
    if (layout.state !== "open") {
      bottomOpen = false;
      bottomPinned = false;
      bottomFrame.hidden = true;
      capsule.setExpanded(false);
      renderControls();
      return;
    }
    bottomWidth = layout.width;
    bottomHeight = layout.height;
    bottomFrame.style.width = `${layout.width}px`;
    bottomFrame.style.height = `${layout.height}px`;
    fitFrames();
  }, bottomHooks, {
    change: (change) => receiveCardOptions("bottom", change),
    editing: () => {
      keepBottomOpen();
      bottomPinned = bottomOpen;
    },
  });

  if (isTauri()) {
    setupTopNotchWeather(topFrame, () => previewVisible && preferences.topEnabled);
    setupTopNotchWeather(bottomFrame, () => previewVisible && preferences.bottomEnabled && bottomOpen);
  }

  /** Sincroniza o papel de parede ativo na janela principal como fundo real da bancada. */
  function syncBackdrop(): void {
    const sceneArt = document.querySelector<HTMLElement>(".scene-art");
    if (!sceneArt) return;
    const image = getComputedStyle(sceneArt).backgroundImage;
    if (image && image !== "none") {
      wallpaperLayer.style.backgroundImage = image;
    } else {
      wallpaperLayer.style.removeProperty("background-image");
    }
  }

  /** Atualiza o relógio e a data do sistema na barra de tarefas da prévia. */
  function syncClock(): void {
    const now = new Date();
    const pad = (value: number) => String(value).padStart(2, "0");
    timeOutput.textContent = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    dateOutput.textContent = `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()}`;
  }

  /** Atualiza o subtítulo do cartão com o estado real da mídia em execução. */
  function updateMediaStatus(snapshot: TopNotchMediaSnapshot): void {
    if (snapshot.available && snapshot.activityKind === "game") {
      previewStatus.textContent = `Jogando · Steam — ${snapshot.title || "Jogo em execução"}`;
    } else if (snapshot.available && snapshot.playing) {
      previewStatus.textContent = `Ao vivo · ${formatMediaSourceLabel(snapshot.provider)} — ${snapshot.title || "Mídia em reprodução"}`;
    } else if (snapshot.available) {
      previewStatus.textContent = `Pausado · ${formatMediaSourceLabel(snapshot.provider)} — ${snapshot.title || "Mídia pausada"}`;
    } else {
      previewStatus.textContent = "Sem mídia ativa · reproduza algo no Windows ou navegador";
    }
  }

  /** Atualiza o layout demonstrativo da barra de tarefas conforme formato e posição do widget. */
  function syncTaskbarPreviewDock(): void {
    const formatButton = document.querySelector<HTMLElement>("[data-taskbar-format][aria-pressed='true']");
    const format = formatButton?.dataset.taskbarFormat ?? "enseada";
    taskbarBar.dataset.format = format;
    const canSplit = preferences.bottomEnabled
      && (format === "enseada" || format === "obsidiana" || format === "mosaico")
      && preferences.bottomPosition !== "side";
    const sampleIcons = [
      { label: "📁", tone: "slate" },
      { label: "♪", tone: "amber" },
      { label: "⌘", tone: "slate" },
      { label: "◎", tone: "blue" },
      { label: "✦", tone: "amber" },
    ];
    let leftCount = 4;
    let rightCount = 0;
    if (canSplit) {
      if (preferences.bottomPosition === "after-1") {
        leftCount = 1;
        rightCount = 3;
      } else if (preferences.bottomPosition === "after-2" || preferences.bottomPosition === "balanced") {
        leftCount = 2;
        rightCount = 2;
      } else if (preferences.bottomPosition === "after-3") {
        leftCount = 3;
        rightCount = 1;
      } else if (preferences.bottomPosition === "after-4") {
        leftCount = 4;
        rightCount = 1;
      }
    }
    const renderChips = (hostEl: HTMLElement, items: Array<{ label: string; tone: string }>) => {
      hostEl.replaceChildren(...items.map((item) => {
        const chip = document.createElement("span");
        chip.className = "notch-preview-app";
        chip.dataset.tone = item.tone;
        chip.textContent = item.label;
        return chip;
      }));
    };
    renderChips(dockLeft, sampleIcons.slice(0, leftCount));
    if (rightCount > 0) {
      renderChips(dockRight, sampleIcons.slice(leftCount, leftCount + rightCount));
      dockRight.hidden = false;
    } else {
      dockRight.replaceChildren();
      dockRight.hidden = true;
    }
    taskbarCenter.dataset.split = String(canSplit);
    dockActions.hidden = false;
  }

  /** Atualiza os controles externos a partir das preferências e da cena atual. */
  function renderControls(): void {
    const scene: PreviewScene = topOpen ? (bottomOpen ? "both" : "top") : (bottomOpen ? "bottom" : "rest");
    topState.disabled = !preferences.topEnabled;
    bottomMode.disabled = !preferences.bottomEnabled;
    bottomPosition.disabled = !preferences.bottomEnabled;
    syncTaskbarPreviewDock();
    // Marca a cena ativa e impede abrir uma superfície desabilitada.
    for (const button of sceneButtons) {
      const state = button.dataset.notchScene;
      button.disabled = ((state === "top" || state === "both") && !preferences.topEnabled) ||
        ((state === "bottom" || state === "both") && !preferences.bottomEnabled);
      button.setAttribute("aria-pressed", String(state === scene));
    }
    stage.dataset.scene = scene;
  }

  /**
   * Encaminha a apresentação e o perfil da superfície alterada às duas prévias.
   * @param presentation Estado do topo a aplicar, quando explicitamente escolhido.
   * @param openBottom Indica se o painel da barra deve abrir na bancada.
   * @param tabsChanged Qual perfil aplicar ao iframe atual. Omitido para preservar sua navegação.
   * @param previewTab Superfície e aba que devem receber foco na bancada.
   */
  function configurePreview(
    presentation?: TopNotchPresentation, openBottom?: boolean, tabsChanged?: "top" | "bottom" | "both",
    previewTab?: { surface: "top" | "bottom"; id: NotchTabId },
  ): void {
    const wasBottomOpen = bottomOpen;
    const topModule = notchPanelId(preferences.topTabs.initialModule);
    const bottomModule = notchPanelId(preferences.bottomTabs.initialModule);
    const topTabs = visibleNotchTabs(preferences.topTabs).map(notchPanelId);
    const bottomTabs = visibleNotchTabs(preferences.bottomTabs).map(notchPanelId);
    const updateTop = tabsChanged === "top" || tabsChanged === "both";
    const updateBottom = tabsChanged === "bottom" || tabsChanged === "both";
    topFrame.hidden = !preferences.topEnabled;
    capsule.slot.hidden = !preferences.bottomEnabled;
    if (presentation) {
      previewPresentation = presentation;
      topOpen = preferences.topEnabled && presentation === "open";
    }
    if (openBottom !== undefined) {
      bottomOpen = preferences.bottomEnabled && openBottom;
      if (!bottomOpen) bottomPinned = false;
    }
    if (!preferences.topEnabled) topOpen = false;
    if (!preferences.bottomEnabled) {
      bottomOpen = false;
      bottomPinned = false;
    }
    bottomFrame.hidden = !bottomOpen;
    capsule.setExpanded(bottomOpen);
    renderControls();
    fitFrames();
    if (bottomOpen && !wasBottomOpen && !isTokibiMotionReduced()) {
      void animate(
        bottomFrame,
        { opacity: [0, 1], transform: ["translateY(10px) scale(0.985)", "translateY(0px) scale(1)"] },
        { duration: 0.38, ease: [0.16, 1, 0.3, 1] },
      ).finished?.then(() => {
        bottomFrame.style.removeProperty("opacity");
        bottomFrame.style.removeProperty("transform");
      }).catch(() => {});
    }
    updateTopPreview(
      {
        enabled: preferences.topEnabled,
        presentation: previewPresentation,
        module: topModule, tabs: topTabs, widgets: preferences.topWidgets,
        widgetOptions: preferences.topWidgetOptions, pages: preferences.topTabs.pages, widgetUpdates: previewVisible,
      },
      { enabled: preferences.topEnabled, presentation, module: updateTop ? topModule : undefined, tabs: updateTop ? topTabs : undefined,
        widgets: updateTop ? preferences.topWidgets : undefined, pages: updateTop ? preferences.topTabs.pages : undefined,
        widgetUpdates: previewVisible, focusModule: previewTab?.surface === "top" ? notchPanelId(previewTab.id) : undefined },
    );
    updateBottomPreview(
      {
        enabled: bottomOpen,
        presentation: "open",
        module: bottomModule, tabs: bottomTabs, widgets: preferences.bottomWidgets,
        widgetOptions: preferences.bottomWidgetOptions, pages: preferences.bottomTabs.pages, widgetUpdates: previewVisible,
      },
      { enabled: bottomOpen, presentation: "open", module: updateBottom || !wasBottomOpen && bottomOpen ? bottomModule : undefined,
        tabs: updateBottom || !wasBottomOpen && bottomOpen ? bottomTabs : undefined,
        widgets: updateBottom ? preferences.bottomWidgets : undefined, pages: updateBottom ? preferences.bottomTabs.pages : undefined,
        widgetUpdates: previewVisible, focusModule: previewTab?.surface === "bottom" ? notchPanelId(previewTab.id) : undefined },
    );
    if (bottomOpen) sendMedia();
  }

  /** Aplica os valores persistidos aos campos do formulário. */
  function syncForm(): void {
    topEnabled.checked = preferences.topEnabled;
    topState.value = preferences.topState;
    bottomEnabled.checked = preferences.bottomEnabled;
    bottomMode.value = preferences.bottomMode;
    bottomPosition.value = preferences.bottomPosition;
    renderTabEditor();
    renderWidgetEditor();
    showSteamToggle.checked = preferences.showSteamGame;
    renderControls();
  }

  /**
   * Aplica as opções da superfície superior ao Windows na ordem das escolhas do formulário.
   * @returns void; reporta falhas pelo campo de status da tela e não interrompe a edição.
   */
  function syncTopNotchRuntime(): void {
    if (!isTauri()) return;
    const settings = {
      enabled: preferences.topEnabled,
      presentation: preferences.topState,
      initialModule: preferences.topTabs.initialModule,
      visibleTabs: visibleNotchTabs(preferences.topTabs),
      widgets: preferences.topWidgets,
      widgetOptions: preferences.topWidgetOptions,
      pages: preferences.topTabs.pages,
      showSteamInMedia: preferences.showSteamGame,
    };
    const update = runtimeUpdate
      .then(() => invoke<void>("top_notch_set", settings))
      .catch(() => {
        if (runtimeUpdate === update) status.value = "Não foi possível atualizar o Top Notch do Windows.";
      });
    runtimeUpdate = update;
  }

  /** Recebe o snapshot de mídia validado e atualiza Top Notch, popover e cápsula da barra. */
  function receiveMedia(raw: unknown): void {
    const next = parseMediaSnapshot(raw);
    if (!next || next.revision <= (currentMedia?.revision ?? -1)) return;
    currentMedia = next;
    sendMedia();
    capsule.update(next);
    updateMediaStatus(next);
  }

  /** Consulta o snapshot inicial no backend enquanto a aba Notch estiver visível. */
  async function refreshPreviewMedia(): Promise<void> {
    if (!isTauri() || !previewVisible) return;
    try {
      receiveMedia(await invoke<unknown>("top_notch_media_snapshot"));
    } catch {
      // A leitura fica inativa caso a janela feche durante a consulta.
    }
  }

  /** Notifica o Core quando a aba Notch abre ou fecha para economizar IPC fora da prévia. */
  async function syncPreviewSubscription(): Promise<void> {
    previewVisible = !viewNotch.hidden && document.visibilityState !== "hidden";
    if (!isTauri() || !previewVisible) configurePreview();
    if (!isTauri()) return;
    try {
      await invoke<void>("top_notch_preview_active", { active: previewVisible });
      if (previewVisible) {
        configurePreview();
        syncBackdrop();
        await refreshPreviewMedia();
      }
    } catch {
      // Ignora caso a janela principal já esteja sendo encerrada.
    }
  }

  /** Cancela o fechamento automático do popover da barra na prévia ao apontar para dentro dele. */
  function keepBottomOpen(): void {
    window.clearTimeout(bottomCloseTimer);
  }

  /** Agenda o fechamento no modo hover mantendo o comportamento real da barra. */
  function scheduleBottomClose(): void {
    keepBottomOpen();
    if (!bottomPinned) {
      bottomCloseTimer = window.setTimeout(() => {
        bottomPinned = false;
        configurePreview(undefined, false);
      }, 260);
    }
  }

  // O clique e o hover na cápsula da prévia reproduzem o comportamento real da barra de tarefas.
  capsule.trigger.addEventListener("click", () => {
    bottomPinned = !bottomOpen || !bottomPinned;
    configurePreview(undefined, bottomPinned);
  });
  capsule.slot.addEventListener("pointerenter", (event) => {
    keepBottomOpen();
    if (preferences.bottomMode === "hover" && event.pointerType !== "touch" && preferences.bottomEnabled) {
      configurePreview(undefined, true);
    }
  });
  capsule.slot.addEventListener("pointerleave", scheduleBottomClose);
  bottomFrame.addEventListener("pointerenter", keepBottomOpen);
  bottomFrame.addEventListener("pointerleave", scheduleBottomClose);
  stage.addEventListener("pointerdown", (event) => {
    if (!bottomOpen) return;
    const node = event.target as Node | null;
    if (node && !bottomFrame.contains(node) && !capsule.slot.contains(node) && !(event.target instanceof Element && event.target.closest("[data-notch-scene]"))) {
      bottomPinned = false;
      configurePreview(undefined, false);
    }
  });

  // Encaminha controles de mídia e fechamento emitidos pelos dois painéis isolados da prévia.
  window.addEventListener("message", (event) => {
    if (event.origin !== "null") return;
    const fromTop = event.source === topFrame.contentWindow;
    const fromBottom = event.source === bottomFrame.contentWindow;
    if (!fromTop && !fromBottom) return;
    if (event.data?.type === "tokibi-taskbar-notch-close" && fromBottom) {
      bottomPinned = false;
      configurePreview(undefined, false);
      capsule.trigger.focus();
      return;
    }
    if (isTauri() && event.data?.type === "tokibi-top-notch-media-control") {
      const action = event.data.action;
      if (action === "play_pause" || action === "next" || action === "previous") {
        void invoke("top_notch_media_control", { action }).catch(() => {});
      }
    }
  });

  // Os botões externos escolhem uma das quatro composições da bancada.
  segments.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>("[data-notch-scene]");
    if (!button || button.disabled) return;
    const scene = button.dataset.notchScene as PreviewScene;
    const restPresentation: TopNotchPresentation = preferences.topState === "open" ? "auto" : preferences.topState;
    const openBottom = scene === "bottom" || scene === "both";
    bottomPinned = openBottom;
    configurePreview(scene === "top" || scene === "both" ? "open" : restPresentation, openBottom);
  });

  /** Apresenta a ordem completa e disponibiliza somente abas visíveis como iniciais. */
  function renderTabEditor(): void {
    const profile = selectedSurface === "top" ? preferences.topTabs : preferences.bottomTabs;
    const widgets = selectedSurface === "top" ? preferences.topWidgets : preferences.bottomWidgets;
    const visible = visibleNotchTabs(profile);
    const order = profile.order.filter((id) => id !== "widgets" || widgets.length > 0);
    const pages = new Map<NotchTabId, NotchPage>(profile.pages.map((page) => [page.id, page]));
    const tabName = (id: NotchTabId) => isNotchModule(id) ? NOTCH_MODULES[id] : pages.get(id)?.title ?? "Nova aba";
    newPage.disabled = profile.pages.length >= MAX_NOTCH_PAGES;
    newPage.title = newPage.disabled ? `Limite de ${MAX_NOTCH_PAGES} abas personalizadas` : "";
    moduleSelect.replaceChildren(...visible.map((id) => new Option(tabName(id), id)));
    moduleSelect.value = profile.initialModule;
    tabList.replaceChildren(...order.map((id, index) => {
      const name = tabName(id);
      const row = document.createElement("li");
      const label = document.createElement("label");
      const input = document.createElement("input");
      const title = document.createElement("span");
      const actions = document.createElement("div");
      row.dataset.notchTabRow = id;
      row.tabIndex = -1;
      input.type = "checkbox";
      input.dataset.notchTabVisible = id;
      input.checked = visible.includes(id);
      input.disabled = input.checked && visible.length === 1;
      input.setAttribute("aria-label", `Exibir aba ${name}`);
      title.textContent = name;
      label.append(input);
      const page = pages.get(id);
      if (page) label.append(createNotchPageIcon(page.icon));
      label.append(title);
      actions.className = "notch-tab-moves";
      if (!isNotchModule(id)) {
        const button = document.createElement("button");
        button.className = "settings-action";
        button.type = "button";
        button.dataset.notchPageEdit = "";
        button.textContent = "Editar";
        button.setAttribute("aria-label", `Editar aba ${name}`);
        actions.append(button);
      }
      // Mantém as ações de ordem iguais para abas integradas e personalizadas.
      for (const [offset, arrow, text, disabled] of [
        ["-1", "↑", "Subir", index === 0],
        ["1", "↓", "Descer", index === order.length - 1],
      ] as const) {
        const button = document.createElement("button");
        button.className = "settings-action";
        button.type = "button";
        button.dataset.notchTabMove = offset;
        button.disabled = disabled;
        button.textContent = arrow;
        button.setAttribute("aria-label", `${text} ${name}`);
        actions.append(button);
      }
      row.append(label, actions);
      return row;
    }));
  }

  /** Exibe a composição e suas ações sem fazer a escolha de destino no catálogo depender desta aba. */
  function renderWidgetEditor(): void {
    const isTop = selectedSurface === "top";
    const widgets = isTop ? preferences.topWidgets : preferences.bottomWidgets;
    const tabs = isTop ? preferences.topTabs : preferences.bottomTabs;
    widgetPreview.disabled = !widgets.length || tabs.hidden.includes("widgets") || !(isTop ? preferences.topEnabled : preferences.bottomEnabled);
    widgetEmpty.hidden = widgets.length > 0;
    if (!openedCard || !widgets.includes(openedCard)) openedCard = undefined;
    widgetList.replaceChildren(...widgets.map((id, index) => {
      const row = document.createElement("li");
      row.dataset.widgetRow = id;
      const label = document.createElement("span");
      const actions = document.createElement("div");
      const name = notchWidgetLabel(id);
      label.textContent = name;
      actions.className = "notch-tab-moves";
      const adjust = document.createElement("button");
      adjust.type = "button";
      adjust.className = "settings-action";
      adjust.dataset.widgetAction = "options";
      adjust.textContent = "Ajustar";
      adjust.setAttribute("aria-label", `Ajustar ${name}`);
      adjust.setAttribute("aria-expanded", String(id === openedCard));
      actions.append(adjust);
      // Cria as três ações locais com o nome do cartão para navegação por teclado.
      for (const [action, text, verb, disabled] of [
        ["up", "↑", "Subir", index === 0],
        ["down", "↓", "Descer", index === widgets.length - 1],
        ["remove", "×", "Remover", false],
      ] as const) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "settings-action";
        button.dataset.widgetAction = action;
        button.textContent = text;
        button.setAttribute("aria-label", `${verb} ${name}`);
        button.disabled = disabled;
        actions.append(button);
      }
      row.append(label, actions);
      if (id === openedCard) row.append(cardFormOf(id));
      return row;
    }));
  }

  /** Monta as opções de um cartão da aba Widgets, com os mesmos controles que aparecem no Notch.
   * @param id Cartão aberto na lista.
   */
  function cardFormOf(id: NotchWidgetId): HTMLElement {
    const surface = selectedSurface;
    const saved = surface === "top" ? preferences.topWidgetOptions : preferences.bottomWidgetOptions;
    return globalThis.tokibiNotchCards.form({
      fields: NOTCH_CARD_FIELDS[id], zones: notchZoneChoices(), options: resolveNotchCardOptions(id, saved[id]),
      onChange: (options) => saveCardOptions(surface, { card: id, options }),
      weather: notchCardCity(),
    });
  }

  /**
   * Guarda uma mudança feita no próprio Notch ou na prévia e atualiza a lista, se ela mostra o mesmo cartão.
   * @param surface Notch do cartão.
   * @param change Cartão e conjunto completo de opções.
   */
  function receiveCardOptions(surface: "top" | "bottom", change: NotchCardChange): void {
    saveCardOptions(surface, change);
    if (surface === selectedSurface && change.card === openedCard && !change.page) renderWidgetEditor();
  }

  /**
   * Guarda as opções de um cartão e atualiza a superfície.
   * @param surface Notch do cartão.
   * @param change Cartão e conjunto completo de opções. A aba e o cartão precisam existir na composição atual.
   */
  function saveCardOptions(surface: "top" | "bottom", { page, card, options: raw }: NotchCardChange): void {
    const top = surface === "top";
    const tabs = top ? preferences.topTabs : preferences.bottomTabs;
    const message = `Opções do widget salvas no ${top ? "Top Notch" : "Taskbar Notch"}.`;
    if (page) {
      const widget = tabs.pages.find(({ id }) => id === page)?.widgets.find(({ id }) => id === card)?.widget;
      if (!widget) return;
      const options = parseNotchCardOptions(widget, raw);
      const pages = tabs.pages.map((item) => item.id !== page ? item : {
        ...item, widgets: item.widgets.map((placed) => placed.id === card ? { ...placed, options } : placed),
      });
      const next = parseNotchTabProfile({ ...tabs, pages }, undefined, (top ? preferences.topWidgets : preferences.bottomWidgets).length > 0);
      if (top) preferences.topTabs = next;
      else preferences.bottomTabs = next;
    } else {
      if (!isNotchWidget(card) || !(top ? preferences.topWidgets : preferences.bottomWidgets).includes(card)) return;
      const current = top ? preferences.topWidgetOptions : preferences.bottomWidgetOptions;
      const next = parseNotchCardOptionsMap({ ...current, [card]: parseNotchCardOptions(card, raw) });
      if (top) preferences.topWidgetOptions = next;
      else preferences.bottomWidgetOptions = next;
    }
    configurePreview(undefined, undefined, surface);
    status.value = message;
    onSave(message);
    if (top) syncTopNotchRuntime();
  }

  /** Persiste o perfil editado e encaminha somente a alteração à superfície correspondente.
   * @param profile Perfil rascunhado no editor antes da normalização.
   * @param surface Destino da alteração, que pode ser escolhido diretamente no catálogo.
   * @param message Texto da confirmação apresentado ao salvar.
   */
  function saveTabProfile(profile: NotchTabProfile, surface = selectedSurface, message = "Abas do Notch atualizadas."): void {
    const widgets = surface === "top" ? preferences.topWidgets : preferences.bottomWidgets;
    const normalized = parseNotchTabProfile(profile, undefined, widgets.length > 0);
    if (surface === "top") preferences.topTabs = normalized;
    else preferences.bottomTabs = normalized;
    renderTabEditor();
    renderWidgetEditor();
    configurePreview(undefined, undefined, surface);
    status.value = message;
    onSave(message);
    if (surface === "top") syncTopNotchRuntime();
  }

  /** Salva a lista ordenada e abre espaço para a aba Widgets na primeira inclusão.
   * @param widgets Cartões que substituirão a lista do Notch selecionado.
   * @param surface Destino escolhido na linha do catálogo ou na edição da ordem.
   */
  function saveWidgets(widgets: NotchWidgetId[], surface = selectedSurface): void {
    const top = surface === "top";
    const previous = top ? preferences.topWidgets : preferences.bottomWidgets;
    const tabs = top ? preferences.topTabs : preferences.bottomTabs;
    const showTab = !previous.length && widgets.length > 0;
    if (top) preferences.topWidgets = widgets;
    else preferences.bottomWidgets = widgets;
    saveTabProfile(showTab ? { ...tabs, hidden: tabs.hidden.filter((id) => id !== "widgets") } : tabs,
      surface, `Widgets do ${top ? "Top Notch" : "Taskbar Notch"} atualizados.`);
  }

  // Os cartões são escolhidos na aba Widgets; aqui ficam a ordem e a remoção.
  widgetCatalogOpen.addEventListener("click", openWidgets);

  // Reordena ou remove um cartão e mantém o foco na linha editada quando ainda existe.
  widgetList.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>("[data-widget-action]");
    const id = button?.closest<HTMLElement>("[data-widget-row]")?.dataset.widgetRow;
    if (!button || button.disabled || !isNotchWidget(id)) return;
    const widgets = [...(selectedSurface === "top" ? preferences.topWidgets : preferences.bottomWidgets)];
    const index = widgets.indexOf(id);
    if (index < 0) return;
    const action = button.dataset.widgetAction;
    if (action === "options") {
      openedCard = openedCard === id ? undefined : id;
      renderWidgetEditor();
      widgetList.querySelector<HTMLButtonElement>(`[data-widget-row="${id}"] [data-widget-action="options"]`)?.focus();
      return;
    }
    widgets.splice(index, 1);
    if (action !== "remove") widgets.splice(index + (action === "up" ? -1 : 1), 0, id);
    saveWidgets(widgets);
    const row = widgetList.querySelector(`[data-widget-row="${id}"]`);
    (row?.querySelector<HTMLButtonElement>(`[data-widget-action="${action}"]:enabled`) ??
      row?.querySelector<HTMLButtonElement>("button:enabled") ?? widgetCatalogOpen).focus();
  });

  /** Mostra uma aba na bancada usando a superfície correspondente.
   * @param surface Notch que receberá a seleção temporária.
   * @param id Aba que deve abrir na bancada sem alterar a opção inicial.
   */
  function previewNotchTab(surface: "top" | "bottom", id: NotchTabId): void {
    if (surface === "top") configurePreview("open", undefined, undefined, { surface, id });
    else {
      bottomPinned = true;
      configurePreview(undefined, true, undefined, { surface, id });
    }
    stage.closest("figure")?.scrollIntoView({ block: "nearest" });
  }

  // Abre os cartões na bancada sem alterar a escolha da aba inicial.
  widgetPreview.addEventListener("click", () => previewNotchTab(selectedSurface, "widgets"));

  /** Abre o rascunho de uma aba e confirma a alteração no perfil escolhido ao abrir o editor.
   * @param page Aba existente ou ausência para iniciar uma composição vazia.
   */
  function openNotchPage(page?: NotchPage): void {
    const surface = selectedSurface;
    const top = surface === "top";
    const profile = top ? preferences.topTabs : preferences.bottomTabs;
    const id = page?.id ?? Array.from({ length: MAX_NOTCH_PAGES }, (_, index): NotchPageId => `page-${index + 1}`)
      .find((candidate) => !profile.pages.some((existing) => existing.id === candidate));
    if (!id) return;
    editPage({
      page: page ?? { id, title: "Nova aba", icon: DEFAULT_NOTCH_PAGE_ICON, widgets: [] },
      destination: top ? "Top Notch" : "Taskbar Notch",
      save: (next) => {
        const current = top ? preferences.topTabs : preferences.bottomTabs;
        const pages = page ? current.pages.map((saved) => saved.id === id ? next : saved) : [...current.pages, next];
        saveTabProfile({ ...current, pages }, surface, `Aba “${next.title}” salva.`);
        if (!current.hidden.includes(id) && (top ? preferences.topEnabled : preferences.bottomEnabled)) {
          previewNotchTab(surface, id);
        }
        tabList.querySelector<HTMLButtonElement>(`[data-notch-tab-row="${id}"] [data-notch-page-edit]`)?.focus({ preventScroll: true });
      },
      remove: page ? () => {
        const current = top ? preferences.topTabs : preferences.bottomTabs;
        saveTabProfile({ ...current, pages: current.pages.filter((saved) => saved.id !== id) }, surface, "Aba personalizada removida.");
        newPage.focus();
      } : undefined,
    });
  }

  newPage.addEventListener("click", () => openNotchPage());

  // Um destino vale para as três seções do formulário e a escolha atual fica ativa ao alternar entre elas.
  surfaceButtons.forEach((button) => {
    button.addEventListener("click", () => {
      selectedSurface = button.dataset.notchSurface === "bottom" ? "bottom" : "top";
      surfaceButtons.forEach((option) => option.setAttribute("aria-pressed", String(option === button)));
      surfaceFields.forEach((fields) => { fields.hidden = fields.dataset.notchSurfaceFields !== selectedSurface; });
      renderTabEditor();
      renderWidgetEditor();
    });
  });

  // Mostra os controles da seção escolhida e preserva o foco no seletor.
  sectionButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const sectionId = button.getAttribute("aria-controls");
      sectionButtons.forEach((option) => option.setAttribute("aria-pressed", String(option === button)));
      sections.forEach((section) => { section.hidden = section.id !== sectionId; });
    });
  });
  // O botão atua sobre a posição da aba na ordem do perfil selecionado.
  tabList.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>("[data-notch-tab-move], [data-notch-page-edit]");
    const id = button?.closest<HTMLElement>("[data-notch-tab-row]")?.dataset.notchTabRow;
    const profile = selectedSurface === "top" ? preferences.topTabs : preferences.bottomTabs;
    if (!button || button.disabled || !isKnownNotchTab(id, profile.pages)) return;
    if (button.hasAttribute("data-notch-page-edit")) {
      const page = profile.pages.find((item) => item.id === id);
      if (page) openNotchPage(page);
      return;
    }
    const order = [...profile.order];
    const index = order.indexOf(id);
    const offset = button.dataset.notchTabMove === "-1" ? -1 : 1;
    const hasWidgets = (selectedSurface === "top" ? preferences.topWidgets : preferences.bottomWidgets).length > 0;
    const target = !hasWidgets && order[index + offset] === "widgets" ? index + 2 * offset : index + offset;
    if (index < 0 || target < 0 || target >= order.length) return;
    order.splice(index, 1);
    order.splice(target, 0, id);
    saveTabProfile({ ...profile, order });
    const row = tabList.querySelector<HTMLElement>(`[data-notch-tab-row="${id}"]`);
    (row?.querySelector<HTMLButtonElement>(`[data-notch-tab-move="${button.dataset.notchTabMove}"]:enabled`) ?? row)?.focus();
  });

  /** Persiste o campo alterado no formulário ou no cartão de mídia associado.
   * @param event Evento de alteração emitido pelo campo que a pessoa ajustou.
   */
  function saveChangedField(event: Event): void {
    const profile = selectedSurface === "top" ? preferences.topTabs : preferences.bottomTabs;
    if (event.target === moduleSelect && isKnownNotchTab(moduleSelect.value, profile.pages)) {
      saveTabProfile({ ...profile, initialModule: moduleSelect.value });
      return;
    }
    if (event.target instanceof HTMLInputElement && isKnownNotchTab(event.target.dataset.notchTabVisible, profile.pages)) {
      const id = event.target.dataset.notchTabVisible;
      const hidden = event.target.checked ? profile.hidden.filter((item) => item !== id) : [...profile.hidden, id];
      saveTabProfile({ ...profile, hidden });
      const row = tabList.querySelector<HTMLElement>(`[data-notch-tab-row="${id}"]`);
      (row?.querySelector<HTMLInputElement>("input:enabled") ?? row)?.focus();
      return;
    }
    Object.assign(preferences, parseNotchPreferences({
      ...preferences,
      topEnabled: topEnabled.checked,
      topState: topState.value,
      bottomEnabled: bottomEnabled.checked,
      bottomMode: bottomMode.value,
      bottomPosition: bottomPosition.value,
      showSteamGame: showSteamToggle.checked,
    }));
    if (event.target === topEnabled || event.target === bottomEnabled) renderWidgetEditor();
    configurePreview(
      event.target === topState || event.target === topEnabled ? preferences.topState : undefined,
      event.target === bottomEnabled ? preferences.bottomEnabled && bottomOpen : undefined,
    );
    status.value = "Preferências atualizadas";
    onSave("Preferências do Notch salvas.");
    if (event.target === topState || event.target === topEnabled || event.target === showSteamToggle) syncTopNotchRuntime();
  }
  form.addEventListener("change", saveChangedField);
  showSteamToggle.addEventListener("change", saveChangedField);

  // O formulário é restaurado somente após o navegador voltar aos valores padrão.
  form.addEventListener("reset", () => {
    queueMicrotask(() => {
      Object.assign(preferences, parseNotchPreferences(undefined));
      bottomPinned = false;
      syncForm();
      configurePreview(preferences.topState, false, "both");
      status.value = "Padrões restaurados";
      onSave("Padrões do Notch restaurados.");
      syncTopNotchRuntime();
    });
  });

  if (typeof ResizeObserver === "function") {
    new ResizeObserver(() => fitFrames()).observe(stage);
  }
  const sceneArt = document.querySelector<HTMLElement>(".scene-art");
  if (sceneArt) {
    new MutationObserver(() => syncBackdrop()).observe(sceneArt, { attributes: true, attributeFilter: ["data-theme", "style"] });
  }
  const formatGroup = document.querySelector<HTMLElement>("[data-taskbar-format]")?.parentElement;
  if (formatGroup) {
    new MutationObserver(() => syncTaskbarPreviewDock()).observe(formatGroup, {
      subtree: true,
      attributes: true,
      attributeFilter: ["aria-pressed"],
    });
  }
  const syncVisiblePreviewState = (): void => {
    if (viewNotch.hidden && pageDialog.open) pageDialog.close();
    void syncPreviewSubscription();
    if (!viewNotch.hidden && document.visibilityState === "visible") syncClock();
  };
  new MutationObserver(syncVisiblePreviewState).observe(viewNotch, { attributes: true, attributeFilter: ["hidden"] });
  document.addEventListener("visibilitychange", syncVisiblePreviewState);
  window.addEventListener("pagehide", () => {
    if (isTauri()) void invoke("top_notch_preview_active", { active: false }).catch(() => {});
  });

  if (isTauri()) {
    void listen<unknown>("top-notch-media", ({ payload }) => receiveMedia(payload),
      { target: { kind: "WebviewWindow", label: "main" } });
    // Uma mudança feita no próprio Notch chega pelo Core. Aqui o cartão é conferido e gravado.
    void listen<unknown>("notch-card-options", ({ payload }) => {
      const { surface, page, card, options } = (payload ?? {}) as Record<string, unknown>;
      if (surface !== "top" && surface !== "bottom" || typeof card !== "string" || page && !isNotchPageId(page)) return;
      receiveCardOptions(surface, { page: isNotchPageId(page) ? page : undefined, card, options: options as NotchCardChange["options"] });
    }, { target: { kind: "WebviewWindow", label: "main" } });
    void listen<unknown>("top-notch-audio-wave", ({ payload }) => {
      const bars = parseMediaWave(payload);
      if (!bars) return;
      const message = { type: "tokibi-top-notch-wave", bars };
      topFrame.contentWindow?.postMessage(message, "*");
      if (!bottomFrame.hidden) bottomFrame.contentWindow?.postMessage(message, "*");
    }, { target: { kind: "WebviewWindow", label: "main" } });
  } else {
    previewStatus.textContent = "Prévia interativa local";
  }

  syncClock();
  window.setInterval(() => {
    if (!viewNotch.hidden && document.visibilityState === "visible") syncClock();
  }, 15_000);
  syncBackdrop();
  syncForm();
  configurePreview(preferences.topState, false, "both");
  syncTopNotchRuntime();
  void syncPreviewSubscription();
  return {
    hasWidget: (id, surface) => (surface === "top" ? preferences.topWidgets : preferences.bottomWidgets).includes(id),
    setWidget(id, surface, on) {
      const widgets = surface === "top" ? preferences.topWidgets : preferences.bottomWidgets;
      if (on === widgets.includes(id)) return;
      saveWidgets(on ? [...widgets, id] : widgets.filter((widget) => widget !== id), surface);
    },
  };
}

/** Instruções retornadas pelo Core. O caminho aponta para a extensão local ou seu manifesto. */
interface BrowserSetup {
  browser: string | null;
  page: string | null;
  mode: "chromium" | "firefox" | "manual";
  opened: boolean;
  loadPath: string;
}

/**
 * Organiza os passos de instalação, status e pareamento na tela Notch.
 * @param section Bloco de mídia que contém os controles exclusivos da janela principal.
 */
function setupBrowserIntegration(section: HTMLElement): void {
  const install = section.querySelector<HTMLButtonElement>("#notch-browser-install")!;
  const guide = section.querySelector<HTMLElement>("#notch-browser-guide")!;
  const installTitle = section.querySelector<HTMLElement>("#notch-browser-install-title")!;
  const installHelp = section.querySelector<HTMLElement>("#notch-browser-install-help")!;
  const guideClose = section.querySelector<HTMLButtonElement>("#notch-browser-guide-close")!;
  const loadPath = section.querySelector<HTMLInputElement>("#notch-browser-path")!;
  const copyPath = section.querySelector<HTMLButtonElement>("#notch-browser-path-copy")!;
  const pairingToggle = section.querySelector<HTMLButtonElement>("#notch-browser-pair-toggle")!;
  const pairing = section.querySelector<HTMLElement>("#notch-browser-pairing")!;
  const pairRequest = section.querySelector<HTMLElement>("#notch-browser-request")!;
  const allowPair = section.querySelector<HTMLButtonElement>("#notch-browser-allow")!;
  const denyPair = section.querySelector<HTMLButtonElement>("#notch-browser-deny")!;
  const syncPair = section.querySelector<HTMLButtonElement>("#notch-browser-sync")!;
  const show = section.querySelector<HTMLButtonElement>("#notch-browser-pair")!;
  const rotate = section.querySelector<HTMLButtonElement>("#notch-browser-rotate")!;
  const label = section.querySelector<HTMLElement>("#notch-browser-code-field")!;
  const field = section.querySelector<HTMLInputElement>("#notch-browser-code")!;
  const output = section.querySelector<HTMLOutputElement>("#notch-browser-status")!;
  const connection = section.querySelector<HTMLElement>("#notch-browser-connection")!;
  const pill = section.querySelector<HTMLElement>("#notch-browser-pill")!;
  const view = section.closest<HTMLElement>("#view-notch");
  let checking = false;
  section.hidden = false;

  /** Mostra a etapa real da conexão enquanto a aba Notch está visível. */
  async function refreshConnection(): Promise<void> {
    if (checking || view?.hidden || document.hidden) return;
    checking = true;
    const messages = {
      unavailable: "Canal da extensão indisponível. Veja se há outra instância do Tokibi aberta.",
      disabled: "Ative o Top Notch para receber o ícone.",
      unpaired: "Instale a extensão e clique em Conectar com 1 clique.",
      "pairing-open": "Sincronização aberta — clique em Conectar com 1 clique na extensão.",
      "pairing-requested": "Extensão aguardando sua autorização para conectar.",
      disconnected: "Aguardando a extensão. Abra o navegador ou clique em Sincronizar.",
      "waiting-audio": "Extensão conectada. Aguardando áudio de uma aba.",
      "waiting-favicon": "Aba com áudio recebida. Autorize a extensão a ler o favicon.",
      "waiting-selection": "Favicon recebido. Aguardando a seleção da mídia ativa.",
      ready: "Favicon da aba enviado ao Top Notch.",
    };
    try {
      const status = await invoke<keyof typeof messages>("top_notch_browser_status");
      connection.textContent = messages[status] ?? messages.unavailable;
      const connected = status === "ready" || status === "waiting-audio"
        || status === "waiting-favicon" || status === "waiting-selection";
      const pairingNow = status === "pairing-open" || status === "pairing-requested";
      section.dataset.browserState = connected ? "ready" : pairingNow ? "pairing" : "setup";
      pill.textContent = connected ? "Conectada" : pairingNow ? "Pareando" : "Configurar";
      pairRequest.hidden = status !== "pairing-requested";
    } catch {
      connection.textContent = messages.unavailable;
      section.dataset.browserState = "setup";
      pill.textContent = "Indisponível";
      pairRequest.hidden = true;
    } finally {
      checking = false;
    }
  }

  /** Abre a janela de 90 segundos que permite parear a extensão em 1 clique sem copiar código. */
  async function openQuickSyncWindow(): Promise<void> {
    syncPair.disabled = true;
    try {
      await invoke("top_notch_browser_pair_window");
      output.value = "Sincronização pronta por 90 s. Clique em Conectar com 1 clique na extensão.";
      void refreshConnection();
    } catch (error) {
      output.value = typeof error === "string" ? error : "Não foi possível abrir a sincronização.";
    } finally {
      syncPair.disabled = false;
    }
  }

  /** Autoriza ou recusa o pedido pendente de conexão vindo da extensão. */
  async function decidePairing(approve: boolean): Promise<void> {
    allowPair.disabled = denyPair.disabled = true;
    try {
      await invoke("top_notch_browser_pair_decision", { approve });
      pairRequest.hidden = true;
      output.value = approve ? "Extensão autorizada. Sincronizando…" : "Solicitação recusada.";
      void refreshConnection();
    } catch (error) {
      output.value = typeof error === "string" ? error : "Não foi possível responder ao pedido.";
    } finally {
      allowPair.disabled = denyPair.disabled = false;
    }
  }

  /** Abre somente a página escolhida pelo Core e apresenta os passos do navegador detectado. */
  async function openBrowserSetup(): Promise<void> {
    install.disabled = true;
    output.value = "";
    try {
      const setup = await invoke<BrowserSetup>("top_notch_browser_setup");
      installTitle.textContent = setup.browser ? `Instalação no ${setup.browser}` : "Instalação manual";
      if (setup.mode === "firefox") {
        installHelp.textContent = `${setup.opened ? "" : `Abra ${setup.page} no navegador. `}Em Este Firefox, escolha Carregar extensão temporária e selecione o manifesto abaixo. A instalação dura até fechar o navegador.`;
      } else if (setup.mode === "chromium") {
        installHelp.textContent = `${setup.opened ? "" : `Abra ${setup.page} no navegador. `}Ative o Modo do desenvolvedor, clique em Carregar sem compactação e selecione a pasta abaixo.`;
      } else {
        installHelp.textContent = "O navegador padrão não foi reconhecido. Abra o gerenciador de extensões do seu navegador e carregue a pasta abaixo, se houver suporte.";
      }
      loadPath.value = setup.loadPath;
      guide.hidden = false;
    } catch (error) {
      output.value = typeof error === "string" ? error : "Não foi possível preparar a instalação da extensão.";
    } finally {
      install.disabled = false;
    }
  }

  /** Copia a pasta ou o manifesto que o seletor nativo do navegador deve carregar. */
  async function copyInstallPath(): Promise<void> {
    try {
      await navigator.clipboard.writeText(loadPath.value);
      output.value = "Caminho copiado.";
    } catch {
      loadPath.focus();
      loadPath.select();
      output.value = "Caminho selecionado. Use Ctrl+C para copiar.";
    }
  }

  /**
   * Copia o código e só o exibe se a área de transferência não estiver disponível.
   * @param replace Indica se o usuário pediu para revogar o pareamento anterior.
   */
  async function requestCode(replace: boolean): Promise<void> {
    show.disabled = rotate.disabled = true;
    output.value = "";
    try {
      const code = await invoke<string>("top_notch_browser_pair", { rotate: replace });
      try {
        await navigator.clipboard.writeText(code);
        field.value = "";
        label.hidden = true;
        output.value = replace ? "Novo código copiado. Pareie novamente a extensão."
          : "Código copiado. Cole na extensão Tokibi Desktop · Mídia.";
      } catch {
        if (!pairing.hidden) {
          field.value = code;
          label.hidden = false;
          field.focus();
          field.select();
          output.value = "Código selecionado. Use Ctrl+C para copiar.";
        }
      }
    } catch (error) {
      output.value = typeof error === "string" ? error : "Não foi possível iniciar o pareamento.";
    } finally {
      show.disabled = rotate.disabled = false;
      void refreshConnection();
    }
  }

  install.addEventListener("click", () => void openBrowserSetup());
  guideClose.addEventListener("click", () => {
    guide.hidden = true;
    install.focus();
  });
  copyPath.addEventListener("click", () => void copyInstallPath());
  pairingToggle.addEventListener("click", () => {
    pairing.hidden = !pairing.hidden;
    pairingToggle.setAttribute("aria-expanded", String(!pairing.hidden));
    if (pairing.hidden) {
      field.value = "";
      label.hidden = true;
    } else {
      void openQuickSyncWindow();
    }
  });
  syncPair.addEventListener("click", () => void openQuickSyncWindow());
  allowPair.addEventListener("click", () => void decidePairing(true));
  denyPair.addEventListener("click", () => void decidePairing(false));
  show.addEventListener("click", () => void requestCode(false));
  rotate.addEventListener("click", () => void requestCode(true));
  void listen("browser-pair-requested", () => {
    pairRequest.hidden = false;
    void refreshConnection();
  });
  void listen("browser-pair-completed", () => {
    pairRequest.hidden = true;
    output.value = "Extensão sincronizada com sucesso.";
    void refreshConnection();
  });
  window.setInterval(() => void refreshConnection(), 2_000);
  void refreshConnection();
}

