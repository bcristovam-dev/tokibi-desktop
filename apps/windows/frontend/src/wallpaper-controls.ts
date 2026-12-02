import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { DesktopGroup, GroupTitle } from "./wallpaper-groups";

type Preferences = { themeId: string; intensity: number; clearance: number; reducedMotion: boolean; groupTitles: GroupTitle[] };
type Phase = "idle" | "starting" | "active" | "paused" | "stopping" | "error";
type Status = { revision: number; phase: Phase; code: string | null; layer: string | null; groups?: DesktopGroup[] | null };

const errors: Record<string, string> = {
  host_already_running: "Já existe um wallpaper Tokibi nesta sessão. Desative-o na outra janela.",
  host_executable_not_found: "O componente de wallpaper não está nesta compilação.",
  host_start_failed: "Não foi possível iniciar o componente de wallpaper.",
  desktop_shell_unavailable: "O Explorer do Windows não está disponível.",
  desktop_layer_unavailable: "O Windows não expôs uma camada compatível atrás dos ícones.",
  desktop_attach_failed: "O Windows recusou a camada do wallpaper.",
  desktop_position_failed: "Não foi possível posicionar o wallpaper no monitor principal.",
  desktop_layer_lost: "A camada do desktop mudou. Ative o wallpaper novamente.",
  renderer_timeout: "O wallpaper demorou demais para responder.",
  renderer_unavailable: "O WebView2 do wallpaper parou de responder.",
  renderer_navigation_failed: "O WebView2 não conseguiu carregar a cena.",
  host_exited: "O componente de wallpaper foi encerrado.",
};

function messageFor(error: unknown): string {
  return typeof error === "string" && Object.hasOwn(errors, error)
    ? errors[error]
    : "Não foi possível concluir a ação de wallpaper.";
}

export function setupWallpaperControls(preferences: () => Preferences, setGroups: (running: boolean, groups: DesktopGroup[] | null) => void) {
  const apply = document.querySelector<HTMLButtonElement>("#wallpaper-apply")!;
  const pause = document.querySelector<HTMLButtonElement>("#wallpaper-pause")!;
  const label = document.querySelector<HTMLSpanElement>("#wallpaper-apply-label")!;
  const note = document.querySelector<HTMLElement>("#apply-note")!;
  const badge = document.querySelector<HTMLElement>("#wallpaper-state")!;
  const monitor = document.querySelector<HTMLElement>("#wallpaper-monitor")!;
  let available = false;
  let pending = false;
  let status: Status = { revision: -1, phase: "idle", code: null, layer: null };
  let uiError: string | undefined;
  let sent: Partial<Preferences> = {};
  let configTimeout = 0;
  let sending = false;
  let updateAgain = false;
  let configEpoch = 0;

  function isRunning(): boolean {
    return status.phase === "active" || status.phase === "paused";
  }

  function render(): void {
    const running = isRunning();
    apply.disabled = !available || pending || status.phase === "stopping";
    apply.toggleAttribute("data-available", available);
    apply.toggleAttribute("data-active", running);
    pause.hidden = !running;
    pause.disabled = pending;
    const pauseLabel = status.phase === "paused" ? "Retomar wallpaper" : "Pausar wallpaper";
    pause.setAttribute("aria-label", pauseLabel);
    pause.title = pauseLabel;
    pause.dataset.paused = String(status.phase === "paused");
    label.textContent = {
      idle: "Ativar no desktop", error: "Tentar novamente", starting: "Cancelar ativação",
      active: "Desativar wallpaper", paused: "Desativar wallpaper", stopping: "Encerrando…",
    }[status.phase];

    const states: Record<Phase, string> = {
      idle: "Prévia local", starting: "Iniciando", active: "Ativo",
      paused: "Pausado", stopping: "Encerrando", error: "Indisponível",
    };
    badge.textContent = states[status.phase];
    badge.classList.toggle("state-pill-active", running || status.phase === "idle");
    monitor.textContent = running ? "Monitor principal" : "Aguardando ativação";
    note.textContent = uiError ?? (status.code ? messageFor(status.code) : {
      idle: available ? "Experimental · Monitor principal." : "Ativação disponível no app Windows.",
      starting: "Preparando a cena e a camada do desktop…",
      active: "Ativo no monitor principal. A cena acompanha a posição dos ícones.",
      paused: "Wallpaper pausado. O tema continua visível.",
      stopping: "Encerrando o wallpaper…",
      error: "Escolha Tentar novamente para reiniciar a ativação.",
    }[status.phase]);
  }

  function syncPreferences(): void {
    window.clearTimeout(configTimeout);
    if (!isRunning()) return;
    configTimeout = window.setTimeout(() => void flushPreferences(), 90);
  }

  async function flushPreferences(): Promise<void> {
    if (!isRunning()) return;
    if (sending) {
      updateAgain = true;
      return;
    }
    sending = true;
    const config = preferences();
    const epoch = configEpoch;
    const updates: [keyof Preferences, string, Record<string, unknown>][] = [
      ["themeId", "wallpaper_set_theme", { themeId: config.themeId }],
      ["intensity", "wallpaper_set_intensity", { intensity: config.intensity }],
      ["clearance", "wallpaper_set_clearance", { clearance: config.clearance }],
      ["reducedMotion", "wallpaper_set_motion", { reducedMotion: config.reducedMotion }],
      ["groupTitles", "wallpaper_set_group_titles", { groupTitles: config.groupTitles }],
    ];
    try {
      for (const [key, command, args] of updates) {
        if (configEpoch !== epoch || !isRunning()) break;
        const unchanged = Array.isArray(config[key])
          ? JSON.stringify(config[key]) === JSON.stringify(sent[key])
          : config[key] === sent[key];
        if (unchanged) continue;
        await invoke(command, args);
        if (configEpoch === epoch) sent = { ...sent, [key]: config[key] };
      }
    } catch (error) {
      if (configEpoch === epoch && isRunning()) {
        uiError = messageFor(error);
        render();
      }
    } finally {
      sending = false;
      if (updateAgain) {
        updateAgain = false;
        syncPreferences();
      }
    }
  }

  function accept(next: Status): void {
    if (next.revision < status.revision) return;
    const phaseChanged = next.phase !== status.phase || status.revision === -1;
    if (phaseChanged && (next.phase === "idle" || next.phase === "error" || next.phase === "starting")) {
      configEpoch++;
      sent = {};
    }
    status = next;
    uiError = undefined;
    render();
    setGroups(isRunning(), next.groups ?? null);
    if (phaseChanged) syncPreferences();
  }

  async function perform(action: () => Promise<unknown>): Promise<void> {
    if (pending || !available) return;
    pending = true;
    uiError = undefined;
    render();
    try {
      await action();
    } catch (error) {
      uiError = messageFor(error);
    } finally {
      pending = false;
      render();
    }
  }

  apply.addEventListener("click", () => void perform(() => {
    if (isRunning() || status.phase === "starting") return invoke("wallpaper_stop");
    return invoke("wallpaper_start", preferences());
  }));
  pause.addEventListener("click", () => void perform(() => invoke("wallpaper_pause", {
    paused: status.phase !== "paused",
  })));

  if (isTauri()) {
    void (async () => {
      try {
        await listen<Status>("wallpaper-status", ({ payload }) => accept(payload));
        const initial = await invoke<Status & { available: boolean }>("wallpaper_status");
        available = initial.available;
        accept(initial);
        render();
      } catch (error) {
        uiError = messageFor(error);
        render();
      }
    })();
  }
  render();
  return { syncPreferences };
}
