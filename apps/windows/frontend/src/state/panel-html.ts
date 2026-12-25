/** Cartão HTML personalizado: o código da pessoa roda em um quadro isolado, sem rede e sem acesso à tela que o contém. */

interface HtmlWidget {
  id: string;
  type: string;
  options?: Record<string, string>;
}

/** Dados entregues ao código do cartão. */
export interface HtmlCardData {
  state: Record<string, unknown>;
  media: Record<string, unknown>;
  weather: Record<string, unknown>;
}

/** Reúne os dados do PC no formato que o código recebe. Só valores comuns entram: nada de mensagens, arquivos ou contas.
 * @param system Leituras do PC (entrada).
 * @param signals Mídia e clima atuais (entrada).
 */
export function htmlCardData(
  system: { cpuPercent?: number; cpuTempC?: number | null; gpuPercent?: number; memoryUsedPercent?: number; netRxKbps?: number; netTxKbps?: number } | undefined,
  signals: { musicTitle?: string; musicArtist?: string; musicPlaying?: boolean; weatherTempC?: number | null; weatherLabel?: string; weatherCity?: string } | undefined,
): HtmlCardData {
  const read = (value: number | null | undefined): number | null => (typeof value === "number" ? value : null);
  return {
    state: { pc: {
      cpu: read(system?.cpuPercent), cpuTemp: read(system?.cpuTempC), gpu: read(system?.gpuPercent), ram: read(system?.memoryUsedPercent),
      down: read(system?.netRxKbps), up: read(system?.netTxKbps),
    } },
    media: { title: signals?.musicTitle ?? "", artist: signals?.musicArtist ?? "", playing: Boolean(signals?.musicPlaying) },
    weather: { temp: read(signals?.weatherTempC), label: signals?.weatherLabel ?? "", city: signals?.weatherCity ?? "" },
  };
}

/** O que esta tela faz quando o código pede uma ação. */
export interface HtmlCardActions {
  run(shortcutId: string): void;
  goto(pageId: string): void;
}

interface Mounted {
  frame: HTMLIFrameElement;
  key: string;
  code: string;
  ready: boolean;
  sent: string;
}

/** Código mostrado enquanto a pessoa não escreve o seu. */
export const DEFAULT_CARD_HTML = `<style>
  body { display: grid; place-items: center; }
  .v { font-size: 34vh; font-weight: 700; color: #2dd4bf; text-align: center; }
  .l { font-size: 9vh; color: #8a94a3; letter-spacing: .1em; text-align: center; }
</style>
<div><div class="v" id="v">–</div><div class="l">CPU</div></div>
<script>
  // tokibi.on('state' | 'media' | 'weather', fn); tokibi.run('codigo-do-atalho'); tokibi.goto('pagina')
  tokibi.on('state', (s) => { v.textContent = s.pc && s.pc.cpu != null ? Math.round(s.pc.cpu) + '%' : '–'; });
</script>`;

/** Intervalo mínimo entre duas ações pedidas pelo mesmo quadro. */
const ACTION_GAP_MS = 700;
/** Código de cada cartão, guardado fora do HTML para não ser escapado e relido a cada desenho. */
const codes = new Map<string, { html: string; control: boolean }>();
const mounted = new Set<Mounted>();
let actions: HtmlCardActions | null = null;
let latest: HtmlCardData | null = null;
let lastAction = 0;
let park: HTMLElement | null = null;

/** Reserva o espaço do cartão. O quadro é encaixado depois por `syncHtmlCards`.
 * @param widget Cartão salvo (entrada).
 * @param escape Escapa texto para HTML e atributos (entrada).
 * @returns HTML do espaço, ou `null` quando o tipo não pertence a este módulo.
 */
export function renderPanelHtml(widget: HtmlWidget, ns: "tm" | "gh-lp", escape: (value: string) => string): string | null {
  if (widget.type !== "html") return null;
  const html = widget.options?.html ?? DEFAULT_CARD_HTML;
  if (!html.trim()) return `<div class="tk-tele tk-aud"><span class="${ns}-stat-sub">Escreva o código nas opções deste cartão, no Painel do PC.</span></div>`;
  codes.set(widget.id, { html, control: widget.options?.control === "true" });
  return `<div class="tk-html" data-pw-html="${escape(widget.id)}"></div>`;
}

