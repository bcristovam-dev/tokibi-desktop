import { CELL_H, PET_CLIPS, PET_LEVELS, type PetClip } from "./components/pets-catalog";
import { desktopPetFormIndex, readDeckPetDisplayState, readPetsState } from "./components/pets-state";
import { loadPetAssets, PetStage, type PetAssets } from "./components/pets-stage";
import { drawFx, FORM_FX, type FormFx, fxDuration, fxFrame, HIT_REACH, loadFxLibrary, type FxLibrary, type FxRow } from "./taskbar-pet-fx";

/** Pixels CSS por pixel nativo da arte (a folha da Succubus é 156 x 72 por célula; 1 = a Succubus com ~60 px de altura, do tamanho dos ícones). */
const SCALE = 1;
/** Velocidades em pixels nativos por segundo (as mesmas da prévia da barra de tarefas). */
const SPEED: Readonly<Record<string, number>> = { andar: 36, correr: 90 };
/** Quanto a Succubus passa do trecho que percorre, por animação (pixels nativos). Ataques com chicote abrem mais. */
const PAD_WIDE = 84;
const PAD_NARROW = 40;
/** Quadros por segundo do desenho (as folhas usam 70 a 160 ms por quadro). */
const FRAME_MS = 66;
/** Folga, em pixels nativos, que ela mantém das pontas do trecho dos ícones (o corpo tem ~40 de largura). */
const EDGE_MARGIN = 28;
/** Altura do canvas em pixels nativos: a Succubus (72) mais o espaço para os efeitos de 128 px, cujos pés ficam a 104 px do topo. */
const CANVAS_H = 108;
/** Caixa em pixels do canvas. */
interface Box {
  l: number;
  t: number;
  r: number;
  b: number;
}
/** Transparência mínima (0 a 255) para um pixel contar como "desenhado" no recorte. */
const ALPHA_MIN = 12;
/** Vão (colunas) que ainda mantém duas partes na mesma caixa. */
const RUN_GAP = 18;
/** Folga do recorte em volta do desenhado, para o movimento até o próximo envio não ser cortado. */
const PAD_X = 12;
const PAD_Y = 4;
/** Intervalo mínimo entre dois envios do recorte (ms). */
const SEND_MIN_MS = 100;
/** Só encolhe o recorte depois desse tempo sem trocar (evita reaplicar a região da janela a cada quadro). */
const SHRINK_MS = 700;
/** Folga extra ao crescer o recorte (cobre o movimento até o próximo envio) e máximo de caixas (a janela aceita 64 no total, com as molduras). */
const GROW_X = 18;
const GROW_Y = 6;
const MAX_BOXES = 4;
/** Metade da largura de um efeito de 128 px, mais uma folga. */
const FX_HALF = 70;
/** Origem do projétil, à frente dela, e a altura dele acima dos pés. */
const SHOT_FROM = 40;
const SHOT_RISE = 44;
/** Duração do voo do projétil (ms) e quadro do golpe em que a arma "acerta" (as animações têm 70 ms por quadro). */
const SHOT_MS = 380;
const APEX_FRAME = 5;

/** Estado do pet que a barra precisa: forma (por nível), sono e corações. */
interface Snapshot {
  /** `-1` é o ovo; senão o índice em `PET_LEVELS`. */
  form: number;
  sleep: boolean;
  hearts: number;
}

/** Usa a forma do Pet do Desktop e preserva as reações a sono e corações do Deck. */
function readSnapshot(): Snapshot {
  const form = desktopPetFormIndex(readPetsState());
  const { sleep, hearts } = readDeckPetDisplayState();
  return { form, sleep, hearts };
}

/** Uma peça de efeito dentro de um passo. */
interface StepFx {
  name: string;
  /** `alvo`: no chão à frente dela; `ela`: sobre ela; `proj`: voa dela até o alvo. */
  kind: "alvo" | "ela" | "proj";
  /** Ms desde o começo do passo em que o efeito começa. */
  start: number;
  /** Duração da peça (no `proj`, a do voo). */
  dur: number;
  loop: boolean;
  /** Distância à frente dela (pixels nativos) do alvo. */
  reach: number;
}

