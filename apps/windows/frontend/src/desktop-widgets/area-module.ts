import { AREA_MARGIN, areaSizesOf, cardPixels, parseCellSize, type AreaWidgetEntry } from "./area-model";
import { mountAreaCards } from "./area-cards";
import { mountBarWidgets } from "./bar-widgets";
import { createSampleFeeds, type Feeds } from "./bar-feeds";
import { WIDGET_CATALOG, WIDGET_CATEGORIES, WIDGET_NEED_LABELS, widgetById, type BarSize, type WidgetCategoryId, widgetClickLines } from "./catalog";
import { defaultConfig, fillConfigEditor, isConfigurable } from "./widget-config";
import { BAR_PREVIEW_ROOM, BAR_READY_IDS, BAR_SIZE_WIDTH, MAX_TASKBAR_WIDGETS, defaultTaskbarWidgets, enabledBarWidth, type TaskbarWidgetEntry } from "./model";

/** Prévia desenhada na Galeria; `dispose` desliga relógios e assinaturas. */
interface PreviewHandle {
  dispose(): void;
}

/** O que a Galeria desenha em cada prévia. */
type PreviewView = "area" | "bar";

/** Seções da aba Área de Trabalho. */
export type AreaRoute = "bar" | "area" | "gallery";

/** O que a aba precisa do aplicativo: ler e gravar a lista e avisar o usuário. */
export interface AreaModuleOptions {
  /** Lista atual de widgets da barra (a que está salva nas preferências). */
  getEntries(): readonly TaskbarWidgetEntry[];
  /** Grava a lista nova, atualiza as prévias e envia a barra real. */
  setEntries(next: TaskbarWidgetEntry[]): void;
  /** Anuncia uma mensagem curta a leitores de tela. */
  announce(message: string): void;
  /**
   * Coloca um widget na área de trabalho do monitor escolhido no editor.
   * @param id Id do catálogo.
   * @param choice Tamanho ("LxA") e configuração escolhidos nas Opções da Galeria.
   * @returns Vazio se adicionou; caso contrário, o motivo curto ("Sem espaço", "Lista cheia").
   */
  addToArea(id: string, choice?: { size?: string; config?: string }): Promise<string>;
  /**
   * Diz se o widget pode ir para a área (vazio) ou por que não ("Em breve").
   * @param id Id do catálogo.
   */
  areaReason(id: string): string;
  /** Quantos cartões do widget há na área do monitor escolhido. @param id Id do catálogo. */
  areaCount(id: string): number;
  /** Tira o widget da área do monitor escolhido. @param id Id do catálogo. @returns Quantos cartões saíram. */
  removeFromArea(id: string): number;
  /** Nome do monitor escolhido no editor ("Monitor 1"). */
  areaMonitor(): string;
  /** Avisa que a seção visível mudou (o editor liga ou desliga o desenho). @param route Seção agora visível. */
  onRoute?(route: AreaRoute): void;
}

/** Controle devolvido por `setupAreaModule`. */
export interface AreaModule {
  /** Redesenha a lista e a Galeria com a lista atual. */
  sync(): void;
  /** Mostra uma das seções da aba. @param route Seção desejada. */
  openRoute(route: AreaRoute): void;
  /**
   * Mostra a lista da barra com o formulário de configuração do widget aberto e o destaca.
   * @param id Id do widget no catálogo.
   */
  openBarConfig(id: string): void;
}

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
 * Cria um botão simples com texto e nome acessível.
 * @param label Texto visível.
 * @param description Nome acessível completo (diz qual widget é afetado).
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

/** Símbolo (de `icons/taskbar-icons.svg`) que representa cada widget na lista da barra. */
const WIDGET_ICON: Readonly<Record<string, string>> = {
  shortcut: "tokibi", apps: "grid", favs: "folder", recent: "file", shelf: "file",
  clock: "focus-dial", analog: "focus-dial", world: "web", stopw: "focus-dial", timer: "focus-dial", pomo: "focus-dial", count: "cal", prog: "gauge",
  date: "cal", cal: "cal", next: "cal", dateev: "cal", dateag: "cal",
  nexttask: "task", tasks: "task", counter: "task", note: "clip", media: "music",
  bat: "battery", sys: "cpu", net: "network", disks: "disk",
  picker: "drop", clip: "clip", emoji: "clip", shots: "shot", water: "water", conv: "gauge", kbd: "lock",
  pet: "tokibi", claude: "gauge", prs: "pr", waiting: "pr", contrib: "cal",
  wnow: "web", wcond: "web", wfore: "web",
};

/** Exemplos que dão vida à prévia dos widgets que só mostram algo depois de configurados (só na prévia, nunca gravados). */
const PREVIEW_CONFIG: Readonly<Record<string, string>> = {
  note: JSON.stringify({ text: "Lembrar de gravar o vídeo do chaveiro antes de sexta.\n\nTestar o Mosaico no monitor 2.", tone: "amarelo" }),
  shortcut: JSON.stringify({ id: "terminal", label: "Terminal", color: "#4f8cf0" }),
  apps: JSON.stringify({ items: [{ id: "terminal", label: "Terminal", color: "#4f8cf0" }, { id: "arquivos", label: "Arquivos", color: "#f2b84b" }, { id: "navegador", label: "Navegador", color: "#6fd39b" }, { id: "notas", label: "Notas", color: "#b79cf5" }] }),
  favs: JSON.stringify({ items: [{ name: "Projetos", path: "C:\\Projetos" }, { name: "Downloads", path: "C:\\Downloads" }, { name: "Capturas", path: "C:\\Capturas" }, { name: "Tokibi", path: "C:\\Tokibi" }] }),
  shelf: JSON.stringify({ items: [{ name: "contrato.pdf", path: "C:\\Documentos\\contrato.pdf" }, { name: "briefing.docx", path: "C:\\Documentos\\briefing.docx" }, { name: "tabela.xlsx", path: "C:\\Documentos\\tabela.xlsx" }] }),
};

/**
 * Configuração usada para desenhar a prévia: o exemplo, enquanto o widget ainda está no padrão; depois, a que o usuário montou.
 * @param id Id do catálogo.
 * @param config Configuração atual do widget na Galeria.
 */
