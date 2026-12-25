import type { GadgetsCardImage, GadgetsDeckCommand, GadgetsDeviceState, GadgetsHaEntity } from "./gadgets-hub.js";
import { cardImage, cardImageUrl, imageNote } from "./panel-images.js";
import { tapPending } from "./panel-status.js";

/** Cartão salvo ou camada do Smart Stack. */
interface DeviceWidget {
  id: string;
  type: string;
  w: number;
  options?: Record<string, string>;
}

/** Computador que este celular já usou. O endereço completo e a chave não saem do celular. */
export interface KnownPc {
  id: string;
  name: string;
  address: string;
  current: boolean;
}

const HEADS: Readonly<Record<string, readonly [string, string]>> = {
  ha: ["Casa", "#f4a83e"], camera: ["Câmera", "#e2bd83"], "midi-pad": ["Pad MIDI", "#b280ff"], "osc-pad": ["Pad OSC", "#58a6ff"],
  "external-mixer": ["Mixer externo", "#e2bd83"], pcswitch: ["Computadores", "#58a6ff"],
};
const LEVELS = new Set(["light", "fan", "media_player"]);
const ONE_WAY = new Set(["scene", "script", "automation", "button", "input_button"]);
const SWITCHES = new Set(["light", "switch", "fan", "input_boolean", "humidifier", "siren", "media_player", "climate", "group", "cover", "lock", "vacuum"]);
const GUARDED = new Set(["lock", "cover"]);

const domain = (id: string): string => id.split(".")[0] ?? "";
const controlOn = (options: Record<string, string> | undefined): boolean => options?.control === "true";

/** Itens de uma opção de lista: JSON do editor ou uma linha por item, como em `lines` no Core. */
export function optionLines(raw: string | undefined): string[] {
  const text = raw?.trim() ?? "";
  let list: unknown[] = text.split("\n");
  if (text.startsWith("[")) {
    try {
      const parsed: unknown = JSON.parse(text);
      list = Array.isArray(parsed) ? parsed : [];
    } catch {
      list = [];
    }
  }
  return list.map((item) => String(item).trim()).filter(Boolean);
}

/** Nomes salvos separados por vírgula ou, quando um nome tem vírgula, em uma lista JSON. Segue `names` no Core. */
export function nameList(raw: string | undefined): string[] {
  const text = raw?.trim() ?? "";
  return (text.startsWith("[") ? optionLines(text) : text.split(",")).map((name) => name.trim()).filter(Boolean);
}

/** Grava nomes do modo mais simples que não os corta. @param names Nomes. */
export function nameText(names: readonly string[]): string {
  return names.some((name) => name.includes(",") || name.startsWith("[")) ? JSON.stringify(names) : names.join(", ");
}

/** Entidades marcadas na opção `items`, como `[código, nome]`. */
export function chosenEntities(options: Record<string, string> | undefined): Array<[string, string]> {
  const out = new Map<string, string>();
  for (const item of optionLines(options?.items)) {
    const [id, name] = item.split("|").map((part) => part.trim());
    if (/^[a-z0-9_]+\.[a-z0-9_]+$/.test(id) && !out.has(id)) out.set(id, name || id);
  }
  return [...out].slice(0, 24);
}

/** Situação de uma entidade em português, igual a `ha_text` no Core. */
export function entityText(item: GadgetsHaEntity): string {
  const kind = domain(item.id);
  const names: Readonly<Record<string, string>> = {
    "": "Indisponível", unavailable: "Indisponível", unknown: "Sem dados", locked: "Trancada", unlocked: "Destrancada", on: "Ligado", off: "Desligado",
    open: "Aberto", closed: "Fechado", opening: "Abrindo", closing: "Fechando", home: "Em casa", not_home: "Fora", playing: "Tocando", paused: "Pausado",
    idle: "Parado", heat: "Aquecendo", cool: "Resfriando", docked: "Na base", cleaning: "Limpando",
  };
  if (item.on && item.percent != null) return `${item.percent}%`;
  if (["scene", "script", "button", "input_button"].includes(kind) && !["", "unavailable", "unknown"].includes(item.state)) return "Tocar";
  const text = Object.hasOwn(names, item.state) ? names[item.state] : item.state;
  return item.unit ? `${text} ${item.unit}` : text;
}

