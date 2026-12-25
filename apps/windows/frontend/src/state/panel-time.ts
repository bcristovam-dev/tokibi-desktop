import { computeMoonPhaseInfo, renderWeather3dIconHtml, weatherProblem, type WeatherWidgetRenderInput } from "./calendar-weather.js";
import type { GadgetsAiProviderQuota } from "./gadgets-hub.js";
import { readPanelBool } from "./panel-widget-values.js";
import { formatWeatherTempValue } from "./weather.js";

/** Campos de um cartão de tempo que ambas as superfícies recebem do host. */
interface TimeWidget {
  type: string;
  w: number;
  h: number;
  options?: Record<string, string>;
}

/** Dados já disponíveis no relógio do Painel e do Companion. */
interface DigitalClockData {
  hour12?: boolean;
  showSeconds?: boolean;
  language?: string;
  hostLabel?: string;
  appVersion?: string;
  batteryPercent?: number | null;
  batteryCharging?: boolean;
  quotas?: readonly GadgetsAiProviderQuota[];
  quotaMode?: "used" | "remaining";
  weather: WeatherWidgetRenderInput;
  ritualDone?: number;
  ritualTotal?: number;
  commitsToday?: number;
}

type EscapeText = (value: string) => string;

const DEFAULT_ZONES = [
  "Tallinn=Europe/Tallinn",
  "Istambul=Europe/Istanbul",
  "Londres=Europe/London",
  "Nova York=America/New_York",
  "Tóquio=Asia/Tokyo",
];
const DEFAULT_PROVIDERS = ["claude", "codex", "antigravity"];
const zoneFormats = new Map<string, Intl.DateTimeFormat | null>();
const pad = (value: number): string => String(value).padStart(2, "0");

/** Lê opções de lista do editor usando JSON e preserva os layouts antigos com linhas ou vírgulas. */
function readList(raw: string | undefined, fallback: readonly string[]): string[] {
  if (raw === undefined) return [...fallback];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((item): item is string => typeof item === "string").map((item) => item.trim()).filter(Boolean);
    }
  } catch {
    // O editor antigo gravava linhas diretamente.
  }
  return raw.split(/\r?\n|,/).map((item) => item.trim()).filter(Boolean);
}

/** Lê as partes da hora em `now` no fuso IANA `zone`, ou retorna ausência para fusos inválidos. */
function zonedClockParts(now: Date, zone: string): { h: number; m: number; s: number } | null {
  let formatter = zoneFormats.get(zone);
  if (formatter === undefined) {
    try {
      formatter = new Intl.DateTimeFormat("pt-BR", {
        timeZone: zone,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
      });
    } catch {
      formatter = null;
    }
    if (zoneFormats.size >= 64) zoneFormats.clear();
    zoneFormats.set(zone, formatter);
  }
  if (!formatter) return null;
  const parts = formatter.formatToParts(now);
  return {
    h: Number(parts.find((part) => part.type === "hour")?.value ?? 0),
    m: Number(parts.find((part) => part.type === "minute")?.value ?? 0),
    s: Number(parts.find((part) => part.type === "second")?.value ?? 0),
  };
}

/** Formata a hora de `now` para `zone`, inclusive para a legenda da prévia do Mapa. */
export function formatTimeZoneClock(now: Date, zone: string): string {
  const parts = zonedClockParts(now, zone);
  return parts ? `${pad(parts.h)}:${pad(parts.m)}` : "--:--";
}

/** Extrai hora e data locais para o cartão, o Mapa e a grade de páginas. */
export function readClockParts(hour12 = false, showSeconds = true, language = "pt-BR", now = new Date()) {
  const hour = now.getHours();
  return {
    hh: hour12 ? String(hour % 12 || 12) : pad(hour),
    mm: pad(now.getMinutes()),
    ss: showSeconds ? pad(now.getSeconds()) : "",
    ap: hour12 ? (hour < 12 ? "AM" : "PM") : "",
    dimColon: now.getSeconds() % 2 === 1,
    dateStr: now.toLocaleDateString(language === "en" ? "en-US" : "pt-BR", {
      weekday: "long", day: "numeric", month: "long",
    }),
  };
}

