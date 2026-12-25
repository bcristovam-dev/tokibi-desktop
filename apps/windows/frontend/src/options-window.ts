import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { createLiveFeeds } from "./desktop-widgets/bar-feeds";
import { mountOptionsPanel, type OptionsCard } from "./desktop-widgets/options-panel";
import "./styles/options-window.css";
import "./styles/widget-manual.css";

/** Cartão entregue pelo Core, com `null` no lugar dos campos ausentes. */
type RawCard = Omit<OptionsCard, "config" | "shortcuts"> & { config?: string | null; shortcuts?: OptionsCard["shortcuts"] | null };

/**
 * Uma abertura do painel. `turn` a identifica; `offset` é a distância do topo da janela até o topo do cartão;
 * `end` encosta o painel embaixo, para os widgets de uma barra no pé da tela.
 */
interface OptionsState {
  turn: number;
  offset?: number;
  end?: boolean;
  card: RawCard;
}

/** Tempo com a janela sem foco, depois de entrar em uma conta pelo navegador, até o painel se fechar. */
const IDLE_CLOSE = 30_000;

/**
 * Painel de opções de um widget, aberto ao lado do cartão. Fecha com Esc, no ×, ao clicar fora ou ao trocar de janela.
 * A janela carrega escondida e só aparece depois de desenhar o cartão; ao fechar, volta a esperar escondida.
 * Quem guarda as mudanças é a janela principal; esta só as envia.
 */
export async function startOptionsWindow(): Promise<void> {
  const host = document.querySelector<HTMLElement>("#app")!;
  host.className = "wo-host";
  const target = { kind: "WebviewWindow", label: getCurrentWindow().label } as const;
  /** Abertura na tela; 0 com o painel escondido. */
  let turn = 0;
  let idle = 0;
  /** Pede ao Core para esconder o painel. O número evita fechar uma abertura mais nova. */
  const close = (): void => {
    if (!turn) return;
    void invoke("desktop_options_close", { turn }).catch(console.error);
  };
  const panel = mountOptionsPanel(host, {
    feeds: createLiveFeeds(),
    commit: (change) => void invoke("desktop_options_commit", { change }).catch(console.error),
    close,
  });
  /** Mostra um cartão, alinha o painel com ele e avisa o Core; `null` esvazia o painel. @param state Estado do Core. */
  const show = (state: OptionsState | null): void => {
    window.clearTimeout(idle);
    if (!state) {
      turn = 0;
      panel.clear();
      return;
    }
    if (typeof state.offset === "number") host.style.setProperty("--offset", `${Math.max(0, state.offset)}px`);
    if (typeof state.end === "boolean") host.toggleAttribute("data-end", state.end);
    panel.show({ ...state.card, config: state.card.config ?? undefined, shortcuts: state.card.shortcuts ?? undefined });
    if (state.turn === turn) return;
    turn = state.turn;
    void invoke("desktop_options_ready", { turn }).catch(console.error);
  };
  await listen<OptionsState | null>("desktop-options-state", ({ payload }) => show(payload), { target });
  /** Fecha se a pessoa saiu daqui, menos enquanto ela entra em uma conta pelo navegador. */
  const leave = (): void => {
    window.clearTimeout(idle);
    if (document.hasFocus()) return;
    if (!panel.waiting()) close();
    else idle = window.setTimeout(leave, IDLE_CLOSE);
  };
  window.addEventListener("blur", () => { idle = window.setTimeout(leave, 120); });
  window.addEventListener("focus", () => window.clearTimeout(idle));
  window.addEventListener("keydown", (event) => { if (event.key === "Escape") close(); });
  // O que sobra da janela em volta do painel é transparente: clicar ali é clicar fora.
  document.addEventListener("pointerdown", (event) => { if (!(event.target instanceof Element) || !event.target.closest(".wo-panel")) close(); });
  // Um cartão pode ter sido pedido enquanto a página carregava.
  const first = await invoke<OptionsState | null>("desktop_options_state");
  if (first && !turn) show(first);
}
