// A referência por fragmento precisa da URL do arquivo SVG emitido pelo Vite.
import materialIconsUrl from "../icons/material-icons.svg?url&no-inline";

/** Nomes exibidos para os símbolos Material oferecidos nas abas do Notch. */
export const NOTCH_PAGE_ICONS = {
  dashboard: "Painel",
  home: "Início",
  event: "Calendário",
  schedule: "Relógio",
  check: "Concluído",
  notes: "Notas",
  folder: "Pasta",
  "bar-chart": "Gráfico",
  "flash-on": "Raio",
  star: "Estrela",
  favorite: "Coração",
  notifications: "Notificações",
  "music-note": "Música",
  headset: "Fones",
  pets: "Pet",
  "sports-esports": "Jogos",
  "wb-sunny": "Sol",
  "desktop-windows": "Computador",
  memory: "Processador",
  code: "Código",
  terminal: "Terminal",
  collections: "Galeria",
  settings: "Ajustes",
} as const;

/** Identificador de um símbolo local que pode cruzar as janelas do Notch. */
export type NotchPageIcon = keyof typeof NOTCH_PAGE_ICONS;
export const DEFAULT_NOTCH_PAGE_ICON: NotchPageIcon = "dashboard";

/** Confere se a escolha aponta para um dos símbolos embalados.
 * @param value Identificador vindo do seletor, da configuração ou do Core.
 */
export function isNotchPageIcon(value: unknown): value is NotchPageIcon {
  return typeof value === "string" && Object.hasOwn(NOTCH_PAGE_ICONS, value);
}

/** Cria um desenho decorativo. O controle que o exibe fornece seu próprio nome acessível.
 * @param icon Identificador validado de um símbolo do sprite Material do app.
 */
export function createNotchPageIcon(icon: NotchPageIcon): SVGSVGElement {
  const namespace = "http://www.w3.org/2000/svg";
  const graphic = document.createElementNS(namespace, "svg");
  graphic.classList.add("material-icon");
  graphic.setAttribute("viewBox", "0 0 24 24");
  graphic.setAttribute("aria-hidden", "true");
  const symbol = document.createElementNS(namespace, "use");
  symbol.setAttribute("href", `${materialIconsUrl}#${icon}`);
  graphic.append(symbol);
  return graphic;
}
