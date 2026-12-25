import type { GadgetsDeckCommand, GadgetsObsState } from "./gadgets-hub.js";
import { tapPending } from "./panel-status.js";

/** Cartão salvo ou camada do Smart Stack. */
interface ObsWidget {
  id: string;
  type: string;
  w: number;
  options?: Record<string, string>;
}

/** Tecla de um cartão do OBS, com o comando e o pedido de segundo toque. */
export interface ObsKey {
  label: string;
  on: boolean;
  command: GadgetsDeckCommand;
  confirm?: boolean;
}

const HEADS: Readonly<Record<string, string>> = {
  obs: "OBS Studio", "obs-mixer": "Mixer do OBS", "obs-scenes": "Cenas do OBS", "obs-sources": "Fontes do OBS",
  "obs-recording": "Gravação e transmissão", "obs-replay": "Replay do OBS", "obs-transition": "Transição do OBS", "obs-camera": "Câmera virtual",
};
const BLUE = "#38bdf8";
const RED = "#e84a58";
/** Durações oferecidas, iguais a `OBS_DURATIONS` no Core. */
const DURATIONS = [300, 500, 1000, 2000] as const;

/** Indica se o cartão mostra dados do OBS. */
export const isObsCard = (type: string): boolean => Object.hasOwn(HEADS, type);

/** Duração em segundos como `4:05` ou `1:04:05`. */
export function obsClock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const [hours, minutes, rest] = [Math.floor(total / 3600), Math.floor(total / 60) % 60, String(total % 60).padStart(2, "0")];
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}

/** Resumo da gravação e da transmissão em uma linha, igual a `obs_activity` no Core. */
export function obsActivity(obs: Partial<GadgetsObsState>): string {
  const parts = [
    ...(obs.streamSec != null ? [`No ar ${obsClock(obs.streamSec)}`] : []),
    ...(obs.recordSec != null ? [`${obs.recordPaused ? "Pausada" : "Gravando"} ${obsClock(obs.recordSec)}`] : []),
  ];
  return parts.join(" · ") || "Em espera";
}

/** Aviso curto da placa quando não há o que mostrar, igual a `obs_note` no Core. */
export function obsNote(type: string, obs: Partial<GadgetsObsState>): string {
  switch (obs.status) {
    case "ready": return type === "obs-replay" ? "Habilite o replay no OBS" : type === "obs-camera" ? "Câmera virtual ausente" : "Nada para mostrar";
    case "off": return "Conecte o OBS nas opções";
    case "auth": return "Senha do OBS recusada";
    case "closed": return "OBS fechado";
    case "connecting": return "Conectando ao OBS";
    default: return "Salve a página";
  }
}

/** Explica no Painel e no celular o que falta para o cartão funcionar. */
function obsHelp(type: string, obs: Partial<GadgetsObsState>): string {
  switch (obs.status) {
    case "ready": return type === "obs-replay" ? "Habilite o buffer de replay em Configurações › Saída, no OBS."
      : type === "obs-camera" ? "O OBS não informou uma câmera virtual." : "O OBS não informou nada para este cartão.";
    case "off": return "Informe a porta e a senha do OBS nas opções deste cartão, no Painel do PC.";
    case "auth": return "O OBS recusou a senha. Confira em Ferramentas › Configurações do servidor WebSocket.";
    case "closed": return "Abra o OBS neste PC e ative o servidor WebSocket.";
    case "connecting": return "Conectando ao OBS.";
    default: return "Salve a página para conectar ao OBS.";
  }
}

