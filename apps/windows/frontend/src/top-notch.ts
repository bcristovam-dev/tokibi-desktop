import { parseMediaSnapshot, parseMediaWave, type TopNotchMediaSnapshot } from "./notch-media";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { mountTopNotchFrame, parseTopNotchPresentation, type TopNotchPresentation } from "./top-notch-content";
import { isKnownNotchTab, notchPanelId, parseVisibleNotchTabs, type NotchTabId } from "./settings/notch-tabs";
import { setupTopNotchWeather } from "./top-notch-weather";
import { setupTopNotchAgent } from "./top-notch-agent";
import { parseNotchWidgets, type NotchWidgetId } from "./settings/notch-widgets";
import { parseNotchPages, type NotchPage } from "./settings/notch-pages";
import { parseNotchCardOptionsMap, type NotchCardOptionsMap } from "./settings/notch-card-options";

/** Preferências de apresentação recomendadas pela aba Notch. */
interface TopNotchSettings {
  enabled: boolean;
  presentation: TopNotchPresentation;
  initialModule: NotchTabId;
  visibleTabs: NotchTabId[];
  widgets: NotchWidgetId[];
  widgetOptions: NotchCardOptionsMap;
  pages: NotchPage[];
  requestedModule?: "routines";
}


const frame = document.querySelector<HTMLIFrameElement>("#top-notch-content")!;
let currentSettings: TopNotchSettings | undefined;
let appliedSettings: TopNotchSettings | undefined;
let currentMedia: TopNotchMediaSnapshot | undefined;
let pendingLayout: { width: number; height: number } | undefined;
let applyingLayout = false;
const updateTopNotch = mountTopNotchFrame(frame, receiveLayout, { onReady: sendCurrentMedia, routinesShortcut: true }, {
  change: (change) => void invoke("notch_card_options", { ...change }).catch(() => {
    document.documentElement.dataset.cardOptionsError = "true";
  }),
});
setupTopNotchWeather(frame, () => currentSettings?.enabled === true);
setupTopNotchAgent(frame, () => currentSettings?.enabled === true, () => {
  if (!currentSettings) return;
  currentSettings = { ...currentSettings, enabled: true, presentation: "open", requestedModule: "routines" };
  applySettings();
});

const mediaActions = new Set(["play_pause", "previous", "next"]);


/** Encaminha somente o último snapshot validado à origem opaca do iframe. */
function sendCurrentMedia(): void {
  if (!currentMedia) return;
  frame.contentWindow?.postMessage({ type: "tokibi-top-notch-media", payload: currentMedia }, "*");
}

/**
 * Recebe apenas os três controles fechados de transporte enviados pelo iframe esperado.
 * @param event Mensagem cuja origem, janela e ação são verificadas antes do IPC.
 * @returns void; ações desconhecidas ou vindas de outra origem são descartadas.
 */
function receiveMediaControl(event: MessageEvent): void {
  if (event.source !== frame.contentWindow || event.origin !== "null" ||
      event.data?.type !== "tokibi-top-notch-media-control" || !mediaActions.has(event.data.action)) return;
  void invoke("top_notch_media_control", { action: event.data.action }).catch(() => {
    document.documentElement.dataset.mediaControlError = "true";
  });
}

window.addEventListener("message", receiveMediaControl);

/**
 * Valida os valores retornados pelo Core antes de configurar o iframe isolado.
 * @param raw Valor recebido do comando ou evento Tauri.
 * @returns Preferências conhecidas ou undefined para dados fora do contrato.
 */
function parseSettings(raw: unknown): TopNotchSettings | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
  const value = raw as Record<string, unknown>;
  const presentation = parseTopNotchPresentation(value.presentation);
  const pages = parseNotchPages(value.pages);
  if (typeof value.enabled !== "boolean" || !presentation || !isKnownNotchTab(value.initialModule, pages)) return;
  const widgets = parseNotchWidgets(value.widgets);
  const visibleTabs = parseVisibleNotchTabs(value.visibleTabs, widgets.length > 0, pages);
  const initialModule = visibleTabs.includes(value.initialModule) ? value.initialModule : visibleTabs[0];
  return {
    enabled: value.enabled, presentation, initialModule, visibleTabs, widgets, widgetOptions: parseNotchCardOptionsMap(value.widgetOptions), pages,
    requestedModule: value.requestedModule === "routines" ? "routines" : undefined,
  };
}

