import type { LazyPicture } from "./lazy-images";
import { allowsMotion } from "../interface-motion";
import { CELL_H, CELL_W, FEET_X, type PetFormId } from "./pets-catalog";

/** Largura do palco da barra de tarefas, em pixels nativos (o canvas é ampliado pelo CSS). */
const STAGE_W = 720;
/** Altura do palco da barra de tarefas, em pixels nativos. */
const STAGE_H = 250;
/** Linha onde começa a barra de tarefas desenhada no palco; os pés da personagem ficam nela. */
const BAR_TOP = 202;
/** Altura da barra de tarefas desenhada no palco. */
const BAR_H = 48;
/** Centro horizontal de cada um dos 7 ícones da barra de exemplo. */
const ICONS: readonly number[] = Array.from({ length: 7 }, (_, index) => 260 + index * 40);
/** Cores dos ícones da barra de exemplo. */
const ICON_COLORS: readonly string[] = ["#c0506a", "#5a8ad0", "#d0a040", "#58b080", "#9a6ad0", "#d07a40", "#4aa0b8"];
/** Lado, em pixels nativos, de uma célula das tiras do Imp. */
const IMP_CELL = 64;
/** Tempo, em ms, que o Imp demora para seguir a Succubus. */
const IMP_DELAY_MS = 800;
/** Chave do armazenamento local com as preferências do palco. */
const PREFS_KEY = "tokibi-desktop.pets.showcase.v1";

/** Grupos mostrados na galeria, na ordem de exibição. */
type ShowcaseGroup = "base" | "mover" | "pose" | "ar" | "chao" | "acao" | "cena";

/** Títulos dos grupos da galeria. */
const GROUP_TITLES: Readonly<Record<ShowcaseGroup, string>> = {
  base: "Base",
  mover: "Mover",
  pose: "Poses",
  ar: "Ar",
  chao: "Chão",
  acao: "Ação",
  cena: "Cenas e transformações",
};

/** Uma animação da galeria: uma ou mais linhas da folha tocadas em sequência. */
interface ShowcaseClip {
  id: string;
  label: string;
  group: ShowcaseGroup;
  /** Linhas da folha de demônio (39 linhas). */
  rows: readonly number[];
  /** Quadros de cada linha, na mesma ordem de `rows`. */
  frames: readonly number[];
  /** Duração de cada quadro, em milissegundos. */
  ms: number;
}

/** Linha da folha humana (31 linhas) equivalente à linha da folha de demônio, ou `null` quando a humana não a tem.
 * @param demonRow Linha na folha de demônio.
 */
function humanRowOf(demonRow: number): number | null {
  if (demonRow <= 2) return demonRow;
  // Abrir asas, voar e as transformações só existem nas folhas de demônio.
  if (demonRow === 3 || (demonRow >= 23 && demonRow <= 25) || demonRow >= 35) return null;
  return demonRow <= 22 ? demonRow - 1 : demonRow - 4;
}

/** Atalho para montar uma animação da tabela.
 * @param id Identificador usado pelo planejador.
 * @param label Nome mostrado na interface.
 * @param group Grupo da galeria.
 * @param rows Linhas da folha de demônio.
 * @param frames Quadros de cada linha.
 * @param ms Duração de cada quadro.
 */
function clip(id: string, label: string, group: ShowcaseGroup, rows: number[], frames: number[], ms: number): ShowcaseClip {
  return { id, label, group, rows, frames, ms };
}

/** Todas as animações da folha (linhas e quadros conferidos nas folhas do app; tempos do preview aprovado). */
const CLIPS: readonly ShowcaseClip[] = [
  clip("idle", "Parado", "base", [0], [5], 80),
  clip("idlemao", "Parado, mão atrás", "base", [1], [5], 80),
  clip("andar", "Andar", "mover", [5], [8], 80),
  clip("correr", "Correr", "mover", [6], [8], 70),
  clip("recuar", "Andar para trás", "mover", [7], [8], 70),
  clip("andarprov", "Andar provocando", "mover", [8], [8], 70),
  clip("andarchic", "Andar com chicote", "mover", [17], [8], 80),
  clip("correrchic", "Correr com chicote", "mover", [18], [8], 70),
  clip("prov", "Pose provocante", "pose", [9], [5], 75),
  clip("chicpar", "Chicote parado", "pose", [14], [5], 80),
  clip("pular", "Pular", "ar", [2], [4], 80),
  clip("asas", "Abrir asas", "ar", [3], [8], 80),
  clip("voarchic", "Voar com chicote", "ar", [23], [8], 60),
  clip("queda", "Cair", "ar", [4], [4], 60),
  clip("derruba", "Cair e levantar", "chao", [19, 20, 21], [8, 8, 1], 70),
  clip("chao", "No chão", "chao", [28], [5], 80),
  clip("chute", "Chute pesado", "acao", [26, 27], [8, 2], 70),
  clip("chicote", "Atacar (chicote)", "acao", [15, 16], [8, 6], 70),
  clip("especial", "Especial (voo e chicote)", "acao", [24, 25], [8, 6], 70),
  clip("dano", "Dano", "acao", [22], [5], 80),
  clip("desmaiar", "Desmaiar", "acao", [10, 11], [8, 6], 100),
  clip("chamas", "Em chamas", "acao", [12, 13], [8, 3], 80),
  clip("cenaA", "Cena A: agachada de frente", "cena", [29], [5], 120),
  clip("cenaB", "Cena B: deitada de bruços", "cena", [30], [5], 120),
  clip("cenaC", "Cena C: de costas, balançando o rabo", "cena", [31], [6], 100),
  clip("cenaD", "Cena D: sentada de lado", "cena", [32], [5], 120),
  clip("cenaE", "Cena E: inclinada, mão atrás", "cena", [33], [6], 110),
  clip("cenaF", "Cena F: agachada, olhando", "cena", [34], [5], 120),
  clip("transh", "Transformação humana → demônio", "cena", [35, 36], [8, 2], 100),
  clip("transd", "Transformação demônio → humana", "cena", [37, 38], [8, 2], 100),
];

