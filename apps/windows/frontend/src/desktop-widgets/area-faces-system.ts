import { batteryState, gigabytes, memory, rate, type AreaBody, type AreaContext } from "./bar-widgets";
import { centerNote, h, icon, ring, track } from "./area-face-kit";

/** Desenho dos widgets de Sistema, igual ao Catálogo aprovado. */

/** Cor do preenchimento conforme o uso: verde, azul, âmbar e vermelho. @param percent Uso de 0 a 100. */
function usageColor(percent: number): string {
  return percent >= 85 ? "#ef6a5e" : percent >= 70 ? "#f2b84b" : percent >= 50 ? "#7fb2ff" : "#6fd39b";
}

/**
 * Bateria: ícone, nome, barra e porcentagem da bateria do notebook, com o estado embaixo (2×1 e 2×2).
 * @param context Tamanho e fontes de dados.
 */
function batteryFace({ feeds, h: rows }: AreaContext): AreaBody {
  const sample = feeds.metrics();
  const percent = sample?.batteryPercent ?? null;
  const charging = sample?.batteryCharging === true;
  return {
    key: `${rows}|${sample ? `${percent}|${charging}` : "lendo"}`,
    label: percent === null ? "Bateria" : `Bateria: ${percent}%`,
    gradient: "linear-gradient(160deg,#355a3f,#223a2a)",
    render(root) {
      if (!sample || percent === null) {
        root.append(centerNote(sample ? "Este computador não tem bateria." : "Lendo a bateria…"));
        return;
      }
      const state = batteryState(percent, charging);
      // Pouca carga é que fica vermelha; carregando ou com folga, verde.
      const color = charging || percent > 30 ? "#6fd39b" : percent > 15 ? "#f2b84b" : "#ef6a5e";
      if (rows >= 2) {
        root.append(h("div", { s: "display:grid;justify-items:center;align-content:center;gap:12px;height:100%" },
          h("span", { c: "f-sub", s: "display:grid" }, icon("battery", 28)),
          h("div", { c: "f-num", s: "font-size:52px" }, `${percent}%`),
          track(percent, color, "width:100%"),
          h("div", { c: "f-sub", s: "font-size:11.5px" }, state.text),
        ));
        return;
      }
      root.append(h("div", { s: "display:grid;gap:7px;align-content:center;height:100%" },
        h("div", { s: "display:flex;align-items:center;gap:8px;font-size:11.5px" },
          h("span", { c: "f-sub", s: "display:grid" }, icon("battery", 16)),
          h("span", { s: "width:62px" }, "Notebook"),
          track(percent, color, "flex:1"),
          h("b", { s: "width:30px;text-align:right" }, `${percent}%`),
        ),
        h("div", { c: "f-sub", s: "font-size:10.5px;padding-left:24px" }, state.text),
      ));
    },
  };
}

/**
 * Atividade: um anel por medida (CPU, RAM e GPU) com a porcentagem no centro (2×1); no cartão de uma célula, só a CPU.
 * @param context Tamanho e fontes de dados.
 */
function activityFace({ w, feeds }: AreaContext): AreaBody {
  const sample = feeds.metrics();
  const ramPercent = sample && sample.ramTotalMib ? Math.round((sample.ramMib / sample.ramTotalMib) * 100) : null;
  const gauges: Array<{ name: string; percent: number | null; color: string; text: string }> = sample
    ? [
        { name: "CPU", percent: sample.cpu, color: sample.cpu >= 90 ? "#ef6a5e" : sample.cpu >= 75 ? "#f2b84b" : "#6fd39b", text: String(sample.cpu) },
        { name: "RAM", percent: ramPercent, color: "#7fb2ff", text: ramPercent === null ? memory(sample.ramMib) : String(ramPercent) },
        ...(sample.gpu === null ? [] : [{ name: "GPU", percent: Math.round(sample.gpu), color: "#b79cf5", text: String(Math.round(sample.gpu)) }]),
      ]
    : [];
  const shown = w >= 2 ? gauges : gauges.slice(0, 1);
  return {
    key: `${w}|${shown.map((gauge) => `${gauge.name}${gauge.text}`).join(",") || "lendo"}`,
    label: sample ? `Atividade: ${gauges.map((gauge) => `${gauge.name} ${gauge.text}`).join(", ")}` : "Atividade",
    gradient: "linear-gradient(160deg,#25405a,#1a2a3c)",
    render(root) {
      if (shown.length === 0) {
        root.append(centerNote("Lendo o sistema…"));
        return;
      }
      const cell = (gauge: (typeof shown)[number]): HTMLElement => h("div", { s: "display:grid;justify-items:center;gap:5px" },
        ring(gauge.percent ?? 0, gauge.color, w >= 2 ? 54 : 64, gauge.text.length > 3 ? 11 : 13, gauge.text),
        h("span", { c: "f-sub", s: "font-size:10px;font-weight:600;letter-spacing:.05em" }, gauge.name),
      );
      root.append(h("div", { c: "f-row", s: `justify-content:${w >= 2 ? "space-around" : "center"};height:100%` }, ...shown.map(cell)));
    },
  };
}

