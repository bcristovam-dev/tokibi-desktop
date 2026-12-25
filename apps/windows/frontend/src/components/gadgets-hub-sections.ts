import { type GadgetsQrPairingTicket } from "../services/gadgets-hub.js";
import {
  GADGETS_RULE_ACTIONS,
  GADGETS_RULE_DAYS,
  GADGETS_RULE_PUSH_OPS,
  GADGETS_RULE_TRIGGERS,
  GADGETS_SHORTCUT_COLORS,
  GADGETS_SHORTCUT_ICONS,
  GADGETS_SHORTCUT_PRESETS,
  makeDefaultAiConfig,
  resolveLiveCompanionState,
  type GadgetsAiHookPreview,
  type GadgetsHubSnapshot,
  type GadgetsWidgetPlacement,
} from "../state/gadgets-hub.js";
import { renderQrSvg } from "../state/gadgets-hub-qr.js";
import {
  resolveWidgetDependenciesForType,
} from "../state/gadgets-hub-catalog.js";
import type { WeatherCityCandidate } from "../state/weather.js";
import { weatherStatusText } from "../state/calendar-weather.js";
import { createMapDemo, mapExampleTitle, widgetTone } from "./widget-map-demo.js";
import { BOARD_TYPES, boardSizeFor, esp32Link, renderBoardCatalogPreviewHtml } from "./gadgets-board-editor.js";
import {
  ALL_WIDGETS,
  desktopNames,
  desktopVariants,
  EMPTY_PLACEMENT_BRIDGE,
  notchVariants,
  pickDesktopVariant,
  supportsDestination,
  WIDGET_DESTINATIONS,
  widgetItem,
  type WidgetDestination,
  type WidgetPlacementBridge,
} from "./widget-destinations.js";
import { renderDesktopManual, renderNotchManual, renderPanelManual } from "./widget-manual-view.js";
import { notchWidgetLabel } from "../settings/notch-widgets.js";
import {
  renderWidgetDependenciesHtml,
  renderWidgetOptionsEditorHtml,
} from "./gadgets-widget-options.js";
import { renderCardSetupHtml } from "./card-setup.js";
import { renderShortcutAdvanced, renderShortcutFields } from "./shortcut-fields.js";
import {
  escapeHubHtml,
  getWidgetSvgIcon,
  renderCompanionSpriteHtml,
  renderShortcutIconSvg,
  renderSingleWidgetPreviewHtml,
  type GadgetsLivePreviewUiState,
} from "./gadgets-hub-live-preview.js";

/** Contexto visual compartilhado para renderizar as seções secundárias (`Atalhos`, `Regras`, `Webhooks`, `Geral`, `Avançado`, `Mapa`). */
export interface GadgetsSectionsRenderState {
  selectedShortcutId: string;
  expandedRuleId: string;
  rulePresetsOpen: boolean;
  generalCategory: string;
  weatherQuery: string;
  weatherResults: WeatherCityCandidate[];
  weatherSearchStatus: string;
  mapSearch: string;
  /** Destino aberto: define a lista, a prévia e onde o widget vai entrar. */
  mapDestination: WidgetDestination;
  /** Versão do computador escolhida por entrada (`calendar -> date`). */
  mapVariants: Record<string, string>;
  /** Ações da barra, da área de trabalho e do Notch, ligadas pela janela principal. */
  placement?: WidgetPlacementBridge;
  mapCategoryFilter: string;
  mapSelectedType: string;
  /** Alterna entre os dados do Hub e o cenário de exemplo por widget. */
  mapDemoEnabled?: boolean;
  /** Reproduz os eventos de exemplo enquanto o Mapa está visível. */
  mapDemoPlaying?: boolean;
  /** Preserva o estado da cápsula entre eventos e mudanças no cartão. */
  mapExpanded?: boolean;
  /** Preserva a abertura dos requisitos e opções ao atualizar o widget selecionado. */
  mapDetailsOpen?: boolean;
  /** Sessões efêmeras isoladas por identificador do catálogo. */
  mapDemos?: Map<string, ReturnType<typeof createMapDemo>>;
  advancedJsonErr: string;
  qrTicket: GadgetsQrPairingTicket | null;
  qrMode: "android" | "web";
  /** Mantém aberta a ajuda de conexão do celular entre atualizações da tela. */
  lanHelpOpen?: boolean;
  /** Mantém aberta a área de chave e comandos entre atualizações da tela. */
  lanAdvancedOpen?: boolean;
  /** Mantém abertos os detalhes técnicos das integrações entre atualizações da tela. */
  webhooksTechOpen?: boolean;
  /** Mantém aberta a lista de exemplos de comando entre atualizações da tela. */
  webhooksExamplesOpen?: boolean;
  tick: number;
  aiHookPreview: GadgetsAiHookPreview | null;
  aiHookBusyProvider: string;
  aiHookFeedback?: string;
  aiHookFeedbackIsError?: boolean;
  /** Operação ADB em andamento (`""`, `"probing"`, `"installing_adb"`, `"connecting"` ou `"installing_apk"`). */
  adbBusyAction?: "" | "probing" | "installing_adb" | "connecting" | "installing_apk";
  /** Mantém a gaveta de opções avançadas do USB ADB aberta entre atualizações locais. */
  adbAdvancedOpen?: boolean;
  /** Reconecta automaticamente `adb reverse` quando um aparelho com APK já instalado reaparece no USB. */
  usbAutoReconnect?: boolean;
  /** Modo de câmera/hardware na prévia lateral do Mapa (`"grid"` celular, `"esp32"` placa). */
  mapPreviewMode?: "grid" | "esp32";
  /** Dimensão usada na prévia lateral do Mapa (`"default"` recomendado ou `"min"` compacto). */
  mapPreviewSize?: "default" | "min";
  /** Página da placa que recebe o "Adicionar" quando a prévia está em ESP32-S3. */
  mapBoardPageId?: string;
  /** Página do celular que recebe o "Adicionar". */
  mapPhonePageId?: string;
  /** Rascunho de opções editadas no painel lateral do Mapa por tipo de widget (`widgetType -> opções`). */
  mapDraftOptions?: Record<string, Record<string, string>>;
  /** ID da dependência atualmente em instalação via `winget`, quando ativa. */
  installingDepId?: string;
  /** `true` enquanto o backend reverifica dependências locais. */
  probingDeps?: boolean;
  /** Mensagem pontual exibida dentro do card de dependências. */
  depFeedback?: { id: string; text: string; isError: boolean } | null;
}

/** Predefinições rápidas de criação de regras (`Adicionar regra`). */
export const GADGETS_RULE_PRESET_DEFS: ReadonlyArray<{
  key: string;
  label: string;
  name: string;
  when: string;
  then: "goto" | "notify" | "push";
  whileActive: boolean;
}> = [
    { key: "claude_waiting", label: "Claude precisa de mim -> página de IA", name: "Claude needs me", when: "session-waiting", then: "goto", whileActive: true },
    { key: "music_plays", label: "Música toca -> página de música", name: "Música ativa", when: "media-playing", then: "goto", whileActive: true },
    { key: "mic_onair", label: "No ar enquanto microfone está ativo", name: "No ar", when: "mic-in-use", then: "notify", whileActive: false },
    { key: "meeting_onair", label: "Em reunião -> no ar", name: "Em reunião", when: "calendar-event", then: "push", whileActive: true },
    { key: "cpu_busy", label: "CPU ocupada -> notificação", name: "CPU busy", when: "cpu-above", then: "notify", whileActive: false },
    { key: "quota_warn", label: "Cota acima de 80% -> aviso", name: "Quota", when: "quota-above", then: "notify", whileActive: false },
    { key: "review_work", label: "Revisão solicitada -> página de trabalho", name: "Review requested", when: "review-requested", then: "goto", whileActive: false },
    { key: "ci_fail", label: "CI falhou -> notificação", name: "CI falhou", when: "ci-failed", then: "notify", whileActive: false },
    { key: "empty_rule", label: "+ Regra vazia", name: "Nova regra", when: "session-waiting", then: "goto", whileActive: true },
  ];

/** Renderiza o editor visual de `Atalhos` com grade OLED 4×3 e seleção segura exclusivamente por `id`.
 * @param snapshot Estado completo atual do Hub (entrada).
 * @param ui Estado auxiliar de seleção da seção (entrada).
 * @returns HTML completo da seção `Atalhos`.
 */
export function renderShortcutsSectionHtml(snapshot: GadgetsHubSnapshot, ui: GadgetsSectionsRenderState): string {
  const shortcuts = snapshot.config.shortcuts;
  const selSc = shortcuts.find((s) => s.id === ui.selectedShortcutId) ?? shortcuts[0] ?? null;
  const selIdx = selSc ? shortcuts.findIndex((s) => s.id === selSc.id) : -1;
  const others = selSc ? shortcuts.filter((s) => s.id !== selSc.id) : [];

  return `  
    <div class="gh-card">
      <div>
        <strong style="font-size:15px;">Atalhos <small style="color:var(--gh-mint);">(${shortcuts.length} ${shortcuts.length === 1 ? "botão" : "botões"})</small></strong>
        <p class="gh-sc-hint" style="margin:3px 0 0;">
          Cada atalho vira um botão no celular, na placa e na Área de Trabalho. O que ele abre fica guardado só neste PC.
        </p>
      </div>
      <div class="gh-shortcuts-grid">
        ${shortcuts.map((sc) => {
    const isSel = selSc?.id === sc.id;
    const badge = sc.toggle ? (sc.active ? "ON" : "OFF") : (sc.longPressId ? "SEGURE" : "");
    return `
            <div role="button" tabindex="0" class="gh-shortcut-key ${isSel ? "is-selected" : ""}" data-gh-sc-pick="${escapeHubHtml(sc.id)}" style="border-color:${isSel ? sc.color : `${sc.color}66`};">
              <span class="gh-sc-top-bar" style="background:${escapeHubHtml(sc.color)};"></span>
              ${badge ? `<span class="gh-sc-state-pill ${sc.active ? "is-on" : ""}">${badge}</span>` : ""}
              <span style="color:${isSel || sc.active ? sc.color : "var(--gh-txt)"}; line-height:0;">${renderShortcutIconSvg(sc.icon, 22)}</span>
              <strong style="font-size:12px;">${escapeHubHtml(sc.label)}</strong>
            </div>
          `;
  }).join("")}
        <button type="button" class="gh-shortcut-new" id="gh-btn-sc-new">
          <span style="font-size:18px; line-height:1;">+</span>
          <span>Novo atalho</span>
        </button>
      </div>
    </div>

    ${selSc ? `
      <div class="gh-card">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <div style="display:flex; align-items:center; gap:8px;">
            <strong style="font-size:14.5px;">Editar atalho</strong>
            <span class="gh-wave-pill" style="border-color:${escapeHubHtml(selSc.color)}; color:${escapeHubHtml(selSc.color)};">${escapeHubHtml(selSc.label)}</span>
          </div>
          <div class="gh-controls-row">
            <button type="button" class="gh-btn is-sm" id="gh-btn-sc-prev" ${selIdx <= 0 ? "disabled" : ""}>← Antes</button>
            <button type="button" class="gh-btn is-sm" id="gh-btn-sc-next" ${selIdx >= shortcuts.length - 1 ? "disabled" : ""}>Depois →</button>
            <button type="button" class="gh-btn is-sm is-mint" id="gh-btn-sc-test">▷ Testar</button>
            <button type="button" class="gh-btn is-sm is-red" id="gh-btn-sc-del">Excluir</button>
          </div>
        </div>
        <div class="gh-sc-editor-grid">
          <div style="display:grid; gap:12px;">
            <label class="gh-sc-field">
              <span class="gh-sc-label">Nome</span>
              <input type="text" class="gh-input" id="gh-inp-sc-label" value="${escapeHubHtml(selSc.label)}" />
            </label>
            <div class="gh-sc-field">
              <span class="gh-sc-label">Ícone</span>
              <div class="gh-icon-picker">
                ${GADGETS_SHORTCUT_ICONS.map((ik) => `
                  <button type="button" class="gh-icon-btn" data-gh-sc-icon="${ik}" aria-pressed="${selSc.icon === ik}" title="${ik}">
                    ${renderShortcutIconSvg(ik, 15)}
                  </button>
                `).join("")}
              </div>
            </div>
            <div class="gh-sc-field">
              <span class="gh-sc-label">Cor</span>
              <div class="gh-swatches">
                ${GADGETS_SHORTCUT_COLORS.map((c) => `
                  <button type="button" class="gh-swatch" data-gh-sc-color="${c}" aria-pressed="${selSc.color.toLowerCase() === c.toLowerCase()}" style="background:${c};" title="${c}"></button>
                `).join("")}
              </div>
            </div>
          </div>
          <div style="display:grid; gap:12px;">
            ${renderShortcutFields(selSc)}
            <label class="gh-sc-field">
              <span class="gh-sc-label">Ou comece de um modelo</span>
              <select class="gh-input" id="gh-sel-sc-preset">
                <option value="">Escolha um modelo…</option>
                ${GADGETS_SHORTCUT_PRESETS.map((pr) => `<option value="${pr.id}">${escapeHubHtml(pr.label)}</option>`).join("")}
              </select>
            </label>
            <label style="display:flex; align-items:center; gap:8px; font-size:12px; cursor:pointer;">
              <input type="checkbox" id="gh-chk-sc-toggle" ${selSc.toggle ? "checked" : ""} />
              <span>Mostrar no celular se está ligado ou desligado</span>
            </label>
            <label class="gh-sc-field">
              <span class="gh-sc-label">Ao segurar o botão, executar</span>
              <select class="gh-input" id="gh-sel-sc-longpress">
                <option value="">Nada</option>
                ${others.map((o) => `<option value="${escapeHubHtml(o.id)}" ${selSc.longPressId === o.id ? "selected" : ""}>${escapeHubHtml(o.label)}</option>`).join("")}
              </select>
            </label>
            ${renderShortcutAdvanced(selSc)}
          </div>
        </div>
      </div>
    ` : ""}
  `;
}

/** Renderiza o módulo `Regras (Quando → Então)` com presets, pausa global por 1h e teste individual.
 * @param snapshot Estado completo atual do Hub (entrada).
 * @returns HTML completo da seção `Regras`.
 */
/** Monta um resumo legível de uma linha para o estado recolhido de uma regra.
 * @param rule Regra configurada pelo usuário (entrada).
 * @param pages Páginas disponíveis para resolver o nome do destino em ações `goto` (entrada).
 * @param shortcuts Atalhos cadastrados para resolver o rótulo em ações `shortcut` (entrada).
 * @returns Texto curto descrevendo gatilho, filtro opcional e ação resultante.
 */
function formatRuleSummaryHtml(
  rule: GadgetsHubSnapshot["config"]["rules"][number],
  pages: GadgetsHubSnapshot["config"]["pages"],
  shortcuts: GadgetsHubSnapshot["config"]["shortcuts"],
): string {
  const trig = GADGETS_RULE_TRIGGERS[rule.when] ?? GADGETS_RULE_TRIGGERS["session-waiting"];
  let triggerText = escapeHubHtml(trig.label);
  if (rule.when === "push" && rule.arg) {
    const opLabel = GADGETS_RULE_PUSH_OPS[rule.op || "on"] || rule.op || "on";
    triggerText += ` (${escapeHubHtml(opLabel)} ${escapeHubHtml(rule.arg)})`;
  } else if (trig.value && rule.arg) {
    triggerText += ` (${escapeHubHtml(rule.arg)} ${escapeHubHtml(trig.value)})`;
  }
  if (rule.matchExpr.trim()) {
    triggerText += ` · <code>${escapeHubHtml(rule.matchExpr.trim())}</code>`;
  }

  const actionLabel = escapeHubHtml(GADGETS_RULE_ACTIONS[rule.then] || rule.then);
  let targetText = "";
  if (rule.then === "goto") {
    const targetPage = pages.find((p) => p.id === rule.pageId);
    targetText = escapeHubHtml(targetPage ? `${targetPage.icon || ""} ${targetPage.name}`.trim() : rule.pageId);
  } else if (rule.then === "notify") {
    targetText = rule.text ? `"${escapeHubHtml(rule.text)}"` : "aviso rápido";
  } else if (rule.then === "push") {
    targetText = `${escapeHubHtml(rule.pushKey || "chave")}=${escapeHubHtml(rule.pushValue || "1")}`;
  } else {
    const targetSc = shortcuts.find((s) => s.id === rule.shortcutId);
    targetText = escapeHubHtml(targetSc ? targetSc.label : rule.shortcutId);
  }

  return `Quando <span class="gh-rule-sum-trig">${triggerText}</span> → <span class="gh-rule-sum-act">${actionLabel}${targetText ? `: ${targetText}` : ""}</span>`;
}

