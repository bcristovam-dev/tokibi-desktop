/**
 * Painel lateral do editor do Painel: abas "Adicionar", "Bloco" e "Página".
 * Aqui ficam só o desenho em HTML e o cálculo dos tamanhos prontos; os eventos ficam no módulo.
 */
import { renderPanelManual } from "./widget-manual-view.js";
import { GADGETS_ADDABLE_WIDGETS, GADGETS_WIDGET_CATALOG } from "../state/gadgets-hub-catalog.js";
import type { GadgetsWidgetPlacement } from "../state/gadgets-hub.js";
import { escapeHubHtml, getWidgetSvgIcon } from "./gadgets-hub-live-preview.js";

/** Aba aberta no painel lateral. */
export type SideTab = "add" | "block" | "page";

/** Tamanho pronto de um bloco, em células da grade 12×6. */
export interface BlockSizePreset {
  id: "small" | "medium" | "large";
  label: string;
  w: number;
  h: number;
}

/** Categorias sempre visíveis; as demais aparecem em "Mais…". */
const MAIN_CATEGORIES = ["Todas", "Tempo", "Computador", "Pessoal"];
const MORE_CATEGORIES = ["Clima & Céu", "Web & Dados", "IA & Código", "Layout", "Control Deck"];

/** Calcula Pequeno, Médio e Grande a partir do tamanho recomendado e do mínimo do catálogo. */
export function blockSizePresets(type: string): BlockSizePreset[] {
  const def = GADGETS_WIDGET_CATALOG.find((item) => item.type === type);
  const w = Math.max(1, Math.min(12, def?.w || 3));
  const h = Math.max(1, Math.min(6, def?.h || 2));
  const minW = Math.max(1, Math.min(w, def?.minW || 1));
  const minH = Math.max(1, Math.min(h, def?.minH || 1));
  return [
    { id: "small", label: "Pequeno", w: Math.max(minW, Math.round(w * 0.66)), h: Math.max(minH, Math.round(h * 0.66)) },
    { id: "medium", label: "Médio", w, h },
    { id: "large", label: "Grande", w: Math.min(12, Math.round(w * 1.5)), h: Math.min(6, Math.round(h * 1.5)) },
  ];
}

/** Nome que identifica o bloco: acrescenta o subtítulo quando há outro com o mesmo nome. */
export function widgetLabel(widget: GadgetsWidgetPlacement, all: readonly GadgetsWidgetPlacement[]): string {
  const repeated = all.some((other) => other.id !== widget.id && other.title === widget.title);
  return repeated && widget.sub ? `${widget.title} · ${widget.sub}` : widget.title;
}

/** Seletor das três abas. */
export function renderSideTabsHtml(active: SideTab): string {
  const tabs: ReadonlyArray<readonly [SideTab, string]> = [["add", "Adicionar"], ["block", "Bloco"], ["page", "Página"]];
  return `<div class="gh-side-tabs" role="group" aria-label="O que editar">${tabs.map(([id, label]) =>
    `<button type="button" class="gh-seg-btn" data-gh-side="${id}" aria-pressed="${active === id}">${label}</button>`).join("")}</div>`;
}

/** Aba "Adicionar": busca, categorias e lista de blocos (clique no "+" ou arraste para a tela). */
export function renderAddTabHtml(query: string, category: string, showMore: boolean, only?: readonly string[]): string {
  const text = query.trim().toLowerCase();
  const source = only ? GADGETS_ADDABLE_WIDGETS.filter((item) => only.includes(item.type)) : GADGETS_ADDABLE_WIDGETS;
  const list = source.filter((item) => {
    // Na placa a lista é curta: as categorias não entram no filtro.
    const catOk = only !== undefined || category === "Todas" || item.cat === category;
    return catOk && (!text || `${item.cat} ${item.name} ${item.desc} ${item.type}`.toLowerCase().includes(text));
  });
  const expanded = showMore || MORE_CATEGORIES.includes(category);
  const chips = (expanded ? [...MAIN_CATEGORIES, ...MORE_CATEGORIES] : MAIN_CATEGORIES)
    .map((c) => `<button type="button" class="gh-cat-chip" data-gh-wcat="${escapeHubHtml(c)}" aria-pressed="${category === c}">${escapeHubHtml(c)}</button>`)
    .join("");
  return `
    <input type="text" class="gh-input" id="gh-inp-w-search" value="${escapeHubHtml(query)}" aria-label="Buscar bloco" placeholder="Buscar entre ${source.length} blocos…" />
    ${only
      ? '<p class="gh-sc-hint">Widgets que a placa mostra com dado ao vivo.</p>'
      : `<div class="gh-cat-chips">${chips}<button type="button" class="gh-cat-chip" id="gh-btn-more-cats" aria-expanded="${expanded}">${expanded ? "Menos" : "Mais…"}</button></div>`}
    <div class="gh-catalog-list">
      ${list.map((item) => `
        <div class="gh-add-row ${only ? "" : "gh-catalog-draggable"}" ${only ? "" : `data-gh-catalog-type="${escapeHubHtml(item.type)}"`} title="${escapeHubHtml(item.desc)}">
          <span class="gh-add-ico" aria-hidden="true">${getWidgetSvgIcon(item.type)}</span>
          <span class="gh-add-text"><strong>${escapeHubHtml(item.name)}</strong><small>${escapeHubHtml(item.desc)}</small></span>
          <button type="button" class="gh-add-plus" ${only ? "data-gh-badd" : "data-gh-addw"}="${escapeHubHtml(item.type)}" aria-label="Adicionar ${escapeHubHtml(item.name)}">+</button>
        </div>
      `).join("") || '<span class="gh-sc-hint">Nenhum bloco com esse nome.</span>'}
    </div>
  `;
}

