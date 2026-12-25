import { formatRelativeAgePt } from "./ai-quotas.js";
import type { GadgetsWebArticle, GadgetsWebData } from "./gadgets-hub.js";
import { buildSparkSvg } from "./panel-telemetry.js";
import { optionList } from "./panel-widgets.js";

/** Cartão salvo ou camada do Smart Stack. */
interface WebWidget {
  id: string;
  type: string;
  w: number;
  h: number;
  options?: Record<string, string>;
}

type Escape = (value: string) => string;

/** Título, cor e origem de cada cartão montado por este módulo. */
const HEADS: Readonly<Record<string, readonly [string, string]>> = {
  exchange: ["Câmbio", "#40d67e"], crypto: ["Cripto", "#f59e0b"], hackernews: ["Hacker News", "#f59e0b"], feeds: ["Notícias", "#2ee0b6"],
};

const UP = "#40d67e";
const DOWN = "#e84a58";
const SIGNS: Readonly<Record<string, string>> = { BRL: "R$", USD: "US$", EUR: "€", GBP: "£" };

/** Texto da opção `key`, sem espaços nas pontas. */
const option = (options: Record<string, string> | undefined, key: string): string => options?.[key]?.trim() ?? "";

/** Lê uma opção liga/desliga, com `fallback` quando não há valor salvo. */
function flag(options: Record<string, string> | undefined, key: string, fallback: boolean): boolean {
  const raw = option(options, key).toLowerCase();
  return raw === "" ? fallback : raw !== "false" && raw !== "0";
}

/** Itens de uma lista, sem repetição. Sem opção salva, usa `fallback`. */
function codes(options: Record<string, string> | undefined, key: string, fallback: readonly string[]): string[] {
  const raw = options?.[key];
  return raw === undefined ? [...fallback] : [...new Set(optionList(raw).flatMap((line) => line.split(/[^A-Za-z0-9-]+/)).filter(Boolean))];
}

/** Escreve um valor em dinheiro, como em `esp32_board_deck.rs`. */
export function money(value: number, currency: string): string {
  const digits = value < 0.01 ? 6 : value < 1 ? 4 : 2;
  const [whole, cents] = value.toFixed(digits).split(".");
  return `${SIGNS[currency] ?? currency} ${whole.replace(/\B(?=(\d{3})+$)/g, ".")},${cents}`;
}

/** Escreve a variação com sinal e uma casa decimal. */
export function percentChange(value: number): string {
  const tenths = Math.round(Math.abs(value) * 10);
  return `${value < 0 && tenths > 0 ? "-" : "+"}${(tenths / 10).toFixed(1).replace(".", ",")}%`;
}

/** Linha de cotação pronta para o Painel, o Companion e a placa. */
export interface WebQuote {
  code: string;
  name: string;
  price: string;
  change: number | null;
  history: number[];
}

/** Cotações de Câmbio: o preço de cada moeda na moeda de referência do cartão. */
export function exchangeQuotes(options: Record<string, string> | undefined, web: Partial<GadgetsWebData>): WebQuote[] {
  const base = option(options, "base").toUpperCase() || "BRL";
  const reference = web.rates?.[base];
  if (!reference?.length) return [];
  return codes(options, "symbols", ["USD", "EUR", "GBP"]).map((code) => code.toUpperCase()).flatMap((code) => {
    const series = web.rates?.[code];
    if (!series?.length) return [];
    const count = Math.min(series.length, reference.length);
    const history = Array.from({ length: count }, (_, index) => reference[reference.length - count + index] / series[series.length - count + index]);
    const now = history[count - 1];
    return [{ code, name: "", price: money(now, base), change: count > 1 ? (now / history[count - 2] - 1) * 100 : 0, history }];
  });
}

/** Preços de Cripto na ordem escolhida no cartão. */
export function cryptoQuotes(options: Record<string, string> | undefined, web: Partial<GadgetsWebData>): WebQuote[] {
  const currency = ["usd", "eur"].includes(option(options, "currency")) ? option(options, "currency") : "brl";
  return codes(options, "coins", ["bitcoin", "ethereum", "solana"]).flatMap((id) => {
    const coin = web.coins?.find((item) => item.id === id.toLowerCase() && item.currency === currency);
    return coin ? [{ code: coin.symbol, name: coin.name, price: money(coin.price, currency.toUpperCase()), change: coin.changePercent ?? null, history: coin.history }] : [];
  });
}

