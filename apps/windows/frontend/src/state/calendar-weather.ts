import { buildWeatherIllustrationSvg, isWeatherConditionKind } from "../components/weather-icon.js";
import {
  formatWeatherTempValue,
  type WeatherCityCandidate,
  type WeatherConditionKind,
  type WeatherDailyPoint,
  type WeatherHourlyPoint,
} from "./weather.js";

/** Célula individual da grade mensal do calendário compartilhado. */
export interface CalendarGridCell {
  day: number;
  isOutside: boolean;
  isToday: boolean;
}

/** Modelo puro e imutável de um mês para exibição uniforme no Dock, Preview Desktop e Mobile. */
export interface CalendarMonthModel {
  monthYearLabel: string;
  todayBadgeLabel: string;
  weekdayHeaders: readonly string[];
  cells: CalendarGridCell[];
  rows: 5 | 6;
}

/** Dados consolidados de previsão do tempo normalizados a partir de `liveSignals` + preferências. */
export interface WeatherWidgetRenderInput {
  mode: "auto" | "manual";
  city: string;
  region: string;
  countryCode: string;
  temperatureUnit: string;
  forecastModel: string;
  tempC: number | null;
  apparentTempC: number | null;
  highTempC: number | null;
  lowTempC: number | null;
  windKmh: number;
  rainProbPercent: number;
  rainProbAvailable?: boolean;
  humidityPercent: number;
  condition: string;
  label: string;
  errorCode: string | null;
  sunriseLabel: string;
  sunsetLabel: string;
  daylightLabel: string;
  uvIndexMax?: number;
  hourly: WeatherHourlyPoint[];
  daily: WeatherDailyPoint[];
}

/** Explica um cartão de clima sem dados, no mesmo texto curto que o Core envia à placa (`weather_problem_label`).
 * @param code Último erro do motor de clima, ou vazio enquanto ele ainda busca (entrada).
 * @returns Título curto e o que fazer.
 */
export function weatherProblem(code: string | null | undefined): { label: string; help: string } {
  if (!code) return { label: "Buscando a previsão", help: "Os dados aparecem em instantes." };
  return code === "weather_location_unavailable" || code === "weather_location_invalid"
    ? { label: "Escolha a cidade", help: "Não foi possível achar a sua cidade pela internet. Toque em 📍 para escolher." }
    : { label: "Clima sem resposta", help: "O serviço de clima não respondeu. O Tokibi tenta de novo sozinho." };
}

/** Resume em uma linha a cidade, de onde ela veio e a leitura atual, para as telas de configuração.
 * @param sig Sinais ao vivo do Painel (entrada).
 * @param unit Unidade em vigor, `celsius` ou `fahrenheit` (entrada).
 */
export function weatherStatusText(
  sig: { weatherCity?: string; weatherRegion?: string; weatherMode?: string; weatherTempC?: number | null; weatherErrorCode?: string | null },
  unit: string,
): string {
  const place = [sig.weatherCity, sig.weatherRegion].filter(Boolean).join(" · ") || "Sem cidade";
  const origin = !sig.weatherCity ? "" : sig.weatherMode === "manual" ? "escolhida por você" : "localizada pela internet";
  const now = sig.weatherTempC == null ? weatherProblem(sig.weatherErrorCode).label : formatWeatherTempValue(sig.weatherTempC, unit, true);
  return [place, origin, now].filter(Boolean).join(" · ");
}

/** Estado efêmero do seletor de cidade embutido no widget de clima no Preview Desktop e Mobile. */
export interface WeatherPickerUiState {
  open: boolean;
  query: string;
  busy: boolean;
  error: string;
  candidates: WeatherCityCandidate[];
}

