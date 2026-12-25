import type { BarSize } from "./catalog";
import { widgetById } from "./catalog";
import type { FeedKind, Feeds } from "./bar-feeds";
import { fillWidgetPanel, paintLead, pickWidgetPaths, tickWidgetClocks, widgetActions, widgetInnerAction, widgetAreaBody, widgetClocksRunning, widgetFace, widgetFeedKinds, widgetIsBlocked, widgetNeedsSetup, type WidgetFace } from "./bar-widgets";
import { areaFace } from "./area-faces";
import { widgetGuide } from "./widget-guide";
import { cardPixels, cellOrigin, fitsGrid, type AreaGrid, type AreaLayout, type AreaWidgetEntry } from "./area-model";

/** Opções de `mountAreaCards`. */
export interface AreaCardsOptions {
  /** Fontes de dados (reais na janela da área, de exemplo no editor). */
  feeds: Feeds;
  /** `true` na janela da área de trabalho: o clique aciona o widget (Pomodoro, Timer…). `false` no editor. */
  interactive: boolean;
  /**
   * Abre as opções de um cartão: no clique em um que ainda não funciona e no botão direito dos que não o usam.
   * @param uid Cartão.
   */
  onOptions?(uid: string): void;
}

/** Controle devolvido por `mountAreaCards`. */
export interface AreaCardsHandle {
  /**
   * Desenha o layout; cartões que não cabem na grade não aparecem.
   * @param layout Layout do monitor.
   * @param grid Grade do monitor.
   * @returns Quantos cartões ficaram fora da grade.
   */
  update(layout: AreaLayout, grid: AreaGrid): number;
  /** Elemento de um cartão, para o editor ligar arrastar e selecionar. @param uid Identificador do cartão. */
  card(uid: string): HTMLElement | undefined;
  /** Diz se falta algo para o cartão funcionar. @param uid Cartão. */
  needsSetup(uid: string): boolean;
  /** Mostra um aviso curto por cima de um cartão, por alguns segundos. @param uid Cartão. @param text Aviso. */
  notice(uid: string, text: string): void;
  /** Desliga assinaturas e timers. */
  dispose(): void;
}

/** Elementos de um cartão montado. */
interface CardNode {
  entry: AreaWidgetEntry;
  root: HTMLElement;
  head: HTMLElement;
  lead: HTMLElement;
  name: HTMLElement;
  strong: HTMLElement;
  small: HTMLElement;
  bar: HTMLElement;
  fill: HTMLElement;
  panel: HTMLElement;
  /** Conteúdo próprio dos widgets que não usam a face simples (Previsão, Condições, Relógio analógico). */
  body: HTMLElement;
  /** Assinatura da última face escrita, para não refazer o DOM sem necessidade. */
  last: string;
}

/**
 * Cria um elemento HTML com classe opcional.
 * @param tag Nome da tag.
 * @param className Classe CSS, quando houver.
 */
function make<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

/**
 * Largura equivalente na barra (1× a 4×) usada para escolher quanto texto o widget mostra.
 * @param w Largura do cartão, em células.
 */
function barSizeFor(w: number): BarSize {
  return w >= 4 ? 4 : w >= 2 ? 3 : 1;
}

/** Forma do cartão: célula única, faixa de uma linha ou bloco de duas linhas ou mais. */
function shapeOf(entry: AreaWidgetEntry): "cell" | "wide" | "block" {
  if (entry.h >= 2) return "block";
  return entry.w >= 2 ? "wide" : "cell";
}

/**
 * Desenha os cartões de widgets de um layout dentro de `surface` (a superfície tem o tamanho do monitor, em pixels).
 * @param surface Elemento posicionado que recebe os cartões.
 * @param options Fontes de dados e modo.
 * @returns Controle para atualizar o layout e desligar tudo.
 */
