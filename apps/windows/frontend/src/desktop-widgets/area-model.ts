import { defaultConfig, sanitizeConfig } from "./widget-config";
import { widgetById } from "./catalog";
import { BAR_READY_IDS } from "./model";

/** Lado de uma célula da grade da área de trabalho, em pixels. */
export const AREA_CELL = 116;
/** Espaço entre células vizinhas, em pixels. */
export const AREA_GAP = 14;
/** Margem entre a grade e a borda do monitor, em pixels. */
export const AREA_MARGIN = 24;
/** Faixa de baixo reservada para a barra de tarefas, em pixels. */
export const AREA_BOTTOM_RESERVE = 56;
/** Limite de widgets por monitor; o Core aplica o mesmo número. */
export const MAX_AREA_WIDGETS = 40;
/** Limite de monitores com layout salvo. */
export const MAX_AREA_MONITORS = 8;

/** Aparências do cartão, iguais para todos os widgets de um monitor. */
export const AREA_STYLES = [
  { id: "vidro", label: "Vidro" },
  { id: "escuro", label: "Escuro" },
  { id: "claro", label: "Claro" },
  { id: "colorido", label: "Colorido" },
] as const;

/** Identificador de uma aparência de cartão. */
export type AreaCardStyle = (typeof AREA_STYLES)[number]["id"];

/** Um widget colocado na grade: `col` e `row` contam células a partir do canto superior esquerdo. */
export interface AreaWidgetEntry {
  /** Identificador único deste cartão (o mesmo widget pode aparecer mais de uma vez). */
  uid: string;
  /** Id do catálogo. */
  id: string;
  col: number;
  row: number;
  /** Largura em células. */
  w: number;
  /** Altura em células. */
  h: number;
  /** Configuração do widget (JSON curto); só existe nos widgets configuráveis. */
  config?: string;
}

/** Layout de um monitor. */
export interface AreaLayout {
  style: AreaCardStyle;
  widgets: AreaWidgetEntry[];
}

/** Preferências da área de trabalho: se os widgets aparecem e o layout de cada monitor. */
export interface AreaPreferences {
  /** `true` mostra os widgets na área de trabalho de verdade (janela do Core). */
  visible: boolean;
  /** Layouts por identificador de monitor. */
  layouts: Record<string, AreaLayout>;
}

/** Quantidade de colunas e linhas que cabem em um monitor. */
export interface AreaGrid {
  cols: number;
  rows: number;
}

/**
 * Widgets que já têm desenho e dados reais para a área de trabalho: os da barra mais os que só existem na área
 * (Previsão e Condições). Os demais aparecem na Galeria como "Em breve".
 */
export const AREA_READY_IDS: ReadonlySet<string> = new Set([...BAR_READY_IDS, "wfore", "wcond", "world", "count", "note", "cal", "shortcut", "favs", "recent", "apps", "conv", "emoji", "pet", "shots", "shelf", "kbd", "picker", "clip", "nexttask", "counter", "tasks", "contrib", "dateag"]);

/** Preferências iniciais: nada na área e layout vazio no estilo Vidro. */
export function defaultAreaPreferences(): AreaPreferences {
  return { visible: false, layouts: {} };
}

/**
 * Calcula quantas células cabem em um monitor.
 * @param width Largura do monitor, em pixels.
 * @param height Altura do monitor, em pixels.
 */
export function gridFor(width: number, height: number): AreaGrid {
  const step = AREA_CELL + AREA_GAP;
  const usableWidth = width - AREA_MARGIN * 2 + AREA_GAP;
  const usableHeight = height - AREA_MARGIN - AREA_BOTTOM_RESERVE + AREA_GAP;
  return { cols: Math.max(1, Math.floor(usableWidth / step)), rows: Math.max(1, Math.floor(usableHeight / step)) };
}

/**
 * Converte "2x1" em largura e altura de células.
 * @param text Tamanho no formato do catálogo (`LxA`).
 * @returns Largura e altura entre 1 e 6, ou `undefined` se o texto não for um tamanho.
 */
