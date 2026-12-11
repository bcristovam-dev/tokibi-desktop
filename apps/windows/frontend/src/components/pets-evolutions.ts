import type { FxId, PetFormId } from "./pets-catalog";

/** Cor aplicada sobre os pixels opacos do pet: branco (pisca), escuro (silhueta) ou sombra azulada (dormindo). */
export type EvoTint = "white" | "dark" | "dim" | null;

/** Quadro do pet numa cena de evolução: folha, linha, quadro, deslocamento vertical (levitar) e tinta. */
export interface EvoSprite {
  form: PetFormId;
  /** Linha na folha demoníaca (39 linhas) ou, para a humana, na folha humana (31 linhas). */
  row: number;
  frame: number;
  /** Deslocamento vertical em pixels inteiros; negativo sobe. */
  dy: number;
  tint: EvoTint;
}

/** Janela de tempo em que um efeito do Bloodmoon toca. */
export interface EvoFxPlay {
  fx: FxId;
  /** Instante (ms) em que o efeito começa. */
  start: number;
  /** Instante (ms) em que o efeito termina; os quadros são esticados nessa janela, a menos que `loop` seja `true`. */
  end: number;
  /** Efeito em laço (círculo e pilar): usa o tempo do pack, 80 ms por quadro. */
  loop: boolean;
  /** Duração (ms) do surgimento em tramado. */
  fadeIn: number;
  /** Duração (ms) do desaparecimento em tramado. */
  fadeOut: number;
}

/** Clarão em tramado: o terço do meio cobre tudo e é quando a folha troca. */
export interface EvoFlash {
  start: number;
  end: number;
}

/** Faíscas de 1 a 2 px desenhadas no código (não vêm do pack). */
export interface EvoSparks {
  start: number;
  end: number;
  count: number;
  /** Linha (y) de onde as faíscas saem. */
  y: number;
}

/** Cena de evolução de um nível para o seguinte. */
export interface EvoScene {
  id: string;
  /** Nome curto da assinatura, exibido na interface. */
  label: string;
  /** Índice, em `PET_LEVELS`, da forma de onde a cena parte. */
  fromForm: number;
  /** Índice, em `PET_LEVELS`, da forma em que a cena termina. */
  toForm: number;
  /** Duração total em ms (cerca de 4 s, aprovada pelo Bryan). */
  duration: number;
  fx: readonly EvoFxPlay[];
  flashes: readonly EvoFlash[];
  sparks?: EvoSparks;
  /** Quadro do pet no instante `t` (ms). */
  sprite(t: number): EvoSprite;
  /** Cobertura (0 a 1) do tramado escuro que escurece a cena no instante `t` (ms). */
  darkness(t: number): number;
}

/** Linhas usadas das folhas demoníacas (índice na folha de 39 linhas). */
const ROW = {
  parada: 0,
  vitoria: 1,
  voar: 2,
  asas: 3,
  queda: 4,
  chicoteParado: 14,
  ataque1: 15,
  ataque2: 16,
  transf1: 35,
  transf2: 36,
} as const;

/** Limites dos atos em ms numa cena de 4 s (A1 0-1,0 s, A2 1,0-2,2 s, A3 2,2-3,2 s, A4 3,2-4,0 s). */
const ACT = { a2: 1000, a3: 2200, a4: 3200, end: 4000 } as const;

/** Instante (ms) em que cada evolução troca a folha; sempre escondido por silhueta, clarão ou efeito. */
const SWAP_AT = { eclipse: 2650, rift: 2350, pillar: 2650 } as const;

/** Limita um valor ao intervalo [0, 1]. */
function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** Índice de quadro de um ciclo curto.
 * @param t Tempo em ms desde o início do ciclo.
 * @param ms Duração de cada quadro.
 * @param count Quantidade de quadros.
 */
function cycle(t: number, ms: number, count: number): number {
  return Math.floor(Math.max(0, t) / ms) % count;
}

/** Tramado escuro: sobe até `peak` no fim do A1, segura e desce no A4.
 * @param peak Cobertura máxima (0 a 1).
 */
function trama(peak: number): (t: number) => number {
  return (t) => {
    const up = clamp01(t / ACT.a2);
    const down = clamp01((t - ACT.a4) / (ACT.end - ACT.a4));
    return peak * Math.min(up, 1 - down);
  };
}

