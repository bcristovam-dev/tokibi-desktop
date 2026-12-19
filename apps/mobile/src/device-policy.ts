/**
 * Regras puras de `Geral › Aparência & Tela` aplicadas pelo companheiro móvel (APK e PWA).
 * Nada aqui toca DOM ou ponte nativa, para permitir teste isolado.
 */

/** Campos de `general.display` que mudam o comportamento da tela do aparelho. */
export interface DevicePolicyDisplay {
  autoBrightness?: boolean;
  nightWhenDark?: boolean;
  nightWhenUnreachable?: boolean;
  unreachableNightDelayMin?: number;
  idleDimMin?: number;
  nightBrightnessPercent?: number;
}

/** Agenda do modo noturno (`general.nightEnabled/nightStart/nightEnd`). */
export interface NightSchedule {
  enabled?: boolean;
  start?: string;
  end?: string;
}

/** Leituras instantâneas usadas para decidir o estado da tela. */
export interface DevicePolicyInputs {
  nowMs: number;
  /** Minuto do dia local (`0..1439`). */
  minuteOfDay: number;
  /** Luminosidade ambiente em lux, ou `null` sem sensor. */
  lux: number | null;
  /** `true` enquanto o ambiente é considerado escuro (com histerese). */
  dark: boolean;
  /** Época em ms desde quando o PC está inacessível, ou `null` se conectado. */
  disconnectedSinceMs: number | null;
  /** Época em ms do último toque ou aproximação. */
  lastActivityMs: number;
}

export type ScreenMode = "normal" | "dim" | "night";

export interface ScreenPolicy {
  mode: ScreenMode;
  /** Brilho de `0.01` a `1`, ou `-1` para deixar o brilho do sistema. */
  brightness: number;
}

/** Tempo em que um toque devolve o brilho normal durante o modo noturno. */
export const NIGHT_WAKE_MS = 30_000;

/** Converte `HH:MM` em minuto do dia.
 * @param hhmm Horário configurado (entrada).
 * @returns Minuto `0..1439` ou `null` se inválido.
 */
function parseMinute(hhmm: string | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || "").trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/** Indica se o minuto atual está dentro da janela noturna, inclusive quando ela cruza a meia-noite.
 * @param start Início `HH:MM` (entrada).
 * @param end Fim `HH:MM`, exclusivo (entrada).
 * @param minuteOfDay Minuto local atual (entrada).
 * @returns `true` dentro da janela; início igual ao fim nunca ativa.
 */
export function isInNightWindow(start: string | undefined, end: string | undefined, minuteOfDay: number): boolean {
  const a = parseMinute(start);
  const b = parseMinute(end);
  if (a === null || b === null || a === b) return false;
  return a < b ? minuteOfDay >= a && minuteOfDay < b : minuteOfDay >= a || minuteOfDay < b;
}

/** Aplica histerese ao sensor de luz para a tela não piscar no limite.
 * @param wasDark Estado anterior (entrada).
 * @param lux Leitura atual (entrada).
 * @returns Escuro abaixo de `8` lux; volta a claro somente acima de `20` lux.
 */
export function nextDarkState(wasDark: boolean, lux: number): boolean {
  return wasDark ? lux <= 20 : lux < 8;
}

/** Decide modo e brilho da tela a partir da configuração e das leituras.
 * @param display Opções de `general.display` (entrada).
 * @param night Agenda do modo noturno (entrada).
 * @param input Leituras instantâneas (entrada).
 * @returns Modo visual e brilho alvo.
 */
export function resolveScreenPolicy(
  display: DevicePolicyDisplay,
  night: NightSchedule,
  input: DevicePolicyInputs,
): ScreenPolicy {
  const auto = display.autoBrightness && input.lux !== null
    ? Math.min(1, Math.max(0.08, 0.08 + Math.log10(Math.max(0, input.lux) + 1) / 4.2))
    : -1;
  const idleMs = input.nowMs - input.lastActivityMs;
  const nightPct = Math.min(30, Math.max(1, Number(display.nightBrightnessPercent ?? 8))) / 100;

  const delayMs = Math.min(30, Math.max(1, Number(display.unreachableNightDelayMin ?? 2))) * 60_000;
  const wantsNight = (Boolean(night.enabled) && isInNightWindow(night.start, night.end, input.minuteOfDay))
    || (Boolean(display.nightWhenDark) && input.dark)
    || (Boolean(display.nightWhenUnreachable)
      && input.disconnectedSinceMs !== null
      && input.nowMs - input.disconnectedSinceMs >= delayMs);
  if (wantsNight && idleMs >= NIGHT_WAKE_MS) return { mode: "night", brightness: nightPct };

  const idleDimMin = Number(display.idleDimMin ?? 0);
  if (idleDimMin > 0 && idleMs >= idleDimMin * 60_000) {
    return { mode: "dim", brightness: auto > 0 ? Math.min(auto, 0.05) : 0.05 };
  }
  return { mode: "normal", brightness: auto };
}

/** Opacidade do véu escuro usado quando o navegador não permite controlar o brilho real.
 * @param policy Resultado de `resolveScreenPolicy` (entrada).
 * @returns `0` em modo normal; até `0.8` nos modos escurecidos.
 */
export function overlayOpacityFor(policy: ScreenPolicy): number {
  if (policy.mode === "normal") return 0;
  if (policy.mode === "dim") return 0.75;
  return Math.min(0.8, Math.max(0.4, 1 - (0.2 + policy.brightness)));
}

/** Deslocamentos em px percorridos pelo anti burn-in, um a cada minuto. */
const BURN_IN_STEPS: ReadonlyArray<readonly [number, number]> = [
  [0, 0], [2, 1], [0, 2], [-2, 1], [-2, -1], [0, -2], [2, -1],
];

/** Posição do anti burn-in no instante informado.
 * @param nowMs Época atual em ms (entrada).
 * @returns Par `[x, y]` em px.
 */
export function burnInOffset(nowMs: number): readonly [number, number] {
  return BURN_IN_STEPS[Math.floor(nowMs / 60_000) % BURN_IN_STEPS.length];
}

/** Temporizador para dormir observado entre duas atualizações do PC. */
export interface SleepTimerWatch {
  /** Época em ms em que o timer deve terminar, ou `null` sem timer. */
  endsAtMs: number | null;
}

/** Detecta o término natural (não o cancelamento) do temporizador para dormir.
 * @param watch Estado anterior (entrada).
 * @param remainingSec Segundos restantes publicados pelo PC, se houver (entrada).
 * @param nowMs Época atual (entrada).
 * @returns Novo estado e `finished=true` quando o prazo esperado foi alcançado.
 */
export function trackSleepTimer(
  watch: SleepTimerWatch,
  remainingSec: number | null | undefined,
  nowMs: number,
): { watch: SleepTimerWatch; finished: boolean } {
  if (typeof remainingSec === "number" && remainingSec > 0) {
    return { watch: { endsAtMs: nowMs + remainingSec * 1000 }, finished: false };
  }
  const finished = watch.endsAtMs !== null && nowMs >= watch.endsAtMs - 4_000;
  return { watch: { endsAtMs: null }, finished };
}
