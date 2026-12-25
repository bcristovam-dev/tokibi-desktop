/**
 * Editor das opções montadas em linhas: sites de notícias, rádios, perfis de foco, etapas do Pomodoro, minutos do timer,
 * frases, pads, controles, aplicativos e jogos. A pessoa preenche campos separados e o texto salvo é gerado aqui.
 * Também cuida dos calendários mostrados e dos apelidos dos dispositivos de som.
 */
import { loadInstalledApps } from "../desktop-widgets/widget-config.js";
import { findGadgetsFeeds, removeGadgetsCalendar, searchGadgetsRadio, type FoundSource } from "../services/gadgets-hub.js";
import type { GadgetsHubSnapshot, GadgetsWidgetPlacement } from "../state/gadgets-hub.js";
import type { GadgetsCatalogOptionSpec } from "../state/gadgets-hub-catalog.js";
import { endpointLabel } from "../state/panel-audio.js";
import { nameList, nameText } from "../state/panel-devices.js";
import { fixUrl, MAX_ROWS_TEXT, ROW_LISTS, rowsOf, rowsText, withDeviceLabel, type Row, type RowField } from "../state/panel-rows.js";
import { escapeHubHtml } from "./gadgets-hub-live-preview.js";

type Widget = Pick<GadgetsWidgetPlacement, "type" | "options">;

/** Escolhas prontas e o nome mostrado de cada uma. */
interface Picks {
  values: string[];
  /** Nome de um valor salvo que não é o próprio nome, como o número de um jogo. */
  names: Record<string, string>;
}

/** Textos da busca de cada lista. */
const FINDERS = {
  radio: { label: "Nome da rádio", placeholder: "Ex.: Antena 1", empty: "Nenhuma rádio com esse nome. Tente só uma parte dele.", top: "Mais ouvidas no Brasil" },
  feed: { label: "Site de notícias", placeholder: "Ex.: tecnoblog.net", empty: "Esse site não informa um feed. Tente outro site ou escreva o endereço do feed.", top: "" },
} as const;

/** Explica a falha da busca. @param code Código devolvido pelo PC. */
function findProblem(code: string): string {
  if (code.includes("source_site_invalid")) return "Escreva o endereço do site, como tecnoblog.net.";
  if (code.includes("source_site_failed")) return "O site não respondeu. Confira o endereço e a internet.";
  if (code.includes("source_radio_failed")) return "O catálogo de rádios não respondeu. Tente de novo em instantes.";
  if (code.includes("source_busy")) return "Uma busca ainda está em andamento.";
  return "A busca não funcionou. Tente de novo.";
}

/** Nome do país em português. @param code Duas letras. */
function countryName(code: string): string {
  try {
    return code ? new Intl.DisplayNames("pt-BR", { type: "region" }).of(code) ?? "" : "";
  } catch {
    return "";
  }
}

/** Campo de uma linha. @param field Definição. @param row Linha. @param picks Nomes das escolhas do PC. */
function fieldHtml(field: RowField, row: Row, picks: Picks): string {
  const value = row[field.key] ?? "";
  const head = `<span>${escapeHubHtml(field.label)}</span>`;
  const attrs = `class="gh-input" data-gh-row-field="${field.key}"`;
  if (field.kind === "fixed") {
    const known = picks.values.length === 0 || picks.values.some((item) => item.toLowerCase() === value.toLowerCase()) || Object.hasOwn(picks.names, value);
    return `<span class="gh-row-name">${escapeHubHtml(picks.names[value] ?? value)}${known ? "" : "<small>não encontrado agora</small>"}</span>`;
  }
  if (field.kind === "select") {
    return `<label class="gh-row-field">${head}<select ${attrs}>${(field.choices ?? []).map(([id, label]) =>
      `<option value="${id}" ${id === value ? "selected" : ""}>${escapeHubHtml(label)}</option>`).join("")}</select></label>`;
  }
  if (field.kind === "number") {
    const max = typeof field.max === "function" ? field.max(row) : field.max;
    return `<label class="gh-row-field is-number">${head}<input type="number" ${attrs} min="${field.min}" max="${max}" step="1" value="${escapeHubHtml(value)}" /></label>`;
  }
  return `<label class="gh-row-field ${field.wide || field.kind === "url" ? "is-wide" : ""}">${head}<input type="text" ${attrs} ${field.kind === "url" ? 'spellcheck="false" autocomplete="off"' : ""}
    maxlength="${field.kind === "url" ? 500 : 160}" placeholder="${escapeHubHtml(field.placeholder ?? "")}" value="${escapeHubHtml(value)}" /></label>`;
}

