// @ts-check

import { createLagoonMotion } from "./lagoon-motion.js";

const ART_ASPECT = 1672 / 941;
const MAX_WIDTH = 896;
const MAX_HEIGHT = 504;

/** @typedef {"sanctuary" | "cloister" | "lagoon"} PaintedScene */

/** @param {unknown} theme @returns {theme is PaintedScene} */
export function isPaintedScene(theme) {
  return theme === "sanctuary" || theme === "cloister" || theme === "lagoon";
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
  let artWidth = 0;
  let artHeight = 0;
  let artLeft = 0;
  let artTop = 0;
  /** @type {PaintedScene | null} */
  let scene = null;
  /** @type {ReturnType<typeof createLagoonMotion> | undefined} */
  let lagoon;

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
    artWidth = Math.max(bitmapWidth, bitmapHeight * ART_ASPECT);
    artHeight = artWidth / ART_ASPECT;
    artLeft = (bitmapWidth - artWidth) / 2;
    artTop = (bitmapHeight - artHeight) / 2;
  }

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
    ctx.lineCap = "round";
    ctx.strokeStyle = "#a1f4ee";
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
    /** @param {PaintedScene | null} theme @param {boolean} animate @param {boolean} [staticPose] */
    setScene(theme, animate, staticPose = false) {
      const changed = scene !== theme;
      scene = theme;
      enabled = Boolean(theme && animate && !staticPose);
      if (theme !== "lagoon" || staticPose) lagoon?.hide();
      if (changed && enabled && timer !== 0) resize();
      sync();
    },
  };
}