/** Teclas do cartão. Na placa (`board`), a transmissão fica de fora, porque ela não pede confirmação. */
export function obsKeys(widget: Pick<ObsWidget, "id" | "type">, obs: Partial<GadgetsObsState>, board = false): ObsKey[] {
  if (obs.status !== "ready") return [];
  const key = (label: string, on: boolean, action: string, want: boolean, name = "", value = 0): ObsKey =>
    ({ label, on, command: { kind: "obs", widgetId: widget.id, action, name, value, on: want } });
  const recording = obs.recordSec != null;
  const live = obs.streamSec != null;
  const record = key(!recording ? "Gravar" : board ? "Parar" : "Parar gravação", recording, "record", !recording);
  const stream = { ...key(live ? "Sair do ar" : "Transmitir", live, "stream", !live), confirm: true };
  switch (widget.type) {
    case "obs": return [record, stream];
    case "obs-scenes": return (obs.scenes ?? []).map((name) => key(name, name === obs.scene, "scene", true, name));
    case "obs-sources": return (obs.sources ?? []).map((item) => key(item.name, item.visible, "source", !item.visible, "", item.id));
    case "obs-recording": return [
      record,
      ...(recording ? [key(obs.recordPaused ? "Continuar" : "Pausar", Boolean(obs.recordPaused), "pause", !obs.recordPaused)] : []),
      ...(board ? [] : [stream]),
    ];
    case "obs-replay": return obs.replay == null ? [] : obs.replay
      ? [key("Salvar replay", false, "save_replay", true), key("Desligar", true, "replay", false)]
      : [key("Ligar replay", false, "replay", true)];
    case "obs-transition": return (obs.transitions ?? []).map((name) => key(name, name === obs.transition, "transition", true, name));
    case "obs-camera": return obs.camera == null ? [] : [key(obs.camera ? "Desligar câmera" : "Ligar câmera", obs.camera, "camera", !obs.camera)];
    default: return [];
  }
}

/** Explica em PT-BR a falha devolvida pelo host para um comando do OBS. */
export function obsErrorText(code: string): string | null {
  if (code.includes("obs_control_not_allowed")) return "Ligue a opção de controlar o OBS neste cartão e salve.";
  if (code.includes("obs_not_ready")) return "O OBS não está conectado.";
  if (code.includes("obs_item_missing")) return "Esse item não existe mais no OBS.";
  if (code.includes("obs_refused")) return "O OBS não aceitou o comando. Confira a configuração de saída nele.";
  if (code.includes("obs_no_reply") || code.includes("obs_busy")) return "O OBS demorou a responder.";
  if (code.includes("obs_connection_invalid")) return "Confira a porta e a senha do OBS.";
  return null;
}

/** Monta um cartão do OBS.
 * @param widget Cartão ou camada (entrada).
 * @param state Estado informado pelo PC (entrada).
 * @param ns Prefixo das classes da interface (entrada).
 * @param escape Escapa texto para HTML e atributos (entrada).
 * @returns HTML do cartão, ou `null` quando o tipo não pertence a este módulo.
 */
