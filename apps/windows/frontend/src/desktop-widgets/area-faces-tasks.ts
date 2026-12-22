import { dueCount, dueLabel, localDay, openTasksByUrgency, setTaskDone, type TaskItem } from "./tasks-store";
import type { AreaBody, AreaContext } from "./bar-widgets";
import { h, icon } from "./area-face-kit";

/** Desenho dos widgets de Tarefas, igual ao Catálogo aprovado. */

/**
 * Bolinha da tarefa: vazia quando aberta, verde com o visto quando feita.
 * @param done Se a tarefa está feita.
 */
function mark(done: boolean): HTMLElement {
  return h("i", { c: done ? "f-mark done" : "f-mark" }, done && icon("check", 11));
}

/**
 * Próxima tarefa: a aberta mais urgente da página Rotinas, com a bolinha (que marca como feita) e o prazo (2×1).
 * @param context Fontes de dados.
 */
function nextTaskFace({ feeds }: AreaContext): AreaBody {
  const today = localDay();
  const next = openTasksByUrgency(feeds.tasks())[0];
  return {
    key: next ? `${next.id}|${next.title}|${next.day}|${today}` : `vazio|${feeds.tasks().length}`,
    label: next ? `Próxima tarefa: ${next.title}, ${dueLabel(next.day, today)}.` : "Próxima tarefa: nenhuma aberta.",
    gradient: "linear-gradient(160deg,#2f7d6b,#1b4a4a)",
    render(root) {
      root.append(h("div", "f-t", "Próxima tarefa"));
      if (!next) {
        root.append(h("div", { s: "display:flex;gap:10px;align-items:center;margin-top:12px" }, mark(true), h("div", { s: "font-size:14px;font-weight:650" }, "Tudo em dia")));
        return;
      }
      const check = h("button", { c: "f-markbtn", title: "Marcar como feita" }, mark(false));
      check.type = "button";
      check.setAttribute("aria-label", `Marcar como feita: ${next.title}`);
      check.addEventListener("click", (event) => {
        event.stopPropagation();
        void setTaskDone(next.id, true);
      });
      root.append(
        h("div", { s: "display:flex;gap:10px;align-items:center;margin-top:12px;min-width:0" }, check, h("div", { s: "font-size:14px;font-weight:650;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" }, next.title)),
        h("div", { c: "f-row", s: "margin-top:12px;justify-content:flex-start" }, h("span", { c: "f-chip", s: next.day < today ? "background:#ef4b44;color:#fff" : "" }, dueLabel(next.day, today))),
      );
    },
  };
}

/**
 * Lista de tarefas: "Hoje" com quantas já estão feitas e uma linha por tarefa; clicar numa marca ou desmarca (2×2 e 2×3).
 * @param context Tamanho e fontes de dados.
 */
function tasksFace({ feeds, h: rows }: AreaContext): AreaBody {
  const today = localDay();
  const all = feeds.tasks();
  // Atrasadas e de hoje: as abertas primeiro, depois as já feitas hoje.
  const late = all.filter((task) => !task.done && task.day <= today);
  const finished = all.filter((task) => task.done && task.day === today);
  const total = late.length + finished.length;
  const shown: TaskItem[] = [...late, ...finished].slice(0, rows >= 3 ? 10 : 5);
  return {
    key: `${rows}|${today}|${finished.length}/${total}|${shown.map((task) => `${task.id}:${task.done ? 1 : 0}:${task.title}`).join("\n")}`,
    label: "Lista de tarefas",
    gradient: "linear-gradient(160deg,#2f7d6b,#1b4a4a)",
    render(root) {
      root.append(h("div", "f-row", h("span", "f-t", "Hoje"), total > 0 && h("span", "f-chip", `${finished.length} de ${total}`)));
      if (shown.length === 0) {
        root.append(h("p", { c: "f-empty", s: "margin-top:10px" }, all.length === 0 ? "Crie tarefas na página Rotinas." : "Tudo em dia hoje."));
        return;
      }
      root.append(h("div", { s: "margin-top:6px" }, ...shown.map((task) => {
        const row = h("button", { c: task.done ? "f-check done" : "f-check", title: task.title },
          mark(task.done),
          h("span", { s: "flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" }, task.title),
          !task.done && task.day < today && h("small", { s: "font-size:10px;color:#ff9d92;white-space:nowrap" }, "atrasada"),
        );
        row.type = "button";
        row.setAttribute("aria-pressed", String(task.done));
        row.addEventListener("click", (event) => {
          event.stopPropagation();
          void setTaskDone(task.id, !task.done);
        });
        return row;
      })));
    },
  };
}

/**
 * Contagem: o número grande de tarefas abertas hoje (e atrasadas) e a legenda embaixo (1×1).
 * @param context Fontes de dados.
 */
function counterFace({ feeds }: AreaContext): AreaBody {
  const open = dueCount(feeds.tasks(), localDay());
  return {
    key: String(open),
    label: open === 0 ? "Tarefas: tudo em dia." : `Tarefas abertas hoje: ${open}.`,
    gradient: "linear-gradient(160deg,#2f7d6b,#1b4a4a)",
    render(root) {
      root.append(h("div", { s: "display:grid;justify-items:center;align-content:center;height:100%;gap:4px" },
        h("div", { c: "f-num", s: "font-size:52px" }, String(open)),
        h("div", { c: "f-sub", s: "font-size:11px" }, open === 0 ? "em dia" : open === 1 ? "tarefa pendente" : "tarefas pendentes"),
      ));
    },
  };
}

/** Desenhos do grupo Tarefas, por id do catálogo. */
export const TASK_FACES: Record<string, (context: AreaContext) => AreaBody> = {
  nexttask: nextTaskFace,
  tasks: tasksFace,
  counter: counterFace,
};
