import type {
  GadgetsAgendaEvent, GadgetsAgendaState, GadgetsCallState, GadgetsDeckCommand, GadgetsDiscordState,
} from "./gadgets-hub.js";
import { formatRelativeAgePt } from "./ai-quotas.js";
import { nameList } from "./panel-devices.js";
import { tapPending } from "./panel-status.js";

/** Cartão salvo ou camada do Smart Stack. */
interface CallWidget {
  id: string;
  type: string;
  w: number;
  h: number;
  options?: Record<string, string>;
}

/** Tecla de reunião com a situação e o comando. */
interface CallKey {
  label: string;
  on: boolean;
  command: GadgetsDeckCommand;
  confirm?: boolean;
}

const BLUE = "#58a6ff";
const VIOLET = "#818cf8";
const MINT = "#2ee0b6";
const HEADS: Readonly<Record<string, readonly [string, string]>> = {
  agenda: ["Agenda", BLUE], nextup: ["A seguir", BLUE], discord: ["Discord", VIOLET],
  "meeting-controls": ["Reunião", BLUE], "discord-controls": ["Discord", VIOLET], "meeting-profile": ["Perfil", MINT],
};
/** Botões dos Controles de reunião, iguais a `MEETING_KEYS` no Core. */
const MEETING_KEYS = [["mic", "Microfone"], ["camera", "Câmera"], ["share", "Compartilhar"], ["hand", "Mão"], ["leave", "Sair"]] as const;
const DAY = 86_400;

/** Data `AAAA-MM-DD` de hoje neste aparelho, deslocada em `add` dias. */
function dayKey(nowMs: number, add = 0): string {
  const date = new Date(nowMs);
  date.setDate(date.getDate() + add);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** Nome curto de um dia: "Hoje", "Amanhã" ou "qui., 24 de dez.". */
export function dayLabel(day: string, nowMs: number): string {
  if (day <= dayKey(nowMs)) return "Hoje";
  if (day === dayKey(nowMs, 1)) return "Amanhã";
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, month - 1, date).toLocaleDateString("pt-BR", { weekday: "short", day: "numeric", month: "short" });
}

/** Eventos do cartão: dos calendários escolhidos, ainda não terminados e dentro do prazo. Igual a `card_events` no Core. */
export function cardEvents(widget: Pick<CallWidget, "type" | "options">, agenda: Partial<GadgetsAgendaState> | undefined, now: number): GadgetsAgendaEvent[] {
  const wanted = nameList(widget.options?.calendars).map((name) => name.toLowerCase());
  const list = widget.type === "agenda";
  const days = Number.parseInt(list ? widget.options?.days ?? "" : "", 10);
  const limit = now + Math.min(60, Math.max(1, Number.isFinite(days) ? days : list ? 7 : 60)) * DAY;
  return (agenda?.events ?? []).filter((event) =>
    (!wanted.length || wanted.includes(event.calendar.toLowerCase())) && (event.end > now || event.start >= now) && event.start < limit);
}

/** Evento em destaque. Um de dia inteiro só aparece se não houver outro. */
export const nextEvent = (events: readonly GadgetsAgendaEvent[]): GadgetsAgendaEvent | undefined =>
  events.find((event) => !event.allDay) ?? events[0];

/** Tempo até o evento começar ou terminar, igual a `event_countdown` no Core. */
export function eventCountdown(event: Pick<GadgetsAgendaEvent, "start" | "end" | "allDay">, now: number): string {
  const running = event.start <= now;
  if (event.allDay && running) return "Hoje";
  const minutes = Math.max(0, Math.ceil(((running ? event.end : event.start) - now) / 60));
  if (minutes === 0) return "Agora";
  const text = minutes < 60 ? `${minutes} min` : minutes < 1440 ? `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`
    : minutes < 2880 ? "1 dia" : `${Math.floor(minutes / 1440)} dias`;
  return `${running ? "termina em" : "em"} ${text}`;
}

/** Botões ligados nos Controles de reunião. Sem escolha salva, valem todos. */
export function meetingKeys(options: Record<string, string> | undefined): Array<readonly [string, string]> {
  const saved = options?.buttons;
  const chosen = saved === undefined ? null : new Set(saved.split(/[^A-Za-z]+/));
  // O Meet não tem atalho para sair.
  return MEETING_KEYS.filter(([id]) => (!chosen || chosen.has(id)) && !(id === "leave" && options?.app === "meet"));
}

