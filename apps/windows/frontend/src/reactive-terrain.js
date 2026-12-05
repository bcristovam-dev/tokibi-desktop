// @ts-check

import { projectLagoonCoast } from "./lagoon-shore.js";

/** @typedef {{x: number, y: number}} Point */
/** @typedef {import("./scene-motion.js").PaintedScene} PaintedScene */
/** @typedef {{left: number, top: number, right: number, bottom: number}} IconRect */
/** @typedef {{key: string, x: number, y: number, points: Point[], opacity: number, lights: number}} Platform */
/** @typedef {{from: Platform, to: Platform, started: number, duration: number}} Transition */

const EDGES = 40;
const FRAME_INTERVAL = 42;
const MAX_WIDTH = 1152;
const MAX_HEIGHT = 648;
const cloudTexture = new URL("./assets/lagoon-clouds.png", import.meta.url).href;
const cloudSprites = [
  { left: 0, top: 312, width: 256, height: 166 },
  { left: 0, top: 167, width: 384, height: 144 },
  { left: 0, top: 0, width: 512, height: 165 },
];
const palettes = {
  sanctuary: {
    texture: new URL("./assets/sanctuary-stone.jpg", import.meta.url).href,
    rocks: ["#30494b", "#3c5657", "#4c6560", "#425d60", "#566c68"],
    accent: "#8293659c", facet: "#a7b49c58", shadedRock: "#071e2a62",
    depth: "#176c7045", outerRim: "#66c6ba0c", innerRim: "#74cfc525", wall: "#162d35",
    light: "#c3f3ff", glow: "#58cbe477", transparentGlow: "#50c8e000", core: "#bff6fc",
    wash: ["#89a89321", "#183d451b", "#061e2c70"],
    fallback: ["#4d6967", "#2a4348", "#203943"], stroke: "#72958b42",
  },
  cloister: {
    texture: new URL("./assets/cloister-stone.jpg", import.meta.url).href,
    rocks: ["#3a343b", "#51464a", "#524b53", "#65535a", "#726263"],
    accent: "#984853a0", facet: "#d0b6a761", shadedRock: "#1c101969",
    depth: "#140b17a5", outerRim: "#100c1624", innerRim: "#5c354848", wall: "#1e151f",
    light: "#ffe1af", glow: "#d5935785", transparentGlow: "#b44a3600", core: "#ffdeb0",
    wash: ["#ac795c25", "#4f24393a", "#1b102779"],
    fallback: ["#56505a", "#413744", "#2b2232"], stroke: "#94597161",
  },
  "polar-village": {
    texture: new URL("./assets/virada-calcada.jpg", import.meta.url).href,
    rocks: ["#9b8269", "#c2a17b", "#746052", "#b19273", "#dab793"],
    accent: "#ffe1a1aa", facet: "#e6bc9177", shadedRock: "#35242670",
    depth: "#10252985", outerRim: "#d5b89021", innerRim: "#dcb38445", wall: "#4a3932",
    light: "#fff0c7", glow: "#e6a65d88", transparentGlow: "#d9883a00", core: "#fff1ce",
    wash: ["#715e4630", "#302d2c50", "#252a2b80"],
    fallback: ["#8a7259", "#6b5749", "#4c4039"], stroke: "#e8bd9166",
  },
};
/** @typedef {typeof palettes.sanctuary} TerrainPalette */

/** @param {Point} a @param {Point} b @param {Point} c */
const turn = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
/** @param {number} a @param {number} b @param {number} t */
const lerp = (a, b, t) => a + (b - a) * t;
/** @param {number} x @param {number} y */
const noise = (x, y) => ((Math.imul(x + 781, 83492791) ^ Math.imul(y + 363, 19349663)) >>> 0) % 977 / 977;

/** @param {Point[]} points */
function hull(points) {
  points.sort((a, b) => a.x - b.x || a.y - b.y);
  /** @param {Point[]} ordered */
  function half(ordered) {
    /** @type {Point[]} */
    const edge = [];
    for (const point of ordered) {
      while (edge.length > 1 && turn(edge[edge.length - 2], edge[edge.length - 1], point) <= 0) edge.pop();
      edge.push(point);
    }
    return edge.slice(0, -1);
  }
  return [...half(points), ...half(points.reverse())];
}

