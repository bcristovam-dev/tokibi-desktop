/**
 * Painéis que abrem ao clicar nos widgets da barra que só mostravam informação:
 * Data (calendário do mês), Próximo evento, Relógio, Relógio analógico, Progresso do tempo, Rede, Contagem e Próxima tarefa.
 * Cada função preenche o painel (`root`, já vazio) e é refeita a cada atualização de dados, como os outros painéis.
 * Este arquivo não importa `bar-widgets.ts`, para não criar dependência circular.
 */
import { agendaNote, countdown, dayKey, dayOf, daysWithEvents, hoursOf, isRunning, joinEvent, minutesTo, upcoming, whenOf, type AgendaEvent } from "./agenda";
import type { Feeds } from "./bar-feeds";
import { dueCount, dueLabel, localDay, openTasksByUrgency, setTaskDone } from "./tasks-store";

const hourFormat = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });
const weekdayLong = new Intl.DateTimeFormat("pt-BR", { weekday: "long" });
const monthLong = new Intl.DateTimeFormat("pt-BR", { month: "long" });
const SVG_NS = "http://www.w3.org/2000/svg";
const DAY_MS = 86_400_000;

/**
 * Cria um elemento HTML com classe e texto opcionais.
 * @param tag Nome da tag.
 * @param className Classe CSS, quando houver.
 * @param text Texto simples, quando houver (nunca HTML).
 */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * Cria um elemento SVG com atributos.
 * @param name Nome da tag SVG.
 * @param attributes Atributos a aplicar.
 */
function svg(name: string, attributes: Record<string, string>): SVGElement {
  const node = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
}

/** Primeira letra maiúscula ("dezembro" → "Dezembro"). @param text Texto de origem. */
function capital(text: string): string {
  return text.charAt(0).toLocaleUpperCase("pt-BR") + text.slice(1);
}

/**
 * Monta uma lista de pares rótulo/valor (mesmo desenho dos outros painéis).
 * @param rowsList Pares `[rótulo, valor]`.
 */
function rows(rowsList: ReadonlyArray<[string, string]>): HTMLDListElement {
  const list = el("dl", "taskbar-bar-flyout-list");
  for (const [label, value] of rowsList) list.append(el("dt", undefined, label), el("dd", undefined, value));
  return list;
}

/** Formata uma taxa de rede em KB/s ou MB/s. @param kib Valor em KiB/s. */
function rate(kib: number): string {
  const mega = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
  return kib >= 1024 ? `${mega.format(kib / 1024)} MB/s` : `${Math.round(kib)} KB/s`;
}

/** Compromissos que o painel da Data e o da agenda mostram. */
const DATE_EVENTS = 3;
const AGENDA_EVENTS = 6;

/**
 * Linha de um compromisso: faixa de cor, título, horário e, quando há reunião, o botão Entrar.
 * @param event Compromisso da agenda.
 * @param now Agora.
 * @param withDay Inclui o dia no horário, nas listas sem divisão por dia.
 * @param status Linha que recebe o aviso se a reunião não abrir.
 */
function eventRow(event: AgendaEvent, now: Date, withDay: boolean, status: HTMLElement): HTMLElement {
  const row = el("li", "taskbar-bar-flyout-event");
  row.style.setProperty("--event-color", event.color);
  const copy = el("div");
  const when = withDay ? whenOf(event, now) : hoursOf(event, now);
  // O tempo que falta só ajuda quando está perto.
  const near = isRunning(event, now) || (!event.allDay && minutesTo(event, now) < 180);
  copy.append(el("strong", undefined, event.title), el("small", undefined, near ? `${when} · ${countdown(event, now)}` : when));
  row.title = [event.title, event.location, event.calendar].filter(Boolean).join("\n");
  row.append(el("i"), copy);
  if (event.link) {
    const join = el("button", "taskbar-bar-flyout-join", "Entrar");
    join.type = "button";
    join.setAttribute("aria-label", `Abrir a reunião ${event.title}`);
    join.addEventListener("click", async () => {
      join.disabled = true;
      status.textContent = await joinEvent(event);
      join.disabled = false;
    });
    row.append(join);
  }
  return row;
}

/**
 * Aviso de que não há compromissos a mostrar e, sem nenhum calendário ligado, o botão que abre as opções do widget.
 * @param root Painel.
 * @param id Widget dono do painel.
 * @param feeds Fontes de dados (agenda).
 */
