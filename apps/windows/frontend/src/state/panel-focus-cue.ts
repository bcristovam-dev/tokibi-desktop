import type { PanelFocusSignals } from "./panel-widgets.js";

let audio: AudioContext | undefined;
let lastCue: number | undefined;

/** Prepara o áudio a partir de um gesto no cartão. A contagem funciona mesmo sem saída de áudio. */
export function unlockFocusCue(): void {
  try {
    if (!globalThis.AudioContext) return;
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume().catch(() => {});
  } catch {
    // Permissões de áudio não impedem o início do foco.
  }
}

/** Entrega uma vez o término indicado pelos `signals` do host. `haptic` é opcional no Companion. */
export function syncFocusCue(signals: PanelFocusSignals | undefined, haptic?: () => void): void {
  if (signals?.focusCueSeq === undefined) return;
  const previous = lastCue;
  lastCue = signals.focusCueSeq;
  if (previous === undefined || lastCue <= previous) return;
  haptic?.();
  const volume = Math.min(100, Math.max(0, signals.focusCueVolume ?? 0));
  if (!volume || document.hidden) return;
  try {
    unlockFocusCue();
    if (!audio || audio.state !== "running") return;
    const tone = audio.createOscillator();
    const gain = audio.createGain();
    const now = audio.currentTime;
    tone.frequency.setValueAtTime(660, now);
    tone.frequency.setValueAtTime(880, now + 0.12);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.2 * volume / 100, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    tone.connect(gain);
    gain.connect(audio.destination);
    tone.onended = () => { tone.disconnect(); gain.disconnect(); };
    tone.start(now);
    tone.stop(now + 0.27);
  } catch {
    // O aviso visual e o pulso do Companion independem da disponibilidade de áudio.
  }
}