/** Renderiza a seção `Regras` com cabeçalho único, menu de modelos rápidos e cartões expansíveis (acordeão).
 * @param snapshot Snapshot completo atual do Hub (entrada).
 * @param ui Estado auxiliar com regra expandida e menu de modelos aberto (entrada).
 * @returns HTML completo da seção `Regras`.
 */
export function renderRulesSectionHtml(snapshot: GadgetsHubSnapshot, ui?: GadgetsSectionsRenderState): string {
  const { pages, rules, shortcuts } = snapshot.config;
  const paused = Boolean(snapshot.rulesPausedUntilEpoch && snapshot.rulesPausedUntilEpoch * 1000 > Date.now());
  const activeCount = paused ? 0 : rules.filter((r) => r.enabled).length;
  const presetsOpen = Boolean(ui?.rulePresetsOpen);
  const expandedId = ui?.expandedRuleId ?? "";

  return `
    <div class="gh-card gh-rules-header-card">
      <div class="gh-rules-header-row">
        <div>
          <div class="gh-rules-title-line">
            <strong style="font-size:15px;">Regras</strong>
            <span class="gh-rules-count-pill">${rules.length} ${rules.length === 1 ? "regra" : "regras"} · ${paused ? "pausadas 1h" : `${activeCount} ${activeCount === 1 ? "ativa" : "ativas"}`}</span>
          </div>
          <p class="gh-sc-hint" style="margin:3px 0 0;">
            Automações determinísticas locais sem acesso a shell: reagem a sessões IA, mídia, Focus, webhooks e horários.
          </p>
        </div>
        <div class="gh-controls-row">
          <button type="button" class="gh-btn is-sm ${paused ? "is-amber" : ""}" id="gh-btn-rules-pause" aria-pressed="${paused}">${paused ? "▶ Retomar regras" : "⏸ Pausar 1h"}</button>
          <div class="gh-rule-new-wrap">
            <button type="button" class="gh-btn is-sm is-mint" id="gh-btn-rule-new-menu" aria-expanded="${presetsOpen}">+ Nova regra ▾</button>
            ${presetsOpen ? `
              <div class="gh-rule-presets-menu" role="menu">
                <div class="gh-rule-presets-title">Modelos rápidos</div>
                ${GADGETS_RULE_PRESET_DEFS.map((pr) => `
                  <button type="button" class="gh-more-item ${pr.key === "empty_rule" ? "is-accent" : ""}" data-gh-rule-preset="${pr.key}" role="menuitem">${escapeHubHtml(pr.label)}</button>
                `).join("")}
              </div>
            ` : ""}
          </div>
        </div>
      </div>
    </div>

    <div class="gh-rules-list">
      ${rules.length === 0 ? `
        <div class="gh-card gh-rules-empty">
          <span class="gh-sc-hint">Nenhuma regra cadastrada ainda. Use <strong>+ Nova regra ▾</strong> acima para começar por um modelo pronto ou em branco.</span>
        </div>
      ` : rules.map((r, rIdx) => {
    const trig = GADGETS_RULE_TRIGGERS[r.when] ?? GADGETS_RULE_TRIGGERS["session-waiting"];
    const isLive = !paused && r.enabled && snapshot.activeRuleIds.includes(r.id);
    const isOpen = expandedId === r.id;
    const daysList = (r.days || "").split(",").filter(Boolean);
    const schedParts: string[] = [];
    if (daysList.length > 0 && daysList.length < GADGETS_RULE_DAYS.length) schedParts.push(`${daysList.length}d`);
    if (r.during.trim()) schedParts.push(r.during.trim());
    if (r.cooldownMin > 0) schedParts.push(`${r.cooldownMin}m`);

    return `
          <article class="gh-rule-card ${r.enabled ? "" : "is-off"} ${isLive ? "is-live" : ""} ${isOpen ? "is-open" : ""}">
            <div class="gh-rule-summary">
              <div class="gh-rule-summary-left">
                <label class="gh-switch" title="${r.enabled ? "Desativar regra" : "Ativar regra"}">
                  <input type="checkbox" data-gh-rule-enabled="${rIdx}" ${r.enabled ? "checked" : ""} />
                  <span class="gh-switch-track"></span>
                </label>
                <div class="gh-rule-summary-text">
                  <div class="gh-rule-summary-title">
                    <strong>${escapeHubHtml(r.name)}</strong>
                    ${isLive ? `<span class="gh-rule-live-pill">● ativa agora</span>` : ""}
                    ${schedParts.length ? `<span class="gh-rule-sched-pill">${escapeHubHtml(schedParts.join(" · "))}</span>` : ""}
                  </div>
                  <div class="gh-rule-summary-desc">${formatRuleSummaryHtml(r, pages, shortcuts)}</div>
                </div>
              </div>
              <div class="gh-controls-row gh-rule-summary-actions">
                <button type="button" class="gh-btn is-sm" data-gh-rule-test="${escapeHubHtml(r.id)}">▷ Testar</button>
                <button type="button" class="gh-btn is-sm ${isOpen ? "is-mint" : ""}" data-gh-rule-toggle="${escapeHubHtml(r.id)}" aria-expanded="${isOpen}">${isOpen ? "Fechar ▴" : "Editar ▾"}</button>
              </div>
            </div>

            ${isOpen ? `
              <div class="gh-rule-editor">
                <div class="gh-rule-editor-grid">
                  <label class="gh-sc-field">
                    <span class="gh-sc-label">Nome da regra</span>
                    <input type="text" class="gh-input" data-gh-rule-field="name" data-gh-ridx="${rIdx}" value="${escapeHubHtml(r.name)}" />
                  </label>

                  ${trig.match ? `
                    <label class="gh-sc-field">
                      <span class="gh-sc-label">Filtro opcional</span>
                      <input type="text" class="gh-input" data-gh-rule-field="matchExpr" data-gh-ridx="${rIdx}" value="${escapeHubHtml(r.matchExpr)}" placeholder="${escapeHubHtml(trig.match)}" />
                    </label>
                  ` : r.when === "push" ? `
                    <div class="gh-rule-inline-pair">
                      <label class="gh-sc-field">
                        <span class="gh-sc-label">Operador</span>
                        <select class="gh-input" data-gh-rule-op="${rIdx}">
                          ${Object.entries(GADGETS_RULE_PUSH_OPS).map(([ok, ol]) => `<option value="${ok}" ${(r.op || "on") === ok ? "selected" : ""}>${escapeHubHtml(ol)}</option>`).join("")}
                        </select>
                      </label>
                      <label class="gh-sc-field">
                        <span class="gh-sc-label">Valor</span>
                        <input type="text" class="gh-input" data-gh-rule-field="arg" data-gh-ridx="${rIdx}" value="${escapeHubHtml(r.arg)}" placeholder="valor" />
                      </label>
                    </div>
                  ` : trig.value ? `
                    <label class="gh-sc-field">
                      <span class="gh-sc-label">Limite (${escapeHubHtml(trig.value)})</span>
                      <input type="number" class="gh-input" data-gh-rule-num="arg" data-gh-ridx="${rIdx}" value="${escapeHubHtml(r.arg || String(trig.def ?? 0))}" />
                    </label>
                  ` : `<div></div>`}
                </div>

                <div class="gh-rule-editor-grid">
                  <label class="gh-sc-field">
                    <span class="gh-sc-label">Quando (gatilho)</span>
                    <select class="gh-input" data-gh-rule-when="${rIdx}">
                      ${Object.entries(GADGETS_RULE_TRIGGERS).map(([k, v]) => `<option value="${k}" ${r.when === k ? "selected" : ""}>${escapeHubHtml(v.label)}</option>`).join("")}
                    </select>
                  </label>

                  <div class="gh-rule-inline-pair">
                    <label class="gh-sc-field">
                      <span class="gh-sc-label">Então (ação)</span>
                      <select class="gh-input" data-gh-rule-then="${rIdx}">
                        ${Object.entries(GADGETS_RULE_ACTIONS).map(([ak, al]) => `<option value="${ak}" ${r.then === ak ? "selected" : ""}>${escapeHubHtml(al)}</option>`).join("")}
                      </select>
                    </label>

                    ${r.then === "goto" ? `
                      <label class="gh-sc-field">
                        <span class="gh-sc-label">Página destino</span>
                        <select class="gh-input" data-gh-rule-page="${rIdx}">
                          ${pages.map((p) => `<option value="${escapeHubHtml(p.id)}" ${p.id === r.pageId ? "selected" : ""}>${escapeHubHtml(p.name)}</option>`).join("")}
                        </select>
                      </label>
                    ` : r.then === "notify" ? `
                      <label class="gh-sc-field">
                        <span class="gh-sc-label">Mensagem curta</span>
                        <input type="text" class="gh-input" data-gh-rule-field="text" data-gh-ridx="${rIdx}" value="${escapeHubHtml(r.text)}" placeholder="Mensagem curta" />
                      </label>
                    ` : r.then === "push" ? `
                      <div class="gh-rule-inline-pair">
                        <label class="gh-sc-field">
                          <span class="gh-sc-label">Chave</span>
                          <input type="text" class="gh-input" data-gh-rule-field="pushKey" data-gh-ridx="${rIdx}" value="${escapeHubHtml(r.pushKey)}" placeholder="chave" />
                        </label>
                        <label class="gh-sc-field">
                          <span class="gh-sc-label">Valor</span>
                          <input type="text" class="gh-input" data-gh-rule-field="pushValue" data-gh-ridx="${rIdx}" value="${escapeHubHtml(r.pushValue)}" placeholder="valor" />
                        </label>
                      </div>
                    ` : `
                      <label class="gh-sc-field">
                        <span class="gh-sc-label">Atalho</span>
                        <select class="gh-input" data-gh-rule-shortcut="${rIdx}">
                          ${shortcuts.map((s) => `<option value="${escapeHubHtml(s.id)}" ${s.id === r.shortcutId ? "selected" : ""}>${escapeHubHtml(s.label)}</option>`).join("")}
                        </select>
                      </label>
                    `}
                  </div>
                </div>

                <div class="gh-rule-editor-foot">
                  <div class="gh-rule-sched-row">
                    <span class="gh-sc-hint">Agendamento:</span>
                    <div class="gh-rule-days">
                      ${GADGETS_RULE_DAYS.map(([did, dlab]) => `<button type="button" class="gh-day-btn" data-gh-rule-day="${rIdx}:${did}" aria-pressed="${daysList.length === 0 || daysList.includes(did)}">${dlab}</button>`).join("")}
                    </div>
                    <input type="text" class="gh-input gh-rule-hours-input" data-gh-rule-field="during" data-gh-ridx="${rIdx}" value="${escapeHubHtml(r.during)}" placeholder="09:00-18:00" aria-label="Horário permitido" />
                    <label class="gh-sc-hint gh-rule-cooldown">Descanso (min): <input type="number" class="gh-input gh-rule-cooldown-input" data-gh-rule-num="cooldownMin" data-gh-ridx="${rIdx}" value="${r.cooldownMin}" /></label>
                  </div>
                  <button type="button" class="gh-btn is-sm is-red" data-gh-rule-del="${rIdx}">Excluir regra</button>
                </div>
              </div>
            ` : ""}
          </article>
        `;
  }).join("")}
    </div>
  `;
}

/** Converte o identificador enviado por um script em um nome legível, como `phone_battery` em "Bateria do celular".
 * @param key Identificador do valor, como chegou pela API (entrada).
 * @returns Nome para exibição; o identificador original continua disponível no card.
 */
