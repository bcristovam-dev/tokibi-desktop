import dockPreview from "../../../../previews/tokibi-notch/tokibi-top-notch-preview.html?raw";
import calendarStyles from "../../../../previews/tokibi-notch/tokibi-notch-calendar.css?raw";
import weatherIcons from "../../../../previews/tokibi-notch/tokibi-weather-icons.js?raw";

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
  .replace('<script src="./tokibi-weather-icons.js"></script>', () => `<script>${weatherIcons}</script>`)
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
 * @param liveMedia Configuração exclusiva da janela nativa. Suprime ícones de demonstração e reenvia o snapshot quando o documento fica pronto.
 * @returns Função para aplicar uma seleção completa ou enviar apenas os campos alterados.
 */
export function mountTopNotchFrame(
  frame: HTMLIFrameElement,
  onLayout: (layout: TopNotchLayout) => void,
  liveMedia?: { onReady: () => void },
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
  frame.srcdoc = liveMedia
    ? TOP_NOTCH_DOCUMENT.replace("data-top-overlay>", "data-top-overlay data-live-media>")
    : TOP_NOTCH_DOCUMENT;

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
