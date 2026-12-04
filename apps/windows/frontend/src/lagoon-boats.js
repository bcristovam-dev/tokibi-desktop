// @ts-check

const sailboatUrl = new URL("./assets/lagoon-sailboat.png", import.meta.url).href;
const sailWaterUrl = new URL("./assets/lagoon-sailboat-water.png", import.meta.url).href;
const dinghyUrl = new URL("./assets/lagoon-dinghy.png", import.meta.url).href;
const dinghyWaterUrl = new URL("./assets/lagoon-dinghy-water.png", import.meta.url).href;
const sailingPeriod = 132;
const wakeLifetime = 8.4;

/** @template {keyof SVGElementTagNameMap} T
 * @param {T} tag @param {Record<string, string | number>} [attributes]
 */
function svg(tag, attributes = {}) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
  return element;
}

/**
 * Positions and pivots use the 2560 × 1440 painting. Both ends of the sailing
 * route leave enough space for the hull, reflection and full wake to disappear.
 * @param {number} time
 */
function sailingPose(time) {
  const t = ((time / sailingPeriod + .41) % 1 + 1) % 1;
  const rest = 1 - t;
  const a = rest ** 3;
  const b = 3 * rest * rest * t;
  const c = 3 * rest * t * t;
  const d = t ** 3;
  const x = 2850 * a + 2440 * b + 1880 * c + 1480 * d;
  const y = 325 * a + 232 * b + 175 * c - 340 * d;
  const vx = -410 * rest * rest - 1120 * rest * t - 400 * t * t;
  const vy = -93 * rest * rest - 114 * rest * t - 515 * t * t;
  const roll = Math.atan2(vy, vx) * 180 / Math.PI + 155 + 1.6 * swell(time, 6.9);
  return { x, y: y + 2.3 * swell(time, 7.4), roll, routeAge: t * sailingPeriod };
}

/** @param {number} time @param {number} period */
const swell = (time, period) => Math.sin(2 * Math.PI * time / period);

/** @param {ReturnType<typeof sailingPose>} pose */
function stern(pose) {
  const radians = pose.roll * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  // The water meets the painted stern at (88, 29) in the hull sprite.
  return { x: pose.x + 88 * cos - 29 * sin, y: pose.y + 88 * sin + 29 * cos };
}

