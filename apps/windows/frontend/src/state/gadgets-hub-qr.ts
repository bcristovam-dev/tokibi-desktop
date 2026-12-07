/**
 * Gerador QR Code puro ISO/IEC 18004 (Modo Byte, Nível L, Versões 1..9 — até 230 bytes UTF-8)
 * sem dependências externas para exibir a URL pública LAN HTTPS e o link direto `tokibi://pair`
 * no Hub `Gadgets`. Nunca deve receber segredos ou tokens em seu texto de entrada.
 */

const QR_LEVEL_L_CAPACITIES: ReadonlyArray<{
  version: number;
  size: number;
  totalDataBytes: number;
  blocks: number;
  eccPerBlock: number;
  maxPayload: number;
  alignCoords: ReadonlyArray<number>;
}> = [
  { version: 1, size: 21, totalDataBytes: 19, blocks: 1, eccPerBlock: 7, maxPayload: 17, alignCoords: [] },
  { version: 2, size: 25, totalDataBytes: 34, blocks: 1, eccPerBlock: 10, maxPayload: 32, alignCoords: [6, 18] },
  { version: 3, size: 29, totalDataBytes: 55, blocks: 1, eccPerBlock: 15, maxPayload: 53, alignCoords: [6, 22] },
  { version: 4, size: 33, totalDataBytes: 80, blocks: 1, eccPerBlock: 20, maxPayload: 78, alignCoords: [6, 26] },
  { version: 5, size: 37, totalDataBytes: 108, blocks: 1, eccPerBlock: 26, maxPayload: 106, alignCoords: [6, 30] },
  { version: 6, size: 41, totalDataBytes: 136, blocks: 2, eccPerBlock: 18, maxPayload: 134, alignCoords: [6, 34] },
  { version: 7, size: 45, totalDataBytes: 156, blocks: 2, eccPerBlock: 20, maxPayload: 154, alignCoords: [6, 22, 38] },
  { version: 8, size: 49, totalDataBytes: 194, blocks: 2, eccPerBlock: 24, maxPayload: 192, alignCoords: [6, 24, 42] },
  { version: 9, size: 53, totalDataBytes: 232, blocks: 2, eccPerBlock: 30, maxPayload: 230, alignCoords: [6, 26, 46] },
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(() => {
  let x = 1;
  // Pré-calcula tabelas log/exp em GF(256) com polinômio primitivo 0x11D para Reed-Solomon.
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

/** Multiplica dois elementos em GF(256).
 * @param a Primeiro operando byte (entrada).
 * @param b Segundo operando byte (entrada).
 * @returns Produto no corpo finito GF(256).
 */
function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

/** Calcula os bytes de correção de erro Reed-Solomon para um único bloco de dados.
 * @param data Vetor de codewords de dados (entrada).
 * @param eccLen Quantidade de bytes de paridade (`7`, `10`, `15` ou `20`, entrada).
 * @returns Bytes ECC calculados para anexação ao bloco.
 */
function computeReedSolomonEcc(data: Uint8Array, eccLen: number): Uint8Array {
  let gen = new Uint8Array([1]);
  // Constrói polinômio gerador (x - α^0)(x - α^1)...(x - α^(eccLen-1)).
  for (let i = 0; i < eccLen; i += 1) {
    const next = new Uint8Array(gen.length + 1);
    for (let j = 0; j < gen.length; j += 1) {
      next[j] ^= gen[j];
      next[j + 1] ^= gfMul(gen[j], GF_EXP[i]);
    }
    gen = next;
  }

  const work = new Uint8Array(data.length + eccLen);
  work.set(data, 0);
  // Efetua divisão polinomial mantendo o resto nos últimos `eccLen` bytes.
  for (let i = 0; i < data.length; i += 1) {
    const coef = work[i];
    if (coef === 0) continue;
    for (let j = 0; j < gen.length; j += 1) {
      work[i + j] ^= gfMul(gen[j], coef);
    }
  }
  return work.slice(data.length);
}

/** Converte texto de entrada para octetos UTF-8 sem exigir `TextEncoder` global em ambientes isolados.
 * @param text Cadeia ASCII/UTF-8 não sensível a codificar (entrada).
 * @returns Sequência de bytes pronta para segmentação no modo Byte QR.
 */
function encodeQrInputBytes(text: string): Uint8Array {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(text);
  }
  const encoded = unescape(encodeURIComponent(text));
  const out = new Uint8Array(encoded.length);
  for (let i = 0; i < encoded.length; i += 1) {
    out[i] = encoded.charCodeAt(i) & 0xff;
  }
  return out;
}

/** Constrói a matriz booleana QR (versões 1..9) ou retorna `null` caso exceda 230 bytes UTF-8.
 * @param text Texto ASCII/UTF-8 não sensível a codificar (entrada).
 * @returns Matriz quadrada `size × size` onde `true` representa módulo escuro.
 */
export function buildQrMatrix(text: string): boolean[][] | null {
  const bytes = encodeQrInputBytes(text);
  const spec = QR_LEVEL_L_CAPACITIES.find((s) => bytes.length <= s.maxPayload);
  if (!spec) return null;

  const bits: number[] = [];
  const pushBits = (val: number, len: number): void => {
    for (let i = len - 1; i >= 0; i -= 1) {
      bits.push((val >> i) & 1);
    }
  };

  pushBits(0b0100, 4); // Modo Byte
  pushBits(bytes.length, 8); // Contador 8 bits válido para versões 1..9
  for (let i = 0; i < bytes.length; i += 1) {
    pushBits(bytes[i], 8);
  }
  const maxDataBits = spec.totalDataBytes * 8;
  pushBits(0, Math.min(4, maxDataBits - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);

  const data = new Uint8Array(spec.totalDataBytes);
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let b = 0; b < 8; b += 1) byte = (byte << 1) | (bits[i + b] || 0);
    data[i >> 3] = byte;
  }
  const pads = [0xec, 0x11];
  for (let i = bits.length >> 3; i < spec.totalDataBytes; i += 1) {
    data[i] = pads[(i - (bits.length >> 3)) % 2];
  }

  // Divide os octetos de dados entre os blocos iguais (versões 1..9 nível L) e calcula o ECC Reed-Solomon por bloco.
  const blockDataLen = Math.floor(spec.totalDataBytes / spec.blocks);
  const dataBlocks: Uint8Array[] = [];
  const eccBlocks: Uint8Array[] = [];
  for (let b = 0; b < spec.blocks; b += 1) {
    const slice = data.slice(b * blockDataLen, (b + 1) * blockDataLen);
    dataBlocks.push(slice);
    eccBlocks.push(computeReedSolomonEcc(slice, spec.eccPerBlock));
  }

  // Intercala primeiro os bytes de dados entre os blocos e depois os bytes de paridade ECC conforme ISO/IEC 18004.
  const streamBits: number[] = [];
  for (let i = 0; i < blockDataLen; i += 1) {
    for (let b = 0; b < spec.blocks; b += 1) {
      const byte = dataBlocks[b][i];
      for (let bit = 7; bit >= 0; bit -= 1) streamBits.push((byte >> bit) & 1);
    }
  }
  for (let i = 0; i < spec.eccPerBlock; i += 1) {
    for (let b = 0; b < spec.blocks; b += 1) {
      const byte = eccBlocks[b][i];
      for (let bit = 7; bit >= 0; bit -= 1) streamBits.push((byte >> bit) & 1);
    }
  }

  const n = spec.size;
  const fixed: boolean[][] = Array.from({ length: n }, () => Array<boolean>(n).fill(false));
  const baseModules: boolean[][] = Array.from({ length: n }, () => Array<boolean>(n).fill(false));

  const setFixed = (r: number, c: number, dark: boolean): void => {
    if (r < 0 || c < 0 || r >= n || c >= n) return;
    fixed[r][c] = true;
    baseModules[r][c] = dark;
  };

  const drawFinder = (r0: number, c0: number): void => {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const r = r0 + dr;
        const c = c0 + dc;
        if (r < 0 || c < 0 || r >= n || c >= n) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const dark =
          inOuter
          && (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setFixed(r, c, dark);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, n - 7);
  drawFinder(n - 7, 0);

  // Posiciona todos os padrões de alinhamento 5×5 para a versão evitando colisão com os 3 finders nos cantos.
  for (const rCenter of spec.alignCoords) {
    for (const cCenter of spec.alignCoords) {
      const nearFinder =
        (rCenter <= 8 && cCenter <= 8)
        || (rCenter <= 8 && cCenter >= n - 8)
        || (rCenter >= n - 8 && cCenter <= 8);
      if (nearFinder) continue;
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setFixed(rCenter + dr, cCenter + dc, dark);
        }
      }
    }
  }

  for (let i = 8; i < n - 8; i += 1) {
    setFixed(6, i, i % 2 === 0);
    setFixed(i, 6, i % 2 === 0);
  }
  setFixed(4 * spec.version + 9, 8, true); // Módulo escuro obrigatório

  // Versões 7+ exigem blocos BCH(18,6) de informação de versão adjacentes aos finders superior-direito e inferior-esquerdo.
  if (spec.version >= 7) {
    let rem = spec.version << 12;
    const poly = 0x1f25;
    for (let i = 17; i >= 12; i -= 1) {
      if ((rem >> i) & 1) rem ^= poly << (i - 12);
    }
    const verBits = (spec.version << 12) | rem;
    for (let k = 0; k < 18; k += 1) {
      const dark = ((verBits >> k) & 1) === 1;
      const a = Math.floor(k / 3);
      const b = k % 3;
      setFixed(n - 11 + b, a, dark);
      setFixed(a, n - 11 + b, dark);
    }
  }

  // Reserva células de informação de formato antes de alocar os bits de dados.
  for (let i = 0; i < 9; i += 1) {
    if (!fixed[8][i]) fixed[8][i] = true;
    if (!fixed[i][8]) fixed[i][8] = true;
  }
  for (let i = 0; i < 8; i += 1) {
    if (!fixed[8][n - 1 - i]) fixed[8][n - 1 - i] = true;
  }
  for (let i = 0; i < 7; i += 1) {
    if (!fixed[n - 1 - i][8]) fixed[n - 1 - i][8] = true;
  }

  // Insere bits de dados/ECC em zigue-zague da direita inferior para a esquerda.
  let bitIdx = 0;
  let up = true;
  for (let rightCol = n - 1; rightCol >= 1; rightCol -= 2) {
    if (rightCol === 6) rightCol -= 1;
    for (let step = 0; step < n; step += 1) {
      const r = up ? n - 1 - step : step;
      for (let offset = 0; offset < 2; offset += 1) {
        const c = rightCol - offset;
        if (fixed[r][c]) continue;
        const bit = bitIdx < streamBits.length ? streamBits[bitIdx] : 0;
        bitIdx += 1;
        baseModules[r][c] = bit === 1;
      }
    }
    up = !up;
  }

  const shouldInvert = (mask: number, r: number, c: number): boolean => {
    switch (mask) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    }
  };

  const applyFormatBits = (mat: boolean[][], mask: number): void => {
    const data5 = (0b01 << 3) | mask; // Nível L (01) + máscara
    let rem = data5 << 10;
    const poly = 0x537;
    for (let i = 14; i >= 10; i -= 1) {
      if ((rem >> i) & 1) rem ^= poly << (i - 10);
    }
    const fmt = ((data5 << 10) | rem) ^ 0x5412;
    const fmtBit = (k: number): boolean => ((fmt >> k) & 1) === 1;

    const mapA = [
      [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
      [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
    ];
    for (let k = 0; k < 15; k += 1) {
      mat[mapA[k][0]][mapA[k][1]] = fmtBit(14 - k);
    }
    for (let k = 0; k < 7; k += 1) {
      mat[n - 1 - k][8] = fmtBit(k);
    }
    for (let k = 7; k < 15; k += 1) {
      mat[8][n - 15 + k] = fmtBit(k);
    }
  };

  // Escolhe a máscara com melhor legibilidade aproximada (balanceamento e menor sequência corrida).
  let bestMatrix: boolean[][] | null = null;
  let bestPenalty = Number.POSITIVE_INFINITY;
  for (let mask = 0; mask < 8; mask += 1) {
    const cand = baseModules.map((row, r) =>
      row.map((val, c) => (fixed[r][c] ? val : val !== shouldInvert(mask, r, c))),
    );
    applyFormatBits(cand, mask);
    let penalty = 0;
    for (let r = 0; r < n; r += 1) {
      let run = 1;
      for (let c = 1; c < n; c += 1) {
        if (cand[r][c] === cand[r][c - 1]) {
          run += 1;
          if (run === 5) penalty += 3;
          else if (run > 5) penalty += 1;
        } else {
          run = 1;
        }
      }
    }
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestMatrix = cand;
    }
  }
  return bestMatrix;
}

/** Renderiza SVG vetorial nítido (`shape-rendering="crispEdges"`) com zona silenciosa de `2` módulos.
 * @param text Endereço ou texto não sensível a exibir em QR Code (entrada).
 * @param sizePx Dimensão visual quadrada desejada em CSS pixels (entrada).
 * @returns String SVG segura pronta para inserção em cartão de conexão LAN.
 */
export function renderQrSvg(text: string, sizePx = 124): string {
  const matrix = buildQrMatrix(text);
  if (!matrix) {
    return "";
  }
  const n = matrix.length;
  const pad = 2;
  const total = n + pad * 2;
  let rects = "";
  // Gera apenas os módulos escuros agrupados como `<rect>` inteiros nítidos sobre fundo branco.
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (matrix[r][c]) {
        rects += `<rect x="${c + pad}" y="${r + pad}" width="1" height="1"/>`;
      }
    }
  }
  return `<svg width="${sizePx}" height="${sizePx}" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges" role="img" aria-label="QR Code de conexão HTTPS LAN"><rect width="${total}" height="${total}" fill="#ffffff" rx="1.5"/><g fill="#0b0d13">${rects}</g></svg>`;
}
