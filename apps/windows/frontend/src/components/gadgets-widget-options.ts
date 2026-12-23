import type {
  GadgetsHubSnapshot,
  GadgetsWidgetPlacement,
} from "../state/gadgets-hub.js";
import {
  GADGETS_WIDGET_CATALOG,
  resolveWidgetDependenciesForType,
  type GadgetsCatalogItem,
  type GadgetsCatalogOptionChoice,
  type GadgetsCatalogOptionSpec,
} from "../state/gadgets-hub-catalog.js";
import { escapeHubHtml } from "./gadgets-hub-live-preview.js";
import { PANEL_STACK_TYPES, parseStackWidgetList, stackLayerWidget } from "../state/panel-stack.js";
import { panelMetrics } from "../state/panel-telemetry.js";
import { isPlaylistShortcut } from "../state/panel-widgets.js";

/** Paleta de cores rápidas OLED usadas nos seletores de cor de widgets. */
const WIDGET_COLOR_SWATCHES: readonly string[] = [
  "#e2bd83",
  "#2ee0b6",
  "#38bdf8",
  "#a78bfa",
  "#40d67e",
  "#f4a83e",
  "#f06c4e",
  "#f1ede6",
];

const FALLBACK_SELECT_CHOICES: Readonly<Record<string, readonly GadgetsCatalogOptionChoice[]>> = {
  mode: [
    { value: "hourly", label: "Horária" },
    { value: "daily", label: "Diária" },
  ],
  metric: [
    { value: "cpu", label: "Processador (CPU)" },
    { value: "gpu", label: "Placa de vídeo (GPU)" },
    { value: "ram", label: "Memória (RAM)" },
    { value: "net", label: "Rede (RX/TX)" },
    { value: "battery", label: "Bateria" },
  ],
  metrics: [
    { value: "cpu", label: "CPU" },
    { value: "gpu", label: "GPU" },
    { value: "ram", label: "RAM" },
    { value: "net", label: "Rede" },
  ],
  sort: [
    { value: "cpu", label: "Uso de CPU (%)" },
    { value: "ram", label: "Memória (MB)" },
  ],
  falloff: [
    { value: "fast", label: "Rápida" },
    { value: "normal", label: "Normal" },
    { value: "slow", label: "Suave" },
  ],
  scrollBar: [
    { value: "right", label: "Borda direita" },
    { value: "left", label: "Borda esquerda" },
    { value: "none", label: "Oculta" },
  ],
  haptics: [
    { value: "off", label: "Desligado" },
    { value: "light", label: "Leve" },
    { value: "normal", label: "Normal" },
    { value: "strong", label: "Forte" },
  ],
  provider: [
    { value: "claude", label: "Claude Code" },
    { value: "codex", label: "Codex CLI" },
    { value: "antigravity", label: "Antigravity" },
    { value: "chatgpt", label: "ChatGPT" },
  ],
  providers: [
    { value: "claude", label: "Claude Code" },
    { value: "codex", label: "Codex CLI" },
    { value: "antigravity", label: "Antigravity" },
    { value: "chatgpt", label: "ChatGPT" },
  ],
  limit: [
    { value: "0", label: "Janela principal (5h / sessão)" },
    { value: "1", label: "Cota semanal" },
  ],
  pattern: [
    { value: "box", label: "Quadrada (4-4-4-4)" },
    { value: "478", label: "Relaxante (4-7-8)" },
    { value: "coherent", label: "Coerente (5-5)" },
  ],
  lines: [
    { value: "1", label: "1 linha por item" },
    { value: "2", label: "2 linhas por item" },
    { value: "3", label: "3 linhas por item" },
  ],
  currency: [
    { value: "usd", label: "Dólar (USD)" },
    { value: "brl", label: "Real (BRL)" },
    { value: "eur", label: "Euro (EUR)" },
  ],
  fit: [
    { value: "cover", label: "Preencher (cortar sobras)" },
    { value: "contain", label: "Ajustar inteiro (sem corte)" },
  ],
  source: [
    { value: "both", label: "Microfone ou regra No Ar" },
    { value: "mic", label: "Apenas microfone em uso" },
    { value: "rules", label: "Apenas regras ativas" },
  ],
  layout: [
    { value: "horizontal", label: "Horizontal" },
    { value: "vertical", label: "Vertical" },
  ],
  role: [
    { value: "all", label: "Tudo (multimídia e chamadas)" },
    { value: "console", label: "Multimídia" },
    { value: "communications", label: "Comunicações / chamadas" },
  ],
  view: [
    { value: "grid", label: "Grade de cards" },
    { value: "list", label: "Lista compacta" },
  ],
};

/** Resolve as alternativas válidas de uma opção `"select"` ou `"multi"` com fallback por tipo de widget e chave.
 * @param widgetType Tipo canônico do widget no catálogo (entrada).
 * @param opt Definição da opção no catálogo oficial (entrada).
 * @returns Lista ordenada de pares `{ value, label }` pronta para renderização.
 */