/** @param {IconRect[]} icons @param {number} margin @param {string} key @returns {Platform} */
function makePlatform(icons, margin, key) {
  const pad = margin + 12;
  const corners = icons.flatMap(({ left, top, right, bottom }) => [
    { x: left - pad, y: top }, { x: left, y: top - pad },
    { x: right, y: top - pad }, { x: right + pad, y: top },
    { x: right + pad, y: bottom }, { x: right, y: bottom + pad },
    { x: left, y: bottom + pad }, { x: left - pad, y: bottom },
  ]);
  const outline = hull(corners);
  const x = icons.reduce((sum, icon) => sum + (icon.left + icon.right) / 2, 0) / icons.length;
  const y = icons.reduce((sum, icon) => sum + (icon.top + icon.bottom) / 2, 0) / icons.length;
  const points = Array.from({ length: EDGES }, (_, i) => {
    const angle = (i / EDGES - 0.25) * Math.PI * 2;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    let distance = Infinity;
    for (let j = 0; j < outline.length; j++) {
      const a = outline[j], b = outline[(j + 1) % outline.length];
      const ex = b.x - a.x, ey = b.y - a.y;
      const projection = dy * ex - dx * ey;
      if (projection >= -0.0001) continue;
      distance = Math.min(distance, ((a.x - x) * ey - (a.y - y) * ex) / -projection);
    }
    const weathering = Math.sin(angle * 5 + .55) * 3.8 + Math.sin(angle * 9 - 1) * 2.7;
    const radius = distance + weathering + noise(i, 3) * 4;
    return { x: x + dx * radius, y: y + dy * radius };
  });
  return { key, x, y, points, opacity: 1, lights: icons.length >= 4 ? 2 : icons.length >= 2 ? 1 : 0 };
}

/** @param {CanvasRenderingContext2D} ctx @param {Point[]} points @param {number} [offset] */
function trace(ctx, points, offset = 0) {
  ctx.beginPath();
  const first = points[0], last = points[points.length - 1];
  ctx.moveTo((first.x + last.x) / 2, (first.y + last.y) / 2 + offset);
  for (let i = 0; i < points.length; i++) {
    const current = points[i], next = points[(i + 1) % points.length];
    ctx.quadraticCurveTo(current.x, current.y + offset, (current.x + next.x) / 2, (current.y + next.y) / 2 + offset);
  }
  ctx.closePath();
}

/** @param {CanvasRenderingContext2D} ctx @param {Point} point @param {number} opacity @param {TerrainPalette} palette */
function drawLantern(ctx, point, opacity, palette) {
  const { x, y } = point;
  ctx.save();
  ctx.globalAlpha *= opacity;
  drawRock(ctx, x, y + 2, 8, .6, palette);
  ctx.fillStyle = palette.wall;
  ctx.fillRect(x - 3.5, y - 5, 7, 7);
  const glow = ctx.createRadialGradient(x, y - 3, 1, x, y - 3, 15);
  glow.addColorStop(0, palette.light);
  glow.addColorStop(0.3, palette.glow);
  glow.addColorStop(1, palette.transparentGlow);
  ctx.fillStyle = glow;
  ctx.fillRect(x - 15, y - 18, 30, 30);
  ctx.fillStyle = palette.core;
  if (palette === palettes.cloister) {
    ctx.beginPath();
    ctx.ellipse(x, y - 3, 1.5, 2.5, .2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillRect(x - 1.5, y - 5, 3, 4);
  }
  ctx.restore();
}

/** @param {CanvasRenderingContext2D} ctx @param {number} x @param {number} y @param {number} size @param {number} variant @param {TerrainPalette} palette */
function drawRock(ctx, x, y, size, variant, palette) {
  ctx.beginPath();
  ctx.moveTo(x - size, y + size * .14);
  ctx.lineTo(x - size * .53, y - size * (.44 + variant * .17));
  ctx.lineTo(x + size * (.12 + variant * .35), y - size * .52);
  ctx.lineTo(x + size * .84, y - size * .21);
  ctx.lineTo(x + size, y + size * .28);
  ctx.lineTo(x + size * .21, y + size * .71);
  ctx.lineTo(x - size * .68, y + size * .53);
  ctx.closePath();
  ctx.fillStyle = palette.rocks[Math.floor(variant * palette.rocks.length)];
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x - size * .92, y + size * .14);
  ctx.lineTo(x + size * .05, y + size * .30);
  ctx.lineTo(x + size * .94, y + size * .26);
  ctx.lineTo(x + size * .21, y + size * .70);
  ctx.lineTo(x - size * .68, y + size * .51);
  ctx.fillStyle = palette.shadedRock;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x - size * .68, y - size * .24);
  ctx.lineTo(x - size * .33, y - size * .44);
  ctx.lineTo(x + size * .37, y - size * .38);
  ctx.strokeStyle = variant > .78 ? palette.accent : palette.facet;
  ctx.lineWidth = Math.max(.6, size * .11);
  ctx.stroke();
}