/** Opções de layout e prefixo de eventos para reutilização idêntica entre Preview Desktop e Mobile. */
export interface CalendarWeatherRenderOptions {
  prefix: "gh-lp" | "tm";
  widgetW: number;
  widgetH: number;
  isForecast: boolean;
  picker: WeatherPickerUiState;
  /** Intervalo preferido do widget `forecast` (`"hourly"` ou `"daily"`). */
  forecastMode?: "hourly" | "daily";
  /** Exibe sensação térmica no herói climático. */
  showFeelsLike?: boolean;
  /** Exibe temperatura máxima e mínima do dia. */
  showHighLow?: boolean;
}

const PT_MONTH_NAMES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
] as const;

const PT_WEEKDAY_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"] as const;
const PT_WEEKDAY_INITIALS = ["D", "S", "T", "Q", "Q", "S", "S"] as const;
const PT_WEEKDAY_INITIALS_MON = ["S", "T", "Q", "Q", "S", "S", "D"] as const;

/** Escapa caracteres especiais HTML para inserção segura em strings de template sem script.
 * @param raw Valor bruto exibido ao usuário (entrada).
 * @returns Texto escapado para conteúdo ou atributo HTML.
 */
function escapeSafeHtml(raw: unknown): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Cria estado inicial limpo do seletor rápido de cidade em widgets de clima.
 * @returns Estado fechado sem candidatos ou mensagens pendentes.
 */
export function makeInitialWeatherPickerState(): WeatherPickerUiState {
  return {
    open: false,
    query: "",
    busy: false,
    error: "",
    candidates: [],
  };
}

/** Normaliza uma string arbitrária para um dos `10` tipos visuais 3D fechados de clima.
 * @param raw Código textual de condição (`clear_day`, `storm`, etc., entrada opcional).
 * @returns Condição fechada segura (padrão `"partly_cloudy"`).
 */
export function normalizeWeatherKind(raw: string | undefined): WeatherConditionKind {
  return isWeatherConditionKind(raw) ? raw : "partly_cloudy";
}

/** Renderiza um ícone meteorológico 3D animado reutilizando diretamente o construtor SVG canônico do Top Notch.
 * @param condition Código da condição meteorológica atual ou prevista (entrada).
 * @param sizeClass Classe CSS de escala (`.weather-icon--hero`, `--hero-sm`, `--hour` ou `--day`, entrada).
 * @returns Container `span.tokibi-weather-icon` com o SVG 3D animado montado.
 */
export function renderWeather3dIconHtml(
  condition: string | undefined,
  sizeClass: "weather-icon--hero" | "weather-icon--hero-sm" | "weather-icon--hour" | "weather-icon--day",
): string {
  const kind = normalizeWeatherKind(condition);
  let svgMarkup = "";
  if (typeof document !== "undefined") {
    svgMarkup = buildWeatherIllustrationSvg(kind).outerHTML;
  } else {
    svgMarkup = `<svg viewBox="0 0 64 64" fill="none" aria-hidden="true"><circle cx="32" cy="32" r="14" fill="#fbbf24"/></svg>`;
  }
  return `<span class="tokibi-weather-icon ${sizeClass}" data-weather-kind="${escapeSafeHtml(kind)}" aria-hidden="true">${svgMarkup}</span>`;
}

/** Converte identificador técnico do modelo Open-Meteo em selo curto legível.
 * @param model Código configurado (`auto`, `ecmwf_ifs025`, `gfs_seamless`, etc., entrada).
 * @returns Rótulo curto exibido no cabeçalho do painel de previsão.
 */
export function formatForecastModelBadge(model: string): string {
  const clean = String(model || "auto").toLowerCase();
  if (clean === "ecmwf_ifs025") return "ECMWF";
  if (clean === "gfs_seamless") return "GFS";
  if (clean === "icon_seamless") return "ICON";
  if (clean === "ukmo_seamless") return "UKMO";
  return "Open-Meteo";
}

/** Gera matriz mensal completa (35 ou 42 células) espelhando fielmente o Calendário do Top Notch.
 * @param now Instante de referência local (padrão `new Date()`, entrada).
 * @param startMonday Quando `true`, inicia as colunas pela segunda-feira em vez de domingo (entrada opcional).
 * @returns Modelo com rótulo `Mês Ano`, selo `DiaSem, Dia` e células marcadas (`isOutside`, `isToday`).
 */
