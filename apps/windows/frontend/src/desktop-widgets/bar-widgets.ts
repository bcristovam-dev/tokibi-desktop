import { invoke } from "@tauri-apps/api/core";
import { setWeatherIconKind } from "../components/weather-icon";
import type { WeatherConditionKind } from "../state/weather";
import { widgetById, type BarSize } from "./catalog";
import type { FeedKind, Feeds, HubClaude, HubGlance, HubPr, HubQuotaWindow, WeatherPoint, WeatherView } from "./bar-feeds";
import { BAR_READY_IDS, BAR_SIZE_WIDTH, type TaskbarWidgetEntry } from "./model";
import type { ClipState, ContribState, RecentFile } from "./bar-feeds";
import { agendaNote, countdown, featured, minutesTo, upcoming, whenOf } from "./agenda";
import { fillAgendaFlyout, fillAnalogFlyout, fillCalendarFlyout, fillClockFlyout, fillNetFlyout, fillProgressFlyout, fillTasksFlyout } from "./bar-flyouts";
import { dueCount, dueLabel, localDay, openTasksByUrgency, setTaskDone, type TaskItem } from "./tasks-store";
import { clockText, stopwatchElapsed, timerRemaining } from "../state/panel-widget-values.js";
export { clockText } from "../state/panel-widget-values.js";
import { mountCompanion } from "./companion";
import { convert, formatAmount, getCurrencyRates, nextValue, parseConverterConfig, unitLabel } from "./converter";
import { currencyStatus, ensureCurrencyRates } from "./currency-rates";
import { MAX_FOLDERS, MAX_SHELF, parseAppsConfig, parseEmojiConfig, parseKeyboardLockConfig, parseShelfConfig, parseCountdownConfig, parseFoldersConfig, parseNoteConfig, parseShortcutConfig, parseWorldConfig, zoneName } from "./widget-config";

/** Espaço, em pixels CSS, entre dois widgets vizinhos na barra. */
const BAR_GAP = 5;
/** Altura, em pixels CSS, do encaixe de cada widget nas barras laterais (só o ícone ou o valor cabe). */
const VERTICAL_SLOT = 26;
/** Largura do bloco "+N" que guarda os widgets sem espaço. */
const MORE_WIDTH = BAR_SIZE_WIDTH[1];
/** Distância, em px, que o ponteiro anda com o botão apertado antes de o gesto virar arrastar (menos que isso é um clique). */
const DRAG_START = 6;
/** Meta diária do widget "Beber água", em copos. */
export const WATER_GOAL = 8;
/** Chave local do contador de água; compartilhada entre as barras de todos os monitores. */
const WATER_KEY = "tokibi-bar-water";

/** Conteúdo que um widget mostra em um dado tamanho. */
interface Face {
  /** Nome de um símbolo de `taskbar-icons.svg`. */
  symbol?: string;
  /** Condição do clima; troca o símbolo pelo desenho 3D do app. */
  weather?: WeatherConditionKind;
  /** Texto principal (curto): hora, temperatura, percentual. */
  text: string;
  /** Texto de apoio (segunda linha, como o rótulo dos mockups); some nas barras compactas. */
  detail?: string;
  /** Preenchimento de 0 a 1 da barrinha inferior, mostrada a partir de 3× (só quando não há anel). */
  bar?: number;
  /** Anel de progresso de 0 a 1 no lugar do ícone (CPU, Pomodoro, Timer). */
  ring?: number;
  /** Número escrito dentro do anel (ex.: o percentual da CPU); vazio deixa o anel limpo. */
  ringText?: string;
  /** Folha de calendário: faixa vermelha com o dia da semana e o número do dia grande. */
  leaf?: { band: string; day: string };
  /** Capa (data URL) mostrada no lugar do ícone, como na mídia. */
  art?: string;
  /** Estado da mídia; liga os botões anterior, tocar/pausar e próxima (só em 4×). */
  controls?: { playing: boolean; previous: boolean; toggle: boolean; next: boolean };
  /** Inicial e cor do atalho, desenhadas num bloco arredondado no lugar do ícone. */
  badge?: { letter: string; color: string };
  /** Tom de alerta do valor: verde, âmbar ou vermelho. */
  tone?: "ok" | "warn" | "bad";
  /** Nome acessível e dica do botão. */
  label: string;
}

/** Conteúdo próprio de um cartão da área de trabalho (para widgets que não cabem na face simples da barra). */
export interface AreaBody {
  /** Cor do cartão no estilo Colorido (gradiente CSS); sem ela vale a cor padrão. */
  gradient?: string;
  /** Respiro interno do cartão (CSS `padding`); o padrão é 16px. */
  padding?: string;
  /** Cores próprias do cartão (texto, texto secundário e borda), como no Post-it de cada cor. */
  vars?: Partial<Record<"--f-ink" | "--f-sub" | "--f-edge", string>>;
  /** Aparência própria: `bare` sem cartão (Relógio) ou `note` em papel amarelo (Post-it). */
  look?: "bare" | "note";
  /** Texto que muda quando o conteúdo muda; o cartão só redesenha se ele mudar. */
  key: string;
  /** Nome acessível e dica do cartão. */
  label: string;
  /** Desenha o conteúdo dentro de `root` (já vazio). */
  render(root: HTMLElement): void;
}

/** O que um desenhista de cartão da área precisa: tamanho em células, relógio e fontes de dados. */
export interface AreaContext {
  /** Identificador do cartão na área (vazio na barra); o Core o usa para achar a configuração. */
  uid?: string;
  w: number;
  h: number;
  now: Date;
  feeds: Feeds;
  /** Configuração do cartão (JSON), quando o widget a tem. */
  config?: string;
}

/** Tudo o que um desenhista de face precisa para decidir o que mostrar. */
interface FaceContext {
  size: BarSize;
  now: Date;
  feeds: Feeds;
  /** Configuração do item da lista (JSON), nos widgets configuráveis. */
  config?: string;
}

/** Descrição de um widget: de que fontes depende, como se desenha e o que o clique faz. */
interface WidgetImpl {
  /** Fontes de dados que precisam estar ligadas enquanto o widget existir. */
  feeds?: FeedKind[];
  /** Fontes usadas só pelo painel que abre na barra; o cartão da área não as liga. */
  barFeeds?: FeedKind[];
  /** Monta o conteúdo do widget. */
  face(context: FaceContext): Face;
  /** Ação do clique; sem ela, o clique abre `flyout` quando houver. `config` é a do item da lista ou do cartão; `uid` é o cartão na área (vazio na barra). */
  click?(context: { config?: string; uid?: string }): void;
  /** Diz se o widget ainda precisa ser configurado; enquanto precisar, o clique abre as opções dele. */
  setup?(config: string | undefined): boolean;
  /** Ação do botão direito (reiniciar contadores). Na área ela roda no clique; na barra, vira o primeiro item do menu. */
  secondary?(): void;
  /** Nome dessa ação no menu da barra. */
  secondaryLabel?: string;
  /** Ajuste por roda do mouse (`+1` ou `-1`), usado pelo Timer parado. */
  wheel?(direction: 1 | -1): void;
  /** Botão desenhado dentro do cartão (`data-act`): marcar volta, pular fase, escolher minutos. */
  act?(name: string, value: string): void;
  /** Preenche o painel que abre acima do widget. */
  flyout?(root: HTMLElement, context: FaceContext): void;
  /** Conteúdo próprio do cartão na área de trabalho; sem ele, o cartão usa `face`. */
  area?(context: AreaContext): AreaBody;
}

/** Estado compartilhado dos contadores de tempo; vive enquanto a janela da barra existir. */
export const clocks = {
  timer: { duration: 10 * 60_000, remaining: 10 * 60_000, deadline: 0 },
  stopw: { elapsed: 0, startedAt: 0, laps: [] as number[] },
  pomo: { phase: "focus" as "focus" | "break", remaining: 25 * 60_000, deadline: 0, session: 1 },
  /** Trava do teclado: `until` é o fim previsto da trava (0 = destravado); `notice` é o último erro. */
  kbd: { until: 0, notice: "", noticeUntil: 0 },
  /** Conta-gotas: `until` é o fim da espera para apontar o cursor (0 = parado); `notice` é o último erro. */
  picker: { until: 0, notice: "", noticeUntil: 0 },
};

/** Quantas sessões de foco formam um ciclo do Pomodoro. */
export const POMO_SESSIONS = 4;

/** Duração, em ms, de cada fase do Pomodoro. */
export const POMO_PHASE_MS = { focus: 25 * 60_000, break: 5 * 60_000 } as const;

/** `true` se algum contador está correndo e a barra precisa redesenhar a cada segundo. */
function clocksRunning(): boolean {
  return clocks.timer.deadline > 0 || clocks.stopw.startedAt > 0 || clocks.pomo.deadline > 0 || clocks.kbd.until > 0 || clocks.picker.until > 0;
}

/**
 * Avança os contadores com o relógio atual: encerra o Timer e troca a fase do Pomodoro quando o tempo acaba.
 * @param nowMs Instante atual, em ms desde a época.
 */
function advanceClocks(nowMs: number): void {
  // A trava termina sozinha no Core; aqui só se esquece o fim previsto.
  if (clocks.kbd.until > 0 && nowMs >= clocks.kbd.until) clocks.kbd.until = 0;
  // Rede de segurança: se a resposta do Conta-gotas nunca voltar, a espera some sozinha 5 s depois do prazo.
  if (clocks.picker.until > 0 && nowMs > clocks.picker.until + 5_000) clocks.picker.until = 0;
  if (clocks.timer.deadline > 0) {
    clocks.timer.remaining = timerRemaining(clocks.timer.deadline, clocks.timer.remaining, nowMs);
    if (clocks.timer.remaining === 0) clocks.timer.deadline = 0;
  }
  if (clocks.pomo.deadline > 0) {
    clocks.pomo.remaining = Math.max(0, clocks.pomo.deadline - nowMs);
    if (clocks.pomo.remaining === 0) {
      // Ao fim de cada fase o Pomodoro já começa a outra, como no ciclo clássico foco/pausa.
      if (clocks.pomo.phase === "break") clocks.pomo.session = (clocks.pomo.session % POMO_SESSIONS) + 1;
      clocks.pomo.phase = clocks.pomo.phase === "focus" ? "break" : "focus";
      clocks.pomo.remaining = POMO_PHASE_MS[clocks.pomo.phase];
      clocks.pomo.deadline = nowMs + clocks.pomo.remaining;
    }
  }
}

export const hourFormat = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });
export const weekdayShort = new Intl.DateTimeFormat("pt-BR", { weekday: "short" });
export const weekdayLong = new Intl.DateTimeFormat("pt-BR", { weekday: "long" });
export const monthShort = new Intl.DateTimeFormat("pt-BR", { month: "short" });
export const monthLong = new Intl.DateTimeFormat("pt-BR", { month: "long" });
const numberFormat = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

/** Tira o ponto final que o `Intl` põe em abreviações ("qui." → "qui"). */
export function plain(text: string): string {
  return text.replace(/\.$/, "");
}

/** Formata uma taxa de rede em KB/s ou MB/s. @param kib Valor em KiB/s. */
export function rate(kib: number): string {
  return kib >= 1024 ? `${numberFormat.format(kib / 1024)} MB/s` : `${Math.round(kib)} KB/s`;
}

/** Formata memória em MB ou GB. @param mib Valor em MiB. */
export function memory(mib: number): string {
  return mib >= 1024 ? `${numberFormat.format(mib / 1024)} GB` : `${Math.round(mib)} MB`;
}

/** Nome, em português, de cada condição de clima. */
export const WEATHER_LABEL: Record<WeatherConditionKind, string> = {
  clear_day: "Céu limpo",
  clear_night: "Noite limpa",
  partly_cloudy: "Parcialmente nublado",
  night_cloudy: "Noite nublada",
  cloudy: "Nublado",
  rain: "Chuva",
  storm: "Tempestade",
  snow: "Neve",
  wind: "Ventania",
  fog: "Neblina",
};

/**
 * Converte a data `AAAA-MM-DD...` da previsão em `Date` local, sem o deslocamento de fuso do `Date.parse`.
 * @param time Texto da previsão.
 */
export function localDate(time: string): Date {
  const [year, month, day] = time.slice(0, 10).split("-").map(Number);
  return new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1);
}

/** Lê o contador de água do dia; um dia novo recomeça do zero. */
export function readWater(): number {
  try {
    const value = JSON.parse(localStorage.getItem(WATER_KEY) ?? "null") as { day?: unknown; count?: unknown } | null;
    const today = new Date().toDateString();
    return value?.day === today && typeof value.count === "number" && value.count >= 0 ? Math.min(99, Math.floor(value.count)) : 0;
  } catch {
    return 0;
  }
}

/** Grava o contador de água do dia. @param count Copos bebidos hoje. */
export function writeWater(count: number): void {
  try {
    localStorage.setItem(WATER_KEY, JSON.stringify({ day: new Date().toDateString(), count: Math.max(0, Math.min(99, count)) }));
  } catch {
    // Sem armazenamento local o contador só vale até a próxima leitura.
  }
}

/**
 * Face do clima agora, em cada tamanho; os estados sem cidade, carregando e erro cabem no mesmo desenho.
 * @param context Tamanho e fontes de dados.
 */
function weatherFace({ size, feeds }: FaceContext): Face {
  const state = feeds.weather();
  const view = state.phase === "ready" || state.phase === "loading" || state.phase === "error" ? state.view : undefined;
  if (!view) {
    const text = state.phase === "no-city" ? "Cidade" : state.phase === "error" ? "Sem rede" : "…";
    return { symbol: "web", text, detail: state.phase === "no-city" ? "Clique para escolher" : undefined, label: "Clima: " + text };
  }
  const temperature = view.now.temperature === null ? "--°" : `${Math.round(view.now.temperature)}°`;
  const condition = WEATHER_LABEL[view.now.kind];
  return {
    weather: view.now.kind,
    text: temperature,
    detail: size >= 3 ? `${condition} · ${view.city}` : view.city,
    label: `Clima em ${view.city}: ${temperature}, ${condition}`,
  };
}

/**
 * Descreve o estado da bateria e o tom de alerta.
 * @param percent Carga de 0 a 100.
 * @param charging `true` enquanto carrega.
 */
export function batteryState(percent: number, charging: boolean): { text: string; tone?: "ok" | "warn" | "bad" } {
  if (charging) return { text: "Carregando", tone: "ok" };
  if (percent <= 15) return { text: "Carga baixa", tone: "bad" };
  if (percent <= 30) return { text: "Descarregando", tone: "warn" };
  return { text: "Descarregando" };
}

/** Texto, em português, do estado dos checks de um PR. */
export const CI_LABEL: Record<HubPr["ci"], string> = { passing: "CI ok", failing: "CI falhou", pending: "CI rodando", unknown: "" };

/**
 * Formata um tamanho em GB ou TB.
 * @param gb Valor em GiB.
 */
export function gigabytes(gb: number): string {
  return gb >= 1024 ? `${numberFormat.format(gb / 1024)} TB` : `${numberFormat.format(gb)} GB`;
}

/**
 * Diz quanto falta para uma janela de consumo renovar.
 * @param epoch Instante UNIX em segundos, ou `null` se o Core não informou.
 * @param now Instante atual.
 * @returns Texto como `renova em 2 h 10 min`, ou vazio sem informação.
 */
function resetText(epoch: number | null, now: Date): string {
  if (epoch === null) return "";
  const minutes = Math.floor((epoch * 1000 - now.getTime()) / 60_000);
  if (minutes <= 0) return "renovando agora";
  if (minutes >= 2_880) return `renova em ${Math.round(minutes / 1_440)} dias`;
  if (minutes >= 60) return `renova em ${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")} min`;
  return `renova em ${minutes} min`;
}

/**
 * Classifica um percentual de uso para colorir a barra.
 * @param percent Uso de 0 a 100.
 */
export function usageLevel(percent: number): "ok" | "warn" | "high" {
  return percent >= 90 ? "high" : percent >= 70 ? "warn" : "ok";
}

/**
 * Lê as cotas do Claude ou explica por que não há.
 * @param hub Resumo do Core, ou `null` antes da primeira leitura.
 * @returns As cotas prontas ou a mensagem para o lugar delas.
 */
export function claudeState(hub: HubGlance | null): { claude: HubClaude } | { notice: string } {
  if (!hub) return { notice: "Lendo os limites do Claude…" };
  const claude = hub.claude;
  if (!claude || claude.status === "disabled") return { notice: "Claude desligado. Clique para ligar em IA & Hooks." };
  if (claude.status === "needs_auth") return { notice: "Entre no Claude Code para ver os limites." };
  if (claude.windows.length === 0) return { notice: "Clique para mostrar os limites." };
  return { claude };
}

/**
 * Diz o que mostrar no lugar dos PRs quando o GitHub não está pronto.
 * @param hub Resumo do Core, ou `null` antes da primeira leitura.
 * @returns A mensagem, ou `undefined` quando há dados para mostrar.
 */
export function githubNotice(hub: HubGlance | null): string | undefined {
  if (!hub) return "Lendo o GitHub…";
  if (hub.github.status === "disabled") return "GitHub desligado. Clique para ligar em IA & Hooks.";
  if (hub.github.status === "needs_auth") return "Falta ligar a sua conta do GitHub.";
  if (hub.github.note.includes("não encontrado")) return "Falta ligar a sua conta do GitHub.";
  if (hub.github.status !== "ready") return "O GitHub não respondeu agora.";
  return undefined;
}

/**
 * Nome curto de uma janela de consumo para a barra.
 * @param window Janela de cota.
 */
function quotaShort(window: HubQuotaWindow): string {
  return window.id === "5h" ? "5h" : window.id === "weekly" ? "Sem" : plain(window.label).slice(0, 5);
}

/**
 * Monta uma linha com nome, valor e barra de ocupação.
 * @param label Nome (janela de cota ou disco).
 * @param value Valor ao lado, já formatado.
 * @param percent Ocupação de 0 a 100.
 * @param note Linha de apoio opcional (renovação, tamanho).
 */
