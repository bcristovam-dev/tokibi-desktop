import { dueCount, dueLabel, localDay, openTasksByUrgency, setTaskDone, type TaskItem } from "./tasks-store";
import type { AreaBody, AreaContext } from "./bar-widgets";
import { allDone, clampStyle, FIT_LINE, fitText, h, icon, ring, track } from "./area-face-kit";

/** Desenho dos widgets de Tarefas, igual ao Catálogo aprovado. */

/** Cor do progresso e do visto das tarefas feitas. */
const DONE_COLOR = "#6fd39b";

/**
 * Bolinha da tarefa: vazia quando aberta, verde com o visto quando feita.
 * @param done Se a tarefa está feita.
 * @param size Lado, em pixels.
 */
function mark(done: boolean, size: number): HTMLElement {
  return h("i", { c: done ? "f-mark done" : "f-mark", s: `width:${size}px;height:${size}px` }, done && icon("check", Math.round(size * 0.66)));
}

/**
 * Próxima tarefa: a aberta mais urgente da página Rotinas, com o prazo no alto e a bolinha (que marca como feita) ao lado do título, em até duas linhas (2×1).
 * @param context Fontes de dados.
 */
function nextTaskFace({ feeds }: AreaContext): AreaBody {
  const today = localDay();
  const next = openTasksByUrgency(feeds.tasks())[0];
  return {
    key: next ? `${next.id}|${next.title}|${next.day}|${today}` : `vazio|${feeds.tasks().length}`,
    label: next ? `Próxima tarefa: ${next.title}, ${dueLabel(next.day, today)}.` : "Próxima tarefa: nenhuma aberta.",
    render(root) {
      if (!next) {
        root.append(h("div", { s: "display:flex;gap:14px;align-items:center;height:100%" }, mark(true, 44), h("div", undefined, h("div", { s: "font-size:20px;font-weight:650" }, "Tudo em dia"), h("div", { c: "f-sub", s: "font-size:12.5px;margin-top:4px" }, feeds.tasks().length ? "Nenhuma tarefa aberta" : "Clique para criar tarefas"))));
        return;
      }
      const check = h("button", { c: "f-markbtn", title: "Marcar como feita" }, mark(false, 28));
      check.type = "button";
      check.setAttribute("aria-label", `Marcar como feita: ${next.title}`);
      check.addEventListener("click", (event) => {
        event.stopPropagation();
        void setTaskDone(next.id, true);
      });
      const size = fitText(next.title, [22, 20, 18, 16.5], { width: 172, height: 56, weight: 650, lines: 2 }) ?? 16.5;
      root.append(h("div", "f-fill",
        h("div", "f-row", h("span", "f-t", "Próxima tarefa"), h("span", { c: "f-chip", s: `font-size:11.5px${next.day < today ? ";background:#ef4b44;color:#fff" : ""}` }, dueLabel(next.day, today))),
        h("div", { s: "display:flex;flex:1;gap:12px;align-items:center;min-width:0;margin-top:4px" }, check, h("div", { s: `min-width:0;font-weight:650;overflow-wrap:anywhere;${clampStyle(size, 2)}` }, next.title)),
      ));
    },
  };
}

/** Altura útil da Lista de tarefas, em pixels, com 2 e com 3 células de altura. */
const LIST_HEIGHT = { short: 214, tall: 344 } as const;

/**
 * Topo da Lista de tarefas. Com poucas tarefas, um anel grande ocupa o espaço que sobraria; com muitas, só o título e uma barra.
 * @param done Tarefas feitas hoje.
 * @param total Tarefas de hoje e atrasadas.
 * @param ringSize Lado do anel, em pixels; `0` usa a barra.
 */
function listHeader(done: number, total: number, ringSize: number): HTMLElement {
  const percent = (done / total) * 100;
  const left = total - done;
  const status = left === 0 ? "Tudo feito" : left === 1 ? "1 aberta" : `${left} abertas`;
  if (ringSize === 0) {
    return h("div", undefined, h("div", "f-row", h("span", "f-t", "Hoje"), h("span", { s: "font-size:13px;font-weight:650" }, `${done} de ${total}`)), track(percent, DONE_COLOR, "margin-top:9px"));
  }
  const dial = ring(percent, DONE_COLOR, ringSize, Math.round(ringSize * 0.27), `${done}/${total}`, { thick: Math.round(ringSize * 0.1) });
  if (ringSize > 100) return h("div", { s: "display:grid;justify-items:center;gap:12px" }, dial, h("div", { s: "font-size:18px;font-weight:650" }, `Hoje · ${status}`));
  return h("div", { s: "display:flex;gap:14px;align-items:center" }, dial, h("div", { s: "min-width:0" }, h("div", { s: "font-size:20px;font-weight:650" }, "Hoje"), h("div", { c: "f-sub", s: "font-size:13px;margin-top:4px" }, status)));
}

