import { mountAreaCards, type AreaCardsHandle } from "./area-cards";
import { mountBarWidgets, type BarWidgetsHandle } from "./bar-widgets";
import { createSampleFeeds, type Feeds } from "./bar-feeds";
import { WIDGET_CATALOG, WIDGET_CATEGORIES, widgetById, type BarSize, type WidgetCategoryId, type WidgetDefinition } from "./catalog";
import {
  AREA_CELL,
  AREA_GAP,
  AREA_MARGIN,
  AREA_READY_IDS,
  AREA_STYLES,
  MAX_AREA_WIDGETS,
  areaSizesOf,
  cardPixels,
  cellOrigin,
  findFreeSpot,
  fitsGrid,
  gridFor,
  newAreaUid,
  overlaps,
  parseAreaLayout,
  type AreaGrid,
  type AreaLayout,
  type AreaWidgetEntry,
} from "./area-model";
import { BAR_READY_IDS, BAR_SIZE_WIDTH, BAR_UID, MAX_TASKBAR_WIDGETS, parseTaskbarWidgets, type TaskbarWidgetEntry } from "./model";
import { defaultConfig } from "./widget-config";

/** O que a janela principal entrega ao abrir o modo de edição. */
export interface EditState {
  /** Monitor editado e o tamanho dele, em pixels CSS (o mesmo que a janela da área usa). */
  monitor: { id: string; width: number; height: number; label?: string };
  /** Layout do monitor (validado aqui). */
  layout: unknown;
  /** Lista de widgets da barra de tarefas (validada aqui). */
  bar: unknown;
  /** Monitor da barra no Windows; vazio é a principal. */
  barMonitor: string;
  /** Visual da barra, para a faixa de edição ficar igual à barra real. */
  barLook: { style: string; format: string; height: string; tone: string; fill?: boolean };
}

/** Mudança que a edição devolve à janela principal, que valida e grava. */
export type EditChange =
  | { kind: "area"; monitor: string; layout: AreaLayout }
  | { kind: "bar"; widgets: TaskbarWidgetEntry[] };

/** Widget que o painel de opções vai mostrar. Sem `uid`, é um widget da barra, com a largura em `w`. */
export interface EditPick {
  uid?: string;
  id: string;
  w: number;
  h: number;
  config?: string;
}

/** Widget ajustado no painel de opções, como a janela principal o guardou; `card` nulo diz que ele foi removido. */
export interface EditedCard {
  monitor: string;
  /** Cartão da área ou, na barra, `bar:` e o tipo do widget. */
  uid: string;
  card: { w: number; h: number; col?: number; row?: number; config?: string | null } | null;
}

/** Ligação da edição com o resto do aplicativo (no app, o Core; nos testes, um dublê). */
export interface EditBridge {
  /** Lê o estado guardado ao abrir. */
  loadState(): Promise<EditState>;
  /** Envia uma mudança. */
  commit(change: EditChange): void;
  /** Pede para fechar a edição. */
  close(): void;
  /**
   * Abre o painel de opções ao lado de um widget e termina quando ele aparece.
   * @param pick Widget.
   * @param anchor Lugar dele na tela.
   */
  configure(pick: EditPick, anchor: { left: number; top: number; right: number; bottom: number }): Promise<void>;
  /** Carrega o painel de opções sem mostrá-lo, para o clique abri-lo na hora. */
  prepare(): void;
  /** Recebe cada widget ajustado no painel de opções. */
  onCard(handler: (edited: EditedCard) => void): void;
  /** Recebe um estado novo enquanto a edição está aberta (por exemplo, ao editar outro monitor). */
  onState(handler: (state: EditState) => void): void;
}

/** Controle devolvido por `mountEditMode`. */
export interface EditHandle {
  /** Desliga assinaturas, timers e ouvintes. */
  dispose(): void;
}

/** Cartão ou widget da barra escolhido. */
type Selection = { kind: "area"; uid: string } | { kind: "bar"; id: string };

/** Gesto de mover ou redimensionar um cartão da área. */
interface Gesture {
  mode: "move" | "resize";
  uid: string;
  pointerId: number;
  startX: number;
  startY: number;
  dir: string;
  moved: boolean;
  target: { col: number; row: number; w: number; h: number };
  valid: boolean;
}

/** Caminhos dos ícones (viewBox 24). */
const ICONS = {
  style: "M12 3a9 9 0 1 0 0 18c1.2 0 2-.8 2-1.8 0-.5-.2-.9-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4c0-4.4-4-8-9-8Z M7.5 11h.01 M10 7.5h.01 M14.5 7.5h.01",
  options: "M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4",
  trash: "M5 7h14M10 7V5h4v2M7 7l.8 12h8.4L17 7",
  close: "M6 6l12 12M18 6L6 18",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM20 20l-4-4",
} as const;

/** Alças do quadro de seleção, na ordem em que são criadas. */
const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;

/** Distância de ponteiro, em pixels, antes de um clique virar arrasto. */
const DRAG_START = 4;
/** Passo entre duas células vizinhas, em pixels. */
const STEP = AREA_CELL + AREA_GAP;
/** Largura da gaveta da Galeria, em pixels (o CSS lê o mesmo valor por `--edit-drawer`). */
const DRAWER_WIDTH = 392;