/** Nome de uma linha para os botões. @param row Linha. @param noun Nome genérico. @param index Posição. @param picks Escolhas do PC. */
function rowName(row: Row, noun: string, index: number, picks: Picks): string {
  const name = row.name ?? row.text ?? "";
  return (picks.names[name] ?? name).trim() || `${noun} ${index + 1}`;
}

/** Linhas da lista. */
function rowsHtml(widget: Widget, rows: readonly Row[], picks: Picks): string {
  const list = ROW_LISTS[widget.type];
  // Sem os itens próprios, o cartão volta aos prontos: a última linha não sai.
  const last = Boolean(list.ready) && rows.length < 2;
  return rows.map((row, index) => {
    const shown = escapeHubHtml(rowName(row, list.noun, index, picks));
    const swap = (to: number): boolean => {
      if (to < 0 || to >= rows.length) return false;
      const next = [...rows];
      [next[index], next[to]] = [next[to], next[index]];
      return list.allowed?.(next) ?? true;
    };
    const problem = list.problem?.(row, widget.options) ?? "";
    return `<div class="gh-deck-row" data-gh-row="${index}" role="group" aria-label="${shown}">
      <div class="gh-row-fields">${list.fields(widget.options).filter((field) => field.when?.(row) ?? true).map((field) => fieldHtml(field, row, picks)).join("")}
        <span class="gh-row-tools">
          <button type="button" class="gh-btn is-sm" data-gh-row-move="-1" aria-label="Subir ${shown}" ${swap(index - 1) ? "" : "disabled"}>↑</button>
          <button type="button" class="gh-btn is-sm" data-gh-row-move="1" aria-label="Descer ${shown}" ${swap(index + 1) ? "" : "disabled"}>↓</button>
          <button type="button" class="gh-btn is-sm is-red" data-gh-row-drop aria-label="Tirar ${shown}" ${last ? "disabled" : ""}>✕</button>
        </span></div>
      <small class="gh-row-problem" data-gh-row-problem ${problem ? "" : "hidden"}>${escapeHubHtml(problem)}</small></div>`;
  }).join("");
}

/** Botões embaixo da lista. */
function actionsHtml(widget: Widget, rows: readonly Row[], picks: Picks): string {
  const list = ROW_LISTS[widget.type];
  const full = rows.length >= list.max;
  const packs = list.packs?.(widget.options) ?? [];
  const used = new Set(rows.map((row) => (row.name ?? "").toLowerCase()));
  const free = picks.values.filter((value) => !used.has(value.toLowerCase()));
  const pick = list.picks && (free.length || !rows.length || !picks.values.length) ? `<select class="gh-input gh-select-compact" data-gh-row-pick aria-label="Acrescentar ${list.noun}" ${full || !free.length ? "disabled" : ""}>
    <option value="">${free.length ? `+ Acrescentar ${list.noun}…` : list.picks === "apps" ? "Lendo os programas deste PC…" : "A Steam ainda não informou os jogos"}</option>
    ${free.map((value) => `<option value="${escapeHubHtml(value)}">${escapeHubHtml(picks.names[value] ?? value)}</option>`).join("")}</select>` : "";
  return `${list.add ? `<button type="button" class="gh-btn is-sm ${list.find ? "" : "is-mint"}" data-gh-row-add ${full ? "disabled" : ""}>${list.add}</button>` : ""}
    ${packs.length ? `<select class="gh-input gh-select-compact" data-gh-row-pack aria-label="Acrescentar um pronto" ${full ? "disabled" : ""}>
      <option value="">+ Usar um pronto…</option>${packs.map(([label], index) => `<option value="${index}">${escapeHubHtml(label)}</option>`).join("")}</select>` : ""}
    ${pick}
    ${full ? `<small class="gh-wopt-hint">A lista está cheia. Tire um item para pôr outro.</small>` : ""}`;
}

