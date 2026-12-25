import { clampGridRect, findFreeGridSlot, hasWidgetCollision, type GridRect } from "../state/gadgets-hub";
import { DEFAULT_NOTCH_PAGE_ICON, isNotchPageIcon, type NotchPageIcon } from "./notch-page-icons";
import { parseNotchCardOptions, type NotchCardOptions } from "./notch-card-options";
import { isNotchWidget, type NotchWidgetId } from "./notch-widgets";

export const MAX_NOTCH_PAGES = 12;
export const MAX_NOTCH_PAGE_WIDGETS = 24;
export const NOTCH_PAGE_TITLE_LENGTH = 40;
export type NotchPageId = `page-${number}`;

/** Instância de um cartão do catálogo. Vários cartões podem apontar para o mesmo tipo. */
export interface NotchPageWidget extends GridRect {
  id: string;
  widget: NotchWidgetId;
  /** Só o que a pessoa mudou neste cartão. */
  options?: NotchCardOptions;
}

/** Aba personalizada com título, símbolo local e coordenadas na mesma grade 12×6 do Painel. */
export interface NotchPage {
  id: NotchPageId;
  title: string;
  icon: NotchPageIcon;
  widgets: NotchPageWidget[];
}

/** Largura e altura preferidas e mínimas, em células, no recorte dos Notches. */
const WIDGET_SIZES: Record<NotchWidgetId, readonly [number, number, number, number]> = {
  clock: [4, 2, 3, 2],
  analog: [4, 2, 4, 2],
  worldclock: [4, 3, 4, 3],
  calendar: [6, 4, 4, 4],
  progress: [4, 2, 4, 2],
  weather: [4, 3, 4, 3],
  forecast: [6, 3, 4, 3],
  sun: [4, 3, 4, 3],
  media: [6, 3, 4, 3],
  "stat-cpu": [4, 2, 3, 2],
  "stat-gpu": [4, 2, 3, 2],
  "stat-ram": [4, 2, 3, 2],
  "stat-network": [4, 2, 4, 2],
};

/** Confere se o identificador pertence aos espaços reservados para abas personalizadas.
 * @param value Identificador recebido da configuração.
 */
export function isNotchPageId(value: unknown): value is NotchPageId {
  return typeof value === "string" && /^page-(?:[1-9]|1[0-2])$/.test(value);
}

/** Limita o título exibido no menu, retirando caracteres de controle.
 * @param value Texto digitado ou recebido da configuração do Notch.
 */
export function notchPageTitle(value: string): string {
  return [...value.replace(/[\u0000-\u001f\u007f]/g, "").trim()].slice(0, NOTCH_PAGE_TITLE_LENGTH).join("");
}

/** Garante um tamanho legível e uma posição dentro da grade compartilhada.
 * @param widget Tipo de cartão que define o tamanho mínimo.
 * @param rect Posição e dimensões em células solicitadas no editor.
 */
export function clampNotchWidget(widget: NotchWidgetId, rect: GridRect): GridRect {
  const [, , minW, minH] = WIDGET_SIZES[widget];
  return clampGridRect(rect, minW, minH);
}

/** Procura espaço na grade 12×6 para uma nova instância de widget.
 * @param page Composição que receberá o cartão.
 * @param widget Tipo selecionado no catálogo.
 */
export function findNotchWidgetSlot(page: NotchPage, widget: NotchWidgetId): GridRect | null {
  return findFreeGridSlot(page, ...WIDGET_SIZES[widget]);
}

/** Valida abas e instâncias, aplica o ícone padrão a escolhas ausentes ou inválidas e descarta posições superpostas.
 * @param raw Lista lida do armazenamento local ou recebida pela janela nativa.
 */
export function parseNotchPages(raw: unknown): NotchPage[] {
  if (!Array.isArray(raw)) return [];
  const pages: NotchPage[] = [];
  // Só aceita espaços de aba conhecidos e limita o volume encaminhado a cada janela.
  for (const entry of raw.slice(0, MAX_NOTCH_PAGES)) {
    if (!entry || !isNotchPageId(entry.id) || pages.some(({ id }) => id === entry.id) || typeof entry.title !== "string") continue;
    const page: NotchPage = {
      id: entry.id,
      title: notchPageTitle(entry.title) || "Nova aba",
      icon: isNotchPageIcon(entry.icon) ? entry.icon : DEFAULT_NOTCH_PAGE_ICON,
      widgets: [],
    };
    const placements = Array.isArray(entry.widgets) ? entry.widgets.slice(0, MAX_NOTCH_PAGE_WIDGETS) : [];
    // Garante identificadores únicos, coordenadas inteiras e ausência de colisões por aba.
    for (const placement of placements) {
      if (!placement || !isNotchWidget(placement.widget) || typeof placement.id !== "string" ||
          !/^card-(?:[1-9]|1[0-9]|2[0-4])$/.test(placement.id) || page.widgets.some(({ id }) => id === placement.id)) continue;
      const { col, row, w, h } = placement;
      if (![col, row, w, h].every(Number.isSafeInteger)) continue;
      const rect = clampNotchWidget(placement.widget, { col, row, w, h });
      if (rect.col !== col || rect.row !== row || rect.w !== w || rect.h !== h || hasWidgetCollision(page, rect)) continue;
      const options = parseNotchCardOptions(placement.widget, placement.options);
      page.widgets.push({ id: placement.id, widget: placement.widget, ...rect, ...(Object.keys(options).length ? { options } : {}) });
    }
    pages.push(page);
  }
  return pages;
}
