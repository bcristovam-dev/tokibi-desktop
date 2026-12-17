import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { mountTaskbarNotch } from "./taskbar-notch";
import { mountTaskbarPet } from "./taskbar-pet";
import type { TaskbarNotchPreferences } from "./settings/notch-settings";
import "./styles.css";
import "./styles/taskbar-window.css";

/** Aparência e preferências enviadas pelo Core para a janela da barra. */
interface Settings {
  taskbarStyle: "dark" | "glass" | "natal";
  taskbarFormat: "enseada" | "obsidiana" | "prisma";
  taskbarHeight: "comfortable" | "compact";
  widgets: { music: boolean; focus: boolean; clock: boolean };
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
  preview.append(frames, splitHost, tools);
  host.append(preview);
  document.querySelector("#app")!.replaceChildren(host);

  const feedback = document.createElement("output");
  feedback.className = "taskbar-live-feedback";
  feedback.setAttribute("role", "status");
  feedback.hidden = true;
  tools.append(feedback);
  let feedbackTimeout = 0;

  /** Aciona uma operação nomeada do Core. `action` identifica um botão do Tokibi. */
  function runShortcut(action: "music" | "widgets" | "close"): void {
    void invoke("taskbar_action", { action }).catch((error: unknown) => {
      feedback.textContent = typeof error === "string" ? error : "Não foi possível abrir o atalho.";
      feedback.hidden = false;
      window.clearTimeout(feedbackTimeout);
      feedbackTimeout = window.setTimeout(() => { feedback.hidden = true; }, 4000);
    });
  }