/** Campo da busca. @param kind O que se procura. */
function finderHtml(kind: "radio" | "feed"): string {
  const text = FINDERS[kind];
  return `<div class="gh-row-find" data-gh-row-find="${kind}">
    <div class="gh-wopt-target-row">
      <input type="text" class="gh-input" data-gh-row-term maxlength="260" placeholder="${text.placeholder}" aria-label="${text.label}" autocomplete="off" spellcheck="false" />
      <button type="button" class="gh-btn is-sm is-mint" data-gh-row-search>Procurar</button>
    </div>
    ${text.top ? `<div class="gh-controls-row"><button type="button" class="gh-btn is-sm" data-gh-row-top>${text.top}</button></div>` : ""}
    <div class="gh-row-found" data-gh-row-found hidden></div>
  </div>`;
}

/** Jogos que a Steam informou, dos mais recentes aos mais antigos. O favorito pode estar salvo pelo número. */
function gamePicks(snapshot: GadgetsHubSnapshot): Picks {
  const games = snapshot.liveSignals.steamRuntime?.recentGames ?? [];
  return { values: games.map((game) => game.title), names: Object.fromEntries(games.map((game) => [String(game.appId), game.title])) };
}

/**
 * Monta o editor de linhas.
 * @param widget Cartão em edição (entrada).
 * @param opt Opção do catálogo que guarda a lista (entrada).
 * @param snapshot Estado do Hub, com os jogos da Steam (entrada).
 */
export function renderRowsEditor(widget: Widget, opt: GadgetsCatalogOptionSpec, snapshot: GadgetsHubSnapshot): string {
  const list = ROW_LISTS[widget.type];
  if (!list) return "";
  const picks: Picks = list.picks === "games" ? gamePicks(snapshot) : { values: [], names: {} };
  const rows = rowsOf(widget.type, widget.options);
  return `<div class="gh-wopt-field is-wide" data-gh-wopt-rows="${escapeHubHtml(opt.key)}" data-gh-row-picks="${escapeHubHtml(JSON.stringify(picks))}">
    <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
    ${list.find ? finderHtml(list.find) : ""}
    <div class="gh-deck-rows ${list.compact ? "is-compact" : ""}" data-gh-row-list>${rowsHtml(widget, rows, picks)}</div>
    <div class="gh-controls-row" data-gh-row-actions>${actionsHtml(widget, rows, picks)}</div>
    <small class="gh-wopt-hint" data-gh-row-say role="status"></small>
    ${opt.hint ? `<small class="gh-wopt-hint">${escapeHubHtml(opt.hint)}</small>` : ""}
  </div>`;
}

/**
 * Avisa a tela para se montar de novo quando a pessoa sai da caixa. Durante a digitação, a placa trocaria os campos no meio.
 * @param box Caixa do editor.
 * @returns `touch` marca uma mudança ainda não mostrada na prévia; `quietly` troca o conteúdo sem contar como saída.
 */
function announceOnLeave(box: HTMLElement): { touch: () => void; quietly: (draw: () => void) => void } {
  let touched = false;
  let drawing = false;
  box.addEventListener("focusout", (event) => {
    // Trocar as linhas remove o botão clicado, e o navegador avisa como se a pessoa tivesse saído.
    if (drawing || !touched || (event.relatedTarget instanceof Node && box.contains(event.relatedTarget))) return;
    touched = false;
    box.dispatchEvent(new Event("change", { bubbles: true }));
  });
  return {
    touch: () => { touched = true; },
    quietly: (draw) => {
      drawing = true;
      draw();
      drawing = false;
    },
  };
}

