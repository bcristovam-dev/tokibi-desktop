import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { parseMediaSnapshot, type TopNotchMediaSnapshot } from "../notch-media";
import type { WeatherConditionKind } from "../state/weather";
import { listenWeatherPlace, readWeatherPlace } from "../services/weather";
import { localDay, readTasks, subscribeTasks, type TaskItem } from "./tasks-store";
import { subscribeCurrency } from "./currency-rates";
import { AGENDA_LOADING, parseAgenda, sampleEvent, type AgendaState } from "./agenda";

/** Amostra de desempenho enviada pelo Core (a mesma dos cartões do Notch). */
export interface Metrics {
  /** Uso de CPU, de 0 a 100. */
  cpu: number;
  /** Uso de GPU, de 0 a 100, ou `null` sem GPU identificada. */
  gpu: number | null;
  /** Memória em uso, em MiB. */
  ramMib: number;
  /** Memória total, em MiB, ou `null` enquanto o Core não informa. */
  ramTotalMib: number | null;
  /** Download atual, em KiB/s. */
  rxKib: number;
  /** Últimos downloads lidos (KiB/s), do mais antigo ao mais novo, para o gráfico da Rede. */
  rxHistory: number[];
  /** Envio atual, em KiB/s. */
  txKib: number;
  /** Carga da bateria de 0 a 100, ou `null` em computador sem bateria. */
  batteryPercent: number | null;
  /** `true` enquanto a bateria carrega. */
  batteryCharging: boolean;
}

/** Um ponto da previsão, já com a condição convertida para o desenho do app. */
export interface WeatherPoint {
  /** Horário local da cidade (`AAAA-MM-DDTHH:MM`). */
  time: string;
  kind: WeatherConditionKind;
  /** Temperatura na unidade escolhida no app (máxima, no caso de dias). */
  temperature: number | null;
  /** Mínima do dia, quando o ponto é diário. */
  low: number | null;
}

/** Previsão pronta para os widgets de clima. */
export interface WeatherView {
  city: string;
  now: WeatherPoint;
  humidity: number | null;
  rain: number | null;
  wind: number | null;
  sunrise: string | null;
  sunset: string | null;
  /** Sensação térmica agora. */
  feels: number | null;
  /** Índice UV máximo do dia. */
  uv: number | null;
  hourly: WeatherPoint[];
  /** As próximas 9 horas (a atual primeiro, `time` como `HH:MM`): o cartão "Clima agora" mostra uma a cada duas. */
  ahead: WeatherPoint[];
  daily: WeatherPoint[];
}

/** Janela de consumo do Claude (5 horas, semanal). */
export interface HubQuotaWindow {
  id: string;
  label: string;
  /** Percentual já consumido, de 0 a 100. */
  usedPercent: number;
  /** Instante UNIX, em segundos, em que a janela renova; `null` se não informado. */
  resetsAt: number | null;
}

/** Limites do Claude lidos do Hub dos Gadgets. */
export interface HubClaude {
  /** Estado da leitura: `ready`, `needs_auth`, `stale`, `unavailable` ou `disabled`. */
  status: string;
  /** O que falta para a leitura funcionar, como o Core explica; vazio quando está tudo certo. */
  note: string;
  plan: string;
  /** Tokens da última sessão. */
  sessionTokens: number;
  windows: HubQuotaWindow[];
}

/** Pull request resumido. */
export interface HubPr {
  repo: string;
  number: number;
  title: string;
  /** Estado dos checks: `passing`, `failing`, `pending` ou `unknown`. */
  ci: "passing" | "failing" | "pending" | "unknown";
}

/** Resumo do GitHub lido do Hub dos Gadgets. */
export interface HubGithub {
  /** Estado da leitura: `ready`, `needs_auth`, `unavailable` ou `disabled`. */
  status: string;
  /** O que falta para a leitura funcionar, como o Core explica; vazio quando está tudo certo. */
  note: string;
  reviewRequested: number;
  openPrs: number;
  reviewRequests: HubPr[];
  myPrs: HubPr[];
}

/** Volume local com a ocupação já em GB. */
export interface HubDisk {
  mount: string;
  label: string;
  usedGb: number;
  totalGb: number;
  usedPercent: number;
}

/** Tudo o que Limites do Claude, Pull requests, Esperando você e Armazenamento leem do Core. */
export interface HubGlance {
  claude: HubClaude | null;
  github: HubGithub;
  disks: HubDisk[];
}

/** Item aberto recentemente, como o Core o lista (só nome e hora, nunca o caminho). */
export interface RecentFile {
  /** Nome mostrado, sem a extensão `.lnk` do atalho do Windows. */
  name: string;
  /** Instante da última abertura, em milissegundos desde 1970. */
  modifiedMs: number;
}

/** Item do histórico da área de transferência: número do Core, prévia curta e idade (nunca o texto inteiro). */
export interface ClipItem {
  id: number;
  preview: string;
  ageSecs: number;
}

