/**
 * Textos e controles da página no editor do Painel: o título sobre a tela do celular e a aba "Página",
 * escritos para quem não conhece os termos técnicos (grade, companion, retorno por inatividade).
 */
import type { GadgetsPageConfig } from "../state/gadgets-hub.js";
import { escapeHubHtml } from "./gadgets-hub-live-preview.js";

/** Ação destrutiva aguardando o segundo clique. */
export type PageConfirmAction = "delete" | "clear" | null;

/** Dados necessários para desenhar o título da tela e a aba da página. */
export interface PageEditorHeaderModel {
  page: GadgetsPageConfig;
  pageIndex: number;
  pageCount: number;
  isHome: boolean;
  mode: "layout" | "preview";
  /** Tela sendo editada: celular ou placa ESP32. */
  device: "android" | "esp32";
  iconPickerOpen: boolean;
  confirm: PageConfirmAction;
  /** Retorno automático geral em segundos (`0` = não volta). */
  idleReturnSec: number;
  /** Arredondamento dos cartões, válido para todas as páginas. */
  cornerRadius: number;
}

/** Ícones oferecidos no seletor, com o nome lido por leitores de tela. */
export const PAGE_ICON_CHOICES: ReadonlyArray<readonly [string, string]> = [
  ["🏠", "Casa"], ["⭐", "Estrela"], ["📄", "Folha"], ["🕒", "Relógio"], ["📅", "Calendário"], ["🌤️", "Clima"],
  ["🎵", "Música"], ["🎬", "Vídeo"], ["🎮", "Jogos"], ["🎧", "Fones"], ["🎙️", "Microfone"], ["💻", "Computador"],
  ["📊", "Gráficos"], ["🌐", "Internet"], ["🤖", "Robô"], ["✳️", "IA"], ["⌨️", "Teclado"], ["🎛️", "Controles"],
  ["⚙️", "Ajustes"], ["💼", "Trabalho"], ["📚", "Estudos"], ["🎯", "Foco"], ["🔔", "Avisos"], ["🐾", "Mascote"],
];

/** Emoji (com variações e junções) no começo de um texto. */
const LEADING_EMOJI = /^\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier}|\u200D\p{Extended_Pictographic})*\s*/u;

/** Ícone vazio ou o marcador padrão de "sem ícone". */
function hasPageIcon(icon: string | undefined): icon is string {
  return !!icon && icon.trim() !== "" && icon !== "◻";
}

/** Separa o emoji digitado no começo do nome: "🎮 Steam" vira ícone "🎮" e nome "Steam". */
export function splitPageName(name: string, icon?: string): { icon: string; name: string } {
  // ©, ®, ™ e setas também são "pictográficos" para o Unicode, mas aparecem em nomes comuns.
  const match = /^[\u00A9\u00AE\u2122\u203C\u2049\u2139\u2194-\u21AA]/u.test(name.trim()) ? null : LEADING_EMOJI.exec(name.trim());
  const rest = match ? name.trim().slice(match[0].length).trim() : "";
  if (match && rest) return { icon: match[0].trim(), name: rest };
  return { icon: hasPageIcon(icon) ? icon : "", name: name.trim() };
}

/** Ícone e nome da página como aparecem nas abas, no título e na tela da placa. */
export function pageLabelHtml(icon: string | undefined, name: string): string {
  const parts = splitPageName(name, icon);
  return `${parts.icon ? `<span class="gh-pg-ico" aria-hidden="true">${escapeHubHtml(parts.icon)}</span>` : ""}<span class="gh-pg-lbl">${escapeHubHtml(parts.name)}</span>`;
}

/** Grade de emojis para escolher o ícone de uma página (celular e placa usam a mesma). */
export function renderPageIconPickerHtml(current: string | undefined): string {
  return `<div class="gh-pgh-icons" role="group" aria-label="Escolher ícone">${PAGE_ICON_CHOICES.map(([icon, label]) =>
    `<button type="button" data-gh-page-icon="${icon}" aria-pressed="${current === icon}" aria-label="${label}" title="${label}">${icon}</button>`).join("")}</div>`;
}

/** Remove o emoji do começo do nome, para não repetir o ícone na aba. */
export function stripLeadingEmoji(name: string): string {
  return name.replace(LEADING_EMOJI, "").trim() || name;
}

/** Lista de opções do retorno automático, em linguagem direta. */
function idleReturnOptions(current: string, idleReturnSec: number): string {
  const standard = idleReturnSec > 0 ? `Voltar em ${idleReturnSec} s (padrão)` : "Ficar aqui (padrão)";
  return [
    ["default", standard],
    ["30", "Voltar em 30 segundos"],
    ["180", "Voltar em 3 minutos"],
    ["never", "Ficar nesta página"],
  ].map(([value, label]) => `<option value="${value}" ${current === value ? "selected" : ""}>${label}</option>`).join("");
}

/** Título da página sobre a tela escolhida, com a troca entre editar e ver como fica. */
export function renderPageStageHeaderHtml(m: PageEditorHeaderModel): string {
  const { page } = m;
  return `
    <div class="gh-stage-head">
      <h3 class="gh-stage-name">${hasPageIcon(page.icon) ? `<span class="gh-stage-ico" aria-hidden="true">${escapeHubHtml(page.icon)}</span> ` : ""}<span id="gh-stage-name-lbl">${escapeHubHtml(page.name)}</span></h3>
      ${m.isHome ? '<span class="gh-stage-tag">★ página inicial</span>' : ""}
      ${page.shown === false ? '<span class="gh-stage-tag">escondida do celular</span>' : ""}
      <div class="gh-seg-group gh-pgh-device" role="group" aria-label="Qual tela editar">
        <button type="button" class="gh-seg-btn" id="gh-btn-dev-android" aria-pressed="${m.device === "android"}">Celular</button>
        <button type="button" class="gh-seg-btn" id="gh-btn-dev-esp32" aria-pressed="${m.device === "esp32"}">Placa ESP32</button>
      </div>
      <div class="gh-seg-group gh-pgh-mode">
        <button type="button" class="gh-seg-btn" id="gh-btn-mode-layout" aria-pressed="${m.mode === "layout"}">Editar blocos</button>
        <button type="button" class="gh-seg-btn" id="gh-btn-mode-preview" aria-pressed="${m.mode === "preview"}">Ver como fica</button>
      </div>
    </div>
  `;
}

