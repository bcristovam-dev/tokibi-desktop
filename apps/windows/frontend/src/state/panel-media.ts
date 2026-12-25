import type { GadgetsDeckCommand, GadgetsLiveSignals, GadgetsMediaSessionInfo } from "./gadgets-hub.js";

/** Sinais de mídia aceitos pelos cartões. O Companion pode receber um host anterior, sem parte dos campos. */
export type PanelMediaSignals = Partial<Pick<GadgetsLiveSignals,
  | "musicPlaying" | "musicTitle" | "musicArtist" | "musicProvider" | "musicPosSec" | "musicDurSec" | "musicCanSeek"
  | "musicCanPlayPause" | "musicCanNext" | "musicCanPrev" | "musicShuffle" | "musicRepeat" | "mediaSessions"
  | "mediaSourcePinned" | "musicSleepRemainingSec" | "lyricsStatus" | "lyricsLines">>;

/** Cartão salvo ou camada do Smart Stack. */
interface MediaWidget {
  id: string;
  type: string;
  w: number;
  h: number;
  options?: Record<string, string>;
}

/** Prefixo das classes da interface que monta o cartão: Companion (`tm`) ou Painel (`gh-lp`). */
type MediaNamespace = "tm" | "gh-lp";

type Escape = (value: string) => string;

/** Comando pronto para envio. `positionSec` acompanha a mudança de posição do player seguido pelo Painel. */
export interface PanelDeckAction {
  command: GadgetsDeckCommand;
  positionSec?: number;
}

/** Player que o cartão mostra e controla. */
export interface PanelMediaPlayer {
  /** ID do player fixado. Ausente quando o cartão segue Fontes de mídia. */
  sourceId?: string;
  title: string;
  artist: string;
  playing: boolean;
  pos: number;
  dur: number;
  canPlayPause: boolean;
  canNext: boolean;
  canPrev: boolean;
  canSeek: boolean;
  canShuffle: boolean;
  canRepeat: boolean;
  shuffle: boolean;
  repeat: string;
}

const MINT = "#2ee0b6";
const BLUE = "#58a6ff";
const VIOLET = "#b280ff";

/** Títulos usados quando a opção `title` está vazia. As chaves são os tipos montados por este módulo. */
const TITLES: Readonly<Record<string, string>> = {
  "media-sources": "Fontes de mídia", "media-remote": "Controle de mídia", "media-seek": "Posição",
  "media-modes": "Aleatório e repetir", "media-sleep": "Timer para dormir", lyrics: "Letras",
};

/** Explicação de cada estado da letra sem versos para mostrar. */
const LYRIC_STATUS: Readonly<Record<string, string>> = {
  idle: "Toque uma música no PC.", loading: "Buscando a letra…", instrumental: "Faixa instrumental.",
  unavailable: "Letra não encontrada para esta faixa.",
};

/** Texto da opção `key`, sem espaços nas pontas. */
const option = (widget: Pick<MediaWidget, "options">, key: string): string => widget.options?.[key]?.trim() ?? "";

/** Mostra `seconds` como `m:ss`, ou `h:mm:ss` a partir de uma hora. */
export function mediaClock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = String(total % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}

/** Resolve a opção `player`, pelo ID ou pelo nome do aplicativo.
 * @param options Opções salvas do cartão (entrada).
 * @param signals Sinais de mídia do host (entrada).
 * @param positionSec Posição já avançada pela tela; ausente usa a do host (entrada).
 * @returns O player, ou `null` quando o fixado não está aberto, para o cartão não controlar outro.
 */