function resolveOptionChoices(
  widgetType: string,
  opt: GadgetsCatalogOptionSpec,
): readonly GadgetsCatalogOptionChoice[] {
  if (opt.choices && opt.choices.length > 0) return opt.choices;
  if (opt.key === "style") {
    if (widgetType === "spectrum") {
      return [
        { value: "classic", label: "Clássico verde/âmbar" },
        { value: "mint", label: "Tokibi Menta" },
        { value: "gold", label: "Dourado Notch" },
        { value: "violet", label: "Violeta Neon" },
      ];
    }
    return [
      { value: "auto", label: "Automático" },
      { value: "stat", label: "Cartão numérico" },
      { value: "gauge", label: "Medidor circular" },
      { value: "text", label: "Texto simples" },
    ];
  }
  const byKey = FALLBACK_SELECT_CHOICES[opt.key];
  if (byKey) return byKey;
  const defStr = String(opt.default ?? "");
  return defStr ? [{ value: defStr, label: defStr }] : [];
}

/** Lê o valor booleano efetivo de uma opção do widget considerando o padrão do catálogo quando ausente.
 * @param widget Widget posicionado na grade `12×6` (entrada).
 * @param opt Definição da opção consultada (entrada).
 * @returns `true` quando ativo; caso contrário `false`.
 */
export function readWidgetBoolOption(
  widget: Pick<GadgetsWidgetPlacement, "options">,
  opt: GadgetsCatalogOptionSpec,
): boolean {
  const raw = widget.options?.[opt.key];
  if (typeof raw === "string") {
    const low = raw.trim().toLowerCase();
    if (low === "true" || low === "1") return true;
    if (low === "false" || low === "0") return false;
  }
  return Boolean(opt.default);
}

/** Lê o valor numérico efetivo de uma opção respeitando limites `min`/`max` do catálogo.
 * @param widget Widget posicionado na grade `12×6` (entrada).
 * @param opt Definição da opção consultada (entrada).
 * @returns Valor numérico finito dentro dos limites aplicáveis.
 */
export function readWidgetNumberOption(
  widget: Pick<GadgetsWidgetPlacement, "options">,
  opt: GadgetsCatalogOptionSpec,
): number {
  const raw = widget.options?.[opt.key];
  const parsed = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : Number(opt.default);
  let val = Number.isFinite(parsed) ? parsed : (Number(opt.default) || 0);
  if (typeof opt.min === "number") val = Math.max(opt.min, val);
  if (typeof opt.max === "number") val = Math.min(opt.max, val);
  return val;
}

/** Lê o texto efetivo de uma opção escalar (`text`, `textarea`, `select`, `color`) com fallback seguro.
 * @param widget Widget posicionado na grade `12×6` (entrada).
 * @param opt Definição da opção consultada (entrada).
 * @returns Texto atual da opção ou valor padrão convertido em string.
 */
export function readWidgetTextOption(
  widget: Pick<GadgetsWidgetPlacement, "options">,
  opt: GadgetsCatalogOptionSpec,
): string {
  const raw = widget.options?.[opt.key];
  if (typeof raw === "string") return raw;
  if (opt.default == null) return "";
  return typeof opt.default === "string" ? opt.default : JSON.stringify(opt.default);
}

/** Lê uma opção de lista (`multi`, `lines`, `shortcuts`, `pages`, etc.) aceitando JSON ou linhas/vírgulas.
 * @param widget Widget posicionado na grade `12×6` (entrada).
 * @param opt Definição da opção consultada (entrada).
 * @returns Vetor normalizado de itens em texto sem entradas vazias.
 */
export function readWidgetArrayOption(
  widget: Pick<GadgetsWidgetPlacement, "options">,
  opt: GadgetsCatalogOptionSpec,
): string[] {
  // As séries do Gráfico aceitam nomes antigos e cartões que só informam a métrica no título.
  if (opt.key === "metrics" && "type" in widget) return panelMetrics(widget as GadgetsWidgetPlacement);
  const raw = widget.options?.[opt.key];
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map((x) => String(x ?? "").trim()).filter(Boolean);
        }
      } catch {
        // Segue para quebra por linha caso JSON manual esteja incompleto durante edição.
      }
    }
    return trimmed
      .split(/\r?\n|,/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  if (Array.isArray(opt.default)) {
    return opt.default.map((x) => String(x ?? "").trim()).filter(Boolean);
  }
  return [];
}

/** Retorna se uma opção exige largura total (`grid-column: 1 / -1`) no formulário de configuração. */
function isWideOptionField(opt: GadgetsCatalogOptionSpec): boolean {
  return (
    opt.type === "lines" ||
    opt.type === "textarea" ||
    opt.type === "shortcuts" ||
    opt.type === "pages" ||
    opt.type === "stack-widgets" ||
    opt.type === "ha-items" ||
    opt.type === "steam-games" ||
    opt.type === "plex-playlists" ||
    opt.type === "multi"
  );
}

/** Gera sugestões contextuais ao vivo para campos `control-target` (apps, áudio, mídia, monitores).
 * @param key Chave da opção (`"application"`, `"device"` ou `"player"`, entrada).
 * @param widgetType Tipo do cartão, que define se entram saídas, entradas ou telas (entrada).
 * @param snapshot Snapshot ao vivo para listar sessões/dispositivos reais do PC (entrada).
 * @returns Pares `{ value, label }` de escolha rápida para o usuário.
 */
