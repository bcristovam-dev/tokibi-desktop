import { obsErrorText } from "./panel-obs.js";
import { callErrorText } from "./panel-calls.js";
import { musicErrorText } from "./panel-music.js";
import { deviceErrorText } from "./panel-devices.js";
import { toolErrorText } from "./panel-tools.js";
import { inputErrorText } from "./panel-input.js";
import { pcErrorText } from "./panel-pc.js";
import { deckItems, deckListErrorText, sharedBrightness } from "./panel-deck-lists.js";
import type { GadgetsDeckCommand, GadgetsDisplayMode, GadgetsMonitorBrightness, GadgetsPowerPlan } from "./gadgets-hub.js";

/** Atalho aceito pelos cartões. O Companion não recebe destino nem argumentos. */
export interface PanelShortcut {
  id: string;
  label: string;
  icon: string;
  color: string;
  action?: string;
  active?: boolean;
  longPressId?: string;
}

/** Dados do PC usados pelos cartões de controle. */
export interface PanelControlState {
  shortcuts: readonly PanelShortcut[];
  foregroundApp?: string;
  displays?: readonly GadgetsMonitorBrightness[];
  displayModes?: readonly GadgetsDisplayMode[];
  powerPlans?: readonly GadgetsPowerPlan[];
}

/** Cartão salvo ou camada do Smart Stack. */
interface ControlWidget {
  id: string;
  type: string;
  w: number;
  h: number;
  options?: Record<string, string>;
}

/** Prefixo das classes da interface que monta o cartão: Companion (`tm`) ou Painel (`gh-lp`). */
type ControlNamespace = "tm" | "gh-lp";

type Escape = (value: string) => string;
type LabeledKey = readonly [id: string, label: string];

const MINT = "#2ee0b6";
const BLUE = "#58a6ff";
const AMBER = "#f4a83e";
const VIOLET = "#b280ff";

/** Título e cor usados quando a opção `title` está vazia. As chaves são os tipos montados por este módulo. */
const HEADS: Readonly<Record<string, LabeledKey>> = {
  shortcuts: ["", BLUE], button: ["", BLUE], "app-dock": ["Dock de aplicativos", MINT], hotkeys: ["Atalhos de teclado", BLUE],
  "macro-pad": ["Pad de macros", VIOLET], "project-launcher": ["Lançador de projetos", AMBER],
  "window-layouts": ["Layouts de janela", MINT], desktops: ["Áreas de trabalho", BLUE], "display-profiles": ["Cenas de brilho", AMBER],
  brightness: ["Brilho da tela", AMBER], "power-plans": ["Planos de energia", AMBER], presentation: ["Apresentação", AMBER],
  "app-console": ["Console", BLUE], soundboard: ["Efeitos sonoros", VIOLET],
};

/** Posições de janela na mesma disposição da tela. */
const WINDOW_KEYS: readonly LabeledKey[] = [
  ["top_left", "◰ Sup. esq."], ["max", "Maximizar"], ["top_right", "◳ Sup. dir."],
  ["left", "◧ Esquerda"], ["center", "Centro"], ["right", "◨ Direita"],
  ["bottom_left", "◱ Inf. esq."], ["restore", "Restaurar"], ["bottom_right", "◲ Inf. dir."],
];

const DESKTOP_KEYS: readonly LabeledKey[] = [["prev", "Anterior"], ["next", "Próxima"], ["new", "Nova área"], ["taskview", "Visão geral"]];

const SLIDE_KEYS: readonly LabeledKey[] = [
  ["prev", "Slide anterior"], ["next", "Próximo slide"], ["start", "Do início"], ["current", "Do slide atual"], ["blank", "Tela escura"], ["end", "Sair"],
];

const CODE_KEYS: readonly LabeledKey[] = [
  ["palette", "Paleta"], ["save", "Salvar"], ["find", "Buscar"], ["term", "Terminal"], ["undo", "Desfazer"], ["prev_tab", "Aba anterior"], ["next_tab", "Próxima aba"],
];
const BROWSER_KEYS: readonly LabeledKey[] = [
  ["prev_tab", "Aba anterior"], ["next_tab", "Próxima aba"], ["reload", "Recarregar"], ["find", "Buscar"], ["close_tab", "Fechar aba"],
];
const COMMON_KEYS: readonly LabeledKey[] = [["save", "Salvar"], ["undo", "Desfazer"], ["find", "Buscar"]];
const ZOOM_KEYS: readonly LabeledKey[] = [["zoom_out", "Zoom −"], ["zoom_in", "Zoom +"]];

const CODE_APPS = new Set(["code", "code - insiders", "cursor", "windsurf", "vscodium"]);
const BROWSER_APPS = new Set(["chrome", "msedge", "firefox", "brave", "opera", "vivaldi"]);

