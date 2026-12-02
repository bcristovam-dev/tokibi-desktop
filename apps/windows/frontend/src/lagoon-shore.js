// @ts-check

const artWidth = 1280;
const artHeight = 720;

// Shoreline traced on the approved v2. The reef remains part of the sea.
const coast = new Path2D(
  "M0 0 H505 L509 33 494 49 468 56 455 69 449 89 436 112 430 130 " +
  "463 116 492 109 518 113 548 125 576 140 590 141 601 113 619 102 646 92 " +
  "673 95 703 111 724 128 741 140 758 162 762 178 751 198 727 218 704 235 " +
  "670 254 628 260 597 259 572 253 543 243 529 226 534 209 546 188 557 175 " +
  "569 165 546 153 522 147 494 144 469 144 444 151 420 157 " +
  "415 177 401 190 377 205 352 215 325 220 293 223 270 236 247 256 224 277 " +
  "208 304 193 335 181 348 157 353 122 354 96 369 69 389 37 400 0 417 Z " +
  "M1280 617 L1253 619 1228 613 1208 620 1192 638 1178 652 1170 670 1162 689 " +
  "1148 703 1137 720 H1280 Z",
);

/**
 * Gets the CSS cover projection in canvas coordinates. In the simulator,
 * the icon area is inset relative to the painting behind it.
 * @param {Element} art @param {HTMLCanvasElement} canvas @param {number} width @param {number} height
 */
export function projectLagoonCoast(art, canvas, width, height) {
  const viewport = art.getBoundingClientRect();
  const surface = art === canvas ? viewport : canvas.getBoundingClientRect();
  const scale = Math.max(viewport.width / artWidth, viewport.height / artHeight);
  const sx = width / (surface.width || width);
  const sy = height / (surface.height || height);
  const x = (viewport.left - surface.left + (viewport.width - artWidth * scale) / 2) * sx;
  const y = (viewport.top - surface.top + (viewport.height - artHeight * scale) / 2) * sy;
  const land = new Path2D();
  land.addPath(coast, new DOMMatrix([scale * sx, 0, 0, scale * sy, x, y]));
  const sea = new Path2D();
  sea.rect(0, 0, width, height);
  sea.addPath(land);
  return { land, sea };
}
