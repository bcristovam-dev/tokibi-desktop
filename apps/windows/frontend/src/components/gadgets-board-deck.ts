/**
 * Cartões da placa ESP32-S3 para os widgets do Control Deck e os de leitura que o celular já mostra.
 * Espelho de `crates/tokibi-core/src/esp32_board_deck.rs`: mudou lá, mude aqui (rótulos, cores e ordem das teclas
 * e das barras precisam ser idênticos, porque o PC resolve o toque pela posição).
 */
import type { GadgetsHubSnapshot, GadgetsObsState, GadgetsWidgetPlacement } from "../state/gadgets-hub.js";
import { commandScript, pcBoardKeys, pcNote, scriptStatus } from "../state/panel-pc.js";
import { callKeys, cardEvents, discordNote, eventCountdown, nextEvent } from "../state/panel-calls.js";
import { cardFriends, cardSteamEvents, friendText, steamEventText, steamNote } from "../state/panel-steam.js";
import { cardPlaylists, cardTracks, musicBoardKeys, musicNote, trackText } from "../state/panel-music.js";
import { chosenEntities, deviceBoardKeys, deviceNote, entityText } from "../state/panel-devices.js";
import { cardContainers, chosenWorkflows, toolBoardApps, toolNote, workflowStatus } from "../state/panel-tools.js";
import { cardServices, serviceStatus } from "../state/panel-input.js";
import { obsActivity, obsKeys, obsNote } from "../state/panel-obs.js";
import { cardImage, cardImageUrl, imageNote } from "../state/panel-images.js";
import { cardFeeds, cryptoQuotes, exchangeQuotes, percentChange, webArticles, webStatus } from "../state/panel-web.js";
import { chosenPush, dayPeriod, micState, onAirReason, spokenTime } from "../state/panel-data.js";
import { batteryRows, cardBattery, careAdvice, careBattery, careRange, pushedPhoneBattery } from "../state/panel-status.js";
import { cardNotices, cardPulls, openPullsText } from "../state/panel-choices.js";
import { chosenDisplays } from "../state/panel-control.js";
import { activeLyric, lyricOffset, panelMediaPlayer, sleepMinutes } from "../state/panel-media.js";
import { chosenEndpoint, chosenSessions, duckingLevel, endpointLabel } from "../state/panel-audio.js";
import { panelMetrics, savedProcessSort, sortProcesses } from "../state/panel-telemetry.js";
import { deckItems, sharedBrightness } from "../state/panel-deck-lists.js";
import { optionList, panelQuoteOptions, quoteIndex, quoteParts, type PanelWidgetView } from "../state/panel-widgets.js";
import { zoneOffset } from "../state/time-zones.js";
import type { BoardCard, BoardRow } from "./gadgets-board-screen.js";

const BLUE = "#58A6FF", MINT = "#2EE0B6", AMBER = "#F4A83E", VIOLET = "#B280FF", RED = "#E84A58", GREEN = "#40D67E";
const MAX_ROWS = 5;
const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

const clamp = (value: string, max: number): string => [...value].slice(0, max).join("");
const percentOf = (used: number, total: number): number =>
  total > 0 ? Math.max(0, Math.min(100, Math.floor((used * 100) / total))) : 0;

/** Tecla de um cartão de comandos. */
export interface DeckKey {
  label: string;
  on: boolean;
  color: string;
}

/** Linha de um cartão de barras: bit 0 = ícone silencia, bit 1 = silenciada, bit 2 = sem toque. */
export interface DeckLevel {
  label: string;
  percent: number;
  text: string;
  mutable: boolean;
  muted: boolean;
  locked: boolean;
}

/** Linhas de barra que cabem num cartão com `h` linhas da grade (mesma conta do firmware e do Rust). */
export function boardLevelCapacity(h: number): number {
  return h <= 1 ? 1 : h === 2 ? 3 : 5;
}

/** Colunas e teclas que cabem num cartão (igual a `esp32_key_layout`). */
function keyCapacity(w: number, h: number): number {
  if (h <= 1) return [1, 3, 4, 6][Math.max(1, Math.min(4, w)) - 1];
  return Math.min(Math.max(1, Math.min(4, w)) * h, 8);
}

const key = (label: string, on: boolean, color: string): DeckKey => ({ label: clamp(label, 14), on, color });

/**
 * Tarefas de uma Lista de tarefas da placa. A lista própria vem das opções, para a prévia acompanhar o que ainda não foi
 * salvo; as marcas e as tarefas de Rotinas vêm do que o PC guardou.
 */
export function boardTasks(block: GadgetsWidgetPlacement, snapshot: GadgetsHubSnapshot): NonNullable<PanelWidgetView["tasks"]> {
  const saved = Object.values(snapshot.panelWidgets ?? {}).map((page) => page[block.id]?.tasks).find((tasks) => tasks) ?? [];
  if (block.options?.source === "routines") return saved;
  const seen = new Map<string, number>();
  return optionList(block.options?.items).map((item) => item.trim()).filter(Boolean).slice(0, 64).map((title) => {
    const count = (seen.get(title) ?? 0) + 1;
    seen.set(title, count);
    const id = `${count}:${title}`;
    return { id, title, done: saved.some((task) => task.id === id && task.done) };
  });
}

/** Tarefas feitas e total, como `2/5`, ou vazio quando o cartão não é uma lista ou está sem itens. */
export function taskCount(block: GadgetsWidgetPlacement, snapshot: GadgetsHubSnapshot): string {
  const tasks = block.type === "checklist" ? boardTasks(block, snapshot) : [];
  return tasks.length ? `${tasks.filter((task) => task.done).length}/${tasks.length}` : "";
}

