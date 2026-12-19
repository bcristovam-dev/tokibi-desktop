import { invoke } from "@tauri-apps/api/core";
import { ago, clocks, clockText, converterOf, pickerHistory, readWater, startPick, WATER_GOAL, type AreaBody, type AreaContext } from "./bar-widgets";
import { h, icon, roundButton } from "./area-face-kit";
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

/**
 * Conta-gotas: botão para pegar a cor da tela, as últimas cores, o código da mais recente e o histórico (2×2); no cartão baixo só o botão e quatro cores.
 * @param context Tamanho do cartão.
 */
function pickerFace({ h: rows, uid }: AreaContext): AreaBody {
  const colors = isSample(uid) ? SAMPLE_COLORS : pickerHistory();
  const waiting = Math.max(0, Math.ceil((clocks.picker.until - Date.now()) / 1_000));
  const notice = clocks.picker.noticeUntil > Date.now() ? clocks.picker.notice : "";
  return {
    key: `${rows}|${colors.join(",")}|${waiting}|${notice}`,
    label: "Conta-gotas",
    gradient: "linear-gradient(160deg,#4a3f5e,#2b2438)",
    render(root) {
      const pickButton = h("button", { c: "f-btn", s: "width:28px;height:28px;font-size:12px;font-weight:700", title: waiting > 0 ? "Aponte o cursor para a cor" : "Pegar cor da tela" }, waiting > 0 ? String(waiting) : icon("picker", 15));
      pickButton.type = "button";
      pickButton.disabled = waiting > 0;
      pickButton.addEventListener("click", (event) => {
        event.stopPropagation();
        startPick();
      });
      const copy = (hex: string, note: HTMLElement): void => {
        void invoke("widget_copy_color", { hex })
          .then(() => flash(note, `Copiado ${hex}`))
          .catch((error: unknown) => flash(note, failure(error, "Não foi possível copiar.")));
      };
      const swatch = (hex: string, size: string, radius: number, note: HTMLElement): HTMLElement => {
        const button = h("button", { c: "f-swatch", s: `${size};border-radius:${radius}px;background:${hex}`, title: `${hex} · clique para copiar` });
        button.type = "button";
        button.addEventListener("click", (event) => {
          event.stopPropagation();
          copy(hex, note);
        });
        return button;
      };
      const head = h("div", "f-row", h("span", "f-t", "Conta-gotas"), pickButton);
      if (colors.length === 0) {
        root.append(head, h("p", { c: "f-empty", s: "margin-top:10px" }, notice || (waiting > 0 ? "Aponte o cursor para a cor…" : "Clique no conta-gotas e aponte o cursor para uma cor da tela.")));
        return;
      }
      const note = h("div", { c: "f-sub", s: "font-size:10.5px;margin-top:3px;min-height:12px" }, notice || rgbText(colors[0]!));
      const top = h("div", { s: "display:grid;grid-template-columns:repeat(4,1fr);gap:7px;margin-top:10px" }, ...colors.slice(0, 4).map((hex) => swatch(hex, "width:100%;height:30px", 9, note)));
      if (rows < 2) {
        root.append(head, top);
        return;
      }
      const older = colors.slice(4);
      root.append(head, top, h("div", { s: "font-size:16px;font-weight:650;margin-top:12px;letter-spacing:.02em" }, colors[0]!), note);
      if (older.length > 0) {
        root.append(
          h("div", { c: "f-t", s: "margin-top:14px" }, "Histórico"),
          h("div", { s: "display:flex;gap:6px;margin-top:7px" }, ...older.map((hex) => swatch(hex, "width:22px;height:22px", 7, note))),
        );
      }
    },
  };
}

/**
 * Área de transferência: os últimos textos copiados, cada um um botão que copia de novo, e os botões de pausar e limpar (2×2).
 * @param context Fontes de dados.
 */
