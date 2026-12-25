import { invoke } from "@tauri-apps/api/core";
import { ago, clocks, clockText, converterOf, pickerHistory, readWater, startPick, WATER_GOAL, type AreaBody, type AreaContext } from "./bar-widgets";
import { clampStyle, FIT_LINE, fitText, h, icon, iconNote, inkOn, roundButton, wideButton } from "./area-face-kit";
import { convert, formatAmount, getCurrencyRates, unitLabel } from "./converter";
import { currencyStatus, ensureCurrencyRates } from "./currency-rates";
import { parseEmojiConfig, parseKeyboardLockConfig } from "./widget-config";

/** Desenho dos widgets de Ferramentas, igual ao Catálogo aprovado. */

/** Texto curto de um erro devolvido pelo Core. @param error Erro recebido. @param fallback Texto padrão. */
function failure(error: unknown, fallback: string): string {
  return typeof error === "string" && error ? error.slice(0, 40) : fallback;
}

/**
 * Mostra um aviso por 1,5 s em `target` e depois volta ao texto de antes.
 * @param target Elemento que recebe o aviso.
 * @param text Aviso.
 */
function flash(target: HTMLElement, text: string): void {
  const before = target.textContent;
  target.textContent = text;
  window.setTimeout(() => { target.textContent = before; }, 1_800);
}

/** `true` quando o cartão é a prévia da Galeria, que mostra dados de exemplo. @param uid Identificador do cartão. */
const isSample = (uid: string | undefined): boolean => uid?.startsWith("prev-") ?? false;

/** Cores de exemplo do conta-gotas na Galeria. */
const SAMPLE_COLORS = ["#E2BD83", "#3F87E6", "#6FD39B", "#F0685A", "#1F1F24", "#F6F1E4", "#7FB2FF", "#E0568B", "#6FD39B"];

/** Valor `#RRGGBB` como `RGB r · g · b`. @param hex Cor. */
function rgbText(hex: string): string {
  return `RGB ${[1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16)).join(" · ")}`;
}

/** Mostra um aviso curto por cima do cartão. @param origin Elemento dentro do cartão. @param text Aviso. */
function notify(origin: HTMLElement, text: string): void {
  origin.dispatchEvent(new CustomEvent("dw-notice", { bubbles: true, detail: text }));
}

/**
 * Conta-gotas: a cor mais recente em destaque, com o código, as anteriores e o botão de pegar outra; clicar numa cor copia o código (2×2 e 2×1).
 * @param context Tamanho do cartão.
 */
