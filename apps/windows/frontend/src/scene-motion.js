// @ts-check

import { createLagoonMotion } from "./lagoon-motion.js";
import { createSaoPauloMotion } from "./sao-paulo-motion.js";

const ART_ASPECT = 1672 / 941;
const MAX_WIDTH = 896;
const MAX_HEIGHT = 504;

/** ID de uma pintura com movimento ambiental e terreno reativo. */
/** @typedef {"sanctuary" | "cloister" | "lagoon" | "polar-village" | "natal-em-sao-paulo"} PaintedScene */

/**
 * Reconhece os temas que usam as camadas ambientais sobre uma pintura.
 * @param {unknown} theme ID recebido do catálogo ou do estado do host.
 * @returns {theme is PaintedScene} Indica se o ID pertence a uma pintura com efeitos.
 */
export function isPaintedScene(theme) {
  return theme === "sanctuary" || theme === "cloister" || theme === "lagoon"
    || theme === "polar-village" || theme === "natal-em-sao-paulo";
}

// Positions are on the painting itself, so the reflections stay on water when the image is cropped.
const reflections = [
  [0.21, 0.39, 0.045, 5.3, 0.1],
  [0.32, 0.47, 0.062, 7.1, 0.6],
  [0.45, 0.58, 0.092, 8.8, 0.3],
  [0.54, 0.75, 0.081, 7.7, 0.8],
  [0.68, 0.64, 0.064, 6.6, 0.2],
  [0.80, 0.52, 0.050, 5.8, 0.7],
  [0.84, 0.69, 0.062, 6.9, 0.4],
  [0.72, 0.86, 0.070, 8.4, 0.5],
  [0.25, 0.84, 0.072, 7.4, 0.9],
];

/** @type {Array<[number, number, number, string]>} */
const candles = [
  [0.182, 0.195, 0.043, "#e8a15338"],
  [0.875, 0.180, 0.035, "#d6665244"],
  [0.926, 0.890, 0.043, "#e3a45a36"],
];

// As âncoras usam frações da pintura e acompanham a estrela de palha, as barracas e os lampiões.
const viradaLights = [
  [.666, .212, .021], [.668, .354, .012], [.669, .505, .014], [.486, .443, .013],
  [.575, .610, .013], [.854, .438, .013], [.936, .477, .013], [.791, .604, .010],
  [.426, .355, .012], [.364, .185, .012], [.704, .247, .010],
];
const viradaReflections = [
  [.318, .439, .016], [.319, .461, .012], [.255, .554, .019], [.262, .572, .013],
  [.267, .601, .019], [.346, .089, .012], [.361, .330, .013], [.365, .422, .014],
  [.369, .619, .014], [.391, .667, .013], [.363, .895, .012],
];
/** @type {Array<[number, number, number, string]>} */
const viradaFireworks = [
  [.232, .310, 0, "#ffda8b"],
  [.267, .600, 1.1, "#ffc5bb"],
];

// Cada trecho guarda as pontas e o ponto de controle da espuma sobre a água, antes da faixa de areia.
const viradaSurf = [
  [.320, .035, .305, .068, .333, .110],
  [.326, .145, .344, .171, .313, .210],
  [.310, .246, .280, .281, .318, .308],
  [.354, .359, .372, .385, .350, .422],
  [.360, .451, .376, .468, .351, .488],
  [.343, .517, .369, .522, .326, .557],
  [.333, .588, .305, .635, .359, .660],
  [.356, .681, .330, .711, .348, .751],
  [.353, .778, .346, .800, .383, .834],
  [.388, .858, .375, .923, .351, .965],
];

/**
 * Paints ambient effects in one small canvas over a static image.
 * @param {HTMLCanvasElement} canvas
 * @param {number} fps
 */
