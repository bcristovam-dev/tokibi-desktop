import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

/** Leitura e alterações das tarefas de Rotinas compartilhadas pelos widgets do Tokibi. */

/** Tarefa da agenda local. `day` usa o calendário local do usuário, no formato AAAA-MM-DD. */
export interface TaskItem {
  id: string;
  day: string;
  title: string;
  done: boolean;
}

/** Mesma chave usada por `routines-module.ts`. */
const STORAGE_KEY = "tokibi-desktop.routines.v1";
/** Alterações pontuais. Só Rotinas pode cadastrar, renomear ou remover itens. */
type RoutineAction = { kind: "read" }
  | { kind: "import"; tasks: TaskItem[] }
  | { kind: "add"; task: TaskItem }
  | { kind: "rename"; id: string; title: string }
  | { kind: "set_done"; id: string; done: boolean }
  | { kind: "remove"; id: string };

/** Última lista confirmada pelo host, com a revisão que ordena eventos e respostas. */
interface RoutineView { revision: number; tasks: TaskItem[] }
let current: RoutineView | undefined;
let listenerHandle: Promise<UnlistenFn> | undefined;

/**
 * Data local no formato AAAA-MM-DD.
 * @param now Instante a converter; o padrão é agora.
 */
export function localDay(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

/**
 * Converte o texto guardado em tarefas válidas, descartando registros incompletos.
 * @param raw Conteúdo bruto do armazenamento, ou `null` se não existir.
 */
function parseTasks(raw: string | null): TaskItem[] {
  try {
    const items: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(items)) return [];
    const tasks: TaskItem[] = [];
    // Mantém só entradas completas, no mesmo formato que a página Rotinas grava.
    for (const entry of items) {
      if (!entry || typeof entry !== "object") continue;
      const value = entry as Record<string, unknown>;
      if (typeof value.id !== "string" || typeof value.day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value.day)) continue;
      if (typeof value.title !== "string" || value.title.trim().length === 0 || typeof value.done !== "boolean") continue;
      tasks.push({ id: value.id, day: value.day, title: value.title, done: value.done });
    }
    return tasks;
  } catch {
    return [];
  }
}

/** Lê as tarefas atuais; vazio se o armazenamento não estiver disponível. */
function readLegacyTasks(): TaskItem[] {
  try {
    return parseTasks(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return [];
  }
}

/** Lê a projeção local das tarefas, ou a lista antiga enquanto o host inicia. */
export function readTasks(): TaskItem[] { return current?.tasks ?? readLegacyTasks(); }

/** Quem quer saber de mudanças nas tarefas desta janela. */
const listeners = new Set<() => void>();

/** Avisa os interessados de que as tarefas mudaram. */
function notify(): void {
  // Alcança somente os widgets e telas que ainda usam a lista na janela atual.
  for (const listener of listeners) listener();
}

/** Aplica `view` se for mais recente que a visão já recebida nesta janela. */
function acceptTasks(view: RoutineView): void {
  if ((!current || view.revision > current.revision) && (view.revision > 0 || readLegacyTasks().length === 0)) {
    current = view;
    notify();
  }
}

/** Importa uma vez as tarefas locais do app anterior. O host continua dono das gravações seguintes. */
export async function initializeRoutineTasks(): Promise<void> {
  if (isTauri()) acceptTasks(await invoke<RoutineView>("panel_routines", { action: { kind: "import", tasks: readLegacyTasks() } }));
}

/** Grava a alteração `action` e publica a lista confirmada somente após sucesso. */
export async function changeRoutineTasks(action: Exclude<RoutineAction, { kind: "read" | "import" }>): Promise<void> {
  if (isTauri()) {
    acceptTasks(await invoke<RoutineView>("panel_routines", { action }));
    return;
  }
  // A execução no navegador de desenvolvimento usa a lista local sem depender do host nativo.
  const tasks = readLegacyTasks();
  if (action.kind === "add") tasks.push(action.task);
  else {
    const index = tasks.findIndex((item) => item.id === action.id);
    const task = tasks[index];
    if (!task) throw new Error("panel_task_unavailable");
    if (action.kind === "rename") task.title = action.title;
    if (action.kind === "set_done") task.done = action.done;
    if (action.kind === "remove") tasks.splice(index, 1);
  }
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  notify();
}

/** Marca `id` com o estado desejado `done` e informa se a gravação foi aceita. */
export async function setTaskDone(id: string, done: boolean): Promise<boolean> {
  try {
    await changeRoutineTasks({ kind: "set_done", id, done });
    return true;
  } catch {
    return false;
  }
}

/** Reage a uma gravação no navegador que alterou o armazenamento de Rotinas. */
function onStorage(event: StorageEvent): void {
  if (event.key === null || event.key === STORAGE_KEY) notify();
}

/** Registra `listener` na assinatura compartilhada da janela e devolve sua função de cancelamento. */
export function subscribeTasks(listener: () => void): () => void {
  listeners.add(listener);
  if (isTauri() && !listenerHandle) {
    const handle = listen<RoutineView>("panel-routines-changed", (event) => acceptTasks(event.payload));
    listenerHandle = handle;
    void handle.then(async () => {
      if (listenerHandle === handle) acceptTasks(await invoke<RoutineView>("panel_routines", { action: { kind: "read" } }));
    }).catch(() => { });
  } else if (!isTauri() && listeners.size === 1) window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    window.removeEventListener("storage", onStorage);
    const handle = listenerHandle;
    listenerHandle = undefined;
    void handle?.then((stop) => stop()).catch(() => { });
  };
}

/**
 * Tarefas abertas mais urgentes primeiro: as atrasadas, depois as de hoje e as futuras, mantendo a ordem de criação em cada dia.
 * @param tasks Todas as tarefas.
 */
export function openTasksByUrgency(tasks: TaskItem[]): TaskItem[] {
  return tasks
    .map((task, index) => ({ task, index }))
    .filter(({ task }) => !task.done)
    .sort((a, b) => (a.task.day === b.task.day ? a.index - b.index : a.task.day < b.task.day ? -1 : 1))
    .map(({ task }) => task);
}

/**
 * Quantas tarefas abertas pedem atenção agora (as de hoje e as atrasadas).
 * @param tasks Todas as tarefas.
 * @param today Data local de hoje (AAAA-MM-DD).
 */
export function dueCount(tasks: TaskItem[], today: string): number {
  return tasks.filter((task) => !task.done && task.day <= today).length;
}

/**
 * Texto do prazo de uma tarefa: atrasada, hoje, amanhã ou dia/mês.
 * @param day Dia da tarefa (AAAA-MM-DD).
 * @param today Data local de hoje (AAAA-MM-DD).
 */
export function dueLabel(day: string, today: string): string {
  if (day < today) return "atrasada";
  if (day === today) return "hoje";
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (day === localDay(tomorrow)) return "amanhã";
  return `${day.slice(8, 10)}/${day.slice(5, 7)}`;
}