/** @param {CanvasRenderingContext2D} ctx @param {Platform} platform @param {CanvasPattern | null} pattern @param {TerrainPalette} palette */
function drawPlatform(ctx, { x, y, points, opacity, lights }, pattern, palette) {
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.lineJoin = "round";
  trace(ctx, points, 7);
  ctx.fillStyle = palette.depth;
  ctx.fill();
  ctx.strokeStyle = palette.outerRim;
  ctx.lineWidth = 29;
  ctx.stroke();
  ctx.strokeStyle = palette.innerRim;
  ctx.lineWidth = 15;
  ctx.stroke();
  trace(ctx, points, 4);
  ctx.fillStyle = palette.wall;
  ctx.fill();

  const left = Math.min(...points.map(p => p.x));
  const right = Math.max(...points.map(p => p.x));
  const top = Math.min(...points.map(p => p.y));
  const bottom = Math.max(...points.map(p => p.y));
  trace(ctx, points);
  const surface = ctx.createLinearGradient(left, top, right, bottom);
  if (pattern) {
    // A local origin keeps the pattern attached to the moving platform.
    pattern.setTransform(new DOMMatrix([.76, 0, 0, .76, x - 101, y - 133]));
    ctx.fillStyle = pattern;
    ctx.fill();
  }
  const colors = pattern ? palette.wash : palette.fallback;
  surface.addColorStop(0, colors[0]);
  surface.addColorStop(.5, colors[1]);
  surface.addColorStop(1, colors[2]);
  ctx.fillStyle = surface;
  ctx.fill();
  ctx.strokeStyle = palette.stroke;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  for (let i = 0; i < points.length; i += 2) {
    const a = points[i], b = points[(i + 1) % points.length];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length < 3) continue;
    const nx = -(b.y - a.y) / length, ny = (b.x - a.x) / length;
    const shade = noise(i, 17);
    const px = (a.x + b.x) / 2;
    const py = (a.y + b.y) / 2;
    if (shade > .23) drawRock(ctx, px + nx * 2, py + ny * 2, 3 + shade * 7, shade, palette);
    if (i % 4 === 0 && shade > .55) {
      ctx.save();
      ctx.globalAlpha *= .65;
      drawRock(ctx, px - nx * 10, py - ny * 10 + 3, 2 + shade * 4, noise(i, 6), palette);
      ctx.restore();
    }
  }
  if (lights > 0) drawLantern(ctx, points[6], Math.min(1, lights), palette);
  if (lights > 1) drawLantern(ctx, points[27], lights - 1, palette);
  ctx.restore();
}

/**
 * Desenha um cordão de luz sobre a borda superior do grupo sem atravessar os ícones.
 * @param {CanvasRenderingContext2D} ctx Contexto em pixels de layout já configurado com a opacidade do grupo.
 * @param {Point[]} points Contorno ordenado do grupo, começando pelo topo.
 */
