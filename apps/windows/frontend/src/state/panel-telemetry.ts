import { cardGpu, cardMeters } from "./panel-choices.js";
import { processEndButton } from "./panel-pc.js";
import { sanitizeProcessIconDataUrl, type GadgetsPcState, type GadgetsSystemTelemetry } from "./gadgets-hub.js";

/** Leituras do coletor aceitas pelos cartões. O Companion pode receber um host anterior, sem parte dos campos. */
export type PanelSystemReadings = Partial<Pick<GadgetsSystemTelemetry,
  | "collectorBackend" | "collectedAtEpoch" | "cpuPercent" | "cpuHistory" | "cpuBrand" | "cpuLogicalCores" | "cpuTempC"
  | "memoryUsedPercent" | "memoryUsedMb" | "memoryTotalMb" | "memoryHistory" | "uptimeSeconds"
  | "gpuName" | "gpuPercent" | "gpuHistory" | "gpuVramUsedMb" | "gpuVramTotalMb" | "gpuSharedMb" | "gpus"
  | "netRxKbps" | "netTxKbps" | "netHistoryKbps" | "netAdapterName" | "disks"
  | "batteryPresent" | "batteryPercent" | "batteryCharging" | "pingHost" | "pingMs" | "pingOk">>
  & { topProcesses?: readonly PanelProcess[]; pc?: Partial<GadgetsPcState> };

/** Processo agregado por executável, sem PID nem caminho. */
interface PanelProcess {
  name: string;
  memoryMb: number;
  cpuPercentTenths: number;
  instanceCount: number;
  iconDataUrl?: string | null;
}

/** Cartão salvo ou camada do Smart Stack. */
interface TelemetryWidget {
  id: string;
  type: string;
  title?: string;
  sub?: string;
  w: number;
  h: number;
  options?: Record<string, string>;
}

/** Prefixo das classes da interface que monta o cartão: Companion (`tm`) ou Painel (`gh-lp`). */
type TelemetryNamespace = "tm" | "gh-lp";

/** Métrica reconhecida. `gputemp` vem de um modelo antigo e não possui leitura no coletor. */
export type PanelMetric = "cpu" | "gpu" | "ram" | "net" | "battery" | "gputemp";

type ProcessSort = "cpu" | "ram";

/** Tipos montados por este módulo. */
const TELEMETRY_TYPES = new Set(["stat", "gauge", "chart", "meters", "gpu", "topprocs", "processes"]);

/** Nomes aceitos na opção salva, incluindo as séries `down` e `up` do modelo Sistema. */
const METRIC_BY_OPTION: Readonly<Record<string, PanelMetric>> = {
  cpu: "cpu", gpu: "gpu", ram: "ram", mem: "ram", memory: "ram", net: "net", rede: "net", down: "net", up: "net",
  battery: "battery", bateria: "battery", gputemp: "gputemp",
};

/** Palavras do título que definem a métrica dos cartões salvos sem opção, na ordem de prioridade. */
const METRIC_WORDS: ReadonlyArray<readonly [PanelMetric, readonly string[]]> = [
  ["gputemp", ["gputemp"]],
  ["gpu", ["gpu", "vídeo", "video"]],
  ["ram", ["ram", "mem", "memória", "memoria"]],
  ["net", ["rede", "net", "down"]],
  ["battery", ["bateria", "battery", "bat"]],
  ["cpu", ["cpu", "processador"]],
];

/** Escolhas de ordenação por cartão. `base` invalida a escolha quando a opção salva muda. */
const processSorts = new Map<string, { base: ProcessSort; sort: ProcessSort }>();

/** Separa uma opção de lista em nomes, aceitando JSON, vírgulas ou uma entrada por linha. */
function optionNames(raw: string): string[] {
  return raw.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
}

