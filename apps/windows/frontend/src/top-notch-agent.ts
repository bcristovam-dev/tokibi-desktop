import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { TaskbarAgentActivity } from "./notch-media";

/** Sugestão devolvida pelo cache ranqueado no Core Rust. */
interface RankedSuggestion {
  id: string;
  mode: string;
  slotKind: string;
  title: string;
  prompt: string;
  icon: string;
  requiresConfirmation: boolean;
}

/** Resposta de sugestões do Core Rust para exibição no painel Rotinas · IA. */
interface RankedSuggestionsReply {
  stage: string;
  timeWindow: string;
  activeApp: string | null;
  suggestions: RankedSuggestion[];
}

/** Atalho fixado de 1 clique salvo no Core Rust. */
interface PinnedRoutine {
  id: string;
  label: string;
  prompt: string;
}

/** Estado resumido do host Python retornado pelo Core Rust. */
interface AgentHostStatus {
  sidecarFound: boolean;
  sidecarKind: string;
  apiKeyConfigured: boolean;
  authMode: string;
  authReady: boolean;
  activePhase: string;
  activeTaskId: string | null;
  hotkey: string;
  provider: string;
  modelId: string;
}

/** Opções da ponte entre uma superfície do Notch (superior ou barra) e o agente do Core Rust. */
export interface TopNotchAgentOptions {
  enabled: () => boolean;
  canAcceptCommands?: () => boolean;
  onHotkeyOpen?: () => void;
  onAgentActivity?: (activity: TaskbarAgentActivity | null) => void;
}

/** Remove prefixos técnicos de erro antes de exibir status curtos na cápsula da barra. */
function cleanAgentMessage(raw: string): string {
  return raw.replace(/^[a-z0-9_]+:/i, "").trim() || "Tokibi · pronto";
}

/**
 * Conecta o iframe isolado do Notch (Top Notch ou Taskbar Notch) aos comandos do agente Windows-Use no Core Rust.
 * @param frame Iframe de origem opaca que hospeda o documento do Notch.
 * @param config Callback booleano legado ou objeto completo com callbacks da superfície.
 * @param onHotkeyOpen Callback opcional mantido para chamadas posicionais.
 */