function agendaEmpty(root: HTMLElement, id: string, feeds: Feeds): void {
  const agenda = feeds.agenda();
  const none = agenda.phase === "none";
  const refused = agenda.phase === "auth";
  root.append(el("p", "taskbar-bar-flyout-empty taskbar-bar-flyout-gap", none ? "Nenhuma agenda ligada." : refused ? "A sua conta pediu para entrar de novo." : agendaNote(agenda)));
  if (!none && !refused) return;
  const open = el("button", "taskbar-bar-flyout-join", none ? "Ligar a agenda" : "Entrar de novo");
  open.type = "button";
  // `bar-widgets.ts` abre as opções do widget no clique.
  open.dataset.configure = id;
  root.append(open);
}

/**
 * Painel do Próximo evento: os compromissos que vêm, separados por dia.
 * @param root Painel (vazio).
 * @param now Agora.
 * @param feeds Fontes de dados (agenda).
 */
export function fillAgendaFlyout(root: HTMLElement, now: Date, feeds: Feeds): void {
  const events = upcoming(feeds.agenda(), now);
  root.append(el("h3", undefined, "Próximos compromissos"));
  if (events.length === 0) {
    agendaEmpty(root, "next", feeds);
    return;
  }
  const status = el("small", "taskbar-bar-flyout-status");
  let day = "";
  let list: HTMLUListElement | undefined;
  for (const event of events.slice(0, AGENDA_EVENTS)) {
    const label = dayOf(event, now);
    if (label !== day || !list) {
      day = label;
      list = el("ul", "taskbar-bar-flyout-events");
      root.append(el("small", "taskbar-bar-flyout-day", capital(label)), list);
    }
    list.append(eventRow(event, now, false, status));
  }
  root.append(status);
  if (events.length > AGENDA_EVENTS) root.append(el("small", undefined, `+${events.length - AGENDA_EVENTS} nos próximos dias`));
}

/**
 * Painel da Data: calendário do mês com o dia de hoje em destaque e os próximos compromissos.
 * @param root Painel (vazio).
 * @param now Agora.
 * @param feeds Fontes de dados (agenda).
 * @param id Widget dono do painel.
 */
export function fillCalendarFlyout(root: HTMLElement, now: Date, feeds: Feeds, id = "date"): void {
  const head = el("div", "taskbar-bar-flyout-cal-head");
  head.append(el("strong", undefined, `${capital(monthLong.format(now))} ${now.getFullYear()}`), el("small", undefined, `${capital(weekdayLong.format(now))}, ${now.getDate()}`));
  const grid = el("div", "taskbar-bar-flyout-cal");
  for (const letter of ["D", "S", "T", "Q", "Q", "S", "S"]) grid.append(el("span", "is-head", letter));
  const year = now.getFullYear();
  const month = now.getMonth();
  const lead = new Date(year, month, 1).getDay();
  const length = new Date(year, month + 1, 0).getDate();
  const cells = Math.ceil((lead + length) / 7) * 7;
  const events = upcoming(feeds.agenda(), now);
  const busy = daysWithEvents(events);
  for (let index = 0; index < cells; index += 1) {
    const date = new Date(year, month, 1 - lead + index);
    const cell = el("span", undefined, String(date.getDate()));
    if (date.getMonth() !== month) cell.className = "is-muted";
    else if (date.getDate() === now.getDate()) cell.className = "is-today";
    if (date.getMonth() === month && busy.has(dayKey(date))) cell.classList.add("has-event");
    grid.append(cell);
  }
  root.append(head, grid);
  if (events.length === 0) {
    agendaEmpty(root, id, feeds);
    return;
  }
  const status = el("small", "taskbar-bar-flyout-status");
  const list = el("ul", "taskbar-bar-flyout-events");
  for (const event of events.slice(0, DATE_EVENTS)) list.append(eventRow(event, now, true, status));
  root.append(list, status);
}

/**
 * Semana do ano pela regra ISO 8601 (a semana de quinta-feira define o ano).
 * @param date Dia local.
 */
function isoWeek(date: Date): number {
  const day = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const weekday = day.getUTCDay() || 7;
  day.setUTCDate(day.getUTCDate() + 4 - weekday);
  const first = Date.UTC(day.getUTCFullYear(), 0, 1);
  return Math.ceil(((day.getTime() - first) / DAY_MS + 1) / 7);
}

/**
 * Dia do ano (1 a 366) e quantos dias o ano tem.
 * @param date Dia local.
 */
function dayOfYear(date: Date): { day: number; total: number } {
  const start = new Date(date.getFullYear(), 0, 1);
  const today = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const total = Math.round((new Date(date.getFullYear() + 1, 0, 1).getTime() - start.getTime()) / DAY_MS);
  return { day: Math.round((today.getTime() - start.getTime()) / DAY_MS) + 1, total };
}

/**
 * Linhas de apoio do relógio: data por extenso, fuso, semana e dia do ano.
 * @param now Agora.
 */
