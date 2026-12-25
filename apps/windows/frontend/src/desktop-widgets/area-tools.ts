import type { AreaCardsHandle } from "./area-cards";

/** Tempo sobre o cartão até os botões aparecerem, mesmo com o mouse em movimento. */
const SHOW_AFTER = 90;
/** Com os botões de um cartão à vista, tempo sobre outro cartão até eles trocarem de dono. */
const SWITCH_AFTER = 180;
/** Tempo com os botões à vista até o painel de opções ser carregado, para o clique abri-lo na hora. */
const PREPARE_AFTER = 150;
/** Tempo fora do cartão e dos botões até eles sumirem. */
const HIDE_AFTER = 350;
/** Sem nenhum movimento do mouse por este tempo, os botões somem: o aviso de saída nem sempre chega à janela. */
const FORGET_AFTER = 5_000;
/** Largura da coluna de botões, com o vão até o cartão. */
const TOOLS_WIDTH = 44;

/** O que os botões precisam da janela de widgets. */
export interface AreaToolsOptions {
  cards: AreaCardsHandle;
  /** `true` durante um arraste ou a edição: os botões não aparecem. */
  busy(): boolean;
  /** Carrega o painel de opções sem mostrá-lo. */
  prepare(): void;
  /** Abre o painel de opções do cartão e termina quando ele aparece. @param uid Cartão. */
  configure(uid: string): Promise<void>;
  /** Abre a edição da área inteira e termina quando ela aparece. @param uid Cartão de onde veio o pedido. */
  edit(uid: string): Promise<void>;
  /** Diz se falta algo para o cartão funcionar. @param uid Cartão. */
  needsAttention(uid: string): boolean;
  /** A área clicável da janela mudou. */
  onChange(): void;
}

/** Controle dos botões. */
export interface AreaToolsHandle {
  /** Retângulo dos botões, para a janela receber o clique ali; `undefined` com eles escondidos. */
  rect(): DOMRect | undefined;
  /** Esconde os botões já. */
  hide(): void;
}

const ICONS = {
  configure: "M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4",
  edit: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM17 14v6M14 17h6",
} as const;

/**
 * Mostra, ao lado do cartão sob o mouse, os botões Configurar e Editar a área.
 * @param host Superfície que contém os cartões.
 * @param options Ações e situação da janela.
 */
export function setupAreaTools(host: HTMLElement, options: AreaToolsOptions): AreaToolsHandle {
  const tools = document.createElement("div");
  tools.className = "area-tools";
  tools.hidden = true;
  let uid = "";
  /** Cartão que vai receber os botões quando o tempo de espera acabar. */
  let waiting = "";
  let showing = 0;
  let hiding = 0;
  let preparing = 0;
  /** `true` entre o clique e o painel aparecer: o botão continua à vista, mostrando que o clique valeu. */
  let opening = false;

  /** Cria um botão da coluna. @param path Desenho. @param label Nome. @param run Ação. */
  function button(path: string, label: string, run: (uid: string) => Promise<void>): HTMLButtonElement {
    const control = document.createElement("button");
    control.type = "button";
    control.title = label;
    control.setAttribute("aria-label", label);
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const shape = document.createElementNS("http://www.w3.org/2000/svg", "path");
    shape.setAttribute("d", path);
    svg.append(shape);
    control.append(svg);
    control.addEventListener("click", () => {
      if (!uid || opening) return;
      opening = true;
      control.toggleAttribute("data-busy", true);
      void run(uid).finally(() => {
        opening = false;
        control.toggleAttribute("data-busy", false);
        hide();
      });
    });
    return control;
  }
  const configure = button(ICONS.configure, "Configurar", options.configure);
  tools.append(configure, button(ICONS.edit, "Editar a área", options.edit));
  host.append(tools);

  function hide(): void {
    if (opening) return;
    window.clearTimeout(showing);
    window.clearTimeout(hiding);
    window.clearTimeout(preparing);
    waiting = "";
    uid = "";
    if (tools.hidden) return;
    tools.hidden = true;
    options.onChange();
  }

  /** Coloca os botões ao lado do cartão, do lado que tiver espaço. @param next Cartão. */
  function show(next: string): void {
    waiting = "";
    if (opening) return;
    const box = options.cards.card(next)?.getBoundingClientRect();
    if (!box || options.busy()) return;
    uid = next;
    const right = box.right + TOOLS_WIDTH <= window.innerWidth;
    tools.dataset.side = right ? "right" : "left";
    tools.style.left = `${right ? box.right : box.left - TOOLS_WIDTH}px`;
    tools.style.top = `${box.top}px`;
    configure.toggleAttribute("data-alert", options.needsAttention(next));
    tools.hidden = false;
    window.clearTimeout(preparing);
    preparing = window.setTimeout(options.prepare, PREPARE_AFTER);
    options.onChange();
  }

  /** Desiste de mostrar os botões no cartão que estava esperando. */
  function forget(): void {
    window.clearTimeout(showing);
    waiting = "";
  }

  host.addEventListener("pointermove", (event) => {
    if (options.busy() || event.buttons !== 0) {
      if (uid || waiting) hide();
      return;
    }
    const over = event.target instanceof Element ? event.target.closest<HTMLElement>(".area-tools, .dw-card") : null;
    window.clearTimeout(hiding);
    if (!over) {
      forget();
      hiding = window.setTimeout(hide, HIDE_AFTER);
      return;
    }
    hiding = window.setTimeout(hide, FORGET_AFTER);
    const next = over === tools ? "" : over.dataset.uid ?? "";
    if (!next || next === uid) {
      forget();
      return;
    }
    // A espera conta desde a entrada no cartão: continuar mexendo o mouse nele não a recomeça.
    if (next === waiting) return;
    forget();
    waiting = next;
    // Passar por cima de outro cartão a caminho dos botões não troca o dono deles na hora.
    showing = window.setTimeout(() => show(next), uid ? SWITCH_AFTER : SHOW_AFTER);
  });
  document.documentElement.addEventListener("pointerleave", () => {
    forget();
    window.clearTimeout(hiding);
    hiding = window.setTimeout(hide, HIDE_AFTER);
  });
  host.addEventListener("pointerdown", (event) => {
    if (event.target instanceof Element && !event.target.closest(".area-tools")) hide();
  });

  return { rect: () => (tools.hidden ? undefined : tools.getBoundingClientRect()), hide };
}
