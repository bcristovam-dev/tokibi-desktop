import { batteryState, gigabytes, memory, rate, type AreaBody, type AreaContext } from "./bar-widgets";
import { centerNote, h, icon, iconNote, ring, track } from "./area-face-kit";

/** Desenho dos widgets de Sistema, igual ao Catálogo aprovado. */

/** Cor do preenchimento conforme o uso: verde, azul, âmbar e vermelho. @param percent Uso de 0 a 100. */
function usageColor(percent: number): string {
  return percent >= 85 ? "#ef6a5e" : percent >= 70 ? "#f2b84b" : percent >= 50 ? "#7fb2ff" : "#6fd39b";
}

/**
 * Pilha desenhada, com a carga por dentro e o raio enquanto carrega.
 * @param percent Carga de 0 a 100.
 * @param color Cor da carga.
 * @param charging Se está carregando.
 */
function batteryShape(percent: number, color: string, charging: boolean): HTMLElement {
  return h("div", { c: "f-battery", s: `--p:${Math.max(6, Math.min(100, percent))}%;--c:${color}` }, h("i"), charging && icon("bolt", 30));
}

/**
 * Bateria do notebook: carga em número grande ao lado de uma pilha que enche (2×1) ou dentro de um anel (2×2), com o estado.
 * @param context Tamanho e fontes de dados.
 */
function batteryFace({ feeds, h: rows }: AreaContext): AreaBody {
  const sample = feeds.metrics();
  const percent = sample?.batteryPercent ?? null;
  const charging = sample?.batteryCharging === true;
  return {
    key: `${rows}|${sample ? `${percent}|${charging}` : "lendo"}`,
    label: percent === null ? "Bateria" : `Bateria: ${percent}%`,
    render(root) {
      if (!sample || percent === null) {
        root.append(iconNote("battery", sample ? "Este computador não tem bateria." : "Lendo a bateria…", rows < 2));
        return;
      }
      const state = batteryState(percent, charging);
      // Pouca carga é que fica vermelha; carregando ou com folga, verde.
      const color = charging || percent > 30 ? "#6fd39b" : percent > 15 ? "#f2b84b" : "#ef6a5e";
      if (rows >= 2) {
        root.append(h("div", { c: "f-fill", s: "align-items:center" },
          ring(percent, color, 172, percent >= 100 ? 41 : 46, `${percent}%`, { thick: 16, note: h("span", { c: "f-sub", s: "display:grid;margin-top:4px" }, icon(charging ? "bolt" : "battery", 26)) }),
          h("div", { s: "font-size:17px;font-weight:650" }, state.text),
        ));
        return;
      }
      root.append(h("div", { c: "f-row", s: "height:100%;gap:12px" },
        h("div", { s: "min-width:0" }, h("div", { c: "f-num", s: `font-size:${percent >= 100 ? 38 : 46}px;white-space:nowrap` }, `${percent}%`), h("div", { c: "f-sub", s: "font-size:13px;font-weight:600;margin-top:7px;white-space:nowrap" }, state.text)),
        batteryShape(percent, color, charging),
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
        { name: "CPU", percent: sample.cpu, color: sample.cpu >= 90 ? "#ef6a5e" : sample.cpu >= 75 ? "#f2b84b" : "#6fd39b", text: `${sample.cpu}%` },
        { name: "RAM", percent: ramPercent, color: "#7fb2ff", text: ramPercent === null ? memory(sample.ramMib) : `${ramPercent}%` },
        ...(sample.gpu === null ? [] : [{ name: "GPU", percent: Math.round(sample.gpu), color: "#b79cf5", text: `${Math.round(sample.gpu)}%` }]),
      ]
    : [];
  const shown = w >= 2 ? gauges : gauges.slice(0, 1);
  return {
    key: `${w}|${shown.map((gauge) => `${gauge.name}${gauge.text}`).join(",") || "lendo"}`,
    label: sample ? `Atividade: ${gauges.map((gauge) => `${gauge.name} ${gauge.text}`).join(", ")}` : "Atividade",
    render(root) {
      if (shown.length === 0) {
        root.append(centerNote("Lendo o sistema…"));
        return;
      }
      // Com três anéis o nome fica embaixo; com um ou dois, cada anel ocupa a altura toda e leva o nome dentro.
      const trio = shown.length > 2;
      const cell = (gauge: (typeof shown)[number]): HTMLElement => {
        const name = h("span", { c: "f-sub", s: `font-size:${trio ? 12 : 11.5}px;font-weight:650;letter-spacing:.04em` }, gauge.name);
        // "100%" e a memória em GB, sem o total, pedem uma letra menor.
        const [trioFont, soloFont] = gauge.text.length > 4 ? [12, 15] : gauge.text.length > 3 ? [14.5, 18] : [16, 21];
        return trio
          ? h("div", { s: "display:grid;justify-items:center;gap:5px" }, ring(gauge.percent ?? 0, gauge.color, 64, trioFont, gauge.text, { thick: 7 }), name)
          : ring(gauge.percent ?? 0, gauge.color, 84, soloFont, gauge.text, { thick: 8, note: name });
      };
      root.append(h("div", { c: "f-row", s: `justify-content:${trio ? "space-between" : "space-evenly"};height:100%` }, ...shown.map(cell)));
    },
  };
}

/** Menor topo do gráfico da Rede, em KiB/s: abaixo dele o tráfego de fundo do Windows aparece como quase parado. */
const NET_FLOOR_KIB = 64;

/**
 * Gráfico dos últimos downloads, de ponta a ponta na base do cartão. @param history Downloads em KiB/s.
 */
function netChart(history: number[]): SVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 100 50");
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "f-netchart");
  const peak = Math.max(NET_FLOOR_KIB, ...history);
  const points = history.length > 1 ? history : [0, 0];
  const step = 100 / (points.length - 1);
  const line = points.map((value, index) => `${(index * step).toFixed(1)} ${(46 - (value / peak) * 40).toFixed(1)}`).join("L");
  // A área clara embaixo da linha e a linha por cima.
  for (const [d, fill, stroke] of [[`M0 50L${line}L100 50Z`, "rgba(127,196,255,.3)", "none"], [`M${line}`, "none", "#7fc4ff"]] as const) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    path.setAttribute("fill", fill);
    path.setAttribute("stroke", stroke);
    path.setAttribute("stroke-width", "2.6");
    path.setAttribute("stroke-linejoin", "round");
    path.setAttribute("vector-effect", "non-scaling-stroke");
    svg.append(path);
  }
  return svg;
}