function pickerFace({ h: rows, uid }: AreaContext): AreaBody {
  const colors = isSample(uid) ? SAMPLE_COLORS.slice(0, 8) : pickerHistory();
  const waiting = Math.max(0, Math.ceil((clocks.picker.until - Date.now()) / 1_000));
  const notice = clocks.picker.noticeUntil > Date.now() ? clocks.picker.notice : "";
  const low = rows < 2;
  return {
    key: `${rows}|${colors.join(",")}|${waiting}|${notice}`,
    label: "Conta-gotas",
    render(root) {
      /** Botão que começa a captura; durante a espera mostra os segundos. @param style Tamanho e forma. @param content Ícone ou texto. */
      const pickButton = (className: string, style: string, ...content: Array<Node | string>): HTMLButtonElement => {
        const button = h("button", { c: className, s: style, title: waiting > 0 ? "Aponte o cursor para a cor" : "Pegar cor da tela" }, ...(waiting > 0 ? [`${waiting}`] : content));
        button.type = "button";
        button.disabled = waiting > 0;
        button.addEventListener("click", (event) => {
          event.stopPropagation();
          startPick();
        });
        return button;
      };
      const [latest, ...older] = colors;
      if (!latest) {
        const text = notice || (waiting > 0 ? "Aponte o cursor para a cor…" : low ? "Pegue uma cor da tela" : "Clique no botão e aponte o cursor para uma cor da tela.");
        const note = h("p", { c: "f-empty", s: "font-size:14px;text-wrap:balance" }, text);
        if (low) root.append(h("div", { s: "display:flex;gap:14px;align-items:center;height:100%" }, pickButton("f-btn main", "width:64px;height:64px;flex:none;font-size:24px;font-weight:700", icon("picker", 30)), note));
        else root.append(h("div", { c: "f-center", s: "gap:18px;text-align:center" }, pickButton("f-btn main", "width:92px;height:92px;font-size:34px;font-weight:700", icon("picker", 42)), note));
        return;
      }
      /** Copia uma cor; o aviso aparece no lugar do detalhe da cor em destaque. @param hex Cor. */
      const copy = (hex: string): void => {
        void invoke("widget_copy_color", { hex })
          .then(() => flash(note, low ? "Copiado" : `Copiado ${hex}`))
          .catch((error: unknown) => notify(note, failure(error, "Não foi possível copiar.")));
      };
      /** Amostra clicável. @param hex Cor. @param style Tamanho e forma. @param content Texto por cima. */
      const swatch = (hex: string, style: string, ...content: Node[]): HTMLElement => {
        const button = h("button", { c: "f-swatch", s: `background:${hex};${style}`, title: `${hex} · clique para copiar` }, ...content);
        button.type = "button";
        button.addEventListener("click", (event) => {
          event.stopPropagation();
          copy(hex);
        });
        return button;
      };
      const note = h("div", { s: "font-size:12.5px;font-weight:600;margin-top:4px;opacity:.85" }, notice || (low ? "Copiar" : rgbText(latest)));
      const hero = swatch(latest, `padding:0 ${low ? 8 : 14}px;border-radius:14px;text-align:left;color:${inkOn(latest)}`, h("div", { s: `font-size:${low ? 17 : 24}px;font-weight:700` }, latest), note);
      if (low) {
        // O botão e até cinco cores dividem o lado direito, em uma ou duas linhas.
        const cells = 1 + Math.min(5, older.length);
        root.append(h("div", { s: "display:grid;grid-template-columns:98px minmax(0,1fr);gap:8px;height:100%" }, hero,
          h("div", { s: `display:grid;grid-template-columns:repeat(${cells <= 3 ? cells : Math.ceil(cells / 2)},1fr);grid-auto-rows:1fr;gap:6px` },
            pickButton("f-btn", "width:100%;height:100%;border-radius:10px;font-size:15px;font-weight:700", icon("picker", cells <= 2 ? 28 : 19)),
            ...older.slice(0, 5).map((hex) => swatch(hex, "border-radius:10px")),
          ),
        ));
        return;
      }
      root.append(h("div", { s: "display:flex;flex-direction:column;gap:9px;height:100%" },
        h("div", "f-row", h("span", "f-t", "Conta-gotas"), pickButton("f-btn", "width:34px;height:34px;font-size:15px;font-weight:700", icon("picker", 19))),
        h("div", { s: "display:grid;flex:1;min-height:72px" }, hero),
        older.length > 0 && h("div", { s: `display:grid;grid-template-columns:repeat(${Math.min(4, older.length)},1fr);grid-auto-rows:${older.length > 4 ? 33 : 40}px;gap:6px` }, ...older.map((hex) => swatch(hex, "border-radius:10px"))),
      ));
    },
  };
}

/** Altura, em pixels, das linhas da Área de transferência, entre o título e os botões. */
const CLIP_HEIGHT = 150;

/**
 * Área de transferência: os últimos textos copiados, que dividem a altura do cartão (cada um copia de novo), e os botões de pausar e limpar (2×2).
 * @param context Fontes de dados.
 */
