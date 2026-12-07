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
} from "../state/gadgets-hub.js";
import { renderQrSvg } from "../state/gadgets-hub-qr.js";
import { GADGETS_WIDGET_CATALOG } from "../state/gadgets-hub-catalog.js";
import { formatWeatherTempValue, type WeatherCityCandidate } from "../state/weather.js";
import {
  escapeHubHtml,
  renderCompanionSpriteHtml,
  renderShortcutIconSvg,
  waveBadgeClass,
} from "./gadgets-hub-live-preview.js";

/** Contexto visual compartilhado para renderizar as seções secundárias (`Atalhos`, `Regras`, `Webhooks`, `Geral`, `Avançado`, `Mapa`). */
export interface GadgetsSectionsRenderState {
  selectedShortcutId: string;
  generalCategory: string;
  weatherQuery: string;
  weatherResults: WeatherCityCandidate[];
  weatherSearchStatus: string;
  mapSearch: string;
  mapWaveFilter: string;
  mapCategoryFilter: string;
  advancedJsonErr: string;
  qrTicket: GadgetsQrPairingTicket | null;
  qrMode: "android" | "web";
  tick: number;
  aiHookPreview: GadgetsAiHookPreview | null;
  aiHookBusyProvider: string;
  aiHookFeedback?: string;
  aiHookFeedbackIsError?: boolean;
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
export function renderRulesSectionHtml(snapshot: GadgetsHubSnapshot): string {
  const { pages, rules, shortcuts } = snapshot.config;
  const paused = Boolean(snapshot.rulesPausedUntilEpoch && snapshot.rulesPausedUntilEpoch * 1000 > Date.now());
  return `
    <div class="gh-card">
      <strong style="font-size:15px;">Regras</strong>
      <span class="gh-sc-hint">Automações determinísticas locais sem acesso a shell: reagem a sessões IA, mídia, Focus, webhooks e horários.</span>
    </div>
    <div class="gh-card">
      <strong style="font-size:13.5px;">Adicionar regra rápida</strong>
      <div class="gh-rule-presets">
        ${GADGETS_RULE_PRESET_DEFS.map((pr) => `<button type="button" class="gh-rule-chip" data-gh-rule-preset="${pr.key}">${escapeHubHtml(pr.label)}</button>`).join("")}
      </div>
    </div>
    <div class="gh-card" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
      <span class="gh-sc-hint">${paused ? "Todas as regras estão pausadas por 1 hora." : "Automações ativas respeitando contagem regressiva de troca de página."}</span>
      <button type="button" class="gh-btn is-sm" id="gh-btn-rules-pause" aria-pressed="${paused}">${paused ? "Retomar regras" : "Pausar todas por 1 hora"}</button>
    </div>
    <div style="display:grid; gap:10px;">
      ${rules.map((r, rIdx) => {
    const trig = GADGETS_RULE_TRIGGERS[r.when] ?? GADGETS_RULE_TRIGGERS["session-waiting"];
    const isLive = !paused && r.enabled && snapshot.activeRuleIds.includes(r.id);
    const daysList = (r.days || "").split(",").filter(Boolean);
    return `
          <article class="gh-rule-card ${r.enabled ? "" : "is-off"} ${isLive ? "is-live" : ""}">
            <div class="gh-rule-line">
              <label class="gh-switch"><input type="checkbox" data-gh-rule-enabled="${rIdx}" ${r.enabled ? "checked" : ""} /><span class="gh-switch-track"></span></label>
              <input type="text" class="gh-input" style="flex:1; min-width:180px;" data-gh-rule-field="name" data-gh-ridx="${rIdx}" value="${escapeHubHtml(r.name)}" />
              ${isLive ? `<span class="gh-rule-live-pill">● ativa agora</span>` : ""}
              <button type="button" class="gh-btn is-sm is-mint" data-gh-rule-test="${escapeHubHtml(r.id)}">Testar</button>
              <button type="button" class="gh-btn is-sm is-red" data-gh-rule-del="${rIdx}">Excluir</button>
            </div>
            <div class="gh-rule-line">
              <span class="gh-rule-key">Quando</span>
              <select class="gh-input" style="width:auto; min-width:220px;" data-gh-rule-when="${rIdx}">
                ${Object.entries(GADGETS_RULE_TRIGGERS).map(([k, v]) => `<option value="${k}" ${r.when === k ? "selected" : ""}>${escapeHubHtml(v.label)}</option>`).join("")}
              </select>
              ${trig.match ? `<input type="text" class="gh-input" style="flex:1; min-width:140px;" data-gh-rule-field="matchExpr" data-gh-ridx="${rIdx}" value="${escapeHubHtml(r.matchExpr)}" placeholder="${escapeHubHtml(trig.match)}" />` : ""}
              ${r.when === "push" ? `
                <select class="gh-input" style="width:auto;" data-gh-rule-op="${rIdx}">
                  ${Object.entries(GADGETS_RULE_PUSH_OPS).map(([ok, ol]) => `<option value="${ok}" ${(r.op || "on") === ok ? "selected" : ""}>${escapeHubHtml(ol)}</option>`).join("")}
                </select>
                <input type="text" class="gh-input" style="width:88px;" data-gh-rule-field="arg" data-gh-ridx="${rIdx}" value="${escapeHubHtml(r.arg)}" placeholder="valor" />
              ` : ""}
              ${trig.value ? `<input type="number" class="gh-input" style="width:82px;" data-gh-rule-num="arg" data-gh-ridx="${rIdx}" value="${escapeHubHtml(r.arg || String(trig.def ?? 0))}" /><span class="gh-sc-hint">${escapeHubHtml(trig.value)}</span>` : ""}
            </div>
            <div class="gh-rule-line">
              <span class="gh-rule-key">Então</span>
              <select class="gh-input" style="width:auto;" data-gh-rule-then="${rIdx}">
                ${Object.entries(GADGETS_RULE_ACTIONS).map(([ak, al]) => `<option value="${ak}" ${r.then === ak ? "selected" : ""}>${escapeHubHtml(al)}</option>`).join("")}
              </select>
              ${r.then === "goto" ? `
                <select class="gh-input" style="width:auto;" data-gh-rule-page="${rIdx}">
                  ${pages.map((p) => `<option value="${escapeHubHtml(p.id)}" ${p.id === r.pageId ? "selected" : ""}>${escapeHubHtml(p.name)}</option>`).join("")}
                </select>
              ` : r.then === "notify" ? `
                <input type="text" class="gh-input" style="flex:1;" data-gh-rule-field="text" data-gh-ridx="${rIdx}" value="${escapeHubHtml(r.text)}" placeholder="Mensagem curta" />
              ` : r.then === "push" ? `
                <input type="text" class="gh-input" style="width:120px;" data-gh-rule-field="pushKey" data-gh-ridx="${rIdx}" value="${escapeHubHtml(r.pushKey)}" placeholder="chave" />
                <input type="text" class="gh-input" style="width:140px;" data-gh-rule-field="pushValue" data-gh-ridx="${rIdx}" value="${escapeHubHtml(r.pushValue)}" placeholder="valor" />
              ` : `
                <select class="gh-input" style="width:auto;" data-gh-rule-shortcut="${rIdx}">
                  ${shortcuts.map((s) => `<option value="${escapeHubHtml(s.id)}" ${s.id === r.shortcutId ? "selected" : ""}>${escapeHubHtml(s.label)}</option>`).join("")}
                </select>
              `}
            </div>
            <details class="gh-subdetails">
              <summary>Opções de agendamento (${escapeHubHtml(r.days || "todo dia")} · descanso ${r.cooldownMin} min)</summary>
              <div class="gh-rule-line">
                <div style="display:flex; gap:4px; flex-wrap:wrap;">
                  ${GADGETS_RULE_DAYS.map(([did, dlab]) => `<button type="button" class="gh-day-btn" data-gh-rule-day="${rIdx}:${did}" aria-pressed="${daysList.length === 0 || daysList.includes(did)}">${dlab}</button>`).join("")}
                </div>
                <input type="text" class="gh-input" style="width:120px;" data-gh-rule-field="during" data-gh-ridx="${rIdx}" value="${escapeHubHtml(r.during)}" placeholder="09:00-18:00" />
                <label class="gh-sc-hint">Descanso (min): <input type="number" class="gh-input" style="width:70px; display:inline;" data-gh-rule-num="cooldownMin" data-gh-ridx="${rIdx}" value="${r.cooldownMin}" /></label>
              </div>
            </details>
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
    <div class="gh-card">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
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
      <div class="gh-sc-hint">
        Aceitas: <strong>${ws.requestsAccepted}</strong> · Rejeitadas: <strong>${ws.requestsRejected}</strong>
        ${ws.lastEventLabel ? ` · Última rota: <code>${escapeHubHtml(ws.lastEventLabel)}</code>` : ""}
      </div>
    </div>

    <div class="gh-card">
      <strong style="font-size:13.5px;">Experimentar no backend Rust</strong>
      <div class="gh-controls-row">
        <button type="button" class="gh-btn" id="gh-btn-wh-notify">Enviar notificação de teste</button>
        <button type="button" class="gh-btn" id="gh-btn-wh-demo">Enviar valor de teste ("demo")</button>
        <button type="button" class="gh-btn" id="gh-btn-wh-refresh">Atualizar snapshot</button>
      </div>
    </div>

    <div class="gh-card">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
        <strong style="font-size:13.5px;">De outras máquinas (TLS LAN &amp; Cofre Windows)</strong>
        <button type="button" class="gh-btn is-sm ${lanEnabled ? "is-mint" : ""}" id="gh-btn-wh-lan-toggle" aria-pressed="${lanEnabled}">
          ${lanEnabled ? "Desativar HTTPS LAN" : "Ativar HTTPS LAN"}
        </button>
      </div>
      <div class="gh-controls-row">
        <span class="gh-wave-pill ${snapshot.vaultBackendReady ? "is-w1" : "is-w3"}">${snapshot.vaultBackendReady ? "Cofre Windows ativo" : "Modo fallback"}</span>
        <code id="gh-wh-masked-token" style="padding:5px 10px; border-radius:7px; background:var(--gh-bg-deep); border:1px solid var(--gh-border); color:var(--gh-mint); font-size:12px;">${escapeHubHtml(snapshot.maskedWebhookToken)}</code>
        <button type="button" class="gh-btn is-sm is-mint" id="gh-btn-wh-copy-key">Copiar chave do Cofre</button>
        <button type="button" class="gh-btn is-sm" id="gh-btn-wh-rotate">Nova chave no Cofre</button>
        ${lanEnabled && ws.lanActive ? `<button type="button" class="gh-btn is-sm is-mint" id="gh-btn-wh-pair-qr">Gerar QR Login Direto (2 min)</button>` : ""}
      </div>
      ${lanEnabled ? `
        <div class="gh-wh-lan-grid">
          <div style="display:grid; gap:7px; min-width:0;">
            <div class="gh-controls-row">
              <div class="gh-seg-group">
                <button type="button" class="gh-seg-btn" data-gh-qr-mode="android" aria-pressed="${qrMode === "android"}">QR App Android (.apk)</button>
                <button type="button" class="gh-seg-btn" data-gh-qr-mode="web" aria-pressed="${qrMode === "web"}">QR iPhone / Web (PWA)</button>
              </div>
              ${ui?.qrTicket ? `<span class="gh-wave-pill is-w1">● Login direto ativo (120s · uso único)</span>` : `<span class="gh-wave-pill is-w2">Clique "Gerar QR Login Direto" para parear sem digitar chave</span>`}
            </div>
            <span class="gh-sc-hint">
              ${ui?.qrTicket
                ? (qrMode === "android"
                  ? "Aponte a câmera ou abra no Android para entrar direto no APK com chave temporária + SHA-256 TLS já preenchidos. Pelo cabo USB (<code>127.0.0.1</code>) não precisa senha."
                  : "Aponte a câmera do iPhone/Safari (ou navegador Android) para autenticar direto sem digitar chave, depois escolha <strong>Adicionar à Tela de Início</strong>.")
                : "Endpoint LAN (HTTPS P-256). Use o botão <strong>Gerar QR Login Direto</strong> acima para parear sem digitar a chave no celular:"}
            </span>
            <button type="button" class="gh-wh-cmdline" data-gh-wh-copy-raw="1">${escapeHubHtml(remoteCmd)}</button>
            ${ws.lanCertFingerprint ? `<span class="gh-sc-hint">SHA-256 TLS: <code>${escapeHubHtml(ws.lanCertFingerprint)}</code></span>` : ""}
          </div>
          ${qrSvg ? `<div class="gh-qr-frame" id="gh-wh-qr-box" title="${escapeHubHtml(activeQrUrl)}">${qrSvg}</div>` : ""}
        </div>
      ` : `<span class="gh-sc-hint">Ative o HTTPS LAN acima para abrir a porta <code>${lanPort}</code> autenticada para celulares/scripts na mesma rede Wi-Fi (ou use o cabo USB em <strong>Geral › Ponte USB ADB</strong> sem precisar de Wi-Fi/chave).</span>`}
    </div>

    <div class="gh-card">
      <strong style="font-size:13.5px;">Exemplos</strong>
      <div style="display:grid; gap:7px;">
        ${examples.map((ex, i) => `
          <div class="gh-wh-row">
            <span class="gh-sc-hint">${escapeHubHtml(ex.label)}</span>
            <button type="button" class="gh-wh-cmdline" data-gh-wh-copy="${i}">${escapeHubHtml(ex.cmd)}</button>
          </div>
        `).join("")}
      </div>
    </div>

    <div class="gh-card">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
        <strong style="font-size:13.5px;">Valores atuais (${snapshot.webhooks.length}) · Notificações (${snapshot.notifications.length})</strong>
        <button type="button" class="gh-btn is-sm is-red" id="gh-btn-wh-clear" ${snapshot.webhooks.length === 0 ? "disabled" : ""}>Excluir tudo</button>
      </div>
      <div style="display:grid; gap:6px;">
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
        <div style="display:grid; gap:5px; margin-top:6px;">
          ${snapshot.notifications.slice(0, 5).map((nt) => `
            <div class="gh-row-pill">
              <span class="gh-sc-hint"><strong>${escapeHubHtml(nt.title)}</strong>: ${escapeHubHtml(nt.text)}</span>
              <span class="gh-sc-hint">${escapeHubHtml(nt.at)}</span>
            </div>
          `).join("")}
        </div>
      ` : ""}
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
  return `
    <div class="gh-gen-slider-row">
      <label class="gh-sc-field">
        <span class="gh-sc-label">${escapeHubHtml(label)}</span>
        <input type="range" min="${min}" max="${max}" value="${shown}" data-gh-opt-range="${field}" data-gh-opt-default="${fallbackValue}" ${inherited ? "disabled" : ""} />
      </label>
      <span class="gh-sc-hint" data-gh-opt-val="${field}" style="text-align:right; font-variant-numeric:tabular-nums;">${inherited ? "Herdar" : `${shown} px`}</span>
      <label class="gh-gen-check" style="align-items:center;">
        <input type="checkbox" data-gh-opt-inherit="${field}" data-gh-opt-default="${fallbackValue}" ${inherited ? "checked" : ""} />
        <span>Herdar</span>
      </label>
    </div>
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
  const tab = ui.generalCategory;
  const show = (c: string) => tab === "all" || tab === c;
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
    <div class="gh-card">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
        <div>
          <strong style="font-size:15px;">Geral</strong>
          <div class="gh-sc-hint">Preferências OLED persistidas em <code>hub-config-v1.json</code>, Aparência global, Tela, Mudança de página, Clima Open-Meteo e Rede.</div>
        </div>
        <div class="gh-seg-group">
          ${[
      ["all", "Todas"],
      ["appearance", "Aparência & Tela"],
      ["pages", "Mudança de página"],
      ["network", "Clima & Ping"],
      ["companion", "Companion"],
      ["ai", "IA, Cotas & Hooks"],
      ["devices", "Dispositivos & Segurança"],
    ].map(([k, l]) => `<button type="button" class="gh-seg-btn" data-gh-gen-cat="${k}" aria-pressed="${tab === k}">${l}</button>`).join("")}
        </div>
      </div>
    </div>

    ${show("appearance") ? `
      <div class="gh-card" data-gh-card="global-appearance">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
          <div>
            <strong style="font-size:14px;">Aparência global</strong>
            <div class="gh-sc-hint">Define o estilo base de todas as páginas; páginas individuais podem sobrescrever em Aparência da página.</div>
          </div>
          <button type="button" class="gh-btn is-sm" id="gh-btn-app-reset">Restaurar aparência padrão</button>
        </div>
        <div class="gh-gen-grid2">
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
        </div>
        <div style="display:grid; gap:8px;">
          ${renderOptionalSliderRow("Tamanho da fonte", "fontSize", d.fontSize, 10, 24, 14)}
          ${renderOptionalSliderRow("Raio dos cantos (cartões)", "radius", d.radius, 0, 24, d.cornerRadius)}
          ${renderOptionalSliderRow("Espaço entre widgets", "widgetGap", d.widgetGap, 0, 24, 8)}
          ${renderOptionalSliderRow("Padding interno do widget", "widgetPadding", d.widgetPadding, 0, 24, 12)}
          ${renderOptionalSliderRow("Margem da página", "pagePadding", d.pagePadding, 0, 32, 14)}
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
          <label class="gh-sc-field">
            <span class="gh-sc-label">Página na pré-visualização</span>
            <select class="gh-input" id="gh-sel-app-preview-page" data-gh-gen-str="display.previewPageId">
              <option value="">(Página atual no editor)</option>
              ${snapshot.config.pages.map((p) => `<option value="${escapeHubHtml(p.id)}" ${d.previewPageId === p.id ? "selected" : ""}>${escapeHubHtml(p.name)}</option>`).join("")}
            </select>
          </label>
        </div>
        <div style="display:flex; justify-content:flex-end;">
          <button type="button" class="gh-btn is-sm is-mint" id="gh-btn-app-jump-preview">Abrir pré-visualização ao vivo ↗</button>
        </div>
      </div>

      <div class="gh-card" data-gh-card="screen">
        <strong style="font-size:14px;">Tela, Tema, Barra de Páginas &amp; Proteção OLED</strong>
        <div class="gh-gen-grid3">
          <label class="gh-sc-field">
            <span class="gh-sc-label">Idioma do painel</span>
            <select class="gh-input" id="gh-sel-scr-lang" data-gh-gen-str="display.language">
              <option value="pt-BR" ${d.language === "pt-BR" ? "selected" : ""}>Português (Brasil)</option>
              <option value="en" ${d.language === "en" ? "selected" : ""}>English</option>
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
          <label class="gh-sc-field">
            <span class="gh-sc-label">Orientação</span>
            <select class="gh-input" id="gh-sel-scr-orient" data-gh-gen-str="display.orientation">
              <option value="landscape" ${d.orientation === "landscape" ? "selected" : ""}>Paisagem</option>
              <option value="portrait" ${d.orientation === "portrait" ? "selected" : ""}>Retrato</option>
              <option value="auto" ${d.orientation === "auto" ? "selected" : ""}>Automática (sensor)</option>
            </select>
          </label>
        </div>
        <div class="gh-gen-grid3">
          <div class="gh-sc-field">
            <span class="gh-sc-label">Cor de destaque (${escapeHubHtml(d.accent)})</span>
            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
              <input type="color" id="gh-inp-scr-accent" data-gh-gen-str="display.accent" value="${escapeHubHtml(d.accent)}" style="width:36px; height:28px; padding:1px; background:var(--gh-bg-deep); border:1px solid var(--gh-border); border-radius:6px; cursor:pointer;" />
              ${accentPresets.map((hex) => `<button type="button" class="gh-gen-swatch" data-gh-accent-preset="${hex}" style="background:${hex};" aria-pressed="${d.accent.toLowerCase() === hex}" title="${hex}"></button>`).join("")}
            </div>
          </div>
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
        </div>
        <div class="gh-gen-grid3">
          <label class="gh-gen-check"><input type="checkbox" data-gh-gen-bool="display.showSeconds" ${d.showSeconds ? "checked" : ""} /><span>Mostrar segundos no relógio</span></label>
          <label class="gh-gen-check"><input type="checkbox" data-gh-gen-bool="display.hour12" ${d.hour12 ? "checked" : ""} /><span>Formato 12 horas</span></label>
          <label class="gh-gen-check"><input type="checkbox" data-gh-gen-bool="display.artTint" ${d.artTint ? "checked" : ""} /><span>Brush adaptativo / arte da música</span></label>
          <label class="gh-gen-check"><input type="checkbox" data-gh-gen-bool="display.burnInShift" ${d.burnInShift ? "checked" : ""} /><span>Deslocamento anti burn-in OLED</span></label>
          <label class="gh-gen-check"><input type="checkbox" data-gh-gen-bool="display.vibrate" ${d.vibrate ? "checked" : ""} /><span>Vibração háptica ao tocar</span></label>
          <label class="gh-gen-check"><input type="checkbox" data-gh-gen-bool="display.finishToast" ${d.finishToast ? "checked" : ""} /><span>Aviso ao concluir temporizadores</span></label>
          <label class="gh-gen-check"><input type="checkbox" data-gh-gen-bool="display.volumeKeys" ${d.volumeKeys ? "checked" : ""} /><span>Botões de volume no dispositivo</span></label>
          <label class="gh-gen-check"><input type="checkbox" data-gh-gen-bool="display.autoBrightness" ${d.autoBrightness ? "checked" : ""} /><span>Brilho automático ambiente</span></label>
          <label class="gh-gen-check"><input type="checkbox" data-gh-gen-bool="display.proximityWake" ${d.proximityWake ? "checked" : ""} /><span>Acordar tela por proximidade</span></label>
          <label class="gh-gen-check"><input type="checkbox" data-gh-gen-bool="display.controlsTop" ${d.controlsTop ? "checked" : ""} /><span>Controles de mídia no topo</span></label>
          <label class="gh-gen-check"><input type="checkbox" data-gh-gen-bool="display.nightWhenDark" ${d.nightWhenDark ? "checked" : ""} /><span>Modo noturno no escuro</span></label>
          <label class="gh-gen-check"><input type="checkbox" data-gh-gen-bool="display.nightWhenUnreachable" ${d.nightWhenUnreachable ? "checked" : ""} /><span>Noturno se PC estiver inacessível</span></label>
        </div>
        <div class="gh-gen-grid3">
          <label class="gh-sc-field"><span class="gh-sc-label">Esmaecer tela após ociosidade (min, 0=nunca)</span><input type="number" class="gh-input" min="0" max="1440" data-gh-gen-num="display.idleDimMin" value="${d.idleDimMin}" /></label>
          <label class="gh-sc-field"><span class="gh-sc-label">Atraso noturno se PC offline (min)</span><input type="number" class="gh-input" min="1" max="30" data-gh-gen-num="display.unreachableNightDelayMin" value="${d.unreachableNightDelayMin}" /></label>
          <label class="gh-sc-field"><span class="gh-sc-label">Brilho do modo noturno (${d.nightBrightnessPercent}%)</span><input type="range" min="1" max="30" data-gh-gen-num="display.nightBrightnessPercent" value="${d.nightBrightnessPercent}" /></label>
        </div>
        <div class="gh-gen-grid3">
          <label class="gh-gen-check" style="align-self:end;"><input type="checkbox" data-gh-gen-topbool="nightEnabled" ${g.nightEnabled ? "checked" : ""} /><span>Ativar modo noturno programado</span></label>
          <label class="gh-sc-field"><span class="gh-sc-label">Noturno De</span><input type="time" class="gh-input" data-gh-gen-top="nightStart" value="${escapeHubHtml(g.nightStart)}" /></label>
          <label class="gh-sc-field"><span class="gh-sc-label">Noturno Até</span><input type="time" class="gh-input" data-gh-gen-top="nightEnd" value="${escapeHubHtml(g.nightEnd)}" /></label>
        </div>
      </div>
    ` : ""}

    ${show("pages") ? `
      <div class="gh-card" data-gh-card="page-switching">
        <div>
          <strong style="font-size:14px;">Mudança de página</strong>
          <div class="gh-sc-hint">Controla página inicial padrão, tempo de retorno ocioso e proteções anti-troca brusca após toque humano.</div>
        </div>
        <div class="gh-gen-grid3">
          <label class="gh-sc-field">
            <span class="gh-sc-label">Página inicial</span>
            <select class="gh-input" id="gh-sel-pg-home" data-gh-gen-str="display.homePage">${snapshot.config.pages.map((p) => `<option value="${escapeHubHtml(p.id)}" ${d.homePage === p.id ? "selected" : ""}>${escapeHubHtml(p.name)}</option>`).join("")}</select>
          </label>
          <label class="gh-sc-field">
            <span class="gh-sc-label">Retornar à página inicial (s, 0=nunca)</span>
            <input type="number" class="gh-input" id="gh-inp-pg-idlereturn" min="0" max="3600" data-gh-gen-num="display.idleReturnSec" value="${d.idleReturnSec}" />
          </label>
          <label class="gh-sc-field">
            <span class="gh-sc-label">Contagem antes de trocar por regra (s)</span>
            <input type="number" class="gh-input" id="gh-inp-pg-countdown" min="0" max="30" data-gh-gen-num="display.switchCountdownSec" value="${d.switchCountdownSec}" />
          </label>
        </div>
        <div class="gh-gen-grid3">
          <label class="gh-sc-field">
            <span class="gh-sc-label">Tolerância após toque (touchGraceSec, s)</span>
            <input type="number" class="gh-input" id="gh-inp-pg-touchgrace" min="0" max="600" data-gh-gen-num="display.touchGraceSec" value="${d.touchGraceSec}" />
          </label>
          <label class="gh-sc-field">
            <span class="gh-sc-label">Permanência mínima antes de trocar (minDwellSec, s)</span>
            <input type="number" class="gh-input" id="gh-inp-pg-mindwell" min="0" max="600" data-gh-gen-num="display.minDwellSec" value="${d.minDwellSec}" />
          </label>
          <label class="gh-sc-field">
            <span class="gh-sc-label">Bloqueio manual máximo ao segurar (holdMaxMin, min)</span>
            <input type="number" class="gh-input" id="gh-inp-pg-holdmax" min="0" max="1440" data-gh-gen-num="display.holdMaxMin" value="${d.holdMaxMin}" />
          </label>
        </div>
      </div>
    ` : ""}

    ${show("network") ? `
      <div class="gh-card" data-gh-card="weather">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
          <div>
            <strong style="font-size:14px;">Clima (Open-Meteo · Top Notch, Dock &amp; Hub)</strong>
            <div class="gh-sc-hint">Escolha cidade exata ou cole Latitude/Longitude (GPS), unidade e modelo numérico do Open-Meteo.</div>
          </div>
          <span class="gh-wave-pill ${sig.weatherErrorCode ? "is-w3" : "is-w1"}" id="gh-wx-live-pill">
            ${escapeHubHtml(`${wxModeLabel} · ${sig.weatherCity || wx.city}${sig.weatherRegion ? ` (${sig.weatherRegion})` : ""} · ${wxTempPreview}`)}
          </span>
        </div>
        <div class="gh-controls-row">
          <input type="search" class="gh-input" id="gh-inp-wx-query" style="flex:1; min-width:220px;" value="${escapeHubHtml(ui.weatherQuery)}" placeholder="Buscar cidade (ex.: Uberlândia, Curitiba, Campinas...)" />
          <button type="button" class="gh-btn is-sm is-mint" id="gh-btn-wx-search">Pesquisar</button>
          <button type="button" class="gh-btn is-sm" id="gh-btn-wx-auto">Usar IP automático</button>
          <button type="button" class="gh-btn is-sm" id="gh-btn-wx-refresh">Atualizar agora</button>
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
            <span class="gh-sc-label">Unidade de temperatura</span>
            <select class="gh-input" id="gh-sel-wx-unit">
              <option value="celsius" ${wx.temperatureUnit === "celsius" ? "selected" : ""}>Celsius (°C)</option>
              <option value="fahrenheit" ${wx.temperatureUnit === "fahrenheit" ? "selected" : ""}>Fahrenheit (°F)</option>
            </select>
          </label>
          <label class="gh-sc-field">
            <span class="gh-sc-label">Modelo de previsão (Open-Meteo)</span>
            <select class="gh-input" id="gh-sel-wx-model">
              <option value="auto" ${wx.forecastModel === "auto" ? "selected" : ""}>Automático (melhor opção do Open-Meteo)</option>
              <option value="gfs_seamless" ${wx.forecastModel === "gfs_seamless" ? "selected" : ""}>GFS (NOAA)</option>
              <option value="ecmwf_ifs025" ${wx.forecastModel === "ecmwf_ifs025" ? "selected" : ""}>ECMWF IFS (0.25°)</option>
              <option value="icon_seamless" ${wx.forecastModel === "icon_seamless" ? "selected" : ""}>ICON (DWD)</option>
              <option value="ukmo_seamless" ${wx.forecastModel === "ukmo_seamless" ? "selected" : ""}>UKMO (Met Office)</option>
            </select>
          </label>
        </div>
        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
          <span class="gh-sc-hint">Só o Automático e o GFS fornecem todos os valores (chance de chuva). Para precisão máxima de bairro/cidade, selecione pela busca ou informe Latitude/Longitude do GPS.</span>
          <button type="button" class="gh-btn is-mint" id="gh-btn-wx-apply">Aplicar clima agora</button>
        </div>
      </div>

      <div class="gh-card" data-gh-card="ping-network">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
          <div>
            <strong style="font-size:14px;">Ping &amp; Adaptadores de Rede</strong>
            <div class="gh-sc-hint">Monitora latência nativa (ICMP Win32, sem shell) para a barra do REDE e regra <code>ping-high</code>, e escolhe quais adaptadores entram na soma RX/TX.</div>
          </div>
          <span class="gh-wave-pill ${pingBadgeCls}" id="gh-ping-live-pill">${escapeHubHtml(pingBadgeText)}</span>
        </div>
        <div class="gh-controls-row">
          <label class="gh-sc-field" style="flex:1; min-width:220px;">
            <span class="gh-sc-label">Alvo do Ping (IP ou hostname; vazio desativa)</span>
            <input type="text" class="gh-input" id="gh-inp-ping-host" value="${escapeHubHtml(pg.host)}" maxlength="128" placeholder="Ex.: 1.1.1.1, 8.8.8.8 ou router.local" />
          </label>
          <button type="button" class="gh-btn is-sm" data-gh-ping-preset="1.1.1.1">1.1.1.1</button>
          <button type="button" class="gh-btn is-sm" data-gh-ping-preset="8.8.8.8">8.8.8.8</button>
          <button type="button" class="gh-btn is-sm" data-gh-ping-preset="">Desativar</button>
          <button type="button" class="gh-btn is-sm is-mint" id="gh-btn-ping-apply">Aplicar &amp; testar ping</button>
        </div>
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
          <span class="gh-sc-label">Adaptadores Windows monitorados (${pg.selectedAdapters.length === 0 ? "Automático — todos os físicos ativos" : `${pg.selectedAdapters.length} selecionado(s)`})</span>
          <button type="button" class="gh-btn is-sm" id="gh-btn-ping-auto-adapters" ${pg.selectedAdapters.length === 0 ? "disabled" : ""}>Usar automático</button>
        </div>
        <div class="gh-adapter-list" id="gh-net-adapter-list">
          ${sys.netAdapters.length > 0 ? sys.netAdapters.map((ad) => {
            const isChecked = pg.selectedAdapters.some((sel) => sel.toLowerCase() === ad.id.toLowerCase() || sel.toLowerCase() === ad.name.toLowerCase());
            return `
              <label class="gh-adapter-row">
                <span style="display:flex; align-items:center; gap:8px; min-width:0;">
                  <input type="checkbox" data-gh-ping-adapter="${escapeHubHtml(ad.id)}" data-gh-adapter-name="${escapeHubHtml(ad.name)}" ${isChecked ? "checked" : ""} />
                  <strong style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHubHtml(ad.name)}</strong>
                  <code style="font-size:10px; color:var(--gh-dim);">${escapeHubHtml(ad.id)}</code>
                </span>
                <span style="display:flex; align-items:center; gap:8px; flex-shrink:0;">
                  <span style="font-size:11px; color:var(--gh-sec);">↓ ${ad.rxKbps} · ↑ ${ad.txKbps} KB/s</span>
                  <span class="gh-wave-pill ${ad.active ? "is-w1" : "is-w2"}">${ad.active ? "Ativo" : "Ignorado"}</span>
                </span>
              </label>
            `;
          }).join("") : `<span class="gh-sc-hint">Nenhum adaptador físico ativo enumerado ainda; o modo automático monitora assim que a interface Windows responder.</span>`}
        </div>
      </div>
    ` : ""}

