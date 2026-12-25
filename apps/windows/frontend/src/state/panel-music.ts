import type { GadgetsDeckCommand, GadgetsMusicState, GadgetsPlexPlayer, GadgetsPlexPlaylist, GadgetsTrack } from "./gadgets-hub.js";
import { optionLines } from "./panel-devices.js";

/** Cartão salvo ou camada do Smart Stack. */
interface MusicWidget {
  id: string;
  type: string;
  w: number;
  options?: Record<string, string>;
}

/** Escuta do som do PC neste celular. */
export interface PanelListen {
  widgetId: string;
  playing: boolean;
}

const HEADS: Readonly<Record<string, readonly [string, string]>> = {
  radio: ["Rádio", "#e2bd83"], "media-queue": ["Fila do Spotify", "#40d67e"], "media-favorites": ["Favoritos do Spotify", "#40d67e"],
  "plex-queue": ["Fila do Plex", "#f4a83e"], "plex-playlists": ["Playlists do Plex", "#f4a83e"], "pc-listen": ["Ouvir o PC", "#58a6ff"],
};

const controlOn = (options: Record<string, string> | undefined): boolean => options?.control === "true";

/** Estações válidas do cartão, com a posição de cada uma na lista salva. Segue `radio_station` no Core. */
export function radioStations(options: Record<string, string> | undefined): Array<{ at: number; name: string }> {
  return optionLines(options?.stations).slice(0, 24).flatMap((line, at) => {
    const cut = line.indexOf("|");
    const [name, url] = [line.slice(0, cut).trim(), line.slice(cut + 1).trim()];
    return cut > 0 && name && url.length <= 500 && /^https?:\/\/[^\s/?#@"<>\\]+(?:[/?#][^\s"<>\\]*)?$/.test(url) ? [{ at, name }] : [];
  });
}

/** Player do Plex seguido pelo cartão, igual a `card_player` no Core. */
export function cardPlayer(options: Record<string, string> | undefined, players: readonly GadgetsPlexPlayer[]): GadgetsPlexPlayer | undefined {
  const wanted = (options?.player ?? "").trim().toLowerCase();
  const known = players.filter((player) => player.name.toLowerCase().includes(wanted));
  return known.find((player) => player.playing) ?? known[0];
}

/** Playlists do cartão: as marcadas, ou todas quando nenhuma está marcada. */
export function cardPlaylists(options: Record<string, string> | undefined, all: readonly GadgetsPlexPlaylist[]): GadgetsPlexPlaylist[] {
  const chosen = optionLines(options?.ids).map((item) => item.split("|")[0].trim());
  return all.filter((item) => !chosen.length || chosen.includes(item.id));
}

/** O que falta para o cartão funcionar, em poucas palavras. Igual a `music_note` no Core. */
export function musicNote(type: string, music: Partial<GadgetsMusicState> | undefined): string {
  if (type === "radio") return "Escolha as estações nas opções";
  if (type === "pc-listen") return "Use este cartão no celular";
  const spotify = type.startsWith("media-");
  const notes: Readonly<Record<string, string>> = spotify
    ? { off: "Conecte no Painel", auth: "Conecte o Spotify de novo", premium: "Precisa do Spotify Premium", error: "Spotify sem resposta", ready: "Nada tocando no Spotify" }
    : { off: "Conecte no Painel", auth: "Conecte o Plex de novo", error: "Plex sem resposta", ready: type === "plex-playlists" ? "Nenhuma playlist" : "Nada tocando no Plex" };
  return notes[(spotify ? music?.spotify?.status : music?.plex?.status) ?? ""] ?? "Carregando";
}

/** Linha de uma faixa: título e artista. */
export const trackText = (track: GadgetsTrack): string => (track.artist ? `${track.title} · ${track.artist}` : track.title);

/** Faixa atual e as próximas, na ordem em que o cartão mostra. */
export function cardTracks(widget: Pick<MusicWidget, "type" | "options">, music: Partial<GadgetsMusicState> | undefined): GadgetsTrack[] {
  if (widget.type === "media-queue") return [...(music?.spotify?.current ? [music.spotify.current] : []), ...(music?.spotify?.queue ?? [])];
  const player = cardPlayer(widget.options, music?.plex?.players ?? []);
  return player?.tracks.slice(player.position) ?? [];
}

/** Teclas do cartão na placa, ou `null` quando ele só mostra leituras. */
export function musicBoardKeys(widget: Pick<MusicWidget, "id" | "type" | "options">, music: Partial<GadgetsMusicState> | undefined): Array<{ label: string; on: boolean }> | null {
  if (widget.type === "radio") {
    return radioStations(widget.options).map(({ at, name }) => ({ label: name, on: music?.radio?.station === `${widget.id}:${at}` && ["loading", "playing"].includes(music.radio.status) }));
  }
  if (!controlOn(widget.options)) return null;
  if (widget.type === "plex-playlists") return cardPlaylists(widget.options, music?.plex?.playlists ?? []).map((item) => ({ label: item.title, on: false }));
  if (widget.type !== "media-favorites") return null;
  const saved = music?.spotify?.current ? music.spotify.saved : null;
  return saved == null ? [] : [{ label: saved ? "Salva" : "Salvar", on: saved }];
}

/** Explica em PT-BR a falha devolvida pelo host para a rádio, o Spotify, o Plex e a escuta do PC. */
export function musicErrorText(code: string): string | null {
  if (code.includes("music_control_not_allowed")) return "Ligue a permissão deste cartão nas opções e salve.";
  if (code.includes("music_card_missing") || code.includes("music_action_unknown") || code.includes("music_item_missing")) return "Salve a página antes de usar este cartão.";
  if (code.includes("radio_failed")) return "O Windows não abriu essa estação. Confira o endereço.";
  if (code.includes("spotify_client_invalid")) return "O Client ID tem 32 letras e números. Copie do portal do Spotify.";
  if (code.includes("spotify_connect_failed")) return "Não foi possível começar a conexão com o Spotify.";
  if (code.includes("spotify_track_missing")) return "A fila mudou. Toque na faixa de novo.";
  if (code.includes("spotify_no_device")) return "Abra o Spotify em algum aparelho e toque uma música.";
  if (code.includes("spotify_refused")) return "O Spotify recusou o comando. Controlar a fila exige o Spotify Premium.";
  if (code.includes("spotify_busy")) return "O Spotify pediu para esperar. Tente de novo em instantes.";
  if (code.includes("spotify_auth")) return "Conecte o Spotify de novo nas opções do cartão.";
  if (code.includes("spotify_failed")) return "O Spotify não respondeu.";
  if (code.includes("plex_connect_failed")) return "O Plex não respondeu. Tente de novo.";
  if (code.includes("plex_no_player")) return "Nenhum player do Plex aceita comandos agora. Abra o Plexamp ou o Plex com a opção de anunciar como player.";
  if (code.includes("plex_player_closed")) return "Esse player só mostra o que toca. Ele não aceita comandos do servidor.";
  if (code.includes("plex_item_missing")) return "A fila mudou. Toque no item de novo.";
  if (code.includes("plex_auth")) return "Conecte o Plex de novo nas opções do cartão.";
  if (code.includes("plex_failed")) return "O Plex não concluiu o comando.";
  if (code.includes("account_page_invalid")) return "O Windows não abriu a página da conta.";
  if (code.includes("listen_busy")) return "Dois aparelhos já estão ouvindo este PC.";
  if (code.includes("listen_unsupported")) return "Atualize o Tokibi no PC para ouvir por aqui.";
  if (code.includes("listen_")) return "O PC não enviou o som.";
  return null;
}

/** Monta os cartões Rádio, Spotify, Plex e Ouvir o áudio do PC.
 * @param widget Cartão ou camada (entrada).
 * @param music Estado informado pelo PC (entrada).
 * @param ns Prefixo das classes da interface (entrada).
 * @param escape Escapa texto para HTML e atributos (entrada).
 * @param listen Escuta em andamento neste celular (entrada).
 * @returns HTML do cartão, ou `null` quando o tipo não pertence a este módulo.
 */
export function renderPanelMusic(
  widget: MusicWidget,
  music: Partial<GadgetsMusicState> | undefined,
  ns: "tm" | "gh-lp",
  escape: (value: string) => string,
  listen: PanelListen | null = null,
): string | null {
  if (!Object.hasOwn(HEADS, widget.type)) return null;
  const { id, options, type } = widget;
  const [defaultTitle, color] = HEADS[type];
  const button = ns === "tm" ? "tm-deck-btn" : "gh-lp-deck-btn";
  const chip = ns === "tm" ? "tm-chip" : "gh-cat-chip";
  const control = controlOn(options);
  const message = (text: string): string => `<span class="${ns}-stat-sub">${escape(text)}</span>`;
  const card = (note: string, body: string): string => `<div class="tk-tele tk-aud">
    <div class="tk-tele-head"><span class="${ns}-stat-lbl" style="color:${color};">${escape(options?.title?.trim() || defaultTitle)}</span>
      ${note ? `<span class="tk-tele-note">${escape(note)}</span>` : ""}</div>${body}</div>`;
  const deck = (action: string, target = "", value = 0): string => {
    const command: GadgetsDeckCommand = { kind: "music", widgetId: id, action, target, value };
    return `data-pw-deck="${escape(JSON.stringify(command))}"`;
  };

  if (type === "radio") {
    const stations = radioStations(options);
    if (!stations.length) return card("", message("Escolha as estações nas opções deste cartão, no Painel do PC."));
    const radio = music?.radio;
    const mine = radio?.station?.startsWith(`${id}:`) ?? false;
    const note = !mine ? "" : ({ loading: "Conectando", playing: "Tocando no PC", error: "Sem resposta da estação" } as Record<string, string>)[radio?.status ?? ""] ?? "";
    const list = options?.view === "list";
    const columns = list ? 1 : Math.min(stations.length, widget.w >= 9 ? 4 : widget.w >= 6 ? 3 : 2);
    const keys = stations.map(({ at, name }) => {
      const on = mine && radio?.station === `${id}:${at}` && radio.status !== "error";
      return `<button type="button" class="${button}" aria-pressed="${on}" title="${escape(name)}" ${on ? deck("radio_stop") : deck("radio_play", String(at))}>${on ? "■ " : ""}${escape(name)}</button>`;
    });
    return card(note, `<div class="tk-keys${list ? " is-list" : ""}" style="--tk-cols:${columns};">${keys.join("")}</div>
      <div class="tk-aud-row tk-radio-vol"><span class="tk-aud-name">Volume</span><input type="range" class="${ns}-vol-range" min="0" max="100" value="${radio?.volume ?? 70}" aria-label="Volume da rádio" ${deck("radio_volume", "", radio?.volume ?? 70)} /><span class="tk-tele-note">${radio?.volume ?? 70}%</span></div>`);
  }

  if (type === "pc-listen") {
    const count = music?.listeners ?? 0;
    const note = count ? `${count} ${count === 1 ? "aparelho ouvindo" : "aparelhos ouvindo"}` : "";
    if (!control) return card(note, message("Ligue a permissão deste cartão nas opções e salve a página."));
    if (ns !== "tm") return card(note, message(count ? "O som deste PC está indo para o celular." : "Abra este cartão no celular para ouvir o som deste PC."));
    const mine = listen?.widgetId === id;
    const label = !mine ? "Ouvir o PC" : listen.playing ? "Parar" : "Conectando";
    return card(note, `<button type="button" class="${button} tk-listen" data-pw-listen="${escape(id)}" aria-pressed="${mine}">${label}</button>
      ${message(mine && listen.playing ? "Tocando neste aparelho. O som para ao sair do Tokibi." : "Toca neste aparelho tudo o que sai pela caixa de som do PC.")}`);
  }

  const status = (type.startsWith("media-") ? music?.spotify?.status : music?.plex?.status) ?? "";
  if (status !== "ready") {
    const help: Readonly<Record<string, string>> = type.startsWith("media-")
      ? { off: "Conecte o Spotify nas opções deste cartão, no Painel do PC.", auth: "A autorização do Spotify venceu. Conecte de novo nas opções deste cartão.", premium: "O Spotify só mostra a fila para contas Premium.", error: "O Spotify não respondeu. A próxima tentativa é em um minuto.", loading: "Lendo o Spotify." }
      : { off: "Conecte o Plex nas opções deste cartão, no Painel do PC.", auth: "O Plex recusou a conexão. Conecte de novo nas opções deste cartão.", error: "O servidor Plex não respondeu. A próxima tentativa é em instantes.", loading: "Lendo o Plex." };
    return card("", message(help[status] ?? "Salve a página para começar a leitura."));
  }

  if (type === "media-favorites") {
    const track = music?.spotify?.current;
    if (!track) return card("", message("Toque uma música no Spotify para salvá-la aqui."));
    const saved = music?.spotify?.saved;
    const body = `<strong class="tk-ev-title">${escape(track.title)}</strong><span class="tk-tele-note">${escape(track.artist)}</span>`;
    if (!control) return card(saved ? "Salva" : "", `${body}${message("Ligue a permissão deste cartão para salvar músicas.")}`);
    return card("", `${body}<div class="tk-dc-keys"><button type="button" class="${button}" aria-pressed="${saved === true}" ${saved == null ? "disabled" : deck(saved ? "spotify_unsave" : "spotify_save", track.id)}>${saved == null ? "Consultando" : saved ? "♥ Remover das minhas músicas" : "♡ Salvar nas minhas músicas"}</button></div>`);
  }

  if (type === "plex-playlists") {
    const lists = cardPlaylists(options, music?.plex?.playlists ?? []);
    if (!lists.length) return card(music?.plex?.server ?? "", message("Nenhuma playlist nesse servidor."));
    const player = cardPlayer(options, (music?.plex?.players ?? []).filter((item) => item.remote));
    const rows = lists.map((item) => `<div class="tk-status-row"><i></i><span>${escape(item.title)}<small>${item.items} ${item.kind === "video" ? "vídeos" : "músicas"}</small></span>
      <span class="tk-svc-acts">${control && player ? `<button type="button" class="${chip}" aria-label="Tocar ${escape(item.title)}" ${deck("plex_playlist", item.id)}>Tocar</button>` : ""}</span></div>`);
    return card(player ? `Em ${player.name}` : "Nenhum player aberto", `<div class="tk-aud-list">${rows.join("")}</div>`);
  }

  const tracks = cardTracks(widget, music);
  if (!tracks.length) return card("", message(type === "media-queue" ? "Nada tocando no Spotify." : "Nada tocando no Plex."));
  const player = type === "plex-queue" ? cardPlayer(options, music?.plex?.players ?? []) : undefined;
  const playable = control && (type === "media-queue" || Boolean(player?.remote));
  const rows = tracks.map((track, at) => {
    const text = `<span>${escape(track.title)}<small>${escape(track.artist)}</small></span>`;
    if (!at || !playable || !track.id) return `<div class="tk-track${at ? "" : " is-now"}">${text}</div>`;
    return `<button type="button" class="tk-track" aria-label="Tocar ${escape(track.title)}" ${deck(type === "media-queue" ? "spotify_play" : "plex_play", track.id)}>${text}</button>`;
  });
  const alone = type === "plex-queue" && player && !player.remote ? message("Este player não informa a fila.") : "";
  return card(player?.name ?? "", `<div class="tk-aud-list tk-tracks">${rows.join("")}</div>${alone}`);
}