function createSailingWake() {
  const group = svg("g", { class: "lagoon-sailboat-wake", fill: "#b8e7d6" });
  const defs = svg("defs");
  const washFade = svg("linearGradient", { id: "lagoon-sailboat-wash" });
  washFade.append(
    svg("stop", { offset: 0, "stop-color": "#7dc7bc", "stop-opacity": .16 }),
    svg("stop", { offset: .55, "stop-color": "#7dc7bc", "stop-opacity": .095 }),
    svg("stop", { offset: 1, "stop-color": "#7dc7bc", "stop-opacity": 0 }),
  );
  defs.append(washFade);
  const wash = svg("path", { fill: "url(#lagoon-sailboat-wash)" });
  group.append(defs, wash);

  const foamShapes = [
    "M-6 1 Q-4 -2 -1 -.8 Q3 -.2 7 -1 Q5 2 1 1.3 Q-4 2 -6 1 Z M1 3 Q4 2.6 7 3.1 Q5 4.4 1 3 Z",
    "M-9 .3 Q-6 -1.8 -3 -.4 Q1 .8 5 -1 Q4 1.1 0 1.8 Q-3 .4 -9 .3 Z M6 1 Q9 -.6 12 .3 Q9 1.6 6 1 Z",
    "M-7 .2 Q-3 -2.6 1 -1.3 Q3 .2 6 -.8 Q6 .8 2 1.4 Q-2 .1 -7 .2 Z M-2 3 Q.5 2 3 3 Q2 4.2 -2 3 Z",
  ];
  const foam = Array.from({ length: 18 }, (_, index) => {
    const path = svg("path", { d: foamShapes[Math.floor(index / 3) % foamShapes.length] });
    group.append(path);
    return path;
  });

  /** @param {number} time @param {ReturnType<typeof sailingPose>} pose */
  function draw(time, pose) {
    const maxAge = Math.min(Math.max(0, pose.routeAge - .001), wakeLifetime);
    const north = [];
    const south = [];
    for (let step = 0; step <= 8; step++) {
      const ratio = step / 8;
      const point = stern(sailingPose(time - maxAge * ratio));
      const width = (5 + 13 * ratio) * (1 - ratio);
      north.push(`${point.x.toFixed(1)} ${(point.y - width).toFixed(1)}`);
      south.push(`${point.x.toFixed(1)} ${(point.y + width).toFixed(1)}`);
    }
    wash.setAttribute("d", `M ${north.join(" L ")} L ${south.reverse().join(" L ")} Z`);

    foam.forEach((fragment, index) => {
      const side = index % 3 - 1;
      const age = (time + index * wakeLifetime / foam.length) % wakeLifetime;
      // Skip pieces from the preceding crossing when the boat wraps off-screen.
      if (age > maxAge) {
        fragment.setAttribute("opacity", "0");
        return;
      }
      const previous = sailingPose(time - age);
      const point = stern(previous);
      const drift = side * (3 + age * 2.8) + 2.3 * swell(age + time * .28 + index, 3.8);
      const x = point.x + age * 1.35;
      const y = point.y + drift;
      const length = .54 + age * .13 + (index % 4) * .11;
      const width = .6 + age * .09;
      const turn = 24 + previous.roll + side * (7 + age) + 6 * swell(time * .58 + index, 6);
      const dissolve = Math.min(1, age / .55) * (1 - age / wakeLifetime) ** 1.65;
      const opacity = dissolve * (side === 0 ? .68 : .47);
      fragment.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${turn.toFixed(1)}) scale(${length.toFixed(2)} ${width.toFixed(2)})`);
      fragment.setAttribute("opacity", opacity.toFixed(3));
    });
  }
  return { group, draw };
}

/** Small reflections along the hull of the drifting canoe. */
export function createCanoeRipples() {
  const group = svg("g", { transform: "translate(1634 947) rotate(29)", fill: "#75b7ac" });
  // The paths sit beside the painted hull and end before the stern (x = 0).
  const upper = svg("path", {
    d: "M-82 -39Q-69 -38 -56 -32Q-64 -34 -71 -36Z M-50 -29Q-43 -27 -37 -23Q-44 -25 -50 -29Z",
  });
  const lower = svg("path", {
    d: "M-143 54Q-127 55 -109 50Q-128 57 -143 54Z M-102 48Q-95 46 -88 45Q-94 48 -102 48Z",
  });
  group.append(upper, lower);

  /** @param {number} time */
  function draw(time) {
    const upperSwell = .5 + .5 * swell(time, 6.8);
    const lowerSwell = .5 + .5 * swell(time + 2.4, 8.3);
    upper.setAttribute("transform", `translate(0 ${-3 * upperSwell})`);
    lower.setAttribute("transform", `translate(0 ${3 * lowerSwell})`);
    upper.setAttribute("opacity", String(.2 * (1 - upperSwell)));
    lower.setAttribute("opacity", String(.24 * (1 - lowerSwell)));
  }

  return { group, draw };
}

/**
 * Shows the patch and its boat together after both resources have loaded.
 * The original hull stays painted in if the cutout or patch is unavailable.
 * @param {SVGGElement} boat @param {SVGImageElement} hull @param {SVGImageElement} water
 * @param {string} hullUrl @param {string} waterUrl
 */
function waitForBoat(boat, hull, water, hullUrl, waterUrl) {
  boat.setAttribute("visibility", "hidden");
  water.setAttribute("visibility", "hidden");
  let loaded = 0;
  function reveal() {
    if (++loaded !== 2) return;
    boat.removeAttribute("visibility");
    water.removeAttribute("visibility");
  }
  hull.addEventListener("load", reveal, { once: true });
  water.addEventListener("load", reveal, { once: true });
  hull.setAttribute("href", hullUrl);
  water.setAttribute("href", waterUrl);
}

/** @param {SVGSVGElement} waterBase @param {SVGSVGElement} foreground */
export function createLagoonBoats(waterBase, foreground) {
  const sailWater = svg("image", { x: 2140, y: 0, width: 420, height: 390 });
  const dinghyWater = svg("image", { x: 0, y: 1080, width: 415, height: 360 });
  waterBase.append(sailWater, dinghyWater);

  const gradients = svg("defs");
  const shadowGradient = svg("radialGradient", { id: "lagoon-dinghy-shadow" });
  shadowGradient.append(
    svg("stop", { offset: 0, "stop-color": "#063f44", "stop-opacity": .58 }),
    svg("stop", { offset: .57, "stop-color": "#07434a", "stop-opacity": .45 }),
    svg("stop", { offset: 1, "stop-color": "#07434a", "stop-opacity": 0 }),
  );
  const fade = svg("linearGradient", { id: "lagoon-sail-reflection", x1: 0, y1: 0, x2: 0, y2: 1 });
  fade.append(svg("stop", { offset: 0, "stop-color": "#fff" }), svg("stop", { offset: 1, "stop-color": "#000" }));
  const reflectionMask = svg("mask", { id: "lagoon-sail-reflection-mask", maskUnits: "userSpaceOnUse", x: -154, y: 22, width: 308, height: 114 });
  reflectionMask.append(svg("rect", { x: -154, y: 22, width: 308, height: 114, fill: "url(#lagoon-sail-reflection)" }));
  gradients.append(shadowGradient, fade, reflectionMask);

  const sailboat = svg("g", { class: "lagoon-sailboat" });
  const sail = svg("g");
  const sailHull = svg("image", { id: "lagoon-sailboat-hull", x: -87, y: -149, width: 222, height: 190 });
  const reflection = svg("g", { mask: "url(#lagoon-sail-reflection-mask)" });
  const mirroredHull = svg("use", { href: "#lagoon-sailboat-hull" });
  reflection.append(mirroredHull);
  const wake = createSailingWake();
  sail.append(reflection, sailHull);
  sailboat.append(wake.group, sail);

  const dinghy = svg("g", { class: "lagoon-dinghy" });
  const hull = svg("g");
  const hullShadow = svg("ellipse", { cx: 13, cy: 18, rx: 109, ry: 47, transform: "rotate(-34 13 18)", fill: "url(#lagoon-dinghy-shadow)" });
  const mooring = svg("path", { fill: "none", stroke: "#b69b63", "stroke-width": 1.65, "stroke-linecap": "round" });
  const bowRipple = svg("path", { fill: "none", stroke: "#b5e8cc", "stroke-width": 1.4, "stroke-linecap": "round" });
  const dinghyHull = svg("image", { x: -108, y: -80, width: 217, height: 159 });
  hull.append(hullShadow, bowRipple, dinghyHull);
  dinghy.append(mooring, hull);

  foreground.append(gradients, sailboat, dinghy);
  waitForBoat(sailboat, sailHull, sailWater, sailboatUrl, sailWaterUrl);
  waitForBoat(dinghy, dinghyHull, dinghyWater, dinghyUrl, dinghyWaterUrl);

  /** @param {number} time */
  return function drawBoats(time) {
    const pose = sailingPose(time);
    sail.setAttribute("transform", `translate(${pose.x} ${pose.y}) rotate(${pose.roll})`);
    mirroredHull.setAttribute("transform", `translate(${3 * swell(time, 6)} 48) scale(1 -.55)`);
    reflection.setAttribute("opacity", String(.13 + .035 * swell(time, 7.4)));

    wake.draw(time, pose);

    const x = 165 + 7 * swell(time, 16.5);
    const y = 1237 + 4.5 * swell(time + 2, 10.3);
    const angle = 3.9 * swell(time, 11.8) + 1.1 * swell(time, 6.2);
    hull.setAttribute("transform", `translate(${x} ${y}) rotate(${angle})`);
    const sin = Math.sin(angle * Math.PI / 180);
    const cos = Math.cos(angle * Math.PI / 180);
    const tieX = x - 89 * cos - 40 * sin;
    const tieY = y - 89 * sin + 40 * cos;
    const slack = swell(time + 2, 10.3) * 3;
    mooring.setAttribute("d", `M -13 1339 Q 33 ${1331 + slack} ${tieX} ${tieY}`);
    const ripple = (time % 5.9) / 5.9;
    const crest = 44 + 24 * ripple;
    bowRipple.setAttribute("d", `M ${crest + 36} ${-crest - 10} q 21 3 25 29`);
    bowRipple.setAttribute("opacity", String(.4 * Math.sin(ripple * Math.PI) ** 2));
  };
}