export function createSceneMotion(canvas, fps) {
  const frameInterval = 1000 / Math.min(24, fps);
  let enabled = false;
  let timer = 0;
  let lastFrame = 0;
  let elapsed = 0;
  let viradaStarted = 0;
  let saoPauloStarted = 0;
  let artWidth = 0;
  let artHeight = 0;
  let artLeft = 0;
  let artTop = 0;
  /** @type {PaintedScene | null} */
  let scene = null;
  /** @type {ReturnType<typeof createLagoonMotion> | undefined} */
  let lagoon;
  /** @type {ReturnType<typeof createSaoPauloMotion> | undefined} */
  let saoPaulo;

  /** Redimensiona o canvas dentro do limite de memória e aplica o mesmo recorte vertical da pintura. */
  function resize() {
    if (scene === "lagoon") {
      if (canvas.width !== 1) canvas.width = 1;
      if (canvas.height !== 1) canvas.height = 1;
      return;
    }
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    const scale = Math.min(1, MAX_WIDTH / width, MAX_HEIGHT / height);
    const bitmapWidth = Math.max(1, Math.round(width * scale));
    const bitmapHeight = Math.max(1, Math.round(height * scale));
    if (canvas.width !== bitmapWidth) canvas.width = bitmapWidth;
    if (canvas.height !== bitmapHeight) canvas.height = bitmapHeight;
    const aspect = scene === "natal-em-sao-paulo" ? 16 / 9 : ART_ASPECT;
    artWidth = Math.max(bitmapWidth, bitmapHeight * aspect);
    artHeight = artWidth / aspect;
    artLeft = (bitmapWidth - artWidth) / 2;
    const positionY = getComputedStyle(canvas).getPropertyValue("--painted-position-y").trim() || "50%";
    artTop = (bitmapHeight - artHeight) * parseFloat(positionY) / 100;
  }

  /** Atualiza a superfície ambiental usando apenas o renderizador do tema ativo. */
  function draw() {
    if (scene === "lagoon") {
      if (canvas.parentElement) {
        lagoon ??= createLagoonMotion(canvas.parentElement);
        lagoon.draw(elapsed);
      }
      return;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (scene === "cloister") {
      drawCloister(ctx);
      return;
    }
    if (scene === "polar-village") {
      drawVirada(ctx);
      return;
    }
    if (scene === "natal-em-sao-paulo") {
      saoPaulo ??= createSaoPauloMotion();
      saoPaulo.draw(ctx, { left: artLeft, top: artTop, width: artWidth, height: artHeight }, elapsed - saoPauloStarted);
      return;
    }
    ctx.lineCap = "round";
    ctx.strokeStyle = "#a1f4ee";
    // Desenha um reflexo por âncora da água do Santuário e encerra ao atingir o fim da lista.
    for (const [u, v, length, period, offset] of reflections) {
      const phase = (elapsed / period + offset) % 1;
      const opacity = Math.sin(phase * Math.PI) ** 2;
      const x = artLeft + (u + phase * 0.018) * artWidth;
      const y = artTop + (v - phase * 0.014) * artHeight;
      const span = (0.48 + phase * 0.52) * length * artWidth;
      const lift = artHeight * (0.005 + phase * 0.007);
      ctx.beginPath();
      ctx.moveTo(x - span / 2, y + lift * 0.22);
      ctx.bezierCurveTo(x - span * 0.23, y - lift, x + span * 0.12, y + lift * 0.42, x + span / 2, y - lift * 0.28);
      ctx.globalAlpha = opacity * 0.10;
      ctx.lineWidth = Math.max(1.3, canvas.height * 0.008);
      ctx.stroke();
      ctx.globalAlpha = opacity * 0.36;
      ctx.lineWidth = Math.max(0.6, canvas.height * 0.0025);
      ctx.stroke();
    }
  }

  /**
   * Sobrepõe marola, reflexos, luzes e fogos espaçados à pintura da Vila da Virada.
   * @param {CanvasRenderingContext2D} ctx Contexto já limpo, em pixels do canvas; restaura o estado ao sair.
   */
  function drawVirada(ctx) {
    const seconds = elapsed - viradaStarted;
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.lineCap = "round";
    ctx.lineWidth = Math.max(.55, artHeight * .0017);
    ctx.strokeStyle = "#c2ebe6";
    // Percorre os trechos da praia e faz cada crista se aproximar da areia antes de desaparecer.
    for (const [startX, startY, controlX, controlY, endX, endY] of viradaSurf) {
      const phase = (seconds / 4.6 + startY * 1.7) % 1;
      const shoreward = (phase - 1) * artWidth * .014;
      ctx.globalAlpha = Math.sin(Math.PI * phase) ** 2 * .33;
      ctx.beginPath();
      ctx.moveTo(artLeft + startX * artWidth + shoreward, artTop + startY * artHeight);
      ctx.quadraticCurveTo(
        artLeft + controlX * artWidth + shoreward, artTop + controlY * artHeight,
        artLeft + endX * artWidth + shoreward, artTop + endY * artHeight,
      );
      ctx.stroke();
    }

    ctx.strokeStyle = "#ebcb88";
    // Faz cada faixa curta brilhar abaixo das jangadas ou dos lampiões até percorrer os reflexos mapeados.
    for (const [u, v, span] of viradaReflections) {
      const phase = (seconds * .35 + v * 29) % 1;
      const x = artLeft + u * artWidth;
      const y = artTop + (v + phase * .006) * artHeight;
      const half = span * artWidth * (.26 + phase * .24);
      ctx.globalAlpha = Math.sin(Math.PI * phase) ** 2 * .34;
      ctx.beginPath();
      ctx.moveTo(x - half, y);
      ctx.lineTo(x + half, y);
      ctx.stroke();
    }

    // Modula o brilho dos pontos já pintados, com fases diferentes para evitar pulsos sincronizados.
    for (const [u, v, span] of viradaLights) {
      const x = artLeft + u * artWidth;
      const y = artTop + v * artHeight;
      const radius = span * artWidth;
      const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
      glow.addColorStop(0, "#ffdd9266");
      glow.addColorStop(.40, "#ffad4235");
      glow.addColorStop(1, "#ff8a2500");
      ctx.globalAlpha = .43 + .28 * Math.sin(seconds * (1.6 + u) + v * 58);
      ctx.fillStyle = glow;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }

    drawViradaFireworks(ctx, seconds);
    ctx.restore();
  }

  /**
   * Desenha duas expansões curtas sobre o mar a cada 42 segundos de animação.
   * @param {CanvasRenderingContext2D} ctx Contexto da Vila em modo de mistura clara; altera o traço do quadro atual.
   * @param {number} seconds Segundos animados desde a seleção da Vila, sem contar a pausa.
   */
  function drawViradaFireworks(ctx, seconds) {
    const cycle = (seconds + 33) % 42;
    ctx.lineWidth = Math.max(.55, artHeight * .002);
    // Verifica a janela de cada estouro e desenha somente os que estão visíveis no ciclo atual.
    for (const [u, v, delay, color] of viradaFireworks) {
      const phase = (cycle - delay) / 2.1;
      if (phase <= 0 || phase >= 1) continue;
      const x = artLeft + u * artWidth;
      const y = artTop + v * artHeight + artHeight * .018 * phase ** 2;
      const radius = artHeight * .105 * (1 - (1 - phase) ** 2);
      ctx.strokeStyle = color;
      ctx.globalAlpha = Math.sin(Math.PI * phase) ** 1.3 * .66;
      ctx.beginPath();
      // Distribui 22 faíscas em torno da explosão, intercalando comprimentos ao completar a volta.
      for (let spark = 0; spark < 22; spark++) {
        const angle = spark * Math.PI / 11 + delay;
        const dx = Math.cos(angle) * radius * (spark % 2 ? .79 : 1);
        const dy = Math.sin(angle) * radius * .72;
        const tail = .80 + phase * .15;
        ctx.moveTo(x + dx * tail, y + dy * tail);
        ctx.lineTo(x + dx, y + dy);
      }
      ctx.stroke();
    }
  }

  /** @param {CanvasRenderingContext2D} ctx */
  function drawCloister(ctx) {
    ctx.save();
    ctx.globalAlpha = .54 + Math.sin(elapsed * .34) * .14;
    ctx.translate(artLeft + (.47 + Math.sin(elapsed * .16) * .12) * artWidth, artTop + .58 * artHeight);
    ctx.scale(Math.max(1, artWidth * .52), Math.max(1, artHeight * .11));
    const mist = ctx.createRadialGradient(0, 0, .08, 0, 0, 1);
    mist.addColorStop(0, "#b9a6b625");
    mist.addColorStop(.55, "#a09ca815");
    mist.addColorStop(1, "#978fa200");
    ctx.fillStyle = mist;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();

    for (let i = 0; i < candles.length; i++) {
      const [u, v, span, color] = candles[i];
      const x = artLeft + u * artWidth;
      const y = artTop + v * artHeight;
      const radius = Math.max(1, span * artWidth);
      ctx.globalAlpha = .70 + Math.sin(elapsed * 2.2 + i * 2) * .17 + Math.sin(elapsed * 6.9 + i) * .11;
      const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
      glow.addColorStop(0, color);
      glow.addColorStop(1, "#cc795000");
      ctx.fillStyle = glow;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
    ctx.globalAlpha = 1;
  }

  function tick() {
    timer = 0;
    const now = performance.now();
    elapsed += Math.min((now - lastFrame) / 1000, 0.12);
    lastFrame = now;
    draw();
    timer = window.setTimeout(tick, Math.max(1, Math.ceil(frameInterval - (performance.now() - now))));
  }

  const observer = new ResizeObserver(resize);

  function sync() {
    const running = enabled && !document.hidden;
    if (running && timer === 0) {
      resize();
      observer.observe(canvas);
      lastFrame = performance.now();
      tick();
    } else if (!running && timer !== 0) {
      window.clearTimeout(timer);
      timer = 0;
      observer.disconnect();
      // A 1x1 backing store releases the animation buffer while the still image remains visible.
      canvas.width = 1;
      canvas.height = 1;
    }
  }

  document.addEventListener("visibilitychange", sync);
  return {
    /**
     * Seleciona a pintura e sincroniza a execução com a preferência de movimento.
     * @param {PaintedScene | null} theme ID da pintura ativa ou nulo para ocultar os efeitos.
     * @param {boolean} animate Indica se a animação pode rodar no estado atual.
     * @param {boolean} [staticPose] Solicita a pose estática de acessibilidade.
     */
    setScene(theme, animate, staticPose = false) {
      const changed = scene !== theme;
      // O ID original preserva a seleção e a folga por tema salvas antes da mudança de arte.
      if (changed && theme === "polar-village") viradaStarted = elapsed;
      if (changed && theme === "natal-em-sao-paulo") saoPauloStarted = elapsed;
      scene = theme;
      enabled = Boolean(theme && animate && !staticPose);
      if (theme !== "lagoon" || staticPose) lagoon?.hide();
      if (changed && enabled && timer !== 0) resize();
      sync();
    },
  };
}