/** Instantes em que a humana alterna o pisca em branco; o intervalo encurta de 320 ms até 80 ms. */
const BLINK_TOGGLES: readonly number[] = (() => {
  const toggles: number[] = [];
  let at: number = ACT.a2;
  let half = 320;
  // Gera os instantes de alternância enquanto o A2 não chega à silhueta (2,0 s); termina ao passar do limite.
  while (at < 2000) {
    toggles.push(at);
    at += half;
    half = Math.max(80, half * 0.8);
  }
  return toggles;
})();

/** Indica se o pisca em branco está aceso no instante `t` (ms). */
function isBlinking(t: number): boolean {
  let count = 0;
  // Conta quantas alternâncias já passaram; número ímpar significa aceso.
  for (const toggle of BLINK_TOGGLES) if (t >= toggle) count += 1;
  return count % 2 === 1;
}

/** Quadros 6 a 10 da transformação (asas abrindo): linha, quadro e duração (ms) de cada um. */
const WINGS_FRAMES: readonly { row: number; frame: number; ms: number }[] = [
  { row: ROW.transf1, frame: 5, ms: 100 },
  { row: ROW.transf1, frame: 6, ms: 100 },
  { row: ROW.transf1, frame: 7, ms: 100 },
  { row: ROW.transf2, frame: 0, ms: 160 },
  { row: ROW.transf2, frame: 1, ms: 160 },
];

/** Evolução 1 (nível 1 para 10): Despertar do selo. Humana vira silhueta e abre as asas da pálida. */
const SELO: EvoScene = {
  id: "selo",
  label: "Despertar do selo",
  fromForm: 0,
  toForm: 1,
  duration: ACT.end,
  fx: [
    { fx: "sigil", start: 0, end: 3900, loop: false, fadeIn: 0, fadeOut: 0 },
    { fx: "wings", start: 2290, end: 3700, loop: false, fadeIn: 0, fadeOut: 0 },
  ],
  flashes: [{ start: 2200, end: 2380 }],
  darkness: trama(0.55),
  sprite(t) {
    // A1 e A2: humana em Parada; no A2 levita 2 px e pisca em branco cada vez mais rápido.
    if (t < 2000) {
      const dy = t < ACT.a2 ? 0 : t < 1200 ? -1 : -2;
      return { form: "humana", row: ROW.parada, frame: cycle(t, 80, 5), dy, tint: t >= ACT.a2 && isBlinking(t) ? "white" : null };
    }
    // Silhueta escura (quadro 5 da transformação) esconde a troca de folha.
    if (t < 2290) return { form: "palida", row: ROW.transf1, frame: 4, dy: -2, tint: null };
    // A3: asas abrem (quadros 6 a 10) e a última pose segura até o A4.
    let at = t - 2290;
    // Procura o quadro das asas que corresponde ao instante; sai ao achar ou ao esgotar a lista (segura o último).
    for (const step of WINGS_FRAMES) {
      if (at < step.ms) return { form: "palida", row: step.row, frame: step.frame, dy: -2, tint: null };
      at -= step.ms;
    }
    if (t < ACT.a4) return { form: "palida", row: ROW.transf2, frame: 1, dy: -2, tint: null };
    // A4: pousa os 2 px e respira.
    return { form: "palida", row: ROW.parada, frame: cycle(t - ACT.a4, 80, 5), dy: t < 3300 ? -1 : 0, tint: null };
  },
};

/** Evolução 2 (nível 10 para 20): Eclipse. Pálida abre as asas e vira Morena na totalidade. */
const ECLIPSE: EvoScene = {
  id: "eclipse",
  label: "Eclipse",
  fromForm: 1,
  toForm: 2,
  duration: ACT.end,
  fx: [{ fx: "eclipse", start: 200, end: 3800, loop: false, fadeIn: 0, fadeOut: 0 }],
  flashes: [],
  darkness: trama(0.5),
  sprite(t) {
    const form: PetFormId = t < SWAP_AT.eclipse ? "palida" : "padrao";
    if (t < ACT.a2) return { form, row: ROW.parada, frame: cycle(t, 80, 5), dy: 0, tint: null };
    // A3: silhueta escura durante a totalidade (quadros 21 a 27 do eclipse).
    const tint: EvoTint = t >= 2300 && t < 3000 ? "dark" : null;
    // A2: abrir asas (8 quadros de 150 ms) e segura o último.
    if (t < ACT.a4) return { form, row: ROW.asas, frame: Math.min(7, Math.floor((t - ACT.a2) / 150)), dy: 0, tint };
    // A4: asas fecham (linha tocada de trás para a frente) e depois respira.
    if (t < 3800) return { form, row: ROW.asas, frame: Math.max(0, 7 - Math.floor((t - ACT.a4) / 75)), dy: 0, tint: null };
    return { form, row: ROW.parada, frame: cycle(t - 3800, 80, 5), dy: 0, tint: null };
  },
};

