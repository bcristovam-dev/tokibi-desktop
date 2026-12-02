// @ts-check

const artwork = {
  fish: new URL("./assets/lagoon-fish.png", import.meta.url).href,
  turtle: new URL("./assets/lagoon-native-turtle-swim.png", import.meta.url).href,
  ray: new URL("./assets/lagoon-ray-swim.png", import.meta.url).href,
};

// A região cobre as rotas da fauna, sem alocar um framebuffer para a tela toda.
const faunaRegion = { left: 400, top: 480, width: 2120, height: 760 };

const vertexShader = `
attribute vec2 corner;
uniform vec2 resolution;
uniform vec2 center;
uniform vec2 size;
uniform float angle;
uniform vec4 bounds;
uniform vec2 finPivot;
uniform float finAngle;
varying vec2 uv;
void main() {
  uv = mix(bounds.xy, bounds.zw, (corner + 1.0) * 0.5);
  vec2 pivot = (finPivot - 0.5) * size;
  vec2 offset = (uv - 0.5) * size - pivot;
  float fc = cos(finAngle);
  float fs = sin(finAngle);
  vec2 point = pivot + vec2(fc * offset.x - fs * offset.y, fs * offset.x + fc * offset.y);
  float c = cos(angle);
  float s = sin(angle);
  vec2 screen = center + vec2(c * point.x - s * point.y, s * point.x + c * point.y);
  gl_Position = vec4(screen.x / resolution.x * 2.0 - 1.0, 1.0 - screen.y / resolution.y * 2.0, 0.0, 1.0);
}
`;

const fragmentShader = `
precision mediump float;
uniform sampler2D painting;
uniform float phase;
uniform float species;
uniform float alpha;
uniform float part;
varying vec2 uv;

// Each fin is drawn behind the intact shell, with a soft overlap at its joint.
float turtleFin(vec2 p, float index) {
  if (index < 1.5) {
    float edge = 0.33 - 0.23 * max(0.0, p.x - 0.35);
    return smoothstep(0.27, 0.32, p.x) * (1.0 - smoothstep(0.62, 0.67, p.x)) * (1.0 - smoothstep(edge - 0.01, edge + 0.005, p.y));
  }
  if (index < 2.5) return (1.0 - smoothstep(0.36, 0.40, p.x)) * smoothstep(0.46, 0.50, p.y);
  if (index < 3.5) return smoothstep(0.62, 0.67, p.x) * smoothstep(0.56, 0.59, p.y);
  return smoothstep(0.78, 0.82, p.x) * smoothstep(0.39, 0.42, p.y) * (1.0 - smoothstep(0.54, 0.58, p.y));
}
float turtleBody(vec2 p) {
  float upper = smoothstep(0.29, 0.33, p.x) * (1.0 - smoothstep(0.62, 0.67, p.x)) * (1.0 - smoothstep(0.30, 0.315, p.y));
  float lower = (1.0 - smoothstep(0.35, 0.39, p.x)) * smoothstep(0.50, 0.53, p.y);
  float rear = smoothstep(0.64, 0.68, p.x) * smoothstep(0.58, 0.61, p.y);
  float tip = smoothstep(0.81, 0.84, p.x) * smoothstep(0.39, 0.42, p.y) * (1.0 - smoothstep(0.54, 0.58, p.y));
  return 1.0 - max(max(upper, lower), max(rear, tip));
}
void main() {
  vec2 sampleUv = uv;
  float mask = 1.0;
  bool fish = species < 0.5;
  if (fish) {
    // Keep the head steady while a wave travels toward the tail.
    float tail = 1.0 - smoothstep(0.12, 0.78, uv.x);
    sampleUv.y += sin(phase + uv.x * 7.0) * 0.16 * tail * tail;
  } else if (species < 1.5) {
    mask = part < 0.5 ? turtleBody(uv) : turtleFin(uv, part);
  } else {
    // The ray's wing tips broaden and contract as it swims.
    float span = 1.0 + sin(phase) * 0.18;
    sampleUv.y = 0.5 + (uv.y - 0.5) / span;
  }
  if (sampleUv.x < 0.0 || sampleUv.x > 1.0 || sampleUv.y < 0.0 || sampleUv.y > 1.0) {
    gl_FragColor = vec4(0.0);
  } else {
    // The compact fish texture is a single clean pose. The other textures are sheets.
    vec4 pixel = texture2D(painting, vec2(sampleUv.x * (fish ? 1.0 : 0.25), sampleUv.y));
    if (fish) pixel.rgb = pixel.rgb * vec3(0.90, 0.97, 1.0) + pixel.a * vec3(0.0, 0.025, 0.035);
    gl_FragColor = pixel * (alpha * mask);
  }
}
`;