/**
 * Velocidade com o número grande e a unidade pequena. @param kib Valor em KiB/s. @param size Letra do número, em pixels.
 */
function speed(kib: number, size: number): HTMLElement {
  const [value = "", unit = ""] = rate(kib).split(" ");
  return h("span", { c: "f-num", s: `font-size:${size}px;white-space:nowrap` }, value, h("span", { c: "f-sub", s: `font-size:${Math.max(12.5, Math.round(size * 0.52))}px;letter-spacing:0;margin-left:4px` }, unit));
}

/**
 * Rede: velocidade de download e de envio sobre o gráfico dos últimos downloads (2×1); no cartão largo, também o pico recente (4×1).
 * @param context Tamanho e fontes de dados.
 */
function networkFace({ w, feeds }: AreaContext): AreaBody {
  const sample = feeds.metrics();
  return {
    key: sample ? `${w}|${rate(sample.rxKib)}|${rate(sample.txKib)}|${sample.rxHistory.join(",")}` : "lendo",
    label: sample ? `Rede: ↓ ${rate(sample.rxKib)}, ↑ ${rate(sample.txKib)}` : "Rede",
    render(root) {
      if (!sample) {
        root.append(centerNote("Lendo a rede…"));
        return;
      }
      root.append(netChart(sample.rxHistory));
      if (w >= 4) {
        /** Coluna com o nome em cima e a velocidade embaixo. @param name Nome. @param kib Valor em KiB/s. */
        const column = (name: string, kib: number): HTMLElement => h("div", { s: "display:grid;gap:7px;align-content:start" }, h("span", { c: "f-sub", s: "font-size:12.5px;font-weight:600" }, name), speed(kib, 30));
        root.append(h("div", { s: "position:relative;display:grid;grid-template-columns:repeat(3,1fr)" },
          column("↓ Download", sample.rxKib),
          column("↑ Envio", sample.txKib),
          column("Pico recente", Math.max(sample.rxKib, ...sample.rxHistory)),
        ));
        return;
      }
      root.append(h("div", { s: "position:relative;display:grid;gap:7px" },
        h("div", { c: "f-row", s: "align-items:flex-start" }, h("span", undefined, h("span", { s: "font-size:22px;font-weight:650;margin-right:5px" }, "↓"), speed(sample.rxKib, 29)), h("span", "f-t", "Rede")),
        h("span", undefined, h("span", { c: "f-sub", s: "font-size:15px;font-weight:650;margin-right:8px" }, "↑"), speed(sample.txKib, 18)),
      ));
    },
  };
}