/** Histórico da área de transferência como o Core o entrega. */
export interface ClipState {
  /** `true` se o usuário pausou o registro. */
  paused: boolean;
  items: ClipItem[];
}

/** Calendário de contribuições do GitHub como o Core o entrega. */
export interface ContribState {
  /** `loading` antes da primeira resposta; depois `ok`, `disabled`, `needs_auth` ou `unavailable`. */
  status: "loading" | "ok" | "disabled" | "needs_auth" | "unavailable";
  /** Contagem por dia, semana a semana (da mais antiga à mais nova). */
  weeks: number[][];
}

/** Estado da previsão: sem cidade conhecida, carregando, pronta ou com falha de rede. */
export type WeatherState =
  | { phase: "no-city" }
  | { phase: "loading"; view?: WeatherView }
  | { phase: "ready"; view: WeatherView }
  | { phase: "error"; view?: WeatherView };

/** Fontes de dados que os widgets leem; cada uma só trabalha enquanto houver widget que a use. */
export type FeedKind = "metrics" | "weather" | "media" | "hub" | "recent" | "shots" | "clip" | "tasks" | "rates" | "contrib" | "agenda";

/** Ações de transporte aceitas pelo Core. */
export type MediaAction = "play_pause" | "previous" | "next";

/** Contrato que os widgets usam para ler dados, sem saber se são reais ou de exemplo. */
export interface Feeds {
  metrics(): Metrics | null;
  weather(): WeatherState;
  media(): TopNotchMediaSnapshot | undefined;
  /** Resumo de IA, GitHub e discos, ou `null` antes da primeira leitura. */
  hub(): HubGlance | null;
  /** Arquivos abertos recentemente, do mais novo ao mais antigo (vazio antes da primeira leitura). */
  recent(): RecentFile[];
  /** Capturas de tela recentes, da mais nova à mais antiga (vazio antes da primeira leitura). */
  shots(): RecentFile[];
  /** Histórico curto da área de transferência (só prévias); vazio antes da primeira leitura. */
  clip(): ClipState;
  /** Tarefas da página Rotinas (todas); vazio antes da primeira leitura. */
  tasks(): TaskItem[];
  /** Compromissos dos calendários ligados em Conexões. */
  agenda(): AgendaState;
  /** Contribuições do GitHub (só contagens por dia). */
  contrib(): ContribState;
  /**
   * Passa a receber avisos de mudança de uma fonte e liga a coleta dela se for o primeiro interessado.
   * @param kind Fonte desejada.
   * @param listener Chamado depois de cada atualização.
   * @returns Função que cancela a assinatura e desliga a coleta quando ninguém mais usa a fonte.
   */
  subscribe(kind: FeedKind, listener: () => void): () => void;
  /** Envia play/pausa, anterior ou próxima à sessão de mídia do Windows. */
  control(action: MediaAction): void;
}

/** Intervalo entre leituras de métricas, em ms; o Core já guarda a amostra em memória. */
const METRICS_INTERVAL = 4_000;
/** Quantas leituras de download o gráfico da Rede guarda. */
const RX_HISTORY_LENGTH = 20;
/** Intervalo entre leituras do resumo de IA, GitHub e discos, em ms; o Core só devolve o que já tem em cache. */
const HUB_INTERVAL = 15_000;
/** Intervalo entre leituras da lista de recentes, em ms. */
const RECENT_INTERVAL = 15_000;
/** De quanto em quanto tempo o histórico da área de transferência é conferido, enquanto algum widget o mostra. */
const CLIP_INTERVAL = 2_000;
/** De quanto em quanto tempo o calendário de contribuições é pedido ao Core. */
const CONTRIB_INTERVAL = 10 * 60_000;
/** Intervalo entre pedidos da agenda; o Core só relê cada calendário a cada 15 min. */
const AGENDA_INTERVAL = 30_000;
/** Intervalo enquanto algum calendário ainda não respondeu. */
const AGENDA_FIRST = 3_000;
/** Intervalo entre previsões do clima, em ms. */
const WEATHER_INTERVAL = 15 * 60 * 1_000;
/** Espera até tentar de novo quando falta a cidade ou a previsão, em ms. */
const WEATHER_RETRY = 60_000;

/**
 * Converte o código WMO do Open-Meteo na condição desenhada pelo app.
 * @param code Código numérico da previsão, ou `null` se ausente.
 * @param isDay `false` escolhe as versões noturnas de céu limpo e parcialmente nublado.
 */
export function weatherKind(code: number | null, isDay: boolean): WeatherConditionKind {
  if (code === null) return isDay ? "partly_cloudy" : "night_cloudy";
  if (code === 0) return isDay ? "clear_day" : "clear_night";
  if (code === 1 || code === 2) return isDay ? "partly_cloudy" : "night_cloudy";
  if (code === 3) return "cloudy";
  if (code === 45 || code === 48) return "fog";
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code >= 95) return "storm";
  return "cloudy";
}

