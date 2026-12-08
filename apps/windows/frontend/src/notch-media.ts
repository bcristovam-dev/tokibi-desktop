/** Estado efêmero publicado pela sessão de mídia do Windows para a janela do Top Notch. */
export interface TopNotchMediaSnapshot {
  revision: number;
  available: boolean;
  playing: boolean;
  activityKind?: "media" | "game";
  provider: string;
  title: string;
  artist: string;
  artworkDataUrl: string | null;
  faviconDataUrl: string | null;
  positionSeconds: number | null;
  durationSeconds: number | null;
  canPlayPause: boolean;
  canPrevious: boolean;
  canNext: boolean;
}

/**
 * Valida metadados e capa antes de encaminhar o evento à página isolada do recorte.
 * @param raw Payload recebido do evento Tauri.
 * @returns Snapshot limitado ao contrato da interface ou undefined para dados inválidos.
 */
export function parseMediaSnapshot(raw: unknown): TopNotchMediaSnapshot | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
  const value = raw as Record<string, unknown>;
  if (!Number.isSafeInteger(value.revision) || (value.revision as number) < 0 ||
      typeof value.available !== "boolean" || typeof value.playing !== "boolean" ||
      typeof value.canPlayPause !== "boolean" || typeof value.canPrevious !== "boolean" ||
      typeof value.canNext !== "boolean") return;
  const text = (entry: unknown, limit: number) => typeof entry === "string" ? entry.slice(0, limit) : "";
  const time = (entry: unknown) => Number.isInteger(entry) && (entry as number) >= 0 && (entry as number) <= 86_400
    ? entry as number
    : null;
  const artwork = value.artworkDataUrl;
  const artworkDataUrl = typeof artwork === "string" && artwork.length <= 22_000 &&
      /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(artwork)
    ? artwork
    : null;
  const favicon = value.faviconDataUrl;
  const faviconDataUrl = typeof favicon === "string" && favicon.length <= 8_192 &&
    /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(favicon) ? favicon : null;
  return {
    revision: value.revision as number,
    available: value.available,
    playing: value.playing,
    activityKind: value.activityKind === "game" ? "game" : "media",
    provider: text(value.provider, 64),
    title: text(value.title, 96),
    artist: text(value.artist, 72),
    artworkDataUrl,
    faviconDataUrl,
    positionSeconds: time(value.positionSeconds),
    durationSeconds: time(value.durationSeconds),
    canPlayPause: value.canPlayPause,
    canPrevious: value.canPrevious,
    canNext: value.canNext,
  };
}

/**
 * Valida o quadro de alturas da onda sonora antes de enviá-lo às webviews isoladas do Notch.
 * @param raw Payload recebido do evento Tauri de medição WASAPI.
 * @returns Tupla com quatro inteiros entre 10 e 100 ou undefined para payloads inválidos.
 */
export function parseMediaWave(raw: unknown): [number, number, number, number] | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
  const bars = (raw as Record<string, unknown>).bars;
  if (!Array.isArray(bars) || bars.length !== 4) return;
  const normalized: number[] = [];
  // Verifica cada uma das quatro alturas antes de aceitar o quadro na interface.
  for (const bar of bars) {
    if (!Number.isInteger(bar) || bar < 10 || bar > 100) return;
    normalized.push(bar);
  }
  return [normalized[0], normalized[1], normalized[2], normalized[3]];
}

const KNOWN_MEDIA_SOURCES: Record<string, string> = {
  "youtube.com": "YouTube",
  "m.youtube.com": "YouTube",
  "youtu.be": "YouTube",
  "music.youtube.com": "YouTube Music",
  "open.spotify.com": "Spotify",
  "spotify.com": "Spotify",
  "primevideo.com": "Prime Video",
  "netflix.com": "Netflix",
  "deezer.com": "Deezer",
  "music.apple.com": "Apple Music",
  "twitch.tv": "Twitch",
  "soundcloud.com": "SoundCloud",
  "crunchyroll.com": "Crunchyroll",
  "steam": "Steam",
};

/**
 * Converte domínios do navegador (ex.: `www.youtube.com`) no nome curto da origem exibido na cápsula.
 * @param provider Domínio ou identificador do player publicado no snapshot.
 * @returns Rótulo curto para exibição ao usuário.
 */
export function formatMediaSourceLabel(provider: string): string {
  const clean = provider.trim();
  if (!clean) return "Mídia do Windows";
  const host = clean.toLowerCase().replace(/^www\./, "");
  if (Object.hasOwn(KNOWN_MEDIA_SOURCES, host)) return KNOWN_MEDIA_SOURCES[host];
  return clean.startsWith("www.") ? clean.slice(4) : clean;
}

/** Estado resumido do agente Windows-Use exibido na cápsula da barra de tarefas. */
export interface TaskbarAgentActivity {
  phase: "acting" | "thinking" | "awaiting_approval" | "done" | "error" | "cancelled";
  heading: string;
  summary: string;
}

/** Controlador compartilhado da cápsula de mídia usada na barra e na prévia da barra. */
export interface TaskbarCapsuleController {
  slot: HTMLSpanElement;
  trigger: HTMLButtonElement;
  setExpanded: (open: boolean) => void;
  update: (snapshot: TopNotchMediaSnapshot) => void;
  setAgentActivity: (activity: TaskbarAgentActivity | null) => void;
}

/**
 * Constrói a cápsula do Notch da barra com capa, origem da mídia e letreiro contínuo da faixa.
 * @param controlsId Identificador do painel controlado pelo botão da cápsula.
 * @returns Referências DOM e método de atualização compartilhados entre barra real e prévia.
 */