export function meterRow(label: string, value: string, percent: number, note?: string): HTMLElement {
  const row = el("div", "dw-meter");
  row.dataset.level = usageLevel(percent);
  const head = el("div", "dw-meter-head");
  head.append(el("span", "dw-meter-label", label), el("strong", undefined, value));
  const track = el("div", "dw-meter-track");
  const fill = el("span", "dw-meter-fill");
  fill.style.width = `${Math.max(2, Math.min(100, percent))}%`;
  track.append(fill);
  row.append(head, track);
  if (note) row.append(el("small", "dw-meter-note", note));
  return row;
}

/**
 * Lista de PRs do cartão: ponto do estado dos checks, repositório com número e título.
 * @param prs PRs a mostrar.
 * @param limit Quantos cabem no cartão.
 */
function prList(prs: readonly HubPr[], limit: number): HTMLElement {
  const list = el("ul", "dw-prlist");
  // Cada PR ocupa duas linhas curtas: identificação e título.
  for (const pr of prs.slice(0, limit)) {
    const item = el("li");
    const dot = el("span", "dw-pr-dot");
    dot.dataset.ci = pr.ci;
    dot.title = CI_LABEL[pr.ci];
    const text = el("div");
    text.append(el("strong", undefined, `${pr.repo} #${pr.number}`), el("small", undefined, pr.title));
    item.append(dot, text);
    list.append(item);
  }
  return list;
}

/**
 * Linhas dos painéis da barra para uma lista de PRs.
 * @param prs PRs a mostrar.
 */
function prRows(prs: readonly HubPr[]): Array<[string, string]> {
  return prs.map((pr) => [`${pr.repo} #${pr.number}`, [pr.title, CI_LABEL[pr.ci]].filter(Boolean).join(" · ")]);
}

/** Formatadores de hora por fuso, criados uma vez (criar um `Intl.DateTimeFormat` custa caro). */
const zoneClocks = new Map<string, { time: Intl.DateTimeFormat; date: Intl.DateTimeFormat }>();

/**
 * Hora e dia de um fuso em relação ao dia local.
 * @param tz Identificador IANA do fuso.
 * @param now Instante atual.
 * @returns `HH:MM` e a diferença de dias (-1 ontem, 0 hoje, 1 amanhã), ou `undefined` se o navegador não conhece o fuso.
 */
export function zoneTime(tz: string, now: Date): { time: string; dayShift: number } | undefined {
  try {
    let clock = zoneClocks.get(tz);
    if (!clock) {
      clock = {
        time: new Intl.DateTimeFormat("pt-BR", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false }),
        date: new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }),
      };
      zoneClocks.set(tz, clock);
    }
    const local = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
    const dayShift = Math.round((Date.parse(clock.date.format(now)) - Date.parse(local)) / 86_400_000);
    return { time: clock.time.format(now), dayShift };
  } catch {
    return undefined;
  }
}

/**
 * Dias inteiros entre hoje e uma data (positivo no futuro).
 * @param date Data alvo `AAAA-MM-DD`.
 * @param now Instante atual.
 */
export function daysUntil(date: string, now: Date): number {
  const [year, month, day] = date.split("-").map(Number);
  const target = new Date(year, month - 1, day);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

/** Namespace dos elementos SVG. */
const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * Cria um elemento SVG com atributos.
 * @param name Nome da tag (`line`, `circle`...).
 * @param attributes Atributos e valores.
 */
function svgEl(name: string, attributes: Record<string, string>): SVGElement {
  const node = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
}

/** Onde escolher a cidade, quando o app não a encontrou sozinho. */
const WEATHER_CITY_HINT = "Clique para escolher a cidade.";

/**
 * Lê a previsão do feed e diz o que falta, quando falta.
 * @param feeds Fontes de dados.
 * @returns A previsão (se houver) e a mensagem para o caso de ela não existir.
 */
export function weatherSource(feeds: Feeds): { view?: WeatherView; empty: string } {
  const state = feeds.weather();
  const view = state.phase === "ready" || state.phase === "loading" || state.phase === "error" ? state.view : undefined;
  const empty = state.phase === "no-city" ? WEATHER_CITY_HINT : state.phase === "error" ? "Sem conexão para buscar a previsão." : "Buscando a previsão…";
  return { view, empty };
}

/**
 * Hora `HH:MM` de um horário `AAAA-MM-DDTHH:MM` da previsão.
 * @param time Texto da previsão ou `null`.
 */
export function clockOf(time: string | null): string {
  if (time && time.length === 5) return time;
  return time && time.length >= 16 ? time.slice(11, 16) : "--:--";
}

/**
 * Desenha o relógio analógico: mostrador, marcas e ponteiros de hora e minuto.
 * @param root Contêiner (vazio) que recebe o desenho.
 * @param now Horário local.
 */
function drawAnalogClock(root: HTMLElement, now: Date): void {
  const svg = svgEl("svg", { viewBox: "0 0 100 100", class: "dw-analog", role: "img", "aria-label": `Relógio analógico: ${hourFormat.format(now)}` });
  svg.append(svgEl("circle", { cx: "50", cy: "50", r: "47", class: "dw-analog-face" }));
  // Doze marcas; as de 12, 3, 6 e 9 são mais compridas.
  for (let tick = 0; tick < 12; tick += 1) {
    const length = tick % 3 === 0 ? 9 : 5;
    svg.append(svgEl("line", { x1: "50", y1: "5", x2: "50", y2: String(5 + length), class: "dw-analog-tick", transform: `rotate(${tick * 30} 50 50)` }));
  }
  const minutes = now.getMinutes();
  const hourAngle = ((now.getHours() % 12) + minutes / 60) * 30;
  svg.append(
    svgEl("line", { x1: "50", y1: "50", x2: "50", y2: "27", class: "dw-analog-hour", transform: `rotate(${hourAngle} 50 50)` }),
    svgEl("line", { x1: "50", y1: "50", x2: "50", y2: "14", class: "dw-analog-minute", transform: `rotate(${minutes * 6} 50 50)` }),
    svgEl("circle", { cx: "50", cy: "50", r: "3", class: "dw-analog-pin" }),
  );
  root.append(svg, el("small", "dw-body-note", `${plain(weekdayShort.format(now))}, ${now.getDate()} ${plain(monthShort.format(now))}`));
}

/**
 * Desenha a lista de pastas favoritas ou de arquivos da Prateleira como botões; clicar pede ao Core para abrir o
 * item daquela posição.
 * @param root Contêiner que recebe a lista.
 * @param config Configuração (JSON) do widget.
 * @param uid Cartão da área; `undefined` na barra.
 * @param kind `folder` para Pastas favoritas, `shelf` para a Prateleira.
 */
function fillFolderList(root: HTMLElement, config: string | undefined, uid: string | undefined, kind: "folder" | "shelf" = "folder"): void {
  const items = (kind === "shelf" ? parseShelfConfig(config) : parseFoldersConfig(config)).items;
  if (items.length === 0) {
    root.append(el("p", "dw-body-empty taskbar-bar-flyout-empty", kind === "shelf" ? "Clique no cartão para escolher os arquivos." : "Clique no cartão para escolher as pastas."));
    return;
  }
  const id = kind === "shelf" ? "shelf" : "favs";
  const status = el("small", "dw-folder-status");
  const list = el("ul", "dw-folders");
  // Um botão por pasta; o índice é a posição na lista guardada no Core.
  items.forEach((item, index) => {
    const row = el("li");
    const open = el("button", "dw-folder", item.name);
    open.type = "button";
    open.title = item.path;
    open.addEventListener("click", () => {
      status.textContent = "";
      void invoke(kind === "shelf" ? "widget_open_shelf" : "widget_open_folder", { uid: uid ?? null, index }).catch((error: unknown) => {
        status.textContent = typeof error === "string" ? error : "Não foi possível abrir.";
      });
    });
    const drop = el("button", "dw-folder-remove", "×");
    drop.type = "button";
    drop.title = `Tirar ${item.name} da lista`;
    drop.setAttribute("aria-label", drop.title);
    drop.addEventListener("click", () => { void removeWidgetPath(id, uid, index).then((text) => { status.textContent = text; }); });
    row.append(open, drop);
    list.append(row);
  });
  root.append(list);
  if (items.length < (kind === "shelf" ? MAX_SHELF : MAX_FOLDERS)) {
    const more = el("button", "dw-folder dw-folder-add", kind === "shelf" ? "+ Adicionar arquivo" : "+ Adicionar pasta");
    more.type = "button";
    more.addEventListener("click", () => { void pickWidgetPaths(id, uid).then((text) => { status.textContent = text; }); });
    root.append(more);
  }
  root.append(status);
}

/**
 * Texto curto de quanto tempo se passou desde `modifiedMs`.
 * @param modifiedMs Instante da última abertura, em ms desde 1970.
 * @param now Relógio atual.
 */
export function ago(modifiedMs: number, now: Date): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - modifiedMs) / 60_000));
  if (minutes < 1) return "agora";
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "ontem" : `há ${days} dias`;
}

/**
 * Desenha a lista de arquivos recentes; clicar pede ao Core para abrir o item pelo nome.
 * @param root Contêiner que recebe a lista.
 * @param items Itens já lidos do Core.
 * @param now Relógio atual, para as horas relativas.
 * @param limit Máximo de itens mostrados.
 * @param command Comando do Core que abre o item pelo nome (arquivos recentes ou capturas).
 * @param empty Texto mostrado quando a lista está vazia.
 */
function fillRecentList(root: HTMLElement, items: RecentFile[], now: Date, limit: number, command = "widget_open_recent", empty = "Nenhum arquivo recente."): void {
  if (items.length === 0) {
    root.append(el("p", "dw-body-empty taskbar-bar-flyout-empty", empty));
    return;
  }
  const status = el("small", "dw-folder-status");
  const list = el("ul", "dw-folders");
  // Um botão por item: o nome à esquerda e a hora relativa à direita.
  for (const item of items.slice(0, limit)) {
    const row = el("li");
    const open = el("button", "dw-folder dw-recent");
    open.type = "button";
    open.title = item.name;
    open.append(el("span", "dw-recent-name", item.name), el("small", "dw-recent-time", ago(item.modifiedMs, now)));
    open.addEventListener("click", () => {
      status.textContent = "";
      void invoke(command, { name: item.name }).catch((error: unknown) => {
        status.textContent = typeof error === "string" ? error : "Não foi possível abrir o item.";
      });
    });
    row.append(open);
    list.append(row);
  }
  root.append(list, status);
}

/**
 * Desenha os emojis do widget como botões; clicar pede ao Core para copiar o emoji daquela posição.
 * @param root Contêiner que recebe a grade.
 * @param config Configuração (JSON) do widget.
 * @param uid Cartão da área; `undefined` na barra.
 */
function fillEmojiGrid(root: HTMLElement, config: string | undefined, uid: string | undefined): void {
  const items = parseEmojiConfig(config).items;
  if (items.length === 0) {
    root.append(el("p", "dw-body-empty taskbar-bar-flyout-empty", "Escolha os emojis em Configurar."));
    return;
  }
  const status = el("small", "dw-folder-status");
  const grid = el("div", "dw-emojis");
  // Um botão por emoji; o índice é a posição na lista guardada no Core.
  items.forEach((emoji, index) => {
    const button = el("button", "dw-emoji", emoji);
    button.type = "button";
    button.title = "Copiar";
    button.addEventListener("click", () => {
      status.textContent = "";
      void invoke("widget_copy_emoji", { uid: uid ?? null, index })
        .then(() => {
          status.textContent = "Copiado";
          window.setTimeout(() => { status.textContent = ""; }, 1_500);
        })
        .catch((error: unknown) => {
          status.textContent = typeof error === "string" ? error : "Não foi possível copiar.";
        });
    });
    grid.append(button);
  });
  root.append(grid, status);
}

/**
 * Desenha o painel de Capturas de tela: o botão que abre a ferramenta de recorte e a lista das últimas capturas.
 * @param root Contêiner que recebe o painel.
 * @param items Capturas já lidas do Core.
 * @param now Relógio atual, para as horas relativas.
 * @param limit Máximo de capturas mostradas.
 */
function fillShotsPanel(root: HTMLElement, items: RecentFile[], now: Date, limit: number): void {
  const capture = el("button", "dw-folder dw-capture", "Capturar tela");
  capture.type = "button";
  const status = el("small", "dw-folder-status");
  capture.addEventListener("click", () => {
    status.textContent = "";
    void invoke("widget_start_capture").catch((error: unknown) => {
      status.textContent = typeof error === "string" ? error : "Não foi possível abrir o recorte.";
    });
  });
  root.append(capture, status);
  fillRecentList(root, items, now, limit, "widget_open_shot", "Nenhuma captura ainda.");
}

/** Mensagem do gráfico quando não há dados, por situação. */
export const CONTRIB_MESSAGES: Record<ContribState["status"], string> = {
  loading: "Carregando…",
  ok: "",
  disabled: "GitHub desligado. Clique para ligar em IA & Hooks.",
  needs_auth: "Falta ligar a sua conta do GitHub.",
  unavailable: "Não foi possível ler as contribuições.",
};

/**
 * Desenha o gráfico de contribuições: uma coluna por semana, uma linha por dia, cor pela quantidade.
 * @param root Contêiner que recebe o gráfico.
 * @param state Estado lido do Core.
 * @param weeks Semanas a mostrar (as mais recentes que cabem no cartão).
 */
function fillContribGraph(root: HTMLElement, state: ContribState, weeks: number[][]): void {
  if (state.status !== "ok" || weeks.length === 0) {
    root.append(el("p", "dw-body-empty", CONTRIB_MESSAGES[state.status] || CONTRIB_MESSAGES.unavailable));
    return;
  }
  const wrap = el("div", "dw-contrib");
  const peak = Math.max(1, ...weeks.map((week) => Math.max(0, ...week)));
  const total = weeks.reduce((sum, week) => sum + week.reduce((acc, count) => acc + count, 0), 0);
  wrap.append(el("small", "dw-contrib-total", `${total} contribuições em ${weeks.length} semanas`));
  const grid = el("div", "dw-contrib-grid");
  // Uma célula por dia; o nível (0 a 4) é proporcional ao dia mais movimentado mostrado.
  for (const week of weeks) {
    for (let day = 0; day < 7; day += 1) {
      const count = week[day];
      const cell = el("span", `dw-contrib-cell l${count === undefined || count <= 0 ? 0 : Math.min(4, Math.ceil((count / peak) * 4))}`);
      if (count !== undefined) cell.title = `${count} ${count === 1 ? "contribuição" : "contribuições"}`;
      grid.append(cell);
    }
  }
  grid.style.gridTemplateColumns = `repeat(${weeks.length}, 1fr)`;
  wrap.append(grid);
  root.append(wrap);
}

/**
 * Desenha o painel da Área de transferência: os últimos itens copiados (só prévias), pausar/retomar e limpar.
 * Clicar num item o põe de volta na área de transferência; quem cola é o usuário, com Ctrl + V.
 * @param root Contêiner que recebe o painel.
 * @param state Estado já lido do Core.
 * @param limit Máximo de itens mostrados.
 */
function fillClipPanel(root: HTMLElement, state: ClipState, limit: number): void {
  const status = el("small", "dw-folder-status");
  if (state.items.length === 0) {
    root.append(el("p", "dw-body-empty taskbar-bar-flyout-empty", state.paused ? "Registro pausado." : "Copie algo e ele aparece aqui."));
  } else {
    const list = el("ul", "dw-folders");
    const now = new Date();
    // Um botão por item: a prévia à esquerda e a idade à direita.
    for (const item of state.items.slice(0, limit)) {
      const row = el("li");
      const copy = el("button", "dw-folder dw-recent");
      copy.type = "button";
      copy.title = "Clique para copiar de novo";
      copy.append(el("span", "dw-recent-name", item.preview || "(espaços)"), el("small", "dw-recent-time", ago(now.getTime() - item.ageSecs * 1_000, now)));
      copy.addEventListener("click", () => {
        status.textContent = "";
        void invoke("widget_clipboard_paste", { id: item.id })
          .then(() => { status.textContent = "Copiado. Cole com Ctrl + V."; })
          .catch((error: unknown) => { status.textContent = typeof error === "string" ? error : "Não foi possível copiar."; });
      });
      row.append(copy);
      list.append(row);
    }
    root.append(list);
  }
  const controls = el("div", "dw-clip-controls");
  const pause = el("button", "dw-folder", state.paused ? "Retomar" : "Pausar");
  pause.type = "button";
  const clear = el("button", "dw-folder", "Limpar");
  clear.type = "button";
  /** Manda uma ação de controle ao Core e mostra o resultado. */
  const control = (action: "pause" | "resume" | "clear", done: string): void => {
    void invoke("widget_clipboard_control", { action })
      .then(() => { status.textContent = done; })
      .catch((error: unknown) => { status.textContent = typeof error === "string" ? error : "Não foi possível."; });
  };
  pause.addEventListener("click", () => control(state.paused ? "resume" : "pause", state.paused ? "Registro retomado." : "Registro pausado."));
  clear.addEventListener("click", () => control("clear", "Histórico apagado."));
  controls.append(pause, clear);
  root.append(controls, status);
}

/** Chave do armazenamento local com as cores do Conta-gotas. */
const PICKER_STORAGE_KEY = "tokibi.widgets.picker.v1";
/** Quantas cores o histórico guarda. */
const PICKER_MAX = 8;
/** Tempo, em ms, que o Core espera para o usuário apontar o cursor (o mesmo número do Core). */
const PICKER_DELAY_MS = 3_000;
/** Quem quer saber quando o histórico ou a espera mudam (painéis abertos). */
const pickerListeners = new Set<() => void>();

