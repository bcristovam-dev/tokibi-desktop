/**
 * Editor das listas dos cartões Perfis de áudio, Cenas de brilho e Mesa de efeitos sonoros.
 * A pessoa monta cada item em campos prontos; o texto salvo no cartão é gerado aqui.
 */
import type { GadgetsHubSnapshot, GadgetsWidgetPlacement } from "../state/gadgets-hub.js";
import type { GadgetsCatalogOptionSpec } from "../state/gadgets-hub-catalog.js";
import {
  audioProfileId, DECK_LISTS, DECK_NAME_LENGTH, deckItems, deckListErrorText, deckListText, deckName, parseAudioProfile, sharedBrightness, SOUND_CUES,
  type AudioPart, type AudioProfile, type DeckItem,
} from "../state/panel-deck-lists.js";
import { audioErrorText } from "../state/panel-audio.js";
import { controlErrorText } from "../state/panel-control.js";
import { executeGadgetsDeckCommand, getGadgetsHubState, pickGadgetsSounds, setGadgetsAudioControl, testGadgetsSound } from "../services/gadgets-hub.js";
import { escapeHubHtml } from "./gadgets-hub-live-preview.js";

/** Maior texto que o Core guarda em uma opção, com folga. */
const MAX_TEXT = 2_000;

/** Tempo para confirmar, no segundo clique, a volta aos itens prontos. */
const CONFIRM_FOR = 4_000;

/** O que o PC informa no momento, para criar um item igual ao que está em uso. */
interface DeckNow {
  outputs: string[];
  inputs: string[];
  volume: number;
  muted: boolean;
  micVolume: number;
  micMuted: boolean;
  /** Brilho das telas, ou o da primeira quando elas diferem. */
  brightness: number;
}

/** Textos de cada lista: nome padrão de um item, botão de teste e botão de criar. */
const TEXTS: Readonly<Record<string, { item: string; test: string; add: string }>> = {
  "audio-profiles": { item: "Perfil", test: "Aplicar", add: "+ Perfil com o som de agora" },
  "display-profiles": { item: "Cena", test: "Aplicar", add: "+ Cena com o brilho de agora" },
  soundboard: { item: "Som", test: "Ouvir", add: "+ Escolher arquivos de som" },
};

const MODES: Readonly<Record<"output" | "mic", ReadonlyArray<readonly [AudioPart["mode"], string]>>> = {
  output: [["on", "Ligada"], ["mute", "Muda"], ["keep", "Não mudar"]],
  mic: [["on", "Ligado"], ["mute", "Mudo"], ["keep", "Não mudar"]],
};

/** Lê do snapshot o que os botões de criar usam. @param snapshot Estado do Hub. */
function deckNow({ system }: GadgetsHubSnapshot): DeckNow {
  const { audio, displays } = system;
  const names = (list: ReadonlyArray<{ name: string }>): string[] => [...new Set(list.map((item) => item.name))];
  return {
    outputs: names(audio.outputs), inputs: names(audio.inputs), volume: audio.masterVolumePercent, muted: audio.masterMuted,
    micVolume: audio.micVolumePercent, micMuted: audio.micMuted,
    brightness: sharedBrightness(displays) ?? displays.find((item) => item.supportsControl)?.brightnessPercent ?? 60,
  };
}

/** Controles de um lado do perfil. @param side Saída ou microfone. @param part Ajuste atual. @param devices Dispositivos ligados. */
function partHtml(side: "output" | "mic", part: AudioPart, devices: readonly string[]): string {
  const title = side === "output" ? "Saída" : "Microfone";
  // Um dispositivo desligado continua escolhido, para o perfil não mudar sozinho.
  const known = part.device && !devices.includes(part.device) ? [part.device, ...devices] : devices;
  return `<div class="gh-deck-part" data-gh-deck-part="${side}">
    <span class="gh-deck-part-name">${title}</span>
    <select class="gh-input" data-gh-deck-mode aria-label="${title}: situação">${MODES[side].map(([value, label]) =>
      `<option value="${value}" ${value === part.mode ? "selected" : ""}>${label}</option>`).join("")}</select>
    ${sliderHtml(part.percent, `${title}: volume`, part.mode === "keep")}
    <select class="gh-input" data-gh-deck-device aria-label="${title}: dispositivo"><option value="">Não trocar de dispositivo</option>${known.map((name) =>
      `<option value="${escapeHubHtml(name)}" ${name === part.device ? "selected" : ""}>${escapeHubHtml(devices.includes(name) ? name : `${name} (desligado)`)}</option>`).join("")}</select>
  </div>`;
}