/** Renderiza cotas reais dos provedores escolhidos e segue o modo de exibição do Hub. */
function renderClockQuotas(options: TimeWidget["options"], data: DigitalClockData, escape: EscapeText): string {
  const providers = [...new Set(readList(options?.providers, DEFAULT_PROVIDERS).map((id) => id.toLowerCase()))];
  const items = providers.flatMap((id) => {
    const quota = data.quotas?.find((item) => item.provider === id);
    const window = quota?.windows[0];
    const percentage = data.quotaMode === "used" ? window?.usedPercent : window?.remainingPercent;
    if (!quota || !window || percentage === undefined || !Number.isFinite(percentage)) return [];
    const pct = Math.round(Math.max(0, Math.min(100, percentage)));
    const caption = `${quota.title || id} ${pct}%`;
    const detail = `${caption} ${data.quotaMode === "used" ? "usados" : "restantes"} · ${window.label}`;
    return `<span class="tk-clock-quota" title="${escape(detail)}">${escape(caption)}</span>`;
  });
  return items.length ? `<div class="tk-clock-quotas" aria-label="Cotas de IA">${items.join("")}</div>` : "";
}

/** Renderiza o relógio digital nas classes já usadas pelo Painel e pelo Companion. */
export function renderDigitalClock(
  widget: TimeWidget, data: DigitalClockData, prefix: "gh-lp" | "tm", escape: EscapeText, now = new Date(),
): string {
  const clock = readClockParts(data.hour12, data.showSeconds, data.language, now);
  const options = widget.options ?? {};
  const compact = widget.h <= 2 || widget.w <= 4;
  const showStatus = !compact && readPanelBool(options.status, true);
  const showDate = readPanelBool(options.date, true);
  const showWeather = !compact && readPanelBool(options.weather, true);
  const quotas = showStatus ? renderClockQuotas(options, data, escape) : "";
  const reserve = (showStatus ? 19 : 0) + (showDate ? 22 : 0) + (showWeather ? 46 : 0) + (quotas ? 18 : 0) + (compact ? 6 : 0);
  const battery = data.batteryPercent == null ? "" : `Bat ${data.batteryPercent}%${data.batteryCharging ? " ⚡" : ""}`;
  const status = [data.appVersion ? `v${data.appVersion}` : "", battery].filter(Boolean).join(" · ");
  const weather = data.weather;
  const unit = weather.temperatureUnit === "fahrenheit" ? "fahrenheit" : "celsius";
  const temp = weather.tempC == null ? "--°" : formatWeatherTempValue(weather.tempC, unit);
  const city = [weather.city, weather.region].filter(Boolean).join(" · ");
  const weatherLabel = [weather.tempC == null ? weatherProblem(weather.errorCode).label : weather.label || "Clima", city].filter(Boolean).join(" · ");
  const activity = `Ritual: ${data.ritualDone ?? 0}/${data.ritualTotal ?? 0} · Commits: ${data.commitsToday ?? 0}`;
  return `
    <div class="${prefix}-clock-wrap" style="--clock-reserve:${reserve}px;${compact ? " justify-content:flex-start;padding-top:4px;" : ""}">
      ${showStatus ? `<div class="${prefix}-status">
        <span class="${prefix}-status-dot"></span><span>${escape(data.hostLabel || "Tokibi")}</span>
        ${status ? `<span style="color:#93c5fd;">${escape(status)}</span>` : ""}
      </div>${quotas}` : ""}
      <div class="${prefix}-clock-digits"${compact ? ' style="--clock-max:48px;"' : ""}>
        <span class="${prefix}-clock-hh">${clock.hh}</span><span class="${prefix}-clock-colon${clock.dimColon ? " is-dim" : ""}">:</span><span class="${prefix}-clock-mm">${clock.mm}</span>
        ${clock.ss ? `<span class="${prefix}-clock-sec">${clock.ss}</span>` : ""}
        ${clock.ap ? `<span class="${prefix}-clock-ap">${clock.ap}</span>` : ""}
      </div>
      ${showDate ? `<div class="${prefix}-date">${escape(clock.dateStr)}</div>` : ""}
      ${showWeather ? `<div class="${prefix}-wx">
        ${renderWeather3dIconHtml(weather.condition, "weather-icon--hero-sm")}
        <span class="${prefix}-wx-temp">${escape(temp)}</span>
        <div class="${prefix}-wx-meta">
          <span>${escape(weatherLabel)}</span>
          <span>${escape(activity)}</span>
        </div>
      </div>` : ""}
    </div>`;
}

