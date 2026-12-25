import { widgetById, type BarSize, type WidgetDefinition } from "./catalog";
import { defaultConfig, sanitizeConfig } from "./widget-config";

/** Um widget da barra de tarefas na lista do usuário: a posição na lista é a ordem na barra. */
export interface TaskbarWidgetEntry {
  /** Identificador do catálogo (`WIDGET_CATALOG`). */
  id: string;
  /** Largura escolhida; precisa estar entre as larguras que o widget aceita. */
  size: BarSize;
  /** Desligado mantém o widget na lista, mas fora da barra. */
  enabled: boolean;
  /** Configuração do widget (JSON curto); só existe nos widgets configuráveis (cidades, data, texto). */
  config?: string;
  /**
   * `"left"` fixa o widget à esquerda dos ícones do Windows (a faixa cresce para a esquerda);
   * ausente vale direita, e o que não couber à direita continua à esquerda antes de virar "+N".
   */
  side?: "left";
}

/** Limite de widgets na lista da barra; o Core aplica o mesmo número. */
export const MAX_TASKBAR_WIDGETS = 24;

/** Largura mínima, em pixels CSS, que cada tamanho ocupa na barra (comfortável); o conteúdo pode crescer até o dobro do 4×. */
export const BAR_SIZE_WIDTH: Record<BarSize, number> = { 1: 48, 2: 120, 3: 172, 4: 260 };

/**
 * Widgets que já têm desenho e dados próprios na barra.
 * Os demais aparecem na Galeria como "em breve" e não podem ser adicionados à barra ainda.
 */
export const BAR_READY_IDS: ReadonlySet<string> = new Set([
  "media", "date", "wnow", "sys", "net", "clock", "analog", "pomo", "timer", "stopw", "prog", "water",
  "claude", "prs", "waiting", "disks", "bat", "world", "count", "note", "shortcut", "favs", "recent", "conv", "emoji", "shots", "shelf", "kbd", "picker", "clip", "nexttask", "counter", "next", "dateev",
]);

/** Preferências antigas (Painel › Widgets da barra) que migram para a lista nova. */
export interface LegacyBarWidgets {
  music: boolean;
  focus: boolean;
  clock: boolean;
}

/** Lista que um usuário novo recebe: a mesma do preview aprovado. */
export const DEFAULT_TASKBAR_WIDGETS: readonly TaskbarWidgetEntry[] = [
  { id: "media", size: 4, enabled: true },
  { id: "date", size: 1, enabled: true },
  { id: "wnow", size: 2, enabled: true },
  { id: "sys", size: 1, enabled: true },
  { id: "pomo", size: 2, enabled: true },
  { id: "clock", size: 2, enabled: false },
];

/** Cópia independente da lista padrão, para que quem edita a lista não altere a constante. */
export function defaultTaskbarWidgets(): TaskbarWidgetEntry[] {
  return DEFAULT_TASKBAR_WIDGETS.map((entry) => ({ ...entry }));
}

/**
 * Converte as chaves antigas Música/Foco/Relógio na lista nova, preservando o que estava ligado.
 * Música virou "Tocando agora"; Foco virou "Pomodoro"; Relógio continua Relógio.
 * @param legacy Chaves salvas antes da lista existir.
 * @returns Lista só com esses três, na ordem em que o usuário já os via.
 */
export function migrateLegacyBarWidgets(legacy: LegacyBarWidgets): TaskbarWidgetEntry[] {
  return [
    { id: "media", size: 4, enabled: legacy.music },
    { id: "pomo", size: 2, enabled: legacy.focus },
    { id: "clock", size: 2, enabled: legacy.clock },
  ];
}

/** Diz se o número é uma largura válida da barra. */
function isBarSize(value: unknown): value is BarSize {
  return value === 1 || value === 2 || value === 3 || value === 4;
}

/**
 * Larguras aceitas por um widget na barra, ou lista vazia se ele só existe na área de trabalho.
 * @param definition Widget do catálogo.
 */
export function barSizesOf(definition: WidgetDefinition): readonly BarSize[] {
  return definition.barSizes;
}

/**
 * Valida a lista salva: descarta ids desconhecidos, repetidos ou sem versão para a barra,
 * corrige larguras inválidas para a primeira que o widget aceita e limita o tamanho da lista.
 * @param value Conteúdo lido do armazenamento local, que pode estar corrompido ou vir de outra versão.
 * @returns A lista válida, ou `undefined` quando `value` não é uma lista (o chamador então migra ou usa o padrão).
 */
export function parseTaskbarWidgets(value: unknown): TaskbarWidgetEntry[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const seen = new Set<string>();
  const entries: TaskbarWidgetEntry[] = [];
  // Percorre cada item salvo uma vez; termina ao esgotar a lista ou ao atingir o limite de widgets.
  for (const raw of value) {
    if (entries.length >= MAX_TASKBAR_WIDGETS) break;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
    const candidate = raw as Record<string, unknown>;
    const id = typeof candidate.id === "string" ? candidate.id : "";
    const definition = widgetById(id);
    if (!definition || definition.barSizes.length === 0 || seen.has(id)) continue;
    seen.add(id);
    const size = isBarSize(candidate.size) && definition.barSizes.includes(candidate.size)
      ? candidate.size
      : definition.barSizes[0]!;
    const entry: TaskbarWidgetEntry = { id, size, enabled: typeof candidate.enabled === "boolean" ? candidate.enabled : true };
    // A configuração só vale em widgets que a aceitam e é regravada já normalizada.
    const config = sanitizeConfig(id, candidate.config) ?? defaultConfig(id);
    if (config) entry.config = config;
    if (candidate.side === "left") entry.side = "left";
    entries.push(entry);
  }
  return entries;
}

/** Começo do identificador de um widget da barra no painel de opções (`bar:clock`); o Core usa o mesmo texto. */
export const BAR_UID = "bar:";

/** Limite de monitores complementares com lista própria; o Core aplica o mesmo número. */
export const MAX_BAR_MONITORS = 8;

/**
 * Valida as listas das barras dos outros monitores, guardadas pelo nome do monitor no Windows.
 * @param value Conteúdo salvo, ainda não confiável.
 * @returns Uma lista por monitor; as vazias saem, porque um monitor sem entrada já fica sem widgets.
 */
export function parseMonitorWidgets(value: unknown): Record<string, TaskbarWidgetEntry[]> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const lists: Array<[string, TaskbarWidgetEntry[]]> = [];
  for (const [monitor, raw] of Object.entries(value)) {
    if (lists.length >= MAX_BAR_MONITORS) break;
    const entries = monitor.length > 0 && monitor.length <= 96 ? parseTaskbarWidgets(raw) : undefined;
    if (entries && entries.length > 0) lists.push([monitor, entries]);
  }
  return Object.fromEntries(lists);
}

/** Largura, em px, que a prévia da barra (aba Área de Trabalho) dá aos widgets antes de o excedente virar o bloco +N; também é o "cheio" do medidor. */
export const BAR_PREVIEW_ROOM = 600;

/**
 * Soma a largura que os widgets ligados pedem, com o espaço entre eles, para estimar o que cabe na barra.
 * @param entries Lista da barra.
 * @param gap Espaço entre widgets vizinhos, em pixels CSS.
 */
export function enabledBarWidth(entries: readonly TaskbarWidgetEntry[], gap = 5): number {
  const active = entries.filter((entry) => entry.enabled);
  return active.reduce((sum, entry) => sum + BAR_SIZE_WIDTH[entry.size], 0) + Math.max(0, active.length - 1) * gap;
}