/** Procura no título, no subtítulo e no ID de `widget` uma palavra inteira que indique a métrica. */
function metricFromText(widget: Pick<TelemetryWidget, "id" | "title" | "sub">): PanelMetric | undefined {
  const words = new Set(`${widget.title ?? ""} ${widget.sub ?? ""} ${widget.id}`.toLowerCase().split(/[^\p{L}]+/u));
  return METRIC_WORDS.find(([, names]) => names.some((name) => words.has(name)))?.[0];
}

/** Resolve as métricas de `widget`. A opção salva prevalece; o texto atende páginas antigas.
 * @param widget Cartão do Painel, da placa ou de uma camada (entrada).
 * @param fallback Métrica usada quando nem a opção nem o texto informam uma leitura (entrada).
 * @returns Lista sem repetições. Fica vazia somente quando o usuário desmarcou todas as séries.
 */
export function panelMetrics(
  widget: Pick<TelemetryWidget, "id" | "type" | "title" | "sub" | "options">,
  fallback: PanelMetric = "cpu",
): PanelMetric[] {
  const raw = widget.type === "chart" ? widget.options?.metrics ?? widget.options?.metric : widget.options?.metric;
  if (raw !== undefined) {
    const names = optionNames(raw);
    if (!names.length && widget.type === "chart") return [];
    const chosen = names.map((name) => METRIC_BY_OPTION[name]).filter(Boolean);
    if (chosen.length) return [...new Set(chosen)];
  }
  return [metricFromText(widget) ?? fallback];
}

/** Ordenação salva em `widget`. Processos completos mantêm a ordem por memória quando não há opção. */
export function savedProcessSort(widget: Pick<TelemetryWidget, "type" | "options">): ProcessSort {
  const raw = widget.options?.sort?.trim().toLowerCase();
  if (raw === "cpu" || raw === "ram") return raw;
  return widget.type === "processes" ? "ram" : "cpu";
}

/** Devolve uma cópia de `processes` na ordem pedida por `sort`, com a outra medida como desempate. */
export function sortProcesses<T extends Pick<PanelProcess, "memoryMb" | "cpuPercentTenths">>(processes: readonly T[], sort: ProcessSort): T[] {
  return [...processes].sort((a, b) => sort === "cpu"
    ? b.cpuPercentTenths - a.cpuPercentTenths || b.memoryMb - a.memoryMb
    : b.memoryMb - a.memoryMb || b.cpuPercentTenths - a.cpuPercentTenths);
}

/** Guarda nesta tela a ordenação acionada por `button`. O chamador monta o cartão novamente. */
export function applyProcessSort(button: HTMLElement): void {
  const { pwProcsort, pwProcsortBase, pwProcsortFor } = button.dataset;
  if (!pwProcsortFor) return;
  processSorts.set(pwProcsortFor, {
    base: pwProcsortBase === "ram" ? "ram" : "cpu",
    sort: pwProcsort === "ram" ? "ram" : "cpu",
  });
}

/** Limita `value` a um percentual inteiro. */
const percent = (value: number | null | undefined): number => Math.max(0, Math.min(100, Math.round(Number(value) || 0)));

/** Formata `value` com uma casa decimal em PT-BR. */
const decimal = (value: number): string => value.toFixed(1).replace(".", ",");

/** Converte MiB em GB com uma casa decimal. */
const gigabytes = (mb: number | undefined): string => decimal((mb ?? 0) / 1024);

/** Separa valor e unidade de uma taxa em KiB/s, passando a MB/s a partir de 1024. */
function rateParts(kbps: number | undefined): [string, string] {
  const value = Math.max(0, kbps ?? 0);
  return value >= 1024 ? [decimal(value / 1024), "MB/s"] : [String(Math.round(value)), "KB/s"];
}

const rateText = (kbps: number | undefined): string => rateParts(kbps).join(" ");

