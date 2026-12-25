import { agendaNote, canJoin, countdown, dayKey, daysWithEvents, featured, joinEvent, upcoming, whenOf, type AgendaEvent } from "./agenda";
import { monthLong, plain, weekdayShort, type AreaBody, type AreaContext } from "./bar-widgets";
import { clampStyle, h, icon, iconNote } from "./area-face-kit";

/** Desenho dos widgets de Calendário, igual ao Catálogo aprovado. */

/** Dia da semana em três letras maiúsculas ("SEX"). @param date Dia. */
function weekdayBand(date: Date): string {
  return plain(weekdayShort.format(date)).toUpperCase();
}

/**
 * Botão que abre a reunião no navegador; a falha vira aviso no cartão.
 * @param event Compromisso com link.
 */
function joinButton(event: AgendaEvent): HTMLButtonElement {
  const button = h("button", { c: "f-chip", s: "flex:none;font-size:12px;margin-left:auto", title: `Abrir a reunião ${event.title}` }, "Entrar");
  button.type = "button";
  button.addEventListener("click", async () => {
    button.disabled = true;
    const problem = await joinEvent(event);
    button.disabled = false;
    if (problem) button.dispatchEvent(new CustomEvent("dw-notice", { bubbles: true, detail: problem }));
  });
  return button;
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
        h("div", { s: "background:#ef4b44;color:#fff;text-align:center;font-size:13px;font-weight:700;letter-spacing:.12em;padding:6px 0" }, weekdayBand(now)),
        h("div", { s: "display:grid;place-items:center;font-size:58px;line-height:1;letter-spacing:-.03em;font-weight:600;color:#1c1c1e;background:#fff" }, day),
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
  const prefix = dayKey(now).slice(0, 8);
  const withEvents = new Set([...daysWithEvents(upcoming(feeds.agenda(), now))].filter((day) => day.startsWith(prefix)).map((day) => Number(day.slice(8))));
  return {
    key: `${year}-${month}-${today}|${[...withEvents].join(",")}`,
    label: `Calendário de ${monthLong.format(now)} de ${year}`,
    render(root) {
      const first = new Date(year, month, 1).getDay();
      const previousDays = new Date(year, month, 0).getDate();
      const days = new Date(year, month + 1, 0).getDate();
      const cells: HTMLElement[] = ["D", "S", "T", "Q", "Q", "S", "S"].map((letter) => h("span", "f-cal-head", letter));
      // Os últimos dias do mês anterior, esmaecidos, completam a primeira linha.
      for (let blank = first - 1; blank >= 0; blank -= 1) cells.push(h("span", "f-cal-dim", String(previousDays - blank)));
      for (let day = 1; day <= days; day += 1) cells.push(h("span", { c: [day === today && "f-cal-today", withEvents.has(day) && "f-cal-event"].filter(Boolean).join(" ") }, String(day)));
      root.append(h("div", "f-fill",
        h("div", "f-row", h("span", { c: "f-t", s: "color:#ff9d92;font-size:13px" }, monthLong.format(now)), h("span", { c: "f-sub", s: "font-size:13px;font-weight:600" }, String(year))),
        h("div", "f-cal", ...cells),
      ));
    },
  };
}

/**
 * Próximo evento: título e horário, quanto falta e o evento seguinte, que dá lugar ao botão Entrar perto da hora (2×1).
 * @param context Relógio e agenda.
 */
function nextEventFace({ now, feeds }: AreaContext): AreaBody {
  const agenda = feeds.agenda();
  const events = upcoming(agenda, now);
  const next = featured(events);
  if (!next) {
    const note = agendaNote(agenda);
    return { key: note, label: `Próximo evento: ${note}`, render: (root) => root.append(iconNote("calendar", note, true)) };
  }
  const after = events[events.indexOf(next) + 1];
  const when = whenOf(next, now);
  const left = countdown(next, now);
  const join = canJoin(next, now);
  const later = after ? `${after.title} · ${whenOf(after, now, true)}` : "";
  return {
    key: [next.id, next.title, when, left, join, later].join("|"),
    label: [`Próximo evento: ${next.title}, ${when}`, next.location].filter(Boolean).join("\n"),
    render(root) {
      root.append(h("div", "f-fill",
        h("div", { s: "display:flex;gap:12px;align-items:center" },
          h("span", { s: "display:grid;place-items:center;width:46px;height:46px;border-radius:14px;background:#ef4b44;color:#fff;flex:none" }, icon("calendar", 25)),
          h("div", { s: "min-width:0" },
            h("div", { c: "f-cut", s: "font-size:16px;font-weight:650;line-height:1.25" }, next.title),
            h("div", { c: "f-sub f-cut", s: "font-size:13px;line-height:1.25;margin-top:2px" }, when),
          ),
        ),
        h("div", { s: "display:flex;gap:8px;align-items:center;white-space:nowrap;min-width:0" },
          h("span", { c: "f-chip", s: "font-size:12px;flex:none" }, left),
          join ? joinButton(next) : later && h("span", { c: "f-sub f-cut", s: "font-size:12px;line-height:1.25" }, later),
        ),
      ));
    },
  };
}

