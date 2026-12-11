import { listen } from "@tauri-apps/api/event";
import { awardPetXp } from "./pets-state";

/** XP por tarefa do agente concluída (valor provisório). */
export const XP_AGENT_TASK = 25;
/** XP passivo concedido a cada intervalo de uso do app (valor provisório). */
export const XP_PASSIVE = 1;
/** Intervalo, em minutos de app visível, entre cada XP passivo. */
export const PASSIVE_MINUTES = 10;

/** Quantas tarefas já premiadas guardar para não contar o mesmo `agent-status` duas vezes. */
const REMEMBERED_TASKS = 50;

/** Carga do evento `agent-status` emitido pelo Core Rust. */
interface AgentStatusPayload {
  taskId?: string;
  phase?: string;
}

/**
 * Liga as fontes de XP do pet. Hoje são duas: tarefa do agente concluída (+25) e tempo de uso (+1 a cada 10 min
 * com o app visível). O Core emite `agent-status` mais de uma vez para a janela principal, então cada tarefa
 * só vale uma vez.
 * @param tauri `true` quando o app roda no Tauri (o evento do agente só existe lá).
 */
export function setupPetsXpSources(tauri: boolean): void {
  if (tauri) {
    const awarded: string[] = [];
    void listen<AgentStatusPayload>("agent-status", ({ payload }) => {
      if (payload.phase !== "done") return;
      const id = String(payload.taskId ?? "");
      // Sem identificador da tarefa não dá para evitar contagem dupla; ignora.
      if (!id || awarded.includes(id)) return;
      awarded.push(id);
      if (awarded.length > REMEMBERED_TASKS) awarded.shift();
      awardPetXp(XP_AGENT_TASK);
    }).catch(() => {
      // Sem o evento do agente o pet ainda ganha XP passivo.
    });
  }
  let visibleMinutes = 0;
  window.setInterval(() => {
    if (document.hidden) return;
    visibleMinutes += 1;
    if (visibleMinutes >= PASSIVE_MINUTES) {
      visibleMinutes = 0;
      awardPetXp(XP_PASSIVE);
    }
  }, 60_000);
}
