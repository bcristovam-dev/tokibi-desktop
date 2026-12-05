// @ts-check

const WIDTH = 896;
const HEIGHT = 504;
const LAKE_TOP = .52 * HEIGHT;
const LAKE_WIDTH = .77 * WIDTH;
const TAU = 2 * Math.PI;
const LIGHT_CYCLE = 14;
const LIGHT_CYCLE_OFFSET = 2.6;
const STAR_PEAK = 4.36;
const lakeArtwork = new URL("./assets/sao-paulo-lago.png", import.meta.url).href;

/** Retângulo da pintura após o recorte, em pixels do canvas que recebe os efeitos. */
/** @typedef {{left: number, top: number, width: number, height: number}} ArtworkProjection */
/** Ponto nas coordenadas de referência de 896 × 504 usadas para desenhar sobre a pintura. */
/** @typedef {readonly [number, number]} Point */
/** Ponto amostrado de uma curva, com distância acumulada desde a entrada da via, em pixels de referência. */
/** @typedef {{x: number, y: number, distance: number}} RoadSample */

// Centro, altura e meia largura dos cordões, do pé da árvore até o topo.
const treeRings = [
  [493, 329, 67], [493, 283, 57], [492, 240, 47],
  [491, 201, 36], [491, 172, 27], [491, 145, 17],
];
const star = { x: 491, y: 101 };
const parkLights = [[406, 290], [642, 305], [738, 305], [827, 278], [697, 422]];
// Posições alinhadas ao cordão e à estrela da camada natal-em-sao-paulo-enfeites.png.
const facadeBulbs = [[168, 85.5], [176, 86], [184, 86], [191, 85.5]];
const facadeStar = { x: 343, y: 58 };
// Os pontos das extremidades dos cabos são locais da pintura, da torre ao tabuleiro da ponte.
const bridgeCables = [
  [685, 62, 615, 139], [687, 68, 631, 141], [689, 74, 646, 143],
  [705, 63, 773, 139], [703, 68, 759, 140], [701, 74, 744, 141],
];

/** @type {Array<[number, number, number, string]>} */
const reflectionGlints = [
  [262, 371, 10, "#ffc37c"], [340, 391, 12, "#ff96b9"], [387, 379, 14, "#ffcb88"],
  [441, 401, 16, "#ff9abb"], [483, 402, 19, "#ffd57c"], [494, 436, 20, "#ffe499"],
  [466, 469, 17, "#ffd7aa"], [505, 478, 24, "#ffba6d"], [548, 454, 18, "#ffc870"],
  [571, 408, 14, "#eb9cce"], [632, 439, 12, "#ffd7a5"], [646, 467, 12, "#ffbd6b"],
  [693, 174, 7, "#ffba72"],
];

/**
 * Amostra uma curva suave pelos pontos da via e mede o comprimento para o tráfego avançar a uma velocidade regular.
 * @param {Point[]} points Pontos consecutivos e distintos sobre a faixa, na ordem de circulação.
 * @returns {{samples: RoadSample[], length: number}} Pontos amostrados com distâncias e comprimento de ponta a ponta.
 */
function measureRoad(points) {
  /** @type {RoadSample[]} */
  const samples = [{ x: points[0][0], y: points[0][1], distance: 0 }];
  let length = 0;
  // Interpola entre pares vizinhos, usando os pontos de antes e depois para orientar a curva.
  for (let index = 0; index < points.length - 1; index++) {
    const [x, y] = points[index];
    const [endX, endY] = points[index + 1];
    const before = points[Math.max(0, index - 1)];
    const after = points[Math.min(points.length - 1, index + 2)];
    // Guarda oito posições por trecho e mede cada passo para poder percorrer a curva por distância.
    for (let step = 1; step <= 8; step++) {
      const t = step / 8;
      const t2 = t * t;
      const blend = t2 * (3 - 2 * t);
      const entrance = .42 * t * (1 - t) ** 2;
      const exit = -.42 * t2 * (1 - t);
      const px = x + (endX - x) * blend + (endX - before[0]) * entrance + (after[0] - x) * exit;
      const py = y + (endY - y) * blend + (endY - before[1]) * entrance + (after[1] - y) * exit;
      const previous = samples[samples.length - 1];
      length += Math.hypot(px - previous.x, py - previous.y);
      samples.push({ x: px, y: py, distance: length });
    }
  }
  return { samples, length };
}

