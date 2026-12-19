/** Categoria de unidades do widget Conversor. */
export type ConverterCategory = "length" | "mass" | "volume" | "temperature" | "speed" | "currency";

/** Unidade com o fator que a leva à unidade-base da categoria (a temperatura é tratada à parte). */
interface UnitDef {
  id: string;
  label: string;
  /** Quantas unidades-base cabem em 1 desta unidade. */
  factor: number;
}

/** Categorias oferecidas, com nome e unidades; a primeira unidade de cada lista é a base. */
export const CONVERTER_CATEGORIES: Record<ConverterCategory, { label: string; units: readonly UnitDef[] }> = {
  length: {
    label: "Comprimento",
    units: [
      { id: "m", label: "m", factor: 1 },
      { id: "mm", label: "mm", factor: 0.001 },
      { id: "cm", label: "cm", factor: 0.01 },
      { id: "km", label: "km", factor: 1000 },
      { id: "in", label: "pol", factor: 0.0254 },
      { id: "ft", label: "pé", factor: 0.3048 },
      { id: "yd", label: "jarda", factor: 0.9144 },
      { id: "mi", label: "mi", factor: 1609.344 },
    ],
  },
  mass: {
    label: "Peso",
    units: [
      { id: "kg", label: "kg", factor: 1 },
      { id: "g", label: "g", factor: 0.001 },
      { id: "t", label: "t", factor: 1000 },
      { id: "oz", label: "oz", factor: 0.028349523125 },
      { id: "lb", label: "lb", factor: 0.45359237 },
    ],
  },
  volume: {
    label: "Volume",
    units: [
      { id: "l", label: "L", factor: 1 },
      { id: "ml", label: "mL", factor: 0.001 },
      { id: "floz", label: "fl oz", factor: 0.0295735295625 },
      { id: "cup", label: "xícara", factor: 0.2365882365 },
      { id: "gal", label: "galão", factor: 3.785411784 },
    ],
  },
  temperature: {
    label: "Temperatura",
    units: [
      { id: "c", label: "°C", factor: 1 },
      { id: "f", label: "°F", factor: 1 },
      { id: "k", label: "K", factor: 1 },
    ],
  },
  currency: {
    label: "Moedas",
    // O fator não é usado: as cotações do dia chegam do Core e entram em `setCurrencyRates`.
    units: [
      { id: "USD", label: "US$", factor: 1 },
      { id: "BRL", label: "R$", factor: 1 },
      { id: "EUR", label: "€", factor: 1 },
      { id: "GBP", label: "£", factor: 1 },
      { id: "JPY", label: "¥", factor: 1 },
      { id: "CAD", label: "C$", factor: 1 },
      { id: "AUD", label: "A$", factor: 1 },
      { id: "CHF", label: "CHF", factor: 1 },
      { id: "CNY", label: "CN¥", factor: 1 },
      { id: "MXN", label: "MX$", factor: 1 },
    ],
  },
  speed: {
    label: "Velocidade",
    units: [
      { id: "ms", label: "m/s", factor: 1 },
      { id: "kmh", label: "km/h", factor: 1 / 3.6 },
      { id: "mph", label: "mph", factor: 0.44704 },
      { id: "kn", label: "nó", factor: 0.514444 },
    ],
  },
};

/** Cotações do dia: unidades de cada moeda que valem 1 euro (o euro vale 1), e o dia a que se referem. */
export interface CurrencyRates {
  date: string;
  rates: Record<string, number>;
}

/** Cotações em uso; `null` até a primeira resposta do Core. */
let currentRates: CurrencyRates | null = null;

/**
 * Guarda as cotações do dia para as conversões de moeda.
 * @param next Cotações validadas, ou `null` para esquecê-las.
 */
export function setCurrencyRates(next: CurrencyRates | null): void {
  currentRates = next;
}

/** Cotações atuais, ou `null` se ainda não chegaram. */
export function getCurrencyRates(): CurrencyRates | null {
  return currentRates;
}

/**
 * Valida a resposta do Core com as cotações, aceitando só moedas conhecidas e valores positivos.
 * @param raw Resposta crua de `widget_currency_rates`.
 * @returns Cotações com o euro incluído, ou `null` se nada servir.
 */
