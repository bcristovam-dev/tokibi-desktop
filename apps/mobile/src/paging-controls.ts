/**
 * Controles de "Páginas & Retorno" no aparelho: avisa o PC dos toques, mostra a contagem antes de
 * uma troca automática e permite travar a página segurando o título ou o ponto da página atual.
 */

/** Situação da troca automática enviada em `/api/state`. */
export interface PagingDto {
  pendingPageId?: string | null;
  pendingInSec?: number | null;
  holdRemainingSec?: number | null;
}

/** Dependências fornecidas pelo aplicativo. */
export interface PagingControlsHost {
  /** Elemento raiz onde o aviso é criado e os gestos são observados. */
  root: HTMLElement;
  /** Envia um comando ao PC. */
  post: (path: "/api/touch" | "/api/hold") => void;
  /** Nome exibido de uma página. */
  pageName: (pageId: string) => string;
  /** Vibração curta de confirmação. */
  haptic: () => void;
}

/** Tempo segurando para travar a página. */
export const HOLD_PRESS_MS = 700;
/** Intervalo mínimo entre dois avisos de toque. */
export const TOUCH_REPORT_MS = 4_000;
/** Deslocamento que transforma o toque em deslize e cancela o gesto de segurar. */
const MOVE_TOLERANCE_PX = 10;
/** Alvos que aceitam o gesto de travar. */
const HOLD_TARGETS = "#tm-btn-ov-top, #tm-btn-overview, .tm-dot-btn[aria-current='page']";

/** Liga os gestos e devolve a função que recebe o estado vindo do PC. */
export function createPagingControls(host: PagingControlsHost): { update: (paging: PagingDto | undefined) => void } {
  const banner = document.createElement("button");
  banner.type = "button";
  banner.id = "tm-paging";
  banner.hidden = true;
  host.root.appendChild(banner);

  let pendingPageId = "";
  let pendingEndsMs = 0;
  let holdEndsMs = 0;
  let lastTouchMs = 0;
  let pressTimer = 0;
  let pressX = 0;
  let pressY = 0;
  let swallowClick = false;

  /** Redesenha o aviso conforme a contagem ou o bloqueio em vigor. */
  const paint = (): void => {
    const now = Date.now();
    let text = "";
    if (pendingPageId && pendingEndsMs > now) {
      const seconds = Math.ceil((pendingEndsMs - now) / 1000);
      text = `Indo para ${host.pageName(pendingPageId)} em ${seconds} s · toque para ficar`;
    } else if (holdEndsMs > now) {
      text = `🔒 Página travada · ${Math.ceil((holdEndsMs - now) / 60_000)} min`;
    }
    banner.hidden = !text;
    if (banner.textContent !== text) banner.textContent = text;
  };

  const cancelPress = (): void => {
    window.clearTimeout(pressTimer);
    pressTimer = 0;
  };

  host.root.addEventListener("pointerdown", (ev) => {
    swallowClick = false;
    const target = ev.target as HTMLElement | null;
    const now = Date.now();
    // Durante a contagem o toque é enviado na hora, porque é ele que cancela a troca.
    if (pendingPageId || now - lastTouchMs >= TOUCH_REPORT_MS) {
      lastTouchMs = now;
      host.post("/api/touch");
      pendingPageId = "";
    }
    cancelPress();
    if (target?.closest(HOLD_TARGETS)) {
      pressX = ev.clientX;
      pressY = ev.clientY;
      pressTimer = window.setTimeout(() => {
        pressTimer = 0;
        swallowClick = true;
        host.haptic();
        host.post("/api/hold");
      }, HOLD_PRESS_MS);
    }
  }, { capture: true, passive: true });

  host.root.addEventListener("pointermove", (ev) => {
    if (pressTimer && Math.hypot(ev.clientX - pressX, ev.clientY - pressY) > MOVE_TOLERANCE_PX) cancelPress();
  }, { capture: true, passive: true });
  host.root.addEventListener("pointerup", cancelPress, { capture: true, passive: true });
  host.root.addEventListener("pointercancel", cancelPress, { capture: true, passive: true });

  // O clique que encerra um toque longo não deve abrir a grade de páginas.
  host.root.addEventListener("click", (ev) => {
    if (!swallowClick) return;
    swallowClick = false;
    ev.preventDefault();
    ev.stopPropagation();
  }, { capture: true });
  host.root.addEventListener("contextmenu", (ev) => {
    if ((ev.target as HTMLElement | null)?.closest(HOLD_TARGETS)) ev.preventDefault();
  });

  banner.addEventListener("click", (ev) => {
    ev.stopPropagation();
    if (holdEndsMs > Date.now()) {
      holdEndsMs = 0;
      host.post("/api/hold");
      paint();
    }
  });

  window.setInterval(paint, 250);

  return {
    update(paging) {
      const now = Date.now();
      pendingPageId = paging?.pendingPageId || "";
      pendingEndsMs = pendingPageId ? now + Number(paging?.pendingInSec ?? 0) * 1000 : 0;
      const hold = Number(paging?.holdRemainingSec ?? 0);
      holdEndsMs = hold > 0 ? now + hold * 1000 : 0;
      paint();
    },
  };
}
