import { clocks, clockText, daysUntil, hourFormat, localDate, monthLong, plain, POMO_PHASE_MS, POMO_SESSIONS, weekdayLong, zoneTime, type AreaBody, type AreaContext } from "./bar-widgets";
import { stopwatchElapsed } from "../state/panel-widget-values.js";
import { centerNote, h, icon, ring, roundButton, track, wideButton } from "./area-face-kit";
import { parseCountdownConfig, parseWorldConfig, zoneName } from "./widget-config";

/** Desenho dos widgets de Relógios, igual ao Catálogo aprovado. */

/** Número com dois dígitos. @param value Inteiro não negativo. */
function pair(value: number): string {
  return String(Math.max(0, Math.floor(value))).padStart(2, "0");
}

/**
 * Relógio: hora e data grandes, sem cartão, direto no papel de parede. No 2×1 a data fica embaixo; no 4×1, ao lado.
 * @param context Tamanho e relógio atual.
 */
function clockFace({ w, now }: AreaContext): AreaBody {
  const time = hourFormat.format(now);
  const date = `${plain(weekdayLong.format(now))}, ${now.getDate()} de ${monthLong.format(now)}`;
  return {
    key: `${w}|${time}|${date}`,
    label: `Relógio: ${time}`,
    look: "bare",
    render(root) {
      const clock = (size: number): HTMLElement => h("div", { c: "f-num", s: `font-size:${size}px;font-weight:300;letter-spacing:-.05em;line-height:.95` }, time);
      if (w >= 4) {
        const weekday = plain(weekdayLong.format(now));
        root.append(h("div", { s: "display:flex;align-items:center;justify-content:center;gap:26px;height:100%;white-space:nowrap" },
          clock(108),
          h("div", { s: "min-width:0" },
            h("div", { s: "font-size:24px;font-weight:600" }, weekday.charAt(0).toUpperCase() + weekday.slice(1)),
            h("div", { s: "font-size:18px;font-weight:500;margin-top:5px;opacity:.95" }, `${now.getDate()} de ${monthLong.format(now)}`),
          ),
        ));
        return;
      }
      root.append(h("div", { s: "display:grid;justify-items:center;align-content:center;height:100%" },
        clock(84),
        h("div", { s: "font-size:16px;font-weight:550;margin-top:3px;opacity:.95;white-space:nowrap" }, date),
      ));
    },
  };
}

/** Cidade e fuso do computador, no formato "São Paulo · GMT−3". @param now Instante atual. */
function localZoneCaption(now: Date): string {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const known = zoneName(tz);
  const city = known !== tz ? known : (tz.split("/").pop() ?? tz).replace(/_/g, " ");
  const offset = -now.getTimezoneOffset();
  const hours = Math.floor(Math.abs(offset) / 60);
  const minutes = Math.abs(offset) % 60;
  const zone = offset === 0 ? "GMT" : `GMT${offset < 0 ? "−" : "+"}${hours}${minutes > 0 ? `:${pair(minutes)}` : ""}`;
  return `${city} · ${zone}`;
}

/**
 * Relógio analógico: mostrador com marcas, ponteiros de hora e minuto e o de segundos em vermelho (2×2).
 * @param context Relógio atual.
 */
function analogFace({ now }: AreaContext): AreaBody {
  const hours = now.getHours() % 12;
  const minutes = now.getMinutes();
  const seconds = now.getSeconds();
  const caption = localZoneCaption(now);
  return {
    key: `${hours}:${minutes}|${caption}`,
    label: `Relógio analógico: ${hourFormat.format(now)}`,
    render(root) {
      const dial = h("div", { c: "f-dial", s: "--s:186px" },
        h("i"),
        h("b", { s: `width:5px;height:47px;transform:translateX(-50%) rotate(${(hours + minutes / 60) * 30}deg)` }),
        h("b", { s: `width:4px;height:70px;transform:translateX(-50%) rotate(${minutes * 6 + seconds / 10}deg)` }),
        // O ponteiro de segundos gira sozinho no CSS, começando do segundo atual: não precisa redesenhar a cada segundo.
        h("b", { c: "sec", s: `width:2px;height:78px;background:#ef6a5e;transform:translateX(-50%) rotate(${seconds * 6}deg);animation:f-sweep 60s steps(60) infinite;animation-delay:-${seconds}s` }),
        h("span", { s: "position:absolute;left:50%;top:50%;width:12px;height:12px;margin:-6px;border-radius:50%;background:#ef6a5e" }),
      );
      root.append(h("div", "f-center", dial, h("span", { c: "f-sub", s: "font-size:12.5px;font-weight:600" }, caption)));
    },
  };
}

