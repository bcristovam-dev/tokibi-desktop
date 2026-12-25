/** Opções próprias de cada cartão dos Notches: o que cada um oferece, os padrões e a leitura do que foi guardado. */
import { WORLD_ZONES } from "../desktop-widgets/widget-config";
import { allZones, zoneOffset } from "../state/time-zones";
import { NOTCH_WIDGET_IDS, type NotchWidgetId } from "./notch-widgets";

/** Valor de uma opção. O Core só aceita estes três formatos, com limites de tamanho. */
export type NotchCardValue = boolean | string | string[];
/** Opções de um cartão. Guardadas, trazem só o que difere do padrão. */
export type NotchCardOptions = Record<string, NotchCardValue>;
/** Opções dos cartões da aba Widgets, onde cada cartão aparece uma vez. */
export type NotchCardOptionsMap = Partial<Record<NotchWidgetId, NotchCardOptions>>;

/** Um controle do formulário. `value` é o padrão. */
export type NotchCardField =
  | { kind: "toggle"; key: string; label: string; value: boolean }
  | { kind: "choice"; key: string; label: string; value: string; choices: ReadonlyArray<readonly [string, string]> }
  | { kind: "zone"; key: string; label: string; value: string }
  | { kind: "zones"; key: string; label: string; value: string[]; max: number }
  | { kind: "city" };

/** Cidade do clima dentro das opções: a atual, a situação da busca e os pedidos do formulário. */
export interface NotchCardCity {
  place(): string;
  cities(): object;
  ask(request: { action: "search"; name: string } | { action: "select"; index: number } | { action: "locate" }): void;
  /** Avisa quando a cidade ou a busca muda. Só o último formulário aberto recebe. */
  follow(listener: () => void): void;
}

/** Dados que o formulário compartilhado recebe. */
export interface NotchCardFormSetup {
  fields: readonly NotchCardField[];
  zones: ReadonlyArray<readonly [string, string]>;
  options: NotchCardOptions;
  onChange(options: NotchCardOptions): void;
  weather?: NotchCardCity;
}

declare global {
  /** Formulário montado por `notch-card-form.js`, o mesmo do iframe isolado. */
  var tokibiNotchCards: { form(setup: NotchCardFormSetup): HTMLElement };
}

/** Quantidade máxima de cidades no cartão Relógio mundial. */
export const MAX_NOTCH_ZONES = 5;

/** Opção de ligar e desligar. @param key Nome guardado. @param label Texto. @param value Padrão. */
const toggle = (key: string, label: string, value = true): NotchCardField => ({ kind: "toggle", key, label, value });
/** Escolha entre poucas opções. @param key Nome guardado. @param label Texto. @param value Padrão. @param choices Valores e textos. */
const choice = (key: string, label: string, value: string, choices: ReadonlyArray<readonly [string, string]>): NotchCardField =>
  ({ kind: "choice", key, label, value, choices });

const SPANS = [["day", "Dia"], ["week", "Semana"], ["month", "Mês"], ["year", "Ano"]] as const;
const CITY: NotchCardField = { kind: "city" };
const ZONE: NotchCardField = { kind: "zone", key: "zone", label: "Mostrar a hora de", value: "" };
const CHART = toggle("chart", "Gráfico");

/** O que cada cartão oferece. Os padrões repetem o desenho que o Notch já tinha. */
export const NOTCH_CARD_FIELDS: Readonly<Record<NotchWidgetId, readonly NotchCardField[]>> = {
  clock: [toggle("seconds", "Segundos"), toggle("date", "Data"), ZONE],
  analog: [toggle("seconds", "Ponteiro dos segundos"), toggle("digits", "Hora em números"), toggle("date", "Data"), ZONE],
  worldclock: [{
    kind: "zones", key: "zones", label: "Cidades", max: MAX_NOTCH_ZONES,
    value: ["Europe/Tallinn", "Europe/Istanbul", "Europe/London", "America/New_York", "Asia/Tokyo"],
  }],
  calendar: [toggle("monday", "Começar a semana na segunda", false)],
  progress: [choice("ring", "No anel", "day", SPANS), choice("bar", "Na barra", "month", SPANS)],
  weather: [CITY, choice("extra", "Mostrar também", "humidity", [
    ["humidity", "Umidade"], ["range", "Máxima e mínima"], ["feels", "Sensação"], ["wind", "Vento"], ["rain", "Chance de chuva"],
  ])],
  forecast: [CITY, choice("view", "Mostrar", "days", [["days", "Próximos dias"], ["hours", "Próximas horas"]]),
    choice("count", "Quantos", "4", [["3", "3"], ["4", "4"], ["5", "5"]])],
  sun: [CITY, toggle("moon", "Fase da lua")],
  media: [toggle("cover", "Capa do álbum"), toggle("time", "Tempo da música"), toggle("source", "Nome do aplicativo")],
  "stat-cpu": [CHART],
  "stat-gpu": [CHART],
  "stat-ram": [choice("unit", "Medir em", "gib", [["gib", "GiB"], ["percent", "Porcentagem"]]), CHART],
  "stat-network": [choice("unit", "Medir em", "kib", [["kib", "KiB/s"], ["mib", "MiB/s"], ["mbit", "Mb/s"]]), CHART],
};

