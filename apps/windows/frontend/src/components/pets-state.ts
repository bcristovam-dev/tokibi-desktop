import { PET_CLIPS, PET_LEVELS } from "./pets-catalog";
import { MAX_LEVEL, addXp, deckPetXpForLevel, formIndexForLevel, xpToNext } from "./pets-progress";

/** Chave do armazenamento local com o estado do pet. */
export const PETS_STORAGE_KEY = "tokibi-desktop.pets.v2";
export const DECK_PET_STORAGE_KEY = "tokibi.deck.pet";

/** Evento disparado em `window` sempre que o XP ou o nível do pet muda por `awardPetXp`. */
export const PETS_XP_EVENT = "tokibi-pets-xp";

/** Estado do pet salvo no armazenamento local (somente valores simples validados ao ler). */
export interface PetsState {
  /** Nível do pet: 0 é o ovo, 1 a 40 são as formas nascidas. */
  level: number;
  /** XP acumulado dentro do nível atual. */
  xp: number;
  /** Último nível já mostrado na aba Pets; se a forma de `level` for outra, a cena toca na próxima vez que a aba abrir. */
  seenLevel: number;
  /** Nível de referência da forma escolhida, ou `null` para acompanhar a evolução atual. */
  appearanceLevel: number | null;
  /** Animação escolhida para a forma nascida. */
  clip: string;
  /** Pet virado para a direita. */
  flip: boolean;
}

const DEFAULT_STATE: PetsState = { level: 0, xp: 0, seenLevel: 0, appearanceLevel: null, clip: "parado", flip: false };

/** Resolve a forma exibida no Painel e na barra, dando prioridade à escolha de aparência.
 * @param state Partida validada com o nível atual e a escolha de aparência.
 */
export function desktopPetFormIndex(state: PetsState): number {
  return formIndexForLevel(state.appearanceLevel ?? state.level);
}

/** Parte do save do Deck lida no Desktop para recuperar o progresso anterior e manter as reações da barra. */
interface DeckPetDisplayState {
  /** XP total na curva do Deck. */
  tokens: number;
  sleep: boolean;
  /** Corações inteiros de zero a quatro. */
  hearts: number;
}

/** Lê somente os campos do Deck que a exibição da barra reaproveita. */
export function readDeckPetDisplayState(): DeckPetDisplayState {
  const fallback = { tokens: 0, sleep: false, hearts: 3 };
  try {
    const data = JSON.parse(window.localStorage.getItem(DECK_PET_STORAGE_KEY) ?? "null") as Record<string, unknown> | null;
    if (data?.v !== 1) return fallback;
    const tokens = typeof data.tokens === "number" && Number.isFinite(data.tokens) ? Math.max(0, data.tokens) : 0;
    const hearts = typeof data.hearts === "number" && Number.isFinite(data.hearts)
      ? Math.max(0, Math.min(4, Math.round(data.hearts))) : fallback.hearts;
    return { tokens, sleep: data.sleep === true, hearts };
  } catch {
    return fallback;
  }
}

/** Converte o progresso anterior da barra para a curva do Desktop, mantendo o nível e a fração até o próximo.
 * @param tokens XP total válido do save do Deck.
 */
function desktopProgressFromDeck(tokens: number): PetsState {
  let level = 0;
  // Avança até o primeiro limiar que o Deck ainda não alcançou ou até o nível máximo do Desktop.
  while (level < MAX_LEVEL && tokens >= deckPetXpForLevel(level + 1)) level += 1;
  if (level === MAX_LEVEL) return { ...DEFAULT_STATE, level, seenLevel: level };
  const start = level === 0 ? 0 : deckPetXpForLevel(level);
  const end = deckPetXpForLevel(level + 1);
  const need = xpToNext(level);
  const xp = Math.min(need - 1, Math.floor((tokens - start) / (end - start) * need));
  return { ...DEFAULT_STATE, level, xp, seenLevel: level };
}

/** Inicializa a partida do Desktop a partir da versão anterior da barra quando há progresso e falta um save próprio. */
export function importLegacyTaskbarProgress(): void {
  try {
    if (window.localStorage.getItem(PETS_STORAGE_KEY) !== null) return;
    const { tokens } = readDeckPetDisplayState();
    if (tokens > 0) writePetsState(desktopProgressFromDeck(tokens));
  } catch {
    // A leitura normal continua disponível quando o navegador voltar a liberar o armazenamento.
  }
}

/** Confere se o valor é um nível inteiro válido.
 * @param value Valor lido do armazenamento.
 */
function isLevel(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= MAX_LEVEL;
}

/** Lê o estado salvo e descarta qualquer campo inválido.
 * @returns Estado válido. Até a primeira gravação do Desktop, usa o progresso anterior da barra quando disponível.
 */
export function readPetsState(): PetsState {
  try {
    const raw = window.localStorage.getItem(PETS_STORAGE_KEY);
    if (raw === null) return desktopProgressFromDeck(readDeckPetDisplayState().tokens);
    const data = JSON.parse(raw) as Partial<PetsState>;
    const level = isLevel(data.level) ? data.level : 0;
    const limit = level >= MAX_LEVEL ? 0 : xpToNext(level) - 1;
    const xp = typeof data.xp === "number" && Number.isFinite(data.xp) ? Math.min(limit, Math.max(0, Math.floor(data.xp))) : 0;
    const seenLevel = isLevel(data.seenLevel) ? data.seenLevel : level;
    const clip = PET_CLIPS.some((item) => item.id === data.clip) ? (data.clip as string) : "parado";
    const appearanceLevel = PET_LEVELS.find((entry) => entry.level === data.appearanceLevel)?.level ?? null;
    return { level, xp, seenLevel, appearanceLevel, clip, flip: data.flip === true };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

/** Grava o estado; falha de armazenamento é ignorada porque o pet continua funcionando sem lembrar.
 * @param state Estado atual do pet.
 */
export function writePetsState(state: PetsState): void {
  try {
    window.localStorage.setItem(PETS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Armazenamento indisponível: o estado vale só nesta sessão.
  }
}

/** Soma XP ao pet, grava e avisa a aba Pets (se estiver montada) pelo evento `PETS_XP_EVENT`.
 * @param amount XP a somar (valores inválidos contam como 0).
 * @returns Estado novo, já gravado.
 */
export function awardPetXp(amount: number): PetsState {
  const state = readPetsState();
  const result = addXp(state.level, state.xp, amount);
  const next: PetsState = { ...state, level: result.level, xp: result.xp };
  writePetsState(next);
  window.dispatchEvent(new CustomEvent(PETS_XP_EVENT));
  return next;
}
