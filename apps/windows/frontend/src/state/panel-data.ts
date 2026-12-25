import { buildAiQuotaRingSvg } from "./ai-quotas.js";
import { renderCalendarMonthWidgetInnerHtml } from "./calendar-weather.js";
import type { GadgetsNotificationItem, GadgetsWebhookValue } from "./gadgets-hub.js";
import { cardNotices } from "./panel-choices.js";

/** Valor recebido por `POST /api/push/<chave>`. */
export type PushedValue = Pick<GadgetsWebhookValue, "key" | "valueDisplay" | "unit" | "sub" | "level" | "updatedAt">;

/** Uso do microfone e da câmera lido no Windows. */
export interface CaptureReadings {
  micAvailable?: boolean;
  micInUse?: boolean;
  micMuted?: boolean;
  micName?: string;
  cameraInUse?: boolean;
}

/** Leituras dos cartões de hora, avisos e captura. */
export interface PanelDataState {
  pushed: readonly PushedValue[];
  notifications: readonly GadgetsNotificationItem[];
  capture: CaptureReadings;
}

/** Cartão salvo ou camada do Smart Stack. */
interface DataWidget {
  id: string;
  type: string;
  w: number;
  h: number;
  options?: Record<string, string>;
}

type Escape = (value: string) => string;

/** Tipos montados por este módulo. */
const TYPES: readonly string[] = ["calendar", "wordclock", "push", "inbox", "onair", "meeting-status"];

const MINT = "#2ee0b6";
const BLUE = "#58a6ff";
const AMBER = "#f4a83e";
const RED = "#e84a58";
const GRAY = "#8a94a3";

