/**
 * Listas que a pessoa monta em campos separados: sites de notícias, rádios, perfis de foco, etapas do Pomodoro, minutos do timer,
 * frases, pads, controles, aplicativos e jogos. O texto salvo continua no formato que o Painel, a placa e o PC já leem.
 */
import { midiPad, nameList, nameText, optionLines, oscPadName } from "./panel-devices.js";
import { DEFAULT_PROFILES, optionList, quoteParts } from "./panel-widgets.js";

/** Linha da lista: o valor de cada campo pelo código dele. */
export type Row = Record<string, string>;

/** Campo de uma linha. */
export interface RowField {
  key: string;
  label: string;
  /** `fixed` só mostra o valor, que veio de uma escolha. */
  kind: "text" | "url" | "number" | "select" | "fixed";
  min?: number;
  /** Maior valor, que pode depender do resto da linha. */
  max?: number | ((row: Row) => number);
  choices?: ReadonlyArray<readonly [value: string, label: string]>;
  placeholder?: string;
  /** Ocupa a linha inteira. */
  wide?: boolean;
  /** Diz se o campo existe para os outros valores da linha. */
  when?: (row: Row) => boolean;
}

/** Como uma lista é lida, mostrada e gravada. */
export interface RowList {
  /** Maior número de linhas que o cartão usa. */
  max: number;
  /** Nome de uma linha, usado nos botões e nos avisos. */
  noun: string;
  /** Texto do botão que cria uma linha. Ausente quando as linhas só vêm de uma lista de escolhas. */
  add?: string;
  /** Linhas pequenas, várias por fileira. */
  compact?: boolean;
  fields: (options: Options) => readonly RowField[];
  read: (options: Options) => Row[];
  /** Texto salvo na opção. Vazio apaga a opção. */
  write: (rows: readonly Row[], options: Options) => string;
  /** Linha nova. */
  blank: (options: Options, rows: readonly Row[]) => Row;
  /** Linhas usadas enquanto a pessoa não muda nada. */
  ready?: readonly Row[];
  /** Conjuntos prontos que entram com um clique. */
  packs?: (options: Options) => ReadonlyArray<readonly [label: string, rows: readonly Row[]]>;
  /** O que falta em uma linha para ela funcionar, ou texto vazio. */
  problem?: (row: Row, options: Options) => string;
  /** Diz se a ordem vale. Sem isto, qualquer ordem vale. */
  allowed?: (rows: readonly Row[]) => boolean;
  /** Ajusta a lista depois de tirar uma linha. */
  settle?: (rows: Row[]) => Row[];
  /** De onde vêm as escolhas prontas do PC. */
  picks?: "apps" | "games";
  /** Busca oferecida acima da lista. */
  find?: "radio" | "feed";
}

type Options = Record<string, string> | undefined;

/** Maior texto que o Core guarda em uma opção, com folga. */
export const MAX_ROWS_TEXT = 2_000;

/** Tira de um campo o que separa os campos no texto salvo. @param text Texto digitado. */
const clean = (text = ""): string => text.replace(/[|\u0000-\u001f\u007f-\u009f]/g, " ").replace(/\s+/g, " ").trim();

/** Número inteiro dentro da faixa, ou o padrão. */
function whole(raw: string | undefined, min: number, max: number, fallback: number): string {
  const text = raw?.trim() ?? "";
  const value = /^\d+$/.test(text) ? Number(text) : Number.NaN;
  return String(value >= min && value <= max ? value : fallback);
}

/** Lista gravada em JSON, ou vazio quando não sobra nenhuma linha. */
const json = (lines: readonly string[]): string => {
  const kept = lines.filter((line) => line.replaceAll("|", "").trim());
  return kept.length ? JSON.stringify(kept) : "";
};

/** Campo Nome, igual em várias listas. */
const NAME: RowField = { key: "name", label: "Nome", kind: "text" };