export function mountAreaCards(surface: HTMLElement, options: AreaCardsOptions): AreaCardsHandle {
  const { feeds, interactive } = options;
  surface.classList.add("dw-surface");
  const nodes = new Map<string, CardNode>();
  const subscriptions = new Map<FeedKind, () => void>();
  let current: AreaLayout = { style: "vidro", widgets: [] };
  let visible: string[] = [];
  let tick = 0;
  let frame = 0;
  let disposed = false;

  /**
   * Cria os elementos de um cartão.
   * @param entry Posição, tamanho e widget do cartão.
   */
  function createNode(entry: AreaWidgetEntry): CardNode {
    const root = make("div", "dw-card");
    root.dataset.uid = entry.uid;
    root.dataset.widget = entry.id;
    const head = make("div", "dw-head");
    const lead = make("span", "dw-lead");
    const name = make("span", "dw-name");
    head.append(lead, name);
    const main = make("div", "dw-main");
    const strong = make("strong");
    const small = make("small");
    main.append(strong, small);
    const bar = make("i", "dw-bar");
    const fill = make("b");
    bar.append(fill);
    const panel = make("div", "dw-panel");
    const body = make("div", "dw-body");
    root.append(head, main, bar, panel, body);
    const node: CardNode = { entry, root, head, lead, name, strong, small, bar, fill, panel, body, last: "" };
    if (interactive) bindNode(node);
    return node;
  }

  /** Mostra um aviso curto por cima de um cartão. @param uid Cartão. @param text Aviso; vazio não mostra nada. */
  function notice(uid: string, text: string): void {
    const root = nodes.get(uid)?.root;
    if (!root || !text) return;
    root.querySelector(":scope > .dw-notice")?.remove();
    const note = make("p", "dw-notice");
    note.setAttribute("role", "status");
    note.textContent = text;
    root.append(note);
    window.setTimeout(() => note.remove(), 4_000);
  }
  // Os botões de dentro do desenho avisam por evento, sem conhecer o cartão em que estão.
  surface.addEventListener("dw-notice", (event) => {
    const uid = event.target instanceof Element ? event.target.closest<HTMLElement>(".dw-card")?.dataset.uid : undefined;
    if (uid && event instanceof CustomEvent && typeof event.detail === "string") notice(uid, event.detail);
  });

  /** Diz se falta algo para o cartão ter conteúdo, nele mesmo ou em outra tela do Tokibi. @param node Cartão. */
  const needsSetup = (node: CardNode): boolean => widgetNeedsSetup(node.entry.id, node.entry.config) || widgetIsBlocked(node.entry.id, feeds)
    // Com o painel de opções, o clique também explica o que se resolve fora do Tokibi.
    || (options.onOptions !== undefined && widgetGuide(node.entry.id, node.entry.config, feeds).tone === "missing");

  /** Marca o cartão como botão só enquanto o clique faz algo: um cartão sem cidade ou sem conta leva ao ajuste. @param node Cartão. */
  function syncButton(node: CardNode): void {
    const actions = widgetActions(node.entry.id);
    const button = Boolean(actions.click || actions.secondary) || needsSetup(node);
    if ((node.root.getAttribute("role") === "button") === button) return;
    if (button) {
      node.root.tabIndex = 0;
      node.root.setAttribute("role", "button");
    } else {
      node.root.removeAttribute("tabindex");
      node.root.removeAttribute("role");
    }
  }

  /**
   * Liga o clique, o botão direito e a roda do mouse de um cartão da janela da área.
   * @param node Cartão já criado.
   */
  function bindNode(node: CardNode): void {
    const actions = widgetActions(node.entry.id);
    syncButton(node);
    node.root.addEventListener("click", (event) => {
      // Botão próprio do desenho (volta, pular fase, minutos): roda a ação dele e não o clique do cartão.
      const inner = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-act]") : null;
      if (inner && node.root.contains(inner) && inner.dataset.act) {
        widgetInnerAction(node.entry.id, inner.dataset.act, inner.dataset.val ?? "");
        renderAll();
        schedule();
        return;
      }
      // Cartão ainda sem conteúdo: a escolha abre ali mesmo.
      if (needsSetup(node)) {
        const { uid, id } = node.entry;
        // Prateleira e Pastas favoritas abrem a janela do Windows; os outros explicam o que falta ao lado do cartão.
        if (id !== "shelf" && id !== "favs") {
          options.onOptions?.(uid);
          return;
        }
        void pickWidgetPaths(id, uid).then((text) => notice(uid, text));
        return;
      }
      if (!actions.click) return;
      actions.click({ config: node.entry.config, uid: node.entry.uid });
      renderAll();
      schedule();
    });
    node.root.addEventListener("contextmenu", (event) => {
      if (!actions.secondary) {
        if (options.onOptions) {
          event.preventDefault();
          options.onOptions(node.entry.uid);
        }
        return;
      }
      event.preventDefault();
      actions.secondary();
      renderAll();
      schedule();
    });
    node.root.addEventListener("wheel", (event) => {
      if (!actions.wheel) return;
      event.preventDefault();
      actions.wheel(event.deltaY < 0 ? 1 : -1);
      renderAll();
    }, { passive: false });
  }

  /**
   * Escreve o conteúdo de um cartão no DOM só se algo mudou.
   * @param node Cartão a atualizar.
   * @param now Instante usado nos relógios.
   */
  function paint(node: CardNode, now: Date): void {
    const { entry } = node;
    if (interactive) syncButton(node);
    // Widgets com conteúdo próprio desenham no `body` e só refazem o DOM quando a chave muda.
    const context = { w: entry.w, h: entry.h, now, feeds, config: entry.config, uid: entry.uid };
    const designed = areaFace(entry.id, context);
    const custom = designed ?? widgetAreaBody(entry.id, entry.w, entry.h, feeds, now, entry.config, entry.uid);
    if (custom) {
      const signature = `body|${entry.w}x${entry.h}|${custom.key}`;
      if (signature === node.last) return;
      node.last = signature;
      node.root.dataset.custom = "";
      // Desenho do Catálogo: o cartão ganha o visual do mockup (`data-face`), a aparência própria e a cor do estilo Colorido.
      if (designed) node.root.dataset.face = entry.id;
      else node.root.removeAttribute("data-face");
      if (designed?.look) node.root.dataset.look = designed.look;
      else node.root.removeAttribute("data-look");
      node.root.style.setProperty("--cg", designed?.gradient ?? "");
      node.root.style.setProperty("--f-pad", designed?.padding ?? "");
      for (const key of ["--f-ink", "--f-sub", "--f-edge"] as const) {
        const value = designed?.vars?.[key];
        if (value) node.root.style.setProperty(key, value);
        else node.root.style.removeProperty(key);
      }
      node.root.dataset.shape = shapeOf(entry);
      node.root.title = custom.label;
      node.body.replaceChildren();
      custom.render(node.body);
      return;
    }
    node.root.removeAttribute("data-custom");
    node.root.removeAttribute("data-face");
    node.root.removeAttribute("data-look");
    const size = barSizeFor(entry.w);
    const face: WidgetFace | undefined = widgetFace(entry.id, size, feeds, now, entry.config);
    if (!face) return;
    const shape = shapeOf(entry);
    const signature = JSON.stringify([entry.w, entry.h, face]);
    if (signature === node.last) return;
    node.last = signature;
    node.root.dataset.shape = shape;
    node.root.title = face.label;
    node.name.textContent = widgetById(entry.id)?.name ?? entry.id;
    // Mesmo desenho da barra (clima 3D, anel, folha, capa ou ícone), com a classe base do cartão.
    paintLead(node.lead, face, "dw-lead");
    node.root.dataset.tone = face.tone ?? "";
    node.lead.hidden = !face.weather && !face.symbol && !face.leaf && face.ring === undefined && !face.art;
    node.strong.textContent = face.text;
    node.small.textContent = face.detail ?? "";
    node.small.hidden = !face.detail;
    node.bar.hidden = face.bar === undefined;
    if (face.bar !== undefined) node.fill.style.width = `${Math.round(Math.max(0, Math.min(1, face.bar)) * 100)}%`;
    // Cartões de duas linhas ou mais mostram também o painel detalhado do widget (clima, sistema, mídia).
    node.panel.replaceChildren();
    node.panel.hidden = !(shape === "block" && fillWidgetPanel(entry.id, node.panel, size, feeds));
    if (node.panel.hidden) node.panel.replaceChildren();
  }

  /** Redesenha todos os cartões visíveis. */
  function renderAll(): void {
    if (disposed) return;
    const now = new Date();
    tickWidgetClocks(now);
    // Só os cartões que cabem na grade gastam trabalho de desenho.
    for (const uid of visible) {
      const node = nodes.get(uid);
      if (node) paint(node, now);
    }
  }

  /** Pede um redesenho no próximo quadro; várias notificações seguidas viram uma só. */
  function queueRender(): void {
    if (frame || disposed) return;
    frame = window.requestAnimationFrame(() => {
      frame = 0;
      renderAll();
    });
  }

  /** Reprograma o relógio interno: 1 s com contador correndo, 15 s caso contrário, parado com a página oculta. */
  function schedule(): void {
    window.clearTimeout(tick);
    if (disposed || visible.length === 0) return;
    tick = window.setTimeout(() => {
      if (!document.hidden) renderAll();
      schedule();
    }, widgetClocksRunning() ? 1_000 : 15_000);
  }

  /**
   * Liga as fontes de dados que os cartões pedem e desliga as que ninguém mais usa.
   * @param wanted Fontes necessárias agora.
   */
  function syncFeeds(wanted: ReadonlySet<FeedKind>): void {
    // Cancela primeiro as fontes que saíram do layout para não deixar coleta rodando à toa.
    for (const [kind, stop] of [...subscriptions]) {
      if (wanted.has(kind)) continue;
      stop();
      subscriptions.delete(kind);
    }
    for (const kind of wanted) {
      if (!subscriptions.has(kind)) subscriptions.set(kind, feeds.subscribe(kind, queueRender));
    }
  }

  return {
    update(layout, grid) {
      current = layout;
      surface.dataset.cardStyle = layout.style;
      const shown = layout.widgets.filter((entry) => fitsGrid(entry, grid));
      visible = shown.map((entry) => entry.uid);
      // Reaproveita cada elemento (e o estado de foco) quando o cartão já existia.
      for (const entry of shown) {
        const existing = nodes.get(entry.uid);
        if (existing && existing.entry.id === entry.id) {
          if (existing.entry.w !== entry.w || existing.entry.h !== entry.h) existing.last = "";
          existing.entry = entry;
        } else {
          existing?.root.remove();
          nodes.set(entry.uid, createNode(entry));
        }
        const node = nodes.get(entry.uid)!;
        const { left, top } = cellOrigin(entry.col, entry.row);
        const { width, height } = cardPixels(entry.w, entry.h);
        // Muda só a posição e o tamanho: trocar o `style` inteiro apagaria a cor e o respiro que `paint` pôs no cartão.
        node.root.style.left = `${left}px`;
        node.root.style.top = `${top}px`;
        node.root.style.width = `${width}px`;
        node.root.style.height = `${height}px`;
        if (node.root.parentElement !== surface) surface.append(node.root);
      }
      for (const [uid, node] of [...nodes]) {
        if (shown.some((entry) => entry.uid === uid)) continue;
        node.root.remove();
        nodes.delete(uid);
      }
      const wanted = new Set<FeedKind>();
      for (const entry of shown) for (const kind of widgetFeedKinds(entry.id)) wanted.add(kind);
      syncFeeds(wanted);
      renderAll();
      schedule();
      return current.widgets.length - shown.length;
    },
    card: (uid) => nodes.get(uid)?.root,
    needsSetup(uid) {
      const node = nodes.get(uid);
      return node !== undefined && needsSetup(node);
    },
    notice,
    dispose() {
      disposed = true;
      window.clearTimeout(tick);
      window.cancelAnimationFrame(frame);
      for (const stop of subscriptions.values()) stop();
      subscriptions.clear();
      for (const node of nodes.values()) node.root.remove();
      nodes.clear();
    },
  };
}