/** Linha do gráfico da Rede: 200 × 40, com o maior download na altura máxima. @param history Downloads em KiB/s. */
function sparkline(history: number[]): SVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 200 40");
  svg.setAttribute("width", "130");
  svg.setAttribute("aria-hidden", "true");
  svg.style.cssText = "position:absolute;right:16px;bottom:14px";
  const line = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
  const peak = Math.max(1, ...history);
  const points = history.length > 1 ? history : [0, 0];
  const step = 198 / (points.length - 1);
  line.setAttribute("points", points.map((value, index) => `${Math.round(index * step)},${Math.round(34 - (value / peak) * 26)}`).join(" "));
  line.setAttribute("fill", "none");
  line.setAttribute("stroke", "#7fb2ff");
  line.setAttribute("stroke-width", "2.4");
  line.setAttribute("stroke-linecap", "round");
  line.setAttribute("stroke-linejoin", "round");
  svg.append(line);
  return svg;
}

/**
 * Rede: velocidade de download e de envio e o gráfico dos últimos downloads (2×1 e 4×1).
 * @param context Fontes de dados.
 */
function networkFace({ feeds }: AreaContext): AreaBody {
  const sample = feeds.metrics();
  return {
    key: sample ? `${rate(sample.rxKib)}|${rate(sample.txKib)}|${sample.rxHistory.join(",")}` : "lendo",
    label: sample ? `Rede: ↓ ${rate(sample.rxKib)}, ↑ ${rate(sample.txKib)}` : "Rede",
    gradient: "linear-gradient(160deg,#1e5a78,#16384f)",
    render(root) {
      if (!sample) {
        root.append(centerNote("Lendo a rede…"));
        return;
      }
      root.append(
        h("div", "f-t", "Rede"),
        h("div", { s: "margin-top:7px;font-size:15px;font-weight:650;white-space:nowrap" }, `↓ ${rate(sample.rxKib)}`),
        h("div", { c: "f-sub", s: "font-size:11px;margin-top:2px;white-space:nowrap" }, `↑ ${rate(sample.txKib)}`),
        sparkline(sample.rxHistory),
      );
    },
  };
}

/**
 * Armazenamento: uma barra por disco, com a letra, o nome e a porcentagem usada (2×2 até 5 discos; 2×1 até 2).
 * @param context Tamanho e fontes de dados.
 */
function disksFace({ feeds, h: rows }: AreaContext): AreaBody {
  const hub = feeds.hub();
  const disks = hub?.disks.slice(0, rows >= 2 ? 5 : 2) ?? [];
  return {
    key: `${rows}|${disks.map((disk) => `${disk.mount}${disk.usedPercent}`).join(",") || (hub ? "vazio" : "lendo")}`,
    label: "Armazenamento",
    gradient: "linear-gradient(160deg,#25405a,#1a2a3c)",
    render(root) {
      if (disks.length === 0) {
        root.append(centerNote(hub ? "Nenhum disco encontrado." : "Lendo os discos…"));
        return;
      }
      root.append(h("div", { s: "display:grid;gap:10px;align-content:center;height:100%" },
        ...disks.map((disk) => h("div", { c: "", s: "display:grid;gap:5px", title: `${gigabytes(disk.usedGb)} de ${gigabytes(disk.totalGb)}` },
          h("div", { c: "f-row", s: "font-size:11.5px" }, h("b", undefined, disk.mount), h("span", { c: "f-sub", s: "overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;flex:1;text-align:center" }, disk.label), h("b", undefined, `${disk.usedPercent}%`)),
          track(disk.usedPercent, usageColor(disk.usedPercent)),
        )),
      ));
    },
  };
}

/** Desenhos do grupo Sistema, por id do catálogo. */
export const SYSTEM_FACES: Record<string, (context: AreaContext) => AreaBody> = {
  bat: batteryFace,
  sys: activityFace,
  net: networkFace,
  disks: disksFace,
};