/** @typedef {"fish" | "turtle" | "ray"} Species */
/** @typedef {{ species: Species, x: number, y: number, width: number, height: number, angle: number, phase: number, opacity: number }} Animal */

// UV bounds and pivots refer to the first pose of each painted sprite sheet.
const turtleFinRig = [
  { bounds: [0.24, 0.16, 0.70, 0.37], pivot: [0.35, 0.34], amplitude: -0.34, delay: 0 },
  { bounds: [0.16, 0.41, 0.47, 0.73], pivot: [0.32, 0.46], amplitude: 0.34, delay: 0 },
  { bounds: [0.55, 0.50, 0.90, 0.72], pivot: [0.65, 0.55], amplitude: 0.23, delay: 0.6 },
  { bounds: [0.71, 0.36, 0.94, 0.60], pivot: [0.76, 0.47], amplitude: -0.18, delay: 0.6 },
];

/**
 * Draws the fauna on a single bounded surface. Returns null when WebGL is unavailable.
 * @param {HTMLElement} surface
 * @param {Array<[number, number]>} dockOutline
 * @param {() => void} onUnavailable
 */
export function createLagoonFauna(surface, dockOutline, onUnavailable) {
  const canvas = document.createElement("canvas");
  canvas.className = "lagoon-fauna";
  canvas.setAttribute("aria-hidden", "true");
  Object.assign(canvas.style, {
    position: "absolute", left: "0", top: "0",
    display: "none", pointerEvents: "none",
  });
  // Trace the canvas perimeter and the dock as a hole. The shared edge
  // between their starting points is traversed twice, so it cuts no pixels.
  const dock = dockOutline.map(([x, y]) => {
    const left = (x - faunaRegion.left) / faunaRegion.width * 100;
    const top = (y - faunaRegion.top) / faunaRegion.height * 100;
    return `${left}% ${top}%`;
  });
  canvas.style.clipPath = `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${dock.join(", ")}, ${dock[0]})`;
  const context = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, powerPreference: "low-power" });
  if (!context) return null;
  const gl = context;

  /** @param {number} type @param {string} source */
  function compile(type, source) {
    const shader = gl.createShader(type);
    if (!shader) throw new Error("Não foi possível criar o shader da fauna.");
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const message = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error("Shader da fauna inválido: " + message);
    }
    return shader;
  }

  const program = gl.createProgram();
  if (!program) return null;
  try {
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vertexShader));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragmentShader));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  } catch {
    return null;
  }

  const buffer = gl.createBuffer();
  if (!buffer) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, "corner");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  const uniforms = {
    resolution: gl.getUniformLocation(program, "resolution"),
    center: gl.getUniformLocation(program, "center"),
    size: gl.getUniformLocation(program, "size"),
    angle: gl.getUniformLocation(program, "angle"),
    phase: gl.getUniformLocation(program, "phase"),
    species: gl.getUniformLocation(program, "species"),
    alpha: gl.getUniformLocation(program, "alpha"),
    bounds: gl.getUniformLocation(program, "bounds"),
    finPivot: gl.getUniformLocation(program, "finPivot"),
    finAngle: gl.getUniformLocation(program, "finAngle"),
    part: gl.getUniformLocation(program, "part"),
  };
  gl.uniform1i(gl.getUniformLocation(program, "painting"), 0);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const viewportLimit = /** @type {Int32Array} */ (gl.getParameter(gl.MAX_VIEWPORT_DIMS));
  const renderbufferLimit = /** @type {number} */ (gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));

  /** @type {Partial<Record<Species, WebGLTexture>>} */
  const textures = {};
  let lost = false;
  canvas.addEventListener("webglcontextlost", () => {
    lost = true;
    canvas.style.display = "none";
    onUnavailable();
  });

  for (const species of /** @type {Species[]} */ (Object.keys(artwork))) {
    const image = new Image();
    image.addEventListener("load", () => {
      if (lost) return;
      const texture = gl.createTexture();
      if (!texture) return;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      textures[species] = texture;
    }, { once: true });
    image.src = artwork[species];
  }
  surface.append(canvas);
  let lastLayout = "";

  return {
    /** @param {Species} species */
    has(species) { return !lost && Boolean(textures[species]); },
    /** @param {Animal[]} animals */
    draw(animals) {
      if (lost) return;
      const { width, height } = surface.getBoundingClientRect();
      if (!width || !height) return;
      const artScale = Math.max(width / 2560, height / 1440);
      const pixelScale = Math.min(
        1,
        artScale * (window.devicePixelRatio || 1),
        viewportLimit[0] / faunaRegion.width,
        viewportLimit[1] / faunaRegion.height,
        renderbufferLimit / faunaRegion.width,
        renderbufferLimit / faunaRegion.height,
      );
      const bitmapWidth = Math.max(1, Math.round(faunaRegion.width * pixelScale));
      const bitmapHeight = Math.max(1, Math.round(faunaRegion.height * pixelScale));
      if (canvas.width !== bitmapWidth) canvas.width = bitmapWidth;
      if (canvas.height !== bitmapHeight) canvas.height = bitmapHeight;
      const left = (width - 2560 * artScale) / 2 + faunaRegion.left * artScale;
      const top = (height - 1440 * artScale) / 2 + faunaRegion.top * artScale;
      const layout = [left, top, faunaRegion.width * artScale, faunaRegion.height * artScale].join(",");
      if (layout !== lastLayout) {
        canvas.style.left = left + "px";
        canvas.style.top = top + "px";
        canvas.style.width = faunaRegion.width * artScale + "px";
        canvas.style.height = faunaRegion.height * artScale + "px";
        lastLayout = layout;
      }
      canvas.style.display = "block";
      gl.viewport(0, 0, bitmapWidth, bitmapHeight);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(uniforms.resolution, bitmapWidth, bitmapHeight);
      const scaleX = bitmapWidth / faunaRegion.width;
      const scaleY = bitmapHeight / faunaRegion.height;
      for (const animal of animals) {
        const texture = textures[animal.species];
        if (!texture || animal.opacity <= 0) continue;
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.uniform2f(uniforms.center, (animal.x - faunaRegion.left) * scaleX, (animal.y - faunaRegion.top) * scaleY);
        gl.uniform2f(uniforms.size, animal.width * scaleX, animal.height * scaleY);
        gl.uniform1f(uniforms.angle, animal.angle * Math.PI / 180);
        gl.uniform1f(uniforms.phase, animal.phase);
        gl.uniform1f(uniforms.species, { fish: 0, turtle: 1, ray: 2 }[animal.species]);
        gl.uniform1f(uniforms.alpha, animal.opacity);
        const finRig = animal.species === "turtle" ? turtleFinRig : null;
        finRig?.forEach((fin, index) => {
          gl.uniform1f(uniforms.part, index + 1);
          gl.uniform4f(uniforms.bounds, fin.bounds[0], fin.bounds[1], fin.bounds[2], fin.bounds[3]);
          gl.uniform2f(uniforms.finPivot, fin.pivot[0], fin.pivot[1]);
          gl.uniform1f(uniforms.finAngle, Math.sin(animal.phase - fin.delay) * fin.amplitude);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        });
        gl.uniform1f(uniforms.part, 0);
        gl.uniform4f(uniforms.bounds, 0, 0, 1, 1);
        gl.uniform2f(uniforms.finPivot, 0.5, 0.5);
        gl.uniform1f(uniforms.finAngle, 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    },
    hide() { canvas.style.display = "none"; },
  };
}