export function parseCellSize(text: string): { w: number; h: number } | undefined {
  const match = /^([1-6])x([1-6])$/.exec(text);
  return match ? { w: Number(match[1]), h: Number(match[2]) } : undefined;
}

/**
 * Tamanhos que um widget aceita na área de trabalho, na ordem do catálogo (o primeiro é o padrão).
 * @param id Id do catálogo.
 */
export function areaSizesOf(id: string): Array<{ w: number; h: number }> {
  const sizes: Array<{ w: number; h: number }> = [];
  for (const text of widgetById(id)?.areaSizes ?? []) {
    const size = parseCellSize(text);
    if (size) sizes.push(size);
  }
  return sizes;
}

/** Medida, em pixels, de um cartão de `w` × `h` células. */
export function cardPixels(w: number, h: number): { width: number; height: number } {
  return { width: w * AREA_CELL + (w - 1) * AREA_GAP, height: h * AREA_CELL + (h - 1) * AREA_GAP };
}

/** Posição, em pixels, do canto superior esquerdo da célula (`col`, `row`). */
export function cellOrigin(col: number, row: number): { left: number; top: number } {
  return { left: AREA_MARGIN + col * (AREA_CELL + AREA_GAP), top: AREA_MARGIN + row * (AREA_CELL + AREA_GAP) };
}

/** Diz se dois cartões ocupam alguma célula em comum. */
export function overlaps(a: Pick<AreaWidgetEntry, "col" | "row" | "w" | "h">, b: Pick<AreaWidgetEntry, "col" | "row" | "w" | "h">): boolean {
  return a.col < b.col + b.w && b.col < a.col + a.w && a.row < b.row + b.h && b.row < a.row + a.h;
}

/** Diz se o cartão está inteiro dentro da grade `grid`. */
export function fitsGrid(entry: Pick<AreaWidgetEntry, "col" | "row" | "w" | "h">, grid: AreaGrid): boolean {
  return entry.col >= 0 && entry.row >= 0 && entry.col + entry.w <= grid.cols && entry.row + entry.h <= grid.rows;
}

/**
 * Procura o primeiro lugar livre (linha por linha, da esquerda para a direita) para um cartão `w` × `h`.
 * @param widgets Cartões já colocados.
 * @param grid Grade do monitor.
 * @param w Largura em células.
 * @param h Altura em células.
 * @param ignoreUid Cartão a ignorar (usado ao redimensionar um cartão que já está na grade).
 * @returns A célula inicial, ou `undefined` se não houver espaço.
 */
export function findFreeSpot(
  widgets: readonly AreaWidgetEntry[],
  grid: AreaGrid,
  w: number,
  h: number,
  ignoreUid = "",
): { col: number; row: number } | undefined {
  // Varre linha por linha; o primeiro encaixe sem colisão vence.
  for (let row = 0; row + h <= grid.rows; row += 1) {
    for (let col = 0; col + w <= grid.cols; col += 1) {
      const candidate = { col, row, w, h };
      if (!widgets.some((other) => other.uid !== ignoreUid && overlaps(candidate, other))) return { col, row };
    }
  }
  return undefined;
}

/**
 * Procura o lugar livre mais perto de onde o cartão foi solto.
 * @param widgets Cartões do monitor, inclusive o arrastado.
 * @param grid Grade do monitor.
 * @param entry Cartão arrastado; o lugar atual dele conta como livre.
 * @param col Coluna sob o cartão (pode ser fracionária e sair da grade).
 * @param row Linha sob o cartão (pode ser fracionária e sair da grade).
 */
export function nearestFreeSpot(
  widgets: readonly AreaWidgetEntry[],
  grid: AreaGrid,
  entry: AreaWidgetEntry,
  col: number,
  row: number,
): { col: number; row: number } {
  let best = { col: entry.col, row: entry.row };
  let distance = Number.POSITIVE_INFINITY;
  // Compara todas as células em que o cartão cabe; o lugar de origem sempre serve, então há sempre um destino.
  for (let r = 0; r + entry.h <= grid.rows; r += 1) {
    for (let c = 0; c + entry.w <= grid.cols; c += 1) {
      const away = (c - col) ** 2 + (r - row) ** 2;
      if (away >= distance) continue;
      const candidate = { col: c, row: r, w: entry.w, h: entry.h };
      if (widgets.some((other) => other.uid !== entry.uid && overlaps(candidate, other))) continue;
      best = { col: c, row: r };
      distance = away;
    }
  }
  return best;
}

