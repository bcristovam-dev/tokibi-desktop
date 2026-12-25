import type { GadgetsCardImage } from "./gadgets-hub.js";

/** Cartão salvo ou camada do Smart Stack. */
interface ImageWidget {
  type: string;
  options?: Record<string, string>;
}

/** Imagem já baixada, ou uma tentativa em andamento quando `url` está vazia. */
interface LoadedImage {
  url: string;
  triedAt: number;
}

const HEADS: Readonly<Record<string, string>> = { image: "Imagem", photos: "Porta-retrato" };
const MAX_LOADED = 16;
const RETRY_MS = 8_000;

const loaded = new Map<string, LoadedImage>();
/** Última imagem exibida de cada origem, mantida na tela enquanto a próxima não chega. */
const shown = new Map<string, string>();
let loadImage: ((id: string) => Promise<string | null>) | null = null;
let imageReady: () => void = () => {};

/** Define como esta tela busca as imagens no PC.
 * @param load Recebe o identificador e devolve a imagem em data URL, ou `null` (entrada).
 * @param ready Chamada quando uma imagem nova pode ser desenhada (entrada).
 */
export function connectCardImages(load: (id: string) => Promise<string | null>, ready: () => void): void {
  loadImage = load;
  imageReady = ready;
}

/** Converte a data URL recebida em um endereço curto, para o HTML do cartão não carregar a imagem inteira. */
function toBlobUrl(dataUrl: string): string {
  const [head, body] = dataUrl.split(";base64,");
  if (head !== "data:image/jpeg" || !body) return "";
  try {
    return URL.createObjectURL(new Blob([Uint8Array.from(atob(body), (char) => char.charCodeAt(0))], { type: "image/jpeg" }));
  } catch {
    return "";
  }
}

/** Descarta as imagens mais antigas que não estão em nenhum cartão. */
function trimLoaded(): void {
  const inUse = new Set(shown.values());
  for (const [id, image] of loaded) {
    if (loaded.size <= MAX_LOADED) return;
    if (inUse.has(id)) continue;
    if (image.url) URL.revokeObjectURL(image.url);
    loaded.delete(id);
  }
}

/** Endereço local da imagem do cartão, ou texto vazio enquanto ela não chega.
 * @param image Imagem atual informada pelo PC (entrada).
 */
export function cardImageUrl(image: GadgetsCardImage | undefined): string {
  if (!image?.id) return "";
  const { id, source } = image;
  const current = loaded.get(id);
  if (current?.url) {
    shown.set(source, id);
    return current.url;
  }
  if (loadImage && (!current || Date.now() - current.triedAt > RETRY_MS)) {
    loaded.set(id, { url: "", triedAt: Date.now() });
    void loadImage(id).catch(() => null).then((dataUrl) => {
      const url = dataUrl ? toBlobUrl(dataUrl) : "";
      if (!url) return;
      loaded.set(id, { url, triedAt: Date.now() });
      trimLoaded();
      imageReady();
    });
  }
  return loaded.get(shown.get(source) ?? "")?.url ?? "";
}

/** Chave da imagem usada pelo cartão, igual à de `card_image` no Core. Vazia quando falta configurar. */
export function imageSource(widget: ImageWidget): string {
  const text = (key: string): string => widget.options?.[key]?.trim() ?? "";
  /** Lê um número inteiro nos limites aceitos pelo PC. */
  const number = (key: string, fallback: number, low: number, high: number): number =>
    Math.max(low, Math.min(high, /^\d+$/.test(text(key)) ? Number(text(key)) : fallback));
  if (widget.type === "image") return text("url") ? `${text("url")}|${number("minutes", 0, 0, 1440)}` : "";
  if (widget.type === "camera") {
    const camera = text("camera").split("|").at(-1)?.trim() ?? "";
    return camera ? `camera|${camera}|${number("seconds", 5, 2, 300)}` : "";
  }
  const folder = text("folder").split("|").at(-1)?.trim() ?? "";
  return folder ? `${folder}|${number("interval", 30, 5, 3600)}|${!["false", "0"].includes(text("shuffle"))}` : "";
}

/** Imagem recebida para o cartão. */
export function cardImage(widget: ImageWidget, images: readonly GadgetsCardImage[] | undefined): GadgetsCardImage | undefined {
  const source = imageSource(widget);
  return source ? images?.find((image) => image.source === source) : undefined;
}

/** Aviso do cartão enquanto não há imagem. Os textos são os mesmos da placa. */
export function imageNote(widget: ImageWidget, image: GadgetsCardImage | undefined): string {
  if (!image && !imageSource(widget) && widget.type === "camera") return "Escolha a câmera nas opções";
  if (!image && !imageSource(widget)) return widget.type === "photos" ? "Escolha a pasta nas opções" : "Informe um endereço https";
  if (!image && widget.type === "image" && !/^https:\/\//i.test(widget.options?.url?.trim() ?? "")) return "Informe um endereço https";
  switch (image?.status) {
    case "folder_missing": return "Escolha a pasta de novo";
    case "folder_empty": return "Nenhuma foto na pasta";
    case "camera_missing": return "Escolha a câmera de novo";
    case "camera_tool": return "Instale o ffmpeg no PC";
    case "error": if (widget.type === "camera") return "Câmera sem resposta"; return "Imagem indisponível";
    default: return "Buscando a imagem";
  }
}

/** Monta o cartão Imagem ou Porta-retrato.
 * @param widget Cartão ou camada (entrada).
 * @param images Imagens informadas pelo PC (entrada).
 * @param ns Prefixo das classes da interface (entrada).
 * @param escape Escapa texto para HTML e atributos (entrada).
 * @returns HTML do cartão, ou `null` quando o tipo não pertence a este módulo.
 */
export function renderPanelImage(
  widget: ImageWidget,
  images: readonly GadgetsCardImage[] | undefined,
  ns: "tm" | "gh-lp",
  escape: (value: string) => string,
): string | null {
  const title = Object.hasOwn(HEADS, widget.type) ? HEADS[widget.type] : null;
  if (!title) return null;
  const image = cardImage(widget, images);
  const url = cardImageUrl(image);
  if (!url) {
    return `<div class="tk-tele tk-aud"><div class="tk-tele-head"><span class="${ns}-stat-lbl" style="color:#e2bd83;">${title}</span></div>
      <span class="${ns}-stat-sub">${escape(imageNote(widget, image))}</span></div>`;
  }
  const caption = widget.type === "image" ? widget.options?.caption?.trim() ?? "" : "";
  return `<figure class="tk-photo${widget.options?.fit === "contain" ? " is-contain" : ""}"><img src="${escape(url)}" alt="${escape(caption || title)}" decoding="sync" draggable="false" />
    ${caption ? `<figcaption>${escape(caption)}</figcaption>` : ""}</figure>`;
}
