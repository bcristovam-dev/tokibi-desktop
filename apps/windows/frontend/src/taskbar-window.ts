import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { cursorPosition, getCurrentWindow } from "@tauri-apps/api/window";
import { createLiveFeeds } from "./desktop-widgets/bar-feeds";
import { mountBarWidgets } from "./desktop-widgets/bar-widgets";
import { migrateLegacyBarWidgets, parseTaskbarWidgets, type TaskbarWidgetEntry } from "./desktop-widgets/model";
import { mountBarMenu, type BarMenuAction } from "./taskbar-menu";
import { mountTaskbarNotch } from "./taskbar-notch";
import { mountTaskbarPet } from "./taskbar-pet";
import type { TaskbarNotchPreferences } from "./settings/notch-settings";
import "./styles.css";
import "./styles/taskbar-window.css";

/** Aparência e preferências enviadas pelo Core para a janela da barra. */
interface Settings {
  taskbarStyle: "dark" | "glass" | "natal";
  taskbarFormat: "enseada" | "obsidiana" | "prisma" | "mosaico";
  /** Tom dos blocos do Mosaico; ausente em versões antigas do Core. */
  taskbarTileTone?: "branco" | "claro" | "azulado" | "grafite";
  /** Barra de ponta a ponta, nos monitores que não são o principal; ausente em versões antigas do Core. */
  taskbarFill?: boolean;
  taskbarHeight: "comfortable" | "compact";
  /** Chaves antigas (Música/Foco/Relógio); só migram para a lista nova quando ela não existe. */
  widgets: { music: boolean; focus: boolean; clock: boolean };
  /** Lista de widgets da barra, na ordem de exibição; ausente em versões antigas do Core. */
  taskbarWidgets?: unknown;
  /** Succubus passeando em cima da barra (ligada por padrão). */
  taskbarPet?: boolean;
  notch?: TaskbarNotchPreferences;
}

/** Faixa e intervalos no eixo dos ícones, já convertidos para pixels CSS. */
interface Geometry {
  width: number;
  height: number;
  edge: "top" | "bottom" | "left" | "right";
  intervals: Array<[left: number, right: number]>;
  /** Retângulo de cada botão de aplicativo, usado pelo Mosaico (ausente em versões antigas do Core). */
  buttons?: Array<[left: number, right: number]>;
  /** Onde termina o botão de Widgets do Windows, quando ele ocupa o canto esquerdo (ausente em versões antigas do Core). */
  leftLimit?: number;
}

/**
 * Folgas, em pixels CSS, do furo no recorte em torno da ponta do cursor sobre um enfeite.
 * Só o ponto de clique fica livre; 2 px de cada lado bastam para o arredondamento do recorte em
 * pixels físicos (escalas como 125% ou 150%) não fechar o furo.
 */
const PASS_HOLE = { before: 2, right: 2, below: 2 };

/** Distância máxima, em pixels CSS, entre o relógio do Windows e o fim da barra de um monitor complementar. */
const TRAY_EDGE = 64;
/**
 * Folga, em pixels CSS, entre o botão do relógio do Windows e a borda do bloco escuro do Mosaico contínuo.
 * O botão já tem uns 6 px livres antes do texto; com mais 2, o texto fica com 8 px de cada lado.
 */
const TRAY_PADDING = 2;
/** Margem do bloco escuro até o fim da barra; é a mesma de cima e de baixo. */
const TRAY_MARGIN = 4;
/** Distância máxima entre o relógio e o fim da barra para o bloco encostar na margem. */
const TRAY_SNAP = 24;

/** Retângulo em pixels CSS da janela. */
type LayoutBox = { left: number; top: number; right: number; bottom: number };

/**
 * Tira de um retângulo o pedaço coberto por um furo, devolvendo até quatro retângulos que sobram.
 * @param box Retângulo visível original.
 * @param hole Área que deve ficar vazia para o clique atravessar.
 * @returns Retângulos restantes (o próprio `box` se não houver sobreposição).
 */
function carve(box: LayoutBox, hole: LayoutBox): LayoutBox[] {
  if (hole.right <= box.left || hole.left >= box.right || hole.bottom <= box.top || hole.top >= box.bottom) return [box];
  const pieces: LayoutBox[] = [];
  // Faixa acima e abaixo do furo, na largura inteira.
  if (hole.top > box.top) pieces.push({ ...box, bottom: hole.top });
  if (hole.bottom < box.bottom) pieces.push({ ...box, top: hole.bottom });
  // Faixas à esquerda e à direita, só na altura do furo.
  const top = Math.max(box.top, hole.top);
  const bottom = Math.min(box.bottom, hole.bottom);
  if (hole.left > box.left) pieces.push({ left: box.left, right: hole.left, top, bottom });
  if (hole.right < box.right) pieces.push({ left: hole.right, right: box.right, top, bottom });
  return pieces;
}

/**
 * Mantém só os retângulos que têm cara de botão de ícone e descarta os repetidos ou sobrepostos.
 * @param raw Retângulos medidos pelo Core, em pixels CSS ao longo da barra.
 * @param size Lado do bloco do Mosaico; botões de ícone têm largura próxima dele.
 * @returns Retângulos ordenados, um por botão.
 */