export function panelMediaPlayer(
  options: Record<string, string> | undefined,
  signals: PanelMediaSignals,
  positionSec?: number,
): PanelMediaPlayer | null {
  const sessions = signals.mediaSessions ?? [];
  const wanted = options?.player?.trim() ?? "";
  if (wanted) {
    const found = sessions.find((item) => item.id === wanted || item.appName.toLowerCase() === wanted.toLowerCase());
    return found ? {
      sourceId: found.id, title: found.title, artist: found.artist || found.appName, playing: found.playing,
      pos: found.posSec ?? 0, dur: found.durSec ?? 0, canPlayPause: Boolean(found.canPlayPause), canNext: Boolean(found.canNext),
      canPrev: Boolean(found.canPrev), canSeek: Boolean(found.canSeek), canShuffle: Boolean(found.canShuffle),
      canRepeat: Boolean(found.canRepeat), shuffle: found.shuffle === true, repeat: found.repeat ?? "",
    } : null;
  }
  const playing = Boolean(signals.musicPlaying);
  const selected = sessions.find((item) => item.selected && item.playing === playing);
  return {
    title: signals.musicTitle || "Nada tocando", artist: signals.musicArtist || signals.musicProvider || "", playing,
    pos: positionSec ?? signals.musicPosSec ?? 0, dur: signals.musicDurSec ?? 0,
    canPlayPause: Boolean(signals.musicCanPlayPause), canNext: Boolean(signals.musicCanNext), canPrev: Boolean(signals.musicCanPrev),
    canSeek: Boolean(signals.musicCanSeek), canShuffle: Boolean(selected?.canShuffle), canRepeat: Boolean(selected?.canRepeat),
    shuffle: signals.musicShuffle === true, repeat: signals.musicRepeat ?? "",
  };
}

/** Prazos do timer: o da opção `minutes` primeiro, depois os prontos. */
export function sleepMinutes(options: Record<string, string> | undefined): number[] {
  const saved = Math.floor(Number(options?.minutes?.trim() || 30));
  const chosen = Number.isFinite(saved) ? Math.max(1, Math.min(180, saved)) : 30;
  return [chosen, ...[15, 30, 60].filter((value) => value !== chosen)];
}

/** Índice do verso cantado em `positionSec`, ou -1 antes do primeiro.
 * @param lines Versos em ordem de tempo (entrada).
 * @param positionSec Posição da música em segundos (entrada).
 * @param offsetMs Ajuste do cartão; positivo adianta os versos (entrada).
 */
export function activeLyric(lines: NonNullable<PanelMediaSignals["lyricsLines"]>, positionSec: number, offsetMs = 0): number {
  const now = positionSec * 1000 + offsetMs;
  let active = -1;
  // Avança até o último verso cujo tempo já passou.
  lines.forEach((line, index) => { if (typeof line.timeMs === "number" && line.timeMs <= now) active = index; });
  return active;
}

/** Ajuste de tempo salvo em `offset`, limitado a 10 segundos para cada lado. */
export const lyricOffset = (options: Record<string, string> | undefined): number =>
  Math.max(-10_000, Math.min(10_000, Number(options?.offset?.trim() || 0) || 0));

/** Lê o comando do Control Deck guardado no controle tocado, nos cartões de mídia e de controle do PC.
 * @param target Origem do evento (entrada).
 * @param kind `click` para botões e `change` para a barra de posição (entrada).
 */
export function readPanelDeckAction(target: EventTarget | null, kind: "click" | "change"): PanelDeckAction | null {
  const control = target instanceof Element ? target.closest<HTMLElement>("[data-pw-deck]") : null;
  if (!control || (control instanceof HTMLInputElement) !== (kind === "change")) return null;
  try {
    const command = JSON.parse(control.dataset.pwDeck ?? "") as GadgetsDeckCommand;
    if ((command.kind === "obs" || command.kind === "device" || command.kind === "music") && control instanceof HTMLInputElement) {
      return { command: { ...command, value: Math.max(0, Math.min(100, Math.round(Number(control.value) || 0))) } };
    }
    if (command.kind !== "media_control" || command.action !== "seek") return { command };
    const positionSec = control instanceof HTMLInputElement ? Math.round(Number(control.value) || 0) : command.positionSec ?? 0;
    return { command: { ...command, positionSec }, ...(command.sourceId ? {} : { positionSec }) };
  } catch {
    return null;
  }
}

