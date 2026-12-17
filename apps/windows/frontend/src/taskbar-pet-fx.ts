/**
 * Efeitos do Bloodmoon Grimoire FX Pack (NogitsuneGurl) para a Succubus da barra de tarefas.
 *
 * As folhas ficam em `./pets/succubus/bloodmoon/` (gerada por `tools/pets/export_bloodmoon_taskbar_fx.py`;
 * arte comprada, fora do Git). Cada efeito é um PNG com 4 linhas (ground, behind, front, glow) e os quadros lado a lado.
 */

/** Pasta das folhas dos efeitos, relativa à página. */
const FX_BASE = "./pets/succubus/bloodmoon/";
/** Camadas na ordem das linhas do PNG. */
export const FX_ROWS = ["ground", "behind", "front", "glow"] as const;
export type FxRow = (typeof FX_ROWS)[number];

/** Descrição de um efeito, como o `manifest.json` traz. */
export interface FxMeta {
  file: string;
  n: number;
  ms: number[];
  cw: number;
  ch: number;
  /** Pé do efeito dentro do quadro (a âncora no chão). */
  feet: [number, number];
  loop: boolean;
}

/** Efeitos carregados: metadados e imagens por nome. */
export interface FxLibrary {
  meta: Readonly<Record<string, FxMeta>>;
  images: ReadonlyMap<string, HTMLImageElement>;
}

