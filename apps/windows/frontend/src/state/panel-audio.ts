import { deckItems, deckListErrorText } from "./panel-deck-lists.js";
import type { GadgetsAudioControlCommand, GadgetsAudioEndpoint, GadgetsAudioSession, GadgetsAudioTelemetry } from "./gadgets-hub.js";

/** Leituras de áudio aceitas pelos cartões. O Companion pode receber um host anterior, sem parte dos campos. */
export type PanelAudioReadings = Partial<GadgetsAudioTelemetry>;

/** Cartão salvo ou camada do Smart Stack. */
interface AudioWidget {
  id: string;
  type: string;
  w: number;
  h: number;
  options?: Record<string, string>;
}

/** Prefixo das classes da interface que monta o cartão: Companion (`tm`) ou Painel (`gh-lp`). */
type AudioNamespace = "tm" | "gh-lp";

type Escape = (value: string) => string;

/** Comando pronto para envio e aviso exibido quando o PC confirma. */
export interface PanelAudioAction {
  command: GadgetsAudioControlCommand;
  toast: string;
}

const MINT = "#2ee0b6";
const BLUE = "#58a6ff";
const AMBER = "#f4a83e";
const RED = "#f06c4e";

/** Títulos usados quando a opção `title` está vazia. As chaves são os tipos montados por este módulo. */
const TITLES: Readonly<Record<string, string>> = {
  "device-volume": "Volume do dispositivo", microphone: "Microfone", "panic-mute": "Silêncio de emergência",
  "audio-meter": "Níveis de áudio", spectrum: "", "audio-mixer": "Mixer de aplicativos", "app-volume": "Volume do aplicativo",
  "audio-outputs": "Saída de som", "audio-inputs": "Microfone padrão", "audio-balance": "Balanço dos canais",
  "push-to-talk": "Apertar para falar", "audio-profiles": "Perfis de áudio", "audio-ducking": "Ducking de áudio",
  "audio-routing": "Foco de aplicativo",
};

/** Cores das barras de pico por estilo: nível normal e nível alto. */
const BAR_COLORS: Readonly<Record<string, readonly [string, string]>> = {
  classic: ["#40d67e", "#f4a83e"], mint: ["#2ee0b6", "#2ee0b6"], gold: ["#e2bd83", "#e2bd83"], violet: ["#a78bfa", "#a78bfa"],
};

/** Intervalo de renovação do apertar-para-falar. O host solta o microfone após 5 s sem renovação. */
const TALK_RENEW_MS = 1_500;

/** Limita `value` a um percentual inteiro. */
const percent = (value: unknown): number => Math.max(0, Math.min(100, Math.round(Number(value) || 0)));

/** Texto da opção `key`, sem espaços nas pontas. */
const option = (widget: AudioWidget, key: string): string => widget.options?.[key]?.trim() ?? "";

const sameName = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** Dispositivo salvo na opção `device`, pelo nome ou pelo ID curto das páginas antigas.
 * @returns O dispositivo, `null` quando o escolhido não está conectado e `undefined` quando nada foi escolhido.
 */
export function chosenEndpoint(
  options: Record<string, string> | undefined,
  list: readonly GadgetsAudioEndpoint[],
): GadgetsAudioEndpoint | null | undefined {
  const wanted = options?.device?.trim();
  if (!wanted) return undefined;
  return list.find((item) => sameName(item.name, wanted) || item.id === wanted) ?? null;
}

/** Aplica a opção `labels` (`nome = rótulo`, um por linha) ao nome de um dispositivo. */
export function endpointLabel(options: Record<string, string> | undefined, name: string): string {
  // A primeira linha cujo nome aparece no dispositivo define o rótulo.
  for (const line of (options?.labels ?? "").split(/\r?\n/)) {
    const cut = line.indexOf("=");
    const from = line.slice(0, Math.max(0, cut)).trim().toLowerCase();
    const to = line.slice(cut + 1).trim();
    if (from && to && name.toLowerCase().includes(from)) return to;
  }
  return name;
}