/** Número finito ou `null`; protege a interface de campos ausentes ou de tipo errado. */
function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Texto curto ou `null`, com limite de tamanho para nunca estourar a barra. */
function textOrNull(value: unknown, limit = 40): string | null {
  return typeof value === "string" && value.length > 0 ? value.slice(0, limit) : null;
}

/**
 * Converte um ponto devolvido pelo Core no formato dos widgets.
 * @param raw Objeto `Point` do Core (`time`, `code`, `temperature`, `low`, `is_day`).
 */
function parsePoint(raw: unknown): WeatherPoint | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const value = raw as Record<string, unknown>;
  const time = textOrNull(value.time);
  if (!time) return undefined;
  return {
    time,
    kind: weatherKind(numberOrNull(value.code), value.is_day !== false),
    temperature: numberOrNull(value.temperature),
    low: numberOrNull(value.low),
  };
}

/**
 * Valida a previsão do Core e a converte para os widgets.
 * @param city Nome da cidade escolhida.
 * @param raw Objeto `Forecast` do Core.
 * @returns A previsão, ou `undefined` se faltar o momento atual.
 */
function parseForecast(city: string, raw: unknown): WeatherView | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const value = raw as Record<string, unknown>;
  const now = parsePoint(value.current);
  if (!now) return undefined;
  const list = (entry: unknown, limit: number): WeatherPoint[] =>
    Array.isArray(entry) ? entry.slice(0, limit).map(parsePoint).filter((point): point is WeatherPoint => point !== undefined) : [];
  return {
    city,
    now,
    humidity: numberOrNull(value.humidity),
    rain: numberOrNull(value.rain),
    wind: numberOrNull(value.wind),
    sunrise: textOrNull(value.sunrise),
    sunset: textOrNull(value.sunset),
    feels: numberOrNull(value.feels),
    uv: numberOrNull(value.uv),
    hourly: list(value.hourly, 120),
    ahead: list(value.hourly_ahead, 9),
    daily: list(value.daily, 7),
  };
}

/**
 * Lê as métricas do Core e valida cada campo.
 * @param raw Resposta de `top_notch_widget_metrics`, ou `null` enquanto o coletor não tem amostra.
 */
function parseMetrics(raw: unknown): Metrics | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const cpu = numberOrNull(value.cpu);
  const ram = numberOrNull(value.ramMib);
  if (cpu === null || ram === null) return null;
  return {
    cpu: Math.max(0, Math.min(100, Math.round(cpu))),
    gpu: numberOrNull(value.gpu),
    ramMib: Math.max(0, ram),
    ramTotalMib: (() => {
      const total = numberOrNull(value.ramTotalMib);
      return total !== null && total > 0 ? total : null;
    })(),
    rxKib: Math.max(0, numberOrNull(value.rxKib) ?? 0),
    rxHistory: [],
    txKib: Math.max(0, numberOrNull(value.txKib) ?? 0),
    batteryPercent: (() => {
      const percent = numberOrNull(value.batteryPercent);
      return percent === null ? null : Math.max(0, Math.min(100, Math.round(percent)));
    })(),
    batteryCharging: value.batteryCharging === true,
  };
}

/**
 * Lê o estado dos checks de um PR e aceita só os valores conhecidos.
 * @param value Texto devolvido pelo Core.
 */
function parseCi(value: unknown): HubPr["ci"] {
  return value === "passing" || value === "failing" || value === "pending" ? value : "unknown";
}

/**
 * Valida uma lista de PRs vinda do Core.
 * @param raw Lista bruta (qualquer tipo).
 */
function parsePrs(raw: unknown): HubPr[] {
  if (!Array.isArray(raw)) return [];
  const prs: HubPr[] = [];
  // Itens inválidos são descartados em vez de derrubar o widget inteiro.
  for (const item of raw.slice(0, 4)) {
    if (!item || typeof item !== "object") continue;
    const value = item as Record<string, unknown>;
    const number = numberOrNull(value.number);
    if (number === null) continue;
    prs.push({ repo: textOrNull(value.repo, 40) ?? "", number, title: textOrNull(value.title, 72) ?? "", ci: parseCi(value.ciState) });
  }
  return prs;
}

/**
 * Converte a resposta do Core em itens recentes, descartando o que não tiver nome e hora válidos.
 * @param raw Resposta crua de `top_notch_widget_recent`.
 */
function parseRecent(raw: unknown): RecentFile[] {
  if (!Array.isArray(raw)) return [];
  const items: RecentFile[] = [];
  // Mantém só itens com nome de texto e hora numérica; o Core já limita a lista.
  for (const entry of raw.slice(0, 8)) {
    if (!entry || typeof entry !== "object") continue;
    const value = entry as Record<string, unknown>;
    const name = textOrNull(value.name, 120);
    const modifiedMs = numberOrNull(value.modifiedMs);
    if (name && modifiedMs !== null) items.push({ name, modifiedMs });
  }
  return items;
}

