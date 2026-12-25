import { invoke } from "@tauri-apps/api/core";
import type { WallpaperMonitor } from "../wallpaper-controls";
import { mountAreaCards, type AreaCardsHandle } from "./area-cards";
import { createSampleFeeds } from "./bar-feeds";
import { widgetById } from "./catalog";
import { defaultConfig, editPaths, fillConfigEditor, isConfigurable, sanitizeConfig } from "./widget-config";
import {
  AREA_BOTTOM_RESERVE,
  AREA_CELL,
  AREA_GAP,
  AREA_MARGIN,
  AREA_READY_IDS,
  AREA_STYLES,
  MAX_AREA_WIDGETS,
  MAX_AREA_MONITORS,
  areaSizesOf,
  cardPixels,
  cellOrigin,
  findFreeSpot,
  fitsGrid,
  gridFor,
  nearestFreeSpot,
  newAreaUid,
  overlaps,
  parseCellSize,
  type AreaGrid,
  type AreaLayout,
  type AreaPreferences,
  type AreaWidgetEntry,
  type AreaCardStyle,
} from "./area-model";

/** O que o editor precisa do aplicativo: ler e gravar as preferências da área e avisar o usuário. */
export interface AreaEditorOptions {
  /** Preferências atuais da área de trabalho. */
  getPreferences(): AreaPreferences;
  /** Grava as preferências novas (o aplicativo salva no armazenamento local). */
  setPreferences(next: AreaPreferences): void;
  /** Anuncia uma mensagem curta a leitores de tela. */
  announce(message: string): void;
}

/** Controle devolvido por `setupAreaEditor`. */
export interface AreaEditor {
  /** Confere se o painel está à vista e liga ou desliga o desenho conforme o caso. */
  syncVisibility(): void;
  /**
   * Coloca um widget no primeiro lugar livre do monitor escolhido.
   * @param id Id do catálogo.
   * @param choice Tamanho ("LxA") e configuração escolhidos na aba Widgets; sem eles vale o padrão do catálogo.
   * @returns Vazio se adicionou; caso contrário, o motivo curto (por exemplo "Sem espaço").
   */
  add(id: string, choice?: { size?: string; config?: string }): Promise<string>;
  /**
   * Quantos cartões deste widget há no monitor escolhido.
   * @param id Id do catálogo.
   */
  count(id: string): number;
  /**
   * Tira da área, no monitor escolhido, todos os cartões deste widget.
   * @param id Id do catálogo.
   * @returns Quantos cartões saíram.
   */
  removeAll(id: string): number;
  /** Nome do monitor escolhido ("Monitor 2"), para os rótulos da aba Widgets. */
  monitorLabel(): string;
  /** Identificador do monitor escolhido. */
  monitorId(): string;
  /** Troca o monitor escolhido. @param id Identificador do monitor; desconhecido não muda nada. */
  selectMonitor(id: string): void;
  /** Lê de novo os monitores ligados, com o principal primeiro. @returns Lista vazia se o Core não informou. */
  listMonitors(): Promise<readonly WallpaperMonitor[]>;
  /** Estilo dos cartões do monitor escolhido, para a prévia da aba Widgets ficar igual à área de trabalho. */
  cardStyle(): AreaCardStyle;
  /**
   * Diz se o widget pode ir para a área, sem olhar o espaço livre.
   * @param id Id do catálogo.
   * @returns Vazio se pode; "Em breve" se ainda não tem dados reais.
   */
  blockedReason(id: string): string;
  /**
   * Guarda a posição de um cartão arrastado na própria área de trabalho.
   * @param monitor Monitor onde ele foi solto.
   * @param uid Cartão.
   * @param col Coluna de destino.
   * @param row Linha de destino.
   * @param from Monitor de onde ele saiu; sem ele, o cartão continua no mesmo monitor.
   */
  moveCard(monitor: string, uid: string, col: number, row: number, from?: string): Promise<void>;
  /**
   * Acrescenta ou tira caminhos de um cartão da Prateleira ou das Pastas favoritas, a pedido do próprio cartão.
   * @param monitor Monitor do cartão.
   * @param uid Cartão.
   * @param id Widget esperado nesse cartão.
   * @param add Caminhos a guardar.
   * @param remove Posição a tirar, ou `null`.
   */
  editCardPaths(monitor: string, uid: string, id: string, add: readonly string[], remove: number | null): void;
  /**
   * Cartão de um monitor, para o painel de opções.
   * @param monitor Monitor do cartão.
   * @param uid Cartão.
   */
  cardOf(monitor: string, uid: string): AreaWidgetEntry | undefined;
  /**
   * Aplica uma mudança pedida no painel de opções.
   * @param monitor Monitor do cartão.
   * @param uid Cartão.
   * @param change Configuração (JSON), tamanho novo, ou `null` para tirar o cartão.
   * @returns Vazio se deu certo; caso contrário, o motivo para mostrar.
   */
  changeCard(monitor: string, uid: string, change: { config: string } | { w: number; h: number } | null): Promise<string>;
  /** Redesenha o editor e os botões de monitor depois de uma mudança vinda de fora (a edição na área de trabalho). */
  refresh(): void;
  /**
   * Monitor que a edição na área de trabalho deve abrir, com as medidas em pixels CSS.
   * @param id Monitor pedido; vazio é o principal e, sem ele, vale o escolhido na aba.
   * @returns `undefined` se o Core não informou os monitores.
   */
  editTarget(id?: string): Promise<{ id: string; primary: boolean; width: number; height: number; label: string } | undefined>;
}

