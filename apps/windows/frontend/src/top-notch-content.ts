import dockPreview from "../../../../previews/tokibi-notch/tokibi-top-notch-preview.html?raw";
import calendarStyles from "../../../../previews/tokibi-notch/tokibi-notch-calendar.css?raw";
import weatherIcons from "../../../../previews/tokibi-notch/tokibi-weather-icons.js?raw";
import motionRuntimeScript from "../../node_modules/motion/dist/motion.js?raw";
import widgetStyles from "./styles/notch-widgets.css?raw";
import widgetCards from "./notch-widget-cards.js?raw";
import cardForm from "./notch-card-form.js?raw";
import cardFormStyles from "./styles/notch-card-form.css?raw";
import materialIcons from "./icons/material-icons.svg?raw";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { notchWidgetLabel, parseNotchWidgets, type NotchWidgetId } from "./settings/notch-widgets";
import {
  NOTCH_CARD_FIELDS, notchZoneChoices, parseNotchCardOptions, resolveNotchCardOptions,
  type NotchCardOptions, type NotchCardOptionsMap,
} from "./settings/notch-card-options";
import type { NotchPage, NotchPageId } from "./settings/notch-pages";
import { isNotchPageIcon } from "./settings/notch-page-icons";

import taskbarPanelStyles from "./styles/taskbar-notch-panel.css?raw";

/** Largura em pixels CSS que acomoda o Calendário e os demais módulos do Notch inferior. */
const TASKBAR_NOTCH_CONTENT_WIDTH = 880;

/** Largura da janela inferior, incluindo os 16 px de margem de cada lado do painel. */
export const TASKBAR_NOTCH_FRAME_WIDTH = TASKBAR_NOTCH_CONTENT_WIDTH + 32;

/** Estados da apresentação inicial, com transições de ponteiro no modo automático. */
export type TopNotchPresentation = "auto" | "compact" | "hover" | "open";

/**
 * Restringe a apresentação aos quatro estados aceitos pelo painel e pelo Core.
 * @param value Entrada do formulário, armazenamento ou evento nativo.
 * @returns Estado reconhecido ou undefined para uma entrada antiga ou inválida.
 */
export function parseTopNotchPresentation(value: unknown): TopNotchPresentation | undefined {
  return value === "auto" || value === "compact" || value === "hover" || value === "open" ? value : undefined;
}

// Incorpora os símbolos compilados no documento opaco, onde o sprite externo não pode ser carregado.
const pageIconSymbols = [...materialIcons.matchAll(/<symbol id="([a-z0-9-]+)"[\s\S]*?<\/symbol>/g)]
  .filter(([, id]) => isNotchPageIcon(id))
  .map(([markup, id]) => markup.replace(`id="${id}"`, `id="notch-material-${id}"`))
  .join("");

/** Documento compartilhado pela bancada e pela janela, sem acesso às APIs do Tokibi. */
export const TOP_NOTCH_DOCUMENT = dockPreview
  // A página avulsa lê os arquivos vizinhos. O iframe opaco recebe os mesmos recursos no documento.
  .replace('<link rel="stylesheet" href="./tokibi-notch-calendar.css">', () => `<style>${calendarStyles}</style>`)
  .replace('<script src="./tokibi-weather-icons.js"></script>', () => `<script>${motionRuntimeScript}</script><script>${weatherIcons}</script>`)
  .replace('<link rel="stylesheet" href="../../apps/windows/frontend/src/styles/notch-widgets.css">', () => `<style>${widgetStyles}</style>`)
  .replace('<link rel="stylesheet" href="../../apps/windows/frontend/src/styles/notch-card-form.css">', () => `<style>${cardFormStyles}</style>`)
  .replace('<script src="../../apps/windows/frontend/src/notch-widget-cards.js"></script>', () => `<script>${widgetCards}</script>`)
  .replace('<script src="../../apps/windows/frontend/src/notch-card-form.js"></script>', () => `<script>${cardForm}</script>`)
  .replace('<!-- Símbolos Material incorporados pelo Tokibi. -->', () =>
    `<svg id="notch-page-icons" xmlns="http://www.w3.org/2000/svg" width="0" height="0" aria-hidden="true" style="position:absolute">${pageIconSymbols}</svg>`)
  .replace('<html lang="pt-BR">', '<html lang="pt-BR" data-top-overlay>')
  .replace("<head>", `<head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">`);

/** Estado interativo e área solicitada, em pixels CSS. */
interface TopNotchLayout {
  state: "compact" | "hover" | "open";
  width: number;
  height: number;
}

/** Seleção completa usada quando o documento sinaliza que está pronto. */
interface TopNotchConfiguration {
  enabled: boolean;
  presentation: TopNotchPresentation;
  module: string;
  tabs?: readonly string[];
  widgets?: readonly NotchWidgetId[];
  /** Opções dos cartões da aba Widgets. Uma mudança nelas precisa reenviar `widgets`. */
  widgetOptions?: NotchCardOptionsMap;
  pages?: readonly NotchPage[];
  widgetUpdates?: boolean;
  focusModule?: string;
}

