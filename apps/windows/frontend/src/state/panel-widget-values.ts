/** Formata `ms` como mm:ss ou h:mm:ss a partir de uma hora, arredondando a contagem para cima. */
export function clockText(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pair = (value: number): string => value.toString().padStart(2, "0");
  return hours > 0 ? `${hours}:${pair(minutes)}:${pair(seconds)}` : `${pair(minutes)}:${pair(seconds)}`;
}

/** Calcula o saldo no instante `now`, mantendo `paused` quando não há prazo em `deadline`. */
export function timerRemaining(deadline: number, paused: number, now: number): number {
  return deadline > 0 ? Math.max(0, deadline - now) : paused;
}

/** Soma a `stored` o trecho corrido desde `startedAt` até `now`, em milissegundos. */
export function stopwatchElapsed(startedAt: number, stored: number, now: number): number {
  return stored + (startedAt > 0 ? Math.max(0, now - startedAt) : 0);
}

/** Normaliza `text` do Post-it sem perder as quebras de linha e aplica o `limit` do cartão. */
export function normalizeNoteText(text: unknown, limit: number): string {
  return typeof text === "string"
    ? text.replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, "").replace(/[^\S\n]+/g, " ").slice(0, limit)
    : "";
}
/** Interpreta `raw` do catálogo no formato atual ou legado, usando `fallback` quando ausente. */
export function readPanelBool(raw: string | undefined, fallback: boolean): boolean {
  const value = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (value === "true" || value === "1") return true;
  if (value === "false" || value === "0") return false;
  return fallback;
}

