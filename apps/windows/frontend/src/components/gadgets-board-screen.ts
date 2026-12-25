/**
 * Desenho dos cartões da placa ESP32-S3 (480×320) no editor, com as mesmas medidas, linhas de base de
 * texto e ícones animados de `firmware/.../deck_board.cpp`. Mudou lá, mude aqui.
 * Cada cartão é um SVG com o `viewBox` do tamanho do bloco na placa.
 */
import { escapeHubHtml } from "./gadgets-hub-live-preview.js";

/** Linha de lista de um cartão (disco, sessão, cota, hora da previsão). */
export interface BoardRow {
  label: string;
  value: number;
  text: string;
  /** Nos cartões de barras: bit 0 = o ícone silencia, bit 1 = silenciada, bit 2 = sem toque. No calendário: bit 0 = semana na segunda. */
  flags?: number;
}

/** Conteúdo de um cartão, igual ao que o motor Rust envia para a placa. */
export interface BoardCard {
  kind: string;
  icon: string;
  label: string;
  value: string;
  sub: string;
  extra: string;
  percent: number | null;
  live: boolean;
  /** Som do PC silenciado (cartões de música e volume). */
  muted: boolean;
  /** Cor de destaque `#RRGGBB` quando o cartão não usa a cor da família. */
  accent?: string;
  /** Data URL da capa do álbum, ou vazio. */
  art: string;
  pos: number;
  dur: number;
  rows: BoardRow[];
  samples: number[];
}

const WEATHER_ICONS: readonly string[] = [
  "clear_day", "clear_night", "partly_cloudy", "night_cloudy", "cloudy", "rain", "storm", "snow", "wind", "fog",
];

const BG = "#15161a", LINE = "#2a2c32", TITLE = "#f4f5f7", SUB = "#9a9da6", CONTEXT = "#8b8e97", TRACK = "#2a2e38";
const ICE = "#b5dbfc", SKY = "#7dc8ff", VIOLET = "#b8b1ff", MINT = "#65dccc", LEAF = "#b6dc82", LILAC = "#dfadff";
const ROSE = "#efa9cf", CORAL = "#ff9ea1", SOLAR = "#f7d783", BLUE = "#91adff", PLAIN = "#c3c9d8";

/** Larguras (milésimos do corpo) dos caracteres ASCII 32..126 da Montserrat usada na placa. */
const MEDIUM = [269, 268, 391, 703, 621, 843, 686, 210, 337, 338, 400, 582, 227, 383, 227, 352, 667, 370, 574, 572, 669, 574, 617, 598, 644, 617, 227, 227, 582, 582, 582, 573, 1034, 732, 757, 723, 826, 670, 635, 772, 812, 310, 513, 719, 594, 955, 812, 840, 722, 840, 727, 621, 587, 791, 712, 1126, 673, 647, 657, 333, 352, 333, 583, 500, 600, 598, 682, 571, 682, 612, 353, 690, 681, 279, 284, 616, 279, 1057, 681, 635, 682, 682, 410, 501, 414, 677, 559, 899, 552, 559, 521, 351, 299, 351, 582];
const SEMI = [276, 278, 413, 711, 629, 860, 706, 220, 347, 348, 416, 590, 244, 385, 244, 371, 673, 381, 582, 582, 679, 584, 627, 608, 652, 627, 244, 244, 590, 590, 590, 581, 1034, 749, 761, 718, 826, 670, 637, 772, 810, 319, 527, 729, 599, 955, 810, 842, 726, 842, 731, 629, 602, 789, 729, 1144, 693, 661, 663, 350, 371, 350, 591, 500, 600, 607, 686, 581, 687, 622, 369, 694, 685, 289, 295, 635, 289, 1053, 685, 645, 686, 686, 420, 515, 424, 681, 578, 919, 573, 578, 532, 370, 303, 370, 590];

/** Largura do texto em pixels da placa. */
function widthOf(value: string, size: number, semi = false): number {
  const table = semi ? SEMI : MEDIUM;
  let total = 0;
  for (const char of value) {
    const code = char === "°" ? -1 : char === "·" ? -2 : char.normalize("NFD").charCodeAt(0);
    total += code === -1 ? 419 : code === -2 ? (semi ? 284 : 267) : table[code - 32] ?? 600;
  }
  return Math.round((total * size) / 1000);
}

type Align = "left" | "center" | "right";

/** Uma linha de texto apoiada em `base`, cortada com "..." quando passa de `w`. */
function text(x: number, base: number, w: number, size: number, color: string, value: string,
  align: Align = "left", semi = false): [string, number] {
  if (w < 8 || !value) return ["", 0];
  let shown = value;
  if (widthOf(shown, size, semi) > w) {
    const chars = [...value];
    while (chars.length && widthOf(`${chars.join("")}...`, size, semi) > w) chars.pop();
    shown = `${chars.join("").trimEnd()}...`;
  }
  const used = widthOf(shown, size, semi);
  const left = align === "center" ? x + Math.floor((w - used) / 2) : align === "right" ? x + w - used : x;
  return [`<text x="${left}" y="${base}" font-size="${size}" font-weight="${semi ? 600 : 500}" fill="${color}" textLength="${used}" lengthAdjust="spacingAndGlyphs">${escapeHubHtml(shown)}</text>`, used];
}

const txt = (x: number, base: number, w: number, size: number, color: string, value: string, align: Align = "left"): string =>
  text(x, base, w, size, color, value, align)[0];

/** Texto em até duas linhas, quebrando entre palavras. Devolve o desenho e as linhas usadas. */
function text2(x: number, base: number, w: number, step: number, size: number, color: string, value: string,
  align: Align = "left"): [string, number] {
  if (!value) return ["", 0];
  if (widthOf(value, size) <= w) return [txt(x, base, w, size, color, value, align), 1];
  let split = 0;
  for (let i = 1; i < value.length; i += 1) {
    if (value[i] === " " && widthOf(value.slice(0, i), size) <= w) split = i;
  }
  if (!split) return [txt(x, base, w, size, color, value, align), 1];
  return [txt(x, base, w, size, color, value.slice(0, split), align)
    + txt(x, base + step, w, size, color, value.slice(split + 1), align), 2];
}

const NUMERIC = /^[0-9 %+,\-./:C°]+$/;

/** Dado principal: número grande quando couber, senão texto. Devolve o desenho e a largura usada. */
function headline(x: number, base: number, w: number, size: number, value: string, align: Align = "left"): [string, number] {
  if (NUMERIC.test(value)) {
    for (const big of [68, 44, 28]) {
      if (big > size || widthOf(value, big, true) > w) continue;
      return text(x, base, w, big, TITLE, value, align, true);
    }
  }
  const fonts = [24, 18, 14];
  let pick = size >= 28 ? 0 : 1;
  while (pick < 2 && widthOf(value, fonts[pick]) > w) pick += 1;
  return text(x, base, w, fonts[pick], TITLE, value, align);
}

/** Traços dos ícones: mesmas coordenadas que o firmware usa. */
const disc = (cx: number, cy: number, r: number, color: string, extra = ""): string =>
  `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="${color}" ${extra}/>`;

const line = (x1: number, y1: number, x2: number, y2: number, w: number, color: string, extra = ""): string =>
  `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${color}" stroke-width="${w}" stroke-linecap="round" ${extra}/>`;