/**
 * Converte a resposta de `top_notch_widget_contrib`, limitando semanas, dias e contagens.
 * @param raw Resposta crua do Core.
 */
function parseContrib(raw: unknown): ContribState {
  if (!raw || typeof raw !== "object") return { status: "unavailable", weeks: [] };
  const value = raw as Record<string, unknown>;
  const status = value.status === "ok" || value.status === "disabled" || value.status === "needs_auth" ? value.status : "unavailable";
  const weeks: number[][] = [];
  // Até 54 semanas de 7 dias, só com números válidos.
  for (const week of status === "ok" && Array.isArray(value.weeks) ? value.weeks.slice(0, 54) : []) {
    if (!Array.isArray(week)) continue;
    weeks.push(week.slice(0, 7).map((count) => (typeof count === "number" && Number.isFinite(count) && count > 0 ? Math.min(Math.floor(count), 9_999) : 0)));
  }
  return { status: weeks.length > 0 || status !== "ok" ? status : "unavailable", weeks };
}

/**
 * Converte a resposta de `widget_clipboard_state`, descartando itens malformados.
 * @param raw Resposta crua do Core.
 */
function parseClip(raw: unknown): ClipState {
  if (!raw || typeof raw !== "object") return { paused: false, items: [] };
  const value = raw as Record<string, unknown>;
  const items: ClipItem[] = [];
  // Só itens com número, prévia de texto e idade numérica; o Core já limita a lista a poucos itens.
  for (const entry of Array.isArray(value.items) ? value.items.slice(0, 5) : []) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    const id = numberOrNull(item.id);
    const ageSecs = numberOrNull(item.ageSecs);
    const preview = typeof item.preview === "string" ? item.preview.slice(0, 70) : null;
    if (id !== null && ageSecs !== null && preview !== null) items.push({ id, preview, ageSecs });
  }
  return { paused: value.paused === true, items };
}

/**
 * Valida a resposta de `top_notch_widget_glance`.
 * @param raw Resposta do Core, ou `null` se o Hub ainda não existe.
 */
function parseGlance(raw: unknown): HubGlance | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const github = value.github && typeof value.github === "object" ? (value.github as Record<string, unknown>) : {};
  let claude: HubClaude | null = null;
  if (value.claude && typeof value.claude === "object") {
    const source = value.claude as Record<string, unknown>;
    const windows: HubQuotaWindow[] = [];
    // Só entram janelas com percentual numérico.
    for (const item of Array.isArray(source.windows) ? source.windows.slice(0, 4) : []) {
      if (!item || typeof item !== "object") continue;
      const window = item as Record<string, unknown>;
      const used = numberOrNull(window.usedPercent);
      if (used === null) continue;
      windows.push({
        id: textOrNull(window.id, 16) ?? "",
        label: textOrNull(window.label, 24) ?? "",
        usedPercent: Math.max(0, Math.min(100, Math.round(used))),
        resetsAt: numberOrNull(window.resetsAtEpoch),
      });
    }
    claude = {
      status: textOrNull(source.status, 16) ?? "unavailable",
      note: textOrNull(source.note, 120) ?? "",
      plan: textOrNull(source.plan, 16) ?? "",
      sessionTokens: Math.max(0, numberOrNull(source.sessionTokens) ?? 0),
      windows,
    };
  }
  const disks: HubDisk[] = [];
  // Cada volume precisa de capacidade válida para a barra de ocupação fazer sentido.
  for (const item of Array.isArray(value.disks) ? value.disks.slice(0, 8) : []) {
    if (!item || typeof item !== "object") continue;
    const disk = item as Record<string, unknown>;
    const total = numberOrNull(disk.totalGbTenths);
    const used = numberOrNull(disk.usedGbTenths);
    if (total === null || used === null || total <= 0) continue;
    disks.push({
      mount: textOrNull(disk.mount, 8) ?? "",
      label: textOrNull(disk.label, 24) ?? "",
      usedGb: used / 10,
      totalGb: total / 10,
      usedPercent: Math.max(0, Math.min(100, Math.round(numberOrNull(disk.usedPercent) ?? (used / total) * 100))),
    });
  }
  return {
    claude,
    github: {
      status: textOrNull(github.status, 16) ?? "unavailable",
      note: textOrNull(github.note, 120) ?? "",
      reviewRequested: Math.max(0, numberOrNull(github.reviewRequested) ?? 0),
      openPrs: Math.max(0, numberOrNull(github.openPrs) ?? 0),
      reviewRequests: parsePrs(github.reviewRequests),
      myPrs: parsePrs(github.myPrs),
    },
    disks,
  };
}

/**
 * Cria as fontes de dados reais da janela da barra.
 * Cada fonte só liga quando o primeiro widget a assina e desliga com o último, para não gastar CPU ou rede à toa.
 * @returns Fontes prontas para os widgets.
 */
