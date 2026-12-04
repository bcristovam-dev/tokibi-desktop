import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import "./styles.css";
import "./styles/taskbar-window.css";

interface Settings {
  taskbarStyle: "dark" | "glass" | "natal";
  taskbarFormat: "enseada" | "obsidiana" | "prisma";
  taskbarHeight: "comfortable" | "compact";
  widgets: { music: boolean; focus: boolean; clock: boolean };
}

/** Faixa e intervalos horizontais dos controles reais, já convertidos para pixels CSS. */
interface Geometry {
  width: number;
  height: number;
  intervals: Array<[left: number, right: number]>;
  /** Limites CSS individuais dos controles nativos, usados para reaplicar os recortes. */
  controls: Array<[left: number, right: number]>;
}

/** Desenha o tema ao redor dos controles do Explorer e monta apenas os widgets do Tokibi. */
export async function startTaskbar(): Promise<void> {
  const template = document.querySelector<HTMLTemplateElement>("#taskbar-preview-template")!;
  const host = document.createElement("nav");
  host.className = "taskbar-live";
  host.setAttribute("aria-label", "Widgets da barra do Tokibi");
  const preview = document.createElement("div");
  preview.className = "taskbar-preview";
  const frames = document.createElement("div");
  frames.setAttribute("aria-hidden", "true");
  const tools = document.createElement("div");
  tools.className = "taskbar-live-tools";
  tools.append(template.content.querySelector(".taskbar-preview-widgets")!.cloneNode(true));
  preview.append(frames, tools);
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
    button.textContent = symbol;
    button.setAttribute("aria-label", label);
    button.title = label;
    button.addEventListener("click", () => runShortcut(action));
    tools.append(button);
  }

  const duration = 25 * 60 * 1000;
  let remaining = duration;
  let deadline = 0;
  const timeFormat = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });

  /** Atualiza o relógio opcional e a contagem do temporizador sem alterar os controles nativos. */
  function updateTime(): void {
    const now = new Date();
    widgetClock.textContent = timeFormat.format(now);
    if (deadline) {
      remaining = Math.max(0, deadline - now.getTime());
      if (remaining === 0) deadline = 0;
    }
    const seconds = Math.ceil(remaining / 1000);
    countdown.textContent = `${Math.floor(seconds / 60).toString().padStart(2, "0")}:${(seconds % 60).toString().padStart(2, "0")}`;
    const label = deadline ? "Pausar foco" : remaining === 0 ? "Reiniciar foco" : "Iniciar foco";
    focus.title = label;
    focus.setAttribute("aria-label", label);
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
  window.setInterval(updateTime, 500);

  let frame = 0;
  let applying = false;
  let polling = false;
  let previousLayout = "";
  let geometry: Geometry | undefined;
  let settings: Settings | undefined;

  /** Desenha o acabamento e instala os widgets no maior vão entre os controles originais. */
  function render(): void {
    if (!settings || !geometry) return;
    const { height, intervals, width } = geometry;
    host.dataset.style = settings.taskbarStyle;
    host.dataset.format = settings.taskbarFormat;
    host.dataset.height = settings.taskbarHeight;
    host.style.setProperty("--native-height", `${height}px`);
    const mainGroup = intervals.slice(0, -1).reduce<[number, number] | undefined>((largest, interval) =>
      !largest || interval[1] - interval[0] > largest[1] - largest[0] ? interval : largest, undefined);
    let previousRight = 0;
    let gap = [0, 0];
    let followingGap: number[] | undefined;
    // Prefere o vão à direita dos aplicativos quando os widgets cabem; os intervalos nativos ficam livres.
    for (const [left, right] of [...intervals, [width, width]]) {
      if (left - previousRight >= gap[1] - gap[0]) gap = [previousRight, left];
      if (previousRight === mainGroup?.[1] && left - previousRight >= 242) followingGap = [previousRight, left];
      previousRight = right;
    }
    gap = followingGap ?? gap;

    const lastGroupEnd = intervals.at(-1)?.[1];
    // A barra contínua ocupa toda a faixa; os outros formatos emolduram cada grupo nativo.
    const groups = settings.taskbarFormat === "obsidiana" ? [[0, width]] : intervals;
    frames.replaceChildren(...groups.map(([start, end]) => {
      const block = document.createElement("span");
      block.className = "taskbar-native-chrome";
      if (settings?.taskbarStyle === "natal") {
        if (settings.taskbarFormat === "obsidiana" || start === mainGroup?.[0]) {
          block.dataset.garland = "dock";
        } else if (end === lastGroupEnd) {
          block.dataset.garland = "tray";
        }
      }
      const left = Math.max(0, start - 4);
      block.style.left = `${left}px`;
      block.style.width = `${Math.min(width, end + 4) - left}px`;
      return block;
    }));

    const gapWidth = Math.max(0, gap[1] - gap[0] - 16);
    tools.hidden = gapWidth < 28;
    tools.dataset.narrow = String(gapWidth < 226);
    tools.style.maxWidth = `${gapWidth}px`;
    tools.style.right = `${width - gap[1] + 8}px`;
    const preferences = settings.widgets;
    // Os elementos permanecem montados para preservar o estado do temporizador.
    for (const sample of tools.querySelectorAll<HTMLElement>("[data-preview-widget]")) {
      const key = sample.dataset.previewWidget;
      if (key === "music" || key === "focus" || key === "clock") sample.hidden = !preferences[key];
    }
    queueLayout();
  }

  /** Envia ao Core o contorno visível do Tokibi para manter a interação fora dos vãos vazios. */
  function queueLayout(): void {
    if (frame || applying || !geometry || !settings) return;
    frame = window.requestAnimationFrame(() => {
      frame = 0;
      const rects = [...frames.children, ...(tools.hidden ? [] : [tools])].map((node) => {
        const { left, top, right, bottom } = node.getBoundingClientRect();
        const trim = getComputedStyle(node, "::after");
        return { left, right, bottom, top: top - (trim.content === "none" ? 0 : parseFloat(trim.height) || 0) };
      }).filter((rect) => rect.right > rect.left && rect.bottom > rect.top);
      const layout = JSON.stringify([geometry, rects]);
      if (!rects.length || layout === previousLayout) return;
      previousLayout = layout;
      applying = true;
      void invoke("taskbar_layout", { rects }).catch(fail).finally(() => {
        applying = false;
        queueLayout();
      });
    });
  }

  /** Abandona o visual se `error` impedir a preservação dos controles do Explorer. */
  function fail(error: unknown): void {
    console.error(error);
    void invoke("taskbar_action", { action: "failed", detail: String(error) }).catch(console.error);
  }

  /** Atualiza a decoração se a disposição dos controles reais mudou. */
  async function refreshGeometry(): Promise<void> {
    if (polling) return;
    polling = true;
    try {
      const measured = await invoke<Geometry>("taskbar_geometry");
      if (JSON.stringify(measured) !== JSON.stringify(geometry)) {
        geometry = measured;
        render();
      }
    } finally {
      polling = false;
    }
  }

  const resize = new ResizeObserver(queueLayout);
  resize.observe(host);
  resize.observe(tools);
  await listen<Settings>("taskbar-settings", ({ payload }) => {
    settings = payload;
    render();
  });
  const initialSettings = await invoke<Settings>("taskbar_settings");
  settings ??= initialSettings;
  await refreshGeometry();
  window.setInterval(() => { void refreshGeometry().catch(fail); }, 400);
}