function collectControlTargetSuggestions(
  key: string,
  widgetType: string,
  snapshot: GadgetsHubSnapshot,
): GadgetsCatalogOptionChoice[] {
  const out: GadgetsCatalogOptionChoice[] = [];
  const seen = new Set<string>();
  const add = (value: string, label: string) => {
    const clean = value.trim();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    out.push({ value: clean, label });
  };

  if (key === "application") {
    for (const s of snapshot.system.audio.appSessions) add(s.appName, s.appName);
  } else if (key === "player") {
    for (const m of snapshot.liveSignals.mediaSessions || []) add(m.id, m.appName);
  } else if (widgetType === "microphone" || widgetType === "push-to-talk") {
    // O nome continua valendo quando o Windows muda a ordem dos dispositivos; o ID curto não.
    for (const item of snapshot.system.audio.inputs) add(item.name, item.name);
  } else if (["device-volume", "audio-balance", "audio-meter"].includes(widgetType)) {
    for (const item of snapshot.system.audio.outputs) add(item.name, item.name);
  } else {
    // O nome sobrevive à troca de ordem das telas. Modelos repetidos só se distinguem pelo ID.
    const names = snapshot.system.displays.map((item) => item.name);
    snapshot.system.displays.forEach((item, index) => {
      const repeated = names.indexOf(item.name) !== names.lastIndexOf(item.name);
      add(repeated ? item.monitorId : item.name, repeated ? `${item.name} (${index + 1})` : item.name);
    });
  }
  return out;
}

/** Renderiza o editor completo de configurações específicas do widget selecionado na aba `Páginas`.
 * @param widget Instância selecionada posicionada na grade `12×6` (entrada).
 * @param spec Definição correspondente no catálogo oficial (entrada opcional).
 * @param snapshot Snapshot atual do Hub para popular atalhos, páginas e dispositivos ao vivo (entrada).
 * @returns Marcação HTML da grade `.gh-wopt-grid` ou mensagem limpa quando não há opções.
 */