export function createLiveFeeds(): Feeds {
  const listeners: Record<FeedKind, Set<() => void>> = { metrics: new Set(), weather: new Set(), media: new Set(), hub: new Set(), recent: new Set(), shots: new Set(), clip: new Set(), tasks: new Set(), rates: new Set(), contrib: new Set(), agenda: new Set() };
  let metrics: Metrics | null = null;
  let weather: WeatherState = { phase: "loading" };
  let media: TopNotchMediaSnapshot | undefined;
  let hub: HubGlance | null = null;
  let recent: RecentFile[] = [];
  let shots: RecentFile[] = [];
  let clip: ClipState = { paused: false, items: [] };
  let tasks: TaskItem[] = [];
  let contrib: ContribState = { status: "loading", weeks: [] };
  let agenda = AGENDA_LOADING;
  const stops: Partial<Record<FeedKind, () => void>> = {};

  /** Avisa os assinantes de uma fonte. */
  function notify(kind: FeedKind): void {
    for (const listener of listeners[kind]) listener();
  }

  /** Liga a leitura periódica das métricas e devolve a função que a desliga. */
  function startMetrics(): () => void {
    let busy = false;
    let rxHistory: number[] = [];
    /** Lê uma amostra; ignora a chamada se a anterior ainda não voltou. */
    const read = (): void => {
      if (busy) return;
      busy = true;
      void invoke<unknown>("top_notch_widget_metrics")
        .then((raw) => {
          const next = parseMetrics(raw);
          // Guarda os últimos downloads (cerca de 80 s) para o gráfico do widget Rede.
          if (next) {
            rxHistory = [...rxHistory, next.rxKib].slice(-RX_HISTORY_LENGTH);
            next.rxHistory = rxHistory;
          }
          metrics = next;
          notify("metrics");
        })
        .catch(() => { metrics = null; notify("metrics"); })
        .finally(() => { busy = false; });
    };
    read();
    const timer = window.setInterval(read, METRICS_INTERVAL);
    return () => window.clearInterval(timer);
  }

  /** Liga a leitura periódica do resumo de IA, GitHub e discos e devolve a função que a desliga. */
  function startHub(): () => void {
    let busy = false;
    /** Lê o resumo; ignora a chamada se a anterior ainda não voltou ou se a janela está oculta. */
    const read = (): void => {
      if (busy || document.hidden) return;
      busy = true;
      void invoke<unknown>("top_notch_widget_glance")
        .then((raw) => { hub = parseGlance(raw); notify("hub"); })
        .catch(() => { hub = null; notify("hub"); })
        .finally(() => { busy = false; });
    };
    read();
    const timer = window.setInterval(read, HUB_INTERVAL);
    const unlisten = onHubChange(read);
    return () => {
      window.clearInterval(timer);
      unlisten();
    };
  }

  /** Liga a leitura periódica dos arquivos recentes e devolve a função que a desliga. */
  function startRecent(): () => void {
    let busy = false;
    /** Lê a lista; ignora a chamada se a anterior ainda não voltou ou se a janela está oculta. */
    const read = (): void => {
      if (busy || document.hidden) return;
      busy = true;
      void invoke<unknown>("top_notch_widget_recent")
        .then((raw) => { recent = parseRecent(raw); notify("recent"); })
        .catch(() => { recent = []; notify("recent"); })
        .finally(() => { busy = false; });
    };
    read();
    const timer = window.setInterval(read, RECENT_INTERVAL);
    return () => window.clearInterval(timer);
  }

  /** Liga a leitura periódica das capturas de tela e devolve a função que a desliga. */
  function startShots(): () => void {
    let busy = false;
    /** Lê a lista; ignora a chamada se a anterior ainda não voltou ou se a janela está oculta. */
    const read = (): void => {
      if (busy || document.hidden) return;
      busy = true;
      void invoke<unknown>("top_notch_widget_shots")
        .then((raw) => { shots = parseRecent(raw); notify("shots"); })
        .catch(() => { shots = []; notify("shots"); })
        .finally(() => { busy = false; });
    };
    read();
    const timer = window.setInterval(read, RECENT_INTERVAL);
    return () => window.clearInterval(timer);
  }

  /** Liga a conferência do histórico da área de transferência (a cada 2 s, só com a janela visível) e devolve a função que a desliga. */
  function startClip(): () => void {
    let busy = false;
    /** Pede o estado ao Core; ignora a chamada se a anterior não voltou ou se a janela está oculta. */
    const read = (): void => {
      if (busy || document.hidden) return;
      busy = true;
      void invoke<unknown>("widget_clipboard_state")
        .then((raw) => { clip = parseClip(raw); notify("clip"); })
        .catch(() => { clip = { paused: false, items: [] }; notify("clip"); })
        .finally(() => { busy = false; });
    };
    read();
    const timer = window.setInterval(read, CLIP_INTERVAL);
    return () => {
      window.clearInterval(timer);
      // Ao sair da tela o que foi lido é descartado: nenhum texto fica parado na memória da janela.
      clip = { paused: false, items: [] };
    };
  }

  /** Liga a leitura das tarefas da página Rotinas (armazenamento local, sem Core) e devolve a função que a desliga. */
  function startTasks(): () => void {
    tasks = readTasks();
    notify("tasks");
    const stop = subscribeTasks(() => {
      tasks = readTasks();
      notify("tasks");
    });
    return () => {
      stop();
      tasks = [];
    };
  }

  /** Só repassa os avisos de cotações de moeda ao desenho; a busca em si é pedida pelo Conversor em modo Moedas. */
  function startRates(): () => void {
    return subscribeCurrency(() => notify("rates"));
  }

  /** Liga a leitura do calendário de contribuições (a cada 10 min, só com a janela visível; o Core guarda 15 min). */
  function startContrib(): () => void {
    let busy = false;
    /** Pede o calendário ao Core; ignora a chamada se a anterior não voltou ou se a janela está oculta. */
    const read = (): void => {
      if (busy || document.hidden) return;
      busy = true;
      void invoke<unknown>("top_notch_widget_contrib")
        .then((raw) => { contrib = parseContrib(raw); notify("contrib"); })
        .catch(() => { contrib = { status: "unavailable", weeks: [] }; notify("contrib"); })
        .finally(() => { busy = false; });
    };
    read();
    const timer = window.setInterval(read, CONTRIB_INTERVAL);
    const unlisten = onHubChange(read);
    return () => {
      window.clearInterval(timer);
      unlisten();
      contrib = { status: "loading", weeks: [] };
    };
  }

  /** Liga a leitura dos compromissos. O Core lê os calendários; aqui só se pede o que ele já tem, e com a janela visível. */
  function startAgenda(): () => void {
    let timer = 0;
    let stopped = false;
    let shown = "";
    let unlisten: UnlistenFn | undefined;
    /** Pede a agenda ao Core, avisa os widgets se algo mudou e marca o próximo pedido. */
    const read = async (): Promise<void> => {
      let wait = AGENDA_INTERVAL;
      if (!document.hidden) {
        try {
          const raw = await invoke<unknown>("top_notch_widget_agenda");
          if (stopped) return;
          const text = JSON.stringify(raw);
          if (text !== shown) {
            shown = text;
            agenda = parseAgenda(raw);
            notify("agenda");
          }
          // Na primeira leitura de um calendário a resposta chega em segundos.
          if (agenda.pending) wait = AGENDA_FIRST;
        } catch {
          // A janela pode ter pedido antes de o Core conhecer os widgets dela: fica o que já estava na tela.
        }
      }
      if (stopped) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void read(), wait);
    };
    void read();
    // Entrar em uma conta ou desligar um calendário aparece na hora, sem esperar o próximo pedido.
    void listen("widget-agenda-changed", () => void read(), { target: { kind: "WebviewWindow", label: getCurrentWindow().label } }).then((off) => {
      if (stopped) off();
      else unlisten = off;
    }).catch(() => undefined);
    return () => {
      stopped = true;
      unlisten?.();
      window.clearTimeout(timer);
      // Sem um widget à vista, nenhum compromisso fica parado na memória da janela.
      agenda = AGENDA_LOADING;
    };
  }

  /** Liga a previsão do clima (cidade única do app, atualizada a cada 15 min) e devolve a função que a desliga. */
  function startWeather(): () => void {
    let revision = 0;
    let timer = 0;
    let shownKey = "";
    let unlisten: UnlistenFn | undefined;
    let stopped = false;
    /**
     * Busca a previsão da cidade atual; descarta respostas de uma busca que já foi trocada por outra.
     * @param onlyIfChanged Não busca de novo se a cidade, a unidade e o modelo são os que já estão na tela.
     */
    const load = async (onlyIfChanged = false): Promise<void> => {
      const attempt = ++revision;
      let previous = weather.phase === "no-city" ? undefined : weather.view;
      /** Publica o estado novo, se esta busca ainda for a última, e marca a próxima. */
      const publish = (next: WeatherState): void => {
        if (attempt !== revision || stopped) return;
        weather = next;
        window.clearTimeout(timer);
        if (next.phase !== "loading") timer = window.setTimeout(() => void load(), next.phase === "ready" ? WEATHER_INTERVAL : WEATHER_RETRY);
        notify("weather");
      };
      try {
        const place = await readWeatherPlace();
        if (attempt !== revision || stopped) return;
        if (!place) {
          publish({ phase: "no-city" });
          return;
        }
        if (onlyIfChanged && weather.phase === "ready" && place.key === shownKey) return;
        // A previsão de outra cidade não pode ficar no lugar desta, nem durante uma falha.
        if (place.key !== shownKey) previous = undefined;
        publish({ phase: "loading", view: previous });
        const reply = await invoke<{ kind?: string; data?: unknown }>("top_notch_weather", {
          query: { action: "forecast", latitude: place.latitude, longitude: place.longitude },
        });
        const view = reply.kind === "forecast" ? parseForecast(place.name, reply.data) : undefined;
        if (view && attempt === revision) shownKey = place.key;
        publish(view ? { phase: "ready", view } : { phase: "error", view: previous });
      } catch {
        publish({ phase: "error", view: previous });
      }
    };
    void load();
    void listenWeatherPlace(() => void load(true)).then((off) => {
      if (stopped) off();
      else unlisten = off;
    }).catch(() => undefined);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      unlisten?.();
    };
  }

  /** Assina a sessão de mídia do Windows e devolve a função que cancela a assinatura. */
  function startMedia(): () => void {
    let stopped = false;
    let unlisten: UnlistenFn | undefined;
    /** Guarda o snapshot se for mais novo que o atual. */
    const receive = (raw: unknown): void => {
      const next = parseMediaSnapshot(raw);
      if (!next || next.revision <= (media?.revision ?? -1)) return;
      media = next;
      notify("media");
    };
    const target = { kind: "WebviewWindow", label: getCurrentWindow().label } as const;
    void listen<unknown>("top-notch-media", ({ payload }) => receive(payload), { target }).then((off) => {
      if (stopped) off();
      else unlisten = off;
    }).catch(() => undefined);
    void invoke<unknown>("top_notch_media_snapshot").then(receive).catch(() => undefined);
    return () => {
      stopped = true;
      unlisten?.();
    };
  }

  const starters: Record<FeedKind, () => () => void> = { metrics: startMetrics, weather: startWeather, media: startMedia, hub: startHub, recent: startRecent, shots: startShots, clip: startClip, tasks: startTasks, rates: startRates, contrib: startContrib, agenda: startAgenda };

  return {
    metrics: () => metrics,
    weather: () => weather,
    media: () => media,
    hub: () => hub,
    recent: () => recent,
    shots: () => shots,
    clip: () => clip,
    tasks: () => tasks,
    agenda: () => agenda,
    contrib: () => contrib,
    subscribe(kind, listener) {
      listeners[kind].add(listener);
      if (listeners[kind].size === 1) stops[kind] = starters[kind]();
      return () => {
        listeners[kind].delete(listener);
        if (listeners[kind].size === 0) {
          stops[kind]?.();
          delete stops[kind];
        }
      };
    },
    control(action) {
      void invoke("top_notch_media_control", { action }).catch(() => undefined);
    },
  };
}

