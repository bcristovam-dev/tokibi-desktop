import type {
  GadgetsHubSnapshot,
  GadgetsPcService,
  GadgetsPcState,
  GadgetsWidgetPlacement,
} from "../state/gadgets-hub.js";
import {
  GADGETS_ADDABLE_WIDGETS,
  GADGETS_WIDGET_CATALOG,
  resolveWidgetDependenciesForType,
  type GadgetsCatalogItem,
  type GadgetsCatalogOptionChoice,
  type GadgetsCatalogOptionSpec,
} from "../state/gadgets-hub-catalog.js";
import { weatherStatusText } from "../state/calendar-weather.js";
import type { WeatherCityCandidate, WeatherForecastModel, WeatherTemperatureUnit } from "../state/weather.js";
import { getWeatherState, refreshWeather, searchWeatherCities, setWeatherPreferences } from "../services/weather.js";
import { callErrorText, discordNote } from "../state/panel-calls.js";
import { steamErrorText } from "../state/panel-steam.js";
import { musicErrorText } from "../state/panel-music.js";
import { chosenEntities, deviceErrorText } from "../state/panel-devices.js";
import { chosenWorkflows, toolErrorText, type ChosenWorkflow } from "../state/panel-tools.js";
import { chosenServices } from "../state/panel-input.js";
import { chosenIds, pcErrorText, scriptStatus } from "../state/panel-pc.js";
import { obsErrorText, obsNote } from "../state/panel-obs.js";
import { bindCalendarBox, renderCalendarBox } from "./calendar-accounts.js";
import { bindDeckListEditor, renderDeckListEditor } from "./gadgets-deck-list-editor.js";
import { bindCalendarNames, bindDeviceNames, bindRowsEditor, renderCalendarNames, renderDeviceNames, renderRowsEditor } from "./gadgets-rows-editor.js";
import { addGadgetsCamera, addGadgetsPcScript, addGadgetsPcSnippet, connectGadgetsPlex, connectGadgetsSpotify, listGadgetsHaEntities, listGadgetsMidiOutputs, listGadgetsPcServices, listGadgetsWorkflows, pickGadgetsPhotoFolder, removeGadgetsCamera, removeGadgetsPcItem, setGadgetsDiscordConnection, setGadgetsHaConnection, setGadgetsSteamConnection, setGadgetsObsConnection } from "../services/gadgets-hub.js";
import { renderCardSetupHtml } from "./card-setup.js";
import { escapeHubHtml } from "./gadgets-hub-live-preview.js";
import { PANEL_STACK_TYPES, parseStackWidgetList, stackLayerWidget } from "../state/panel-stack.js";
import { THIS_PC } from "../state/panel-status.js";
import { panelMetrics } from "../state/panel-telemetry.js";
import { allZones } from "../state/time-zones.js";
import { WORLD_ZONES } from "../desktop-widgets/widget-config.js";
import { isPlaylistShortcut } from "../state/panel-widgets.js";

/** Avisa quem mostra a caixa de que uma conta foi ligada, trocada ou esquecida. */
export const CONNECTION_CHANGED_EVENT = "gh-connection-changed";

/** Unidades e modelos da previsão, iguais aos de Geral › Clima & Rede. */
const WEATHER_UNITS: ReadonlyArray<[WeatherTemperatureUnit, string]> = [["celsius", "Celsius (°C)"], ["fahrenheit", "Fahrenheit (°F)"]];
const WEATHER_MODELS: ReadonlyArray<[WeatherForecastModel, string]> = [
  ["auto", "Automático"], ["gfs_seamless", "GFS (NOAA)"], ["ecmwf_ifs025", "ECMWF"], ["icon_seamless", "ICON (DWD)"], ["ukmo_seamless", "UKMO (Met Office)"],
];

/** Paleta de cores rápidas OLED usadas nos seletores de cor de widgets. */
const WIDGET_COLOR_SWATCHES: readonly string[] = [
  "#e2bd83",
  "#2ee0b6",
  "#38bdf8",
  "#a78bfa",
  "#40d67e",
  "#f4a83e",
  "#f06c4e",
  "#f1ede6",
];

const FALLBACK_SELECT_CHOICES: Readonly<Record<string, readonly GadgetsCatalogOptionChoice[]>> = {
  mode: [
    { value: "hourly", label: "Horária" },
    { value: "daily", label: "Diária" },
  ],
  metric: [
    { value: "cpu", label: "Processador (CPU)" },
    { value: "gpu", label: "Placa de vídeo (GPU)" },
    { value: "ram", label: "Memória (RAM)" },
    { value: "net", label: "Rede (RX/TX)" },
    { value: "battery", label: "Bateria" },
  ],
  metrics: [
    { value: "cpu", label: "CPU" },
    { value: "gpu", label: "GPU" },
    { value: "ram", label: "RAM" },
    { value: "net", label: "Rede" },
  ],
  sort: [
    { value: "cpu", label: "Uso de CPU (%)" },
    { value: "ram", label: "Memória (MB)" },
  ],
  falloff: [
    { value: "fast", label: "Rápida" },
    { value: "normal", label: "Normal" },
    { value: "slow", label: "Suave" },
  ],
  app: [
    { value: "auto", label: "A que estiver aberta" },
    { value: "teams", label: "Microsoft Teams" },
    { value: "zoom", label: "Zoom" },
    { value: "meet", label: "Google Meet" },
  ],
  mic: [
    { value: "phone", label: "Do celular" },
    { value: "pc", label: "Do PC (ditado do Windows)" },
  ],
  scrollBar: [
    { value: "right", label: "Borda direita" },
    { value: "left", label: "Borda esquerda" },
    { value: "none", label: "Oculta" },
  ],
  haptics: [
    { value: "off", label: "Desligado" },
    { value: "light", label: "Leve" },
    { value: "normal", label: "Normal" },
    { value: "strong", label: "Forte" },
  ],
  provider: [
    { value: "claude", label: "Claude Code" },
    { value: "codex", label: "Codex CLI" },
    { value: "antigravity", label: "Antigravity" },
    { value: "chatgpt", label: "ChatGPT" },
  ],
  providers: [
    { value: "claude", label: "Claude Code" },
    { value: "codex", label: "Codex CLI" },
    { value: "antigravity", label: "Antigravity" },
    { value: "chatgpt", label: "ChatGPT" },
  ],
  limit: [
    { value: "0", label: "Janela principal (5h / sessão)" },
    { value: "1", label: "Cota semanal" },
  ],
  pattern: [
    { value: "box", label: "Quadrada (4-4-4-4)" },
    { value: "478", label: "Relaxante (4-7-8)" },
    { value: "coherent", label: "Coerente (5-5)" },
  ],
  lines: [
    { value: "1", label: "1 linha por item" },
    { value: "2", label: "2 linhas por item" },
    { value: "3", label: "3 linhas por item" },
  ],
  currency: [
    { value: "usd", label: "Dólar (USD)" },
    { value: "brl", label: "Real (BRL)" },
    { value: "eur", label: "Euro (EUR)" },
  ],
  fit: [
    { value: "cover", label: "Preencher (cortar sobras)" },
    { value: "contain", label: "Ajustar inteiro (sem corte)" },
  ],
  source: [
    { value: "both", label: "Microfone ou regra No Ar" },
    { value: "mic", label: "Apenas microfone em uso" },
    { value: "rules", label: "Apenas regras ativas" },
  ],
  layout: [
    { value: "horizontal", label: "Horizontal" },
    { value: "vertical", label: "Vertical" },
  ],
  role: [
    { value: "all", label: "Tudo (multimídia e chamadas)" },
    { value: "console", label: "Multimídia" },
    { value: "communications", label: "Comunicações / chamadas" },
  ],
  view: [
    { value: "grid", label: "Grade de cards" },
    { value: "list", label: "Lista compacta" },
  ],
};

/** Monta escolhas a partir de pares `valor nome`. @param list Pares separados por `|`. */
const pairs = (list: string): readonly GadgetsCatalogOptionChoice[] => list.split("|").map((item) => {
  const split = item.indexOf(" ");
  return { value: item.slice(0, split), label: item.slice(split + 1) };
});
/** Moedas mais usadas entre as que o Banco Central Europeu publica. */
const MONEY = pairs("BRL Real|USD Dólar americano|EUR Euro|GBP Libra|JPY Iene|CNY Yuan|CAD Dólar canadense|AUD Dólar australiano|CHF Franco suíço|MXN Peso mexicano|INR Rupia indiana|KRW Won sul-coreano|SEK Coroa sueca|NOK Coroa norueguesa|DKK Coroa dinamarquesa|PLN Zloty|TRY Lira turca|ZAR Rand|NZD Dólar neozelandês|SGD Dólar de Singapura|HKD Dólar de Hong Kong");
/** Moedas digitais mais negociadas, com o código usado na consulta. */
const COINS = pairs("bitcoin Bitcoin|ethereum Ethereum|solana Solana|tether Tether|usd-coin USD Coin|binancecoin BNB|ripple XRP|cardano Cardano|dogecoin Dogecoin|tron TRON|avalanche-2 Avalanche|chainlink Chainlink|polkadot Polkadot|litecoin Litecoin|bitcoin-cash Bitcoin Cash|stellar Stellar|shiba-inu Shiba Inu|monero Monero");

/** Resolve as alternativas válidas de uma opção `"select"` ou `"multi"` com fallback por tipo de widget e chave.
 * @param widgetType Tipo canônico do widget no catálogo (entrada).
 * @param opt Definição da opção no catálogo oficial (entrada).
 * @returns Lista ordenada de pares `{ value, label }` pronta para renderização.
 */
export function resolveOptionChoices(
  widgetType: string,
  opt: GadgetsCatalogOptionSpec,
): readonly GadgetsCatalogOptionChoice[] {
  if (opt.choices && opt.choices.length > 0) return opt.choices;
  if (widgetType === "exchange") return MONEY;
  if (widgetType === "crypto" && opt.key === "coins") return COINS;
  if (opt.key === "style") {
    if (widgetType === "spectrum") {
      return [
        { value: "classic", label: "Clássico verde/âmbar" },
        { value: "mint", label: "Tokibi Menta" },
        { value: "gold", label: "Dourado Notch" },
        { value: "violet", label: "Violeta Neon" },
      ];
    }
    return [
      { value: "auto", label: "Automático" },
      { value: "stat", label: "Cartão numérico" },
      { value: "gauge", label: "Medidor circular" },
      { value: "text", label: "Texto simples" },
    ];
  }
  const byKey = FALLBACK_SELECT_CHOICES[opt.key];
  if (byKey) return byKey;
  const defStr = String(opt.default ?? "");
  return defStr ? [{ value: defStr, label: defStr }] : [];
}

/** Lê o valor booleano efetivo de uma opção do widget considerando o padrão do catálogo quando ausente.
 * @param widget Widget posicionado na grade `12×6` (entrada).
 * @param opt Definição da opção consultada (entrada).
 * @returns `true` quando ativo; caso contrário `false`.
 */
export function readWidgetBoolOption(
  widget: Pick<GadgetsWidgetPlacement, "options">,
  opt: GadgetsCatalogOptionSpec,
): boolean {
  const raw = widget.options?.[opt.key];
  if (typeof raw === "string") {
    const low = raw.trim().toLowerCase();
    if (low === "true" || low === "1") return true;
    if (low === "false" || low === "0") return false;
  }
  return Boolean(opt.default);
}

/** Lê o valor numérico efetivo de uma opção respeitando limites `min`/`max` do catálogo.
 * @param widget Widget posicionado na grade `12×6` (entrada).
 * @param opt Definição da opção consultada (entrada).
 * @returns Valor numérico finito dentro dos limites aplicáveis.
 */
export function readWidgetNumberOption(
  widget: Pick<GadgetsWidgetPlacement, "options">,
  opt: GadgetsCatalogOptionSpec,
): number {
  const raw = widget.options?.[opt.key];
  const parsed = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : Number(opt.default);
  let val = Number.isFinite(parsed) ? parsed : (Number(opt.default) || 0);
  if (typeof opt.min === "number") val = Math.max(opt.min, val);
  if (typeof opt.max === "number") val = Math.min(opt.max, val);
  return val;
}

/** Lê o texto efetivo de uma opção escalar (`text`, `textarea`, `select`, `color`) com fallback seguro.
 * @param widget Widget posicionado na grade `12×6` (entrada).
 * @param opt Definição da opção consultada (entrada).
 * @returns Texto atual da opção ou valor padrão convertido em string.
 */
export function readWidgetTextOption(
  widget: Pick<GadgetsWidgetPlacement, "options">,
  opt: GadgetsCatalogOptionSpec,
): string {
  const raw = widget.options?.[opt.key];
  if (typeof raw === "string") return raw;
  if (opt.default == null) return "";
  return typeof opt.default === "string" ? opt.default : JSON.stringify(opt.default);
}

/** Lê uma opção de lista (`multi`, `lines`, `shortcuts`, `pages`, etc.) aceitando JSON ou linhas/vírgulas.
 * @param widget Widget posicionado na grade `12×6` (entrada).
 * @param opt Definição da opção consultada (entrada).
 * @returns Vetor normalizado de itens em texto sem entradas vazias.
 */
