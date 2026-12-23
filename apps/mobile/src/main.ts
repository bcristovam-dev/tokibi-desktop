import {
  burnInOffset,
  nextDarkState,
  overlayOpacityFor,
  resolveScreenPolicy,
  trackSleepTimer,
  type SleepTimerWatch,
} from "./device-policy";
import { createPagingControls, type PagingDto } from "./paging-controls";
import { paintTimedPanelWidgets, readPanelWidgetAction, renderPanelWidget, triggerLocalPanelWidget, type PanelViews } from "../../windows/frontend/src/state/panel-widgets.js";
import { advanceVisibleStacks, moveSmartStack, renderSmartStack } from "../../windows/frontend/src/state/panel-stack.js";
import { syncFocusCue, unlockFocusCue } from "../../windows/frontend/src/state/panel-focus-cue.js";
import { audioErrorText, readPanelAudioAction, renderPanelAudio, startPushToTalk, type PanelAudioReadings } from "../../windows/frontend/src/state/panel-audio.js";
import { clickedShortcut, controlErrorText, renderPanelControl, startShortcutHold } from "../../windows/frontend/src/state/panel-control.js";
import { mediaErrorText, readPanelDeckAction, renderPanelMedia, type PanelDeckAction, type PanelMediaSignals } from "../../windows/frontend/src/state/panel-media.js";
import { pushedPhoneBattery, renderPanelStatus, type PanelPhoneBattery } from "../../windows/frontend/src/state/panel-status.js";
import type { GadgetsDeckTaskStatus, GadgetsDeviceBattery, GadgetsSteamRuntime } from "../../windows/frontend/src/state/gadgets-hub.js";
import { applyProcessSort, buildSparkSvg, hasReadings, renderPanelTelemetry } from "../../windows/frontend/src/state/panel-telemetry.js";
import { renderDigitalClock, renderPanelTimeWidget } from "../../windows/frontend/src/state/panel-time.js";
import { readPanelBool } from "../../windows/frontend/src/state/panel-widget-values.js";
import { applyAccentToMarkup, fontScale, scaleInlineFontSizes } from "../../windows/frontend/src/state/gadgets-appearance.js";
import {
  makeInitialWeatherPickerState,
  normalizeWeatherKind,
  renderAgendaSoonWidgetInnerHtml,
  renderAirConditionsWidgetInnerHtml,
  renderCalendarMonthWidgetInnerHtml,
  renderSunCycleWidgetInnerHtml,
  renderWeatherForecastWidgetInnerHtml,
  type WeatherPickerUiState,
  type WeatherWidgetRenderInput,
} from "../../windows/frontend/src/state/calendar-weather.js";
import type {
  WeatherCityCandidate,
  WeatherDailyPoint,
  WeatherHourlyPoint,
} from "../../windows/frontend/src/state/weather.js";

import {
  renderAiQuotaRingCardHtml,
  renderAiQuotasWidgetHtml,
  renderAiSessionsWidgetHtml,
  renderGithubSummaryWidgetHtml,
} from "../../windows/frontend/src/state/ai-quotas.js";
import type {
  GadgetsAiConfig,
  GadgetsAiProviderQuota,
  GadgetsAiSessionItem,
  GadgetsGithubSummary,
} from "../../windows/frontend/src/state/gadgets-hub.js";
import { resolveLiveCompanionState } from "../../windows/frontend/src/state/gadgets-hub.js";

export { };

/** Resposta normalizada da camada nativa Android (`nativeRequestAsync`) ou `fetch`. */
interface NativeHttpResponseDto {
  ok: boolean;
  status: number;
  bodyText?: string;
  errorCode?: string;
  peerFingerprint?: string;
}

/** Ponte nativa opcional injetada pelo wrapper Android `.apk` (`MainActivity.kt`) dentro do WebView. */
interface TokibiAndroidNativeBridge {
  /** Retorna `"true"` ou JSON informando disponibilidade da casca nativa Android. */
  isNativeApp(): string;
  /** Lê JSON com `{ hostUrl, tlsFingerprint, bearerToken, keepScreenOn, syncBattery }` das preferências privadas. */
  getConfigJson(): string;
  /** Grava JSON validado de conexão nas preferências privadas do Android. */
  saveConfigJson(configJson: string): boolean;
  /** Executa chamada HTTP/HTTPS fechada fora do WebView evitando CORS e Mixed Content. */
  nativeRequestAsync?(reqId: string, method: string, urlStr: string, body: string): void;
  /** Lê nível atual de bateria real do aparelho (`{ present, percent, charging, temperatureC }`). */
  getPhoneBatteryJson(): string;
  /** Aciona vibração tátil curta de confirmação em toques de atalho ou Companion. */
  vibrateShort(): void;
  /** Alterna bloqueio de suspensão da tela (`FLAG_KEEP_SCREEN_ON`) para modo Dock OLED. */
  setKeepScreenOn(enabled: boolean): void;
  /** Solicita recarregamento apontando explicitamente para a URL configurada no app nativo. */
  navigateToConfiguredHost(): void;
  /** Aplica brilho, orientação, teclas de volume e sensores pedidos por `Aparência & Tela`. */
  applyDevicePolicy?(policyJson: string): void;
}

declare global {
  interface Window {
    TokibiAndroidBridge?: TokibiAndroidNativeBridge;
    __tokibiOnNativeHttp?: (reqId: string, jsonPayload: string) => void;
    __tokibiOnHostUpdated?: (pageId: string, pairCode?: string) => void;
    __tokibiOnAmbient?: (lux: number) => void;
    __tokibiOnProximity?: (near: boolean) => void;
    __tokibiOnVolumeKey?: (direction: number) => void;
  }
}

const pendingNativeRequests = new Map<string, (res: NativeHttpResponseDto) => void>();
let nativeReqCounter = 0;

if (typeof window !== "undefined") {
  window.__tokibiOnNativeHttp = (reqId: string, jsonPayload: string) => {
    const resolver = pendingNativeRequests.get(reqId);
    if (!resolver) return;
    pendingNativeRequests.delete(reqId);
    try {
      resolver(JSON.parse(jsonPayload) as NativeHttpResponseDto);
    } catch {
      resolver({ ok: false, status: 0, errorCode: "native_json_invalid" });
    }
  };
}

/** Preferências persistidas localmente pelo aplicativo móvel (PWA ou APK). */
interface MobileConnectionPrefs {
  hostUrl: string;
  tlsFingerprint: string;
  bearerToken: string;
  keepScreenOn: boolean;
  syncBattery: boolean;
}

/** Widget reduzido serializado por `GET /api/state`. */
interface MobileWidgetDto {
  id: string;
  type: string;
  title?: string;
  sub?: string;
  col: number;
  row: number;
  w: number;
  h: number;
  options?: Record<string, string>;
}

/** Página `12×6` serializada por `GET /api/state`. */
interface MobilePageDto {
  id: string;
  name: string;
  icon: string;
  shown?: boolean;
  companionMode?: string;
  widgets: MobileWidgetDto[];
}

/** Atalho visual seguro serializado por `GET /api/state` (sem comandos ou caminhos do PC). */
interface MobileShortcutDto {
  id: string;
  label: string;
  icon: string;
  color: string;
  action?: string;
  externalUrl?: boolean;
  toggle?: boolean;
  active?: boolean;
  longPressId?: string;
}


/** Resposta completa sanitizada de `GET /api/state` consumida pelo PWA e pelo APK Android. */
interface HubMobileStateResponse {
  ok?: boolean;
  activePageId?: string;
  panelWidgets?: PanelViews;
  panelClockNowMs?: number;
  pages?: MobilePageDto[];
  shortcuts?: MobileShortcutDto[];
  display?: {
    language?: string;
    theme?: string;
    surface?: string;
    font?: string;
    fontSize?: number | null;
    radius?: number | null;
    widgetGap?: number | null;
    widgetPadding?: number | null;
    pagePadding?: number | null;
    border?: string;
    shadow?: string;
    accent?: string;
    hour12?: boolean;
    showSeconds?: boolean;
    pageBar?: string;
    pageBarSide?: string;
    artTint?: boolean;
    controlsTop?: boolean;
    cornerRadius?: number;
    burnInShift?: boolean;
    vibrate?: boolean;
    finishToast?: boolean;
    volumeKeys?: boolean;
    autoBrightness?: boolean;
    nightWhenDark?: boolean;
    nightWhenUnreachable?: boolean;
    proximityWake?: boolean;
    orientation?: string;
    unreachableNightDelayMin?: number;
    idleDimMin?: number;
    nightBrightnessPercent?: number;
  };
  night?: {
    enabled?: boolean;
    start?: string;
    end?: string;
  };
  companion?: {
    characterId?: string;
    outfitId?: string;
    reactAi?: boolean;
    reactFocus?: boolean;
  };
  weather?: {
    mode?: string;
    temperatureUnit?: string;
    city?: string;
    forecastModel?: string;
  };
  ai?: GadgetsAiConfig;
  liveSignals?: {
    hostLabel?: string;
    appVersion?: string;
    focusPhase?: string;
    focusTotalSec?: number;
    focusDeadlineMs?: number | null;
    focusCueSeq?: number;
    focusCueVolume?: number;
    focusRemainingSec?: number;
    focusIntention?: string;
    ritualDone?: number;
    ritualTotal?: number;
    weatherTempC?: number | null;
    weatherLabel?: string;
    weatherCity?: string;
    weatherRegion?: string;
    weatherCountryCode?: string;
    weatherMode?: string;
    weatherCondition?: string;
    weatherForecastModel?: string;
    weatherHighTempC?: number | null;
    weatherLowTempC?: number | null;
    weatherHumidityPercent?: number | null;
    weatherRainProbPercent?: number | null;
    weatherRainProbAvailable?: boolean;
    weatherApparentTempC?: number | null;
    weatherWindKmh?: number;
    weatherSunriseLabel?: string;
    weatherSunsetLabel?: string;
    weatherDaylightLabel?: string;
    weatherUvIndexMaxTenths?: number | null;
    weatherErrorCode?: string | null;
    weatherHourly?: WeatherHourlyPoint[];
    weatherDaily?: WeatherDailyPoint[];
    devCommitsToday?: number;
    devWaitingAgents?: number;
    devWorkingAgents?: number;
    companionAnim?: string;
    companionBadge?: string;
    musicPlaying?: boolean;
    musicTitle?: string;
    musicArtist?: string;
    musicProvider?: string;
    musicArtworkDataUrl?: string | null;
    musicPosSec?: number | null;
    musicDurSec?: number | null;
    musicCanPlayPause?: boolean;
    musicCanNext?: boolean;
    musicCanPrev?: boolean;
    musicCanSeek?: boolean;
    mediaSessions?: PanelMediaSignals["mediaSessions"];
    mediaSourcePinned?: boolean;
    musicShuffle?: boolean | null;
    musicRepeat?: string;
    musicSleepRemainingSec?: number | null;
    musicSleepTotalSec?: number | null;
    foregroundApp?: string;
    foregroundTitle?: string;
    lyricsTrackKey?: string;
    lyricsStatus?: string;
    lyricsLines?: Array<{ timeMs?: number | null; text: string }>;
    stateRevision?: number;
    companionBurstUntilEpochMs?: number;
    syncToastSeq?: number;
    syncToastText?: string;
    aiQuotas?: GadgetsAiProviderQuota[];
    aiSessions?: GadgetsAiSessionItem[];
    githubSummary?: GadgetsGithubSummary;
    aiLastRefreshEpoch?: number | null;
    steamRuntime?: {
      steamInstalled?: boolean;
      installedCount?: number;
      activeGame?: {
        appId: number;
        title: string;
        coverDataUrl?: string | null;
        sessionSec: number;
        playtimeMinutes: number;
        stateLabel: string;
      } | null;
      recentGames?: Array<{
        appId: number;
        title: string;
        coverDataUrl?: string | null;
        playtimeMinutes: number;
        lastPlayedEpoch: number;
        sizeOnDiskMb: number;
        runningNow: boolean;
      }>;
    };
  };
  systemSummary?: {
    collectorBackend?: string;
    cpuPercent?: number;
    cpuHistory?: number[];
    cpuBrand?: string;
    cpuLogicalCores?: number;
    cpuTempC?: number | null;
    gpuPercent?: number;
    gpuHistory?: number[];
    gpuName?: string;
    gpuVramUsedMb?: number;
    gpuVramTotalMb?: number;
    gpuSharedMb?: number;
    memoryUsedPercent?: number;
    memoryUsedMb?: number;
    memoryTotalMb?: number;
    memoryHistory?: number[];
    netRxKbps?: number;
    netTxKbps?: number;
    netHistoryKbps?: number[];
    netAdapterName?: string;
    disks?: Array<{ mount: string; label: string; usedGbTenths: number; totalGbTenths: number; usedPercent: number }>;
    topProcesses?: Array<{
      name: string;
      memoryMb: number;
      cpuPercentTenths: number;
      instanceCount: number;
      iconDataUrl?: string | null;
    }>;
    pingHost?: string;
    pingMs?: number | null;
    pingOk?: boolean;
    batteryPresent?: boolean;
    batteryPercent?: number | null;
    batteryCharging?: boolean;
    acOnline?: boolean;
    idleSeconds?: number;
    audioMasterVolume?: number;
    audioMasterMuted?: boolean;
    audioMasterPeakPercent?: number;
    audioLeftPeakPercent?: number;
    audioRightPeakPercent?: number;
    audioPeakHistory?: number[];
    audioOutputName?: string;
    audioInputName?: string;
    micAvailable?: boolean;
    micInUse?: boolean;
    micMuted?: boolean;
    micVolumePercent?: number;
    micPeakPercent?: number;
    leftBalancePercent?: number;
    rightBalancePercent?: number;
    activeProfileId?: string;
    pushToTalkActive?: boolean;
    duckingEnabled?: boolean;
    duckingLevelPercent?: number;
    duckingActive?: boolean;
    appRoutingMode?: string;
    appRoutingTargetKey?: string | null;
    outputs?: PanelAudioReadings["outputs"];
    inputs?: PanelAudioReadings["inputs"];
    appSessions?: PanelAudioReadings["appSessions"];
    displays?: Array<{ monitorId: string; name: string; brightnessPercent: number; supportsControl: boolean; backend: string }>;
    displayProfiles?: Array<{ id: string; name: string; width: number; height: number; refreshHz: number; primary: boolean }>;
    powerPlans?: Array<{ guid: string; name: string; active: boolean }>;
    devTasks?: GadgetsDeckTaskStatus[];
    deviceBatteries?: GadgetsDeviceBattery[];
    uptimeSeconds?: number;
  };
  webhooks?: Array<{ key: string; valueDisplay: string; unit: string; sub: string; level: string; updatedAt: string }>;
  notifications?: Array<{ title: string; text: string; level: string; at: string }>;
  activeRuleIds?: string[];
  rules?: Array<{ id: string; name: string; enabled: boolean }>;
  paging?: PagingDto;
  rulesPausedUntilEpoch?: number | null;
  stateRevision?: number;
}

const STORAGE_KEY_PREFS = "tokibi_mobile_prefs_v1";
const STORAGE_KEY_CACHE = "tokibi_mobile_cached_state_v1";

/** Escapa texto arbitrário antes de montar HTML evitando injeção via campos dinâmicos.
 * @param raw Valor bruto de entrada vindo de JSON ou campo digitado pelo usuário.
 * @returns String com entidades HTML escapadas.
 */
function escapeHtml(raw: unknown): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Converte cor hexadecimal `#RRGGBB` para `rgba(...)` seguro nos botões Glass.
 * @param hex Cor hexadecimal de entrada.
 * @param alpha Transparência entre `0` e `1` (entrada).
 * @returns Expressão `rgba(r, g, b, alpha)` válida.
 */
function hexToRgba(hex: string, alpha: number): string {
  const clean = String(hex || "#2ee0b6").replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean.padEnd(6, "0").slice(0, 6);
  const r = Number.parseInt(full.slice(0, 2), 16) || 46;
  const g = Number.parseInt(full.slice(2, 4), 16) || 224;
  const b = Number.parseInt(full.slice(4, 6), 16) || 182;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Valida e normaliza a URL base do host PC (`http://127.0.0.1:<porta>` ou `https://<lan>:<porta>`).
 * @param raw Texto digitado pelo usuário ou lido de preferências locais (entrada).
 * @returns URL sem barra final ou string vazia se origem for insegura/inválida.
 */
function normalizeHostBaseUrl(raw: string): string {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    const isLoopback = host === "127.0.0.1" || host === "localhost";
    if (parsed.protocol === "http:" && !isLoopback) {
      return "";
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return "";
    }
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return "";
  }
}

/** Carrega preferências locais priorizando a bridge privada do APK e usando `localStorage` no navegador/PWA.
 * @returns Objeto completo de preferências móveis validado.
 */
function loadConnectionPrefs(): MobileConnectionPrefs {
  const fallbackOrigin = window.location.protocol.startsWith("http") && !window.location.hostname.includes("androidplatform.net")
    ? `${window.location.protocol}//${window.location.host}`
    : "http://127.0.0.1:9475";
  const defaults: MobileConnectionPrefs = {
    hostUrl: fallbackOrigin,
    tlsFingerprint: "",
    bearerToken: "",
    keepScreenOn: true,
    syncBattery: true,
  };

  try {
    if (window.TokibiAndroidBridge) {
      const rawBridge = window.TokibiAndroidBridge.getConfigJson();
      const parsed = JSON.parse(rawBridge || "{}") as Partial<MobileConnectionPrefs>;
      const normHost = normalizeHostBaseUrl(parsed.hostUrl || "") || defaults.hostUrl;
      return {
        hostUrl: normHost,
        tlsFingerprint: String(parsed.tlsFingerprint || "").trim(),
        bearerToken: String(parsed.bearerToken || "").trim(),
        keepScreenOn: parsed.keepScreenOn !== false,
        syncBattery: parsed.syncBattery !== false,
      };
    }
  } catch {
    // Segue para localStorage caso a bridge retorne JSON inicial vazio.
  }

  try {
    const saved = window.localStorage.getItem(STORAGE_KEY_PREFS);
    if (saved) {
      const parsed = JSON.parse(saved) as Partial<MobileConnectionPrefs>;
      return {
        hostUrl: normalizeHostBaseUrl(parsed.hostUrl || "") || defaults.hostUrl,
        tlsFingerprint: String(parsed.tlsFingerprint || "").trim(),
        bearerToken: String(parsed.bearerToken || "").trim(),
        keepScreenOn: parsed.keepScreenOn !== false,
        syncBattery: parsed.syncBattery !== false,
      };
    }
  } catch {
    // Armazenamento indisponível em modo restrito: mantém padrão seguro.
  }
  return defaults;
}

/** Persiste preferências de conexão no armazenamento privado do Android ou no `localStorage` da PWA.
 * @param prefs Configuração atual escolhida pelo usuário (entrada).
 */
function saveConnectionPrefs(prefs: MobileConnectionPrefs): void {
  const safe: MobileConnectionPrefs = {
    hostUrl: normalizeHostBaseUrl(prefs.hostUrl) || "http://127.0.0.1:9475",
    tlsFingerprint: prefs.tlsFingerprint.trim().slice(0, 128),
    bearerToken: prefs.bearerToken.trim().slice(0, 256),
    keepScreenOn: Boolean(prefs.keepScreenOn),
    syncBattery: Boolean(prefs.syncBattery),
  };
  if (window.TokibiAndroidBridge) {
    try {
      window.TokibiAndroidBridge.saveConfigJson(JSON.stringify(safe));
      window.TokibiAndroidBridge.setKeepScreenOn(safe.keepScreenOn);
    } catch {
      // Silencioso caso interface nativa recuse gravação transitória.
    }
  }
  try {
    window.localStorage.setItem(STORAGE_KEY_PREFS, JSON.stringify(safe));
  } catch {
    // Opcional em navegadores privados.
  }
}

