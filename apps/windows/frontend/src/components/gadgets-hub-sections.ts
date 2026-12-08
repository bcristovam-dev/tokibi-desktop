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
  GADGETS_WIDGET_CATALOG,
  resolveWidgetDependenciesForType,
} from "../state/gadgets-hub-catalog.js";
import { formatWeatherTempValue, type WeatherCityCandidate } from "../state/weather.js";
import {
  renderWidgetDependenciesHtml,
  renderWidgetOptionsEditorHtml,
} from "./gadgets-widget-options.js";
import {
  escapeHubHtml,
  getWidgetSvgIcon,
  renderCompanionSpriteHtml,
  renderShortcutIconSvg,
  renderSingleWidgetPreviewHtml,
  waveBadgeClass,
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
  mapWaveFilter: string;
  mapCategoryFilter: string;
  mapSelectedType: string;
  advancedJsonErr: string;
  qrTicket: GadgetsQrPairingTicket | null;
  qrMode: "android" | "web";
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
  /** Modo de câmera/hardware na prévia lateral do Mapa (`"focus"` ampliado, `"grid"` tela `12×6`, `"esp32"` display `480×320`). */
  mapPreviewMode?: "focus" | "grid" | "esp32";
  /** Dimensão usada na prévia lateral do Mapa (`"default"` recomendado ou `"min"` compacto). */
  mapPreviewSize?: "default" | "min";
  /** Controla abertura do menu customizado de filtro por onda no cabeçalho do Mapa. */
  mapWaveComboOpen?: boolean;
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
        <strong style="font-size:15px;">Atalhos <small style="color:var(--gh-mint);">(${shortcuts.length} teclas)</small></strong>
        <p class="gh-sc-hint" style="margin:3px 0 0;">
          O telefone/ESP32 envia apenas o <code>id</code> cadastrado; alvos, argumentos e macros permanecem restritos ao PC e validados no backend Rust.
        </p>
      </div>
      <div class="gh-shortcuts-grid">
        ${shortcuts.map((sc) => {
    const isSel = selSc?.id === sc.id;
    const badge = sc.toggle ? (sc.active ? "ON" : "OFF") : (sc.longPressId ? "HOLD" : "");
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
            <code style="font-size:11px; color:var(--gh-dim);">${escapeHubHtml(selSc.id)}</code>
          </div>
          <div class="gh-controls-row">
            <button type="button" class="gh-btn is-sm" id="gh-btn-sc-prev" ${selIdx <= 0 ? "disabled" : ""}>← Antes</button>
            <button type="button" class="gh-btn is-sm" id="gh-btn-sc-next" ${selIdx >= shortcuts.length - 1 ? "disabled" : ""}>Depois →</button>
            <button type="button" class="gh-btn is-sm is-mint" id="gh-btn-sc-test">▷ Testar no Hub</button>
            <button type="button" class="gh-btn is-sm is-red" id="gh-btn-sc-del">Excluir</button>
          </div>
        </div>
        <div class="gh-sc-editor-grid">
          <div style="display:grid; gap:12px;">
            <label class="gh-sc-field">
              <span class="gh-sc-label">Rótulo</span>
              <input type="text" class="gh-input" id="gh-inp-sc-label" value="${escapeHubHtml(selSc.label)}" />
            </label>
            <div class="gh-sc-field">
              <span class="gh-sc-label">Ícone (${GADGETS_SHORTCUT_ICONS.length} símbolos)</span>
              <div class="gh-icon-picker">
                ${GADGETS_SHORTCUT_ICONS.map((ik) => `
                  <button type="button" class="gh-icon-btn" data-gh-sc-icon="${ik}" aria-pressed="${selSc.icon === ik}" title="${ik}">
                    ${renderShortcutIconSvg(ik, 15)}
                  </button>
                `).join("")}
              </div>
            </div>
            <div class="gh-sc-field">
              <span class="gh-sc-label">Cor sólida OLED</span>
              <div class="gh-swatches">
                ${GADGETS_SHORTCUT_COLORS.map((c) => `
                  <button type="button" class="gh-swatch" data-gh-sc-color="${c}" aria-pressed="${selSc.color.toLowerCase() === c.toLowerCase()}" style="background:${c};" title="${c}"></button>
                `).join("")}
              </div>
            </div>
          </div>
          <div style="display:grid; gap:12px;">
            <label class="gh-sc-field">
              <span class="gh-sc-label">Tipo de ação (contrato fechado)</span>
              <select class="gh-input" id="gh-sel-sc-action">
                <option value="program" ${selSc.action === "program" ? "selected" : ""}>Executar programa permitido (program)</option>
                <option value="url" ${selSc.action === "url" ? "selected" : ""}>Abrir endereço https:// ou tokibi:// (url)</option>
                <option value="command" ${selSc.action === "command" ? "selected" : ""}>Comando interno pré-definido (command)</option>
                <option value="macro" ${selSc.action === "macro" ? "selected" : ""}>Executar macro encadeada (macro)</option>
              </select>
            </label>
            <label class="gh-sc-field">
              <span class="gh-sc-label">Alvo / Predefinição</span>
              <input type="text" class="gh-input" id="gh-inp-sc-target" value="${escapeHubHtml(selSc.target)}" style="font-family:Consolas, monospace;" />
              <select class="gh-input" id="gh-sel-sc-preset" aria-label="Aplicar predefinição">
                <option value="">Escolha uma predefinição...</option>
                ${GADGETS_SHORTCUT_PRESETS.map((pr) => `<option value="${pr.id}">${escapeHubHtml(pr.label)}</option>`).join("")}
              </select>
            </label>
            <div class="gh-gen-grid2">
              <label class="gh-sc-field"><span class="gh-sc-label">Argumentos</span><input type="text" class="gh-input" id="gh-inp-sc-args" value="${escapeHubHtml(selSc.args)}" /></label>
              <label class="gh-sc-field"><span class="gh-sc-label">Pasta</span><input type="text" class="gh-input" id="gh-inp-sc-cwd" value="${escapeHubHtml(selSc.cwd)}" /></label>
            </div>
            <label style="display:flex; align-items:center; gap:8px; font-size:12px; cursor:pointer;">
              <input type="checkbox" id="gh-chk-sc-toggle" ${selSc.toggle ? "checked" : ""} />
              <span>Tecla liga/desliga (exibe estado ON/OFF no telefone)</span>
            </label>
            <label class="gh-sc-field">
              <span class="gh-sc-label">Pressão longa executa</span>
              <select class="gh-input" id="gh-sel-sc-longpress">
                <option value="">Nenhum</option>
                ${others.map((o) => `<option value="${escapeHubHtml(o.id)}" ${selSc.longPressId === o.id ? "selected" : ""}>${escapeHubHtml(o.label)} (${escapeHubHtml(o.id)})</option>`).join("")}
              </select>
            </label>
            <label class="gh-sc-field">
              <span class="gh-sc-label">ID único enviado pelo dispositivo</span>
              <input type="text" class="gh-input" id="gh-inp-sc-id" value="${escapeHubHtml(selSc.id)}" style="font-family:Consolas, monospace;" />
            </label>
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

/** Renderiza `Webhooks` com listeners reais (`127.0.0.1` + LAN HTTPS `rustls`), Cofre Windows, QR seguro e exclusão de chaves.
 * @param snapshot Estado completo atual do Hub (entrada).
 * @returns HTML completo da seção `Webhooks`.
 */
export function renderWebhooksSectionHtml(snapshot: GadgetsHubSnapshot, ui?: GadgetsSectionsRenderState): string {
  const ws = snapshot.webhookServer;
  const port = ws.loopbackPort || snapshot.config.general.webhookPort;
  const lanPort = ws.lanPort || port + 1;
  const lanHost = ws.lanHostIp || "127.0.0.1";
  const lanEnabled = snapshot.config.general.webhookLanEnabled;
  const lanHealthUrl = `https://${lanHost}:${lanPort}/`;
  const qrMode = ui?.qrMode === "web" ? "web" : "android";
  const activeQrUrl = ui?.qrTicket
    ? (qrMode === "android" ? ui.qrTicket.androidAppUrl : ui.qrTicket.webPwaUrl)
    : lanHealthUrl;
  const qrSvg = lanEnabled && ws.lanActive ? renderQrSvg(activeQrUrl, 128) : "";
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
  const remoteCmd = `curl.exe -k -X POST https://${lanHost}:${lanPort}/api/push/temperature -H "Authorization: Bearer ${snapshot.maskedWebhookToken}" -d 21.5`;

  return `
    <div class="gh-card gh-wh-header-card">
      <div class="gh-wh-header-top">
        <div>
          <strong style="font-size:15px;">Webhooks Locais &amp; LAN HTTPS (Onda 2)</strong>
          <div class="gh-sc-hint">
            Loopback protegido contra CSRF/DNS-rebinding (<code>127.0.0.1</code>) e servidor TLS opcional (<code>rustls</code>) autenticado por chave Bearer no <code>Credential Manager</code>.
          </div>
        </div>
        <div class="gh-controls-row">
          <span class="gh-wave-pill ${ws.loopbackActive ? "is-w1" : "is-w3"}">
            ${ws.loopbackActive ? `● HTTP http://127.0.0.1:${port}` : `Loopback offline (${escapeHubHtml(ws.loopbackError || "iniciando")})`}
          </span>
          <span class="gh-wave-pill ${ws.lanActive ? "is-w1" : "is-w3"}">
            ${ws.lanActive ? `● HTTPS ${escapeHubHtml(lanHost)}:${lanPort}` : (ws.lanEnabled ? `LAN erro (${escapeHubHtml(ws.lanError || "tls")})` : "LAN HTTPS desligada")}
          </span>
        </div>
      </div>
      <div class="gh-wh-header-foot">
        <div class="gh-sc-hint">
          Aceitas: <strong>${ws.requestsAccepted}</strong> · Rejeitadas: <strong>${ws.requestsRejected}</strong>
          ${ws.lastEventLabel ? ` · Última rota: <code>${escapeHubHtml(ws.lastEventLabel)}</code>` : ""}
        </div>
        <div class="gh-controls-row">
          <span class="gh-sc-hint">Testes rápidos:</span>
          <button type="button" class="gh-btn is-sm" id="gh-btn-wh-notify">Enviar notificação de teste</button>
          <button type="button" class="gh-btn is-sm" id="gh-btn-wh-demo">Enviar valor de teste ("demo")</button>
          <button type="button" class="gh-btn is-sm" id="gh-btn-wh-refresh">Atualizar snapshot</button>
        </div>
      </div>
    </div>

    <div class="gh-wh-workspace">
      <div class="gh-card">
        <div class="gh-wh-card-head">
          <strong style="font-size:13.5px;">Acesso LAN, Cofre &amp; QR Code</strong>
          <button type="button" class="gh-btn is-sm ${lanEnabled ? "is-mint" : ""}" id="gh-btn-wh-lan-toggle" aria-pressed="${lanEnabled}">
            ${lanEnabled ? "Desativar HTTPS LAN" : "Ativar HTTPS LAN"}
          </button>
        </div>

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

        ${lanEnabled ? `
          <div class="gh-wh-qr-panel">
            <div class="gh-wh-qr-info">
              <div class="gh-seg-group">
                <button type="button" class="gh-seg-btn" data-gh-qr-mode="android" aria-pressed="${qrMode === "android"}">QR App Android (.apk)</button>
                <button type="button" class="gh-seg-btn" data-gh-qr-mode="web" aria-pressed="${qrMode === "web"}">QR iPhone / Web (PWA)</button>
              </div>
              ${ui?.qrTicket
                ? `<span class="gh-wave-pill is-w1" style="justify-self:start;">● Login direto ativo (120s · uso único)</span>`
                : `<span class="gh-sc-hint">Gere um QR temporário (2 min) para parear o celular sem digitar a chave.</span>`}
              <span class="gh-sc-hint">
                ${ui?.qrTicket
                  ? (qrMode === "android"
                    ? "Aponte a câmera no Android para entrar direto no APK com chave temporária e SHA-256 TLS preenchidos. Pelo cabo USB (<code>127.0.0.1</code>) não precisa senha."
                    : "Aponte a câmera do iPhone/Safari (ou navegador Android) para autenticar direto sem digitar chave e escolha <strong>Adicionar à Tela de Início</strong>.")
                  : "No cabo USB (Ponte ADB) a conexão local não exige chave nem Wi-Fi."}
              </span>
              ${ws.lanActive ? `<div><button type="button" class="gh-btn is-sm is-mint" id="gh-btn-wh-pair-qr">${ui?.qrTicket ? "Gerar novo QR (2 min)" : "Gerar QR Login Direto (2 min)"}</button></div>` : ""}
            </div>
            ${qrSvg ? `<div class="gh-qr-frame" id="gh-wh-qr-box" title="${escapeHubHtml(activeQrUrl)}">${qrSvg}</div>` : ""}
          </div>

          <div class="gh-wh-tech-block">
            <span class="gh-sc-hint">Endpoint LAN (HTTPS P-256 · clique para copiar):</span>
            <button type="button" class="gh-wh-cmdline" data-gh-wh-copy-raw="1">${escapeHubHtml(remoteCmd)}</button>
            ${ws.lanCertFingerprint ? `<div class="gh-wh-fp-row"><span class="gh-sc-hint">SHA-256 TLS:</span><code class="gh-wh-fp">${escapeHubHtml(ws.lanCertFingerprint)}</code></div>` : ""}
          </div>
        ` : `<span class="gh-sc-hint">Ative o HTTPS LAN acima para abrir a porta <code>${lanPort}</code> autenticada para celulares/scripts na mesma rede Wi-Fi (ou use o cabo USB em <strong>Geral › Ponte USB ADB</strong> sem precisar de Wi-Fi/chave).</span>`}
      </div>

      <div class="gh-wh-side-col">
        <div class="gh-card">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <strong style="font-size:13.5px;">Valores atuais (${snapshot.webhooks.length}) · Notificações (${snapshot.notifications.length})</strong>
            <button type="button" class="gh-btn is-sm is-red" id="gh-btn-wh-clear" ${snapshot.webhooks.length === 0 ? "disabled" : ""}>Excluir tudo</button>
          </div>
          <div class="gh-wh-vals-list">
            ${snapshot.webhooks.map((wh) => `
              <div class="gh-wh-val-row">
                <code style="color:var(--gh-mint);">${escapeHubHtml(wh.key)}</code>
                <code>${escapeHubHtml(`${wh.valueDisplay}${wh.unit}${wh.sub ? ` · ${wh.sub}` : ""}`)}</code>
                <span class="gh-sc-hint">${escapeHubHtml(wh.updatedAt)}</span>
                <button type="button" class="gh-btn is-sm is-red" data-gh-wh-del="${escapeHubHtml(wh.key)}">Excluir</button>
              </div>
            `).join("") || `<span class="gh-sc-hint">Nenhum valor push em memória. Envie via HTTP POST ou clique em "Enviar valor de teste".</span>`}
          </div>
          ${snapshot.notifications.length > 0 ? `
            <div style="display:grid; gap:5px; margin-top:4px;">
              ${snapshot.notifications.slice(0, 5).map((nt) => `
                <div class="gh-row-pill">
                  <span class="gh-sc-hint"><strong>${escapeHubHtml(nt.title)}</strong>: ${escapeHubHtml(nt.text)}</span>
                  <span class="gh-sc-hint">${escapeHubHtml(nt.at)}</span>
                </div>
              `).join("")}
            </div>
          ` : ""}
        </div>

        <div class="gh-card">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <strong style="font-size:13.5px;">Exemplos de API</strong>
            <span class="gh-sc-hint">Clique no comando para copiar</span>
          </div>
          <div class="gh-wh-examples-list">
            ${examples.map((ex, i) => `
              <div class="gh-wh-row">
                <span class="gh-sc-hint">${escapeHubHtml(ex.label)}</span>
                <button type="button" class="gh-wh-cmdline" data-gh-wh-copy="${i}">${escapeHubHtml(ex.cmd)}</button>
              </div>
            `).join("")}
          </div>
        </div>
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
    { id: "devices", label: "Dispositivos", sub: "Android USB, ESP32-S3 e opt-in" },
  ];
  const tab = categories.some((c) => c.id === ui.generalCategory) ? ui.generalCategory : "appearance";
  const show = (c: string) => tab === c;
  const rulesPaused = Boolean(snapshot.rulesPausedUntilEpoch && snapshot.rulesPausedUntilEpoch * 1000 > Date.now());
  const liveComp = resolveLiveCompanionState(g, snapshot.liveSignals, snapshot.config.pages[0]?.id ?? "home", snapshot.activeRuleIds, rulesPaused, false);
  const wxTempPreview = sig.weatherTempC !== null
    ? formatWeatherTempValue(sig.weatherTempC, wx.temperatureUnit, true)
    : "--";
  const wxModeLabel = (sig.weatherMode || wx.mode) === "manual" ? "Manual" : "Auto (IP)";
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
                <div class="gh-sc-hint">Estilo padrão aplicado às páginas (páginas individuais podem sobrescrever em Opções).</div>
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
                <span class="gh-sc-label">Idioma / Orientação</span>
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
                <label class="gh-gen-check"><input type="checkbox" data-gh-gen-bool="display.finishToast" ${d.finishToast ? "checked" : ""} /><span>Aviso ao concluir temporizadores</span></label>
                <label class="gh-gen-check"><input type="checkbox" data-gh-gen-bool="display.volumeKeys" ${d.volumeKeys ? "checked" : ""} /><span>Botões físicos de volume</span></label>
                <label class="gh-gen-check"><input type="checkbox" data-gh-gen-bool="display.autoBrightness" ${d.autoBrightness ? "checked" : ""} /><span>Brilho automático ambiente</span></label>
                <label class="gh-gen-check"><input type="checkbox" data-gh-gen-bool="display.proximityWake" ${d.proximityWake ? "checked" : ""} /><span>Acordar tela por proximidade</span></label>
                <label class="gh-sc-field" style="margin-top:4px;"><span class="gh-sc-label">Esmaecer após ociosidade (min, 0=nunca)</span><input type="number" class="gh-input" min="0" max="1440" data-gh-gen-num="display.idleDimMin" value="${d.idleDimMin}" /></label>
              </div>

              <div class="gh-gen-subcard">
                <span class="gh-gen-subcard-title">Modo Noturno</span>
                <label class="gh-gen-check"><input type="checkbox" data-gh-gen-topbool="nightEnabled" ${g.nightEnabled ? "checked" : ""} /><span>Ativar modo noturno programado</span></label>
                <div class="gh-gen-pair-inline">
                  <label class="gh-sc-field"><span class="gh-sc-label">De</span><input type="time" class="gh-input" data-gh-gen-top="nightStart" value="${escapeHubHtml(g.nightStart)}" /></label>
                  <label class="gh-sc-field"><span class="gh-sc-label">Até</span><input type="time" class="gh-input" data-gh-gen-top="nightEnd" value="${escapeHubHtml(g.nightEnd)}" /></label>
                </div>
                <label class="gh-gen-check"><input type="checkbox" data-gh-gen-bool="display.nightWhenDark" ${d.nightWhenDark ? "checked" : ""} /><span>Ativar automaticamente no escuro</span></label>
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
          </div>
        ` : ""}

        ${show("network") ? `
          <div class="gh-gen-two-col">
            <div class="gh-card" data-gh-card="weather">
              <div class="gh-gen-card-head">
                <div>
                  <strong style="font-size:14px;">Clima (Open-Meteo)</strong>
                  <div class="gh-sc-hint">Cidade ou GPS compartilhado entre Top Notch, Dock e Hub.</div>
                </div>
                <span class="gh-wave-pill ${sig.weatherErrorCode ? "is-w3" : "is-w1"}" id="gh-wx-live-pill">
                  ${escapeHubHtml(`${wxModeLabel} · ${sig.weatherCity || wx.city}${sig.weatherRegion ? ` (${sig.weatherRegion})` : ""} · ${wxTempPreview}`)}
                </span>
              </div>
              <div class="gh-controls-row">
                <input type="search" class="gh-input" id="gh-inp-wx-query" style="flex:1; min-width:170px;" value="${escapeHubHtml(ui.weatherQuery)}" placeholder="Buscar cidade..." />
                <button type="button" class="gh-btn is-sm is-mint" id="gh-btn-wx-search">Pesquisar</button>
                <button type="button" class="gh-btn is-sm" id="gh-btn-wx-auto">IP automático</button>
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
                  <div class="gh-sc-hint">Envio de quadros via Serial USB (COM) ou Wi-Fi LAN.</div>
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
                    <span class="gh-sc-label">Formato do quadro</span>
                    <select class="gh-input" id="gh-sel-esp32-fmt">
                      <option value="rgb565_full" ${g.connection.esp32FrameFormat === "rgb565_full" ? "selected" : ""}>RGB565 (480×320)</option>
                      <option value="state_json" ${g.connection.esp32FrameFormat === "state_json" ? "selected" : ""}>Estado compacto</option>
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
                <div class="gh-gen-subcard-title">Permissões Opt-in &amp; Rede Local</div>
                <div class="gh-dev-optin-list">
                  <label class="gh-gen-check"><input type="checkbox" data-gh-gen-topbool="allowProcessKillOptIn" ${g.allowProcessKillOptIn ? "checked" : ""} /><span>Permitir encerrar processos pelo celular</span></label>
                  <label class="gh-gen-check"><input type="checkbox" data-gh-gen-topbool="allowPowerOptIn" ${g.allowPowerOptIn ? "checked" : ""} /><span>Permitir controles de energia do Windows</span></label>
                  <label class="gh-gen-check"><input type="checkbox" data-gh-gen-topbool="allowTrackpadOptIn" ${g.allowTrackpadOptIn ? "checked" : ""} /><span>Permitir trackpad remoto</span></label>
                </div>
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

/** Encurta o rótulo da onda de entrega para exibição limpa nos cartões do Mapa.
 * @param wave Nome completo da onda no catálogo (entrada).
 * @returns Rótulo resumido para badge compacto.
 */
/** Encurta rótulo de onda para caber em coluna única compacta na tabela do Mapa.
 * @param wave Nome completo da onda no catálogo (entrada).
 * @returns Rótulo resumido sem quebra de linha.
 */
function shortWaveLabel(wave: string): string {
  if (wave.startsWith("Onda 1")) return "Onda 1";
  if (wave.startsWith("Onda 2")) return "Onda 2";
  if (wave.includes("Opt-in")) return "Opt-in";
  if (wave.startsWith("Onda 3")) return "Onda 3";
  return wave;
}

/** Formata a origem técnica do catálogo removendo crases literais de markdown e destacando módulos em chips legíveis.
 * @param rawSource Texto bruto do campo `source` no catálogo oficial (entrada).
 * @returns Marcação HTML segura pronta para exibição no cartão de metadados.
 */
function formatCatalogSourceHtml(rawSource: string): string {
  const cleaned = String(rawSource || "").replace(/`([^`]+)`/g, "$1").trim();
  const parenMatch = cleaned.match(/^([^(]+)\(([^)]+)\)$/);
  if (!parenMatch) {
    return `<span class="gh-map-spec-val">${escapeHubHtml(cleaned || "Core Tokibi")}</span>`;
  }
  const lead = parenMatch[1].trim();
  const parts = parenMatch[2].split("/").map((p) => p.trim()).filter(Boolean);
  const shown = parts.slice(0, 4);
  const rest = Math.max(0, parts.length - shown.length);
  return `
    <span class="gh-map-spec-val">
      <strong>${escapeHubHtml(lead)}</strong>
      <span class="gh-map-src-chips">
        ${shown.map((p) => `<code class="gh-map-src-chip">${escapeHubHtml(p)}</code>`).join("")}
        ${rest > 0 ? `<span class="gh-map-src-more">+${rest}</span>` : ""}
      </span>
    </span>
  `;
}

/** Renderiza o conteúdo interno do painel lateral de pré-visualização no Mapa de Widgets.
 * @param ui Estado atual de seleção e modo da prévia (`focus` | `grid` | `esp32`, `default` | `min`, entrada).
 * @param snapshot Snapshot completo atual do Hub para dados reais ao vivo (entrada).
 * @param previewUi Estado efêmero de mídia/animação compartilhado da prévia (entrada).
 * @param activePageName Nome da página ativa no editor para rótulo do botão `+ Adicionar` (entrada opcional).
 * @returns HTML completo para preencher `#gh-map-preview-card`.
 */
export function renderWidgetMapPreviewCardInnerHtml(
  ui: GadgetsSectionsRenderState,
  snapshot: GadgetsHubSnapshot,
  previewUi: GadgetsLivePreviewUiState,
  activePageName = "",
): string {
  const selectedItem = GADGETS_WIDGET_CATALOG.find((item) => item.type === ui.mapSelectedType)
    ?? GADGETS_WIDGET_CATALOG[0];
  if (!selectedItem) return "";

  const pvMode = ui.mapPreviewMode || "focus";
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

  return `
    <div class="gh-map-pv-head">
      <div class="gh-map-card-id">
        <strong style="font-size:14.5px;">${escapeHubHtml(selectedItem.name)}</strong>
        <code class="gh-map-type-tag">${escapeHubHtml(selectedItem.type)}</code>
      </div>
      <span class="gh-map-size-pill" title="Padrão ${selectedItem.w}×${selectedItem.h} · Mínimo ${selectedItem.minW}×${selectedItem.minH}">${effW}×${effH}</span>
    </div>

    <div class="gh-map-pv-toolbar">
      <div class="gh-seg-group is-compact" role="group" aria-label="Modo de visualização">
        <button type="button" class="gh-seg-btn" data-gh-map-pv-mode="focus" aria-pressed="${pvMode === "focus"}">Enquadrado</button>
        <button type="button" class="gh-seg-btn" data-gh-map-pv-mode="grid" aria-pressed="${pvMode === "grid"}">Tela 12×6</button>
        <button type="button" class="gh-seg-btn" data-gh-map-pv-mode="esp32" aria-pressed="${pvMode === "esp32"}">ESP32-S3</button>
      </div>
      ${hasMinVariant ? `
        <div class="gh-seg-group is-compact" role="group" aria-label="Tamanho da prévia">
          <button type="button" class="gh-seg-btn" data-gh-map-pv-size="default" aria-pressed="${pvSize === "default"}">Padrão ${selectedItem.w}×${selectedItem.h}</button>
          <button type="button" class="gh-seg-btn" data-gh-map-pv-size="min" aria-pressed="${pvSize === "min"}">Mín. ${selectedItem.minW}×${selectedItem.minH}</button>
        </div>
      ` : `<span class="gh-map-fixed-pill">Tamanho fixo ${selectedItem.w}×${selectedItem.h}</span>`}
    </div>

    <div id="gh-map-pv-host">
      ${renderSingleWidgetPreviewHtml(snapshot, selectedItem, previewUi, { mode: pvMode, sizeMode: pvSize, previewOptions: draftOpts })}
    </div>

    <div class="gh-map-pv-caption">
      <span>${pvMode === "esp32"
        ? `Simulação 3,5″ (480×320) · ${escapeHubHtml(selectedItem.espFit)}`
        : `Ocupa ${cellsUsed} de 72 células (${screenPct}% da tela 12×6)`}</span>
      <span>${pvMode === "focus" ? "Zoom fiel no widget" : (pvMode === "grid" ? "Proporção real da tela" : "Visor compacto")}</span>
    </div>

    <div class="gh-map-pv-meta">
      <p class="gh-map-card-desc">${escapeHubHtml(selectedItem.desc)}</p>
      <div class="gh-map-pv-badges">
        <span class="gh-map-cat-tag">${escapeHubHtml(selectedItem.cat)}</span>
        <span class="gh-wave-pill ${waveBadgeClass(selectedItem.wave)}">${escapeHubHtml(selectedItem.wave)}</span>
      </div>
      <div class="gh-map-specs">
        <div class="gh-map-spec-item">
          <span class="gh-map-spec-lbl">Dimensões (Padrão / Mín.)</span>
          <span class="gh-map-spec-val"><code>${selectedItem.w}×${selectedItem.h}</code> / <code>${selectedItem.minW}×${selectedItem.minH}</code></span>
        </div>
        <div class="gh-map-spec-item">
          <span class="gh-map-spec-lbl">Compatibilidade ESP32-S3</span>
          <span class="gh-map-spec-val"><strong>${escapeHubHtml(selectedItem.espFit)}</strong></span>
        </div>
        <div class="gh-map-spec-item is-wide">
          <span class="gh-map-spec-lbl">Origem de dados</span>
          ${formatCatalogSourceHtml(selectedItem.source)}
        </div>
      </div>
    </div>

    ${renderWidgetDependenciesHtml(selectedItem.type, snapshot, {
      installingId: ui.installingDepId,
      probing: ui.probingDeps,
      feedback: ui.depFeedback,
    })}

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

    <button type="button" class="gh-btn is-mint gh-map-add-cta" data-gh-map-add="${escapeHubHtml(selectedItem.type)}" data-gh-map-add-w="${effW}" data-gh-map-add-h="${effH}">
      ${activePageName ? `+ Adicionar em "${escapeHubHtml(activePageName)}" (${effW}×${effH})` : `+ Adicionar na página ativa (${effW}×${effH})`}
    </button>
  `;
}

/** Renderiza o inventário completo dos `132` widgets em lista detalhada com painel lateral de pré-visualização ao vivo.
 * @param ui Estado atual de busca, filtros e widget selecionado (entrada).
 * @param snapshot Snapshot completo atual do Hub para alimentar a prévia ao vivo (entrada).
 * @param previewUi Estado efêmero de mídia/animação da prévia (entrada).
 * @param activePageName Nome da página ativa no editor para o botão `+ Add` (entrada opcional).
 * @returns HTML completo da seção `Mapa Widgets`.
 */
export function renderWidgetMapSectionHtml(
  ui: GadgetsSectionsRenderState,
  snapshot: GadgetsHubSnapshot,
  previewUi: GadgetsLivePreviewUiState,
  activePageName = "",
): string {
  const mq = ui.mapSearch.trim().toLowerCase();
  const waves = ["Todas", "Onda 1 · Base Tokibi", "Onda 2 · Telemetria & Deck Windows", "Onda 3 · Integração Externa", "Onda 3 · Opt-in Segurança"];
  const cats = ["Todas", "Tempo", "Pessoal", "Clima & Céu", "Computador", "Web & Dados", "IA & Código", "Layout", "Control Deck"];

  const waveFiltered = GADGETS_WIDGET_CATALOG.filter((item) => {
    const wOk = ui.mapWaveFilter === "Todas" || item.wave === ui.mapWaveFilter;
    const qOk = !mq || `${item.type} ${item.name} ${item.desc} ${item.source} ${item.cat}`.toLowerCase().includes(mq);
    return wOk && qOk;
  });

  const waveCounts: Record<string, number> = { Todas: 0 };
  // Contabiliza quantos widgets correspondem à busca atual em cada onda para exibir no combo-box.
  for (let i = 0; i < GADGETS_WIDGET_CATALOG.length; i += 1) {
    const item = GADGETS_WIDGET_CATALOG[i];
    const qOk = !mq || `${item.type} ${item.name} ${item.desc} ${item.source} ${item.cat}`.toLowerCase().includes(mq);
    if (!qOk) continue;
    waveCounts.Todas += 1;
    waveCounts[item.wave] = (waveCounts[item.wave] || 0) + 1;
  }

  const catCounts: Record<string, number> = { Todas: waveFiltered.length };
  // Contabiliza itens visíveis por categoria respeitando a onda e busca atuais.
  for (let i = 0; i < waveFiltered.length; i += 1) {
    const c = waveFiltered[i].cat;
    catCounts[c] = (catCounts[c] || 0) + 1;
  }

  const rows = waveFiltered.filter((item) => ui.mapCategoryFilter === "Todas" || item.cat === ui.mapCategoryFilter);
  const selectedItem = rows.find((item) => item.type === ui.mapSelectedType)
    ?? GADGETS_WIDGET_CATALOG.find((item) => item.type === ui.mapSelectedType)
    ?? rows[0]
    ?? GADGETS_WIDGET_CATALOG[0];
  const cardUi: GadgetsSectionsRenderState = selectedItem
    ? { ...ui, mapSelectedType: selectedItem.type }
    : ui;

  const hasActiveFilter = Boolean(mq || ui.mapWaveFilter !== "Todas" || ui.mapCategoryFilter !== "Todas");
  const comboOpen = Boolean(ui.mapWaveComboOpen);
  const activeWaveLabel = ui.mapWaveFilter === "Todas" ? "Todas as ondas" : ui.mapWaveFilter;
  const waveTone = (w: string): string => {
    if (w === "Todas") return "is-all";
    if (w.includes("Opt-in")) return "is-optin";
    return waveBadgeClass(w);
  };

  return `
    <div class="gh-card gh-map-header-card">
      <div class="gh-map-header-top">
        <div class="gh-map-title-block">
          <div class="gh-rules-title-line">
            <strong style="font-size:15.5px;">Mapa de Widgets</strong>
            <span class="gh-rules-count-pill">Mostrando ${rows.length} de ${GADGETS_WIDGET_CATALOG.length}</span>
            ${hasActiveFilter ? `<button type="button" class="gh-map-reset-btn" id="gh-btn-map-reset">Limpar filtros</button>` : ""}
          </div>
          <div class="gh-sc-hint" style="margin-top:3px;">
            Selecione um item para inspecionar no visor lateral${activePageName ? ` ou inserir em <strong>${escapeHubHtml(activePageName)}</strong>` : ""}.
          </div>
        </div>
        <div class="gh-map-filters-row">
          <label class="gh-map-search-wrap" aria-label="Buscar widgets no catálogo">
            <svg class="gh-map-search-ico" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">
              <circle cx="7" cy="7" r="4.8"></circle>
              <path d="M10.7 10.7L14 14"></path>
            </svg>
            <input type="search" class="gh-input gh-map-search-input" id="gh-inp-map-search" value="${escapeHubHtml(ui.mapSearch)}" placeholder="Filtrar ${GADGETS_WIDGET_CATALOG.length} widgets..." />
          </label>
          <div class="gh-wave-combo ${comboOpen ? "is-open" : ""}" id="gh-map-wave-combo">
            <button type="button" class="gh-wave-combo-trigger" id="gh-btn-map-wave-combo" aria-haspopup="listbox" aria-expanded="${comboOpen}" aria-label="Filtrar por onda">
              <span class="gh-wave-dot ${waveTone(ui.mapWaveFilter)}" aria-hidden="true"></span>
              <span class="gh-wave-combo-label">${escapeHubHtml(activeWaveLabel)}</span>
              <span class="gh-wave-combo-cnt">${waveCounts[ui.mapWaveFilter] ?? rows.length}</span>
              <svg class="gh-wave-combo-chev" width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M4 6l4 4 4-4"></path>
              </svg>
            </button>
            ${comboOpen ? `
              <div class="gh-wave-combo-menu" role="listbox" aria-label="Selecionar onda do catálogo">
                ${waves.map((w) => {
                  const isSel = ui.mapWaveFilter === w;
                  const lbl = w === "Todas" ? "Todas as ondas" : w;
                  return `
                    <button type="button" role="option" class="gh-wave-combo-opt" data-gh-map-wave-opt="${escapeHubHtml(w)}" aria-selected="${isSel}">
                      <span class="gh-wave-dot ${waveTone(w)}" aria-hidden="true"></span>
                      <span class="gh-wave-combo-opt-txt">${escapeHubHtml(lbl)}</span>
                      <span class="gh-wave-combo-cnt">${waveCounts[w] ?? 0}</span>
                      <span class="gh-wave-combo-chk" aria-hidden="true">${isSel ? "✓" : ""}</span>
                    </button>
                  `;
                }).join("")}
              </div>
            ` : ""}
          </div>
        </div>
      </div>
      <div class="gh-map-cats-bar">
        <div class="gh-cat-chips">
          ${cats.map((c) => `
            <button type="button" class="gh-cat-chip" data-gh-map-cat="${escapeHubHtml(c)}" aria-pressed="${ui.mapCategoryFilter === c}">
              <span>${escapeHubHtml(c)}</span>
              <span class="gh-cat-count">${catCounts[c] || 0}</span>
            </button>
          `).join("")}
        </div>
      </div>
    </div>

    <div class="gh-map-workspace">
      <div class="gh-card gh-map-list-card">
        <div class="gh-map-wrap">
          <table class="gh-map-table">
            <colgroup>
              <col class="gh-map-col-widget" />
              <col class="gh-map-col-cat" />
              <col class="gh-map-col-size" />
              <col class="gh-map-col-wave" />
              <col class="gh-map-col-esp" />
              <col class="gh-map-col-act" />
            </colgroup>
            <thead>
              <tr>
                <th>Widget</th>
                <th>Categoria</th>
                <th>Grade</th>
                <th>Onda</th>
                <th>ESP32-S3</th>
                <th>Ação</th>
              </tr>
            </thead>
            <tbody>
              ${rows.length === 0 ? `
                <tr><td colspan="6" style="text-align:center; padding:24px;" class="gh-sc-hint">Nenhum widget encontrado com os filtros atuais.</td></tr>
              ` : rows.map((item) => {
                const isSel = selectedItem?.type === item.type;
                const wCls = waveBadgeClass(item.wave);
                const isEspOk = item.espFit.toLowerCase().includes("compacto");
                const deps = resolveWidgetDependenciesForType(item.type, snapshot.widgetDependencies || []);
                const missingReq = deps.some((d) => d.required && !d.installed);
                const allReqReady = deps.some((d) => d.required) && !missingReq;
                const depBadge = deps.length === 0
                  ? ""
                  : missingReq
                    ? `<span class="gh-map-dep-pill is-missing" title="Requer instalação de pacote/app externo">Requer dep.</span>`
                    : allReqReady
                      ? `<span class="gh-map-dep-pill is-ok" title="Dependência externa detectada no Windows">Pronto</span>`
                      : `<span class="gh-map-dep-pill is-opt" title="Aceita CLIs/apps opcionais (${deps.map((d) => d.name).join(", ")})">Opcional</span>`;
                return `
                  <tr class="gh-map-row ${isSel ? "is-selected" : ""}" data-gh-map-pick="${escapeHubHtml(item.type)}" tabindex="0" aria-selected="${isSel}">
                    <td>
                      <div class="gh-map-row-main">
                        <span class="gh-map-row-ico ${wCls}" aria-hidden="true">${getWidgetSvgIcon(item.type)}</span>
                        <div class="gh-map-row-info">
                          <div class="gh-map-row-name">
                            <strong>${escapeHubHtml(item.name)}</strong>
                            <code class="gh-map-type-tag">${escapeHubHtml(item.type)}</code>
                            ${item.options.length > 0 ? `<span class="gh-map-opt-dot" title="${item.options.length} opções configuráveis">${item.options.length} opç.</span>` : ""}
                            ${depBadge}
                          </div>
                          <small class="gh-map-row-desc" title="${escapeHubHtml(item.desc)}">${escapeHubHtml(item.desc)}</small>
                        </div>
                      </div>
                    </td>
                    <td><span class="gh-map-cat-pill">${escapeHubHtml(item.cat)}</span></td>
                    <td>
                      <div class="gh-map-size-cell">
                        <strong>${item.w}×${item.h}</strong>
                        <small>mín. ${item.minW}×${item.minH}</small>
                      </div>
                    </td>
                    <td title="${escapeHubHtml(`${item.wave} · Origem: ${item.source.replace(/`([^`]+)`/g, "$1")}`)}">
                      <span class="gh-wave-pill ${wCls}">${escapeHubHtml(shortWaveLabel(item.wave))}</span>
                    </td>
                    <td title="${escapeHubHtml(item.espFit)}">
                      <span class="gh-map-esp-pill ${isEspOk ? "is-ok" : "is-android"}">${isEspOk ? "Compacto OK" : "Android 12×6"}</span>
                    </td>
                    <td>
                      <button type="button" class="gh-btn is-sm is-mint gh-map-row-add-btn" data-gh-map-add="${escapeHubHtml(item.type)}">+ Add</button>
                    </td>
                  </tr>
                `;
              }).join("")}
            </tbody>
          </table>
        </div>
      </div>

      <aside class="gh-card gh-map-preview-card" id="gh-map-preview-card" aria-label="Pré-visualização do widget selecionado">
        ${renderWidgetMapPreviewCardInnerHtml(cardUi, snapshot, previewUi, activePageName)}
      </aside>
    </div>
  `;
}
