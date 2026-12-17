import { isNotchPageId, MAX_NOTCH_PAGES, parseNotchPages, type NotchPage, type NotchPageId } from "./notch-pages";

/** Abas integradas disponíveis no Top Notch e no Taskbar Notch. */
export const NOTCH_MODULES = {
  music: "Música",
  calendar: "Calendário",
  developer: "Desenvolvedor",
  skills: "Skills",
  ritual: "Ritual Diário",
  focus: "Foco + Pomodoro",
  routines: "Rotinas",
  widgets: "Widgets",
} as const;

export type NotchModuleId = keyof typeof NOTCH_MODULES;
export type NotchTabId = NotchModuleId | NotchPageId;
const DEFAULT_ORDER = Object.keys(NOTCH_MODULES) as NotchModuleId[];

/** A ordem inclui abas ocultas para que voltem à mesma posição quando reativadas. */
export interface NotchTabProfile {
  order: NotchTabId[];
  hidden: NotchTabId[];
  initialModule: NotchTabId;
  pages: NotchPage[];
}

/** Confere um identificador de aba lido da configuração ou recebido do Core. */
export function isNotchModule(value: unknown): value is NotchModuleId {
  return typeof value === "string" && Object.hasOwn(NOTCH_MODULES, value);
}

/** Confere um módulo integrado ou uma página que pertence à composição atual.
 * @param value Identificador recebido do editor ou da janela nativa.
 * @param pages Composição validada da superfície.
 */
export function isKnownNotchTab(value: unknown, pages: readonly NotchPage[]): value is NotchTabId {
  return isNotchModule(value) || isNotchPageId(value) && pages.some(({ id }) => id === value);
}

/** Deduplica os identificadores e descarta páginas que já foram removidas.
 * @param raw Lista recebida da configuração.
 * @param pages Páginas existentes da superfície.
 */
function readTabList(raw: unknown, pages: readonly NotchPage[]): NotchTabId[] {
  return Array.isArray(raw)
    ? [...new Set(raw.slice(0, DEFAULT_ORDER.length + MAX_NOTCH_PAGES).filter((id): id is NotchTabId => isKnownNotchTab(id, pages)))]
    : [];
}

/** Normaliza o perfil persistido e migra a aba inicial compartilhada.
 * @param raw Perfil específico da superfície, possivelmente ausente em saves antigos.
 * @param legacyInitial Aba inicial anterior, usada ao migrar.
 * @param hasWidgets Indica se a aba Widgets tem ao menos um cartão nesta superfície.
 */
export function parseNotchTabProfile(raw?: unknown, legacyInitial?: unknown, hasWidgets = false): NotchTabProfile {
  const value = raw && typeof raw === "object" ? raw as Partial<Record<keyof NotchTabProfile, unknown>> : {};
  const pages = parseNotchPages(value.pages);
  const order = [...new Set([...readTabList(value.order, pages), ...DEFAULT_ORDER, ...pages.map(({ id }) => id)])];
  const initial = isKnownNotchTab(value.initialModule, pages) ? value.initialModule : isNotchModule(legacyInitial) ? legacyInitial : "music";
  const hidden = [...new Set([...readTabList(value.hidden, pages), ...(hasWidgets ? [] : ["widgets" as const])])];
  const visible = order.filter((id) => !hidden.includes(id));
  if (!visible.length) {
    const fallback = initial === "widgets" && !hasWidgets ? "music" : initial;
    return { order, hidden: hidden.filter((id) => id !== fallback), initialModule: fallback, pages };
  }
  return { order, hidden, initialModule: visible.includes(initial) ? initial : visible[0], pages };
}

/** Devolve as abas visíveis na ordem do perfil da superfície. */
export function visibleNotchTabs(profile: NotchTabProfile): NotchTabId[] {
  return profile.order.filter((id) => !profile.hidden.includes(id));
}

/** Lê a seleção que uma janela recebeu do Core, com fallback para mensagens antigas.
 * @param raw Lista de abas recebida no evento da janela nativa.
 * @param hasWidgets Indica se há cartões instalados para a aba Widgets.
 * @param pages Composição personalizada recebida do Core.
 */
export function parseVisibleNotchTabs(raw: unknown, hasWidgets = false, pages: readonly NotchPage[] = []): NotchTabId[] {
  const tabs = readTabList(raw, pages).filter((id) => id !== "widgets" || hasWidgets);
  return tabs.length ? tabs : DEFAULT_ORDER.filter((id) => id !== "widgets");
}

/** Converte o nome de Desenvolvedor para o identificador histórico do documento isolado. */
export function notchPanelId(module: NotchTabId): string {
  return module === "developer" ? "dev" : module;
}