/**
 * Liga os controles do editor. Cada mudança grava a lista inteira na opção do cartão.
 * @param box Elemento criado por `renderRowsEditor` (entrada).
 * @param widget Cartão em edição, com as opções atuais (entrada).
 * @param save Grava o texto da lista na opção; vazio apaga a opção (entrada).
 */
export function bindRowsEditor(box: HTMLElement, widget: Widget, save: (text: string) => void): void {
  const { type } = widget;
  const list = ROW_LISTS[type];
  if (!list) return;
  const holder = box.querySelector<HTMLElement>("[data-gh-row-list]")!;
  const actions = box.querySelector<HTMLElement>("[data-gh-row-actions]")!;
  const say = box.querySelector<HTMLElement>("[data-gh-row-say]")!;
  const foundBox = box.querySelector<HTMLElement>("[data-gh-row-found]");
  const picks = JSON.parse(box.dataset.ghRowPicks ?? "{}") as Picks;
  const { touch, quietly } = announceOnLeave(box);
  let rows = rowsOf(type, widget.options);
  let found: FoundSource[] = [];

  /** Desenha a lista e devolve o foco ao controle pedido. @param focus Seletor dentro da lista. */
  const draw = (focus = ""): void => quietly(() => {
    holder.innerHTML = rowsHtml(widget, rows, picks);
    actions.innerHTML = actionsHtml(widget, rows, picks);
    if (focus) holder.querySelector<HTMLElement>(focus)?.focus();
  });

  /**
   * Troca a lista inteira, se ela couber na opção do cartão.
   * @param next Lista nova.
   * @param focus Controle que recebe o foco.
   */
  const replace = (next: Row[], focus = ""): boolean => {
    const text = rowsText(type, next, widget.options);
    if (next.length > list.max || text.length > MAX_ROWS_TEXT) {
      say.textContent = "A lista está cheia. Tire um item para pôr outro.";
      return false;
    }
    rows = next;
    say.textContent = "";
    save(text);
    draw(focus);
    return true;
  };

  /** Posição da linha que contém o elemento. @param target Alvo do evento. */
  const rowOf = (target: EventTarget | null): number =>
    Number((target instanceof Element ? target.closest<HTMLElement>("[data-gh-row]") : null)?.dataset.ghRow ?? -1);

  /** Mostra os resultados da busca, com os que já estão na lista marcados. */
  const drawFound = (): void => {
    if (!foundBox) return;
    foundBox.hidden = !found.length;
    const html = found.map((item, index) => {
      const added = rows.some((row) => row.url === item.url);
      const detail = [countryName(item.country), item.detail].filter(Boolean).join(" · ") || item.url.replace(/^https?:\/\/(?:www\.)?/, "");
      return `<button type="button" class="gh-wx-choice" data-gh-row-take="${index}" ${added ? "disabled" : ""}>
        <span><strong>${escapeHubHtml(item.name)}</strong> ${escapeHubHtml(detail)}</span><span>${added ? "Na lista" : "+ Acrescentar"}</span></button>`;
    }).join("") + (found.length ? '<button type="button" class="gh-btn is-sm" data-gh-row-close>Fechar a busca</button>' : "");
    quietly(() => { foundBox.innerHTML = html; });
  };

  /** Procura no PC e mostra o resultado. @param button Botão clicado. @param term Texto da busca. */
  const search = async (button: HTMLButtonElement, term: string): Promise<void> => {
    if (!list.find || button.disabled) return;
    const kind = list.find;
    if (button.matches("[data-gh-row-search]") && term.trim().length < 2) {
      say.textContent = kind === "radio" ? "Escreva pelo menos 2 letras do nome." : "Escreva o endereço do site, como tecnoblog.net.";
      return;
    }
    // Marca a edição antes da consulta, para uma atualização do Hub não trocar o cartão no meio.
    save(rowsText(type, rows, widget.options));
    button.disabled = true;
    say.textContent = "Procurando…";
    try {
      found = await (kind === "radio" ? searchGadgetsRadio(term) : findGadgetsFeeds(term));
      say.textContent = found.length ? "" : FINDERS[kind].empty;
    } catch (error) {
      found = [];
      say.textContent = findProblem(String(error));
    } finally {
      button.disabled = false;
      drawFound();
    }
  };

  /** Grava a linha digitada sem desenhar a lista de novo. @param index Posição. @param input Campo alterado. */
  const readField = (index: number, input: HTMLInputElement | HTMLSelectElement): void => {
    const row = rows[index];
    const key = input.dataset.ghRowField;
    if (!row || !key) return;
    const before = row[key];
    row[key] = input.value;
    const text = rowsText(type, rows, widget.options);
    const blocked = text.length > MAX_ROWS_TEXT ? "A lista está cheia. Tire um item para pôr outro."
      : list.allowed?.(rows) ?? true ? "" : "A sequência começa com um foco.";
    if (blocked) {
      row[key] = before;
      input.value = before;
      say.textContent = blocked;
      return;
    }
    touch();
    save(text);
  };

  /** Acerta um campo quando a pessoa sai dele: número dentro da faixa e endereço com começo. */
  const settleField = (index: number, input: HTMLInputElement | HTMLSelectElement): void => {
    const row = rows[index];
    const field = list.fields(widget.options).find((item) => item.key === input.dataset.ghRowField);
    if (!row || !field) return;
    if (field.kind === "number") {
      const max = (typeof field.max === "function" ? field.max(row) : field.max) ?? 0;
      const value = Number.parseInt(input.value, 10);
      input.value = String(Number.isFinite(value) ? Math.min(max, Math.max(field.min ?? 0, value)) : field.min ?? 0);
    } else if (field.kind === "url") input.value = fixUrl(input.value);
    readField(index, input);
    const note = holder.querySelector<HTMLElement>(`[data-gh-row="${index}"] [data-gh-row-problem]`);
    const problem = list.problem?.(row, widget.options) ?? "";
    if (note) {
      note.textContent = problem;
      note.hidden = !problem;
    }
  };

  const isField = (target: EventTarget | null): target is HTMLInputElement | HTMLSelectElement =>
    (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) && target.hasAttribute("data-gh-row-field");

  box.addEventListener("input", (event) => {
    // O texto da busca não é uma opção do cartão.
    event.stopPropagation();
    if (isField(event.target)) readField(rowOf(event.target), event.target);
  });
  box.addEventListener("change", (event) => {
    const { target } = event;
    if (target === box) return;
    event.stopPropagation();
    if (isField(target)) {
      const index = rowOf(target);
      settleField(index, target);
      const row = rows[index];
      if (!row) return;
      // Um valor pode mostrar, esconder ou mudar a faixa de outro campo da mesma linha.
      const drawn = [...holder.querySelectorAll<HTMLElement>(`[data-gh-row="${index}"] [data-gh-row-field]`)].map((item) => item.dataset.ghRowField).join();
      const fields = list.fields(widget.options).filter((field) => field.when?.(row) ?? true);
      if (!(target instanceof HTMLSelectElement) && drawn === fields.map((field) => field.key).join()) return;
      for (const field of fields) if (typeof field.max === "function") row[field.key] = String(Math.min(field.max(row), Number(row[field.key]) || 0));
      save(rowsText(type, rows, widget.options));
      draw(`[data-gh-row="${index}"] [data-gh-row-field="${target.dataset.ghRowField ?? ""}"]`);
      return;
    }
    if (!(target instanceof HTMLSelectElement) || !target.value) return;
    if (target.matches("[data-gh-row-pack]")) {
      const pack = list.packs?.(widget.options)[Number(target.value)]?.[1] ?? [];
      const added = pack.filter((row) => !row.url || !rows.some((known) => known.url === row.url)).map((row) => ({ ...row }));
      if (!added.length) say.textContent = "Esse item já está na lista.";
      // Uma sequência pronta substitui a anterior; os outros conjuntos entram no fim.
      else if (replace(type === "pomodoro" ? added : [...rows, ...added].slice(0, list.max))) drawFound();
      target.value = "";
    } else if (target.matches("[data-gh-row-pick]")) {
      replace([...rows, { name: target.value }]);
    } else return;
    box.dispatchEvent(new Event("change", { bubbles: true }));
  });
  box.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement)) return;
    event.preventDefault();
    if (event.target.matches("[data-gh-row-term]")) box.querySelector<HTMLButtonElement>("[data-gh-row-search]")?.click();
    else event.target.blur();
  });
  box.addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("button") : null;
    if (!button) return;
    const index = rowOf(button);
    const { ghRowTake, ghRowMove } = button.dataset;
    // A placa monta o editor de novo a cada clique, o que fecharia a busca e tiraria o foco da linha nova.
    if (found.length || button.matches("[data-gh-row-search], [data-gh-row-top], [data-gh-row-add]")) event.stopPropagation();
    if (button.matches("[data-gh-row-search]")) void search(button, box.querySelector<HTMLInputElement>("[data-gh-row-term]")?.value ?? "");
    else if (button.matches("[data-gh-row-top]")) void search(button, "");
    else if (ghRowTake) {
      const item = found[Number(ghRowTake)];
      if (item && replace([...rows, { name: item.name, url: item.url }])) {
        touch();
        drawFound();
        foundBox?.querySelector<HTMLElement>("button:enabled")?.focus();
      }
    } else if (button.matches("[data-gh-row-close]")) {
      found = [];
      drawFound();
      box.dispatchEvent(new Event("change", { bubbles: true }));
    } else if (button.matches("[data-gh-row-drop]")) {
      const rest = rows.filter((_, at) => at !== index);
      touch();
      if (replace(list.settle?.(rest) ?? rest, `[data-gh-row="${Math.min(index, rest.length - 1)}"] [data-gh-row-drop]`)) drawFound();
    } else if (ghRowMove) {
      const to = index + Number(ghRowMove);
      const next = [...rows];
      if (index < 0 || to < 0 || to >= next.length) return;
      [next[index], next[to]] = [next[to], next[index]];
      touch();
      replace(next, `[data-gh-row="${to}"] [data-gh-row-move="${ghRowMove}"]:enabled`);
    } else if (button.matches("[data-gh-row-add]")) {
      touch();
      replace([...rows, list.blank(widget.options, rows)], `[data-gh-row="${rows.length}"] [data-gh-row-field]`);
    }
  });

  // Os programas vêm do Windows e demoram um pouco na primeira vez.
  if (list.picks === "apps") {
    void loadInstalledApps().then((apps) => {
      if (!box.isConnected) return;
      picks.values = apps.map((app) => app.label);
      if (apps.length) draw();
      else actions.innerHTML = `<small class="gh-wopt-hint">O Windows não informou os programas deste PC. Feche e abra estas opções para tentar de novo.</small>`;
    });
  }
  // O formato dos controles do mixer depende da opção Enviar por.
  if (type === "external-mixer") {
    box.closest(".gh-wopt-grid")?.querySelector('[data-gh-wopt-select="mode"]')?.addEventListener("change", () => {
      window.setTimeout(() => {
        if (!box.isConnected) return;
        rows = rowsOf(type, widget.options);
        draw();
      }, 0);
    });
  }
}