/** Opções que a pessoa mudou em um cartão, dentro do próprio Notch. */
export interface NotchCardChange {
  /** Aba própria do cartão; ausente na aba Widgets. */
  page?: NotchPageId;
  /** `card-N` em uma aba própria ou o nome do cartão na aba Widgets. */
  card: string;
  options: NotchCardOptions;
}

/** A visibilidade acompanha toda mensagem, mesmo quando apenas o estado ou módulo muda. */
type TopNotchChanges = Pick<TopNotchConfiguration, "enabled"> & Partial<TopNotchConfiguration>;

let metricsRead: Promise<unknown> | undefined;
let metricsReadAt = 0;

/** Compartilha uma leitura curta do Core entre os recortes da mesma bancada. */
function readWidgetMetrics(): Promise<unknown> {
  if (!metricsRead || Date.now() - metricsReadAt >= 4_000) {
    metricsReadAt = Date.now();
    metricsRead = invoke("top_notch_widget_metrics").catch(() => null);
  }
  return metricsRead;
}

/**
 * Aceita apenas a geometria associada à configuração atual do recorte.
 * @param event Mensagem que deve vir do iframe de origem opaca.
 * @param frame Iframe do recorte vinculado a esta janela ou bancada.
 * @param revision Identificador da última configuração enviada ao iframe.
 * @returns Limites inteiros compatíveis com o Core ou undefined para mensagens inválidas.
 */
function readTopNotchLayout(event: MessageEvent, frame: HTMLIFrameElement, revision: number): TopNotchLayout | undefined {
  if (event.source !== frame.contentWindow || event.origin !== "null") return;
  const message = event.data;
  if (message?.type !== "tokibi-top-notch-layout" || message.revision !== revision ||
      (message.state !== "compact" && message.state !== "hover" && message.state !== "open") ||
      !Number.isInteger(message.width) || !Number.isInteger(message.height) ||
      message.width < 250 || message.width > 1_004 || message.height < 34 || message.height > 800) return;
  return { state: message.state, width: message.width, height: message.height };
}

/**
 * Confere uma mudança de opções vinda do iframe: o cartão precisa existir na composição, e cada valor passa pelo catálogo.
 * @param data Mensagem do iframe.
 * @param configuration Composição em vigor.
 */
function readCardChange(data: Record<string, unknown>, configuration: TopNotchConfiguration): NotchCardChange | undefined {
  const page = data.page ? configuration.pages?.find(({ id }) => id === data.page) : undefined;
  if (data.page && !page) return;
  const card = page ? page.widgets.find(({ id }) => id === data.card)?.id : configuration.widgets?.find((id) => id === data.card);
  const widget = page ? page.widgets.find(({ id }) => id === data.card)?.widget : configuration.widgets?.find((id) => id === data.card);
  return card && widget ? { page: page?.id, card, options: parseNotchCardOptions(widget, data.options) } : undefined;
}

/**
 * Mantém um único documento para aplicar estados em tempo real e retém a seleção até o recorte estar pronto.
 * @param frame Iframe isolado pertencente à bancada ou à janela nativa.
 * @param onLayout Callback que recebe apenas medidas da configuração mais recente.
 * @param liveMedia Configuração da janela. Reenvia mídia, adapta o painel inferior e pode instalar o atalho para Rotinas.
 * @param cards Guarda as opções mudadas nos cartões e, se preciso, mantém o painel aberto durante o ajuste. Sem ele, os cartões não têm engrenagem.
 * @returns Função para aplicar uma seleção completa ou enviar apenas os campos alterados.
 */