/** Teclas de uma Lista de tarefas: as pendentes têm preferência e a ordem da lista é mantida (igual a `task_keys` no Rust). */
function taskKeys(block: GadgetsWidgetPlacement, snapshot: GadgetsHubSnapshot): DeckKey[] | null {
  const capacity = keyCapacity(block.w, block.h);
  const tasks = boardTasks(block, snapshot);
  if (capacity < 2 || !tasks.length) return null;
  let free = capacity - tasks.filter((task) => !task.done).length;
  return tasks.filter((task) => !task.done || free-- > 0).slice(0, capacity)
    .map((task) => ({ label: clamp(task.title, 20), on: task.done, color: GREEN }));
}

/**
 * Teclas que aparecem no cartão: as que cabem no tamanho do bloco, com a tecla ligada sempre à vista
 * (mesma regra de `board_keys_for` no Rust). Devolve `null` quando o tipo não é desse grupo.
 */
export function boardDeckKeys(block: GadgetsWidgetPlacement, snapshot: GadgetsHubSnapshot): DeckKey[] | null {
  if (block.type === "checklist") return taskKeys(block, snapshot);
  const keys = allDeckKeys(block, snapshot);
  if (!keys) return null;
  const capacity = keyCapacity(block.w, block.h);
  if (keys.length <= capacity) return keys;
  const firstOn = Math.max(0, keys.findIndex((k) => k.on));
  const start = Math.max(0, firstOn + 1 - capacity);
  return keys.slice(start, start + capacity);
}

/** Todas as teclas de um widget de comandos, sem corte por tamanho. */
function allDeckKeys(block: GadgetsWidgetPlacement, snapshot: GadgetsHubSnapshot): DeckKey[] | null {
  const sys = snapshot.system;
  const audio = sys.audio;
  const sig = snapshot.liveSignals;
  const fixed = (list: ReadonlyArray<readonly [string, string]>, color: string): DeckKey[] =>
    list.map(([, label]) => key(label, false, color));
  switch (block.type) {
    case "power-plans": return sys.powerPlans.map((p) => key(p.name, p.active, AMBER));
    case "audio-profiles": {
      const current = audio.activeProfileId ?? "";
      return deckItems(block.type, block.options).map(({ name, id }) => key(name, id === current, BLUE));
    }
    case "display-profiles": {
      const current = sharedBrightness(sys.displays);
      return deckItems(block.type, block.options).map(({ name, id }) => key(`${clamp(name, 9)} ${Number(id)}%`, Number(id) === current, AMBER));
    }
    case "desktops":
      return fixed([["prev", "Anterior"], ["next", "Próxima"], ["new", "Nova área"], ["taskview", "Visão geral"]], BLUE);
    case "window-layouts":
      return fixed([
        ["left", "Esq. 50%"], ["right", "Dir. 50%"], ["max", "Maximizar"], ["center", "Centro"],
        ["top_left", "Sup. esq."], ["top_right", "Sup. dir."], ["bottom_left", "Inf. esq."], ["bottom_right", "Inf. dir."],
      ], MINT);
    case "presentation":
      return fixed([
        ["prev", "Slide ant."], ["next", "Próximo"], ["start", "Iniciar"], ["blank", "Tela escura"], ["end", "Sair"],
        ["current", "Slide atual"],
      ], AMBER);
    case "soundboard":
      return deckItems(block.type, block.options).map(({ name }) => key(name, false, VIOLET));
    case "app-console": {
      if (block.options?.control === "false") return [];
      const keys: Array<readonly [string, string]> = [
        ["palette", "Paleta"], ["save", "Salvar"], ["find", "Buscar"], ["term", "Terminal"], ["prev_tab", "Aba ant."], ["next_tab", "Próx. aba"],
      ];
      return fixed(block.options?.dial === "false" ? keys : [...keys, ["zoom_out", "Zoom -"], ["zoom_in", "Zoom +"]], BLUE);
    }
    case "media-modes": {
      const player = panelMediaPlayer(block.options, sig);
      return [
        ...(player?.canShuffle ? [key("Aleatório", player.shuffle, VIOLET)] : []),
        ...(player?.canRepeat ? [key(player.repeat === "track" ? "Repetir uma" : "Repetir", ["track", "list"].includes(player.repeat), VIOLET)] : []),
      ];
    }
    case "media-sleep": {
      const left = sig.musicSleepRemainingSec;
      return [
        ...(left != null ? [key(`Parar ${Math.ceil(left / 60)}m`, true, RED)] : []),
        ...sleepMinutes(block.options).map((minutes) => key(`${minutes} min`, false, VIOLET)),
      ];
    }
    case "media-sources":
      return [
        ...(sig.mediaSessions ?? []).map((item) => key(item.appName || item.provider, item.selected, VIOLET)),
        ...(sig.mediaSourcePinned ? [key("Automático", false, VIOLET)] : []),
      ];
    case "media-remote": {
      const player = panelMediaPlayer(block.options, sig);
      return player ? [
        key("Anterior", false, VIOLET), key(player.playing ? "Pausar" : "Tocar", player.playing, VIOLET), key("Próxima", false, VIOLET),
      ] : [];
    }
    case "task-runner":
    case "dev-servers": {
      const servers = block.type === "dev-servers";
      return (sys.devTasks ?? []).filter((t) => (t.kind === "server") === servers && t.id !== "tokibi_hub_http")
        .map((t) => key(t.label, t.active, servers ? GREEN : BLUE));
    }
    case "panic-mute": {
      const both = audio.masterMuted && (!audio.micAvailable || audio.micMuted);
      return [key(both ? "Restaurar som" : "Silenciar tudo", both, RED)];
    }
    case "push-to-talk": {
      const active = audio.pushToTalkActive === true;
      // Com o microfone escolhido ausente, a tecla só encerra uma fala em andamento.
      if (!active && chosenEndpoint(block.options, audio.inputs) === null) return [];
      return [key(active ? "Falando" : "Falar", active, RED)];
    }
    case "audio-outputs":
    case "audio-inputs":
      return (block.type === "audio-outputs" ? audio.outputs : audio.inputs).map((d) => key(
        endpointLabel(block.options, d.name),
        block.options?.role === "communications" ? d.isDefaultCommunications === true : d.isDefault, MINT,
      ));
    case "audio-routing": {
      const mode = audio.appRoutingMode || "normal";
      const keys = [key("Normal", mode === "normal", BLUE)];
      keys.push(...audio.appSessions.slice(0, 7).map((s) =>
        key(s.appName, mode === "solo" && audio.appRoutingTargetKey === s.sessionKey, BLUE)));
      return keys;
    }
    case "obs-scenes": case "obs-sources": case "obs-recording": case "obs-replay": case "obs-transition": case "obs-camera":
      return obsKeys(block, sig.obs ?? {}, true).map((item) => key(item.label, item.on, block.type === "obs-recording" ? RED : BLUE));
    case "system-keys": case "snippets": case "script-pad": case "dictate": {
      const color = block.type === "system-keys" ? AMBER : block.type === "snippets" || block.type === "dictate" ? MINT : VIOLET;
      return pcBoardKeys(block, sig.pc ?? {}).map((item) => key(item.label, item.on, color));
    }
    case "radio": case "media-favorites": case "plex-playlists":
      return musicBoardKeys(block, sig.music)?.map((item) => key(item.label, item.on, block.type === "media-favorites" ? MINT : AMBER)) ?? null;
    case "ha": case "midi-pad": case "osc-pad":
      return deviceBoardKeys(block, sig.devices)?.map((item) => key(item.label, item.on, block.type === "ha" ? AMBER : block.type === "midi-pad" ? VIOLET : BLUE)) ?? null;
    case "apps": return toolBoardApps(block, sig.tools).map((app) => key(app.name, false, MINT));
    case "meeting-controls": case "discord-controls": case "meeting-profile":
      return (callKeys(block, sig.calls, true) ?? []).map((item) => key(item.label, item.on, block.type === "meeting-controls" ? BLUE : block.type === "discord-controls" ? VIOLET : MINT));
    default: return null;
  }
}

