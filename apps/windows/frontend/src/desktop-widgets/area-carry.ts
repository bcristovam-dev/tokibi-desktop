import { mountAreaCards, type AreaCardsHandle } from "./area-cards";
import { AREA_MARGIN, cardPixels, cellOrigin, parseAreaLayout, type AreaWidgetEntry } from "./area-model";
import type { Feeds } from "./bar-feeds";

/** Ponto do cartão que a pessoa segurou, em pixels CSS a partir do canto dele. */
export interface CarryGrab {
  x: number;
  y: number;
}

/** Etapa enviada ao Core: ponteiro andando, cartão solto ou arraste encerrado sem trocar de monitor. */
export type CarryPhase = "move" | "drop" | "cancel";

/** Envia uma etapa ao Core. O retorno diz se o cartão está (ou ficou) em outro monitor. */
export type CarrySend = (uid: string, grab: CarryGrab, phase: CarryPhase) => Promise<boolean>;

/** Lado de onde o cartão sai. */
export interface CarrySender {
  /**
   * O ponteiro está fora da janela: o Core passa a acompanhar o cartão no outro monitor.
   * @param uid Cartão arrastado.
   * @param grab Ponto segurado.
   */
  follow(uid: string, grab: CarryGrab): void;
  /** O ponteiro voltou para a janela de origem. */
  home(): void;
  /** Diz se o cartão está sobre outro monitor agora. */
  away(): boolean;
  /**
   * Termina o arraste.
   * @param drop `true` para deixar o cartão no monitor sob o ponteiro.
   * @returns `moved` se ele mudou de monitor, `home` se continua no de origem e `refused` se o outro não tem espaço.
   */
  finish(drop: boolean): Promise<"moved" | "home" | "refused">;
}

/** Espera o próximo quadro; o limite evita parar se o navegador suspender os quadros. */
function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(resolve, 40);
    window.requestAnimationFrame(() => { window.clearTimeout(timer); resolve(); });
  });
}

/**
 * Acompanha um cartão que saiu da janela do monitor. O Core lê a posição do mouse; daqui vão só o cartão e o ponto segurado,
 * um aviso de cada vez, enquanto o ponteiro estiver fora.
 * @param send Envio de cada etapa ao Core.
 */
export function createCarrySender(send: CarrySend): CarrySender {
  let traveling: { uid: string; grab: CarryGrab } | undefined;
  /** Último cartão acompanhado: o Core precisa saber do fim mesmo se ele voltou para casa. */
  let last: { uid: string; grab: CarryGrab } | undefined;
  let loop: Promise<void> | undefined;
  let outside = false;

  /** Repete o aviso a cada quadro até o ponteiro voltar ou o arraste acabar. */
  async function run(): Promise<void> {
    while (traveling) {
      const { uid, grab } = traveling;
      const reached = await send(uid, grab, "move").catch(() => false);
      outside = traveling !== undefined && reached;
      await nextFrame();
    }
    outside = false;
  }

  return {
    follow(uid, grab) {
      traveling = { uid, grab };
      last = traveling;
      loop ??= run().finally(() => { loop = undefined; });
    },
    home() {
      if (!traveling) return;
      const { uid, grab } = traveling;
      traveling = undefined;
      outside = false;
      // Mais um aviso, já com o ponteiro de volta: o Core tira o desenho do outro monitor.
      void (loop ?? Promise.resolve()).then(() => (last && !traveling ? send(uid, grab, "move") : false)).catch(() => false);
    },
    away: () => outside,
    async finish(drop) {
      const ended = last;
      traveling = undefined;
      last = undefined;
      outside = false;
      if (!ended) return "home";
      await loop;
      try {
        return (await send(ended.uid, ended.grab, drop ? "drop" : "cancel")) ? "moved" : "home";
      } catch (error) {
        console.error(error);
        return "refused";
      }
    },
  };
}

/** O que o Core manda à janela do monitor que está recebendo o cartão. */
export interface CarryView {
  card: AreaWidgetEntry;
  style: string;
  /** Canto do cartão, em pixels CSS deste monitor. */
  x: number;
  y: number;
  /** Célula onde ele vai ficar, ou `null` quando não há espaço. */
  spot: [number, number] | null;
}

/** Lado que recebe o cartão. */
export interface CarryGuest {
  /** Desenha o cartão sob o ponteiro e a marca do lugar. @param view Posição enviada pelo Core. */
  show(view: CarryView): void;
  /** Tira o cartão visitante da tela. */
  hide(): void;
  /** Cartão visitante em exibição, ou vazio. */
  uid(): string;
}

/**
 * Desenha, por cima dos cartões do monitor, o que vem chegando de outro monitor.
 * @param parent Elemento que recebe a camada.
 * @param feeds Fontes de dados da janela, para o cartão chegar com o conteúdo dele.
 */
export function mountCarryGuest(parent: HTMLElement, feeds: Feeds): CarryGuest {
  let layer: HTMLElement | undefined;
  let cards: AreaCardsHandle | undefined;
  let ghost: HTMLElement | undefined;
  let shown = "";

  /** Desfaz a camada; ela só existe durante a visita. */
  function hide(): void {
    cards?.dispose();
    layer?.remove();
    layer = undefined;
    cards = undefined;
    ghost = undefined;
    shown = "";
  }

  return {
    hide,
    uid: () => shown,
    show(view) {
      // O cartão vem de outra janela: passa pela mesma validação do layout.
      const layout = parseAreaLayout({ style: view.style, widgets: [{ ...view.card, col: 0, row: 0 }] });
      const entry = layout.widgets[0];
      if (!entry) return;
      if (shown !== entry.uid) {
        hide();
        // As mesmas regras visuais da área valem para o visitante.
        layer = document.createElement("div");
        layer.className = "area-live area-guest";
        layer.setAttribute("aria-hidden", "true");
        const surface = document.createElement("div");
        surface.className = "area-guest-card";
        ghost = document.createElement("div");
        ghost.className = "area-ghost";
        layer.append(ghost, surface);
        parent.append(layer);
        cards = mountAreaCards(surface, { feeds, interactive: false });
        cards.update(layout, { cols: entry.w, rows: entry.h });
        layer.dataset.cardStyle = layout.style;
        cards.card(entry.uid)?.setAttribute("data-dragging", "");
        shown = entry.uid;
      }
      const card = cards?.card(entry.uid);
      // O cartão nasce na primeira célula, então o deslocamento desconta a margem da grade.
      if (card) card.style.transform = `translate(${view.x - AREA_MARGIN}px, ${view.y - AREA_MARGIN}px)`;
      layer?.toggleAttribute("data-full", view.spot === null);
      if (!ghost) return;
      ghost.hidden = view.spot === null;
      if (!view.spot) return;
      const origin = cellOrigin(view.spot[0], view.spot[1]);
      const size = cardPixels(entry.w, entry.h);
      ghost.style.cssText = `left:${origin.left}px;top:${origin.top}px;width:${size.width}px;height:${size.height}px`;
    },
  };
}