/** Evolução 3 (nível 20 para 30): Fenda do inferno. O estalo do chicote abre a fenda que engole e troca a folha. */
const FENDA: EvoScene = {
  id: "fenda",
  label: "Fenda do inferno",
  fromForm: 2,
  toForm: 3,
  duration: ACT.end,
  fx: [{ fx: "rift", start: 600, end: 3600, loop: false, fadeIn: 0, fadeOut: 0 }],
  flashes: [{ start: 2260, end: 2440 }],
  sparks: { start: 1500, end: 2300, count: 10, y: 98 },
  darkness: trama(0.5),
  sprite(t) {
    const form: PetFormId = t < SWAP_AT.rift ? "padrao" : "roxa";
    if (t < ACT.a2) return { form, row: ROW.chicoteParado, frame: cycle(t, 80, 5), dy: 0, tint: null };
    // A2: ataque de chicote, linhas 15 (8 quadros) e 16 (6 quadros) a 70 ms.
    const strike = Math.floor((t - ACT.a2) / 70);
    if (strike < 8) return { form, row: ROW.ataque1, frame: strike, dy: 0, tint: null };
    if (strike < 14) return { form, row: ROW.ataque2, frame: strike - 8, dy: 0, tint: null };
    // Depois do estalo volta ao chicote parado e, no fim, a Parada.
    if (t < 3700) return { form, row: ROW.chicoteParado, frame: cycle(t, 80, 5), dy: 0, tint: null };
    return { form, row: ROW.parada, frame: cycle(t - 3700, 80, 5), dy: 0, tint: null };
  },
};

/** Evolução 4 (nível 30 para 40): Pilar de fogo. Ela voa sobre o círculo e o pilar cobre a troca para a vermelha. */
const PILAR: EvoScene = {
  id: "pilar",
  label: "Pilar de fogo",
  fromForm: 3,
  toForm: 4,
  duration: ACT.end,
  fx: [
    { fx: "circle", start: 0, end: ACT.end, loop: true, fadeIn: 400, fadeOut: 500 },
    { fx: "pillar", start: ACT.a2, end: 3600, loop: true, fadeIn: 400, fadeOut: 400 },
  ],
  flashes: [{ start: 2560, end: 2740 }],
  darkness: trama(0.5),
  sprite(t) {
    const form: PetFormId = t < SWAP_AT.pillar ? "roxa" : "vermelha";
    // A1: voar e subir 4 px em 0,6 s.
    if (t < ACT.a2) return { form, row: ROW.voar, frame: cycle(t, 80, 4), dy: -Math.round(4 * clamp01(t / 600)), tint: null };
    // A2 e A3: abrir asas no ar (8 quadros de 150 ms) e segura o último.
    if (t < ACT.a4) return { form, row: ROW.asas, frame: Math.min(7, Math.floor((t - ACT.a2) / 150)), dy: -4, tint: null };
    // A4: queda (4 quadros de 60 ms) descendo 4 px, quique de 1 px, vitória e Parada.
    if (t < 3440) return { form, row: ROW.queda, frame: Math.min(3, Math.floor((t - ACT.a4) / 60)), dy: -4 + Math.round(4 * clamp01((t - ACT.a4) / 240)), tint: null };
    if (t < 3520) return { form, row: ROW.queda, frame: 3, dy: -1, tint: null };
    if (t < 3920) return { form, row: ROW.vitoria, frame: cycle(t - 3520, 80, 5), dy: 0, tint: null };
    return { form, row: ROW.parada, frame: cycle(t - 3920, 80, 5), dy: 0, tint: null };
  },
};

/** As 4 evoluções, na ordem dos níveis 10, 20, 30 e 40. */
export const EVOLUTIONS: readonly EvoScene[] = [SELO, ECLIPSE, FENDA, PILAR];