/** Resolve o arquivo sprite 64×64 e dimensões exatas de grade (`cols × rows`) empacotados em `./sprites/`.
 * @param _charId ID do personagem recebido do host (Nori/Mochi/Susu desabilitados no momento; normalizado para `tokibi_maguinho`).
 * @param outfitId Traje do Tokibi (`marfim_solar`, `musgo_relicario`, `obsidiana_arcana`, `carmesim_forja`).
 * @param anim Estado comportamental (`idle`, `dancing`, `cast`, `warning`, `focus`, `sleeping`).
 * @returns Objeto contendo caminho relativo `./sprites/...` e contagem exata de quadros/colunas (`24`).
 */
function resolveMobileCompanionSprite(
  _charId: string,
  outfitId: string,
  anim: string,
): { url: string; frames: number; cols: number } {
  const outfit = outfitId === "musgo_relicario" || outfitId === "obsidiana_arcana" || outfitId === "carmesim_forja"
    ? outfitId : "marfim_solar";
  const motion = anim === "focus" || anim === "working" ? "working"
    : anim === "cast" || anim === "warning" ? "cast"
    : anim === "dancing" || anim === "sleeping" ? anim : "idle";
  return { url: `./sprites/tokibi_maguinho_${outfit}_64_${motion}_grid.png`, frames: 24, cols: 8 };
}

const mobileAlbumPaletteCache = new Map<string, { fill: string; accent: string }>();

/** Extrai cor dominante vibrante da capa do álbum (`data:image/*;base64,...`) com fallback por provedor. */
function resolveMobileAlbumPalette(
  artworkDataUrl: string | null | undefined,
  provider: string,
  hasTrack: boolean,
  onPaletteReady?: () => void,
): { fill: string; accent: string } {
  const safeArt = typeof artworkDataUrl === "string" && artworkDataUrl.startsWith("data:image/") ? artworkDataUrl : "";
  if (safeArt) {
    const key = `${safeArt.length}:${safeArt.slice(0, 72)}`;
    const cached = mobileAlbumPaletteCache.get(key);
    if (cached) return cached;
    if (typeof Image !== "undefined" && typeof document !== "undefined") {
      try {
        const img = new Image();
        img.onload = () => {
          try {
            const canvas = document.createElement("canvas");
            canvas.width = 12;
            canvas.height = 12;
            const ctx = canvas.getContext("2d");
            if (!ctx) return;
            ctx.drawImage(img, 0, 0, 12, 12);
            const px = ctx.getImageData(0, 0, 12, 12).data;
            let bestR = 154;
            let bestG = 52;
            let bestB = 18;
            let bestScore = -1;
            // Procura a amostra mais saturada longe de preto/branco puros para tintura sutil de fundo.
            for (let i = 0; i < px.length; i += 4) {
              const r = px[i];
              const g = px[i + 1];
              const b = px[i + 2];
              const max = Math.max(r, g, b);
              const min = Math.min(r, g, b);
              const lum = (r + g + b) / 3;
              if (lum < 22 || lum > 235) continue;
              const sat = max > 0 ? (max - min) / max : 0;
              const score = sat * 2 + (lum > 70 && lum < 200 ? 0.5 : 0);
              if (score > bestScore) {
                bestScore = score;
                bestR = r;
                bestG = g;
                bestB = b;
              }
            }
            const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
            const accent = `#${toHex(Math.min(255, bestR * 1.15))}${toHex(Math.min(255, bestG * 1.15))}${toHex(Math.min(255, bestB * 1.15))}`;
            const fill = `#${toHex(bestR * 0.48)}${toHex(bestG * 0.48)}${toHex(bestB * 0.48)}`;
            mobileAlbumPaletteCache.set(key, { fill, accent });
            onPaletteReady?.();
          } catch {
            // Sem acesso a pixels em ambientes restritos.
          }
        };
        img.src = safeArt;
      } catch {
        // Ignorado em ambiente sem renderização de imagem.
      }
    }
  }
  if (!hasTrack) return { fill: "#1a3030", accent: "#2ee0b6" };
  const pv = (provider || "").toLowerCase();
  if (pv === "spotify") return { fill: "#14532d", accent: "#22c55e" };
  if (pv === "youtube_music" || pv.includes("youtube")) return { fill: "#7f1d1d", accent: "#f87171" };
  if (pv === "deezer") return { fill: "#4c1d95", accent: "#c084fc" };
  if (pv === "apple_music") return { fill: "#881337", accent: "#fb7185" };
  if (pv.includes("fl studio")) return { fill: "#7c2d12", accent: "#fb923c" };
  if (pv.includes("ableton")) return { fill: "#1e293b", accent: "#38bdf8" };
  if (pv.includes("mpc") || pv.includes("vlc") || pv.includes("media player")) return { fill: "#312e81", accent: "#818cf8" };
  return { fill: "#9a3412", accent: "#f59e0b" };
}

/** Calcula variáveis CSS de aparência (`--lp-*`) idênticas à prévia Desktop `780×360` do Hub Windows.
 * @param d Objeto parcial `display` devolvido por `/api/state` (entrada).
 * @param brushA Cor radial primária calculada para o brush sutil do fundo (entrada).
 * @param brushB Cor radial secundária complementar para o brush (entrada).
 * @returns String segura de propriedades CSS inline para o container raiz.
 */
function resolveAppearanceStyleVars(
  d: HubMobileStateResponse["display"],
  brushA = "rgba(46, 224, 182, 0.085)",
  brushB = "rgba(46, 224, 182, 0.04)",
): string {
  const fontMap: Record<string, string> = {
    original: "'Segoe UI', system-ui, sans-serif",
    sans: "Inter, 'Segoe UI', system-ui, sans-serif",
    rounded: "'Nunito', 'Segoe UI', system-ui, sans-serif",
    condensed: "'Bahnschrift Condensed', 'Arial Narrow', 'Segoe UI', sans-serif",
    serif: "Georgia, 'Times New Roman', serif",
    mono: "Consolas, 'Cascadia Mono', monospace",
  };
  const themeBgMap: Record<string, string> = {
    default: "#05070a",
    amoled: "#000000",
    oled: "#000000",
    midnight: "#070b14",
    graphite: "#101318",
    slate: "#101318",
  };
  const accent = /^#[0-9a-f]{6}$/i.test(d?.accent || "") ? String(d?.accent) : "#2ee0b6";
  const font = fontMap[d?.font || "original"] || fontMap.original;
  const themeBg = themeBgMap[d?.theme || "default"] || themeBgMap.default;

  let radiusPx = Math.max(0, Math.min(24, Math.round(Number(d?.cornerRadius ?? 14))));
  let cardBg = "rgba(255, 255, 255, 0.036)";
  let borderRule = "1px solid rgba(255, 255, 255, 0.085)";
  const surface = d?.surface || "inherit";
  if (surface === "flat") {
    radiusPx = 0;
    cardBg = "#0c0f15";
  } else if (surface === "rounded") {
    radiusPx = 20;
    cardBg = "rgba(255, 255, 255, 0.045)";
    borderRule = "1px solid rgba(255, 255, 255, 0.1)";
  } else if (surface === "content") {
    radiusPx = 14;
    cardBg = "rgba(255, 255, 255, 0.06)";
    borderRule = "1px solid rgba(255, 255, 255, 0.11)";
  } else if (surface === "seamless") {
    radiusPx = 0;
    cardBg = "transparent";
    borderRule = "0";
  }

  if (typeof d?.radius === "number" && Number.isFinite(d.radius)) {
    radiusPx = Math.max(0, Math.min(24, Math.round(d.radius)));
  }

  if (d?.border === "none") borderRule = "0";
  else if (d?.border === "hairline") borderRule = "1px solid rgba(255, 255, 255, 0.16)";
  else if (d?.border === "accent") borderRule = `1px solid ${accent}`;

  const shadowRule = d?.shadow === "soft" ? "0 8px 20px rgba(0, 0, 0, 0.6), inset 0 1px 0 rgba(255, 255, 255, 0.1)" : "none";
  const gapPx = typeof d?.widgetGap === "number" && Number.isFinite(d.widgetGap) ? Math.max(0, Math.min(24, Math.round(d.widgetGap))) : 8;
  const padPx = typeof d?.widgetPadding === "number" && Number.isFinite(d.widgetPadding) ? Math.max(4, Math.min(24, Math.round(d.widgetPadding))) : 10;
  const pp = typeof d?.pagePadding === "number" && Number.isFinite(d.pagePadding) ? Math.max(4, Math.min(32, Math.round(d.pagePadding))) : 10;

  const parts = [
    `--lp-font:${font}`,
    `--lp-theme-bg:${themeBg}`,
    `--lp-accent:${accent}`,
    `--tm-mint:${accent}`,
    `--lp-fs:${fontScale(d?.fontSize)}`,
    `--lp-radius:${radiusPx}px`,
    `--lp-card-bg:${cardBg}`,
    `--lp-border:${borderRule}`,
    `--lp-shadow:${shadowRule}`,
    `--lp-gap:${gapPx}px`,
    `--lp-pad:${padPx}px`,
    `--lp-page-pad:${pp}px ${Math.max(12, pp + 2)}px ${Math.max(22, pp + 10)}px`,
    `--lp-vfx-a:${brushA}`,
    `--lp-vfx-b:${brushB}`,
  ];
  if (typeof d?.fontSize === "number" && Number.isFinite(d.fontSize)) {
    parts.push(`--lp-font-size:${Math.max(10, Math.min(24, Math.round(d.fontSize)))}px`);
  }
  return parts.join("; ");
}

/** Contexto local de fallback histórico e ordenação mantido no app móvel sem destruir DOM. */
interface MobileRenderExtras {
  panelActivePageId?: string;
  panelConnected?: boolean;
  cpuHist: number[];
  gpuHist: number[];
  netHist: number[];
  audioHist: number[];
  weatherPicker: WeatherPickerUiState;
}

/** Constrói objeto unificado de sinais meteorológicos para os renderizadores compartilhados de clima, sol e ar no Mobile.
 * @param state Resposta atual recebida de `GET /api/state` (entrada).
 * @returns Estrutura consolidada pronta para renderização 3D consistente com o Desktop.
 */
function buildMobileWeatherInput(state: HubMobileStateResponse): WeatherWidgetRenderInput {
  const sig = state.liveSignals ?? {};
  const rawMode = String(sig.weatherMode || state.weather?.mode || "auto").toLowerCase();
  return {
    mode: rawMode === "manual" ? "manual" : "auto",
    city: sig.weatherCity || state.weather?.city || "São Paulo",
    region: sig.weatherRegion || "",
    countryCode: sig.weatherCountryCode || "BR",
    temperatureUnit: state.weather?.temperatureUnit || "celsius",
    forecastModel: sig.weatherForecastModel || state.weather?.forecastModel || "auto",
    tempC: sig.weatherTempC ?? null,
    apparentTempC: sig.weatherApparentTempC ?? null,
    highTempC: sig.weatherHighTempC ?? null,
    lowTempC: sig.weatherLowTempC ?? null,
    windKmh: sig.weatherWindKmh ?? 0,
    rainProbPercent: sig.weatherRainProbPercent ?? 0,
    rainProbAvailable: sig.weatherRainProbAvailable,
    humidityPercent: sig.weatherHumidityPercent ?? 0,
    condition: normalizeWeatherKind(sig.weatherCondition),
    label: sig.weatherLabel || "Clima local",
    errorCode: sig.weatherErrorCode ?? null,
    sunriseLabel: sig.weatherSunriseLabel || "",
    sunsetLabel: sig.weatherSunsetLabel || "",
    daylightLabel: sig.weatherDaylightLabel || "",
    uvIndexMax: sig.weatherUvIndexMaxTenths == null ? undefined : sig.weatherUvIndexMaxTenths / 10,
    hourly: Array.isArray(sig.weatherHourly)
      ? sig.weatherHourly.map((h) => ({ ...h, condition: normalizeWeatherKind(h.condition) }))
      : [],
    daily: Array.isArray(sig.weatherDaily)
      ? sig.weatherDaily.map((d) => ({ ...d, condition: normalizeWeatherKind(d.condition) }))
      : [],
  };
}

/** Mantém a animação sincronizada e calcula a apresentação de cartões que desativam a dança.
 * @param state Último estado recebido do host, incluindo preferências gerais do personagem.
 * @param pageId Página exibida no dispositivo, usada nas reações de foco, IA e descanso.
 * @param burstUntil Prazo em milissegundos para a animação de toque.
 */
function mobileCompanionPresentations(state: HubMobileStateResponse, pageId: string, burstUntil: number) {
  const now = Date.now();
  const signals = state.liveSignals ?? {};
  const live = now < burstUntil
    ? { anim: "cast", badge: "Magia ao toque!" }
    : { anim: signals.companionAnim || "idle", badge: signals.companionBadge || "Pronto" };
  if (live.anim !== "dancing") return { live, quiet: live };
  const quiet = resolveLiveCompanionState({
    companion: {
      reactMusic: false,
      reactAi: state.companion?.reactAi !== false,
      reactFocus: state.companion?.reactFocus !== false,
    },
    nightEnabled: state.night?.enabled,
  }, signals, pageId, state.activeRuleIds ?? [], (state.rulesPausedUntilEpoch ?? 0) * 1000 > now, false);
  return { live, quiet };
}