/** Explica em PT-BR a falha devolvida pelo host para um comando de mídia. */
export function mediaErrorText(code: string): string | null {
  if (code.includes("media_action_rejected")) return "O player não aceitou esse comando.";
  if (code.includes("unknown_media_source_id")) return "Esse player não está mais aberto.";
  if (code.includes("sleep_timer")) return "Não foi possível iniciar o timer.";
  return null;
}

/** Monta um cartão de mídia com os sinais do host.
 * @param widget Cartão ou camada (entrada).
 * @param signals Sinais de mídia; campos ausentes indicam um host anterior (entrada).
 * @param positionSec Posição do player seguido, já avançada pela tela (entrada).
 * @param ns Prefixo das classes da interface (entrada).
 * @param escape Escapa texto para HTML e atributos (entrada).
 * @returns HTML do cartão, ou `null` quando o tipo não pertence a este módulo.
 */
export function renderPanelMedia(
  widget: MediaWidget,
  signals: PanelMediaSignals,
  positionSec: number | undefined,
  ns: MediaNamespace,
  escape: Escape,
): string | null {
  if (!Object.hasOwn(TITLES, widget.type)) return null;
  const button = ns === "tm" ? "tm-deck-btn" : "gh-lp-deck-btn";
  const attrs = (command: GadgetsDeckCommand): string => `data-pw-deck="${escape(JSON.stringify(command))}"`;
  const message = (text: string): string => `<span class="${ns}-stat-sub">${escape(text)}</span>`;
  const card = (note: string, color: string, body: string): string => `<div class="tk-tele tk-aud">
    <div class="tk-tele-head"><span class="${ns}-stat-lbl" style="color:${color};">${escape(option(widget, "title") || TITLES[widget.type])}</span>
      ${note ? `<span class="tk-tele-note">${escape(note)}</span>` : ""}</div>${body}</div>`;

  if (widget.type === "media-sources") {
    const sessions = signals.mediaSessions ?? [];
    const pinned = Boolean(signals.mediaSourcePinned);
    const row = (item: GadgetsMediaSessionInfo): string =>
      `<button type="button" class="${button} tk-media-source" aria-pressed="${item.selected}" ${attrs({ kind: "media_select_source", sourceId: item.id })}>
        <span>${escape(item.appName || item.provider)}</span><small>${escape(item.playing ? item.title || "Tocando" : "Pausado")}</small></button>`;
    return card(pinned ? "Fixado" : "Automático", BLUE, sessions.length
      ? `<div class="tk-aud-list">${sessions.map(row).join("")}</div>
        ${pinned ? `<button type="button" class="${button}" ${attrs({ kind: "media_select_source", sourceId: "auto" })}>Seguir o que estiver tocando</button>` : ""}`
      : message("Nenhum player aberto no PC."));
  }

  if (widget.type === "lyrics") {
    const lines = signals.lyricsLines ?? [];
    const status = signals.lyricsStatus || "idle";
    const title = status === "idle" ? "" : signals.musicTitle ?? "";
    if (option(widget, "lookup") !== "true") return card("", VIOLET, message("Ligue a busca de letras nas opções deste cartão."));
    if (status === "plain" && option(widget, "plain") === "false") return card(title, VIOLET, message("Esta faixa só tem letra sem sincronia."));
    if (!lines.length) return card(title, VIOLET, message(LYRIC_STATUS[status] ?? LYRIC_STATUS.idle));
    if (status === "plain") {
      return card(title, VIOLET, `<div class="${ns}-lyrics-box tk-lyrics">${lines.map((line) => `<div class="${ns}-lyric-line">${escape(line.text)}</div>`).join("")}</div>`);
    }
    const active = activeLyric(lines, positionSec ?? signals.musicPosSec ?? 0, lyricOffset(widget.options));
    const start = Math.max(0, active - 1);
    // O verso anterior dá contexto; os seguintes preenchem a altura do cartão.
    return card(title, VIOLET, `<div class="${ns}-lyrics-box tk-lyrics is-synced">${lines.slice(start, start + 12).map((line, index) =>
      `<div class="${ns}-lyric-line ${start + index === active ? "is-active" : ""}">${escape(line.text)}</div>`).join("")}</div>`);
  }

  const left = signals.musicSleepRemainingSec ?? 0;
  if (widget.type === "media-sleep" && left > 0) {
    // Cancelar não depende do player, que pode já ter sido fechado.
    return card(`Pausa em ${mediaClock(left)}`, VIOLET, `${message(left <= 30 ? "Terminando" : "O volume baixa nos últimos 30 segundos")}
      <button type="button" class="${button}" ${attrs({ kind: "media_sleep_timer", minutes: 0 })}>Cancelar</button>`);
  }
  const player = panelMediaPlayer(widget.options, signals, positionSec);
  if (!player) return card("", BLUE, message(`${option(widget, "player")} não está aberto no PC.`));
  const target = player.sourceId ? { sourceId: player.sourceId } : {};
  const send = (action: string, label: string, enabled: boolean, extra = ""): string =>
    `<button type="button" class="${button}" ${extra} ${enabled ? "" : "disabled"} ${attrs({ kind: "media_control", action, ...target })}>${label}</button>`;
  const track = `<div class="tk-media-track"><strong>${escape(player.title)}</strong><span>${escape(player.artist)}</span></div>`;

  if (widget.type === "media-remote") {
    return card("", MINT, `${track}<div class="tk-media-row">
      ${send("prev", "⏮", player.canPrev, 'aria-label="Faixa anterior"')}
      ${send("playpause", player.playing ? "Pausar" : "Tocar", player.canPlayPause, 'data-pw-main')}
      ${send("next", "⏭", player.canNext, 'aria-label="Próxima faixa"')}</div>`);
  }

  if (widget.type === "media-seek") {
    const pos = Math.min(player.pos, player.dur || player.pos);
    const enabled = player.canSeek && player.dur > 0;
    const jump = (delta: number): string =>
      `<button type="button" class="${button}" ${enabled ? "" : "disabled"} ${attrs({ kind: "media_control", action: "seek", positionSec: Math.max(0, Math.min(player.dur, pos + delta)), ...target })}>${delta < 0 ? "−" : "+"}${Math.abs(delta)} s</button>`;
    return card(player.dur ? `${mediaClock(pos)} / ${mediaClock(player.dur)}` : "--", BLUE, `${track}
      <input type="range" class="${ns}-vol-range tk-media-seek" min="0" max="${Math.max(1, player.dur)}" value="${pos}" ${enabled ? "" : "disabled"} aria-label="Posição da reprodução" aria-valuetext="${mediaClock(pos)}" ${attrs({ kind: "media_control", action: "seek", ...target })} />
      ${enabled || !player.dur ? "" : message("Este player não permite mudar a posição.")}
      <div class="tk-media-row">${jump(-15)}${jump(15)}</div>`);
  }

  if (widget.type === "media-modes") {
    const repeat = player.repeat === "track" ? "Repetir uma" : player.repeat === "list" ? "Repetir todas" : "Repetir";
    return card(player.canShuffle || player.canRepeat ? "" : "Sem suporte neste player", VIOLET, `${track}<div class="tk-media-row">
      ${send("shuffle_toggle", "Aleatório", player.canShuffle, `aria-pressed="${player.shuffle}"`)}
      ${send("repeat_cycle", repeat, player.canRepeat, `aria-pressed="${player.repeat === "track" || player.repeat === "list"}"`)}</div>`);
  }

  const timer = (minutes: number, extra: string): string =>
    `<button type="button" class="${button}" ${extra} ${attrs({ kind: "media_sleep_timer", minutes, ...target })}>${minutes} min</button>`;
  return card("Desligado", VIOLET, `<div class="tk-media-row">${sleepMinutes(widget.options).map((minutes, index) =>
    timer(minutes, index === 0 ? "data-pw-main" : "")).join("")}</div>${message("Baixa o volume, pausa e devolve o volume")}`);
}
