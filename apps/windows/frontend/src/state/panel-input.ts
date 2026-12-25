import type { GadgetsDeckCommand, GadgetsPcService, GadgetsPcState } from "./gadgets-hub.js";
import { tapPending } from "./panel-status.js";

/** Cartão salvo ou camada do Smart Stack. */
interface InputWidget {
  id: string;
  type: string;
  w: number;
  h?: number;
  options?: Record<string, string>;
}

/** Situação do ditado no celular. O Painel do PC não envia este dado e usa o ditado do Windows. */
export interface PanelVoice {
  /** `app`: reconhecimento do Android. `keyboard`: ditado do teclado do aparelho. */
  mode: "app" | "keyboard";
  /** Cartão que está ouvindo, ou vazio. */
  widgetId: string;
  text: string;
}

/** Ajustes do Trackpad já convertidos e dentro dos limites. */
export interface TrackpadOptions {
  sensitivity: number;
  acceleration: boolean;
  holdMs: number;
  scrollSpeed: number;
  naturalScroll: boolean;
  scrollBar: "left" | "right" | "none";
  scrollWidth: number;
  haptics: "off" | "light" | "normal" | "strong";
  scrollHaptics: boolean;
}

/** Cartão e ajustes gravados na superfície do Trackpad, lidos quando o dedo encosta nela. */
export interface TrackpadTarget extends TrackpadOptions {
  widgetId: string;
}

const HEADS: Readonly<Record<string, readonly [string, string]>> = {
  trackpad: ["Trackpad", "#2ee0b6"], dictate: ["Ditado", "#f06c4e"], services: ["Serviços", "#40d67e"],
};

/** Lê os ajustes do Trackpad. Um valor ausente ou inválido usa o padrão do catálogo. */
export function trackpadOptions(options: Record<string, string> | undefined): TrackpadOptions {
  const number = (key: string, fallback: number, min: number, max: number): number => {
    const value = Number(options?.[key]?.trim() || NaN);
    return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
  };
  const choice = <T extends string>(key: string, values: readonly T[], fallback: T): T => values.find((value) => value === options?.[key]) ?? fallback;
  return {
    sensitivity: number("sensitivity", 1, 0.2, 5), acceleration: options?.acceleration !== "false", holdMs: number("holdDuration", 350, 150, 1500),
    scrollSpeed: number("scrollSpeed", 1, 0.2, 5), naturalScroll: options?.naturalScroll === "true",
    scrollBar: choice("scrollBar", ["left", "right", "none"], "right"), scrollWidth: number("scrollBarWidth", 36, 20, 90),
    haptics: choice("haptics", ["off", "light", "normal", "strong"], "normal"), scrollHaptics: options?.scrollHaptics === "true",
  };
}

/** Nomes dos serviços marcados na opção `ids`. Eles podem ter espaços e `$`. */
export function chosenServices(options: Record<string, string> | undefined): string[] {
  try {
    const list: unknown = JSON.parse(options?.ids || "[]");
    return Array.isArray(list) ? [...new Set(list.filter((name): name is string => typeof name === "string" && name !== ""))] : [];
  } catch {
    return [];
  }
}

/** Situação do serviço em uma palavra, igual a `service_status` no Core. */
export function serviceStatus(service: Pick<GadgetsPcService, "status">): string {
  const names: Readonly<Record<string, string>> = { running: "Ativo", starting: "Iniciando", stopping: "Parando", paused: "Pausado" };
  return names[service.status] ?? "Parado";
}

/** Serviços do cartão, na ordem escolhida, sem os que não existem mais. */
export const cardServices = (widget: Pick<InputWidget, "options">, pc: Partial<GadgetsPcState>): GadgetsPcService[] =>
  chosenServices(widget.options).flatMap((name) => (pc.services ?? []).filter((item) => item.id.toLowerCase() === name.toLowerCase()));

/** Explica em PT-BR a falha devolvida pelo host para mouse, ditado ou serviço. */
export function inputErrorText(code: string): string | null {
  if (code.includes("input_opt_in_required")) return "Ative o trackpad e o ditado em Conexões, no Painel do PC.";
  if (code.includes("input_control_not_allowed")) return "Ligue a permissão deste cartão nas opções e salve.";
  if (code.includes("dictation_invalid")) return "O ditado precisa ter até 1.000 caracteres.";
  if (code.includes("service_denied")) return "O Windows exige administrador para esse serviço.";
  if (code.includes("service_has_dependents")) return "Outro serviço ativo depende desse. Pare o outro primeiro.";
  if (code.includes("service_disabled")) return "Esse serviço está desativado no Windows.";
  if (code.includes("service_refused")) return "Esse serviço não aceita ser parado agora.";
  if (code.includes("service_missing")) return "Esse serviço não existe mais.";
  if (code.includes("service_")) return "O Windows não concluiu a ação nesse serviço.";
  return null;
}

/** Monta os cartões Trackpad, Ditado e Serviços.
 * @param widget Cartão ou camada (entrada).
 * @param state Estado informado pelo PC (entrada).
 * @param ns Prefixo das classes da interface; `tm` é o celular (entrada).
 * @param escape Escapa texto para HTML e atributos (entrada).
 * @param voice Situação do ditado no celular (entrada).
 * @returns HTML do cartão, ou `null` quando o tipo não pertence a este módulo.
 */