/** Apresenta o tempo ligado em `totalSeconds` como `2d 4h`, `5h 18m` ou `14m`. */
function uptimeText(totalSeconds: number | undefined): string {
  const seconds = Math.max(0, Math.floor(totalSeconds ?? 0));
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days) return `${days}d ${hours}h`;
  return hours ? `${hours}h ${minutes}m` : `${minutes}m`;
}

/** Leitura pronta para exibir. `percent` nulo indica ausência de percentual, sem trocar por zero ou cem. */
interface MetricReading {
  label: string;
  name: string;
  color: string;
  value: string;
  unit: string;
  sub: string;
  percent: number | null;
  history: readonly number[];
  /** Teto da escala do gráfico. A rede usa o maior valor do próprio histórico. */
  max: number;
}

/** Informa se o coletor já concluiu ao menos uma leitura em `sys`. */
export function hasReadings(sys: PanelSystemReadings): boolean {
  const backend = sys.collectorBackend ?? "";
  return backend !== "" && backend !== "initializing" && !backend.startsWith("unavailable") && sys.collectedAtEpoch !== 0;
}

/** Reúne valor, detalhe e histórico de `metric`, com "--" quando `sys` ainda não tem a leitura. */
function readMetric(metric: PanelMetric, sys: PanelSystemReadings): MetricReading {
  const ready = hasReadings(sys);
  const waiting = "Aguardando leitura do Windows";
  const reading = (label: string, name: string, color: string, rest: Partial<MetricReading>): MetricReading => ({
    label, name, color, value: "--", unit: "%", sub: waiting, percent: null, history: [], max: 100, ...(ready ? rest : {}),
  });
  if (metric === "gputemp") {
    return reading("GPU °C", "Temperatura da GPU", "#f06c4e", { unit: "°C", sub: "Leitura indisponível" });
  }
  if (metric === "gpu") {
    const vram = sys.gpuVramTotalMb ? ` · ${gigabytes(sys.gpuVramUsedMb)}/${gigabytes(sys.gpuVramTotalMb)} GB VRAM` : "";
    const load = percent(sys.gpuPercent);
    return reading("GPU", "Placa de vídeo (GPU)", "#84cc16", {
      value: String(load), percent: load, sub: `${sys.gpuName || "Placa de vídeo"}${vram}`, history: sys.gpuHistory ?? [],
    });
  }
  if (metric === "ram") {
    const used = percent(sys.memoryUsedPercent);
    return reading("RAM", "Memória (RAM)", "#a78bfa", {
      value: gigabytes(sys.memoryUsedMb), unit: "GB", percent: used,
      sub: `${used}% de ${Math.round((sys.memoryTotalMb ?? 0) / 1024)} GB em uso`, history: sys.memoryHistory ?? [],
    });
  }
  if (metric === "net") {
    const [value, unit] = rateParts(sys.netRxKbps);
    const ping = !sys.pingHost ? "" : sys.pingOk && sys.pingMs != null ? ` · ${sys.pingMs} ms` : ` · ${sys.pingHost} offline`;
    const history = sys.netHistoryKbps ?? [];
    return reading("Rede", `Rede · ${sys.netAdapterName || "Interface"}`, "#f59e0b", {
      value, unit, sub: `↑ ${rateText(sys.netTxKbps)} · ${sys.netAdapterName || "Rede"}${ping}`, history, max: Math.max(64, ...history),
    });
  }
  if (metric === "battery") {
    const level = sys.batteryPresent && sys.batteryPercent != null ? percent(sys.batteryPercent) : null;
    return reading("Bateria", "Bateria do PC", "#40d67e", {
      value: level === null ? "--" : String(level), percent: level,
      sub: level === null ? "Sem bateria neste PC" : sys.batteryCharging ? "Carregando" : "Em bateria",
    });
  }
  const load = percent(sys.cpuPercent);
  const detail = sys.cpuTempC != null ? `${sys.cpuTempC}°C` : sys.cpuLogicalCores ? `${sys.cpuLogicalCores} threads` : "";
  return reading("CPU", "Processador (CPU)", "#2ee0b6", {
    value: String(load), percent: load, sub: [sys.cpuBrand || "Processador", detail].filter(Boolean).join(" · "), history: sys.cpuHistory ?? [],
  });
}

