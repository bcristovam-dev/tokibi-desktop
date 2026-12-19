import type { AgendaEvent } from "./bar-feeds";
import { hourFormat, monthLong, plain, weekdayShort, type AreaBody, type AreaContext } from "./bar-widgets";
import { centerNote, h, icon } from "./area-face-kit";

/** Desenho dos widgets de Calendário, igual ao Catálogo aprovado. */

/** Mensagem dos widgets de agenda enquanto o app não tem uma agenda conectada. */
const NO_AGENDA = "Agenda ainda não conectada ao Tokibi.";

/** Dia da semana em três letras maiúsculas ("SEX"). @param date Dia. */
function weekdayBand(date: Date): string {
  return plain(weekdayShort.format(date)).toUpperCase();
}

/** Hora `HH:MM` de um instante em ms. @param ms Instante. */
function clockAt(ms: number): string {
  return hourFormat.format(new Date(ms));
}

/**
 * Quanto falta para um evento, em texto curto ("em 14 min", "em 2 h 30 min", "agora").
 * @param event Evento.
 * @param nowMs Instante atual.
 */
function until(event: AgendaEvent, nowMs: number): string {
  if (event.startMs <= nowMs) return "agora";
  const minutes = Math.max(1, Math.round((event.startMs - nowMs) / 60_000));
  if (minutes < 60) return `em ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return `em ${hours} h${minutes % 60 > 0 ? ` ${minutes % 60} min` : ""}`;
}

/** Eventos que ainda não terminaram, do mais próximo ao mais distante. @param events Agenda do feed. @param nowMs Instante atual. */
function upcoming(events: AgendaEvent[], nowMs: number): AgendaEvent[] {
  return events.filter((event) => event.endMs > nowMs).sort((a, b) => a.startMs - b.startMs);
}

/**
 * Folha de calendário: faixa vermelha com o dia da semana e o número do dia.
 * @param now Dia a mostrar.
 * @param band Tamanho da letra da faixa, em pixels.
 * @param number Tamanho do número, em pixels.
 * @param padding Respiro vertical do número.
 */
function folio(now: Date, band: number, number: number, padding: string): HTMLElement {
  return h("div", { s: "border-radius:12px;overflow:hidden;background:#fff;color:#1c1c1e;text-align:center;flex:none" },
    h("div", { s: `background:#ef4b44;color:#fff;font-size:${band}px;font-weight:700;letter-spacing:.1em;padding:4px 0` }, weekdayBand(now)),
    h("div", { s: `font-size:${number}px;font-weight:600;padding:${padding}` }, String(now.getDate())),
  );
}

/**
 * Data: folha de calendário que ocupa o cartão inteiro (1×1).
 * @param context Relógio atual.
 */
function dateFace({ now }: AreaContext): AreaBody {
  const day = String(now.getDate());
  return {
    key: `${now.getFullYear()}-${now.getMonth()}-${day}`,
    label: `Data: ${weekdayBand(now)}, ${day} de ${monthLong.format(now)}`,
    gradient: "#fff",
    padding: "0",
    render(root) {
      root.append(h("div", { s: "display:grid;grid-template-rows:auto 1fr;height:100%" },
        h("div", { s: "background:#ef4b44;color:#fff;text-align:center;font-size:11px;font-weight:700;letter-spacing:.1em;padding:6px 0" }, weekdayBand(now)),
        h("div", { s: "display:grid;place-items:center;font-size:44px;font-weight:600;color:#1c1c1e;background:#fff" }, day),
      ));
    },
  };
}

/**
 * Mês: nome e ano, os dias da semana e a grade do mês, com hoje em vermelho e os dias com evento sublinhados (2×2).
 * @param context Relógio e agenda.
 */
function monthFace({ now, feeds }: AreaContext): AreaBody {
  const year = now.getFullYear();
  const month = now.getMonth();
  const today = now.getDate();
  const withEvents = new Set(feeds.agenda().filter((event) => {
    const start = new Date(event.startMs);
    return start.getFullYear() === year && start.getMonth() === month;
  }).map((event) => new Date(event.startMs).getDate()));
  return {
    key: `${year}-${month}-${today}|${[...withEvents].join(",")}`,
    label: `Calendário de ${monthLong.format(now)} de ${year}`,
    gradient: "linear-gradient(160deg,#4a3f6b,#2c2547)",
    render(root) {
      const first = new Date(year, month, 1).getDay();
      const previousDays = new Date(year, month, 0).getDate();
      const days = new Date(year, month + 1, 0).getDate();
      const cells: HTMLElement[] = ["D", "S", "T", "Q", "Q", "S", "S"].map((letter) => h("span", "f-cal-head", letter));
      // Os últimos dias do mês anterior, esmaecidos, completam a primeira linha.
      for (let blank = first - 1; blank >= 0; blank -= 1) cells.push(h("span", "f-cal-dim", String(previousDays - blank)));
      for (let day = 1; day <= days; day += 1) cells.push(h("span", { c: day === today ? "f-cal-today" : withEvents.has(day) ? "f-cal-event" : "" }, String(day)));
      root.append(
        h("div", "f-row", h("span", { c: "f-t", s: "color:#ff9d92" }, monthLong.format(now)), h("span", { c: "f-sub", s: "font-size:11px" }, String(year))),
        h("div", { c: "f-cal", s: "margin-top:8px" }, ...cells),
      );
    },
  };
}

