import { getGadgetsConnections, testGadgetsConnection } from "../services/gadgets-hub.js";
import { weatherStatusText } from "../state/calendar-weather.js";
import {
  makeDefaultAiConfig,
  type GadgetsConnection,
  type GadgetsGeneralConfig,
  type GadgetsHubSnapshot,
  type GadgetsPersistedConfig,
  type GadgetsWidgetPlacement,
} from "../state/gadgets-hub.js";
import { GADGETS_WIDGET_CATALOG, type GadgetsCatalogItem } from "../state/gadgets-hub-catalog.js";
import { parseStackWidgetList } from "../state/panel-stack.js";
import { escapeHubHtml } from "./gadgets-hub-live-preview.js";
import { serviceBox } from "./service-box.js";
import { bindWidgetOptionsEditorEvents, CONNECTION_CHANGED_EVENT, renderWidgetOptionsEditorHtml } from "./gadgets-widget-options.js";

/** Linha da aba Conexões. As opções de conta vêm do catálogo, então a caixa é a mesma dos cartões. */
interface ConnectionRow {
  /** Código usado pelo PC. */
  id: string;
  name: string;
  /** Tipo de opção do catálogo que monta a caixa. */
  option: string;
  /** Textos próprios para algumas situações. */
  notes?: Readonly<Record<string, string>>;
}

const ROWS: readonly ConnectionRow[] = [
  { id: "weather", name: "Clima", option: "weather-link" },
  { id: "calendars", name: "Calendários", option: "calendar-links" },
  { id: "obs", name: "OBS", option: "obs-link", notes: { auth: "Senha recusada", closed: "OBS fechado" } },
  { id: "discord", name: "Discord", option: "discord-link", notes: { closed: "Discord fechado", waiting: "Autorize no Discord" } },
  { id: "spotify", name: "Spotify", option: "spotify-link", notes: { auth: "Autorize de novo" } },
  { id: "plex", name: "Plex", option: "plex-link", notes: { auth: "Entre de novo" } },
  { id: "steam", name: "Amigos da Steam", option: "steam-link", notes: { auth: "Chave recusada" } },
  { id: "ha", name: "Home Assistant", option: "ha-link", notes: { auth: "Token recusado" } },
  { id: "cameras", name: "Câmeras", option: "camera" },
];

/** Situações comuns a todas as contas. */
const NOTES: Readonly<Record<string, string>> = {
  ready: "Conectado", saved: "Guardado", off: "Não conectado", auth: "Recusado", closed: "Fechado", denied: "Autorização recusada",
  waiting: "Aguardando você", connecting: "Conectando", loading: "Conectando", premium: "Conta sem Premium",
  private: "Lista de amigos privada", partial: "Parte sem resposta", error: "Sem resposta", vault: "Cofre sem resposta",
};

/** O que esta aba lembra enquanto o Painel está aberto. */
export interface ConnectionsUiState {
  /** O que o PC tem guardado. Vazio até a primeira resposta. */
  items: GadgetsConnection[];
  /** Resultado do último teste de cada conta. */
  tests: Record<string, GadgetsConnection>;
  /** Linha aberta. */
  open: string;
}

/** Estado inicial da aba. */
export function makeConnectionsUiState(): ConnectionsUiState {
  return { items: [], tests: {}, open: "" };
}

/** Procura no catálogo a opção que monta a caixa de uma conta. */
function optionFor(row: ConnectionRow): GadgetsCatalogItem["options"][number] | undefined {
  for (const item of GADGETS_WIDGET_CATALOG) {
    const found = item.options.find((option) => option.type === row.option);
    if (found) return found;
  }
  return undefined;
}

/** Conta os cartões salvos que usam uma conta, no celular, na placa e dentro das pilhas.
 * @param config Configuração salva (entrada).
 * @param row Conta consultada (entrada).
 */
function countCards(config: GadgetsPersistedConfig, row: ConnectionRow): number {
  const types = new Set(GADGETS_WIDGET_CATALOG.filter((item) => item.options.some((option) => option.type === row.option)).map((item) => item.type));
  let total = 0;
  const cards = [...config.pages.flatMap((page) => page.widgets), ...(config.boardPages ?? []).flatMap((page) => page.boardWidgets ?? [])];
  for (const card of cards) {
    const used = card.type === "stack"
      ? parseStackWidgetList(card.options?.widgets).filter((layer) => layer.enabled).map((layer) => layer.type)
      : [card.type];
    total += used.filter((type) => types.has(type)).length;
  }
  return total;
}