/** Desenha uma ou mais séries normalizadas entre 0 e 1. Séries com menos de dois pontos ficam sem linha.
 * @param series Cor e pontos de cada linha, do mais antigo ao mais novo (entrada).
 * @param detailed Inclui as linhas de referência do cartão Gráfico (entrada).
 */
export function buildSparkSvg(series: ReadonlyArray<{ color: string; points: readonly number[] }>, detailed = false): string {
  const width = 220;
  const height = 44;
  const lines = series.filter(({ points }) => points.length > 1).map(({ color, points }) => {
    const step = width / (points.length - 1);
    const line = points.map((point, index) =>
      `${(index * step).toFixed(1)},${((1 - Math.max(0.02, Math.min(0.98, point))) * (height - 6) + 3).toFixed(1)}`).join(" ");
    // O preenchimento de várias séries encobriria as linhas de trás.
    const area = series.length === 1 ? `<polygon points="0,${height} ${line} ${width},${height}" fill="${color}" fill-opacity="0.14" />` : "";
    return `${area}<polyline points="${line}" fill="none" stroke="${color}" stroke-width="1.8" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round" />`;
  });
  const grid = detailed ? [0.25, 0.5, 0.75].map((share) =>
    `<line x1="0" y1="${height * share}" x2="${width}" y2="${height * share}" stroke="rgba(255,255,255,0.07)" stroke-dasharray="3 3" vector-effect="non-scaling-stroke" />`).join("") : "";
  return `<svg viewBox="0 0 ${width} ${height}" width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true">${grid}${lines.join("")}</svg>`;
}

/** Converte o histórico de `reading` para a escala do gráfico. */
const seriesOf = (reading: MetricReading): { color: string; points: number[] } =>
  ({ color: reading.color, points: reading.history.map((value) => (Number(value) || 0) / reading.max) });

/** Desenha o anel do Medidor. Sem percentual, o trilho fica vazio e o centro mostra "--". */
function gaugeRing(value: number | null, color: string, ns: TelemetryNamespace): string {
  const length = 2 * Math.PI * 19;
  return `<div class="${ns}-meter-ring tk-tele-ring">
    <svg viewBox="0 0 44 44" aria-hidden="true">
      <circle cx="22" cy="22" r="19" fill="none" stroke="rgba(255,255,255,0.09)" stroke-width="4.2" />
      ${value ? `<circle cx="22" cy="22" r="19" fill="none" stroke="${color}" stroke-width="4.2" stroke-linecap="round" stroke-dasharray="${length.toFixed(2)}" stroke-dashoffset="${(length * (1 - value / 100)).toFixed(2)}" />` : ""}
    </svg>
    <div class="${ns}-meter-value tk-tele-ring-value">${value ?? "--"}${value === null ? "" : "<small>%</small>"}</div></div>`;
}

/** Mostra o PNG validado do executável ou um monograma com cor estável derivada de `name`. */
function processBadge(name: string, icon: string | null | undefined, ns: TelemetryNamespace, escape: (value: string) => string): string {
  const url = sanitizeProcessIconDataUrl(icon);
  if (url) return `<span class="${ns}-proc-ico"><img src="${escape(url)}" alt="" width="20" height="20" decoding="async" /></span>`;
  const tones = ["#2ee0b6", "#58a6ff", "#a78bfa", "#f59e0b", "#ec4899", "#84cc16", "#38bdf8", "#fb7185"];
  let hash = 0;
  // Acumula os caracteres do nome para que o mesmo processo receba sempre a mesma cor.
  for (let index = 0; index < name.length; index += 1) hash = ((hash << 5) - hash + name.charCodeAt(index)) | 0;
  const tone = tones[Math.abs(hash) % tones.length];
  return `<span class="${ns}-proc-ico is-mono" style="background:${tone}29; border-color:${tone}6b; color:${tone};">${escape((name.trim().charAt(0) || "P").toUpperCase())}</span>`;
}

