import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { mountAreaCards } from "./desktop-widgets/area-cards";
import { createCarrySender, mountCarryGuest, type CarryView } from "./desktop-widgets/area-carry";
import { setupAreaDrag } from "./desktop-widgets/area-drag";
import { setupAreaTools } from "./desktop-widgets/area-tools";
import { gridFor, parseAreaLayout, type AreaGrid, type AreaLayout, type AreaWidgetEntry } from "./desktop-widgets/area-model";
import { createLiveFeeds } from "./desktop-widgets/bar-feeds";
import "./styles/area-surface.css";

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

/** Tempo que o botão Editar a área continua mostrando que está abrindo. */
const EDIT_OPENS_IN = 1_500;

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
  const feeds = createLiveFeeds();
  const cards = mountAreaCards(host, { feeds, interactive: true, onOptions: (uid) => void openOptions(uid) });
  /** Cartão de outro monitor que está sendo trazido para este. */
  const guest = mountCarryGuest(host.parentElement!, feeds);
  /** Cartão deste monitor que está sendo levado para outro. */
  const carry = createCarrySender(async (uid, grab, phase) =>
    (await invoke<{ away: boolean }>("desktop_area_carry", { uid, grabX: grab.x, grabY: grab.y, phase })).away);
  /** Última lista de retângulos enviada ao Core, para não repetir o envio sem mudança. */
  let sentRects = "";
  /** Fila dos recortes: o do fim do arraste nunca pode chegar antes do que abre a janela inteira. */
  let regionQueue: Promise<void> = Promise.resolve();
  let layout: AreaLayout = { style: "vidro", widgets: [] };
  let grid: AreaGrid = { cols: 1, rows: 1 };
  /** Layout que chegou durante um arraste e espera ele terminar. */
  let pending: AreaWindowSettings | undefined;

  /**
   * Pede ao Core o recorte que recebe cliques, na ordem dos pedidos.
   * @param rects Retângulos em pixels CSS.
   */
  function sendRegion(rects: Rect[]): void {
    const signature = JSON.stringify(rects);
    if (rects.length === 0 || signature === sentRects) return;
    sentRects = signature;
    regionQueue = regionQueue.then(async () => {
      try {
        await invoke("desktop_area_layout", { rects });
      } catch (error) {
        sentRects = "";
        console.error(error);
      }
    });
  }

  /** Mostra o monitor inteiro. Sem isso, um cartão arrastado some ao sair do próprio recorte. */
  function showAll(): void {
    sendRegion([{ left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight }]);
  }

  /**
   * Abre o painel de opções ao lado de um cartão. Termina quando ele aparece, e avisa no cartão se algo falhar.
   * @param uid Cartão.
   * @param edit `true` abre a edição da área inteira no lugar do painel.
   */
  async function openOptions(uid: string, edit = false): Promise<void> {
    const card = cards.card(uid);
    const box = card?.getBoundingClientRect();
    if (!card || !box) return;
    const anchor = { left: box.left, top: box.top, right: box.right, bottom: box.bottom };
    card.toggleAttribute("data-opening", true);
    try {
      await invoke("desktop_options_request", { uid, anchor, edit });
      // A edição esconde esta janela ao aparecer. Até lá, o botão continua mostrando que está abrindo.
      if (edit) await new Promise<void>((resolve) => window.setTimeout(resolve, EDIT_OPENS_IN));
    } catch (error) {
      console.error(error);
      cards.notice(uid, "As opções não abriram. Clique de novo.");
    } finally {
      card.toggleAttribute("data-opening", false);
    }
  }

  /** Redesenha os cartões e recorta a janela em volta deles. */
  async function draw(): Promise<void> {
    cards.update(layout, grid);
    await nextFrame();
    // Durante um arraste, daqui ou de outro monitor, a janela inteira continua à mostra.
    if (drag.active() || guest.uid()) return;
    const rects: Rect[] = [];
    // Cada cartão desenhado vira um retângulo clicável.
    for (const entry of layout.widgets) {
      const box = cards.card(entry.uid)?.getBoundingClientRect();
      if (box && box.width > 0 && box.height > 0) {
        rects.push({ left: box.left, top: box.top, right: box.right, bottom: box.bottom });
      }
    }
    const extra = tools.rect();
    if (extra) rects.push({ left: extra.left, top: extra.top, right: extra.right, bottom: extra.bottom });
    sendRegion(rects);
  }

  /**
   * Aplica um layout novo; durante um arraste, ele espera o cartão ser solto.
   * @param settings Layout e tamanho do monitor recebidos do Core.
   */
  async function apply(settings: AreaWindowSettings): Promise<void> {
    if (drag.active()) {
      pending = settings;
      return;
    }
    layout = parseAreaLayout({ style: settings.style, widgets: settings.widgets });
    grid = gridFor(settings.width, settings.height);
    // O cartão que vinha de outro monitor já faz parte do layout: o desenho provisório sai no mesmo quadro.
    if (layout.widgets.some((entry) => entry.uid === guest.uid())) guest.hide();
    await draw();
  }

  /**
   * Conclui um arraste: mostra o cartão no lugar novo e pede ao Core para guardar.
   * @param moved Cartão com a célula nova, ou `undefined` se nada mudou.
   */
  async function finishDrag(moved: AreaWidgetEntry | undefined): Promise<void> {
    void carry.finish(false);
    const waiting = pending;
    pending = undefined;
    if (moved) {
      const before = layout;
      layout = { ...layout, widgets: layout.widgets.map((entry) => (entry.uid === moved.uid ? moved : entry)) };
      await draw();
      try {
        await invoke("desktop_area_move", { uid: moved.uid, col: moved.col, row: moved.row });
        return;
      } catch (error) {
        // O layout mudou por outro caminho: volta ao último conhecido.
        console.error(error);
        layout = before;
      }
    }
    if (waiting) await apply(waiting);
    else await draw();
  }

  /**
   * Conclui um arraste solto fora desta janela: o Core passa o cartão para o monitor sob o ponteiro.
   * @param entry Cartão com o lugar livre mais perto da borda, usado quando não há outro monitor ali.
   */
  async function finishLeave(entry: AreaWidgetEntry): Promise<void> {
    const before = layout;
    layout = { ...layout, widgets: layout.widgets.filter((item) => item.uid !== entry.uid) };
    cards.update(layout, grid);
    const outcome = await carry.finish(true);
    if (outcome === "moved") {
      pending = undefined;
      await draw();
      return;
    }
    if (!layout.widgets.some((item) => item.uid === entry.uid)) layout = before;
    const origin = before.widgets.find((item) => item.uid === entry.uid);
    const changed = origin?.col !== entry.col || origin.row !== entry.row;
    await finishDrag(outcome === "home" && changed ? entry : undefined);
    if (outcome === "refused") cards.notice(entry.uid, "Sem espaço no outro monitor.");
  }

  const drag = setupAreaDrag(host, {
    cards,
    layout: () => layout,
    grid: () => grid,
    carry,
    onStart: showAll,
    onEnd: (moved) => void finishDrag(moved),
    onLeave: (entry) => void finishLeave(entry),
  });

  const tools = setupAreaTools(host, {
    cards,
    busy: () => drag.active() || guest.uid() !== "" || host.style.visibility === "hidden",
    prepare: () => void invoke("desktop_options_prepare").catch(console.error),
    configure: (uid) => openOptions(uid),
    edit: (uid) => openOptions(uid, true),
    needsAttention: cards.needsSetup,
    onChange: () => void draw(),
  });

  // Há uma janela por monitor. Sem dizer o destino, o Tauri entregaria a esta janela também os avisos das outras,
  // e um monitor mostraria os widgets do outro.
  const target = { kind: "WebviewWindow", label: getCurrentWindow().label } as const;
  await listen<AreaWindowSettings>("desktop-area-settings", ({ payload }) => void apply(payload), { target });
  await listen<CarryView | null>("desktop-area-carry", ({ payload }) => {
    if (payload) {
      guest.show(payload);
      showAll();
    } else if (guest.uid()) {
      guest.hide();
      void draw();
    }
  }, { target });
  // Enquanto a janela de edição desenha os cartões, os desta janela ficam invisíveis (e continuam medidos).
  await listen<boolean>("desktop-area-editing", ({ payload }) => { host.style.visibility = payload ? "hidden" : ""; }, { target });
  // Arquivos vindos do Explorer: o Core recebe os caminhos e guarda; aqui só aparece o destaque e o aviso de recusa.
  await listen("tauri://drag-enter", () => host.toggleAttribute("data-dropping", true), { target });
  for (const name of ["tauri://drag-leave", "tauri://drag-drop"]) await listen(name, () => host.toggleAttribute("data-dropping", false), { target });
  await listen<{ uid?: unknown; text?: unknown }>("widget-paths-notice", ({ payload }) => {
    if (typeof payload.uid === "string" && typeof payload.text === "string") cards.notice(payload.uid, payload.text);
  }, { target });
  const first = await invoke<AreaWindowSettings>("desktop_area_settings");
  if (first.editing) host.style.visibility = "hidden";
  await apply(first);
}