/** O que falta para o cartão do Discord funcionar, em poucas palavras. Igual a `discord_note` no Core. */
export function discordNote(discord: Partial<GadgetsDiscordState> | undefined): string {
  const notes: Readonly<Record<string, string>> = {
    ready: "Fora de um canal de voz", off: "Configure no Painel", waiting: "Autorize no Discord", denied: "Autorização recusada",
    closed: "Abra o Discord", connecting: "Conectando",
  };
  return notes[discord?.status ?? ""] ?? "Sem dados";
}

/** Explica no Painel e no celular o que falta para o Discord funcionar. */
export function discordHelp(discord: Partial<GadgetsDiscordState> | undefined): string {
  switch (discord?.status) {
    case "off": return "Ligue o seu Discord nas opções deste cartão, no Painel do PC.";
    case "waiting": return "Confirme a autorização na janela que o Discord abriu no PC.";
    case "denied": return "O Discord recusou a conexão. Confira os dados nas opções deste cartão e conecte de novo.";
    case "closed": return "Abra o aplicativo do Discord neste PC.";
    case "connecting": return "Conectando ao Discord.";
    case "ready": return "Você não está em um canal de voz.";
    default: return "Salve a página para conectar ao Discord.";
  }
}

/** Teclas de microfone e áudio do Discord. */
function discordKeys(id: string, discord: Partial<GadgetsDiscordState> | undefined): CallKey[] {
  // Sem a conexão, a tecla alterna pelo atalho do Discord e a situação não é conhecida.
  const known = discord?.status === "ready";
  const muted = known && Boolean(discord?.muted);
  const deafened = known && Boolean(discord?.deafened);
  return [
    { label: muted ? "Mudo" : "Silenciar", on: muted, command: { kind: "call", widgetId: id, action: "discord_mute", target: "", on: !muted } },
    { label: deafened ? "Sem áudio" : "Ensurdecer", on: deafened, command: { kind: "call", widgetId: id, action: "discord_deafen", target: "", on: !deafened } },
  ];
}

/** Teclas do cartão, ou `null` quando ele não é de teclas. Na placa (`board`), Sair fica de fora, porque ela não pede confirmação. */
export function callKeys(widget: Pick<CallWidget, "id" | "type" | "options">, calls: Partial<GadgetsCallState> | undefined, board = false): CallKey[] | null {
  const { id, options } = widget;
  switch (widget.type) {
    case "meeting-controls": return meetingKeys(options).filter(([action]) => !board || action !== "leave").map(([action, label]) =>
      ({ label, on: false, confirm: action === "leave", command: { kind: "call", widgetId: id, action, target: "", on: false } }));
    case "discord-controls": return discordKeys(id, calls?.discord);
    case "meeting-profile": {
      const active = calls?.activeProfile === id;
      return [{ label: active ? "Encerrar" : "Começar", on: active, command: { kind: "call", widgetId: id, action: active ? "profile_end" : "profile_start", target: "", on: false } }];
    }
    default: return null;
  }
}

/** Explica em PT-BR a falha devolvida pelo host para agenda, Discord e reuniões. */
export function callErrorText(code: string): string | null {
  if (code.includes("event_open_not_allowed")) return "Ligue a opção de abrir reuniões neste cartão e salve.";
  if (code.includes("event_link_missing")) return "Esse evento não tem mais o endereço da reunião.";
  if (code.includes("call_window_missing")) return "Nenhuma reunião aberta. No Meet, deixe a aba da reunião à frente.";
  if (code.includes("call_key_missing")) return "Esse aplicativo não tem atalho para isso.";
  if (code.includes("call_focus_refused")) return "O Windows não deixou trocar para a janela da reunião.";
  if (code.includes("call_card_missing")) return "Salve a página antes de usar este cartão.";
  if (code.includes("profile_not_active")) return "Esse perfil já foi encerrado.";
  if (code.includes("discord_control_not_allowed")) return "Ligue a permissão deste cartão do Discord e salve.";
  if (code.includes("discord_not_ready")) return "O Discord não está conectado.";
  if (code.includes("discord_channel_missing")) return "Esse canal não aparece mais no Discord.";
  if (code.includes("discord_refused")) return "O Discord não aceitou. Confira se você pode entrar nesse canal.";
  if (code.includes("discord_no_reply")) return "O Discord demorou a responder.";
  if (code.includes("discord_connection_invalid")) return "Confira o Client ID e o Client Secret copiados do portal do Discord.";
  if (code.includes("calendar_invalid")) return "Informe um nome e o endereço https do calendário, terminado em .ics ou /basic.ics.";
  if (code.includes("calendar_name_used")) return "Já existe um calendário com esse nome.";
  if (code.includes("calendar_list_full")) return "A lista está cheia. Remova um calendário.";
  if (code.includes("calendar_")) return "Não foi possível gravar o calendário.";
  return null;
}

