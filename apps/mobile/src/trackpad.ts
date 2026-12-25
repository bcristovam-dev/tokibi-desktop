import type { TrackpadTarget } from "../../windows/frontend/src/state/panel-input.js";

/** Um passo enviado a `POST /api/pointer`. O movimento vem antes da rolagem, e a rolagem antes de `act`. */
interface PointerStep {
  dx: number;
  dy: number;
  wheel: number;
  hwheel: number;
  act: string;
}

/** O que o Trackpad usa do Companion. */
interface TrackpadHost {
  stage: HTMLElement;
  /** Envia um pedido e devolve `false` se ele falhou. O próprio host mostra o motivo. */
  send(body: string): Promise<boolean>;
  vibrate(milliseconds: number): void;
  /** Indica se o toque só acorda a tela e não deve mover nada. */
  ignoreTouch(): boolean;
}

/** Movimento, em px, até o toque deixar de ser um clique. */
const TAP_SLOP = 7;
/** Tempo máximo de um clique com dois dedos. */
const TAP_MS = 350;
/** Intervalo de renovação do botão segurado. O PC o solta depois de 1,5 s sem pedidos. */
const HOLD_RENEW_MS = 500;
/** Passos por pedido, menor que o limite do PC. */
const MAX_STEPS = 24;
/** Um px de tela no mouse e na roda, com os ajustes em 1. */
const MOVE_SCALE = 1.5;
const WHEEL_SCALE = 3;
const HAPTIC_MS = { off: 0, light: 8, normal: 14, strong: 28 } as const;

/** Fila que junta os movimentos enquanto o pedido anterior está em viagem. */
function createSender(host: TrackpadHost): (widgetId: string, step: Partial<PointerStep>) => void {
  let queue: PointerStep[] = [];
  let card = "";
  let busy = false;
  // O mouse anda em passos inteiros. A sobra vale para o próximo envio.
  const rest = { dx: 0, dy: 0, wheel: 0, hwheel: 0 };

  const pump = async (): Promise<void> => {
    if (busy) return;
    busy = true;
    try {
      while (queue.length) {
        const steps = queue.splice(0, MAX_STEPS).map((step) => {
          const whole = { ...step };
          for (const axis of ["dx", "dy", "wheel", "hwheel"] as const) {
            const value = step[axis] + rest[axis];
            whole[axis] = Math.trunc(value);
            rest[axis] = value - whole[axis];
          }
          return whole;
        }).filter((step) => step.act || step.dx || step.dy || step.wheel || step.hwheel);
        if (steps.length && !await host.send(JSON.stringify({ widgetId: card, steps }))) queue = [];
      }
    } finally {
      busy = false;
    }
  };

  return (widgetId, change) => {
    if (widgetId !== card) queue = [];
    card = widgetId;
    const step: PointerStep = { dx: 0, dy: 0, wheel: 0, hwheel: 0, act: "", ...change };
    const last = queue.at(-1);
    // Depois de um clique o movimento abre outro passo, para o clique acontecer no lugar certo.
    if (last && !last.act) {
      last.dx += step.dx;
      last.dy += step.dy;
      last.wheel += step.wheel;
      last.hwheel += step.hwheel;
      last.act = step.act;
    } else {
      queue.push(step);
    }
    void pump();
  };
}

/** Liga os gestos do cartão Trackpad.
 *
 * Um dedo move, um toque clica, dois dedos rolam ou fazem o clique direito, e segurar arrasta.
 * @param host Recursos do Companion usados pelo cartão (entrada).
 */