function clockDetails(now: Date): HTMLElement[] {
  const zone = new Intl.DateTimeFormat("pt-BR", { timeZoneName: "long" }).formatToParts(now).find((part) => part.type === "timeZoneName")?.value ?? "";
  const offsetMinutes = -now.getTimezoneOffset();
  const sign = offsetMinutes < 0 ? "-" : "+";
  const hours = Math.floor(Math.abs(offsetMinutes) / 60);
  const rest = Math.abs(offsetMinutes) % 60;
  const offset = `UTC${sign}${hours}${rest > 0 ? `:${String(rest).padStart(2, "0")}` : ""}`;
  const year = dayOfYear(now);
  return [
    el("small", undefined, `${capital(weekdayLong.format(now))}, ${now.getDate()} de ${monthLong.format(now)} de ${now.getFullYear()}`),
    rows([["Fuso", zone ? `${zone} (${offset})` : offset], ["Semana do ano", String(isoWeek(now))], ["Dia do ano", `${year.day} de ${year.total}`]]),
  ];
}

/**
 * Painel do Relógio: hora grande, data por extenso e detalhes do dia.
 * @param root Painel (vazio).
 * @param now Agora.
 */
export function fillClockFlyout(root: HTMLElement, now: Date): void {
  root.append(el("h3", undefined, "Relógio"), el("strong", undefined, hourFormat.format(now)), ...clockDetails(now));
}

/**
 * Painel do Relógio analógico: mostrador desenhado em tamanho de painel e os mesmos detalhes do dia.
 * @param root Painel (vazio).
 * @param now Agora.
 */
export function fillAnalogFlyout(root: HTMLElement, now: Date): void {
  const face = svg("svg", { viewBox: "0 0 100 100", role: "img", "aria-label": `Relógio analógico: ${hourFormat.format(now)}`, class: "taskbar-bar-flyout-analog" });
  face.append(svg("circle", { cx: "50", cy: "50", r: "47", fill: "#ffffff10", stroke: "#ffffff33", "stroke-width": "1.5" }));
  // Doze marcas; as de 12, 3, 6 e 9 são mais compridas.
  for (let tick = 0; tick < 12; tick += 1) {
    const length = tick % 3 === 0 ? 9 : 5;
    face.append(svg("line", { x1: "50", y1: "5", x2: "50", y2: String(5 + length), stroke: "#ffffff80", "stroke-width": "1.6", "stroke-linecap": "round", transform: `rotate(${tick * 30} 50 50)` }));
  }
  const minutes = now.getMinutes();
  face.append(
    svg("line", { x1: "50", y1: "50", x2: "50", y2: "27", stroke: "#f4f1e9", "stroke-width": "4.4", "stroke-linecap": "round", transform: `rotate(${((now.getHours() % 12) + minutes / 60) * 30} 50 50)` }),
    svg("line", { x1: "50", y1: "50", x2: "50", y2: "14", stroke: "#a9c4df", "stroke-width": "3", "stroke-linecap": "round", transform: `rotate(${minutes * 6} 50 50)` }),
    svg("circle", { cx: "50", cy: "50", r: "3", fill: "#a9c4df" }),
  );
  root.append(el("h3", undefined, "Relógio analógico"), face, el("strong", "taskbar-bar-flyout-center", hourFormat.format(now)), ...clockDetails(now));
}

/**
 * Texto do que falta ("restam 7 h 12 min", "restam 12 dias").
 * @param ms Tempo restante em milissegundos.
 */
function remaining(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  if (minutes < 60) return `restam ${minutes} min`;
  if (minutes < 24 * 60) return `restam ${Math.floor(minutes / 60)} h ${minutes % 60} min`;
  const days = Math.ceil(minutes / (24 * 60));
  return `restam ${days} ${days === 1 ? "dia" : "dias"}`;
}

/**
 * Linha de progresso de um período: nome, porcentagem, barra e o que falta.
 * @param label Nome do período.
 * @param start Início (ms).
 * @param end Fim (ms).
 * @param nowMs Agora.
 */
function periodRow(label: string, start: number, end: number, nowMs: number): HTMLElement {
  const share = Math.min(1, Math.max(0, (nowMs - start) / (end - start)));
  const percent = Math.floor(share * 100);
  const row = el("div", "taskbar-bar-flyout-meter");
  const head = el("div");
  head.append(el("span", undefined, label), el("strong", undefined, `${percent}%`));
  const track = el("i");
  const fill = el("b");
  fill.style.width = `${Math.max(2, percent)}%`;
  track.append(fill);
  row.append(head, track, el("small", undefined, remaining(end - nowMs)));
  return row;
}

/**
 * Painel do Progresso do tempo: dia, semana (domingo a sábado), mês e ano.
 * @param root Painel (vazio).
 * @param now Agora.
 */
