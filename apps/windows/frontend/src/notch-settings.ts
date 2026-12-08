import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { animate } from "motion";
import { isTokibiMotionReduced } from "./components/tokibi-motion";
import {
  createTaskbarCapsule,
  formatMediaSourceLabel,
  parseMediaSnapshot,
  parseMediaWave,
  type TopNotchMediaSnapshot,
} from "./notch-media";
import { mountTopNotchFrame, parseTopNotchPresentation, type TopNotchPresentation } from "./top-notch-content";
import { setupTopNotchWeather } from "./top-notch-weather";

/** Modo de abertura de uma superfície do Notch. */
export type NotchOpenMode = "click" | "hover";

/** Posicionamento do widget do Notch em relação aos ícones da barra de tarefas. */
export type NotchBottomPosition = "side" | "balanced" | "after-1" | "after-2" | "after-3" | "after-4";

/** Identificador de módulo disponível nas duas superfícies. */
export type NotchModuleId = "music" | "calendar" | "developer" | "skills" | "ritual" | "focus" | "routines";

/** Preferências persistidas para as duas superfícies do Notch. */
export interface NotchPreferences {
  topEnabled: boolean;
  topState: TopNotchPresentation;
  bottomEnabled: boolean;
  bottomMode: NotchOpenMode;
  bottomPosition: NotchBottomPosition;
  initialModule: NotchModuleId;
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

const NOTCH_MODULES = {
  music: "Música",
  calendar: "Calendário",
  developer: "Desenvolvedor",
  skills: "Skills",
  ritual: "Ritual Diário",
  focus: "Foco + Pomodoro",
  routines: "Rotinas",
} satisfies Record<NotchModuleId, string>;

export const DEFAULT_NOTCH_PREFERENCES: NotchPreferences = {
  topEnabled: true,
  topState: "auto",
  bottomEnabled: true,
  bottomMode: "click",
  bottomPosition: "side",
  initialModule: "music",
  showSteamGame: true,
};

/**
 * Normaliza preferências incompletas ou antigas lidas do armazenamento local.
 * @param raw Valor bruto recebido do armazenamento.
 * @returns Preferências validadas com os padrões do Notch como reserva.
 */
export function parseNotchPreferences(raw: unknown): NotchPreferences {
  const value = raw && typeof raw === "object" && !Array.isArray(raw)
    ? raw as Record<string, unknown>
    : {};
  const initialModule = typeof value.initialModule === "string" && Object.hasOwn(NOTCH_MODULES, value.initialModule)
    ? value.initialModule as NotchModuleId
    : DEFAULT_NOTCH_PREFERENCES.initialModule;
  const bottomPosition = typeof value.bottomPosition === "string" && NOTCH_BOTTOM_POSITIONS.has(value.bottomPosition as NotchBottomPosition)
    ? value.bottomPosition as NotchBottomPosition
    : DEFAULT_NOTCH_PREFERENCES.bottomPosition;
  return {
    topEnabled: typeof value.topEnabled === "boolean" ? value.topEnabled : DEFAULT_NOTCH_PREFERENCES.topEnabled,
    topState: parseTopNotchPresentation(value.topState) ?? (value.topMode === "click" ? "compact" : "auto"),
    bottomEnabled: typeof value.bottomEnabled === "boolean" ? value.bottomEnabled : DEFAULT_NOTCH_PREFERENCES.bottomEnabled,
    bottomMode: value.bottomMode === "hover" ? "hover" : "click",
    bottomPosition,
    initialModule,
    showSteamGame: typeof value.showSteamGame === "boolean" ? value.showSteamGame : DEFAULT_NOTCH_PREFERENCES.showSteamGame,
  };
}

/**
 * Abre a prévia aprovada em um documento isolado e vincula os ajustes da aba Notch.
 * @param preferences Preferências do app atualizadas pelo formulário.
 * @param onSave Callback que persiste as preferências e anuncia a alteração.
 */
export function setupNotchSettings(
  preferences: NotchPreferences,
  onSave: (message: string) => void,
): void {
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
  const showSteamToggle = form.querySelector<HTMLInputElement>("#notch-show-steam");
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
  }, liveHooks);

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
  }, bottomHooks);

  if (isTauri()) {
    setupTopNotchWeather(topFrame, () => previewVisible && preferences.topEnabled);
    setupTopNotchWeather(bottomFrame, () => previewVisible && preferences.bottomEnabled && bottomOpen);
  }

  // Preenche o seletor com os sete módulos permitidos pelas preferências.
  for (const [id, name] of Object.entries(NOTCH_MODULES)) {
    moduleSelect.add(new Option(name, id));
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
      && (format === "enseada" || format === "obsidiana")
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
   * Encaminha somente a visibilidade, a apresentação e o módulo às duas superfícies reais da prévia.
   * @param presentation Estado do topo a aplicar, quando explicitamente escolhido.
   * @param openBottom Indica se o painel da barra deve abrir na bancada.
   * @param module Módulo a selecionar, se informado. As outras mudanças preservam a navegação interna.
   */
  function configurePreview(presentation?: TopNotchPresentation, openBottom?: boolean, module?: NotchModuleId): void {
    const wasBottomOpen = bottomOpen;
    const previewModule = module === "developer" ? "dev" : module;
    const activeModule = preferences.initialModule === "developer" ? "dev" : preferences.initialModule;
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
        module: activeModule,
      },
      { enabled: preferences.topEnabled, presentation, module: previewModule },
    );
    updateBottomPreview(
      {
        enabled: bottomOpen,
        presentation: "open",
        module: activeModule,
      },
      { enabled: bottomOpen, presentation: "open", module: previewModule },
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
    moduleSelect.value = preferences.initialModule;
    if (showSteamToggle) showSteamToggle.checked = preferences.showSteamGame;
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
      initialModule: preferences.initialModule,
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
    if (!isTauri()) return;
    try {
      await invoke<void>("top_notch_preview_active", { active: previewVisible });
      if (previewVisible) {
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

  // Persiste somente os ajustes do formulário, mantendo a navegação interna como demonstração.
  form.addEventListener("change", (event) => {
    Object.assign(preferences, parseNotchPreferences({
      topEnabled: topEnabled.checked,
      topState: topState.value,
      bottomEnabled: bottomEnabled.checked,
      bottomMode: bottomMode.value,
      bottomPosition: bottomPosition.value,
      initialModule: moduleSelect.value,
      showSteamGame: showSteamToggle ? showSteamToggle.checked : true,
    }));
    configurePreview(
      event.target === topState || event.target === topEnabled ? preferences.topState : undefined,
      event.target === bottomEnabled ? preferences.bottomEnabled && bottomOpen : undefined,
      event.target === moduleSelect ? preferences.initialModule : undefined,
    );
    status.value = "Preferências atualizadas";
    onSave("Preferências do Notch salvas.");
    if (event.target === topState || event.target === topEnabled || event.target === moduleSelect || event.target === showSteamToggle) syncTopNotchRuntime();
  });

  // O formulário é restaurado somente após o navegador voltar aos valores padrão.
  form.addEventListener("reset", () => {
    queueMicrotask(() => {
      Object.assign(preferences, DEFAULT_NOTCH_PREFERENCES);
      bottomPinned = false;
      syncForm();
      configurePreview(preferences.topState, false, preferences.initialModule);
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
  configurePreview(preferences.topState, false, preferences.initialModule);
  syncTopNotchRuntime();
  void syncPreviewSubscription();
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

