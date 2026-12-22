import { changeRoutineTasks, initializeRoutineTasks, localDay, readTasks, subscribeTasks } from "../desktop-widgets/tasks-store.js";

/** Liga a lista diária à sua preferência local e permite preencher o campo do assistente por escolha explícita.
 * @param view Região de Rotinas com o formulário e o template de cada linha.
 * @param announce Publica avisos de gravação ou validação na região acessível do app.
 * @returns Função chamada ao abrir Rotinas para atualizar a data local se o dia mudou.
 */
export function setupRoutinesModule(view: HTMLElement, announce: (message: string) => void): () => void {
  const day = view.querySelector<HTMLInputElement>("#routine-date")!;
  const form = view.querySelector<HTMLFormElement>("#routine-add-form")!;
  const title = view.querySelector<HTMLInputElement>("#routine-title")!;
  const list = view.querySelector<HTMLUListElement>("#routine-tasks")!;
  const template = view.querySelector<HTMLTemplateElement>("#routine-task-template")!;
  const count = view.querySelector<HTMLElement>("#routine-count")!;
  const empty = view.querySelector<HTMLElement>("#routine-empty")!;
  const prompt = view.querySelector<HTMLTextAreaElement>("#routine-agent-prompt")!;
  let tasks = readTasks();
  let today = localDay();
  day.value = today;

  const initialized = initializeRoutineTasks().then(() => true).catch(() => {
    announce("Não foi possível abrir o armazenamento de Rotinas.");
    return false;
  });

  /** Grava `action` após abrir o armazenamento local e atualiza os dados usados na tela. */
  async function save(action: Parameters<typeof changeRoutineTasks>[0]): Promise<boolean> {
    if (!await initialized) return false;
    try {
      await changeRoutineTasks(action);
      tasks = readTasks();
      return true;
    } catch {
      announce("Não foi possível salvar suas tarefas neste dispositivo.");
      return false;
    }
  }

  /** Atualiza o progresso da data exibida após editar ou concluir uma tarefa. */
  function renderCount(): void {
    const visible = tasks.filter((task) => task.day === day.value);
    const completed = visible.filter((task) => task.done).length;
    count.textContent = visible.length ? `${completed} de ${visible.length} concluídas` : "";
    empty.hidden = visible.length > 0;
  }

  /** Monta somente as linhas do dia selecionado; os valores do usuário entram como texto. */
  function render(): void {
    const rows = document.createDocumentFragment();
    // A lista contém apenas as tarefas manuais do dia atual do seletor.
    for (const task of tasks.filter((item) => item.day === day.value)) {
      const row = template.content.firstElementChild!.cloneNode(true) as HTMLLIElement;
      row.dataset.routineTaskId = task.id;
      const check = row.querySelector<HTMLInputElement>(".routine-task-check")!;
      const input = row.querySelector<HTMLInputElement>(".routine-task-title")!;
      const assist = row.querySelector<HTMLButtonElement>(".routine-task-assist")!;
      const remove = row.querySelector<HTMLButtonElement>(".routine-task-remove")!;
      input.value = task.title;
      check.checked = task.done;
      /** Faz os controles repetidos identificarem a tarefa pelo título, inclusive após a edição. */
      function labelRow(): void {
        check.setAttribute("aria-label", `Concluir ${input.value}`);
        assist.setAttribute("aria-label", `Usar no assistente: ${input.value}`);
        remove.setAttribute("aria-label", `Remover ${input.value}`);
      }
      labelRow();

      // Reverte a marcação na tela se a tarefa não puder ser gravada.
      check.addEventListener("change", async () => {
        const done = check.checked;
        check.disabled = true;
        if (!await save({ kind: "set_done", id: task.id, done })) check.checked = !done;
        check.disabled = false;
        renderCount();
      });
      // Salva o título na confirmação e recupera o último valor gravado se a edição for inválida.
      input.addEventListener("change", async () => {
        const previous = tasks.find((item) => item.id === task.id)?.title ?? task.title;
        const value = input.value.trim();
        const saved = Boolean(value) && await save({ kind: "rename", id: task.id, title: value });
        if (input.value.trim() === value) input.value = saved ? value : previous;
        labelRow();
      });
      input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") input.blur();
      });
      // Preenche um rascunho editável; enviar ao agente continua sendo um segundo gesto.
      assist.addEventListener("click", () => {
        prompt.value = input.value;
        prompt.focus();
      });
      // Remove apenas o item escolhido e devolve o foco a um controle que continua na página.
      remove.addEventListener("click", async () => {
        if (!await save({ kind: "remove", id: task.id })) return;
        render();
        title.focus();
      });
      rows.append(row);
    }
    list.replaceChildren(rows);
    renderCount();
  }

  // O Painel e os widgets podem concluir tarefas enquanto Rotinas está aberta.
  subscribeTasks(() => {
    tasks = readTasks();
    if (!list.contains(document.activeElement)) {
      render();
      return;
    }
    const byId = new Map(tasks.map((task) => [task.id, task]));
    // Sincroniza as marcas sem retirar o foco da linha que a pessoa está usando.
    for (const row of list.querySelectorAll<HTMLElement>("[data-routine-task-id]")) {
      const current = byId.get(row.dataset.routineTaskId ?? "");
      const check = row.querySelector<HTMLInputElement>(".routine-task-check");
      if (current && check) check.checked = current.done;
    }
    renderCount();
  });

  // Reorganiza a exibição por data; limpar o seletor volta ao dia local.
  day.addEventListener("change", () => {
    if (!day.value) day.value = today;
    render();
  });
  // Cria o registro somente para o dia exibido, mantendo o rascunho se a gravação falhar.
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const value = title.value.trim();
    if (!value) {
      announce("Digite o título da tarefa.");
      title.focus();
      return;
    }
    if (!await save({ kind: "add", task: { id: crypto.randomUUID(), day: day.value || today, title: value, done: false } })) return;
    if (title.value.trim() === value) title.value = "";
    render();
    title.focus();
  });
  render();

  /** Avança o seletor se ele acompanhava o dia anterior e respeita uma data escolhida manualmente. */
  return () => {
    // Ao abrir a página, relê as tarefas: um widget pode tê-las alterado enquanto ela estava fechada.
    tasks = readTasks();
    render();
    const next = localDay();
    if (next !== today && day.value === today) {
      day.value = next;
      render();
    }
    today = next;
  };
}
