/**
 * Layout próprio da placa ESP32-S3 (480×320) no editor do Painel: grade 4×3, texto de cada cartão,
 * detecção de conexão e o desenho em HTML da tela e das abas. Os eventos ficam no módulo.
 */
import { GADGETS_WIDGET_CATALOG, type GadgetsCatalogItem, type GadgetsCatalogOptionSpec } from "../state/gadgets-hub-catalog.js";
import { renderPanelManual } from "./widget-manual-view.js";
import type { GadgetsBoardPage, GadgetsHubSnapshot, GadgetsWidgetPlacement, GadgetsShortcutConfig } from "../state/gadgets-hub.js";
import { deckBoardCard, taskCount } from "./gadgets-board-deck.js";
import { type BoardCard, type BoardRow, renderBoardTileInner } from "./gadgets-board-screen.js";
import { escapeHubHtml, getWidgetSvgIcon } from "./gadgets-hub-live-preview.js";
import { chosenAiProviders } from "../state/ai-quotas.js";
import { cardGpu, cardMeters, cardSessions } from "../state/panel-choices.js";
import { controlShortcuts } from "../state/panel-control.js";
import { hours, libraryGames, sessionText } from "../state/panel-status.js";
import { panelMetrics, savedProcessSort, type PanelMetric } from "../state/panel-telemetry.js";
import { formatWeatherTempValue } from "../state/weather.js";
import { renderCardSetupHtml } from "./card-setup.js";
import { renderWidgetOptionsEditorHtml } from "./gadgets-widget-options.js";
import { pageLabelHtml, renderPageIconPickerHtml, splitPageName } from "./gadgets-page-editor.js";

export const BOARD_COLS = 4;
export const BOARD_ROWS = 3;
export const BOARD_MAX_BLOCKS = 12;
export const BOARD_MAX_PAGES = 12;

/** Widgets do Mapa de widgets que a placa sabe desenhar com dado ao vivo. */
export const BOARD_TYPES: readonly string[] = [
  "clock", "calendar", "pomodoro", "weather", "forecast", "stat", "chart", "gpu", "meters", "media", "volume",
  "steam-playing", "steam-library", "steam", "steam-activity", "quotas", "sessions", "shortcuts", "button", "app-dock", "hotkeys", "macro-pad",
  "project-launcher",
  // Control Deck: teclas de comandos.
  "power-plans", "audio-profiles", "display-profiles", "desktops", "window-layouts", "presentation", "soundboard",
  "app-console", "media-modes", "media-sleep", "media-sources", "media-remote", "task-runner", "dev-servers",
  "panic-mute", "push-to-talk", "audio-routing", "audio-outputs", "audio-inputs",
  "obs-scenes", "obs-sources", "obs-recording", "obs-replay", "obs-transition", "obs-camera",
  "system-keys", "snippets", "script-pad", "dictate", "meeting-controls", "discord-controls", "meeting-profile", "apps", "midi-pad", "osc-pad", "radio", "media-favorites", "plex-playlists",
  // Control Deck: barras que se arrastam.
  "audio-mixer", "app-volume", "device-volume", "microphone", "brightness",
  "audio-ducking", "media-seek", "obs-mixer",
  // Leitura.
  "gauge", "battery", "batteries", "chargecare", "topprocs", "processes", "audio-meter", "spectrum", "audio-balance",
  "push", "inbox", "github", "rules", "onair", "meeting-status", "exchange", "crypto", "hackernews", "feeds", "image", "photos", "camera", "ha", "media-queue", "plex-queue", "obs", "command", "services", "agenda", "nextup", "discord", "docker", "workflow-runner", "lyrics", "quotaring", "codexbar", "sun", "moon", "progress", "countdown",
  "note", "label", "checklist", "analog", "wordclock", "quote", "companion",
];

/** Cartões que mostram teclas de atalho na placa. */
const KEY_TYPES: readonly string[] = ["shortcuts", "button", "app-dock", "hotkeys", "macro-pad", "project-launcher"];

/** Opções do catálogo que a placa aplica em cada cartão. Métrica, ordenação e atalho único têm campos próprios. */
const BOARD_OPTION_KEYS: Readonly<Record<string, readonly string[]>> = {
  volume: ["device"], gpu: ["gpu"], meters: ["items"], sessions: ["providers", "hideIdle"], github: ["show", "repos"], inbox: ["level", "match"],
  "audio-mixer": ["application"], "app-volume": ["application"], "device-volume": ["device"], microphone: ["device"],
  "audio-balance": ["device"], "audio-meter": ["device"], "push-to-talk": ["device"], "audio-outputs": ["role", "labels"],
  "audio-inputs": ["role", "labels"], "audio-ducking": ["level"], "media-remote": ["player"], "media-seek": ["player"],
  "media-modes": ["player"], "media-sleep": ["player", "minutes"], lyrics: ["lookup", "offset"],
  "audio-profiles": ["profiles"], "display-profiles": ["scenes"], soundboard: ["sounds"],
  shortcuts: ["ids"], "app-dock": ["ids"], hotkeys: ["ids"], "macro-pad": ["ids"], "project-launcher": ["ids"], brightness: ["device"],
  weather: ["place", "showHighLow"], forecast: ["place", "mode"], sun: ["place", "showDaylight", "showMoon"], clock: ["place", "weather", "date"],
  countdown: ["label", "target", "showHours"], analog: ["zone", "label"], progress: ["showYear"], moon: ["showAge"],
  note: ["text", "color"], label: ["text"], checklist: ["source", "items", "daily"], quote: ["quotes", "minutes"], media: ["showSteamGame"],
  pomodoro: ["focus", "break", "longEvery", "longBreak", "sequence", "rounds", "sound", "soundVolume"],
  "app-console": ["control", "dial"], quotas: ["providers"], codexbar: ["providers"], quotaring: ["provider", "limit"],
  battery: ["device"], calendar: ["startMonday", "showTodayBadge"], hackernews: ["order", "showTime"], companion: ["showStatus", "details"],
  "steam-playing": ["showSessionTimer", "showPlaytime", "idleBehavior"], "steam-library": ["favorites", "onlyFavorites"],
  batteries: ["phone"], chargecare: ["low", "high"], push: ["key", "title", "unit"], onair: ["source", "key", "text"],
  wordclock: ["roundFive", "showPeriod"], exchange: ["base", "symbols"], crypto: ["coins", "currency"], feeds: ["feeds", "showTime"],
  image: ["url", "minutes", "caption"], photos: ["folder", "interval", "shuffle"],
  snippets: ["ids", "control"], "script-pad": ["ids", "control", "confirm"], command: ["ids", "control", "interval", "title"],
  dictate: ["control"], services: ["ids"],
  steam: ["link", "offline", "sort"], "steam-activity": ["link", "events"],
  radio: ["stations"], "media-queue": ["link"], "media-favorites": ["link", "control"], "plex-queue": ["link", "player"], "plex-playlists": ["link", "player", "ids", "control"],
  ha: ["link", "items", "control"], camera: ["camera", "seconds", "caption"], "midi-pad": ["output", "pads"], "osc-pad": ["target", "pads"],
  docker: ["filter", "stopped"], "workflow-runner": ["ids"], apps: ["pinned", "control", "confirm"],
  agenda: ["links", "days", "calendars"], nextup: ["links", "calendars"], discord: ["link"], "discord-controls": ["link"],
  "meeting-controls": ["app", "buttons"], "meeting-profile": ["mic", "volume", "pause", "links", "openLink"],
  obs: ["link"], ...Object.fromEntries(["mixer", "scenes", "sources", "recording", "replay", "transition", "camera"].map((name) => [`obs-${name}`, ["link", "control"]])),
};

