import { invoke } from "@tauri-apps/api/core";
import type { GadgetsAgendaEvent } from "../state/gadgets-hub.js";
import { dayLabel, eventCountdown, nextEvent } from "../state/panel-calls.js";

/**
 * Compromissos dos calendários ligados em Conexões, para os widgets da barra e da Área de Trabalho.
 * As regras de "o que vem agora", do tempo que falta e do nome do dia são as mesmas dos cartões Agenda e A seguir do Painel.
 */

/** Um compromisso e a cor do calendário dele. */
export type AgendaEvent = GadgetsAgendaEvent & { color: string };

/** O que os widgets sabem da agenda. */
export interface AgendaState {
  /** `none` sem calendário ligado; `auth` quando é preciso entrar de novo na conta; `error` quando nenhum pôde ser lido. */
  phase: "loading" | "none" | "auth" | "ready" | "error";
  /** Compromissos que ainda não terminaram, do mais próximo ao mais distante. */
  events: AgendaEvent[];
  /** `true` enquanto algum calendário ainda não respondeu pela primeira vez. */
  pending: boolean;
}

/** Cores das faixas, uma por calendário, na ordem em que foram ligados. */
const COLORS = ["#5b9dff", "#3fbf7f", "#f2a33c", "#b07cff", "#ff6f91", "#2bb8c4"] as const;
/** Quanto antes do início o botão Entrar aparece no cartão, em segundos. Igual a `JOIN_EARLY` no Core. */
const JOIN_EARLY = 15 * 60;
/** Estado antes da primeira resposta. */
export const AGENDA_LOADING: AgendaState = { phase: "loading", events: [], pending: true };

/** Segundos UNIX de um instante. @param now Instante. */
const seconds = (now: Date): number => Math.floor(now.getTime() / 1000);

/**
 * Converte a resposta de `top_notch_widget_agenda`, descartando compromissos malformados.
 * @param raw Resposta crua do Core.
 */
export function parseAgenda(raw: unknown): AgendaState {
  const value = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const list = (key: string, limit: number): Array<Record<string, unknown>> =>
    (Array.isArray(value[key]) ? value[key] as unknown[] : []).slice(0, limit).filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object");
  const text = (item: Record<string, unknown>, key: string): string => (typeof item[key] === "string" ? (item[key] as string).slice(0, 200) : "");
  const calendars = list("calendars", 12);
  const names = calendars.map((item) => text(item, "name"));
  const events: AgendaEvent[] = [];
  for (const item of list("events", 100)) {
    const { start, end } = item;
    if (typeof start !== "number" || typeof end !== "number" || !Number.isFinite(start) || !Number.isFinite(end)) continue;
    const calendar = text(item, "calendar");
    events.push({
      id: text(item, "id"), title: text(item, "title") || "Sem título", calendar, location: text(item, "location"), start, end,
      allDay: item.allDay === true, day: text(item, "day"), time: text(item, "time"), endDay: text(item, "endDay"), endTime: text(item, "endTime"),
      link: item.link === true, color: COLORS[Math.max(0, names.indexOf(calendar)) % COLORS.length],
    });
  }
  const has = (status: string): boolean => calendars.some((item) => item.status === status);
  const phase = !calendars.length ? "none" : events.length || has("ready") ? "ready" : has("auth") ? "auth" : has("error") && !has("loading") ? "error" : "loading";
  return { phase, events, pending: has("loading") };
}

/** Compromissos que ainda não terminaram. @param agenda Agenda lida. @param now Agora. */
export function upcoming(agenda: AgendaState, now: Date): AgendaEvent[] {
  const at = seconds(now);
  return agenda.events.filter((event) => event.end > at || event.start >= at);
}

/** Compromisso em destaque: o que está acontecendo ou o próximo. @param events Resposta de `upcoming`. */
export function featured(events: readonly AgendaEvent[]): AgendaEvent | undefined {
  return nextEvent(events) as AgendaEvent | undefined;
}

/** `true` se o compromisso com hora marcada já começou. @param event Compromisso. @param now Agora. */
export function isRunning(event: AgendaEvent, now: Date): boolean {
  return !event.allDay && event.start <= seconds(now);
}

/** Tempo até começar ou terminar, como "em 25 min". @param event Compromisso. @param now Agora. */
export function countdown(event: AgendaEvent, now: Date): string {
  return eventCountdown(event, seconds(now));
}

