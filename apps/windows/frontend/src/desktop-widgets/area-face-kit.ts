import { setWeatherIconKind } from "../components/weather-icon";
import type { WeatherPoint } from "./bar-feeds";
import { plain, weekdayShort } from "./bar-widgets";

/**
 * Peças comuns dos desenhos dos cartões da área de trabalho (igual ao Catálogo aprovado no mockup):
 * criação de elementos, ícones, anéis, barras e botões. O texto vindo do usuário entra sempre por `textContent`.
 */

/** O que pode entrar dentro de um elemento: nós, texto ou nada. */
export type Child = Node | string | false | null | undefined;

/** Atributos aceitos por `h`: classe, estilo inline e dica. */
export interface Props {
  c?: string;
  s?: string;
  title?: string;
}

/**
 * Cria um elemento com classe, estilo e filhos.
 * @param tag Nome da tag.
 * @param props Classe (`c`), estilo (`s`) e dica (`title`).
 * @param children Filhos; texto vira nó de texto, `false`/`null`/`undefined` são ignorados.
 */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props | string, ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  const p: Props = typeof props === "string" ? { c: props } : props ?? {};
  if (p.c) node.className = p.c;
  if (p.s) node.style.cssText = p.s;
  if (p.title) node.title = p.title;
  for (const child of children) if (child !== false && child !== null && child !== undefined) node.append(child);
  return node;
}

/**
 * Ícone de clima do app (o mesmo da barra), com tamanho fixo.
 * @param kind Condição do clima.
 * @param size Lado, em pixels.
 */
export function weatherIcon(kind: WeatherPoint["kind"], size: number): HTMLElement {
  const icon = h("span", { c: "tokibi-weather-icon f-wx", s: `width:${size}px;height:${size}px` });
  setWeatherIconKind(icon, kind);
  return icon;
}

/** Temperatura inteira com o grau, ou `--°` sem dado. @param value Graus. */
export function degrees(value: number | null | undefined): string {
  return value === null || value === undefined ? "--°" : `${Math.round(value)}°`;
}

/** Hora cheia (`HH`) de um ponto da previsão, que pode vir como `HH:MM` ou `AAAA-MM-DDTHH:MM`. @param time Texto do ponto. */
export function hourOf(time: string): string {
  return time.length >= 16 ? time.slice(11, 13) : time.slice(0, 2);
}