/** Retorna ícone vetorial SVG 16×16 nítido para as teclas Glass de atalhos sem depender de ícones externos. */
function renderShortcutIconSvg(iconKey: string, sizePx = 18): string {
  const paths: Record<string, string> = {
    terminal: `<rect x="2" y="3" width="12" height="10" rx="1.8"/><path d="M4.8 6.5L7 8.3l-2.2 1.8M8.5 10.2H11"/>`,
    folder: `<path d="M2 4.5a1.2 1.2 0 0 1 1.2-1.2h3.1l1.2 1.4h5.3A1.2 1.2 0 0 1 14 5.9v6.2a1.2 1.2 0 0 1-1.2 1.2H3.2A1.2 1.2 0 0 1 2 12.1z"/>`,
    globe: `<circle cx="8" cy="8" r="5.8"/><path d="M2.5 8h11M8 2.2c1.8 2 1.8 9.6 0 11.6M8 2.2c-1.8 2-1.8 9.6 0 11.6"/>`,
    headphones: `<path d="M3 10V8a5 5 0 0 1 10 0v2"/><rect x="2.5" y="9" width="2.5" height="4.2" rx="1"/><rect x="11" y="9" width="2.5" height="4.2" rx="1"/>`,
    note: `<rect x="3" y="2.5" width="10" height="11" rx="1.5"/><path d="M5.5 6h5M5.5 8.5h5M5.5 11h3"/>`,
    cube: `<path d="M8 2 13.5 5v6L8 14l-5.5-3V5z"/><path d="M2.5 5 8 8l5.5-3M8 8v6"/>`,
    settings: `<circle cx="8" cy="8" r="2.2"/><path d="M8 1.8v1.6M8 12.6v1.6M2.8 4.9l1.4.8M11.8 10.3l1.4.8M2.8 11.1l1.4-.8M11.8 5.7l1.4-.8"/>`,
    scissors: `<circle cx="4.5" cy="5" r="2"/><circle cx="4.5" cy="11" r="2"/><path d="M6.2 6.2 13.5 11M6.2 9.8 13.5 5"/>`,
    chart: `<path d="M2.5 12.5h11M4 12.5V8M8 12.5V4.5M12 12.5V6.5"/>`,
    mute: `<path d="M3 6.2v3.6h2.8L9.5 13V3L5.8 6.2z"/><path d="m11.5 6 3 4M14.5 6l-3 4"/>`,
    moon: `<path d="M12.5 10.4A5.2 5.2 0 0 1 6.4 3.5a5.5 5.5 0 1 0 6.1 6.9z"/>`,
    lock: `<rect x="3.5" y="7" width="9" height="6.5" rx="1.4"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/>`,
  };
  const body = paths[iconKey] || `<rect x="3" y="3" width="10" height="10" rx="2.2"/>`;
  return `<svg width="${sizePx}" height="${sizePx}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

/** Âncora local para interpolação contínua de posição da faixa SMTC entre atualizações de rede. */
let mobileMediaAnchor: { key: string; basePos: number; dur: number; playing: boolean; atMs: number } = {
  key: "",
  basePos: 0,
  dur: 0,
  playing: false,
  atMs: 0,
};

/** Sobrescreve manualmente o instante âncora local ao realizar seek pela barra da UI móvel. */
function overrideMobileMediaPosAnchor(title: string, posSec: number, durSec: number, playing: boolean): void {
  mobileMediaAnchor = {
    key: `${title}|${Math.max(0, Math.floor(posSec))}|${playing ? 1 : 0}`,
    basePos: Math.max(0, Math.floor(posSec)),
    dur: Math.max(0, Math.floor(durSec)),
    playing,
    atMs: Date.now(),
  };
}

/** Calcula posição atual interpolada em segundos da mídia Windows para manter a barra e o contador fluidos. */
function resolveMobileMediaPosSec(
  title: string,
  posSec: number | null | undefined,
  durSec: number | null | undefined,
  playing: boolean,
): number {
  const rawPos = Math.max(0, Math.floor(posSec ?? 0));
  const rawDur = Math.max(0, Math.floor(durSec ?? 0));
  const sigKey = `${title}|${rawPos}|${playing ? 1 : 0}`;
  if (mobileMediaAnchor.key !== sigKey) {
    mobileMediaAnchor = { key: sigKey, basePos: rawPos, dur: rawDur, playing, atMs: Date.now() };
    return rawPos;
  }
  if (!playing) return rawPos;
  const elapsed = Math.max(0, Math.floor((Date.now() - mobileMediaAnchor.atMs) / 1000));
  const advanced = rawPos + elapsed;
  return rawDur > 0 ? Math.min(rawDur, advanced) : advanced;
}

/** Formata duração ou posição em `mm:ss` (`hh:mm:ss` quando acima de 1 hora). */
function formatMobileMediaClock(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  return `${m}:${String(rem).padStart(2, "0")}`;
}

/** Resolve a classe CSS externa do container `.tm-widget` idêntica à prévia `780×360` do Desktop. */
function widgetContainerClass(w: MobileWidgetDto, controlsTop = false): string {
  if (w.type === "clock" || w.type === "quotas" || w.type === "codexbar") return "tm-widget is-bare";
  if (w.type === "button" || (w.type === "shortcuts" && w.w >= 8 && w.h >= 4)) return "tm-widget is-bare";
  if (w.type === "stat") return "tm-widget tm-card tm-stat";
  if (w.type === "media") return `tm-widget tm-card tm-media${controlsTop ? " is-controls-top" : ""}`;
  if (w.type === "processes" || w.type === "topprocs") return "tm-widget tm-card tm-procs";
  return "tm-widget tm-card";
}

/** Converte o resumo plano do host nas leituras usadas pelos cartões de áudio.
 * @param sys Resumo do sistema recebido em `/api/state` (entrada).
 * @param localPeaks Picos guardados neste aparelho, usados quando o host não envia o histórico (entrada).
 */
function readHostAudio(sys: NonNullable<HubMobileStateResponse["systemSummary"]>, localPeaks: number[]): PanelAudioReadings {
  return {
    ...sys,
    masterVolumePercent: sys.audioMasterVolume,
    masterMuted: sys.audioMasterMuted,
    masterPeakPercent: sys.audioMasterPeakPercent,
    leftPeakPercent: sys.audioLeftPeakPercent,
    rightPeakPercent: sys.audioRightPeakPercent,
    peakHistory: sys.audioPeakHistory?.length ? sys.audioPeakHistory : localPeaks,
    defaultOutputName: sys.audioOutputName,
    defaultInputName: sys.audioInputName,
  };
}

/** Renderiza o conteúdo interno de um widget `12×6` preservando o wrapper `.tm-widget` em paridade 1:1 com a prévia Desktop.
 * @param w Definição posicionada do widget na página (entrada).
 * @param state Estado mais recente recebido de `/api/state` (entrada).
 * @param phoneBat Leitura opcional real de bateria vinda do Android APK (entrada).
 * @param tick Contador de quadros de animação do Companion `115 ms` (entrada).
 * @param companionBurstUntil Época em ms enquanto dura toque mágico no Companion (entrada).
 * @param extras Séries históricas de fallback e modo de ordenação de processos (entrada).
 * @returns Marcação HTML interna do widget.
 */
function renderMobileWidgetInner(
  w: MobileWidgetDto,
  state: HubMobileStateResponse,
  phoneBat: (PanelPhoneBattery & { present: boolean }) | null,
  tick: number,
  companionBurstUntil: number,
  extras: MobileRenderExtras,
  pageId: string,
): string {
  const markup = renderMobileWidgetMarkup(w, state, phoneBat, tick, companionBurstUntil, extras, pageId);
  // Atalhos têm cor escolhida pelo usuário, então não recebem a cor de destaque.
  const tinted = w.type === "shortcuts" ? markup : applyAccentToMarkup(markup, state.display?.accent);
  return scaleInlineFontSizes(tinted);
}

/** Monta a marcação do widget antes de aplicar cor de destaque e escala de fonte. */
function renderMobileWidgetMarkup(
  w: MobileWidgetDto,
  state: HubMobileStateResponse,
  phoneBat: (PanelPhoneBattery & { present: boolean }) | null,
  tick: number,
  companionBurstUntil: number,
  extras: MobileRenderExtras,
  pageId: string,
): string {
  if (w.type === "stack") {
    return renderSmartStack(w, pageId, escapeHtml, (layer) =>
      `<div class="${widgetContainerClass(layer, Boolean(state.display?.controlsTop))}">${renderMobileWidgetMarkup(layer, state, phoneBat, tick, companionBurstUntil, extras, pageId)}</div>`);
  }
  const panel = renderPanelWidget(w, {
    view: state.panelWidgets?.[pageId]?.[w.id],
    focus: state.liveSignals,
    shortcuts: w.type === "playlists" ? state.shortcuts : undefined,
    enabled: Boolean(extras.panelConnected),
    localEnabled: true,
    pages: state.pages ?? [],
    pageId,
    activePageId: extras.panelActivePageId ?? pageId,
    navigation: "tm",
    escape: escapeHtml,
  });
  if (panel !== null) return panel;
  const sig = state.liveSignals || {};
  const sys = state.systemSummary || {};
  const d = state.display || {};

  const cpuSeries = sys.cpuHistory && sys.cpuHistory.length >= 2 ? sys.cpuHistory : extras.cpuHist;
  const gpuSeries = sys.gpuHistory && sys.gpuHistory.length >= 2 ? sys.gpuHistory : extras.gpuHist;
  const netSeries = sys.netHistoryKbps && sys.netHistoryKbps.length >= 2 ? sys.netHistoryKbps : extras.netHist;

  if (w.type === "clock") {
    return renderDigitalClock(w, {
      ...d,
      hostLabel: sig.hostLabel,
      appVersion: sig.appVersion,
      batteryPercent: sys.batteryPresent ? sys.batteryPercent : null,
      batteryCharging: sys.batteryCharging,
      quotas: sig.aiQuotas,
      quotaMode: state.ai?.quotaDisplay,
      weather: buildMobileWeatherInput(state),
      ritualDone: sig.ritualDone,
      ritualTotal: sig.ritualTotal,
      commitsToday: sig.devCommitsToday,
    }, "tm", escapeHtml);
  }

  // Um host anterior pode omitir os históricos. Nesse caso valem as amostras guardadas neste aparelho.
  const telemetry = renderPanelTelemetry(w, { ...sys, cpuHistory: cpuSeries, gpuHistory: gpuSeries, netHistoryKbps: netSeries }, "tm", escapeHtml);
  if (telemetry !== null) return telemetry;

  const audioCard = renderPanelAudio(w, readHostAudio(sys, extras.audioHist), hasReadings(sys), "tm", escapeHtml);
  if (audioCard !== null) return audioCard;

  const mediaPos = resolveMobileMediaPosSec(sig.musicTitle || "", sig.musicPosSec, sig.musicDurSec, Boolean(sig.musicPlaying));
  const mediaCard = renderPanelMedia(w, sig, mediaPos, "tm", escapeHtml);
  if (mediaCard !== null) return mediaCard;

  const controlCard = renderPanelControl(w, {
    shortcuts: state.shortcuts || [], foregroundApp: sig.foregroundApp,
    displays: sys.displays, displayModes: sys.displayProfiles, powerPlans: sys.powerPlans,
  }, hasReadings(sys), "tm", escapeHtml, renderShortcutIconSvg);
  if (controlCard !== null) return controlCard;

  const statusCard = renderPanelStatus(w, {
    phone: phoneBat?.present ? phoneBat : pushedPhoneBattery(state.webhooks), system: sys, rules: state.rules ?? [],
    activeRuleIds: state.activeRuleIds ?? [], rulesPausedUntilEpoch: state.rulesPausedUntilEpoch,
    steam: sig.steamRuntime as Partial<GadgetsSteamRuntime> | undefined,
  }, hasReadings(sys), "tm", escapeHtml);
  if (statusCard !== null) return statusCard;

  const timeCard = renderPanelTimeWidget(w, sig.weatherCity || state.weather?.city || "", escapeHtml);
  if (timeCard !== null) return timeCard;

  if (w.type === "media") {
    const hasRealMusic = Boolean(sig.musicTitle && sig.musicTitle !== "Nada tocando");
    const playing = Boolean(sig.musicPlaying);
    const showSteamFallback = String(w.options?.showSteamGame ?? "true") !== "false";
    const steamGame = (!hasRealMusic && !playing && showSteamFallback) ? (sig.steamRuntime?.activeGame ?? null) : null;
    if (steamGame) {
      const hasCover = typeof steamGame.coverDataUrl === "string" && steamGame.coverDataUrl.startsWith("data:image/");
      const hrs = steamGame.playtimeMinutes > 0
        ? `${(steamGame.playtimeMinutes / 60).toFixed(1).replace(".", ",")} h totais`
        : "Steam local";
      const hwSub = `GPU ${sys.gpuPercent ?? 0}% · CPU ${sys.cpuPercent ?? 0}%`;
      const muted = Boolean(sys.audioMasterMuted);
      const vol = muted ? 0 : (sys.audioMasterVolume ?? 64);
      return `
        <div class="tm-media-top">
          <div class="tm-art" style="background:#0f242c; border-color:rgba(62,207,142,0.52);">
            ${hasCover
              ? `<img src="${escapeHtml(steamGame.coverDataUrl!)}" alt="" style="width:100%; height:100%; object-fit:cover; display:block;" />`
              : `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#3ecf8e" stroke-width="2"><rect x="3" y="7" width="18" height="10" rx="5"/><path d="M7.5 12h3M9 10.5v3"/></svg>`}
          </div>
          <div style="min-width:0; display:grid; gap:2px;">
            <span style="font-size:10px; letter-spacing:0.12em; text-transform:uppercase; font-weight:700; color:#3ecf8e;">STEAM · ${escapeHtml(steamGame.stateLabel || "JOGANDO AGORA")}</span>
            <div style="font-size:16px; font-weight:700; line-height:1.18; color:#eef2f6; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(steamGame.title)}</div>
            <span style="font-size:11.5px; color:#8a94a3; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(hwSub)}</span>
          </div>
        </div>
        <div>
          <div class="tm-bar"><div class="tm-bar-track"><div class="tm-bar-fill" style="width:100%; background:#3ecf8e;"></div></div></div>
          <div style="display:flex; justify-content:space-between; font-size:10px; color:#8a94a3; margin-top:2px; gap:8px;">
            <span>Sessão ${escapeHtml(formatMobileMediaClock(steamGame.sessionSec || 0))}</span>
            <span>${escapeHtml(hrs)}</span>
          </div>
        </div>
        <div class="tm-media-ctrls">
          <span class="tm-chip" style="border-color:rgba(62,207,142,0.4); color:#3ecf8e;">🎮 Partida ativa</span>
          <div class="tm-vol-row">
            <button type="button" class="tm-m-btn" style="width:28px; height:28px; color:${muted ? "#e84a58" : "#8a94a3"};" data-tm-mediamute="1" aria-label="Silenciar som do PC"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 5 6 9H2v6h4l5 4V5z"/></svg></button>
            <input type="range" class="tm-vol-range" data-tm-volrange="1" min="0" max="100" value="${vol}" aria-label="Volume do PC" />
            <span class="tm-vol-num" style="font-size:11px; color:#8a94a3; width:24px; text-align:right;">${vol}</span>
          </div>
        </div>
      `;
    }
    const isIdle = !playing && !hasRealMusic;
    const pal = resolveMobileAlbumPalette(sig.musicArtworkDataUrl, sig.musicProvider || "", hasRealMusic);
    const artFill = isIdle ? "#1a3030" : pal.fill;
    const artAccent = isIdle ? "#2ee0b6" : pal.accent;
    const hasCover = typeof sig.musicArtworkDataUrl === "string" && sig.musicArtworkDataUrl.startsWith("data:image/");
    const durSec = Math.max(0, Math.floor(sig.musicDurSec ?? 0));
    const curPosSec = hasRealMusic ? resolveMobileMediaPosSec(sig.musicTitle || "", sig.musicPosSec, durSec, playing) : 0;
    const pct = durSec > 0
      ? Math.min(100, Math.round((curPosSec / durSec) * 100))
      : (playing ? 46 : 0);
    const muted = Boolean(sys.audioMasterMuted);
    const vol = muted ? 0 : (sys.audioMasterVolume ?? 64);
    const appName = sig.musicProvider ? sig.musicProvider.replace(/_/g, " ").toUpperCase() : "MÍDIA PC";
    const subTxt = sig.musicArtist || (playing ? "Reproduzindo no PC" : "Em espera no PC");
    const canPrev = sig.musicCanPrev ?? hasRealMusic;
    const canNext = sig.musicCanNext ?? hasRealMusic;
    const canPlay = sig.musicCanPlayPause ?? true;
    const timerLeft = durSec > 0
      ? `${formatMobileMediaClock(curPosSec)} · ${sys.audioOutputName || "Alto-falantes Windows"}`
      : (sys.audioOutputName || "Alto-falantes Windows");
    const timerRight = durSec > 0 ? formatMobileMediaClock(durSec) : `Pico ${sys.audioMasterPeakPercent ?? 0}%`;
    return `
      <div class="tm-media-top">
        <div class="tm-art" style="background:${artFill}; border-color:${hexToRgba(artAccent, isIdle ? 0.22 : 0.48)};">
          ${hasCover
            ? `<img src="${escapeHtml(sig.musicArtworkDataUrl)}" alt="" style="width:100%; height:100%; object-fit:cover; display:block;" />`
            : `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="${escapeHtml(artAccent)}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`}
        </div>
        <div style="min-width:0; display:grid; gap:2px;">
          <span style="font-size:10px; letter-spacing:0.12em; text-transform:uppercase; font-weight:700; color:${escapeHtml(artAccent)};">${escapeHtml(appName)}</span>
          <div style="font-size:16px; font-weight:700; line-height:1.18; color:#eef2f6; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(sig.musicTitle || "Nada tocando")}</div>
          <span style="font-size:11.5px; color:#8a94a3; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(subTxt)}</span>
        </div>
      </div>
      <div>
        <div class="tm-bar" data-tm-mediascrub="1" title="${durSec > 0 ? "Toque para avançar ou voltar na faixa" : ""}">
          <div class="tm-bar-track"><div class="tm-bar-fill" style="width:${pct}%; background:${escapeHtml(artAccent)};"><span class="tm-bar-thumb"></span></div></div>
        </div>
        <div style="display:flex; justify-content:space-between; font-size:10px; color:#8a94a3; margin-top:2px; gap:8px;">
          <span style="min-width:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(timerLeft)}</span>
          <span style="flex-shrink:0; font-variant-numeric:tabular-nums;">${escapeHtml(timerRight)}</span>
        </div>
      </div>
      <div class="tm-media-ctrls">
        <button type="button" class="tm-m-btn${canPrev ? "" : " is-idle-dim"}" data-tm-mediactrl="prev" aria-label="Faixa anterior"><svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor"><path d="M6 6h2v12H6zm3.5 6 8.5 6V6z"/></svg></button>
        <button type="button" class="tm-m-btn is-play${canPlay ? "" : " is-idle-dim"}" data-tm-mediactrl="playpause" aria-label="${playing ? "Pausar" : "Reproduzir"}">
          ${playing
            ? `<svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>`
            : `<svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>`}
        </button>
        <button type="button" class="tm-m-btn${canNext ? "" : " is-idle-dim"}" data-tm-mediactrl="next" aria-label="Próxima faixa"><svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor"><path d="M16 6h2v12h-2zM6 18l8.5-6L6 6z"/></svg></button>
        <div class="tm-vol-row">
          <button type="button" class="tm-m-btn" style="width:28px; height:28px; color:${muted ? "#e84a58" : "#8a94a3"};" data-tm-mediamute="1" aria-label="${muted ? "Reativar som do PC" : "Silenciar som do PC"}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 5 6 9H2v6h4l5 4V5z"/></svg></button>
          <input type="range" class="tm-vol-range" data-tm-volrange="1" min="0" max="100" value="${vol}" aria-label="Volume do PC" />
          <span class="tm-vol-num" style="font-size:11px; color:#8a94a3; width:24px; text-align:right;">${vol}</span>
        </div>
      </div>
    `;
  }

  if (w.type === "quotas" || w.type === "codexbar") {
    return renderAiQuotasWidgetHtml({
      quotas: sig.aiQuotas,
      aiConfig: state.ai,
      options: w.options,
      nowEpoch: Math.floor(Date.now() / 1000),
      widgetType: w.type,
    });
  }

  if (w.type === "weather" || w.type === "forecast") {
    return renderWeatherForecastWidgetInnerHtml(buildMobileWeatherInput(state), {
      prefix: "tm",
      widgetW: w.w,
      widgetH: w.h,
      isForecast: w.type === "forecast",
      forecastMode: w.options?.mode === "daily" ? "daily" : "hourly",
      showFeelsLike: readPanelBool(w.options?.showFeelsLike, true),
      showHighLow: readPanelBool(w.options?.showHighLow, true),
      picker: extras.weatherPicker,
    });
  }

  if (w.type === "volume") {
    const vol = sys.audioMasterVolume ?? 0;
    const muted = Boolean(sys.audioMasterMuted);
    return `
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <span class="tm-stat-lbl" style="color:#2ee0b6;">VOLUME PC</span>
        <strong style="font-size:14px;">${muted ? "MUDO" : `${vol}%`}</strong>
      </div>
      <span class="tm-stat-sub">${escapeHtml(sys.audioOutputName || "Saída padrão")}</span>
      <div class="tm-meter-track"><div class="tm-meter-fill" style="width:${muted ? 0 : (sys.audioMasterPeakPercent ?? 0)}%; background:#40d67e;"></div></div>
      <div style="display:flex; align-items:center; gap:6px; margin-top:4px;">
        <button type="button" class="tm-chip" data-tm-audio-mute="${muted ? "unmute" : "mute"}">${muted ? "Ativar" : "Mudo"}</button>
        <input type="range" class="tm-vol-range" data-tm-volrange="1" min="0" max="100" value="${vol}" aria-label="Volume mestre Windows" />
      </div>
    `;
  }

  if (w.type === "push") {
    const item = (state.webhooks || [])[0];
    return `
      <span class="tm-stat-lbl" style="color:#2ee0b6;">${escapeHtml(item ? `PUSH · ${item.key}` : "WEBHOOK PUSH")}</span>
      <div class="tm-stat-val">${escapeHtml(item ? `${item.valueDisplay}${item.unit}` : "--")}</div>
      <span class="tm-stat-sub">${escapeHtml(item ? (item.sub || item.updatedAt) : "Aguardando POST /api/push")}</span>
    `;
  }

  if (w.type === "inbox") {
    const list = (state.notifications || []).slice(0, 3);
    return `
      <span class="tm-stat-lbl" style="color:#f4a83e;">NOTIFICAÇÕES (${list.length})</span>
      <div style="display:grid; gap:4px;">
        ${list.map((n) => `<div style="font-size:11px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;"><strong>${escapeHtml(n.title)}</strong> · ${escapeHtml(n.text)}</div>`).join("") || `<span class="tm-stat-sub">Sem alertas pendentes.</span>`}
      </div>
    `;
  }

  if (w.type === "sessions") {
    return renderAiSessionsWidgetHtml({
      sessions: sig.aiSessions,
      commitsToday: sig.devCommitsToday ?? 0,
      widgetW: w.w,
      nowEpoch: Math.floor(Date.now() / 1000),
    });
  }

  if (w.type === "github") {
    return renderGithubSummaryWidgetHtml(sig.githubSummary);
  }

  if (w.type === "onair") {
    const onAir = Boolean(sys.micInUse);
    return `
      <span class="tm-stat-lbl" style="color:${onAir ? "#e84a58" : "#2ee0b6"};">NO AR (MICROFONE)</span>
      <div class="tm-stat-val">${onAir ? "ON AIR" : "LIVRE"}</div>
      <span class="tm-stat-sub">${escapeHtml(sys.audioInputName || "Microfone PC")}</span>
    `;
  }

  if (w.type === "companion") {
    const reactMusic = readPanelBool(w.options?.reactMusic, true);
    const { live, quiet } = mobileCompanionPresentations(state, pageId, companionBurstUntil);
    const presentation = reactMusic ? live : quiet;
    const spec = resolveMobileCompanionSprite(state.companion?.characterId || "", state.companion?.outfitId || "", presentation.anim);
    const frm = tick % spec.frames;
    const col = frm % spec.cols;
    const row = Math.floor(frm / spec.cols);
    const rows = Math.max(1, Math.ceil(spec.frames / spec.cols));
    const sz = 58;
    return `
      <span class="tm-stat-lbl" style="color:#2ee0b6; text-align:center;">TOKIBI 1:1</span>
      <button type="button" data-tm-companion="1" aria-label="Interagir com Tokibi" style="border:0; background:transparent; padding:0; cursor:pointer; align-self:center;">
        <span class="tm-comp-sprite" data-tm-comp-music="${reactMusic}" style="width:${sz}px; height:${sz}px; background-image:url('${escapeHtml(spec.url)}'); background-size:${spec.cols * sz}px ${rows * sz}px; background-position:${-(col * sz)}px ${-(row * sz)}px;"></span>
      </button>
      ${readPanelBool(w.options?.showStatus, true) ? `<span class="tm-comp-tag" data-tm-comp-music="${reactMusic}" style="align-self:center;">${escapeHtml(presentation.badge)}</span>` : ""}
    `;
  }

  if (w.type === "quotaring") {
    return renderAiQuotaRingCardHtml({
      quotas: sig.aiQuotas,
      aiConfig: state.ai,
      options: w.options,
      nowEpoch: Math.floor(Date.now() / 1000),
    });
  }

  if (w.type === "calendar") {
    return renderCalendarMonthWidgetInnerHtml(new Date(), w.h <= 3);
  }

  if (w.type === "agenda") {
    return renderAgendaSoonWidgetInnerHtml(w.h <= 2);
  }

  if (w.type === "sun") {
    return renderSunCycleWidgetInnerHtml(buildMobileWeatherInput(state), {
      showDaylight: w.options?.showDaylight !== "false",
      showMoon: w.options?.showMoon !== "false",
    });
  }

  /** Renderiza miniatura de capa Steam para os widgets móveis, com ícone fallback quando sem cache. */
  const renderMobileSteamThumb = (
    coverDataUrl: string | undefined | null,
    wPx: number,
    hPx: number,
    borderColor: string,
  ): string => {
    const ok = typeof coverDataUrl === "string" && coverDataUrl.startsWith("data:image/");
    return `
      <div style="width:${wPx}px; height:${hPx}px; flex:0 0 ${wPx}px; border-radius:6px; overflow:hidden; display:flex; align-items:center; justify-content:center; border:1px solid ${borderColor}; background:radial-gradient(circle at 30% 25%, rgba(56,189,248,0.22), rgba(15,23,42,0.94));">
        ${ok
          ? `<img src="${escapeHtml(coverDataUrl!)}" alt="" style="width:100%; height:100%; object-fit:cover; display:block;" />`
          : `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="rgba(148,163,184,0.85)" stroke-width="1.8" aria-hidden="true"><rect x="3" y="7" width="18" height="10" rx="5"/><path d="M7.5 12h3M9 10.5v3"/></svg>`}
      </div>
    `;
  };

  /** Renderiza barra HUD gamer compacta com telemetria real (GPU/VRAM, CPU/Temp, RAM e Ping). */
  const renderMobileSteamHudHtml = (): string => {
    const gpuPct = sys.gpuPercent ?? 0;
    const cpuPct = sys.cpuPercent ?? 0;
    const ramPct = sys.memoryUsedPercent ?? 0;
    const vramUsedGb = sys.gpuVramUsedMb ? (sys.gpuVramUsedMb / 1024).toFixed(1).replace(".", ",") : "0,0";
    const vramTotGb = sys.gpuVramTotalMb && sys.gpuVramTotalMb > 0 ? `/${(sys.gpuVramTotalMb / 1024).toFixed(0)}G` : "G";
    const cpuTemp = typeof sys.cpuTempC === "number" && sys.cpuTempC > 0 ? `${Math.round(sys.cpuTempC)}°C` : "CPU";
    const ramGb = sys.memoryUsedMb ? `${(sys.memoryUsedMb / 1024).toFixed(0)}G` : "RAM";
    const pingVal = typeof sys.pingMs === "number" && sys.pingMs >= 0 ? `${Math.round(sys.pingMs)} ms` : (sys.pingOk === false ? "Offline" : "Online");
    const pingCol = sys.pingOk === false ? "#f87171" : (typeof sys.pingMs === "number" && sys.pingMs > 85 ? "#fbbf24" : "#3ecf8e");
    const cells: Array<[string, string, number, string]> = [
      [`GPU · ${vramUsedGb}${vramTotGb}`, `${gpuPct}%`, gpuPct, "#3ecf8e"],
      [`CPU · ${cpuTemp}`, `${cpuPct}%`, cpuPct, "#60a5fa"],
      [`RAM · ${ramGb}`, `${ramPct}%`, ramPct, "#a78bfa"],
      ["REDE · PING", pingVal, sys.pingOk === false ? 15 : 85, pingCol],
    ];
    return `
      <div style="display:grid; grid-template-columns:repeat(4, minmax(0, 1fr)); gap:5px;">
        ${cells.map(([lbl, val, pct, col]) => `
          <div style="padding:4px 6px; border-radius:7px; background:rgba(8,12,18,0.64); border:1px solid rgba(255,255,255,0.08); display:grid; gap:3px; min-width:0;">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:4px; min-width:0;">
              <span style="font-size:8px; font-weight:700; letter-spacing:0.04em; color:#94a3b8; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(lbl)}</span>
              <strong style="font-size:10px; color:${col}; font-variant-numeric:tabular-nums; flex-shrink:0;">${escapeHtml(val)}</strong>
            </div>
            <div style="height:2.5px; border-radius:99px; background:rgba(255,255,255,0.08); overflow:hidden;">
              <div style="height:100%; width:${Math.max(6, Math.min(100, pct))}%; background:${col}; border-radius:99px;"></div>
            </div>
          </div>
        `).join("")}
      </div>
    `;
  };

  if (w.type === "steam-library") {
    const rt = sig.steamRuntime;
    const items = rt?.recentGames || [];
    const active = rt?.activeGame ?? null;
    const rawLimit = Number(w.options?.limit || "3");
    const limit = Number.isFinite(rawLimit) ? Math.max(2, Math.min(6, Math.round(rawLimit))) : 3;
    const showCover = w.options?.showCover !== "false";
    const runningRow = items.find((g) => g.runningNow);
    const hero = active ?? (runningRow
      ? {
        appId: runningRow.appId,
        title: runningRow.title,
        coverDataUrl: runningRow.coverDataUrl,
        sessionSec: 0,
        playtimeMinutes: runningRow.playtimeMinutes,
        stateLabel: "Jogando",
      }
      : null);
    const others = hero ? items.filter((g) => g.appId !== hero.appId).slice(0, Math.max(1, limit - 1)) : items.slice(0, limit);
    const hasHeroCover = showCover && Boolean(hero?.coverDataUrl && hero.coverDataUrl.startsWith("data:image/"));
    const heroMatch = hero ? items.find((g) => g.appId === hero.appId) : undefined;
    const heroDiskLbl = heroMatch && heroMatch.sizeOnDiskMb > 0
      ? `${(heroMatch.sizeOnDiskMb / 1024).toFixed(1).replace(".", ",")} GB`
      : "Biblioteca Steam";
    const totalDiskGb = items.reduce((acc, g) => acc + (g.sizeOnDiskMb || 0), 0) / 1024;
    const totalHrs = Math.round(items.reduce((acc, g) => acc + (g.playtimeMinutes || 0), 0) / 60);

    return `
      <div style="display:flex; flex-direction:column; gap:7px; height:100%; min-height:0;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
          <span class="tm-stat-lbl" style="color:${hero ? "#3ecf8e" : "#60a5fa"};">${hero ? "BIBLIOTECA STEAM · AO VIVO" : "BIBLIOTECA STEAM"}</span>
          <span style="font-size:10px; color:#9aa4b2;">${rt?.installedCount || items.length} jogos${totalDiskGb >= 1 ? ` · ${totalDiskGb.toFixed(0)} GB` : ""}${totalHrs > 0 ? ` · ${totalHrs} h` : ""}</span>
        </div>
        ${hero ? `
          <div style="flex:1; min-height:0; display:flex; flex-direction:column; gap:6px;">
            <div style="flex:1; min-height:112px; position:relative; overflow:hidden; display:flex; flex-direction:column; justify-content:space-between; gap:8px; padding:10px 11px; border-radius:11px; border:1px solid rgba(62,207,142,0.54); background:linear-gradient(145deg, rgba(15,48,38,0.95), rgba(10,15,21,0.98)); box-shadow:0 8px 22px rgba(0,0,0,0.34);">
              ${hasHeroCover ? `<img src="${escapeHtml(hero.coverDataUrl!)}" alt="" style="position:absolute; inset:0; width:100%; height:100%; object-fit:cover; opacity:0.25; filter:blur(13px) saturate(1.3) scale(1.18); pointer-events:none;" />` : ""}
              <div style="position:relative; display:flex; align-items:center; justify-content:space-between; gap:8px;">
                <div style="display:flex; align-items:center; gap:6px;">
                  <span style="font-size:9.5px; font-weight:800; letter-spacing:0.06em; color:#3ecf8e;">● JOGANDO AGORA</span>
                  <span style="font-size:9px; padding:1px 6px; border-radius:99px; background:rgba(255,255,255,0.08); color:#cbd5e1;">#${hero.appId}</span>
                </div>
                ${hero.sessionSec > 0 ? `<span class="tm-chip" style="padding:2px 8px; border-color:rgba(62,207,142,0.52); background:rgba(16,46,36,0.82); color:#d1fae5; font-size:10.5px; font-weight:700; font-variant-numeric:tabular-nums;">⏱ ${escapeHtml(formatMobileMediaClock(hero.sessionSec))}</span>` : ""}
              </div>
              <div style="position:relative; flex:1; display:flex; align-items:center; gap:12px; min-width:0;">
                ${showCover ? renderMobileSteamThumb(hero.coverDataUrl, 114, 66, "rgba(62,207,142,0.58)") : ""}
                <div style="position:relative; min-width:0; flex:1; display:grid; gap:4px;">
                  <strong style="font-size:16px; line-height:1.15; color:#ffffff; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden;">${escapeHtml(hero.title)}</strong>
                  <div style="display:flex; flex-wrap:wrap; align-items:center; gap:6px; font-size:10px; color:#cbd5e1;">
                    <span>🏆 <strong style="color:#f8fafc;">${hero.playtimeMinutes > 0 ? `${(hero.playtimeMinutes / 60).toFixed(1).replace(".", ",")} h na Steam` : "Sessão local"}</strong></span>
                    <span style="color:#64748b;">•</span>
                    <span>💾 ${escapeHtml(heroDiskLbl)}</span>
                  </div>
                </div>
              </div>
              <div style="position:relative;">${renderMobileSteamHudHtml()}</div>
            </div>
            ${others.length > 0 ? `
              <div style="flex:0 0 auto; display:grid; grid-template-columns:repeat(${others.length >= 2 ? 2 : 1}, minmax(0, 1fr)); gap:5px;">
                ${others.map((g) => {
                  const hrs = g.playtimeMinutes > 0 ? `${(g.playtimeMinutes / 60).toFixed(1).replace(".", ",")} h` : "Local";
                  const diskLbl = g.sizeOnDiskMb > 0 ? `${(g.sizeOnDiskMb / 1024).toFixed(1).replace(".", ",")} GB` : "Steam";
                  return `
                    <div style="display:flex; align-items:center; justify-content:space-between; gap:7px; padding:5px 8px; border-radius:8px; background:rgba(255,255,255,0.032); border:1px solid rgba(255,255,255,0.07); min-width:0;">
                      <div style="display:flex; align-items:center; gap:7px; min-width:0; flex:1;">
                        ${showCover ? renderMobileSteamThumb(g.coverDataUrl, 38, 22, "rgba(255,255,255,0.14)") : ""}
                        <div style="min-width:0; display:grid; gap:1px;">
                          <span style="font-size:10.5px; font-weight:600; color:#e2e8f0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(g.title)}</span>
                          <span style="font-size:8.5px; color:#8a94a3; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(hrs)} · ${escapeHtml(diskLbl)}</span>
                        </div>
                      </div>
                      <span style="font-size:9px; color:#60a5fa; font-weight:700; flex-shrink:0;">Pronto</span>
                    </div>
                  `;
                }).join("")}
              </div>
            ` : ""}
          </div>
        ` : `
          <div style="flex:1; min-height:0; display:flex; flex-direction:column; gap:5px;">
            ${others.map((g, idx) => {
              const hrs = g.playtimeMinutes > 0 ? `${(g.playtimeMinutes / 60).toFixed(1).replace(".", ",")} h` : "Local";
              const diskLbl = g.sizeOnDiskMb > 0 ? `${(g.sizeOnDiskMb / 1024).toFixed(1).replace(".", ",")} GB` : "Steam";
              const highlightFirst = idx === 0;
              return `
                <div style="flex:1; min-height:30px; display:flex; justify-content:space-between; align-items:center; gap:8px; padding:5px 8px; border-radius:8px; background:${highlightFirst ? "rgba(96,165,250,0.09)" : "rgba(255,255,255,0.035)"}; border:1px solid ${highlightFirst ? "rgba(96,165,250,0.28)" : "rgba(255,255,255,0.07)"};">
                  <div style="display:flex; align-items:center; gap:8px; min-width:0; flex:1;">
                    ${showCover ? renderMobileSteamThumb(g.coverDataUrl, highlightFirst ? 60 : 48, highlightFirst ? 35 : 28, highlightFirst ? "rgba(96,165,250,0.40)" : "rgba(255,255,255,0.12)") : ""}
                    <div style="min-width:0; display:grid; gap:1px;">
                      <span style="font-size:${highlightFirst ? "12px" : "11px"}; font-weight:700; color:#eef2f6; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(g.title)}</span>
                      <span style="font-size:9px; color:#8a94a3; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(diskLbl)}${highlightFirst ? " · Último jogado" : ""}</span>
                    </div>
                  </div>
                  <div style="display:flex; align-items:center; gap:6px; flex-shrink:0; font-size:10px;">
                    <span style="color:#9aa4b2; font-variant-numeric:tabular-nums;">${escapeHtml(hrs)}</span>
                    <span style="color:#60a5fa; font-weight:700;">Pronto</span>
                  </div>
                </div>
              `;
            }).join("") || `<span class="tm-stat-sub">Aguardando leitura da biblioteca local Steam.</span>`}
          </div>
        `}
      </div>
    `;
  }

  if (w.type === "steam") {
    const rt = sig.steamRuntime;
    const recent = rt?.recentGames || [];
    const showOffline = w.options?.offline === "true";
    const showCover = w.options?.showCover !== "false";
    const g0 = recent[0];
    const g1 = recent[1];
    const friends: Array<{ name: string; init: string; bg: string; col: string; status: string; game?: string; cover?: string | null; sub: string; offline?: boolean }> = [
      { name: "Kael", init: "KL", bg: "linear-gradient(135deg,#10b981,#047857)", col: "#3ecf8e", status: "Em partida", game: g0?.title || "Counter-Strike 2", cover: g0?.coverDataUrl, sub: "há 42 min" },
      { name: "Nyx", init: "NX", bg: "linear-gradient(135deg,#38bdf8,#1d4ed8)", col: "#3ecf8e", status: "Co-op ativo", game: g1?.title || "Grand Theft Auto V", cover: g1?.coverDataUrl, sub: "há 18 min" },
      { name: "Dante", init: "DT", bg: "linear-gradient(135deg,#8b5cf6,#6d28d9)", col: "#60a5fa", status: "Online", sub: "Lobby Steam" },
      { name: "Maya", init: "MY", bg: "linear-gradient(135deg,#f59e0b,#b45309)", col: "#fbbf24", status: "Ausente", sub: "há 25 min" },
      { name: "Rafa", init: "RF", bg: "linear-gradient(135deg,#475569,#334155)", col: "#64748b", status: "Offline", sub: "Visto há 3 h", offline: true },
    ].filter((f) => showOffline || !f.offline);

    return `
      <div style="display:flex; flex-direction:column; gap:6px; height:100%; min-height:0;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="tm-stat-lbl" style="color:#60a5fa;">AMIGOS STEAM</span>
          <span style="font-size:10px; color:#3ecf8e; font-weight:700;">● 2 jogando · Web API</span>
        </div>
        <div style="flex:1; min-height:0; display:flex; flex-direction:column; gap:4px;">
          ${friends.slice(0, 4).map((f) => `
            <div style="flex:1; min-height:30px; display:flex; align-items:center; justify-content:space-between; gap:8px; padding:4px 8px; border-radius:8px; background:${f.game ? "rgba(62,207,142,0.08)" : "rgba(255,255,255,0.035)"}; border:1px solid ${f.game ? "rgba(62,207,142,0.28)" : "rgba(255,255,255,0.07)"};">
              <div style="display:flex; align-items:center; gap:8px; min-width:0; flex:1;">
                <div style="position:relative; width:28px; height:28px; flex:0 0 28px; border-radius:7px; background:${f.bg}; border:1.5px solid ${f.col}; display:grid; place-items:center; font-size:10px; font-weight:800; color:#f8fafc;">${escapeHtml(f.init)}</div>
                <div style="min-width:0; display:grid; gap:1px;">
                  <div style="display:flex; align-items:center; gap:5px;">
                    <strong style="font-size:11px; color:#eef2f6;">${escapeHtml(f.name)}</strong>
                    <span style="font-size:9px; color:${f.col}; font-weight:700;">${escapeHtml(f.status)}</span>
                  </div>
                  <span style="font-size:9.5px; color:${f.game ? "#bbf7d0" : "#8a94a3"}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${f.game ? `🎮 ${escapeHtml(f.game)}` : escapeHtml(f.sub)}</span>
                </div>
              </div>
              ${showCover && f.game ? renderMobileSteamThumb(f.cover, 36, 22, "rgba(62,207,142,0.34)") : ""}
            </div>
          `).join("")}
        </div>
      </div>
    `;
  }

  if (w.type === "steam-activity") {
    const rt = sig.steamRuntime;
    const recent = rt?.recentGames || [];
    const g0 = recent[0];
    const g1 = recent[1];
    const events = [
      { actor: "Kael", action: "começou a jogar", target: g0?.title || "Counter-Strike 2", ago: "agora", col: "#3ecf8e", cover: g0?.coverDataUrl },
      { actor: "Dante", action: "ficou online na", target: "Steam", ago: "há 6 min", col: "#60a5fa" },
      { actor: "Nyx", action: "entrou em", target: g1?.title || "Grand Theft Auto V", ago: "há 18 min", col: "#3ecf8e", cover: g1?.coverDataUrl },
      { actor: "Maya", action: "ficou", target: "Ausente", ago: "há 41 min", col: "#fbbf24" },
    ];
    return `
      <div style="display:flex; flex-direction:column; gap:6px; height:100%; min-height:0;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="tm-stat-lbl" style="color:#60a5fa;">ATIVIDADE STEAM</span>
          <span style="font-size:10px; color:#9aa4b2;">4 alertas · Web API</span>
        </div>
        <div style="flex:1; min-height:0; display:flex; flex-direction:column; gap:4px;">
          ${events.map((ev, i) => `
            <div style="flex:1; min-height:28px; display:flex; align-items:center; justify-content:space-between; gap:8px; padding:4px 8px; border-radius:8px; background:${i === 0 ? "rgba(62,207,142,0.07)" : "rgba(255,255,255,0.035)"}; border:1px solid ${i === 0 ? "rgba(62,207,142,0.24)" : "rgba(255,255,255,0.07)"}; border-left:3px solid ${ev.col};">
              <div style="min-width:0; flex:1; font-size:10.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                <strong style="color:#ffffff;">${escapeHtml(ev.actor)}</strong>
                <span style="color:#94a3b8;"> ${escapeHtml(ev.action)} </span>
                <strong style="color:${ev.col};">${escapeHtml(ev.target)}</strong>
              </div>
              <span style="font-size:9.5px; color:${i === 0 ? "#3ecf8e" : "#8a94a3"}; flex-shrink:0;">${escapeHtml(ev.ago)}</span>
            </div>
          `).join("")}
        </div>
      </div>
    `;
  }

  if (w.type === "air") {
    return renderAirConditionsWidgetInnerHtml(buildMobileWeatherInput(state), {
      showHumidity: w.options?.showHumidity !== "false",
    });
  }

  return `
    <span class="tm-stat-lbl" style="color:#2ee0b6;">${escapeHtml((w.title || w.type).toUpperCase())}</span>
    <span class="tm-stat-sub">${escapeHtml(w.sub || `${w.w}×${w.h}`)}</span>
    <div class="tm-stat-spark">${buildSparkSvg([{ color: "#2ee0b6", points: [0.18, 0.30, 0.22, 0.36, 0.25, 0.40, 0.24, 0.32] }])}</div>
  `;
}

/** Constrói elemento `.tm-widget` completo envolvendo o conteúdo interno com `grid-column`/`grid-row`. */
function renderMobileWidget(
  w: MobileWidgetDto,
  state: HubMobileStateResponse,
  phoneBat: (PanelPhoneBattery & { present: boolean }) | null,
  tick: number,
  companionBurstUntil: number,
  extras: MobileRenderExtras,
  pageId: string,
): string {
  const span = `grid-column:${w.col + 1} / span ${w.w}; grid-row:${w.row + 1} / span ${w.h};`;
  const inner = renderMobileWidgetInner(w, state, phoneBat, tick, companionBurstUntil, extras, pageId);
  return `<div class="${widgetContainerClass(w, Boolean(state.display?.controlsTop))}" data-tm-wid="${escapeHtml(w.id)}" style="${span}">${inner}</div>`;
}

/** Valida que o caminho de destino pertence exclusivamente às rotas fechadas da API do Tokibi Hub.
 * @param pathAndQuery Caminho e query opcional enviados pelo app móvel (entrada).
 * @returns Caminho normalizado iniciado em `/api` ou string vazia se inválido.
 */
function sanitizeMobileApiPath(pathAndQuery: string): string {
  const clean = String(pathAndQuery || "").trim();
  const basePath = clean.split("?")[0] || "";
  if (
    basePath === "/api" ||
    basePath === "/api/health" ||
    basePath === "/api/state" ||
    basePath === "/api/stream" ||
    basePath === "/api/values" ||
    basePath === "/api/pair" ||
    basePath === "/api/push" ||
    basePath.startsWith("/api/push/") ||
    basePath === "/api/notify" ||
    basePath.startsWith("/api/goto/") ||
    basePath.startsWith("/api/shortcut/") ||
    basePath.startsWith("/api/media/") ||
    basePath === "/api/volume" ||
    basePath === "/api/audio" ||
    basePath === "/api/display/brightness" ||
    basePath === "/api/power/plan" ||
    basePath === "/api/deck" ||
    basePath === "/api/panel/widget" ||
    basePath === "/api/companion/interact" ||
    basePath === "/api/rules/pause" ||
    basePath === "/api/touch" ||
    basePath === "/api/hold" ||
    basePath === "/api/weather/refresh" ||
    basePath === "/api/weather/search" ||
    basePath === "/api/weather/select" ||
    basePath === "/api/ai/refresh" ||
    basePath === "/api/refresh" ||
    basePath === "/api/reload"
  ) {
    return clean;
  }
  return "";
}

/** Executa requisição HTTP/HTTPS ao Tokibi PC usando ponte nativa Android no `.apk` ou `fetch` na PWA.
 * @param baseUrl URL base validada (`http://127.0.0.1:<p>` ou `https://<LAN>:<p>`, entrada).
 * @param pathAndQuery Caminho fechado da API (entrada).
 * @param method Verbo HTTP (`GET`, `POST`, `PUT`, `DELETE`, entrada).
 * @param bearerToken Token opcional do Cofre Windows para LAN HTTPS (entrada).
 * @param bodyJson Corpo JSON ou texto opcional em requisições de escrita (entrada).
 * @returns Estrutura uniforme `{ ok, status, bodyText, errorCode, peerFingerprint }`.
 */
async function performHostRequest(
  baseUrl: string,
  pathAndQuery: string,
  method: "GET" | "POST" | "PUT" | "DELETE",
  bearerToken: string,
  bodyJson = "",
): Promise<NativeHttpResponseDto> {
  const safePath = sanitizeMobileApiPath(pathAndQuery);
  if (!safePath) {
    return { ok: false, status: 403, errorCode: "forbidden_api_route" };
  }
  const fullUrl = `${baseUrl}${safePath}`;
  const bridge = window.TokibiAndroidBridge;
  if (bridge && typeof bridge.nativeRequestAsync === "function") {
    const activeBridge = bridge;
    const timeoutMs = safePath.includes("sinceRev=") ? 9_000 : 6_500;
    return await new Promise<NativeHttpResponseDto>((resolve) => {
      nativeReqCounter += 1;
      const reqId = `req_${Date.now()}_${nativeReqCounter}`;
      const timerId = window.setTimeout(() => {
        if (pendingNativeRequests.delete(reqId)) {
          resolve({ ok: false, status: 0, errorCode: "network_timeout" });
        }
      }, timeoutMs);
      pendingNativeRequests.set(reqId, (res) => {
        window.clearTimeout(timerId);
        resolve(res);
      });
      try {
        activeBridge.nativeRequestAsync?.(reqId, method, fullUrl, bodyJson);
      } catch {
        window.clearTimeout(timerId);
        pendingNativeRequests.delete(reqId);
        resolve({ ok: false, status: 0, errorCode: "native_bridge_error" });
      }
    });
  }

  const headers: Record<string, string> = {};
  const isLoopbackHttp = fullUrl.startsWith("http://127.0.0.1") || fullUrl.startsWith("http://localhost");
  if (bearerToken && !isLoopbackHttp) {
    headers.Authorization = `Bearer ${bearerToken}`;
  }
  if ((method === "POST" || method === "PUT") && bodyJson) {
    headers["Content-Type"] = "application/json";
  }
  try {
    const resp = await fetch(fullUrl, {
      method,
      headers,
      body: method === "POST" || method === "PUT" ? bodyJson : undefined,
      cache: "no-store",
    });
    const bodyText = await resp.text().catch(() => "");
    return {
      ok: resp.ok,
      status: resp.status,
      bodyText,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      errorCode: baseUrl.startsWith("http://127.0.0.1") || baseUrl.startsWith("http://localhost")
        ? "usb_no_tunnel"
        : "network_unreachable",
    };
  }
}

/** Traduz código de falha de conexão/TLS para instrução prática exibida dentro da tela de pareamento.
 * @param code Código estável retornado pela bridge Kotlin ou `fetch` (entrada).
 * @param baseUrl Endereço alvo configurado pelo usuário (entrada).
 * @returns Mensagem objetiva em PT-BR orientando USB ADB, Wi-Fi LAN, token Bearer ou SHA-256 TLS.
 */
function describeMobileConnectionError(code: string, baseUrl: string): string {
  if (code === "usb_no_tunnel") {
    return "Túnel USB ADB inativo em 127.0.0.1: no PC, abra Gadgets › Geral › Dispositivos, ative 'Depuração USB' no celular e clique em Conectar Android via USB.";
  }
  if (code === "tls_untrusted_prompt") {
    return "Certificado HTTPS do PC encontrado e aguardando sua confirmação SHA-256 abaixo para ativar a conexão Wi-Fi segura.";
  }
  if (code === "tls_pin_mismatch") {
    return "O certificado TLS do PC mudou (ex.: nova chave ou novo adaptador). Confira o SHA-256 em Webhooks e confirme abaixo.";
  }
  if (code === "network_timeout") {
    return `Tempo esgotado tentando alcançar ${baseUrl}. Confira cabo USB ou se PC e celular estão na mesma rede Wi-Fi.`;
  }
  if (code === "unauthorized" || code === "401") {
    return "Chave Bearer necessária (ou incorreta). Copie a chave em Webhooks › Cofre no PC e cole abaixo.";
  }
  if (code === "rate_limited" || code === "429") {
    return "Muitas tentativas sem chave válida (HTTP 429). Aguarde 1 minuto ou confira a chave antes de tentar novamente.";
  }
  if (code === "tls_handshake_failed") {
    return "Falha no handshake TLS com o PC. Confirme se 'Habilitar HTTPS LAN' está ligado na aba Webhooks.";
  }
  return `PC inacessível em ${baseUrl} · verifique USB ADB (Parear USB) ou Wi-Fi (mesma rede).`;
}

/** Formata hex SHA-256 contínuo em bytes separados por dois-pontos (`AA:BB:...`) quando válido. */
function formatSha256FromQuery(raw: string): string {
  const clean = raw.replace(/[^0-9a-fA-F]/g, "").toUpperCase();
  if (clean.length !== 64) return "";
  const parts: string[] = [];
  for (let i = 0; i < 64; i += 2) {
    parts.push(clean.slice(i, i + 2));
  }
  return parts.join(":");
}

/** Extrai `{ hostUrl, pairCode, tlsFingerprint }` caso o texto colado seja um deep link/URL de QR Code Tokibi. */
function parseQrPairingInput(raw: string): { hostUrl: string; pairCode: string; tlsFingerprint: string } | null {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const pairCode = (parsed.searchParams.get("pair") || "").trim();
    const fpHex = parsed.searchParams.get("fp") || "";
    const tlsFingerprint = formatSha256FromQuery(fpHex);
    if (parsed.protocol === "tokibi:" && parsed.hostname === "pair") {
      const hostUrl = normalizeHostBaseUrl(parsed.searchParams.get("host") || "");
      return hostUrl ? { hostUrl, pairCode, tlsFingerprint } : null;
    }
    if ((parsed.protocol === "https:" || parsed.protocol === "http:") && pairCode) {
      const hostUrl = normalizeHostBaseUrl(trimmed);
      return hostUrl ? { hostUrl, pairCode, tlsFingerprint } : null;
    }
  } catch {
    return null;
  }
  return null;
}

