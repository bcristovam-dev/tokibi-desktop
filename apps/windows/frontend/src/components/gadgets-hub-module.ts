import { connectHtmlCards, htmlCardData, parkHtmlCards, syncHtmlCards } from "../state/panel-html.js";
import { appSearchFocused, filterApps } from "../state/panel-tools.js";
import { boardZoneOffsets } from "../state/time-zones.js";
import {
  applyGadgetsPanelWidget,
  applyGadgetsHubJson,
  controlGadgetsMedia,
  copyGadgetsWebhookToken,
  deleteGadgetsWebhookValue,
  executeGadgetsDeckCommand,
  getGadgetsCardImage,
  getGadgetsHubState,
  installAdbPlatformTools,
  installGadgetsAiHooks,
  installGadgetsAndroidApk,
  installGadgetsWidgetDependency,
  issueGadgetsQrPairingTicket,
  launchGadgetsSteamGame,
  listenGadgetsHubState,
  listenGadgetsTelemetry,
  openGadgetsDependencyUrl,
  previewGadgetsAiHookInstall,
  probeGadgetsDeviceBridges,
  probeGadgetsWidgetDependencies,
  pushGadgetsEsp32Frame,
  pushGadgetsWebhookTest,
  refreshGadgetsAiTelemetry,
  resetGadgetsHubConfig,
  rotateGadgetsWebhookToken,
  saveGadgetsHubConfig,
  setGadgetsActivePage,
  setGadgetsBoardZones,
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
import { paintTimedPanelWidgets, readPanelWidgetAction, triggerLocalPanelWidget } from "../state/panel-widgets.js";
import { advanceVisibleStacks, moveSmartStack } from "../state/panel-stack.js";
import { audioErrorText, readPanelAudioAction, startPushToTalk } from "../state/panel-audio.js";
import { clickedShortcut, controlErrorText, startShortcutHold } from "../state/panel-control.js";
import { mediaErrorText, readPanelDeckAction } from "../state/panel-media.js";
import { confirmTap } from "../state/panel-status.js";
import { applyProcessSort } from "../state/panel-telemetry.js";
import { syncFocusCue, unlockFocusCue } from "../state/panel-focus-cue.js";
import {
  getWeatherState,
  listenWeatherState,
  refreshWeather,
  searchWeatherCities,
  setWeatherPreferences,
} from "../services/weather.js";
import {
  type WeatherForecastModel,
  type WeatherSnapshot,
  type WeatherTemperatureUnit,
} from "../state/weather.js";
import { stableNativeErrorCode } from "../state/native-error.js";
import { createTokibiMotionController } from "./tokibi-motion.js";
import { bindConnectionsSection, makeConnectionsUiState, renderConnectionsSectionHtml, syncConnections } from "./gadgets-connections.js";
import { makeInitialWeatherPickerState, weatherProblem, weatherStatusText } from "../state/calendar-weather.js";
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
  type GadgetsWeatherConfig,
  makeDefaultWebhookServerStatus,
  reorderArrayItem,
  resolveWidgetDropOnGrid,
  slugifyShortcutId,
  validateAdbPathInput,
  validatePingHostInput,
  validateSerialPortInput,
  type GadgetsCompanionMode,
  type GadgetsHubSnapshot,
  type GadgetsBoardPage,
  type GadgetsPageConfig,
  type GadgetsPersistedConfig,
  type GadgetsRuleActionKind,
  type GadgetsTelemetryTickEvent,
  type GadgetsWidgetPlacement,
  type GridRect,
} from "../state/gadgets-hub.js";
import {
  GADGETS_DEPENDENCY_CATALOG,
  GADGETS_PAGE_TEMPLATES,
  GADGETS_WIDGET_CATALOG,
} from "../state/gadgets-hub-catalog.js";
import {
  escapeHubHtml,
  GADGETS_DEMO_TRACKS,
  getWidgetSvgIcon,
  renderLivePreviewDeviceHtml,
  renderSingleWidgetPreviewHtml,
  renderTemplateThumbnailSvg,
  syncHubCompanionSprites,
  waveBadgeClass,
  type GadgetsLivePreviewUiState,
} from "./gadgets-hub-live-preview.js";
import { pageLabelHtml, renderPageSettingsHtml, renderPageStageHeaderHtml, splitPageName, stripLeadingEmoji } from "./gadgets-page-editor.js";
import {
  BOARD_MAX_BLOCKS, BOARD_MAX_PAGES, BOARD_SIZES,
  boardOptionSpec, BOARD_TYPES, boardFits, boardResizeRect, boardSizeFor, boardWidgetsOf,
  boardStartSizes, copyPhoneLayoutToBoard, esp32Link, findBoardSlot, moveBoardWidget, renderBoardSectionHtml, renderBoardStageHtml,
  resizeBoardWidget, summarizeBoardBlock, type BoardStageModel,
} from "./gadgets-board-editor.js";
import { connectCardImages } from "../state/panel-images.js";
import { renderBoardTileInner } from "./gadgets-board-screen.js";
import { blockSizePresets, renderAddTabHtml, renderBlockTabHtml, renderSideTabsHtml, widgetLabel, type SideTab } from "./gadgets-page-side.js";
import {
  GADGETS_RULE_PRESET_DEFS,
  renderAdbBridgeInnerHtml,
  renderAdvancedSectionHtml,
  renderGeneralSectionHtml,
  renderRulesSectionHtml,
  renderShortcutsSectionHtml,
  renderWebhooksSectionHtml,
  renderWidgetMapPreviewCardInnerHtml,
  renderWidgetMapSectionHtml,
  renderWidgetMapDemoHistory,
  filterWidgetMapItems,
  widgetRowNote,
  type GadgetsSectionsRenderState,
} from "./gadgets-hub-sections.js";
import {
  bindWidgetDependenciesEvents,
  bindWidgetOptionsEditorEvents,
  formatDependencyErrorMessage,
  renderWidgetDependenciesHtml,
  renderWidgetOptionsEditorHtml,
} from "./gadgets-widget-options.js";
import { renderCardSetupHtml, syncCardSetups, type SettingsScreen } from "./card-setup.js";
import { bindShortcutFields, shortcutProblem } from "./shortcut-fields.js";
import {
  EMPTY_PLACEMENT_BRIDGE,
  pickDesktopVariant,
  WIDGET_DESTINATIONS,
  widgetItem,
  type DesktopDestination,
  type WidgetDestination,
  type WidgetPlacementBridge,
} from "./widget-destinations.js";
import { isNotchWidget, notchWidgetLabel } from "../settings/notch-widgets.js";
import { advanceMapDemo, createMapDemo, runMapDemoAction } from "./widget-map-demo.js";

/** Controlador retornado à moldura principal para alternar visibilidade e ciclo do ticker de animação. */
export interface GadgetsHubModuleController {
  /** Seleciona a área do Hub visível no Painel ou suspende a sua atualização.
   * @param surface Editor, Mapa, configurações ou `null` fora das áreas do Hub.
   * @param destination Destino explícito na área de configurações.
   */
  setSurface: (surface: "pages" | "map" | "settings" | null, destination?: GadgetsSettingsDestination) => void;
  /** Escolhe o destino mostrado na aba Widgets.
   * @param destination Destino da lista e da prévia.
   */
  showDestination: (destination: WidgetDestination) => void;
  /** Atualiza as marcas de uso depois de uma mudança na barra, na área de trabalho ou no Notch. */
  refreshPlacements: () => void;
}

/** Destinos dos atalhos de configuração do Painel. */
export type GadgetsSettingsDestination = "general" | "devices" | "connections" | "pairing" | "shortcuts" | SettingsScreen;
/** Aba, categoria de Geral e trecho em destaque de cada tela que um cartão pode abrir. */
const SCREENS: Readonly<Record<SettingsScreen, { section: HubConfigSection; category?: string; focus?: string }>> = {
  ai: { section: "geral", category: "ai" },
  weather: { section: "conexoes", focus: '[data-gh-conn="weather"]' },
  permissions: { section: "conexoes", focus: "[data-gh-conn-permissions]" },
  services: { section: "conexoes", focus: "[data-gh-conn-services]" },
  shortcuts: { section: "atalhos" },
  rules: { section: "regras" },
  webhooks: { section: "webhooks" },
  calendars: { section: "conexoes", focus: '[data-gh-conn="calendars"]' },
};
const CONFIG_SECTIONS = [
  ["geral", "Geral"], ["conexoes", "Conexões"], ["atalhos", "Atalhos"], ["regras", "Regras"],
  ["webhooks", "Webhooks"], ["avancado", "Avançado"],
] as const;
type HubConfigSection = typeof CONFIG_SECTIONS[number][0];
type HubSectionId = "paginas" | "mapa" | HubConfigSection;

/** Calcula e aplica a variável CSS `--range-fill` para alinhar exatamente a trilha colorida ao botão do slider.
 * @param el Campo `<input type="range">` cujo preenchimento deve ser atualizado (entrada).
 */
function syncRangeFill(el: HTMLInputElement): void {
  const min = el.min !== "" && Number.isFinite(Number(el.min)) ? Number(el.min) : 0;
  const max = el.max !== "" && Number.isFinite(Number(el.max)) ? Number(el.max) : 100;
  const raw = Number(el.value);
  const val = Number.isFinite(raw) ? raw : min;
  const pct = max > min ? Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100)) : 0;
  el.style.setProperty("--range-fill", `${pct.toFixed(2)}%`);
}

/** Percorre todos os sliders `input[type="range"]` dentro de um contêiner do Hub para sincronizar suas barras.
 * @param root Nó raiz onde os sliders são pesquisados (entrada).
 */
function syncAllRangeFills(root: ParentNode): void {
  root.querySelectorAll<HTMLInputElement>('input[type="range"]').forEach((el) => syncRangeFill(el));
}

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
    widgetDependencies: [],
    catalogTotalCount: GADGETS_WIDGET_CATALOG.length,
    templateTotalCount: GADGETS_PAGE_TEMPLATES.length,
    sanitizedExportJson: JSON.stringify(defaultConfig, null, 2),
  };
}

/** Põe, troca ou tira o emoji da página nas abas, no título da página e no botão de ícone, sem refazer o painel. */
function syncPageIconInPlace(panel: HTMLElement, tabSelector: string, boardTitleSelector: string | null, icon: string | undefined): void {
  const shown = icon && icon !== "◻" ? icon : "";
  const put = (host: Element | null, iconClass: string, anchor: string): void => {
    if (!host) return;
    let el = host.querySelector<HTMLElement>(`.${iconClass}`);
    if (!shown) {
      el?.remove();
      return;
    }
    if (!el) {
      el = document.createElement("span");
      el.className = iconClass;
      el.setAttribute("aria-hidden", "true");
      host.insertBefore(el, host.querySelector(anchor));
    }
    el.textContent = shown;
  };
  put(panel.querySelector(tabSelector), "gh-pg-ico", ".gh-pg-lbl");
  put(panel.querySelector(".gh-stage-name"), "gh-stage-ico", "#gh-stage-name-lbl");
  if (boardTitleSelector) put(panel.querySelector(boardTitleSelector), "gh-board-title-ico", ".gh-board-title-txt");
  const button = panel.querySelector<HTMLElement>("#gh-btn-page-icon span");
  if (button) button.textContent = shown || "◻";
}

/** Monta o editor, o catálogo e as configurações do Painel com um único rascunho.
 * @param announce Emissor acessível de mensagens curtas na janela principal (entrada).
 * @param openPages Reabre o editor a partir de uma configuração.
 * @param openSettings Abre as configurações do Painel na tela pedida.
 * @param placement Ações da barra de tarefas, da área de trabalho e do Notch usadas na aba Widgets.
 * @returns Controlador que troca o destino do mesmo painel e suspende a telemetria nas demais páginas.
 */