/** Sessões que o cartão controla: todas, a escolhida em `application` ou, no cartão de um só, a que está tocando. */
export function chosenSessions(widget: Pick<AudioWidget, "type" | "options">, sessions: readonly GadgetsAudioSession[]): GadgetsAudioSession[] {
  const wanted = widget.options?.application?.trim() ?? "";
  const matches = wanted ? sessions.filter((item) => sameName(item.appName, wanted)) : [...sessions];
  if (widget.type !== "app-volume") return matches;
  return (wanted ? matches : matches.filter((item) => item.active && item.sessionKey !== "sys")).slice(0, 1);
}

/** Nível de ducking exibido: o que está valendo ou, desligado, o que este cartão vai aplicar. */
export function duckingLevel(options: Record<string, string> | undefined, audio: PanelAudioReadings): number {
  const saved = Number(options?.level?.trim() || Number.NaN);
  const level = audio.duckingEnabled || !Number.isFinite(saved) ? audio.duckingLevelPercent ?? 30 : saved;
  return Math.max(10, Math.min(90, Math.round(level)));
}

/** Atributos de um controle: comando, aviso e, nos deslizantes, o campo que recebe o valor. */
function commandAttrs(command: GadgetsAudioControlCommand, toast: string, escape: Escape, field = ""): string {
  return `data-pw-audio="${escape(JSON.stringify(command))}" data-pw-audio-say="${escape(toast)}"${field ? ` data-pw-audio-field="${field}"` : ""}`;
}

/** Lê o comando do controle tocado. Botões ignoram eventos de deslizante, e vice-versa.
 * @param target Origem do evento (entrada).
 * @param kind `click` para botões e `change` para deslizantes (entrada).
 */
export function readPanelAudioAction(target: EventTarget | null, kind: "click" | "change"): PanelAudioAction | null {
  const control = target instanceof Element ? target.closest<HTMLElement>("[data-pw-audio]") : null;
  if (!control || (control instanceof HTMLInputElement) !== (kind === "change")) return null;
  let command: Record<string, unknown>;
  try { command = JSON.parse(control.dataset.pwAudio ?? "") as Record<string, unknown>; }
  catch { return null; }
  let toast = control.dataset.pwAudioSay ?? "";
  const field = control.dataset.pwAudioField;
  if (field && control instanceof HTMLInputElement) {
    command[field] = percent(control.value);
    toast = `${toast}: ${command[field]}%`;
    // O balanço envia os dois canais, então lê o outro deslizante do mesmo cartão.
    for (const other of control.closest("[data-pw-audio-pair]")?.querySelectorAll<HTMLInputElement>("input[data-pw-audio-field]") ?? []) {
      command[other.dataset.pwAudioField ?? ""] = percent(other.value);
    }
  }
  return { command: command as unknown as GadgetsAudioControlCommand, toast };
}

/** Abre o microfone enquanto o botão de fala tocado em `target` estiver pressionado.
 * Os ouvintes ficam em `window`, porque o cartão é montado de novo durante a fala.
 * @param target Origem do `pointerdown` (entrada).
 * @param send Envia o comando; `renewal` indica repetição silenciosa (entrada).
 * @returns `true` quando a fala começou.
 */
export function startPushToTalk(target: EventTarget | null, send: (action: PanelAudioAction, renewal: boolean) => void): boolean {
  const button = target instanceof Element ? target.closest<HTMLButtonElement>("button[data-pw-ptt]") : null;
  if (!button || button.disabled) return false;
  const deviceId = button.dataset.pwPtt || null;
  const talk = (active: boolean): PanelAudioAction => ({
    command: { kind: "push_to_talk", active, deviceId, hold: active }, toast: active ? "Microfone aberto" : "Microfone restaurado",
  });
  const events = new AbortController();
  const renew = window.setInterval(() => send(talk(true), true), TALK_RENEW_MS);
  const stop = (): void => {
    if (events.signal.aborted) return;
    events.abort();
    window.clearInterval(renew);
    send(talk(false), false);
  };
  for (const name of ["pointerup", "pointercancel", "blur"]) window.addEventListener(name, stop, { signal: events.signal });
  document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); }, { signal: events.signal });
  send(talk(true), false);
  return true;
}