function clipboardFace({ feeds, now }: AreaContext): AreaBody {
  const state = feeds.clip();
  const items = state.items.slice(0, 4);
  return {
    key: `${state.paused}|${items.map((item) => `${item.id}:${Math.floor(item.ageSecs / 60)}`).join(",")}`,
    label: state.paused ? "Área de transferência: registro pausado." : "Área de transferência: últimos itens copiados.",
    gradient: "linear-gradient(160deg,#3b4358,#232838)",
    render(root) {
      const status = h("span", { c: "f-sub", s: "font-size:10px;margin-left:auto;white-space:nowrap" });
      const control = (action: "pause" | "resume" | "clear", done: string): void => {
        void invoke("widget_clipboard_control", { action })
          .then(() => flash(status, done))
          .catch((error: unknown) => flash(status, failure(error, "Não foi possível.")));
      };
      const chipButton = (text: string, run: () => void): HTMLButtonElement => {
        const button = h("button", "f-chip", text);
        button.type = "button";
        button.addEventListener("click", (event) => {
          event.stopPropagation();
          run();
        });
        return button;
      };
      root.append(h("div", "f-t", "Área de transferência"));
      if (items.length === 0) {
        root.append(h("p", { c: "f-empty", s: "margin-top:10px" }, state.paused ? "Registro pausado." : "Copie algo e ele aparece aqui."));
      } else {
        root.append(h("div", { s: "display:grid;gap:5px;margin-top:8px" }, ...items.map((item) => {
          const line = h("button", { c: "f-clip", title: `Copiado ${ago(now.getTime() - item.ageSecs * 1_000, now)} · clique para copiar de novo` }, item.preview || "(espaços)");
          line.type = "button";
          line.addEventListener("click", (event) => {
            event.stopPropagation();
            void invoke("widget_clipboard_paste", { id: item.id })
              .then(() => flash(status, "Copiado. Cole com Ctrl + V."))
              .catch((error: unknown) => flash(status, failure(error, "Não foi possível copiar.")));
          });
          return line;
        })));
      }
      root.append(h("div", { c: "f-row", s: "justify-content:flex-start;margin-top:8px" },
        chipButton(state.paused ? "Retomar" : "Pausar", () => control(state.paused ? "resume" : "pause", state.paused ? "Registro retomado." : "Registro pausado.")),
        chipButton("Limpar", () => control("clear", "Histórico apagado.")),
        status,
      ));
    },
  };
}

/**
 * Emoji: seus emojis em uma grade de botões que copiam ao clicar (2×2 em três colunas; 2×1 em quatro).
 * @param context Tamanho e configuração.
 */