export function renderWidgetOptionsEditorHtml(
  widget: GadgetsWidgetPlacement,
  spec: GadgetsCatalogItem | undefined,
  snapshot: GadgetsHubSnapshot,
): string {
  const options = spec?.options ?? [];
  if (!options.length) {
    return `<p class="gh-sc-hint" style="margin:0;">Este widget usa diretamente a telemetria/preferências globais do Hub e não exige opções extras.</p>`;
  }

  return `
    <div class="gh-wopt-grid" data-gh-wopt-root="${escapeHubHtml(widget.id)}">
      ${options.map((opt) => {
        const keyAttr = escapeHubHtml(opt.key);
        const wideCls = isWideOptionField(opt) ? "is-wide" : "";
        const hintHtml = opt.hint ? `<small class="gh-wopt-hint">${escapeHubHtml(opt.hint)}</small>` : "";

        if (opt.type === "bool") {
          const checked = readWidgetBoolOption(widget, opt);
          return `
            <label class="gh-wopt-toggle ${wideCls}">
              <span class="gh-wopt-toggle-copy">
                <strong>${escapeHubHtml(opt.label)}</strong>
                ${hintHtml}
              </span>
              <input type="checkbox" data-gh-wopt-bool="${keyAttr}" ${checked ? "checked" : ""} />
            </label>
          `;
        }

        if (opt.type === "number") {
          const num = readWidgetNumberOption(widget, opt);
          const minAttr = typeof opt.min === "number" ? `min="${opt.min}"` : "";
          const maxAttr = typeof opt.max === "number" ? `max="${opt.max}"` : "";
          const stepAttr = typeof opt.step === "number" ? `step="${opt.step}"` : "";
          return `
            <label class="gh-wopt-field ${wideCls}">
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
              <input type="number" class="gh-input" data-gh-wopt-num="${keyAttr}" value="${num}" ${minAttr} ${maxAttr} ${stepAttr} />
              ${hintHtml}
            </label>
          `;
        }

        if (opt.type === "color") {
          const colVal = readWidgetTextOption(widget, opt) || "#e2bd83";
          const safeHex = /^#[0-9a-f]{6}$/i.test(colVal.trim()) ? colVal.trim() : "#e2bd83";
          return `
            <div class="gh-wopt-field ${wideCls}">
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
              <div class="gh-wopt-color-row">
                ${WIDGET_COLOR_SWATCHES.map((sw) => `
                  <button type="button" class="gh-wopt-swatch" data-gh-wopt-color-pick="${keyAttr}" data-gh-color-val="${sw}" aria-pressed="${safeHex.toLowerCase() === sw.toLowerCase()}" style="background:${sw};" title="${sw}"></button>
                `).join("")}
                <input type="color" class="gh-wopt-color-native" data-gh-wopt-color-input="${keyAttr}" value="${escapeHubHtml(safeHex)}" aria-label="${escapeHubHtml(opt.label)}" />
                <code class="gh-map-type-tag">${escapeHubHtml(safeHex)}</code>
              </div>
              ${hintHtml}
            </div>
          `;
        }

        if (opt.type === "select") {
          // Cartões antigos guardam a métrica no título. O editor mostra a mesma leitura do cartão.
          const cur = opt.key === "metric" ? panelMetrics(widget)[0] : readWidgetTextOption(widget, opt);
          const known = resolveOptionChoices(widget.type, opt);
          const choices = opt.key !== "metric" || known.some((ch) => ch.value === cur) ? known
            : [...known, { value: cur, label: cur === "net" ? "Rede (sem percentual)" : "Leitura indisponível" }];
          return `
            <label class="gh-wopt-field ${wideCls}">
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
              <select class="gh-input" data-gh-wopt-select="${keyAttr}">
                ${choices.map((ch) => `<option value="${escapeHubHtml(ch.value)}" ${cur === ch.value ? "selected" : ""}>${escapeHubHtml(ch.label)}</option>`).join("")}
              </select>
              ${hintHtml}
            </label>
          `;
        }

        if (opt.type === "multi") {
          const selected = new Set(readWidgetArrayOption(widget, opt));
          const choices = resolveOptionChoices(widget.type, opt);
          return `
            <div class="gh-wopt-field ${wideCls}">
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
              <div class="gh-cat-chips">
                ${choices.map((ch) => `
                  <button type="button" class="gh-cat-chip" data-gh-wopt-multi="${keyAttr}" data-gh-choice="${escapeHubHtml(ch.value)}" aria-pressed="${selected.has(ch.value)}">${escapeHubHtml(ch.label)}</button>
                `).join("")}
              </div>
              ${hintHtml}
            </div>
          `;
        }

        if (opt.type === "shortcut") {
          const curId = readWidgetTextOption(widget, opt);
          const shortcuts = snapshot.config.shortcuts;
          return `
            <label class="gh-wopt-field ${wideCls}">
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
              <select class="gh-input" data-gh-wopt-select="${keyAttr}">
                <option value="">(Primeiro atalho disponível)</option>
                ${shortcuts.map((sc) => `<option value="${escapeHubHtml(sc.id)}" ${curId === sc.id ? "selected" : ""}>${escapeHubHtml(sc.label)} (${escapeHubHtml(sc.id)})</option>`).join("")}
              </select>
              ${hintHtml}
            </label>
          `;
        }

        if (opt.type === "shortcuts" || opt.type === "pages") {
          const selected = new Set(readWidgetArrayOption(widget, opt));
          const items = opt.type === "pages"
            ? snapshot.config.pages.map((p) => ({ id: p.id, label: p.name }))
            : snapshot.config.shortcuts.filter((shortcut) => widget.type !== "playlists" || isPlaylistShortcut(shortcut))
              .map((shortcut) => ({ id: shortcut.id, label: shortcut.label }));
          return `
            <div class="gh-wopt-field ${wideCls}">
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
              <div class="gh-cat-chips">
                ${items.length
                  ? items.map((it) => `
                    <button type="button" class="gh-cat-chip" data-gh-wopt-multi="${keyAttr}" data-gh-choice="${escapeHubHtml(it.id)}" aria-pressed="${selected.has(it.id)}">${escapeHubHtml(it.label)}</button>
                  `).join("")
                  : `<span class="gh-sc-hint">${widget.type === "playlists" ? "Cadastre primeiro um atalho de URL em Painel → Atalhos." : "Nenhum item cadastrado ainda."}</span>`}
              </div>
              ${hintHtml}
            </div>
          `;
        }

        if (opt.type === "stack-widgets") {
          const layers = parseStackWidgetList(widget.options?.[opt.key], opt.default);
          const availableToAdd = GADGETS_WIDGET_CATALOG.filter(
            (c) => PANEL_STACK_TYPES.has(c.type) && !layers.some((l) => l.type === c.type),
          );
          return `
            <div class="gh-wopt-field ${wideCls}">
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)} (${layers.filter((l) => l.enabled && PANEL_STACK_TYPES.has(l.type)).length} ativos)</span>
              <div class="gh-wopt-stack-list">
                ${layers.map((layer, idx) => {
                  const meta = GADGETS_WIDGET_CATALOG.find((c) => c.type === layer.type);
                  return `
                    <div class="gh-wopt-stack-row">
                      <label class="gh-wopt-stack-chk">
                        <input type="checkbox" data-gh-wopt-stack-toggle="${keyAttr}" data-gh-stack-idx="${idx}" ${layer.enabled ? "checked" : ""} />
                        <strong>${escapeHubHtml(meta?.name || layer.type)}</strong>
                        <code class="gh-map-type-tag">${PANEL_STACK_TYPES.has(layer.type) ? escapeHubHtml(layer.type) : "Indisponível na pilha"}</code>
                      </label>
                      <div class="gh-controls-row">
                        <button type="button" class="gh-btn is-sm" data-gh-wopt-stack-move="${keyAttr}" data-gh-stack-idx="${idx}" data-gh-dir="-1" ${idx <= 0 ? "disabled" : ""} aria-label="Mover para cima">↑</button>
                        <button type="button" class="gh-btn is-sm" data-gh-wopt-stack-move="${keyAttr}" data-gh-stack-idx="${idx}" data-gh-dir="1" ${idx >= layers.length - 1 ? "disabled" : ""} aria-label="Mover para baixo">↓</button>
                        <button type="button" class="gh-btn is-sm is-red" data-gh-wopt-stack-del="${keyAttr}" data-gh-stack-idx="${idx}" aria-label="Remover camada">✕</button>
                      </div>
                    </div>
                    ${meta?.options.length && PANEL_STACK_TYPES.has(layer.type) ? `
                      <details data-gh-stack-layer-options="${escapeHubHtml(layer.type)}">
                        <summary>Opções de ${escapeHubHtml(meta.name)}</summary>
                        ${renderWidgetOptionsEditorHtml(stackLayerWidget(widget, layer.type), meta, snapshot)}
                        <small class="gh-sc-hint" data-gh-stack-layer-limit hidden>As opções desta camada excedem 2.048 caracteres.</small>
                      </details>` : ""}
                  `;
                }).join("")}
              </div>
              <div class="gh-controls-row" style="margin-top:4px;">
                <select class="gh-input gh-select-compact" id="gh-sel-stack-add-${keyAttr}" aria-label="Adicionar widget na pilha">
                  ${availableToAdd.map((c) => `<option value="${escapeHubHtml(c.type)}">${escapeHubHtml(c.name)} (${escapeHubHtml(c.type)})</option>`).join("")}
                </select>
                <button type="button" class="gh-btn is-sm is-mint" data-gh-wopt-stack-add="${keyAttr}" ${availableToAdd.length ? "" : "disabled"}>+ Incluir camada</button>
              </div>
              ${hintHtml}
            </div>
          `;
        }

        if (opt.type === "lines" || opt.type === "ha-items" || opt.type === "steam-games" || opt.type === "plex-playlists") {
          const linesTxt = readWidgetArrayOption(widget, opt).join("\n");
          return `
            <label class="gh-wopt-field ${wideCls}">
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
              <textarea class="gh-input gh-wopt-lines" rows="4" data-gh-wopt-lines="${keyAttr}" placeholder="Um item por linha">${escapeHubHtml(linesTxt)}</textarea>
              ${hintHtml}
            </label>
          `;
        }

        if (opt.type === "textarea") {
          const valTxt = readWidgetTextOption(widget, opt);
          return `
            <label class="gh-wopt-field ${wideCls}">
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
              <textarea class="gh-input gh-wopt-textarea" rows="4" data-gh-wopt-text="${keyAttr}">${escapeHubHtml(valTxt)}</textarea>
              ${hintHtml}
            </label>
          `;
        }

        if (opt.type === "control-target") {
          const curVal = readWidgetTextOption(widget, opt);
          const suggestions = collectControlTargetSuggestions(opt.key, widget.type, snapshot);
          return `
            <div class="gh-wopt-field ${wideCls}">
              <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
              <div class="gh-wopt-target-row">
                <input type="text" class="gh-input" data-gh-wopt-text="${keyAttr}" value="${escapeHubHtml(curVal)}" placeholder="Automático (ou digite/escolha ao lado)" />
                ${suggestions.length ? `
                  <select class="gh-input gh-select-compact" data-gh-wopt-target-pick="${keyAttr}" aria-label="Escolher alvo detectado">
                    <option value="">Detectados (${suggestions.length})...</option>
                    ${suggestions.map((s) => `<option value="${escapeHubHtml(s.value)}" ${curVal === s.value ? "selected" : ""}>${escapeHubHtml(s.label)}</option>`).join("")}
                  </select>
                ` : ""}
              </div>
              ${hintHtml}
            </div>
          `;
        }

        const textVal = readWidgetTextOption(widget, opt);
        return `
          <label class="gh-wopt-field ${wideCls}">
            <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
            <input type="text" class="gh-input" data-gh-wopt-text="${keyAttr}" value="${escapeHubHtml(textVal)}" />
            ${hintHtml}
          </label>
        `;
      }).join("")}
    </div>
  `;
}

