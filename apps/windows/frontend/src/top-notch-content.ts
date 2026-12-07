import dockPreview from "../../../../previews/tokibi-notch/tokibi-top-notch-preview.html?raw";
import calendarStyles from "../../../../previews/tokibi-notch/tokibi-notch-calendar.css?raw";
import weatherIcons from "../../../../previews/tokibi-notch/tokibi-weather-icons.js?raw";
import motionRuntimeScript from "../../node_modules/motion/dist/motion.js?raw";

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

/** Documento compartilhado pela bancada e pela janela, sem acesso às APIs do Tokibi. */
export const TOP_NOTCH_DOCUMENT = dockPreview
  // A página avulsa lê os arquivos vizinhos. O iframe opaco recebe os mesmos recursos no documento.
  .replace('<link rel="stylesheet" href="./tokibi-notch-calendar.css">', () => `<style>${calendarStyles}</style>`)
  .replace('<script src="./tokibi-weather-icons.js"></script>', () => `<script>${motionRuntimeScript}</script><script>${weatherIcons}</script>`)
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
}

/** A visibilidade acompanha toda mensagem, mesmo quando apenas o estado ou módulo muda. */
type TopNotchChanges = Pick<TopNotchConfiguration, "enabled"> & Partial<TopNotchConfiguration>;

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
 * Mantém um único documento para aplicar estados em tempo real e retém a seleção até o recorte estar pronto.
 * @param frame Iframe isolado pertencente à bancada ou à janela nativa.
 * @param onLayout Callback que recebe apenas medidas da configuração mais recente.
 * @param liveMedia Configuração das janelas nativas. Reenvia a mídia e permite adaptar o documento à borda inferior.
 * @returns Função para aplicar uma seleção completa ou enviar apenas os campos alterados.
 */
export function mountTopNotchFrame(
  frame: HTMLIFrameElement,
  onLayout: (layout: TopNotchLayout) => void,
  liveMedia?: { onReady: () => void; taskbar?: boolean },
) {
  let ready = false;
  let loaded = false;
  let revision = 0;
  let configuration: TopNotchConfiguration | undefined;

  /** Sincroniza a última seleção após o carregamento e o sinal de prontidão do iframe. */
  function syncFrame(): void {
    if (!ready || !loaded || !configuration) return;
    send(configuration);
    liveMedia?.onReady();
  }

  /**
   * Publica uma configuração identificável para descartar medições de estados anteriores.
   * @param selection Campos que o documento deve aplicar em tempo real.
   */
  function send(selection: TopNotchChanges): void {
    frame.contentWindow?.postMessage({ type: "tokibi-top-notch-config", revision: ++revision, ...selection }, "*");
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
    const layout = readTopNotchLayout(event, frame, revision);
    if (layout && configuration?.enabled) onLayout(layout);
  });
  const document = liveMedia
    ? TOP_NOTCH_DOCUMENT.replace("data-top-overlay>", liveMedia.taskbar
      ? "data-top-overlay data-live-media data-taskbar-panel>"
      : "data-top-overlay data-live-media>")
    : TOP_NOTCH_DOCUMENT;
  frame.srcdoc = liveMedia?.taskbar ? document.replace("</head>", `<style>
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
    </script></body>`) : document;

  /**
   * Guarda a seleção completa para a inicialização e envia só a alteração se o recorte já responde.
   * @param selection Seleção completa atual, usada também se o documento voltar a sinalizar prontidão.
   * @param changes Alterações a aplicar ao documento atual, incluindo enabled quando houver mudança de visibilidade.
   */
  return function update(selection: TopNotchConfiguration, changes: TopNotchChanges = selection): void {
    configuration = selection;
    if (loaded && ready) send(changes);
  };
}