/** Explica em PT-BR a falha devolvida pelo host. */
export function audioErrorText(code: string): string {
  const known = deckListErrorText(code);
  if (known) return known;
  if (code.includes("audio_default_switch_failed")) return "O Windows não aceitou a troca. As configurações de som foram abertas no PC.";
  if (code.includes("unknown_audio_device_id")) return "Esse dispositivo não está mais conectado.";
  if (code.includes("unknown_audio_session_key")) return "Esse aplicativo não está mais reproduzindo som.";
  if (code.includes("wasapi_input_unavailable")) return "Nenhum microfone conectado.";
  if (code.includes("wasapi_panic_mute_incomplete")) return "Nem todos os dispositivos aceitaram o silêncio.";
  return `Controle de áudio indisponível (${code}).`;
}

/** Barra de nível somente de leitura. */
const track = (value: number | undefined, color: string): string =>
  `<div class="tk-tele-track"><i style="width:${percent(value)}%; background:${color};"></i></div>`;

/** Cabeçalho com título e detalhe. Sem os dois, nada é montado. */
function head(widget: AudioWidget, note: string, color: string, ns: AudioNamespace, escape: Escape): string {
  const title = option(widget, "title") || TITLES[widget.type];
  if (!title && !note) return "";
  return `<div class="tk-tele-head"><span class="${ns}-stat-lbl" style="color:${color};">${escape(title)}</span>
    ${note ? `<span class="tk-tele-note">${escape(note)}</span>` : ""}</div>`;
}

/** Controle com nome, deslizante e botão de mudo. */
interface SliderRow {
  name: string;
  value: number;
  muted?: boolean;
  /** Comando do deslizante sem o valor. */
  set: GadgetsAudioControlCommand;
  mute?: GadgetsAudioControlCommand;
  /** Substitui o nome por um botão, usado na escolha do dispositivo padrão. */
  pick?: { command: GadgetsAudioControlCommand; active: boolean };
}

/** Monta as linhas de `rows`. `vertical` coloca os deslizantes em pé, lado a lado. */
function sliders(rows: readonly SliderRow[], vertical: boolean, ns: AudioNamespace, escape: Escape): string {
  const chip = ns === "tm" ? "tm-chip" : "gh-cat-chip";
  return `<div class="tk-aud-list ${vertical ? "is-vertical" : ""}">${rows.map((row) => {
    const name = escape(row.name);
    return `<div class="tk-aud-row">
      ${row.pick
        ? `<button type="button" class="${chip} tk-aud-name" aria-pressed="${row.pick.active}" title="${name}" ${commandAttrs(row.pick.command, `Padrão: ${row.name}`, escape)}>${name}</button>`
        : `<span class="tk-aud-name" title="${name}">${name}</span>`}
      <input type="range" class="${ns}-vol-range" min="0" max="100" value="${percent(row.value)}" aria-label="Volume de ${name}" ${commandAttrs(row.set, row.name, escape, "percent")} />
      ${row.mute
        ? `<button type="button" class="${chip} tk-aud-mute" aria-pressed="${Boolean(row.muted)}" aria-label="${row.muted ? "Reativar" : "Silenciar"} ${name}" ${commandAttrs(row.mute, row.muted ? `${row.name}: som ativo` : `${row.name}: mudo`, escape)}>${row.muted ? "Mudo" : `${percent(row.value)}%`}</button>`
        : `<span class="tk-aud-mute">${percent(row.value)}%</span>`}</div>`;
  }).join("")}</div>`;
}

const endpointRow = (item: GadgetsAudioEndpoint, name = item.name): SliderRow => ({
  name, value: item.volumePercent, muted: item.muted,
  set: { kind: "device_volume", deviceId: item.id, percent: 0 },
  mute: { kind: "device_mute", deviceId: item.id, muted: !item.muted },
});

/** Colunas com os picos recentes. `cap` desenha a linha de topo e `segments` divide a coluna em blocos. */
function peakBars(widget: AudioWidget, history: readonly number[]): string {
  const spectrum = widget.type === "spectrum";
  const count = spectrum ? Math.max(4, Math.min(48, Math.round(Number(option(widget, "bars")) || 24))) : 24;
  const recent = history.slice(-count);
  const values = [...Array<number>(count - recent.length).fill(0), ...recent];
  const [low, high] = BAR_COLORS[option(widget, "style")] ?? BAR_COLORS.classic;
  const flag = (key: string): boolean => spectrum && !["false", "0"].includes(option(widget, key).toLowerCase());
  return `<div class="tk-aud-bars ${flag("segments") ? "is-segmented" : ""} ${flag("peaks") ? "has-cap" : ""}" aria-hidden="true">${values.map((value) => {
    const size = percent(value);
    return `<i style="height:${Math.max(3, size)}%; color:${size > 82 ? high : low};"></i>`;
  }).join("")}</div>`;
}