function iconButtons(raw: ReadonlyArray<[number, number]>, size: number): Array<[number, number]> {
  const kept: Array<[number, number]> = [];
  // Percorre da esquerda para a direita para comparar cada botão só com o anterior.
  for (const [left, right] of [...raw].sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
    const span = right - left;
    // Contêineres largos e rótulos não recebem bloco.
    if (span < size * 0.6 || span > size * 1.7) continue;
    const last = kept.at(-1);
    if (last && left < last[1] - span / 2) continue;
    kept.push([left, right]);
  }
  return kept;
}

/** Descrição da faixa de enfeites (o `::after` da moldura): tamanho e camadas de fundo já resolvidos pelo navegador. */
interface GarlandSpec {
  width: number;
  height: number;
  images: string[];
  sizes: string[];
  positions: string[];
  repeats: string[];
}

/** Máscaras prontas, por descrição da faixa: retângulos opacos relativos ao canto superior esquerdo dela. */
const garlandMasks = new Map<string, LayoutBox[]>();
/** Descrições cuja máscara ainda está sendo montada. */
const garlandPending = new Set<string>();
/** Imagens já carregadas (ou em carga), por endereço. */
const garlandImages = new Map<string, Promise<HTMLImageElement>>();

/** Carrega a imagem uma única vez. */
function loadGarlandImage(url: string): Promise<HTMLImageElement> {
  let pending = garlandImages.get(url);
  if (!pending) {
    pending = new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error(`Imagem de enfeite indisponível: ${url}`));
      image.src = url;
    });
    garlandImages.set(url, pending);
  }
  return pending;
}

/**
 * Reproduz num canvas as camadas de fundo da faixa de enfeites e transforma os pixels visíveis em retângulos.
 * Só o desenho fica no recorte da janela; o espaço vazio entre as luzes deixa o clique passar.
 * @param spec Camadas, tamanhos e posições lidos do estilo calculado.
 * @returns Retângulos opacos, em pixels CSS relativos ao canto da faixa.
 */
async function buildGarlandMask(spec: GarlandSpec): Promise<LayoutBox[]> {
  const width = Math.max(1, Math.round(spec.width));
  const height = Math.max(1, Math.round(spec.height));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return [{ left: 0, top: 0, right: width, bottom: height }];
  context.imageSmoothingEnabled = false;
  const images = await Promise.all(spec.images.map(loadGarlandImage));
  // A primeira camada do CSS fica por cima: desenha da última para a primeira.
  for (let index = images.length - 1; index >= 0; index -= 1) {
    const image = images[index];
    const [sizeX = "auto", sizeY = "auto"] = (spec.sizes[index] ?? "auto auto").split(/\s+/);
    let tileW = sizeX === "auto" ? 0 : parseFloat(sizeX);
    let tileH = sizeY === "auto" ? 0 : parseFloat(sizeY);
    if (!tileW && !tileH) { tileW = image.naturalWidth; tileH = image.naturalHeight; }
    else if (!tileW) tileW = image.naturalWidth * tileH / image.naturalHeight;
    else if (!tileH) tileH = image.naturalHeight * tileW / image.naturalWidth;
    const [posX = "0%", posY = "0%"] = (spec.positions[index] ?? "0% 0%").split(/\s+/);
    const startX = posX.endsWith("%") ? (width - tileW) * parseFloat(posX) / 100 : parseFloat(posX);
    const startY = posY.endsWith("%") ? (height - tileH) * parseFloat(posY) / 100 : parseFloat(posY);
    let [repeatX = "repeat", repeatY = repeatX] = (spec.repeats[index] ?? "repeat").split(/\s+/);
    if (repeatX === "repeat-x") { repeatX = "repeat"; repeatY = "no-repeat"; }
    else if (repeatX === "repeat-y") { repeatX = "no-repeat"; repeatY = "repeat"; }
    /** Posições e tamanho de cada cópia da imagem num eixo, conforme `repeat`, `round` ou `no-repeat`. */
    const axis = (start: number, tile: number, total: number, mode: string): Array<[number, number]> => {
      if (mode === "no-repeat") return [[start, tile]];
      if (mode === "round") {
        const count = Math.max(1, Math.round(total / tile));
        return Array.from({ length: count }, (_, k): [number, number] => [start + k * (total / count), total / count]);
      }
      const spots: Array<[number, number]> = [];
      for (let at = start - Math.ceil(start / tile) * tile; at < total; at += tile) spots.push([at, tile]);
      return spots;
    };
    for (const [x, w] of axis(startX, tileW, width, repeatX)) {
      for (const [y, h] of axis(startY, tileH, height, repeatY)) context.drawImage(image, x, y, w, h);
    }
  }
  const data = context.getImageData(0, 0, width, height).data;
  const cell = 2;
  const cols = Math.ceil(width / cell);
  const rows = Math.ceil(height / cell);
  const out: LayoutBox[] = [];
  /** Trechos abertos (mesmo início e fim de coluna) que continuam na linha seguinte, com a linha em que começaram. */
  let open = new Map<string, number>();
  for (let row = 0; row <= rows; row += 1) {
    const runs: Array<[number, number]> = [];
    if (row < rows) {
      let current: [number, number] | undefined;
      for (let col = 0; col < cols; col += 1) {
        let opaque = false;
        // Uma célula de 2×2 px conta como desenhada se qualquer pixel dela for visível.
        for (let y = row * cell; y < Math.min(height, row * cell + cell) && !opaque; y += 1) {
          for (let x = col * cell; x < Math.min(width, col * cell + cell); x += 1) {
            if ((data[(y * width + x) * 4 + 3] as number) > 32) { opaque = true; break; }
          }
        }
        if (!opaque) continue;
        // Vãos de até duas células não separam trechos, para não gerar centenas de retângulos.
        if (current && col - current[1] <= 2) current[1] = col + 1;
        else { current = [col, col + 1]; runs.push(current); }
      }
    }
    const keys = new Set(runs.map(([from, to]) => `${from}-${to}`));
    const next = new Map<string, number>();
    for (const [key, startRow] of open) {
      if (keys.has(key)) { next.set(key, startRow); continue; }
      const [from, to] = key.split("-").map(Number) as [number, number];
      out.push({ left: from * cell, right: Math.min(width, to * cell), top: startRow * cell, bottom: Math.min(height, row * cell) });
    }
    for (const key of keys) if (!next.has(key)) next.set(key, row);
    open = next;
  }
  return out;
}