export function fillProgressFlyout(root: HTMLElement, now: Date): void {
  const nowMs = now.getTime();
  const year = now.getFullYear();
  const month = now.getMonth();
  const day = new Date(year, month, now.getDate());
  const week = new Date(year, month, now.getDate() - now.getDay());
  root.append(
    el("h3", undefined, "Progresso do tempo"),
    periodRow("Dia", day.getTime(), new Date(year, month, now.getDate() + 1).getTime(), nowMs),
    periodRow("Semana", week.getTime(), new Date(year, month, week.getDate() + 7).getTime(), nowMs),
    periodRow(capital(monthLong.format(now)), new Date(year, month, 1).getTime(), new Date(year, month + 1, 1).getTime(), nowMs),
    periodRow(String(year), new Date(year, 0, 1).getTime(), new Date(year + 1, 0, 1).getTime(), nowMs),
  );
}

/**
 * Painel da Rede: velocidade atual de download e envio e o gráfico recente do download.
 * @param root Painel (vazio).
 * @param feeds Fontes de dados (métricas).
 */
export function fillNetFlyout(root: HTMLElement, feeds: Feeds): void {
  const sample = feeds.metrics();
  root.append(el("h3", undefined, "Rede"));
  if (!sample) {
    root.append(el("p", "taskbar-bar-flyout-empty", "Aguardando a primeira leitura da rede."));
    return;
  }
  const pair = el("div", "taskbar-bar-flyout-net");
  const down = el("div");
  down.append(el("small", undefined, "Download"), el("strong", undefined, `↓ ${rate(sample.rxKib)}`));
  const up = el("div");
  up.append(el("small", undefined, "Envio"), el("strong", undefined, `↑ ${rate(sample.txKib)}`));
  pair.append(down, up);
  root.append(pair);
  const history = sample.rxHistory;
  if (history.length < 2) return;
  const peak = Math.max(...history, 1);
  const width = 240;
  const height = 48;
  const points = history.map((value, index) => `${((index / (history.length - 1)) * width).toFixed(1)},${(height - 3 - (value / peak) * (height - 6)).toFixed(1)}`);
  const chart = svg("svg", { viewBox: `0 0 ${width} ${height}`, class: "taskbar-bar-flyout-chart", role: "img", "aria-label": "Download recente" });
  chart.append(
    svg("polygon", { points: `0,${height} ${points.join(" ")} ${width},${height}`, fill: "#7fb2ff33" }),
    svg("polyline", { points: points.join(" "), fill: "none", stroke: "#7fb2ff", "stroke-width": "2", "stroke-linejoin": "round", "stroke-linecap": "round" }),
  );
  root.append(chart, rows([["Pico recente", rate(peak)]]));
}

/** Quantas tarefas o painel lista de uma vez. */
const TASK_LIMIT = 6;

/**
 * Painel das tarefas (Próxima tarefa e Contagem): as abertas por urgência; clicar numa marca como feita.
 * @param root Painel (vazio).
 * @param now Agora.
 * @param feeds Fontes de dados (tarefas).
 */
export function fillTasksFlyout(root: HTMLElement, now: Date, feeds: Feeds): void {
  const today = localDay(now);
  const all = feeds.tasks();
  const open = openTasksByUrgency(all);
  const due = dueCount(all, today);
  root.append(el("h3", undefined, "Tarefas"));
  if (open.length === 0) {
    root.append(el("p", "taskbar-bar-flyout-empty", all.length === 0 ? "Crie tarefas na página Rotinas." : "Tudo em dia."));
    return;
  }
  root.append(el("small", undefined, due === 0 ? "Nada para hoje; estas são as próximas." : due === 1 ? "1 tarefa aberta hoje (ou atrasada)." : `${due} tarefas abertas hoje (ou atrasadas).`));
  const list = el("ul", "taskbar-bar-flyout-tasks");
  const status = el("small", "taskbar-bar-flyout-status");
  // Um botão por tarefa: a marca à esquerda, o título e o prazo; clicar marca como feita.
  for (const task of open.slice(0, TASK_LIMIT)) {
    const item = el("li");
    const button = el("button");
    button.type = "button";
    button.title = task.title;
    button.setAttribute("aria-pressed", "false");
    button.append(el("span", "taskbar-bar-flyout-mark"), el("span", "taskbar-bar-flyout-task-title", task.title), el("small", task.day < today ? "is-late" : undefined, dueLabel(task.day, today)));
    button.addEventListener("click", async () => {
      button.disabled = true;
      status.textContent = await setTaskDone(task.id, true) ? "" : "Não foi possível salvar.";
      button.disabled = false;
    });
    item.append(button);
    list.append(item);
  }
  root.append(list, status);
  if (open.length > TASK_LIMIT) root.append(el("small", undefined, `+${open.length - TASK_LIMIT} abertas na página Rotinas`));
}
