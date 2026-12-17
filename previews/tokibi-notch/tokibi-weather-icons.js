/* Ilustrações portadas de tokibi-dock-ai/apps/windows/frontend/src/components/weather-icon.ts. */
"use strict";

/** Traduz a previsão do Notch para as ilustrações e os rótulos usados nos dois painéis.
 * @param {number|null|undefined} code Código da condição recebido da previsão.
 * @param {boolean} day Indica iluminação diurna na cidade consultada.
 */
function notchWeatherCondition(code, day) {
  if (code === 0) return day ? ["clear_day", "Céu limpo"] : ["clear_night", "Noite limpa"];
  if (code === 1 || code === 2) return [day ? "partly_cloudy" : "night_cloudy", "Poucas nuvens"];
  if (code === 3) return ["cloudy", "Nublado"];
  if (code === 45 || code === 48) return ["fog", "Neblina"];
  if ([51, 53, 55, 56, 57].includes(code)) return ["rain", "Garoa"];
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return ["rain", "Chuva"];
  if ([71, 73, 75, 77, 85, 86].includes(code)) return ["snow", "Neve"];
  if ([95, 96, 99].includes(code)) return ["storm", "Tempestade"];
  return ["", "Condição indisponível"];
}

const mountWeatherIcons = (() => {
  const SVG_NS = "http://www.w3.org/2000/svg";
  /** Sequenciador global monotônico que garante IDs únicos para gradientes em cada instância `<svg>`. */
  let weatherIconInstanceSeq = 0;
  /** Lista fechada das condições meteorológicas aceitas para evitar atributos arbitrários no DOM. */
  const VALID_WEATHER_KINDS = new Set([
      "clear_day",
      "clear_night",
      "partly_cloudy",
      "night_cloudy",
      "cloudy",
      "rain",
      "storm",
      "snow",
      "wind",
      "fog",
  ]);
  /** Verifica em tempo de execução se um valor vindo do DOM corresponde a uma condição meteorológica válida.
   * @param value Valor textual bruto lido de `data-weather-kind`.
   * @returns `true` quando pertence ao catálogo fechado de `WeatherConditionKind`.
   */
  function isWeatherConditionKind(value) {
      return value !== undefined && VALID_WEATHER_KINDS.has(value);
  }
  /** Cria um nó SVG tipado com atributos básicos aplicados com segurança sem `innerHTML`.
   * @param tag Nome do elemento SVG (`svg`, `defs`, `g`, `path`, `circle`, `rect`, `radialGradient`, `linearGradient`, `stop`).
   * @param attrs Mapa opcional de atributos aplicados diretamente no elemento.
   * @returns Nó SVG recém-instanciado pronto para anexação.
   */
  function createSvgEl(tag, attrs) {
      const el = document.createElementNS(SVG_NS, tag);
      if (attrs) {
          // Aplica somente os pares declarados para montar o desenho vetorial sem analisar strings HTML.
          for (const [key, val] of Object.entries(attrs)) {
              el.setAttribute(key, String(val));
          }
      }
      return el;
  }
  /** Anexa um `<linearGradient>` multi-paradas ao `<defs>` de uma ilustração meteorológica.
   * @param defs Nó `<defs>` destino dentro do SVG atual.
   * @param id Identificador único desta instância de gradiente.
   * @param coords Direção (`x1`, `y1`, `x2`, `y2`) em porcentagem de objeto.
   * @param stops Lista ordenada de paradas `[offset, cor, opacidade]`.
   * @returns `void`.
   */
  function addLinearGradient(defs, id, coords, stops) {
      const grad = createSvgEl("linearGradient", {
          id,
          x1: coords.x1,
          y1: coords.y1,
          x2: coords.x2,
          y2: coords.y2,
      });
      for (const [offset, color, opacity] of stops) {
          const attrs = { offset, "stop-color": color };
          if (opacity !== undefined)
              attrs["stop-opacity"] = opacity;
          grad.appendChild(createSvgEl("stop", attrs));
      }
      defs.appendChild(grad);
  }
  /** Anexa um `<radialGradient>` 3D (usado em esferas solares e halos) ao `<defs>` do SVG.
   * @param defs Nó `<defs>` destino dentro do SVG atual.
   * @param id Identificador único desta instância de gradiente.
   * @param coords Centro focal e raio (`cx`, `cy`, `fx`, `fy`, `r`).
   * @param stops Lista ordenada de paradas `[offset, cor, opacidade]`.
   * @returns `void`.
   */
  function addRadialGradient(defs, id, coords, stops) {
      const attrs = { id, cx: coords.cx, cy: coords.cy, r: coords.r };
      if (coords.fx)
          attrs.fx = coords.fx;
      if (coords.fy)
          attrs.fy = coords.fy;
      const grad = createSvgEl("radialGradient", attrs);
      for (const [offset, color, opacity] of stops) {
          const stopAttrs = { offset, "stop-color": color };
          if (opacity !== undefined)
              stopAttrs["stop-opacity"] = opacity;
          grad.appendChild(createSvgEl("stop", stopAttrs));
      }
      defs.appendChild(grad);
  }
  /** Desenha uma gota 3D translúcida usada no estado de chuva, mantendo o traço padronizado.
   * @param cx Posição horizontal do centro da gota (`viewBox` 64×64).
   * @param cy Topo da ponta da gota.
   * @param fill Referência `url(#...)` para o gradiente azul ciano 3D.
   * @param cls Classe CSS de animação escalonada (`rain-drop--1`, `rain-drop--2`, `rain-drop--3`).
   * @returns Grupo `<g>` contendo o corpo e o brilho especular da gota.
   */
  function buildRainDrop(cx, cy, fill, cls) {
      const g = createSvgEl("g", { class: `wi-drop ${cls}` });
      const d = `M ${cx} ${cy} C ${cx + 3.2} ${cy + 4.4}, ${cx + 3.6} ${cy + 7.2}, ${cx} ${cy + 9} C ${cx - 3.6} ${cy + 7.2}, ${cx - 3.2} ${cy + 4.4}, ${cx} ${cy} Z`;
      g.appendChild(createSvgEl("path", { d, fill }));
      g.appendChild(createSvgEl("ellipse", {
          cx: cx - 0.8,
          cy: cy + 5.6,
          rx: 0.7,
          ry: 1.4,
          fill: "#e0f7ff",
          opacity: 0.65,
      }));
      return g;
  }
  /** Constrói uma estrela brilhante de 4 pontas usada nas cenas noturnas.
   * @param cx Centro horizontal no `viewBox` 64×64.
   * @param cy Centro vertical no `viewBox` 64×64.
   * @param r Raio máximo das pontas.
   * @param cls Classe CSS para alternar piscadas em fases diferentes.
   * @returns Caminho `<path>` dourado-claro.
   */
  function buildSparkle(cx, cy, r, cls) {
      const ir = r * 0.28;
      const d = [
          `M ${cx} ${cy - r}`,
          `Q ${cx + ir} ${cy - ir} ${cx + r} ${cy}`,
          `Q ${cx + ir} ${cy + ir} ${cx} ${cy + r}`,
          `Q ${cx - ir} ${cy + ir} ${cx - r} ${cy}`,
          `Q ${cx - ir} ${cy - ir} ${cx} ${cy - r} Z`,
      ].join(" ");
      return createSvgEl("path", { d, fill: "#fef08a", class: cls });
  }
  /** Forma volumétrica suave da nuvem principal (frontal) alinhada ao estilo 3D suave de referência. */
  const FRONT_CLOUD_PATH = "M 16.5 47 H 46.5 C 52.8 47 57.5 42.2 57.5 36.2 C 57.5 30.6 53.3 25.9 47.7 25.4 C 45.7 17.7 38.7 12.2 30.3 12.2 C 20.9 12.2 13.3 19.6 12.9 28.9 C 8.3 29.8 4.8 33.9 4.8 38.7 C 4.8 43.3 8.8 47 16.5 47 Z";
  /** Forma secundária em profundidade (nuvem traseira deslocada à esquerda). */
  const BACK_CLOUD_PATH = "M 13.5 41 H 38.5 C 43.4 41 47.2 37.2 47.2 32.4 C 47.2 27.9 43.8 24.1 39.2 23.7 C 37.6 17.5 31.9 13 25 13 C 17.4 13 11.3 19 11 26.6 C 7.2 27.3 4.4 30.6 4.4 34.4 C 4.4 38.1 7.6 41 13.5 41 Z";
  /** Constrói a ilustração SVG animada em camadas 3D para a condição climática informada.
   * @param kind Condição fechada vinda do backend (`clear_day`, `partly_cloudy`, `rain`, `storm`, etc.).
   * @returns Elemento `<svg>` autocontido com gradientes únicos e grupos prontos para animações CSS.
   */
  function buildWeatherIllustrationSvg(kind) {
      weatherIconInstanceSeq += 1;
      const uid = `w${weatherIconInstanceSeq}`;
      const svg = createSvgEl("svg", {
          viewBox: "0 0 64 64",
          class: `wi-svg wi-svg--${kind}`,
          "aria-hidden": "true",
          focusable: "false",
      });
      const defs = createSvgEl("defs");
      svg.appendChild(defs);
      // Paleta de gradientes reutilizáveis por cena mantendo IDs únicos por instância.
      const sunGradId = `${uid}-sun`;
      const haloGradId = `${uid}-halo`;
      const frontCloudGradId = `${uid}-fcloud`;
      const backCloudGradId = `${uid}-bcloud`;
      const stormFrontGradId = `${uid}-scloud`;
      const stormBackGradId = `${uid}-sbcloud`;
      const rainCloudGradId = `${uid}-rcloud`;
      const boltGradId = `${uid}-bolt`;
      const dropGradId = `${uid}-drop`;
      const moonGradId = `${uid}-moon`;
      addRadialGradient(defs, sunGradId, { cx: "36%", cy: "30%", fx: "32%", fy: "26%", r: "68%" }, [
          ["0%", "#fff9c4"],
          ["42%", "#ffd538"],
          ["82%", "#f59e0b"],
          ["100%", "#ea8607"],
      ]);
      addRadialGradient(defs, haloGradId, { cx: "50%", cy: "50%", r: "50%" }, [
          ["0%", "#fde047", 0.48],
          ["58%", "#fbbf24", 0.2],
          ["100%", "#f59e0b", 0],
      ]);
      addLinearGradient(defs, frontCloudGradId, { x1: "22%", y1: "8%", x2: "78%", y2: "96%" }, [
          ["0%", "#ffffff"],
          ["52%", "#e7ecf7"],
          ["100%", "#b9c4da"],
      ]);
      addLinearGradient(defs, backCloudGradId, { x1: "18%", y1: "10%", x2: "82%", y2: "95%" }, [
          ["0%", "#95a0bc"],
          ["60%", "#6d7894"],
          ["100%", "#535d78"],
      ]);
      addLinearGradient(defs, rainCloudGradId, { x1: "22%", y1: "10%", x2: "80%", y2: "96%" }, [
          ["0%", "#c8d2e6"],
          ["55%", "#8e9bb8"],
          ["100%", "#626e8c"],
      ]);
      addLinearGradient(defs, stormFrontGradId, { x1: "22%", y1: "8%", x2: "80%", y2: "96%" }, [
          ["0%", "#686e82"],
          ["52%", "#44495c"],
          ["100%", "#2a2e3c"],
      ]);
      addLinearGradient(defs, stormBackGradId, { x1: "18%", y1: "10%", x2: "82%", y2: "95%" }, [
          ["0%", "#4c5163"],
          ["100%", "#242733"],
      ]);
      addLinearGradient(defs, boltGradId, { x1: "25%", y1: "0%", x2: "75%", y2: "100%" }, [
          ["0%", "#fef08a"],
          ["45%", "#facc15"],
          ["100%", "#f59e0b"],
      ]);
      addLinearGradient(defs, dropGradId, { x1: "20%", y1: "0%", x2: "80%", y2: "100%" }, [
          ["0%", "#7dd3fc"],
          ["55%", "#0ea5e9"],
          ["100%", "#0369a1"],
      ]);
      addLinearGradient(defs, moonGradId, { x1: "15%", y1: "12%", x2: "85%", y2: "88%" }, [
          ["0%", "#fef9c3"],
          ["52%", "#fde047"],
          ["100%", "#f59e0b"],
      ]);
      if (kind === "clear_day") {
          svg.appendChild(createSvgEl("circle", { cx: 32, cy: 32, r: 27, fill: `url(#${haloGradId})`, class: "wi-sun-halo" }));
          svg.appendChild(createSvgEl("circle", { cx: 32, cy: 32, r: 17.5, fill: `url(#${sunGradId})`, class: "wi-sun-core" }));
          return svg;
      }
      if (kind === "partly_cloudy") {
          const sunG = createSvgEl("g", { class: "wi-sun-peek" });
          sunG.appendChild(createSvgEl("circle", { cx: 22, cy: 23, r: 19, fill: `url(#${haloGradId})` }));
          sunG.appendChild(createSvgEl("circle", { cx: 22, cy: 23, r: 11.5, fill: `url(#${sunGradId})` }));
          svg.appendChild(sunG);
          const cloudG = createSvgEl("g", { class: "wi-cloud-front", transform: "translate(5 3) scale(0.92)" });
          cloudG.appendChild(createSvgEl("path", { d: FRONT_CLOUD_PATH, fill: `url(#${frontCloudGradId})` }));
          svg.appendChild(cloudG);
          return svg;
      }
      if (kind === "clear_night") {
          const moonG = createSvgEl("g", { class: "wi-moon-sway" });
          moonG.appendChild(createSvgEl("circle", { cx: 30, cy: 32, r: 24, fill: `url(#${haloGradId})`, opacity: 0.72 }));
          moonG.appendChild(createSvgEl("path", {
              d: "M 36 14 C 24 14.5 16 23.5 16 34 C 16 44.8 24.8 52.8 35.8 52 C 41.2 51.6 45.8 49.1 48.8 45.1 C 41.5 46.5 34.4 41.7 33 34.3 C 31.6 26.8 35.8 19.6 42.9 16.5 C 40.7 14.9 38.4 14 36 14 Z",
              fill: `url(#${moonGradId})`,
          }));
          svg.appendChild(moonG);
          svg.appendChild(buildSparkle(48, 18, 4.4, "wi-star wi-star--1"));
          svg.appendChild(buildSparkle(44, 31, 2.7, "wi-star wi-star--2"));
          return svg;
      }
      if (kind === "night_cloudy") {
          const moonG = createSvgEl("g", { class: "wi-moon-sway" });
          moonG.appendChild(createSvgEl("circle", { cx: 41, cy: 23, r: 17, fill: `url(#${haloGradId})`, opacity: 0.58 }));
          moonG.appendChild(createSvgEl("path", {
              d: "M 42.5 10.5 C 34.8 11.2 29.8 17.6 30.4 25.1 C 31 32.7 37.3 38.1 45 37.5 C 48.7 37.2 51.8 35.4 53.7 32.6 C 48.6 33.5 43.9 29.9 43.1 24.8 C 42.3 19.8 45.2 14.9 49.9 12.8 C 47.7 11.2 45.1 10.3 42.5 10.5 Z",
              fill: `url(#${moonGradId})`,
          }));
          svg.appendChild(moonG);
          svg.appendChild(buildSparkle(17, 16, 3.2, "wi-star wi-star--1"));
          const cloudG = createSvgEl("g", { class: "wi-cloud-front", transform: "translate(1 6) scale(0.9)" });
          cloudG.appendChild(createSvgEl("path", { d: FRONT_CLOUD_PATH, fill: `url(#${frontCloudGradId})` }));
          svg.appendChild(cloudG);
          return svg;
      }
      if (kind === "rain") {
          const backG = createSvgEl("g", { class: "wi-cloud-back", transform: "translate(0 -3)" });
          backG.appendChild(createSvgEl("path", { d: BACK_CLOUD_PATH, fill: `url(#${backCloudGradId})` }));
          svg.appendChild(backG);
          const frontG = createSvgEl("g", { class: "wi-cloud-front", transform: "translate(6 -3) scale(0.9)" });
          frontG.appendChild(createSvgEl("path", { d: FRONT_CLOUD_PATH, fill: `url(#${rainCloudGradId})` }));
          svg.appendChild(frontG);
          svg.appendChild(buildRainDrop(22, 43, `url(#${dropGradId})`, "wi-drop--1"));
          svg.appendChild(buildRainDrop(33, 45, `url(#${dropGradId})`, "wi-drop--2"));
          svg.appendChild(buildRainDrop(43, 42, `url(#${dropGradId})`, "wi-drop--3"));
          return svg;
      }
      if (kind === "storm") {
          const backG = createSvgEl("g", { class: "wi-cloud-back", transform: "translate(0 -4)" });
          backG.appendChild(createSvgEl("path", { d: BACK_CLOUD_PATH, fill: `url(#${stormBackGradId})` }));
          svg.appendChild(backG);
          const frontG = createSvgEl("g", { class: "wi-cloud-front", transform: "translate(6 -4) scale(0.9)" });
          frontG.appendChild(createSvgEl("path", { d: FRONT_CLOUD_PATH, fill: `url(#${stormFrontGradId})` }));
          svg.appendChild(frontG);
          svg.appendChild(createSvgEl("path", {
              d: "M 34.5 29.5 L 25.5 42.5 H 32.5 L 29.5 55.5 L 41.5 39.5 H 34 Z",
              fill: `url(#${boltGradId})`,
              class: "wi-bolt",
          }));
          return svg;
      }
      if (kind === "snow") {
          const backG = createSvgEl("g", { class: "wi-cloud-back", transform: "translate(0 -4)" });
          backG.appendChild(createSvgEl("path", { d: BACK_CLOUD_PATH, fill: `url(#${backCloudGradId})`, opacity: 0.7 }));
          svg.appendChild(backG);
          const frontG = createSvgEl("g", { class: "wi-cloud-front", transform: "translate(6 -4) scale(0.9)" });
          frontG.appendChild(createSvgEl("path", { d: FRONT_CLOUD_PATH, fill: `url(#${frontCloudGradId})` }));
          svg.appendChild(frontG);
          svg.appendChild(createSvgEl("circle", { cx: 22, cy: 48, r: 2.3, fill: "#e0f2fe", class: "wi-snow wi-snow--1" }));
          svg.appendChild(createSvgEl("circle", { cx: 33, cy: 50, r: 2.6, fill: "#ffffff", class: "wi-snow wi-snow--2" }));
          svg.appendChild(createSvgEl("circle", { cx: 43, cy: 47, r: 2.1, fill: "#bae6fd", class: "wi-snow wi-snow--3" }));
          return svg;
      }
      if (kind === "wind" || kind === "fog") {
          const cloudG = createSvgEl("g", { class: "wi-cloud-front", transform: "translate(5 -6) scale(0.84)" });
          cloudG.appendChild(createSvgEl("path", { d: FRONT_CLOUD_PATH, fill: `url(#${rainCloudGradId})` }));
          svg.appendChild(cloudG);
          svg.appendChild(createSvgEl("rect", {
              x: 11,
              y: 38,
              width: 34,
              height: 3.4,
              rx: 1.7,
              fill: "#cbd5e1",
              opacity: 0.85,
              class: "wi-wind-band wi-wind-band--1",
          }));
          svg.appendChild(createSvgEl("rect", {
              x: 17,
              y: 45,
              width: 36,
              height: 3.4,
              rx: 1.7,
              fill: "#94a3b8",
              opacity: 0.78,
              class: "wi-wind-band wi-wind-band--2",
          }));
          svg.appendChild(createSvgEl("rect", {
              x: 14,
              y: 52,
              width: 28,
              height: 3.2,
              rx: 1.6,
              fill: "#cbd5e1",
              opacity: 0.68,
              class: "wi-wind-band wi-wind-band--3",
          }));
          return svg;
      }
      // `cloudy`: nuvem traseira e dianteira em camadas foscas com movimento em paralaxe.
      const backG = createSvgEl("g", { class: "wi-cloud-back", transform: "translate(1 1)" });
      backG.appendChild(createSvgEl("path", { d: BACK_CLOUD_PATH, fill: `url(#${backCloudGradId})` }));
      svg.appendChild(backG);
      const frontG = createSvgEl("g", { class: "wi-cloud-front", transform: "translate(6 1) scale(0.92)" });
      frontG.appendChild(createSvgEl("path", { d: FRONT_CLOUD_PATH, fill: `url(#${rainCloudGradId})` }));
      svg.appendChild(frontG);
      return svg;
  }
  /** Atualiza um contêiner `.tokibi-weather-icon` com o desenho SVG 3D animado da condição recebida.
   * @param host Elemento contêiner onde a ilustração será inserida (atualiza `dataset.weatherKind`).
   * @param kind Condição fechada emitida pelo backend Rust (`WeatherConditionKind`).
   * @returns `void`; substitui o filho SVG de maneira segura sempre que o estado mudar ou na montagem inicial.
   */
  function setWeatherIconKind(host, kind) {
      if (host.dataset.renderedWeatherKind === kind && host.firstElementChild?.tagName.toLowerCase() === "svg") {
          return;
      }
      host.dataset.weatherKind = kind;
      host.dataset.renderedWeatherKind = kind;
      host.replaceChildren(buildWeatherIllustrationSvg(kind));
  }
  /** Monta todas as ilustrações meteorológicas marcadas com `.tokibi-weather-icon` dentro de uma subárvore DOM.
   * @param root Contêiner raiz pesquisado na inicialização ou após renderizar previsões dinâmicas.
   * @returns `void`; lê `data-weather-kind` validado ou usa `"partly_cloudy"` como padrão neutro.
   */
  function mountWeatherIcons(root) {
      const hosts = Array.from(root.querySelectorAll(".tokibi-weather-icon"));
      // Percorre os hospedeiros visíveis para substituir marcações declarativas pelos SVGs 3D animados.
      for (const host of hosts) {
          const rawKind = host.dataset.weatherKind;
          const kind = isWeatherConditionKind(rawKind) ? rawKind : "partly_cloudy";
          setWeatherIconKind(host, kind);
      }
  }
  return mountWeatherIcons;
})();