/** Vincula eventos do editor de opções sobre o container DOM de `Widget selecionado`.
 * @param container Elemento raiz `.gh-selected-widget-bar` onde o editor está montado (entrada).
 * @param widget Widget mutável atualmente selecionado na página ativa (entrada/saída).
 * @param spec Definição correspondente do catálogo oficial (entrada opcional).
 * @param onChange Callback invocado após alteração; `needsFullRebuild=true` indica mudança estrutural na grade/chips.
 */
export function bindWidgetOptionsEditorEvents(
  container: HTMLElement,
  widget: GadgetsWidgetPlacement,
  spec: GadgetsCatalogItem | undefined,
  onChange: (needsFullRebuild: boolean) => void,
): void {
  if (!spec) return;
  const layerScope = container.closest("[data-gh-stack-layer-options]");
  /** Retorna apenas os controles do próprio editor. Cada camada salva no mapa do pai. */
  const fields = <ElementType extends Element>(selector: string): ElementType[] =>
    Array.from(container.querySelectorAll<ElementType>(selector))
      .filter((field) => field.closest("[data-gh-stack-layer-options]") === layerScope);
  const ensureOptions = (): Record<string, string> => {
    if (!widget.options) widget.options = {};
    return widget.options;
  };
  const findOpt = (key: string): GadgetsCatalogOptionSpec | undefined =>
    spec.options.find((o) => o.key === key);

  fields<HTMLInputElement>("[data-gh-wopt-bool]").forEach((inp) =>
    inp.addEventListener("change", () => {
      const key = inp.dataset.ghWoptBool || "";
      if (!key) return;
      ensureOptions()[key] = inp.checked ? "true" : "false";
      onChange(false);
    }),
  );

  fields<HTMLInputElement>("[data-gh-wopt-num]").forEach((inp) => {
    const commit = (rebuild: boolean) => {
      const key = inp.dataset.ghWoptNum || "";
      const opt = findOpt(key);
      if (!key || !opt) return;
      let val = Number(inp.value);
      if (!Number.isFinite(val)) val = Number(opt.default) || 0;
      if (typeof opt.min === "number") val = Math.max(opt.min, val);
      if (typeof opt.max === "number") val = Math.min(opt.max, val);
      ensureOptions()[key] = String(val);
      if (rebuild) inp.value = String(val);
      onChange(false);
    };
    inp.addEventListener("input", () => commit(false));
    inp.addEventListener("change", () => commit(true));
  });

  fields<HTMLInputElement | HTMLTextAreaElement>("[data-gh-wopt-text]").forEach((inp) =>
    inp.addEventListener("input", () => {
      const key = inp.dataset.ghWoptText || "";
      if (!key) return;
      ensureOptions()[key] = inp.value;
      onChange(false);
    }),
  );

  fields<HTMLTextAreaElement>("[data-gh-wopt-lines]").forEach((ta) =>
    ta.addEventListener("input", () => {
      const key = ta.dataset.ghWoptLines || "";
      if (!key) return;
      const list = ta.value
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      ensureOptions()[key] = JSON.stringify(list);
      onChange(false);
    }),
  );

  fields<HTMLSelectElement>("[data-gh-wopt-select]").forEach((sel) =>
    sel.addEventListener("change", () => {
      const key = sel.dataset.ghWoptSelect || "";
      if (!key) return;
      ensureOptions()[key] = sel.value;
      onChange(false);
    }),
  );

  fields<HTMLSelectElement>("[data-gh-wopt-target-pick]").forEach((sel) =>
    sel.addEventListener("change", () => {
      const key = sel.dataset.ghWoptTargetPick || "";
      if (!key) return;
      ensureOptions()[key] = sel.value;
      onChange(true);
    }),
  );

  fields<HTMLButtonElement>("[data-gh-wopt-multi]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const key = btn.dataset.ghWoptMulti || "";
      const choice = btn.dataset.ghChoice || "";
      const opt = findOpt(key);
      if (!key || !choice || !opt) return;
      const cur = new Set(readWidgetArrayOption(widget, opt));
      if (cur.has(choice)) cur.delete(choice);
      else cur.add(choice);
      ensureOptions()[key] = JSON.stringify([...cur]);
      btn.setAttribute("aria-pressed", String(cur.has(choice)));
      onChange(false);
    }),
  );

  fields<HTMLButtonElement>("[data-gh-wopt-color-pick]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const key = btn.dataset.ghWoptColorPick || "";
      const val = btn.dataset.ghColorVal || "";
      if (!key || !val) return;
      ensureOptions()[key] = val;
      onChange(true);
    }),
  );

  fields<HTMLInputElement>("[data-gh-wopt-color-input]").forEach((inp) =>
    inp.addEventListener("input", () => {
      const key = inp.dataset.ghWoptColorInput || "";
      if (!key) return;
      ensureOptions()[key] = inp.value;
      onChange(false);
    }),
  );

  fields<HTMLInputElement>("[data-gh-wopt-stack-toggle]").forEach((chk) =>
    chk.addEventListener("change", () => {
      const key = chk.dataset.ghWoptStackToggle || "";
      const idx = Number(chk.dataset.ghStackIdx);
      const opt = findOpt(key);
      if (!key || !opt || !Number.isInteger(idx)) return;
      const list = parseStackWidgetList(widget.options?.[key], opt.default);
      if (!list[idx]) return;
      list[idx].enabled = chk.checked;
      ensureOptions()[key] = JSON.stringify(list);
      onChange(true);
    }),
  );

  fields<HTMLButtonElement>("[data-gh-wopt-stack-move]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const key = btn.dataset.ghWoptStackMove || "";
      const idx = Number(btn.dataset.ghStackIdx);
      const dir = Number(btn.dataset.ghDir);
      const opt = findOpt(key);
      if (!key || !opt || !Number.isInteger(idx)) return;
      const list = parseStackWidgetList(widget.options?.[key], opt.default);
      const nextIdx = idx + dir;
      if (nextIdx < 0 || nextIdx >= list.length) return;
      const [moved] = list.splice(idx, 1);
      list.splice(nextIdx, 0, moved);
      ensureOptions()[key] = JSON.stringify(list);
      onChange(true);
    }),
  );

  fields<HTMLButtonElement>("[data-gh-wopt-stack-del]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const key = btn.dataset.ghWoptStackDel || "";
      const idx = Number(btn.dataset.ghStackIdx);
      const opt = findOpt(key);
      if (!key || !opt || !Number.isInteger(idx)) return;
      const list = parseStackWidgetList(widget.options?.[key], opt.default);
      const [removed] = list.splice(idx, 1);
      if (removed) delete ensureOptions()[`layer-${removed.type}`];
      ensureOptions()[key] = JSON.stringify(list);
      onChange(true);
    }),
  );

  fields<HTMLButtonElement>("[data-gh-wopt-stack-add]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const key = btn.dataset.ghWoptStackAdd || "";
      const opt = findOpt(key);
      const sel = container.querySelector<HTMLSelectElement>(`#gh-sel-stack-add-${CSS.escape(key)}`);
      const addType = sel?.value || "";
      if (!key || !opt || !addType) return;
      const list = parseStackWidgetList(widget.options?.[key], opt.default);
      if (!list.some((x) => x.type === addType)) list.push({ type: addType, enabled: true });
      ensureOptions()[key] = JSON.stringify(list);
      onChange(true);
    }),
  );

  // Cada camada reaproveita o editor do tipo correspondente e grava suas opções sem sobrescrever o pai.
  if (spec.type === "stack") {
    container.querySelectorAll<HTMLDetailsElement>("[data-gh-stack-layer-options]").forEach((details) => {
      const type = details.dataset.ghStackLayerOptions ?? "";
      const meta = GADGETS_WIDGET_CATALOG.find((item) => item.type === type);
      const layer = stackLayerWidget(widget, type);
      bindWidgetOptionsEditorEvents(details, layer, meta, () => {
        const json = JSON.stringify(layer.options ?? {});
        const tooLong = [...json].length > 2048;
        const hint = details.querySelector<HTMLElement>("[data-gh-stack-layer-limit]");
        if (hint) hint.hidden = !tooLong;
        if (!tooLong) {
          ensureOptions()[`layer-${type}`] = json;
          onChange(false);
        }
      });
    });
  }
}