export function readWidgetArrayOption(
  widget: Pick<GadgetsWidgetPlacement, "options">,
  opt: GadgetsCatalogOptionSpec,
): string[] {
  // As séries do Gráfico aceitam nomes antigos e cartões que só informam a métrica no título.
  if (opt.key === "metrics" && "type" in widget) return panelMetrics(widget as GadgetsWidgetPlacement);
  const raw = widget.options?.[opt.key];
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map((x) => String(x ?? "").trim()).filter(Boolean);
        }
      } catch {
        // Segue para quebra por linha caso JSON manual esteja incompleto durante edição.
      }
    }
    return trimmed
      .split(/\r?\n|,/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  if (Array.isArray(opt.default)) {
    return opt.default.map((x) => String(x ?? "").trim()).filter(Boolean);
  }
  return [];
}

/** Retorna se uma opção exige largura total (`grid-column: 1 / -1`) no formulário de configuração. */
function isWideOptionField(opt: GadgetsCatalogOptionSpec): boolean {
  return (
    opt.type === "lines" ||
    opt.type === "folder" ||
    opt.type === "obs-link" ||
    opt.type === "weather-link" ||
    opt.type === "textarea" ||
    opt.type === "shortcuts" ||
    opt.type === "pages" ||
    opt.type === "stack-widgets" ||
    opt.type === "ha-items" ||
    opt.type === "rows" ||
    opt.type === "plex-playlists" ||
    opt.type === "multi"
  );
}

/** Gera sugestões contextuais ao vivo para campos `control-target` (apps, áudio, mídia, monitores).
 * @param key Chave da opção (`"application"`, `"device"` ou `"player"`, entrada).
 * @param widgetType Tipo do cartão, que define se entram saídas, entradas ou telas (entrada).
 * @param snapshot Snapshot ao vivo para listar sessões/dispositivos reais do PC (entrada).
 * @returns Pares `{ value, label }` de escolha rápida para o usuário.
 */
function collectControlTargetSuggestions(
  key: string,
  widgetType: string,
  snapshot: GadgetsHubSnapshot,
): GadgetsCatalogOptionChoice[] {
  const out: GadgetsCatalogOptionChoice[] = [];
  const seen = new Set<string>();
  const add = (value: string, label: string) => {
    const clean = value.trim();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    out.push({ value: clean, label });
  };
  // O nome sobrevive à troca de ordem no Windows. Nomes repetidos só se distinguem pelo ID.
  const addNamed = (items: ReadonlyArray<{ id: string; name: string }>): void => {
    const names = items.map((item) => item.name);
    items.forEach((item, index) => {
      const repeated = names.indexOf(item.name) !== names.lastIndexOf(item.name);
      add(repeated ? item.id : item.name, repeated ? `${item.name} (${index + 1})` : item.name);
    });
  };

  if (key === "application") {
    for (const s of snapshot.system.audio.appSessions) add(s.appName, s.appName);
  } else if (key === "player") {
    for (const m of snapshot.liveSignals.mediaSessions || []) add(m.id, m.appName);
  } else if (widgetType === "microphone" || widgetType === "push-to-talk") {
    addNamed(snapshot.system.audio.inputs);
  } else if (["volume", "device-volume", "audio-balance", "audio-meter"].includes(widgetType)) {
    addNamed(snapshot.system.audio.outputs);
  } else {
    addNamed(snapshot.system.displays.map((item) => ({ id: item.monitorId, name: item.name })));
  }
  return out;
}

/** Cidades que cabem no cartão Relógios mundiais. */
const MAX_ZONES = 12;

/** Separa `Nome=Região/Cidade`. Sem nome, vale o da cidade. @param line Item guardado. */
function zoneItem(line: string): { name: string; zone: string } {
  const split = line.indexOf("=");
  const zone = (split > 0 ? line.slice(split + 1) : line).trim();
  return { name: split > 0 ? line.slice(0, split).trim() : zoneCity(zone), zone };
}

/** Nome de um fuso para a pessoa: o da lista de cidades ou o fim do código. @param zone Fuso. */
function zoneCity(zone: string): string {
  return (WORLD_ZONES.find((item) => item.tz === zone)?.name ?? zone.split("/").at(-1) ?? "").replaceAll("_", " ");
}

/** Lista de cidades: as escolhidas, cada uma com um botão para tirar, e o campo que acrescenta outra. */
function renderZonesField(widget: Pick<GadgetsWidgetPlacement, "type" | "options">, opt: GadgetsCatalogOptionSpec, keyAttr: string): string {
  const lines = readWidgetArrayOption(widget, opt);
  const used = new Set(lines.map((line) => zoneItem(line).zone));
  const known = new Set(WORLD_ZONES.map((item) => item.tz));
  const item = (zone: string, name: string): string => (used.has(zone) ? "" : `<option value="${escapeHubHtml(zone)}">${escapeHubHtml(name)}</option>`);
  return `
    <div class="gh-wopt-field is-wide">
      <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
      <div class="gh-cat-chips">${lines.map((line, index) => `
        <span class="gh-controls-row"><span class="gh-cat-chip">${escapeHubHtml(zoneItem(line).name)}</span>
          <button type="button" class="gh-btn is-sm is-red" data-gh-wopt-zone-drop="${keyAttr}" data-gh-choice="${index}" aria-label="Tirar ${escapeHubHtml(zoneItem(line).name)}">✕</button></span>`).join("")}</div>
      <select class="gh-input" data-gh-wopt-zone-add="${keyAttr}" aria-label="Acrescentar uma cidade" ${lines.length >= MAX_ZONES ? "disabled" : ""}>
        <option value="">${lines.length >= MAX_ZONES ? "O cartão está cheio" : "+ Acrescentar uma cidade"}</option>
        <optgroup label="Cidades">${WORLD_ZONES.map((zone) => item(zone.tz, zone.name)).join("")}</optgroup>
        <optgroup label="Outras cidades">${allZones().filter((zone) => zone.includes("/") && !known.has(zone)).map((zone) => item(zone, zone.replaceAll("_", " "))).join("")}</optgroup>
      </select>
    </div>
  `;
}

/** Primeira escolha da lista, que vale enquanto a pessoa não define um alvo. */
const AUTO_TARGET: Readonly<Record<string, string>> = {
  gpu: "A principal", battery: "O celular", "plex-queue": "O que estiver tocando", "plex-playlists": "O que estiver tocando", brightness: "Todas as telas", "audio-meter": "Todas as saídas", "audio-mixer": "Todos os aplicativos",
  "app-volume": "O que estiver tocando", application: "O que estiver tocando", player: "O escolhido em Fontes de mídia",
};

/** Escolhas de uma opção que vêm do que o PC tem agora: discos, placas de vídeo, programas de IA e repositórios.
 * @param widgetType Tipo do cartão (entrada).
 * @param opt Definição da opção; as escolhas fixas dela vêm antes das encontradas (entrada).
 * @param snapshot Leituras atuais do PC (entrada).
 */
function collectLiveChoices(widgetType: string, opt: GadgetsCatalogOptionSpec, snapshot: GadgetsHubSnapshot): GadgetsCatalogOptionChoice[] {
  const { system, liveSignals } = snapshot;
  const named = (names: readonly string[]): GadgetsCatalogOptionChoice[] => [...new Set(names)].map((name) => ({ value: name, label: name }));
  const found: GadgetsCatalogOptionChoice[] = [...opt.choices ?? []];
  if (widgetType === "meters") {
    found.push({ value: "ram", label: "Memória" });
    if (system.gpuVramTotalMb > 0) found.push({ value: "vram", label: "Memória de vídeo" });
    found.push(...system.disks.map((disk) => ({ value: disk.mount, label: disk.label ? `${disk.mount} ${disk.label}` : disk.mount })));
  } else if (widgetType === "gpu") {
    found.push(...named((system.gpus ?? []).map((gpu) => gpu.name)));
  } else if (widgetType === "battery") {
    found.push(...named([...system.batteryPresent ? [THIS_PC] : [], ...(system.deviceBatteries ?? []).map((item) => item.name)]));
  } else if (widgetType === "sessions") {
    // Um programa ligado por hook entra na lista quando aparece com uma sessão.
    found.push(...(liveSignals.aiSessions ?? []).map((item) => ({ value: item.provider, label: item.clientLabel })));
  } else if (widgetType === "github") {
    const summary = liveSignals.githubSummary;
    found.push(...named([...summary?.reviewRequests ?? [], ...summary?.myPrs ?? []].map((pr) => pr.repo)));
  } else if (widgetType === "plex-queue" || widgetType === "plex-playlists") {
    found.push(...named((liveSignals.music?.plex?.players ?? []).map((player) => player.name)));
  }
  return found.filter((choice, index) => choice.value && found.findIndex((other) => other.value === choice.value) === index);
}

/** Acrescenta às escolhas o que está salvo e não aparece no PC agora, para a pessoa poder ver e desmarcar. */
function withSaved(choices: readonly GadgetsCatalogOptionChoice[], saved: readonly string[], note: string): GadgetsCatalogOptionChoice[] {
  const missing = saved.filter((value) => value && !choices.some((choice) => choice.value.toLowerCase() === value.toLowerCase()));
  return [...choices, ...missing.map((value) => ({ value, label: `${value}${note}` }))];
}

/** Renderiza o editor completo de configurações específicas do widget selecionado na aba `Páginas`.
 * @param widget Instância selecionada posicionada na grade `12×6` (entrada).
 * @param spec Definição correspondente no catálogo oficial (entrada opcional).
 * @param snapshot Snapshot atual do Hub para popular atalhos, páginas e dispositivos ao vivo (entrada).
 * @returns Marcação HTML da grade `.gh-wopt-grid` ou mensagem limpa quando não há opções.
 */