export function renderPanelInput(
  widget: InputWidget,
  state: Partial<GadgetsPcState> | undefined,
  ns: "tm" | "gh-lp",
  escape: (value: string) => string,
  voice?: PanelVoice,
): string | null {
  if (!Object.hasOwn(HEADS, widget.type)) return null;
  const pc = state ?? {};
  const { options, type } = widget;
  const [defaultTitle, color] = HEADS[type];
  const buttonClass = ns === "tm" ? "tm-deck-btn" : "gh-lp-deck-btn";
  const allowed = options?.control === "true";
  const message = (text: string): string => `<span class="${ns}-stat-sub">${escape(text)}</span>`;
  const card = (note: string, body: string): string => `<div class="tk-tele tk-aud">
    <div class="tk-tele-head"><span class="${ns}-stat-lbl" style="color:${color};">${escape(options?.title?.trim() || defaultTitle)}</span>
      ${note ? `<span class="tk-tele-note">${escape(note)}</span>` : ""}</div>${body}</div>`;
  const send = (action: string, target = ""): string =>
    `data-pw-deck="${escape(JSON.stringify({ kind: "pc", widgetId: widget.id, action, target } satisfies GadgetsDeckCommand))}"`;

  if (type === "services") {
    const items = cardServices(widget, pc);
    if (!chosenServices(options).length) return card("", message("Escolha os serviços nas opções deste cartão, no Painel do PC."));
    if (!items.length) return card("", message("Os serviços deste cartão não foram encontrados."));
    const chip = ns === "tm" ? "tm-chip" : "gh-cat-chip";
    /** Botão de um serviço. Parar e reiniciar pedem o segundo toque. */
    const act = (item: GadgetsPcService, action: string, label: string, confirm: boolean): string => {
      const pending = `${widget.id}:${action}:${item.id}`;
      return `<button type="button" class="${chip}" aria-label="${label} ${escape(item.label)}" ${confirm ? `data-pw-confirm="${escape(pending)}" data-pw-label="${label}"` : ""} ${send(action, item.id)}>${confirm && tapPending(pending) ? "Confirmar" : label}</button>`;
    };
    const rows = items.map((item) => {
      const on = item.status === "running";
      const buttons = !allowed ? "" : on ? act(item, "service_restart", "Reiniciar", true) + act(item, "service_stop", "Parar", true)
        : item.status === "stopped" ? act(item, "service_start", "Iniciar", false) : "";
      return `<div class="tk-status-row"><i style="${on ? "background:#40d67e;border-color:#40d67e;" : ""}"></i><span>${escape(item.label)}<small>${serviceStatus(item)}</small></span><span class="tk-svc-acts">${buttons}</span></div>`;
    });
    const active = items.filter((item) => item.status === "running").length;
    return card(`${active} de ${items.length} ativos`, `<div class="tk-aud-list">${rows.join("")}</div>`);
  }

  if (!pc.inputAllowed) return card("", message("Ative o trackpad e o ditado em Conexões, no Painel do PC."));
  if (!allowed) return card("", message("Ligue a permissão deste cartão nas opções e salve a página."));

  if (type === "trackpad") {
    const { scrollBar, scrollWidth } = trackpadOptions(options);
    const strip = scrollBar === "none" ? "" : `<span class="tk-pad-scroll" data-pw-pad-scroll style="${scrollBar}:0;width:${scrollWidth}px;" aria-hidden="true"></span>`;
    const hint = ns === "tm" ? "Toque para clicar, dois dedos para o botão direito" : "Use este cartão no celular";
    const buttons = ([["left", "Esquerdo"], ["middle", "Meio"], ["right", "Direito"]] as const).map(([id, label]) =>
      `<button type="button" class="${buttonClass}" ${ns === "tm" ? `data-pw-pad-button="${id}" data-pw-pad-card="${escape(widget.id)}"` : "disabled"}>${label}</button>`).join("");
    return `<div class="tk-tele tk-pad-card"><div class="tk-pad" ${ns === "tm" ? `data-pw-pad="${escape(JSON.stringify({ widgetId: widget.id, ...trackpadOptions(options) } satisfies TrackpadTarget))}"` : ""}><span>${hint}</span>${strip}</div>
      <div class="tk-pad-keys">${buttons}</div></div>`;
  }

  // Sem microfone próprio, o Painel do PC usa o ditado do Windows. A opção `mic` leva o celular ao mesmo caminho.
  if (!voice || options?.mic === "pc") {
    return card("Na janela em uso", `<button type="button" class="${buttonClass} tk-dictate" ${send("windows_dictation")}>Abrir o ditado do Windows</button>`);
  }
  const listening = voice.widgetId === widget.id;
  const text = listening ? voice.text || "Ouvindo…" : voice.mode === "app" ? "Toque e fale" : "Toque e use o microfone do teclado";
  return card(options?.enter === "true" ? "Digita e tecla Enter" : "Digita na janela em uso",
    `<button type="button" class="${buttonClass} tk-dictate" aria-pressed="${listening}" data-pw-dictate="${escape(widget.id)}">
      <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg><span>${escape(text)}</span></button>`);
}
