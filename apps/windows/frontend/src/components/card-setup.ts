import { chosenAiProviders } from "../state/ai-quotas.js";
import { weatherStatusText } from "../state/calendar-weather.js";
import type { GadgetsHubSnapshot, GadgetsWidgetPlacement } from "../state/gadgets-hub.js";
import { controlShortcuts } from "../state/panel-control.js";
import { chosenPush } from "../state/panel-data.js";
import { isPlaylistShortcut } from "../state/panel-widgets.js";
import { escapeHubHtml } from "./gadgets-hub-live-preview.js";

/** Telas das configurações do Painel que um cartão pode abrir. */
export type SettingsScreen = "ai" | "weather" | "permissions" | "shortcuts" | "rules" | "webhooks" | "calendars" | "services";

/** O que um cartão usa de fora das próprias opções e onde isso se ajusta. */
export interface CardSetup {
  /** Situação de agora, em uma frase. */
  text: string;
  /** `ok` já funciona; `missing` falta algo para o cartão ter dados; `info` só diz de onde eles vêm. */
  tone: "ok" | "missing" | "info";
  /** Nome do botão. */
  button: string;
  screen: SettingsScreen;
  /** `true` quando as opções do cartão no celular e na placa já trazem este mesmo ajuste. */
  boxed?: boolean;
}

/** Tipos de atalho que cada cartão aceita, para o aviso dizer qual cadastrar. */
const SHORTCUT_KINDS: Readonly<Record<string, string>> = {
  shortcuts: "qualquer atalho", button: "qualquer atalho", "app-dock": "programas e sites", hotkeys: "teclas e comandos",
  "macro-pad": "teclas e comandos", "project-launcher": "programas e projetos", playlists: "links de playlists",
};

/** Permissão do PC que cada cartão pede, e se ele também tem uma permissão própria nas opções. */
const PERMISSIONS: Readonly<Record<string, { key: "allowProcessKillOptIn" | "allowPowerOptIn" | "allowTrackpadOptIn"; what: string; own?: boolean }>> = {
  processes: { key: "allowProcessKillOptIn", what: "fechar programas" },
  "system-keys": { key: "allowPowerOptIn", what: "bloquear e apagar as telas" },
  "power-controls": { key: "allowPowerOptIn", what: "suspender, reiniciar e desligar" },
  "power-plans": { key: "allowPowerOptIn", what: "trocar o plano de energia" },
  trackpad: { key: "allowTrackpadOptIn", what: "usar o mouse", own: true },
  dictate: { key: "allowTrackpadOptIn", what: "ditar", own: true },
};

const PROVIDERS = ["claude", "codex", "chatgpt", "antigravity"] as const;
const PROVIDER_NAMES: Readonly<Record<string, string>> = { claude: "Claude", codex: "Codex", chatgpt: "ChatGPT", antigravity: "Antigravity" };

