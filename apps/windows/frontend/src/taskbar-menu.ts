import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { BarMenuEntry } from "./desktop-widgets/bar-widgets";

/** Ação do menu; os nomes são os da lista fechada do Core (`Action`, em `taskbar.rs`). */
export type BarMenuAction = "taskmanager" | "taskbarsettings";

/** Itens do menu do Windows 11 no espaço vazio da barra, na mesma ordem e com os mesmos nomes. */
const ITEMS: ReadonlyArray<{ action: BarMenuAction; label: string; icon: string }> = [
  { action: "taskmanager", label: "Gerenciador de Tarefas", icon: "M3 5.5A1.5 1.5 0 0 1 4.5 4h15A1.5 1.5 0 0 1 21 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5zM3.5 13H8l2-5 3.5 8.5 2-3.5h5" },
  { action: "taskbarsettings", label: "Configurações da barra de tarefas", icon: "M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61zM12 8.4a3.6 3.6 0 1 0 0 7.2 3.6 3.6 0 0 0 0-7.2z" },
];

/** Desenhos dos itens de um widget: os controles deslizantes de Configurar e a seta que volta ao começo. */
const CONFIGURE_ICON = "M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4";
const ACTION_ICON = "M4 5v5h5M4.6 10A8 8 0 1 1 4 13.5";

/** Menu do botão direito montado na janela da barra. */
export interface BarMenu {
  /** Elemento do menu; escondido enquanto fechado. */
  readonly node: HTMLElement;
  /**
   * Abre perto do ponto clicado.
   * @param x Posição horizontal, em pixels CSS.
   * @param y Posição vertical, em pixels CSS.
   * @param entries Itens do widget sob o ponteiro, mostrados antes dos do Windows.
   */
  open(x: number, y: number, entries?: readonly BarMenuEntry[]): void;
  /** Fecha o menu. */
  close(): void;
}

/**
 * Monta o menu que o Windows mostra ao clicar com o botão direito no espaço vazio da barra. Em um widget, ele ganha os itens dele.
 * Nesse espaço a janela é do Tokibi, então o clique nunca chega ao Explorer.
 * @param host Barra que recebe o menu; `data-edge` diz em que borda da tela ela está.
 * @param run Executa o item escolhido.
 * @param onLayout Avisa que o menu abriu ou fechou, para o recorte da janela acompanhar.
 */
export function mountBarMenu(host: HTMLElement, run: (action: BarMenuAction) => void, onLayout: () => void): BarMenu {
  const node = document.createElement("div");
  node.className = "taskbar-live-menu";
  node.setAttribute("role", "menu");
  node.setAttribute("aria-label", "Barra de tarefas");
  node.hidden = true;
  /**
   * Cria um item do menu.
   * @param label Texto.
   * @param icon Desenho em uma caixa de 24.
   * @param chosen Ação do clique; o menu já está fechado quando ela roda.
   */
  function menuItem(label: string, icon: string, chosen: () => void): HTMLButtonElement {
    const item = document.createElement("button");
    item.type = "button";
    item.setAttribute("role", "menuitem");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", icon);
    svg.append(path);
    const text = document.createElement("span");
    text.textContent = label;
    item.append(svg, text);
    item.addEventListener("click", () => {
      close();
      chosen();
    });
    return item;
  }
  const windowsItems = ITEMS.map(({ action, label, icon }) => {
    const item = menuItem(label, icon, () => run(action));
    item.dataset.menuAction = action;
    return item;
  });
  node.append(...windowsItems);
  host.append(node);

  /**
   * Diz ao Core onde o menu está, para ele avisar quando houver um clique em outra janela.
   * É o mesmo vigia do painel do Notch: os dois nunca ficam abertos juntos.
   * @param bounds Retângulo do menu, ou `null` quando ele fecha.
   */
  function watch(bounds: DOMRect | null): void {
    const box = bounds && { left: bounds.left, top: bounds.top, right: bounds.right, bottom: bounds.bottom };
    void invoke("taskbar_notch_bounds", { bounds: box && { panel: box, trigger: box } }).catch(() => undefined);
  }

  function close(): void {
    if (node.hidden) return;
    node.hidden = true;
    watch(null);
    onLayout();
  }

  /** Põe o menu ao lado da barra, sem sair da janela. */
  function place(x: number, y: number): void {
    const width = node.offsetWidth;
    const height = node.offsetHeight;
    const bar = host.getBoundingClientRect();
    const within = (value: number, size: number, limit: number): number => Math.max(6, Math.min(value, limit - size - 6));
    const edge = host.dataset.edge;
    const vertical = edge === "left" || edge === "right";
    const left = edge === "left" ? bar.right + 8 : edge === "right" ? bar.left - width - 8 : within(x - width / 2, width, window.innerWidth);
    const top = vertical ? within(y - height / 2, height, window.innerHeight) : edge === "top" ? bar.bottom + 8 : bar.top - height - 8;
    // As medidas da barra são da janela; o menu é posicionado dentro dela.
    node.style.left = `${Math.round(left - bar.left)}px`;
    node.style.top = `${Math.round(top - bar.top)}px`;
  }

  document.addEventListener("pointerdown", (event) => {
    if (!node.contains(event.target as Node | null)) close();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") close();
  });
  window.addEventListener("blur", close);
  void listen("taskbar-notch-dismiss", close, { target: { kind: "WebviewWindow", label: getCurrentWindow().label } }).catch(() => undefined);

  return {
    node,
    close,
    open(x, y, entries = []) {
      // O último item do widget é sempre Configurar; os outros são ações dele.
      const own = entries.map(({ label, run: chosen }, index) => menuItem(label, index === entries.length - 1 ? CONFIGURE_ICON : ACTION_ICON, chosen));
      node.replaceChildren(...own, ...(own.length > 0 ? [document.createElement("hr")] : []), ...windowsItems);
      node.hidden = false;
      place(x, y);
      watch(node.getBoundingClientRect());
      onLayout();
    },
  };
}