/** Situação que os cartões salvos estão recebendo agora, ou vazio quando nenhum usa a conta. */
function liveState(id: string, snapshot: GadgetsHubSnapshot): string {
  const sig = snapshot.liveSignals;
  const states: Readonly<Record<string, string | undefined>> = {
    obs: sig.obs?.status, discord: sig.calls?.discord?.status, spotify: sig.music?.spotify?.status,
    plex: sig.music?.plex?.status, steam: sig.steamFriends?.status, ha: sig.devices?.haStatus,
  };
  return states[id] ?? "";
}

/** Resume uma conta em um selo e uma frase.
 * @param row Conta mostrada (entrada).
 * @param snapshot Estado atual do Painel (entrada).
 * @param ui Lista do PC e últimos testes (entrada).
 * @param config Configuração salva, usada para contar os cartões (entrada).
 */
export function connectionSummary(
  row: Pick<ConnectionRow, "id"> & Partial<ConnectionRow>, snapshot: GadgetsHubSnapshot, ui: ConnectionsUiState, config: GadgetsPersistedConfig,
): { label: string; tone: "is-w1" | "is-w2" | "is-w3"; detail: string; saved: boolean } {
  const full = ROWS.find((item) => item.id === row.id) ?? (row as ConnectionRow);
  const cards = countCards(config, full);
  const usage = cards ? `${cards} ${cards === 1 ? "cartão salvo usa" : "cartões salvos usam"}` : "Nenhum cartão salvo usa";
  if (full.id === "weather") {
    const sig = snapshot.liveSignals;
    const ready = sig.weatherTempC != null;
    return {
      label: ready ? "Funcionando" : sig.weatherErrorCode ? "Sem dados" : "Buscando", tone: ready ? "is-w1" : sig.weatherErrorCode ? "is-w3" : "is-w2",
      detail: `${weatherStatusText(sig, snapshot.config.general.weather.temperatureUnit)} · ${usage}`, saved: true,
    };
  }
  const item = ui.items.find((known) => known.id === full.id);
  if (!item) return { label: "Consultando", tone: "is-w2", detail: usage, saved: false };
  const saved = item.state === "saved";
  const live = liveState(full.id, snapshot);
  const test = ui.tests[full.id];
  // O cartão em uso sabe a situação deste instante. O teste só vale enquanto ele não informa nada.
  const state = !saved ? (item.state === "error" ? "vault" : "off")
    : live && !["off", "loading", "connecting"].includes(live) ? live : test?.state ?? (live && live !== "off" ? live : "saved");
  const tone = state === "ready" ? "is-w1" : ["saved", "off", "connecting", "loading", "waiting"].includes(state) ? "is-w2" : "is-w3";
  const failed = test && test.state === state && (state === "partial" || state === "error") && test.detail ? `Sem resposta: ${test.detail}` : "";
  const extra = failed || (state === "ready" && test?.detail) || item.detail;
  return { label: full.notes?.[state] ?? NOTES[state] ?? "Sem resposta", tone, detail: [extra, usage].filter(Boolean).join(" · "), saved };
}

/** Permissões do PC que os cartões pedem. Valem depois de salvar.
 * @param general Preferências em edição (entrada).
 */
function renderPermissions(general: GadgetsGeneralConfig): string {
  const items: ReadonlyArray<[keyof GadgetsGeneralConfig, string, string]> = [
    ["allowProcessKillOptIn", "Fechar programas", "Processos"],
    ["allowPowerOptIn", "Bloquear, apagar telas, suspender, reiniciar, desligar e trocar o plano de energia", "Bloqueio e telas, Controles de energia e Planos de energia"],
    ["allowTrackpadOptIn", "Usar o mouse e ditar pelo celular", "Trackpad e Ditado"],
  ];
  return items.map(([key, label, cards]) => `
    <label class="gh-gen-check"><input type="checkbox" data-gh-gen-topbool="${key}" ${general[key] ? "checked" : ""} />
      <span>${label}<small class="gh-conn-sub">${cards}</small></span></label>`).join("");
}

/** Linha dos serviços que se ajustam em Geral › IA & Hooks. */
function renderAiRow(name: string, label: string, tone: string, detail: string): string {
  return `
    <div class="gh-conn-row is-plain">
      <span class="gh-conn-name"><strong>${name}</strong><small class="gh-conn-sub">${escapeHubHtml(detail)}</small></span>
      <span class="gh-wave-pill ${tone}">${escapeHubHtml(label)}</span>
      <button type="button" class="gh-btn is-sm" data-gh-conn-ai>Ajustar</button>
    </div>`;
}