/** Desenha o tema ao redor dos controles do Explorer e monta apenas os widgets do Tokibi. */
export async function startTaskbar(): Promise<void> {
  const template = document.querySelector<HTMLTemplateElement>("#taskbar-preview-template")!;
  const host = document.createElement("nav");
  host.className = "taskbar-live";
  host.setAttribute("aria-label", "Widgets da barra do Tokibi");
  host.dataset.edge = "bottom";
  const preview = document.createElement("div");
  preview.className = "taskbar-preview";
  const frames = document.createElement("div");
  frames.setAttribute("aria-hidden", "true");
  const splitHost = document.createElement("div");
  splitHost.className = "taskbar-live-split-host";
  splitHost.hidden = true;
  const tools = document.createElement("div");
  tools.className = "taskbar-live-tools";
  const actions = document.createElement("div");
  actions.className = "taskbar-live-actions";
  tools.append(template.content.querySelector(".taskbar-preview-widgets")!.cloneNode(true), actions);
  // Faixa à esquerda dos ícones: o que não cabe à direita continua aqui, encostado nos ícones e crescendo para a esquerda.
  const toolsLeft = document.createElement("div");
  toolsLeft.className = "taskbar-live-tools taskbar-live-tools-left";
  toolsLeft.hidden = true;
  const leftHost = template.content.querySelector(".taskbar-preview-widgets")!.cloneNode(true) as HTMLElement;
  toolsLeft.append(leftHost);
  // Cobre a faixa inteira enquanto um widget é arrastado, para o ponteiro não escapar para o Explorer.
  const dragLayer = document.createElement("div");
  dragLayer.className = "taskbar-live-drag-layer";
  dragLayer.setAttribute("aria-hidden", "true");
  dragLayer.hidden = true;
  // Blocos do Mosaico: um por ícone do Explorer, desenhados atrás dos botões.
  const tiles = document.createElement("div");
  tiles.className = "taskbar-live-tiles";
  tiles.setAttribute("aria-hidden", "true");
  // Só leva os enfeites de Natal da faixa à esquerda dos ícones: a caixa dela tem `overflow: hidden` e cortaria as luzes.
  const leftGarland = document.createElement("span");
  leftGarland.className = "taskbar-native-chrome taskbar-live-lane-garland";
  leftGarland.hidden = true;
  preview.append(frames, leftGarland, tiles, splitHost, toolsLeft, tools, dragLayer);
  host.append(preview);
  document.querySelector("#app")!.replaceChildren(host);

  const feedback = document.createElement("output");
  feedback.className = "taskbar-live-feedback";
  feedback.setAttribute("role", "status");
  feedback.hidden = true;
  tools.append(feedback);
  let feedbackTimeout = 0;

  /** Mostra um aviso curto sobre os widgets e o esconde sozinho. */
  function showFeedback(message: string): void {
    feedback.textContent = message;
    feedback.hidden = false;
    window.clearTimeout(feedbackTimeout);
    feedbackTimeout = window.setTimeout(() => { feedback.hidden = true; }, 4000);
  }

  /** Aciona uma operação nomeada do Core. `action` identifica um botão do Tokibi ou um item do menu. */
  function runShortcut(action: "widgets" | "close" | BarMenuAction): void {
    void invoke("taskbar_action", { action }).catch((error: unknown) => {
      showFeedback(typeof error === "string" ? error : "Não foi possível abrir o atalho.");
    });
  }

  // Um widget arrastado na barra: a ordem nova vale na hora aqui e o Core a leva à janela principal, que a grava.
  let dragging = false;
  function commitReorder(next: TaskbarWidgetEntry[]): void {
    if (!settings) return;
    settings = { ...settings, taskbarWidgets: next };
    render();
    void invoke("taskbar_widgets_move", { widgets: next.map(({ id, side }) => ({ id, side: side ?? null })) }).catch((error: unknown) => {
      showFeedback(typeof error === "string" ? error : "Não foi possível guardar a nova ordem dos widgets.");
    });
  }

  /**
   * Abre as opções de um widget ao lado dele.
   * @param id Widget.
   * @param anchor Lugar dele na janela.
   */
  function configureWidget(id: string, { left, top, right, bottom }: DOMRect): void {
    void invoke("taskbar_options_request", { id, anchor: { left, top, right, bottom }, edge: host.dataset.edge ?? "bottom" }).catch((error: unknown) => {
      showFeedback(typeof error === "string" ? error : "Não foi possível abrir as opções do widget.");
    });
  }
  /** Carrega o painel de opções sem mostrá-lo, para o clique abri-lo na hora. */
  const prepareOptions = (): void => void invoke("desktop_options_prepare").catch(() => undefined);

  // Os widgets da lista do usuário (relógio, clima, mídia, sistema…) são desenhados por `bar-widgets.ts`.
  const widgetsHost = tools.querySelector<HTMLElement>(".taskbar-preview-widgets")!;
  const barWidgets = mountBarWidgets(widgetsHost, {
    feeds: createLiveFeeds(),
    interactive: true,
    flyoutHost: host,
    onLayout: () => queueLayout(),
    onReorder: commitReorder,
    onConfigure: configureWidget,
    onPrepare: prepareOptions,
    onNotice: showFeedback,
    onDragState(active) {
      dragging = active;
      dragLayer.hidden = !active;
      render();
      queueLayout();
    },
  });

  // No espaço livre da barra, o botão direito abre o menu do Windows; em um widget, o menu começa pelos itens dele.
  // Ícones e relógio continuam com o menu do Explorer.
  const menu = mountBarMenu(host, runShortcut, () => queueLayout());
  document.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    const target = event.target as Element | null;
    // Dentro de um painel aberto, só o menu do navegador é suprimido.
    if (target?.closest(".taskbar-bar-flyout, .taskbar-live-menu")) return;
    const entries = barWidgets.menuOf(target?.closest<HTMLElement>("[data-bar-widget]")?.dataset.barWidget ?? "");
    if (entries.length > 0) prepareOptions();
    barWidgets.closeFlyout();
    menu.open(event.clientX, event.clientY, entries);
  });

  // Esses controles pertencem somente aos widgets; os atalhos do Windows permanecem no Explorer.
  for (const [symbol, label, action] of [
    ["+", "Configurar widgets", "widgets"],
    ["×", "Restaurar barra do Windows", "close"],
  ] as const) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "taskbar-live-system-action";
    button.dataset.taskbarShortcut = action;
    button.textContent = symbol;
    button.setAttribute("aria-label", label);
    button.title = label;
    button.addEventListener("click", () => runShortcut(action));
    actions.append(button);
  }

  let frame = 0;
  let revealing = false;
  let applying = false;
  let polling = false;
  let geometryPending = false;
  let previousLayout = "";
  // Ponto (em pixels CSS) em que o cursor está sobre um enfeite ou a Succubus: o recorte ganha um furo pequeno sob ele.
  let passPoint: { x: number; y: number } | undefined;
  let previousScale = 0;
  let geometry: Geometry | undefined;
  let settings: Settings | undefined;
  let attachedDock: HTMLElement | undefined;
  // A Succubus só anda na barra principal; as barras dos outros monitores ficam sem ela.
  const primaryBar = getCurrentWindow().label === "tokibi-taskbar";
  const pet = mountTaskbarPet(host, queueLayout);
  const notch = mountTaskbarNotch(host, tools, splitHost, queueLayout);

  /** Desenha o formato escolhido e encaixa os widgets nos vãos livres do Explorer. */
  function render(): void {
    if (!settings || !geometry) return;
    const { height, intervals, width } = geometry;
    const vertical = geometry.edge === "left" || geometry.edge === "right";
    host.dataset.edge = geometry.edge;
    host.dataset.style = settings.taskbarStyle;
    host.dataset.format = settings.taskbarFormat;
    host.toggleAttribute("data-fill", settings.taskbarFill === true);
    host.dataset.tileTone = settings.taskbarTileTone ?? "azulado";
    host.dataset.height = settings.taskbarHeight;
    host.style.setProperty("--native-height", `${height}px`);
    // Ela só passeia no trecho dos ícones do Explorer (do primeiro ao último grupo, sem a bandeja do sistema).
    const iconSpan: [number, number] = intervals.length > 1 ? [intervals[0][0], intervals[intervals.length - 2][1]] : [0, width];
    pet.sync(primaryBar && settings.taskbarPet !== false, width, geometry.edge === "bottom", iconSpan);
    const notchEnabled = settings.notch?.bottomEnabled !== false;
    // A Obsidiana cobre toda a faixa, e nos outros monitores qualquer formato também; o Mosaico tem molduras flutuantes como a Enseada.
    const continuous = settings.taskbarFormat === "obsidiana" || settings.taskbarFill === true;
    // Enseada e Mosaico unem ícones e widgets numa única moldura arredondada.
    const floating = !continuous && (settings.taskbarFormat === "enseada" || settings.taskbarFormat === "mosaico");
    const splitRequested = !vertical && (floating || continuous)
      && notchEnabled && (settings.notch?.bottomPosition ?? "side") !== "side";
    // A barra principal sempre termina na bandeja. Nas dos outros monitores, o relógio do Windows pode estar desligado:
    // só conta como bandeja um grupo separado dos ícones e encostado no fim da barra.
    const lastGroup = intervals.at(-1);
    const trayGroup = lastGroup && (primaryBar || (intervals.length > 1 && width - lastGroup[1] <= TRAY_EDGE)) ? lastGroup : undefined;
    const appGroups = trayGroup ? intervals.slice(0, -1) : intervals;
    let splitRange: [number, number] | undefined;
    if (splitRequested && appGroups.length >= 2) {
      // Seleciona o primeiro vão interno aberto entre os dois blocos de ícones da barra.
      for (let index = 0; index < appGroups.length - 1; index += 1) {
        const leftEdge = appGroups[index][1];
        const rightEdge = appGroups[index + 1][0];
        if (rightEdge - leftEdge >= 176) {
          splitRange = [leftEdge, rightEdge];
          break;
        }
      }
    }
    const unifiedDock = splitRange && appGroups.length >= 2
      ? [appGroups[0][0], appGroups[appGroups.length - 1][1]] as [number, number]
      : undefined;
    const effectiveIntervals = floating && unifiedDock && trayGroup
      ? [unifiedDock, trayGroup]
      : intervals;
    const iconGroups = trayGroup ? effectiveIntervals.slice(0, -1) : effectiveIntervals;
    const mainGroup = iconGroups.reduce<[number, number] | undefined>((largest, interval) =>
      !largest || interval[1] - interval[0] > largest[1] - largest[0] ? interval : largest, undefined);
    let previousRight = 0;
    let gap = [0, 0];
    let followingGap: number[] | undefined;
    // Os atalhos ficam à direita do último ícone da barra; com a cápsula no centro (Obsidiana), o último grupo é o que a segue.
    const anchorEnd = splitRange ? appGroups.at(-1)?.[1] : mainGroup?.[1];
    const preferredGapWidth = vertical ? 128 : splitRange ? 72 : notchEnabled ? 176 : 242;
    // Prefere o vão à direita dos aplicativos quando os widgets cabem; os intervalos nativos ficam livres.
    for (const [left, right] of [...effectiveIntervals, [width, width]]) {
      // O vão central onde a cápsula do Notch fica (Obsidiana) não serve aos atalhos: o + e o × cairiam em cima dela.
      const usedByNotch = splitRange !== undefined && previousRight === splitRange[0] && left === splitRange[1];
      if (!usedByNotch && left - previousRight >= gap[1] - gap[0]) gap = [previousRight, left];
      if (!usedByNotch && previousRight === anchorEnd && left - previousRight >= preferredGapWidth) followingGap = [previousRight, left];
      previousRight = right;
    }
    gap = followingGap ?? gap;

    const trayEnd = trayGroup?.[1];
    // A barra contínua ocupa toda a faixa; Enseada une ícones e widget numa única moldura.
    const { taskbarStyle, taskbarFormat } = settings;
    // No Mosaico contínuo, a bandeja do Windows ganha a própria moldura escura por cima da faixa clara.
    // O texto é do Windows e não se move: o bloco cresce em volta dele e, perto do fim da barra, encosta na margem.
    const darkTray = continuous && taskbarFormat === "mosaico" && !vertical && trayGroup
      ? [[trayGroup[0] - TRAY_PADDING, width - trayGroup[1] <= TRAY_SNAP ? width - TRAY_MARGIN : trayGroup[1] + TRAY_MARGIN]]
      : [];
    const groups = continuous ? [[0, width], ...darkTray] : effectiveIntervals;
    attachedDock = undefined;
    // Reutiliza cada moldura para preservar sua pintura quando o Explorer ajusta a posição dos ícones.
    for (const [index, [start, end]] of groups.entries()) {
      let block = frames.children[index] as HTMLElement | undefined;
      if (!block) {
        block = document.createElement("span");
        block.className = "taskbar-native-chrome";
        frames.append(block);
      }
      const isTrayBlock = continuous && index === 1;
      if (!vertical && taskbarStyle === "natal" && (continuous ? index === 0 : start === mainGroup?.[0])) {
        block.dataset.garland = "dock";
      } else if (!vertical && !continuous && taskbarStyle === "natal" && end === trayEnd) {
        block.dataset.garland = "tray";
      } else {
        delete block.dataset.garland;
      }
      // No Mosaico a última moldura (bandeja do Windows) é escura.
      block.toggleAttribute("data-tray", taskbarFormat === "mosaico" && !vertical && effectiveIntervals.length > 1
        && (continuous ? isTrayBlock : end === trayEnd));
      // As outras molduras passam 4 px dos ícones; o bloco do relógio já vem com a medida final.
      const overhang = isTrayBlock ? 0 : 4;
      const left = Math.max(0, start - overhang);
      block.style.left = vertical ? "" : `${left}px`;
      block.style.top = vertical ? `${left}px` : "";
      block.style.setProperty("--chrome-width", `${Math.min(width, end + overhang) - left}px`);
      if (!vertical && floating && followingGap && start === mainGroup?.[0]) {
        attachedDock = block;
      } else {
        block.style.removeProperty("--dock-extension");
      }
    }
    // Remove somente as molduras cujos grupos deixaram de existir.
    while (frames.children.length > groups.length) frames.lastElementChild?.remove();

    // Mosaico: lado do bloco e um bloco centrado em cada botão de aplicativo medido pelo Core.
    const tileSize = Math.max(16, Math.min(38, height - 12));
    host.style.setProperty("--tile-size", `${tileSize}px`);
    // Nos outros monitores, o relógio do Windows também chega na lista de botões e não recebe bloco.
    const appButtons = (geometry.buttons ?? []).filter(([start]) => !trayGroup || start < trayGroup[0]);
    const buttons = settings.taskbarFormat === "mosaico" ? iconButtons(appButtons, tileSize) : [];
    while (tiles.children.length > buttons.length) tiles.lastElementChild?.remove();
    for (const [index, [start, end]] of buttons.entries()) {
      let tile = tiles.children[index] as HTMLElement | undefined;
      if (!tile) {
        tile = document.createElement("span");
        tile.className = "taskbar-live-tile";
        tiles.append(tile);
      }
      const offset = start + (end - start - tileSize) / 2;
      tile.style.left = vertical ? "" : `${offset}px`;
      tile.style.top = vertical ? `${offset}px` : "";
    }

    const dockSide = Boolean(attachedDock) || (Boolean(followingGap) && gap[0] === anchorEnd);
    const gapWidth = Math.max(0, gap[1] - gap[0] - (dockSide && !attachedDock ? 20 : 16));
    tools.hidden = gapWidth < (vertical ? 42 : 28);
    tools.toggleAttribute("data-actions-compact", vertical && gapWidth < 74);
    tools.toggleAttribute("data-joined", Boolean(attachedDock));
    tools.style.maxWidth = vertical ? "" : `${gapWidth}px`;
    tools.style.maxHeight = vertical ? `${gapWidth}px` : "";
    tools.style.left = vertical ? "" : attachedDock ? `${gap[0] + 4}px` : dockSide ? `${gap[0] + 10}px` : "";
    tools.style.right = vertical || dockSide ? "" : `${width - gap[1] + 8}px`;
    tools.style.top = vertical ? `${gap[0] + 8}px` : "";
    notch.sync(settings.notch, gapWidth, width, splitRange);
    // Os widgets ocupam o que sobra ao lado da cápsula do Notch (se ela estiver nesta moldura) e dos botões + e ×.
    const notchSlot = tools.querySelector<HTMLElement>(":scope > .taskbar-live-notch-slot:not([hidden])");
    const reserved = (notchSlot ? (vertical ? notchSlot.offsetHeight : notchSlot.offsetWidth) + 4 : 0)
      + actions.childElementCount * (vertical ? 28 : 26) + 22;
    const entries = parseTaskbarWidgets(settings.taskbarWidgets) ?? migrateLegacyBarWidgets(settings.widgets);
    // Faixa da esquerda: o vão livre antes do primeiro ícone (depois do botão de Widgets do Windows, se houver).
    // Só existe quando os widgets já estão à direita dos ícones; senão eles mesmos ocupam o vão da esquerda.
    const firstIcons = iconGroups[0];
    const leftRoom = !vertical && dockSide && firstIcons
      ? Math.max(0, firstIcons[0] - Math.max(0, geometry.leftLimit ?? 0) - 20)
      : 0;
    const laneUsable = firstIcons !== undefined && leftRoom >= 60;
    barWidgets.update(
      entries,
      Math.max(0, gapWidth - reserved),
      vertical,
      laneUsable ? { host: leftHost, room: leftRoom - 14, split: firstIcons[0] } : undefined,
    );
    toolsLeft.hidden = !laneUsable || (leftHost.hidden && !dragging);
    toolsLeft.toggleAttribute("data-drop", laneUsable && dragging);
    if (laneUsable) {
      toolsLeft.style.right = `${width - (firstIcons[0] - 10)}px`;
      toolsLeft.style.maxWidth = `${leftRoom}px`;
    }
    queueLayout();
  }

  /** Põe a faixa de luzes sobre a caixa dos widgets à esquerda dos ícones (só no Natal, e só onde ela tem moldura própria). */
  function syncLeftGarland(): void {
    const wanted = Boolean(settings) && !toolsLeft.hidden && settings?.taskbarStyle === "natal"
      && settings.taskbarFormat !== "obsidiana" && settings.taskbarFill !== true;
    const box = wanted ? toolsLeft.getBoundingClientRect() : undefined;
    if (!box || !(box.width > 0)) {
      leftGarland.hidden = true;
      delete leftGarland.dataset.garland;
      return;
    }
    leftGarland.hidden = false;
    leftGarland.dataset.garland = "lane";
    leftGarland.style.left = `${box.left}px`;
    leftGarland.style.setProperty("--chrome-width", `${box.width}px`);
  }

  /**
   * Retângulos, na janela, dos pixels realmente desenhados nas faixas de enfeites acima das molduras.
   * Enquanto a máscara de uma faixa é montada, vale a faixa inteira.
   */
  function garlandRects(): LayoutBox[] {
    const out: LayoutBox[] = [];
    syncLeftGarland();
    for (const node of [...frames.children, leftGarland]) {
      if (!(node instanceof HTMLElement) || !node.dataset.garland) continue;
      const after = getComputedStyle(node, "::after");
      const width = parseFloat(after.width);
      const height = parseFloat(after.height);
      if (after.content === "none" || !(width > 0) || !(height > 0)) continue;
      const chrome = node.getBoundingClientRect();
      const own = getComputedStyle(node);
      // A faixa nasce 1 px abaixo da borda de cima da moldura (bottom: calc(100% - 1px)) e sobe `height`.
      const originX = chrome.left + (parseFloat(own.borderLeftWidth) || 0) + (parseFloat(after.left) || 0);
      const bottom = chrome.top + (parseFloat(own.borderTopWidth) || 0) + 1;
      const top = bottom - height;
      const spec: GarlandSpec = {
        width,
        height,
        images: [...after.backgroundImage.matchAll(/url\(["']?([^"')]+)["']?\)/g)].map((match) => match[1] as string),
        sizes: after.backgroundSize.split(",").map((part) => part.trim()),
        positions: after.backgroundPosition.split(",").map((part) => part.trim()),
        repeats: after.backgroundRepeat.split(",").map((part) => part.trim()),
      };
      const key = JSON.stringify(spec);
      const mask = garlandMasks.get(key);
      if (!mask) {
        if (!garlandPending.has(key) && spec.images.length > 0) {
          garlandPending.add(key);
          void buildGarlandMask(spec)
            // Sem máscara (imagem indisponível ou canvas bloqueado), cai para a faixa inteira.
            .catch(() => [{ left: 0, top: 0, right: width, bottom: height }])
            .then((built) => {
              garlandMasks.set(key, built);
              garlandPending.delete(key);
              previousLayout = "";
              queueLayout();
            });
        }
        out.push({ left: originX, right: originX + width, top, bottom });
        continue;
      }
      for (const box of mask) out.push({ left: originX + box.left, right: originX + box.right, top: top + box.top, bottom: top + box.bottom });
    }
    return out;
  }

  /** Envia ao Core o contorno visível do Tokibi para manter a interação fora dos vãos vazios. */
  function queueLayout(): void {
    if (frame || applying || !geometry || !settings) return;
    /** Mede a região e só pede outra aplicação se o conteúdo tiver mudado. */
    function applyLayout(): void {
      frame = 0;
      if (!geometry) return;
      if (attachedDock) {
        // A moldura única acompanha a largura real dos widgets e inclui os enfeites no recorte.
        const width = tools.getBoundingClientRect().width;
        attachedDock.style.setProperty("--dock-extension", `${width}px`);
      }
      // A faixa inteira responde ao mouse, como a barra do Windows; sem isso, o clique nos vãos entre as molduras
      // cairia na área de trabalho. Os ícones ficam por cima e continuam com o Explorer.
      const visible: Element[] = [preview, ...frames.children];
      if (!splitHost.hidden) visible.push(splitHost);
      if (!tools.hidden) visible.push(tools);
      if (!toolsLeft.hidden) visible.push(toolsLeft);
      if (!dragLayer.hidden) visible.push(dragLayer);
      if (!notch.frame.hidden) visible.push(notch.frame);
      // O painel suspenso de um widget (mídia, clima, sistema) também recebe cliques.
      if (barWidgets.flyout && !barWidgets.flyout.hidden) visible.push(barWidgets.flyout);
      if (!menu.node.hidden) visible.push(menu.node);
      const rects: LayoutBox[] = [];
      // Furo mínimo na ponta do ponteiro: o clique sob o cursor atravessa o enfeite sem que dê para perceber a falha.
      const hole: LayoutBox = passPoint
        ? { left: passPoint.x - PASS_HOLE.before, right: passPoint.x + PASS_HOLE.right, top: passPoint.y - PASS_HOLE.before, bottom: passPoint.y + PASS_HOLE.below }
        : { left: 0, right: 0, top: 0, bottom: 0 };
      for (const node of visible) {
        const { left, top, right, bottom } = node.getBoundingClientRect();
        if (right > left && bottom > top) rects.push({ left, top, right, bottom });
      }
      // As luzes, a árvore e o Papai Noel entram pelo desenho (sem o fundo); sob o cursor fica um furo mínimo.
      for (const box of garlandRects()) rects.push(...carve(box, hole));
      // Só o que a Succubus desenha agora (o corpo e cada efeito) fica visível; sob o cursor há um furo.
      for (const petRect of pet.rects()) {
        if (petRect.right <= petRect.left || petRect.bottom <= petRect.top) continue;
        rects.push(...carve(petRect, hole));
      }
      const scale = window.devicePixelRatio;
      const layout = JSON.stringify([scale, geometry.edge, rects]);
      if (!rects.length || layout === previousLayout) return;
      previousLayout = layout;
      previousScale = scale;
      applying = true;
      void invoke<boolean>("taskbar_layout", { rects, edge: geometry.edge }).then((accepted) => {
        if (!accepted && previousLayout === layout) previousLayout = "";
      }).catch(fail).finally(() => {
        applying = false;
        queueLayout();
      });
    }
    if (revealing) {
      // Uma WebView recolhida pode suspender requestAnimationFrame até ficar visível.
      revealing = false;
      applyLayout();
    } else {
      frame = window.requestAnimationFrame(applyLayout);
    }
  }

  /** Abandona o visual se `error` impedir a preservação dos controles do Explorer. */
  function fail(error: unknown): void {
    console.error(error);
    void invoke("taskbar_action", { action: "failed", detail: String(error) }).catch(console.error);
  }

  /** Atualiza a decoração ao receber uma geometria nova e agrupa avisos durante a leitura. */
  async function refreshGeometry(): Promise<void> {
    geometryPending = true;
    if (polling) return;
    polling = true;
    try {
      // Reconsulta apenas se uma nova atualização chegou enquanto a leitura estava em andamento.
      while (geometryPending) {
        geometryPending = false;
        const measured = await invoke<Geometry | null>("taskbar_geometry");
        if (measured === null) {
          window.cancelAnimationFrame(frame);
          frame = 0;
          geometry = undefined;
          previousLayout = "";
          continue;
        }
        if (JSON.stringify(measured) !== JSON.stringify(geometry)) {
          revealing = !geometry;
          geometry = measured;
          render();
        }
      }
      // A escala física pode mudar mesmo que a geometria CSS permaneça igual.
      if (window.devicePixelRatio !== previousScale) queueLayout();
    } finally {
      polling = false;
    }
  }

  const resize = new ResizeObserver(queueLayout);
  resize.observe(host);
  resize.observe(tools);
  resize.observe(toolsLeft);
  const target = { kind: "WebviewWindow", label: getCurrentWindow().label } as const;
  // Cada superfície escuta apenas suas preferências e avisos de geometria.
  await listen<Settings>("taskbar-settings", ({ payload }) => {
    if (JSON.stringify(payload) === JSON.stringify(settings)) return;
    settings = payload;
    render();
  }, { target });
  const initialSettings = await invoke<Settings>("taskbar_settings");
  settings ??= initialSettings;
  // O Explorer recebe o mouse nos ícones; esta leitura periódica do cursor cuida do destaque do bloco (Mosaico)
  // e abre um furo no recorte sob o cursor quando ele está sobre os enfeites ou a Succubus, acima da barra.
  const appWindow = getCurrentWindow();
  let windowOrigin: { x: number; y: number; scale: number; readAt: number } | undefined;
  let pointerBusy = false;
  /** Retângulo em pixels CSS da janela. */
  type PointerBox = { left: number; top: number; right: number; bottom: number };
  /** Diz se o ponto está dentro do retângulo. */
  const inside = (box: PointerBox, x: number, y: number): boolean => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
  window.setInterval(() => {
    if (pointerBusy) return;
    const hoverTiles = settings?.taskbarFormat === "mosaico" && tiles.childElementCount > 0;
    const garlandBoxes = garlandRects();
    const petBoxes = pet.rects();
    const hasDecor = garlandBoxes.length > 0 || petBoxes.length > 0;
    if (!hoverTiles && !hasDecor) {
      for (const tile of tiles.querySelectorAll("[data-hover]")) tile.removeAttribute("data-hover");
      if (passPoint) {
        passPoint = undefined;
        queueLayout();
      }
      return;
    }
    pointerBusy = true;
    void (async () => {
      // A posição e a escala da janela mudam raramente; relê a cada 2 s.
      if (!windowOrigin || Date.now() - windowOrigin.readAt > 2000) {
        const [position, scale] = await Promise.all([appWindow.outerPosition(), appWindow.scaleFactor()]);
        windowOrigin = { x: position.x, y: position.y, scale, readAt: Date.now() };
      }
      const cursor = await cursorPosition();
      const x = (cursor.x - windowOrigin.x) / windowOrigin.scale;
      const y = (cursor.y - windowOrigin.y) / windowOrigin.scale;
      for (const tile of tiles.children) {
        tile.toggleAttribute("data-hover", hoverTiles && inside(tile.getBoundingClientRect(), x, y));
      }
      // Enfeites: o desenho das luzes e a Succubus são só imagem; o fundo vazio já não entra no recorte.
      const decor: PointerBox[] = [...petBoxes, ...garlandBoxes];
      // Widgets, cápsula do Notch e painel aberto continuam clicáveis, mesmo sob um enfeite.
      const interactive = [tools, toolsLeft, splitHost, notch.frame]
        .filter((node) => !node.hidden)
        .map((node) => node.getBoundingClientRect());
      // Começa o furo 3 px antes de a ponta do cursor tocar o desenho.
      const over = decor.some((box) => inside({ left: box.left - 3, right: box.right + 3, top: box.top - 3, bottom: box.bottom + 3 }, x, y)) && !interactive.some((box) => inside(box, x, y));
      // Arredonda o ponto ao pixel CSS inteiro; a leitura do cursor já limita os pedidos de recorte a 25 por segundo.
      const next = over ? { x: Math.round(x), y: Math.round(y) } : undefined;
      if (next?.x !== passPoint?.x || next?.y !== passPoint?.y) {
        passPoint = next;
        queueLayout();
      }
    })().catch(() => undefined).finally(() => { pointerBusy = false; });
  }, 40);
  await listen("taskbar-geometry-changed", () => { void refreshGeometry().catch(fail); }, { target });
  await refreshGeometry();
  window.setInterval(() => { void refreshGeometry().catch(fail); }, 1500);
}