export function setupGadgetsHubModule(
  announce: (message: string, showNotice?: boolean, isError?: boolean) => void,
  openPages: () => void,
  openSettings: (destination: GadgetsSettingsDestination) => void,
  placement: WidgetPlacementBridge = EMPTY_PLACEMENT_BRIDGE,
): GadgetsHubModuleController {
  const panelEl = document.querySelector<HTMLElement>("#gadgets-module-panel");
  const editorHost = panelEl?.parentElement;
  const mapHost = document.querySelector<HTMLElement>("#widgets-map-host");
  const actions = document.querySelector<HTMLElement>("#panel-hub-actions");
  const save = actions?.querySelector<HTMLButtonElement>("#gh-btn-save");
  const discard = actions?.querySelector<HTMLButtonElement>("#gh-btn-revert");
  if (!panelEl || !editorHost || !mapHost || !actions || !save || !discard) {
    return { setSurface: () => { }, showDestination: () => { }, refreshPlacements: () => { } };
  }
  const panel: HTMLElement = panelEl;
  const header = { actions, save, discard };
  let surface: "pages" | "map" | "settings" | null = null;

  let isActive = false;
  let authoritativeSnapshot: GadgetsHubSnapshot = makeEmptyFallbackSnapshot();
  let workingSnapshot: GadgetsHubSnapshot = cloneHubData(authoritativeSnapshot);
  let dirty = false;
  let section: HubSectionId = "paginas";
  let settingsSection: HubConfigSection = "geral";
  /** Trecho que deve aparecer em destaque na próxima abertura das configurações. */
  let settingsFocus = "";
  let activePageId = "home";
  let panelActionPending = false;
  let editorMode: "layout" | "preview" = "layout";
  let selectedWidgetId = "w2";
  let widgetSearch = "";
  let widgetCategory = "Todas";
  let templateModalOpen = false;
  let templateModalMode: "new" | "replace" = "new";
  let templateSearch = "";
  let templateWave = "Todos";
  let sideTab: SideTab = "add";
  let catalogMoreCats = false;
  let blockAdvancedOpen = false;
  let pageIconPickerOpen = false;
  let headerPageId = "";
  /** Exclusão ou limpeza aguardando o segundo clique. */
  let pageConfirm: { pageId: string; action: "delete" | "clear" } | null = null;
  let pageConfirmTimer = 0;
  let cleanupPointerDrag: (() => void) | null = null;
  let suppressDragClickUntilMs = 0;
  let toastTimer = 0;
  let lastSyncToastSeq = 0;
  let tickerId = 0;
  let bridgeProbeTimerId = 0;
  let adbProbeInFlight = false;
  let lastKnownBridgeSig = "";
  let activeRangeDrag = false;
  let resizeObserver: ResizeObserver | null = null;
  let selectedBoardId = "";
  let activeBoardPageId = "";
  /** Última página que a placa informou mostrar (`null` até a primeira leitura), para notar o arrasto feito nela. */
  let lastBoardPageSeen: string | null = null;
  let boardPollTimer = 0;
  let boardConnecting = false;
  /** Porta procurada uma vez ao abrir a tela da placa. */
  let boardPortsProbed = false;
  let pagesDockObserver: ResizeObserver | null = null;
  let mapNextDemoAtMs = 0;
  let pendingPanelReveal = false;
  let lastAnimatedSection: HubSectionId | null = null;
  let wasTemplateModalOpen = false;
  const motion = createTokibiMotionController("gadgets");
  // A faixa de ajuste aparece em vários lugares do Painel; um ouvinte só, na raiz, atende todos.
  panel.addEventListener("click", (event) => {
    const screen = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-gh-open-settings]")?.dataset.ghOpenSettings : undefined;
    if (screen && screen in SCREENS) openSettings(screen as SettingsScreen);
  });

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
      datasetKey: "ghPage" | "ghScPick" | "ghBoardPage";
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

  const connectionsUi = makeConnectionsUiState();
  const sectionsUi: GadgetsSectionsRenderState = {
    selectedShortcutId: "terminal",
    expandedRuleId: "",
    rulePresetsOpen: false,
    generalCategory: "appearance",
    weatherQuery: "",
    weatherResults: [],
    weatherSearchStatus: "",
    mapSearch: "",
    mapDestination: "phone",
    mapVariants: {},
    placement,
    mapCategoryFilter: "Todas",
    mapSelectedType: "clock",
    advancedJsonErr: "",
    qrTicket: null,
    qrMode: "android",
    tick: 0,
    aiHookPreview: null,
    aiHookBusyProvider: "",
    aiHookFeedback: "",
    aiHookFeedbackIsError: false,
    adbBusyAction: "",
    adbAdvancedOpen: false,
    usbAutoReconnect: true,
    mapPreviewMode: "grid",
    mapPreviewSize: "default",
    mapExpanded: true,
    mapDemos: new Map(),
    mapDraftOptions: {},
    installingDepId: "",
    probingDeps: false,
    depFeedback: null,
  };

  const previewUi: GadgetsLivePreviewUiState = {
    device: "android",
    overviewOpen: false,
    rotationPaused: false,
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
    const boardPages = workingSnapshot.config.boardPages ?? [];
    if (!boardPages.some((p) => p.id === activeBoardPageId)) {
      activeBoardPageId = boardPages[0]?.id ?? "";
    }
    const shortcuts = workingSnapshot.config.shortcuts;
    if (shortcuts.length && !shortcuts.some((s) => s.id === sectionsUi.selectedShortcutId)) {
      sectionsUi.selectedShortcutId = shortcuts[0].id;
    }
  }

  /** Mostra ou esconde as ações do cabeçalho conforme o Hub está ativo. */
  function syncHeaderActions(): void {
    // Barra, área de trabalho e Notch gravam na hora; Descartar e Salvar só aparecem com algo do Painel para enviar.
    const instant = section === "mapa" && sectionsUi.mapDestination !== "phone" && sectionsUi.mapDestination !== "board";
    header.actions.hidden = !isActive || (instant && !dirty);
    header.discard.disabled = !dirty;
  }

  /** Registra o resultado de uma operação e o mostra como notificação flutuante.
   * @param text Mensagem da notificação; avisos de rotina (pronto/sincronizado) não aparecem.
   * @param isError Indica se a mensagem representa uma falha.
   */
  function setStatus(text: string, isError = false): void {
    syncHeaderActions();
    const routine = text === "Pronto para editar." || text === "Sincronizado com o motor Rust.";
    if (isActive && (isError || !routine)) announce(text, true, isError);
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

  /** HTML da tela do celular só com a página em edição, mesmo que ela esteja escondida das demais. */
  function renderEditDeviceHtml(page: GadgetsPageConfig): string {
    const onlyThisPage = {
      ...workingSnapshot,
      config: { ...workingSnapshot.config, pages: [{ ...page, shown: true }] },
    };
    return renderLivePreviewDeviceHtml(onlyThisPage, page, {
      ...previewUi,
      device: "android",
      overviewOpen: false,
      toastText: "",
      weatherPicker: previewUi.weatherPicker ? { ...previewUi.weatherPicker, open: false } : previewUi.weatherPicker,
    });
  }

  /** Desliga a interação do conteúdo real na edição: quem recebe cliques e arrastes é a grade por cima. */
  function freezeEditContent(host: HTMLElement, page: GadgetsPageConfig): void {
    host.querySelectorAll<HTMLElement>(".gh-lp-grid, .gh-lp-comp-anchor, .gh-lp-comp-corner, .gh-lp-dots")
      .forEach((el) => el.setAttribute("inert", ""));
    // Página vazia mostra só as células livres, sem o aviso da prévia.
    if (!page.widgets.length) host.querySelector(".gh-lp-grid")?.replaceChildren();
    syncAllRangeFills(host);
  }

  /** Monta a tela real e encaixa a grade de edição dentro dela, para as duas terem as mesmas medidas. */
  function mountEditCanvas(page: GadgetsPageConfig): void {
    const host = panel.querySelector<HTMLElement>("#gh-edit-host");
    const grid = panel.querySelector<HTMLElement>("#gh-grid-12x6");
    if (!host || !grid) return;
    host.innerHTML = renderEditDeviceHtml(page);
    freezeEditContent(host, page);
    host.querySelector(".gh-lp-page")?.append(grid);
    watchPreviewScale();
  }

  /** Troca só o conteúdo dos blocos, sem tirar a grade de edição do lugar (mantém foco e cliques). */
  function refreshEditContent(): void {
    const host = panel.querySelector<HTMLElement>("#gh-edit-host");
    const page = workingSnapshot.config.pages.find((p) => p.id === activePageId) ?? workingSnapshot.config.pages[0];
    if (!host || !page || cleanupPointerDrag) return;
    const next = document.createElement("template");
    next.innerHTML = renderEditDeviceHtml(page);
    const freshGrid = next.content.querySelector(".gh-lp-grid");
    parkHtmlCards(host);
    if (freshGrid) host.querySelector(".gh-lp-grid")?.replaceWith(freshGrid);
    mountHtmlCards();
    freezeEditContent(host, page);
  }

  /** Mantém a tela 780×360 na escala da área disponível. */
  function watchPreviewScale(): void {
    const screen = panel.querySelector<HTMLElement>("#gh-lp-screen");
    syncPreviewScale();
    if (screen && typeof ResizeObserver === "function") {
      resizeObserver?.disconnect();
      resizeObserver = new ResizeObserver(syncPreviewScale);
      resizeObserver.observe(screen);
    }
  }

  /** Atualiza apenas indicadores dinâmicos no DOM sem destruir inputs, selects ou menus abertos. */
  function syncLiveIndicatorsInPlace(): void {
    syncConnectionsInPlace();
    const sys = workingSnapshot.system;
    const sig = workingSnapshot.liveSignals;
    const g = workingSnapshot.config.general;

    const pingPill = panel.querySelector<HTMLElement>("#gh-ping-live-pill");
    if (pingPill) {
      const cfgHost = g.ping?.host?.trim() || "";
      if (!cfgHost) {
        pingPill.className = "gh-wave-pill is-w2";
        pingPill.textContent = "Desativado";
      } else if (sys.pingOk && sys.pingMs !== null) {
        pingPill.className = "gh-wave-pill is-w1";
        pingPill.textContent = `Online · ${sys.pingMs} ms (${sys.pingHost || cfgHost})`;
      } else {
        pingPill.className = "gh-wave-pill is-w3";
        pingPill.textContent = `Sem resposta · ${sys.pingHost || cfgHost}`;
      }
    }

    const adapterList = panel.querySelector<HTMLElement>("#gh-net-adapter-list");
    if (adapterList && sys.netAdapters.length > 0) {
      // Atualiza apenas as taxas e status de cada adaptador já renderizado, preservando foco e rolagem.
      for (const ad of sys.netAdapters) {
        const rateEl = adapterList.querySelector<HTMLElement>(`[data-gh-adapter-rate="${CSS.escape(ad.id)}"]`);
        if (rateEl) {
          rateEl.textContent = `↓ ${ad.rxKbps} · ↑ ${ad.txKbps} KB/s`;
        }
        const badgeEl = adapterList.querySelector<HTMLElement>(`[data-gh-adapter-badge="${CSS.escape(ad.id)}"]`);
        if (badgeEl) {
          badgeEl.className = `gh-wave-pill ${ad.active ? "is-w1" : "is-w2"}`;
          badgeEl.textContent = ad.active ? "Ativo" : "Ignorado";
        }
      }
    }

    const wxPill = panel.querySelector<HTMLElement>("#gh-wx-live-pill");
    if (wxPill) {
      const wx = g.weather;
      wxPill.className = `gh-wave-pill ${sig.weatherErrorCode || sig.weatherTempC == null ? "is-w3" : "is-w1"}`;
      wxPill.textContent = weatherStatusText(sig, wx.temperatureUnit);
    }
  }

  /** Serializa apenas os campos estruturais de `deviceBridges` para detectar mudanças reais de cabo USB/ADB sem re-renderizar à toa.
   * @param b Estado atual das bridges externas (entrada).
   * @returns Assinatura textual determinística dos dispositivos e estados ADB/COM.
   */
  function bridgeStatusSignature(b: GadgetsHubSnapshot["deviceBridges"]): string {
    const devs = b.adbDevices.map((d) => `${d.serial}:${d.state}:${d.reverseBound ? 1 : 0}`).join(",");
    return [
      b.adbAvailable ? 1 : 0,
      b.detectedAdbPath,
      b.adbLastSyncStatus,
      b.adbLastErrorCode ?? "",
      b.apkBundled ? 1 : 0,
      b.apkInstalledOnTarget ? 1 : 0,
      b.apkInstallStatus,
      devs,
      b.serialPorts.length,
    ].join("|");
  }

  /** Re-renderiza apenas o card USB Android preservando foco no ESP32 e evitando flicker da tela inteira. */
  function syncAdbCardInPlace(): void {
    if (!isActive || section !== "geral" || sectionsUi.generalCategory !== "devices") return;
    const card = panel.querySelector<HTMLElement>('[data-gh-card="adb-bridge"]');
    if (!card) return;
    const activeId = document.activeElement?.id ?? "";
    if (activeId === "gh-inp-adb-path" || activeId === "gh-inp-adb-port" || activeId === "gh-sel-adb-serial") {
      return;
    }
    card.innerHTML = renderAdbBridgeInnerHtml(workingSnapshot, sectionsUi);
    bindAdbBridgeEvents();
    lastKnownBridgeSig = bridgeStatusSignature(workingSnapshot.deviceBridges);
  }

  /** Verifica se o usuário está editando algum campo ou com popover/modal aberto no painel. */
  function isUserInteractingInPanel(): boolean {
    if (templateModalOpen || sectionsUi.rulePresetsOpen || pageIconPickerOpen || activeRangeDrag) {
      return true;
    }
    const activeEl = document.activeElement as HTMLElement | null;
    if (!activeEl || !panel.contains(activeEl)) return false;
    const tag = activeEl.tagName;
    return tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA";
  }

  /** Últimos fusos entregues ao Core, para só enviar de novo quando um relógio muda ou o horário de verão começa ou termina. */
  let sentZones = "{}";

  /** Entrega ao Core os fusos dos relógios da placa. @param pages Páginas salvas da placa. */
  function syncBoardZones(pages: readonly GadgetsBoardPage[]): void {
    const zones = boardZoneOffsets(pages, new Date());
    const next = JSON.stringify(zones);
    if (next === sentZones) return;
    const before = sentZones;
    sentZones = next;
    // Se o Core não recebeu, o próximo retrato tenta de novo.
    void setGadgetsBoardZones(zones).catch(() => { sentZones = before; });
  }

  function applyAuthoritativeSnapshot(
    nextSnap: GadgetsHubSnapshot,
    preserveDraftIfDirty = false,
    fromBackgroundEvent = false,
  ): void {
    const prevRemotePage = authoritativeSnapshot.webhookServer?.activePageId;
    const prevConfigJson = JSON.stringify(authoritativeSnapshot.config);
    const nextConfigJson = JSON.stringify(nextSnap.config);
    const configChanged = prevConfigJson !== nextConfigJson;
    const weatherBefore = authoritativeSnapshot.config.general.weather;
    const aiBefore = authoritativeSnapshot.config.general.ai;
    authoritativeSnapshot = nextSnap;
    syncBoardZones(nextSnap.config.boardPages ?? []);
    if (!preserveDraftIfDirty || !dirty) {
      // Sem mudança na configuração, o rascunho continua sendo o mesmo objeto: os botões já montados na tela guardam
      // referências a ele, e trocar por uma cópia fazia o primeiro clique editar um objeto descartado.
      const keptConfig = configChanged ? null : workingSnapshot.config;
      workingSnapshot = cloneHubData(nextSnap);
      if (keptConfig) workingSnapshot.config = keptConfig;
      dirty = false;
    } else {
      carryWeatherToDraft(weatherBefore, nextSnap.config.general.weather);
      // Um widget pode ligar o Claude ou o GitHub com o Painel em edição: salvar o rascunho não pode desligar de novo.
      const { ai } = workingSnapshot.config.general;
      for (const key of ["claudeEnabled", "githubEnabled"] as const) {
        if (aiBefore[key] !== nextSnap.config.general.ai[key] && ai[key] === aiBefore[key]) ai[key] = nextSnap.config.general.ai[key];
      }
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
        widgetDependencies: nextSnap.widgetDependencies,
        panelWidgets: nextSnap.panelWidgets,
        sanitizedExportJson: nextSnap.sanitizedExportJson,
      };
    }
    const nextRemotePage = nextSnap.webhookServer?.activePageId;
    // Só a prévia acompanha o aparelho: no editor de grade a troca automática tiraria a pessoa do que edita.
    if (
      editorMode === "preview"
      && nextRemotePage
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
    syncFocusCue(nextSnap.liveSignals);
    if (remoteToastSeq > lastSyncToastSeq) {
      lastSyncToastSeq = remoteToastSeq;
      if (nextSnap.liveSignals?.syncToastText) {
        showPreviewToast(nextSnap.liveSignals.syncToastText);
      }
    }
    if (cleanupPointerDrag) return;
    const prevBridgeSig = lastKnownBridgeSig;
    const nextBridgeSig = bridgeStatusSignature(workingSnapshot.deviceBridges);
    lastKnownBridgeSig = nextBridgeSig;
    if (fromBackgroundEvent) {
      syncLiveIndicatorsInPlace();
      if (isActive && section === "geral" && sectionsUi.generalCategory === "devices" && prevBridgeSig !== nextBridgeSig) {
        syncAdbCardInPlace();
      }
      if (isActive && section === "paginas" && !activeRangeDrag) {
        const wxPickerBusy = Boolean(previewUi.weatherPicker?.open || document.activeElement?.id === "gh-lp-wx-city-input" || appSearchFocused());
        if (!wxPickerBusy) rerenderLivePreviewInPlace(false);
      } else if (isActive && section === "mapa" && !sectionsUi.mapDemoEnabled && !isUserInteractingInPanel()) {
        rerenderMapPreviewInPlace();
      }
      // Em eventos em segundo plano (SMTC, clima, etc.), evita reconstruir o DOM inteiro e fechar selects/inputs.
      if (!configChanged || dirty || isUserInteractingInPanel()) {
        return;
      }
    }
    reconcileSelection();
    renderModule();
  }

  async function refreshFromBackend(): Promise<void> {
    try {
      const snap = await getGadgetsHubState();
      applyAuthoritativeSnapshot(snap, true);
      setStatus("Sincronizado com o motor Rust.", false);
    } catch (err) {
      const code = stableNativeErrorCode(err);
      setStatus(code ? `Usando rascunho local (${code}).` : "Usando rascunho local.", false);
    }
  }

  async function persistCurrentConfig(): Promise<void> {
    const activeNameInput = panel.querySelector<HTMLInputElement>("#gh-inp-page-name");
    if (activeNameInput && section === "paginas") {
      const curPage = previewUi.device === "esp32"
        ? currentBoardPage()
        : workingSnapshot.config.pages.find((p) => p.id === activePageId) ?? workingSnapshot.config.pages[0];
      const normalized = activeNameInput.value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 48);
      if (curPage && normalized) {
        // Emoji colado no nome (digitado agora ou vindo de uma versão antiga) vira o ícone da página.
        const stored = splitPageName(curPage.name, curPage.icon);
        const typed = splitPageName(normalized, stored.icon);
        curPage.icon = typed.icon || curPage.icon || "";
        curPage.name = typed.name || normalized;
      }
    }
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

  /** Insere um widget do catálogo oficial na página ativa respeitando tamanho preferido ou padrão do catálogo.
   * @param page Página alvo que receberá o widget (entrada e saída).
   * @param widgetType Identificador canônico do tipo no catálogo (entrada).
   * @param dropCell Célula opcional solta por drag-and-drop na grade `12×6` (entrada).
   * @param preferredSize Tamanho opcional `{ w, h }` vindo da prévia do Mapa (entrada).
   * @returns `true` se o widget foi encaixado na grade; `false` quando não há espaço livre.
   */
  function insertCatalogWidget(
    page: GadgetsPageConfig,
    widgetType: string,
    dropCell: { col: number; row: number } | null,
    preferredSize?: { w: number; h: number } | null,
    initialOptions?: Record<string, string> | null,
  ): boolean {
    const spec = findCatalogSpec(widgetType);
    const prefW = preferredSize ? Math.max(spec.minW, Math.min(12, preferredSize.w)) : spec.w;
    const prefH = preferredSize ? Math.max(spec.minH, Math.min(6, preferredSize.h)) : spec.h;
    let rect: { col: number; row: number; w: number; h: number } | null = null;
    if (dropCell) {
      if (isCellOccupied(page, dropCell.col, dropCell.row)) {
        setStatus("Os widgets não podem se sobrepor.", true);
        return false;
      }
      const pref = clampGridRect({ col: dropCell.col, row: dropCell.row, w: prefW, h: prefH }, spec.minW, spec.minH);
      if (!hasWidgetCollision(page, pref, null)) {
        rect = pref;
      } else {
        const fb = clampGridRect({ col: dropCell.col, row: dropCell.row, w: 1, h: 1 }, 1, 1);
        rect = !hasWidgetCollision(page, fb, null) ? fb : findFreeGridSlot(page, prefW, prefH);
      }
    } else {
      rect = findFreeGridSlot(page, prefW, prefH);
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
      options: initialOptions ? cloneHubData(initialOptions) : {},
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
        icon: tpl.id === "blank" ? "📄" : tpl.icon || "◻",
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

  /** Página da placa aberta no editor, ou `null` quando nenhuma foi criada. */
  function currentBoardPage(): GadgetsBoardPage | null {
    const pages = workingSnapshot.config.boardPages ?? [];
    return pages.find((p) => p.id === activeBoardPageId) ?? pages[0] ?? null;
  }

  /** Dados da tela da placa. */
  function boardStageModel(): BoardStageModel {
    const link = esp32Link(workingSnapshot, Math.floor(Date.now() / 1000));
    const page = currentBoardPage();
    const phone = workingSnapshot.config.pages.find((p) => p.id === activePageId) ?? workingSnapshot.config.pages[0];
    return {
      snapshot: workingSnapshot,
      page,
      selectedId: selectedBoardId || boardWidgetsOf(page)[0]?.id || "",
      editable: editorMode === "layout",
      connected: link.connected,
      target: link.target,
      connecting: boardConnecting,
      clock: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
      phonePageName: phone && copyPhoneLayoutToBoard(phone.widgets).widgets.length ? phone.name : "",
    };
  }

  /** Guarda só o estado das bridges de uma leitura do motor, sem mexer no rascunho. */
  function adoptDeviceBridges(deviceBridges: GadgetsHubSnapshot["deviceBridges"]): void {
    authoritativeSnapshot = { ...authoritativeSnapshot, deviceBridges };
    workingSnapshot = { ...workingSnapshot, deviceBridges };
  }

  /** Redesenha a tela da placa quando a conexão ou os valores mudam, sem interromper arraste ou digitação. */
  async function pollBoardLink(): Promise<void> {
    if (!isActive || section !== "paginas" || previewUi.device !== "esp32" || document.hidden) return;
    try {
      const next = await getGadgetsHubState();
      adoptDeviceBridges(next.deviceBridges);
      // Valores ao vivo acompanham a placa; o rascunho da configuração fica como está.
      workingSnapshot = { ...workingSnapshot, liveSignals: next.liveSignals, system: next.system };
    } catch {
      return;
    }
    const busy = cleanupPointerDrag !== null || (document.activeElement instanceof HTMLElement
      && panel.contains(document.activeElement) && document.activeElement.matches("input, select"));
    const host = panel.querySelector<HTMLElement>('[data-gh-canvas="board"]');
    if (busy || !host) return;
    // A pessoa arrastou a tela da placa para outra página: o Painel passa a mostrar a mesma página.
    const shownOnBoard = workingSnapshot.deviceBridges.esp32BoardPageId ?? "";
    if (shownOnBoard !== lastBoardPageSeen) {
      const firstReading = lastBoardPageSeen === null;
      lastBoardPageSeen = shownOnBoard;
      const known = (workingSnapshot.config.boardPages ?? []).some((p) => p.id === shownOnBoard);
      if (!firstReading && known && shownOnBoard !== activeBoardPageId) {
        activeBoardPageId = shownOnBoard;
        selectedBoardId = "";
        pageConfirm = null;
        renderModule();
        return;
      }
    }
    const model = boardStageModel();
    const wasConnected = !host.querySelector(".gh-board-connect");
    // A troca entre conectada e desconectada muda ações e dica, então redesenha tudo.
    if (model.connected !== wasConnected) {
      renderModule();
      return;
    }
    if (model.connected) {
      host.innerHTML = renderBoardStageHtml(model);
      if (model.page) bindBoardCanvas(model.page);
    }
  }

  /** Liga a atualização da tela da placa somente enquanto ela está aberta. */
  function syncBoardPolling(): void {
    const open = isActive && section === "paginas" && previewUi.device === "esp32";
    if (!open) {
      window.clearInterval(boardPollTimer);
      boardPollTimer = 0;
      boardPortsProbed = false;
      return;
    }
    if (!boardPollTimer) boardPollTimer = window.setInterval(() => void pollBoardLink(), 3000);
    if (!boardPortsProbed) {
      boardPortsProbed = true;
      void rescanBoardPorts();
    }
  }

  /** Atualiza a lista de portas seriais e a situação da conexão. */
  async function rescanBoardPorts(): Promise<void> {
    try {
      const next = await probeGadgetsDeviceBridges();
      adoptDeviceBridges(next.deviceBridges);
      if (isActive && section === "paginas" && previewUi.device === "esp32") renderModule();
    } catch (err) {
      setStatus(`Não foi possível procurar as portas (${stableNativeErrorCode(err)}).`, true);
    }
  }

  /** Salva o rascunho (se preciso) e mostra na placa a página dela aberta aqui; `true` quando chegou. */
  async function sendPageToBoard(okMessage: string): Promise<boolean> {
    try {
      if (dirty) {
        const saved = await saveGadgetsHubConfig(workingSnapshot.config);
        dirty = false;
        applyAuthoritativeSnapshot(saved, false);
      }
      const next = await pushGadgetsEsp32Frame(currentBoardPage()?.id ?? "", "state_json");
      adoptDeviceBridges(next.deviceBridges);
      // Com a porta em "Auto" o PC só envia quando o botão é apertado. Depois de um envio que deu certo, guarda a
      // porta usada para o envio automático (a cada ~1,5 s) voltar sozinho ao reiniciar o PC ou ao ficar inativo.
      const connection = workingSnapshot.config.general.connection;
      const usedPort = next.deviceBridges.esp32LastTarget.trim().toUpperCase();
      if (!connection.esp32SerialPort && next.deviceBridges.esp32LastTransport === "serial" && /^COM\d{1,3}$/.test(usedPort)) {
        connection.esp32SerialPort = usedPort;
        const kept = await saveGadgetsHubConfig(workingSnapshot.config);
        applyAuthoritativeSnapshot(kept, false);
        setStatus(`${okMessage} Porta ${usedPort} guardada para a placa atualizar sozinha.`, false);
        return true;
      }
      setStatus(okMessage, false);
      return true;
    } catch (err) {
      setStatus(`Não foi possível falar com a placa (${stableNativeErrorCode(err)}).`, true);
      return false;
    }
  }

  /** Ao trocar de página, a placa acompanha sem salvar nada; com rascunho pendente ela espera o salvar. */
  function followBoardPage(): void {
    if (dirty || !activeBoardPageId || !boardStageModel().connected) return;
    void pushGadgetsEsp32Frame(activeBoardPageId, "state_json")
      .then((next) => adoptDeviceBridges(next.deviceBridges))
      .catch(() => { });
  }

  /** Arraste e seleção dos blocos na tela da placa. */
  function bindBoardCanvas(page: GadgetsBoardPage): void {
    const grid = panel.querySelector<HTMLElement>("#gh-board-grid");
    if (!grid) return;
    /** Célula sob o ponteiro, considerando o tamanho real da grade na tela. */
    const cellAt = (x: number, y: number): { col: number; row: number } => {
      const r = grid.getBoundingClientRect();
      return {
        col: Math.max(0, Math.min(3, Math.floor(((x - r.left) / Math.max(1, r.width)) * 4))),
        row: Math.max(0, Math.min(2, Math.floor(((y - r.top) / Math.max(1, r.height)) * 3))),
      };
    };
    const select = (id: string) => {
      selectedBoardId = id;
      sideTab = "block";
      renderModule();
    };
    panel.querySelectorAll<HTMLElement>("[data-gh-bwid]").forEach((tile) => {
      const id = tile.dataset.ghBwid || "";
      tile.addEventListener("click", () => {
        if (Date.now() < suppressDragClickUntilMs) return;
        select(id);
      });
      tile.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          select(id);
        }
      });
      // Puxar o canto muda largura e altura, mostrando o resultado enquanto o dedo ou o mouse se move.
      tile.querySelector<HTMLElement>("[data-gh-bresize]")?.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        e.preventDefault();
        const block = boardWidgetsOf(page).find((w) => w.id === id);
        if (!block) return;
        const original = tile.innerHTML;
        const originalStyle = tile.getAttribute("style") || "";
        const card = summarizeBoardBlock(workingSnapshot, block, boardStageModel().clock);
        let rect = { col: block.col, row: block.row, w: block.w, h: block.h };
        startPointerDragSession(e, {
          pillLabel: `${block.w} × ${block.h}`,
          onStart: () => tile.classList.add("is-resizing"),
          onMove: (ev, pill) => {
            const cell = cellAt(ev.clientX, ev.clientY);
            const next = boardResizeRect(block, cell.col, cell.row);
            const fits = boardFits(boardWidgetsOf(page), next, id);
            if (next.w !== rect.w || next.h !== rect.h) {
              rect = next;
              tile.style.gridColumn = `${next.col + 1} / span ${next.w}`;
              tile.style.gridRow = `${next.row + 1} / span ${next.h}`;
              tile.innerHTML = renderBoardTileInner(card, next.w, next.h, block.id);
            }
            tile.classList.toggle("is-invalid", !fits);
            moveDragPill(pill, ev.clientX, ev.clientY, fits ? `${next.w} × ${next.h}` : "Sem espaço", !fits);
          },
          onDrop: () => {
            if (rect.w === block.w && rect.h === block.h) return;
            if (boardFits(boardWidgetsOf(page), rect, id)) {
              Object.assign(block, rect);
              selectedBoardId = id;
              sideTab = "block";
              dirty = true;
            } else {
              setStatus("Não há espaço para esse tamanho. Remova ou diminua o bloco ao lado.", true);
            }
            renderModule();
          },
          onCleanup: () => {
            tile.classList.remove("is-resizing", "is-invalid");
            tile.setAttribute("style", originalStyle);
            tile.innerHTML = original;
          },
        });
      });
      tile.addEventListener("pointerdown", (e) => {
        const block = boardWidgetsOf(page).find((w) => w.id === id);
        if (!block) return;
        const start = cellAt(e.clientX, e.clientY);
        const offset = { col: start.col - block.col, row: start.row - block.row };
        startPointerDragSession(e, {
          pillLabel: block.title,
          onStart: () => tile.classList.add("is-dragging"),
          onMove: (ev, pill) => moveDragPill(pill, ev.clientX, ev.clientY, block.title, false),
          onDrop: (ev) => {
            if (!isPointInsideRect(grid.getBoundingClientRect(), ev.clientX, ev.clientY)) return;
            const cell = cellAt(ev.clientX, ev.clientY);
            if (moveBoardWidget(boardWidgetsOf(page), id, cell.col - offset.col, cell.row - offset.row)) {
              selectedBoardId = id;
              dirty = true;
            } else {
              setStatus("Não há espaço para o bloco nesse lugar.", true);
            }
            renderModule();
          },
        });
      });
    });
  }

  /** Coloca um widget do Mapa na página da placa aberta (criando a primeira, se preciso). */
  function insertBoardWidget(widgetType: string, size: { w: number; h: number }, options: Record<string, string> | null): void {
    const spec = findCatalogSpec(widgetType);
    if (!BOARD_TYPES.includes(widgetType)) {
      setStatus(`"${spec.name}" ainda não funciona na placa ESP32.`, true);
      return;
    }
    if (!esp32Link(workingSnapshot, Math.floor(Date.now() / 1000)).connected) {
      setStatus("Conecte a placa ESP32 para montar as telas dela.", true);
      return;
    }
    const pages = workingSnapshot.config.boardPages ?? [];
    let page = currentBoardPage();
    if (!page) {
      page = { id: `board_${Date.now()}`, name: "Placa 1", boardWidgets: [] };
      workingSnapshot.config.boardPages = [...pages, page];
      activeBoardPageId = page.id;
    }
    const list = boardWidgetsOf(page);
    const wanted = boardSizeFor(size.w, size.h);
    // Sem espaço no tamanho escolhido, tenta versões menores do mesmo cartão.
    const slot = list.length < BOARD_MAX_BLOCKS
      ? findBoardSlot(list, wanted.w, wanted.h) ?? findBoardSlot(list, Math.min(2, wanted.w), 1) ?? findBoardSlot(list, 1, 1)
      : null;
    if (!slot) {
      setStatus(`A página "${page.name}" da placa está cheia. Crie outra página ou remova um widget.`, true);
      return;
    }
    const block: GadgetsWidgetPlacement = {
      id: `b_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      type: widgetType,
      title: spec.name,
      sub: "",
      options: options ? cloneHubData(options) : {},
      ...slot,
    };
    page.boardWidgets = [...list, block];
    selectedBoardId = block.id;
    dirty = true;
    setStatus(`"${spec.name}" adicionado na placa, página "${page.name}" (${slot.w}×${slot.h}). Clique em Salvar para enviar.`, false);
  }

  /** Cria uma página da placa (vazia ou com os blocos informados) e abre ela. */
  function addBoardPage(name: string, widgets: GadgetsWidgetPlacement[]): void {
    const pages = workingSnapshot.config.boardPages ?? [];
    if (pages.length >= BOARD_MAX_PAGES) {
      setStatus(`A placa guarda até ${BOARD_MAX_PAGES} páginas.`, true);
      return;
    }
    const created: GadgetsBoardPage = { id: `board_${Date.now()}`, name: name.slice(0, 48), boardWidgets: widgets };
    workingSnapshot.config.boardPages = [...pages, created];
    activeBoardPageId = created.id;
    selectedBoardId = widgets[0]?.id ?? "";
    sideTab = widgets.length ? "block" : "add";
    dirty = true;
    setStatus(`Página "${created.name}" criada para a placa.`, false);
    renderModule();
  }

  /** Nome, ordem, cópia e exclusão da página da placa aberta. */
  function bindBoardPageEvents(page: GadgetsBoardPage): void {
    const pages = workingSnapshot.config.boardPages ?? [];
    const index = pages.findIndex((p) => p.id === page.id);
    const nameInput = panel.querySelector<HTMLInputElement>("#gh-inp-page-name");
    if (nameInput) {
      const original = splitPageName(page.name, page.icon).name;
      // Só os rótulos mudam durante a digitação, para o campo não perder o foco.
      const apply = (value: string): void => {
        page.name = value;
        const tab = Array.from(panel.querySelectorAll<HTMLElement>("[data-gh-board-page]"))
          .find((el) => el.dataset.ghBoardPage === page.id);
        const label = tab?.querySelector<HTMLElement>(".gh-pg-lbl");
        if (label) label.textContent = value;
        const stage = panel.querySelector<HTMLElement>("#gh-stage-name-lbl");
        if (stage) stage.textContent = value;
        const title = panel.querySelector<HTMLElement>(".gh-board-title-txt");
        if (title) title.textContent = value;
      };
      /** Emoji digitado no começo do nome vira o ícone da página e sai do texto. */
      const commitName = (): void => {
        const typed = splitPageName(clean() || original, page.icon);
        page.name = typed.name || original;
        page.icon = typed.icon;
        if (nameInput.value !== page.name) nameInput.value = page.name;
        apply(page.name);
        // Atualiza no lugar (sem refazer o painel) para não engolir o clique em Salvar que causou o `change`.
        syncPageIconInPlace(panel, `[data-gh-board-page="${CSS.escape(page.id)}"]`, ".gh-board-title", page.icon);
        dirty = true;
        setStatus("Alterações pendentes", false);
      };
      const clean = (): string => nameInput.value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 48);
      nameInput.addEventListener("input", () => {
        apply(clean() || original);
        dirty = true;
        setStatus("Alterações pendentes", false);
      });
      nameInput.addEventListener("change", commitName);
      nameInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          nameInput.blur();
          void persistCurrentConfig();
        } else if (e.key === "Escape") {
          e.preventDefault();
          apply(original);
          nameInput.value = original;
          nameInput.blur();
        }
      });
    }
    panel.querySelector("#gh-btn-page-icon")?.addEventListener("click", () => {
      pageIconPickerOpen = !pageIconPickerOpen;
      renderModule();
    });
    panel.querySelectorAll<HTMLElement>("[data-gh-page-icon]").forEach((choice) => {
      choice.addEventListener("click", () => {
        // O nome digitado ainda no campo vale; o emoji que estava colado nele sai.
        page.name = splitPageName(page.name).name;
        page.icon = choice.dataset.ghPageIcon || page.icon;
        pageIconPickerOpen = false;
        dirty = true;
        setStatus("Alterações pendentes", false);
        renderModule();
      });
    });
    const move = (to: number): void => {
      if (to < 0 || to >= pages.length) return;
      [pages[index], pages[to]] = [pages[to], pages[index]];
      dirty = true;
      renderModule();
    };
    panel.querySelector("#gh-btn-board-page-left")?.addEventListener("click", () => move(index - 1));
    panel.querySelector("#gh-btn-board-page-right")?.addEventListener("click", () => move(index + 1));
    panel.querySelector("#gh-btn-board-page-dup")?.addEventListener("click", () => {
      const widgets = boardWidgetsOf(page).map((w, i) => ({ ...cloneHubData(w), id: `b_${Date.now()}_${i}` }));
      addBoardPage(`${page.name} (cópia)`, widgets);
    });
    panel.querySelector("#gh-btn-board-page-rem")?.addEventListener("click", () => {
      window.clearTimeout(pageConfirmTimer);
      if (pageConfirm?.pageId !== page.id || pageConfirm.action !== "delete") {
        pageConfirm = { pageId: page.id, action: "delete" };
        pageConfirmTimer = window.setTimeout(() => { pageConfirm = null; renderModule(); }, 4000);
      } else {
        pageConfirm = null;
        workingSnapshot.config.boardPages = pages.filter((p) => p.id !== page.id);
        selectedBoardId = "";
        dirty = true;
        reconcileSelection();
        setStatus(`Página "${page.name}" apagada da placa.`, false);
      }
      renderModule();
    });
  }

  /** Eventos da área da placa: páginas dela, tela e painel lateral. */
  function bindBoardSectionEvents(): void {
    const page = currentBoardPage();
    bindPagesDockNav();

    panel.querySelectorAll<HTMLElement>("[data-gh-board-page]").forEach((btn) => {
      const id = btn.dataset.ghBoardPage || "";
      btn.addEventListener("click", () => {
        if (Date.now() < suppressDragClickUntilMs) return;
        activeBoardPageId = id;
        selectedBoardId = "";
        pageConfirm = null;
        renderModule();
        followBoardPage();
      });
      btn.addEventListener("pointerdown", (e) => {
        const pages = workingSnapshot.config.boardPages ?? [];
        const item = pages.find((p) => p.id === id);
        if (!item) return;
        startReorderPointerDrag(e, {
          items: pages,
          itemId: id,
          selector: "[data-gh-board-page]",
          datasetKey: "ghBoardPage",
          axis: "grid",
          pillLabel: item.name,
          onCommit: (_fromIdx, toIdx, moved) => {
            activeBoardPageId = moved.id;
            dirty = true;
            setStatus(`Página "${moved.name}" movida para a posição ${toIdx + 1}.`, false);
            renderModule();
          },
        });
      });
    });
    panel.querySelectorAll("#gh-btn-board-new-page, #gh-btn-board-first-page").forEach((btn) => btn.addEventListener("click", () => {
      addBoardPage(`Página ${(workingSnapshot.config.boardPages?.length ?? 0) + 1}`, []);
    }));

    bindSidePanelCommonEvents();
    panel.querySelector("#gh-btn-dev-android")?.addEventListener("click", () => { previewUi.device = "android"; renderModule(); });
    panel.querySelector("#gh-btn-mode-layout")?.addEventListener("click", () => { editorMode = "layout"; renderModule(); });
    panel.querySelector("#gh-btn-mode-preview")?.addEventListener("click", () => { editorMode = "preview"; renderModule(); });
    panel.querySelector("#gh-btn-board-rescan")?.addEventListener("click", () => void rescanBoardPorts());
    panel.querySelector("#gh-btn-board-connect")?.addEventListener("click", async () => {
      const port = panel.querySelector<HTMLSelectElement>("#gh-sel-board-port")?.value || "";
      if (!port) return;
      const connection = workingSnapshot.config.general.connection;
      if (connection.esp32SerialPort !== port || connection.esp32Transport !== "serial") {
        connection.esp32SerialPort = port;
        connection.esp32Transport = "serial";
        dirty = true;
      }
      boardConnecting = true;
      renderModule();
      await sendPageToBoard(`Placa conectada em ${port}.`);
      boardConnecting = false;
      renderModule();
    });
    panel.querySelector("#gh-btn-board-send")?.addEventListener("click", async () => {
      await sendPageToBoard("Página salva e mostrada na placa.");
      renderModule();
    });
    panel.querySelector("#gh-btn-board-copy")?.addEventListener("click", () => {
      const phone = workingSnapshot.config.pages.find((p) => p.id === activePageId) ?? workingSnapshot.config.pages[0];
      const { widgets, skipped } = copyPhoneLayoutToBoard(phone.widgets);
      if (!widgets.length) return;
      addBoardPage(phone.name, widgets);
      if (skipped) setStatus(`Página copiada. ${skipped} bloco(s) do celular não existem na placa.`, false);
    });
    if (!page) return;
    bindBoardPageEvents(page);
    bindBoardCanvas(page);
    const selected = boardWidgetsOf(page).find((w) => w.id === selectedBoardId) ?? null;

    panel.querySelectorAll<HTMLElement>("[data-gh-badd]").forEach((btn) => btn.addEventListener("click", () => {
      const type = btn.dataset.ghBadd || "";
      const def = GADGETS_WIDGET_CATALOG.find((x) => x.type === type);
      if (!def) return;
      const list = boardWidgetsOf(page);
      const slot = list.length < BOARD_MAX_BLOCKS ? boardStartSizes(type).map(([w, h]) => findBoardSlot(list, w, h)).find(Boolean) : null;
      if (!slot) {
        setStatus("A tela da placa está cheia. Remova ou diminua um bloco.", true);
        return;
      }
      const block: GadgetsWidgetPlacement = {
        id: `b_${Date.now()}`, type, title: def.name, sub: "", ...slot, options: {},
      };
      page.boardWidgets = [...list, block];
      selectedBoardId = block.id;
      dirty = true;
      setStatus(`"${def.name}" adicionado à tela da placa.`, false);
      renderModule();
    }));

    if (!selected) return;
    const resize = (w: number, h: number) => {
      if (!resizeBoardWidget(boardWidgetsOf(page), selected.id, w, h)) {
        setStatus("Não há espaço para esse tamanho. Remova ou diminua outro bloco.", true);
        return;
      }
      dirty = true;
      renderModule();
    };
    panel.querySelectorAll<HTMLElement>("[data-gh-bsize]").forEach((btn) => btn.addEventListener("click", () => {
      const size = BOARD_SIZES.find((s) => s.id === btn.dataset.ghBsize);
      if (size) resize(size.w, size.h);
    }));
    panel.querySelectorAll<HTMLElement>("[data-gh-bw]").forEach((btn) => btn.addEventListener("click", () =>
      resize(Number(btn.dataset.ghBw), selected.h)));
    panel.querySelectorAll<HTMLElement>("[data-gh-bh]").forEach((btn) => btn.addEventListener("click", () =>
      resize(selected.w, Number(btn.dataset.ghBh))));
    panel.querySelector<HTMLSelectElement>("#gh-sel-board-metric")?.addEventListener("change", (e) => {
      const metric = (e.target as HTMLSelectElement).value;
      // O subtítulo antigo também influencia a métrica na placa, por isso é limpo junto.
      selected.sub = "";
      selected.title = GADGETS_WIDGET_CATALOG.find((item) => item.type === selected.type)?.name ?? "Bloco de métrica";
      selected.options = { ...selected.options, ...(selected.type === "chart" ? { metrics: JSON.stringify([metric]) } : { metric }) };
      dirty = true;
      (e.target as HTMLSelectElement).blur();
      renderModule();
    });
    const boardOptions = panel.querySelector<HTMLElement>("#gh-board-options");
    if (boardOptions) {
      bindWidgetOptionsEditorEvents(boardOptions, selected, boardOptionSpec(selected.type), () => {
        dirty = true;
        setStatus("Alterações pendentes", false);
      });
      // A prévia é montada de novo ao sair do campo, para não interromper a digitação.
      boardOptions.addEventListener("change", () => window.setTimeout(renderModule, 0));
      boardOptions.addEventListener("click", (e) => {
        if ((e.target as HTMLElement).closest("button")) window.setTimeout(renderModule, 0);
      });
    }
    panel.querySelector<HTMLSelectElement>("#gh-sel-board-sort")?.addEventListener("change", (e) => {
      selected.options = { ...selected.options, sort: (e.target as HTMLSelectElement).value };
      dirty = true;
      (e.target as HTMLSelectElement).blur();
      renderModule();
    });
    panel.querySelector<HTMLSelectElement>("#gh-sel-board-shortcut")?.addEventListener("change", (e) => {
      selected.options = { ...selected.options, id: (e.target as HTMLSelectElement).value };
      dirty = true;
      (e.target as HTMLSelectElement).blur();
      renderModule();
    });
    panel.querySelector("#gh-btn-board-dup")?.addEventListener("click", () => {
      const list = boardWidgetsOf(page);
      const slot = list.length < BOARD_MAX_BLOCKS
        ? findBoardSlot(list, selected.w, selected.h) ?? findBoardSlot(list, 1, 1)
        : null;
      if (!slot) {
        setStatus("Sem espaço livre na tela da placa.", true);
        return;
      }
      const copy = { ...cloneHubData(selected), id: `b_${Date.now()}`, ...slot };
      page.boardWidgets = [...list, copy];
      selectedBoardId = copy.id;
      dirty = true;
      renderModule();
    });
    panel.querySelector("#gh-btn-board-rem")?.addEventListener("click", () => {
      page.boardWidgets = boardWidgetsOf(page).filter((w) => w.id !== selected.id);
      selectedBoardId = "";
      dirty = true;
      renderModule();
    });
  }

  /** Área da placa: só as páginas criadas para ela. */
  function renderBoardPagesHtml(): string {
    const model = boardStageModel();
    const widgets = boardWidgetsOf(model.page);
    if (!widgets.some((w) => w.id === selectedBoardId)) selectedBoardId = widgets[0]?.id ?? "";
    return renderBoardSectionHtml({
      ...model,
      selectedId: selectedBoardId,
      sideTab,
      sideTabsHtml: renderSideTabsHtml(sideTab),
      addTabHtml: sideTab === "add" ? renderAddTabHtml(widgetSearch, widgetCategory, catalogMoreCats, BOARD_TYPES) : "",
      confirmRemovePage: pageConfirm?.pageId === model.page?.id && pageConfirm?.action === "delete",
      iconPickerOpen: pageIconPickerOpen,
    });
  }

  /** Renderiza a aba `Páginas`: faixa de páginas, tela do celular à esquerda e painel Adicionar/Bloco/Página à direita. */
  function renderPagesSectionHtml(): string {
    previewUi.panelPendingSave = dirty;
    if (previewUi.device === "esp32") return renderBoardPagesHtml();
    const pages = workingSnapshot.config.pages;
    const page = pages.find((p) => p.id === activePageId) ?? pages[0];
    // Trocar de página fecha o seletor de ícone e cancela confirmações pendentes.
    if (page.id !== headerPageId) {
      headerPageId = page.id;
      pageIconPickerOpen = false;
      pageConfirm = null;
    }
    const pageIdx = pages.findIndex((p) => p.id === page.id);
    const selWidget = page.widgets.find((w) => w.id === selectedWidgetId) ?? page.widgets[0] ?? null;
    const selDef = selWidget ? GADGETS_WIDGET_CATALOG.find((x) => x.type === selWidget.type) : null;
    const isHomePage = workingSnapshot.config.general.display.homePage === page.id;

    const guideCells: string[] = [];
    // Desenha células pontilhadas apenas nas coordenadas livres da grade 12×6.
    for (let r = 0; r < GADGETS_GRID_ROWS; r += 1) {
      for (let c = 0; c < GADGETS_GRID_COLS; c += 1) {
        if (!isCellOccupied(page, c, r)) {
          guideCells.push(`<span class="gh-cell-guide" style="grid-column:${c + 1}; grid-row:${r + 1};"></span>`);
        }
      }
    }

    const pageModel = {
      device: previewUi.device,
      page,
      pageIndex: pageIdx,
      pageCount: pages.length,
      isHome: isHomePage,
      mode: editorMode,
      iconPickerOpen: pageIconPickerOpen,
      confirm: pageConfirm?.pageId === page.id ? pageConfirm.action : null,
      idleReturnSec: workingSnapshot.config.general.display.idleReturnSec,
      cornerRadius: workingSnapshot.config.general.display.cornerRadius,
    };
    const sideBody = sideTab === "add"
      ? renderAddTabHtml(widgetSearch, widgetCategory, catalogMoreCats)
      : sideTab === "page"
        ? renderPageSettingsHtml(pageModel)
        : renderBlockTabHtml({
          widgets: page.widgets,
          selected: selWidget,
          advancedOpen: blockAdvancedOpen,
          canResetOptions: Object.keys(selWidget?.options || {}).length > 0,
          extraHtml: selWidget ? renderCardSetupHtml(selWidget, workingSnapshot) + renderWidgetDependenciesHtml(selWidget.type, workingSnapshot, {
            installingId: sectionsUi.installingDepId,
            probing: sectionsUi.probingDeps,
            feedback: sectionsUi.depFeedback,
          }) : "",
          optionsHtml: selWidget ? renderWidgetOptionsEditorHtml(selWidget, selDef ?? undefined, workingSnapshot) : "",
        });
    const sideKey = `${previewUi.device}:${sideTab}:${page.id}:${sideTab === "block" ? selWidget?.id ?? "" : ""}`;

    return `
      <div class="gh-pages-dock gh-card" aria-label="Páginas da grade 12×6">
        <button type="button" class="gh-dock-nav-btn" id="gh-btn-pages-prev" aria-label="Rolar páginas para a esquerda" title="Mover para a esquerda (ou Shift + Scroll)">
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M10 3.5L5.5 8 10 12.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
        <div class="gh-pages-track" role="list" title="Use os botões &lt; &gt; ou Shift + Scroll para navegar entre as páginas">
          ${pages.map((p) => {
      const pIsHome = workingSnapshot.config.general.display.homePage === p.id;
      return `
              <button type="button" role="listitem" class="gh-page-item ${p.shown === false ? "is-hidden-pg" : ""}" data-gh-page="${escapeHubHtml(p.id)}" aria-pressed="${p.id === page.id}" title="${escapeHubHtml(p.name)} · ${p.widgets.length} blocos · arraste para mudar a ordem">
                ${pageLabelHtml(p.icon, p.name)}
                ${pIsHome ? `<span class="gh-pg-home-mark" title="Página inicial">★</span>` : ""}
                ${p.shown === false ? `<span class="gh-pg-off">escondida</span>` : ""}
              </button>
            `;
    }).join("")}
        </div>
        <button type="button" class="gh-dock-nav-btn" id="gh-btn-pages-next" aria-label="Rolar páginas para a direita" title="Mover para a direita (ou Shift + Scroll)">
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M6 3.5L10.5 8 6 12.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
        <button type="button" class="gh-btn is-sm gh-pages-new-btn" id="gh-btn-new-page">+ Nova página</button>
      </div>

      <div class="gh-studio">
        <div class="gh-card gh-studio-stage">
            ${renderPageStageHeaderHtml(pageModel)}

            ${editorMode === "preview" ? `
              <div class="gh-pg-mode-bar">
                <span class="gh-sc-hint">Simulação em tempo real · clique para interagir</span>
                <div class="gh-controls-row">
                  <button type="button" class="gh-btn is-sm" id="gh-btn-lp-media-tog">${previewUi.media.overrideActive && previewUi.media.playing ? "Mídia: Simulação ativa" : "Mídia: Telemetria real (SMTC)"}</button>
                </div>
              </div>
            ` : ""}

            <div class="gh-studio-canvas" data-gh-canvas="${editorMode === "layout" ? "grid" : previewUi.device}">
            ${editorMode === "layout" ? `
              <div id="gh-edit-host"></div>
              <div class="gh-grid-12x6" id="gh-grid-12x6">
                ${guideCells.join("")}
                <div id="gh-drop-ghost" class="gh-drop-ghost" hidden></div>
                ${page.widgets.map((w) => `
                  <div role="button" tabindex="0" class="gh-widget-tile ${selWidget?.id === w.id ? "is-selected" : ""}" data-gh-wid="${escapeHubHtml(w.id)}" aria-label="${escapeHubHtml(widgetLabel(w, page.widgets))}" aria-pressed="${selWidget?.id === w.id}" style="grid-column:${w.col + 1} / span ${w.w}; grid-row:${w.row + 1} / span ${w.h};">
                    <span class="gh-tile-tag" aria-hidden="true">${getWidgetSvgIcon(w.type)}<span>${escapeHubHtml(widgetLabel(w, page.widgets))}</span></span>
                    <span class="gh-resize-handle" data-gh-resize="${escapeHubHtml(w.id)}" title="Redimensionar"></span>
                  </div>
                `).join("")}
              </div>
            ` : `<div id="gh-lp-preview-host">${renderLivePreviewDeviceHtml(workingSnapshot, page, previewUi)}</div>`}
            </div>
            <p class="gh-studio-hint">${editorMode === "layout"
        ? "Arraste para mudar de lugar. Clique em um bloco para ajustar."
        : "Assim a página aparece no celular. Para mover os blocos, volte para “Editar blocos”."}</p>
        </div>

        <aside class="gh-card gh-studio-side" aria-label="Editar a página">
          ${renderSideTabsHtml(sideTab)}
          <div class="gh-side-body ${sideTab === "add" ? "is-add" : ""} ${sideTab === "block" ? "gh-selected-widget-bar" : ""}" data-gh-side-key="${escapeHubHtml(sideKey)}">
            ${sideBody}
          </div>
        </aside>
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
    if (section === "regras") return renderRulesSectionHtml(workingSnapshot, sectionsUi);
    if (section === "webhooks") return renderWebhooksSectionHtml(workingSnapshot, sectionsUi);
    if (section === "geral") return renderGeneralSectionHtml(workingSnapshot, sectionsUi);
    if (section === "conexoes") return renderConnectionsSectionHtml(workingSnapshot, connectionsUi, authoritativeSnapshot.config);
    if (section === "avancado") return renderAdvancedSectionHtml(workingSnapshot, sectionsUi);
    syncMapPages();
    return renderWidgetMapSectionHtml(sectionsUi, workingSnapshot, previewUi);
  }

  /** Renderiza todo o painel do Gadgets Hub com sub-abas superiores e preservação de rolagem interna. */
  function renderModule(): void {
    cancelActivePointerDrag();
    if (section === "mapa") {
      const catalog = filterWidgetMapItems(sectionsUi);
      if (!catalog.some((item) => item.type === sectionsUi.mapSelectedType)) {
        sectionsUi.mapSelectedType = catalog[0]?.type ?? "";
        sectionsUi.mapPreviewSize = "default";
        sectionsUi.mapExpanded = true;
        sectionsUi.mapDetailsOpen = false;
      }
      syncMapDestination();
      prepareMapDemo();
    }
    const prevPanelScroll = panel.scrollTop;
    const prevContentScroll = panel.querySelector<HTMLElement>(".gh-content")?.scrollTop ?? 0;
    const prevParentScroll = panel.parentElement?.scrollTop ?? 0;
    const prevCatalogScroll = panel.querySelector<HTMLElement>(".gh-catalog-list")?.scrollTop ?? 0;
    const prevSide = panel.querySelector<HTMLElement>(".gh-side-body");
    const prevSideKey = prevSide?.dataset.ghSideKey;
    const prevSideScroll = prevSide?.scrollTop ?? 0;
    const prevPagesTrackScroll = panel.querySelector<HTMLElement>(".gh-pages-track")?.scrollLeft ?? 0;
    const prevAdapterScroll = panel.querySelector<HTMLElement>("#gh-net-adapter-list")?.scrollTop ?? 0;
    const prevMapScroll = panel.querySelector<HTMLElement>(".gh-map-wrap")?.scrollTop ?? 0;
    panel.hidden = !isActive;
    syncHeaderActions();
    parkHtmlCards(panel);
    panel.innerHTML = `
      <div class="gh-body ${surface === "settings" ? "gh-settings-layout" : ""}">
        ${surface === "settings" ? `<nav class="gh-subnav gh-settings-nav" aria-label="Configurações do Painel">
          ${CONFIG_SECTIONS.map(([id, label]) => `<button type="button" class="gh-nav-btn" data-gh-sec="${id}" aria-pressed="${section === id}">${label}</button>`).join("")}
        </nav>` : ""}
        <div class="gh-content">${renderSectionBody()}</div>
      </div>
      ${renderTemplateModalHtml()}
    `;
    bindPanelEvents();
    syncBoardPolling();
    const nextContent = panel.querySelector<HTMLElement>(".gh-content");
    const nextCatalog = panel.querySelector<HTMLElement>(".gh-catalog-list");
    const nextPagesTrack = panel.querySelector<HTMLElement>(".gh-pages-track");
    const nextAdapterList = panel.querySelector<HTMLElement>("#gh-net-adapter-list");
    const nextMapWrap = panel.querySelector<HTMLElement>(".gh-map-wrap");
    if (nextContent && prevContentScroll > 0) nextContent.scrollTop = prevContentScroll;
    if (nextCatalog && prevCatalogScroll > 0) nextCatalog.scrollTop = prevCatalogScroll;
    const nextSide = panel.querySelector<HTMLElement>(".gh-side-body");
    // Só devolve a rolagem quando o painel lateral continua mostrando o mesmo assunto.
    if (nextSide && prevSideScroll > 0 && nextSide.dataset.ghSideKey === prevSideKey) nextSide.scrollTop = prevSideScroll;
    if (nextPagesTrack && prevPagesTrackScroll > 0) nextPagesTrack.scrollLeft = prevPagesTrackScroll;
    if (nextAdapterList && prevAdapterScroll > 0) nextAdapterList.scrollTop = prevAdapterScroll;
    if (nextMapWrap && prevMapScroll > 0) nextMapWrap.scrollTop = prevMapScroll;
    if (prevPanelScroll > 0) panel.scrollTop = prevPanelScroll;
    if (panel.parentElement && prevParentScroll > 0) panel.parentElement.scrollTop = prevParentScroll;

    // Aplica transições Motion apenas ao abrir o módulo, trocar de seção ou exibir o catálogo de templates.
    if (isActive) {
      if (pendingPanelReveal) {
        pendingPanelReveal = false;
        lastAnimatedSection = section;
        motion.animatePanelReveal({
          header: panel.querySelector<HTMLElement>(".gh-map-heading, .gh-settings-nav"),
          blocks: Array.from(panel.querySelectorAll<HTMLElement>(".gh-pages-dock, .gh-content .gh-card")),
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
    const style = getComputedStyle(gridEl);
    const scale = gridEl.offsetWidth > 0 ? r.width / gridEl.offsetWidth : 1;
    const left = (parseFloat(style.paddingLeft) || 0) * scale;
    const top = (parseFloat(style.paddingTop) || 0) * scale;
    const innerW = Math.max(1, r.width - left - (parseFloat(style.paddingRight) || 0) * scale);
    const innerH = Math.max(1, r.height - top - (parseFloat(style.paddingBottom) || 0) * scale);
    const col = Math.floor(((clientX - r.left - left) / innerW) * GADGETS_GRID_COLS);
    const row = Math.floor(((clientY - r.top - top) / innerH) * GADGETS_GRID_ROWS);
    return { col: Math.max(0, Math.min(GADGETS_GRID_COLS - 1, col)), row: Math.max(0, Math.min(GADGETS_GRID_ROWS - 1, row)) };
  }

  function bindPanelEvents(): void {
    panel.querySelector("#gh-btn-open-shortcuts")?.addEventListener("click", () => openSettings("shortcuts"));
    panel.querySelectorAll<HTMLElement>("[data-gh-sec]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const configSection = CONFIG_SECTIONS.find(([id]) => id === btn.dataset.ghSec);
        if (!configSection) return;
        section = settingsSection = configSection[0];
        renderModule();
        panel.querySelector<HTMLButtonElement>(`[data-gh-sec="${settingsSection}"]`)?.focus({ preventScroll: true });
      }),
    );

    if (section === "paginas") {
      if (previewUi.device === "esp32") bindBoardSectionEvents();
      else bindPagesEvents();
    }
    else if (section === "atalhos") bindShortcutsEvents();
    else if (section === "regras") bindRulesEvents();
    else if (section === "webhooks") bindWebhooksEvents();
    else if (section === "geral") bindGeneralEvents();
    else if (section === "conexoes") {
      bindPermissionToggles();
      const root = panel.querySelector<HTMLElement>("[data-gh-conn-root]");
      if (root) {
        bindConnectionsSection(root, connectionsUi, syncConnectionsInPlace, () => {
          section = settingsSection = "geral";
          sectionsUi.generalCategory = "ai";
          renderModule();
        });
      }
    }
    else if (section === "avancado") bindAdvancedEvents();
    else bindMapEvents();
    syncDeviceBridgeAutoProbeTimer();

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
    syncAllRangeFills(panel);
  }

  /** Setas, rolagem e esmaecimento da faixa de páginas. */
  function bindPagesDockNav(): void {
    const pagesTrack = panel.querySelector<HTMLElement>(".gh-pages-track");
    const pagesPrevBtn = panel.querySelector<HTMLButtonElement>("#gh-btn-pages-prev");
    const pagesNextBtn = panel.querySelector<HTMLButtonElement>("#gh-btn-pages-next");

    /** Sincroniza estado habilitado e indicadores de borda dos botões `<` e `>` na faixa de páginas. */
    const syncPagesDockNav = () => {
      if (!pagesTrack) return;
      const maxScroll = Math.max(0, pagesTrack.scrollWidth - pagesTrack.clientWidth);
      const hasOverflow = maxScroll > 2;
      const atStart = pagesTrack.scrollLeft <= 2;
      const atEnd = pagesTrack.scrollLeft >= maxScroll - 2;
      if (pagesPrevBtn) {
        pagesPrevBtn.hidden = !hasOverflow;
        pagesPrevBtn.disabled = atStart;
      }
      if (pagesNextBtn) {
        pagesNextBtn.hidden = !hasOverflow;
        pagesNextBtn.disabled = atEnd;
      }
      pagesTrack.classList.toggle("has-fade-left", hasOverflow && !atStart);
      pagesTrack.classList.toggle("has-fade-right", hasOverflow && !atEnd);
    };

    if (pagesTrack) {
      // Aguarda um frame para garantir medidas reais após renderização antes de exibir `<` e `>`.
      requestAnimationFrame(syncPagesDockNav);
      if (typeof ResizeObserver === "function") {
        pagesDockObserver?.disconnect();
        pagesDockObserver = new ResizeObserver(syncPagesDockNav);
        pagesDockObserver.observe(pagesTrack);
      }
      pagesTrack.addEventListener("scroll", syncPagesDockNav, { passive: true });
      pagesTrack.addEventListener("wheel", (e) => {
        if (!e.shiftKey && Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
        const delta = Math.abs(e.deltaX) >= Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        if (delta === 0) return;
        e.preventDefault();
        pagesTrack.scrollLeft += delta;
        syncPagesDockNav();
      }, { passive: false });
      pagesPrevBtn?.addEventListener("click", () => {
        pagesTrack.scrollBy({ left: -240, behavior: "smooth" });
      });
      pagesNextBtn?.addEventListener("click", () => {
        pagesTrack.scrollBy({ left: 240, behavior: "smooth" });
      });
    }
  }

  /** Abas do painel lateral, busca e categorias: iguais no celular e na placa. */
  function bindSidePanelCommonEvents(): void {
    panel.querySelectorAll<HTMLElement>("[data-gh-side]").forEach((tab) => {
      tab.addEventListener("click", () => {
        sideTab = tab.dataset.ghSide as SideTab;
        renderModule();
        panel.querySelector<HTMLButtonElement>(`[data-gh-side="${sideTab}"]`)?.focus({ preventScroll: true });
      });
    });
    panel.querySelector("#gh-inp-w-search")?.addEventListener("input", (e) => {
      widgetSearch = (e.target as HTMLInputElement).value;
      renderModule();
      panel.querySelector<HTMLInputElement>("#gh-inp-w-search")?.focus();
    });
    panel.querySelector("#gh-btn-more-cats")?.addEventListener("click", (e) => {
      const open = (e.currentTarget as HTMLElement).getAttribute("aria-expanded") === "true";
      catalogMoreCats = !open;
      if (open && widgetCategory !== "Todas") widgetCategory = "Todas";
      renderModule();
    });
    panel.querySelectorAll<HTMLElement>("[data-gh-wcat]").forEach((b) =>
      b.addEventListener("click", () => { widgetCategory = b.dataset.ghWcat || "Todas"; renderModule(); }),
    );
  }

  function bindPagesEvents(): void {
    const pages = workingSnapshot.config.pages;
    const page = pages.find((p) => p.id === activePageId) ?? pages[0];
    const selWidget = page.widgets.find((w) => w.id === selectedWidgetId) ?? page.widgets[0] ?? null;

    bindPagesDockNav();

    panel.querySelectorAll<HTMLElement>("[data-gh-page]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (Date.now() < suppressDragClickUntilMs) return;
        activePageId = btn.dataset.ghPage || page.id;
        void setGadgetsActivePage(activePageId).catch(() => { });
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
          axis: "grid",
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

    const pageNameInput = panel.querySelector<HTMLInputElement>("#gh-inp-page-name");
    if (pageNameInput) {
      const originalPageName = page.name;
      // Atualiza nome, rótulo da pílula e status sem reconstruir o DOM para nunca perder foco nem engolir cliques no botão Salvar.
      const syncPageNameInPlace = (commitBlankFallback: boolean): void => {
        const cleaned = pageNameInput.value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 48);
        let iconFromName = false;
        if (cleaned) {
          // Ao confirmar, o emoji do começo do nome vira o ícone da página.
          const typed = commitBlankFallback ? splitPageName(cleaned, page.icon) : null;
          page.name = typed ? typed.name || cleaned : cleaned;
          if (typed?.icon && typed.icon !== page.icon) {
            page.icon = typed.icon;
            iconFromName = true;
          }
          if (typed && pageNameInput.value !== page.name) pageNameInput.value = page.name;
        } else if (commitBlankFallback) {
          pageNameInput.value = page.name || originalPageName;
        }
        dirty = true;
        setStatus("Alterações pendentes", false);
        const pill = Array.from(panel.querySelectorAll<HTMLElement>("[data-gh-page]"))
          .find((el) => el.dataset.ghPage === page.id);
        const pillLabel = pill?.querySelector<HTMLElement>(".gh-pg-lbl");
        if (pillLabel) pillLabel.textContent = page.name;
        const stageLabel = panel.querySelector<HTMLElement>("#gh-stage-name-lbl");
        if (stageLabel) stageLabel.textContent = page.name;
        if (pill) pill.title = `${page.name} · ${page.widgets.length} blocos · arraste para mudar a ordem`;
        // O ícone novo aparece nas abas e no título sem refazer o painel (o clique em Salvar não pode se perder).
        if (iconFromName) syncPageIconInPlace(panel, `[data-gh-page="${CSS.escape(page.id)}"]`, null, page.icon);
      };

      pageNameInput.addEventListener("input", () => syncPageNameInPlace(false));
      pageNameInput.addEventListener("change", () => syncPageNameInPlace(true));
      pageNameInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          syncPageNameInPlace(true);
          pageNameInput.blur();
          void persistCurrentConfig();
        } else if (e.key === "Escape") {
          e.preventDefault();
          page.name = originalPageName;
          pageNameInput.value = originalPageName;
          const pillLabel = Array.from(panel.querySelectorAll<HTMLElement>("[data-gh-page]"))
            .find((el) => el.dataset.ghPage === page.id)
            ?.querySelector<HTMLElement>(".gh-pg-lbl");
          if (pillLabel) pillLabel.textContent = originalPageName;
          const stageLabel = panel.querySelector<HTMLElement>("#gh-stage-name-lbl");
          if (stageLabel) stageLabel.textContent = originalPageName;
          pageNameInput.blur();
        }
      });
    }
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
    /** Pede um segundo clique antes de apagar; devolve `true` quando já foi confirmado. */
    const confirmPageAction = (action: "delete" | "clear"): boolean => {
      window.clearTimeout(pageConfirmTimer);
      if (pageConfirm?.pageId === page.id && pageConfirm.action === action) {
        pageConfirm = null;
        return true;
      }
      pageConfirm = { pageId: page.id, action };
      pageConfirmTimer = window.setTimeout(() => {
        pageConfirm = null;
        renderModule();
      }, 4_000);
      renderModule();
      return false;
    };
    panel.querySelector("#gh-btn-page-icon")?.addEventListener("click", () => {
      pageIconPickerOpen = !pageIconPickerOpen;
      renderModule();
    });
    panel.querySelectorAll<HTMLElement>("[data-gh-page-icon]").forEach((choice) => {
      choice.addEventListener("click", () => {
        page.icon = choice.dataset.ghPageIcon || page.icon;
        // Quem digitou um emoji no nome para servir de ícone não precisa vê-lo duas vezes.
        page.name = stripLeadingEmoji(page.name);
        pageIconPickerOpen = false;
        dirty = true;
        setStatus("Alterações pendentes", false);
        renderModule();
      });
    });
    panel.querySelector("#gh-btn-del-page")?.addEventListener("click", () => {
      if (pages.length <= 1 || !confirmPageAction("delete")) return;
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
      if (!confirmPageAction("clear")) return;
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
    bindSidePanelCommonEvents();
    panel.querySelector("#gh-rng-radius")?.addEventListener("input", (e) => {
      // Só o número muda durante o arraste: redesenhar o painel soltaria o controle da mão.
      const radius = Number((e.target as HTMLInputElement).value);
      workingSnapshot.config.general.display.cornerRadius = radius;
      const label = panel.querySelector("#gh-radius-val");
      if (label) label.textContent = `${radius} px`;
      dirty = true;
    });
    panel.querySelector("#gh-rng-radius")?.addEventListener("change", () => renderModule());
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
        sideTab = "block";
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
              setStatus(gridEl ? "Solte o widget sobre a grade 12×6 ou clique em + Add." : "Alterne para Grade 12×6 para arrastar ou clique em + Add.", false);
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

    panel.querySelector("#gh-sel-block")?.addEventListener("change", (e) => {
      selectedWidgetId = (e.target as HTMLSelectElement).value;
      renderModule();
    });
    panel.querySelector("#gh-blk-adv")?.addEventListener("toggle", (e) => {
      blockAdvancedOpen = (e.target as HTMLDetailsElement).open;
    });

    if (selWidget) {
      panel.querySelectorAll<HTMLElement>("[data-gh-size]").forEach((button) => {
        button.addEventListener("click", () => {
          const preset = blockSizePresets(selWidget.type).find((p) => p.id === button.dataset.ghSize);
          if (!preset) return;
          // Tenta crescer no mesmo lugar; se não couber, procura outro espaço livre na página.
          const inPlace = clampGridRect({ col: selWidget.col, row: selWidget.row, w: preset.w, h: preset.h }, 1, 1);
          const others = { ...page, widgets: page.widgets.filter((w) => w.id !== selWidget.id) };
          const rect = hasWidgetCollision(page, inPlace, selWidget.id) ? findFreeGridSlot(others, preset.w, preset.h) : inPlace;
          if (!rect || rect.w !== preset.w || rect.h !== preset.h) {
            setStatus(`Não há espaço para o tamanho ${preset.label}. Mova ou diminua outro bloco.`, true);
            return;
          }
          applyWidgetGeometry(page, selWidget, rect, `Tamanho ${preset.label} aplicado.`);
          renderModule();
        });
      });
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
      panel.querySelector("#gh-btn-reset-wopts")?.addEventListener("click", () => {
        selWidget.options = {};
        dirty = true;
        setStatus(`Opções de "${selWidget.title}" restauradas para o padrão.`, false);
        renderModule();
      });
      const selBar = panel.querySelector<HTMLElement>(".gh-selected-widget-bar");
      const selOptSpec = GADGETS_WIDGET_CATALOG.find((x) => x.type === selWidget.type);
      if (selBar) {
        bindDependencyPanelInContainer(selBar, renderModule);
        bindWidgetOptionsEditorEvents(selBar, selWidget, selOptSpec, (needsFullRebuild) => {
          dirty = true;
          if (needsFullRebuild) {
            renderModule();
            return;
          }
          setStatus("Alterações pendentes", false);
          syncCardSetups(panel, workingSnapshot, selWidget);
          rerenderLivePreviewInPlace(false);
        });
      }
    }

    panel.querySelectorAll<HTMLElement>("[data-gh-addw]").forEach((b) =>
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        insertCatalogWidget(page, b.dataset.ghAddw || "", null);
        renderModule();
      }),
    );

    if (editorMode === "preview") bindLivePreviewEvents();
    else mountEditCanvas(page);
  }

  /** Encaixa os quadros dos cartões HTML personalizados e entrega os dados atuais. */
  function mountHtmlCards(): void {
    syncHtmlCards(panel, htmlCardData(workingSnapshot.system, workingSnapshot.liveSignals));
  }

  /** Pausa ou retoma as regras, pela aba Regras ou pelo cartão da página. */
  async function toggleRulesPause(): Promise<void> {
    const currentlyPaused = Boolean(workingSnapshot.rulesPausedUntilEpoch && workingSnapshot.rulesPausedUntilEpoch * 1000 > Date.now());
    try {
      const next = await toggleGadgetsRulesPause(!currentlyPaused);
      applyAuthoritativeSnapshot(next, true);
    } catch (err) {
      setStatus(`Falha ao pausar regras (${stableNativeErrorCode(err)}).`, true);
    }
  }

  function bindLivePreviewEvents(): void {
    panel.querySelectorAll("[data-pw-rules-pause]").forEach((button) => button.addEventListener("click", () => void toggleRulesPause()));
    const viewport = panel.querySelector<HTMLElement>("#gh-lp-viewport");
    watchPreviewScale();
    if (!previewUi.overviewOpen) {
      paintTimedPanelWidgets(panel.querySelector<HTMLElement>(`[data-gh-lp-page="${CSS.escape(activePageId)}"]`));
    }
    // Os botões manuais mantêm o mesmo escopo de página da navegação do painel.
    panel.querySelectorAll<HTMLButtonElement>("#gh-lp-preview-host [data-pw-stack-move]").forEach((button) => {
      button.addEventListener("click", () => {
        if (button.closest<HTMLElement>("[data-gh-lp-page]")?.dataset.ghLpPage === activePageId && moveSmartStack(button)) {
          rerenderLivePreviewInPlace();
        }
      });
    });
    // A prévia real recebe os controles que só alteram a própria tela.
    panel.querySelectorAll<HTMLButtonElement>("#gh-lp-preview-host [data-pw-local]").forEach((button) => {
      button.addEventListener("click", () => {
        if (button.closest<HTMLElement>("[data-gh-lp-page]")?.dataset.ghLpPage === activePageId) triggerLocalPanelWidget(button);
      });
    });
    // Encaminha somente ações de cartões salvos, evitando reenvios durante a gravação.
    panel.querySelectorAll<HTMLButtonElement>("#gh-lp-preview-host [data-pw-action]").forEach((button) => {
      button.addEventListener("click", async () => {
        if (dirty || panelActionPending) return;
        const pageId = button.closest<HTMLElement>("[data-gh-lp-page]")?.dataset.ghLpPage;
        const stack = button.closest<HTMLElement>("[data-pw-stack]");
        const layer = button.closest<HTMLElement>("[data-pw-layer]")?.dataset.pwLayer;
        const widgetId = stack?.dataset.pwStack ?? button.closest<HTMLElement>("[data-pw-widget]")?.dataset.pwWidget;
        const action = readPanelWidgetAction(button);
        if (!pageId || !widgetId || !action || pageId !== activePageId) return;
        panelActionPending = true;
        button.disabled = true;
        try {
          if (action.kind.startsWith("focus_")) unlockFocusCue();
          const next = await applyGadgetsPanelWidget(pageId, widgetId, action, layer);
          if (action.kind === "open_playlist") showPreviewToast("Playlist aberta no Windows.");
          applyAuthoritativeSnapshot(next, true, true);
        } catch {
          setStatus(action.kind === "open_playlist" ? "Não foi possível abrir a playlist." : "Não foi possível atualizar o cartão do Painel.", true);
        } finally {
          panelActionPending = false;
          if (button.isConnected) button.disabled = false;
        }
      });
    });

    panel.querySelectorAll<HTMLElement>("[data-gh-lp-go], [data-gh-lp-ov]").forEach((b) =>
      b.addEventListener("click", () => {
        activePageId = b.dataset.ghLpGo || b.dataset.ghLpOv || activePageId;
        void setGadgetsActivePage(activePageId).catch(() => { });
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
        .catch(() => { });
    });
    panel.querySelectorAll<HTMLElement>("[data-gh-lp-companion]").forEach((b) =>
      b.addEventListener("click", () => {
        previewUi.companionBurstUntilMs = Date.now() + 2600;
        showPreviewToast("Tokibi · Magia ao toque!");
        renderModule();
        void triggerGadgetsCompanionInteract()
          .then((next) => applyAuthoritativeSnapshot(next, true))
          .catch(() => { });
      }),
    );
    /** Aciona um atalho cadastrado e mostra o resultado devolvido pelo Windows. */
    const runShortcut = async (id: string): Promise<void> => {
      try {
        const next = await testGadgetsShortcut(id);
        applyAuthoritativeSnapshot(next, false);
        showPreviewToast(next.liveSignals.syncToastText || "Atalho acionado");
      } catch (err) {
        const code = stableNativeErrorCode(err);
        setStatus(controlErrorText(code) ?? `Falha no atalho (${code}).`, true);
      }
    };
    panel.querySelectorAll<HTMLElement>("[data-pw-key]").forEach((key) => {
      key.addEventListener("pointerdown", (e) => startShortcutHold(e, (id) => void runShortcut(id)));
      key.addEventListener("click", () => {
        const id = clickedShortcut(key);
        if (id) void runShortcut(id);
      });
    });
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
          .catch(() => { });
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
        setStatus(audioErrorText(stableNativeErrorCode(err)), true);
      }
    };

    // Protege seletores deslizantes em curso contra substituição pelo tick de 2 segundos.
    panel.querySelectorAll<HTMLInputElement>("#gh-lp-wasapi-master-vol, input[data-pw-audio], input[data-pw-deck], input[data-pw-brightness]").forEach((inp) => {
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
    // Cartões de áudio compartilhados com o Companion: cada controle carrega o próprio comando.
    for (const kind of ["click", "change"] as const) {
      panel.querySelectorAll<HTMLElement>("[data-pw-audio]").forEach((control) =>
        control.addEventListener(kind, () => {
          const action = readPanelAudioAction(control, kind);
          if (!action) return;
          activeRangeDrag = false;
          void invokeAudioCtrl(action.command, action.toast);
        }),
      );
    }
    panel.querySelectorAll<HTMLElement>("[data-pw-ptt]").forEach((button) =>
      button.addEventListener("pointerdown", () => {
        startPushToTalk(button, (action, renewal) => {
          if (renewal) void setGadgetsAudioControl(action.command).catch(() => undefined);
          else void invokeAudioCtrl(action.command, action.toast);
        });
      }),
    );
    panel.querySelectorAll<HTMLInputElement>("[data-pw-brightness]").forEach((inp) =>
      inp.addEventListener("change", async () => {
        activeRangeDrag = false;
        const monitorId = inp.dataset.pwBrightness || "";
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
    panel.querySelectorAll<HTMLElement>("[data-pw-power]").forEach((b) =>
      b.addEventListener("click", async () => {
        const guid = b.dataset.pwPower || "";
        try {
          const next = await setGadgetsPowerPlan(guid);
          applyAuthoritativeSnapshot(next, true);
          showPreviewToast("Plano de energia alterado");
        } catch (err) {
          setStatus(`Falha ao trocar plano (${stableNativeErrorCode(err)}).`, true);
        }
      }),
    );
    panel.querySelectorAll<HTMLElement>("[data-pw-procsort]").forEach((b) =>
      b.addEventListener("click", () => {
        applyProcessSort(b);
        renderModule();
      }),
    );
    /** Executa um comando do Control Deck e mostra o resultado. */
    const invokeDeckCommand = async (cmd: Parameters<typeof executeGadgetsDeckCommand>[0]): Promise<void> => {
      try {
        const next = await executeGadgetsDeckCommand(cmd);
        applyAuthoritativeSnapshot(next, true);
        showPreviewToast(next.liveSignals.syncToastText || "Ação executada no Control Deck");
      } catch (err) {
        const code = stableNativeErrorCode(err);
        setStatus(mediaErrorText(code) ?? controlErrorText(code) ?? `Falha no Control Deck (${code}).`, true);
      }
    };
    // Cartões de mídia e de controle compartilhados com o Companion: cada controle carrega o próprio comando.
    for (const kind of ["click", "change"] as const) {
      panel.querySelectorAll<HTMLElement>("[data-pw-deck]").forEach((control) =>
        control.addEventListener(kind, () => {
          const action = readPanelDeckAction(control, kind);
          if (!action || !confirmTap(control)) return;
          activeRangeDrag = false;
          void invokeDeckCommand(action.command);
        }),
      );
    }

    panel.querySelectorAll<HTMLElement>("[data-gh-lp-steam-launch]").forEach((b) =>
      b.addEventListener("click", async () => {
        if (!confirmTap(b)) return;
        const appId = Number(b.dataset.ghLpSteamLaunch || 0);
        if (!Number.isInteger(appId) || appId <= 0) return;
        try {
          const title = await launchGadgetsSteamGame(appId);
          showPreviewToast(`Iniciando ${title}...`);
          setStatus(`Iniciando ${title} pela Steam.`, false);
        } catch (err) {
          setStatus(`Falha ao abrir jogo Steam (${stableNativeErrorCode(err)}).`, true);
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
          void setGadgetsActivePage(activePageId).catch(() => { });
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
            setStatus(`Atalho "${moved.label}" movido para a posição ${toIdx + 1}.`, false);
            renderModule();
          },
        });
      });
    });
    panel.querySelector("#gh-btn-sc-new")?.addEventListener("click", () => {
      const id = slugifyShortcutId("Novo atalho", shortcuts, null);
      shortcuts.push({ id, label: "Novo atalho", icon: "rocket", color: "#2ee0b6", action: "program", target: "", args: "", cwd: "", toggle: false, active: false, longPressId: "" });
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
      if (!selSc.target.trim()) {
        setStatus("Escolha o que o atalho faz antes de testar.", true);
        return;
      }
      if (dirty) await persistCurrentConfig();
      try {
        const next = await testGadgetsShortcut(selSc.id);
        applyAuthoritativeSnapshot(next, false);
        setStatus(`Atalho "${selSc.label}" executado neste PC.`, false);
      } catch (err) {
        setStatus(shortcutProblem(String(err)), true);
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
    bindShortcutFields(panel, selSc, (redraw) => {
      dirty = true;
      if (redraw) renderModule();
      else setStatus("Alterações pendentes", false);
    });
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
    panel.querySelector("#gh-btn-rule-new-menu")?.addEventListener("click", (e) => {
      e.stopPropagation();
      sectionsUi.rulePresetsOpen = !sectionsUi.rulePresetsOpen;
      renderModule();
    });
    panel.querySelectorAll<HTMLElement>("[data-gh-rule-preset]").forEach((b) =>
      b.addEventListener("click", () => {
        const pr = GADGETS_RULE_PRESET_DEFS.find((x) => x.key === b.dataset.ghRulePreset);
        if (!pr) return;
        const newId = `r_${Date.now()}`;
        rules.push({
          id: newId,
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
        sectionsUi.rulePresetsOpen = false;
        sectionsUi.expandedRuleId = newId;
        dirty = true;
        renderModule();
      }),
    );

    panel.querySelectorAll<HTMLElement>("[data-gh-rule-toggle]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const rid = btn.dataset.ghRuleToggle || "";
        sectionsUi.expandedRuleId = sectionsUi.expandedRuleId === rid ? "" : rid;
        renderModule();
      }),
    );

    panel.querySelector("#gh-btn-rules-pause")?.addEventListener("click", () => void toggleRulesPause());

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
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.ghRuleDel);
        const removedId = rules[idx]?.id;
        rules.splice(idx, 1);
        if (removedId && sectionsUi.expandedRuleId === removedId) {
          sectionsUi.expandedRuleId = "";
        }
        dirty = true;
        renderModule();
      }),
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
    panel.querySelectorAll<HTMLSelectElement>("[data-gh-rule-op]").forEach((sel) =>
      sel.addEventListener("change", () => {
        rules[Number(sel.dataset.ghRuleOp)].op = sel.value;
        dirty = true;
        renderModule();
      }),
    );
    panel.querySelectorAll<HTMLSelectElement>("[data-gh-rule-then]").forEach((sel) =>
      sel.addEventListener("change", () => { rules[Number(sel.dataset.ghRuleThen)].then = sel.value as GadgetsRuleActionKind; dirty = true; renderModule(); }),
    );
    panel.querySelectorAll<HTMLSelectElement>("[data-gh-rule-page]").forEach((sel) =>
      sel.addEventListener("change", () => { rules[Number(sel.dataset.ghRulePage)].pageId = sel.value; dirty = true; renderModule(); }),
    );
    panel.querySelectorAll<HTMLSelectElement>("[data-gh-rule-shortcut]").forEach((sel) =>
      sel.addEventListener("change", () => { rules[Number(sel.dataset.ghRuleShortcut)].shortcutId = sel.value; dirty = true; renderModule(); }),
    );
    panel.querySelectorAll<HTMLInputElement>("[data-gh-rule-field]").forEach((inp) =>
      inp.addEventListener("change", () => {
        const idx = Number(inp.dataset.ghRidx);
        const key = inp.dataset.ghRuleField as "name" | "matchExpr" | "arg" | "text" | "pushKey" | "pushValue" | "during";
        rules[idx][key] = inp.value;
        dirty = true;
        renderModule();
      }),
    );
    panel.querySelectorAll<HTMLInputElement>("[data-gh-rule-num]").forEach((inp) =>
      inp.addEventListener("change", () => {
        const idx = Number(inp.dataset.ghRidx);
        if (inp.dataset.ghRuleNum === "cooldownMin") rules[idx].cooldownMin = Number(inp.value) || 0;
        else rules[idx].arg = inp.value;
        dirty = true;
        renderModule();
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
        setStatus(nextLan ? "Acesso pelo Wi-Fi ligado." : "Acesso pelo Wi-Fi desligado.", false);
      } catch (err) {
        setStatus(`Não foi possível mudar o acesso Wi-Fi (${stableNativeErrorCode(err)}).`, true);
      }
    });
    panel.querySelector("#gh-btn-wh-pair-qr")?.addEventListener("click", async () => {
      try {
        const ticket = await issueGadgetsQrPairingTicket();
        sectionsUi.qrTicket = ticket;
        setStatus("QR Code pronto. Aponte a câmera do celular em até 2 minutos.", false);
        renderModule();
        // Retira da tela o código vencido; um código gerado depois não é afetado.
        window.setTimeout(() => {
          if (sectionsUi.qrTicket !== ticket) return;
          sectionsUi.qrTicket = null;
          if (!isActive || section !== "webhooks") return;
          renderModule();
          setStatus("O QR Code expirou. Gere outro para conectar.", false);
        }, ticket.expiresInSec * 1000);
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
    const webhooksTech = panel.querySelector<HTMLDetailsElement>("[data-gh-wh-tech]");
    webhooksTech?.addEventListener("toggle", () => { sectionsUi.webhooksTechOpen = webhooksTech.open; });
    const examplesList = panel.querySelector<HTMLDetailsElement>("[data-gh-wh-examples]");
    examplesList?.addEventListener("toggle", () => { sectionsUi.webhooksExamplesOpen = examplesList.open; });
    const pairHelp = panel.querySelector<HTMLDetailsElement>("[data-gh-pair-help]");
    pairHelp?.addEventListener("toggle", () => { sectionsUi.lanHelpOpen = pairHelp.open; });
    const pairAdvanced = panel.querySelector<HTMLDetailsElement>("[data-gh-pair-advanced]");
    pairAdvanced?.addEventListener("toggle", () => { sectionsUi.lanAdvancedOpen = pairAdvanced.open; });
    panel.querySelector("#gh-btn-wh-copy-key")?.addEventListener("click", async () => {
      try {
        await copyGadgetsWebhookToken();
        setStatus("Chave copiada.", false);
      } catch (err) {
        setStatus(`Falha ao copiar do Cofre (${stableNativeErrorCode(err)}).`, true);
      }
    });
    panel.querySelector("#gh-btn-wh-rotate")?.addEventListener("click", async () => {
      try {
        sectionsUi.qrTicket = null;
        applyAuthoritativeSnapshot(await rotateGadgetsWebhookToken(), true);
        setStatus("Nova chave criada. Conecte os celulares novamente.", false);
      } catch (err) {
        setStatus(`Falha ao rotacionar no Cofre (${stableNativeErrorCode(err)}).`, true);
      }
    });
    panel.querySelector("#gh-btn-wh-clear")?.addEventListener("click", async () => {
      try {
        applyAuthoritativeSnapshot(await deleteGadgetsWebhookValue(null), true);
        setStatus("Valores apagados.", false);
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
        // Nos exemplos o botão também tem rótulo; copia-se somente o trecho de código.
        const command = btn.querySelector("code")?.textContent ?? btn.textContent ?? "";
        try { navigator.clipboard?.writeText(command); } catch { /* opcional */ }
        setStatus("Comando copiado.", false);
      }),
    );
  }

  /** Rola até o trecho pedido por um cartão e o destaca por um instante. */
  function revealSettingsFocus(): void {
    const selector = settingsFocus;
    settingsFocus = "";
    if (!selector || !isActive) return;
    // Espera a troca de página terminar: a janela volta ao topo ao abrir uma tela.
    window.requestAnimationFrame(() => {
      const target = panel.querySelector<HTMLElement>(selector);
      if (!target) return;
      target.scrollIntoView({ block: "center" });
      target.classList.add("is-asked");
      window.setTimeout(() => target.classList.remove("is-asked"), 2_400);
    });
  }

  /** Liga as permissões e a rede local ao rascunho. Valem depois de salvar. */
  function bindPermissionToggles(): void {
    panel.querySelectorAll<HTMLInputElement>("[data-gh-gen-topbool]").forEach((el) =>
      el.addEventListener("change", () => {
        (workingSnapshot.config.general as unknown as Record<string, unknown>)[el.dataset.ghGenTopbool || ""] = el.checked;
        dirty = true;
        syncHeaderActions();
      }),
    );
  }

  /** Atualiza a aba Conexões e as faixas de ajuste dos cartões sem refazer as caixas. */
  function syncConnectionsInPlace(): void {
    syncCardSetups(panel, workingSnapshot);
    if (section === "conexoes") syncConnections(panel, workingSnapshot, connectionsUi, authoritativeSnapshot.config);
  }

  function bindGeneralEvents(): void {
    const g = workingSnapshot.config.general;
    panel.querySelectorAll<HTMLElement>("[data-gh-gen-cat]").forEach((b) =>
      b.addEventListener("click", () => { sectionsUi.generalCategory = b.dataset.ghGenCat || "appearance"; renderModule(); }),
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
      el.addEventListener("change", () => { (g as unknown as Record<string, unknown>)[el.dataset.ghGenTop || ""] = el.value; dirty = true; syncHeaderActions(); }),
    );
    panel.querySelectorAll<HTMLInputElement>("[data-gh-gen-topnum]").forEach((el) =>
      el.addEventListener("change", () => { (g as unknown as Record<string, unknown>)[el.dataset.ghGenTopnum || ""] = Number(el.value) || 9475; dirty = true; }),
    );
    bindPermissionToggles();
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
        syncHeaderActions();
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
        void setGadgetsActivePage(activePageId).catch(() => { });
      }
      editorMode = "preview";
      previewUi.device = "android";
      reconcileSelection();
      openPages();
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
        const countLabel = panel.querySelector<HTMLElement>("#gh-ping-adapters-label");
        if (countLabel) {
          countLabel.textContent = `Adaptadores (${filtered.length === 0 ? "Automático — todos ativos" : `${filtered.length} selecionado(s)`})`;
        }
        const autoBtn = panel.querySelector<HTMLButtonElement>("#gh-btn-ping-auto-adapters");
        if (autoBtn) {
          autoBtn.disabled = filtered.length === 0;
        }
        setStatus("Lista de adaptadores atualizada.", false);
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

    const esp32TransportSel = panel.querySelector<HTMLSelectElement>("#gh-sel-esp32-transport");
    const esp32PortSel = panel.querySelector<HTMLSelectElement>("#gh-sel-esp32-port");
    const esp32PortInp = panel.querySelector<HTMLInputElement>("#gh-inp-esp32-port");
    const esp32BaudSel = panel.querySelector<HTMLSelectElement>("#gh-sel-esp32-baud");
    const esp32HostInp = panel.querySelector<HTMLInputElement>("#gh-inp-esp32-host");
    const esp32TcpInp = panel.querySelector<HTMLInputElement>("#gh-inp-esp32-tcp");
    const esp32FmtSel = panel.querySelector<HTMLSelectElement>("#gh-sel-esp32-fmt");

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

    panel.querySelector("#gh-btn-bridge-probe-com")?.addEventListener("click", () => {
      void runBridgeProbe("Portas Serial COM atualizadas", false);
    });

    panel.querySelector("#gh-btn-esp32-push")?.addEventListener("click", async () => {
      if (!(await validateAndSaveBridgeConfig("esp32"))) return;
      try {
        const fmt = g.connection.esp32FrameFormat === "state_json" ? "state_json" : "rgb565_full";
        const next = await pushGadgetsEsp32Frame(activePageId, fmt);
        applyAuthoritativeSnapshot(next, false);
        const target = next.deviceBridges.esp32LastTarget || g.connection.esp32SerialPort || g.connection.esp32WifiHost;
        const msg = `Quadro enviado ao ESP32 (${target}).`;
        setStatus(msg, false);
        announce(msg);
      } catch (err) {
        setStatus(`Falha no envio ESP32-S3 (${stableNativeErrorCode(err)}).`, true);
      }
    });

    bindAdbBridgeEvents();
  }

  /** Valida localmente e persiste configurações das bridges ADB / ESP32 antes de executar ações nativas no Windows.
   * @param scope Escopo sendo acionado (`"probe"`, `"adb"` ou `"esp32"`, entrada).
   * @returns `true` quando a configuração está válida e salva.
   */
  async function validateAndSaveBridgeConfig(
    scope: "probe" | "adb" | "esp32",
  ): Promise<boolean> {
    const g = workingSnapshot.config.general;
    const adbPathInp = panel.querySelector<HTMLInputElement>("#gh-inp-adb-path");
    const esp32PortInp = panel.querySelector<HTMLInputElement>("#gh-inp-esp32-port");
    const esp32HostInp = panel.querySelector<HTMLInputElement>("#gh-inp-esp32-host");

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
  }

  /** Formata erros fechados da ponte USB ADB com instrução objetiva e código técnico.
   * @param err Rejeição recebida do backend Tauri (entrada).
   * @returns Mensagem legível em português contendo orientação direta de resolução.
   */
  function formatAdbBridgeError(err: unknown): string {
    const code = stableNativeErrorCode(err);
    switch (code) {
      case "adb_executable_not_found":
        return "adb.exe não encontrado neste Windows. Use o botão Instalar ADB em 1 clique acima [adb_executable_not_found].";
      case "winget_not_found":
        return "winget não encontrado neste PC; instale o Android Platform Tools ou informe o caminho do adb.exe nas opções avançadas [winget_not_found].";
      case "adb_platform_tools_install_failed":
        return "Falha ao instalar Android Platform Tools via winget; tente novamente ou informe o adb.exe manualmente [adb_platform_tools_install_failed].";
      case "adb_device_unauthorized":
        return "Celular aguardando autorização USB: desbloqueie a tela e toque em 'Permitir depuração USB' [adb_device_unauthorized].";
      case "adb_no_online_device":
        return "Nenhum celular pronto em depuração USB; confira cabo com dados e Depuração USB [adb_no_online_device].";
      case "android_apk_not_built":
        return "APK tokibi-companion.apk não encontrado nos recursos locais [android_apk_not_built].";
      case "adb_apk_signature_mismatch":
        return "Assinatura do APK anterior difere do novo build; desinstale o Tokibi Companion no celular e tente novamente [adb_apk_signature_mismatch].";
      case "adb_apk_user_restricted":
        return "O aparelho bloqueou instalação via USB; ative 'Instalar via USB' nas Opções do desenvolvedor do celular [adb_apk_user_restricted].";
      default:
        return code ? `Falha na ponte USB ADB (${code}).` : "Falha na ponte USB ADB.";
    }
  }

  /** Sonda dispositivos USB/COM sem travar a tela e atualiza o card ADB em caso de alteração ou chamada manual.
   * @param originLabel Descrição curta para status de feedback manual (entrada).
   * @param silent Quando `true`, evita sobrescrever mensagens de erro/status durante o polling automático (entrada).
   */
  async function runBridgeProbe(originLabel: string, silent: boolean): Promise<void> {
    if (adbProbeInFlight || sectionsUi.adbBusyAction !== "") return;
    if (!silent) {
      if (!(await validateAndSaveBridgeConfig("probe"))) return;
      sectionsUi.adbBusyAction = "probing";
      syncAdbCardInPlace();
    }
    adbProbeInFlight = true;
    try {
      const next = await probeGadgetsDeviceBridges();
      authoritativeSnapshot = {
        ...authoritativeSnapshot,
        deviceBridges: next.deviceBridges,
      };
      workingSnapshot = {
        ...workingSnapshot,
        deviceBridges: next.deviceBridges,
      };

      // Reconexão silenciosa: quando o cabo volta com o app já instalado e nenhum túnel ativo, religa adb reverse sozinho.
      if (
        sectionsUi.usbAutoReconnect
        && next.deviceBridges.adbAvailable
        && next.deviceBridges.apkInstalledOnTarget
      ) {
        const selected = workingSnapshot.config.general.connection.selectedAdbSerial.trim();
        const onlineDevs = next.deviceBridges.adbDevices.filter((d) => d.state === "device");
        const target = (selected ? onlineDevs.find((d) => d.serial === selected) : undefined) ?? onlineDevs[0];
        if (target && !target.reverseBound) {
          const synced = await syncGadgetsAdbDevice(activePageId, false, false).catch(() => null);
          if (synced) {
            authoritativeSnapshot = { ...authoritativeSnapshot, deviceBridges: synced.deviceBridges };
            workingSnapshot = { ...workingSnapshot, deviceBridges: synced.deviceBridges };
            setStatus("Túnel USB reconectado automaticamente.", false);
          }
        }
      }

      const nextSig = bridgeStatusSignature(workingSnapshot.deviceBridges);
      if (nextSig !== lastKnownBridgeSig) {
        syncAdbCardInPlace();
      }

      if (!silent) {
        const adbCount = workingSnapshot.deviceBridges.adbDevices.length;
        const comCount = workingSnapshot.deviceBridges.serialPorts.length;
        if (!workingSnapshot.deviceBridges.adbAvailable) {
          const msg = "adb.exe não encontrado neste PC. Clique em 'Instalar ADB em 1 clique' para configurar automaticamente.";
          setStatus(msg, true);
          announce(msg);
        } else {
          const hasUnauthorized = workingSnapshot.deviceBridges.adbDevices.some((d) => d.state === "unauthorized");
          const msg = hasUnauthorized
            ? `${originLabel}: aceite 'Permitir depuração USB' na tela do celular.`
            : `${originLabel}: ${adbCount} aparelho(s) Android USB e ${comCount} porta(s) COM.`;
          setStatus(msg, hasUnauthorized);
          announce(msg);
        }
      }
    } catch (err) {
      if (!silent) {
        setStatus(`Falha ao detectar aparelhos externos (${stableNativeErrorCode(err) || "erro_desconhecido"}).`, true);
      }
    } finally {
      adbProbeInFlight = false;
      if (!silent && sectionsUi.adbBusyAction === "probing") {
        sectionsUi.adbBusyAction = "";
        syncAdbCardInPlace();
      }
    }
  }

  /** Conecta os botões guiados e campos avançados exclusivamente do card USB Android (`[data-gh-card="adb-bridge"]`). */
  function bindAdbBridgeEvents(): void {
    const g = workingSnapshot.config.general;
    const advDetails = panel.querySelector<HTMLDetailsElement>("[data-gh-adb-advanced]");
    const adbPathInp = panel.querySelector<HTMLInputElement>("#gh-inp-adb-path");
    const adbSerialSel = panel.querySelector<HTMLSelectElement>("#gh-sel-adb-serial");
    const adbPortInp = panel.querySelector<HTMLInputElement>("#gh-inp-adb-port");
    const adbAutoOpenChk = panel.querySelector<HTMLInputElement>("#gh-chk-adb-auto-open");
    const usbAutoReconnectChk = panel.querySelector<HTMLInputElement>("#gh-chk-usb-auto-reconnect");

    advDetails?.addEventListener("toggle", () => {
      sectionsUi.adbAdvancedOpen = advDetails.open;
    });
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
    usbAutoReconnectChk?.addEventListener("change", () => {
      sectionsUi.usbAutoReconnect = usbAutoReconnectChk.checked;
    });

    panel.querySelector("#gh-btn-bridge-probe")?.addEventListener("click", () => {
      void runBridgeProbe("Verificação USB concluída", false);
    });

    panel.querySelector("#gh-btn-adb-install-tools")?.addEventListener("click", async () => {
      sectionsUi.adbBusyAction = "installing_adb";
      syncAdbCardInPlace();
      setStatus("Instalando Android Platform Tools (adb.exe) via winget...", false);
      try {
        const next = await installAdbPlatformTools();
        sectionsUi.adbBusyAction = "";
        applyAuthoritativeSnapshot(next, false);
        const msg = "ADB (Platform Tools) instalado! Agora conecte o celular com Depuração USB ativa.";
        setStatus(msg, false);
        announce(msg);
      } catch (err) {
        sectionsUi.adbBusyAction = "";
        syncAdbCardInPlace();
        setStatus(formatAdbBridgeError(err), true);
      }
    });

    const runOneClickUsbConnect = async (openOnDevice: boolean, autoInstallApk: boolean) => {
      if (!(await validateAndSaveBridgeConfig("adb"))) return;
      sectionsUi.adbBusyAction = "connecting";
      syncAdbCardInPlace();
      setStatus(
        autoInstallApk && !workingSnapshot.deviceBridges.apkInstalledOnTarget
          ? "Instalando Tokibi Companion e conectando túnel USB..."
          : "Conectando Android via túnel USB ADB...",
        false,
      );
      try {
        const next = await syncGadgetsAdbDevice(activePageId, openOnDevice, autoInstallApk);
        sectionsUi.adbBusyAction = "";
        applyAuthoritativeSnapshot(next, false);
        const targetPort = next.config.general.connection.adbReversePort || g.connection.adbReversePort || g.webhookPort;
        const msg = openOnDevice
          ? "Android conectado via USB e app aberto."
          : `Túnel USB ativo na porta ${targetPort}.`;
        setStatus(msg, false);
        announce(msg);
      } catch (err) {
        sectionsUi.adbBusyAction = "";
        syncAdbCardInPlace();
        setStatus(formatAdbBridgeError(err), true);
      }
    };

    panel.querySelector("#gh-btn-adb-sync")?.addEventListener("click", () => {
      void runOneClickUsbConnect(true, true);
    });
    panel.querySelector("#gh-btn-adb-sync-only")?.addEventListener("click", () => {
      void runOneClickUsbConnect(false, false);
    });
    panel.querySelector("#gh-btn-adb-install-apk")?.addEventListener("click", async () => {
      if (!(await validateAndSaveBridgeConfig("adb"))) return;
      sectionsUi.adbBusyAction = "installing_apk";
      syncAdbCardInPlace();
      setStatus("Instalando Tokibi Companion (.apk) no aparelho USB via ADB...", false);
      try {
        const next = await installGadgetsAndroidApk();
        sectionsUi.adbBusyAction = "";
        applyAuthoritativeSnapshot(next, false);
        const msg = "APK com.tokibi.companion instalado no Android com sucesso.";
        setStatus(msg, false);
        announce(msg);
      } catch (err) {
        sectionsUi.adbBusyAction = "";
        syncAdbCardInPlace();
        setStatus(formatAdbBridgeError(err), true);
      }
    });
  }

  /** Ativa ou suspende a auto-detecção periódica de cabo USB ADB apenas enquanto `Dispositivos` está visível. */
  function syncDeviceBridgeAutoProbeTimer(): void {
    const shouldPoll = isActive && section === "geral" && sectionsUi.generalCategory === "devices";
    if (!shouldPoll) {
      if (bridgeProbeTimerId) {
        window.clearInterval(bridgeProbeTimerId);
        bridgeProbeTimerId = 0;
      }
      return;
    }
    if (!bridgeProbeTimerId) {
      void runBridgeProbe("Auto-detecção USB", true);
      bridgeProbeTimerId = window.setInterval(() => {
        void runBridgeProbe("Auto-detecção USB", true);
      }, 2800);
    }
  }

  /** Restaura a configuração do Hub ao padrão de fábrica sem duplicar tratamento entre botões. */
  async function performFactoryReset(): Promise<void> {
    try {
      const next = await resetGadgetsHubConfig();
      dirty = false;
      applyAuthoritativeSnapshot(next, false);
      setStatus("Configuração restaurada ao padrão de fábrica.", false);
    } catch (err) {
      setStatus(`Erro ao restaurar (${stableNativeErrorCode(err)}).`, true);
    }
  }

  function bindAdvancedEvents(): void {
    const jsonArea = panel.querySelector<HTMLTextAreaElement>("#gh-inp-adv-json");
    const errEl = panel.querySelector<HTMLElement>("#gh-adv-err");

    panel.querySelector("#gh-btn-adv-reset")?.addEventListener("click", () => {
      void performFactoryReset();
    });

    panel.querySelector("#gh-btn-adv-copy")?.addEventListener("click", async () => {
      const raw = jsonArea?.value ?? "";
      if (!raw) return;
      try {
        await navigator.clipboard.writeText(raw);
        setStatus("JSON copiado para a área de transferência.", false);
      } catch {
        jsonArea?.select();
        setStatus("Selecione o JSON e pressione Ctrl+C para copiar.", false);
      }
    });

    panel.querySelector("#gh-btn-adv-format")?.addEventListener("click", () => {
      if (!jsonArea) return;
      try {
        const parsed = JSON.parse(jsonArea.value);
        jsonArea.value = JSON.stringify(parsed, null, 2);
        sectionsUi.advancedJsonErr = "";
        if (errEl) errEl.textContent = "";
        setStatus("JSON formatado.", false);
      } catch (err) {
        const msg = `JSON inválido (${err instanceof Error ? err.message : "sintaxe"}).`;
        sectionsUi.advancedJsonErr = msg;
        if (errEl) errEl.textContent = msg;
      }
    });

    panel.querySelector("#gh-btn-adv-apply")?.addEventListener("click", async () => {
      const raw = jsonArea?.value ?? "";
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

  let lastMapPreviewHtml = "";

  /** Apresenta as leituras no host sem oferecer comandos do dispositivo dentro do visor do Mapa. */
  function disableNativeMapControls(host: HTMLElement): void {
    host.querySelectorAll<HTMLButtonElement | HTMLInputElement | HTMLSelectElement>(
      ".gh-map-native button, .gh-map-native input, .gh-map-native select",
    ).forEach((control) => { control.disabled = true; });
  }

  /** Abre uma sessão efêmera somente para o widget selecionado quando o usuário ativa exemplos. */
  function prepareMapDemo(): void {
    const type = sectionsUi.mapSelectedType;
    const demos = sectionsUi.mapDemos;
    if (sectionsUi.mapDemoEnabled && type && demos && !demos.has(type)) demos.set(type, createMapDemo());
  }

  /** Avança o cenário escolhido e atualiza apenas o visor e seu histórico. */
  function advanceSelectedMapDemo(): void {
    const item = widgetItem(sectionsUi.mapSelectedType);
    const demo = item && sectionsUi.mapDemos?.get(item.type);
    if (!item || !demo) return;
    advanceMapDemo(item, demo);
    mapNextDemoAtMs = performance.now() + 4800;
    rerenderMapPreviewInPlace();
  }

  /** Informa às seções quais páginas do celular e da placa recebem o widget. */
  function syncMapPages(): void {
    sectionsUi.mapBoardPageId = currentBoardPage()?.id ?? "";
    sectionsUi.mapPhonePageId = (workingSnapshot.config.pages.find((p) => p.id === activePageId) ?? workingSnapshot.config.pages[0])?.id ?? "";
  }

  /** Ajusta a prévia ao destino aberto. */
  function syncMapDestination(): void {
    const destination = sectionsUi.mapDestination;
    if (destination === "board") sectionsUi.mapPreviewMode = "esp32";
    else if (sectionsUi.mapPreviewMode === "esp32") sectionsUi.mapPreviewMode = "grid";
    if (destination !== "bar" && destination !== "area") placement.releaseDesktop();
  }

  /** Mostra as opções da barra ou da área no espaço reservado do cartão, reaproveitando as que já estavam abertas. */
  function mountMapDesktop(): void {
    const host = panel.querySelector<HTMLElement>("#gh-map-desktop-host");
    const view = sectionsUi.mapDestination;
    if (!host || (view !== "bar" && view !== "area")) return;
    const variant = pickDesktopVariant(sectionsUi.mapSelectedType, view, sectionsUi.mapVariants[sectionsUi.mapSelectedType]);
    if (variant) placement.mountDesktop(host, variant.id, view);
  }

  /** Reescreve só a segunda linha de cada widget da lista, sem mexer na rolagem nem no foco. */
  function refreshMapNotes(): void {
    if (section !== "mapa") return;
    panel.querySelectorAll<HTMLElement>("[data-gh-map-pick]").forEach((button) => {
      const item = widgetItem(button.dataset.ghMapPick ?? "");
      const note = button.querySelector<HTMLElement>("[data-gh-map-note]");
      if (!item || !note) return;
      const missing = note.textContent?.endsWith("Requer dependência") ? " · Requer dependência" : "";
      note.textContent = widgetRowNote(item.type, item.cat, sectionsUi, workingSnapshot) + missing;
    });
  }

  /** Coloca o widget direto no destino aberto, com tamanho e ajustes padrão.
   * @param type Entrada da lista única.
   * @param view Barra ou área de trabalho.
   */
  async function quickAddDesktop(type: string, view: DesktopDestination): Promise<void> {
    const variant = pickDesktopVariant(type, view, sectionsUi.mapVariants[type]);
    if (!variant) return;
    const reason = await placement.addDesktop(variant.id, view);
    const where = WIDGET_DESTINATIONS.find(({ id }) => id === view)?.where ?? "";
    if (reason === "") setStatus(`${variant.name} adicionado ${where}.`, false);
    else setStatus(`${variant.name} não foi adicionado ${where}: ${reason.toLocaleLowerCase("pt-BR")}.`, true);
    refreshMapNotes();
  }

  /** Atualiza a seleção type (identificador da lista única) sem desmontar a lista. */
  function selectMapWidget(type: string): void {
    if (!type || sectionsUi.mapSelectedType === type) return;
    sectionsUi.mapSelectedType = type;
    sectionsUi.mapPreviewSize = "default";
    sectionsUi.mapExpanded = true;
    sectionsUi.mapDetailsOpen = false;
    sectionsUi.depFeedback = null;
    prepareMapDemo();
    mapNextDemoAtMs = performance.now() + 4800;
    panel.querySelectorAll<HTMLElement>("[data-gh-map-pick]").forEach((button) => {
      const selected = button.dataset.ghMapPick === type;
      button.setAttribute("aria-pressed", String(selected));
      button.closest(".gh-map-catalog-row")?.classList.toggle("is-selected", selected);
    });
    rerenderMapPreviewCardInPlace();
  }

  /** Vincula os controles de modo, sessão de exemplo e opções no cartão atual. */
  function bindMapPreviewCardEvents(): void {
    mountMapDesktop();
    panel.querySelectorAll<HTMLButtonElement>("[data-gh-map-variant]").forEach((button) =>
      button.addEventListener("click", () => {
        const id = button.dataset.ghMapVariant ?? "";
        sectionsUi.mapVariants[sectionsUi.mapSelectedType] = id;
        rerenderMapPreviewCardInPlace();
        panel.querySelector<HTMLElement>(`[data-gh-map-variant="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
      }));
    panel.querySelectorAll<HTMLInputElement>("[data-gh-map-notch]").forEach((input) =>
      input.addEventListener("change", () => {
        const id = input.dataset.ghMapNotch;
        const surface = input.dataset.surface;
        if (!isNotchWidget(id) || (surface !== "top" && surface !== "bottom")) return;
        placement.setNotch(id, surface, input.checked);
        setStatus(`${notchWidgetLabel(id)} ${input.checked ? "adicionado ao" : "removido do"} ${surface === "top" ? "Top Notch" : "Taskbar Notch"}.`, false);
        refreshMapNotes();
      }));
    panel.querySelector<HTMLButtonElement>("[data-gh-map-arrange]")?.addEventListener("click", (event) => {
      const next = (event.currentTarget as HTMLElement).dataset.ghMapArrange;
      if (next === "bar" || next === "area" || next === "notch") placement.openDestination(next);
    });
    panel.querySelector<HTMLSelectElement>("[data-gh-map-page]")?.addEventListener("change", (event) => {
      const id = (event.currentTarget as HTMLSelectElement).value;
      if (id === "__new") {
        if (sectionsUi.mapDestination === "board") addBoardPage(`Placa ${(workingSnapshot.config.boardPages ?? []).length + 1}`, []);
        else {
          templateModalMode = "new";
          applyPageTemplate("blank");
        }
        panel.querySelector<HTMLElement>("[data-gh-map-page]")?.focus({ preventScroll: true });
        return;
      }
      if (sectionsUi.mapDestination === "board") activeBoardPageId = id;
      else activePageId = id;
      syncMapPages();
    });
    const host = panel.querySelector<HTMLElement>("#gh-map-pv-host");
    if (host) {
      lastMapPreviewHtml = host.innerHTML.trim();
      disableNativeMapControls(host);
    }
    // A delegação fica no contêiner estável para preservar os controles ao chegar telemetria.
    host?.addEventListener("click", (event) => {
      const button = (event.target as Element).closest<HTMLButtonElement>("button");
      if (!button) return;
      if (button.hasAttribute("data-gh-map-fold")) {
        sectionsUi.mapExpanded = sectionsUi.mapExpanded === false;
        rerenderMapPreviewCardInPlace();
        panel.querySelector<HTMLElement>("[data-gh-map-fold]")?.focus({ preventScroll: true });
      } else if (sectionsUi.mapDemoEnabled && button.dataset.action) {
        const item = widgetItem(sectionsUi.mapSelectedType);
        const demo = item && sectionsUi.mapDemos?.get(item.type);
        if (!item || !demo) return;
        const controls = Array.from(host.querySelectorAll("[data-action]"));
        const index = controls.indexOf(button);
        runMapDemoAction(item, demo, button.dataset.action);
        mapNextDemoAtMs = performance.now() + 4800;
        rerenderMapPreviewInPlace();
        host.querySelectorAll<HTMLElement>("[data-action]")[index]?.focus({ preventScroll: true });
      }
    });
    host?.addEventListener("input", (event) => {
      const input = event.target;
      if (!sectionsUi.mapDemoEnabled || !(input instanceof HTMLInputElement) || !input.dataset.fader) return;
      const demo = sectionsUi.mapDemos?.get(sectionsUi.mapSelectedType);
      if (!demo) return;
      demo.faders.set(input.dataset.fader, input.valueAsNumber);
      if (input.nextElementSibling instanceof HTMLOutputElement) input.nextElementSibling.value = `${input.value}%`;
    });
    panel.querySelectorAll<HTMLButtonElement>("[data-gh-map-source]").forEach((button) =>
      button.addEventListener("click", () => {
        const source = button.dataset.ghMapSource === "demo" ? "demo" : "hub";
        sectionsUi.mapDemoEnabled = source === "demo";
        prepareMapDemo();
        mapNextDemoAtMs = performance.now() + 4800;
        rerenderMapPreviewCardInPlace();
        panel.querySelector<HTMLElement>(`[data-gh-map-source="${source}"]`)?.focus({ preventScroll: true });
      }));
    panel.querySelector<HTMLButtonElement>('[data-gh-map-demo="step"]')?.addEventListener("click", advanceSelectedMapDemo);
    panel.querySelector<HTMLButtonElement>('[data-gh-map-demo="toggle"]')?.addEventListener("click", (event) => {
      sectionsUi.mapDemoPlaying = !sectionsUi.mapDemoPlaying;
      mapNextDemoAtMs = performance.now() + 4800;
      (event.currentTarget as HTMLButtonElement).textContent = sectionsUi.mapDemoPlaying ? "Pausar" : "Reproduzir";
    });
    const rows = filterWidgetMapItems(sectionsUi);
    const rowIndex = rows.findIndex((entry) => entry.type === sectionsUi.mapSelectedType);
    panel.querySelectorAll<HTMLButtonElement>("[data-gh-map-step]").forEach((button) => {
      const offset = Number(button.dataset.ghMapStep);
      const item = rows[rowIndex + offset];
      button.disabled = !item;
      if (!item) return;
      button.addEventListener("click", () => {
        selectMapWidget(item.type);
        panel.querySelector<HTMLButtonElement>(`[data-gh-map-step="${offset}"]:enabled`)?.focus({ preventScroll: true });
        panel.querySelector<HTMLElement>(`[data-gh-map-pick="${item.type}"]`)?.scrollIntoView({ block: "nearest", container: "nearest" } as ScrollIntoViewOptions);
      });
    });

    panel.querySelectorAll<HTMLElement>("[data-gh-map-pv-size]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const nextSize = btn.dataset.ghMapPvSize as "default" | "min" | undefined;
        if (!nextSize || sectionsUi.mapPreviewSize === nextSize) return;
        sectionsUi.mapPreviewSize = nextSize;
        rerenderMapPreviewCardInPlace();
        panel.querySelector<HTMLElement>(`[data-gh-map-pv-size="${nextSize}"]`)?.focus({ preventScroll: true });
      }),
    );

    panel.querySelectorAll<HTMLElement>("#gh-map-preview-card [data-gh-map-add]").forEach((b) =>
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        const page = workingSnapshot.config.pages.find((p) => p.id === activePageId) ?? workingSnapshot.config.pages[0];
        if (!page) return;
        const wt = b.dataset.ghMapAdd || "";
        const addW = Number(b.dataset.ghMapAddW) || 0;
        const addH = Number(b.dataset.ghMapAddH) || 0;
        const pref = addW > 0 && addH > 0 ? { w: addW, h: addH } : null;
        const draftOpts = sectionsUi.mapDraftOptions?.[wt] ?? null;
        if (sectionsUi.mapPreviewMode === "esp32") {
          const spec = findCatalogSpec(wt);
          insertBoardWidget(wt, pref ?? spec, draftOpts);
          renderModule();
          return;
        }
        const ok = insertCatalogWidget(page, wt, null, pref, draftOpts);
        if (ok) setStatus(`Widget adicionado na página "${page.name}". Salve para enviar ao celular.`, false);
        renderModule();
      }),
    );

    // A opção de abrir os detalhes pertence ao widget atual e sobrevive a atualizações de dependência.
    panel.querySelector<HTMLDetailsElement>(".gh-map-options")?.addEventListener("toggle", (event) => {
      const details = event.currentTarget as HTMLDetailsElement;
      if (details.isConnected) sectionsUi.mapDetailsOpen = details.open;
    });
    const optsPanel = panel.querySelector<HTMLElement>("#gh-map-pv-opts-panel");
    if (optsPanel) {
      const item = GADGETS_WIDGET_CATALOG.find((x) => x.type === sectionsUi.mapSelectedType) ?? GADGETS_WIDGET_CATALOG[0];
      if (item) {
        const hasMin = item.minW !== item.w || item.minH !== item.h;
        const effW = hasMin && sectionsUi.mapPreviewSize === "min" ? item.minW : item.w;
        const effH = hasMin && sectionsUi.mapPreviewSize === "min" ? item.minH : item.h;
        const draftStore = sectionsUi.mapDraftOptions ?? (sectionsUi.mapDraftOptions = {});
        const draftWidget: GadgetsWidgetPlacement = {
          id: `map_draft_${item.type}`,
          type: item.type,
          title: item.name,
          sub: `${effW}×${effH}`,
          col: 0,
          row: 0,
          w: effW,
          h: effH,
          options: { ...(draftStore[item.type] || {}) },
        };
        bindWidgetOptionsEditorEvents(optsPanel, draftWidget, item, (needsFullRebuild) => {
          if (Object.keys(draftWidget.options).length > 0) {
            draftStore[item.type] = { ...draftWidget.options };
          } else {
            delete draftStore[item.type];
          }
          const resetBtn = panel.querySelector<HTMLButtonElement>("#gh-btn-map-reset-wopts");
          if (resetBtn) resetBtn.hidden = Object.keys(draftWidget.options).length === 0;
          if (needsFullRebuild) {
            rerenderMapPreviewCardInPlace();
          } else {
            syncCardSetups(panel, workingSnapshot, draftWidget);
            rerenderMapPreviewInPlace();
          }
        });
      }
    }

    panel.querySelector("#gh-btn-map-reset-wopts")?.addEventListener("click", () => {
      const item = GADGETS_WIDGET_CATALOG.find((x) => x.type === sectionsUi.mapSelectedType) ?? GADGETS_WIDGET_CATALOG[0];
      if (!item || !sectionsUi.mapDraftOptions) return;
      delete sectionsUi.mapDraftOptions[item.type];
      rerenderMapPreviewCardInPlace();
    });

    const previewCard = panel.querySelector<HTMLElement>("#gh-map-preview-card");
    if (previewCard) {
      bindDependencyPanelInContainer(previewCard, rerenderMapPreviewCardInPlace, renderModule);
    }
  }

  /** Conecta instalação via `winget`, abertura segura de URL oficial e cópia de comando nos cartões de dependência.
   * @param container Elemento DOM pai onde o bloco de dependências foi renderizado (entrada).
   * @param onProgressRefresh Atualização rápida durante estado transitório sem perder foco da lista (entrada).
   * @param onCompletedRefresh Atualização completa após conclusão da instalação ou reverificação (entrada opcional).
   */
  function bindDependencyPanelInContainer(
    container: HTMLElement,
    onProgressRefresh: () => void,
    onCompletedRefresh?: () => void,
  ): void {
    const finishRefresh = onCompletedRefresh || onProgressRefresh;
    bindWidgetDependenciesEvents(container, {
      onInstall: async (depId) => {
        if (sectionsUi.installingDepId) return;
        const catalogMeta = workingSnapshot.widgetDependencies.find((d) => d.id === depId)
          ?? GADGETS_DEPENDENCY_CATALOG[depId];
        const depName = catalogMeta?.name || depId;
        sectionsUi.installingDepId = depId;
        sectionsUi.depFeedback = null;
        setStatus(`Instalando ${depName} via winget...`, false);
        onProgressRefresh();
        try {
          const updated = await installGadgetsWidgetDependency(depId);
          applyAuthoritativeSnapshot(updated, true);
          const resolved = updated.widgetDependencies.find((d) => d.id === depId) ?? catalogMeta;
          const note = resolved?.postInstallNote || `${depName} pronto para uso.`;
          sectionsUi.depFeedback = { id: depId, text: `${depName} instalado! ${note}`, isError: false };
          setStatus(`${depName} instalado com sucesso.`, false);
        } catch (err) {
          const code = stableNativeErrorCode(err);
          const msg = formatDependencyErrorMessage(code);
          sectionsUi.depFeedback = { id: depId, text: msg, isError: true };
          setStatus(msg, true);
        } finally {
          sectionsUi.installingDepId = "";
          finishRefresh();
        }
      },
      onOpenUrl: async (depId) => {
        try {
          await openGadgetsDependencyUrl(depId);
        } catch (err) {
          const msg = `Não foi possível abrir o link oficial (${stableNativeErrorCode(err)}).`;
          sectionsUi.depFeedback = { id: depId, text: msg, isError: true };
          setStatus(msg, true);
          onProgressRefresh();
        }
      },
      onCopyCmd: async (cmd, depId) => {
        try {
          if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(cmd);
          } else {
            throw new Error("clipboard_unavailable");
          }
          sectionsUi.depFeedback = { id: depId, text: "Comando copiado para a área de transferência!", isError: false };
          setStatus(`Comando copiado: ${cmd}`, false);
        } catch {
          sectionsUi.depFeedback = { id: depId, text: `Copie manualmente: ${cmd}`, isError: false };
          setStatus(`Copie o comando: ${cmd}`, false);
        }
        onProgressRefresh();
      },
      onReprobe: async () => {
        if (sectionsUi.probingDeps) return;
        sectionsUi.probingDeps = true;
        onProgressRefresh();
        try {
          const updated = await probeGadgetsWidgetDependencies();
          applyAuthoritativeSnapshot(updated, true);
          sectionsUi.depFeedback = null;
          setStatus("Dependências externas reverificadas.", false);
        } catch (err) {
          setStatus(`Falha ao verificar dependências (${stableNativeErrorCode(err)}).`, true);
        } finally {
          sectionsUi.probingDeps = false;
          finishRefresh();
        }
      },
    });
  }

  /** Re-renderiza o cartão lateral inteiro de pré-visualização do Mapa sem reconstruir a tabela da esquerda. */
  function rerenderMapPreviewCardInPlace(): void {
    if (!isActive || section !== "mapa") return;
    const card = panel.querySelector<HTMLElement>("#gh-map-preview-card");
    if (!card) return;
    syncMapPages();
    card.innerHTML = renderWidgetMapPreviewCardInnerHtml(sectionsUi, workingSnapshot, previewUi);
    bindMapPreviewCardEvents();
    syncAllRangeFills(card);
  }

  /** Conecta busca, filtros e ações da lista no Mapa de Widgets. */
  function bindMapEvents(): void {
    bindMapPreviewCardEvents();

    panel.querySelector("#gh-inp-map-search")?.addEventListener("input", (e) => {
      const inp = e.target as HTMLInputElement;
      const caret = inp.selectionStart ?? inp.value.length;
      sectionsUi.mapSearch = inp.value;
      renderModule();
      const nextInp = panel.querySelector<HTMLInputElement>("#gh-inp-map-search");
      if (nextInp) {
        nextInp.focus();
        nextInp.setSelectionRange(caret, caret);
      }
    });
    panel.querySelectorAll<HTMLButtonElement>("[data-gh-map-destination]").forEach((button) =>
      button.addEventListener("click", () => {
        const next = WIDGET_DESTINATIONS.find(({ id }) => id === button.dataset.ghMapDestination)?.id;
        if (!next || next === sectionsUi.mapDestination) return;
        showDestination(next);
        panel.querySelector<HTMLElement>(`.gh-dest-tabs [data-gh-map-destination="${next}"]`)?.focus({ preventScroll: true });
      }));
    panel.querySelectorAll<HTMLElement>("[data-gh-map-cat]").forEach((b) =>
      b.addEventListener("click", () => { sectionsUi.mapCategoryFilter = b.dataset.ghMapCat || "Todas"; renderModule(); }),
    );
    panel.querySelector("#gh-btn-map-reset")?.addEventListener("click", () => {
      sectionsUi.mapSearch = "";
      sectionsUi.mapCategoryFilter = "Todas";
      renderModule();
    });
    panel.querySelectorAll<HTMLButtonElement>("[data-gh-map-pick]").forEach((button) =>
      button.addEventListener("click", () => {
        selectMapWidget(button.dataset.ghMapPick ?? "");
        if (matchMedia("(max-width: 760px)").matches) {
          panel.querySelector("#gh-map-preview-card")?.scrollIntoView({ block: "start" });
        }
      }));
    panel.querySelectorAll<HTMLElement>(".gh-map-list-card [data-gh-map-add]").forEach((b) =>
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        const wt = b.dataset.ghMapAdd || "";
        const destination = sectionsUi.mapDestination;
        // O Notch tem dois lugares: o + abre o widget para a pessoa escolher em qual deles.
        if (destination === "notch") {
          selectMapWidget(wt);
          panel.querySelector<HTMLElement>("[data-gh-map-notch]")?.focus();
          return;
        }
        if (destination === "bar" || destination === "area") {
          void quickAddDesktop(wt, destination);
          return;
        }
        const page = workingSnapshot.config.pages.find((p) => p.id === activePageId) ?? workingSnapshot.config.pages[0];
        if (!page) return;
        const draftOpts = sectionsUi.mapDraftOptions?.[wt] ?? null;
        if (destination === "board") {
          insertBoardWidget(wt, findCatalogSpec(wt), draftOpts);
          renderModule();
          return;
        }
        const ok = insertCatalogWidget(page, wt, null, null, draftOpts);
        if (ok) {
          setStatus(`Widget adicionado na página "${page.name}". Salve para enviar ao celular.`, false);
        }
        renderModule();
      }),
    );
  }

  function startTickerIfActive(): void {
    window.clearInterval(tickerId);
    tickerId = 0;
    if (!isActive || document.hidden) return;
    tickerId = window.setInterval(() => {
      previewUi.tick = (previewUi.tick + 1) % 72;
      sectionsUi.tick = previewUi.tick;
      syncHubCompanionSprites(panel, workingSnapshot, previewUi, activePageId);
      if (section === "paginas" && editorMode === "preview" && previewUi.device === "android" && !previewUi.overviewOpen) {
        const page = panel.querySelector<HTMLElement>(`[data-gh-lp-page="${CSS.escape(activePageId)}"]`);
        paintTimedPanelWidgets(page);
        if (!activeRangeDrag && !previewUi.weatherPicker?.open && advanceVisibleStacks(page)) rerenderLivePreviewInPlace();
      }
      if (previewUi.tick % 9 === 0 && section === "paginas" && editorMode === "preview" && previewUi.media.overrideActive && previewUi.media.playing) {
        const tr = GADGETS_DEMO_TRACKS[previewUi.media.trackIdx % GADGETS_DEMO_TRACKS.length];
        previewUi.media.posSec = (previewUi.media.posSec + 1) % Math.max(1, tr.durSec);
      }
      if (section === "mapa" && sectionsUi.mapDemoEnabled && sectionsUi.mapDemoPlaying
        && performance.now() >= mapNextDemoAtMs
        && !document.activeElement?.closest("#gh-map-pv-host, #gh-map-demo-history")) {
        advanceSelectedMapDemo();
      }
    }, 115);
  }

  document.addEventListener("visibilitychange", startTickerIfActive);

  // Atualiza continuamente o preenchimento visual `--range-fill` e o rótulo de brilho noturno ao arrastar qualquer slider.
  panel.addEventListener("input", (e) => {
    const target = e.target;
    if (!(target instanceof HTMLInputElement) || target.type !== "range") return;
    syncRangeFill(target);
    if (target.dataset.ghGenNum === "display.nightBrightnessPercent") {
      const lbl = panel.querySelector<HTMLElement>("[data-gh-night-pct-label]");
      if (lbl) lbl.textContent = `Brilho noturno (${Math.round(Number(target.value) || 1)}%)`;
    }
  });

  // Fecha menus popovers abertos ao clicar fora deles dentro do painel do Hub.
  panel.addEventListener("click", (e) => {
    const target = e.target as HTMLElement | null;
    if (sectionsUi.rulePresetsOpen && !target?.closest(".gh-rule-new-wrap")) {
      sectionsUi.rulePresetsOpen = false;
      renderModule();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (!isActive || e.key !== "Escape") return;
    if (templateModalOpen) {
      templateModalOpen = false;
      renderModule();
    } else if (sectionsUi.rulePresetsOpen) {
      sectionsUi.rulePresetsOpen = false;
      renderModule();
    }
  });

  /** Atualiza apenas o visor lateral do widget selecionado no Mapa sem reconstruir a tabela nem reiniciar estado visual se o conteúdo não mudou. */
  function rerenderMapPreviewInPlace(): void {
    // A prévia da placa mostra o cartão real; os eventos de exemplo não a alteram.
    if (!isActive || section !== "mapa" || sectionsUi.mapPreviewMode === "esp32" || sectionsUi.mapDestination === "bar" || sectionsUi.mapDestination === "area") return;
    const host = panel.querySelector<HTMLElement>("#gh-map-pv-host");
    if (!host) return;
    const item = widgetItem(sectionsUi.mapSelectedType);
    if (!item) return;
    const demo = sectionsUi.mapDemoEnabled ? sectionsUi.mapDemos?.get(item.type) : undefined;
    const nextHtml = renderSingleWidgetPreviewHtml(workingSnapshot, item, previewUi, {
      // O Notch usa sempre o cartão enquadrado, com o tamanho e os ajustes padrão.
      ...(sectionsUi.mapDestination === "notch" ? { mode: "focus", sizeMode: "default", expanded: sectionsUi.mapExpanded } : {
        mode: sectionsUi.mapPreviewMode || "grid",
        sizeMode: sectionsUi.mapPreviewSize || "default",
        previewOptions: sectionsUi.mapDraftOptions?.[item.type],
        expanded: sectionsUi.mapExpanded,
        demo,
      }),
    }).trim();
    if (nextHtml !== lastMapPreviewHtml) {
      lastMapPreviewHtml = nextHtml;
      parkHtmlCards(host);
      host.innerHTML = nextHtml;
      disableNativeMapControls(host);
      syncAllRangeFills(host);
    }
    mountHtmlCards();
    const history = demo && panel.querySelector<HTMLElement>("#gh-map-demo-history");
    if (demo && history) history.innerHTML = renderWidgetMapDemoHistory(demo);
  }

  // Um só ouvinte no painel vale para todas as prévias, que são montadas de novo a cada atualização.
  panel.addEventListener("input", (event) => {
    filterApps(event.target);
  });
  connectHtmlCards({
    run: (id) => {
      if (section !== "paginas" || editorMode !== "preview") return;
      void testGadgetsShortcut(id).then((next) => applyAuthoritativeSnapshot(next, false)).catch((error) => {
        setStatus(controlErrorText(stableNativeErrorCode(error)) ?? "O atalho pedido pelo cartão HTML falhou.", true);
      });
    },
    goto: (id) => {
      if (section !== "paginas" || editorMode !== "preview" || !workingSnapshot.config.pages.some((page) => page.id === id)) return;
      activePageId = id;
      void setGadgetsActivePage(id).catch(() => { });
      renderModule();
    },
  });
  connectCardImages(getGadgetsCardImage, () => {
    rerenderLivePreviewInPlace();
    rerenderMapPreviewInPlace();
  });

  /** Re-renderiza apenas o visor `780×360` preservando scroll da lista de processos e foco opcional do picker de cidade. */
  function rerenderLivePreviewInPlace(focusWeatherInput = false): void {
    if (!isActive || section !== "paginas") return;
    if (editorMode === "layout") {
      refreshEditContent();
      return;
    }
    const host = panel.querySelector<HTMLElement>("#gh-lp-preview-host");
    const curPage = workingSnapshot.config.pages.find((p) => p.id === activePageId) ?? workingSnapshot.config.pages[0];
    if (!host || !curPage) return;
    const prevProcScroll = host.querySelector<HTMLElement>(".gh-lp-proc-grid")?.scrollTop ?? 0;
    previewUi.panelPendingSave = dirty;
    parkHtmlCards(host);
    host.innerHTML = renderLivePreviewDeviceHtml(workingSnapshot, curPage, previewUi);
    bindLivePreviewEvents();
    mountHtmlCards();
    syncAllRangeFills(host);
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
    syncFocusCue(workingSnapshot.liveSignals);
    if (tickToastSeq > lastSyncToastSeq) {
      lastSyncToastSeq = tickToastSeq;
      if (workingSnapshot.liveSignals.syncToastText) {
        showPreviewToast(workingSnapshot.liveSignals.syncToastText);
      }
    }

    syncLiveIndicatorsInPlace();

    // Troca automática de página (regra ou retorno à inicial) refletida na prévia.
    const tickPage = tick.activePageId;
    if (tickPage && tickPage !== authoritativeSnapshot.webhookServer.activePageId) {
      authoritativeSnapshot = {
        ...authoritativeSnapshot,
        webhookServer: { ...authoritativeSnapshot.webhookServer, activePageId: tickPage },
      };
      if (
        isActive && section === "paginas" && editorMode === "preview" && !isUserInteractingInPanel()
        && workingSnapshot.config.pages.some((p) => p.id === tickPage)
      ) {
        activePageId = tickPage;
        renderModule();
        return;
      }
    }

    const wxPickerBusy = Boolean(previewUi.weatherPicker?.open || document.activeElement?.id === "gh-lp-wx-city-input" || appSearchFocused());
    if (isActive && section === "paginas" && !activeRangeDrag && !wxPickerBusy) {
      rerenderLivePreviewInPlace(false);
    } else if (isActive && section === "mapa" && !sectionsUi.mapDemoEnabled && !isUserInteractingInPanel()) {
      rerenderMapPreviewInPlace();
    }
  }

  /** Leva ao rascunho o clima que já vale no app. A cidade é gravada na hora, então um Salvar posterior não pode
   * devolver a antiga. Só fica o que a pessoa mudou em Geral e ainda não aplicou.
   * @param before Configuração em vigor antes da mudança (entrada).
   * @param next Configuração em vigor agora (entrada).
   */
  function carryWeatherToDraft(before: GadgetsWeatherConfig, next: GadgetsWeatherConfig): void {
    if (!dirty || JSON.stringify(workingSnapshot.config.general.weather) === JSON.stringify(before)) {
      workingSnapshot.config.general.weather = { ...next };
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
        snap.liveSignals.weatherRainProbAvailable = wsnap.rainProbAvailable;
        snap.liveSignals.weatherHumidityPercent = wsnap.humidityPercent;
        snap.liveSignals.weatherLabel = wsnap.conditionLabel;
        snap.liveSignals.weatherApparentTempC = wsnap.apparentTempC;
        snap.liveSignals.weatherWindKmh = wsnap.windKmh;
        snap.liveSignals.weatherSunriseLabel = wsnap.sunriseLabel;
        snap.liveSignals.weatherSunsetLabel = wsnap.sunsetLabel;
        snap.liveSignals.weatherDaylightLabel = wsnap.daylightLabel;
        snap.liveSignals.weatherUvIndexMaxTenths =
          wsnap.uvIndexMax == null ? null : Math.round(wsnap.uvIndexMax * 10);
        snap.liveSignals.weatherHourly = wsnap.hourly;
        snap.liveSignals.weatherDaily = wsnap.daily;
      } else {
        // Sem leitura da cidade atual, os números da anterior não podem continuar na tela.
        snap.liveSignals.weatherLabel = wsnap.status === "loading" ? "Atualizando clima..." : weatherProblem(wsnap.errorCode).label;
        snap.liveSignals.weatherTempC = null;
        snap.liveSignals.weatherApparentTempC = null;
        snap.liveSignals.weatherHighTempC = null;
        snap.liveSignals.weatherLowTempC = null;
        snap.liveSignals.weatherSunriseLabel = "";
        snap.liveSignals.weatherSunsetLabel = "";
        snap.liveSignals.weatherDaylightLabel = "";
        snap.liveSignals.weatherUvIndexMaxTenths = null;
        snap.liveSignals.weatherHourly = [];
        snap.liveSignals.weatherDaily = [];
      }
      if (!wsnap.location) {
        snap.liveSignals.weatherCity = "";
        snap.liveSignals.weatherRegion = "";
        snap.liveSignals.weatherMode = "auto";
      } else {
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
    const before = authoritativeSnapshot.config.general.weather;
    const nextWx: GadgetsWeatherConfig = {
      ...before,
      // Só o modo automático fica sem cidade, enquanto procura ou quando não encontra.
      mode: wsnap.location?.mode ?? "auto",
      ...(wsnap.location && {
        city: wsnap.location.name,
        region: wsnap.location.region,
        countryCode: wsnap.location.countryCode,
        latitude: wsnap.location.latitude,
        longitude: wsnap.location.longitude,
      }),
      temperatureUnit: wsnap.temperatureUnit || before.temperatureUnit,
      forecastModel: wsnap.forecastModel || before.forecastModel,
    };
    authoritativeSnapshot.config.general.weather = nextWx;
    carryWeatherToDraft(before, nextWx);
    syncConnectionsInPlace();
    panel.querySelectorAll<HTMLElement>("[data-gh-wopt-weather]").forEach((box) => {
      const now = box.querySelector<HTMLElement>("[data-gh-wx2-now]");
      if (now) now.textContent = weatherStatusText(workingSnapshot.liveSignals, nextWx.temperatureUnit);
      const unit = box.querySelector<HTMLSelectElement>("[data-gh-wx2-unit]");
      if (unit) unit.value = nextWx.temperatureUnit;
      const model = box.querySelector<HTMLSelectElement>("[data-gh-wx2-model]");
      if (model) model.value = nextWx.forecastModel;
    });
    const activeElId = document.activeElement?.id || "";
    const wxPickerBusy = Boolean(previewUi.weatherPicker?.open || activeElId === "gh-lp-wx-city-input" || appSearchFocused());
    if (isActive && section === "geral") {
      syncLiveIndicatorsInPlace();
      if (!dirty && !isUserInteractingInPanel()) {
        const cityInp = panel.querySelector<HTMLInputElement>("#gh-inp-wx-city");
        const latInp = panel.querySelector<HTMLInputElement>("#gh-inp-wx-lat");
        const lonInp = panel.querySelector<HTMLInputElement>("#gh-inp-wx-lon");
        const wx = workingSnapshot.config.general.weather;
        if (cityInp) cityInp.value = wx.city;
        if (latInp && Number.isFinite(wx.latitude)) latInp.value = Number(wx.latitude).toFixed(4);
        if (lonInp && Number.isFinite(wx.longitude)) lonInp.value = Number(wx.longitude).toFixed(4);
      }
    } else if (isActive && section === "paginas" && !activeRangeDrag && !wxPickerBusy) {
      rerenderLivePreviewInPlace(false);
    } else if (isActive && section === "mapa" && !sectionsUi.mapDemoEnabled && !isUserInteractingInPanel()) {
      rerenderMapPreviewInPlace();
    }
  }

  // Os botões do cabeçalho vivem na moldura; os ouvintes são montados uma vez.
  header.save.addEventListener("click", () => { void persistCurrentConfig(); });
  header.discard.addEventListener("click", () => {
    workingSnapshot = cloneHubData(authoritativeSnapshot);
    dirty = false;
    reconcileSelection();
    setStatus("Alterações descartadas.", false);
    renderModule();
  });
  renderModule();
  startTickerIfActive();
  void refreshFromBackend();
  void getWeatherState().then((wsnap) => applyWeatherSnapshotUpdate(wsnap)).catch(() => { });
  void listenGadgetsHubState((next) => {
    applyAuthoritativeSnapshot(next, true, true);
  }).catch(() => { });
  void listenGadgetsTelemetry((tick) => {
    applyTelemetryTickInPlace(tick);
  }).catch(() => { });
  void listenWeatherState((wsnap) => {
    applyWeatherSnapshotUpdate(wsnap);
  }).catch(() => { });

  /** Troca o destino da aba Widgets; o widget escolhido continua aberto se existir no lugar novo.
   * @param destination Destino da lista e da prévia.
   */
  function showDestination(destination: WidgetDestination): void {
    sectionsUi.mapDestination = destination;
    // Uma categoria sem nada nesse destino deixaria a lista vazia sem motivo aparente.
    if (!filterWidgetMapItems({ ...sectionsUi, mapSearch: "" }).length) sectionsUi.mapCategoryFilter = "Todas";
    if (isActive && section === "mapa") renderModule();
  }

  return {
    showDestination,
    refreshPlacements: refreshMapNotes,
    /** Reaproveita o painel e o rascunho ao navegar pelas áreas do Hub.
     * @param next Área visível ou `null` para suspender o painel.
     * @param destination Destino explícito na área de configurações.
     */
    setSurface(next, destination): void {
      const explicitSettings = next === "settings" && destination !== undefined;
      if (surface === next && !explicitSettings) return;
      const wasActive = isActive;
      if (explicitSettings) {
        const screen = destination in SCREENS ? SCREENS[destination as SettingsScreen] : undefined;
        if (screen) {
          settingsSection = screen.section;
          if (screen.category) sectionsUi.generalCategory = screen.category;
          if (destination === "weather" || destination === "calendars") connectionsUi.open = destination;
          settingsFocus = screen.focus ?? "";
        }
        else if (destination === "pairing") settingsSection = "webhooks";
        else if (destination === "connections") settingsSection = "conexoes";
        else {
          settingsSection = "geral";
          sectionsUi.generalCategory = destination === "devices" ? "devices" : "appearance";
        }
      }
      surface = next;
      isActive = next !== null;
      if (next) {
        const host = next === "map" ? mapHost : editorHost;
        if (panel.parentElement !== host) host.append(panel);
        panel.dataset.surface = next;
        section = next === "map" ? "mapa" : next === "settings" ? settingsSection : "paginas";
        if (next === "map") mapNextDemoAtMs = performance.now() + 4800;
      }
      if (next !== "map") placement.releaseDesktop();
      templateModalOpen = false;
      activeRangeDrag = false;
      cancelActivePointerDrag();
      panel.hidden = !isActive;
      if (wasActive !== isActive) {
        startTickerIfActive();
        const active = isActive;
        void setGadgetsTelemetryStreaming(active).then((snap) => {
          if (active && isActive) applyAuthoritativeSnapshot(snap, true, true);
        }).catch(() => { });
      }
      syncDeviceBridgeAutoProbeTimer();
      if (isActive) {
        if (!wasActive) {
          pendingPanelReveal = true;
        }
        if (!wasActive) void refreshFromBackend();
        renderModule();
        revealSettingsFocus();
      } else {
        syncHeaderActions();
        pendingPanelReveal = false;
        lastAnimatedSection = null;
        wasTemplateModalOpen = false;
        motion.cancelAll();
      }
    },
  };
}
