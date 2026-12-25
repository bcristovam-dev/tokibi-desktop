import type { AreaCardsHandle } from "./area-cards";
import type { CarryGrab, CarrySender } from "./area-carry";
import { AREA_CELL, AREA_GAP, cardPixels, cellOrigin, nearestFreeSpot, type AreaGrid, type AreaLayout, type AreaWidgetEntry } from "./area-model";

/** Movimento mínimo, em pixels, para um clique virar arraste. */
const DRAG_THRESHOLD = 6;

/** O que o arraste precisa da janela de widgets. */
export interface AreaDragOptions {
  /** Cartões desenhados na janela. */
  cards: AreaCardsHandle;
  /** Layout em uso. */
  layout(): AreaLayout;
  /** Grade do monitor. */
  grid(): AreaGrid;
  /** O arraste começou: a janela precisa mostrar o monitor inteiro, não só os cartões. */
  onStart(): void;
  /** Acompanha o cartão quando o ponteiro passa para outro monitor. */
  carry: CarrySender;
  /**
   * O arraste terminou, tendo o cartão mudado de lugar ou não.
   * @param moved Cartão com a célula nova, ou `undefined` se ele voltou para onde estava.
   */
  onEnd(moved: AreaWidgetEntry | undefined): void;
  /** O cartão foi solto fora desta janela. @param entry Cartão com o lugar livre mais perto da borda, usado se não houver outro monitor ali. */
  onLeave(entry: AreaWidgetEntry): void;
}

/** Controle do arraste. */
export interface AreaDragHandle {
  /** Diz se há um cartão sendo arrastado agora. */
  active(): boolean;
}

/**
 * Permite arrastar os cartões na própria área de trabalho. Um clique sem movimento continua acionando o widget.
 * @param host Superfície que contém os cartões.
 * @param options Leitura do layout e avisos de início e fim.
 */
export function setupAreaDrag(host: HTMLElement, options: AreaDragOptions): AreaDragHandle {
  const ghost = document.createElement("div");
  ghost.className = "area-ghost";
  ghost.hidden = true;
  host.append(ghost);
  let drag: { entry: AreaWidgetEntry; card: HTMLElement; pointerId: number; startX: number; startY: number; grab: CarryGrab; outside: boolean; moved: boolean; col: number; row: number } | undefined;

  /** Limpa o visual do arraste e devolve o que estava em andamento. */
  function clear(): typeof drag {
    const finished = drag;
    drag = undefined;
    if (!finished) return undefined;
    finished.card.style.transform = "";
    finished.card.removeAttribute("data-dragging");
    ghost.hidden = true;
    if (host.hasPointerCapture(finished.pointerId)) host.releasePointerCapture(finished.pointerId);
    return finished;
  }

  host.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || drag || !(event.target instanceof Element)) return;
    const card = event.target.closest<HTMLElement>(".dw-card");
    const entry = options.layout().widgets.find((item) => item.uid === card?.dataset.uid);
    if (!card || !entry) return;
    const box = card.getBoundingClientRect();
    const grab = { x: event.clientX - box.left, y: event.clientY - box.top };
    drag = { entry, card, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, grab, outside: false, moved: false, col: entry.col, row: entry.row };
  });
  host.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    // O botão foi solto fora da janela e o aviso não chegou aqui.
    if ((event.buttons & 1) === 0) {
      if (clear()?.moved) options.onEnd(undefined);
      return;
    }
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      drag.moved = true;
      host.setPointerCapture(event.pointerId);
      drag.card.setAttribute("data-dragging", "");
      options.onStart();
    }
    drag.card.style.transform = `translate(${dx}px, ${dy}px)`;
    // Passou da borda: o Core vê em que monitor o ponteiro está e mostra o cartão lá.
    drag.outside = event.clientX < 0 || event.clientY < 0 || event.clientX >= window.innerWidth || event.clientY >= window.innerHeight;
    if (drag.outside) options.carry.follow(drag.entry.uid, drag.grab);
    else options.carry.home();
    const step = AREA_CELL + AREA_GAP;
    const spot = nearestFreeSpot(options.layout().widgets, options.grid(), drag.entry, drag.entry.col + dx / step, drag.entry.row + dy / step);
    drag.col = spot.col;
    drag.row = spot.row;
    // A marca tracejada mostra onde o cartão vai ficar: sempre um lugar livre.
    const origin = cellOrigin(spot.col, spot.row);
    const size = cardPixels(drag.entry.w, drag.entry.h);
    ghost.style.cssText = `left:${origin.left}px;top:${origin.top}px;width:${size.width}px;height:${size.height}px`;
    ghost.hidden = drag.outside && options.carry.away();
  });
  host.addEventListener("pointerup", (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const finished = clear();
    if (!finished?.moved) return;
    // O clique que segue o arraste não pode acionar o widget.
    const swallow = (click: MouseEvent): void => { click.stopPropagation(); click.preventDefault(); };
    window.addEventListener("click", swallow, { capture: true, once: true });
    window.setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
    const { entry, col, row } = finished;
    if (finished.outside) {
      options.onLeave({ ...entry, col, row });
      return;
    }
    options.onEnd(col === entry.col && row === entry.row ? undefined : { ...entry, col, row });
  });
  host.addEventListener("pointercancel", (event) => {
    if (drag?.pointerId === event.pointerId && clear()?.moved) options.onEnd(undefined);
  });

  return { active: () => drag?.moved === true };
}
