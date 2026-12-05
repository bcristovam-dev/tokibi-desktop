import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { mountTopNotchFrame, parseTopNotchPresentation, type TopNotchPresentation } from "./top-notch-content";
import type { NotchModuleId } from "./notch-settings";
import { setupTopNotchWeather } from "./top-notch-weather";

/** Preferências de apresentação recomendadas pela aba Notch. */
interface TopNotchSettings {
  enabled: boolean;
  presentation: TopNotchPresentation;
  initialModule: NotchModuleId;
}

/** Estado efêmero publicado pela sessão de mídia do Windows para a janela do Top Notch. */
interface TopNotchMediaSnapshot {
  revision: number;
  available: boolean;
  playing: boolean;
  provider: string;
  title: string;
  artist: string;
  artworkDataUrl: string | null;
  faviconDataUrl: string | null;
  positionSeconds: number | null;
  durationSeconds: number | null;
  canPlayPause: boolean;
  canPrevious: boolean;
  canNext: boolean;
}

const frame = document.querySelector<HTMLIFrameElement>("#top-notch-content")!;
const moduleIds = new Set<unknown>(["music", "calendar", "developer", "skills", "ritual", "focus", "routines"]);
let currentSettings: TopNotchSettings | undefined;
let appliedSettings: TopNotchSettings | undefined;
let currentMedia: TopNotchMediaSnapshot | undefined;
let pendingLayout: { width: number; height: number } | undefined;
let applyingLayout = false;
const updateTopNotch = mountTopNotchFrame(frame, receiveLayout, { onReady: sendCurrentMedia });
setupTopNotchWeather(frame, () => currentSettings?.enabled === true);

const mediaActions = new Set(["play_pause", "previous", "next"]);

/**
 * Valida metadados e capa antes de encaminhar o evento à página isolada do recorte.
 * @param raw Payload recebido do evento Tauri.
 * @returns Snapshot limitado ao contrato da interface ou undefined para dados inválidos.
 */
function parseMediaSnapshot(raw: unknown): TopNotchMediaSnapshot | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
  const value = raw as Record<string, unknown>;
  if (!Number.isSafeInteger(value.revision) || (value.revision as number) < 0 ||
      typeof value.available !== "boolean" || typeof value.playing !== "boolean" ||
      typeof value.canPlayPause !== "boolean" || typeof value.canPrevious !== "boolean" ||
      typeof value.canNext !== "boolean") return;
  const text = (entry: unknown, limit: number) => typeof entry === "string" ? entry.slice(0, limit) : "";
  const time = (entry: unknown) => Number.isInteger(entry) && (entry as number) >= 0 && (entry as number) <= 86_400
    ? entry as number
    : null;
  const artwork = value.artworkDataUrl;
  const artworkDataUrl = typeof artwork === "string" && artwork.length <= 22_000 &&
      /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(artwork)
    ? artwork
    : null;
  const favicon = value.faviconDataUrl;
  const faviconDataUrl = typeof favicon === "string" && favicon.length <= 8_192 &&
    /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(favicon) ? favicon : null;
  return {
    revision: value.revision as number,
    available: value.available,
    playing: value.playing,
    provider: text(value.provider, 64),
    title: text(value.title, 96),
    artist: text(value.artist, 72),
    artworkDataUrl,
    faviconDataUrl,
    positionSeconds: time(value.positionSeconds),
    durationSeconds: time(value.durationSeconds),
    canPlayPause: value.canPlayPause,
    canPrevious: value.canPrevious,
    canNext: value.canNext,
  };
}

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
  if (typeof value.enabled !== "boolean" || !presentation || !moduleIds.has(value.initialModule)) return;
  return { enabled: value.enabled, presentation, initialModule: value.initialModule as NotchModuleId };
}

/** Envia mudanças ao recorte, reaplicando a apresentação salva ao ligar o Top Notch. */
function applySettings(): void {
  if (!currentSettings) return;
  const { enabled, presentation, initialModule } = currentSettings;
  pendingLayout = undefined;
  const starting = enabled && !appliedSettings?.enabled;
  const module = initialModule === "developer" ? "dev" : initialModule;
  updateTopNotch(
    { enabled, presentation, module },
    {
      enabled,
      presentation: starting || presentation !== appliedSettings?.presentation ? presentation : undefined,
      module: starting || initialModule !== appliedSettings?.initialModule ? module : undefined,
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
