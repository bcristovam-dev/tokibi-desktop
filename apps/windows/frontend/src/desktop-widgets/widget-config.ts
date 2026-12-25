/** Configuração própria dos widgets da área de trabalho (cidades, data, texto), guardada como JSON curto em cada cartão. */

import { CONVERTER_CATEGORIES, CONVERTER_VALUES, parseConverterConfig, type ConverterCategory } from "./converter";
import { normalizeNoteText } from "../state/panel-widget-values.js";

/** Tamanho máximo, em caracteres, do JSON de um cartão; o Core aplica o mesmo número. */
export const MAX_CONFIG_LENGTH = 2000;
/** Quantidade máxima de cidades do Relógio mundial. */
export const MAX_WORLD_ZONES = 4;
/** Tamanho máximo do texto do Post-it. */
export const MAX_NOTE_LENGTH = 200;
/** Tamanho máximo do nome da Contagem regressiva. */
export const MAX_COUNT_LABEL = 24;

/** Cidades que o Relógio mundial oferece; o fuso é o identificador IANA usado pelo navegador. */
export const WORLD_ZONES: ReadonlyArray<{ tz: string; name: string }> = [
  { tz: "America/Sao_Paulo", name: "São Paulo" },
  { tz: "America/Manaus", name: "Manaus" },
  { tz: "America/Noronha", name: "Fernando de Noronha" },
  { tz: "America/Argentina/Buenos_Aires", name: "Buenos Aires" },
  { tz: "America/Santiago", name: "Santiago" },
  { tz: "America/Bogota", name: "Bogotá" },
  { tz: "America/Mexico_City", name: "Cidade do México" },
  { tz: "America/New_York", name: "Nova York" },
  { tz: "America/Chicago", name: "Chicago" },
  { tz: "America/Denver", name: "Denver" },
  { tz: "America/Los_Angeles", name: "Los Angeles" },
  { tz: "America/Toronto", name: "Toronto" },
  { tz: "Atlantic/Reykjavik", name: "Reykjavik" },
  { tz: "Europe/Lisbon", name: "Lisboa" },
  { tz: "Europe/London", name: "Londres" },
  { tz: "Europe/Madrid", name: "Madri" },
  { tz: "Europe/Paris", name: "Paris" },
  { tz: "Europe/Berlin", name: "Berlim" },
  { tz: "Europe/Rome", name: "Roma" },
  { tz: "Europe/Athens", name: "Atenas" },
  { tz: "Europe/Istanbul", name: "Istambul" },
  { tz: "Europe/Moscow", name: "Moscou" },
  { tz: "Africa/Cairo", name: "Cairo" },
  { tz: "Africa/Lagos", name: "Lagos" },
  { tz: "Africa/Johannesburg", name: "Joanesburgo" },
  { tz: "Asia/Dubai", name: "Dubai" },
  { tz: "Asia/Kolkata", name: "Nova Délhi" },
  { tz: "Asia/Bangkok", name: "Bangcoc" },
  { tz: "Asia/Singapore", name: "Singapura" },
  { tz: "Asia/Shanghai", name: "Xangai" },
  { tz: "Asia/Hong_Kong", name: "Hong Kong" },
  { tz: "Asia/Seoul", name: "Seul" },
  { tz: "Asia/Tokyo", name: "Tóquio" },
  { tz: "Australia/Sydney", name: "Sydney" },
  { tz: "Pacific/Auckland", name: "Auckland" },
  { tz: "Pacific/Honolulu", name: "Honolulu" },
];

/** Cores do Post-it. */
export const NOTE_TONES = [
  { id: "amarelo", label: "Amarelo" },
  { id: "rosa", label: "Rosa" },
  { id: "verde", label: "Verde" },
  { id: "azul", label: "Azul" },
] as const;

/** Cor de um Post-it. */
export type NoteTone = (typeof NOTE_TONES)[number]["id"];

/** Cidades escolhidas no Relógio mundial, em ordem. */
export interface WorldConfig {
  zones: string[];
}

/** Nome e data da Contagem regressiva. */
export interface CountdownConfig {
  label: string;
  /** Data alvo `AAAA-MM-DD`, ou vazio enquanto não escolhida. */
  date: string;
}

/** Texto e cor do Post-it. */
export interface NoteConfig {
  text: string;
  tone: NoteTone;
}

/** O que o widget Atalho abre: um atalho do Painel, um programa deste PC ou um site. No clique, o Core só recebe o `id`. */
export interface ShortcutConfig {
  /** Identificador do atalho no Painel, `app-…` para um programa, `web-…` para um site, ou vazio enquanto não escolhido. */
  id: string;
  /** Nome do atalho no momento da escolha (para mostrar mesmo sem consultar o Painel). */
  label: string;
  /** Cor `#RRGGBB` do atalho. */
  color: string;
  /** Código do programa no Windows ou endereço do site. Atalhos do Painel não têm. */
  open?: string;
}