function clipboardFace({ feeds, now }: AreaContext): AreaBody {
  const state = feeds.clip();
  const items = state.items.slice(0, 5);
  return {
    key: `${state.paused}|${items.map((item) => `${item.id}:${Math.floor(item.ageSecs / 60)}`).join(",")}`,
    label: state.paused ? "Área de transferência: registro pausado." : "Área de transferência: últimos itens copiados.",
    render(root) {
      const status = h("span", { c: "f-sub f-cut", s: "flex:1;font-size:12px;text-align:right" });
      const control = (action: "pause" | "resume" | "clear", done: string): void => {
        void invoke("widget_clipboard_control", { action })
          .then(() => flash(status, done))
          .catch((error: unknown) => notify(status, failure(error, "Não foi possível.")));
      };
      const chipButton = (text: string, run: () => void): HTMLButtonElement => {
        const button = h("button", { c: "f-chip", s: "padding:6px 12px;font-size:12px" }, text);
        button.type = "button";
        button.addEventListener("click", (event) => {
          event.stopPropagation();
          run();
        });
        return button;
      };
      const room = (CLIP_HEIGHT - 5 * (items.length - 1)) / Math.max(1, items.length);
      const font = room >= 90 ? 17 : room >= 45 ? 14.5 : room >= 33 ? 13.5 : 12.5;
      root.append(h("div", "f-fill",
        h("div", "f-t", "Área de transferência"),
        h("div", { s: `display:grid;grid-template-columns:minmax(0,1fr);grid-auto-rows:1fr;gap:5px;height:${CLIP_HEIGHT}px` }, ...(items.length === 0
          ? [iconNote("clipboard", state.paused ? "Registro pausado." : "Copie algo e ele aparece aqui.", false)]
          : items.map((item) => {
            const text = item.preview || "(espaços)";
            // Endereços e códigos não têm onde quebrar: diminui a letra só para eles caberem inteiros.
            const size = fitText(text, [17, 14.5, 13.5, 12.5].filter((candidate) => candidate <= font), { width: 188, height: room - 6, weight: 550 }) ?? font;
            const line = h("button", { c: "f-clip", title: `Copiado ${ago(now.getTime() - item.ageSecs * 1_000, now)} · clique para copiar de novo` }, h("span", { s: `overflow-wrap:anywhere;${clampStyle(size, Math.floor((room - 6) / (size * FIT_LINE)))}` }, text));
            line.type = "button";
            line.addEventListener("click", (event) => {
              event.stopPropagation();
              void invoke("widget_clipboard_paste", { id: item.id })
                .then(() => flash(status, "Copiado"))
                .catch((error: unknown) => notify(status, failure(error, "Não foi possível copiar.")));
            });
            return line;
          }))),
        h("div", { c: "f-row", s: "justify-content:flex-start" },
          chipButton(state.paused ? "Retomar" : "Pausar", () => control(state.paused ? "resume" : "pause", state.paused ? "Retomado" : "Pausado")),
          chipButton("Limpar", () => control("clear", "Apagado")),
          status,
        ),
      ));
    },
  };
}

/**
 * Emoji: seus emojis em uma grade que ocupa o cartão, com o tamanho conforme a quantidade; o clique copia (2×2 e 2×1).
 * @param context Tamanho e configuração.
 */
function emojiFace({ config, uid, h: rows }: AreaContext): AreaBody {
  const items = parseEmojiConfig(config).items;
  const low = rows < 2;
  return {
    key: `${uid}|${rows}|${items.join("")}`,
    label: "Emojis",
    render(root) {
      if (items.length === 0) {
        root.append(iconNote("plus", "Clique para escolher os emojis.", low));
        return;
      }
      const count = items.length;
      const columns = low ? Math.min(4, count) : count <= 2 ? count : count <= 4 ? 2 : 3;
      const lines = Math.ceil(count / columns);
      // As linhas dividem os emojis por igual (7 viram 3, 2 e 2), sem buraco no fim.
      const grid = Array.from({ length: lines }, () => h("div", { s: "display:flex;flex:1;gap:7px;min-height:0" }));
      const cell = Math.min((214 - 7 * (columns - 1)) / columns, ((low ? 84 : 214) - 7 * (lines - 1)) / lines);
      items.forEach((emoji, index) => {
        const button = h("button", { c: "f-emoji", s: `flex:1;font-size:${Math.round(Math.min(cell * 0.64, 84))}px`, title: "Copiar" }, emoji);
        button.type = "button";
        button.addEventListener("click", (event) => {
          event.stopPropagation();
          void invoke("widget_copy_emoji", { uid: uid ?? null, index })
            .then(() => {
              // Um visto no lugar do emoji por um instante confirma a cópia.
              button.replaceChildren(icon("check", Math.round(cell * 0.5)));
              window.setTimeout(() => button.replaceChildren(emoji), 900);
            })
            .catch((error: unknown) => notify(button, failure(error, "Não foi possível copiar.")));
        });
        grid[Math.floor((index * lines) / count)]!.append(button);
      });
      root.append(h("div", { s: "display:flex;flex-direction:column;gap:7px;height:100%" }, ...grid));
    },
  };
}

/** Gradiente de um quadro de captura, escolhido pelo nome para ficar sempre igual. @param name Nome do arquivo. */
function shotTint(name: string): string {
  const palette = [["#2fb7c4", "#1a6f8a"], ["#e2bd83", "#8a6a3a"], ["#7fb2ff", "#3f5fb5"], ["#e0568b", "#6a2f6b"], ["#6fd39b", "#2f7d6b"], ["#b79cf5", "#4b3fd1"]];
  let hash = 0;
  for (const character of name) hash = (hash * 31 + character.codePointAt(0)!) >>> 0;
  const [from, to] = palette[hash % palette.length]!;
  return `linear-gradient(135deg,${from},${to})`;
}

