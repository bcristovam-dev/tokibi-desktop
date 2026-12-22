import { clocks, clockText, daysUntil, hourFormat, localDate, monthLong, plain, POMO_PHASE_MS, POMO_SESSIONS, weekdayLong, zoneTime, type AreaBody, type AreaContext } from "./bar-widgets";
import { stopwatchElapsed } from "../state/panel-widget-values.js";
import { centerNote, h, ring, roundButton, track } from "./area-face-kit";
import { parseCountdownConfig, parseWorldConfig, zoneName } from "./widget-config";

/** Desenho dos widgets de Relógios, igual ao Catálogo aprovado. */

/** Número com dois dígitos. @param value Inteiro não negativo. */
function pair(value: number): string {
  return String(Math.max(0, Math.floor(value))).padStart(2, "0");
}

/**
 * Relógio: hora e data grandes, sem cartão, direto no papel de parede (2×1 e 4×1).
 * @param context Relógio atual.
 */
function clockFace({ now }: AreaContext): AreaBody {
  const time = hourFormat.format(now);
  const date = `${plain(weekdayLong.format(now))}, ${now.getDate()} de ${monthLong.format(now)}`;
  return {
    key: `${time}|${date}`,
    label: `Relógio: ${time}`,
    look: "bare",
    render(root) {
      root.append(
        h("div", { c: "f-num", s: "font-size:72px;font-weight:300;letter-spacing:-.05em" }, time),
        h("div", { s: "font-size:16px;font-weight:500;margin-top:6px;opacity:.95;white-space:nowrap" }, date),
      );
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
    gradient: "linear-gradient(160deg,#3d4452,#222833)",
    render(root) {
      const dial = h("div", { c: "f-dial", s: "--s:150px" },
        h("i"),
        h("b", { s: `width:4px;height:38px;transform:translateX(-50%) rotate(${(hours + minutes / 60) * 30}deg)` }),
        h("b", { s: `width:3px;height:56px;transform:translateX(-50%) rotate(${minutes * 6 + seconds / 10}deg)` }),
        // O ponteiro de segundos gira sozinho no CSS, começando do segundo atual: não precisa redesenhar a cada segundo.
        h("b", { c: "sec", s: `width:2px;height:62px;background:#ef6a5e;transform:translateX(-50%) rotate(${seconds * 6}deg);animation:f-sweep 60s steps(60) infinite;animation-delay:-${seconds}s` }),
        h("span", { s: "position:absolute;left:50%;top:50%;width:9px;height:9px;margin:-4.5px;border-radius:50%;background:#ef6a5e" }),
      );
      root.append(h("div", "f-center", dial, h("span", { c: "f-sub", s: "font-size:11px" }, caption)));
    },
  };
}

/**
 * Relógio mundial: uma coluna por cidade, com o nome em cima e a hora grande (até 4 no cartão largo, 2 no estreito).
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
    gradient: "linear-gradient(160deg,#334055,#1d2533)",
    render(root) {
      if (rows.length === 0) {
        root.append(centerNote("Escolha as cidades no editor (selecione o cartão)."));
        return;
      }
      root.append(h("div", { s: `display:grid;grid-template-columns:repeat(${rows.length},1fr);gap:10px;height:100%;align-content:center` },
        ...rows.map((row) => h("div", { s: "display:grid;gap:5px;min-width:0" },
          h("span", { c: "f-sub", s: "font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" }, row.dayShift === 0 ? row.name : `${row.name} · ${row.dayShift > 0 ? "amanhã" : "ontem"}`),
          h("span", { c: "f-num", s: "font-size:26px;font-weight:500" }, row.time),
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
    gradient: "linear-gradient(160deg,#3f4452,#262a35)",
    render(root) {
      const [main, centis] = [text.slice(0, 5), text.slice(5)];
      const time = (size: number, small: number): HTMLElement => h("div", { c: "f-num", s: `font-size:${size}px;font-weight:500` }, main, h("small", { s: `font-size:${small}px;opacity:.7` }, centis));
      const buttons = h("div", { c: "f-row", s: "justify-content:flex-start;gap:10px" },
        roundButton(running ? "pause" : "play", true, undefined, running ? "Pausar" : "Iniciar"),
        running ? roundButton("flag", false, "lap", "Marcar volta") : elapsed > 0 && roundButton("close", false, "reset", "Zerar"),
      );
      if (rows < 2) {
        root.append(h("div", { c: "f-row", s: "height:100%" }, h("div", { s: "min-width:0" }, h("div", "f-t", "Cronômetro"), h("div", { s: "margin-top:6px" }, time(30, 15))), buttons));
        return;
      }
      root.append(
        h("div", "f-t", "Cronômetro"),
        h("div", { s: "margin-top:10px" }, time(40, 20)),
        h("div", { s: "margin-top:12px" }, buttons),
        h("div", { s: "margin-top:8px" }, ...laps.map((lap) => h("div", { c: "f-row", s: "font-size:11px;padding:4px 0;border-bottom:1px solid var(--f-chip)" }, h("span", "f-sub", `Volta ${lap.number}`), h("b", undefined, lapText(lap.split))))),
      );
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
    gradient: "linear-gradient(160deg,#2f6f73,#1b4147)",
    render(root) {
      const chips = TIMER_PRESETS.map((value) => {
        // No cartão baixo o chip só leva o número (o "min" vai no título) para as três opções caberem.
        const chip = h("button", { c: "f-chip", s: value === minutes ? "background:var(--f-ink);color:var(--f-bg)" : "" }, rows < 2 ? String(value) : `${value} min`);
        chip.type = "button";
        chip.dataset.act = "preset";
        chip.dataset.val = String(value);
        return chip;
      });
      if (rows < 2) {
        root.append(h("div", { c: "f-row", s: "height:100%;justify-content:flex-start;gap:14px" },
          ring(left, "#7fe0d4", 84, 17, text),
          h("div", { s: "display:grid;gap:6px;justify-items:start" }, h("div", "f-t", "Timer · min"), h("div", { s: "display:flex;gap:5px" }, ...chips)),
        ));
        return;
      }
      root.append(
        h("div", "f-t", "Timer"),
        h("div", { s: "display:grid;place-items:center;margin-top:8px" }, ring(left, "#7fe0d4", 104, 24, text)),
        h("div", { s: "display:flex;gap:6px;margin-top:12px;justify-content:center" }, ...chips),
      );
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
    gradient: "linear-gradient(160deg,#a8571d,#5a2e17)",
    render(root) {
      const color = focus ? "#f2b84b" : "#6fd39b";
      const buttons = h("div", { c: "f-row", s: `justify-content:center;gap:${rows < 2 ? 8 : 12}px` },
        roundButton("close", false, "reset", "Reiniciar"),
        roundButton(running ? "pause" : "play", true, undefined, running ? "Pausar" : "Iniciar"),
        roundButton("next", false, "skip", "Pular fase"),
      );
      if (rows < 2) {
        root.append(h("div", { c: "f-row", s: "height:100%;justify-content:flex-start;gap:14px" },
          ring(left, color, 84, 17, text),
          // No cartão baixo a sessão vira "1/4" para o chip e os três botões caberem na largura.
          h("div", { s: "display:grid;gap:8px;justify-items:start" }, h("div", { c: "f-row", s: "gap:8px" }, h("span", "f-t", focus ? "Foco" : "Pausa"), h("span", "f-chip", `${clocks.pomo.session}/${POMO_SESSIONS}`)), buttons),
        ));
        return;
      }
      root.append(
        h("div", "f-row", h("span", "f-t", focus ? "Foco" : "Pausa"), h("span", "f-chip", session)),
        h("div", { s: "display:grid;place-items:center;margin-top:8px" }, ring(left, color, 118, 26, text)),
        h("div", { s: "margin-top:10px" }, buttons),
      );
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
    gradient: "linear-gradient(160deg,#b63a46,#6d1f2e)",
    render(root) {
      if (days === null) {
        root.append(centerNote("Escolha o nome e a data no editor (selecione o cartão)."));
        return;
      }
      const date = localDate(settings.date);
      const unit = days === 0 ? "é hoje" : Math.abs(days) === 1 ? (days > 0 ? "dia" : "dia atrás") : days > 0 ? "dias" : "dias atrás";
      const when = `${date.getDate()} de ${monthLong.format(date)}`;
      const subtitle = settings.label ? `${days >= 0 ? "até " : ""}${settings.label} · ${when}` : when;
      const number = days === 0 ? "Hoje" : String(Math.abs(days));
      const percent = days < 0 ? 100 : Math.max(0, Math.min(100, (1 - days / COUNT_WINDOW_DAYS) * 100));
      if (rows < 2) {
        root.append(h("div", { s: "display:grid;align-content:center;height:100%" },
          h("div", { s: "display:flex;align-items:baseline;gap:8px" }, h("span", { c: "f-num", s: "font-size:44px" }, number), days !== 0 && h("span", { s: "font-size:14px;font-weight:600" }, unit)),
          h("div", { c: "f-sub", s: "font-size:11px;margin-top:6px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" }, subtitle),
        ));
        return;
      }
      root.append(
        h("div", "f-t", "Contagem regressiva"),
        h("div", { s: "display:flex;align-items:baseline;gap:8px;margin-top:12px" }, h("span", { c: "f-num", s: "font-size:64px" }, number), days !== 0 && h("span", { s: "font-size:16px;font-weight:600" }, unit)),
        h("div", { c: "f-sub", s: "font-size:12px;margin-top:8px" }, subtitle),
        track(percent, "#ffd9a0", "margin-top:16px"),
        h("div", { c: "f-row f-sub", s: "font-size:10px;margin-top:6px" }, h("span", undefined, `últimos ${COUNT_WINDOW_DAYS} dias`), h("span", undefined, `${Math.round(percent)}%`)),
      );
    },
  };
}

/**
 * Progresso do tempo: barras de quanto já passou do dia, da semana, do mês e do ano (2×2 e 2×1).
 * @param context Relógio atual.
 */
function progressFace({ now }: AreaContext): AreaBody {
  const day = (now.getHours() * 60 + now.getMinutes()) / 1440;
  const week = (now.getDay() + day) / 7;
  const month = (now.getDate() - 1 + day) / new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const yearStart = new Date(now.getFullYear(), 0, 1).getTime();
  const year = (now.getTime() - yearStart) / (new Date(now.getFullYear() + 1, 0, 1).getTime() - yearStart);
  const bars: Array<[string, number, string]> = [["Dia", day, "#7fb2ff"], ["Semana", week, "#6fd39b"], ["Mês", month, "#f2b84b"], ["Ano", year, "#ef6a5e"]];
  return {
    key: bars.map(([, share]) => Math.floor(share * 100)).join("|"),
    label: `Progresso: dia ${Math.floor(day * 100)}%, ano ${Math.floor(year * 100)}%`,
    gradient: "linear-gradient(160deg,#35516b,#1f3045)",
    render(root) {
      root.append(h("div", { s: "display:grid;gap:min(11px,calc((100% - 56px) / 3));align-content:center;height:100%" },
        ...bars.map(([name, share, color]) => h("div", { s: "display:grid;grid-template-columns:50px 1fr 30px;gap:9px;align-items:center;font-size:11.5px" },
          h("span", "f-sub", name),
          track(share * 100, color),
          h("b", { s: "text-align:right" }, `${Math.floor(share * 100)}%`),
        )),
      ));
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