/** Diz se um endereço de rádio vale. As regras são as de `radio_station` no Core. */
export const radioUrl = (url: string): boolean => url.length <= 500 && /^https?:\/\/[^\s/?#@"<>\\]+(?:[/?#][^\s"<>\\]*)?$/.test(url);

/** Diz se um endereço de feed vale: `https`, com um nome público. As regras completas estão em `public_https_url`. */
export const feedUrl = (url: string): boolean => url.length <= 260 && /^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z][a-z0-9-]*(?:[/?#]\S*)?$/i.test(url);

/** Completa um endereço digitado sem o começo. @param raw Texto digitado. */
export function fixUrl(raw: string): string {
  const url = raw.trim();
  return url && !url.includes("://") && /^[^\s/]+\.[^\s/]+/.test(url) ? `https://${url}` : url;
}

/** Lê `Nome | endereço`. Uma linha só com o endereço fica sem nome. @param line Linha. @param cut Posição da barra. */
function namedUrl(line: string, cut: number): Row {
  if (cut < 0) return /^https?:/i.test(line) ? { name: "", url: line } : { name: line, url: "" };
  return { name: line.slice(0, cut).trim(), url: line.slice(cut + 1).trim() };
}

const STEP_KINDS = [["focus", "Foco"], ["break", "Pausa"], ["long", "Pausa longa"]] as const;
const PAD_KINDS = [["note", "Nota"], ["cc", "Controle (CC)"], ["program", "Programa"]] as const;

/** Sons de bateria do padrão General MIDI, no canal 10. */
const DRUMS: readonly Row[] = ([["Bumbo", 36], ["Caixa", 38], ["Chimbal fechado", 42], ["Chimbal aberto", 46], ["Tom grave", 45], ["Tom agudo", 50], ["Prato", 49], ["Condução", 51]] as const)
  .map(([name, number]) => ({ name, kind: "note", number: String(number), value: "110", channel: "10" }));

const oscMode = (options: Options): boolean => options?.mode === "osc";

/** Lê um pad MIDI para os campos. Uma linha que não pode ser entendida mantém só o nome. */
function midiRow(line: string): Row {
  const pad = midiPad(line);
  if (!pad) return { name: clean(line.split("|")[0]), kind: "note", number: "60", value: "110", channel: "1" };
  return { name: pad.name, kind: pad.kind, number: String(pad.number), value: String(pad.value), channel: String(pad.channel) };
}

/** Escreve um pad MIDI, como `Bumbo | nota 36 110 | canal 10`. */
function midiLine(row: Row, control: boolean): string {
  const kind = control ? "cc" : row.kind;
  const number = whole(row.number, 0, 127, 0);
  const message = kind === "program" ? `programa ${number}`
    : control ? `cc ${number}` : `${kind === "cc" ? "cc" : "nota"} ${number} ${whole(row.value, 0, 127, kind === "cc" ? 127 : 110)}`;
  const channel = whole(row.channel, 1, 16, 1);
  return `${clean(row.name)} | ${message}${channel === "1" ? "" : ` | canal ${channel}`}`;
}

/** Lê um pad OSC, como `Cena 1 | /scene/1 | 1`. */
function oscRow(line: string): Row {
  const [name = "", path = "", ...rest] = line.split("|").map((part) => part.trim());
  return { name, path: path.startsWith("/") ? path : "", value: path.startsWith("/") ? rest.join(" ") : "" };
}

const OSC_PATH: RowField = { key: "path", label: "Endereço OSC", kind: "text", placeholder: "/cena/1" };
const oscProblem = (row: Row): string => (!clean(row.name) ? "Falta o nome." : !row.path ? "Falta o endereço OSC, que começa com uma barra." : oscPadName(`x | ${row.path}`) ? "" : "Esse endereço OSC tem um caractere que não vale.");
const nameProblem = (row: Row): string => (clean(row.name) ? "" : "Falta o nome.");

const profileRow = (line: string): Row => {
  const [name, focus, rest, every, long] = line.split("|").map((part) => part.trim());
  return { name: name ?? "", focus: whole(focus, 1, 180, 25), rest: whole(rest, 1, 60, 5), every: whole(every, 0, 12, 0), long: whole(long, 1, 60, 15) };
};

/** Opção de cada cartão que é montada em linhas, pelo tipo do cartão. */
export const ROW_LISTS: Readonly<Record<string, RowList>> = {
  feeds: {
    max: 12, noun: "site", add: "+ Escrever um endereço", find: "feed",
    fields: () => [NAME, { key: "url", label: "Endereço do feed", kind: "url", placeholder: "https://exemplo.com/feed" }],
    read: (options) => optionList(options?.feeds).map((line) => line.trim()).filter(Boolean).map((line) => namedUrl(line, line.lastIndexOf("|"))),
    write: (rows) => json(rows.map((row) => (clean(row.name) ? `${clean(row.name)} | ${row.url.trim()}` : row.url.trim()))),
    blank: () => ({ name: "", url: "" }),
    // Endereços conferidos em 24 de dezembro de 2026.
    packs: () => ([
      ["Agência Brasil · Notícias", "Agência Brasil", "https://agenciabrasil.ebc.com.br/rss/ultimasnoticias/feed.xml"],
      ["InfoMoney · Economia", "InfoMoney", "https://www.infomoney.com.br/feed/"],
      ["Olhar Digital · Tecnologia", "Olhar Digital", "https://olhardigital.com.br/feed/"],
      ["Tecnoblog · Tecnologia", "Tecnoblog", "https://tecnoblog.net/feed/"],
      ["Trivela · Futebol", "Trivela", "https://trivela.com.br/feed/"],
    ] as const).map(([label, name, url]) => [label, [{ name, url }]] as const),
    problem: (row) => (!row.url.trim() ? "Falta o endereço do feed." : feedUrl(row.url.trim()) ? "" : "O endereço precisa começar com https:// e ser de um site público."),
  },
  radio: {
    max: 24, noun: "estação", add: "+ Escrever um endereço", find: "radio",
    fields: () => [NAME, { key: "url", label: "Endereço do som", kind: "url", placeholder: "https://exemplo.com/radio.mp3" }],
    read: (options) => optionLines(options?.stations).map((line) => namedUrl(line, line.indexOf("|"))),
    write: (rows) => json(rows.map((row) => `${clean(row.name)} | ${row.url.trim()}`)),
    blank: () => ({ name: "", url: "" }),
    problem: (row) => nameProblem(row) || (!row.url.trim() ? "Falta o endereço do som." : radioUrl(row.url.trim()) ? "" : "O endereço precisa começar com https:// ou http://."),
  },
  "focus-profile": {
    max: 12, noun: "perfil", add: "+ Novo perfil", ready: DEFAULT_PROFILES.map(profileRow),
    fields: () => [NAME,
      { key: "focus", label: "Foco (min)", kind: "number", min: 1, max: 180 }, { key: "rest", label: "Pausa (min)", kind: "number", min: 1, max: 60 },
      { key: "every", label: "Pausa longa a cada (0 = nunca)", kind: "number", min: 0, max: 12 },
      { key: "long", label: "Pausa longa (min)", kind: "number", min: 1, max: 60, when: (row) => row.every !== "0" }],
    read: (options) => optionList(options?.profiles).map((line) => line.trim()).filter(Boolean).map(profileRow),
    write: (rows) => json(rows.map((row, index) => [clean(row.name) || `Perfil ${index + 1}`, row.focus, row.rest, row.every, row.long].join(" | "))),
    blank: (_, rows) => ({ name: `Perfil ${rows.length + 1}`, focus: "25", rest: "5", every: "4", long: "15" }),
  },
  pomodoro: {
    max: 32, noun: "etapa", add: "+ Próxima etapa", compact: true,
    fields: () => [{ key: "kind", label: "Etapa", kind: "select", choices: STEP_KINDS }, { key: "minutes", label: "Minutos", kind: "number", min: 1, max: (row) => (row.kind === "focus" ? 180 : 60) }],
    read: (options) => {
      const steps = (options?.sequence ?? "").split(",").map((item) => /^\s*(\d+)\s+(focus|break|long)\s*$/.exec(item));
      return steps.flatMap((step) => (step ? [{ kind: step[2], minutes: whole(step[1], 1, step[2] === "focus" ? 180 : 60, 5) }] : []));
    },
    write: (rows) => rows.map((row) => `${whole(row.minutes, 1, row.kind === "focus" ? 180 : 60, row.kind === "focus" ? 25 : 60)} ${row.kind}`).join(", "),
    // Foco e pausa se alternam, então a etapa nova é a que costuma vir depois da última.
    blank: (_, rows) => (rows.at(-1)?.kind === "focus" ? { kind: "break", minutes: "5" } : { kind: "focus", minutes: "25" }),
    packs: () => {
      const step = (kind: string, minutes: number): Row => ({ kind, minutes: String(minutes) });
      const cycle = [step("focus", 25), step("break", 5)];
      return [["4 focos de 25, com pausas", [...cycle, ...cycle, ...cycle, step("focus", 25), step("long", 15)]], ["Foco de 50 e pausa de 10", [step("focus", 50), step("break", 10)]]];
    },
    allowed: (rows) => !rows.length || rows[0].kind === "focus",
    settle: (rows) => {
      const first = rows.findIndex((row) => row.kind === "focus");
      return first < 0 ? [] : rows.slice(first);
    },
  },
  timer: {
    max: 12, noun: "tempo", add: "+ Outro tempo", compact: true, ready: ["1", "3", "5", "10", "15", "25"].map((minutes) => ({ minutes })),
    fields: () => [{ key: "minutes", label: "Minutos", kind: "number", min: 1, max: 180 }],
    read: (options) => optionList(options?.presets).map((item) => item.trim()).filter((item) => /^\d+$/.test(item)).map((item) => ({ minutes: whole(item, 1, 180, 5) })),
    write: (rows) => json(rows.map((row) => whole(row.minutes, 1, 180, 5))),
    blank: (_, rows) => ({ minutes: String([5, 10, 15, 20, 30, 45, 60, 90].find((minutes) => !rows.some((row) => row.minutes === String(minutes))) ?? 120) }),
  },
  quote: {
    max: 40, noun: "frase", add: "+ Nova frase",
    fields: () => [{ key: "text", label: "Frase", kind: "text", wide: true }, { key: "author", label: "Autor (opcional)", kind: "text" }],
    read: (options) => optionList(options?.quotes).map((line) => line.trim()).filter(Boolean).map(quoteParts),
    write: (rows) => json(rows.filter((row) => row.text.trim()).map((row) => (row.author.trim() ? `${row.text.trim()} — ${row.author.trim()}` : row.text.trim()))),
    blank: () => ({ text: "", author: "" }),
  },
  "midi-pad": {
    max: 32, noun: "pad", add: "+ Novo pad",
    fields: () => [NAME, { key: "kind", label: "Envia", kind: "select", choices: PAD_KINDS }, { key: "number", label: "Número", kind: "number", min: 0, max: 127 },
      { key: "value", label: "Força ou valor", kind: "number", min: 0, max: 127, when: (row) => row.kind !== "program" }, { key: "channel", label: "Canal", kind: "number", min: 1, max: 16 }],
    read: (options) => optionLines(options?.pads).map(midiRow),
    write: (rows) => json(rows.map((row) => midiLine(row, false))),
    blank: (_, rows) => {
      const last = rows.at(-1);
      return { name: `Pad ${rows.length + 1}`, kind: last?.kind ?? "note", number: last ? String(Math.min(127, Number(last.number) + 1)) : "60", value: last?.value ?? "110", channel: last?.channel ?? "1" };
    },
    packs: () => [["Bateria com 8 pads", DRUMS]],
    problem: nameProblem,
  },
  "osc-pad": {
    max: 32, noun: "pad", add: "+ Novo pad",
    fields: () => [NAME, OSC_PATH, { key: "value", label: "Valor (opcional)", kind: "text", placeholder: "1" }],
    read: (options) => optionLines(options?.pads).map(oscRow),
    write: (rows) => json(rows.map((row) => [clean(row.name), clean(row.path), clean(row.value)].filter((part, index) => index < 2 || part).join(" | "))),
    blank: (_, rows) => ({ name: `Pad ${rows.length + 1}`, path: "", value: "" }),
    problem: oscProblem,
  },
  "external-mixer": {
    max: 32, noun: "controle", add: "+ Novo controle",
    fields: (options) => (oscMode(options) ? [NAME, { ...OSC_PATH, placeholder: "/ch/01/mix/fader" }]
      : [NAME, { key: "number", label: "Número do controle (CC)", kind: "number", min: 0, max: 127 }, { key: "channel", label: "Canal", kind: "number", min: 1, max: 16 }]),
    read: (options) => optionLines(options?.pads).map((line) => {
      if (oscMode(options)) return oscRow(line);
      const row = midiRow(line);
      return row.kind === "cc" ? row : { ...row, kind: "cc", number: "7" };
    }),
    write: (rows, options) => json(rows.map((row) => (oscMode(options) ? `${clean(row.name)} | ${clean(row.path)}` : midiLine(row, true)))),
    blank: (options, rows) => ({ name: `Canal ${rows.length + 1}`, ...(oscMode(options) ? { path: "", value: "" } : { kind: "cc", number: "7", value: "127", channel: String(Math.min(16, rows.length + 1)) }) }),
    packs: (options) => (oscMode(options) ? [] : [["Volume dos canais 1 a 8",
      Array.from({ length: 8 }, (_, index) => ({ name: `Canal ${index + 1}`, kind: "cc", number: "7", value: "127", channel: String(index + 1) }))]]),
    problem: (row, options) => (oscMode(options) ? oscProblem(row) : nameProblem(row)),
  },
  apps: {
    max: 24, noun: "aplicativo", picks: "apps",
    fields: () => [{ key: "name", label: "Aplicativo", kind: "fixed" }],
    read: (options) => nameList(options?.pinned).map((name) => ({ name })),
    write: (rows) => nameText(rows.map((row) => row.name)),
    blank: () => ({ name: "" }),
  },
  "steam-library": {
    max: 24, noun: "jogo", picks: "games",
    fields: () => [{ key: "name", label: "Jogo", kind: "fixed" }],
    read: (options) => optionList(options?.favorites).map((line) => line.trim()).filter(Boolean).map((name) => ({ name })),
    write: (rows) => json(rows.map((row) => row.name)),
    blank: () => ({ name: "" }),
  },
};

/** Linhas que o cartão usa agora: as salvas ou as prontas. @param type Tipo do cartão. @param options Opções salvas. */
export function rowsOf(type: string, options: Options): Row[] {
  const list = ROW_LISTS[type];
  const saved = list?.read(options).slice(0, list.max) ?? [];
  return (saved.length ? saved : list?.ready ?? []).map((row) => ({ ...row }));
}

/** Texto a salvar. Uma lista igual à pronta devolve vazio, e o cartão acompanha os prontos. */
export function rowsText(type: string, rows: readonly Row[], options: Options): string {
  const list = ROW_LISTS[type];
  const text = list.write(rows, options);
  return list.ready && text === list.write(list.ready, options) ? "" : text;
}

/**
 * Dá um apelido a um dispositivo de som sem mexer nos dos outros, na opção `nome = apelido` com um por linha.
 * @param raw Texto salvo.
 * @param device Nome do dispositivo no Windows.
 * @param label Apelido. Vazio volta ao nome do Windows.
 */
export function withDeviceLabel(raw: string | undefined, device: string, label: string): string {
  // O texto salvo separa nome e apelido no primeiro `=`; a parte antes dele basta para achar o dispositivo.
  const from = device.split("=")[0].trim();
  const lower = device.toLowerCase();
  const rest = (raw ?? "").split(/\r?\n/).filter((line) => {
    const cut = line.indexOf("=");
    const known = line.slice(0, Math.max(0, cut)).trim().toLowerCase();
    // Uma parte do nome, escrita em uma versão anterior, vale até este dispositivo ganhar o próprio apelido.
    return known && (label.trim() ? known !== from.toLowerCase() : !lower.includes(known));
  });
  // A primeira linha que combina é a que vale.
  return [...(label.trim() ? [`${from} = ${label.trim()}`] : []), ...rest].join("\n");
}
