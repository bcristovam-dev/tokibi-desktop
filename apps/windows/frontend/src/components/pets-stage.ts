import {
  CELL_H,
  CELL_W,
  EGG,
  FEET_X,
  FEET_Y,
  FX_INFO,
  FX_LAYERS,
  PETS_ASSET_BASE,
  PET_CLIPS,
  PET_LEVELS,
  STAGE_FEET_X,
  STAGE_FEET_Y,
  STAGE_SIZE,
  type FxId,
  type FxLayer,
  type PetClip,
  type PetFormId,
} from "./pets-catalog";
import { EVOLUTIONS, type EvoSprite } from "./pets-evolutions";

/** Imagens carregadas da Succubus: folhas por forma e camadas dos efeitos do ovo. */
export interface PetAssets {
  sheets: Record<PetFormId, HTMLImageElement>;
  fx: Record<FxId, Record<FxLayer, HTMLImageElement>>;
}

/** Fases do palco: ovo em espera, clarão, ruptura, caixão, forma já nascida e cena de evolução. */
export type PetPhase = "ovo" | "flash" | "burst" | "caixao" | "forma" | "evolucao";

/** Foto do estado do palco que a interface usa para rótulos e botões. */
export interface PetStageInfo {
  phase: PetPhase;
  /** Fase de sinais do ovo: 0 calmo, 1 agitado, 2 prestes a nascer. */
  eggSigns: 0 | 1 | 2;
  /** Ato exibido: 0 espera, 1 transição, 2 A1, 3 A2, 4 A3, 5 A4 (ou forma nascida). */
  act: number;
  /** Índice da evolução em curso (0 a 3), ou -1 fora da cena de evolução. */
  evolution: number;
}

/**
 * Geometria e destino do palco. Os padrões (128 x 128, pés em 64 e 104, canvas próprio) são os da aba Pets;
 * o ESP32 Deck usa a grade da cena (160 x 107) e desenha direto sobre ela, com `target`.
 */
export interface PetStageOptions {
  /** Contexto onde desenhar; sem ele o palco usa o próprio canvas e limpa o quadro a cada `draw`. */
  target?: CanvasRenderingContext2D;
  /** Largura do palco em pixels (cobre as cenas de escurecimento e clarão). */
  width?: number;
  /** Altura do palco em pixels. */
  height?: number;
  /** Coluna onde ficam os pés da personagem. */
  feetX?: number;
  /** Linha onde ficam os pés da personagem. */
  feetY?: number;
}

/** Carrega uma imagem e rejeita se o arquivo estiver ausente ou corrompido.
 * @param file Nome do arquivo dentro de `PETS_ASSET_BASE`.
 * @returns Imagem decodificada, pronta para `drawImage`.
 */
function loadImage(file: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Falha ao carregar " + file));
    image.src = PETS_ASSET_BASE + file;
  });
}

/** Carrega todas as folhas e camadas necessárias; falha inteira se qualquer arquivo faltar.
 * @returns Conjunto de imagens usado pelo `PetStage`.
 */
export async function loadPetAssets(): Promise<PetAssets> {
  const forms: PetFormId[] = ["humana", "palida", "padrao", "roxa", "vermelha"];
  const effects: FxId[] = ["heartbeat", "orb", "coffin", "sigil", "wings", "eclipse", "rift", "pillar", "circle"];
  const sheetImages = await Promise.all(forms.map((form) => loadImage(`sheet-${form}.png`)));
  const sheets = {} as Record<PetFormId, HTMLImageElement>;
  // Associa cada folha carregada ao identificador da forma, na mesma ordem da lista.
  forms.forEach((form, index) => { sheets[form] = sheetImages[index] as HTMLImageElement; });
  const fx = {} as Record<FxId, Record<FxLayer, HTMLImageElement>>;
  // Carrega as 4 camadas de cada efeito em paralelo e monta o mapa efeito -> camada -> imagem.
  for (const effect of effects) {
    const layerImages = await Promise.all(FX_LAYERS.map((layer) => loadImage(`fx-${effect}-${layer}.png`)));
    const layers = {} as Record<FxLayer, HTMLImageElement>;
    FX_LAYERS.forEach((layer, index) => { layers[layer] = layerImages[index] as HTMLImageElement; });
    fx[effect] = layers;
  }
  return { sheets, fx };
}