/** Aba "Página": nome, ícone, comportamento no celular e organização, um assunto embaixo do outro. */
export function renderPageSettingsHtml(m: PageEditorHeaderModel): string {
  const { page } = m;
  const icons = m.iconPickerOpen ? renderPageIconPickerHtml(page.icon) : "";
  const companion = [
    ["anchored", "No meio, com legenda"],
    ["corner", "Pequeno, no canto"],
    ["hidden", "Não mostrar"],
  ].map(([value, label]) => `<option value="${value}" ${page.companionMode === value ? "selected" : ""}>${label}</option>`).join("");
  const only = m.pageCount <= 1;
  return `
    <div class="gh-pgh-top">
      <button type="button" class="gh-pgh-icon" id="gh-btn-page-icon" aria-expanded="${m.iconPickerOpen}" title="Trocar o ícone da página">
        <span aria-hidden="true">${escapeHubHtml(page.icon || "◻")}</span><small>Ícone ▾</small>
      </button>
      <label class="gh-pgh-name">
        <span class="gh-pgh-help">Nome da página</span>
        <input type="text" class="gh-input gh-pg-name-input" id="gh-inp-page-name" maxlength="48" value="${escapeHubHtml(page.name)}" />
      </label>
    </div>
    ${icons}
    <div class="gh-pgh-quick">
      <button type="button" class="gh-btn is-sm ${m.isHome ? "is-mint" : ""}" id="gh-btn-make-home" aria-pressed="${m.isHome}" title="A página inicial é a que abre primeiro">${m.isHome ? "★ Página inicial" : "☆ Usar como inicial"}</button>
      <button type="button" class="gh-btn is-sm gh-pgh-switch" id="gh-btn-toggle-shown" role="switch" aria-checked="${page.shown}"><i aria-hidden="true"></i>${page.shown ? "Aparece no celular" : "Escondida do celular"}</button>
      ${page.widgets.some((widget) => widget.type === "shortcuts")
        ? '<button type="button" class="gh-btn is-sm" id="gh-btn-open-shortcuts">Configurar atalhos</button>' : ""}
    </div>
    <label class="gh-pgh-card">
      <span class="gh-pgh-title">Sem ninguém tocar</span>
      <select class="gh-input" id="gh-sel-idle-ret" ${m.isHome ? "disabled" : ""}>${m.isHome ? "<option>É a página inicial</option>" : idleReturnOptions(page.idleReturn, m.idleReturnSec)}</select>
      <span class="gh-pgh-help">${m.isHome ? "As outras páginas voltam para esta." : "Depois de parado, o celular vai para a página inicial."}</span>
    </label>
    <label class="gh-pgh-card">
      <span class="gh-pgh-title">Mascote Tokibi</span>
      <select class="gh-input" id="gh-sel-page-companion">${companion}</select>
      <span class="gh-pgh-help">Onde o mascote aparece nesta página.</span>
    </label>
    <label class="gh-pgh-card">
      <span class="gh-pgh-title">Cantos dos blocos <b id="gh-radius-val">${m.cornerRadius} px</b></span>
      <span class="gh-pgh-range"><span>Retos</span><input type="range" min="0" max="24" value="${m.cornerRadius}" id="gh-rng-radius" aria-label="Arredondamento dos blocos" /><span>Redondos</span></span>
      <span class="gh-pgh-help">Vale para todas as páginas.</span>
    </label>
    <div class="gh-pgh-group" role="group" aria-label="Organizar páginas">
      <span class="gh-pgh-title">Organizar</span>
      <button type="button" class="gh-btn is-sm" id="gh-btn-page-up" ${m.pageIndex <= 0 ? "disabled" : ""}>◀ Mover para antes</button>
      <button type="button" class="gh-btn is-sm" id="gh-btn-page-down" ${m.pageIndex >= m.pageCount - 1 ? "disabled" : ""}>Mover para depois ▶</button>
      <button type="button" class="gh-btn is-sm" id="gh-btn-dup-page">⧉ Fazer uma cópia</button>
    </div>
    <div class="gh-pgh-group" role="group" aria-label="Blocos da página">
      <span class="gh-pgh-title">Blocos</span>
      <button type="button" class="gh-btn is-sm" id="gh-btn-replace-tpl">Usar um modelo pronto…</button>
      <button type="button" class="gh-btn is-sm ${m.confirm === "clear" ? "is-red" : ""}" id="gh-btn-clear-page" ${page.widgets.length === 0 ? "disabled" : ""}>${m.confirm === "clear" ? "Clique de novo para remover" : "Remover todos os blocos"}</button>
    </div>
    <div class="gh-pgh-foot">
      <span class="gh-pgh-help">As mudanças só chegam ao celular depois de salvar.</span>
      <button type="button" class="gh-btn is-sm is-red" id="gh-btn-del-page" ${only ? "disabled" : ""} title="${only ? "É preciso manter ao menos uma página" : ""}">${m.confirm === "delete" ? "Clique de novo para excluir" : "🗑 Excluir esta página"}</button>
    </div>
  `;
}
