import type { WallpaperMonitor } from "../wallpaper-controls";
import { AREA_MARGIN, areaSizesOf, cardPixels, parseCellSize, type AreaCardStyle, type AreaWidgetEntry } from "./area-model";
import { mountAreaCards } from "./area-cards";
import { mountBarWidgets } from "./bar-widgets";
import { createSampleFeeds, type Feeds } from "./bar-feeds";
import { WIDGET_NEED_LABELS, widgetById, type BarSize, widgetClickLines } from "./catalog";
import { defaultConfig, fillConfigEditor, isConfigurable } from "./widget-config";
import { BAR_PREVIEW_ROOM, BAR_READY_IDS, BAR_SIZE_WIDTH, MAX_TASKBAR_WIDGETS, defaultTaskbarWidgets, enabledBarWidth, type TaskbarWidgetEntry } from "./model";

/** Prévia desenhada nas opções; `dispose` desliga relógios e assinaturas. */
interface PreviewHandle {
  dispose(): void;
}

/** Lugar do computador que a prévia e o botão Adicionar usam. */
type PreviewView = "area" | "bar";

/** Seções da aba Área de Trabalho. */
export type AreaRoute = "bar" | "area";

/** O que a aba precisa do aplicativo: ler e gravar a lista e avisar o usuário. */
export interface AreaModuleOptions {
  /**
   * Lista salva de widgets da barra de um monitor.
   * @param monitor Nome do monitor no Windows; vazio é a barra principal.
   */
  getEntries(monitor: string): readonly TaskbarWidgetEntry[];
  /**
   * Grava a lista nova de um monitor, atualiza as prévias e envia a barra real.
   * @param monitor Nome do monitor no Windows; vazio é a barra principal.
   * @param next Lista completa.
   * @returns `false` se o limite de monitores com lista própria foi atingido e nada foi gravado.
   */
  setEntries(monitor: string, next: TaskbarWidgetEntry[]): boolean;
  /** Monitores ligados ao computador, o principal primeiro; vazio se o Core não informou. */
  monitors(): Promise<readonly WallpaperMonitor[]>;
  /** Avisa que a lista mostrada é de outro monitor, para a faixa de prévia acompanhar. */
  onBarMonitor(): void;
  /** Anuncia uma mensagem curta a leitores de tela. */
  announce(message: string): void;
  /**
   * Coloca um widget na área de trabalho do monitor escolhido no editor.
   * @param id Id do catálogo.
   * @param choice Tamanho ("LxA") e configuração escolhidos na aba Widgets.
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
  /** Identificador do monitor escolhido no editor. */
  areaMonitorId(): string;
  /** Escolhe o monitor do editor da área. @param id Identificador do monitor. */
  selectAreaMonitor(id: string): void;
  /** Estilo dos cartões do monitor escolhido no editor. */
  areaStyle(): AreaCardStyle;
  /** Avisa que a seção visível mudou (o editor liga ou desliga o desenho). @param route Seção agora visível. */
  onRoute?(route: AreaRoute): void;
  /** Abre a aba Widgets filtrada pelo destino. @param destination Barra ou área de trabalho. */
  openWidgets(destination: PreviewView): void;
  /** Avisa que um widget entrou ou saiu da barra ou da área, para a aba Widgets atualizar as marcas de uso. */
  onPlaced?(): void;
}

