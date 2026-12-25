import { BOARD_TYPES } from "./gadgets-board-editor.js";
import { WIDGET_CATALOG, widgetById, type WidgetDefinition } from "../desktop-widgets/catalog.js";
import { NOTCH_WIDGET_IDS, notchWidgetSourceType, type NotchWidgetId } from "../settings/notch-widgets.js";
import { GADGETS_ADDABLE_WIDGETS, type GadgetsCatalogItem } from "../state/gadgets-hub-catalog.js";

/** Lugares onde um widget pode aparecer, na ordem mostrada na aba Widgets. */
export const WIDGET_DESTINATIONS = [
  { id: "phone", label: "Celular", where: "no celular" },
  { id: "board", label: "Placa", where: "na placa" },
  { id: "notch", label: "Notch", where: "no Notch" },
  { id: "bar", label: "Barra de tarefas", where: "na barra de tarefas" },
  { id: "area", label: "Área de trabalho", where: "na área de trabalho" },
] as const;

/** Identificador de um destino. */
export type WidgetDestination = (typeof WIDGET_DESTINATIONS)[number]["id"];

/** Destinos desenhados pelo computador, que usam o catálogo da barra e da área. */
export type DesktopDestination = Extract<WidgetDestination, "bar" | "area">;

/** Ações dos destinos que não pertencem ao Painel, ligadas pela janela principal. */
export interface WidgetPlacementBridge {
  /**
   * Mostra em `host` a prévia, o tamanho e os ajustes de um widget da barra ou da área.
   * @param host Elemento da aba Widgets que recebe as opções.
   * @param id Id no catálogo do computador.
   * @param view Destino escolhido.
   */
  mountDesktop(host: HTMLElement, id: string, view: DesktopDestination): void;
  /** Desliga a prévia ao sair da aba ou trocar de destino. */
  releaseDesktop(): void;
  /** Quantas vezes o widget já está no destino. @param id Id no catálogo do computador. @param view Destino. */
  desktopCount(id: string, view: DesktopDestination): number;
  /**
   * Adiciona o widget com o tamanho e os ajustes padrão.
   * @param id Id no catálogo do computador.
   * @param view Destino.
   * @returns Vazio se adicionou; caso contrário, o motivo curto.
   */
  addDesktop(id: string, view: DesktopDestination): Promise<string>;
  /** Diz se o cartão está em um dos Notches. @param id Cartão do Notch. @param surface Notch de cima ou da barra. */
  notchHas(id: NotchWidgetId, surface: "top" | "bottom"): boolean;
  /** Coloca ou tira o cartão de um dos Notches. @param id Cartão. @param surface Notch. @param on `true` para colocar. */
  setNotch(id: NotchWidgetId, surface: "top" | "bottom", on: boolean): void;
  /** Abre a tela onde o destino é arrumado. @param destination Destino. */
  openDestination(destination: Exclude<WidgetDestination, "phone" | "board">): void;
}

/** Ponte sem efeito, usada enquanto a janela principal não ligou os destinos do computador. */
export const EMPTY_PLACEMENT_BRIDGE: WidgetPlacementBridge = {
  mountDesktop: () => {},
  releaseDesktop: () => {},
  desktopCount: () => 0,
  addDesktop: () => Promise.resolve("Indisponível"),
  notchHas: () => false,
  setNotch: () => {},
  openDestination: () => {},
};

/**
 * Widgets do computador que parecem com um cartão do Painel no `origin`, mas fazem outra coisa.
 * Eles ganham uma entrada própria em vez de ficarem escondidos dentro do cartão parecido.
 */
const SEPARATE: ReadonlySet<string> = new Set(["apps", "conv", "water"]);
/** Widgets do computador cujo cartão equivalente não é o do `origin`: a contagem conta tarefas, não toques. */
const PANEL_TYPE: Readonly<Record<string, string>> = { counter: "checklist" };
/** Categoria do Painel usada pelas entradas próprias; as demais ficam em Computador. */
const OWN_CATEGORY: Readonly<Record<string, string>> = { water: "Pessoal", conv: "Web & Dados" };
const OWN_PREFIX = "desktop:";

