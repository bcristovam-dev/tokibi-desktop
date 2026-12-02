import { animate } from "motion/mini";

type Keyframes = {
  opacity?: number[];
  transform?: string[];
};

const systemReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const running = new Map<HTMLElement, () => void>();
const ease = [0.22, 1, 0.36, 1] as const;
let appReducedMotion = false;

export function allowsMotion(): boolean {
  return !appReducedMotion && !systemReducedMotion.matches;
}

function syncMotionPreference(): void {
  document.documentElement.toggleAttribute("data-reduced-motion", !allowsMotion());
  if (!allowsMotion()) {
    for (const cancel of running.values()) cancel();
  }
}

export function setMotionPreference(reduced: boolean): void {
  appReducedMotion = reduced;
  syncMotionPreference();
}

export function cancelMotion(element: HTMLElement): void {
  running.get(element)?.();
}

export function playMotion(element: HTMLElement, keyframes: Keyframes, duration: number, onEnd?: () => void): void {
  cancelMotion(element);
  if (!allowsMotion()) {
    onEnd?.();
    return;
  }

  const animation = animate(element, keyframes, { duration, ease });
  const cleanup = () => {
    running.delete(element);
    // Motion commits the final frame inline. Restore stylesheet control.
    for (const property of Object.keys(keyframes)) element.style.removeProperty(property);
    onEnd?.();
  };
  const cancel = () => {
    animation.cancel();
    cleanup();
  };

  running.set(element, cancel);
  void animation.finished.then(() => {
    if (running.get(element) === cancel) cleanup();
  });
}

systemReducedMotion.addEventListener("change", syncMotionPreference);
