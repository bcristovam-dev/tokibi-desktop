// @ts-check

const fieldUrl = new URL("./assets/lagoon-sea-field.png", import.meta.url).href;
const vertex = `
  attribute vec2 corner;
  uniform vec2 visibleArt;
  varying vec2 uv;
  void main() {
    uv = .5 + .5 * vec2(corner.x, -corner.y) * visibleArt;
    gl_Position = vec4(corner, 0., 1.);
  }
`;

const fragment = `
  precision highp float;
  varying vec2 uv;
  uniform sampler2D field;
  uniform float time;
  float distanceFromEdge(vec2 p, vec2 start, vec2 end) {
    vec2 edge = end - start;
    vec2 offset = p - start;
    return (edge.x * offset.y - edge.y * offset.x) / length(edge);
  }
  void main() {
    // The guide stores shore distance, water exposure and clean painted light.
    vec3 guide = texture2D(field, uv).rgb;
    float wet = smoothstep(0., .23, guide.g);
    if (wet == 0.) { gl_FragColor = vec4(0.); return; }
    float shallow = clamp((guide.g - .24) / .76, 0., 1.);
    vec2 artSize = vec2(1280., 720.);
    vec2 p = uv * artSize;
    // Dry boards and fascia in V7, traced in half-resolution art coordinates.
    // Let reflections and foam continue around the submerged parts of the posts.
    if (p.x > 187. && p.x < 260. && p.y > 253. && p.y < 305.) {
      vec2 shoreBack = vec2(209., 256.);
      vec2 seaBack = vec2(258., 282.);
      vec2 seaFront = vec2(241., 302.);
      vec2 shoreFront = vec2(189., 274.);
      float inside = min(
        min(distanceFromEdge(p, shoreBack, seaBack), distanceFromEdge(p, seaBack, seaFront)),
        min(distanceFromEdge(p, seaFront, shoreFront), distanceFromEdge(p, shoreFront, shoreBack))
      );
      wet *= 1. - smoothstep(-1., .5, inside);
    }

    // Long crests enter from open water. Short ripples bend across their backs.
    float bend = sin(dot(p, vec2(.014, -.011)) + time * .16);
    float swell = dot(p, vec2(.023, .040)) + 1.2 * bend + time * .66;
    float crossSea = dot(p, vec2(-.035, .059)) + .9 * sin(swell * .72 - bend) + time * .43;
    vec2 drift = vec2(sin(swell) + .45 * cos(crossSea), .65 * cos(swell) + sin(crossSea));
    vec3 displaced = texture2D(field, uv + drift * mix(1.4, 2.6, shallow) / artSize).rgb;
    float refraction = (displaced.b - guide.b) * mix(.64, 1.35, shallow) * smoothstep(.04, .23, displaced.g);
    float patches = smoothstep(-.5, .80, sin(crossSea * .68) + .50 * cos(swell * .57));
    float ripple = dot(p, vec2(.078, .194)) + 1.7 * bend + 1.25 * sin(crossSea) + time * 1.06;
    float facets = sin(dot(p, vec2(.088, -.039)) + .9 * sin(ripple * .46) + time * .19);
    float crest = smoothstep(.63, .98, sin(ripple)) * patches * (.30 + .70 * smoothstep(-.55, .72, facets));

    // Broken filaments of refracted sunlight move over the shallow rock and sand.
    vec2 q = p * vec2(.112, .141) + drift * .48;
    float filaments = sin(q.x + 1.34 * sin(q.y * .73 + bend)) +
                      .82 * cos(q.y + .94 * sin(q.x * .67 - time * .24));
    float caustic = (1. - smoothstep(.045, .32, abs(filaments))) * (.38 + .62 * patches);

    float shoreDistance = guide.r * 64.;
    float tide = .5 + .5 * sin(time * .73 + dot(p, vec2(.017, -.012)) + .5 * bend);
    float wash = 3.4 + 6.2 * tide + 1.25 * sin(ripple * .62);
    float lace = smoothstep(-.8, .52, sin(ripple * .83) + .65 * cos(crossSea));
    float foam = (1. - smoothstep(.35, 2.9, abs(shoreDistance - wash))) * lace * (.33 + .67 * tide);

    float light = refraction + .024 * sin(swell) + .012 * sin(crossSea) +
                  .064 * crest + shallow * shallow * .14 * caustic + .25 * foam;
    float sunset = smoothstep(.49, .76, guide.b) * (1. - smoothstep(.13, .25, uv.y)) * smoothstep(.51, .65, uv.x);
    vec3 highlight = mix(vec3(.76, .96, .87), vec3(1., .86, .51), sunset);
    vec3 tint = light >= 0. ? highlight : vec3(.015, .105, .15);
    float alpha = wet * min(.45, light >= 0. ? light : -1.65 * light);
    gl_FragColor = vec4(tint * alpha, alpha);
  }
`;

/** Water is composited between the clean painting and the boats and swimmers.
 * @param {HTMLElement} surface */
export function createLagoonSea(surface) {
  const canvas = document.createElement("canvas");
  canvas.className = "lagoon-sea";
  canvas.width = canvas.height = 1;
  canvas.setAttribute("aria-hidden", "true");
  Object.assign(canvas.style, {
    position: "absolute", inset: "0", width: "100%", height: "100%", display: "none", pointerEvents: "none",
  });
  const gl = canvas.getContext("webgl", {
    alpha: true, premultipliedAlpha: true, depth: false, stencil: false, antialias: false, powerPreference: "low-power",
  });
  if (!gl) return null;

  const program = gl.createProgram();
  if (!program) return null;
  for (const [type, code] of /** @type {[number, string][]} */ ([[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]])) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, "corner");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  const timeUniform = gl.getUniformLocation(program, "time");
  const visibleArt = gl.getUniformLocation(program, "visibleArt");
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  let ready = false;
  const field = new Image();
  field.onload = () => {
    if (gl.isContextLost()) return;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, field);
    ready = true;
  };
  field.src = fieldUrl;
  canvas.addEventListener("webglcontextlost", () => {
    ready = false;
    canvas.style.display = "none";
  });
  surface.append(canvas);
  let lastWidth = 0;
  let lastHeight = 0;
  return {
    /** @param {number} time */
    draw(time) {
      const width = surface.clientWidth;
      const height = surface.clientHeight;
      if (!ready || !width || !height) return false;
      if (width !== lastWidth || height !== lastHeight) {
        const bitmapScale = Math.min(1, 896 / width, 504 / height);
        canvas.width = Math.max(1, Math.round(width * bitmapScale));
        canvas.height = Math.max(1, Math.round(height * bitmapScale));
        gl.viewport(0, 0, canvas.width, canvas.height);
        const cover = Math.max(width / 1280, height / 720);
        gl.uniform2f(visibleArt, width / (1280 * cover), height / (720 * cover));
        lastWidth = width;
        lastHeight = height;
        canvas.style.display = "block";
      }
      gl.uniform1f(timeUniform, time);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return true;
    },
    hide() {
      if (!lastWidth) return;
      canvas.style.display = "none";
      canvas.width = canvas.height = 1;
      lastWidth = lastHeight = 0;
    },
  };
}