/** Tempo que uma tecla precisa ficar pressionada para acionar o segundo atalho. */
const HOLD_MS = 550;

/** Limita `value` a um percentual inteiro. */
const percent = (value: unknown): number => Math.max(0, Math.min(100, Math.round(Number(value) || 0)));

/** Texto da opção `key`, sem espaços nas pontas. */
const option = (widget: Pick<ControlWidget, "options">, key: string): string => widget.options?.[key]?.trim() ?? "";

/** Lê os IDs salvos em `ids`, em JSON, por vírgulas ou um por linha. */
export const shortcutIds = (options: Record<string, string> | undefined): string[] =>
  [...new Set((options?.ids ?? "").split(/[^A-Za-z0-9_-]+/).filter(Boolean))];

/** Atalhos do cartão, sem limite de quantidade. A escolha do usuário vale na ordem em que foi feita.
 * @param widget Cartão, camada ou bloco da placa (entrada).
 * @param shortcuts Atalhos cadastrados (entrada).
 * @returns Lista vazia quando nada corresponde, para o cartão não oferecer uma ação que não foi escolhida.
 */
export function controlShortcuts<T extends PanelShortcut>(widget: Pick<ControlWidget, "type" | "options">, shortcuts: readonly T[]): T[] {
  if (widget.type === "button") {
    const wanted = widget.options?.id?.trim();
    const chosen = wanted ? shortcuts.find((item) => item.id === wanted) : shortcuts[0];
    return chosen ? [chosen] : [];
  }
  const ids = shortcutIds(widget.options);
  if (ids.length) return ids.map((id) => shortcuts.find((item) => item.id === id)).filter((item): item is T => item !== undefined);
  return shortcuts.filter((item) => {
    if (widget.type === "shortcuts") return true;
    if (widget.type === "app-dock") return item.action === "program" || item.action === "url";
    if (widget.type === "hotkeys" || widget.type === "macro-pad") return item.action === "macro" || item.action === "command";
    const hint = `${item.id} ${item.label}`.toLowerCase();
    return item.action === "program" || ["code", "git", "wt", "proj"].some((word) => hint.includes(word));
  });
}

/** Telas do cartão de brilho: todas ou a salva em `device`, pelo nome ou pelo ID das páginas antigas. */
export function chosenDisplays(options: Record<string, string> | undefined, displays: readonly GadgetsMonitorBrightness[]): GadgetsMonitorBrightness[] {
  const wanted = options?.device?.trim().toLowerCase();
  if (!wanted) return [...displays];
  const byId = displays.filter((item) => item.monitorId.toLowerCase() === wanted);
  return byId.length ? byId : displays.filter((item) => item.name.toLowerCase() === wanted);
}

/** Teclas do Console para `app`, o executável em primeiro plano no PC. */
export function consoleKeys(app: string, zoom: boolean): LabeledKey[] {
  const name = app.toLowerCase().replace(/\.exe$/, "");
  const keys = CODE_APPS.has(name) ? CODE_KEYS : BROWSER_APPS.has(name) ? BROWSER_KEYS : COMMON_KEYS;
  return [...keys, ...(zoom ? ZOOM_KEYS : [])];
}

/** Impede que soltar uma tecla mantida acione também o atalho comum. */
let heldKey = false;

/** Começa a contar o toque longo da tecla em `target`.
 * Os ouvintes ficam em `window`, porque o cartão pode ser montado de novo durante o toque.
 * @param event `pointerdown` recebido (entrada).
 * @param run Aciona o atalho pelo ID (entrada).
 */
export function startShortcutHold(event: PointerEvent, run: (id: string) => void): void {
  heldKey = false;
  const key = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-pw-key-hold]") : null;
  const id = key?.dataset.pwKeyHold;
  if (!id || event.button !== 0) return;
  const events = new AbortController();
  const { signal } = events;
  const timer = window.setTimeout(() => {
    heldKey = true;
    events.abort();
    run(id);
  }, HOLD_MS);
  const cancel = (): void => {
    window.clearTimeout(timer);
    events.abort();
  };
  for (const name of ["pointerup", "pointercancel", "blur"]) window.addEventListener(name, cancel, { signal });
  window.addEventListener("pointermove", (move) => {
    if (Math.hypot(move.clientX - event.clientX, move.clientY - event.clientY) > 12) cancel();
  }, { signal });
}

/** Atalho da tecla clicada em `target`, ou `null` quando o toque longo já foi atendido. */
export function clickedShortcut(target: EventTarget | null): string | null {
  const key = target instanceof Element ? target.closest<HTMLElement>("[data-pw-key]") : null;
  if (!key) return null;
  const held = heldKey;
  heldKey = false;
  return held ? null : key.dataset.pwKey || null;
}