/**
 * Diferença de uma cidade para a hora local ("+3 h", "−1 h 30", "mesma hora").
 * @param time Hora da cidade, `HH:MM`.
 * @param dayShift Dias à frente (1) ou atrás (-1) da data local.
 * @param now Instante atual.
 */
function zoneDifference(time: string, dayShift: number, now: Date): string {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  const difference = (hours % 24) * 60 + minutes + dayShift * 1440 - (now.getHours() * 60 + now.getMinutes());
  if (difference === 0) return "mesma hora";
  const size = Math.abs(difference);
  return `${difference < 0 ? "−" : "+"}${Math.floor(size / 60)} h${size % 60 > 0 ? ` ${size % 60}` : ""}`;
}

/**
 * Relógio mundial: uma coluna por cidade, com o nome, a hora grande e a diferença para cá (até 4 no cartão largo, 2 no estreito).
 * @param context Tamanho, relógio e configuração.
 */
function worldFace({ w, now, config }: AreaContext): AreaBody {
  const rows = parseWorldConfig(config).zones.slice(0, w >= 4 ? 4 : 2).flatMap((tz) => {
    const info = zoneTime(tz, now);
    return info ? [{ name: zoneName(tz), ...info }] : [];
  });
  return {
    key: `${w}|${rows.map((row) => `${row.name}${row.time}${row.dayShift}`).join(",")}`,
    label: "Relógio mundial",
    render(root) {
      if (rows.length === 0) {
        root.append(centerNote("Clique para escolher as cidades."));
        return;
      }
      root.append(h("div", { s: `display:grid;grid-template-columns:repeat(${rows.length},minmax(0,1fr));gap:14px;height:100%;align-content:center` },
        ...rows.map((row) => h("div", { s: "display:grid;gap:5px;min-width:0" },
          h("span", { c: "f-cut", s: "font-size:14px;font-weight:650;line-height:1.25" }, row.name),
          h("span", { c: "f-num", s: "font-size:37px;font-weight:500" }, row.time),
          h("span", { c: "f-sub f-cut", s: "font-size:11.5px" }, `${row.dayShift === 0 ? "" : row.dayShift > 0 ? "amanhã · " : "ontem · "}${zoneDifference(row.time, row.dayShift, now)}`),
        )),
      ));
    },
  };
}

/** Tempo do cronômetro como `mm:ss,cc`. @param ms Milissegundos. */
function lapText(ms: number): string {
  const centis = Math.floor(Math.max(0, ms) / 10);
  return `${pair(centis / 6000)}:${pair((centis / 100) % 60)},${pair(centis % 100)}`;
}

/**
 * Cronômetro: tempo com os centésimos, iniciar/pausar, marcar volta e a lista das últimas voltas (2×2); no cartão baixo, só tempo e botões.
 * @param context Tamanho do cartão.
 */
