/** Arte do Diabrete (mascote dos agentes) em SVG de pixels, portada do preview v14 do ESP32 Deck. */

/** Silhuetas por porte. Letras: O corpo, L barriga de brasa, W asa, S ponta da cauda, T cauda. */
const BODIES: Record<"baby" | "kid" | "big", string[]> = {
  baby: ["", "", "", "", "", "", "", ".....OOOOOO", "....OOOOOOOO", "...WOOOOOOOOW", "..WWOOOLLOOOWW", "....OOLLLLOO..T", "....OO....OO.TT."],
  kid: ["", "", "", "", "", "", "....OOOOOOOO", "...OOOOOOOOOO", ".W.OOOOOOOOOO.W.", ".WWOOOOOOOOOOWW.", "WWWOOOLLLLOOOWWS", "...OOLLLLLLOO..T", "....OO....OO.TT."],
  big: ["", "", "", ".W............W.", ".WW..........WW.", "WWWOOOOOOOOOOWWW", ".WOOOOOOOOOOOOW.", "..OOOOOOOOOOOO..", ".OOOOOOOOOOOOOO.", "OOOOOOOOOOOOOOOO", ".OOOOLLLLLLOOOOS", "..OOOLLLLLLOOO.T", "...OO......OO.TT"],
};
/** Coração do ovo (X corpo, H brilho, D veia escura). */
const HEART = ["", "", "", "", "...XXXX..XXXX...", "..XXXXXXXXXXXX..", "..XHHXXXXXXXXX..", "..XHXXXDXXXXXX..", "...XXXXXDXXXX...", "....XXXXXXXX....", ".....XXXXXX.....", "......XXXX......", ".......XX......."];
/** Cores dos chapéus (8). O índice vem do hash do nome do projeto. */
const HAT_COLORS = ["#4fc1b0", "#6e8fe0", "#e8bd4d", "#6cc46a", "#a98be0", "#e98fb3", "#efeae0", "#5cc7dc"];
/** Formas de chapéu: retângulos [x, y, largura, altura] relativos ao topo da cabeça. */
const HATS: number[][][] = [
  [[4, -1, 8, 2], [5, -2, 6, 1], [0, 0, 5, 1]],
  [[3, 0, 10, 1], [4, -2, 8, 2], [7, -3, 2, 1]],
  [[2, 0, 12, 1], [5, -1, 6, 1], [6, -3, 4, 2], [8, -4, 2, 1]],
  [[4, -1, 8, 2], [4, -3, 2, 2], [7, -3, 2, 2], [10, -3, 2, 2]],
  [[3, 0, 10, 1], [5, -4, 6, 4]],
  [[3, -1, 10, 1], [2, 0, 2, 4], [12, 0, 2, 4]],
  [[4, 0, 8, 1], [3, -3, 10, 3], [4, -4, 2, 1], [10, -4, 2, 1]],
  [[4, -1, 8, 2], [7, -2, 2, 1], [3, -3, 4, 1], [9, -3, 4, 1]],
];
/** Marcas por pose, em pontos "x,y" à direita do mascote. */
const FX: Record<string, string> = {
  wait: "14,0 15,0 16,0 16,1 16,2 15,3 15,5",
  err: "16,0 16,1 16,2 16,3 16,5",
  idle: "14,2 15,2 16,2 15,3 14,4 15,4 16,4 17,-1 18,-1 17,0 18,0",
  read: "14,1 15,1 13,2 16,2 13,3 16,3 14,4 15,4 16,5 17,6",
  bash: "13,1 14,2 15,3 14,4 13,5 16,5 17,5",
  think: "14,4 15,2 16,2 17,0 18,0 17,-1 18,-1",
  web: "14,0 15,0 13,1 15,1 17,1 13,2 14,2 15,2 16,2 17,2 13,3 15,3 17,3 14,4 15,4 16,4",
  plan: "13,0 15,0 16,0 17,0 13,2 15,2 16,2 17,2 13,4 15,4 16,4 17,4",
  compact: "14,6 15,6 16,6 17,6 14,8 15,8 16,8 17,8",
  hungry: "15,0 16,0 14,1 15,1 17,1 14,2 16,2 17,2 15,3 16,3",
  run: "14,3 16,3 18,3",
  party: "15,0 15,1 15,2 15,3 15,4 15,5 15,6 16,0 17,1 18,0 16,2 17,2",
};
/** Paleta por degrau de nível: [corpo, barriga/brasa, asa]. */
const TIER_PALETTE = [
  ["#cc8b7e", "#e9b5a3", "#7c5b5a"],
  ["#b99389", "#e4cbc2", "#7c5b5a"],
  ["#a8635a", "#d19286", "#765453"],
  ["#974dad", "#d664ca", "#544187"],
  ["#c93a4b", "#f5533d", "#912b2e"],
];

/** Hash FNV-1a de 32 bits.
 * @param text Texto (nome do projeto).
 */
export function fnv(text: string): number {
  let hash = 2166136261;
  for (const ch of text) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619) >>> 0;
  return hash;
}

/** Opções do desenho do Diabrete. */
export interface DiabreteOptions {
  /** Nome do projeto; define chapéu e cor. */
  folder?: string;
  /** Pose (chave de FX, "idle" ou "none"). */
  pose?: string;
  /** Nível; define porte e aura (0 = ovo). */
  level?: number;
  /** Corpo escuro, para fundos claros. */
  ink?: boolean;
  /** Hibernando no gelo (sem corações). */
  frozen?: boolean;
}

/**
 * Desenha o Diabrete em SVG: corpo carmim com chifres, asas, cauda e chapéu do projeto.
 * @param options Opções do desenho.
 * @returns Marcação SVG (só números e cores fixas, sem texto vindo de fora).
 */