/** Renderiza a aba Conexões: contas, serviços de IA e permissões do PC.
 * @param snapshot Estado em edição do Painel (entrada).
 * @param ui Lista do PC, testes e linha aberta (entrada).
 * @param saved Configuração salva, usada para contar os cartões (entrada).
 */
export function renderConnectionsSectionHtml(snapshot: GadgetsHubSnapshot, ui: ConnectionsUiState, saved: GadgetsPersistedConfig): string {
  const ai = snapshot.config.general.ai ?? makeDefaultAiConfig();
  const github = snapshot.liveSignals.githubSummary;
  const enabled = [ai.claudeEnabled, ai.codexEnabled, ai.chatgptEnabled, ai.antigravityEnabled].filter(Boolean).length;
  const ready = (snapshot.liveSignals.aiQuotas ?? []).filter((item) => item.status === "ready").length;
  const githubReady = ai.githubEnabled && github?.status === "ready";
  const claudeReady = (snapshot.liveSignals.aiQuotas ?? []).some((item) => item.provider === "claude" && (item.status === "ready" || item.status === "stale"));
  return `
    <div class="gh-conn" data-gh-conn-root>
      <section class="gh-card">
        <div><strong>Contas e aparelhos</strong>
          <p class="gh-sc-hint">Cada conta é ligada uma vez e vale para todos os cartões, no celular, na placa e no PC. A mudança vale na hora, sem precisar salvar.</p></div>
        ${ROWS.map((row) => {
          const option = optionFor(row);
          const info = connectionSummary(row, snapshot, ui, saved);
          const widget: GadgetsWidgetPlacement = { id: `conn-${row.id}`, type: "connections", title: "", sub: "", col: 0, row: 0, w: 1, h: 1, options: {} };
          return `
            <details class="gh-conn-item" data-gh-conn="${row.id}" ${ui.open === row.id ? "open" : ""}>
              <summary class="gh-conn-row">
                <span class="gh-conn-open" aria-hidden="true">›</span>
                <span class="gh-conn-name"><strong>${row.name}</strong><small class="gh-conn-sub" data-gh-conn-detail>${escapeHubHtml(info.detail)}</small></span>
                <span class="gh-wave-pill ${info.tone}" data-gh-conn-pill>${escapeHubHtml(info.label)}</span>
                ${row.id === "weather" ? "" : `<button type="button" class="gh-btn is-sm" data-gh-conn-test ${info.saved ? "" : "disabled"}>Testar</button>`}
              </summary>
              <div class="gh-conn-box">${option ? renderWidgetOptionsEditorHtml(widget, { options: [option] }, snapshot) : ""}</div>
            </details>`;
        }).join("")}
      </section>
      <section class="gh-card" data-gh-conn-services>
        <div><strong>GitHub e IA</strong>
          <p class="gh-sc-hint">Usam o acesso dos programas que já estão neste PC. A senha nunca passa pelo Tokibi.</p></div>
        ${renderAiRow("GitHub", !ai.githubEnabled ? "Desligado" : githubReady ? "Conectado" : github?.status === "needs_auth" ? "Falta entrar" : "Sem resposta",
          githubReady ? "is-w1" : ai.githubEnabled ? "is-w3" : "is-w2", githubReady ? github?.handle ?? "" : ai.githubEnabled ? github?.statusNote ?? "" : "GitHub e Workflows ficam sem dados")}
        ${ai.githubEnabled && !githubReady ? '<div class="gh-service" data-gh-service="github"></div>' : ""}
        ${renderAiRow("Provedores de IA", enabled ? `${Math.min(ready, enabled)} de ${enabled} com dados` : "Desligados", ready && enabled ? "is-w1" : "is-w2", "Cotas e sessões do Claude, Codex, ChatGPT e Antigravity")}
        ${ai.claudeEnabled && !claudeReady ? '<div class="gh-service" data-gh-service="claude"></div>' : ""}
      </section>
      <section class="gh-card" data-gh-conn-permissions>
        <div><strong>Permissões do PC</strong>
          <p class="gh-sc-hint">Começam desligadas. Valem depois de salvar.</p></div>
        <div class="gh-dev-optin-list">${renderPermissions(snapshot.config.general)}</div>
      </section>
    </div>`;
}

/** Atualiza selos e frases sem refazer as caixas, para não apagar o que está sendo digitado.
 * @param root Raiz do Painel (entrada).
 * @param snapshot Estado em edição do Painel (entrada).
 * @param ui Lista do PC e últimos testes (entrada).
 * @param saved Configuração salva (entrada).
 */