/** Gera um identificador curto e único para um cartão novo. */
export function newAreaUid(): string {
  return `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** Diz se o texto é um identificador de cartão válido (letras minúsculas e dígitos, 1 a 24). */
function isUid(value: unknown): value is string {
  return typeof value === "string" && /^[a-z0-9]{1,24}$/.test(value);
}

/** Diz se o valor é um inteiro dentro do intervalo. */
function intIn(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

/**
 * Valida um layout salvo: descarta widgets desconhecidos, sem versão para a área, com medidas fora do
 * que o catálogo permite, repetidos (mesmo `uid`) ou que se sobrepõem a um cartão anterior.
 * @param value Conteúdo lido do armazenamento local, que pode estar corrompido.
 */
export function parseAreaLayout(value: unknown): AreaLayout {
  const empty: AreaLayout = { style: "vidro", widgets: [] };
  if (!value || typeof value !== "object" || Array.isArray(value)) return empty;
  const raw = value as Record<string, unknown>;
  const style = AREA_STYLES.find((entry) => entry.id === raw.style)?.id ?? "vidro";
  const widgets: AreaWidgetEntry[] = [];
  const seen = new Set<string>();
  const list = Array.isArray(raw.widgets) ? raw.widgets : [];
  // Cada item salvo é conferido uma vez; para ao atingir o limite de widgets do monitor.
  for (const item of list) {
    if (widgets.length >= MAX_AREA_WIDGETS) break;
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const candidate = item as Record<string, unknown>;
    if (!isUid(candidate.uid) || seen.has(candidate.uid) || typeof candidate.id !== "string") continue;
    if (!intIn(candidate.col, 0, 63) || !intIn(candidate.row, 0, 63) || !intIn(candidate.w, 1, 6) || !intIn(candidate.h, 1, 6)) continue;
    const allowed = areaSizesOf(candidate.id);
    if (!AREA_READY_IDS.has(candidate.id) || !allowed.some((size) => size.w === candidate.w && size.h === candidate.h)) continue;
    const entry: AreaWidgetEntry = { uid: candidate.uid, id: candidate.id, col: candidate.col, row: candidate.row, w: candidate.w, h: candidate.h };
    // A configuração só vale em widgets que a aceitam e é regravada já normalizada.
    const config = sanitizeConfig(candidate.id, candidate.config) ?? defaultConfig(candidate.id);
    if (config) entry.config = config;
    if (widgets.some((other) => overlaps(entry, other))) continue;
    seen.add(entry.uid);
    widgets.push(entry);
  }
  return { style, widgets };
}

/**
 * Valida as preferências da área de trabalho lidas do armazenamento local.
 * @param value Conteúdo salvo (qualquer coisa); valores inválidos viram o padrão.
 */
export function parseAreaPreferences(value: unknown): AreaPreferences {
  const result = defaultAreaPreferences();
  if (!value || typeof value !== "object" || Array.isArray(value)) return result;
  const raw = value as Record<string, unknown>;
  result.visible = raw.visible === true;
  if (raw.layouts && typeof raw.layouts === "object" && !Array.isArray(raw.layouts)) {
    // Mantém no máximo `MAX_AREA_MONITORS` monitores com identificador curto e legível.
    for (const [monitorId, layout] of Object.entries(raw.layouts as Record<string, unknown>)) {
      if (Object.keys(result.layouts).length >= MAX_AREA_MONITORS) break;
      if (monitorId.length === 0 || monitorId.length > 96 || monitorId === "__proto__") continue;
      result.layouts[monitorId] = parseAreaLayout(layout);
    }
  }
  return result;
}
