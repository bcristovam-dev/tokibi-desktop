/** Tipos com renderização real nas duas interfaces onde o Smart Stack é usado. */
export const PANEL_STACK_TYPES = new Set([
  "clock", "analog", "worldclock", "progress", "countdown", "moon", "weather", "forecast", "media", "calendar", "sun", "air",
  "timer", "stopwatch", "counter", "checklist", "note", "label", "pagebuttons",
  "breathe", "quote", "pomodoro", "focus-profile", "playlists",
  "stat", "gauge", "chart", "meters", "gpu", "topprocs",
  "spectrum", "audio-mixer", "app-volume", "device-volume", "audio-balance", "audio-meter", "panic-mute", "microphone",
  "audio-inputs", "audio-outputs", "push-to-talk", "audio-profiles", "audio-ducking", "audio-routing",
  "media-sources", "media-remote", "media-seek", "media-modes", "media-sleep", "lyrics",
  "shortcuts", "button", "app-dock", "hotkeys", "macro-pad", "project-launcher", "window-layouts", "desktops",
  "display-profiles", "brightness", "power-plans", "presentation", "app-console", "soundboard",
  "quotas", "codexbar", "quotaring", "battery", "batteries", "chargecare", "rules", "steam-playing", "task-runner", "dev-servers",
  "wordclock", "push", "inbox", "onair", "meeting-status", "meeting-timer", "steam-library",
  "exchange", "crypto", "hackernews", "feeds", "image", "photos",
  "system-keys", "power-controls", "snippets", "script-pad", "command", "processes",
  "trackpad", "dictate", "services",
  "agenda", "nextup", "discord", "discord-controls", "meeting-controls", "meeting-profile",
  "docker", "workflow-runner", "apps",
  "ha", "camera", "midi-pad", "osc-pad", "external-mixer", "pcswitch",
  "radio", "media-queue", "media-favorites", "plex-queue", "plex-playlists", "pc-listen", "steam", "steam-activity",
  "obs", "obs-mixer", "obs-scenes", "obs-sources", "obs-recording", "obs-replay", "obs-transition", "obs-camera",
]);

const DEFAULT_LAYERS = ["clock", "weather", "media"];

interface StackWidget {
  id: string;
  type: string;
  title?: string;
  options?: Record<string, string>;
}

/** Camada salva na ordem escolhida no editor. */
export interface StackLayerItem {
  type: string;
  enabled: boolean;
}

interface Rotation {
  signature: string;
  index: number;
  elapsed: number;
  paintedAt: number;
}

const rotations = new Map<string, Rotation>();

/** Lê IDs legados e objetos do editor. Uma lista explicitamente vazia permanece vazia. */
export function parseStackWidgetList(rawValue: string | undefined, fallback: unknown = DEFAULT_LAYERS): StackLayerItem[] {
  let source: unknown = fallback;
  if (rawValue?.trim()) {
    try { source = JSON.parse(rawValue); }
    catch { source = fallback; }
  }
  if (!Array.isArray(source)) return [];
  const seen = new Set<string>();
  const result: StackLayerItem[] = [];
  // Preserva a primeira entrada de cada tipo e a ordem guardada no layout.
  for (const item of source) {
    const type = typeof item === "string" ? item.trim() : typeof item?.type === "string" ? item.type.trim() : "";
    if (!type || seen.has(type)) continue;
    seen.add(type);
    result.push({ type, enabled: item?.enabled !== false });
  }
  return result;
}

/** Recria a camada `type` como cartão comum, com opções próprias e ID reservado no host. */
export function stackLayerWidget<T extends StackWidget>(parent: T, type: string): T {
  let options: Record<string, string> = {};
  try {
    const raw: unknown = JSON.parse(parent.options?.[`layer-${type}`] ?? "{}");
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      options = Object.fromEntries(Object.entries(raw).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
    }
  } catch {
    // Camadas sem opções válidas usam os padrões do próprio cartão.
  }
  return { ...parent, id: `${parent.id}\u001f${type}`, type, title: "", options };
}