export function syncConnections(root: ParentNode, snapshot: GadgetsHubSnapshot, ui: ConnectionsUiState, saved: GadgetsPersistedConfig): void {
  for (const box of root.querySelectorAll<HTMLElement>("[data-gh-conn]")) {
    const info = connectionSummary({ id: box.dataset.ghConn ?? "" }, snapshot, ui, saved);
    const pill = box.querySelector<HTMLElement>("[data-gh-conn-pill]");
    const detail = box.querySelector<HTMLElement>("[data-gh-conn-detail]");
    const test = box.querySelector<HTMLButtonElement>("[data-gh-conn-test]");
    if (box.dataset.busy) continue;
    if (pill) {
      pill.className = `gh-wave-pill ${info.tone}`;
      pill.textContent = info.label;
    }
    if (detail) detail.textContent = info.detail;
    if (test) test.disabled = !info.saved;
  }
}

/** Liga os botões da aba e acompanha a lista do PC enquanto ela está na tela.
 * @param root Raiz da aba, criada por `renderConnectionsSectionHtml` (entrada).
 * @param ui Estado da aba (entrada e saída).
 * @param sync Redesenha selos e frases com o estado atual (entrada).
 * @param openAi Abre Geral › IA & Hooks (entrada).
 */
export function bindConnectionsSection(root: HTMLElement, ui: ConnectionsUiState, sync: () => void, openAi: () => void): void {
  let reading = false;
  /** Relê o que o PC tem guardado. */
  const load = async (): Promise<void> => {
    if (reading) return;
    reading = true;
    try {
      ui.items = await getGadgetsConnections();
      // Um resultado antigo não vale para uma conta esquecida.
      for (const item of ui.items) if (item.state !== "saved") delete ui.tests[item.id];
      sync();
    } catch {
      // A lista anterior continua na tela até a próxima leitura.
    } finally {
      reading = false;
    }
  };
  for (const box of root.querySelectorAll<HTMLDetailsElement>("[data-gh-conn]")) {
    const id = box.dataset.ghConn ?? "";
    const row = ROWS.find((item) => item.id === id);
    const option = row && optionFor(row);
    const holder = box.querySelector<HTMLElement>(".gh-conn-box");
    if (option && holder) {
      const widget: GadgetsWidgetPlacement = { id: `conn-${id}`, type: "connections", title: "", sub: "", col: 0, row: 0, w: 1, h: 1, options: {} };
      bindWidgetOptionsEditorEvents(holder, widget, { options: [option] }, () => undefined);
    }
    box.addEventListener("toggle", () => {
      if (box.open) {
        ui.open = id;
        for (const other of root.querySelectorAll<HTMLDetailsElement>("[data-gh-conn][open]")) if (other !== box) other.open = false;
      } else if (ui.open === id) ui.open = "";
    });
    box.addEventListener(CONNECTION_CHANGED_EVENT, () => {
      delete ui.tests[id];
      void load();
    });
    box.querySelector<HTMLButtonElement>("[data-gh-conn-test]")?.addEventListener("click", async (event) => {
      // Dentro do resumo, o clique também abriria a linha.
      event.preventDefault();
      const button = event.currentTarget as HTMLButtonElement;
      const pill = box.querySelector<HTMLElement>("[data-gh-conn-pill]");
      box.dataset.busy = "1";
      button.disabled = true;
      if (pill) {
        pill.className = "gh-wave-pill is-w2";
        pill.textContent = id === "discord" ? "Confirme no Discord, se ele pedir" : "Testando";
      }
      try {
        ui.tests[id] = await testGadgetsConnection(id);
      } catch {
        ui.tests[id] = { id, state: "error", detail: "" };
      }
      delete box.dataset.busy;
      await load();
      sync();
    });
  }
  for (const holder of root.querySelectorAll<HTMLElement>("[data-gh-service]")) holder.replaceChildren(serviceBox(holder.dataset.ghService === "claude" ? "claude" : "github"));
  for (const button of root.querySelectorAll("[data-gh-conn-ai]")) button.addEventListener("click", openAi);
  void load();
  // A autorização do Spotify, do Plex e do Discord termina fora do Tokibi, sem avisar esta tela.
  const timer = window.setInterval(() => {
    if (!root.isConnected) window.clearInterval(timer);
    else if (!document.hidden && root.offsetParent) void load();
  }, 4_000);
}
