import {
  applyGadgetsHubJson,
  controlGadgetsMedia,
  copyGadgetsWebhookToken,
  deleteGadgetsWebhookValue,
  executeGadgetsDeckCommand,
  getGadgetsHubState,
  installGadgetsAiHooks,
  installGadgetsAndroidApk,
  issueGadgetsQrPairingTicket,
  listenGadgetsHubState,
  listenGadgetsTelemetry,
  previewGadgetsAiHookInstall,
  probeGadgetsDeviceBridges,
  pushGadgetsEsp32Frame,
  pushGadgetsWebhookTest,
  refreshGadgetsAiTelemetry,
  resetGadgetsHubConfig,
  rotateGadgetsWebhookToken,
  saveGadgetsHubConfig,
  setGadgetsActivePage,
  setGadgetsAudioControl,
  setGadgetsDisplayBrightness,
  setGadgetsPowerPlan,
  setGadgetsTelemetryStreaming,
  setGadgetsWebhookLan,
  syncGadgetsAdbDevice,
  testGadgetsRule,
  testGadgetsShortcut,
  toggleGadgetsRulesPause,
  triggerGadgetsCompanionInteract,
  uninstallGadgetsAiHooks,
} from "../services/gadgets-hub.js";
import {
  getWeatherState,
  listenWeatherState,
  refreshWeather,
  searchWeatherCities,
  setWeatherPreferences,
} from "../services/weather.js";
import type {
  WeatherForecastModel,
  WeatherSnapshot,
  WeatherTemperatureUnit,
} from "../state/weather.js";
import { stableNativeErrorCode } from "../state/native-error.js";
import { createTokibiMotionController } from "./tokibi-motion.js";
import { makeInitialWeatherPickerState } from "../state/calendar-weather.js";
import {
  clampGridRect,
  findFreeGridSlot,
  GADGETS_GRID_COLS,
  GADGETS_GRID_ROWS,
  GADGETS_HUB_CONTRACT_ID,
  GADGETS_HUB_SCHEMA_VERSION,
  GADGETS_RULE_DAYS,
  GADGETS_RULE_TRIGGERS,
  GADGETS_SHORTCUT_PRESETS,
  hasWidgetCollision,
  isCellOccupied,
  makeDefaultAiConfig,
  makeDefaultConnectionConfig,
  makeDefaultDeviceBridgesStatus,
  makeDefaultDisplayConfig,
  makeDefaultPingConfig,
  makeDefaultSystemTelemetry,
  makeDefaultWeatherConfig,
  makeDefaultWebhookServerStatus,
  reorderArrayItem,
  resolveWidgetDropOnGrid,
  slugifyShortcutId,
  validateAdbPathInput,
  validatePingHostInput,
  validateSerialPortInput,
  type GadgetsCompanionMode,
  type GadgetsHubSnapshot,
  type GadgetsPageConfig,
  type GadgetsPersistedConfig,
  type GadgetsRuleActionKind,
  type GadgetsShortcutAction,
  type GadgetsTelemetryTickEvent,
  type GadgetsWidgetPlacement,
  type GridRect,
} from "../state/gadgets-hub.js";
import { GADGETS_PAGE_TEMPLATES, GADGETS_WIDGET_CATALOG } from "../state/gadgets-hub-catalog.js";
import {
  escapeHubHtml,
  GADGETS_DEMO_TRACKS,
  getWidgetSvgIcon,
  renderLivePreviewDeviceHtml,
  renderTemplateThumbnailSvg,
  syncHubCompanionSprites,
  waveBadgeClass,
  type GadgetsLivePreviewUiState,
} from "./gadgets-hub-live-preview.js";
import {
  GADGETS_RULE_PRESET_DEFS,
  renderAdvancedSectionHtml,
  renderGeneralSectionHtml,
  renderRulesSectionHtml,
  renderShortcutsSectionHtml,
  renderWebhooksSectionHtml,
  renderWidgetMapSectionHtml,
  type GadgetsSectionsRenderState,
} from "./gadgets-hub-sections.js";

/** Controlador retornado à moldura principal para alternar visibilidade e ciclo do ticker de animação. */
export interface GadgetsHubModuleController {
  /** Ativa ou suspende a superfície do módulo `Gadgets` quando o usuário navega pelas abas. */
  setActive: (active: boolean) => void;
}

type HubSectionId = "paginas" | "atalhos" | "regras" | "webhooks" | "geral" | "avancado" | "mapa";

/** Verifica se o ponteiro em coordenadas de viewport está dentro de um retângulo DOM visível.
 * @param rect Caixa delimitadora obtida via `getBoundingClientRect` (entrada).
 * @param clientX Posição horizontal do ponteiro em px (entrada).
 * @param clientY Posição vertical do ponteiro em px (entrada).
 * @returns `true` quando o retângulo possui área positiva e contém o ponto.
 */
function isPointInsideRect(rect: DOMRect | null | undefined, clientX: number, clientY: number): boolean {
  return Boolean(
    rect
    && rect.width > 0
    && rect.height > 0
    && clientX >= rect.left
    && clientX <= rect.right
    && clientY >= rect.top
    && clientY <= rect.bottom,
  );
}

/** Atualiza texto, cor e posição fixa da pílula flutuante que acompanha o arraste no Gadgets Hub.
 * @param pill Elemento flutuante `.gh-drag-pill` montado em `document.body` (entrada/saída).
 * @param clientX Posição horizontal atual do ponteiro em px (entrada).
 * @param clientY Posição vertical atual do ponteiro em px (entrada).
 * @param label Texto curto exibido ao lado do cursor (entrada).
 * @param invalid Quando `true`, aplica borda vermelha de posição bloqueada (entrada).
 */
function moveDragPill(
  pill: HTMLElement | null,
  clientX: number,
  clientY: number,
  label: string,
  invalid: boolean,
): void {
  if (!pill) return;
  pill.style.transform = `translate3d(${Math.round(clientX + 14)}px, ${Math.round(clientY + 12)}px, 0)`;
  pill.textContent = label;
  pill.className = invalid ? "gh-drag-pill is-invalid" : "gh-drag-pill";
}

/** Cria cópia profunda serializável sem depender de `structuredClone` em ambientes WebView/JSDOM restritos.
 * @param value Objeto JSON serializável de entrada.
 * @returns Cópia independente tipada.
 */
function cloneHubData<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Cria fallback mínimo apenas quando o runtime Tauri ainda está inicializando ou em testes headless sem stub. */
function makeEmptyFallbackSnapshot(): GadgetsHubSnapshot {
  const defaultConfig: GadgetsPersistedConfig = {
    schemaVersion: GADGETS_HUB_SCHEMA_VERSION,
    pages: [
      {
        id: "home",
        name: "Home",
        icon: "🏠",
        shown: true,
        idleReturn: "default",
        companionMode: "anchored",
        widgets: [
          { id: "w1", type: "clock", title: "Relógio", sub: "Tokibi PC", col: 0, row: 0, w: 6, h: 4, options: {} },
          { id: "w2", type: "media", title: "Tocando agora", sub: "Sessão Mídia", col: 6, row: 0, w: 6, h: 4, options: {} },
          { id: "w3", type: "stat", title: "CPU", sub: "Carga CPU", col: 0, row: 4, w: 3, h: 2, options: {} },
          { id: "w4", type: "stat", title: "GPU", sub: "Carga GPU", col: 3, row: 4, w: 3, h: 2, options: {} },
          { id: "w5", type: "stat", title: "RAM", sub: "RAM usada", col: 6, row: 4, w: 3, h: 2, options: {} },
          { id: "w6", type: "stat", title: "REDE", sub: "Rede", col: 9, row: 4, w: 3, h: 2, options: {} },
        ],
      },
    ],
    shortcuts: [],
    rules: [],
    general: {
      display: makeDefaultDisplayConfig(),
      companion: { characterId: "tokibi_maguinho", outfitId: "marfim_solar", reactMusic: true, reactAi: true, reactFocus: true },
      weather: makeDefaultWeatherConfig(),
      ping: makeDefaultPingConfig(),
      connection: makeDefaultConnectionConfig(),
      ai: makeDefaultAiConfig(),
      devices: [],
      webhookLanEnabled: false,
      webhookPort: 9475,
      nightEnabled: true,
      nightStart: "00:30",
      nightEnd: "07:30",
      allowProcessKillOptIn: false,
      allowPowerOptIn: false,
      allowTrackpadOptIn: false,
    },
  };
  return {
    contract: GADGETS_HUB_CONTRACT_ID,
    schemaVersion: GADGETS_HUB_SCHEMA_VERSION,
    config: defaultConfig,
    activeRuleIds: [],
    rulesPausedUntilEpoch: null,
    webhooks: [],
    notifications: [],
    maskedWebhookToken: "tkb_wh_••••local",
    vaultBackendReady: false,
    liveSignals: {
      hostLabel: "TOKIBI-PC",
      appVersion: "0.1.5",
      focusPhase: "ready",
      focusRemainingSec: 1500,
      focusIntention: "",
      ritualDone: 0,
      ritualTotal: 0,
      weatherTempC: null,
      weatherLabel: "Aguardando backend",
      weatherCity: "São Paulo",
      weatherRegion: "",
      weatherCountryCode: "BR",
      weatherCondition: "partly_cloudy",
      weatherMode: "auto",
      weatherLatitude: null,
      weatherLongitude: null,
      weatherTemperatureUnit: "celsius",
      weatherForecastModel: "auto",
      weatherHighTempC: null,
      weatherLowTempC: null,
      weatherRainProbPercent: 0,
      weatherHumidityPercent: 0,
      weatherErrorCode: null,
      weatherApparentTempC: null,
      weatherWindKmh: 0,
      weatherSunriseLabel: "",
      weatherSunsetLabel: "",
      weatherDaylightLabel: "",
      weatherHourly: [],
      weatherDaily: [],
      devCommitsToday: 0,
      devWaitingAgents: 0,
      devWorkingAgents: 0,
      companionAnim: "idle",
      companionBadge: "Pronto",
      musicPlaying: false,
      musicTitle: "Nada tocando",
      musicArtist: "",
      musicProvider: "",
    },
    system: makeDefaultSystemTelemetry(),
    webhookServer: makeDefaultWebhookServerStatus(9475),
    deviceBridges: makeDefaultDeviceBridgesStatus(),
    catalogTotalCount: GADGETS_WIDGET_CATALOG.length,
    templateTotalCount: GADGETS_PAGE_TEMPLATES.length,
    sanitizedExportJson: JSON.stringify(defaultConfig, null, 2),
  };
}

/** Inicializa o módulo Tokibi Gadgets Hub na 11ª aba da moldura principal do Desktop.
 * @param initiallyActive Indica se `#tab-gadgets` inicia selecionada (entrada).
 * @param announce Emissor acessível de mensagens curtas na janela principal (entrada).
 * @returns Controlador com `setActive(active)` mantendo ciclo limpo do ticker `115ms`.
 */