const level = (label: string, percent: number, text: string, mutable: boolean, muted: boolean, locked = false): DeckLevel => ({
  label: clamp(label, 26), percent: Math.max(0, Math.min(100, Math.round(percent))), text, mutable, muted, locked,
});
const percentText = (value: number, muted: boolean): string => (muted ? "Mudo" : `${value}%`);
const minutes = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** Linhas de controle de um widget de barras, ou `null` quando o tipo não é desse grupo. */
export function boardDeckLevels(block: GadgetsWidgetPlacement, snapshot: GadgetsHubSnapshot): DeckLevel[] | null {
  const sys = snapshot.system;
  const audio = sys.audio;
  const sig = snapshot.liveSignals;
  switch (block.type) {
    case "audio-mixer":
    case "app-volume": {
      const rows = chosenSessions(block, audio.appSessions)
        .map((s) => level(s.appName, s.volumePercent, percentText(s.volumePercent, s.muted), true, s.muted));
      const wanted = block.options?.application?.trim();
      return rows.length || !wanted ? rows : [level(wanted, 0, "Sem som", false, false, true)];
    }
    // O cartão Volume só chega aqui com um dispositivo escolhido.
    case "volume":
    case "device-volume": {
      const picked = chosenEndpoint(block.options, audio.outputs);
      if (picked === null) return [level(block.options?.device?.trim() ?? "", 0, "Ausente", false, false, true)];
      const device = picked ?? audio.outputs.find((d) => d.isDefault);
      if (device) return [level(device.name, device.volumePercent, percentText(device.volumePercent, device.muted), true, device.muted)];
      return [level(
        audio.defaultOutputName || "Saída padrão", audio.masterVolumePercent,
        percentText(audio.masterVolumePercent, audio.masterMuted), true, audio.masterMuted,
      )];
    }
    case "microphone": {
      const device = chosenEndpoint(block.options, audio.inputs);
      if (device === null) return [level(block.options?.device?.trim() ?? "", 0, "Ausente", false, false, true)];
      if (device) return [level(device.name, device.volumePercent, percentText(device.volumePercent, device.muted), true, device.muted)];
      return [level(
        audio.defaultInputName || "Microfone", audio.micVolumePercent,
        audio.micInUse && !audio.micMuted ? "Em uso" : percentText(audio.micVolumePercent, audio.micMuted),
        audio.micAvailable, audio.micMuted, !audio.micAvailable,
      )];
    }
    case "brightness":
      if (block.options?.device?.trim() && !chosenDisplays(block.options, sys.displays).length) {
        return [level(block.options.device.trim(), 0, "Ausente", false, false, true)];
      }
      return chosenDisplays(block.options, sys.displays).map((d) => level(
        d.name, d.brightnessPercent, d.supportsControl ? `${d.brightnessPercent}%` : "Leitura", false, false, !d.supportsControl,
      ));
    case "audio-ducking": {
      const enabled = audio.duckingEnabled === true;
      const value = duckingLevel(block.options, audio);
      return [level("Ducking", value, enabled ? `${value}%` : "Desligado", true, !enabled)];
    }
    case "media-seek": {
      const player = panelMediaPlayer(block.options, sig);
      if (!player) return [level(block.options?.player?.trim() ?? "", 0, "Fechado", false, false, true)];
      const { dur } = player;
      const pos = Math.min(player.pos, dur);
      return [level(
        player.title || "Posição", dur === 0 ? 0 : percentOf(pos, dur),
        dur === 0 ? "--" : `${minutes(pos)}/${minutes(dur)}`, false, false, !(dur > 0 && player.canSeek),
      )];
    }
    case "obs-mixer": {
      const control = block.options?.control === "true";
      return (sig.obs?.inputs ?? []).map((input) => level(input.name, input.percent, percentText(input.percent, input.muted), control, input.muted, !control));
    }
    default: return null;
  }
}