/** Dia da semana abreviado, com a inicial maiúscula ("Sáb"). @param date Dia. */
export function weekdayName(date: Date): string {
  const name = plain(weekdayShort.format(date));
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** Mensagem no lugar do desenho quando faltam dados. @param text Texto para o usuário. */
export function emptyNote(text: string): HTMLElement {
  return h("p", "f-empty", text);
}


/** Traços dos ícones (os mesmos do mockup), em uma grade de 24 × 24. */
const ICONS = {
  terminal: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.6"/><path d="m7.6 9.4 3 2.6-3 2.6M12.8 15h3.8"/>',
  folder: '<path d="M3.5 7.2a2 2 0 0 1 2-2h4l2 2.2h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" fill="currentColor" fill-opacity=".22"/>',
  file: '<path d="M7 3.5h7l4 4V19a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 19V5a1.5 1.5 0 0 1 1-1.5zM14 3.5V8h4"/>',
  tray: '<path d="M4 13.5 6.2 6.5h11.6L20 13.5v4a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5zM4 13.5h4.5l1 2h5l1-2H20"/>',
  plus: '<path d="M12 5.5v13M5.5 12h13"/>',
  play: '<path d="M7.5 5.5v13l11-6.5z" fill="currentColor" stroke="none"/>',
  pause: '<rect x="6.5" y="5.5" width="3.8" height="13" rx="1" fill="currentColor" stroke="none"/><rect x="13.7" y="5.5" width="3.8" height="13" rx="1" fill="currentColor" stroke="none"/>',
  flag: '<path d="M6 20.5V4M6 5h11l-2 3.5 2 3.5H6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  next: '<path d="M6 6v12l9-6z" fill="currentColor" stroke="none"/><path d="M17.5 6v12"/>',
  prev: '<path d="M18 6v12L9 12z" fill="currentColor" stroke="none"/><path d="M6.5 6v12"/>',
  calendar: '<rect x="4" y="5.5" width="16" height="14.5" rx="2.4"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
  check: '<path d="m5 12.5 4.2 4.2L19 7"/>',
  spark: '<path d="M12 3.5 13.8 9l5.7 1.8-5.7 1.8L12 18.2l-1.8-5.6L4.5 10.8 10.2 9z" fill="currentColor" fill-opacity=".25"/>',
  pr: '<circle cx="6.5" cy="6" r="2"/><circle cx="6.5" cy="18" r="2"/><circle cx="17.5" cy="18" r="2"/><path d="M6.5 8v8M17.5 16V10a3 3 0 0 0-3-3H12m2-2.5L11.5 7 14 9.5"/>',
  eye: '<path d="M2.8 12S6 6.5 12 6.5 21.2 12 21.2 12 18 17.5 12 17.5 2.8 12 2.8 12z"/><circle cx="12" cy="12" r="2.6"/>',
  picker: '<path d="m14.5 5.5 4 4M16 4l4 4-2 2-4-4zM13.5 7.5 5 16v3h3l8.5-8.5"/>',
  shot: '<path d="M4 8V6.5A2.5 2.5 0 0 1 6.5 4H8M16 4h1.5A2.5 2.5 0 0 1 20 6.5V8M20 16v1.5a2.5 2.5 0 0 1-2.5 2.5H16M8 20H6.5A2.5 2.5 0 0 1 4 17.5V16"/><circle cx="12" cy="12" r="3"/>',
  drop: '<path d="M12 3.8c3.6 4 5.8 6.9 5.8 9.6a5.8 5.8 0 0 1-11.6 0C6.2 10.7 8.4 7.8 12 3.8z"/>',
  swap: '<path d="M5 8.5h13l-3-3M19 15.5H6l3 3"/>',
  lock: '<rect x="5.5" y="10.5" width="13" height="9" rx="2.2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
  clipboard: '<rect x="5" y="5" width="14" height="15.5" rx="2.4"/><rect x="8.8" y="3" width="6.4" height="4" rx="1.4" fill="currentColor" fill-opacity=".25"/><path d="M8.5 11.5h7M8.5 15h4.6"/>',
  clock: '<circle cx="12" cy="12" r="8.2"/><path d="M12 7.5V12l3 2"/>',
  bolt: '<path d="M13.2 3 6 13.4h5L9.8 21 18 10.2h-5.4z" fill="currentColor" stroke="none"/>',
  music: '<path d="M9 17.5V6.2l10-2.2v11.2"/><circle cx="6.6" cy="17.5" r="2.4" fill="currentColor"/><circle cx="16.6" cy="15.2" r="2.4" fill="currentColor"/>',
  disk: '<rect x="3.5" y="13" width="17" height="6.5" rx="2"/><path d="M4 14 6.6 6.4A1.8 1.8 0 0 1 8.3 5.2h7.4a1.8 1.8 0 0 1 1.7 1.2L20 14M16.6 16.3h.5"/>',
  battery: '<rect x="3" y="8" width="16" height="9" rx="2.2"/><path d="M21 11v3"/><rect x="5" y="10" width="9" height="5" rx="1" fill="currentColor" stroke="none"/>',
} as const;

/** Nome de um ícone do kit. */
export type IconName = keyof typeof ICONS;

/**
 * Ícone em SVG, na cor do texto ao redor.
 * @param name Nome do ícone.
 * @param size Lado, em pixels.
 */
export function icon(name: IconName, size: number): SVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("class", "f-ic");
  svg.setAttribute("aria-hidden", "true");
  // Os traços vêm da tabela fixa acima, nunca de texto do usuário.
  svg.innerHTML = ICONS[name];
  return svg;
}