function emojiFace({ config, uid, h: rows }: AreaContext): AreaBody {
  const items = parseEmojiConfig(config).items;
  return {
    key: `${uid}|${rows}|${items.join("")}`,
    label: "Emojis",
    gradient: "linear-gradient(160deg,#5a4a2a,#352c1b)",
    render(root) {
      if (items.length === 0) {
        root.append(h("div", "f-t", "Emoji"), h("p", { c: "f-empty", s: "margin-top:10px" }, "Escolha os emojis no editor (selecione o cartão)."));
        return;
      }
      const status = h("span", { c: "f-sub", s: "font-size:10px;text-transform:none;letter-spacing:0" });
      const grid = h("div", { s: `display:grid;grid-template-columns:repeat(${rows >= 2 ? 3 : 4},1fr);gap:7px;margin-top:${rows >= 2 ? 9 : 0}px` },
        ...items.map((emoji, index) => {
          const button = h("button", { c: "f-emoji", s: `height:${rows >= 2 ? 38 : 36}px;font-size:${rows >= 2 ? 24 : 22}px`, title: "Copiar" }, emoji);
          button.type = "button";
          button.addEventListener("click", (event) => {
            event.stopPropagation();
            void invoke("widget_copy_emoji", { uid: uid ?? null, index })
              .then(() => flash(status, "Copiado"))
              .catch((error: unknown) => flash(status, failure(error, "Não foi possível copiar.")));
          });
          return button;
        }));
      if (rows >= 2) root.append(h("div", "f-row", h("span", "f-t", "Emoji"), status));
      root.append(grid);
      if (rows < 2) root.append(h("div", { s: "position:absolute;right:16px;bottom:6px" }, status));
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
 * Capturas de tela: botão para recortar a tela e os quadros das últimas capturas, que abrem ao clicar (2×2 e 2×1).
 * @param context Tamanho, relógio e fontes de dados.
 */
function shotsFace({ feeds, now, h: rows }: AreaContext): AreaBody {
  const items = feeds.shots().slice(0, rows >= 2 ? 6 : 3);
  const today = feeds.shots().filter((item) => new Date(item.modifiedMs).toDateString() === now.toDateString()).length;
  return {
    key: `${rows}|${items.map((item) => `${item.name}|${ago(item.modifiedMs, now)}`).join("\n")}|${today}`,
    label: "Capturas de tela",
    gradient: "linear-gradient(160deg,#35516b,#1f3045)",
    render(root) {
      const status = h("div", { c: "f-sub", s: "font-size:10px;margin-top:8px" }, today > 0 ? `Win + Shift + S · ${today} de hoje` : "Win + Shift + S · nenhuma ainda hoje");
      const capture = h("button", { c: "f-btn", s: "width:28px;height:28px", title: "Capturar tela" }, icon("shot", 15));
      capture.type = "button";
      capture.addEventListener("click", (event) => {
        event.stopPropagation();
        void invoke("widget_start_capture").catch((error: unknown) => flash(status, failure(error, "Não foi possível abrir o recorte.")));
      });
      root.append(h("div", "f-row", h("span", "f-t", "Capturas"), capture));
      if (items.length === 0) {
        root.append(h("p", { c: "f-empty", s: "margin-top:10px" }, "Nenhuma captura ainda."));
        return;
      }
      root.append(h("div", { s: "display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin-top:10px" }, ...items.map((item) => {
        const tile = h("button", { c: "f-shot", s: `height:${rows >= 2 ? 50 : 36}px;background:${shotTint(item.name)}`, title: `${item.name} · ${ago(item.modifiedMs, now)}` }, h("span", undefined, ago(item.modifiedMs, now)));
        tile.type = "button";
        tile.addEventListener("click", (event) => {
          event.stopPropagation();
          void invoke("widget_open_shot", { name: item.name }).catch((error: unknown) => flash(status, failure(error, "Não foi possível abrir.")));
        });
        return tile;
      })));
      if (rows >= 2) root.append(status);
    },
  };
}

/**
 * Beber água: o copo (ou a barra) que enche conforme os copos do dia e os litros embaixo (1×2 e 2×1).
 * @param context Tamanho do cartão.
 */
function waterFace({ w, uid }: AreaContext): AreaBody {
  const count = isSample(uid) ? 5 : readWater();
  const percent = Math.min(100, Math.round((count / WATER_GOAL) * 100));
  const liters = `${(count * 0.25).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} L`;
  return {
    key: `${w}|${count}`,
    label: `Beber água: ${count} de ${WATER_GOAL} copos. Clique soma um; botão direito tira um.`,
    gradient: "linear-gradient(160deg,#1c6fa8,#124a78)",
    render(root) {
      if (w >= 2) {
        root.append(h("div", { s: "display:grid;grid-template-columns:auto 1fr auto;gap:12px;align-items:center;height:100%" },
          h("span", { c: "f-sub", s: "display:grid" }, icon("drop", 20)),
          h("div", { c: "f-tank h", s: `--p:${percent}%;height:34px` }, h("i")),
          h("div", { s: "font-size:12px;font-weight:650;white-space:nowrap" }, liters),
        ));
        return;
      }
      root.append(h("div", { s: "display:grid;grid-template-rows:auto 1fr auto;gap:8px;height:100%" },
        h("span", { c: "f-sub", s: "display:grid;justify-items:center" }, icon("drop", 18)),
        h("div", { c: "f-tank", s: `--p:${percent}%` }, h("i")),
        h("div", { s: "text-align:center;font-size:12px;font-weight:650" }, liters),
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
    gradient: "linear-gradient(160deg,#2f7d6b,#1b4a4a)",
    render(root) {
      const swap = h("button", { c: "f-btn", s: "width:30px;height:30px", title: "Trocar os lados" }, icon("swap", 18));
      swap.type = "button";
      swap.dataset.act = "swap";
      root.append(
        h("div", "f-t", "Conversor"),
        h("div", { s: "display:grid;grid-template-columns:1fr auto 1fr;gap:8px;align-items:center;margin-top:12px" },
          h("div", { s: "min-width:0" }, h("div", { c: "f-num", s: "font-size:26px;font-weight:600;white-space:nowrap" }, left), h("div", { c: "f-sub", s: "font-size:10.5px;margin-top:3px" }, unitLabel(cfg.category, from))),
          swap,
          h("div", { s: "text-align:right;min-width:0" }, h("div", { c: "f-num", s: `font-size:${result.length > 7 ? 18 : 26}px;font-weight:600;white-space:nowrap` }, result), h("div", { c: "f-sub", s: "font-size:10.5px;margin-top:3px" }, unitLabel(cfg.category, to))),
        ),
      );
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
    gradient: "linear-gradient(160deg,#3f4452,#262a35)",
    render(root) {
      const button = roundButton("lock", true, undefined, locked ? "Destravar" : "Travar");
      button.style.cssText = `width:48px;height:48px;${locked ? "background:#f2b84b" : ""}`;
      button.firstElementChild?.setAttribute("width", "22");
      button.firstElementChild?.setAttribute("height", "22");
      root.append(h("div", { c: "f-center", s: "gap:9px" }, button, h("span", { s: `font-size:12px;font-weight:650;white-space:nowrap;${failed && !locked ? "color:#ffb86b" : ""}` }, text)));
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
