import { invoke } from "@tauri-apps/api/core";
import { ago, shortcutNotice, type AreaBody, type AreaContext } from "./bar-widgets";
import { badge, centerNote, h, icon } from "./area-face-kit";
import { parseAppsConfig, parseFoldersConfig, parseShelfConfig, parseShortcutConfig, type FolderItem } from "./widget-config";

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
    gradient: "linear-gradient(160deg,#2f4a78,#1b2a47)",
    render(root) {
      if (!shortcut.id) {
        root.append(h("div", "f-center",
          h("span", { c: "f-badge f-badge-empty", s: "width:54px;height:54px;border-radius:15px" }, icon("plus", 26)),
          h("span", { c: "f-name f-sub" }, "Configurar"),
        ));
        return;
      }
      const name = shortcut.label || shortcut.id;
      root.append(h("div", "f-center",
        badge(shortcut.color, initial(name), 54, 15),
        h("span", { c: warning ? "f-name f-warn" : "f-name" }, warning || name),
      ));
    },
  };
}

/**
 * Coleção de apps: até quatro selos, cada um um botão que roda o atalho (2×2 em grade, 2×1 em fileira).
 * @param context Tamanho e configuração do cartão.
 */
function appsFace({ config, w, h: rows }: AreaContext): AreaBody {
  const items = parseAppsConfig(config).items;
  return {
    key: `${w}x${rows}|${items.map((item) => `${item.id}${item.label}${item.color}`).join("|")}`,
    label: "Coleção de apps",
    gradient: "linear-gradient(160deg,#3b4358,#232838)",
    render(root) {
      if (items.length === 0) {
        root.append(centerNote("Clique no cartão para escolher os apps."));
        return;
      }
      const columns = rows >= 2 ? 2 : items.length;
      const grid = h("div", { c: "f-apps", s: `grid-template-columns:repeat(${columns},1fr);gap:${rows >= 2 ? "12px 0" : "0"}` });
      for (const item of items) {
        const name = item.label || item.id;
        const caption = h("span", { c: "f-sub", s: "font-size:9.5px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" }, name);
        const button = h("button", { c: "f-app", title: name }, badge(item.color, initial(name), 40, 11), caption);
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

/**
 * Linha de pasta ou arquivo com o nome e o caminho embaixo; o clique pede ao Core para abrir o item da posição `index`.
 * @param item Nome e caminho.
 * @param kind Pasta (Explorer) ou arquivo (programa padrão).
 * @param index Posição na lista guardada no Core.
 * @param uid Cartão da área.
 * @param compact Linhas mais juntas quando há cinco itens.
 */
function pathLine(item: FolderItem, kind: "folder" | "shelf", index: number, uid: string | undefined, compact: boolean): HTMLElement {
  const text = h("div", { s: "min-width:0;flex:1" },
    h("div", { s: "font-size:12px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" }, item.name),
    h("div", { c: "f-sub", s: "font-size:9.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" }, item.path),
  );
  const line = h("button", { c: compact ? "f-line compact" : "f-line", title: item.path }, h("span", { s: "color:#f2b84b;display:grid" }, icon(kind === "folder" ? "folder" : "file", 18)), text);
  line.type = "button";
  line.addEventListener("click", () => {
    void invoke(kind === "shelf" ? "widget_open_shelf" : "widget_open_folder", { uid: uid ?? null, index }).catch((error: unknown) => {
      text.lastElementChild!.textContent = failure(error, "Não foi possível abrir.");
    });
  });
  return line;
}

/**
 * Pastas favoritas: título e uma linha por pasta, com o caminho embaixo do nome.
 * @param context Configuração e cartão.
 */
function favsFace({ config, uid }: AreaContext): AreaBody {
  const items = parseFoldersConfig(config).items;
  return {
    key: `${uid}|${items.map((item) => `${item.name}${item.path}`).join("|")}`,
    label: "Pastas favoritas",
    gradient: "linear-gradient(160deg,#5a4a2a,#352c1b)",
    render(root) {
      root.append(h("div", "f-t", "Pastas favoritas"));
      if (items.length === 0) {
        root.append(h("p", { c: "f-empty", s: "margin-top:10px" }, "Clique no cartão para escolher as pastas."));
        return;
      }
      root.append(h("div", { s: "margin-top:4px" }, ...items.map((item, index) => pathLine(item, "folder", index, uid, items.length > 4))));
    },
  };
}

/**
 * Arquivos recentes: título e uma linha por arquivo, com a hora relativa à direita.
 * @param context Tamanho, relógio e fontes de dados.
 */
function recentFace({ feeds, now, h: rows }: AreaContext): AreaBody {
  const items = feeds.recent().slice(0, rows >= 2 ? 5 : 1);
  return {
    key: `${rows}|${items.map((item) => `${item.name}|${ago(item.modifiedMs, now)}`).join("\n")}`,
    label: "Arquivos recentes",
    gradient: "linear-gradient(160deg,#3a4a6b,#222c44)",
    render(root) {
      root.append(h("div", "f-t", "Arquivos recentes"));
      if (items.length === 0) {
        root.append(h("p", { c: "f-empty", s: "margin-top:10px" }, "Nenhum arquivo recente."));
        return;
      }
      root.append(h("div", { s: "margin-top:4px" }, ...items.map((item) => {
        const time = h("span", { c: "f-sub", s: "font-size:10px;white-space:nowrap" }, ago(item.modifiedMs, now));
        const name = h("span", { s: "flex:1;min-width:0;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" }, item.name);
        const line = h("button", { c: "f-line recent", title: item.name }, h("span", { c: "f-sub", s: "display:grid" }, icon("file", 16)), name, time);
        line.type = "button";
        line.addEventListener("click", () => {
          void invoke("widget_open_recent", { name: item.name }).catch((error: unknown) => {
            time.textContent = failure(error, "Não abriu");
          });
        });
        return line;
      })));
    },
  };
}

/**
 * Prateleira: caixa tracejada com a bandeja e os arquivos guardados, cada um um botão que abre no programa padrão.
 * @param context Tamanho e configuração do cartão.
 */
function shelfFace({ config, uid, h: rows }: AreaContext): AreaBody {
  const items = parseShelfConfig(config).items;
  return {
    key: `${uid}|${rows}|${items.map((item) => `${item.name}${item.path}`).join("|")}`,
    label: "Prateleira",
    gradient: "linear-gradient(160deg,#4a3f5e,#2b2438)",
    render(root) {
      const summary = items.length === 0 ? "Nenhum arquivo guardado" : `${items.length} ${items.length === 1 ? "item guardado" : "itens guardados"}`;
      const names = items.map((item, index) => {
        const chip = h("button", { c: "f-shelf-item", title: item.path }, item.name);
        chip.type = "button";
        chip.addEventListener("click", () => {
          void invoke("widget_open_shelf", { uid: uid ?? null, index }).catch((error: unknown) => {
            chip.textContent = failure(error, "Não abriu");
          });
        });
        return chip;
      });
      const zone = rows >= 2
        ? h("div", { c: "f-shelf", s: "margin-top:8px;height:calc(100% - 26px)" },
            h("span", "f-sub", icon("tray", 26)),
            h("span", { s: "font-size:11px;font-weight:600" }, summary),
            items.length === 0 ? h("span", { c: "f-sub", s: "font-size:9.5px" }, "Clique no cartão para escolher") : h("div", "f-shelf-items", ...names),
          )
        : h("div", { c: "f-shelf wide", s: "height:100%" },
            h("span", "f-sub", icon("tray", 24)),
            // No cartão baixo cabe um arquivo em uma linha; o resto vira "+N".
            h("div", { s: "display:grid;grid-template-columns:minmax(0,1fr);gap:5px;min-width:0" }, h("span", { s: "font-size:11px;font-weight:600" }, summary), items.length > 0 && h("div", "f-shelf-items left", ...names.slice(0, 1), items.length > 1 && h("span", { c: "f-shelf-item", s: "cursor:default;flex:none" }, `+${items.length - 1}`))),
          );
      if (rows >= 2) root.append(h("div", "f-t", "Prateleira"));
      root.append(zone);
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