// Reaproveita os doze marcadores do mostrador em todos os relógios.
const HOUR_TICKS = Array.from({ length: 12 }, (_, index) => {
  const major = index % 3 === 0;
  return `<line x1="50" y1="9" x2="50" y2="${major ? 14.5 : 12}" stroke="${major ? "#f1ede6" : "rgba(255,255,255,0.28)"}" stroke-width="${major ? 1.8 : 1.1}" stroke-linecap="round" transform="rotate(${index * 30} 50 50)" />`;
}).join("");

/** Desenha a hora de `now`, o fuso e as opções do relógio analógico em `widget`. */
function renderAnalogClock(widget: TimeWidget, now: Date, city: string, escape: EscapeText): string {
  const options = widget.options ?? {};
  const zone = options.zone?.trim() ?? "";
  const parts = (zone && zonedClockParts(now, zone)) || { h: now.getHours(), m: now.getMinutes(), s: now.getSeconds() };
  const caption = options.label?.trim() || (zone ? zone.split("/").pop()?.replace(/_/g, " ") : city) || "Local";
  const numbers = readPanelBool(options.numbers, false) ? `
    <text x="50" y="23">12</text><text x="80" y="53">3</text>
    <text x="50" y="83">6</text><text x="20" y="53">9</text>` : "";
  return `<div class="tk-panel-time tk-panel-analog">
    <div class="tk-panel-analog-face">
      <svg viewBox="0 0 100 100" role="img" aria-label="${pad(parts.h)}:${pad(parts.m)}">
        <circle cx="50" cy="50" r="45" fill="rgba(255,255,255,0.025)" stroke="rgba(255,255,255,0.14)" stroke-width="1.6" />
        ${HOUR_TICKS}${numbers}
        <line x1="50" y1="50" x2="50" y2="27" stroke="#f1ede6" stroke-width="3" stroke-linecap="round" transform="rotate(${parts.h % 12 * 30 + parts.m * 0.5} 50 50)" />
        <line x1="50" y1="50" x2="50" y2="17" stroke="#e2e8f0" stroke-width="2" stroke-linecap="round" transform="rotate(${(parts.m * 6 + parts.s * 0.1).toFixed(1)} 50 50)" />
        ${readPanelBool(options.seconds, true) ? `<line x1="50" y1="56" x2="50" y2="14" stroke="var(--tk-analog-second, #e2bd83)" stroke-width="1.2" stroke-linecap="round" transform="rotate(${parts.s * 6} 50 50)" />` : ""}
        <circle cx="50" cy="50" r="2.8" fill="var(--tk-analog-second, #e2bd83)" />
      </svg>
    </div>
    <span class="tk-panel-time-sub">${escape(caption)}</span>
  </div>`;
}

/** Lista os fusos de `widget` com seus nomes configurados. Usa `now` para todos os horários. */
function renderWorldClocks(widget: TimeWidget, now: Date, escape: EscapeText): string {
  const zones = readList(widget.options?.zones, DEFAULT_ZONES);
  const entries = zones.length ? zones : ["São Paulo=America/Sao_Paulo"];
  return `<div class="tk-panel-time tk-panel-world" style="--panel-world-cols:${Math.min(entries.length, widget.w >= 6 ? 4 : 2)}">
    ${entries.map((item) => {
      const split = item.indexOf("=");
      const zone = split > 0 ? item.slice(split + 1).trim() : item;
      const city = split > 0 ? item.slice(0, split).trim() : (zone.split("/").pop()?.replace(/_/g, " ") || zone);
      return `<div class="tk-panel-world-cell"><span class="tk-panel-time-sub">${escape(city)}</span><strong>${zone ? formatTimeZoneClock(now, zone) : "--:--"}</strong></div>`;
    }).join("")}
  </div>`;
}