/** Mensagem de um pad MIDI. `value` é a força da nota ou o valor do controle. */
export interface MidiPad {
  name: string;
  kind: "note" | "cc" | "program";
  number: number;
  value: number;
  channel: number;
}

/** Lê um pad como `Bumbo | nota 36 110 | canal 10`, ou `null` quando a linha não pode ser entendida. Segue `midi_pad` no Core. */
export function midiPad(line: string): MidiPad | null {
  const [name, ...rest] = line.split("|");
  const words = rest.join(" ").toLowerCase().split(/\s+/).filter(Boolean);
  const pad = { name: name.trim(), number: 0, value: 0, channel: 1 };
  let kind: MidiPad["kind"] | undefined;
  for (let at = 0; at < words.length; at += 1) {
    const word = words[at];
    /** Lê o próximo número. Sem número, vale `fallback`; fora da faixa, `null`. */
    const number = (fallback: number | null, max: number, min = 0): number | null => {
      if (!/^\d+$/.test(words[at + 1] ?? "")) return fallback;
      at += 1;
      const value = Number(words[at]);
      return value >= min && value <= max ? value : null;
    };
    if (word === "nota" || word === "note" || word === "cc") {
      const first = number(null, 127);
      const second = first === null ? null : number(word === "cc" ? 127 : 110, 127);
      if (first === null || second === null) return null;
      [kind, pad.number, pad.value] = [word === "cc" ? "cc" : "note", first, second];
    } else if (word === "programa" || word === "program") {
      const first = number(null, 127);
      if (first === null) return null;
      [kind, pad.number] = ["program", first];
    } else if (word === "canal" || word === "channel") {
      const channel = number(null, 16, 1);
      if (channel === null) return null;
      pad.channel = channel;
    } else return null;
  }
  return pad.name && kind ? { ...pad, kind } : null;
}

/** Nome de um pad MIDI, ou `null` quando ele não vale para o cartão. O mixer externo só usa controles. */
export function midiPadName(line: string, onlyControl = false): string | null {
  const pad = midiPad(line);
  return pad && (!onlyControl || pad.kind === "cc") ? pad.name : null;
}