/** Gerador pseudoaleatório determinístico (mulberry32) para o ruído da dissolução do coração.
 * @param seed Semente inteira; a mesma semente sempre produz a mesma sequência.
 * @returns Função que devolve o próximo número em [0, 1).
 */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** Ruído fixo (128 x 128) que decide, pixel a pixel, quando o coração some na ruptura. */
const DISSOLVE_NOISE: Float32Array = (() => {
  const random = seededRandom(7);
  const noise = new Float32Array(STAGE_SIZE * STAGE_SIZE);
  // Preenche cada pixel do palco com um valor fixo; termina ao cobrir toda a área.
  for (let index = 0; index < noise.length; index += 1) noise[index] = random();
  return noise;
})();

/** Limita um valor ao intervalo [min, max].
 * @param value Valor de entrada.
 * @param min Limite inferior.
 * @param max Limite superior.
 */
function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Hash estável usado para espalhar as brasas sem depender de `Math.random` (mesmo quadro, mesmo resultado).
 * @param seed Número de entrada (índice da brasa multiplicado por um fator).
 * @returns Valor em [0, 1).
 */
function hash(seed: number): number {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
}

/** Cria um canvas 2D sem suavização, usado como área temporária.
 * @param width Largura em pixels.
 * @param height Altura em pixels.
 */
