// @ts-check

import { createLagoonFauna } from "./lagoon-fauna.js";
import { createLagoonSea } from "./lagoon-sea.js";
import { createLagoonBoats } from "./lagoon-boats.js";

const svgNamespace = "http://www.w3.org/2000/svg";
const canoeArtwork = new URL("./assets/lagoon-canoe.png", import.meta.url).href;
const shadowArtwork = new URL("./assets/lagoon-shadow.png", import.meta.url).href;
const waterArtwork = new URL("./assets/lagoon-water.png", import.meta.url).href;
const fishArtwork = new URL("./assets/lagoon-fish.png", import.meta.url).href;
const turtleArtwork = new URL("./assets/lagoon-native-turtle-swim.png", import.meta.url).href;
const rayArtwork = new URL("./assets/lagoon-ray-swim.png", import.meta.url).href;
const turtleWater = new URL("./assets/lagoon-turtle-water.png", import.meta.url).href;
const shoreFishWater = new URL("./assets/lagoon-shore-fish-water.png", import.meta.url).href;

// Silhouette of the V7 dock in QHD coordinates, including all four posts.
/** @type {Array<[number, number]>} */
const dockOutline = [
  [383, 546], [385, 542], [389, 542], [392, 544], [414, 523], [416, 519],
  [417, 515], [419, 512], [423, 512], [426, 515], [426, 521], [429, 524],
  [463, 538], [467, 536], [471, 537], [474, 542], [505, 556], [508, 554],
  [514, 553], [518, 556], [520, 561], [520, 569], [517, 575], [518, 592],
  [519, 595], [517, 598], [512, 600], [508, 599], [504, 596], [504, 592],
  [506, 588], [506, 580], [493, 592], [492, 598], [490, 605], [490, 619],
  [493, 625], [490, 629], [485, 632], [479, 632], [475, 629], [476, 625],
  [478, 621], [478, 605], [476, 602], [476, 595], [442, 580], [442, 584],
  [440, 588], [440, 601], [443, 607], [441, 611], [435, 613], [429, 611],
  [427, 608], [428, 604], [430, 600], [430, 586], [428, 582], [427, 575],
  [397, 559], [395, 563], [396, 571], [395, 575], [390, 577], [385, 576],
  [382, 573], [384, 569], [384, 559], [382, 555], [381, 550],
];

/** @param {number} time @param {number} period */
const wave = (time, period) => Math.sin(2 * Math.PI * time / period);

/** @param {number} seed */
function seededRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value += 0x6D2B79F5;
    let mixed = value;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Creates a long, deterministic meandering route. Fish use independent paths
 * and speeds instead of orbiting a shared school center.
 * @param {number} startX @param {number} startY
 * @param {{ left: number, top: number, right: number, bottom: number }} area
 * @param {number} seed @param {number} speed
 */