/**
 * Armazenamento: uma faixa por disco, com a letra, o nome, a porcentagem usada e, quando há altura, o espaço livre.
 * As faixas dividem a altura do cartão; um disco só vira um anel (2×2 até 5 discos; 2×1 até 2).
 * @param context Tamanho e fontes de dados.
 */
function disksFace({ feeds, h: rows }: AreaContext): AreaBody {
  const hub = feeds.hub();
  const disks = hub?.disks.slice(0, rows >= 2 ? 5 : 2) ?? [];
  return {
    key: `${rows}|${disks.map((disk) => `${disk.mount}${disk.label}${disk.usedPercent}|${Math.round(disk.totalGb - disk.usedGb)}`).join(",") || (hub ? "vazio" : "lendo")}`,
    label: "Armazenamento",
    render(root) {
      if (disks.length === 0) {
        root.append(iconNote("disk", hub ? "Nenhum disco encontrado." : "Lendo os discos…", rows < 2));
        return;
      }
      const room = (rows >= 2 ? 214 : 84) / disks.length;
      /** Espaço livre do disco. @param disk Disco. @param full Com o total. */
      const free = (disk: (typeof disks)[number], full: boolean): string => `${gigabytes(Math.max(0, disk.totalGb - disk.usedGb))} livres${full ? ` de ${gigabytes(disk.totalGb)}` : ""}`;
      const only = disks.length === 1 ? disks[0] : undefined;
      if (only && rows >= 2) {
        root.append(h("div", { c: "f-fill", s: "align-items:center;text-align:center" },
          ring(only.usedPercent, usageColor(only.usedPercent), 150, 38, `${only.usedPercent}%`, { thick: 15, note: h("span", { c: "f-sub", s: "font-size:13px;font-weight:600;margin-top:3px" }, "usados") }),
          h("div", { s: "max-width:100%" }, h("div", { c: "f-cut", s: "font-size:15.5px;font-weight:650" }, `${only.mount} ${only.label}`), h("div", { c: "f-sub", s: "font-size:12.5px;margin-top:4px" }, free(only, true))),
        ));
        return;
      }
      // Letra, barra e linha do espaço livre acompanham a altura que cabe a cada disco.
      const [font, bar] = room >= 80 ? [17, 14] : room >= 60 ? [15, 10] : [14, 8];
      root.append(h("div", { s: "display:grid;grid-template-columns:minmax(0,1fr);grid-auto-rows:1fr;height:100%" },
        ...disks.map((disk) => h("div", { s: `display:grid;grid-template-columns:minmax(0,1fr);align-content:center;gap:${room >= 80 ? 9 : 6}px`, title: `${gigabytes(disk.usedGb)} de ${gigabytes(disk.totalGb)}` },
          h("div", { c: "f-row", s: `font-size:${font}px;align-items:baseline` },
            h("span", { c: "f-cut", s: "flex:1" }, h("b", undefined, disk.mount), h("span", { c: "f-sub", s: "margin-left:7px" }, disk.label)),
            h("b", { s: `font-size:${room >= 80 ? 24 : font}px` }, `${disk.usedPercent}%`),
          ),
          track(disk.usedPercent, usageColor(disk.usedPercent), `height:${bar}px;border-radius:${bar}px`),
          room >= 60 && h("div", { c: "f-sub", s: `font-size:${room >= 80 ? 13 : 12}px;white-space:nowrap` }, free(disk, room >= 80)),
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