/**
 * Localiza uma luz sobre a curva pela distância já percorrida.
 * @param {RoadSample[]} samples Pontos ordenados pela distância acumulada.
 * @param {number} distance Distância em pixels de referência, entre zero e o comprimento da via.
 * @returns {Point} Posição interpolada na pintura.
 */
function roadPosition(samples, distance) {
  let first = 0;
  let last = samples.length - 1;
  // Reduz o intervalo até encontrar as duas amostras vizinhas da distância pedida.
  while (last - first > 1) {
    const middle = Math.floor((first + last) / 2);
    if (samples[middle].distance < distance) first = middle;
    else last = middle;
  }
  const a = samples[first];
  const b = samples[last];
  const mix = (distance - a.distance) / (b.distance - a.distance);
  return [a.x + (b.x - a.x) * mix, a.y + (b.y - a.y) * mix];
}

const roads = [
  {
    ...measureRoad([[225, 133], [247, 149], [270, 163], [296, 175], [319, 183], [341, 189]]),
    period: 10, count: 5, hue: "#ffc27b", core: "#fff4d3",
  },
  {
    ...measureRoad([[582, 173], [588, 182], [602, 189], [620, 196], [646, 204], [675, 211], [710, 217]]),
    period: 12, count: 5, hue: "#ff643f", core: "#ffb394",
  },
  {
    ...measureRoad([[804, 140], [775, 140], [742, 142], [713, 145], [686, 148], [651, 143], [610, 138], [563, 131]]),
    period: 16, count: 7, hue: "#ffc37f", core: "#fff0cc",
  },
];

/**
 * Calcula o deslocamento lateral da água para uma profundidade contínua entre a margem e o primeiro plano.
 * @param {number} depth Fração vertical da camada do lago, entre zero e um.
 * @param {number} seconds Tempo animado da cena, em segundos.
 * @returns {number} Deslocamento horizontal em pixels de referência.
 */
function waveOffset(depth, seconds) {
  return depth ** .86 * (
    3.65 * Math.sin(depth * 26 - seconds * 1.46)
    + 1.18 * Math.sin(depth * 66 + seconds * .97)
  );
}

/**
 * Desloca as texturas dos reflexos dentro do recorte translúcido pré-preparado do lago.
 * @param {CanvasRenderingContext2D} ctx Contexto em pixels de referência, antes de misturar luz.
 * @param {HTMLImageElement} lake Recorte local da pintura, com transparência junto às margens.
 * @param {number} seconds Tempo animado da cena, em segundos.
 * @param {number} reflectedLight Intensidade da luz da estrela refletida na água, entre zero e um.
 */
function drawWater(ctx, lake, seconds, reflectedLight) {
  if (lake.naturalWidth) {
    const height = lake.naturalHeight;
    // A pintura QHD ainda fornece a maior parte do detalhe fino sob a textura animada.
    ctx.globalAlpha = .39;
    let left = waveOffset(0, seconds);
    // Inclina a faixa entre duas ondulações: a borda de baixo coincide com o começo da faixa seguinte.
    for (let row = 0; row < height; row += 6) {
      const y = Math.round(LAKE_TOP + row / height * (HEIGHT - LAKE_TOP));
      const end = Math.min(height, row + 6);
      const bottom = Math.round(LAKE_TOP + end / height * (HEIGHT - LAKE_TOP));
      const nextLeft = waveOffset(end / height, seconds);
      if (bottom > y) {
        const slope = (nextLeft - left) / (bottom - y);
        ctx.save();
        ctx.transform(1, 0, slope, 1, left - slope * y, 0);
        ctx.drawImage(lake, 0, row, lake.naturalWidth, end - row, 0, y, LAKE_WIDTH, bottom - y);
        ctx.restore();
      }
      left = nextLeft;
    }
  }

  ctx.globalCompositeOperation = "screen";
  ctx.lineWidth = .85;
  // Acrescenta brilhos estreitos em fases desencontradas a cada coluna iluminada da água.
  for (const [x, y, span, hue] of reflectionGlints) {
    const phase = (seconds * (.42 + y * .0003) + x * .039) % 1;
    const center = x + Math.sin(phase * TAU) * 4;
    const row = y + phase * 5;
    const half = span * (.18 + phase * .40);
    const fromTree = y > 385 ? Math.max(0, 1 - Math.abs(x - star.x) / 82) : 0;
    ctx.globalAlpha = Math.sin(phase * Math.PI) ** 2 * (.43 + reflectedLight * fromTree * .32);
    ctx.strokeStyle = hue;
    ctx.beginPath();
    ctx.moveTo(center - half, row);
    ctx.quadraticCurveTo(center, row + 1, center + half, row);
    ctx.stroke();
  }
}