/** Estado visual transitório de instalação ou sondagem de dependências exibido na interface. */
export interface WidgetDependenciesUiState {
  /** ID da dependência atualmente sendo instalada via `winget`, quando houver operação em andamento. */
  installingId?: string;
  /** `true` enquanto o backend reavalia dependências locais em segundo plano. */
  probing?: boolean;
  /** Feedback pontual ligado a uma dependência específica (ex.: copiado, instalado ou erro). */
  feedback?: { id: string; text: string; isError: boolean } | null;
}

/** Callbacks acionados pelos botões de instalação, link oficial, cópia e reverificação de dependências. */
export interface WidgetDependenciesCallbacks {
  onInstall: (dependencyId: string) => void;
  onOpenUrl: (dependencyId: string) => void;
  onCopyCmd: (commandText: string, dependencyId: string) => void;
  onReprobe?: () => void;
}

/** Formata um código de erro fechado vindo da camada Rust de instalação em mensagem amigável PT-BR.
 * @param code Código fechado retornado por `install_gadgets_widget_dependency` (entrada).
 * @returns Descrição clara orientando o próximo passo do usuário.
 */
export function formatDependencyErrorMessage(code: string | null | undefined): string {
  switch (code) {
    case "winget_not_found":
      return "Windows Package Manager (winget) não encontrado. Use o botão Site oficial para baixar manualmente.";
    case "winget_command_failed":
    case "dependency_not_detected_after_install":
      return "O instalador winget não concluiu automaticamente. Tente o Site oficial ou copie o comando abaixo.";
    case "winget_spawn_failed":
      return "Não foi possível iniciar winget.exe sem terminal. Baixe pelo Site oficial ou rode no PowerShell.";
    case "unknown_widget_dependency":
      return "Pacote fora da permit-list segura de dependências do Tokibi.";
    default:
      return code ? `Falha na instalação (${code}). Tente pelo Site oficial.` : "Falha inesperada na instalação.";
  }
}