/** Controle devolvido por `setupAreaModule`. */
export interface AreaModule {
  /** Redesenha a lista da barra e as opções abertas com a lista atual. */
  sync(): void;
  /** Mostra uma das seções da aba. @param route Seção desejada. */
  openRoute(route: AreaRoute): void;
  /** Troca o monitor da lista da barra. @param monitor Nome do monitor no Windows; vazio é a barra principal. */
  selectBarMonitor(monitor: string): void;
  /** Monitor da lista da barra em exibição; vazio é a barra principal. */
  barMonitor(): string;
  /**
   * Mostra as opções de um widget dentro da aba Widgets; repetir a mesma escolha só recoloca o painel, sem apagar os ajustes.
   * @param host Elemento que recebe as opções.
   * @param id Id do catálogo.
   * @param view Barra ou área de trabalho.
   */
  mountOptions(host: HTMLElement, id: string, view: PreviewView): void;
  /** Desliga a prévia das opções ao sair da aba Widgets. */
  releaseOptions(): void;
  /** Quantas vezes o widget está no destino. @param id Id do catálogo. @param view Barra ou área de trabalho. */
  countIn(id: string, view: PreviewView): number;
  /**
   * Adiciona o widget com tamanho e ajustes padrão.
   * @param id Id do catálogo.
   * @param view Barra ou área de trabalho.
   * @returns Vazio se adicionou; caso contrário, o motivo curto.
   */
  quickAdd(id: string, view: PreviewView): Promise<string>;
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
 * @param config Configuração atual do widget nas opções.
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

/** Área útil da prévia nas opções, em pixels. */
const PREVIEW_BOX = { width: 420, height: 170 } as const;
/** Área útil da prévia de um cartão: cabe o 2×2 no tamanho real. */
const CARD_PREVIEW_BOX = { width: 480, height: 246 } as const;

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
 * Liga as sub-abas da Área de Trabalho, a lista de widgets da barra e as opções usadas pela aba Widgets.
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
  const monitorHost = document.querySelector<HTMLElement>("#area-bar-monitors")!;
  const resetButton = document.querySelector<HTMLButtonElement>("#area-bar-reset")!;
  /** Controle que tinha o foco antes de a lista ser redesenhada, para devolvê-lo depois. */
  let refocus = "";
  /** Id do widget cuja configuração está aberta na lista (um por vez). */
  let openConfig = "";
  /** Monitor da lista mostrada: vazio é a barra principal; os outros têm a própria lista. */
  let barMonitor = "";
  /** Monitores ligados ao computador, na ordem em que aparecem nos botões. */
  let monitors: readonly WallpaperMonitor[] = [];
  /** `true` durante a gravação de uma configuração: o formulário aberto já mostra o que o usuário escolheu, então a lista não é redesenhada. */
  let keepForm = false;

  /** Lista da barra do monitor escolhido. */
  const barEntries = (): readonly TaskbarWidgetEntry[] => options.getEntries(barMonitor);

  note.textContent = "Música agora é \"Tocando agora\" e Foco virou \"Pomodoro\"; o que estava ligado antes continua ligado.";

  /**
   * Mostra uma seção e marca o botão correspondente da sub-navegação.
   * @param route Seção desejada.
   */
  function openRoute(route: AreaRoute): void {
    for (const pane of panes) pane.hidden = pane.dataset.areaPane !== route;
    // Um monitor pode ter sido ligado ou desligado desde a última visita.
    if (route === "bar") void refreshMonitors();
    for (const tab of subnav.querySelectorAll<HTMLButtonElement>("[data-area-route]")) {
      if (tab.dataset.areaRoute === route) tab.setAttribute("aria-current", "page");
      else tab.removeAttribute("aria-current");
    }
    options.onRoute?.(route);
  }