/** Botões dos calendários que o cartão mostra. A lista chega do PC depois de `bindCalendarNames`. @param opt Opção do catálogo. */
export function renderCalendarNames(opt: GadgetsCatalogOptionSpec): string {
  return `<div class="gh-wopt-field is-wide" data-gh-wopt-cals="${escapeHubHtml(opt.key)}">
    <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
    <div class="gh-cat-chips" data-gh-cals-list><span class="gh-sc-hint">Lendo os calendários.</span></div>
    ${opt.hint ? `<small class="gh-wopt-hint">${escapeHubHtml(opt.hint)}</small>` : ""}
  </div>`;
}

/**
 * Mostra os calendários ligados e guarda os escolhidos. Nenhum escolhido quer dizer todos.
 * @param box Elemento criado por `renderCalendarNames` (entrada).
 * @param options Lê as opções atuais do cartão (entrada).
 * @param save Grava os nomes escolhidos (entrada).
 */
export function bindCalendarNames(box: HTMLElement, options: () => Record<string, string> | undefined, save: (text: string) => void): void {
  const key = box.dataset.ghWoptCals ?? "";
  const holder = box.querySelector<HTMLElement>("[data-gh-cals-list]")!;
  let known: string[] = [];
  const draw = (): void => {
    const chosen = nameList(options()?.[key]);
    const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
    // Um calendário desligado continua na lista, para a pessoa poder desmarcar.
    const all = [...known, ...chosen.filter((name) => !known.some((item) => same(item, name)))];
    holder.innerHTML = !all.length ? '<span class="gh-sc-hint">Nenhum calendário ligado ainda. Ligue a sua agenda para escolher.</span>'
      : `<button type="button" class="gh-cat-chip" data-gh-cals-all aria-pressed="${!chosen.length}">Todos</button>${all.map((name) => `
        <button type="button" class="gh-cat-chip" data-gh-cals-pick="${escapeHubHtml(name)}" aria-pressed="${chosen.some((item) => same(item, name))}">${escapeHubHtml(name)}${known.some((item) => same(item, name)) ? "" : " (desligado)"}</button>`).join("")}`;
  };
  /** Lê do PC os calendários ligados agora. */
  const load = (): void => {
    void removeGadgetsCalendar("").then((list) => list.map((item) => item.name), () => []).then((names) => {
      if (!box.isConnected) return;
      known = [...new Set(names)];
      draw();
    });
  };
  box.addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest<HTMLElement>("button") : null;
    if (!button) return;
    const name = button.dataset.ghCalsPick;
    const chosen = nameList(options()?.[key]);
    const rest = chosen.filter((item) => item.toLowerCase() !== name?.toLowerCase());
    save(name === undefined ? "" : nameText(rest.length < chosen.length ? rest : [...chosen, name]));
    draw();
  });
  // Uma agenda ligada nesta mesma tela entra na lista.
  box.closest(".gh-wopt-grid")?.addEventListener("gh-connection-changed", load);
  load();
}