/** Aviso quando o PC recusa um comando de energia sem a permissão marcada. */
const POWER_BLOCKED_TOAST = "Bloqueado: ative os controles de energia no Painel do PC";

/** Inicializa o aplicativo móvel Tokibi (PWA + WebView do `.apk` Android) sincronizado com `/api/state`. */
function bootstrapTokibiMobile(): void {
  const rootEl = document.querySelector<HTMLElement>("#tokibi-mobile-app");
  if (!rootEl) return;
  const root: HTMLElement = rootEl;

  let prefs = loadConnectionPrefs();
  let state: HubMobileStateResponse = {};
  try {
    const cached = window.localStorage.getItem(STORAGE_KEY_CACHE);
    if (cached) state = JSON.parse(cached) as HubMobileStateResponse;
  } catch {
    // Cache inválido ignorado com segurança.
  }

  const params = new URLSearchParams(window.location.search);
  let activePageId = params.get("page") || state.activePageId || "home";
  const initialPairCode = (params.get("pair") || "").trim();
  const initialPairFp = formatSha256FromQuery(params.get("fp") || "");
  if (initialPairFp) {
    prefs = { ...prefs, tlsFingerprint: initialPairFp };
    saveConnectionPrefs(prefs);
  }

  let connected = false;
  let needsAuth = false;
  let rateLimitedUntil = 0;
  let pendingTlsFp = "";
  let pendingTlsErr = "";
  let lastErr = "";
  let rttMs = 0;
  let overviewOpen = false;
  let pairingOpen = false;
  let renderedPairOpen = false;
  let toastText = "";
  let companionBurstUntil = 0;
  let tick = 0;
  let shownPagesRef: MobilePageDto[] = [];
  let activeIdxRef = 0;
  let lastLocalGotoAt = 0;
  let renderedStructureSig = "";
  let renderedOverviewSig = "";
  let currentStateRevision = 0;
  let lastServerActivePageId = state.activePageId || "";
  /** Toques, contagem de troca e bloqueio de página; criado junto com a camada de brilho. */
  let pagingControls: ReturnType<typeof createPagingControls> | null = null;
  let lastAppliedToastSeq = -1;
  let lastSparkSampleAt = 0;
  let volumeDraggingUntil = 0;
  let panelActionPending = false;
  let panelClockOffsetMs = 0;
  let activeSse: EventSource | null = null;
  let activeSseUrl = "";
  let syncGen = 0;
  let phoneBattery: (PanelPhoneBattery & { present: boolean }) | null = null;
  const extras: MobileRenderExtras = {
    cpuHist: [],
    gpuHist: [],
    netHist: [],
    audioHist: [],
    weatherPicker: makeInitialWeatherPickerState(),
  };

  root.innerHTML = `
    <div class="tm-stage" id="tm-stage">
      <div id="tm-stage-slot" style="width:100%; height:100%;"></div>
      <div id="tm-pair-slot"></div>
    </div>
  `;
  const stageSlotEl = root.querySelector<HTMLElement>("#tm-stage-slot");
  const pairSlotEl = root.querySelector<HTMLElement>("#tm-pair-slot");
  if (!stageSlotEl || !pairSlotEl) return;
  const stageSlot: HTMLElement = stageSlotEl;
  const pairSlot: HTMLElement = pairSlotEl;

  if (window.TokibiAndroidBridge) {
    try {
      window.TokibiAndroidBridge.setKeepScreenOn(prefs.keepScreenOn);
    } catch {
      // Opcional em versões iniciais do wrapper.
    }
  } else if ("serviceWorker" in navigator && window.location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("./sw.js").catch(() => { });
  }

  let touchStartX = 0;
  let touchStartY = 0;
  let touchStartTime = 0;
  let dragAxis: "" | "x" | "y" = "";
  let swipeSuppressed = false;

  stageSlot.addEventListener("touchstart", (ev) => {
    dragAxis = "";
    const target = ev.target as HTMLElement | null;
    swipeSuppressed = Boolean(target?.closest("input[type='range'], input[type='search'], .tk-wx-popover, .tm-bar, [data-pw-ptt], .tk-aud-list, .tk-keys, .tm-scroll-list, .tm-lyrics-box, .tk-pw"));
    if (overviewOpen || pairingOpen || swipeSuppressed) return;
    touchStartX = ev.touches[0]?.clientX ?? 0;
    touchStartY = ev.touches[0]?.clientY ?? 0;
    touchStartTime = performance.now();
  }, { passive: true });

  stageSlot.addEventListener("touchmove", (ev) => {
    if (overviewOpen || pairingOpen || swipeSuppressed || shownPagesRef.length < 2) return;
    const x = ev.touches[0]?.clientX ?? touchStartX;
    const y = ev.touches[0]?.clientY ?? touchStartY;
    const dx = x - touchStartX;
    const dy = y - touchStartY;
    if (!dragAxis) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      dragAxis = Math.abs(dx) > Math.abs(dy) * 1.15 ? "x" : "y";
    }
    if (dragAxis !== "x") return;
    const pager = stageSlot.querySelector<HTMLElement>("#tm-pager");
    if (!pager) return;
    pager.classList.add("is-dragging");
    // Aplica resistência elástica ao tentar arrastar além da primeira ou última página.
    let effDx = dx;
    if ((activeIdxRef === 0 && dx > 0) || (activeIdxRef === shownPagesRef.length - 1 && dx < 0)) {
      effDx = dx * 0.28;
    }
    pager.style.transform = `translate3d(calc(${-activeIdxRef * 100}% + ${effDx.toFixed(1)}px), 0, 0)`;
  }, { passive: true });

  const finishSwipe = (endX: number) => {
    const wasHorizontal = dragAxis === "x";
    dragAxis = "";
    const wasSuppressed = swipeSuppressed;
    swipeSuppressed = false;
    const pager = stageSlot.querySelector<HTMLElement>("#tm-pager");
    pager?.classList.remove("is-dragging");
    if (wasSuppressed || !wasHorizontal || overviewOpen || pairingOpen || shownPagesRef.length < 2) {
      if (pager) pager.style.transform = `translate3d(${-activeIdxRef * 100}%, 0, 0)`;
      return;
    }
    const dx = endX - touchStartX;
    const dt = Math.max(16, performance.now() - touchStartTime);
    const velocityPxPerMs = Math.abs(dx) / dt;
    const width = stageSlot.clientWidth || 720;
    const threshold = Math.min(84, width * 0.16);
    if (Math.abs(dx) >= threshold || (Math.abs(dx) >= 24 && velocityPxPerMs >= 0.35)) {
      if (dx < 0 && activeIdxRef < shownPagesRef.length - 1) {
        void gotoPage(shownPagesRef[activeIdxRef + 1].id);
        return;
      }
      if (dx > 0 && activeIdxRef > 0) {
        void gotoPage(shownPagesRef[activeIdxRef - 1].id);
        return;
      }
    }
    if (pager) pager.style.transform = `translate3d(${-activeIdxRef * 100}%, 0, 0)`;
  };

  stageSlot.addEventListener("touchend", (ev) => {
    finishSwipe(ev.changedTouches[0]?.clientX ?? touchStartX);
  }, { passive: true });
  stageSlot.addEventListener("touchcancel", (ev) => {
    finishSwipe(ev.changedTouches[0]?.clientX ?? touchStartX);
  }, { passive: true });

  /** Envia o comando de um cartão de mídia e adianta a posição exibida até a próxima leitura do PC. */
  const runMediaAction = ({ command, positionSec }: PanelDeckAction): void => {
    const live = state.liveSignals;
    if (live && positionSec !== undefined) {
      live.musicPosSec = positionSec;
      overrideMobileMediaPosAnchor(live.musicTitle || "", positionSec, live.musicDurSec ?? 0, Boolean(live.musicPlaying));
      renderStage();
    }
    void triggerDeckCommand(command);
  };

  // Segurar uma tecla no Android abriria o menu de seleção do WebView.
  stageSlot.addEventListener("contextmenu", (ev) => {
    if ((ev.target as HTMLElement | null)?.closest("[data-pw-key], [data-pw-ptt]")) ev.preventDefault();
  });

  stageSlot.addEventListener("pointerdown", (ev) => {
    startShortcutHold(ev, (id) => void triggerShortcut(id));
    startPushToTalk(ev.target, (action, renewal) => void triggerAudioControl(action.command, action.toast, renewal));
  });

  stageSlot.addEventListener("input", (ev) => {
    const target = ev.target as HTMLElement | null;
    if (target instanceof HTMLInputElement && target.id === "tm-wx-city-input") {
      extras.weatherPicker.query = target.value;
      return;
    }
    const rng = target?.closest<HTMLInputElement>("input[type='range']");
    if (!rng) return;
    volumeDraggingUntil = Date.now() + 900;
    if (rng.dataset.tmVolrange) {
      const row = rng.closest(".tm-vol-row");
      const numEl = row?.querySelector<HTMLElement>(".tm-vol-num");
      if (numEl) numEl.textContent = rng.value;
    }
  });

  stageSlot.addEventListener("submit", (ev) => {
    const form = (ev.target as HTMLElement | null)?.closest<HTMLFormElement>("[data-tm-wx-form]");
    if (!form) return;
    ev.preventDefault();
    const inp = form.querySelector<HTMLInputElement>("#tm-wx-city-input");
    void triggerWeatherSearch(inp?.value ?? extras.weatherPicker.query);
  });

  stageSlot.addEventListener("change", (ev) => {
    const rng = (ev.target as HTMLElement | null)?.closest<HTMLInputElement>("input[type='range']");
    if (!rng) return;
    volumeDraggingUntil = Date.now() + 300;
    const lvl = Math.max(0, Math.min(100, Number(rng.value) || 0));
    if (rng.dataset.tmVolrange) {
      void triggerVolumeControl({ level: lvl });
      return;
    }
    const mediaAction = readPanelDeckAction(rng, "change");
    if (mediaAction) {
      runMediaAction(mediaAction);
      return;
    }
    const audioAction = readPanelAudioAction(rng, "change");
    if (audioAction) {
      void triggerAudioControl(audioAction.command, audioAction.toast);
      return;
    }
    if (rng.dataset.pwBrightness) {
      void triggerDisplayBrightness(rng.dataset.pwBrightness, lvl);
      return;
    }
  });

  // Delegação única no palco garante zero perda de clique durante atualizações sem recriação de DOM.
  stageSlot.addEventListener("click", (ev) => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;
    const stackButton = target.closest<HTMLButtonElement>(".tm-page.is-active-page button[data-pw-stack-move]");
    if (stackButton) {
      if (moveSmartStack(stackButton)) renderStage();
      return;
    }
    const localButton = target.closest<HTMLButtonElement>(".tm-page.is-active-page button[data-pw-local]");
    if (localButton) {
      triggerLocalPanelWidget(localButton);
      return;
    }
    const panelButton = target.closest<HTMLButtonElement>("button[data-pw-action]");
    if (panelButton) {
      void triggerPanelWidget(panelButton);
      return;
    }
    const goBtn = target.closest<HTMLElement>("[data-tm-go]");
    if (goBtn?.dataset.tmGo) {
      void gotoPage(goBtn.dataset.tmGo);
      return;
    }
    if (target.closest("[data-pw-key]")) {
      const shortcutId = clickedShortcut(target);
      if (shortcutId) void triggerShortcut(shortcutId);
      return;
    }
    const sortBtn = target.closest<HTMLElement>("[data-pw-procsort]");
    if (sortBtn) {
      applyProcessSort(sortBtn);
      renderStage();
      return;
    }
    if (target.closest("[data-tm-wx-refresh]")) {
      void triggerWeatherRefresh();
      return;
    }
    if (target.closest("[data-tm-wx-picker]")) {
      extras.weatherPicker.open = true;
      extras.weatherPicker.error = "";
      if (!extras.weatherPicker.query) {
        extras.weatherPicker.query = state.liveSignals?.weatherCity || state.weather?.city || "";
      }
      renderStage();
      stageSlot.querySelector<HTMLInputElement>("#tm-wx-city-input")?.focus();
      return;
    }
    if (target.closest("[data-tm-wx-close]")) {
      extras.weatherPicker.open = false;
      extras.weatherPicker.error = "";
      renderStage();
      return;
    }
    if (target.closest("[data-tm-wx-auto]")) {
      void triggerWeatherSelect("auto", null);
      return;
    }
    const wxPickBtn = target.closest<HTMLElement>("[data-tm-wx-pick]");
    if (wxPickBtn?.dataset.tmWxPick) {
      const cand = extras.weatherPicker.candidates[Number(wxPickBtn.dataset.tmWxPick)];
      if (cand) void triggerWeatherSelect("manual", cand);
      return;
    }
    if (target.closest("[data-tm-companion]")) {
      void triggerCompanionInteract();
      return;
    }
    const mediaBtn = target.closest<HTMLElement>("[data-tm-mediactrl]");
    if (mediaBtn?.dataset.tmMediactrl) {
      void triggerMediaControl(mediaBtn.dataset.tmMediactrl);
      return;
    }
    const mediaAction = readPanelDeckAction(target, "click");
    if (mediaAction) {
      runMediaAction(mediaAction);
      return;
    }
    if (target.closest("[data-tm-mediamute]")) {
      void triggerVolumeControl({ op: "toggle" });
      return;
    }
    const muteBtn = target.closest<HTMLElement>("[data-tm-audio-mute]");
    if (muteBtn?.dataset.tmAudioMute) {
      const muted = muteBtn.dataset.tmAudioMute === "mute";
      void triggerAudioControl({ kind: "master_mute", muted }, muted ? "Saída silenciada" : "Saída ativa");
      return;
    }
    const audioAction = readPanelAudioAction(target, "click");
    if (audioAction) {
      void triggerAudioControl(audioAction.command, audioAction.toast);
      return;
    }
    const powerBtn = target.closest<HTMLElement>("[data-pw-power]");
    if (powerBtn?.dataset.pwPower) {
      void triggerPowerPlan(powerBtn.dataset.pwPower);
      return;
    }
    const scrubEl = target.closest<HTMLElement>("[data-tm-mediascrub]");
    if (scrubEl) {
      const dur = Math.max(0, Math.floor(state.liveSignals?.musicDurSec ?? 0));
      if (dur > 0) {
        const rect = scrubEl.getBoundingClientRect();
        const ratio = rect.width > 0 ? Math.max(0, Math.min(1, ((ev as MouseEvent).clientX - rect.left) / rect.width)) : 0;
        const positionSec = Math.round(ratio * dur);
        overrideMobileMediaPosAnchor(state.liveSignals?.musicTitle || "", positionSec, dur, Boolean(state.liveSignals?.musicPlaying));
        renderStage();
        void triggerMediaControl("seek", { positionSec });
      }
      return;
    }
    if (target.closest("#tm-ov-pause-btn, [data-pw-rules-pause]")) {
      void toggleRulesPause();
      return;
    }
    if (target.closest("#tm-ov-cfg-btn")) {
      overviewOpen = false;
      syncOverviewSlot();
      pairingOpen = true;
      renderPairModal(true);
      return;
    }
    if (target.closest("#tm-btn-overview") || target.closest("#tm-btn-ov-top")) {
      overviewOpen = !overviewOpen;
      syncOverviewSlot();
      return;
    }
    if (target.closest("#tm-btn-ov-close") || (overviewOpen && target.id === "tm-overview")) {
      overviewOpen = false;
      syncOverviewSlot();
      return;
    }
    if (target.closest("#tm-btn-pair") || target.closest("#tm-btn-open-cfg")) {
      pairingOpen = true;
      renderPairModal(true);
    }
  });

  /** Exibe aviso curto temporário no topo da tela OLED sem recriar campos de formulário em edição. */
  const showToast = (msg: string) => {
    toastText = msg;
    const toastEl = stageSlot.querySelector<HTMLElement>("#tm-toast-bar");
    if (toastEl) {
      toastEl.textContent = msg;
      toastEl.hidden = !msg;
    } else if (!pairingOpen) {
      renderStage();
    }
    window.setTimeout(() => {
      if (toastText === msg) {
        toastText = "";
        const curEl = stageSlot.querySelector<HTMLElement>("#tm-toast-bar");
        if (curEl) {
          curEl.textContent = "";
          curEl.hidden = true;
        }
      }
    }, 2200);
  };

  /** Atualiza apenas a caixa de diagnóstico dentro do modal aberto sem destruir `<input>` nem fechar o teclado Android. */
  const updatePairDiagInPlace = () => {
    const wrap = pairSlot.querySelector<HTMLElement>("#tm-pair-diag-wrap");
    if (!wrap) return;
    if (connected) {
      wrap.innerHTML = `<div class="tm-pair-diag is-ok">Conectado em <code>${escapeHtml(prefs.hostUrl)}</code> (${rttMs} ms).</div>`;
      return;
    }
    if (!lastErr) {
      wrap.innerHTML = "";
      return;
    }
    wrap.innerHTML = `
      <div class="tm-pair-diag ${pendingTlsFp ? "is-warn" : ""}">
        <span>${escapeHtml(lastErr)}</span>
        ${pendingTlsFp ? `
          <code style="word-break:break-all; font-size:11px;">SHA-256: ${escapeHtml(pendingTlsFp)}</code>
          <button type="button" class="tm-btn is-mint" id="tm-btn-trust-fp">Confiar nesse certificado &amp; Conectar</button>
        ` : ""}
      </div>
    `;
    wrap.querySelector("#tm-btn-trust-fp")?.addEventListener("click", () => {
      if (!pendingTlsFp) return;
      const fpInp = pairSlot.querySelector<HTMLInputElement>("#tm-inp-fp");
      if (fpInp) fpInp.value = pendingTlsFp;
      commitPairAndReconnect(undefined, pendingTlsFp);
    });
  };

  /** Executa troca automática do ticket efêmero QR (`?pair=...`) por `sessionToken` via `POST /api/pair`. */
  const exchangeQrPairCode = async (targetBase: string, pairCode: string, explicitFp = ""): Promise<boolean> => {
    if (!targetBase || !pairCode) return false;
    const nextPrefs: MobileConnectionPrefs = {
      ...prefs,
      hostUrl: targetBase,
      tlsFingerprint: explicitFp || prefs.tlsFingerprint,
    };
    prefs = nextPrefs;
    saveConnectionPrefs(prefs);
    const res = await performHostRequest(
      targetBase,
      "/api/pair",
      "POST",
      "",
      JSON.stringify({ code: pairCode }),
    );
    if (!res.ok) {
      if (res.errorCode === "tls_untrusted_prompt" || res.errorCode === "tls_pin_mismatch") {
        pendingTlsErr = res.errorCode;
        pendingTlsFp = res.peerFingerprint || "";
      }
      lastErr = res.errorCode
        ? describeMobileConnectionError(res.errorCode, targetBase)
        : "QR expirado ou inválido (gere um novo QR Login Direto em Webhooks no PC).";
      pairingOpen = true;
      render();
      return false;
    }
    try {
      const parsed = JSON.parse(res.bodyText || "{}") as { ok?: boolean; sessionToken?: string };
      if (parsed.ok && parsed.sessionToken) {
        prefs = { ...prefs, bearerToken: parsed.sessionToken };
        saveConnectionPrefs(prefs);
        needsAuth = false;
        rateLimitedUntil = 0;
        pendingTlsErr = "";
        pendingTlsFp = "";
        lastErr = "";
        pairingOpen = false;
        if (!window.TokibiAndroidBridge && window.history?.replaceState) {
          const cleanUrl = window.location.pathname + (activePageId ? `?page=${encodeURIComponent(activePageId)}` : "");
          window.history.replaceState(null, "", cleanUrl);
        }
        render();
        showToast("Conectado pelo QR Code!");
        restartRealtimeSync();
        if (connected) void syncNativeBatteryIfEnabled();
        return true;
      }
    } catch {
      // Segue para erro abaixo.
    }
    lastErr = "Resposta inválida ao autenticar pelo QR Code.";
    pairingOpen = true;
    render();
    return false;
  };

  /** Confirma e persiste ajustes do formulário de conexão e inicia nova tentativa imediata. */
  const commitPairAndReconnect = (overrideHost?: string, overrideFp?: string) => {
    const rawHost = overrideHost ?? (pairSlot.querySelector<HTMLInputElement>("#tm-inp-host")?.value || "");
    const qrParsed = parseQrPairingInput(rawHost);
    if (qrParsed && qrParsed.pairCode) {
      void exchangeQrPairCode(qrParsed.hostUrl, qrParsed.pairCode, qrParsed.tlsFingerprint);
      return;
    }
    const safeHost = normalizeHostBaseUrl(qrParsed?.hostUrl || rawHost);
    if (!safeHost) {
      showToast("Informe http://127.0.0.1:porta ou https://IP-LAN:porta");
      return;
    }
    const tokEl = pairSlot.querySelector<HTMLInputElement>("#tm-inp-token");
    const fpEl = pairSlot.querySelector<HTMLInputElement>("#tm-inp-fp");
    const keepEl = pairSlot.querySelector<HTMLInputElement>("#tm-chk-keep-on");
    const batEl = pairSlot.querySelector<HTMLInputElement>("#tm-chk-sync-bat");
    prefs = {
      hostUrl: safeHost,
      bearerToken: tokEl ? tokEl.value.trim() : prefs.bearerToken,
      tlsFingerprint: overrideFp ?? qrParsed?.tlsFingerprint ?? (fpEl ? fpEl.value.trim() : prefs.tlsFingerprint),
      keepScreenOn: keepEl ? keepEl.checked : prefs.keepScreenOn,
      syncBattery: batEl ? batEl.checked : prefs.syncBattery,
    };
    saveConnectionPrefs(prefs);
    needsAuth = false;
    rateLimitedUntil = 0;
    pendingTlsErr = "";
    if (overrideFp) pendingTlsFp = "";
    pairingOpen = false;
    renderPairModal(true);
    restartRealtimeSync();
  };

  /** Emite pulso háptico curto compatível com Android APK ou browser móvel. */
  const hapticPulse = () => {
    if (state.display?.vibrate === false) return;
    try {
      window.TokibiAndroidBridge?.vibrateShort();
    } catch {
      // Opcional no browser.
    }
    if (!window.TokibiAndroidBridge && "vibrate" in navigator) {
      navigator.vibrate(14);
    }
  };

  /** Aplica snapshot autoritativo recebido via `/api/state` ou stream SSE `/api/stream` em tempo real. */
  const applyHostStatePayload = (next: HubMobileStateResponse, latencyMs: number) => {
    rttMs = Math.max(1, Math.round(latencyMs));
    connected = true;
    needsAuth = false;
    rateLimitedUntil = 0;
    pendingTlsErr = "";
    pendingTlsFp = "";
    lastErr = "";
    state = next;

    const rev = next.stateRevision ?? next.liveSignals?.stateRevision;
    if (typeof rev === "number" && rev >= 0) {
      currentStateRevision = rev;
    }

    const ss = next.systemSummary;
    const nowMs = Date.now();
    if (Number.isSafeInteger(next.panelClockNowMs)) panelClockOffsetMs = next.panelClockNowMs! - nowMs;
    if (ss && (nowMs - lastSparkSampleAt >= 900 || extras.cpuHist.length === 0)) {
      lastSparkSampleAt = nowMs;
      if (typeof ss.cpuPercent === "number") {
        extras.cpuHist = [...extras.cpuHist.slice(-27), ss.cpuPercent];
      }
      if (typeof ss.gpuPercent === "number") {
        extras.gpuHist = [...extras.gpuHist.slice(-27), ss.gpuPercent];
      }
      if (typeof ss.netRxKbps === "number" || typeof ss.netTxKbps === "number") {
        extras.netHist = [...extras.netHist.slice(-27), (ss.netRxKbps ?? 0) + (ss.netTxKbps ?? 0)];
      }
      const pk = ss.audioMasterPeakPercent ?? (ss.audioMasterMuted ? 0 : ss.audioMasterVolume);
      if (typeof pk === "number") {
        extras.audioHist = [...extras.audioHist.slice(-47), pk];
      }
    }

    const sig = next.liveSignals;
    syncFocusCue(sig, hapticPulse);
    if (typeof sig?.companionBurstUntilEpochMs === "number" && sig.companionBurstUntilEpochMs > nowMs) {
      companionBurstUntil = Math.max(companionBurstUntil, sig.companionBurstUntilEpochMs);
    }
    const toastSeq = sig?.syncToastSeq ?? 0;
    if (lastAppliedToastSeq < 0) {
      lastAppliedToastSeq = toastSeq;
    } else if (toastSeq > lastAppliedToastSeq) {
      lastAppliedToastSeq = toastSeq;
      if (sig?.syncToastText) {
        showToast(sig.syncToastText);
      }
    }

    if (next.activePageId) {
      const serverChangedPage = next.activePageId !== lastServerActivePageId;
      const localSettled = nowMs - lastLocalGotoAt > 550 || next.activePageId === activePageId;
      if ((serverChangedPage && !overviewOpen) || localSettled) {
        lastServerActivePageId = next.activePageId;
        if (Date.now() - lastLocalGotoAt > 550 || next.activePageId === activePageId) {
          activePageId = next.activePageId;
        }
      }
    }

    try {
      window.localStorage.setItem(STORAGE_KEY_CACHE, JSON.stringify(next));
    } catch {
      // Ignorado se WebView impedir gravação em armazenamento local.
    }
    pagingControls?.update(next.paging);
    render();
  };

  /** Encerra stream SSE ativo ao trocar host, token ou reiniciar sincronização. */
  const closeRealtimeStream = () => {
    if (activeSse) {
      try {
        activeSse.close();
      } catch {
        // Ignora erro de encerramento no browser.
      }
      activeSse = null;
      activeSseUrl = "";
    }
  };

  /** Busca estado autoritativo atualizado em `GET /api/state` (com `?sinceRev=` opcional para long-poll). */
  const pollHostState = async (manualTrigger = false, sinceRev?: number): Promise<boolean> => {
    const base = normalizeHostBaseUrl(prefs.hostUrl);
    if (!base) {
      connected = false;
      lastErr = "URL de host inválida · use http://127.0.0.1:9475 ou https://IP-LAN:9476";
      render();
      return false;
    }
    const activeTag = document.activeElement?.tagName;
    if (!manualTrigger && (pairingOpen || activeTag === "INPUT" || needsAuth || pendingTlsErr || Date.now() < rateLimitedUntil)) {
      return false;
    }
    const t0 = performance.now();
    const endpoint = typeof sinceRev === "number" ? `/api/state?sinceRev=${Math.max(0, Math.floor(sinceRev))}` : "/api/state";
    const res = await performHostRequest(base, endpoint, "GET", prefs.bearerToken);
    if (res.status === 401) {
      connected = false;
      needsAuth = true;
      pairingOpen = true;
      closeRealtimeStream();
      lastErr = describeMobileConnectionError("unauthorized", base);
      render();
      return false;
    }
    if (res.status === 429) {
      connected = false;
      rateLimitedUntil = Date.now() + 62_000;
      pairingOpen = true;
      closeRealtimeStream();
      lastErr = describeMobileConnectionError("rate_limited", base);
      render();
      return false;
    }
    if (!res.ok) {
      connected = false;
      if (res.errorCode === "tls_untrusted_prompt" || res.errorCode === "tls_pin_mismatch") {
        pendingTlsErr = res.errorCode;
        pendingTlsFp = res.peerFingerprint || "";
        pairingOpen = true;
        lastErr = describeMobileConnectionError(res.errorCode, base);
      } else if (res.status > 0) {
        lastErr = `HTTP ${res.status} em ${base}`;
      } else {
        lastErr = describeMobileConnectionError(res.errorCode || "network_unreachable", base);
      }
      render();
      return false;
    }
    try {
      const next = JSON.parse(res.bodyText || "{}") as HubMobileStateResponse;
      applyHostStatePayload(next, performance.now() - t0);
      return true;
    } catch {
      connected = false;
      lastErr = "Resposta JSON inválida recebida do PC";
      render();
      return false;
    }
  };

  /** Inicia loop em tempo real: SSE `/api/stream` no navegador/iOS PWA ou long-poll `?sinceRev=` no Android APK. */
  const restartRealtimeSync = () => {
    syncGen += 1;
    const gen = syncGen;
    closeRealtimeStream();

    const tryAttachSse = (base: string): boolean => {
      if (window.TokibiAndroidBridge || typeof EventSource === "undefined" || !connected) return false;
      const streamUrl = prefs.bearerToken
        ? `${base}/api/stream?token=${encodeURIComponent(prefs.bearerToken)}`
        : `${base}/api/stream`;
      if (activeSse && activeSseUrl === streamUrl && activeSse.readyState !== EventSource.CLOSED) {
        return true;
      }
      closeRealtimeStream();
      try {
        const es = new EventSource(streamUrl);
        activeSse = es;
        activeSseUrl = streamUrl;
        es.addEventListener("state", (ev: MessageEvent) => {
          if (gen !== syncGen) return;
          try {
            const next = JSON.parse(String(ev.data || "{}")) as HubMobileStateResponse;
            applyHostStatePayload(next, Math.min(rttMs || 18, 24));
          } catch {
            // Frame malformado ignorado sem derrubar conexão.
          }
        });
        es.onerror = () => {
          if (gen !== syncGen) return;
          closeRealtimeStream();
          window.setTimeout(() => {
            if (gen === syncGen) void stepLoop(true);
          }, 900);
        };
        return true;
      } catch {
        closeRealtimeStream();
        return false;
      }
    };

    const stepLoop = async (initial = false) => {
      if (gen !== syncGen) return;
      const base = normalizeHostBaseUrl(prefs.hostUrl);
      if (base && tryAttachSse(base)) return;
      const useSinceRev = !initial && connected && currentStateRevision > 0 && !pairingOpen;
      const ok = await pollHostState(initial, useSinceRev ? currentStateRevision : undefined);
      if (gen !== syncGen) return;
      if (ok) {
        if (initial) void syncNativeBatteryIfEnabled();
        if (base && tryAttachSse(base)) return;
      }
      const nextDelay = ok ? (useSinceRev ? 40 : 850) : 1_200;
      window.setTimeout(() => {
        void stepLoop(false);
      }, nextDelay);
    };

    void stepLoop(true);
  };

  /** Aciona troca de página no Desktop + Mobile sincronizados via `POST /api/goto/<id>`. */
  const gotoPage = async (pageId: string) => {
    lastLocalGotoAt = Date.now();
    activePageId = pageId;
    overviewOpen = false;
    renderStage();
    const base = normalizeHostBaseUrl(prefs.hostUrl);
    if (!base) return;
    await performHostRequest(base, `/api/goto/${encodeURIComponent(pageId)}`, "POST", prefs.bearerToken);
  };

  /** Envia a ação do `button` ao cartão salvo da página atual e relê o estado confirmado. */
  const triggerPanelWidget = async (button: HTMLButtonElement) => {
    const base = normalizeHostBaseUrl(prefs.hostUrl);
    const pageId = button.closest<HTMLElement>("[data-tm-page]")?.dataset.tmPage;
    const widgetId = button.closest<HTMLElement>("[data-tm-wid]")?.dataset.tmWid;
    const layer = button.closest<HTMLElement>("[data-pw-layer]")?.dataset.pwLayer;
    const action = readPanelWidgetAction(button);
    if (!base || !connected || panelActionPending || !pageId || pageId !== activePageId || !widgetId || !action) return;
    panelActionPending = true;
    button.disabled = true;
    try {
      hapticPulse();
      if (action.kind.startsWith("focus_")) unlockFocusCue();
      const response = await performHostRequest(base, "/api/panel/widget", "POST", prefs.bearerToken, JSON.stringify({ pageId, widgetId, action, layer }));
      if (action.kind === "open_playlist") {
        showToast(response.ok ? "Playlist aberta no Windows." : "Não foi possível abrir a playlist no Windows.");
        return;
      }
      if (!response.ok) showToast("Não foi possível atualizar o cartão do Painel.");
      await pollHostState(true);
    } finally {
      panelActionPending = false;
      if (button.isConnected) button.disabled = false;
    }
  };

  /** Envia comando real de mídia SMTC do Windows (`playpause`, `next`, `prev`, `seek`). */
  const triggerMediaControl = async (action: string, payload?: { positionSec?: number }) => {
    hapticPulse();
    const base = normalizeHostBaseUrl(prefs.hostUrl);
    if (!base) return;
    const body = payload ? JSON.stringify(payload) : "";
    const res = await performHostRequest(base, `/api/media/${encodeURIComponent(action)}`, "POST", prefs.bearerToken, body);
    if (!res.ok) {
      showToast(res.status > 0 ? `Falha mídia (${res.status})` : "Sem conexão com o Tokibi Desktop");
    } else if (!activeSse && window.TokibiAndroidBridge) {
      void pollHostState(true);
    }
  };

  /** Solicita atualização imediata da previsão Open-Meteo pelo endpoint fechado `/api/weather/refresh`. */
  const triggerWeatherRefresh = async () => {
    hapticPulse();
    const base = normalizeHostBaseUrl(prefs.hostUrl);
    if (!base) return;
    const res = await performHostRequest(base, "/api/weather/refresh", "POST", prefs.bearerToken, "");
    if (!res.ok) {
      showToast(res.status > 0 ? `Falha clima (${res.status})` : "Sem conexão com o Tokibi Desktop");
      return;
    }
    showToast("Atualizando previsão...");
    if (!activeSse && window.TokibiAndroidBridge) void pollHostState(true);
  };

  /** Busca cidades candidatas no Open-Meteo via backend (`POST /api/weather/search`) preservando rede isolada. */
  const triggerWeatherSearch = async (rawQuery: string) => {
    const query = String(rawQuery || "").trim();
    extras.weatherPicker.query = query;
    if (query.length < 2) {
      extras.weatherPicker.error = "Digite pelo menos 2 letras para buscar.";
      renderStage();
      return;
    }
    const base = normalizeHostBaseUrl(prefs.hostUrl);
    if (!base) {
      extras.weatherPicker.error = "Conecte-se ao Tokibi Desktop primeiro.";
      renderStage();
      return;
    }
    extras.weatherPicker.busy = true;
    extras.weatherPicker.error = "";
    renderStage();
    try {
      const res = await performHostRequest(base, "/api/weather/search", "POST", prefs.bearerToken, JSON.stringify({ query }));
      if (!res.ok) {
        extras.weatherPicker.error = `Falha na busca (${res.status || res.errorCode || "rede"}).`;
        return;
      }
      const parsed = JSON.parse(res.bodyText || "{}") as { candidates?: WeatherCityCandidate[] };
      const list = Array.isArray(parsed.candidates) ? parsed.candidates : [];
      extras.weatherPicker.candidates = list;
      extras.weatherPicker.error = list.length === 0 ? "Nenhuma cidade encontrada no Open-Meteo." : "";
    } catch {
      extras.weatherPicker.error = "Resposta inválida ao buscar cidades.";
    } finally {
      extras.weatherPicker.busy = false;
      renderStage();
    }
  };

  /** Aplica cidade manual selecionada ou retorna ao modo automático por IP (`POST /api/weather/select`). */
  const triggerWeatherSelect = async (mode: "auto" | "manual", city: WeatherCityCandidate | null) => {
    hapticPulse();
    const base = normalizeHostBaseUrl(prefs.hostUrl);
    if (!base) return;
    const res = await performHostRequest(base, "/api/weather/select", "POST", prefs.bearerToken, JSON.stringify({ mode, city }));
    if (!res.ok) {
      extras.weatherPicker.error = res.status > 0 ? `Falha ao aplicar cidade (${res.status}).` : "Sem conexão com o Tokibi Desktop.";
      renderStage();
      return;
    }
    extras.weatherPicker.open = false;
    extras.weatherPicker.candidates = [];
    if (city?.name) extras.weatherPicker.query = city.name;
    renderStage();
    showToast(mode === "auto" || !city ? "Clima automático (IP)" : `Clima: ${city.name}`);
    if (!activeSse && window.TokibiAndroidBridge) void pollHostState(true);
  };

  /** Ajusta volume mestre ou mudo do Windows via WASAPI (`POST /api/volume`). */
  const triggerVolumeControl = async (req: { op?: "toggle"; level?: number }) => {
    hapticPulse();
    const base = normalizeHostBaseUrl(prefs.hostUrl);
    if (!base) return;
    const res = await performHostRequest(base, "/api/volume", "POST", prefs.bearerToken, JSON.stringify(req));
    if (!res.ok && res.status > 0) {
      showToast(`Falha volume (${res.status})`);
    }
  };

  /** Envia um comando de áudio fechado (`POST /api/audio`).
   * @param cmd Comando do contrato `GadgetsAudioControlCommandV1` (entrada).
   * @param okToast Aviso exibido quando o PC confirma (entrada).
   * @param quiet Omite vibração e avisos nas renovações do apertar-para-falar (entrada).
   */
  const triggerAudioControl = async (cmd: object, okToast = "", quiet = false) => {
    if (!quiet) hapticPulse();
    const base = normalizeHostBaseUrl(prefs.hostUrl);
    if (!base) return;
    const res = await performHostRequest(base, "/api/audio", "POST", prefs.bearerToken, JSON.stringify(cmd));
    if (!res.ok) {
      if (!quiet) showToast(res.status > 0 ? audioErrorText(/"error"\s*:\s*"([\w-]+)"/.exec(res.bodyText ?? "")?.[1] ?? `HTTP ${res.status}`) : "Sem conexão com o Tokibi Desktop");
      return;
    }
    if (quiet) return;
    if (okToast) showToast(okToast);
    if (!activeSse && window.TokibiAndroidBridge) void pollHostState(true);
  };

  /** Ajusta brilho percentual de um monitor válido (`POST /api/display/brightness`). */
  const triggerDisplayBrightness = async (monitorId: string, percent: number) => {
    hapticPulse();
    const base = normalizeHostBaseUrl(prefs.hostUrl);
    if (!base) return;
    const res = await performHostRequest(
      base,
      "/api/display/brightness",
      "POST",
      prefs.bearerToken,
      JSON.stringify({ monitorId, percent }),
    );
    if (!res.ok && res.status > 0) showToast(`Falha brilho (${res.status})`);
  };

  /** Alterna plano de energia ativo no Windows (`POST /api/power/plan`). */
  const triggerPowerPlan = async (planGuid: string) => {
    hapticPulse();
    const base = normalizeHostBaseUrl(prefs.hostUrl);
    if (!base) return;
    const res = await performHostRequest(
      base,
      "/api/power/plan",
      "POST",
      prefs.bearerToken,
      JSON.stringify({ planGuid }),
    );
    if (res.ok) {
      showToast("Plano de energia alterado");
      if (!activeSse && window.TokibiAndroidBridge) void pollHostState(true);
    } else if (res.status === 403) {
      showToast(POWER_BLOCKED_TOAST);
    } else if (res.status > 0) {
      showToast(`Falha plano (${res.status})`);
    }
  };

  /** Dispara ação fechada do Control Deck Onda 2 (`POST /api/deck`). */
  const triggerDeckCommand = async (cmd: object) => {
    hapticPulse();
    const base = normalizeHostBaseUrl(prefs.hostUrl);
    if (!base) return;
    const res = await performHostRequest(base, "/api/deck", "POST", prefs.bearerToken, JSON.stringify(cmd));
    let parsed: { message?: string; error?: string } = {};
    try {
      parsed = JSON.parse(res.bodyText || "{}") as { message?: string; error?: string };
    } catch {
      // Ignora corpo não JSON em resposta transitória.
    }
    if (res.ok) {
      showToast(parsed.message || "Control Deck executado");
      if (!activeSse && window.TokibiAndroidBridge) void pollHostState(true);
    } else {
      showToast(res.status > 0 ? mediaErrorText(parsed.error ?? "") ?? controlErrorText(parsed.error ?? "") ?? `Falha Deck (${parsed.error || res.status})` : "Sem conexão com o Tokibi Desktop");
    }
  };

  /** Sincroniza reação mágica 1:1 do Companion entre Mobile e Prévia do Desktop (`POST /api/companion/interact`). */
  const triggerCompanionInteract = async () => {
    hapticPulse();
    companionBurstUntil = Math.max(companionBurstUntil, Date.now() + 2600);
    syncCompanionSpritesInPlace();
    const base = normalizeHostBaseUrl(prefs.hostUrl);
    if (!base) {
      showToast("Magia ao toque! ✨");
      return;
    }
    const res = await performHostRequest(base, "/api/companion/interact", "POST", prefs.bearerToken, "{}");
    if (!res.ok) {
      showToast("Magia ao toque! ✨");
    }
  };

  /** Pausa ou retoma regras de rotação automática de páginas sincronizado com o Desktop (`POST /api/rules/pause`). */
  const toggleRulesPause = async () => {
    hapticPulse();
    const base = normalizeHostBaseUrl(prefs.hostUrl);
    if (!base) return;
    const res = await performHostRequest(base, "/api/rules/pause", "POST", prefs.bearerToken, "{}");
    if (res.ok) {
      void pollHostState(true);
    } else {
      showToast(res.status > 0 ? `Falha ao pausar (${res.status})` : "Sem conexão com o Tokibi Desktop");
    }
  };

  /** Envia acionamento pareado de atalho (`POST /api/shortcut/<id>`) com retorno tátil local. */
  const triggerShortcut = async (shortcutId: string) => {
    hapticPulse();
    const base = normalizeHostBaseUrl(prefs.hostUrl);
    if (!base) return;
    const res = await performHostRequest(base, `/api/shortcut/${encodeURIComponent(shortcutId)}`, "POST", prefs.bearerToken);
    let parsed: { message?: string; error?: string } = {};
    try {
      parsed = JSON.parse(res.bodyText || "{}") as { message?: string; error?: string };
    } catch {
      // Ignora corpo não JSON em falha transitória.
    }
    if (res.ok) {
      showToast(parsed.message || `Atalho "${shortcutId}" acionado no Hub`);
      if (!activeSse) void pollHostState(true);
    } else if (parsed.error === "power_opt_in_required") {
      showToast(POWER_BLOCKED_TOAST);
    } else if (res.status > 0) {
      showToast(controlErrorText(parsed.error ?? "") ?? `Falha no atalho (${parsed.error || res.status})`);
    } else {
      showToast("Sem conexão com o Tokibi Desktop");
    }
  };

  /** Lê telemetria de bateria real quando dentro do `.apk` e publica ao webhook `/api/push/phone_battery`. */
  const syncNativeBatteryIfEnabled = async () => {
    if (!window.TokibiAndroidBridge) return;
    try {
      const parsed = JSON.parse(window.TokibiAndroidBridge.getPhoneBatteryJson() || "{}") as {
        present?: boolean;
        percent?: number;
        charging?: boolean;
        temperatureC?: number;
      };
      if (typeof parsed.percent === "number") {
        phoneBattery = {
          present: Boolean(parsed.present),
          percent: parsed.percent,
          charging: Boolean(parsed.charging),
          ...(typeof parsed.temperatureC === "number" && parsed.temperatureC > 0 ? { temperatureC: Math.round(parsed.temperatureC) } : {}),
        };
      }
      if (!prefs.syncBattery || !phoneBattery?.present || !connected) return;
      const base = normalizeHostBaseUrl(prefs.hostUrl);
      if (!base) return;
      await performHostRequest(
        base,
        "/api/push/phone_battery?ttl=120",
        "POST",
        prefs.bearerToken,
        JSON.stringify({
          value: String(phoneBattery.percent),
          unit: "%",
          sub: `${phoneBattery.charging ? "Android carregando" : "Android na bateria"}${phoneBattery.temperatureC ? ` · ${phoneBattery.temperatureC} °C` : ""}`,
          level: phoneBattery.percent <= 15 ? "warn" : "ok",
        }),
      );
    } catch {
      // Silencioso para não interromper polling principal.
    }
  };

  window.__tokibiOnHostUpdated = (newPageId: string, pairCode?: string) => {
    prefs = loadConnectionPrefs();
    if (newPageId) activePageId = newPageId;
    needsAuth = false;
    rateLimitedUntil = 0;
    pendingTlsErr = "";
    pendingTlsFp = "";
    pairingOpen = false;
    renderPairModal(true);
    if (pairCode) {
      void exchangeQrPairCode(prefs.hostUrl, pairCode, prefs.tlsFingerprint);
    } else {
      void pollHostState(true);
    }
  };

  /** Sincroniza sprites `.tm-comp-sprite` mantendo imagem, tamanho de grade (`8×3` ou `8×9`) e posição de quadro 1:1. */
  function syncCompanionSpritesInPlace(): void {
    if (document.hidden || overviewOpen || pairingOpen) return;
    const page = stageSlot.querySelector<HTMLElement>(".tm-page.is-active-page");
    if (!page) return;
    const sprites = page.querySelectorAll<HTMLElement>(".tm-comp-sprite");
    if (!sprites.length) return;
    const { live, quiet } = mobileCompanionPresentations(state, page.dataset.tmPage || activePageId, companionBurstUntil);
    const liveSpec = resolveMobileCompanionSprite(state.companion?.characterId || "", state.companion?.outfitId || "", live.anim);
    const quietSpec = quiet === live ? liveSpec
      : resolveMobileCompanionSprite(state.companion?.characterId || "", state.companion?.outfitId || "", quiet.anim);
    // A página visível recebe o quadro de cada personagem, com as opções de dança do próprio cartão.
    for (const el of sprites) {
      const sprSpec = el.dataset.tmCompMusic === "false" ? quietSpec : liveSpec;
      const cols = Math.max(1, sprSpec.cols);
      const rows = Math.max(1, Math.ceil(sprSpec.frames / cols));
      const frm = tick % Math.max(1, sprSpec.frames);
      const col = frm % cols;
      const row = Math.floor(frm / cols);
      const sz = el.closest(".tm-comp-corner") ? 54 : (el.closest(".tm-comp-anchor") ? 64 : 58);
      if (el.dataset.tmCompUrl !== sprSpec.url) {
        el.style.backgroundImage = `url('${sprSpec.url}')`;
        el.dataset.tmCompUrl = sprSpec.url;
      }
      el.style.width = `${sz}px`;
      el.style.height = `${sz}px`;
      el.style.backgroundSize = `${cols * sz}px ${rows * sz}px`;
      el.style.backgroundPosition = `${-(col * sz)}px ${-(row * sz)}px`;
    }
    page.querySelectorAll<HTMLElement>(".tm-comp-tag").forEach((tag) => {
      const badgeTxt = tag.dataset.tmCompMusic === "false" ? quiet.badge : live.badge;
      if (tag.textContent !== badgeTxt) tag.textContent = badgeTxt;
    });
  }

  /** Atualiza em lugar o overlay persistente de visão geral `#tm-overview` sem reiniciar animações (zero F5). */
  function syncOverviewSlot(): void {
    const ov = stageSlot.querySelector<HTMLElement>("#tm-overview");
    const ptitleBtn = stageSlot.querySelector<HTMLElement>("#tm-btn-ov-top");
    if (ptitleBtn) {
      ptitleBtn.classList.toggle("is-open", overviewOpen);
      ptitleBtn.setAttribute("aria-expanded", overviewOpen ? "true" : "false");
    }
    if (!ov) return;

    const activePage = shownPagesRef[activeIdxRef] || shownPagesRef[0];
    const nowEpoch = Math.floor(Date.now() / 1000);
    const rulesPaused = typeof state.rulesPausedUntilEpoch === "number" && state.rulesPausedUntilEpoch > nowEpoch;
    const ovSig = shownPagesRef
      .map((pg) => {
        const ws = (pg.widgets || []).map((w) => `${w.type}.${w.col}.${w.row}.${w.w}.${w.h}`).join(",");
        return `${pg.id}:${pg.icon}:${pg.name}:${pg.id === "home" ? 1 : 0}:${ws}`;
      })
      .join("|");

    if (ov.dataset.tmOvSig !== ovSig || renderedOverviewSig !== ovSig) {
      renderedOverviewSig = ovSig;
      ov.dataset.tmOvSig = ovSig;
      ov.innerHTML = `
        <div class="tm-ov-head">
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <strong>Páginas (${shownPagesRef.length})</strong>
            <span class="tm-ov-pill" id="tm-ov-status-pill">Conectando...</span>
          </div>
          <div class="tm-ov-actions">
            <button type="button" class="tm-btn" id="tm-ov-pause-btn">Pausar regras</button>
            <button type="button" class="tm-btn" id="tm-ov-cfg-btn">⚙ Conexão</button>
            <button type="button" class="tm-btn" id="tm-btn-ov-close">Fechar</button>
          </div>
        </div>
        <div class="tm-ov-grid">
          ${shownPagesRef.map((pg, idx) => {
        const blocks = (pg.widgets || []).map((w) => {
          const kindCls = w.type === "media"
            ? "is-media"
            : (w.type === "shortcuts"
              ? "is-shortcut"
              : (w.type === "system" || w.type === "sys" || w.type === "stat" || w.type === "net" || w.type === "processes" || w.type === "procs"
                ? "is-system"
                : ""));
          const colStart = Math.max(1, Math.min(12, Math.floor(w.col ?? 0) + 1));
          const rowStart = Math.max(1, Math.min(6, Math.floor(w.row ?? 0) + 1));
          const spanW = Math.max(1, Math.min(13 - colStart, Math.floor(w.w ?? 2)));
          const spanH = Math.max(1, Math.min(7 - rowStart, Math.floor(w.h ?? 2)));
          return `<span class="${kindCls}" style="grid-column:${colStart} / span ${spanW}; grid-row:${rowStart} / span ${spanH};"></span>`;
        }).join("");
        return `
              <button type="button" class="tm-ov-tile" data-tm-go="${escapeHtml(pg.id)}" aria-current="${activePage && pg.id === activePage.id ? "page" : "false"}">
                <div class="tm-ov-tile-head">
                  <strong style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(pg.icon || "◻")} ${escapeHtml(pg.name)}</strong>
                  ${pg.id === "home" ? `<span class="tm-ov-pill" style="padding:1px 6px; font-size:9px;">Início</span>` : ""}
                </div>
                <div class="tm-ov-map" aria-hidden="true">${blocks}</div>
                <div class="tm-ov-foot">
                  <span>${(pg.widgets || []).length} widget(s)</span>
                  <span class="tm-ov-num">#${idx + 1}</span>
                </div>
              </button>
            `;
      }).join("")}
        </div>
      `;
    }

    ov.classList.toggle("is-open", overviewOpen);
    ov.setAttribute("aria-hidden", overviewOpen ? "false" : "true");

    const tileEls = ov.querySelectorAll<HTMLElement>("[data-tm-go]");
    tileEls.forEach((btn) => {
      const id = btn.dataset.tmGo || "";
      btn.setAttribute("aria-current", activePage && id === activePage.id ? "page" : "false");
    });

    const pill = ov.querySelector<HTMLElement>("#tm-ov-status-pill");
    if (pill) {
      pill.classList.toggle("is-online", connected);
      pill.textContent = connected ? `Conectado · ${rttMs} ms` : (lastErr ? "Sem conexão" : "Offline");
    }

    const pauseBtn = ov.querySelector<HTMLElement>("#tm-ov-pause-btn");
    if (pauseBtn) {
      pauseBtn.classList.toggle("is-paused", rulesPaused);
      pauseBtn.textContent = rulesPaused ? "▶ Retomar regras" : "⏸ Pausar regras";
    }
  }

  /** Renderiza ou atualiza o palco `12×6` preservando `#tm-pager` no DOM para animar transições a 60 fps. */
  function renderStage(): void {
    extras.panelActivePageId = activePageId;
    extras.panelConnected = connected;
    const pages = (state.pages || []).filter((p) => p.shown !== false);
    const shownPages = pages.length ? pages : [{
      id: "home",
      name: "Início",
      icon: "🏠",
      companionMode: "anchored",
      widgets: [],
    }];
    let activeIdx = shownPages.findIndex((p) => p.id === activePageId);
    if (activeIdx < 0) activeIdx = 0;
    shownPagesRef = shownPages;
    activeIdxRef = activeIdx;
    const activePage = shownPages[activeIdx];
    const d = state.display || {};
    const sig = state.liveSignals || {};
    const hasRealMusic = Boolean(sig.musicTitle && sig.musicTitle !== "Nada tocando");
    const pal = resolveMobileAlbumPalette(sig.musicArtworkDataUrl, sig.musicProvider || "", hasRealMusic, () => {
      renderStage();
    });
    const hasTrack = Boolean(sig.musicPlaying) || hasRealMusic;
    const brushA = d.artTint === false
      ? "transparent"
      : (hasTrack ? hexToRgba(pal.accent, sig.musicPlaying ? 0.22 : 0.14) : "rgba(46, 224, 182, 0.085)");
    const brushB = d.artTint === false
      ? "transparent"
      : (hasTrack ? hexToRgba(pal.fill, sig.musicPlaying ? 0.16 : 0.10) : "rgba(46, 224, 182, 0.04)");
    const styleVars = resolveAppearanceStyleVars(d, brushA, brushB);
    const isApk = Boolean(window.TokibiAndroidBridge);
    const isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent);
    const shortStatusErr = pendingTlsErr
      ? "Confirmar SHA-256 TLS"
      : (needsAuth ? "Falta Chave Bearer" : (rateLimitedUntil > Date.now() ? "Aguardando 429" : (lastErr ? "Sem conexão (toque aqui)" : "Desconectado")));
    const cfgTitle = connected
      ? `${isApk ? "APK" : (isIos ? "iOS PWA" : "Web")} · ${rttMs} ms`
      : shortStatusErr;

    if (root.getAttribute("style") !== styleVars) {
      root.setAttribute("style", styleVars);
    }

    const pageBarSideCls = d.pageBarSide === "left" ? "is-side-left" : (d.pageBarSide === "right" ? "is-side-right" : "");
    const structureSig = [
      d.pageBar || "dots",
      d.pageBarSide || "bottom",
      d.controlsTop ? "controls-top" : "",
      (state.shortcuts || []).map((s) => s.id).join(","),
      ...shownPages.map((pg) =>
        `${pg.id}:${pg.companionMode || ""}:${(pg.widgets || []).map((w) => `${w.id}.${w.type}.${w.col}.${w.row}.${w.w}.${w.h}`).join(",")}`,
      ),
    ].join("|");

    const anim = Date.now() < companionBurstUntil ? "cast" : (sig.companionAnim || "idle");
    const sprSpec = resolveMobileCompanionSprite(state.companion?.characterId || "", state.companion?.outfitId || "", anim);
    const cols = Math.max(1, sprSpec.cols);
    const rows = Math.max(1, Math.ceil(sprSpec.frames / cols));
    const frm = tick % Math.max(1, sprSpec.frames);
    const col = frm % cols;
    const row = Math.floor(frm / cols);

    if (renderedStructureSig === structureSig && stageSlot.querySelector("#tm-pager")) {
      const topBar = stageSlot.querySelector<HTMLElement>("#tm-topbar");
      if (topBar) {
        topBar.hidden = connected;
        const pairBtn = topBar.querySelector<HTMLElement>("#tm-btn-pair");
        if (pairBtn && !connected) {
          pairBtn.innerHTML = `<span class="tm-dot is-err"></span><span>${escapeHtml(shortStatusErr)}</span>`;
        }
      }
      const ptitleBtn = stageSlot.querySelector<HTMLElement>("#tm-btn-ov-top");
      if (ptitleBtn) {
        ptitleBtn.classList.toggle("is-open", overviewOpen);
        ptitleBtn.setAttribute("aria-expanded", overviewOpen ? "true" : "false");
        const ptitleLbl = ptitleBtn.querySelector<HTMLElement>(".tm-ptitle-lbl");
        const topLbl = `${activePage.icon || "◻"} ${activePage.name}`;
        if (ptitleLbl && ptitleLbl.textContent !== topLbl) ptitleLbl.textContent = topLbl;
      }

      const cfgBtn = stageSlot.querySelector<HTMLElement>("#tm-btn-open-cfg");
      if (cfgBtn) {
        cfgBtn.title = cfgTitle;
        const dotEl = cfgBtn.querySelector<HTMLElement>(".tm-dot");
        if (dotEl) dotEl.className = `tm-dot ${connected ? "" : "is-err"}`;
      }

      const pager = stageSlot.querySelector<HTMLElement>("#tm-pager");
      if (pager && !pager.classList.contains("is-dragging")) {
        pager.style.transform = `translate3d(${-activeIdx * 100}%, 0, 0)`;
      }

      const pageSections = stageSlot.querySelectorAll<HTMLElement>(".tm-page[data-tm-page]");
      pageSections.forEach((sec, idx) => {
        sec.classList.toggle("is-active-page", idx === activeIdx);
      });

      const dotBtns = stageSlot.querySelectorAll<HTMLElement>("#tm-dots-nav [data-tm-go]");
      dotBtns.forEach((btn, idx) => {
        btn.setAttribute("aria-current", idx === activeIdx ? "page" : "false");
      });

      // Atualiza apenas widgets cujo conteúdo mudou sem reiniciar o container `#tm-pager`.
      for (let pi = 0; pi < pageSections.length && pi < shownPages.length; pi += 1) {
        const pg = shownPages[pi];
        const sec = pageSections[pi];
        const widgetEls = sec.querySelectorAll<HTMLElement>("[data-tm-wid]");
        for (const w of pg.widgets || []) {
          const isWeatherSearchFocused = (w.type === "weather" || w.type === "forecast") && extras.weatherPicker.open && document.activeElement?.id === "tm-wx-city-input";
          if (isWeatherSearchFocused) {
            continue;
          }
          let wEl: HTMLElement | null = null;
          for (let wi = 0; wi < widgetEls.length; wi += 1) {
            if (widgetEls[wi].dataset.tmWid === w.id) {
              wEl = widgetEls[wi];
              break;
            }
          }
          if (!wEl) continue;
          // Não remonta um cartão enquanto um deslizante dele, inclusive em camada da pilha, está sendo arrastado.
          if (Date.now() < volumeDraggingUntil && wEl.querySelector("input[type='range']")) continue;
          const nextInner = renderMobileWidgetInner(w, state, phoneBattery, tick, companionBurstUntil, extras, pg.id);
          if (wEl.dataset.tmLastHtml !== nextInner) {
            const scrollEl = wEl.querySelector<HTMLElement>(".tm-proc-grid, .tm-scroll-list, .tk-aud-list, .tk-keys, .tm-lyrics-box, .tk-pw");
            const prevScroll = scrollEl?.scrollTop ?? 0;
            wEl.innerHTML = nextInner;
            wEl.dataset.tmLastHtml = nextInner;
            if (prevScroll > 0) {
              const nextScroll = wEl.querySelector<HTMLElement>(".tm-proc-grid, .tm-scroll-list, .tk-aud-list, .tk-keys, .tm-lyrics-box, .tk-pw");
              if (nextScroll) nextScroll.scrollTop = prevScroll;
            }
          }
        }
      }
      syncCompanionSpritesInPlace();
      syncOverviewSlot();
      return;
    }

    renderedStructureSig = structureSig;
    renderedOverviewSig = "";
    stageSlot.innerHTML = `
      <div class="tm-vfx-brush" id="tm-vfx-brush" aria-hidden="true"></div>
      <div class="tm-topbar" id="tm-topbar" ${connected ? "hidden" : ""}>
        <button type="button" class="tm-pill-badge is-err" id="tm-btn-pair">
          <span class="tm-dot is-err"></span>
          <span>${escapeHtml(shortStatusErr)}</span>
        </button>
      </div>
      <button type="button" class="tm-ptitle${overviewOpen ? " is-open" : ""}" id="tm-btn-ov-top" aria-expanded="${overviewOpen ? "true" : "false"}" aria-label="Selecionar página">
        <span class="tm-ptitle-lbl">${escapeHtml(`${activePage.icon || "◻"} ${activePage.name}`)}</span>
        <span class="tm-ptitle-chev" aria-hidden="true">▾</span>
      </button>

      <div class="tm-pager" id="tm-pager" style="transform:translate3d(${-activeIdx * 100}%, 0, 0);">
        ${shownPages.map((pg, idx) => {
      const hasCompWidget = (pg.widgets || []).some((w) => w.type === "companion");
      const showOverlay = pg.companionMode !== "hidden" && !hasCompWidget;
      const sz = pg.companionMode === "corner" ? 56 : 64;
      return `
            <section class="tm-page ${idx === activeIdx ? "is-active-page" : ""}" data-tm-page="${escapeHtml(pg.id)}">
              <div class="tm-grid-12x6">
                ${(pg.widgets || []).map((w) => renderMobileWidget(w, state, phoneBattery, tick, companionBurstUntil, extras, pg.id)).join("")}
              </div>
              ${showOverlay ? `
                <button type="button" class="${pg.companionMode === "corner" ? "tm-comp-corner" : "tm-comp-anchor"}" data-tm-companion="1">
                  <span class="tm-comp-sprite" data-tm-comp-url="${escapeHtml(sprSpec.url)}" style="width:${sz}px; height:${sz}px; background-image:url('${escapeHtml(sprSpec.url)}'); background-size:${cols * sz}px ${rows * sz}px; background-position:${-(col * sz)}px ${-(row * sz)}px;"></span>
                  ${pg.companionMode === "anchored" ? `<span class="tm-comp-tag">${escapeHtml(sig.companionBadge || "Pronto")}</span>` : ""}
                </button>
              ` : ""}
            </section>
          `;
    }).join("")}
      </div>

      <nav class="tm-dots ${d.pageBar === "bar" ? "is-pagebar" : ""} ${d.pageBar === "auto" ? "is-auto" : ""} ${pageBarSideCls}" id="tm-dots-nav" aria-label="Páginas Tokibi Mobile">
        ${shownPages.map((pg, i) => `
          <button type="button" class="tm-dot-btn" data-tm-go="${escapeHtml(pg.id)}" aria-current="${i === activeIdx ? "page" : "false"}">
            <i></i>
            ${d.pageBar === "bar" ? `<span>${escapeHtml(pg.name)}</span>` : ""}
          </button>
        `).join("")}
        <button type="button" class="tm-dot-btn" id="tm-btn-overview" aria-label="Grade de páginas">⊞</button>
        <button type="button" class="tm-dot-btn" id="tm-btn-open-cfg" title="${escapeHtml(cfgTitle)}" aria-label="Configurar conexão">
          <span class="tm-dot ${connected ? "" : "is-err"}" style="width:5px; height:5px;"></span>
          <span>⚙</span>
        </button>
      </nav>

      <div class="tm-toast" id="tm-toast-bar" ${toastText ? "" : "hidden"}>${escapeHtml(toastText)}</div>
      <aside class="tm-overview${overviewOpen ? " is-open" : ""}" id="tm-overview" role="dialog" aria-label="Páginas e controles rápidos" aria-hidden="${overviewOpen ? "false" : "true"}"></aside>
    `;
    syncOverviewSlot();
  }

  /** Monta/fecha o modal de configuração uma única vez evitando perder o foco/teclado durante a digitação. */
  function renderPairModal(forceRebuild = false): void {
    if (!pairingOpen) {
      if (renderedPairOpen || forceRebuild) {
        pairSlot.innerHTML = "";
        renderedPairOpen = false;
      }
      return;
    }
    if (renderedPairOpen && !forceRebuild) {
      updatePairDiagInPlace();
      return;
    }

    renderedPairOpen = true;
    const isApk = Boolean(window.TokibiAndroidBridge);
    const isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent);
    pairSlot.innerHTML = `
      <div class="tm-pair-backdrop">
        <div class="tm-pair-card">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <strong>Conexão com Tokibi Desktop (${isApk ? "Android APK" : "PWA / Navegador"})</strong>
            <button type="button" class="tm-btn" id="tm-btn-pair-close">Fechar</button>
          </div>
          <div id="tm-pair-diag-wrap"></div>
          <div style="font-size:11.5px; color:#8a94a3; line-height:1.4;">
            <strong>Cabo USB:</strong> use <code>http://127.0.0.1:9475</code> (sem senha) e clique em <em>Conectar Android via USB</em> em <em>Geral › Dispositivos</em> no PC.
            · <strong>Wi-Fi:</strong> escaneie o <em>QR Login Direto</em> em <em>Webhooks</em> para entrar sem digitar.
          </div>
          <label style="display:grid; gap:4px; font-size:12px;">
            <span>Endereço do PC ou link QR (USB <code>http://127.0.0.1:9475</code> / LAN <code>https://IP:9476</code>)</span>
            <input type="text" class="tm-input" id="tm-inp-host" value="${escapeHtml(prefs.hostUrl)}" placeholder="http://127.0.0.1:9475" />
          </label>
          <label style="display:grid; gap:4px; font-size:12px;">
            <span>Chave Bearer do Cofre (vazia no USB; automática ao usar QR Login Direto)</span>
            <input type="password" class="tm-input" id="tm-inp-token" value="${escapeHtml(prefs.bearerToken)}" placeholder="Cole a chave copiada do módulo Webhooks no PC" autocomplete="off" />
          </label>
          ${isApk ? `
            <label style="display:grid; gap:4px; font-size:12px;">
              <span>SHA-256 TLS esperado do PC (preenchido ao confirmar LAN HTTPS)</span>
              <input type="text" class="tm-input" id="tm-inp-fp" value="${escapeHtml(prefs.tlsFingerprint)}" placeholder="Ex.: AA:BB:CC:... ou toque em Confiar ao testar LAN" />
            </label>
            <label style="display:flex; align-items:center; gap:8px; font-size:12px;">
              <input type="checkbox" id="tm-chk-keep-on" ${prefs.keepScreenOn ? "checked" : ""} />
              <span>Manter tela sempre acesa no modo Dock (OLED)</span>
            </label>
            <label style="display:flex; align-items:center; gap:8px; font-size:12px;">
              <input type="checkbox" id="tm-chk-sync-bat" ${prefs.syncBattery ? "checked" : ""} />
              <span>Enviar nível de bateria do celular para o PC</span>
            </label>
          ` : `
            <div style="font-size:11.5px; color:#8a94a3; line-height:1.45;">
              ${isIos
        ? "No iPhone/iPad (Safari), toque no botão Compartilhar e escolha <strong>Adicionar à Tela de Início</strong> para usar o Tokibi em tela cheia sem barra do Safari."
        : "No Android, instale o aplicativo oficial <strong>.apk</strong> via USB pelo card <em>Ponte USB ADB</em> ou adicione esta tela como atalho."}
            </div>
          `}
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" class="tm-btn is-mint" id="tm-btn-pair-save">Salvar &amp; Conectar</button>
            <button type="button" class="tm-btn" id="tm-btn-pair-usb">Conectar via USB (127.0.0.1:9475)</button>
          </div>
        </div>
      </div>
    `;

    updatePairDiagInPlace();
    pairSlot.querySelector("#tm-btn-pair-close")?.addEventListener("click", () => {
      pairingOpen = false;
      renderPairModal(true);
    });
    pairSlot.querySelector("#tm-btn-pair-usb")?.addEventListener("click", () => {
      const hostInp = pairSlot.querySelector<HTMLInputElement>("#tm-inp-host");
      if (hostInp) hostInp.value = "http://127.0.0.1:9475";
      commitPairAndReconnect("http://127.0.0.1:9475");
    });
    pairSlot.querySelector("#tm-btn-pair-save")?.addEventListener("click", () => {
      commitPairAndReconnect();
    });
  }

  /** Sincroniza palco móvel e preserva estado estável do modal de pareamento. */
  function render(): void {
    renderStage();
    renderPairModal(false);
  }

  // Estado do controlador de tela (`Aparência & Tela`).
  let lastActivityMs = Date.now();
  let disconnectedSinceMs: number | null = null;
  let ambientLux: number | null = null;
  let ambientDark = false;
  let lastNativePolicy = "";
  let swallowNextClick = false;
  let screenMode = "normal";
  let sleepWatch: SleepTimerWatch = { endsAtMs: null };

  const dimLayer = document.createElement("div");
  dimLayer.id = "tm-dim";
  dimLayer.setAttribute("aria-hidden", "true");
  root.appendChild(dimLayer);

  pagingControls = createPagingControls({
    root,
    post: (path) => {
      const base = normalizeHostBaseUrl(prefs.hostUrl);
      if (!base || !connected) return;
      void performHostRequest(base, path, "POST", prefs.bearerToken, "{}");
    },
    pageName: (pageId) => state.pages?.find((p) => p.id === pageId)?.name ?? pageId,
    haptic: hapticPulse,
  });

  /** Aplica brilho, modo noturno, anti burn-in, orientação e sensores conforme a configuração atual. */
  const applyDevicePolicy = (): void => {
    const d = state.display || {};
    const night = state.night || {};
    const now = new Date();
    const nowMs = now.getTime();
    if (connected) disconnectedSinceMs = null;
    else if (disconnectedSinceMs === null) disconnectedSinceMs = nowMs;

    // Com o pareamento aberto a tela nunca escurece.
    if (pairingOpen) lastActivityMs = nowMs;
    const policy = resolveScreenPolicy(d, night, {
      nowMs,
      minuteOfDay: now.getHours() * 60 + now.getMinutes(),
      lux: ambientLux,
      dark: ambientDark,
      disconnectedSinceMs,
      lastActivityMs,
    });
    screenMode = policy.mode;

    const native = window.TokibiAndroidBridge?.applyDevicePolicy ? window.TokibiAndroidBridge : null;
    if (native) {
      const payload = JSON.stringify({
        brightness: Math.round(policy.brightness * 100) / 100,
        orientation: d.orientation || "landscape",
        volumeKeys: Boolean(d.volumeKeys),
        lightSensor: Boolean(d.autoBrightness || d.nightWhenDark),
        proximitySensor: d.proximityWake !== false && (policy.mode !== "normal" || Number(d.idleDimMin ?? 0) > 0),
      });
      if (payload !== lastNativePolicy) {
        lastNativePolicy = payload;
        try {
          native.applyDevicePolicy?.(payload);
        } catch {
          // Wrapper antigo sem a ponte continua usando o véu escuro.
        }
      }
    }
    const veil = native ? 0 : overlayOpacityFor(policy);
    dimLayer.style.opacity = String(veil);

    const [dx, dy] = d.burnInShift ? burnInOffset(nowMs) : [0, 0];
    stageSlot.style.transform = dx || dy ? `translate(${dx}px, ${dy}px)` : "";

    const sleep = trackSleepTimer(sleepWatch, state.liveSignals?.musicSleepRemainingSec, nowMs);
    sleepWatch = sleep.watch;
    if (sleep.finished && connected && d.finishToast !== false) {
      showToast("Timer para dormir concluído");
      hapticPulse();
    }
  };

  window.__tokibiOnAmbient = (lux: number) => {
    ambientLux = Number.isFinite(lux) ? lux : null;
    ambientDark = ambientLux !== null && nextDarkState(ambientDark, ambientLux);
    applyDevicePolicy();
  };
  window.__tokibiOnProximity = (near: boolean) => {
    if (!near || state.display?.proximityWake === false) return;
    lastActivityMs = Date.now();
    applyDevicePolicy();
  };
  window.__tokibiOnVolumeKey = (direction: number) => {
    if (!connected || !state.display?.volumeKeys) return;
    const current = Number(state.systemSummary?.audioMasterVolume ?? 50);
    const level = Math.max(0, Math.min(100, Math.round(current) + (direction > 0 ? 5 : -5)));
    // Atualiza localmente para que toques repetidos se acumulem antes da resposta do PC.
    if (state.systemSummary) state.systemSummary.audioMasterVolume = level;
    showToast(`Volume do PC ${level}%`);
    void triggerVolumeControl({ level });
  };

  // O primeiro toque com a tela escurecida apenas acorda, sem acionar o botão que está embaixo.
  root.addEventListener("pointerdown", () => {
    swallowNextClick = screenMode !== "normal";
    lastActivityMs = Date.now();
    applyDevicePolicy();
  }, { capture: true, passive: true });
  root.addEventListener("click", (ev) => {
    if (!swallowNextClick) return;
    swallowNextClick = false;
    ev.preventDefault();
    ev.stopPropagation();
  }, { capture: true });

  render();
  if (initialPairCode) {
    void exchangeQrPairCode(prefs.hostUrl, initialPairCode, prefs.tlsFingerprint);
  } else {
    restartRealtimeSync();
  }
  void syncNativeBatteryIfEnabled();
  window.setInterval(() => { void syncNativeBatteryIfEnabled(); }, 15_000);
  window.setInterval(() => {
    // Sem conexão não há contagem nem bloqueio confiáveis para mostrar.
    if (!connected) pagingControls?.update(undefined);
    if (!pairingOpen) renderStage();
    applyDevicePolicy();
  }, 1_000);
  applyDevicePolicy();
  window.setInterval(() => {
    tick = (tick + 1) % 576;
    syncCompanionSpritesInPlace();
    if (!pairingOpen && !overviewOpen) {
      const page = stageSlot.querySelector(".tm-page.is-active-page");
      if (paintTimedPanelWidgets(page, Date.now() + panelClockOffsetMs)) hapticPulse();
      if (advanceVisibleStacks(page)) renderStage();
    }
  }, 115);
}

bootstrapTokibiMobile();