/** Animações por identificador. */
const CLIP_BY_ID: ReadonlyMap<string, ShowcaseClip> = new Map(CLIPS.map((item) => [item.id, item]));

/** Busca uma animação da tabela.
 * @param id Identificador existente em `CLIPS`.
 */
function clipOf(id: string): ShowcaseClip {
  const found = CLIP_BY_ID.get(id);
  if (!found) throw new Error(`Animação desconhecida: ${id}`);
  return found;
}

/** Quadro (linha e coluna da folha) de uma animação.
 * @param item Animação.
 * @param human `true` para a folha humana.
 * @returns Lista de quadros em ordem, ou `null` se a forma não tem essa animação.
 */
function flatFrames(item: ShowcaseClip, human: boolean): Array<{ row: number; col: number }> | null {
  const list: Array<{ row: number; col: number }> = [];
  // Junta as linhas da animação em uma só sequência de quadros.
  for (let index = 0; index < item.rows.length; index += 1) {
    const demonRow = item.rows[index] as number;
    const row = human ? humanRowOf(demonRow) : demonRow;
    if (row === null) return null;
    for (let col = 0; col < (item.frames[index] as number); col += 1) list.push({ row, col });
  }
  return list;
}

/** Velocidade de deslocamento, em pixels nativos por segundo, das animações que andam (valores do preview). */
const SPEED: Readonly<Record<string, number>> = { andar: 36, andarchic: 36, andarprov: 36, recuar: 30, correr: 90, correrchic: 90 };

/** Cenas do sorteio da patrulha e seus pesos. */
const PATROL_WEIGHTS: ReadonlyArray<readonly [string, number]> = [
  ["parado", 3], ["andar", 4], ["andarchic", 2], ["andarprov", 2], ["correr", 3], ["correrchic", 1], ["recuar", 1],
  ["pose", 1], ["alerta", 1], ["pular", 2], ["voo", 1], ["chute", 1], ["dormir", 1],
];
/** Cenas opcionais da patrulha. */
const SCENE_WEIGHTS: ReadonlyArray<readonly [string, number]> = [
  ["cenaA", 1], ["cenaB", 1], ["cenaC", 1], ["cenaD", 1], ["cenaE", 1], ["cenaF", 1], ["transh", 1], ["transd", 1],
];

/** Animações que cada cena da patrulha precisa ter na forma atual. */
function needsOf(scene: string): string[] {
  if (scene === "voo") return ["asas", "voarchic", "queda", "derruba"];
  const alias: Record<string, string> = { parado: "idle", alerta: "chicpar", pose: "prov", dormir: "chao" };
  return [alias[scene] ?? scene];
}

type Direction = 1 | -1;

/** Um trecho da patrulha: uma animação, de onde sai e para onde vai. */
interface Segment {
  clip: string;
  t0: number;
  dur: number;
  x0: number;
  x1: number;
  dir: Direction;
  /** `true` repete a animação durante o trecho; `false` toca uma vez e fica no último quadro. */
  loop: boolean;
  /** Movimento vertical do trecho. */
  lift?: "arco" | "sobe" | "pairar" | "cai";
  alt?: number;
  /** Duração de um pulo, para o arco repetir a cada ciclo. */
  cycle?: number;
  /** Ícone da barra que o chute atinge e o ponto (fração do trecho) do impacto. */
  bump?: number;
  peak?: number;
}

/** Sequência de trechos que o palco toca. */
interface Plan {
  segs: Segment[];
  t: number;
  x: number;
  dir: Direction;
  total: number;
}

/** Gerador pseudoaleatório determinístico (mulberry32), para a mesma semente dar a mesma patrulha.
 * @param seed Semente inteira.
 */
