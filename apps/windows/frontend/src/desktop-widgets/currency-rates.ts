import { invoke } from "@tauri-apps/api/core";
import { getCurrencyRates, parseCurrencyRates, setCurrencyRates } from "./converter";

/** Situação da busca de cotações. */
export type CurrencyStatus = "idle" | "loading" | "ok" | "error";

/** Depois deste tempo as cotações são pedidas de novo (o Core também guarda 1 hora). */
const REFRESH_MS = 30 * 60_000;
/** Depois de uma falha, só tenta de novo passado este tempo. */
const RETRY_MS = 2 * 60_000;

let status: CurrencyStatus = "idle";
let fetchedAt = 0;
let failedAt = 0;
/** Quem quer saber quando as cotações chegam ou falham. */
const listeners = new Set<() => void>();

/** Situação atual da busca. */
export function currencyStatus(): CurrencyStatus {
  return status;
}

/**
 * Passa a ser avisado quando as cotações mudam.
 * @param listener Chamado depois de cada resposta (boa ou ruim).
 * @returns Função que cancela o aviso.
 */
export function subscribeCurrency(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Pede as cotações ao Core se ainda não há ou se estão velhas. Só o Conversor em modo Moedas chama isto;
 * não faz nada com a janela oculta, com uma busca em andamento ou logo depois de uma falha.
 */
export function ensureCurrencyRates(): void {
  const now = Date.now();
  if (status === "loading" || document.hidden) return;
  if (getCurrencyRates() && now - fetchedAt < REFRESH_MS) return;
  if (failedAt > 0 && now - failedAt < RETRY_MS) return;
  status = "loading";
  void invoke<unknown>("widget_currency_rates")
    .then((raw) => {
      const parsed = parseCurrencyRates(raw);
      if (!parsed) throw new Error("invalid");
      setCurrencyRates(parsed);
      fetchedAt = Date.now();
      failedAt = 0;
      status = "ok";
    })
    .catch(() => {
      failedAt = Date.now();
      // Cotações antigas ainda servem melhor que nada.
      status = getCurrencyRates() ? "ok" : "error";
    })
    .finally(() => {
      for (const listener of listeners) listener();
    });
}