export function setupGadgetsHubModule(
  initiallyActive: boolean,
  announce: (message: string) => void,
): GadgetsHubModuleController {
  const panelEl = document.querySelector<HTMLElement>("#gadgets-module-panel");
  if (!panelEl) {
    return { setActive: () => {} };
  }
  const panel: HTMLElement = panelEl;

  let isActive = initiallyActive;
  let authoritativeSnapshot: GadgetsHubSnapshot = makeEmptyFallbackSnapshot();
  let workingSnapshot: GadgetsHubSnapshot = cloneHubData(authoritativeSnapshot);
  let dirty = false;
  let section: HubSectionId = "paginas";
  let activePageId = "home";
  let editorMode: "layout" | "preview" = "layout";
  let selectedWidgetId = "w2";
  let widgetSearch = "";
  let widgetCategory = "Todas";
  let templateModalOpen = false;
  let templateModalMode: "new" | "replace" = "new";
  let templateSearch = "";
  let templateWave = "Todos";
  let appearanceOpen = false;
  let statusText = "Pronto para editar.";
  let statusIsError = false;
  let cleanupPointerDrag: (() => void) | null = null;
  let suppressDragClickUntilMs = 0;
  let toastTimer = 0;
  let lastSyncToastSeq = 0;
  let tickerId = 0;
  let activeRangeDrag = false;
  let resizeObserver: ResizeObserver | null = null;
  let pendingPanelReveal = initiallyActive;
  let lastAnimatedSection: HubSectionId | null = null;
  let wasTemplateModalOpen = false;
  const motion = createTokibiMotionController("gadgets");

  /** Encerra qualquer sessão de arraste por Pointer Events ativa e remove ouvintes globais/pílula flutuante. */
  function cancelActivePointerDrag(): void {
    const fn = cleanupPointerDrag;
    cleanupPointerDrag = null;
    if (fn) fn();
  }

  /** Inicia uma sessão unificada de arraste por `PointerEvent` no desktop Windows/WebView2 sem depender de HTML5 DnD.
   * @param downEvent Evento `pointerdown` que iniciou a interação (entrada).
   * @param opts Callbacks e metadados da sessão de arraste, movimento, soltura e cancelamento (entrada).
   */
  function startPointerDragSession(
    downEvent: PointerEvent,
    opts: {
      /** Inicia imediatamente no `pointerdown` (redimensionamento) ou só após `5px` de deslocamento (arraste). */
      immediate?: boolean;
      /** Rótulo inicial exibido na pílula flutuante junto ao cursor (entrada). */
      pillLabel?: string;
      /** Executado uma vez quando o arraste ultrapassa o limiar de início (entrada). */
      onStart?: (ev: PointerEvent, pill: HTMLElement | null) => void;
      /** Executado em cada `pointermove` após o início do arraste (entrada). */
      onMove: (ev: PointerEvent, pill: HTMLElement | null) => void;
      /** Executado quando o ponteiro é solto após iniciar o arraste (entrada). */
      onDrop: (ev: PointerEvent) => void;
      /** Executado para limpar marcações visuais no DOM ao encerrar ou cancelar (entrada). */
      onCleanup?: () => void;
    },
  ): void {
    if (downEvent.button !== undefined && downEvent.button !== 0) return;
    cancelActivePointerDrag();

    const startX = downEvent.clientX;
    const startY = downEvent.clientY;
    let dragStarted = Boolean(opts.immediate);
    let pill: HTMLElement | null = null;
    let finished = false;

    const mountDragPill = (ev: PointerEvent) => {
      if (!opts.pillLabel || pill) return;
      pill = document.createElement("div");
      pill.className = "gh-drag-pill";
      moveDragPill(pill, ev.clientX, ev.clientY, opts.pillLabel, false);
      document.body.appendChild(pill);
    };

    const cleanup = () => {
      if (finished) return;
      finished = true;
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
      window.removeEventListener("keydown", onEscapeKey);
      pill?.remove();
      pill = null;
      opts.onCleanup?.();
      if (cleanupPointerDrag === cleanup) {
        cleanupPointerDrag = null;
      }
    };

    const onPointerMove = (ev: PointerEvent) => {
      if (!dragStarted) {
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 5) return;
        dragStarted = true;
        mountDragPill(ev);
        opts.onStart?.(ev, pill);
      }
      opts.onMove(ev, pill);
    };

    const onPointerUp = (ev: PointerEvent) => {
      const committed = dragStarted;
      if (committed) {
        suppressDragClickUntilMs = Date.now() + 260;
      }
      cleanup();
      if (committed) {
        opts.onDrop(ev);
      }
    };

    const onPointerCancel = () => {
      cleanup();
    };

    const onEscapeKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") cleanup();
    };

    cleanupPointerDrag = cleanup;
    if (dragStarted) {
      mountDragPill(downEvent);
      opts.onStart?.(downEvent, pill);
    }
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
    window.addEventListener("keydown", onEscapeKey);
  }

  /** Inicia arraste de reordenação por ponteiro para listas verticais (Páginas) ou grade de botões (Atalhos).
   * @param downEvent Evento `pointerdown` no item arrastado (entrada).
   * @param opts Lista mutável, seletor CSS dos irmãos, orientação e callback ao concluir troca (entrada).
   */
  function startReorderPointerDrag<T extends { id: string }>(
    downEvent: PointerEvent,
    opts: {
      items: T[];
      itemId: string;
      selector: string;
      datasetKey: "ghPage" | "ghScPick";
      axis: "vertical" | "grid";
      pillLabel: string;
      onCommit: (fromIdx: number, toIdx: number, movedItem: T) => void;
    },
  ): void {
    const fromIdx = opts.items.findIndex((item) => item.id === opts.itemId);
    if (fromIdx < 0 || opts.items.length < 2) return;

    const allEls = Array.from(panel.querySelectorAll<HTMLElement>(opts.selector));
    const sourceEl = allEls.find((el) => el.dataset[opts.datasetKey] === opts.itemId) ?? null;
    let targetEl: HTMLElement | null = null;
    let position: "before" | "after" = "before";
    let pendingToIdx = fromIdx;

    const clearMarkers = () => {
      sourceEl?.classList.remove("is-dragging");
      allEls.forEach((el) => el.classList.remove("is-drop-before", "is-drop-after"));
    };

    // Avalia cada elemento candidato usando distância ao ponto do ponteiro e retorna o alvo mais próximo.
    const resolveTarget = (clientX: number, clientY: number) => {
      let bestEl: HTMLElement | null = null;
      let bestDist = Number.POSITIVE_INFINITY;
      for (const el of allEls) {
        const box = el.getBoundingClientRect();
        if (box.width <= 0 || box.height <= 0) continue;
        const hitX = clientX >= box.left - 8 && clientX <= box.right + 8;
        const hitY = clientY >= box.top - 8 && clientY <= box.bottom + 8;
        if (hitX && hitY) {
          bestEl = el;
          break;
        }
        const cx = box.left + box.width / 2;
        const cy = box.top + box.height / 2;
        const dist = opts.axis === "vertical" ? Math.abs(clientY - cy) : Math.hypot(clientX - cx, clientY - cy);
        if (dist < bestDist) {
          bestDist = dist;
          bestEl = el;
        }
      }
      if (!bestEl) {
        return { el: null as HTMLElement | null, pos: "before" as const, toIdx: fromIdx };
      }
      const box = bestEl.getBoundingClientRect();
      const pos: "before" | "after" = opts.axis === "vertical"
        ? (clientY < box.top + box.height / 2 ? "before" : "after")
        : (clientX < box.left + box.width / 2 ? "before" : "after");
      const hoverId = bestEl.dataset[opts.datasetKey] || "";
      const hoverIdx = opts.items.findIndex((item) => item.id === hoverId);
      if (hoverIdx < 0) {
        return { el: null as HTMLElement | null, pos, toIdx: fromIdx };
      }
      const rawInsert = pos === "before" ? hoverIdx : hoverIdx + 1;
      const toIdx = fromIdx < rawInsert ? rawInsert - 1 : rawInsert;
      return { el: bestEl, pos, toIdx };
    };

    startPointerDragSession(downEvent, {
      pillLabel: opts.pillLabel,
      onStart: () => {
        sourceEl?.classList.add("is-dragging");
      },
      onMove: (ev, pill) => {
        allEls.forEach((el) => el.classList.remove("is-drop-before", "is-drop-after"));
        const resolved = resolveTarget(ev.clientX, ev.clientY);
        targetEl = resolved.el;
        position = resolved.pos;
        pendingToIdx = resolved.toIdx;
        if (targetEl && pendingToIdx !== fromIdx) {
          targetEl.classList.add(position === "before" ? "is-drop-before" : "is-drop-after");
          moveDragPill(pill, ev.clientX, ev.clientY, `${opts.pillLabel} → #${pendingToIdx + 1}`, false);
        } else {
          moveDragPill(pill, ev.clientX, ev.clientY, opts.pillLabel, false);
        }
      },
      onDrop: () => {
        const moved = opts.items[fromIdx];
        if (moved && reorderArrayItem(opts.items, fromIdx, pendingToIdx)) {
          opts.onCommit(fromIdx, pendingToIdx, moved);
        }
      },
      onCleanup: clearMarkers,
    });
  }

  const sectionsUi: GadgetsSectionsRenderState = {
    selectedShortcutId: "terminal",
    generalCategory: "all",
    weatherQuery: "",
    weatherResults: [],
    weatherSearchStatus: "",
    mapSearch: "",
    mapWaveFilter: "Todas",
    mapCategoryFilter: "Todas",
    advancedJsonErr: "",
    qrTicket: null,
    qrMode: "android",
    tick: 0,
    aiHookPreview: null,
    aiHookBusyProvider: "",
    aiHookFeedback: "",
    aiHookFeedbackIsError: false,
  };

  const previewUi: GadgetsLivePreviewUiState = {
    device: "android",
    overviewOpen: false,
    rotationPaused: false,
    procSort: "ram",
    companionBurstUntilMs: 0,
    toastText: "",
    tick: 0,
    media: { overrideActive: false, playing: false, trackIdx: 0, posSec: 42, volume: 100, muted: false },
    weatherPicker: makeInitialWeatherPickerState(),
  };

  /** Mantém os IDs selecionados válidos sempre que páginas ou widgets mudam. */
  function reconcileSelection(): void {
    const pages = workingSnapshot.config.pages;
    if (!pages.some((p) => p.id === activePageId)) {
      activePageId = pages[0]?.id ?? "";
    }
    const page = pages.find((p) => p.id === activePageId);
    if (page && !page.widgets.some((w) => w.id === selectedWidgetId)) {
      selectedWidgetId = page.widgets[0]?.id ?? "";
    }
    const shortcuts = workingSnapshot.config.shortcuts;
    if (shortcuts.length && !shortcuts.some((s) => s.id === sectionsUi.selectedShortcutId)) {
      sectionsUi.selectedShortcutId = shortcuts[0].id;
    }
  }

  function setStatus(text: string, isError = false): void {
    statusText = text;
    statusIsError = isError;
    const msgEl = panel.querySelector<HTMLElement>("#gh-status-msg");
    if (msgEl) {
      msgEl.textContent = dirty ? `${text} (alterações pendentes)` : text;
      msgEl.style.color = isError ? "#e84a58" : "#2ee0b6";
    }
  }

  function showPreviewToast(text: string): void {
    previewUi.toastText = text;
    const toast = panel.querySelector<HTMLElement>("#gh-lp-toast");
    if (toast) {
      toast.textContent = text;
      toast.hidden = false;
    }
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      previewUi.toastText = "";
      const cur = panel.querySelector<HTMLElement>("#gh-lp-toast");
      if (cur) cur.hidden = true;
    }, 1900);
  }

  function syncPreviewScale(): void {
    const screen = panel.querySelector<HTMLElement>("#gh-lp-screen");
    const viewport = panel.querySelector<HTMLElement>("#gh-lp-viewport");
    if (!screen || !viewport) return;
    const cw = screen.clientWidth;
    const ratio = cw > 0 ? Math.max(0.32, Math.min(1.15, cw / 780)) : 1;
    viewport.style.transform = `scale(${ratio.toFixed(4)})`;
  }

  function applyAuthoritativeSnapshot(nextSnap: GadgetsHubSnapshot, preserveDraftIfDirty = false): void {
    const prevRemotePage = authoritativeSnapshot.webhookServer?.activePageId;
    authoritativeSnapshot = nextSnap;
    if (!preserveDraftIfDirty || !dirty) {
      workingSnapshot = cloneHubData(nextSnap);
      dirty = false;
    } else {
      workingSnapshot = {
        ...workingSnapshot,
        activeRuleIds: nextSnap.activeRuleIds,
        rulesPausedUntilEpoch: nextSnap.rulesPausedUntilEpoch,
        webhooks: nextSnap.webhooks,
        notifications: nextSnap.notifications,
        maskedWebhookToken: nextSnap.maskedWebhookToken,
        vaultBackendReady: nextSnap.vaultBackendReady,
        liveSignals: nextSnap.liveSignals,
        system: nextSnap.system,
        webhookServer: nextSnap.webhookServer,
        deviceBridges: nextSnap.deviceBridges,
        sanitizedExportJson: nextSnap.sanitizedExportJson,
      };
    }
    const nextRemotePage = nextSnap.webhookServer?.activePageId;
    if (
      nextRemotePage
      && nextRemotePage !== prevRemotePage
      && workingSnapshot.config.pages.some((p) => p.id === nextRemotePage)
    ) {
      activePageId = nextRemotePage;
    }
    previewUi.rotationPaused = Boolean(
      nextSnap.rulesPausedUntilEpoch && nextSnap.rulesPausedUntilEpoch * 1000 > Date.now(),
    );
    const remoteBurstMs = Number(nextSnap.liveSignals?.companionBurstUntilEpochMs || 0);
    if (remoteBurstMs > previewUi.companionBurstUntilMs) {
      previewUi.companionBurstUntilMs = remoteBurstMs;
    }
    const remoteToastSeq = Number(nextSnap.liveSignals?.syncToastSeq || 0);
    if (remoteToastSeq > lastSyncToastSeq) {
      lastSyncToastSeq = remoteToastSeq;
      if (nextSnap.liveSignals?.syncToastText) {
        showPreviewToast(nextSnap.liveSignals.syncToastText);
      }
    }
    if (!cleanupPointerDrag) {
      reconcileSelection();
      renderModule();
    }
  }

  async function refreshFromBackend(): Promise<void> {
    try {
      const snap = await getGadgetsHubState();
      applyAuthoritativeSnapshot(snap, true);
      setStatus("Sincronizado com o motor Rust.", false);
    } catch (err) {
      const code = stableNativeErrorCode(err);
      setStatus(`Usando rascunho local (${code}).`, false);
    }
  }

  async function persistCurrentConfig(): Promise<void> {
    try {
      const saved = await saveGadgetsHubConfig(workingSnapshot.config);
      dirty = false;
      applyAuthoritativeSnapshot(saved, false);
      setStatus("Configuração validada e salva em hub-config-v1.json.", false);
      announce("Configuração do Tokibi Gadgets Hub salva localmente.");
    } catch (err) {
      const code = stableNativeErrorCode(err);
      setStatus(`Falha ao salvar configuração (${code}).`, true);
    }
  }

  function findCatalogSpec(widgetType: string): { w: number; h: number; minW: number; minH: number; name: string } {
    const def = GADGETS_WIDGET_CATALOG.find((x) => x.type === widgetType);
    if (!def) return { w: 3, h: 2, minW: 1, minH: 1, name: widgetType };
    return {
      w: Math.max(1, Math.min(GADGETS_GRID_COLS, def.w || 3)),
      h: Math.max(1, Math.min(GADGETS_GRID_ROWS, def.h || 2)),
      minW: Math.max(1, Math.min(GADGETS_GRID_COLS, def.minW || 1)),
      minH: Math.max(1, Math.min(GADGETS_GRID_ROWS, def.minH || 1)),
      name: def.name,
    };
  }

  function applyWidgetGeometry(
    page: GadgetsPageConfig,
    widget: GadgetsWidgetPlacement,
    nextRect: { col: number; row: number; w: number; h: number },
    okMsg: string,
  ): boolean {
    const spec = findCatalogSpec(widget.type);
    const clamped = clampGridRect(nextRect, 1, 1);
    if (hasWidgetCollision(page, clamped, widget.id)) {
      setStatus("Os widgets não podem se sobrepor.", true);
      return false;
    }
    widget.col = clamped.col;
    widget.row = clamped.row;
    widget.w = clamped.w;
    widget.h = clamped.h;
    dirty = true;
    const minNote = clamped.w < spec.minW || clamped.h < spec.minH ? ` (abaixo do recomendado ${spec.minW}×${spec.minH})` : "";
    setStatus(`${okMsg}${minNote}`, false);
    return true;
  }

  function insertCatalogWidget(page: GadgetsPageConfig, widgetType: string, dropCell: { col: number; row: number } | null): boolean {
    const spec = findCatalogSpec(widgetType);
    let rect: { col: number; row: number; w: number; h: number } | null = null;
    if (dropCell) {
      if (isCellOccupied(page, dropCell.col, dropCell.row)) {
        setStatus("Os widgets não podem se sobrepor.", true);
        return false;
      }
      const pref = clampGridRect({ col: dropCell.col, row: dropCell.row, w: spec.w, h: spec.h }, spec.minW, spec.minH);
      if (!hasWidgetCollision(page, pref, null)) {
        rect = pref;
      } else {
        const fb = clampGridRect({ col: dropCell.col, row: dropCell.row, w: 1, h: 1 }, 1, 1);
        rect = !hasWidgetCollision(page, fb, null) ? fb : findFreeGridSlot(page, spec.w, spec.h);
      }
    } else {
      rect = findFreeGridSlot(page, spec.w, spec.h);
    }

    if (!rect) {
      setStatus("Grade 12×6 cheia ou célula ocupada: remova um widget antes.", true);
      return false;
    }

    const nid = `w_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    page.widgets.push({
      id: nid,
      type: widgetType,
      title: spec.name,
      sub: dropCell ? "Arraste 12×6" : "+ Add",
      col: rect.col,
      row: rect.row,
      w: rect.w,
      h: rect.h,
      options: {},
    });
    selectedWidgetId = nid;
    dirty = true;
    setStatus(`Widget "${spec.name}" inserido em (${rect.col}, ${rect.row}) · ${rect.w}×${rect.h}.`, false);
    return true;
  }

  function applyPageTemplate(templateId: string): void {
    const tpl = GADGETS_PAGE_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    const widgets: GadgetsWidgetPlacement[] = tpl.widgets.map((tw, idx) => {
      const options: Record<string, string> = {};
      for (const [k, v] of Object.entries(tw.options || {})) {
        options[k] = typeof v === "string" ? v : JSON.stringify(v);
      }
      return {
        id: `t_${templateId}_${Date.now()}_${idx}`,
        type: tw.type,
        title: tw.title,
        sub: tw.sub,
        col: tw.x,
        row: tw.y,
        w: tw.w,
        h: tw.h,
        options,
      };
    });

    if (templateModalMode === "replace") {
      const page = workingSnapshot.config.pages.find((p) => p.id === activePageId);
      if (page) {
        page.widgets = widgets;
        selectedWidgetId = widgets[0]?.id ?? "";
        dirty = true;
        setStatus(`Página "${page.name}" atualizada com modelo "${tpl.title}".`, false);
      }
    } else {
      const newId = `page_${tpl.id}_${Date.now()}`;
      workingSnapshot.config.pages.push({
        id: newId,
        name: tpl.id === "blank" ? `Página ${workingSnapshot.config.pages.length + 1}` : tpl.title,
        icon: tpl.icon || "◻",
        shown: true,
        idleReturn: "default",
        companionMode: tpl.id === "home" ? "anchored" : tpl.id === "focus" ? "corner" : "hidden",
        widgets,
      });
      activePageId = newId;
      selectedWidgetId = widgets[0]?.id ?? "";
      dirty = true;
      setStatus(`Página criada a partir do modelo "${tpl.title}".`, false);
    }
    templateModalOpen = false;
    renderModule();
  }

  function renderPagesSectionHtml(): string {
    const pages = workingSnapshot.config.pages;
    const page = pages.find((p) => p.id === activePageId) ?? pages[0];
    const pageIdx = pages.findIndex((p) => p.id === page.id);
    const selWidget = page.widgets.find((w) => w.id === selectedWidgetId) ?? page.widgets[0] ?? null;
    const selDef = selWidget ? GADGETS_WIDGET_CATALOG.find((x) => x.type === selWidget.type) : null;
    const isHomePage = workingSnapshot.config.general.display.homePage === page.id;

    const query = widgetSearch.trim().toLowerCase();
    const catCounts: Record<string, number> = { Todas: GADGETS_WIDGET_CATALOG.length };
    // Contabiliza itens por categoria do catálogo para chips de filtro sem duplicar lógica.
    for (let i = 0; i < GADGETS_WIDGET_CATALOG.length; i += 1) {
      const c = GADGETS_WIDGET_CATALOG[i].cat;
      catCounts[c] = (catCounts[c] || 0) + 1;
    }
    const categories = ["Todas", "Tempo", "Pessoal", "Clima & Céu", "Computador", "Web & Dados", "IA & Código", "Layout", "Control Deck"];
    const filteredCatalog = GADGETS_WIDGET_CATALOG.filter((item) => {
      const catOk = widgetCategory === "Todas" || item.cat === widgetCategory;
      const qOk = !query || `${item.cat} ${item.name} ${item.desc} ${item.type}`.toLowerCase().includes(query);
      return catOk && qOk;
    });

    const guideCells: string[] = [];
    // Desenha células pontilhadas apenas nas coordenadas livres da grade 12×6.
    for (let r = 0; r < GADGETS_GRID_ROWS; r += 1) {
      for (let c = 0; c < GADGETS_GRID_COLS; c += 1) {
        if (!isCellOccupied(page, c, r)) {
          guideCells.push(`<span class="gh-cell-guide" style="grid-column:${c + 1}; grid-row:${r + 1};"></span>`);
        }
      }
    }

    return `
      <div class="gh-pages-split">
        <div class="gh-card">
          <strong style="font-size:13px;">Páginas (grade 12×6)</strong>
          <div style="display:grid; gap:5px;">
            ${pages.map((p, i) => `
              <button type="button" class="gh-page-item ${p.shown === false ? "is-hidden-pg" : ""}" data-gh-page="${escapeHubHtml(p.id)}" aria-pressed="${p.id === page.id}">
                <span style="display:flex; align-items:center; gap:7px; min-width:0;">
                  <small style="color:var(--gh-dim); font-size:11px; width:12px;">${i + 1}</small>
                  <span>${escapeHubHtml(p.icon || "◻")}</span>
                  <span class="gh-pg-lbl" style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHubHtml(p.name)}</span>
                </span>
                <span style="color:${p.id === page.id ? "var(--gh-mint)" : "var(--gh-dim)"}; font-size:11px;">${p.widgets.length}</span>
              </button>
            `).join("")}
          </div>
          <button type="button" class="gh-btn" id="gh-btn-new-page">+ Nova página</button>
          <button type="button" class="gh-btn is-sm" id="gh-btn-go-adv">Exportar / Importar JSON</button>
        </div>

        <div style="display:grid; gap:12px; min-width:0;">
          <div class="gh-card">
            <div class="gh-pg-head-top">
              <div class="gh-pg-head-id">
                <span style="width:32px; height:32px; border-radius:8px; background:var(--gh-bg-deep); border:1px solid var(--gh-border); display:grid; place-items:center; font-size:15px;">${escapeHubHtml(page.icon || "◻")}</span>
                <input type="text" class="gh-input" id="gh-inp-page-name" value="${escapeHubHtml(page.name)}" style="max-width:230px;" aria-label="Nome da página" />
                <button type="button" class="gh-btn is-sm ${isHomePage ? "is-mint" : ""}" id="gh-btn-make-home" aria-pressed="${isHomePage}">${isHomePage ? "★ Página inicial" : "Definir inicial"}</button>
              </div>
              <div class="gh-controls-row">
                <button type="button" class="gh-btn is-sm" id="gh-btn-toggle-shown" aria-pressed="${page.shown}">${page.shown ? "● Exibida" : "○ Oculta"}</button>
                <button type="button" class="gh-btn is-sm" id="gh-btn-page-up" ${pageIdx <= 0 ? "disabled" : ""}>↑</button>
                <button type="button" class="gh-btn is-sm" id="gh-btn-page-down" ${pageIdx >= pages.length - 1 ? "disabled" : ""}>↓</button>
                <button type="button" class="gh-btn is-sm is-red" id="gh-btn-del-page" ${pages.length <= 1 ? "disabled" : ""}>Excluir</button>
              </div>
            </div>

            <div class="gh-pg-head-toolbar">
              <div class="gh-controls-row">
                <button type="button" class="gh-btn is-sm" id="gh-btn-replace-tpl">Substituir modelo...</button>
                <button type="button" class="gh-btn is-sm" id="gh-btn-dup-page">Duplicar</button>
                <button type="button" class="gh-btn is-sm" id="gh-btn-clear-page">Limpar</button>
              </div>
              <div class="gh-pg-head-prefs">
                <span class="gh-sc-hint">Retorno:</span>
                <select class="gh-input" id="gh-sel-idle-ret" style="width:auto; padding:4px 8px; font-size:11px;">
                  <option value="default" ${page.idleReturn === "default" ? "selected" : ""}>padrão (${workingSnapshot.config.general.display.idleReturnSec}s)</option>
                  <option value="30" ${page.idleReturn === "30" ? "selected" : ""}>30 s</option>
                  <option value="180" ${page.idleReturn === "180" ? "selected" : ""}>3 min</option>
                  <option value="never" ${page.idleReturn === "never" ? "selected" : ""}>nunca voltar</option>
                </select>
                <span class="gh-sc-hint">Companion:</span>
                <select class="gh-input" id="gh-sel-page-companion" style="width:auto; padding:4px 8px; font-size:11px;">
                  <option value="anchored" ${page.companionMode === "anchored" ? "selected" : ""}>Ancorado 1:1</option>
                  <option value="corner" ${page.companionMode === "corner" ? "selected" : ""}>Flutuante canto</option>
                  <option value="hidden" ${page.companionMode === "hidden" ? "selected" : ""}>Oculto</option>
                </select>
                <button type="button" class="gh-btn is-sm" id="gh-btn-appearance" aria-expanded="${appearanceOpen}">▸ Aparência</button>
              </div>
            </div>

            ${appearanceOpen ? `
              <div class="gh-row-pill">
                <span>Raio dos cantos (${workingSnapshot.config.general.display.cornerRadius}px) · OLED Sólido</span>
                <input type="range" min="0" max="24" value="${workingSnapshot.config.general.display.cornerRadius}" id="gh-rng-radius" />
              </div>
            ` : ""}

            <div class="gh-pg-mode-bar">
              <div class="gh-seg-group">
                <button type="button" class="gh-seg-btn" id="gh-btn-mode-layout" aria-pressed="${editorMode === "layout"}">Disposição 12×6</button>
                <button type="button" class="gh-seg-btn" id="gh-btn-mode-preview" aria-pressed="${editorMode === "preview"}">Pré-visualização</button>
              </div>
              ${editorMode === "preview" ? `
                <div class="gh-controls-row">
                  <button type="button" class="gh-btn is-sm" id="gh-btn-lp-media-tog">${previewUi.media.overrideActive && previewUi.media.playing ? "Mídia: Simulação ativa" : "Mídia: Telemetria real (SMTC)"}</button>
                  <div class="gh-seg-group">
                    <button type="button" class="gh-seg-btn" id="gh-btn-dev-android" aria-pressed="${previewUi.device === "android"}">Celular 780×360</button>
                    <button type="button" class="gh-seg-btn" id="gh-btn-dev-esp32" aria-pressed="${previewUi.device === "esp32"}">ESP32-S3 (480×320)</button>
                  </div>
                </div>
              ` : `<span class="gh-sc-hint">Arraste widgets do catálogo ou na grade 12×6 (troca automática), redimensione na alça ou reordene páginas à esquerda</span>`}
            </div>

            ${editorMode === "layout" ? `
              <div class="gh-grid-12x6" id="gh-grid-12x6" style="border-radius:${workingSnapshot.config.general.display.cornerRadius}px;">
                ${guideCells.join("")}
                <div id="gh-drop-ghost" class="gh-drop-ghost" hidden></div>
                ${page.widgets.map((w) => `
                  <div role="button" tabindex="0" class="gh-widget-tile ${selWidget?.id === w.id ? "is-selected" : ""}" data-gh-wid="${escapeHubHtml(w.id)}" style="grid-column:${w.col + 1} / span ${w.w}; grid-row:${w.row + 1} / span ${w.h};">
                    <span class="gh-tile-ico" aria-hidden="true">${getWidgetSvgIcon(w.type)}</span>
                    <div style="min-width:0; max-width:100%;"><strong style="font-size:12px;">${escapeHubHtml(w.title)}</strong><br><small style="color:var(--gh-dim); font-size:10.5px;">${escapeHubHtml(w.sub)} (${w.w}×${w.h})</small></div>
                    <span class="gh-resize-handle" data-gh-resize="${escapeHubHtml(w.id)}" title="Redimensionar"></span>
                  </div>
                `).join("")}
              </div>
            ` : `<div id="gh-lp-preview-host">${renderLivePreviewDeviceHtml(workingSnapshot, page, previewUi)}</div>`}
          </div>

          <div class="gh-footer-split">
            <div class="gh-card">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                <strong>Widget selecionado · ${selWidget ? escapeHubHtml(selWidget.title) : "Nenhum"}</strong>
                ${selDef ? `<span class="gh-wave-pill ${waveBadgeClass(selDef.wave)}">${escapeHubHtml(selDef.wave)}</span>` : ""}
              </div>
              ${selWidget ? `
                <span class="gh-sc-hint">${escapeHubHtml(selDef ? selDef.desc : selWidget.sub)}</span>
                <div style="display:grid; grid-template-columns:repeat(4, 1fr); gap:8px;">
                  <label class="gh-sc-hint">Coluna<input type="number" class="gh-input" id="gh-inp-w-col" min="0" max="11" value="${selWidget.col}" /></label>
                  <label class="gh-sc-hint">Linha<input type="number" class="gh-input" id="gh-inp-w-row" min="0" max="5" value="${selWidget.row}" /></label>
                  <label class="gh-sc-hint">Largura<input type="number" class="gh-input" id="gh-inp-w-w" min="1" max="12" value="${selWidget.w}" /></label>
                  <label class="gh-sc-hint">Altura<input type="number" class="gh-input" id="gh-inp-w-h" min="1" max="6" value="${selWidget.h}" /></label>
                </div>
                <div class="gh-controls-row">
                  <button type="button" class="gh-btn is-sm" id="gh-btn-dup-widget">Duplicar widget</button>
                  <button type="button" class="gh-btn is-sm is-red" id="gh-btn-rem-widget">Remover</button>
                </div>
              ` : `<span class="gh-sc-hint">Selecione um bloco na grade ou clique em <code>+ Add</code> ao lado.</span>`}
            </div>

            <div class="gh-card">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                <strong>Adicionar widget <small style="color:var(--gh-mint);">(${filteredCatalog.length}/${GADGETS_WIDGET_CATALOG.length})</small></strong>
                <input type="text" class="gh-input" id="gh-inp-w-search" value="${escapeHubHtml(widgetSearch)}" placeholder="Buscar entre ${GADGETS_WIDGET_CATALOG.length}..." style="max-width:210px;" />
              </div>
              <div class="gh-cat-chips">
                ${categories.map((c) => `<button type="button" class="gh-cat-chip" data-gh-wcat="${escapeHubHtml(c)}" aria-pressed="${widgetCategory === c}">${escapeHubHtml(c)} (${catCounts[c] || 0})</button>`).join("")}
              </div>
              <div style="display:grid; gap:6px; max-height:270px; overflow-y:auto; padding-right:3px;">
                ${filteredCatalog.map((item) => `
                  <div class="gh-row-pill gh-catalog-draggable" data-gh-catalog-type="${escapeHubHtml(item.type)}">
                    <div style="min-width:0; flex:1;">
                      <strong>${escapeHubHtml(item.name)}</strong> <small style="color:var(--gh-dim);">${item.w}×${item.h}</small><br>
                      <small style="color:var(--gh-dim);">${escapeHubHtml(item.desc)}</small>
                    </div>
                    <button type="button" class="gh-btn is-sm" data-gh-addw="${escapeHubHtml(item.type)}">+ Add</button>
                  </div>
                `).join("")}
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderTemplateModalHtml(): string {
    if (!templateModalOpen) return "";
    const waves = ["Todos", "Onda 1 · Base Tokibi", "Onda 2 · Telemetria / Deck", "Onda 2/3 · Avaliar integrações"];
    const q = templateSearch.trim().toLowerCase();
    const filtered = GADGETS_PAGE_TEMPLATES.filter((t) => {
      const wOk = templateWave === "Todos" || t.wave === templateWave || t.id === "blank";
      const qOk = !q || `${t.title} ${t.desc} ${t.id}`.toLowerCase().includes(q);
      return wOk && qOk;
    });
    return `
      <div class="gh-modal-backdrop" id="gh-template-modal" role="dialog" aria-modal="true" aria-labelledby="gh-tpl-title">
        <div class="gh-modal-panel">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
            <div>
              <strong id="gh-tpl-title" style="font-size:15.5px;">${templateModalMode === "replace" ? "Substituir página por modelo (31 layouts)" : "Nova página · Modelos pré-prontos (31 layouts)"}</strong>
              <div class="gh-sc-hint">Escolha começar em branco ou a partir de uma matriz 12×6 sem colisões.</div>
            </div>
            <button type="button" class="gh-btn" id="gh-btn-close-tpl">Fechar (Esc)</button>
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
            <div class="gh-cat-chips">${waves.map((w) => `<button type="button" class="gh-cat-chip" data-gh-tpl-wave="${escapeHubHtml(w)}" aria-pressed="${templateWave === w}">${escapeHubHtml(w)}</button>`).join("")}</div>
            <input type="text" class="gh-input" id="gh-inp-tpl-search" value="${escapeHubHtml(templateSearch)}" placeholder="Filtrar modelos..." style="max-width:280px;" />
          </div>
          <div class="gh-tpl-grid">
            ${filtered.map((t) => `
              <button type="button" class="gh-tpl-card" data-gh-tpl-pick="${escapeHubHtml(t.id)}">
                ${renderTemplateThumbnailSvg(t)}
                <div style="display:flex; justify-content:space-between; align-items:center;">
                  <strong style="font-size:12.5px;">${escapeHubHtml(t.title)}</strong>
                  <span class="gh-wave-pill ${waveBadgeClass(t.wave)}">${t.widgets.length}w</span>
                </div>
                <span class="gh-sc-hint">${escapeHubHtml(t.desc)}</span>
              </button>
            `).join("")}
          </div>
        </div>
      </div>
    `;
  }

  function renderSectionBody(): string {
    if (section === "paginas") return renderPagesSectionHtml();
    if (section === "atalhos") return renderShortcutsSectionHtml(workingSnapshot, sectionsUi);
    if (section === "regras") return renderRulesSectionHtml(workingSnapshot);
    if (section === "webhooks") return renderWebhooksSectionHtml(workingSnapshot, sectionsUi);
    if (section === "geral") return renderGeneralSectionHtml(workingSnapshot, sectionsUi);
    if (section === "avancado") return renderAdvancedSectionHtml(workingSnapshot, sectionsUi);
    return renderWidgetMapSectionHtml(sectionsUi);
  }

  function renderModule(): void {
    cancelActivePointerDrag();
    const prevPanelScroll = panel.scrollTop;
    const prevContentScroll = panel.querySelector<HTMLElement>(".gh-content")?.scrollTop ?? 0;
    const prevParentScroll = panel.parentElement?.scrollTop ?? 0;
    panel.hidden = !isActive;
    const sig = workingSnapshot.liveSignals;
    const sys = workingSnapshot.system;
    panel.innerHTML = `
      <div class="gh-hub-header">
        <div class="gh-controls-row">
          <span class="gh-conn-pill"><i></i><span>${escapeHubHtml(sig.hostLabel)} · Core conectado (v${escapeHubHtml(sig.appVersion)})</span></span>
          <span class="gh-conn-pill" id="gh-sys-pill" style="border-color:rgba(88,166,255,0.45); color:#58a6ff;"><i style="background:#58a6ff;"></i><span>${sys.collectedAtEpoch > 0 ? `CPU ${sys.cpuPercent}% · RAM ${sys.memoryUsedPercent}% · Vol ${sys.audio.masterVolumePercent}%` : "Android 12×6 & ESP32-S3"}</span></span>
          <span id="gh-status-msg" style="font-size:11.5px; color:${statusIsError ? "#e84a58" : "#2ee0b6"};">${escapeHubHtml(dirty ? `${statusText} (alterações pendentes)` : statusText)}</span>
        </div>
        <div class="gh-controls-row">
          <button type="button" class="gh-btn" id="gh-btn-open-preview">Abrir prévia</button>
          <button type="button" class="gh-btn" id="gh-btn-revert" ${dirty ? "" : "disabled"}>Descartar rascunho</button>
          <button type="button" class="gh-btn is-red" id="gh-btn-reset">Restaurar fábrica</button>
          <button type="button" class="gh-btn is-mint" id="gh-btn-save">Salvar</button>
        </div>
      </div>

      <div class="gh-body">
        <aside class="gh-sidebar" aria-label="Seções do Tokibi Gadgets Hub">
          <button type="button" class="gh-nav-btn" data-gh-sec="paginas" aria-pressed="${section === "paginas"}"><span>Páginas</span><small>${workingSnapshot.config.pages.length}</small></button>
          <button type="button" class="gh-nav-btn" data-gh-sec="atalhos" aria-pressed="${section === "atalhos"}"><span>Atalhos</span></button>
          <button type="button" class="gh-nav-btn" data-gh-sec="regras" aria-pressed="${section === "regras"}"><span>Regras</span></button>
          <button type="button" class="gh-nav-btn" data-gh-sec="webhooks" aria-pressed="${section === "webhooks"}"><span>Webhooks</span></button>
          <button type="button" class="gh-nav-btn" data-gh-sec="geral" aria-pressed="${section === "geral"}"><span>Geral</span></button>
          <button type="button" class="gh-nav-btn" data-gh-sec="avancado" aria-pressed="${section === "avancado"}"><span>Avançado</span></button>
          <div class="gh-nav-sep"></div>
          <button type="button" class="gh-nav-btn" data-gh-sec="mapa" aria-pressed="${section === "mapa"}"><span>Mapa Widgets</span><small style="color:var(--gh-mint);">${GADGETS_WIDGET_CATALOG.length}</small></button>
          <div class="gh-targets-box">
            <strong style="font-size:10px; letter-spacing:0.06em; color:var(--gh-dim);">DESTINOS ATIVOS</strong>
            <span style="color:var(--gh-mint);">• Android 12×6 OLED</span>
            <span style="color:var(--gh-blue);">• ESP32-S3 480×320</span>
          </div>
        </aside>
        <div class="gh-content">${renderSectionBody()}</div>
      </div>
      ${renderTemplateModalHtml()}
    `;
    bindPanelEvents();
    const nextContent = panel.querySelector<HTMLElement>(".gh-content");
    if (nextContent && prevContentScroll > 0) nextContent.scrollTop = prevContentScroll;
    if (prevPanelScroll > 0) panel.scrollTop = prevPanelScroll;
    if (panel.parentElement && prevParentScroll > 0) panel.parentElement.scrollTop = prevParentScroll;

    // Aplica transições Motion apenas ao abrir o módulo, trocar de seção lateral ou exibir o catálogo de templates.
    if (isActive) {
      if (pendingPanelReveal) {
        pendingPanelReveal = false;
        lastAnimatedSection = section;
        motion.animatePanelReveal({
          header: panel.querySelector<HTMLElement>(".gh-hub-header"),
          blocks: Array.from(panel.querySelectorAll<HTMLElement>(".gh-sidebar, .gh-content .gh-card")),
        });
      } else if (lastAnimatedSection !== section) {
        lastAnimatedSection = section;
        motion.animateTabHighlight(panel.querySelector<HTMLElement>("[data-gh-sec][aria-pressed='true']"), {
          key: "gadgets-section",
        });
        motion.animateSubviewReveal(nextContent, ".gh-card");
      }
      if (templateModalOpen && !wasTemplateModalOpen) {
        const backdrop = panel.querySelector<HTMLElement>("#gh-template-modal");
        const modalCard = panel.querySelector<HTMLElement>(".gh-modal-panel");
        if (backdrop) {
          motion.animateDialog({ backdrop, dialog: modalCard, open: true });
        }
      }
      wasTemplateModalOpen = templateModalOpen;
    }
  }

  function pointerToGridCell(gridEl: HTMLElement, clientX: number, clientY: number): { col: number; row: number } {
    const r = gridEl.getBoundingClientRect();
    if (!r || r.width <= 0 || r.height <= 0) return { col: 0, row: 0 };
    const pad = 12;
    const innerW = Math.max(1, r.width - pad * 2);
    const innerH = Math.max(1, r.height - pad * 2);
    const col = Math.floor(((clientX - r.left - pad) / innerW) * GADGETS_GRID_COLS);
    const row = Math.floor(((clientY - r.top - pad) / innerH) * GADGETS_GRID_ROWS);
    return { col: Math.max(0, Math.min(GADGETS_GRID_COLS - 1, col)), row: Math.max(0, Math.min(GADGETS_GRID_ROWS - 1, row)) };
  }

  function bindPanelEvents(): void {
    panel.querySelectorAll<HTMLElement>("[data-gh-sec]").forEach((btn) =>
      btn.addEventListener("click", () => {
        section = (btn.dataset.ghSec as HubSectionId) || "paginas";
        renderModule();
      }),
    );

    panel.querySelector("#gh-btn-open-preview")?.addEventListener("click", () => {
      section = "paginas";
      editorMode = "preview";
      renderModule();
    });
    panel.querySelector("#gh-btn-save")?.addEventListener("click", () => void persistCurrentConfig());
    panel.querySelector("#gh-btn-revert")?.addEventListener("click", () => {
      workingSnapshot = cloneHubData(authoritativeSnapshot);
      dirty = false;
      reconcileSelection();
      setStatus("Alterações descartadas.", false);
      renderModule();
    });
    panel.querySelector("#gh-btn-reset")?.addEventListener("click", async () => {
      try {
        const next = await resetGadgetsHubConfig();
        dirty = false;
        applyAuthoritativeSnapshot(next, false);
        setStatus("Configuração restaurada ao padrão de fábrica.", false);
      } catch (err) {
        setStatus(`Erro ao restaurar (${stableNativeErrorCode(err)}).`, true);
      }
    });

    if (section === "paginas") bindPagesEvents();
    else if (section === "atalhos") bindShortcutsEvents();
    else if (section === "regras") bindRulesEvents();
    else if (section === "webhooks") bindWebhooksEvents();
    else if (section === "geral") bindGeneralEvents();
    else if (section === "avancado") bindAdvancedEvents();
    else bindMapEvents();

    if (templateModalOpen) {
      panel.querySelector("#gh-btn-close-tpl")?.addEventListener("click", () => { templateModalOpen = false; renderModule(); });
      panel.querySelector("#gh-template-modal")?.addEventListener("click", (e) => {
        if ((e.target as HTMLElement).id === "gh-template-modal") { templateModalOpen = false; renderModule(); }
      });
      panel.querySelector("#gh-inp-tpl-search")?.addEventListener("input", (e) => {
        templateSearch = (e.target as HTMLInputElement).value;
        renderModule();
        panel.querySelector<HTMLInputElement>("#gh-inp-tpl-search")?.focus();
      });
      panel.querySelectorAll<HTMLElement>("[data-gh-tpl-wave]").forEach((b) =>
        b.addEventListener("click", () => { templateWave = b.dataset.ghTplWave || "Todos"; renderModule(); }),
      );
      panel.querySelectorAll<HTMLElement>("[data-gh-tpl-pick]").forEach((b) =>
        b.addEventListener("click", () => applyPageTemplate(b.dataset.ghTplPick || "blank")),
      );
    }
  }

  function bindPagesEvents(): void {
    const pages = workingSnapshot.config.pages;
    const page = pages.find((p) => p.id === activePageId) ?? pages[0];
    const selWidget = page.widgets.find((w) => w.id === selectedWidgetId) ?? page.widgets[0] ?? null;

    panel.querySelectorAll<HTMLElement>("[data-gh-page]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (Date.now() < suppressDragClickUntilMs) return;
        activePageId = btn.dataset.ghPage || page.id;
        void setGadgetsActivePage(activePageId).catch(() => {});
        reconcileSelection();
        renderModule();
      });
      btn.addEventListener("pointerdown", (e) => {
        const pgId = btn.dataset.ghPage || "";
        const item = pages.find((p) => p.id === pgId);
        if (!item) return;
        startReorderPointerDrag(e, {
          items: pages,
          itemId: pgId,
          selector: "[data-gh-page]",
          datasetKey: "ghPage",
          axis: "vertical",
          pillLabel: `${item.icon || "◻"} ${item.name}`,
          onCommit: (_fromIdx, toIdx, moved) => {
            activePageId = moved.id;
            dirty = true;
            setStatus(`Página "${moved.name}" movida para a posição ${toIdx + 1}.`, false);
            reconcileSelection();
            renderModule();
          },
        });
      });
    });

    panel.querySelector("#gh-btn-new-page")?.addEventListener("click", () => {
      templateModalMode = "new";
      templateModalOpen = true;
      renderModule();
    });
    panel.querySelector("#gh-btn-replace-tpl")?.addEventListener("click", () => {
      templateModalMode = "replace";
      templateModalOpen = true;
      renderModule();
    });
    panel.querySelector("#gh-btn-go-adv")?.addEventListener("click", () => { section = "avancado"; renderModule(); });

    panel.querySelector("#gh-inp-page-name")?.addEventListener("change", (e) => {
      page.name = (e.target as HTMLInputElement).value.trim() || page.name;
      dirty = true;
      renderModule();
    });
    panel.querySelector("#gh-btn-make-home")?.addEventListener("click", () => {
      workingSnapshot.config.general.display.homePage = page.id;
      dirty = true;
      renderModule();
    });
    panel.querySelector("#gh-btn-toggle-shown")?.addEventListener("click", () => {
      page.shown = !page.shown;
      dirty = true;
      renderModule();
    });
    panel.querySelector("#gh-btn-page-up")?.addEventListener("click", () => {
      const i = pages.findIndex((p) => p.id === page.id);
      if (i > 0) {
        [pages[i - 1], pages[i]] = [pages[i], pages[i - 1]];
        dirty = true;
        renderModule();
      }
    });
    panel.querySelector("#gh-btn-page-down")?.addEventListener("click", () => {
      const i = pages.findIndex((p) => p.id === page.id);
      if (i >= 0 && i < pages.length - 1) {
        [pages[i + 1], pages[i]] = [pages[i], pages[i + 1]];
        dirty = true;
        renderModule();
      }
    });
    panel.querySelector("#gh-btn-del-page")?.addEventListener("click", () => {
      if (pages.length <= 1) return;
      workingSnapshot.config.pages = pages.filter((p) => p.id !== page.id);
      dirty = true;
      reconcileSelection();
      renderModule();
    });
    panel.querySelector("#gh-btn-dup-page")?.addEventListener("click", () => {
      const copy: GadgetsPageConfig = cloneHubData(page);
      copy.id = `page_copy_${Date.now()}`;
      copy.name = `${page.name} (cópia)`;
      workingSnapshot.config.pages.push(copy);
      activePageId = copy.id;
      dirty = true;
      reconcileSelection();
      renderModule();
    });
    panel.querySelector("#gh-btn-clear-page")?.addEventListener("click", () => {
      page.widgets = [];
      selectedWidgetId = "";
      dirty = true;
      renderModule();
    });
    panel.querySelector("#gh-sel-idle-ret")?.addEventListener("change", (e) => {
      page.idleReturn = (e.target as HTMLSelectElement).value;
      dirty = true;
    });
    panel.querySelector("#gh-sel-page-companion")?.addEventListener("change", (e) => {
      page.companionMode = (e.target as HTMLSelectElement).value as GadgetsCompanionMode;
      dirty = true;
      renderModule();
    });
    panel.querySelector("#gh-btn-appearance")?.addEventListener("click", () => { appearanceOpen = !appearanceOpen; renderModule(); });
    panel.querySelector("#gh-rng-radius")?.addEventListener("input", (e) => {
      workingSnapshot.config.general.display.cornerRadius = Number((e.target as HTMLInputElement).value);
      dirty = true;
      renderModule();
    });
    panel.querySelector("#gh-btn-mode-layout")?.addEventListener("click", () => { editorMode = "layout"; renderModule(); });
    panel.querySelector("#gh-btn-mode-preview")?.addEventListener("click", () => { editorMode = "preview"; renderModule(); });
    panel.querySelector("#gh-btn-dev-android")?.addEventListener("click", () => { previewUi.device = "android"; renderModule(); });
    panel.querySelector("#gh-btn-dev-esp32")?.addEventListener("click", () => { previewUi.device = "esp32"; renderModule(); });
    panel.querySelector("#gh-btn-lp-media-tog")?.addEventListener("click", () => {
      previewUi.media.overrideActive = !previewUi.media.overrideActive;
      previewUi.media.playing = previewUi.media.overrideActive;
      renderModule();
    });

    const gridEl = panel.querySelector<HTMLElement>("#gh-grid-12x6");
    const ghostEl = panel.querySelector<HTMLElement>("#gh-drop-ghost");
    const showGhost = (rect: GridRect, tone: "valid" | "swap" | "invalid", text: string) => {
      if (!ghostEl) return;
      ghostEl.hidden = false;
      const cls = tone === "swap" ? "is-swap" : tone === "valid" ? "is-valid" : "is-invalid";
      ghostEl.className = `gh-drop-ghost ${cls}`;
      ghostEl.style.gridColumn = `${rect.col + 1} / span ${rect.w}`;
      ghostEl.style.gridRow = `${rect.row + 1} / span ${rect.h}`;
      ghostEl.textContent = text;
    };
    const clearGridVisuals = () => {
      if (ghostEl) ghostEl.hidden = true;
      gridEl?.classList.remove("is-drag-over");
    };

    panel.querySelectorAll<HTMLElement>("[data-gh-wid]").forEach((tile) => {
      tile.addEventListener("click", () => {
        if (Date.now() < suppressDragClickUntilMs) return;
        selectedWidgetId = tile.dataset.ghWid || "";
        renderModule();
      });
      tile.addEventListener("pointerdown", (e) => {
        if ((e.target as HTMLElement | null)?.closest("[data-gh-resize]")) return;
        if (!gridEl) return;
        const w = page.widgets.find((x) => x.id === tile.dataset.ghWid);
        if (!w) return;
        const startCell = pointerToGridCell(gridEl, e.clientX, e.clientY);
        const offsetCol = Math.max(0, Math.min(w.w - 1, startCell.col - w.col));
        const offsetRow = Math.max(0, Math.min(w.h - 1, startCell.row - w.row));

        startPointerDragSession(e, {
          pillLabel: `${w.title} (${w.w}×${w.h})`,
          onStart: () => {
            tile.classList.add("is-dragging");
            gridEl.classList.add("is-drag-over");
          },
          onMove: (ev, pill) => {
            const cell = pointerToGridCell(gridEl, ev.clientX, ev.clientY);
            const targetCol = cell.col - offsetCol;
            const targetRow = cell.row - offsetRow;
            const res = resolveWidgetDropOnGrid(page, w.id, targetCol, targetRow, cell);
            if (res.kind === "move") {
              showGhost(res.rectA, "valid", `${res.rectA.w}×${res.rectA.h} · (${res.rectA.col}, ${res.rectA.row})`);
              moveDragPill(pill, ev.clientX, ev.clientY, `${w.title} → (${res.rectA.col}, ${res.rectA.row})`, false);
            } else if (res.kind === "swap") {
              showGhost(res.rectA, "swap", `⇄ Trocar com ${res.partnerTitle}`);
              moveDragPill(pill, ev.clientX, ev.clientY, `⇄ Trocar ${w.title} ↔ ${res.partnerTitle}`, false);
            } else {
              showGhost(res.rectA, "invalid", "Sem espaço para troca");
              moveDragPill(pill, ev.clientX, ev.clientY, `${w.title} · Sem espaço`, true);
            }
          },
          onDrop: (ev) => {
            if (!isPointInsideRect(gridEl.getBoundingClientRect(), ev.clientX, ev.clientY)) return;
            const cell = pointerToGridCell(gridEl, ev.clientX, ev.clientY);
            const res = resolveWidgetDropOnGrid(page, w.id, cell.col - offsetCol, cell.row - offsetRow, cell);
            if (res.kind === "move") {
              if (applyWidgetGeometry(page, w, res.rectA, `Widget "${w.title}" movido.`)) {
                selectedWidgetId = w.id;
              }
            } else if (res.kind === "swap") {
              const partner = page.widgets.find((item) => item.id === res.partnerId);
              if (partner) {
                w.col = res.rectA.col;
                w.row = res.rectA.row;
                w.w = res.rectA.w;
                w.h = res.rectA.h;
                partner.col = res.rectB.col;
                partner.row = res.rectB.row;
                partner.w = res.rectB.w;
                partner.h = res.rectB.h;
                dirty = true;
                selectedWidgetId = w.id;
                setStatus(`Widget "${w.title}" trocou de posição com "${partner.title}".`, false);
              }
            } else {
              setStatus("Não foi possível encaixar ou trocar esse bloco sem sobreposição.", true);
            }
            renderModule();
          },
          onCleanup: () => {
            tile.classList.remove("is-dragging");
            clearGridVisuals();
          },
        });
      });
    });

    panel.querySelectorAll<HTMLElement>("[data-gh-catalog-type]").forEach((row) =>
      row.addEventListener("pointerdown", (e) => {
        if ((e.target as HTMLElement | null)?.closest("[data-gh-addw], button, input, select")) return;
        const wt = row.dataset.ghCatalogType || "";
        const spec = findCatalogSpec(wt);
        startPointerDragSession(e, {
          pillLabel: `+ ${spec.name} (${spec.w}×${spec.h})`,
          onStart: () => {
            row.classList.add("is-dragging");
          },
          onMove: (ev, pill) => {
            if (!gridEl || !isPointInsideRect(gridEl.getBoundingClientRect(), ev.clientX, ev.clientY)) {
              clearGridVisuals();
              moveDragPill(pill, ev.clientX, ev.clientY, `Solte na grade 12×6 · ${spec.name}`, false);
              return;
            }
            gridEl.classList.add("is-drag-over");
            const cell = pointerToGridCell(gridEl, ev.clientX, ev.clientY);
            const occupied = isCellOccupied(page, cell.col, cell.row);
            const pref = clampGridRect({ col: cell.col, row: cell.row, w: spec.w, h: spec.h }, spec.minW, spec.minH);
            const fb1x1 = clampGridRect({ col: cell.col, row: cell.row, w: 1, h: 1 }, 1, 1);
            if (!occupied && !hasWidgetCollision(page, pref, null)) {
              showGhost(pref, "valid", `${pref.w}×${pref.h}`);
              moveDragPill(pill, ev.clientX, ev.clientY, `+ ${spec.name} → (${pref.col}, ${pref.row})`, false);
            } else if (!occupied && !hasWidgetCollision(page, fb1x1, null)) {
              showGhost(fb1x1, "valid", "1×1");
              moveDragPill(pill, ev.clientX, ev.clientY, `+ ${spec.name} (1×1)`, false);
            } else {
              showGhost(pref, "invalid", "Espaço ocupado");
              moveDragPill(pill, ev.clientX, ev.clientY, "Espaço ocupado", true);
            }
          },
          onDrop: (ev) => {
            if (!gridEl || !isPointInsideRect(gridEl.getBoundingClientRect(), ev.clientX, ev.clientY)) {
              setStatus("Solte o widget sobre a grade 12×6 ou clique em + Add.", false);
              renderModule();
              return;
            }
            const cell = pointerToGridCell(gridEl, ev.clientX, ev.clientY);
            insertCatalogWidget(page, wt, cell);
            renderModule();
          },
          onCleanup: () => {
            row.classList.remove("is-dragging");
            clearGridVisuals();
          },
        });
      }),
    );

    panel.querySelectorAll<HTMLElement>("[data-gh-resize]").forEach((handle) =>
      handle.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        e.preventDefault();
        if (!gridEl) return;
        const w = page.widgets.find((item) => item.id === handle.dataset.ghResize);
        if (!w) return;
        let pending: GridRect = { col: w.col, row: w.row, w: w.w, h: w.h };
        startPointerDragSession(e, {
          immediate: true,
          pillLabel: `${w.title} · ${w.w}×${w.h}`,
          onStart: () => {
            gridEl.classList.add("is-drag-over");
          },
          onMove: (ev, pill) => {
            const cell = pointerToGridCell(gridEl, ev.clientX, ev.clientY);
            const nw = Math.max(1, Math.min(GADGETS_GRID_COLS - w.col, cell.col - w.col + 1));
            const nh = Math.max(1, Math.min(GADGETS_GRID_ROWS - w.row, cell.row - w.row + 1));
            pending = { col: w.col, row: w.row, w: nw, h: nh };
            const valid = !hasWidgetCollision(page, pending, w.id);
            showGhost(pending, valid ? "valid" : "invalid", `${nw}×${nh}`);
            moveDragPill(pill, ev.clientX, ev.clientY, `${w.title} · ${nw}×${nh}`, !valid);
          },
          onDrop: () => {
            applyWidgetGeometry(page, w, pending, `Widget "${w.title}" redimensionado.`);
            renderModule();
          },
          onCleanup: clearGridVisuals,
        });
      }),
    );

    if (selWidget) {
      panel.querySelector("#gh-inp-w-col")?.addEventListener("change", (e) => {
        applyWidgetGeometry(page, selWidget, { col: Number((e.target as HTMLInputElement).value), row: selWidget.row, w: selWidget.w, h: selWidget.h }, "Coluna ajustada.");
        renderModule();
      });
      panel.querySelector("#gh-inp-w-row")?.addEventListener("change", (e) => {
        applyWidgetGeometry(page, selWidget, { col: selWidget.col, row: Number((e.target as HTMLInputElement).value), w: selWidget.w, h: selWidget.h }, "Linha ajustada.");
        renderModule();
      });
      panel.querySelector("#gh-inp-w-w")?.addEventListener("change", (e) => {
        applyWidgetGeometry(page, selWidget, { col: selWidget.col, row: selWidget.row, w: Number((e.target as HTMLInputElement).value), h: selWidget.h }, "Largura ajustada.");
        renderModule();
      });
      panel.querySelector("#gh-inp-w-h")?.addEventListener("change", (e) => {
        applyWidgetGeometry(page, selWidget, { col: selWidget.col, row: selWidget.row, w: selWidget.w, h: Number((e.target as HTMLInputElement).value) }, "Altura ajustada.");
        renderModule();
      });
      panel.querySelector("#gh-btn-dup-widget")?.addEventListener("click", () => {
        const slot = findFreeGridSlot(page, selWidget.w, selWidget.h);
        if (!slot) { setStatus("Sem espaço livre na grade 12×6.", true); return; }
        const cid = `w_dup_${Date.now()}`;
        page.widgets.push({ ...cloneHubData(selWidget), id: cid, ...slot });
        selectedWidgetId = cid;
        dirty = true;
        renderModule();
      });
      panel.querySelector("#gh-btn-rem-widget")?.addEventListener("click", () => {
        page.widgets = page.widgets.filter((w) => w.id !== selWidget.id);
        dirty = true;
        reconcileSelection();
        renderModule();
      });
    }

    panel.querySelector("#gh-inp-w-search")?.addEventListener("input", (e) => {
      widgetSearch = (e.target as HTMLInputElement).value;
      renderModule();
      panel.querySelector<HTMLInputElement>("#gh-inp-w-search")?.focus();
    });
    panel.querySelectorAll<HTMLElement>("[data-gh-wcat]").forEach((b) =>
      b.addEventListener("click", () => { widgetCategory = b.dataset.ghWcat || "Todas"; renderModule(); }),
    );
    panel.querySelectorAll<HTMLElement>("[data-gh-addw]").forEach((b) =>
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        insertCatalogWidget(page, b.dataset.ghAddw || "", null);
        renderModule();
      }),
    );

    if (editorMode === "preview") bindLivePreviewEvents();
  }

  function bindLivePreviewEvents(): void {
    const screen = panel.querySelector<HTMLElement>("#gh-lp-screen");
    const viewport = panel.querySelector<HTMLElement>("#gh-lp-viewport");
    syncPreviewScale();
    if (screen && typeof ResizeObserver === "function") {
      resizeObserver?.disconnect();
      resizeObserver = new ResizeObserver(syncPreviewScale);
      resizeObserver.observe(screen);
    }

    panel.querySelectorAll<HTMLElement>("[data-gh-lp-go], [data-gh-lp-ov]").forEach((b) =>
      b.addEventListener("click", () => {
        activePageId = b.dataset.ghLpGo || b.dataset.ghLpOv || activePageId;
        void setGadgetsActivePage(activePageId).catch(() => {});
        previewUi.overviewOpen = false;
        reconcileSelection();
        renderModule();
      }),
    );
    panel.querySelector("#gh-lp-btn-all")?.addEventListener("click", () => { previewUi.overviewOpen = !previewUi.overviewOpen; renderModule(); });
    panel.querySelector("#gh-lp-btn-ov-close")?.addEventListener("click", () => { previewUi.overviewOpen = false; renderModule(); });
    panel.querySelector("#gh-lp-btn-pause")?.addEventListener("click", () => {
      const nextPaused = !previewUi.rotationPaused;
      previewUi.rotationPaused = nextPaused;
      showPreviewToast(nextPaused ? "Troca automática pausada (1h)" : "Troca automática retomada");
      renderModule();
      void toggleGadgetsRulesPause(nextPaused)
        .then((next) => applyAuthoritativeSnapshot(next, true))
        .catch(() => {});
    });
    panel.querySelectorAll<HTMLElement>("[data-gh-lp-companion]").forEach((b) =>
      b.addEventListener("click", () => {
        previewUi.companionBurstUntilMs = Date.now() + 2600;
        showPreviewToast("Tokibi · Magia ao toque!");
        renderModule();
        void triggerGadgetsCompanionInteract()
          .then((next) => applyAuthoritativeSnapshot(next, true))
          .catch(() => {});
      }),
    );
    panel.querySelectorAll<HTMLElement>("[data-gh-lp-sc]").forEach((b) =>
      b.addEventListener("click", async () => {
        const scId = b.dataset.ghLpSc || "";
        showPreviewToast(`Atalho "${scId}" validado`);
        try {
          const next = await testGadgetsShortcut(scId);
          applyAuthoritativeSnapshot(next, false);
        } catch (err) {
          setStatus(`Falha ao testar atalho (${stableNativeErrorCode(err)}).`, true);
        }
      }),
    );
    panel.querySelectorAll<HTMLElement>("[data-gh-lp-media]").forEach((b) =>
      b.addEventListener("click", () => {
        const act = b.dataset.ghLpMedia || "";
        if (previewUi.media.overrideActive) {
          if (act === "playpause") previewUi.media.playing = !previewUi.media.playing;
          else if (act === "next" || act === "prev") {
            previewUi.media.trackIdx = (previewUi.media.trackIdx + (act === "next" ? 1 : GADGETS_DEMO_TRACKS.length - 1)) % GADGETS_DEMO_TRACKS.length;
            previewUi.media.playing = true;
            previewUi.media.posSec = 0;
          } else if (act === "mute") previewUi.media.muted = !previewUi.media.muted;
          renderModule();
          return;
        }
        if (act === "playpause" || act === "pause" || act === "next" || act === "prev" || act === "shuffle_toggle" || act === "repeat_cycle" || act === "source_next") {
          void controlGadgetsMedia(act)
            .then((next) => applyAuthoritativeSnapshot(next, true))
            .catch((err) => setStatus(`Controle SMTC indisponível (${stableNativeErrorCode(err)}).`, true));
        }
      }),
    );
    panel.querySelectorAll<HTMLElement>("[data-gh-lp-seekrel]").forEach((b) =>
      b.addEventListener("click", () => {
        const delta = Number(b.dataset.ghLpSeekrel || 0);
        const cur = workingSnapshot.liveSignals.musicPosSec ?? 0;
        const dur = workingSnapshot.liveSignals.musicDurSec ?? 0;
        if (dur > 0 && workingSnapshot.liveSignals.musicCanSeek) {
          const target = Math.max(0, Math.min(dur, Math.round(cur + delta)));
          void controlGadgetsMedia("seek", target)
            .then((next) => applyAuthoritativeSnapshot(next, true))
            .catch(() => {});
        }
      }),
    );
    panel.querySelector<HTMLElement>("#gh-lp-media-scrub")?.addEventListener("click", (e) => {
      const bar = e.currentTarget as HTMLElement;
      const rect = bar.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      if (previewUi.media.overrideActive) {
        const tr = GADGETS_DEMO_TRACKS[previewUi.media.trackIdx % GADGETS_DEMO_TRACKS.length];
        previewUi.media.posSec = Math.round(ratio * Math.max(1, tr.durSec));
        renderModule();
        return;
      }
      const dur = workingSnapshot.liveSignals.musicDurSec ?? 0;
      if (dur > 0 && workingSnapshot.liveSignals.musicCanSeek) {
        void controlGadgetsMedia("seek", Math.round(ratio * dur))
          .then((next) => applyAuthoritativeSnapshot(next, true))
          .catch(() => {});
      }
    });
    panel.querySelector("#gh-lp-media-vol")?.addEventListener("input", (e) => {
      previewUi.media.volume = Number((e.target as HTMLInputElement).value);
      previewUi.media.muted = previewUi.media.volume === 0;
      const lbl = panel.querySelector("#gh-lp-vol-txt");
      if (lbl) lbl.textContent = String(previewUi.media.volume);
    });

    const invokeAudioCtrl = async (cmd: Parameters<typeof setGadgetsAudioControl>[0], toastMsg: string) => {
      try {
        const next = await setGadgetsAudioControl(cmd);
        applyAuthoritativeSnapshot(next, true);
        showPreviewToast(toastMsg);
      } catch (err) {
        setStatus(`Controle WASAPI indisponível (${stableNativeErrorCode(err)}).`, true);
      }
    };

    // Protege seletores deslizantes em curso contra substituição pelo tick de 2 segundos.
    panel.querySelectorAll<HTMLInputElement>("#gh-lp-wasapi-master-vol, [data-gh-lp-wasapi-mic-vol], [data-gh-lp-app-vol], [data-gh-lp-dev-vol], [data-gh-lp-brightness], [data-gh-lp-balance], [data-gh-lp-duck-level]").forEach((inp) => {
      inp.addEventListener("pointerdown", () => { activeRangeDrag = true; });
      inp.addEventListener("pointerup", () => { activeRangeDrag = false; });
      inp.addEventListener("pointercancel", () => { activeRangeDrag = false; });
    });

    panel.querySelector("#gh-lp-wasapi-master-vol")?.addEventListener("input", (e) => {
      const val = Number((e.target as HTMLInputElement).value);
      const lbl = panel.querySelector("#gh-lp-vol-txt");
      if (lbl) lbl.textContent = String(val);
    });
    panel.querySelector("#gh-lp-wasapi-master-vol")?.addEventListener("change", (e) => {
      activeRangeDrag = false;
      const percent = Math.max(0, Math.min(100, Number((e.target as HTMLInputElement).value) || 0));
      void invokeAudioCtrl({ kind: "master_volume", percent }, `Volume PC: ${percent}%`);
    });
    panel.querySelectorAll<HTMLElement>("[data-gh-lp-wasapi-mute]").forEach((b) =>
      b.addEventListener("click", () => {
        const muted = b.dataset.ghLpWasapiMute === "mute";
        void invokeAudioCtrl({ kind: "master_mute", muted }, muted ? "Saída silenciada" : "Saída ativa");
      }),
    );
    panel.querySelectorAll<HTMLElement>("[data-gh-lp-wasapi-mic-mute]").forEach((b) =>
      b.addEventListener("click", () => {
        const muted = b.dataset.ghLpWasapiMicMute === "mute";
        void invokeAudioCtrl({ kind: "mic_mute", muted }, muted ? "Microfone silenciado" : "Microfone ativo");
      }),
    );
    panel.querySelectorAll<HTMLInputElement>("[data-gh-lp-wasapi-mic-vol]").forEach((inp) =>
      inp.addEventListener("change", () => {
        activeRangeDrag = false;
        const percent = Math.max(0, Math.min(100, Number(inp.value) || 0));
        void invokeAudioCtrl({ kind: "mic_volume", percent }, `Microfone: ${percent}%`);
      }),
    );
    panel.querySelectorAll<HTMLElement>("[data-gh-lp-panic-mute]").forEach((b) =>
      b.addEventListener("click", () => {
        const muted = b.dataset.ghLpPanicMute === "mute";
        void invokeAudioCtrl({ kind: "panic_mute", muted }, muted ? "Silêncio de emergência ativo" : "Áudio restaurado");
      }),
    );
    panel.querySelectorAll<HTMLInputElement>("[data-gh-lp-app-vol]").forEach((inp) =>
      inp.addEventListener("change", () => {
        activeRangeDrag = false;
        const sessionKey = inp.dataset.ghLpAppVol || "";
        const percent = Math.max(0, Math.min(100, Number(inp.value) || 0));
        void invokeAudioCtrl({ kind: "app_volume", sessionKey, percent }, `Mixer: ${percent}%`);
      }),
    );
    panel.querySelectorAll<HTMLElement>("[data-gh-lp-app-mute]").forEach((b) =>
      b.addEventListener("click", () => {
        const sessionKey = b.dataset.ghLpAppMute || "";
        const muted = b.dataset.ghMuted === "1";
        void invokeAudioCtrl({ kind: "app_mute", sessionKey, muted }, muted ? "App silenciado" : "App ativo");
      }),
    );
    panel.querySelectorAll<HTMLInputElement>("[data-gh-lp-dev-vol]").forEach((inp) =>
      inp.addEventListener("change", () => {
        activeRangeDrag = false;
        const deviceId = inp.dataset.ghLpDevVol || "";
        const percent = Math.max(0, Math.min(100, Number(inp.value) || 0));
        void invokeAudioCtrl({ kind: "device_volume", deviceId, percent }, `Dispositivo: ${percent}%`);
      }),
    );
    panel.querySelectorAll<HTMLElement>("[data-gh-lp-dev-mute]").forEach((b) =>
      b.addEventListener("click", () => {
        const deviceId = b.dataset.ghLpDevMute || "";
        const muted = b.dataset.ghMuted === "1";
        void invokeAudioCtrl({ kind: "device_mute", deviceId, muted }, muted ? "Dispositivo silenciado" : "Dispositivo ativo");
      }),
    );
    panel.querySelectorAll<HTMLInputElement>("[data-gh-lp-brightness]").forEach((inp) =>
      inp.addEventListener("change", async () => {
        activeRangeDrag = false;
        const monitorId = inp.dataset.ghLpBrightness || "";
        const percent = Math.max(0, Math.min(100, Number(inp.value) || 0));
        try {
          const next = await setGadgetsDisplayBrightness(monitorId, percent);
          applyAuthoritativeSnapshot(next, true);
          showPreviewToast(`Brilho: ${percent}%`);
        } catch (err) {
          setStatus(`Falha ao ajustar brilho (${stableNativeErrorCode(err)}).`, true);
        }
      }),
    );
    panel.querySelectorAll<HTMLElement>("[data-gh-lp-power-plan]").forEach((b) =>
      b.addEventListener("click", async () => {
        const guid = b.dataset.ghLpPowerPlan || "";
        try {
          const next = await setGadgetsPowerPlan(guid);
          applyAuthoritativeSnapshot(next, true);
          showPreviewToast("Plano de energia alterado");
        } catch (err) {
          setStatus(`Falha ao trocar plano (${stableNativeErrorCode(err)}).`, true);
        }
      }),
    );
    panel.querySelectorAll<HTMLElement>("[data-gh-lp-procsort]").forEach((b) =>
      b.addEventListener("click", () => {
        previewUi.procSort = b.dataset.ghLpProcsort === "cpu" ? "cpu" : "ram";
        renderModule();
      }),
    );
    panel.querySelectorAll<HTMLInputElement>("[data-gh-lp-balance]").forEach((inp) =>
      inp.addEventListener("change", () => {
        activeRangeDrag = false;
        const leftEl = panel.querySelector<HTMLInputElement>("[data-gh-lp-balance='left']");
        const rightEl = panel.querySelector<HTMLInputElement>("[data-gh-lp-balance='right']");
        const leftPercent = Math.max(0, Math.min(100, Number(leftEl?.value ?? 100)));
        const rightPercent = Math.max(0, Math.min(100, Number(rightEl?.value ?? 100)));
        void invokeAudioCtrl({ kind: "channel_balance", leftPercent, rightPercent }, `Balanço ${leftPercent}/${rightPercent}%`);
      }),
    );
    panel.querySelectorAll<HTMLElement>("[data-gh-lp-balance-center]").forEach((b) =>
      b.addEventListener("click", () => {
        void invokeAudioCtrl({ kind: "channel_balance", leftPercent: 100, rightPercent: 100 }, "Balanço centralizado 100/100");
      }),
    );
    panel.querySelectorAll<HTMLElement>("[data-gh-lp-ptt]").forEach((b) => {
      let holdingPtt = false;
      const releasePtt = () => {
        if (!holdingPtt) return;
        holdingPtt = false;
        void invokeAudioCtrl({ kind: "push_to_talk", active: false }, "PTT solto");
      };
      b.addEventListener("pointerdown", () => {
        holdingPtt = true;
        void invokeAudioCtrl({ kind: "push_to_talk", active: true }, "PTT transmitindo");
      });
      b.addEventListener("pointerup", releasePtt);
      b.addEventListener("pointercancel", releasePtt);
      b.addEventListener("pointerleave", releasePtt);
    });
    panel.querySelectorAll<HTMLElement>("[data-gh-lp-audio-profile]").forEach((b) =>
      b.addEventListener("click", () => {
        const profileId = b.dataset.ghLpAudioProfile || "balanced";
        void invokeAudioCtrl({ kind: "apply_audio_profile", profileId }, `Perfil ${profileId}`);
      }),
    );
    panel.querySelectorAll<HTMLElement>("[data-gh-lp-duck-toggle]").forEach((b) =>
      b.addEventListener("click", () => {
        const enabled = b.dataset.ghLpDuckToggle === "1";
        const levelPercent = Math.max(15, Math.min(85, workingSnapshot.system.audio.duckingLevelPercent ?? 35));
        void invokeAudioCtrl({ kind: "set_ducking", enabled, levelPercent }, enabled ? "Ducking ativado" : "Ducking desativado");
      }),
    );
    panel.querySelectorAll<HTMLInputElement>("[data-gh-lp-duck-level]").forEach((inp) =>
      inp.addEventListener("change", () => {
        activeRangeDrag = false;
        const levelPercent = Math.max(15, Math.min(85, Number(inp.value) || 35));
        const enabled = Boolean(workingSnapshot.system.audio.duckingEnabled);
        void invokeAudioCtrl({ kind: "set_ducking", enabled, levelPercent }, `Ducking ${levelPercent}%`);
      }),
    );
    panel.querySelectorAll<HTMLElement>("[data-gh-lp-route-mode]").forEach((b) =>
      b.addEventListener("click", () => {
        const mode = b.dataset.ghLpRouteMode || "normal";
        void invokeAudioCtrl({ kind: "set_app_routing", mode, sessionKey: null }, "Roteamento normalizado");
      }),
    );
    panel.querySelectorAll<HTMLElement>("[data-gh-lp-route-app]").forEach((b) =>
      b.addEventListener("click", () => {
        const sessionKey = b.dataset.ghLpRouteApp || "";
        const mode = b.dataset.ghRoute || "solo";
        void invokeAudioCtrl({ kind: "set_app_routing", mode, sessionKey }, `Roteamento: ${mode}`);
      }),
    );
    panel.querySelectorAll<HTMLElement>("[data-gh-lp-deck]").forEach((b) =>
      b.addEventListener("click", async () => {
        const rawDeck = b.dataset.ghLpDeck || "";
        const [kind, arg1 = "", arg2 = ""] = rawDeck.split(":");
        let cmd: Parameters<typeof executeGadgetsDeckCommand>[0] | null = null;
        if (kind === "desktop_action") cmd = { kind, action: arg1 };
        else if (kind === "window_layout") cmd = { kind, preset: arg1 };
        else if (kind === "presentation") cmd = { kind, action: arg1 };
        else if (kind === "sound_cue") cmd = { kind, cueId: arg1 };
        else if (kind === "display_scene") cmd = { kind, sceneId: arg1 };
        else if (kind === "app_console_key") cmd = { kind, actionId: arg1 };
        else if (kind === "dev_task_action") cmd = { kind, taskId: arg1, op: arg2 || "run" };
        else if (kind === "media_sleep_timer") cmd = { kind, minutes: Number(arg1) || 0 };
        else if (kind === "media_mode") cmd = { kind, mode: arg1 };
        else if (kind === "media_select_source") cmd = { kind, sourceId: arg1 };
        if (!cmd) return;
        try {
          const next = await executeGadgetsDeckCommand(cmd);
          applyAuthoritativeSnapshot(next, true);
          showPreviewToast("Ação executada no Control Deck");
        } catch (err) {
          setStatus(`Falha no Control Deck (${stableNativeErrorCode(err)}).`, true);
        }
      }),
    );

    const picker = previewUi.weatherPicker ?? (previewUi.weatherPicker = makeInitialWeatherPickerState());
    const rerenderWxPreview = (focusInput = false): void => {
      rerenderLivePreviewInPlace(focusInput);
    };
    panel.querySelectorAll<HTMLElement>("[data-gh-lp-wx-refresh]").forEach((b) =>
      b.addEventListener("click", async () => {
        try {
          const wsnap = await refreshWeather();
          applyWeatherSnapshotUpdate(wsnap);
          showPreviewToast("Atualizando previsão...");
        } catch (err) {
          setStatus(`Falha ao atualizar previsão (${stableNativeErrorCode(err)}).`, true);
        }
      }),
    );
    panel.querySelectorAll<HTMLElement>("[data-gh-lp-wx-picker]").forEach((b) =>
      b.addEventListener("click", () => {
        picker.open = true;
        picker.error = "";
        if (!picker.query) {
          picker.query = workingSnapshot.liveSignals.weatherCity || workingSnapshot.config.general.weather?.city || "";
        }
        rerenderWxPreview(true);
      }),
    );
    panel.querySelectorAll<HTMLElement>("[data-gh-lp-wx-close]").forEach((b) =>
      b.addEventListener("click", () => {
        picker.open = false;
        picker.error = "";
        rerenderWxPreview(false);
      }),
    );
    panel.querySelectorAll<HTMLInputElement>("#gh-lp-wx-city-input").forEach((inp) =>
      inp.addEventListener("input", () => {
        picker.query = inp.value;
      }),
    );
    panel.querySelectorAll<HTMLFormElement>("[data-gh-lp-wx-form]").forEach((form) =>
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const inp = form.querySelector<HTMLInputElement>("#gh-lp-wx-city-input");
        const q = (inp?.value ?? picker.query).trim();
        picker.query = q;
        if (q.length < 2) {
          picker.error = "Digite pelo menos 2 letras para buscar.";
          rerenderWxPreview(true);
          return;
        }
        picker.busy = true;
        picker.error = "";
        rerenderWxPreview(false);
        try {
          const results = await searchWeatherCities(q);
          picker.candidates = results;
          picker.error = results.length === 0 ? "Nenhuma cidade encontrada no Open-Meteo." : "";
        } catch (err) {
          picker.error = `Erro na busca (${stableNativeErrorCode(err)}).`;
        } finally {
          picker.busy = false;
          rerenderWxPreview(false);
        }
      }),
    );
    panel.querySelectorAll<HTMLElement>("[data-gh-lp-wx-auto]").forEach((b) =>
      b.addEventListener("click", async () => {
        const gWx = workingSnapshot.config.general.weather;
        try {
          const wsnap = await setWeatherPreferences({
            mode: "auto",
            city: null,
            temperatureUnit: (gWx?.temperatureUnit || "celsius") as WeatherTemperatureUnit,
            forecastModel: (gWx?.forecastModel || "auto") as WeatherForecastModel,
            refreshNow: true,
          });
          picker.open = false;
          picker.candidates = [];
          applyWeatherSnapshotUpdate(wsnap);
          showPreviewToast("Clima automático (IP)");
        } catch (err) {
          picker.error = `Falha ao voltar para automático (${stableNativeErrorCode(err)}).`;
          rerenderWxPreview(false);
        }
      }),
    );
    panel.querySelectorAll<HTMLElement>("[data-gh-lp-wx-pick]").forEach((b) =>
      b.addEventListener("click", async () => {
        const cand = picker.candidates[Number(b.dataset.ghLpWxPick)];
        if (!cand) return;
        const gWx = workingSnapshot.config.general.weather;
        try {
          const wsnap = await setWeatherPreferences({
            mode: "manual",
            city: cand,
            temperatureUnit: (gWx?.temperatureUnit || "celsius") as WeatherTemperatureUnit,
            forecastModel: (gWx?.forecastModel || "auto") as WeatherForecastModel,
            refreshNow: true,
          });
          picker.open = false;
          picker.candidates = [];
          picker.query = cand.name;
          applyWeatherSnapshotUpdate(wsnap);
          showPreviewToast(`Clima: ${cand.name}`);
        } catch (err) {
          picker.error = `Falha ao aplicar cidade (${stableNativeErrorCode(err)}).`;
          rerenderWxPreview(false);
        }
      }),
    );

    if (viewport) {
      let startX: number | null = null;
      const shown = workingSnapshot.config.pages.filter((p) => p.shown !== false);
      const curIdx = Math.max(0, shown.findIndex((p) => p.id === activePageId));
      viewport.addEventListener("pointerdown", (e) => {
        if ((e.target as HTMLElement).closest("button, input, form, .tk-wx-popover, .gh-lp-bar, .gh-lp-proc-grid")) return;
        startX = e.clientX;
      });
      viewport.addEventListener("pointerup", (e) => {
        if (startX === null) return;
        const dx = e.clientX - startX;
        startX = null;
        if (Math.abs(dx) > 48 && shown.length > 1) {
          const nextIdx = dx < 0 ? (curIdx + 1) % shown.length : (curIdx - 1 + shown.length) % shown.length;
          activePageId = shown[nextIdx].id;
          void setGadgetsActivePage(activePageId).catch(() => {});
          reconcileSelection();
          renderModule();
        }
      });
    }
  }

  function bindShortcutsEvents(): void {
    const shortcuts = workingSnapshot.config.shortcuts;
    const selSc = shortcuts.find((s) => s.id === sectionsUi.selectedShortcutId) ?? shortcuts[0] ?? null;
    const selIdx = selSc ? shortcuts.findIndex((s) => s.id === selSc.id) : -1;

    panel.querySelectorAll<HTMLElement>("[data-gh-sc-pick]").forEach((b) => {
      b.addEventListener("click", () => {
        if (Date.now() < suppressDragClickUntilMs) return;
        sectionsUi.selectedShortcutId = b.dataset.ghScPick || "";
        renderModule();
      });
      b.addEventListener("pointerdown", (e) => {
        const scId = b.dataset.ghScPick || "";
        const item = shortcuts.find((s) => s.id === scId);
        if (!item) return;
        startReorderPointerDrag(e, {
          items: shortcuts,
          itemId: scId,
          selector: "[data-gh-sc-pick]",
          datasetKey: "ghScPick",
          axis: "grid",
          pillLabel: item.label || item.id,
          onCommit: (_fromIdx, toIdx, moved) => {
            sectionsUi.selectedShortcutId = moved.id;
            dirty = true;
            setStatus(`Atalho "${moved.label}" movido para a tecla #${toIdx + 1}.`, false);
            renderModule();
          },
        });
      });
    });
    panel.querySelector("#gh-btn-sc-new")?.addEventListener("click", () => {
      const id = slugifyShortcutId("Nova tecla", shortcuts, null);
      shortcuts.push({ id, label: "Nova tecla", icon: "rocket", color: "#2ee0b6", action: "program", target: "", args: "", cwd: "", toggle: false, active: false, longPressId: "" });
      sectionsUi.selectedShortcutId = id;
      dirty = true;
      renderModule();
    });
    if (!selSc) return;
    panel.querySelector("#gh-btn-sc-prev")?.addEventListener("click", () => {
      if (selIdx > 0) { [shortcuts[selIdx - 1], shortcuts[selIdx]] = [shortcuts[selIdx], shortcuts[selIdx - 1]]; dirty = true; renderModule(); }
    });
    panel.querySelector("#gh-btn-sc-next")?.addEventListener("click", () => {
      if (selIdx < shortcuts.length - 1) { [shortcuts[selIdx + 1], shortcuts[selIdx]] = [shortcuts[selIdx], shortcuts[selIdx + 1]]; dirty = true; renderModule(); }
    });
    panel.querySelector("#gh-btn-sc-test")?.addEventListener("click", async () => {
      if (dirty) await persistCurrentConfig();
      try {
        const next = await testGadgetsShortcut(selSc.id);
        applyAuthoritativeSnapshot(next, false);
        setStatus(`Atalho "${selSc.label}" validado no Hub.`, false);
      } catch (err) {
        setStatus(`Erro ao testar atalho (${stableNativeErrorCode(err)}).`, true);
      }
    });
    panel.querySelector("#gh-btn-sc-del")?.addEventListener("click", () => {
      workingSnapshot.config.shortcuts = shortcuts.filter((s) => s.id !== selSc.id);
      dirty = true;
      reconcileSelection();
      renderModule();
    });
    panel.querySelector("#gh-inp-sc-label")?.addEventListener("change", (e) => { selSc.label = (e.target as HTMLInputElement).value.trim() || selSc.label; dirty = true; renderModule(); });
    panel.querySelectorAll<HTMLElement>("[data-gh-sc-icon]").forEach((b) =>
      b.addEventListener("click", () => { selSc.icon = b.dataset.ghScIcon || "terminal"; dirty = true; renderModule(); }),
    );
    panel.querySelectorAll<HTMLElement>("[data-gh-sc-color]").forEach((b) =>
      b.addEventListener("click", () => { selSc.color = b.dataset.ghScColor || "#2ee0b6"; dirty = true; renderModule(); }),
    );
    panel.querySelector("#gh-sel-sc-action")?.addEventListener("change", (e) => { selSc.action = (e.target as HTMLSelectElement).value as GadgetsShortcutAction; dirty = true; renderModule(); });
    panel.querySelector("#gh-inp-sc-target")?.addEventListener("change", (e) => { selSc.target = (e.target as HTMLInputElement).value; dirty = true; });
    panel.querySelector("#gh-sel-sc-preset")?.addEventListener("change", (e) => {
      const pr = GADGETS_SHORTCUT_PRESETS.find((x) => x.id === (e.target as HTMLSelectElement).value);
      if (!pr) return;
      Object.assign(selSc, { label: pr.label, icon: pr.icon, color: pr.color, action: pr.action, target: pr.target, args: pr.args, toggle: pr.toggle });
      dirty = true;
      renderModule();
    });
    panel.querySelector("#gh-inp-sc-args")?.addEventListener("change", (e) => { selSc.args = (e.target as HTMLInputElement).value; dirty = true; });
    panel.querySelector("#gh-inp-sc-cwd")?.addEventListener("change", (e) => { selSc.cwd = (e.target as HTMLInputElement).value; dirty = true; });
    panel.querySelector("#gh-chk-sc-toggle")?.addEventListener("change", (e) => { selSc.toggle = (e.target as HTMLInputElement).checked; if (!selSc.toggle) selSc.active = false; dirty = true; renderModule(); });
    panel.querySelector("#gh-sel-sc-longpress")?.addEventListener("change", (e) => { selSc.longPressId = (e.target as HTMLSelectElement).value; dirty = true; renderModule(); });
    panel.querySelector("#gh-inp-sc-id")?.addEventListener("change", (e) => {
      const nextId = slugifyShortcutId((e.target as HTMLInputElement).value, shortcuts, selSc.id);
      selSc.id = nextId;
      sectionsUi.selectedShortcutId = nextId;
      dirty = true;
      renderModule();
    });
  }

  function bindRulesEvents(): void {
    const rules = workingSnapshot.config.rules;
    panel.querySelectorAll<HTMLElement>("[data-gh-rule-preset]").forEach((b) =>
      b.addEventListener("click", () => {
        const pr = GADGETS_RULE_PRESET_DEFS.find((x) => x.key === b.dataset.ghRulePreset);
        if (!pr) return;
        rules.push({
          id: `r_${Date.now()}`,
          name: pr.name,
          enabled: true,
          when: pr.when,
          matchExpr: "",
          op: "",
          arg: "",
          forSec: 0,
          then: pr.then,
          pageId: workingSnapshot.config.pages[0]?.id ?? "home",
          shortcutId: workingSnapshot.config.shortcuts[0]?.id ?? "",
          pushKey: "onair",
          pushValue: "1",
          text: "{detail}",
          level: "warn",
          whileActive: pr.whileActive,
          days: "",
          during: "",
          cooldownMin: 0,
          priority: 5,
          countdownSec: null,
        });
        dirty = true;
        renderModule();
      }),
    );

    panel.querySelector("#gh-btn-rules-pause")?.addEventListener("click", async () => {
      const currentlyPaused = Boolean(workingSnapshot.rulesPausedUntilEpoch && workingSnapshot.rulesPausedUntilEpoch * 1000 > Date.now());
      try {
        const next = await toggleGadgetsRulesPause(!currentlyPaused);
        applyAuthoritativeSnapshot(next, true);
      } catch (err) {
        setStatus(`Falha ao pausar regras (${stableNativeErrorCode(err)}).`, true);
      }
    });

    panel.querySelectorAll<HTMLInputElement>("[data-gh-rule-enabled]").forEach((chk) =>
      chk.addEventListener("change", () => { rules[Number(chk.dataset.ghRuleEnabled)].enabled = chk.checked; dirty = true; renderModule(); }),
    );
    panel.querySelectorAll<HTMLElement>("[data-gh-rule-test]").forEach((btn) =>
      btn.addEventListener("click", async () => {
        if (dirty) await persistCurrentConfig();
        try {
          const next = await testGadgetsRule(btn.dataset.ghRuleTest || "");
          applyAuthoritativeSnapshot(next, false);
          setStatus("Regra testada no avaliador Rust.", false);
        } catch (err) {
          setStatus(`Falha ao testar regra (${stableNativeErrorCode(err)}).`, true);
        }
      }),
    );
    panel.querySelectorAll<HTMLElement>("[data-gh-rule-del]").forEach((btn) =>
      btn.addEventListener("click", () => { rules.splice(Number(btn.dataset.ghRuleDel), 1); dirty = true; renderModule(); }),
    );
    panel.querySelectorAll<HTMLSelectElement>("[data-gh-rule-when]").forEach((sel) =>
      sel.addEventListener("change", () => {
        const idx = Number(sel.dataset.ghRuleWhen);
        rules[idx].when = sel.value;
        rules[idx].arg = String(GADGETS_RULE_TRIGGERS[sel.value]?.def ?? "");
        dirty = true;
        renderModule();
      }),
    );
    panel.querySelectorAll<HTMLSelectElement>("[data-gh-rule-then]").forEach((sel) =>
      sel.addEventListener("change", () => { rules[Number(sel.dataset.ghRuleThen)].then = sel.value as GadgetsRuleActionKind; dirty = true; renderModule(); }),
    );
    panel.querySelectorAll<HTMLSelectElement>("[data-gh-rule-page]").forEach((sel) =>
      sel.addEventListener("change", () => { rules[Number(sel.dataset.ghRulePage)].pageId = sel.value; dirty = true; }),
    );
    panel.querySelectorAll<HTMLSelectElement>("[data-gh-rule-shortcut]").forEach((sel) =>
      sel.addEventListener("change", () => { rules[Number(sel.dataset.ghRuleShortcut)].shortcutId = sel.value; dirty = true; }),
    );
    panel.querySelectorAll<HTMLInputElement>("[data-gh-rule-field]").forEach((inp) =>
      inp.addEventListener("change", () => {
        const idx = Number(inp.dataset.ghRidx);
        const key = inp.dataset.ghRuleField as "name" | "matchExpr" | "arg" | "text" | "pushKey" | "pushValue" | "during";
        rules[idx][key] = inp.value;
        dirty = true;
      }),
    );
    panel.querySelectorAll<HTMLInputElement>("[data-gh-rule-num]").forEach((inp) =>
      inp.addEventListener("change", () => {
        const idx = Number(inp.dataset.ghRidx);
        if (inp.dataset.ghRuleNum === "cooldownMin") rules[idx].cooldownMin = Number(inp.value) || 0;
        else rules[idx].arg = inp.value;
        dirty = true;
      }),
    );
    panel.querySelectorAll<HTMLElement>("[data-gh-rule-day]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const [idxRaw, dayId] = (btn.dataset.ghRuleDay || "0:mon").split(":");
        const r = rules[Number(idxRaw)];
        const cur = r.days ? r.days.split(",").filter(Boolean) : GADGETS_RULE_DAYS.map(([d]) => d);
        const next = cur.includes(dayId) ? cur.filter((x) => x !== dayId) : [...cur, dayId];
        r.days = next.length === 0 || next.length === GADGETS_RULE_DAYS.length ? "" : next.join(",");
        dirty = true;
        renderModule();
      }),
    );
  }

  function bindWebhooksEvents(): void {
    panel.querySelector("#gh-btn-wh-notify")?.addEventListener("click", async () => {
      try { applyAuthoritativeSnapshot(await pushGadgetsWebhookTest("notify"), true); setStatus("Notificação de teste registrada.", false); }
      catch (err) { setStatus(`Erro webhook (${stableNativeErrorCode(err)}).`, true); }
    });
    panel.querySelector("#gh-btn-wh-demo")?.addEventListener("click", async () => {
      try { applyAuthoritativeSnapshot(await pushGadgetsWebhookTest("demo"), true); setStatus("Valor \"demo\" atualizado.", false); }
      catch (err) { setStatus(`Erro webhook (${stableNativeErrorCode(err)}).`, true); }
    });
    panel.querySelector("#gh-btn-wh-refresh")?.addEventListener("click", () => void refreshFromBackend());
    panel.querySelector("#gh-btn-wh-lan-toggle")?.addEventListener("click", async () => {
      const nextLan = !workingSnapshot.config.general.webhookLanEnabled;
      try {
        const snap = await setGadgetsWebhookLan(nextLan, workingSnapshot.config.general.webhookPort);
        sectionsUi.qrTicket = null;
        applyAuthoritativeSnapshot(snap, true);
        workingSnapshot.config.general.webhookLanEnabled = nextLan;
        setStatus(nextLan ? "Servidor HTTPS TLS LAN ativado na porta configurada." : "Servidor HTTPS LAN desligado (somente localhost).", false);
      } catch (err) {
        setStatus(`Falha ao alternar LAN TLS (${stableNativeErrorCode(err)}).`, true);
      }
    });
    panel.querySelector("#gh-btn-wh-pair-qr")?.addEventListener("click", async () => {
      try {
        sectionsUi.qrTicket = await issueGadgetsQrPairingTicket();
        setStatus("QR Code de login direto emitido por 120s (uso único). Aponte o celular.", false);
        renderModule();
      } catch (err) {
        setStatus(`Falha ao gerar QR de pareamento (${stableNativeErrorCode(err)}).`, true);
      }
    });
    panel.querySelectorAll<HTMLElement>("[data-gh-qr-mode]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const mode = btn.dataset.ghQrMode === "web" ? "web" : "android";
        sectionsUi.qrMode = mode;
        renderModule();
      }),
    );
    panel.querySelector("#gh-btn-wh-copy-key")?.addEventListener("click", async () => {
      try {
        await copyGadgetsWebhookToken();
        setStatus("Chave Bearer copiada direto para o Clipboard Windows (excluída do histórico).", false);
      } catch (err) {
        setStatus(`Falha ao copiar do Cofre (${stableNativeErrorCode(err)}).`, true);
      }
    });
    panel.querySelector("#gh-btn-wh-rotate")?.addEventListener("click", async () => {
      try {
        sectionsUi.qrTicket = null;
        applyAuthoritativeSnapshot(await rotateGadgetsWebhookToken(), true);
        setStatus("Nova chave Bearer gerada no Cofre Windows (sessões QR antigas revogadas).", false);
      } catch (err) {
        setStatus(`Falha ao rotacionar no Cofre (${stableNativeErrorCode(err)}).`, true);
      }
    });
    panel.querySelector("#gh-btn-wh-clear")?.addEventListener("click", async () => {
      try {
        applyAuthoritativeSnapshot(await deleteGadgetsWebhookValue(null), true);
        setStatus("Todos os valores webhook em memória foram removidos.", false);
      } catch (err) {
        setStatus(`Falha ao limpar valores (${stableNativeErrorCode(err)}).`, true);
      }
    });
    panel.querySelectorAll<HTMLElement>("[data-gh-wh-del]").forEach((btn) =>
      btn.addEventListener("click", async () => {
        const key = btn.dataset.ghWhDel || "";
        try {
          applyAuthoritativeSnapshot(await deleteGadgetsWebhookValue(key), true);
          setStatus(`Chave "${key}" removida.`, false);
        } catch (err) {
          setStatus(`Falha ao remover chave (${stableNativeErrorCode(err)}).`, true);
        }
      }),
    );
    panel.querySelectorAll<HTMLElement>("[data-gh-wh-copy], [data-gh-wh-copy-raw]").forEach((btn) =>
      btn.addEventListener("click", () => {
        try { navigator.clipboard?.writeText(btn.textContent || ""); } catch { /* opcional */ }
        setStatus("Exemplo copiado para a área de transferência.", false);
      }),
    );
  }

  function bindGeneralEvents(): void {
    const g = workingSnapshot.config.general;
    panel.querySelectorAll<HTMLElement>("[data-gh-gen-cat]").forEach((b) =>
      b.addEventListener("click", () => { sectionsUi.generalCategory = b.dataset.ghGenCat || "all"; renderModule(); }),
    );
    panel.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[data-gh-gen-str]").forEach((el) =>
      el.addEventListener("change", () => {
        const [grp, field] = (el.dataset.ghGenStr || "").split(".");
        if (grp === "display") (g.display as unknown as Record<string, unknown>)[field] = el.value;
        if (grp === "companion") (g.companion as unknown as Record<string, unknown>)[field] = el.value;
        dirty = true;
        renderModule();
      }),
    );
    panel.querySelectorAll<HTMLInputElement>("[data-gh-gen-num]").forEach((el) =>
      el.addEventListener("change", () => {
        const [, field] = (el.dataset.ghGenNum || "").split(".");
        (g.display as unknown as Record<string, unknown>)[field] = Number(el.value) || 0;
        dirty = true;
        renderModule();
      }),
    );
    panel.querySelectorAll<HTMLInputElement>("[data-gh-gen-bool]").forEach((el) =>
      el.addEventListener("change", () => {
        const [grp, field] = (el.dataset.ghGenBool || "").split(".");
        if (grp === "display") (g.display as unknown as Record<string, unknown>)[field] = el.checked;
        if (grp === "companion") (g.companion as unknown as Record<string, unknown>)[field] = el.checked;
        dirty = true;
        renderModule();
      }),
    );
    panel.querySelectorAll<HTMLInputElement>("[data-gh-gen-top]").forEach((el) =>
      el.addEventListener("change", () => { (g as unknown as Record<string, unknown>)[el.dataset.ghGenTop || ""] = el.value; dirty = true; }),
    );
    panel.querySelectorAll<HTMLInputElement>("[data-gh-gen-topnum]").forEach((el) =>
      el.addEventListener("change", () => { (g as unknown as Record<string, unknown>)[el.dataset.ghGenTopnum || ""] = Number(el.value) || 9475; dirty = true; }),
    );
    panel.querySelectorAll<HTMLInputElement>("[data-gh-gen-topbool]").forEach((el) =>
      el.addEventListener("change", () => { (g as unknown as Record<string, unknown>)[el.dataset.ghGenTopbool || ""] = el.checked; dirty = true; }),
    );
    if (!g.ai) g.ai = makeDefaultAiConfig();
    panel.querySelectorAll<HTMLInputElement>("[data-gh-ai-bool]").forEach((el) =>
      el.addEventListener("change", () => {
        const key = el.dataset.ghAiBool as keyof typeof g.ai;
        if (key && key !== "quotaDisplay") {
          g.ai[key] = el.checked;
          dirty = true;
          renderModule();
        }
      }),
    );
    panel.querySelector<HTMLSelectElement>("#gh-sel-ai-quota-mode")?.addEventListener("change", (ev) => {
      const target = ev.currentTarget as HTMLSelectElement;
      g.ai.quotaDisplay = target.value === "used" ? "used" : "remaining";
      dirty = true;
      renderModule();
    });
    panel.querySelector("#gh-btn-ai-refresh")?.addEventListener("click", async () => {
      try {
        setStatus("Consultando CLIs locais e GitHub CLI...", false);
        sectionsUi.aiHookFeedback = "Consultando CLIs locais e GitHub CLI...";
        sectionsUi.aiHookFeedbackIsError = false;
        applyAuthoritativeSnapshot(await refreshGadgetsAiTelemetry(), true);
        sectionsUi.aiHookFeedback = "Telemetria de IA e GitHub atualizada.";
        setStatus("Telemetria de IA e GitHub atualizada.", false);
      } catch (err) {
        const msg = `Falha ao atualizar IA (${stableNativeErrorCode(err)}).`;
        sectionsUi.aiHookFeedback = msg;
        sectionsUi.aiHookFeedbackIsError = true;
        setStatus(msg, true);
        renderModule();
      }
    });
    panel.querySelectorAll<HTMLElement>("[data-gh-ai-hook-preview]").forEach((btn) =>
      btn.addEventListener("click", async () => {
        const prov = btn.dataset.ghAiHookPreview as "claude" | "codex" | "antigravity";
        if (!prov) return;
        sectionsUi.aiHookBusyProvider = prov;
        sectionsUi.aiHookFeedback = "";
        sectionsUi.aiHookFeedbackIsError = false;
        renderModule();
        try {
          sectionsUi.aiHookPreview = await previewGadgetsAiHookInstall(prov);
          sectionsUi.aiHookFeedback = `Prévia de diff carregada para ${prov}.`;
          setStatus(sectionsUi.aiHookFeedback, false);
        } catch (err) {
          sectionsUi.aiHookFeedback = `Falha ao gerar prévia de hooks (${stableNativeErrorCode(err)}).`;
          sectionsUi.aiHookFeedbackIsError = true;
          setStatus(sectionsUi.aiHookFeedback, true);
        } finally {
          sectionsUi.aiHookBusyProvider = "";
          renderModule();
        }
      }),
    );
    panel.querySelectorAll<HTMLElement>("[data-gh-ai-hook-install]").forEach((btn) =>
      btn.addEventListener("click", async () => {
        const prov = btn.dataset.ghAiHookInstall as "claude" | "codex" | "antigravity";
        if (!prov) return;
        sectionsUi.aiHookBusyProvider = prov;
        sectionsUi.aiHookFeedback = `Instalando hooks em ${prov}...`;
        sectionsUi.aiHookFeedbackIsError = false;
        renderModule();
        try {
          const snap = await installGadgetsAiHooks(prov);
          sectionsUi.aiHookPreview = null;
          sectionsUi.aiHookFeedback = `Hooks opt-in instalados com backup em ${prov}.`;
          sectionsUi.aiHookFeedbackIsError = false;
          applyAuthoritativeSnapshot(snap, true);
          setStatus(sectionsUi.aiHookFeedback, false);
          announce(`Hooks instalados em ${prov}.`);
        } catch (err) {
          sectionsUi.aiHookFeedback = `Falha ao instalar hooks (${stableNativeErrorCode(err)}).`;
          sectionsUi.aiHookFeedbackIsError = true;
          setStatus(sectionsUi.aiHookFeedback, true);
        } finally {
          sectionsUi.aiHookBusyProvider = "";
          renderModule();
        }
      }),
    );
    panel.querySelectorAll<HTMLElement>("[data-gh-ai-hook-uninstall]").forEach((btn) =>
      btn.addEventListener("click", async () => {
        const prov = btn.dataset.ghAiHookUninstall as "claude" | "codex" | "antigravity";
        if (!prov) return;
        sectionsUi.aiHookBusyProvider = prov;
        sectionsUi.aiHookFeedback = `Removendo hooks de ${prov}...`;
        sectionsUi.aiHookFeedbackIsError = false;
        renderModule();
        try {
          const snap = await uninstallGadgetsAiHooks(prov);
          sectionsUi.aiHookPreview = null;
          sectionsUi.aiHookFeedback = `Hooks do Tokibi removidos de ${prov} preservando terceiros.`;
          sectionsUi.aiHookFeedbackIsError = false;
          applyAuthoritativeSnapshot(snap, true);
          setStatus(sectionsUi.aiHookFeedback, false);
        } catch (err) {
          sectionsUi.aiHookFeedback = `Falha ao remover hooks (${stableNativeErrorCode(err)}).`;
          sectionsUi.aiHookFeedbackIsError = true;
          setStatus(sectionsUi.aiHookFeedback, true);
        } finally {
          sectionsUi.aiHookBusyProvider = "";
          renderModule();
        }
      }),
    );
    panel.querySelector("#gh-btn-ai-preview-close")?.addEventListener("click", () => {
      sectionsUi.aiHookPreview = null;
      renderModule();
    });
    panel.querySelectorAll<HTMLInputElement>("[data-gh-dev-name]").forEach((el) =>
      el.addEventListener("change", () => { g.devices[Number(el.dataset.ghDevName)].name = el.value; dirty = true; }),
    );
    panel.querySelectorAll<HTMLInputElement>("[data-gh-dev-all]").forEach((el) =>
      el.addEventListener("change", () => { g.devices[Number(el.dataset.ghDevAll)].showAllPages = el.checked; dirty = true; }),
    );

    panel.querySelectorAll<HTMLInputElement>("[data-gh-opt-range]").forEach((rangeEl) => {
      const field = rangeEl.dataset.ghOptRange || "";
      rangeEl.addEventListener("input", () => {
        const val = Number(rangeEl.value) || 0;
        (g.display as unknown as Record<string, unknown>)[field] = val;
        if (field === "radius") g.display.cornerRadius = val;
        const lbl = panel.querySelector<HTMLElement>(`[data-gh-opt-val="${field}"]`);
        if (lbl) lbl.textContent = `${val} px`;
        dirty = true;
      });
    });

    panel.querySelectorAll<HTMLInputElement>("[data-gh-opt-inherit]").forEach((chk) => {
      const field = chk.dataset.ghOptInherit || "";
      const fallback = Number(chk.dataset.ghOptDefault) || 0;
      chk.addEventListener("change", () => {
        const nextVal = chk.checked ? null : fallback;
        (g.display as unknown as Record<string, unknown>)[field] = nextVal;
        dirty = true;
        renderModule();
      });
    });

    panel.querySelectorAll<HTMLElement>("[data-gh-accent-preset]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const hex = btn.dataset.ghAccentPreset || "#2ee0b6";
        g.display.accent = hex;
        dirty = true;
        renderModule();
      }),
    );

    panel.querySelector("#gh-btn-app-reset")?.addEventListener("click", () => {
      const defs = makeDefaultDisplayConfig();
      g.display = {
        ...g.display,
        surface: defs.surface,
        font: defs.font,
        cornerRadius: defs.cornerRadius,
        fontSize: defs.fontSize,
        radius: defs.radius,
        widgetGap: defs.widgetGap,
        widgetPadding: defs.widgetPadding,
        pagePadding: defs.pagePadding,
        border: defs.border,
        shadow: defs.shadow,
        previewPageId: "",
      };
      dirty = true;
      setStatus("Aparência global restaurada para os valores padrão.", false);
      renderModule();
    });

    panel.querySelector("#gh-btn-app-jump-preview")?.addEventListener("click", () => {
      const targetId = g.display.previewPageId.trim();
      if (targetId && workingSnapshot.config.pages.some((p) => p.id === targetId)) {
        activePageId = targetId;
        void setGadgetsActivePage(activePageId).catch(() => {});
      }
      section = "paginas";
      editorMode = "preview";
      previewUi.device = "android";
      reconcileSelection();
      renderModule();
    });

    const pingHostInp = panel.querySelector<HTMLInputElement>("#gh-inp-ping-host");
    pingHostInp?.addEventListener("input", () => {
      g.ping.host = pingHostInp.value;
      dirty = true;
    });
    pingHostInp?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        panel.querySelector<HTMLButtonElement>("#gh-btn-ping-apply")?.click();
      }
    });

    panel.querySelectorAll<HTMLElement>("[data-gh-ping-preset]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const nextHost = btn.dataset.ghPingPreset ?? "";
        g.ping.host = nextHost;
        if (pingHostInp) pingHostInp.value = nextHost;
        dirty = true;
        void persistCurrentConfig();
      }),
    );

    panel.querySelector("#gh-btn-ping-apply")?.addEventListener("click", () => {
      const check = validatePingHostInput(pingHostInp?.value ?? g.ping.host);
      if (!check.ok) {
        setStatus(check.message || "Host de ping inválido.", true);
        return;
      }
      g.ping.host = check.normalized;
      if (pingHostInp) pingHostInp.value = check.normalized;
      dirty = true;
      void persistCurrentConfig();
    });

    panel.querySelector("#gh-btn-ping-auto-adapters")?.addEventListener("click", () => {
      g.ping.selectedAdapters = [];
      dirty = true;
      void persistCurrentConfig();
    });

    panel.querySelectorAll<HTMLInputElement>("[data-gh-ping-adapter]").forEach((chk) =>
      chk.addEventListener("change", () => {
        const id = chk.dataset.ghPingAdapter || "";
        const name = chk.dataset.ghAdapterName || "";
        const filtered = g.ping.selectedAdapters.filter(
          (item) => item.toLowerCase() !== id.toLowerCase() && item.toLowerCase() !== name.toLowerCase(),
        );
        if (chk.checked && id) {
          filtered.push(id);
        }
        g.ping.selectedAdapters = filtered;
        dirty = true;
        renderModule();
      }),
    );

    const wxQueryInp = panel.querySelector<HTMLInputElement>("#gh-inp-wx-query");
    const wxCityInp = panel.querySelector<HTMLInputElement>("#gh-inp-wx-city");
    const wxLatInp = panel.querySelector<HTMLInputElement>("#gh-inp-wx-lat");
    const wxLonInp = panel.querySelector<HTMLInputElement>("#gh-inp-wx-lon");
    const wxUnitSel = panel.querySelector<HTMLSelectElement>("#gh-sel-wx-unit");
    const wxModelSel = panel.querySelector<HTMLSelectElement>("#gh-sel-wx-model");

    wxQueryInp?.addEventListener("input", () => { sectionsUi.weatherQuery = wxQueryInp.value; });
    wxQueryInp?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        panel.querySelector<HTMLButtonElement>("#gh-btn-wx-search")?.click();
      }
    });

    wxCityInp?.addEventListener("change", () => {
      g.weather.city = wxCityInp.value.trim() || g.weather.city;
      g.weather.mode = "manual";
      dirty = true;
      setStatus("Nome exibido de clima alterado; clique em Aplicar clima agora ou Salvar.", false);
    });
    wxLatInp?.addEventListener("change", () => {
      const parsed = Number(wxLatInp.value);
      if (Number.isFinite(parsed) && parsed >= -90 && parsed <= 90) {
        g.weather.latitude = parsed;
        g.weather.mode = "manual";
        dirty = true;
      }
    });
    wxLonInp?.addEventListener("change", () => {
      const parsed = Number(wxLonInp.value);
      if (Number.isFinite(parsed) && parsed >= -180 && parsed <= 180) {
        g.weather.longitude = parsed;
        g.weather.mode = "manual";
        dirty = true;
      }
    });
    wxUnitSel?.addEventListener("change", () => {
      g.weather.temperatureUnit = wxUnitSel.value === "fahrenheit" ? "fahrenheit" : "celsius";
      dirty = true;
    });
    wxModelSel?.addEventListener("change", () => {
      const v = wxModelSel.value;
      if (v === "gfs_seamless" || v === "ecmwf_ifs025" || v === "icon_seamless" || v === "ukmo_seamless" || v === "auto") {
        g.weather.forecastModel = v;
        dirty = true;
      }
    });

    const applyWeatherPreferencesNow = async (mode: "auto" | "manual", statusPrefix: string) => {
      const cityName = (wxCityInp?.value ?? g.weather.city).trim();
      const lat = Number(wxLatInp?.value ?? g.weather.latitude);
      const lon = Number(wxLonInp?.value ?? g.weather.longitude);
      const unit: WeatherTemperatureUnit = (wxUnitSel?.value ?? g.weather.temperatureUnit) === "fahrenheit" ? "fahrenheit" : "celsius";
      const rawModel = (wxModelSel?.value ?? g.weather.forecastModel) as WeatherForecastModel;
      if (mode === "manual") {
        if (cityName.length < 2 || !Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) {
          setStatus("Informe nome válido (>= 2 caracteres) e Latitude/Longitude dentro dos limites terrestres.", true);
          return;
        }
        g.weather = { ...g.weather, mode: "manual", city: cityName, latitude: lat, longitude: lon, temperatureUnit: unit, forecastModel: rawModel };
      } else {
        g.weather = { ...g.weather, mode: "auto", temperatureUnit: unit, forecastModel: rawModel };
      }
      try {
        const wsnap = await setWeatherPreferences({
          mode,
          city: mode === "manual"
            ? { name: g.weather.city, region: g.weather.region, countryCode: g.weather.countryCode, latitude: g.weather.latitude, longitude: g.weather.longitude }
            : null,
          temperatureUnit: unit,
          forecastModel: rawModel,
          refreshNow: true,
        });
        applyWeatherSnapshotUpdate(wsnap);
        setStatus(statusPrefix, false);
        announce(statusPrefix);
      } catch (err) {
        setStatus(`Falha ao aplicar configurações de clima (${stableNativeErrorCode(err)}).`, true);
      }
    };

    panel.querySelector("#gh-btn-wx-search")?.addEventListener("click", async () => {
      const q = (wxQueryInp?.value ?? sectionsUi.weatherQuery).trim();
      sectionsUi.weatherQuery = q;
      if (q.length < 2) {
        sectionsUi.weatherSearchStatus = "Digite pelo menos 2 letras para buscar no Open-Meteo.";
        sectionsUi.weatherResults = [];
        renderModule();
        return;
      }
      sectionsUi.weatherSearchStatus = "Pesquisando cidades no Open-Meteo...";
      sectionsUi.weatherResults = [];
      renderModule();
      try {
        const results = await searchWeatherCities(q);
        sectionsUi.weatherResults = results;
        sectionsUi.weatherSearchStatus = results.length > 0
          ? `${results.length} cidade(s) encontrada(s) — clique na sua cidade para aplicar.`
          : "Nenhuma cidade encontrada no Open-Meteo para essa busca.";
        renderModule();
      } catch (err) {
        sectionsUi.weatherSearchStatus = `Erro na busca Open-Meteo (${stableNativeErrorCode(err)}).`;
        renderModule();
      }
    });

    panel.querySelectorAll<HTMLElement>("[data-gh-wx-pick]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const cand = sectionsUi.weatherResults[Number(btn.dataset.ghWxPick)];
        if (!cand) return;
        g.weather = {
          ...g.weather,
          mode: "manual",
          city: cand.name,
          region: cand.region,
          countryCode: cand.countryCode,
          latitude: cand.latitude,
          longitude: cand.longitude,
        };
        if (wxCityInp) wxCityInp.value = cand.name;
        if (wxLatInp) wxLatInp.value = cand.latitude.toFixed(4);
        if (wxLonInp) wxLonInp.value = cand.longitude.toFixed(4);
        sectionsUi.weatherResults = [];
        sectionsUi.weatherSearchStatus = `Cidade selecionada: ${cand.name} (${cand.latitude.toFixed(4)}, ${cand.longitude.toFixed(4)}).`;
        void applyWeatherPreferencesNow("manual", `Clima definido para ${cand.name}; consultando Open-Meteo...`);
      }),
    );

    panel.querySelector("#gh-btn-wx-auto")?.addEventListener("click", () => {
      sectionsUi.weatherResults = [];
      sectionsUi.weatherSearchStatus = "Consultando localização automática por IP...";
      void applyWeatherPreferencesNow("auto", "Localização automática por IP reativada no Clima.");
    });

    panel.querySelector("#gh-btn-wx-refresh")?.addEventListener("click", async () => {
      try {
        const wsnap = await refreshWeather();
        applyWeatherSnapshotUpdate(wsnap);
        setStatus("Atualização imediata do Open-Meteo solicitada.", false);
      } catch (err) {
        setStatus(`Falha ao atualizar Open-Meteo (${stableNativeErrorCode(err)}).`, true);
      }
    });

    panel.querySelector("#gh-btn-wx-apply")?.addEventListener("click", () => {
      void applyWeatherPreferencesNow("manual", "Configurações manuais de Clima aplicadas e sincronizadas.");
    });

    const adbPathInp = panel.querySelector<HTMLInputElement>("#gh-inp-adb-path");
    const adbSerialSel = panel.querySelector<HTMLSelectElement>("#gh-sel-adb-serial");
    const adbPortInp = panel.querySelector<HTMLInputElement>("#gh-inp-adb-port");
    const adbAutoOpenChk = panel.querySelector<HTMLInputElement>("#gh-chk-adb-auto-open");
    const esp32TransportSel = panel.querySelector<HTMLSelectElement>("#gh-sel-esp32-transport");
    const esp32PortSel = panel.querySelector<HTMLSelectElement>("#gh-sel-esp32-port");
    const esp32PortInp = panel.querySelector<HTMLInputElement>("#gh-inp-esp32-port");
    const esp32BaudSel = panel.querySelector<HTMLSelectElement>("#gh-sel-esp32-baud");
    const esp32HostInp = panel.querySelector<HTMLInputElement>("#gh-inp-esp32-host");
    const esp32TcpInp = panel.querySelector<HTMLInputElement>("#gh-inp-esp32-tcp");
    const esp32FmtSel = panel.querySelector<HTMLSelectElement>("#gh-sel-esp32-fmt");

    adbPathInp?.addEventListener("input", () => {
      g.connection.adbPath = adbPathInp.value;
      dirty = true;
    });
    adbSerialSel?.addEventListener("change", () => {
      g.connection.selectedAdbSerial = adbSerialSel.value.trim();
      dirty = true;
    });
    adbPortInp?.addEventListener("change", () => {
      const rawPort = Math.round(Number(adbPortInp.value) || 0);
      g.connection.adbReversePort = rawPort <= 0 ? 0 : Math.max(1024, Math.min(65534, rawPort));
      dirty = true;
    });
    adbAutoOpenChk?.addEventListener("change", () => {
      g.connection.adbAutoOpenUrl = adbAutoOpenChk.checked;
      dirty = true;
    });

    esp32TransportSel?.addEventListener("change", () => {
      const v = esp32TransportSel.value;
      if (v === "auto" || v === "serial" || v === "wifi") {
        g.connection.esp32Transport = v;
        dirty = true;
      }
    });
    esp32PortSel?.addEventListener("change", () => {
      g.connection.esp32SerialPort = esp32PortSel.value.trim().toUpperCase();
      if (esp32PortInp) esp32PortInp.value = g.connection.esp32SerialPort;
      dirty = true;
    });
    esp32PortInp?.addEventListener("input", () => {
      g.connection.esp32SerialPort = esp32PortInp.value.trim().toUpperCase();
      dirty = true;
    });
    esp32BaudSel?.addEventListener("change", () => {
      const baud = Number(esp32BaudSel.value) || 921600;
      g.connection.esp32BaudRate = baud;
      dirty = true;
    });
    esp32HostInp?.addEventListener("input", () => {
      g.connection.esp32WifiHost = esp32HostInp.value.trim();
      dirty = true;
    });
    esp32TcpInp?.addEventListener("change", () => {
      const port = Number(esp32TcpInp.value) || 9480;
      g.connection.esp32WifiPort = Math.max(1024, Math.min(65535, Math.round(port)));
      dirty = true;
    });
    esp32FmtSel?.addEventListener("change", () => {
      g.connection.esp32FrameFormat = esp32FmtSel.value === "state_json" ? "state_json" : "rgb565_full";
      dirty = true;
    });

    // Valida localmente e persiste configurações das bridges antes de acionar comandos nativos ADB / ESP32-S3.
    const validateAndSaveBridgeConfig = async (
      scope: "probe" | "adb" | "esp32",
    ): Promise<boolean> => {
      const rawAdb = adbPathInp?.value ?? g.connection.adbPath;
      const adbCheck = validateAdbPathInput(rawAdb);
      if (!adbCheck.ok) {
        setStatus(adbCheck.message || "Caminho do adb.exe inválido.", true);
        return false;
      }
      g.connection.adbPath = adbCheck.normalized;
      if (adbPathInp) adbPathInp.value = adbCheck.normalized;

      const rawCom = esp32PortInp?.value ?? g.connection.esp32SerialPort;
      const comCheck = validateSerialPortInput(rawCom);
      if (!comCheck.ok) {
        setStatus(comCheck.message || "Porta Serial COM inválida.", true);
        return false;
      }
      g.connection.esp32SerialPort = comCheck.normalized;
      if (esp32PortInp) esp32PortInp.value = comCheck.normalized;

      const rawEspHost = (esp32HostInp?.value ?? g.connection.esp32WifiHost).trim();
      if (rawEspHost.length > 0) {
        const hostCheck = validatePingHostInput(rawEspHost);
        if (!hostCheck.ok) {
          setStatus(hostCheck.message || "Host Wi-Fi do ESP32-S3 inválido.", true);
          return false;
        }
        g.connection.esp32WifiHost = hostCheck.normalized;
        if (esp32HostInp) esp32HostInp.value = hostCheck.normalized;
      } else if (scope === "esp32" && g.connection.esp32Transport === "wifi") {
        setStatus("Informe o IP ou host .local do ESP32-S3 para envio via Wi-Fi.", true);
        return false;
      }

      if (!dirty) {
        return true;
      }
      try {
        const saved = await saveGadgetsHubConfig(workingSnapshot.config);
        dirty = false;
        applyAuthoritativeSnapshot(saved, false);
        return true;
      } catch (err) {
        setStatus(`Falha ao salvar configuração das bridges (${stableNativeErrorCode(err)}).`, true);
        return false;
      }
    };

    /** Formata erros fechados da ponte USB ADB com instrução objetiva e código estável.
     * @param err Rejeição recebida do backend Tauri (entrada).
     * @returns Mensagem legível em português contendo o código técnico quando disponível.
     */
    const formatAdbBridgeError = (err: unknown): string => {
      const code = stableNativeErrorCode(err);
      switch (code) {
        case "adb_executable_not_found":
          return "adb.exe não encontrado neste Windows (instale o Android Platform Tools ou informe o caminho do adb.exe) [adb_executable_not_found].";
        case "adb_device_unauthorized":
          return "Celular aguardando autorização USB: aceite 'Permitir depuração USB' na tela do Android [adb_device_unauthorized].";
        case "adb_no_online_device":
          return "Nenhum aparelho Android pronto em depuração USB; confira cabo de dados e Depuração USB [adb_no_online_device].";
        case "android_apk_not_built":
          return "APK tokibi-companion.apk não encontrado nos recursos locais [android_apk_not_built].";
        default:
          return code ? `Falha na ponte USB ADB (${code}).` : "Falha na ponte USB ADB.";
      }
    };

    const runBridgeProbe = async (originLabel: string) => {
      if (!(await validateAndSaveBridgeConfig("probe"))) return;
      try {
        const next = await probeGadgetsDeviceBridges();
        applyAuthoritativeSnapshot(next, false);
        const adbCount = next.deviceBridges.adbDevices.length;
        const comCount = next.deviceBridges.serialPorts.length;
        if (!next.deviceBridges.adbAvailable) {
          const msg = `adb.exe não encontrado neste PC (${comCount} porta(s) COM). Instale o Android Platform Tools ou informe o caminho do adb.exe [${next.deviceBridges.adbLastErrorCode || "adb_executable_not_found"}].`;
          setStatus(msg, true);
          announce(msg);
          return;
        }
        const hasUnauthorized = next.deviceBridges.adbDevices.some((d) => d.state === "unauthorized");
        const msg = hasUnauthorized
          ? `${originLabel}: ${adbCount} aparelho(s) ADB (aceite 'Permitir depuração USB' no celular) e ${comCount} porta(s) COM.`
          : `${originLabel}: ${adbCount} aparelho(s) ADB e ${comCount} porta(s) COM detectados.`;
        setStatus(msg, hasUnauthorized);
        announce(msg);
      } catch (err) {
        setStatus(`Falha ao detectar aparelhos externos (${stableNativeErrorCode(err) || "erro_desconhecido"}).`, true);
      }
    };

    panel.querySelector("#gh-btn-bridge-probe")?.addEventListener("click", () => {
      void runBridgeProbe("Diagnóstico USB ADB + Serial COM atualizado");
    });
    panel.querySelector("#gh-btn-bridge-probe-com")?.addEventListener("click", () => {
      void runBridgeProbe("Portas Serial COM atualizadas");
    });

    const runAdbSync = async (openOnDevice: boolean) => {
      if (!(await validateAndSaveBridgeConfig("adb"))) return;
      try {
        const next = await syncGadgetsAdbDevice(activePageId, openOnDevice);
        applyAuthoritativeSnapshot(next, false);
        const targetPort = next.config.general.connection.adbReversePort || g.connection.adbReversePort || g.webhookPort;
        const msg = openOnDevice
          ? `Túnel ADB reverse tcp:${targetPort} ativo e página "${activePageId}" aberta no Android.`
          : `Túnel ADB reverse tcp:${targetPort} pareado com o Android 12×6.`;
        setStatus(msg, false);
        announce(msg);
      } catch (err) {
        setStatus(formatAdbBridgeError(err), true);
      }
    };

    panel.querySelector("#gh-btn-adb-sync")?.addEventListener("click", () => {
      void runAdbSync(Boolean(g.connection.adbAutoOpenUrl));
    });
    panel.querySelector("#gh-btn-adb-push-open")?.addEventListener("click", () => {
      void runAdbSync(true);
    });
    panel.querySelector("#gh-btn-adb-install-apk")?.addEventListener("click", async () => {
      if (!(await validateAndSaveBridgeConfig("adb"))) return;
      setStatus("Instalando Tokibi Companion (.apk) no aparelho USB via ADB...", false);
      try {
        const next = await installGadgetsAndroidApk();
        applyAuthoritativeSnapshot(next, false);
        const msg = "APK com.tokibi.companion instalado no Android com sucesso.";
        setStatus(msg, false);
        announce(msg);
      } catch (err) {
        setStatus(formatAdbBridgeError(err), true);
      }
    });

    panel.querySelector("#gh-btn-esp32-push")?.addEventListener("click", async () => {
      if (!(await validateAndSaveBridgeConfig("esp32"))) return;
      try {
        const fmt = g.connection.esp32FrameFormat === "state_json" ? "state_json" : "rgb565_full";
        const next = await pushGadgetsEsp32Frame(activePageId, fmt);
        applyAuthoritativeSnapshot(next, false);
        const kb = (next.deviceBridges.esp32LastBytes / 1024).toFixed(1);
        const target = next.deviceBridges.esp32LastTarget || g.connection.esp32SerialPort || g.connection.esp32WifiHost;
        const msg = `Quadro ESP32 (${fmt}, ${kb} KB) enviado via ${next.deviceBridges.esp32LastTransport || g.connection.esp32Transport} → ${target}.`;
        setStatus(msg, false);
        announce(msg);
      } catch (err) {
        setStatus(`Falha no envio ESP32-S3 (${stableNativeErrorCode(err)}).`, true);
      }
    });
  }

  function bindAdvancedEvents(): void {
    panel.querySelector("#gh-btn-adv-apply")?.addEventListener("click", async () => {
      const raw = panel.querySelector<HTMLTextAreaElement>("#gh-inp-adv-json")?.value ?? "";
      try {
        const next = await applyGadgetsHubJson(raw);
        sectionsUi.advancedJsonErr = "";
        dirty = false;
        applyAuthoritativeSnapshot(next, false);
        setStatus("JSON validado no Core Rust e persistido.", false);
      } catch (err) {
        sectionsUi.advancedJsonErr = `Erro ao aplicar JSON (${stableNativeErrorCode(err)}).`;
        renderModule();
      }
    });
  }

  function bindMapEvents(): void {
    panel.querySelector("#gh-inp-map-search")?.addEventListener("input", (e) => {
      sectionsUi.mapSearch = (e.target as HTMLInputElement).value;
      renderModule();
      panel.querySelector<HTMLInputElement>("#gh-inp-map-search")?.focus();
    });
    panel.querySelectorAll<HTMLElement>("[data-gh-map-wave]").forEach((b) =>
      b.addEventListener("click", () => { sectionsUi.mapWaveFilter = b.dataset.ghMapWave || "Todas"; renderModule(); }),
    );
    panel.querySelectorAll<HTMLElement>("[data-gh-map-cat]").forEach((b) =>
      b.addEventListener("click", () => { sectionsUi.mapCategoryFilter = b.dataset.ghMapCat || "Todas"; renderModule(); }),
    );
  }

  function startTickerIfActive(): void {
    window.clearInterval(tickerId);
    tickerId = 0;
    if (!isActive) return;
    tickerId = window.setInterval(() => {
      previewUi.tick = (previewUi.tick + 1) % 72;
      sectionsUi.tick = previewUi.tick;
      syncHubCompanionSprites(panel, workingSnapshot, previewUi, activePageId);
      if (previewUi.tick % 9 === 0 && section === "paginas" && editorMode === "preview" && previewUi.media.overrideActive && previewUi.media.playing) {
        const tr = GADGETS_DEMO_TRACKS[previewUi.media.trackIdx % GADGETS_DEMO_TRACKS.length];
        previewUi.media.posSec = (previewUi.media.posSec + 1) % Math.max(1, tr.durSec);
      }
    }, 115);
  }

  document.addEventListener("keydown", (e) => {
    if (isActive && templateModalOpen && e.key === "Escape") {
      templateModalOpen = false;
      renderModule();
    }
  });

  /** Re-renderiza apenas o visor `780×360` preservando scroll da lista de processos e foco opcional do picker de cidade. */
  function rerenderLivePreviewInPlace(focusWeatherInput = false): void {
    if (!isActive || section !== "paginas" || editorMode !== "preview") return;
    const host = panel.querySelector<HTMLElement>("#gh-lp-preview-host");
    const curPage = workingSnapshot.config.pages.find((p) => p.id === activePageId) ?? workingSnapshot.config.pages[0];
    if (!host || !curPage) return;
    const prevProcScroll = host.querySelector<HTMLElement>(".gh-lp-proc-grid")?.scrollTop ?? 0;
    host.innerHTML = renderLivePreviewDeviceHtml(workingSnapshot, curPage, previewUi);
    bindLivePreviewEvents();
    if (prevProcScroll > 0) {
      const nextGrid = host.querySelector<HTMLElement>(".gh-lp-proc-grid");
      if (nextGrid) nextGrid.scrollTop = prevProcScroll;
    }
    if (focusWeatherInput) {
      const inp = host.querySelector<HTMLInputElement>("#gh-lp-wx-city-input");
      inp?.focus();
    }
  }

  function applyTelemetryTickInPlace(tick: GadgetsTelemetryTickEvent): void {
    const nextLiveBase = tick.liveSignals ? { ...authoritativeSnapshot.liveSignals, ...tick.liveSignals } : authoritativeSnapshot.liveSignals;
    authoritativeSnapshot = {
      ...authoritativeSnapshot,
      system: tick.system,
      activeRuleIds: tick.activeRuleIds,
      liveSignals: {
        ...nextLiveBase,
        companionAnim: tick.companionAnim,
        companionBadge: tick.companionBadge,
      },
    };
    const nextWorkLiveBase = tick.liveSignals ? { ...workingSnapshot.liveSignals, ...tick.liveSignals } : workingSnapshot.liveSignals;
    workingSnapshot = {
      ...workingSnapshot,
      system: tick.system,
      activeRuleIds: tick.activeRuleIds,
      liveSignals: {
        ...nextWorkLiveBase,
        companionAnim: tick.companionAnim,
        companionBadge: tick.companionBadge,
      },
    };
    const tickBurstMs = Number(workingSnapshot.liveSignals.companionBurstUntilEpochMs || 0);
    if (tickBurstMs > previewUi.companionBurstUntilMs) {
      previewUi.companionBurstUntilMs = tickBurstMs;
    }
    const tickToastSeq = Number(workingSnapshot.liveSignals.syncToastSeq || 0);
    if (tickToastSeq > lastSyncToastSeq) {
      lastSyncToastSeq = tickToastSeq;
      if (workingSnapshot.liveSignals.syncToastText) {
        showPreviewToast(workingSnapshot.liveSignals.syncToastText);
      }
    }

    const sysPill = panel.querySelector<HTMLElement>("#gh-sys-pill span");
    if (sysPill && tick.system.collectedAtEpoch > 0) {
      sysPill.textContent = `CPU ${tick.system.cpuPercent}% · RAM ${tick.system.memoryUsedPercent}% · Vol ${tick.system.audio.masterVolumePercent}%`;
    }

    const pingPill = panel.querySelector<HTMLElement>("#gh-ping-live-pill");
    if (pingPill) {
      const cfgHost = workingSnapshot.config.general.ping?.host?.trim() || "";
      if (!cfgHost) {
        pingPill.className = "gh-wave-pill is-w2";
        pingPill.textContent = "Desativado";
      } else if (tick.system.pingOk && tick.system.pingMs !== null) {
        pingPill.className = "gh-wave-pill is-w1";
        pingPill.textContent = `Online · ${tick.system.pingMs} ms (${tick.system.pingHost || cfgHost})`;
      } else {
        pingPill.className = "gh-wave-pill is-w3";
        pingPill.textContent = `Sem resposta · ${tick.system.pingHost || cfgHost}`;
      }
    }

    const wxPickerBusy = Boolean(previewUi.weatherPicker?.open || document.activeElement?.id === "gh-lp-wx-city-input");
    if (isActive && section === "paginas" && editorMode === "preview" && !activeRangeDrag && !wxPickerBusy) {
      rerenderLivePreviewInPlace(false);
    }
  }

  function applyWeatherSnapshotUpdate(wsnap: WeatherSnapshot): void {
    const patchSignals = (snap: GadgetsHubSnapshot): void => {
      snap.liveSignals.weatherTemperatureUnit = wsnap.temperatureUnit || snap.liveSignals.weatherTemperatureUnit || "celsius";
      snap.liveSignals.weatherForecastModel = wsnap.forecastModel || snap.liveSignals.weatherForecastModel || "auto";
      snap.liveSignals.weatherCondition = wsnap.condition || "partly_cloudy";
      snap.liveSignals.weatherErrorCode = wsnap.errorCode;
      if (wsnap.status === "ready") {
        snap.liveSignals.weatherTempC = wsnap.currentTempC;
        snap.liveSignals.weatherHighTempC = wsnap.highTempC;
        snap.liveSignals.weatherLowTempC = wsnap.lowTempC;
        snap.liveSignals.weatherRainProbPercent = wsnap.rainProbPercent;
        snap.liveSignals.weatherHumidityPercent = wsnap.humidityPercent;
        snap.liveSignals.weatherLabel = wsnap.conditionLabel;
        snap.liveSignals.weatherApparentTempC = wsnap.apparentTempC;
        snap.liveSignals.weatherWindKmh = wsnap.windKmh;
        snap.liveSignals.weatherSunriseLabel = wsnap.sunriseLabel;
        snap.liveSignals.weatherSunsetLabel = wsnap.sunsetLabel;
        snap.liveSignals.weatherDaylightLabel = wsnap.daylightLabel;
        snap.liveSignals.weatherHourly = wsnap.hourly;
        snap.liveSignals.weatherDaily = wsnap.daily;
      } else if (wsnap.status === "loading") {
        snap.liveSignals.weatherLabel = "Atualizando clima...";
      }
      if (wsnap.location) {
        snap.liveSignals.weatherCity = wsnap.location.name;
        snap.liveSignals.weatherRegion = wsnap.location.region;
        snap.liveSignals.weatherCountryCode = wsnap.location.countryCode;
        snap.liveSignals.weatherLatitude = wsnap.location.latitude;
        snap.liveSignals.weatherLongitude = wsnap.location.longitude;
        snap.liveSignals.weatherMode = wsnap.location.mode;
      }
    };
    patchSignals(authoritativeSnapshot);
    patchSignals(workingSnapshot);
    if (wsnap.location) {
      const nextWx = {
        mode: wsnap.location.mode,
        city: wsnap.location.name,
        region: wsnap.location.region,
        countryCode: wsnap.location.countryCode,
        latitude: wsnap.location.latitude,
        longitude: wsnap.location.longitude,
        temperatureUnit: (wsnap.temperatureUnit || authoritativeSnapshot.config.general.weather.temperatureUnit) as WeatherTemperatureUnit,
        forecastModel: (wsnap.forecastModel || authoritativeSnapshot.config.general.weather.forecastModel) as WeatherForecastModel,
      };
      authoritativeSnapshot.config.general.weather = nextWx;
      if (!dirty) {
        workingSnapshot.config.general.weather = { ...nextWx };
      }
    }
    const activeElId = document.activeElement?.id || "";
    const wxPickerBusy = Boolean(previewUi.weatherPicker?.open || activeElId === "gh-lp-wx-city-input");
    if (isActive && section === "geral" && !activeElId.startsWith("gh-inp-wx-")) {
      renderModule();
    } else if (isActive && section === "paginas" && editorMode === "preview" && !activeRangeDrag && !wxPickerBusy) {
      rerenderLivePreviewInPlace(false);
    }
  }

  renderModule();
  startTickerIfActive();
  void refreshFromBackend();
  void getWeatherState().then((wsnap) => applyWeatherSnapshotUpdate(wsnap)).catch(() => {});
  if (initiallyActive) {
    void setGadgetsTelemetryStreaming(true).then((snap) => applyAuthoritativeSnapshot(snap, true)).catch(() => {});
  }
  void listenGadgetsHubState((next) => {
    applyAuthoritativeSnapshot(next, true);
  });
  void listenGadgetsTelemetry((tick) => {
    applyTelemetryTickInPlace(tick);
  });
  void listenWeatherState((wsnap) => {
    applyWeatherSnapshotUpdate(wsnap);
  }).catch(() => {});

  return {
    setActive(active: boolean): void {
      const wasInactive = !isActive;
      isActive = active;
      activeRangeDrag = false;
      if (!active) cancelActivePointerDrag();
      panel.hidden = !active;
      startTickerIfActive();
      void setGadgetsTelemetryStreaming(active).then((snap) => {
        if (active) applyAuthoritativeSnapshot(snap, true);
      }).catch(() => {});
      if (active) {
        if (wasInactive) {
          pendingPanelReveal = true;
        }
        void refreshFromBackend();
        renderModule();
      } else {
        pendingPanelReveal = false;
        lastAnimatedSection = null;
        wasTemplateModalOpen = false;
        motion.cancelAll();
      }
    },
  };
}