/**
 * Prepara a textura que todas as luzes quentes reutilizam para desenhar halos suaves.
 * @returns {HTMLCanvasElement} Superfície transparente de 64 × 64 pixels com brilho radial.
 */
function createGlow() {
  const sprite = document.createElement("canvas");
  sprite.width = sprite.height = 64;
  const ctx = sprite.getContext("2d");
  if (ctx) {
    const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, "#fff4c3b8");
    gradient.addColorStop(.24, "#ffc46b63");
    gradient.addColorStop(1, "#ff916400");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
  }
  return sprite;
}

/**
 * Sobrepõe um halo de borda suave a uma luz pintada.
 * @param {CanvasRenderingContext2D} ctx Contexto em pixels de referência e com mistura de luz ativa.
 * @param {HTMLCanvasElement} sprite Textura compartilhada do halo.
 * @param {number} x Posição horizontal do centro do halo.
 * @param {number} y Posição vertical do centro do halo.
 * @param {number} radius Alcance em pixels de referência.
 * @param {number} opacity Intensidade do halo entre zero e um.
 */
function glow(ctx, sprite, x, y, radius, opacity) {
  ctx.globalAlpha = opacity;
  ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
}

/**
 * Anima os cordões da árvore, os cabos da ponte e os dois enfeites do casario.
 * @param {CanvasRenderingContext2D} ctx Contexto em pixels de referência, com mistura de luz ativa.
 * @param {HTMLCanvasElement} sprite Textura compartilhada dos halos da árvore e dos postes.
 * @param {number} seconds Tempo animado da cena, em segundos.
 * @param {number} beat Segundos dentro do ciclo de luzes, a partir de zero.
 */
function drawDecorations(ctx, sprite, seconds, beat) {
  // Acende os cordões de baixo para cima. Cada cordão ganha seis pontos sobre a curva pintada.
  for (let index = 0; index < treeRings.length; index++) {
    const [center, y, half] = treeRings[index];
    const pulse = Math.exp(-((beat - 1.75 - index * .44) ** 2) / .72);
    // A cintilação passa entre as seis lâmpadas do cordão, em torno do pulso principal.
    for (let bulb = 0; bulb < 6; bulb++) {
      const t = (bulb / 5) * 1.7 - .85;
      const x = center + t * half;
      const row = y + (1 - t * t) * (half * .061);
      const twinkle = (.5 + .5 * Math.sin(seconds * 2.1 + index * 1.9 + bulb * 2.4)) ** 3;
      glow(ctx, sprite, x, row, 3.3 + pulse * 4.2, .13 + twinkle * .24 + pulse * .48);
    }
  }

  const starPulse = Math.exp(-((beat - STAR_PEAK) ** 2) / .64);
  glow(ctx, sprite, star.x, star.y, 20 + starPulse * 10, .30 + starPulse * .57);
  glow(ctx, sprite, star.x, star.y, 7, starPulse * .72);

  // A sequência dourada cruza os cabos de cada lado, com uma defasagem entre vizinhos.
  for (let index = 0; index < bridgeCables.length; index++) {
    const [x, y, endX, endY] = bridgeCables[index];
    const phase = (beat - STAR_PEAK - .33 - (index % 3) * .19) / 2.15;
    if (phase <= 0 || phase >= 1) continue;
    const tail = Math.max(0, phase - .23);
    const fromX = x + (endX - x) * tail;
    const fromY = y + (endY - y) * tail;
    const toX = x + (endX - x) * phase;
    const toY = y + (endY - y) * phase;
    const sweep = ctx.createLinearGradient(fromX, fromY, toX, toY);
    sweep.addColorStop(0, "#ffa75e00");
    sweep.addColorStop(.66, "#ffc572b8");
    sweep.addColorStop(1, "#fff2bd");
    ctx.globalAlpha = Math.sin(phase * Math.PI) ** 2 * .77;
    ctx.lineWidth = 1.15;
    ctx.strokeStyle = sweep;
    ctx.beginPath();
    ctx.moveTo(fromX, fromY);
    ctx.lineTo(toX, toY);
    ctx.stroke();
  }

  // Dá profundidade à alameda com pulsações lentas, independentes da sequência da árvore.
  for (const [x, y] of parkLights) {
    glow(ctx, sprite, x, y, 9.5, .27 + Math.sin(seconds * 1.8 + x * .35) * .13);
  }

  // Desloca o brilho suave entre as lâmpadas da fachada. A decoração base permanece na camada estática.
  for (const [index, [x, y]] of facadeBulbs.entries()) {
    const shimmer = .5 + .5 * Math.sin(seconds * 1.25 - index * .9);
    glow(ctx, sprite, x, y, 2.7, .11 + shimmer * .25);
  }
  const facadeShimmer = .5 + .5 * Math.sin(seconds * .9 + 1.8);
  glow(ctx, sprite, facadeStar.x, facadeStar.y, 6, .16 + facadeShimmer * .27);
}

