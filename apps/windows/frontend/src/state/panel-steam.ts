import type { GadgetsSteamEvent, GadgetsSteamFriend, GadgetsSteamFriends } from "./gadgets-hub.js";
import { formatRelativeAgePt } from "./ai-quotas.js";
import { cardImageUrl } from "./panel-images.js";

/** Cartão salvo ou camada do Smart Stack. */
interface SteamWidget {
  type: string;
  w: number;
  options?: Record<string, string>;
}

const HEADS: Readonly<Record<string, string>> = { steam: "Amigos da Steam", "steam-activity": "Atividade da Steam" };
const COLOR = "#60a5fa";
const RANK: Readonly<Record<string, number>> = { ingame: 0, online: 1, busy: 2, away: 2, offline: 3 };
const DOTS: Readonly<Record<string, string>> = { ingame: "#40d67e", online: "#60a5fa", busy: "#ef6a6a", away: "#f4a83e" };

/** Amigos mostrados pelo cartão, na ordem escolhida. Igual a `card_friends` no Core. */
export function cardFriends(options: Record<string, string> | undefined, friends: readonly GadgetsSteamFriend[]): GadgetsSteamFriend[] {
  const rank = (friend: GadgetsSteamFriend): number => {
    const value = RANK[friend.state] ?? 3;
    return options?.sort === "name" ? 0 : options?.sort === "status" ? Math.max(1, value) : value;
  };
  return friends.filter((friend) => options?.offline === "true" || friend.state !== "offline")
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, "pt-BR"));
}

/** Situação do amigo em português. */
export function friendText(friend: GadgetsSteamFriend): string {
  if (friend.state === "ingame") return friend.game;
  return ({ busy: "Ocupado", away: "Ausente", offline: "Offline" } as Record<string, string>)[friend.state] ?? "Online";
}

/** Eventos mostrados pelo cartão, do mais novo ao mais antigo. */
export function cardSteamEvents(options: Record<string, string> | undefined, events: readonly GadgetsSteamEvent[]): GadgetsSteamEvent[] {
  const wanted = options?.events;
  return events.filter((event) => {
    const game = event.kind === "start" || event.kind === "stop";
    return wanted === "games" ? game : wanted === "presence" ? !game : true;
  });
}

/** O que aconteceu, sem o nome do amigo. */
export function steamEventText(event: GadgetsSteamEvent): string {
  if (event.kind === "start") return `joga ${event.game}`;
  if (event.kind === "stop") return `saiu de ${event.game}`;
  return event.kind === "online" ? "ficou online" : "ficou offline";
}

/** O que o cartão mostra quando não há linhas. Igual a `steam_note` no Core. */
export function steamNote(type: string, steam: Partial<GadgetsSteamFriends> | undefined): string {
  const notes: Readonly<Record<string, string>> = {
    off: "Conecte no Painel", auth: "Chave da Steam recusada", private: "Lista de amigos privada", error: "Steam sem resposta",
    ready: type === "steam-activity" ? "Nada novo ainda" : "Nenhum amigo online",
  };
  return notes[steam?.status ?? ""] ?? "Carregando";
}

/** Explica em PT-BR a falha ao conectar a Steam. */
export function steamErrorText(code: string): string | null {
  if (code.includes("steam_key_invalid")) return "A chave da Steam tem 32 letras e números.";
  if (code.includes("steam_key_refused")) return "A Steam recusou essa chave.";
  if (code.includes("steam_profile_invalid")) return "Não encontrei esse perfil. Use o endereço dele ou o SteamID.";
  if (code.includes("steam_account_missing")) return "Abra a Steam neste PC e entre na sua conta, ou escreva o endereço do seu perfil.";
  if (code.includes("steam_failed")) return "A Steam não respondeu. Tente de novo.";
  return null;
}

/** Monta os cartões Amigos e Atividade de amigos da Steam.
 * @param widget Cartão ou camada (entrada).
 * @param steam Estado informado pelo PC (entrada).
 * @param ns Prefixo das classes da interface (entrada).
 * @param escape Escapa texto para HTML e atributos (entrada).
 * @param nowMs Horário atual, usado nas idades (entrada).
 * @returns HTML do cartão, ou `null` quando o tipo não pertence a este módulo.
 */