/** Junta nomes em uma frase ("Claude, Codex e ChatGPT"). @param names Nomes. */
function listNames(names: readonly string[]): string {
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`;
}

/** Situação dos atalhos de um cartão. @param widget Cartão. @param snapshot Rascunho do Painel. */
function shortcutSetup(widget: Pick<GadgetsWidgetPlacement, "type" | "options">, snapshot: GadgetsHubSnapshot): CardSetup {
  const all = snapshot.config.shortcuts;
  const usable = widget.type === "playlists" ? all.filter(isPlaylistShortcut) : controlShortcuts({ type: widget.type, options: {} }, all);
  const kinds = SHORTCUT_KINDS[widget.type] ?? "atalhos";
  if (!all.length) return { text: "Nenhum atalho cadastrado ainda.", tone: "missing", button: "Cadastrar atalho", screen: "shortcuts" };
  if (!usable.length) return { text: `Nenhum atalho serve para este cartão. Ele usa ${kinds}.`, tone: "missing", button: "Cadastrar atalho", screen: "shortcuts" };
  const total = widget.type === "button" ? all.length : usable.length;
  return { text: `${total} ${total === 1 ? "atalho cadastrado serve" : "atalhos cadastrados servem"} para este cartão.`, tone: "ok", button: "Abrir Atalhos", screen: "shortcuts" };
}

/** Situação dos provedores de IA de um cartão de cotas. @param widget Cartão. @param snapshot Rascunho do Painel. */
function quotaSetup(widget: Pick<GadgetsWidgetPlacement, "type" | "options">, snapshot: GadgetsHubSnapshot): CardSetup {
  const ai = snapshot.config.general.ai;
  const chosen = chosenAiProviders(widget.type === "quotaring" ? widget.options?.provider : widget.options?.providers);
  const wanted = PROVIDERS.filter((id) => !chosen.length || chosen.includes(id));
  const on = wanted.filter((id) => ai?.[`${id}Enabled`] ?? true);
  // O anel mostra um provedor só; sem escolha salva, vale o primeiro ligado.
  const enabled = widget.type === "quotaring" && !chosen.length ? on.slice(0, 1) : on;
  if (!enabled.length) return { text: "Os provedores deste cartão estão desligados.", tone: "missing", button: "Ligar em IA & Hooks", screen: "ai" };
  const quotas = snapshot.liveSignals.aiQuotas ?? [];
  const ready = enabled.filter((id) => quotas.some((item) => item.provider === id && item.status === "ready"));
  const names = (ids: readonly string[]): string => listNames(ids.map((id) => PROVIDER_NAMES[id] ?? id));
  if (ready.length === enabled.length) return { text: `Com dados: ${names(ready)}.`, tone: "ok", button: "Abrir IA & Hooks", screen: "ai" };
  const waiting = enabled.filter((id) => !ready.includes(id));
  const note = quotas.find((item) => waiting.includes(item.provider as (typeof PROVIDERS)[number]) && item.statusNote)?.statusNote;
  const text = `Sem dados: ${names(waiting)}.${note ? ` ${note}.` : ""}`.replace(/\.\.$/, ".");
  const tone = ready.length ? "info" : "missing";
  // O Claude se liga com um botão em Conexões. Os outros só precisam do programa aberto e com a conta.
  return waiting.includes("claude") ? { text, tone, button: "Ligar em Conexões", screen: "services" } : { text, tone, button: "Abrir IA & Hooks", screen: "ai" };
}

/** Situação da conta do GitHub. @param snapshot Rascunho do Painel. */
function githubSetup(snapshot: GadgetsHubSnapshot): CardSetup {
  const github = snapshot.liveSignals.githubSummary;
  const base = { button: "Abrir IA & Hooks", screen: "ai" as const };
  if (!(snapshot.config.general.ai?.githubEnabled ?? true)) return { text: "O GitHub está desligado.", tone: "missing", button: "Ligar em IA & Hooks", screen: "ai" };
  if (github?.status === "ready" || github?.status === "ok") return { text: `Conectado como @${github.handle}.`, tone: "ok", ...base };
  if (github?.status === "needs_auth" || github?.statusNote.includes("não encontrado")) return { text: "Falta ligar a sua conta do GitHub.", tone: "missing", button: "Ligar o GitHub", screen: "services" };
  return { text: github?.statusNote ? `${github.statusNote}.`.replace(/\.+$/, ".") : "Consultando o GitHub.", tone: "info", ...base };
}

/**
 * Diz de onde vêm os dados de um cartão quando o ajuste fica fora das opções dele, e o que falta.
 * @param widget Cartão, com as opções em edição.
 * @param snapshot Rascunho do Painel, com as leituras ao vivo.
 * @returns `null` quando tudo o que o cartão usa está nas próprias opções.
 */
export function cardSetup(widget: Pick<GadgetsWidgetPlacement, "type" | "options">, snapshot: GadgetsHubSnapshot): CardSetup | null {
  if (SHORTCUT_KINDS[widget.type]) return shortcutSetup(widget, snapshot);
  const permission = PERMISSIONS[widget.type];
  if (permission) {
    if (!snapshot.config.general[permission.key]) {
      return { text: `Falta a permissão para ${permission.what}.`, tone: "missing", button: "Abrir permissões", screen: "permissions" };
    }
    if (permission.own && widget.options?.control?.trim().toLowerCase() !== "true") {
      return { text: "Permissão do PC ligada. Falta ligar a deste cartão, nas opções.", tone: "missing", button: "Ver permissões", screen: "permissions" };
    }
    return { text: `Permissão ligada para ${permission.what}.`, tone: "ok", button: "Ver permissões", screen: "permissions" };
  }
  switch (widget.type) {
    case "quotas":
    case "codexbar":
    case "quotaring":
      return quotaSetup(widget, snapshot);
    case "sessions": {
      const hooks = (snapshot.liveSignals.aiHooks ?? []).filter((item) => item.installed).map((item) => item.providerLabel);
      return hooks.length
        ? { text: `Acompanhando ao vivo: ${listNames(hooks)}.`, tone: "ok", button: "Abrir IA & Hooks", screen: "ai" }
        : { text: "Falta ligar o acompanhamento ao vivo dos seus programas de IA.", tone: "missing", button: "Ligar em IA & Hooks", screen: "ai" };
    }
    case "github":
    case "workflow-runner":
      return githubSetup(snapshot);
    case "weather":
    case "forecast":
    case "sun":
    case "air": {
      const sig = snapshot.liveSignals;
      return {
        text: `${weatherStatusText(sig, snapshot.config.general.weather.temperatureUnit)}.`, tone: sig.weatherTempC != null ? "ok" : sig.weatherErrorCode ? "missing" : "info",
        button: "Ajustar o clima", screen: "weather", boxed: true,
      };
    }
    case "agenda":
    case "nextup": {
      // A lista só vem na leitura ao vivo quando um cartão salvo usa a agenda.
      const calendars = snapshot.liveSignals.calls?.agenda?.calendars ?? [];
      const failed = calendars.filter((item) => item.status === "error").map((item) => item.name);
      const base = { button: "Ligar a agenda", screen: "calendars" as const, boxed: true };
      if (failed.length) return { text: `Não foi possível ler: ${listNames(failed)}.`, tone: "missing", ...base };
      return calendars.length
        ? { text: `${calendars.length === 1 ? "Calendário ligado" : "Calendários ligados"}: ${listNames(calendars.map((item) => item.name))}.`, tone: "ok", ...base }
        : { text: "Os compromissos vêm da sua conta do Google ou da Microsoft.", tone: "info", ...base };
    }
    case "rules": {
      const rules = snapshot.config.rules;
      const on = rules.filter((rule) => rule.enabled).length;
      return rules.length
        ? { text: `${rules.length} ${rules.length === 1 ? "regra criada" : "regras criadas"}, ${on} ${on === 1 ? "ligada" : "ligadas"}.`, tone: on ? "ok" : "info", button: "Abrir Regras", screen: "rules" }
        : { text: "Nenhuma regra criada ainda.", tone: "missing", button: "Criar regra", screen: "rules" };
    }
    case "push": {
      const key = widget.options?.key?.trim() ?? "";
      const named = key && key !== "my-value";
      const found = chosenPush(widget.options, snapshot.webhooks);
      return found
        ? { text: `Recebendo “${found.key}”.`, tone: "ok", button: "Abrir Webhooks", screen: "webhooks" }
        : { text: named ? `Nada chegou ainda em “${key}”.` : "Nenhum valor recebido ainda.", tone: "missing", button: "Ver o endereço em Webhooks", screen: "webhooks" };
    }
    case "inbox": {
      const total = snapshot.notifications.length;
      return {
        text: `${total ? `${total} ${total === 1 ? "aviso recebido" : "avisos recebidos"}. ` : ""}Os avisos chegam por Webhooks ou por uma regra que avisa.`,
        tone: total ? "ok" : "info", button: "Abrir Webhooks", screen: "webhooks",
      };
    }
    case "onair":
      return widget.options?.source === "push"
        ? { text: "Acende com um valor enviado de fora.", tone: "info", button: "Ver o endereço em Webhooks", screen: "webhooks" }
        : null;
    default:
      return null;
  }
}

/** Opções de cartão lidas por `cardSetup`. */
const USED_OPTIONS = ["control", "key", "provider", "providers", "source"] as const;

/**
 * Faixa com a situação do cartão e o botão que abre a tela certa. O clique é tratado pelo Painel, por `data-gh-open-settings`.
 * @param widget Cartão, com as opções em edição.
 * @param snapshot Rascunho do Painel, com as leituras ao vivo.
 * @param withBoxed Mostra também o ajuste que já aparece nas opções, para os destinos do computador, que não têm essas opções.
 * @returns HTML da faixa, ou vazio.
 */
export function renderCardSetupHtml(widget: Pick<GadgetsWidgetPlacement, "type" | "options">, snapshot: GadgetsHubSnapshot, withBoxed = false): string {
  const setup = cardSetup(widget, snapshot);
  if (!setup || (setup.boxed && !withBoxed)) return "";
  // Guarda só as opções que a situação consulta, para a faixa se atualizar sem refazer a tela.
  const options = Object.fromEntries(USED_OPTIONS.flatMap((key) => (widget.options?.[key] === undefined ? [] : [[key, widget.options[key]]])));
  return `
    <div class="gh-setup is-${setup.tone}" data-gh-setup="${escapeHubHtml(JSON.stringify({ type: widget.type, options, withBoxed }))}">
      <span>${escapeHubHtml(setup.text)}</span>
      <button type="button" class="gh-btn is-sm" data-gh-open-settings="${setup.screen}">${escapeHubHtml(setup.button)}</button>
    </div>`;
}

/**
 * Atualiza as faixas que já estão na tela, sem mexer no resto: a conta que respondeu ou a opção que acabou de mudar.
 * @param root Raiz do Painel.
 * @param snapshot Rascunho do Painel, com as leituras ao vivo.
 * @param edited Cartão que está sendo editado, com as opções de agora.
 */
export function syncCardSetups(root: ParentNode, snapshot: GadgetsHubSnapshot, edited?: Pick<GadgetsWidgetPlacement, "type" | "options">): void {
  for (const strip of root.querySelectorAll<HTMLElement>("[data-gh-setup]")) {
    let saved: { type: string; options: Record<string, string>; withBoxed: boolean };
    try {
      saved = JSON.parse(strip.dataset.ghSetup ?? "") as typeof saved;
    } catch {
      continue;
    }
    const holder = document.createElement("template");
    holder.innerHTML = renderCardSetupHtml(edited?.type === saved.type ? edited : saved, snapshot, saved.withBoxed).trim();
    const next = holder.content.firstElementChild;
    if (next && next.outerHTML !== strip.outerHTML) strip.replaceWith(next);
  }
}