/** Um campo de apelido para cada dispositivo de som ligado. @param widget Cartão. @param opt Opção. @param snapshot Estado do Hub. */
export function renderDeviceNames(widget: Widget, opt: GadgetsCatalogOptionSpec, snapshot: GadgetsHubSnapshot): string {
  const { inputs, outputs } = snapshot.system.audio;
  const names = [...new Set((widget.type === "audio-inputs" ? inputs : outputs).map((item) => item.name))];
  return `<div class="gh-wopt-field is-wide" data-gh-wopt-names="${escapeHubHtml(opt.key)}">
    <span class="gh-wopt-label">${escapeHubHtml(opt.label)}</span>
    <div class="gh-row-names">${names.length ? names.map((name) => {
      const label = endpointLabel(widget.options, name);
      return `<label class="gh-row-field"><span>${escapeHubHtml(name)}</span><input type="text" class="gh-input" data-gh-name-of="${escapeHubHtml(name)}" maxlength="40"
        placeholder="Nome do Windows" value="${escapeHubHtml(label === name ? "" : label)}" /></label>`;
    }).join("") : '<span class="gh-sc-hint">O Windows não informou dispositivos agora.</span>'}</div>
    ${opt.hint ? `<small class="gh-wopt-hint">${escapeHubHtml(opt.hint)}</small>` : ""}
  </div>`;
}

/** Guarda os apelidos digitados. @param box Elemento criado por `renderDeviceNames`. @param options Lê as opções atuais. @param save Grava o texto. */
export function bindDeviceNames(box: HTMLElement, options: () => Record<string, string> | undefined, save: (text: string) => void): void {
  const key = box.dataset.ghWoptNames ?? "";
  const { touch } = announceOnLeave(box);
  box.addEventListener("input", (event) => {
    event.stopPropagation();
    if (!(event.target instanceof HTMLInputElement) || !event.target.dataset.ghNameOf) return;
    touch();
    save(withDeviceLabel(options()?.[key], event.target.dataset.ghNameOf, event.target.value.replace(/[\r\n]/g, " ")));
  });
  box.addEventListener("change", (event) => { if (event.target !== box) event.stopPropagation(); });
}