export function previewConfig(id: string, config: string | undefined): string | undefined {
  if (config !== defaultConfig(id)) return config;
  // A contagem de exemplo aponta para o próximo Natal, para o número de dias nunca ficar velho.
  if (id === "count") {
    const today = new Date();
    const year = today.getMonth() === 11 && today.getDate() > 25 ? today.getFullYear() + 1 : today.getFullYear();
    return JSON.stringify({ label: "o Natal", date: `${year}-12-25` });
  }
  return PREVIEW_CONFIG[id] ?? config;
}

/** As quatro larguras possíveis de um widget na barra, na ordem do controle. */
const ALL_BAR_SIZES = [1, 2, 3, 4] as const;

/**
 * Cria o ícone de um widget como um bloco quadrado (o `.ic40` da lista).
 * @param id Id do widget no catálogo.
 */
function widgetIcon(id: string): HTMLSpanElement {
  const tile = make("span", "area-bar-icon");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", `./icons/taskbar-icons.svg#${WIDGET_ICON[id] ?? "grid"}`);
  svg.append(use);
  tile.append(svg);
  return tile;
}

/** As seis bolinhas da alça de arrastar. */
function gripIcon(): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  for (const [x, y] of [[9, 6.5], [15, 6.5], [9, 12], [15, 12], [9, 17.5], [15, 17.5]] as const) {
    const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    dot.setAttribute("cx", String(x));
    dot.setAttribute("cy", String(y));
    dot.setAttribute("r", "1.3");
    svg.append(dot);
  }
  return svg;
}

/** A lixeira do botão Remover. */
function trashIcon(): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", "M5 7h14M10 7V5h4v2M7 7l.8 12h8.4L17 7");
  svg.append(path);
  return svg;
}

/**
 * Liga as sub-abas da Área de Trabalho, a lista de widgets da barra e a Galeria.
 * @param options Acesso à lista salva e ao anúncio de mensagens.
 * @returns Controle para redesenhar e trocar de seção.
 */