/** Envia ao quadro só o que mudou. */
function send(item: Mounted): void {
  if (!item.ready || !latest) return;
  const text = JSON.stringify(latest);
  if (text === item.sent) return;
  item.sent = text;
  item.frame.contentWindow?.postMessage({ tokibi: "data", data: latest }, "*");
}

/** Recebe as mensagens dos quadros. Só vale a que vem de um quadro montado por esta tela. */
function receive(event: MessageEvent): void {
  const item = [...mounted].find((entry) => entry.frame.contentWindow === event.source);
  const data = event.data as { tokibi?: unknown; id?: unknown } | null;
  if (!item || !data || typeof data !== "object") return;
  if (data.tokibi === "ready") {
    // A página do quadro avisa uma vez; o código do cartão não pode pedir para ser carregado de novo.
    if (item.ready) return;
    item.ready = true;
    item.frame.contentWindow?.postMessage({ tokibi: "code", html: item.code }, "*");
    send(item);
    return;
  }
  const id = typeof data.id === "string" ? data.id.slice(0, 80) : "";
  if (!id || !actions || !codes.get(item.key)?.control || Date.now() - lastAction < ACTION_GAP_MS) return;
  lastAction = Date.now();
  if (data.tokibi === "run") actions.run(id);
  if (data.tokibi === "goto") actions.goto(id);
}

/** Define as ações desta tela e começa a ouvir os quadros. */
export function connectHtmlCards(next: HtmlCardActions): void {
  if (!actions) window.addEventListener("message", receive);
  actions = next;
}

/** Move `frame` sem recarregar, quando o navegador permite. */
function move(frame: HTMLIFrameElement, parent: HTMLElement): void {
  const target = parent as HTMLElement & { moveBefore?: (node: Node, child: Node | null) => void };
  if (target.moveBefore && frame.isConnected && parent.isConnected) target.moveBefore(frame, null);
  else {
    const item = [...mounted].find((entry) => entry.frame === frame);
    // Sem esse recurso, o quadro recomeça do zero e precisa receber tudo outra vez.
    if (item) Object.assign(item, { ready: false, sent: "" });
    parent.append(frame);
  }
}

/** Guarda os quadros de `root` antes de o HTML dele ser trocado. */
export function parkHtmlCards(root: ParentNode): void {
  for (const item of mounted) {
    if (!root.contains(item.frame)) continue;
    if (!park) {
      park = document.createElement("div");
      park.style.cssText = "position:fixed;width:1px;height:1px;overflow:hidden;opacity:0;";
      document.body.append(park);
    }
    move(item.frame, park);
  }
}

/** Encaixa os quadros nos espaços de `root` e envia os dados atuais.
 * @param root Elemento que contém os cartões (entrada).
 * @param data Dados do PC (entrada).
 */
export function syncHtmlCards(root: ParentNode, data: HtmlCardData): void {
  latest = data;
  for (const slot of root.querySelectorAll<HTMLElement>("[data-pw-html]")) {
    const key = slot.dataset.pwHtml ?? "";
    const code = codes.get(key)?.html ?? "";
    const current = [...mounted].find((entry) => slot.contains(entry.frame));
    if (current?.code === code) continue;
    if (current) {
      current.frame.remove();
      mounted.delete(current);
    }
    const kept = [...mounted].find((entry) => entry.key === key && entry.code === code && entry.frame.parentElement === park);
    if (kept) {
      move(kept.frame, slot);
      continue;
    }
    const frame = document.createElement("iframe");
    // Sem `allow-same-origin`, o código fica em uma origem própria, sem armazenamento e sem acesso a esta página.
    frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("referrerpolicy", "no-referrer");
    frame.title = "Cartão HTML personalizado";
    frame.src = "./card-frame.html";
    mounted.add({ frame, key, code, ready: false, sent: "" });
    slot.append(frame);
  }
  for (const item of mounted) {
    if (!item.frame.isConnected || (park && item.frame.parentElement === park)) {
      item.frame.remove();
      mounted.delete(item);
    } else send(item);
  }
}