export function renderWidgetOptionsEditorHtml(
  widget: GadgetsWidgetPlacement,
  spec: Pick<GadgetsCatalogItem, "options"> | undefined,
  snapshot: GadgetsHubSnapshot,
): string {
  const options = spec?.options ?? [];
  if (!options.length) {
    return '<p class="gh-sc-hint" style="margin:0;">Este cartão não tem opções próprias.</p>';
  }

  return `
    <div class="gh-wopt-grid" data-gh-wopt-root="${escapeHubHtml(widget.id)}">
      ${options.map((opt) => {
        const keyAttr = escapeHubHtml(opt.key);
        const wideCls = isWideOptionField(opt) ? "is-wide" : "";
        const hintHtml = opt.hint ? `<small class="gh-wopt-hint">${escapeHubHtml(opt.hint)}</small>` : "";

        if (opt.type === "bool") {
          const checked = readWidgetBoolOption(widget, opt);
          return `
            <label class="gh-wopt-toggle ${wideCls}">
              <span class="gh-wopt-toggle-copy">
                <strong>${escapeHubHtml(opt.label)}</strong>
                ${hintHtml}
              </span>
              <input type="checkbox" data-gh-wopt-bool="${keyAttr}" ${checked ? "checked" : ""} />
            </label>
          `;
        }

        if (opt.type === "number") {
          const num = readWidgetNumberOption(widget, opt);
          const minAttr = typeof opt.min === "number" ? `min="${opt.min}"` : "";
          const maxAttr = typeof opt.max === "number" ? `max="${opt.max}"` : "";
          const stepAttr = typeof opt.step === "number" ? `step="${opt.step}"` : "";
          return `
            <label class="gh-wopt-field ${wideCls}">
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
              <input type="number" class="gh-input" data-gh-wopt-num="${keyAttr}" value="${num}" ${minAttr} ${maxAttr} ${stepAttr} />
              ${hintHtml}
            </label>
          `;
        }

        if (opt.type === "color") {
          const colVal = readWidgetTextOption(widget, opt) || "#e2bd83";
          const safeHex = /^#[0-9a-f]{6}$/i.test(colVal.trim()) ? colVal.trim() : "#e2bd83";
          return `
            <div class="gh-wopt-field ${wideCls}">
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
              <div class="gh-wopt-color-row">
                ${WIDGET_COLOR_SWATCHES.map((sw) => `
                  <button type="button" class="gh-wopt-swatch" data-gh-wopt-color-pick="${keyAttr}" data-gh-color-val="${sw}" aria-pressed="${safeHex.toLowerCase() === sw.toLowerCase()}" style="background:${sw};" title="${sw}"></button>
                `).join("")}
                <input type="color" class="gh-wopt-color-native" data-gh-wopt-color-input="${keyAttr}" value="${escapeHubHtml(safeHex)}" aria-label="${escapeHubHtml(opt.label)}" />
                <code class="gh-map-type-tag">${escapeHubHtml(safeHex)}</code>
              </div>
              ${hintHtml}
            </div>
          `;
        }

        if (opt.type === "select") {
          // Cartões antigos guardam a métrica no título. O editor mostra a mesma leitura do cartão.
          const cur = opt.key === "metric" ? panelMetrics(widget)[0] : readWidgetTextOption(widget, opt);
          const known = resolveOptionChoices(widget.type, opt);
          // Uma moeda ou um idioma fora da lista, digitado em uma versão anterior, continua escolhido.
          const choices = widget.type === "exchange" || widget.type === "dictate" ? withSaved(known, [cur], "") : opt.key !== "metric" || known.some((ch) => ch.value === cur) ? known
            : [...known, { value: cur, label: cur === "net" ? "Rede (sem percentual)" : "Leitura indisponível" }];
          return `
            <label class="gh-wopt-field ${wideCls}">
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
              <select class="gh-input" data-gh-wopt-select="${keyAttr}">
                ${choices.map((ch) => `<option value="${escapeHubHtml(ch.value)}" ${cur === ch.value ? "selected" : ""}>${escapeHubHtml(ch.label)}</option>`).join("")}
              </select>
              ${hintHtml}
            </label>
          `;
        }

        if (opt.type === "multi") {
          const selected = new Set(readWidgetArrayOption(widget, opt));
          const known = resolveOptionChoices(widget.type, opt);
          const choices = widget.type === "exchange" || widget.type === "crypto" ? withSaved(known, [...selected], "") : known;
          return `
            <div class="gh-wopt-field ${wideCls}">
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
              <div class="gh-cat-chips">
                ${choices.map((ch) => `
                  <button type="button" class="gh-cat-chip" data-gh-wopt-multi="${keyAttr}" data-gh-choice="${escapeHubHtml(ch.value)}" aria-pressed="${selected.has(ch.value)}">${escapeHubHtml(ch.label)}</button>
                `).join("")}
              </div>
              ${hintHtml}
            </div>
          `;
        }

        if (opt.type === "shortcut") {
          const curId = readWidgetTextOption(widget, opt);
          const shortcuts = snapshot.config.shortcuts;
          return `
            <label class="gh-wopt-field ${wideCls}">
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
              <select class="gh-input" data-gh-wopt-select="${keyAttr}">
                <option value="">(Primeiro atalho disponível)</option>
                ${shortcuts.map((sc) => `<option value="${escapeHubHtml(sc.id)}" ${curId === sc.id ? "selected" : ""}>${escapeHubHtml(sc.label)} (${escapeHubHtml(sc.id)})</option>`).join("")}
              </select>
              ${hintHtml}
            </label>
          `;
        }

        if (opt.type === "shortcuts" || opt.type === "pages") {
          const selected = new Set(readWidgetArrayOption(widget, opt));
          const items = opt.type === "pages"
            ? snapshot.config.pages.map((p) => ({ id: p.id, label: p.name }))
            : snapshot.config.shortcuts.filter((shortcut) => widget.type !== "playlists" || isPlaylistShortcut(shortcut))
              .map((shortcut) => ({ id: shortcut.id, label: shortcut.label }));
          return `
            <div class="gh-wopt-field ${wideCls}">
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
              <div class="gh-cat-chips">
                ${items.length
                  ? items.map((it) => `
                    <button type="button" class="gh-cat-chip" data-gh-wopt-multi="${keyAttr}" data-gh-choice="${escapeHubHtml(it.id)}" aria-pressed="${selected.has(it.id)}">${escapeHubHtml(it.label)}</button>
                  `).join("")
                  : `<span class="gh-sc-hint">${widget.type === "playlists" ? "Cadastre primeiro um atalho de link em Atalhos." : "Nenhum item cadastrado ainda."}</span>`}
              </div>
              ${hintHtml}
            </div>
          `;
        }

        if (opt.type === "stack-widgets") {
          const layers = parseStackWidgetList(widget.options?.[opt.key], opt.default);
          const availableToAdd = GADGETS_ADDABLE_WIDGETS.filter(
            (c) => PANEL_STACK_TYPES.has(c.type) && !layers.some((l) => l.type === c.type),
          );
          return `
            <div class="gh-wopt-field ${wideCls}">
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)} (${layers.filter((l) => l.enabled && PANEL_STACK_TYPES.has(l.type)).length} ativos)</span>
              <div class="gh-wopt-stack-list">
                ${layers.map((layer, idx) => {
                  const meta = GADGETS_WIDGET_CATALOG.find((c) => c.type === layer.type);
                  return `
                    <div class="gh-wopt-stack-row">
                      <label class="gh-wopt-stack-chk">
                        <input type="checkbox" data-gh-wopt-stack-toggle="${keyAttr}" data-gh-stack-idx="${idx}" ${layer.enabled ? "checked" : ""} />
                        <strong>${escapeHubHtml(meta?.name || layer.type)}</strong>
                        <code class="gh-map-type-tag">${PANEL_STACK_TYPES.has(layer.type) ? escapeHubHtml(layer.type) : "Indisponível na pilha"}</code>
                      </label>
                      <div class="gh-controls-row">
                        <button type="button" class="gh-btn is-sm" data-gh-wopt-stack-move="${keyAttr}" data-gh-stack-idx="${idx}" data-gh-dir="-1" ${idx <= 0 ? "disabled" : ""} aria-label="Mover para cima">↑</button>
                        <button type="button" class="gh-btn is-sm" data-gh-wopt-stack-move="${keyAttr}" data-gh-stack-idx="${idx}" data-gh-dir="1" ${idx >= layers.length - 1 ? "disabled" : ""} aria-label="Mover para baixo">↓</button>
                        <button type="button" class="gh-btn is-sm is-red" data-gh-wopt-stack-del="${keyAttr}" data-gh-stack-idx="${idx}" aria-label="Remover camada">✕</button>
                      </div>
                    </div>
                    ${PANEL_STACK_TYPES.has(layer.type) ? renderCardSetupHtml(stackLayerWidget(widget, layer.type), snapshot) : ""}
                    ${meta?.options.length && PANEL_STACK_TYPES.has(layer.type) ? `
                      <details data-gh-stack-layer-options="${escapeHubHtml(layer.type)}">
                        <summary>Opções de ${escapeHubHtml(meta.name)}</summary>
                        ${renderWidgetOptionsEditorHtml(stackLayerWidget(widget, layer.type), meta, snapshot)}
                        <small class="gh-sc-hint" data-gh-stack-layer-limit hidden>As opções desta camada excedem 2.048 caracteres.</small>
                      </details>` : ""}
                  `;
                }).join("")}
              </div>
              <div class="gh-controls-row" style="margin-top:4px;">
                <select class="gh-input gh-select-compact" id="gh-sel-stack-add-${keyAttr}" aria-label="Adicionar widget na pilha">
                  ${availableToAdd.map((c) => `<option value="${escapeHubHtml(c.type)}">${escapeHubHtml(c.name)} (${escapeHubHtml(c.type)})</option>`).join("")}
                </select>
                <button type="button" class="gh-btn is-sm is-mint" data-gh-wopt-stack-add="${keyAttr}" ${availableToAdd.length ? "" : "disabled"}>+ Incluir camada</button>
              </div>
              ${hintHtml}
            </div>
          `;
        }

        if (opt.type === "lines") {
          const linesTxt = readWidgetArrayOption(widget, opt).join("\n");
          return `
            <label class="gh-wopt-field ${wideCls}">
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
              <textarea class="gh-input gh-wopt-lines" rows="4" data-gh-wopt-lines="${keyAttr}" placeholder="Um item por linha">${escapeHubHtml(linesTxt)}</textarea>
              ${hintHtml}
            </label>
          `;
        }

        if (opt.type === "textarea") {
          const valTxt = readWidgetTextOption(widget, opt);
          return `
            <label class="gh-wopt-field ${wideCls}">
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
              <textarea class="gh-input gh-wopt-textarea" rows="4" data-gh-wopt-text="${keyAttr}" ${opt.key === "html" ? 'maxlength="8000" spellcheck="false"' : ""}>${escapeHubHtml(valTxt)}</textarea>
              ${hintHtml}
            </label>
          `;
        }

        if (opt.type === "pc-items") {
          return `
            <div class="gh-wopt-field is-wide" data-gh-wopt-pc="${keyAttr}">
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
              <div data-gh-pc-list>${renderPcItems(widget, snapshot.liveSignals.pc ?? {})}</div>
              ${widget.type === "snippets" ? `
                <div class="gh-wopt-target-row">
                  <input type="text" class="gh-input" data-gh-pc-label maxlength="40" placeholder="Nome do trecho" aria-label="Nome do trecho" />
                  <button type="button" class="gh-btn is-sm is-mint" data-gh-pc-add>Guardar trecho</button>
                </div>
                <textarea class="gh-input gh-wopt-textarea" rows="3" data-gh-pc-text maxlength="4000" placeholder="Texto que será digitado" aria-label="Texto do trecho"></textarea>`
              : `<div class="gh-controls-row"><button type="button" class="gh-btn is-sm is-mint" data-gh-pc-add>Autorizar um script</button></div>`}
              <small class="gh-wopt-hint" data-gh-pc-say></small>
              ${hintHtml}
            </div>
          `;
        }

        if (opt.type === "calendar-links") return renderCalendarBox(opt.label);

        if (opt.type === "deck-list") return renderDeckListEditor(widget, opt, snapshot);

        if (opt.type === "rows") return renderRowsEditor(widget, opt, snapshot);

        if (opt.type === "calendar-names") return renderCalendarNames(opt);

        if (opt.type === "device-names") return renderDeviceNames(widget, opt, snapshot);

        if (opt.type === "workflows") {
          return `
            <div class="gh-wopt-field is-wide" data-gh-wopt-workflows="${keyAttr}">
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
              <div data-gh-wf-list>${renderWorkflowItems(widget, [])}</div>
              <div class="gh-wopt-target-row">
                <input type="text" class="gh-input" data-gh-wf-repo maxlength="140" placeholder="dono/repositório" aria-label="Repositório" />
                <button type="button" class="gh-btn is-sm is-mint" data-gh-wf-load>Mostrar workflows</button>
              </div>
              <small class="gh-wopt-hint" data-gh-wf-say></small>
              ${hintHtml}
            </div>
          `;
        }

        if (opt.type === "weather-link") {
          const wx = snapshot.config.general.weather;
          const choices = (list: ReadonlyArray<[string, string]>, current: string): string => list.map(([value, label]) =>
            `<option value="${value}" ${value === current ? "selected" : ""}>${label}</option>`).join("");
          return `
            <div class="gh-wopt-field is-wide" data-gh-wopt-weather>
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
              <small class="gh-wopt-hint" data-gh-wx2-now>${escapeHubHtml(weatherStatusText(snapshot.liveSignals, wx.temperatureUnit))}</small>
              <input type="text" class="gh-input" data-gh-wx2-city autocomplete="off" maxlength="64" placeholder="Nome da cidade" aria-label="Nome da cidade" />
              <div class="gh-controls-row">
                <button type="button" class="gh-btn is-sm is-mint" data-gh-wx2-find>Buscar</button>
                <button type="button" class="gh-btn is-sm" data-gh-wx2-auto title="Achar a cidade pela internet">Localizar</button>
                <button type="button" class="gh-btn is-sm" data-gh-wx2-refresh>Atualizar</button>
              </div>
              <div class="gh-wx-results" data-gh-wx2-list role="group" aria-label="Cidades encontradas" hidden></div>
              <div class="gh-wopt-target-row">
                <select class="gh-input" data-gh-wx2-unit aria-label="Unidade">${choices(WEATHER_UNITS, wx.temperatureUnit)}</select>
                <select class="gh-input" data-gh-wx2-model aria-label="Modelo de previsão">${choices(WEATHER_MODELS, wx.forecastModel)}</select>
              </div>
              <small class="gh-wopt-hint" data-gh-wx2-say aria-live="polite"></small>
              <small class="gh-wopt-hint">Vale na hora para todo o app: Painel, celular, placa, Notch, barra e Área de Trabalho.</small>
              ${hintHtml}
            </div>
          `;
        }

        if (opt.type === "steam-link") {
          const status = snapshot.liveSignals.steamFriends?.status ?? "";
          const say = ({ ready: "Steam conectada.", auth: "A Steam recusou a chave.", private: "A sua lista de amigos está privada na Steam.", error: "A Steam não respondeu." } as Record<string, string>)[status] ?? "";
          return `
            <div class="gh-wopt-field is-wide" data-gh-wopt-steam>
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
              <div class="gh-wopt-target-row">
                <input type="password" class="gh-input" data-gh-steam-key autocomplete="off" maxlength="40" placeholder="Chave da Web API" aria-label="Chave da Steam" />
                <input type="text" class="gh-input" data-gh-steam-profile maxlength="120" placeholder="Perfil (vazio = conta deste PC)" aria-label="Perfil da Steam" />
                <button type="button" class="gh-btn is-sm is-mint" data-gh-steam-save>Conectar</button>
                <button type="button" class="gh-btn is-sm" data-gh-steam-forget>Esquecer</button>
              </div>
              <small class="gh-wopt-hint" data-gh-steam-say>${say}</small>
              <small class="gh-wopt-hint">A chave é gratuita e criada em steamcommunity.com/dev/apikey. A lista de amigos precisa estar pública na privacidade do seu perfil.</small>
              ${hintHtml}
            </div>
          `;
        }

        if (opt.type === "spotify-link" || opt.type === "plex-link") {
          const spotify = opt.type === "spotify-link";
          const music = snapshot.liveSignals.music;
          const status = (spotify ? music?.spotify?.status : music?.plex?.status) ?? "";
          const say = status === "ready" ? (spotify ? "Spotify conectado." : `Conectado ao servidor ${music?.plex?.server ?? ""}.`)
            : status === "auth" ? "A autorização venceu ou foi retirada. Conecte de novo." : status === "premium" ? "Essa conta não é Premium." : "";
          return `
            <div class="gh-wopt-field is-wide" data-gh-wopt-account="${spotify ? "spotify" : "plex"}">
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
              <div class="gh-wopt-target-row">
                ${spotify ? `<input type="text" class="gh-input" data-gh-acc-client autocomplete="off" maxlength="40" placeholder="Client ID" aria-label="Client ID do Spotify" />` : ""}
                <button type="button" class="gh-btn is-sm is-mint" data-gh-acc-open>${spotify ? "Conectar" : "Entrar no Plex"}</button>
                <button type="button" class="gh-btn is-sm" data-gh-acc-forget>Esquecer</button>
              </div>
              <small class="gh-wopt-hint" data-gh-acc-say>${escapeHubHtml(say)}</small>
              ${spotify ? `<small class="gh-wopt-hint">Crie um aplicativo em developer.spotify.com com a sua conta Premium, cadastre nele o endereço de retorno <code>http://127.0.0.1:8888/callback</code> e cole aqui o Client ID. O Spotify pede uma nova autorização a cada seis meses.</small>`
              : `<small class="gh-wopt-hint">A senha é digitada na página do Plex. Para receber comandos, o player precisa estar aberto e anunciado na rede.</small>`}
              ${hintHtml}
            </div>
          `;
        }

        if (opt.type === "plex-playlists") {
          const chosen = readWidgetArrayOption(widget, opt);
          const known = (snapshot.liveSignals.music?.plex?.playlists ?? []).map((item) => `${item.id}|${item.title}`);
          const items = [...new Set([...chosen, ...known])];
          return `
            <div class="gh-wopt-field is-wide">
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
              <div class="gh-cat-chips">${items.length ? items.map((item) => `
                <button type="button" class="gh-cat-chip" data-gh-wopt-multi="${keyAttr}" data-gh-choice="${escapeHubHtml(item)}" aria-pressed="${chosen.includes(item)}">${escapeHubHtml(item.split("|").slice(1).join("|") || item)}</button>`).join("")
                : `<span class="gh-sc-hint">As playlists aparecem depois de conectar o Plex e salvar a página com este cartão.</span>`}</div>
              ${hintHtml}
            </div>
          `;
        }

        if (opt.type === "ha-link") {
          const status = snapshot.liveSignals.devices?.haStatus ?? "";
          return `
            <div class="gh-wopt-field is-wide" data-gh-wopt-ha-link>
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
              <div class="gh-wopt-target-row">
                <input type="text" class="gh-input" data-gh-ha-url maxlength="200" placeholder="http://homeassistant.local:8123" aria-label="Endereço do Home Assistant" />
                <input type="password" class="gh-input" data-gh-ha-token autocomplete="off" maxlength="1024" placeholder="Token de longa duração" aria-label="Token do Home Assistant" />
                <button type="button" class="gh-btn is-sm is-mint" data-gh-ha-save>Conectar</button>
                <button type="button" class="gh-btn is-sm" data-gh-ha-forget>Esquecer</button>
              </div>
              <small class="gh-wopt-hint" data-gh-ha-say>${status === "ready" ? "Home Assistant conectado." : status === "auth" ? "O Home Assistant recusou o token." : status === "error" ? "O Home Assistant não respondeu." : "O token é criado no Home Assistant, no seu perfil, em Segurança."}</small>
              ${hintHtml}
            </div>
          `;
        }

        if (opt.type === "ha-items") {
          return `
            <div class="gh-wopt-field is-wide" data-gh-wopt-ha="${keyAttr}">
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
              <div data-gh-ha-list>${renderHaItems(widget, [], "")}</div>
              <input type="text" class="gh-input" data-gh-ha-find placeholder="Buscar pelo nome ou código" aria-label="Buscar entidade" hidden />
              <div class="gh-controls-row"><button type="button" class="gh-btn is-sm is-mint" data-gh-ha-load>Mostrar as entidades da casa</button></div>
              <small class="gh-wopt-hint" data-gh-ha-note></small>
              ${hintHtml}
            </div>
          `;
        }

        if (opt.type === "camera") {
          return `
            <div class="gh-wopt-field is-wide" data-gh-wopt-camera="${keyAttr}">
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
              <div data-gh-cam-list>${renderCameraItems(widget, opt.key, [])}</div>
              <div class="gh-wopt-target-row">
                <input type="text" class="gh-input" data-gh-cam-name maxlength="32" placeholder="Nome, como Garagem" aria-label="Nome da câmera" />
                <input type="password" class="gh-input" data-gh-cam-url autocomplete="off" maxlength="512" placeholder="rtsp://usuário:senha@192.168.0.20/stream" aria-label="Endereço da câmera" />
                <button type="button" class="gh-btn is-sm is-mint" data-gh-cam-add>Guardar</button>
              </div>
              <small class="gh-wopt-hint" data-gh-cam-say></small>
              <small class="gh-wopt-hint">O endereço fica cifrado neste PC. RTSP precisa do ffmpeg instalado; foto e MJPEG por http não.</small>
              ${hintHtml}
            </div>
          `;
        }

        if (opt.type === "midi-output") {
          const current = readWidgetTextOption(widget, opt);
          return `
            <label class="gh-wopt-field ${wideCls}">
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
              <select class="gh-input" data-gh-wopt-select="${keyAttr}" data-gh-midi>${renderMidiChoices([], current)}</select>
              ${hintHtml}
            </label>
          `;
        }

        if (opt.type === "discord-link") {
          const status = snapshot.liveSignals.calls?.discord?.status ?? "";
          return `
            <div class="gh-wopt-field is-wide" data-gh-wopt-discord>
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
              <div class="gh-wopt-target-row">
                <input type="text" class="gh-input" data-gh-dc-id inputmode="numeric" maxlength="22" placeholder="Client ID" aria-label="Client ID do Discord" />
                <input type="password" class="gh-input" data-gh-dc-secret autocomplete="off" maxlength="80" placeholder="Client Secret" aria-label="Client Secret do Discord" />
                <button type="button" class="gh-btn is-sm is-mint" data-gh-dc-save>Conectar</button>
                <button type="button" class="gh-btn is-sm" data-gh-dc-forget>Esquecer</button>
              </div>
              <small class="gh-wopt-hint" data-gh-dc-say>${status === "ready" ? "Discord conectado." : status && status !== "off" ? escapeHubHtml(`${discordNote({ status })}.`) : ""}</small>
              ${hintHtml}
            </div>
          `;
        }

        if (opt.type === "pc-services") {
          return `
            <div class="gh-wopt-field is-wide" data-gh-wopt-services="${keyAttr}">
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
              <div data-gh-svc-list>${renderServiceItems(widget, snapshot.liveSignals.pc?.services ?? [], null)}</div>
              <input type="text" class="gh-input" data-gh-svc-find placeholder="Buscar pelo nome" aria-label="Buscar serviço" hidden />
              <div class="gh-controls-row"><button type="button" class="gh-btn is-sm is-mint" data-gh-svc-load>Mostrar os serviços do PC</button></div>
              ${hintHtml}
            </div>
          `;
        }

        if (opt.type === "obs-link") {
          const status = snapshot.liveSignals.obs?.status ?? "";
          return `
            <div class="gh-wopt-field ${wideCls}" data-gh-wopt-obs>
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
              <div class="gh-wopt-target-row">
                <input type="number" class="gh-input" data-gh-obs-port min="1024" max="65535" value="4455" aria-label="Porta do OBS" />
                <input type="password" class="gh-input" data-gh-obs-password autocomplete="off" placeholder="Senha do servidor WebSocket" aria-label="Senha do OBS" />
                <button type="button" class="gh-btn is-sm is-mint" data-gh-obs-save>Conectar</button>
                <button type="button" class="gh-btn is-sm" data-gh-obs-forget>Esquecer</button>
              </div>
              <small class="gh-wopt-hint" data-gh-obs-say>${status === "ready" ? "OBS conectado." : status && status !== "off" ? escapeHubHtml(`${obsNote("obs", snapshot.liveSignals.obs ?? {})}.`) : ""}</small>
              ${hintHtml}
            </div>
          `;
        }

        if (opt.type === "folder") {
          // O valor é `Nome | código`. O caminho fica só no PC.
          const name = readWidgetTextOption(widget, opt).split("|")[0].trim();
          return `
            <div class="gh-wopt-field ${wideCls}">
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
              <div class="gh-wopt-target-row">
                <span class="gh-sc-hint" data-gh-wopt-folder-name="${keyAttr}">${escapeHubHtml(name || "Nenhuma pasta escolhida")}</span>
                <button type="button" class="gh-btn is-sm is-mint" data-gh-wopt-folder="${keyAttr}">Escolher pasta</button>
              </div>
              ${hintHtml}
            </div>
          `;
        }

        if (opt.type === "datetime") {
          // O cartão guarda "AAAA-MM-DD HH:MM"; o campo do navegador usa um T no meio.
          // Sem data salva, a contagem vai até o próximo Ano-Novo.
          const value = readWidgetTextOption(widget, opt).trim().replace(" ", "T") || `${new Date().getFullYear() + 1}-01-01T00:00`;
          return `
            <label class="gh-wopt-field ${wideCls}">
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
              <input type="datetime-local" class="gh-input" data-gh-wopt-date="${keyAttr}" value="${escapeHubHtml(value)}" />
              ${hintHtml}
            </label>
          `;
        }

        if (opt.type === "timezone") {
          const current = readWidgetTextOption(widget, opt).trim();
          const item = (zone: string, name: string): string =>
            `<option value="${escapeHubHtml(zone)}" ${zone === current ? "selected" : ""}>${escapeHubHtml(name)}</option>`;
          const cities = new Set(WORLD_ZONES.map((zone) => zone.tz));
          const others = allZones().filter((zone) => !cities.has(zone));
          // Um nome digitado em uma versão antiga continua na lista, para não sumir ao abrir as opções.
          const saved = current && !cities.has(current) && !others.includes(current) ? item(current, current) : "";
          return `
            <label class="gh-wopt-field ${wideCls}">
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
              <select class="gh-input" data-gh-wopt-zone="${keyAttr}">
                ${item("", "A mesma do computador")}${saved}
                <optgroup label="Cidades">${WORLD_ZONES.map((zone) => item(zone.tz, zone.name)).join("")}</optgroup>
                ${others.length ? `<optgroup label="Outras cidades">${others.map((zone) => item(zone, zone.replaceAll("_", " "))).join("")}</optgroup>` : ""}
              </select>
              ${hintHtml}
            </label>
          `;
        }

        if (opt.type === "zones") return renderZonesField(widget, opt, keyAttr);

        if (opt.type === "live-multi") {
          const chosen = readWidgetArrayOption(widget, opt).map((item) => item.toLowerCase());
          const note = widget.type === "github" ? "" : " (não conectado)";
          const choices = withSaved(collectLiveChoices(widget.type, opt, snapshot), readWidgetArrayOption(widget, opt), note);
          return `
            <div class="gh-wopt-field is-wide">
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
              <div class="gh-cat-chips">
                <button type="button" class="gh-cat-chip" data-gh-wopt-all="${keyAttr}" aria-pressed="${!chosen.length}">Tudo</button>
                ${choices.map((ch) => `
                  <button type="button" class="gh-cat-chip" data-gh-wopt-multi="${keyAttr}" data-gh-choice="${escapeHubHtml(ch.value)}" aria-pressed="${chosen.includes(ch.value.toLowerCase())}">${escapeHubHtml(ch.label)}</button>
                `).join("")}
              </div>
              ${hintHtml}
            </div>
          `;
        }

        if (opt.type === "control-target" || opt.type === "live-select") {
          const curVal = readWidgetTextOption(widget, opt);
          const found = opt.type === "live-select" ? collectLiveChoices(widget.type, opt, snapshot) : collectControlTargetSuggestions(opt.key, widget.type, snapshot);
          const app = opt.key === "application" || opt.key === "player";
          const choices = withSaved(found, [curVal], app ? " (fechado agora)" : " (não conectado)");
          return `
            <label class="gh-wopt-field ${wideCls}">
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
              <select class="gh-input" data-gh-wopt-select="${keyAttr}">
                <option value="">${AUTO_TARGET[widget.type] ?? AUTO_TARGET[opt.key] ?? "O padrão do Windows"}</option>
                ${choices.map((ch) => `<option value="${escapeHubHtml(ch.value)}" ${curVal.toLowerCase() === ch.value.toLowerCase() ? "selected" : ""}>${escapeHubHtml(ch.label)}</option>`).join("")}
              </select>
              ${hintHtml || (app ? `<small class="gh-wopt-hint">${opt.key === "player" ? "Entram na lista os players abertos" : "Entram na lista os aplicativos com som aberto"} agora.</small>` : "")}
            </label>
          `;
        }

        const textVal = readWidgetTextOption(widget, opt);
        return `
          <label class="gh-wopt-field ${wideCls}">
            <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
            <input type="text" class="gh-input" data-gh-wopt-text="${keyAttr}" value="${escapeHubHtml(textVal)}" />
            ${hintHtml}
          </label>
        `;
      }).join("")}
    </div>
  `;
}