/**
 * Próximo evento: título e horário, quanto falta e o evento seguinte (2×1).
 * @param context Relógio e agenda.
 */
function nextEventFace({ now, feeds }: AreaContext): AreaBody {
  const events = upcoming(feeds.agenda(), now.getTime());
  const [next, after] = events;
  return {
    key: next ? `${next.title}|${next.startMs}|${until(next, now.getTime())}|${after?.title ?? ""}|${after?.startMs ?? ""}` : "vazio",
    label: next ? `Próximo evento: ${next.title}, ${clockAt(next.startMs)}` : "Próximo evento",
    gradient: "linear-gradient(160deg,#c9514a,#8d2f3a)",
    render(root) {
      if (!next) {
        root.append(centerNote(NO_AGENDA));
        return;
      }
      root.append(
        h("div", { s: "display:flex;gap:10px;align-items:center" },
          h("span", { s: "display:grid;place-items:center;width:38px;height:38px;border-radius:11px;background:#ef4b44;color:#fff;flex:none" }, icon("calendar", 20)),
          h("div", { s: "min-width:0" },
            h("div", { s: "font-size:13px;font-weight:650;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" }, next.title),
            h("div", { c: "f-sub", s: "font-size:11px;margin-top:2px;white-space:nowrap" }, `${clockAt(next.startMs)} – ${clockAt(next.endMs)}`),
          ),
        ),
        h("div", { s: "display:flex;gap:8px;align-items:center;margin-top:14px;white-space:nowrap;min-width:0" },
          h("span", "f-chip", until(next, now.getTime())),
          after && h("span", { c: "f-sub", s: "font-size:10.5px;overflow:hidden;text-overflow:ellipsis" }, `${after.title} · ${clockAt(after.startMs)}`),
        ),
      );
    },
  };
}

/**
 * Data + próximo evento: folha de calendário e o compromisso seguinte com o horário (2×1).
 * @param context Relógio e agenda.
 */
function dateEventFace({ now, feeds }: AreaContext): AreaBody {
  const [next] = upcoming(feeds.agenda(), now.getTime());
  return {
    key: `${now.getDate()}|${next ? `${next.title}|${next.startMs}|${until(next, now.getTime())}` : "vazio"}`,
    label: next ? `Hoje, ${now.getDate()}: ${next.title} às ${clockAt(next.startMs)}` : `Hoje, ${now.getDate()}`,
    gradient: "linear-gradient(160deg,#4a3f6b,#2c2547)",
    render(root) {
      root.append(h("div", { s: "display:flex;gap:12px;align-items:center;height:100%" },
        h("div", { s: "width:54px;flex:none" }, folio(now, 9, 26, "5px 0 6px")),
        next
          ? h("div", { s: "min-width:0" },
              h("div", { s: "font-size:13px;font-weight:650;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" }, next.title),
              h("div", { c: "f-sub", s: "font-size:11px;margin-top:3px;white-space:nowrap" }, `${clockAt(next.startMs)} · ${until(next, now.getTime())}`),
            )
          : h("div", { c: "f-sub", s: "font-size:11.5px;line-height:1.35" }, "Agenda ainda não conectada"),
      ));
    },
  };
}

/**
 * Data + agenda: folha de calendário à esquerda e os próximos eventos do dia, cada um com a faixa colorida (2×2 e 4×2).
 * @param context Tamanho, relógio e agenda.
 */
function dateAgendaFace({ w, now, feeds }: AreaContext): AreaBody {
  const wide = w >= 4;
  const events = upcoming(feeds.agenda(), now.getTime()).slice(0, wide ? 5 : 3);
  return {
    key: `${w}|${now.getDate()}|${events.map((event) => `${event.title}${event.startMs}${event.color}`).join(",")}`,
    label: `Agenda de hoje, dia ${now.getDate()}`,
    gradient: "linear-gradient(160deg,#4a3f6b,#2c2547)",
    render(root) {
      root.append(h("div", { s: `display:grid;grid-template-columns:${wide ? 84 : 58}px 1fr;gap:14px;height:100%` },
        h("div", { s: "align-self:start" }, folio(now, wide ? 11 : 9, wide ? 40 : 28, wide ? "8px 0 10px" : "6px 0 8px")),
        events.length === 0
          ? h("div", { c: "f-sub", s: "align-self:center;font-size:11.5px;line-height:1.35" }, "Agenda ainda não conectada ao Tokibi.")
          : h("div", { s: `display:grid;gap:${wide ? 10 : 8}px;align-content:center;min-width:0` },
              ...events.map((event) => h("div", { s: `display:flex;gap:9px;align-items:center;font-size:${wide ? 13 : 11.5}px;min-width:0` },
                h("i", { s: `width:3px;height:${wide ? 30 : 26}px;border-radius:3px;background:${event.color};flex:none` }),
                h("div", { s: "min-width:0" },
                  h("div", { s: "font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" }, event.title),
                  h("div", { c: "f-sub", s: `font-size:${wide ? 11 : 10}px` }, clockAt(event.startMs)),
                ),
              )),
            ),
      ));
    },
  };
}

/** Desenhos do grupo Calendário, por id do catálogo. */
export const CALENDAR_FACES: Record<string, (context: AreaContext) => AreaBody> = {
  date: dateFace,
  cal: monthFace,
  next: nextEventFace,
  dateev: dateEventFace,
  dateag: dateAgendaFace,
};
