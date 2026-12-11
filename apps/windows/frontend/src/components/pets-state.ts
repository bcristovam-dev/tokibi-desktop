import { PET_CLIPS } from "./pets-catalog";
import { MAX_LEVEL, addXp, xpToNext } from "./pets-progress";

/** Chave do armazenamento local com o estado do pet. */
export const PETS_STORAGE_KEY = "tokibi-desktop.pets.v2";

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
  /** Animação escolhida para a forma nascida. */
  clip: string;
  /** Pet virado para a direita. */
  flip: boolean;
}

const DEFAULT_STATE: PetsState = { level: 0, xp: 0, seenLevel: 0, clip: "parado", flip: false };

/** Confere se o valor é um nível inteiro válido.
 * @param value Valor lido do armazenamento.
 */
function isLevel(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= MAX_LEVEL;
}

/** Lê o estado salvo e descarta qualquer campo inválido.
 * @returns Estado válido; o padrão (ovo, XP 0) quando não há nada salvo ou o conteúdo está corrompido.
 */
export function readPetsState(): PetsState {
  try {
    const raw = window.localStorage.getItem(PETS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_STATE };
    const data = JSON.parse(raw) as Partial<PetsState>;
    const level = isLevel(data.level) ? data.level : 0;
    const limit = level >= MAX_LEVEL ? 0 : xpToNext(level) - 1;
    const xp = typeof data.xp === "number" && Number.isFinite(data.xp) ? Math.min(limit, Math.max(0, Math.floor(data.xp))) : 0;
    const seenLevel = isLevel(data.seenLevel) ? data.seenLevel : level;
    const clip = PET_CLIPS.some((item) => item.id === data.clip) ? (data.clip as string) : "parado";
    return { level, xp, seenLevel, clip, flip: data.flip === true };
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