/** Durações, em segundos, que a Trava do teclado oferece; o Core aceita só estas. */
export const KEYBOARD_LOCK_SECONDS: readonly number[] = [15, 30, 60, 120, 300];

/** Configuração da Trava do teclado. */
export interface KeyboardLockConfig {
  seconds: number;
}

/** Arquivos que a Prateleira guarda. */
export const MAX_SHELF = 5;
/** Tamanho máximo do nome mostrado de um arquivo da Prateleira. */
export const MAX_SHELF_NAME = 20;
/** Tamanho máximo do caminho de um arquivo da Prateleira; o Core aplica o mesmo número. */
export const MAX_SHELF_PATH = 120;
/** Extensões que a Prateleira não aceita (programas, scripts e atalhos executáveis); o Core aplica a lista oficial. */
const BLOCKED_FILE_EXTENSIONS: ReadonlySet<string> = new Set([
  "exe", "bat", "cmd", "com", "msi", "msp", "scr", "pif", "ps1", "psm1", "vbs", "vbe", "js", "jse", "wsf", "wsh", "hta", "cpl", "lnk", "reg",
  "jar", "url", "msc", "py", "pyw", "application", "appx", "msix", "appinstaller",
]);

/** Lista de arquivos do widget Prateleira (mesma forma das Pastas favoritas). */
export interface ShelfConfig {
  items: FolderItem[];
}

/** Emojis que o widget Emoji mostra. */
export const MAX_EMOJIS = 8;
/** Emojis do widget Emoji quando o cartão ainda não foi configurado. */
const DEFAULT_EMOJIS: readonly string[] = ["😀", "👍", "❤️", "🎉", "🙏", "😂"];

/** Lista de emojis do widget Emoji. */
export interface EmojiConfig {
  items: string[];
}

/** Atalhos que a Coleção de apps mostra. */
export const MAX_APPS = 4;

/** Lista de atalhos do widget Coleção de apps. */
export interface AppsConfig {
  items: ShortcutConfig[];
}

/** Pastas que o widget Pastas favoritas oferece. */
export const MAX_FOLDERS = 5;
/** Tamanho máximo do nome de uma pasta favorita. */
export const MAX_FOLDER_NAME = 16;
/** Tamanho máximo do caminho de uma pasta favorita; o Core aplica o mesmo número. */
export const MAX_FOLDER_PATH = 100;

/** Uma pasta favorita: nome curto e caminho completo. */
export interface FolderItem {
  name: string;
  path: string;
}

/** Lista de pastas do widget Pastas favoritas. */
export interface FoldersConfig {
  items: FolderItem[];
}

/** Cor usada quando o atalho não traz uma válida. */
const SHORTCUT_COLOR = "#a9c4df";

/** Widgets que têm configuração. */
const CONFIGURABLE = new Set(["world", "count", "note", "shortcut", "favs", "apps", "conv", "emoji", "shelf", "kbd"]);

/**
 * Diz se um widget do catálogo tem configuração.
 * @param id Id do catálogo.
 */
export function isConfigurable(id: string): boolean {
  return CONFIGURABLE.has(id);
}

/**
 * Nome da cidade de um fuso do Relógio mundial.
 * @param tz Identificador IANA.
 * @returns Nome em português, ou o próprio fuso se não estiver na lista.
 */
export function zoneName(tz: string): string {
  return WORLD_ZONES.find((zone) => zone.tz === tz)?.name ?? tz;
}

/**
 * Lê um JSON de configuração sem lançar erro.
 * @param raw Texto salvo no cartão, ou `undefined`.
 * @returns Objeto simples, ou `{}` se o texto não for um objeto JSON.
 */
