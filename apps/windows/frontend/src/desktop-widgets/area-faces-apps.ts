import { invoke } from "@tauri-apps/api/core";
import { ago, pickWidgetPaths, removeWidgetPath, shortcutNotice, type AreaBody, type AreaContext } from "./bar-widgets";
import { badge, clampStyle, fitText, h, icon, iconNote } from "./area-face-kit";
import { MAX_FOLDERS, MAX_SHELF, parseAppsConfig, parseFoldersConfig, parseShelfConfig, parseShortcutConfig, type FolderItem } from "./widget-config";

/** Desenho dos widgets de Apps e arquivos, igual ao Catálogo aprovado. */

/** Inicial maiúscula do nome de um atalho. @param text Nome ou id. */
function initial(text: string): string {
  return Array.from(text)[0]?.toLocaleUpperCase("pt-BR") ?? "A";
}

/** Texto curto do erro devolvido pelo Core. @param error Erro recebido. @param fallback Texto padrão. */
function failure(error: unknown, fallback: string): string {
  return typeof error === "string" && error ? error.slice(0, 40) : fallback;
}

/**
 * Botão pequeno de adicionar ou tirar um item da lista; a resposta do Core vira aviso no cartão.
 * @param name Ícone.
 * @param title Dica e nome acessível.
 * @param run Ação; devolve o aviso, ou vazio se deu certo.
 */
function listButton(name: "plus" | "close", title: string, run: () => Promise<string>): HTMLButtonElement {
  const control = h("button", { c: name === "plus" ? "f-add" : "f-drop", title }, icon(name, name === "plus" ? 18 : 11));
  control.type = "button";
  control.setAttribute("aria-label", title);
  control.addEventListener("click", (event) => {
    // O clique é do botão, não do cartão.
    event.stopPropagation();
    const origin = control.closest(".dw-card") ?? control;
    void run().then((text) => { if (text) origin.dispatchEvent(new CustomEvent("dw-notice", { bubbles: true, detail: text })); });
  });
  return control;
}

/** Altura, em pixels, que sobra para as linhas embaixo do título de um cartão 2×2. */
const LIST_HEIGHT = 188;
/** Maior altura de uma linha de lista, para poucos itens não ficarem soltos no cartão. */
const LINE_MAX = 52;

/**
 * Título de uma lista e, à direita, uma informação curta.
 * @param title Nome do widget.
 * @param detail Informação; vazio não mostra nada.
 */
function listTitle(title: string, detail: string): HTMLElement {
  return h("div", { c: "f-row", s: "height:16px" }, h("div", "f-t", title), detail !== "" && h("div", { c: "f-sub", s: "font-size:12px;font-weight:600" }, detail));
}

/** Cor do selo de um arquivo pelo tipo; o que não está aqui fica cinza. */
const FILE_COLORS: ReadonlyArray<readonly [RegExp, string]> = [
  [/^pdf$/, "#e5533d"],
  [/^(docx?|odt|rtf|txt|md)$/, "#3f87e6"],
  [/^(xlsx?|ods|csv)$/, "#2f9e5b"],
  [/^(pptx?|odp|key)$/, "#e8833a"],
  [/^(png|jpe?g|gif|webp|bmp|svg|ico|psd|ai)$/, "#9b6bf2"],
  [/^(mp3|wav|flac|ogg|m4a|mp4|mov|mkv|avi|webm)$/, "#e0568b"],
  [/^(zip|rar|7z|tar|gz)$/, "#c99a2e"],
];

/**
 * Selo de um arquivo com a extensão, na cor do tipo; sem extensão, uma pasta.
 * @param name Nome do arquivo.
 * @param size Lado, em pixels.
 */
function fileBadge(name: string, size: number): HTMLElement {
  const extension = /\.([a-z0-9]{1,5})$/i.exec(name)?.[1]?.toLowerCase() ?? "";
  if (!extension) return h("span", { s: `display:grid;place-items:center;flex:none;width:${size}px;height:${size}px;color:var(--f-accent, #f2b84b)` }, icon("folder", Math.round(size * 0.86)));
  const color = FILE_COLORS.find(([pattern]) => pattern.test(extension))?.[1] ?? "#6b7688";
  const font = size * (extension.length > 3 ? 0.27 : 0.32);
  return h("span", { c: "f-badge", s: `width:${size}px;height:${size}px;border-radius:${Math.round(size * 0.26)}px;font-size:${font.toFixed(1)}px;letter-spacing:0;color:#fff;background:linear-gradient(145deg,color-mix(in srgb,${color} 78%,#fff),${color})` }, extension.toUpperCase());
}

