import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { mountAreaCards } from "./desktop-widgets/area-cards";
import { gridFor, parseAreaLayout } from "./desktop-widgets/area-model";
import { createLiveFeeds } from "./desktop-widgets/bar-feeds";
import "./styles.css";
import "./styles/area-window.css";

/** Layout do monitor e o tamanho dele (pixels CSS), como o Core entrega à janela. */
interface AreaWindowSettings {
  style: string;
  widgets: unknown[];
  width: number;
  height: number;
  /** `true` quando a edição já estava aberta ao criar a janela. */
  editing?: boolean;
}

/** Retângulo de um cartão em pixels CSS, no formato que o Core espera. */
interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Espera o navegador desenhar o próximo quadro, para medir os cartões já posicionados. */
function nextFrame(): Promise<void> {
  return new Promise((resolve) => window.requestAnimationFrame(() => resolve()));
}

/**
 * Desenha os widgets da área de trabalho de um monitor e informa ao Core onde estão os cartões,
 * para que só eles recebam cliques e o resto da janela deixe o clique passar.
 */
export async function startAreaWindow(): Promise<void> {
  const host = document.createElement("div");
  host.className = "area-live";
  host.setAttribute("aria-label", "Widgets da área de trabalho");
  document.querySelector("#app")!.replaceChildren(host);
  const cards = mountAreaCards(host, { feeds: createLiveFeeds(), interactive: true });
  /** Última lista de retângulos enviada ao Core, para não repetir o envio sem mudança. */
  let sentRects = "";

  /**
   * Aplica um layout novo: redesenha os cartões e atualiza o recorte clicável.
   * @param settings Layout e tamanho do monitor recebidos do Core.
   */
  async function apply(settings: AreaWindowSettings): Promise<void> {
    const layout = parseAreaLayout({ style: settings.style, widgets: settings.widgets });
    const grid = gridFor(settings.width, settings.height);
    cards.update(layout, grid);
    await nextFrame();
    const rects: Rect[] = [];
    // Cada cartão desenhado vira um retângulo clicável.
    for (const entry of layout.widgets) {
      const box = cards.card(entry.uid)?.getBoundingClientRect();
      if (box && box.width > 0 && box.height > 0) {
        rects.push({ left: box.left, top: box.top, right: box.right, bottom: box.bottom });
      }
    }
    const signature = JSON.stringify(rects);
    if (rects.length === 0 || signature === sentRects) return;
    sentRects = signature;
    try {
      await invoke("desktop_area_layout", { rects });
    } catch (error) {
      sentRects = "";
      console.error(error);
    }
  }

  await listen<AreaWindowSettings>("desktop-area-settings", ({ payload }) => void apply(payload));
  // Enquanto a janela de edição desenha os cartões, os desta janela ficam invisíveis (e continuam medidos).
  await listen<boolean>("desktop-area-editing", ({ payload }) => { host.style.visibility = payload ? "hidden" : ""; });
  const first = await invoke<AreaWindowSettings>("desktop_area_settings");
  if (first.editing) host.style.visibility = "hidden";
  await apply(first);
}
