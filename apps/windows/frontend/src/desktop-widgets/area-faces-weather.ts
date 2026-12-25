import { clockOf, localDate, weatherSource, WEATHER_LABEL, type AreaBody, type AreaContext } from "./bar-widgets";
import type { WeatherPoint } from "./bar-feeds";
import { skyColor } from "./area-palette";
import { degrees, h, hourOf, weatherIcon, weekdayName } from "./area-face-kit";

/** Desenho dos widgets de Clima, igual ao Catálogo aprovado. */

/**
 * Cartão sem previsão: o desenho do clima e o que falta (escolher a cidade, conexão, espera).
 * @param text Mensagem para o usuário.
 * @param low `true` no cartão de uma célula de altura, com o desenho ao lado do texto.
 */
function weatherEmpty(text: string, low: boolean): HTMLElement {
  const note = h("p", { c: "f-empty", s: "min-width:0;font-size:14px;line-height:1.35;text-wrap:balance" }, text);
  if (low) return h("div", { s: "display:flex;gap:14px;align-items:center;height:100%" }, weatherIcon("partly_cloudy", 60), note);
  return h("div", { c: "f-center", s: "gap:14px;text-align:center" }, weatherIcon("partly_cloudy", 92), note);
}

/**
 * Clima agora: cidade, temperatura grande, condição, máxima/mínima/chuva e as próximas horas (2×2);
 * no cartão baixo (2×1), a temperatura e o desenho em cima e o resumo do dia embaixo.
 * @param context Tamanho e fontes de dados.
 */
function weatherNow({ w, h: rows, feeds }: AreaContext): AreaBody {
  const { view, empty } = weatherSource(feeds);
  const today = view?.daily[0];
  // "Agora" e depois uma previsão a cada duas horas, como no mockup (12h, 14h, 16h, 18h).
  const hours = view ? [view.ahead[0], view.ahead[2], view.ahead[4], view.ahead[6], view.ahead[8]].filter((point): point is WeatherPoint => point !== undefined) : [];
  const key = view
    ? [w, rows, view.city, view.now.kind, view.now.temperature, today?.temperature, today?.low, view.rain, hours.map((point) => `${point.time}${point.kind}${point.temperature}`).join(",")].join("|")
    : `${w}x${rows}|${empty}`;
  return {
    key,
    label: view ? `Clima em ${view.city}: ${degrees(view.now.temperature)}, ${WEATHER_LABEL[view.now.kind]}` : "Clima agora",
    gradient: skyColor(view?.now.kind),
    render(root) {
      if (!view) {
        root.append(weatherEmpty(empty, rows < 2));
        return;
      }
      const temperature = degrees(view.now.temperature);
      if (rows < 2) {
        root.append(h("div", "f-fill",
          h("div", { c: "f-row", s: "align-items:flex-start" },
            h("div", { s: "min-width:0" }, h("div", "f-t f-cut", view.city), h("div", { c: "f-num", s: "font-size:48px;margin-top:4px" }, temperature)),
            h("div", { s: "flex:none;margin:-9px -6px -9px 0" }, weatherIcon(view.now.kind, 80)),
          ),
          h("div", { c: "f-row", s: "font-size:12.5px;font-weight:600;white-space:nowrap" },
            h("span", "f-cut", WEATHER_LABEL[view.now.kind]),
            h("span", undefined, degrees(today?.temperature), h("span", "f-sub", ` / ${degrees(today?.low)}`)),
          ),
        ));
        return;
      }
      // Três algarismos ou sinal de menos pedem um número um pouco menor para o desenho continuar grande.
      const long = temperature.length > 3;
      root.append(h("div", "f-fill",
        h("div", undefined,
          h("div", { c: "f-t f-cut", s: "font-size:12px" }, view.city),
          h("div", { c: "f-row", s: "height:76px" },
            h("div", { c: "f-num", s: `font-size:${long ? 56 : 72}px;white-space:nowrap` }, temperature),
            h("div", { s: "flex:none;margin-right:-4px" }, weatherIcon(view.now.kind, long ? 80 : 88)),
          ),
        ),
        h("div", undefined,
          h("div", { s: "font-size:16px;font-weight:650" }, WEATHER_LABEL[view.now.kind]),
          h("div", { c: "f-sub", s: "font-size:12.5px;margin-top:3px;white-space:nowrap" }, `Máx ${degrees(today?.temperature)} · Mín ${degrees(today?.low)} · Chuva ${view.rain === null ? "--" : `${Math.round(view.rain)}%`}`),
        ),
        h("div", { s: "display:grid;grid-auto-flow:column;grid-auto-columns:1fr;margin:0 -6px" },
          ...hours.map((point, index) => h("div", { s: "display:grid;justify-items:center;gap:2px;font-size:14px" },
            h("span", { c: "f-sub", s: "font-size:11.5px" }, index === 0 ? "Agora" : `${hourOf(point.time)}h`),
            weatherIcon(point.kind, 30),
            h("b", undefined, degrees(point.temperature)),
          )),
        ),
      ));
    },
  };
}