const knownZones = new Map<string, boolean>();

/** Confere se o texto é um fuso que este Windows conhece. @param value Texto recebido. */
function isZone(value: unknown): value is string {
  if (typeof value !== "string" || !/^[A-Za-z0-9_+/-]{1,48}$/.test(value)) return false;
  let known = knownZones.get(value);
  if (known === undefined) {
    known = zoneOffset(value, new Date()) !== null;
    knownZones.set(value, known);
  }
  return known;
}

/**
 * Lê o valor de um campo. Fora do que o campo aceita, devolve `undefined` e vale o padrão.
 * @param field Campo do catálogo.
 * @param raw Valor guardado ou recebido.
 */
function readValue(field: Exclude<NotchCardField, { kind: "city" }>, raw: unknown): NotchCardValue | undefined {
  if (field.kind === "toggle") return typeof raw === "boolean" ? raw : undefined;
  if (field.kind === "choice") return field.choices.find(([value]) => value === raw)?.[0];
  if (field.kind === "zone") return raw === "" || isZone(raw) ? raw : undefined;
  const zones = Array.isArray(raw) ? [...new Set(raw.slice(0, field.max).filter(isZone))] : [];
  return zones.length ? zones : undefined;
}

/**
 * Valida as opções de um cartão e guarda só o que difere do padrão.
 * @param widget Cartão.
 * @param raw Valor do armazenamento, do Core ou do iframe.
 */
export function parseNotchCardOptions(widget: NotchWidgetId, raw: unknown): NotchCardOptions {
  const source = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const saved: NotchCardOptions = {};
  for (const field of NOTCH_CARD_FIELDS[widget]) {
    if (field.kind === "city") continue;
    const value = readValue(field, source[field.key]);
    if (value !== undefined && JSON.stringify(value) !== JSON.stringify(field.value)) saved[field.key] = value;
  }
  return saved;
}

/**
 * Junta o que foi guardado aos padrões, na ordem do catálogo.
 * @param widget Cartão.
 * @param saved Opções guardadas.
 */
export function resolveNotchCardOptions(widget: NotchWidgetId, saved: unknown): NotchCardOptions {
  const own = parseNotchCardOptions(widget, saved);
  const options: NotchCardOptions = {};
  for (const field of NOTCH_CARD_FIELDS[widget]) if (field.kind !== "city") options[field.key] = own[field.key] ?? field.value;
  return options;
}

/** Lê as opções da aba Widgets e descarta cartões desconhecidos ou no padrão. @param raw Mapa guardado ou recebido. */
export function parseNotchCardOptionsMap(raw: unknown): NotchCardOptionsMap {
  const source = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const map: NotchCardOptionsMap = {};
  for (const widget of NOTCH_WIDGET_IDS) {
    const options = parseNotchCardOptions(widget, source[widget]);
    if (Object.keys(options).length) map[widget] = options;
  }
  return map;
}

let zoneList: ReadonlyArray<readonly [string, string]> | undefined;

/** Cidades da busca: primeiro as mais usadas, com o nome em português, depois todos os fusos do Windows. */
export function notchZoneChoices(): ReadonlyArray<readonly [string, string]> {
  if (!zoneList) {
    const main = WORLD_ZONES.map(({ tz, name }) => [tz, name] as const);
    const used = new Set(main.map(([tz]) => tz));
    const others = allZones().filter((tz) => tz.includes("/") && !tz.startsWith("Etc/") && !used.has(tz))
      .map((tz) => [tz, tz.slice(tz.lastIndexOf("/") + 1).replaceAll("_", " ")] as const);
    zoneList = [...main, ...others];
  }
  return zoneList;
}