export function setupTopNotchAgent(
  frame: HTMLIFrameElement,
  config: (() => boolean) | TopNotchAgentOptions,
  onHotkeyOpen?: () => void,
): void {
  const options: TopNotchAgentOptions = typeof config === "function"
    ? { enabled: config, onHotkeyOpen }
    : config;
  const isEnabled = options.enabled;
  const canCommand = options.canAcceptCommands ?? isEnabled;
  let activeTaskId: string | null = null;
  let activePhase: TaskbarAgentActivity["phase"] | "idle" = "idle";
  let capsuleResetTimer = 0;

  /**
   * Encaminha somente dados já normalizados pelo Core ao documento isolado do iframe.
   * @param type Identificador da mensagem esperada pelo script interno do Notch.
   * @param payload Dados de estado, sugestões ou resposta de chat.
   */
  function send(type: string, payload: object): void {
    frame.contentWindow?.postMessage({ type, ...payload }, "*");
  }

  /** Consulta sugestões ranqueadas, atalhos fixados e status do host para sincronizar o painel. */
  async function refreshState(): Promise<void> {
    if (!isEnabled()) return;
    try {
      const [suggestions, pinned, hostStatus] = await Promise.all([
        invoke<RankedSuggestionsReply>("agent_suggestions", { activeAppHint: null }),
        invoke<PinnedRoutine[]>("agent_pinned_list"),
        invoke<AgentHostStatus>("agent_host_status"),
      ]);
      send("tokibi-agent-state", { suggestions, pinned, hostStatus });
    } catch {
      // Mantém estado local de reserva quando o Core não puder responder nesta superfície.
    }
  }

  /** Assina eventos emitidos pelo Core Rust em tempo real para o rótulo desta janela. */
  async function bindEvents(): Promise<void> {
    try {
      const target = { kind: "WebviewWindow", label: getCurrentWindow().label } as const;
      await listen<{ taskId: string; phase: string; message: string }>("agent-status", ({ payload }) => {
        if (!isEnabled()) return;
        const msg = cleanAgentMessage(String(payload.message || ""));
        window.clearTimeout(capsuleResetTimer);
        if (payload.phase === "done" || payload.phase === "cancelled" || payload.phase === "error") {
          activeTaskId = null;
          activePhase = payload.phase;
          options.onAgentActivity?.({
            phase: payload.phase,
            heading: payload.phase === "done" ? "Tokibi · Concluído" : payload.phase === "cancelled" ? "Tokibi · Parado" : "Tokibi · Atenção",
            summary: msg,
          });
          capsuleResetTimer = window.setTimeout(() => {
            activePhase = "idle";
            options.onAgentActivity?.(null);
          }, 3_800);
          void refreshState();
        } else if (payload.phase === "acting" || payload.phase === "thinking" || payload.phase === "awaiting_approval") {
          activeTaskId = payload.taskId || activeTaskId;
          activePhase = payload.phase;
          options.onAgentActivity?.({
            phase: payload.phase,
            heading: payload.phase === "awaiting_approval" ? "Confirmar ação" : "Windows-Use",
            summary: msg,
          });
        }
        send("tokibi-agent-status", payload);
      }, { target });

      await listen<{ taskId: string; summary: string; tool: string; index: number }>("agent-step", ({ payload }) => {
        if (!isEnabled()) return;
        send("tokibi-agent-step", payload);
        if (activePhase === "acting" || activePhase === "thinking") {
          options.onAgentActivity?.({
            phase: activePhase,
            heading: "Windows-Use",
            summary: payload.summary || "Executando...",
          });
        }
      });

      await listen<{ taskId: string; stepId: string; tool: string; riskLevel: string; preview: string }>(
        "agent-approval-request",
        ({ payload }) => {
          if (!isEnabled()) return;
          activePhase = "awaiting_approval";
          options.onAgentActivity?.({
            phase: "awaiting_approval",
            heading: "Confirmar ação",
            summary: `${payload.tool}: ${payload.preview}`,
          });
          send("tokibi-agent-approval", payload);
        },
      );

      await listen<{ taskId: string; chunk: string; done: boolean }>("agent-chat-delta", ({ payload }) => {
        if (!isEnabled()) return;
        send("tokibi-agent-chat", payload);
      });

      await listen("agent-suggestions-updated", () => {
        void refreshState();
      });

      await listen("agent-hotkey-open", () => {
        if (!isEnabled()) return;
        options.onHotkeyOpen?.();
        void refreshState();
        send("tokibi-agent-focus-input", {});
      }, { target });
    } catch {
      // Ignora erro de assinatura quando executado fora do Tauri (ex.: preview em navegador).
    }
  }

  // Valida origem opaca e origem da janela do iframe antes de acionar comandos IPC.
  window.addEventListener("message", (event) => {
    if (event.source !== frame.contentWindow || event.origin !== "null" || !isEnabled()) return;
    const message = event.data;
    if (!message || typeof message.type !== "string") return;

    if (message.type === "tokibi-top-notch-ready" || message.type === "tokibi-agent-refresh") {
      void refreshState();
      return;
    }

    if (!canCommand()) return;

    if (message.type === "tokibi-agent-open-routines") {
      void invoke("agent_open_routines").catch(() => {
        send("tokibi-agent-status", { taskId: "", phase: "error", message: "Não foi possível abrir Rotinas." });
      });
      return;
    }

    if (message.type === "tokibi-agent-focus") {
      void invoke("top_notch_agent_focus", { focused: Boolean(message.focused) }).catch(() => {});
      return;
    }

    if (message.type === "tokibi-agent-feedback") {
      if (typeof message.suggestionId === "string" && (message.action === "accepted" || message.action === "dismissed")) {
        void invoke("agent_suggestion_feedback", {
          suggestionId: message.suggestionId,
          action: message.action,
        }).then(() => refreshState()).catch(() => {});
      }
      return;
    }

    if (message.type === "tokibi-agent-pin") {
      if (typeof message.label === "string" && typeof message.prompt === "string") {
        void invoke("agent_pinned_upsert", { label: message.label, prompt: message.prompt })
          .then(() => refreshState())
          .catch(() => {});
      }
      return;
    }

    if (message.type === "tokibi-agent-run") {
      const mode = message.mode === "chat" ? "chat" : "tasks";
      const prompt = typeof message.prompt === "string" ? message.prompt : "";
      const provider = typeof message.provider === "string" ? message.provider : undefined;
      const modelId = typeof message.modelId === "string" ? message.modelId : undefined;
      void invoke<string>("agent_run", {
        mode,
        prompt,
        provider: provider ?? null,
        modelId: modelId ?? null,
        attachments: null,
      }).then((taskId) => {
        activeTaskId = taskId;
      }).catch((error: unknown) => {
        const text = typeof error === "string" ? error : "Não foi possível iniciar o Windows-Use.";
        send("tokibi-agent-status", { taskId: "", phase: "error", message: text });
      });
      return;
    }

    if (message.type === "tokibi-agent-cancel") {
      void invoke("agent_cancel", { taskId: activeTaskId ?? "" }).catch(() => {});
      return;
    }

    if (message.type === "tokibi-agent-confirm") {
      if (typeof message.taskId === "string" && typeof message.stepId === "string" &&
          (message.decision === "allow" || message.decision === "deny")) {
        void invoke("agent_confirm_step", {
          taskId: message.taskId,
          stepId: message.stepId,
          decision: message.decision,
        }).catch(() => {});
      }
    }
  });

  void bindEvents();
}