/**
 * Lista de tarefas: quantas já estão feitas e uma linha por tarefa, que se divide pela altura do cartão; clicar numa marca ou desmarca (2×2 e 2×3).
 * @param context Tamanho e fontes de dados.
 */
function tasksFace({ feeds, h: rows }: AreaContext): AreaBody {
  const today = localDay();
  const all = feeds.tasks();
  const tall = rows >= 3;
  // Atrasadas e de hoje: as abertas primeiro, depois as já feitas hoje.
  const late = all.filter((task) => !task.done && task.day <= today);
  const finished = all.filter((task) => task.done && task.day === today);
  const total = late.length + finished.length;
  const shown: TaskItem[] = [...late, ...finished].slice(0, tall ? 10 : 5);
  return {
    key: `${rows}|${today}|${finished.length}/${total}|${shown.map((task) => `${task.id}:${task.done ? 1 : 0}:${task.title}`).join("\n")}`,
    label: "Lista de tarefas",
    render(root) {
      if (shown.length === 0) {
        root.append(allDone(all.length === 0 ? "Clique para criar tarefas em Rotinas" : "Tudo em dia hoje", tall ? 88 : 64, all.length > 0));
        return;
      }
      const count = shown.length;
      const ringSize = tall ? (count <= 2 ? 156 : count <= 4 ? 108 : count <= 7 ? 72 : 0) : count <= 3 ? 60 : 0;
      const header = ringSize === 0 ? 30 : ringSize > 100 ? ringSize + 34 : ringSize;
      // Altura de cada linha e a maior letra em que todos os títulos cabem nela.
      const room = Math.floor(((tall ? LIST_HEIGHT.tall : LIST_HEIGHT.short) - header - 8) / count);
      const smallest = room >= 40 ? 14.5 : 13.5;
      const sizes = [24, 21.5, 19, 17, 15.5, 14.5, 13.5].filter((size) => size >= smallest && size <= Math.max(smallest, room >= 90 ? 24 : Math.min(19, room * 0.46)));
      const markSize = room >= 90 ? 28 : room >= 40 ? 22 : 18;
      const tag = (task: TaskItem): boolean => !task.done && task.day < today;
      // Com altura de sobra, "atrasada" vai para baixo do título e deixa a largura toda para ele.
      const under = room >= 60;
      const size = sizes.find((candidate) => shown.every((task) => fitText(task.title, [candidate], { width: 214 - markSize - 10 - (tag(task) && !under ? 58 : 0), height: room - 8 - (tag(task) && under ? 16 : 0), weight: 500 }) !== undefined)) ?? smallest;
      root.append(h("div", { s: "display:flex;flex-direction:column;gap:8px;height:100%" },
        listHeader(finished.length, total, ringSize),
        h("div", { s: "display:grid;flex:1;grid-auto-rows:minmax(0,1fr);min-height:0" }, ...shown.map((task) => {
          const overdue = tag(task) && h("small", { s: "display:block;font-size:11.5px;line-height:16px;font-weight:600;color:var(--f-late);white-space:nowrap" }, "atrasada");
          const lines = Math.floor((room - 8 - (overdue && under ? 16 : 0)) / (size * FIT_LINE));
          const title = h("span", { s: `flex:1;min-width:0;overflow-wrap:anywhere;text-wrap:pretty;${clampStyle(size, lines)}` }, task.title);
          const row = h("button", { c: task.done ? "f-check done" : "f-check", title: task.title },
            mark(task.done, markSize),
            under && overdue ? h("span", { s: "flex:1;min-width:0" }, title, overdue) : title,
            !under && overdue,
          );
          row.type = "button";
          row.setAttribute("aria-pressed", String(task.done));
          row.addEventListener("click", (event) => {
            event.stopPropagation();
            void setTaskDone(task.id, !task.done);
          });
          return row;
        })),
      ));
    },
  };
}

/**
 * Contagem: o número grande de tarefas abertas hoje (e atrasadas) e a legenda embaixo; sem nenhuma, um visto (1×1).
 * @param context Fontes de dados.
 */
function counterFace({ feeds }: AreaContext): AreaBody {
  const open = dueCount(feeds.tasks(), localDay());
  return {
    key: String(open),
    label: open === 0 ? "Tarefas: tudo em dia." : `Tarefas abertas hoje: ${open}.`,
    render(root) {
      if (open === 0) {
        root.append(allDone("Em dia", 50));
        return;
      }
      root.append(h("div", { s: "display:grid;justify-items:center;align-content:center;height:100%;gap:5px" },
        h("div", { c: "f-num", s: `font-size:${open > 99 ? 42 : 62}px` }, String(open)),
        h("div", { c: "f-sub", s: "font-size:13px;font-weight:600;white-space:nowrap" }, open === 1 ? "tarefa" : "tarefas"),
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