  /**
   * Aplica uma alteração à cópia da lista e grava o resultado.
   * @param change Função que altera a cópia recebida.
   * @param announcement Frase anunciada depois de gravar, quando houver.
   * @param focusKey Chave `id:ação` do controle que deve recuperar o foco.
   */
  function edit(change: (draft: TaskbarWidgetEntry[]) => void, announcement?: string, focusKey = ""): void {
    const draft = barEntries().map((entry) => ({ ...entry }));
    change(draft);
    refocus = focusKey;
    if (options.setEntries(barMonitor, draft) && announcement) options.announce(announcement);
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
    edit((draft) => { const [moved] = draft.splice(from, 1); if (moved) draft.splice(to, 0, moved); }, `${name} movido para a posição ${to + 1} de ${barEntries().length}.`, focusKey);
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
        const name = widgetById(barEntries()[from]?.id ?? "")?.name ?? "Widget";
        moveEntry(from, target, name, `${barEntries()[from]?.id ?? ""}:grip`);
      }
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", finish);
    handle.addEventListener("pointercancel", finish);
    place(event.clientY);
  }

  /** Rótulo curto de um monitor nos botões e avisos. @param index Posição na lista. */
  const monitorName = (index: number): string => `Monitor ${index + 1}`;

  /** Nome da barra em exibição, para os textos ("Monitor 2"); vazio quando só há uma barra. */
  function barMonitorName(): string {
    if (monitors.length < 2) return "";
    const index = monitors.findIndex((monitor) => (barMonitor === "" ? monitor.primary : monitor.id === barMonitor));
    return index >= 0 ? monitorName(index) : "";
  }

  /** Lê os monitores ligados; se o escolhido foi desconectado, volta para a barra principal. */
  async function refreshMonitors(): Promise<void> {
    monitors = await options.monitors();
    if (barMonitor !== "" && monitors.length > 0 && !monitors.some((monitor) => monitor.id === barMonitor && !monitor.primary)) {
      selectBarMonitor("");
      return;
    }
    // Só os botões: redesenhar a lista fecharia um formulário aberto.
    renderBarMonitors();
  }

  /**
   * Troca o monitor cuja lista de widgets aparece.
   * @param monitor Nome do monitor no Windows; vazio (ou o do monitor principal) é a barra principal.
   */
  function selectBarMonitor(monitor: string): void {
    const next = monitors.some((item) => item.id === monitor && item.primary) ? "" : monitor;
    if (next !== barMonitor) {
      barMonitor = next;
      openConfig = "";
      statusText = "";
      options.onBarMonitor();
      if (optionsPreview && previewView === "bar") renderOptions();
      options.onPlaced?.();
    }
    renderList();
  }

  /** Um botão por monitor, com a quantidade de widgets da barra dele; some quando só há um monitor. */
  function renderBarMonitors(): void {
    monitorHost.hidden = monitors.length < 2;
    const focused = document.activeElement instanceof HTMLElement && monitorHost.contains(document.activeElement) ? document.activeElement.dataset.monitor : undefined;
    monitorHost.replaceChildren(...(monitorHost.hidden ? [] : monitors.map((monitor, index) => {
      const key = monitor.primary ? "" : monitor.id;
      const quantity = options.getEntries(key).filter((entry) => entry.enabled).length;
      const chip = make("button", "area-monitor-chip");
      chip.type = "button";
      chip.dataset.monitor = key;
      chip.setAttribute("aria-pressed", String(key === barMonitor));
      chip.append(
        make("strong", undefined, `${monitorName(index)}${monitor.primary ? " · principal" : ""}`),
        make("small", undefined, `${monitor.width} × ${monitor.height} · ${quantity} ${quantity === 1 ? "widget" : "widgets"}`),
      );
      chip.addEventListener("click", () => selectBarMonitor(key));
      return chip;
    })));
    if (focused !== undefined) for (const chip of monitorHost.querySelectorAll<HTMLElement>("[data-monitor]")) if (chip.dataset.monitor === focused) chip.focus();
    resetButton.textContent = barMonitor === "" ? "Restaurar padrão" : "Copiar do principal";
  }

  /** Redesenha a lista da barra e o medidor de largura. */
  function renderList(): void {
    renderBarMonitors();
    const entries = barEntries();
    const rows = entries.map((entry, index) => row(entry, index, entries.length));
    if (rows.length === 0) {
      const empty = make("li", "area-bar-empty", barMonitor === ""
        ? "Nenhum widget na barra. Use Adicionar para escolher na aba Widgets."
        : "Nenhum widget na barra deste monitor. Use Adicionar para escolher ou Copiar do principal.");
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
    if (barEntries().some((entry) => entry.id === id)) return "Na barra";
    if (barEntries().length >= MAX_TASKBAR_WIDGETS) return "Lista cheia";
    return "";
  }

  /** Painel de opções emprestado à aba Widgets: o mesmo elemento muda de lugar sem perder o que foi digitado. */
  const optionsBody = make("div", "area-options-body");
  /** Widget aberto nas opções e o que ainda vai ser adicionado. */
  let selectedId = "";
  let stagedSize = "";
  let stagedBarSize: BarSize | undefined;
  let stagedConfig: string | undefined;
  /** Resultado da última ação, mostrado até a pessoa trocar de widget ou de destino. */
  let statusText = "";
  /** Fontes de exemplo das prévias (criadas na primeira vez que as opções abrem). */
  let sampleFeeds: Feeds | undefined;
  let optionsPreview: PreviewHandle | undefined;
  /** O que a prévia mostra: o cartão da área de trabalho ou o widget dentro da barra de tarefas. */
  let previewView: PreviewView = "area";
  /** Estilo com que a prévia do cartão foi desenhada; se mudar no editor, ela é refeita. */
  let previewStyle: AreaCardStyle = "vidro";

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
    previewStyle = options.areaStyle();
    handle.update({ style: previewStyle, widgets: [entry] }, { cols: cell.w, rows: cell.h });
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

  /** Acompanha a faixa da aba Barra: mudou o estilo ou o formato lá, a prévia das opções muda junto. */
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
   * Desenha a prévia do destino aberto (área de trabalho ou barra).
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

  /** Quantas vezes o widget está no destino. @param id Id do catálogo. @param view Barra ou área de trabalho. */
  function countIn(id: string, view: PreviewView): number {
    return view === "bar" ? barEntries().filter((entry) => entry.id === id).length : options.areaCount(id);
  }

  /** Motivo pelo qual o widget não pode entrar no destino agora, ou vazio se pode. @param id Id do catálogo. @param view Destino. */
  function reasonFor(id: string, view: PreviewView): string {
    return view === "bar" ? blockedReason(id) : options.areaReason(id);
  }

  /**
   * Coloca o widget no destino.
   * @param id Id do catálogo.
   * @param view Barra ou área de trabalho.
   * @param size Tamanho em células ("LxA") para a área.
   * @param barSize Largura para a barra.
   * @param config Ajustes escolhidos, quando houver.
   * @returns Vazio se adicionou; caso contrário, o motivo curto.
   */
  async function place(id: string, view: PreviewView, size: string, barSize: BarSize | undefined, config: string | undefined): Promise<string> {
    const reason = reasonFor(id, view);
    if (reason !== "") return reason;
    if (view === "area") return options.addToArea(id, { size, ...(config ? { config } : {}) });
    if (!barSize) return "Só na área";
    const before = barEntries().length;
    edit((draft) => { draft.push({ id, size: barSize, enabled: true, ...(config ? { config } : {}) }); });
    return barEntries().length > before ? "" : "Limite de monitores atingido";
  }

  /**
   * Escolha do monitor que recebe o widget, com um botão por monitor.
   * @param view Barra ou área de trabalho.
   */
  function monitorChoice(view: PreviewView): HTMLElement {
    const block = make("div", "opt-block");
    block.append(make("span", "opt-label", "Monitor"));
    const row = make("div", "area-bar-sizes opt-seg");
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", view === "bar" ? "Monitor da barra de tarefas" : "Monitor da área de trabalho");
    monitors.forEach((monitor, index) => {
      const key = view === "bar" && monitor.primary ? "" : monitor.id;
      const chosen = view === "bar" ? barMonitor : options.areaMonitorId();
      const choice = make("button", "area-bar-size", monitorName(index));
      choice.type = "button";
      choice.dataset.monitor = monitor.id;
      choice.title = `${monitor.width} × ${monitor.height}${monitor.primary ? " · principal" : ""}`;
      choice.setAttribute("aria-pressed", String(key === chosen));
      choice.addEventListener("click", () => {
        if (view === "bar") {
          selectBarMonitor(key);
        } else {
          options.selectAreaMonitor(monitor.id);
          statusText = "";
          renderOptions();
          options.onPlaced?.();
        }
        optionsBody.querySelector<HTMLElement>(`[data-monitor="${CSS.escape(monitor.id)}"]`)?.focus();
      });
      row.append(choice);
    });
    block.append(row);
    return block;
  }

  /** Redesenha as opções do widget escolhido para o destino aberto. */
  function renderOptions(): void {
    const definition = widgetById(selectedId);
    optionsPreview?.dispose();
    optionsPreview = undefined;
    if (!definition) {
      optionsBody.replaceChildren();
      return;
    }
    const preview = make("div", "cat-prev opt-prev");
    preview.setAttribute("aria-hidden", "true");
    preview.dataset.view = previewView;
    optionsPreview = mountWidgetPreview(preview, definition.id, stagedSize, stagedBarSize, previewConfig(definition.id, stagedConfig), previewView === "bar" ? PREVIEW_BOX : CARD_PREVIEW_BOX, 1.6);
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
        optionsPreview = mountWidgetPreview(host, definition.id, stagedSize, stagedBarSize, previewConfig(definition.id, stagedConfig), previewView === "bar" ? PREVIEW_BOX : CARD_PREVIEW_BOX, 1.6);
      });
      configBlock.append(form);
      parts.push(configBlock);
    }

    const clickLines = widgetClickLines(definition.id).filter((line) => line.startsWith(previewView === "bar" ? "Na barra" : "Na área"));
    if (clickLines.length > 0) parts.push(make("p", "opt-hint", clickLines.join(" ")));
    if (definition.needs) parts.push(make("span", "need", `Precisa de: ${WIDGET_NEED_LABELS[definition.needs]}`));

    const view = previewView;
    const amount = countIn(definition.id, view);
    const reason = reasonFor(definition.id, view);
    const barName = barMonitorName();
    const destination = view === "bar" ? `Barra de tarefas${barName ? ` · ${barName}` : ""}` : `Área de trabalho · ${options.areaMonitor()}`;
    if (monitors.length > 1) parts.push(monitorChoice(view));
    const status = make("p", "opt-status", statusText || (amount > 0 ? `${destination}: já ${amount === 1 ? "está lá" : `tem ${amount}`}.` : reason ? `${destination}: ${reason.toLocaleLowerCase("pt-BR")}.` : destination));
    status.setAttribute("role", "status");
    const actions = make("div", "opt-actions");
    const add = make("button", "area-btn area-btn-primary opt-add", view === "bar" ? "Adicionar à barra" : "Adicionar à área de trabalho");
    add.type = "button";
    add.disabled = reason !== "";
    add.addEventListener("click", () => { void commitAdd(definition.id, definition.name); });
    const remove = make("button", "area-btn opt-remove", "Remover");
    remove.type = "button";
    remove.disabled = amount === 0;
    remove.addEventListener("click", () => commitRemove(definition.id, definition.name));
    actions.append(add, remove);
    parts.push(actions, status);
    optionsBody.replaceChildren(...parts);
  }

  /**
   * Coloca o widget no destino aberto, com o tamanho e os ajustes escolhidos, e mostra o resultado.
   * @param id Id do catálogo.
   * @param name Nome do widget.
   */
  async function commitAdd(id: string, name: string): Promise<void> {
    const view = previewView;
    const reason = await place(id, view, stagedSize, stagedBarSize, stagedConfig);
    const barName = barMonitorName();
    const where = view === "bar" ? `à barra${barName ? ` do ${barName}` : ""}` : "à área de trabalho";
    finishAction(id, reason === "" ? `${name} adicionado ${where}.` : `${name} não foi adicionado ${where}: ${reason.toLocaleLowerCase("pt-BR")}.`);
  }

  /**
   * Tira o widget do destino aberto.
   * @param id Id do catálogo.
   * @param name Nome do widget.
   */
  function commitRemove(id: string, name: string): void {
    if (previewView === "bar") edit((draft) => { for (let i = draft.length - 1; i >= 0; i -= 1) if (draft[i]?.id === id) draft.splice(i, 1); });
    else options.removeFromArea(id);
    const barName = barMonitorName();
    finishAction(id, `${name} removido da ${previewView === "bar" ? `barra${barName ? ` do ${barName}` : ""}` : "área de trabalho"}.`);
  }

  /** Mostra e anuncia o resultado de uma ação. @param id Widget da ação. @param message Texto do resultado. */
  function finishAction(id: string, message: string): void {
    options.announce(message);
    // A pessoa pode ter trocado de widget enquanto a área respondia.
    if (selectedId === id) {
      statusText = message;
      renderOptions();
    }
    options.onPlaced?.();
  }

  /**
   * Abre as opções de um widget no elemento recebido. Se o widget e o destino forem os mesmos, só recoloca o painel.
   * @param host Elemento da aba Widgets.
   * @param id Id do catálogo.
   * @param view Barra ou área de trabalho.
   */
  function mountOptions(host: HTMLElement, id: string, view: PreviewView): void {
    const definition = widgetById(id);
    if (!definition) return;
    const focused = optionsBody.contains(document.activeElement) ? document.activeElement : optionsFocus;
    if (optionsBody.parentElement !== host) host.replaceChildren(optionsBody);
    if (selectedId !== id) {
      selectedId = id;
      stagedSize = definition.areaSizes[0] ?? "";
      stagedBarSize = definition.barSizes[0];
      stagedConfig = defaultConfig(id);
      statusText = "";
    } else if (previewView === view && optionsPreview && (view === "bar" || previewStyle === options.areaStyle())) {
      if (focused instanceof HTMLElement && optionsBody.contains(focused)) focused.focus({ preventScroll: true });
      return;
    }
    if (previewView !== view) statusText = "";
    previewView = view;
    renderOptions();
  }

  /** Último campo usado nas opções, para devolver o foco quando a aba Widgets se redesenha. */
  let optionsFocus: Element | null = null;
  optionsBody.addEventListener("focusin", (event) => { optionsFocus = event.target instanceof Element ? event.target : null; });
  document.addEventListener("focusin", (event) => {
    if (event.target instanceof Node && !optionsBody.contains(event.target)) optionsFocus = null;
  });
  document.addEventListener("pointerdown", (event) => {
    if (event.target instanceof Node && !optionsBody.contains(event.target)) optionsFocus = null;
  });

  // Todo botão com `data-area-route` (sub-abas e atalhos dentro das seções) troca de seção.
  for (const trigger of document.querySelectorAll<HTMLElement>("[data-area-route]")) {
    trigger.addEventListener("click", () => {
      const route = trigger.dataset.areaRoute;
      if (route === "bar" || route === "area") openRoute(route);
    });
  }
  // Adicionar leva à aba Widgets, já filtrada pelo lugar de onde a pessoa veio.
  for (const trigger of document.querySelectorAll<HTMLElement>("[data-open-widgets]")) {
    trigger.addEventListener("click", () => options.openWidgets(trigger.dataset.openWidgets === "bar" ? "bar" : "area"));
  }
  resetButton.addEventListener("click", () => {
    // A barra principal volta à lista padrão; as outras podem começar com os mesmos widgets dela.
    const next = barMonitor === "" ? defaultTaskbarWidgets() : options.getEntries("").map((entry) => ({ ...entry }));
    if (options.setEntries(barMonitor, next)) options.announce(barMonitor === "" ? "Widgets da barra restaurados para o padrão." : "Widgets copiados da barra principal.");
  });
  openRoute("bar");

  return {
    sync() {
      if (keepForm) return;
      renderList();
    },
    openRoute,
    selectBarMonitor,
    barMonitor: () => barMonitor,
    mountOptions,
    releaseOptions() {
      optionsPreview?.dispose();
      optionsPreview = undefined;
      optionsBody.remove();
    },
    countIn,
    quickAdd(id, view) {
      const definition = widgetById(id);
      return definition ? place(id, view, definition.areaSizes[0] ?? "", definition.barSizes[0], defaultConfig(id)) : Promise.resolve("Indisponível");
    },
  };
}