/** Lista os scripts ou trechos do PC, com os escolhidos marcados e um botão para remover cada um. */
function renderPcItems(widget: Pick<GadgetsWidgetPlacement, "type" | "options">, pc: Partial<GadgetsPcState>): string {
  const snippets = widget.type === "snippets";
  const chosen = chosenIds(widget.options);
  const items: Array<{ id: string; label: string; note: string }> = snippets
    ? (pc.snippets ?? []).map((item) => ({ ...item, note: "" }))
    : (pc.scripts ?? []).map((item) => ({ id: item.id, label: item.label, note: ["changed", "missing"].includes(item.status) ? ` · ${scriptStatus(item)}` : "" }));
  if (!items.length) return `<span class="gh-sc-hint">${snippets ? "Nenhum trecho guardado." : "Nenhum script autorizado."}</span>`;
  return `<div class="gh-cat-chips">${items.map((item) => `
    <span class="gh-controls-row"><button type="button" class="gh-cat-chip" data-gh-pc-pick="${escapeHubHtml(item.id)}" aria-pressed="${chosen.includes(item.id)}">${escapeHubHtml(item.label + item.note)}</button>
      <button type="button" class="gh-btn is-sm is-red" data-gh-pc-remove="${escapeHubHtml(item.id)}" aria-label="Remover ${escapeHubHtml(item.label)}">✕</button></span>`).join("")}</div>`;
}