/** Calcula e exibe o progresso dos períodos locais, considerando a duração real de cada período. */
function renderTimeProgress(widget: TimeWidget, now: Date): string {
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
  const monday = d - (now.getDay() + 6) % 7;
  const elapsed = (start: Date, end: Date): number => Math.round(100 * Math.max(0, Math.min(1,
    (now.getTime() - start.getTime()) / (end.getTime() - start.getTime()))));
  const bars = [
    { label: "Dia", color: "#2ee0b6", pct: elapsed(new Date(y, m, d), new Date(y, m, d + 1)) },
    { label: "Semana", color: "#58a6ff", pct: elapsed(new Date(y, m, monday), new Date(y, m, monday + 7)) },
    { label: "Mês", color: "#e2bd83", pct: elapsed(new Date(y, m, 1), new Date(y, m + 1, 1)) },
  ];
  if (readPanelBool(widget.options?.showYear, true)) {
    bars.push({ label: "Ano", color: "#a78bfa", pct: elapsed(new Date(y, 0, 1), new Date(y + 1, 0, 1)) });
  }
  const showPercent = readPanelBool(widget.options?.showPercent, true);
  return `<div class="tk-panel-time tk-panel-progress${widget.h <= 2 ? " is-compact" : ""}">
    <span class="tk-panel-time-label">PROGRESSO DO TEMPO</span>
    <div class="tk-panel-progress-grid">
      ${bars.map(({ label, color, pct }) => `<div class="tk-panel-progress-item">
        <span>${label}${showPercent ? ` <strong style="color:${color};">${pct}%</strong>` : ""}</span>
        <div class="tk-panel-progress-track" role="progressbar" aria-label="${label}" aria-valuenow="${pct}"><div style="width:${pct}%;background:${color}"></div></div>
      </div>`).join("")}
    </div>
  </div>`;
}

/** Mostra o tempo restante de `now` até a data alvo de `widget`. */
function renderCountdown(widget: TimeWidget, now: Date, escape: EscapeText): string {
  const options = widget.options ?? {};
  const label = options.label?.trim() || (options.label === undefined ? "Ano Novo" : "Contagem");
  // Sem data escolhida, a contagem vai até o próximo Ano-Novo.
  const parsed = Date.parse((options.target ?? "").trim().replace(" ", "T"));
  const target = Number.isFinite(parsed) ? new Date(parsed) : new Date(now.getFullYear() + 1, 0, 1);
  const hours = Math.max(0, Math.floor((target.getTime() - now.getTime()) / 3_600_000));
  return `<div class="tk-panel-time tk-panel-countdown">
    <span class="tk-panel-time-label">${escape(label.toUpperCase())}</span>
    <div><strong>${Math.floor(hours / 24)}d</strong>${readPanelBool(options.showHours, true) ? `<span> ${hours % 24}h</span>` : ""}</div>
    <span class="tk-panel-time-sub">Até ${escape(target.toLocaleDateString("pt-BR"))}</span>
  </div>`;
}

/** Mostra a fase calculada em `now` e desenha a porção iluminada no lado crescente ou minguante. */
function renderMoon(widget: TimeWidget, now: Date, escape: EscapeText): string {
  const moon = computeMoonPhaseInfo(now);
  const waxing = moon.ageDays < 29.53058867 / 2;
  const arc = Math.abs(1 - moon.illumPct / 50) * 17;
  const terminator = moon.illumPct === 50 ? "Z"
    : `A${arc.toFixed(2)} 17 0 0 ${waxing === (moon.illumPct > 50) ? 1 : 0} 22 5 Z`;
  return `<div class="tk-panel-time tk-panel-moon">
    <div><span class="tk-panel-time-label">LUA</span>
      <strong>${escape(moon.label)}</strong>
      <span class="tk-panel-time-sub">${moon.illumPct}% iluminada${readPanelBool(widget.options?.showAge, true) ? ` · ${moon.ageDays.toLocaleString("pt-BR")} d` : ""}</span>
    </div>
    <svg viewBox="0 0 44 44" width="38" height="38" aria-hidden="true">
      <circle cx="22" cy="22" r="17" fill="#161b26" stroke="rgba(226,189,131,0.38)" stroke-width="1.4" />
      ${moon.illumPct > 0 ? `<path d="M22 5 A17 17 0 0 ${waxing ? 1 : 0} 22 39 ${terminator}" fill="#e2bd83" />` : ""}
    </svg>
  </div>`;
}

/** Renderiza o cartão de tempo `widget` no instante local `now`. Outros tipos seguem o fluxo da superfície. */
export function renderPanelTimeWidget(widget: TimeWidget, city: string, escape: EscapeText, now?: Date): string | null {
  switch (widget.type) {
    case "analog": return renderAnalogClock(widget, now ?? new Date(), city, escape);
    case "worldclock": return renderWorldClocks(widget, now ?? new Date(), escape);
    case "progress": return renderTimeProgress(widget, now ?? new Date());
    case "countdown": return renderCountdown(widget, now ?? new Date(), escape);
    case "moon": return renderMoon(widget, now ?? new Date(), escape);
    default: return null;
  }
}