export function parseCurrencyRates(raw: unknown): CurrencyRates | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  if (typeof value.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value.date)) return null;
  if (!value.rates || typeof value.rates !== "object") return null;
  const table = value.rates as Record<string, unknown>;
  const rates: Record<string, number> = { EUR: 1 };
  // Só entram as moedas oferecidas pelo widget, com valor finito e positivo.
  for (const unit of CONVERTER_CATEGORIES.currency.units) {
    const rate = table[unit.id];
    if (unit.id !== "EUR" && typeof rate === "number" && Number.isFinite(rate) && rate > 0) rates[unit.id] = rate;
  }
  return Object.keys(rates).length > 1 ? { date: value.date, rates } : null;
}

/** Valores que o clique percorre, em ordem; a mesma lista vale no formulário. */
export const CONVERTER_VALUES: readonly number[] = [1, 5, 10, 50, 100, 500, 1000];

/** Configuração do Conversor: categoria, par de unidades e valor inicial. */
export interface ConverterConfig {
  category: ConverterCategory;
  from: string;
  to: string;
  value: number;
}

/** Par inicial: quilômetros para milhas. */
const DEFAULT_CONFIG: ConverterConfig = { category: "length", from: "km", to: "mi", value: 10 };

/**
 * Lê a configuração do Conversor, trocando por valores válidos o que vier errado.
 * @param raw Objeto já lido do JSON salvo.
 */
export function parseConverterConfig(raw: Record<string, unknown>): ConverterConfig {
  const category = typeof raw.category === "string" && raw.category in CONVERTER_CATEGORIES ? (raw.category as ConverterCategory) : DEFAULT_CONFIG.category;
  const units = CONVERTER_CATEGORIES[category].units;
  const known = (id: unknown): id is string => typeof id === "string" && units.some((unit) => unit.id === id);
  const sameCategory = category === DEFAULT_CONFIG.category;
  const from = known(raw.from) ? raw.from : sameCategory ? DEFAULT_CONFIG.from : units[0].id;
  let to = known(raw.to) ? raw.to : sameCategory ? DEFAULT_CONFIG.to : units[1].id;
  // Converter uma unidade nela mesma não serve: escolhe outra.
  if (to === from) to = (units.find((unit) => unit.id !== from) ?? units[0]).id;
  const value = typeof raw.value === "number" && CONVERTER_VALUES.includes(raw.value) ? raw.value : DEFAULT_CONFIG.value;
  return { category, from, to, value };
}

/**
 * Converte `value` entre duas unidades da mesma categoria.
 * @param category Categoria das unidades.
 * @param from Unidade de origem (id).
 * @param to Unidade de destino (id).
 * @param value Quantidade na unidade de origem.
 * @returns Quantidade na unidade de destino, ou `NaN` se alguma unidade não existir.
 */
export function convert(category: ConverterCategory, from: string, to: string, value: number): number {
  if (category === "temperature") {
    // Passa sempre por Celsius, porque as escalas têm zeros diferentes.
    const celsius = from === "f" ? ((value - 32) * 5) / 9 : from === "k" ? value - 273.15 : value;
    return to === "f" ? (celsius * 9) / 5 + 32 : to === "k" ? celsius + 273.15 : celsius;
  }
  if (category === "currency") {
    // As cotações são "unidades por euro": passa pelo euro para ir de uma moeda à outra.
    const a = currentRates?.rates[from];
    const b = currentRates?.rates[to];
    return a && b ? (value / a) * b : Number.NaN;
  }
  const units = CONVERTER_CATEGORIES[category].units;
  const source = units.find((unit) => unit.id === from);
  const target = units.find((unit) => unit.id === to);
  return source && target ? (value * source.factor) / target.factor : Number.NaN;
}

/**
 * Nome curto de uma unidade para mostrar na tela.
 * @param category Categoria da unidade.
 * @param id Identificador da unidade.
 */
export function unitLabel(category: ConverterCategory, id: string): string {
  return CONVERTER_CATEGORIES[category].units.find((unit) => unit.id === id)?.label ?? id;
}

/** Formata números em pt-BR com menos casas quanto maior o número. */
export function formatAmount(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const size = Math.abs(value);
  const digits = size >= 1000 ? 0 : size >= 100 ? 1 : size >= 1 ? 2 : 4;
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: digits }).format(value);
}

/**
 * Próximo valor da lista de cliques.
 * @param current Valor atual.
 * @returns O seguinte, voltando ao primeiro depois do último.
 */
export function nextValue(current: number): number {
  const at = CONVERTER_VALUES.indexOf(current);
  return CONVERTER_VALUES[(at + 1) % CONVERTER_VALUES.length];
}