/** Lista os workflows marcados e os do repositório consultado. */
function renderWorkflowItems(widget: Pick<GadgetsWidgetPlacement, "options">, found: readonly ChosenWorkflow[]): string {
  const chosen = chosenWorkflows(widget.options);
  const items = [...chosen, ...found.filter((item) => !chosen.some((known) => known.id === item.id))];
  if (!items.length) return `<span class="gh-sc-hint">Nenhum workflow escolhido.</span>`;
  return `<div class="gh-cat-chips">${items.map((item) =>
    `<button type="button" class="gh-cat-chip" data-gh-wf-pick="${escapeHubHtml(`${item.id}|${item.name}`)}" aria-pressed="${chosen.some((known) => known.id === item.id)}" title="${escapeHubHtml(item.id.replace("|", " · "))}">${escapeHubHtml(item.name)}</button>`).join("")}</div>`;
}

/** Lista as entidades marcadas e, quando há busca, as que combinam com ela.
 * @param found Entidades do Home Assistant como `[código, nome]` (entrada).
 * @param find Texto buscado (entrada).
 */
function renderHaItems(widget: Pick<GadgetsWidgetPlacement, "options">, found: ReadonlyArray<readonly [string, string]>, find: string): string {
  const chosen = chosenEntities(widget.options);
  const wanted = find.trim().toLowerCase();
  const rest = found.filter(([id, name]) => !chosen.some(([known]) => known === id) && `${name} ${id}`.toLowerCase().includes(wanted));
  const items = [...chosen, ...rest.slice(0, 40)];
  if (!items.length) return `<span class="gh-sc-hint">Nenhuma entidade ${found.length ? "combina com a busca" : "escolhida"}.</span>`;
  return `<div class="gh-cat-chips">${items.map(([id, name]) =>
    `<button type="button" class="gh-cat-chip" data-gh-ha-pick="${escapeHubHtml(`${id}|${name}`)}" aria-pressed="${chosen.some(([known]) => known === id)}" title="${escapeHubHtml(id)}">${escapeHubHtml(name)}</button>`).join("")}</div>
    ${rest.length > 40 ? `<span class="gh-sc-hint">Mais ${rest.length - 40}. Use a busca.</span>` : ""}`;
}

/** Lista as câmeras cadastradas. A escolhida aparece mesmo antes de a lista chegar. */
function renderCameraItems(widget: Pick<GadgetsWidgetPlacement, "options" | "type">, key: string, cameras: ReadonlyArray<readonly [string, string]>): string {
  const [name = "", current = ""] = (widget.options?.[key] ?? "").split("|").map((part) => part.trim());
  const items = current && !cameras.length ? [[current, name] as const] : cameras;
  if (!items.length) return `<span class="gh-sc-hint">Nenhuma câmera guardada.</span>`;
  return `<div class="gh-cat-chips">${items.map(([id, label]) => `
    <span class="gh-controls-row">${widget.type === "connections" ? `<span class="gh-cat-chip">${escapeHubHtml(label)}</span>`
      : `<button type="button" class="gh-cat-chip" data-gh-cam-pick="${escapeHubHtml(`${label} | ${id}`)}" aria-pressed="${id === current}">${escapeHubHtml(label)}</button>`}
      <button type="button" class="gh-btn is-sm is-red" data-gh-cam-remove="${escapeHubHtml(id)}" aria-label="Apagar ${escapeHubHtml(label)}">✕</button></span>`).join("")}</div>`;
}

/** Opções do campo de saída MIDI. Uma saída desligada continua escolhida. */
function renderMidiChoices(outputs: readonly string[], current: string): string {
  const names = current && !outputs.includes(current) ? [current, ...outputs] : outputs;
  return `<option value="">Escolha a saída</option>${names.map((name) => `<option value="${escapeHubHtml(name)}" ${name === current ? "selected" : ""}>${escapeHubHtml(name)}</option>`).join("")}`;
}

/** Lista os serviços marcados e, quando há busca, os que combinam com ela.
 * @param widget Cartão em edição (entrada).
 * @param services Serviços conhecidos, usados para mostrar o nome completo (entrada).
 * @param find Texto buscado, ou `null` antes de a lista do PC ser aberta (entrada).
 */
function renderServiceItems(widget: Pick<GadgetsWidgetPlacement, "options">, services: readonly GadgetsPcService[], find: string | null): string {
  const chosen = chosenServices(widget.options);
  const picked = chosen.map((id) => services.find((item) => item.id === id) ?? { id, label: id, status: "" });
  const text = (find ?? "").trim().toLowerCase();
  const others = find === null ? [] : services.filter((item) => !chosen.includes(item.id) && `${item.label} ${item.id}`.toLowerCase().includes(text));
  // A lista do Windows passa de 200 itens; a busca alcança os que não couberam.
  const shown = [...picked, ...others.slice(0, 40)];
  if (!shown.length) return `<span class="gh-sc-hint">${find === null ? "Nenhum serviço escolhido." : "Nenhum serviço com esse nome."}</span>`;
  return `<div class="gh-cat-chips">${shown.map((item) =>
    `<button type="button" class="gh-cat-chip" data-gh-svc-pick="${escapeHubHtml(item.id)}" aria-pressed="${chosen.includes(item.id)}" title="${escapeHubHtml(item.id)}">${escapeHubHtml(item.label)}</button>`).join("")}</div>${
    others.length > 40 ? `<small class="gh-wopt-hint">Mais ${others.length - 40}. Use a busca.</small>` : ""}`;
}

/** Vincula eventos do editor de opções sobre o container DOM de `Widget selecionado`.
 * @param container Elemento raiz `.gh-selected-widget-bar` onde o editor está montado (entrada).
 * @param widget Widget mutável atualmente selecionado na página ativa (entrada/saída).
 * @param spec Definição correspondente do catálogo oficial (entrada opcional).
 * @param onChange Callback invocado após alteração; `needsFullRebuild=true` indica mudança estrutural na grade/chips.
 */