/** Opções que só existem na placa, porque o cartão do celular desenha outra coisa. */
const BOARD_ONLY: Readonly<Record<string, readonly GadgetsCatalogOptionSpec[]>> = {
  companion: [{
    key: "details", label: "Linha de baixo", type: "select", default: "all",
    choices: [
      { value: "all", label: "Ritual do dia e commits" }, { value: "ritual", label: "Só o ritual do dia" },
      { value: "commits", label: "Só os commits de hoje" }, { value: "none", label: "Nada" },
    ],
  }],
};

/** Diferenças de uma opção do catálogo na placa. O calendário dela começa no domingo enquanto a pessoa não muda. */
const BOARD_CHANGES: Readonly<Record<string, Readonly<Record<string, Partial<GadgetsCatalogOptionSpec>>>>> = {
  calendar: {
    startMonday: { default: false, hint: "Precisa do programa da placa desta versão. Com um mais antigo, a semana continua começando no domingo." },
    showTodayBadge: { label: "Mostrar o dia da semana ao lado do mês" },
  },
};

/** Definição do catálogo com as opções que a placa aplica, ou `undefined` quando não há nenhuma. O título vale para todos. */
export function boardOptionSpec(type: string): GadgetsCatalogItem | undefined {
  const keys = [...(BOARD_OPTION_KEYS[type] ?? []), "title"];
  const def = GADGETS_WIDGET_CATALOG.find((item) => item.type === type);
  const options = [...def?.options ?? [], ...BOARD_ONLY[type] ?? []].filter((opt) => keys.includes(opt.key))
    .map((opt) => ({ ...opt, ...BOARD_CHANGES[type]?.[opt.key] }));
  return def && options.length ? { ...def, options } : undefined;
}

/** Tamanhos tentados ao pôr um widget na placa, do preferido ao menor. A lista de tarefas precisa de mais de uma tecla. */
export function boardStartSizes(type: string): ReadonlyArray<readonly [number, number]> {
  return type === "checklist" ? [[2, 2], [2, 1], [1, 1]] : [[1, 1]];
}

/** Tamanhos prontos na grade da placa. */
export const BOARD_SIZES = [
  { id: "small", label: "Pequeno", w: 1, h: 1 },
  { id: "medium", label: "Médio", w: 2, h: 1 },
  { id: "large", label: "Grande", w: 2, h: 2 },
] as const;

/** Métricas oferecidas ao bloco de métrica na placa. */
const BOARD_METRICS: ReadonlyArray<readonly [string, string]> = [
  ["cpu", "Processador (CPU)"], ["gpu", "Placa de vídeo (GPU)"], ["ram", "Memória (RAM)"], ["net", "Rede"], ["battery", "Bateria"],
];

export interface BoardRect { col: number; row: number; w: number; h: number; }

/** Lista de blocos de uma página da placa. */
export function boardWidgetsOf(page: GadgetsBoardPage | null): GadgetsWidgetPlacement[] {
  return page?.boardWidgets ?? [];
}

/** Ordem de leitura (linha, depois coluna), a mesma usada no envio para a placa. */
export function boardReadingOrder(widgets: readonly GadgetsWidgetPlacement[]): GadgetsWidgetPlacement[] {
  return [...widgets].sort((a, b) => a.row - b.row || a.col - b.col);
}

/** Indica se o retângulo cabe na grade sem cobrir outro bloco. */
export function boardFits(widgets: readonly GadgetsWidgetPlacement[], rect: BoardRect, exceptId = ""): boolean {
  if (rect.col < 0 || rect.row < 0 || rect.col + rect.w > BOARD_COLS || rect.row + rect.h > BOARD_ROWS) return false;
  return widgets.every((o) => o.id === exceptId
    || rect.col >= o.col + o.w || rect.col + rect.w <= o.col || rect.row >= o.row + o.h || rect.row + rect.h <= o.row);
}

/** Primeiro espaço livre para um bloco `w×h`, ou `null`. */
export function findBoardSlot(widgets: readonly GadgetsWidgetPlacement[], w: number, h: number): BoardRect | null {
  for (let row = 0; row + h <= BOARD_ROWS; row += 1) {
    for (let col = 0; col + w <= BOARD_COLS; col += 1) {
      if (boardFits(widgets, { col, row, w, h })) return { col, row, w, h };
    }
  }
  return null;
}

/** Move um bloco; se o destino tiver um único bloco, os dois trocam de lugar quando ambos couberem. */
export function moveBoardWidget(widgets: GadgetsWidgetPlacement[], id: string, col: number, row: number): boolean {
  const moving = widgets.find((w) => w.id === id);
  if (!moving) return false;
  const target = {
    col: Math.max(0, Math.min(BOARD_COLS - moving.w, col)),
    row: Math.max(0, Math.min(BOARD_ROWS - moving.h, row)),
    w: moving.w,
    h: moving.h,
  };
  if (target.col === moving.col && target.row === moving.row) return false;
  if (boardFits(widgets, target, id)) {
    Object.assign(moving, target);
    return true;
  }
  const hit = widgets.filter((o) => o.id !== id && !boardFits([o], target));
  if (hit.length !== 1) return false;
  const other = hit[0];
  const back = { col: moving.col, row: moving.row, w: other.w, h: other.h };
  const rest = widgets.filter((o) => o.id !== id && o.id !== other.id);
  if (!boardFits(rest, target) || !boardFits([...rest, { ...moving, ...target }], back)) return false;
  Object.assign(moving, target);
  Object.assign(other, back);
  return true;
}

/** Tamanho escolhido ao puxar o canto do bloco até a célula `col`/`row` (o canto de cima não se mexe). */
export function boardResizeRect(block: BoardRect, col: number, row: number): BoardRect {
  return {
    col: block.col,
    row: block.row,
    w: Math.max(1, Math.min(BOARD_COLS - block.col, col - block.col + 1)),
    h: Math.max(1, Math.min(BOARD_ROWS - block.row, row - block.row + 1)),
  };
}

/** Muda o tamanho de um bloco; fica no lugar quando cabe, senão vai para outro espaço livre. */
export function resizeBoardWidget(widgets: GadgetsWidgetPlacement[], id: string, w: number, h: number): boolean {
  const block = widgets.find((item) => item.id === id);
  if (!block) return false;
  const here = { col: Math.min(block.col, BOARD_COLS - w), row: Math.min(block.row, BOARD_ROWS - h), w, h };
  const rect = boardFits(widgets, here, id) ? here : findBoardSlot(widgets.filter((item) => item.id !== id), w, h);
  if (!rect) return false;
  Object.assign(block, rect);
  return true;
}

