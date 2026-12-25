/**
 * Fundo do cartão "Tocando agora" feito com a capa da música: a própria imagem, muito desfocada, com as cores
 * onde elas estão na capa. O claro é limitado para o texto branco continuar legível sobre qualquer álbum.
 */

/** Lado da amostra da capa, em pixels; pequeno o bastante para só restarem manchas de cor. */
const SAMPLE = 10;
/** Lado da imagem final, esticada pelo cartão. */
const OUTPUT = 96;
/** Luminância mais alta e mais baixa do fundo. O teto garante contraste de 4,5 para 1 com o texto branco. */
const BRIGHTEST = .13;
const DARKEST = .018;
/** Capas guardadas; bastam a atual e as vizinhas da fila. */
const KEEP = 4;

/** Fundos prontos por capa; `null` marca a imagem que não abriu, para não tentar de novo. */
const ready = new Map<string, string | null>();
const loading = new Map<string, Promise<string | null>>();

/** Luminância relativa de uma cor sRGB. @param color Canais de 0 a 255. */
function luminance(color: readonly number[]): number {
  const [r = 0, g = 0, b = 0] = color.map((value) => (value <= 10 ? value / 255 / 12.92 : ((value / 255 + .055) / 1.055) ** 2.4));
  return r * .2126 + g * .7152 + b * .0722;
}

/**
 * Clareia ou escurece uma cor até a luminância pedida, mantendo o tom.
 * @param color Canais de 0 a 255.
 * @param target Luminância desejada.
 */
function withLuminance(color: readonly number[], target: number): number[] {
  // Uma cor quase preta não tem tom para multiplicar: parte de um cinza bem escuro.
  const base = color.map((value) => Math.max(value, 6));
  // A luminância segue uma potência próxima de 2,2; duas voltas bastam para acertar o alvo.
  let result = base;
  for (let round = 0; round < 3; round++) {
    const factor = (target / luminance(result)) ** (1 / 2.2);
    result = result.map((value) => Math.min(255, value * factor));
  }
  return result;
}

/**
 * Cor que marca a capa: a média dos pontos, com peso maior para os mais vivos.
 * @param colors Amostra da capa.
 */
function signature(colors: readonly number[][]): number[] {
  const sum = [0, 0, 0];
  let total = 0;
  for (const color of colors) {
    const high = Math.max(...color);
    const weight = .02 + ((high - Math.min(...color)) / 255) ** 1.5;
    color.forEach((value, channel) => { sum[channel] = (sum[channel] ?? 0) + value * weight; });
    total += weight;
  }
  return sum.map((value) => value / total);
}

/** Desenha o fundo a partir da capa aberta. @param cover Imagem já carregada. */
function paintBackdrop(cover: HTMLImageElement): string | null {
  const small = document.createElement("canvas");
  small.width = small.height = SAMPLE;
  const source = small.getContext("2d", { willReadFrequently: true });
  const large = document.createElement("canvas");
  large.width = large.height = OUTPUT;
  const output = large.getContext("2d");
  if (!source || !output) return null;
  // Capas largas (vídeos) entram cortadas no centro, como na miniatura do cartão.
  const side = Math.min(cover.naturalWidth, cover.naturalHeight);
  source.imageSmoothingQuality = "high";
  source.fillStyle = "#101014";
  source.fillRect(0, 0, SAMPLE, SAMPLE);
  source.drawImage(cover, (cover.naturalWidth - side) / 2, (cover.naturalHeight - side) / 2, side, side, 0, 0, SAMPLE, SAMPLE);
  const pixels = source.getImageData(0, 0, SAMPLE, SAMPLE);
  const colors = Array.from({ length: SAMPLE * SAMPLE }, (_, index) => Array.from(pixels.data.subarray(index * 4, index * 4 + 3)));
  const accent = signature(colors);
  colors.forEach((color, index) => {
    // A cor marcante entra em cada ponto: uma capa quase toda preta com um detalhe vermelho dá um cartão vermelho-escuro.
    const mixed = color.map((value, channel) => value * .6 + (accent[channel] ?? 0) * .4);
    const gray = mixed.reduce((sum, value) => sum + value, 0) / 3;
    const vivid = mixed.map((value) => Math.min(255, Math.max(0, gray + (value - gray) * 1.45)));
    // Amarelo escurecido parece verde: tira um pouco do verde das cores quentes para virar dourado.
    const [r = 0, g = 0, b = 0] = vivid;
    vivid[1] = g * (1 - .42 * Math.max(0, Math.min(r, g) - b) / 255 * Math.min(1, r / Math.max(1, g)) ** 4);
    // Comprime o claro e o escuro da capa na faixa do cartão, um pouco mais fechada embaixo.
    const shade = 1 - (Math.floor(index / SAMPLE) / (SAMPLE - 1)) * .45;
    const level = (DARKEST + (BRIGHTEST - DARKEST) * Math.min(1, luminance(vivid) / .4) ** .55) * shade;
    withLuminance(vivid, level).forEach((value, channel) => { pixels.data[index * 4 + channel] = value; });
    pixels.data[index * 4 + 3] = 255;
  });
  source.putImageData(pixels, 0, 0);
  // Desenha maior que a tela para o desfoque não clarear nem escurecer as bordas.
  output.imageSmoothingQuality = "high";
  output.filter = "blur(9px)";
  output.drawImage(small, -OUTPUT * .15, -OUTPUT * .15, OUTPUT * 1.3, OUTPUT * 1.3);
  return `linear-gradient(165deg,rgba(255,255,255,.07),transparent 45%),url("${large.toDataURL("image/png")}") center / 100% 100% no-repeat`;
}

/**
 * Fundo já pronto de uma capa.
 * @param artwork Capa em `data:image/...`.
 * @returns O fundo CSS, ou `undefined` se ainda não foi feito ou se a imagem não abriu.
 */
export function coverBackdrop(artwork: string | null | undefined): string | undefined {
  return (artwork && ready.get(artwork)) || undefined;
}

/**
 * Prepara o fundo de uma capa uma única vez, mesmo com vários cartões pedindo.
 * @param artwork Capa em `data:image/...`.
 * @returns O fundo CSS, ou `null` se a imagem não abriu.
 */
export function prepareCoverBackdrop(artwork: string): Promise<string | null> {
  const known = ready.get(artwork);
  if (known !== undefined) return Promise.resolve(known);
  const pending = loading.get(artwork);
  if (pending) return pending;
  const cover = new Image();
  cover.src = artwork;
  const task = cover.decode().then(() => paintBackdrop(cover)).catch(() => null).then((backdrop) => {
    loading.delete(artwork);
    ready.set(artwork, backdrop);
    // Descarta as capas mais antigas para não acumular imagens na memória.
    for (const old of [...ready.keys()].slice(0, Math.max(0, ready.size - KEEP))) ready.delete(old);
    return backdrop;
  });
  loading.set(artwork, task);
  return task;
}