export function setupAreaModule(options: AreaModuleOptions): AreaModule {
  const subnav = document.querySelector<HTMLElement>("#area-subnav")!;
  const panes = Array.from(document.querySelectorAll<HTMLElement>("[data-area-pane]"));
  const list = document.querySelector<HTMLOListElement>("#area-bar-list")!;
  const meter = document.querySelector<HTMLElement>("#area-bar-meter")!;
  const track = document.querySelector<HTMLElement>("#area-bar-track")!;
  const note = document.querySelector<HTMLElement>("#area-bar-note")!;
  const grid = document.querySelector<HTMLUListElement>("#area-gallery-grid")!;
  const chips = document.querySelector<HTMLElement>("#area-gallery-chips")!;
  const search = document.querySelector<HTMLInputElement>("#area-gallery-search")!;
  const count = document.querySelector<HTMLElement>("#area-gallery-count")!;
  const empty = document.querySelector<HTMLElement>("#area-gallery-empty")!;
  const optionsName = document.querySelector<HTMLElement>("#area-options-name")!;
  const optionsBody = document.querySelector<HTMLElement>("#area-options-body")!;
  const viewButtons = Array.from(document.querySelectorAll<HTMLButtonElement>("#area-gallery-view [data-view]"));
  let query = "";
  let category: WidgetCategoryId | "all" = "all";
  /** Controle que tinha o foco antes de a lista ser redesenhada, para devolvê-lo depois. */
  let refocus = "";
  /** Id do widget cuja configuração está aberta na lista (um por vez). */
  let openConfig = "";
  /** `true` durante a gravação de uma configuração: o formulário aberto já mostra o que o usuário escolheu, então a lista não é redesenhada. */
  let keepForm = false;

  note.textContent = "Música agora é \"Tocando agora\" e Foco virou \"Pomodoro\"; o que estava ligado antes continua ligado.";

  /**
   * Mostra uma seção e marca o botão correspondente da sub-navegação.
   * @param route Seção desejada.
   */
  function openRoute(route: AreaRoute): void {
    for (const pane of panes) pane.hidden = pane.dataset.areaPane !== route;
    for (const tab of subnav.querySelectorAll<HTMLButtonElement>("[data-area-route]")) {
      if (tab.dataset.areaRoute === route) tab.setAttribute("aria-current", "page");
      else tab.removeAttribute("aria-current");
    }
    currentRoute = route;
    // As prévias da Galeria só existem enquanto ela está à vista (relógios e assinaturas não ficam rodando escondidos).
    if (route === "gallery") renderGallery(); else disposeGallery();
    options.onRoute?.(route);
  }

  /**
   * Aplica uma alteração à cópia da lista e grava o resultado.
   * @param change Função que altera a cópia recebida.
   * @param announcement Frase anunciada depois de gravar, quando houver.
   * @param focusKey Chave `id:ação` do controle que deve recuperar o foco.
   */
  function edit(change: (draft: TaskbarWidgetEntry[]) => void, announcement?: string, focusKey = ""): void {
    const draft = options.getEntries().map((entry) => ({ ...entry }));
    change(draft);
    refocus = focusKey;
    options.setEntries(draft);
    if (announcement) options.announce(announcement);
  }

  /**
   * Desenha a linha de um widget da lista da barra: alça, ícone, nome, largura, chave e lixeira.
   * @param entry Item da lista.
   * @param index Posição do item (define se a alça sobe/desce).
   * @param total Quantidade de itens na lista.
   */
  function row(entry: TaskbarWidgetEntry, index: number, total: number): HTMLLIElement {
    const definition = widgetById(entry.id);
    const name = definition?.name ?? entry.id;
    const item = make("li", "area-bar-row");
    item.dataset.rowId = entry.id;
    item.toggleAttribute("data-off", !entry.enabled);
    // Alça: arrastar com o mouse; com o teclado, as setas movem a linha (o foco volta para a alça).
    const grip = make("button", "area-bar-grip");
    grip.type = "button";
    grip.append(gripIcon());
    grip.setAttribute("aria-label", `Reordenar ${name}: arraste, ou use as setas para cima e para baixo`);
    grip.dataset.focusKey = `${entry.id}:grip`;
    grip.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
      event.preventDefault();
      const target = event.key === "ArrowUp" ? index - 1 : index + 1;
      if (target < 0 || target >= total) return;
      moveEntry(index, target, name, `${entry.id}:grip`);
    });
    grip.addEventListener("pointerdown", (event) => startDrag(event, item, index));
    const title = make("div", "area-bar-row-title");
    title.append(make("strong", undefined, name), make("small", undefined, definition?.description ?? ""));
    // As quatro larguras aparecem sempre; as que o widget não aceita ficam apagadas e desativadas.
    const sizes = make("div", "area-bar-sizes");
    sizes.setAttribute("role", "group");
    sizes.setAttribute("aria-label", `Largura de ${name}`);
    for (const size of ALL_BAR_SIZES) {
      const available = definition?.barSizes.includes(size) ?? false;
      const choice = make("button", "area-bar-size", `${size}×`);
      choice.type = "button";
      choice.setAttribute("aria-pressed", String(entry.size === size));
      choice.setAttribute("aria-label", available ? `${name}: largura ${size}× (${BAR_SIZE_WIDTH[size]} px)` : `${name}: largura ${size}× indisponível`);
      choice.title = available ? `${BAR_SIZE_WIDTH[size]} px` : "Este widget não tem essa largura";
      choice.disabled = !available;
      choice.dataset.focusKey = `${entry.id}:size${size}`;
      choice.addEventListener("click", () =>
        edit((draft) => { const target = draft[index]; if (target) target.size = size; }, `${name} em ${size}×.`, `${entry.id}:size${size}`));
      sizes.append(choice);
    }
    const toggle = make("button", "area-bar-switch");
    toggle.type = "button";
    toggle.setAttribute("role", "switch");
    toggle.setAttribute("aria-checked", String(entry.enabled));
    toggle.setAttribute("aria-label", `${name} na barra`);
    toggle.title = entry.enabled ? "Desligar" : "Ligar";
    toggle.dataset.focusKey = `${entry.id}:toggle`;
    toggle.addEventListener("click", () =>
      edit((draft) => { const target = draft[index]; if (target) target.enabled = !target.enabled; }, `${name} ${entry.enabled ? "desligado" : "ligado"}.`, `${entry.id}:toggle`));
    const remove = make("button", "area-bar-trash");
    remove.type = "button";
    remove.append(trashIcon());
    remove.setAttribute("aria-label", `Remover ${name} da barra`);
    remove.title = "Remover da barra";
    remove.addEventListener("click", () => edit((draft) => { draft.splice(index, 1); }, `${name} removido da barra.`));
    // Widgets com cidades, data ou texto ganham um botão que abre o formulário logo abaixo da linha.
    if (isConfigurable(entry.id)) {
      const opened = openConfig === entry.id;
      const configure = button(opened ? "Fechar configuração" : "Configurar", `${opened ? "Fechar" : "Abrir"} a configuração de ${name}`, () => {
        openConfig = opened ? "" : entry.id;
        renderList();
      });
      configure.classList.add("area-bar-configure");
      configure.setAttribute("aria-expanded", String(opened));
      title.append(configure);
    }
    item.append(grip, widgetIcon(entry.id), title, sizes, toggle, remove);
    if (isConfigurable(entry.id) && openConfig === entry.id) {
      item.dataset.open = "";
      const form = make("div", "area-bar-config");
      fillConfigEditor(form, entry.id, entry.config, (config) => {
        // Redesenhar a lista aqui apagaria o formulário no meio da escolha (perde foco, rolagem e vagas vazias).
        keepForm = true;
        try {
          edit((draft) => { const target = draft[index]; if (target) target.config = config; }, `Configuração de ${name} salva.`);
        } finally {
          keepForm = false;
        }
      });
      item.append(form);
    }
    return item;
  }

  /**
   * Move um item da lista para outra posição e grava.
   * @param from Posição atual.
   * @param to Posição nova.
   * @param name Nome do widget, usado no anúncio.
   * @param focusKey Controle que recupera o foco depois.
   */
  function moveEntry(from: number, to: number, name: string, focusKey = ""): void {
    if (from === to) return;
    edit((draft) => { const [moved] = draft.splice(from, 1); if (moved) draft.splice(to, 0, moved); }, `${name} movido para a posição ${to + 1} de ${options.getEntries().length}.`, focusKey);
  }

  /**
   * Começa o arrasto de uma linha pela alça: a linha sobe um pouco, uma linha dourada mostra onde ela vai cair
   * e, ao soltar, a lista é regravada na nova ordem.
   * @param event Evento de ponteiro da alça.
   * @param item Linha arrastada.
   * @param from Posição da linha.
   */
  function startDrag(event: PointerEvent, item: HTMLLIElement, from: number): void {
    if (event.button !== 0) return;
    const handle = event.currentTarget as HTMLElement;
    const rows = Array.from(list.querySelectorAll<HTMLLIElement>(":scope > .area-bar-row"));
    if (rows.length < 2) return;
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    item.classList.add("is-dragging");
    const marker = make("li", "area-bar-insert");
    marker.setAttribute("aria-hidden", "true");
    let target = from;
    const place = (clientY: number): void => {
      // O destino é a posição cuja linha (sem contar a arrastada) está logo abaixo do ponteiro.
      const others = rows.filter((row) => row !== item);
      let slot = others.length;
      for (let i = 0; i < others.length; i += 1) {
        const box = others[i]!.getBoundingClientRect();
        if (clientY < box.top + box.height / 2) { slot = i; break; }
      }
      target = slot;
      const anchor = others[slot];
      if (anchor) anchor.before(marker); else others[others.length - 1]!.after(marker);
    };
    const move = (moveEvent: PointerEvent): void => place(moveEvent.clientY);
    const finish = (endEvent: PointerEvent): void => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", finish);
      handle.removeEventListener("pointercancel", finish);
      if (handle.hasPointerCapture(endEvent.pointerId)) handle.releasePointerCapture(endEvent.pointerId);
      marker.remove();
      item.classList.remove("is-dragging");
      if (endEvent.type === "pointerup" && target !== from) {
        const name = widgetById(options.getEntries()[from]?.id ?? "")?.name ?? "Widget";
        moveEntry(from, target, name, `${options.getEntries()[from]?.id ?? ""}:grip`);
      }
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", finish);
    handle.addEventListener("pointercancel", finish);
    place(event.clientY);
  }

  /**
   * Abre a seção da barra com a configuração do widget `id` aberta e a linha destacada por um instante.
   * @param id Id do widget (só letras minúsculas e números).
   */
  function openBarConfig(id: string): void {
    if (!/^[a-z0-9]{1,16}$/.test(id)) return;
    openRoute("bar");
    openConfig = isConfigurable(id) && options.getEntries().some((entry) => entry.id === id) ? id : "";
    renderList();
    const target = list.querySelector<HTMLElement>(`[data-row-id="${id}"]`);
    if (!target) return;
    target.scrollIntoView({ block: "center", behavior: "smooth" });
    target.classList.add("is-highlight");
    window.setTimeout(() => target.classList.remove("is-highlight"), 2_400);
  }

  /** Redesenha a lista da barra e o medidor de largura. */
  function renderList(): void {
    const entries = options.getEntries();
    const rows = entries.map((entry, index) => row(entry, index, entries.length));
    if (rows.length === 0) {
      const empty = make("li", "area-bar-empty", "Nenhum widget na barra. Abra a Galeria para adicionar.");
      list.replaceChildren(empty);
    } else {
      list.replaceChildren(...rows);
    }
    const width = enabledBarWidth(entries);
    const enabledCount = entries.filter((entry) => entry.enabled).length;
    const strong = make("strong", undefined, `${enabledCount} ${enabledCount === 1 ? "ligado" : "ligados"}`);
    meter.replaceChildren(strong, ` · ocupam ${width} px`);
    // O trilho mostra quanto do espaço reservado aos widgets (o preview da barra) já está ocupado.
    track.style.setProperty("--fill", `${Math.min(100, Math.round((width / BAR_PREVIEW_ROOM) * 100))}%`);
    if (refocus) {
      list.querySelector<HTMLElement>(`[data-focus-key="${refocus}"]`)?.focus();
      refocus = "";
    }
  }

  /**
   * Diz por que um widget não pode ser adicionado agora, ou vazio se pode.
   * @param id Id do widget.
   */
  function blockedReason(id: string): string {
    const definition = widgetById(id);
    if (!definition || definition.barSizes.length === 0) return "Só na área";
    if (!BAR_READY_IDS.has(id)) return "Em breve";
    if (options.getEntries().some((entry) => entry.id === id)) return "Na barra";
    if (options.getEntries().length >= MAX_TASKBAR_WIDGETS) return "Lista cheia";
    return "";
  }

  /** Estado do painel Opções: o widget escolhido na Galeria e o que ainda vai ser adicionado. */
  let selectedId = "";
  let stagedSize = "";
  let stagedConfig: string | undefined;
  let stageArea = true;
  let stageBar = true;
  /** Seção visível agora; a Galeria só desenha as prévias enquanto está à vista. */
  let currentRoute: AreaRoute = "bar";
  /** Fontes de exemplo das prévias (criadas na primeira vez que a Galeria abre). */
  let sampleFeeds: Feeds | undefined;
  /** Cartões da Galeria já montados (um por widget) e o controle de cada prévia, para desligar ao sair. */
  const galleryCards = new Map<string, { card: HTMLLIElement; handle: PreviewHandle | undefined; area: HTMLButtonElement; bar: HTMLButtonElement; pick: HTMLButtonElement }>();
  let optionsPreview: PreviewHandle | undefined;
  /** O que as prévias da Galeria mostram: o cartão da área de trabalho ou o widget dentro da barra de tarefas. */
  let previewView: PreviewView = "area";
  /** Largura escolhida nas Opções quando a prévia é a da barra. */
  let stagedBarSize: BarSize | undefined;

  /**
   * Desenha o widget `id` como cartão da área, reduzido para caber numa caixa, sobre o fundo de `host`.
   * @param host Elemento que recebe a prévia (esvaziado antes).
   * @param id Id do catálogo.
   * @param size Tamanho em células ("LxA").
   * @param config Configuração do widget, quando houver.
   * @param box Largura e altura da área útil da prévia, em pixels.
   * @returns O controle da prévia, ou `undefined` se o tamanho não existe.
   */
  function mountPreview(host: HTMLElement, id: string, size: string, config: string | undefined, box: { width: number; height: number }): PreviewHandle | undefined {
    const cell = parseCellSize(size);
    if (!cell) return undefined;
    sampleFeeds ??= createSampleFeeds();
    const px = cardPixels(cell.w, cell.h);
    const stage = make("div", "area-prev-stage");
    const surface = make("div", "dw-surface");
    stage.append(surface);
    host.replaceChildren(stage);
    // A superfície guarda a margem da grade em volta do cartão; centralizar a superfície centraliza o cartão.
    const stageWidth = px.width + AREA_MARGIN * 2;
    const stageHeight = px.height + AREA_MARGIN * 2;
    const scale = Math.min(box.width / px.width, box.height / px.height, 1);
    stage.style.width = `${stageWidth}px`;
    stage.style.height = `${stageHeight}px`;
    stage.style.margin = `${-stageHeight / 2}px 0 0 ${-stageWidth / 2}px`;
    stage.style.transform = `scale(${scale})`;
    const handle = mountAreaCards(surface, { feeds: sampleFeeds, interactive: false });
    const entry: AreaWidgetEntry = { uid: `prev-${id}`, id, col: 0, row: 0, w: cell.w, h: cell.h, ...(config ? { config } : {}) };
    handle.update({ style: "vidro", widgets: [entry] }, { cols: cell.w, rows: cell.h });
    return handle;
  }

  /** Quadros de prévia da barra abertos; todos copiam estilo, formato, altura e tom da faixa da aba Barra. */
  const barFrames = new Set<HTMLElement>();
  let barFrameWatch: MutationObserver | undefined;
  const BAR_FRAME_ATTRS = ["data-style", "data-format", "data-height", "data-tile-tone"] as const;

  /**
   * Copia para o quadro o visual atual da barra (o mesmo da faixa da aba Barra).
   * @param frame Quadro da prévia.
   */
  function syncBarFrame(frame: HTMLElement): void {
    const strip = document.querySelector<HTMLElement>("#area-bar-strip");
    for (const name of BAR_FRAME_ATTRS) {
      const value = strip?.getAttribute(name);
      if (value) frame.setAttribute(name, value);
      else frame.removeAttribute(name);
    }
  }

  /** Acompanha a faixa da aba Barra: mudou o estilo ou o formato lá, as prévias da Galeria mudam junto. */
  function watchBarFrames(): void {
    const strip = document.querySelector<HTMLElement>("#area-bar-strip");
    if (barFrameWatch || !strip) return;
    barFrameWatch = new MutationObserver(() => { for (const frame of barFrames) syncBarFrame(frame); });
    barFrameWatch.observe(strip, { attributes: true, attributeFilter: [...BAR_FRAME_ATTRS] });
  }

  /**
   * Desenha o widget `id` dentro de um pedaço da barra de tarefas, na largura real do tamanho escolhido.
   * @param host Elemento que recebe a prévia (esvaziado antes).
   * @param id Id do catálogo.
   * @param size Largura na barra (1× a 4×).
   * @param config Configuração do widget, quando houver.
   * @param box Largura e altura da área útil da prévia, em pixels.
   * @param maxScale Quanto a prévia pode ser ampliada além do tamanho real.
   */
  function mountBarPreview(host: HTMLElement, id: string, size: BarSize | undefined, config: string | undefined, box: { width: number; height: number }, maxScale: number): PreviewHandle {
    const definition = widgetById(id);
    const template = document.querySelector<HTMLTemplateElement>("#taskbar-preview-template");
    const bar = template?.content.firstElementChild?.cloneNode(true);
    const message = !definition || definition.barSizes.length === 0
      ? "Este widget só existe na área de trabalho"
      : !BAR_READY_IDS.has(id) ? "Na barra de tarefas: em breve" : "";
    const widgets = bar instanceof HTMLElement ? bar.querySelector<HTMLElement>(".taskbar-preview-widgets") : null;
    if (message || !size || !(bar instanceof HTMLElement) || !widgets) {
      host.replaceChildren(make("div", "bar-prev-empty", message || "Sem prévia da barra"));
      return { dispose() {} };
    }
    // Só o pedaço da barra que interessa: os widgets, no mesmo quadro (formato, altura e cor) da barra real.
    for (const part of bar.querySelectorAll(".taskbar-preview-apps, .taskbar-preview-add, .taskbar-preview-tray")) part.remove();
    const frame = make("div", "bar-prev-frame");
    frame.append(bar);
    const stage = make("div", "area-prev-stage bar-prev-stage");
    stage.append(frame);
    host.replaceChildren(stage);
    syncBarFrame(frame);
    barFrames.add(frame);
    watchBarFrames();
    sampleFeeds ??= createSampleFeeds();
    const handle = mountBarWidgets(widgets, { feeds: sampleFeeds, interactive: false });
    handle.update([{ id, size, enabled: true, ...(config ? { config } : {}) }], 10000);
    // A largura vem do conteúdo; reduz (ou amplia um pouco) para caber na caixa sempre que ela muda.
    const fit = (): void => {
      const width = stage.offsetWidth;
      const height = stage.offsetHeight;
      if (width === 0 || height === 0) return;
      const scale = Math.min((box.width * 0.9) / width, (box.height * 0.74) / height, maxScale);
      stage.style.transform = `translate(-50%, -50%) scale(${scale})`;
    };
    host.append(make("span", "bar-prev-tag", `Na barra · ${size}× (${BAR_SIZE_WIDTH[size]} px)`));
    const observer = new ResizeObserver(fit);
    observer.observe(stage);
    fit();
    return {
      dispose() {
        observer.disconnect();
        barFrames.delete(frame);
        handle.dispose();
      },
    };
  }

  /**
   * Desenha a prévia que a Galeria está mostrando agora (área de trabalho ou barra).
   * @param host Elemento que recebe a prévia.
   * @param id Id do catálogo.
   * @param areaSize Tamanho em células, para a prévia da área.
   * @param barSize Largura, para a prévia da barra.
   * @param config Configuração do widget, quando houver.
   * @param box Largura e altura da área útil da prévia.
   * @param maxBarScale Ampliação máxima da prévia da barra.
   */
  function mountWidgetPreview(host: HTMLElement, id: string, areaSize: string, barSize: BarSize | undefined, config: string | undefined, box: { width: number; height: number }, maxBarScale: number): PreviewHandle | undefined {
    if (previewView === "bar") return mountBarPreview(host, id, barSize, config, box, maxBarScale);
    return mountPreview(host, id, areaSize, config, box);
  }

  /**
   * Adiciona um widget à área de trabalho e mostra o resultado por um instante no próprio botão.
   * @param id Id do widget no catálogo.
   * @param name Nome do widget, usado na mensagem.
   * @param control Botão "Área" que recebe o resultado.
   */
  async function addToArea(id: string, name: string, control: HTMLButtonElement): Promise<void> {
    const label = control.querySelector<HTMLElement>(".area-btn-label");
    const original = label?.textContent ?? "";
    control.disabled = true;
    const reason = await options.addToArea(id);
    if (reason !== "") options.announce(`${name} não foi adicionado à área: ${reason}.`);
    if (label) label.textContent = reason === "" ? "Adicionado" : reason;
    // Devolve o botão ao normal depois de um instante, se ele ainda estiver na tela.
    window.setTimeout(() => {
      if (!control.isConnected) return;
      if (label) label.textContent = original;
      control.disabled = false;
      refreshGallery();
      if (selectedId === id) renderOptions();
    }, 1_800);
  }

  /** Ícone de um botão da Galeria: "grid" para a área, "folder"-like (barra) para a barra. */
  function iconSvg(kind: "area" | "bar"): SVGSVGElement {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("class", "area-icon");
    svg.setAttribute("aria-hidden", "true");
    const draw = (tag: string, attrs: Record<string, string>): void => {
      const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
      for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
      svg.append(node);
    };
    if (kind === "area") {
      for (const [x, y] of [[4, 4], [13.5, 4], [4, 13.5], [13.5, 13.5]] as const) draw("rect", { x: String(x), y: String(y), width: "6.5", height: "6.5", rx: "1.6" });
    } else {
      draw("rect", { x: "3.5", y: "14", width: "17", height: "6", rx: "2" });
      draw("path", { d: "M7 17h.01M10.5 17h.01M14 17h.01" });
    }
    return svg;
  }

  /**
   * Cria um botão "Área" ou "Barra" do cartão da Galeria.
   * @param kind Para onde o botão leva o widget.
   */
  function placeButton(kind: "area" | "bar"): HTMLButtonElement {
    const control = make("button", kind === "area" ? "area-btn area-btn-primary area-btn-sm" : "area-btn area-btn-sm");
    control.type = "button";
    control.append(iconSvg(kind), make("span", "area-btn-label", kind === "area" ? "Área" : "Barra"));
    return control;
  }

  /**
   * Monta o cartão de um widget na Galeria: prévia, nome, descrição, o que acontece ao clicar e os botões Área e Barra.
   * @param widget Widget do catálogo.
   */
  function buildCard(widget: (typeof WIDGET_CATALOG)[number]): void {
    const card = make("li", "cat-card");
    card.dataset.widgetId = widget.id;
    const preview = make("div", "cat-prev");
    preview.setAttribute("aria-hidden", "true");
    const firstSize = widget.areaSizes[0] ?? "2x2";
    const handle = mountWidgetPreview(preview, widget.id, firstSize, widget.barSizes[0], previewConfig(widget.id, defaultConfig(widget.id)), { width: 214, height: 118 }, 1.25);
    const body = make("div", "cat-body");
    const head = make("div", "cat-head");
    const title = make("h4");
    const pick = make("button", "cat-pick", widget.name);
    pick.type = "button";
    pick.addEventListener("click", () => selectWidget(widget.id));
    title.append(pick);
    head.append(title);
    if (widget.origin === "novo") head.append(make("span", "st-new", "Novo"));
    const clickLines = widgetClickLines(widget.id);
    const click = make("div", "cat-click");
    for (const line of clickLines) click.append(make("span", undefined, line));
    const buttons = make("div", "gbtns");
    const area = placeButton("area");
    area.addEventListener("click", () => { void addToArea(widget.id, widget.name, area); });
    const bar = placeButton("bar");
    bar.addEventListener("click", () => {
      const size = widget.barSizes[0];
      if (!size) return;
      edit((draft) => { draft.push({ id: widget.id, size, enabled: true, config: defaultConfig(widget.id) }); }, `${widget.name} adicionado à barra.`);
    });
    buttons.append(area, bar);
    body.append(head, make("p", undefined, widget.description), ...(clickLines.length > 0 ? [click] : []), buttons);
    card.append(preview, body);
    galleryCards.set(widget.id, { card, handle, area, bar, pick });
    grid.append(card);
  }

  /** Atualiza, em cada cartão, o estado dos botões, o destaque do escolhido e quais cartões o filtro deixa à vista. */
  function refreshGallery(): void {
    const needle = query.trim().toLocaleLowerCase("pt-BR");
    let shown = 0;
    for (const widget of WIDGET_CATALOG) {
      const node = galleryCards.get(widget.id);
      if (!node) continue;
      const visible = (category === "all" || widget.category === category)
        && (needle === "" || `${widget.name} ${widget.description}`.toLocaleLowerCase("pt-BR").includes(needle));
      node.card.hidden = !visible;
      if (visible) shown += 1;
      node.card.classList.toggle("picked", selectedId === widget.id);
      node.pick.setAttribute("aria-pressed", String(selectedId === widget.id));
      const barReason = blockedReason(widget.id);
      const areaReason = options.areaReason(widget.id);
      node.bar.disabled = barReason !== "";
      node.bar.title = barReason === "" ? `Adicionar ${widget.name} à barra` : `${widget.name} na barra: ${barReason}`;
      node.bar.setAttribute("aria-label", node.bar.title);
      node.area.disabled = areaReason !== "";
      node.area.title = areaReason === "" ? `Adicionar ${widget.name} à área de trabalho` : `${widget.name} na área: ${areaReason}`;
      node.area.setAttribute("aria-label", node.area.title);
    }
    count.textContent = `${shown} de ${WIDGET_CATALOG.length} widgets`;
    empty.hidden = shown > 0;
  }

  /**
   * Troca o que todas as prévias da Galeria mostram: o cartão da área de trabalho ou o widget na barra de tarefas.
   * @param view Prévia desejada.
   */
  function setPreviewView(view: PreviewView): void {
    if (view === previewView) return;
    previewView = view;
    for (const button of viewButtons) button.setAttribute("aria-pressed", String(button.dataset.view === view));
    for (const widget of WIDGET_CATALOG) {
      const node = galleryCards.get(widget.id);
      const host = node?.card.querySelector<HTMLElement>(".cat-prev");
      if (!node || !host) continue;
      node.handle?.dispose();
      node.handle = mountWidgetPreview(host, widget.id, widget.areaSizes[0] ?? "2x2", widget.barSizes[0], previewConfig(widget.id, defaultConfig(widget.id)), { width: 214, height: 118 }, 1.25);
    }
    renderOptions();
    options.announce(view === "bar" ? "Prévias na barra de tarefas." : "Prévias na área de trabalho.");
  }

  /** Desliga as prévias da Galeria (relógios e assinaturas) e esvazia a lista de cartões. */
  function disposeGallery(): void {
    for (const node of galleryCards.values()) node.handle?.dispose();
    galleryCards.clear();
    grid.replaceChildren();
    optionsPreview?.dispose();
    optionsPreview = undefined;
  }

  /** Monta a Galeria (se ainda não está montada) e atualiza o que depende da lista atual. */
  function renderGallery(): void {
    if (galleryCards.size === 0) for (const widget of WIDGET_CATALOG) buildCard(widget);
    if (selectedId === "" || !widgetById(selectedId)) selectWidget(WIDGET_CATALOG[0]?.id ?? "", false);
    refreshGallery();
    renderOptions();
  }

  /**
   * Escolhe um widget da Galeria e abre as opções dele.
   * @param id Id do catálogo.
   * @param announceIt `false` ao escolher o primeiro widget sozinho.
   */
  function selectWidget(id: string, announceIt = true): void {
    const definition = widgetById(id);
    if (!definition) return;
    selectedId = id;
    stagedSize = definition.areaSizes[0] ?? "";
    stagedBarSize = definition.barSizes[0];
    stagedConfig = defaultConfig(id);
    stageArea = options.areaReason(id) === "";
    stageBar = blockedReasonStaged(id) === "";
    refreshGallery();
    renderOptions();
    if (announceIt) options.announce(`Opções de ${definition.name}.`);
  }

  /** Motivo pelo qual o widget não pode ser adicionado à barra, sem contar se já está nela (a escolha na Galeria também remove). */
  function blockedReasonStaged(id: string): string {
    const reason = blockedReason(id);
    return reason === "Na barra" ? "" : reason;
  }

  /** Quantas vezes o widget aparece na lista da barra. */
  function barCount(id: string): number {
    return options.getEntries().filter((entry) => entry.id === id).length;
  }

  /**
   * Cria uma linha "Onde mostrar" com chave.
   * @param label Texto da linha.
   * @param note Motivo pelo qual a chave está bloqueada, quando houver.
   * @param on Estado da chave.
   * @param change Chamado ao virar a chave.
   */
  function whereRow(label: string, note: string, on: boolean, change: (next: boolean) => void): HTMLElement {
    const row = make("div", "opt-where");
    const text = make("span", undefined, label);
    if (note) text.append(make("small", undefined, note));
    const toggle = make("button", "area-bar-switch");
    toggle.type = "button";
    toggle.setAttribute("role", "switch");
    toggle.setAttribute("aria-checked", String(on && note === ""));
    toggle.setAttribute("aria-label", label);
    toggle.disabled = note !== "";
    toggle.addEventListener("click", () => change(toggle.getAttribute("aria-checked") !== "true"));
    row.append(text, toggle);
    return row;
  }

  /** Redesenha o painel Opções para o widget escolhido. */
  function renderOptions(): void {
    const definition = widgetById(selectedId);
    optionsPreview?.dispose();
    optionsPreview = undefined;
    if (!definition) {
      optionsName.textContent = "Escolha um widget";
      optionsBody.replaceChildren(make("p", "opt-hint", "Clique num widget da Galeria para ver as opções dele."));
      return;
    }
    optionsName.textContent = definition.name;
    const preview = make("div", "cat-prev opt-prev");
    preview.setAttribute("aria-hidden", "true");
    optionsPreview = mountWidgetPreview(preview, definition.id, stagedSize, stagedBarSize, previewConfig(definition.id, stagedConfig), { width: 290, height: 170 }, 1.6);
    const parts: HTMLElement[] = [preview];

    const sizesBlock = make("div", "opt-block");
    sizesBlock.append(make("span", "opt-label", previewView === "bar" ? "Largura na barra" : "Tamanho"));
    const sizeRow = make("div", "area-bar-sizes opt-seg");
    sizeRow.setAttribute("role", "group");
    if (previewView === "bar") {
      // Prévia da barra: o tamanho é a largura do widget na barra (1× a 4×), a mesma escolha da aba Barra.
      sizeRow.setAttribute("aria-label", `Largura de ${definition.name} na barra de tarefas`);
      for (const size of definition.barSizes) {
        const choice = make("button", "area-bar-size", `${size}×`);
        choice.type = "button";
        choice.title = `${BAR_SIZE_WIDTH[size]} px`;
        choice.setAttribute("aria-label", `Largura ${size}× (${BAR_SIZE_WIDTH[size]} px)`);
        choice.setAttribute("aria-pressed", String(size === stagedBarSize));
        choice.addEventListener("click", () => { stagedBarSize = size; renderOptions(); });
        sizeRow.append(choice);
      }
    } else {
      sizeRow.setAttribute("aria-label", `Tamanho de ${definition.name} na área de trabalho`);
      for (const size of areaSizesOf(definition.id)) {
        const text = `${size.w}x${size.h}`;
        const choice = make("button", "area-bar-size", `${size.w}×${size.h}`);
        choice.type = "button";
        choice.setAttribute("aria-pressed", String(text === stagedSize));
        choice.addEventListener("click", () => { stagedSize = text; renderOptions(); });
        sizeRow.append(choice);
      }
    }
    if (sizeRow.childElementCount > 0) sizesBlock.append(sizeRow);
    else sizesBlock.append(make("p", "opt-hint", "Este widget não tem largura na barra."));
    parts.push(sizesBlock);

    if (isConfigurable(definition.id)) {
      const configBlock = make("div", "opt-block");
      configBlock.append(make("span", "opt-label", "Ajustes"));
      const form = make("div", "area-bar-config opt-config");
      fillConfigEditor(form, definition.id, stagedConfig, (config) => {
        // O formulário continua aberto; só a prévia acima é refeita.
        stagedConfig = config;
        const host = optionsBody.querySelector<HTMLElement>(".opt-prev");
        if (!host) return;
        optionsPreview?.dispose();
        optionsPreview = mountWidgetPreview(host, definition.id, stagedSize, stagedBarSize, previewConfig(definition.id, stagedConfig), { width: 290, height: 170 }, 1.6);
      });
      configBlock.append(form);
      parts.push(configBlock);
    }

    const whereBlock = make("div", "opt-block");
    whereBlock.append(make("span", "opt-label", "Onde mostrar"));
    const areaNote = options.areaReason(definition.id);
    const barNote = blockedReasonStaged(definition.id);
    const areaState = areaNote === "" ? `${options.areaCount(definition.id) > 0 ? "Já está na área. " : ""}` : areaNote;
    whereBlock.append(
      whereRow(`Área de trabalho · ${options.areaMonitor()}`, areaNote === "" ? "" : areaState, stageArea, (next) => { stageArea = next; renderOptions(); }),
      whereRow("Barra de tarefas", barNote, stageBar, (next) => { stageBar = next; renderOptions(); }),
    );
    parts.push(whereBlock);

    if (definition.needs) {
      const need = make("span", "need", `Precisa de: ${WIDGET_NEED_LABELS[definition.needs]}`);
      parts.push(need);
    }

    const status = make("p", "opt-status");
    status.setAttribute("role", "status");
    const actions = make("div", "opt-actions");
    const add = make("button", "area-btn area-btn-primary opt-add", "Adicionar");
    add.type = "button";
    const remove = make("button", "area-btn opt-remove", "Remover");
    remove.type = "button";
    const inArea = options.areaCount(definition.id) > 0;
    const inBar = barCount(definition.id) > 0;
    add.disabled = !((stageArea && areaNote === "") || (stageBar && barNote === "" && !inBar));
    remove.disabled = !((stageArea && inArea) || (stageBar && inBar));
    add.addEventListener("click", () => { void commitAdd(definition.id, definition.name, status); });
    remove.addEventListener("click", () => commitRemove(definition.id, definition.name, status));
    actions.append(add, remove);
    parts.push(actions, status);
    optionsBody.replaceChildren(...parts);
  }

  /**
   * Coloca o widget nos lugares marcados em "Onde mostrar", com o tamanho e os ajustes escolhidos.
   * @param id Id do catálogo.
   * @param name Nome do widget.
   * @param status Linha que recebe o resultado.
   */
  async function commitAdd(id: string, name: string, status: HTMLElement): Promise<void> {
    const definition = widgetById(id);
    if (!definition) return;
    const done: string[] = [];
    const failed: string[] = [];
    if (stageArea && options.areaReason(id) === "") {
      const reason = await options.addToArea(id, { size: stagedSize, ...(stagedConfig ? { config: stagedConfig } : {}) });
      if (reason === "") done.push("área"); else failed.push(`área (${reason.toLocaleLowerCase("pt-BR")})`);
    }
    if (stageBar && blockedReason(id) === "") {
      const size = stagedBarSize ?? definition.barSizes[0];
      if (size) {
        edit((draft) => { draft.push({ id, size, enabled: true, ...(stagedConfig ? { config: stagedConfig } : {}) }); });
        done.push("barra");
      }
    }
    const message = [done.length > 0 ? `${name} adicionado à ${done.join(" e à ")}.` : "", failed.length > 0 ? `Não coube na ${failed.join(" nem na ")}.` : ""].filter(Boolean).join(" ");
    options.announce(message || `${name}: nada a adicionar.`);
    refreshGallery();
    renderOptions();
    const line = optionsBody.querySelector<HTMLElement>(".opt-status");
    if (line) line.textContent = message || "Nada a adicionar nos lugares marcados.";
    void status;
  }

  /**
   * Tira o widget dos lugares marcados em "Onde mostrar".
   * @param id Id do catálogo.
   * @param name Nome do widget.
   * @param status Linha que recebe o resultado.
   */
  function commitRemove(id: string, name: string, status: HTMLElement): void {
    const done: string[] = [];
    if (stageArea && options.areaCount(id) > 0 && options.removeFromArea(id) > 0) done.push("área");
    if (stageBar && barCount(id) > 0) {
      edit((draft) => { for (let i = draft.length - 1; i >= 0; i -= 1) if (draft[i]?.id === id) draft.splice(i, 1); });
      done.push("barra");
    }
    const message = done.length > 0 ? `${name} removido da ${done.join(" e da ")}.` : `${name}: nada a remover.`;
    options.announce(message);
    refreshGallery();
    renderOptions();
    const line = optionsBody.querySelector<HTMLElement>(".opt-status");
    if (line) line.textContent = message;
    void status;
  }

  /** Cria os botões de categoria uma única vez. */
  function renderChips(): void {
    const items: Array<{ id: WidgetCategoryId | "all"; label: string }> = [{ id: "all", label: "Tudo" }, ...WIDGET_CATEGORIES];
    chips.replaceChildren(...items.map((item) => {
      const chip = make("button", "area-chip-button", item.label);
      chip.type = "button";
      chip.dataset.category = item.id;
      chip.setAttribute("aria-pressed", String(item.id === category));
      chip.addEventListener("click", () => {
        category = item.id;
        for (const other of chips.querySelectorAll<HTMLElement>("[data-category]")) other.setAttribute("aria-pressed", String(other.dataset.category === category));
        refreshGallery();
      });
      return chip;
    }));
  }

  // Todo botão com `data-area-route` (sub-abas e atalhos dentro das seções) troca de seção.
  for (const trigger of document.querySelectorAll<HTMLElement>("[data-area-route]")) {
    trigger.addEventListener("click", () => {
      const route = trigger.dataset.areaRoute;
      if (route === "bar" || route === "area" || route === "gallery") openRoute(route);
    });
  }
  document.querySelector("#area-bar-add")?.addEventListener("click", () => openRoute("gallery"));
  document.querySelector("#area-bar-reset")?.addEventListener("click", () => {
    options.setEntries(defaultTaskbarWidgets());
    options.announce("Widgets da barra restaurados para o padrão.");
  });
  search.placeholder = `Buscar entre ${WIDGET_CATALOG.length} widgets`;
  search.addEventListener("input", () => {
    query = search.value;
    refreshGallery();
  });
  renderChips();
  for (const button of viewButtons) {
    button.addEventListener("click", () => setPreviewView(button.dataset.view === "bar" ? "bar" : "area"));
  }
  openRoute("bar");

  return {
    sync() {
      if (keepForm) return;
      renderList();
      if (currentRoute === "gallery") {
        refreshGallery();
        renderOptions();
      }
    },
    openRoute,
    openBarConfig,
  };
}