/** Renderiza o painel de requisitos, comandos `winget`, links oficiais e instalação 1-clique do widget.
 * @param widgetType Identificador oficial do widget no catálogo (entrada).
 * @param snapshot Snapshot atual contendo `widgetDependencies` detectadas pelo backend Rust (entrada).
 * @param depUi Estado transitório de instalação/sondagem e mensagem pontual (entrada opcional).
 * @returns Bloco HTML pronto ou string vazia quando o widget funciona nativamente sem pacote externo.
 */
export function renderWidgetDependenciesHtml(
  widgetType: string,
  snapshot: GadgetsHubSnapshot,
  depUi?: WidgetDependenciesUiState,
): string {
  const deps = resolveWidgetDependenciesForType(widgetType, snapshot.widgetDependencies || []);
  if (deps.length === 0) return "";

  const missingReq = deps.filter((d) => d.required && !d.installed).length;
  const headerTone = missingReq > 0 ? "is-missing" : "is-ready";

  return `
    <div class="gh-dep-panel ${headerTone}" data-gh-dep-host="${escapeHubHtml(widgetType)}">
      <div class="gh-dep-head">
        <div class="gh-dep-head-title">
          <strong>Requisitos & Instalação (${deps.length})</strong>
          ${missingReq > 0
            ? `<span class="gh-dep-summary-pill is-warn">${missingReq} ${missingReq === 1 ? "pacote faltando" : "pacotes faltando"}</span>`
            : `<span class="gh-dep-summary-pill is-ok">Ambiente pronto</span>`}
        </div>
        <button type="button" class="gh-btn is-sm" data-gh-dep-reprobe ${depUi?.probing ? "disabled" : ""}>
          ${depUi?.probing ? "Verificando..." : "Reverificar"}
        </button>
      </div>
      <div class="gh-dep-list">
        ${deps.map((dep) => {
          const isInstalling = depUi?.installingId === dep.id;
          const anyInstalling = Boolean(depUi?.installingId);
          const wingetCmd = `winget install --id ${dep.wingetId}`;
          const needsGhAuth = dep.id === "github_cli"
            && dep.installed
            && snapshot.liveSignals?.githubSummary?.status === "needs_auth";
          const statusLabel = isInstalling
            ? "Instalando..."
            : dep.installed
              ? (needsGhAuth ? "Instalado · falta autenticar" : "Instalado")
              : "Não instalado";
          const statusCls = isInstalling
            ? "is-wait"
            : dep.installed
              ? (needsGhAuth ? "is-warn" : "is-ok")
              : (dep.required ? "is-missing" : "is-opt");
          const itemFeedback = depUi?.feedback && depUi.feedback.id === dep.id
            ? depUi.feedback
            : (!dep.installed && dep.lastErrorCode
              ? { id: dep.id, text: formatDependencyErrorMessage(dep.lastErrorCode), isError: true }
              : null);

          return `
            <div class="gh-dep-item ${statusCls}">
              <div class="gh-dep-item-top">
                <div class="gh-dep-item-name">
                  <strong>${escapeHubHtml(dep.name)}</strong>
                  <span class="gh-dep-role-pill">${dep.required ? "Obrigatório" : "Opcional"}</span>
                </div>
                <span class="gh-dep-status-pill ${statusCls}">${escapeHubHtml(statusLabel)}</span>
              </div>
              ${dep.reason ? `<p class="gh-dep-reason">${escapeHubHtml(dep.reason)}</p>` : ""}
              ${!dep.installed ? `
                <div class="gh-dep-cmd-row" title="Comando oficial Windows Package Manager">
                  <code class="gh-dep-cmd">${escapeHubHtml(wingetCmd)}</code>
                  <button type="button" class="gh-btn is-sm gh-dep-copy-btn" data-gh-dep-copy="${escapeHubHtml(wingetCmd)}" data-gh-dep-id="${escapeHubHtml(dep.id)}">Copiar</button>
                </div>
                <div class="gh-dep-actions">
                  <button type="button" class="gh-btn is-sm is-mint gh-dep-install-btn" data-gh-dep-install="${escapeHubHtml(dep.id)}" ${anyInstalling ? "disabled" : ""}>
                    ${isInstalling ? "Instalando via winget..." : "Instalar pelo Tokibi"}
                  </button>
                  <button type="button" class="gh-btn is-sm gh-dep-link-btn" data-gh-dep-open="${escapeHubHtml(dep.id)}" title="${escapeHubHtml(dep.downloadUrl)}">
                    Site oficial ↗
                  </button>
                </div>
              ` : `
                <div class="gh-dep-actions is-installed-bar">
                  <button type="button" class="gh-btn is-sm gh-dep-link-btn" data-gh-dep-open="${escapeHubHtml(dep.id)}" title="${escapeHubHtml(dep.downloadUrl)}">
                    Site oficial ↗
                  </button>
                  ${needsGhAuth ? `<code class="gh-dep-cmd is-inline">gh auth login</code>` : ""}
                </div>
              `}
              ${dep.postInstallNote ? `<p class="gh-dep-note">${escapeHubHtml(dep.postInstallNote)}</p>` : ""}
              ${itemFeedback ? `<p class="gh-dep-feedback ${itemFeedback.isError ? "is-err" : "is-ok"}">${escapeHubHtml(itemFeedback.text)}</p>` : ""}
            </div>
          `;
        }).join("")}
      </div>
    </div>
  `;
}