export function buildCalendarMonthModel(
  now: Date = new Date(),
  startMonday = false,
): CalendarMonthModel {
  const year = now.getFullYear();
  const month = now.getMonth();
  const today = now.getDate();
  const rawFirst = new Date(year, month, 1).getDay();
  const firstWeekday = startMonday ? (rawFirst + 6) % 7 : rawFirst;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const prevLastDay = new Date(year, month, 0).getDate();
  const rows: 5 | 6 = firstWeekday + daysInMonth > 35 ? 6 : 5;
  const totalCells = rows * 7;

  const cells: CalendarGridCell[] = [];
  // Preenche 35 ou 42 células sequenciais mantendo continuidade com o mês anterior e o próximo.
  for (let i = 0; i < totalCells; i += 1) {
    if (i < firstWeekday) {
      cells.push({
        day: prevLastDay - firstWeekday + i + 1,
        isOutside: true,
        isToday: false,
      });
    } else if (i < firstWeekday + daysInMonth) {
      const day = i - firstWeekday + 1;
      cells.push({
        day,
        isOutside: false,
        isToday: day === today,
      });
    } else {
      cells.push({
        day: i - firstWeekday - daysInMonth + 1,
        isOutside: true,
        isToday: false,
      });
    }
  }

  return {
    monthYearLabel: `${PT_MONTH_NAMES[month]} ${year}`,
    todayBadgeLabel: `${PT_WEEKDAY_SHORT[now.getDay()]}, ${today}`,
    weekdayHeaders: startMonday ? PT_WEEKDAY_INITIALS_MON : PT_WEEKDAY_INITIALS,
    cells,
    rows,
  };
}

/** Renderiza o conteúdo interno do card mensal **Calendário** com círculo dourado em `Hoje`.
 * @param now Instante local atual para destacar mês e dia corrente (entrada opcional).
 * @param compact Quando `true`, aperta espaçamentos verticais para células `<= 3` linhas (entrada opcional).
 * @param calOpts Opções de semana começando na segunda-feira e exibição do selo de hoje (entrada opcional).
 * @returns Marcação HTML completa do widget `calendar`.
 */
export function renderCalendarMonthWidgetInnerHtml(
  now: Date = new Date(),
  compact = false,
  calOpts?: { startMonday?: boolean; showTodayBadge?: boolean },
): string {
  const model = buildCalendarMonthModel(now, Boolean(calOpts?.startMonday));
  const showToday = calOpts?.showTodayBadge !== false;
  return `
    <div class="tk-cal-root${compact ? " is-compact" : ""}">
      <div class="tk-cal-head">
        <strong class="tk-cal-month">${escapeSafeHtml(model.monthYearLabel)}</strong>
        ${showToday ? `<span class="tk-cal-today-pill">${escapeSafeHtml(model.todayBadgeLabel)}</span>` : ""}
      </div>
      <div class="tk-cal-weekdays" aria-hidden="true">
        ${model.weekdayHeaders.map((w) => `<span>${w}</span>`).join("")}
      </div>
      <div class="tk-cal-grid rows-${model.rows}">
        ${model.cells
          .map(
            (c) =>
              `<span class="tk-cal-day${c.isOutside ? " is-outside" : ""}${c.isToday ? " is-today" : ""}">${c.day}</span>`,
          )
          .join("")}
      </div>
    </div>
  `;
}

/** Renderiza painel meteorológico completo (Top Notch / `notch-widget`) ou versão compacta conforme tamanho do widget.
 * @param data Snapshot atual e previsões horárias/diárias do clima (entrada).
 * @param opts Dimensões `w×h` na grade `12×6`, prefixo de data-attributes e estado do picker de cidade (entrada).
 * @returns Marcação HTML completa com ícone 3D animado, horas, 5 dias e seletor de cidade inline.
 */