/** Monta a lista de processos de `widget` com a ordenação salva ou a escolhida nesta tela. */
function renderProcesses(widget: TelemetryWidget, sys: PanelSystemReadings, ns: TelemetryNamespace, escape: (value: string) => string): string {
  const base = savedProcessSort(widget);
  const chosen = processSorts.get(widget.id);
  const sort = chosen?.base === base ? chosen.sort : base;
  const full = widget.type === "processes" || (widget.w >= 8 && widget.h >= 4);
  const ranked = sortProcesses(sys.topProcesses ?? [], sort);
  const shown = ranked.slice(0, full ? 24 : 5);
  const amount = (item: PanelProcess): number => (sort === "cpu" ? item.cpuPercentTenths : item.memoryMb);
  const top = Math.max(1, ...shown.map(amount));
  const summary = !hasReadings(sys) ? "" : sort === "cpu" ? `CPU ${percent(sys.cpuPercent)}%`
    : `RAM ${percent(sys.memoryUsedPercent)}%${sys.memoryTotalMb ? ` (${gigabytes(sys.memoryUsedMb)}/${Math.round(sys.memoryTotalMb / 1024)} GB)` : ""}`;
  const sortButton = (value: ProcessSort): string =>
    `<button type="button" class="${ns === "tm" ? "tm-chip" : "gh-cat-chip"}" data-pw-procsort="${value}" data-pw-procsort-base="${base}" data-pw-procsort-for="${escape(widget.id)}" aria-pressed="${sort === value}">${value.toUpperCase()}</button>`;
  return `<div class="tk-tele">
    <div class="tk-tele-head"><span class="${ns}-stat-lbl" style="color:#58a6ff;">Processos</span>
      <span class="tk-tele-note">${escape(summary)}</span>
      <span class="tk-tele-sorts" role="group" aria-label="Ordenar processos">${sortButton("cpu")}${sortButton("ram")}</span></div>
    <div class="${ns}-proc-grid ${full ? "is-full" : ""}">${shown.map((item) => `
      <div class="${ns}-proc-row">${processBadge(item.name, item.iconDataUrl, ns, escape)}
        <span class="${ns}-proc-name">${widget.type === "processes" ? processEndButton(widget, sys.pc, item.name, ns === "tm" ? "tm-chip" : "gh-cat-chip", escape) : ""}<strong>${escape(item.name)}</strong>${item.instanceCount > 1 ? ` <small>×${item.instanceCount}</small>` : ""}</span>
        <span class="${ns}-proc-mem ${sort === "ram" ? "is-primary" : ""}">${item.memoryMb} MB</span>
        <span class="${ns}-proc-cpu ${sort === "cpu" ? "is-primary" : ""}">${decimal(item.cpuPercentTenths / 10)}%</span>
        <span class="${ns}-proc-bar" aria-hidden="true"><i style="width:${Math.max(2, percent((amount(item) / top) * 100))}%; background:${sort === "cpu" ? "#2ee0b6" : "#a78bfa"};"></i></span>
      </div>`).join("") || `<span class="${ns}-stat-sub">Aguardando leitura do Windows</span>`}</div>
    ${widget.type === "processes" && !sys.pc?.processAllowed ? `<span class="tk-tele-note">Para fechar programas daqui, ative a permissão em Conexões, no Painel do PC.</span>` : ""}</div>`;
}