function stopwatchFace({ h: rows }: AreaContext): AreaBody {
  const running = clocks.stopw.startedAt > 0;
  const elapsed = stopwatchElapsed(clocks.stopw.startedAt, clocks.stopw.elapsed, Date.now());
  const text = lapText(elapsed);
  const laps = clocks.stopw.laps.map((total, index, all) => ({ number: index + 1, split: total - (all[index - 1] ?? 0) })).slice(-3).reverse();
  return {
    key: `${rows}|${running}|${text}|${laps.map((lap) => lap.split).join(",")}`,
    label: `Cronômetro: ${clockText(elapsed)}. Clique para ${running ? "pausar" : "iniciar"}; botão direito zera.`,
    render(root) {
      // Acima de 99 minutos o tempo ganha um dígito e a letra diminui para caber.
      const cut = text.indexOf(",");
      const fit = cut > 5 ? .82 : 1;
      const time = (size: number, small: number): HTMLElement => h("div", { c: "f-num", s: `font-size:${size * fit}px;font-weight:550;white-space:nowrap` }, text.slice(0, cut), h("small", { s: `font-size:${small * fit}px;opacity:.7` }, text.slice(cut)));
      const side = (size: number): HTMLElement | false => running ? roundButton("flag", false, "lap", "Marcar volta", size) : elapsed > 0 && roundButton("close", false, "reset", "Zerar", size);
      if (rows < 2) {
        root.append(h("div", { c: "f-row", s: "height:100%" },
          h("div", { s: "min-width:0" }, h("div", "f-t", "Cronômetro"), h("div", { s: "margin-top:8px" }, time(elapsed > 0 ? 34 : 42, elapsed > 0 ? 15 : 19))),
          h("div", { c: "f-row", s: "gap:6px" }, side(32), roundButton(running ? "pause" : "play", true, undefined, running ? "Pausar" : "Iniciar", 46)),
        ));
        return;
      }
      root.append(h("div", "f-fill",
        h("div", "f-t", "Cronômetro"),
        time(laps.length > 0 ? 50 : 60, laps.length > 0 ? 23 : 27),
        laps.length > 0
          ? h("div", undefined, ...laps.map((lap) => h("div", { c: "f-row", s: "font-size:12.5px;padding:3px 0;border-bottom:1px solid var(--f-chip)" }, h("span", "f-sub", `Volta ${lap.number}`), h("b", undefined, lapText(lap.split)))))
          // Sem voltas marcadas, a barra acompanha os segundos do minuto atual.
          : track(((elapsed / 1000) % 60) / .6, "var(--f-ink)", "height:8px"),
        h("div", { c: "f-row", s: "gap:10px" }, wideButton(running ? "pause" : "play", running ? "Pausar" : elapsed > 0 ? "Continuar" : "Iniciar"), side(44)),
      ));
    },
  };
}

/** Os atalhos do Timer, em minutos. */
const TIMER_PRESETS = [5, 15, 25] as const;

/**
 * Timer: anel com o tempo que falta e os atalhos de 5, 15 e 25 minutos (2×2); no cartão baixo o anel fica à esquerda.
 * @param context Tamanho do cartão.
 */
function timerFace({ h: rows }: AreaContext): AreaBody {
  const running = clocks.timer.deadline > 0;
  const done = !running && clocks.timer.remaining === 0;
  const text = done ? "Fim!" : clockText(clocks.timer.remaining);
  const minutes = Math.round(clocks.timer.duration / 60_000);
  const left = clocks.timer.duration > 0 ? (clocks.timer.remaining / clocks.timer.duration) * 100 : 0;
  return {
    key: `${rows}|${text}|${minutes}|${running}`,
    label: `Timer: ${clockText(clocks.timer.remaining)}. Clique para ${running ? "pausar" : "iniciar"}; botão direito reinicia; a roda ajusta os minutos quando parado.`,
    render(root) {
      const chips = TIMER_PRESETS.map((value) => {
        // No cartão baixo o chip só leva o número (o "min" vai no título) para as três opções caberem.
        const chip = h("button", { c: "f-chip", s: `flex:1;justify-content:center;font-size:12.5px;padding:${rows < 2 ? "8px 0" : "8px 0"};${value === minutes ? "background:var(--f-ink);color:var(--f-bg)" : ""}` }, rows < 2 ? String(value) : `${value} min`);
        chip.type = "button";
        chip.dataset.act = "preset";
        chip.dataset.val = String(value);
        return chip;
      });
      const state = icon(running ? "pause" : "play", rows < 2 ? 13 : 20);
      if (rows < 2) {
        root.append(h("div", { c: "f-row", s: "height:100%;gap:14px" },
          ring(left, "#7fe0d4", 84, text.length > 5 ? 15 : 20, text, { thick: 7 }),
          h("div", { s: "display:grid;flex:1;gap:9px;min-width:0" }, h("div", { c: "f-row", s: "justify-content:flex-start;gap:6px" }, state, h("span", "f-t", "Timer · min")), h("div", { s: "display:flex;gap:5px" }, ...chips)),
        ));
        return;
      }
      root.append(h("div", "f-fill",
        h("div", "f-t", "Timer"),
        h("div", { s: "display:grid;place-items:center" }, ring(left, "#7fe0d4", 146, text.length > 5 ? 28 : 38, text, { thick: 10, note: h("span", { s: "position:absolute;left:50%;bottom:24px;transform:translateX(-50%);opacity:.8" }, state) })),
        h("div", { s: "display:flex;gap:6px" }, ...chips),
      ));
    },
  };
}