export function diabreteSvg({ folder = "", pose = "none", level = 12, ink = false, frozen = false }: DiabreteOptions = {}): string {
  const cell = new Map<string, string>();
  const put = (x: number, y: number, color: string): void => void cell.set(`${x},${y}`, color);
  const tier = level < 1 ? -1 : level >= 40 ? 4 : level >= 30 ? 3 : level >= 20 ? 2 : level >= 10 ? 1 : 0;
  const palette = TIER_PALETTE[Math.max(0, tier)];
  const body = ink ? "#140a05" : frozen ? "#9fd3ee" : pose === "err" ? "#9aa3b5" : palette[0];
  let aura = "";
  let head = 5;
  if (level < 1) {
    HEART.forEach((row, y) =>
      [...row].forEach((ch, x) => {
        if (ch !== ".") put(x, y, ink ? "#140a05" : ch === "H" ? "#ff7a8a" : ch === "D" ? "#7a0f2a" : "#c4122f");
      }),
    );
  } else {
    const rows = BODIES[tier === 0 ? "baby" : tier === 1 ? "kid" : "big"];
    const pale = ink || frozen || pose === "err";
    rows.forEach((row, y) =>
      [...row].forEach((ch, x) => {
        if (ch === ".") return;
        if (tier === 0 && (ch === "W" || ch === "S" || ch === "T")) return;
        put(x, y, ch === "L" && !pale ? palette[1] : ch === "W" && !pale ? palette[2] : ch === "S" && !pale ? "#ffb347" : body);
      }),
    );
    head = tier === 0 ? 7 : tier === 1 ? 6 : 5;
    const eye = ink ? "#ff5a1f" : pose === "err" ? "#2a0a0a" : pose === "idle" || frozen ? "#3a0610" : "#ffe27a";
    const mouth = ink ? "#ff5a1f" : "#3a0610";
    const ey = tier === 0 ? 9 : 8;
    for (const x of [5, 10]) {
      if (pose === "idle" || frozen) {
        put(x, ey, eye);
        put(x + (x < 8 ? 1 : -1), ey, eye);
      } else if (pose === "err") {
        for (const [dx, dy] of [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]]) put(x + dx, ey + dy, eye);
      } else if (pose === "party") {
        put(x, ey - 1, eye);
        put(x - 1, ey, eye);
        put(x + 1, ey, eye);
      } else {
        put(x, ey - 1, eye);
        put(x, ey, eye);
      }
    }
    if (pose === "hungry") {
      put(7, ey + 1, mouth);
      put(8, ey + 1, mouth);
    }
    if (tier >= 1 && folder) {
      const h = fnv(folder);
      const shape = HATS[h % 8];
      const color = ink ? "#e8bd4d" : HAT_COLORS[(h >>> 8) % 8];
      for (const [x, y, w, t] of shape) for (let i = 0; i < w; i++) for (let j = 0; j < t; j++) put(x + i, head + y + j, color);
    }
  }
  if (level >= 1) {
    const [l, r] = tier === 0 ? [5, 10] : [4, 11];
    const horn = ink ? "#140a05" : frozen ? "#cdeafa" : "#f3e3b8";
    const tip = ink ? "#140a05" : frozen ? "#eaf6fd" : "#fff6dc";
    const horns: [number, number, string][] =
      tier === 0
        ? [[l, head - 1, horn], [r, head - 1, horn]]
        : [[l, head - 1, horn], [l, head - 2, horn], [l - 1, head - 3, tip], [r, head - 1, horn], [r, head - 2, horn], [r + 1, head - 3, tip]];
    for (const [x, y, c] of horns) put(x, y, c);
  }
  const edge: string[] = [];
  if (!ink) {
    for (const key of cell.keys()) {
      const [x, y] = key.split(",").map(Number);
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const near = `${x + a},${y + b}`;
        if (!cell.has(near)) edge.push(near);
      }
    }
  }
  if (level >= 20) {
    const c = level >= 40 ? "#ffb81f" : level >= 30 ? "#45a9f5" : "#ffe08a";
    const spots = [[-1, 7], [-1, 8], [-1, 9], [0, 5], [1, 3], [2, 2], [2, 3], [4, 1], [11, 1], [13, 2], [13, 3], [14, 4], [15, 5], [16, 7], [16, 8], [16, 9], [0, 12], [15, 12]];
    for (const [x, y] of spots) aura += `<rect x="${x}" y="${y}" width="1.05" height="2" fill="${c}"/>`;
  }
  const rect = (key: string, color: string): string => {
    const [x, y] = key.split(",");
    return `<rect x="${x}" y="${y}" width="1.05" height="1.05" fill="${color}"/>`;
  };
  const markColor = ink ? "#140a05" : pose === "hungry" ? "#e0a25c" : pose === "err" ? "#ff8272" : "#efeae0";
  const mark = (FX[pose] ?? "").split(" ").filter(Boolean).map((k) => rect(k, markColor)).join("");
  const ice = frozen ? `<rect x="-1" y="2" width="18" height="13" fill="#9fd3ee" opacity=".28"/>` : "";
  const bobClass = pose === "idle" || frozen ? "" : "bob";
  return (
    `<svg class="pet" viewBox="-3 -3 23 18" shape-rendering="crispEdges" aria-hidden="true">` +
    `<g class="aura">${aura}</g><g class="${bobClass}">${edge.map((k) => rect(k, "#000")).join("")}${[...cell].map(([k, c]) => rect(k, c)).join("")}</g>` +
    `<g class="fx">${mark}</g>${ice}</svg>`
  );
}