export function renderWeatherForecastWidgetInnerHtml(
  data: WeatherWidgetRenderInput,
  opts: CalendarWeatherRenderOptions,
): string {
  const unit = data.temperatureUnit === "fahrenheit" ? "fahrenheit" : "celsius";
  const prefix = opts.prefix;
  const isCompactTile = opts.widgetW <= 4 && opts.widgetH <= 2;
  const isMediumCard = !isCompactTile && (opts.widgetW <= 4 || opts.widgetH <= 4);
  const isFullNotch = opts.widgetW >= 5 && opts.widgetH >= 5;

  const cityLabel = [data.city, data.region].filter(Boolean).join(" · ") || "Cidade não definida";
  const hasTemp = data.tempC !== null && Number.isFinite(data.tempC);
  const problem = weatherProblem(data.errorCode);
  const curTemp = hasTemp ? formatWeatherTempValue(data.tempC!, unit, !isFullNotch) : "--°";
  const hiTxt = data.highTempC !== null ? formatWeatherTempValue(data.highTempC, unit) : "--°";
  const loTxt = data.lowTempC !== null ? formatWeatherTempValue(data.lowTempC, unit) : "--°";
  const appTxt = data.apparentTempC !== null ? formatWeatherTempValue(data.apparentTempC, unit) : "";
  const modelBadge = formatForecastModelBadge(data.forecastModel);
  const modeTag = data.mode === "manual" ? "Manual" : "Auto";

  const pickerHtml = opts.picker.open
    ? `
      <div class="tk-wx-popover" role="dialog" aria-label="Escolher cidade da previsão">
        <div class="tk-wx-pop-head">
          <strong>Localidade da previsão</strong>
          <button type="button" class="tk-wx-icon-btn" data-${prefix}-wx-close="1" title="Fechar" aria-label="Fechar busca de cidade">✕</button>
        </div>
        <form class="tk-wx-pop-form" data-${prefix}-wx-form="1">
          <input
            type="search"
            id="${prefix}-wx-city-input"
            class="tk-wx-pop-input"
            value="${escapeSafeHtml(opts.picker.query)}"
            placeholder="Cidade (ex: Curitiba)"
            autocomplete="off"
          />
          <button type="submit" class="tk-wx-pop-btn is-primary"${opts.picker.busy ? " disabled" : ""}>${opts.picker.busy ? "..." : "Buscar"}</button>
          <button type="button" class="tk-wx-pop-btn" data-${prefix}-wx-auto="1" title="Detecção automática por IP"${opts.picker.busy ? " disabled" : ""}>Auto</button>
        </form>
        ${opts.picker.error ? `<div class="tk-wx-pop-status is-err">${escapeSafeHtml(opts.picker.error)}</div>` : ""}
        <div class="tk-wx-pop-list">
          ${opts.picker.candidates.length > 0
            ? opts.picker.candidates
                .slice(0, 5)
                .map(
                  (c, idx) => `
                  <button type="button" class="tk-wx-cand-btn" data-${prefix}-wx-pick="${idx}">
                    <span>${escapeSafeHtml(c.name)}</span>
                    <small>${escapeSafeHtml([c.region, c.countryCode].filter(Boolean).join(", "))}</small>
                  </button>
                `,
                )
                .join("")
            : !opts.picker.error
              ? `<div class="tk-wx-pop-hint">Busque qualquer cidade ou use detecção automática (${escapeSafeHtml(modeTag)}).</div>`
              : ""}
        </div>
      </div>
    `
    : "";

  const headerControls = `
    <div class="tk-wx-actions">
      <button type="button" class="tk-wx-pill-btn" data-${prefix}-wx-picker="1" title="Trocar cidade da previsão">
        <span>📍 ${escapeSafeHtml(data.city || "Cidade")}</span>
        <small>${escapeSafeHtml(modeTag)}</small>
      </button>
      <button type="button" class="tk-wx-icon-btn" data-${prefix}-wx-refresh="1" title="Atualizar previsão agora" aria-label="Atualizar previsão">↻</button>
    </div>
  `;

  if (isCompactTile) {
    return `
      <div class="tk-wx-root is-compact">
        <div class="tk-wx-head">
          <span class="tk-wx-lbl">${escapeSafeHtml(data.city || "CLIMA")} · ${escapeSafeHtml(modelBadge)}</span>
          <div class="tk-wx-actions">
            <button type="button" class="tk-wx-icon-btn" data-${prefix}-wx-picker="1" title="Cidade" aria-label="Trocar cidade">📍</button>
            <button type="button" class="tk-wx-icon-btn" data-${prefix}-wx-refresh="1" title="Atualizar" aria-label="Atualizar previsão">↻</button>
          </div>
        </div>
        <div class="tk-wx-hero is-compact">
          ${renderWeather3dIconHtml(data.condition, "weather-icon--hero-sm")}
          <div class="tk-wx-hero-nums">
            <div class="tk-wx-compact-temps">
              <strong class="tk-wx-temp">${escapeSafeHtml(curTemp)}</strong>
              ${opts.showFeelsLike !== false && appTxt ? `<span class="tk-wx-feels">Sensação ${escapeSafeHtml(appTxt)}</span>` : ""}
            </div>
            <span class="tk-wx-cond"${hasTemp ? "" : ` title="${escapeSafeHtml(problem.help)}"`}>${escapeSafeHtml(hasTemp ? data.label : problem.label)}${hasTemp && opts.showHighLow !== false ? ` · Máx ${escapeSafeHtml(hiTxt)} / Mín ${escapeSafeHtml(loTxt)}` : ""}</span>
          </div>
        </div>
        ${pickerHtml}
      </div>
    `;
  }

  const sunMeta = data.sunriseLabel && data.sunsetLabel
    ? `☀ ${escapeSafeHtml(data.sunriseLabel)} — ${escapeSafeHtml(data.sunsetLabel)}${data.daylightLabel ? ` (${escapeSafeHtml(data.daylightLabel)})` : ""}`
    : "";

  const hourlyLimit = isMediumCard ? 4 : 6;
  const hourlyItems = data.hourly.slice(0, hourlyLimit);
  const dailyLimit = isMediumCard ? 3 : 5;
  const dailyItems = data.daily.slice(0, dailyLimit);

  const hourlyHtml = hourlyItems.length > 0
    ? `
      <div class="tk-wx-hourly cols-${hourlyItems.length}">
        ${hourlyItems
          .map(
            (h) => `
            <div class="tk-wx-hr-item">
              <span class="tk-wx-hr-time">${escapeSafeHtml(h.timeLabel)}</span>
              ${renderWeather3dIconHtml(h.condition, "weather-icon--hour")}
              <strong class="tk-wx-hr-temp">${escapeSafeHtml(formatWeatherTempValue(h.temperatureC, unit))}</strong>
              ${h.precipitationProb >= 15 ? `<span class="tk-wx-prob">${h.precipitationProb}%</span>` : `<span class="tk-wx-prob is-muted">&nbsp;</span>`}
            </div>
          `,
          )
          .join("")}
      </div>
    `
    : "";

  const dailyHtml = dailyItems.length > 0
    ? `
      <div class="tk-wx-daily cols-${dailyItems.length}">
        ${dailyItems
          .map(
            (d, idx) => `
            <div class="tk-wx-day-item${idx === 0 || d.dayLabel === "Hoje" ? " is-today" : ""}">
              <span class="tk-wx-day-name">${escapeSafeHtml(d.dayLabel)}</span>
              ${renderWeather3dIconHtml(d.condition, "weather-icon--day")}
              <div class="tk-wx-day-temps">
                <strong>${escapeSafeHtml(formatWeatherTempValue(d.tempMaxC, unit))}</strong>
                <span>${escapeSafeHtml(formatWeatherTempValue(d.tempMinC, unit))}</span>
              </div>
              ${d.precipitationProb >= 15 ? `<span class="tk-wx-prob">💧${d.precipitationProb}%</span>` : ""}
            </div>
          `,
          )
          .join("")}
      </div>
    `
    : "";

  return `
    <div class="tk-wx-root${isFullNotch ? " is-full" : " is-medium"}">
      <div class="tk-wx-head">
        <div class="tk-wx-title-grp">
          <span class="tk-wx-lbl">${opts.isForecast ? "PREVISÃO" : "CLIMA"} · ${escapeSafeHtml(modelBadge)}</span>
          <span class="tk-wx-place">${escapeSafeHtml(cityLabel)}</span>
        </div>
        ${headerControls}
      </div>

      <div class="tk-wx-hero">
        <div class="tk-wx-hero-left">
          ${renderWeather3dIconHtml(data.condition, isFullNotch ? "weather-icon--hero" : "weather-icon--hero-sm")}
          <div class="tk-wx-temp-wrap">
            <strong class="tk-wx-temp">${escapeSafeHtml(curTemp)}</strong>
            ${opts.showFeelsLike !== false && appTxt ? `<span class="tk-wx-feels">Sensação ${escapeSafeHtml(appTxt)}</span>` : ""}
          </div>
        </div>
        <div class="tk-wx-hero-meta">
          <strong class="tk-wx-cond-title">${escapeSafeHtml(hasTemp ? data.label : problem.label)}</strong>
          ${!hasTemp ? "" : opts.showHighLow !== false ? `<span class="tk-wx-meta-line">Máx ${escapeSafeHtml(hiTxt)} · Mín ${escapeSafeHtml(loTxt)} · 💨 ${data.windKmh} km/h</span>` : `<span class="tk-wx-meta-line">💨 ${data.windKmh} km/h</span>`}
          ${hasTemp && opts.showFeelsLike !== false ? `<span class="tk-wx-meta-line">💧 Chuva ${data.rainProbPercent}% · Umid. ${data.humidityPercent}%</span>` : ""}
          ${isFullNotch && sunMeta ? `<span class="tk-wx-meta-line is-sun">${sunMeta}</span>` : ""}
        </div>
      </div>

      ${!hasTemp ? `<div class="tk-wx-err-banner">${escapeSafeHtml(problem.help)}</div>`
        : data.errorCode ? '<div class="tk-wx-err-banner">Sem resposta nova do serviço de clima. Esta é a última leitura.</div>' : ""}
      ${opts.forecastMode === "daily" ? dailyHtml : hourlyHtml}
      ${opts.forecastMode === "daily"
        ? (isFullNotch ? hourlyHtml : "")
        : (!isMediumCard || hourlyItems.length === 0 ? dailyHtml : `<div class="tk-wx-mini-days">${dailyItems.map((d) => `<span class="tk-wx-mini-day-chip">${escapeSafeHtml(d.dayLabel)} ${escapeSafeHtml(formatWeatherTempValue(d.tempMaxC, unit))}/${escapeSafeHtml(formatWeatherTempValue(d.tempMinC, unit))}</span>`).join("")}</div>`)}
      ${pickerHtml}
    </div>
  `;
}