export function startTrackpad(host: TrackpadHost): void {
  const send = createSender(host);
  const fingers = new Map<number, { x: number; y: number; at: number }>();
  let pad: HTMLElement | null = null;
  let target: TrackpadTarget | null = null;
  let startX = 0;
  let startY = 0;
  let startedAt = 0;
  let most = 0;
  let moved = false;
  let onStrip = false;
  let holding = false;
  let holdTimer = 0;
  let renewTimer = 0;
  let hapticScroll = 0;

  const release = (): void => {
    window.clearTimeout(holdTimer);
    window.clearInterval(renewTimer);
    if (holding && target) send(target.widgetId, { act: "up" });
    holding = false;
    pad?.classList.remove("is-touched", "is-held");
  };
  const reset = (): void => {
    release();
    fingers.clear();
    pad = null;
    target = null;
  };
  const buzz = (): void => {
    const time = target ? HAPTIC_MS[target.haptics] : 0;
    if (time) host.vibrate(time);
  };
  /** Rola a página. Sem a rolagem natural, o dedo para baixo desce a página, como em uma barra. */
  const scroll = (dx: number, dy: number): void => {
    if (!target) return;
    const speed = WHEEL_SCALE * target.scrollSpeed * (target.naturalScroll ? 1 : -1);
    send(target.widgetId, { wheel: dy * speed, hwheel: -dx * speed });
    hapticScroll += Math.abs(dx) + Math.abs(dy);
    if (target.scrollHaptics && hapticScroll >= 28) {
      hapticScroll = 0;
      host.vibrate(6);
    }
  };

  host.stage.addEventListener("pointerdown", (ev) => {
    const element = ev.target instanceof Element ? ev.target : null;
    const button = element?.closest<HTMLElement>("[data-pw-pad-button]");
    if (button?.dataset.pwPadButton && !host.ignoreTouch()) {
      host.vibrate(HAPTIC_MS.normal);
      send(button.dataset.pwPadCard ?? "", { act: button.dataset.pwPadButton });
      return;
    }
    const surface = element?.closest<HTMLElement>("[data-pw-pad]");
    if (!surface || host.ignoreTouch() || (pad && surface !== pad)) return;
    if (!fingers.size) {
      try {
        target = JSON.parse(surface.dataset.pwPad ?? "") as TrackpadTarget;
      } catch {
        return;
      }
      pad = surface;
      pad.classList.add("is-touched");
      startX = ev.clientX;
      startY = ev.clientY;
      startedAt = performance.now();
      most = 0;
      moved = false;
      onStrip = Boolean(element?.closest("[data-pw-pad-scroll]"));
      if (!onStrip) {
        holdTimer = window.setTimeout(() => {
          if (moved || fingers.size !== 1 || !target) return;
          holding = true;
          pad?.classList.add("is-held");
          buzz();
          send(target.widgetId, { act: "down" });
          renewTimer = window.setInterval(() => {
            // Se a página mudou durante o arraste, o fim do toque pode não chegar mais aqui.
            if (!pad?.isConnected || !target) reset();
            else send(target.widgetId, { act: "hold" });
          }, HOLD_RENEW_MS);
        }, target.holdMs);
      }
    }
    fingers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, at: performance.now() });
    most = Math.max(most, fingers.size);
  });

  window.addEventListener("pointermove", (ev) => {
    const finger = fingers.get(ev.pointerId);
    if (!finger || !target) return;
    const now = performance.now();
    const dx = ev.clientX - finger.x;
    const dy = ev.clientY - finger.y;
    const elapsed = Math.max(4, now - finger.at);
    if (!moved && !holding && fingers.size === 1 && Math.hypot(ev.clientX - startX, ev.clientY - startY) <= TAP_SLOP) return;
    if (!moved && fingers.size > 1 && Math.hypot(dx, dy) <= TAP_SLOP) return;
    moved = true;
    window.clearTimeout(holdTimer);
    fingers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, at: now });
    if (onStrip) {
      scroll(0, dy);
    } else if (fingers.size > 1 && !holding) {
      // Cada dedo informa o próprio movimento, então a soma é dividida entre eles.
      scroll(dx / fingers.size, dy / fingers.size);
    } else if (most === 1 || holding) {
      const boost = target.acceleration ? 1 + Math.min(2, Math.hypot(dx, dy) / elapsed * 0.7) : 1;
      const gain = MOVE_SCALE * target.sensitivity * boost;
      send(target.widgetId, { dx: dx * gain, dy: dy * gain });
    }
  }, { passive: true });

  const finish = (ev: PointerEvent, cancelled: boolean): void => {
    if (!fingers.delete(ev.pointerId) || fingers.size || !target) return;
    const tap = !cancelled && !moved && !holding && !onStrip && performance.now() - startedAt < Math.max(TAP_MS, target.holdMs);
    if (tap && most <= 2) {
      buzz();
      send(target.widgetId, { act: most === 2 ? "right" : "left" });
    }
    reset();
  };
  window.addEventListener("pointerup", (ev) => finish(ev, false));
  window.addEventListener("pointercancel", (ev) => finish(ev, true));
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && pad) reset();
  });
}