/**
 * Percorre as vias com pares de luzes e caudas curtas que seguem a direção de cada trecho.
 * @param {CanvasRenderingContext2D} ctx Contexto em pixels de referência e com mistura de luz ativa.
 * @param {number} seconds Tempo animado da cena, em segundos.
 */
function drawTraffic(ctx, seconds) {
  // Distribui os carros ao longo das três vias, com velocidades e distâncias distintas.
  for (const { samples, length, period, count, hue, core } of roads) {
    // Faz cada par desaparecer suavemente na saída antes de voltar à entrada.
    for (let car = 0; car < count; car++) {
      const phase = (seconds / period + car / count + Math.sin(car * 13.7) * .042) % 1;
      const distance = phase * length;
      if (distance < .45) continue;
      const tailDistance = Math.max(0, distance - 5 - (car % 3) * 3);
      const [headX, headY] = roadPosition(samples, distance);
      const [tailX, tailY] = roadPosition(samples, tailDistance);
      const [middleX, middleY] = roadPosition(samples, (distance + tailDistance) / 2);
      const span = Math.hypot(headX - tailX, headY - tailY);
      const sideX = (headY - tailY) / span * .55;
      const sideY = (tailX - headX) / span * .55;
      const controlX = 2 * middleX - (headX + tailX) / 2;
      const controlY = 2 * middleY - (headY + tailY) / 2;
      const edge = Math.min(1, phase * 12, (1 - phase) * 12);
      const fade = edge * edge * (3 - 2 * edge);
      const beam = ctx.createLinearGradient(tailX, tailY, headX, headY);
      beam.addColorStop(0, hue + "00");
      beam.addColorStop(.74, hue + "80");
      beam.addColorStop(1, core);
      ctx.strokeStyle = beam;
      ctx.globalAlpha = fade * .86;
      ctx.lineWidth = .78;
      ctx.beginPath();
      ctx.moveTo(tailX + sideX, tailY + sideY);
      ctx.quadraticCurveTo(controlX + sideX, controlY + sideY, headX + sideX, headY + sideY);
      ctx.moveTo(tailX - sideX, tailY - sideY);
      ctx.quadraticCurveTo(controlX - sideX, controlY - sideY, headX - sideX, headY - sideY);
      ctx.stroke();
    }
  }
}

/**
 * Prepara as camadas locais de São Paulo para desenhar no canvas ambiental já existente.
 * @returns {{draw(ctx: CanvasRenderingContext2D, art: ArtworkProjection, seconds: number): void}} Renderizador sem temporizador próprio.
 */
export function createSaoPauloMotion() {
  const lake = new Image();
  lake.decoding = "async";
  lake.src = lakeArtwork;
  const halo = createGlow();
  return {
    /**
     * Desenha o lago, o tráfego e a iluminação no retângulo que corresponde à pintura.
     * @param {CanvasRenderingContext2D} ctx Contexto já limpo em pixels do canvas, restaurado ao sair.
     * @param {ArtworkProjection} art Projeção da pintura com o recorte aplicado pela prévia ou pelo host.
     * @param {number} seconds Tempo de animação desde a seleção do cenário, sem contar pausas.
     */
    draw(ctx, art, seconds) {
      const beat = (seconds + LIGHT_CYCLE_OFFSET) % LIGHT_CYCLE;
      const reflectedLight = Math.exp(-((beat - STAR_PEAK - .65) ** 2) / 1.3);
      ctx.save();
      ctx.translate(art.left, art.top);
      ctx.scale(art.width / WIDTH, art.height / HEIGHT);
      ctx.lineCap = "round";
      drawWater(ctx, lake, seconds, reflectedLight);
      drawTraffic(ctx, seconds);
      drawDecorations(ctx, halo, seconds, beat);
      ctx.restore();
    },
  };
}