/** Endereços dos feeds do cartão, gravados como `Nome | https://...` ou só o endereço, com o nome escolhido. */
export function cardFeeds(options: Record<string, string> | undefined): Map<string, string> {
  return new Map(optionList(options?.feeds).map((line) => line.trim()).filter(Boolean).map((line): [string, string] => {
    const cut = line.lastIndexOf("|");
    return [line.slice(cut + 1).trim(), cut < 0 ? "" : line.slice(0, cut).trim()];
    // Um site que ainda não tem endereço não conta.
  }).filter(([url]) => /^https:\/\//i.test(url)));
}

/** Artigo com o nome do feed de origem. */
type SourcedArticle = GadgetsWebArticle & { source: string };

/** Artigos do cartão: a primeira página do Hacker News, na ordem escolhida, ou os feeds, do mais novo ao mais antigo. */
export function webArticles(widget: Pick<WebWidget, "type" | "options">, web: Partial<GadgetsWebData>): SourcedArticle[] {
  if (widget.type === "hackernews") {
    const stories = (web.stories ?? []).map((item) => ({ ...item, source: "" }));
    // A primeira página já vem da mais votada à menos votada.
    return option(widget.options, "order") === "new" ? stories.sort((a, b) => b.epoch - a.epoch) : stories;
  }
  const chosen = cardFeeds(widget.options);
  return (web.feeds ?? []).filter((feed) => chosen.has(feed.url))
    .flatMap((feed) => feed.items.map((item) => ({ ...item, source: chosen.get(feed.url) || feed.title })))
    .sort((a, b) => b.epoch - a.epoch);
}

/** Estado da consulta usada pelo cartão. Nos feeds, um que respondeu basta. */
export function webStatus(widget: Pick<WebWidget, "type" | "options">, web: Partial<GadgetsWebData>): string {
  if (widget.type === "exchange") return web.ratesStatus ?? "";
  if (widget.type === "crypto") return web.coinsStatus ?? "";
  if (widget.type === "hackernews") return web.storiesStatus ?? "";
  const chosen = cardFeeds(widget.options);
  const states = (web.feeds ?? []).filter((feed) => chosen.has(feed.url)).map((feed) => feed.status);
  return states.find((state) => state === "ready") ?? states[0] ?? "";
}

/** Desenha a tendência na escala dos próprios valores. */
function trend(history: readonly number[], color: string): string {
  const low = Math.min(...history);
  const span = Math.max(...history) - low;
  return history.length > 1 ? buildSparkSvg([{ color, points: history.map((value) => (span > 0 ? 0.1 + ((value - low) / span) * 0.8 : 0.5)) }]) : "";
}

/** Monta um cartão com dados da internet.
 * @param widget Cartão ou camada (entrada).
 * @param web Dados recebidos pelo PC (entrada).
 * @param ns Prefixo das classes da interface (entrada).
 * @param escape Escapa texto para HTML e atributos (entrada).
 * @param nowMs Hora atual usada na idade das notícias (entrada).
 * @returns HTML do cartão, ou `null` quando o tipo não pertence a este módulo.
 */
export function renderPanelWeb(
  widget: WebWidget,
  web: Partial<GadgetsWebData> | undefined,
  ns: "tm" | "gh-lp",
  escape: Escape,
  nowMs = Date.now(),
): string | null {
  if (!Object.hasOwn(HEADS, widget.type)) return null;
  const { options } = widget;
  const data = web ?? {};
  const [defaultTitle, color] = HEADS[widget.type];
  const status = webStatus(widget, data);
  const message = (text: string): string => `<span class="${ns}-stat-sub">${escape(text)}</span>`;
  const card = (note: string, body: string): string => `<div class="tk-tele tk-aud">
    <div class="tk-tele-head"><span class="${ns}-stat-lbl" style="color:${color};">${escape(option(options, "title") || defaultTitle)}</span>
      <span class="tk-tele-note">${escape(status === "error" ? "Sem atualizar" : note)}</span></div>${body}</div>`;
  const waiting = (): string => card("", message(status === "error" ? "A internet não respondeu. Nova tentativa em alguns minutos."
    : status === "ready" ? "Nada encontrado. Confira as opções do cartão." : status === "loading" ? "Buscando os dados." : "Salve a página para buscar os dados."));

  if (widget.type === "exchange" || widget.type === "crypto") {
    const quotes = widget.type === "exchange" ? exchangeQuotes(options, data) : cryptoQuotes(options, data);
    if (!quotes.length) return waiting();
    const day = /^\d{4}-(\d{2})-(\d{2})$/.exec(data.ratesDate ?? "");
    return card(widget.type === "crypto" ? "CoinGecko" : day ? `BCE · ${day[2]}/${day[1]}` : "BCE", `<div class="tk-aud-list tk-quotes">${quotes.map((quote) => {
      const tone = (quote.change ?? 0) < 0 ? DOWN : UP;
      return `<div class="tk-quote"><span><strong>${escape(quote.code)}</strong>${quote.name ? `<small>${escape(quote.name)}</small>` : ""}</span>
        <span class="tk-quote-trend">${trend(quote.history, tone)}</span>
        <span><strong>${escape(quote.price)}</strong>${quote.change === null ? "" : `<small style="color:${tone};">${percentChange(quote.change)}</small>`}</span></div>`;
    }).join("")}</div>`);
  }

  if (widget.type === "feeds" && !cardFeeds(options).size) return card("", message("Escolha os sites nas opções deste cartão."));
  const articles = webArticles(widget, data);
  if (!articles.length) return waiting();
  const open = flag(options, "open", false);
  const lines = Math.max(1, Math.min(3, Number(option(options, "lines")) || 1));
  return card("", `<div class="tk-aud-list tk-news" style="--tk-lines:${lines};">${articles.slice(0, 20).map((item) => {
    const about = [
      ...(item.points != null ? [`${item.points} pontos`] : []),
      ...(item.comments != null ? [`${item.comments} comentários`] : []),
      ...(item.source && flag(options, "showSource", true) ? [item.source] : []),
      ...(item.epoch > 0 && flag(options, "showTime", true) ? [formatRelativeAgePt(item.epoch, Math.round(nowMs / 1000), "há ").replace("há agora", "agora")] : []),
    ].join(" · ");
    const body = `<span>${escape(item.title)}</span>${about ? `<small>${escape(about)}</small>` : ""}`;
    return open && item.url ? `<button type="button" data-pw-deck="${escape(JSON.stringify({ kind: "open_article", widgetId: widget.id, url: item.url }))}">${body}</button>` : `<div>${body}</div>`;
  }).join("")}</div>`);
}