/** Nome de um pad OSC, ou `null` quando o endereço não vale. Segue `osc_pad` no Core. */
export function oscPadName(line: string): string | null {
  const [name, path] = line.split("|").map((part) => part.trim());
  return name && /^\/[!-~]{1,199}$/.test(path ?? "") && !/[#*,?[\]{}]/.test(path) ? name : null;
}

/** Pads ou controles válidos do cartão, com a posição de cada um na lista salva. */
export function padNames(widget: Pick<DeviceWidget, "type" | "options">): Array<{ at: number; name: string }> {
  const osc = widget.type === "osc-pad" || (widget.type === "external-mixer" && widget.options?.mode === "osc");
  return optionLines(widget.options?.pads).slice(0, 32).flatMap((line, at) => {
    const name = osc ? oscPadName(line) : midiPadName(line, widget.type === "external-mixer");
    return name ? [{ at, name }] : [];
  });
}

/** O que falta para o cartão funcionar, em poucas palavras. Igual a `device_note` no Core. */
export function deviceNote(widget: Pick<DeviceWidget, "type" | "options">, devices: Partial<GadgetsDeviceState> | undefined): string {
  if (widget.type === "midi-pad" || widget.type === "osc-pad") return "Crie os pads nas opções";
  if (widget.type !== "ha") return "Use este cartão no celular";
  if (!chosenEntities(widget.options).length) return "Escolha as entidades";
  return ({ off: "Conecte no Painel", auth: "Token recusado", error: "Sem resposta da casa" } as Record<string, string>)[devices?.haStatus ?? ""] ?? "Carregando";
}

/** Teclas do cartão na placa, ou `null` quando ele só mostra leituras. */
export function deviceBoardKeys(widget: Pick<DeviceWidget, "type" | "options">, devices: Partial<GadgetsDeviceState> | undefined): Array<{ label: string; on: boolean }> | null {
  if (widget.type === "midi-pad" || widget.type === "osc-pad") return padNames(widget).map((pad) => ({ label: pad.name, on: false }));
  if (widget.type !== "ha" || !controlOn(widget.options) || devices?.haStatus !== "ready") return null;
  return chosenEntities(widget.options)
    .filter(([id]) => !GUARDED.has(domain(id)) && (SWITCHES.has(domain(id)) || ONE_WAY.has(domain(id))))
    .map(([id, label]) => ({ label, on: Boolean(devices.entities?.find((item) => item.id === id)?.on) }));
}

/** Explica em PT-BR a falha devolvida pelo host para a casa, câmeras, MIDI e OSC. */
export function deviceErrorText(code: string): string | null {
  if (code.includes("device_control_not_allowed")) return "Ligue a permissão deste cartão nas opções e salve.";
  if (code.includes("device_card_missing") || code.includes("device_action_unknown") || code.includes("device_item_missing")) return "Salve a página antes de usar este cartão.";
  if (code.includes("ha_connection_invalid")) return "Confira o endereço e o token. Fora da rede local, o endereço precisa ser https.";
  if (code.includes("ha_off")) return "Conecte o Home Assistant primeiro.";
  if (code.includes("ha_auth")) return "O Home Assistant recusou o token.";
  if (code.includes("ha_not_ready")) return "O Home Assistant ainda não respondeu.";
  if (code.includes("ha_unavailable")) return "Esse aparelho está indisponível no Home Assistant.";
  if (code.includes("ha_failed")) return "O Home Assistant não respondeu.";
  if (code.includes("camera_invalid")) return "Informe um nome e um endereço da rede local que comece com rtsp:// ou http://, ou um endereço https://.";
  if (code.includes("camera_list_full")) return "O limite é de 16 câmeras.";
  if (code.includes("camera_save_failed")) return "O Windows não guardou a câmera.";
  if (code.includes("midi_output_missing")) return "Escolha nas opções uma saída MIDI que esteja ligada.";
  if (code.includes("midi_output_busy")) return "A saída MIDI não aceitou a mensagem. Outro programa pode estar usando.";
  if (code.includes("osc_target_invalid")) return "Escreva o destino OSC como 192.168.0.10:9000.";
  if (code.includes("osc_failed")) return "O Windows não enviou a mensagem OSC.";
  return null;
}

/** Monta os cartões Home Assistant, Câmera, Pad MIDI, Pad OSC, Mixer externo e Computadores.
 * @param widget Cartão ou camada (entrada).
 * @param devices Estado informado pelo PC (entrada).
 * @param images Imagens informadas pelo PC, usadas pela câmera (entrada).
 * @param ns Prefixo das classes da interface (entrada).
 * @param escape Escapa texto para HTML e atributos (entrada).
 * @param pcs Computadores conhecidos por este celular, ou `null` fora do aplicativo Android (entrada).
 * @returns HTML do cartão, ou `null` quando o tipo não pertence a este módulo.
 */
export function renderPanelDevices(
  widget: DeviceWidget,
  devices: Partial<GadgetsDeviceState> | undefined,
  images: readonly GadgetsCardImage[] | undefined,
  ns: "tm" | "gh-lp",
  escape: (value: string) => string,
  pcs: readonly KnownPc[] | null = null,
): string | null {
  if (!Object.hasOwn(HEADS, widget.type)) return null;
  const { id, options, type } = widget;
  const [defaultTitle, color] = HEADS[type];
  const chip = ns === "tm" ? "tm-chip" : "gh-cat-chip";
  const key = ns === "tm" ? "tm-deck-btn" : "gh-lp-deck-btn";
  const message = (text: string): string => `<span class="${ns}-stat-sub">${escape(text)}</span>`;
  const card = (note: string, body: string): string => `<div class="tk-tele tk-aud">
    <div class="tk-tele-head"><span class="${ns}-stat-lbl" style="color:${color};">${escape(options?.title?.trim() || defaultTitle)}</span>
      ${note ? `<span class="tk-tele-note">${escape(note)}</span>` : ""}</div>${body}</div>`;
  const deck = (action: string, target: string, value = 0): string => {
    const command: GadgetsDeckCommand = { kind: "device", widgetId: id, action, target, value };
    return `data-pw-deck="${escape(JSON.stringify(command))}"`;
  };
  const slider = (name: string, action: string, target: string, value: number): string =>
    `<input type="range" class="${ns}-vol-range" min="0" max="100" value="${value}" aria-label="Nível de ${escape(name)}" ${deck(action, target, value)} />`;

  if (type === "camera") {
    const image = cardImage(widget, images);
    const url = cardImageUrl(image);
    if (!url) return card("", message(image?.status === "camera_tool" ? "Esta câmera precisa do ffmpeg. Instale-o no PC e deixe-o no PATH." : `${imageNote(widget, image)}.`));
    const caption = options?.caption?.trim() ?? "";
    // Sem resposta, a última imagem continua na tela, mas com o aviso de que não é a atual.
    const stale = image?.status === "error" ? "Sem resposta" : "";
    return `<figure class="tk-photo${options?.fit === "contain" ? " is-contain" : ""}"><img src="${escape(url)}" alt="${escape(caption || "Câmera")}" decoding="sync" draggable="false" />
      ${caption || stale ? `<figcaption>${escape([caption, stale].filter(Boolean).join(" · "))}</figcaption>` : ""}</figure>`;
  }

  if (type === "midi-pad" || type === "osc-pad") {
    const pads = padNames(widget);
    if (!pads.length) return card("", message("Crie os pads nas opções deste cartão, no Painel do PC."));
    const columns = Math.min(pads.length, widget.w >= 6 ? 4 : widget.w >= 3 ? 3 : 2);
    return card(type === "midi-pad" && !options?.output ? "Escolha a saída MIDI" : "", `<div class="tk-keys tk-pads" style="--tk-cols:${columns};--tk-pad:${color};">${pads.map((pad) =>
      `<button type="button" class="${key}" title="${escape(pad.name)}" ${deck("pad", String(pad.at))}>${escape(pad.name)}</button>`).join("")}</div>`);
  }

  if (type === "external-mixer") {
    const pads = padNames(widget);
    if (!pads.length) return card("", message("Crie os controles nas opções deste cartão, no Painel do PC."));
    return card("", `<div class="tk-aud-list${options?.vertical === "false" ? "" : " is-vertical"}">${pads.map((pad) => {
      // Sem um envio anterior, o Tokibi não sabe a posição real do outro programa.
      const value = devices?.faders?.[`${id}:${pad.at}`];
      return `<div class="tk-aud-row"><span class="tk-aud-name" title="${escape(pad.name)}">${escape(pad.name)}</span>${slider(pad.name, "fader", String(pad.at), value ?? 0)}
        <span class="tk-tele-note">${value == null ? "–" : `${value}%`}</span></div>`;
    }).join("")}</div>`);
  }

  if (type === "pcswitch") {
    if (!pcs) {
      return card("", `<div class="tk-aud-list"><div class="tk-status-row"><i style="background:#40d67e;border-color:#40d67e;"></i><span>${escape(devices?.pcName || "Este PC")}<small>${ns === "tm" ? "Em uso neste navegador" : "Este PC"}</small></span></div></div>
        ${message(ns === "tm" ? "Trocar de PC funciona no aplicativo Android. No navegador, abra o endereço do outro PC." : "A lista aparece no aplicativo Android, com os PCs que o celular já usou.")}`);
    }
    const rows = pcs.map((pc) => {
      const pending = `${id}:forget:${pc.id}`;
      const buttons = pc.current ? "" : `<button type="button" class="${chip}" data-pw-pc="${escape(pc.id)}" aria-label="Usar ${escape(pc.name)}">Usar</button>
        <button type="button" class="${chip}" data-pw-pc-forget="${escape(pc.id)}" data-pw-confirm="${escape(pending)}" aria-label="Esquecer ${escape(pc.name)}">${tapPending(pending) ? "Confirmar" : "Esquecer"}</button>`;
      return `<div class="tk-status-row"><i style="${pc.current ? "background:#40d67e;border-color:#40d67e;" : ""}"></i><span>${escape(pc.name)}<small>${escape(pc.current ? `Em uso · ${pc.address}` : pc.address)}</small></span><span class="tk-svc-acts">${buttons}</span></div>`;
    });
    return card("", `<div class="tk-aud-list">${rows.join("")}</div>${pcs.length < 2 ? message("Pareie este celular com outro PC para ele aparecer aqui.") : ""}`);
  }

  const chosen = chosenEntities(options);
  if (!chosen.length) return card("", message("Escolha as entidades nas opções deste cartão, no Painel do PC."));
  if (devices?.haStatus !== "ready") {
    const help: Readonly<Record<string, string>> = {
      off: "Conecte o Home Assistant nas opções deste cartão, no Painel do PC.", auth: "O Home Assistant recusou o token. Crie outro e conecte de novo.",
      error: "O Home Assistant não respondeu. A próxima tentativa é em instantes.", loading: "Lendo a casa.",
    };
    return card("", message(help[devices?.haStatus ?? ""] ?? "Salve a página para ler a casa."));
  }
  const control = controlOn(options);
  const rows = chosen.map(([entity, name]) => {
    const item = devices.entities?.find((entry) => entry.id === entity) ?? { id: entity, state: "", unit: "", on: false, percent: null };
    const kind = domain(entity);
    const text = entityText(item);
    const usable = control && !["", "unavailable"].includes(item.state);
    let action = "";
    if (usable && (SWITCHES.has(kind) || ONE_WAY.has(kind))) {
      const verbs: Readonly<Record<string, readonly [string, string]>> = { lock: ["Trancar", "Destrancar"], cover: ["Fechar", "Abrir"], vacuum: ["Recolher", "Limpar"] };
      const label = ONE_WAY.has(kind) ? "Ativar" : (verbs[kind] ?? ["Desligar", "Ligar"])[item.on ? 0 : 1];
      // O texto do botão faz parte do pedido: se o estado mudar, o primeiro toque deixa de valer.
      const pending = `${id}:${entity}:${label}`;
      const guard = GUARDED.has(kind) ? `data-pw-confirm="${escape(pending)}" data-pw-label="${escape(label)}"` : "";
      action = `<button type="button" class="${chip}" aria-label="${escape(`${label} ${name}`)}" ${guard} ${deck("ha_toggle", entity)}>${guard && tapPending(pending) ? "Confirmar" : label}</button>`;
    }
    const level = usable && item.on && item.percent != null && LEVELS.has(kind) ? slider(name, "ha_level", entity, item.percent) : "";
    return `<div class="tk-status-row tk-ha${level ? " has-level" : ""}"><i style="${item.on ? `background:${color};border-color:${color};` : ""}"></i><span>${escape(name)}<small>${escape(text)}</small></span><span class="tk-svc-acts">${action}</span>${level}</div>`;
  });
  return card(control ? "" : "Só leitura", `<div class="tk-aud-list tk-ha-list" style="--tk-cols:${widget.w >= 9 ? 3 : widget.w >= 5 ? 2 : 1};">${rows.join("")}</div>`);
}
