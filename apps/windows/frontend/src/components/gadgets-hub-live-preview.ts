import { renderPanelWidget } from "../state/panel-widgets.js";
import type { CompanionCharacterId, CompanionOutfitId, CompanionStateId } from "../services/companion.js";
import {
  GADGETS_SHORTCUT_PRESETS,
  resolveLiveAppearanceStyle,
  resolveLiveCompanionState,
  type GadgetsHubSnapshot,
  type GadgetsLiveCompanionAnim,
  type GadgetsPageConfig,
  type GadgetsPersistedConfig,
  type GadgetsWidgetPlacement,
} from "../state/gadgets-hub.js";
import { applyAccentToMarkup, scaleInlineFontSizes } from "../state/gadgets-appearance.js";
import { GADGETS_WIDGET_CATALOG, type GadgetsPageTemplateSpec } from "../state/gadgets-hub-catalog.js";
import {
  makeInitialWeatherPickerState,
  renderAirConditionsWidgetInnerHtml,
  renderSunCycleWidgetInnerHtml,
  renderWeatherForecastWidgetInnerHtml,
  type WeatherPickerUiState,
  type WeatherWidgetRenderInput,
} from "../state/calendar-weather.js";
import { renderSmartStack } from "../state/panel-stack.js";
import { renderPanelAudio } from "../state/panel-audio.js";
import { renderPanelControl } from "../state/panel-control.js";
import { renderPanelMedia } from "../state/panel-media.js";
import { renderPanelData } from "../state/panel-data.js";
import { renderPanelCalls } from "../state/panel-calls.js";
import { renderPanelDevices } from "../state/panel-devices.js";
import { renderPanelSteam } from "../state/panel-steam.js";
import { renderPanelMusic } from "../state/panel-music.js";
import { renderPanelHtml } from "../state/panel-html.js";
import { renderPanelTools } from "../state/panel-tools.js";
import { renderPanelInput } from "../state/panel-input.js";
import { renderPanelPc } from "../state/panel-pc.js";
import { renderPanelObs } from "../state/panel-obs.js";
import { renderPanelImage } from "../state/panel-images.js";
import { renderPanelWeb } from "../state/panel-web.js";
import { pushedPhoneBattery, renderPanelStatus } from "../state/panel-status.js";
import { buildSparkSvg, hasReadings, panelMetrics, renderPanelTelemetry } from "../state/panel-telemetry.js";
import { formatTimeZoneClock, readClockParts, renderDigitalClock, renderPanelTimeWidget } from "../state/panel-time.js";
import { readPanelBool } from "../state/panel-widget-values.js";
import {
  renderAiQuotaRingCardHtml,
  renderAiQuotasWidgetHtml,
  renderAiSessionsWidgetHtml,
  renderGithubSummaryWidgetHtml,
} from "../state/ai-quotas.js";
import { formatWeatherTempValue } from "../state/weather.js";
import { getCharacterStageSheet, type CompanionSpriteSheetSpec } from "./companion-fantasy-assets.js";
import { mapDemoGlance, mapDemoTime, renderMapExample, widgetTone, type createMapDemo } from "./widget-map-demo.js";

/** Constrói entrada padronizada do motor compartilhado de Clima/Calendário a partir dos sinais do Hub.
 * @param cfg Configuração persistida do Hub (entrada).
 * @param sig Sinais ao vivo recebidos do backend (entrada).
 * @returns Estrutura consolidada consumida pelos renderizadores 3D de previsão, sol e conforto.
 */
function buildPreviewWeatherInput(
  cfg: GadgetsPersistedConfig,
  sig: GadgetsHubSnapshot["liveSignals"],
): WeatherWidgetRenderInput {
  const rawMode = (sig.weatherMode || cfg.general.weather?.mode || "auto").toLowerCase();
  return {
    mode: rawMode === "manual" ? "manual" : "auto",
    city: sig.weatherCity || "",
    region: sig.weatherRegion || "",
    countryCode: sig.weatherCountryCode || cfg.general.weather?.countryCode || "BR",
    temperatureUnit: cfg.general.weather?.temperatureUnit || sig.weatherTemperatureUnit || "celsius",
    forecastModel: sig.weatherForecastModel || cfg.general.weather?.forecastModel || "auto",
    tempC: sig.weatherTempC ?? null,
    apparentTempC: sig.weatherApparentTempC ?? null,
    highTempC: sig.weatherHighTempC ?? null,
    lowTempC: sig.weatherLowTempC ?? null,
    windKmh: sig.weatherWindKmh ?? 0,
    rainProbPercent: sig.weatherRainProbPercent ?? 0,
    rainProbAvailable: sig.weatherRainProbAvailable,
    humidityPercent: sig.weatherHumidityPercent ?? 0,
    condition: sig.weatherCondition || "partly_cloudy",
    label: sig.weatherLabel || "Clima local",
    errorCode: sig.weatherErrorCode ?? null,
    sunriseLabel: sig.weatherSunriseLabel || "",
    sunsetLabel: sig.weatherSunsetLabel || "",
    daylightLabel: sig.weatherDaylightLabel || "",
    uvIndexMax: sig.weatherUvIndexMaxTenths == null ? undefined : sig.weatherUvIndexMaxTenths / 10,
    hourly: sig.weatherHourly ?? [],
    daily: sig.weatherDaily ?? [],
  };
}

/** Faixas demonstrativas opcionais quando usuário testa o player sem mídia ativa no PC. */
export const GADGETS_DEMO_TRACKS: ReadonlyArray<{
  app: string;
  title: string;
  artist: string;
  durSec: number;
  artColor: string;
  artAccent: string;
}> = [
  { app: "SPOTIFY / EDGE", title: "CORRENTES FALAM MAIS", artist: "Leviano, Yoko e Bwhatudoin", durSec: 178, artColor: "#9a3412", artAccent: "#f59e0b" },
  { app: "YOUTUBE MUSIC", title: "Synthesizer Nights (OLED Edit)", artist: "Tokibi Waves Studio", durSec: 214, artColor: "#1d4ed8", artAccent: "#38bdf8" },
  { app: "RÁDIO LOFI PC", title: "Late Night Refactoring", artist: "Lofi Focus Stream (CC0)", durSec: 240, artColor: "#166534", artAccent: "#2ee0b6" },
];

const lpAlbumColorCache = new Map<string, { fill: string; accent: string }>();

/** Resolve cor dominante da capa do álbum (extraída via canvas quando `musicArtworkDataUrl` existe) com fallback por provedor. */
function resolveDesktopAlbumPalette(
  artworkDataUrl: string | null | undefined,
  provider: string,
  hasTrack: boolean,
): { fill: string; accent: string } {
  const safeArt = typeof artworkDataUrl === "string" && artworkDataUrl.startsWith("data:image/") ? artworkDataUrl : "";
  if (safeArt) {
    const key = `${safeArt.length}:${safeArt.slice(0, 72)}`;
    const cached = lpAlbumColorCache.get(key);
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
            // Seleciona pixel médio/vibrante ignorando pretos e brancos puros da capa.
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
            lpAlbumColorCache.set(key, { fill, accent });
            document.querySelectorAll<HTMLElement>(".gh-lp-vfx-brush").forEach((el) => {
              el.style.setProperty("--lp-vfx-a", hexColorToRgba(accent, 0.22));
              el.style.setProperty("--lp-vfx-b", hexColorToRgba(fill, 0.16));
            });
          } catch {
            // Canvas indisponível em JSDOM.
          }
        };
        img.src = safeArt;
      } catch {
        // Ignorado em ambiente sem DOM gráfico.
      }
    }
  }
  if (!hasTrack) return { fill: "#1a3030", accent: "#2ee0b6" };
  const pv = provider.toLowerCase();
  if (pv === "spotify") return { fill: "#14532d", accent: "#22c55e" };
  if (pv === "youtube_music" || pv.includes("youtube")) return { fill: "#7f1d1d", accent: "#f87171" };
  if (pv === "deezer") return { fill: "#4c1d95", accent: "#c084fc" };
  if (pv === "apple_music") return { fill: "#881337", accent: "#fb7185" };
  if (pv.includes("fl studio")) return { fill: "#7c2d12", accent: "#fb923c" };
  if (pv.includes("ableton")) return { fill: "#1e293b", accent: "#38bdf8" };
  if (pv.includes("mpc") || pv.includes("vlc") || pv.includes("media player")) return { fill: "#312e81", accent: "#818cf8" };
  return { fill: "#9a3412", accent: "#f59e0b" };
}

/** Estado de mídia local combinado entre telemetria real (`liveSignals`) e simulação interativa na prévia. */
export interface GadgetsPreviewMediaState {
  overrideActive: boolean;
  playing: boolean;
  trackIdx: number;
  posSec: number;
  volume: number;
  muted: boolean;
}

/** Estado efêmero da pré-visualização `780×360` e `ESP32-S3`. */
export interface GadgetsLivePreviewUiState {
  device: "android" | "esp32";
  overviewOpen: boolean;
  rotationPaused: boolean;
  companionBurstUntilMs: number;
  toastText: string;
  tick: number;
  media: GadgetsPreviewMediaState;
  weatherPicker?: WeatherPickerUiState;
  /** O rascunho ainda precisa ser salvo para comandar cartões com estado. */
  panelPendingSave?: boolean;
  /** Página selecionada no visor, inclusive ao renderizar cartões nas páginas vizinhas. */
  panelActivePageId?: string;
}