function rng(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Índice do ícone da barra mais próximo à frente da personagem, ou -1.
 * @param x Posição da personagem.
 * @param dir Lado para onde ela olha.
 */
function iconAhead(x: number, dir: Direction): number {
  let best = -1;
  let bestDistance = 1e9;
  ICONS.forEach((center, index) => {
    const distance = (center - x) * dir;
    if (distance > 10 && distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  });
  return best;
}

/** Duração de uma animação repetida `cycles` vezes.
 * @param id Animação.
 * @param cycles Repetições.
 */
function durationOf(id: string, cycles = 1): number {
  const item = clipOf(id);
  return item.frames.reduce((sum, count) => sum + count, 0) * item.ms * cycles;
}

/** Acrescenta um trecho ao plano e avança o relógio dele.
 * @param plan Plano em construção.
 * @param segment Trecho sem o instante inicial.
 */
function push(plan: Plan, segment: Omit<Segment, "t0">): void {
  plan.segs.push({ ...segment, t0: plan.t });
  plan.t += segment.dur;
}

/** Acrescenta ao plano os trechos de uma cena sorteada.
 * @param plan Plano em construção.
 * @param scene Nome da cena.
 * @param random Gerador pseudoaleatório.
 * @param scale Ampliação do palco (as distâncias acompanham).
 */
function addScene(plan: Plan, scene: string, random: () => number, scale: number): void {
  const margin = 60 * scale;
  /** Anda `distance` na direção em que olha (ou de costas), virando antes de bater na borda. */
  const walk = (id: string, distance: number, backwards: boolean): void => {
    const sign = backwards ? -1 : 1;
    let x1 = plan.x + sign * plan.dir * distance;
    if (x1 < margin || x1 > STAGE_W - margin) {
      plan.dir = plan.dir === 1 ? -1 : 1;
      x1 = plan.x + sign * plan.dir * distance;
    }
    const real = Math.abs(x1 - plan.x);
    const dur = Math.max(300, (real / ((SPEED[id] ?? 36) * scale)) * 1000);
    push(plan, { clip: id, dur, x0: plan.x, x1, dir: plan.dir, loop: true });
    plan.x = x1;
  };
  /** Fica parada tocando a animação `cycles` vezes. */
  const stay = (id: string, cycles: number): void => {
    push(plan, { clip: id, dur: durationOf(id, cycles), x0: plan.x, x1: plan.x, dir: plan.dir, loop: true });
  };
  const half = scale / 2;
  switch (scene) {
    case "parado": stay("idle", 3); break;
    case "alerta": stay("chicpar", 3); break;
    case "pose": stay("prov", 3); break;
    case "andar": walk("andar", (120 + random() * 200) * half, false); break;
    case "andarchic": walk("andarchic", (120 + random() * 200) * half, false); break;
    case "andarprov": walk("andarprov", (100 + random() * 160) * half, true); break;
    case "correr": walk("correr", (220 + random() * 220) * half, false); break;
    case "correrchic": walk("correrchic", (220 + random() * 220) * half, false); break;
    case "recuar": walk("recuar", (70 + random() * 70) * half, true); break;
    case "pular": {
      const reach = 30 * scale;
      if (plan.x + plan.dir * reach > STAGE_W - margin || plan.x + plan.dir * reach < margin) plan.dir = plan.dir === 1 ? -1 : 1;
      push(plan, {
        clip: "pular", dur: durationOf("pular", 2), x0: plan.x, x1: plan.x + plan.dir * reach, dir: plan.dir,
        loop: true, lift: "arco", alt: 26 * scale, cycle: durationOf("pular", 1),
      });
      plan.x += plan.dir * reach;
      break;
    }
    case "voo": {
      const alt = 28 * scale;
      push(plan, { clip: "asas", dur: durationOf("asas"), x0: plan.x, x1: plan.x, dir: plan.dir, loop: false, lift: "sobe", alt });
      let x1 = plan.x + plan.dir * 110 * scale;
      if (x1 < margin || x1 > STAGE_W - margin) {
        plan.dir = plan.dir === 1 ? -1 : 1;
        x1 = plan.x + plan.dir * 110 * scale;
      }
      push(plan, { clip: "voarchic", dur: durationOf("voarchic", 3), x0: plan.x, x1, dir: plan.dir, loop: true, lift: "pairar", alt });
      plan.x = x1;
      push(plan, { clip: "queda", dur: durationOf("queda") + 60, x0: plan.x, x1: plan.x, dir: plan.dir, loop: false, lift: "cai", alt });
      push(plan, { clip: "derruba", dur: durationOf("derruba"), x0: plan.x, x1: plan.x, dir: plan.dir, loop: false });
      break;
    }
    case "chute":
      push(plan, { clip: "chute", dur: durationOf("chute"), x0: plan.x, x1: plan.x, dir: plan.dir, loop: false, bump: iconAhead(plan.x, plan.dir), peak: 0.55 });
      break;
    case "dormir": stay("chao", 7); break;
    case "transh":
    case "transd":
      push(plan, { clip: scene, dur: durationOf(scene) + 500, x0: plan.x, x1: plan.x, dir: plan.dir, loop: false });
      break;
    default:
      // Cenas A a F: ficam paradas tocando o ciclo.
      stay(scene, 4);
  }
}

/** Plano aleatório e repetível da patrulha.
 * @param seed Semente do sorteio.
 * @param scale Ampliação do palco.
 * @param total Duração mínima do plano, em ms.
 * @param scenes `true` inclui as cenas opcionais.
 * @param usable Informa se a animação existe na forma atual.
 */
function randomPlan(seed: number, scale: number, total: number, scenes: boolean, usable: (id: string) => boolean): Plan {
  const random = rng(seed);
  const plan: Plan = { segs: [], t: 0, x: STAGE_W / 2, dir: random() < 0.5 ? -1 : 1, total: 0 };
  const options = PATROL_WEIGHTS.concat(scenes ? SCENE_WEIGHTS : []).filter(([scene]) => needsOf(scene).every(usable));
  const sum = options.reduce((acc, [, weight]) => acc + weight, 0);
  let last = "";
  // Sorteia cenas até cobrir o tempo pedido, sem repetir a mesma duas vezes seguidas (exceto andar).
  while (plan.t < total && sum > 0) {
    let draw = random() * sum;
    let pick = "parado";
    for (const [scene, weight] of options) {
      draw -= weight;
      if (draw < 0) { pick = scene; break; }
    }
    if (pick === last && pick !== "andar" && options.length > 1) continue;
    last = pick;
    addScene(plan, pick, random, scale);
    if (random() < 0.35) plan.dir = plan.dir === 1 ? -1 : 1;
  }
  plan.total = plan.t;
  return plan;
}

/** Plano de uma única animação escolhida na galeria: anda de ponta a ponta ou repete no lugar.
 * @param id Animação.
 * @param scale Ampliação do palco.
 */
function manualPlan(id: string, scale: number): Plan {
  const item = clipOf(id);
  const plan: Plan = { segs: [], t: 0, x: STAGE_W / 2, dir: 1, total: 0 };
  const speed = SPEED[id];
  const frames = item.frames.reduce((sum, count) => sum + count, 0);
  if (speed !== undefined) {
    const margin = 90 * scale;
    const dur = ((STAGE_W - 2 * margin) / (speed * scale)) * 1000;
    const backwards = id === "recuar" || id === "andarprov";
    plan.segs.push({ clip: id, t0: 0, dur, x0: backwards ? STAGE_W - margin : margin, x1: backwards ? margin : STAGE_W - margin, dir: 1, loop: true });
    plan.segs.push({ clip: id, t0: dur, dur, x0: backwards ? margin : STAGE_W - margin, x1: backwards ? STAGE_W - margin : margin, dir: -1, loop: true });
    plan.total = 2 * dur;
    return plan;
  }
  const once = ["derruba", "chute", "asas", "queda", "transh", "transd"].includes(id);
  const lifts: Record<string, Pick<Segment, "lift" | "alt" | "cycle">> = {
    pular: { lift: "arco", alt: 26 * scale, cycle: frames * item.ms },
    asas: { lift: "sobe", alt: 28 * scale },
    voarchic: { lift: "pairar", alt: 28 * scale },
    queda: { lift: "cai", alt: 28 * scale },
  };
  const dur = once ? frames * item.ms + 600 : frames * item.ms * 4;
  plan.segs.push({
    clip: id, t0: 0, dur, x0: STAGE_W / 2, x1: STAGE_W / 2, dir: 1, loop: !once, ...(lifts[id] ?? {}),
    ...(id === "chute" ? { bump: iconAhead(STAGE_W / 2, 1), peak: 0.55 } : {}),
  });
  plan.total = dur;
  return plan;
}

/** Situação da personagem num instante do plano. */
interface Pose {
  seg: Segment;
  x: number;
  y: number;
  dir: Direction;
  frame: number;
  clip: ShowcaseClip;
}

/** Calcula a pose da personagem.
 * @param plan Plano tocado.
 * @param t Instante dentro do plano, em ms.
 */
function poseAt(plan: Plan, t: number): Pose {
  let seg = plan.segs[plan.segs.length - 1] as Segment;
  for (const candidate of plan.segs) {
    if (t < candidate.t0 + candidate.dur) { seg = candidate; break; }
  }
  const local = Math.max(0, Math.min(t - seg.t0, seg.dur));
  const progress = seg.dur > 0 ? Math.min(1, local / seg.dur) : 1;
  const item = clipOf(seg.clip);
  const count = item.frames.reduce((sum, value) => sum + value, 0);
  const step = Math.floor(local / item.ms);
  const frame = seg.loop ? step % count : Math.min(count - 1, step);
  let y = 0;
  const alt = seg.alt ?? 0;
  if (seg.lift === "arco") y = -Math.sin(Math.PI * ((local % (seg.cycle ?? 1)) / (seg.cycle ?? 1))) * alt;
  else if (seg.lift === "sobe") y = -alt * progress * progress * (3 - 2 * progress);
  else if (seg.lift === "pairar") y = -alt - Math.round(Math.sin(local / 260) * 4);
  else if (seg.lift === "cai") y = -alt * (1 - progress * progress);
  return { seg, x: seg.x0 + (seg.x1 - seg.x0) * progress, y, dir: seg.dir, frame, clip: item };
}

/** Preferências do palco guardadas no navegador. */
interface ShowcasePrefs {
  scale: 1 | 2 | 3;
  speed: number;
  imp: boolean;
  scenes: boolean;
}

const DEFAULT_PREFS: ShowcasePrefs = { scale: 2, speed: 1, imp: true, scenes: true };

/** Lê as preferências salvas, validando cada campo.
 */
function readPrefs(): ShowcasePrefs {
  try {
    const raw = JSON.parse(window.localStorage.getItem(PREFS_KEY) ?? "null") as Partial<ShowcasePrefs> | null;
    if (!raw || typeof raw !== "object") return { ...DEFAULT_PREFS };
    return {
      scale: raw.scale === 1 || raw.scale === 2 || raw.scale === 3 ? raw.scale : DEFAULT_PREFS.scale,
      speed: typeof raw.speed === "number" && raw.speed >= 0.5 && raw.speed <= 2 ? raw.speed : DEFAULT_PREFS.speed,
      imp: raw.imp !== false,
      scenes: raw.scenes !== false,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

/** Grava as preferências; ignora falha de armazenamento.
 * @param prefs Valores atuais.
 */
function writePrefs(prefs: ShowcasePrefs): void {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Sem armazenamento a escolha vale só até fechar a aba.
  }
}

/** Cria um elemento com classe e texto.
 * @param tag Nome da tag.
 * @param className Classes CSS.
 * @param text Texto simples opcional.
 */
function make<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** Carrega uma imagem; devolve `null` se o arquivo faltar (o Imp é enfeite e não impede o resto).
 * @param url Endereço relativo à página.
 */
function loadOptionalImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

/** Controle devolvido ao módulo Pet. */
export interface PetShowcaseController {
  /** Palco da patrulha na barra de tarefas, com a linha de informação e os controles (vai dentro do cartão do pet). */
  patrolBody: HTMLElement;
  /** Cartão com a galeria de animações. */
  galleryCard: HTMLElement;
  /** Informa a forma da Succubus mostrada (ou `null` enquanto for ovo; a galeria some). */
  setForm(form: PetFormId | null): void;
  /** Liga ou desliga o laço de animação conforme a aba esteja visível. */
  setActive(active: boolean): void;
}

/**
 * Monta o palco "Patrulha na barra de tarefas" (o pet da página) e a galeria de animações, com a forma atual da Succubus.
 * @param sheets Folhas de sprite por forma, abertas quando são desenhadas.
 */
export function createPetShowcase(sheets: Record<PetFormId, LazyPicture>): PetShowcaseController {
  const prefs = readPrefs();
  let form: PetFormId | null = null;
  let active = false;
  let frameHandle = 0;
  let mode: "patrulha" | "manual" = "patrulha";
  let manualId = "";
  let seed = 7;
  let plan: Plan | null = null;
  let startedAt = 0;
  let impIdle: HTMLImageElement | null = null;
  let impMove: HTMLImageElement | null = null;
  let clock = { minute: -1, time: "", date: "" };

  // ---------- patrulha ----------
  const patrolBody = make("div", "pets-patrol");
  const patrolInfo = make("p", "pets-status pets-patrol-info");
  patrolInfo.setAttribute("aria-live", "off");
  const canvas = make("canvas", "pets-patrol-canvas");
  canvas.width = STAGE_W;
  canvas.height = STAGE_H;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Prévia da Succubus passeando pela barra de tarefas");
  const context = canvas.getContext("2d");

  const controls = make("div", "pets-patrol-controls");
  const scaleSelect = make("select", "pets-test-select");
  scaleSelect.id = "pets-patrol-scale";
  for (const value of [1, 2, 3]) {
    const option = make("option", "", `${value}×`);
    option.value = String(value);
    scaleSelect.append(option);
  }
  scaleSelect.value = String(prefs.scale);
  const scaleLabel = make("label", "pets-field", "Tamanho");
  scaleLabel.htmlFor = scaleSelect.id;
  scaleLabel.append(scaleSelect);
  const speedInput = make("input", "pets-range");
  speedInput.type = "range";
  speedInput.min = "50";
  speedInput.max = "200";
  speedInput.step = "10";
  speedInput.value = String(Math.round(prefs.speed * 100));
  speedInput.id = "pets-patrol-speed";
  const speedValue = make("span", "pets-range-value");
  const speedLabel = make("label", "pets-field", "Velocidade");
  speedLabel.htmlFor = speedInput.id;
  speedLabel.append(speedInput, speedValue);
  /** Cria uma caixa de seleção com texto.
   * @param text Texto ao lado da caixa.
   * @param checked Valor inicial.
   */
  const checkbox = (text: string, checked: boolean): { label: HTMLLabelElement; input: HTMLInputElement } => {
    const label = make("label", "pets-check");
    const input = make("input");
    input.type = "checkbox";
    input.checked = checked;
    label.append(input, document.createTextNode(` ${text}`));
    return { label, input };
  };
  const impCheck = checkbox("Imp mascote", prefs.imp);
  const scenesCheck = checkbox("Cenas na patrulha", prefs.scenes);
  const autoButton = make("button", "pets-button", "Patrulha automática");
  autoButton.type = "button";
  const newButton = make("button", "pets-button", "Nova patrulha");
  newButton.type = "button";
  controls.append(scaleLabel, speedLabel, impCheck.label, scenesCheck.label, autoButton, newButton);
  patrolBody.append(make("h3", "", "Patrulha na barra de tarefas"), patrolInfo, canvas, controls);

  // ---------- galeria ----------
  const galleryCard = make("section", "surface pets-card pets-gallery-card");
  const galleryTitle = make("h3", "", "Galeria de animações");
  galleryTitle.id = "desktop-pet-gallery";
  galleryCard.setAttribute("aria-labelledby", galleryTitle.id);
  galleryCard.append(galleryTitle, make("p", "pets-note", "Todas as animações da folha na forma atual. Clique em uma para ela tocar no palco da barra de tarefas."));
  const galleryBody = make("div", "pets-gallery");
  galleryCard.append(galleryBody);
  const cards: Array<{ clip: ShowcaseClip; node: HTMLButtonElement; canvas: HTMLCanvasElement }> = [];
  // Um grupo por vez, com seus cartões; cada cartão tem um canvas 156 x 72 animado pelo laço.
  for (const group of Object.keys(GROUP_TITLES) as ShowcaseGroup[]) {
    const items = CLIPS.filter((item) => item.group === group);
    if (!items.length) continue;
    const section = make("section", "pets-gallery-group");
    section.append(make("h4", "", GROUP_TITLES[group]));
    const grid = make("div", "pets-gallery-grid");
    for (const item of items) {
      const node = make("button", "pets-gallery-item");
      node.type = "button";
      node.setAttribute("aria-pressed", "false");
      const thumb = make("canvas", "pets-gallery-thumb");
      thumb.width = CELL_W;
      thumb.height = CELL_H;
      thumb.setAttribute("aria-hidden", "true");
      const total = item.frames.reduce((sum, count) => sum + count, 0);
      node.append(thumb, make("strong", "", item.label),
        make("span", "pets-gallery-meta", `Linha${item.rows.length > 1 ? "s" : ""} ${item.rows.join("+")} · ${total} quadros × ${item.ms} ms`));
      node.addEventListener("click", () => choose(item.id));
      grid.append(node);
      cards.push({ clip: item, node, canvas: thumb });
    }
    section.append(grid);
    galleryBody.append(section);
  }

  /** `true` quando a forma atual tem a animação.
   * @param id Animação.
   */
  function usable(id: string): boolean {
    return form !== null && flatFrames(clipOf(id), form === "humana") !== null;
  }

  /** Reconstrói o plano com os valores atuais e reinicia o relógio. */
  function rebuild(): void {
    if (form === null) { plan = null; return; }
    plan = mode === "manual" && usable(manualId)
      ? manualPlan(manualId, prefs.scale)
      : randomPlan(seed, prefs.scale, 90000, prefs.scenes, usable);
    if (plan.segs.length === 0) plan = manualPlan("idle", prefs.scale);
    startedAt = performance.now();
  }

  /** Marca no painel qual animação está em modo manual. */
  function syncButtons(): void {
    autoButton.setAttribute("aria-pressed", String(mode === "patrulha"));
    for (const { clip: item, node } of cards) {
      node.setAttribute("aria-pressed", String(mode === "manual" && manualId === item.id));
      const ok = usable(item.id);
      node.disabled = !ok;
      node.title = ok ? "" : "Esta forma não tem essa animação";
    }
  }

  /** Escolhe uma animação da galeria para tocar no palco; clicar na que já toca volta à patrulha.
   * @param id Animação clicada.
   */
  function choose(id: string): void {
    if (mode === "manual" && manualId === id) mode = "patrulha";
    else { mode = "manual"; manualId = id; }
    syncButtons();
    rebuild();
    redraw();
    // A galeria fica abaixo do palco: traz o palco para a vista quando a animação escolhida toca nele.
    patrolBody.scrollIntoView({ block: "nearest", behavior: allowsMotion() ? "smooth" : "auto" });
  }

  /** Atualiza o texto do relógio da barra de exemplo (uma vez por minuto). */
  function refreshClock(): void {
    const now = new Date();
    if (now.getMinutes() === clock.minute) return;
    clock = {
      minute: now.getMinutes(),
      time: now.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
      date: now.toLocaleDateString("pt-BR"),
    };
  }

  /** Desenha a barra de tarefas de exemplo; o chute faz o ícone atingido pular.
   * @param ctx Contexto do palco.
   * @param bump Ícone atingido e tempo desde o impacto, ou `null`.
   */
  function drawBar(ctx: CanvasRenderingContext2D, bump: { index: number; age: number } | null): void {
    const sky = ctx.createLinearGradient(0, 0, 0, BAR_TOP);
    sky.addColorStop(0, "#1a1328");
    sky.addColorStop(1, "#2a1a34");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, STAGE_W, BAR_TOP);
    ctx.fillStyle = "#17131f";
    ctx.fillRect(0, BAR_TOP, STAGE_W, BAR_H);
    ctx.fillStyle = "#352a44";
    ctx.fillRect(0, BAR_TOP, STAGE_W, 1);
    // Ícones de exemplo; o atingido pelo chute salta e amortece.
    ICONS.forEach((center, index) => {
      let dy = 0;
      if (bump && bump.index === index && bump.age >= 0 && bump.age < 300) {
        dy = -Math.round(8 * Math.exp(-bump.age / 90) * Math.abs(Math.cos(bump.age / 40)));
      }
      ctx.fillStyle = "#262034";
      ctx.fillRect(center - 14, BAR_TOP + 10 + dy, 28, 28);
      ctx.fillStyle = ICON_COLORS[index] ?? "#888";
      ctx.fillRect(center - 8, BAR_TOP + 16 + dy, 16, 16);
      if (index < 3) {
        ctx.fillStyle = "#e8dff0";
        ctx.fillRect(center - 4, BAR_TOP + 43, 8, 2);
      }
    });
    ctx.fillStyle = "#6a5a80";
    ctx.beginPath();
    ctx.arc((ICONS[0] ?? 260) - 40, BAR_TOP + 24, 9, 0, 7);
    ctx.fill();
    refreshClock();
    ctx.fillStyle = "#b9aac6";
    ctx.font = "12px sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(clock.time, STAGE_W - 14, BAR_TOP + 22);
    ctx.fillText(clock.date, STAGE_W - 14, BAR_TOP + 38);
    ctx.textAlign = "left";
  }

  /** Copia um quadro para o palco com os pés em `x` e `feetY`; espelha em torno dos pés quando `flip`.
   * @param ctx Contexto do palco.
   * @param image Folha ou tira de origem.
   * @param box Célula de origem (x, y, largura, altura).
   * @param feet Coluna dos pés dentro da célula.
   * @param x Posição dos pés no palco.
   * @param feetY Linha dos pés no palco.
   * @param scale Ampliação.
   * @param flip Espelhar.
   */
  function blit(ctx: CanvasRenderingContext2D, image: CanvasImageSource, box: [number, number, number, number], feet: number, x: number, feetY: number, scale: number, flip: boolean): void {
    ctx.save();
    ctx.translate(Math.round(x), 0);
    if (flip) ctx.scale(-1, 1);
    ctx.drawImage(image, box[0], box[1], box[2], box[3], -feet * scale, feetY - box[3] * scale, box[2] * scale, box[3] * scale);
    ctx.restore();
  }

  /** Desenha o palco no instante `t` do plano.
   * @param t Instante, em ms.
   */
  function drawPatrol(t: number): void {
    if (!context || !plan || form === null) return;
    const ctx = context;
    const human = form === "humana";
    const sheet = sheets[form];
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, STAGE_W, STAGE_H);
    const pose = poseAt(plan, t);
    let bump: { index: number; age: number } | null = null;
    // Procura o impacto de um chute: o ícone atingido salta por 300 ms depois do ponto de impacto.
    for (const seg of plan.segs) {
      if (seg.bump !== undefined && seg.bump >= 0) {
        const hit = seg.t0 + (seg.peak ?? 0.5) * seg.dur;
        if (t >= hit && t < hit + 320) bump = { index: seg.bump, age: t - hit };
      }
    }
    drawBar(ctx, bump);
    const scale = prefs.scale;
    // Imp: segue a Succubus um instante depois, do lado oposto ao que ela olha.
    if (prefs.imp && impIdle && impMove) {
      const behind = poseAt(plan, Math.max(0, t - IMP_DELAY_MS));
      const before = poseAt(plan, Math.max(0, t - IMP_DELAY_MS - 120));
      const edge = 34 * scale;
      const clamp = (value: number): number => Math.max(edge, Math.min(STAGE_W - edge, value));
      const xi = clamp(behind.x - behind.dir * 46 * scale);
      const xb = clamp(before.x - before.dir * 46 * scale);
      const moving = Math.abs(xi - xb) > 0.4;
      const strip = moving ? impMove : impIdle;
      const count = moving ? 8 : 10;
      const frame = Math.floor(t / (moving ? 80 : 110)) % count;
      // O sprite olha para a esquerda: espelha ao ir para a direita; parado, olha para a Succubus.
      blit(ctx, strip, [frame * IMP_CELL, 0, IMP_CELL, IMP_CELL], IMP_CELL / 2, xi, BAR_TOP, scale, moving ? xi > xb : behind.x > xi);
    }
    const frames = flatFrames(pose.clip, human);
    const cell = frames?.[pose.frame];
    if (cell) {
      blit(ctx, sheet, [cell.col * CELL_W, cell.row * CELL_H, CELL_W, CELL_H], FEET_X, pose.x, BAR_TOP + pose.y, scale, pose.dir > 0);
    }
    const total = pose.clip.frames.reduce((sum, count) => sum + count, 0);
    patrolInfo.textContent = `${pose.clip.label} · linha${pose.clip.rows.length > 1 ? "s" : ""} ${pose.clip.rows.join("+")} · ${total} quadros × ${pose.clip.ms} ms`;
  }

  /** Desenha os cartões da galeria no instante `now`.
   * @param now Relógio do navegador, em ms.
   */
  function drawGallery(now: number): void {
    if (form === null) return;
    const human = form === "humana";
    const sheet = sheets[form];
    for (const { clip: item, canvas: thumb } of cards) {
      const ctx = thumb.getContext("2d");
      if (!ctx) continue;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, CELL_W, CELL_H);
      const frames = flatFrames(item, human);
      if (!frames) continue;
      const cell = frames[Math.floor(now / item.ms) % frames.length];
      if (cell) ctx.drawImage(sheet, cell.col * CELL_W, cell.row * CELL_H, CELL_W, CELL_H, 0, 0, CELL_W, CELL_H);
    }
  }

  /** Desenha tudo uma vez (usado com movimento reduzido e ao mudar uma opção). */
  function redraw(): void {
    if (form === null || !plan) return;
    const now = performance.now();
    const total = plan.total > 0 ? plan.total : 1;
    drawPatrol(allowsMotion() ? (((now - startedAt) * prefs.speed) % total) : 0);
    drawGallery(allowsMotion() ? now : 0);
  }

  /** Um passo do laço; para sozinho quando a aba some ou o movimento é reduzido. */
  function loop(): void {
    frameHandle = 0;
    if (!active || document.hidden || form === null || !plan) return;
    redraw();
    if (allowsMotion()) frameHandle = requestAnimationFrame(loop);
  }

  /** Reinicia o laço se ele estiver parado. */
  function wake(): void {
    if (!active || frameHandle || form === null) return;
    frameHandle = requestAnimationFrame(loop);
  }

  /** Mostra ou esconde o conteúdo conforme exista forma nascida. */
  function syncVisibility(): void {
    galleryCard.hidden = form === null;
  }

  /** Guarda e aplica uma mudança de preferência. */
  function changed(): void {
    writePrefs(prefs);
    speedValue.textContent = `${prefs.speed.toFixed(1).replace(".", ",")}×`;
    syncButtons();
  }

  scaleSelect.addEventListener("change", () => {
    const value = Number(scaleSelect.value);
    prefs.scale = value === 1 || value === 3 ? value : 2;
    changed();
    rebuild();
    redraw();
  });
  speedInput.addEventListener("input", () => {
    prefs.speed = Number(speedInput.value) / 100;
    changed();
  });
  impCheck.input.addEventListener("change", () => { prefs.imp = impCheck.input.checked; changed(); redraw(); });
  scenesCheck.input.addEventListener("change", () => {
    prefs.scenes = scenesCheck.input.checked;
    changed();
    rebuild();
    redraw();
  });
  autoButton.addEventListener("click", () => {
    mode = "patrulha";
    changed();
    rebuild();
    redraw();
  });
  newButton.addEventListener("click", () => {
    seed = (seed * 7 + 13) % 9973;
    mode = "patrulha";
    changed();
    rebuild();
    redraw();
    wake();
  });

  // O Imp é opcional: carrega em segundo plano e o palco o inclui quando chegar.
  void Promise.all([loadOptionalImage("./pets/imp-idle.png"), loadOptionalImage("./pets/imp-move.png")]).then(([idle, move]) => {
    impIdle = idle;
    impMove = move;
    redraw();
  });
  changed();
  syncVisibility();

  return {
    patrolBody,
    galleryCard,
    setForm(next: PetFormId | null): void {
      if (next === form) return;
      form = next;
      syncVisibility();
      syncButtons();
      rebuild();
      redraw();
      wake();
    },
    setActive(next: boolean): void {
      active = next;
      if (!next) {
        if (frameHandle) cancelAnimationFrame(frameHandle);
        frameHandle = 0;
        return;
      }
      rebuild();
      wake();
    },
  };
}