/** Dados da aba "Bloco". `extraHtml` e `optionsHtml` já chegam prontos do módulo. */
export interface BlockTabModel {
  widgets: readonly GadgetsWidgetPlacement[];
  selected: GadgetsWidgetPlacement | null;
  extraHtml: string;
  optionsHtml: string;
  canResetOptions: boolean;
  advancedOpen: boolean;
}

/** Aba "Bloco": tamanho, opções e ações do bloco escolhido. */
export function renderBlockTabHtml(m: BlockTabModel): string {
  const sel = m.selected;
  if (!sel) {
    return '<p class="gh-sc-hint">Esta página ainda não tem blocos. Abra a aba <b>Adicionar</b> e clique no “+”.</p>';
  }
  const def = GADGETS_WIDGET_CATALOG.find((item) => item.type === sel.type);
  const presets = blockSizePresets(sel.type);
  const current = presets.find((p) => p.w === sel.w && p.h === sel.h && p.id === "medium")
    ?? presets.find((p) => p.w === sel.w && p.h === sel.h);
  const picker = m.widgets.length > 1
    ? `<label class="gh-blk-pick"><span class="gh-pgh-help">Qual bloco</span><select class="gh-input" id="gh-sel-block">${m.widgets.map((w) =>
        `<option value="${escapeHubHtml(w.id)}" ${w.id === sel.id ? "selected" : ""}>${escapeHubHtml(widgetLabel(w, m.widgets))}</option>`).join("")}</select></label>`
    : "";
  return `
    ${picker}
    <div class="gh-blk-title"><span class="gh-add-ico" aria-hidden="true">${getWidgetSvgIcon(sel.type)}</span><strong>${escapeHubHtml(widgetLabel(sel, m.widgets))}</strong></div>
    <p class="gh-sc-hint">${escapeHubHtml(def ? def.desc : sel.sub)}</p>
    ${renderPanelManual(sel.type)}
    <span class="gh-pgh-title">Tamanho</span>
    <div class="gh-blk-sizes" role="group" aria-label="Tamanho do bloco">${presets.map((p) =>
      `<button type="button" class="gh-btn is-sm ${current?.id === p.id ? "is-mint" : ""}" data-gh-size="${p.id}" aria-pressed="${current?.id === p.id}">${p.label}</button>`).join("")}</div>
    <span class="gh-pgh-help">Para mudar de lugar, arraste o bloco na tela.</span>
    <details class="gh-blk-adv" id="gh-blk-adv" ${m.advancedOpen ? "open" : ""}>
      <summary>Ajuste fino (colunas e linhas)</summary>
      <div class="gh-selected-widget-fields">
        <label class="gh-sc-hint">Coluna<input type="number" class="gh-input" id="gh-inp-w-col" min="0" max="11" value="${sel.col}" /></label>
        <label class="gh-sc-hint">Linha<input type="number" class="gh-input" id="gh-inp-w-row" min="0" max="5" value="${sel.row}" /></label>
        <label class="gh-sc-hint">Largura<input type="number" class="gh-input" id="gh-inp-w-w" min="1" max="12" value="${sel.w}" /></label>
        <label class="gh-sc-hint">Altura<input type="number" class="gh-input" id="gh-inp-w-h" min="1" max="6" value="${sel.h}" /></label>
      </div>
    </details>
    ${m.extraHtml}
    <div class="gh-wopt-panel">
      <div class="gh-wopt-head">
        <strong>Opções do bloco</strong>
        ${m.canResetOptions ? '<button type="button" class="gh-btn is-sm" id="gh-btn-reset-wopts">Restaurar padrões</button>' : ""}
      </div>
      ${m.optionsHtml}
    </div>
    <div class="gh-blk-actions">
      <button type="button" class="gh-btn is-sm" id="gh-btn-dup-widget">Fazer uma cópia</button>
      <button type="button" class="gh-btn is-sm is-red" id="gh-btn-rem-widget">Remover</button>
    </div>
  `;
}