export function bindWidgetOptionsEditorEvents(
  container: HTMLElement,
  widget: GadgetsWidgetPlacement,
  spec: Pick<GadgetsCatalogItem, "options"> | undefined,
  onChange: (needsFullRebuild: boolean) => void,
): void {
  if (!spec) return;
  const layerScope = container.closest("[data-gh-stack-layer-options]");
  /** Retorna apenas os controles do próprio editor. Cada camada salva no mapa do pai. */
  const fields = <ElementType extends Element>(selector: string): ElementType[] =>
    Array.from(container.querySelectorAll<ElementType>(selector))
      .filter((field) => field.closest("[data-gh-stack-layer-options]") === layerScope);
  const ensureOptions = (): Record<string, string> => {
    if (!widget.options) widget.options = {};
    return widget.options;
  };
  const findOpt = (key: string): GadgetsCatalogOptionSpec | undefined =>
    spec.options.find((o) => o.key === key);
  /** Avisa a aba Conexões de que o PC guardou ou esqueceu uma conta. */
  const announce = (box: HTMLElement): void => {
    box.dispatchEvent(new CustomEvent(CONNECTION_CHANGED_EVENT, { bubbles: true }));
  };

  fields<HTMLInputElement>("[data-gh-wopt-bool]").forEach((inp) =>
    inp.addEventListener("change", () => {
      const key = inp.dataset.ghWoptBool || "";
      if (!key) return;
      ensureOptions()[key] = inp.checked ? "true" : "false";
      onChange(false);
    }),
  );

  fields<HTMLInputElement>("[data-gh-wopt-num]").forEach((inp) => {
    const commit = (rebuild: boolean) => {
      const key = inp.dataset.ghWoptNum || "";
      const opt = findOpt(key);
      if (!key || !opt) return;
      let val = Number(inp.value);
      if (!Number.isFinite(val)) val = Number(opt.default) || 0;
      if (typeof opt.min === "number") val = Math.max(opt.min, val);
      if (typeof opt.max === "number") val = Math.min(opt.max, val);
      ensureOptions()[key] = String(val);
      if (rebuild) inp.value = String(val);
      onChange(false);
    };
    inp.addEventListener("input", () => commit(false));
    inp.addEventListener("change", () => commit(true));
  });

  fields<HTMLInputElement | HTMLTextAreaElement>("[data-gh-wopt-text]").forEach((inp) =>
    inp.addEventListener("input", () => {
      const key = inp.dataset.ghWoptText || "";
      if (!key) return;
      ensureOptions()[key] = inp.value;
      onChange(false);
    }),
  );

  fields<HTMLInputElement>("[data-gh-wopt-date]").forEach((inp) =>
    inp.addEventListener("change", () => {
      const key = inp.dataset.ghWoptDate || "";
      // Um campo apagado pela metade vem vazio: a data salva continua.
      if (!key || !inp.value) return;
      ensureOptions()[key] = inp.value.replace("T", " ").slice(0, 16);
      onChange(false);
    }),
  );

  fields<HTMLElement>("[data-gh-wopt-deck]").forEach((box) => bindDeckListEditor(box, widget.type, () => widget.options, (text) => {
    const key = box.dataset.ghWoptDeck || "";
    // Uma lista igual à pronta não ocupa a opção, e o cartão acompanha os prontos.
    if (text) ensureOptions()[key] = text;
    else delete ensureOptions()[key];
    onChange(false);
  }));

  /** Grava o texto de uma opção, ou a apaga quando ele fica vazio. @param key Opção. */
  const keepText = (key: string) => (text: string): void => {
    if (text) ensureOptions()[key] = text;
    else delete ensureOptions()[key];
    onChange(false);
  };
  fields<HTMLElement>("[data-gh-wopt-rows]").forEach((box) => bindRowsEditor(box, widget, keepText(box.dataset.ghWoptRows || "")));
  fields<HTMLElement>("[data-gh-wopt-cals]").forEach((box) => bindCalendarNames(box, () => widget.options, keepText(box.dataset.ghWoptCals || "")));
  fields<HTMLElement>("[data-gh-wopt-names]").forEach((box) => bindDeviceNames(box, () => widget.options, keepText(box.dataset.ghWoptNames || "")));

  fields<HTMLElement>("[data-gh-wopt-pc]").forEach((box) => {
    const key = box.dataset.ghWoptPc || "";
    const list = box.querySelector<HTMLElement>("[data-gh-pc-list]");
    const say = box.querySelector<HTMLElement>("[data-gh-pc-say]");
    const label = box.querySelector<HTMLInputElement>("[data-gh-pc-label]");
    const text = box.querySelector<HTMLTextAreaElement>("[data-gh-pc-text]");
    /** Grava os itens escolhidos e avisa o editor. */
    const choose = (ids: string[]): void => {
      ensureOptions()[key] = JSON.stringify(ids);
      onChange(false);
    };
    /** Executa uma mudança na lista do PC e desenha o resultado. */
    const update = async (change: () => Promise<GadgetsPcState | null>, done: string): Promise<void> => {
      try {
        const pc = await change();
        if (!pc) return;
        if (list) list.innerHTML = renderPcItems(widget, pc);
        if (say) say.textContent = done;
      } catch (error) {
        if (say) say.textContent = pcErrorText(String(error)) ?? "Não foi possível concluir. Tente de novo.";
      }
    };
    box.addEventListener("click", (event) => {
      const button = event.target instanceof Element ? event.target.closest<HTMLElement>("button") : null;
      if (!button) return;
      // O editor da placa se monta de novo a cada clique em botão, o que fecharia esta lista no meio da ação.
      event.stopPropagation();
      const { ghPcPick, ghPcRemove } = button.dataset;
      const chosen = chosenIds(widget.options);
      if (ghPcPick) {
        const on = !chosen.includes(ghPcPick);
        // O cartão Comando mostra um script só.
        choose(widget.type === "command" ? (on ? [ghPcPick] : []) : on ? [...chosen, ghPcPick] : chosen.filter((id) => id !== ghPcPick));
        for (const item of box.querySelectorAll<HTMLElement>("[data-gh-pc-pick]")) {
          item.setAttribute("aria-pressed", String(chosenIds(widget.options).includes(item.dataset.ghPcPick ?? "")));
        }
      } else if (ghPcRemove) {
        void update(async () => {
          const pc = await removeGadgetsPcItem(ghPcRemove);
          if (chosen.includes(ghPcRemove)) choose(chosen.filter((id) => id !== ghPcRemove));
          return pc;
        }, "Removido da lista.");
      } else if (button.matches("[data-gh-pc-add]")) {
        const script = widget.type !== "snippets";
        // Marca a edição antes da janela, para uma atualização do Hub não trocar o cartão no meio da escolha.
        onChange(false);
        void update(async () => {
          const [id, pc] = script ? await addGadgetsPcScript() : await addGadgetsPcSnippet(label?.value ?? "", text?.value ?? "");
          if (!id) return null;
          if (label) label.value = "";
          if (text) text.value = "";
          const now = chosenIds(widget.options).filter((item) => item !== id);
          choose(widget.type === "command" ? [id] : [...now, id]);
          return pc;
        }, script ? "Script autorizado. Se o arquivo mudar, autorize de novo." : "Trecho guardado e cifrado neste PC.");
      }
    });
    // O nome e o texto digitados não são opções do cartão.
    for (const name of ["input", "change"]) box.addEventListener(name, (event) => event.stopPropagation());
  });

  fields<HTMLElement>("[data-gh-wopt-services]").forEach((box) => {
    const key = box.dataset.ghWoptServices || "";
    const list = box.querySelector<HTMLElement>("[data-gh-svc-list]");
    const find = box.querySelector<HTMLInputElement>("[data-gh-svc-find]");
    // Nomes já mostrados valem até a lista completa chegar.
    let services: GadgetsPcService[] = Array.from(box.querySelectorAll<HTMLElement>("[data-gh-svc-pick]"))
      .map((item) => ({ id: item.dataset.ghSvcPick ?? "", label: item.textContent ?? "", status: "" }));
    let loaded = false;
    const draw = (): void => {
      if (list) list.innerHTML = renderServiceItems(widget, services, loaded ? find?.value ?? "" : null);
    };
    box.addEventListener("click", async (event) => {
      const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("button") : null;
      if (!button) return;
      // O editor da placa se monta de novo a cada clique em botão, o que fecharia esta lista.
      event.stopPropagation();
      const name = button.dataset.ghSvcPick;
      if (name) {
        const chosen = chosenServices(widget.options);
        ensureOptions()[key] = JSON.stringify(chosen.includes(name) ? chosen.filter((item) => item !== name) : [...chosen, name]);
        onChange(false);
        draw();
        return;
      }
      // Marca a edição antes da leitura, para uma atualização do Hub não trocar o cartão no meio.
      onChange(false);
      button.disabled = true;
      try {
        services = await listGadgetsPcServices();
        loaded = true;
        button.hidden = true;
        if (find) find.hidden = false;
        draw();
      } catch {
        if (list) list.textContent = "O Windows não devolveu a lista de serviços. Tente de novo.";
      } finally {
        button.disabled = false;
      }
    });
    find?.addEventListener("input", draw);
    // A busca não é uma opção do cartão.
    for (const name of ["input", "change"]) box.addEventListener(name, (event) => event.stopPropagation());
  });

  fields<HTMLElement>("[data-gh-wopt-workflows]").forEach((box) => {
    const key = box.dataset.ghWoptWorkflows || "";
    const list = box.querySelector<HTMLElement>("[data-gh-wf-list]");
    const repo = box.querySelector<HTMLInputElement>("[data-gh-wf-repo]");
    const say = box.querySelector<HTMLElement>("[data-gh-wf-say]");
    let found: ChosenWorkflow[] = [];
    const draw = (text = ""): void => {
      if (list) list.innerHTML = renderWorkflowItems(widget, found);
      if (say) say.textContent = text;
    };
    box.addEventListener("click", async (event) => {
      const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("button") : null;
      if (!button) return;
      // O editor da placa se monta de novo a cada clique em botão, o que fecharia esta lista.
      event.stopPropagation();
      const picked = button.dataset.ghWfPick;
      if (picked) {
        const id = picked.split("|").slice(0, 2).join("|");
        const chosen = chosenWorkflows(widget.options).map((item) => `${item.id}|${item.name}`);
        const rest = chosen.filter((item) => !item.startsWith(`${id}|`));
        ensureOptions()[key] = JSON.stringify(rest.length < chosen.length ? rest : [...chosen, picked]);
        onChange(false);
        draw();
        return;
      }
      const name = repo?.value.trim().replace(/^https:\/\/github\.com\//i, "").replace(/(?:\.git)?\/?$/, "") ?? "";
      // Marca a edição antes da consulta, para uma atualização do Hub não trocar o cartão no meio.
      onChange(false);
      button.disabled = true;
      if (say) say.textContent = "Consultando o GitHub.";
      try {
        found = (await listGadgetsWorkflows(name)).map(([file, label]) => ({ id: `${name}|${file}`, name: label || file }));
        draw(found.length ? "" : "Esse repositório não tem workflows próprios.");
      } catch (error) {
        draw(toolErrorText(String(error)) ?? "Não foi possível consultar o GitHub.");
      } finally {
        button.disabled = false;
      }
    });
    // O repositório digitado não é uma opção do cartão.
    for (const kind of ["input", "change"]) box.addEventListener(kind, (event) => event.stopPropagation());
  });

  fields<HTMLElement>("[data-gh-wopt-calendars]").forEach((box) => bindCalendarBox(box, () => announce(box)));

  fields<HTMLElement>("[data-gh-wopt-weather]").forEach((box) => {
    const city = box.querySelector<HTMLInputElement>("[data-gh-wx2-city]");
    const list = box.querySelector<HTMLElement>("[data-gh-wx2-list]");
    const unit = box.querySelector<HTMLSelectElement>("[data-gh-wx2-unit]");
    const model = box.querySelector<HTMLSelectElement>("[data-gh-wx2-model]");
    const say = box.querySelector<HTMLElement>("[data-gh-wx2-say]");
    let found: WeatherCityCandidate[] = [];
    /** Mostra os botões das cidades encontradas, ou recolhe a lista vazia. */
    const show = (cities: WeatherCityCandidate[]): void => {
      found = cities;
      if (!list) return;
      list.hidden = !cities.length;
      list.innerHTML = cities.map((item, index) => `<button type="button" class="gh-wx-choice" data-gh-wx2-pick="${index}">
        <span><strong>${escapeHubHtml(item.name)}</strong> ${escapeHubHtml([item.region, item.countryCode].filter(Boolean).join(" · "))}</span></button>`).join("");
    };
    /**
     * Executa uma ação do clima e diz o resultado na própria caixa.
     * @param action Ação que devolve a frase mostrada.
     * @param failure Frase para uma falha.
     */
    const run = async (action: () => Promise<string>, failure: string): Promise<void> => {
      if (box.dataset.busy) return;
      box.dataset.busy = "1";
      if (say) say.textContent = "Aguarde…";
      const text = await action().catch(() => failure);
      delete box.dataset.busy;
      if (say) say.textContent = text;
    };
    const search = (): Promise<void> => run(async () => {
      const term = city?.value.trim() ?? "";
      show([]);
      if (term.length < 2) return "Digite pelo menos 2 letras.";
      show(await searchWeatherCities(term));
      return found.length ? "Escolha a cidade na lista." : "Nenhuma cidade encontrada.";
    }, "A busca de cidades não respondeu. Tente de novo.");
    /**
     * Grava a cidade, a unidade e o modelo no app inteiro.
     * @param pick Cidade nova, `null` para localizar pela internet ou ausente para manter a atual.
     */
    const save = (pick: WeatherCityCandidate | null | undefined, text: string): Promise<void> => run(async () => {
      const kept = pick === undefined ? (await getWeatherState()).location : null;
      const place = pick ?? (kept?.mode === "manual" ? kept : null);
      await setWeatherPreferences({
        mode: place ? "manual" : "auto",
        city: place && { name: place.name, region: place.region, countryCode: place.countryCode, latitude: place.latitude, longitude: place.longitude },
        temperatureUnit: (unit?.value ?? "celsius") as WeatherTemperatureUnit,
        forecastModel: (model?.value ?? "auto") as WeatherForecastModel,
      });
      show([]);
      if (pick !== undefined && city) city.value = "";
      return text;
    }, "Não foi possível salvar o clima. Tente de novo.");
    box.addEventListener("click", (event) => {
      const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("button") : null;
      if (!button) return;
      // O editor da placa se monta de novo a cada clique em botão, o que apagaria a lista de cidades.
      event.stopPropagation();
      const picked = button.dataset.ghWx2Pick === undefined ? undefined : found[Number(button.dataset.ghWx2Pick)];
      if (picked) void save(picked, `Clima em ${picked.name}.`);
      else if (button.matches("[data-gh-wx2-find]")) void search();
      else if (button.matches("[data-gh-wx2-auto]")) void save(null, "Localizando pela internet.");
      else if (button.matches("[data-gh-wx2-refresh]")) void run(() => refreshWeather().then(() => "Buscando a previsão."), "Não foi possível atualizar. Tente de novo.");
    });
    city?.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      void search();
    });
    for (const select of [unit, model]) select?.addEventListener("change", () => void save(undefined, "Salvo."));
    // Cidade, unidade e modelo são do app, não deste cartão.
    for (const kind of ["input", "change"]) box.addEventListener(kind, (event) => event.stopPropagation());
  });

  fields<HTMLElement>("[data-gh-wopt-steam]").forEach((box) => {
    const key = box.querySelector<HTMLInputElement>("[data-gh-steam-key]");
    const profile = box.querySelector<HTMLInputElement>("[data-gh-steam-profile]");
    const say = box.querySelector<HTMLElement>("[data-gh-steam-say]");
    box.addEventListener("click", async (event) => {
      const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("button") : null;
      if (!button) return;
      // O editor da placa se monta de novo a cada clique em botão, o que apagaria o aviso.
      event.stopPropagation();
      const forget = button.matches("[data-gh-steam-forget]");
      let text = "Conexão esquecida.";
      button.disabled = true;
      try {
        if (!forget && !key?.value.trim()) throw new Error("steam_key_invalid");
        const name = await setGadgetsSteamConnection(forget ? "" : key?.value ?? "", forget ? "" : profile?.value ?? "");
        if (!forget) text = `Conectado como ${name}. Os amigos aparecem com a página salva.`;
        if (key) key.value = "";
        announce(box);
      } catch (error) {
        text = steamErrorText(String(error)) ?? "O Windows não guardou a conexão. Tente de novo.";
      } finally {
        button.disabled = false;
      }
      if (say) say.textContent = text;
    });
    for (const kind of ["input", "change"]) box.addEventListener(kind, (event) => event.stopPropagation());
  });

  fields<HTMLElement>("[data-gh-wopt-account]").forEach((box) => {
    const spotify = box.dataset.ghWoptAccount === "spotify";
    const client = box.querySelector<HTMLInputElement>("[data-gh-acc-client]");
    const say = box.querySelector<HTMLElement>("[data-gh-acc-say]");
    box.addEventListener("click", async (event) => {
      const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("button") : null;
      if (!button) return;
      // O editor da placa se monta de novo a cada clique em botão, o que apagaria o aviso.
      event.stopPropagation();
      const forget = button.matches("[data-gh-acc-forget]");
      button.disabled = true;
      let text = forget ? "Conexão esquecida." : "Continue no navegador. Depois da autorização, a leitura começa com a página salva.";
      try {
        if (spotify && !forget && !client?.value.trim()) throw new Error("spotify_client_invalid");
        await (spotify ? connectGadgetsSpotify(forget ? "" : client?.value.trim() ?? "") : connectGadgetsPlex(forget));
        announce(box);
      } catch (error) {
        text = musicErrorText(String(error)) ?? "Não foi possível conectar. Tente de novo.";
      } finally {
        button.disabled = false;
      }
      if (say) say.textContent = text;
    });
    for (const kind of ["input", "change"]) box.addEventListener(kind, (event) => event.stopPropagation());
  });

  fields<HTMLElement>("[data-gh-wopt-ha-link]").forEach((box) => {
    const url = box.querySelector<HTMLInputElement>("[data-gh-ha-url]");
    const token = box.querySelector<HTMLInputElement>("[data-gh-ha-token]");
    const say = box.querySelector<HTMLElement>("[data-gh-ha-say]");
    box.addEventListener("click", async (event) => {
      const button = event.target instanceof Element ? event.target.closest<HTMLElement>("button") : null;
      if (!button) return;
      // O editor da placa se monta de novo a cada clique em botão, o que apagaria o aviso.
      event.stopPropagation();
      const forget = button.matches("[data-gh-ha-forget]");
      let text = forget ? "Conexão esquecida." : "Guardado no Cofre do Windows. Agora escolha as entidades nas opções do cartão.";
      try {
        if (!forget && !url?.value.trim()) throw new Error("ha_connection_invalid");
        await setGadgetsHaConnection(forget ? "" : url?.value ?? "", forget ? "" : token?.value ?? "");
        if (token) token.value = "";
        announce(box);
      } catch (error) {
        text = deviceErrorText(String(error)) ?? "O Windows não guardou a conexão. Tente de novo.";
      }
      if (say) say.textContent = text;
    });
    for (const kind of ["input", "change"]) box.addEventListener(kind, (event) => event.stopPropagation());
  });

  fields<HTMLElement>("[data-gh-wopt-ha]").forEach((box) => {
    const key = box.dataset.ghWoptHa || "";
    const list = box.querySelector<HTMLElement>("[data-gh-ha-list]");
    const find = box.querySelector<HTMLInputElement>("[data-gh-ha-find]");
    const note = box.querySelector<HTMLElement>("[data-gh-ha-note]");
    let found: Array<[string, string]> = [];
    const draw = (): void => {
      if (list) list.innerHTML = renderHaItems(widget, found, find?.value ?? "");
    };
    box.addEventListener("click", async (event) => {
      const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("button") : null;
      if (!button) return;
      event.stopPropagation();
      const picked = button.dataset.ghHaPick;
      if (picked) {
        const id = picked.split("|")[0];
        const chosen = chosenEntities(widget.options);
        const rest = chosen.filter(([known]) => known !== id);
        if (rest.length === chosen.length && chosen.length >= 24) {
          if (note) note.textContent = "O limite é de 24 entidades por cartão.";
          return;
        }
        ensureOptions()[key] = JSON.stringify(rest.length < chosen.length ? rest.map((item) => item.join("|")) : [...chosen.map((item) => item.join("|")), picked]);
        onChange(false);
        draw();
        return;
      }
      // Marca a edição antes da consulta, para uma atualização do Hub não trocar o cartão no meio.
      onChange(false);
      button.disabled = true;
      if (note) note.textContent = "Consultando o Home Assistant.";
      try {
        found = await listGadgetsHaEntities();
        if (find) find.hidden = false;
        if (note) note.textContent = "";
        draw();
      } catch (error) {
        if (note) note.textContent = deviceErrorText(String(error)) ?? "O Home Assistant não respondeu.";
      } finally {
        button.disabled = false;
      }
    });
    find?.addEventListener("input", draw);
    // A busca não é uma opção do cartão.
    for (const kind of ["input", "change"]) box.addEventListener(kind, (event) => event.stopPropagation());
  });

  fields<HTMLElement>("[data-gh-wopt-camera]").forEach((box) => {
    const key = box.dataset.ghWoptCamera || "";
    const list = box.querySelector<HTMLElement>("[data-gh-cam-list]");
    const name = box.querySelector<HTMLInputElement>("[data-gh-cam-name]");
    const url = box.querySelector<HTMLInputElement>("[data-gh-cam-url]");
    const say = box.querySelector<HTMLElement>("[data-gh-cam-say]");
    let cameras: Array<[string, string]> = [];
    const draw = (text = ""): void => {
      if (list) list.innerHTML = renderCameraItems(widget, key, cameras);
      if (say) say.textContent = text;
    };
    const choose = (value: string): void => {
      ensureOptions()[key] = value;
      onChange(false);
    };
    /** Executa uma mudança no cadastro do PC e desenha o resultado. */
    const update = async (change: () => Promise<Array<[string, string]>>, done: string): Promise<void> => {
      try {
        cameras = await change();
        draw(done);
        if (done) announce(box);
      } catch (error) {
        if (say) say.textContent = deviceErrorText(String(error)) ?? "Não foi possível concluir. Tente de novo.";
      }
    };
    box.addEventListener("click", (event) => {
      const button = event.target instanceof Element ? event.target.closest<HTMLElement>("button") : null;
      if (!button) return;
      event.stopPropagation();
      if (button.dataset.ghCamPick) {
        choose(button.dataset.ghCamPick);
        draw();
      } else if (button.dataset.ghCamRemove) {
        const id = button.dataset.ghCamRemove;
        void update(async () => {
          const next = await removeGadgetsCamera(id);
          if ((widget.options?.[key] ?? "").endsWith(id)) choose("");
          return next;
        }, "Câmera apagada.");
      } else if (button.matches("[data-gh-cam-add]")) {
        void update(async () => {
          const next = await addGadgetsCamera(name?.value ?? "", url?.value ?? "");
          const added = next.at(-1);
          if (added) choose(`${added[1]} | ${added[0]}`);
          if (name) name.value = "";
          if (url) url.value = "";
          return next;
        }, "Guardada. A imagem aparece depois de salvar a página.");
      }
    });
    // O cadastro vale para todos os cartões, então pode ter mudado em outro editor.
    void update(() => removeGadgetsCamera(""), "");
    for (const kind of ["input", "change"]) box.addEventListener(kind, (event) => event.stopPropagation());
  });

  fields<HTMLSelectElement>("[data-gh-midi]").forEach((select) => {
    void listGadgetsMidiOutputs().then((outputs) => {
      select.innerHTML = renderMidiChoices(outputs, select.value);
    }).catch(() => {
      // Sem a lista, a escolha salva continua no campo.
    });
  });

  fields<HTMLElement>("[data-gh-wopt-discord]").forEach((box) => {
    const clientId = box.querySelector<HTMLInputElement>("[data-gh-dc-id]");
    const secret = box.querySelector<HTMLInputElement>("[data-gh-dc-secret]");
    const say = box.querySelector<HTMLElement>("[data-gh-dc-say]");
    box.addEventListener("click", async (event) => {
      const button = event.target instanceof Element ? event.target.closest<HTMLElement>("button") : null;
      if (!button) return;
      event.stopPropagation();
      const forget = button.matches("[data-gh-dc-forget]");
      let text = forget ? "Conexão esquecida." : "Guardado no Cofre do Windows. Com a página salva e o Discord aberto, ele pede a sua autorização.";
      try {
        if (!forget && !clientId?.value.trim()) throw new Error("discord_connection_invalid");
        await setGadgetsDiscordConnection(forget ? "" : clientId?.value ?? "", forget ? "" : secret?.value ?? "");
        if (secret) secret.value = "";
        announce(box);
      } catch (error) {
        text = callErrorText(String(error)) ?? "O Windows não guardou a conexão. Tente de novo.";
      }
      if (say) say.textContent = text;
    });
    for (const kind of ["input", "change"]) box.addEventListener(kind, (event) => event.stopPropagation());
  });

  fields<HTMLElement>("[data-gh-wopt-obs]").forEach((box) => {
    const port = box.querySelector<HTMLInputElement>("[data-gh-obs-port]");
    const password = box.querySelector<HTMLInputElement>("[data-gh-obs-password]");
    const say = box.querySelector<HTMLElement>("[data-gh-obs-say]");
    /** Envia a conexão ao PC. A senha sai do campo assim que é guardada. */
    const send = async (value: number, done: string): Promise<void> => {
      let text = done;
      try {
        await setGadgetsObsConnection(value, password?.value ?? "");
        if (password) password.value = "";
        announce(box);
      } catch (error) {
        text = obsErrorText(String(error)) ?? "O Windows não guardou a senha. Tente de novo.";
      }
      if (say) say.textContent = text;
    };
    box.querySelector("[data-gh-obs-save]")?.addEventListener("click", (event) => {
      // A placa monta o editor de novo a cada clique em botão, o que apagaria o aviso.
      event.stopPropagation();
      void send(Number(port?.value) || 4455, "Senha guardada no Cofre do Windows. Para conferir agora, use Testar em Configurações › Conexões.");
    });
    box.querySelector("[data-gh-obs-forget]")?.addEventListener("click", (event) => {
      event.stopPropagation();
      void send(0, "Conexão esquecida.");
    });
    // Os campos não são opções do cartão, então não marcam a página como alterada.
    for (const name of ["input", "change"]) box.addEventListener(name, (event) => event.stopPropagation());
  });

  fields<HTMLButtonElement>("[data-gh-wopt-folder]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      const key = btn.dataset.ghWoptFolder || "";
      const label = fields<HTMLElement>("[data-gh-wopt-folder-name]").find((item) => item.dataset.ghWoptFolderName === key);
      if (!key) return;
      // Marca a edição antes de abrir a janela, para uma atualização do Hub não trocar o cartão no meio da escolha.
      onChange(false);
      btn.disabled = true;
      try {
        const picked = await pickGadgetsPhotoFolder();
        if (picked) {
          ensureOptions()[key] = picked;
          if (label) label.textContent = picked.split("|")[0].trim();
          onChange(false);
          btn.dispatchEvent(new Event("change", { bubbles: true }));
        }
      } catch {
        if (label) label.textContent = "Não foi possível abrir a escolha de pasta. Tente de novo.";
      } finally {
        btn.disabled = false;
      }
    }),
  );

  fields<HTMLTextAreaElement>("[data-gh-wopt-lines]").forEach((ta) =>
    ta.addEventListener("input", () => {
      const key = ta.dataset.ghWoptLines || "";
      if (!key) return;
      const list = ta.value
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      ensureOptions()[key] = JSON.stringify(list);
      onChange(false);
    }),
  );

  fields<HTMLSelectElement>("[data-gh-wopt-select]").forEach((sel) =>
    sel.addEventListener("change", () => {
      const key = sel.dataset.ghWoptSelect || "";
      if (!key) return;
      ensureOptions()[key] = sel.value;
      onChange(false);
    }),
  );

  /** Guarda a lista de cidades e refaz o campo. @param key Opção. @param change Muda a lista. */
  const editZones = (key: string, change: (lines: string[]) => string[]): void => {
    const opt = findOpt(key);
    if (!opt) return;
    ensureOptions()[key] = JSON.stringify(change(readWidgetArrayOption(widget, opt)).slice(0, MAX_ZONES));
    onChange(true);
  };
  fields<HTMLSelectElement>("[data-gh-wopt-zone-add]").forEach((sel) =>
    sel.addEventListener("change", () => { if (sel.value) editZones(sel.dataset.ghWoptZoneAdd ?? "", (lines) => [...lines, `${zoneCity(sel.value)}=${sel.value}`]); }),
  );
  fields<HTMLButtonElement>("[data-gh-wopt-zone-drop]").forEach((btn) =>
    btn.addEventListener("click", () => editZones(btn.dataset.ghWoptZoneDrop ?? "", (lines) => lines.filter((_, index) => index !== Number(btn.dataset.ghChoice)))),
  );

  fields<HTMLSelectElement>("[data-gh-wopt-zone]").forEach((sel) =>
    sel.addEventListener("change", () => {
      const key = sel.dataset.ghWoptZone || "";
      if (!key) return;
      const options = ensureOptions();
      // O rótulo acompanha a cidade, a não ser que a pessoa já tenha escrito outro.
      const [label] = fields<HTMLInputElement>('[data-gh-wopt-text="label"]');
      if (label && [zoneCity(options[key] ?? ""), ""].includes(label.value.trim())) {
        label.value = zoneCity(sel.value);
        options.label = label.value;
      }
      options[key] = sel.value;
      onChange(false);
    }),
  );

  // “Tudo” fica aceso enquanto nada está marcado e, ao ser tocado, desmarca o resto.
  const paintAll = (key: string): void => {
    fields<HTMLButtonElement>("[data-gh-wopt-all]").filter((btn) => btn.dataset.ghWoptAll === key).forEach((btn) => {
      const any = fields<HTMLButtonElement>("[data-gh-wopt-multi]").some((item) => item.dataset.ghWoptMulti === key && item.getAttribute("aria-pressed") === "true");
      btn.setAttribute("aria-pressed", String(!any));
    });
  };
  fields<HTMLButtonElement>("[data-gh-wopt-all]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const key = btn.dataset.ghWoptAll || "";
      if (!key) return;
      ensureOptions()[key] = "[]";
      fields<HTMLButtonElement>("[data-gh-wopt-multi]").filter((item) => item.dataset.ghWoptMulti === key)
        .forEach((item) => item.setAttribute("aria-pressed", "false"));
      paintAll(key);
      onChange(false);
    }),
  );

  fields<HTMLButtonElement>("[data-gh-wopt-multi]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const key = btn.dataset.ghWoptMulti || "";
      const choice = btn.dataset.ghChoice || "";
      const opt = findOpt(key);
      if (!key || !choice || !opt) return;
      const cur = new Set(readWidgetArrayOption(widget, opt));
      if (cur.has(choice)) cur.delete(choice);
      else cur.add(choice);
      ensureOptions()[key] = JSON.stringify([...cur]);
      btn.setAttribute("aria-pressed", String(cur.has(choice)));
      paintAll(key);
      onChange(false);
    }),
  );

  fields<HTMLButtonElement>("[data-gh-wopt-color-pick]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const key = btn.dataset.ghWoptColorPick || "";
      const val = btn.dataset.ghColorVal || "";
      if (!key || !val) return;
      ensureOptions()[key] = val;
      onChange(true);
    }),
  );

  fields<HTMLInputElement>("[data-gh-wopt-color-input]").forEach((inp) =>
    inp.addEventListener("input", () => {
      const key = inp.dataset.ghWoptColorInput || "";
      if (!key) return;
      ensureOptions()[key] = inp.value;
      onChange(false);
    }),
  );

  fields<HTMLInputElement>("[data-gh-wopt-stack-toggle]").forEach((chk) =>
    chk.addEventListener("change", () => {
      const key = chk.dataset.ghWoptStackToggle || "";
      const idx = Number(chk.dataset.ghStackIdx);
      const opt = findOpt(key);
      if (!key || !opt || !Number.isInteger(idx)) return;
      const list = parseStackWidgetList(widget.options?.[key], opt.default);
      if (!list[idx]) return;
      list[idx].enabled = chk.checked;
      ensureOptions()[key] = JSON.stringify(list);
      onChange(true);
    }),
  );

  fields<HTMLButtonElement>("[data-gh-wopt-stack-move]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const key = btn.dataset.ghWoptStackMove || "";
      const idx = Number(btn.dataset.ghStackIdx);
      const dir = Number(btn.dataset.ghDir);
      const opt = findOpt(key);
      if (!key || !opt || !Number.isInteger(idx)) return;
      const list = parseStackWidgetList(widget.options?.[key], opt.default);
      const nextIdx = idx + dir;
      if (nextIdx < 0 || nextIdx >= list.length) return;
      const [moved] = list.splice(idx, 1);
      list.splice(nextIdx, 0, moved);
      ensureOptions()[key] = JSON.stringify(list);
      onChange(true);
    }),
  );

  fields<HTMLButtonElement>("[data-gh-wopt-stack-del]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const key = btn.dataset.ghWoptStackDel || "";
      const idx = Number(btn.dataset.ghStackIdx);
      const opt = findOpt(key);
      if (!key || !opt || !Number.isInteger(idx)) return;
      const list = parseStackWidgetList(widget.options?.[key], opt.default);
      const [removed] = list.splice(idx, 1);
      if (removed) delete ensureOptions()[`layer-${removed.type}`];
      ensureOptions()[key] = JSON.stringify(list);
      onChange(true);
    }),
  );

  fields<HTMLButtonElement>("[data-gh-wopt-stack-add]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const key = btn.dataset.ghWoptStackAdd || "";
      const opt = findOpt(key);
      const sel = container.querySelector<HTMLSelectElement>(`#gh-sel-stack-add-${CSS.escape(key)}`);
      const addType = sel?.value || "";
      if (!key || !opt || !addType) return;
      const list = parseStackWidgetList(widget.options?.[key], opt.default);
      if (!list.some((x) => x.type === addType)) list.push({ type: addType, enabled: true });
      ensureOptions()[key] = JSON.stringify(list);
      onChange(true);
    }),
  );

  // Cada camada reaproveita o editor do tipo correspondente e grava suas opções sem sobrescrever o pai.
  if (widget.type === "stack") {
    container.querySelectorAll<HTMLDetailsElement>("[data-gh-stack-layer-options]").forEach((details) => {
      const type = details.dataset.ghStackLayerOptions ?? "";
      const meta = GADGETS_WIDGET_CATALOG.find((item) => item.type === type);
      const layer = stackLayerWidget(widget, type);
      bindWidgetOptionsEditorEvents(details, layer, meta, () => {
        const json = JSON.stringify(layer.options ?? {});
        const tooLong = [...json].length > 2048;
        const hint = details.querySelector<HTMLElement>("[data-gh-stack-layer-limit]");
        if (hint) hint.hidden = !tooLong;
        if (!tooLong) {
          ensureOptions()[`layer-${type}`] = json;
          onChange(false);
        }
      });
    });
  }
}