/**
 * Capturas de tela: os quadros das últimas capturas, que abrem ao clicar, e o botão para recortar a tela (2×2 e 2×1).
 * @param context Tamanho, relógio e fontes de dados.
 */
function shotsFace({ feeds, now, h: rows }: AreaContext): AreaBody {
  const low = rows < 2;
  const items = feeds.shots().slice(0, low ? 2 : 6);
  const today = feeds.shots().filter((item) => new Date(item.modifiedMs).toDateString() === now.toDateString()).length;
  return {
    key: `${rows}|${items.map((item) => `${item.name}|${ago(item.modifiedMs, now)}`).join("\n")}|${today}`,
    label: "Capturas de tela",
    render(root) {
      const capture = low ? h("button", { c: "f-btn main", s: "width:64px;height:64px;flex:none" }, icon("shot", 32)) : wideButton("shot", "Recortar tela");
      capture.type = "button";
      capture.title = "Recortar a tela (Win + Shift + S)";
      capture.setAttribute("aria-label", "Recortar a tela");
      capture.addEventListener("click", (event) => {
        event.stopPropagation();
        void invoke("widget_start_capture").catch((error: unknown) => notify(capture, failure(error, "Não foi possível abrir o recorte.")));
      });
      const tiles = items.map((item) => {
        const tile = h("button", { c: "f-shot", s: `background:${shotTint(item.name)}`, title: `${item.name} · ${ago(item.modifiedMs, now)}` }, !low && icon("shot", items.length > 3 ? 18 : 28), h("span", undefined, ago(item.modifiedMs, now)));
        tile.type = "button";
        tile.addEventListener("click", (event) => {
          event.stopPropagation();
          void invoke("widget_open_shot", { name: item.name }).catch((error: unknown) => notify(tile, failure(error, "Não foi possível abrir.")));
        });
        return tile;
      });
      const grid = items.length === 0
        ? (low ? h("p", { c: "f-empty", s: "flex:1;font-size:14px" }, "Nenhuma captura ainda.") : h("div", { s: "flex:1;min-height:0" }, iconNote("shot", "Nenhuma captura ainda.", false)))
        : h("div", { s: `display:grid;flex:1;min-width:0;min-height:0;grid-template-columns:repeat(${Math.min(3, items.length)},1fr);grid-auto-rows:1fr;gap:7px${low ? ";height:100%" : ""}` }, ...tiles);
      if (low) {
        root.append(h("div", { s: "display:flex;gap:12px;align-items:center;height:100%" }, capture, grid));
        return;
      }
      root.append(h("div", { s: "display:flex;flex-direction:column;gap:10px;height:100%" },
        h("div", "f-row", h("span", "f-t", "Capturas"), h("span", { c: "f-sub", s: "font-size:12px;font-weight:600" }, today > 0 ? `${today} de hoje` : "nenhuma hoje")),
        grid,
        h("div", { s: "display:flex;flex:none" }, capture),
      ));
    },
  };
}

/**
 * Beber água: os copos do dia em número grande, o copo (ou a barra) que enche com eles e os litros (1×2 e 2×1).
 * @param context Tamanho do cartão.
 */
function waterFace({ w, uid }: AreaContext): AreaBody {
  const count = isSample(uid) ? 5 : readWater();
  const percent = Math.min(100, Math.round((count / WATER_GOAL) * 100));
  const liters = `${(count * 0.25).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} L`;
  return {
    key: `${w}|${count}`,
    label: `Beber água: ${count} de ${WATER_GOAL} copos. Clique soma um; botão direito tira um.`,
    render(root) {
      const goal = `de ${WATER_GOAL} copos`;
      if (w >= 2) {
        root.append(h("div", "f-fill",
          h("div", { c: "f-row", s: "align-items:baseline" },
            h("div", { s: "display:flex;gap:7px;align-items:baseline" }, h("span", { c: "f-num", s: "font-size:36px" }, String(count)), h("span", { c: "f-sub", s: "font-size:14px;font-weight:600" }, goal)),
            h("div", { s: "font-size:17px;font-weight:650;white-space:nowrap" }, liters),
          ),
          h("div", { c: "f-tank h", s: `--p:${percent}%;height:36px` }, count > 0 && h("i")),
        ));
        return;
      }
      root.append(h("div", { s: "display:grid;grid-template-rows:auto 1fr auto;gap:10px;height:100%;text-align:center" },
        h("div", undefined, h("div", { c: "f-num", s: "font-size:44px" }, String(count)), h("div", { c: "f-sub", s: "font-size:12.5px;font-weight:600;margin-top:3px;white-space:nowrap" }, goal)),
        h("div", { c: "f-tank", s: `--p:${percent}%` }, count > 0 && h("i")),
        h("div", { s: "font-size:17px;font-weight:650;white-space:nowrap" }, liters),
      ));
    },
  };
}

