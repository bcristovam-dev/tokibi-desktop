import { clockOf, localDate, weatherSource, WEATHER_LABEL, type AreaBody, type AreaContext } from "./bar-widgets";
import type { WeatherPoint } from "./bar-feeds";
import { degrees, emptyNote, h, hourOf, weatherIcon, weekdayName } from "./area-face-kit";

/** Desenho dos widgets de Clima, igual ao Catálogo aprovado. */

/**
 * Clima agora: cidade, temperatura grande, condição, máxima/mínima/chuva e as próximas horas (2×2);
 * no cartão baixo (2×1) fica só o resumo à esquerda e o desenho à direita.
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
    gradient: "linear-gradient(160deg,#3a86f0,#78c4f5)",
    render(root) {
      if (!view) {
        root.append(emptyNote(empty));
        return;
      }
      const summary = `Máx ${degrees(today?.temperature)} · Mín ${degrees(today?.low)} · Chuva ${view.rain === null ? "--" : `${Math.round(view.rain)}%`}`;
      if (rows < 2) {
        // Cartão baixo: temperatura e cidade, o resumo do dia e o desenho do clima.
        root.append(h("div", { c: "f-row", s: "height:100%" },
          h("div", { s: "min-width:0" },
            h("div", "f-t", view.city),
            h("div", { c: "f-num", s: "font-size:44px;margin-top:6px" }, degrees(view.now.temperature)),
            h("div", { c: "f-sub", s: "font-size:11px;margin-top:6px;white-space:nowrap" }, WEATHER_LABEL[view.now.kind]),
          ),
          weatherIcon(view.now.kind, 72),
        ));
        return;
      }
      root.append(
        h("div", { c: "f-row", s: "align-items:flex-start" },
          h("div", undefined, h("div", "f-t", view.city), h("div", { c: "f-num", s: "font-size:62px;margin-top:8px" }, degrees(view.now.temperature))),
          weatherIcon(view.now.kind, 76),
        ),
        h("div", { s: "margin-top:6px;font-size:13px;font-weight:600" }, WEATHER_LABEL[view.now.kind]),
        h("div", { c: "f-sub", s: "font-size:11.5px;margin-top:2px" }, summary),
        h("div", { c: "f-row", s: "margin-top:14px;align-items:flex-end" },
          ...hours.map((point, index) => h("div", { s: "display:grid;justify-items:center;gap:3px;font-size:10.5px" },
            h("span", "f-sub", index === 0 ? "Agora" : `${hourOf(point.time)}h`),
            weatherIcon(point.kind, 22),
            h("b", undefined, degrees(point.temperature)),
          )),
        ),
      );
    },
  };
}

/**
 * Condições: seis blocos com sensação, vento, umidade, índice UV e os horários do sol.
 * @param context Fontes de dados.
 */
function weatherConditions({ feeds }: AreaContext): AreaBody {
  const { view, empty } = weatherSource(feeds);
  const tiles: Array<[string, string]> = view
    ? [
        ["Sensação", degrees(view.feels)],
        ["Vento", view.wind === null ? "--" : `${Math.round(view.wind)} km/h`],
        ["Umidade", view.humidity === null ? "--" : `${Math.round(view.humidity)}%`],
        ["Índice UV", view.uv === null ? "--" : String(Math.round(view.uv))],
        ["Nascer", clockOf(view.sunrise)],
        ["Pôr", clockOf(view.sunset)],
      ]
    : [];
  return {
    key: `${view?.city ?? ""}|${empty}|${tiles.map((tile) => tile.join("=")).join(",")}`,
    label: view ? `Condições em ${view.city}` : "Condições do tempo",
    gradient: "linear-gradient(160deg,#3a86f0,#78c4f5)",
    render(root) {
      if (!view) {
        root.append(emptyNote(empty));
        return;
      }
      root.append(
        h("div", "f-t", `Condições · ${view.city}`),
        h("div", { s: "display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin-top:9px" },
          ...tiles.map(([label, value]) => h("div", { c: "f-tile" }, h("div", { c: "f-sub", s: "font-size:9.5px" }, label), h("div", { s: "font-size:15px;font-weight:650;margin-top:3px" }, value))),
        ),
      );
    },
  };
}

/**
 * Previsão: cinco dias lado a lado, cada um numa pílula com dia, desenho, máxima e mínima.
 * @param context Fontes de dados.
 */
function weatherForecast({ feeds }: AreaContext): AreaBody {
  const { view, empty } = weatherSource(feeds);
  const days = view?.daily.slice(0, 5) ?? [];
  return {
    key: `${view?.city ?? ""}|${empty}|${days.map((day) => `${day.time}${day.kind}${day.temperature}${day.low}`).join(",")}`,
    label: view ? `Previsão para ${view.city}` : "Previsão do tempo",
    gradient: "linear-gradient(160deg,#5b6cf0,#8a9bff)",
    // O cartão tem uma célula de altura (116 px): respiro menor para a pílula inteira caber.
    padding: "8px 14px",
    render(root) {
      if (days.length === 0) {
        root.append(emptyNote(empty));
        return;
      }
      root.append(h("div", { s: "display:grid;grid-template-columns:repeat(5,1fr);gap:8px;height:100%" },
        ...days.map((day, index) => h("div", { c: index === 0 ? "f-pill now" : "f-pill" },
          h("span", "f-sub", index === 0 ? "Hoje" : weekdayName(localDate(day.time))),
          weatherIcon(day.kind, 26),
          h("b", undefined, degrees(day.temperature)),
          h("span", "f-sub", degrees(day.low)),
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