function createFishRoute(startX, startY, area, seed, speed) {
  const random = seededRandom(seed);
  const points = [{ x: startX, y: startY }];
  let previous = points[0];
  let heading = random() * Math.PI * 2;

  for (let index = 0; index < 48; index++) {
    let next = null;
    for (let attempt = 0; attempt < 20; attempt++) {
      const direction = heading + (random() - .5) * 2.6;
      const distance = 100 + random() * 145;
      const x = previous.x + Math.cos(direction) * distance;
      const y = previous.y + Math.sin(direction) * distance;
      if (x < area.left + 34 || x > area.right - 34 || y < area.top + 34 || y > area.bottom - 34) continue;
      next = { x, y };
      break;
    }

    if (!next) {
      const x = area.left + 34 + random() * (area.right - area.left - 68);
      const y = area.top + 34 + random() * (area.bottom - area.top - 68);
      next = { x, y };
    }

    heading = Math.atan2(next.y - previous.y, next.x - previous.x);
    points.push(next);
    previous = next;
  }

  const segmentTimes = [0];
  for (let index = 0; index < points.length; index++) {
    const start = points[index];
    const end = points[(index + 1) % points.length];
    const distance = Math.hypot(end.x - start.x, end.y - start.y);
    segmentTimes.push(segmentTimes[index] + Math.max(6, distance / speed));
  }
  const duration = segmentTimes[segmentTimes.length - 1];

  /** @param {number} time */
  return function at(time) {
    const routeTime = ((time + seed * .371) % duration + duration) % duration;
    let segment = 0;
    while (segment < points.length - 1 && routeTime >= segmentTimes[segment + 1]) segment++;
    const t = (routeTime - segmentTimes[segment]) / (segmentTimes[segment + 1] - segmentTimes[segment]);
    const t2 = t * t;
    const t3 = t2 * t;
    const p0 = points[(segment - 1 + points.length) % points.length];
    const p1 = points[segment];
    const p2 = points[(segment + 1) % points.length];
    const p3 = points[(segment + 2) % points.length];
    const x = .5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
    const y = .5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
    const dx = .5 * ((-p0.x + p2.x) + 2 * (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t + 3 * (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t2);
    const dy = .5 * ((-p0.y + p2.y) + 2 * (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t + 3 * (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t2);
    return {
      x: Math.max(area.left + 18, Math.min(area.right - 18, x)),
      y: Math.max(area.top + 18, Math.min(area.bottom - 18, y)),
      angle: Math.atan2(dy, dx),
    };
  };
}

// Positions refer to the approved painting, in QHD coordinates.
const waterGlints = [
  { x: 760, y: 770, length: 68, period: 9.3, delay: 0.4 },
  { x: 1060, y: 1050, length: 83, period: 11.7, delay: 2.2 },
  { x: 1290, y: 620, length: 55, period: 8.8, delay: 3.6 },
  { x: 1850, y: 580, length: 72, period: 10.1, delay: 1.1 },
  { x: 1880, y: 1150, length: 66, period: 12.2, delay: 4.0 },
  { x: 660, y: 1190, length: 74, period: 10.7, delay: 5.1 },
];

/**
 * Projects the cutouts in the approved QHD painting's coordinates.
 * The SVG uses the same centered cover crop as the background.
 * @param {HTMLElement} surface
 */
export function createLagoonMotion(surface) {
  const layer = document.createElementNS(svgNamespace, "svg");
  layer.classList.add("lagoon-motion");
  layer.setAttribute("viewBox", "0 0 2560 1440");
  layer.setAttribute("preserveAspectRatio", "xMidYMid slice");
  layer.setAttribute("aria-hidden", "true");
  Object.assign(layer.style, {
    position: "absolute", inset: "0", width: "100%", height: "100%",
    display: "none", pointerEvents: "none",
  });

  // Water must also pass over the painted patches that reveal the moving animals.
  const waterBase = /** @type {SVGSVGElement} */ (layer.cloneNode(false));
  let loaded = 0;
  const defs = document.createElementNS(svgNamespace, "defs");
  waterBase.append(defs);
  /** @param {string} url @param {string} x @param {string} y @param {string} width @param {string} height @param {boolean} [required] @param {() => void} [onReady] */
  function cutout(url, x, y, width, height, required = true, onReady) {
    const image = document.createElementNS(svgNamespace, "image");
    image.setAttribute("x", x);
    image.setAttribute("y", y);
    image.setAttribute("width", width);
    image.setAttribute("height", height);
    image.setAttribute("preserveAspectRatio", "none");
    if (required) image.addEventListener("load", () => { loaded++; }, { once: true });
    if (onReady) image.addEventListener("load", onReady, { once: true });
    image.setAttribute("href", url);
    return image;
  }

  /** @param {string} url @param {number} width @param {number} height @param {number} [frames] */
  function swimmer(url, width, height, frames = 4) {
    const group = document.createElementNS(svgNamespace, "g");
    let ready = false;
    const viewport = document.createElementNS(svgNamespace, "svg");
    viewport.setAttribute("x", String(-width / 2));
    viewport.setAttribute("y", String(-height / 2));
    viewport.setAttribute("width", String(width));
    viewport.setAttribute("height", String(height));
    const frameWidth = frames === 1 ? 256 : 272;
    const frameHeight = frames === 1 ? 85 : 363;
    viewport.setAttribute("viewBox", `0 0 ${frameWidth} ${frameHeight}`);
    viewport.setAttribute("preserveAspectRatio", "none");
    viewport.style.overflow = "hidden";
    viewport.append(cutout(url, "0", "0", String(frameWidth * frames), String(frameHeight), false, () => { ready = true; }));
    group.append(viewport);
    return { group, isReady: () => ready };
  }

  const boat = document.createElementNS(svgNamespace, "g");
  const school = document.createElementNS(svgNamespace, "g");
  const dockClip = document.createElementNS(svgNamespace, "clipPath");
  dockClip.id = "lagoon-fauna-behind-dock";
  const openWater = document.createElementNS(svgNamespace, "path");
  openWater.setAttribute("d", `M0 0H2560V1440H0Z M${dockOutline.map(point => point.join(" ")).join("L")}Z`);
  openWater.setAttribute("clip-rule", "evenodd");
  dockClip.append(openWater);
  defs.append(dockClip);
  school.setAttribute("clip-path", `url(#${dockClip.id})`);
  /** @param {{ x: number, y: number, width: number, seed: number, area: { left: number, top: number, right: number, bottom: number } }[]} formation */
  function makeShoal(formation) {
    return formation.map(({ x, y, width, seed, area }) => {
      const height = width * .44;
      const sprite = swimmer(fishArtwork, width, height, 1);
      sprite.group.setAttribute("opacity", "0");
      school.append(sprite.group);
      return { ...sprite, x, y, width, height, seed, route: createFishRoute(x, y, area, seed, 13 + seed % 4) };
    });
  }
  const shoreFishArea = { left: 430, top: 530, right: 900, bottom: 900 };
  const centerFishArea = { left: 820, top: 555, right: 1450, bottom: 1190 };
  const eastFishArea = { left: 1640, top: 560, right: 2200, bottom: 1220 };
  const shoreFish = makeShoal([
    { x: 548, y: 654, width: 53, seed: 101, area: shoreFishArea },
    { x: 505, y: 615, width: 46, seed: 203, area: shoreFishArea },
    { x: 606, y: 603, width: 49, seed: 307, area: shoreFishArea },
    { x: 620, y: 670, width: 44, seed: 409, area: shoreFishArea },
    { x: 520, y: 700, width: 45, seed: 503, area: shoreFishArea },
    { x: 582, y: 725, width: 41, seed: 607, area: shoreFishArea },
  ]);
  const fish = makeShoal([
    { x: 990, y: 720, width: 51, seed: 701, area: centerFishArea },
    { x: 1245, y: 1050, width: 43, seed: 809, area: centerFishArea },
    { x: 1775, y: 860, width: 48, seed: 907, area: eastFishArea },
    { x: 1990, y: 1090, width: 40, seed: 1009, area: eastFishArea },
  ]);
  const turtleSize = 127;
  const turtle = swimmer(turtleArtwork, turtleSize, turtleSize);
  const ray = swimmer(rayArtwork, 168, 165);
  turtle.group.setAttribute("opacity", "0");
  ray.group.setAttribute("opacity", "0");
  school.append(turtle.group, ray.group);

  const waterMask = document.createElementNS(svgNamespace, "mask");
  waterMask.setAttribute("id", "lagoon-original-turtle-water");
  waterMask.setAttribute("maskUnits", "userSpaceOnUse");
  waterMask.setAttribute("x", "2050");
  waterMask.setAttribute("y", "520");
  waterMask.setAttribute("width", "430");
  waterMask.setAttribute("height", "400");
  const gradient = document.createElementNS(svgNamespace, "radialGradient");
  gradient.setAttribute("id", "lagoon-turtle-feather");
  for (const [offset, opacity] of [["0%", "1"], ["68%", "1"], ["100%", "0"]]) {
    const stop = document.createElementNS(svgNamespace, "stop");
    stop.setAttribute("offset", offset);
    stop.setAttribute("stop-color", "white");
    stop.setAttribute("stop-opacity", opacity);
    gradient.append(stop);
  }
  defs.append(gradient);
  for (const [cx, cy] of [[2355, 652], [2264, 787]]) {
    const ellipse = document.createElementNS(svgNamespace, "ellipse");
    ellipse.setAttribute("cx", String(cx));
    ellipse.setAttribute("cy", String(cy));
    ellipse.setAttribute("rx", "86");
    ellipse.setAttribute("ry", "80");
    ellipse.setAttribute("fill", "url(#lagoon-turtle-feather)");
    waterMask.append(ellipse);
  }
  defs.append(waterMask);
  const shoreMask = document.createElementNS(svgNamespace, "mask");
  shoreMask.setAttribute("id", "lagoon-shore-fish-water");
  shoreMask.setAttribute("maskUnits", "userSpaceOnUse");
  shoreMask.setAttribute("x", "420");
  shoreMask.setAttribute("y", "470");
  shoreMask.setAttribute("width", "460");
  shoreMask.setAttribute("height", "320");
  // Cover only the six fish painted into the V7 shallows. The clean-water
  // source predates the relocated dock and must stay clear of its posts.
  for (const [x, y] of [[501, 656], [551, 625], [592, 628], [550, 657], [590, 658], [542, 689]]) {
    const ellipse = document.createElementNS(svgNamespace, "ellipse");
    ellipse.setAttribute("cx", String(x));
    ellipse.setAttribute("cy", String(y));
    ellipse.setAttribute("rx", "30");
    ellipse.setAttribute("ry", "10");
    ellipse.setAttribute("transform", `rotate(-24 ${x} ${y})`);
    ellipse.setAttribute("fill", "url(#lagoon-turtle-feather)");
    shoreMask.append(ellipse);
  }
  defs.append(shoreMask);
  let shoreWaterReady = false;
  const cleanShoreWater = cutout(shoreFishWater, "420", "470", "460", "320", false, () => { shoreWaterReady = true; });
  cleanShoreWater.setAttribute("mask", "url(#lagoon-shore-fish-water)");
  cleanShoreWater.setAttribute("opacity", "0");
  let turtleWaterReady = false;
  const cleanWater = cutout(turtleWater, "2050", "520", "430", "400", false, () => { turtleWaterReady = true; });
  cleanWater.setAttribute("mask", "url(#lagoon-original-turtle-water)");
  cleanWater.setAttribute("opacity", "0");
  const nativeTurtles = [
    { x: 2355, y: 652 },
    { x: 2264, y: 787 },
  ].map(({ x, y }) => {
    const sprite = swimmer(turtleArtwork, 140, 140);
    sprite.group.setAttribute("opacity", "0");
    school.append(sprite.group);
    return { ...sprite, x, y };
  });
  const waterLight = document.createElementNS(svgNamespace, "g");
  waterLight.setAttribute("fill", "none");
  waterLight.setAttribute("stroke", "#c6f4e5");
  waterLight.setAttribute("stroke-linecap", "round");
  waterLight.setAttribute("stroke-width", "2");
  const glints = waterGlints.map(({ x, y, length }) => {
    const glint = document.createElementNS(svgNamespace, "path");
    glint.setAttribute("d", `M ${x - length / 2} ${y} q ${length * .24} -4 ${length * .5} 0 t ${length * .5} 0`);
    glint.setAttribute("stroke-opacity", "0");
    waterLight.append(glint);
    return glint;
  });
  // A few short coast contours can still lap against the beach without WebGL.
  const breakwater = document.createElementNS(svgNamespace, "g");
  breakwater.setAttribute("transform", "scale(2)");
  breakwater.setAttribute("stroke-width", "1.4");
  waterLight.append(breakwater);
  const foamLines = [
    "M 46 400 Q 62 398 74 387 T 99 370",
    "M 149 357 Q 176 359 187 347 T 204 317",
    "M 585 261 Q 609 268 629 266 T 669 257",
    "M 683 253 Q 706 245 719 232 T 746 210",
  ].map(d => {
    const path = document.createElementNS(svgNamespace, "path");
    path.setAttribute("d", d);
    breakwater.append(path);
    return path;
  });
  const wake = document.createElementNS(svgNamespace, "g");
  wake.setAttribute("transform", "translate(1634 947) rotate(29)");
  wake.setAttribute("fill", "none");
  wake.setAttribute("stroke", "#adf1e2");
  wake.setAttribute("stroke-width", "2");
  wake.setAttribute("stroke-linecap", "round");
  const ripples = Array.from({ length: 3 }, () => document.createElementNS(svgNamespace, "path"));
  wake.append(...ripples);
  // These two images share the same bounds and anchor in the v2 composite.
  boat.append(
    cutout(shadowArtwork, "1332.06", "765.23", "367.46", "252.52"),
    wake,
    cutout(canoeArtwork, "1332.06", "765.23", "367.46", "252.52"),
  );
  waterBase.append(cutout(waterArtwork, "1335", "766", "360", "264"), cleanShoreWater, cleanWater);
  surface.append(waterBase);
  const sea = createLagoonSea(surface);
  layer.append(waterLight, boat, school);
  const drawBoats = createLagoonBoats(waterBase, layer);
  surface.append(layer);
  let fauna = null;
  let refreshFauna = () => {};
  try {
    fauna = createLagoonFauna(surface, dockOutline, () => refreshFauna());
  } catch {
    // The original painting and still-image fauna remain available without WebGL.
  }

  /** @type {number | null} */
  let startedAt = null;
  let lastElapsed = 0;

  const animation = {
    /** @param {number} elapsed */
    draw(elapsed) {
      if (loaded < 3) return;
      lastElapsed = elapsed;
      if (startedAt === null) {
        startedAt = elapsed;
        waterBase.style.display = "block";
        layer.style.display = "block";
      }
      const time = elapsed - startedAt;
      const hasSea = sea?.draw(time);
      drawBoats(time);
      waterLight.style.display = hasSea ? "none" : "";
      /** @type {import("./lagoon-fauna.js").Animal[]} */
      const animals = [];
      const fishOnGpu = Boolean(fauna?.has("fish"));
      const shoreReady = shoreWaterReady && (fishOnGpu || shoreFish.every(sprite => sprite.isReady()));
      cleanShoreWater.setAttribute("opacity", shoreReady ? "1" : "0");
      /** @param {{ group: SVGGElement, width: number, height: number, seed: number, route: (time: number) => { x: number, y: number, angle: number } }[]} sprites @param {number} opacity */
      function swimShoal(sprites, opacity) {
        sprites.forEach((sprite, index) => {
          const pose = sprite.route(time + index * 1.7);
          const angle = pose.angle * 180 / Math.PI + 2.6 * wave(time + sprite.seed, 7.4 + index * .3);
          const phase = (time + index * .23 + sprite.seed * .17) * 2 * Math.PI / (1.25 + index * .08);
          const alpha = opacity * Math.min(1, time / 3);
          sprite.group.setAttribute("transform", "translate(" + pose.x + " " + pose.y + ") rotate(" + angle + ")");
          sprite.group.setAttribute("opacity", fishOnGpu ? "0" : String(alpha));
          animals.push({ species: "fish", x: pose.x, y: pose.y, width: sprite.width, height: sprite.height, angle, phase, opacity: alpha });
        });
      }
      swimShoal(shoreFish, shoreReady ? .91 : 0);
      swimShoal(fish, .81);
      const turtlePhase = time * 2 * Math.PI / 116 + .9;
      const turtleX = 1870 + Math.cos(turtlePhase) * 155;
      const turtleY = 740 + Math.sin(turtlePhase) * 92;
      // The shared reef painting faces left and slightly up at its neutral angle.
      const turtleAngle = Math.atan2(92 * Math.cos(turtlePhase), -155 * Math.sin(turtlePhase)) * 180 / Math.PI + 159;
      turtle.group.setAttribute("transform", `translate(${turtleX} ${turtleY}) rotate(${turtleAngle})`);
      const turtleOpacity = .88 * Math.min(1, Math.max(0, (time - 5) / 4));
      turtle.group.setAttribute("opacity", fauna?.has("turtle") ? "0" : String(turtleOpacity));
      animals.push({ species: "turtle", x: turtleX, y: turtleY, width: turtleSize, height: turtleSize, angle: turtleAngle, phase: time * 2 * Math.PI / 3.2, opacity: turtleOpacity });

      // The ray makes an occasional pass through open water, fading at each end.
      const rayCycle = (time + 132) % 210;
      const rayX = 2280 - rayCycle * 5.5;
      const rayY = 1070 + Math.sin(rayCycle * .035) * 55;
      const rayAngle = Math.atan2(1.925 * Math.cos(rayCycle * .035), -5.5) * 180 / Math.PI;
      const rayFade = Math.min(1, rayCycle / 8, (80 - rayCycle) / 8);
      ray.group.setAttribute("transform", `translate(${rayX} ${rayY}) rotate(${rayAngle})`);
      const rayOpacity = .78 * Math.max(0, rayFade);
      ray.group.setAttribute("opacity", fauna?.has("ray") ? "0" : String(rayOpacity));
      animals.push({ species: "ray", x: rayX, y: rayY, width: 168, height: 165, angle: rayAngle, phase: time * 2 * Math.PI / 3.6, opacity: rayOpacity });
      const turtlesOnGpu = Boolean(fauna?.has("turtle"));
      const nativeReady = turtleWaterReady && (turtlesOnGpu || nativeTurtles.every(sprite => sprite.isReady()));
      cleanWater.setAttribute("opacity", nativeReady ? "1" : "0");
      nativeTurtles.forEach((sprite, index) => {
        const driftX = wave(time + index * 3, 31 + index * 7) * 17;
        const driftY = wave(time + index * 4, 24 + index * 5) * 9;
        const angle = wave(time + index * 2, 7) * 3;
        sprite.group.setAttribute("transform", `translate(${sprite.x + driftX} ${sprite.y + driftY}) rotate(${angle})`);
        sprite.group.setAttribute("opacity", nativeReady && !turtlesOnGpu ? ".95" : "0");
        animals.push({ species: "turtle", x: sprite.x + driftX, y: sprite.y + driftY, width: 140, height: 140, angle, phase: (time + index * .8) * 2 * Math.PI / 3.6, opacity: nativeReady ? .95 : 0 });
      });
      fauna?.draw(animals);
      if (!hasSea) {
        glints.forEach((glint, index) => {
          const { period, delay } = waterGlints[index];
          const phase = ((time + delay) % period) / period;
          const opacity = .22 * Math.min(1, time / 3) * Math.sin(phase * Math.PI) ** 2;
          glint.setAttribute("transform", `translate(${-phase * 25} ${-phase * 13})`);
          glint.setAttribute("stroke-opacity", String(opacity));
        });
        foamLines.forEach((line, index) => {
          const tide = .5 + .5 * wave(time + index * 1.6, 9.4 + index * .6);
          line.setAttribute("transform", `translate(${tide * 3} ${tide * 4})`);
          line.setAttribute("stroke-opacity", String(.07 + .2 * tide));
        });
      }
      const x = 24 * wave(time, 59) + 7 * wave(time, 31);
      const y = 15 * wave(time, 73) + 3 * wave(time, 9.5);
      const angle = 2.2 * wave(time, 11) + 0.8 * wave(time, 6.3);
      boat.setAttribute("transform", `translate(${x} ${y}) rotate(${angle} 1501 872)`);

      ripples.forEach((ripple, index) => {
        const age = time - index * 1.8;
        const phase = age < 0 ? 0 : (age / 5.4) % 1;
        const reach = 7 + phase * 29;
        const spread = 8 + phase * 18;
        ripple.setAttribute("d", `M ${reach} ${-spread} Q ${reach + 12} 0 ${reach} ${spread}`);
        ripple.setAttribute("stroke-opacity", String(0.28 * Math.sin(phase * Math.PI) ** 2));
      });
    },
    hide() {
      startedAt = null;
      waterBase.style.display = "none";
      sea?.hide();
      layer.style.display = "none";
      fauna?.hide();
    },
  };
  refreshFauna = () => {
    if (startedAt !== null) animation.draw(lastElapsed);
  };
  return animation;
}