  /** Converte `sample` da prévia em botão acessível com o nome fornecido por `label`. */
  function activateWidget(sample: HTMLElement, label: string): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = sample.className;
    button.dataset.previewWidget = sample.dataset.previewWidget;
    button.setAttribute("aria-label", label);
    button.title = label;
    button.append(...sample.childNodes);
    sample.replaceWith(button);
    return button;
  }
  const music = activateWidget(tools.querySelector('[data-preview-widget="music"]')!, "Abrir pasta Música");
  music.querySelector("strong")!.textContent = "Música";
  music.addEventListener("click", () => runShortcut("music"));
  const focus = activateWidget(tools.querySelector('[data-preview-widget="focus"]')!, "Iniciar foco");
  const countdown = focus.querySelector("strong")!;
  const widgetClock = tools.querySelector<HTMLElement>('[data-preview-widget="clock"] strong')!;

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

  const duration = 25 * 60 * 1000;
  let remaining = duration;
  let deadline = 0;
  let lastClockText = "";
  let lastCountdownText = "";
  let lastFocusLabel = "";
  let idleTickParity = false;
  const timeFormat = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });

  /** Atualiza o relógio opcional e a contagem do temporizador evitando escritas redundantes no DOM. */
  function updateTime(): void {
    const now = new Date();
    const clockText = timeFormat.format(now);
    if (clockText !== lastClockText) {
      lastClockText = clockText;
      widgetClock.textContent = clockText;
    }
    if (deadline) {
      remaining = Math.max(0, deadline - now.getTime());
      if (remaining === 0) deadline = 0;
    }
    const seconds = Math.ceil(remaining / 1000);
    const countdownText = `${Math.floor(seconds / 60).toString().padStart(2, "0")}:${(seconds % 60).toString().padStart(2, "0")}`;
    if (countdownText !== lastCountdownText) {
      lastCountdownText = countdownText;
      countdown.textContent = countdownText;
    }
    const label = deadline ? "Pausar foco" : remaining === 0 ? "Reiniciar foco" : "Iniciar foco";
    if (label !== lastFocusLabel) {
      lastFocusLabel = label;
      focus.title = label;
      focus.setAttribute("aria-label", label);
    }
  }
  focus.addEventListener("click", () => {
    if (deadline) {
      remaining = Math.max(0, deadline - Date.now());
      deadline = 0;
    } else {
      if (remaining === 0) remaining = duration;
      deadline = Date.now() + remaining;
    }
    updateTime();
  });
  updateTime();
  // Com o foco parado o relógio só muda a cada minuto; reduz a cadência para 1 s fora de contagem ativa.
  window.setInterval(() => {
    if (deadline === 0) {
      idleTickParity = !idleTickParity;
      if (idleTickParity) return;
    }
    updateTime();
  }, 500);

  let frame = 0;
  let revealing = false;
  let applying = false;
  let polling = false;
  let geometryPending = false;
  let previousLayout = "";
  let previousScale = 0;
  let geometry: Geometry | undefined;
  let settings: Settings | undefined;
  let attachedDock: HTMLElement | undefined;
  // A Succubus só anda na barra principal; as barras dos outros monitores ficam sem ela.
  const petAllowed = getCurrentWindow().label === "tokibi-taskbar";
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
    host.dataset.height = settings.taskbarHeight;
    host.style.setProperty("--native-height", `${height}px`);
    // Ela só passeia no trecho dos ícones do Explorer (do primeiro ao último grupo, sem a bandeja do sistema).
    const iconSpan: [number, number] = intervals.length > 1 ? [intervals[0][0], intervals[intervals.length - 2][1]] : [0, width];
    pet.sync(petAllowed && settings.taskbarPet !== false, width, geometry.edge === "bottom", iconSpan);
    const notchEnabled = settings.notch?.bottomEnabled !== false;
    const splitRequested = !vertical && (settings.taskbarFormat === "enseada" || settings.taskbarFormat === "obsidiana")
      && notchEnabled && (settings.notch?.bottomPosition ?? "side") !== "side";
    const appGroups = intervals.slice(0, -1);
    const trayGroup = intervals.at(-1);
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
    const effectiveIntervals = settings.taskbarFormat === "enseada" && unifiedDock && trayGroup
      ? [unifiedDock, trayGroup]
      : intervals;
    const mainGroup = effectiveIntervals.slice(0, -1).reduce<[number, number] | undefined>((largest, interval) =>
      !largest || interval[1] - interval[0] > largest[1] - largest[0] ? interval : largest, undefined);
    let previousRight = 0;
    let gap = [0, 0];
    let followingGap: number[] | undefined;
    const preferredGapWidth = vertical ? 128 : splitRange ? 72 : notchEnabled ? 176 : 242;
    // Prefere o vão à direita dos aplicativos quando os widgets cabem; os intervalos nativos ficam livres.
    for (const [left, right] of [...effectiveIntervals, [width, width]]) {
      if (left - previousRight >= gap[1] - gap[0]) gap = [previousRight, left];
      if (previousRight === mainGroup?.[1] && left - previousRight >= preferredGapWidth) followingGap = [previousRight, left];
      previousRight = right;
    }
    gap = followingGap ?? gap;

    const lastGroupEnd = effectiveIntervals.at(-1)?.[1];
    // A barra contínua ocupa toda a faixa; Enseada une ícones e widget numa única moldura.
    const groups = settings.taskbarFormat === "obsidiana" ? [[0, width]] : effectiveIntervals;
    const { taskbarStyle, taskbarFormat } = settings;
    attachedDock = undefined;
    // Reutiliza cada moldura para preservar sua pintura quando o Explorer ajusta a posição dos ícones.
    for (const [index, [start, end]] of groups.entries()) {
      let block = frames.children[index] as HTMLElement | undefined;
      if (!block) {
        block = document.createElement("span");
        block.className = "taskbar-native-chrome";
        frames.append(block);
      }
      if (!vertical && taskbarStyle === "natal" && (taskbarFormat === "obsidiana" || start === mainGroup?.[0])) {
        block.dataset.garland = "dock";
      } else if (!vertical && taskbarStyle === "natal" && end === lastGroupEnd) {
        block.dataset.garland = "tray";
      } else {
        delete block.dataset.garland;
      }
      const left = Math.max(0, start - 4);
      block.style.left = vertical ? "" : `${left}px`;
      block.style.top = vertical ? `${left}px` : "";
      block.style.setProperty("--chrome-width", `${Math.min(width, end + 4) - left}px`);
      if (!vertical && taskbarFormat === "enseada" && followingGap && start === mainGroup?.[0]) {
        attachedDock = block;
      } else {
        block.style.removeProperty("--dock-extension");
      }
    }
    // Remove somente as molduras cujos grupos deixaram de existir.
    while (frames.children.length > groups.length) frames.lastElementChild?.remove();

    const dockSide = Boolean(attachedDock) || (Boolean(followingGap) && gap[0] === mainGroup?.[1]);
    const gapWidth = Math.max(0, gap[1] - gap[0] - (dockSide && !attachedDock ? 20 : 16));
    tools.hidden = gapWidth < (vertical ? 42 : 28);
    tools.dataset.narrow = String(Boolean(splitRange) || gapWidth < (vertical ? 200 : notchEnabled ? 500 : 226));
    tools.toggleAttribute("data-actions-compact", vertical && gapWidth < 74);
    tools.toggleAttribute("data-joined", Boolean(attachedDock));
    tools.style.maxWidth = vertical ? "" : `${gapWidth}px`;
    tools.style.maxHeight = vertical ? `${gapWidth}px` : "";
    tools.style.left = vertical ? "" : attachedDock ? `${gap[0] + 4}px` : dockSide ? `${gap[0] + 10}px` : "";
    tools.style.right = vertical || dockSide ? "" : `${width - gap[1] + 8}px`;
    tools.style.top = vertical ? `${gap[0] + 8}px` : "";
    const preferences = settings.widgets;
    // Os elementos permanecem montados para preservar o estado do temporizador.
    for (const sample of tools.querySelectorAll<HTMLElement>("[data-preview-widget]")) {
      const key = sample.dataset.previewWidget;
      if (key === "music" || key === "focus" || key === "clock") sample.hidden = !preferences[key];
    }
    notch.sync(settings.notch, gapWidth, width, splitRange);
    queueLayout();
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
      const visible = [...frames.children];
      if (!splitHost.hidden) visible.push(splitHost);
      if (!tools.hidden) visible.push(tools);
      if (!notch.frame.hidden) visible.push(notch.frame);
      const rects = visible.map((node) => {
        const { left, top, right, bottom } = node.getBoundingClientRect();
        const trim = getComputedStyle(node, "::after");
        return { left, right, bottom, top: top - (trim.content === "none" ? 0 : parseFloat(trim.height) || 0) };
      }).filter((rect) => rect.right > rect.left && rect.bottom > rect.top);
      // Só o que a Succubus desenha agora (o corpo e cada efeito) fica visível e clicável; fora disso o clique atravessa.
      for (const petRect of pet.rects()) {
        if (petRect.right > petRect.left && petRect.bottom > petRect.top) rects.push(petRect);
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
  const target = { kind: "WebviewWindow", label: getCurrentWindow().label } as const;
  // Cada superfície escuta apenas suas preferências e avisos de geometria.
  await listen<Settings>("taskbar-settings", ({ payload }) => {
    if (JSON.stringify(payload) === JSON.stringify(settings)) return;
    settings = payload;
    render();
  }, { target });
  const initialSettings = await invoke<Settings>("taskbar_settings");
  settings ??= initialSettings;
  await listen("taskbar-geometry-changed", () => { void refreshGeometry().catch(fail); }, { target });
  await refreshGeometry();
  window.setInterval(() => { void refreshGeometry().catch(fail); }, 1500);
}
