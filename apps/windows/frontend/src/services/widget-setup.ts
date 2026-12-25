import { invoke } from "@tauri-apps/api/core";

/**
 * Ajustes que um widget resolve ali mesmo. A tela só escolhe um passo desta lista: o Core abre a página ou o programa
 * certo, espera a pessoa e informa a situação.
 */

/** Passos conhecidos pelo Core. `recent` e `capture` só abrem uma tela do Windows. */
export type SetupStep = "calendar-google" | "calendar-outlook" | "github" | "claude" | "recent" | "capture";

/** Situação do ajuste em andamento ou do último que terminou. */
export interface SetupView {
  step: SetupStep | "";
  phase: "" | "waiting" | "checking" | "installing" | "code" | "done" | "failed";
  /** Código de uso único do GitHub. */
  code: string;
  /** Código curto do motivo, quando algo precisa de atenção. */
  problem: string;
  /** Nome do calendário ligado. */
  name: string;
}

/** Intervalo das consultas enquanto um ajuste está em andamento. */
const POLL = 500;

/** Diz se o ajuste ainda espera a pessoa ou um programa. @param view Situação. */
export function setupRunning(view: SetupView): boolean {
  return view.step !== "" && view.phase !== "done" && view.phase !== "failed" && view.phase !== "";
}

/** Acompanhamento de um ajuste por um trecho da tela. */
export interface SetupFollower {
  /** Começa um passo. @param step Passo. */
  start(step: SetupStep): Promise<void>;
  /** Desiste do ajuste em andamento. */
  cancel(): Promise<void>;
  /** Mostra um ajuste que já estava em andamento quando a tela abriu. */
  resume(): Promise<void>;
}

/**
 * Acompanha os ajustes `steps` enquanto `root` está na tela.
 * @param root Trecho da tela; fora do documento, as consultas param.
 * @param steps Passos que este trecho mostra. Os outros são ignorados.
 * @param show Chamado a cada mudança de situação.
 */
export function followSetup(root: HTMLElement, steps: readonly SetupStep[], show: (view: SetupView) => void): SetupFollower {
  let timer = 0;
  let shown = "";
  /** Mostra uma situação nova e marca a próxima consulta. @param view Situação. */
  const take = (view: SetupView): void => {
    window.clearTimeout(timer);
    const own = view.step !== "" && steps.includes(view.step);
    const next = own ? view : { step: "", phase: "", code: "", problem: "", name: "" } as const;
    const text = JSON.stringify(next);
    if (text !== shown) {
      shown = text;
      show(next);
    }
    if (own && setupRunning(view)) timer = window.setTimeout(() => void read(), POLL);
  };
  /** Consulta o Core. Uma falha isolada não encerra o acompanhamento. */
  const read = async (): Promise<void> => {
    if (!root.isConnected) return;
    try {
      take(await invoke<SetupView>("widget_setup_state"));
    } catch {
      timer = window.setTimeout(() => void read(), POLL * 4);
    }
  };
  return {
    async start(step) {
      shown = "";
      take(await invoke<SetupView>("widget_setup_start", { step }));
    },
    async cancel() {
      take(await invoke<SetupView>("widget_setup_cancel"));
    },
    async resume() {
      const view = await invoke<SetupView>("widget_setup_state").catch(() => undefined);
      // Um ajuste já terminado não volta a aparecer quando a tela abre de novo.
      if (view && setupRunning(view)) take(view);
    },
  };
}