/** Monta o layout da placa a partir do celular: mesma ordem, tamanhos reduzidos para a grade 4×3. */
export function copyPhoneLayoutToBoard(
  phone: readonly GadgetsWidgetPlacement[],
): { widgets: GadgetsWidgetPlacement[]; skipped: number } {
  const widgets: GadgetsWidgetPlacement[] = [];
  let skipped = 0;
  for (const source of boardReadingOrder(phone)) {
    if (!BOARD_TYPES.includes(source.type)) {
      skipped += 1;
      continue;
    }
    const w = Math.max(1, Math.min(2, Math.round(source.w / 3)));
    const h = Math.max(1, Math.min(2, Math.round(source.h / 3)));
    const slot = findBoardSlot(widgets, w, h) ?? findBoardSlot(widgets, 1, 1);
    if (!slot) {
      skipped += 1;
      continue;
    }
    widgets.push({ ...source, options: { ...source.options }, ...slot });
  }
  return { widgets, skipped };
}

// ---------------------------------------------------------------- Teclas de atalho (igual a `esp32_board_keys` no Rust)

/** Colunas e quantidade máxima de teclas que cabem num cartão deste tamanho. */
export function boardKeyLayout(w: number, h: number): { columns: number; capacity: number } {
  if (h <= 1) {
    const columns = [1, 3, 4, 6][Math.max(1, Math.min(4, w)) - 1];
    return { columns, capacity: columns };
  }
  const columns = Math.max(1, Math.min(4, w));
  return { columns, capacity: Math.min(columns * h, 8) };
}

/** Atalhos que viram teclas num cartão, na ordem em que a placa os numera. */
export function boardKeys(block: GadgetsWidgetPlacement, shortcuts: readonly GadgetsShortcutConfig[]): GadgetsShortcutConfig[] {
  const { capacity } = boardKeyLayout(block.w, block.h);
  return controlShortcuts(block, shortcuts).slice(0, capacity);
}

// ---------------------------------------------------------------- Conteúdo dos cartões (igual a `board_card` no Rust)

const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro",
  "novembro", "dezembro"];
const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const MAX_ROWS = 5;

/** Linha de um jogo com as horas jogadas, quando a Steam informou. */
const gameRow = (title: string, minutes: number): BoardRow => ({ label: clamp(title, 30), value: 0, text: minutes > 0 ? hours(minutes) : "" });
const MAX_SAMPLES = 24;

const clamp = (value: string, max: number): string => [...value].slice(0, max).join("");
const percent = (value: number): number => Math.max(0, Math.min(100, Math.round(value)));
const share = (used: number, total: number): number => (total > 0 ? percent(Math.floor((used * 100) / total)) : 0);
const gigabytes = (mb: number): string => `${Math.floor(mb / 1024)},${Math.floor(((mb % 1024) * 10) / 1024)}`;
const rate = (kbps: number): string =>
  kbps >= 1024 ? `${Math.floor(kbps / 1024)},${Math.floor(((kbps % 1024) * 10) / 1024)} MB/s` : `${kbps} KB/s`;
/** Temperatura na unidade escolhida no Painel, ou `--°` sem leitura. */
const temperature = (value: number | null | undefined, unit: string | undefined): string =>
  value === null || value === undefined ? "--°" : formatWeatherTempValue(value, unit);

/** Métrica exibida por um bloco da placa. O Gráfico mostra a primeira série e, sem escolha, a rede. */
export function boardMetric(block: GadgetsWidgetPlacement): PanelMetric {
  const fallback = block.type === "chart" ? "net" : "cpu";
  return panelMetrics(block, fallback)[0] ?? fallback;
}

/** Nome da placa de vídeo sem o prefixo do fabricante, para sobrar espaço para o modelo. */
const shortGpuName = (name: string): string => clamp(name.replace(/^NVIDIA /, "").replace(/^GeForce /, ""), 40);

/** Cartão da placa de vídeo escolhida, ou da principal quando não há escolha. */
function gpuCard(card: BoardCard, snapshot: GadgetsHubSnapshot, block: GadgetsWidgetPlacement): void {
  metricCard(card, "gpu", snapshot, block.w);
  const picked = cardGpu(block.options, snapshot.system.gpus);
  if (!card.live || picked === undefined) return;
  card.value = picked ? `${picked.percent}%` : "Ausente";
  card.percent = picked ? percent(picked.percent) : null;
  card.samples = picked ? picked.history.slice(-MAX_SAMPLES).map(percent) : [];
  card.sub = shortGpuName(picked?.name ?? block.options?.gpu?.trim() ?? "");
  card.live = picked !== null;
}

function metricCard(card: BoardCard, metric: string, snapshot: GadgetsHubSnapshot, width: number): void {
  const sys = snapshot.system;
  card.kind = "chart";
  card.icon = metric;
  card.live = true;
  if (sys.collectedAtEpoch <= 0 || metric === "gputemp") {
    // Antes da primeira coleta, ou sem sensor, a placa informa a ausência em vez de mostrar zero.
    const labels: Record<string, string> = { cpu: "CPU", gpu: "GPU", gputemp: "GPU °C", ram: "MEMÓRIA", net: "REDE", battery: "BATERIA" };
    card.icon = metric === "gputemp" ? "gpu" : metric;
    card.label = labels[metric] ?? "CPU";
    card.value = "--";
    card.sub = metric === "gputemp" ? "Leitura indisponível" : "Aguardando o PC";
    card.live = false;
  } else if (metric === "gpu") {
    card.label = "GPU";
    card.value = `${sys.gpuPercent}%`;
    card.percent = percent(sys.gpuPercent);
    card.samples = sys.gpuHistory.slice(-MAX_SAMPLES).map(percent);
    card.sub = shortGpuName(sys.gpuName);
  } else if (metric === "ram") {
    card.label = "MEMÓRIA";
    card.value = `${sys.memoryUsedPercent}%`;
    card.percent = percent(sys.memoryUsedPercent);
    card.sub = `${gigabytes(sys.memoryUsedMb)} de ${gigabytes(sys.memoryTotalMb)} GB`;
    card.samples = (sys.memoryHistory ?? []).slice(-MAX_SAMPLES).map(percent);
  } else if (metric === "net") {
    card.label = "REDE";
    card.value = rate(sys.netRxKbps);
    card.sub = `Env. ${rate(sys.netTxKbps)}`;
    if (sys.pingOk && sys.pingMs !== null && width > 1) card.sub += ` · ${sys.pingMs} ms`;
    const window = sys.netHistoryKbps.slice(-MAX_SAMPLES);
    const peak = Math.max(1, ...window);
    card.samples = window.map((v) => share(v, peak));
  } else if (metric === "battery") {
    card.label = "BATERIA";
    card.value = sys.batteryPercent === null ? "--" : `${sys.batteryPercent}%`;
    card.percent = sys.batteryPercent === null ? null : percent(sys.batteryPercent);
    card.live = false;
  } else {
    card.icon = "cpu";
    card.label = "CPU";
    card.value = `${sys.cpuPercent}%`;
    card.percent = percent(sys.cpuPercent);
    card.samples = sys.cpuHistory.slice(-MAX_SAMPLES).map(percent);
    if (sys.cpuTempC !== null) card.sub = `${sys.cpuTempC}°C`;
  }
}