/** Monta exclusivamente a camada ativa de `stack` na página `pageId`. */
export function renderSmartStack<T extends StackWidget>(
  stack: T,
  pageId: string,
  escape: (value: string) => string,
  renderLayer: (widget: T) => string,
): string {
  const layers = parseStackWidgetList(stack.options?.widgets).filter((layer) => layer.enabled && PANEL_STACK_TYPES.has(layer.type));
  if (!layers.length) return '<div class="tk-pw">Adicione uma camada compatível nas opções da pilha.</div>';
  const key = JSON.stringify([pageId, stack.id]);
  const rawInterval = stack.options?.interval ?? "10";
  const interval = /^\d+$/.test(rawInterval) ? Math.min(300, Number(rawInterval)) * 1000 : 10_000;
  const signature = `${layers.map((item) => item.type).join(",")}:${interval}`;
  let rotation = rotations.get(key);
  if (rotation?.signature !== signature) {
    rotation = { signature, index: 0, elapsed: 0, paintedAt: 0 };
    rotations.set(key, rotation);
  }
  const layer = layers[rotation.index];
  return `<div class="tk-stack" data-pw-stack="${escape(stack.id)}" data-pw-stack-key="${escape(key)}" data-pw-stack-size="${layers.length}" data-pw-stack-interval="${interval}">
    <div class="tk-stack-layer" data-pw-layer="${escape(layer.type)}">${renderLayer(stackLayerWidget(stack, layer.type))}</div>
    ${layers.length > 1 ? `<div class="tk-pw-buttons tk-stack-nav">
      <button type="button" data-pw-stack-move="-1" aria-label="Camada anterior">‹</button>
      ${stack.options?.showDots !== "false" ? `<span class="tk-stack-dots" role="status" aria-label="Camada ${rotation.index + 1} de ${layers.length}">${layers.map((_, index) => `<i aria-hidden="true"${index === rotation.index ? ' class="is-active"' : ""}></i>`).join("")}</span>` : ""}
      <button type="button" data-pw-stack-move="1" aria-label="Próxima camada">›</button></div>` : ""}</div>`;
}

/** Troca uma camada do `stack` e reinicia o tempo dado à seleção manual ou automática. */
function moveLayer(stack: HTMLElement, direction: number): boolean {
  const rotation = rotations.get(stack.dataset.pwStackKey ?? "");
  const size = Number(stack.dataset.pwStackSize);
  if (!rotation || size < 2) return false;
  rotation.index = (rotation.index + direction + size) % size;
  rotation.elapsed = 0;
  rotation.paintedAt = 0;
  return true;
}

/** Aciona o botão manual `button`; o chamador monta a camada nova quando retorna verdadeiro. */
export function moveSmartStack(button: HTMLButtonElement): boolean {
  const stack = button.closest<HTMLElement>("[data-pw-stack]");
  return !!stack && moveLayer(stack, button.dataset.pwStackMove === "-1" ? -1 : 1);
}

/** Acumula somente o tempo visível em `root`, ignorando lacunas quando o palco esteve fora de vista. */
export function advanceVisibleStacks(root: ParentNode | null, now = performance.now()): boolean {
  if (!root || document.hidden) return false;
  let changed = false;
  // O chamador fornece somente a página ativa, sem renderizar as outras camadas.
  for (const stack of root.querySelectorAll<HTMLElement>("[data-pw-stack]")) {
    const interval = Number(stack.dataset.pwStackInterval);
    const rotation = rotations.get(stack.dataset.pwStackKey ?? "");
    if (!rotation || !interval || Number(stack.dataset.pwStackSize) <= 1) continue;
    const elapsed = now - rotation.paintedAt;
    if (rotation.paintedAt && elapsed > 0 && elapsed <= 500) rotation.elapsed += elapsed;
    rotation.paintedAt = now;
    if (rotation.elapsed >= interval) changed = moveLayer(stack, 1) || changed;
  }
  return changed;
}