function drawSaoPauloCord(ctx, points) {
  const corner = EDGES / 4 - 1;
  const edge = [...points.slice(EDGES - corner), ...points.slice(0, corner + 1)];
  const first = edge[0];
  const knots = [first];
  let previous = first;
  let cordLength = 0;
  ctx.beginPath();
  ctx.moveTo(first.x, first.y - 1.5);

  // Mantém o fio e as lâmpadas sobre a mesma curva arredondada, de um ombro do grupo até o outro.
  for (let i = 1; i < edge.length - 1; i++) {
    const control = edge[i];
    const next = edge[i + 1];
    const end = { x: (control.x + next.x) / 2, y: (control.y + next.y) / 2 };
    ctx.quadraticCurveTo(control.x, control.y - 1.5, end.x, end.y - 1.5);
    // Amostra cada trecho para espaçar as lâmpadas pela distância percorrida no fio.
    for (let sample = 1; sample <= 3; sample++) {
      const t = sample / 3;
      const midX = lerp(previous.x, control.x, t);
      const midY = lerp(previous.y, control.y, t);
      const point = { x: lerp(midX, lerp(control.x, end.x, t), t), y: lerp(midY, lerp(control.y, end.y, t), t) };
      const last = knots[knots.length - 1];
      cordLength += Math.hypot(point.x - last.x, point.y - last.y);
      knots.push(point);
    }
    previous = end;
  }
  ctx.strokeStyle = "#a67b505c";
  ctx.lineWidth = 1.05;
  ctx.stroke();

  const spacing = Math.max(16, cordLength / 26);
  let gap = spacing / 2;
  let bulb = 0;
  // Avança em passos constantes e limita a quantidade mesmo para grupos que ocupem grande parte do desktop.
  for (let i = 1; i < knots.length && bulb < 26; i++) {
    const a = knots[i - 1], b = knots[i];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    // Pode haver várias lâmpadas em um único trecho comprido. O próximo trecho continua do último intervalo.
    while (gap < length && bulb < 26) {
      const x = lerp(a.x, b.x, gap / length);
      const y = lerp(a.y, b.y, gap / length);
      const coral = bulb % 6 === 4;
      const radius = coral ? 6 : 8;
      const halo = ctx.createRadialGradient(x, y, 0, x, y, radius);
      halo.addColorStop(0, coral ? "#f29675a1" : "#ffc774bf");
      halo.addColorStop(.36, coral ? "#df7c5848" : "#ec9b4b54");
      halo.addColorStop(1, "#ff9d4500");
      ctx.fillStyle = halo;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      ctx.fillStyle = coral ? "#ffd3ae" : "#fff0c6";
      ctx.beginPath();
      ctx.arc(x, y, coral ? 1.15 : 1.32, 0, Math.PI * 2);
      ctx.fill();
      bulb++;
      gap += spacing;
    }
    gap -= length;
  }
}

/**
 * Delimita os grupos de São Paulo com luz quente e sombra difusa sob os rótulos.
 * @param {CanvasRenderingContext2D} ctx Contexto em pixels de layout, restaurado antes de sair.
 * @param {Platform} platform Forma e opacidade interpoladas do grupo atual.
 */
function drawSaoPauloGroup(ctx, { points, opacity, lights }) {
  if (opacity <= 0) return;
  const top = Math.min(...points.map(point => point.y));
  const bottom = Math.max(...points.map(point => point.y));
  const shading = ctx.createLinearGradient(0, top, 0, bottom);
  shading.addColorStop(0, "#13152330");
  shading.addColorStop(.56, "#10121f67");
  shading.addColorStop(1, "#13152180");

  ctx.save();
  const cordOpacity = Math.min(1, lights);
  ctx.globalAlpha = opacity * (.68 + cordOpacity * .32);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  trace(ctx, points);
  const scale = ctx.getTransform().a;
  ctx.filter = `blur(${Math.max(2, scale * 8)}px)`;
  ctx.fillStyle = shading;
  ctx.fill();
  ctx.filter = "none";

  // Um ícone isolado recebe só a sombra. O fio surge aos poucos quando ele entra em um grupo.
  if (cordOpacity > 0) {
    ctx.globalAlpha = opacity * cordOpacity;
    const rim = ctx.createLinearGradient(0, top, 0, bottom);
    rim.addColorStop(0, "#e5b57b3f");
    rim.addColorStop(.55, "#d7a67414");
    rim.addColorStop(1, "#76809713");
    ctx.strokeStyle = rim;
    ctx.lineWidth = 1.0;
    ctx.stroke();
    drawSaoPauloCord(ctx, points);
  }
  ctx.restore();
}

/** @param {CanvasRenderingContext2D} ctx @param {Platform} platform */
function drawLagoonGround(ctx, {x, y, points, opacity}) {
  ctx.save();
  ctx.globalAlpha = opacity;
  const soil = ctx.createLinearGradient(x - 25, y - 45, x + 25, y + 50);
  soil.addColorStop(0, "#ecd3a960");
  soil.addColorStop(.43, "#7b634d3b");
  soil.addColorStop(1, "#38271983");
  trace(ctx, points, 4);
  ctx.fillStyle = "#3a301d4d";
  ctx.fill();
  trace(ctx, points);
  ctx.fillStyle = soil;
  ctx.fill();
  ctx.strokeStyle = "#f9e3b17a";
  ctx.lineWidth = 1.45;
  ctx.stroke();
  ctx.restore();
}