/**
 * Lê de novo quando a pessoa liga o GitHub ou o Claude, sem esperar o próximo intervalo.
 * @param read Leitura a repetir.
 * @returns Função que para de escutar.
 */
function onHubChange(read: () => void): () => void {
  let stopped = false;
  let off: UnlistenFn | undefined;
  void listen("widget-hub-changed", read, { target: { kind: "WebviewWindow", label: getCurrentWindow().label } }).then((stop) => {
    if (stopped) stop();
    else off = stop;
  }).catch(() => undefined);
  return () => {
    stopped = true;
    off?.();
  };
}

/**
 * Fontes de exemplo para as prévias da janela principal: valores fixos, sem timers nem chamadas ao Core.
 * @returns Fontes que sempre devolvem os mesmos dados.
 */
export function createSampleFeeds(): Feeds {
  const point = (time: string, kind: WeatherConditionKind, temperature: number, low: number | null = null): WeatherPoint => ({ time, kind, temperature, low });
  const view: WeatherView = {
    city: "São Paulo",
    now: point("2026-12-18T10:46", "partly_cloudy", 29),
    humidity: 58,
    rain: 20,
    wind: 12,
    sunrise: "05:32",
    sunset: "19:24",
    feels: 31,
    uv: 7,
    hourly: [],
    ahead: [
      point("10:00", "partly_cloudy", 29), point("11:00", "partly_cloudy", 29), point("12:00", "clear_day", 30),
      point("13:00", "clear_day", 31), point("14:00", "partly_cloudy", 31), point("15:00", "partly_cloudy", 29),
      point("16:00", "rain", 27), point("17:00", "rain", 26), point("18:00", "rain", 25),
    ],
    daily: [
      point("2026-12-18", "partly_cloudy", 31, 19),
      point("2026-12-19", "rain", 26, 18),
      point("2026-12-20", "rain", 24, 17),
      point("2026-12-21", "cloudy", 25, 17),
      point("2026-12-22", "clear_day", 28, 18),
    ],
  };
  const media: TopNotchMediaSnapshot = {
    revision: 1, available: true, playing: true, provider: "Exemplo", title: "Maré Alta", artist: "Enseada Lofi",
    artworkDataUrl: null, faviconDataUrl: null, positionSeconds: 84, durationSeconds: 221,
    canPlayPause: true, canPrevious: true, canNext: true,
  };
  const hub: HubGlance = {
    claude: {
      status: "ready",
      note: "",
      plan: "Max",
      sessionTokens: 1_200_000,
      windows: [
        { id: "5h", label: "5 horas", usedPercent: 42, resetsAt: Math.floor(Date.now() / 1000) + 2 * 3600 + 600 },
        { id: "weekly", label: "Semanal", usedPercent: 18, resetsAt: Math.floor(Date.now() / 1000) + 4 * 86_400 },
      ],
    },
    github: {
      status: "ready",
      note: "",
      reviewRequested: 3,
      openPrs: 4,
      reviewRequests: [
        { repo: "tokibi-desktop", number: 131, title: "feat: Pet na barra", ci: "passing" },
        { repo: "tokibi-core", number: 41, title: "fix: tray cortado", ci: "pending" },
        { repo: "tokibi-desktop", number: 129, title: "docs: guia do Mosaico", ci: "unknown" },
      ],
      myPrs: [
        { repo: "tokibi-desktop", number: 128, title: "feat: widgets na barra", ci: "passing" },
        { repo: "tokibi-desktop", number: 127, title: "fix: click-through", ci: "pending" },
        { repo: "tokibi-desktop", number: 124, title: "docs: CHANGELOG", ci: "unknown" },
        { repo: "firmware", number: 121, title: "chore: dependências", ci: "unknown" },
      ],
    },
    disks: [
      { mount: "C:", label: "Sistema", usedGb: 412.6, totalGb: 931.5, usedPercent: 44 },
      { mount: "H:", label: "Projetos", usedGb: 1_540.2, totalGb: 1_863, usedPercent: 83 },
    ],
  };
  return {
    metrics: () => ({
      cpu: 34, gpu: 12, ramMib: 10_000, ramTotalMib: 16_384, rxKib: 4_300, txKib: 312, batteryPercent: 78, batteryCharging: false,
      rxHistory: [800, 1_500, 1_100, 2_900, 2_100, 3_900, 2_600, 3_400, 1_800, 3_700, 2_900, 4_300],
    }),
    weather: () => ({ phase: "ready", view }),
    media: () => media,
    hub: () => hub,
    recent: () => [
      { name: "Proposta do cliente.pdf", modifiedMs: Date.now() - 4 * 60_000 },
      { name: "Projetos", modifiedMs: Date.now() - 38 * 60_000 },
      { name: "Orçamento 2027.xlsx", modifiedMs: Date.now() - 3 * 3_600_000 },
      { name: "Roteiro do vídeo.docx", modifiedMs: Date.now() - 26 * 3_600_000 },
    ],
    shots: () => [
      { name: "Captura de tela 2026-12-18 101500.png", modifiedMs: Date.now() - 9 * 60_000 },
      { name: "Captura de tela 2026-12-18 093012.png", modifiedMs: Date.now() - 95 * 60_000 },
      { name: "Captura de tela 2026-12-17 180244.png", modifiedMs: Date.now() - 20 * 3_600_000 },
      { name: "Captura de tela 2026-12-16 150311.png", modifiedMs: Date.now() - 44 * 3_600_000 },
      { name: "Captura de tela 2026-12-15 112847.png", modifiedMs: Date.now() - 70 * 3_600_000 },
      { name: "Captura de tela 2026-12-14 204459.png", modifiedMs: Date.now() - 96 * 3_600_000 },
    ],
    clip: () => ({
      paused: false,
      items: [
        { id: 3, preview: "https://tokibi.app/novidades", ageSecs: 40 },
        { id: 2, preview: "Reunião às 15h com o time", ageSecs: 6 * 60 },
        { id: 1, preview: "#7C5CFF", ageSecs: 22 * 60 },
        { id: 0, preview: "H:\\.Projetos\\tokibi-desktop", ageSecs: 41 * 60 },
      ],
    }),
    contrib: () => ({
      status: "ok",
      // Amostra fixa para a galeria: uma semana de 7 dias repetida com variações.
      weeks: Array.from({ length: 53 }, (_, week) => Array.from({ length: 7 }, (_, day) => ((week * 7 + day) * 37) % 11 > 6 ? ((week + day) % 5) + 1 : 0)),
    }),
    tasks: () => [
      { id: "a", day: localDay(), title: "Compilar o app", done: true },
      { id: "b", day: localDay(), title: "Testar a barra Mosaico", done: true },
      { id: "c", day: localDay(), title: "Atualizar o CHANGELOG", done: false },
      { id: "d", day: localDay(), title: "Gravar vídeo do chaveiro", done: false },
      { id: "e", day: localDay(), title: "Pagar o domínio", done: false },
    ],
    agenda: () => {
      // Compromissos de exemplo a partir de agora, para a prévia mostrar o desenho completo.
      const base = Date.now();
      const minute = 60_000;
      return {
        phase: "ready",
        pending: false,
        events: [
          sampleEvent("Daily do projeto", 0, base + 14 * minute, 15),
          sampleEvent("Revisão de PR", 1, base + 4 * 60 * minute, 30),
          sampleEvent("Treino", 2, base + 7 * 60 * minute, 60),
        ],
      };
    },
    subscribe: () => () => undefined,
    control: () => undefined,
  };
}