/**
 * Cor do texto que tem contraste com um fundo `#rrggbb`.
 * @param hex Cor de fundo.
 */
export function inkOn(hex: string): string {
  const [red, green, blue] = [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16) / 255);
  return 0.2126 * (red ?? 0) + 0.7152 * (green ?? 0) + 0.0722 * (blue ?? 0) > 0.62 ? "#10202b" : "#fff";
}

/**
 * Selo colorido com a inicial do atalho, no lugar do ícone do programa.
 * @param color Cor `#rrggbb` já validada.
 * @param text Texto (a inicial).
 * @param size Lado, em pixels.
 * @param radius Raio do canto.
 */
export function badge(color: string, text: string, size: number, radius: number): HTMLElement {
  const font = Math.round(size * 0.46);
  return h("span", { c: "f-badge", s: `width:${size}px;height:${size}px;border-radius:${radius}px;font-size:${font}px;color:${inkOn(color)};background:linear-gradient(145deg,color-mix(in srgb,${color} 70%,#fff),${color})` }, text);
}

/**
 * Anel de progresso com um texto no meio.
 * @param percent De 0 a 100.
 * @param color Cor do trecho preenchido.
 * @param size Lado, em pixels.
 * @param fontSize Tamanho do texto, em pixels.
 * @param text Texto no centro.
 * @param extra Espessura do anel, em pixels, e o que vai logo abaixo do texto.
 */
export function ring(percent: number, color: string, size: number, fontSize: number, text: string, extra: { thick?: number; note?: Child } = {}): HTMLElement {
  const thick = extra.thick ? `;--t:${extra.thick}px` : "";
  return h("span", { c: "f-ring", s: `--p:${Math.max(0, Math.min(100, Math.round(percent)))};--c:${color};--s:${size}px${thick};font-size:${fontSize}px` }, text, extra.note);
}

/**
 * Barra de progresso fina.
 * @param percent De 0 a 100.
 * @param color Cor do preenchimento.
 * @param style Estilo extra (margens).
 */
export function track(percent: number, color: string, style = ""): HTMLElement {
  return h("div", { c: "f-trk", s: `--p:${Math.max(0, Math.min(100, Math.round(percent)))}%;--c:${color};${style}` });
}

/**
 * Botão redondo de controle (play, volta, pular).
 * @param name Ícone.
 * @param main `true` para o botão grande e claro.
 * @param action Valor de `data-act`, quando o botão tem ação própria; sem ele o clique é o do cartão.
 * @param title Dica e nome acessível.
 * @param size Lado, em pixels, quando o cartão tem espaço para um botão maior.
 */
export function roundButton(name: IconName, main: boolean, action?: string, title?: string, size?: number): HTMLButtonElement {
  const button = h("button", { c: main ? "f-btn main" : "f-btn", title, ...(size ? { s: `width:${size}px;height:${size}px` } : {}) });
  button.type = "button";
  if (title) button.setAttribute("aria-label", title);
  if (action) button.dataset.act = action;
  button.append(icon(name, size ? Math.round(size * .43) : main ? 18 : 14));
  return button;
}

/**
 * Botão principal largo, com ícone e nome, que ocupa o espaço livre da linha. O clique é o do próprio cartão.
 * @param name Ícone.
 * @param text Nome da ação ("Iniciar").
 */
export function wideButton(name: IconName, text: string): HTMLButtonElement {
  const button = h("button", "f-wide", icon(name, 18), text);
  button.type = "button";
  return button;
}

/**
 * Cartão sem o que mostrar, com um ícone que diz de qual widget se trata.
 * @param name Ícone.
 * @param text Texto para o usuário.
 * @param low `true` no cartão de uma célula de altura, com o ícone ao lado do texto.
 */