/** Nomes curtos dos tamanhos usados no mockup. */
const AREA_SIZE_LABELS: Record<string, string> = { "1x1": "P", "2x1": "M", "2x2": "G", "4x1": "Largo" };
const BAR_SIZE_LABELS: Record<BarSize, string> = { 1: "P", 2: "M", 3: "G", 4: "Largo" };

/**
 * Cria um elemento HTML com classe e texto opcionais.
 * @param tag Nome da tag.
 * @param className Classe CSS, quando houver.
 * @param text Texto simples (nunca HTML).
 */
function make<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * Cria um ícone SVG de traço.
 * @param path Caminho do desenho (viewBox 24).
 */
function icon(path: string): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const shape = document.createElementNS("http://www.w3.org/2000/svg", "path");
  shape.setAttribute("d", path);
  svg.append(shape);
  return svg;
}

/**
 * Cria um botão de ícone.
 * @param path Desenho do ícone.
 * @param label Nome acessível.
 * @param onClick Ação do clique.
 */
function iconButton(path: string, label: string, onClick: () => void): HTMLButtonElement {
  const control = make("button", "edit-ib");
  control.type = "button";
  control.title = label;
  control.setAttribute("aria-label", label);
  control.append(icon(path));
  control.addEventListener("click", onClick);
  return control;
}

/** Texto de um tamanho de célula: "2×1". */
function cellText(size: string): string {
  return size.replace("x", "×");
}

/**
 * Monta o modo de edição: widgets da área (arrastar, redimensionar) e da barra (arrastar, trocar tamanho),
 * mais a Galeria para adicionar, tudo por cima do monitor.
 * @param root Elemento que recebe a edição (esvaziado antes).
 * @param bridge Ligação com a janela principal.
 */