/**
 * Data + próximo evento: folha de calendário e o compromisso seguinte com o horário (2×1).
 * @param context Relógio e agenda.
 */
function dateEventFace({ now, feeds }: AreaContext): AreaBody {
  const agenda = feeds.agenda();
  const next = featured(upcoming(agenda, now));
  const when = next ? whenOf(next, now, true) : "";
  const left = next ? countdown(next, now) : "";
  const note = next ? "" : agendaNote(agenda);
  return {
    key: [now.getDate(), next?.title, when, left, note].join("|"),
    label: `Hoje, ${now.getDate()}: ${next ? `${next.title}, ${when}` : note}`,
    render(root) {
      root.append(h("div", { s: "display:flex;gap:14px;align-items:center;height:100%" },
        h("div", { s: "width:72px;flex:none" }, folio(now, 11, 38, "7px 0 9px")),
        next
          ? h("div", { s: "min-width:0" },
              h("div", { s: `font-weight:650;${clampStyle(16, 2)}` }, next.title),
              h("div", { c: "f-sub f-cut", s: "font-size:12.5px;line-height:1.25;margin-top:4px" }, when),
              left !== "Hoje" && h("div", { c: "f-sub f-cut", s: "font-size:12.5px;line-height:1.25" }, left),
            )
          : h("div", { c: "f-sub", s: "font-size:14px;line-height:1.35;text-wrap:balance" }, note),
      ));
    },
  };
}

/**
 * Data + agenda: folha de calendário e os próximos compromissos, cada um com a cor do calendário dele (2×2 e 4×2).
 * @param context Tamanho, relógio e agenda.
 */
function dateAgendaFace({ w, now, feeds }: AreaContext): AreaBody {
  const wide = w >= 4;
  const agenda = feeds.agenda();
  const events = upcoming(agenda, now).slice(0, wide ? 5 : 3);
  const note = events.length ? "" : agendaNote(agenda);
  const lines = events.map((event) => ({ ...event, when: whenOf(event, now, true) }));
  return {
    key: `${w}|${dayKey(now)}|${note}|${lines.map((event) => `${event.title}~${event.when}~${event.color}`).join("|")}`,
    label: `Agenda, dia ${now.getDate()}: ${note || lines.map((event) => `${event.title}, ${event.when}`).join("; ")}`,
    render(root) {
      const list = lines.map((event) => h("div", { s: "display:flex;gap:10px;align-items:center;min-width:0" },
        h("i", { s: "width:4px;height:32px;border-radius:3px;flex:none;background:" + event.color }),
        h("div", { c: wide ? "f-row" : "", s: "flex:1;min-width:0" },
          h("div", { c: "f-cut", s: "font-size:14px;font-weight:600;line-height:1.25;min-width:0" }, event.title),
          h("div", { c: "f-sub", s: "font-size:12px;white-space:nowrap" }, event.when),
        ),
      ));
      const empty = h("div", { c: "f-sub", s: "margin:auto 0;font-size:15px;line-height:1.4;text-wrap:balance" }, note);
      if (wide) {
        root.append(h("div", { s: "display:grid;grid-template-columns:128px minmax(0,1fr);gap:20px;align-items:center;height:100%" },
          folio(now, 15, 76, "12px 0 18px"),
          h("div", { c: "f-fill", s: lines.length < 4 ? "justify-content:center;gap:18px" : "" }, ...(lines.length === 0 ? [empty] : list)),
        ));
        return;
      }
      root.append(h("div", { c: "f-fill", s: lines.length === 0 || lines.length === 3 ? "" : "justify-content:flex-start;gap:16px" },
        h("div", { s: "display:flex;gap:12px;align-items:center" },
          h("div", { s: "width:58px;flex:none" }, folio(now, 10, 28, "4px 0 6px")),
          h("div", { s: "min-width:0" }, h("div", { s: "font-size:18px;font-weight:650" }, "Hoje"), h("div", { c: "f-sub f-cut", s: "font-size:12.5px;line-height:1.3;margin-top:2px" }, `${now.getDate()} de ${monthLong.format(now)}`)),
        ),
        ...(lines.length === 0 ? [empty] : list),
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