/** Minutos até o compromisso começar; negativo depois do início. @param event Compromisso. @param now Agora. */
export function minutesTo(event: AgendaEvent, now: Date): number {
  return Math.ceil((event.start - seconds(now)) / 60);
}

/** Nome curto do dia do compromisso: "Hoje", "Amanhã" ou "qui., 24 de dez.". @param event Compromisso. @param now Agora. */
export function dayOf(event: AgendaEvent, now: Date): string {
  return dayLabel(event.day, now.getTime());
}

/**
 * Horário de um compromisso, sem o dia: "14:00 – 15:00", "até 15:00" ou "Dia inteiro".
 * @param event Compromisso.
 * @param now Agora.
 */
export function hoursOf(event: AgendaEvent, now: Date): string {
  if (event.allDay) return "Dia inteiro";
  // O que começou em outro dia só interessa pelo fim; a hora do início confundiria.
  if (isRunning(event, now) && event.endDay !== event.day) return dayLabel(event.endDay, now.getTime()) === "Hoje" ? `até ${event.endTime}` : "Agora";
  return event.end > event.start && event.endDay === event.day ? `${event.time} – ${event.endTime}` : event.time;
}

/**
 * Dia e hora em uma linha: hoje, só o horário; nos outros dias, "Amanhã, 14:00".
 * @param event Compromisso.
 * @param now Agora.
 * @param short `true` mostra só a hora do início.
 */
export function whenOf(event: AgendaEvent, now: Date, short = false): string {
  const day = dayOf(event, now);
  if (day !== "Hoje") return event.allDay ? day : `${day}, ${event.time}`;
  return short && !event.allDay && !isRunning(event, now) ? event.time : hoursOf(event, now);
}

/** Frase para quando não há compromisso a mostrar. @param agenda Agenda lida. */
export function agendaNote(agenda: AgendaState): string {
  switch (agenda.phase) {
    case "none": return "Clique para ligar a sua agenda.";
    case "auth": return "Clique para entrar de novo na sua conta.";
    case "loading": return "Lendo os calendários…";
    case "error": return "Não foi possível ler os calendários.";
    default: return "Nada marcado.";
  }
}

/** Dias (`AAAA-MM-DD`) com algum compromisso. Um evento de vários dias marca todos eles. @param events Compromissos. */
export function daysWithEvents(events: readonly AgendaEvent[]): Set<string> {
  const days = new Set<string>();
  for (const event of events) {
    days.add(event.day);
    // O último dia é o do segundo anterior ao fim: o que termina à meia-noite não ocupa o dia seguinte.
    const last = dayKey(new Date((event.end - 1) * 1000));
    const [year, month, date] = event.day.split("-").map(Number);
    // Os calendários são lidos até dois meses à frente.
    for (let add = 1; add <= 62; add += 1) {
      const key = dayKey(new Date(year, month - 1, date + add));
      if (key > last) break;
      days.add(key);
    }
  }
  return days;
}

/** Data local `AAAA-MM-DD`. @param date Dia. */
export function dayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** Diz se já é hora de entrar na reunião do compromisso. @param event Compromisso. @param now Agora. */
export function canJoin(event: AgendaEvent, now: Date): boolean {
  const at = seconds(now);
  return event.link && !event.allDay && event.start <= at + JOIN_EARLY && event.end > at;
}

/**
 * Pede ao Core para abrir a reunião no navegador. O endereço nunca passa por esta janela.
 * @param event Compromisso.
 * @returns Vazio se deu certo; caso contrário, o aviso para mostrar.
 */
export async function joinEvent(event: AgendaEvent): Promise<string> {
  try {
    await invoke("widget_open_event", { id: event.id });
    return "";
  } catch (error) {
    return typeof error === "string" && error ? error : "Não foi possível abrir a reunião.";
  }
}

/**
 * Compromisso de exemplo, para as prévias.
 * @param title Título.
 * @param calendar Posição do calendário, que escolhe a cor.
 * @param startMs Início, em milissegundos desde 1970.
 * @param minutes Duração.
 */
export function sampleEvent(title: string, calendar: number, startMs: number, minutes: number): AgendaEvent {
  const [start, end] = [new Date(startMs), new Date(startMs + minutes * 60_000)];
  const time = (date: Date): string => `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  return {
    id: "", title, calendar: "Exemplo", location: "", start: seconds(start), end: seconds(end), allDay: false, link: false,
    day: dayKey(start), time: time(start), endDay: dayKey(end), endTime: time(end), color: COLORS[calendar % COLORS.length],
  };
}