/** Dias desde 1970-01-01 de uma data do calendário gregoriano (`month` de 1 a 12). */
function daysFromCivil(year: number, month: number, day: number): number {
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

/** Minutos desde a meia-noite de `"HH:MM"`. */
function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(":").map((v) => Number.parseInt(v, 10));
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

/** Fase da lua: nome, porcentagem iluminada e idade em dias. */
function moonPhase(year: number, month: number, day: number): { name: string; lit: number; age: number } {
  const cycle = 29.530588;
  const days = daysFromCivil(year, month, day) - daysFromCivil(2000, 1, 6);
  const age = ((days % cycle) + cycle) % cycle;
  const lit = (1 - Math.cos((2 * Math.PI * age) / cycle)) / 2;
  const name = age < 1.85 ? "Lua nova" : age < 5.54 ? "Crescente" : age < 9.23 ? "Quarto cresc."
    : age < 12.92 ? "Gibosa cresc." : age < 16.61 ? "Lua cheia" : age < 20.3 ? "Gibosa ming."
    : age < 23.99 ? "Quarto ming." : age < 27.68 ? "Minguante" : "Lua nova";
  return { name, lit: Math.round(lit * 100), age };
}

/** Argumentos de `deckBoardCard`. */
export interface DeckCardInput {
  block: GadgetsWidgetPlacement;
  snapshot: GadgetsHubSnapshot;
  clock: string;
  today: Date;
  card: BoardCard;
  /** Preenche um cartão de métrica (a mesma função usada pelos blocos de CPU, GPU e rede). */
  metric: (card: BoardCard, metric: string) => void;
}

const rowOf = (label: string, value: number, text: string, flags = 0): BoardRow =>
  (flags ? { label, value, text, flags } : { label, value, text });

/** Idade de uma notícia em poucas letras, para a coluna estreita da lista. Vazio quando a data não é conhecida. */
function shortAge(epoch: number): string {
  if (epoch <= 0) return "";
  const minutes = Math.floor(Math.max(0, Date.now() / 1000 - epoch) / 60);
  return minutes < 1 ? "agora" : minutes < 60 ? `${minutes} min` : minutes < 1440 ? `${Math.floor(minutes / 60)} h` : `${Math.floor(minutes / 1440)} d`;
}

/** Texto do cartão conforme o estado da consulta. */
const webNote = (status: string, empty: boolean, ready: string): string =>
  (!empty ? ready : status === "error" ? "Sem resposta da internet" : status === "ready" ? "Nada para mostrar" : "Buscando");

/** Preenche o cartão de um widget do Control Deck ou de leitura. Devolve `false` quando o tipo não é daqui. */
/** Hora de outra cidade e a diferença para a daqui (igual a `zone_clock` no Rust). @param there Minutos lá desde 1970. @param local Minutos aqui. */
function zoneClock(there: number, local: number): [string, string] {
  const minute = ((there % 1440) + 1440) % 1440;
  const days = Math.floor(there / 1440) - Math.floor(local / 1440);
  const quarters = Math.floor((there - local + 7) / 15);
  const hours = Math.floor(Math.abs(quarters) / 4), minutes = (Math.abs(quarters) % 4) * 15;
  const gap = !quarters ? "mesma hora" : `${quarters < 0 ? "-" : "+"}${hours}${minutes ? `h${String(minutes).padStart(2, "0")}` : " h"}`;
  return [`${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`,
    `${days === 0 ? "Hoje" : days > 0 ? "Amanhã" : "Ontem"} · ${gap}`];
}

export function deckBoardCard(input: DeckCardInput): boolean {
  const { block, snapshot, clock, today, card } = input;
  const sys = snapshot.system;
  const sig = snapshot.liveSignals;
  const keys = boardDeckKeys(block, snapshot);
  if (keys) {
    card.kind = "keys";
    if (block.type === "checklist") card.label = `TAREFAS ${taskCount(block, snapshot)}`;
    card.value = keys.length ? "" : block.type.startsWith("obs-") ? obsNote(block.type, sig.obs ?? {})
      : ["system-keys", "snippets", "script-pad", "dictate"].includes(block.type) ? pcNote(block, sig.pc ?? {}) : block.type === "apps" ? toolNote(block, sig.tools) : ["midi-pad", "osc-pad"].includes(block.type) ? deviceNote(block, sig.devices) : ["radio", "media-favorites", "plex-playlists"].includes(block.type) ? musicNote(block.type, sig.music) : "Nada para mostrar";
    card.rows = keys.map((k) => rowOf(clamp(k.label, 20), k.on ? 1 : 0, k.color));
    return true;
  }
  const levels = boardDeckLevels(block, snapshot);
  if (levels) {
    card.kind = "levels";
    card.accent = block.type === "microphone" ? RED : block.type === "brightness" ? AMBER
      : block.type === "media-seek" || block.type === "audio-ducking" ? VIOLET : MINT;
    card.value = levels.length ? "" : block.type === "obs-mixer" ? obsNote(block.type, sig.obs ?? {}) : "Nada para mostrar";
    card.rows = levels.slice(0, boardLevelCapacity(block.h)).map((l) =>
      rowOf(clamp(l.label, 24), l.percent, clamp(l.text, 14),
        (l.mutable ? 1 : 0) | (l.muted ? 2 : 0) | (l.locked ? 4 : 0)));
    return true;
  }
  const year = today.getFullYear();
  const month = today.getMonth() + 1;
  const day = today.getDate();
  switch (block.type) {
    case "gauge": {
      input.metric(card, panelMetrics(block)[0]);
      card.samples = [];
      return true;
    }
    case "battery": {
      const { name, reading } = cardBattery(block.options, pushedPhoneBattery(snapshot.webhooks), sys);
      card.kind = "metric";
      card.icon = "battery";
      card.label = clamp(name.toUpperCase(), 32);
      card.value = reading ? `${reading.percent}%` : "--";
      if (reading) card.percent = reading.percent;
      card.sub = !reading ? "Sem leitura" : reading.charging === undefined ? "Carga agora" : reading.charging ? "Carregando" : "Em bateria";
      return true;
    }
    case "chargecare": {
      const phone = pushedPhoneBattery(snapshot.webhooks);
      const reading = careBattery(phone, sys);
      card.kind = "metric";
      card.icon = "battery";
      card.label = !phone && reading ? "BATERIA DO PC" : "CELULAR";
      card.value = reading ? `${reading.percent}%` : "--";
      if (reading) card.percent = reading.percent;
      card.sub = reading ? careAdvice(reading, careRange(block.options)) : "Sem leitura";
      return true;
    }
    case "batteries":
      card.kind = "meters";
      card.icon = "battery";
      card.label = "BATERIAS";
      card.rows = batteryRows(block.options, pushedPhoneBattery(snapshot.webhooks), sys).slice(0, MAX_ROWS)
        .map((item) => rowOf(clamp(item.name, 12), item.percent, ""));
      card.value = card.rows.length ? "Carga dos aparelhos" : "Sem leitura";
      return true;
    case "topprocs":
    case "processes":
      card.kind = "list";
      card.icon = "cpu";
      card.label = "PROCESSOS";
      card.value = `CPU ${sys.cpuPercent}%`;
      card.sub = `Memória ${sys.memoryUsedPercent}%`;
      {
        const sort = savedProcessSort(block);
        card.rows = sortProcesses(sys.topProcesses, sort).slice(0, MAX_ROWS).map((p) =>
          rowOf(clamp(p.name, 26), 0, sort === "ram" ? `${p.memoryMb} MB`
            : `${Math.floor(p.cpuPercentTenths / 10)},${p.cpuPercentTenths % 10}%`));
      }
      card.live = true;
      return true;
    case "audio-meter":
    case "spectrum":
      card.kind = "chart";
      card.icon = "eq";
      card.label = "ÁUDIO";
      {
        // O histórico existe só para a saída padrão. Outra saída mostra os níveis do momento.
        const picked = chosenEndpoint(block.options, sys.audio.outputs);
        const other = picked && !picked.isDefault ? picked : undefined;
        const source = other ?? sys.audio;
        card.value = picked === null ? "--" : `L ${source.leftPeakPercent ?? 0} · R ${source.rightPeakPercent ?? 0}`;
        card.sub = clamp(picked === null ? `${block.options?.device?.trim()} ausente` : other?.name ?? sys.audio.defaultOutputName ?? "", 40);
        card.samples = picked === null || other ? [] : sys.audio.peakHistory.slice(-24).map((v) => Math.max(0, Math.min(100, Math.round(v))));
      }
      card.live = true;
      return true;
    case "audio-balance": {
      card.kind = "meters";
      card.label = "BALANÇO";
      const picked = chosenEndpoint(block.options, sys.audio.outputs);
      if (picked === null) {
        card.value = clamp(`${block.options?.device?.trim()} ausente`, 40);
        return true;
      }
      const source = picked ?? sys.audio;
      card.value = "Canais L e R";
      card.rows = [rowOf("L", source.leftBalancePercent ?? 100, ""), rowOf("R", source.rightBalancePercent ?? 100, "")];
      return true;
    }
    case "push": {
      card.kind = "info";
      const pushed = chosenPush(block.options, snapshot.webhooks);
      const key = block.options?.key?.trim() ?? "";
      card.label = clamp((block.options?.title?.trim() || pushed?.key || (key && key !== "my-value" ? key : "Valor enviado")).toUpperCase(), 32);
      const unit = block.options?.unit?.trim() || pushed?.unit || "";
      card.value = pushed ? clamp(`${pushed.valueDisplay}${unit && unit !== "%" ? " " : ""}${unit}`, 48) : "--";
      card.sub = pushed ? clamp(pushed.sub, 48) : "Veja como enviar em Webhooks";
      return true;
    }
    case "inbox": {
      const notices = cardNotices(block.options, snapshot.notifications);
      const items = notices.slice(0, MAX_ROWS);
      card.kind = "list";
      card.icon = "note";
      card.label = "NOTIFICAÇÕES";
      const total = notices.length;
      card.value = total === 0 ? "Nenhuma" : total === 1 ? "1 aviso" : `${total} avisos`;
      card.rows = items.map((n) => rowOf(clamp(`${n.title} · ${n.text}`, 30), 0, ""));
      return true;
    }
    case "exchange":
    case "crypto": {
      const web = sig.web ?? {};
      const exchange = block.type === "exchange";
      card.kind = "list";
      card.icon = "library";
      card.label = exchange ? "CÂMBIO" : "CRIPTO";
      card.rows = (exchange ? exchangeQuotes(block.options, web) : cryptoQuotes(block.options, web)).slice(0, MAX_ROWS)
        .map((quote) => rowOf(clamp(`${quote.code} ${quote.change === null ? "" : percentChange(quote.change)}`, 20), 0, clamp(quote.price, 14)));
      card.value = webNote(webStatus(block, web), !card.rows.length, exchange ? "Referência do BCE" : "Dados do CoinGecko");
      return true;
    }
    case "hackernews":
    case "feeds": {
      const web = sig.web ?? {};
      card.kind = "list";
      card.icon = "note";
      card.label = block.type === "feeds" ? "NOTÍCIAS" : "HACKER NEWS";
      card.rows = webArticles(block, web).slice(0, MAX_ROWS).map((item) => rowOf(clamp(item.title, 30), 0, block.options?.showTime === "false" ? "" : shortAge(item.epoch)));
      card.value = block.type === "feeds" && !cardFeeds(block.options).size ? "Escolha os sites nas opções" : webNote(webStatus(block, web), !card.rows.length, "Manchetes");
      return true;
    }
    case "command": {
      card.kind = "info";
      card.icon = "chip";
      card.label = clamp((block.options?.title?.trim() || "COMANDO").toUpperCase(), 32);
      const script = commandScript(block, sig.pc ?? {});
      if (!script) {
        card.value = pcNote(block, sig.pc ?? {});
        return true;
      }
      const lines = script.output.split("\n").filter((line) => line.trim());
      card.value = lines[0] ? clamp(lines[0].trim(), 60) : scriptStatus(script);
      card.sub = lines[1] ? clamp(lines[1].trim(), 50) : scriptStatus(script);
      return true;
    }
    case "docker": {
      const list = cardContainers(block, sig.tools);
      card.kind = "list";
      card.icon = "chip";
      card.label = "DOCKER";
      card.rows = list.slice(0, MAX_ROWS).map((item) => rowOf(clamp(`${clamp(item.name, 20)} · ${item.running ? "ativo" : "parado"}`, 30), 0, ""));
      card.value = list.length ? `${list.filter((item) => item.running).length} de ${list.length} ativos` : toolNote(block, sig.tools);
      return true;
    }
    case "workflow-runner": {
      card.kind = "list";
      card.icon = "library";
      card.label = "WORKFLOWS";
      card.rows = chosenWorkflows(block.options).flatMap((item) => (sig.tools?.workflows ?? []).filter((run) => run.id === item.id)
        .map((run) => rowOf(clamp(`${clamp(item.name, 16)} · ${workflowStatus(run)}`, 30), 0, ""))).slice(0, MAX_ROWS);
      card.value = card.rows.length ? "Última execução" : toolNote(block, sig.tools);
      return true;
    }
    case "agenda": case "nextup": {
      const now = Math.floor(Date.now() / 1000);
      const events = cardEvents(block, sig.calls?.agenda, now);
      const linked = Boolean(sig.calls?.agenda?.calendars?.length);
      const when = (event: { allDay: boolean; time: string }): string => (event.allDay ? "Dia inteiro" : event.time);
      card.icon = "note";
      card.label = block.type === "agenda" ? "AGENDA" : "A SEGUIR";
      card.kind = block.type === "agenda" ? "list" : "info";
      if (block.type === "agenda") {
        card.rows = events.slice(0, MAX_ROWS).map((event) => rowOf(clamp(`${when(event)} ${event.title}`, 30), 0, ""));
        card.value = !linked ? "Ligue um calendário no Painel" : events.length ? `${events.length} eventos` : "Nada nos próximos dias";
        return true;
      }
      const event = nextEvent(events);
      card.value = event ? clamp(event.title, 48) : linked ? "Nada marcado" : "Ligue um calendário no Painel";
      card.sub = event ? `${when(event)} · ${eventCountdown(event, now)}` : "";
      card.live = Boolean(event && !event.allDay && event.start <= now);
      return true;
    }
    case "discord": {
      const discord = sig.calls?.discord;
      card.kind = "info";
      card.icon = "note";
      card.label = "DISCORD";
      if (discord?.status === "ready" && discord.channelId) {
        card.value = clamp(discord.channel, 40);
        card.sub = `${discord.members.length} na chamada · ${discord.deafened ? "sem áudio" : discord.muted ? "mudo" : "com microfone"}`;
        card.live = !discord.muted;
      } else {
        card.value = discordNote(discord);
      }
      return true;
    }
    case "services": {
      const lines = cardServices(block, sig.pc ?? {}).map((item) => `${clamp(item.label, 34)} · ${serviceStatus(item)}`);
      card.kind = "info";
      card.icon = "chip";
      card.label = "SERVIÇOS";
      card.value = lines[0] ?? pcNote(block, sig.pc ?? {});
      card.sub = lines[1] ?? "";
      return true;
    }
    case "trackpad":
      card.kind = "info";
      card.label = "TRACKPAD";
      card.value = pcNote(block, sig.pc ?? {});
      return true;
    case "obs": {
      const obs: Partial<GadgetsObsState> = sig.obs ?? {};
      card.kind = "info";
      card.icon = "library";
      card.label = "OBS";
      card.value = obs.status === "ready" ? clamp(obs.scene ?? "", 40) : obsNote("obs", obs);
      if (obs.status === "ready") {
        card.sub = obsActivity(obs);
        card.live = obs.streamSec != null || obs.recordSec != null;
        if (card.live) card.accent = RED;
      }
      return true;
    }
    case "steam": case "steam-activity": {
      const steam = sig.steamFriends;
      const friends = block.type === "steam";
      const texts = friends
        ? cardFriends(block.options, steam?.friends ?? []).map((friend) => `${clamp(friend.name, 14)} · ${friendText(friend)}`)
        : cardSteamEvents(block.options, steam?.events ?? []).map((event) => `${clamp(event.name, 12)} ${steamEventText(event)}`);
      card.kind = "list";
      card.icon = "library";
      card.label = friends ? "AMIGOS DA STEAM" : "ATIVIDADE DA STEAM";
      card.rows = texts.slice(0, MAX_ROWS).map((text) => rowOf(clamp(text, 30), 0, ""));
      card.value = steam?.status === "ready" && card.rows.length ? `${steam.online ?? 0} online` : steamNote(block.type, steam);
      return true;
    }
    case "media-queue": case "plex-queue": {
      card.kind = "list";
      card.icon = "library";
      card.label = block.type === "media-queue" ? "FILA DO SPOTIFY" : "FILA DO PLEX";
      const tracks = cardTracks(block, sig.music);
      card.rows = tracks.slice(0, MAX_ROWS).map((track) => rowOf(clamp(trackText(track), 30), 0, ""));
      card.value = tracks.length ? "Agora e a seguir" : musicNote(block.type, sig.music);
      return true;
    }
    case "plex-playlists": {
      card.kind = "list";
      card.icon = "library";
      card.label = "PLAYLISTS DO PLEX";
      card.rows = cardPlaylists(block.options, sig.music?.plex?.playlists ?? []).slice(0, MAX_ROWS).map((item) => rowOf(clamp(item.title, 30), 0, ""));
      card.value = card.rows.length ? "Playlists" : musicNote(block.type, sig.music);
      return true;
    }
    case "media-favorites": {
      card.kind = "info";
      card.icon = "library";
      const track = sig.music?.spotify?.current;
      card.value = track ? clamp(trackText(track), 40) : musicNote(block.type, sig.music);
      card.sub = !track || sig.music?.spotify?.saved == null ? "" : sig.music.spotify.saved ? "Nas suas músicas" : "Fora das suas músicas";
      return true;
    }
    case "ha": {
      card.kind = "list";
      card.icon = "chip";
      card.label = "CASA";
      card.rows = chosenEntities(block.options).flatMap(([id, name]) => (sig.devices?.entities ?? []).filter((item) => item.id === id)
        .map((item) => rowOf(clamp(`${clamp(name, 16)} · ${entityText(item)}`, 30), 0, ""))).slice(0, MAX_ROWS);
      card.value = card.rows.length ? "Casa" : deviceNote(block, sig.devices);
      return true;
    }
    case "image":
    case "camera":
    case "photos": {
      const image = cardImage(block, sig.images);
      card.kind = "photo";
      card.icon = "library";
      card.label = block.type === "photos" ? "PORTA-RETRATO" : block.type === "camera" ? "CÂMERA" : "IMAGEM";
      card.art = cardImageUrl(image);
      card.value = image?.id ? (block.options?.caption ?? "").trim() : imageNote(block, image);
      return true;
    }
    case "github": {
      const g = sig.githubSummary;
      card.kind = "list";
      card.icon = "library";
      card.label = "GITHUB";
      if (!g) {
        card.value = "Sem dados";
        return true;
      }
      const { review, mine } = cardPulls(block.options, g);
      card.value = g.status === "ready" || g.status === "ok" ? review ? `${review.total} para revisar` : openPullsText(mine?.total ?? 0)
        : g.statusNote ? clamp(g.statusNote, 40) : "Sem dados";
      card.sub = `${review && mine ? `${openPullsText(mine.total)} · ` : ""}${g.unreadNotifications} avisos`;
      card.rows = [...review?.items ?? [], ...mine?.items ?? []].slice(0, MAX_ROWS).map((p) =>
        rowOf(clamp(`#${p.number} ${p.title}`, 28), 0, clamp(p.ciLabel, 14)));
      return true;
    }
    case "rules":
      card.kind = "info";
      card.label = "REGRAS AO VIVO";
      if ((snapshot.rulesPausedUntilEpoch ?? 0) * 1000 > Date.now()) {
        card.value = "Pausadas";
        card.sub = "Retome no Painel ou no celular";
      } else {
        card.value = String(snapshot.activeRuleIds.length);
        card.sub = "Regras valendo agora";
      }
      return true;
    case "onair": {
      const reason = onAirReason(block.options, { ...sys.audio, cameraInUse: sys.cameraInUse }, snapshot.webhooks);
      card.kind = "info";
      card.icon = reason ? "eq" : "dot";
      card.label = "NO AR";
      card.value = reason ? clamp(block.options?.text?.trim() || "ON AIR", 24) : "Livre";
      card.sub = reason ?? "Nada em uso";
      card.live = Boolean(reason);
      return true;
    }
    case "meeting-status":
      card.kind = "info";
      card.live = Boolean(sys.audio.micInUse || sys.cameraInUse);
      card.icon = card.live ? "eq" : "dot";
      card.label = "REUNIÃO";
      card.value = card.live ? "Em chamada" : "Livre";
      card.sub = `Mic: ${micState(sys.audio)} · Câmera: ${sys.cameraInUse ? "em uso" : "livre"}`;
      return true;
    case "lyrics": {
      card.kind = "info";
      card.icon = "note";
      card.label = clamp(sig.musicTitle ? sig.musicTitle.toUpperCase() : "LETRAS", 32);
      card.live = sig.musicPlaying;
      const lines = sig.lyricsLines ?? [];
      const status = block.options?.lookup === "true" ? sig.lyricsStatus : "off";
      const active = activeLyric(lines, sig.musicPosSec ?? 0, lyricOffset(block.options));
      const texts: Record<string, string> = {
        off: "Ligue a busca nas opções", synced: "♪", loading: "Buscando a letra…", instrumental: "Faixa instrumental",
        plain: "Letra sem sincronia", unavailable: "Letra indisponível",
      };
      card.value = status !== "off" && active >= 0 ? clamp(lines[active].text, 60) : texts[status ?? ""] ?? "Toque uma música no PC";
      return true;
    }
    case "sun": {
      card.kind = "info";
      card.icon = "clear_day";
      card.label = "SOL E LUA";
      card.value = sig.weatherSunriseLabel && sig.weatherSunsetLabel
        ? `${sig.weatherSunriseLabel} – ${sig.weatherSunsetLabel}` : sig.weatherLabel;
      const uv = sig.weatherUvIndexMaxTenths;
      card.sub = [
        block.options?.showMoon !== "false" ? moonPhase(year, month, day).name : "",
        uv != null ? `UV ${Math.floor(uv / 10)},${uv % 10}` : "",
      ].filter(Boolean).join(" · ");
      if (block.options?.showDaylight !== "false" && sig.weatherDaylightLabel && sig.weatherDaylightLabel !== "—") {
        const daylight = `Luz do dia ${sig.weatherDaylightLabel}`;
        if (card.sub) card.extra = daylight;
        else card.sub = daylight;
      }
      return true;
    }
    case "moon": {
      const m = moonPhase(year, month, day);
      card.kind = "info";
      card.icon = "clear_night";
      card.label = "LUA";
      card.value = m.name;
      card.sub = `${m.lit}% iluminada${block.options?.showAge === "false" ? "" : ` · ${Math.round(m.age)} dias`}`;
      return true;
    }
    case "progress": {
      const now = minutesOf(clock);
      const dim = new Date(year, month, 0).getDate();
      const weekday = (today.getDay() + 6) % 7;
      const ordinal = daysFromCivil(year, month, day) - daysFromCivil(year, 1, 1);
      const leap = daysFromCivil(year + 1, 1, 1) - daysFromCivil(year, 1, 1);
      const rows: Array<[string, number]> = [
        ["Dia", Math.floor((now * 100) / 1440)],
        ["Sem.", Math.floor(((weekday * 1440 + now) * 100) / (7 * 1440))],
        ["Mês", Math.floor((((day - 1) * 1440 + now) * 100) / (dim * 1440))],
      ];
      if (block.options?.showYear !== "false") rows.push(["Ano", Math.floor(((ordinal * 1440 + now) * 100) / (leap * 1440))]);
      card.kind = "meters";
      card.label = "PROGRESSO";
      card.value = "Dia, semana, mês e ano";
      card.rows = rows.map(([label, value]) => rowOf(label, Math.max(0, Math.min(100, value)), ""));
      return true;
    }
    case "countdown": {
      card.kind = "info";
      card.icon = "clock";
      // Sem nada salvo, conta para o próximo Ano-Novo, como no celular.
      const label = (block.options?.label ?? "Ano Novo").trim();
      card.label = clamp(label ? label.toUpperCase() : "CONTAGEM", 32);
      const [dayPart, timePart = "00:00"] = (block.options?.target ?? "").trim().split(/[ T]/);
      const parsed = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayPart) ?? ["", String(year + 1), "1", "1"];
      const left = (daysFromCivil(Number(parsed[1]), Number(parsed[2]), Number(parsed[3])) - daysFromCivil(year, month, day)) * 1440
        + minutesOf(timePart) - minutesOf(clock);
      if (left <= 0) {
        card.value = "Chegou!";
      } else if (left >= 1440) {
        const days = Math.floor(left / 1440);
        card.value = `${days} ${days === 1 ? "dia" : "dias"}`;
        card.sub = block.options?.showHours === "false" ? ""
          : `e ${Math.floor((left % 1440) / 60)}h${String(left % 60).padStart(2, "0")}`;
      } else {
        card.value = `${Math.floor(left / 60)}h${String(left % 60).padStart(2, "0")}`;
        card.live = true;
      }
      return true;
    }
    case "note":
    case "label":
      card.kind = "info";
      card.label = block.type === "note" ? "NOTA" : "";
      if (block.type === "note") card.accent = /^#[0-9a-f]{6}$/i.test(block.options?.color?.trim() ?? "") ? block.options?.color?.trim() : "#fbbf24";
      card.value = clamp((block.options?.text ?? "").trim().replace(/\n/g, " "), 60) || "Escreva o texto nas opções";
      return true;
    case "checklist":
      card.kind = "info";
      card.icon = "focus";
      card.label = "TAREFAS";
      {
        const tasks = boardTasks(block, snapshot);
        const done = tasks.filter((task) => task.done).length;
        if (tasks.length) {
          card.value = `${done}/${tasks.length}`;
          card.sub = done === tasks.length ? "Tudo feito" : "Aumente o bloco para marcar";
          card.percent = percentOf(done, tasks.length);
        } else if (block.options?.source === "routines") {
          card.value = "Nenhuma tarefa";
          card.sub = "Crie em Rotinas, no PC";
        } else {
          card.value = "Escreva os itens nas opções";
        }
      }
      return true;
    case "wordclock": {
      card.kind = "info";
      card.icon = "clock";
      card.label = "HORA POR EXTENSO";
      const total = minutesOf(clock);
      card.value = clamp(spokenTime(total, block.options?.roundFive !== "false"), 48);
      if (block.options?.showPeriod !== "false") {
        card.sub = dayPeriod(total);
      }
      return true;
    }
    case "quote": {
      const { lines, minutes } = panelQuoteOptions(block.options ?? {});
      const elapsed = daysFromCivil(year, month, day) * 1440 + minutesOf(clock);
      const { text, author } = quoteParts(lines[quoteIndex(Math.floor(elapsed / minutes), lines.length)]);
      card.kind = "info";
      card.icon = "dot";
      card.label = "FRASE";
      card.value = clamp(text, 60);
      card.sub = clamp(author, 48);
      return true;
    }
    case "companion": {
      card.kind = "info";
      card.icon = "dot";
      card.label = "COMPANION TOKIBI";
      card.value = block.options?.showStatus === "false" ? "Tokibi" : sig.companionBadge ? clamp(sig.companionBadge, 48) : "Pronto";
      const ritual = `Ritual ${sig.ritualDone}/${sig.ritualTotal}`, commits = `Commits ${sig.devCommitsToday ?? 0}`;
      const details = block.options?.details ?? "";
      card.sub = details === "none" ? "" : details === "ritual" ? ritual : details === "commits" ? commits : `${ritual} · ${commits}`;
      return true;
    }
    case "analog": {
      card.kind = "time";
      card.icon = "clock";
      const label = (block.options?.label ?? "").trim();
      card.label = label ? clamp(label.toUpperCase(), 32) : "RELÓGIO";
      card.value = clock;
      card.sub = `${WEEKDAYS[today.getDay()].slice(0, 3)}, ${day}`;
      const zone = block.options?.zone?.trim() ?? "";
      if (zone) {
        const offset = zoneOffset(zone, new Date());
        const local = daysFromCivil(year, month, day) * 1440 + minutesOf(clock);
        [card.value, card.sub] = offset === null ? ["--:--", "Fuso não encontrado"] : zoneClock(Math.floor(Date.now() / 60_000) + offset, local);
        // Sem rótulo, vale o nome da cidade no fuso.
        if (!label) card.label = clamp((zone.split("/").at(-1) ?? zone).replaceAll("_", " ").toUpperCase(), 32);
        // O bloco largo de uma linha não desenha o rótulo: a cidade vai na linha de baixo.
        if (block.h === 1 && block.w > 1) card.sub = `${label || card.label} · ${card.sub}`;
      }
      card.live = true;
      return true;
    }
    default: return false;
  }
}