/**
 * Pomodoro: fase e sessão, anel com o tempo, e os botões de reiniciar, iniciar/pausar e pular fase (2×2).
 * @param context Tamanho do cartão.
 */
function pomodoroFace({ h: rows }: AreaContext): AreaBody {
  const running = clocks.pomo.deadline > 0;
  const focus = clocks.pomo.phase === "focus";
  const text = clockText(clocks.pomo.remaining);
  const left = (clocks.pomo.remaining / POMO_PHASE_MS[clocks.pomo.phase]) * 100;
  const session = `sessão ${clocks.pomo.session} de ${POMO_SESSIONS}`;
  return {
    key: `${rows}|${clocks.pomo.phase}|${text}|${running}|${clocks.pomo.session}`,
    label: `Pomodoro (${focus ? "foco" : "pausa"}): ${text}. Clique para ${running ? "pausar" : "iniciar"}; botão direito reinicia.`,
    render(root) {
      const color = focus ? "#f2b84b" : "#6fd39b";
      const [small, big] = rows < 2 ? [30, 38] : [40, 48];
      const buttons = h("div", { c: "f-row", s: `justify-content:center;gap:${rows < 2 ? 7 : 16}px` },
        roundButton("close", false, "reset", "Reiniciar", small),
        roundButton(running ? "pause" : "play", true, undefined, running ? "Pausar" : "Iniciar", big),
        roundButton("next", false, "skip", "Pular fase", small),
      );
      if (rows < 2) {
        root.append(h("div", { c: "f-row", s: "height:100%;gap:12px" },
          ring(left, color, 84, 20, text, { thick: 7 }),
          // No cartão baixo a sessão vira "1/4" para o chip e os três botões caberem na largura.
          h("div", { s: "display:grid;gap:8px" }, h("div", { c: "f-row", s: "gap:8px" }, h("span", "f-t", focus ? "Foco" : "Pausa"), h("span", "f-chip", `${clocks.pomo.session}/${POMO_SESSIONS}`)), buttons),
        ));
        return;
      }
      root.append(h("div", "f-fill",
        h("div", "f-row", h("span", { c: "f-t", s: "font-size:12px" }, focus ? "Foco" : "Pausa"), h("span", "f-chip", session)),
        h("div", { s: "display:grid;place-items:center" }, ring(left, color, 126, 34, text, { thick: 9 })),
        buttons,
      ));
    },
  };
}

/** Janela, em dias, que a barra da contagem regressiva mede antes da data. */
const COUNT_WINDOW_DAYS = 30;

/**
 * Contagem regressiva: dias que faltam em número grande, o nome e a data, e a barra dos últimos 30 dias (2×2).
 * @param context Tamanho, relógio e configuração.
 */
