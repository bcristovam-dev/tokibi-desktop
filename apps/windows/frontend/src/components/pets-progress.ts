import { PET_LEVELS } from "./pets-catalog";

/** Nível máximo do pet (Diaba Vermelha). */
export const MAX_LEVEL = 40;

/** Retorna o XP total de um nível na curva usada pelo Deck e pelos saves da placa.
 * @param level Nível a partir de 1. O ovo começa com zero XP.
 */
export function deckPetXpForLevel(level: number): number {
  return Math.ceil(50_000 * Math.pow(1.14, level - 1));
}

/** XP necessário para sair do nível indicado e chegar ao seguinte.
 * Valores provisórios (100 no ovo, +25 por nível) até o Bryan definir a curva e a fonte real de XP.
 * @param level Nível atual, de 0 (ovo) a `MAX_LEVEL - 1`.
 */
export function xpToNext(level: number): number {
  return 100 + 25 * level;
}

/** Índice, em `PET_LEVELS`, da forma que o nível usa; -1 enquanto o pet ainda é ovo (nível 0).
 * @param level Nível do pet.
 */
export function formIndexForLevel(level: number): number {
  let index = -1;
  // Fica com a última forma cujo nível mínimo já foi alcançado.
  PET_LEVELS.forEach((entry, position) => {
    if (level >= entry.level) index = position;
  });
  return index;
}

/** Próximo nível em que o pet troca de forma (10, 20, 30 ou 40), ou `null` se não há mais evolução.
 * O nível 1 não conta: é o nascimento, não uma evolução.
 * @param level Nível atual.
 */
export function nextEvolutionLevel(level: number): number | null {
  const next = PET_LEVELS.find((entry) => entry.level > level && entry.level > 1);
  return next ? next.level : null;
}

/** Resultado de somar XP: novo nível e XP, e as formas antes e depois. */
export interface ProgressResult {
  level: number;
  /** XP acumulado dentro do nível novo. */
  xp: number;
  /** Forma (índice em `PET_LEVELS`, -1 para ovo) antes de somar. */
  fromForm: number;
  /** Forma (índice em `PET_LEVELS`, -1 para ovo) depois de somar. */
  toForm: number;
}

/** Soma XP, subindo quantos níveis couberem; no nível máximo o excesso é descartado.
 * @param level Nível atual (0 a `MAX_LEVEL`).
 * @param xp XP acumulado no nível atual.
 * @param amount XP a somar (negativos e não finitos contam como 0).
 */
export function addXp(level: number, xp: number, amount: number): ProgressResult {
  const fromForm = formIndexForLevel(level);
  let nextLevel = Math.min(MAX_LEVEL, Math.max(0, Math.floor(level)));
  let nextXp = Math.max(0, xp);
  let left = Number.isFinite(amount) ? Math.max(0, Math.floor(amount)) : 0;
  // Gasta o XP nível a nível; termina quando o XP acaba ou o nível máximo é alcançado.
  while (left > 0 && nextLevel < MAX_LEVEL) {
    const need = xpToNext(nextLevel) - nextXp;
    if (left >= need) {
      left -= need;
      nextLevel += 1;
      nextXp = 0;
    } else {
      nextXp += left;
      left = 0;
    }
  }
  if (nextLevel >= MAX_LEVEL) nextXp = 0;
  return { level: nextLevel, xp: nextXp, fromForm, toForm: formIndexForLevel(nextLevel) };
}