/** Monta um cartão de áudio com as leituras do host.
 * @param widget Cartão ou camada (entrada).
 * @param audio Leituras do áudio; campos ausentes indicam um host anterior (entrada).
 * @param ready Informa se o coletor já concluiu uma leitura (entrada).
 * @param ns Prefixo das classes da interface (entrada).
 * @param escape Escapa texto para HTML e atributos (entrada).
 * @returns HTML do cartão, ou `null` quando o tipo não pertence a este módulo.
 */
export function renderPanelAudio(widget: AudioWidget, audio: PanelAudioReadings, ready: boolean, ns: AudioNamespace, escape: Escape): string | null {
  // Com um dispositivo escolhido, o cartão Volume vira o controle dele.
  if (widget.type === "volume" && option(widget, "device")) widget = { ...widget, type: "device-volume" };
  if (!Object.hasOwn(TITLES, widget.type)) return null;
  const card = (note: string, color: string, body: string): string =>
    `<div class="tk-tele tk-aud">${head(widget, note, color, ns, escape)}${body}</div>`;
  const message = (text: string): string => `<span class="${ns}-stat-sub">${escape(text)}</span>`;
  if (!ready) return card("", BLUE, message("Aguardando leitura do Windows"));

  const outputs = audio.outputs ?? [];
  const inputs = audio.inputs ?? [];
  const sessions = audio.appSessions ?? [];
  const layout = option(widget, "layout");
  const upright = layout === "vertical";
  const missing = (): string => message(`${option(widget, "device")} não está conectado.`);
  const button = ns === "tm" ? "tm-deck-btn" : "gh-lp-deck-btn";

  switch (widget.type) {
    case "device-volume": {
      const picked = chosenEndpoint(widget.options, outputs);
      if (picked === null) return card("", MINT, missing());
      const device = picked ?? outputs.find((item) => item.isDefault);
      const row: SliderRow = device ? endpointRow(device) : {
        name: audio.defaultOutputName || "Saída padrão", value: audio.masterVolumePercent ?? 0, muted: audio.masterMuted,
        set: { kind: "master_volume", percent: 0 }, mute: { kind: "master_mute", muted: !audio.masterMuted },
      };
      return card("", MINT, sliders([row], upright, ns, escape) + (picked && picked.peakPercent === undefined ? "" : track(picked ? picked.peakPercent : device?.peakPercent ?? audio.masterPeakPercent, "#40d67e")));
    }
    case "microphone": {
      const device = chosenEndpoint(widget.options, inputs);
      if (device === null) return card("", BLUE, missing());
      if (!device && !audio.micAvailable) return card("", BLUE, message("Nenhum microfone conectado."));
      const row: SliderRow = device ? endpointRow(device) : {
        name: audio.defaultInputName || "Microfone", value: audio.micVolumePercent ?? 0, muted: audio.micMuted,
        set: { kind: "mic_volume", percent: 0 }, mute: { kind: "mic_mute", muted: !audio.micMuted },
      };
      const live = (!device || device.isDefault) && audio.micInUse;
      return card(row.muted ? "Mudo" : live ? "Em uso" : "Livre", live ? RED : BLUE,
        sliders([row], false, ns, escape) + track(device ? device.peakPercent : audio.micPeakPercent, RED));
    }
    case "panic-mute": {
      const silent = Boolean(audio.masterMuted) && (!audio.micAvailable || Boolean(audio.micMuted));
      return card("", "#e84a58", `<button type="button" class="${button} tk-aud-panic ${silent ? "is-on" : ""}" aria-pressed="${silent}" ${commandAttrs(
        { kind: "panic_mute", muted: !silent }, silent ? "Áudio restaurado" : "Tudo em silêncio", escape)}>${silent ? "Restaurar som" : "Silenciar tudo"}</button>
        ${message("Vale para todas as saídas e microfones")}`);
    }
    case "audio-mixer":
    case "app-volume": {
      const shown = chosenSessions(widget, sessions);
      const wanted = option(widget, "application");
      if (!shown.length) return card("", BLUE, message(wanted ? `${wanted} está sem som agora.` : "Nenhum aplicativo reproduzindo som."));
      const rows = shown.map((item): SliderRow => ({
        name: item.appName, value: item.volumePercent, muted: item.muted,
        set: { kind: "app_volume", sessionKey: item.sessionKey, percent: 0 },
        mute: { kind: "app_mute", sessionKey: item.sessionKey, muted: !item.muted },
      }));
      return card(widget.type === "audio-mixer" && !wanted ? `${rows.length} com som` : "", BLUE,
        sliders(rows, upright, ns, escape) + (widget.type === "app-volume" ? track(shown[0].peakPercent, "#40d67e") : ""));
    }
    case "audio-outputs":
    case "audio-inputs": {
      const list = widget.type === "audio-outputs" ? outputs : inputs;
      if (!list.length) return card("", MINT, message(widget.type === "audio-outputs" ? "Nenhuma saída de som conectada." : "Nenhum microfone conectado."));
      const role = ["console", "communications"].includes(option(widget, "role")) ? option(widget, "role") : "all";
      const rows = list.map((item): SliderRow => ({
        ...endpointRow(item, endpointLabel(widget.options, item.name)),
        pick: {
          command: { kind: "set_default_device", deviceId: item.id, role },
          active: role === "communications" ? Boolean(item.isDefaultCommunications) : item.isDefault,
        },
      }));
      return card(role === "communications" ? "Para chamadas" : "", MINT, sliders(rows, layout === "horizontal", ns, escape));
    }
    case "audio-meter": {
      const picked = chosenEndpoint(widget.options, outputs);
      if (picked === null) return card("", "#40d67e", missing());
      const shown = picked ? [picked] : outputs;
      const fallback = [{ name: audio.defaultOutputName || "Saída padrão", leftPeakPercent: audio.leftPeakPercent, rightPeakPercent: audio.rightPeakPercent }];
      // Hosts anteriores não enviam o pico por dispositivo; nesse caso vale a saída padrão.
      const rows = shown.some((item) => item.leftPeakPercent !== undefined) ? shown : picked ? [] : fallback;
      if (!rows.length) return card("", "#40d67e", message(`${picked?.name ?? "O dispositivo"} não informa o nível.`));
      return card("Esquerdo · direito", "#40d67e", `<div class="tk-aud-list">${rows.map((item) => `<div>
        <div class="tk-tele-head"><span>${escape(item.name)}</span><strong>${percent(item.leftPeakPercent)} · ${percent(item.rightPeakPercent)}</strong></div>
        ${track(item.leftPeakPercent, "#40d67e")}${track(item.rightPeakPercent, "#40d67e")}</div>`).join("")}</div>`);
    }
    case "spectrum":
      return card("", "#40d67e", peakBars(widget, audio.peakHistory ?? []));
    case "audio-balance": {
      const picked = chosenEndpoint(widget.options, outputs);
      if (picked === null) return card("", MINT, missing());
      if (picked && (picked.leftBalancePercent === undefined || picked.rightBalancePercent === undefined)) {
        return card("", MINT, message(`${picked.name} não informa o balanço.`));
      }
      // Sem dispositivo escolhido, vale a saída padrão.
      const left = percent(picked ? picked.leftBalancePercent : audio.leftBalancePercent ?? 100);
      const right = percent(picked ? picked.rightBalancePercent : audio.rightBalancePercent ?? 100);
      const command = (l: number, r: number): GadgetsAudioControlCommand =>
        ({ kind: "channel_balance", leftPercent: l, rightPercent: r, ...(picked ? { deviceId: picked.id } : {}) });
      const even = Math.max(left, right);
      const row = (label: string, value: number, field: string): string => `<div class="tk-aud-row"><span class="tk-aud-name">${label}</span>
        <input type="range" class="${ns}-vol-range" min="0" max="100" value="${value}" aria-label="Canal ${label.toLowerCase()}" ${commandAttrs(command(left, right), `Canal ${label.toLowerCase()}`, escape, field)} />
        <span class="tk-aud-mute">${value}%</span></div>`;
      return card(picked?.name ?? audio.defaultOutputName ?? "", MINT, `<div class="tk-aud-list" data-pw-audio-pair>
        ${row("Esquerdo", left, "leftPercent")}${row("Direito", right, "rightPercent")}</div>
        <button type="button" class="${button}" ${left === right ? "disabled" : ""} ${commandAttrs(command(even, even), "Canais iguais", escape)}>Igualar canais</button>`);
    }
    case "push-to-talk": {
      const device = chosenEndpoint(widget.options, inputs);
      if (device === null) return card("", BLUE, missing());
      const available = Boolean(device) || Boolean(audio.micAvailable);
      const active = Boolean(audio.pushToTalkActive);
      const muted = device ? device.muted : audio.micMuted;
      return card(active ? "Falando" : !available ? "Sem microfone" : muted ? "Microfone mudo" : "Microfone aberto", active ? RED : BLUE,
        `<button type="button" class="${ns}-ptt-btn ${active ? "is-live" : ""}" data-pw-ptt="${escape(device?.id ?? "")}" ${available ? "" : "disabled"}>${active ? "Falando. Solte para encerrar" : "Segure para falar"}</button>
        ${track(device ? device.peakPercent : audio.micPeakPercent, RED)}`);
    }
    case "audio-profiles":
      return card("", BLUE, `<div class="${ns}-deck-grid">${deckItems(widget.type, widget.options).map(({ name, id }) =>
        `<button type="button" class="${button}" aria-pressed="${audio.activeProfileId === id}" ${commandAttrs({ kind: "apply_audio_profile", profileId: id }, `Perfil ${name}`, escape)}>${escape(name)}</button>`).join("")}</div>`);
    case "audio-ducking": {
      const enabled = Boolean(audio.duckingEnabled);
      const level = duckingLevel(widget.options, audio);
      return card(enabled ? (audio.duckingActive ? "Reduzindo agora" : "Ligado") : "Desligado", AMBER, `<div class="tk-aud-list"><div class="tk-aud-row">
        <span class="tk-aud-name">Volume na fala</span>
        <input type="range" class="${ns}-vol-range" min="10" max="90" value="${level}" ${enabled ? "" : "disabled"} aria-label="Volume dos aplicativos durante a fala" ${commandAttrs({ kind: "set_ducking", enabled, levelPercent: level }, "Volume na fala", escape, "levelPercent")} />
        <span class="tk-aud-mute">${level}%</span></div></div>
        <button type="button" class="${button}" aria-pressed="${enabled}" ${commandAttrs({ kind: "set_ducking", enabled: !enabled, levelPercent: level }, enabled ? "Ducking desligado" : "Ducking ligado", escape)}>${enabled ? "Desligar" : "Ligar"}</button>`);
    }
    default: {
      const chip = ns === "tm" ? "tm-chip" : "gh-cat-chip";
      const mode = audio.appRoutingMode || "normal";
      const apps = sessions.filter((item) => item.sessionKey !== "sys");
      const focus = (item: GadgetsAudioSession, value: string, label: string): string => {
        const on = mode === value && audio.appRoutingTargetKey === item.sessionKey;
        // Tocar de novo no modo ligado devolve os volumes anteriores.
        return `<button type="button" class="${chip}" aria-pressed="${on}" ${commandAttrs({ kind: "set_app_routing", mode: on ? "normal" : value, sessionKey: on ? null : item.sessionKey }, on ? "Volumes restaurados" : `${label}: ${item.appName}`, escape)}>${label}</button>`;
      };
      return card(mode === "normal" ? "Todos iguais" : mode === "solo" ? "Só um aplicativo" : "Outros mais baixos", MINT,
        apps.length || mode !== "normal" ? `<div class="tk-aud-list">${apps.map((item) => `<div class="${ns}-task-row"><span class="tk-aud-name">${escape(item.appName)}</span>
          <span class="tk-tele-sorts">${focus(item, "solo", "Solo")}${focus(item, "duck_others", "Foco")}</span></div>`).join("")}</div>
          ${mode === "normal" ? "" : `<button type="button" class="${button}" ${commandAttrs({ kind: "set_app_routing", mode: "normal", sessionKey: null }, "Volumes restaurados", escape)}>Restaurar volumes</button>`}`
          : message("Nenhum aplicativo reproduzindo som."));
    }
  }
}