/** Estado visual transitório de instalação ou sondagem de dependências exibido na interface. */
export interface WidgetDependenciesUiState {
  /** ID da dependência atualmente sendo instalada via `winget`, quando houver operação em andamento. */
  installingId?: string;
  /** `true` enquanto o backend reavalia dependências locais em segundo plano. */
  probing?: boolean;
  /** Feedback pontual ligado a uma dependência específica (ex.: copiado, instalado ou erro). */
  feedback?: { id: string; text: string; isError: boolean } | null;
}

/** Callbacks acionados pelos botões de instalação, link oficial, cópia e reverificação de dependências. */
export interface WidgetDependenciesCallbacks {
  onInstall: (dependencyId: string) => void;
  onOpenUrl: (dependencyId: string) => void;
  onCopyCmd: (commandText: string, dependencyId: string) => void;
  onReprobe?: () => void;
}

/** Formata um código de erro fechado vindo da camada Rust de instalação em mensagem amigável PT-BR.
 * @param code Código fechado retornado por `install_gadgets_widget_dependency` (entrada).
 * @returns Descrição clara orientando o próximo passo do usuário.
 */
export function formatDependencyErrorMessage(code: string | null | undefined): string {
  switch (code) {
    case "winget_not_found":
      return "Windows Package Manager (winget) não encontrado. Use o botão Site oficial para baixar manualmente.";
    case "winget_command_failed":
    case "dependency_not_detected_after_install":
      return "O instalador winget não concluiu automaticamente. Tente o Site oficial ou copie o comando abaixo.";
    case "winget_spawn_failed":
      return "Não foi possível iniciar winget.exe sem terminal. Baixe pelo Site oficial ou rode no PowerShell.";
    case "unknown_widget_dependency":
      return "Pacote fora da permit-list segura de dependências do Tokibi.";
    default:
      return code ? `Falha na instalação (${code}). Tente pelo Site oficial.` : "Falha inesperada na instalação.";
  }
}