/**
 * Espaço tracejado que acrescenta itens: ocupa a vaga que sobra na lista e também aceita arquivos soltos no cartão.
 * @param id `shelf` ou `favs`.
 * @param uid Cartão da área.
 * @param room Altura livre, em pixels.
 */
function addZone(id: "shelf" | "favs", uid: string | undefined, room: number): HTMLButtonElement {
  const what = id === "shelf" ? "arquivos" : "pastas";
  const zone = listButton("plus", `Adicionar ${what}`, () => pickWidgetPaths(id, uid));
  zone.className = room >= 60 ? "f-zone tall" : "f-zone";
  zone.style.height = `${room}px`;
  zone.replaceChildren(icon("plus", room >= 60 ? 26 : 16), room >= 60 ? `Clique ou solte ${what} aqui` : `Adicionar ${what}`);
  return zone;
}

/**
 * Atalho: o selo colorido do programa e o nome embaixo (1×1). O clique do cartão roda o atalho.
 * @param context Configuração do cartão.
 */
function shortcutFace({ config }: AreaContext): AreaBody {
  const shortcut = parseShortcutConfig(config);
  const notice = shortcut.id ? shortcutNotice.get(shortcut.id) : undefined;
  const warning = notice && notice.until > Date.now() ? notice.text : "";
  return {
    key: `${shortcut.id}|${shortcut.label}|${shortcut.color}|${warning}`,
    label: shortcut.id ? `Atalho: ${shortcut.label || shortcut.id}. Clique para abrir.` : "Atalho: clique para escolher um atalho",
    render(root) {
      if (!shortcut.id) {
        root.append(h("div", { c: "f-center", s: "gap:6px" },
          h("span", { c: "f-badge f-badge-empty", s: "width:60px;height:60px;border-radius:17px" }, icon("plus", 30)),
          h("span", { c: "f-name f-sub" }, "Configurar"),
        ));
        return;
      }
      const name = shortcut.label || shortcut.id;
      root.append(h("div", { c: "f-center", s: "gap:6px" },
        badge(shortcut.color, initial(name), 60, 17),
        h("span", { c: warning ? "f-name f-warn" : "f-name" }, warning || name),
      ));
    },
  };
}

/**
 * Coleção de apps: até quatro selos, cada um um botão que roda o atalho. O tamanho acompanha a quantidade:
 * no 2×2, quatro ficam em grade e até três em linhas com o nome ao lado; no 2×1 ficam em fileira.
 * @param context Tamanho e configuração do cartão.
 */
function appsFace({ config, w, h: rows }: AreaContext): AreaBody {
  const items = parseAppsConfig(config).items;
  return {
    key: `${w}x${rows}|${items.map((item) => `${item.id}${item.label}${item.color}`).join("|")}`,
    label: "Coleção de apps",
    render(root) {
      if (items.length === 0) {
        root.append(iconNote("plus", "Clique no cartão para escolher os apps.", rows < 2));
        return;
      }
      const count = items.length;
      // Nome ao lado do selo quando o cartão tem poucas linhas para preencher.
      const beside = rows >= 2 ? count === 2 || count === 3 : count === 1;
      const side = rows >= 2 ? (count === 1 ? 134 : count === 2 ? 84 : count === 3 ? 58 : 66) : count === 1 ? 76 : count === 2 ? 60 : count === 3 ? 56 : 48;
      const font = beside ? (side >= 76 ? 18 : 16) : side >= 100 ? 18 : side >= 60 ? 13 : 11.5;
      const columns = beside || count === 1 ? 1 : rows >= 2 ? 2 : count;
      const grid = h("div", { c: "f-apps", s: `grid-template-columns:repeat(${columns},minmax(0,1fr));gap:${columns > 1 ? "0 4px" : "0"}` });
      for (const item of items) {
        const name = item.label || item.id;
        const caption = h("span", { s: `max-width:100%;font-size:${font}px;font-weight:600;${beside ? `min-width:0;text-align:left;overflow-wrap:anywhere;${clampStyle(font, 2)}` : "overflow:hidden;text-overflow:ellipsis;white-space:nowrap"}` }, name);
        const button = h("button", { c: beside ? "f-app beside" : "f-app", title: name }, badge(item.color, initial(name), side, Math.round(side * 0.28)), caption);
        button.type = "button";
        button.addEventListener("click", () => {
          // O Core confere o atalho no Painel; aqui só aparece o aviso se ele recusar.
          void invoke<string>("widget_run_shortcut", { id: item.id }).catch((error: unknown) => {
            caption.textContent = failure(error, "Não abriu");
            window.setTimeout(() => { caption.textContent = name; }, 3_000);
          });
        });
        grid.append(button);
      }
      root.append(grid);
    },
  };
}