export function renderPanelSteam(
  widget: SteamWidget,
  steam: Partial<GadgetsSteamFriends> | undefined,
  ns: "tm" | "gh-lp",
  escape: (value: string) => string,
  nowMs: number = Date.now(),
): string | null {
  if (!Object.hasOwn(HEADS, widget.type)) return null;
  const { options, type } = widget;
  const message = (text: string): string => `<span class="${ns}-stat-sub">${escape(text)}</span>`;
  const card = (note: string, body: string): string => `<div class="tk-tele tk-aud">
    <div class="tk-tele-head"><span class="${ns}-stat-lbl" style="color:${COLOR};">${escape(options?.title?.trim() || HEADS[type])}</span>
      ${note ? `<span class="tk-tele-note">${escape(note)}</span>` : ""}</div>${body}</div>`;
  const ago = (epoch: number): string => formatRelativeAgePt(epoch, Math.round(nowMs / 1000), "há ").replace("há agora", "agora");

  if (steam?.status !== "ready") {
    const help: Readonly<Record<string, string>> = {
      off: "Conecte a Steam nas opções deste cartão, no Painel do PC.",
      auth: "A Steam recusou a chave. Conecte de novo nas opções deste cartão.",
      private: "Sua lista de amigos está privada. Na Steam, abra Editar perfil, Privacidade, e deixe a lista pública.",
      error: "A Steam não respondeu. A próxima tentativa é em dois minutos.",
      loading: "Lendo a Steam.",
    };
    return card("", message(help[steam?.status ?? ""] ?? "Salve a página para começar a leitura."));
  }
  const columns = `style="--tk-cols:${widget.w >= 9 ? 3 : widget.w >= 6 ? 2 : 1};"`;

  if (type === "steam-activity") {
    const events = cardSteamEvents(options, steam.events ?? []);
    if (!events.length) return card("", message("Nada novo desde que o Tokibi abriu."));
    const colors: Readonly<Record<string, string>> = { start: DOTS.ingame, online: DOTS.online };
    const rows = events.map((event) => `<div class="tk-friend"><i style="background:${colors[event.kind] ?? "#5b6470"};"></i>
      <span><strong>${escape(event.name)}</strong><small>${escape(steamEventText(event))}</small></span>
      ${options?.showTimestamps === "false" ? "" : `<span class="tk-tele-note">${escape(ago(event.epoch))}</span>`}</div>`);
    return card("", `<div class="tk-aud-list tk-friends" ${columns}>${rows.join("")}</div>`);
  }

  const { online = 0, ingame = 0 } = steam;
  const note = options?.showStatusChip === "false" ? "" : `${online} online${ingame && widget.w >= 5 ? ` · ${ingame} em jogo` : ""}`;
  const friends = cardFriends(options, steam.friends ?? []);
  if (!friends.length) return card(note, message("Nenhum amigo online agora."));
  const rows = friends.map((friend) => {
    const url = friend.avatar ? cardImageUrl({ source: `steam:${friend.id}`, id: friend.avatar, status: "ready" }) : "";
    const portrait = url ? `<img src="${escape(url)}" alt="" draggable="false" />` : `<b aria-hidden="true">${escape([...friend.name][0]?.toUpperCase() ?? "?")}</b>`;
    const seen = friend.state === "offline" && friend.lastSeenEpoch > 0 ? ` · ${ago(friend.lastSeenEpoch)}` : "";
    return `<div class="tk-friend is-${escape(friend.state)}" style="--tk-dot:${DOTS[friend.state] ?? "#5b6470"};"><span class="tk-portrait">${portrait}</span>
      <span><strong>${escape(friend.name)}</strong><small>${escape(friendText(friend) + seen)}</small></span></div>`;
  });
  return card(note, `<div class="tk-aud-list tk-friends" ${columns}>${rows.join("")}</div>`);
}
