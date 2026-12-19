/** Tarefa manual da agenda local. A data usa o calendário local do usuário, no formato AAAA-MM-DD. */
interface RoutineTask {
  id: string;
  day: string;
  title: string;
  done: boolean;
}

const STORAGE_KEY = "tokibi-desktop.routines.v1";

/** Calcula a data local para o seletor, inclusive quando o dia UTC já virou. */
function localDay(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

/** Recupera os registros reconhecidos sem alterar o armazenamento ao abrir a página. */
function readTasks(): RoutineTask[] {
  try {
    const items: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]");
    if (!Array.isArray(items)) return [];
    // Conserva entradas no formato atual e descarta registros incompletos da lista visível.
    return items.filter((item): item is RoutineTask => item && typeof item.id === "string" &&
      typeof item.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.day) &&
      typeof item.title === "string" && item.title.trim().length > 0 && typeof item.done === "boolean");
  } catch {
    return [];
  }
}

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

  /** Grava primeiro para que a lista e o armazenamento concordem mesmo se o espaço local acabar.
   * @param next Cópia com a mudança proposta; passa a ser o estado atual apenas após a gravação.
   */
  function save(next: RoutineTask[]): boolean {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      tasks = next;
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

  /** Atualiza uma tarefa pelo identificador sem remontar a linha em que o usuário está digitando.
   * @param id Identificador do registro exibido.
   * @param changes Edição do texto ou do estado de conclusão.
   */
  function changeTask(id: string, changes: Partial<Pick<RoutineTask, "title" | "done">>): boolean {
    const saved = save(tasks.map((task) => task.id === id ? { ...task, ...changes } : task));
    if (saved) renderCount();
    return saved;
  }

  /** Monta somente as linhas do dia selecionado; os valores do usuário entram como texto. */
  function render(): void {
    const rows = document.createDocumentFragment();
    // A lista contém apenas as tarefas manuais do dia atual do seletor.
    for (const task of tasks.filter((item) => item.day === day.value)) {
      const row = template.content.firstElementChild!.cloneNode(true) as HTMLLIElement;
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
      check.addEventListener("change", () => {
        if (!changeTask(task.id, { done: check.checked })) check.checked = !check.checked;
      });
      // Salva o título na confirmação e recupera o último valor gravado se a edição for inválida.
      input.addEventListener("change", () => {
        const previous = tasks.find((item) => item.id === task.id)?.title ?? task.title;
        const value = input.value.trim();
        input.value = value && changeTask(task.id, { title: value }) ? value : previous;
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
      remove.addEventListener("click", () => {
        if (!save(tasks.filter((item) => item.id !== task.id))) return;
        render();
        title.focus();
      });
      rows.append(row);
    }
    list.replaceChildren(rows);
    renderCount();
  }

  // Os widgets de tarefas também marcam "feito"; quando outra janela grava, relê a lista para não sobrescrevê-la depois.
  window.addEventListener("storage", (event) => {
    if (event.key !== null && event.key !== STORAGE_KEY) return;
    tasks = readTasks();
    // Se o usuário está editando uma linha, mantém a tela como está e só atualiza os dados.
    if (list.contains(document.activeElement)) return;
    render();
  });

  // Reorganiza a exibição por data; limpar o seletor volta ao dia local.
  day.addEventListener("change", () => {
    if (!day.value) day.value = today;
    render();
  });
  // Cria o registro somente para o dia exibido, mantendo o rascunho se a gravação falhar.
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const value = title.value.trim();
    if (!value) {
      announce("Digite o título da tarefa.");
      title.focus();
      return;
    }
    if (!save([...tasks, { id: crypto.randomUUID(), day: day.value || today, title: value, done: false }])) return;
    title.value = "";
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