/** Faixas do índice UV da Organização Mundial da Saúde: a partir de quanto e o nome. */
const UV_LEVELS: ReadonlyArray<readonly [number, string]> = [[11, "extremo"], [8, "muito alto"], [6, "alto"], [3, "moderado"], [0, "baixo"]];

/** Minutos desde a meia-noite de um horário `HH:MM`; `null` sem horário. @param clock Texto do horário. */
function minutesOf(clock: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(clock);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/**
 * Caminho do sol no céu, do nascer ao pôr, com o sol onde ele está agora.
 * @param share Quanto do dia de sol já passou, de 0 a 1; `null` à noite ou sem os horários.
 */
function sunPath(share: number | null): SVGElement {
  const path = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  path.setAttribute("viewBox", "0 0 86 42");
  path.setAttribute("width", "86");
  path.setAttribute("height", "42");
  path.setAttribute("aria-hidden", "true");
  /** Acrescenta uma forma ao desenho. @param tag Nome da forma. @param attributes Atributos. */
  const add = (tag: string, attributes: Record<string, string | number>): void => {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
    path.append(node);
  };
  const arc = { d: "M7 37A36 29 0 0 1 79 37", fill: "none", "stroke-linecap": "round", pathLength: 100 };
  add("path", { ...arc, stroke: "var(--f-track)", "stroke-width": 3 });
  add("path", { d: "M1 37H85", stroke: "var(--f-track)", "stroke-width": 1.5 });
  if (share !== null) {
    const angle = Math.PI * share;
    add("path", { ...arc, stroke: "#f7b21b", "stroke-width": 3, "stroke-dasharray": `${Math.round(share * 100)} 200` });
    add("circle", { cx: (43 - 36 * Math.cos(angle)).toFixed(1), cy: (37 - 29 * Math.sin(angle)).toFixed(1), r: 6, fill: "#ffcf3f", stroke: "#f39a1d", "stroke-width": 1.5 });
  }
  return path;
}

/**
 * Condições: sensação, chuva, vento e umidade em blocos, a régua do índice UV e o caminho do sol entre o nascer e o pôr (2×2).
 * @param context Fontes de dados.
 */
function weatherConditions({ feeds }: AreaContext): AreaBody {
  const { view, empty } = weatherSource(feeds);
  /** Porcentagem inteira, ou `--` sem dado. @param value De 0 a 100. */
  const percent = (value: number | null): string => value === null ? "--" : `${Math.round(value)}%`;
  const tiles: Array<[string, string, string?]> = view
    ? [
        ["Sensação", degrees(view.feels)],
        ["Chuva", percent(view.rain)],
        view.wind === null ? ["Vento", "--"] : ["Vento", String(Math.round(view.wind)), "km/h"],
        ["Umidade", percent(view.humidity)],
      ]
    : [];
  const uv = view && view.uv !== null ? Math.max(0, Math.round(view.uv)) : null;
  const sunrise = clockOf(view?.sunrise ?? null);
  const sunset = clockOf(view?.sunset ?? null);
  const [start, end, now] = [minutesOf(sunrise), minutesOf(sunset), minutesOf(clockOf(view?.now.time ?? null))];
  const share = start !== null && end !== null && now !== null && end > start && now >= start && now <= end ? Math.round(((now - start) / (end - start)) * 50) / 50 : null;
  return {
    key: `${view?.city ?? ""}|${view?.now.kind ?? ""}|${empty}|${tiles.map((tile) => tile.join("=")).join(",")}|${uv}|${sunrise}|${sunset}|${share}`,
    label: view ? `Condições em ${view.city}` : "Condições do tempo",
    gradient: skyColor(view?.now.kind),
    // Quatro faixas de blocos: um respiro menor na borda deixa cada bloco mais largo.
    padding: "12px",
    render(root) {
      if (!view) {
        root.append(weatherEmpty(empty, false));
        return;
      }
      /** Horário do sol com o nome em cima. @param name "Nascer" ou "Pôr". @param clock Horário. */
      const sunTime = (name: string, clock: string): HTMLElement => h("div", { s: "text-align:center" }, h("div", { c: "f-sub", s: "font-size:11px" }, name), h("div", { s: "font-size:15px;font-weight:650;margin-top:3px" }, clock));
      root.append(h("div", { s: "display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr auto auto;gap:7px;height:100%" },
        ...tiles.map(([label, value, unit]) => h("div", { c: "f-tile", s: "display:grid;align-content:center;gap:3px;padding:0 12px" },
          h("div", { c: "f-sub", s: "font-size:11.5px" }, label),
          h("div", { s: "font-size:22px;font-weight:650;line-height:1;white-space:nowrap" }, value, unit && h("span", { c: "f-sub", s: "font-size:12.5px;font-weight:600" }, ` ${unit}`)),
        )),
        h("div", { c: "f-tile", s: "grid-column:1 / -1;padding:8px 12px 10px" },
          h("div", "f-row", h("span", { c: "f-sub", s: "font-size:11.5px" }, "Índice UV"), h("span", { s: "font-size:13.5px;font-weight:650" }, uv === null ? "--" : `${uv} · ${UV_LEVELS.find(([from]) => uv >= from)?.[1] ?? ""}`)),
          h("div", { c: "f-uv", s: `--p:${uv === null ? 0 : Math.round((Math.min(uv, 11) / 11) * 100)}%` }, uv !== null && h("i")),
        ),
        h("div", { c: "f-tile f-row", s: "grid-column:1 / -1;padding:6px 12px" }, sunTime("Nascer", sunrise), sunPath(share), sunTime("Pôr", sunset)),
      ));
    },
  };
}

/**
 * Previsão: cinco dias lado a lado, cada um num bloco com dia, desenho, máxima e mínima.
 * @param context Fontes de dados.
 */
function weatherForecast({ feeds }: AreaContext): AreaBody {
  const { view, empty } = weatherSource(feeds);
  const days = view?.daily.slice(0, 5) ?? [];
  return {
    key: `${view?.city ?? ""}|${empty}|${days.map((day) => `${day.time}${day.kind}${day.temperature}${day.low}`).join(",")}`,
    label: view ? `Previsão para ${view.city}` : "Previsão do tempo",
    gradient: skyColor(days[0]?.kind),
    // O cartão tem uma célula de altura (116 px): respiro menor para os blocos ocuparem quase tudo.
    padding: "10px",
    render(root) {
      if (days.length === 0) {
        root.append(h("div", { s: "height:100%;padding:0 10px" }, weatherEmpty(empty, true)));
        return;
      }
      root.append(h("div", { s: `display:grid;grid-template-columns:repeat(${days.length},1fr);gap:8px;height:100%` },
        ...days.map((day, index) => h("div", { c: index === 0 ? "f-pill now" : "f-pill" },
          h("span", { c: index === 0 ? "" : "f-sub", s: "font-size:12.5px;font-weight:600" }, index === 0 ? "Hoje" : weekdayName(localDate(day.time))),
          weatherIcon(day.kind, 46),
          h("div", { s: "font-size:16px;font-weight:700;white-space:nowrap" }, degrees(day.temperature), h("span", { c: "f-sub", s: "font-size:13px;font-weight:600;margin-left:5px" }, degrees(day.low))),
        )),
      ));
    },
  };
}


/** Desenhos do grupo Clima, por id do catálogo. */
export const WEATHER_FACES: Record<string, (context: AreaContext) => AreaBody> = {
  wnow: weatherNow,
  wcond: weatherConditions,
  wfore: weatherForecast,
};
