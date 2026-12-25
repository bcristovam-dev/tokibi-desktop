import { clockText, normalizeNoteText, stopwatchElapsed, timerRemaining } from "./panel-widget-values.js";

/** Estado de um cartão salvo enviado pelo host Windows. Os tempos usam milissegundos. */
export interface PanelWidgetView {
  count?: number;
  durationMs?: number;
  storedMs?: number;
  anchorMs?: number;
  laps?: number[];
  tasks?: { id: string; title: string; done: boolean }[];
}

/** Páginas por ID e, dentro de cada página, cartões por ID. */
export type PanelViews = Record<string, Record<string, PanelWidgetView>>;

/** Ação validada pelo host contra o cartão e as opções salvas. */
type FocusActionKind = "focus_start" | "focus_pause" | "focus_resume" | "focus_reset" | "focus_skip" | "focus_clear_profile";

export type PanelWidgetAction = { kind: "start" | "pause" | "reset" | "lap" | "count_up" | "count_down" | "count_reset" | FocusActionKind }
  | { kind: "preset"; minutes: number }
  | { kind: "focus_profile"; index: number }
  | { kind: "open_playlist"; shortcutId: string }
  | { kind: "set_task"; id: string; done: boolean };

/** Projeção de atalho usada pelo cartão. No Companion, o host só envia os metadados e a elegibilidade. */
interface PlaylistShortcut {
  id: string;
  label: string;
  action?: string;
  target?: string;
  externalUrl?: boolean;
}

/** Widget em página salva ou rascunho, com as opções serializadas pelo editor. */
interface PanelWidget {
  id: string;
  type: string;
  title?: string;
  options?: Record<string, string>;
}

/** Dados do cartão e destino da navegação conforme a interface que monta a página. */
interface PanelWidgetContext {
  view?: PanelWidgetView;
  focus?: PanelFocusSignals;
  shortcuts?: readonly PlaylistShortcut[];
  enabled: boolean;
  localEnabled?: boolean;
  pages: { id: string; name: string; shown?: boolean }[];
  pageId: string;
  activePageId: string;
  navigation: "tm" | "gh-lp";
  escape: (value: string) => string;
}

/** Relógio confirmado pelo host. O prazo permite pintar segundos localmente entre snapshots. */
export interface PanelFocusSignals {
  focusPhase?: string;
  focusRemainingSec?: number;
  focusTotalSec?: number;
  focusDeadlineMs?: number | null;
  focusIntention?: string;
  focusCueSeq?: number;
  focusCueVolume?: number;
}

/** Perfis usados enquanto a pessoa não cria os dela. Iguais aos de `panel_profile_lines` no Core. */
export const DEFAULT_PROFILES = ["Foco | 25 | 5 | 4 | 15", "Estudo | 50 | 10 | 3 | 20", "Leitura | 15 | 3"];
const FOCUS_ACTIONS: readonly string[] = ["focus_start", "focus_pause", "focus_resume", "focus_reset", "focus_skip", "focus_clear_profile"];
const FOCUS_LABELS: Record<string, string> = { focusing: "Foco", paused: "Foco pausado", break: "Pausa curta", long_break: "Pausa longa" };

const DEFAULT_QUOTES = ["Um passo de cada vez.", "Faça espaço para o que importa.", "Uma pausa também faz parte."];
const BREATH_IN = { label: "Inspire", phase: "in", seconds: 4 };
const BREATH_PATTERNS = {
  box: [BREATH_IN, { label: "Segure", phase: "full", seconds: 4 }, { label: "Expire", phase: "out", seconds: 4 }, { label: "Aguarde", phase: "empty", seconds: 4 }],
  slow: [BREATH_IN, { label: "Expire", phase: "out", seconds: 6 }],
};

/** Apenas um guia roda por tela. A escolha manual de frase dura até o próximo intervalo do cartão. */
let activeBreath: { key: string; startedMs: number } | undefined;
const manualQuotes = new Map<string, { intervalId: number; index: number }>();
const quoteLinesByElement = new WeakMap<HTMLElement, string[]>();

