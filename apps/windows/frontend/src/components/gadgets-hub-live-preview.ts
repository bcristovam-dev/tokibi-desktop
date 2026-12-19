import type { CompanionCharacterId, CompanionOutfitId, CompanionStateId } from "../services/companion.js";
import {
  GADGETS_SHORTCUT_PRESETS,
  resolveLiveAppearanceStyle,
  resolveLiveCompanionState,
  sanitizeProcessIconDataUrl,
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
  renderAgendaSoonWidgetInnerHtml,
  renderAirConditionsWidgetInnerHtml,
  renderCalendarMonthWidgetInnerHtml,
  renderSunCycleWidgetInnerHtml,
  renderWeather3dIconHtml,
  renderWeatherForecastWidgetInnerHtml,
  type WeatherPickerUiState,
  type WeatherWidgetRenderInput,
} from "../state/calendar-weather.js";
import {
  renderAiQuotaRingCardHtml,
  renderAiQuotasWidgetHtml,
  renderAiSessionsWidgetHtml,
  renderGithubSummaryWidgetHtml,
} from "../state/ai-quotas.js";
import { formatWeatherTempValue } from "../state/weather.js";
import { getCharacterStageSheet, type CompanionSpriteSheetSpec } from "./companion-fantasy-assets.js";
import { mapDemoGlance, mapDemoTime, renderMapExample, widgetTone, type createMapDemo } from "./widget-map-demo.js";

/** Converte cor hexadecimal `#RRGGBB` em `rgba(r, g, b, alpha)` para realce sutil de monogramas de processo. */
function hexToProcRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) || 46;
  const g = parseInt(clean.slice(2, 4), 16) || 224;
  const b = parseInt(clean.slice(4, 6), 16) || 182;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Renderiza o ícone PNG `24×24` real do processo Windows ou fallback monograma determinístico. */
function renderDesktopProcessIconBadge(name: string, iconDataUrl: string | null | undefined): string {
  const safeUrl = sanitizeProcessIconDataUrl(iconDataUrl);
  if (safeUrl) {
    return `<span class="gh-lp-proc-ico"><img src="${escapeHubHtml(safeUrl)}" alt="" width="20" height="20" decoding="async" /></span>`;
  }
  const tones = ["#2ee0b6", "#58a6ff", "#a78bfa", "#f59e0b", "#ec4899", "#84cc16", "#38bdf8", "#fb7185"];
  let hash = 0;
  // Acumula os códigos do nome do executável para escolher cor fixa consistente ao monograma fallback.
  for (let i = 0; i < name.length; i += 1) {
    hash = ((hash << 5) - hash + name.charCodeAt(i)) | 0;
  }
  const tone = tones[Math.abs(hash) % tones.length];
  const initial = (name.trim().charAt(0) || "P").toUpperCase();
  return `<span class="gh-lp-proc-ico is-mono" style="background:${hexToProcRgba(tone, 0.16)}; border-color:${hexToProcRgba(tone, 0.42)}; color:${tone};">${escapeHubHtml(initial)}</span>`;
}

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
    city: sig.weatherCity || cfg.general.weather?.city || "São Paulo",
    region: sig.weatherRegion || cfg.general.weather?.region || "",
    countryCode: sig.weatherCountryCode || cfg.general.weather?.countryCode || "BR",
    temperatureUnit: cfg.general.weather?.temperatureUnit || sig.weatherTemperatureUnit || "celsius",
    forecastModel: sig.weatherForecastModel || cfg.general.weather?.forecastModel || "auto",
    tempC: sig.weatherTempC ?? null,
    apparentTempC: sig.weatherApparentTempC ?? null,
    highTempC: sig.weatherHighTempC ?? null,
    lowTempC: sig.weatherLowTempC ?? null,
    windKmh: sig.weatherWindKmh ?? 0,
    rainProbPercent: sig.weatherRainProbPercent ?? 0,
    humidityPercent: sig.weatherHumidityPercent ?? 0,
    condition: sig.weatherCondition || "partly_cloudy",
    label: sig.weatherLabel || "Clima local",
    errorCode: sig.weatherErrorCode ?? null,
    sunriseLabel: sig.weatherSunriseLabel || "",
    sunsetLabel: sig.weatherSunsetLabel || "",
    daylightLabel: sig.weatherDaylightLabel || "",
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

/** Renderiza grade compacta de botões de atalho filtrados para widgets `app-dock`, `hotkeys`, `macro-pad` e `project-launcher`.
 * @param styleSpan Posicionamento CSS `grid-column`/`grid-row` na grade `12×6`.
 * @param title Rótulo superior em maiúsculas do bloco.
 * @param color Cor hexadecimal de acento do cabeçalho.
 * @param keys Subconjunto de atalhos já filtrados.
 * @param cols Número de colunas na grade interna.
 * @returns Marcação HTML completa do widget.
 */
function renderShortcutFilteredDeckHtml(
  styleSpan: string,
  title: string,
  color: string,
  keys: GadgetsPersistedConfig["shortcuts"],
  cols: number,
): string {
  return `
    <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:flex-start; gap:6px; padding:10px 12px;">
      <span class="gh-lp-stat-lbl" style="color:${color};">${escapeHubHtml(title)} (${keys.length})</span>
      <div class="gh-lp-deck-grid cols-${cols}" style="flex:1;">
        ${keys.map((sk) => `
          <button type="button" class="gh-lp-deck-btn" data-gh-lp-sc="${escapeHubHtml(sk.id)}" aria-pressed="${sk.active}" style="border-color:${hexColorToRgba(sk.color, sk.active ? 0.85 : 0.35)};">
            <span style="line-height:0; color:${escapeHubHtml(sk.color)};">${renderShortcutIconSvg(sk.icon, 14)}</span>
            <span style="overflow:hidden; text-overflow:ellipsis;">${escapeHubHtml(sk.label)}</span>
          </button>
        `).join("") || `<span class="gh-lp-stat-sub">Sem atalhos correspondentes configurados.</span>`}
      </div>
    </div>
  `;
}

/** Renderiza grade uniforme de comandos fechados do Control Deck (`desktops`, `window-layouts`, `presentation`, `soundboard`).
 * @param styleSpan Posicionamento CSS `grid-column`/`grid-row` na grade `12×6`.
 * @param title Título superior exibido no widget.
 * @param color Cor hexadecimal de destaque.
 * @param buttons Lista de pares `[payloadDeck, labelVisible]`.
 * @param cols Quantidade de colunas (`2` ou `3`).
 * @returns Marcação HTML completa do card interativo.
 */