/** Monta as barras de RAM, VRAM e discos escolhidos, com o tempo ligado do PC. */
function renderMeters(widget: TelemetryWidget, sys: PanelSystemReadings, ns: TelemetryNamespace, escape: (value: string) => string): string {
  const vramTotal = sys.gpuVramTotalMb ?? 0;
  const ready = hasReadings(sys);
  const shown = cardMeters(widget.options, sys);
  const rows = !ready ? [] : [
    ...(shown.ram ? [{ label: `RAM ${gigabytes(sys.memoryUsedMb)}/${Math.round((sys.memoryTotalMb ?? 0) / 1024)} GB`, share: percent(sys.memoryUsedPercent), color: "#a78bfa" }] : []),
    ...(shown.vram ? [{
      label: `VRAM ${gigabytes(sys.gpuVramUsedMb)}/${gigabytes(vramTotal)} GB`, share: percent(((sys.gpuVramUsedMb ?? 0) / vramTotal) * 100), color: "#84cc16",
    }] : []),
    ...shown.disks.map((disk) => ({
      label: `${disk.mount} ${decimal(disk.usedGbTenths / 10)}/${decimal(disk.totalGbTenths / 10)} GB`,
      share: percent(disk.usedPercent), color: disk.usedPercent >= 88 ? "#e84a58" : "#2ee0b6",
    })),
  ];
  return `<div class="tk-tele">
    <div class="tk-tele-head"><span class="${ns}-stat-lbl" style="color:#a78bfa;">Memória &amp; discos</span>
      ${rows.length ? `<span class="tk-tele-note">Ligado há ${uptimeText(sys.uptimeSeconds)}</span>` : ""}</div>
    <div class="tk-tele-meters">${rows.map((row) => `
      <div><div class="tk-tele-head"><span>${escape(row.label)}</span><strong style="color:${row.color};">${row.share}%</strong></div>
        <div class="tk-tele-track"><i style="width:${row.share}%; background:${row.color};"></i></div></div>`).join("")
      || `<span class="${ns}-stat-sub">${ready ? "O item escolhido não está conectado agora." : "Aguardando leitura do Windows"}</span>`}</div></div>`;
}

/** Monta o Gráfico. Séries percentuais dividem a escala de 0 a 100; a rede usa o próprio pico. */
function renderChart(widget: TelemetryWidget, sys: PanelSystemReadings, ns: TelemetryNamespace, escape: (value: string) => string): string {
  const metrics = panelMetrics(widget);
  if (!metrics.length) return `<div class="tk-tele"><span class="${ns}-stat-sub">Escolha ao menos uma série nas opções do cartão.</span></div>`;
  const readings = metrics.map((metric) => readMetric(metric, sys));
  const valueOf = (reading: MetricReading, metric: PanelMetric): string => reading.value === "--" ? "--"
    : metric === "net" ? `↓ ${rateText(sys.netRxKbps)} · ↑ ${rateText(sys.netTxKbps)}`
      : reading.percent === null ? `${reading.value} ${reading.unit}` : `${reading.percent}%`;
  const single = readings.length === 1;
  const head = single
    ? `<div class="tk-tele-head"><span class="${ns}-stat-lbl" style="color:${readings[0].color};">${escape(readings[0].name)}</span><strong class="tk-tele-main">${escape(valueOf(readings[0], metrics[0]))}</strong></div>`
    : `<div class="tk-tele-legend">${readings.map((reading, index) =>
      `<span><i style="background:${reading.color};"></i>${escape(reading.label)} <strong>${escape(valueOf(reading, metrics[index]))}</strong></span>`).join("")}</div>`;
  const drawable = readings.some((reading) => reading.history.length > 1);
  const note = single ? readings[0].sub : metrics.includes("net") ? "A linha de rede usa a própria escala" : "Escala de 0 a 100%";
  return `<div class="tk-tele">${head}
    <span class="${ns}-stat-sub">${escape(note)}</span>
    <div class="tk-tele-chart">${drawable ? buildSparkSvg(readings.map(seriesOf), true) : `<span class="tk-tele-note">Histórico em formação</span>`}</div></div>`;
}