/** Carrega uma imagem; rejeita se o arquivo não existir. */
function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Falhou ao carregar ${src}`));
    image.src = src;
  });
}

/**
 * Carrega o manifesto e as folhas.
 * @returns A biblioteca, ou `null` se a arte não estiver na máquina (ela fica fora do Git).
 */
export async function loadFxLibrary(): Promise<FxLibrary | null> {
  try {
    const response = await fetch(`${FX_BASE}manifest.json`);
    if (!response.ok) return null;
    const meta = (await response.json()) as Record<string, FxMeta>;
    const names = Object.keys(meta);
    const images = new Map<string, HTMLImageElement>();
    await Promise.all(
      names.map(async (name) => {
        const entry = meta[name] as FxMeta;
        images.set(name, await loadImage(FX_BASE + entry.file));
      }),
    );
    return { meta, images };
  } catch {
    return null;
  }
}

/** Duração de uma passada do efeito, em ms. */
export function fxDuration(meta: FxMeta): number {
  return meta.ms.reduce((total, ms) => total + ms, 0);
}

/**
 * Quadro do efeito no instante `t` (ms desde o começo do efeito).
 * @param loop Se `true` o efeito repete; senão devolve `-1` depois do último quadro.
 */
export function fxFrame(meta: FxMeta, t: number, loop: boolean): number {
  const total = fxDuration(meta);
  if (t < 0 || total <= 0) return -1;
  if (t >= total && !loop) return -1;
  let left = t % total;
  for (let index = 0; index < meta.n; index += 1) {
    const ms = meta.ms[index] ?? 80;
    if (left < ms) return index;
    left -= ms;
  }
  return meta.n - 1;
}

/**
 * Desenha as camadas pedidas de um quadro, com os pés do efeito em (`x`, `y`).
 * O brilho (`glow`) soma luz (`lighter`).
 * @param flip Espelha o efeito na horizontal em torno dos pés.
 */
export function drawFx(
  ctx: CanvasRenderingContext2D,
  library: FxLibrary,
  name: string,
  frame: number,
  rows: readonly FxRow[],
  x: number,
  y: number,
  flip: boolean,
): void {
  const meta = library.meta[name];
  const image = library.images.get(name);
  if (!meta || !image || frame < 0) return;
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  if (flip) ctx.scale(-1, 1);
  for (const row of rows) {
    ctx.globalCompositeOperation = row === "glow" ? "lighter" : "source-over";
    const sy = FX_ROWS.indexOf(row) * meta.ch;
    ctx.drawImage(image, frame * meta.cw, sy, meta.cw, meta.ch, -meta.feet[0], -meta.feet[1], meta.cw, meta.ch);
  }
  ctx.restore();
}

/** Distância (pixels nativos) do alvo dos golpes e do alvo dos projéteis do especial, à frente dela. */
export const HIT_REACH = 64;
export const SHOT_REACH = 110;

/** Especial: projétil (opcional) e o efeito que acerta o alvo; `pico` é a fração do efeito em que ele acerta. */
export interface Special {
  shot: string | null;
  hit: string;
  reach: number;
  pico: number;
}

/** Efeitos de uma forma da Succubus, com o tema dela. */
export interface FormFx {
  /** Golpes do chicote, no alvo à frente dela. */
  hits: readonly string[];
  /** Especiais (a Humana não tem a animação). */
  specials: readonly Special[];
  /** Efeitos da vitória, sobre ela. */
  celebrate: readonly string[];
  /** Efeitos de quando ela "queima". */
  burn: readonly string[];
  /** Conjuntos de auras da pose parada; cada conjunto toca junto. */
  auras: readonly (readonly string[])[];
}

const orb: Special = { shot: "Blood Orb", hit: "Blood Orb Impact", reach: SHOT_REACH, pico: 0.08 };
const bats: Special = { shot: null, hit: "Bat Swarm Burst", reach: HIT_REACH, pico: 0.4 };

/**
 * Efeitos por forma (índice em `PET_LEVELS`), cada uma com seu tema:
 * 0 Humana, delicada (pétalas, velas e lanternas); 1 Humana Diaba, vampira (presas, morcegos, asas da noite);
 * 2 Morena, magia de sangue (orbes, escudo, chuva e círculo de ritual); 3 Roxa, necromante (ossos, caveiras, almas e ceifa);
 * 4 Vermelha, inferno (fogo do inferno, selo infernal, olho do abismo, diabretes).
 */
export const FORM_FX: readonly FormFx[] = [
  {
    hits: ["Crimson Claw Slash"],
    specials: [],
    celebrate: ["Rose Petal Tempest"],
    burn: [],
    auras: [["Candlelit Requiem"], ["Phantom Lantern Orbit"]],
  },
  {
    hits: ["Phantom Fang Bite", "Crimson Claw Slash"],
    specials: [bats],
    celebrate: ["Rose Petal Tempest", "Crimson Lotus Bloom"],
    burn: ["Boiling Blood"],
    auras: [["Vampiric Aura"], ["Nightwing Orbit"]],
  },
  {
    hits: ["Crimson Claw Slash", "Brimstone Nova"],
    specials: [orb],
    celebrate: ["Crimson Lotus Bloom", "Sanguine Chalice Overflow"],
    burn: ["Boiling Blood"],
    auras: [["Crimson Shield"], ["Blood Rain"], ["Blood Ritual Circle"]],
  },
  {
    hits: ["Bone Spear Eruption", "Reaper Scythe Sweep", "Phantom Fang Bite"],
    specials: [{ shot: "Spectral Skull", hit: "Spectral Skull Impact", reach: SHOT_REACH, pico: 0.08 }],
    celebrate: ["Tombstone Ring Rise", "Crimson Lotus Bloom"],
    burn: ["Grave Mist Engulf"],
    auras: [["Soul Wisps"], ["Phantom Lantern Orbit"], ["Death Curse"], ["Sanguine Vortex"]],
  },
  {
    hits: ["Brimstone Nova", "Reaper Scythe Sweep", "Crimson Claw Slash"],
    specials: [{ shot: "Hellfire Bolt", hit: "Brimstone Nova", reach: SHOT_REACH, pico: 0.08 }, orb, bats],
    celebrate: ["Sanguine Chalice Overflow", "Crimson Lotus Bloom", "Rose Petal Tempest"],
    burn: ["Hellfire Pillar", "Boiling Blood"],
    auras: [["Sanguine Blade Ring", "Eye of the Abyss"], ["Infernal Brand"], ["Cackling Imp Swarm"]],
  },
];