/**
 * Conversor: o valor e a unidade de um lado, o resultado do outro e o botão de trocar os lados (2×1). Clicar no cartão muda o valor.
 * @param context Configuração do cartão.
 */
function converterFace({ config }: AreaContext): AreaBody {
  const { cfg, state } = converterOf(config);
  const from = state.swapped ? cfg.to : cfg.from;
  const to = state.swapped ? cfg.from : cfg.to;
  const rates = cfg.category === "currency" ? getCurrencyRates() : null;
  if (cfg.category === "currency") ensureCurrencyRates();
  const waiting = cfg.category === "currency" && !rates;
  const result = waiting ? (currencyStatus() === "error" ? "sem cotação" : "…") : formatAmount(convert(cfg.category, from, to, state.value));
  const left = formatAmount(state.value);
  return {
    key: `${cfg.category}|${from}|${to}|${left}|${result}`,
    label: `Conversor: ${left} ${unitLabel(cfg.category, from)} = ${result} ${unitLabel(cfg.category, to)}. Clique muda o valor; botão direito troca de lado.`,
    render(root) {
      const swap = h("button", { c: "f-btn", s: "width:36px;height:36px", title: "Trocar os lados" }, icon("swap", 22));
      swap.type = "button";
      swap.dataset.act = "swap";
      /** Um lado da conversão, com a maior letra em que o valor cabe. @param value Valor. @param unit Unidade. @param align Lado do texto. */
      const side = (value: string, unit: string, align: "left" | "right"): HTMLElement => {
        const size = fitText(value, [36, 32, 28, 24, 21, 18, 15], { width: 80, height: 60, weight: 600, lines: 1 }) ?? 13;
        return h("div", { s: `min-width:0;text-align:${align}` },
          h("div", { s: "display:grid;height:40px;align-content:end" }, h("div", { c: "f-num", s: `font-size:${size}px;white-space:nowrap` }, value)),
          h("div", { c: "f-sub f-cut", s: "font-size:14px;font-weight:600;margin-top:5px" }, unit),
        );
      };
      root.append(h("div", "f-fill",
        h("div", "f-t", "Conversor"),
        h("div", { s: "display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);gap:8px;align-items:center" },
          side(left, unitLabel(cfg.category, from), "left"),
          swap,
          side(result, unitLabel(cfg.category, to), "right"),
        ),
      ));
    },
  };
}

/**
 * Trava do teclado: botão redondo com o cadeado e a duração da trava; travado, mostra o tempo que falta (1×1). O clique do cartão trava e destrava.
 * @param context Configuração do cartão.
 */
function keyboardFace({ config }: AreaContext): AreaBody {
  const locked = clocks.kbd.until > Date.now();
  const failed = clocks.kbd.noticeUntil > Date.now();
  const seconds = parseKeyboardLockConfig(config).seconds;
  const text = locked ? clockText(clocks.kbd.until - Date.now()) : failed ? clocks.kbd.notice : `Travar ${seconds >= 60 ? `${seconds / 60} min` : `${seconds} s`}`;
  return {
    key: `${locked}|${failed}|${text}`,
    label: locked ? "Teclado travado. Clique para destravar." : `Trava do teclado: clique para travar por ${seconds} segundos.`,
    render(root) {
      const button = roundButton("lock", true, undefined, locked ? "Destravar" : "Travar", 58);
      if (locked) button.style.background = "#f2b84b";
      root.append(h("div", { c: "f-center", s: "gap:8px" }, button, h("span", { s: `font-size:13.5px;font-weight:650;white-space:nowrap;${failed && !locked ? "color:#ffb86b" : ""}` }, text)));
    },
  };
}

/** Desenhos do grupo Ferramentas, por id do catálogo. */
export const TOOL_FACES: Record<string, (context: AreaContext) => AreaBody> = {
  picker: pickerFace,
  clip: clipboardFace,
  emoji: emojiFace,
  shots: shotsFace,
  water: waterFace,
  conv: converterFace,
  kbd: keyboardFace,
};