/** Monta os cartões de telemetria para o Painel, o Companion e as camadas do Smart Stack.
 * @param widget Cartão posicionado com suas opções salvas (entrada).
 * @param sys Leituras do host. O chamador mantém o objeto; a função só consulta (entrada).
 * @param ns Prefixo das classes da interface (entrada).
 * @param escape Função que torna texto seguro para HTML (entrada).
 * @returns Conteúdo interno do cartão, ou `null` quando o tipo não pertence à telemetria.
 */
export function renderPanelTelemetry(
  widget: TelemetryWidget,
  sys: PanelSystemReadings,
  ns: TelemetryNamespace,
  escape: (value: string) => string,
): string | null {
  if (!TELEMETRY_TYPES.has(widget.type)) return null;
  if (widget.type === "topprocs" || widget.type === "processes") return renderProcesses(widget, sys, ns, escape);
  if (widget.type === "meters") return renderMeters(widget, sys, ns, escape);
  if (widget.type === "chart") return renderChart(widget, sys, ns, escape);
  if (widget.type === "gpu") {
    const picked = cardGpu(widget.options, sys.gpus);
    // Com uma placa escolhida, as leituras dela ocupam o lugar das da principal.
    if (picked) {
      sys = { ...sys, gpuName: picked.name, gpuPercent: picked.percent, gpuHistory: picked.history,
        gpuVramUsedMb: picked.vramUsedMb, gpuVramTotalMb: picked.vramTotalMb, gpuSharedMb: picked.sharedMb };
    }
    const gpu = readMetric("gpu", sys);
    const ready = hasReadings(sys);
    if (ready && picked === null) {
      return `<div class="tk-tele"><span class="${ns}-stat-lbl" style="color:${gpu.color};">Detalhes da GPU</span>
        <span class="${ns}-stat-sub">${escape(widget.options?.gpu ?? "")} não está neste PC agora.</span></div>`;
    }
    const vram = ready && sys.gpuVramTotalMb ? `${gigabytes(sys.gpuVramUsedMb)} / ${gigabytes(sys.gpuVramTotalMb)} GB` : "--";
    return `<div class="tk-tele">
      <div class="tk-tele-head"><span class="${ns}-stat-lbl" style="color:${gpu.color};">Detalhes da GPU</span><strong class="tk-tele-main">${gpu.percent === null ? "--" : `${gpu.percent}%`}</strong></div>
      <strong class="tk-tele-name">${escape(ready ? sys.gpuName || "Placa de vídeo" : gpu.sub)}</strong>
      <div class="tk-tele-facts"><span>VRAM dedicada<strong>${vram}</strong></span><span>Memória compartilhada<strong>${ready ? `${gigabytes(sys.gpuSharedMb)} GB` : "--"}</strong></span></div>
      <div class="tk-tele-chart">${buildSparkSvg([seriesOf(gpu)])}</div></div>`;
  }
  const metric = panelMetrics(widget)[0];
  const reading = readMetric(metric, sys);
  if (widget.type === "gauge") {
    // Rede não tem percentual. A taxa aparece no texto e o anel fica vazio.
    const sub = metric === "net" && reading.value !== "--" ? `↓ ${reading.value} ${reading.unit}` : reading.sub;
    return `<span class="${ns}-stat-lbl" style="color:${reading.color}; text-align:center;">${escape(reading.label)}</span>
      ${gaugeRing(reading.percent, reading.color, ns)}
      <span class="${ns}-stat-sub tk-tele-center">${escape(sub)}</span>`;
  }
  return `<span class="${ns}-stat-lbl" style="color:${reading.color};">${escape(reading.label)}</span>
    <div class="${ns}-stat-val"><span>${escape(reading.value)}</span><small>${reading.value === "--" ? "" : reading.unit}</small></div>
    <span class="${ns}-stat-sub">${escape(reading.sub)}</span>
    <div class="${ns}-stat-spark">${buildSparkSvg([seriesOf(reading)])}</div>`;
}
