import { invoke, isTauri } from "@tauri-apps/api/core";
import { mountDeckApp, type DeckLiveState } from "./deck-app";

/** Controle devolvido ao `main.ts` para ligar/desligar a atualização quando a aba não está visível. */
export interface DeckModuleController {
  /** Informa se a aba ESP32 Deck está ativa; fora dela a consulta periódica para. */
  setActive(active: boolean): void;
}

/** Intervalo entre consultas ao backend, em ms. */
const POLL_MS = 1500;

/**
 * Monta a aba "ESP32 Deck" dentro de `#deck-module-panel` (o app completo está em `deck-app.ts`, portado do preview v14)
 * e consulta `get_deck_agents` enquanto a aba está aberta.
 * @param announce Anuncia mudanças para a região viva do app (leitores de tela).
 * @returns Controle para ativar/pausar a atualização.
 */
export function setupDeckModule(announce: (message: string) => void): DeckModuleController {
  const panel = document.querySelector<HTMLElement>("#deck-module-panel");
  if (!panel) return { setActive: () => {} };

  const app = mountDeckApp(panel);
  let active = false;
  let timer = 0;
  let lastWaiting = 0;

  /** Consulta o backend e entrega o retrato ao app. */
  async function refresh(): Promise<void> {
    if (!active) return;
    if (!isTauri()) {
      app.setLive(null, "Disponível só no app do Tokibi (no navegador de prévia não há hooks).");
      return;
    }
    try {
      const next = await invoke<DeckLiveState>("get_deck_agents");
      const waiting = next.agents.filter((a) => a.status === "wait").length;
      if (waiting !== lastWaiting) {
        lastWaiting = waiting;
        if (waiting > 0) announce(waiting === 1 ? "1 agente precisa de você." : `${waiting} agentes precisam de você.`);
      }
      app.setLive(next);
    } catch (error) {
      app.setLive(null, `Não consegui ler os agentes: ${String(error)}`);
    }
  }

  return {
    setActive(next: boolean): void {
      if (next === active) return;
      active = next;
      app.setActive(next);
      window.clearInterval(timer);
      if (!active) return;
      void refresh();
      timer = window.setInterval(() => void refresh(), POLL_MS);
    },
  };
}