export function renderPanelObs(
  widget: ObsWidget,
  state: Partial<GadgetsObsState> | undefined,
  ns: "tm" | "gh-lp",
  escape: (value: string) => string,
): string | null {
  if (!isObsCard(widget.type)) return null;
  const obs = state ?? {};
  const { type, options } = widget;
  const control = options?.control === "true";
  const active = obs.streamSec != null || obs.recordSec != null;
  const button = ns === "tm" ? "tm-deck-btn" : "gh-lp-deck-btn";
  const message = (text: string): string => `<span class="${ns}-stat-sub">${escape(text)}</span>`;
  const card = (note: string, body: string): string => `<div class="tk-tele tk-aud">
    <div class="tk-tele-head"><span class="${ns}-stat-lbl" style="color:${active && (type === "obs" || type === "obs-recording") ? RED : BLUE};">${escape(options?.title?.trim() || HEADS[type])}</span>
      ${note ? `<span class="tk-tele-note">${escape(note)}</span>` : ""}</div>${body}</div>`;
  const attrs = (command: GadgetsDeckCommand): string => `data-pw-deck="${escape(JSON.stringify(command))}" ${control ? "" : "disabled"}`;
  /** Teclas do cartão. As que pedem confirmação mostram o segundo toque. */
  const grid = (keys: readonly ObsKey[], columns: number): string => `<div class="tk-keys" style="--tk-cols:${Math.max(1, Math.min(columns, keys.length))};">${keys.map((item) => {
    const confirm = item.confirm ? `${widget.id}:stream` : "";
    const label = confirm && tapPending(confirm) ? "Confirmar" : item.label;
    return `<button type="button" class="${button}" aria-pressed="${item.on}" title="${escape(item.label)}" ${confirm ? `data-pw-confirm="${escape(confirm)}"` : ""} ${attrs(item.command)}>${escape(label)}</button>`;
  }).join("")}</div>`;
  const readOnly = control ? "" : "Só leitura";

  if (obs.status !== "ready") return card("", message(obsHelp(type, obs)));
  const keys = obsKeys(widget, obs);
  const columns = widget.w >= 6 ? 3 : widget.w >= 3 ? 2 : 1;

  if (type === "obs-mixer") {
    const inputs = obs.inputs ?? [];
    if (!inputs.length) return card("", message("Nenhuma entrada de áudio no OBS."));
    const chip = ns === "tm" ? "tm-chip" : "gh-cat-chip";
    return card(readOnly, `<div class="tk-aud-list">${inputs.map((input) => {
      const name = escape(input.name);
      const command = (action: string, on: boolean): GadgetsDeckCommand => ({ kind: "obs", widgetId: widget.id, action, name: input.name, value: input.percent, on });
      return `<div class="tk-aud-row"><span class="tk-aud-name" title="${name}">${name}</span>
        <input type="range" class="${ns}-vol-range" min="0" max="100" value="${input.percent}" aria-label="Volume de ${name} no OBS" ${attrs(command("volume", true))} />
        <button type="button" class="${chip} tk-aud-mute" aria-pressed="${input.muted}" aria-label="${input.muted ? "Reativar" : "Silenciar"} ${name}" ${attrs(command("mute", !input.muted))}>${input.muted ? "Mudo" : `${input.percent}%`}</button></div>`;
    }).join("")}</div>`);
  }
  if (type === "obs") {
    const scenes = (obs.scenes ?? []).map((name): ObsKey =>
      ({ label: name, on: name === obs.scene, command: { kind: "obs", widgetId: widget.id, action: "scene", name, value: 0, on: true } }));
    return card(obsActivity(obs), `<strong class="tk-status-value tk-obs-scene">${escape(obs.scene || "Sem cena")}</strong>
      ${options?.scenes !== "false" && scenes.length ? grid(scenes, columns) : ""}<div class="tk-obs-main">${grid(keys, 2)}</div>`);
  }
  if (!keys.length) return card("", message(obsHelp(type, obs)));
  if (type === "obs-recording") return card(readOnly, `${obsActivity(obs).split(" · ").map((part) => `<strong class="tk-status-value tk-obs-scene">${escape(part)}</strong>`).join("")}${grid(keys, 3)}`);
  if (type === "obs-transition") {
    const duration = obs.transitionMs;
    const lengths = duration == null ? [] : [...new Set([...DURATIONS, duration])].sort((a, b) => a - b).map((value): ObsKey =>
      ({ label: value % 1000 ? `${value} ms` : `${value / 1000} s`, on: value === duration, command: { kind: "obs", widgetId: widget.id, action: "duration", name: "", value, on: true } }));
    return card(duration == null ? "Sem duração" : `${duration} ms`, `${grid(keys, columns)}${lengths.length ? `<div class="tk-obs-main">${grid(lengths, 5)}</div>` : ""}`);
  }
  const situation = type === "obs-replay" ? (obs.replay ? "Ligado" : "Desligado") : type === "obs-camera" ? (obs.camera ? "Ligada" : "Desligada") : readOnly;
  return card(control ? situation : [situation, readOnly].filter((text, at, all) => text && all.indexOf(text) === at).join(" · "), grid(keys, columns));
}