/** Calcula fase lunar astronômica aproximada (ciclo sinódico médio) para exibição fiel no widget `moon`.
 * @param now Data de referência (entrada).
 * @returns Nome da fase em PT-BR e fração iluminada `0..100`.
 */
export function computeMoonPhaseInfo(now: Date): { label: string; illumPct: number; ageDays: number } {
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

/** Renderiza nascer e pôr do sol, duração de luz, fase lunar e UV máximo quando disponível.
 * @param data Sinais meteorológicos ativos já sanitizados (entrada).
 * @param sunOpts Flags de exibição de luz do dia e fase lunar (entrada opcional).
 * @returns Marcação HTML completa do widget `sun`.
 */
export function renderSunCycleWidgetInnerHtml(
  data: WeatherWidgetRenderInput,
  sunOpts?: { showDaylight?: boolean; showMoon?: boolean; now?: Date },
): string {
  const sunrise = data.sunriseLabel || "--:--";
  const sunset = data.sunsetLabel || "--:--";
  const moon = sunOpts?.showMoon !== false ? computeMoonPhaseInfo(sunOpts?.now ?? new Date()) : undefined;
  const details = [
    sunOpts?.showDaylight !== false && data.daylightLabel && data.daylightLabel !== "—"
      ? `Luz do dia ${data.daylightLabel}` : "",
    moon ? `${moon.label} · ${moon.illumPct}% iluminada` : "",
    data.uvIndexMax !== undefined && Number.isFinite(data.uvIndexMax)
      ? `UV máx. ${data.uvIndexMax.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}` : "",
  ].filter(Boolean);
  return `
    <div class="tk-sun-root">
      <div class="tk-wx-head">
        <span class="tk-wx-lbl" style="color:#ecc672;">SOL E LUA</span>
        <span style="font-size:10px; color:#8a94a3;">${escapeSafeHtml(data.city || "Sem cidade")}</span>
      </div>
      <div class="tk-sun-row">
        <div class="tk-sun-stat"><span>🌅 NASCER</span><strong>${escapeSafeHtml(sunrise)}</strong></div>
        ${renderWeather3dIconHtml(data.condition || "clear_day", "weather-icon--hero-sm")}
        <div class="tk-sun-stat is-right"><span>🌇 PÔR</span><strong>${escapeSafeHtml(sunset)}</strong></div>
      </div>
      ${sunrise === "--:--" && sunset === "--:--" ? `<span class="tk-wx-meta-line">${escapeSafeHtml(data.tempC === null ? `${weatherProblem(data.errorCode).label}.` : "Horários solares indisponíveis")}</span>` : ""}
      ${details.length ? `<span class="tk-wx-meta-line" style="text-align:center;">${escapeSafeHtml(details.join(" · "))}</span>` : ""}
    </div>
  `;
}

/** Renderiza cartão de condições do ar e conforto térmico (`air`) usando umidade, vento e precipitação reais.
 * @param data Sinais meteorológicos ativos já sanitizados (entrada).
 * @param airOpts Flag opcional para exibir a umidade.
 * @returns Marcação HTML completa do widget `air`.
 */
export function renderAirConditionsWidgetInnerHtml(
  data: WeatherWidgetRenderInput,
  airOpts?: { showHumidity?: boolean },
): string {
  const unit = data.temperatureUnit === "fahrenheit" ? "fahrenheit" : "celsius";
  const hasWeather = data.tempC !== null;
  const feels = data.apparentTempC !== null ? formatWeatherTempValue(data.apparentTempC, unit, true) : "—";
  const showHumidity = airOpts?.showHumidity !== false;
  const rain = data.rainProbAvailable ? `Chance de chuva: ${data.rainProbPercent}%` : "Chance de chuva indisponível";
  return `
    <div class="tk-sun-root">
      <div class="tk-wx-head">
        <span class="tk-wx-lbl" style="color:#38bdf8;">CONDIÇÕES DO AR</span>
        <span style="font-size:10px; color:#8a94a3;">${escapeSafeHtml(data.city || "Sem cidade")}</span>
      </div>
      <div style="display:grid; grid-template-columns:repeat(${showHumidity ? 3 : 2}, minmax(0, 1fr)); gap:6px; align-items:center;">
        ${showHumidity ? `<div class="tk-sun-stat"><span>UMIDADE</span><strong>${hasWeather ? `${data.humidityPercent}%` : "—"}</strong></div>` : ""}
        <div class="tk-sun-stat"><span>VENTO</span><strong>${hasWeather ? `${data.windKmh}<small style="font-size:10px;"> km/h</small>` : "—"}</strong></div>
        <div class="tk-sun-stat"><span>SENSAÇÃO</span><strong>${escapeSafeHtml(feels)}</strong></div>
      </div>
      <span class="tk-wx-meta-line">${hasWeather ? rain : escapeSafeHtml(`${weatherProblem(data.errorCode).label}.`)}</span>
    </div>
  `;
}