/** Lê o histórico de cores, da mais nova à mais antiga; ignora tudo que não for `#RRGGBB`. */
export function pickerHistory(): string[] {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(PICKER_STORAGE_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((item): item is string => typeof item === "string" && /^#[0-9A-F]{6}$/.test(item)).slice(0, PICKER_MAX) : [];
  } catch {
    return [];
  }
}

/** Avisa os painéis abertos de que algo mudou. */
function notifyPicker(): void {
  for (const listener of pickerListeners) listener();
}

/**
 * Põe uma cor no começo do histórico (sem repetir) e guarda; falha de armazenamento é ignorada.
 * @param hex Cor no formato `#RRGGBB`.
 */
function addPickedColor(hex: string): void {
  const next = [hex, ...pickerHistory().filter((item) => item !== hex)].slice(0, PICKER_MAX);
  try {
    window.localStorage.setItem(PICKER_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Sem armazenamento a cor só vale até fechar a janela; o Conta-gotas continua funcionando.
  }
}

/** Pede ao Core a cor sob o cursor, que ele lê depois de alguns segundos; ignora o pedido se já há uma espera. */
export function startPick(): void {
  if (clocks.picker.until > Date.now()) return;
  clocks.picker.until = Date.now() + PICKER_DELAY_MS;
  notifyPicker();
  void invoke<string>("widget_pick_color")
    .then((hex) => {
      if (/^#[0-9A-F]{6}$/.test(hex)) addPickedColor(hex);
    })
    .catch((error: unknown) => {
      clocks.picker.notice = typeof error === "string" ? error.slice(0, 40) : "Não peguei a cor";
      clocks.picker.noticeUntil = Date.now() + 4_000;
    })
    .finally(() => {
      clocks.picker.until = 0;
      notifyPicker();
    });
}

/**
 * Desenha o painel do Conta-gotas: botão para pegar a cor e as últimas cores, que copiam o código ao clicar.
 * @param root Contêiner que recebe o painel.
 * @param limit Máximo de cores mostradas.
 */
function fillPickerPanel(root: HTMLElement, limit: number): void {
  const button = el("button", "dw-folder dw-capture");
  button.type = "button";
  const swatches = el("div", "dw-swatches");
  const status = el("small", "dw-folder-status");
  root.append(button, swatches, status);
  let timer = 0;
  /** Redesenha o botão e as cores; durante a espera repete a cada 250 ms para a contagem andar. */
  const render = (): void => {
    const waiting = clocks.picker.until - Date.now();
    button.textContent = waiting > 0 ? `Aponte o cursor… ${Math.ceil(waiting / 1_000)}` : "Pegar cor da tela";
    button.disabled = waiting > 0;
    if (waiting <= 0 && clocks.picker.noticeUntil > Date.now()) status.textContent = clocks.picker.notice;
    swatches.replaceChildren();
    // Uma amostra por cor guardada; clicar copia o código `#RRGGBB`.
    for (const hex of pickerHistory().slice(0, limit)) {
      const swatch = el("button", "dw-swatch");
      swatch.type = "button";
      swatch.title = `${hex} · clique para copiar`;
      swatch.style.background = hex;
      swatch.addEventListener("click", () => {
        status.textContent = "";
        void invoke("widget_copy_color", { hex })
          .then(() => { status.textContent = `Copiado ${hex}`; })
          .catch((error: unknown) => { status.textContent = typeof error === "string" ? error : "Não foi possível copiar."; });
      });
      swatches.append(swatch);
    }
    if (waiting > 0 && timer === 0) timer = window.setInterval(listener, 250);
    if (waiting <= 0 && timer !== 0) {
      window.clearInterval(timer);
      timer = 0;
    }
  };
  /** Atualiza enquanto o painel existe; ao sair da tela solta o ouvinte e o relógio. */
  const listener = (): void => {
    if (!root.isConnected) {
      pickerListeners.delete(listener);
      if (timer !== 0) window.clearInterval(timer);
      timer = 0;
      return;
    }
    render();
  };
  pickerListeners.add(listener);
  button.addEventListener("click", () => {
    status.textContent = "";
    startPick();
  });
  render();
}

/** Valor e sentido atuais de cada Conversor; a chave é a configuração, então cartões iguais andam juntos. */
const converterState = new Map<string, { value: number; swapped: boolean }>();

/** Última configuração vista pela barra ou pela área, usada pelo botão direito (que não recebe a configuração). */
let lastConverterConfig = "";

/**
 * Estado atual de um Conversor.
 * @param config JSON de configuração do cartão (ou `undefined`).
 * @returns Chave do estado, configuração lida e estado mutável.
 */
export function converterOf(config: string | undefined): { key: string; cfg: ReturnType<typeof parseConverterConfig>; state: { value: number; swapped: boolean } } {
  const key = config ?? "";
  let parsed: Record<string, unknown> = {};
  try {
    const value: unknown = JSON.parse(key);
    if (value && typeof value === "object" && !Array.isArray(value)) parsed = value as Record<string, unknown>;
  } catch {
    parsed = {};
  }
  const cfg = parseConverterConfig(parsed);
  let state = converterState.get(key);
  if (!state) {
    state = { value: cfg.value, swapped: false };
    converterState.set(key, state);
  }
  lastConverterConfig = key;
  return { key, cfg, state };
}

/**
 * Título e horário do próximo compromisso em duas linhas curtas, ou o que falta para haver um.
 * @param feeds Fontes de dados (agenda).
 * @param now Agora.
 */
function agendaLine(feeds: Feeds, now: Date): { text: string; detail: string; near: boolean; label: string } {
  const agenda = feeds.agenda();
  const next = featured(upcoming(agenda, now));
  if (!next) {
    const detail = { none: "Ligar a agenda", auth: "Entrar de novo", loading: "Lendo…", error: "Sem leitura", ready: "Nada marcado" }[agenda.phase];
    return { text: "Agenda", detail, near: false, label: `Próximo evento: ${agendaNote(agenda)}` };
  }
  const minutes = minutesTo(next, now);
  const when = whenOf(next, now, true);
  // Hoje cabem a hora e o tempo que falta; nos outros dias, o dia e a hora bastam.
  const today = !next.allDay && minutes < 12 * 60 && !when.includes(",");
  const detail = minutes <= 0 && !next.allDay ? countdown(next, now) : today ? `${when} · ${countdown(next, now)}` : when;
  return { text: next.title, detail, near: !next.allDay && minutes > 0 && minutes <= 10, label: `Próximo evento: ${next.title}, ${detail}` };
}

/** Aviso curto (erro ao abrir) mostrado por alguns segundos no widget Atalho, por id de atalho. */
export const shortcutNotice = new Map<string, { text: string; until: number }>();

/** Desenhos de cada widget que já tem dados reais; as chaves são os ids do catálogo. */
const IMPLS: Record<string, WidgetImpl> = {
  clock: {
    face({ size, now }) {
      const detail = `${plain(weekdayShort.format(now))}, ${now.getDate()} ${plain(monthShort.format(now))}`;
      return { text: hourFormat.format(now), detail: size >= 2 ? detail : undefined, label: `Relógio: ${hourFormat.format(now)}` };
    },
    flyout(root, { now }) {
      fillClockFlyout(root, now);
    },
  },
  date: {
    barFeeds: ["agenda"],
    face({ size, now }) {
      const day = String(now.getDate());
      const long = `${weekdayLong.format(now)}, ${day} de ${monthLong.format(now)}`;
      const base = { leaf: { band: plain(weekdayShort.format(now)).toUpperCase(), day }, text: day, label: `Data: ${long}` };
      // A folha de calendário já mostra dia da semana e número; a segunda linha completa o mês.
      if (size === 1) return base;
      if (size === 2) return base;
      return { ...base, text: `${day} de ${monthLong.format(now)}`, detail: size >= 4 ? weekdayLong.format(now) : plain(weekdayLong.format(now)) };
    },
    flyout(root, { now, feeds }) {
      fillCalendarFlyout(root, now, feeds);
    },
  },
  next: {
    feeds: ["agenda"],
    face({ now, feeds }) {
      const { near, ...line } = agendaLine(feeds, now);
      return { symbol: "cal", ...line, tone: near ? "warn" : undefined };
    },
    flyout(root, { now, feeds }) {
      fillAgendaFlyout(root, now, feeds);
    },
  },
  dateev: {
    feeds: ["agenda"],
    face({ now, feeds }) {
      const { near, ...line } = agendaLine(feeds, now);
      const day = String(now.getDate());
      return { ...line, leaf: { band: plain(weekdayShort.format(now)).toUpperCase(), day }, tone: near ? "warn" : undefined, label: `Dia ${day}. ${line.label}` };
    },
    flyout(root, { now, feeds }) {
      fillCalendarFlyout(root, now, feeds, "dateev");
    },
  },
  // Só existe na área de trabalho, com desenho próprio (area-faces-calendar.ts); a face é o texto acessível.
  dateag: {
    feeds: ["agenda"],
    face({ now, feeds }) {
      const { near: _near, ...line } = agendaLine(feeds, now);
      return { symbol: "cal", ...line };
    },
  },
  wnow: {
    feeds: ["weather"],
    face: weatherFace,
    flyout(root, { feeds }) {
      const state = feeds.weather();
      const view = state.phase === "ready" || state.phase === "loading" || state.phase === "error" ? state.view : undefined;
      if (!view) {
        root.append(el("p", "taskbar-bar-flyout-empty", state.phase === "no-city"
          ? WEATHER_CITY_HINT
          : state.phase === "error" ? "Sem conexão para buscar a previsão agora. O Tokibi tenta de novo sozinho."
          : "Buscando a previsão…"));
        return;
      }
      fillWeatherFlyout(root, view);
    },
  },
  world: {
    face({ size, now, config }) {
      // Cada cidade vira "hora + nome"; a primeira é o destaque e as seguintes entram na segunda linha.
      const rows = parseWorldConfig(config).zones.flatMap((tz) => {
        const info = zoneTime(tz, now);
        return info ? [{ name: zoneName(tz), time: info.time }] : [];
      });
      const first = rows[0];
      if (!first) return { symbol: "web", text: "Cidades", detail: "Configure na lista", label: "Relógio mundial: escolha as cidades" };
      const others = rows.slice(1, 3).map((row) => `${row.name} ${row.time}`).join(" · ");
      return {
        symbol: size >= 2 ? "web" : undefined,
        text: first.time,
        detail: size >= 3 && others ? others : first.name,
        label: `Relógio mundial: ${rows.map((row) => `${row.name} ${row.time}`).join(", ")}`,
      };
    },
    flyout(root, { now, config }) {
      root.append(el("h3", undefined, "Relógio mundial"));
      const rows: Array<[string, string]> = [];
      // Uma linha por cidade escolhida: nome e hora local com a relação ao dia de hoje.
      for (const tz of parseWorldConfig(config).zones) {
        const info = zoneTime(tz, now);
        if (!info) continue;
        const relation = info.dayShift > 0 ? "amanhã" : info.dayShift < 0 ? "ontem" : "hoje";
        rows.push([zoneName(tz), `${info.time} · ${relation}`]);
      }
      root.append(rows.length > 0 ? definitionList(rows) : el("p", "taskbar-bar-flyout-empty", "Escolha as cidades em Configurar, na lista da barra."));
    },
    area({ w, h, now, config }) {
      const capacity = w >= 4 ? 4 : 2 * h;
      const rows = parseWorldConfig(config).zones.slice(0, capacity).flatMap((tz) => {
        const info = zoneTime(tz, now);
        return info ? [{ name: zoneName(tz), ...info }] : [];
      });
      return {
        key: `${w}x${h}|${rows.map((row) => `${row.name}${row.time}${row.dayShift}`).join(",")}`,
        label: "Relógio mundial",
        render(root) {
          const list = el("ol", "dw-world");
          list.dataset.wide = String(w >= 4);
          // Uma coluna por cidade no cartão largo; empilhadas no estreito.
          for (const row of rows) {
            const item = el("li");
            const relation = row.dayShift > 0 ? "amanhã" : row.dayShift < 0 ? "ontem" : "hoje";
            item.append(el("strong", undefined, row.time), el("span", undefined, row.name), el("small", undefined, relation));
            list.append(item);
          }
          root.append(list);
        },
      };
    },
  },
  count: {
    face({ size, now, config }) {
      const settings = parseCountdownConfig(config);
      const days = settings.date ? daysUntil(settings.date, now) : null;
      if (days === null) return { symbol: "cal", text: "Data", detail: "Configure na lista", label: "Contagem regressiva: escolha o nome e a data" };
      const amount = String(Math.abs(days));
      const unit = days === 0 ? "é hoje" : Math.abs(days) === 1 ? (days > 0 ? "dia" : "dia atrás") : days > 0 ? "dias" : "dias atrás";
      return {
        symbol: "cal",
        text: days === 0 ? "Hoje" : size === 1 ? amount : `${amount} ${unit}`,
        detail: settings.label || undefined,
        tone: days >= 0 && days <= 3 ? "warn" : undefined,
        label: `Contagem regressiva${settings.label ? ` (${settings.label})` : ""}: ${days === 0 ? "é hoje" : `${amount} ${unit}`}`,
      };
    },
    flyout(root, { now, config }) {
      const settings = parseCountdownConfig(config);
      const days = settings.date ? daysUntil(settings.date, now) : null;
      root.append(el("h3", undefined, settings.label || "Contagem regressiva"));
      if (days === null) {
        root.append(el("p", "taskbar-bar-flyout-empty", "Escolha o nome e a data em Configurar, na lista da barra."));
        return;
      }
      const unit = days === 0 ? "é hoje" : Math.abs(days) === 1 ? (days > 0 ? "dia" : "dia atrás") : days > 0 ? "dias" : "dias atrás";
      const date = localDate(settings.date);
      root.append(
        el("strong", undefined, days === 0 ? "Hoje" : `${Math.abs(days)} ${unit}`),
        el("small", undefined, `${weekdayLong.format(date)}, ${date.getDate()} de ${monthLong.format(date)} de ${date.getFullYear()}`),
      );
    },
    area({ now, config }) {
      const settings = parseCountdownConfig(config);
      const days = settings.date ? daysUntil(settings.date, now) : null;
      return {
        key: `${settings.label}|${settings.date}|${days}`,
        label: settings.label ? `Contagem regressiva: ${settings.label}` : "Contagem regressiva",
        render(root) {
          if (days === null) {
            root.append(el("p", "dw-body-empty", "Clique para escolher a data."));
            return;
          }
          const box = el("div", "dw-count");
          const unit = days === 0 ? "é hoje" : Math.abs(days) === 1 ? (days > 0 ? "dia" : "dia atrás") : days > 0 ? "dias" : "dias atrás";
          box.append(el("strong", undefined, days === 0 ? "Hoje" : String(Math.abs(days))), el("span", undefined, days === 0 ? "é o dia!" : unit));
          const date = localDate(settings.date);
          root.append(box, el("small", "dw-body-note", [settings.label, `${date.getDate()} de ${plain(monthShort.format(date))}`].filter(Boolean).join(" · ")));
        },
      };
    },
  },
  note: {
    face({ config }) {
      const note = parseNoteConfig(config);
      return { symbol: "grid", text: note.text || "Nota vazia", label: note.text ? `Post-it: ${note.text}` : "Post-it: escreva a nota na lista da barra" };
    },
    flyout(root, { config }) {
      const note = parseNoteConfig(config);
      const paper = el("div", "taskbar-bar-flyout-note");
      paper.dataset.tone = note.tone;
      // `textContent` mantém o texto do usuário como texto, nunca como HTML.
      paper.textContent = note.text || "Escreva a nota em Configurar, na lista da barra.";
      if (!note.text) paper.dataset.empty = "";
      root.append(paper);
    },
    area({ config }) {
      const note = parseNoteConfig(config);
      return {
        key: `${note.tone}|${note.text}`,
        label: "Post-it",
        render(root) {
          const paper = el("div", "dw-note");
          paper.dataset.tone = note.tone;
          // `textContent` mantém o texto do usuário como texto, nunca como HTML.
          paper.textContent = note.text || "Clique para escrever a nota.";
          if (!note.text) paper.dataset.empty = "";
          root.append(paper);
        },
      };
    },
  },
  shelf: {
    setup: (config) => parseShelfConfig(config).items.length === 0,
    face({ size, config }) {
      const count = parseShelfConfig(config).items.length;
      if (count === 0) return { symbol: "file", text: size === 1 ? "" : "Prateleira", detail: size >= 2 ? "Escolher arquivos" : undefined, label: "Prateleira: clique para escolher os arquivos" };
      return { symbol: "file", text: size === 1 ? "" : "Prateleira", detail: size >= 2 ? `${count} ${count === 1 ? "arquivo" : "arquivos"}` : undefined, label: `Prateleira (${count})` };
    },
    flyout(root, { config }) {
      root.append(el("h3", undefined, "Prateleira"));
      fillFolderList(root, config, undefined, "shelf");
    },
    area({ config, uid }) {
      const items = parseShelfConfig(config).items;
      return {
        key: `${uid}|${items.map((item) => `${item.name}${item.path}`).join("|")}`,
        label: "Prateleira",
        render(root) {
          fillFolderList(root, config, uid, "shelf");
        },
      };
    },
  },
  shots: {
    feeds: ["shots"],
    face({ size, feeds }) {
      const items = feeds.shots();
      return {
        symbol: "shot",
        text: size === 1 ? "" : "Capturas",
        detail: size >= 2 ? (items.length > 0 ? `${items.length} recentes` : "Nenhuma ainda") : undefined,
        label: "Capturas de tela",
      };
    },
    flyout(root, { feeds, now }) {
      root.append(el("h3", undefined, "Capturas de tela"));
      fillShotsPanel(root, feeds.shots(), now, 5);
    },
    area({ feeds, now, h }) {
      const items = feeds.shots();
      const limit = Math.max(1, h * 2 - 1);
      return {
        key: items.slice(0, limit).map((item) => `${item.name}|${ago(item.modifiedMs, now)}`).join("\n"),
        label: "Capturas de tela",
        render(root) {
          fillShotsPanel(root, items, now, limit);
        },
      };
    },
  },
  clip: {
    feeds: ["clip"],
    face({ size, feeds }) {
      const state = feeds.clip();
      const count = state.items.length;
      return {
        symbol: "clip",
        text: size === 1 ? "" : "Copiados",
        detail: size >= 2 ? (state.paused ? "Pausado" : count > 0 ? `${count} itens` : "Vazio") : undefined,
        tone: state.paused ? "warn" : undefined,
        label: state.paused ? "Área de transferência: registro pausado." : "Área de transferência: últimos itens copiados.",
      };
    },
    flyout(root, { feeds }) {
      root.append(el("h3", undefined, "Área de transferência"));
      fillClipPanel(root, feeds.clip(), 5);
    },
    area({ feeds, h }) {
      const state = feeds.clip();
      const limit = Math.max(2, h * 2 - 1);
      return {
        key: `${state.paused}|${state.items.slice(0, limit).map((item) => `${item.id}:${Math.floor(item.ageSecs / 60)}`).join(",")}`,
        label: "Área de transferência",
        render(root) {
          fillClipPanel(root, state, limit);
        },
      };
    },
  },
  nexttask: {
    feeds: ["tasks"],
    face({ size, feeds }) {
      const today = localDay();
      const next = openTasksByUrgency(feeds.tasks())[0];
      if (!next) return { symbol: "task", text: size === 1 ? "" : "Sem tarefas", detail: size >= 2 ? "Tudo em dia" : undefined, tone: "ok", label: "Próxima tarefa: nenhuma aberta." };
      const due = dueLabel(next.day, today);
      return { symbol: "task", text: next.title, detail: due, tone: next.day < today ? "bad" : undefined, label: `Próxima tarefa: ${next.title}, ${due}.` };
    },
    flyout(root, { now, feeds }) {
      fillTasksFlyout(root, now, feeds);
    },
  },
  counter: {
    feeds: ["tasks"],
    face({ size, feeds }) {
      const open = dueCount(feeds.tasks(), localDay());
      return {
        symbol: "task",
        text: String(open),
        detail: size >= 2 ? (open === 0 ? "em dia" : open === 1 ? "aberta" : "abertas") : undefined,
        tone: open === 0 ? "ok" : undefined,
        label: open === 0 ? "Tarefas: tudo em dia." : `Tarefas abertas hoje: ${open}.`,
      };
    },
    flyout(root, { now, feeds }) {
      fillTasksFlyout(root, now, feeds);
    },
  },
  tasks: {
    feeds: ["tasks"],
    face({ feeds }) {
      const open = dueCount(feeds.tasks(), localDay());
      return { symbol: "task", text: "Tarefas", detail: open === 0 ? "Em dia" : `${open} abertas`, label: "Lista de tarefas" };
    },
    area({ feeds, h }) {
      const today = localDay();
      const all = feeds.tasks();
      // Atrasadas e de hoje: as abertas primeiro, depois as já feitas hoje.
      const shown: TaskItem[] = [
        ...all.filter((task) => !task.done && task.day <= today),
        ...all.filter((task) => task.done && task.day === today),
      ].slice(0, Math.max(2, h * 2 - 1));
      return {
        key: shown.map((task) => `${task.id}:${task.done ? 1 : 0}:${task.title}`).join("\n") + `|${today}`,
        label: "Lista de tarefas",
        render(root) {
          if (shown.length === 0) {
            root.append(el("p", "dw-body-empty taskbar-bar-flyout-empty", all.length === 0 ? "Crie tarefas na página Rotinas." : "Tudo em dia hoje."));
            return;
          }
          const status = el("small", "dw-folder-status");
          const list = el("ul", "dw-folders");
          // Um botão por tarefa: a marca à esquerda e o título; clicar troca feito/aberto.
          for (const task of shown) {
            const row = el("li");
            const button = el("button", `dw-folder dw-task${task.done ? " is-done" : ""}`);
            button.type = "button";
            button.title = task.title;
            button.setAttribute("aria-pressed", String(task.done));
            button.append(el("span", "dw-task-mark", task.done ? "✓" : ""), el("span", "dw-recent-name", task.title));
            if (!task.done && task.day < today) button.append(el("small", "dw-recent-time", "atrasada"));
            button.addEventListener("click", async () => {
              status.textContent = "";
              button.disabled = true;
              if (!await setTaskDone(task.id, !task.done)) status.textContent = "Não foi possível salvar.";
              button.disabled = false;
            });
            row.append(button);
            list.append(row);
          }
          root.append(list, status);
        },
      };
    },
  },
  contrib: {
    feeds: ["contrib"],
    face({ feeds }) {
      const total = feeds.contrib().weeks.reduce((sum, week) => sum + week.reduce((acc, count) => acc + count, 0), 0);
      return { symbol: "cal", text: "GitHub", detail: total > 0 ? `${total} no ano` : undefined, label: "Gráfico de contribuições do GitHub" };
    },
    area({ feeds, w }) {
      const state = feeds.contrib();
      const shown = Math.min(state.weeks.length, Math.max(8, w * 7));
      const weeks = state.weeks.slice(state.weeks.length - shown);
      return {
        key: `${state.status}|${w}|${weeks.map((week) => week.join("")).join(",")}`,
        label: "Contribuições do GitHub",
        render(root) {
          fillContribGraph(root, state, weeks);
        },
      };
    },
  },
  picker: {
    face({ size }) {
      const waiting = clocks.picker.until - Date.now();
      const last = pickerHistory()[0];
      if (waiting > 0) {
        return { symbol: "drop", text: String(Math.ceil(waiting / 1_000)), detail: size >= 2 ? "Aponte o cursor" : undefined, tone: "warn", label: "Conta-gotas: aponte o cursor para a cor." };
      }
      if (clocks.picker.noticeUntil > Date.now()) {
        return { symbol: "drop", text: clocks.picker.notice, tone: "bad", label: `Conta-gotas: ${clocks.picker.notice}` };
      }
      if (!last) return { symbol: "drop", text: size === 1 ? "" : "Conta-gotas", detail: size >= 2 ? "Clique para pegar" : undefined, label: "Conta-gotas: clique para pegar uma cor da tela." };
      return { badge: { letter: "", color: last }, text: size === 1 ? "" : last, detail: size >= 2 ? "Última cor" : undefined, label: `Conta-gotas: última cor ${last}.` };
    },
    flyout(root) {
      root.append(el("h3", undefined, "Conta-gotas"));
      fillPickerPanel(root, PICKER_MAX);
    },
    area({ h }) {
      const waiting = Math.max(0, Math.ceil((clocks.picker.until - Date.now()) / 1_000));
      const limit = Math.max(4, h * 4);
      return {
        key: `${pickerHistory().slice(0, limit).join(",")}|${waiting}|${clocks.picker.noticeUntil > Date.now() ? clocks.picker.notice : ""}`,
        label: "Conta-gotas",
        render(root) {
          fillPickerPanel(root, limit);
        },
      };
    },
  },
  kbd: {
    face({ size, config }) {
      const locked = clocks.kbd.until > Date.now();
      const failed = clocks.kbd.noticeUntil > Date.now();
      const seconds = parseKeyboardLockConfig(config).seconds;
      if (locked) {
        return {
          symbol: "lock",
          text: clockText(clocks.kbd.until - Date.now()),
          detail: size >= 2 ? "Clique para destravar" : undefined,
          tone: "warn",
          label: "Teclado travado. Clique para destravar.",
        };
      }
      return {
        symbol: "lock",
        text: failed ? clocks.kbd.notice : size === 1 ? "" : "Trava",
        detail: size >= 2 ? `Trava por ${seconds >= 60 ? `${seconds / 60} min` : `${seconds} s`}` : undefined,
        tone: failed ? "bad" : undefined,
        label: `Trava do teclado: clique para travar por ${seconds} segundos.`,
      };
    },
    click({ config, uid }) {
      if (clocks.kbd.until > Date.now()) {
        clocks.kbd.until = 0;
        void invoke("widget_keyboard_lock", { uid: uid ?? null, lock: false }).catch(() => undefined);
        return;
      }
      const seconds = parseKeyboardLockConfig(config).seconds;
      // O Core decide a duração pela configuração que guarda; o fim previsto só serve para a contagem na tela.
      void invoke<number>("widget_keyboard_lock", { uid: uid ?? null, lock: true })
        .then((locked) => { clocks.kbd.until = Date.now() + (locked > 0 ? locked : seconds) * 1_000; })
        .catch((error: unknown) => {
          clocks.kbd.notice = typeof error === "string" ? error.slice(0, 24) : "Não travou";
          clocks.kbd.noticeUntil = Date.now() + 4_000;
        });
    },
  },
  pet: {
    face() {
      return { symbol: "tokibi", text: "Companion", label: "Companion Tokibi" };
    },
    area() {
      return {
        // Chave fixa: o cartão desenha uma vez e a animação corre sozinha dentro dele.
        key: "companion",
        label: "Companion Tokibi",
        render(root) {
          mountCompanion(root);
        },
      };
    },
  },
  emoji: {
    face({ config }) {
      const items = parseEmojiConfig(config).items;
      return { text: items[0] ?? "🙂", label: items.length > 0 ? `Emojis: ${items.join(" ")}` : "Emojis: adicione em Configurar" };
    },
    flyout(root, { config }) {
      root.append(el("h3", undefined, "Emojis"));
      fillEmojiGrid(root, config, undefined);
    },
    area({ config, uid }) {
      const items = parseEmojiConfig(config).items;
      return {
        key: `${uid}|${items.join("")}`,
        label: "Emojis",
        render(root) {
          fillEmojiGrid(root, config, uid);
        },
      };
    },
  },
  conv: {
    feeds: ["rates"],
    face({ size, config }) {
      const { cfg, state } = converterOf(config);
      const from = state.swapped ? cfg.to : cfg.from;
      const to = state.swapped ? cfg.from : cfg.to;
      const left = `${formatAmount(state.value)} ${unitLabel(cfg.category, from)}`;
      const rates = cfg.category === "currency" ? getCurrencyRates() : null;
      if (cfg.category === "currency") {
        // Moedas: as cotações do dia vêm do Core, só quando este modo está em uso.
        ensureCurrencyRates();
        if (!rates) {
          const waiting = currencyStatus() !== "error";
          return {
            symbol: size >= 3 ? "gauge" : undefined,
            text: left,
            detail: waiting ? "= carregando cotação…" : "= sem cotação agora",
            tone: waiting ? undefined : "warn",
            label: waiting ? "Conversor de moedas: carregando a cotação." : "Conversor de moedas: não consegui obter a cotação.",
          };
        }
      }
      const result = convert(cfg.category, from, to, state.value);
      const right = `${formatAmount(result)} ${unitLabel(cfg.category, to)}`;
      const quoted = rates ? ` Cotação de ${rates.date.slice(8, 10)}/${rates.date.slice(5, 7)} (Banco Central Europeu).` : "";
      return {
        symbol: size >= 3 ? "gauge" : undefined,
        text: left,
        detail: `= ${right}`,
        label: `Conversor: ${left} = ${right}.${quoted} Clique muda o valor.`,
      };
    },
    click({ config }) {
      const { state } = converterOf(config);
      state.value = nextValue(state.value);
    },
    secondaryLabel: "Trocar os lados",
    secondary() {
      const state = converterState.get(lastConverterConfig);
      if (state) state.swapped = !state.swapped;
    },
    act(name) {
      // O botão de setas do cartão troca os lados, como o botão direito.
      const state = converterState.get(lastConverterConfig);
      if (name === "swap" && state) state.swapped = !state.swapped;
    },
  },
  apps: {
    setup: (config) => parseAppsConfig(config).items.length === 0,
    face({ config }) {
      const count = parseAppsConfig(config).items.length;
      return { symbol: "grid", text: "Apps", detail: count === 0 ? "Clique para configurar" : `${count} ${count === 1 ? "app" : "apps"}`, label: "Coleção de apps" };
    },
    area({ config, w }) {
      const items = parseAppsConfig(config).items;
      return {
        key: `${w}|${items.map((item) => `${item.id}${item.label}${item.color}`).join("|")}`,
        label: "Coleção de apps",
        render(root) {
          if (items.length === 0) {
            root.append(el("p", "dw-body-empty", "Clique no cartão para escolher os apps."));
            return;
          }
          const status = el("small", "dw-folder-status");
          const grid = el("div", "dw-apps");
          // Um botão por app: selo colorido com a inicial e o nome embaixo.
          for (const item of items) {
            const button = el("button", "dw-app");
            button.type = "button";
            button.title = item.label || item.id;
            const badge = el("span", "dw-app-badge", Array.from(item.label || item.id)[0]?.toLocaleUpperCase("pt-BR") ?? "A");
            badge.style.setProperty("--badge", item.color);
            button.append(badge, el("span", "dw-app-name", item.label || item.id));
            button.addEventListener("click", () => {
              status.textContent = "";
              // O Core confere o atalho no Painel; aqui só aparece o aviso se ele recusar.
              void invoke<string>("widget_run_shortcut", { id: item.id }).catch((error: unknown) => {
                status.textContent = typeof error === "string" ? error.slice(0, 60) : "Não abriu";
              });
            });
            grid.append(button);
          }
          root.append(grid, status);
        },
      };
    },
  },
  recent: {
    feeds: ["recent"],
    face({ size, feeds }) {
      const items = feeds.recent();
      return {
        symbol: "file",
        text: size === 1 ? "" : "Recentes",
        detail: size >= 2 ? (items[0]?.name ?? "Nenhum item") : undefined,
        label: items[0] ? `Arquivos recentes: ${items[0].name}` : "Arquivos recentes",
      };
    },
    flyout(root, { feeds, now }) {
      root.append(el("h3", undefined, "Arquivos recentes"));
      fillRecentList(root, feeds.recent(), now, 8);
    },
    area({ feeds, now, h }) {
      const items = feeds.recent();
      const limit = Math.max(2, h * 2 + 1);
      return {
        key: items.slice(0, limit).map((item) => `${item.name}|${ago(item.modifiedMs, now)}`).join("\n"),
        label: "Arquivos recentes",
        render(root) {
          fillRecentList(root, items, now, limit);
        },
      };
    },
  },
  favs: {
    setup: (config) => parseFoldersConfig(config).items.length === 0,
    face({ size, config }) {
      const count = parseFoldersConfig(config).items.length;
      if (count === 0) return { symbol: "folder", text: size === 1 ? "" : "Pastas", detail: size >= 2 ? "Escolher pastas" : undefined, label: "Pastas favoritas: clique para escolher as pastas" };
      return { symbol: "folder", text: size === 1 ? "" : "Pastas", detail: size >= 2 ? `${count} ${count === 1 ? "pasta" : "pastas"}` : undefined, label: `Pastas favoritas (${count})` };
    },
    flyout(root, { config }) {
      root.append(el("h3", undefined, "Pastas favoritas"));
      fillFolderList(root, config, undefined);
    },
    area({ config, uid }) {
      const items = parseFoldersConfig(config).items;
      return {
        key: `${uid}|${items.map((item) => `${item.name}${item.path}`).join("|")}`,
        label: "Pastas favoritas",
        render(root) {
          fillFolderList(root, config, uid);
        },
      };
    },
  },
  shortcut: {
    setup: (config) => !parseShortcutConfig(config).id,
    face({ size, config }) {
      const shortcut = parseShortcutConfig(config);
      if (!shortcut.id) return { symbol: "plus", text: size === 1 ? "" : "Atalho", detail: size >= 2 ? "Clique para configurar" : undefined, label: "Atalho: clique para escolher um atalho" };
      const notice = shortcutNotice.get(shortcut.id);
      const letter = Array.from(shortcut.label || shortcut.id)[0]?.toLocaleUpperCase("pt-BR") ?? "A";
      return {
        badge: { letter, color: shortcut.color },
        text: shortcut.label || shortcut.id,
        detail: notice && notice.until > Date.now() ? notice.text : size >= 2 ? "Clique para abrir" : undefined,
        tone: notice && notice.until > Date.now() ? "warn" : undefined,
        label: `Atalho: ${shortcut.label || shortcut.id}. Clique para abrir.`,
      };
    },
    click({ config }) {
      const shortcut = parseShortcutConfig(config);
      if (!shortcut.id) return;
      // O Core confere o atalho no Painel; aqui só aparece o aviso se ele recusar.
      void invoke<string>("widget_run_shortcut", { id: shortcut.id }).catch((error: unknown) => {
        shortcutNotice.set(shortcut.id, { text: typeof error === "string" ? error.slice(0, 40) : "Não abriu", until: Date.now() + 4_000 });
      });
    },
  },
  cal: {
    feeds: ["agenda"],
    face({ now }) {
      return { symbol: "cal", text: String(now.getDate()), detail: plain(monthLong.format(now)), label: `Calendário de ${monthLong.format(now)}` };
    },
    area({ now }) {
      const year = now.getFullYear();
      const month = now.getMonth();
      const today = now.getDate();
      return {
        key: `${year}-${month}-${today}`,
        label: `Calendário de ${monthLong.format(now)} de ${year}`,
        render(root) {
          const box = el("div", "dw-month");
          box.append(el("strong", "dw-month-title", `${monthLong.format(now)} ${year}`));
          const grid = el("div", "dw-month-grid");
          // Cabeçalho com a inicial de cada dia da semana, começando no domingo.
          for (const letter of ["D", "S", "T", "Q", "Q", "S", "S"]) grid.append(el("span", "dw-month-head", letter));
          // Células vazias até o dia da semana em que o mês começa.
          for (let blank = 0; blank < new Date(year, month, 1).getDay(); blank += 1) grid.append(el("span"));
          const days = new Date(year, month + 1, 0).getDate();
          // Um número por dia do mês; o de hoje recebe o destaque.
          for (let day = 1; day <= days; day += 1) {
            const cell = el("span", "dw-month-day", String(day));
            if (day === today) cell.dataset.today = "";
            grid.append(cell);
          }
          box.append(grid);
          root.append(box);
        },
      };
    },
  },
  analog: {
    face({ now }) {
      return { text: hourFormat.format(now), label: `Relógio: ${hourFormat.format(now)}` };
    },
    flyout(root, { now }) {
      fillAnalogFlyout(root, now);
    },
    area({ now }) {
      const time = hourFormat.format(now);
      return { key: time, label: `Relógio analógico: ${time}`, render: (root) => drawAnalogClock(root, now) };
    },
  },
  wfore: {
    feeds: ["weather"],
    face(context) {
      const today = weatherSource(context.feeds).view?.daily[0];
      if (!today) return { symbol: "web", text: "--°", label: "Previsão: sem dados" };
      const high = today.temperature === null ? "--" : String(Math.round(today.temperature));
      const low = today.low === null ? "--" : String(Math.round(today.low));
      return { weather: today.kind, text: `${high}°/${low}°`, label: `Previsão de hoje: ${high}° / ${low}°` };
    },
    area({ feeds }) {
      const { view, empty } = weatherSource(feeds);
      const days = view?.daily.slice(0, 5) ?? [];
      const key = `${view?.city ?? ""}|${empty}|${days.map((day) => `${day.time}${day.kind}${day.temperature}${day.low}`).join(",")}`;
      return {
        key,
        label: view ? `Previsão para ${view.city}` : "Previsão do tempo",
        render(root) {
          if (days.length === 0) {
            root.append(el("p", "dw-body-empty", empty));
            return;
          }
          const row = el("ol", "dw-fore");
          // Cada dia vira uma coluna: nome, desenho do clima e máxima/mínima.
          days.forEach((day, index) => {
            const item = el("li");
            const icon = el("span", "tokibi-weather-icon");
            setWeatherIconKind(icon, day.kind);
            const high = day.temperature === null ? "--" : String(Math.round(day.temperature));
            const low = day.low === null ? "--" : String(Math.round(day.low));
            item.append(el("span", "dw-fore-day", index === 0 ? "Hoje" : plain(weekdayShort.format(localDate(day.time)))), icon, el("strong", undefined, `${high}°`), el("small", undefined, `${low}°`));
            row.append(item);
          });
          root.append(row);
        },
      };
    },
  },
  wcond: {
    feeds: ["weather"],
    face(context) {
      const wind = weatherSource(context.feeds).view?.wind;
      return { symbol: "web", text: wind === null || wind === undefined ? "--" : `${Math.round(wind)} km/h`, label: "Condições: vento" };
    },
    area({ feeds }) {
      const { view, empty } = weatherSource(feeds);
      const rows: Array<[string, string]> = view
        ? [
            ["Vento", view.wind === null ? "--" : `${Math.round(view.wind)} km/h`],
            ["Umidade", view.humidity === null ? "--" : `${Math.round(view.humidity)}%`],
            ["Chance de chuva", view.rain === null ? "--" : `${Math.round(view.rain)}%`],
            ["Nascer do sol", clockOf(view.sunrise)],
            ["Pôr do sol", clockOf(view.sunset)],
          ]
        : [];
      return {
        key: `${view?.city ?? ""}|${empty}|${rows.map((row) => row.join("=")).join(",")}`,
        label: view ? `Condições em ${view.city}` : "Condições do tempo",
        render(root) {
          if (!view) {
            root.append(el("p", "dw-body-empty", empty));
            return;
          }
          const title = el("div", "dw-cond-title");
          title.append(el("strong", undefined, "Condições"), el("small", undefined, view.city));
          const list = el("dl", "dw-cond");
          // Um par rótulo/valor por linha, em duas colunas.
          for (const [label, value] of rows) list.append(el("dt", undefined, label), el("dd", undefined, value));
          root.append(title, list);
        },
      };
    },
  },
  claude: {
    feeds: ["hub"],
    face({ size, feeds }) {
      const state = claudeState(feeds.hub());
      if ("notice" in state) return { symbol: "gauge", text: "Claude", detail: state.notice, label: `Limites do Claude: ${state.notice}` };
      const { windows, plan } = state.claude;
      const worst = Math.max(...windows.map((window) => window.usedPercent));
      const full = windows.slice(0, 2).map((window) => `${quotaShort(window)} ${window.usedPercent}%`).join(" · ");
      return {
        symbol: "gauge",
        text: size === 1 ? `${worst}%` : size === 2 ? `${windows[0].usedPercent}%` : full,
        detail: plan ? `Claude ${plan}` : "Claude",
        bar: worst / 100,
        label: `Limites do Claude: ${windows.map((window) => `${window.label} ${window.usedPercent}%`).join(", ")}`,
      };
    },
    flyout(root, { feeds, now }) {
      const state = claudeState(feeds.hub());
      if ("notice" in state) {
        root.append(el("p", "taskbar-bar-flyout-empty", state.notice));
        return;
      }
      const rows: Array<[string, string]> = state.claude.windows.map((window) => [window.label, [`${window.usedPercent}%`, resetText(window.resetsAt, now)].filter(Boolean).join(" · ")]);
      if (state.claude.plan) rows.unshift(["Plano", state.claude.plan]);
      if (state.claude.sessionTokens > 0) rows.push(["Tokens da sessão", numberFormat.format(state.claude.sessionTokens / 1_000) + " mil"]);
      root.append(el("h3", undefined, "Limites do Claude"), definitionList(rows));
    },
    area({ w, now, feeds }) {
      const state = claudeState(feeds.hub());
      const wide = w >= 4;
      const key = "notice" in state
        ? state.notice
        : `${wide}|${state.claude.plan}|${state.claude.sessionTokens}|${state.claude.windows.map((window) => `${window.id}${window.usedPercent}${resetText(window.resetsAt, now)}`).join(",")}`;
      return {
        key,
        label: "Limites do Claude",
        render(root) {
          if ("notice" in state) {
            root.append(el("p", "dw-body-empty", state.notice));
            return;
          }
          const title = el("div", "dw-quota-title");
          title.append(el("strong", undefined, state.claude.plan ? `Claude ${state.claude.plan}` : "Claude"));
          if (wide && state.claude.sessionTokens > 0) title.append(el("small", undefined, `${numberFormat.format(state.claude.sessionTokens / 1_000)} mil tokens na sessão`));
          const grid = el("div", "dw-quotas");
          grid.dataset.wide = String(wide);
          // Cada janela de consumo vira uma barra; a previsão de renovação só cabe no cartão largo.
          for (const window of state.claude.windows.slice(0, 2)) {
            grid.append(meterRow(window.label, `${window.usedPercent}%`, window.usedPercent, wide ? resetText(window.resetsAt, now) : undefined));
          }
          root.append(title, grid);
        },
      };
    },
  },
  disks: {
    feeds: ["hub"],
    face({ size, feeds }) {
      const hub = feeds.hub();
      if (!hub || hub.disks.length === 0) return { symbol: "disk", text: "--", label: "Armazenamento: sem leitura" };
      const fullest = hub.disks.reduce((top, disk) => (disk.usedPercent > top.usedPercent ? disk : top));
      return {
        symbol: "disk",
        text: size === 1 ? `${fullest.usedPercent}%` : `${fullest.mount} ${fullest.usedPercent}%`,
        detail: `${gigabytes(fullest.usedGb)} de ${gigabytes(fullest.totalGb)}`,
        bar: fullest.usedPercent / 100,
        label: `Armazenamento: ${hub.disks.map((disk) => `${disk.mount} ${disk.usedPercent}%`).join(", ")}`,
      };
    },
    flyout(root, { feeds }) {
      const hub = feeds.hub();
      if (!hub || hub.disks.length === 0) {
        root.append(el("p", "taskbar-bar-flyout-empty", "Aguardando a primeira leitura dos discos."));
        return;
      }
      root.append(
        el("h3", undefined, "Armazenamento"),
        definitionList(hub.disks.map((disk): [string, string] => [[disk.mount, disk.label].filter(Boolean).join(" "), `${gigabytes(disk.usedGb)} de ${gigabytes(disk.totalGb)} (${disk.usedPercent}%)`])),
      );
    },
    area({ h, feeds }) {
      const hub = feeds.hub();
      const disks = hub?.disks.slice(0, h >= 2 ? 5 : 2) ?? [];
      const key = `${h}|${disks.map((disk) => `${disk.mount}${disk.usedPercent}${disk.usedGb}`).join(",") || (hub ? "vazio" : "lendo")}`;
      return {
        key,
        label: "Armazenamento",
        render(root) {
          if (disks.length === 0) {
            root.append(el("p", "dw-body-empty", hub ? "Nenhum disco encontrado." : "Lendo os discos…"));
            return;
          }
          const list = el("div", "dw-quotas");
          // Uma barra por volume, com o tamanho usado como apoio.
          for (const disk of disks) list.append(meterRow([disk.mount, disk.label].filter(Boolean).join(" "), `${disk.usedPercent}%`, disk.usedPercent, h >= 2 ? `${gigabytes(disk.usedGb)} de ${gigabytes(disk.totalGb)}` : undefined));
          root.append(list);
        },
      };
    },
  },
  bat: {
    feeds: ["metrics"],
    face({ size, feeds }) {
      const sample = feeds.metrics();
      if (!sample) return { symbol: "battery", text: "--", label: "Bateria: aguardando leitura" };
      if (sample.batteryPercent === null) {
        return { symbol: "battery", text: size === 1 ? "—" : "Tomada", detail: "Sem bateria", label: "Bateria: este computador não tem bateria" };
      }
      const percent = sample.batteryPercent;
      const state = batteryState(percent, sample.batteryCharging);
      return {
        ring: percent / 100,
        ringText: size === 1 ? String(percent) : "",
        text: size === 1 ? "" : `${percent}%`,
        detail: state.text,
        tone: state.tone,
        label: `Bateria: ${percent}%, ${state.text.toLowerCase()}`,
      };
    },
    flyout(root, { feeds }) {
      const sample = feeds.metrics();
      if (!sample) {
        root.append(el("p", "taskbar-bar-flyout-empty", "Aguardando a primeira leitura da bateria."));
        return;
      }
      if (sample.batteryPercent === null) {
        root.append(el("p", "taskbar-bar-flyout-empty", "Este computador não tem bateria."));
        return;
      }
      const state = batteryState(sample.batteryPercent, sample.batteryCharging);
      root.append(el("h3", undefined, "Bateria"), definitionList([["Carga", `${sample.batteryPercent}%`], ["Estado", state.text]]));
    },
    area({ h, feeds }) {
      const sample = feeds.metrics();
      const percent = sample?.batteryPercent ?? null;
      const charging = sample?.batteryCharging === true;
      const key = `${h}|${sample ? `${percent}|${charging}` : "lendo"}`;
      return {
        key,
        label: percent === null ? "Bateria" : `Bateria: ${percent}%`,
        render(root) {
          if (!sample) {
            root.append(el("p", "dw-body-empty", "Lendo a bateria…"));
            return;
          }
          if (percent === null) {
            root.append(el("p", "dw-body-empty", "Este computador não tem bateria."));
            return;
          }
          const state = batteryState(percent, charging);
          const list = el("div", "dw-quotas");
          const row = meterRow("Bateria", `${percent}%`, percent, state.text);
          // Para a bateria o alerta é o contrário do uso: pouca carga é que fica vermelha.
          row.dataset.level = state.tone === "bad" ? "high" : state.tone === "warn" ? "warn" : "ok";
          list.append(row);
          root.append(list);
        },
      };
    },
  },
  prs: {
    feeds: ["hub"],
    face({ size, feeds }) {
      const hub = feeds.hub();
      const notice = githubNotice(hub);
      if (notice || !hub) return { symbol: "pr", text: "PRs", detail: notice, label: `Pull requests: ${notice ?? "sem leitura"}` };
      return { symbol: "pr", text: size === 1 ? String(hub.github.openPrs) : `${hub.github.openPrs} PRs`, detail: "abertos", label: `Pull requests abertos: ${hub.github.openPrs}` };
    },
    flyout(root, { feeds }) {
      const hub = feeds.hub();
      const notice = githubNotice(hub);
      if (notice || !hub) {
        root.append(el("p", "taskbar-bar-flyout-empty", notice ?? "Sem leitura do GitHub."));
        return;
      }
      root.append(el("h3", undefined, "Pull requests"), hub.github.myPrs.length > 0 ? definitionList(prRows(hub.github.myPrs)) : el("p", "taskbar-bar-flyout-empty", "Nenhum PR aberto."));
    },
    area({ h, feeds }) {
      const hub = feeds.hub();
      const notice = githubNotice(hub);
      const prs = hub?.github.myPrs ?? [];
      const limit = h >= 2 ? 4 : 2;
      return {
        key: `${notice ?? ""}|${hub?.github.openPrs ?? ""}|${prs.slice(0, limit).map((pr) => `${pr.repo}${pr.number}${pr.title}${pr.ci}`).join(",")}`,
        label: "Pull requests",
        render(root) {
          if (notice || !hub) {
            root.append(el("p", "dw-body-empty", notice ?? "Sem leitura do GitHub."));
            return;
          }
          const title = el("div", "dw-quota-title");
          title.append(el("strong", undefined, "Pull requests"), el("small", undefined, `${hub.github.openPrs} abertos`));
          root.append(title, prs.length > 0 ? prList(prs, limit) : el("p", "dw-body-empty", "Nenhum PR aberto."));
        },
      };
    },
  },
  waiting: {
    feeds: ["hub"],
    face({ size, feeds }) {
      const hub = feeds.hub();
      const notice = githubNotice(hub);
      if (notice || !hub) return { symbol: "pr", text: "Revisões", detail: notice, label: `Esperando você: ${notice ?? "sem leitura"}` };
      return { symbol: "pr", text: size === 1 ? String(hub.github.reviewRequested) : `${hub.github.reviewRequested} revisões`, detail: "pedidas a você", label: `Revisões pedidas a você: ${hub.github.reviewRequested}` };
    },
    flyout(root, { feeds }) {
      const hub = feeds.hub();
      const notice = githubNotice(hub);
      if (notice || !hub) {
        root.append(el("p", "taskbar-bar-flyout-empty", notice ?? "Sem leitura do GitHub."));
        return;
      }
      root.append(el("h3", undefined, "Esperando você"), hub.github.reviewRequests.length > 0 ? definitionList(prRows(hub.github.reviewRequests)) : el("p", "taskbar-bar-flyout-empty", "Ninguém pediu revisão agora."));
    },
    area({ h, feeds }) {
      const hub = feeds.hub();
      const notice = githubNotice(hub);
      const prs = hub?.github.reviewRequests ?? [];
      const limit = h >= 2 ? 4 : 2;
      return {
        key: `${notice ?? ""}|${hub?.github.reviewRequested ?? ""}|${prs.slice(0, limit).map((pr) => `${pr.repo}${pr.number}${pr.title}${pr.ci}`).join(",")}`,
        label: "Esperando você",
        render(root) {
          if (notice || !hub) {
            root.append(el("p", "dw-body-empty", notice ?? "Sem leitura do GitHub."));
            return;
          }
          const title = el("div", "dw-quota-title");
          title.append(el("strong", undefined, "Esperando você"), el("small", undefined, `${hub.github.reviewRequested} pedidos de revisão`));
          root.append(title, prs.length > 0 ? prList(prs, limit) : el("p", "dw-body-empty", "Ninguém pediu revisão agora."));
        },
      };
    },
  },
  sys: {
    feeds: ["metrics"],
    face({ size, feeds }) {
      const sample = feeds.metrics();
      if (!sample) return { ring: 0, ringText: "--", text: size === 1 ? "" : "CPU", label: "Sistema: aguardando leitura" };
      const cpu = `${sample.cpu}%`;
      const gpu = sample.gpu === null ? "" : ` · GPU ${Math.round(sample.gpu)}%`;
      const full = `CPU ${cpu}${gpu} · RAM ${memory(sample.ramMib)}`;
      // O anel mostra a CPU; a segunda linha (a partir de 3×) traz memória e, em 4×, a GPU.
      return {
        ring: sample.cpu / 100,
        ringText: String(sample.cpu),
        text: size === 1 ? "" : size === 2 ? "CPU" : cpu,
        detail: size >= 4 ? `CPU${gpu} · RAM ${memory(sample.ramMib)}` : size >= 3 ? `RAM ${memory(sample.ramMib)}` : undefined,
        tone: sample.cpu >= 90 ? "bad" : sample.cpu >= 75 ? "warn" : undefined,
        label: `Sistema: ${full}`,
      };
    },
    flyout(root, { feeds }) {
      const sample = feeds.metrics();
      if (!sample) {
        root.append(el("p", "taskbar-bar-flyout-empty", "Aguardando a primeira leitura do sistema."));
        return;
      }
      const rows: Array<[string, string]> = [["CPU", `${sample.cpu}%`]];
      if (sample.gpu !== null) rows.push(["GPU", `${Math.round(sample.gpu)}%`]);
      rows.push(["Memória", memory(sample.ramMib)], ["Download", rate(sample.rxKib)], ["Envio", rate(sample.txKib)]);
      root.append(el("h3", undefined, "Sistema"), definitionList(rows));
    },
  },
  net: {
    feeds: ["metrics"],
    face({ size, feeds }) {
      const sample = feeds.metrics();
      if (!sample) return { symbol: "network", text: "--", label: "Rede: aguardando leitura" };
      const down = `↓ ${rate(sample.rxKib)}`;
      const up = `↑ ${rate(sample.txKib)}`;
      return {
        symbol: "network",
        text: size === 1 ? `${numberFormat.format(sample.rxKib / 1024)}` : down,
        detail: size >= 2 ? up : undefined,
        label: `Rede: ${down}, ${up}`,
      };
    },
    flyout(root, { feeds }) {
      fillNetFlyout(root, feeds);
    },
  },
  media: {
    feeds: ["media"],
    face({ size, feeds }) {
      const snapshot = feeds.media();
      if (!snapshot || !snapshot.available) return { symbol: "music", text: "Sem mídia", detail: size >= 2 ? "Nada tocando" : undefined, label: "Tocando agora: nada em reprodução" };
      const progress = snapshot.durationSeconds && snapshot.positionSeconds !== null
        ? Math.min(1, snapshot.positionSeconds / snapshot.durationSeconds)
        : undefined;
      const title = snapshot.title || snapshot.provider || "Mídia";
      return {
        symbol: "music",
        art: snapshot.artworkDataUrl || undefined,
        text: size === 1 ? (snapshot.playing ? "▶" : "❚❚") : title,
        detail: snapshot.artist || snapshot.provider || undefined,
        bar: progress,
        controls: size >= 4
          ? { playing: snapshot.playing, previous: snapshot.canPrevious, toggle: snapshot.canPlayPause, next: snapshot.canNext }
          : undefined,
        label: `Tocando agora: ${title}${snapshot.artist ? ` — ${snapshot.artist}` : ""}`,
      };
    },
    flyout(root, { feeds }) {
      const snapshot = feeds.media();
      if (!snapshot || !snapshot.available) {
        root.append(el("p", "taskbar-bar-flyout-empty", "Nada está tocando no Windows agora."));
        return;
      }
      const head = el("div", "taskbar-bar-flyout-media");
      if (snapshot.artworkDataUrl) {
        const cover = document.createElement("img");
        cover.src = snapshot.artworkDataUrl;
        cover.alt = "";
        head.append(cover);
      }
      const copy = el("div");
      copy.append(el("strong", undefined, snapshot.title || "Sem título"), el("small", undefined, [snapshot.artist, snapshot.provider].filter(Boolean).join(" · ")));
      head.append(copy);
      const controls = el("div", "taskbar-bar-flyout-controls");
      for (const [action, symbol, label, enabled] of [
        ["previous", "⏮", "Anterior", snapshot.canPrevious],
        ["play_pause", snapshot.playing ? "❚❚" : "▶", snapshot.playing ? "Pausar" : "Tocar", snapshot.canPlayPause],
        ["next", "⏭", "Próxima", snapshot.canNext],
      ] as const) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = symbol;
        button.title = label;
        button.setAttribute("aria-label", label);
        button.disabled = !enabled;
        button.addEventListener("click", () => feeds.control(action));
        controls.append(button);
      }
      root.append(head, controls);
    },
  },
  pomo: {
    face({ size }) {
      const running = clocks.pomo.deadline > 0;
      const phase = clocks.pomo.phase === "focus" ? "Foco" : "Pausa";
      const total = POMO_PHASE_MS[clocks.pomo.phase];
      return {
        ring: 1 - clocks.pomo.remaining / total,
        ringText: "",
        text: clockText(clocks.pomo.remaining),
        detail: size >= 3 ? `${phase}${running ? "" : " · parado"}` : undefined,
        tone: clocks.pomo.phase === "break" ? "ok" : undefined,
        label: `Pomodoro (${phase}): ${clockText(clocks.pomo.remaining)}. Clique para ${running ? "pausar" : "iniciar"}.`,
      };
    },
    click() {
      if (clocks.pomo.deadline > 0) {
        clocks.pomo.remaining = Math.max(0, clocks.pomo.deadline - Date.now());
        clocks.pomo.deadline = 0;
      } else {
        clocks.pomo.deadline = Date.now() + clocks.pomo.remaining;
      }
    },
    secondaryLabel: "Reiniciar",
    secondary() {
      clocks.pomo.phase = "focus";
      clocks.pomo.remaining = POMO_PHASE_MS.focus;
      clocks.pomo.deadline = 0;
      clocks.pomo.session = 1;
    },
    act(name) {
      if (name === "reset") {
        IMPLS.pomo?.secondary?.();
        return;
      }
      if (name !== "skip") return;
      // Pula para a outra fase, mantendo o relógio parado ou correndo como estava.
      const running = clocks.pomo.deadline > 0;
      if (clocks.pomo.phase === "break") clocks.pomo.session = (clocks.pomo.session % POMO_SESSIONS) + 1;
      clocks.pomo.phase = clocks.pomo.phase === "focus" ? "break" : "focus";
      clocks.pomo.remaining = POMO_PHASE_MS[clocks.pomo.phase];
      clocks.pomo.deadline = running ? Date.now() + clocks.pomo.remaining : 0;
    },
  },
  timer: {
    face({ size }) {
      const running = clocks.timer.deadline > 0;
      const done = !running && clocks.timer.remaining === 0;
      return {
        ring: 1 - clocks.timer.remaining / clocks.timer.duration,
        ringText: "",
        text: done ? "Fim!" : clockText(clocks.timer.remaining),
        detail: size >= 3 ? (running ? "Timer" : "Timer · parado") : undefined,
        label: `Timer: ${clockText(clocks.timer.remaining)}. Clique para ${running ? "pausar" : "iniciar"}; a roda ajusta os minutos quando parado.`,
      };
    },
    click() {
      if (clocks.timer.deadline > 0) {
        clocks.timer.remaining = timerRemaining(clocks.timer.deadline, clocks.timer.remaining, Date.now());
        clocks.timer.deadline = 0;
      } else {
        if (clocks.timer.remaining === 0) clocks.timer.remaining = clocks.timer.duration;
        clocks.timer.deadline = Date.now() + clocks.timer.remaining;
      }
    },
    secondaryLabel: "Reiniciar",
    secondary() {
      clocks.timer.remaining = clocks.timer.duration;
      clocks.timer.deadline = 0;
    },
    wheel(direction) {
      if (clocks.timer.deadline > 0) return;
      const minutes = Math.max(1, Math.min(180, Math.round(clocks.timer.duration / 60_000) + direction));
      clocks.timer.duration = minutes * 60_000;
      clocks.timer.remaining = clocks.timer.duration;
    },
    act(name, value) {
      // Atalhos de 5, 15 e 25 minutos: trocam a duração e deixam o Timer pronto para iniciar.
      const minutes = Number(value);
      if (name !== "preset" || !Number.isInteger(minutes) || minutes < 1 || minutes > 180) return;
      clocks.timer.duration = minutes * 60_000;
      clocks.timer.remaining = clocks.timer.duration;
      clocks.timer.deadline = 0;
    },
  },
  stopw: {
    face({ size }) {
      const elapsed = stopwatchElapsed(clocks.stopw.startedAt, clocks.stopw.elapsed, Date.now());
      const running = clocks.stopw.startedAt > 0;
      return {
        symbol: "focus-dial",
        text: clockText(elapsed).replace(/^(\d\d:\d\d)$/, "$1"),
        detail: size >= 3 ? (running ? "Cronômetro" : "Cronômetro · parado") : undefined,
        label: `Cronômetro: ${clockText(elapsed)}. Clique para ${running ? "pausar" : "iniciar"}.`,
      };
    },
    click() {
      if (clocks.stopw.startedAt > 0) {
        clocks.stopw.elapsed = stopwatchElapsed(clocks.stopw.startedAt, clocks.stopw.elapsed, Date.now());
        clocks.stopw.startedAt = 0;
      } else {
        clocks.stopw.startedAt = Date.now();
      }
    },
    secondaryLabel: "Zerar",
    secondary() {
      clocks.stopw.elapsed = 0;
      clocks.stopw.startedAt = 0;
      clocks.stopw.laps = [];
    },
    act(name) {
      // Correndo, o botão marca uma volta (tempo total no instante); parado, zera o cronômetro.
      if (name === "lap" && clocks.stopw.startedAt > 0) {
        clocks.stopw.laps = [...clocks.stopw.laps, clocks.stopw.elapsed + Date.now() - clocks.stopw.startedAt].slice(-20);
      } else if (name === "reset") {
        clocks.stopw.elapsed = 0;
        clocks.stopw.startedAt = 0;
        clocks.stopw.laps = [];
      }
    },
  },
  prog: {
    face({ size, now }) {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      const share = Math.min(1, (now.getTime() - start) / 86_400_000);
      const percent = `${Math.floor(share * 100)}%`;
      const left = Math.max(0, Math.round((1 - share) * 24));
      return {
        text: size === 1 ? percent : `Dia ${percent}`,
        detail: size >= 3 ? `restam ${left} h` : undefined,
        ring: size === 1 ? share : undefined,
        ringText: size === 1 ? String(Math.floor(share * 100)) : undefined,
        bar: share,
        label: `Progresso do dia: ${percent}`,
      };
    },
    flyout(root, { now }) {
      fillProgressFlyout(root, now);
    },
  },
  water: {
    face({ size }) {
      const count = readWater();
      return {
        symbol: "water",
        text: size === 1 ? String(count) : `${count}/${WATER_GOAL}`,
        detail: size >= 3 ? "copos hoje" : undefined,
        bar: Math.min(1, count / WATER_GOAL),
        label: `Beber água: ${count} de ${WATER_GOAL} copos. Clique soma um.`,
      };
    },
    click() {
      writeWater(readWater() + 1);
    },
    secondaryLabel: "Tirar um copo",
    secondary() {
      writeWater(readWater() - 1);
    },
  },
};

/** Conteúdo de um widget em um tamanho, reaproveitado pelos cartões da área de trabalho. */
export type WidgetFace = Face;

/**
 * Monta o conteúdo de um widget com dados já disponíveis.
 * @param id Id do catálogo; ids sem desenho devolvem `undefined`.
 * @param size Largura equivalente (1× a 4×) que decide quanto texto aparece.
 * @param feeds Fontes de dados (reais ou de exemplo).
 * @param now Instante usado nos relógios.
 */
export function widgetFace(id: string, size: BarSize, feeds: Feeds, now: Date, config?: string): WidgetFace | undefined {
  return IMPLS[id]?.face({ size, now, feeds, config });
}

/**
 * Monta o conteúdo próprio de um cartão da área de trabalho, quando o widget tem um.
 * @param id Id do catálogo.
 * @param w Largura do cartão, em células.
 * @param h Altura do cartão, em células.
 * @param feeds Fontes de dados.
 * @param now Instante usado nos relógios.
 * @param config Configuração do cartão (JSON), quando o widget a tem.
 * @returns O conteúdo, ou `undefined` se o widget usa a face simples.
 */
export function widgetAreaBody(id: string, w: number, h: number, feeds: Feeds, now: Date, config?: string, uid?: string): AreaBody | undefined {
  return IMPLS[id]?.area?.({ w, h, now, feeds, config, uid });
}

/**
 * Preenche o painel detalhado de um widget (clima, sistema, mídia), se ele tiver um.
 * @param id Id do catálogo.
 * @param root Contêiner que recebe o conteúdo.
 * @param size Largura equivalente.
 * @param feeds Fontes de dados.
 * @returns `true` se o widget tem painel e ele foi preenchido.
 */
export function fillWidgetPanel(id: string, root: HTMLElement, size: BarSize, feeds: Feeds): boolean {
  const impl = IMPLS[id];
  if (!impl?.flyout) return false;
  impl.flyout(root, { size, now: new Date(), feeds });
  return true;
}

/** Fontes de dados que o cartão de um widget na área precisa ligadas. @param id Id do catálogo. */
export function widgetFeedKinds(id: string): readonly FeedKind[] {
  return IMPLS[id]?.feeds ?? [];
}

/**
 * Diz se o widget precisa de configuração antes de funcionar (nenhum atalho, pasta, app ou arquivo escolhido).
 * @param id Id do catálogo.
 * @param config Configuração (JSON) do item da lista ou do cartão.
 */
export function widgetNeedsSetup(id: string, config: string | undefined): boolean {
  return IMPLS[id]?.setup?.(config) === true;
}

/**
 * Diz se o widget está sem dados por algo que a pessoa resolve no painel de opções: cidade, conta, provedor desligado, nenhuma tarefa ou nenhum calendário.
 * Falha de rede e espera não contam: ali o clique não ajudaria.
 * @param id Id do catálogo.
 * @param feeds Fontes de dados.
 */
export function widgetIsBlocked(id: string, feeds: Feeds): boolean {
  const off = (status: string | undefined): boolean => status === "disabled" || status === "needs_auth";
  switch (id) {
    case "wnow":
    case "wcond":
    case "wfore":
      return feeds.weather().phase === "no-city";
    case "claude": {
      const hub = feeds.hub();
      return hub !== null && (hub.claude === null || off(hub.claude.status));
    }
    case "prs":
    case "waiting":
      return off(feeds.hub()?.github.status);
    case "contrib":
      return off(feeds.contrib().status);
    case "tasks":
    case "nexttask":
      return feeds.tasks().length === 0;
    case "next":
    case "dateev":
    case "dateag":
      return feeds.agenda().phase === "none" || feeds.agenda().phase === "auth";
    default:
      return false;
  }
}

/**
 * Abre a janela do Windows para escolher os arquivos da Prateleira ou as Pastas favoritas.
 * @param id `shelf` ou `favs`.
 * @param uid Cartão da área; vazio quando o clique veio da barra.
 * @returns Vazio se deu certo; caso contrário, o aviso para mostrar no widget.
 */
export function pickWidgetPaths(id: string, uid?: string): Promise<string> {
  return pathsCommand("widget_paths_pick", { id, uid: uid ?? null });
}

/**
 * Tira um item da Prateleira ou das Pastas favoritas; o arquivo não é apagado.
 * @param id `shelf` ou `favs`.
 * @param uid Cartão da área; `undefined` na barra.
 * @param index Posição do item.
 * @returns Vazio se deu certo; caso contrário, o aviso para mostrar no widget.
 */
export function removeWidgetPath(id: string, uid: string | undefined, index: number): Promise<string> {
  return pathsCommand("widget_paths_remove", { id, uid: uid ?? null, index });
}

/** Chama um comando de caminhos e devolve o motivo da recusa como texto. @param command Comando do Core. @param args Argumentos. */
async function pathsCommand(command: string, args: Record<string, unknown>): Promise<string> {
  try {
    await invoke(command, args);
    return "";
  } catch (error) {
    return typeof error === "string" ? error : "Não foi possível concluir.";
  }
}

/** Ações do clique, do botão direito e da roda de um widget; vazio se ele só mostra informação. @param id Id do catálogo. */
export function widgetActions(id: string): Pick<WidgetImpl, "click" | "secondary" | "wheel"> {
  const impl = IMPLS[id];
  return { click: impl?.click, secondary: impl?.secondary, wheel: impl?.wheel };
}

/**
 * Roda a ação de um botão desenhado dentro do cartão (`data-act`).
 * @param id Id do catálogo.
 * @param name Nome da ação.
 * @param value Valor que acompanha a ação (minutos do Timer, por exemplo).
 */
export function widgetInnerAction(id: string, name: string, value: string): void {
  IMPLS[id]?.act?.(name, value);
}

/** Avança os contadores (Timer, Cronômetro, Pomodoro) até `now`. @param now Instante atual. */
export function tickWidgetClocks(now: Date): void {
  advanceClocks(now.getTime());
}

/** `true` se algum contador está correndo e a tela precisa redesenhar a cada segundo. */
export function widgetClocksRunning(): boolean {
  return clocksRunning();
}

/**
 * Cria um elemento HTML com classe e texto opcionais.
 * @param tag Nome da tag.
 * @param className Classe CSS, quando houver.
 * @param text Texto simples, quando houver (nunca HTML).
 */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * Monta uma lista de pares rótulo/valor para os painéis.
 * @param rows Pares `[rótulo, valor]` na ordem de exibição.
 */
function definitionList(rows: ReadonlyArray<[string, string]>): HTMLDListElement {
  const list = el("dl", "taskbar-bar-flyout-list");
  // Um par dt/dd por linha mantém a leitura em duas colunas.
  for (const [label, value] of rows) list.append(el("dt", undefined, label), el("dd", undefined, value));
  return list;
}

/**
 * Preenche o painel do clima: condição atual e próximos dias.
 * @param root Contêiner do painel.
 * @param view Previsão validada.
 */
function fillWeatherFlyout(root: HTMLElement, view: WeatherView): void {
  const now = el("div", "taskbar-bar-flyout-weather");
  const icon = el("span", "tokibi-weather-icon taskbar-bar-flyout-weather-icon");
  setWeatherIconKind(icon, view.now.kind);
  const copy = el("div");
  const temperature = view.now.temperature === null ? "--°" : `${Math.round(view.now.temperature)}°`;
  copy.append(el("strong", undefined, `${temperature} · ${WEATHER_LABEL[view.now.kind]}`), el("small", undefined, view.city));
  now.append(icon, copy);
  root.append(now);
  const extras: Array<[string, string]> = [];
  if (view.humidity !== null) extras.push(["Umidade", `${Math.round(view.humidity)}%`]);
  if (view.rain !== null) extras.push(["Chuva", `${Math.round(view.rain)}%`]);
  if (view.wind !== null) extras.push(["Vento", `${Math.round(view.wind)} km/h`]);
  if (extras.length > 0) root.append(definitionList(extras));
  const days = el("ol", "taskbar-bar-flyout-days");
  // Cada dia vira uma linha com o nome, o desenho e as temperaturas.
  for (const day of view.daily.slice(0, 5)) days.append(dayRow(day));
  if (days.childElementCount > 0) root.append(days);
}

/**
 * Cria a linha de um dia da previsão.
 * @param day Ponto diário (máxima em `temperature`, mínima em `low`).
 */
function dayRow(day: WeatherPoint): HTMLLIElement {
  const row = el("li");
  const icon = el("span", "tokibi-weather-icon");
  setWeatherIconKind(icon, day.kind);
  const high = day.temperature === null ? "--" : String(Math.round(day.temperature));
  const low = day.low === null ? "--" : String(Math.round(day.low));
  row.append(el("span", undefined, plain(weekdayShort.format(localDate(day.time)))), icon, el("span", undefined, `${high}° / ${low}°`));
  return row;
}

/** Elementos de um widget montado na barra. */
interface BarNode {
  entry: TaskbarWidgetEntry;
  root: HTMLElement;
  lead: HTMLElement;
  copy: HTMLElement;
  strong: HTMLElement;
  small: HTMLElement;
  bar: HTMLElement;
  fill: HTMLElement;
  /** Botões anterior / tocar-pausar / próxima da mídia (só em 4×). */
  ctl: HTMLElement;
  /** Botão de tocar/pausar dentro de `ctl`, cujo símbolo muda com o estado. */
  toggle: HTMLElement;
  /** Última face escrita, para não mexer no DOM sem necessidade. */
  last: string;
}

/** Faixa extra de widgets à esquerda dos ícones do Windows (só barras horizontais). */
export interface BarLanes {
  /** Elemento `.taskbar-preview-widgets` que recebe os widgets da esquerda. */
  host: HTMLElement;
  /** Largura, em pixels CSS, que a faixa pode ocupar. */
  room: number;
  /** Coordenada X (na janela) em que os ícones do Windows começam: à esquerda dela vale a faixa esquerda. */
  split: number;
}

/** Controle devolvido por `mountBarWidgets`. */
export interface BarWidgetsHandle {
  /**
   * Aplica a lista de widgets e o espaço disponível; o que não couber à direita continua na faixa da esquerda
   * (se houver) e só então vira o bloco "+N".
   * @param entries Lista salva do usuário, na ordem da barra.
   * @param available Largura (ou altura, na barra lateral), em pixels CSS, que os widgets podem ocupar.
   * @param vertical `true` nas barras laterais, onde cada widget vira um encaixe compacto de `VERTICAL_SLOT` px.
   * @param lanes Faixa à esquerda dos ícones; ausente quando não há espaço livre ali.
   */
  update(entries: readonly TaskbarWidgetEntry[], available: number, vertical?: boolean, lanes?: BarLanes): void;
  /** Painel suspenso (só no modo interativo); o chamador inclui seu retângulo na região clicável. */
  readonly flyout: HTMLElement | undefined;
  /**
   * Marca o widget escolhido no modo de edição (`data-edit-selected`); sem id, desmarca.
   * @param id Widget escolhido.
   */
  select(id: string | undefined): void;
  /**
   * Retângulo, na janela, de um widget desenhado agora (some quando ele está oculto ou foi removido).
   * @param id Widget procurado.
   */
  rect(id: string): DOMRect | undefined;
  /** Fecha o painel suspenso. */
  closeFlyout(): void;
  /**
   * Itens do menu do botão direito de um widget: a ação dele, quando há, e Configurar.
   * @param id Widget sob o ponteiro.
   */
  menuOf(id: string): BarMenuEntry[];
  /** Desliga assinaturas e timers. */
  dispose(): void;
}

/** Item que um widget acrescenta ao menu do botão direito da barra. */
export interface BarMenuEntry {
  label: string;
  run(): void;
}

/** Opções de `mountBarWidgets`. */
export interface BarWidgetsOptions {
  /** Fontes de dados (reais na barra, fixas nas prévias). */
  feeds: Feeds;
  /** `true` na janela da barra: botões, relógio andando e painéis. `false` nas prévias da janela principal. */
  interactive: boolean;
  /** Elemento onde o painel suspenso é inserido (a própria barra); só no modo interativo. */
  flyoutHost?: HTMLElement;
  /** Chamado quando o painel suspenso abre, fecha ou muda de tamanho, para a barra refazer a região clicável. */
  onLayout?: () => void;
  /** Chamado ao soltar um widget arrastado, com a lista já reordenada (e o lado novo). Sem isso o arrastar fica desligado. */
  onReorder?: (next: TaskbarWidgetEntry[]) => void;
  /** Chamado quando o arrastar começa (`true`) e termina (`false`), para a barra cobrir a faixa inteira com o ponteiro. */
  onDragState?: (active: boolean) => void;
  /**
   * Abre as opções de um widget ao lado dele.
   * @param id Widget.
   * @param anchor Lugar dele na janela; o do bloco "+N" quando ele está oculto.
   */
  onConfigure?: (id: string, anchor: DOMRect) => void;
  /** Chamado quando o ponteiro chega perto de algo que abre as opções, para elas já estarem carregadas no clique. */
  onPrepare?: () => void;
  /** Mostra um aviso curto na barra. */
  onNotice?: (text: string) => void;
  /**
   * Modo de edição: o clique só escolhe o widget (sem painel nem ações do widget) e o arrastar reordena.
   * Exige `onReorder` e `flyoutHost` para o arrastar funcionar.
   */
  editor?: { onPick(id: string): void };
}

/** Onde um widget arrastado foi solto: o lado dos ícones e o vizinho de referência. */
interface DropTarget {
  side: "left" | "right";
  /** Id do widget que passa a ficar logo depois do solto. */
  before?: string;
  /** Id do widget que passa a ficar logo antes do solto. */
  after?: string;
}

/**
 * Move um widget na lista e grava o lado em que ele foi solto.
 * @param list Lista atual da barra.
 * @param id Widget arrastado.
 * @param drop Destino escolhido.
 * @returns A lista nova, ou `undefined` se nada mudou.
 */
function moveEntry(list: readonly TaskbarWidgetEntry[], id: string, drop: DropTarget): TaskbarWidgetEntry[] | undefined {
  const moving = list.find((entry) => entry.id === id);
  if (!moving) return undefined;
  const rest = list.filter((entry) => entry.id !== id);
  const { side: _previous, ...plain } = moving;
  const moved: TaskbarWidgetEntry = drop.side === "left" ? { ...plain, side: "left" } : plain;
  const anchor = drop.before ?? drop.after;
  let index = anchor ? rest.findIndex((entry) => entry.id === anchor) : -1;
  if (index >= 0) {
    if (!drop.before) index += 1;
  } else {
    // Faixa vazia: à esquerda entra no começo da lista; à direita, no fim.
    index = drop.side === "left" ? 0 : rest.length;
  }
  const next = [...rest.slice(0, index), moved, ...rest.slice(index)];
  const key = (entries: readonly TaskbarWidgetEntry[]): string => entries.map((entry) => `${entry.id}:${entry.side ?? ""}`).join("|");
  return key(next) === key(list) ? undefined : next;
}

/**
 * Desenha o elemento da esquerda do widget: clima 3D, anel, folha de calendário, capa ou ícone.
 * @param lead Elemento da esquerda (na barra `.taskbar-bar-widget-lead`, nos cartões `.dw-lead`).
 * @param face Conteúdo atual do widget.
 * @param base Classe base do elemento, que é mantida junto das classes de cada variante.
 */
export function paintLead(lead: HTMLElement, face: Face, base = "taskbar-bar-widget-lead"): void {
  lead.style.removeProperty("--p");
  lead.style.removeProperty("--badge");
  delete lead.dataset.renderedWeatherKind;
  if (face.weather) {
    lead.className = `${base} tokibi-weather-icon`;
    setWeatherIconKind(lead, face.weather);
  } else if (face.leaf) {
    lead.className = `${base} is-leaf`;
    lead.replaceChildren(el("i", undefined, face.leaf.band), el("b", undefined, face.leaf.day));
  } else if (face.ring !== undefined) {
    lead.className = `${base} is-ring`;
    lead.style.setProperty("--p", String(Math.round(Math.max(0, Math.min(1, face.ring)) * 100)));
    lead.replaceChildren(el("span", undefined, face.ringText ?? ""));
  } else if (face.badge) {
    lead.className = `${base} is-badge`;
    lead.style.setProperty("--badge", face.badge.color);
    lead.replaceChildren(el("span", undefined, face.badge.letter));
  } else if (face.art) {
    lead.className = `${base} is-art`;
    const cover = document.createElement("img");
    cover.src = face.art;
    cover.alt = "";
    lead.replaceChildren(cover);
  } else {
    lead.className = base;
    if (face.symbol) {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
      use.setAttribute("href", `./icons/taskbar-icons.svg#${face.symbol}`);
      svg.append(use);
      lead.replaceChildren(svg);
    } else {
      lead.replaceChildren();
    }
  }
}

/**
 * Desenha os widgets da lista dentro de `container` e os mantém atualizados.
 * @param container Elemento `.taskbar-preview-widgets` que recebe os widgets.
 * @param options Fontes de dados e modo (interativo ou prévia).
 * @returns Controle para atualizar a lista, fechar painéis e desligar tudo.
 */
export function mountBarWidgets(container: HTMLElement, options: BarWidgetsOptions): BarWidgetsHandle {
  const { feeds, interactive } = options;
  const nodes = new Map<string, BarNode>();
  const subscriptions = new Map<FeedKind, () => void>();
  let entries: readonly TaskbarWidgetEntry[] = [];
  let visibleIds: string[] = [];
  let hiddenIds: string[] = [];
  let more: HTMLButtonElement | HTMLSpanElement | undefined;
  let tick = 0;
  let frame = 0;
  let disposed = false;
  let flyout: HTMLElement | undefined;
  let flyoutOwner = "";
  let flyoutAnchor: HTMLElement | undefined;
  /** `true` com o botão do mouse apertado no painel: refazê-lo nessa hora faria o clique se perder. */
  let flyoutPressed = false;
  // Faixa da esquerda do último `update`, orientação da barra e estado do arrastar.
  let lanes: BarLanes | undefined;
  let laneHost: HTMLElement | undefined;
  let laidVertical = false;
  let dragging = false;
  let justDragged = false;
  /** Widget marcado no modo de edição; reaplicado depois de cada `update`. */
  let editSelected = "";
  if (interactive && options.flyoutHost) {
    flyout = el("div", "taskbar-bar-flyout");
    flyout.hidden = true;
    flyout.setAttribute("role", "dialog");
    options.flyoutHost.append(flyout);
  }

  /**
   * Abre as opções de um widget ao lado dele e fecha o painel suspenso.
   * @param id Widget.
   */
  function configure(id: string): void {
    const root = nodes.get(id)?.root;
    const anchor = root?.isConnected ? root : more;
    if (!anchor) return;
    const place = anchor.getBoundingClientRect();
    closeFlyout();
    options.onConfigure?.(id, place);
  }

  /** Diz se falta algo que a pessoa precisa escolher ou ligar. @param entry Item da lista. */
  const needsSetup = (entry: TaskbarWidgetEntry): boolean => widgetNeedsSetup(entry.id, entry.config) || widgetIsBlocked(entry.id, feeds);

  /**
   * Cria os elementos de um widget.
   * @param entry Item da lista (id, tamanho, ligado).
   */
  function createNode(entry: TaskbarWidgetEntry): BarNode {
    const root = interactive ? el("button", "taskbar-preview-widget taskbar-bar-widget") : el("span", "taskbar-preview-widget taskbar-bar-widget");
    if (root instanceof HTMLButtonElement) root.type = "button";
    root.dataset.barWidget = entry.id;
    const lead = el("span", "taskbar-bar-widget-lead");
    const copy = el("span", "taskbar-bar-widget-copy");
    const strong = el("strong");
    const small = el("small");
    copy.append(strong, small);
    const bar = el("i", "taskbar-bar-widget-bar");
    const fill = el("b");
    bar.append(fill);
    // Controles da mídia: três botões pequenos desenhados dentro do widget, sem botão aninhado.
    const ctl = el("span", "taskbar-bar-widget-ctl");
    ctl.hidden = true;
    let toggle = ctl;
    for (const [action, symbol] of [["previous", "⏮"], ["play_pause", "▶"], ["next", "⏭"]] as const) {
      const key = el("span", undefined, symbol);
      key.dataset.act = action;
      if (action === "play_pause") toggle = key;
      ctl.append(key);
    }
    root.append(lead, copy, bar, ctl);
    const node: BarNode = { entry, root, lead, copy, strong, small, bar, fill, ctl, toggle, last: "" };
    if (interactive) bindNode(node);
    return node;
  }

  /**
   * Liga clique e roda do mouse de um widget interativo. O botão direito é do menu da barra, que usa `menuOf`.
   * @param node Widget já criado.
   */
  function bindNode(node: BarNode): void {
    const impl = IMPLS[node.entry.id];
    if (!impl) return;
    const editor = options.editor;
    if (editor) {
      // Edição: o clique escolhe o widget; nada abre nem aciona. O arrastar logo depois de soltar não conta como clique.
      node.root.addEventListener("click", (event) => {
        event.preventDefault();
        if (justDragged) return;
        editor.onPick(node.entry.id);
      });
      node.root.addEventListener("pointerdown", (event) => armDrag(node, event));
      node.root.addEventListener("dragstart", (event) => event.preventDefault());
      return;
    }
    // Arrastar: o clique que vem logo depois de soltar não pode abrir o painel nem acionar botões.
    node.root.addEventListener("click", (event) => {
      if (!justDragged) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
    node.root.addEventListener("pointerdown", (event) => armDrag(node, event));
    // Capa de mídia e ícones são imagens: sem isto o navegador começa o "arrastar imagem" dele e cancela o nosso.
    node.root.addEventListener("dragstart", (event) => event.preventDefault());
    // Os botões da mídia agem sozinhos e não abrem o painel do widget.
    node.ctl.addEventListener("click", (event) => {
      event.stopPropagation();
      const target = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>("[data-act]") : null;
      const action = target?.dataset.act;
      if (action === "previous" || action === "play_pause" || action === "next") feeds.control(action);
    });
    node.root.addEventListener("click", () => {
      // Falta algo: em vez de um painel vazio, abre as opções do widget. A Prateleira e as Pastas vão direto à escolha.
      if (needsSetup(node.entry)) {
        const { id } = node.entry;
        if (id === "shelf" || id === "favs") void pickWidgetPaths(id).then((text) => { if (text) options.onNotice?.(text); });
        else configure(id);
        return;
      }
      if (impl.click) {
        impl.click({ config: node.entry.config });
        renderFaces();
        schedule();
      } else if (impl.flyout) {
        toggleFlyout(node.entry.id, node.root);
      }
    });
    node.root.addEventListener("pointerenter", () => { if (needsSetup(node.entry)) options.onPrepare?.(); });
    if (impl.wheel) {
      node.root.addEventListener("wheel", (event) => {
        event.preventDefault();
        impl.wheel?.(event.deltaY < 0 ? 1 : -1);
        renderFaces();
      }, { passive: false });
    }
  }

  /**
   * Prepara o arrastar de um widget: só vira arrastar depois que o ponteiro anda `DRAG_START` px com o botão apertado.
   * @param node Widget sob o ponteiro.
   * @param down Evento de botão apertado.
   */
  function armDrag(node: BarNode, down: PointerEvent): void {
    const host = options.flyoutHost;
    if (!host || !options.onReorder || down.button !== 0 || dragging) return;
    const vertical = laidVertical;
    /** Coordenada do ponteiro no eixo da barra. */
    const axis = (event: { clientX: number; clientY: number }): number => (vertical ? event.clientY : event.clientX);
    const origin = axis(down);
    let ghost: HTMLElement | undefined;
    let marker: HTMLElement | undefined;
    let box: DOMRect | undefined;
    let drop: DropTarget | undefined;

    /** Encerra o gesto; `commit` grava a nova posição. */
    const finish = (commit: boolean): void => {
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", onUp);
      document.removeEventListener("pointercancel", onCancel);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("blur", onCancel);
      if (!ghost) return;
      ghost.remove();
      marker?.remove();
      delete node.root.dataset.dragging;
      dragging = false;
      justDragged = true;
      window.setTimeout(() => { justDragged = false; }, 60);
      options.onDragState?.(false);
      const next = commit && drop ? moveEntry(entries, node.entry.id, drop) : undefined;
      if (next) options.onReorder?.(next);
    };

    /** Cria o "fantasma" que acompanha o ponteiro e a marca de encaixe. */
    const begin = (): void => {
      box = node.root.getBoundingClientRect();
      const hostBox = host.getBoundingClientRect();
      closeFlyout();
      ghost = el("span", "taskbar-preview-widgets taskbar-bar-ghost");
      const copy = node.root.cloneNode(true) as HTMLElement;
      copy.removeAttribute("data-bar-widget");
      copy.tabIndex = -1;
      ghost.append(copy);
      ghost.style.left = `${box.left - hostBox.left}px`;
      ghost.style.top = `${box.top - hostBox.top}px`;
      ghost.style.width = `${box.width}px`;
      ghost.style.height = `${box.height}px`;
      marker = el("span", "taskbar-bar-drop");
      host.append(ghost, marker);
      node.root.dataset.dragging = "";
      try { node.root.setPointerCapture(down.pointerId); } catch { /* sem captura, os eventos seguem pelo documento */ }
      dragging = true;
      options.onDragState?.(true);
    };

    /** Leva o fantasma ao ponteiro e mostra onde o widget vai encaixar. */
    const follow = (event: PointerEvent): void => {
      if (!ghost || !marker || !box) return;
      const pointer = axis(event);
      const hostBox = host.getBoundingClientRect();
      ghost.style.transform = vertical ? `translateY(${pointer - origin}px)` : `translateX(${pointer - origin}px)`;
      // Vale o centro do widget arrastado (não o ponto em que ele foi agarrado): um widget largo, agarrado na ponta, entra na faixa quando o desenho entra.
      const point = (vertical ? box.top + box.height / 2 : box.left + box.width / 2) + (pointer - origin);
      const side: "left" | "right" = lanes && !vertical && point < lanes.split ? "left" : "right";
      const holder = side === "left" && lanes ? lanes.host : container;
      const peers = [...holder.querySelectorAll<HTMLElement>("[data-bar-widget]")].filter((peer) => peer !== node.root);
      const target: DropTarget = { side };
      let edge: number | undefined;
      for (const peer of peers) {
        const rect = peer.getBoundingClientRect();
        const center = vertical ? rect.top + rect.height / 2 : rect.left + rect.width / 2;
        if (point < center) {
          target.before = peer.dataset.barWidget;
          edge = vertical ? rect.top : rect.left;
          break;
        }
        target.after = peer.dataset.barWidget;
        edge = vertical ? rect.bottom : rect.right;
      }
      if (edge === undefined) {
        // Faixa vazia: a marca fica na ponta da moldura (encostada nos ícones, à esquerda).
        const frame = (holder.parentElement ?? holder).getBoundingClientRect();
        edge = vertical ? frame.top + 8 : side === "left" ? frame.right - 8 : frame.left + 8;
      }
      drop = target;
      if (vertical) {
        marker.style.left = `${box.left - hostBox.left}px`;
        marker.style.top = `${edge - hostBox.top - 1}px`;
        marker.style.width = `${box.width}px`;
        marker.style.height = "3px";
      } else {
        marker.style.left = `${edge - hostBox.left - 1}px`;
        marker.style.top = `${box.top - hostBox.top}px`;
        marker.style.width = "3px";
        marker.style.height = `${box.height}px`;
      }
    };

    function onMove(event: PointerEvent): void {
      if (event.pointerId !== down.pointerId) return;
      if (!ghost) {
        if (Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY) < DRAG_START) return;
        // Soltou fora da janela sem que a barra soubesse: não começa um arrastar sem botão.
        if (event.buttons === 0) {
          finish(false);
          return;
        }
        begin();
      }
      follow(event);
    }
    function onUp(event: PointerEvent): void {
      if (event.pointerId === down.pointerId) finish(true);
    }
    function onCancel(): void {
      finish(false);
    }
    function onKey(event: KeyboardEvent): void {
      if (event.key === "Escape" && ghost) {
        event.stopPropagation();
        finish(false);
      }
    }
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", onUp);
    document.addEventListener("pointercancel", onCancel);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("blur", onCancel);
  }

  /**
   * Escreve a face de um widget no DOM só se algo mudou.
   * @param node Widget a atualizar.
   * @param now Instante usado nos relógios.
   */
  function paint(node: BarNode, now: Date): void {
    const impl = IMPLS[node.entry.id];
    if (!impl) return;
    const face = impl.face({ size: node.entry.size, now, feeds, config: node.entry.config });
    // A capa pode ser grande: entra na assinatura só por tamanho e final, não inteira a cada quadro.
    const signature = JSON.stringify([node.entry.size, { ...face, art: face.art ? `${face.art.length}:${face.art.slice(-24)}` : undefined }]);
    if (signature === node.last) return;
    node.last = signature;
    const size = node.entry.size;
    node.root.dataset.size = String(size);
    node.root.dataset.tone = face.tone ?? "";
    node.root.dataset.kind = face.leaf ? "leaf" : face.ring !== undefined ? "ring" : face.art ? "art" : face.badge ? "badge" : "";
    node.root.style.setProperty("--bar-widget-width", String(BAR_SIZE_WIDTH[size]));
    node.root.title = face.label;
    node.root.setAttribute("aria-label", face.label);
    paintLead(node.lead, face);
    node.lead.hidden = !face.weather && !face.symbol && !face.leaf && face.ring === undefined && !face.art && !face.badge;
    node.strong.textContent = face.text;
    node.small.textContent = face.detail ?? "";
    // Anel e folha já ocupam a lateral: a segunda linha só entra a partir de 3×.
    const detailFrom = face.leaf || face.ring !== undefined ? 3 : 2;
    node.small.hidden = !face.detail || size < detailFrom;
    // Na folha de calendário pequena (1× e 2×) o número já está desenhado dentro dela.
    node.strong.hidden = (Boolean(face.leaf) && size < 3) || !face.text;
    node.copy.hidden = node.strong.hidden && node.small.hidden;
    node.bar.hidden = face.bar === undefined || size < 3 || face.ring !== undefined;
    if (face.bar !== undefined) node.fill.style.width = `${Math.round(Math.max(0, Math.min(1, face.bar)) * 100)}%`;
    node.ctl.hidden = !face.controls;
    if (face.controls) {
      node.toggle.textContent = face.controls.playing ? "❚❚" : "▶";
      const [previous, , next] = Array.from(node.ctl.children) as HTMLElement[];
      previous.dataset.off = face.controls.previous ? "" : "1";
      node.toggle.dataset.off = face.controls.toggle ? "" : "1";
      next.dataset.off = face.controls.next ? "" : "1";
    }
  }

  /** Redesenha todos os widgets visíveis, o bloco "+N" e o painel aberto. */
  function renderFaces(): void {
    if (disposed) return;
    const now = new Date();
    advanceClocks(now.getTime());
    // Só os widgets presentes na barra gastam trabalho de desenho.
    for (const id of visibleIds) {
      const node = nodes.get(id);
      if (node) paint(node, now);
    }
    if (flyout && !flyout.hidden && flyoutOwner && !flyoutPressed) {
      fillFlyout(now);
      placeFlyout();
      options.onLayout?.();
    }
  }

  /** Pede um redesenho no próximo quadro; várias notificações seguidas viram uma só. */
  function queueRender(): void {
    if (frame || disposed) return;
    frame = window.requestAnimationFrame(() => {
      frame = 0;
      renderFaces();
    });
  }

  /** Reprograma o relógio interno: 1 s com contador correndo, 15 s caso contrário. */
  function schedule(): void {
    window.clearTimeout(tick);
    if (!interactive || disposed || (visibleIds.length === 0 && !flyoutOwner)) return;
    tick = window.setTimeout(() => {
      renderFaces();
      schedule();
    }, clocksRunning() ? 1_000 : 15_000);
  }

  /**
   * Liga as fontes de dados que os widgets ligados pedem e desliga as que ninguém mais usa.
   * @param wanted Fontes necessárias agora.
   */
  function syncFeeds(wanted: ReadonlySet<FeedKind>): void {
    // Cancela primeiro as fontes que saíram da lista para não deixar coleta rodando à toa.
    for (const [kind, stop] of [...subscriptions]) {
      if (wanted.has(kind)) continue;
      stop();
      subscriptions.delete(kind);
    }
    for (const kind of wanted) {
      if (!subscriptions.has(kind)) subscriptions.set(kind, feeds.subscribe(kind, queueRender));
    }
  }

  /**
   * Conteúdo do painel aberto; refeito a cada atualização de dados.
   * @param now Instante atual.
   */
  function fillFlyout(now: Date): void {
    if (!flyout) return;
    flyout.replaceChildren();
    if (flyoutOwner === "more") {
      flyout.append(el("h3", undefined, "Mais widgets"));
      const list = el("ul", "taskbar-bar-flyout-more");
      // Cada widget sem espaço vira uma linha com a face de 3×.
      for (const id of hiddenIds) {
        const node = nodes.get(id);
        const impl = IMPLS[id];
        if (!node || !impl) continue;
        const face = impl.face({ size: 3, now, feeds, config: node.entry.config });
        const row = el("li");
        row.append(el("strong", undefined, face.text), el("small", undefined, face.detail ?? widgetById(id)?.name ?? ""));
        if (options.onConfigure) row.append(configureButton(id));
        list.append(row);
      }
      flyout.append(list);
      return;
    }
    const impl = IMPLS[flyoutOwner];
    const node = nodes.get(flyoutOwner);
    if (impl?.flyout && node) impl.flyout(flyout, { size: node.entry.size, now, feeds, config: node.entry.config });
    if (options.onConfigure) flyout.append(configureButton(flyoutOwner));
  }

  /** Cria o botão que abre as opções de um widget a partir do painel. @param id Widget. */
  function configureButton(id: string): HTMLButtonElement {
    const button = el("button", "taskbar-bar-flyout-configure", "Configurar");
    button.type = "button";
    button.dataset.configure = id;
    button.setAttribute("aria-label", `Configurar ${widgetById(id)?.name ?? id}`);
    return button;
  }

  /**
   * Abre o painel de um widget (ou fecha, se já era o dele).
   * @param owner Id do widget, ou `"more"` para o bloco "+N".
   * @param anchor Botão acima do qual o painel aparece.
   */
  function toggleFlyout(owner: string, anchor: HTMLElement): void {
    if (!flyout) return;
    if (!flyout.hidden && flyoutOwner === owner) {
      closeFlyout();
      return;
    }
    flyoutOwner = owner;
    flyoutAnchor = anchor;
    flyout.hidden = false;
    fillFlyout(new Date());
    placeFlyout();
    options.onLayout?.();
    schedule();
  }

  /** Posiciona o painel junto ao botão, respeitando a borda em que a barra está. */
  function placeFlyout(): void {
    if (!flyout || !flyoutAnchor || flyout.hidden) return;
    const host = options.flyoutHost;
    const edge = host?.dataset.edge ?? "bottom";
    const anchor = flyoutAnchor.getBoundingClientRect();
    const width = flyout.offsetWidth || 260;
    const height = flyout.offsetHeight || 160;
    flyout.style.removeProperty("left");
    flyout.style.removeProperty("top");
    flyout.style.removeProperty("right");
    flyout.style.removeProperty("bottom");
    if (edge === "left" || edge === "right") {
      flyout.style.top = `${Math.max(6, Math.min(anchor.top, window.innerHeight - height - 6))}px`;
      if (edge === "left") flyout.style.left = `${anchor.right + 8}px`;
      else flyout.style.right = `${window.innerWidth - anchor.left + 8}px`;
      return;
    }
    flyout.style.left = `${Math.max(6, Math.min(anchor.left + anchor.width / 2 - width / 2, window.innerWidth - width - 6))}px`;
    if (edge === "top") flyout.style.top = `${anchor.bottom + 8}px`;
    else flyout.style.bottom = `${window.innerHeight - anchor.top + 8}px`;
  }

  /** Fecha o painel suspenso e esquece o dono. */
  function closeFlyout(): void {
    if (!flyout) return;
    flyout.hidden = true;
    flyoutPressed = false;
    flyoutOwner = "";
    flyoutAnchor = undefined;
    flyout.replaceChildren();
    options.onLayout?.();
  }

  if (interactive) {
    // Clique fora do painel e do widget que o abriu fecha o painel; perder o foco do Windows também.
    document.addEventListener("pointerdown", (event) => {
      if (!flyout || flyout.hidden) return;
      const target = event.target as Node | null;
      if (target && (flyout.contains(target) || flyoutAnchor?.contains(target))) return;
      closeFlyout();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeFlyout();
    });
    window.addEventListener("blur", closeFlyout);
    // O painel é refeito a cada leitura nova; com o botão apertado, espera o clique terminar.
    flyout?.addEventListener("pointerdown", () => { flyoutPressed = true; });
    for (const end of ["pointerup", "pointercancel"]) window.addEventListener(end, () => { flyoutPressed = false; });
    /** Botão Configurar (ou Ligar a agenda) sob o evento, com o widget dono dele. */
    const configureTarget = (event: Event): string => (event.target instanceof Element ? event.target.closest<HTMLElement>("[data-configure]")?.dataset.configure ?? "" : "");
    flyout?.addEventListener("pointerover", (event) => { if (configureTarget(event)) options.onPrepare?.(); });
    flyout?.addEventListener("click", (event) => {
      const id = configureTarget(event);
      if (id) configure(id);
    });
    // Outra janela (outro monitor) mexeu na água: mostra o valor novo.
    window.addEventListener("storage", (event) => {
      if (event.key === WATER_KEY) queueRender();
    });
  }

  return {
    update(next, available, vertical = false, laneSetup) {
      entries = next;
      laidVertical = vertical;
      lanes = vertical ? undefined : laneSetup;
      const ready = entries.filter((entry) => entry.enabled && BAR_READY_IDS.has(entry.id) && IMPLS[entry.id] !== undefined);
      /** Espaço que um widget ocupa na direção da barra. */
      const span = (entry: TaskbarWidgetEntry): number => (vertical ? VERTICAL_SLOT : BAR_SIZE_WIDTH[entry.size]);
      const moreSpan = vertical ? VERTICAL_SLOT : MORE_WIDTH;
      const laneRoom = lanes ? Math.max(0, lanes.room) : 0;
      /** Quantos widgets, do começo de `list`, cabem em `room` (com o espaço entre eles). */
      const fit = (list: readonly TaskbarWidgetEntry[], room: number): number => {
        let used = 0;
        let count = 0;
        for (const entry of list) {
          const need = used + (count > 0 ? BAR_GAP : 0) + span(entry);
          if (need > room) break;
          used = need;
          count += 1;
        }
        return count;
      };
      /**
       * Reparte a lista entre a direita e a esquerda dos ícones. Os fixados à esquerda ficam lá; o que não cabe à
       * direita continua na esquerda; o que não cabe em nenhuma fica oculto (bloco "+N").
       * @param reserve Lado que guarda um lugar para o bloco "+N".
       */
      const split = (reserve: "" | "right" | "left"): { right: TaskbarWidgetEntry[]; left: TaskbarWidgetEntry[]; hidden: TaskbarWidgetEntry[] } => {
        const roomRight = available - (reserve === "right" ? moreSpan + BAR_GAP : 0);
        const roomLeft = laneRoom - (reserve === "left" ? moreSpan + BAR_GAP : 0);
        const rightQueue = ready.filter((entry) => !(laneRoom > 0 && entry.side === "left"));
        const right = rightQueue.slice(0, fit(rightQueue, roomRight));
        if (laneRoom <= 0) return { right, left: [], hidden: rightQueue.slice(right.length) };
        const spilled = new Set(rightQueue.slice(right.length));
        const leftQueue = ready.filter((entry) => entry.side === "left" || spilled.has(entry));
        const left = leftQueue.slice(0, fit(leftQueue, roomLeft));
        return { right, left, hidden: leftQueue.slice(left.length) };
      };
      let layout = split("");
      let moreSide: "" | "right" | "left" = "";
      if (layout.hidden.length > 0) {
        moreSide = available >= moreSpan ? "right" : laneRoom >= moreSpan ? "left" : "";
        if (moreSide) layout = split(moreSide);
      }
      visibleIds = [...layout.left, ...layout.right].map((entry) => entry.id);
      hiddenIds = layout.hidden.map((entry) => entry.id);
      // Reaproveita cada elemento para preservar o estado de foco e evitar piscadas.
      for (const entry of ready) {
        const existing = nodes.get(entry.id);
        if (existing) {
          // Tamanho ou configuração novos pedem redesenho, mesmo que a face venha igual.
          if (existing.entry.size !== entry.size || existing.entry.config !== entry.config) existing.last = "";
          existing.entry = entry;
        } else {
          nodes.set(entry.id, createNode(entry));
        }
      }
      for (const id of [...nodes.keys()]) {
        if (!ready.some((entry) => entry.id === id)) nodes.delete(id);
      }
      /** Elementos dos widgets de `list`, na ordem. */
      const rootsOf = (list: readonly TaskbarWidgetEntry[]): HTMLElement[] => list.flatMap((entry) => {
        const node = nodes.get(entry.id);
        return node ? [node.root] : [];
      });
      const rightChildren = rootsOf(layout.right);
      const leftChildren = rootsOf(layout.left);
      if (hiddenIds.length > 0 && moreSide) {
        if (!more) {
          more = interactive ? el("button", "taskbar-preview-widget taskbar-bar-widget taskbar-bar-more") : el("span", "taskbar-preview-widget taskbar-bar-widget taskbar-bar-more");
          if (more instanceof HTMLButtonElement) {
            more.type = "button";
            more.addEventListener("click", () => toggleFlyout("more", more as HTMLElement));
          }
        }
        const moreText = `+${hiddenIds.length}`;
        if (more.textContent !== moreText) more.textContent = moreText;
        more.style.setProperty("--bar-widget-width", String(MORE_WIDTH));
        more.setAttribute("aria-label", `Mais ${hiddenIds.length} widgets sem espaço na barra`);
        more.title = `Mais ${hiddenIds.length} widgets`;
        (moreSide === "left" ? leftChildren : rightChildren).push(more);
      } else {
        more?.remove();
        more = undefined;
        if (flyoutOwner === "more") closeFlyout();
      }
      /** Só mexe no DOM quando a fila mudou, para não perder foco ou hover a cada medição da barra. */
      const place = (host: HTMLElement, children: HTMLElement[]): void => {
        const current = Array.from(host.children);
        if (current.length !== children.length || current.some((child, index) => child !== children[index])) {
          host.replaceChildren(...children);
        }
        host.hidden = children.length === 0;
      };
      place(container, rightChildren);
      // A faixa da esquerda pode sumir (barra lateral, pouco espaço): esvazia a que ficou para trás.
      if (laneHost && laneHost !== lanes?.host) place(laneHost, []);
      laneHost = lanes?.host;
      if (lanes) place(lanes.host, leftChildren);
      const wanted = new Set<FeedKind>();
      // Só entram as fontes dos widgets ligados, inclusive os que estão no bloco "+N".
      for (const entry of ready) for (const kind of [...(IMPLS[entry.id]?.feeds ?? []), ...(IMPLS[entry.id]?.barFeeds ?? [])]) wanted.add(kind);
      if (interactive) syncFeeds(wanted);
      renderFaces();
      placeFlyout();
      schedule();
      if (editSelected) for (const [nodeId, node] of nodes) node.root.toggleAttribute("data-edit-selected", nodeId === editSelected);
    },
    get flyout() {
      return flyout;
    },
    select(id) {
      editSelected = id ?? "";
      for (const [nodeId, node] of nodes) node.root.toggleAttribute("data-edit-selected", nodeId === editSelected);
    },
    rect(id) {
      const root = nodes.get(id)?.root;
      return root && root.isConnected && !root.hidden ? root.getBoundingClientRect() : undefined;
    },
    closeFlyout,
    menuOf(id) {
      const impl = IMPLS[id];
      if (!impl || !nodes.has(id)) return [];
      const list: BarMenuEntry[] = [];
      const { secondary, secondaryLabel } = impl;
      if (secondary && secondaryLabel) {
        list.push({
          label: secondaryLabel,
          run() {
            secondary();
            renderFaces();
            schedule();
          },
        });
      }
      if (options.onConfigure) list.push({ label: `Configurar ${widgetById(id)?.name ?? id}`, run: () => configure(id) });
      return list;
    },
    dispose() {
      disposed = true;
      window.clearTimeout(tick);
      window.cancelAnimationFrame(frame);
      for (const stop of subscriptions.values()) stop();
      subscriptions.clear();
      flyout?.remove();
    },
  };
}
