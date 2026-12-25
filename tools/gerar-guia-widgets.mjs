/**
 * Monta `docs/guia/` a partir do que o app usa: o catálogo, as opções de cada widget e os passos de `widget-manual.ts`.
 *
 * node tools/gerar-guia-widgets.mjs            grava os arquivos
 * node tools/gerar-guia-widgets.mjs --conferir só diz se eles estão em dia (código de saída 1 quando não estão)
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "apps", "windows", "frontend", "src");
const OUT = path.join(ROOT, "docs", "guia");
const esbuild = createRequire(import.meta.url)("../apps/windows/node_modules/esbuild");

/** Carrega os módulos da interface fora do navegador. O que depende do Tauri e as imagens ficam vazios. */
async function loadSource() {
  const folder = mkdtempSync(path.join(tmpdir(), "tokibi-guia-"));
  const outfile = path.join(folder, "guia.mjs");
  const empty = {
    name: "vazio",
    setup(build) {
      build.onResolve({ filter: /\.(png|svg|jpg|webp|css)(\?.*)?$|\?raw$/ }, (args) => ({ path: args.path, namespace: "imagem" }));
      build.onLoad({ filter: /.*/, namespace: "imagem" }, () => ({ contents: 'export default ""', loader: "js" }));
      build.onResolve({ filter: /^(@tauri|motion)/ }, (args) => ({ path: args.path, namespace: "tauri" }));
      build.onLoad({ filter: /.*/, namespace: "tauri" }, () => ({
        contents: "module.exports = new Proxy({}, { get: (_, name) => name === '__esModule' ? undefined : () => undefined });", loader: "js",
      }));
    },
  };
  try {
    await esbuild.build({
      stdin: {
        contents: `
          export { GADGETS_ADDABLE_WIDGETS } from "./state/gadgets-hub-catalog.ts";
          export { WIDGET_MANUAL, DESKTOP_MANUAL, MANUAL_ACCOUNTS } from "./state/widget-manual.ts";
          export { boardOptionSpec } from "./components/gadgets-board-editor.ts";
          export { resolveOptionChoices } from "./components/gadgets-widget-options.ts";
          export { desktopVariants, notchVariants, supportsDestination, WIDGET_DESTINATIONS } from "./components/widget-destinations.ts";
          export { WIDGET_CATALOG, WIDGET_CATEGORIES, widgetClickLines } from "./desktop-widgets/catalog.ts";
          export { NOTCH_CARD_FIELDS } from "./settings/notch-card-options.ts";
          export { notchWidgetLabel } from "./settings/notch-widgets.ts";`,
        resolveDir: SRC, loader: "ts",
      },
      bundle: true, format: "esm", platform: "neutral", target: "es2022", outfile, plugins: [empty], logLevel: "error",
    });
    globalThis.localStorage ??= { getItem: () => null, setItem() {} };
    globalThis.document ??= { addEventListener() {}, querySelector: () => null };
    globalThis.window ??= globalThis;
    return await import(pathToFileURL(outfile).href);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

const M = await loadSource();

/** Endereço de um título, como o GitHub monta. @param title Título. */
const anchor = (title) => title.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").trim().replace(/\s/g, "-");
/** Junta itens em uma frase. @param items Itens. */
const join = (items) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} e ${items.at(-1)}`);
/** Lista numerada. @param items Passos. */
const steps = (items) => items.map((item, index) => `${index + 1}. ${item}`).join("\n");
/** Lista com marcadores. @param items Textos. */
const bullets = (items) => items.map((item) => `- ${item}`).join("\n");
/** Deixa um texto da tela seguro dentro do Markdown. @param text Texto. */
const plain = (text) => String(text).replace(/[<>|]/g, (char) => `\\${char}`);

/** Página de cada categoria do catálogo. */
const PAGES = {
  Tempo: ["tempo.md", "Tempo"], "Clima & Céu": ["clima.md", "Clima e céu"], Computador: ["computador.md", "Computador"],
  "IA & Código": ["ia-e-codigo.md", "IA e código"], Pessoal: ["pessoal.md", "Pessoal"], "Web & Dados": ["web-e-dados.md", "Web e dados"],
  Layout: ["layout.md", "Organizar a página"], "Control Deck": ["control-deck.md", "Som, mídia e controles do PC"],
};

/** Opções que ligam uma conta, com o endereço do passo a passo. */
const LINKS = {
  "weather-link": "city", "calendar-links": "calendar", "obs-link": "obs", "discord-link": "discord", "spotify-link": "spotify", "plex-link": "plex",
  "steam-link": "steam", "ha-link": "home", "ha-items": "home", camera: "camera", shortcuts: "shortcuts", shortcut: "shortcuts",
};
/** Como se preenche cada tipo de opção que não tem uma lista de escolhas. */
const KINDS = {
  color: "escolha a cor", datetime: "escolha o dia e a hora no calendário", timezone: "escolha a cidade na lista", zones: "escolha as cidades na lista",
  "live-multi": "marque os que interessam. A lista mostra o que o PC tem agora", "live-select": "escolha na lista, que mostra o que o PC tem agora",
  "control-target": "escolha na lista, que mostra o que está ligado ou aberto agora", lines: "escreva um item por linha", rows: "monte a lista com os botões do próprio campo",
  "calendar-names": "marque os que interessam. Sem nenhum marcado, aparecem todos", "device-names": "escreva um nome curto para cada dispositivo",
  textarea: "escreva o texto", text: "escreva o texto", folder: "escolha a pasta na janela do Windows", pages: "marque as páginas",
  "pc-items": "cadastre e marque na lista", "pc-services": "marque os serviços na lista", workflows: "procure o repositório e marque na lista",
  "deck-list": "monte a sua lista com os botões do próprio campo", "stack-widgets": "monte a pilha com os botões do próprio campo",
  "midi-output": "escolha na lista", "plex-playlists": "marque as playlists",
};

/** Explica uma opção em uma linha. @param type Tipo do widget. @param option Opção do catálogo. */
function describe(type, option) {
  const label = `**${plain(option.label)}:**`;
  // As caixas de conta têm a explicação na página delas.
  const hint = option.hint && !LINKS[option.type] ? ` ${plain(option.hint)}` : "";
  if (option.key === "title") return `${label} o nome no alto do widget. Vazio, fica o nome padrão.`;
  if (option.type === "bool") return `${label} liga ou desliga. Começa ${option.default ? "ligado" : "desligado"}.${hint}`;
  if (option.type === "number") {
    const range = option.min !== undefined && option.max !== undefined ? `, de ${option.min} a ${option.max}` : "";
    return `${label} um número${range}. Começa em ${option.default}.${hint}`;
  }
  if (LINKS[option.type]) return `${label} veja [${M.MANUAL_ACCOUNTS[LINKS[option.type]].title}](contas.md#${anchor(M.MANUAL_ACCOUNTS[LINKS[option.type]].title)}).`;
  if (option.type === "select" || option.type === "multi") {
    const choices = M.resolveOptionChoices(type, option).map((choice) => plain(choice.label));
    const shown = choices.length > 12 ? `${choices.slice(0, 12).join(", ")} e outras ${choices.length - 12}` : join(choices);
    return `${label} ${option.type === "multi" ? "marque" : "escolha"} entre ${shown}.${hint}`;
  }
  return `${label} ${KINDS[option.type] ?? "preencha o campo"}.${hint}`;
}

/** Aviso com a conta que o widget usa. @param manual Passo a passo. */
function accountLine(manual) {
  if (!manual.account) return "";
  const { title } = M.MANUAL_ACCOUNTS[manual.account];
  return `**${manual.alone ? "Se precisar" : "Antes de começar"}:** [${title}](contas.md#${anchor(title)}).`;
}

/** Diz quais opções a placa usa. @param item Widget. */
function boardLine(item) {
  if (!M.supportsDestination(item.type, "board")) return "";
  const known = M.boardOptionSpec(item.type)?.options ?? [];
  if (["stat", "gauge", "chart", "topprocs", "processes", "button"].includes(item.type)) return "Na placa, a escolha principal fica logo abaixo do tamanho do bloco.";
  if (!known.length) return item.options.length ? "Na placa, ele não tem opções além do tamanho." : "";
  // Uma opção só da placa, ou com outro nome ou outro começo nela, é explicada à parte.
  const own = known.filter((option) => !item.options.some((other) => other.key === option.key && other.label === option.label && other.default === option.default));
  const shared = known.filter((option) => !own.includes(option));
  const same = shared.length === item.options.length ? "" : shared.length ? `Na placa, valem só: ${join(shared.map((option) => `**${plain(option.label)}**`))}.` : "";
  const extra = own.length ? `${same ? "Ela também tem opções próprias" : "Na placa, as opções são"}:\n\n${bullets(own.map((option) => describe(item.type, option)))}` : "";
  return [same, extra].filter(Boolean).join("\n\n");
}

/** Texto do guia, sem as referências ao trecho “abaixo”, que só existe na tela. @param text Passo. */
const forPage = (text) => text.replaceAll(", como está abaixo", "").replaceAll(" como está abaixo", "");

/** Seção de um widget do Painel. @param item Widget do catálogo. */
function panelSection(item) {
  const manual = M.WIDGET_MANUAL[item.type];
  const places = M.WIDGET_DESTINATIONS.filter(({ id }) => M.supportsDestination(item.type, id)).map(({ label }) => label);
  const desktop = [...new Set([...M.desktopVariants(item.type, "bar"), ...M.desktopVariants(item.type, "area")])];
  const notch = M.notchVariants(item.type);
  const also = [
    ...(desktop.length ? [`na barra e na área: ${join(desktop.map((widget) => `[${widget.name}](area-e-barra.md#${anchor(widget.name)})`))}`] : []),
    ...(notch.length ? [`no [Notch](notch.md#${anchor(M.notchWidgetLabel(notch[0]))})`] : []),
  ];
  return [
    `## ${item.name}`,
    plain(item.desc),
    `*Onde aparece: ${join(places)}.*`,
    accountLine(manual),
    manual.alone ? (manual.steps.length ? "Já funciona ao ser colocado. Se quiser mudar algo:" : "Já funciona ao ser colocado, sem nenhum ajuste.") : "",
    manual.steps.length ? (manual.alone ? bullets : steps)(manual.steps.map(forPage)) : "",
    manual.tips?.length ? `**Dicas**\n\n${bullets(manual.tips.map(forPage))}` : "",
    item.options.length ? `<details><summary>Todas as opções (${item.options.length})</summary>\n\n${bullets(item.options.map((option) => describe(item.type, option)))}\n\n</details>` : "",
    boardLine(item),
    also.length ? `Também existe ${also.join(" e ")}, com opções próprias.` : "",
  ].filter(Boolean).join("\n\n");
}

/** Seção de um widget da barra ou da área. @param widget Widget do catálogo do computador. */
function desktopSection(widget) {
  const manual = M.DESKTOP_MANUAL[widget.id];
  const places = [widget.barSizes.length ? "Barra de tarefas" : "", widget.areaSizes.length ? "Área de trabalho" : ""].filter(Boolean);
  const clicks = M.widgetClickLines(widget.id).map((line) => plain(line.replace(/ ?Se faltar algo, o clique abre as opções ao lado do (widget|cartão)\./, "")));
  return [
    `### ${widget.name}`,
    plain(widget.description),
    `*Onde aparece: ${join(places)}.*`,
    manual.alone ? (manual.steps.length ? "Já funciona ao ser colocado." : "Já funciona ao ser colocado, sem nenhum ajuste.") : "",
    manual.steps.length ? (manual.alone ? bullets : steps)(manual.steps) : "",
    manual.tips?.length ? `**Dicas**\n\n${bullets(manual.tips)}` : "",
    clicks.length ? `O que o clique faz:\n\n${bullets(clicks)}` : "",
  ].filter(Boolean).join("\n\n");
}

/** Explica um campo do Notch. @param field Campo. */
function notchField(field) {
  if (field.kind === "city") return "**Cidade:** busque pelo nome ou use a localização. Vale para o app inteiro.";
  if (field.kind === "toggle") return `**${field.label}:** liga ou desliga. Começa ${field.value ? "ligado" : "desligado"}.`;
  if (field.kind === "choice") return `**${field.label}:** escolha entre ${join(field.choices.map(([, label]) => label))}.`;
  if (field.kind === "zones") return `**${field.label}:** escolha até ${field.max} na lista.`;
  return `**${field.label}:** escolha a cidade na lista.`;
}

const NOTE = "<!-- Gerado por tools/gerar-guia-widgets.mjs. Para mudar um texto, edite apps/windows/frontend/src/state/widget-manual.ts e gere de novo. -->";
const BACK = "[← Voltar ao guia](README.md)";
const files = {};
const widgets = M.GADGETS_ADDABLE_WIDGETS;
const index = [];

// Uma página por categoria do Painel.
for (const [category, [file, title]] of Object.entries(PAGES)) {
  const items = widgets.filter((item) => item.cat === category);
  for (const item of items) index.push([item.name, `${file}#${anchor(item.name)}`, "Painel"]);
  files[file] = [NOTE, `# ${title}`, BACK, "Estes widgets vão no celular e, quando indicado, na placa. As opções ficam em **Painel › Páginas**: clique no bloco e abra a aba **Bloco**. Depois de mudar, clique em **Salvar**.",
    bullets(items.map((item) => `[${item.name}](#${anchor(item.name)})`)), ...items.map(panelSection)].join("\n\n");
}
const unknown = widgets.filter((item) => !PAGES[item.cat]);
if (unknown.length) throw new Error(`Categoria sem página: ${unknown.map((item) => item.cat).join(", ")}`);

files["contas.md"] = [NOTE, "# Contas, aparelhos e permissões", BACK,
  "Cada conta é ligada uma vez e vale para todos os widgets. Quase todas também ficam em **Painel › Configurar › Conexões**.",
  bullets(Object.values(M.MANUAL_ACCOUNTS).map(({ title }) => `[${title}](#${anchor(title)})`)),
  ...Object.values(M.MANUAL_ACCOUNTS).map((account) => [`## ${account.title}`, steps(account.steps), account.tips?.length ? `**Dicas**\n\n${bullets(account.tips)}` : ""].filter(Boolean).join("\n\n"))].join("\n\n");

files["area-e-barra.md"] = [NOTE, "# Área de trabalho e barra de tarefas", BACK,
  "As opções abrem ao lado do próprio widget, e a mudança vale na hora.",
  bullets(["**Na área de trabalho:** passe o mouse no widget e clique em **Configurar**. O botão direito também serve em quase todos.", "**Na barra de tarefas:** clique no widget com o botão direito e escolha **Configurar**.",
    "**Tamanho e remoção:** ficam no mesmo painel. **Remover** pede um segundo clique.", "**Mover na área:** segure e arraste. Dá para levar de um monitor para o outro.",
    "**Ponto laranja:** o widget precisa de alguma coisa. Clique nele, e o painel diz o que falta."]),
  ...M.WIDGET_CATEGORIES.flatMap(({ id, label }) => {
    const items = M.WIDGET_CATALOG.filter((widget) => widget.category === id);
    for (const widget of items) index.push([widget.name, `area-e-barra.md#${anchor(widget.name)}`, "Barra e área"]);
    return items.length ? [`## ${label}`, ...items.map(desktopSection)] : [];
  })].join("\n\n");

files["notch.md"] = [NOTE, "# Notch", BACK,
  "O Notch de cima (**Top Notch**) e o da barra (**Taskbar Notch**) usam os mesmos widgets. A mudança vale na hora.",
  steps(["Para colocar um widget, abra **Widgets**, clique em **Notch** e marque em qual dos dois ele aparece.", "Para mudar as opções, passe o mouse no widget, dentro do Notch, e clique na engrenagem. O botão direito faz o mesmo.",
    "Para mudar a ordem ou criar abas, abra a tela **Notch**. O botão **Ajustar** tem as mesmas opções."]),
  ...Object.entries(M.NOTCH_CARD_FIELDS).map(([id, fields]) => {
    const name = M.notchWidgetLabel(id);
    index.push([name, `notch.md#${anchor(name)}`, "Notch"]);
    return `## ${name}\n\n${bullets(fields.map(notchField))}`;
  })].join("\n\n");

const total = widgets.reduce((sum, item) => sum + item.options.length, 0) + Object.values(M.NOTCH_CARD_FIELDS).flat().length;
index.sort((a, b) => a[0].localeCompare(b[0], "pt-BR"));
const names = [...new Set(index.map(([name]) => name))];
files["README.md"] = [NOTE, "# Guia dos widgets do Tokibi",
  "Como colocar e configurar cada widget, passo a passo. O mesmo texto aparece dentro do app, em **Como configurar**, ao lado das opções.",
  "## Colocar um widget",
  steps(["Abra **Widgets**, no menu.", "No alto, escolha onde ele vai aparecer: **Celular**, **Placa**, **Notch**, **Barra de tarefas** ou **Área de trabalho**.", "Clique em um widget. A prévia e o **Como configurar** aparecem ao lado.",
    "Clique em **+** para colocar.", "No celular e na placa, clique em **Salvar**, no alto da tela. Nos outros lugares, já está valendo."]),
  "## Mudar as opções depois",
  "| Onde está o widget | Como abrir as opções |\n| --- | --- |\n| Celular e placa | **Painel › Páginas**, clique no bloco e abra a aba **Bloco**. No fim, **Salvar** |\n| Área de trabalho | Passe o mouse no widget e clique em **Configurar** |\n| Barra de tarefas | Botão direito no widget e **Configurar** |\n| Notch | Passe o mouse no widget e clique na engrenagem |",
  "## O widget está vazio",
  bullets(["**Tem um aviso ou um ponto laranja?** Clique nele. O Tokibi diz o que falta e mostra o botão que resolve.", "**Mudou e nada aconteceu no celular ou na placa?** Clique em **Salvar**, no alto do Painel.",
    "**Ele usa uma conta?** Veja [Contas, aparelhos e permissões](contas.md).", `**O celular não mostra nada?** Veja [${M.MANUAL_ACCOUNTS.phone.title}](contas.md#${anchor(M.MANUAL_ACCOUNTS.phone.title)}).`]),
  "## Páginas do guia",
  bullets([...Object.values(PAGES).map(([file, title]) => `[${title}](${file})`), "[Área de trabalho e barra de tarefas](area-e-barra.md)", "[Notch](notch.md)", "[Contas, aparelhos e permissões](contas.md)"]),
  "## Todos os widgets",
  `| Widget | Onde ler |\n| --- | --- |\n${names.map((name) => `| ${plain(name)} | ${index.filter((item) => item[0] === name).map(([, link, where]) => `[${where}](${link})`).join(" · ")} |`).join("\n")}`].join("\n\n");

const check = process.argv.includes("--conferir");
const stale = Object.entries(files).filter(([name, text]) => {
  const file = path.join(OUT, name);
  return !existsSync(file) || readFileSync(file, "utf8").replaceAll("\r\n", "\n") !== `${text}\n`;
});
if (check) {
  console.log(stale.length ? `Guia desatualizado: ${stale.map(([name]) => name).join(", ")}. Rode: node tools/gerar-guia-widgets.mjs` : "Guia dos widgets em dia.");
  process.exitCode = stale.length ? 1 : 0;
} else {
  mkdirSync(OUT, { recursive: true });
  for (const [name, text] of stale) writeFileSync(path.join(OUT, name), `${text}\n`);
  console.log(`docs/guia: ${Object.keys(files).length} páginas, ${names.length} widgets, ${total} opções. Mudaram ${stale.length}.`);
}
