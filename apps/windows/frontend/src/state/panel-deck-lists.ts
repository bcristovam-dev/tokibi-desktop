/**
 * Listas que a pessoa monta nos cartões Perfis de áudio, Cenas de brilho e Mesa de efeitos sonoros.
 * Cada linha guarda `Nome | ajuste`, e o ajuste é o código enviado ao tocar. As regras são as de `deck_lists.rs`.
 */
import { optionList } from "./panel-widgets.js";

/** Item de uma lista: o nome mostrado e o código do comando. */
export interface DeckItem {
  name: string;
  id: string;
}

/** O que um perfil faz com a saída ou com o microfone. Em `keep`, nada muda. */
export interface AudioPart {
  mode: "on" | "mute" | "keep";
  percent: number;
  /** Dispositivo que passa a ser o padrão, pelo nome no Windows. Vazio não troca. */
  device: string;
}

/** Perfil de áudio já lido. */
export interface AudioProfile {
  output: AudioPart;
  mic: AudioPart;
}

/** Efeitos que o Tokibi gera sem arquivo. */
export const SOUND_CUES: ReadonlyArray<readonly [id: string, name: string]> = [
  ["chime", "Sino"], ["bell", "Chamada"], ["success", "Vitória"], ["alert", "Alerta"], ["fanfare", "Fanfarra"], ["click", "Clique"],
];

/** Tamanho máximo do nome de um item. */
export const DECK_NAME_LENGTH = 24;

/** Opção, limite e itens prontos de cada cartão com lista. */
export const DECK_LISTS: Readonly<Record<string, { key: string; max: number; ready: readonly DeckItem[] }>> = {
  "audio-profiles": { key: "profiles", max: 8, ready: [
    { name: "Equilibrado", id: "70|on|80|on" }, { name: "Chamadas", id: "45|on|90|on" },
    { name: "Música", id: "82|on|80|mute" }, { name: "Noturno", id: "25|mute|80|mute" },
  ] },
  "display-profiles": { key: "scenes", max: 8, ready: [
    { name: "Noite", id: "25" }, { name: "Leitura", id: "50" }, { name: "Trabalho", id: "80" }, { name: "Claro", id: "100" },
  ] },
  soundboard: { key: "sounds", max: 16, ready: SOUND_CUES.map(([id, name]) => ({ name, id })) },
};

const level = (text: string): number | null => (/^\d{1,3}$/.test(text) && Number(text) <= 100 ? Number(text) : null);

/** Lê o código de um perfil. @param id Código `volume|situação|volume|situação|saída|microfone`. @returns `null` se não vale. */
export function parseAudioProfile(id: string): AudioProfile | null {
  const parts = id.split("|").map((part) => part.trim());
  if (parts.length < 4 || parts.length > 6) return null;
  const read = (volume: string, mode: string, device = ""): AudioPart | null => {
    const percent = level(volume);
    if (percent === null || mode !== "on" && mode !== "mute" && mode !== "keep" || [...device].length > 64) return null;
    return { mode, percent, device };
  };
  const output = read(parts[0], parts[1], parts[4]);
  const mic = read(parts[2], parts[3], parts[5]);
  return output && mic ? { output, mic } : null;
}

/** Monta o código de um perfil. Sem dispositivos, eles ficam de fora. @param profile Perfil. */
export function audioProfileId({ output, mic }: AudioProfile): string {
  const levels = [output.percent, output.mode, mic.percent, mic.mode].join("|");
  return output.device || mic.device ? `${levels}|${output.device}|${mic.device}` : levels;
}

/** Diz se o código serve para o cartão. @param type Tipo do cartão. @param id Código. */
function validId(type: string, id: string): boolean {
  if (type === "audio-profiles") return parseAudioProfile(id) !== null;
  if (type === "display-profiles") return level(id) !== null;
  return SOUND_CUES.some(([cue]) => cue === id) || /^file:[A-Za-z0-9_-]{1,64}$/.test(id);
}

/**
 * Itens do cartão, na ordem salva. Linhas quebradas ficam de fora e, sem nenhuma válida, valem os prontos.
 * @param type Tipo do cartão.
 * @param options Opções do cartão.
 */
export function deckItems(type: string, options: Record<string, string> | undefined): readonly DeckItem[] {
  const list = DECK_LISTS[type];
  if (!list) return [];
  const own: DeckItem[] = [];
  for (const line of optionList(options?.[list.key])) {
    const cut = line.indexOf("|");
    const name = line.slice(0, Math.max(cut, 0)).trim();
    const id = line.slice(cut + 1).split("|").map((part) => part.trim()).join("|");
    if (cut >= 0 && name && validId(type, id) && own.length < list.max) own.push({ name, id });
  }
  return own.length ? own : list.ready;
}

/** Texto salvo na opção do cartão. Uma lista igual à pronta fica vazia. @param type Tipo do cartão. @param items Itens. */
export function deckListText(type: string, items: readonly DeckItem[]): string {
  const same = JSON.stringify(items.map(({ name, id }) => [name, id])) === JSON.stringify(DECK_LISTS[type]?.ready.map(({ name, id }) => [name, id]));
  return same ? "" : JSON.stringify(items.map(({ name, id }) => `${name} | ${id}`));
}

/** Tira do nome o que quebraria a linha salva e limita o tamanho. @param name Nome digitado. */
export const deckName = (name: string): string =>
  [...name.replace(/[|\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trimStart()].slice(0, DECK_NAME_LENGTH).join("");

/** Brilho igual em todas as telas que aceitam ajuste, ou `null`. @param displays Telas lidas pelo host. */
export function sharedBrightness(displays: ReadonlyArray<{ brightnessPercent: number; supportsControl: boolean }>): number | null {
  const usable = displays.filter((item) => item.supportsControl);
  return usable.length && usable.every((item) => item.brightnessPercent === usable[0].brightnessPercent) ? usable[0].brightnessPercent : null;
}

/** Explica uma falha destas listas. @param code Código do host. */
export function deckListErrorText(code: string): string | null {
  if (code.includes("audio_profile_device_missing")) return "O dispositivo de som deste perfil não está conectado.";
  if (code.includes("sound_missing")) return "O arquivo deste som não foi encontrado. Escolha outro nas opções do cartão.";
  if (code.includes("sound_failed")) return "O Windows não conseguiu tocar este arquivo.";
  if (code.includes("sound_type")) return "Escolha um arquivo de som: MP3, WAV, M4A, AAC, WMA, FLAC, OGG ou OPUS.";
  if (code.includes("unknown_audio_profile_id") || code.includes("unknown_display_scene") || code.includes("unknown_soundboard_cue")) {
    return "Este item mudou. Salve o Painel e tente de novo.";
  }
  return null;
}