const HOURS = ["", "uma", "duas", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze"];
const UNITS = ["", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze", "catorze",
  "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"];
const TENS = ["", "", "vinte", "trinta", "quarenta", "cinquenta"];

/** Texto da opção `key`, sem espaços nas pontas. */
const option = (options: Record<string, string> | undefined, key: string): string => options?.[key]?.trim() ?? "";

/** Lê uma opção liga/desliga, com `fallback` quando não há valor salvo. */
function flag(options: Record<string, string> | undefined, key: string, fallback: boolean): boolean {
  const raw = option(options, key).toLowerCase();
  return raw === "" ? fallback : raw !== "false" && raw !== "0";
}

/** Escreve um número de 1 a 59. */
const numberWords = (value: number): string => (value < 20 ? UNITS[value]
  : `${TENS[Math.floor(value / 10)]}${value % 10 ? ` e ${UNITS[value % 10]}` : ""}`);

/** Escreve a hora por extenso, como em `esp32_board_deck.rs`.
 * @param total Minutos desde a meia-noite (entrada).
 * @param roundFive Arredonda aos cinco minutos mais próximos (entrada).
 */
export function spokenTime(total: number, roundFive: boolean): string {
  const minutes = roundFive ? (Math.floor((total + 2) / 5) * 5) % 1440 : total;
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  const name = (h: number): string => (h % 12 === 0 ? (h % 24 === 0 ? "meia-noite" : "meio-dia") : HOURS[h % 12]);
  if (minute === 0) return hour % 12 === 0 ? name(hour) : `${name(hour)} em ponto`;
  if (minute === 30) return `${name(hour)} e meia`;
  // Depois da meia hora, o modo arredondado diz quanto falta: "onze menos vinte".
  return roundFive && minute > 30 ? `${name(hour + 1)} menos ${numberWords(60 - minute)}` : `${name(hour)} e ${numberWords(minute)}`;
}

/** Período do dia para `total` minutos desde a meia-noite. */
export function dayPeriod(total: number): string {
  const hour = Math.floor(total / 60);
  return hour <= 5 ? "Madrugada" : hour <= 11 ? "Manhã" : hour <= 17 ? "Tarde" : "Noite";
}

/** Valor enviado escolhido no cartão. Sem chave, usa o mais recente e ignora a bateria que o celular envia sozinho.
 * @param options Opções do cartão (entrada).
 * @param pushed Valores recebidos, do mais recente ao mais antigo (entrada).
 */
export function chosenPush<T extends { key: string }>(options: Record<string, string> | undefined, pushed: readonly T[]): T | undefined {
  const key = option(options, "key");
  const found = pushed.find((item) => item.key === key);
  // "my-value" era só o exemplo do catálogo e ficou gravado em cartões antigos.
  return found ?? (!key || key === "my-value" ? pushed.find((item) => item.key !== "phone_battery") : undefined);
}

/** Motivo que acende No ar, ou `null` quando nada está em uso.
 * @param options Opções do cartão (entrada).
 * @param capture Uso do microfone e da câmera (entrada).
 * @param pushed Valores recebidos (entrada).
 */
export function onAirReason(
  options: Record<string, string> | undefined,
  capture: CaptureReadings,
  pushed: ReadonlyArray<Pick<PushedValue, "key" | "valueDisplay">>,
): string | null {
  const source = option(options, "source") || "both";
  if (capture.cameraInUse && (source === "both" || source === "camera")) return "Câmera em uso";
  if (capture.micInUse && (source === "both" || source === "mic")) return "Microfone em uso";
  const key = options?.key === undefined ? "onair" : option(options, "key");
  const value = key ? pushed.find((item) => item.key === key)?.valueDisplay.trim().toLowerCase() : undefined;
  return value && !["0", "false", "off", "no", "não", "nao"].includes(value) ? "Valor enviado ativo" : null;
}

/** Estado do microfone em poucas palavras. */
export function micState(capture: CaptureReadings): string {
  return capture.micAvailable === false ? "Sem microfone" : capture.micMuted ? "Mudo" : capture.micInUse ? "Em uso" : "Livre";
}

/** Monta um cartão de hora, aviso ou captura.
 * @param widget Cartão ou camada (entrada).
 * @param state Leituras do host (entrada).
 * @param ready Informa se o coletor já concluiu uma leitura (entrada).
 * @param ns Prefixo das classes da interface (entrada).
 * @param escape Escapa texto para HTML e atributos (entrada).
 * @param now Hora local usada no calendário e no relógio (entrada).
 * @returns HTML do cartão, ou `null` quando o tipo não pertence a este módulo.
 */
export function renderPanelData(
  widget: DataWidget,
  state: PanelDataState,
  ready: boolean,
  ns: "tm" | "gh-lp",
  escape: Escape,
  now = new Date(),
): string | null {
  if (!TYPES.includes(widget.type)) return null;
  const { options } = widget;
  const sub = (text: string): string => `<span class="${ns}-stat-sub">${escape(text)}</span>`;
  const big = (text: string, tone = "#eef2f6"): string => `<strong class="tk-status-value" style="color:${tone};">${escape(text)}</strong>`;
  const card = (title: string, note: string, body: string, tone: string): string => `<div class="tk-tele tk-aud">
    <div class="tk-tele-head"><span class="${ns}-stat-lbl" style="color:${tone};">${escape(title)}</span>
      ${note ? `<span class="tk-tele-note">${escape(note)}</span>` : ""}</div>${body}</div>`;

  switch (widget.type) {
    case "calendar":
      return renderCalendarMonthWidgetInnerHtml(now, widget.h <= 3, {
        startMonday: flag(options, "startMonday", true), showTodayBadge: flag(options, "showTodayBadge", true),
      });
    case "wordclock": {
      const total = now.getHours() * 60 + now.getMinutes();
      const spoken = spokenTime(total, flag(options, "roundFive", true));
      return `<div class="tk-tele tk-aud tk-words">${flag(options, "showPeriod", true) ? `<span class="${ns}-stat-lbl" style="color:#e2bd83;">${dayPeriod(total)}</span>` : ""}
        <strong>${escape(spoken.charAt(0).toUpperCase() + spoken.slice(1))}</strong></div>`;
    }
    case "push": {
      const item = chosenPush(options, state.pushed);
      const key = option(options, "key");
      const title = option(options, "title") || item?.key || (key && key !== "my-value" ? key : "Valor enviado");
      if (!item) return card(title, "", `${big("--")}${sub(key && key !== "my-value" ? `Aguardando envio para ${key}. O endereço fica em Webhooks, no Painel do PC.` : "Aguardando um envio. O endereço fica em Webhooks, no Painel do PC.")}`, MINT);
      const tone = item.level === "error" ? RED : item.level === "warn" ? AMBER : MINT;
      const unit = option(options, "unit") || item.unit;
      const text = `${item.valueDisplay}${unit ? (unit === "%" ? unit : ` ${unit}`) : ""}`;
      const amount = Number(item.valueDisplay.trim().replace(",", "."));
      const numeric = item.valueDisplay.trim() !== "" && Number.isFinite(amount);
      const style = option(options, "style") || "auto";
      const min = Number(option(options, "min") || 0);
      const max = Number(option(options, "max") || 100);
      if (numeric && max > min && (style === "gauge" || (style === "auto" && unit === "%"))) {
        const filled = ((amount - min) / (max - min)) * 100;
        return card(title, "", `<div class="tk-push-ring">${buildAiQuotaRingSvg(filled, text, tone, -1, 78)}</div>${sub(item.sub || item.updatedAt)}`, tone);
      }
      if (style === "text") return card(title, "", `<p class="tk-push-text">${escape(text)}</p>${item.sub ? sub(item.sub) : ""}`, tone);
      return card(title, "", `${big(text, item.level === "error" || item.level === "warn" ? tone : undefined)}${sub(item.sub || item.updatedAt)}`, tone);
    }
    case "inbox": {
      const items = cardNotices(options, state.notifications);
      return card("Notificações", items.length ? String(items.length) : "", items.length ? `<div class="tk-aud-list">${items.map((item) => {
        const tone = item.level === "error" ? RED : item.level === "warn" ? AMBER : item.level === "ok" ? MINT : BLUE;
        return `<div class="tk-status-row"><i style="background:${tone}; border-color:${tone};"></i><span>${escape(item.title)}<small>${escape(item.text)}</small></span>
          <small>${escape(item.at.slice(0, 5))}</small></div>`;
      }).join("")}</div>` : sub(state.notifications.length ? "Nenhum aviso dentro do que este cartão mostra."
        : "Nenhum aviso recebido. Eles chegam por Webhooks e pelas Regras, no Painel do PC."), AMBER);
    }
    case "onair": {
      const reason = onAirReason(options, state.capture, state.pushed);
      if (!ready && !reason) return card("No ar", "", `${big("--")}${sub("Aguardando leitura do Windows")}`, GRAY);
      return `<div class="tk-onair${reason ? " is-live" : ""}">${card("No ar", "", `${big(reason ? option(options, "text") || "ON AIR" : "Livre", reason ? RED : undefined)}
        ${sub(reason ?? "Nada em uso")}`, reason ? RED : MINT)}</div>`;
    }
    default: {
      const { capture } = state;
      const live = Boolean(capture.micInUse || capture.cameraInUse);
      const row = (name: string, value: string, tone: string): string => `<div class="tk-status-row"><i style="background:${tone}; border-color:${tone};"></i>
        <span>${name}</span><small>${escape(value)}</small></div>`;
      if (!ready) return card(option(options, "title") || "Status da reunião", "", sub("Aguardando leitura do Windows"), BLUE);
      return card(option(options, "title") || "Status da reunião", live ? "Em chamada" : "Livre", `<div class="tk-aud-list">
        ${row("Microfone", micState(capture), capture.micMuted ? AMBER : capture.micInUse ? RED : GRAY)}
        ${row("Câmera", capture.cameraInUse ? "Em uso" : "Livre", capture.cameraInUse ? RED : GRAY)}</div>
        ${capture.micName ? sub(capture.micName) : ""}`, live ? RED : BLUE);
    }
  }
}