function formatWebhookValueName(key: string): string {
  if (key === "phone_battery") return "Bateria do celular";
  const words = key.replace(/[_-]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : key;
}

/** Encurta a data `AAAA-MM-DD HH:MM` para `DD/MM HH:MM`; outros textos passam sem alteração.
 * @param value Data ou descrição informada pelo Hub (entrada).
 * @returns Texto curto para o canto do item.
 */
function formatWebhookTime(value: string): string {
  return value.replace(/^\d{4}-(\d{2})-(\d{2})[ T](\d{2}:\d{2}).*$/, "$2/$1 $3");
}

/** Renderiza os valores e avisos que chegaram ao Painel, com o valor em destaque.
 * @param snapshot Estado atual do Hub, com valores e notificações em memória (entrada).
 * @returns HTML do card.
 */
function renderReceivedValuesCardHtml(snapshot: GadgetsHubSnapshot): string {
  const values = snapshot.webhooks.map((wh) => `
          <div class="gh-wh-val-row">
            <div class="gh-wh-val-head">
              <span>${escapeHubHtml(formatWebhookValueName(wh.key))}</span>
              <code title="Identificador usado pelos scripts">${escapeHubHtml(wh.key)}</code>
            </div>
            <button type="button" class="gh-btn is-sm is-red" data-gh-wh-del="${escapeHubHtml(wh.key)}" aria-label="Excluir ${escapeHubHtml(formatWebhookValueName(wh.key))}">Excluir</button>
            <strong class="gh-wh-val-number">${escapeHubHtml(`${wh.valueDisplay}${wh.unit}`)}</strong>
            <span class="gh-wh-val-meta">${escapeHubHtml([wh.sub, formatWebhookTime(wh.updatedAt)].filter(Boolean).join(" · "))}</span>
          </div>
        `).join("");
  // Só os cinco avisos mais recentes, na ordem recebida do Hub.
  const notices = snapshot.notifications.slice(0, 5).map((nt) => `
          <div class="gh-row-pill">
            <span class="gh-sc-hint"><strong>${escapeHubHtml(nt.title)}</strong>: ${escapeHubHtml(nt.text)}</span>
            <span class="gh-sc-hint">${escapeHubHtml(formatWebhookTime(nt.at))}</span>
          </div>
        `).join("");

  return `
        <div class="gh-card">
          <div class="gh-wh-card-head">
            <strong style="font-size:13.5px;">Recebidos pelo Painel</strong>
            <button type="button" class="gh-btn is-sm is-red" id="gh-btn-wh-clear" ${snapshot.webhooks.length === 0 ? "disabled" : ""}>Limpar valores</button>
          </div>
          <span class="gh-sc-hint">Informações que programas e aparelhos enviaram para o Tokibi.</span>
          <span class="gh-wh-group-title">Valores (${snapshot.webhooks.length})</span>
          <div class="gh-wh-vals-list">
            ${values || `<span class="gh-sc-hint">Nenhum valor ainda. Use <strong>Enviar valor de teste</strong> para ver como aparece.</span>`}
          </div>
          <span class="gh-wh-group-title">Avisos (${snapshot.notifications.length})</span>
          ${notices || `<span class="gh-sc-hint">Nenhum aviso ainda.</span>`}
        </div>`;
}

/** Renderiza os comandos prontos em uma área recolhida, voltada a quem escreve scripts.
 * @param examples Rótulo e comando de cada exemplo, na ordem de exibição (entrada).
 * @param ui Estado visual que informa se a lista está aberta; pode faltar (entrada).
 * @returns HTML do card.
 */
function renderApiExamplesCardHtml(examples: { label: string; cmd: string }[], ui?: GadgetsSectionsRenderState): string {
  return `
        <div class="gh-card">
          <strong style="font-size:13.5px;">Para quem cria automações</strong>
          <span class="gh-sc-hint">Comandos prontos para enviar informações ao Painel a partir deste computador. Para o uso comum, não é preciso mexer aqui.</span>
          <details class="gh-pair-more" data-gh-wh-examples ${ui?.webhooksExamplesOpen ? "open" : ""}>
            <summary>Ver ${examples.length} exemplos de comando</summary>
            <div class="gh-wh-examples-list">
              ${examples.map((ex, i) => `
                <button type="button" class="gh-wh-example" data-gh-wh-copy="${i}">
                  <span class="gh-wh-example-head"><span>${escapeHubHtml(ex.label)}</span><span class="gh-wh-example-copy">Copiar</span></span>
                  <code>${escapeHubHtml(ex.cmd)}</code>
                </button>
              `).join("")}
            </div>
          </details>
        </div>`;
}

/** Renderiza o resumo das integrações: situação do acesso, testes rápidos e detalhes técnicos recolhidos.
 * @param snapshot Estado atual do Hub, com os servidores local e de rede e seus contadores (entrada).
 * @param ui Estado visual que informa se os detalhes técnicos estão abertos; pode faltar (entrada).
 * @returns HTML do card de resumo.
 */
function renderWebhooksOverviewHtml(snapshot: GadgetsHubSnapshot, ui?: GadgetsSectionsRenderState): string {
  const ws = snapshot.webhookServer;
  const port = ws.loopbackPort || snapshot.config.general.webhookPort;
  const lanPort = ws.lanPort || port + 1;
  const lanHost = ws.lanHostIp || "127.0.0.1";

  // Cada bloco traz a situação em palavras; o endereço fica como informação secundária.
  const local = ws.loopbackActive
    ? { tone: "is-ok", title: "Funcionando", note: `http://127.0.0.1:${port}` }
    : { tone: "is-warn", title: "Indisponível", note: ws.loopbackError || "Iniciando" };
  const lan = ws.lanActive
    ? { tone: "is-ok", title: "Ligado", note: `https://${lanHost}:${lanPort}` }
    : ws.lanEnabled
      ? { tone: "is-warn", title: "Com erro", note: ws.lanError || "Erro de TLS" }
      : { tone: "", title: "Desligado", note: "Ligue no card Conectar celular" };
  const tiles = [
    { label: "Neste computador", ...local },
    { label: "Pelo Wi-Fi", ...lan },
    {
      label: "Pedidos recebidos",
      tone: "",
      title: String(ws.requestsAccepted),
      note: ws.requestsRejected === 1 ? "1 recusado" : `${ws.requestsRejected} recusados`,
    },
  ];

  return `
    <div class="gh-card gh-wh-header-card">
      <div>
        <strong style="font-size:15px;">Integrações e automações</strong>
        <div class="gh-sc-hint">Outros programas e scripts podem enviar valores e avisos para aparecer no Painel.</div>
      </div>
      <div class="gh-wh-status-grid">
        ${tiles.map((tile) => `
          <div class="gh-wh-status-tile ${tile.tone}">
            <span class="gh-sc-hint">${tile.label}</span>
            <strong>${escapeHubHtml(tile.title)}</strong>
            <span class="gh-wh-status-note">${escapeHubHtml(tile.note)}</span>
          </div>
        `).join("")}
      </div>
      <div class="gh-wh-header-foot">
        <span class="gh-sc-hint">Faça um teste: o resultado aparece em <strong>Valores atuais</strong> e <strong>Notificações</strong>.</span>
        <div class="gh-controls-row">
          <button type="button" class="gh-btn is-sm is-mint" id="gh-btn-wh-notify">Enviar notificação de teste</button>
          <button type="button" class="gh-btn is-sm" id="gh-btn-wh-demo">Enviar valor de teste</button>
          <button type="button" class="gh-btn is-sm" id="gh-btn-wh-refresh">Atualizar</button>
        </div>
      </div>
      <details class="gh-pair-more" data-gh-wh-tech ${ui?.webhooksTechOpen ? "open" : ""}>
        <summary>Detalhes técnicos</summary>
        <ul>
          <li>O acesso neste computador (<code>127.0.0.1</code>) é protegido contra CSRF e DNS rebinding.</li>
          <li>O acesso pelo Wi-Fi usa TLS (<code>rustls</code>) e exige uma chave Bearer, guardada no <code>Credential Manager</code> do Windows.</li>
          <li>Última rota: <code>${escapeHubHtml(ws.lastEventLabel || "nenhuma")}</code></li>
        </ul>
      </details>
    </div>`;
}

/** Renderiza o pareamento do celular pelo Wi-Fi em três passos, deixando chave e comandos em uma área recolhida.
 * @param snapshot Estado atual do Hub, usado para saber se o acesso pela rede está ligado (entrada).
 * @param ui Estado visual com o QR emitido, o tipo de celular e as áreas abertas; pode faltar (entrada).
 * @returns HTML do card de pareamento.
 */
function renderPhonePairingCardHtml(snapshot: GadgetsHubSnapshot, ui?: GadgetsSectionsRenderState): string {
  const ws = snapshot.webhookServer;
  const lanPort = ws.lanPort || (ws.loopbackPort || snapshot.config.general.webhookPort) + 1;
  const lanHost = ws.lanHostIp || "127.0.0.1";
  const enabled = snapshot.config.general.webhookLanEnabled;
  const online = enabled && ws.lanActive;
  const android = ui?.qrMode !== "web";
  // O QR só aparece depois de emitido e com o servidor aceitando conexões.
  const ticket = online ? ui?.qrTicket ?? null : null;
  const qrUrl = ticket ? (android ? ticket.androidAppUrl : ticket.webPwaUrl) : "";
  const remoteCmd = `curl.exe -k -X POST https://${lanHost}:${lanPort}/api/push/temperature -H "Authorization: Bearer ${snapshot.maskedWebhookToken}" -d 21.5`;

  const accessText = online
    ? "Pronto. O computador está aceitando o celular."
    : enabled
      ? `O acesso não iniciou (${escapeHubHtml(ws.lanError || "erro de TLS")}). Desligue e ligue de novo.`
      : "Permite que um celular autorizado, na sua rede, acesse o Painel.";

  const scanHtml = !online
    ? `<p class="gh-pair-text">Disponível depois de ligar o acesso no passo 1.</p>`
    : !ticket
      ? `<p class="gh-pair-text">O código vale por 2 minutos e funciona uma única vez.</p>
         <button type="button" class="gh-btn is-sm is-mint" id="gh-btn-wh-pair-qr">Mostrar QR Code</button>`
      : `<div class="gh-pair-scan">
           <div class="gh-qr-frame" id="gh-wh-qr-box" role="img" aria-label="QR Code para conectar o celular">${renderQrSvg(qrUrl, 176)}</div>
           <div class="gh-pair-body">
             ${android
    ? `<p class="gh-pair-text">Abra a câmera, aponte para o código e toque no link para abrir o app Tokibi.</p>
               <p class="gh-pair-text">Se o app pedir para confirmar o código de segurança, compare com o de <strong>Opções avançadas</strong>.</p>`
    : `<p class="gh-pair-text">Aponte a câmera para o código e abra o link.</p>
               <p class="gh-pair-text">Se aparecer um aviso de conexão não privada, confira se o endereço é <strong>${escapeHubHtml(lanHost)}</strong> e escolha continuar. O certificado é criado pelo Tokibi neste computador.</p>
               <p class="gh-pair-text">No iPhone, toque em Compartilhar e em <strong>Adicionar à Tela de Início</strong>.</p>`}
             <button type="button" class="gh-btn is-sm" id="gh-btn-wh-pair-qr">Gerar outro código</button>
           </div>
         </div>`;

  return `
      <div class="gh-card">
        <div class="gh-wh-card-head">
          <strong style="font-size:13.5px;">Conectar celular pelo Wi-Fi</strong>
          <span class="gh-wave-pill ${online ? "is-w1" : enabled ? "is-w3" : ""}">${online ? "● Ligado" : enabled ? "Com erro" : "Desligado"}</span>
        </div>
        <span class="gh-sc-hint">Use o Painel no celular, sem cabo. O celular precisa estar na mesma rede Wi-Fi do computador.</span>

        <ol class="gh-pair-steps">
          <li class="gh-pair-step ${online ? "is-done" : ""}">
            <span class="gh-pair-num" aria-hidden="true">${online ? "✓" : "1"}</span>
            <div class="gh-pair-body">
              <strong>Ligue o acesso pelo Wi-Fi</strong>
              <p class="gh-pair-text">${accessText}</p>
              <button type="button" class="gh-btn is-sm ${enabled ? "" : "is-mint"}" id="gh-btn-wh-lan-toggle" aria-pressed="${enabled}">${enabled ? "Desligar" : "Ligar agora"}</button>
            </div>
          </li>
          <li class="gh-pair-step">
            <span class="gh-pair-num" aria-hidden="true">2</span>
            <div class="gh-pair-body">
              <strong>Escolha o seu celular</strong>
              <div class="gh-seg-group">
                <button type="button" class="gh-seg-btn" data-gh-qr-mode="android" aria-pressed="${android}">Android</button>
                <button type="button" class="gh-seg-btn" data-gh-qr-mode="web" aria-pressed="${!android}">iPhone ou navegador</button>
              </div>
              <p class="gh-pair-text">${android
    ? "Usa o app Tokibi. Se ele ainda não está no celular, instale uma vez pelo cabo USB em <strong>Dispositivos › Android</strong>."
    : "Não precisa instalar nada: o Painel abre no navegador."}</p>
            </div>
          </li>
          <li class="gh-pair-step ${online ? "" : "is-waiting"}">
            <span class="gh-pair-num" aria-hidden="true">3</span>
            <div class="gh-pair-body">
              <strong>Leia o QR Code com a câmera</strong>
              ${scanHtml}
            </div>
          </li>
        </ol>

        <details class="gh-pair-more" data-gh-pair-help ${ui?.lanHelpOpen ? "open" : ""}>
          <summary>O celular não conectou?</summary>
          <ul>
            <li>Confira se os dois estão na mesma rede. Dados móveis e redes de convidados não funcionam.</li>
            <li>Se o Windows perguntar sobre o Firewall, permita o Tokibi em redes privadas.</li>
            <li>O código expirou ou já foi usado? Gere outro.</li>
            <li>Tem um cabo USB? No Android, <strong>Dispositivos › Android</strong> conecta sem Wi-Fi e sem senha.</li>
          </ul>
        </details>

        <details class="gh-pair-more" data-gh-pair-advanced ${ui?.lanAdvancedOpen ? "open" : ""}>
          <summary>Opções avançadas (chave e comandos)</summary>
          <div class="gh-wh-vault-bar">
            <div class="gh-controls-row">
              <span class="gh-wave-pill ${snapshot.vaultBackendReady ? "is-w1" : "is-w3"}">${snapshot.vaultBackendReady ? "Cofre Windows ativo" : "Modo fallback"}</span>
              <code id="gh-wh-masked-token" class="gh-wh-token-pill">${escapeHubHtml(snapshot.maskedWebhookToken)}</code>
            </div>
            <div class="gh-controls-row">
              <button type="button" class="gh-btn is-sm is-mint" id="gh-btn-wh-copy-key">Copiar chave</button>
              <button type="button" class="gh-btn is-sm" id="gh-btn-wh-rotate">Nova chave</button>
            </div>
          </div>
          <span class="gh-sc-hint">Gerar uma nova chave desconecta os celulares já pareados.</span>
          ${enabled ? `
            <div class="gh-wh-tech-block">
              <span class="gh-sc-hint">Exemplo de comando para scripts (clique para copiar e troque a chave mascarada pela sua):</span>
              <button type="button" class="gh-wh-cmdline" data-gh-wh-copy-raw="1">${escapeHubHtml(remoteCmd)}</button>
              ${ws.lanCertFingerprint ? `<div class="gh-wh-fp-row"><span class="gh-sc-hint">Código de segurança (SHA-256 TLS):</span><code class="gh-wh-fp">${escapeHubHtml(ws.lanCertFingerprint)}</code></div>` : ""}
            </div>
          ` : ""}
        </details>
      </div>`;
}

/** Renderiza `Webhooks` com listeners reais (`127.0.0.1` + LAN HTTPS `rustls`), Cofre Windows, QR seguro e exclusão de chaves.
 * @param snapshot Estado completo atual do Hub (entrada).
 * @returns HTML completo da seção `Webhooks`.
 */
export function renderWebhooksSectionHtml(snapshot: GadgetsHubSnapshot, ui?: GadgetsSectionsRenderState): string {
  const ws = snapshot.webhookServer;
  const port = ws.loopbackPort || snapshot.config.general.webhookPort;
  const examples = [
    { label: "Um número (POST)", cmd: `curl.exe -X POST http://127.0.0.1:${port}/api/push/temperature -d 21.5` },
    { label: "Consultar valor (GET)", cmd: `curl.exe http://127.0.0.1:${port}/api/push/temperature` },
    { label: "Status com subtítulo", cmd: `curl.exe -X POST http://127.0.0.1:${port}/api/push/build -H "Content-Type: application/json" -d "{\\"value\\":\\"passed\\",\\"sub\\":\\"main\\",\\"level\\":\\"ok\\"}"` },
    { label: "Uma lista", cmd: `curl.exe -X POST http://127.0.0.1:${port}/api/push/todo -H "Content-Type: application/json" -d "[\\"Ship 0.1.5\\",\\"Revisar PR\\"]"` },
    { label: "Expira em 10 min", cmd: `curl.exe -X POST "http://127.0.0.1:${port}/api/push/door?ttl=600" -d open` },
    { label: "Notificação no painel", cmd: `curl.exe -X POST http://127.0.0.1:${port}/api/notify -H "Content-Type: application/json" -d "{\\"title\\":\\"Deploy\\",\\"text\\":\\"OK\\",\\"level\\":\\"ok\\"}"` },
    { label: "Trocar página", cmd: `curl.exe -X POST http://127.0.0.1:${port}/api/goto/music` },
    { label: "Atualizar regras", cmd: `curl.exe -X POST http://127.0.0.1:${port}/api/refresh` },
    { label: "PowerShell", cmd: `Invoke-RestMethod -Method Post http://127.0.0.1:${port}/api/push/cpu-fan -Body 1450` },
  ];

  return `
    ${renderWebhooksOverviewHtml(snapshot, ui)}

    <div class="gh-wh-workspace">
      ${renderPhonePairingCardHtml(snapshot, ui)}

      <div class="gh-wh-side-col">
        ${renderReceivedValuesCardHtml(snapshot)}
        ${renderApiExamplesCardHtml(examples, ui)}
      </div>
    </div>
  `;
}

/** Renderiza controle deslizante opcional com alternância `Herdar` no bloco `Aparência global`.
 * @param label Rótulo amigável exibido ao usuário em PT-BR (entrada).
 * @param field Chave da propriedade numérica opcional em `display` (entrada).
 * @param value Valor atual em px ou `null` quando herdado do tema/superfície (entrada).
 * @param min Limite inferior em px permitido pelo slider (entrada).
 * @param max Limite superior em px permitido pelo slider (entrada).
 * @param fallbackValue Valor sugerido ao desmarcar `Herdar` (entrada).
 * @returns Linha HTML do slider com valor tabular e caixa `Herdar`.
 */
function renderOptionalSliderRow(
  label: string,
  field: "fontSize" | "radius" | "widgetGap" | "widgetPadding" | "pagePadding",
  value: number | null,
  min: number,
  max: number,
  fallbackValue: number,
): string {
  const inherited = value === null || !Number.isFinite(value);
  const shown = inherited ? fallbackValue : Math.max(min, Math.min(max, Math.round(value)));
  const pct = max > min ? Math.max(0, Math.min(100, ((shown - min) / (max - min)) * 100)) : 0;
  return `
    <div class="gh-gen-slider-row">
      <label class="gh-sc-field">
        <span class="gh-sc-label">${escapeHubHtml(label)}</span>
        <input type="range" min="${min}" max="${max}" value="${shown}" style="--range-fill:${pct.toFixed(2)}%;" data-gh-opt-range="${field}" data-gh-opt-default="${fallbackValue}" ${inherited ? "disabled" : ""} />
      </label>
      <span class="gh-sc-hint" data-gh-opt-val="${field}" style="text-align:right; font-variant-numeric:tabular-nums; opacity:${inherited ? "0.55" : "1"};">${shown} px</span>
      <label class="gh-gen-check" style="align-items:center;">
        <input type="checkbox" data-gh-opt-inherit="${field}" data-gh-opt-default="${fallbackValue}" ${inherited ? "checked" : ""} />
        <span>Herdar</span>
      </label>
    </div>
  `;
}

/** Renderiza apenas o conteúdo interno do card USB Android (4 passos guiados + 1 clique) para atualizações in-place sem flicker.
 * @param snapshot Snapshot completo atual do Hub (entrada).
 * @param ui Estado local de interação da aba Geral (entrada).
 * @returns Fragmento HTML interno de `[data-gh-card="adb-bridge"]`.
 */
export function renderAdbBridgeInnerHtml(
  snapshot: GadgetsHubSnapshot,
  ui: GadgetsSectionsRenderState,
): string {
  const g = snapshot.config.general;
  const bridges = snapshot.deviceBridges;
  const onlineDevices = bridges.adbDevices.filter((d) => d.state === "device");
  const unauthorizedDevices = bridges.adbDevices.filter((d) => d.state === "unauthorized");
  const isSynced = onlineDevices.some((d) => d.reverseBound);
  const targetPort = g.connection.adbReversePort >= 1024 ? g.connection.adbReversePort : g.webhookPort;
  const selectedSerial = g.connection.selectedAdbSerial.trim();
  const activeDev = (selectedSerial ? onlineDevices.find((d) => d.serial === selectedSerial) : undefined) ?? onlineDevices[0] ?? null;
  const busyAction = ui.adbBusyAction ?? "";
  const busy = busyAction !== "";

  const pillClass = !bridges.adbAvailable
    ? "is-w3"
    : unauthorizedDevices.length > 0 && onlineDevices.length === 0
      ? "is-w3"
      : isSynced || onlineDevices.length > 0
        ? "is-w1"
        : "is-w2";
  const pillText = !bridges.adbAvailable
    ? "ADB ausente no PC"
    : isSynced
      ? `USB conectado (${onlineDevices.filter((d) => d.reverseBound).length})`
      : onlineDevices.length > 0
        ? "Pronto para conectar"
        : unauthorizedDevices.length > 0
          ? "Autorizar no celular"
          : "Aguardando cabo USB";

  const step1State = bridges.adbAvailable ? "done" : "warn";
  const step1Text = bridges.adbAvailable
    ? `Pronto (${bridges.detectedAdbPath || "adb.exe"})`
    : "Não encontrado neste Windows — clique em Instalar ADB em 1 clique.";

  const step2State = onlineDevices.length > 0
    ? "done"
    : unauthorizedDevices.length > 0
      ? "warn"
      : bridges.adbAvailable
        ? "wait"
        : "idle";
  const step2Text = activeDev
    ? `${activeDev.model || activeDev.serial} pronto`
    : unauthorizedDevices.length > 0
      ? "Toque em \"Permitir depuração USB\" na tela do celular."
      : bridges.adbAvailable
        ? "Nenhum aparelho detectado via USB."
        : "Aguardando o Passo 1.";

  const step3State = bridges.apkInstalledOnTarget
    ? "done"
    : onlineDevices.length > 0
      ? (bridges.apkBundled ? "wait" : "warn")
      : "idle";
  const step3Text = bridges.apkInstalledOnTarget
    ? "App Tokibi Companion instalado"
    : onlineDevices.length > 0
      ? (bridges.apkBundled ? "Será instalado automaticamente ao clicar abaixo" : "APK não encontrado em resources/")
      : "Verificado automaticamente ao detectar o celular.";

  const step4State = isSynced
    ? "done"
    : onlineDevices.length > 0
      ? "wait"
      : "idle";
  const step4Text = isSynced
    ? `Túnel USB ativo (127.0.0.1:${targetPort}) — sem Wi-Fi nem chave`
    : onlineDevices.length > 0
      ? `Pronto para parear na porta USB ${targetPort}`
      : "Aguardando aparelho pronto.";

  const stepIcon = (st: "done" | "warn" | "wait" | "idle"): string => {
    if (st === "done") return "✓";
    if (st === "warn") return "!";
    if (st === "wait") return "→";
    return "•";
  };

  return `
    <div class="gh-gen-card-head">
      <div>
        <strong style="font-size:14px;">Android via Cabo USB</strong>
        <div class="gh-sc-hint">Pareamento direto em 1 clique — sem Wi-Fi, IP ou QR Code.</div>
      </div>
      <span class="gh-wave-pill ${pillClass}" id="gh-adb-status-pill">${escapeHubHtml(pillText)}</span>
    </div>

    <div class="gh-usb-steps" role="list" aria-label="Etapas da conexão USB Android">
      <div class="gh-usb-step is-${step1State}" role="listitem">
        <span class="gh-usb-step-dot" aria-hidden="true">${stepIcon(step1State)}</span>
        <div class="gh-usb-step-body">
          <strong>1. Driver ADB no PC</strong>
          <span>${escapeHubHtml(step1Text)}</span>
        </div>
      </div>
      <div class="gh-usb-step is-${step2State}" role="listitem">
        <span class="gh-usb-step-dot" aria-hidden="true">${stepIcon(step2State)}</span>
        <div class="gh-usb-step-body">
          <strong>2. Cabo USB &amp; Depuração USB</strong>
          <span>${escapeHubHtml(step2Text)}</span>
          ${bridges.adbAvailable && onlineDevices.length === 0 ? `
            <div class="gh-usb-guide">
              Use cabo <strong>com dados</strong>. No Android: <em>Configurações › Sobre o telefone › toque 7× em Número da versão</em> › volte em <em>Opções do desenvolvedor › ative <strong>Depuração USB</strong></em>.
            </div>
          ` : ""}
        </div>
      </div>
      <div class="gh-usb-step is-${step3State}" role="listitem">
        <span class="gh-usb-step-dot" aria-hidden="true">${stepIcon(step3State)}</span>
        <div class="gh-usb-step-body">
          <strong>3. App Tokibi Companion</strong>
          <span>${escapeHubHtml(step3Text)}</span>
        </div>
      </div>
      <div class="gh-usb-step is-${step4State}" role="listitem">
        <span class="gh-usb-step-dot" aria-hidden="true">${stepIcon(step4State)}</span>
        <div class="gh-usb-step-body">
          <strong>4. Túnel USB local</strong>
          <span>${escapeHubHtml(step4Text)}</span>
        </div>
      </div>
    </div>

    <div class="gh-controls-row" style="align-items:center; justify-content:space-between;">
      <div class="gh-controls-row" style="gap:8px;">
        ${!bridges.adbAvailable ? `
          <button type="button" class="gh-btn is-sm is-mint" id="gh-btn-adb-install-tools" ${busy ? "disabled" : ""}>
            ${busyAction === "installing_adb" ? "Instalando ADB via winget..." : "Instalar ADB em 1 clique"}
          </button>
          <button type="button" class="gh-btn is-sm" id="gh-btn-bridge-probe" ${busy ? "disabled" : ""}>
            ${busyAction === "probing" ? "Verificando..." : "Verificar novamente"}
          </button>
        ` : onlineDevices.length > 0 ? `
          <button type="button" class="gh-btn is-sm is-mint" id="gh-btn-adb-sync" ${busy ? "disabled" : ""}>
            ${busyAction === "connecting"
              ? "Conectando via USB..."
              : isSynced
                ? "Reabrir App no USB"
                : bridges.apkInstalledOnTarget
                  ? "Conectar Android via USB"
                  : "Instalar App e Conectar USB"}
          </button>
          <button type="button" class="gh-btn is-sm" id="gh-btn-bridge-probe" ${busy ? "disabled" : ""}>Atualizar</button>
        ` : `
          <button type="button" class="gh-btn is-sm is-mint" id="gh-btn-bridge-probe" ${busy ? "disabled" : ""}>
            ${busyAction === "probing" ? "Procurando USB..." : "Verificar cabo agora"}
          </button>
        `}
      </div>
      ${bridges.adbAvailable ? `<span class="gh-sc-hint" style="display:inline-flex; align-items:center; gap:6px;"><span class="gh-usb-live-dot" aria-hidden="true"></span>Auto-detecção USB ativa</span>` : ""}
    </div>

    <label class="gh-gen-check" style="margin-top:2px;">
      <input type="checkbox" id="gh-chk-usb-auto-reconnect" ${ui.usbAutoReconnect ? "checked" : ""} />
      <span>Reconectar túnel USB automaticamente ao replugar o cabo</span>
    </label>

    <details class="gh-subdetails" data-gh-adb-advanced ${ui.adbAdvancedOpen ? "open" : ""}>
      <summary class="gh-subdetails-summary">
        <span class="gh-subdetails-title">
          <span class="gh-subdetails-chev" aria-hidden="true">▸</span>
          <span>Opções avançadas</span>
        </span>
        <span class="gh-subdetails-meta">${bridges.adbDevices.length} aparelho(s) · porta ${targetPort}</span>
      </summary>
      <div class="gh-subdetails-body">
        <div class="gh-gen-grid2">
          <label class="gh-sc-field">
            <span class="gh-sc-label">Aparelho Android</span>
            <select class="gh-input" id="gh-sel-adb-serial">
              <option value="" ${!g.connection.selectedAdbSerial ? "selected" : ""}>Automático (primeiro USB)</option>
              ${bridges.adbDevices.map((dev) => `
                <option value="${escapeHubHtml(dev.serial)}" ${g.connection.selectedAdbSerial === dev.serial ? "selected" : ""}>
                  ${escapeHubHtml(`${dev.model || dev.serial} (${dev.serial})${dev.reverseBound ? " · OK" : dev.state !== "device" ? ` · ${dev.state}` : ""}`)}
                </option>
              `).join("")}
            </select>
          </label>
          <label class="gh-sc-field">
            <span class="gh-sc-label">Porta adb reverse (0 = HTTP ${g.webhookPort})</span>
            <input type="number" class="gh-input" id="gh-inp-adb-port" min="0" max="65535" value="${g.connection.adbReversePort}" />
          </label>
        </div>

        <label class="gh-sc-field">
          <span class="gh-sc-label">Caminho manual do adb.exe (opcional)</span>
          <input type="text" class="gh-input" id="gh-inp-adb-path" value="${escapeHubHtml(g.connection.adbPath)}" maxlength="260" placeholder="Detecção automática no sistema" />
        </label>

        <label class="gh-subdetails-check">
          <input type="checkbox" id="gh-chk-adb-auto-open" ${g.connection.adbAutoOpenUrl ? "checked" : ""} />
          <span>Abrir app automaticamente ao conectar via USB</span>
        </label>

        <div class="gh-subdetails-actions">
          <button type="button" class="gh-btn is-sm" id="gh-btn-adb-sync-only" ${busy || !bridges.adbAvailable || onlineDevices.length === 0 ? "disabled" : ""}>Só ligar túnel (sem abrir app)</button>
          <button type="button" class="gh-btn is-sm" id="gh-btn-adb-install-apk" ${busy || !bridges.adbAvailable || !bridges.apkBundled || onlineDevices.length === 0 ? "disabled" : ""}>
            ${busyAction === "installing_apk" ? "Instalando APK..." : (bridges.apkInstalledOnTarget ? "Reinstalar APK" : "Instalar APK manualmente")}
          </button>
        </div>
      </div>
    </details>
  `;
}

/** Renderiza a aba `Geral` conectando `Aparência global`, `Tela`, `Mudança de página`, `Clima`, `Ping & adaptadores`, Companion `1:1` e Dispositivos.
 * @param snapshot Snapshot completo atual (entrada).
 * @param ui Estado auxiliar da seção e busca de cidades (entrada).
 * @returns HTML completo da seção `Geral`.
 */
export function renderGeneralSectionHtml(snapshot: GadgetsHubSnapshot, ui: GadgetsSectionsRenderState): string {
  const g = snapshot.config.general;
  const d = g.display;
  const wx = g.weather;
  const pg = g.ping;
  const sig = snapshot.liveSignals;
  const sys = snapshot.system;
  const categories = [
    { id: "appearance", label: "Aparência & Tela", sub: "Estilo, tema, relógio e OLED" },
    { id: "pages", label: "Páginas & Retorno", sub: "Troca automática e toque" },
    { id: "network", label: "Clima & Rede", sub: "Open-Meteo, ping e adaptadores" },
    { id: "companion", label: "Companion", sub: "Personagem, traje e reações" },
    { id: "ai", label: "IA & Hooks", sub: "Provedores, cotas e CLIs" },
    { id: "devices", label: "Dispositivos", sub: "Android USB, ESP32-S3 e rede local" },
  ];
  const tab = categories.some((c) => c.id === ui.generalCategory) ? ui.generalCategory : "appearance";
  const show = (c: string) => tab === c;
  const rulesPaused = Boolean(snapshot.rulesPausedUntilEpoch && snapshot.rulesPausedUntilEpoch * 1000 > Date.now());
  const liveComp = resolveLiveCompanionState(g, snapshot.liveSignals, snapshot.config.pages[0]?.id ?? "home", snapshot.activeRuleIds, rulesPaused, false);
  const wxLatText = Number.isFinite(wx.latitude) ? Number(wx.latitude).toFixed(4) : "-23.5470";
  const wxLonText = Number.isFinite(wx.longitude) ? Number(wx.longitude).toFixed(4) : "-46.6360";
  const accentPresets = ["#2ee0b6", "#38bdf8", "#a78bfa", "#f59e0b", "#f06c4e", "#40d67e"];
  const aiCfg = g.ai || makeDefaultAiConfig();
  const aiQuotas = sig.aiQuotas || [];
  const aiHooks = sig.aiHooks || [];
  const ghSummary = sig.githubSummary;
  const aiQuotaBadge = (provId: string, enabled: boolean): string => {
    if (!enabled) return `<span class="gh-wave-pill is-w2">Desativado</span>`;
    const match = aiQuotas.find((q) => q.provider === provId);
    if (!match) return `<span class="gh-wave-pill is-w2">Aguardando</span>`;
    if (match.status === "ready") return `<span class="gh-wave-pill is-w1">${escapeHubHtml(match.planLabel || "Conectado")}</span>`;
    if (match.status === "needs_auth") return `<span class="gh-wave-pill is-w3">Sem login</span>`;
    return `<span class="gh-wave-pill is-w2">${escapeHubHtml(match.authBadge || "Local")}</span>`;
  };
  const pingDisabled = !pg.host.trim();
  const pingBadgeText = pingDisabled
    ? "Desativado"
    : sys.pingOk && sys.pingMs !== null
      ? `Online · ${sys.pingMs} ms (${sys.pingHost || pg.host})`
      : `Sem resposta · ${sys.pingHost || pg.host}`;
  const pingBadgeCls = pingDisabled ? "is-w2" : (sys.pingOk ? "is-w1" : "is-w3");

  return `
    <div class="gh-gen-shell">
      <aside class="gh-card gh-gen-nav" aria-label="Categorias de configurações gerais">
        <div class="gh-gen-nav-head">
          <strong style="font-size:13.5px;">Configurações</strong>
          <span class="gh-sc-hint">Preferências locais do Hub</span>
        </div>
        <div class="gh-gen-nav-list">
          ${categories.map((cat) => `
            <button type="button" class="gh-gen-nav-btn" data-gh-gen-cat="${cat.id}" aria-pressed="${tab === cat.id}">
              <strong>${escapeHubHtml(cat.label)}</strong>
              <span>${escapeHubHtml(cat.sub)}</span>
            </button>
          `).join("")}
        </div>
      </aside>

      <div class="gh-gen-main">
        ${show("appearance") ? `
          <div class="gh-card" data-gh-card="global-appearance">
            <div class="gh-gen-card-head">
              <div>
                <strong style="font-size:14px;">Aparência &amp; Estilo Global</strong>
                <div class="gh-sc-hint">Vale na prévia e no celular depois de <strong>Salvar</strong>. No ESP32-S3 só o tema de fundo e a cor de destaque mudam.</div>
              </div>
              <div class="gh-controls-row">
                <button type="button" class="gh-btn is-sm is-mint" id="gh-btn-app-jump-preview">Abrir prévia ↗</button>
                <button type="button" class="gh-btn is-sm" id="gh-btn-app-reset">Restaurar padrão</button>
              </div>
            </div>

            <div class="gh-gen-grid3">
              <label class="gh-sc-field">
                <span class="gh-sc-label">Superfície dos cartões</span>
                <select class="gh-input" id="gh-sel-app-surface" data-gh-gen-str="display.surface">
                  <option value="inherit" ${d.surface === "inherit" ? "selected" : ""}>Herdar tema</option>
                  <option value="original" ${d.surface === "original" ? "selected" : ""}>Original OLED</option>
                  <option value="rounded" ${d.surface === "rounded" ? "selected" : ""}>Arredondado (20px)</option>
                  <option value="flat" ${d.surface === "flat" ? "selected" : ""}>Plano (0px)</option>
                  <option value="content" ${d.surface === "content" ? "selected" : ""}>Bloco elevado</option>
                  <option value="seamless" ${d.surface === "seamless" ? "selected" : ""}>Sem bordas (seamless)</option>
                </select>
              </label>
              <label class="gh-sc-field">
                <span class="gh-sc-label">Família tipográfica</span>
                <select class="gh-input" id="gh-sel-app-font" data-gh-gen-str="display.font">
                  <option value="original" ${d.font === "original" ? "selected" : ""}>Original do sistema</option>
                  <option value="sans" ${d.font === "sans" ? "selected" : ""}>Sans limpa (Inter)</option>
                  <option value="rounded" ${d.font === "rounded" ? "selected" : ""}>Arredondada</option>
                  <option value="condensed" ${d.font === "condensed" ? "selected" : ""}>Condensada (técnica)</option>
                  <option value="serif" ${d.font === "serif" ? "selected" : ""}>Serifada editorial</option>
                  <option value="mono" ${d.font === "mono" ? "selected" : ""}>Monoespaçada</option>
                </select>
              </label>
              <label class="gh-sc-field">
                <span class="gh-sc-label">Tema de fundo</span>
                <select class="gh-input" id="gh-sel-scr-theme" data-gh-gen-str="display.theme">
                  <option value="default" ${d.theme === "default" ? "selected" : ""}>Tokibi Padrão (#05070a)</option>
                  <option value="amoled" ${d.theme === "amoled" ? "selected" : ""}>AMOLED Preto (#000000)</option>
                  <option value="midnight" ${d.theme === "midnight" ? "selected" : ""}>Midnight Azul (#070b14)</option>
                  <option value="graphite" ${d.theme === "graphite" ? "selected" : ""}>Grafite (#101318)</option>
                </select>
              </label>
            </div>

            <div class="gh-gen-grid3">
              <label class="gh-sc-field">
                <span class="gh-sc-label">Estilo da borda</span>
                <select class="gh-input" id="gh-sel-app-border" data-gh-gen-str="display.border">
                  <option value="original" ${d.border === "original" ? "selected" : ""}>Original</option>
                  <option value="hairline" ${d.border === "hairline" ? "selected" : ""}>Linha fina (Hairline)</option>
                  <option value="accent" ${d.border === "accent" ? "selected" : ""}>Cor de destaque</option>
                  <option value="none" ${d.border === "none" ? "selected" : ""}>Sem borda</option>
                </select>
              </label>
              <label class="gh-sc-field">
                <span class="gh-sc-label">Sombra dos widgets</span>
                <select class="gh-input" id="gh-sel-app-shadow" data-gh-gen-str="display.shadow">
                  <option value="original" ${d.shadow === "original" ? "selected" : ""}>Original (OLED puro)</option>
                  <option value="none" ${d.shadow === "none" ? "selected" : ""}>Nenhuma</option>
                  <option value="soft" ${d.shadow === "soft" ? "selected" : ""}>Sombra suave</option>
                </select>
              </label>
              <div class="gh-sc-field">
                <span class="gh-sc-label">Cor de destaque (${escapeHubHtml(d.accent)})</span>
                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; min-height:32px;">
                  <input type="color" id="gh-inp-scr-accent" data-gh-gen-str="display.accent" value="${escapeHubHtml(d.accent)}" style="width:34px; height:26px; padding:1px; background:var(--gh-bg-deep); border:1px solid var(--gh-border); border-radius:6px; cursor:pointer;" />
                  ${accentPresets.map((hex) => `<button type="button" class="gh-gen-swatch" data-gh-accent-preset="${hex}" style="background:${hex};" aria-pressed="${d.accent.toLowerCase() === hex}" title="${hex}"></button>`).join("")}
                </div>
              </div>
            </div>

            <div class="gh-gen-grid3">
              <label class="gh-sc-field">
                <span class="gh-sc-label">Barra de páginas</span>
                <select class="gh-input" id="gh-sel-scr-pagebar" data-gh-gen-str="display.pageBar">
                  <option value="dots" ${d.pageBar === "dots" ? "selected" : ""}>Pontos compactos</option>
                  <option value="auto" ${d.pageBar === "auto" ? "selected" : ""}>Automática (discreta)</option>
                  <option value="bar" ${d.pageBar === "bar" ? "selected" : ""}>Barra com nomes</option>
                </select>
              </label>
              <label class="gh-sc-field">
                <span class="gh-sc-label">Lado da barra de páginas</span>
                <select class="gh-input" id="gh-sel-scr-pagebarside" data-gh-gen-str="display.pageBarSide">
                  <option value="bottom" ${d.pageBarSide === "bottom" ? "selected" : ""}>Inferior (padrão)</option>
                  <option value="left" ${d.pageBarSide === "left" ? "selected" : ""}>Esquerda</option>
                  <option value="right" ${d.pageBarSide === "right" ? "selected" : ""}>Direita</option>
                </select>
              </label>
              <label class="gh-sc-field">
                <span class="gh-sc-label">Idioma das datas / Orientação (app Android)</span>
                <div class="gh-gen-pair-inline">
                  <select class="gh-input" id="gh-sel-scr-lang" data-gh-gen-str="display.language" aria-label="Idioma do painel">
                    <option value="pt-BR" ${d.language === "pt-BR" ? "selected" : ""}>PT-BR</option>
                    <option value="en" ${d.language === "en" ? "selected" : ""}>EN</option>
                  </select>
                  <select class="gh-input" id="gh-sel-scr-orient" data-gh-gen-str="display.orientation" aria-label="Orientação da tela">
                    <option value="landscape" ${d.orientation === "landscape" ? "selected" : ""}>Paisagem</option>
                    <option value="portrait" ${d.orientation === "portrait" ? "selected" : ""}>Retrato</option>
                    <option value="auto" ${d.orientation === "auto" ? "selected" : ""}>Auto</option>
                  </select>
                </div>
              </label>
            </div>

            <div class="gh-gen-sliders-grid">
              ${renderOptionalSliderRow("Tamanho da fonte", "fontSize", d.fontSize, 10, 24, 14)}
              ${renderOptionalSliderRow("Raio dos cantos", "radius", d.radius, 0, 24, d.cornerRadius)}
              ${renderOptionalSliderRow("Espaço entre widgets", "widgetGap", d.widgetGap, 0, 24, 8)}
              ${renderOptionalSliderRow("Padding do widget", "widgetPadding", d.widgetPadding, 0, 24, 12)}
              ${renderOptionalSliderRow("Margem da página", "pagePadding", d.pagePadding, 0, 32, 14)}
              <label class="gh-sc-field">
                <span class="gh-sc-label">Página na pré-visualização</span>
                <select class="gh-input" id="gh-sel-app-preview-page" data-gh-gen-str="display.previewPageId">
                  <option value="">(Página atual no editor)</option>
                  ${snapshot.config.pages.map((p) => `<option value="${escapeHubHtml(p.id)}" ${d.previewPageId === p.id ? "selected" : ""}>${escapeHubHtml(p.name)}</option>`).join("")}
                </select>
              </label>
            </div>
          </div>

          <div class="gh-card" data-gh-card="screen">
            <strong style="font-size:14px;">Tela, Proteção OLED &amp; Modo Noturno</strong>
            <div class="gh-sc-hint">Vale no celular depois de <strong>Salvar</strong>. Itens com <strong>(APK)</strong> usam sensores ou botões e só funcionam no app Android; no iPhone o escurecimento é simulado na tela.</div>
            <div class="gh-gen-groups3">
              <div class="gh-gen-subcard">
                <span class="gh-gen-subcard-title">Relógio &amp; Mídia</span>
                <label class="gh-gen-check"><input type="checkbox" data-gh-gen-bool="display.showSeconds" ${d.showSeconds ? "checked" : ""} /><span>Mostrar segundos no relógio</span></label>
                <label class="gh-gen-check"><input type="checkbox" data-gh-gen-bool="display.hour12" ${d.hour12 ? "checked" : ""} /><span>Formato 12 horas</span></label>
                <label class="gh-gen-check"><input type="checkbox" data-gh-gen-bool="display.artTint" ${d.artTint ? "checked" : ""} /><span>Fundo adaptativo pela capa da música</span></label>
                <label class="gh-gen-check"><input type="checkbox" data-gh-gen-bool="display.controlsTop" ${d.controlsTop ? "checked" : ""} /><span>Controles de mídia no topo</span></label>
              </div>

              <div class="gh-gen-subcard">
                <span class="gh-gen-subcard-title">Dispositivo &amp; OLED</span>
                <label class="gh-gen-check"><input type="checkbox" data-gh-gen-bool="display.burnInShift" ${d.burnInShift ? "checked" : ""} /><span>Deslocamento anti burn-in OLED</span></label>
                <label class="gh-gen-check"><input type="checkbox" data-gh-gen-bool="display.vibrate" ${d.vibrate ? "checked" : ""} /><span>Vibração háptica ao tocar</span></label>
                <label class="gh-gen-check"><input type="checkbox" data-gh-gen-bool="display.finishToast" ${d.finishToast ? "checked" : ""} /><span>Avisar quando o timer para dormir terminar</span></label>
                <label class="gh-gen-check"><input type="checkbox" data-gh-gen-bool="display.volumeKeys" ${d.volumeKeys ? "checked" : ""} /><span>Botões de volume mudam o som do PC (APK)</span></label>
                <label class="gh-gen-check"><input type="checkbox" data-gh-gen-bool="display.autoBrightness" ${d.autoBrightness ? "checked" : ""} /><span>Brilho automático ambiente (APK)</span></label>
                <label class="gh-gen-check"><input type="checkbox" data-gh-gen-bool="display.proximityWake" ${d.proximityWake ? "checked" : ""} /><span>Acordar tela por proximidade (APK)</span></label>
                <label class="gh-sc-field" style="margin-top:4px;"><span class="gh-sc-label">Esmaecer após ociosidade (min, 0=nunca)</span><input type="number" class="gh-input" min="0" max="1440" data-gh-gen-num="display.idleDimMin" value="${d.idleDimMin}" /></label>
              </div>

              <div class="gh-gen-subcard">
                <span class="gh-gen-subcard-title">Modo Noturno</span>
                <label class="gh-gen-check"><input type="checkbox" data-gh-gen-topbool="nightEnabled" ${g.nightEnabled ? "checked" : ""} /><span>Ativar modo noturno programado</span></label>
                <div class="gh-gen-pair-inline">
                  <label class="gh-sc-field"><span class="gh-sc-label">De</span><input type="time" class="gh-input" data-gh-gen-top="nightStart" value="${escapeHubHtml(g.nightStart)}" /></label>
                  <label class="gh-sc-field"><span class="gh-sc-label">Até</span><input type="time" class="gh-input" data-gh-gen-top="nightEnd" value="${escapeHubHtml(g.nightEnd)}" /></label>
                </div>
                <label class="gh-gen-check"><input type="checkbox" data-gh-gen-bool="display.nightWhenDark" ${d.nightWhenDark ? "checked" : ""} /><span>Ativar automaticamente no escuro (APK)</span></label>
                <label class="gh-gen-check"><input type="checkbox" data-gh-gen-bool="display.nightWhenUnreachable" ${d.nightWhenUnreachable ? "checked" : ""} /><span>Ativar se o PC ficar offline</span></label>
                <label class="gh-sc-field"><span class="gh-sc-label">Atraso se PC offline (min)</span><input type="number" class="gh-input" min="1" max="30" data-gh-gen-num="display.unreachableNightDelayMin" value="${d.unreachableNightDelayMin}" /></label>
                <label class="gh-sc-field"><span class="gh-sc-label" data-gh-night-pct-label>Brilho noturno (${d.nightBrightnessPercent}%)</span><input type="range" min="1" max="30" data-gh-gen-num="display.nightBrightnessPercent" value="${d.nightBrightnessPercent}" style="--range-fill:${(((Math.max(1, Math.min(30, d.nightBrightnessPercent)) - 1) / 29) * 100).toFixed(2)}%;" /></label>
              </div>
            </div>
          </div>
        ` : ""}

        ${show("pages") ? `
          <div class="gh-card" data-gh-card="page-switching">
            <div>
              <strong style="font-size:14px;">Páginas &amp; Retorno Automático</strong>
              <div class="gh-sc-hint">Define a página inicial e evita trocas bruscas quando você está mexendo no aparelho.</div>
            </div>
            <div class="gh-gen-grid3">
              <label class="gh-sc-field">
                <span class="gh-sc-label">Página inicial</span>
                <select class="gh-input" id="gh-sel-pg-home" data-gh-gen-str="display.homePage">${snapshot.config.pages.map((p) => `<option value="${escapeHubHtml(p.id)}" ${d.homePage === p.id ? "selected" : ""}>${escapeHubHtml(p.name)}</option>`).join("")}</select>
              </label>
              <label class="gh-sc-field">
                <span class="gh-sc-label">Retornar à inicial após (s, 0=nunca)</span>
                <input type="number" class="gh-input" id="gh-inp-pg-idlereturn" min="0" max="3600" data-gh-gen-num="display.idleReturnSec" value="${d.idleReturnSec}" />
              </label>
              <label class="gh-sc-field">
                <span class="gh-sc-label">Contagem antes de trocar por regra (s)</span>
                <input type="number" class="gh-input" id="gh-inp-pg-countdown" min="0" max="30" data-gh-gen-num="display.switchCountdownSec" value="${d.switchCountdownSec}" />
              </label>
            </div>
            <div class="gh-gen-grid3">
              <label class="gh-sc-field">
                <span class="gh-sc-label">Tolerância após toque (s)</span>
                <input type="number" class="gh-input" id="gh-inp-pg-touchgrace" min="0" max="600" data-gh-gen-num="display.touchGraceSec" value="${d.touchGraceSec}" />
              </label>
              <label class="gh-sc-field">
                <span class="gh-sc-label">Permanência mínima antes de trocar (s)</span>
                <input type="number" class="gh-input" id="gh-inp-pg-mindwell" min="0" max="600" data-gh-gen-num="display.minDwellSec" value="${d.minDwellSec}" />
              </label>
              <label class="gh-sc-field">
                <span class="gh-sc-label">Bloqueio manual máximo ao segurar (min)</span>
                <input type="number" class="gh-input" id="gh-inp-pg-holdmax" min="0" max="1440" data-gh-gen-num="display.holdMaxMin" value="${d.holdMaxMin}" />
              </label>
            </div>
            <div class="gh-sc-hint">No aparelho, segure o título, o ponto da página atual ou o botão ⊞ para travar ou destravar. 0 no bloqueio desativa o gesto. O retorno por página é escolhido em cada página.</div>
          </div>
        ` : ""}

        ${show("network") ? `
          <div class="gh-gen-two-col">
            <div class="gh-card" data-gh-card="weather">
              <div class="gh-gen-card-head">
                <div>
                  <strong style="font-size:14px;">Clima (Open-Meteo)</strong>
                  <div class="gh-sc-hint">Uma cidade só para o app: Painel, celular, placa, Notch, barra e Área de Trabalho.</div>
                </div>
                <span class="gh-wave-pill ${sig.weatherErrorCode || sig.weatherTempC == null ? "is-w3" : "is-w1"}" id="gh-wx-live-pill">
                  ${escapeHubHtml(weatherStatusText(sig, wx.temperatureUnit))}
                </span>
              </div>
              <div class="gh-controls-row">
                <input type="search" class="gh-input" id="gh-inp-wx-query" style="flex:1; min-width:170px;" value="${escapeHubHtml(ui.weatherQuery)}" placeholder="Buscar cidade..." />
                <button type="button" class="gh-btn is-sm is-mint" id="gh-btn-wx-search">Pesquisar</button>
                <button type="button" class="gh-btn is-sm" id="gh-btn-wx-auto">Localizar</button>
                <button type="button" class="gh-btn is-sm" id="gh-btn-wx-refresh">Atualizar</button>
              </div>
              ${ui.weatherSearchStatus ? `<span class="gh-sc-hint" id="gh-wx-status">${escapeHubHtml(ui.weatherSearchStatus)}</span>` : ""}
              ${ui.weatherResults.length > 0 ? `
                <div class="gh-wx-results" id="gh-wx-results" role="list" aria-label="Cidades encontradas no Open-Meteo">
                  ${ui.weatherResults.map((cand, ci) => `
                    <button type="button" class="gh-wx-choice" data-gh-wx-pick="${ci}">
                      <span><strong>${escapeHubHtml(cand.name)}</strong>${cand.region || cand.countryCode ? ` · ${escapeHubHtml([cand.region, cand.countryCode].filter(Boolean).join(" · "))}` : ""}</span>
                      <code style="color:var(--gh-dim); font-size:10.5px;">${cand.latitude.toFixed(4)}, ${cand.longitude.toFixed(4)}</code>
                    </button>
                  `).join("")}
                </div>
              ` : ""}
              <div class="gh-gen-grid3">
                <label class="gh-sc-field">
                  <span class="gh-sc-label">Nome exibido</span>
                  <input type="text" class="gh-input" id="gh-inp-wx-city" value="${escapeHubHtml(wx.city)}" maxlength="64" />
                </label>
                <label class="gh-sc-field">
                  <span class="gh-sc-label">Latitude</span>
                  <input type="number" step="0.0001" min="-90" max="90" class="gh-input" id="gh-inp-wx-lat" value="${escapeHubHtml(wxLatText)}" />
                </label>
                <label class="gh-sc-field">
                  <span class="gh-sc-label">Longitude</span>
                  <input type="number" step="0.0001" min="-180" max="180" class="gh-input" id="gh-inp-wx-lon" value="${escapeHubHtml(wxLonText)}" />
                </label>
              </div>
              <div class="gh-gen-grid2">
                <label class="gh-sc-field">
                  <span class="gh-sc-label">Unidade</span>
                  <select class="gh-input" id="gh-sel-wx-unit">
                    <option value="celsius" ${wx.temperatureUnit === "celsius" ? "selected" : ""}>Celsius (°C)</option>
                    <option value="fahrenheit" ${wx.temperatureUnit === "fahrenheit" ? "selected" : ""}>Fahrenheit (°F)</option>
                  </select>
                </label>
                <label class="gh-sc-field">
                  <span class="gh-sc-label">Modelo de previsão</span>
                  <select class="gh-input" id="gh-sel-wx-model">
                    <option value="auto" ${wx.forecastModel === "auto" ? "selected" : ""}>Automático (Open-Meteo)</option>
                    <option value="gfs_seamless" ${wx.forecastModel === "gfs_seamless" ? "selected" : ""}>GFS (NOAA)</option>
                    <option value="ecmwf_ifs025" ${wx.forecastModel === "ecmwf_ifs025" ? "selected" : ""}>ECMWF IFS (0.25°)</option>
                    <option value="icon_seamless" ${wx.forecastModel === "icon_seamless" ? "selected" : ""}>ICON (DWD)</option>
                    <option value="ukmo_seamless" ${wx.forecastModel === "ukmo_seamless" ? "selected" : ""}>UKMO (Met Office)</option>
                  </select>
                </label>
              </div>
              <div class="gh-gen-card-foot">
                <span class="gh-sc-hint">Automático e GFS fornecem todos os dados (incluindo chance de chuva).</span>
                <button type="button" class="gh-btn is-sm is-mint" id="gh-btn-wx-apply">Aplicar clima</button>
              </div>
            </div>

            <div class="gh-card" data-gh-card="ping-network">
              <div class="gh-gen-card-head">
                <div>
                  <strong style="font-size:14px;">Ping &amp; Rede</strong>
                  <div class="gh-sc-hint">Latência ICMP nativa e adaptadores somados no tráfego RX/TX.</div>
                </div>
                <span class="gh-wave-pill ${pingBadgeCls}" id="gh-ping-live-pill">${escapeHubHtml(pingBadgeText)}</span>
              </div>
              <div class="gh-controls-row">
                <input type="text" class="gh-input" id="gh-inp-ping-host" style="flex:1; min-width:160px;" value="${escapeHubHtml(pg.host)}" maxlength="128" placeholder="Alvo (ex.: 1.1.1.1 ou vazio)" aria-label="Alvo do Ping" />
                <button type="button" class="gh-btn is-sm" data-gh-ping-preset="1.1.1.1">1.1.1.1</button>
                <button type="button" class="gh-btn is-sm" data-gh-ping-preset="8.8.8.8">8.8.8.8</button>
                <button type="button" class="gh-btn is-sm" data-gh-ping-preset="">Desativar</button>
                <button type="button" class="gh-btn is-sm is-mint" id="gh-btn-ping-apply">Testar</button>
              </div>
              <div class="gh-gen-card-head">
                <span class="gh-sc-label" id="gh-ping-adapters-label">Adaptadores (${pg.selectedAdapters.length === 0 ? "Automático — todos ativos" : `${pg.selectedAdapters.length} selecionado(s)`})</span>
                <button type="button" class="gh-btn is-sm" id="gh-btn-ping-auto-adapters" ${pg.selectedAdapters.length === 0 ? "disabled" : ""}>Automático</button>
              </div>
              <div class="gh-adapter-list" id="gh-net-adapter-list">
                ${sys.netAdapters.length > 0 ? sys.netAdapters.map((ad) => {
                  const isChecked = pg.selectedAdapters.some((sel) => sel.toLowerCase() === ad.id.toLowerCase() || sel.toLowerCase() === ad.name.toLowerCase());
                  return `
                    <label class="gh-adapter-row" title="${escapeHubHtml(ad.name)}">
                      <span class="gh-adapter-name-wrap">
                        <input type="checkbox" data-gh-ping-adapter="${escapeHubHtml(ad.id)}" data-gh-adapter-name="${escapeHubHtml(ad.name)}" ${isChecked ? "checked" : ""} />
                        <strong class="gh-adapter-name">${escapeHubHtml(ad.name)}</strong>
                      </span>
                      <span class="gh-adapter-meta">
                        <span class="gh-adapter-rate" data-gh-adapter-rate="${escapeHubHtml(ad.id)}">↓ ${ad.rxKbps} · ↑ ${ad.txKbps} KB/s</span>
                        <span class="gh-wave-pill ${ad.active ? "is-w1" : "is-w2"}" data-gh-adapter-badge="${escapeHubHtml(ad.id)}">${ad.active ? "Ativo" : "Ignorado"}</span>
                      </span>
                    </label>
                  `;
                }).join("") : `<span class="gh-sc-hint">Nenhum adaptador físico ativo enumerado ainda; o modo automático monitora assim que a interface responder.</span>`}
              </div>
            </div>
          </div>
        ` : ""}

        ${show("companion") ? `
          <div class="gh-card">
            <div class="gh-gen-card-head">
              <div>
                <strong style="font-size:14px;">Companion Tokibi</strong>
                <div class="gh-sc-hint">Espelha personagem, traje e reações de Música, Foco e IA.</div>
              </div>
              <div style="display:flex; align-items:center; gap:8px; padding:4px 10px; border-radius:10px; background:var(--gh-bg-deep); border:1px solid rgba(46,224,182,0.32);">
                ${renderCompanionSpriteHtml(snapshot.config, liveComp.anim, ui.tick, 44)}
                <span style="font-size:11px; color:var(--gh-mint); font-weight:600;" data-gh-comp-badge>${escapeHubHtml(liveComp.badge)}</span>
              </div>
            </div>
            <div class="gh-gen-grid2">
              <label class="gh-sc-field">
                <span class="gh-sc-label">Personagem</span>
                <select class="gh-input" data-gh-gen-str="companion.characterId">
                  <option value="tokibi_maguinho" selected>Tokibi · Guardião Artífice</option>
                </select>
              </label>
              <label class="gh-sc-field">
                <span class="gh-sc-label">Traje do Maguinho</span>
                <select class="gh-input" data-gh-gen-str="companion.outfitId" ${g.companion.characterId !== "tokibi_maguinho" ? "disabled" : ""}>
                  <option value="marfim_solar" ${g.companion.outfitId === "marfim_solar" ? "selected" : ""}>Relíquia Marfim (Solar)</option>
                  <option value="musgo_relicario" ${g.companion.outfitId === "musgo_relicario" ? "selected" : ""}>Musgo Relicário</option>
                  <option value="obsidiana_arcana" ${g.companion.outfitId === "obsidiana_arcana" ? "selected" : ""}>Obsidiana Arcana</option>
                  <option value="carmesim_forja" ${g.companion.outfitId === "carmesim_forja" ? "selected" : ""}>Carmesim da Forja</option>
                </select>
              </label>
            </div>
            <div class="gh-gen-grid3">
              <label class="gh-gen-check"><input type="checkbox" data-gh-gen-bool="companion.reactMusic" ${g.companion.reactMusic ? "checked" : ""} /><span>Dançar quando tocar música</span></label>
              <label class="gh-gen-check"><input type="checkbox" data-gh-gen-bool="companion.reactAi" ${g.companion.reactAi ? "checked" : ""} /><span>Alertar quando IA aguardar</span></label>
              <label class="gh-gen-check"><input type="checkbox" data-gh-gen-bool="companion.reactFocus" ${g.companion.reactFocus ? "checked" : ""} /><span>Entrar em foco durante Pomodoro</span></label>
            </div>
          </div>
        ` : ""}

        ${show("ai") ? `
          <div class="gh-card" data-gh-card="ai-providers">
            <div class="gh-gen-card-head">
              <div>
                <strong style="font-size:14px;">IA, Cotas &amp; GitHub CLI</strong>
                <div class="gh-sc-hint">Leitura somente local de sessões e limites oficiais, sem armazenar segredos ou prompts.</div>
              </div>
              <button type="button" class="gh-btn is-sm is-mint" id="gh-btn-ai-refresh">Atualizar agora</button>
            </div>
            <div class="gh-gen-grid3">
              <label class="gh-row-pill" style="justify-content:space-between;">
                <span class="gh-gen-check"><input type="checkbox" data-gh-ai-bool="claudeEnabled" ${aiCfg.claudeEnabled ? "checked" : ""} /><span>Claude Code</span></span>
                ${aiQuotaBadge("claude", aiCfg.claudeEnabled)}
              </label>
              <label class="gh-row-pill" style="justify-content:space-between;">
                <span class="gh-gen-check"><input type="checkbox" data-gh-ai-bool="codexEnabled" ${aiCfg.codexEnabled ? "checked" : ""} /><span>Codex CLI</span></span>
                ${aiQuotaBadge("codex", aiCfg.codexEnabled)}
              </label>
              <label class="gh-row-pill" style="justify-content:space-between;">
                <span class="gh-gen-check"><input type="checkbox" data-gh-ai-bool="chatgptEnabled" ${aiCfg.chatgptEnabled ? "checked" : ""} /><span>ChatGPT</span></span>
                ${aiQuotaBadge("chatgpt", aiCfg.chatgptEnabled)}
              </label>
              <label class="gh-row-pill" style="justify-content:space-between;">
                <span class="gh-gen-check"><input type="checkbox" data-gh-ai-bool="antigravityEnabled" ${aiCfg.antigravityEnabled ? "checked" : ""} /><span>Antigravity IDE</span></span>
                ${aiQuotaBadge("antigravity", aiCfg.antigravityEnabled)}
              </label>
              <label class="gh-row-pill" style="justify-content:space-between;">
                <span class="gh-gen-check"><input type="checkbox" data-gh-ai-bool="githubEnabled" ${aiCfg.githubEnabled ? "checked" : ""} /><span>GitHub CLI</span></span>
                <span class="gh-wave-pill ${!aiCfg.githubEnabled ? "is-w2" : (ghSummary?.status === "ready" ? "is-w1" : (ghSummary?.status === "needs_auth" ? "is-w3" : "is-w2"))}">
                  ${escapeHubHtml(!aiCfg.githubEnabled ? "Desativado" : (ghSummary?.status === "ready" ? `@${ghSummary.handle}` : (ghSummary?.status === "needs_auth" ? "Sem login" : "Aguardando")))}
                </span>
              </label>
              <label class="gh-sc-field">
                <span class="gh-sc-label">Exibição dos anéis de cota</span>
                <select class="gh-input" id="gh-sel-ai-quota-mode">
                  <option value="remaining" ${aiCfg.quotaDisplay === "remaining" ? "selected" : ""}>Percentual restante</option>
                  <option value="used" ${aiCfg.quotaDisplay === "used" ? "selected" : ""}>Percentual consumido</option>
                </select>
              </label>
            </div>
          </div>

          <div class="gh-card" data-gh-card="ai-hooks">
            <div class="gh-gen-card-head">
              <div>
                <strong style="font-size:14px;">Hooks de Clientes CLI</strong>
                <div class="gh-sc-hint">Altera configurações somente com prévia de diff e backup <code>.tokibi-bak</code>, preservando hooks de terceiros.</div>
              </div>
              ${ui.aiHookFeedback ? `<span id="gh-ai-hooks-feedback" class="gh-wave-pill ${ui.aiHookFeedbackIsError ? "is-w3" : "is-w1"}">${escapeHubHtml(ui.aiHookFeedback)}</span>` : ""}
            </div>
            <div style="display:grid; gap:8px;">
              ${aiHooks.map((hk) => {
                const busy = ui.aiHookBusyProvider === hk.provider;
                return `
                  <div class="gh-row-pill" style="flex-wrap:wrap; justify-content:space-between; gap:8px; padding:10px 12px;">
                    <div style="display:grid; gap:2px; min-width:220px;">
                      <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                        <strong>${escapeHubHtml(hk.providerLabel)}</strong>
                        <code style="font-size:10.5px; color:var(--gh-dim);">${escapeHubHtml(hk.configPathMasked)}</code>
                        <span class="gh-wave-pill ${hk.installed ? "is-w1" : "is-w2"}">${hk.installed ? `Instalado (${hk.hooksCount})` : "Não instalado"}</span>
                        ${hk.thirdPartyHooksCount > 0 ? `<span class="gh-wave-pill is-w1">${hk.thirdPartyHooksCount} externo(s)</span>` : ""}
                      </div>
                      <div class="gh-sc-hint">${escapeHubHtml(hk.statusNote)}</div>
                    </div>
                    <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                      <button type="button" class="gh-btn is-sm" data-gh-ai-hook-preview="${escapeHubHtml(hk.provider)}" ${busy ? "disabled" : ""}>Prévia diff</button>
                      <button type="button" class="gh-btn is-sm is-mint" data-gh-ai-hook-install="${escapeHubHtml(hk.provider)}" ${busy ? "disabled" : ""}>${hk.installed ? "Reinstalar" : "Instalar hooks"}</button>
                      ${hk.installed ? `<button type="button" class="gh-btn is-sm is-red" data-gh-ai-hook-uninstall="${escapeHubHtml(hk.provider)}" ${busy ? "disabled" : ""}>Remover Tokibi</button>` : ""}
                    </div>
                  </div>
                `;
              }).join("") || `<span class="gh-sc-hint">Carregando status dos arquivos locais de configuração CLI...</span>`}
            </div>
            ${ui.aiHookPreview ? `
              <div style="margin-top:8px; padding:12px; border-radius:12px; border:1px solid rgba(46,224,182,0.35); background:var(--gh-bg-deep); display:grid; gap:8px;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                  <strong>Prévia de alterações · ${escapeHubHtml(ui.aiHookPreview.configPathMasked)}</strong>
                  <span class="gh-sc-hint">Eventos: ${escapeHubHtml(ui.aiHookPreview.eventsToAdd.join(", "))} · ${ui.aiHookPreview.preservedThirdPartyCount} entrada(s) externa(s) intacta(s)</span>
                </div>
                <div class="gh-gen-grid2">
                  <div style="display:grid; gap:4px;">
                    <span class="gh-sc-label">Antes</span>
                    <pre style="margin:0; padding:8px; border-radius:8px; background:var(--gh-bg-deep); border:1px solid var(--gh-border-sub); font-size:10.5px; max-height:150px; overflow:auto; white-space:pre-wrap;">${escapeHubHtml(ui.aiHookPreview.beforeExcerpt)}</pre>
                  </div>
                  <div style="display:grid; gap:4px;">
                    <span class="gh-sc-label">Depois (com backup .tokibi-bak)</span>
                    <pre style="margin:0; padding:8px; border-radius:8px; background:var(--gh-bg-deep); border:1px solid var(--gh-border-sub); font-size:10.5px; max-height:150px; overflow:auto; white-space:pre-wrap;">${escapeHubHtml(ui.aiHookPreview.afterExcerpt)}</pre>
                  </div>
                </div>
                <div class="gh-sc-hint">${escapeHubHtml(ui.aiHookPreview.trustHint)}</div>
                <div style="display:flex; gap:8px; justify-content:flex-end;">
                  <button type="button" class="gh-btn is-sm" id="gh-btn-ai-preview-close">Fechar prévia</button>
                  <button type="button" class="gh-btn is-sm is-mint" data-gh-ai-hook-install="${escapeHubHtml(ui.aiHookPreview.provider)}">Confirmar e Instalar</button>
                </div>
              </div>
            ` : ""}
          </div>
        ` : ""}

        ${show("devices") ? `
          <div class="gh-gen-two-col is-devices">
            <div class="gh-card gh-bridge-card" data-gh-card="adb-bridge">
              ${renderAdbBridgeInnerHtml(snapshot, ui)}
            </div>

            <div class="gh-card gh-bridge-card" data-gh-card="esp32-bridge">
              <div class="gh-gen-card-head">
                <div>
                  <strong style="font-size:14px;">Bridge ESP32-S3 (480×320)</strong>
                  <div class="gh-sc-hint">Para a ES3C35P com firmware Tokibi, escolha Serial USB (COM) e, no envio manual, Estado compacto. O envio automático usa Estado compacto pela COM escolhida.</div>
                </div>
                <span class="gh-wave-pill ${snapshot.deviceBridges.esp32LastSyncStatus === "sent" ? "is-w1" : (snapshot.deviceBridges.esp32LastSyncStatus === "idle" ? "is-w2" : "is-w3")}" id="gh-esp32-status-pill">
                  ${escapeHubHtml(
                    snapshot.deviceBridges.esp32LastSyncStatus === "sent"
                      ? `Enviado (${snapshot.deviceBridges.esp32LastTransport} · ${(snapshot.deviceBridges.esp32LastBytes / 1024).toFixed(1)} KB)`
                      : snapshot.deviceBridges.esp32LastErrorCode || "Aguardando envio",
                  )}
                </span>
              </div>

              <div class="gh-gen-subcard">
                <div class="gh-gen-subcard-title">Transporte &amp; Quadro</div>
                <div class="gh-gen-grid2">
                  <label class="gh-sc-field">
                    <span class="gh-sc-label">Transporte</span>
                    <select class="gh-input" id="gh-sel-esp32-transport">
                      <option value="auto" ${g.connection.esp32Transport === "auto" ? "selected" : ""}>Automático (Serial → Wi-Fi)</option>
                      <option value="serial" ${g.connection.esp32Transport === "serial" ? "selected" : ""}>Serial USB (COM)</option>
                      <option value="wifi" ${g.connection.esp32Transport === "wifi" ? "selected" : ""}>Wi-Fi LAN (TCP)</option>
                    </select>
                  </label>
                  <label class="gh-sc-field">
                    <span class="gh-sc-label">Formato do envio manual</span>
                    <select class="gh-input" id="gh-sel-esp32-fmt">
                      <option value="rgb565_full" ${g.connection.esp32FrameFormat === "rgb565_full" ? "selected" : ""}>RGB565 (receptor compatível)</option>
                      <option value="state_json" ${g.connection.esp32FrameFormat === "state_json" ? "selected" : ""}>Estado compacto (ESP32 Deck)</option>
                    </select>
                  </label>
                </div>
              </div>

              <div class="gh-gen-subcard">
                <div class="gh-gen-subcard-title">USB Serial (COM · ${snapshot.deviceBridges.serialPorts.length} detectada(s))</div>
                <div class="gh-esp32-serial-grid">
                  <label class="gh-sc-field">
                    <span class="gh-sc-label">Porta detectada</span>
                    <select class="gh-input" id="gh-sel-esp32-port">
                      <option value="" ${!g.connection.esp32SerialPort ? "selected" : ""}>Auto (${snapshot.deviceBridges.serialPorts[0]?.portName || "nenhuma COM"})</option>
                      ${snapshot.deviceBridges.serialPorts.map((sp) => `
                        <option value="${escapeHubHtml(sp.portName)}" ${g.connection.esp32SerialPort === sp.portName ? "selected" : ""}>
                          ${escapeHubHtml(`${sp.portName} · ${sp.deviceLabel}`)}
                        </option>
                      `).join("")}
                    </select>
                  </label>
                  <label class="gh-sc-field">
                    <span class="gh-sc-label">Manual</span>
                    <input type="text" class="gh-input" id="gh-inp-esp32-port" value="${escapeHubHtml(g.connection.esp32SerialPort)}" placeholder="COM4" maxlength="8" />
                  </label>
                  <label class="gh-sc-field">
                    <span class="gh-sc-label">Baud rate</span>
                    <select class="gh-input" id="gh-sel-esp32-baud">
                      ${[115200, 460800, 921600, 1500000, 2000000].map((b) => `<option value="${b}" ${g.connection.esp32BaudRate === b ? "selected" : ""}>${b.toLocaleString("en-US")} bps</option>`).join("")}
                    </select>
                  </label>
                </div>
              </div>

              <div class="gh-gen-subcard">
                <div class="gh-gen-subcard-title">Wi-Fi LAN (TCP)</div>
                <div class="gh-esp32-wifi-grid">
                  <label class="gh-sc-field">
                    <span class="gh-sc-label">Host / IP na LAN</span>
                    <input type="text" class="gh-input" id="gh-inp-esp32-host" value="${escapeHubHtml(g.connection.esp32WifiHost)}" placeholder="192.168.15.80" maxlength="128" />
                  </label>
                  <label class="gh-sc-field">
                    <span class="gh-sc-label">Porta TCP</span>
                    <input type="number" class="gh-input" id="gh-inp-esp32-tcp" min="1024" max="65535" value="${g.connection.esp32WifiPort}" />
                  </label>
                </div>
              </div>

              <div class="gh-bridge-card-foot">
                <button type="button" class="gh-btn is-sm is-mint" id="gh-btn-esp32-push">Enviar Quadro Agora</button>
                <button type="button" class="gh-btn is-sm" id="gh-btn-bridge-probe-com">Atualizar Portas COM</button>
                <span class="gh-sc-hint" style="margin-left:auto;">
                  ${snapshot.deviceBridges.esp32LastTarget ? `Último: ${escapeHubHtml(snapshot.deviceBridges.esp32LastTarget)}` : "Pronto para envio"}
                </span>
              </div>
            </div>
          </div>

          <div class="gh-card">
            <div class="gh-gen-card-head">
              <div>
                <strong style="font-size:14px;">Dispositivos Registrados &amp; Permissões</strong>
                <div class="gh-sc-hint">Perfis de tela pareados, controles sensíveis (opt-in) e porta do servidor local.</div>
              </div>
            </div>
            <div class="gh-dev-perm-grid">
              <div class="gh-gen-subcard">
                <div class="gh-gen-subcard-title">Telas Registradas (${g.devices.length})</div>
                <div class="gh-dev-profile-list">
                  ${g.devices.map((dev, di) => `
                    <div class="gh-dev-profile-row">
                      <input type="text" class="gh-input" data-gh-dev-name="${di}" value="${escapeHubHtml(dev.name)}" />
                      <span class="gh-sc-hint">${escapeHubHtml(dev.linkLabel)}</span>
                      <label class="gh-gen-check" style="justify-self:end; white-space:nowrap;">
                        <input type="checkbox" data-gh-dev-all="${di}" ${dev.showAllPages ? "checked" : ""} />
                        <span>Todas as páginas</span>
                      </label>
                    </div>
                  `).join("")}
                </div>
              </div>

              <div class="gh-gen-subcard">
                <div class="gh-gen-subcard-title">Rede Local</div>
                <p class="gh-sc-hint">As permissões de energia, processos, mouse e ditado ficam em Conexões.</p>
                <div class="gh-dev-net-row">
                  <label class="gh-sc-field">
                    <span class="gh-sc-label">Porta HTTP (LAN +1)</span>
                    <input type="number" class="gh-input" min="1024" max="65534" data-gh-gen-topnum="webhookPort" value="${g.webhookPort}" />
                  </label>
                  <label class="gh-gen-check" style="align-self:end; padding-bottom:6px;">
                    <input type="checkbox" data-gh-gen-topbool="webhookLanEnabled" ${g.webhookLanEnabled ? "checked" : ""} />
                    <span>Habilitar acesso LAN HTTPS (porta ${g.webhookPort + 1})</span>
                  </label>
                </div>
              </div>
            </div>
          </div>
        ` : ""}
      </div>
    </div>
  `;
}

/** Renderiza a aba `Avançado` com diagnóstico local seguro e editor JSON validado em Rust.
 * @param snapshot Snapshot completo atual do Hub (entrada).
 * @param ui Estado auxiliar com eventual mensagem de erro (entrada).
 * @returns HTML completo da seção `Avançado`.
 */
export function renderAdvancedSectionHtml(snapshot: GadgetsHubSnapshot, ui: GadgetsSectionsRenderState): string {
  return `
    <div class="gh-adv-workspace">
      <div class="gh-card gh-adv-info-card">
        <div>
          <strong style="font-size:15px;">Avançado</strong>
          <div class="gh-sc-hint" style="margin-top:3px;">
            Diagnóstico local e backup/edição direta da configuração em JSON. Segredos nunca são exportados neste documento.
          </div>
        </div>

        <dl class="gh-adv-dl">
          <dt>Contrato</dt>
          <dd>${escapeHubHtml(snapshot.contract)} v${snapshot.schemaVersion}</dd>
          <dt>Configuração</dt>
          <dd><code>%LOCALAPPDATA%\\Tokibi\\hub-config-v1.json</code></dd>
          <dt>Logs</dt>
          <dd><code>%LOCALAPPDATA%\\Tokibi\\logs\\</code></dd>
          <dt>Cofre Windows</dt>
          <dd>
            <span class="gh-wave-pill ${snapshot.vaultBackendReady ? "is-w1" : "is-w2"}">
              ${snapshot.vaultBackendReady ? "Credential Manager ativo" : "Fallback mascarado"}
            </span>
          </dd>
        </dl>

        <div class="gh-adv-maint-box">
          <div style="display:grid; gap:2px;">
            <strong style="font-size:12.5px;">Manutenção</strong>
            <span class="gh-sc-hint">Restaura páginas, atalhos, regras e preferências ao padrão original.</span>
          </div>
          <button type="button" class="gh-btn is-sm is-red" id="gh-btn-adv-reset">Restaurar padrão de fábrica</button>
        </div>
      </div>

      <div class="gh-card gh-adv-editor-card">
        <div class="gh-gen-card-head">
          <div>
            <strong style="font-size:14px;">Editor JSON (Exportar / Importar)</strong>
            <div class="gh-sc-hint">Edite ou cole uma configuração exportada e clique em Aplicar JSON para validar no Core.</div>
          </div>
          <div class="gh-controls-row">
            <button type="button" class="gh-btn is-sm" id="gh-btn-adv-copy">Copiar JSON</button>
            <button type="button" class="gh-btn is-sm" id="gh-btn-adv-format">Formatar</button>
          </div>
        </div>

        <textarea class="gh-input gh-adv-textarea" id="gh-inp-adv-json" rows="21" spellcheck="false">${escapeHubHtml(snapshot.sanitizedExportJson)}</textarea>

        <div class="gh-gen-card-foot">
          <button type="button" class="gh-btn is-mint" id="gh-btn-adv-apply">Aplicar JSON</button>
          <span class="gh-sc-hint" id="gh-adv-err" style="color:var(--gh-red);">${escapeHubHtml(ui.advancedJsonErr)}</span>
        </div>
      </div>
    </div>
  `;
}

/** Renderiza o conteúdo interno do painel lateral de pré-visualização no Mapa de Widgets.
 * @param ui Estado atual de seleção e modo da prévia (`focus` | `grid` | `esp32`, `default` | `min`, entrada).
 * @param snapshot Snapshot completo atual do Hub para dados reais ao vivo (entrada).
 * @param previewUi Estado efêmero de mídia/animação compartilhado da prévia (entrada).
 * @returns HTML completo para preencher `#gh-map-preview-card`.
 */
export function renderWidgetMapPreviewCardInnerHtml(
  ui: GadgetsSectionsRenderState,
  snapshot: GadgetsHubSnapshot,
  previewUi: GadgetsLivePreviewUiState,
): string {
  const selectedItem = widgetItem(ui.mapSelectedType) ?? ALL_WIDGETS[0];
  if (!selectedItem) return "";
  if (ui.mapDestination === "bar" || ui.mapDestination === "area" || ui.mapDestination === "notch") {
    return renderDesktopDestinationHtml(ui, snapshot, previewUi, selectedItem);
  }

  const pvMode = ui.mapPreviewMode || "grid";
  const hasMinVariant = selectedItem.minW !== selectedItem.w || selectedItem.minH !== selectedItem.h;
  const pvSize: "default" | "min" = hasMinVariant && ui.mapPreviewSize === "min" ? "min" : "default";
  const effW = pvSize === "min" ? selectedItem.minW : selectedItem.w;
  const effH = pvSize === "min" ? selectedItem.minH : selectedItem.h;
  const cellsUsed = effW * effH;
  const screenPct = Math.max(1, Math.round((cellsUsed / 72) * 100));
  const draftOpts = { ...(ui.mapDraftOptions?.[selectedItem.type] || {}) };
  const hasDraftOverrides = Object.keys(draftOpts).length > 0;
  const draftWidget: GadgetsWidgetPlacement = {
    id: `map_draft_${selectedItem.type}`,
    type: selectedItem.type,
    title: selectedItem.name,
    sub: `${effW}×${effH}`,
    col: 0,
    row: 0,
    w: effW,
    h: effH,
    options: draftOpts,
  };
  const demo = ui.mapDemoEnabled ? ui.mapDemos?.get(selectedItem.type) : undefined;
  const dependencies = renderWidgetDependenciesHtml(selectedItem.type, snapshot, {
    installingId: ui.installingDepId,
    probing: ui.probingDeps,
    feedback: ui.depFeedback,
  });

  const onBoard = pvMode === "esp32";
  const boardSize = boardSizeFor(effW, effH);
  const pages = snapshot.config.boardPages ?? [];
  const boardPage = pages.find((p) => p.id === ui.mapBoardPageId) ?? pages[0];
  const boardSupported = BOARD_TYPES.includes(selectedItem.type);
  const boardConnected = esp32Link(snapshot, Math.floor(Date.now() / 1000)).connected;
  let addLabel = `Adicionar (${effW}×${effH})`;
  if (onBoard) {
    if (!boardConnected) addLabel = "Conecte a placa para adicionar";
    else if (boardPage) addLabel = `Adicionar (${boardSize.w}×${boardSize.h})`;
    else addLabel = `Criar página e adicionar (${boardSize.w}×${boardSize.h})`;
  }
  // A página de destino é escolhida aqui mesmo, sem voltar ao editor.
  const targetPages = onBoard ? pages : snapshot.config.pages;
  const targetPage = onBoard ? boardPage : snapshot.config.pages.find((page) => page.id === ui.mapPhonePageId) ?? snapshot.config.pages[0];

  return `
    <div class="gh-map-pv-meta">${renderWidgetHeadHtml(selectedItem)}</div>
    ${renderCardSetupHtml(draftWidget, snapshot)}
    ${renderPanelManual(selectedItem.type)}

    <div id="gh-map-pv-host">
      ${onBoard
        ? renderBoardCatalogPreviewHtml(snapshot, draftWidget, new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }))
        : renderSingleWidgetPreviewHtml(snapshot, selectedItem, previewUi, { mode: pvMode, sizeMode: pvSize, previewOptions: draftOpts, expanded: ui.mapExpanded, demo })}
    </div>

    <div class="gh-map-pv-caption">
      <span>${onBoard
        ? (boardSupported ? `Na placa ocupa ${boardSize.w}×${boardSize.h} da grade 4×3` : "Sem versão para a placa")
        : `Ocupa ${screenPct}% da tela do celular`}</span>
    </div>

    <section class="gh-map-feed" aria-label="Fonte dos dados da prévia">
      <div class="gh-map-feed-controls">
        <div class="gh-seg-group is-compact" role="group" aria-label="Fonte dos dados">
          <button type="button" class="gh-seg-btn" data-gh-map-source="hub" aria-pressed="${!ui.mapDemoEnabled}">Dados do Hub</button>
          <button type="button" class="gh-seg-btn" data-gh-map-source="demo" aria-pressed="${Boolean(ui.mapDemoEnabled)}">Eventos de exemplo</button>
        </div>
        ${demo ? `<div class="gh-map-feed-buttons">
          <button type="button" class="gh-btn is-sm" data-gh-map-demo="toggle">${ui.mapDemoPlaying ? "Pausar" : "Reproduzir"}</button>
          <button type="button" class="gh-btn is-sm" data-gh-map-demo="step">Próximo evento ›</button>
        </div>` : ""}
      </div>
      <div id="gh-map-demo-history">${demo ? renderWidgetMapDemoHistory(demo) : '<small class="gh-sc-hint">Leituras do Hub e amostras visuais de conectores.</small>'}</div>
    </section>

    <div class="gh-map-pv-meta">
      <div class="gh-map-specs">
        <div class="gh-map-spec-item">
          <span class="gh-map-spec-lbl">Tamanho na grade</span>
          ${hasMinVariant ? `<div class="gh-seg-group is-compact" role="group" aria-label="Tamanho na grade">
            <button type="button" class="gh-seg-btn" data-gh-map-pv-size="default" aria-pressed="${pvSize === "default"}">Padrão ${selectedItem.w}×${selectedItem.h}</button>
            <button type="button" class="gh-seg-btn" data-gh-map-pv-size="min" aria-pressed="${pvSize === "min"}">Mín. ${selectedItem.minW}×${selectedItem.minH}</button>
          </div>` : `<span class="gh-map-spec-val">${effW}×${effH}</span>`}
        </div>
      </div>
    </div>

    ${dependencies || selectedItem.options.length ? `<details class="gh-map-options"${ui.mapDetailsOpen ? " open" : ""}>
      <summary>${dependencies ? "Requisitos e detalhes" : "Configurações do widget"}${selectedItem.options.length ? ` · ${selectedItem.options.length} opções` : ""}</summary>
      ${dependencies}
      ${selectedItem.options.length > 0 ? `
      <div id="gh-map-pv-opts-panel" class="gh-map-pv-opts-panel">
        <div class="gh-map-pv-opts-head">
          <span>Configurações do widget <strong>(${selectedItem.options.length})</strong></span>
          <button type="button" id="gh-btn-map-reset-wopts" class="gh-btn is-sm" ${hasDraftOverrides ? "" : "hidden"}>Restaurar padrões</button>
        </div>
        <div class="gh-map-pv-opts-scroll">
          ${renderWidgetOptionsEditorHtml(draftWidget, selectedItem, snapshot)}
        </div>
      </div>
    ` : ""}
    </details>` : ""}

    <div class="gh-map-add-bar">
      ${targetPages.length > 0 ? `<label>Página
        <select class="gh-input" data-gh-map-page aria-label="Página que recebe o widget">
          ${targetPages.map((page) => `<option value="${escapeHubHtml(page.id)}" ${page.id === targetPage?.id ? "selected" : ""}>${escapeHubHtml(page.name)}</option>`).join("")}
          ${onBoard && !boardConnected ? "" : '<option value="__new">+ Nova página</option>'}
        </select>
      </label>` : ""}
      <button type="button" class="gh-btn is-mint gh-map-add-cta" data-gh-map-add="${escapeHubHtml(selectedItem.type)}" data-gh-map-add-w="${effW}" data-gh-map-add-h="${effH}" ${onBoard && (!boardSupported || !boardConnected) ? "disabled" : ""}>
        ${addLabel}
      </button>
    </div>
  `;
}

/** Menu único da aba Widgets: escolhe o lugar e, com ele, a lista, a prévia e o que o botão Adicionar faz.
 * @param current Destino aberto.
 */
function renderDestinationTabsHtml(current: WidgetDestination): string {
  return `<nav class="gh-map-heading gh-dest-tabs" aria-label="Onde o widget vai aparecer">
    ${WIDGET_DESTINATIONS.map(({ id, label }) => {
      const count = ALL_WIDGETS.filter((item) => supportsDestination(item.type, id)).length;
      return `<button type="button" class="gh-dest-tab" data-gh-map-destination="${id}" ${current === id ? 'aria-current="true"' : ""}>${label}<span>${count}</span></button>`;
    }).join("")}
  </nav>`;
}

/** Lista vazia: se a busca acha o widget em outro lugar, oferece ir até lá.
 * @param ui Busca, categoria e destino abertos.
 */
function renderEmptyListHtml(ui: GadgetsSectionsRenderState): string {
  const elsewhere = ui.mapSearch.trim() ? WIDGET_DESTINATIONS.filter(({ id }) =>
    id !== ui.mapDestination && filterWidgetMapItems({ ...ui, mapDestination: id, mapCategoryFilter: "Todas" }).length > 0) : [];
  const where = WIDGET_DESTINATIONS.find(({ id }) => id === ui.mapDestination)?.where ?? "";
  if (elsewhere.length === 0) return '<p class="gh-map-empty">Nenhum widget encontrado.</p>';
  return `<div class="gh-map-empty"><p>Nada com esse nome ${where}. Existe em:</p>
    <div class="gh-dest-elsewhere">${elsewhere.map(({ id, label }) => `<button type="button" class="gh-btn is-sm" data-gh-map-destination="${id}">${label}</button>`).join("")}</div></div>`;
}

/** Nome, categoria, descrição e passo anterior/próximo do widget escolhido.
 * @param item Entrada da lista única.
 * @param desc Descrição mostrada; a barra e a área usam a da versão escolhida.
 */
function renderWidgetHeadHtml(item: (typeof ALL_WIDGETS)[number], desc = item.desc): string {
  return `<div class="gh-map-pv-head">
      <div class="gh-map-card-id"><span class="gh-map-emblem" data-tone="${widgetTone(item)}" aria-hidden="true">${getWidgetSvgIcon(item.type)}</span>
        <div><strong>${escapeHubHtml(item.name)}</strong><small>${escapeHubHtml(item.cat)}</small></div>
      </div>
      <div class="gh-map-step" aria-label="Navegar pelos widgets">
        <button class="gh-btn is-sm" type="button" data-gh-map-step="-1" aria-label="Widget anterior">‹</button>
        <button class="gh-btn is-sm" type="button" data-gh-map-step="1" aria-label="Próximo widget">›</button>
      </div>
    </div>
    <p class="gh-map-card-desc">${escapeHubHtml(desc)}</p>`;
}

/** Desenha o lado direito quando o destino é a barra, a área de trabalho ou o Notch.
 * @param ui Destino, versão escolhida e ações dos destinos do computador.
 * @param snapshot Leituras usadas na prévia do Notch.
 * @param previewUi Estado visual da prévia.
 * @param item Entrada da lista única.
 */
function renderDesktopDestinationHtml(
  ui: GadgetsSectionsRenderState,
  snapshot: GadgetsHubSnapshot,
  previewUi: GadgetsLivePreviewUiState,
  item: (typeof ALL_WIDGETS)[number],
): string {
  const bridge = ui.placement ?? EMPTY_PLACEMENT_BRIDGE;
  // A origem dos dados é a mesma do celular, mas aqui as opções do cartão não aparecem: a faixa mostra também o clima.
  const setup = renderCardSetupHtml({ type: item.type, options: {} }, snapshot, true);
  const head = (desc = item.desc): string => `<div class="gh-map-pv-meta">${renderWidgetHeadHtml(item, desc)}</div>${setup}`;
  if (ui.mapDestination === "notch") {
    return `${head()}${renderNotchManual()}
      <div id="gh-map-pv-host">${renderSingleWidgetPreviewHtml(snapshot, item, previewUi, { mode: "focus", sizeMode: "default", expanded: ui.mapExpanded })}</div>
      <div class="gh-dest-notch" role="group" aria-label="Em qual Notch mostrar">
        ${notchVariants(item.type).map((id) => `<div class="gh-dest-notch-row"><strong>${escapeHubHtml(notchWidgetLabel(id))}</strong>
          ${([["top", "Top Notch"], ["bottom", "Taskbar Notch"]] as const).map(([surface, label]) => `<label>
            <input type="checkbox" data-gh-map-notch="${id}" data-surface="${surface}" ${bridge.notchHas(id, surface) ? "checked" : ""}>${label}</label>`).join("")}
        </div>`).join("")}
      </div>
      <div class="gh-map-add-bar"><button type="button" class="gh-btn" data-gh-map-arrange="notch">Arrumar no Notch</button></div>`;
  }
  const view = ui.mapDestination === "bar" ? "bar" : "area";
  const variants = desktopVariants(item.type, view);
  const current = pickDesktopVariant(item.type, view, ui.mapVariants[item.type]);
  return `${head(current?.description)}${current ? renderDesktopManual(current.id) : ""}
    ${variants.length > 1 ? `<div class="gh-map-pv-toolbar"><strong>Versão</strong>
      <div class="gh-seg-group is-compact" role="group" aria-label="Versão do widget">
        ${variants.map((widget) => `<button type="button" class="gh-seg-btn" data-gh-map-variant="${widget.id}" aria-pressed="${widget.id === current?.id}">${escapeHubHtml(widget.name)}</button>`).join("")}
      </div></div>` : ""}
    <div class="gh-dest-desktop" id="gh-map-desktop-host"></div>
    <div class="gh-map-add-bar"><button type="button" class="gh-btn" data-gh-map-arrange="${view}">${view === "bar" ? "Arrumar na barra" : "Arrumar na área de trabalho"}</button></div>`;
}

/** Mostra os três eventos em demo (sessão fictícia do widget) sem expor valores do Hub. */
export function renderWidgetMapDemoHistory(demo: ReturnType<typeof createMapDemo>): string {
  const [latest, ...previous] = demo.events;
  if (!latest) return '<small class="gh-sc-hint">Aguardando o primeiro evento de exemplo.</small>';
  const line = (event: typeof latest) => `<time>${escapeHubHtml(event.time)}</time> <span>${escapeHubHtml(event.label)}</span>`;
  return `<div class="gh-map-feed-event">${line(latest)}</div>${previous.length ? `<details>
    <summary>Eventos anteriores</summary><ul>${previous.map((event) => `<li>${line(event)}</li>`).join("")}</ul>
  </details>` : ""}`;
}

/** Normaliza text (consulta ou metadados) para busca sem distinção de acentos. */
function mapSearchKey(text: string): string {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

/** Retorna o catálogo filtrado pelas escolhas em ui, na mesma ordem usada ao navegar pelo inspetor. */
export function filterWidgetMapItems(ui: GadgetsSectionsRenderState) {
  const query = mapSearchKey(ui.mapSearch.trim());
  return ALL_WIDGETS.filter((item) =>
    supportsDestination(item.type, ui.mapDestination)
    && (ui.mapCategoryFilter === "Todas" || ui.mapCategoryFilter === item.cat)
    && (!query || mapSearchKey(`${item.type} ${item.name} ${item.desc} ${item.source} ${desktopNames(item.type).join(" ")}`).includes(query)));
}

/** Lista os destinos em que a entrada já aparece, na ordem das abas.
 * @param type Entrada da lista única.
 * @param snapshot Rascunho do Painel, com as páginas do celular e da placa.
 * @param bridge Leitura da barra, da área de trabalho e do Notch.
 */
export function widgetPlaces(type: string, snapshot: GadgetsHubSnapshot, bridge: WidgetPlacementBridge): string[] {
  const used: Record<WidgetDestination, boolean> = {
    phone: snapshot.config.pages.some((page) => page.widgets.some((widget) => widget.type === type)),
    board: (snapshot.config.boardPages ?? []).some((page) => (page.boardWidgets ?? []).some((widget) => widget.type === type)),
    notch: notchVariants(type).some((id) => bridge.notchHas(id, "top") || bridge.notchHas(id, "bottom")),
    bar: desktopVariants(type, "bar").some((widget) => bridge.desktopCount(widget.id, "bar") > 0),
    area: desktopVariants(type, "area").some((widget) => bridge.desktopCount(widget.id, "area") > 0),
  };
  return WIDGET_DESTINATIONS.filter(({ id }) => used[id]).map(({ label }) => label);
}

/** Segunda linha da entrada na lista: onde ela já está ou, se em nenhum lugar, a categoria.
 * @param type Entrada da lista única.
 * @param cat Categoria exibida enquanto o widget não está em uso.
 * @param ui Destino aberto e ações dos destinos do computador.
 * @param snapshot Rascunho do Painel.
 */
export function widgetRowNote(type: string, cat: string, ui: GadgetsSectionsRenderState, snapshot: GadgetsHubSnapshot): string {
  const places = widgetPlaces(type, snapshot, ui.placement ?? EMPTY_PLACEMENT_BRIDGE);
  if (places.length > 0) return `Em uso: ${places.join(", ")}`;
  const view = ui.mapDestination;
  const names = view === "bar" || view === "area" ? desktopNames(type, view) : [];
  // Na barra e na área, a linha mostra os nomes usados lá quando são outros.
  return names.length > 1 || (names[0] && names[0] !== widgetItem(type)?.name) ? names.join(", ") : cat;
}

/** Renderiza catálogo e prévia em Widgets. ui contém os filtros e o rascunho de opções;
 * snapshot e previewUi fornecem leituras e controles de prévia.
 */
export function renderWidgetMapSectionHtml(
  ui: GadgetsSectionsRenderState,
  snapshot: GadgetsHubSnapshot,
  previewUi: GadgetsLivePreviewUiState,
): string {
  const rows = filterWidgetMapItems(ui);
  const destination = ui.mapDestination;
  const reachable = ALL_WIDGETS.filter((item) => supportsDestination(item.type, destination));
  const cats = ["Todas", ...new Set(ALL_WIDGETS.map((item) => item.cat))];
  const hasFilters = Boolean(ui.mapSearch || ui.mapCategoryFilter !== "Todas");
  const addTitle = WIDGET_DESTINATIONS.find(({ id }) => id === destination)?.where;
  const selected = rows.find((item) => item.type === ui.mapSelectedType) ?? rows[0];
  return `
    ${renderDestinationTabsHtml(destination)}
    <nav class="gh-cat-chips" aria-label="Categorias de widgets">
      ${cats.map((category) => {
        const count = category === "Todas" ? reachable.length : reachable.filter((item) => item.cat === category).length;
        // Categoria sem nenhum widget para o destino some, a não ser que seja a escolhida.
        if (count === 0 && ui.mapCategoryFilter !== category) return "";
        return `<button type="button" class="gh-cat-chip" data-gh-map-cat="${escapeHubHtml(category)}" aria-pressed="${ui.mapCategoryFilter === category}">
          <span>${escapeHubHtml(category === "Todas" ? "Todos" : category)}</span><span class="gh-cat-count">${count}</span>
        </button>`;
      }).join("")}
    </nav>
    <div class="gh-map-workspace">
      <section class="gh-card gh-map-list-card" aria-label="Lista de widgets">
        <div class="gh-map-catalog-head">
          <div class="gh-map-catalog-title"><strong>Widgets</strong><span>${rows.length} de ${reachable.length}</span></div>
          <input type="search" class="gh-input" id="gh-inp-map-search" value="${escapeHubHtml(ui.mapSearch)}" placeholder="Buscar widgets…" aria-label="Buscar widgets">
          ${hasFilters ? '<button type="button" class="gh-map-reset-btn" id="gh-btn-map-reset">Limpar filtros</button>' : ""}
        </div>
        <div class="gh-map-wrap">
          ${rows.map((item) => {
            const current = item.type === selected?.type;
            const deps = resolveWidgetDependenciesForType(item.type, snapshot.widgetDependencies || []);
            const missing = deps.some((dependency) => dependency.required && !dependency.installed);
            const note = widgetRowNote(item.type, item.cat, ui, snapshot);
            const addLabel = destination === "notch" ? `Escolher o Notch de ${item.name}` : `Adicionar ${item.name} ${addTitle}`;
            return `<div class="gh-map-catalog-row ${current ? "is-selected" : ""}">
              <button class="gh-map-pick" type="button" data-gh-map-pick="${escapeHubHtml(item.type)}" aria-pressed="${current}">
                <span class="gh-map-thumb" data-tone="${widgetTone(item)}" aria-hidden="true">${getWidgetSvgIcon(item.type)}<small>${escapeHubHtml(mapExampleTitle(item))}</small></span>
                <span class="gh-map-pick-copy"><strong>${escapeHubHtml(item.name)}</strong><small data-gh-map-note>${escapeHubHtml(note)}${missing ? " · Requer dependência" : ""}</small></span>
              </button>
              <button type="button" class="gh-btn is-sm gh-map-row-add-btn" data-gh-map-add="${escapeHubHtml(item.type)}" title="${escapeHubHtml(addLabel)}" aria-label="${escapeHubHtml(addLabel)}">+</button>
            </div>`;
          }).join("") || renderEmptyListHtml(ui)}
        </div>
      </section>
      <section class="gh-card gh-map-preview-card" id="gh-map-preview-card" aria-label="Pré-visualização do widget selecionado">
        ${selected ? renderWidgetMapPreviewCardInnerHtml({ ...ui, mapSelectedType: selected.type }, snapshot, previewUi)
          : '<p class="gh-map-empty">Selecione um widget na lista para ver onde ele pode ir.</p>'}
      </section>
    </div>
  `;
}
