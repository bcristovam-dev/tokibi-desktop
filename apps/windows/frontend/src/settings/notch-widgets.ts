import { GADGETS_WIDGET_CATALOG } from "../state/gadgets-hub-catalog";

/** Widgets do catálogo com apresentação compacta. O bloco de métrica oferece quatro leituras. */
const NOTCH_WIDGET_SOURCES = {
  clock: { type: "clock" },
  analog: { type: "analog" },
  worldclock: { type: "worldclock" },
  calendar: { type: "calendar" },
  progress: { type: "progress" },
  weather: { type: "weather" },
  forecast: { type: "forecast" },
  sun: { type: "sun" },
  media: { type: "media" },
  "stat-cpu": { type: "stat", metric: "Processador (CPU)" },
  "stat-gpu": { type: "stat", metric: "Placa de vídeo (GPU)" },
  "stat-ram": { type: "stat", metric: "Memória RAM" },
  "stat-network": { type: "stat", metric: "Rede" },
} as const;

export type NotchWidgetId = keyof typeof NOTCH_WIDGET_SOURCES;
export const NOTCH_WIDGET_IDS = Object.keys(NOTCH_WIDGET_SOURCES) as NotchWidgetId[];
const CATALOG_BY_TYPE = new Map(GADGETS_WIDGET_CATALOG.map((item) => [item.type, item]));
const NOTCH_WIDGET_DESCRIPTIONS: Record<NotchWidgetId, string> = {
  clock: "Hora local, data e marcador de segundos.",
  analog: "Mostrador com ponteiros no horário local.",
  worldclock: "Horários em cinco cidades ao redor do mundo.",
  calendar: "Mês atual com o dia de hoje destacado.",
  progress: "Acompanhe o dia e o mês em curso.",
  weather: "Temperatura, condição e umidade na cidade escolhida.",
  forecast: "Ilustrações, mínimas e máximas dos próximos quatro dias.",
  sun: "Trajetória do sol, horários solares e fase aproximada da lua.",
  media: "Capa, progresso e reprodução da sessão do Windows.",
  "stat-cpu": "Uso de CPU e gráfico das leituras recebidas.",
  "stat-gpu": "Uso de GPU e gráfico das leituras recebidas.",
  "stat-ram": "Memória em uso e gráfico das leituras recebidas.",
  "stat-network": "Recebimento, envio e gráfico das leituras de rede.",
};

/** Valida um identificador da configuração local ou recebido do Core.
 * @param raw Identificador a comparar com a lista de widgets compactos.
 */
export function isNotchWidget(raw: unknown): raw is NotchWidgetId {
  return typeof raw === "string" && Object.hasOwn(NOTCH_WIDGET_SOURCES, raw);
}

/** Restaura a ordem salva e descarta duplicatas e valores fora do catálogo disponível.
 * @param raw Lista salva para somente uma superfície.
 */
export function parseNotchWidgets(raw: unknown): NotchWidgetId[] {
  return Array.isArray(raw) ? [...new Set(raw.slice(0, NOTCH_WIDGET_IDS.length).filter(isNotchWidget))] : [];
}

/** Resolve o nome na fonte usada pelo Painel. A variante de métrica indica a leitura selecionada.
 * @param id Identificador validado de um widget do Notch.
 */
export function notchWidgetLabel(id: NotchWidgetId): string {
  const source = NOTCH_WIDGET_SOURCES[id];
  const name = CATALOG_BY_TYPE.get(source.type)?.name ?? source.type;
  return "metric" in source ? `${name} · ${source.metric}` : name;
}

/** Tipo do Painel que fornece o cartão do Notch.
 * @param id Cartão compatível com o formato dos Notches.
 */
export function notchWidgetSourceType(id: NotchWidgetId): string {
  return NOTCH_WIDGET_SOURCES[id].type;
}

/** Expõe os metadados do Painel usados na busca e nos grupos do seletor.
 * @param id Cartão compatível com o formato dos Notches.
 */
export function notchWidgetCatalogEntry(id: NotchWidgetId) {
  const item = CATALOG_BY_TYPE.get(NOTCH_WIDGET_SOURCES[id].type);
  return {
    id,
    name: notchWidgetLabel(id),
    group: id === "media" ? "Mídia" : item?.cat ?? "Outros",
    description: NOTCH_WIDGET_DESCRIPTIONS[id],
  };
}
