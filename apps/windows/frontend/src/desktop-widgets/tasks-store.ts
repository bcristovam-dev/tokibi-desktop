/**
 * Leitura e marcação das tarefas da página Rotinas, que os widgets de tarefas mostram.
 * As tarefas ficam no armazenamento local do app (mesma chave da página Rotinas); aqui só se lê e se troca o "feito".
 */

/** Tarefa da agenda local. `day` usa o calendário local do usuário, no formato AAAA-MM-DD. */
export interface TaskItem {
  id: string;
  day: string;
  title: string;
  done: boolean;
}

/** Mesma chave usada por `routines-module.ts`. */
const STORAGE_KEY = "tokibi-desktop.routines.v1";
/** De quanto em quanto tempo o armazenamento é conferido, caso o aviso de mudança entre janelas não chegue. */
const POLL_MS = 5_000;
/** Tamanho máximo do título que o widget guarda em memória. */
const TITLE_LIMIT = 80;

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
export function parseTasks(raw: string | null): TaskItem[] {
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
      tasks.push({ id: value.id, day: value.day, title: value.title.trim().slice(0, TITLE_LIMIT), done: value.done });
    }
    return tasks;
  } catch {
    return [];
  }
}

/** Lê as tarefas atuais; vazio se o armazenamento não estiver disponível. */
export function readTasks(): TaskItem[] {
  try {
    return parseTasks(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return [];
  }
}

/** Quem quer saber de mudanças nas tarefas desta janela. */
const listeners = new Set<() => void>();

/** Avisa os interessados de que as tarefas mudaram. */
function notify(): void {
  for (const listener of listeners) listener();
}

/**
 * Inverte o "feito" de uma tarefa, preservando todos os outros registros exatamente como estavam.
 * @param id Identificador da tarefa, como listado pelo widget.
 * @returns `true` se gravou; `false` se a tarefa não existe mais ou o armazenamento recusou.
 */
export function toggleTask(id: string): boolean {
  try {
    const items: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]");
    if (!Array.isArray(items)) return false;
    let changed = false;
    // Lê de novo antes de gravar para não apagar mudanças feitas em outra janela.
    const next = items.map((entry: unknown) => {
      if (entry && typeof entry === "object" && (entry as Record<string, unknown>).id === id && typeof (entry as Record<string, unknown>).done === "boolean") {
        changed = true;
        return { ...(entry as Record<string, unknown>), done: !(entry as Record<string, unknown>).done };
      }
      return entry;
    });
    if (!changed) return false;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    notify();
    return true;
  } catch {
    return false;
  }
}

/**
 * Passa a receber avisos quando as tarefas mudam (nesta janela, em outra ou por conferência periódica).
 * A conferência só roda com a janela visível e só enquanto houver quem escute.
 * @param listener Chamado depois de cada mudança.
 * @returns Função que cancela a assinatura.
 */
export function subscribeTasks(listener: () => void): () => void {
  listeners.add(listener);
  let last = "";
  try {
    last = window.localStorage.getItem(STORAGE_KEY) ?? "";
  } catch {
    last = "";
  }
  /** Compara o conteúdo atual com o último visto e avisa se mudou. */
  const check = (): void => {
    if (document.hidden) return;
    let current = "";
    try {
      current = window.localStorage.getItem(STORAGE_KEY) ?? "";
    } catch {
      return;
    }
    if (current !== last) {
      last = current;
      listener();
    }
  };
  /** Reage ao aviso de mudança vindo de outra janela do app. */
  const onStorage = (event: StorageEvent): void => {
    if (event.key === null || event.key === STORAGE_KEY) check();
  };
  window.addEventListener("storage", onStorage);
  const timer = window.setInterval(check, POLL_MS);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
    window.clearInterval(timer);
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