/** Monta os cartões de agenda, Discord e reuniões.
 * @param widget Cartão ou camada (entrada).
 * @param state Estado informado pelo PC (entrada).
 * @param ns Prefixo das classes da interface (entrada).
 * @param escape Escapa texto para HTML e atributos (entrada).
 * @param nowMs Hora atual (entrada).
 * @returns HTML do cartão, ou `null` quando o tipo não pertence a este módulo.
 */
export function renderPanelCalls(
  widget: CallWidget,
  state: Partial<GadgetsCallState> | undefined,
  ns: "tm" | "gh-lp",
  escape: (value: string) => string,
  nowMs = Date.now(),
): string | null {
  if (!Object.hasOwn(HEADS, widget.type)) return null;
  const { id, options, type } = widget;
  const calls = state ?? {};
  const now = Math.floor(nowMs / 1000);
  const [defaultTitle, color] = HEADS[type];
  const button = ns === "tm" ? "tm-deck-btn" : "gh-lp-deck-btn";
  const chip = ns === "tm" ? "tm-chip" : "gh-cat-chip";
  const message = (text: string): string => `<span class="${ns}-stat-sub">${escape(text)}</span>`;
  const card = (note: string, body: string): string => `<div class="tk-tele tk-aud">
    <div class="tk-tele-head"><span class="${ns}-stat-lbl" style="color:${color};">${escape(options?.title?.trim() || defaultTitle)}</span>
      ${note ? `<span class="tk-tele-note">${escape(note)}</span>` : ""}</div>${body}</div>`;
  const attrs = (command: GadgetsDeckCommand): string => `data-pw-deck="${escape(JSON.stringify(command))}"`;
  const grid = (keys: readonly CallKey[], columns: number, disabled = false): string => `<div class="tk-keys" style="--tk-cols:${Math.max(1, Math.min(columns, keys.length))};">${keys.map((key) => {
    const pending = `${id}:${key.label}`;
    return `<button type="button" class="${button}" aria-pressed="${key.on}" ${key.confirm ? `data-pw-confirm="${escape(pending)}"` : ""} ${attrs(key.command)} ${disabled ? "disabled" : ""}>${key.confirm && tapPending(pending) ? "Confirmar" : key.label}</button>`;
  }).join("")}</div>`;
  const columns = widget.w >= 6 ? 3 : widget.w >= 3 ? 2 : 1;

  const keys = callKeys(widget, calls);
  if (keys) {
    if (type === "meeting-controls") {
      const names: Readonly<Record<string, string>> = { teams: "Teams", zoom: "Zoom", meet: "Meet" };
      return card(names[options?.app ?? ""] ?? "Reunião aberta", keys.length ? grid(keys, columns) : message("Escolha os botões nas opções deste cartão."));
    }
    if (type === "discord-controls") return card(calls.discord?.status === "ready" ? calls.discord.channel ?? "" : "Pelo atalho do Discord", grid(keys, columns));
    const plan = [
      options?.mic === "open" ? "Abre o microfone" : options?.mic === "keep" ? "" : "Fecha o microfone",
      Number(options?.volume) > 0 ? `volume em ${Math.min(100, Math.round(Number(options?.volume)))}%` : "",
      options?.pause !== "false" ? "pausa a música" : "", options?.openLink === "true" ? "abre a reunião" : "",
    ].filter(Boolean).join(", ");
    return card(keys[0].on ? "Em uso" : "", `${message(keys[0].on ? "Encerrar devolve o microfone e o volume ao que eram." : plan ? `${plan}.` : "Nada escolhido nas opções.")}${grid(keys, 1)}`);
  }

  if (type === "discord") return renderDiscord();

  const agenda = calls.agenda;
  const events = cardEvents(widget, agenda, now);
  const failed = (agenda?.calendars ?? []).filter((item) => item.status === "error").map((item) => item.name);
  const join = (event: GadgetsAgendaEvent): string => event.link && options?.open === "true"
    ? `<button type="button" class="${chip} tk-ev-join" aria-label="Abrir a reunião ${escape(event.title)} no PC" ${attrs({ kind: "call", widgetId: id, action: "open_event", target: event.id, on: false })}>Entrar</button>` : "";
  const hours = (event: GadgetsAgendaEvent): string => event.allDay ? "Dia inteiro"
    : event.end > event.start && event.endDay === event.day ? `${event.time} – ${event.endTime}` : event.time;
  const empty = !agenda?.calendars?.length ? "Ligue um calendário nas opções deste cartão, no Painel do PC."
    : agenda.calendars.every((item) => item.status === "loading") ? "Lendo os calendários."
      : failed.length ? `Não foi possível ler: ${failed.join(", ")}.` : type === "agenda" ? "Nada marcado para os próximos dias." : "Nada marcado.";
  if (!events.length) return card("", message(empty));
  const note = failed.length ? `Sem ler: ${failed.join(", ")}` : "";

  if (type === "nextup" || widget.h <= 1) {
    const event = nextEvent(events) as GadgetsAgendaEvent;
    const running = !event.allDay && event.start <= now;
    const place = options?.location === "false" ? "" : event.location;
    const when = event.day > dayKey(nowMs) ? `${dayLabel(event.day, nowMs)}, ${hours(event)}` : hours(event);
    const total = event.end - event.start;
    const bar = running && total > 0 && widget.h > 1 ? `<div class="tk-status-bar"><i style="width:${Math.min(100, Math.round((now - event.start) * 100 / total))}%;background:${BLUE};"></i></div>` : "";
    return card(note || eventCountdown(event, now),
      `<strong class="tk-ev-title">${escape(event.title)}</strong><span class="tk-ev-when">${message([when, place].filter(Boolean).join(" · "))}${join(event)}</span>${bar}`);
  }

  let day = "";
  const rows = events.map((event) => {
    const label = dayLabel(event.day, nowMs);
    const head = label === day ? "" : `<b class="tk-ev-day">${escape(label)}</b>`;
    day = label;
    const running = !event.allDay && event.start <= now;
    const meta = [hours(event), running ? eventCountdown(event, now) : "", options?.location === "false" ? "" : event.location, (agenda?.calendars?.length ?? 0) > 1 ? event.calendar : ""].filter(Boolean).join(" · ");
    return `${head}<div class="tk-ev${running ? " is-now" : ""}"><span>${escape(event.title)}<small>${escape(meta)}</small></span>${join(event)}</div>`;
  });
  return card(note || (events.length === 1 ? "1 evento" : `${events.length} eventos`), `<div class="tk-aud-list">${rows.join("")}</div>`);

  /** Canal atual, pessoas, controles, canais disponíveis e notificações. */
  function renderDiscord(): string {
    const discord = calls.discord;
    if (discord?.status !== "ready") return card("", message(discordHelp(discord)));
    const control = options?.control === "true";
    const inVoice = Boolean(discord.channelId);
    const parts: string[] = [];
    if (inVoice) {
      parts.push(`<strong class="tk-ev-title">${escape(discord.channel ?? "")}</strong>`);
      if (discord.members?.length) {
        parts.push(`<div class="tk-dc-people">${discord.members.map((person) =>
          `<span class="${person.muted ? "is-muted" : ""}">${escape(person.name)}${person.deafened ? "<small>sem áudio</small>" : person.muted ? "<small>mudo</small>" : ""}</span>`).join("")}</div>`);
      }
    } else {
      parts.push(message(discordHelp(discord)));
    }
    const keys: CallKey[] = [...discordKeys(id, discord), ...(inVoice ? [{ label: "Sair", on: false, command: { kind: "call", widgetId: id, action: "discord_leave", target: "", on: false } satisfies GadgetsDeckCommand }] : [])];
    const channels = options?.channels === "false" ? [] : (discord.channels ?? []).filter((item) => item.id !== discord.channelId);
    if (channels.length) {
      parts.push(`<div class="tk-dc-rooms">${channels.map((item) =>
        `<button type="button" class="${chip}" title="${escape(item.server)}" aria-label="Entrar em ${escape(item.name)}, ${escape(item.server)}" ${attrs({ kind: "call", widgetId: id, action: "discord_join", target: item.id, on: false })} ${control ? "" : "disabled"}>${escape(item.name)}</button>`).join("")}</div>`);
    }
    if (options?.notifications !== "false" && discord.notices?.length) {
      parts.push(`<div class="tk-news">${discord.notices.map((item) => {
        const age = formatRelativeAgePt(item.epoch, now, "há ").replace("há agora", "agora");
        return `<div><span>${escape(item.text || item.title)}</span><small>${escape([item.text ? item.title : "", age].filter(Boolean).join(" · "))}</small></div>`;
      }).join("")}</div>`);
    }
    return card(discord.server ?? "", `<div class="tk-aud-list">${parts.join("")}</div><div class="tk-dc-keys">${grid(keys, keys.length, !control)}</div>`);
  }
}