export async function mountEditMode(root: HTMLElement, bridge: EditBridge): Promise<EditHandle> {
  const feeds: Feeds = createSampleFeeds();
  let monitor = { id: "", width: 1920, height: 1080, label: "" };
  let layout: AreaLayout = { style: "vidro", widgets: [] };
  let bar: TaskbarWidgetEntry[] = [];
  let barMonitor = "";
  let grid: AreaGrid = { cols: 1, rows: 1 };
  let selected: Selection | undefined;
  let gesture: Gesture | undefined;
  let drawerOpen = true;
  let noteTimer = 0;
  let disposed = false;
  let query = "";
  let category: WidgetCategoryId | "" = "";

  const shell = make("div", "edit-root");
  shell.style.setProperty("--edit-drawer", `${DRAWER_WIDTH}px`);
  const dots = make("div", "edit-grid");
  const surface = make("div", "edit-surface");
  const ghost = make("div", "edit-ghost");
  const ghostLabel = make("span", undefined, "Soltar aqui");
  ghost.append(ghostLabel);
  ghost.hidden = true;
  const frame = make("div", "edit-sel");
  frame.hidden = true;
  for (const dir of HANDLES) {
    const handle = make("i", "edit-hd");
    handle.dataset.dir = dir;
    frame.append(handle);
  }
  const toolbar = make("div", "edit-tbar");
  toolbar.setAttribute("role", "toolbar");
  toolbar.hidden = true;
  const pill = make("div", "edit-pill");
  const pillTitle = make("strong", undefined, "Editando widgets");
  const pillNote = make("span", "edit-note");
  pillNote.setAttribute("role", "status");
  const galleryToggle = make("button", "edit-pill-btn", "Widgets");
  galleryToggle.type = "button";
  const doneButton = make("button", "edit-pill-btn edit-pill-done", "Concluir");
  doneButton.type = "button";
  pill.append(pillTitle, pillNote, galleryToggle, doneButton);

  const barWrap = make("div", "edit-barwrap");
  const barFrame = make("div", "edit-bar");
  barWrap.append(barFrame);

  const drawer = make("aside", "edit-drawer");
  drawer.setAttribute("aria-label", "Widgets para adicionar");
  const drawerHead = make("div", "edit-drawer-head");
  const drawerClose = iconButton(ICONS.close, "Fechar a lista de widgets", () => setDrawer(false));
  drawerHead.append(make("h3", undefined, "Adicionar widget"), drawerClose);
  const searchBox = make("label", "edit-search");
  const searchInput = make("input");
  searchInput.type = "search";
  searchInput.placeholder = `Buscar entre ${WIDGET_CATALOG.length} widgets`;
  searchInput.setAttribute("aria-label", "Buscar widgets");
  searchBox.append(icon(ICONS.search), searchInput);
  const chips = make("div", "edit-chips");
  const list = make("ul", "edit-glist");
  drawer.append(drawerHead, searchBox, chips, list);

  shell.append(dots, surface, ghost, frame, barWrap, toolbar, pill, drawer);
  root.replaceChildren(shell);

  const cards: AreaCardsHandle = mountAreaCards(surface, { feeds, interactive: false });

  // ---------------------------------------------------------------- faixa da barra
  const template = document.querySelector<HTMLTemplateElement>("#taskbar-preview-template");
  const preview = template?.content.firstElementChild?.cloneNode(true);
  const dock = preview instanceof HTMLElement ? preview.querySelector<HTMLElement>(".taskbar-preview-dock") : null;
  const rightHost = preview instanceof HTMLElement ? preview.querySelector<HTMLElement>(".taskbar-preview-widgets") : null;
  const appsHost = preview instanceof HTMLElement ? preview.querySelector<HTMLElement>(".taskbar-preview-apps") : null;
  let barHandle: BarWidgetsHandle | undefined;
  let leftHost: HTMLElement | undefined;
  /** Redesenha os widgets da faixa da barra. */
  let barUpdate: () => void = () => {};
  if (preview instanceof HTMLElement && dock && rightHost && appsHost) {
    // Só o que interessa: ícones do Windows ao centro e uma faixa de widgets de cada lado.
    for (const part of preview.querySelectorAll(".taskbar-preview-tray, .taskbar-preview-add")) part.remove();
    leftHost = rightHost.cloneNode(false) as HTMLElement;
    leftHost.classList.add("edit-bar-left");
    rightHost.classList.add("edit-bar-right");
    dock.insertBefore(leftHost, appsHost);
    barFrame.append(preview);
    const lane = leftHost;
    const lanes = {
      host: lane,
      room: 100000,
      get split(): number { return appsHost.getBoundingClientRect().left; },
    };
    barHandle = mountBarWidgets(rightHost, {
      feeds,
      interactive: true,
      flyoutHost: barFrame,
      editor: { onPick: (id) => select({ kind: "bar", id }) },
      onReorder(next) {
        bar = next;
        commitBar();
        render();
      },
    });
    barUpdate = () => barHandle?.update(bar, 100000, false, lanes);
  } else {
    barWrap.hidden = true;
  }

  // ---------------------------------------------------------------- estado
  /** Aplica um estado recebido da janela principal. @param state Estado novo. */
  function applyState(state: EditState): void {
    const width = Number.isFinite(state.monitor?.width) ? Math.max(640, Math.min(16384, state.monitor.width)) : 1920;
    const height = Number.isFinite(state.monitor?.height) ? Math.max(480, Math.min(16384, state.monitor.height)) : 1080;
    monitor = { id: String(state.monitor?.id ?? ""), width, height, label: String(state.monitor?.label ?? "") };
    layout = parseAreaLayout(state.layout);
    bar = parseTaskbarWidgets(state.bar) ?? [];
    barMonitor = typeof state.barMonitor === "string" ? state.barMonitor : "";
    grid = gridFor(width, height);
    selected = undefined;
    surface.style.width = `${width}px`;
    surface.style.height = `${height}px`;
    dots.style.cssText = `left:${AREA_MARGIN - AREA_GAP / 2 - 2}px;top:${AREA_MARGIN - AREA_GAP / 2 - 2}px;width:${grid.cols * STEP + 4}px;height:${grid.rows * STEP + 4}px;background-size:${STEP}px ${STEP}px;background-position:${2 - STEP / 2}px ${2 - STEP / 2}px`;
    for (const name of ["style", "format", "height"] as const) barFrame.dataset[name] = state.barLook?.[name] ?? "";
    barFrame.dataset.tileTone = state.barLook?.tone ?? "";
    barFrame.toggleAttribute("data-fill", state.barLook?.fill === true);
    pillTitle.textContent = monitor.label ? `Editando widgets · ${monitor.label}` : "Editando widgets";
    render();
  }

  /**
   * Traz para as listas daqui o widget ajustado no painel de opções. A janela principal já o guardou, então nada é reenviado.
   * @param edited Widget como ficou.
   */
  function applyCard({ monitor: from, uid, card }: EditedCard): void {
    if (uid.startsWith(BAR_UID)) {
      const id = uid.slice(BAR_UID.length);
      if (from !== barMonitor || !bar.some((item) => item.id === id)) return;
      bar = parseTaskbarWidgets(bar.flatMap<unknown>((item) => (item.id !== id ? [item] : card ? [{ ...item, size: card.w, config: card.config ?? undefined }] : []))) ?? bar;
    } else {
      if (from !== monitor.id || !layout.widgets.some((item) => item.uid === uid)) return;
      layout = parseAreaLayout({
        ...layout,
        widgets: layout.widgets.flatMap((item) => {
          if (item.uid !== uid) return [item];
          return card ? [{ ...item, w: card.w, h: card.h, col: card.col ?? item.col, row: card.row ?? item.row, config: card.config ?? undefined }] : [];
        }),
      });
    }
    render();
    window.requestAnimationFrame(buildToolbar);
  }

  /** Lugar do que está escolhido, em pixels da tela. */
  function selectedRect(): { left: number; top: number; width: number; height: number } | undefined {
    const area = selectedArea();
    if (area) return { ...cellOrigin(area.col, area.row), ...cardPixels(area.w, area.h) };
    const entry = selectedBar();
    const rect = entry && barHandle?.rect(entry.id);
    return rect && { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
  }

  /** Abre o painel de opções do widget escolhido, ao lado dele. */
  function configureSelected(): void {
    const area = selectedArea();
    const entry = selectedBar();
    const rect = selectedRect();
    const pick: EditPick | undefined = area ? { uid: area.uid, id: area.id, w: area.w, h: area.h, config: area.config } : entry && { id: entry.id, w: entry.size, h: 1, config: entry.config };
    if (!pick || !rect) return;
    // Um widget da barra pode estar com uma parte fora da faixa visível.
    const left = Math.max(0, Math.min(rect.left, window.innerWidth - 1));
    const right = Math.max(left + 1, Math.min(rect.left + rect.width, window.innerWidth));
    bridge.configure(pick, { left, top: rect.top, right, bottom: rect.top + rect.height })
      .catch((error: unknown) => note(typeof error === "string" ? error : "Não foi possível abrir as opções"));
  }

  /** Cria o botão que abre as opções do widget escolhido. */
  function configureButton(): HTMLButtonElement {
    const control = iconButton(ICONS.options, "Configurar", configureSelected);
    control.addEventListener("pointerenter", () => bridge.prepare());
    return control;
  }

  /** Envia a lista de widgets da área deste monitor à janela principal. */
  function commitArea(): void {
    bridge.commit({ kind: "area", monitor: monitor.id, layout });
  }

  /** Envia a lista de widgets da barra à janela principal. */
  function commitBar(): void {
    bridge.commit({ kind: "bar", widgets: bar });
  }

  /**
   * Mostra uma frase curta no alto da tela por alguns segundos.
   * @param text Texto da mensagem.
   */
  function note(text: string): void {
    pillNote.textContent = text;
    window.clearTimeout(noteTimer);
    noteTimer = window.setTimeout(() => { pillNote.textContent = ""; }, 2600);
  }

  /** Cartão da área escolhido, se houver. */
  function selectedArea(): AreaWidgetEntry | undefined {
    const current = selected;
    return current?.kind === "area" ? layout.widgets.find((entry) => entry.uid === current.uid) : undefined;
  }

  /** Widget da barra escolhido, se houver. */
  function selectedBar(): TaskbarWidgetEntry | undefined {
    const current = selected;
    return current?.kind === "bar" ? bar.find((entry) => entry.id === current.id) : undefined;
  }

  /**
   * Escolhe um cartão ou widget da barra (ou nada).
   * @param next Novo escolhido.
   */
  function select(next: Selection | undefined): void {
    selected = next;
    paintSelection();
  }

  // ---------------------------------------------------------------- desenho
  /** Redesenha tudo: cartões, faixa da barra, seleção e botões da Galeria. */
  function render(): void {
    if (disposed) return;
    if (selected?.kind === "area" && !selectedArea()) selected = undefined;
    if (selected?.kind === "bar" && !selectedBar()) selected = undefined;
    cards.update(layout, grid);
    barUpdate();
    paintSelection();
    refreshGallery();
  }

  /** Marca o escolhido nos cartões e na barra e reposiciona o quadro e a barra de ferramentas. */
  function paintSelection(): void {
    const area = selectedArea();
    for (const entry of layout.widgets) cards.card(entry.uid)?.toggleAttribute("data-edit-selected", entry.uid === area?.uid);
    const picked = selected;
    barHandle?.select(picked?.kind === "bar" ? picked.id : undefined);
    if (area) {
      const { left, top } = cellOrigin(area.col, area.row);
      const { width, height } = cardPixels(area.w, area.h);
      frame.style.cssText = `left:${left}px;top:${top}px;width:${width}px;height:${height}px`;
      frame.hidden = false;
    } else {
      frame.hidden = true;
    }
    buildToolbar();
  }

  /**
   * Cria um botão de tamanho da barra de ferramentas.
   * @param label Texto curto.
   * @param title Dica longa.
   * @param on Tamanho atual.
   * @param apply Ação do clique.
   */
  function sizeButton(label: string, title: string, on: boolean, apply: () => void): HTMLButtonElement {
    const control = make("button", "edit-seg", label);
    control.type = "button";
    control.title = title;
    control.setAttribute("aria-pressed", String(on));
    control.addEventListener("click", apply);
    return control;
  }

  /** Reescreve a barra de ferramentas para o que está escolhido e a põe junto dele. */
  function buildToolbar(): void {
    const area = selectedArea();
    const entry = selectedBar();
    toolbar.replaceChildren();
    if (!area && !entry) {
      toolbar.hidden = true;
      return;
    }
    if (area) {
      const sizes = areaSizesOf(area.id);
      if (sizes.length > 1) {
        for (const size of sizes) {
          const key = `${size.w}x${size.h}`;
          toolbar.append(sizeButton(AREA_SIZE_LABELS[key] ?? `${size.w}×${size.h}`, `${size.w}×${size.h} células`, size.w === area.w && size.h === area.h, () => resizeTo(area, size)));
        }
        toolbar.append(make("i", "edit-sp"));
      }
      const styleLabel = AREA_STYLES.find((item) => item.id === layout.style)?.label ?? "Vidro";
      toolbar.append(iconButton(ICONS.style, `Estilo dos cartões deste monitor: ${styleLabel} (clique para trocar)`, cycleStyle));
      toolbar.append(configureButton());
      toolbar.append(make("i", "edit-sp"));
      const remove = iconButton(ICONS.trash, "Remover da área", () => removeSelected());
      remove.classList.add("edit-ib-danger");
      toolbar.append(remove);
    } else if (entry) {
      const definition = widgetById(entry.id);
      const sizes = definition?.barSizes ?? [];
      if (sizes.length > 1) {
        for (const size of sizes) toolbar.append(sizeButton(BAR_SIZE_LABELS[size], `${BAR_SIZE_WIDTH[size]} px na barra`, size === entry.size, () => barSizeTo(entry, size)));
        toolbar.append(make("i", "edit-sp"));
      }
      toolbar.append(configureButton());
      const remove = iconButton(ICONS.trash, "Remover da barra", () => removeSelected());
      remove.classList.add("edit-ib-danger");
      toolbar.append(remove);
    }
    const anchor = selectedRect();
    if (!anchor) {
      toolbar.hidden = true;
      return;
    }
    toolbar.hidden = false;
    const width = toolbar.offsetWidth;
    const height = toolbar.offsetHeight;
    // Com a Galeria aberta, a barra de ferramentas fica no pedaço livre da tela.
    const room = window.innerWidth - (drawerOpen ? DRAWER_WIDTH : 0);
    const left = Math.max(8, Math.min(anchor.left, room - width - 8));
    const above = anchor.top - height - 10;
    toolbar.style.left = `${left}px`;
    toolbar.style.top = `${above >= 8 ? above : anchor.top + anchor.height + 10}px`;
  }

  /** Troca o estilo dos cartões deste monitor pelo próximo da lista. */
  function cycleStyle(): void {
    const index = AREA_STYLES.findIndex((item) => item.id === layout.style);
    const next = AREA_STYLES[(index + 1) % AREA_STYLES.length]!;
    layout = { ...layout, style: next.id };
    commitArea();
    note(`Estilo: ${next.label}`);
    render();
  }

  /**
   * Troca o tamanho de um cartão da área, mantendo o canto de cima e puxando para dentro da grade se for preciso.
   * @param entry Cartão.
   * @param size Tamanho novo, em células.
   */
  function resizeTo(entry: AreaWidgetEntry, size: { w: number; h: number }): void {
    const col = Math.max(0, Math.min(entry.col, grid.cols - size.w));
    const row = Math.max(0, Math.min(entry.row, grid.rows - size.h));
    const next = { col, row, w: size.w, h: size.h };
    if (!isFree(next, entry.uid)) {
      note("Sem espaço para esse tamanho aqui");
      return;
    }
    layout = { ...layout, widgets: layout.widgets.map((item) => (item.uid === entry.uid ? { ...item, ...next } : item)) };
    commitArea();
    render();
  }

  /**
   * Troca a largura de um widget da barra.
   * @param entry Widget.
   * @param size Largura nova.
   */
  function barSizeTo(entry: TaskbarWidgetEntry, size: BarSize): void {
    bar = bar.map((item) => (item.id === entry.id ? { ...item, size } : item));
    commitBar();
    render();
    window.requestAnimationFrame(buildToolbar);
  }

  /** Tira da área (ou da barra) o que está escolhido. */
  function removeSelected(): void {
    const area = selectedArea();
    const entry = selectedBar();
    if (area) {
      layout = { ...layout, widgets: layout.widgets.filter((item) => item.uid !== area.uid) };
      selected = undefined;
      commitArea();
      note(`${widgetById(area.id)?.name ?? area.id} removido da área`);
      render();
    } else if (entry) {
      bar = bar.filter((item) => item.id !== entry.id);
      selected = undefined;
      commitBar();
      note(`${widgetById(entry.id)?.name ?? entry.id} removido da barra`);
      render();
    }
  }

  // ---------------------------------------------------------------- mover e redimensionar
  /**
   * Diz se um retângulo de células cabe na grade e está livre.
   * @param next Retângulo candidato.
   * @param uid Cartão a ignorar (o próprio).
   */
  function isFree(next: { col: number; row: number; w: number; h: number }, uid: string): boolean {
    return fitsGrid(next, grid) && !layout.widgets.some((other) => other.uid !== uid && overlaps(next, other));
  }

  /**
   * Mostra (ou esconde) o alvo "Soltar aqui".
   * @param target Retângulo de células, ou `undefined` para esconder.
   * @param valid `false` pinta o alvo como ocupado.
   */
  function showGhost(target: { col: number; row: number; w: number; h: number } | undefined, valid: boolean): void {
    if (!target) {
      ghost.hidden = true;
      return;
    }
    const { left, top } = cellOrigin(target.col, target.row);
    const { width, height } = cardPixels(target.w, target.h);
    ghost.style.cssText = `left:${left}px;top:${top}px;width:${width}px;height:${height}px`;
    ghost.toggleAttribute("data-invalid", !valid);
    ghostLabel.textContent = valid ? "Soltar aqui" : "Ocupado";
    ghost.hidden = false;
  }

  /**
   * Escolhe, entre os tamanhos que o widget aceita, o mais perto do que o ponteiro pede ao puxar uma alça.
   * @param entry Cartão.
   * @param dir Alça (`n`, `se`…).
   * @param dx Deslocamento horizontal do ponteiro, em pixels.
   * @param dy Deslocamento vertical do ponteiro, em pixels.
   */
  function resizeTarget(entry: AreaWidgetEntry, dir: string, dx: number, dy: number): { col: number; row: number; w: number; h: number } {
    const hx = dir.includes("e") ? 1 : dir.includes("w") ? -1 : 0;
    const hy = dir.includes("s") ? 1 : dir.includes("n") ? -1 : 0;
    const wantW = entry.w + (hx * dx) / STEP;
    const wantH = entry.h + (hy * dy) / STEP;
    let best = { w: entry.w, h: entry.h };
    let bestCost = Number.POSITIVE_INFINITY;
    // O eixo que a alça não mexe pesa mais: o tamanho tenta manter aquela medida.
    for (const size of areaSizesOf(entry.id)) {
      const cost = (size.w - wantW) ** 2 * (hx === 0 ? 6 : 1) + (size.h - wantH) ** 2 * (hy === 0 ? 6 : 1);
      if (cost < bestCost) {
        best = size;
        bestCost = cost;
      }
    }
    return {
      col: hx < 0 ? entry.col + entry.w - best.w : entry.col,
      row: hy < 0 ? entry.row + entry.h - best.h : entry.row,
      w: best.w,
      h: best.h,
    };
  }

  /** Cancela o gesto em andamento e devolve o cartão ao lugar. */
  function cancelGesture(): void {
    if (!gesture) return;
    const card = cards.card(gesture.uid);
    if (card) {
      card.style.transform = "";
      card.style.zIndex = "";
      delete card.dataset.editMoving;
    }
    showGhost(undefined, true);
    gesture = undefined;
  }

  /** Começa um gesto. @param next Gesto novo. */
  function beginGesture(next: Gesture): void {
    gesture = next;
  }

  function onPointerDown(event: PointerEvent): void {
    if (event.button !== 0 || gesture) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const handle = target.closest<HTMLElement>(".edit-hd");
    const area = selectedArea();
    if (handle && area) {
      event.preventDefault();
      beginGesture({ mode: "resize", uid: area.uid, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, dir: handle.dataset.dir ?? "", moved: false, target: { col: area.col, row: area.row, w: area.w, h: area.h }, valid: true });
      return;
    }
    if (target.closest(".edit-tbar, .edit-drawer, .edit-pill, .edit-barwrap")) return;
    const card = target.closest<HTMLElement>(".dw-card");
    const entry = layout.widgets.find((item) => item.uid === card?.dataset.uid);
    if (entry) {
      event.preventDefault();
      select({ kind: "area", uid: entry.uid });
      beginGesture({ mode: "move", uid: entry.uid, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, dir: "", moved: false, target: { col: entry.col, row: entry.row, w: entry.w, h: entry.h }, valid: true });
      return;
    }
    if (!target.closest(".edit-sel")) select(undefined);
  }

  function onPointerMove(event: PointerEvent): void {
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    const entry = layout.widgets.find((item) => item.uid === gesture?.uid);
    if (!entry) {
      cancelGesture();
      return;
    }
    const dx = event.clientX - gesture.startX;
    const dy = event.clientY - gesture.startY;
    if (!gesture.moved) {
      if (Math.hypot(dx, dy) < DRAG_START) return;
      gesture.moved = true;
      const card = cards.card(entry.uid);
      if (card && gesture.mode === "move") {
        card.dataset.editMoving = "";
        card.style.zIndex = "6";
      }
    }
    if (gesture.mode === "move") {
      const col = Math.max(0, Math.min(Math.round(entry.col + dx / STEP), Math.max(0, grid.cols - entry.w)));
      const row = Math.max(0, Math.min(Math.round(entry.row + dy / STEP), Math.max(0, grid.rows - entry.h)));
      gesture.target = { col, row, w: entry.w, h: entry.h };
      const card = cards.card(entry.uid);
      if (card) card.style.transform = `translate(${dx}px, ${dy}px)`;
    } else {
      gesture.target = resizeTarget(entry, gesture.dir, dx, dy);
    }
    gesture.valid = isFree(gesture.target, entry.uid);
    const same = gesture.target.col === entry.col && gesture.target.row === entry.row && gesture.target.w === entry.w && gesture.target.h === entry.h;
    showGhost(same ? undefined : gesture.target, gesture.valid);
  }

  function onPointerUp(event: PointerEvent): void {
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    const done = gesture;
    cancelGesture();
    if (!done.moved || !done.valid) {
      if (done.moved && !done.valid) note("Esse lugar está ocupado");
      return;
    }
    const entry = layout.widgets.find((item) => item.uid === done.uid);
    if (!entry) return;
    const changed = entry.col !== done.target.col || entry.row !== done.target.row || entry.w !== done.target.w || entry.h !== done.target.h;
    if (!changed) return;
    layout = { ...layout, widgets: layout.widgets.map((item) => (item.uid === done.uid ? { ...item, ...done.target } : item)) };
    commitArea();
    render();
  }

  // ---------------------------------------------------------------- Galeria
  /** Cartões da lista da Galeria, para atualizar só os botões. */
  const galleryRows = new Map<string, { definition: WidgetDefinition; area: HTMLButtonElement; bar: HTMLButtonElement }>();
  /** Miniaturas vivas, desligadas ao sair de vista ou ao refazer a lista. */
  const thumbs = new Map<HTMLElement, AreaCardsHandle>();
  let observer: IntersectionObserver | undefined;

  /**
   * Estado do botão "Área" de um widget.
   * @param definition Widget do catálogo.
   * @returns Texto e se está desligado.
   */
  function areaButtonState(definition: WidgetDefinition): { text: string; disabled: boolean } {
    if (!AREA_READY_IDS.has(definition.id) || areaSizesOf(definition.id).length === 0) return { text: "Em breve", disabled: true };
    if (layout.widgets.length >= MAX_AREA_WIDGETS) return { text: "Cheio", disabled: true };
    const free = areaSizesOf(definition.id).some((size) => findFreeSpot(layout.widgets, grid, size.w, size.h) !== undefined);
    return free ? { text: "Área", disabled: false } : { text: "Sem espaço", disabled: true };
  }

  /**
   * Estado do botão "Barra" de um widget.
   * @param definition Widget do catálogo.
   * @returns Texto, dica e se está desligado.
   */
  function barButtonState(definition: WidgetDefinition): { text: string; title: string; disabled: boolean } {
    if (definition.barSizes.length === 0) return { text: "Barra", title: "Este widget só existe na área de trabalho", disabled: true };
    if (!BAR_READY_IDS.has(definition.id)) return { text: "Em breve", title: "Na barra de tarefas: em breve", disabled: true };
    if (bar.some((item) => item.id === definition.id)) return { text: "Na barra", title: "Já está na barra", disabled: true };
    if (bar.length >= MAX_TASKBAR_WIDGETS) return { text: "Cheio", title: "A lista da barra está cheia", disabled: true };
    return { text: "Barra", title: "Adicionar à barra de tarefas", disabled: false };
  }

  /** Atualiza o texto e o estado de todos os botões da Galeria. */
  function refreshGallery(): void {
    for (const row of galleryRows.values()) {
      const area = areaButtonState(row.definition);
      row.area.textContent = area.text;
      row.area.disabled = area.disabled;
      const barState = barButtonState(row.definition);
      row.bar.textContent = barState.text;
      row.bar.title = barState.title;
      row.bar.disabled = barState.disabled;
    }
  }

  /**
   * Põe um widget da Galeria na área, no primeiro lugar livre, e o escolhe.
   * @param definition Widget do catálogo.
   */
  function addToArea(definition: WidgetDefinition): void {
    if (areaButtonState(definition).disabled) return;
    for (const size of areaSizesOf(definition.id)) {
      const spot = findFreeSpot(layout.widgets, grid, size.w, size.h);
      if (!spot) continue;
      const entry: AreaWidgetEntry = { uid: newAreaUid(), id: definition.id, ...spot, ...size };
      const config = defaultConfig(definition.id);
      if (config) entry.config = config;
      layout = { ...layout, widgets: [...layout.widgets, entry] };
      selected = { kind: "area", uid: entry.uid };
      commitArea();
      note(`${definition.name} adicionado à área`);
      render();
      return;
    }
  }

  /**
   * Põe um widget da Galeria no fim da barra de tarefas e o escolhe.
   * @param definition Widget do catálogo.
   */
  function addToBar(definition: WidgetDefinition): void {
    if (barButtonState(definition).disabled) return;
    const first = definition.barSizes[0];
    if (!first) return;
    const entry: TaskbarWidgetEntry = { id: definition.id, size: first, enabled: true };
    const config = defaultConfig(definition.id);
    if (config) entry.config = config;
    bar = [...bar, entry];
    selected = { kind: "bar", id: definition.id };
    commitBar();
    note(`${definition.name} adicionado à barra`);
    render();
    window.requestAnimationFrame(buildToolbar);
  }

  /**
   * Desenha a miniatura viva de um widget.
   * @param host Quadro da miniatura.
   * @param definition Widget do catálogo.
   */
  function mountThumb(host: HTMLElement, definition: WidgetDefinition): void {
    const size = areaSizesOf(definition.id)[0];
    if (!size || !AREA_READY_IDS.has(definition.id) || thumbs.has(host)) return;
    const px = cardPixels(size.w, size.h);
    const stage = make("div", "edit-gstage");
    const inner = make("div");
    stage.append(inner);
    host.replaceChildren(stage);
    const stageWidth = px.width + AREA_MARGIN * 2;
    const stageHeight = px.height + AREA_MARGIN * 2;
    const scale = Math.min(88 / px.width, 64 / px.height, 1);
    stage.style.cssText = `width:${stageWidth}px;height:${stageHeight}px;margin:${-stageHeight / 2}px 0 0 ${-stageWidth / 2}px;transform:scale(${scale})`;
    const handle = mountAreaCards(inner, { feeds, interactive: false });
    const config = defaultConfig(definition.id);
    handle.update({ style: "vidro", widgets: [{ uid: `thumb${definition.id}`.slice(0, 24).replace(/[^a-z0-9]/g, "x"), id: definition.id, col: 0, row: 0, w: size.w, h: size.h, ...(config ? { config } : {}) }] }, { cols: size.w, rows: size.h });
    thumbs.set(host, handle);
  }

  /** Desliga a miniatura de um quadro. @param host Quadro da miniatura. */
  function unmountThumb(host: HTMLElement): void {
    thumbs.get(host)?.dispose();
    thumbs.delete(host);
    host.replaceChildren();
  }

  /** Reescreve a lista da Galeria conforme a busca e a categoria. */
  function renderGallery(): void {
    for (const host of [...thumbs.keys()]) unmountThumb(host);
    observer?.disconnect();
    observer = new IntersectionObserver((entries) => {
      for (const item of entries) {
        const host = item.target as HTMLElement;
        const definition = widgetById(host.dataset.widget ?? "");
        if (!definition) continue;
        if (item.isIntersecting) mountThumb(host, definition);
        else unmountThumb(host);
      }
    }, { root: list, rootMargin: "120px" });
    galleryRows.clear();
    const text = query.trim().toLowerCase();
    const rows: HTMLElement[] = [];
    for (const definition of WIDGET_CATALOG) {
      if (category && definition.category !== category) continue;
      if (text && !`${definition.name} ${definition.description}`.toLowerCase().includes(text)) continue;
      const row = make("li", "edit-gcard");
      const thumb = make("div", "edit-gthumb");
      thumb.dataset.widget = definition.id;
      const body = make("div", "edit-gbody");
      const actions = make("div", "edit-gactions");
      const area = make("button", "edit-gbtn edit-gbtn-pri", "Área");
      area.type = "button";
      area.addEventListener("click", () => addToArea(definition));
      const barButton = make("button", "edit-gbtn", "Barra");
      barButton.type = "button";
      barButton.addEventListener("click", () => addToBar(definition));
      const sizes = make("span", "edit-gsizes", definition.areaSizes.map(cellText).join(" · "));
      actions.append(area, barButton, sizes);
      body.append(make("h5", undefined, definition.name), make("p", undefined, definition.description), actions);
      row.append(thumb, body);
      rows.push(row);
      galleryRows.set(definition.id, { definition, area, bar: barButton });
      observer.observe(thumb);
    }
    list.replaceChildren(...(rows.length > 0 ? rows : [make("li", "edit-gempty", "Nenhum widget encontrado")]));
    refreshGallery();
  }

  /** Reescreve os botões de categoria. */
  function renderChips(): void {
    const all = [{ id: "" as const, label: "Tudo" }, ...WIDGET_CATEGORIES];
    chips.replaceChildren(...all.map((item) => {
      const chip = make("button", "edit-chip", item.label);
      chip.type = "button";
      chip.setAttribute("aria-pressed", String(item.id === category));
      chip.addEventListener("click", () => {
        category = item.id;
        renderChips();
        renderGallery();
      });
      return chip;
    }));
  }

  /**
   * Abre ou fecha a Galeria.
   * @param open `true` abre.
   */
  function setDrawer(open: boolean): void {
    drawerOpen = open;
    shell.dataset.drawer = open ? "open" : "closed";
    drawer.hidden = !open;
    galleryToggle.setAttribute("aria-pressed", String(open));
    window.requestAnimationFrame(buildToolbar);
  }

  // ---------------------------------------------------------------- teclado e ligações
  /** Anda um cartão da área uma célula. @param dc Colunas. @param dr Linhas. */
  function nudge(dc: number, dr: number): void {
    const entry = selectedArea();
    if (!entry) return;
    const next = { col: entry.col + dc, row: entry.row + dr, w: entry.w, h: entry.h };
    if (!isFree(next, entry.uid)) return;
    layout = { ...layout, widgets: layout.widgets.map((item) => (item.uid === entry.uid ? { ...item, col: next.col, row: next.row } : item)) };
    commitArea();
    render();
  }

  function onKeyDown(event: KeyboardEvent): void {
    const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement;
    if (event.key === "Escape") {
      event.preventDefault();
      if (gesture) cancelGesture();
      else if (typing && searchInput.value) {
        searchInput.value = "";
        query = "";
        renderGallery();
      } else if (selected) select(undefined);
      else bridge.close();
      return;
    }
    if (typing || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      removeSelected();
      return;
    }
    const step: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const move = step[event.key];
    if (move && selectedArea()) {
      event.preventDefault();
      nudge(move[0], move[1]);
    }
  }

  /** Botão direito em um widget: escolhe-o e abre as opções dele, como fora da edição. */
  function onContextMenu(event: MouseEvent): void {
    event.preventDefault();
    if (gesture || !(event.target instanceof Element)) return;
    const uid = event.target.closest<HTMLElement>(".edit-surface .dw-card")?.dataset.uid;
    const id = event.target.closest<HTMLElement>("[data-bar-widget]")?.dataset.barWidget;
    if (uid && layout.widgets.some((item) => item.uid === uid)) select({ kind: "area", uid });
    else if (id && bar.some((item) => item.id === id)) select({ kind: "bar", id });
    else return;
    configureSelected();
  }

  const onResize = (): void => buildToolbar();
  shell.addEventListener("pointerdown", onPointerDown);
  shell.addEventListener("contextmenu", onContextMenu);
  document.addEventListener("pointermove", onPointerMove);
  document.addEventListener("pointerup", onPointerUp);
  document.addEventListener("pointercancel", cancelGesture);
  document.addEventListener("keydown", onKeyDown);
  window.addEventListener("resize", onResize);
  galleryToggle.addEventListener("click", () => setDrawer(!drawerOpen));
  doneButton.addEventListener("click", () => bridge.close());
  searchInput.addEventListener("input", () => {
    query = searchInput.value;
    renderGallery();
  });
  bridge.onState((state) => applyState(state));
  bridge.onCard(applyCard);
  // O teclado (Esc, Delete, setas) só chega se a página tiver o foco.
  shell.tabIndex = -1;
  window.focus();
  shell.focus({ preventScroll: true });

  renderChips();
  setDrawer(true);
  applyState(await bridge.loadState());
  renderGallery();

  return {
    dispose() {
      disposed = true;
      window.clearTimeout(noteTimer);
      observer?.disconnect();
      for (const host of [...thumbs.keys()]) unmountThumb(host);
      cards.dispose();
      barHandle?.dispose();
      shell.removeEventListener("pointerdown", onPointerDown);
      shell.removeEventListener("contextmenu", onContextMenu);
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerup", onPointerUp);
      document.removeEventListener("pointercancel", cancelGesture);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onResize);
    },
  };
}