/** Vincula eventos de instalação, cópia, link oficial e reverificação sobre um container de dependências.
 * @param container Elemento DOM pai onde `renderWidgetDependenciesHtml` foi inserido (entrada).
 * @param callbacks Handlers executados para instalar via Rust, abrir link oficial ou copiar comando (entrada).
 */
export function bindWidgetDependenciesEvents(
  container: HTMLElement,
  callbacks: WidgetDependenciesCallbacks,
): void {
  container.querySelectorAll<HTMLButtonElement>("[data-gh-dep-install]").forEach((btn) =>
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const depId = btn.dataset.ghDepInstall || "";
      if (depId) callbacks.onInstall(depId);
    }),
  );

  container.querySelectorAll<HTMLButtonElement>("[data-gh-dep-open]").forEach((btn) =>
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const depId = btn.dataset.ghDepOpen || "";
      if (depId) callbacks.onOpenUrl(depId);
    }),
  );

  container.querySelectorAll<HTMLButtonElement>("[data-gh-dep-copy]").forEach((btn) =>
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const cmd = btn.dataset.ghDepCopy || "";
      const depId = btn.dataset.ghDepId || "";
      if (cmd) callbacks.onCopyCmd(cmd, depId);
    }),
  );

  container.querySelectorAll<HTMLButtonElement>("[data-gh-dep-reprobe]").forEach((btn) =>
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      callbacks.onReprobe?.();
    }),
  );
}
