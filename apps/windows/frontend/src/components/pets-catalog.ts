/**
 * Catálogo estático dos pets da aba "Pets": formas por nível da Succubus, animações por linha da folha
 * e efeitos do ovo (Bloodmoon Grimoire FX Pack). Não lê disco nem rede; só descreve onde cada quadro está.
 */

/** Pasta (relativa à página) onde as folhas e os efeitos embutidos da Succubus são servidos pelo Vite/Tauri. */
export const PETS_ASSET_BASE = "./pets/succubus/";

/** Largura de uma célula da folha da Succubus, em pixels nativos. */
export const CELL_W = 156;
/** Altura de uma célula da folha da Succubus, em pixels nativos. */
export const CELL_H = 72;
/** Coluna da célula onde ficam os pés da personagem. */
export const FEET_X = 78;
/** Linha da célula onde ficam os pés da personagem. */
export const FEET_Y = 71;
/** Lado do palco lógico (quadrado) em pixels nativos; os efeitos do Bloodmoon usam células de 128 x 128. */
export const STAGE_SIZE = 128;
/** Coluna do palco onde os pés da personagem ficam ancorados (centro do efeito). */
export const STAGE_FEET_X = 64;
/** Linha do palco onde os pés da personagem ficam ancorados (âncora `target_feet` do Bloodmoon). */
export const STAGE_FEET_Y = 104;

/** Identificador de cada forma (folha) da Succubus. */
export type PetFormId = "humana" | "palida" | "padrao" | "roxa" | "vermelha";

/** Uma etapa do pet atrelada a um nível. */
export interface PetLevel {
  /** Nível do pet em que a forma passa a valer (o ovo é o nível 0 e não aparece aqui). */
  level: number;
  /** Folha de sprites usada nessa forma. */
  form: PetFormId;
  /** Nome exibido na interface. */
  name: string;
}

/** Formas por nível decididas pelo Bryan em 9/12/2026 (nível 0 é o ovo). */
export const PET_LEVELS: readonly PetLevel[] = [
  { level: 1, form: "humana", name: "Humana" },
  { level: 10, form: "palida", name: "Humana Diaba" },
  { level: 20, form: "padrao", name: "Humana Diaba (Morena)" },
  { level: 30, form: "roxa", name: "Diaba Roxa" },
  { level: 40, form: "vermelha", name: "Diaba Vermelha" },
];

/** Uma linha da folha que compõe uma animação. */
export interface PetClipRow {
  /** Índice da linha nas folhas demoníacas (39 linhas). */
  demonRow: number;
  /** Índice da linha na folha humana (31 linhas); `null` quando a humana não tem essa animação. */
  humanRow: number | null;
  /** Quantidade de quadros da linha. */
  frames: number;
  /** Duração de cada quadro, em milissegundos. */
  ms: number;
  /** Ordem dos quadros a tocar (permite tocar de trás para frente ou só um trecho); tem `frames` itens. Sem isso toca 0, 1, 2… */
  order?: readonly number[];
}

/** Uma animação escolhível no palco (pode juntar mais de uma linha da folha). */
export interface PetClip {
  id: string;
  label: string;
  rows: readonly PetClipRow[];
  /** Toca uma vez e fica no último quadro (desmaio, descanso no chão); sem isso a animação repete. */
  hold?: boolean;
  /** Índice da primeira linha que repete: a entrada (linhas anteriores) toca uma vez e só as demais ficam em ciclo (dormir). */
  loopFrom?: number;
}