/** Um passo da patrulha: uma animação, o trecho que ela percorre e quanto dura. */
interface Step {
  clip: string;
  /** Duração em ms. */
  ms: number;
  /** Posição dos pés no começo e no fim, em pixels nativos. */
  x0: number;
  x1: number;
  /** Para onde ela olha: `true` = direita. */
  right: boolean;
  /** Quanto o recorte clicável passa do trecho, à esquerda e à direita (pixels nativos). */
  padL: number;
  padR: number;
  /** Efeitos do passo; vazio quando ela só anda ou posa. */
  fx: readonly StepFx[];
  /** Duração da animação dela, em ms; passada essa hora ela volta a ficar parada (a menos que `loopClip`). */
  clipMs: number;
  /** A animação repete durante todo o passo (vitória, chamas, aura). */
  loopClip: boolean;
  /** Em que estado do pet o passo foi sorteado (muda quando ela dorme ou fica sem corações). */
  mode: "normal" | "sleep" | "weak";
}

/** Retângulo no sistema de coordenadas da janela, em pixels CSS. */
export interface PetRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Controle devolvido à janela da barra. */
export interface TaskbarPet {
  /**
   * Liga, desliga e dimensiona a Succubus.
   * @param enabled Preferência do usuário.
   * @param width Largura da barra em pixels CSS.
   * @param supported Falso nas barras laterais ou no topo, onde ela não anda.
   * @param range Trecho dos ícones (início e fim em pixels CSS) onde ela pode andar; sem ele vale a barra inteira.
   */
  sync(enabled: boolean, width: number, supported: boolean, range?: readonly [number, number]): void;
  /**
   * Recortes visíveis e clicáveis agora, colados no que está desenhado (a Succubus e cada efeito), na janela, em pixels CSS.
   * Vazio se ela não aparece; fora deles o clique atravessa.
   */
  rects(): PetRect[];
}

/** Duração de uma animação inteira, em ms. */
function clipMs(clip: PetClip): number {
  return clip.rows.reduce((total, row) => total + row.frames * row.ms, 0);
}

/**
 * Coloca a Succubus andando em cima da barra de tarefas.
 * @param host Faixa da barra (o canvas fica logo acima dos controles do Explorer).
 * @param onRegion Pede ao Core que refaça o recorte clicável quando o trecho dela muda.
 */