const panelTypes = new Set(GADGETS_ADDABLE_WIDGETS.map((item) => item.type));
const variantsByType = new Map<string, WidgetDefinition[]>();
const ownItems: GadgetsCatalogItem[] = [];
// Liga cada widget do computador ao cartão equivalente do Painel ou cria uma entrada só dele.
for (const widget of WIDGET_CATALOG) {
  const panelType = PANEL_TYPE[widget.id] ?? widget.origin;
  const own = SEPARATE.has(widget.id) || !panelTypes.has(panelType);
  const type = own ? OWN_PREFIX + widget.id : panelType;
  const list = variantsByType.get(type);
  if (list) list.push(widget);
  else variantsByType.set(type, [widget]);
  if (own) {
    ownItems.push({
      type, cat: OWN_CATEGORY[widget.id] ?? "Computador", name: widget.name, desc: widget.description,
      w: 0, h: 0, minW: 0, minH: 0, wave: "", status: "", source: "", espFit: "", options: [],
    });
  }
}

const notchByType = new Map<string, NotchWidgetId[]>();
// As quatro leituras do bloco de métrica pertencem ao mesmo cartão do Painel.
for (const id of NOTCH_WIDGET_IDS) {
  const type = notchWidgetSourceType(id);
  notchByType.set(type, [...(notchByType.get(type) ?? []), id]);
}

/** Todos os widgets do Tokibi em uma lista só: os cartões do Painel e os que só existem no computador. */
export const ALL_WIDGETS: readonly GadgetsCatalogItem[] = [...GADGETS_ADDABLE_WIDGETS, ...ownItems];
const itemsByType = new Map(ALL_WIDGETS.map((item) => [item.type, item]));

/** Procura uma entrada da lista única. @param type Tipo do Painel ou entrada própria do computador. */
export function widgetItem(type: string): GadgetsCatalogItem | undefined {
  return itemsByType.get(type);
}

/**
 * Widgets do computador que correspondem à entrada, para um destino.
 * @param type Entrada da lista única.
 * @param view Barra ou área de trabalho.
 */
export function desktopVariants(type: string, view: DesktopDestination): WidgetDefinition[] {
  return (variantsByType.get(type) ?? []).filter((widget) => (view === "bar" ? widget.barSizes : widget.areaSizes).length > 0);
}

/** Cartões do Notch que correspondem à entrada. @param type Entrada da lista única. */
export function notchVariants(type: string): readonly NotchWidgetId[] {
  return notchByType.get(type) ?? [];
}

/**
 * Diz se a entrada tem versão para o destino.
 * @param type Entrada da lista única.
 * @param destination Destino consultado.
 */
export function supportsDestination(type: string, destination: WidgetDestination): boolean {
  if (destination === "phone") return panelTypes.has(type);
  if (destination === "board") return BOARD_TYPES.includes(type);
  if (destination === "notch") return notchByType.has(type);
  return desktopVariants(type, destination).length > 0;
}

/** Nomes dos widgets do computador ligados à entrada, para a busca e a lista. @param type Entrada. @param view Destino, ou todos. */
export function desktopNames(type: string, view?: DesktopDestination): string[] {
  const widgets = view ? desktopVariants(type, view) : variantsByType.get(type) ?? [];
  return widgets.map((widget) => widget.name);
}

/**
 * Escolhe a versão do computador que fica aberta nas opções.
 * @param type Entrada da lista única.
 * @param view Destino.
 * @param wanted Última versão escolhida para essa entrada.
 */
export function pickDesktopVariant(type: string, view: DesktopDestination, wanted: string | undefined): WidgetDefinition | undefined {
  const variants = desktopVariants(type, view);
  return variants.find((widget) => widget.id === wanted) ?? variants[0] ?? (wanted ? widgetById(wanted) : undefined);
}