export function iconNote(name: IconName, text: string, low: boolean): HTMLElement {
  const note = h("p", { c: "f-empty", s: `font-size:14px;text-wrap:balance${low ? "" : ";text-align:center"}` }, text);
  const sign = h("span", { c: "f-sub", s: "display:grid;flex:none" }, icon(name, low ? 38 : 60));
  return low ? h("div", { s: "display:flex;gap:14px;align-items:center;justify-content:center;height:100%" }, sign, note) : h("div", { c: "f-center", s: "gap:14px" }, sign, note);
}

/** Cartão sem o que mostrar: mensagem curta, centralizada. @param text Texto para o usuário. */
export function centerNote(text: string): HTMLElement {
  return h("div", "f-center", h("p", "f-empty", text));
}

/** Fonte dos cartões, a mesma do CSS `.dw-card[data-face]`. */
const FACE_FONT = 'Inter, "Segoe UI Variable", "Segoe UI", system-ui, sans-serif';
/** Altura da linha usada por `fitText`, em relação à letra. */
export const FIT_LINE = 1.25;
/** Régua de texto fora da tela; criada no primeiro uso. */
let ruler: CanvasRenderingContext2D | null | undefined;

/** Espaço e peso considerados por `fitText`. */
export interface FitRoom {
  /** Largura livre, em pixels. */
  width: number;
  /** Altura livre, em pixels. */
  height: number;
  /** Peso da letra. */
  weight: number;
  /** Máximo de linhas; sem ele vale só a altura. */
  lines?: number;
}

/**
 * Escolhe a maior letra com que o texto cabe inteiro no espaço, sem partir palavras.
 * A conta não depende da tela, então vale também para um cartão que ainda está escondido.
 * @param text Texto, com as quebras de linha.
 * @param sizes Tamanhos possíveis em pixels, do maior para o menor.
 * @param room Espaço livre.
 * @returns O tamanho, ou `undefined` quando o texto não cabe nem no menor.
 */
export function fitText(text: string, sizes: readonly number[], room: FitRoom): number | undefined {
  ruler ??= document.createElement("canvas").getContext("2d");
  if (!ruler) return undefined;
  // Folga de 2% para diferenças de arredondamento entre a régua e o texto na tela.
  const width = room.width * 0.98;
  const paragraphs = text.split("\n").map((line) => line.split(/\s+/).filter(Boolean));
  for (const size of sizes) {
    const allowed = Math.min(room.lines ?? Infinity, Math.floor(room.height / (size * FIT_LINE)));
    ruler.font = `${room.weight} ${size}px ${FACE_FONT}`;
    const space = ruler.measureText(" ").width;
    let lines = 0;
    let fits = true;
    // Monta as linhas como o navegador: a palavra que não cabe desce para a próxima.
    for (const words of paragraphs) {
      let used = 0;
      lines += 1;
      for (const word of words) {
        const wide = ruler.measureText(word).width;
        if (wide > width) fits = false;
        if (used > 0 && used + space + wide > width) {
          lines += 1;
          used = wide;
        } else used += (used > 0 ? space : 0) + wide;
      }
      if (!fits || lines > allowed) break;
    }
    if (fits && lines <= allowed) return size;
  }
  return undefined;
}

/**
 * Estilo de um texto que para em um número de linhas, com reticências no fim.
 * @param size Letra, em pixels.
 * @param lines Máximo de linhas.
 */
export function clampStyle(size: number, lines: number): string {
  return `display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:${Math.max(1, lines)};overflow:hidden;font-size:${size}px;line-height:${FIT_LINE}`;
}

/**
 * Cartão com um visto grande e uma frase curta: não há nada pendente.
 * @param text Frase.
 * @param size Lado do visto, em pixels.
 * @param done `false` deixa só o contorno, para quando ainda não existe nada.
 */
export function allDone(text: string, size: number, done = true): HTMLElement {
  return h("div", { c: "f-center", s: `gap:${size > 60 ? 14 : 8}px` }, h("i", { c: done ? "f-mark done" : "f-mark", s: `width:${size}px;height:${size}px` }, icon("check", Math.round(size * 0.62))), h("div", { s: "font-size:15px;font-weight:650;line-height:1.3;text-align:center;text-wrap:balance" }, text));
}