function renderDeckActionCardHtml(
  styleSpan: string,
  title: string,
  color: string,
  buttons: ReadonlyArray<readonly [string, string]>,
  cols: number,
): string {
  return `
    <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:space-between; gap:6px; padding:10px 12px;">
      <span class="gh-lp-stat-lbl" style="color:${color};">${escapeHubHtml(title)}</span>
      <div class="gh-lp-deck-grid cols-${cols}" style="flex:1;">
        ${buttons.map(([cmd, lbl]) => `
          <button type="button" class="gh-lp-deck-btn" data-gh-lp-deck="${escapeHubHtml(cmd)}">${escapeHubHtml(lbl)}</button>
        `).join("")}
      </div>
    </div>
  `;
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
  procSort: "ram" | "cpu";
  companionBurstUntilMs: number;
  toastText: string;
  tick: number;
  media: GadgetsPreviewMediaState;
  weatherPicker?: WeatherPickerUiState;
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
  // Atualiza cada sprite visível na aba Gadgets recalculando offset de spritesheet 8×N.
  for (let i = 0; i < els.length; i += 1) {
    const el = els[i];
    const sz = Number(el.dataset.ghCompSize) || 68;
    const anim = ((el.dataset.ghCompAnim as GadgetsLiveCompanionAnim) || live.anim);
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
    if (tag.textContent !== live.badge) tag.textContent = live.badge;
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

function buildLiveSparkSvg(color: string, pts: readonly number[]): string {
  const w = 220;
  const h = 44;
  const safePts = pts.length >= 2 ? pts : [pts[0] ?? 0.04, pts[0] ?? 0.04];
  const step = w / Math.max(1, safePts.length - 1);
  const coords: string[] = [];
  // Converte pontos normalizados em coordenadas poligonais para sparkline OLED inferior.
  for (let i = 0; i < safePts.length; i += 1) {
    const px = (i * step).toFixed(1);
    const py = ((1 - Math.max(0.02, Math.min(0.95, safePts[i]))) * (h - 8) + 4).toFixed(1);
    coords.push(`${px},${py}`);
  }
  const areaPts = `0,${h} ${coords.join(" ")} ${w},${h}`;
  return `<svg viewBox="0 0 ${w} ${h}" width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true"><polygon points="${areaPts}" fill="${color}" fill-opacity="0.12" /><polyline points="${coords.join(" ")}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>`;
}

/** Normaliza uma série histórica inteira para o intervalo visual `0.03..0.95` usado nos sparklines.
 * @param values Amostras numéricas ordenadas cronologicamente (entrada).
 * @param maxRef Teto máximo de referência (`100` para percentuais, ou pico automático, entrada).
 * @returns Vetor normalizado com pelo menos 2 pontos estáveis.
 */
function normalizeHistoryPoints(values: readonly number[], maxRef: number): number[] {
  if (!values.length) return [0.03, 0.03];
  const peak = Math.max(maxRef, ...values, 1);
  const out = values.map((v) => Math.max(0.03, Math.min(0.95, (v || 0) / peak)));
  return out.length === 1 ? [out[0], out[0]] : out;
}

/** Formata duração contínua do sistema em texto curto (`2d 04h`, `5h 18m` ou `14m`).
 * @param totalSeconds Tempo de atividade em segundos (entrada).
 * @returns String curta em PT-BR.
 */
function formatUptimeShort(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds || 0));
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const mins = Math.floor((s % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

/** Formata décimos de GiB inteiros vindos do backend (`1284` -> `128.4 GB`).
 * @param tenths Quantidade em décimos de GiB (entrada).
 * @returns Texto formatado com 1 casa decimal.
 */
function formatGbTenths(tenths: number): string {
  return `${(Math.max(0, tenths || 0) / 10).toFixed(1)} GB`;
}

function buildQuotaRingSvg(pct: number, color: string, pacePct: number, sizePx: number): string {
  const clamped = Math.max(0, Math.min(100, pct));
  const circ = 2 * Math.PI * 19;
  const offset = (circ * (1 - clamped / 100)).toFixed(2);
  let paceMark = "";
  if (pacePct >= 0) {
    const ang = (pacePct / 100) * 360;
    // Alinha o traço branco em 3h (+x) antes de girar -90deg para que 0% coincida exatamente no topo.
    paceMark = `<line x1="38.2" y1="22" x2="43.0" y2="22" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round" transform="rotate(${ang.toFixed(1)} 22 22)" />`;
  }
  return `
    <div class="gh-lp-meter-ring" style="position:relative; width:${sizePx}px; height:${sizePx}px; margin:0 auto;">
      <svg viewBox="0 0 44 44" width="${sizePx}" height="${sizePx}" style="transform:rotate(-90deg); overflow:visible;">
        <circle cx="22" cy="22" r="19" fill="none" stroke="rgba(255,255,255,0.09)" stroke-width="4.2" />
        ${clamped > 0 ? `<circle cx="22" cy="22" r="19" fill="none" stroke="${color}" stroke-width="4.2" stroke-linecap="round" stroke-dasharray="${circ.toFixed(2)}" stroke-dashoffset="${offset}" />` : ""}
        ${paceMark}
      </svg>
      <div class="gh-lp-meter-value" style="position:absolute; inset:0; display:flex; align-items:center; justify-content:center; font-size:${sizePx >= 76 ? 18 : 13.5}px; font-weight:500; color:#eef2f6;">
        ${clamped}<small style="font-size:0.6em; color:#8a94a3; margin-left:1px;">%</small>
      </div>
    </div>
  `;
}

/** Extrai componentes formatados de relógio e data conforme `hour12`, `showSeconds` e idioma escolhido.
 * @param hour12 `true` para formato 12h AM/PM; `false` para 24h (entrada).
 * @param showSeconds `true` para incluir segundos (entrada).
 * @param language Idioma preferido (`"pt-BR"` ou `"en"`, entrada).
 * @returns Partes formatadas do relógio e data localizada com fallback estático para JSDOM.
 */
function readClockParts(
  hour12: boolean,
  showSeconds: boolean,
  language = "pt-BR",
): { hh: string; mm: string; ss: string; ap: string; dimColon: boolean; dateStr: string } {
  const now = new Date();
  const rawH = now.getHours();
  const hh = hour12 ? String(rawH % 12 || 12) : String(rawH).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const ss = showSeconds ? String(now.getSeconds()).padStart(2, "0") : "";
  const ap = hour12 ? (rawH < 12 ? "AM" : "PM") : "";
  const locale = language === "en" ? "en-US" : "pt-BR";
  let dateStr = language === "en" ? "Monday, November 23" : "segunda-feira, 23 de novembro";
  try {
    dateStr = now.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" });
  } catch {
    // fallback estático seguro para JSDOM
  }
  return { hh, mm, ss, ap, dimColon: now.getSeconds() % 2 === 1, dateStr };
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

  if (w.type === "clock") {
    const clk = readClockParts(cfg.general.display.hour12, cfg.general.display.showSeconds, cfg.general.display.language);
    const compact = w.h <= 2 || w.w <= 4;
    const showStatusLine = !compact && lpOptBool(w, "status", true);
    const showDateLine = lpOptBool(w, "date", true);
    const showWxLine = !compact && lpOptBool(w, "weather", true);
    const wxUnit = cfg.general.weather?.temperatureUnit || sig.weatherTemperatureUnit || "celsius";
    const tempStr = sig.weatherTempC !== null ? formatWeatherTempValue(sig.weatherTempC, wxUnit) : "--°";
    const cityPlace = [sig.weatherCity || cfg.general.weather?.city || "São Paulo", sig.weatherRegion || ""].filter(Boolean).join(" · ");
    // Altura (px) das linhas além da hora; o CSS desconta isso para a hora encolher em vez de cortar o resto.
    const clockReserve = (showStatusLine ? 19 : 0) + (showDateLine ? 22 : 0) + (showWxLine ? 46 : 0) + (compact ? 6 : 0);
    const wxLabel = sig.weatherTempC !== null ? `${sig.weatherLabel} · ${cityPlace}` : `Clima em ${cityPlace}`;
    const batTxt = sys.batteryPresent && sys.batteryPercent !== null
      ? ` · Bat ${sys.batteryPercent}%${sys.batteryCharging ? " ⚡" : ""}`
      : "";
    return `
      <div class="gh-lp-w is-bare" style="${styleSpan}">
        <div class="gh-lp-clock-wrap" style="--clock-reserve:${clockReserve}px; ${compact ? "justify-content:flex-start; padding-top:4px;" : ""}">
          ${showStatusLine ? `
            <div class="gh-lp-status">
              <span class="gh-lp-status-dot"></span>
              <span>${escapeHubHtml(sig.hostLabel)}</span>
              <span style="color:#4b5563;">·</span>
              <span style="color:#93c5fd; font-weight:600;">↑ v${escapeHubHtml(sig.appVersion)}${escapeHubHtml(batTxt)} · Windows Onda 2</span>
            </div>
          ` : ""}
          <div class="gh-lp-clock-digits" style="${compact ? "--clock-max:48px; line-height:0.95;" : ""}">
            <span class="gh-lp-clock-hh">${clk.hh}</span><span class="gh-lp-clock-colon${clk.dimColon ? " is-dim" : ""}">:</span><span class="gh-lp-clock-mm">${clk.mm}</span>
            <span class="gh-lp-clock-sec">${clk.ss}</span>
            <span class="gh-lp-clock-ap">${clk.ap}</span>
          </div>
          ${showDateLine ? `<div class="gh-lp-date" style="${compact ? "font-size:12px; margin-top:4px;" : ""}">${escapeHubHtml(clk.dateStr)}</div>` : ""}
          ${showWxLine ? `
            <div class="gh-lp-wx">
              ${renderWeather3dIconHtml(sig.weatherCondition, "weather-icon--hero-sm")}
              <span class="gh-lp-wx-temp">${escapeHubHtml(tempStr)}</span>
              <div class="gh-lp-wx-meta">
                <span>${escapeHubHtml(wxLabel)}</span>
                <span style="color:#8a94a3;">Ritual: ${sig.ritualDone}/${sig.ritualTotal} · Commits: ${sig.devCommitsToday}</span>
              </div>
            </div>
          ` : ""}
        </div>
      </div>
    `;
  }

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

  if (w.type === "stat") {
    const hint = `${w.id} ${w.sub} ${w.title} ${w.options?.metric || ""}`.toLowerCase();
    let col = "#2ee0b6";
    let lbl = "CPU";
    let valMain = hasRealTelemetry ? String(sys.cpuPercent) : "--";
    let unit = "%";
    let sub = hasRealTelemetry
      ? `${sys.cpuBrand}${sys.cpuTempC !== null ? ` · ${sys.cpuTempC}°C` : ` · ${sys.cpuLogicalCores} threads`}`
      : "Aguardando coletor Windows";
    let pts = hasRealTelemetry ? normalizeHistoryPoints(sys.cpuHistory, 100) : [0.04, 0.04];

    if (hint.includes("gpu") || (!hint.includes("cpu") && !hint.includes("ram") && !hint.includes("rede") && !hint.includes("net") && wIdx === 3)) {
      col = "#84cc16";
      lbl = "GPU";
      valMain = hasRealTelemetry ? String(sys.gpuPercent) : "--";
      unit = "%";
      const vramUsedGb = (sys.gpuVramUsedMb / 1024).toFixed(1);
      const vramTotGb = (sys.gpuVramTotalMb / 1024).toFixed(1);
      sub = hasRealTelemetry
        ? `${sys.gpuName}${sys.gpuVramTotalMb > 0 ? ` · ${vramUsedGb}/${vramTotGb} GB VRAM` : ""}`
        : "Aguardando coletor DXGI/PDH";
      pts = hasRealTelemetry ? normalizeHistoryPoints(sys.gpuHistory, 100) : [0.04, 0.04];
    } else if (hint.includes("ram") || hint.includes("mem") || (!hint.includes("cpu") && !hint.includes("gpu") && !hint.includes("rede") && !hint.includes("net") && wIdx === 4)) {
      col = "#a78bfa";
      lbl = "RAM";
      valMain = hasRealTelemetry ? (sys.memoryUsedMb / 1024).toFixed(1) : "--";
      unit = "GB";
      const totGb = (sys.memoryTotalMb / 1024).toFixed(0);
      sub = hasRealTelemetry ? `${sys.memoryUsedPercent}% de ${totGb} GB em uso` : "Aguardando memória física";
      const ramPt = Math.max(0.05, Math.min(0.95, sys.memoryUsedPercent / 100));
      pts = [ramPt, ramPt, ramPt, ramPt];
    } else if (hint.includes("rede") || hint.includes("net") || wIdx === 5) {
      col = "#f59e0b";
      lbl = "REDE";
      valMain = hasRealTelemetry ? String(sys.netRxKbps) : "--";
      unit = "KB/s";
      const pingTxt = sys.pingHost
        ? (sys.pingOk && sys.pingMs !== null ? ` · ${sys.pingMs} ms` : ` · offline (${sys.pingHost})`)
        : "";
      sub = hasRealTelemetry ? `↑ ${sys.netTxKbps} KB/s · ${sys.netAdapterName}${pingTxt}` : "Aguardando tráfego de rede";
      pts = hasRealTelemetry ? normalizeHistoryPoints(sys.netHistoryKbps, 64) : [0.04, 0.04];
    }
    return `
      <div class="gh-lp-w gh-lp-card gh-lp-stat" style="${styleSpan}">
        <span class="gh-lp-stat-lbl" style="color:${col};">${lbl}</span>
        <div class="gh-lp-stat-val"><span>${escapeHubHtml(valMain)}</span><small>${unit}</small></div>
        <div class="gh-lp-stat-sub">${escapeHubHtml(sub)}</div>
        <div class="gh-lp-stat-spark">${buildLiveSparkSvg(col, pts)}</div>
      </div>
    `;
  }

  if (w.type === "gauge") {
    const hint = `${w.id} ${w.title} ${w.sub} ${w.options?.metric || ""}`.toLowerCase();
    let label = "CPU";
    let pct = sys.cpuPercent;
    let color = "#2ee0b6";
    if (hint.includes("gpu")) { label = "GPU"; pct = sys.gpuPercent; color = "#84cc16"; }
    else if (hint.includes("ram") || hint.includes("mem")) { label = "RAM"; pct = sys.memoryUsedPercent; color = "#a78bfa"; }
    else if (hint.includes("bat")) { label = "BATERIA"; pct = sys.batteryPercent ?? 100; color = "#40d67e"; }
    return `
      <div class="gh-lp-w gh-lp-card gh-lp-gauge" style="${styleSpan}; align-items:center; justify-content:space-between; text-align:center;">
        <span class="gh-lp-stat-lbl" style="color:${color};">${label}</span>
        ${buildQuotaRingSvg(pct, color, -1, 64)}
        <span class="gh-lp-stat-sub">${hasRealTelemetry ? "Telemetria Windows" : "Inicializando"}</span>
      </div>
    `;
  }

  if (w.type === "chart") {
    const hint = `${w.id} ${w.title} ${w.sub}`.toLowerCase();
    let lbl = "PROCESSADOR (CPU)";
    let main = hasRealTelemetry ? `${sys.cpuPercent}%` : "--%";
    let sub = hasRealTelemetry ? `${sys.cpuBrand} · ${sys.cpuLogicalCores} threads` : "Aguardando PDH/Win32";
    let col = "#2ee0b6";
    let pts = normalizeHistoryPoints(sys.cpuHistory, 100);
    if (hint.includes("gpu") || hint.includes("vídeo") || hint.includes("video")) {
      lbl = "PLACA DE VÍDEO (GPU)";
      main = hasRealTelemetry ? `${sys.gpuPercent}%` : "--%";
      sub = hasRealTelemetry ? `${sys.gpuName} · VRAM ${(sys.gpuVramUsedMb / 1024).toFixed(1)}/${(sys.gpuVramTotalMb / 1024).toFixed(1)} GB` : "Aguardando DXGI/PDH";
      col = "#84cc16";
      pts = normalizeHistoryPoints(sys.gpuHistory, 100);
    } else if (hint.includes("rede") || hint.includes("net")) {
      const pingInfo = sys.pingHost
        ? (sys.pingOk && sys.pingMs !== null ? ` · Ping ${sys.pingMs} ms` : ` · ${sys.pingHost} offline`)
        : "";
      lbl = `REDE · ${sys.netAdapterName.toUpperCase()}`;
      main = hasRealTelemetry ? `↓ ${sys.netRxKbps} · ↑ ${sys.netTxKbps} KB/s` : "-- KB/s";
      sub = hasRealTelemetry
        ? `${Math.max(1, sys.netHistoryKbps.length)} amostras (GetIfTable2)${pingInfo}`
        : "Aguardando IPHelper";
      col = "#f59e0b";
      pts = normalizeHistoryPoints(sys.netHistoryKbps, 64);
    }
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; padding:10px 12px; gap:4px;">
        <div style="display:flex; justify-content:space-between; align-items:baseline; gap:8px;">
          <span class="gh-lp-stat-lbl" style="color:${col};">${escapeHubHtml(lbl)}</span>
          <strong style="font-size:15px; color:#eef2f6;">${escapeHubHtml(main)}</strong>
        </div>
        <div class="gh-lp-stat-sub">${escapeHubHtml(sub)}</div>
        <div style="position:relative; flex:1; min-height:44px;">${buildLiveSparkSvg(col, pts)}</div>
      </div>
    `;
  }

  if (w.type === "meters") {
    const vramPct = sys.gpuVramTotalMb > 0 ? Math.min(100, Math.round((sys.gpuVramUsedMb / sys.gpuVramTotalMb) * 100)) : 0;
    const rows = [
      { lbl: `RAM ${(sys.memoryUsedMb / 1024).toFixed(1)}/${(sys.memoryTotalMb / 1024).toFixed(0)} GB`, pct: sys.memoryUsedPercent, col: "#a78bfa" },
      ...(sys.gpuVramTotalMb > 0 ? [{ lbl: `VRAM ${sys.gpuVramUsedMb}/${sys.gpuVramTotalMb} MB`, pct: vramPct, col: "#84cc16" }] : []),
      ...sys.disks.slice(0, 3).map((d) => ({
        lbl: `${d.mount} ${formatGbTenths(d.usedGbTenths)}/${formatGbTenths(d.totalGbTenths)}`,
        pct: d.usedPercent,
        col: d.usedPercent >= 88 ? "#e84a58" : "#2ee0b6",
      })),
    ];
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:flex-start; gap:5px; padding:10px 12px;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="gh-lp-stat-lbl" style="color:#a78bfa;">MEMÓRIA &amp; DISCOS</span>
          <span style="font-size:10px; color:#8a94a3;">Uptime: ${escapeHubHtml(formatUptimeShort(sys.uptimeSeconds))}</span>
        </div>
        <div style="display:grid; gap:5px;">
          ${rows.map((r) => `
            <div style="display:grid; gap:2px;">
              <div style="display:flex; justify-content:space-between; font-size:10px;"><span>${escapeHubHtml(r.lbl)}</span><strong style="color:${r.col};">${r.pct}%</strong></div>
              <div style="height:4px; border-radius:99px; background:rgba(255,255,255,0.08); overflow:hidden;"><div style="width:${r.pct}%; height:100%; background:${r.col};"></div></div>
            </div>
          `).join("")}
        </div>
      </div>
    `;
  }

  if (w.type === "gpu") {
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:space-between; padding:10px 12px;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="gh-lp-stat-lbl" style="color:#84cc16;">DETALHES DA GPU</span>
          <strong style="font-size:16px; color:#eef2f6;">${sys.gpuPercent}%</strong>
        </div>
        <div style="font-size:11.5px; font-weight:600; color:#eef2f6;">${escapeHubHtml(sys.gpuName)}</div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px; font-size:10px; color:#8a94a3;">
          <div>VRAM Dedicada:<br><strong style="color:#eef2f6;">${sys.gpuVramUsedMb} / ${sys.gpuVramTotalMb} MB</strong></div>
          <div>Mem. Compartilhada:<br><strong style="color:#eef2f6;">${sys.gpuSharedMb} MB</strong></div>
        </div>
        <div style="height:36px;">${buildLiveSparkSvg("#84cc16", normalizeHistoryPoints(sys.gpuHistory, 100))}</div>
      </div>
    `;
  }

  if (w.type === "topprocs" || w.type === "processes") {
    const procs = [...sys.topProcesses].sort((a, b) =>
      ui.procSort === "cpu"
        ? b.cpuPercentTenths - a.cpuPercentTenths || b.memoryMb - a.memoryMb
        : b.memoryMb - a.memoryMb || b.cpuPercentTenths - a.cpuPercentTenths,
    );
    const isFull = w.type === "processes" || (w.w >= 8 && w.h >= 4);
    const limit = isFull ? 24 : 5;
    const shown = procs.slice(0, limit);
    const maxVal = Math.max(
      1,
      ...shown.map((p) => (ui.procSort === "cpu" ? p.cpuPercentTenths : p.memoryMb)),
    );
    const ramTotGb = sys.memoryTotalMb ? Math.round(sys.memoryTotalMb / 1024) : 0;
    const ramUsedGb = sys.memoryUsedMb ? (sys.memoryUsedMb / 1024).toFixed(1) : "0.0";
    const summaryTxt = ui.procSort === "cpu"
      ? `CPU ${sys.cpuPercent}%`
      : (ramTotGb > 0 ? `RAM ${sys.memoryUsedPercent}% (${ramUsedGb}/${ramTotGb} GB)` : `RAM ${sys.memoryUsedPercent}%`);
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:flex-start; gap:6px; padding:10px 12px;">
        <div class="gh-lp-proc-head">
          <span class="gh-lp-stat-lbl" style="color:#58a6ff;">PROCESSOS (${procs.length})</span>
          <span class="gh-lp-proc-summary">${escapeHubHtml(summaryTxt)}</span>
          <div style="display:inline-flex; gap:4px;">
            <button type="button" class="gh-cat-chip" data-gh-lp-procsort="ram" aria-pressed="${ui.procSort === "ram"}" style="padding:2px 7px;">RAM</button>
            <button type="button" class="gh-cat-chip" data-gh-lp-procsort="cpu" aria-pressed="${ui.procSort === "cpu"}" style="padding:2px 7px;">CPU</button>
          </div>
        </div>
        <div class="gh-lp-proc-grid ${isFull ? "is-full" : ""}">
          ${shown.map((p) => {
            const val = ui.procSort === "cpu" ? p.cpuPercentTenths : p.memoryMb;
            const relPct = Math.max(2, Math.min(100, Math.round((val / maxVal) * 100)));
            return `
            <div class="gh-lp-proc-row">
              ${renderDesktopProcessIconBadge(p.name, p.iconDataUrl)}
              <span class="gh-lp-proc-name"><strong>${escapeHubHtml(p.name)}</strong>${p.instanceCount > 1 ? ` <small>×${p.instanceCount}</small>` : ""}</span>
              <span class="gh-lp-proc-mem ${ui.procSort === "ram" ? "is-primary" : ""}">${p.memoryMb} MB</span>
              <span class="gh-lp-proc-cpu ${ui.procSort === "cpu" ? "is-primary" : ""}">${(p.cpuPercentTenths / 10).toFixed(1)}%</span>
              <span class="gh-lp-proc-bar" aria-hidden="true"><i style="width:${relPct}%; background:${ui.procSort === "cpu" ? "#2ee0b6" : "#a78bfa"};"></i></span>
            </div>
          `;
          }).join("") || `<span class="gh-lp-stat-sub">Aguardando Toolhelp Windows...</span>`}
        </div>
        ${w.type === "processes" ? `<span style="font-size:9.5px; color:#8a94a3; flex-shrink:0;">Leitura nativa Onda 2 · Encerrar processo permanece bloqueado até Opt-in Onda 3.</span>` : ""}
      </div>
    `;
  }

  if (w.type === "volume" || w.type === "device-volume") {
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

  if (w.type === "microphone") {
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:space-between; ${sys.audio.micInUse ? "border-color:rgba(240,108,78,0.55);" : ""}">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="gh-lp-stat-lbl" style="color:${sys.audio.micInUse ? "#f06c4e" : "#58a6ff"};">MICROFONE</span>
          <span style="font-size:10px; font-weight:700; color:${sys.audio.micInUse ? "#f06c4e" : "#8a94a3"};">${sys.audio.micInUse ? "● EM USO" : (sys.audio.micMuted ? "MUDO" : "LIVRE")}</span>
        </div>
        <div style="font-size:11px; color:#eef2f6; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHubHtml(sys.audio.defaultInputName)}</div>
        <div style="height:5px; border-radius:99px; background:rgba(255,255,255,0.08); overflow:hidden;"><div style="width:${sys.audio.micPeakPercent}%; height:100%; background:#f06c4e;"></div></div>
        <div style="display:flex; align-items:center; gap:6px;">
          <button type="button" class="gh-btn is-sm" data-gh-lp-wasapi-mic-mute="${sys.audio.micMuted ? "unmute" : "mute"}" ${sys.audio.micAvailable ? "" : "disabled"}>${sys.audio.micMuted ? "Abrir Mic" : "Silenciar Mic"}</button>
          <input type="range" class="gh-lp-vol-range" data-gh-lp-wasapi-mic-vol="1" min="0" max="100" value="${sys.audio.micVolumePercent}" ${sys.audio.micAvailable ? "" : "disabled"} aria-label="Ganho do microfone" />
        </div>
      </div>
    `;
  }

  if (w.type === "panic-mute") {
    const bothMuted = sys.audio.masterMuted && (!sys.audio.micAvailable || sys.audio.micMuted);
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:space-between; align-items:center; text-align:center; ${bothMuted ? "border-color:#e84a58;" : ""}">
        <span class="gh-lp-stat-lbl" style="color:#e84a58;">SILÊNCIO DE EMERGÊNCIA</span>
        <button type="button" class="gh-btn ${bothMuted ? "is-mint" : "is-red"}" data-gh-lp-panic-mute="${bothMuted ? "unmute" : "mute"}">
          ${bothMuted ? "Restaurar Saída + Mic" : "Silenciar Saída + Mic"}
        </button>
        <span class="gh-lp-stat-sub">Controlado diretamente via WASAPI</span>
      </div>
    `;
  }

  if (w.type === "audio-meter" || w.type === "spectrum") {
    const bars = sys.audio.peakHistory.length ? sys.audio.peakHistory : [0, 0, 0, 0, 0, 0, 0, 0];
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:space-between;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="gh-lp-stat-lbl" style="color:#40d67e;">MEDIDOR WASAPI (L/R)</span>
          <span style="font-size:10.5px; color:#8a94a3;">L ${sys.audio.leftPeakPercent}% · R ${sys.audio.rightPeakPercent}%</span>
        </div>
        <div style="display:flex; align-items:flex-end; gap:4px; height:48px; padding:4px 0;">
          ${bars.map((v) => `<span style="flex:1; height:${Math.max(8, v)}%; border-radius:3px 3px 0 0; background:${v > 82 ? "#f06c4e" : "#2ee0b6"};"></span>`).join("")}
        </div>
        <span class="gh-lp-stat-sub">Picos reais recentes de ${escapeHubHtml(sys.audio.defaultOutputName)}</span>
      </div>
    `;
  }

  if (w.type === "audio-mixer" || w.type === "app-volume") {
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:flex-start; gap:6px; padding:10px 12px;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="gh-lp-stat-lbl" style="color:#58a6ff;">MIXER DE APLICATIVOS</span>
          <span style="font-size:10px; color:#8a94a3;">${sys.audio.appSessions.length} sessões</span>
        </div>
        <div style="display:grid; gap:5px; overflow:hidden;">
          ${sys.audio.appSessions.slice(0, 4).map((sess) => `
            <div style="display:grid; grid-template-columns:minmax(0,1fr) 74px 44px; gap:6px; align-items:center; font-size:10.5px;">
              <span style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${sess.active ? "🔊 " : ""}${escapeHubHtml(sess.appName)}</span>
              <input type="range" class="gh-lp-vol-range" data-gh-lp-app-vol="${escapeHubHtml(sess.sessionKey)}" min="0" max="100" value="${sess.volumePercent}" aria-label="Volume de ${escapeHubHtml(sess.appName)}" />
              <button type="button" class="gh-btn is-sm" data-gh-lp-app-mute="${escapeHubHtml(sess.sessionKey)}" data-gh-muted="${sess.muted ? "0" : "1"}">${sess.muted ? "Mudo" : `${sess.volumePercent}%`}</button>
            </div>
          `).join("") || `<span class="gh-lp-stat-sub">Nenhuma sessão de áudio ativa no momento.</span>`}
        </div>
      </div>
    `;
  }

  if (w.type === "audio-outputs" || w.type === "audio-inputs") {
    const list = w.type === "audio-outputs" ? sys.audio.outputs : sys.audio.inputs;
    const title = w.type === "audio-outputs" ? "SAÍDAS DE ÁUDIO" : "ENTRADAS DE ÁUDIO";
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:flex-start; gap:5px; padding:10px 12px;">
        <span class="gh-lp-stat-lbl" style="color:#2ee0b6;">${title} (${list.length})</span>
        <div style="display:grid; gap:4px; overflow:hidden;">
          ${list.slice(0, 4).map((ep) => `
            <div style="display:grid; grid-template-columns:minmax(0,1fr) 68px 46px; gap:6px; align-items:center; font-size:10.5px;">
              <span style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${ep.isDefault ? "★ " : ""}${escapeHubHtml(ep.name)}</span>
              <input type="range" class="gh-lp-vol-range" data-gh-lp-dev-vol="${escapeHubHtml(ep.id)}" min="0" max="100" value="${ep.volumePercent}" aria-label="Volume ${escapeHubHtml(ep.name)}" />
              <button type="button" class="gh-btn is-sm" data-gh-lp-dev-mute="${escapeHubHtml(ep.id)}" data-gh-muted="${ep.muted ? "0" : "1"}">${ep.muted ? "Mudo" : `${ep.volumePercent}%`}</button>
            </div>
          `).join("") || `<span class="gh-lp-stat-sub">Nenhum dispositivo detectado via WASAPI.</span>`}
        </div>
      </div>
    `;
  }

  if (w.type === "brightness") {
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:flex-start; gap:6px; padding:10px 12px;">
        <span class="gh-lp-stat-lbl" style="color:#f4a83e;">BRILHO DAS TELAS (${sys.displays.length})</span>
        <div style="display:grid; gap:5px; overflow:hidden;">
          ${sys.displays.slice(0, 3).map((disp) => `
            <div style="display:grid; gap:2px;">
              <div style="display:flex; justify-content:space-between; font-size:10.5px;">
                <span style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHubHtml(disp.name)}</span>
                <span style="color:#f4a83e;">${disp.supportsControl ? `${disp.brightnessPercent}% (${escapeHubHtml(disp.backend)})` : "Leitura"}</span>
              </div>
              <input type="range" class="gh-lp-vol-range" data-gh-lp-brightness="${escapeHubHtml(disp.monitorId)}" min="0" max="100" value="${disp.brightnessPercent}" ${disp.supportsControl ? "" : "disabled"} aria-label="Brilho ${escapeHubHtml(disp.name)}" />
            </div>
          `).join("") || `<span class="gh-lp-stat-sub">Aguardando monitores DDC/CI ou WMI.</span>`}
        </div>
      </div>
    `;
  }

  if (w.type === "batteries" || w.type === "chargecare" || w.type === "battery") {
    const pct = sys.batteryPercent ?? 100;
    const statusTxt = !sys.batteryPresent
      ? "Desktop na tomada (AC)"
      : sys.batteryCharging
        ? "Carregando"
        : (sys.acOnline ? "AC conectada" : "Em bateria");
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:space-between;">
        <span class="gh-lp-stat-lbl" style="color:#40d67e;">ENERGIA &amp; BATERIA</span>
        <strong style="font-size:22px; font-weight:400;">${sys.batteryPresent ? `${pct}%` : "AC"}</strong>
        <span class="gh-lp-stat-sub">${escapeHubHtml(statusTxt)} · Ocioso ${sys.idleSeconds}s</span>
      </div>
    `;
  }

  if (w.type === "power-plans") {
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:flex-start; gap:6px; padding:10px 12px;">
        <span class="gh-lp-stat-lbl" style="color:#f4a83e;">PLANOS DE ENERGIA (${sys.powerPlans.length})</span>
        <div style="display:flex; flex-wrap:wrap; gap:6px;">
          ${sys.powerPlans.slice(0, 4).map((pl) => `
            <button type="button" class="gh-cat-chip" data-gh-lp-power-plan="${escapeHubHtml(pl.guid)}" aria-pressed="${pl.active}" style="padding:5px 9px;">
              ${pl.active ? "● " : ""}${escapeHubHtml(pl.name)}
            </button>
          `).join("") || `<span class="gh-lp-stat-sub">Aguardando esquemas ` + "`powrprof`" + `.</span>`}
        </div>
      </div>
    `;
  }

  if (w.type === "rules" || w.type === "onair") {
    const liveCount = snapshot.activeRuleIds.length;
    const onAir = sys.audio.micInUse;
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:space-between; ${onAir && w.type === "onair" ? "border-color:#e84a58;" : ""}">
        <span class="gh-lp-stat-lbl" style="color:${onAir ? "#e84a58" : "#2ee0b6"};">${w.type === "onair" ? "NO AR (MICROFONE)" : "REGRAS AO VIVO"}</span>
        <strong style="font-size:20px; font-weight:500;">${w.type === "onair" ? (onAir ? "ON AIR" : "LIVRE") : `${liveCount} ativa(s)`}</strong>
        <span class="gh-lp-stat-sub">${w.type === "onair" ? escapeHubHtml(sys.audio.defaultInputName) : `${cfg.rules.length} configuradas no Core`}</span>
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

  if (w.type === "shortcuts") {
    const fullDeck = w.w >= 8 && w.h >= 4;
    const keys = cfg.shortcuts.slice(0, fullDeck ? 12 : 8);
    return `
      <div class="gh-lp-w ${fullDeck ? "is-bare" : "gh-lp-card"}" style="${styleSpan}">
        ${fullDeck ? "" : `<div style="display:flex; justify-content:space-between;"><span style="font-size:9.5px; font-weight:700; color:#58a6ff;">ATALHOS (${cfg.shortcuts.length})</span><span style="font-size:9.5px; color:#8a94a3;">Toque para validar</span></div>`}
        <div style="display:grid; grid-template-columns:repeat(4, minmax(0, 1fr)); ${fullDeck ? "grid-template-rows:repeat(3, minmax(0, 1fr)); height:100%;" : ""} gap:${fullDeck ? "8px" : "6px"};">
          ${keys.map((sk) => `
            <button type="button" data-gh-lp-sc="${escapeHubHtml(sk.id)}" style="border-radius:14px; background:${hexColorToRgba(sk.color, sk.active ? 0.24 : 0.1)}; border:1px solid ${hexColorToRgba(sk.color, sk.active ? 0.8 : 0.38)}; padding:7px 5px; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:5px; color:#eef2f6; cursor:pointer; font:inherit;">
              <span style="line-height:0;">${renderShortcutIconSvg(sk.icon, fullDeck ? 18 : 14)}</span>
              <span style="font-size:${fullDeck ? "11.5px" : "9.5px"}; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:100%;">${escapeHubHtml(sk.label)}</span>
            </button>
          `).join("")}
        </div>
      </div>
    `;
  }

  if (w.type === "sessions") {
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:flex-start; gap:8px;">
        ${renderAiSessionsWidgetHtml({
          sessions: sig.aiSessions,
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
        ${renderGithubSummaryWidgetHtml(sig.githubSummary)}
      </div>
    `;
  }

  if (w.type === "pomodoro") {
    const focusMin = lpOptNum(w, "focus", 25);
    const breakMin = lpOptNum(w, "break", 5);
    const isRunning = sig.focusPhase !== "idle" && sig.focusRemainingSec > 0;
    const shownTime = isRunning ? formatMinutesSeconds(sig.focusRemainingSec) : `${String(focusMin).padStart(2, "0")}:00`;
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}">
        <span class="gh-lp-stat-lbl" style="color:#f06c4e;">FOCO · ${escapeHubHtml(sig.focusPhase.toUpperCase())}</span>
        <strong style="font-size:26px; font-weight:300;">${shownTime}</strong>
        <span class="gh-lp-stat-sub">${escapeHubHtml(sig.focusIntention || `${focusMin}m foco · ${breakMin}m pausa`)}</span>
      </div>
    `;
  }

  if (w.type === "checklist") {
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}">
        <span class="gh-lp-stat-lbl" style="color:#40d67e;">RITUAL DIÁRIO</span>
        <strong style="font-size:24px; font-weight:400;">${sig.ritualDone} / ${sig.ritualTotal}</strong>
        <span class="gh-lp-stat-sub">Conclusões de hoje sincronizadas do Core</span>
      </div>
    `;
  }

  if (w.type === "push") {
    const hit = snapshot.webhooks[0] || { key: "demo", valueDisplay: "--", unit: "", sub: "sem dados", updatedAt: "" };
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}">
        <span class="gh-lp-stat-lbl" style="color:#2ee0b6;">PUSH (${escapeHubHtml(hit.key)})</span>
        <strong style="font-size:22px; font-weight:400;">${escapeHubHtml(hit.valueDisplay)}${escapeHubHtml(hit.unit)}</strong>
        <span class="gh-lp-stat-sub">${escapeHubHtml(hit.sub || hit.updatedAt)}</span>
      </div>
    `;
  }

  if (w.type === "inbox") {
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}">
        <span class="gh-lp-stat-lbl" style="color:#f4a83e;">NOTIFICAÇÕES (${snapshot.notifications.length})</span>
        <div style="display:grid; gap:4px;">
          ${snapshot.notifications.slice(0, 3).map((n) => `
            <div style="padding:4px 7px; border-radius:7px; background:#090c12; border:1px solid rgba(255,255,255,0.06); font-size:10px;">
              <strong>${escapeHubHtml(n.title)}</strong> · <span style="color:#8a94a3;">${escapeHubHtml(n.text)}</span>
            </div>
          `).join("")}
        </div>
      </div>
    `;
  }

  if (w.type === "companion") {
    const spSize = w.w >= 4 && w.h >= 3 ? 64 : 44;
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan} justify-content:space-between; border-color:rgba(46,224,182,0.34);">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
          <span style="font-size:9px; font-weight:700; color:#2ee0b6; text-transform:uppercase;">TOKIBI 1:1</span>
          <span class="gh-lp-comp-tag">${escapeHubHtml(liveCompanion.badge)}</span>
        </div>
        <button type="button" data-gh-lp-companion="${escapeHubHtml(activePageId)}" style="border:0; background:transparent; padding:0; display:flex; align-items:center; justify-content:center; cursor:pointer; align-self:center;">
          ${renderCompanionSpriteHtml(cfg, liveCompanion.anim, ui.tick, spSize)}
        </button>
        <span style="font-size:9px; color:#8a94a3; text-align:center;">Toque para interagir</span>
      </div>
    `;
  }

  if (w.type === "lyrics") {
    const lines = sig.lyricsLines || [];
    const curMs = (sig.musicPosSec ?? 0) * 1000;
    let activeLineIdx = -1;
    // Percorre linhas sincronizadas pelo timestamp LRC identificando o verso atual até o tempo tocado.
    for (let i = 0; i < lines.length; i += 1) {
      const t = lines[i].timeMs;
      if (typeof t === "number" && t <= curMs) activeLineIdx = i;
    }
    const startIdx = Math.max(0, activeLineIdx >= 0 ? activeLineIdx - 1 : 0);
    const windowLines = lines.slice(startIdx, startIdx + 6);
    const statusMap: Record<string, string> = {
      idle: "Toque uma música no PC para carregar a letra",
      searching: "Buscando letra sincronizada (lrclib)...",
      instrumental: "Faixa instrumental detectada",
      unavailable: "Letra indisponível para esta faixa",
    };
    const emptyMsg = statusMap[sig.lyricsStatus || "idle"] || "Sem letra ativa";
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:flex-start; gap:6px; padding:10px 12px;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
          <span class="gh-lp-stat-lbl" style="color:#b280ff;">LETRAS SINCRONIZADAS</span>
          <span style="font-size:10px; color:#8a94a3; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHubHtml(sig.musicTitle || "Mídia PC")}</span>
        </div>
        <div class="gh-lp-lyrics-box">
          ${windowLines.length
            ? windowLines.map((ln, idx) => `
              <div class="gh-lp-lyric-line ${(startIdx + idx) === activeLineIdx ? "is-active" : ""}">
                ${escapeHubHtml(ln.text)}
              </div>
            `).join("")
            : `<span class="gh-lp-stat-sub" style="margin-top:4px;">${escapeHubHtml(emptyMsg)}</span>`}
        </div>
      </div>
    `;
  }

  if (w.type === "button") {
    const optId = typeof w.options?.id === "string" ? w.options.id : "";
    const sk = cfg.shortcuts.find((s) => s.id === optId) || cfg.shortcuts[0];
    if (!sk) {
      return `
        <div class="gh-lp-w gh-lp-card" style="${styleSpan}; align-items:center; justify-content:center;">
          <span class="gh-lp-stat-sub gh-lp-shortcut-empty">Configure ao menos 1 atalho para Botão grande</span>
        </div>
      `;
    }
    const showLabel = String(w.options?.showLabel ?? "") !== "false";
    return `
      <button type="button" class="gh-lp-w gh-lp-card" data-gh-lp-sc="${escapeHubHtml(sk.id)}" style="${styleSpan}; align-items:center; justify-content:center; gap:7px; background:${hexColorToRgba(sk.color, sk.active ? 0.25 : 0.12)}; border-color:${hexColorToRgba(sk.color, sk.active ? 0.88 : 0.45)}; cursor:pointer;">
        <span style="line-height:0; color:${escapeHubHtml(sk.color)};">${renderShortcutIconSvg(sk.icon, 26)}</span>
        ${showLabel ? `<strong style="font-size:12.5px; color:#eef2f6;">${escapeHubHtml(sk.label)}</strong>` : ""}
      </button>
    `;
  }

  if (w.type === "app-dock" || w.type === "hotkeys" || w.type === "macro-pad" || w.type === "project-launcher") {
    const rawIds = w.options?.ids as unknown;
    const optIds = Array.isArray(rawIds)
      ? rawIds.map((x) => String(x))
      : String(rawIds || "").split(",").map((s) => s.trim()).filter(Boolean);
    const byKind = cfg.shortcuts.filter((sk) => {
      if (optIds.length) return optIds.includes(sk.id);
      if (w.type === "app-dock") return sk.action === "program" || sk.action === "url";
      if (w.type === "hotkeys" || w.type === "macro-pad") return sk.action === "macro" || sk.action === "command";
      const hay = `${sk.id} ${sk.label} ${sk.target}`.toLowerCase();
      return hay.includes("code") || hay.includes("git") || hay.includes("wt") || hay.includes("proj") || sk.action === "program";
    });
    const keys = (byKind.length ? byKind : cfg.shortcuts).slice(0, w.w >= 6 ? 8 : 4);
    const titleMap: Record<string, [string, string]> = {
      "app-dock": ["DOCK DE APLICATIVOS", "#2ee0b6"],
      hotkeys: ["ATALHOS DE TECLADO", "#58a6ff"],
      "macro-pad": ["PAD DE MACROS", "#b280ff"],
      "project-launcher": ["LANÇADOR DE PROJETOS", "#f4a83e"],
    };
    const [lbl, col] = titleMap[w.type] || ["ATALHOS", "#58a6ff"];
    return renderShortcutFilteredDeckHtml(styleSpan, lbl, col, keys, w.w >= 6 ? 4 : 2);
  }

  if (w.type === "app-console") {
    const fgApp = sig.foregroundApp || "desktop";
    const fgTitle = sig.foregroundTitle || "Janela em foco no Windows";
    const actions: Array<[string, string]> = [
      ["palette", "Paleta"],
      ["save", "Salvar"],
      ["find", "Buscar"],
      ["term", "Terminal"],
      ["prev_tab", "Aba ◀"],
      ["next_tab", "Aba ▶"],
      ["zoom_out", "Zoom -"],
      ["zoom_in", "Zoom +"],
    ];
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:flex-start; gap:6px; padding:10px 12px;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
          <span class="gh-lp-stat-lbl" style="color:#58a6ff;">CONSOLE · ${escapeHubHtml(fgApp.toUpperCase())}</span>
          <span style="font-size:9.5px; color:#8a94a3; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:160px;">${escapeHubHtml(fgTitle)}</span>
        </div>
        <div class="gh-lp-deck-grid cols-4" style="flex:1;">
          ${actions.slice(0, w.w >= 6 ? 8 : 4).map(([actId, lbl]) => `
            <button type="button" class="gh-lp-deck-btn" data-gh-lp-deck="app_console_key:${actId}">${escapeHubHtml(lbl)}</button>
          `).join("")}
        </div>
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

  if (w.type === "audio-balance") {
    const lPct = sys.audio.leftBalancePercent ?? 100;
    const rPct = sys.audio.rightBalancePercent ?? 100;
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:space-between; gap:6px; padding:10px 12px;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="gh-lp-stat-lbl" style="color:#2ee0b6;">BALANÇO L / R</span>
          <button type="button" class="gh-cat-chip" data-gh-lp-balance-center="1" style="padding:2px 7px;">100 / 100</button>
        </div>
        <div style="display:grid; gap:5px; font-size:10.5px;">
          <div style="display:grid; grid-template-columns:22px 1fr 34px; gap:6px; align-items:center;">
            <strong>L</strong>
            <input type="range" class="gh-lp-vol-range" data-gh-lp-balance="left" min="0" max="100" value="${lPct}" aria-label="Canal esquerdo" />
            <span style="text-align:right; color:#8a94a3;">${lPct}%</span>
          </div>
          <div style="display:grid; grid-template-columns:22px 1fr 34px; gap:6px; align-items:center;">
            <strong>R</strong>
            <input type="range" class="gh-lp-vol-range" data-gh-lp-balance="right" min="0" max="100" value="${rPct}" aria-label="Canal direito" />
            <span style="text-align:right; color:#8a94a3;">${rPct}%</span>
          </div>
        </div>
      </div>
    `;
  }

  if (w.type === "push-to-talk") {
    const active = Boolean(sys.audio.pushToTalkActive);
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:space-between; gap:6px; ${active ? "border-color:#f06c4e;" : ""}">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="gh-lp-stat-lbl" style="color:${active ? "#f06c4e" : "#58a6ff"};">APERTAR PARA FALAR</span>
          <span style="font-size:10px; color:#8a94a3;">${active ? "TRANSMITINDO" : (sys.audio.micMuted ? "MIC MUDO" : "SOLTO")}</span>
        </div>
        <button type="button" class="gh-lp-ptt-btn ${active ? "is-live" : ""}" data-gh-lp-ptt="1" ${sys.audio.micAvailable ? "" : "disabled"}>
          ${active ? "● Falando (solte para mutar)" : "Segure para falar (PTT)"}
        </button>
        <div style="height:4px; border-radius:99px; background:rgba(255,255,255,0.08); overflow:hidden;"><div style="width:${sys.audio.micPeakPercent}%; height:100%; background:#f06c4e;"></div></div>
      </div>
    `;
  }

  if (w.type === "audio-profiles") {
    const activeProf = sys.audio.activeProfileId || "balanced";
    const profiles: Array<[string, string]> = [
      ["balanced", "Equilibrado"],
      ["call_focus", "Chamadas"],
      ["music_hi", "Música"],
      ["silent_night", "Noturno"],
    ];
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:space-between; gap:6px; padding:10px 12px;">
        <span class="gh-lp-stat-lbl" style="color:#58a6ff;">PERFIS DE ÁUDIO (WASAPI)</span>
        <div class="gh-lp-deck-grid" style="flex:1;">
          ${profiles.map(([pid, lbl]) => `
            <button type="button" class="gh-lp-deck-btn" data-gh-lp-audio-profile="${pid}" aria-pressed="${activeProf === pid}">${escapeHubHtml(lbl)}</button>
          `).join("")}
        </div>
      </div>
    `;
  }

  if (w.type === "audio-ducking") {
    const enabled = Boolean(sys.audio.duckingEnabled);
    const level = sys.audio.duckingLevelPercent ?? 35;
    const duckNow = Boolean(sys.audio.duckingActive);
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:space-between; gap:6px; ${duckNow ? "border-color:#f4a83e;" : ""}">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="gh-lp-stat-lbl" style="color:#f4a83e;">DUCKING AUTOMÁTICO</span>
          <button type="button" class="gh-cat-chip" data-gh-lp-duck-toggle="${enabled ? "0" : "1"}" aria-pressed="${enabled}" style="padding:2px 8px;">
            ${enabled ? (duckNow ? "Atenuando" : "Ativo") : "Desligado"}
          </button>
        </div>
        <div style="display:grid; grid-template-columns:1fr 38px; gap:6px; align-items:center;">
          <input type="range" class="gh-lp-vol-range" data-gh-lp-duck-level="1" min="15" max="85" value="${level}" aria-label="Nível de ducking durante voz" />
          <span style="font-size:10.5px; text-align:right; color:#eef2f6;">${level}%</span>
        </div>
        <span class="gh-lp-stat-sub">Reduz apps em segundo plano quando o mic estiver ativo</span>
      </div>
    `;
  }

  if (w.type === "audio-routing") {
    const mode = sys.audio.appRoutingMode || "normal";
    const targetKey = sys.audio.appRoutingTargetKey || "";
    const sessions = sys.audio.appSessions.slice(0, 4);
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:flex-start; gap:5px; padding:10px 12px;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:4px;">
          <span class="gh-lp-stat-lbl" style="color:#2ee0b6;">ROTEAMENTO WASAPI</span>
          <button type="button" class="gh-cat-chip" data-gh-lp-route-mode="normal" aria-pressed="${mode === "normal"}" style="padding:2px 6px;">Normal</button>
        </div>
        <div class="gh-lp-scroll-list">
          ${sessions.map((s) => {
            const isSolo = mode === "solo" && targetKey === s.sessionKey;
            const isDuck = mode === "duck_others" && targetKey === s.sessionKey;
            return `
              <div class="gh-lp-task-row">
                <span style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHubHtml(s.appName)}</span>
                <div style="display:inline-flex; gap:4px;">
                  <button type="button" class="gh-cat-chip" data-gh-lp-route-app="${escapeHubHtml(s.sessionKey)}" data-gh-route="solo" aria-pressed="${isSolo}" style="padding:1px 6px;">Solo</button>
                  <button type="button" class="gh-cat-chip" data-gh-lp-route-app="${escapeHubHtml(s.sessionKey)}" data-gh-route="duck_others" aria-pressed="${isDuck}" style="padding:1px 6px;">Foco</button>
                </div>
              </div>
            `;
          }).join("") || `<span class="gh-lp-stat-sub">Nenhuma sessão de áudio aberta no Windows.</span>`}
        </div>
      </div>
    `;
  }

  if (w.type === "media-sources") {
    const sources = sig.mediaSessions || [];
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:flex-start; gap:6px; padding:10px 12px;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="gh-lp-stat-lbl" style="color:#58a6ff;">FONTES DE MÍDIA (${sources.length})</span>
          <button type="button" class="gh-cat-chip" data-gh-lp-deck="media_mode:source_next" style="padding:2px 7px;">Alternar</button>
        </div>
        <div class="gh-lp-scroll-list">
          ${sources.slice(0, 4).map((src) => `
            <button type="button" class="gh-lp-deck-btn" style="justify-content:space-between;" data-gh-lp-deck="media_select_source:${escapeHubHtml(src.id)}" aria-pressed="${src.active}">
              <span>${src.playing ? "▶ " : ""}${escapeHubHtml(src.label)}</span>
              <span style="color:#8a94a3;">${src.active ? "Ativo" : "Selecionar"}</span>
            </button>
          `).join("") || `<span class="gh-lp-stat-sub">Nenhum player SMTC aberto no momento.</span>`}
        </div>
      </div>
    `;
  }

  if (w.type === "media-remote") {
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:space-between; gap:6px; padding:10px 12px;">
        <div style="min-width:0;">
          <span class="gh-lp-stat-lbl" style="color:#2ee0b6;">CONTROLE SMTC</span>
          <div style="font-size:12px; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHubHtml(sig.musicTitle || "Nada tocando")}</div>
          <div style="font-size:10px; color:#8a94a3; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHubHtml(sig.musicArtist || sig.musicProvider || "Windows")}</div>
        </div>
        <div style="display:flex; align-items:center; justify-content:space-between; gap:6px;">
          <button type="button" class="gh-lp-deck-btn" data-gh-lp-media="prev">⏮</button>
          <button type="button" class="gh-lp-deck-btn" style="flex:1;" data-gh-lp-media="playpause">${sig.musicPlaying ? "⏸ Pausar" : "▶ Tocar"}</button>
          <button type="button" class="gh-lp-deck-btn" data-gh-lp-media="pause">⏹</button>
          <button type="button" class="gh-lp-deck-btn" data-gh-lp-media="next">⏭</button>
        </div>
      </div>
    `;
  }

  if (w.type === "media-seek") {
    const pos = sig.musicPosSec ?? 0;
    const dur = sig.musicDurSec ?? 0;
    const pct = dur > 0 ? Math.min(100, Math.round((pos / dur) * 100)) : 0;
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:space-between; gap:6px; padding:10px 12px;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="gh-lp-stat-lbl" style="color:#58a6ff;">POSIÇÃO DA FAIXA</span>
          <span style="font-size:10px; color:#8a94a3;">${formatMinutesSeconds(pos)} / ${formatMinutesSeconds(dur)}</span>
        </div>
        <div class="gh-lp-bar" id="gh-lp-media-scrub" title="Clique para buscar posição">
          <div class="gh-lp-bar-track"><div class="gh-lp-bar-fill" style="width:${pct}%;"><span class="gh-lp-bar-thumb"></span></div></div>
        </div>
        <div class="gh-lp-deck-grid">
          <button type="button" class="gh-lp-deck-btn" data-gh-lp-seekrel="-15" ${sig.musicCanSeek ? "" : "disabled"}>↺ -15s</button>
          <button type="button" class="gh-lp-deck-btn" data-gh-lp-seekrel="15" ${sig.musicCanSeek ? "" : "disabled"}>+15s ↻</button>
        </div>
      </div>
    `;
  }

  if (w.type === "media-modes") {
    const shuf = sig.musicShuffle === true;
    const rep = sig.musicRepeat || "none";
    const repLbl = rep === "track" ? "Repetir: 1" : (rep === "list" ? "Repetir: Tudo" : "Repetir: Off");
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:space-between; gap:6px; padding:10px 12px;">
        <span class="gh-lp-stat-lbl" style="color:#b280ff;">MODOS SMTC</span>
        <div class="gh-lp-deck-grid cols-3" style="flex:1;">
          <button type="button" class="gh-lp-deck-btn" data-gh-lp-deck="media_mode:shuffle_toggle" aria-pressed="${shuf}">${shuf ? "🔀 Ativo" : "🔀 Ordem"}</button>
          <button type="button" class="gh-lp-deck-btn" data-gh-lp-deck="media_mode:repeat_cycle" aria-pressed="${rep !== "none"}">🔁 ${escapeHubHtml(repLbl)}</button>
          <button type="button" class="gh-lp-deck-btn" data-gh-lp-deck="media_mode:source_next">🎧 Player</button>
        </div>
      </div>
    `;
  }

  if (w.type === "media-sleep") {
    const rem = sig.musicSleepRemainingSec;
    const active = typeof rem === "number" && rem > 0;
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:space-between; gap:6px; padding:10px 12px; ${active ? "border-color:#b280ff;" : ""}">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="gh-lp-stat-lbl" style="color:#b280ff;">SLEEP TIMER</span>
          <strong style="font-size:13px;">${active ? formatMinutesSeconds(rem!) : "Inativo"}</strong>
        </div>
        <div class="gh-lp-deck-grid cols-4">
          <button type="button" class="gh-lp-deck-btn" data-gh-lp-deck="media_sleep_timer:15">15m</button>
          <button type="button" class="gh-lp-deck-btn" data-gh-lp-deck="media_sleep_timer:30">30m</button>
          <button type="button" class="gh-lp-deck-btn" data-gh-lp-deck="media_sleep_timer:60">60m</button>
          <button type="button" class="gh-lp-deck-btn" data-gh-lp-deck="media_sleep_timer:0" ${active ? "" : "disabled"}>Parar</button>
        </div>
        <span class="gh-lp-stat-sub">Atenua volume gradualmente nos últimos 30 s e pausa SMTC</span>
      </div>
    `;
  }

  if (w.type === "desktops") {
    return renderDeckActionCardHtml(styleSpan, "ÁREAS DE TRABALHO", "#58a6ff", [
      ["desktop_action:prev", "◀ Anterior"],
      ["desktop_action:next", "Próxima ▶"],
      ["desktop_action:new", "+ Nova área"],
      ["desktop_action:taskview", "Visão geral"],
    ], 2);
  }

  if (w.type === "window-layouts") {
    return renderDeckActionCardHtml(styleSpan, "LAYOUT DE JANELA", "#2ee0b6", [
      ["window_layout:left", "◧ Esq. 50%"],
      ["window_layout:right", "◨ Dir. 50%"],
      ["window_layout:max", "⬜ Maximizar"],
      ["window_layout:center", "▣ Centro"],
      ["window_layout:top_left", "◰ Sup. Esq."],
      ["window_layout:top_right", "◳ Sup. Dir."],
    ], 3);
  }

  if (w.type === "presentation") {
    return renderDeckActionCardHtml(styleSpan, "APRESENTAÇÃO", "#f4a83e", [
      ["presentation:prev", "◀ Slide Ant."],
      ["presentation:next", "Próximo ▶"],
      ["presentation:start", "Iniciar F5"],
      ["presentation:blank", "Tela Escura"],
      ["presentation:end", "Sair ESC"],
    ], 2);
  }

  if (w.type === "soundboard") {
    return renderDeckActionCardHtml(styleSpan, "MESA DE EFEITOS (PCM)", "#b280ff", [
      ["sound_cue:chime", "🔔 Sino"],
      ["sound_cue:bell", "🔊 Chamada"],
      ["sound_cue:success", "✨ Vitória"],
      ["sound_cue:alert", "⚠ Alerta"],
      ["sound_cue:fanfare", "🎺 Fanfarra"],
      ["sound_cue:click", "◉ Clique"],
    ], 3);
  }

  if (w.type === "display-profiles") {
    const modes = sys.displayProfiles || [];
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:space-between; gap:6px; padding:10px 12px;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="gh-lp-stat-lbl" style="color:#f4a83e;">PERFIS DE TELA</span>
          <span style="font-size:9.5px; color:#8a94a3;">${modes[0] ? `${modes[0].width}×${modes[0].height} @ ${modes[0].refreshHz}Hz` : "Monitor ativo"}</span>
        </div>
        <div class="gh-lp-deck-grid cols-4">
          <button type="button" class="gh-lp-deck-btn" data-gh-lp-deck="display_scene:night">🌙 25%</button>
          <button type="button" class="gh-lp-deck-btn" data-gh-lp-deck="display_scene:reading">📖 50%</button>
          <button type="button" class="gh-lp-deck-btn" data-gh-lp-deck="display_scene:work">💼 80%</button>
          <button type="button" class="gh-lp-deck-btn" data-gh-lp-deck="display_scene:bright">☀ 100%</button>
        </div>
      </div>
    `;
  }

  if (w.type === "task-runner" || w.type === "dev-servers") {
    const isSrv = w.type === "dev-servers";
    const items = (sys.devTasks || []).filter((t) => (isSrv ? t.kind === "server" : t.kind === "task"));
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:flex-start; gap:5px; padding:10px 12px;">
        <span class="gh-lp-stat-lbl" style="color:${isSrv ? "#40d67e" : "#58a6ff"};">${isSrv ? "SERVIDORES & PORTAS" : "BUILD & TESTES"}</span>
        <div class="gh-lp-scroll-list">
          ${items.slice(0, 4).map((t) => `
            <div class="gh-lp-task-row">
              <div style="min-width:0;">
                <div style="font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${t.running ? "● " : ""}${escapeHubHtml(t.label)}</div>
                <div style="font-size:9.5px; color:#8a94a3; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHubHtml(t.lastSummary)}</div>
              </div>
              <button type="button" class="gh-cat-chip" data-gh-lp-deck="dev_task_action:${escapeHubHtml(t.id)}:${isSrv ? (t.running ? "stop" : "start") : "run"}" aria-pressed="${t.running}" style="padding:3px 8px;">
                ${isSrv ? (t.running ? "Parar" : "Ativar") : (t.running ? "Rodando" : "Executar")}
              </button>
            </div>
          `).join("") || `<span class="gh-lp-stat-sub">Aguardando catálogo seguro do backend Rust.</span>`}
        </div>
      </div>
    `;
  }

  if (w.type === "calendar") {
    return `<div class="gh-lp-w gh-lp-card" style="${styleSpan}; padding:10px 12px;">${renderCalendarMonthWidgetInnerHtml(new Date(), w.h <= 3, {
      startMonday: lpOptBool(w, "startMonday", true),
      showTodayBadge: lpOptBool(w, "showTodayBadge", true),
    })}</div>`;
  }

  if (w.type === "agenda") {
    return `<div class="gh-lp-w gh-lp-card" style="${styleSpan}; padding:10px 12px;">${renderAgendaSoonWidgetInnerHtml(w.h <= 2)}</div>`;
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

  const ext = renderExtendedCatalogWidgetHtml(w, styleSpan, snapshot);
  if (ext !== null) return ext;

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

/** Especificação de grade de ações para cards do Control Deck sem duplicar marcação HTML. */
interface DeckCardSpec {
  title: string;
  color: string;
  cols: number;
  buttons: ReadonlyArray<readonly [string, string]>;
}

const CATALOG_DECK_ACTION_SPECS: Readonly<Record<string, DeckCardSpec>> = {
  "system-keys": {
    title: "BLOQUEIO & TELAS",
    color: "#58a6ff",
    cols: 3,
    buttons: [
      ["sys:lock", "🔒 Bloquear"],
      ["sys:snip", "✂ Captura"],
      ["sys:taskmgr", "📊 Gerenc."],
      ["sys:explorer", "📁 Arquivos"],
      ["sys:calc", "🧮 Calc"],
      ["sys:mute", "🔇 Mudo"],
    ],
  },
  "power-controls": {
    title: "CONTROLES DE ENERGIA",
    color: "#f4a83e",
    cols: 2,
    buttons: [
      ["pwr:lock", "🔒 Bloquear PC"],
      ["pwr:sleep", "🌙 Suspender"],
      ["pwr:screen", "🖥 Apagar tela"],
      ["pwr:restart", "↻ Reiniciar"],
    ],
  },
  snippets: {
    title: "TRECHOS RÁPIDOS",
    color: "#2ee0b6",
    cols: 2,
    buttons: [
      ["snip:git", "git status"],
      ["snip:sign", "Assinatura"],
      ["snip:mail", "E-mail dev"],
      ["snip:date", "Data hoje"],
    ],
  },
  "focus-profile": {
    title: "PERFIS DE FOCO",
    color: "#f06c4e",
    cols: 2,
    buttons: [
      ["focus:deep", "🔥 Deep Work"],
      ["focus:call", "🎧 Em call"],
      ["focus:read", "📖 Leitura"],
      ["focus:free", "☕ Livre"],
    ],
  },
  "meeting-controls": {
    title: "CONTROLES DE REUNIÃO",
    color: "#58a6ff",
    cols: 2,
    buttons: [
      ["meet:mic", "🎙 Mic Mudo"],
      ["meet:cam", "📷 Câmera"],
      ["meet:hand", "✋ Mão"],
      ["meet:leave", "☎ Encerrar"],
    ],
  },
  "discord-controls": {
    title: "DISCORD VOZ",
    color: "#818cf8",
    cols: 2,
    buttons: [
      ["disc:mute", "🎙 Silenciar"],
      ["disc:deaf", "🎧 Áudio off"],
      ["disc:share", "🖥 Tela"],
      ["disc:quit", "⏏ Sair"],
    ],
  },
  "meeting-profile": {
    title: "PERFIS DE REUNIÃO",
    color: "#2ee0b6",
    cols: 2,
    buttons: [
      ["mprof:hd", "🎥 Call HD"],
      ["mprof:voice", "🎙 Só Voz"],
      ["mprof:priv", "🔒 Privado"],
      ["mprof:post", "📝 Pós-call"],
    ],
  },
  "workflow-runner": {
    title: "GITHUB WORKFLOWS",
    color: "#40d67e",
    cols: 2,
    buttons: [
      ["wf:ci", "▶ CI Check"],
      ["wf:build", "⚙ Build Win"],
      ["wf:lint", "✓ Lint"],
      ["wf:rel", "🚀 Release"],
    ],
  },
  "script-pad": {
    title: "PAD DE SCRIPTS",
    color: "#b280ff",
    cols: 2,
    buttons: [
      ["scr:adb", "↻ ADB Reverse"],
      ["scr:cache", "🧹 Limpar"],
      ["scr:ping", "📶 Ping 1.1"],
      ["scr:apk", "📦 APK Build"],
    ],
  },
  "obs-scenes": {
    title: "CENAS DO OBS",
    color: "#38bdf8",
    cols: 2,
    buttons: [
      ["obs:main", "● Principal"],
      ["obs:cam", "🖥 Tela + Cam"],
      ["obs:code", "</> Código"],
      ["obs:brb", "⏸ Intervalo"],
    ],
  },
  "obs-sources": {
    title: "FONTES DO OBS",
    color: "#38bdf8",
    cols: 2,
    buttons: [
      ["obs_s:cam", "👁 Webcam"],
      ["obs_s:disp", "👁 Monitor 1"],
      ["obs_s:chat", "💬 Chat"],
      ["obs_s:alert", "🔔 Alertas"],
    ],
  },
  "obs-transition": {
    title: "TRANSIÇÃO OBS",
    color: "#a78bfa",
    cols: 2,
    buttons: [
      ["obs_t:fade", "Fade 300ms"],
      ["obs_t:cut", "Corte seco"],
      ["obs_t:slide", "Slide lat."],
      ["obs_t:stinger", "Stinger"],
    ],
  },
  "obs-replay": {
    title: "REPLAY BUFFER OBS",
    color: "#f4a83e",
    cols: 2,
    buttons: [
      ["obs_r:save", "💾 Salvar Clipe"],
      ["obs_r:buf", "● Buffer ON"],
    ],
  },
  "obs-camera": {
    title: "CÂMERA VIRTUAL OBS",
    color: "#2ee0b6",
    cols: 2,
    buttons: [
      ["obs_c:tog", "📹 Cam Virtual ON"],
      ["obs_c:mode", "🖼 Cena ativa"],
    ],
  },
};

/** Lê opção booleana persistida em `w.options` aplicando padrão quando não definida.
 * @param w Widget da grade `12×6` (entrada).
 * @param key Chave da opção consultada (entrada).
 * @param fallback Valor padrão booleano (entrada).
 * @returns Booleano efetivo.
 */
function lpOptBool(w: GadgetsWidgetPlacement, key: string, fallback: boolean): boolean {
  const raw = w.options?.[key];
  if (typeof raw === "string") {
    const low = raw.trim().toLowerCase();
    if (low === "true" || low === "1") return true;
    if (low === "false" || low === "0") return false;
  }
  return fallback;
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

/** Lê opção numérica persistida em `w.options` retornando fallback quando inválida.
 * @param w Widget da grade `12×6` (entrada).
 * @param key Chave da opção consultada (entrada).
 * @param fallback Número padrão (entrada).
 * @returns Valor numérico válido.
 */
function lpOptNum(w: GadgetsWidgetPlacement, key: string, fallback: number): number {
  const raw = w.options?.[key];
  if (typeof raw !== "string" || !raw.trim()) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

/** Lê opção de lista (`JSON` ou quebrada por linha/vírgula) persistida em `w.options`.
 * @param w Widget da grade `12×6` (entrada).
 * @param key Chave da opção consultada (entrada).
 * @param fallback Vetor padrão quando a opção não foi personalizada (entrada).
 * @returns Vetor de textos não vazios.
 */
function lpOptArray(w: GadgetsWidgetPlacement, key: string, fallback: readonly string[]): string[] {
  const raw = w.options?.[key];
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) return parsed.map((x) => String(x ?? "").trim()).filter(Boolean);
      } catch {
        // Fallback para quebra por linha caso ainda esteja em edição.
      }
    }
    return trimmed.split(/\r?\n|,/).map((s) => s.trim()).filter(Boolean);
  }
  return [...fallback];
}

/** Extrai hora, minuto e segundo de um instante considerando opcionalmente um fuso horário IANA.
 * @param now Instante base atual (entrada).
 * @param timeZone Nome IANA opcional, vazio para fuso local (entrada).
 * @returns Tripla numérica `{ h, m, s }`.
 */
function readAnalogClockComponents(now: Date, timeZone: string): { h: number; m: number; s: number } {
  if (timeZone) {
    try {
      const parts = new Intl.DateTimeFormat("en-US", {
        timeZone,
        hour: "numeric",
        minute: "numeric",
        second: "numeric",
        hour12: false,
      }).formatToParts(now);
      const getNum = (t: string, fb: number) => Number(parts.find((p) => p.type === t)?.value ?? fb);
      return {
        h: getNum("hour", now.getHours()) % 12,
        m: getNum("minute", now.getMinutes()),
        s: getNum("second", now.getSeconds()),
      };
    } catch {
      // Fuso inválido cai no relógio local do PC.
    }
  }
  return { h: now.getHours() % 12, m: now.getMinutes(), s: now.getSeconds() };
}

/** Converte hora e minuto atuais em frase natural em PT-BR para o widget `wordclock`.
 * @param now Instante local atual (entrada).
 * @param hour12 `true` para ciclo de 12 horas; `false` para 24h (entrada).
 * @param roundFive `true` para arredondar minutos aos 5 mais próximos (entrada opcional).
 * @returns Objeto com cabeçalho contextual e frase legível da hora.
 */
function formatTimeInWordsPtBr(now: Date, hour12: boolean, roundFive = false): { head: string; body: string } {
  let hrs = now.getHours();
  let min = now.getMinutes();
  if (roundFive) {
    min = Math.round(min / 5) * 5;
    if (min >= 60) {
      min = 0;
      hrs = (hrs + 1) % 24;
    }
  }
  const hDisplay = hour12 ? (hrs % 12 || 12) : hrs;
  const hNames = [
    "meia-noite", "uma", "duas", "três", "quatro", "cinco", "seis", "sete",
    "oito", "nove", "dez", "onze", "meio-dia", "treze", "catorze", "quinze",
    "dezesseis", "dezessete", "dezoito", "dezenove", "vinte", "vinte e uma", "vinte e duas", "vinte e três",
  ];
  const hTxt = hNames[hDisplay] || String(hDisplay);
  const period = hrs < 6 ? "Madrugada" : (hrs < 12 ? "Manhã" : (hrs < 18 ? "Tarde" : "Noite"));
  if (min === 0) return { head: period, body: hDisplay === 0 || hDisplay === 12 ? `${hTxt} em ponto` : `${hTxt} horas em ponto` };
  if (min === 15) return { head: period, body: `${hTxt} e quinze` };
  if (min === 30) return { head: period, body: `${hTxt} e meia` };
  return { head: period, body: `${hTxt} e ${String(min).padStart(2, "0")}` };
}

/** Calcula fase lunar astronômica aproximada (ciclo sinódico médio) para exibição fiel no widget `moon`.
 * @param now Data de referência (entrada).
 * @returns Nome da fase em PT-BR e fração iluminada `0..100`.
 */
function computeMoonPhaseInfo(now: Date): { label: string; illumPct: number; ageDays: number } {
  const synodic = 29.53058867;
  const refMs = Date.UTC(2000, 0, 6, 18, 14, 0);
  const diffDays = (now.getTime() - refMs) / 86400000;
  const age = ((diffDays % synodic) + synodic) % synodic;
  const phase = age / synodic;
  const illumPct = Math.round(((1 - Math.cos(phase * Math.PI * 2)) / 2) * 100);
  let label = "Lua Nova";
  if (age >= 1.8 && age < 6.4) label = "Crescente";
  else if (age >= 6.4 && age < 8.6) label = "Quarto Crescente";
  else if (age >= 8.6 && age < 13.6) label = "Gibosa Crescente";
  else if (age >= 13.6 && age < 16.0) label = "Lua Cheia";
  else if (age >= 16.0 && age < 21.1) label = "Gibosa Minguante";
  else if (age >= 21.1 && age < 23.4) label = "Quarto Minguante";
  else if (age >= 23.4 && age < 27.8) label = "Minguante";
  return { label, illumPct, ageDays: Number(age.toFixed(1)) };
}

/** Formata `HH:MM` para um fuso horário IANA usando `Intl.DateTimeFormat`, com fallback estável para ambientes sem ICU completo.
 * @param now Instante atual (entrada).
 * @param timeZone Nome IANA (`"Europe/London"`, `"Asia/Tokyo"`, etc.).
 * @returns Horário formatado `HH:MM`.
 */
function formatTimeZoneClock(now: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("pt-BR", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(now);
  } catch {
    return "--:--";
  }
}

/** Renderiza uma lista compacta de linhas título/valor/status com cor de acento consistente.
 * @param styleSpan Posicionamento CSS `grid-column`/`grid-row`.
 * @param title Título superior em maiúsculas.
 * @param color Cor hexadecimal de destaque.
 * @param rows Itens `[rotulo, detalhe, estadoOpcional, tomEstadoOpcional]`.
 * @param rightTag Etiqueta resumida no canto direito do cabeçalho.
 * @returns Card HTML padronizado.
 */
function renderCompactListCardHtml(
  styleSpan: string,
  title: string,
  color: string,
  rows: ReadonlyArray<readonly [string, string, string?, string?]>,
  rightTag = "",
): string {
  return `
    <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:flex-start; gap:5px; padding:10px 12px;">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
        <span class="gh-lp-stat-lbl" style="color:${color};">${escapeHubHtml(title)}</span>
        ${rightTag ? `<span style="font-size:9.5px; color:#8a94a3; white-space:nowrap;">${escapeHubHtml(rightTag)}</span>` : ""}
      </div>
      <div style="flex:1; display:grid; grid-auto-rows:minmax(0, 1fr); gap:5px; overflow:hidden; min-height:0;">
        ${rows.map(([lbl, detail, badge, badgeCol]) => `
          <div class="gh-lp-task-row" style="padding:5px 8px;">
            <span style="min-width:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; font-weight:600; color:#eef2f6;">${escapeHubHtml(lbl)}</span>
            <span style="display:inline-flex; align-items:center; gap:5px; white-space:nowrap; font-size:9.5px;">
              ${detail ? `<span style="color:#8a94a3;">${escapeHubHtml(detail)}</span>` : ""}
              ${badge ? `<strong style="color:${badgeCol || color};">${escapeHubHtml(badge)}</strong>` : ""}
            </span>
          </div>
        `).join("")}
      </div>
    </div>
  `;
}

/** Renderiza mesa de faders verticais para mixers externos ou canais do OBS Studio.
 * @param styleSpan Posicionamento CSS `grid-column`/`grid-row`.
 * @param title Cabeçalho do mixer.
 * @param color Cor hexadecimal dos canais ativos.
 * @param channels Canais `[nome, nivelPct, dbTexto]`.
 * @returns Card HTML do banco de faders.
 */
function renderFaderChannelsCardHtml(
  styleSpan: string,
  title: string,
  color: string,
  channels: ReadonlyArray<readonly [string, number, string]>,
): string {
  return `
    <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:space-between; gap:6px; padding:10px 12px;">
      <span class="gh-lp-stat-lbl" style="color:${color};">${escapeHubHtml(title)}</span>
      <div class="gh-lp-fader-bank">
        ${channels.map(([name, pct, dbTxt]) => `
          <div class="gh-lp-fader-ch">
            <span class="gh-lp-fader-db">${escapeHubHtml(dbTxt)}</span>
            <div class="gh-lp-fader-track">
              <div class="gh-lp-fader-fill" style="height:${Math.max(8, Math.min(100, pct))}%; background:${color};"></div>
              <span class="gh-lp-fader-cap" style="bottom:calc(${Math.max(8, Math.min(92, pct))}% - 4px);"></span>
            </div>
            <span class="gh-lp-fader-lbl">${escapeHubHtml(name)}</span>
          </div>
        `).join("")}
      </div>
    </div>
  `;
}

/** Renderiza matriz luminosa de pads para widgets MIDI e OSC.
 * @param styleSpan Posicionamento CSS `grid-column`/`grid-row`.
 * @param title Cabeçalho do pad.
 * @param color Cor hexadecimal dos LEDs.
 * @param pads Lista de rótulos dos pads.
 * @returns Card HTML da matriz de pads.
 */
function renderPadMatrixCardHtml(
  styleSpan: string,
  title: string,
  color: string,
  pads: ReadonlyArray<readonly [string, boolean?]>,
): string {
  return `
    <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:space-between; gap:6px; padding:10px 12px;">
      <span class="gh-lp-stat-lbl" style="color:${color};">${escapeHubHtml(title)}</span>
      <div class="gh-lp-pad-matrix">
        ${pads.map(([lbl, lit]) => `
          <button type="button" class="gh-lp-pad-cell ${lit ? "is-lit" : ""}" style="--pad-col:${color};">${escapeHubHtml(lbl)}</button>
        `).join("")}
      </div>
    </div>
  `;
}

/** Renderiza widgets restantes do catálogo oficial para que nenhum dos `132` itens caia em placeholder genérico.
 * @param w Posicionamento e metadados do widget (entrada).
 * @param styleSpan Posicionamento CSS na grade `12×6` (entrada).
 * @param snapshot Snapshot atual do Hub com telemetria e preferências (entrada).
 * @returns Marcação HTML completa se o tipo for atendido, ou `null` para fallback final.
 */
function renderExtendedCatalogWidgetHtml(
  w: GadgetsWidgetPlacement,
  styleSpan: string,
  snapshot: GadgetsHubSnapshot,
): string | null {
  const cfg = snapshot.config;
  const sig = snapshot.liveSignals;
  const sys = snapshot.system;
  const now = new Date();
  const compact = w.w <= 3 || w.h <= 2;

  if (w.type === "analog") {
    const showSec = lpOptBool(w, "seconds", true);
    const showNumbers = lpOptBool(w, "numbers", false);
    const zoneOpt = lpOptStr(w, "zone", "").trim();
    const labelOpt = lpOptStr(w, "label", "").trim();
    const { h: hrs, m: min, s: sec } = readAnalogClockComponents(now, zoneOpt);
    const hrDeg = (hrs * 30 + min * 0.5).toFixed(1);
    const minDeg = (min * 6 + sec * 0.1).toFixed(1);
    const secDeg = (sec * 6).toFixed(1);
    const ticks: string[] = [];
    // Desenha os 12 marcadores radiais de hora no mostrador clássico analógico.
    for (let i = 0; i < 12; i += 1) {
      const len = i % 3 === 0 ? 5.5 : 3;
      const stroke = i % 3 === 0 ? "#f1ede6" : "rgba(255,255,255,0.28)";
      ticks.push(`<line x1="50" y1="9" x2="50" y2="${9 + len}" stroke="${stroke}" stroke-width="${i % 3 === 0 ? 1.8 : 1.1}" stroke-linecap="round" transform="rotate(${i * 30} 50 50)" />`);
    }
    const numbersSvg = showNumbers
      ? `
        <text x="50" y="23" text-anchor="middle" font-size="8.5" font-weight="600" fill="#cbd5e1">12</text>
        <text x="80" y="53" text-anchor="middle" font-size="8.5" font-weight="600" fill="#cbd5e1">3</text>
        <text x="50" y="83" text-anchor="middle" font-size="8.5" font-weight="600" fill="#cbd5e1">6</text>
        <text x="20" y="53" text-anchor="middle" font-size="8.5" font-weight="600" fill="#cbd5e1">9</text>
      `
      : "";
    const caption = labelOpt || (zoneOpt ? zoneOpt.split("/").pop()?.replace(/_/g, " ") || zoneOpt : (sig.weatherCity || "Local"));
    return `
      <div class="gh-lp-w gh-lp-card gh-lp-analog" style="${styleSpan}">
        <div class="gh-lp-analog-face">
          <svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true">
            <circle cx="50" cy="50" r="45" fill="rgba(255,255,255,0.025)" stroke="rgba(255,255,255,0.14)" stroke-width="1.6" />
            ${ticks.join("")}
            ${numbersSvg}
            <line x1="50" y1="50" x2="50" y2="27" stroke="#f1ede6" stroke-width="3" stroke-linecap="round" transform="rotate(${hrDeg} 50 50)" />
            <line x1="50" y1="50" x2="50" y2="17" stroke="#e2e8f0" stroke-width="2" stroke-linecap="round" transform="rotate(${minDeg} 50 50)" />
            ${showSec ? `<line x1="50" y1="56" x2="50" y2="14" stroke="var(--gh-lp-analog-second, #e2bd83)" stroke-width="1.2" stroke-linecap="round" transform="rotate(${secDeg} 50 50)" />` : ""}
            <circle cx="50" cy="50" r="2.8" fill="var(--gh-lp-analog-second, #e2bd83)" />
          </svg>
        </div>
        <span class="gh-lp-stat-sub gh-lp-analog-caption">${escapeHubHtml(caption)}</span>
      </div>
    `;
  }

  if (w.type === "worldclock") {
    const rawZones = lpOptArray(w, "zones", [
      "Tallinn=Europe/Tallinn",
      "Istanbul=Europe/Istanbul",
      "London=Europe/London",
      "New York=America/New_York",
      "Tokyo=Asia/Tokyo",
    ]);
    const parsedZones = rawZones.map((entry) => {
      const eqIdx = entry.indexOf("=");
      if (eqIdx > 0) {
        return { city: entry.slice(0, eqIdx).trim(), tz: entry.slice(eqIdx + 1).trim() };
      }
      return { city: entry.split("/").pop()?.replace(/_/g, " ") || entry, tz: entry };
    });
    const shown = (parsedZones.length ? parsedZones : [{ city: "São Paulo", tz: "America/Sao_Paulo" }]).slice(0, w.w >= 6 ? 4 : 2);
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:center; gap:6px; padding:8px 12px;">
        <div class="gh-lp-world-grid" style="grid-template-columns:repeat(${shown.length}, minmax(0, 1fr));">
          ${shown.map((z) => `
            <div class="gh-lp-world-cell">
              <span class="gh-lp-stat-sub" style="font-size:9.5px;">${escapeHubHtml(z.city)}</span>
              <strong style="font-size:${w.h <= 1 ? "15px" : "20px"}; font-weight:300; color:#eef2f6;">${escapeHubHtml(formatTimeZoneClock(now, z.tz))}</strong>
            </div>
          `).join("")}
        </div>
      </div>
    `;
  }

  if (w.type === "wordclock") {
    const roundFive = lpOptBool(w, "roundFive", false);
    const showPeriod = lpOptBool(w, "showPeriod", true);
    const words = formatTimeInWordsPtBr(now, cfg.general.display.hour12, roundFive);
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:center; gap:5px; padding:12px 14px;">
        ${showPeriod ? `<span class="gh-lp-stat-lbl" style="color:#e2bd83;">RELÓGIO · ${escapeHubHtml(words.head.toUpperCase())}</span>` : ""}
        <strong style="font-size:clamp(15px, 19cqh, 24px); font-weight:300; line-height:1.18; color:#f1ede6;">São ${escapeHubHtml(words.body)}</strong>
      </div>
    `;
  }

  if (w.type === "progress") {
    const showYear = lpOptBool(w, "showYear", true);
    const showPercent = lpOptBool(w, "showPercent", true);
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const dayPct = Math.round(((now.getTime() - startOfDay) / 86400000) * 100);
    const dow = (now.getDay() + 6) % 7;
    const weekPct = Math.round(((dow + dayPct / 100) / 7) * 100);
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const monthPct = Math.round(((now.getDate() - 1 + dayPct / 100) / daysInMonth) * 100);
    const startOfYear = new Date(now.getFullYear(), 0, 1).getTime();
    const yearLen = (new Date(now.getFullYear() + 1, 0, 1).getTime() - startOfYear) || 1;
    const yearPct = Math.round(((now.getTime() - startOfYear) / yearLen) * 100);
    const allBars: Array<[string, number, string]> = [
      ["Dia", dayPct, "#2ee0b6"],
      ["Semana", weekPct, "#58a6ff"],
      ["Mês", monthPct, "#e2bd83"],
      ...(showYear ? [["Ano", yearPct, "#a78bfa"] as [string, number, string]] : []),
    ];
    const bars = allBars.slice(0, compact ? 2 : 4);
    return `
      <div class="gh-lp-w gh-lp-card gh-lp-time-progress" style="${styleSpan}; justify-content:space-between; gap:5px; padding:10px 12px;">
        <span class="gh-lp-stat-lbl" style="color:#2ee0b6;">PROGRESSO DO TEMPO</span>
        <div class="gh-lp-time-progress-bars" style="display:grid; gap:5px;">
          ${bars.map(([lbl, pct, col]) => `
            <div style="display:grid; gap:2px;">
              <div style="display:flex; justify-content:space-between; font-size:10px;"><span>${lbl}</span>${showPercent ? `<strong style="color:${col};">${pct}%</strong>` : ""}</div>
              <div style="height:4px; border-radius:99px; background:rgba(255,255,255,0.08); overflow:hidden;"><div style="width:${pct}%; height:100%; background:${col};"></div></div>
            </div>
          `).join("")}
        </div>
      </div>
    `;
  }

  if (w.type === "countdown") {
    const labelOpt = lpOptStr(w, "label", "Ano Novo").trim() || "Contagem";
    const targetRaw = lpOptStr(w, "target", "2027-01-01 00:00").trim();
    const showHours = lpOptBool(w, "showHours", true);
    const parsedMs = Date.parse(targetRaw.replace(" ", "T"));
    const targetDate = Number.isFinite(parsedMs) ? new Date(parsedMs) : new Date(now.getFullYear() + 1, 0, 1);
    const diffHours = Math.max(0, Math.floor((targetDate.getTime() - now.getTime()) / 3600000));
    const days = Math.floor(diffHours / 24);
    const remH = diffHours % 24;
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:space-between;">
        <span class="gh-lp-stat-lbl" style="color:#e2bd83;">${escapeHubHtml(labelOpt.toUpperCase())}</span>
        <div style="display:flex; align-items:baseline; gap:6px;">
          <strong style="font-size:clamp(20px, 32cqh, 28px); font-weight:300; color:#f1ede6;">${days}d</strong>
          ${showHours ? `<span style="font-size:13px; color:#8a94a3;">${remH}h</span>` : ""}
        </div>
        <span class="gh-lp-stat-sub">Até ${targetDate.toLocaleDateString("pt-BR")}</span>
      </div>
    `;
  }

  if (w.type === "timer") {
    const labelOpt = lpOptStr(w, "label", "Timer rápido").trim() || "Timer";
    const colorOpt = lpOptStr(w, "color", "#38bdf8").trim() || "#38bdf8";
    const rawPresets = lpOptArray(w, "presets", ["1", "3", "5", "10", "15", "25"]);
    const shownPresets = rawPresets.slice(0, w.w <= 2 ? 3 : 4).map((p) => (p.endsWith("m") ? p : `${p}m`));
    const firstMin = Number.parseInt(rawPresets[rawPresets.length - 1] || "25", 10) || 25;
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:space-between; gap:5px;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="gh-lp-stat-lbl" style="color:${escapeHubHtml(colorOpt)};">${escapeHubHtml(labelOpt.toUpperCase())}</span>
          <span style="font-size:9.5px; color:#8a94a3;">Pronto</span>
        </div>
        <strong style="font-size:clamp(22px, 30cqh, 30px); font-weight:300; letter-spacing:-0.02em; color:#f1ede6;">${String(firstMin).padStart(2, "0")}:00</strong>
        <div style="display:flex; flex-wrap:wrap; gap:4px;">
          ${shownPresets.map((p, idx) => `<span class="gh-lp-mini-chip ${idx === shownPresets.length - 1 ? "is-active" : ""}">${escapeHubHtml(p)}</span>`).join("")}
        </div>
      </div>
    `;
  }

  if (w.type === "stopwatch") {
    const labelOpt = lpOptStr(w, "label", "Cronômetro").trim() || "Cronômetro";
    const showTenths = lpOptBool(w, "showTenths", true);
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:space-between; gap:5px;">
        <span class="gh-lp-stat-lbl" style="color:#2ee0b6;">${escapeHubHtml(labelOpt.toUpperCase())}</span>
        <strong style="font-size:clamp(20px, 30cqh, 28px); font-weight:300; font-variant-numeric:tabular-nums; color:#f1ede6;">00:42${showTenths ? `<small style="font-size:0.55em; color:#8a94a3;">.8</small>` : ""}</strong>
        <div style="display:flex; gap:5px;">
          <span class="gh-lp-mini-chip is-active">▶ Iniciar</span>
          <span class="gh-lp-mini-chip">Volta</span>
        </div>
      </div>
    `;
  }

  if (w.type === "nextup") {
    const titleOpt = lpOptStr(w, "title", "A seguir").trim() || "A seguir";
    const calOpt = lpOptStr(w, "calendars", "").trim();
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:space-between;">
        <span class="gh-lp-stat-lbl" style="color:#58a6ff;">${escapeHubHtml(titleOpt.toUpperCase())}</span>
        <div>
          <div style="font-size:13px; font-weight:700; color:#eef2f6;">${escapeHubHtml(sig.focusIntention || "Sessão de Foco")}</div>
          <div class="gh-lp-stat-sub">em ${formatMinutesSeconds(sig.focusRemainingSec)} · Ritual ${sig.ritualDone}/${sig.ritualTotal}</div>
        </div>
        <span class="gh-lp-mini-chip">${calOpt ? escapeHubHtml(calOpt) : "Todos os calendários"}</span>
      </div>
    `;
  }

  if (w.type === "moon") {
    const moon = computeMoonPhaseInfo(now);
    const showAge = lpOptBool(w, "showAge", true);
    const clipOffset = (1 - Math.abs(moon.illumPct - 50) / 50) * 14;
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; flex-direction:row; align-items:center; justify-content:space-between; gap:10px; padding:10px 12px;">
        <div style="min-width:0; display:grid; gap:2px;">
          <span class="gh-lp-stat-lbl" style="color:#e2bd83;">LUA</span>
          <strong style="font-size:14px; font-weight:600; color:#f1ede6;">${escapeHubHtml(moon.label)}</strong>
          <span class="gh-lp-stat-sub">${moon.illumPct}% iluminada${showAge ? ` · ${moon.ageDays}d` : ""}</span>
        </div>
        <svg viewBox="0 0 44 44" width="38" height="38" style="flex:0 0 auto;" aria-hidden="true">
          <circle cx="22" cy="22" r="17" fill="#161b26" stroke="rgba(226,189,131,0.38)" stroke-width="1.4" />
          <path d="M22 5 A17 17 0 0 1 22 39 A${Math.max(2, clipOffset).toFixed(1)} 17 0 0 ${moon.ageDays < 14.8 ? 0 : 1} 22 5 Z" fill="#e2bd83" opacity="0.88" />
        </svg>
      </div>
    `;
  }

  if (w.type === "note") {
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:flex-start; gap:5px; border-color:rgba(226,189,131,0.34);">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="gh-lp-stat-lbl" style="color:#e2bd83;">NOTA RÁPIDA</span>
          <span style="font-size:9px; color:#8a94a3;">Fixada</span>
        </div>
        <div style="font-size:11px; line-height:1.4; color:#e5e7eb; display:grid; gap:2px;">
          <div>• Revisar builds antes da release</div>
          <div>• Testar pareamento USB ADB</div>
          <div style="color:#8a94a3;">• Atualizar diário técnico</div>
        </div>
      </div>
    `;
  }

  if (w.type === "counter") {
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; align-items:center; justify-content:space-between; text-align:center;">
        <span class="gh-lp-stat-lbl" style="color:#a78bfa;">CONTADOR</span>
        <strong style="font-size:28px; font-weight:300; color:#f1ede6;">12</strong>
        <div style="display:flex; gap:8px;">
          <span class="gh-lp-mini-chip">−</span>
          <span class="gh-lp-mini-chip is-active">+ 1</span>
        </div>
      </div>
    `;
  }

  if (w.type === "breathe") {
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; align-items:center; justify-content:space-between; text-align:center;">
        <span class="gh-lp-stat-lbl" style="color:#2ee0b6;">RESPIRAR · CALMA</span>
        <svg viewBox="0 0 80 80" width="58" height="58" aria-hidden="true">
          <circle cx="40" cy="40" r="32" fill="rgba(46,224,182,0.08)" stroke="rgba(46,224,182,0.28)" stroke-width="1.2" />
          <circle cx="40" cy="40" r="22" fill="rgba(46,224,182,0.14)" stroke="rgba(46,224,182,0.48)" stroke-width="1.4" />
          <circle cx="40" cy="40" r="11" fill="rgba(46,224,182,0.34)" />
        </svg>
        <span class="gh-lp-stat-sub">Inspire por 4 segundos</span>
      </div>
    `;
  }

  if (w.type === "quote") {
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:center; gap:4px; padding:10px 13px;">
        <div style="font-size:12px; font-style:italic; line-height:1.35; color:#f1ede6;">“Foco é saber o que deixar para depois.”</div>
        <span class="gh-lp-stat-sub" style="font-size:9.5px;">— Reflexão diária · Tokibi</span>
      </div>
    `;
  }

  if (w.type === "label") {
    return `
      <div class="gh-lp-w is-bare" style="${styleSpan}; display:flex; align-items:center; gap:10px; padding:0 8px;">
        <span style="width:7px; height:7px; border-radius:99px; background:#e2bd83; flex:0 0 auto;"></span>
        <strong style="font-size:12.5px; letter-spacing:0.12em; text-transform:uppercase; color:#f1ede6; white-space:nowrap;">WORKSPACE · FOCO</strong>
        <span style="height:1px; flex:1; background:linear-gradient(90deg, rgba(226,189,131,0.45), transparent);"></span>
      </div>
    `;
  }

  if (w.type === "pcswitch") {
    return renderCompactListCardHtml(styleSpan, "COMPUTADORES", "#58a6ff", [
      [sig.hostLabel || "TOKIBI-PC", "USB / LAN", "Ativo", "#40d67e"],
      ["Estúdio-Lab", "192.168.15.40", "Em espera", "#8a94a3"],
    ]);
  }

  if (w.type === "photos" || w.type === "image" || w.type === "camera") {
    const isCam = w.type === "camera";
    const title = isCam ? "CÂMERA RTSP" : (w.type === "photos" ? "PORTA-RETRATO" : "IMAGEM / QUADRO");
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; padding:0; overflow:hidden; background:linear-gradient(135deg, #121b26 0%, #1d1624 55%, #161412 100%);">
        <div style="position:relative; width:100%; height:100%; display:flex; flex-direction:column; justify-content:space-between; padding:10px 12px;">
          <div style="display:flex; justify-content:space-between; align-items:center; z-index:1;">
            <span class="gh-lp-stat-lbl" style="color:${isCam ? "#e84a58" : "#e2bd83"};">${isCam ? "● AO VIVO · CAM 01" : title}</span>
            <span class="gh-lp-mini-chip">${isCam ? "1080p" : "OLED"}</span>
          </div>
          <svg viewBox="0 0 240 80" preserveAspectRatio="none" style="position:absolute; inset:0; width:100%; height:100%; opacity:0.55;" aria-hidden="true">
            <circle cx="188" cy="24" r="14" fill="#e2bd83" opacity="0.28" />
            <path d="M0 80 L65 36 L112 62 L170 28 L240 72 L240 80 Z" fill="rgba(255,255,255,0.08)" />
            <path d="M0 80 L42 54 L94 74 L152 46 L240 80 Z" fill="rgba(0,0,0,0.34)" />
          </svg>
          <span class="gh-lp-stat-sub" style="z-index:1;">${isCam ? "Fluxo local MJPEG / RTSP" : "Galeria local em baixa luminosidade"}</span>
        </div>
      </div>
    `;
  }

  if (w.type === "trackpad") {
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:space-between; gap:6px; padding:10px;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="gh-lp-stat-lbl" style="color:#2ee0b6;">TRACKPAD REMOTO</span>
          <span style="font-size:9.5px; color:#8a94a3;">Toque · Rolagem</span>
        </div>
        <div class="gh-lp-trackpad-surface">
          <span class="gh-lp-trackpad-cursor">+</span>
          <span class="gh-lp-trackpad-scroll" aria-hidden="true"></span>
        </div>
        <div class="gh-lp-deck-grid cols-3">
          <button type="button" class="gh-lp-deck-btn">Esq</button>
          <button type="button" class="gh-lp-deck-btn">Meio</button>
          <button type="button" class="gh-lp-deck-btn">Dir</button>
        </div>
      </div>
    `;
  }

  if (w.type === "docker") {
    return renderCompactListCardHtml(styleSpan, "DOCKER ENGINE", "#38bdf8", [
      ["postgres:16", "5432", "Up 3h", "#40d67e"],
      ["redis:7-alpine", "6379", "Up 3h", "#40d67e"],
      ["tokibi-worker", "local", "Exited", "#8a94a3"],
    ], "2 ativos");
  }

  if (w.type === "discord") {
    return renderCompactListCardHtml(styleSpan, "DISCORD · VOZ", "#818cf8", [
      ["🔊 Sala Geral", "3 conectados", "Ativo", "#40d67e"],
      ["Bryan", "Falando", "Mic ON", "#2ee0b6"],
      ["Equipe Dev", "Em call", "Ouvindo", "#8a94a3"],
    ], "Server Tokibi");
  }

  /** Renderiza miniatura de capa Steam com fallback vetorial quando o cache local ainda não existe. */
  const renderSteamThumb = (
    coverDataUrl: string | undefined | null,
    widthPx: number,
    heightPx: number,
    radiusPx: number,
    borderColor: string,
    iconPx: number,
  ): string => {
    const validCover = typeof coverDataUrl === "string" && coverDataUrl.startsWith("data:image/");
    return `
      <div style="width:${widthPx}px; height:${heightPx}px; flex:0 0 ${widthPx}px; border-radius:${radiusPx}px; overflow:hidden; display:flex; align-items:center; justify-content:center; border:1px solid ${borderColor}; background:radial-gradient(circle at 30% 25%, rgba(56,189,248,0.22), rgba(15,23,42,0.94)); box-shadow:0 3px 10px rgba(0,0,0,0.28);">
        ${validCover
          ? `<img src="${escapeHubHtml(coverDataUrl!)}" alt="" style="width:100%; height:100%; object-fit:cover; display:block;" />`
          : `<svg width="${iconPx}" height="${iconPx}" viewBox="0 0 24 24" fill="none" stroke="rgba(148,163,184,0.85)" stroke-width="1.8" aria-hidden="true"><rect x="3" y="7" width="18" height="10" rx="5"/><path d="M7.5 12h3M9 10.5v3"/><circle cx="15.5" cy="11" r="0.8" fill="currentColor"/><circle cx="17.5" cy="13" r="0.8" fill="currentColor"/></svg>`}
      </div>
    `;
  };

  /** Renderiza barra HUD gamer compacta com telemetria real (GPU/VRAM, CPU/Temp, RAM e Ping). */
  const renderSteamGamerHudHtml = (): string => {
    const hasRealSys = Boolean(sys.collectedAtEpoch);
    const gpuPct = hasRealSys ? sys.gpuPercent : 48;
    const cpuPct = hasRealSys ? sys.cpuPercent : 26;
    const ramPct = hasRealSys ? sys.memoryUsedPercent : 44;
    const vramUsedGb = hasRealSys ? (sys.gpuVramUsedMb / 1024).toFixed(1).replace(".", ",") : "4,2";
    const vramTotGb = hasRealSys && sys.gpuVramTotalMb > 0 ? `/${(sys.gpuVramTotalMb / 1024).toFixed(0)}G` : "G";
    const cpuTemp = hasRealSys && typeof sys.cpuTempC === "number" && sys.cpuTempC > 0
      ? `${Math.round(sys.cpuTempC)}°C`
      : "CPU";
    const ramGb = hasRealSys && sys.memoryUsedMb > 0 ? `${(sys.memoryUsedMb / 1024).toFixed(0)}G` : "RAM";
    const pingVal = hasRealSys && typeof sys.pingMs === "number" && sys.pingMs >= 0 ? `${Math.round(sys.pingMs)} ms` : (hasRealSys && sys.pingOk === false ? "Offline" : "14 ms");
    const pingColor = hasRealSys && sys.pingOk === false ? "#f87171" : (hasRealSys && typeof sys.pingMs === "number" && sys.pingMs > 85 ? "#fbbf24" : "#3ecf8e");
    const cells: Array<[string, string, number, string]> = [
      [`GPU · ${vramUsedGb}${vramTotGb}`, `${gpuPct}%`, gpuPct, "#3ecf8e"],
      [`CPU · ${cpuTemp}`, `${cpuPct}%`, cpuPct, "#60a5fa"],
      [`RAM · ${ramGb}`, `${ramPct}%`, ramPct, "#a78bfa"],
      ["REDE · PING", pingVal, hasRealSys && sys.pingOk === false ? 15 : 85, pingColor],
    ];
    return `
      <div style="display:grid; grid-template-columns:repeat(4, minmax(0, 1fr)); gap:5px;">
        ${cells.map(([lbl, val, pct, col]) => `
          <div style="padding:4px 6px; border-radius:7px; background:rgba(8,12,18,0.62); border:1px solid rgba(255,255,255,0.08); display:grid; gap:3px; min-width:0;">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:4px; min-width:0;">
              <span style="font-size:8px; font-weight:700; letter-spacing:0.04em; color:#94a3b8; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHubHtml(lbl)}</span>
              <strong style="font-size:10px; color:${col}; font-variant-numeric:tabular-nums; flex-shrink:0;">${escapeHubHtml(val)}</strong>
            </div>
            <div style="height:2.5px; border-radius:99px; background:rgba(255,255,255,0.08); overflow:hidden;">
              <div style="height:100%; width:${Math.max(6, Math.min(100, pct))}%; background:${col}; border-radius:99px;"></div>
            </div>
          </div>
        `).join("")}
      </div>
    `;
  };

  if (w.type === "steam-playing") {
    const rt = sig.steamRuntime;
    const activeGame = rt?.activeGame ?? null;
    const recentList = rt?.recentGames || [];
    const showCover = lpOptBool(w, "showCover", true);
    const showTimer = lpOptBool(w, "showSessionTimer", true);
    const showPlaytime = lpOptBool(w, "showPlaytime", true);
    const showHw = lpOptBool(w, "showHardwareStats", true);
    const idleBehavior = lpOptStr(w, "idleBehavior", "recent");
    const allowLaunch = lpOptBool(w, "allowLaunch", false);
    const isMapMock = w.id.startsWith("map_") && !activeGame && recentList.length === 0;

    if (activeGame || isMapMock) {
      const title = activeGame ? activeGame.title : "Hollow Knight";
      const stateLbl = activeGame ? (activeGame.stateLabel || "Jogando agora") : "Jogando agora";
      const sessSec = activeGame ? activeGame.sessionSec : 2_310;
      const playMin = activeGame ? activeGame.playtimeMinutes : 2_550;
      const playHours = playMin > 0 ? `${(playMin / 60).toFixed(1).replace(".", ",")} h na Steam` : "Sessão local";
      const matchingItem = activeGame ? recentList.find((g) => g.appId === activeGame.appId) : undefined;
      const diskLbl = matchingItem && matchingItem.sizeOnDiskMb > 0
        ? `${(matchingItem.sizeOnDiskMb / 1024).toFixed(1).replace(".", ",")} GB em disco`
        : `${rt?.installedCount || 0} jogos locais`;
      const coverUrl = showCover ? activeGame?.coverDataUrl : null;
      const hasCover = Boolean(coverUrl && coverUrl.startsWith("data:image/"));
      return `
        <div class="gh-lp-w gh-lp-card" style="${styleSpan}; position:relative; overflow:hidden; display:flex; flex-direction:column; justify-content:space-between; gap:8px; padding:11px 13px; border-color:rgba(62,207,142,0.52); background:linear-gradient(155deg, rgba(14,44,36,0.94), rgba(10,14,20,0.98));">
          ${hasCover ? `<img src="${escapeHubHtml(coverUrl!)}" alt="" style="position:absolute; inset:0; width:100%; height:100%; object-fit:cover; opacity:0.24; filter:blur(14px) saturate(1.3) scale(1.18); pointer-events:none;" />` : ""}
          <div style="position:relative; display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <div style="display:flex; align-items:center; gap:6px;">
              <span class="gh-lp-stat-lbl" style="color:#3ecf8e;">● STEAM · ${escapeHubHtml(stateLbl.toUpperCase())}</span>
              ${activeGame ? `<span style="font-size:9px; padding:1px 6px; border-radius:99px; background:rgba(255,255,255,0.08); color:#cbd5e1;">#${activeGame.appId}</span>` : ""}
            </div>
            ${showTimer ? `<span class="gh-lp-pill" style="border-color:rgba(62,207,142,0.52); background:rgba(16,46,36,0.82); color:#d1fae5; font-weight:700; font-variant-numeric:tabular-nums;">⏱ ${escapeHubHtml(formatMinutesSeconds(sessSec))}</span>` : ""}
          </div>
          <div style="position:relative; flex:1; display:flex; align-items:center; gap:12px; min-width:0;">
            ${showCover ? renderSteamThumb(coverUrl, 96, 56, 9, "rgba(62,207,142,0.58)", 24) : ""}
            <div style="min-width:0; display:grid; gap:4px; flex:1;">
              <strong style="font-size:16.5px; line-height:1.15; color:#ffffff; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden;">${escapeHubHtml(title)}</strong>
              ${showPlaytime ? `<span class="gh-lp-stat-sub" style="color:#cbd5e1;">🏆 <strong style="color:#f8fafc;">${escapeHubHtml(playHours)}</strong> · 💾 ${escapeHubHtml(diskLbl)}</span>` : `<span class="gh-lp-stat-sub" style="color:#cbd5e1;">💾 ${escapeHubHtml(diskLbl)}</span>`}
            </div>
          </div>
          ${showHw ? `<div style="position:relative;">${renderSteamGamerHudHtml()}</div>` : ""}
        </div>
      `;
    }

    if (idleBehavior === "launcher" && recentList.length > 0) {
      return `
        <div class="gh-lp-w gh-lp-card" style="${styleSpan}; display:flex; flex-direction:column; gap:7px; padding:10px 12px;">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <span class="gh-lp-stat-lbl" style="color:#60a5fa;">STEAM · INICIAR RÁPIDO</span>
            <span style="font-size:10px; color:#8a94a3;">${rt?.installedCount || recentList.length} jogos</span>
          </div>
          <div style="flex:1; min-height:0; display:flex; flex-direction:column; gap:5px;">
            ${recentList.slice(0, 3).map((g) => `
              <div style="flex:1; min-height:0; display:flex; align-items:center; justify-content:space-between; gap:8px; padding:5px 8px; border-radius:8px; background:rgba(255,255,255,0.035); border:1px solid rgba(255,255,255,0.07); font-size:11px;">
                <div style="display:flex; align-items:center; gap:8px; min-width:0; flex:1;">
                  ${showCover ? renderSteamThumb(g.coverDataUrl, 44, 26, 5, "rgba(96,165,250,0.28)", 14) : ""}
                  <span style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis; font-weight:600; color:#eef2f6;">${escapeHubHtml(g.title)}</span>
                </div>
                <div style="display:flex; align-items:center; gap:6px; flex-shrink:0;">
                  ${showPlaytime && g.playtimeMinutes > 0 ? `<span style="color:#8a94a3; font-size:10px;">${(g.playtimeMinutes / 60).toFixed(1).replace(".", ",")} h</span>` : ""}
                  ${allowLaunch ? `<button type="button" class="gh-btn is-sm is-mint" data-gh-lp-steam-launch="${g.appId}">▶ Jogar</button>` : ""}
                </div>
              </div>
            `).join("")}
          </div>
        </div>
      `;
    }

    const lastGame = idleBehavior === "recent" ? recentList[0] : undefined;
    if (lastGame) {
      const coverUrl = showCover ? lastGame.coverDataUrl : null;
      const hasCover = Boolean(coverUrl && coverUrl.startsWith("data:image/"));
      const playHours = lastGame.playtimeMinutes > 0
        ? `${(lastGame.playtimeMinutes / 60).toFixed(1).replace(".", ",")} h acumuladas`
        : `${lastGame.sizeOnDiskMb > 0 ? `${(lastGame.sizeOnDiskMb / 1024).toFixed(1).replace(".", ",")} GB` : "Instalado"}`;
      return `
        <div class="gh-lp-w gh-lp-card" style="${styleSpan}; position:relative; overflow:hidden; display:flex; flex-direction:column; justify-content:space-between; gap:8px; padding:11px 13px;">
          ${hasCover ? `<img src="${escapeHubHtml(coverUrl!)}" alt="" style="position:absolute; inset:0; width:100%; height:100%; object-fit:cover; opacity:0.12; filter:blur(12px) scale(1.15); pointer-events:none;" />` : ""}
          <div style="position:relative; display:flex; justify-content:space-between; align-items:center; gap:6px;">
            <span class="gh-lp-stat-lbl" style="color:#60a5fa;">STEAM · ÚLTIMO JOGO</span>
            <span style="font-size:10px; color:#8a94a3;">${rt?.installedCount || 0} na biblioteca</span>
          </div>
          <div style="position:relative; flex:1; display:flex; align-items:center; gap:10px; min-width:0;">
            ${showCover ? renderSteamThumb(coverUrl, 68, 40, 7, "rgba(96,165,250,0.34)", 18) : ""}
            <div style="min-width:0; display:grid; gap:2px; flex:1;">
              <strong style="font-size:14.5px; color:#eef2f6; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHubHtml(lastGame.title)}</strong>
              ${showPlaytime ? `<span class="gh-lp-stat-sub">${escapeHubHtml(playHours)}</span>` : ""}
            </div>
            ${allowLaunch ? `<button type="button" class="gh-btn is-sm is-mint" data-gh-lp-steam-launch="${lastGame.appId}">▶ Abrir</button>` : ""}
          </div>
          <span class="gh-lp-stat-sub" style="position:relative;">Nenhum jogo aberto agora · atualização automática</span>
        </div>
      `;
    }

    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:space-between; padding:11px 13px;">
        <span class="gh-lp-stat-lbl" style="color:#60a5fa;">JOGANDO AGORA · STEAM</span>
        <strong style="font-size:14px; color:#eef2f6;">${rt?.steamInstalled ? "Nenhuma partida aberta" : "Steam não detectada"}</strong>
        <span class="gh-lp-stat-sub">${rt?.steamInstalled ? `${rt.installedCount} jogos prontos na biblioteca local` : "Instale ou abra a Steam para acompanhar sessões"}</span>
      </div>
    `;
  }

  if (w.type === "steam-library") {
    const rt = sig.steamRuntime;
    const recent = rt?.recentGames || [];
    const activeGame = rt?.activeGame ?? null;
    const allowLaunch = lpOptBool(w, "allowLaunch", false);
    const showCover = lpOptBool(w, "showCover", true);
    const limit = Math.max(2, Math.min(6, lpOptNum(w, "limit", 3)));
    if (recent.length > 0 || activeGame) {
      const runningItem = recent.find((g) => g.runningNow);
      const hero = activeGame ?? (runningItem
        ? {
          appId: runningItem.appId,
          title: runningItem.title,
          coverDataUrl: runningItem.coverDataUrl,
          sessionSec: 0,
          playtimeMinutes: runningItem.playtimeMinutes,
          stateLabel: "Jogando agora",
        }
        : null);
      const hasHeroCover = showCover && Boolean(hero?.coverDataUrl && hero.coverDataUrl.startsWith("data:image/"));
      const secondaryList = hero
        ? recent.filter((g) => g.appId !== hero.appId).slice(0, Math.max(1, limit - 1))
        : recent.slice(0, limit);
      const heroMatch = hero ? recent.find((g) => g.appId === hero.appId) : undefined;
      const heroDiskLbl = heroMatch && heroMatch.sizeOnDiskMb > 0
        ? `${(heroMatch.sizeOnDiskMb / 1024).toFixed(1).replace(".", ",")} GB`
        : "Biblioteca Steam";
      const totalDiskGb = recent.reduce((acc, g) => acc + (g.sizeOnDiskMb || 0), 0) / 1024;
      const totalHrs = Math.round(recent.reduce((acc, g) => acc + (g.playtimeMinutes || 0), 0) / 60);

      return `
        <div class="gh-lp-w gh-lp-card" style="${styleSpan}; display:flex; flex-direction:column; gap:7px; padding:10px 12px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <span class="gh-lp-stat-lbl" style="color:${hero ? "#3ecf8e" : "#60a5fa"};">${hero ? "BIBLIOTECA STEAM · AO VIVO" : "BIBLIOTECA STEAM"}</span>
            <span class="gh-lp-pill" style="font-size:9.5px; padding:1px 7px; border-color:rgba(255,255,255,0.10); color:#9aa4b2;">${rt?.installedCount || recent.length} jogos${totalDiskGb >= 1 ? ` · ${totalDiskGb.toFixed(0)} GB` : ""}${totalHrs > 0 ? ` · ${totalHrs} h` : ""}</span>
          </div>
          ${hero ? `
            <div style="flex:1; min-height:0; display:flex; flex-direction:column; gap:6px;">
              <div style="flex:1; min-height:112px; position:relative; overflow:hidden; display:flex; flex-direction:column; justify-content:space-between; gap:8px; padding:10px 11px; border-radius:11px; border:1px solid rgba(62,207,142,0.54); background:linear-gradient(145deg, rgba(15,48,38,0.95), rgba(10,15,21,0.98)); box-shadow:0 8px 22px rgba(0,0,0,0.34);">
                ${hasHeroCover ? `<img src="${escapeHubHtml(hero.coverDataUrl!)}" alt="" style="position:absolute; inset:0; width:100%; height:100%; object-fit:cover; opacity:0.25; filter:blur(13px) saturate(1.3) scale(1.18); pointer-events:none;" />` : ""}
                <div style="position:relative; display:flex; align-items:center; justify-content:space-between; gap:8px;">
                  <div style="display:flex; align-items:center; gap:6px;">
                    <span style="font-size:9.5px; font-weight:800; letter-spacing:0.06em; color:#3ecf8e;">● JOGANDO AGORA</span>
                    <span style="font-size:9px; padding:1px 6px; border-radius:99px; background:rgba(255,255,255,0.08); color:#cbd5e1;">#${hero.appId}</span>
                  </div>
                  ${hero.sessionSec > 0 ? `<span class="gh-lp-pill" style="padding:2px 8px; border-color:rgba(62,207,142,0.52); background:rgba(16,46,36,0.82); color:#d1fae5; font-size:10.5px; font-weight:700; font-variant-numeric:tabular-nums;">⏱ ${escapeHubHtml(formatMinutesSeconds(hero.sessionSec))}</span>` : ""}
                </div>
                <div style="position:relative; flex:1; display:flex; align-items:center; gap:12px; min-width:0;">
                  ${showCover ? renderSteamThumb(hero.coverDataUrl, 114, 66, 9, "rgba(62,207,142,0.58)", 24) : ""}
                  <div style="position:relative; min-width:0; flex:1; display:grid; gap:4px;">
                    <strong style="font-size:16px; line-height:1.15; color:#ffffff; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden;">${escapeHubHtml(hero.title)}</strong>
                    <div style="display:flex; flex-wrap:wrap; align-items:center; gap:6px; font-size:10px; color:#cbd5e1;">
                      <span>🏆 <strong style="color:#f8fafc;">${hero.playtimeMinutes > 0 ? `${(hero.playtimeMinutes / 60).toFixed(1).replace(".", ",")} h na Steam` : "Sessão local"}</strong></span>
                      <span style="color:#64748b;">•</span>
                      <span>💾 ${escapeHubHtml(heroDiskLbl)}</span>
                    </div>
                  </div>
                </div>
                <div style="position:relative;">${renderSteamGamerHudHtml()}</div>
              </div>
              ${secondaryList.length > 0 ? `
                <div style="flex:0 0 auto; display:grid; grid-template-columns:repeat(${secondaryList.length >= 2 ? 2 : 1}, minmax(0, 1fr)); gap:5px;">
                  ${secondaryList.map((g) => {
                    const hrs = g.playtimeMinutes > 0 ? `${(g.playtimeMinutes / 60).toFixed(1).replace(".", ",")} h` : "Local";
                    const diskLbl = g.sizeOnDiskMb > 0 ? `${(g.sizeOnDiskMb / 1024).toFixed(1).replace(".", ",")} GB` : "Steam";
                    return `
                      <div style="display:flex; align-items:center; justify-content:space-between; gap:7px; padding:5px 8px; border-radius:8px; background:rgba(255,255,255,0.032); border:1px solid rgba(255,255,255,0.07); min-width:0;">
                        <div style="display:flex; align-items:center; gap:7px; min-width:0; flex:1;">
                          ${showCover ? renderSteamThumb(g.coverDataUrl, 38, 22, 5, "rgba(255,255,255,0.14)", 13) : ""}
                          <div style="min-width:0; display:grid; gap:1px;">
                            <span style="font-size:10.5px; font-weight:600; color:#e2e8f0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHubHtml(g.title)}</span>
                            <span style="font-size:8.5px; color:#8a94a3; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHubHtml(hrs)} · ${escapeHubHtml(diskLbl)}</span>
                          </div>
                        </div>
                        <div style="display:flex; align-items:center; gap:5px; flex-shrink:0;">
                          <span style="font-size:9px; color:#60a5fa; font-weight:700;">Pronto</span>
                          ${allowLaunch ? `<button type="button" class="gh-btn is-sm" data-gh-lp-steam-launch="${g.appId}">▶</button>` : ""}
                        </div>
                      </div>
                    `;
                  }).join("")}
                </div>
              ` : ""}
            </div>
          ` : `
            <div style="flex:1; min-height:0; display:flex; flex-direction:column; gap:5px;">
              ${secondaryList.map((g, idx) => {
                const hrs = g.playtimeMinutes > 0 ? `${(g.playtimeMinutes / 60).toFixed(1).replace(".", ",")} h` : "Local";
                const diskLbl = g.sizeOnDiskMb > 0 ? `${(g.sizeOnDiskMb / 1024).toFixed(1).replace(".", ",")} GB` : "Steam";
                const highlightFirst = idx === 0;
                return `
                  <div style="flex:1; min-height:30px; display:flex; justify-content:space-between; align-items:center; gap:8px; padding:4px 8px; border-radius:8px; background:${highlightFirst ? "rgba(96,165,250,0.09)" : "rgba(255,255,255,0.03)"}; border:1px solid ${highlightFirst ? "rgba(96,165,250,0.28)" : "rgba(255,255,255,0.06)"};">
                    <div style="display:flex; align-items:center; gap:8px; min-width:0; flex:1;">
                      ${showCover ? renderSteamThumb(g.coverDataUrl, highlightFirst ? 60 : 48, highlightFirst ? 35 : 28, 6, highlightFirst ? "rgba(96,165,250,0.40)" : "rgba(255,255,255,0.12)", 15) : ""}
                      <div style="min-width:0; display:grid; gap:1px;">
                        <span style="font-size:${highlightFirst ? "12px" : "11px"}; font-weight:700; color:#eef2f6; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHubHtml(g.title)}</span>
                        <span style="font-size:9px; color:#8a94a3; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHubHtml(diskLbl)}${highlightFirst ? " · Último jogado" : ""}</span>
                      </div>
                    </div>
                    <div style="display:flex; align-items:center; gap:6px; flex-shrink:0; font-size:10px;">
                      <span style="color:#9aa4b2; font-variant-numeric:tabular-nums;">${escapeHubHtml(hrs)}</span>
                      <span style="color:#60a5fa; font-weight:700;">Pronto</span>
                      ${allowLaunch ? `<button type="button" class="gh-btn is-sm" data-gh-lp-steam-launch="${g.appId}">▶</button>` : ""}
                    </div>
                  </div>
                `;
              }).join("")}
            </div>
          `}
        </div>
      `;
    }
    return renderCompactListCardHtml(styleSpan, "BIBLIOTECA STEAM", "#60a5fa", [
      ["Hollow Knight", "42,5 h", "Jogando", "#40d67e"],
      ["Balatro", "18,2 h", "Recente", "#e2bd83"],
      ["Hades II", "31,0 h", "Pronto", "#8a94a3"],
    ], rt?.steamInstalled ? `${rt.installedCount} locais` : "Demo");
  }

  if (w.type === "steam") {
    const rt = sig.steamRuntime;
    const recent = rt?.recentGames || [];
    const showOffline = lpOptBool(w, "offline", false);
    const sortBy = lpOptStr(w, "sort", "ingame");
    const showCover = lpOptBool(w, "showCover", true);
    const showStatusChip = lpOptBool(w, "showStatusChip", true);
    const g0 = recent[0];
    const g1 = recent[1];

    interface DemoSteamFriend {
      name: string;
      initials: string;
      avatarBg: string;
      state: "ingame" | "online" | "away" | "offline";
      stateText: string;
      gameTitle?: string;
      coverUrl?: string | null;
      elapsed?: string;
    }

    const baseFriends: DemoSteamFriend[] = [
      {
        name: "Kael",
        initials: "KL",
        avatarBg: "linear-gradient(135deg,#10b981,#047857)",
        state: "ingame",
        stateText: "Em partida",
        gameTitle: g0?.title || "Counter-Strike 2",
        coverUrl: g0?.coverDataUrl || null,
        elapsed: "há 42 min",
      },
      {
        name: "Nyx",
        initials: "NX",
        avatarBg: "linear-gradient(135deg,#38bdf8,#1d4ed8)",
        state: "ingame",
        stateText: "Co-op ativo",
        gameTitle: g1?.title || "Grand Theft Auto V",
        coverUrl: g1?.coverDataUrl || null,
        elapsed: "há 18 min",
      },
      {
        name: "Dante",
        initials: "DT",
        avatarBg: "linear-gradient(135deg,#8b5cf6,#6d28d9)",
        state: "online",
        stateText: "Online na Steam",
        elapsed: "Lobby",
      },
      {
        name: "Maya",
        initials: "MY",
        avatarBg: "linear-gradient(135deg,#f59e0b,#b45309)",
        state: "away",
        stateText: "Ausente",
        elapsed: "há 25 min",
      },
      {
        name: "Rafa",
        initials: "RF",
        avatarBg: "linear-gradient(135deg,#475569,#334155)",
        state: "offline",
        stateText: "Offline",
        elapsed: "Visto há 3 h",
      },
    ];

    const stateOrder: Record<DemoSteamFriend["state"], number> = { ingame: 0, online: 1, away: 2, offline: 3 };
    const visibleFriends = baseFriends
      .filter((f) => showOffline || f.state !== "offline")
      .sort((a, b) => {
        if (sortBy === "name") return a.name.localeCompare(b.name, "pt-BR");
        if (sortBy === "status") {
          const sa = a.state === "ingame" ? 0 : stateOrder[a.state];
          const sb = b.state === "ingame" ? 0 : stateOrder[b.state];
          return sa - sb || a.name.localeCompare(b.name, "pt-BR");
        }
        return stateOrder[a.state] - stateOrder[b.state];
      });
    const inGameCount = baseFriends.filter((f) => f.state === "ingame").length;
    const onlineCount = baseFriends.filter((f) => f.state === "online" || f.state === "away").length;
    const dotCol = (st: DemoSteamFriend["state"]): string => (
      st === "ingame" ? "#3ecf8e" : st === "online" ? "#60a5fa" : st === "away" ? "#fbbf24" : "#64748b"
    );

    return `
      <div class="gh-lp-w gh-lp-card gh-lp-steam-list-card" style="${styleSpan}; display:flex; flex-direction:column; gap:7px; padding:10px 12px;">
        <div class="gh-lp-steam-list-head" style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
          <div style="display:flex; align-items:center; gap:6px; min-width:0;">
            <span class="gh-lp-stat-lbl" style="color:#60a5fa;">AMIGOS STEAM</span>
            <span style="font-size:9px; padding:1px 6px; border-radius:99px; background:rgba(96,165,250,0.12); border:1px solid rgba(96,165,250,0.28); color:#93c5fd;">Prévia Web API</span>
          </div>
          ${showStatusChip ? `
            <div style="display:flex; align-items:center; gap:6px; font-size:9.5px; flex-shrink:0;">
              <span style="color:#3ecf8e; font-weight:700;">● ${inGameCount} jogando</span>
              <span style="color:#60a5fa; font-weight:600;">• ${onlineCount} online</span>
            </div>
          ` : ""}
        </div>
        <div class="gh-lp-steam-list" style="flex:1; min-height:0; display:flex; flex-direction:column; gap:5px;">
          ${visibleFriends.slice(0, 5).map((f) => {
            const col = dotCol(f.state);
            const inGame = f.state === "ingame";
            return `
              <div class="gh-lp-steam-list-row" style="flex:1; min-height:34px; display:flex; align-items:center; justify-content:space-between; gap:9px; padding:5px 8px; border-radius:9px; background:${inGame ? "rgba(62,207,142,0.08)" : "rgba(255,255,255,0.03)"}; border:1px solid ${inGame ? "rgba(62,207,142,0.28)" : "rgba(255,255,255,0.06)"};">
                <div style="display:flex; align-items:center; gap:9px; min-width:0; flex:1;">
                  <div class="gh-lp-steam-avatar" style="position:relative; width:32px; height:32px; flex:0 0 32px; border-radius:8px; background:${f.avatarBg}; border:1.5px solid ${col}; display:grid; place-items:center; font-size:11px; font-weight:800; color:#f8fafc; box-shadow:0 3px 8px rgba(0,0,0,0.28);">
                    ${escapeHubHtml(f.initials)}
                    <span style="position:absolute; right:-3px; bottom:-3px; width:9px; height:9px; border-radius:99px; background:${col}; border:2px solid #111317;"></span>
                  </div>
                  <div style="min-width:0; display:grid; gap:1px; flex:1;">
                    <div style="display:flex; align-items:center; gap:6px; min-width:0;">
                      <strong style="font-size:12px; color:#f1f5f9; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHubHtml(f.name)}</strong>
                      <span style="font-size:9px; color:${col}; font-weight:700; flex-shrink:0;">${escapeHubHtml(f.stateText)}</span>
                    </div>
                    <span style="font-size:10px; color:${inGame ? "#bbf7d0" : "#8a94a3"}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                      ${f.gameTitle ? `🎮 ${escapeHubHtml(f.gameTitle)}` : escapeHubHtml(f.elapsed || "")}
                    </span>
                  </div>
                </div>
                <div class="gh-lp-steam-event-side" style="display:flex; align-items:center; gap:7px; flex-shrink:0;">
                  ${showCover && f.gameTitle ? renderSteamThumb(f.coverUrl, 40, 24, 5, "rgba(62,207,142,0.34)", 12) : ""}
                  ${f.gameTitle && f.elapsed ? `<span style="font-size:9.5px; color:#8a94a3; font-variant-numeric:tabular-nums;">${escapeHubHtml(f.elapsed)}</span>` : ""}
                </div>
              </div>
            `;
          }).join("")}
        </div>
      </div>
    `;
  }

  if (w.type === "steam-activity") {
    const rt = sig.steamRuntime;
    const recent = rt?.recentGames || [];
    const eventFilter = lpOptStr(w, "events", "all");
    const showTimestamps = lpOptBool(w, "showTimestamps", true);
    const compact = lpOptBool(w, "compact", false);
    const g0 = recent[0];
    const g1 = recent[1];

    interface DemoSteamFeedItem {
      kind: "games" | "presence";
      actor: string;
      action: string;
      target: string;
      detail: string;
      timeAgo: string;
      accent: string;
      coverUrl?: string | null;
    }

    const feed: DemoSteamFeedItem[] = [
      {
        kind: "games",
        actor: "Kael",
        action: "começou a jogar",
        target: g0?.title || "Counter-Strike 2",
        detail: "Partida competitiva · Lobby aberto",
        timeAgo: "agora",
        accent: "#3ecf8e",
        coverUrl: g0?.coverDataUrl || null,
      },
      {
        kind: "presence",
        actor: "Dante",
        action: "ficou online na",
        target: "Steam",
        detail: "Disponível para jogar",
        timeAgo: "há 6 min",
        accent: "#60a5fa",
      },
      {
        kind: "games",
        actor: "Nyx",
        action: "entrou em",
        target: g1?.title || "Grand Theft Auto V",
        detail: "Sessão privada · Co-op",
        timeAgo: "há 18 min",
        accent: "#3ecf8e",
        coverUrl: g1?.coverDataUrl || null,
      },
      {
        kind: "presence",
        actor: "Maya",
        action: "saiu da partida e ficou",
        target: "Ausente",
        detail: "Último jogo: Balatro",
        timeAgo: "há 41 min",
        accent: "#fbbf24",
      },
    ];

    const filtered = feed.filter((ev) => eventFilter === "all" || ev.kind === eventFilter);
    return `
      <div class="gh-lp-w gh-lp-card gh-lp-steam-list-card" style="${styleSpan}; display:flex; flex-direction:column; gap:${compact ? "5px" : "7px"}; padding:10px 12px;">
        <div class="gh-lp-steam-list-head" style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
          <div style="display:flex; align-items:center; gap:6px; min-width:0;">
            <span class="gh-lp-stat-lbl" style="color:#60a5fa;">ATIVIDADE STEAM</span>
            <span style="font-size:9px; padding:1px 6px; border-radius:99px; background:rgba(96,165,250,0.12); border:1px solid rgba(96,165,250,0.28); color:#93c5fd;">Prévia Web API</span>
          </div>
          <span class="gh-lp-pill" style="font-size:9.5px; padding:1px 7px; border-color:rgba(255,255,255,0.10); color:#9aa4b2;">${filtered.length} alertas</span>
        </div>
        <div class="gh-lp-steam-list" style="flex:1; min-height:0; display:flex; flex-direction:column; gap:${compact ? "4px" : "5px"};">
          ${filtered.map((ev, idx) => `
            <div class="gh-lp-steam-list-row" style="flex:1; min-height:${compact ? "26px" : "34px"}; display:flex; align-items:center; justify-content:space-between; gap:8px; padding:${compact ? "4px 7px" : "5px 9px"}; border-radius:8px; background:${idx === 0 ? "rgba(62,207,142,0.07)" : "rgba(255,255,255,0.03)"}; border:1px solid ${idx === 0 ? "rgba(62,207,142,0.24)" : "rgba(255,255,255,0.06)"}; border-left:3px solid ${ev.accent};">
              <div style="min-width:0; flex:1; display:grid; gap:1px;">
                <div style="font-size:${compact ? "10.5px" : "11px"}; color:#e2e8f0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                  <strong style="color:#ffffff;">${escapeHubHtml(ev.actor)}</strong>
                  <span style="color:#94a3b8;"> ${escapeHubHtml(ev.action)} </span>
                  <strong style="color:${ev.accent};">${escapeHubHtml(ev.target)}</strong>
                </div>
                ${!compact ? `<span style="font-size:9px; color:#8a94a3; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHubHtml(ev.detail)}</span>` : ""}
              </div>
              <div class="gh-lp-steam-event-side" style="display:flex; align-items:center; gap:7px; flex-shrink:0;">
                ${!compact && ev.kind === "games" ? renderSteamThumb(ev.coverUrl, 36, 22, 5, "rgba(255,255,255,0.14)", 12) : ""}
                ${showTimestamps ? `<span style="font-size:9.5px; color:${idx === 0 ? "#3ecf8e" : "#8a94a3"}; font-weight:${idx === 0 ? "700" : "500"}; font-variant-numeric:tabular-nums;">${escapeHubHtml(ev.timeAgo)}</span>` : ""}
              </div>
            </div>
          `).join("")}
        </div>
      </div>
    `;
  }

  if (w.type === "apps") {
    return renderDeckActionCardHtml(styleSpan, "TODOS OS APLICATIVOS", "#2ee0b6", [
      ["app:code", "VS Code"],
      ["app:wt", "Terminal"],
      ["app:brave", "Brave"],
      ["app:spot", "Spotify"],
      ["app:obs", "OBS Studio"],
      ["app:exp", "Arquivos"],
    ], 3);
  }

  if (w.type === "obs") {
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:space-between; gap:6px; border-color:rgba(232,74,88,0.34);">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="gh-lp-stat-lbl" style="color:#38bdf8;">OBS STUDIO</span>
          <span style="font-size:10px; font-weight:700; color:#e84a58;">● REC 00:14:32</span>
        </div>
        <div style="font-size:12px; font-weight:600; color:#eef2f6;">Cena: Tela + Câmera</div>
        <div class="gh-lp-deck-grid cols-3">
          <button type="button" class="gh-lp-deck-btn" aria-pressed="true">Gravar</button>
          <button type="button" class="gh-lp-deck-btn">Stream</button>
          <button type="button" class="gh-lp-deck-btn">Replay</button>
        </div>
      </div>
    `;
  }

  if (w.type === "dictate") {
    const bars = [26, 52, 84, 64, 92, 46, 70, 38, 60, 28];
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:space-between; gap:6px;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="gh-lp-stat-lbl" style="color:#f06c4e;">DITADO DE VOZ</span>
          <span class="gh-lp-mini-chip is-active">Win + H</span>
        </div>
        <div style="display:flex; align-items:center; gap:3px; height:26px;">
          ${bars.map((pct) => `<span style="flex:1; height:${pct}%; border-radius:99px; background:#f06c4e; opacity:0.85;"></span>`).join("")}
        </div>
        <span class="gh-lp-stat-sub">Toque para iniciar transcrição no PC</span>
      </div>
    `;
  }

  if (w.type === "command") {
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:space-between; gap:5px;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="gh-lp-stat-lbl" style="color:#2ee0b6;">COMANDO</span>
          <span style="font-size:9.5px; color:#40d67e;">Exit 0</span>
        </div>
        <code style="font-size:11px; padding:5px 7px; border-radius:6px; background:rgba(0,0,0,0.45); border:1px solid rgba(255,255,255,0.08); color:#e2bd83; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">$ cargo check --quiet</code>
        <span class="gh-lp-stat-sub">Execução segura via lista permitida</span>
      </div>
    `;
  }

  if (w.type === "ha") {
    return renderDeckActionCardHtml(styleSpan, "HOME ASSISTANT", "#38bdf8", [
      ["ha:desk", "💡 Bancada ON"],
      ["ha:ac", "❄ Ar · 22°C"],
      ["ha:led", "🌈 Fita LED"],
      ["ha:night", "🌙 Modo Noite"],
    ], 2);
  }

  if (w.type === "feeds" || w.type === "hackernews") {
    const isHn = w.type === "hackernews";
    return renderCompactListCardHtml(
      styleSpan,
      isHn ? "HACKER NEWS" : "FEEDS RSS",
      isHn ? "#f59e0b" : "#2ee0b6",
      isHn
        ? [
            ["Show HN: Local-first desktop hub", "há 2h", "▲ 342", "#f59e0b"],
            ["Zero-copy telemetry in Rust", "há 4h", "▲ 218", "#f59e0b"],
            ["Designing AMOLED dark palettes", "há 5h", "▲ 164", "#f59e0b"],
            ["Open-source WebView2 IPC patterns", "há 6h", "▲ 129", "#f59e0b"],
          ]
        : [
            ["Tokibi Release Notes v0.1.6", "Hoje", "Novo", "#2ee0b6"],
            ["Guia WebView2 + Tauri v2", "Ontem", "Artigo", "#8a94a3"],
            ["Pareamento USB Android em 1 clique", "2d", "Guia", "#8a94a3"],
          ],
      "Ao vivo",
    );
  }

  if (w.type === "exchange" || w.type === "crypto") {
    const isCrypto = w.type === "crypto";
    return renderCompactListCardHtml(
      styleSpan,
      isCrypto ? "CRIPTOMOEDAS" : "CÂMBIO",
      isCrypto ? "#f59e0b" : "#40d67e",
      isCrypto
        ? [
            ["BTC · Bitcoin", "US$ 98.420", "+2,1%", "#40d67e"],
            ["ETH · Ethereum", "US$ 3.480", "+1,4%", "#40d67e"],
            ["SOL · Solana", "US$ 212,40", "-0,6%", "#e84a58"],
          ]
        : [
            ["USD / BRL", "R$ 5,82", "+0,3%", "#40d67e"],
            ["EUR / BRL", "R$ 6,14", "-0,1%", "#e84a58"],
          ],
    );
  }

  if (w.type === "html") {
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:space-between; border-style:dashed; border-color:rgba(226,189,131,0.34);">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="gh-lp-stat-lbl" style="color:#e2bd83;">HTML PERSONALIZADO</span>
          <span class="gh-lp-mini-chip">Sandbox</span>
        </div>
        <div style="font-size:11px; color:#cbd5e1; font-family:Consolas, monospace;">&lt;div class="card"&gt;Tokibi&lt;/div&gt;</div>
        <span class="gh-lp-stat-sub">Renderização isolada sem acesso externo</span>
      </div>
    `;
  }

  if (w.type === "stack") {
    let activeTypes = ["clock", "weather", "media"];
    const rawStack = w.options?.widgets;
    if (typeof rawStack === "string" && rawStack.trim().startsWith("[")) {
      try {
        const parsed = JSON.parse(rawStack) as Array<{ type?: string; enabled?: boolean }>;
        const enabled = parsed.filter((it) => it && it.enabled !== false && it.type).map((it) => String(it.type));
        if (enabled.length) activeTypes = enabled;
      } catch {
        // Mantém camadas padrão caso JSON inválido.
      }
    }
    const showDots = lpOptBool(w, "showDots", true);
    const intervalSec = lpOptNum(w, "interval", 10);
    const layerNames = activeTypes.map((t) => GADGETS_WIDGET_CATALOG.find((c) => c.type === t)?.name || t);
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:space-between; gap:6px; box-shadow: 0 4px 0 -2px rgba(226,189,131,0.18);">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="gh-lp-stat-lbl" style="color:#e2bd83;">SMART STACK · 1/${activeTypes.length}</span>
          ${showDots ? `<span style="display:inline-flex; gap:4px;">${activeTypes.slice(0, 5).map((_, idx) => `<i style="width:${idx === 0 ? 12 : 4}px; height:4px; border-radius:9px; background:${idx === 0 ? "#e2bd83" : "rgba(255,255,255,0.25)"};"></i>`).join("")}</span>` : ""}
        </div>
        <div>
          <strong style="font-size:16px; font-weight:500;">${escapeHubHtml(layerNames[0] || "Camada 1")}</strong>
          <div class="gh-lp-stat-sub">${escapeHubHtml(layerNames.join(" · "))}${intervalSec > 0 ? ` · ${intervalSec}s` : " · Manual"}</div>
        </div>
      </div>
    `;
  }

  if (w.type === "pagebuttons") {
    const titleOpt = lpOptStr(w, "title", "").trim();
    const chosenIds = lpOptArray(w, "ids", []);
    const pickedPages = chosenIds.length
      ? cfg.pages.filter((pg) => chosenIds.includes(pg.id))
      : cfg.pages;
    const shownPages = (pickedPages.length ? pickedPages : cfg.pages).slice(0, 6);
    const cols = shownPages.length <= 2 ? shownPages.length : (shownPages.length <= 3 ? 3 : 4);
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:center; gap:5px; padding:8px 10px;">
        ${titleOpt ? `<span class="gh-lp-stat-lbl" style="color:#e2bd83;">${escapeHubHtml(titleOpt.toUpperCase())}</span>` : ""}
        <div class="gh-lp-deck-grid cols-${cols}" style="flex:1;">
          ${shownPages.map((pg, idx) => `
            <button type="button" class="gh-lp-deck-btn" aria-pressed="${idx === 0}">${escapeHubHtml(pg.name)}</button>
          `).join("")}
        </div>
      </div>
    `;
  }

  const deckSpec = CATALOG_DECK_ACTION_SPECS[w.type];
  if (deckSpec) {
    return renderDeckActionCardHtml(styleSpan, deckSpec.title, deckSpec.color, deckSpec.buttons, deckSpec.cols);
  }

  if (w.type === "midi-pad" || w.type === "osc-pad") {
    const isMidi = w.type === "midi-pad";
    return renderPadMatrixCardHtml(
      styleSpan,
      isMidi ? "PAD MIDI" : "PAD OSC",
      isMidi ? "#b280ff" : "#58a6ff",
      isMidi
        ? [["C3", true], ["D3", false], ["E3", false], ["F3", true], ["G3", false], ["A3", false], ["B3", false], ["C4", true]]
        : [["/scene/1", true], ["/fx/glow", false], ["/vol/+", false], ["/mute", true], ["/cue/1", false], ["/cue/2", false], ["/tap", true], ["/sync", false]],
    );
  }

  if (w.type === "obs-mixer" || w.type === "external-mixer") {
    const isObs = w.type === "obs-mixer";
    return renderFaderChannelsCardHtml(
      styleSpan,
      isObs ? "MIXER DO OBS" : "MIXER EXTERNO",
      isObs ? "#38bdf8" : "#e2bd83",
      isObs
        ? [["Mic/Aux", 78, "-4dB"], ["Desktop", 62, "-10dB"], ["Música", 48, "-16dB"], ["Alertas", 70, "-6dB"]]
        : [["Master", 82, "82%"], ["Mídia", 66, "66%"], ["Voz", 74, "74%"], ["Jogo", 54, "54%"]],
    );
  }

  if (w.type === "radio" || w.type === "playlists" || w.type === "media-queue" || w.type === "plex-queue" || w.type === "plex-playlists" || w.type === "media-favorites") {
    const nowTitle = sig.musicTitle && sig.musicTitle !== "Nada tocando" ? sig.musicTitle : "Late Night Refactoring";
    const metaMap: Record<string, { title: string; color: string; rows: Array<[string, string, string, string]> }> = {
      radio: {
        title: "RÁDIO NA INTERNET",
        color: "#e2bd83",
        rows: [
          ["▶ Lofi Focus 24/7", "128 kbps", "Tocando", "#40d67e"],
          ["SomaFM Groove", "Ambient", "Estação", "#8a94a3"],
          ["Jazz24 Live", "MP3 Stream", "Estação", "#8a94a3"],
        ],
      },
      playlists: {
        title: "PLAYLISTS",
        color: "#22c55e",
        rows: [
          ["Deep Code Flow", "34 faixas", "▶", "#22c55e"],
          ["Night Synthwave", "21 faixas", "Lista", "#8a94a3"],
          ["Descobertas", "18 faixas", "Lista", "#8a94a3"],
        ],
      },
      "media-queue": {
        title: "FILA DO SPOTIFY",
        color: "#22c55e",
        rows: [
          [`1. ${nowTitle}`, sig.musicArtist || "Atual", "Agora", "#22c55e"],
          ["2. Midnight City", "M83", "A seguir", "#8a94a3"],
          ["3. Resonance", "Home", "Fila", "#8a94a3"],
        ],
      },
      "plex-queue": {
        title: "FILA DO PLEX",
        color: "#f59e0b",
        rows: [
          [`1. ${nowTitle}`, "Servidor local", "Agora", "#f59e0b"],
          ["2. Ep. 02 · S03", "1080p", "A seguir", "#8a94a3"],
        ],
      },
      "plex-playlists": {
        title: "PLAYLISTS DO PLEX",
        color: "#f59e0b",
        rows: [
          ["Favoritos FLAC", "48 itens", "LAN", "#f59e0b"],
          ["Concertos HD", "12 vídeos", "LAN", "#8a94a3"],
        ],
      },
      "media-favorites": {
        title: "FAVORITOS DO SPOTIFY",
        color: "#22c55e",
        rows: [
          ["♥ Músicas curtidas", "Reproduzir", "Aleatório", "#22c55e"],
          [`♥ ${nowTitle}`, "Salva", "Ativa", "#8a94a3"],
        ],
      },
    };
    const m = metaMap[w.type];
    return renderCompactListCardHtml(styleSpan, m.title, m.color, m.rows);
  }

  if (w.type === "pc-listen") {
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:space-between;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="gh-lp-stat-lbl" style="color:#58a6ff;">OUVIR ÁUDIO DO PC</span>
          <span class="gh-lp-mini-chip">18 ms · Opus</span>
        </div>
        <div style="font-size:12px; color:#eef2f6;">Loopback: ${escapeHubHtml(sys.audio.defaultOutputName)}</div>
        <button type="button" class="gh-lp-deck-btn">🎧 Transmitir para o aparelho</button>
      </div>
    `;
  }

  if (w.type === "services") {
    return renderCompactListCardHtml(styleSpan, "SERVIÇOS DO SISTEMA", "#40d67e", [
      ["Tokibi Core HTTP", `Porta ${cfg.general.webhookPort || 9475}`, "Ativo", "#40d67e"],
      ["ADB Bridge USB", "127.0.0.1", "Pronto", "#40d67e"],
      ["SMTC Media Hook", "Windows", "Ativo", "#40d67e"],
    ]);
  }

  if (w.type === "meeting-status" || w.type === "meeting-timer") {
    const isTimer = w.type === "meeting-timer";
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:space-between;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="gh-lp-stat-lbl" style="color:${sys.audio.micInUse ? "#e84a58" : "#58a6ff"};">${isTimer ? "TIMER DE REUNIÃO" : "STATUS DA REUNIÃO"}</span>
          <span class="gh-lp-mini-chip">${sys.audio.micInUse ? "Em chamada" : "Livre"}</span>
        </div>
        <strong style="font-size:24px; font-weight:300; color:#f1ede6;">${isTimer ? "00:24:18" : (sys.audio.micMuted ? "Mic mudo" : "Mic aberto")}</strong>
        <span class="gh-lp-stat-sub">${isTimer ? "Cronômetro automático ao detectar microfone" : escapeHubHtml(sys.audio.defaultInputName)}</span>
      </div>
    `;
  }

  if (w.type === "obs-recording") {
    return `
      <div class="gh-lp-w gh-lp-card" style="${styleSpan}; justify-content:space-between;">
        <span class="gh-lp-stat-lbl" style="color:#e84a58;">GRAVAÇÃO &amp; LIVE OBS</span>
        <div class="gh-lp-deck-grid">
          <button type="button" class="gh-lp-deck-btn" style="border-color:rgba(232,74,88,0.65); color:#fda4af;">● REC 00:14</button>
          <button type="button" class="gh-lp-deck-btn">📡 LIVE OFF</button>
        </div>
      </div>
    `;
  }

  return null;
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
      <div class="gh-lp-stat-spark">${buildLiveSparkSvg(col, [0.18, 0.30, 0.22, 0.36, 0.25, 0.40, 0.24, 0.32])}</div>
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
          <strong>Ideal para a tela 12×6</strong><button class="gh-btn" type="button" data-gh-map-pv-mode="grid">Ver na tela 12×6</button>
        </div>` : widget}</div>
      </div>
    </div>`;
  }

  if (mode === "grid") {
    return `<div class="gh-map-stage gh-map-stage-grid" data-tone="${tone}">
      <div class="gh-map-board-shell">
        <div class="gh-map-board-cols" aria-hidden="true">${Array.from({ length: 12 }, (_, index) => `<span class="${index >= col && index < col + w ? "is-used" : ""}">${index + 1}</span>`).join("")}</div>
        <div class="gh-map-board-rows" aria-hidden="true">${Array.from({ length: 6 }, (_, index) => `<span class="${index >= row && index < row + h ? "is-used" : ""}">${index + 1}</span>`).join("")}</div>
        <div class="gh-map-board" role="group" aria-label="Grade 12 por 6. Coluna ${col + 1}, linha ${row + 1}, ocupa ${w} por ${h} células.">
          <div class="gh-map-board-slot" style="grid-column:${col + 1}/span ${w};grid-row:${row + 1}/span ${h}">${widget}</div>
        </div>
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
    const summarizeEsp = (it: { type?: string; title: string; sub: string; id?: string }): { lbl: string; val: string } => {
      const hint = `${it.id || ""} ${it.sub} ${it.title}`.toLowerCase();
      if (it.type === "stat") {
        if (hint.includes("gpu")) return { lbl: "GPU", val: `${sys.gpuPercent}%` };
        if (hint.includes("ram")) return { lbl: "RAM", val: `${sys.memoryUsedPercent}%` };
        if (hint.includes("rede") || hint.includes("net")) return { lbl: "REDE", val: `${sys.netRxKbps} KB/s` };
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
                    ${pg.widgets.length ? pg.widgets.map((w, idx) => renderLiveWidgetHtml(w, idx, snapshot, ui, pg.id, liveComp)).join("") : `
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
