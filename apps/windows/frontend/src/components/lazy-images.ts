/**
 * Imagens grandes que só ocupam memória enquanto são usadas.
 *
 * Uma folha de animação do pet passa de 10 MB depois de aberta, e há dezenas delas. Aqui cada uma é aberta no
 * primeiro desenho e fechada quando fica parada; se voltar a ser pedida, abre de novo do próprio disco.
 * O formato é `ImageBitmap`, que devolve a memória ao ser fechado. Um `<img>` ficaria no cache do navegador.
 */

/** O que dá para desenhar: a folha aberta ou, até ela abrir, um ponto transparente. */
export type LazyPicture = ImageBitmap | HTMLCanvasElement;

/** Tempo sem uso, em ms, até fechar uma imagem. */
const IDLE_MS = 45_000;
/** Intervalo, em ms, entre as conferências; só roda com alguma imagem aberta. */
const SWEEP_MS = 15_000;

/** Desenhado no lugar de uma folha que ainda não abriu ou que não existe. */
const blank = document.createElement("canvas");
blank.width = blank.height = 1;

/** Imagem pedida, a última vez em que foi usada e a abertura em andamento. */
interface Held {
  picture: LazyPicture;
  usedAt: number;
  opening: Promise<void>;
}

const held = new Map<string, Held>();
let sweep = 0;

/** Fecha as imagens paradas e desliga a conferência quando não sobra nenhuma. */
function closeIdle(): void {
  const limit = performance.now() - IDLE_MS;
  for (const [url, entry] of held) {
    if (entry.usedAt >= limit) continue;
    held.delete(url);
    if (entry.picture instanceof ImageBitmap) entry.picture.close();
  }
  if (held.size > 0) return;
  window.clearInterval(sweep);
  sweep = 0;
}

/** Registro de `url`, começando a abrir a imagem se ela não estava na memória. @param url Endereço da imagem. */
function hold(url: string): Held {
  let entry = held.get(url);
  if (!entry) {
    const created: Held = { picture: blank, usedAt: 0, opening: Promise.resolve() };
    created.opening = fetch(url)
      .then((response) => (response.ok ? response.blob() : Promise.reject(new Error(`Imagem ausente: ${url}`))))
      .then((blob) => createImageBitmap(blob))
      .then((bitmap) => {
        // Já foi solta enquanto abria: não há mais quem a use.
        if (held.get(url) === created) created.picture = bitmap;
        else bitmap.close();
      })
      .catch(() => {
        // Arte ausente (fora do Git): continua o ponto transparente.
      });
    entry = created;
    held.set(url, entry);
    if (sweep === 0) sweep = window.setInterval(closeIdle, SWEEP_MS);
  }
  entry.usedAt = performance.now();
  return entry;
}

/** Diz se é uma folha aberta, e não o ponto transparente. @param picture Imagem vinda de `lazyImages`. */
export function imageReady(picture: LazyPicture): boolean {
  return picture !== blank;
}

/**
 * Abre a imagem e espera ela ficar pronta.
 * @param url Endereço da imagem.
 * @returns `false` se o arquivo não existir ou não abrir.
 */
export async function openImage(url: string): Promise<boolean> {
  const entry = hold(url);
  await entry.opening;
  return imageReady(entry.picture);
}

/**
 * Objeto em que cada nome devolve a sua imagem, aberta só ao ser lida.
 * @param names Nomes das imagens.
 * @param url Endereço de cada nome.
 */
export function lazyImages<K extends string>(names: readonly K[], url: (name: K) => string): Record<K, LazyPicture> {
  const images = {} as Record<K, LazyPicture>;
  for (const name of names) Object.defineProperty(images, name, { enumerable: true, get: () => hold(url(name)).picture });
  return images;
}
