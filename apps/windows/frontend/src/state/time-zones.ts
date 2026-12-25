/** Fusos horários dos relógios de outras cidades: a lista do editor e a diferença que a placa ESP32 usa. */
import type { GadgetsBoardPage } from "./gadgets-hub.js";

/**
 * Diferença do fuso para a hora UTC em um instante.
 * @param zone Nome IANA, como `Asia/Tokyo`.
 * @param now Instante. A diferença muda com o horário de verão.
 * @returns Minutos, ou `null` se o fuso não existe.
 */
export function zoneOffset(zone: string, now: Date): number | null {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric",
    }).formatToParts(now);
    const part = (type: string): number => Number(parts.find((item) => item.type === type)?.value);
    const there = Date.UTC(part("year"), part("month") - 1, part("day"), part("hour"), part("minute"));
    return Math.round((there - now.getTime()) / 60_000 / 15) * 15;
  } catch {
    return null;
  }
}

/** Todos os fusos que o WebView conhece, em ordem alfabética. Vazio em um WebView antigo. */
export function allZones(): string[] {
  try {
    return Intl.supportedValuesOf("timeZone");
  } catch {
    return [];
  }
}

/**
 * Diferenças dos fusos usados nas páginas da placa. O Core não tem a tabela de fusos, por isso recebe os números prontos.
 * @param pages Páginas da placa.
 * @param now Instante.
 */
export function boardZoneOffsets(pages: readonly GadgetsBoardPage[], now: Date): Record<string, number> {
  const zones: Record<string, number> = {};
  for (const block of pages.flatMap((page) => page.boardWidgets ?? [])) {
    const zone = block.type === "analog" ? block.options?.zone?.trim() ?? "" : "";
    const offset = zone && !(zone in zones) ? zoneOffset(zone, now) : null;
    if (offset !== null) zones[zone] = offset;
  }
  return zones;
}