/** @param {CanvasRenderingContext2D} ctx @param {Platform} platform @param {HTMLImageElement} texture */
function drawLagoonCloud(ctx, { points, opacity }, texture) {
  const left = Math.min(...points.map(point => point.x));
  const right = Math.max(...points.map(point => point.x));
  const top = Math.min(...points.map(point => point.y));
  const bottom = Math.max(...points.map(point => point.y));
  const height = bottom - top + 20;
  const width = Math.max(right - left + 28, height * .88);
  const ratio = width / height;
  // Blend neighboring bank shapes as groups stretch during a drag.
  const compact = 1 - Math.min(1, Math.max(0, (ratio - 1.34) / .35));
  const wide = Math.min(1, Math.max(0, (ratio - 2.28) / .44));
  const weights = [compact, 1 - compact - wide, wide];
  const x = (left + right - width) / 2;
  const y = (top + bottom - height) / 2 + 2;

  ctx.save();
  for (let i = 0; i < cloudSprites.length; i++) {
    if (weights[i] <= 0) continue;
    const sprite = cloudSprites[i];
    ctx.globalAlpha = opacity * .82 * weights[i];
    ctx.drawImage(texture, sprite.left, sprite.top, sprite.width, sprite.height, x, y, width, height);
  }
  ctx.restore();
}

/** @param {Platform} platform @param {number} size */
function collapsed(platform, size) {
  const { x, y } = platform;
  return { ...platform, opacity: 0, lights: 0, points: platform.points.map(p => ({ x: lerp(x, p.x, size), y: lerp(y, p.y, size) })) };
}

/** @param {Transition} item @param {number} now */
function interpolate({ from, to, started, duration }, now) {
  const fraction = duration === 0 ? 1 : Math.min(1, (now - started) / duration);
  if (fraction >= 1) return to;
  const t = 1 - (1 - fraction) ** 2;
  return {
    key: to.key, x: lerp(from.x, to.x, t), y: lerp(from.y, to.y, t),
    opacity: lerp(from.opacity, to.opacity, t), lights: lerp(from.lights, to.lights, t),
    points: to.points.map((point, i) => ({ x: lerp(from.points[i].x, point.x, t), y: lerp(from.points[i].y, point.y, t) })),
  };
}

/** @param {IconRect[]} group @param {number} margin */
function geometryKey(group, margin) {
  return margin + ":" + group.map(({left, top, right, bottom}) => [left, top, right, bottom].join(",")).join(";");
}

/** @param {Transition[]} previous @param {IconRect[][]} groups @param {number} margin @param {number} now @param {number} duration */
function retarget(previous, groups, margin, now, duration) {
  const stable = new Map(previous.filter(item => item.to.opacity > 0).map(item => [item.to.key, item]));
  /** @type {Transition[]} */
  const kept = [];
  /** @type {Platform[]} */
  const newTargets = [];
  const used = new Set();
  for (const group of groups) {
    const key = geometryKey(group, margin);
    const match = stable.get(key);
    if (!match) {
      newTargets.push(makePlatform(group, margin, key));
      continue;
    }
    used.add(match);
    kept.push(duration ? match : { from: match.to, to: match.to, started: now, duration: 0 });
  }
  if (!duration) return [...kept, ...newTargets.map(to => ({ from: to, to, started: now, duration }))];

  const candidates = previous
    .filter(item => !used.has(item) && (item.to.opacity > 0 || now < item.started + item.duration))
    .map(item => ({ item, shape: interpolate(item, now) }));
  const limit = (100 + margin) ** 2;
  const pairs = [];
  for (const target of newTargets) {
    for (const candidate of candidates) {
      const gap = (target.x - candidate.shape.x) ** 2 + (target.y - candidate.shape.y) ** 2;
      if (gap <= limit) pairs.push({ target, candidate, gap });
    }
  }
  pairs.sort((a, b) => a.gap - b.gap);
  /** @type {Map<Platform, Platform>} */
  const matched = new Map();
  for (const { target, candidate } of pairs) {
    if (matched.has(target) || used.has(candidate.item)) continue;
    matched.set(target, candidate.shape);
    used.add(candidate.item);
  }
  const leaving = candidates.filter(({ item }) => !used.has(item)).map(({ item, shape }) =>
    item.to.opacity === 0 ? item : { from: shape, to: collapsed(shape, .72), started: now, duration }
  );
  return [
    ...leaving.slice(-48),
    ...kept,
    ...newTargets.map(to => ({ from: matched.get(to) ?? collapsed(to, .55), to, started: now, duration })),
  ];
}

