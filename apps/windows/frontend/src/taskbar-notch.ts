import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { animate } from "motion";
import { isTokibiMotionReduced } from "./components/tokibi-motion";
import { DEFAULT_NOTCH_PREFERENCES, taskbarNotchPreferences, type TaskbarNotchPreferences } from "./settings/notch-settings";
import { notchPanelId, parseVisibleNotchTabs } from "./settings/notch-tabs";
import { parseNotchWidgets } from "./settings/notch-widgets";
import { parseNotchPages } from "./settings/notch-pages";
import { parseNotchCardOptionsMap } from "./settings/notch-card-options";
import { mountTopNotchFrame, TASKBAR_NOTCH_FRAME_WIDTH } from "./top-notch-content";
import { createTaskbarCapsule, parseMediaSnapshot, parseMediaWave, type TopNotchMediaSnapshot } from "./notch-media";
import { setupTopNotchWeather } from "./top-notch-weather";
import { setupTopNotchAgent } from "./top-notch-agent";

/** Ajustes do Notch que a janela principal aplica à barra. */
type Preferences = TaskbarNotchPreferences;
const DEFAULT_BOTTOM_PREFERENCES = taskbarNotchPreferences(DEFAULT_NOTCH_PREFERENCES);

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

  let preferences: Preferences = DEFAULT_BOTTOM_PREFERENCES;
  let media: TopNotchMediaSnapshot | undefined;
  let started = false;
  let pinned = false;
  let panelOpen = false;
  let closeTimer = 0;
  let layoutSettleTimer = 0;
  let frameMotionRev = 0;
  let activeFrameAnim: { stop: () => void } | null = null;
  let viewportWidth = 0;
  let panelWidth = TASKBAR_NOTCH_FRAME_WIDTH;
  let panelHeight = 360;

  /** Retorna o deslocamento inicial/final do painel conforme a borda onde a barra de tarefas está ancorada. */
  function edgeOffsetTransform(): string {
    const edge = host.dataset.edge || "bottom";
    if (edge === "top") return "translateY(-10px) scale(0.975)";
    if (edge === "left") return "translateX(-10px) scale(0.975)";
    if (edge === "right") return "translateX(10px) scale(0.975)";
    return "translateY(10px) scale(0.975)";
  }

  /** Agenda uma confirmação de recorte da janela nativa após o morph suave de largura/altura entre abas. */
  function queueSettledLayout(): void {
    window.clearTimeout(layoutSettleTimer);
    layoutSettleTimer = window.setTimeout(() => {
      layoutSettleTimer = 0;
      queueLayout();
      syncOutsideBounds();
    }, 410);
  }

  /** Calcula os limites físicos esperados do painel flutuante sem distorção de transformações ou transição de largura. */
  function targetPanelRect(): { left: number; top: number; right: number; bottom: number } {
    const edge = host.dataset.edge || "bottom";
    const hostRect = host.getBoundingClientRect();
    const width = Number.parseFloat(frame.style.width) || panelWidth;
    if (edge === "left" || edge === "right") {
      const height = Math.min(panelHeight, Math.max(0, window.innerHeight - 12));
      const top = Number.parseFloat(frame.style.top) || 6;
      const left = edge === "left" ? hostRect.right + 4 : hostRect.left - 4 - width;
      return { left, top, right: left + width, bottom: top + height };
    }
    const maxHeight = Math.max(0, window.innerHeight - host.offsetHeight - 6);
    const height = Math.min(panelHeight, maxHeight);
    const left = Number.parseFloat(frame.style.left) || 0;
    const top = edge === "top" ? hostRect.bottom : hostRect.top - height;
    return { left, top, right: left + width, bottom: top + height };
  }

  /** Publica ao Core os retângulos do painel e da cápsula para fechar o Notch ao clicar fora dele no desktop. */
  function syncOutsideBounds(): void {
    if (!panelOpen || frame.hidden) {
      void invoke("taskbar_notch_bounds", { bounds: null }).catch(() => {});
      return;
    }
    const target = targetPanelRect();
    const cur = frame.getBoundingClientRect();
    const p = cur.right > cur.left && cur.bottom > cur.top
      ? {
          left: Math.min(target.left, cur.left),
          top: Math.min(target.top, cur.top),
          right: Math.max(target.right, cur.right),
          bottom: Math.max(target.bottom, cur.bottom),
        }
      : target;
    const t = slot.getBoundingClientRect();
    if (p.right <= p.left || p.bottom <= p.top || t.right <= t.left || t.bottom <= t.top) return;
    void invoke("taskbar_notch_bounds", {
      bounds: {
        panel: p,
        trigger: { left: t.left, top: t.top, right: t.right, bottom: t.bottom },
      },
    }).catch(() => {});
  }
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
    } else {
      const width = Math.max(0, Math.min(panelWidth, viewportWidth - 12));
      frame.style.width = `${width}px`;
      frame.style.setProperty("--taskbar-panel-height", `${panelHeight}px`);
      frame.style.top = "";
      const center = anchor.left + anchor.width / 2;
      frame.style.left = `${Math.max(6, Math.min(center - width / 2, viewportWidth - width - 6))}px`;
    }
    if (panelOpen) syncOutsideBounds();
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
    queueSettledLayout();
  }, { onReady: sendMedia, taskbar: true, routinesShortcut: true }, {
    change: (change) => void invoke("notch_card_options", { ...change }).catch(() => {}),
    editing: () => {
      // Com as opções de um cartão abertas, tirar o ponteiro do painel não o fecha.
      keepOpen();
      pinned = panelOpen;
    },
  });
  setupTopNotchWeather(frame, () => panelOpen);
  setupTopNotchAgent(frame, {
    enabled: () => preferences.bottomEnabled,
    canAcceptCommands: () => panelOpen,
    onAgentActivity: (activity) => {
      capsule.setAgentActivity(activity);
      // Quando um passo sensível exige aprovação humana com o painel recolhido, abre o painel da barra.
      if (activity?.phase === "awaiting_approval" && preferences.bottomEnabled && !panelOpen) {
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
    const widgets = parseNotchWidgets(preferences.widgets);
    const pages = parseNotchPages(preferences.pages);
    const tabs = parseVisibleNotchTabs(preferences.visibleTabs, widgets.length > 0, pages);
    const initialModule = tabs.includes(preferences.initialModule) ? preferences.initialModule : tabs[0];
    const selection = {
      enabled: panelOpen,
      presentation: "open" as const,
      module: notchPanelId(initialModule),
      tabs: tabs.map(notchPanelId),
      widgets,
      widgetOptions: parseNotchCardOptionsMap(preferences.widgetOptions),
      pages,
    };
    // O painel compartilhado aplica o módulo apenas quando a preferência muda.
    configurePanel(selection);
    if (selection.enabled) sendMedia();
  }

  /** Aplica `open` com transição `motion.dev` controlada e só oculta o recorte após concluir o fechamento. */
  function setOpen(open: boolean): void {
    window.clearTimeout(closeTimer);
    if (!open) pinned = false;
    if (panelOpen === open) return;
    panelOpen = open;
    const rev = ++frameMotionRev;
    if (activeFrameAnim) {
      try {
        activeFrameAnim.stop();
      } catch {
        // Ignora animação já finalizada.
      }
      activeFrameAnim = null;
    }
    capsule.setExpanded(open);

    if (open) {
      frame.hidden = false;
      frame.style.removeProperty("opacity");
      frame.style.removeProperty("transform");
      configure();
      positionPanel();
      queueLayout();
      window.requestAnimationFrame(syncOutsideBounds);
      if (!isTokibiMotionReduced()) {
        const anim = animate(
          frame,
          { opacity: [0, 1], transform: [edgeOffsetTransform(), "translateY(0px) scale(1)"] },
          { duration: 0.38, ease: [0.16, 1, 0.3, 1] },
        );
        activeFrameAnim = anim;
        void anim.finished?.then(() => {
          if (frameMotionRev !== rev) return;
          activeFrameAnim = null;
          frame.style.removeProperty("opacity");
          frame.style.removeProperty("transform");
          queueLayout();
          syncOutsideBounds();
        }).catch(() => {});
      }
      return;
    }

    syncOutsideBounds();

    if (isTokibiMotionReduced() || frame.hidden) {
      frame.hidden = true;
      frame.style.removeProperty("opacity");
      frame.style.removeProperty("transform");
      configure();
      queueLayout();
      return;
    }

    const anim = animate(
      frame,
      { opacity: [1, 0], transform: ["translateY(0px) scale(1)", edgeOffsetTransform()] },
      { duration: 0.26, ease: [0.32, 0, 0.67, 0] },
    );
    activeFrameAnim = anim;
    void anim.finished?.then(() => {
      if (frameMotionRev !== rev) return;
      activeFrameAnim = null;
      frame.hidden = true;
      frame.style.removeProperty("opacity");
      frame.style.removeProperty("transform");
      configure();
      queueLayout();
    }).catch(() => {});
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
    pinned = !panelOpen || !pinned;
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
  // Fecha o notch-widget ao clicar em outro ponto da própria barra de tarefas ou clicar fora no Windows.
  // Não escuta `window.blur` porque interagir com o `<iframe sandbox>` interno dispara `blur` no documento pai.
  document.addEventListener("pointerdown", (event) => {
    if (!panelOpen) return;
    const targetNode = event.target as Node | null;
    if (targetNode && !frame.contains(targetNode) && !slot.contains(targetNode)) {
      setOpen(false);
    }
  });
  void listen("taskbar-notch-dismiss", () => {
    if (panelOpen) setOpen(false);
  }, { target: { kind: "WebviewWindow", label: getCurrentWindow().label } });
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
      preferences = next ?? DEFAULT_BOTTOM_PREFERENCES;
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
      } else if (previous.initialModule !== preferences.initialModule ||
                 previous.visibleTabs?.join("|") !== preferences.visibleTabs?.join("|") ||
                 previous.widgets?.join("|") !== preferences.widgets?.join("|") ||
                 JSON.stringify(previous.widgetOptions) !== JSON.stringify(preferences.widgetOptions) ||
                 JSON.stringify(previous.pages) !== JSON.stringify(preferences.pages)) {
        configure();
      }
      if (started && !previous.bottomEnabled && preferences.bottomEnabled) void refreshMedia();
    },
  };
}
