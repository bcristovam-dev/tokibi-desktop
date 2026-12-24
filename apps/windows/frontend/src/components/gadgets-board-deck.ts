/**
 * Cartões da placa ESP32-S3 para os widgets do Control Deck e os de leitura que o celular já mostra.
 * Espelho de `crates/tokibi-core/src/esp32_board_deck.rs`: mudou lá, mude aqui (rótulos, cores e ordem das teclas
 * e das barras precisam ser idênticos, porque o PC resolve o toque pela posição).
 */
import type { GadgetsHubSnapshot, GadgetsWidgetPlacement } from "../state/gadgets-hub.js";
import { batteryRows, careAdvice, careBattery, careRange, pushedPhoneBattery } from "../state/panel-status.js";
import { chosenDisplays } from "../state/panel-control.js";
import { activeLyric, lyricOffset, panelMediaPlayer, sleepMinutes } from "../state/panel-media.js";
import { chosenEndpoint, chosenSessions, duckingLevel, endpointLabel } from "../state/panel-audio.js";
import { panelMetrics, savedProcessSort, sortProcesses } from "../state/panel-telemetry.js";
import { panelQuoteOptions, quoteIndex, quoteParts } from "../state/panel-widgets.js";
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
 * Teclas que aparecem no cartão: as que cabem no tamanho do bloco, com a tecla ligada sempre à vista
 * (mesma regra de `board_keys_for` no Rust). Devolve `null` quando o tipo não é desse grupo.
 */
export function boardDeckKeys(block: GadgetsWidgetPlacement, snapshot: GadgetsHubSnapshot): DeckKey[] | null {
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
      return [["balanced", "Equilibrado"], ["call_focus", "Chamadas"], ["music_hi", "Música"], ["silent_night", "Noturno"]]
        .map(([id, label]) => key(label, id === current, BLUE));
    }
    case "display-profiles":
      return fixed([["night", "Noite 25%"], ["reading", "Leitura 50%"], ["work", "Trabalho 80%"], ["bright", "Claro 100%"]], AMBER);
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
      return fixed([
        ["chime", "Sino"], ["bell", "Chamada"], ["success", "Vitória"], ["alert", "Alerta"], ["fanfare", "Fanfarra"],
        ["click", "Clique"],
      ], VIOLET);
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