function createLayer(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas 2D indisponível");
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

/** Matriz de Bayer 4 x 4 (valores 0 a 15) que decide quais pixels entram no tramado. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5] as const;

/** Uma camada de efeito a desenhar: qual efeito, qual quadro e, opcionalmente, o passo de dissolução. */
interface FxEntry {
  fx: FxId;
  frame: number;
  /** Passo (1..burstFrames) da dissolução; `undefined` desenha o quadro inteiro. */
  dissolve?: number;
  /** Intensidade (0..1) do clareamento aplicado só aos pixels do efeito; `undefined` não clareia. */
  lighten?: number;
  /** Cobertura (0..1) do tramado que mantém os pixels do efeito; `undefined` ou 1 desenha inteiro. */
  fade?: number;
}

/**
 * Palco de um pet: guarda o estado (ovo, ruptura, caixão, forma e animação) e desenha tudo em pixels inteiros
 * num canvas lógico de 128 x 128. Não agenda timers: quem usa chama `tick(dt)` e `draw()`.
 */
export class PetStage {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly dissolved = new Map<string, HTMLCanvasElement>();
  private phase: PetPhase = "ovo";
  /** Tempo, em ms, dentro da fase atual (ou, no ovo, acumulado para escolher o quadro do coração). */
  private phaseTime = 0;
  /** Tempo global acumulado, usado pelas brasas. */
  private globalTime = 0;
  private heartFrame = 0;
  private beats = 0;
  private holdMs = 0;
  private xp = 0;
  private formIndex = 0;
  private clipId = "parado";
  private flip = false;
  private showPet = true;
  private evoIndex = -1;
  private readonly tramas = new Map<string, HTMLCanvasElement>();
  /** Escurece só o pet (dormindo), sem mexer nos efeitos. */
  private dim = false;
  private tintArea: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null = null;
  /** Se `true` o palco desenha direto em `target` e não limpa o quadro nem mexe no CSS do canvas. */
  private readonly direct: boolean;
  private readonly width: number;
  private readonly height: number;
  private feetX: number;
  private readonly feetY: number;

  /**
   * @param canvas Canvas de 128 x 128 do palco; o chamador define o tamanho exibido por CSS. Pode ser `null` com `options.target`.
   * @param assets Imagens já carregadas por `loadPetAssets`; são somente leitura.
   * @param onPhase Chamada quando a fase muda (ex.: caixão terminou e o pet nasceu); pode ser `undefined`.
   * @param options Geometria e destino; os padrões servem à aba Pets.
   */
  constructor(
    private readonly canvas: HTMLCanvasElement | null,
    private readonly assets: PetAssets,
    private readonly onPhase?: (info: PetStageInfo) => void,
    options: PetStageOptions = {},
  ) {
    const context = options.target ?? canvas?.getContext("2d") ?? null;
    if (!context) throw new Error("Canvas 2D indisponível");
    context.imageSmoothingEnabled = false;
    this.ctx = context;
    this.direct = options.target !== undefined;
    this.width = options.width ?? STAGE_SIZE;
    this.height = options.height ?? STAGE_SIZE;
    this.feetX = options.feetX ?? STAGE_FEET_X;
    this.feetY = options.feetY ?? STAGE_FEET_Y;
  }

  /** Move os pés da personagem na horizontal (o deck anda com ela pelo cenário).
   * @param x Coluna dos pés em pixels inteiros do palco.
   */
  setFeetX(x: number): void {
    this.feetX = Math.round(x);
  }

  /** Escurece o pet (dormindo ou sem energia); os efeitos continuam com a cor própria.
   * @param value `true` aplica a sombra azulada.
   */
  setDim(value: boolean): void {
    this.dim = value;
  }

  /** Tempo, em ms, dentro da fase atual (o deck usa para saber quando uma animação única termina). */
  elapsed(): number {
    return this.phaseTime;
  }

  /** Progresso de XP do ovo (0 a 1); ao mudar de fase de sinais o ritmo da batida muda na hora.
   * @param value Valor de 0 a 1 (fora da faixa é limitado).
   */
  setXp(value: number): void {
    this.xp = Math.min(1, Math.max(0, value));
  }

  /** Mostra uma forma já nascida (por índice de `PET_LEVELS`) e cancela qualquer fase do ovo.
   * @param index Índice em `PET_LEVELS` (0 é a Humana, nível 1).
   */
  showForm(index: number): void {
    this.formIndex = Math.min(PET_LEVELS.length - 1, Math.max(0, index));
    this.enter("forma");
  }

  /** Volta ao ovo em espera, preservando o XP atual. */
  resetEgg(): void {
    this.heartFrame = 0;
    this.beats = 0;
    this.holdMs = 0;
    this.enter("ovo");
  }

  /** Dispara o nascimento (clarão, ruptura e caixão); ignora se não estiver no ovo. */
  hatch(): void {
    if (this.phase !== "ovo") return;
    this.enter("flash");
  }

  /** Toca a cena de evolução da forma atual para a seguinte; ignora se não estiver numa forma com próxima.
   * @returns `true` quando a cena começou.
   */
  evolve(): boolean {
    const index = EVOLUTIONS.findIndex((scene) => scene.fromForm === this.formIndex);
    if (this.phase !== "forma" || index < 0) return false;
    this.evoIndex = index;
    this.enter("evolucao");
    return true;
  }

  /** Escolhe a animação da forma nascida.
   * @param clipId Identificador em `PET_CLIPS`; ids desconhecidos são ignorados.
   */
  setClip(clipId: string): void {
    if (!PET_CLIPS.some((clip) => clip.id === clipId)) return;
    this.clipId = clipId;
    this.phaseTime = 0;
  }

  /** Espelha o sprite (a arte original olha para a esquerda).
   * @param value `true` para virar o pet para a direita.
   */
  setFlip(value: boolean): void {
    this.flip = value;
  }

  /** Esconde ou mostra só o pet, deixando os efeitos do ovo visíveis.
   * @param value `false` mostra apenas o efeito.
   */
  setShowPet(value: boolean): void {
    this.showPet = value;
  }

  /** Indica se a forma atual tem a animação (a humana não tem todas as linhas).
   * @param clip Animação a conferir.
   */
  hasClip(clip: PetClip): boolean {
    const human = this.currentForm() === "humana";
    return clip.rows.every((row) => !human || row.humanRow !== null);
  }

  /** Foto do estado para a interface. */
  info(): PetStageInfo {
    let act = 0;
    if (this.phase === "flash" || this.phase === "burst") act = 1;
    else if (this.phase === "caixao") {
      const frame = Math.min(FX_INFO.coffin.frames - 1, Math.floor(this.phaseTime / EGG.coffinMs));
      act = (frame < 6 ? 1 : frame < 16 ? 2 : 3) + 1;
    } else if (this.phase === "forma") act = 5;
    else if (this.phase === "evolucao") {
      const progress = this.phaseTime / (EVOLUTIONS[this.evoIndex]?.duration ?? 1);
      act = progress < 0.25 ? 2 : progress < 0.55 ? 3 : progress < 0.8 ? 4 : 5;
    }
    return { phase: this.phase, eggSigns: this.eggSigns(), act, evolution: this.phase === "evolucao" ? this.evoIndex : -1 };
  }

  /** Avança o relógio do palco.
   * @param dt Milissegundos desde a última chamada (o chamador limita picos).
   */
  tick(dt: number): void {
    this.phaseTime += dt;
    this.globalTime += dt;
    if (this.phase === "ovo") this.advanceEgg(dt);
    else if (this.phase === "flash" && this.phaseTime >= EGG.flashFrames * EGG.flashMs) this.enter("burst");
    else if (this.phase === "burst" && this.phaseTime >= EGG.burstFrames * EGG.burstMs) this.enter("caixao");
    else if (this.phase === "caixao" && this.phaseTime >= FX_INFO.coffin.frames * EGG.coffinMs) {
      this.formIndex = 0;
      this.enter("forma");
    } else if (this.phase === "evolucao") {
      const scene = EVOLUTIONS[this.evoIndex];
      // Ao fim da cena o pet passa a valer como a forma seguinte, em Parada.
      if (!scene || this.phaseTime >= scene.duration) {
        this.formIndex = scene ? scene.toForm : this.formIndex;
        this.clipId = "parado";
        this.enter("forma");
      }
    }
  }

  /** Desenha o quadro atual; chame depois de `tick`. */
  draw(): void {
    const ctx = this.ctx;
    ctx.globalCompositeOperation = "source-over";
    if (!this.direct) ctx.clearRect(0, 0, this.width, this.height);
    if (this.phase === "ovo") {
      if (this.canvas && !this.direct) this.canvas.style.filter = `brightness(${(1 + 0.5 * this.xp).toFixed(2)})`;
      const shake = this.eggSigns() === 2 ? this.shakeOffset() : 0;
      ctx.save();
      ctx.translate(shake, 0);
      this.drawEntries([{ fx: "heartbeat", frame: this.heartFrame }], null);
      ctx.restore();
      this.drawEmbers();
      return;
    }
    if (this.canvas && this.canvas.style.filter) this.canvas.style.filter = "";
    if (this.phase === "evolucao") {
      this.drawEvolution();
      return;
    }
    if (this.phase === "flash") {
      const step = Math.min(EGG.flashFrames - 1, Math.floor(this.phaseTime / EGG.flashMs));
      this.drawEntries([{ fx: "heartbeat", frame: EGG.heartPeak, lighten: step === 0 ? 0.35 : 0.7 }], null);
    } else if (this.phase === "burst") {
      const step = Math.min(EGG.burstFrames - 1, Math.floor(this.phaseTime / EGG.burstMs));
      this.drawEntries(
        [
          { fx: "heartbeat", frame: EGG.heartPeak, dissolve: step + 1 },
          { fx: "orb", frame: step },
        ],
        null,
      );
    } else if (this.phase === "caixao") {
      const frame = Math.min(FX_INFO.coffin.frames - 1, Math.floor(this.phaseTime / EGG.coffinMs));
      const entries: FxEntry[] = [{ fx: "coffin", frame }];
      // Nos primeiros quadros o caixão sobe ainda sobre a poça da orbe de sangue.
      if (frame < EGG.orbOverlap) entries.unshift({ fx: "orb", frame: EGG.burstFrames + frame });
      this.drawEntries(entries, frame >= EGG.revealStart ? this.revealTop(frame) : null);
    } else {
      this.drawFormFrame();
    }
  }

  /** Muda de fase e zera o relógio da fase; avisa a interface.
   * @param phase Nova fase.
   */
  private enter(phase: PetPhase): void {
    this.phase = phase;
    this.phaseTime = 0;
    this.onPhase?.(this.info());
  }

  /** Forma atual (folha) conforme o índice em `PET_LEVELS`. */
  private currentForm(): PetFormId {
    return (PET_LEVELS[this.formIndex] ?? PET_LEVELS[0] as (typeof PET_LEVELS)[number]).form;
  }

  /** Fase de sinais do ovo conforme o XP: 0 até 33 %, 1 até 66 %, 2 acima. */
  private eggSigns(): 0 | 1 | 2 {
    return this.xp < 1 / 3 ? 0 : this.xp < 2 / 3 ? 1 : 2;
  }

  /** Avança o coração: ritmo da fase de sinais e a "batida que falha" na fase final.
   * @param dt Milissegundos desde o último passo.
   */
  private advanceEgg(dt: number): void {
    if (this.holdMs > 0) {
      this.holdMs -= dt;
      return;
    }
    const signs = this.eggSigns();
    const beatMs = EGG.beatMs[signs];
    const next = Math.floor(this.phaseTime / beatMs) % FX_INFO.heartbeat.frames;
    // Quando o quadro "dá a volta" uma batida terminou; na fase final, a cada 3 batidas o coração segura aberto.
    if (next < this.heartFrame) {
      this.beats += 1;
      if (signs === 2 && this.beats % 3 === 0) {
        this.holdMs = EGG.skipBeatMs;
        this.heartFrame = 0;
        this.phaseTime = 0;
        return;
      }
    }
    this.heartFrame = next;
  }

  /** Tremor horizontal de 1 px na fase final de sinais (alterna entre -1, 0 e 1). */
  private shakeOffset(): number {
    const step = Math.floor(this.globalTime / 40);
    if (step % 3 === 0) return 0;
    return step % 2 === 0 ? 1 : -1;
  }

  /** Brasas de 1 a 2 px sobem do círculo; a quantidade cresce com a fase de sinais (0, 6 ou 14). */
  private drawEmbers(): void {
    const signs = this.eggSigns();
    const count = signs === 0 ? 0 : signs === 1 ? 6 : 14;
    const ctx = this.ctx;
    const offX = this.feetX - STAGE_FEET_X;
    const offY = this.feetY - STAGE_FEET_Y;
    // Percorre cada brasa e calcula, a partir do tempo global, sua altura e cor; termina ao desenhar todas.
    for (let index = 0; index < count; index += 1) {
      const period = 900 + hash(index * 3.1) * 700;
      const phase = (this.globalTime + hash(index) * period) % period;
      const life = phase / period;
      const x = Math.round(36 + hash(index * 7.7) * 56 + Math.sin(life * 6 + index) * 2) + offX;
      const y = Math.round(100 - life * 62) + offY;
      const warm = hash(index) < 0.5;
      ctx.fillStyle = life < 0.5 ? (warm ? "#ff9a3c" : "#ffd070") : warm ? "#e0345a" : "#8a1b3a";
      const size = index % 3 === 0 ? 2 : 1;
      ctx.fillRect(x, y, size, size);
    }
  }

  /** Linha (em y) a partir da qual a humana já aparece durante o nascimento.
   * @param frame Quadro atual do caixão (>= `revealStart`).
   */
  private revealTop(frame: number): number {
    const progress = Math.min(1, (frame - EGG.revealStart + 1) / EGG.revealFrames);
    return Math.round(STAGE_FEET_Y - (STAGE_FEET_Y - 30) * progress);
  }

  /** Desenha as camadas de um ou mais efeitos na ordem do pack: chão, atrás, personagem, frente e brilho aditivo.
   * @param entries Efeitos e quadros a compor, de baixo para cima.
   * @param revealTop Linha a partir da qual a humana é mostrada; `null` esconde a personagem.
   */
  private drawEntries(entries: readonly FxEntry[], revealTop: number | null): void {
    const ctx = this.ctx;
    // Camadas abaixo da personagem, uma passada por efeito.
    for (const entry of entries) {
      this.drawLayer(entry, "ground");
      this.drawLayer(entry, "behind");
    }
    if (revealTop !== null && this.showPet) {
      ctx.save();
      ctx.beginPath();
      // `revealTop` vem em linhas do palco de 128; o recorte cobre toda a largura e vai até o fim do palco.
      const top = revealTop + (this.feetY - STAGE_FEET_Y);
      ctx.rect(-STAGE_SIZE * 4, top, STAGE_SIZE * 8 + this.width, Math.max(0, this.height - top));
      ctx.clip();
      this.drawSprite("humana", 0, 0, false);
      ctx.restore();
    }
    for (const entry of entries) this.drawLayer(entry, "front");
    for (const entry of entries) this.drawLayer(entry, "glow");
    ctx.globalCompositeOperation = "source-over";
  }

  /** Desenha uma camada de um efeito (com dissolução e clareamento opcionais).
   * @param entry Efeito, quadro e ajustes.
   * @param layer Camada a desenhar; `glow` usa mistura aditiva.
   */
  private drawLayer(entry: FxEntry, layer: FxLayer): void {
    const info = FX_INFO[entry.fx];
    const sx = (entry.frame % info.columns) * STAGE_SIZE;
    const sy = Math.floor(entry.frame / info.columns) * STAGE_SIZE;
    const ctx = this.ctx;
    ctx.globalCompositeOperation = layer === "glow" ? "lighter" : "source-over";
    const source = this.assets.fx[entry.fx][layer];
    // As células de 128 x 128 do efeito ficam com os pés em (64, 104) alinhados aos da personagem.
    const dx = this.feetX - STAGE_FEET_X;
    const dy = this.feetY - STAGE_FEET_Y;
    if (entry.fade !== undefined && entry.fade < 1) {
      const { canvas, ctx: layerCtx } = createLayer(STAGE_SIZE, STAGE_SIZE);
      layerCtx.drawImage(source, sx, sy, STAGE_SIZE, STAGE_SIZE, 0, 0, STAGE_SIZE, STAGE_SIZE);
      // `destination-out` apaga os pixels que o tramado não mantém (alfa continua 0 ou 255).
      layerCtx.globalCompositeOperation = "destination-out";
      layerCtx.drawImage(this.trama(1 - entry.fade, "#000000", true, STAGE_SIZE, STAGE_SIZE), 0, 0);
      ctx.drawImage(canvas, dx, dy);
    } else if (entry.dissolve !== undefined) {
      ctx.drawImage(this.dissolvedLayer(entry.fx, layer, entry.frame, entry.dissolve), dx, dy);
    } else if (entry.lighten !== undefined) {
      const { canvas, ctx: layerCtx } = createLayer(STAGE_SIZE, STAGE_SIZE);
      layerCtx.drawImage(source, sx, sy, STAGE_SIZE, STAGE_SIZE, 0, 0, STAGE_SIZE, STAGE_SIZE);
      // `source-atop` pinta só onde já há pixel, clareando o efeito sem desenhar fundo.
      layerCtx.globalCompositeOperation = "source-atop";
      layerCtx.fillStyle = `rgba(255, 140, 140, ${entry.lighten})`;
      layerCtx.fillRect(0, 0, STAGE_SIZE, STAGE_SIZE);
      ctx.drawImage(canvas, dx, dy);
    } else {
      ctx.drawImage(source, sx, sy, STAGE_SIZE, STAGE_SIZE, dx, dy, STAGE_SIZE, STAGE_SIZE);
    }
  }

  /** Versão da camada com pixels removidos (alfa 0/255, de cima para baixo); guarda em cache por quadro e passo.
   * @param fx Efeito de origem.
   * @param layer Camada de origem.
   * @param frame Quadro de origem.
   * @param step Passo da dissolução (1 a `burstFrames`).
   */
  private dissolvedLayer(fx: FxId, layer: FxLayer, frame: number, step: number): HTMLCanvasElement {
    const key = `${fx}:${layer}:${frame}:${step}`;
    const cached = this.dissolved.get(key);
    if (cached) return cached;
    const info = FX_INFO[fx];
    const { canvas, ctx } = createLayer(STAGE_SIZE, STAGE_SIZE);
    ctx.drawImage(
      this.assets.fx[fx][layer],
      (frame % info.columns) * STAGE_SIZE,
      Math.floor(frame / info.columns) * STAGE_SIZE,
      STAGE_SIZE,
      STAGE_SIZE,
      0,
      0,
      STAGE_SIZE,
      STAGE_SIZE,
    );
    const image = ctx.getImageData(0, 0, STAGE_SIZE, STAGE_SIZE);
    const progress = (step / EGG.burstFrames) * 1.5;
    // Varre cada pixel e apaga os que o ruído marca como "já dissolvidos"; o topo some primeiro. Termina em 128 x 128 pixels.
    for (let y = 0; y < STAGE_SIZE; y += 1) {
      const threshold = progress - (1 - y / (STAGE_SIZE - 1)) * 0.5;
      for (let x = 0; x < STAGE_SIZE; x += 1) {
        const index = y * STAGE_SIZE + x;
        if ((DISSOLVE_NOISE[index] as number) <= threshold) image.data[index * 4 + 3] = 0;
      }
    }
    ctx.putImageData(image, 0, 0);
    this.dissolved.set(key, canvas);
    return canvas;
  }

  /** Desenha o pet nascido na animação atual. */
  private drawFormFrame(): void {
    if (!this.showPet) return;
    const clip = PET_CLIPS.find((candidate) => candidate.id === this.clipId) ?? (PET_CLIPS[0] as PetClip);
    const form = this.currentForm();
    const human = form === "humana";
    const usable = this.hasClip(clip) ? clip : (PET_CLIPS[0] as PetClip);
    let cycle = 0;
    // Soma a duração de todas as linhas da animação para saber o tamanho do ciclo (termina nas linhas da lista).
    for (const row of usable.rows) cycle += row.frames * row.ms;
    // Animação com `hold` toca uma vez e fica no último quadro; com `loopFrom` toca a entrada uma vez e repete só as linhas seguintes; as demais repetem.
    let position = usable.hold ? Math.min(this.phaseTime, cycle - 1) : this.phaseTime % cycle;
    if (usable.loopFrom !== undefined) {
      let lead = 0;
      for (const row of usable.rows.slice(0, usable.loopFrom)) lead += row.frames * row.ms;
      position = this.phaseTime < lead ? this.phaseTime : lead + ((this.phaseTime - lead) % (cycle - lead));
    }
    // Procura a linha e o quadro que correspondem ao instante atual; sai ao achar a linha cujo intervalo contém o instante.
    for (const row of usable.rows) {
      const span = row.frames * row.ms;
      if (position < span) {
        const sheetRow = human ? (row.humanRow as number) : row.demonRow;
        const step = Math.floor(position / row.ms);
        const frame = row.order ? (row.order[step] as number) : step;
        if (this.dim) this.drawTinted({ form, row: sheetRow, frame, dy: 0, tint: "dim" });
        else this.drawSprite(form, sheetRow, frame, this.flip);
        return;
      }
      position -= span;
    }
  }

  /** Copia um quadro da folha para o palco, com os pés ancorados em (64, 104).
   * @param form Folha a usar.
   * @param row Linha da folha.
   * @param frame Coluna (quadro) dentro da linha.
   * @param mirror `true` espelha em torno do centro do palco.
   * @param dy Deslocamento vertical em pixels inteiros (negativo sobe).
   * @param target Contexto de destino; o palco por padrão.
   */
  private drawSprite(form: PetFormId, row: number, frame: number, mirror: boolean, dy = 0, target: CanvasRenderingContext2D = this.ctx): void {
    const ctx = target;
    ctx.save();
    if (mirror) {
      // Espelha em torno da coluna dos pés, para a personagem continuar no mesmo lugar.
      ctx.translate(this.feetX * 2, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(
      this.assets.sheets[form],
      frame * CELL_W,
      row * CELL_H,
      CELL_W,
      CELL_H,
      this.feetX - FEET_X,
      this.feetY - FEET_Y + dy,
      CELL_W,
      CELL_H,
    );
    ctx.restore();
  }
  /** Tramado de pixels inteiros (alfa 0 ou 255) com a cobertura pedida; guardado em cache por nível e cor.
   * @param coverage Fração (0 a 1) dos pixels que entram.
   * @param color Cor `#rrggbb` dos pixels do tramado.
   * @param erase `true` devolve os pixels que NÃO entram (máscara para `destination-out`).
   * @param width Largura do tramado; o padrão cobre o palco todo.
   * @param height Altura do tramado; o padrão cobre o palco todo.
   */
  private trama(coverage: number, color: string, erase = false, width: number = this.width, height: number = this.height): HTMLCanvasElement {
    const level = Math.round(clamp(coverage, 0, 1) * 16);
    const key = `${color}:${level}:${erase ? 1 : 0}:${width}x${height}`;
    const cached = this.tramas.get(key);
    if (cached) return cached;
    const { canvas, ctx } = createLayer(width, height);
    const image = ctx.createImageData(width, height);
    const red = parseInt(color.slice(1, 3), 16);
    const green = parseInt(color.slice(3, 5), 16);
    const blue = parseInt(color.slice(5, 7), 16);
    // Pinta cada pixel conforme a matriz de Bayer: entra quando o valor é menor que o nível (ou o contrário na máscara).
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const inside = (BAYER[(y % 4) * 4 + (x % 4)] as number) < level;
        if (inside === erase) continue;
        const at = (y * width + x) * 4;
        image.data[at] = red;
        image.data[at + 1] = green;
        image.data[at + 2] = blue;
        image.data[at + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    this.tramas.set(key, canvas);
    return canvas;
  }

  /** Desenha o quadro atual da cena de evolução: escurecimento, efeitos, pet, faíscas e clarão. */
  private drawEvolution(): void {
    const scene = EVOLUTIONS[this.evoIndex];
    if (!scene) return;
    const ctx = this.ctx;
    const t = Math.min(this.phaseTime, scene.duration - 1);
    const dark = scene.darkness(t);
    if (dark > 0) ctx.drawImage(this.trama(dark, "#05030a"), 0, 0);
    const entries: FxEntry[] = [];
    // Escolhe o quadro e o tramado de entrada e saída de cada efeito ativo neste instante.
    for (const play of scene.fx) {
      if (t < play.start || t >= play.end) continue;
      const count = FX_INFO[play.fx].frames;
      const frame = play.loop
        ? Math.floor((t - play.start) / 80) % count
        : Math.min(count - 1, Math.floor(((t - play.start) / (play.end - play.start)) * count));
      const fadeIn = play.fadeIn > 0 ? clamp((t - play.start) / play.fadeIn, 0, 1) : 1;
      const fadeOut = play.fadeOut > 0 ? clamp((play.end - t) / play.fadeOut, 0, 1) : 1;
      entries.push({ fx: play.fx, frame, fade: Math.min(fadeIn, fadeOut) });
    }
    // Chão e atrás, depois o pet, depois frente e brilho aditivo.
    for (const entry of entries) {
      this.drawLayer(entry, "ground");
      this.drawLayer(entry, "behind");
    }
    ctx.globalCompositeOperation = "source-over";
    if (this.showPet) this.drawEvoSprite(scene.sprite(t));
    for (const entry of entries) this.drawLayer(entry, "front");
    for (const entry of entries) this.drawLayer(entry, "glow");
    ctx.globalCompositeOperation = "source-over";
    if (scene.sparks && t >= scene.sparks.start && t < scene.sparks.end) this.drawSparks(scene.sparks, t);
    // Clarão em tramado: metade, tudo, metade (a troca de folha acontece no terço do meio).
    for (const flash of scene.flashes) {
      if (t < flash.start || t >= flash.end) continue;
      const third = (flash.end - flash.start) / 3;
      const coverage = t >= flash.start + third && t < flash.start + 2 * third ? 1 : 0.5;
      ctx.drawImage(this.trama(coverage, "#ffe9c8"), 0, 0);
    }
  }

  /** Desenha o pet de uma cena, com a tinta (branco ou silhueta escura) aplicada só aos pixels opacos.
   * @param sprite Quadro, deslocamento e tinta do instante.
   */
  private drawEvoSprite(sprite: EvoSprite): void {
    if (!sprite.tint && !this.dim) {
      this.drawSprite(sprite.form, sprite.row, sprite.frame, this.flip, sprite.dy);
      return;
    }
    this.drawTinted(sprite.tint ? sprite : { ...sprite, tint: "dim" });
  }

  /** Desenha o pet com uma tinta aplicada só aos pixels opacos (branco, silhueta escura ou sombra de sono).
   * @param sprite Quadro, deslocamento e tinta.
   */
  private drawTinted(sprite: EvoSprite): void {
    const { canvas, ctx } = this.tintLayer();
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, this.width, this.height);
    this.drawSprite(sprite.form, sprite.row, sprite.frame, this.flip, sprite.dy, ctx);
    // `source-atop` pinta só onde já há pixel do pet, mantendo a silhueta.
    ctx.globalCompositeOperation = "source-atop";
    ctx.fillStyle = sprite.tint === "white" ? "#ffffff" : sprite.tint === "dim" ? "rgba(8, 6, 28, 0.38)" : "#140a1c";
    ctx.fillRect(0, 0, this.width, this.height);
    this.ctx.drawImage(canvas, 0, 0);
  }

  /** Área temporária reaproveitada para as tintas (evita criar um canvas por quadro). */
  private tintLayer(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
    if (!this.tintArea) this.tintArea = createLayer(this.width, this.height);
    return this.tintArea;
  }

  /** Faíscas de 1 a 2 px que sobem da linha dada; a posição depende só do tempo e do índice.
   * @param sparks Janela, quantidade e altura de saída.
   * @param t Instante da cena em ms.
   */
  private drawSparks(sparks: { start: number; end: number; count: number; y: number }, t: number): void {
    const ctx = this.ctx;
    const offX = this.feetX - STAGE_FEET_X;
    const offY = this.feetY - STAGE_FEET_Y;
    // Percorre cada faísca e calcula sua subida a partir do tempo; termina ao desenhar todas.
    for (let index = 0; index < sparks.count; index += 1) {
      const period = 380 + hash(index * 2.3) * 260;
      const life = ((t - sparks.start + hash(index) * period) % period) / period;
      const x = Math.round(44 + hash(index * 5.9) * 40 + Math.sin(life * 5 + index) * 2) + offX;
      const y = Math.round(sparks.y - life * 46) + offY;
      ctx.fillStyle = life < 0.5 ? "#ffd070" : "#ff7a3c";
      const size = index % 3 === 0 ? 2 : 1;
      ctx.fillRect(x, y, size, size);
    }
  }}