/** @param {HTMLCanvasElement} canvas @param {Element} [art] */
export function createReactiveTerrain(canvas, art = canvas) {
  /** @type {Transition[]} */
  let transitions = [];
  let width = 0, height = 0, timer = 0, lastFrame = -Infinity;
  /** @type {HTMLImageElement | null} */
  let texture = null;
  /** @type {CanvasPattern | null} */
  let pattern = null;
  /** @type {PaintedScene | null} */
  let activeTheme = null;
  /** @type {ReturnType<typeof projectLagoonCoast> | null} */
  let shore = null;
  let palette = palettes.sanctuary;

  /** @param {string} url */
  function loadTexture(url) {
    if (texture) return;
    const source = new Image();
    texture = source;
    source.addEventListener("load", () => {
      if (texture === source && width && height) schedule();
    }, { once: true });
    source.src = url;
  }

  /** Atualiza o terreno temático e encerra o redesenho quando as transições estabilizam. */
  function draw() {
    timer = 0;
    const ctx = canvas.getContext("2d");
    if (!ctx || !width || !height) return;
    const now = performance.now();
    lastFrame = now;
    if (!shore && !pattern && texture?.naturalWidth) pattern = ctx.createPattern(texture, "repeat");
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    ctx.clearRect(0, 0, width, height);
    transitions = transitions.filter(item => item.to.opacity > 0 || now < item.started + item.duration);
    if (shore && transitions.length) {
      const platforms = transitions.map(item => interpolate(item, now));
      if (texture?.naturalWidth) {
        ctx.save();
        ctx.clip(shore.sea, "evenodd");
        for (const platform of platforms) drawLagoonCloud(ctx, platform, texture);
        ctx.restore();
      }
      ctx.save();
      ctx.clip(shore.land);
      for (const platform of platforms) drawLagoonGround(ctx, platform);
      ctx.restore();
    } else if (activeTheme === "natal-em-sao-paulo") {
      // O cordão acompanha uma forma por grupo, incluindo os grupos que estão desaparecendo após o arraste.
      for (const item of transitions) drawSaoPauloGroup(ctx, interpolate(item, now));
    } else {
      // Aplica o terreno mineral aos grupos dos demais cenários que usam a textura em repetição.
      for (const item of transitions) drawPlatform(ctx, interpolate(item, now), pattern, palette);
    }
    if (!document.hidden && transitions.some(item => now < item.started + item.duration)) schedule();
  }

  function schedule() {
    if (!timer) timer = window.setTimeout(draw, Math.max(0, FRAME_INTERVAL - (performance.now() - lastFrame)));
  }

  function clear() {
    window.clearTimeout(timer);
    timer = 0;
    transitions = [];
    pattern = null;
    texture = null;
    activeTheme = null;
    shore = null;
    if (width || height) {
      width = height = 0;
      canvas.width = canvas.height = 1;
    }
  }

  return {
    /**
     * Retargeta as formas com o layout de ícones e os recursos locais do ambiente.
     * @param {PaintedScene} theme ID da cena usada para selecionar a aparência do grupo.
     * @param {IconRect[][]} groups Retângulos em pixels de layout, agrupados pela proximidade dos ícones.
     * @param {number} w Largura visível em pixels de layout.
     * @param {number} h Altura visível em pixels de layout.
     * @param {number} margin Folga adicional em pixels de layout em torno dos ícones.
     * @param {boolean} animate Indica se o grupo pode interpolar a posição ou deve aparecer direto na posição final.
     * @param {boolean} [dragging] Usa duração mais curta durante o arraste.
     */
    update(theme, groups, w, h, margin, animate, dragging = false) {
      if (!w || !h) return;
      if (theme !== activeTheme) {
        clear();
        activeTheme = theme;
        if (theme !== "lagoon" && theme !== "natal-em-sao-paulo") palette = palettes[theme];
      }
      const now = performance.now();
      const resized = w !== width || h !== height;
      width = w;
      height = h;
      if (resized) {
        const scale = Math.min(1, MAX_WIDTH / w, MAX_HEIGHT / h);
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
      }
      const duration = !animate || document.hidden || resized ? 0 : dragging ? 105 : 320;
      const targets = groups.length <= 48 ? groups : [...groups].sort((a, b) => b.length - a.length).slice(0, 48);
      if (theme === "lagoon") {
        shore = projectLagoonCoast(art, canvas, w, h);
      }
      if (targets.length && theme !== "natal-em-sao-paulo") loadTexture(theme === "lagoon" ? cloudTexture : palette.texture);
      transitions = retarget(resized ? [] : transitions, targets, margin, now, duration);
      if (duration > 0) {
        schedule();
      } else {
        window.clearTimeout(timer);
        draw();
      }
    },
    clear,
  };
}