/** Renderiza o painel de requisitos, comandos `winget`, links oficiais e instalação 1-clique do widget.
 * @param widgetType Identificador oficial do widget no catálogo (entrada).
 * @param snapshot Snapshot atual contendo `widgetDependencies` detectadas pelo backend Rust (entrada).
 * @param depUi Estado transitório de instalação/sondagem e mensagem pontual (entrada opcional).
 * @returns Bloco HTML pronto ou string vazia quando o widget funciona nativamente sem pacote externo.
 */
export function renderWidgetDependenciesHtml(
  widgetType: string,
  snapshot: GadgetsHubSnapshot,
  depUi?: WidgetDependenciesUiState,
): string {
  const deps = resolveWidgetDependenciesForType(widgetType, snapshot.widgetDependencies || []);
  if (deps.length === 0) return "";

  const missingReq = deps.filter((d) => d.required && !d.installed).length;
  const headerTone = missingReq > 0 ? "is-missing" : "is-ready";

  return `
    <div class="gh-dep-panel ${headerTone}" data-gh-dep-host="${escapeHubHtml(widgetType)}">
      <div class="gh-dep-head">
        <div class="gh-dep-head-title">
          <strong>Requisitos & Instalação (${deps.length})</strong>
          ${missingReq > 0
            ? `<span class="gh-dep-summary-pill is-warn">${missingReq} ${missingReq === 1 ? "pacote faltando" : "pacotes faltando"}</span>`
            : `<span class="gh-dep-summary-pill is-ok">Ambiente pronto</span>`}
        </div>
        <button type="button" class="gh-btn is-sm" data-gh-dep-reprobe ${depUi?.probing ? "disabled" : ""}>
          ${depUi?.probing ? "Verificando..." : "Reverificar"}
        </button>
      </div>
      <div class="gh-dep-list">
        ${deps.map((dep) => {
          const isInstalling = depUi?.installingId === dep.id;
          const anyInstalling = Boolean(depUi?.installingId);
          const wingetCmd = `winget install --id ${dep.wingetId}`;
          const needsGhAuth = dep.id === "github_cli"
            && dep.installed
            && snapshot.liveSignals?.githubSummary?.status === "needs_auth";
          const statusLabel = isInstalling
            ? "Instalando..."
            : dep.installed
              ? (needsGhAuth ? "Instalado · falta autenticar" : "Instalado")
              : "Não instalado";
          const statusCls = isInstalling
            ? "is-wait"
            : dep.installed
              ? (needsGhAuth ? "is-warn" : "is-ok")
              : (dep.required ? "is-missing" : "is-opt");
          const itemFeedback = depUi?.feedback && depUi.feedback.id === dep.id
            ? depUi.feedback
            : (!dep.installed && dep.lastErrorCode
              ? { id: dep.id, text: formatDependencyErrorMessage(dep.lastErrorCode), isError: true }
              : null);

          return `
            <div class="gh-dep-item ${statusCls}">
              <div class="gh-dep-item-top">
                <div class="gh-dep-item-name">
                  <strong>${escapeHubHtml(dep.name)}</strong>
                  <span class="gh-dep-role-pill">${dep.required ? "Obrigatório" : "Opcional"}</span>
                </div>
                <span class="gh-dep-status-pill ${statusCls}">${escapeHubHtml(statusLabel)}</span>
              </div>
              ${dep.reason ? `<p class="gh-dep-reason">${escapeHubHtml(dep.reason)}</p>` : ""}
              ${!dep.installed ? `
                <div class="gh-dep-cmd-row" title="Comando oficial Windows Package Manager">
                  <code class="gh-dep-cmd">${escapeHubHtml(wingetCmd)}</code>
                  <button type="button" class="gh-btn is-sm gh-dep-copy-btn" data-gh-dep-copy="${escapeHubHtml(wingetCmd)}" data-gh-dep-id="${escapeHubHtml(dep.id)}">Copiar</button>
                </div>
                <div class="gh-dep-actions">
                  <button type="button" class="gh-btn is-sm is-mint gh-dep-install-btn" data-gh-dep-install="${escapeHubHtml(dep.id)}" ${anyInstalling ? "disabled" : ""}>
                    ${isInstalling ? "Instalando via winget..." : "Instalar pelo Tokibi"}
                  </button>
                  <button type="button" class="gh-btn is-sm gh-dep-link-btn" data-gh-dep-open="${escapeHubHtml(dep.id)}" title="${escapeHubHtml(dep.downloadUrl)}">
                    Site oficial ↗
                  </button>
                </div>
              ` : `
                <div class="gh-dep-actions is-installed-bar">
                  <button type="button" class="gh-btn is-sm gh-dep-link-btn" data-gh-dep-open="${escapeHubHtml(dep.id)}" title="${escapeHubHtml(dep.downloadUrl)}">
                    Site oficial ↗
                  </button>
                </div>
              `}
              ${dep.postInstallNote ? `<p class="gh-dep-note">${escapeHubHtml(dep.postInstallNote)}</p>` : ""}
              ${itemFeedback ? `<p class="gh-dep-feedback ${itemFeedback.isError ? "is-err" : "is-ok"}">${escapeHubHtml(itemFeedback.text)}</p>` : ""}
            </div>
          `;
        }).join("")}
      </div>
    </div>
  `;
}

/** Vincula eventos de instalação, cópia, link oficial e reverificação sobre um container de dependências.
 * @param container Elemento DOM pai onde `renderWidgetDependenciesHtml` foi inserido (entrada).
 * @param callbacks Handlers executados para instalar via Rust, abrir link oficial ou copiar comando (entrada).
 */
export function bindWidgetDependenciesEvents(
  container: HTMLElement,
  callbacks: WidgetDependenciesCallbacks,
): void {
  container.querySelectorAll<HTMLButtonElement>("[data-gh-dep-install]").forEach((btn) =>
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const depId = btn.dataset.ghDepInstall || "";
      if (depId) callbacks.onInstall(depId);
    }),
  );

  container.querySelectorAll<HTMLButtonElement>("[data-gh-dep-open]").forEach((btn) =>
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const depId = btn.dataset.ghDepOpen || "";
      if (depId) callbacks.onOpenUrl(depId);
    }),
  );

  container.querySelectorAll<HTMLButtonElement>("[data-gh-dep-copy]").forEach((btn) =>
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const cmd = btn.dataset.ghDepCopy || "";
      const depId = btn.dataset.ghDepId || "";
      if (cmd) callbacks.onCopyCmd(cmd, depId);
    }),
  );

  container.querySelectorAll<HTMLButtonElement>("[data-gh-dep-reprobe]").forEach((btn) =>
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      callbacks.onReprobe?.();
    }),
  );
}