/** As animações principais da Succubus (linhas conferidas na folha completa; tempos propostos, não do pack). */
export const PET_CLIPS: readonly PetClip[] = [
  { id: "parado", label: "Parado", rows: [{ demonRow: 0, humanRow: 0, frames: 5, ms: 80 }] },
  { id: "andar", label: "Andar", rows: [{ demonRow: 5, humanRow: 4, frames: 8, ms: 80 }] },
  { id: "correr", label: "Correr", rows: [{ demonRow: 6, humanRow: 5, frames: 8, ms: 70 }] },
  {
    id: "chicote",
    label: "Atacar (chicote)",
    rows: [
      { demonRow: 15, humanRow: 14, frames: 8, ms: 70 },
      { demonRow: 16, humanRow: 15, frames: 6, ms: 70 },
    ],
  },
  {
    id: "especial",
    label: "Especial (voo e chicote)",
    rows: [
      { demonRow: 24, humanRow: null, frames: 8, ms: 70 },
      { demonRow: 25, humanRow: null, frames: 6, ms: 70 },
    ],
  },
  { id: "dano", label: "Dano", rows: [{ demonRow: 22, humanRow: 21, frames: 5, ms: 80 }] },
  {
    id: "desmaiar",
    label: "Desmaiar",
    rows: [
      { demonRow: 10, humanRow: 9, frames: 8, ms: 100 },
      { demonRow: 11, humanRow: 10, frames: 6, ms: 100 },
    ],
  },
  { id: "vitoria", label: "Vitória", rows: [{ demonRow: 1, humanRow: 1, frames: 5, ms: 80 }] },
  /** Pose provocante, usada pelo deck quando ela "saboreia" a comida. */
  { id: "saborear", label: "Saborear", rows: [{ demonRow: 9, humanRow: 8, frames: 5, ms: 90 }] },
  /** Sentada e apoiada num braço (linha 28 da folha de demônio, 24 da humana). */
  { id: "descanso", label: "Descanso", rows: [{ demonRow: 28, humanRow: 24, frames: 5, ms: 160 }], hold: false },
  /** Dormir: em pé, ajoelha, senta, apoia e deita (o despertar do boot ao contrário); depois fica deitada respirando (`loopFrom` repete só as linhas a partir da 3ª). O deck usa ao dormir. */
  {
    id: "dormir",
    label: "Dormir (deitada)",
    loopFrom: 2,
    rows: [
      { demonRow: 10, humanRow: 9, frames: 7, ms: 110, order: [0, 1, 2, 3, 4, 5, 6] },
      { demonRow: 20, humanRow: 19, frames: 5, ms: 160, order: [5, 4, 3, 2, 1] },
      { demonRow: 20, humanRow: 19, frames: 2, ms: 900, order: [0, 1] },
    ],
  },
  /** Acordar: deitada, apoia, senta, ajoelha e levanta (o despertar do boot); toca uma vez. O deck usa ao acordar. */
  {
    id: "acordar",
    label: "Acordar",
    hold: true,
    rows: [
      { demonRow: 20, humanRow: 19, frames: 5, ms: 160, order: [1, 2, 3, 4, 5] },
      { demonRow: 10, humanRow: 9, frames: 7, ms: 110, order: [6, 5, 4, 3, 2, 1, 0] },
    ],
  },
  /** Desmaio que fica deitada (último quadro da linha 11); o deck usa para "sem corações". */
  {
    id: "fraca",
    label: "Fraca (deitada)",
    hold: true,
    rows: [
      { demonRow: 10, humanRow: 9, frames: 8, ms: 100 },
      { demonRow: 11, humanRow: 10, frames: 6, ms: 100 },
    ],
  },
  {
    id: "chamas",
    label: "Em chamas",
    rows: [
      { demonRow: 12, humanRow: 11, frames: 8, ms: 80 },
      { demonRow: 13, humanRow: 12, frames: 3, ms: 100 },
    ],
  },
];

/** Camadas de cada efeito do Bloodmoon, na ordem de desenho (o `glow` é aditivo). */
export const FX_LAYERS = ["ground", "behind", "front", "glow"] as const;
export type FxLayer = (typeof FX_LAYERS)[number];

/** Identificador de cada efeito do Bloodmoon usado no ciclo do ovo. */
export type FxId = "heartbeat" | "orb" | "coffin" | "sigil" | "wings" | "eclipse" | "rift" | "pillar" | "circle";

/** Descrição de uma tira de efeito: quantos quadros e quantas colunas a tira tem (quebra em linhas de 128 px). */
export interface FxInfo {
  frames: number;
  columns: number;
}

/** Tiras copiadas do Bloodmoon Grimoire FX Pack (células de 128 x 128; as tiras com 32 quadros ou mais quebram em 16 colunas). */
export const FX_INFO: Readonly<Record<FxId, FxInfo>> = {
  heartbeat: { frames: 32, columns: 32 },
  orb: { frames: 18, columns: 18 },
  coffin: { frames: 34, columns: 16 },
  /** Demonic Summoning Sigil (evolução 1). */
  sigil: { frames: 32, columns: 16 },
  /** Demon Wings Burst (evolução 1). */
  wings: { frames: 30, columns: 16 },
  /** Crimson Eclipse (evolução 2). */
  eclipse: { frames: 36, columns: 16 },
  /** Hellgate Rift (evolução 3). */
  rift: { frames: 36, columns: 16 },
  /** Hellfire Pillar (evolução 4). */
  pillar: { frames: 32, columns: 16 },
  /** Blood Ritual Circle (evolução 4). */
  circle: { frames: 32, columns: 16 },
};

/** Tempos e marcos do ciclo do ovo (ms e quadros). */
export const EGG = {
  /** Duração de cada quadro do coração por fase de sinais: calmo, agitado, prestes a nascer. */
  beatMs: [80, 62, 45] as const,
  /** Quadros de clarão antes da ruptura e duração de cada um. */
  flashFrames: 2,
  flashMs: 60,
  /** Quadros da ruptura (coração se desfazendo + orbe de sangue) e duração de cada um. */
  burstFrames: 10,
  burstMs: 70,
  /** Duração de cada quadro do caixão. */
  coffinMs: 70,
  /** Primeiro quadro do caixão em que a humana começa a surgir (a lib esconde a personagem até o 20). */
  revealStart: 21,
  /** Quadros que a humana leva para aparecer de baixo para cima. */
  revealFrames: 4,
  /** Quadros iniciais do caixão que ainda mostram o restante da orbe de sangue (poça). */
  orbOverlap: 8,
  /** Quadro do coração congelado na ruptura e no clarão (batida cheia). */
  heartPeak: 5,
  /** Pausa, em ms, da "batida que falha" na fase final de sinais. */
  skipBeatMs: 250,
} as const;