export function mountTopNotchFrame(
  frame: HTMLIFrameElement,
  onLayout: (layout: TopNotchLayout) => void,
  liveMedia?: { onReady: () => void; taskbar?: boolean; routinesShortcut?: boolean },
  cards?: { change: (change: NotchCardChange) => void; editing?: () => void },
) {
  let ready = false;
  let loaded = false;
  let revision = 0;
  let configuration: TopNotchConfiguration | undefined;
  let nextMetricsReadAt = 0;

  /** Sincroniza a última seleção após o carregamento e o sinal de prontidão do iframe. */
  function syncFrame(): void {
    if (!ready || !loaded || !configuration) return;
    if (cards) {
      frame.contentWindow?.postMessage({ type: "tokibi-notch-card-setup", fields: NOTCH_CARD_FIELDS, zones: notchZoneChoices() }, "*");
    }
    send(configuration);
    liveMedia?.onReady();
  }

  /**
   * Publica uma configuração identificável para descartar medições de estados anteriores.
   * @param selection Campos que o documento deve aplicar em tempo real.
   */
  function send({ widgetOptions: _, ...selection }: TopNotchChanges): void {
    const saved = configuration?.widgetOptions;
    const widgets = selection.widgets?.map((id) => ({ id, label: notchWidgetLabel(id), options: resolveNotchCardOptions(id, saved?.[id]) }));
    const pages = selection.pages?.map((page) => ({
      ...page,
      widgets: page.widgets.map((placement) => ({
        ...placement, label: notchWidgetLabel(placement.widget), options: resolveNotchCardOptions(placement.widget, placement.options),
      })),
    }));
    frame.contentWindow?.postMessage({ type: "tokibi-top-notch-config", revision: ++revision, ...selection, widgets, pages }, "*");
  }

  // Aguarda tanto o listener do recorte quanto o fim da navegação para enviar ao documento correto.
  frame.addEventListener("load", () => {
    loaded = true;
    syncFrame();
  });
  window.addEventListener("message", (event) => {
    if (event.source !== frame.contentWindow || event.origin !== "null") return;
    if (event.data?.type === "tokibi-top-notch-ready") {
      ready = true;
      syncFrame();
      return;
    }
    if (event.data?.type === "tokibi-notch-card-editing") {
      cards?.editing?.();
      return;
    }
    if (event.data?.type === "tokibi-notch-card-options") {
      const change = configuration?.enabled ? readCardChange(event.data, configuration) : undefined;
      if (change) cards?.change(change);
      return;
    }
    if (event.data?.type === "tokibi-notch-widget-metrics-request" && isTauri() &&
        Date.now() >= nextMetricsReadAt && configuration?.enabled && configuration.widgetUpdates !== false &&
        document.visibilityState === "visible" &&
        (configuration.tabs?.includes("widgets") && configuration.widgets?.some((id) => id.startsWith("stat-")) ||
          configuration.pages?.some((page) => configuration?.tabs?.includes(page.id) &&
            page.widgets.some(({ widget }) => widget.startsWith("stat-"))))) {
      nextMetricsReadAt = Date.now() + 4_000;
      void readWidgetMetrics().then((payload) => {
        if (configuration?.enabled && configuration.widgetUpdates !== false && document.visibilityState === "visible") {
          frame.contentWindow?.postMessage({ type: "tokibi-notch-widget-metrics", payload }, "*");
        }
      });
      return;
    }
    const layout = readTopNotchLayout(event, frame, revision);
    if (layout && configuration?.enabled) onLayout(layout);
  });
  let markup = liveMedia
    ? TOP_NOTCH_DOCUMENT.replace("data-top-overlay>", liveMedia.taskbar
      ? "data-top-overlay data-live-media data-taskbar-panel>"
      : "data-top-overlay data-live-media>")
    : TOP_NOTCH_DOCUMENT;
  if (liveMedia?.routinesShortcut) {
    markup = markup.replace("</body>", `<script>
      // O Notch delega apenas a abertura da página Rotinas à janela hospedeira.
      const routinesPanel = document.querySelector("#panel-routines");
      if (routinesPanel) {
        const shortcut = document.createElement("button");
        shortcut.type = "button";
        shortcut.className = "routines-pinned-chip";
        shortcut.textContent = "Abrir Rotinas no Tokibi";
        shortcut.addEventListener("click", () => {
          window.parent.postMessage({ type: "tokibi-agent-open-routines" }, "*");
        });
        routinesPanel.append(shortcut);
      }
    </script></body>`);
  }
  frame.srcdoc = liveMedia?.taskbar ? markup.replace("</head>", `<style>
    :root { --taskbar-notch-content-width: ${TASKBAR_NOTCH_CONTENT_WIDTH}px; }
    ${taskbarPanelStyles}
  </style></head>`).replace("</body>", `
    <button id="taskbar-notch-dismiss" type="button" aria-label="Recolher Notch">×</button>
    <script>
      // A janela da barra controla seu recorte. O documento pede somente o recolhimento.
      function dismissTaskbarNotch() {
        window.parent.postMessage({ type: "tokibi-taskbar-notch-close" }, "*");
      }
      // Deixa a navegação na base e instala o botão de recolher no cabeçalho.
      const header = document.querySelector(".notch-topline");
      const dismiss = document.querySelector("#taskbar-notch-dismiss");
      header.append(dismiss);
      dismiss.addEventListener("click", dismissTaskbarNotch);
      document.querySelector("#panel-dev-button .nav-label").textContent = "Dev";
      const pane = document.querySelector("#open-content");
      // Reinicia somente a rolagem do conteúdo na troca efetiva de módulo.
      new MutationObserver(() => { pane.scrollTop = 0; }).observe(pane.closest(".dynamic-notch"), {
        attributes: true, attributeFilter: ["data-panel"]
      });
      // event representa a tecla pressionada dentro do painel inferior.
      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && !event.defaultPrevented) dismissTaskbarNotch();
      });
    </script></body>`) : markup;

  /**
   * Guarda a seleção completa para a inicialização e envia só a alteração se o recorte já responde.
   * @param selection Seleção completa atual, usada também se o documento voltar a sinalizar prontidão.
   * @param changes Alterações a aplicar ao documento atual, incluindo enabled quando houver mudança de visibilidade.
   */
  return function update(selection: TopNotchConfiguration, changes: TopNotchChanges = selection): void {
    configuration = { ...selection, widgets: parseNotchWidgets(selection.widgets) };
    if (loaded && ready) send(changes);
  };
}