/** Lê `raw` do editor de linhas em JSON ou no formato antigo de uma entrada por linha. */
export function optionList(raw = ""): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.filter((item): item is string => typeof item === "string");
  } catch {
    // Uma opção de texto salva antes do editor JSON continua reconhecida.
  }
  return raw.split(/\r?\n/);
}

/** Identifica `shortcut` elegível para o cartão de playlists, usando a informação do host quando disponível. */
export function isPlaylistShortcut(shortcut: PlaylistShortcut): boolean {
  if (shortcut.action !== "url") return false;
  if (shortcut.externalUrl !== undefined) return shortcut.externalUrl;
  const url = shortcut.target?.trim() ?? "";
  return /^https?:\/\/[^/?#]+/i.test(url) && !/[\s\u0000-\u001f\u007f-\u009f"'<>]/u.test(url)
    && new TextEncoder().encode(url).length <= 260;
}

/** Renderiza o relógio ou os perfis de `widget` com as ações permitidas por `context`. */
function renderFocusWidget(widget: PanelWidget, context: PanelWidgetContext): string {
  const { enabled, escape, focus } = context;
  const opts = widget.options ?? {};
  const phase = focus?.focusPhase || "ready";
  const ready = phase === "ready" || phase === "idle";
  const disabled = enabled && focus ? "" : " disabled";
  const profile = focus?.focusIntention || "";
  if (widget.type === "focus-profile") {
    const configured = optionList(opts.profiles).map((line) => line.trim()).filter(Boolean).slice(0, 12);
    const profiles = configured.length ? configured : DEFAULT_PROFILES;
    const profileDisabled = ready ? disabled : " disabled";
    return `<div class="tk-pw"><span class="tk-pw-label">${escape(opts.title || "Perfis de foco")}</span>
      <div class="tk-pw-buttons">${profiles.map((line, index) => {
        const [rawName, rawMinutes] = line.split("|").map((item) => item.trim());
        const name = [...rawName.replace(/[\u0000-\u001f\u007f-\u009f]/g, "").replace(/\s+/g, " ")].slice(0, 80).join("");
        const minutes = /^\d+$/.test(rawMinutes ?? "") && Number(rawMinutes) >= 1 && Number(rawMinutes) <= 180 ? Number(rawMinutes) : 25;
        return `<button type="button" data-pw-action="focus_profile" data-pw-profile="${index}" aria-pressed="${profile === name}"${name ? profileDisabled : " disabled"}>${escape(name || "Perfil sem nome")} · ${minutes} min</button>`;
      }).join("")}
      ${profile ? `<button type="button" data-pw-action="focus_clear_profile"${profileDisabled}>Usar opções do Pomodoro</button>` : ""}</div>
      ${!ready ? '<small>Encerre a etapa para trocar de perfil.</small>' : ""}</div>`;
  }
  const rest = phase === "break" || phase === "long_break";
  const running = Boolean(focus?.focusDeadlineMs);
  const step = /^\d+$/.test(opts.focus ?? "") ? Number(opts.focus) : 25;
  const seqStart = /^\s*(\d+)\s+focus(?:\s*,|\s*$)/.exec(opts.sequence ?? "");
  const draft = seqStart ? Number(seqStart[1]) : step;
  const initialSeconds = (draft >= 1 && draft <= 180 ? draft : 25) * 60;
  const seconds = ready && !profile ? initialSeconds : (focus?.focusRemainingSec ?? initialSeconds);
  const label = FOCUS_LABELS[phase] || "Pomodoro";
  const action = ready ? "focus_start" : running ? "focus_pause" : "focus_resume";
  const buttonLabel = ready ? "Iniciar" : running ? "Pausar" : "Continuar";
  return `<div class="tk-pw" data-pw-focus-deadline="${Number(focus?.focusDeadlineMs) || 0}">
    <span class="tk-pw-label">${label}${profile ? ` · ${escape(profile)}` : ""}</span>
    <strong class="tk-pw-time" data-pw-time>${clockText(seconds * 1000)}</strong>
    <div class="tk-pw-buttons"><button type="button" data-pw-action="${action}"${disabled}>${buttonLabel}</button>
    ${rest ? `<button type="button" data-pw-action="focus_skip"${disabled}>Pular pausa</button>` : ""}
    ${!ready ? `<button type="button" data-pw-action="focus_reset"${disabled}>Zerar</button>` : ""}</div></div>`;
}

/** Lê a lista de frases salva e o intervalo em minutos, com os padrões do Painel e da placa. */
export function panelQuoteOptions(options: Record<string, string>): { lines: string[]; minutes: number } {
  const configured = optionList(options.quotes).map((line) => line.trim()).filter(Boolean);
  const rawMinutes = options.minutes?.trim() ?? "";
  const interval = /^[+-]?\d+$/.test(rawMinutes) ? Number(rawMinutes) : 30;
  return {
    lines: configured.length ? configured : DEFAULT_QUOTES,
    minutes: Math.min(1440, Math.max(1, interval)),
  };
}

/** Calcula o intervalo da frase desde a meia-noite local de 1970, inclusive ao atravessar dias. */
function quoteInterval(nowMs: number, minutes: number): number {
  const now = new Date(nowMs);
  const day = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000;
  return Math.floor((day * 1440 + now.getHours() * 60 + now.getMinutes()) / minutes);
}

/** Converte o intervalo `slot` em um índice válido da lista de `length` frases. */
export function quoteIndex(slot: number, length: number): number {
  return ((slot % length) + length) % length;
}

/** Separa o `line` configurado no formato `texto — autor`, preservando o resto da frase. */
export function quoteParts(line: string): { text: string; author: string } {
  const sep = line.indexOf(" — ");
  return sep < 0 ? { text: line, author: "" } : { text: line.slice(0, sep), author: line.slice(sep + 3) };
}

/** Seleciona a frase de `key` no intervalo de `nowMs`, considerando a escolha manual vigente. */
function currentQuote(key: string, lines: string[], minutes: number, nowMs: number): { intervalId: number; index: number } {
  const intervalId = quoteInterval(nowMs, minutes);
  const manual = manualQuotes.get(key);
  if (manual && manual.intervalId !== intervalId) manualQuotes.delete(key);
  return { intervalId, index: quoteIndex(manual?.intervalId === intervalId ? manual.index : intervalId, lines.length) };
}

/** Apresenta `ms` decorridos no cronômetro, incluindo décimos quando `tenths` estiver ativo. */
function stopwatchText(ms: number, tenths: boolean): string {
  const wholeSeconds = Math.floor(ms / 1000);
  return `${clockText(wholeSeconds * 1000)}${tenths ? `.${Math.floor((ms % 1000) / 100)}` : ""}`;
}

/** Monta o cartão de `widget` com estado, navegação e escape fornecidos por `context`. */
export function renderPanelWidget(widget: PanelWidget, context: PanelWidgetContext): string | null {
  if (widget.type === "pomodoro" || widget.type === "focus-profile") return renderFocusWidget(widget, context);
  const { escape, view, enabled, pages, activePageId, navigation } = context;
  const opts = widget.options ?? {};
  if (widget.type === "playlists") {
    const selected = new Set(optionList(opts.ids).map((id) => id.trim()).filter(Boolean));
    const openable = (context.shortcuts ?? []).filter((shortcut) => selected.has(shortcut.id) && isPlaylistShortcut(shortcut));
    const empty = selected.size ? "Os atalhos selecionados estão indisponíveis." : (context.shortcuts ?? []).some(isPlaylistShortcut) ? "Selecione os links nas opções do cartão." : "Cadastre um link em Atalhos, no Painel do PC.";
    return `<div class="tk-pw"><span class="tk-pw-label">${escape(opts.title?.trim() || "Abrir playlists")}</span>
      ${openable.length ? `<div class="tk-pw-buttons">${openable.map((shortcut) =>
        `<button type="button" data-pw-action="open_playlist" data-pw-shortcut="${escape(shortcut.id)}"${enabled ? "" : " disabled"}>${escape(shortcut.label)}</button>`).join("")}</div>`
        : `<span>${empty}</span>`}</div>`;
  }
  if (widget.type === "note" || widget.type === "label") {
    const text = normalizeNoteText(opts.text ?? widget.title, 1000);
    if (widget.type === "label") return `<div class="tk-pw tk-pw-title">${escape(text)}</div>`;
    const color = /^#[\da-f]{6}$/i.test(opts.color ?? "") ? opts.color : "#fbbf24";
    return `<div class="tk-pw tk-pw-note" style="--pw-note:${color}">${escape(text || "Escreva uma nota nas opções do cartão.")}</div>`;
  }
  if (widget.type === "pagebuttons") {
    const chosen = new Set(optionList(opts.ids).map((id) => id.trim()).filter(Boolean));
    const destinations = pages.filter((page) => page.shown !== false && (!chosen.size || chosen.has(page.id)));
    return `<div class="tk-pw"><span class="tk-pw-label">${escape(opts.title || "Páginas")}</span>
      <div class="tk-pw-buttons">${destinations.length ? destinations.map((page) =>
        `<button type="button" data-${navigation}-go="${escape(page.id)}"${page.id === activePageId ? ' aria-current="page"' : ""}>${escape(page.name)}</button>`).join("") : "<span>Nenhuma página disponível.</span>"}</div></div>`;
  }
  const disabled = enabled && view ? "" : " disabled";
  if (widget.type === "counter") {
    const count = view?.count ?? 0;
    const step = /^\+?\d+$/.test(opts.step ?? "") ? Number(opts.step) : 1;
    const increment = step >= 1 && step <= 100 ? step : 1;
    const color = /^#[\da-f]{6}$/i.test(opts.color ?? "") ? opts.color : "#a78bfa";
    return `<div class="tk-pw" style="--pw-accent:${color}"><span class="tk-pw-label">${escape(opts.label || "Contador")}</span>
      <strong class="tk-pw-time" role="status">${count.toLocaleString("pt-BR")}</strong>
      <div class="tk-pw-buttons"><button type="button" data-pw-action="count_down" aria-label="Subtrair ${increment}"${count === 0 ? " disabled" : disabled}>−${increment}</button>
      <button type="button" data-pw-action="count_up" aria-label="Somar ${increment}"${count >= 999_999_999 ? " disabled" : disabled}>+${increment}</button>
      <button type="button" data-pw-action="count_reset"${count === 0 ? " disabled" : disabled}>Zerar</button></div></div>`;
  }
  if (widget.type === "breathe" || widget.type === "quote") {
    const key = JSON.stringify([context.pageId, widget.id]);
    const localDisabled = (context.localEnabled ?? enabled) ? "" : " disabled";
    if (widget.type === "breathe") {
      const pattern = opts.pattern === "slow" ? "slow" : "box";
      return `<div class="tk-pw tk-pw-breathe" data-pw-breathe="${pattern}" data-pw-key="${escape(key)}" data-pw-phase="idle">
        <span class="tk-pw-label">Respirar</span>
        <div class="tk-pw-breath-row"><span class="tk-pw-breath-ring" aria-hidden="true"></span><span data-pw-breath-phase role="status">${pattern === "slow" ? "4–6" : "4–4–4–4"}</span><strong data-pw-breath-left aria-hidden="true"></strong></div>
        <div class="tk-pw-buttons"><button type="button" data-pw-local="breathe" aria-pressed="false"${localDisabled}>Iniciar</button></div></div>`;
    }
    const { lines, minutes } = panelQuoteOptions(opts);
    const current = currentQuote(key, lines, minutes, Date.now());
    const { text, author } = quoteParts(lines[current.index]);
    return `<div class="tk-pw tk-pw-quote" data-pw-quote="${escape(JSON.stringify(lines))}" data-pw-interval="${minutes}" data-pw-key="${escape(key)}">
      <blockquote data-pw-quote-text>${escape(text)}</blockquote><cite data-pw-quote-author${author ? "" : " hidden"}>${escape(author)}</cite>
      <div class="tk-pw-buttons"><button type="button" data-pw-local="quote"${lines.length <= 1 ? " disabled" : localDisabled}>Próxima</button></div></div>`;
  }
  if (widget.type === "checklist") {
    const rows = view?.tasks ?? (opts.source === "routines" ? [] : optionList(opts.items).map((title) => title.trim()).filter(Boolean)
      .map((title, index) => ({ id: String(index), title, done: false })));
    return `<div class="tk-pw"><span class="tk-pw-label">${escape(opts.title || (opts.source === "routines" ? "Rotinas" : "Lista de tarefas"))}</span>
      <div class="tk-pw-list">${rows.length ? rows.map((task) =>
        `<button type="button" data-pw-action="set_task" data-pw-task="${escape(task.id)}" aria-pressed="${task.done}"${disabled}>
          <span aria-hidden="true">${task.done ? "✓" : "○"}</span><span>${escape(task.title)}</span>
        </button>`).join("") : "<span>Nenhuma tarefa.</span>"}</div></div>`;
  }
  if (widget.type === "meeting-timer") {
    const rawLimit = Number(opts.minutes || 30);
    const limit = Number.isFinite(rawLimit) ? Math.min(600, Math.max(1, Math.round(rawLimit))) : 30;
    const anchor = view?.anchorMs ?? 0;
    const stored = view?.storedMs ?? 0;
    return `<div class="tk-pw" data-pw-clock="stopwatch" data-pw-stored="${stored}" data-pw-anchor="${anchor}" data-pw-limit="${limit * 60_000}" data-pw-state="${anchor ? "running" : "paused"}">
      <span class="tk-pw-label">${escape(opts.title?.trim() || "Timer de reunião")}</span>
      <strong class="tk-pw-time" data-pw-time>${clockText(stored)}</strong>
      <small data-pw-extra>Previsto: ${limit} min</small>
      <div class="tk-pw-buttons"><button type="button" data-pw-action="start"${disabled}>Iniciar</button>
      <button type="button" data-pw-action="pause"${disabled}>Pausar</button>
      <button type="button" data-pw-action="reset"${disabled}>Zerar</button></div></div>`;
  }
  if (widget.type !== "timer" && widget.type !== "stopwatch") return null;
  const timer = widget.type === "timer";
  const presets = [...new Set(optionList(opts.presets).map((value) => value.trim()).filter((value) => /^\+?\d+$/.test(value)).map(Number)
    .filter((value) => value >= 1 && value <= 180))];
  const minutes = presets.length ? presets : [1, 3, 5, 10, 15, 25];
  const anchor = Number.isSafeInteger(view?.anchorMs) ? view!.anchorMs! : 0;
  const stored = Number.isSafeInteger(view?.storedMs) ? view!.storedMs! : timer ? (minutes[0] ?? 1) * 60_000 : 0;
  const tenths = !timer && opts.showTenths !== "false";
  const laps = view?.laps ?? [];
  const color = timer && /^#[\da-f]{6}$/i.test(opts.color ?? "") ? opts.color : "#6ddccc";
  const vmState = anchor ? "running" : timer && stored === 0 ? "ended" : "paused";
  return `<div class="tk-pw" data-pw-clock="${widget.type}" data-pw-stored="${stored}" data-pw-anchor="${anchor}" data-pw-tenths="${tenths}" data-pw-state="${vmState}" style="--pw-accent:${color}">
    <span class="tk-pw-label">${escape(opts.label || (timer ? "Timer rápido" : "Cronômetro"))}</span>
    <strong class="tk-pw-time" data-pw-time>${timer ? clockText(stored) : stopwatchText(stored, tenths)}</strong>
    <span class="tk-pw-finished" role="status">Tempo esgotado</span>
    <div class="tk-pw-buttons">
      <button type="button" data-pw-action="start"${disabled}>Iniciar</button>
      <button type="button" data-pw-action="pause"${disabled}>Pausar</button>
      <button type="button" data-pw-action="reset"${disabled}>Zerar</button>
      ${timer ? minutes.map((value) => `<button type="button" data-pw-action="preset" data-pw-minutes="${value}"${disabled}>${value} min</button>`).join("") : `<button type="button" data-pw-action="lap"${disabled}>Volta</button>`}
    </div>
    ${!timer && laps.length ? `<ol class="tk-pw-laps" start="${Math.max(1, laps.length - 2)}">${laps.slice(-3).map((value, index) => {
      const lapIndex = Math.max(0, laps.length - 3) + index;
      return `<li>${stopwatchText(value - (laps[lapIndex - 1] ?? 0), tenths)}</li>`;
    }).join("")}</ol>` : ""}
    </div>`;
}

/** Decodifica um botão `button` emitido pelo cartão e calcula o novo estado desejado das tarefas. */
export function readPanelWidgetAction(button: HTMLButtonElement): PanelWidgetAction | null {
  const kind = button.dataset.pwAction;
  if (kind === "start" || kind === "pause" || kind === "reset" || kind === "lap") return { kind };
  if (kind === "count_up" || kind === "count_down" || kind === "count_reset") return { kind };
  if (kind && FOCUS_ACTIONS.includes(kind)) return { kind: kind as FocusActionKind };
  if (kind === "focus_profile") return { kind, index: Number(button.dataset.pwProfile) };
  if (kind === "open_playlist" && button.dataset.pwShortcut) return { kind, shortcutId: button.dataset.pwShortcut };
  if (kind === "preset") return { kind, minutes: Number(button.dataset.pwMinutes) };
  if (kind === "set_task" && button.dataset.pwTask !== undefined) return { kind, id: button.dataset.pwTask, done: button.getAttribute("aria-pressed") !== "true" };
  return null;
}

/** Lê as frases do `card` uma vez por montagem, evitando analisar JSON a cada atualização visual. */
function readQuoteLines(card: HTMLElement): string[] {
  let lines = quoteLinesByElement.get(card);
  if (!lines) {
    const configured = optionList(card.dataset.pwQuote).map((line) => line.trim()).filter(Boolean);
    lines = configured.length ? configured : DEFAULT_QUOTES;
    quoteLinesByElement.set(card, lines);
  }
  return lines;
}

/** Atualiza `element` somente quando seu conteúdo mudou para `text`. */
function updateText(element: Element | null, text: string): void {
  if (element && element.textContent !== text) element.textContent = text;
}

/** Monta a fase e os segundos restantes no `card` no instante local `now`; cartões inativos param de animar. */
function paintBreath(card: HTMLElement, now: number): void {
  const started = activeBreath?.key === card.dataset.pwKey ? activeBreath?.startedMs : undefined;
  const pattern = card.dataset.pwBreathe === "slow" ? "slow" : "box";
  let phase = "idle";
  let label = pattern === "slow" ? "4–6" : "4–4–4–4";
  let remaining = "";
  let progress = 0;
  if (started !== undefined) {
    const phases = BREATH_PATTERNS[pattern];
    const elapsed = Math.max(0, now - started) / 1000;
    let passed = elapsed % (pattern === "slow" ? 10 : 16);
    // Consome as fases do ciclo atual até encontrar a fase que contém o instante calculado.
    for (const current of phases) {
      if (passed < current.seconds) {
        phase = current.phase;
        label = current.label;
        remaining = `${Math.ceil(current.seconds - passed)} s`;
        if (phase === "in") progress = passed / current.seconds;
        if (phase === "full") progress = 1;
        if (phase === "out") progress = 1 - passed / current.seconds;
        break;
      }
      passed -= current.seconds;
    }
  }
  const scale = (1 + 0.6 * progress).toFixed(3);
  if (card.style.getPropertyValue("--pw-breath-scale") !== scale) {
    card.style.setProperty("--pw-breath-scale", scale);
  }
  if (card.dataset.pwPhase !== phase) card.dataset.pwPhase = phase;
  updateText(card.querySelector("[data-pw-breath-phase]"), label);
  updateText(card.querySelector("[data-pw-breath-left]"), remaining);
  const toggle = card.querySelector("[data-pw-local='breathe']");
  const running = started !== undefined;
  updateText(toggle, running ? "Parar" : "Iniciar");
  if (toggle?.getAttribute("aria-pressed") !== String(running)) toggle?.setAttribute("aria-pressed", String(running));
}

/** Mostra a frase ativa de `card` no instante local `now`, sem alterar a lista configurada. */
function paintQuote(card: HTMLElement, now: number): void {
  const lines = readQuoteLines(card);
  const key = card.dataset.pwKey ?? "";
  const current = currentQuote(key, lines, Number(card.dataset.pwInterval) || 30, now);
  const { text, author } = quoteParts(lines[current.index]);
  updateText(card.querySelector("[data-pw-quote-text]"), text);
  const byline = card.querySelector<HTMLElement>("[data-pw-quote-author]");
  updateText(byline, author);
  if (byline && byline.hidden !== !author) byline.hidden = !author;
}

/** Executa o controle local acionado por `button`; o cronômetro do guia e a próxima frase ficam nesta tela. */
export function triggerLocalPanelWidget(button: HTMLButtonElement): void {
  const card = button.closest<HTMLElement>("[data-pw-key]");
  if (button.disabled || !card?.dataset.pwKey) return;
  const key = card.dataset.pwKey;
  const now = Date.now();
  if (button.dataset.pwLocal === "breathe") {
    activeBreath = activeBreath?.key === key ? undefined : { key, startedMs: now };
    paintBreath(card, now);
  } else if (button.dataset.pwLocal === "quote") {
    const lines = readQuoteLines(card);
    const { intervalId, index } = currentQuote(key, lines, Number(card.dataset.pwInterval) || 30, now);
    manualQuotes.set(key, { intervalId, index: (index + 1) % lines.length });
    paintQuote(card, now);
  }
}

/** Atualiza os relógios de `root` com `now` (host) e os guias e frases com `localNow`; indica um timer recém-vencido. */
export function paintTimedPanelWidgets(root: ParentNode | null, now = Date.now(), localNow = Date.now()): boolean {
  if (!root || document.hidden) return false;
  let justEnded = false;
  // Os valores base são estáveis. Só o texto e a fase mudam a partir do relógio atual.
  for (const clock of root.querySelectorAll<HTMLElement>("[data-pw-clock]")) {
    const timer = clock.dataset.pwClock === "timer";
    const anchor = Number(clock.dataset.pwAnchor);
    const stored = Number(clock.dataset.pwStored);
    const ms = timer ? timerRemaining(anchor, stored, now) : stopwatchElapsed(anchor, stored, now);
    const phase = timer && ms === 0 ? "ended" : anchor ? "running" : "paused";
    const text = timer ? clockText(ms) : stopwatchText(ms, clock.dataset.pwTenths === "true");
    const readout = clock.querySelector("[data-pw-time]");
    if (readout && readout.textContent !== text) readout.textContent = text;
    // Na reunião, o tempo além do previsto ganha destaque.
    const limit = Number(clock.dataset.pwLimit);
    if (limit > 0) {
      const over = ms > limit;
      if (clock.dataset.pwOver !== String(over)) clock.dataset.pwOver = String(over);
      updateText(clock.querySelector("[data-pw-extra]"), over ? `Tempo extra: ${clockText(ms - limit)}` : `Previsto: ${limit / 60_000} min`);
    }
    if (clock.dataset.pwState !== phase) {
      justEnded ||= phase === "ended" && clock.dataset.pwState === "running";
      clock.dataset.pwState = phase;
    }
  }
  // Só a página visível recebe as fases do guia e a rotação das frases.
  for (const card of root.querySelectorAll<HTMLElement>("[data-pw-breathe], [data-pw-quote]")) {
    if (card.dataset.pwBreathe) paintBreath(card, localNow);
    else paintQuote(card, localNow);
  }
  // O host decide a próxima etapa. O cartão apenas exibe o saldo do prazo confirmado.
  for (const card of root.querySelectorAll<HTMLElement>("[data-pw-focus-deadline]")) {
    const deadline = Number(card.dataset.pwFocusDeadline);
    if (deadline > 0) updateText(card.querySelector("[data-pw-time]"), clockText(deadline - now));
  }
  return justEnded;
}