function readObject(raw: unknown): Record<string, unknown> {
  if (typeof raw !== "string" || raw.length > MAX_CONFIG_LENGTH) return {};
  try {
    const value: unknown = JSON.parse(raw);
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/**
 * Confere se um texto é uma data `AAAA-MM-DD` que existe no calendário.
 * @param value Texto a conferir.
 */
function isValidDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

/**
 * Lê a configuração do Relógio mundial; sem cidades válidas, usa um conjunto padrão.
 * @param raw JSON salvo no cartão.
 */
export function parseWorldConfig(raw: unknown): WorldConfig {
  const value = readObject(raw);
  const zones: string[] = [];
  // Só entram fusos da lista oferecida, sem repetir, até o limite.
  for (const item of Array.isArray(value.zones) ? value.zones : []) {
    if (zones.length >= MAX_WORLD_ZONES) break;
    if (typeof item === "string" && WORLD_ZONES.some((zone) => zone.tz === item) && !zones.includes(item)) zones.push(item);
  }
  return { zones: zones.length > 0 ? zones : ["America/Sao_Paulo", "America/New_York", "Europe/Lisbon", "Asia/Tokyo"] };
}

/**
 * Lê a configuração da Contagem regressiva.
 * @param raw JSON salvo no cartão.
 */
export function parseCountdownConfig(raw: unknown): CountdownConfig {
  const value = readObject(raw);
  const label = typeof value.label === "string" ? value.label.replace(/\s+/g, " ").trim().slice(0, MAX_COUNT_LABEL) : "";
  return { label, date: isValidDate(value.date) ? value.date : "" };
}

/**
 * Lê a configuração do Post-it.
 * @param raw JSON salvo no cartão.
 */
export function parseNoteConfig(raw: unknown): NoteConfig {
  const value = readObject(raw);
  const text = normalizeNoteText(value.text, MAX_NOTE_LENGTH);
  const tone = NOTE_TONES.find((entry) => entry.id === value.tone)?.id ?? "amarelo";
  return { text, tone };
}

/**
 * Lê a configuração do widget Atalho.
 * @param raw JSON salvo no cartão ou no item da barra.
 */
export function parseShortcutConfig(raw: unknown): ShortcutConfig {
  const value = readObject(raw);
  const id = typeof value.id === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(value.id) ? value.id : "";
  const label = typeof value.label === "string" ? value.label.replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, 24) : "";
  const color = typeof value.color === "string" && /^#[0-9a-fA-F]{6}$/.test(value.color) ? value.color : SHORTCUT_COLOR;
  const empty = { id: "", label: "", color: SHORTCUT_COLOR };
  if (!id) return empty;
  if (!/^(app|web)-/.test(id)) return { id, label, color };
  // Programa ou site: sem o destino, não há o que abrir. O Core confere de novo antes de abrir.
  const open = typeof value.open === "string" && !/[\u0000-\u001F\u007F"]/.test(value.open) ? value.open : "";
  const valid = id.startsWith("app-") ? open !== "" && open.length <= 300 && !open.includes("://") : siteUrl(open) === open;
  return valid ? { id, label, color, open } : empty;
}

/** Cores dos programas e sites, que não trazem uma. */
const LINK_COLORS = ["#4f8fee", "#e2885c", "#5fb489", "#a786df", "#d9668b", "#d8a848", "#4fb0c6"] as const;

/** Número estável para um texto (FNV-1a de 32 bits), usado no código do site e na cor. @param text Texto. */
function hashOf(text: string): number {
  let hash = 0x811c9dc5;
  for (const char of text) hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), 0x01000193) >>> 0;
  return hash;
}

/**
 * Endereço `https` pronto para guardar, ou vazio se o texto não serve.
 * @param text O que a pessoa digitou; sem o começo, vale `https`.
 */
