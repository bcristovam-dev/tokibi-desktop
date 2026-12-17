import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

/** Parte do estado consultado apenas para indicar o provedor e recuperar a execução ativa. */
interface AgentHostStatus {
  sidecarFound: boolean;
  authReady: boolean;
  provider: string;
  modelId: string;
  activeTaskId: string | null;
  activePhase: string;
}

/** Pedido do Core que identifica o passo exato aguardando uma decisão. */
interface AgentApproval {
  taskId: string;
  stepId: string;
  tool: string;
  preview: string;
}

const ACTIVE_PHASES = new Set(["acting", "thinking", "awaiting_approval"]);

/** Conecta a tela Rotinas à mesma execução do Windows-Use usada nos Notches.
 * @param view Região de Rotinas que contém o formulário e o retorno da execução.
 * @returns Função para consultar o provedor e o estado atual ao abrir a tela.
 */
export function setupRoutinesAgent(view: HTMLElement): () => void {
  const provider = view.querySelector<HTMLElement>("#routine-agent-provider")!;
  const form = view.querySelector<HTMLFormElement>("#routine-agent-form")!;
  const prompt = view.querySelector<HTMLTextAreaElement>("#routine-agent-prompt")!;
  const mode = view.querySelector<HTMLSelectElement>("#routine-agent-mode")!;
  const send = view.querySelector<HTMLButtonElement>("#routine-agent-send")!;
  const stop = view.querySelector<HTMLButtonElement>("#routine-agent-stop")!;
  const status = view.querySelector<HTMLElement>("#routine-agent-status")!;
  const answer = view.querySelector<HTMLElement>("#routine-agent-answer")!;
  const approval = view.querySelector<HTMLElement>("#routine-agent-approval")!;
  const preview = view.querySelector<HTMLElement>("#routine-agent-preview")!;
  const deny = view.querySelector<HTMLButtonElement>("#routine-approval-deny")!;
  const allow = view.querySelector<HTMLButtonElement>("#routine-approval-allow")!;
  let ready = false;
  let pending = false;
  let activeTaskId: string | null = null;
  let request: AgentApproval | null = null;
  let statusRevision = 0;
  let refreshRevision = 0;

  /** Sincroniza os comandos disponíveis com a tarefa e o pedido de aprovação do Core. */
  function renderControls(): void {
    send.disabled = !ready || pending || activeTaskId !== null;
    stop.hidden = activeTaskId === null;
    stop.disabled = pending;
    approval.hidden = !request;
    allow.disabled = deny.disabled = pending;
  }

  /** Mantém o estado mais recente quando eventos ao vivo chegam durante a consulta de abertura. */
  async function refresh(): Promise<void> {
    if (!isTauri()) {
      provider.textContent = "Disponível no aplicativo Windows.";
      return;
    }
    const revision = ++refreshRevision;
    const lastStatus = statusRevision;
    try {
      const host = await invoke<AgentHostStatus>("agent_host_status");
      if (revision !== refreshRevision) return;
      ready = host.authReady && host.sidecarFound;
      provider.textContent = ready
        ? [host.provider, host.modelId].filter(Boolean).join(" · ")
        : host.sidecarFound ? "Conclua a configuração do provedor em Ajustes." : "Agente indisponível nesta instalação.";
      if (lastStatus === statusRevision && !pending) {
        const previousTaskId = activeTaskId;
        activeTaskId = ACTIVE_PHASES.has(host.activePhase) ? host.activeTaskId : null;
        if (request?.taskId !== activeTaskId) request = null;
        if (activeTaskId && !request) {
          status.textContent = host.activePhase === "awaiting_approval" ? "Aguardando aprovação no Notch." : "Execução em andamento.";
        } else if (previousTaskId && !activeTaskId) {
          status.textContent = "Nenhuma execução em andamento.";
        }
      }
    } catch {
      if (revision !== refreshRevision) return;
      ready = false;
      provider.textContent = "Não foi possível consultar o Windows-Use.";
    }
    renderControls();
  }

  /** Executa uma ação por vez e informa erros devolvidos pelo Core.
   * @param action Operação iniciada por um controle da tela; a execução termina quando o IPC responde.
   */
  async function perform(action: () => Promise<void>): Promise<void> {
    if (pending) return;
    pending = true;
    renderControls();
    try {
      await action();
    } catch (error) {
      status.textContent = typeof error === "string" ? error : "Não foi possível concluir a ação.";
    } finally {
      pending = false;
      renderControls();
    }
  }

  /** Registra os eventos do agente uma vez para conservar o retorno ao sair da página e voltar. */
  async function bindEvents(): Promise<void> {
    const target = { kind: "WebviewWindow", label: "main" } as const;
    await listen<{ taskId: string; phase: string; message: string }>("agent-status", ({ payload }) => {
      statusRevision++;
      const next = ACTIVE_PHASES.has(payload.phase) ? payload.taskId : null;
      if (next && next !== activeTaskId) {
        answer.replaceChildren();
        answer.hidden = true;
      }
      activeTaskId = next;
      if (payload.phase !== "awaiting_approval" || request?.taskId !== next) request = null;
      status.textContent = payload.message;
      renderControls();
    }, { target });
    await listen<{ taskId: string; summary: string }>("agent-step", ({ payload }) => {
      if (payload.taskId === activeTaskId && !request) status.textContent = payload.summary;
    });
    await listen<{ taskId: string; chunk: string }>("agent-chat-delta", ({ payload }) => {
      if (payload.taskId !== activeTaskId) return;
      answer.textContent = payload.chunk;
      answer.hidden = false;
    });
    await listen<AgentApproval>("agent-approval-request", ({ payload }) => {
      if (payload.taskId !== activeTaskId) return;
      request = payload;
      preview.textContent = `${payload.tool}\n${payload.preview}`;
      renderControls();
    });
  }

  /** Envia a decisão explícita somente para o passo que continua apresentado nesta página.
   * @param decision Escolha feita no botão de permitir ou negar o passo.
   */
  function decide(decision: "allow" | "deny"): void {
    const current = request;
    if (!current || current.taskId !== activeTaskId) return;
    void perform(async () => {
      await invoke("agent_confirm_step", { taskId: current.taskId, stepId: current.stepId, decision });
      if (request === current) request = null;
    });
  }

  // O rascunho só sai da tela quando o usuário envia no modo selecionado.
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const text = prompt.value.trim();
    if (!ready || activeTaskId) return;
    if (!text) {
      status.textContent = "Digite uma pergunta ou tarefa antes de enviar.";
      return;
    }
    void perform(async () => {
      const revision = statusRevision;
      const taskId = await invoke<string>("agent_run", {
        mode: mode.value === "tasks" ? "tasks" : "chat",
        prompt: text,
        provider: null,
        modelId: null,
        attachments: null,
      });
      if (revision === statusRevision) activeTaskId = taskId;
    });
  });
  // Usa o mesmo comando de interrupção das duas superfícies do Notch.
  stop.addEventListener("click", () => {
    if (!activeTaskId) return;
    const taskId = activeTaskId;
    void perform(() => invoke("agent_cancel", { taskId }));
  });
  allow.addEventListener("click", () => decide("allow"));
  deny.addEventListener("click", () => decide("deny"));

  const desktop = isTauri();
  const events = desktop ? bindEvents().then(() => true, () => false) : Promise.resolve(false);
  return () => {
    void events.then((connected) => {
      if (!connected && desktop) {
        provider.textContent = "A conexão com o Windows-Use está indisponível.";
        return;
      }
      return refresh();
    });
  };
}