/** Monitor usado quando o Core não informa nenhum. */
const FALLBACK_MONITOR: WallpaperMonitor = { id: "principal", primary: true, width: 1920, height: 1080 };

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
 * Cria um botão com nome acessível.
 * @param label Texto visível.
 * @param description Nome acessível completo.
 * @param onClick Ação do clique.
 */
function button(label: string, description: string, onClick: () => void): HTMLButtonElement {
  const control = make("button", "area-mini-button", label);
  control.type = "button";
  control.setAttribute("aria-label", description);
  control.title = description;
  control.addEventListener("click", onClick);
  return control;
}

/**
 * Liga o editor de widgets da área de trabalho (aba "Widgets na área").
 * @param options Acesso às preferências e ao anúncio de mensagens.
 * @returns Controle para mostrar/ocultar o desenho e adicionar widgets pela aba Widgets.
 */
export function setupAreaEditor(options: AreaEditorOptions): AreaEditor {
  const pane = document.querySelector<HTMLElement>("#area-pane-area")!;
  const view = document.querySelector<HTMLElement>("#view-taskbar")!;
  const monitorSelect = document.querySelector<HTMLSelectElement>("#area-monitor")!;
  const styleGroup = document.querySelector<HTMLElement>("#area-style")!;
  const wrap = document.querySelector<HTMLElement>("#area-canvas-wrap")!;
  const canvas = document.querySelector<HTMLElement>("#area-canvas")!;
  const gridHost = document.querySelector<HTMLElement>("#area-canvas-grid")!;
  const surface = document.querySelector<HTMLElement>("#area-canvas-cards")!;
  const ghost = document.querySelector<HTMLElement>("#area-ghost")!;
  const strip = document.querySelector<HTMLElement>("#area-canvas-strip")!;
  const countLabel = document.querySelector<HTMLElement>("#area-editor-count")!;
  const monitorChips = document.querySelector<HTMLElement>("#area-monitors")!;
  const screenList = document.querySelector<HTMLElement>("#area-screen-list")!;
  const screenSummary = document.querySelector<HTMLElement>("#area-screen-summary")!;
  const visibleToggle = document.querySelector<HTMLButtonElement>("#area-visible")!;
  const visibleNote = document.querySelector<HTMLElement>("#area-visible-note")!;
  const note = document.querySelector<HTMLElement>("#area-editor-note")!;
  const inspector = document.querySelector<HTMLElement>("#area-inspector")!;
  const cards: AreaCardsHandle = mountAreaCards(surface, { feeds: createSampleFeeds(), interactive: false });
  let monitors: WallpaperMonitor[] = [];
  let monitorId = "";
  let loaded = false;
  let usedFallback = false;
  let loading: Promise<void> | undefined;
  let active = false;
  let selectedUid = "";
  /** Quando `true`, o próximo redesenho mantém o painel de ajustes (evita perder o foco ao digitar a configuração). */
  let keepInspector = false;
  let scale = 1;
  let gridKey = "";
  /** Arraste em andamento: cartão, ponto inicial do ponteiro e destino já encaixado na grade. */
  let drag: { uid: string; pointerId: number; startX: number; startY: number; moved: boolean; col: number; row: number; valid: boolean } | undefined;

  /** Monitor escolhido no seletor, ou `undefined` antes de a lista chegar. */
  function currentMonitor(): WallpaperMonitor | undefined {
    return monitors.find((monitor) => monitor.id === monitorId);
  }

  /** Layout salvo do monitor escolhido (vazio, no estilo Vidro, se ainda não existe). */
  function currentLayout(): AreaLayout {
    return options.getPreferences().layouts[monitorId] ?? { style: "vidro", widgets: [] };
  }

  /** Grade do monitor escolhido. */
  function currentGrid(): AreaGrid {
    const monitor = currentMonitor();
    return monitor ? gridFor(monitor.width, monitor.height) : { cols: 1, rows: 1 };
  }

  /**
   * Grava o layout do monitor escolhido e redesenha o editor.
   * @param layout Layout novo.
   * @returns `false` se o limite de monitores com layout foi atingido e nada foi gravado.
   */
  function commit(layout: AreaLayout): boolean {
    const preferences = options.getPreferences();
    if (!(monitorId in preferences.layouts) && Object.keys(preferences.layouts).length >= MAX_AREA_MONITORS) {
      options.announce("Limite de monitores com layout atingido.");
      return false;
    }
    options.setPreferences({ ...preferences, layouts: { ...preferences.layouts, [monitorId]: layout } });
    render();
    return true;
  }

  /**
   * Carrega a lista de monitores uma vez; se o Core falhar, usa um monitor 1920×1080 e tenta de novo na próxima abertura.
   */
  function ensureMonitors(): Promise<void> {
    if (loaded) return Promise.resolve();
    loading ??= (async () => {
      let list: WallpaperMonitor[] = [];
      try {
        // Medidas em pixels CSS (a janela dos widgets usa a mesma escala do Windows).
        const result = await invoke<WallpaperMonitor[]>("desktop_area_monitors");
        // Só entram monitores com id e medidas plausíveis.
        list = (Array.isArray(result) ? result : []).filter((monitor) =>
          typeof monitor.id === "string" && monitor.id.length > 0 && monitor.id.length <= 96
          && Number.isFinite(monitor.width) && Number.isFinite(monitor.height)
          && monitor.width >= 640 && monitor.width <= 16384 && monitor.height >= 480 && monitor.height <= 16384);
      } catch {
        list = [];
      }
      // Uma leitura que falhou não apaga os monitores já conhecidos.
      if (list.length === 0 && monitors.length > 0 && !usedFallback) list = monitors;
      usedFallback = list.length === 0;
      monitors = usedFallback ? [FALLBACK_MONITOR] : list;
      loaded = !usedFallback;
      if (!monitors.some((monitor) => monitor.id === monitorId)) {
        monitorId = (monitors.find((monitor) => monitor.primary) ?? monitors[0]!).id;
        selectedUid = "";
      }
      renderMonitorSelect();
      loading = undefined;
    })();
    return loading;
  }

  /** Rótulo de um monitor no seletor. @param monitor Monitor a descrever. @param index Posição na lista. */
  function monitorLabel(monitor: WallpaperMonitor, index: number): string {
    return `Monitor ${index + 1}${monitor.primary ? " (principal)" : ""} · ${monitor.width}×${monitor.height}`;
  }

  /** Reescreve as opções do seletor de monitores. */
  function renderMonitorSelect(): void {
    monitorSelect.replaceChildren(...monitors.map((monitor, index) => {
      const option = make("option", undefined, monitorLabel(monitor, index));
      option.value = monitor.id;
      return option;
    }));
    monitorSelect.value = monitorId;
    monitorSelect.disabled = monitors.length < 2;
    renderMonitorChips();
  }

  /** Troca o monitor mostrado no editor. @param id Identificador do monitor; desconhecido ou repetido não muda nada. */
  function chooseMonitor(id: string): void {
    if (id === monitorId || !monitors.some((monitor) => monitor.id === id)) return;
    monitorId = id;
    monitorSelect.value = id;
    selectedUid = "";
    render();
  }

  /** Lê os monitores de novo: um deles pode ter sido ligado ou desligado com o Tokibi aberto. */
  function reloadMonitors(): Promise<void> {
    if (!loading) loaded = false;
    return ensureMonitors();
  }

  /** Um botão por monitor, com a resolução e a quantidade de widgets que ele tem. */
  function renderMonitorChips(): void {
    monitorChips.replaceChildren(...monitors.map((monitor, index) => {
      const quantity = options.getPreferences().layouts[monitor.id]?.widgets.length ?? 0;
      const chip = make("button", "area-monitor-chip");
      chip.type = "button";
      chip.dataset.monitor = monitor.id;
      chip.setAttribute("aria-pressed", String(monitor.id === monitorId));
      chip.append(
        make("strong", undefined, `Monitor ${index + 1}${monitor.primary ? " · principal" : ""}`),
        make("small", undefined, `${monitor.width} × ${monitor.height} · ${quantity} ${quantity === 1 ? "widget" : "widgets"}`),
      );
      chip.addEventListener("click", () => chooseMonitor(monitor.id));
      return chip;
    }));
  }

  /**
   * Redesenha a lista "Nesta tela": um item por cartão do monitor, com tamanho, posição e lixeira.
   * @param layout Layout do monitor escolhido.
   */
  function renderScreenList(layout: AreaLayout): void {
    const quantity = layout.widgets.length;
    screenSummary.textContent = quantity === 0
      ? "Nenhum widget neste monitor. Use Adicionar para escolher na aba Widgets."
      : `${quantity} ${quantity === 1 ? "widget" : "widgets"}. Clique para selecionar no mapa.`;
    screenList.replaceChildren(...layout.widgets.map((entry) => {
      const definition = widgetById(entry.id);
      const name = definition?.name ?? entry.id;
      const item = make("li", "area-screen-row");
      item.dataset.uid = entry.uid;
      item.toggleAttribute("data-selected", entry.uid === selectedUid);
      const pick = make("button", "area-screen-pick");
      pick.type = "button";
      pick.setAttribute("aria-pressed", String(entry.uid === selectedUid));
      pick.setAttribute("aria-label", `${describe(entry)}`);
      const copy = make("span", "area-screen-copy");
      copy.append(make("strong", undefined, name), make("small", undefined, `coluna ${entry.col + 1} · linha ${entry.row + 1}`));
      pick.append(make("span", "area-screen-size", `${entry.w}×${entry.h}`), copy);
      pick.addEventListener("click", () => select(entry.uid));
      const trash = make("button", "area-bar-trash");
      trash.type = "button";
      trash.setAttribute("aria-label", `Remover ${name} da área`);
      trash.title = "Remover da área";
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("aria-hidden", "true");
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", "M5 7h14M10 7V5h4v2M7 7l.8 12h8.4L17 7");
      svg.append(path);
      trash.append(svg);
      trash.addEventListener("click", () => removeEntry(entry.uid));
      item.append(pick, trash);
      return item;
    }));
  }

  /** Ajusta a miniatura à largura disponível: o monitor inteiro é reduzido por `transform`. */
  function applyScale(): void {
    const monitor = currentMonitor();
    if (!monitor || wrap.clientWidth === 0) return;
    scale = wrap.clientWidth / monitor.width;
    canvas.style.width = `${monitor.width}px`;
    canvas.style.height = `${monitor.height}px`;
    canvas.style.transform = `scale(${scale})`;
    wrap.style.height = `${Math.round(monitor.height * scale)}px`;
  }

  /**
   * Redesenha as linhas da grade quando o tamanho do monitor muda.
   * @param grid Grade do monitor escolhido.
   */
  function renderGridLines(grid: AreaGrid): void {
    const key = `${grid.cols}x${grid.rows}`;
    if (key === gridKey) return;
    gridKey = key;
    gridHost.style.cssText = `left:${AREA_MARGIN}px;top:${AREA_MARGIN}px;grid-template-columns:repeat(${grid.cols},${AREA_CELL}px);grid-auto-rows:${AREA_CELL}px;gap:${AREA_GAP}px`;
    const cells: HTMLElement[] = [];
    // Uma célula tracejada por posição livre da grade.
    for (let index = 0; index < grid.cols * grid.rows; index += 1) cells.push(make("i"));
    gridHost.replaceChildren(...cells);
  }

  /** Descrição falada de um cartão. @param entry Cartão descrito. */
  function describe(entry: AreaWidgetEntry): string {
    return `${widgetById(entry.id)?.name ?? entry.id}, ${entry.w} por ${entry.h} células, coluna ${entry.col + 1}, linha ${entry.row + 1}`;
  }

  /** Redesenha tudo: seletores, grade, cartões, aviso e painel de ajustes. */
  function render(): void {
    const monitor = currentMonitor();
    // Fora de vista, os cartões saem para desligar timers e assinaturas.
    if (!active || !monitor) {
      cards.update({ style: "vidro", widgets: [] }, { cols: 1, rows: 1 });
      return;
    }
    const grid = gridFor(monitor.width, monitor.height);
    const layout = currentLayout();
    if (!layout.widgets.some((entry) => entry.uid === selectedUid)) selectedUid = "";
    applyScale();
    renderGridLines(grid);
    const hidden = cards.update(layout, grid);
    // Torna cada cartão alcançável pelo teclado e descreve posição e tamanho para leitores de tela.
    for (const entry of layout.widgets) {
      const element = cards.card(entry.uid);
      if (!element) continue;
      element.tabIndex = 0;
      element.setAttribute("role", "button");
      element.setAttribute("aria-label", describe(entry));
      element.toggleAttribute("data-selected", entry.uid === selectedUid);
    }
    for (const control of styleGroup.querySelectorAll<HTMLElement>("[data-style]")) {
      control.setAttribute("aria-pressed", String(control.dataset.style === layout.style));
    }
    ghost.hidden = true;
    renderVisibility();
    countLabel.textContent = `${layout.widgets.length} de ${MAX_AREA_WIDGETS} widgets · ${monitor.width}×${monitor.height}`;
    renderMonitorChips();
    renderScreenList(layout);
    renderNote(hidden);
    if (!keepInspector) renderInspector(layout);
    keepInspector = false;
  }

  /** Atualiza o botão que liga ou desliga os widgets na área de trabalho de verdade. */
  function renderVisibility(): void {
    const visible = options.getPreferences().visible;
    visibleToggle.setAttribute("aria-pressed", String(visible));
    visibleNote.textContent = visible
      ? "Os widgets aparecem acima dos ícones e abaixo das janelas, no monitor em que foram colocados."
      : "Desligado: o layout fica salvo, mas nada aparece na área de trabalho.";
  }

  /**
   * Escreve o aviso abaixo da miniatura (monitor não lido ou cartões fora da grade).
   * @param hidden Quantos cartões ficaram fora da grade.
   */
  function renderNote(hidden: number): void {
    note.replaceChildren();
    if (usedFallback) note.append(make("span", undefined, "Não consegui ler os monitores do Windows; usando um monitor de 1920×1080."));
    if (hidden > 0) {
      if (usedFallback) note.append(" ");
      note.append(make("span", undefined, `${hidden} widget${hidden === 1 ? "" : "s"} não cabe${hidden === 1 ? "" : "m"} na grade deste monitor. `));
      note.append(button("Trazer de volta", "Reposicionar os widgets que ficaram fora da grade", reflow));
    }
    note.hidden = note.childNodes.length === 0;
  }

  /** Recoloca nos primeiros lugares livres os cartões que ficaram fora da grade; os que não couberem continuam como estão. */
  function reflow(): void {
    const grid = currentGrid();
    const layout = currentLayout();
    const placed = layout.widgets.filter((entry) => fitsGrid(entry, grid));
    let moved = 0;
    // Cada cartão fora da grade procura um lugar livre entre os que já estão colocados.
    for (const entry of layout.widgets.filter((item) => !fitsGrid(item, grid))) {
      const spot = findFreeSpot(placed, grid, entry.w, entry.h);
      if (spot) {
        placed.push({ ...entry, ...spot });
        moved += 1;
      } else {
        placed.push(entry);
      }
    }
    if (commit({ ...layout, widgets: placed })) options.announce(moved > 0 ? `${moved} widgets reposicionados.` : "Não há espaço livre para os widgets que ficaram fora.");
  }

  /**
   * Desenha o painel de ajustes do cartão selecionado (tamanho e remover), ou a dica quando não há seleção.
   * @param layout Layout do monitor escolhido.
   * @param focusSize Tamanho `LxA` cujo botão deve receber o foco depois de redesenhar.
   */
  function renderInspector(layout: AreaLayout, focusSize = ""): void {
    const entry = layout.widgets.find((item) => item.uid === selectedUid);
    if (!entry) {
      inspector.replaceChildren(make("p", "area-editor-hint", "Clique em um widget para ajustar o tamanho ou remover. Para colocar outros, use Adicionar."));
      return;
    }
    const definition = widgetById(entry.id);
    const title = make("div", "area-inspector-title");
    title.append(make("strong", undefined, definition?.name ?? entry.id), make("small", undefined, `${entry.w}×${entry.h} células · coluna ${entry.col + 1}, linha ${entry.row + 1}`));
    const sizes = make("div", "area-inspector-sizes");
    sizes.setAttribute("role", "group");
    sizes.setAttribute("aria-label", "Tamanho");
    // Um botão por tamanho que o catálogo permite para este widget.
    for (const size of areaSizesOf(entry.id)) {
      const label = `${size.w}×${size.h}`;
      const control = button(label, `Tamanho ${size.w} por ${size.h} células`, () => resize(entry.uid, size.w, size.h));
      control.dataset.size = `${size.w}x${size.h}`;
      control.setAttribute("aria-pressed", String(size.w === entry.w && size.h === entry.h));
      sizes.append(control);
    }
    // Um botão por monitor restante: o cartão muda de tela sem arrastar.
    const others = monitors.flatMap((monitor, index) => (monitor.id === monitorId ? [] : [button(`Mover para o Monitor ${index + 1}`, `Mover ${definition?.name ?? entry.id} para o Monitor ${index + 1}`, () => sendTo(entry.uid, monitor, index))]));
    const remove = button("Remover", `Remover ${definition?.name ?? entry.id} da área`, () => removeEntry(entry.uid));
    const hint = make("p", "area-editor-hint", "Arraste o cartão para mover, ou use as setas com ele selecionado. Delete remove.");
    inspector.replaceChildren(title, sizes);
    // Widgets configuráveis (cidades, data, texto) ganham um formulário; cada alteração grava só a configuração do cartão.
    if (isConfigurable(entry.id)) {
      const form = make("div", "area-inspector-config");
      form.setAttribute("role", "group");
      form.setAttribute("aria-label", `Configuração de ${definition?.name ?? entry.id}`);
      fillConfigEditor(form, entry.id, entry.config, (config) => setConfig(entry.uid, config));
      inspector.append(form);
    }
    inspector.append(...others, remove, hint);
    if (focusSize) inspector.querySelector<HTMLElement>(`[data-size="${focusSize}"]`)?.focus();
  }

  /**
   * Troca o tamanho de um cartão: mantém a posição se couber; senão, procura outro lugar livre.
   * @param uid Cartão a redimensionar.
   * @param w Largura nova, em células.
   * @param h Altura nova, em células.
   */
  function resize(uid: string, w: number, h: number): void {
    const layout = currentLayout();
    const grid = currentGrid();
    const entry = layout.widgets.find((item) => item.uid === uid);
    if (!entry || (entry.w === w && entry.h === h)) return;
    const others = layout.widgets.filter((item) => item.uid !== uid);
    let next: AreaWidgetEntry = { ...entry, w, h };
    let relocated = false;
    if (!fitsGrid(next, grid) || others.some((other) => overlaps(next, other))) {
      const spot = findFreeSpot(others, grid, w, h);
      if (!spot) {
        options.announce("Não há espaço livre para esse tamanho.");
        return;
      }
      next = { ...next, ...spot };
      relocated = true;
    }
    if (!commit({ ...layout, widgets: layout.widgets.map((item) => (item.uid === uid ? next : item)) })) return;
    renderInspector(currentLayout(), `${w}x${h}`);
    options.announce(`${widgetById(entry.id)?.name ?? entry.id} agora ocupa ${w} por ${h} células${relocated ? " e foi para outro lugar livre" : ""}.`);
  }

  /**
   * Grava a configuração de um cartão sem redesenhar o painel de ajustes.
   * @param uid Cartão alterado.
   * @param config JSON já normalizado pelo formulário.
   */
  function setConfig(uid: string, config: string): void {
    const layout = currentLayout();
    const entry = layout.widgets.find((item) => item.uid === uid);
    if (!entry || entry.config === config) return;
    keepInspector = true;
    if (!commit({ ...layout, widgets: layout.widgets.map((item) => (item.uid === uid ? { ...item, config } : item)) })) keepInspector = false;
  }

  /** Remove um cartão e devolve o foco à miniatura. @param uid Cartão a remover. */
  function removeEntry(uid: string): void {
    const layout = currentLayout();
    const entry = layout.widgets.find((item) => item.uid === uid);
    if (!entry) return;
    selectedUid = "";
    if (!commit({ ...layout, widgets: layout.widgets.filter((item) => item.uid !== uid) })) return;
    options.announce(`${widgetById(entry.id)?.name ?? entry.id} removido da área.`);
    wrap.focus();
  }

  /**
   * Move um cartão para uma célula, se o lugar existir e estiver livre.
   * @param uid Cartão a mover.
   * @param col Coluna de destino.
   * @param row Linha de destino.
   * @returns `true` se moveu.
   */
  function place(uid: string, col: number, row: number): boolean {
    const layout = currentLayout();
    const entry = layout.widgets.find((item) => item.uid === uid);
    if (!entry) return false;
    const next = { ...entry, col, row };
    if (!fitsGrid(next, currentGrid()) || layout.widgets.some((other) => other.uid !== uid && overlaps(next, other))) return false;
    if (col === entry.col && row === entry.row) return false;
    return commit({ ...layout, widgets: layout.widgets.map((item) => (item.uid === uid ? next : item)) });
  }

  /**
   * Passa um cartão de um monitor para outro nas preferências, sem gravar.
   * @param preferences Preferências atuais.
   * @param from Monitor de origem.
   * @param to Monitor de destino.
   * @param uid Cartão.
   * @param spot Célula de destino.
   * @returns Preferências novas, ou `undefined` se o cartão não existe, o lugar está ocupado ou não há vaga.
   */
  function transferred(preferences: AreaPreferences, from: string, to: string, uid: string, spot: { col: number; row: number }): AreaPreferences | undefined {
    const source = preferences.layouts[from];
    const entry = source?.widgets.find((item) => item.uid === uid);
    if (!source || !entry || from === to) return undefined;
    if (!(to in preferences.layouts) && Object.keys(preferences.layouts).length >= MAX_AREA_MONITORS) return undefined;
    // Monitor sem widgets ainda: começa com a mesma aparência do monitor de origem.
    const target = preferences.layouts[to] ?? { style: source.style, widgets: [] };
    const next = { ...entry, ...spot };
    const size = monitors.find((item) => item.id === to);
    if (size && !fitsGrid(next, gridFor(size.width, size.height))) return undefined;
    if (target.widgets.length >= MAX_AREA_WIDGETS || target.widgets.some((other) => other.uid === uid || overlaps(next, other))) return undefined;
    return {
      ...preferences,
      layouts: {
        ...preferences.layouts,
        [from]: { ...source, widgets: source.widgets.filter((item) => item.uid !== uid) },
        [to]: { ...target, widgets: [...target.widgets, next] },
      },
    };
  }

  /**
   * Manda um cartão para o primeiro lugar livre de outro monitor.
   * @param uid Cartão do monitor mostrado.
   * @param monitor Monitor de destino.
   * @param index Posição do monitor na lista, para o aviso.
   */
  function sendTo(uid: string, monitor: WallpaperMonitor, index: number): void {
    const preferences = options.getPreferences();
    const entry = currentLayout().widgets.find((item) => item.uid === uid);
    if (!entry) return;
    const spot = findFreeSpot(preferences.layouts[monitor.id]?.widgets ?? [], gridFor(monitor.width, monitor.height), entry.w, entry.h);
    const next = spot && transferred(preferences, monitorId, monitor.id, uid, spot);
    if (!next) {
      options.announce(`Não há espaço livre no Monitor ${index + 1}.`);
      return;
    }
    selectedUid = "";
    options.setPreferences(next);
    renderMonitorChips();
    render();
    options.announce(`${widgetById(entry.id)?.name ?? entry.id} foi para o Monitor ${index + 1}.`);
    wrap.focus();
  }

  /**
   * Seleciona um cartão e atualiza o destaque e o painel de ajustes.
   * @param uid Cartão a selecionar; vazio limpa a seleção.
   */
  function select(uid: string): void {
    selectedUid = uid;
    const layout = currentLayout();
    for (const entry of layout.widgets) cards.card(entry.uid)?.toggleAttribute("data-selected", entry.uid === uid);
    for (const row of screenList.querySelectorAll<HTMLElement>("[data-uid]")) {
      row.toggleAttribute("data-selected", row.dataset.uid === uid);
      row.querySelector(".area-screen-pick")?.setAttribute("aria-pressed", String(row.dataset.uid === uid));
    }
    renderInspector(layout);
  }

  /**
   * Calcula a célula de destino do arraste a partir da posição do ponteiro.
   * @param event Evento de movimento do ponteiro.
   */
  function dragTarget(event: PointerEvent): void {
    if (!drag) return;
    const layout = currentLayout();
    const entry = layout.widgets.find((item) => item.uid === drag!.uid);
    if (!entry) return;
    const grid = currentGrid();
    const step = AREA_CELL + AREA_GAP;
    const origin = cellOrigin(entry.col, entry.row);
    // O ponteiro anda em pixels da tela; a miniatura está reduzida, então divide pela escala.
    const dx = (event.clientX - drag.startX) / scale;
    const dy = (event.clientY - drag.startY) / scale;
    const col = Math.max(0, Math.min(grid.cols - entry.w, Math.round((origin.left + dx - AREA_MARGIN) / step)));
    const row = Math.max(0, Math.min(grid.rows - entry.h, Math.round((origin.top + dy - AREA_MARGIN) / step)));
    const next = { col, row, w: entry.w, h: entry.h };
    drag.col = col;
    drag.row = row;
    drag.valid = !layout.widgets.some((other) => other.uid !== entry.uid && overlaps(next, other));
    const card = cards.card(entry.uid);
    if (card) card.style.transform = `translate(${dx}px, ${dy}px)`;
    const spot = cellOrigin(col, row);
    const size = cardPixels(entry.w, entry.h);
    ghost.style.cssText = `left:${spot.left}px;top:${spot.top}px;width:${size.width}px;height:${size.height}px`;
    ghost.dataset.valid = String(drag.valid);
    ghost.hidden = false;
  }

  /** Termina o arraste atual sem mover o cartão e limpa o rastro visual. */
  function cancelDrag(): void {
    if (!drag) return;
    const card = cards.card(drag.uid);
    if (card) {
      card.style.transform = "";
      card.removeAttribute("data-dragging");
    }
    ghost.hidden = true;
    drag = undefined;
  }

  surface.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>(".dw-card") : null;
    if (!target?.dataset.uid) {
      select("");
      return;
    }
    select(target.dataset.uid);
    drag = { uid: target.dataset.uid, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false, col: 0, row: 0, valid: false };
    surface.setPointerCapture(event.pointerId);
  });
  surface.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    // Só vira arraste depois de 4 px de movimento, para o clique simples apenas selecionar.
    if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 4) return;
    if (!drag.moved) {
      drag.moved = true;
      cards.card(drag.uid)?.setAttribute("data-dragging", "");
    }
    dragTarget(event);
  });
  surface.addEventListener("pointerup", (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const finished = drag;
    cancelDrag();
    if (finished.moved && finished.valid) place(finished.uid, finished.col, finished.row);
    else if (finished.moved) options.announce("Esse lugar está ocupado.");
  });
  surface.addEventListener("pointercancel", cancelDrag);
  surface.addEventListener("keydown", (event) => {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>(".dw-card") : null;
    const uid = target?.dataset.uid;
    if (!uid) return;
    const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const step = arrows[event.key];
    if (step) {
      event.preventDefault();
      const entry = currentLayout().widgets.find((item) => item.uid === uid);
      if (!entry) return;
      if (place(uid, entry.col + step[0], entry.row + step[1])) {
        cards.card(uid)?.focus();
        options.announce(describe({ ...entry, col: entry.col + step[0], row: entry.row + step[1] }));
      } else {
        options.announce("Não dá para mover para lá.");
      }
    } else if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      removeEntry(uid);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      select(uid);
    } else if (event.key === "Escape") {
      select("");
    }
  });

  // Aparência: um botão por estilo, vale para todos os cartões do monitor escolhido.
  styleGroup.replaceChildren(...AREA_STYLES.map((style) => {
    const control = make("button", "area-mini-button", style.label);
    control.type = "button";
    control.dataset.style = style.id;
    control.addEventListener("click", () => {
      const layout = currentLayout();
      if (layout.style === style.id) return;
      if (commit({ ...layout, style: style.id })) options.announce(`Aparência ${style.label} aplicada neste monitor.`);
    });
    return control;
  }));
  visibleToggle.addEventListener("click", () => {
    const preferences = options.getPreferences();
    options.setPreferences({ ...preferences, visible: !preferences.visible });
    renderVisibility();
    options.announce(preferences.visible ? "Widgets ocultos da área de trabalho." : "Widgets visíveis na área de trabalho.");
  });
  monitorSelect.addEventListener("change", () => {
    monitorId = monitorSelect.value;
    selectedUid = "";
    render();
  });
  // A faixa de baixo mostra o espaço que a barra de tarefas ocupa e que a grade não usa.
  strip.style.height = `${AREA_BOTTOM_RESERVE}px`;
  new ResizeObserver(() => {
    if (active) applyScale();
  }).observe(wrap);

  return {
    syncVisibility() {
      const visible = !pane.hidden && !view.hidden;
      if (visible === active) return;
      active = visible;
      if (!visible) {
        cancelDrag();
        render();
        return;
      }
      // Ao abrir pela primeira vez (ou depois de uma leitura que falhou), busca os monitores antes de desenhar.
      void reloadMonitors().then(render);
    },
    async add(id, choice) {
      if (!AREA_READY_IDS.has(id)) return "Em breve";
      await ensureMonitors();
      const layout = currentLayout();
      if (layout.widgets.length >= MAX_AREA_WIDGETS) return "Lista cheia";
      const grid = currentGrid();
      // Tenta o tamanho escolhido (ou o padrão do catálogo) e depois os menores, e fica com o primeiro que couber.
      const wanted = choice?.size ? parseCellSize(choice.size) : undefined;
      const sizes = areaSizesOf(id);
      const ordered = wanted && sizes.some((size) => size.w === wanted.w && size.h === wanted.h)
        ? [wanted, ...sizes.filter((size) => size.w !== wanted.w || size.h !== wanted.h)]
        : sizes;
      for (const size of ordered) {
        const spot = findFreeSpot(layout.widgets, grid, size.w, size.h);
        if (!spot) continue;
        const entry: AreaWidgetEntry = { uid: newAreaUid(), id, ...spot, ...size };
        const config = choice?.config ?? defaultConfig(id);
        if (config) entry.config = config;
        selectedUid = entry.uid;
        if (!commit({ ...layout, widgets: [...layout.widgets, entry] })) return "Sem monitor livre";
        const index = monitors.findIndex((monitor) => monitor.id === monitorId);
        options.announce(`${widgetById(id)?.name ?? id} adicionado ao monitor ${index + 1}.`);
        return "";
      }
      return "Sem espaço";
    },
    blockedReason: (id) => (AREA_READY_IDS.has(id) ? "" : "Em breve"),
    count: (id) => currentLayout().widgets.filter((item) => item.id === id).length,
    removeAll(id) {
      const layout = currentLayout();
      const kept = layout.widgets.filter((item) => item.id !== id);
      const removed = layout.widgets.length - kept.length;
      if (removed === 0) return 0;
      selectedUid = "";
      if (!commit({ ...layout, widgets: kept })) return 0;
      options.announce(`${widgetById(id)?.name ?? id} removido da área.`);
      return removed;
    },
    monitorLabel() {
      const index = monitors.findIndex((monitor) => monitor.id === monitorId);
      return index >= 0 ? `Monitor ${index + 1}` : "Monitor 1";
    },
    monitorId: () => monitorId,
    selectMonitor: chooseMonitor,
    async listMonitors() {
      await reloadMonitors();
      return usedFallback ? [] : monitors;
    },
    cardStyle: () => currentLayout().style,
    editCardPaths(monitor, uid, id, add, remove) {
      const preferences = options.getPreferences();
      const layout = preferences.layouts[monitor];
      const entry = layout?.widgets.find((item) => item.uid === uid && item.id === id);
      const change = entry && editPaths(id, entry.config, add, remove);
      if (!layout || !entry || !change) return;
      options.setPreferences({
        ...preferences,
        layouts: { ...preferences.layouts, [monitor]: { ...layout, widgets: layout.widgets.map((item) => (item === entry ? { ...item, config: change.config } : item)) } },
      });
      render();
      options.announce(`${widgetById(id)?.name ?? id} atualizada.`);
    },
    cardOf: (monitor, uid) => options.getPreferences().layouts[monitor]?.widgets.find((item) => item.uid === uid),
    async changeCard(monitor, uid, change) {
      await ensureMonitors();
      const preferences = options.getPreferences();
      const layout = preferences.layouts[monitor];
      const entry = layout?.widgets.find((item) => item.uid === uid);
      if (!layout || !entry) return "Esse widget não está mais na área.";
      const others = layout.widgets.filter((item) => item.uid !== uid);
      let widgets = others;
      if (change && "config" in change) {
        const config = sanitizeConfig(entry.id, change.config);
        if (!config) return "Essa configuração não é válida.";
        widgets = layout.widgets.map((item) => (item === entry ? { ...item, config } : item));
      } else if (change) {
        const { w, h } = change;
        if (!areaSizesOf(entry.id).some((size) => size.w === w && size.h === h)) return "Esse tamanho não existe para este widget.";
        const size = monitors.find((item) => item.id === monitor);
        const grid = size ? gridFor(size.width, size.height) : currentGrid();
        let next: AreaWidgetEntry = { ...entry, w, h };
        if (!fitsGrid(next, grid) || others.some((other) => overlaps(next, other))) {
          // Sem espaço ali, o cartão vai para o lugar livre mais perto. Um cartão fora da grade serve de ponto de partida.
          const spot = nearestFreeSpot(others, grid, { ...next, col: -1, row: -1 }, entry.col, entry.row);
          if (spot.col < 0) return "Não há espaço livre para esse tamanho.";
          next = { ...next, ...spot };
        }
        widgets = layout.widgets.map((item) => (item === entry ? next : item));
      }
      if (!change && selectedUid === uid) selectedUid = "";
      options.setPreferences({ ...preferences, layouts: { ...preferences.layouts, [monitor]: { ...layout, widgets } } });
      render();
      options.announce(`${widgetById(entry.id)?.name ?? entry.id} ${change ? "atualizado" : "removido da área"}.`);
      return "";
    },
    async moveCard(monitor, uid, col, row, from) {
      await ensureMonitors();
      const preferences = options.getPreferences();
      if (from && from !== monitor) {
        const moved = transferred(preferences, from, monitor, uid, { col, row });
        const name = preferences.layouts[from]?.widgets.find((item) => item.uid === uid)?.id ?? "";
        // Recusado: reenviar as preferências devolve o cartão ao monitor de antes.
        options.setPreferences(moved ?? preferences);
        if (moved) {
          const index = monitors.findIndex((item) => item.id === monitor);
          options.announce(`${widgetById(name)?.name ?? name} foi para ${index >= 0 ? `o Monitor ${index + 1}` : "outro monitor"}.`);
        }
        if (selectedUid === uid) selectedUid = "";
        renderMonitorChips();
        render();
        return;
      }
      const layout = preferences.layouts[monitor];
      const entry = layout?.widgets.find((item) => item.uid === uid);
      const size = monitors.find((item) => item.id === monitor);
      if (!layout || !entry) return;
      const next = { ...entry, col, row };
      const valid = (!size || fitsGrid(next, gridFor(size.width, size.height))) && !layout.widgets.some((other) => other.uid !== uid && overlaps(next, other));
      // Recusado: reenviar as preferências devolve o cartão ao lugar salvo.
      options.setPreferences(valid
        ? { ...preferences, layouts: { ...preferences.layouts, [monitor]: { ...layout, widgets: layout.widgets.map((item) => (item.uid === uid ? next : item)) } } }
        : preferences);
      if (valid) options.announce(`${widgetById(entry.id)?.name ?? entry.id} movido na área de trabalho.`);
      render();
    },
    refresh() {
      renderMonitorChips();
      render();
    },
    async editTarget(id) {
      await ensureMonitors();
      const monitor = id === undefined ? currentMonitor() : monitors.find((item) => (id === "" ? item.primary : item.id === id));
      if (!monitor || usedFallback) return undefined;
      const index = monitors.indexOf(monitor);
      return { id: monitor.id, primary: monitor.primary, width: monitor.width, height: monitor.height, label: `Monitor ${index + 1}` };
    },
  };
}