/** Linhas de nome e detalhe, uma embaixo da outra. @param name Nome. @param detail Detalhe. @param big Letra maior, para linhas altas. */
function twoLines(name: string, detail: string, big: boolean): HTMLElement {
  return h("div", { s: "min-width:0;flex:1" },
    h("div", { c: "f-cut", s: `font-size:${big ? 15 : 13.5}px;font-weight:600` }, name),
    h("div", { c: "f-sub f-cut", s: `font-size:${big ? 12 : 11}px;margin-top:${big ? 2 : 1}px` }, detail),
  );
}

/**
 * Linha de pasta ou arquivo com o nome e o caminho embaixo; o clique pede ao Core para abrir o item da posição `index`.
 * @param item Nome e caminho.
 * @param kind Pasta (Explorer) ou arquivo (programa padrão).
 * @param index Posição na lista guardada no Core.
 * @param uid Cartão da área.
 * @param big Letra e selo maiores, para linhas altas.
 */
function pathLine(item: FolderItem, kind: "folder" | "shelf", index: number, uid: string | undefined, big: boolean): HTMLElement {
  const text = twoLines(item.name, item.path, big);
  const line = h("button", { c: "f-line", title: item.path }, kind === "folder" ? h("span", { s: "color:var(--f-accent, #f2b84b);display:grid" }, icon("folder", big ? 32 : 26)) : fileBadge(item.path, big ? 34 : 28), text);
  line.type = "button";
  line.addEventListener("click", () => {
    void invoke(kind === "shelf" ? "widget_open_shelf" : "widget_open_folder", { uid: uid ?? null, index }).catch((error: unknown) => {
      text.lastElementChild!.textContent = failure(error, "Não foi possível abrir.");
    });
  });
  return h("div", "f-line-row", line, listButton("close", `Tirar ${item.name} da lista`, () => removeWidgetPath(kind === "shelf" ? "shelf" : "favs", uid, index)));
}

/**
 * Lista de pastas ou arquivos escolhidos (2×2): as linhas crescem com o espaço e a vaga que sobra vira o tracejado de adicionar.
 * @param title Nome do widget.
 * @param id `shelf` ou `favs`.
 * @param items Itens guardados.
 * @param limit Máximo de itens.
 * @param uid Cartão da área.
 */
function pathList(title: string, id: "shelf" | "favs", items: readonly FolderItem[], limit: number, uid: string | undefined): HTMLElement[] {
  const free = items.length < limit;
  const line = Math.min(LINE_MAX, Math.floor((LIST_HEIGHT - (free ? 42 : 0)) / items.length));
  return [
    listTitle(title, `${items.length} de ${limit}`),
    h("div", { c: "f-list", s: `grid-auto-rows:${line}px` }, ...items.map((item, index) => pathLine(item, id === "shelf" ? "shelf" : "folder", index, uid, line >= 46))),
    ...(free ? [addZone(id, uid, LIST_HEIGHT - line * items.length - 8)] : []),
  ];
}

/**
 * Lista vazia (2×2): o cartão inteiro vira o lugar de soltar; o clique do cartão abre a escolha.
 * @param title Nome do widget.
 * @param name Ícone.
 * @param text Instrução.
 */
function emptyList(title: string, name: "folder" | "tray", text: string): HTMLElement[] {
  return [listTitle(title, ""), h("div", { c: "f-shelf", s: `margin-top:10px;height:${LIST_HEIGHT}px;gap:12px` }, h("span", { c: "f-sub", s: "display:grid" }, icon(name, 56)), h("span", { s: "max-width:170px;font-size:14px;font-weight:600;line-height:1.35;text-align:center;text-wrap:balance" }, text))];
}

/**
 * Pastas favoritas: uma linha por pasta, com o caminho embaixo do nome.
 * @param context Configuração e cartão.
 */
function favsFace({ config, uid }: AreaContext): AreaBody {
  const items = parseFoldersConfig(config).items;
  return {
    key: `${uid}|${items.map((item) => `${item.name}${item.path}`).join("|")}`,
    label: "Pastas favoritas",
    render(root) {
      root.append(...(items.length === 0 ? emptyList("Pastas favoritas", "folder", "Clique para escolher as pastas ou solte-as aqui") : pathList("Pastas favoritas", "favs", items, MAX_FOLDERS, uid)));
    },
  };
}