/** Escapa texto arbitrário antes de injetar em templates HTML da prévia sem risco de XSS.
 * @param value Valor bruto vindo do estado ou usuário (entrada).
 * @returns Texto seguro com entidades HTML escapadas.
 */
export function escapeHubHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Formata segundos inteiros em `m:ss` para mídia e timer Pomodoro no visor.
 * @param totalSec Duração em segundos (`>= 0`, entrada).
 * @returns Texto formatado `M:SS`.
 */
export function formatMinutesSeconds(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Converte `#RRGGBB` em expressão `rgba(...)` sólida para realce de bordas e brushes.
 * @param hex Cor hexadecimal de entrada.
 * @param alpha Opacidade entre `0` e `1`.
 * @returns String `rgba(r, g, b, alpha)` válida.
 */
export function hexColorToRgba(hex: string, alpha: number): string {
  const clean = String(hex || "#2ee0b6").replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean.padEnd(6, "0").slice(0, 6);
  const r = Number.parseInt(full.slice(0, 2), 16) || 46;
  const g = Number.parseInt(full.slice(2, 4), 16) || 224;
  const b = Number.parseInt(full.slice(4, 6), 16) || 182;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Resolve o spritesheet `96×96` oficial empacotado pelo Vite para o Companion no Hub móvel e `ESP32-S3`.
 * @param characterId Personagem escolhido (`tokibi_maguinho`, `tokibi_v5`, etc.).
 * @param outfitId Traje modular escolhido quando `characterId === "tokibi_maguinho"`.
 * @param anim Estado comportamental calculado pela Opção C.
 * @returns Especificação de spritesheet contendo URL Vite, quadros e colunas (`cols = 8`).
 */
export function resolveHubCompanionSheet(
  _characterId: string,
  outfitId: string,
  anim: GadgetsLiveCompanionAnim,
): CompanionSpriteSheetSpec {
  // Nori, Mochi e Susu permanecem desabilitados no momento; normalizamos para o Tokibi ativo.
  const safeChar: CompanionCharacterId = "tokibi_maguinho";
  const safeOutfit: CompanionOutfitId =
    outfitId === "musgo_relicario" || outfitId === "obsidiana_arcana" || outfitId === "carmesim_forja"
      ? outfitId
      : "marfim_solar";
  const stateId: CompanionStateId = anim;
  return getCharacterStageSheet(safeChar, stateId, 96, safeOutfit);
}

/** Desenha um sprite `1:1` no frame atual usando exatamente o spritesheet empacotado pelo Vite.
 * @param cfg Configuração atual do Hub (entrada).
 * @param anim Estado animado calculado (entrada).
 * @param tick Contador de animação `115 ms` (entrada).
 * @param sizePx Lado em pixels (`68`, `56`, `60` ou `44`).
 * @param badge Texto de etiqueta opcional para referência acessível.
 * @returns Marcação HTML `<span class="gh-lp-comp-sprite">` posicionada pixel-a-pixel.
 */
export function renderCompanionSpriteHtml(
  cfg: GadgetsPersistedConfig,
  anim: GadgetsLiveCompanionAnim,
  tick: number,
  sizePx: number,
  animOverride = "",
): string {
  const effectiveAnim = (animOverride || anim) as GadgetsLiveCompanionAnim;
  const spec = resolveHubCompanionSheet(cfg.general.companion.characterId, cfg.general.companion.outfitId, effectiveAnim);
  const cols = Math.max(1, spec.cols || 8);
  const rows = Math.max(1, Math.ceil(spec.frames / cols));
  const frm = tick % Math.max(1, spec.frames);
  const col = frm % cols;
  const row = Math.floor(frm / cols);
  const bgW = cols * sizePx;
  const bgH = rows * sizePx;
  return `<span class="gh-lp-comp-sprite" data-gh-comp-size="${sizePx}" data-gh-comp-anim="${escapeHubHtml(animOverride)}" style="width:${sizePx}px; height:${sizePx}px; background-image:url('${escapeHubHtml(spec.url)}'); background-size:${bgW}px ${bgH}px; background-position:${-(col * sizePx)}px ${-(row * sizePx)}px;"></span>`;
}

/** Avança o quadro de todas as instâncias `.gh-lp-comp-sprite` visíveis sem reconstruir a árvore DOM.
 * @param root Container raiz da aba Gadgets (entrada).
 * @param snapshot Snapshot mais recente do Hub (entrada).
 * @param ui Estado visual da prévia (entrada).
 * @param activePageId Página selecionada atualmente (entrada).
 */
export function syncHubCompanionSprites(
  root: HTMLElement,
  snapshot: GadgetsHubSnapshot,
  ui: GadgetsLivePreviewUiState,
  activePageId: string,
): void {
  const els = root.querySelectorAll<HTMLElement>(".gh-lp-comp-sprite");
  if (!els.length) return;
  const rulesPaused = Boolean(snapshot.rulesPausedUntilEpoch && snapshot.rulesPausedUntilEpoch * 1000 > Date.now());
  const burstActive = Date.now() < Math.max(ui.companionBurstUntilMs, snapshot.liveSignals.companionBurstUntilEpochMs || 0);
  const previewPlaying = ui.media.overrideActive ? ui.media.playing : null;
  const live = resolveLiveCompanionState(
    snapshot.config.general,
    snapshot.liveSignals,
    activePageId,
    snapshot.activeRuleIds,
    rulesPaused,
    burstActive,
    previewPlaying,
  );
  const quiet = live.anim === "dancing"
    ? resolveLiveCompanionState(snapshot.config.general, snapshot.liveSignals, activePageId, snapshot.activeRuleIds, rulesPaused, burstActive, false)
    : live;
  // Atualiza cada sprite visível na aba Gadgets recalculando offset de spritesheet 8×N.
  for (let i = 0; i < els.length; i += 1) {
    const el = els[i];
    const sz = Number(el.dataset.ghCompSize) || 68;
    const onCard = el.closest("[data-gh-comp-card]");
    const anim = onCard
      ? (onCard.getAttribute("data-gh-comp-card") === "false" ? quiet.anim : live.anim)
      : ((el.dataset.ghCompAnim as GadgetsLiveCompanionAnim) || live.anim);
    const spec = resolveHubCompanionSheet(snapshot.config.general.companion.characterId, snapshot.config.general.companion.outfitId, anim);
    const cols = Math.max(1, spec.cols || 8);
    const rows = Math.max(1, Math.ceil(spec.frames / cols));
    const frm = ui.tick % Math.max(1, spec.frames);
    const col = frm % cols;
    const row = Math.floor(frm / cols);
    if (el.dataset.ghCompSrc !== spec.url) {
      el.style.backgroundImage = `url("${spec.url}")`;
      el.dataset.ghCompSrc = spec.url;
    }
    el.style.backgroundSize = `${cols * sz}px ${rows * sz}px`;
    el.style.backgroundPosition = `${-(col * sz)}px ${-(row * sz)}px`;
  }
  root.querySelectorAll<HTMLElement>(".gh-lp-comp-tag, [data-gh-comp-badge]").forEach((tag) => {
    const badge = tag.closest('[data-gh-comp-card="false"]') ? quiet.badge : live.badge;
    if (tag.textContent !== badge) tag.textContent = badge;
  });
}

/** Retorna ícone vetorial SVG 16×16 nítido para as teclas de atalho sem depender de fontes de ícones.
 * @param iconKey Nome do ícone entre os 28 disponíveis em `GADGETS_SHORTCUT_ICONS` (entrada).
 * @param sizePx Lado em pixels (`14`..`24`).
 * @returns Marcação `<svg>` inline segura.
 */
export function renderShortcutIconSvg(iconKey: string, sizePx = 18): string {
  const paths: Record<string, string> = {
    terminal: `<rect x="2" y="3" width="12" height="10" rx="1.8"/><path d="M4.8 6.5L7 8.3l-2.2 1.8M8.5 10.2H11"/>`,
    monitor: `<rect x="2" y="2.5" width="12" height="8.5" rx="1.5"/><path d="M5.5 13.5h5M8 11v2.5"/>`,
    folder: `<path d="M2 4.5a1.2 1.2 0 0 1 1.2-1.2h3.1l1.2 1.4h5.3A1.2 1.2 0 0 1 14 5.9v6.2a1.2 1.2 0 0 1-1.2 1.2H3.2A1.2 1.2 0 0 1 2 12.1z"/>`,
    file: `<path d="M4 2h5.5L12.5 5v9H4z"/><path d="M9.5 2v3h3"/>`,
    globe: `<circle cx="8" cy="8" r="5.8"/><path d="M2.5 8h11M8 2.2c1.8 2 1.8 9.6 0 11.6M8 2.2c-1.8 2-1.8 9.6 0 11.6"/>`,
    headphones: `<path d="M3 10V8a5 5 0 0 1 10 0v2"/><rect x="2.5" y="9" width="2.5" height="4.2" rx="1"/><rect x="11" y="9" width="2.5" height="4.2" rx="1"/>`,
    note: `<rect x="3" y="2.5" width="10" height="11" rx="1.5"/><path d="M5.5 6h5M5.5 8.5h5M5.5 11h3"/>`,
    chat: `<path d="M2.5 3.5h11v7.5H6.5L3.5 13.5V11H2.5z"/>`,
    mail: `<rect x="2" y="3.5" width="12" height="9" rx="1.5"/><path d="M2.5 4.2L8 8.5l5.5-4.3"/>`,
    calendar: `<rect x="2.5" y="3" width="11" height="10.5" rx="1.5"/><path d="M2.5 6.5h11M5.5 2v2M10.5 2v2"/>`,
    clipboard: `<rect x="3.5" y="3" width="9" height="11" rx="1.5"/><rect x="6" y="1.8" width="4" height="2" rx=".8"/>`,
    settings: `<circle cx="8" cy="8" r="2.2"/><path d="M8 2.2v1.6M8 12.2v1.6M2.2 8h1.6M12.2 8h1.6M4 4l1.1 1.1M10.9 10.9L12 12M12 4l-1.1 1.1M5.1 10.9L4 12"/>`,
    scissors: `<circle cx="4.5" cy="4.8" r="1.8"/><circle cx="4.5" cy="11.2" r="1.8"/><path d="M6 5.8l7 5M6 10.2l7-5"/>`,
    chart: `<path d="M3 13V8M7 13V4.5M11 13V6.5M2 13h12"/>`,
    mute: `<path d="M2.5 6.5H5l3.5-3v9l-3.5-3H2.5z"/><path d="M10.8 6.2l3 3.6M13.8 6.2l-3 3.6"/>`,
    volume: `<path d="M2.5 6.5H5l3.5-3v9l-3.5-3H2.5z"/><path d="M10.8 5.8a3.2 3.2 0 0 1 0 4.4M12.6 4.2a5.5 5.5 0 0 1 0 7.6"/>`,
    moon: `<path d="M10.8 11.8A4.8 4.8 0 0 1 6 3.5a5.2 5.2 0 1 0 6.5 7.3 4.8 4.8 0 0 1-1.7 1z"/>`,
    lock: `<rect x="3.5" y="7" width="9" height="6.5" rx="1.5"/><path d="M5.5 7V5.2a2.5 2.5 0 0 1 5 0V7"/>`,
    rocket: `<path d="M9.5 2.5c2.2 0 4 1.8 4 4-1.5 3-3.5 5-6.5 6.5l-2-2C6.5 8 8.5 6 9.5 2.5z"/><circle cx="9.2" cy="6.6" r="1"/>`,
    git: `<circle cx="5" cy="4" r="1.5"/><circle cx="5" cy="12" r="1.5"/><circle cx="11" cy="7" r="1.5"/><path d="M5 5.5v5M5 5.5c2.5 0 4.5 1 6 1.5"/>`,
    bug: `<rect x="5" y="5" width="6" height="7" rx="3"/><path d="M6.2 4.5l-1.5-2M9.8 4.5l1.5-2M2.5 7.5h2.5M11 7.5h2.5"/>`,
    flask: `<path d="M6 2.5h4M7 2.5v3.2L3.5 12.2a1.2 1.2 0 0 0 1.1 1.6h6.8a1.2 1.2 0 0 0 1.1-1.6L9 5.7V2.5"/>`,
    wrench: `<path d="M10.5 3a3.2 3.2 0 0 0-3 4.3L3 11.8l1.2 1.2 4.5-4.5A3.2 3.2 0 0 0 13 5.5l-2 1.5-1.5-1.5z"/>`,
    cube: `<path d="M8 2L13.5 5v6L8 14 2.5 11V5z"/><path d="M2.5 5L8 8l5.5-3M8 8v6"/>`,
    gamepad: `<rect x="2" y="5" width="12" height="7" rx="3"/><path d="M5 8.5h2M6 7.5v2"/>`,
    camera: `<rect x="2.2" y="4.5" width="11.6" height="8" rx="1.6"/><circle cx="8" cy="8.5" r="2.2"/>`,
    star: `<path d="M8 2.2l1.8 3.6 4 .6-2.9 2.8.7 4-3.6-1.9-3.6 1.9.7-4-2.9-2.8 4-.6z"/>`,
    cat: `<path d="M4 12.5V5.5l2 1.8h4l2-1.8v7a2.5 2.5 0 0 1-2.5 1.5h-3A2.5 2.5 0 0 1 4 12.5z"/><circle cx="6.5" cy="9.5" r=".7"/><circle cx="9.5" cy="9.5" r=".7"/>`,
  };
  return `<svg width="${sizePx}" height="${sizePx}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[iconKey] || paths.terminal}</svg>`;
}

/** Retorna ícone SVG sintético por tipo de widget para o editor visual `Disposição 12×6`.
 * @param widgetType Chave canônica no catálogo oficial dos `132` widgets (entrada).
 * @returns Marcação `<svg>` 16×16 inline.
 */
export function getWidgetSvgIcon(widgetType: string): string {
  if (widgetType === "clock" || widgetType === "analog" || widgetType === "worldclock" || widgetType === "wordclock") {
    return `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="8" cy="8" r="6"/><path d="M8 4.5v3.8l2.5 1.5"/></svg>`;
  }
  if (widgetType === "media" || widgetType === "lyrics" || widgetType.startsWith("media-") || widgetType.startsWith("plex-") || widgetType === "radio") {
    return `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M6 12V4l7-1.5v8"/><circle cx="4.5" cy="12" r="1.8"/><circle cx="11.5" cy="10.5" r="1.8"/></svg>`;
  }
  if (widgetType === "stat" || widgetType === "chart" || widgetType === "spectrum") {
    return `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 12L5.5 7.5l3 2.5L14 4"/></svg>`;
  }
  if (widgetType === "gauge" || widgetType === "quotaring" || widgetType === "quotas" || widgetType === "codexbar") {
    return `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3.2 11.5a5.5 5.5 0 1 1 9.6 0"/><path d="M8 8l2.5-2.5"/></svg>`;
  }
  if (widgetType === "pomodoro" || widgetType === "timer" || widgetType === "stopwatch" || widgetType === "countdown") {
    return `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="8" cy="9" r="5"/><path d="M6 2h4M8 6.5V9l2 1"/></svg>`;
  }
  if (widgetType === "steam-playing" || widgetType === "steam" || widgetType === "steam-activity" || widgetType === "steam-library") {
    return `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4.5" width="12" height="7" rx="3.2"/><path d="M5 8h2.5M6.25 6.75v2.5"/><circle cx="10.7" cy="7.3" r="0.6" fill="currentColor"/><circle cx="12" cy="8.7" r="0.6" fill="currentColor"/></svg>`;
  }
  if (widgetType === "sessions" || widgetType === "github" || widgetType === "task-runner" || widgetType === "docker" || widgetType === "dev-servers") {
    return `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2.5" y="3" width="11" height="10" rx="2"/><path d="M5 6.5L7 8 5 9.5M8.5 9.5H11"/></svg>`;
  }
  if (widgetType === "shortcuts" || widgetType === "button" || widgetType === "app-dock" || widgetType === "pagebuttons") {
    return `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="3" width="5" height="4" rx="1"/><rect x="9" y="3" width="5" height="4" rx="1"/><rect x="2" y="9" width="5" height="4" rx="1"/><rect x="9" y="9" width="5" height="4" rx="1"/></svg>`;
  }
  if (widgetType === "companion") {
    return renderShortcutIconSvg("cat", 16);
  }
  return `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2.5" y="2.5" width="11" height="11" rx="2.5"/><path d="M5.5 8h5M8 5.5v5"/></svg>`;
}

/** Constrói miniatura SVG proporcional `12×6` para um modelo pronto de página.
 * @param tpl Especificação do modelo em `GADGETS_PAGE_TEMPLATES` (entrada).
 * @returns Marcação SVG da miniatura.
 */
export function renderTemplateThumbnailSvg(tpl: GadgetsPageTemplateSpec): string {
  if (!tpl.widgets.length) {
    return `<svg class="gh-tpl-thumb" viewBox="0 0 120 60" aria-hidden="true"><rect x="2" y="2" width="116" height="56" rx="4" fill="#030407" stroke="rgba(255,255,255,0.08)" stroke-dasharray="3 2"/><path d="M12 10h6M15 7v6" stroke="#2ee0b6" stroke-width="1.6" stroke-linecap="round"/></svg>`;
  }
  const rects = tpl.widgets
    .map((w) => {
      const rx = w.x * 10 + 1.4;
      const ry = w.y * 10 + 1.4;
      const rw = Math.max(4, w.w * 10 - 2.8);
      const rh = Math.max(4, w.h * 10 - 2.8);
      const cx = (rx + rw / 2).toFixed(1);
      const cy = (ry + rh / 2).toFixed(1);
      return `<rect x="${rx.toFixed(1)}" y="${ry.toFixed(1)}" width="${rw.toFixed(1)}" height="${rh.toFixed(1)}" rx="2" fill="#182030" stroke="rgba(255,255,255,0.18)" stroke-width="0.7"/><circle cx="${cx}" cy="${cy}" r="1.4" fill="#a4acbc"/>`;
    })
    .join("");
  return `<svg class="gh-tpl-thumb" viewBox="0 0 120 60" aria-hidden="true">${rects}</svg>`;
}

/** Retorna classe semântica CSS para chips de ondas (`Onda 1`, `Onda 2`, `Onda 3`).
 * @param waveLabel Texto da onda (entrada).
 * @returns Classe CSS `is-w1`, `is-w2` ou `is-w3`.
 */
export function waveBadgeClass(waveLabel: string): string {
  if (waveLabel.includes("Onda 1")) return "is-w1";
  if (waveLabel.includes("Onda 3")) return "is-w3";
  return "is-w2";
}

function renderLiveWidgetHtml(
  w: GadgetsWidgetPlacement,
  wIdx: number,
  snapshot: GadgetsHubSnapshot,
  ui: GadgetsLivePreviewUiState,
  activePageId: string,
  liveCompanion: { anim: GadgetsLiveCompanionAnim; badge: string },
): string {
  const markup = renderLiveWidgetMarkup(w, wIdx, snapshot, ui, activePageId, liveCompanion);
  // Atalhos têm cor escolhida pelo usuário, então não recebem a cor de destaque.
  const tinted = w.type === "shortcuts" ? markup : applyAccentToMarkup(markup, snapshot.config.general.display.accent);
  return scaleInlineFontSizes(tinted);
}

/** Monta a marcação do widget antes de aplicar cor de destaque e escala de fonte. */
function renderLiveWidgetMarkup(
  w: GadgetsWidgetPlacement,
  wIdx: number,
  snapshot: GadgetsHubSnapshot,
  ui: GadgetsLivePreviewUiState,
  activePageId: string,
  liveCompanion: { anim: GadgetsLiveCompanionAnim; badge: string },
): string {
  const cfg = snapshot.config;
  const sig = snapshot.liveSignals;
  const sys = snapshot.system;
  const hasRealTelemetry = sys.collectorBackend !== "initializing" && sys.collectedAtEpoch > 0;
  const styleSpan = `grid-column:${w.col + 1} / span ${w.w}; grid-row:${w.row + 1} / span ${w.h};`;
  if (w.type === "stack") {
    return `<div class="gh-lp-w gh-lp-card" style="${styleSpan}">${renderSmartStack(w, activePageId, escapeHubHtml, (layer) =>
      renderLiveWidgetMarkup(layer, wIdx, snapshot, ui, activePageId, liveCompanion))}</div>`;
  }
  const panel = renderPanelWidget(w, {
    view: snapshot.panelWidgets?.[activePageId]?.[w.id],
    focus: sig,
    shortcuts: w.type === "playlists" ? cfg.shortcuts : undefined,
    enabled: !ui.panelPendingSave,
    localEnabled: !ui.panelPendingSave && !w.id.startsWith("map_"),
    pages: cfg.pages,
    pageId: activePageId,
    activePageId: ui.panelActivePageId ?? activePageId,
    navigation: "gh-lp",
    escape: escapeHubHtml,
  });
  if (panel !== null) {
    return `<div class="gh-lp-w gh-lp-card" style="${styleSpan}" data-pw-widget="${escapeHubHtml(w.id)}">${panel}</div>`;
  }

  if (w.type === "clock") {
    return `<div class="gh-lp-w is-bare" style="${styleSpan}">${renderDigitalClock(w, {
      ...cfg.general.display,
      hostLabel: sig.hostLabel,
      appVersion: sig.appVersion,
      batteryPercent: sys.batteryPresent ? sys.batteryPercent : null,
      batteryCharging: sys.batteryCharging,
      quotas: sig.aiQuotas,
      quotaMode: cfg.general.ai?.quotaDisplay,
      weather: buildPreviewWeatherInput(cfg, sig),
      ritualDone: sig.ritualDone,
      ritualTotal: sig.ritualTotal,
      commitsToday: sig.devCommitsToday,
    }, "gh-lp", escapeHubHtml)}</div>`;
  }

  const telemetry = renderPanelTelemetry(w, { ...sys, pc: sig.pc }, "gh-lp", escapeHubHtml);
  if (telemetry !== null) {
    const variant = w.type === "stat" || w.type === "gauge" ? ` gh-lp-${w.type}` : "";
    return `<div class="gh-lp-w gh-lp-card${variant}" style="${styleSpan}">${telemetry}</div>`;
  }

  const audioCard = renderPanelAudio(w, sys.audio, hasReadings(sys), "gh-lp", escapeHubHtml);
  if (audioCard !== null) return `<div class="gh-lp-w gh-lp-card" style="${styleSpan}">${audioCard}</div>`;

  const mediaCard = renderPanelMedia(w, sig, undefined, "gh-lp", escapeHubHtml);
  if (mediaCard !== null) return `<div class="gh-lp-w gh-lp-card" style="${styleSpan}">${mediaCard}</div>`;

  const controlCard = renderPanelControl(w, {
    shortcuts: cfg.shortcuts, foregroundApp: sig.foregroundApp,
    displays: sys.displays, displayModes: sys.displayProfiles, powerPlans: sys.powerPlans,
  }, hasReadings(sys), "gh-lp", escapeHubHtml, renderShortcutIconSvg);
  if (controlCard !== null) {
    const bare = w.type === "button" || (w.type === "shortcuts" && w.w >= 8 && w.h >= 4);
    return `<div class="gh-lp-w ${bare ? "is-bare" : "gh-lp-card"}" style="${styleSpan}">${controlCard}</div>`;
  }

  const statusCard = renderPanelStatus(w, {
    phone: pushedPhoneBattery(snapshot.webhooks), system: sys, rules: cfg.rules, activeRuleIds: snapshot.activeRuleIds,
    rulesPausedUntilEpoch: snapshot.rulesPausedUntilEpoch, steam: sig.steamRuntime,
  }, hasReadings(sys), "gh-lp", escapeHubHtml);
  if (statusCard !== null) return `<div class="gh-lp-w gh-lp-card" style="${styleSpan}">${statusCard}</div>`;

  const pcCard = renderPanelPc(w, sig.pc, "gh-lp", escapeHubHtml);
  if (pcCard !== null) return `<div class="gh-lp-w gh-lp-card" style="${styleSpan}">${pcCard}</div>`;

  const inputCard = renderPanelInput(w, sig.pc, "gh-lp", escapeHubHtml);
  if (inputCard !== null) return `<div class="gh-lp-w gh-lp-card" style="${styleSpan}">${inputCard}</div>`;

  const steamCard = renderPanelSteam(w, sig.steamFriends, "gh-lp", escapeHubHtml);
  if (steamCard !== null) return `<div class="gh-lp-w gh-lp-card" style="${styleSpan}">${steamCard}</div>`;

  const musicCard = renderPanelMusic(w, sig.music, "gh-lp", escapeHubHtml);
  if (musicCard !== null) return `<div class="gh-lp-w gh-lp-card" style="${styleSpan}">${musicCard}</div>`;

  const deviceCard = renderPanelDevices(w, sig.devices, sig.images, "gh-lp", escapeHubHtml);
  if (deviceCard !== null) return `<div class="gh-lp-w gh-lp-card" style="${styleSpan}">${deviceCard}</div>`;

  const htmlCard = renderPanelHtml(w, "gh-lp", escapeHubHtml);
  if (htmlCard !== null) return `<div class="gh-lp-w gh-lp-card" style="${styleSpan}; padding:0; overflow:hidden${w.options?.transparent === "true" ? "; background:none; border-color:transparent; box-shadow:none" : ""}">${htmlCard}</div>`;

  const toolCard = renderPanelTools(w, sig.tools, "gh-lp", escapeHubHtml);
  if (toolCard !== null) return `<div class="gh-lp-w gh-lp-card" style="${styleSpan}">${toolCard}</div>`;

  const callCard = renderPanelCalls(w, sig.calls, "gh-lp", escapeHubHtml);
  if (callCard !== null) return `<div class="gh-lp-w gh-lp-card" style="${styleSpan}">${callCard}</div>`;

  const obsCard = renderPanelObs(w, sig.obs, "gh-lp", escapeHubHtml);
  if (obsCard !== null) return `<div class="gh-lp-w gh-lp-card" style="${styleSpan}">${obsCard}</div>`;

  const imageCard = renderPanelImage(w, sig.images, "gh-lp", escapeHubHtml);
  if (imageCard !== null) return `<div class="gh-lp-w gh-lp-card" style="${styleSpan}">${imageCard}</div>`;

  const webCard = renderPanelWeb(w, sig.web, "gh-lp", escapeHubHtml);
  if (webCard !== null) return `<div class="gh-lp-w gh-lp-card" style="${styleSpan}">${webCard}</div>`;

  const dataCard = renderPanelData(w, {
    pushed: snapshot.webhooks, notifications: snapshot.notifications,
    capture: { ...sys.audio, micName: sys.audio.defaultInputName, cameraInUse: sys.cameraInUse },
  }, hasReadings(sys), "gh-lp", escapeHubHtml);
  if (dataCard !== null) return `<div class="gh-lp-w gh-lp-card" style="${styleSpan}">${dataCard}</div>`;

  const timeCard = renderPanelTimeWidget(w, sig.weatherCity ?? "", escapeHubHtml);
  if (timeCard !== null) return `<div class="gh-lp-w gh-lp-card" style="${styleSpan}">${timeCard}</div>`;

  if (w.type === "weather" || w.type === "forecast") {
    const pad = w.w <= 4 && w.h <= 2 ? "8px 11px" : "10px 12px";
    const fcMode = lpOptStr(w, "mode", "hourly") === "daily" ? "daily" : "hourly";
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; padding:${pad};">
        ${renderWeatherForecastWidgetInnerHtml(buildPreviewWeatherInput(cfg, sig), {
          prefix: "gh-lp",
          widgetW: w.w,
          widgetH: w.h,
          isForecast: w.type === "forecast",
          forecastMode: fcMode,
          showFeelsLike: lpOptBool(w, "showFeelsLike", true),
          showHighLow: lpOptBool(w, "showHighLow", true),
          picker: ui.weatherPicker ?? makeInitialWeatherPickerState(),
        })}
      </div>
    `;
  }

  if (w.type === "media") {
    const tr = GADGETS_DEMO_TRACKS[ui.media.trackIdx % GADGETS_DEMO_TRACKS.length];
    const hasRealMusic = !ui.media.overrideActive && Boolean(sig.musicTitle && sig.musicTitle !== "Nada tocando");
    const isPlaying = ui.media.overrideActive ? ui.media.playing : sig.musicPlaying;
    const steamGame = (!ui.media.overrideActive && !hasRealMusic && !isPlaying && lpOptBool(w, "showSteamGame", true))
      ? (sig.steamRuntime?.activeGame ?? null)
      : null;

    if (steamGame) {
      const hasCover = typeof steamGame.coverDataUrl === "string" && steamGame.coverDataUrl.startsWith("data:image/");
      const hrs = steamGame.playtimeMinutes > 0
        ? `${(steamGame.playtimeMinutes / 60).toFixed(1).replace(".", ",")} h totais`
        : "Steam local";
      const liveMuted = sys.audio.masterMuted;
      const liveVol = liveMuted ? 0 : sys.audio.masterVolumePercent;
      const hwSub = hasRealTelemetry
        ? `GPU ${sys.gpuPercent}% · CPU ${sys.cpuPercent}%`
        : hrs;
      return `
        <div class="gh-lp-w gh-lp-card gh-lp-media" style="${styleSpan}; border-color:rgba(62,207,142,0.34);">
          <div class="gh-lp-media-top">
            <div class="gh-lp-art" style="background:#0f242c; border-color:rgba(62,207,142,0.52);">
              ${hasCover
                ? `<img src="${escapeHubHtml(steamGame.coverDataUrl)}" alt="" style="width:100%; height:100%; object-fit:cover; display:block;" />`
                : `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#3ecf8e" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="18" height="10" rx="5"/><path d="M7.5 12h3M9 10.5v3"/><circle cx="15.5" cy="11" r="0.8" fill="#3ecf8e"/><circle cx="17.5" cy="13" r="0.8" fill="#3ecf8e"/></svg>`}
            </div>
            <div style="min-width:0; display:grid; gap:2px;">
              <span style="font-size:10px; letter-spacing:0.12em; text-transform:uppercase; font-weight:700; color:#3ecf8e;">STEAM · ${escapeHubHtml(steamGame.stateLabel || "JOGANDO AGORA")}</span>
              <div style="font-size:17px; font-weight:700; line-height:1.18; color:#eef2f6; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHubHtml(steamGame.title)}</div>
              <span style="font-size:11.5px; color:#8a94a3; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHubHtml(hwSub)}</span>
            </div>
          </div>
          <div>
            <div class="gh-lp-bar"><div class="gh-lp-bar-track"><div class="gh-lp-bar-fill" style="width:100%; background:#3ecf8e;"></div></div></div>
            <div style="display:flex; justify-content:space-between; font-size:10px; color:#8a94a3; margin-top:2px;">
              <span>Sessão ${escapeHubHtml(formatMinutesSeconds(steamGame.sessionSec || 0))}</span>
              <span>${escapeHubHtml(hrs)}</span>
            </div>
          </div>
          <div class="gh-lp-media-ctrls">
            <span class="gh-lp-pill" style="border-color:rgba(62,207,142,0.38); color:#3ecf8e;">🎮 Partida ativa</span>
            <div class="gh-lp-vol-row">
              <button type="button" class="gh-lp-m-btn" style="width:28px; height:28px; color:${liveMuted ? "#e84a58" : "#8a94a3"};" data-gh-lp-wasapi-mute="${liveMuted ? "unmute" : "mute"}" aria-label="Silenciar"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 5 6 9H2v6h4l5 4V5z"/></svg></button>
              <input type="range" class="gh-lp-vol-range" id="gh-lp-wasapi-master-vol" min="0" max="100" value="${liveVol}" aria-label="Volume do PC" />
              <span id="gh-lp-vol-txt" style="font-size:11px; color:#8a94a3; width:24px; text-align:right;">${liveVol}</span>
            </div>
          </div>
        </div>
      `;
    }

    const isIdle = ui.media.overrideActive ? !ui.media.playing && ui.media.posSec === 0 : !sig.musicPlaying && !hasRealMusic;
    const realPalette = resolveDesktopAlbumPalette(sig.musicArtworkDataUrl, sig.musicProvider, hasRealMusic);
    const appName = ui.media.overrideActive ? tr.app : (sig.musicProvider ? sig.musicProvider.replace(/_/g, " ").toUpperCase() : "MÍDIA PC");
    const titleTxt = ui.media.overrideActive ? tr.title : sig.musicTitle;
    const subTxt = ui.media.overrideActive ? tr.artist : (sig.musicArtist || (sig.musicPlaying ? "Reproduzindo no PC" : "Pressione ▶ para testar ou inicie música"));
    const artFill = isIdle ? "#1a3030" : (ui.media.overrideActive ? tr.artColor : realPalette.fill);
    const artAccent = isIdle ? "#2ee0b6" : (ui.media.overrideActive ? tr.artAccent : realPalette.accent);
    const showCoverImg = !ui.media.overrideActive && typeof sig.musicArtworkDataUrl === "string" && sig.musicArtworkDataUrl.startsWith("data:image/");
    const pct = ui.media.overrideActive && tr.durSec > 0
      ? Math.min(100, Math.round((ui.media.posSec / tr.durSec) * 100))
      : (sig.musicDurSec && sig.musicDurSec > 0
        ? Math.min(100, Math.round(((sig.musicPosSec ?? 0) / sig.musicDurSec) * 100))
        : (isPlaying ? 46 : 0));
    const liveMuted = ui.media.overrideActive ? ui.media.muted : sys.audio.masterMuted;
    const liveVol = ui.media.overrideActive ? (ui.media.muted ? 0 : ui.media.volume) : (sys.audio.masterMuted ? 0 : sys.audio.masterVolumePercent);
    const controlsTopCls = cfg.general.display.controlsTop ? "is-controls-top" : "";
    return `
      <div class="gh-lp-w gh-lp-card gh-lp-media ${controlsTopCls}" style="${styleSpan}">
        <div class="gh-lp-media-top">
          <div class="gh-lp-art" style="background:${artFill}; border-color:${hexColorToRgba(artAccent, isIdle ? 0.22 : 0.48)};">
            ${showCoverImg
              ? `<img src="${escapeHubHtml(sig.musicArtworkDataUrl)}" alt="" style="width:100%; height:100%; object-fit:cover; display:block;" />`
              : `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="${escapeHubHtml(artAccent)}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`}
          </div>
          <div style="min-width:0; display:grid; gap:2px;">
            <span style="font-size:10px; letter-spacing:0.12em; text-transform:uppercase; font-weight:700; color:${escapeHubHtml(artAccent)};">${escapeHubHtml(appName)}</span>
            <div style="font-size:17px; font-weight:700; line-height:1.18; color:#eef2f6; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHubHtml(titleTxt)}</div>
            <span style="font-size:11.5px; color:#8a94a3; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHubHtml(subTxt)}</span>
          </div>
        </div>
        <div>
          <div class="gh-lp-bar" id="gh-lp-media-scrub" title="Clique na barra para avançar ou retroceder na mídia">
            <div class="gh-lp-bar-track"><div class="gh-lp-bar-fill" style="width:${pct}%;"><span class="gh-lp-bar-thumb"></span></div></div>
          </div>
          <div style="display:flex; justify-content:space-between; font-size:10px; color:#8a94a3; margin-top:2px;">
            <span>${ui.media.overrideActive
              ? formatMinutesSeconds(ui.media.posSec)
              : (sig.musicDurSec && sig.musicDurSec > 0
                ? `${formatMinutesSeconds(sig.musicPosSec ?? 0)} · ${escapeHubHtml(sys.audio.defaultOutputName)}`
                : (hasRealTelemetry ? escapeHubHtml(sys.audio.defaultOutputName) : "0:00"))}</span>
            <span>${ui.media.overrideActive
              ? formatMinutesSeconds(tr.durSec)
              : (sig.musicDurSec && sig.musicDurSec > 0
                ? formatMinutesSeconds(sig.musicDurSec)
                : (hasRealTelemetry ? `Pico ${sys.audio.masterPeakPercent}%` : "0:00"))}</span>
          </div>
        </div>
        <div class="gh-lp-media-ctrls">
          <button type="button" class="gh-lp-m-btn" data-gh-lp-media="prev" aria-label="Faixa anterior"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M6 6h2v12H6zm3.5 6 8.5 6V6z"/></svg></button>
          <button type="button" class="gh-lp-m-btn is-play" data-gh-lp-media="playpause" aria-label="${isPlaying ? "Pausar" : "Reproduzir"}">
            ${isPlaying
              ? `<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>`
              : `<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>`}
          </button>
          <button type="button" class="gh-lp-m-btn" data-gh-lp-media="next" aria-label="Próxima faixa"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M16 6h2v12h-2zM6 18l8.5-6L6 6z"/></svg></button>
          <div class="gh-lp-vol-row">
            <button type="button" class="gh-lp-m-btn" style="width:28px; height:28px; color:${liveMuted ? "#e84a58" : "#8a94a3"};" ${ui.media.overrideActive ? 'data-gh-lp-media="mute"' : `data-gh-lp-wasapi-mute="${liveMuted ? "unmute" : "mute"}"`} aria-label="Silenciar"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 5 6 9H2v6h4l5 4V5z"/></svg></button>
            <input type="range" class="gh-lp-vol-range" id="${ui.media.overrideActive ? "gh-lp-media-vol" : "gh-lp-wasapi-master-vol"}" min="0" max="100" value="${liveVol}" aria-label="Volume do PC" />
            <span id="gh-lp-vol-txt" style="font-size:11px; color:#8a94a3; width:24px; text-align:right;">${liveVol}</span>
          </div>
        </div>
      </div>
    `;
  }

  if (w.type === "volume") {
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:space-between;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="gh-lp-stat-lbl" style="color:#2ee0b6;">VOLUME PC</span>
          <strong style="font-size:14px;">${sys.audio.masterMuted ? "MUDO" : `${sys.audio.masterVolumePercent}%`}</strong>
        </div>
        <div style="font-size:10.5px; color:#8a94a3; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHubHtml(sys.audio.defaultOutputName)}</div>
        <div style="height:5px; border-radius:99px; background:rgba(255,255,255,0.08); overflow:hidden;"><div style="width:${sys.audio.masterPeakPercent}%; height:100%; background:#40d67e;"></div></div>
        <div style="display:flex; align-items:center; gap:6px;">
          <button type="button" class="gh-btn is-sm" data-gh-lp-wasapi-mute="${sys.audio.masterMuted ? "unmute" : "mute"}">${sys.audio.masterMuted ? "Ativar" : "Mudo"}</button>
          <input type="range" class="gh-lp-vol-range" id="gh-lp-wasapi-master-vol" min="0" max="100" value="${sys.audio.masterVolumePercent}" aria-label="Volume mestre Windows" />
        </div>
      </div>
    `;
  }

  if (w.type === "quotas" || w.type === "codexbar") {
    return `
      <div class="gh-lp-w is-bare" style="${styleSpan}">
        ${renderAiQuotasWidgetHtml({
          quotas: sig.aiQuotas,
          aiConfig: cfg.general.ai,
          options: w.options,
          nowEpoch: Math.floor(Date.now() / 1000),
          widgetType: w.type,
        })}
      </div>
    `;
  }

  if (w.type === "sessions") {
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:flex-start; gap:8px;">
        ${renderAiSessionsWidgetHtml({
          sessions: sig.aiSessions,
          options: w.options,
          commitsToday: sig.devCommitsToday,
          widgetW: w.w,
          nowEpoch: Math.floor(Date.now() / 1000),
        })}
      </div>
    `;
  }

  if (w.type === "github") {
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:flex-start; gap:8px;">
        ${renderGithubSummaryWidgetHtml(sig.githubSummary, w.options)}
      </div>
    `;
  }

  if (w.type === "companion") {
    const spSize = w.w >= 4 && w.h >= 3 ? 64 : 44;
    const reactMusic = lpOptBool(w, "reactMusic", true);
    const cardCompanion = !reactMusic && liveCompanion.anim === "dancing"
      ? resolveLiveCompanionState(cfg.general, sig, activePageId, snapshot.activeRuleIds, ui.rotationPaused, false, false)
      : liveCompanion;
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan} justify-content:space-between; border-color:rgba(46,224,182,0.34);" data-gh-comp-card="${reactMusic}">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
          <span style="font-size:9px; font-weight:700; color:#2ee0b6; text-transform:uppercase;">TOKIBI 1:1</span>
          ${lpOptBool(w, "showStatus", true) ? `<span class="gh-lp-comp-tag">${escapeHubHtml(cardCompanion.badge)}</span>` : ""}
        </div>
        <button type="button" data-gh-lp-companion="${escapeHubHtml(activePageId)}" style="border:0; background:transparent; padding:0; display:flex; align-items:center; justify-content:center; cursor:pointer; align-self:center;">
          ${renderCompanionSpriteHtml(cfg, cardCompanion.anim, ui.tick, spSize)}
        </button>
        <span style="font-size:9px; color:#8a94a3; text-align:center;">Toque para interagir</span>
      </div>
    `;
  }

  if (w.type === "quotaring") {
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; align-items:center; justify-content:space-between; text-align:center;">
        ${renderAiQuotaRingCardHtml({
          quotas: sig.aiQuotas,
          aiConfig: cfg.general.ai,
          options: w.options,
          nowEpoch: Math.floor(Date.now() / 1000),
        })}
      </div>
    `;
  }

  if (w.type === "sun") {
    return `<div class="gh-lp-w gh-lp-card" style="${styleSpan}; padding:10px 12px;">${renderSunCycleWidgetInnerHtml(buildPreviewWeatherInput(cfg, sig), {
      showDaylight: lpOptBool(w, "showDaylight", true),
      showMoon: lpOptBool(w, "showMoon", true),
    })}</div>`;
  }

  if (w.type === "air") {
    return `<div class="gh-lp-w gh-lp-card" style="${styleSpan}; padding:10px 12px;">${renderAirConditionsWidgetInnerHtml(buildPreviewWeatherInput(cfg, sig), {
      showHumidity: lpOptBool(w, "showHumidity", true),
    })}</div>`;
  }

  return renderLiveWidgetHtmlFooterFallback(w, styleSpan);
}

/** Opções de enquadramento, dispositivo e valores em rascunho aceitos pela prévia unitária do Mapa de Widgets. */
export interface SingleWidgetPreviewOptions {
  /** Mantém a cápsula aberta ao atualizar somente o conteúdo do visor. */
  expanded?: boolean;
  /** Estado opcional do exemplo local, sem conexão com comandos do Hub. */
  demo?: ReturnType<typeof createMapDemo>;
  /** Modo de câmera/hardware: `"focus"` amplia o widget, `"grid"` mostra a grade `12×6` completa e `"esp32"` simula o visor `480×320`. */
  mode?: "focus" | "grid" | "esp32";
  /** Dimensão usada ao renderizar: `"default"` (`w×h`) ou `"min"` (`minW×minH`). */
  sizeMode?: "default" | "min";
  /** Valores em rascunho de `widget.options` para refletir ajustes do usuário em tempo real na prévia. */
  previewOptions?: Record<string, string>;
}

/** Lê opção booleana persistida em `w.options` aplicando padrão quando não definida.
 * @param w Widget da grade `12×6` (entrada).
 * @param key Chave da opção consultada (entrada).
 * @param fallback Valor padrão booleano (entrada).
 * @returns Booleano efetivo.
 */
function lpOptBool(w: GadgetsWidgetPlacement, key: string, fallback: boolean): boolean {
  return readPanelBool(w.options?.[key], fallback);
}

/** Lê opção textual persistida em `w.options` preservando string vazia intencional quando configurada.
 * @param w Widget da grade `12×6` (entrada).
 * @param key Chave da opção consultada (entrada).
 * @param fallback Valor padrão textual (entrada).
 * @returns String efetiva.
 */
function lpOptStr(w: GadgetsWidgetPlacement, key: string, fallback: string): string {
  const raw = w.options?.[key];
  return typeof raw === "string" ? raw : fallback;
}

/** Renderiza cartão genérico de segurança para tipos futuros ainda não registrados no renderizador ao vivo.
 * @param w Posicionamento e metadados do widget na grade (entrada).
 * @param styleSpan Regra CSS `grid-column`/`grid-row` do bloco (entrada).
 * @returns Cartão HTML neutro com nome e dimensão do bloco.
 */
function renderLiveWidgetHtmlFooterFallback(w: GadgetsWidgetPlacement, styleSpan: string): string {
  const def = GADGETS_WIDGET_CATALOG.find((x) => x.type === w.type);
  const col = def?.cat === "Control Deck" ? "#e2bd83" : "#2ee0b6";
  return `
    <div class="gh-lp-w gh-lp-card" style="${styleSpan}">
      <span class="gh-lp-stat-lbl" style="color:${col};">${escapeHubHtml((def?.name || w.title).toUpperCase())}</span>
      <strong style="font-size:18px; font-weight:400;">${escapeHubHtml(w.sub || `${w.w}×${w.h}`)}</strong>
      <span class="gh-lp-stat-sub">${escapeHubHtml(def?.wave || "Tokibi Gadgets")}</span>
      <div class="gh-lp-stat-spark">${buildSparkSvg([{ color: col, points: [0.18, 0.30, 0.22, 0.36, 0.25, 0.40, 0.24, 0.32] }])}</div>
    </div>
  `;
}

/** Renderiza um único widget do catálogo na grade `12×6` ou no visor compacto `ESP32-S3` para a lateral do Mapa.
 * @param snapshot Snapshot completo atual do Hub (entrada).
 * @param item Metadados do item selecionado no catálogo (entrada).
 * @param ui Estado efêmero da prévia ao vivo (entrada).
 * @param options Modo de visualização e tamanho escolhido (`"default"` ou `"min"`, entrada).
 * @returns Marcação HTML do visor contendo o widget enquadrado em proporção real.
 */
export function renderSingleWidgetPreviewHtml(
  snapshot: GadgetsHubSnapshot,
  item: { type: string; name: string; desc: string; w: number; h: number; minW?: number; minH?: number; cat?: string; espFit?: string },
  ui: GadgetsLivePreviewUiState,
  options?: SingleWidgetPreviewOptions,
): string {
  const cfg = snapshot.config;
  const sig = snapshot.liveSignals;
  const mode = options?.mode ?? "focus";
  const useMin = options?.sizeMode === "min";
  const w = useMin ? item.minW ?? item.w : item.w;
  const h = useMin ? item.minH ?? item.h : item.h;
  const col = Math.floor((12 - w) / 2);
  const row = Math.floor((6 - h) / 2);
  const tone = widgetTone(item);
  const label = escapeHubHtml(item.name);
  const clock = readClockParts(cfg.general.display.hour12, false, cfg.general.display.language);
  const expanded = options?.expanded !== false;
  const screenClock = options?.demo ? mapDemoTime(options.demo) : `${clock.hh}:${clock.mm}`;
  const unsupported = mode === "esp32" && item.espFit !== "Compacto OK";
  let widget = "";
  if (!unsupported && (mode !== "focus" || expanded)) {
    if (options?.demo) {
      widget = renderMapExample(item, mode !== "focus" || useMin, options.demo);
    } else {
      const liveComp = resolveLiveCompanionState(cfg.general, sig, cfg.pages[0]?.id ?? "home",
        snapshot.activeRuleIds, Boolean(snapshot.rulesPausedUntilEpoch && snapshot.rulesPausedUntilEpoch * 1000 > Date.now()),
        false, null);
      const placement: GadgetsWidgetPlacement = {
        id: `map_${item.type}`, type: item.type, title: item.name, sub: `${w}×${h}`, col: 0, row: 0,
        w: mode === "esp32" ? Math.min(8, Math.max(4, w)) : w,
        h: mode === "esp32" ? Math.min(5, Math.max(2, h)) : h, options: { ...options?.previewOptions },
      };
      const liveUi = ui.media.overrideActive ? { ...ui, media: { ...ui.media, overrideActive: false } } : ui;
      const analogZone = item.type === "analog" ? lpOptStr(placement, "zone", "").trim() : "";
      const summary = item.type === "analog" && analogZone ? formatTimeZoneClock(new Date(), analogZone)
        : item.type === "clock" || item.type === "analog" ? screenClock
        : item.type === "weather" && sig.weatherTempC !== null
          ? formatWeatherTempValue(sig.weatherTempC, cfg.general.weather.temperatureUnit) : item.name;
      widget = `<div class="widget-shell gh-map-native" data-tone="${tone}">
        <div class="widget-art">${renderLiveWidgetHtml(placement, 0, snapshot, liveUi, cfg.pages[0]?.id ?? "home", liveComp)}</div>
        <div class="widget-brief"><strong>${escapeHubHtml(summary)}</strong><span>${w}×${h}</span></div>
      </div>`;
    }
  }

  if (mode === "esp32") {
    return `<div class="gh-map-stage gh-map-stage-esp" data-tone="${tone}">
      <div class="gh-map-device">
        <div class="gh-map-device-head"><time>${screenClock}</time><strong>${label}</strong><span>ESP32-S3</span></div>
        <div class="gh-map-device-screen">${unsupported ? `<div class="gh-map-unavailable">
          <strong>Ideal para a tela do celular</strong>
        </div>` : widget}</div>
      </div>
    </div>`;
  }

  if (mode === "grid") {
    return `<div class="gh-map-stage gh-map-stage-grid" data-tone="${tone}">
      <div class="gh-map-phone">
        <span class="gh-map-phone-camera" aria-hidden="true"></span>
        <div class="gh-map-phone-screen"><div class="gh-map-board" role="group" aria-label="Tela do celular deitado. O widget ocupa ${w} por ${h} células da grade 12 por 6.">
          <div class="gh-map-board-slot" style="grid-column:${col + 1}/span ${w};grid-row:${row + 1}/span ${h}">${widget}</div>
        </div></div>
      </div>
    </div>`;
  }

  const shape = w / h > 2.4 ? "wide" : w / h < .82 ? "tall" : "regular";
  return `<div class="gh-map-stage gh-map-stage-focus" data-tone="${tone}">
    <div class="gh-map-stage-status" aria-hidden="true"><time>${screenClock}</time><span>▰ ▰</span></div>
    <div class="gh-map-notch" data-shape="${shape}" data-minimum="${useMin}" data-expanded="${expanded}">
      <button type="button" class="gh-map-notch-trigger" data-gh-map-fold aria-expanded="${expanded}" aria-controls="gh-map-notch-content">
        <span class="gh-map-emblem" aria-hidden="true">${getWidgetSvgIcon(item.type)}</span>
        <span class="gh-map-notch-label"><strong>${label}</strong><small>${escapeHubHtml(item.cat ?? "")}</small></span>
        ${expanded ? "" : `<span class="gh-map-notch-summary">${escapeHubHtml(options?.demo ? mapDemoGlance(item, options.demo) : item.type === "clock" ? screenClock : item.name)}</span>`}
        <span aria-hidden="true">${expanded ? "⌃" : "⌄"}</span>
      </button>
      <div class="gh-map-notch-slot" id="gh-map-notch-content"${expanded ? "" : " hidden"}>${widget}</div>
    </div>
    <span class="gh-map-stage-scene">Enseada do Sonho</span>
  </div>`;
}

/** Renderiza a Pré-visualização AO VIVO em `780×360` escalonada ou no modo compacto `ESP32-S3 (480×320)`.
 * @param snapshot Snapshot completo atual do Hub (entrada).
 * @param page Página selecionada no editor/prévia (entrada).
 * @param ui Estado efêmero da prévia e simulação (entrada).
 * @returns Marcação HTML completa do bezel móvel ou `ESP32-S3`.
 */
export function renderLivePreviewDeviceHtml(
  snapshot: GadgetsHubSnapshot,
  page: GadgetsPageConfig,
  ui: GadgetsLivePreviewUiState,
): string {
  const cfg = snapshot.config;
  const sig = snapshot.liveSignals;
  const rulesPaused = Boolean(snapshot.rulesPausedUntilEpoch && snapshot.rulesPausedUntilEpoch * 1000 > Date.now());
  const burstActive = Date.now() < Math.max(ui.companionBurstUntilMs, snapshot.liveSignals.companionBurstUntilEpochMs || 0);
  const previewPlaying = ui.media.overrideActive ? ui.media.playing : null;
  const liveComp = resolveLiveCompanionState(
    cfg.general,
    sig,
    page.id,
    snapshot.activeRuleIds,
    rulesPaused,
    burstActive,
    previewPlaying,
  );

  if (ui.device === "esp32") {
    const clk = readClockParts(cfg.general.display.hour12, false);
    const sys = snapshot.system;
    const items = page.widgets.length ? page.widgets.slice(0, 4) : [{ type: "blank", title: "Grade vazia", sub: "Adicione widgets", id: "" }];
    const summarizeEsp = (it: { type?: string; title: string; sub: string; id?: string; options?: Record<string, string> }): { lbl: string; val: string } => {
      if (it.type === "stat") {
        const metric = panelMetrics({ ...it, id: it.id ?? "", type: "stat" })[0];
        if (metric === "gpu") return { lbl: "GPU", val: `${sys.gpuPercent}%` };
        if (metric === "ram") return { lbl: "RAM", val: `${sys.memoryUsedPercent}%` };
        if (metric === "net") return { lbl: "REDE", val: `${sys.netRxKbps} KB/s` };
        if (metric === "battery") return { lbl: "BATERIA", val: sys.batteryPercent === null ? "--" : `${sys.batteryPercent}%` };
        return { lbl: "CPU", val: `${sys.cpuPercent}%` };
      }
      if (it.type === "pomodoro") return { lbl: "FOCO", val: formatMinutesSeconds(sig.focusRemainingSec) };
      if (it.type === "sessions") return { lbl: "AGENTES IA", val: `${sig.devWorkingAgents} atv · ${sig.devWaitingAgents} esp` };
      if (it.type === "volume") return { lbl: "VOLUME", val: sys.audio.masterMuted ? "MUDO" : `${sys.audio.masterVolumePercent}%` };
      if (it.type === "weather" || it.type === "forecast") {
        const wxUnit = cfg.general.weather?.temperatureUnit || sig.weatherTemperatureUnit || "celsius";
        const t = sig.weatherTempC !== null ? formatWeatherTempValue(sig.weatherTempC, wxUnit, true) : "--°";
        return { lbl: "CLIMA", val: `${t} · ${sig.weatherCity || "Auto"}` };
      }
      return { lbl: it.title, val: it.sub };
    };
    return `
      <div class="gh-esp32-shell">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <strong style="font-size:14px;">${clk.hh}:${clk.mm} · ${escapeHubHtml(page.name)}</strong>
          <span style="font-size:10px; color:#2ee0b6;">ESP32-S3 · CPU ${sys.cpuPercent}% · RAM ${sys.memoryUsedPercent}%</span>
        </div>
        <div style="display:grid; grid-template-columns:1.8fr 1fr; gap:8px;">
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px;">
            ${items.map((w) => {
              const s = summarizeEsp(w);
              return `
                <div class="gh-m-card">
                  <span style="font-size:9.5px; color:#2ee0b6;">${escapeHubHtml(s.lbl)}</span>
                  <strong style="font-size:13px;">${escapeHubHtml(s.val)}</strong>
                </div>
              `;
            }).join("")}
          </div>
          <div class="gh-m-card" style="align-items:center; justify-content:space-between; border-color:rgba(46,224,182,0.45);">
            <span style="font-size:9.5px; color:#2ee0b6;">COMPANION 1:1</span>
            <button type="button" data-gh-lp-companion="${escapeHubHtml(page.id)}" style="border:0; background:transparent; padding:0; cursor:pointer; display:flex;">
              ${renderCompanionSpriteHtml(cfg, liveComp.anim, ui.tick, 60)}
            </button>
            <span class="gh-lp-comp-tag">${escapeHubHtml(liveComp.badge)}</span>
          </div>
        </div>
      </div>
    `;
  }

  const visiblePages = cfg.pages.filter((p) => p.shown !== false);
  const shownPages = visiblePages.length ? visiblePages : [page];
  const activeIdx = Math.max(0, shownPages.findIndex((p) => p.id === page.id));
  const d = cfg.general.display;
  const appStyle = resolveLiveAppearanceStyle(d);
  const usePageBar = d.pageBar === "bar";
  const barAutoCls = d.pageBar === "auto" ? "is-auto" : "";
  const barSideCls = d.pageBarSide === "left" ? "is-side-left" : (d.pageBarSide === "right" ? "is-side-right" : "");
  const tr = GADGETS_DEMO_TRACKS[ui.media.trackIdx % GADGETS_DEMO_TRACKS.length];
  const hasRealMusic = !ui.media.overrideActive && Boolean(sig.musicTitle && sig.musicTitle !== "Nada tocando");
  const musicOn = ui.media.overrideActive ? ui.media.playing : sig.musicPlaying;
  const realPalette = resolveDesktopAlbumPalette(sig.musicArtworkDataUrl, sig.musicProvider, hasRealMusic);
  const brushPalette = ui.media.overrideActive ? { fill: tr.artColor, accent: tr.artAccent } : realPalette;
  const hasAnyTrack = ui.media.overrideActive || musicOn || hasRealMusic;
  const brushA = !d.artTint
    ? "transparent"
    : (hasAnyTrack ? hexColorToRgba(brushPalette.accent, musicOn ? 0.22 : 0.14) : "rgba(46, 224, 182, 0.085)");
  const brushB = !d.artTint
    ? "transparent"
    : (hasAnyTrack ? hexColorToRgba(brushPalette.fill, musicOn ? 0.16 : 0.10) : "rgba(46, 224, 182, 0.04)");
  const orientNote = d.orientation === "portrait" ? " · Retrato" : (d.orientation === "auto" ? " · Auto" : "");

  const safeAppStyle = escapeHubHtml(appStyle);
  const panelUi = { ...ui, panelActivePageId: page.id };

  return `
    <div class="gh-lp-bezel" data-gh-lp-theme="${escapeHubHtml(d.theme)}" data-gh-lp-orient="${escapeHubHtml(d.orientation)}">
      <div class="gh-lp-screen" id="gh-lp-screen" style="${safeAppStyle}">
        <div class="gh-lp-viewport" id="gh-lp-viewport" style="${safeAppStyle}">
          <div class="gh-lp-vfx-brush" style="--lp-vfx-a:${brushA}; --lp-vfx-b:${brushB};" aria-hidden="true"></div>
          <div class="gh-lp-ptitle">${escapeHubHtml(page.icon || "◻")} ${escapeHubHtml(page.name)}${orientNote ? `<span style="color:#8a94a3; font-weight:500;">${orientNote}</span>` : ""}</div>
          <div class="gh-lp-pager" id="gh-lp-pager" style="transform:translateX(${-activeIdx * 780}px);">
            ${shownPages.map((pg) => {
              const hasCompWidget = pg.widgets.some((w) => w.type === "companion");
              const showOverlay = pg.companionMode !== "hidden" && !hasCompWidget;
              return `
                <section class="gh-lp-page" data-gh-lp-page="${escapeHubHtml(pg.id)}">
                  <div class="gh-lp-grid">
                    ${pg.widgets.length ? pg.widgets.map((w, idx) => renderLiveWidgetHtml(w, idx, snapshot, panelUi, pg.id, liveComp)).join("") : `
                      <div class="gh-lp-w gh-lp-card" style="grid-column:1 / -1; grid-row:1 / -1; align-items:center; justify-content:center; color:#8a94a3;">
                        <span>Página em branco · Adicione widgets ou escolha um modelo.</span>
                      </div>
                    `}
                  </div>
                  ${showOverlay ? `
                    <button type="button" class="${pg.companionMode === "corner" ? "gh-lp-comp-corner" : "gh-lp-comp-anchor"}" data-gh-lp-companion="${escapeHubHtml(pg.id)}" title="${escapeHubHtml(`Companion 1:1 · ${liveComp.badge}`)}">
                      ${renderCompanionSpriteHtml(cfg, liveComp.anim, ui.tick, pg.companionMode === "corner" ? 56 : 68)}
                      ${pg.companionMode === "anchored" ? `<span class="gh-lp-comp-tag">${escapeHubHtml(liveComp.badge)}</span>` : ""}
                    </button>
                  ` : ""}
                </section>
              `;
            }).join("")}
          </div>

          <div class="gh-lp-toast" id="gh-lp-toast" ${ui.toastText ? "" : "hidden"}>${escapeHubHtml(ui.toastText)}</div>

          <nav class="gh-lp-dots ${usePageBar ? "is-pagebar" : ""} ${barAutoCls} ${barSideCls} ${ui.rotationPaused ? "is-paused" : ""}" aria-label="Páginas na pré-visualização">
            ${shownPages.map((pg, idx) => `
              <button type="button" class="gh-lp-dot-btn" data-gh-lp-go="${escapeHubHtml(pg.id)}" aria-current="${idx === activeIdx ? "page" : "false"}" title="${escapeHubHtml(pg.name)}">
                <i></i>
                ${usePageBar ? `<span>${escapeHubHtml(pg.name)}</span>` : ""}
              </button>
            `).join("")}
            <button type="button" class="gh-lp-icon-btn" id="gh-lp-btn-all" aria-label="Todas as páginas">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/></svg>
            </button>
            <button type="button" class="gh-lp-icon-btn" id="gh-lp-btn-pause" aria-label="Pausar rotação" aria-pressed="${ui.rotationPaused}">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><path d="${ui.rotationPaused ? "M8 5v14l11-7z" : "M7 5h4v14H7zM13 5h4v14h-4z"}"/></svg>
            </button>
          </nav>

          <div class="gh-lp-overview" ${ui.overviewOpen ? "" : "hidden"}>
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <strong style="font-size:14px;">Todas as páginas (${shownPages.length})</strong>
              <button type="button" class="gh-btn is-sm" id="gh-lp-btn-ov-close">Fechar</button>
            </div>
            <div class="gh-lp-ov-grid">
              ${shownPages.map((pg, idx) => `
                <button type="button" class="gh-lp-ov-tile" data-gh-lp-ov="${escapeHubHtml(pg.id)}" aria-current="${pg.id === page.id ? "page" : "false"}">
                  <div style="display:flex; justify-content:space-between; font-size:11px;"><strong>${idx + 1}. ${escapeHubHtml(pg.name)}</strong><span>${pg.widgets.length}w</span></div>
                  <svg viewBox="0 0 120 60" width="100%" style="background:#05070a; border-radius:6px;" aria-hidden="true">
                    ${pg.widgets.map((w) => `<rect x="${(w.col * 10 + 1.5).toFixed(1)}" y="${(w.row * 10 + 1.5).toFixed(1)}" width="${Math.max(4, w.w * 10 - 3).toFixed(1)}" height="${Math.max(4, w.h * 10 - 3).toFixed(1)}" rx="2" fill="#182230" />`).join("")}
                  </svg>
                </button>
              `).join("")}
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

export { GADGETS_SHORTCUT_PRESETS };