/** Envia mudanças ao recorte, reaplicando a apresentação salva ao ligar o Top Notch. */
function applySettings(): void {
  if (!currentSettings) return;
  const { enabled, presentation, initialModule, visibleTabs, requestedModule, widgets, widgetOptions, pages } = currentSettings;
  pendingLayout = undefined;
  const starting = enabled && !appliedSettings?.enabled;
  const module = notchPanelId(initialModule);
  const tabs = visibleTabs.map(notchPanelId);
  updateTopNotch(
    { enabled, presentation, module, tabs, widgets, widgetOptions, pages, focusModule: requestedModule },
    {
      enabled,
      presentation: starting || presentation !== appliedSettings?.presentation ? presentation : undefined,
      module: starting || initialModule !== appliedSettings?.initialModule ? module : undefined,
      tabs: starting || visibleTabs.join("|") !== appliedSettings?.visibleTabs.join("|") ? tabs : undefined,
      widgets: starting || widgets.join("|") !== appliedSettings?.widgets.join("|")
        || JSON.stringify(widgetOptions) !== JSON.stringify(appliedSettings?.widgetOptions) ? widgets : undefined,
      pages: starting || JSON.stringify(pages) !== JSON.stringify(appliedSettings?.pages) ? pages : undefined,
      focusModule: requestedModule,
    },
  );
  appliedSettings = currentSettings;
}

/** Aplica um tamanho nativo por vez, guardando o último pedido durante uma transição. */
async function applyLayout(): Promise<void> {
  if (applyingLayout) return;
  applyingLayout = true;
  try {
    // Consome sempre a última medição até não haver mudança pendente ou a janela ser desativada.
    while (pendingLayout && currentSettings?.enabled) {
      const dimensions = pendingLayout;
      pendingLayout = undefined;
      try {
        await invoke("top_notch_layout", dimensions);
      } catch {
        document.documentElement.dataset.layoutError = "true";
      }
    }
  } finally {
    applyingLayout = false;
  }
}

/**
 * Atualiza a janela para a última medida validada da configuração atual.
 * @param layout Largura e altura em pixels CSS, verificadas pelo controlador do iframe.
 */
function receiveLayout(layout: { width: number; height: number }): void {
  if (!currentSettings?.enabled) return;
  pendingLayout = { width: layout.width, height: layout.height };
  void applyLayout();
}

/** Registra as atualizações antes de solicitar o estado inicial para não perder mudanças na abertura. */
async function initializeTopNotch(): Promise<void> {
  try {
    await listen<unknown>("top-notch-settings", ({ payload }) => {
      const settings = parseSettings(payload);
      if (!settings) return;
      currentSettings = settings;
      applySettings();
    }, { target: { kind: "WebviewWindow", label: "tokibi-top-notch" } });
    await listen<unknown>("top-notch-media", ({ payload }) => {
      const snapshot = parseMediaSnapshot(payload);
      if (!snapshot || snapshot.revision <= (currentMedia?.revision ?? -1)) return;
      currentMedia = snapshot;
      sendCurrentMedia();
    }, { target: { kind: "WebviewWindow", label: "tokibi-top-notch" } });
    await listen<unknown>("top-notch-audio-wave", ({ payload }) => {
      const bars = parseMediaWave(payload);
      if (bars) frame.contentWindow?.postMessage({ type: "tokibi-top-notch-wave", bars }, "*");
    }, { target: { kind: "WebviewWindow", label: "tokibi-top-notch" } });
    const settings = parseSettings(await invoke<unknown>("top_notch_settings"));
    if (!currentSettings && settings) {
      currentSettings = settings;
      applySettings();
    }
    void invoke<unknown>("top_notch_media_snapshot")
      .then((raw) => {
        const snapshot = parseMediaSnapshot(raw);
        if (!snapshot || snapshot.revision < (currentMedia?.revision ?? -1)) return;
        currentMedia = snapshot;
        sendCurrentMedia();
      })
      .catch(() => {
        document.documentElement.dataset.mediaSnapshotError = "true";
      });
  } catch {
    document.documentElement.dataset.settingsError = "true";
  }
}

void initializeTopNotch();