    ${show("companion") ? `
      <div class="gh-card">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <div>
            <strong style="font-size:14px;">Companion Tokibi 1:1 (Opção C)</strong>
            <div class="gh-sc-hint">Espelha personagem, traje e reações reais de Música, Foco e IA.</div>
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
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <div>
            <strong style="font-size:14px;">IA, Cotas &amp; GitHub CLI</strong>
            <div class="gh-sc-hint">Leitura somente local de sessões, limites CLI oficiais e GitHub sem armazenar segredos ou prompts.</div>
          </div>
          <button type="button" class="gh-btn is-sm is-mint" id="gh-btn-ai-refresh">Atualizar agora</button>
        </div>
        <div class="gh-gen-grid2">
          <label class="gh-row-pill" style="justify-content:space-between;">
            <span class="gh-gen-check"><input type="checkbox" data-gh-ai-bool="claudeEnabled" ${aiCfg.claudeEnabled ? "checked" : ""} /><span>Claude Code</span></span>
            ${aiQuotaBadge("claude", aiCfg.claudeEnabled)}
          </label>
          <label class="gh-row-pill" style="justify-content:space-between;">
            <span class="gh-gen-check"><input type="checkbox" data-gh-ai-bool="codexEnabled" ${aiCfg.codexEnabled ? "checked" : ""} /><span>Codex CLI</span></span>
            ${aiQuotaBadge("codex", aiCfg.codexEnabled)}
          </label>
          <label class="gh-row-pill" style="justify-content:space-between;">
            <span class="gh-gen-check"><input type="checkbox" data-gh-ai-bool="chatgptEnabled" ${aiCfg.chatgptEnabled ? "checked" : ""} /><span>ChatGPT (OAuth / Codex)</span></span>
            ${aiQuotaBadge("chatgpt", aiCfg.chatgptEnabled)}
          </label>
          <label class="gh-row-pill" style="justify-content:space-between;">
            <span class="gh-gen-check"><input type="checkbox" data-gh-ai-bool="antigravityEnabled" ${aiCfg.antigravityEnabled ? "checked" : ""} /><span>Antigravity IDE &amp; agy</span></span>
            ${aiQuotaBadge("antigravity", aiCfg.antigravityEnabled)}
          </label>
          <label class="gh-row-pill" style="justify-content:space-between;">
            <span class="gh-gen-check"><input type="checkbox" data-gh-ai-bool="githubEnabled" ${aiCfg.githubEnabled ? "checked" : ""} /><span>GitHub CLI (gh)</span></span>
            <span class="gh-wave-pill ${!aiCfg.githubEnabled ? "is-w2" : (ghSummary?.status === "ready" ? "is-w1" : (ghSummary?.status === "needs_auth" ? "is-w3" : "is-w2"))}">
              ${escapeHubHtml(!aiCfg.githubEnabled ? "Desativado" : (ghSummary?.status === "ready" ? `@${ghSummary.handle}` : (ghSummary?.status === "needs_auth" ? "Sem login" : "Aguardando")))}
            </span>
          </label>
          <label class="gh-sc-field">
            <span class="gh-sc-label">Exibição dos anéis de cota</span>
            <select class="gh-input" id="gh-sel-ai-quota-mode">
              <option value="remaining" ${aiCfg.quotaDisplay === "remaining" ? "selected" : ""}>Percentual restante (restam XX%)</option>
              <option value="used" ${aiCfg.quotaDisplay === "used" ? "selected" : ""}>Percentual consumido (usado XX%)</option>
            </select>
          </label>
        </div>
      </div>

      <div class="gh-card" data-gh-card="ai-hooks">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <div>
            <strong style="font-size:14px;">Hooks Opt-in de Clientes CLI (--agent-hook)</strong>
            <div class="gh-sc-hint">Nenhum arquivo é alterado sem prévia de diff e backup <code>.tokibi-bak</code>; entradas externas (Koda / scripts do usuário) são sempre preservadas.</div>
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
                    ${hk.thirdPartyHooksCount > 0 ? `<span class="gh-wave-pill is-w1">${hk.thirdPartyHooksCount} externo(s) preservado(s)</span>` : ""}
                  </div>
                  <div class="gh-sc-hint">${escapeHubHtml(hk.statusNote)}</div>
                  <div class="gh-sc-hint">${escapeHubHtml(hk.trustHint)}</div>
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
                <pre style="margin:0; padding:8px; border-radius:8px; background:#05070a; font-size:10.5px; max-height:150px; overflow:auto; white-space:pre-wrap;">${escapeHubHtml(ui.aiHookPreview.beforeExcerpt)}</pre>
              </div>
              <div style="display:grid; gap:4px;">
                <span class="gh-sc-label">Depois (com backup .tokibi-bak)</span>
                <pre style="margin:0; padding:8px; border-radius:8px; background:#05070a; font-size:10.5px; max-height:150px; overflow:auto; white-space:pre-wrap;">${escapeHubHtml(ui.aiHookPreview.afterExcerpt)}</pre>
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
      <div class="gh-card" data-gh-card="adb-bridge">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
          <div>
            <strong style="font-size:14px;">Ponte USB ADB (Android 12×6)</strong>
            <div class="gh-sc-hint">Detecta <code>adb.exe</code>, lista aparelhos autorizados em USB e cria túnel seguro <code>adb reverse</code> para o servidor loopback sem expor Wi-Fi.</div>
          </div>
          <span class="gh-wave-pill ${snapshot.deviceBridges.adbLastSyncStatus === "synced" || snapshot.deviceBridges.adbLastSyncStatus === "ready" ? "is-w1" : (snapshot.deviceBridges.adbLastSyncStatus === "idle" ? "is-w2" : "is-w3")}" id="gh-adb-status-pill">
            ${escapeHubHtml(
              snapshot.deviceBridges.adbLastSyncStatus === "synced"
                ? `Sincronizado (${snapshot.deviceBridges.adbDevices.filter((x) => x.reverseBound).length} USB)`
                : snapshot.deviceBridges.adbLastSyncStatus === "ready"
                  ? `Pronto (${snapshot.deviceBridges.adbDevices.filter((x) => x.state === "device").length} online)`
                  : snapshot.deviceBridges.adbLastErrorCode === "adb_executable_not_found"
                    ? "adb.exe ausente"
                    : snapshot.deviceBridges.adbLastErrorCode === "adb_device_unauthorized"
                      ? "Autorizar no celular"
                      : snapshot.deviceBridges.adbLastErrorCode === "adb_no_online_device"
                        ? "Sem aparelho USB"
                        : snapshot.deviceBridges.adbLastErrorCode || (snapshot.deviceBridges.adbAvailable ? "Aguardando aparelho USB" : "Clique Detectar"),
            )}
          </span>
        </div>
        <div class="gh-gen-grid2">
          <label class="gh-sc-field">
            <span class="gh-sc-label">Caminho do adb.exe (vazio = detectar automaticamente)</span>
            <input type="text" class="gh-input" id="gh-inp-adb-path" value="${escapeHubHtml(g.connection.adbPath)}" maxlength="260" placeholder="Detecção automática no SDK Android / PATH" />
            <span class="gh-sc-hint">${snapshot.deviceBridges.detectedAdbPath ? `Encontrado: ${escapeHubHtml(snapshot.deviceBridges.detectedAdbPath)}` : "Nenhum adb.exe detectado nesta sessão ainda."}</span>
          </label>
          <label class="gh-sc-field">
            <span class="gh-sc-label">Aparelho Android alvo</span>
            <select class="gh-input" id="gh-sel-adb-serial">
              <option value="" ${!g.connection.selectedAdbSerial ? "selected" : ""}>Automático (primeiro USB autorizado)</option>
              ${snapshot.deviceBridges.adbDevices.map((dev) => `
                <option value="${escapeHubHtml(dev.serial)}" ${g.connection.selectedAdbSerial === dev.serial ? "selected" : ""}>
                  ${escapeHubHtml(`${dev.model || dev.serial} (${dev.serial} · ${dev.state}${dev.reverseBound ? " · reverse OK" : ""})`)}
                </option>
              `).join("")}
            </select>
          </label>
        </div>
        <div class="gh-gen-grid2">
          <label class="gh-sc-field">
            <span class="gh-sc-label">Porta adb reverse (0 = acompanhar porta HTTP ${g.webhookPort})</span>
            <input type="number" class="gh-input" id="gh-inp-adb-port" min="0" max="65535" value="${g.connection.adbReversePort}" />
          </label>
          <label class="gh-gen-check" style="align-self:end;">
            <input type="checkbox" id="gh-chk-adb-auto-open" ${g.connection.adbAutoOpenUrl ? "checked" : ""} />
            <span>Abrir URL local 127.0.0.1 no WebView Android ao sincronizar</span>
          </label>
        </div>
        <div class="gh-controls-row">
          <button type="button" class="gh-btn is-sm" id="gh-btn-bridge-probe">Detectar ADB &amp; Portas Serial</button>
          <button type="button" class="gh-btn is-sm is-mint" id="gh-btn-adb-sync">Parear USB (adb reverse)</button>
          <button type="button" class="gh-btn is-sm" id="gh-btn-adb-push-open">Abrir no App / Android</button>
          <button type="button" class="gh-btn is-sm" id="gh-btn-adb-install-apk" ${snapshot.deviceBridges.apkBundled ? "" : "title=\"Compile ou empacote o APK Android primeiro\""}>
            ${snapshot.deviceBridges.apkInstalledOnTarget ? "Atualizar APK (.apk)" : "Instalar APK no Android (.apk)"}
          </button>
        </div>
        <div class="gh-sc-hint">
          App nativo <code>com.tokibi.companion</code>: ${snapshot.deviceBridges.apkBundled ? "<strong>.apk pronto para USB</strong>" : "compile em <code>apps/android</code>"} ·
          No aparelho: <strong>${snapshot.deviceBridges.apkInstalledOnTarget ? "Instalado" : "Ainda não detectado"}</strong>
          ${snapshot.deviceBridges.apkLastErrorCode ? ` (${escapeHubHtml(snapshot.deviceBridges.apkLastErrorCode)})` : ""} ·
          No iPhone/iPad: escaneie o QR HTTPS LAN na aba <em>Webhooks</em> e adicione à Tela de Início.
          ${snapshot.deviceBridges.adbLastErrorCode === "adb_executable_not_found"
            ? "<br><strong style=\"color:#f4a83e;\">adb.exe não encontrado neste PC. Instale o Android Platform Tools (<code>winget install Google.PlatformTools</code>) ou informe o caminho completo até <code>adb.exe</code> acima.</strong>"
            : snapshot.deviceBridges.adbLastErrorCode === "adb_device_unauthorized"
              ? "<br><strong style=\"color:#f4a83e;\">Ação no celular: aceite o pop-up 'Permitir depuração USB' na tela do Android e clique em Parear USB novamente.</strong>"
              : (snapshot.deviceBridges.adbLastErrorCode === "adb_no_online_device"
                ? "<br>Dica USB: ative <em>Opções do desenvolvedor › Depuração USB</em> e conecte o cabo em modo Transferência de Arquivos / PTP."
                : "")}
        </div>
      </div>

      <div class="gh-card" data-gh-card="esp32-bridge">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
          <div>
            <strong style="font-size:14px;">Bridge ESP32-S3 (Serial COM / Wi-Fi RGB565 480×320)</strong>
            <div class="gh-sc-hint">Renderiza a página em framebuffer nativo <code>480×320 RGB565</code> (307 KB) ou estado compacto <code>TKB1</code> e envia pela porta Serial Windows ou TCP LAN.</div>
          </div>
          <span class="gh-wave-pill ${snapshot.deviceBridges.esp32LastSyncStatus === "sent" ? "is-w1" : (snapshot.deviceBridges.esp32LastSyncStatus === "idle" ? "is-w2" : "is-w3")}" id="gh-esp32-status-pill">
            ${escapeHubHtml(
              snapshot.deviceBridges.esp32LastSyncStatus === "sent"
                ? `Enviado (${snapshot.deviceBridges.esp32LastTransport} · ${snapshot.deviceBridges.esp32LastTarget} · ${(snapshot.deviceBridges.esp32LastBytes / 1024).toFixed(1)} KB)`
                : snapshot.deviceBridges.esp32LastErrorCode || "Aguardando envio",
            )}
          </span>
        </div>
        <div class="gh-gen-grid3">
          <label class="gh-sc-field">
            <span class="gh-sc-label">Transporte ESP32-S3</span>
            <select class="gh-input" id="gh-sel-esp32-transport">
              <option value="auto" ${g.connection.esp32Transport === "auto" ? "selected" : ""}>Automático (Serial → Wi-Fi)</option>
              <option value="serial" ${g.connection.esp32Transport === "serial" ? "selected" : ""}>Serial USB (COM Windows)</option>
              <option value="wifi" ${g.connection.esp32Transport === "wifi" ? "selected" : ""}>Wi-Fi LAN (TCP RGB565)</option>
            </select>
          </label>
          <label class="gh-sc-field">
            <span class="gh-sc-label">Porta Serial COM</span>
            <div style="display:flex; gap:6px;">
              <select class="gh-input" id="gh-sel-esp32-port" style="flex:1;">
                <option value="" ${!g.connection.esp32SerialPort ? "selected" : ""}>Auto (${snapshot.deviceBridges.serialPorts[0]?.portName || "nenhuma COM"})</option>
                ${snapshot.deviceBridges.serialPorts.map((sp) => `
                  <option value="${escapeHubHtml(sp.portName)}" ${g.connection.esp32SerialPort === sp.portName ? "selected" : ""}>
                    ${escapeHubHtml(`${sp.portName} · ${sp.deviceLabel}`)}
                  </option>
                `).join("")}
              </select>
              <input type="text" class="gh-input" id="gh-inp-esp32-port" style="width:76px;" value="${escapeHubHtml(g.connection.esp32SerialPort)}" placeholder="COM4" maxlength="8" />
            </div>
          </label>
          <label class="gh-sc-field">
            <span class="gh-sc-label">Baud rate Serial</span>
            <select class="gh-input" id="gh-sel-esp32-baud">
              ${[115200, 460800, 921600, 1500000, 2000000].map((b) => `<option value="${b}" ${g.connection.esp32BaudRate === b ? "selected" : ""}>${b.toLocaleString("en-US")} bps</option>`).join("")}
            </select>
          </label>
        </div>
        <div class="gh-gen-grid3">
          <label class="gh-sc-field">
            <span class="gh-sc-label">Host Wi-Fi ESP32 (IP / .local)</span>
            <input type="text" class="gh-input" id="gh-inp-esp32-host" value="${escapeHubHtml(g.connection.esp32WifiHost)}" placeholder="Ex.: 192.168.15.80" maxlength="128" />
          </label>
          <label class="gh-sc-field">
            <span class="gh-sc-label">Porta TCP ESP32</span>
            <input type="number" class="gh-input" id="gh-inp-esp32-tcp" min="1024" max="65535" value="${g.connection.esp32WifiPort}" />
          </label>
          <label class="gh-sc-field">
            <span class="gh-sc-label">Formato do quadro TKB1</span>
            <select class="gh-input" id="gh-sel-esp32-fmt">
              <option value="rgb565_full" ${g.connection.esp32FrameFormat === "rgb565_full" ? "selected" : ""}>RGB565 480×320 completo (~300 KB)</option>
              <option value="state_json" ${g.connection.esp32FrameFormat === "state_json" ? "selected" : ""}>Estado compacto JSON + Pack idx4</option>
            </select>
          </label>
        </div>
        <div class="gh-controls-row">
          <button type="button" class="gh-btn is-sm is-mint" id="gh-btn-esp32-push">Enviar Quadro ESP32 Agora</button>
          <button type="button" class="gh-btn is-sm" id="gh-btn-bridge-probe-com">Atualizar Portas COM</button>
        </div>
      </div>

      <div class="gh-card">
        <strong style="font-size:14px;">Dispositivos &amp; Controles Opt-in (Ondas 2 e 3)</strong>
        ${g.devices.map((dev, di) => `
          <div class="gh-row-pill">
            <input type="text" class="gh-input" style="max-width:240px;" data-gh-dev-name="${di}" value="${escapeHubHtml(dev.name)}" />
            <span class="gh-sc-hint">${escapeHubHtml(dev.linkLabel)}</span>
            <label class="gh-gen-check"><input type="checkbox" data-gh-dev-all="${di}" ${dev.showAllPages ? "checked" : ""} /><span>Mostrar todas páginas</span></label>
          </div>
        `).join("")}
        <div class="gh-gen-grid3">
          <label class="gh-gen-check"><input type="checkbox" data-gh-gen-topbool="allowProcessKillOptIn" ${g.allowProcessKillOptIn ? "checked" : ""} /><span>Opt-in encerrar processos (Onda 3)</span></label>
          <label class="gh-gen-check"><input type="checkbox" data-gh-gen-topbool="allowPowerOptIn" ${g.allowPowerOptIn ? "checked" : ""} /><span>Opt-in energia Windows (Onda 3)</span></label>
          <label class="gh-gen-check"><input type="checkbox" data-gh-gen-topbool="allowTrackpadOptIn" ${g.allowTrackpadOptIn ? "checked" : ""} /><span>Opt-in trackpad remoto (Onda 3)</span></label>
        </div>
        <div class="gh-gen-grid2">
          <label class="gh-sc-field"><span class="gh-sc-label">Porta HTTP loopback (TLS usa +1)</span><input type="number" class="gh-input" min="1024" max="65534" data-gh-gen-topnum="webhookPort" value="${g.webhookPort}" /></label>
          <label class="gh-gen-check" style="align-self:end;"><input type="checkbox" data-gh-gen-topbool="webhookLanEnabled" ${g.webhookLanEnabled ? "checked" : ""} /><span>Habilitar acesso LAN TLS (porta ${g.webhookPort + 1})</span></label>
        </div>
        <div class="gh-row-pill" style="flex-wrap:wrap;">
          <span class="gh-sc-hint">
            <strong>Servidor Webhooks (Onda 2 Frente 2):</strong>
            ${snapshot.webhookServer.loopbackActive ? `Loopback 127.0.0.1:${snapshot.webhookServer.loopbackPort}` : "Loopback inativo"} ·
            ${snapshot.webhookServer.lanActive ? `HTTPS LAN ${escapeHubHtml(snapshot.webhookServer.lanHostIp)}:${snapshot.webhookServer.lanPort}` : "LAN desligada"}
          </span>
          <span class="gh-wave-pill ${snapshot.webhookServer.loopbackActive ? "is-w1" : "is-w3"}">${snapshot.webhookServer.requestsAccepted} req ok</span>
        </div>
        <div class="gh-row-pill" style="flex-wrap:wrap;">
          <span class="gh-sc-hint">
            <strong>Telemetria Windows (Onda 2):</strong>
            CPU ${snapshot.system.cpuPercent}% · GPU ${snapshot.system.gpuPercent}% · RAM ${snapshot.system.memoryUsedPercent}% · Saída ${escapeHubHtml(snapshot.system.audio.defaultOutputName)} (${snapshot.system.audio.masterVolumePercent}%) · ${snapshot.system.displays.length} tela(s) · ${snapshot.system.powerPlans.length} planos
          </span>
          <span class="gh-wave-pill is-w1">${escapeHubHtml(snapshot.system.collectorBackend)}</span>
        </div>
      </div>
    ` : ""}
  `;
}

/** Renderiza a aba `Avançado` com diagnóstico local seguro e editor JSON validado em Rust.
 * @param snapshot Snapshot completo atual do Hub (entrada).
 * @param ui Estado auxiliar com eventual mensagem de erro (entrada).
 * @returns HTML completo da seção `Avançado`.
 */
export function renderAdvancedSectionHtml(snapshot: GadgetsHubSnapshot, ui: GadgetsSectionsRenderState): string {
  return `
    <div class="gh-card">
      <strong style="font-size:15px;">Avançado</strong>
      <span class="gh-sc-hint">Editor JSON conectado ao comando Rust <code>apply_gadgets_hub_json</code>. Segredos nunca são exportados neste documento.</span>
    </div>
    <div class="gh-card">
      <dl class="gh-adv-dl">
        <dt>Contrato</dt><dd>${escapeHubHtml(snapshot.contract)} v${snapshot.schemaVersion}</dd>
        <dt>Persistência Local</dt><dd><code>%LOCALAPPDATA%\\Tokibi\\hub-config-v1.json</code></dd>
        <dt>Logs Estruturados</dt><dd><code>%LOCALAPPDATA%\\Tokibi\\logs\\</code></dd>
        <dt>Cofre Windows</dt><dd>${snapshot.vaultBackendReady ? "Ativo (`Credential Manager`)" : "Fallback mascarado"}</dd>
      </dl>
    </div>
    <div class="gh-card">
      <textarea class="gh-input" id="gh-inp-adv-json" rows="16" spellcheck="false" style="font-family:Consolas, monospace;">${escapeHubHtml(snapshot.sanitizedExportJson)}</textarea>
      <div class="gh-controls-row">
        <button type="button" class="gh-btn is-mint" id="gh-btn-adv-apply">Aplicar JSON</button>
        <span class="gh-sc-hint" style="color:var(--gh-red);">${escapeHubHtml(ui.advancedJsonErr)}</span>
      </div>
    </div>
  `;
}

/** Renderiza o inventário completo dos `132` widgets catalogados com filtros por onda e categoria.
 * @param ui Estado atual de busca e filtros da tabela (entrada).
 * @returns HTML completo da seção `Mapa Widgets`.
 */
export function renderWidgetMapSectionHtml(ui: GadgetsSectionsRenderState): string {
  const mq = ui.mapSearch.trim().toLowerCase();
  const waves = ["Todas", "Onda 1 · Base Tokibi", "Onda 2 · Telemetria & Deck Windows", "Onda 3 · Integração Externa", "Onda 3 · Opt-in Segurança"];
  const cats = ["Todas", "Tempo", "Pessoal", "Clima & Céu", "Computador", "Web & Dados", "IA & Código", "Layout", "Control Deck"];
  const rows = GADGETS_WIDGET_CATALOG.filter((item) => {
    const wOk = ui.mapWaveFilter === "Todas" || item.wave === ui.mapWaveFilter;
    const cOk = ui.mapCategoryFilter === "Todas" || item.cat === ui.mapCategoryFilter;
    const qOk = !mq || `${item.type} ${item.name} ${item.desc} ${item.source}`.toLowerCase().includes(mq);
    return wOk && cOk && qOk;
  });

  return `
    <div class="gh-card">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
        <div>
          <strong style="font-size:14.5px;">Mapa Completo dos ${GADGETS_WIDGET_CATALOG.length} Widgets</strong>
          <div class="gh-sc-hint">Inventário oficial sincronizado entre Rust Core (Onda 1) e roadmap Android / ESP32-S3.</div>
        </div>
        <input type="text" class="gh-input" id="gh-inp-map-search" value="${escapeHubHtml(ui.mapSearch)}" placeholder="Filtrar ${GADGETS_WIDGET_CATALOG.length} widgets..." style="max-width:240px;" />
      </div>
      <div class="gh-cat-chips">${waves.map((w) => `<button type="button" class="gh-cat-chip" data-gh-map-wave="${escapeHubHtml(w)}" aria-pressed="${ui.mapWaveFilter === w}">${escapeHubHtml(w)}</button>`).join("")}</div>
      <div class="gh-cat-chips">${cats.map((c) => `<button type="button" class="gh-cat-chip" data-gh-map-cat="${escapeHubHtml(c)}" aria-pressed="${ui.mapCategoryFilter === c}">${escapeHubHtml(c)}</button>`).join("")}</div>
      <div class="gh-map-wrap">
        <table class="gh-map-table">
          <thead><tr><th>Tipo</th><th>Nome PT-BR</th><th>Categoria</th><th>Tamanho</th><th>Onda &amp; Origem</th><th>ESP32-S3</th></tr></thead>
          <tbody>
            ${rows.map((item) => `
              <tr>
                <td><code>${escapeHubHtml(item.type)}</code></td>
                <td><strong>${escapeHubHtml(item.name)}</strong><br><small style="color:var(--gh-dim);">${escapeHubHtml(item.desc)}</small></td>
                <td>${escapeHubHtml(item.cat)}</td>
                <td><code>${item.w}×${item.h}</code> <small>(${item.minW}×${item.minH})</small></td>
                <td><span class="gh-wave-pill ${waveBadgeClass(item.wave)}">${escapeHubHtml(item.wave)}</span><br><small style="color:var(--gh-dim);">${escapeHubHtml(item.source)}</small></td>
                <td><small>${escapeHubHtml(item.espFit)}</small></td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;
}