/** Preenche o cartão de um widget do Control Deck ou de leitura. Devolve `false` quando o tipo não é daqui. */
export function deckBoardCard(input: DeckCardInput): boolean {
  const { block, snapshot, clock, today, card } = input;
  const sys = snapshot.system;
  const sig = snapshot.liveSignals;
  const keys = boardDeckKeys(block, snapshot);
  if (keys) {
    card.kind = "keys";
    card.value = keys.length === 0 ? "Nada para mostrar" : "";
    card.rows = keys.map((k) => rowOf(clamp(k.label, 20), k.on ? 1 : 0, k.color));
    return true;
  }
  const levels = boardDeckLevels(block, snapshot);
  if (levels) {
    card.kind = "levels";
    card.accent = block.type === "microphone" ? RED : block.type === "brightness" ? AMBER
      : block.type === "media-seek" || block.type === "audio-ducking" ? VIOLET : MINT;
    card.value = levels.length === 0 ? "Nada para mostrar" : "";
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
    case "battery":
    case "chargecare": {
      const phone = pushedPhoneBattery(snapshot.webhooks);
      const care = block.type === "chargecare";
      const reading = care ? careBattery(phone, sys) : phone;
      card.kind = "metric";
      card.icon = "battery";
      card.label = care && !phone && reading ? "BATERIA DO PC" : "CELULAR";
      card.value = reading ? `${reading.percent}%` : "--";
      if (reading) card.percent = reading.percent;
      card.sub = !reading ? "Sem leitura" : care ? careAdvice(reading, careRange(block.options)) : reading.charging ? "Carregando" : "Em bateria";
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
      const pushed = snapshot.webhooks[0];
      if (pushed) {
        card.label = clamp(`PUSH · ${pushed.key}`.toUpperCase(), 32);
        card.value = clamp(pushed.unit ? `${pushed.valueDisplay} ${pushed.unit}` : pushed.valueDisplay, 48);
        card.sub = clamp(pushed.sub, 48);
      } else {
        card.label = "VALOR ENVIADO";
        card.value = "--";
        card.sub = "Aguardando o envio";
      }
      return true;
    }
    case "inbox": {
      const items = snapshot.notifications.slice(0, MAX_ROWS);
      card.kind = "list";
      card.icon = "note";
      card.label = "NOTIFICAÇÕES";
      const total = snapshot.notifications.length;
      card.value = total === 0 ? "Nenhuma" : total === 1 ? "1 aviso" : `${Math.min(total, 5)} avisos`;
      card.rows = items.map((n) => rowOf(clamp(`${n.title} · ${n.text}`, 30), 0, ""));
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
      card.value = g.status === "ready" || g.status === "ok" ? `${g.reviewRequestedCount} para revisar`
        : g.statusNote ? clamp(g.statusNote, 40) : "Sem dados";
      card.sub = `${g.openPrsCount} PRs abertos · ${g.unreadNotifications} avisos`;
      card.rows = [...g.reviewRequests, ...g.myPrs].slice(0, MAX_ROWS).map((p) =>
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
      const on = sys.audio.micInUse;
      card.kind = "info";
      card.icon = on ? "eq" : "dot";
      card.label = "NO AR";
      card.value = on ? "ON AIR" : "LIVRE";
      card.sub = clamp(sys.audio.defaultInputName, 40);
      card.live = on;
      return true;
    }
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
        ? `${sig.weatherSunriseLabel} – ${sig.weatherSunsetLabel}` : "Horários indisponíveis";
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
      card.sub = `${m.lit}% iluminada · ${Math.round(m.age)} dias`;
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
      const label = String(block.options?.label ?? "");
      card.label = clamp(label ? label.toUpperCase() : "CONTAGEM", 32);
      const target = String(block.options?.target ?? "");
      const [dayPart, timePart = "00:00"] = target.split(" ");
      const parsed = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayPart);
      if (!parsed) {
        card.value = "Defina a data";
        return true;
      }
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
      card.value = clamp(String(block.options?.text ?? "").replace(/\n/g, " "), 60);
      return true;
    case "checklist":
      card.kind = "info";
      card.icon = "focus";
      card.label = "RITUAL DIÁRIO";
      card.value = `${sig.ritualDone}/${sig.ritualTotal}`;
      card.sub = "Conclusões de hoje";
      card.percent = sig.ritualTotal > 0 ? percentOf(sig.ritualDone, sig.ritualTotal) : null;
      return true;
    case "wordclock": {
      card.kind = "info";
      card.icon = "clock";
      card.label = "HORA POR EXTENSO";
      const total = minutesOf(clock);
      // Arredonda para o múltiplo de 5 minutos mais próximo, como o catálogo promete.
      const rounded = (Math.floor((total + 2) / 5) * 5) % 1440;
      const hour = Math.floor(rounded / 60), minute = rounded % 60;
      const hours = ["", "uma", "duas", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze"];
      const nameOf = (h: number): string => (h % 12 === 0 ? (h % 24 === 0 ? "meia-noite" : "meio-dia") : hours[h % 12]);
      const minuteNames: Record<number, string> = { 5: "cinco", 10: "dez", 15: "quinze", 20: "vinte", 25: "vinte e cinco", 30: "meia" };
      // Até a meia hora: "dez e quinze"; depois: "onze menos vinte" (hora seguinte menos o que falta).
      const spoken = minute === 0 ? (hour % 12 === 0 ? nameOf(hour) : `${nameOf(hour)} em ponto`)
        : minute <= 30 ? `${nameOf(hour)} e ${minuteNames[minute]}`
        : `${nameOf(hour + 1)} menos ${minuteNames[60 - minute]}`;
      card.value = clamp(spoken, 48);
      if (block.options?.showPeriod !== "false") {
        const part = Math.floor(total / 60);
        card.sub = part <= 5 ? "Madrugada" : part <= 11 ? "Manhã" : part <= 17 ? "Tarde" : "Noite";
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
      card.value = sig.companionBadge ? clamp(sig.companionBadge, 48) : "Pronto";
      card.sub = `Ritual ${sig.ritualDone}/${sig.ritualTotal} · Commits ${sig.devCommitsToday ?? 0}`;
      return true;
    }
    case "analog": {
      card.kind = "time";
      card.icon = "clock";
      const label = String(block.options?.label ?? "");
      card.label = label ? clamp(label.toUpperCase(), 32) : "RELÓGIO";
      card.value = clock;
      card.sub = `${WEEKDAYS[today.getDay()].slice(0, 3)}, ${day}`;
      card.live = true;
      return true;
    }
    default: return false;
  }
}
