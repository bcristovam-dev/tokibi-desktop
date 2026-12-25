import { DESKTOP_MANUAL, MANUAL_ACCOUNTS, WIDGET_MANUAL, type WidgetManual } from "../state/widget-manual.js";
import { escapeHubHtml } from "./gadgets-hub-live-preview.js";

/** O “Como configurar” dos widgets: um trecho que abre ao lado das opções, com o passo a passo de cada um. */

/** Widget com o passo a passo aberto. Continua aberto quando a tela é redesenhada. */
let opened = "";
let watching = false;

/** Acompanha o abrir e fechar. O evento `toggle` não sobe na árvore, então a escuta é na captura. */
function watch(): void {
  if (watching || typeof document === "undefined") return;
  watching = true;
  document.addEventListener("toggle", (event) => {
    const box = event.target;
    if (!(box instanceof HTMLDetailsElement) || !box.dataset.ghManual) return;
    if (box.open) opened = box.dataset.ghManual;
    else if (opened === box.dataset.ghManual && box.isConnected) opened = "";
  }, true);
}

/** Troca `**nome**` por negrito e crases por código, com o texto já escapado. @param text Texto do guia. */
export function manualText(text: string): string {
  return escapeHubHtml(text).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`(.+?)`/g, "<code>$1</code>");
}

/** Lista de passos ou de avisos. @param tag Numerada ou com marcadores. @param items Textos do guia. */
function list(tag: "ol" | "ul", items: readonly string[] | undefined): string {
  return items?.length ? `<${tag}>${items.map((item) => `<li>${manualText(item)}</li>`).join("")}</${tag}>` : "";
}

/** Monta o trecho. @param key Identificação do widget. @param manual Passo a passo. */
function render(key: string, manual: WidgetManual): string {
  watch();
  const account = manual.account ? MANUAL_ACCOUNTS[manual.account] : undefined;
  return `
    <details class="gh-manual" data-gh-manual="${escapeHubHtml(key)}" ${opened === key ? "open" : ""}>
      <summary>Como configurar</summary>
      ${manual.alone ? `<p>${manual.steps.length ? "Já funciona. Se quiser mudar algo:" : "Já funciona, sem nenhum ajuste."}</p>` : ""}
      ${list(manual.alone ? "ul" : "ol", manual.steps)}
      ${account ? `<strong>${escapeHubHtml(account.title)}</strong>${list("ol", account.steps)}` : ""}
      ${list("ul", [...manual.tips ?? [], ...account?.tips ?? []]).replace("<ul>", '<ul class="is-tips">')}
    </details>`;
}

/** Passo a passo de um cartão do Painel, para o celular e a placa. @param type Tipo do catálogo. @returns HTML, ou vazio. */
export function renderPanelManual(type: string): string {
  const manual = WIDGET_MANUAL[type];
  return manual ? render(type, manual) : "";
}

/**
 * Passo a passo de um widget da barra ou da área de trabalho.
 * @param id Id do catálogo do computador.
 * @param useful Só devolve o trecho quando há o que dizer. O painel de opções já avisa que o widget funciona sozinho.
 * @returns HTML, ou vazio.
 */
export function renderDesktopManual(id: string, useful = false): string {
  const manual = DESKTOP_MANUAL[id];
  return !manual || (useful && !manual.steps.length && !manual.tips?.length) ? "" : render(`desktop:${id}`, manual);
}

/** Passo a passo dos cartões do Notch, igual para todos. */
export function renderNotchManual(): string {
  return render("notch", {
    alone: true,
    steps: [
      "Marque **Top Notch** para o Notch de cima, **Taskbar Notch** para o da barra, ou os dois.",
      "No Notch, passe o mouse no widget e clique na engrenagem. O botão direito faz o mesmo.",
      "Mude o que quiser. O widget muda na hora, sem precisar salvar.",
    ],
  });
}