export function createTaskbarCapsule(controlsId: string): TaskbarCapsuleController {
  const slot = document.createElement("span");
  slot.className = "taskbar-preview-widget taskbar-live-notch-slot";
  slot.innerHTML = `<button type="button" class="taskbar-live-notch-trigger" aria-label="Abrir Notch"
      aria-controls="${controlsId}" aria-expanded="false">
    <span class="taskbar-live-notch-mark" aria-hidden="true"><span class="taskbar-live-notch-letter">T</span><img class="taskbar-live-notch-favicon" width="32" height="32" alt="" hidden></span>
    <span class="taskbar-live-notch-copy"><strong class="taskbar-live-notch-heading"><span class="taskbar-live-notch-dot" aria-hidden="true"></span><span class="taskbar-live-notch-source">Tokibi</span></strong><small class="taskbar-live-notch-ticker"><span class="taskbar-live-notch-track"><span class="taskbar-live-notch-title">Painel de widgets</span><span class="taskbar-live-notch-title taskbar-live-notch-clone" aria-hidden="true" hidden></span></span></small></span>
  </button>`;

  const trigger = slot.querySelector("button")!;
  const mark = slot.querySelector<HTMLElement>(".taskbar-live-notch-mark")!;
  const favicon = slot.querySelector<HTMLImageElement>(".taskbar-live-notch-favicon")!;
  const sourceHeading = slot.querySelector<HTMLElement>(".taskbar-live-notch-source")!;
  const ticker = slot.querySelector<HTMLElement>(".taskbar-live-notch-ticker")!;
  const tickerTrack = slot.querySelector<HTMLElement>(".taskbar-live-notch-track")!;
  const titlePrimary = slot.querySelector<HTMLElement>(".taskbar-live-notch-title")!;
  const titleClone = slot.querySelector<HTMLElement>(".taskbar-live-notch-clone")!;

  let currentTitleText = "Painel de widgets";
  let tickerActive = false;
  let lastSnapshot: TopNotchMediaSnapshot | undefined;
  let activeAgent: TaskbarAgentActivity | null = null;

  /** Atualiza título principal e marquee apenas quando o texto ou modo de rolagem muda. */
  function applyTicker(nextTitle: string, shouldScroll: boolean): void {
    if (nextTitle === currentTitleText && shouldScroll === tickerActive) return;
    currentTitleText = nextTitle;
    tickerActive = shouldScroll;
    titlePrimary.textContent = nextTitle;
    titleClone.textContent = shouldScroll ? nextTitle : "";
    titleClone.hidden = !shouldScroll;
    trigger.title = nextTitle;
    if (shouldScroll) {
      const distance = Math.max(80, titlePrimary.scrollWidth + 28);
      const duration = Math.max(5.5, Math.min(22, distance / 26));
      tickerTrack.style.setProperty("--ticker-duration", `${duration.toFixed(2)}s`);
      ticker.dataset.marquee = "true";
    } else {
      delete ticker.dataset.marquee;
      tickerTrack.style.removeProperty("--ticker-duration");
    }
  }

  /** Renderiza a aparência da mídia do Windows quando nenhuma atividade do agente tem prioridade visual. */
  function renderMediaState(snapshot?: TopNotchMediaSnapshot): void {
    if (!snapshot) {
      if (sourceHeading.textContent !== "Tokibi") sourceHeading.textContent = "Tokibi";
      applyTicker("Painel de widgets", false);
      favicon.hidden = true;
      favicon.removeAttribute("src");
      delete mark.dataset.artwork;
      delete mark.dataset.favicon;
      return;
    }

    const isGame = snapshot.available && snapshot.activityKind === "game";
    const isLiveVisual = snapshot.available && (snapshot.playing || isGame);
    if (isGame) slot.dataset.activityKind = "game";
    else delete slot.dataset.activityKind;

    const nextSource = snapshot.available ? formatMediaSourceLabel(snapshot.provider) : "Tokibi";
    if (sourceHeading.textContent !== nextSource) {
      sourceHeading.textContent = nextSource;
    }

    const nextTitle = snapshot.available
      ? snapshot.title || snapshot.provider || "Mídia do Windows"
      : "Painel de widgets";
    applyTicker(nextTitle, isLiveVisual);

    const artworkUrl = isLiveVisual ? snapshot.artworkDataUrl : null;
    const iconUrl = artworkUrl ?? (isLiveVisual ? snapshot.faviconDataUrl : null);
    if (iconUrl) {
      if (favicon.getAttribute("src") !== iconUrl) favicon.src = iconUrl;
      favicon.hidden = false;
      mark.toggleAttribute("data-artwork", Boolean(artworkUrl));
      mark.toggleAttribute("data-favicon", !artworkUrl);
    } else {
      favicon.hidden = true;
      favicon.removeAttribute("src");
      delete mark.dataset.artwork;
      delete mark.dataset.favicon;
    }
  }

  return {
    slot,
    trigger,
    setExpanded(open: boolean): void {
      trigger.setAttribute("aria-expanded", String(open));
    },
    update(snapshot: TopNotchMediaSnapshot): void {
      lastSnapshot = snapshot;
      if (activeAgent) return;
      renderMediaState(snapshot);
    },
    setAgentActivity(activity: TaskbarAgentActivity | null): void {
      activeAgent = activity;
      if (!activity) {
        delete slot.dataset.agentPhase;
        renderMediaState(lastSnapshot);
        return;
      }
      slot.dataset.agentPhase = activity.phase;
      if (sourceHeading.textContent !== activity.heading) {
        sourceHeading.textContent = activity.heading;
      }
      favicon.hidden = true;
      favicon.removeAttribute("src");
      delete mark.dataset.artwork;
      delete mark.dataset.favicon;
      applyTicker(activity.summary, false);
    },
  };
}