export function siteUrl(text: string): string {
  const raw = text.trim();
  if (!raw || /\s/.test(raw)) return "";
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`);
    return url.protocol === "https:" && !url.username && !url.port && url.hostname.includes(".") && url.href.length <= 260 && !url.href.includes("#") ? url.href : "";
  } catch {
    return "";
  }
}

/**
 * Lê a configuração da Trava do teclado; qualquer duração fora da lista vira 30 segundos.
 * @param raw JSON salvo no cartão ou no item da barra.
 */
export function parseKeyboardLockConfig(raw: unknown): KeyboardLockConfig {
  const seconds = readObject(raw).seconds;
  return { seconds: typeof seconds === "number" && KEYBOARD_LOCK_SECONDS.includes(seconds) ? seconds : 30 };
}

/**
 * Lê a configuração da Prateleira: até 5 arquivos de uma unidade local, sem `..`, com extensão e fora da lista de
 * programas e scripts. Aspas ao redor do caminho (como o Explorer copia) são retiradas.
 * @param raw JSON salvo no cartão ou no item da barra.
 */
export function parseShelfConfig(raw: unknown): ShelfConfig {
  const value = readObject(raw);
  const items: FolderItem[] = [];
  // Percorre cada arquivo salvo uma vez, parando ao atingir o limite.
  for (const item of Array.isArray(value.items) ? value.items : []) {
    if (items.length >= MAX_SHELF) break;
    if (!item || typeof item !== "object") continue;
    const entry = item as Record<string, unknown>;
    const path = typeof entry.path === "string" ? entry.path.trim().replace(/^"(.*)"$/, "$1").trim().slice(0, MAX_SHELF_PATH) : "";
    const file = path.split(/[\\/]/).pop() ?? "";
    const extension = file.includes(".") ? (file.split(".").pop() ?? "").toLowerCase() : "";
    const valid = /^[A-Za-z]:[\\/]/.test(path) && !/[\u0000-\u001F\u007F]/.test(path) && !path.split(/[\\/]/).includes("..")
      && extension !== "" && !BLOCKED_FILE_EXTENSIONS.has(extension);
    if (!valid) continue;
    const name = (typeof entry.name === "string" ? entry.name : "").replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, MAX_SHELF_NAME) || file.slice(0, MAX_SHELF_NAME);
    items.push({ name, path });
  }
  return { items };
}

/**
 * Acrescenta ou tira caminhos da configuração da Prateleira ou das Pastas favoritas.
 * @param id `shelf` ou `favs`.
 * @param raw Configuração atual do widget.
 * @param add Caminhos escolhidos na janela do Windows ou soltos no cartão, já conferidos pelo Core.
 * @param remove Posição a tirar, quando houver.
 * @returns Configuração nova e quantos caminhos entraram; `undefined` se nada mudou.
 */
export function editPaths(id: string, raw: string | undefined, add: readonly string[], remove: number | null): { config: string; added: number } | undefined {
  if (id !== "shelf" && id !== "favs") return undefined;
  const parse = id === "shelf" ? parseShelfConfig : parseFoldersConfig;
  const limit = id === "shelf" ? MAX_SHELF_PATH : MAX_FOLDER_PATH;
  let items = parse(raw).items;
  const before = items.length;
  if (remove !== null) items = items.filter((_, index) => index !== remove);
  let config = JSON.stringify({ items });
  let added = 0;
  // Entra um caminho por vez: se o próximo não couber no limite, os anteriores ficam.
  for (const path of add) {
    if (path.length > limit || items.some((item) => item.path === path)) continue;
    const next = parse(JSON.stringify({ items: [...items, { name: "", path }] })).items;
    const text = JSON.stringify({ items: next });
    if (next.length <= items.length || text.length > MAX_CONFIG_LENGTH) continue;
    items = next;
    config = text;
    added += 1;
  }
  return added > 0 || items.length !== before ? { config, added } : undefined;
}

/** Texto e limites do formulário de lista de caminhos (Pastas favoritas e Prateleira). */
interface PathRowsOptions {
  slots: number;
  nameMax: number;
  pathMax: number;
  slotLabel: string;
  placeholder: string;
  hint: string;
}

/**
 * Monta o formulário de lista de caminhos: uma linha por vaga, com nome curto e caminho completo; vagas sem caminho ficam de fora.
 * @param root Contêiner que recebe os campos.
 * @param current Itens atuais do cartão.
 * @param options Limites e textos do formulário.
 * @param emit Entrega a configuração montada (já com `items`).
 */
function fillPathRows(root: HTMLElement, current: FolderItem[], options: PathRowsOptions, emit: (candidate: unknown) => void): void {
  const rows: Array<{ name: HTMLInputElement; path: HTMLInputElement }> = [];
  const send = (): void => emit({
    items: rows.map((row) => ({ name: row.name.value, path: row.path.value })).filter((row) => row.path.trim() !== ""),
  });
  // Uma linha por vaga, com os valores já salvos.
  for (let slot = 0; slot < options.slots; slot += 1) {
    const name = document.createElement("input");
    name.type = "text";
    name.maxLength = options.nameMax;
    name.placeholder = "Nome";
    name.value = current[slot]?.name ?? "";
    const path = document.createElement("input");
    path.type = "text";
    path.maxLength = options.pathMax + 2;
    path.placeholder = options.placeholder;
    path.value = current[slot]?.path ?? "";
    name.addEventListener("change", send);
    path.addEventListener("change", send);
    rows.push({ name, path });
    const pair = document.createElement("div");
    pair.className = "area-config-pair";
    pair.append(name, path);
    root.append(labelled(`${options.slotLabel} ${slot + 1}`, pair));
  }
  const hint = document.createElement("small");
  hint.textContent = options.hint;
  root.append(hint);
}

/**
 * Diz se `text` é um único emoji: até 8 caracteres formados só por pictogramas, ligações, seletores, aro de tecla,
 * bandeiras ou base de tecla, com ao menos um pictograma. O Core aplica a mesma regra antes de copiar.
 * @param text Candidato a emoji.
 */
export function isEmoji(text: string): boolean {
  if (Array.from(text).length > 8) return false;
  const parts = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|[0-9#*\u200D\uFE0F\u20E3\u{E0020}-\u{E007F}])+$/u;
  return parts.test(text) && /[\p{Extended_Pictographic}\p{Regional_Indicator}\u20E3]/u.test(text);
}

/**
 * Lê a configuração do widget Emoji: até 8 emojis válidos; sem a lista, usa os emojis padrão.
 * @param raw JSON salvo no cartão ou no item da barra.
 */
export function parseEmojiConfig(raw: unknown): EmojiConfig {
  const value = readObject(raw);
  if (!Array.isArray(value.items)) return { items: [...DEFAULT_EMOJIS] };
  const items: string[] = [];
  // Mantém só textos que são mesmo um emoji, sem repetir e respeitando o limite.
  for (const entry of value.items) {
    if (items.length >= MAX_EMOJIS) break;
    if (typeof entry === "string" && isEmoji(entry) && !items.includes(entry)) items.push(entry);
  }
  return { items };
}

/**
 * Separa um texto digitado ou colado em emojis, um por grafema.
 * @param text Texto do campo do formulário.
 */
function splitEmojis(text: string): string[] {
  const pieces = typeof Intl.Segmenter === "function"
    ? Array.from(new Intl.Segmenter("pt-BR", { granularity: "grapheme" }).segment(text), (part) => part.segment)
    : Array.from(text);
  return pieces.filter(isEmoji);
}

/**
 * Lê a configuração da Coleção de apps: até 4 atalhos do Painel, sem repetir o mesmo `id`.
 * @param raw JSON salvo no cartão.
 */
export function parseAppsConfig(raw: unknown): AppsConfig {
  const value = readObject(raw);
  const items: ShortcutConfig[] = [];
  // Cada item passa pela mesma leitura do widget Atalho; itens sem id válido ou repetidos ficam de fora.
  for (const entry of Array.isArray(value.items) ? value.items : []) {
    if (items.length >= MAX_APPS) break;
    const parsed = parseShortcutConfig(JSON.stringify(entry));
    if (parsed.id && !items.some((item) => item.id === parsed.id)) items.push(parsed);
  }
  return { items };
}

/**
 * Lê a configuração do widget Pastas favoritas: descarta caminhos que não sejam de uma unidade local
 * (`C:\...`), com `..` ou caracteres de controle, e limita a quantidade e o tamanho dos textos.
 * @param raw JSON salvo no cartão ou no item da barra.
 */
export function parseFoldersConfig(raw: unknown): FoldersConfig {
  const value = readObject(raw);
  const items: FolderItem[] = [];
  // Percorre cada pasta salva uma vez, parando ao atingir o limite.
  for (const item of Array.isArray(value.items) ? value.items : []) {
    if (items.length >= MAX_FOLDERS) break;
    if (!item || typeof item !== "object") continue;
    const entry = item as Record<string, unknown>;
    const path = typeof entry.path === "string" ? entry.path.trim().slice(0, MAX_FOLDER_PATH) : "";
    const valid = /^[A-Za-z]:[\\/]/.test(path) && !/[\u0000-\u001F\u007F]/.test(path) && !path.split(/[\\/]/).includes("..");
    if (!valid) continue;
    const fallback = path.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? path;
    const name = (typeof entry.name === "string" ? entry.name : "").replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, MAX_FOLDER_NAME) || fallback.slice(0, MAX_FOLDER_NAME);
    items.push({ name, path });
  }
  return { items };
}

/** Atalho do Painel que pode virar widget: só programa ou link, sem alternância. */
export interface ShortcutChoice {
  id: string;
  label: string;
  color: string;
  /** Código do programa ou endereço do site; ausente nos atalhos do Painel. */
  open?: string;
}

/** Programas deste PC. A lista demora um pouco no Windows, então vale enquanto a janela existir. */
let installedApps: Promise<ShortcutChoice[]> | undefined;

/** Programas do menu Iniciar que um widget pode abrir. Se o Windows não responder, a lista vem vazia e a próxima tela tenta de novo. */
export function loadInstalledApps(): Promise<ShortcutChoice[]> {
  installedApps ??= import("@tauri-apps/api/core")
    .then(({ invoke }) => invoke<Array<{ id: string; label: string; open: string }>>("widget_app_choices"))
    .then((list) => list.map((item) => parseShortcutConfig(JSON.stringify({ ...item, color: LINK_COLORS[hashOf(item.id) % LINK_COLORS.length] }))).filter((item) => item.id !== ""))
    .catch(() => {
      installedApps = undefined;
      return [];
    });
  return installedApps;
}

/** Atalhos entregues ao painel de opções, que não pode ler a configuração do Painel. */
let providedChoices: ShortcutChoice[] | undefined;

/** Informa os atalhos que os formulários desta janela devem oferecer. @param choices Atalhos do Painel. */
export function provideShortcutChoices(choices: ShortcutChoice[]): void {
  providedChoices = choices;
}

/**
 * Lê no Core os atalhos do Painel que um widget pode executar.
 * Só a janela principal consegue chamar este comando; o painel de opções recebe a lista do Core e a informa por `provideShortcutChoices`.
 * @returns Atalhos de programa ou link, sem alternância, na ordem do Painel.
 */
export async function loadShortcutChoices(): Promise<ShortcutChoice[]> {
  if (providedChoices) return providedChoices;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    const snapshot = await invoke<unknown>("get_gadgets_hub_state");
    const config = snapshot && typeof snapshot === "object" ? (snapshot as { config?: { shortcuts?: unknown } }).config : undefined;
    const list = Array.isArray(config?.shortcuts) ? config.shortcuts : [];
    const choices: ShortcutChoice[] = [];
    // Mantém só os atalhos que o Core aceitaria executar (programa ou link, sem alternância).
    for (const item of list) {
      if (!item || typeof item !== "object") continue;
      const entry = item as Record<string, unknown>;
      if ((entry.action !== "program" && entry.action !== "url") || entry.toggle === true) continue;
      const parsed = parseShortcutConfig(JSON.stringify({ id: entry.id, label: entry.label, color: entry.color }));
      if (parsed.id) choices.push({ id: parsed.id, label: parsed.label || parsed.id, color: parsed.color });
    }
    return choices;
  } catch {
    return [];
  }
}

/**
 * Normaliza a configuração de um cartão para gravar: valida, corta e devolve JSON compacto.
 * @param id Id do catálogo.
 * @param raw Configuração recebida (texto JSON); qualquer outra coisa é descartada.
 * @returns JSON pronto, ou `undefined` para widgets sem configuração, texto ausente ou grande demais.
 */
export function sanitizeConfig(id: string, raw: unknown): string | undefined {
  if (!isConfigurable(id) || typeof raw !== "string") return undefined;
  const normalized = id === "world" ? parseWorldConfig(raw)
    : id === "count" ? parseCountdownConfig(raw)
    : id === "shortcut" ? parseShortcutConfig(raw)
    : id === "favs" ? parseFoldersConfig(raw)
    : id === "apps" ? parseAppsConfig(raw)
    : id === "conv" ? parseConverterConfig(readObject(raw))
    : id === "emoji" ? parseEmojiConfig(raw)
    : id === "shelf" ? parseShelfConfig(raw)
    : id === "kbd" ? parseKeyboardLockConfig(raw)
    : parseNoteConfig(raw);
  const text = JSON.stringify(normalized);
  return text.length <= MAX_CONFIG_LENGTH ? text : undefined;
}

/**
 * Configuração inicial de um widget recém-adicionado.
 * @param id Id do catálogo.
 * @returns JSON inicial, ou `undefined` se o widget não tem configuração.
 */
export function defaultConfig(id: string): string | undefined {
  return sanitizeConfig(id, "{}");
}

/**
 * Cria um controle de formulário com rótulo visível.
 * @param label Texto do rótulo.
 * @param control Campo já montado.
 */
function labelled(label: string, control: HTMLElement): HTMLLabelElement {
  const wrapper = document.createElement("label");
  wrapper.className = "area-config-field";
  const text = document.createElement("span");
  text.textContent = label;
  wrapper.append(text, control);
  return wrapper;
}

/**
 * Campos que escolhem o que um widget abre: um programa deste PC, um atalho do Painel ou um site digitado ali.
 * @param root Contêiner dos campos.
 * @param saved Itens guardados.
 * @param slots Quantos itens o widget aceita.
 * @param change Recebe os itens escolhidos, na ordem.
 */
function fillLinkEditor(root: HTMLElement, saved: readonly ShortcutConfig[], slots: number, change: (items: ShortcutConfig[]) => void): void {
  const known = new Map<string, ShortcutConfig>(saved.filter((item) => item.id).map((item) => [item.id, item]));
  const selects: HTMLSelectElement[] = [];
  const send = (): void => change(selects.map((select) => known.get(select.value)).filter((item): item is ShortcutConfig => item !== undefined));
  /** Refaz as opções de uma vaga e mantém a escolha. @param select Vaga. @param groups Grupos com nome e itens. @param value Item escolhido. */
  const fill = (select: HTMLSelectElement, groups: ReadonlyArray<readonly [string, readonly ShortcutChoice[]]>, value: string): void => {
    select.replaceChildren(new Option(slots > 1 ? "Vazio" : "Escolha o que abrir", ""));
    for (const [name, items] of groups) {
      if (!items.length) continue;
      const group = document.createElement("optgroup");
      group.label = name;
      group.append(...items.map((item) => new Option(item.label || item.id, item.id)));
      select.append(group);
    }
    // Um site, ou um item que saiu do Painel ou do PC, continua na lista enquanto estiver escolhido.
    const current = known.get(value);
    if (current && !Array.from(select.options).some((option) => option.value === value)) select.append(new Option(current.label || current.id, value));
    select.value = value;
  };
  for (let slot = 0; slot < slots; slot += 1) {
    const select = document.createElement("select");
    fill(select, [], saved[slot]?.id ?? "");
    select.addEventListener("change", send);
    selects.push(select);
    root.append(labelled(slots > 1 ? `App ${slot + 1}` : "O que abrir", select));
  }
  const status = document.createElement("small");
  status.setAttribute("role", "status");
  status.textContent = "Lendo os programas deste PC…";
  const site = document.createElement("form");
  site.className = "area-config-site";
  const address = document.createElement("input");
  address.type = "text";
  address.maxLength = 260;
  address.placeholder = "Ou um site, como github.com";
  address.setAttribute("aria-label", "Endereço de um site");
  const add = document.createElement("button");
  add.type = "submit";
  add.className = "gh-btn";
  add.textContent = "Usar site";
  site.append(address, add);
  site.addEventListener("submit", (event) => {
    event.preventDefault();
    const open = siteUrl(address.value);
    if (!open) {
      status.textContent = "Digite um endereço seguro, como https://github.com.";
      return;
    }
    const free = slots > 1 ? selects.find((select) => !select.value) : selects[0];
    if (!free) {
      status.textContent = "Os espaços estão ocupados. Escolha Vazio em um deles.";
      return;
    }
    const id = `web-${hashOf(open).toString(36)}`;
    const item: ShortcutConfig = { id, label: new URL(open).hostname.replace(/^www\./, "").slice(0, 24), color: LINK_COLORS[hashOf(open) % LINK_COLORS.length] ?? SHORTCUT_COLOR, open };
    known.set(id, item);
    if (!Array.from(free.options).some((option) => option.value === id)) free.append(new Option(item.label, id));
    free.value = id;
    address.value = "";
    status.textContent = "";
    send();
  });
  root.append(site, status);
  void Promise.all([loadShortcutChoices(), loadInstalledApps()]).then(([shortcuts, apps]) => {
    for (const item of [...shortcuts, ...apps]) known.set(item.id, item);
    // Quem já abriu uma das listas não perde a escolha que fez enquanto elas carregavam.
    for (const select of selects) fill(select, [["Atalhos do Painel", shortcuts], ["Programas deste PC", apps]], select.value);
    if (status.textContent?.startsWith("Lendo")) status.textContent = apps.length ? "" : "O Windows não informou os programas. Os atalhos do Painel e os sites funcionam.";
  });
}

/**
 * Monta o formulário de configuração de um widget dentro do painel do editor.
 * @param root Contêiner que recebe os campos.
 * @param id Id do catálogo.
 * @param raw JSON atual do cartão.
 * @param onChange Chamado com o JSON novo (já normalizado) depois de cada alteração confirmada.
 */
export function fillConfigEditor(root: HTMLElement, id: string, raw: string | undefined, onChange: (config: string) => void): void {
  /** Normaliza e entrega a configuração montada pelo formulário. */
  const emit = (candidate: unknown): void => {
    const config = sanitizeConfig(id, JSON.stringify(candidate));
    if (config) onChange(config);
  };
  if (id === "world") {
    const current = parseWorldConfig(raw).zones;
    const selects: HTMLSelectElement[] = [];
    // Um seletor por vaga; a primeira cidade é obrigatória e as outras podem ficar vazias.
    for (let slot = 0; slot < MAX_WORLD_ZONES; slot += 1) {
      const select = document.createElement("select");
      if (slot > 0) select.append(new Option("Nenhuma", ""));
      for (const zone of WORLD_ZONES) select.append(new Option(zone.name, zone.tz));
      select.value = current[slot] ?? "";
      select.addEventListener("change", () => {
        syncTaken();
        emit({ zones: selects.map((item) => item.value).filter((value) => value !== "") });
      });
      selects.push(select);
      root.append(labelled(`Cidade ${slot + 1}`, select));
    }
    /** Desabilita, em cada vaga, as cidades já escolhidas nas outras, para não haver repetição silenciosa. */
    function syncTaken(): void {
      const chosen = selects.map((item) => item.value);
      // Percorre cada vaga e marca como indisponível a cidade que outra vaga já usa.
      selects.forEach((item, index) => {
        for (const option of Array.from(item.options)) {
          option.disabled = option.value !== "" && chosen.some((value, other) => other !== index && value === option.value);
        }
      });
    }
    syncTaken();
    return;
  }
  if (id === "count") {
    const current = parseCountdownConfig(raw);
    const label = document.createElement("input");
    label.type = "text";
    label.maxLength = MAX_COUNT_LABEL;
    label.value = current.label;
    label.placeholder = "Ex.: Férias";
    const date = document.createElement("input");
    date.type = "date";
    date.value = current.date;
    const send = (): void => emit({ label: label.value, date: date.value });
    label.addEventListener("change", send);
    date.addEventListener("change", send);
    root.append(labelled("Nome", label), labelled("Data", date));
    return;
  }
  if (id === "favs") {
    fillPathRows(root, parseFoldersConfig(raw).items, {
      slots: MAX_FOLDERS, nameMax: MAX_FOLDER_NAME, pathMax: MAX_FOLDER_PATH, slotLabel: "Pasta", placeholder: "Caminho completo, ex.: C:\\Projetos",
      hint: "Só pastas de uma unidade do computador (C:\\, D:\\...). Caminhos fora desse formato são ignorados.",
    }, emit);
    return;
  }
  if (id === "kbd") {
    const select = document.createElement("select");
    for (const seconds of KEYBOARD_LOCK_SECONDS) select.append(new Option(seconds >= 60 ? `${seconds / 60} min` : `${seconds} s`, String(seconds)));
    select.value = String(parseKeyboardLockConfig(raw).seconds);
    select.addEventListener("change", () => emit({ seconds: Number(select.value) }));
    const hint = document.createElement("small");
    hint.textContent = "O teclado destrava sozinho ao fim do tempo (no máximo 5 min); clicar no widget também destrava. Nada do que você digitar é guardado.";
    root.append(labelled("Duração da trava", select), hint);
    return;
  }
  if (id === "shelf") {
    fillPathRows(root, parseShelfConfig(raw).items, {
      slots: MAX_SHELF, nameMax: MAX_SHELF_NAME, pathMax: MAX_SHELF_PATH, slotLabel: "Arquivo", placeholder: "Caminho completo, ex.: C:\\Docs\\contrato.pdf",
      hint: "Dica: no Explorer, Shift + botão direito no arquivo > Copiar como caminho. Programas e scripts não são aceitos.",
    }, emit);
    return;
  }
  if (id === "emoji") {
    const input = document.createElement("input");
    input.type = "text";
    input.placeholder = "Cole ou digite os emojis (Win + .)";
    input.value = parseEmojiConfig(raw).items.join(" ");
    input.addEventListener("change", () => {
      const items = splitEmojis(input.value);
      emit({ items });
      input.value = parseEmojiConfig(JSON.stringify({ items })).items.join(" ");
    });
    const hint = document.createElement("small");
    hint.textContent = `Até ${MAX_EMOJIS} emojis. No widget, clicar copia o emoji para você colar onde quiser.`;
    root.append(labelled("Emojis", input), hint);
    return;
  }
  if (id === "conv") {
    const current = parseConverterConfig(readObject(raw));
    const category = document.createElement("select");
    for (const key of Object.keys(CONVERTER_CATEGORIES) as ConverterCategory[]) category.append(new Option(CONVERTER_CATEGORIES[key].label, key));
    category.value = current.category;
    const from = document.createElement("select");
    const to = document.createElement("select");
    const value = document.createElement("select");
    for (const preset of CONVERTER_VALUES) value.append(new Option(String(preset), String(preset)));
    value.value = String(current.value);
    /** Refaz as listas de unidades da categoria escolhida, mantendo a seleção quando ela ainda existe. */
    const fillUnits = (selectedFrom: string, selectedTo: string): void => {
      const units = CONVERTER_CATEGORIES[category.value as ConverterCategory].units;
      for (const select of [from, to]) select.replaceChildren(...units.map((unit) => new Option(unit.label, unit.id)));
      from.value = units.some((unit) => unit.id === selectedFrom) ? selectedFrom : units[0].id;
      to.value = units.some((unit) => unit.id === selectedTo) ? selectedTo : units[1].id;
    };
    fillUnits(current.from, current.to);
    const send = (): void => emit({ category: category.value, from: from.value, to: to.value, value: Number(value.value) });
    category.addEventListener("change", () => {
      // Ao trocar de categoria as unidades antigas não valem mais: volta ao primeiro par.
      fillUnits("", "");
      send();
    });
    for (const select of [from, to, value]) select.addEventListener("change", send);
    const hint = document.createElement("small");
    hint.textContent = "No widget, o clique muda o valor e o botão direito troca os lados.";
    root.append(labelled("Medida", category), labelled("De", from), labelled("Para", to), labelled("Valor inicial", value), hint);
    return;
  }
  if (id === "apps" || id === "shortcut") {
    fillLinkEditor(root, id === "apps" ? parseAppsConfig(raw).items : [parseShortcutConfig(raw)], id === "apps" ? MAX_APPS : 1,
      (items) => emit(id === "apps" ? { items } : items[0] ?? {}));
    return;
  }
  if (id === "note") {
    const current = parseNoteConfig(raw);
    const text = document.createElement("textarea");
    text.maxLength = MAX_NOTE_LENGTH;
    text.rows = 3;
    text.value = current.text;
    text.placeholder = "Escreva a nota";
    const tone = document.createElement("select");
    for (const entry of NOTE_TONES) tone.append(new Option(entry.label, entry.id));
    tone.value = current.tone;
    const send = (): void => emit({ text: text.value, tone: tone.value });
    text.addEventListener("change", send);
    tone.addEventListener("change", send);
    root.append(labelled("Texto", text), labelled("Cor", tone));
  }
}
