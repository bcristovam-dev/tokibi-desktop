import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { DesktopGroup, GroupTitle } from "./wallpaper-groups";

type Preferences = { themeId: string; intensity: number; clearance: number; reducedMotion: boolean; groupTitles: GroupTitle[] };
type Phase = "idle" | "starting" | "active" | "paused" | "stopping" | "error";
type Diagnostics = { width: number; height: number; artwork: "standard" | "qhd" | "procedural"; automaticPaused: boolean };
export type WallpaperMonitor = { id: string; primary: boolean; width: number; height: number };
type Status = {
  monitorId: string;
  revision: number; phase: Phase; code: string | null; layer: string | null;
  groups?: DesktopGroup[] | null; diagnostics?: Diagnostics | null;
};

type MonitorSession = {
  status: Status;
  pending: boolean;
  error?: string;
  desired?: Preferences;
  sent: Partial<Preferences>;
  timer: number;
  sending: boolean;
  dirty: boolean;
  epoch: number;
};

const artworkLabels: Record<Diagnostics["artwork"], string> = {
  standard: "Padrão", qhd: "QHD", procedural: "Gerada em tempo real",
};

function setText(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

const errors: Record<string, string> = {
  host_already_running: "Já existe um wallpaper Tokibi nesta sessão. Desative-o na outra janela.",
  host_executable_not_found: "O componente de wallpaper não está nesta compilação.",
  host_start_failed: "Não foi possível iniciar o componente de wallpaper.",
  desktop_shell_unavailable: "O Explorer do Windows não está disponível.",
  desktop_layer_unavailable: "O Windows não expôs uma camada compatível atrás dos ícones.",
  desktop_attach_failed: "O Windows recusou a camada do wallpaper.",
  desktop_position_failed: "Não foi possível posicionar o wallpaper no monitor selecionado.",
  desktop_layer_lost: "A camada do desktop mudou. Ative o wallpaper novamente.",
  renderer_timeout: "O wallpaper demorou demais para responder.",
  renderer_unavailable: "O WebView2 do wallpaper parou de responder.",
  renderer_navigation_failed: "O WebView2 não conseguiu carregar a cena.",
  monitor_unavailable: "Este monitor não está mais disponível.",
  unknown_field: "Atualize o componente de wallpaper para usar a seleção de monitor.",
  host_exited: "O componente de wallpaper foi encerrado.",
  host_reconnecting: "Reconectando o wallpaper à área de trabalho…",
};

function messageFor(error: unknown): string {
  return typeof error === "string" && Object.hasOwn(errors, error)
    ? errors[error]
    : "Não foi possível concluir a ação de wallpaper.";
}

export function setupWallpaperControls(
  preferences: (display?: WallpaperMonitor) => Preferences,
  setGroups: (running: boolean, groups: DesktopGroup[] | null) => void,
  onMonitor: (display: WallpaperMonitor | undefined) => void,
  announce: (message: string) => void,
) {
  const apply = document.querySelector<HTMLButtonElement>("#wallpaper-apply")!;
  const pause = document.querySelector<HTMLButtonElement>("#wallpaper-pause")!;
  const pauseLabel = document.querySelector<HTMLElement>("#wallpaper-pause-label")!;
  const label = document.querySelector<HTMLSpanElement>("#wallpaper-apply-label")!;
  const note = document.querySelector<HTMLElement>("#apply-note")!;
  const badge = document.querySelector<HTMLElement>("#wallpaper-state")!;
  const monitor = document.querySelector<HTMLElement>("#wallpaper-monitor")!;
  const themeMonitor = document.querySelector<HTMLElement>("#theme-controls-monitor")!;
  const performanceNote = document.querySelector<HTMLElement>("#performance-wallpaper-note")!;
  const monitorNote = document.querySelector<HTMLElement>("#performance-monitor-note")!;
  const resolution = document.querySelector<HTMLElement>("#performance-resolution")!;
  const artwork = document.querySelector<HTMLElement>("#performance-artwork")!;
  const autoPause = document.querySelector<HTMLElement>("#performance-auto-pause")!;
  const autoPauseNote = document.querySelector<HTMLElement>("#performance-pause-note")!;
  const select = document.querySelector<HTMLSelectElement>("#wallpaper-monitor-select")!;
  const monitorPicker = document.querySelector<HTMLLabelElement>('label[for="wallpaper-monitor-select"]')!;
  const sessions = new Map<string, MonitorSession>();
  let displays: WallpaperMonitor[] = [];
  let selectedId = "";
  let available = false;
  let loadingMonitors = false;
  let batch: { ids: string[]; dispatching: boolean; activating: boolean } | undefined;

  function session(monitorId: string): MonitorSession {
    let target = sessions.get(monitorId);
    if (!target) {
      target = {
        status: { monitorId, revision: -1, phase: "idle", code: null, layer: null },
        pending: false, sent: {}, timer: 0, sending: false, dirty: false, epoch: 0,
      };
      sessions.set(monitorId, target);
    }
    return target;
  }

  function isRunning(status: Status): boolean {
    return status.phase === "active" || status.phase === "paused";
  }

  function canStart(target: MonitorSession): boolean {
    return !target.pending && (target.status.phase === "idle" || target.status.phase === "error");
  }

  function finishBatch(): void {
    if (batch && !batch.dispatching) {
      const targets = batch.ids.map(session);
      if (targets.every(({ status, pending }) => !pending && !["starting", "stopping"].includes(status.phase))) {
        const { activating } = batch;
        const action = activating ? "Ativação" : "Desativação";
        const failed = batch.ids.filter((id) => isRunning(session(id).status) !== activating);
        batch = undefined;
        if (failed.length) {
          const names = failed.map((id) => {
            const display = displays.find((candidate) => candidate.id === id);
            return display ? monitorLabel(display) : "monitor desconectado";
          });
          announce(action + " não concluída em " + names.join(", ") + ".");
        } else {
          announce(action + " concluída em " + targets.length + (targets.length === 1 ? " monitor." : " monitores."));
        }
      }
    }
  }

  function connectedSessions(): MonitorSession[] {
    return displays.map(({ id }) => session(id));
  }

  function shouldDeactivateAll(targets: MonitorSession[]): boolean {
    const running = targets.filter(({ status }) => isRunning(status)).length;
    const failed = targets.some(({ status, error }) =>
      !isRunning(status) && (status.phase === "error" || Boolean(error)),
    );
    return running > 0 && (running === targets.length || failed);
  }

  function monitorLabel(display: WallpaperMonitor): string {
    if (display.primary) return "Principal";
    const number = display.id.match(/\d+$/)?.[0] ?? String(displays.indexOf(display) + 1);
    return "Monitor " + number;
  }

  function render(): void {
    finishBatch();
    const { status, pending, error: uiError } = session(selectedId);
    const display = displays.find(({ id }) => id === selectedId);
    const running = isRunning(status);
    const diagnostics = running ? status.diagnostics : null;
    const autoPaused = diagnostics?.automaticPaused === true;
    const manuallyPaused = status.phase === "paused";
    const blocked = !display || !available || pending || status.phase === "stopping";
    const multi = displays.length > 1;
    const targets = connectedSessions();
    const deactivate = multi ? shouldDeactivateAll(targets) : running;
    const changing = multi && targets.some(({ status, pending }) =>
      pending || status.phase === "starting" || status.phase === "stopping",
    );
    apply.disabled = blocked || Boolean(batch) || changing;
    apply.toggleAttribute("data-available", Boolean(display && available));
    apply.toggleAttribute("data-active", deactivate);
    pause.hidden = !running;
    pause.disabled = pending;
    setText(pauseLabel, manuallyPaused ? "Retomar wallpaper" : "Pausar wallpaper");
    pause.dataset.paused = String(status.phase === "paused");
    const individualLabel = {
      idle: "Ativar wallpaper", error: "Tentar novamente", starting: "Cancelar ativação",
      active: "Desativar wallpaper", paused: "Desativar wallpaper", stopping: "Encerrando…",
    }[status.phase];
    setText(label, multi || batch
      ? batch ? (batch.activating ? "Ativando…" : "Desativando…") : deactivate ? "Desativar wallpaper" : "Ativar wallpaper"
      : individualLabel);

    const states: Record<Phase, string> = {
      idle: "Prévia local", starting: status.code === "host_reconnecting" ? "Reconectando" : "Iniciando", active: "Ativo",
      paused: "Pausado", stopping: "Encerrando", error: "Indisponível",
    };
    setText(badge, autoPaused ? "Pausa automática" : states[status.phase]);
    badge.classList.toggle("state-pill-active", running);
    const stateNote = uiError ?? (status.code ? messageFor(status.code) : {
      idle: available ? "Experimental · Monitor principal." : "Ativação disponível no app Windows.",
      starting: "Preparando a cena e a camada do desktop…",
      active: autoPaused
        ? "Animação em pausa enquanto o monitor selecionado estiver coberto."
        : "Ativo no monitor selecionado. A cena acompanha a posição dos ícones.",
      paused: "Wallpaper pausado. O tema continua visível.",
      stopping: "Encerrando o wallpaper…",
      error: "Escolha Tentar novamente para reiniciar a ativação.",
    }[status.phase]);
    apply.title = multi && !uiError && !status.code
      ? (deactivate ? "Desativar nos monitores ativos" : "Ativar nos monitores que ainda não estão ativos")
      : stateNote;
    note.classList.toggle("sr-only", !uiError && !status.code && status.phase !== "error");
    setText(note, stateNote);
    setText(performanceNote, status.phase === "idle" && available && !uiError
      ? "Ative a cena selecionada na área de trabalho."
      : stateNote);

    setText(monitor, display ? monitorLabel(display) : "Prévia local");
    themeMonitor.hidden = !display;
    if (display) setText(themeMonitor, display.primary ? "Monitor principal" : monitorLabel(display));
    monitor.classList.toggle("state-pill-active", running);
    setText(monitorNote, running
      ? (diagnostics ? "O wallpaper acompanha a resolução do monitor." : "Os dados do monitor ainda estão indisponíveis.")
      : "Ative o wallpaper para ver os dados do monitor.");
    setText(resolution, display ? String(diagnostics?.width ?? display.width) + " × " + String(diagnostics?.height ?? display.height) : "—");
    setText(artwork, diagnostics ? artworkLabels[diagnostics.artwork] : "—");
    autoPause.classList.toggle("state-pill-active", autoPaused);
    setText(autoPause, autoPaused ? "Em ação" : manuallyPaused ? "Pausa manual" : diagnostics ? "Monitorando" : "Em espera");
    setText(autoPauseNote, autoPaused
      ? "A animação volta quando a área de trabalho reaparecer."
      : manuallyPaused
        ? "Use Retomar wallpaper para liberar a animação."
        : "Pausa a animação quando a janela em foco cobre este monitor.");
  }

  function syncPreferences(): void {
    if (!selectedId) return;
    const target = session(selectedId);
    target.desired = preferences();
    scheduleSync(target);
  }

  function syncAllPreferences(): void {
    for (const display of displays) {
      const target = session(display.id);
      if (!target.desired && !isRunning(target.status)) continue;
      target.desired = preferences(display);
      scheduleSync(target);
    }
  }

  function scheduleSync(target: MonitorSession): void {
    window.clearTimeout(target.timer);
    if (!isRunning(target.status) || !target.desired) return;
    target.timer = window.setTimeout(() => void flushPreferences(target), 90);
  }

  async function flushPreferences(target: MonitorSession): Promise<void> {
    const config = target.desired;
    if (!config || !isRunning(target.status)) return;
    if (target.sending) {
      target.dirty = true;
      return;
    }
    target.sending = true;
    const { epoch } = target;
    const { monitorId } = target.status;
    const updates: [keyof Preferences, string, Record<string, unknown>][] = [
      ["themeId", "wallpaper_set_theme", { themeId: config.themeId }],
      ["intensity", "wallpaper_set_intensity", { intensity: config.intensity }],
      ["clearance", "wallpaper_set_clearance", { clearance: config.clearance }],
      ["reducedMotion", "wallpaper_set_motion", { reducedMotion: config.reducedMotion }],
      ["groupTitles", "wallpaper_set_group_titles", { groupTitles: config.groupTitles }],
    ];
    try {
      for (const [key, command, args] of updates) {
        if (target.epoch !== epoch || !isRunning(target.status)) break;
        if (JSON.stringify(config[key]) === JSON.stringify(target.sent[key])) continue;
        await invoke(command, { ...args, monitorId });
        if (target.epoch === epoch) target.sent = { ...target.sent, [key]: config[key] };
      }
    } catch (error) {
      if (target.epoch === epoch && isRunning(target.status)) {
        target.error = messageFor(error);
        if (monitorId === selectedId) render();
      }
    } finally {
      target.sending = false;
      if (target.dirty) {
        target.dirty = false;
        scheduleSync(target);
      }
    }
  }

  function accept(next: Status): void {
    const target = session(next.monitorId);
    if (next.revision <= target.status.revision) return;
    const enteredRunning = isRunning(next) && !isRunning(target.status);
    if (!isRunning(next)) {
      target.epoch++;
      target.sent = {};
    }
    target.status = next;
    target.error = undefined;
    if (next.monitorId === selectedId) {
      render();
      setGroups(isRunning(next), next.groups ?? null);
    } else render();
    if (enteredRunning) scheduleSync(target);
  }

  async function perform(monitorId: string, action: (target: MonitorSession) => Promise<unknown>): Promise<void> {
    const target = session(monitorId);
    if (!monitorId || target.pending || !available) return;
    target.pending = true;
    target.error = undefined;
    render();
    try {
      await action(target);
    } catch (error) {
      target.error = messageFor(error);
    } finally {
      target.pending = false;
      render();
    }
  }

  async function startMonitor(monitorId: string, target: MonitorSession, config: Preferences): Promise<void> {
    target.desired = config;
    await invoke("wallpaper_start", { ...config, monitorId });
    if (target.status.phase === "idle" || target.status.phase === "error") {
      accept(await invoke<Status>("wallpaper_status", { monitorId }));
    }
  }

  async function toggleAll(): Promise<void> {
    if (!available || batch || displays.length < 2) return;
    const activating = !shouldDeactivateAll(connectedSessions());
    const targets = displays.filter(({ id }) => activating ? canStart(session(id)) : isRunning(session(id).status));
    if (!targets.length) return;
    batch = { ids: targets.map(({ id }) => id), dispatching: true, activating };
    await Promise.all(targets.map((display) => perform(display.id, async (target) => {
      if (activating) {
        await startMonitor(display.id, target, preferences(display));
      } else {
        await invoke("wallpaper_stop", { monitorId: display.id });
        accept(await invoke<Status>("wallpaper_status", { monitorId: display.id }));
      }
    })));
    batch.dispatching = false;
    render();
  }

  apply.addEventListener("click", () => {
    if (displays.length > 1) {
      void toggleAll();
      return;
    }
    const monitorId = selectedId;
    void perform(monitorId, (target) => {
      if (isRunning(target.status) || target.status.phase === "starting") {
        return invoke("wallpaper_stop", { monitorId });
      }
      return startMonitor(monitorId, target, preferences());
    });
  });
  pause.addEventListener("click", () => {
    const monitorId = selectedId;
    void perform(monitorId, (target) => invoke("wallpaper_pause", { monitorId, paused: target.status.phase !== "paused" }));
  });

  function selectMonitor(display: WallpaperMonitor | undefined): void {
    selectedId = display?.id ?? "";
    select.value = selectedId;
    onMonitor(display);
    syncPreferences();
    const { status } = session(selectedId);
    render();
    setGroups(isRunning(status), status.groups ?? null);
    if (display) {
      void invoke<Status>("wallpaper_status", { monitorId: display.id }).then(accept).catch((error) => {
        session(display.id).error = messageFor(error);
        if (display.id === selectedId) render();
      });
    }
  }

  async function refreshMonitors(): Promise<void> {
    if (loadingMonitors) return;
    loadingMonitors = true;
    const prevAvailable = available;
    let shouldRender = false;
    try {
      const result = await invoke<{ monitors: WallpaperMonitor[]; available: boolean }>("wallpaper_monitors");
      available = result.available;
      shouldRender = available !== prevAvailable;
      if (JSON.stringify(displays) !== JSON.stringify(result.monitors)) {
        displays = result.monitors;
        shouldRender = true;
        select.replaceChildren(...displays.map((display) =>
          new Option(monitorLabel(display) + " · " + display.width + " × " + display.height, display.id),
        ));
        if (!displays.length) select.append(new Option("Sem monitor", ""));
        const display = displays.find(({ id }) => id === selectedId) ?? displays[0];
        if ((display?.id ?? "") !== selectedId) selectMonitor(display);
        else select.value = selectedId;
      }
      select.disabled = displays.length < 2;
      monitorPicker.hidden = select.disabled;
    } catch (error) {
      session(selectedId).error = messageFor(error);
      shouldRender = true;
    } finally {
      loadingMonitors = false;
      if (shouldRender) render();
    }
  }

  select.addEventListener("change", () => selectMonitor(displays.find(({ id }) => id === select.value)));
  if (isTauri()) {
    void listen<Status>("wallpaper-status", ({ payload }) => accept(payload)).then(() => {
      void refreshMonitors();
      window.addEventListener("focus", () => void refreshMonitors());
      window.setInterval(() => {
        if (document.visibilityState === "visible") void refreshMonitors();
      }, 10_000);
    }).catch((error) => {
      session(selectedId).error = messageFor(error);
      render();
    });
  }
  render();
  return { syncPreferences, syncAllPreferences };
}