/** Controle deslizante com o valor ao lado. @param value Percentual. @param label Nome acessível. @param off Desabilitado. */
const sliderHtml = (value: number, label: string, off = false): string => `<span class="gh-deck-slider">
  <input type="range" min="0" max="100" step="1" value="${value}" style="--range-fill:${value}%;" data-gh-deck-level aria-label="${label}" ${off ? "disabled" : ""} /><output>${off ? "—" : `${value}%`}</output></span>`;

/** Linhas da lista. @param type Tipo do cartão. @param items Itens atuais. @param now Leituras do PC. */
function rowsHtml(type: string, items: readonly DeckItem[], now: DeckNow): string {
  const { item: noun, test } = TEXTS[type];
  return items.map(({ name, id }, index) => {
    const shown = escapeHubHtml(name || `${noun} ${index + 1}`);
    const cue = SOUND_CUES.find(([known]) => known === id)?.[1];
    const profile = type === "audio-profiles" ? parseAudioProfile(id) : null;
    const body = profile ? partHtml("output", profile.output, now.outputs) + partHtml("mic", profile.mic, now.inputs)
      : type === "display-profiles" ? sliderHtml(Number(id), `Brilho de ${shown}`) : "";
    return `<div class="gh-deck-row" data-gh-deck-row="${index}" role="group" aria-label="${shown}">
      <div class="gh-deck-row-head">
        <input type="text" class="gh-input" data-gh-deck-name maxlength="${DECK_NAME_LENGTH}" value="${escapeHubHtml(name)}" placeholder="Nome" aria-label="Nome" />
        ${type === "soundboard" ? `<span class="gh-deck-kind">${cue ? `Efeito ${escapeHubHtml(cue)}` : "Arquivo"}</span>` : ""}
        <button type="button" class="gh-btn is-sm" data-gh-deck-test aria-label="${test} ${shown}">${test}</button>
        <button type="button" class="gh-btn is-sm" data-gh-deck-move="-1" aria-label="Subir ${shown}" ${index === 0 ? "disabled" : ""}>↑</button>
        <button type="button" class="gh-btn is-sm" data-gh-deck-move="1" aria-label="Descer ${shown}" ${index === items.length - 1 ? "disabled" : ""}>↓</button>
        <button type="button" class="gh-btn is-sm is-red" data-gh-deck-drop aria-label="Tirar ${shown}" ${items.length < 2 ? "disabled" : ""}>✕</button>
      </div>${body}</div>`;
  }).join("");
}

/** Botões embaixo da lista. @param type Tipo do cartão. @param items Itens atuais. */
function actionsHtml(type: string, items: readonly DeckItem[]): string {
  const full = items.length >= DECK_LISTS[type].max;
  return `<button type="button" class="gh-btn is-sm is-mint" data-gh-deck-add ${full ? "disabled" : ""}>${TEXTS[type].add}</button>
    ${type === "soundboard" ? `<select class="gh-input gh-select-compact" data-gh-deck-cue aria-label="Pôr um efeito pronto" ${full ? "disabled" : ""}>
      <option value="">+ Efeito pronto…</option>${SOUND_CUES.map(([id, name]) => `<option value="${id}">${name}</option>`).join("")}</select>` : ""}
    <button type="button" class="gh-btn is-sm" data-gh-deck-reset ${deckListText(type, items) ? "" : "disabled"}>Voltar aos prontos</button>
    ${full ? `<small class="gh-wopt-hint">A lista está cheia. Tire um item para pôr outro.</small>` : ""}`;
}

/**
 * Monta o editor da lista.
 * @param widget Cartão em edição (entrada).
 * @param opt Opção do catálogo que guarda a lista (entrada).
 * @param snapshot Estado do Hub, com os dispositivos e os níveis de agora (entrada).
 */
export function renderDeckListEditor(widget: Pick<GadgetsWidgetPlacement, "type" | "options">, opt: GadgetsCatalogOptionSpec, snapshot: GadgetsHubSnapshot): string {
  if (!TEXTS[widget.type]) return "";
  const items = deckItems(widget.type, widget.options);
  const now = deckNow(snapshot);
  return `<div class="gh-wopt-field is-wide" data-gh-wopt-deck="${escapeHubHtml(opt.key)}" data-gh-deck-now="${escapeHubHtml(JSON.stringify(now))}">
    <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
    <div class="gh-deck-rows" data-gh-deck-rows>${rowsHtml(widget.type, items, now)}</div>
    <div class="gh-controls-row" data-gh-deck-actions>${actionsHtml(widget.type, items)}</div>
    <small class="gh-wopt-hint" data-gh-deck-say role="status"></small>
    ${opt.hint ? `<small class="gh-wopt-hint">${escapeHubHtml(opt.hint)}</small>` : ""}
  </div>`;
}

