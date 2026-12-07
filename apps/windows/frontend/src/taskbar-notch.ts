import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { DEFAULT_NOTCH_PREFERENCES, type NotchPreferences } from "./notch-settings";
import { mountTopNotchFrame, TASKBAR_NOTCH_FRAME_WIDTH } from "./top-notch-content";
import { createTaskbarCapsule, parseMediaSnapshot, parseMediaWave, type TopNotchMediaSnapshot } from "./notch-media";
import { setupTopNotchWeather } from "./top-notch-weather";
import { setupTopNotchAgent } from "./top-notch-agent";

/** Ajustes do Notch que a janela principal aplica à barra. */
type Preferences = Pick<NotchPreferences, "bottomEnabled" | "bottomMode" | "bottomPosition" | "initialModule">;

/**
 * Acopla o resumo de mídia do Windows ao mesmo painel usado pelo Top Notch.
 * @param host Faixa que contém os controles e o painel.
 * @param tools Grupo de atalhos posicionado no vão dos controles do Explorer.
 * @param splitHost Contêiner central usado quando o widget divide os ícones em Enseada ou Obsidiana.
 * @param queueLayout Solicita atualização da região clicável da janela nativa.
 */
export function mountTaskbarNotch(
  host: HTMLElement,
  tools: HTMLElement,
  splitHost: HTMLElement,
  queueLayout: () => void,
) {
  const capsule = createTaskbarCapsule("taskbar-live-notch-panel");
  const { slot, trigger } = capsule;
  slot.hidden = true;
  tools.prepend(slot);

  const frame = document.createElement("iframe");
  frame.id = "taskbar-live-notch-panel";
  frame.className = "taskbar-live-notch-panel";
  frame.title = "Painel do Notch da barra de tarefas";
  frame.setAttribute("sandbox", "allow-scripts");
  frame.hidden = true;
  host.append(frame);

  let preferences: Preferences = DEFAULT_NOTCH_PREFERENCES;
  let media: TopNotchMediaSnapshot | undefined;
  let started = false;
  let pinned = false;
  let closeTimer = 0;
  let viewportWidth = 0;
  let panelWidth = TASKBAR_NOTCH_FRAME_WIDTH;
  let panelHeight = 360;
  /** Ancora o painel à cápsula com a largura e altura naturais do módulo ativo. */
  function positionPanel(): void {
    const lateral = host.dataset.edge === "left" || host.dataset.edge === "right";
    const anchor = slot.getBoundingClientRect();
    if (lateral) {
      const height = Math.min(panelHeight, window.innerHeight - 12);
      frame.style.width = `${Math.max(0, Math.min(panelWidth, window.innerWidth - host.offsetWidth - 12))}px`;
      frame.style.setProperty("--taskbar-panel-height", `${Math.max(0, height)}px`);
      frame.style.left = "";
      frame.style.top = `${Math.max(6, Math.min(anchor.top + (anchor.height - height) / 2, window.innerHeight - height - 6))}px`;
      return;
    }
    const width = Math.max(0, Math.min(panelWidth, viewportWidth - 12));
    frame.style.width = `${width}px`;
    frame.style.setProperty("--taskbar-panel-height", `${panelHeight}px`);
    frame.style.top = "";
    const center = anchor.left + anchor.width / 2;
    frame.style.left = `${Math.max(6, Math.min(center - width / 2, viewportWidth - width - 6))}px`;
  }

  const configurePanel = mountTopNotchFrame(frame, (layout) => {
    if (layout.state !== "open") {
      setOpen(false);
      return;
    }
    panelWidth = layout.width;
    panelHeight = layout.height;
    positionPanel();
    queueLayout();
  }, { onReady: sendMedia, taskbar: true });
  setupTopNotchWeather(frame, () => !frame.hidden);
  setupTopNotchAgent(frame, {
    enabled: () => preferences.bottomEnabled,
    canAcceptCommands: () => !frame.hidden,
    onAgentActivity: (activity) => {
      capsule.setAgentActivity(activity);
      // Quando um passo sensível exige aprovação humana com o painel recolhido, abre o painel da barra.
      if (activity?.phase === "awaiting_approval" && preferences.bottomEnabled && frame.hidden) {
        pinned = true;
        setOpen(true);
      }
    },
  });

  /** Reenvia a última leitura validada ao iframe após configuração ou atualização. */
  function sendMedia(): void {
    if (media) frame.contentWindow?.postMessage({ type: "tokibi-top-notch-media", payload: media }, "*");
  }

  /** Aplica visibilidade e módulo inicial, inclusive quando a primeira abertura ocorre após a configuração. */
  function configure(): void {
    const { initialModule } = preferences;
    const selection = {
      enabled: !frame.hidden,
      presentation: "open" as const,
      module: initialModule === "developer" ? "dev" : initialModule,
    };
    // O painel compartilhado aplica o módulo apenas quando a preferência muda.
    configurePanel(selection);
    if (selection.enabled) sendMedia();
  }

  /** Aplica `open` à área visível, incluindo o painel no recorte apenas enquanto estiver aberto. */
  function setOpen(open: boolean): void {
    window.clearTimeout(closeTimer);
    if (!open) pinned = false;
    if (frame.hidden === !open) return;
    frame.hidden = !open;
    capsule.setExpanded(open);
    configure();
    queueLayout();
  }

  /** Cancela o fechamento temporário ao entrar no painel ou no atalho. */
  function keepOpen(): void {
    window.clearTimeout(closeTimer);
  }

  /** Dá tempo para o ponteiro atravessar a folga entre a faixa e o painel. */
  function scheduleClose(): void {
    keepOpen();
    if (!pinned) closeTimer = window.setTimeout(() => setOpen(false), 300);
  }

  /** Atualiza o resumo, o nome da origem, a capa do álbum e o letreiro sem reiniciar a animação a cada segundo. */
  function receiveMedia(raw: unknown): void {
    const next = parseMediaSnapshot(raw);
    if (!next || next.revision <= (media?.revision ?? -1)) return;
    media = next;
    sendMedia();
    capsule.update(next);
  }

  /** Assina a mídia pelo rótulo da barra antes de ler o snapshot inicial. */
  async function startMedia(): Promise<void> {
    try {
      const target = { kind: "WebviewWindow", label: getCurrentWindow().label } as const;
      await listen<unknown>("top-notch-media", ({ payload }) => receiveMedia(payload), { target });
      await listen<unknown>("top-notch-audio-wave", ({ payload }) => {
        const bars = parseMediaWave(payload);
        if (bars) frame.contentWindow?.postMessage({ type: "tokibi-top-notch-wave", bars }, "*");
      }, { target });
      await refreshMedia();
    } catch {
      // O atalho continua disponível para os demais módulos quando a mídia falha.
    }
  }

  /** Recupera o snapshot mesmo que a sessão do Windows tenha permanecido igual. */
  async function refreshMedia(): Promise<void> {
    try {
      receiveMedia(await invoke<unknown>("top_notch_media_snapshot"));
    } catch {
      // A barra pode ter sido desabilitada enquanto a leitura estava em andamento.
    }
  }

  /** Encaminha uma ação fixa `action` ao Core se o Notch inferior estiver habilitado. */
  function control(action: "play_pause" | "next" | "previous"): void {
    if (!preferences.bottomEnabled) return;
    void invoke("top_notch_media_control", { action }).catch(() => {});
  }

  // O clique fixa um painel temporário ou alterna seu estado quando já está fixado.
  trigger.addEventListener("click", () => {
    pinned = frame.hidden || !pinned;
    setOpen(pinned);
  });
  // event identifica o ponteiro. Toque continua abrindo por clique.
  slot.addEventListener("pointerenter", (event) => {
    keepOpen();
    if (preferences.bottomMode === "hover" && event.pointerType !== "touch") setOpen(true);
  });
  slot.addEventListener("pointerleave", scheduleClose);
  frame.addEventListener("pointerenter", keepOpen);
  frame.addEventListener("pointerleave", scheduleClose);
  // event deve vir do iframe opaco e visível; só ações conhecidas seguem para o Core.
  window.addEventListener("message", (event) => {
    if (event.source !== frame.contentWindow || event.origin !== "null" || frame.hidden) return;
    if (event.data?.type === "tokibi-taskbar-notch-close") {
      setOpen(false);
      trigger.focus();
    }
    if (event.data?.type === "tokibi-top-notch-media-control") {
      const action = event.data.action;
      if (action === "play_pause" || action === "next" || action === "previous") control(action);
    }
  });

  return {
    frame,
    /**
     * Dimensiona o widget e sincroniza as preferências aplicadas à faixa.
     * @param next Preferências recebidas do Core, com fallback para versões anteriores.
     * @param gapWidth Espaço livre para atalhos na lateral em pixels CSS.
     * @param width Largura total da faixa em pixels CSS.
     * @param splitRange Intervalo central entre ícones `[left, right]` quando a divisão está ativa.
     */
    sync(next: Preferences | undefined, gapWidth: number, width: number, splitRange?: [number, number]): void {
      const previous = preferences;
      preferences = next ?? DEFAULT_NOTCH_PREFERENCES;
      viewportWidth = width;
      const lateral = host.dataset.edge === "left" || host.dataset.edge === "right";
      const splitAvailable = Boolean(splitRange && splitRange[1] - splitRange[0] >= 172);
      const splitWidth = splitRange ? Math.max(0, splitRange[1] - splitRange[0] - 8) : 0;
      const canShow = preferences.bottomEnabled && (splitAvailable || gapWidth >= (lateral ? 116 : 150));
      slot.hidden = !canShow;
      if (canShow && splitAvailable && splitRange) {
        if (slot.parentElement !== splitHost) splitHost.prepend(slot);
        splitHost.hidden = false;
        splitHost.style.left = `${splitRange[0] + 4}px`;
        splitHost.style.width = `${splitWidth}px`;
        slot.style.setProperty("--notch-slot-width", `${Math.min(238, splitWidth)}px`);
      } else {
        if (slot.parentElement !== tools) tools.prepend(slot);
        splitHost.hidden = true;
        if (canShow && !lateral) {
          slot.style.setProperty("--notch-slot-width", `${Math.min(238, gapWidth - 74)}px`);
        }
      }
      if (!canShow || (previous.bottomMode !== preferences.bottomMode && !pinned)) setOpen(false);
      if (!canShow) return;
      positionPanel();
      if (!started) {
        started = true;
        configure();
        void startMedia();
      } else if (previous.initialModule !== preferences.initialModule) {
        configure();
      }
      if (started && !previous.bottomEnabled && preferences.bottomEnabled) void refreshMedia();
    },
  };
}