/** Conteúdo completo de um bloco, igual ao cartão que o PC envia para a placa. */
export function summarizeBoardBlock(
  snapshot: GadgetsHubSnapshot,
  block: GadgetsWidgetPlacement,
  clock: string,
  today: Date = new Date(),
): BoardCard {
  const sys = snapshot.system;
  const sig = snapshot.liveSignals;
  const card: BoardCard = {
    kind: "info", icon: "dot", label: clamp(block.title.toUpperCase(), 32), value: block.sub, sub: "", extra: "",
    percent: null, live: false, muted: false, art: "", pos: 0, dur: 0, rows: [], samples: [],
  };
  const steam = sig.steamRuntime;
  const game = steam?.activeGame;
  const narrow = block.w === 1;
  // Sem nada salvo, a parte aparece, como no celular.
  const shows = (name: string): boolean => block.options?.[name] !== "false";
  const year = today.getFullYear();
  const month = today.getMonth();
  const day = today.getDate();
  switch (block.type) {
    case "stat":
    case "chart": metricCard(card, boardMetric(block), snapshot, block.w); break;
    case "gpu": gpuCard(card, snapshot, block); break;
    case "clock": {
      card.kind = "time";
      card.icon = "clock";
      card.label = "AGORA";
      card.value = clock;
      const weekday = WEEKDAYS[today.getDay()];
      if (shows("date")) card.sub = narrow
        ? `${clamp(weekday, 3)}, ${day} ${clamp(MONTHS[month], 3)}`
        : `${weekday}, ${day} de ${MONTHS[month]}`;
      if (sig.weatherTempC != null && shows("weather")) card.extra = `${sig.weatherCity} · ${temperature(sig.weatherTempC, sig.weatherTemperatureUnit)}`;
      card.live = true;
      break;
    }
    case "calendar": {
      card.kind = "calendar";
      card.label = "CALENDÁRIO";
      const name = MONTHS[month].charAt(0).toUpperCase() + MONTHS[month].slice(1);
      card.value = narrow ? name : `${name} ${year}`;
      // Só o bloco grande desenha o mês; nos outros, o dia da semana é parte da data.
      if (shows("showTodayBadge") || narrow || block.h === 1) card.sub = WEEKDAYS[today.getDay()];
      card.rows = [{
        label: String(new Date(year, month, 1).getDay()), value: day, text: String(new Date(year, month + 1, 0).getDate()),
        ...(block.options?.startMonday === "true" ? { flags: 1 } : {}),
      }];
      break;
    }
    case "weather":
      card.kind = "weather";
      card.icon = sig.weatherCondition ?? "";
      card.label = sig.weatherCity ? sig.weatherCity.toUpperCase() : "CLIMA";
      card.value = temperature(sig.weatherTempC, sig.weatherTemperatureUnit);
      card.sub = sig.weatherLabel;
      if (sig.weatherHighTempC !== null && sig.weatherHighTempC !== undefined && shows("showHighLow")) {
        card.extra = `Máx ${temperature(sig.weatherHighTempC, sig.weatherTemperatureUnit)} · Mín ${temperature(sig.weatherLowTempC, sig.weatherTemperatureUnit)}`;
      }
      card.live = true;
      break;
    case "forecast":
      card.kind = "forecast";
      card.icon = sig.weatherCondition ?? "";
      card.label = sig.weatherCity ? sig.weatherCity.toUpperCase() : "PREVISÃO";
      {
        // Na previsão por dia, a temperatura é a máxima.
        const daily = block.options?.mode === "daily";
        const points = daily
          ? (sig.weatherDaily ?? []).map((d) => ({ label: d.dayLabel, celsius: d.tempMaxC, condition: d.condition }))
          : (sig.weatherHourly ?? []).map((h) => ({ label: h.timeLabel, celsius: h.temperatureC, condition: h.condition }));
        card.value = !points.length ? sig.weatherLabel : daily ? "Próximos dias" : "Próximas horas";
        card.rows = points.slice(0, MAX_ROWS)
          .map((p) => ({ label: clamp(p.label, 6), value: Number.parseInt(formatWeatherTempValue(p.celsius, sig.weatherTemperatureUnit), 10), text: p.condition }));
      }
      card.live = true;
      break;
    case "media": {
      if (game && !sig.musicPlaying && shows("showSteamGame")) {
        card.icon = "game";
        card.label = "STEAM";
        card.value = game.title;
        card.sub = `Jogando há ${Math.floor(game.sessionSec / 60)} min`;
        card.live = true;
        return card;
      }
      card.kind = "media";
      card.live = sig.musicPlaying;
      card.icon = card.live ? "eq" : "note";
      card.label = card.live ? (block.w > 2 ? "TOCANDO AGORA" : "TOCANDO") : "MÍDIA";
      const hasTrack = sig.musicPlaying || (sig.musicDurSec !== null && sig.musicDurSec !== undefined);
      card.value = hasTrack ? sig.musicTitle : "Nada tocando";
      if (hasTrack) {
        card.sub = sig.musicArtist;
        card.art = sig.musicArtworkDataUrl ?? "";
        card.pos = sig.musicPosSec ?? 0;
        card.dur = sig.musicDurSec ?? 0;
        card.pos = Math.min(card.pos, card.dur);
        const provider = (sig.musicProvider ?? "").trim();
        if (block.w > 1 && provider) card.label = provider.toUpperCase();
      }
      card.percent = percent(sys.audio.masterVolumePercent);
      card.muted = sys.audio.masterMuted;
      card.extra = sys.audio.defaultOutputName ?? "";
      break;
    }
    case "volume": {
      // Com um dispositivo escolhido, o cartão vira a barra dele, como na placa.
      if (block.options?.device?.trim()) {
        deckBoardCard({ block, snapshot, clock, today, card, metric: (c, metric) => metricCard(c, metric, snapshot, block.w) });
        break;
      }
      card.kind = "volume";
      card.label = narrow ? "VOLUME" : "VOLUME DO PC";
      const level = percent(sys.audio.masterVolumePercent);
      card.percent = level;
      card.muted = sys.audio.masterMuted;
      card.icon = card.muted ? "mute" : "volume";
      card.value = card.muted ? "Mudo" : `${level}%`;
      card.live = !card.muted;
      card.sub = sys.audio.defaultOutputName ?? "";
      break;
    }
    case "pomodoro": {
      card.kind = "timer";
      card.icon = "focus";
      const initial = /^\s*(\d+)\s+focus(?:\s*,|\s*$)/.exec(block.options?.sequence ?? "")?.[1] ?? block.options?.focus;
      const configured = /^\d+$/.test(initial ?? "") ? Number(initial) : 25;
      const left = sig.focusPhase === "ready" && !sig.focusIntention
        ? (configured >= 1 && configured <= 180 ? configured : 25) * 60 : sig.focusRemainingSec;
      card.value = `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;
      card.live = Boolean(sig.focusDeadlineMs);
      const states: Record<string, [string, string]> = {
        focusing: ["FOCO", "Toque para pausar"],
        paused: ["PAUSADO", "Toque para continuar"],
        break: ["PAUSA", card.live ? "Toque para suspender" : "Toque para continuar"],
        long_break: ["PAUSA LONGA", card.live ? "Toque para suspender" : "Toque para continuar"],
      };
      const [label, hint] = states[sig.focusPhase] ?? [narrow ? "FOCO" : "POMODORO", "Toque para começar"];
      card.label = label;
      card.sub = sig.focusIntention || hint;
      card.extra = sig.ritualTotal > 0 ? `${sig.ritualDone} de ${sig.ritualTotal} hoje` : "";
      if (sig.focusPhase !== "ready") {
        const total = sig.focusTotalSec ?? left;
        card.percent = share(total - left, total);
      }
      break;
    }
    case "shortcuts":
    case "button":
    case "app-dock":
    case "hotkeys":
    case "macro-pad":
    case "project-launcher": {
      card.kind = "keys";
      const keys = boardKeys(block, snapshot.config.shortcuts);
      card.value = keys.length ? "" : narrow ? "Sem atalhos" : snapshot.config.shortcuts.length ? "Nenhum serve para este cartão" : "Cadastre em Atalhos, no PC";
      card.rows = keys.map((s) => ({
        label: clamp(s.label, 20), value: s.active ? 1 : 0,
        text: /^#[0-9a-f]{6}$/i.test(s.color) ? s.color : "#7DC8FF",
      }));
      break;
    }
    case "sessions": {
      card.kind = "list";
      card.icon = "agents";
      card.label = narrow ? "AGENTES" : "AGENTES LOCAIS";
      const sessions = cardSessions(block.options, sig.aiSessions);
      const count = (state: string): number => sessions.filter((item) => item.state === state).length;
      const whole = sessions.length === (sig.aiSessions ?? []).length;
      const [working, waiting] = whole ? [sig.devWorkingAgents, sig.devWaitingAgents] : [count("working"), count("waiting")];
      card.value = sessions.length === 0 ? "Nenhuma sessão" : sessions.length === 1 ? "1 sessão" : `${sessions.length} sessões`;
      card.sub = narrow
        ? `${working} ativas · ${waiting} esp.`
        : `${working} trabalhando · ${waiting} esperando`;
      card.rows = sessions.slice(0, MAX_ROWS).map((x) => ({
        label: clamp(`${x.clientLabel} · ${x.projectLabel}`, 26), value: 0, text: clamp(x.stateLabel, 14),
      }));
      card.live = sig.devWorkingAgents > 0;
      break;
    }
    case "quotas":
    case "quotaring":
    case "codexbar": {
      card.kind = "quotas";
      card.label = "COTAS DE IA";
      card.value = "Uso por provedor";
      const remaining = snapshot.config.general.ai.quotaDisplay !== "used";
      card.sub = remaining ? "restante" : "usado";
      const single = block.type === "quotaring";
      const wanted = chosenAiProviders(single ? block.options?.provider : block.options?.providers);
      const limit = single ? Number(block.options?.limit ?? 0) || 0 : 0;
      card.rows = (sig.aiQuotas ?? []).filter((q) => (!wanted.length || wanted.includes(q.provider)) && q.windows[limit])
        .slice(0, single ? 1 : 3).map((q) => ({
          label: clamp(q.title, 12),
          value: percent(remaining ? q.windows[limit].remainingPercent : q.windows[limit].usedPercent),
          text: clamp(q.windows[limit].label, 10),
        }));
      if (!card.rows.length) {
        card.kind = "info";
        card.value = "Sem cotas";
        card.sub = "Ajuste em Geral, IA & Hooks";
      }
      break;
    }
    case "meters": {
      card.kind = "meters";
      card.label = narrow ? "PC" : "COMPUTADOR";
      card.value = "Memória e discos";
      const shown = cardMeters(block.options, sys);
      card.rows = shown.ram ? [{ label: "RAM", value: percent(sys.memoryUsedPercent), text: "" }] : [];
      if (shown.vram) {
        card.rows.push({ label: "VRAM", value: share(sys.gpuVramUsedMb, sys.gpuVramTotalMb), text: "" });
      }
      card.rows.push(...shown.disks.slice(0, MAX_ROWS - card.rows.length)
        .map((d) => ({ label: clamp(d.mount, 8), value: percent(d.usedPercent), text: "" })));
      if (!card.rows.length) {
        card.kind = "info";
        card.value = "Sem leitura";
        card.sub = "O item escolhido não está conectado";
      }
      break;
    }
    case "steam-playing": {
      const recent = steam?.recentGames ?? [];
      const idle = block.options?.idleBehavior?.trim();
      // Nos blocos baixos e estreitos só cabe a primeira parte da frase.
      const roomy = block.w > 2 || (block.w > 1 && block.h > 1);
      const total = (minutes: number): string[] => (roomy && minutes > 0 && shows("showPlaytime") ? [`${hours(minutes)} no total`] : []);
      card.icon = "game";
      card.label = "STEAM";
      if (game) {
        card.value = game.title;
        card.sub = [...(shows("showSessionTimer") ? [`Jogando há ${sessionText(game.sessionSec)}`] : []), ...total(game.playtimeMinutes)].join(" · ") || "Jogando agora";
        card.live = true;
      } else if (idle === "waiting") {
        card.value = "Nenhum jogo aberto";
        card.sub = narrow ? "Aguardando" : "Aguardando a próxima partida";
      } else if (idle === "launcher" && block.h > 1 && recent.length) {
        card.kind = "list";
        card.value = "Últimos jogos";
        card.rows = recent.slice(0, 3).map((item) => gameRow(item.title, shows("showPlaytime") ? item.playtimeMinutes : 0));
      } else if (recent.length) {
        card.value = recent[0].title;
        card.sub = ["Último jogado", ...total(recent[0].playtimeMinutes)].join(" · ");
      } else {
        card.value = "Sem jogo ativo";
      }
      break;
    }
    case "steam-library":
      card.icon = "library";
      card.label = "STEAM";
      card.value = `${steam?.installedCount ?? 0} jogos`;
      card.sub = narrow ? "Instalados" : "Instalados neste PC";
      // Os blocos de duas linhas têm espaço para os nomes.
      if (block.h > 1 && steam?.installedCount) {
        card.kind = "list";
        card.rows = libraryGames(block.options, steam.recentGames).slice(0, MAX_ROWS).map((item) => gameRow(item.title, item.playtimeMinutes));
        if (!card.rows.length) card.sub = "Nenhum favorito recente";
      }
      break;
    // Control Deck e cartões de leitura ficam em outro módulo (espelho de `esp32_board_deck.rs`).
    default:
      deckBoardCard({ block, snapshot, clock, today, card, metric: (c, metric) => metricCard(c, metric, snapshot, block.w) });
  }
  // O título escolhido no Painel vale para qualquer cartão que o ofereça.
  const title = block.options?.title?.trim();
  if (title) {
    const count = taskCount(block, snapshot);
    card.label = count ? `${clamp(title.toUpperCase(), 24)} ${count}` : title.toUpperCase();
  }
  card.label = clamp(card.label, 32);
  card.value = clamp(card.value, 48);
  card.sub = clamp(card.sub, 48);
  card.extra = clamp(card.extra, 32);
  return card;
}

/** Tamanho na grade 4×3 da placa para um widget escolhido na grade 12×6 do celular. */
export function boardSizeFor(w: number, h: number): { w: number; h: number } {
  return { w: Math.max(1, Math.min(BOARD_COLS, Math.round(w / 3))), h: Math.max(1, Math.min(BOARD_ROWS, Math.round(h / 2))) };
}

/** Prévia do Mapa de widgets em ESP32-S3: o cartão exatamente como a placa desenha. */
export function renderBoardCatalogPreviewHtml(
  snapshot: GadgetsHubSnapshot,
  block: GadgetsWidgetPlacement,
  clock: string,
): string {
  if (!BOARD_TYPES.includes(block.type)) {
    return `<div class="gh-board-catalog-none"><strong>Ainda não funciona na placa</strong><p>Este widget depende de um conector externo ou de um estado salvo (OBS, Discord, Home Assistant, agenda, cronômetros, contadores...) que o app ainda não tem, então não há o que mostrar na placa. Ele continua disponível no celular e no notch.</p></div>`;
  }
  const size = boardSizeFor(block.w, block.h);
  const inner = renderBoardTileInner(summarizeBoardBlock(snapshot, { ...block, ...size }, clock), size.w, size.h, block.id);
  // Só o cartão, ampliado, na mesma proporção que ocupa na tela 480×320.
  const width = size.w * 116 - 6;
  const height = size.h * 77 - 5;
  return `<div class="gh-board-catalog"><div class="gh-board-catalog-card" style="width:${Math.round(width * 1.5)}px; aspect-ratio:${width} / ${height};">${inner}</div></div>`;
}

/** Situação da conexão PC × placa, pela última entrega de dados. */
export function esp32Link(snapshot: GadgetsHubSnapshot, nowSec: number): { connected: boolean; target: string; transport: string } {
  const bridges = snapshot.deviceBridges;
  const sent = bridges.esp32LastSyncStatus === "sent" && bridges.esp32LastSyncEpoch !== null;
  // Com porta escolhida o PC reenvia a cada ~1,5 s; se os envios param, a placa saiu.
  const heartbeat = bridges.esp32LastTransport === "serial" && snapshot.config.general.connection.esp32SerialPort !== "";
  const connected = sent && (!heartbeat || nowSec - (bridges.esp32LastSyncEpoch ?? 0) <= 12);
  return { connected, target: bridges.esp32LastTarget, transport: bridges.esp32LastTransport };
}

/** Dados para desenhar a área da placa. */
export interface BoardStageModel {
  snapshot: GadgetsHubSnapshot;
  /** Página da placa aberta, ou `null` quando nenhuma foi criada. */
  page: GadgetsBoardPage | null;
  selectedId: string;
  editable: boolean;
  connected: boolean;
  target: string;
  connecting: boolean;
  clock: string;
  /** Nome da página do celular que pode ser copiada como primeira página, ou vazio. */
  phonePageName: string;
}

/** Aviso com a escolha da porta, mostrado enquanto não há conexão com a placa. */
function renderBoardConnectHtml(m: BoardStageModel): string {
  const ports = m.snapshot.deviceBridges.serialPorts;
  const chosen = m.snapshot.config.general.connection.esp32SerialPort;
  return `
    <div class="gh-board-connect">
      <strong>Conecte a placa para montar as telas</strong>
      <p>Ligue a placa ESP32 ao PC com o cabo USB, escolha a porta e clique em Conectar. Nesta versão do firmware, a placa recebe os dados pelo USB.</p>
      <div class="gh-board-connect-row">
        <select class="gh-input" id="gh-sel-board-port" aria-label="Porta da placa" ${ports.length ? "" : "disabled"}>
          ${ports.length
            ? ports.map((p) => `<option value="${escapeHubHtml(p.portName)}" ${p.portName === chosen ? "selected" : ""}>${escapeHubHtml(p.portName)}</option>`).join("")
            : "<option value=''>Nenhuma porta encontrada</option>"}
        </select>
        <button type="button" class="gh-btn is-sm is-mint" id="gh-btn-board-connect" ${ports.length && !m.connecting ? "" : "disabled"}>${m.connecting ? "Conectando…" : "Conectar"}</button>
        <button type="button" class="gh-btn is-sm" id="gh-btn-board-rescan">Procurar de novo</button>
      </div>
    </div>
  `;
}

/** Convite para criar a primeira página da placa. */
function renderBoardNoPageHtml(m: BoardStageModel): string {
  const copy = m.phonePageName
    ? `<button type="button" class="gh-btn is-sm" id="gh-btn-board-copy">Copiar "${escapeHubHtml(m.phonePageName)}" do celular</button>`
    : "";
  return `
    <div class="gh-board-connect">
      <strong>Nenhuma página para a placa ainda</strong>
      <p>As telas da placa são separadas das do celular. Crie uma página e adicione os widgets na aba Adicionar.</p>
      <div class="gh-board-connect-row">
        <button type="button" class="gh-btn is-sm is-mint" id="gh-btn-board-first-page">Criar página</button>
        ${copy}
      </div>
    </div>
  `;
}

/** Tela 480×320 com a página da placa, ou o aviso de conexão. */
export function renderBoardStageHtml(m: BoardStageModel): string {
  if (!m.connected) return renderBoardConnectHtml(m);
  const page = m.page;
  if (!page) return renderBoardNoPageHtml(m);
  const own = boardWidgetsOf(page);
  const pages = m.snapshot.config.boardPages ?? [];
  const cells: string[] = [];
  if (m.editable) {
    for (let row = 0; row < BOARD_ROWS; row += 1) {
      for (let col = 0; col < BOARD_COLS; col += 1) {
        if (boardFits(own, { col, row, w: 1, h: 1 })) {
          cells.push(`<span class="gh-board-cell" style="grid-column:${col + 1}; grid-row:${row + 1};"></span>`);
        }
      }
    }
  }
  const tiles = own.map((block) => {
    const id = escapeHubHtml(block.id);
    const inner = renderBoardTileInner(summarizeBoardBlock(m.snapshot, block, m.clock), block.w, block.h, block.id);
    const style = `grid-column:${block.col + 1} / span ${block.w}; grid-row:${block.row + 1} / span ${block.h};`;
    return m.editable
      ? `<div role="button" tabindex="0" class="gh-board-tile ${m.selectedId === block.id ? "is-selected" : ""}" data-gh-bwid="${id}" aria-pressed="${m.selectedId === block.id}" aria-label="${escapeHubHtml(block.title)}, ${block.w} de largura por ${block.h} de altura" style="${style}">${inner}<span class="gh-board-resize" data-gh-bresize="${id}" title="Arraste para mudar o tamanho" aria-hidden="true"></span></div>`
      : `<div class="gh-board-tile" style="${style}">${inner}</div>`;
  }).join("");
  const empty = own.length === 0
    ? `<div class="gh-board-empty">Página vazia. Abra a aba Adicionar e escolha os widgets.</div>`
    : "";
  return `
    <div class="gh-board-bezel">
      <div class="gh-board-screen">
        <strong class="gh-board-title">${pageLabelHtml(page.icon, page.name).replace("gh-pg-lbl", "gh-board-title-txt").replace("gh-pg-ico", "gh-board-title-ico")}</strong>
        <span class="gh-board-dots" aria-hidden="true">${pages.length > 1 ? pages.map((p) => `<i class="${p.id === page.id ? "is-on" : ""}"></i>`).join("") : ""}</span>
        <span class="gh-board-clock">${escapeHubHtml(m.clock)}</span>
        <div class="gh-board-grid ${m.editable ? "is-editable" : ""} ${own.length ? "" : "is-empty"}" id="gh-board-grid">${cells.join("")}${tiles}${empty}</div>
        <div class="gh-board-dock" aria-hidden="true"><span>Lago</span><span>Pet</span><span class="is-on">Do PC</span></div>
      </div>
    </div>
  `;
}

/** Barra de ações sob a tela da placa. */
export function renderBoardActionsHtml(m: BoardStageModel): string {
  if (!m.connected || !m.page) return "";
  return `
    <div class="gh-board-actions">
      <span class="gh-board-link">● Placa conectada${m.target ? ` (${escapeHubHtml(m.target)})` : ""}</span>
      <button type="button" class="gh-btn is-sm is-mint" id="gh-btn-board-send">Mostrar na placa</button>
    </div>
  `;
}

/** Aba "Bloco" da placa. */
export function renderBoardBlockTabHtml(
  selected: GadgetsWidgetPlacement | null,
  shortcuts: readonly GadgetsShortcutConfig[] = [],
  snapshot?: GadgetsHubSnapshot,
): string {
  if (!selected) {
    return '<p class="gh-sc-hint">Clique em um widget da tela para mudar o tamanho, ou abra a aba <b>Adicionar</b>.</p>';
  }
  const def = GADGETS_WIDGET_CATALOG.find((item) => item.type === selected.type);
  const spec = boardOptionSpec(selected.type);
  const metrics = selected.type === "gauge" ? BOARD_METRICS.filter(([value]) => value !== "net") : BOARD_METRICS;
  const metric = ["stat", "gauge", "chart"].includes(selected.type)
    ? `<label class="gh-pgh-card"><span class="gh-pgh-title">O que mostrar</span><select class="gh-input" id="gh-sel-board-metric">${metrics.map(([value, label]) =>
        `<option value="${value}" ${boardMetric(selected) === value ? "selected" : ""}>${label}</option>`).join("")}</select></label>`
    : "";
  const sort = selected.type === "topprocs" || selected.type === "processes"
    ? `<label class="gh-pgh-card"><span class="gh-pgh-title">Ordenar por</span><select class="gh-input" id="gh-sel-board-sort">${[["cpu", "Uso de CPU (%)"], ["ram", "Memória (MB)"]].map(([value, label]) =>
        `<option value="${value}" ${savedProcessSort(selected) === value ? "selected" : ""}>${label}</option>`).join("")}</select></label>`
    : "";
  const key = selected.type === "button" && shortcuts.length
    ? `<label class="gh-pgh-card"><span class="gh-pgh-title">Qual atalho o botão aciona</span><select class="gh-input" id="gh-sel-board-shortcut">${shortcuts.map((s) =>
        `<option value="${escapeHubHtml(s.id)}" ${boardKeys(selected, shortcuts)[0]?.id === s.id ? "selected" : ""}>${escapeHubHtml(s.label)}</option>`).join("")}</select></label>`
    : "";
  // Com uma linha de altura, as teclas ocupam o cartão inteiro e não sobra lugar para o título.
  const hiddenTitle = Boolean(snapshot && selected.h === 1 && selected.options?.title?.trim() && spec?.options.some((opt) => opt.key === "title")
    && summarizeBoardBlock(snapshot, selected, "12:00").kind === "keys");
  const keysHint = `${KEY_TYPES.includes(selected.type) ? '<p class="gh-sc-hint">Na placa, tocar numa tecla aciona o atalho no PC.</p>'
    : selected.type === "checklist" ? '<p class="gh-sc-hint">Na placa, tocar em uma tarefa marca ou desmarca.</p>' : ""
  }${hiddenTitle ? '<p class="gh-sc-hint">Com altura 1, as teclas ocupam o cartão e o título não aparece.</p>' : ""}`;
  return `
    <div class="gh-blk-title"><span class="gh-add-ico" aria-hidden="true">${getWidgetSvgIcon(selected.type)}</span><strong>${escapeHubHtml(selected.title)}</strong></div>
    <p class="gh-sc-hint">${escapeHubHtml(def ? def.desc : selected.sub)}</p>
    ${renderPanelManual(selected.type)}
    <span class="gh-pgh-title">Tamanho</span>
    <div class="gh-blk-sizes" role="group" aria-label="Tamanho do bloco">${BOARD_SIZES.map((s) => {
      const on = s.w === selected.w && s.h === selected.h;
      return `<button type="button" class="gh-btn is-sm ${on ? "is-mint" : ""}" data-gh-bsize="${s.id}" aria-pressed="${on}">${s.label}</button>`;
    }).join("")}</div>
    <span class="gh-pgh-help">Largura</span>
    <div class="gh-blk-sizes" role="group" aria-label="Largura do bloco">${[1, 2, 3, 4].map((n) =>
      `<button type="button" class="gh-btn is-sm ${selected.w === n ? "is-mint" : ""}" data-gh-bw="${n}" aria-pressed="${selected.w === n}">${n}</button>`).join("")}</div>
    <span class="gh-pgh-help">Altura</span>
    <div class="gh-blk-sizes" role="group" aria-label="Altura do bloco">${[1, 2, 3].map((n) =>
      `<button type="button" class="gh-btn is-sm ${selected.h === n ? "is-mint" : ""}" data-gh-bh="${n}" aria-pressed="${selected.h === n}">${n}</button>`).join("")}</div>
    <span class="gh-pgh-help">Arraste o bloco para mudar de lugar, ou puxe o canto de baixo para mudar o tamanho.</span>
    ${metric}
    ${sort}
    ${key}
    ${snapshot ? renderCardSetupHtml(selected, snapshot) : ""}
    ${spec && snapshot ? `<div class="gh-pgh-card" id="gh-board-options">${renderWidgetOptionsEditorHtml(selected, spec, snapshot)}</div>` : ""}
    ${keysHint}
    <div class="gh-blk-actions">
      <button type="button" class="gh-btn is-sm" id="gh-btn-board-dup">Fazer uma cópia</button>
      <button type="button" class="gh-btn is-sm is-red" id="gh-btn-board-rem">Remover</button>
    </div>
  `;
}

/** Aba "Página" da placa: nome, ordem e exclusão (as páginas do celular não são tocadas). */
export function renderBoardPageTabHtml(
  page: GadgetsBoardPage | null,
  index: number,
  total: number,
  confirmRemove: boolean,
  iconPickerOpen = false,
): string {
  if (!page) return '<p class="gh-sc-hint">Crie uma página da placa para dar nome e organizar.</p>';
  const shown = splitPageName(page.name, page.icon);
  return `
    <div class="gh-pgh-top">
      <button type="button" class="gh-pgh-icon" id="gh-btn-page-icon" aria-expanded="${iconPickerOpen}" title="Trocar o ícone da página">
        <span aria-hidden="true">${escapeHubHtml(shown.icon || "◻")}</span><small>Ícone ▾</small>
      </button>
      <label class="gh-pgh-name">
        <span class="gh-pgh-help">Nome da página</span>
        <input type="text" class="gh-input gh-pg-name-input" id="gh-inp-page-name" maxlength="48" value="${escapeHubHtml(shown.name)}" />
      </label>
    </div>
    ${iconPickerOpen ? renderPageIconPickerHtml(shown.icon) : ""}
    <p class="gh-sc-hint">Esta página existe só na placa. Mudar aqui não altera a tela do celular. A placa desenha um ícone parecido com o emoji escolhido.</p>
    <div class="gh-pgh-group" role="group" aria-label="Ordem na placa">
      <span class="gh-pgh-title">Posição ${index + 1} de ${total}</span>
      <div class="gh-blk-sizes">
        <button type="button" class="gh-btn is-sm" id="gh-btn-board-page-left" ${index > 0 ? "" : "disabled"}>Mover para antes</button>
        <button type="button" class="gh-btn is-sm" id="gh-btn-board-page-right" ${index < total - 1 ? "" : "disabled"}>Mover para depois</button>
      </div>
    </div>
    <div class="gh-blk-actions">
      <button type="button" class="gh-btn is-sm" id="gh-btn-board-page-dup" ${total < BOARD_MAX_PAGES ? "" : "disabled"}>Duplicar página</button>
      <button type="button" class="gh-btn is-sm is-red" id="gh-btn-board-page-rem">${confirmRemove ? "Clique de novo para apagar" : "Apagar página"}</button>
    </div>
  `;
}

/** Faixa com as páginas da placa (só elas; as do celular ficam na aba Celular). */
function renderBoardPagesDockHtml(m: BoardStageModel): string {
  const pages = m.snapshot.config.boardPages ?? [];
  const full = pages.length >= BOARD_MAX_PAGES;
  const why = !m.connected ? "Conecte a placa para criar páginas" : full ? `A placa guarda até ${BOARD_MAX_PAGES} páginas` : "Nova página da placa";
  const arrow = (id: string, label: string, path: string): string =>
    `<button type="button" class="gh-dock-nav-btn" id="${id}" aria-label="${label}" title="${label}"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="${path}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`;
  const items = pages.map((p) => {
    const count = boardWidgetsOf(p).length;
    const label = splitPageName(p.name, p.icon);
    return `<button type="button" role="listitem" class="gh-page-item" data-gh-board-page="${escapeHubHtml(p.id)}" aria-pressed="${p.id === m.page?.id}" title="${escapeHubHtml(`${label.icon} ${label.name}`.trim())} · ${count} widgets · arraste para mudar a ordem">${pageLabelHtml(p.icon, p.name)}</button>`;
  }).join("");
  return `
    <div class="gh-pages-dock gh-card" aria-label="Páginas da placa ESP32">
      ${arrow("gh-btn-pages-prev", "Rolar páginas para a esquerda", "M10 3.5L5.5 8 10 12.5")}
      <div class="gh-pages-track" role="list">${items || '<span class="gh-sc-hint">Nenhuma página da placa ainda.</span>'}</div>
      ${arrow("gh-btn-pages-next", "Rolar páginas para a direita", "M6 3.5L10.5 8 6 12.5")}
      <button type="button" class="gh-btn is-sm gh-pages-new-btn" id="gh-btn-board-new-page" title="${why}" ${m.connected && !full ? "" : "disabled"}>+ Nova página</button>
    </div>
  `;
}

/** Dados da área "Páginas" quando a tela escolhida é a placa. */
export interface BoardSectionModel extends BoardStageModel {
  /** Abas do painel lateral e conteúdo da aba Adicionar, montados pelo módulo. */
  sideTab: "add" | "block" | "page";
  sideTabsHtml: string;
  addTabHtml: string;
  confirmRemovePage: boolean;
  /** Seletor de ícone da página aberto. */
  iconPickerOpen: boolean;
}

/** Área completa da placa: páginas dela, tela 480×320 e painel lateral. */
export function renderBoardSectionHtml(m: BoardSectionModel): string {
  const pages = m.snapshot.config.boardPages ?? [];
  const index = pages.findIndex((p) => p.id === m.page?.id);
  const selected = boardWidgetsOf(m.page).find((w) => w.id === m.selectedId) ?? null;
  let side: string;
  if (!m.connected) side = '<p class="gh-sc-hint">Conecte a placa ao PC para montar as telas dela.</p>';
  else if (!m.page) side = '<p class="gh-sc-hint">Crie uma página da placa para começar a adicionar widgets.</p>';
  else if (m.sideTab === "add") side = m.addTabHtml;
  else if (m.sideTab === "page") side = renderBoardPageTabHtml(m.page, index, pages.length, m.confirmRemovePage, m.iconPickerOpen);
  else side = renderBoardBlockTabHtml(selected, m.snapshot.config.shortcuts, m.snapshot);
  const sideKey = `esp32:${m.sideTab}:${m.page?.id ?? ""}:${m.sideTab === "block" ? m.selectedId : ""}`;
  return `
    ${renderBoardPagesDockHtml(m)}
    <div class="gh-studio">
      <div class="gh-card gh-studio-stage">
        <div class="gh-stage-head">
          <h3 class="gh-stage-name">${m.page && splitPageName(m.page.name, m.page.icon).icon ? `<span class="gh-stage-ico" aria-hidden="true">${escapeHubHtml(splitPageName(m.page.name, m.page.icon).icon)}</span> ` : ""}<span id="gh-stage-name-lbl">${escapeHubHtml(m.page ? splitPageName(m.page.name, m.page.icon).name : "Placa ESP32")}</span></h3>
          <div class="gh-seg-group gh-pgh-device" role="group" aria-label="Qual tela editar">
            <button type="button" class="gh-seg-btn" id="gh-btn-dev-android" aria-pressed="false">Celular</button>
            <button type="button" class="gh-seg-btn" id="gh-btn-dev-esp32" aria-pressed="true">Placa ESP32</button>
          </div>
          <div class="gh-seg-group gh-pgh-mode">
            <button type="button" class="gh-seg-btn" id="gh-btn-mode-layout" aria-pressed="${m.editable}">Editar blocos</button>
            <button type="button" class="gh-seg-btn" id="gh-btn-mode-preview" aria-pressed="${!m.editable}">Ver como fica</button>
          </div>
        </div>
        <div class="gh-studio-canvas" data-gh-canvas="board">${renderBoardStageHtml(m)}</div>
        ${renderBoardActionsHtml(m)}
        <p class="gh-studio-hint">${m.connected
          ? "As mudanças chegam na placa depois de salvar. Clique em uma página acima para mostrá-la na placa."
          : "As telas da placa só são montadas com ela conectada ao PC."}</p>
      </div>
      <aside class="gh-card gh-studio-side" aria-label="Editar a página da placa">
        ${m.sideTabsHtml}
        <div class="gh-side-body ${m.sideTab === "add" ? "is-add" : ""} ${m.sideTab === "block" ? "gh-board-block" : ""}" data-gh-side-key="${escapeHubHtml(sideKey)}">
          ${side}
        </div>
      </aside>
    </div>
  `;
}