/**
 * Liga os controles do editor. Cada mudança grava a lista inteira na opção do cartão.
 * @param box Elemento criado por `renderDeckListEditor` (entrada).
 * @param type Tipo do cartão (entrada).
 * @param options Lê as opções atuais do cartão (entrada).
 * @param save Grava o texto da lista na opção e avisa a página (entrada).
 */
export function bindDeckListEditor(box: HTMLElement, type: string, options: () => Record<string, string> | undefined, save: (text: string) => void): void {
  if (!TEXTS[type]) return;
  const { item: noun } = TEXTS[type];
  const rows = box.querySelector<HTMLElement>("[data-gh-deck-rows]")!;
  const actions = box.querySelector<HTMLElement>("[data-gh-deck-actions]")!;
  const say = box.querySelector<HTMLElement>("[data-gh-deck-say]")!;
  let now = JSON.parse(box.dataset.ghDeckNow ?? "{}") as DeckNow;
  let items: DeckItem[] = deckItems(type, options()).map((item) => ({ ...item }));

  /** Texto a guardar. Um nome apagado recebe outro, para o item não sumir enquanto a pessoa digita. */
  const text = (list: readonly DeckItem[]): string => deckListText(type, list.map(({ name, id }, index) => ({ id, name: name.trim() || `${noun} ${index + 1}` })));

  /** Desenha a lista de novo e devolve o foco ao controle pedido. @param focus Seletor dentro da lista. */
  const draw = (focus = ""): void => {
    rows.innerHTML = rowsHtml(type, items, now);
    actions.innerHTML = actionsHtml(type, items);
    if (focus) rows.querySelector<HTMLElement>(focus)?.focus();
  };

  /**
   * Troca a lista inteira, se ela couber na opção do cartão.
   * @param next Lista nova.
   * @param focus Controle que recebe o foco.
   */
  const replace = (next: DeckItem[], focus = ""): boolean => {
    const value = text(next);
    if (next.length > DECK_LISTS[type].max || value.length > MAX_TEXT) {
      say.textContent = "A lista está cheia. Tire um item para pôr outro.";
      return false;
    }
    items = next;
    say.textContent = "";
    save(value);
    draw(focus);
    return true;
  };

  /** Posição da linha que contém o elemento. @param target Alvo do evento. */
  const rowOf = (target: EventTarget | null): number =>
    Number((target instanceof Element ? target.closest<HTMLElement>("[data-gh-deck-row]") : null)?.dataset.ghDeckRow ?? -1);

  /** Lê os campos de uma linha e grava. @param index Posição. */
  const readRow = (index: number): void => {
    const row = rows.querySelector<HTMLElement>(`[data-gh-deck-row="${index}"]`);
    const item = items[index];
    if (!row || !item) return;
    item.name = deckName(row.querySelector<HTMLInputElement>("[data-gh-deck-name]")?.value ?? item.name);
    if (type === "display-profiles") item.id = row.querySelector<HTMLInputElement>("[data-gh-deck-level]")?.value ?? item.id;
    if (type === "audio-profiles") {
      const part = (side: "output" | "mic"): AudioPart => {
        const box = row.querySelector<HTMLElement>(`[data-gh-deck-part="${side}"]`)!;
        return {
          mode: box.querySelector<HTMLSelectElement>("[data-gh-deck-mode]")!.value as AudioPart["mode"],
          percent: Number(box.querySelector<HTMLInputElement>("[data-gh-deck-level]")!.value),
          device: box.querySelector<HTMLSelectElement>("[data-gh-deck-device]")!.value,
        };
      };
      item.id = audioProfileId({ output: part("output"), mic: part("mic") });
    }
    save(text(items));
  };

  /** Põe itens novos no fim da lista, sem passar do limite. @param added Itens. */
  const append = (added: readonly DeckItem[]): void => {
    const room = Math.max(0, DECK_LISTS[type].max - items.length);
    if (replace([...items, ...added.slice(0, room)], `[data-gh-deck-row="${items.length}"] [data-gh-deck-name]`) && added.length > room) {
      say.textContent = "Alguns sons ficaram de fora: a lista está cheia.";
    }
  };

  /** Experimenta um item no PC. @param item Item. */
  const test = async (item: DeckItem): Promise<void> => {
    say.textContent = "";
    try {
      if (type === "audio-profiles") await setGadgetsAudioControl({ kind: "apply_audio_profile", profileId: item.id });
      else if (type === "display-profiles") await executeGadgetsDeckCommand({ kind: "display_scene", sceneId: item.id });
      else await testGadgetsSound(item.id);
    } catch (error) {
      const code = String(error);
      say.textContent = type === "audio-profiles" ? audioErrorText(code) : controlErrorText(code) ?? "Não foi possível testar agora.";
    }
  };

  /** Cria um item igual ao que está em uso no PC. @param button Botão clicado. */
  const create = async (button: HTMLButtonElement): Promise<void> => {
    button.disabled = true;
    // O volume pode ter mudado desde que o editor foi aberto. Sem resposta, valem as leituras daquele momento.
    now = await getGadgetsHubState().then(deckNow, () => now);
    const profile: AudioProfile = {
      output: { mode: now.muted ? "mute" : "on", percent: now.volume, device: "" },
      mic: { mode: now.micMuted ? "mute" : "on", percent: now.micVolume, device: "" },
    };
    append([{ name: `${noun} ${items.length + 1}`, id: type === "display-profiles" ? String(now.brightness) : audioProfileId(profile) }]);
    box.dispatchEvent(new Event("change", { bubbles: true }));
  };

  /** Abre a janela de arquivos do Windows e põe os sons escolhidos na lista. @param button Botão clicado. */
  const pick = async (button: HTMLButtonElement): Promise<void> => {
    // Marca a edição antes de abrir a janela, para uma atualização do Hub não trocar o cartão no meio da escolha.
    save(text(items));
    button.disabled = true;
    say.textContent = "";
    try {
      const lines = await pickGadgetsSounds();
      if (!lines.length) return;
      append(lines.map((line) => {
        const cut = line.lastIndexOf("|");
        return { name: deckName(line.slice(0, cut)).trim(), id: line.slice(cut + 1).trim() };
      }));
      // A placa só monta o editor de novo quando algo muda nele.
      box.dispatchEvent(new Event("change", { bubbles: true }));
    } catch (error) {
      say.textContent = deckListErrorText(String(error)) ?? "Não foi possível abrir a janela de arquivos. Tente de novo.";
    } finally {
      button.disabled = false;
    }
  };

  box.addEventListener("input", (event) => {
    const index = rowOf(event.target);
    if (index < 0 || !(event.target instanceof HTMLInputElement)) return;
    if (event.target.type === "range") {
      event.target.style.setProperty("--range-fill", `${event.target.value}%`);
      if (event.target.nextElementSibling) event.target.nextElementSibling.textContent = `${event.target.value}%`;
    }
    readRow(index);
  });
  box.addEventListener("change", (event) => {
    const { target } = event;
    if (target instanceof HTMLSelectElement && target.matches("[data-gh-deck-cue]")) {
      const cue = SOUND_CUES.find(([id]) => id === target.value);
      if (cue) append([{ name: cue[1], id: cue[0] }]);
      return;
    }
    const index = rowOf(target);
    if (index < 0) return;
    readRow(index);
    // A situação liga e desliga o volume; os demais campos não precisam de uma lista nova.
    if (target instanceof HTMLSelectElement && target.matches("[data-gh-deck-mode]")) {
      const side = target.closest<HTMLElement>("[data-gh-deck-part]")?.dataset.ghDeckPart ?? "";
      draw(`[data-gh-deck-row="${index}"] [data-gh-deck-part="${side}"] [data-gh-deck-mode]`);
    }
  });
  box.addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("button") : null;
    if (!button) return;
    const index = rowOf(button);
    if (button.hasAttribute("data-gh-deck-test")) {
      // Testar não muda a lista. Sem isto, a placa montaria o editor de novo e apagaria o aviso.
      event.stopPropagation();
      if (items[index]) void test(items[index]);
    } else if (button.hasAttribute("data-gh-deck-drop")) {
      replace(items.filter((_, at) => at !== index), `[data-gh-deck-row="${Math.min(index, items.length - 2)}"] [data-gh-deck-name]`);
    } else if (button.dataset.ghDeckMove) {
      const target = index + Number(button.dataset.ghDeckMove);
      const next = [...items];
      const [moved] = next.splice(index, 1);
      if (!moved || target < 0 || target > next.length) return;
      next.splice(target, 0, moved);
      replace(next, `[data-gh-deck-row="${target}"] [data-gh-deck-move="${button.dataset.ghDeckMove}"]:enabled`);
    } else if (button.hasAttribute("data-gh-deck-reset")) {
      if (!button.dataset.sure) {
        event.stopPropagation();
        button.dataset.sure = "1";
        button.textContent = "Apagar a sua lista?";
        window.setTimeout(() => {
          delete button.dataset.sure;
          button.textContent = "Voltar aos prontos";
        }, CONFIRM_FOR);
        return;
      }
      replace(DECK_LISTS[type].ready.map((item) => ({ ...item })));
    } else if (button.hasAttribute("data-gh-deck-add")) {
      // O editor só é montado de novo depois que o item entra na lista.
      event.stopPropagation();
      void (type === "soundboard" ? pick : create)(button);
    }
  });
}