export function mountTaskbarPet(host: HTMLElement, onRegion: () => void): TaskbarPet {
  const canvas = document.createElement("canvas");
  canvas.className = "taskbar-pet";
  canvas.setAttribute("aria-hidden", "true");
  canvas.hidden = true;
  host.append(canvas);
  // `willReadFrequently`: a cada quadro lemos os pixels para recortar a janela só em volta do que foi desenhado.
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return { sync: () => {}, rects: () => [] };
  const ctx: CanvasRenderingContext2D = context;
  ctx.imageSmoothingEnabled = false;

  let wantOn = false;
  let ready = false;
  let loading = false;
  let assets: PetAssets | undefined;
  let library: FxLibrary | null = null;
  let clipDone = false;
  let stage: PetStage | undefined;
  let snapshotAt = -1000;
  let widthNative = 0;
  /** Trecho dos ícones (pixels nativos) onde ela pode andar. */
  let rangeNative: [number, number] = [0, 0];
  let snapshot = readSnapshot();
  let shownForm = -2;
  let step: Step | undefined;
  let stepAt = 0;
  let lastX = 0;
  let lastRight = true;
  let raf = 0;
  let lastFrame = 0;
  let lastTime = 0;
  let visibleRects: PetRect[] = [];
  /** Caixas (pixels do canvas) já enviadas ao Core, com a folga. */
  let sentBoxes: Box[] = [];
  let lastSend = 0;

  const clipById = (id: string): PetClip | undefined => PET_CLIPS.find((clip) => clip.id === id);

  /** Efeitos da forma atual (ou vazio sem a biblioteca). */
  function formFx(): FormFx | null {
    return library ? (FORM_FX[snapshot.form] ?? null) : null;
  }

  /** Filtra os nomes que existem na biblioteca. */
  function present(names: readonly string[]): string[] {
    const lib = library;
    return lib ? names.filter((name) => lib.meta[name]) : [];
  }

  /** Limites do passeio (pixels nativos): o trecho dos ícones, menos a folga das pontas. */
  function walkBounds(): [number, number] {
    const left = Math.max(0, Math.min(rangeNative[0], widthNative));
    const right = Math.max(left, Math.min(rangeNative[1], widthNative));
    const min = left + EDGE_MARGIN;
    const max = right - EDGE_MARGIN;
    if (max - min >= 20) return [min, max];
    const mid = (left + right) / 2;
    return [mid - 10, mid + 10];
  }

  /** Sorteia o próximo passo a partir de onde ela está. */
  function nextStep(): Step {
    const [min, max] = walkBounds();
    const x = Math.max(min, Math.min(max, lastX));
    const hearts = snapshot.hearts;
    const still = (clip: string, mode: Step["mode"]): Step => ({
      clip, ms: 8000, x0: x, x1: x, right: lastRight, padL: PAD_NARROW, padR: PAD_NARROW, fx: [], clipMs: 0, loopClip: true, mode,
    });
    if (snapshot.sleep) return still("dormir", "sleep");
    if (hearts === 0) return still("fraca", "weak");
    const right0 = lastRight;
    const meta = (name: string) => (library as FxLibrary).meta[name];
    const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)] as T;
    /** Passo parado no lugar (x0 = x1). */
    const place = (id: string, fixedMs: number | null, extra: Partial<Step> = {}): Step => {
      const clip = clipById(id);
      const clipLen = clip ? clipMs(clip) : 1000;
      const wide = id === "chicote" ? PAD_WIDE : PAD_NARROW;
      return {
        clip: id, ms: fixedMs ?? clipLen, x0: x, x1: x, right: right0, padL: wide, padR: wide, fx: [], clipMs: clipLen, loopClip: false, mode: "normal", ...extra,
      };
    };
    const walk = (id: "andar" | "correr"): Step => {
      let right = Math.random() < 0.5;
      const dist = (id === "andar" ? 50 : 90) + Math.random() * (id === "andar" ? 130 : 160);
      // Vira para o lado com espaço; perto de uma ponta ela só pode ir para dentro.
      if (right && x + dist > max) right = false;
      else if (!right && x - dist < min) right = true;
      const x1 = Math.max(min, Math.min(max, x + (right ? dist : -dist)));
      const real = Math.max(10, Math.abs(x1 - x));
      return { clip: id, ms: (real / SPEED[id]) * 1000, x0: x, x1, right, padL: PAD_NARROW, padR: PAD_NARROW, fx: [], clipMs: 0, loopClip: true, mode: "normal" };
    };
    /** Recorte maior do lado para onde ela olha, onde o alvo e o projétil aparecem. */
    const reachPads = (reach: number): Pick<Step, "padL" | "padR"> => {
      const far = reach + FX_HALF;
      return right0 ? { padL: FX_HALF, padR: far } : { padL: far, padR: FX_HALF };
    };
    /** Golpe do chicote com um efeito no alvo, no quadro do golpe. */
    const attack = (): Step => {
      const names = present(formFx()?.hits ?? []);
      if (names.length === 0) return place("chicote", null);
      const name = pick(names);
      const clip = clipById("chicote");
      const dur = fxDuration(meta(name));
      const clipLen = clip ? clipMs(clip) : 980;
      const apex = (clip?.rows[0]?.ms ?? 70) * APEX_FRAME;
      const start = Math.max(0, apex - 0.2 * dur);
      return place("chicote", Math.max(clipLen, start + dur) + 250, {
        ...reachPads(HIT_REACH),
        fx: [{ name, kind: "alvo", start, dur, loop: false, reach: HIT_REACH }],
      });
    };
    /** Especial: projétil que voa até o alvo e explode, ou só o efeito no alvo. */
    const special = (): Step => {
      const lib = library;
      const combos = lib ? (formFx()?.specials ?? []).filter((s) => lib.meta[s.hit] && (!s.shot || lib.meta[s.shot])) : [];
      const clip = clipById("especial");
      if (combos.length === 0 || !clip) return place("parado", 2000 + Math.random() * 3000);
      const combo = pick(combos);
      const apex = (clip.rows[0]?.ms ?? 70) * APEX_FRAME;
      const parts: StepFx[] = [];
      let hitFrom = apex;
      if (combo.shot) {
        parts.push({ name: combo.shot, kind: "proj", start: apex, dur: SHOT_MS, loop: true, reach: combo.reach });
        hitFrom = apex + SHOT_MS;
      }
      const dur = fxDuration(meta(combo.hit));
      const start = Math.max(0, hitFrom - combo.pico * dur);
      parts.push({ name: combo.hit, kind: "alvo", start, dur, loop: false, reach: combo.reach });
      return place("especial", Math.max(clipMs(clip), start + dur) + 250, { ...reachPads(combo.reach), fx: parts });
    };
    /** Comemora com chuva de pétalas, lótus ou cálice. */
    const celebrate = (): Step => {
      const names = present(formFx()?.celebrate ?? []);
      if (names.length === 0) return place("vitoria", null);
      const name = pick(names);
      const dur = fxDuration(meta(name));
      return place("vitoria", dur + 150, {
        padL: FX_HALF, padR: FX_HALF, loopClip: true,
        fx: [{ name, kind: "ela", start: 0, dur, loop: false, reach: 0 }],
      });
    };
    /** Em chamas (formas que têm um efeito para isso). */
    const burn = (): Step => {
      const names = present(formFx()?.burn ?? []);
      if (names.length === 0) return place("parado", 2000 + Math.random() * 3000);
      const name = pick(names);
      const dur = fxDuration(meta(name));
      return place("chamas", dur + 200, {
        padL: FX_HALF, padR: FX_HALF, loopClip: true,
        fx: [{ name, kind: "ela", start: 0, dur, loop: true, reach: 0 }],
      });
    };
    /** Parada com a aura da forma por alguns segundos. */
    const aura = (): Step => {
      const sets = (formFx()?.auras ?? []).map((set) => present(set)).filter((set) => set.length > 0);
      if (sets.length === 0) return place("parado", 2000 + Math.random() * 3000);
      const names = pick(sets);
      const ms = 4500 + Math.random() * 2500;
      return place("parado", ms, {
        padL: FX_HALF, padR: FX_HALF, loopClip: true,
        fx: names.map((name) => ({ name, kind: "ela" as const, start: 0, dur: ms, loop: true, reach: 0 })),
      });
    };
    const roll = Math.random();
    if (roll < 0.22) return place("parado", 2000 + Math.random() * 3500, { loopClip: true });
    if (roll < 0.5) return walk("andar");
    if (roll < 0.6) return walk("correr");
    if (roll < 0.72) return attack();
    if (roll < 0.78) return special();
    if (roll < 0.84) return celebrate();
    if (roll < 0.88) return place("saborear", null);
    if (roll < 0.92) return place("descanso", 3500);
    if (roll < 0.97) return aura();
    return burn();
  }

  /** Começa o passo `next` e avisa o Core do novo trecho clicável. */
  function begin(next: Step, now: number): void {
    step = next;
    stepAt = now;
    lastRight = next.right;
    clipDone = false;
    stage?.setClip(next.clip);
    stage?.setFlip(next.right);
    stage?.setDim(snapshot.sleep || snapshot.hearts === 0);
  }

  /** Zera os recortes e avisa o Core (a Succubus sumiu ou foi desligada). */
  function clearRects(): void {
    sentBoxes = [];
    if (visibleRects.length === 0) return;
    visibleRects = [];
    onRegion();
  }

  /** Une caixas que se tocam (ou ficam a menos de 16 px) e, se ainda passar de `MAX_BOXES`, funde as mais próximas. */
  function mergeBoxes(boxes: readonly Box[]): Box[] {
    const list = boxes.map((b) => ({ ...b })).sort((a, b) => a.l - b.l);
    const out: Box[] = [];
    for (const b of list) {
      const last = out[out.length - 1];
      if (last && b.l <= last.r + 16) {
        last.r = Math.max(last.r, b.r);
        last.t = Math.min(last.t, b.t);
        last.b = Math.max(last.b, b.b);
      } else {
        out.push(b);
      }
    }
    while (out.length > MAX_BOXES) {
      let best = 0;
      let gapMin = Infinity;
      for (let i = 0; i < out.length - 1; i += 1) {
        const gap = (out[i + 1] as Box).l - (out[i] as Box).r;
        if (gap < gapMin) { gapMin = gap; best = i; }
      }
      const a = out[best] as Box;
      const c = out[best + 1] as Box;
      out.splice(best, 2, { l: a.l, t: Math.min(a.t, c.t), r: Math.max(a.r, c.r), b: Math.max(a.b, c.b) });
    }
    return out;
  }

  /**
   * Mede o que foi desenhado e recorta a janela só em volta disso: o corpo da Succubus e cada efeito,
   * sem a faixa vazia no meio. Só avisa o Core quando algo sai das caixas já enviadas (ou sobram caixas grandes demais).
   */
  function measure(time: number, current: Step): void {
    const left = Math.max(0, Math.floor(Math.min(current.x0, current.x1) - current.padL - 24));
    const right = Math.min(canvas.width, Math.ceil(Math.max(current.x0, current.x1) + current.padR + 24));
    const width = right - left;
    if (width <= 0) return;
    const needed: Box[] = [];
    try {
      const data = ctx.getImageData(left, 0, width, canvas.height).data;
      let runStart = -1;
      let gap = 0;
      let top = canvas.height;
      let bottom = -1;
      // Percorre as colunas: um trecho com pixels visíveis vira uma caixa; vãos pequenos não separam.
      for (let column = 0; column <= width; column += 1) {
        let colTop = -1;
        let colBottom = -1;
        if (column < width) {
          for (let row = 0; row < canvas.height; row += 1) {
            if ((data[(row * width + column) * 4 + 3] as number) > ALPHA_MIN) {
              if (colTop < 0) colTop = row;
              colBottom = row;
            }
          }
        }
        if (colTop >= 0) {
          if (runStart < 0) runStart = column;
          gap = 0;
          top = Math.min(top, colTop);
          bottom = Math.max(bottom, colBottom);
        } else if (runStart >= 0) {
          gap += 1;
          if (gap > RUN_GAP || column === width) {
            needed.push({ l: left + runStart, t: top, r: left + column - gap + 1, b: bottom + 1 });
            runStart = -1;
            top = canvas.height;
            bottom = -1;
            gap = 0;
          }
        }
      }
    } catch {
      // Sem leitura de pixels (canvas "sujo"): cai para a faixa do passo, só na altura do sprite.
      needed.push({ l: left, t: canvas.height - CELL_H, r: right, b: canvas.height });
    }
    if (needed.length === 0) {
      clearRects();
      return;
    }
    const padded = needed.map((box) => ({
      l: Math.max(0, box.l - PAD_X), t: Math.max(0, box.t - PAD_Y), r: Math.min(canvas.width, box.r + PAD_X), b: Math.min(canvas.height, box.b + PAD_Y),
    }));
    // Junta caixas vizinhas e limita a quantidade (muitas partículas soltas viravam dezenas de caixas, e a janela recusa mais de 64 recortes).
    const merged = mergeBoxes(padded);
    const covered = needed.every((box) => sentBoxes.some((sent) => sent.l <= box.l && sent.r >= box.r && sent.t <= box.t && sent.b >= box.b));
    const area = (boxes: readonly Box[]): number => boxes.reduce((total, box) => total + (box.r - box.l) * (box.b - box.t), 0);
    // Caixas enviadas que ficaram grandes demais (o efeito acabou) também são trocadas, para não sobrar uma área morta.
    const bloated = area(sentBoxes) > 1.8 * area(merged) + 600;
    if (covered && !(bloated && time - lastSend >= SHRINK_MS)) return;
    if (time - lastSend < SEND_MIN_MS) return;
    lastSend = time;
    // Ao crescer, já manda com folga para não reaplicar a região a cada quadro.
    const send = covered ? merged : mergeBoxes(merged.map((b) => ({
      l: Math.max(0, b.l - GROW_X), t: Math.max(0, b.t - GROW_Y), r: Math.min(canvas.width, b.r + GROW_X), b: Math.min(canvas.height, b.b + GROW_Y),
    })));
    sentBoxes = send;
    const box = canvas.getBoundingClientRect();
    visibleRects = send.map((p) => ({
      left: box.left + p.l * SCALE, right: box.left + p.r * SCALE, top: box.top + p.t * SCALE, bottom: box.top + p.b * SCALE,
    }));
    onRegion();
  }

  /** Desenha um quadro e passa ao próximo passo quando o atual termina. */
  function frame(time: number): void {
    raf = 0;
    if (!ready || !stage || canvas.hidden) return;
    raf = window.requestAnimationFrame(frame);
    if (time - lastFrame < FRAME_MS) return;
    const dt = lastTime ? Math.min(200, time - lastTime) : FRAME_MS;
    lastFrame = time;
    lastTime = time;
    // O estado do pet pode mudar no app (dormiu, evoluiu); confere uma vez por segundo.
    if (time - snapshotAt >= 1000) {
      snapshotAt = time;
      snapshot = readSnapshot();
    }
    if (snapshot.form < 0) {
      shownForm = -2;
      step = undefined;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      clearRects();
      return;
    }
    if (snapshot.form !== shownForm) {
      shownForm = snapshot.form;
      stage.showForm(snapshot.form);
      step = undefined;
    }
    if (!step) begin(nextStep(), time);
    else if (time - stepAt >= step.ms || step.mode !== (snapshot.sleep ? "sleep" : snapshot.hearts === 0 ? "weak" : "normal")) {
      lastX = step.x1;
      begin(nextStep(), time);
    }
    const current = step as Step;
    const progress = current.ms > 0 ? Math.min(1, (time - stepAt) / current.ms) : 1;
    const x = current.x0 + (current.x1 - current.x0) * progress;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const elapsed = time - stepAt;
    stage.setFeetX(x);
    stage.tick(dt);
    // Golpes e especiais tocam uma vez; terminada a animação ela fica parada enquanto o efeito acaba.
    if (!clipDone && !current.loopClip && current.clipMs > 0 && elapsed >= current.clipMs) {
      clipDone = true;
      stage.setClip("parado");
    }
    drawStepFx(current, elapsed, x, ["ground", "behind"]);
    stage.draw();
    drawStepFx(current, elapsed, x, ["front", "glow"]);
    measure(time, current);
  }

  /** Desenha as camadas dos efeitos do passo no instante `elapsed`, com ela em `x` (pixels nativos). */
  function drawStepFx(current: Step, elapsed: number, x: number, rows: readonly FxRow[]): void {
    const lib = library;
    if (!lib || current.fx.length === 0) return;
    const dir = current.right ? 1 : -1;
    const feetY = CANVAS_H - 1;
    for (const part of current.fx) {
      const meta = lib.meta[part.name];
      if (!meta) continue;
      const t = elapsed - part.start;
      if (part.kind === "proj") {
        if (t < 0 || t >= part.dur) continue;
        const k = t / part.dur;
        const ax = x + dir * (SHOT_FROM + (part.reach - SHOT_FROM) * k);
        drawFx(ctx, lib, part.name, fxFrame(meta, t, true), rows, ax, feetY - SHOT_RISE, !current.right);
        continue;
      }
      const ax = part.kind === "alvo" ? x + dir * part.reach : x;
      drawFx(ctx, lib, part.name, fxFrame(meta, t, part.loop), rows, ax, feetY, current.right);
    }
  }

  /** Monta o palco com a largura atual do canvas. */
  function makeStage(): void {
    if (!assets) return;
    stage = new PetStage(null, assets, undefined, {
      target: ctx,
      width: canvas.width,
      height: CANVAS_H,
      feetX: 0,
      feetY: CANVAS_H - 1,
    });
    shownForm = -2;
    step = undefined;
    lastX = (walkBounds()[0] + walkBounds()[1]) / 2;
    ready = true;
  }

  /** Carrega as folhas uma vez; sem os arquivos (arte fora do Git) a Succubus simplesmente não aparece. */
  async function load(): Promise<void> {
    if (assets || loading) return;
    loading = true;
    try {
      assets = await loadPetAssets(PET_LEVELS[desktopPetFormIndex(readPetsState())]?.form);
      // Os efeitos são opcionais (arte fora do Git); sem eles ela só anda e posa.
      library = await loadFxLibrary();
      makeStage();
      if (wantOn && !canvas.hidden && !raf) raf = window.requestAnimationFrame(frame);
    } catch (error) {
      console.warn("Succubus da barra indisponível:", error);
    } finally {
      loading = false;
    }
  }

  return {
    sync(enabled, width, supported, range) {
      wantOn = enabled && supported;
      if (!wantOn) {
        const wasVisible = !canvas.hidden;
        canvas.hidden = true;
        window.cancelAnimationFrame(raf);
        raf = 0;
        step = undefined;
        sentBoxes = [];
        visibleRects = [];
        if (wasVisible) onRegion();
        return;
      }
      const native = Math.max(160, Math.floor(width / SCALE));
      const nextRange: [number, number] = range ? [range[0] / SCALE, range[1] / SCALE] : [0, native];
      if (Math.abs(nextRange[0] - rangeNative[0]) > 1 || Math.abs(nextRange[1] - rangeNative[1]) > 1) {
        rangeNative = nextRange;
        // Os ícones mudaram de lugar: ela escolhe um passo novo, dentro do trecho.
        step = undefined;
        lastX = Math.max(walkBounds()[0], Math.min(walkBounds()[1], lastX));
      }
      if (native !== widthNative || canvas.hidden) {
        widthNative = native;
        canvas.width = native;
        canvas.height = CANVAS_H;
        canvas.style.width = `${native * SCALE}px`;
        canvas.style.height = `${CANVAS_H * SCALE}px`;
        ctx.imageSmoothingEnabled = false;
        sentBoxes = [];
        // Largura nova: o palco é refeito para cobrir a barra inteira.
        if (assets) makeStage();
      }
      canvas.hidden = false;
      void load();
      if (ready && !raf) raf = window.requestAnimationFrame(frame);
    },
    rects() {
      return visibleRects;
    },
  };
}