/**
 * Arquivos recentes: uma linha por arquivo, com o selo do tipo, o nome e há quanto tempo foi aberto.
 * @param context Relógio e fontes de dados.
 */
function recentFace({ feeds, now }: AreaContext): AreaBody {
  const items = feeds.recent().slice(0, 5);
  return {
    key: items.map((item) => `${item.name}|${ago(item.modifiedMs, now)}`).join("\n"),
    label: "Arquivos recentes",
    render(root) {
      if (items.length === 0) {
        root.append(iconNote("clock", "Nenhum arquivo recente.", false));
        return;
      }
      const line = Math.min(LINE_MAX, Math.floor(LIST_HEIGHT / items.length));
      const big = line >= 46;
      root.append(listTitle("Arquivos recentes", ""), h("div", { c: "f-list", s: `grid-auto-rows:${line}px` }, ...items.map((item) => {
        const text = twoLines(item.name, ago(item.modifiedMs, now), big);
        const button = h("button", { c: "f-line", title: item.name }, fileBadge(item.name, big ? 34 : 28), text);
        button.type = "button";
        button.addEventListener("click", () => {
          void invoke("widget_open_recent", { name: item.name }).catch((error: unknown) => {
            text.lastElementChild!.textContent = failure(error, "Não abriu");
          });
        });
        return h("div", "f-line-row", button);
      })));
    },
  };
}

/**
 * Prateleira: os arquivos guardados, cada um um botão que abre no programa padrão, e o tracejado para guardar mais.
 * No cartão baixo (2×1) aparecem até dois arquivos e quantos mais existem.
 * @param context Tamanho e configuração do cartão.
 */
function shelfFace({ config, uid, h: rows }: AreaContext): AreaBody {
  const items = parseShelfConfig(config).items;
  return {
    key: `${uid}|${rows}|${items.map((item) => `${item.name}${item.path}`).join("|")}`,
    label: "Prateleira",
    render(root) {
      if (rows >= 2) {
        root.append(...(items.length === 0 ? emptyList("Prateleira", "tray", "Clique para escolher os arquivos ou solte-os aqui") : pathList("Prateleira", "shelf", items, MAX_SHELF, uid)));
        return;
      }
      if (items.length === 0) {
        root.append(h("div", { c: "f-shelf wide", s: "height:100%" }, h("span", { c: "f-sub", s: "display:grid" }, icon("tray", 40)), h("span", { s: "font-size:14px;font-weight:600;line-height:1.35" }, "Clique ou solte arquivos aqui")));
        return;
      }
      const alone = items.length === 1;
      const more = items.length - 2;
      // Um arquivo só: o nome cresce até ocupar o lado do selo.
      const soloSize = fitText(items[0]!.name, [18, 16, 14.5, 13], { width: 106, height: 70, weight: 600 }) ?? 13;
      const list = items.slice(0, 2).map((item, index) => {
        const chip = h("button", { c: "f-shelf-item", title: item.path, s: alone ? `overflow-wrap:anywhere;${clampStyle(soloSize, 3)}` : "font-size:13.5px" }, item.name);
        chip.type = "button";
        chip.addEventListener("click", () => {
          void invoke("widget_open_shelf", { uid: uid ?? null, index }).catch((error: unknown) => {
            chip.textContent = failure(error, "Não abriu");
          });
        });
        return h("div", { c: "f-shelf-chip", s: `gap:${alone ? 12 : 9}px` }, fileBadge(item.path, alone ? 52 : more > 0 ? 26 : 32), chip, listButton("close", `Tirar ${item.name} da Prateleira`, () => removeWidgetPath("shelf", uid, index)));
      });
      const names = h("div", { s: "display:grid;grid-template-columns:minmax(0,1fr);flex:1;min-width:0;height:100%;align-content:space-evenly" }, ...list, more > 0 && h("div", { c: "f-sub", s: "font-size:12px;font-weight:600;padding-left:35px" }, `e mais ${more}`));
      root.append(h("div", { s: "display:flex;gap:10px;align-items:center;height:100%" }, names, items.length < MAX_SHELF && listButton("plus", "Adicionar arquivos", () => pickWidgetPaths("shelf", uid))));
    },
  };
}

/** Desenhos do grupo Apps e arquivos, por id do catálogo. */
export const APPS_FACES: Record<string, (context: AreaContext) => AreaBody> = {
  shortcut: shortcutFace,
  apps: appsFace,
  favs: favsFace,
  recent: recentFace,
  shelf: shelfFace,
};