function countdownFace({ now, config, h: rows }: AreaContext): AreaBody {
  const settings = parseCountdownConfig(config);
  const days = settings.date ? daysUntil(settings.date, now) : null;
  return {
    key: `${rows}|${settings.label}|${settings.date}|${days}`,
    label: settings.label ? `Contagem regressiva: ${settings.label}` : "Contagem regressiva",
    render(root) {
      if (days === null) {
        root.append(centerNote("Clique para escolher a data."));
        return;
      }
      const date = localDate(settings.date);
      const unit = Math.abs(days) === 1 ? (days > 0 ? "dia" : "dia atrás") : days > 0 ? "dias" : "dias atrás";
      const when = `${date.getDate()} de ${monthLong.format(date)}`;
      const title = settings.label ? `${days > 0 ? "até " : ""}${settings.label}` : when;
      const number = days === 0 ? "Hoje" : String(Math.abs(days));
      const percent = days < 0 ? 100 : Math.max(0, Math.min(100, (1 - days / COUNT_WINDOW_DAYS) * 100));
      // O número ocupa a largura do cartão: quanto mais dígitos, menor a letra.
      const size = (large: number): number => Math.round(large * (days === 0 ? .72 : number.length <= 2 ? 1 : number.length === 3 ? .8 : .6));
      const amount = (large: number, small: number): HTMLElement => h("div", { s: "display:flex;align-items:last baseline;gap:8px;flex:none" },
        h("span", { c: "f-num", s: `font-size:${size(large)}px;line-height:.86` }, number),
        days !== 0 && h("span", { s: `width:min-content;font-size:${small}px;font-weight:650;line-height:1` }, unit),
      );
      if (rows < 2) {
        root.append(h("div", "f-fill",
          h("div", { s: "display:flex;align-items:center;gap:12px;flex:1;min-width:0" },
            // No cartão baixo a unidade vai para cima do nome ("dias até"), para sobrar largura.
            h("span", { c: "f-num", s: `font-size:${size(64)}px;line-height:.86;flex:none` }, number),
            h("div", { s: "min-width:0" },
              days !== 0 && h("div", { c: "f-sub", s: "font-size:12px;line-height:1.25" }, `${Math.abs(days) === 1 ? "dia" : "dias"} ${days > 0 ? "até" : "desde"}`),
              h("div", { c: "f-cut", s: "font-size:16px;font-weight:650;line-height:1.25" }, settings.label || when),
              settings.label !== "" && h("div", { c: "f-sub f-cut", s: "font-size:12px;line-height:1.25" }, when),
            ),
          ),
          track(percent, "#ffd9a0", "margin-top:8px;flex:none"),
        ));
        return;
      }
      root.append(h("div", "f-fill",
        h("div", "f-t", "Contagem regressiva"),
        amount(108, 22),
        h("div", undefined,
          h("div", { c: "f-cut", s: "font-size:17px;font-weight:650;line-height:1.25" }, title),
          settings.label !== "" && h("div", { c: "f-sub", s: "font-size:13px;margin-top:1px" }, when),
          track(percent, "#ffd9a0", "margin-top:10px;height:9px;border-radius:5px"),
          h("div", { c: "f-row f-sub", s: "font-size:11px;margin-top:6px" }, h("span", undefined, `últimos ${COUNT_WINDOW_DAYS} dias`), h("span", undefined, `${Math.round(percent)}%`)),
        ),
      ));
    },
  };
}

/**
 * Progresso do tempo: quanto já passou do dia, da semana, do mês e do ano. Uma barra por linha no 2×2 e duas por linha no 2×1.
 * @param context Tamanho e relógio atual.
 */
function progressFace({ now, h: rows }: AreaContext): AreaBody {
  const day = (now.getHours() * 60 + now.getMinutes()) / 1440;
  const week = (now.getDay() + day) / 7;
  const month = (now.getDate() - 1 + day) / new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const yearStart = new Date(now.getFullYear(), 0, 1).getTime();
  const year = (now.getTime() - yearStart) / (new Date(now.getFullYear() + 1, 0, 1).getTime() - yearStart);
  const bars: Array<[string, number, string]> = [["Dia", day, "#7fb2ff"], ["Semana", week, "#6fd39b"], ["Mês", month, "#f2b84b"], ["Ano", year, "#ef6a5e"]];
  return {
    key: `${rows}|` + bars.map(([, share]) => Math.floor(share * 100)).join("|"),
    label: `Progresso: dia ${Math.floor(day * 100)}%, ano ${Math.floor(year * 100)}%`,
    render(root) {
      const low = rows < 2;
      const items = bars.map(([name, share, color]) => h("div", { s: "min-width:0" },
        h("div", { c: "f-row", s: "align-items:baseline" }, h("span", { s: `font-size:${low ? 12.5 : 14}px;font-weight:600` }, name), h("b", { c: "f-num", s: `font-size:${low ? 15 : 20}px;font-weight:700` }, `${Math.floor(share * 100)}%`)),
        track(share * 100, color, `margin-top:${low ? 5 : 7}px;height:${low ? 7 : 10}px;border-radius:5px`),
      ));
      root.append(low
        ? h("div", { s: "display:grid;grid-template-columns:1fr 1fr;gap:0 18px;align-content:space-evenly;height:100%" }, ...items)
        : h("div", "f-fill", ...items));
    },
  };
}

/** Desenhos do grupo Relógios, por id do catálogo. */
export const CLOCK_FACES: Record<string, (context: AreaContext) => AreaBody> = {
  clock: clockFace,
  analog: analogFace,
  world: worldFace,
  stopw: stopwatchFace,
  timer: timerFace,
  pomo: pomodoroFace,
  count: countdownFace,
  prog: progressFace,
};