const rect = (x1: number, y1: number, x2: number, y2: number, r: number, color: string, extra = ""): string =>
  `<rect x="${x1.toFixed(1)}" y="${y1.toFixed(1)}" width="${(x2 - x1).toFixed(1)}" height="${(y2 - y1).toFixed(1)}" rx="${Math.min(r, (x2 - x1) / 2, (y2 - y1) / 2).toFixed(1)}" fill="${color}" ${extra}/>`;

/** Arco em graus (0° às 3 horas, sentido horário). */
function arc(cx: number, cy: number, r: number, w: number, start: number, sweep: number, color: string, extra = ""): string {
  if (sweep <= 0) return "";
  if (sweep >= 360) return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="${w}" ${extra}/>`;
  const rad = (a: number) => (a * Math.PI) / 180;
  const x1 = cx + Math.cos(rad(start)) * r;
  const y1 = cy + Math.sin(rad(start)) * r;
  const x2 = cx + Math.cos(rad(start + sweep)) * r;
  const y2 = cy + Math.sin(rad(start + sweep)) * r;
  // O LVGL desenha o arco para dentro do raio; o traço SVG é centrado, então recua meia espessura.
  return `<path d="M${x1.toFixed(1)} ${y1.toFixed(1)}A${r.toFixed(1)} ${r.toFixed(1)} 0 ${sweep > 180 ? 1 : 0} 1 ${x2.toFixed(1)} ${y2.toFixed(1)}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" ${extra}/>`;
}

/** Trecho `style` de uma animação contínua: o atraso negativo mantém a fase entre os redesenhos. */
function anim(name: string, ms: number, now: number, offset = 0, more = "", timing = "linear"): string {
  return `style="animation:${name} ${ms}ms ${timing} -${(now + offset) % ms}ms infinite;${more}"`;
}

function cloud(cx: number, cy: number, w: number, color: string): string {
  return disc(cx - 0.22 * w, cy, 0.18 * w, color) + disc(cx + 0.02 * w, cy - 0.09 * w, 0.26 * w, color)
    + disc(cx + 0.25 * w, cy + 0.02 * w, 0.17 * w, color)
    + rect(cx - 0.4 * w, cy - 0.01 * w, cx + 0.42 * w, cy + 0.19 * w, w, color);
}

function sun(cx: number, cy: number, r: number, now: number): string {
  const width = Math.max(2, Math.floor(r / 5));
  let rays = "";
  for (let i = 0; i < 8; i += 1) {
    const a = i * 0.7853982;
    rays += line(cx + Math.cos(a) * r * 1.35, cy + Math.sin(a) * r * 1.35, cx + Math.cos(a) * r * 1.75,
      cy + Math.sin(a) * r * 1.75, width, "#fbbf24");
  }
  return `${disc(cx, cy, r, "#fbbf24")}<g ${anim("gh-bspin", 15080, now, 0, `transform-origin:${cx}px ${cy}px`)}>${rays}</g>`;
}

function moon(cx: number, cy: number, r: number, now: number): string {
  let stars = "";
  for (let i = 0; i < 3; i += 1) {
    stars += disc(cx + r * (0.9 + 0.28 * i), cy - r * (0.9 - 0.55 * i), 1 + r * 0.06, "#f5e6b3",
      anim("gh-btwinkle", 2640, now, i * 880, "", "ease-in-out"));
  }
  return disc(cx, cy, r, "#f5e6b3") + disc(cx + r * 0.45, cy - r * 0.28, r * 0.82, BG) + stars;
}

/** Nuvem (ou outro grupo) indo e voltando na horizontal. */
function drift(inner: string, s: number, now: number, reverse = false): string {
  return `<g ${anim("gh-bdrift", 6912, now, reverse ? 3456 : 0, `--d:${(s * 0.055).toFixed(1)}px`, "ease-in-out")}>${inner}</g>`;
}

/** Gotas ou flocos caindo abaixo da nuvem. */
function falling(s: number, now: number, snow: boolean): string {
  const period = snow ? 2200 : 850;
  let out = "";
  for (let i = 0; i < 4; i += 1) {
    const x = s * (0.24 + 0.17 * i);
    const y = s * 0.62;
    const shape = snow
      ? disc(x, y, Math.max(1.5, s * 0.033), TITLE)
      : line(x, y, x - s * 0.03, y + s * 0.07, Math.max(2, Math.floor(s / 26)), SKY);
    out += `<g ${anim("gh-bfall", period, now, (i * period) / 4 + (i % 2) * 130,
      `--x:${snow ? "0" : (-s * 0.05).toFixed(1)}px;--y:${(s * 0.32).toFixed(1)}px`)}>${shape}</g>`;
  }
  return out;
}

function weatherIcon(kind: string, s: number, now: number): string {
  switch (kind) {
    case "clear_day": return sun(s * 0.5, s * 0.5, s * 0.24, now);
    case "clear_night": return moon(s * 0.45, s * 0.52, s * 0.3, now);
    case "partly_cloudy":
      return sun(s * 0.62, s * 0.36, s * 0.17, now) + drift(cloud(s * 0.44, s * 0.62, s * 0.74, "#c7d2e0"), s, now);
    case "night_cloudy":
      return moon(s * 0.56, s * 0.34, s * 0.2, now) + drift(cloud(s * 0.44, s * 0.62, s * 0.74, "#8b97a8"), s, now);
    case "rain":
    case "snow":
      return drift(cloud(s * 0.5, s * 0.38, s * 0.82, kind === "rain" ? "#8b97a8" : "#c7d2e0"), s, now)
        + falling(s, now, kind === "snow");
    case "storm": {
      const w = Math.max(2, Math.floor(s / 18));
      const bolt = line(s * 0.55, s * 0.54, s * 0.44, s * 0.73, w, "currentColor")
        + line(s * 0.44, s * 0.73, s * 0.56, s * 0.73, w, "currentColor")
        + line(s * 0.56, s * 0.73, s * 0.46, s * 0.93, w, "currentColor");
      return `${drift(cloud(s * 0.5, s * 0.36, s * 0.82, "#8b97a8"), s, now)}<g ${anim("gh-bflash", 1900, now, 0, "", "step-end")}>${bolt}</g>`;
    }
    case "wind":
    case "fog": {
      let out = kind === "fog" ? cloud(s * 0.5, s * 0.34, s * 0.7, "#8b97a8") : "";
      const first = kind === "fog" ? 0.62 : 0.3;
      const gap = kind === "fog" ? 0.13 : 0.2;
      for (let i = 0; i < 3; i += 1) {
        const y = s * (first + gap * i);
        out += `<g ${anim("gh-bdrift", 3770, now, i * 1020, `--d:${(s * 0.09).toFixed(1)}px`, "ease-in-out")}>${
          line(s * (0.18 + 0.05 * i), y, s * (0.72 + 0.05 * (i % 2)), y, Math.max(2, Math.floor(s / 16)), "#c7d2e0")}</g>`;
      }
      return out;
    }
    default:
      return drift(cloud(s * 0.6, s * 0.4, s * 0.56, "#8b97a8"), s, now, true)
        + drift(cloud(s * 0.43, s * 0.6, s * 0.76, "#c7d2e0"), s, now);
  }
}

/** Ícone de um bloco, desenhado numa área quadrada de `s` pixels da placa. */
function iconSvg(kind: string, card: BoardCard, s: number, now: number, tone: string): string {
  const c = s / 2;
  const stroke = Math.max(2, Math.floor(s / 14));
  const live = card.live;
  let body = "";
  if (WEATHER_ICONS.includes(kind)) body = weatherIcon(kind, s, now);
  else switch (kind) {
    case "clock": {
      const [hour, minute] = card.value.split(":").map((v) => Number.parseInt(v, 10) || 0);
      const h = ((hour % 12) + (minute ?? 0) / 60) * 0.5235988 - 1.5707963;
      const m = (minute ?? 0) * 0.1047198 - 1.5707963;
      body = arc(c, c, s * 0.46 - stroke / 2, stroke, 0, 360, tone)
        + line(c, c, c + Math.cos(h) * s * 0.22, c + Math.sin(h) * s * 0.22, stroke + 1, "#eef2f6")
        + line(c, c, c + Math.cos(m) * s * 0.33, c + Math.sin(m) * s * 0.33, stroke, "#eef2f6")
        + `<g ${anim("gh-bspin", 60000, now, 0, `transform-origin:${c}px ${c}px`)}>${disc(c, c - s * 0.34, Math.max(2, s * 0.04), "#fbbf24")}</g>`
        + disc(c, c, stroke, "#eef2f6");
      break;
    }
    case "eq":
      for (let i = 0; i < 4; i += 1) {
        const left = s * (0.08 + 0.23 * i);
        body += card.live
          ? rect(left, s * 0.1, left + s * 0.14, s * 0.9, 2, tone,
            anim("gh-beq", Math.round(Math.PI * (170 + 37 * i)), now, i * 221, `transform-origin:0 ${s * 0.9}px`, "ease-in-out"))
          : rect(left, s * 0.6, left + s * 0.14, s * 0.9, 2, tone);
      }
      break;
    case "note":
      body = disc(s * 0.3, s * 0.74, s * 0.14, tone) + disc(s * 0.72, s * 0.66, s * 0.14, tone)
        + line(s * 0.42, s * 0.74, s * 0.42, s * 0.24, stroke, tone)
        + line(s * 0.84, s * 0.66, s * 0.84, s * 0.16, stroke, tone)
        + line(s * 0.42, s * 0.24, s * 0.84, s * 0.16, stroke + 2, tone);
      break;
    case "volume":
    case "mute":
      body = rect(s * 0.08, c - s * 0.12, s * 0.24, c + s * 0.12, 2, "#eef2f6")
        + `<path d="M${s * 0.22} ${c - s * 0.12}L${s * 0.4} ${c - s * 0.3}V${c + s * 0.3}L${s * 0.22} ${c + s * 0.12}Z" fill="#eef2f6"/>`;
      if (kind === "mute") {
        body += line(s * 0.56, c - s * 0.16, s * 0.88, c + s * 0.16, stroke + 1, "#f87171")
          + line(s * 0.56, c + s * 0.16, s * 0.88, c - s * 0.16, stroke + 1, "#f87171");
      } else {
        for (let i = 0; i < 3; i += 1) {
          const r = s * (0.18 + 0.13 * i) - stroke / 2;
          body += arc(s * 0.42, c, r, stroke, 320, 80, TRACK)
            + arc(s * 0.42, c, r, stroke, 320, 80, tone, anim(`gh-bwave${i}`, 1280, now, 0, "", "step-end"));
        }
      }
      break;
    case "focus": {
      const r = s * 0.42 - (stroke + 1) / 2;
      const spin = live ? `<g ${anim("gh-bspin", 4320, now, 0, `transform-origin:${c}px ${c}px`)}>${arc(c, c, r, stroke + 1, 0, 100, tone)}</g>`
        : arc(c, c, r, stroke + 1, 270, 100, tone);
      body = arc(c, c, r, stroke + 1, 0, 360, TRACK) + spin + disc(c, c, s * 0.13, tone);
      break;
    }
    case "battery": {
      // O miolo acompanha a carga. No cabeçalho da página, sem leitura, a bateria aparece cheia.
      const reading = card.kind !== "";
      const level = reading ? Math.max(0, Math.min(100, card.percent ?? 0)) / 100 : 1;
      const left = s * 0.06, right = s * 0.84, half = s * 0.24, gap = stroke + 1;
      body = rect(left, c - half, right, c + half, s * 0.1, tone)
        + rect(left + stroke, c - half + stroke, right - stroke, c + half - stroke, s * 0.06, BG)
        + rect(right + s * 0.03, c - s * 0.1, right + s * 0.1, c + s * 0.1, 2, tone);
      if (level > 0) {
        body += rect(left + gap, c - half + gap, left + gap + Math.max(2, (right - left - gap * 2) * level), c + half - gap, 1,
          reading && (card.percent ?? 0) <= 15 ? "#f87171" : tone);
      }
      break;
    }
    case "agents":
      for (let i = 0; i < 3; i += 1) {
        body += disc(s * (0.22 + 0.28 * i), s * 0.64, s * 0.12, live ? tone : "#8b97a8",
          live ? anim("gh-bjump", 817, now, i * 234, `--y:${(s * 0.2).toFixed(1)}px`, "ease-in-out") : "");
      }
      break;
    case "game": {
      const pad = rect(s * 0.06, s * 0.28, s * 0.94, s * 0.74, s, tone)
        + line(s * 0.2, c, s * 0.4, c, stroke, BG) + line(s * 0.3, c - s * 0.1, s * 0.3, c + s * 0.1, stroke, BG)
        + disc(s * 0.66, c + s * 0.05, s * 0.06, BG) + disc(s * 0.78, c - s * 0.06, s * 0.06, "#eef2f6");
      body = live ? `<g ${anim("gh-bbob", 2827, now, 0, `--d:${(s * 0.04).toFixed(1)}px`, "ease-in-out")}>${pad}</g>` : pad;
      break;
    }
    case "library":
      for (let i = 0; i < 4; i += 1) {
        const left = s * (0.1 + 0.21 * i);
        body += rect(left, s * (0.14 + 0.08 * (i % 2)), left + s * 0.15, s * 0.88, 2, i % 2 ? VIOLET : tone);
      }
      break;
    default:
      body = disc(c, c, s * 0.22, tone);
  }
  return body;
}


// ---------------------------------------------------------------- Peças dos cartões

function toneOf(card: BoardCard): string {
  if (card.accent) return card.accent;
  if (card.kind === "chart") {
    return card.icon === "gpu" || card.icon === "battery" ? LEAF : card.icon === "ram" ? VIOLET : card.icon === "net" ? BLUE : MINT;
  }
  const tones: Record<string, string> = {
    media: LILAC, time: ICE, weather: SKY, forecast: SKY, volume: MINT, timer: CORAL, list: SOLAR,
    quotas: VIOLET, meters: MINT, calendar: ROSE,
  };
  return tones[card.kind] ?? (card.icon === "dot" ? PLAIN : BLUE);
}

/** Medidas do cartão e as peças repetidas em todos. */
interface Frame {
  w: number;
  h: number;
  low: boolean;
  narrow: boolean;
  id: string;
  card: BoardCard;
  tone: string;
  now: number;
  /** Largura e altura em células da grade. */
  bw: number;
  bh: number;
}

const context = (f: Frame, value: string, width: number, left = -1): string =>
  txt(left < 0 ? (f.low && f.narrow ? 8 : 10) : left, 17, width, 12, CONTEXT, value);

const symbol = (f: Frame, kind: string, left: number, top: number, size: number): string =>
  `<g transform="translate(${left} ${top})">${iconSvg(kind, f.card, size, f.now, f.tone)}</g>`;

function bar(left: number, top: number, width: number, thick: number, share: number, tone: string): string {
  return rect(left, top, left + width, top + thick, thick / 2, TRACK)
    + (share > 0.5 ? rect(left, top, left + Math.max(thick, (width * share) / 100), top + thick, thick / 2, tone) : "");
}

const ring = (cx: number, cy: number, radius: number, thick: number, share: number, tone: string): string =>
  arc(cx, cy, radius - thick / 2, thick, 0, 360, TRACK) + arc(cx, cy, radius - thick / 2, thick, 270, Math.floor(share * 3.6), tone);

/** Barras do histórico; a mais nova à direita, em cor cheia. */
function bars(left: number, top: number, width: number, height: number, samples: readonly number[], tone: string): string {
  const count = Math.min(samples.length, Math.floor((width + 2) / 5));
  if (count <= 0 || height < 4) return "";
  const step = (width + 2) / count;
  let out = "";
  for (let i = 0; i < count; i += 1) {
    const tall = Math.max(2, (samples[samples.length - count + i] * height) / 100);
    out += rect(left + i * step, top + height - tall, left + i * step + step - 2, top + height, 1, tone,
      i === count - 1 ? "" : 'opacity="0.6"');
  }
  return out;
}

const clockText = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** Capa com cantos arredondados; sem imagem, um quadrado lilás com a nota. */
function cover(f: Frame, left: number, top: number, w: number, h: number, radius: number): string {
  if (f.card.art) {
    const clip = `gh-bc-${f.id}`;
    return `<clipPath id="${clip}"><rect x="${left}" y="${top}" width="${w}" height="${h}" rx="${radius}"/></clipPath>`
      + `<image href="${escapeHubHtml(f.card.art)}" x="${left}" y="${top}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${clip})"/>`;
  }
  const size = Math.floor((Math.min(w, h) * 6) / 10);
  return rect(left, top, left + w, top + h, radius, "#3a2e4a")
    + symbol({ ...f, tone: LILAC }, f.card.live ? "eq" : "note", left + Math.floor((w - size) / 2), top + Math.floor((h - size) / 2), size);
}

// ---------------------------------------------------------------- Cartões

// ---------------------------------------------------------------- Botões (igual a `layout` no firmware)

interface Zone { x: number; y: number; w: number; h: number; act: string; index: number; }

const KEY_PAD = 6;

/** Linhas de barra que cabem num cartão de controles (igual a `level_capacity` no firmware). */
const levelCapacity = (rows: number): number => (rows <= 1 ? 1 : rows === 2 ? 3 : 5);

/** Altura de cada linha de um cartão de barras. */
const levelRowHeight = (h: number, count: number): number => Math.max(28, Math.min(50, Math.floor((h - 26) / Math.max(1, count))));

/** Onde começa a área da barra: depois do ícone de mudo, ou perto da borda quando a linha não silencia. */
const levelLeft = (flags: number): number => ((flags & 1) ? 40 : 4);

/** Onde fica cada botão do cartão, nas mesmas coordenadas que a placa usa para o toque. */
function zonesOf(c: BoardCard, w: number, h: number, bw: number, bh: number): Zone[] {
  const out: Zone[] = [];
  const add = (act: string, x: number, y: number, zw: number, zh: number, index = 0): void => {
    out.push({ act, x, y, w: zw, h: zh, index });
  };
  const low = bh === 1, narrow = bw === 1;
  if (c.kind === "media") {
    if (low && narrow) add("play", 0, 0, w, h);
    else if (low) {
      if (bw === 2) add("play", w - 44, 14, 36, 44);
      else {
        add("prev", w - 116, 14, 36, 44);
        add("play", w - 80, 14, 36, 44);
        add("next", w - 44, 14, 36, 44);
      }
    } else if (narrow) {
      const top = bh === 2 ? 104 : 148;
      add("prev", 5, top, 33, 38);
      add("play", 38, top, 34, 38);
      add("next", 72, top, 33, 38);
      if (bh > 2) {
        add("mute", 3, h - 34, 30, 30);
        add("slider", 34, h - 34, w - 39, 30);
      }
    } else if (bh === 2) {
      const top = h - 46;
      if (bw === 2) {
        add("prev", 24, top, 44, 42);
        add("play", 72, top, 46, 42);
        add("next", 122, top, 44, 42);
        add("mute", 176, top, 40, 42);
      } else {
        add("prev", 8, top, 42, 42);
        add("play", 50, top, 44, 42);
        add("next", 94, top, 42, 42);
        add("mute", 144, top, 36, 42);
        add("slider", 182, top + 6, w - 182 - 52, 30);
      }
    } else {
      const cx = Math.floor(w / 2);
      add("prev", cx - 76, h - 68, 46, 40);
      add("play", cx - 25, h - 68, 50, 40);
      add("next", cx + 30, h - 68, 46, 40);
      add("mute", 8, h - 30, 34, 28);
      add("slider", 44, h - 30, w - 44 - 54, 28);
    }
  } else if (c.kind === "volume") {
    if (low && narrow) add("slider", 4, 42, w - 8, 28);
    else if (low) add("slider", 60, 42, w - 68, 28);
    else if (narrow) add("slider", 6, h - 34, w - 12, 30);
    else add("slider", 8, h - 38, w - 16, 32);
  } else if (c.kind === "timer") {
    if (low && narrow) add("focus", 0, 0, w, h);
    else if (low) {
      add("focus", w - 44, 14, 36, 44);
      if (bw > 2) add("reset", w - 84, 14, 36, 44);
    } else if (narrow) {
      add("focus", 8, h - 40, 46, 36);
      add("reset", 56, h - 40, 46, 36);
    } else {
      const left = Math.min(Math.min(h - 44, Math.floor(w / 2)) + 24, w - 98);
      add("focus", left, h - 46, 46, 40);
      add("reset", left + 48, h - 46, 46, 40);
    }
  } else if (c.kind === "levels" && c.rows.length) {
    const count = Math.min(c.rows.length, levelCapacity(bh));
    const step = levelRowHeight(h, count);
    for (let i = 0; i < count; i += 1) {
      const flags = c.rows[i].flags ?? 0;
      const left = levelLeft(flags);
      if (flags & 1) add("levelmute", 2, 24 + i * step, 36, step, i);
      if (!(flags & 4)) add("level", left, 24 + i * step, w - left - 6, step, i);
    }
  } else if (c.kind === "keys" && c.rows.length) {
    const columns = low ? [1, 3, 4, 6][bw - 1] : bw;
    const capacity = low ? columns : Math.min(columns * bh, 8);
    const rows = Math.ceil(capacity / columns);
    const gx = low ? 6 : 8, gy = low ? 6 : 26;
    const cw = Math.floor((w - gx * 2 - (columns - 1) * KEY_PAD) / columns);
    const ch = Math.floor((h - gy - (low ? 6 : 8) - (rows - 1) * KEY_PAD) / rows);
    c.rows.slice(0, capacity).forEach((_, i) => {
      add("key", gx + (i % columns) * (cw + KEY_PAD), gy + Math.floor(i / columns) * (ch + KEY_PAD), cw, ch, i);
    });
  }
  return out;
}

const tri = (x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, color: string): string =>
  `<polygon points="${x1.toFixed(1)},${y1.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)} ${x3.toFixed(1)},${y3.toFixed(1)}" fill="${color}"/>`;

/** Desenho de um botão de player centrado em (cx, cy); `s` é a meia altura. */
function glyph(kind: string, cx: number, cy: number, s: number, color: string): string {
  if (kind === "play") return tri(cx - s * 0.6, cy - s, cx + s, cy, cx - s * 0.6, cy + s, color);
  if (kind === "pause") {
    return rect(cx - s * 0.75, cy - s, cx - s * 0.2, cy + s, 2, color) + rect(cx + s * 0.2, cy - s, cx + s * 0.75, cy + s, 2, color);
  }
  if (kind === "reset") {
    return arc(cx, cy, s, 3, 320, 280, color)
      + tri(cx + s * 0.15, cy - s * 1.45, cx + s * 0.95, cy - s * 0.75, cx + s * 0.05, cy - s * 0.35, color);
  }
  const d = kind === "next" ? 1 : -1;
  return tri(cx - d * s * 0.8, cy - s * 0.8, cx + d * s * 0.4, cy, cx - d * s * 0.8, cy + s * 0.8, color)
    + rect(cx + d * s * 0.55 - 1.5, cy - s * 0.8, cx + d * s * 0.55 + 1.5, cy + s * 0.8, 1, color);
}

function button(z: Zone, kind: string, tone: string, primary: boolean): string {
  const cx = z.x + z.w / 2, cy = z.y + z.h / 2;
  const radius = Math.min(Math.floor(Math.min(z.w, z.h) / 2) - 1, primary ? 21 : 17);
  return disc(cx, cy, radius, primary ? tone : TRACK) + glyph(kind, cx, cy, radius * 0.45, primary ? "#101114" : TITLE);
}

function slider(z: Zone, share: number, tone: string): string {
  const left = z.x + 7, width = z.w - 14, top = z.y + Math.floor(z.h / 2) - 3;
  return bar(left, top, width, 6, share, tone) + disc(left + (width * share) / 100, top + 3, 7, TITLE);
}

const zonesFor = (f: Frame): Zone[] => zonesOf(f.card, f.w, f.h, f.bw, f.bh);

/** Botões do player mais o número do volume, quando há controle deslizante largo. */
function playerControls(f: Frame): string {
  const { w, card: c, tone } = f;
  return zonesFor(f).map((z) => {
    if (z.act === "prev" || z.act === "next") return button(z, z.act, tone, false);
    if (z.act === "play") return button(z, c.live ? "pause" : "play", tone, true);
    if (z.act === "mute") return symbol(f, c.muted ? "mute" : "volume", z.x + Math.floor(z.w / 2) - 12, z.y + Math.floor(z.h / 2) - 12, 24);
    if (z.act === "slider") {
      const readout = f.narrow ? "" : txt(w - 50, z.y + Math.floor(z.h / 2) + 5, 40, 12, SUB, c.muted ? "Mudo" : `${c.percent ?? 0}%`, "right");
      return slider(z, c.percent ?? 0, c.muted ? CONTEXT : tone) + readout;
    }
    return "";
  }).join("");
}

function mediaCard(f: Frame): string {
  const { w, h, card: c, tone } = f;
  const share = c.dur ? (c.pos * 100) / c.dur : 0;
  const pos = c.dur ? clockText(c.pos) : "";
  const dur = c.dur ? clockText(c.dur) : "";
  const progress = (left: number, top: number, width: number, thick = 4): string => (c.dur ? bar(left, top, width, thick, share, tone) : "");
  if (f.low && f.narrow) {
    const back = c.art ? cover(f, 1, 1, w - 2, h - 2, 13) + rect(1, 1, w - 1, h - 1, 13, "#000", 'opacity="0.6"') : "";
    return back + disc(w - 17, 15, 11, tone) + glyph(c.live ? "pause" : "play", w - 17, 15, 5, "#101114")
      + context(f, c.label, w - 40) + text2(8, 40, w - 16, 16, 14, TITLE, c.value)[0] + progress(8, h - 8, w - 16);
  }
  if (f.low) {
    const first = zonesFor(f)[0];
    const left = 74, edge = first ? first.x - 4 : w - 10, room = edge - left;
    return cover(f, 8, 8, 56, 56, 10) + context(f, c.label, room, left) + txt(left, 36, room, 18, TITLE, c.value)
      + txt(left, 53, room, 12, SUB, c.sub) + progress(left, h - 11, room) + playerControls(f);
  }
  if (f.narrow) {
    const tall = h > 160;
    const side = tall ? 84 : 56;
    const under = 8 + side;
    let words: string;
    if (tall) {
      const [title, lines] = text2(8, under + 18, w - 16, 15, 14, TITLE, c.value, "center");
      words = title + txt(8, under + 18 + lines * 15, w - 16, 12, SUB, c.sub, "center");
    } else {
      words = txt(8, under + 17, w - 16, 14, TITLE, c.value, "center") + txt(8, under + 32, w - 16, 12, SUB, c.sub, "center");
    }
    return cover(f, Math.floor((w - side) / 2), 8, side, side, 10) + words + progress(10, tall ? h - 39 : h - 6, w - 20, 3)
      + playerControls(f);
  }
  if (h <= 160) {
    const left = 78, room = w - left - 10;
    return context(f, c.label, w - 20) + cover(f, 10, 24, 58, 58, 10) + txt(left, 40, room, 18, TITLE, c.value)
      + txt(left, 57, room, 12, SUB, c.sub)
      + (c.dur ? txt(left, 80, 40, 12, SUB, pos) + progress(left + 42, 73, room - 84, 5) + txt(w - 50, 80, 40, 12, SUB, dur, "right") : "")
      + playerControls(f);
  }
  const wide = f.bw > 2;
  const side = wide ? 100 : 80;
  const left = side + 24, room = w - left - 10;
  const size = room < 140 ? 14 : 18, step = room < 140 ? 17 : 21;
  const [title, lines] = text2(left, 46, room, step, size, TITLE, c.value);
  return context(f, c.label, wide ? Math.floor(w / 2) - 20 : w - 20)
    + (wide ? txt(Math.floor(w / 2), 17, Math.floor(w / 2) - 10, 12, CONTEXT, c.extra, "right") : "")
    + cover(f, 12, 26, side, side, 12) + title + txt(left, 48 + lines * step, room, 12, SUB, c.sub)
    + (c.live && wide ? symbol(f, "eq", left, 100, 24) : "")
    + (c.dur ? progress(12, h - 93, w - 24, 5) + txt(12, h - 74, 60, 12, SUB, pos) + txt(w - 72, h - 74, 60, 12, SUB, dur, "right") : "")
    + playerControls(f);
}

function timeCard(f: Frame): string {
  const { w, h, card: c } = f;
  if (f.low && f.narrow) {
    return context(f, c.label, w - 16) + headline(8, 48, w - 16, 28, c.value)[0] + txt(8, 64, w - 16, 12, SUB, c.sub);
  }
  if (f.low) {
    const [time, used] = headline(72, 50, w - 82, 44, c.value);
    return symbol(f, "clock", 12, 12, 48) + time + txt(72, 66, w - 82, 12, SUB, c.sub)
      + (w - used - 100 > 80 ? txt(used + 90, 34, w - used - 100, 14, SUB, c.extra, "right") : "");
  }
  if (f.narrow) {
    const side = Math.min(w - 32, h - 82);
    return context(f, c.label, w - 16) + symbol(f, "clock", Math.floor((w - side) / 2), 26, side)
      + headline(8, h - 28, w - 16, 28, c.value, "center")[0] + txt(8, h - 10, w - 16, 12, SUB, c.sub, "center");
  }
  const base = h > 160 ? 120 : 92;
  return context(f, c.label, w - 60) + symbol(f, "clock", w - 40, 8, 30) + headline(10, base, w - 20, 68, c.value)[0]
    + txt(10, base + 24, w - 20, 14, TITLE, c.sub) + txt(10, h - 10, w - 20, 12, SUB, c.extra);
}

function weatherCard(f: Frame): string {
  const { w, h, card: c } = f;
  if (f.low && f.narrow) {
    return context(f, c.label, w - 34) + symbol(f, c.icon, w - 27, 4, 22) + headline(8, 48, w - 16, 28, c.value)[0]
      + txt(8, 64, w - 16, 12, SUB, c.sub);
  }
  if (f.low) {
    const [temp, used] = headline(72, 58, w - 82, 44, c.value);
    const left = 72 + used + 10, room = w - left - 10;
    let side = "";
    if (room > 56 && widthOf(c.sub, 14) > room) side = text2(left, 38, room, 17, 12, TITLE, c.sub)[0];
    else if (room > 56) side = txt(left, 40, room, 14, TITLE, c.sub) + txt(left, 58, room, 12, SUB, c.extra);
    return symbol(f, c.icon, 10, 10, 52) + context(f, c.label, w - 84, 72) + temp + side;
  }
  if (f.narrow) {
    const side = Math.min(w - 30, h - 82);
    return context(f, c.label, w - 16) + symbol(f, c.icon, Math.floor((w - side) / 2), 26, side)
      + headline(8, h - 28, w - 16, 28, c.value, "center")[0] + txt(8, h - 10, w - 16, 12, SUB, c.sub, "center");
  }
  const side = h > 160 ? 96 : 72;
  const base = h > 160 ? 126 : 90;
  return context(f, c.label, w - 100) + symbol(f, c.icon, w - side - 10, 8, side) + headline(10, base, w - 20, 68, c.value)[0]
    + txt(10, base + 24, w - 20, 18, TITLE, c.sub) + txt(10, h - 10, w - 20, 12, SUB, c.extra);
}

function chartCard(f: Frame): string {
  const { w, h, card: c, tone } = f;
  const share = c.percent ?? 0;
  const history = c.samples.length > 0;
  if (f.low && f.narrow) {
    return context(f, c.label, w - 16) + headline(8, 46, w - 16, 28, c.value)[0]
      + (history ? bars(8, 52, w - 16, 12, c.samples, tone) : bar(8, 56, w - 16, 6, share, tone));
  }
  if (f.low) {
    const half = Math.floor(w / 2) - 6;
    return context(f, c.label, half) + headline(10, 49, half, 28, c.value)[0] + txt(10, 65, half, 12, SUB, c.sub)
      + (history ? bars(Math.floor(w / 2) + 4, 12, Math.floor(w / 2) - 14, h - 24, c.samples, tone)
        : bar(Math.floor(w / 2) + 4, Math.floor(h / 2) - 4, Math.floor(w / 2) - 14, 8, share, tone));
  }
  if (history) {
    const base = f.narrow ? 50 : 62;
    const top = base + 28;
    return context(f, c.label, w - 20) + headline(10, base, w - 20, f.narrow ? 28 : 44, c.value)[0]
      + txt(10, base + 18, w - 20, 12, SUB, c.sub) + bars(10, top, w - 20, h - top - 10, c.samples, tone);
  }
  const side = Math.min(w - 24, h - 52);
  const cx = Math.floor(w / 2), cy = 24 + Math.floor(side / 2);
  return context(f, c.label, w - 20) + ring(cx, cy, Math.floor(side / 2), Math.max(6, Math.floor(side / 10)), share, tone)
    + headline(cx - Math.floor(side / 2) + 8, cy + 10, side - 16, side > 120 ? 44 : 28, c.value, "center")[0]
    + txt(8, h - 9, w - 16, 12, SUB, c.sub, "center");
}

function volumeCard(f: Frame): string {
  const { w, h, card: c, tone } = f;
  const zone = zonesFor(f)[0];
  const drag = zone ? slider(zone, c.percent ?? 0, c.muted ? CONTEXT : tone) : "";
  if (f.low && f.narrow) return context(f, c.label, w - 16) + headline(8, 43, w - 16, 28, c.value)[0] + drag;
  if (f.low) {
    return symbol(f, c.icon, 10, 14, 44) + context(f, c.label, w - 76, 64) + headline(64, 44, w - 76, 28, c.value)[0] + drag;
  }
  if (f.narrow) {
    const side = Math.min(w - 44, h - 100);
    return context(f, c.label, w - 16) + symbol(f, c.icon, Math.floor((w - side) / 2), 28, side)
      + headline(8, h - 44, w - 16, 28, c.value, "center")[0] + drag;
  }
  const base = h > 160 ? 126 : 86;
  return context(f, c.label, w - 90) + symbol(f, c.icon, w - 66, 12, 54) + headline(10, base, w - 20, 68, c.value)[0]
    + txt(10, base + 20, w - 20, 12, SUB, c.sub) + drag;
}

function timerCard(f: Frame): string {
  const { w, h, card: c, tone } = f;
  const share = c.percent ?? 0;
  const buttons = zonesFor(f)
    .map((z) => (z.act === "focus" ? button(z, c.live ? "pause" : "play", tone, true) : button(z, "reset", tone, false)))
    .join("");
  if (f.low && f.narrow) {
    return context(f, c.label, w - 36) + disc(w - 17, 15, 11, tone) + glyph(c.live ? "pause" : "play", w - 17, 15, 5, "#101114")
      + headline(8, 48, w - 16, 28, c.value)[0] + bar(8, 58, w - 16, 5, share, tone);
  }
  if (f.low) {
    const first = zonesFor(f).find((z) => z.act === (f.bw > 2 ? "reset" : "focus"));
    const edge = first ? first.x - 4 : w - 10;
    const [time, used] = headline(10, 54, edge - 14, f.bw > 2 ? 44 : 28, c.value);
    const left = 10 + used + 12;
    return context(f, c.label, edge - 10) + time + (edge - left > 100 ? txt(left, 46, edge - left, 12, SUB, c.sub) : "")
      + bar(10, h - 9, edge - 14, 4, share, tone) + buttons;
  }
  const side = f.narrow ? Math.min(w - 16, h - 74) : Math.min(h - 44, Math.floor(w / 2));
  const cx = f.narrow ? Math.floor(w / 2) : 12 + Math.floor(side / 2);
  const cy = 26 + Math.floor(side / 2);
  let out = context(f, c.label, w - 20) + ring(cx, cy, Math.floor(side / 2), 7, share, tone)
    + headline(cx - Math.floor(side / 2) + 6, cy + (side > 120 ? 16 : 8), side - 12, side > 150 ? 44 : side > 90 ? 28 : 18, c.value, "center")[0];
  if (!f.narrow) {
    const left = side + 24, room = w - left - 10;
    const [sub, lines] = text2(left, 46, room, 17, 14, TITLE, c.sub);
    out += sub + (lines < 2 || h > 160 ? txt(left, 46 + lines * 17 + 4, room, 12, SUB, c.extra) : "");
  }
  return out + buttons;
}

/** Grade de atalhos: cada tecla com a inicial na cor escolhida no Painel. */
function keysCard(f: Frame): string {
  const { w, h, card: c } = f;
  const head = f.low ? "" : context(f, c.label, w - 20);
  const zones = zonesFor(f);
  if (!zones.length) return head + text2(10, f.low ? 32 : Math.floor(h / 2), w - 20, 17, 14, SUB, c.value, "center")[0];
  return head + zones.map((z) => {
    const key = c.rows[z.index];
    const tone = escapeHubHtml(key.text);
    const named = z.h >= 44;
    const initial = [...key.label][0] ?? "";
    return rect(z.x, z.y, z.x + z.w, z.y + z.h, 11, tone, key.value ? "" : 'fill-opacity="0.2"')
      + txt(z.x + 2, z.y + (named ? Math.floor(z.h / 2) : Math.floor(z.h / 2) + 8), z.w - 4, 24, key.value ? "#101114" : tone, initial.toUpperCase(), "center")
      + (named ? txt(z.x + 4, z.y + z.h - 7, z.w - 8, 12, key.value ? "#101114" : TITLE, key.label, "center") : "");
  }).join("");
}

/** Cartão de barras arrastáveis: cada linha tem ícone (silencia), nome, leitura e a barra. */
function levelsCard(f: Frame): string {
  const { w, h, card: c, tone } = f;
  let out = context(f, c.label, w - 20);
  const count = Math.min(c.rows.length, levelCapacity(f.bh));
  if (!count) return out + text2(10, Math.floor(h / 2), w - 20, 17, 14, SUB, c.value, "center")[0];
  const step = levelRowHeight(h, count);
  for (let i = 0; i < count; i += 1) {
    const row = c.rows[i];
    const flags = row.flags ?? 0;
    const muted = (flags & 2) !== 0, locked = (flags & 4) !== 0;
    const ink = muted || locked ? SUB : tone;
    const top = 24 + i * step;
    if (flags & 1) {
      const size = Math.min(22, step - 8);
      out += symbol({ ...f, tone: ink }, muted ? "mute" : "volume", 6, top + Math.floor((step - size) / 2), size);
    }
    const left = levelLeft(flags) + 7, width = w - levelLeft(flags) - 6 - 14;
    const readout = f.narrow ? 34 : 56;
    const share = muted ? 0 : Math.max(0, Math.min(100, row.value));
    out += txt(left - 3, top + 13, width - readout, 12, TITLE, row.label)
      + txt(left + width - readout, top + 13, readout, 12, SUB, row.text, "right")
      + bar(left, top + step - 17, width, 6, share, ink);
    if (!locked) out += disc(left + (width * share) / 100, top + step - 14, 6, TITLE);
  }
  return out;
}

function listCard(f: Frame): string {
  const { w, h, card: c, tone } = f;
  let out = context(f, c.label, w - (f.narrow ? 36 : 50)) + symbol(f, "agents", w - 28, 4, 20) + txt(10, 39, w - 20, 18, TITLE, c.value);
  if (f.low) return out + txt(10, 59, w - 20, 12, SUB, c.sub);
  const fits = Math.min(c.rows.length, Math.floor((h - 50) / 19));
  for (let i = 0; i < fits; i += 1) {
    const base = 62 + i * 19;
    const state = f.narrow ? 0 : 76;
    out += disc(14, base - 4, 3, tone) + txt(24, base, w - 34 - state, 12, TITLE, c.rows[i].label)
      + (state ? txt(w - state - 8, base, state, 12, SUB, c.rows[i].text, "right") : "");
  }
  return fits ? out : out + txt(10, 60, w - 20, 12, SUB, c.sub);
}

/** Linha com nome, porcentagem e barra, usada nas cotas e nos medidores estreitos. */
const shareRow = (f: Frame, top: number, name: string, value: number, thick: number, tone: string): string =>
  txt(10, top + 10, f.w - 60, 12, TITLE, name) + txt(f.w - 50, top + 10, 40, 12, SUB, `${value}%`, "right")
  + bar(10, top + 14, f.w - 20, thick, value, tone);

function quotasCard(f: Frame): string {
  const { w, h, card: c } = f;
  const tones = [VIOLET, MINT, CORAL];
  let out = context(f, c.label, w - 20);
  const count = Math.min(c.rows.length, 3);
  if (!count) return out + txt(10, 42, w - 20, 14, SUB, "Sem cotas");
  if (f.narrow) {
    const step = f.low ? 22 : Math.min(34, Math.floor((h - 28) / count));
    const fits = f.low ? Math.min(count, 2) : count;
    for (let i = 0; i < fits; i += 1) out += shareRow(f, 23 + i * step, c.rows[i].label, c.rows[i].value, 4, tones[i]);
    return out;
  }
  if (!f.low) out += txt(w - 90, 17, 80, 12, SUB, c.sub, "right");
  const column = Math.floor((w - 12) / count);
  const radius = f.low ? 18 : Math.min(Math.floor(column / 2) - 8, Math.floor((h - 72) / 2), 44);
  const cy = f.low ? 40 : 28 + radius + Math.floor((h - 72 - 2 * radius) / 2);
  for (let i = 0; i < count; i += 1) {
    const cx = 6 + column * i + Math.floor(column / 2);
    const under = f.low ? 68 : cy + radius + 17;
    out += ring(cx, cy, radius, f.low ? 4 : 6, c.rows[i].value, tones[i])
      + txt(cx - radius, cy + 5, radius * 2, radius > 26 ? 18 : 12, TITLE, `${c.rows[i].value}%`, "center")
      + txt(cx - Math.floor(column / 2) + 2, under, column - 4, 12, TITLE, c.rows[i].label, "center")
      + (f.low ? "" : txt(cx - Math.floor(column / 2) + 2, under + 15, column - 4, 12, SUB, c.rows[i].text, "center"));
  }
  return out;
}

function metersCard(f: Frame): string {
  const { w, h, card: c } = f;
  const tones = [VIOLET, MINT, BLUE, LEAF, SOLAR];
  let out = context(f, c.label, w - 20);
  if (f.narrow) {
    const fits = f.low ? 2 : Math.min(c.rows.length, Math.floor((h - 26) / 24));
    for (let i = 0; i < fits && i < c.rows.length; i += 1) {
      out += shareRow(f, 22 + i * (f.low ? 23 : 24), c.rows[i].label, c.rows[i].value, 4, tones[i % 5]);
    }
    return out;
  }
  const fits = Math.min(c.rows.length, f.low ? 2 : 5);
  const step = f.low ? 22 : Math.floor((h - 30) / Math.max(fits, 1));
  for (let i = 0; i < fits; i += 1) {
    const middle = 26 + i * step + Math.floor(step / 2);
    const thick = h > 160 ? 9 : 7;
    out += txt(10, middle + 4, 46, 12, TITLE, c.rows[i].label)
      + bar(60, middle - Math.floor(thick / 2), w - 112, thick, c.rows[i].value, tones[i % 5])
      + txt(w - 48, middle + 4, 38, 12, SUB, `${c.rows[i].value}%`, "right");
  }
  return out;
}

function calendarCard(f: Frame): string {
  const { w, h, card: c, tone } = f;
  if (!c.rows.length) return context(f, c.label, w - 20);
  // Com a semana na segunda, a primeira coluna anda um dia.
  const shift = (c.rows[0].flags ?? 0) & 1;
  const first = (Number(c.rows[0].label) + 6 * shift) % 7;
  const today = c.rows[0].value;
  const days = Number(c.rows[0].text);
  const day = String(today);
  if (f.low && f.narrow) return context(f, c.sub, w - 16) + headline(8, 48, w - 16, 28, day)[0] + txt(8, 64, w - 16, 12, tone, c.value);
  if (f.low) {
    const [number, used] = headline(14, 52, 80, 44, day);
    const left = 14 + used + 14;
    return number + txt(left, 32, w - left - 10, 18, TITLE, c.sub) + txt(left, 52, w - left - 10, 12, tone, c.value);
  }
  if (f.narrow) {
    return context(f, c.sub, w - 16) + headline(8, Math.floor(h / 2) + 26, w - 16, 68, day, "center")[0]
      + txt(8, h - 14, w - 16, 12, tone, c.value, "center");
  }
  let out = txt(10, 18, w - 90, 14, TITLE, c.value) + txt(w - 80, 18, 70, 12, tone, c.sub, "right");
  const column = Math.floor((w - 16) / 7);
  const left = Math.floor((w - column * 7) / 2);
  const rowH = Math.floor((h - 40) / Math.floor((first + days + 6) / 7));
  const initials = ["D", "S", "T", "Q", "Q", "S", "S"];
  initials.forEach((_, i) => {
    out += txt(left + i * column, 34, column, 12, CONTEXT, initials[(i + shift) % 7], "center");
  });
  for (let d = 1; d <= days; d += 1) {
    const slot = first + d - 1;
    const cx = left + (slot % 7) * column, cy = 38 + Math.floor(slot / 7) * rowH + Math.floor(rowH / 2);
    if (d === today) {
      const half = Math.min(9, Math.floor(rowH / 2));
      out += rect(cx + Math.floor(column / 2) - 11, cy - half, cx + Math.floor(column / 2) + 11, cy + half, 6, tone);
    }
    out += txt(cx, cy + 4, column, 12, d === today ? "#101114" : TITLE, String(d), "center");
  }
  return out;
}

function forecastCard(f: Frame): string {
  const { w, h, card: c } = f;
  let out = context(f, c.label, w - 20);
  if (!c.rows.length) return out + txt(10, 42, w - 20, 14, SUB, "Sem previsão");
  if (f.narrow && !f.low) {
    const fits = Math.min(c.rows.length, Math.floor((h - 26) / 30));
    const step = Math.floor((h - 26) / fits);
    for (let i = 0; i < fits; i += 1) {
      const middle = 24 + i * step + Math.floor(step / 2);
      out += txt(8, middle + 4, 40, 12, SUB, c.rows[i].label) + symbol(f, c.rows[i].text, 46, middle - 12, 24)
        + txt(70, middle + 5, w - 78, 14, TITLE, `${c.rows[i].value}°`, "right");
    }
    return out;
  }
  if (!f.low) out += txt(10, 38, w - 20, 14, TITLE, c.value);
  const columns = Math.min(c.rows.length, Math.floor((w - 12) / 42));
  const column = Math.floor((w - 12) / columns);
  const size = f.low ? 22 : Math.min(column - 8, h > 160 ? 56 : 40);
  const top = f.low ? 31 : 44 + Math.floor((h - 44 - (size + 38)) / 2) + 14;
  for (let i = 0; i < columns; i += 1) {
    const left = 6 + i * column;
    out += txt(left, top - 2, column, 12, SUB, c.rows[i].label, "center")
      + symbol(f, c.rows[i].text, left + Math.floor((column - size) / 2), top, size)
      + txt(left, top + size + (f.low ? 13 : 20), column, f.low ? 14 : 18, TITLE, `${c.rows[i].value}°`, "center");
  }
  return out;
}

function infoCard(f: Frame): string {
  const { w, h, card: c } = f;
  if (f.low && f.narrow) {
    return context(f, c.label, w - 36) + symbol(f, c.icon, w - 28, 4, 20) + text2(8, 36, w - 16, 15, 14, TITLE, c.value)[0]
      + txt(8, 65, w - 16, 12, SUB, c.sub);
  }
  if (f.low) {
    const left = 70, room = w - left - 10;
    return symbol(f, c.icon, 10, 12, 48) + context(f, c.label, room, left) + txt(left, 40, room, 18, TITLE, c.value)
      + txt(left, 59, room, 12, SUB, c.sub);
  }
  const side = Math.min(w - 40, h - 96);
  const [title, lines] = text2(10, h - 46, w - 20, 18, f.narrow ? 14 : 18, TITLE, c.value);
  return context(f, c.label, w - 20) + symbol(f, c.icon, f.narrow ? Math.floor((w - side) / 2) : w - side - 12, 24, side)
    + title + txt(10, h - 46 + lines * 18, w - 20, 12, SUB, c.sub);
}

/** Foto no cartão inteiro, com a legenda embaixo. Sem imagem, mostra o aviso (igual a `photo_card` no firmware). */
function photoCard(f: Frame): string {
  const { w, h, card: c } = f;
  if (!c.art) return infoCard(f);
  return cover(f, 1, 1, w - 2, h - 2, 13) + (c.value
    ? rect(1, h - 27, w - 1, h - 1, 13, "#000", 'opacity="0.6"') + txt(10, h - 9, w - 20, 12, TITLE, c.value) : "");
}

const PAINTERS: Readonly<Record<string, (f: Frame) => string>> = {
  media: mediaCard, photo: photoCard, time: timeCard, weather: weatherCard, chart: chartCard, volume: volumeCard, timer: timerCard,
  list: listCard, quotas: quotasCard, meters: metersCard, calendar: calendarCard, forecast: forecastCard, keys: keysCard, levels: levelsCard,
};

/** Desenho completo de um bloco `bw×bh`. `id` distingue os recortes de capa entre blocos. */
export function renderBoardTileInner(card: BoardCard, bw: number, bh: number, id = "b", now: number = Date.now()): string {
  const w = bw * 116 - 6;
  const h = bh * 77 - 5;
  const f: Frame = {
    w, h, low: bh === 1, narrow: bw === 1, id: id.replace(/[^A-Za-z0-9_-]/g, "_"), card, tone: toneOf(card), now, bw, bh,
  };
  const frame = `<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="14" fill="${BG}" stroke="${LINE}"/>`;
  return `<svg class="gh-board-card" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" data-kind="${escapeHubHtml(card.kind)}" data-value="${escapeHubHtml(card.value)}" aria-hidden="true">${frame}${(PAINTERS[card.kind] ?? infoCard)(f)}</svg>`;
}