/** Explica em PT-BR a falha devolvida pelo host para um comando de controle. */
export function controlErrorText(code: string): string | null {
  if (code.includes("no_target_window")) return "Nenhuma janela aberta para receber o comando.";
  if (code.includes("no_controllable_display")) return "Nenhuma tela aceita ajuste de brilho.";
  if (code.includes("unknown_shortcut_id")) return "Esse atalho não existe mais.";
  if (code.includes("power_opt_in_required")) return "Ative os controles de energia no Painel do PC.";
  if (code.includes("steam_launch_not_allowed")) return "Ligue a opção de abrir jogos no cartão da Steam e salve.";
  const known = obsErrorText(code) ?? callErrorText(code) ?? toolErrorText(code) ?? deviceErrorText(code) ?? musicErrorText(code) ?? inputErrorText(code) ?? pcErrorText(code) ?? deckListErrorText(code);
  if (known) return known;
  if (code.includes("article_not_allowed")) return "Ligue a opção de abrir artigos no cartão e salve.";
  if (code.includes("steam_game_not_installed")) return "Esse jogo não está mais instalado.";
  if (code.includes("workspace_root_not_found")) return "Abra o Tokibi pela pasta do projeto para rodar tarefas.";
  return null;
}

/** Converte `#RRGGBB` em `rgba()`. Outras entradas usam a cor padrão dos atalhos. */
function rgba(hex: string, alpha: number): string {
  const value = Number.parseInt((/^#([0-9a-f]{6})$/i.exec(hex) ?? ["", "7dc8ff"])[1], 16);
  return `rgba(${value >> 16}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}

/** Monta um cartão de controle do PC.
 * @param widget Cartão ou camada (entrada).
 * @param state Atalhos e leituras do host (entrada).
 * @param ready Informa se o coletor já concluiu uma leitura (entrada).
 * @param ns Prefixo das classes da interface (entrada).
 * @param escape Escapa texto para HTML e atributos (entrada).
 * @param icon Desenha o ícone do atalho no tamanho pedido em pixels (entrada).
 * @returns HTML do cartão, ou `null` quando o tipo não pertence a este módulo.
 */
export function renderPanelControl(
  widget: ControlWidget,
  state: PanelControlState,
  ready: boolean,
  ns: ControlNamespace,
  escape: Escape,
  icon: (key: string, size: number) => string,
): string | null {
  if (!Object.hasOwn(HEADS, widget.type)) return null;
  const [defaultTitle, color] = HEADS[widget.type];
  const button = ns === "tm" ? "tm-deck-btn" : "gh-lp-deck-btn";
  const message = (text: string): string => `<span class="${ns}-stat-sub">${escape(text)}</span>`;
  const card = (note: string, body: string): string => {
    const title = option(widget, "title") || defaultTitle;
    return `<div class="tk-tele tk-aud">${title ? `<div class="tk-tele-head"><span class="${ns}-stat-lbl" style="color:${color};">${escape(title)}</span>
      ${note ? `<span class="tk-tele-note">${escape(note)}</span>` : ""}</div>` : ""}${body}</div>`;
  };
  const grid = (columns: number, body: string): string => `<div class="tk-keys" style="--tk-cols:${columns};">${body}</div>`;
  /** Teclas que enviam o comando devolvido por `command`. */
  const deck = (keys: readonly LabeledKey[], columns: number, command: (id: string) => GadgetsDeckCommand, pressed = "", disabled = false): string =>
    grid(columns, keys.map(([id, label]) => `<button type="button" class="${button}" ${pressed ? `aria-pressed="${id === pressed}"` : ""} ${disabled ? "disabled" : ""}
      data-pw-deck="${escape(JSON.stringify(command(id)))}">${escape(label)}</button>`).join(""));

  switch (widget.type) {
    case "shortcuts":
    case "button":
    case "app-dock":
    case "hotkeys":
    case "macro-pad":
    case "project-launcher": {
      const keys = controlShortcuts(widget, state.shortcuts);
      const chosen = widget.type === "button" ? Boolean(option(widget, "id")) : shortcutIds(widget.options).length > 0;
      if (!keys.length) {
        return card("", message(!state.shortcuts.length ? "Cadastre em Atalhos, no Painel do PC."
          : chosen ? "O atalho escolhido foi removido." : "Nenhum atalho serve para este cartão. Cadastre em Atalhos, no Painel do PC."));
      }
      const large = widget.type === "button";
      const columns = large ? 1 : widget.type === "shortcuts"
        ? Math.max(1, Math.min(8, Math.round(Number(option(widget, "columns")) || 4))) : widget.w >= 6 ? 4 : 2;
      const label = !large || option(widget, "showLabel").toLowerCase() !== "false";
      const size = large ? 26 : widget.type === "shortcuts" ? 18 : 14;
      return card("", grid(columns, keys.map((item) => {
        const hold = state.shortcuts.find((other) => other.id === item.longPressId && other.id !== item.id);
        const hint = hold ? `${item.label}. Segure para ${hold.label}` : item.label;
        return `<button type="button" class="tk-key ${large ? "is-large" : ""}" data-pw-key="${escape(item.id)}" ${hold ? `data-pw-key-hold="${escape(hold.id)}"` : ""}
          aria-pressed="${Boolean(item.active)}" aria-label="${escape(hint)}" title="${escape(hint)}" style="background:${rgba(item.color, item.active ? 0.25 : 0.1)}; border-color:${rgba(item.color, item.active ? 0.85 : 0.4)};">
          <span style="color:${rgba(item.color, 1)};">${icon(item.icon, size)}</span>${label ? `<strong>${escape(item.label)}</strong>` : ""}</button>`;
      }).join("")));
    }
    case "window-layouts":
      return card("Janela em uso", deck(WINDOW_KEYS, 3, (preset) => ({ kind: "window_layout", preset })));
    case "desktops":
      return card("", deck(DESKTOP_KEYS, 2, (action) => ({ kind: "desktop_action", action })));
    case "presentation":
      return card("", deck(SLIDE_KEYS, 2, (action) => ({ kind: "presentation", action })));
    case "soundboard":
      return card("Saída padrão", deck(deckItems(widget.type, widget.options).map(({ name, id }) => [id, name] as const), 3, (cueId) => ({ kind: "sound_cue", cueId })));
    case "app-console": {
      const app = (state.foregroundApp ?? "").replace(/\.exe$/i, "");
      // Com o próprio Tokibi em foco, o host envia as teclas à última janela usada.
      const own = !app || app.toLowerCase().startsWith("tokibi");
      const off = option(widget, "control").toLowerCase() === "false";
      const zoom = option(widget, "dial").toLowerCase() !== "false";
      return card(off ? "Teclas desligadas" : own ? "Última janela usada" : app,
        deck(consoleKeys(own ? "" : app, zoom), widget.w >= 6 ? 4 : 3, (actionId) => ({ kind: "app_console_key", actionId }), "", off));
    }
    case "display-profiles": {
      const displays = state.displays ?? [];
      const mode = state.displayModes?.find((item) => item.primary) ?? state.displayModes?.[0];
      if (!ready) return card("", message("Aguardando leitura do Windows"));
      if (!displays.some((item) => item.supportsControl)) return card("", message("Nenhuma tela aceita ajuste de brilho."));
      const current = sharedBrightness(displays);
      return card(mode ? `${mode.width}×${mode.height} · ${mode.refreshHz} Hz` : "", deck(
        deckItems(widget.type, widget.options).map(({ name, id }) => [id, `${name} ${Number(id)}%`] as const), widget.w >= 6 ? 4 : 2,
        (sceneId) => ({ kind: "display_scene", sceneId }), current === null ? "none" : String(current)));
    }
    case "brightness": {
      const shown = chosenDisplays(widget.options, state.displays ?? []);
      const wanted = option(widget, "device");
      if (!ready) return card("", message("Aguardando leitura do Windows"));
      if (!shown.length) return card("", message(wanted ? `${wanted} não está conectada.` : "Nenhuma tela encontrada."));
      return card("", `<div class="tk-aud-list">${shown.map((item) => `<div class="tk-aud-row"><span class="tk-aud-name" title="${escape(item.name)}">${escape(item.name)}</span>
        <input type="range" class="${ns}-vol-range" min="0" max="100" value="${percent(item.brightnessPercent)}" ${item.supportsControl ? "" : "disabled"} aria-label="Brilho de ${escape(item.name)}" data-pw-brightness="${escape(item.monitorId)}" />
        <span class="tk-aud-mute">${item.supportsControl ? `${percent(item.brightnessPercent)}%` : "Fixo"}</span></div>`).join("")}</div>`);
    }
    default: {
      const plans = state.powerPlans ?? [];
      if (!plans.length) return card("", message(ready ? "O Windows não informou planos de energia." : "Aguardando leitura do Windows"));
      return card("", grid(widget.w >= 6 ? 2 : 1, plans.map((plan) =>
        `<button type="button" class="${button}" aria-pressed="${plan.active}" data-pw-power="${escape(plan.guid)}">${escape(plan.name)}</button>`).join("")));
    }
  }
}
