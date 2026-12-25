import {
  GADGETS_GRID_COLS, GADGETS_GRID_ROWS, hasWidgetCollision, resolveWidgetDropOnGrid, type GridRect,
} from "../state/gadgets-hub";
import {
  clampNotchWidget, findNotchWidgetSlot, MAX_NOTCH_PAGE_WIDGETS, notchPageTitle, type NotchPage, type NotchPageWidget,
} from "./notch-pages";
import { notchCardCity } from "./notch-card-city";
import { NOTCH_CARD_FIELDS, notchZoneChoices, parseNotchCardOptions, resolveNotchCardOptions } from "./notch-card-options";
import { createNotchPageIcon, isNotchPageIcon, NOTCH_PAGE_ICONS } from "./notch-page-icons";
import { isNotchWidget, NOTCH_WIDGET_IDS, notchWidgetCatalogEntry, notchWidgetLabel } from "./notch-widgets";

/** A edição altera um rascunho. A janela principal recebe somente a ação confirmada. */
interface PageEdit {
  page: NotchPage;
  destination: string;
  save: (page: NotchPage) => void;
  remove?: () => void;
}

/** Interação por ponteiro mantida até soltar ou cancelar o gesto. */
interface GridDrag {
  pointerId: number;
  widget: NotchPageWidget;
  resize: boolean;
  startX: number;
  startY: number;
  mark: HTMLElement;
  candidate: GridRect;
  swap?: { id: string; rect: GridRect };
  blocked: boolean;
}

/** Liga o editor de páginas à grade e aos comandos locais da janela principal.
 * @param dialog Janela modal que contém os controles e a grade de edição.
 * @returns Função para abrir um rascunho de criação ou edição em uma superfície.
 */
export function createNotchPageEditor(dialog: HTMLDialogElement) {
  const form = dialog.querySelector<HTMLFormElement>("#notch-page-form")!;
  const title = dialog.querySelector<HTMLElement>("#notch-page-title")!;
  const destination = dialog.querySelector<HTMLElement>("#notch-page-surface")!;
  const name = dialog.querySelector<HTMLInputElement>("#notch-page-name")!;
  const iconTrigger = dialog.querySelector<HTMLButtonElement>("#notch-page-icon-trigger")!;
  const iconGraphic = dialog.querySelector<HTMLElement>("#notch-page-icon-graphic")!;
  const iconName = dialog.querySelector<HTMLElement>("#notch-page-icon-name")!;
  const iconPicker = dialog.querySelector<HTMLElement>("#notch-page-icon-picker")!;
  const iconSearch = dialog.querySelector<HTMLInputElement>("#notch-page-icon-search")!;
  const iconOptions = dialog.querySelector<HTMLElement>("#notch-page-icon-options")!;
  const iconEmpty = dialog.querySelector<HTMLElement>("#notch-page-icon-empty")!;
  const grid = dialog.querySelector<HTMLElement>("#notch-page-grid")!;
  const fields = dialog.querySelector<HTMLFieldSetElement>("#notch-page-fields")!;
  const selection = dialog.querySelector<HTMLElement>("#notch-page-selected")!;
  const cardOptions = dialog.querySelector<HTMLElement>("#notch-page-options")!;
  const search = dialog.querySelector<HTMLInputElement>("#notch-page-search")!;
  const catalog = dialog.querySelector<HTMLElement>("#notch-page-catalog-list")!;
  const status = dialog.querySelector<HTMLOutputElement>("#notch-page-status")!;
  const askDelete = dialog.querySelector<HTMLButtonElement>("#notch-page-ask-delete")!;
  const confirm = dialog.querySelector<HTMLElement>("#notch-page-confirm")!;
  const keep = dialog.querySelector<HTMLButtonElement>("#notch-page-keep")!;
  const remove = dialog.querySelector<HTMLButtonElement>("#notch-page-delete")!;
  const entries = NOTCH_WIDGET_IDS.map(notchWidgetCatalogEntry);
  const geometryFields = {
    col: fields.querySelector<HTMLInputElement>('[data-notch-page-field="col"]')!,
    row: fields.querySelector<HTMLInputElement>('[data-notch-page-field="row"]')!,
    w: fields.querySelector<HTMLInputElement>('[data-notch-page-field="w"]')!,
    h: fields.querySelector<HTMLInputElement>('[data-notch-page-field="h"]')!,
  };
  let edit: PageEdit | undefined;
  let draft: NotchPage | undefined;
  let selected: string | undefined;
  let drag: GridDrag | undefined;

  /** Aplica as coordenadas da grade a um cartão ou indicador de arraste.
   * @param node Elemento posicionado em colunas e linhas.
   * @param rect Área do elemento, em células e com origem zero.
   */
  function place(node: HTMLElement, rect: GridRect): void {
    node.style.gridColumn = `${rect.col + 1} / span ${rect.w}`;
    node.style.gridRow = `${rect.row + 1} / span ${rect.h}`;
  }

  /** Sincroniza o cartão destacado e suas medidas, exibindo posição com origem um. */
  function syncSelection(): void {
    const current = draft?.widgets.find(({ id }) => id === selected);
    fields.hidden = !current;
    cardOptions.hidden = !current;
    if (!current) delete cardOptions.dataset.card;
    for (const button of grid.querySelectorAll<HTMLButtonElement>("[data-notch-page-widget]")) {
      button.setAttribute("aria-pressed", String(button.dataset.notchPageWidget === selected));
    }
    if (!current) return;
    selection.textContent = notchWidgetLabel(current.widget);
    geometryFields.col.value = String(current.col + 1);
    geometryFields.row.value = String(current.row + 1);
    geometryFields.w.value = String(current.w);
    geometryFields.h.value = String(current.h);
    if (cardOptions.dataset.card === current.id) return;
    // As opções valem no rascunho e só são gravadas junto com a aba.
    cardOptions.dataset.card = current.id;
    const { id, widget } = current;
    cardOptions.replaceChildren(globalThis.tokibiNotchCards.form({
      fields: NOTCH_CARD_FIELDS[widget], zones: notchZoneChoices(), options: resolveNotchCardOptions(widget, current.options),
      onChange: (options) => {
        const placed = draft?.widgets.find((item) => item.id === id);
        if (placed) placed.options = parseNotchCardOptions(widget, options);
      },
      weather: notchCardCity(),
    }));
  }

  /** Exibe a composição do rascunho e restaura o foco quando a interação partiu da grade.
   * @param focusWidget Indica se o foco deve voltar ao cartão selecionado.
   */
  function renderGrid(focusWidget = false): void {
    grid.replaceChildren(...(draft?.widgets ?? []).map((widget) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "notch-page-tile";
      button.dataset.notchPageWidget = widget.id;
      const label = document.createElement("strong");
      const dimensions = document.createElement("small");
      const handle = document.createElement("span");
      label.textContent = notchWidgetLabel(widget.widget);
      dimensions.textContent = `${widget.w}×${widget.h}`;
      handle.className = "notch-page-resize";
      handle.dataset.notchPageResize = "";
      handle.setAttribute("aria-hidden", "true");
      button.append(label, dimensions, handle);
      place(button, widget);
      return button;
    }));
    syncSelection();
    if (focusWidget) grid.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
  }

  /** Ignora acentos e caixa ao localizar símbolos e widgets no editor.
   * @param text Nome, grupo ou termo digitado pela pessoa usuária.
   */
  function normalizeSearch(text: string): string {
    return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
  }

  /** Mostra o nome e o desenho do símbolo que será gravado ao salvar o rascunho. */
  function renderSelectedIcon(): void {
    if (!draft) return;
    iconGraphic.replaceChildren(createNotchPageIcon(draft.icon));
    iconName.textContent = NOTCH_PAGE_ICONS[draft.icon];
  }

  /** Mostra os símbolos que correspondem ao nome em português ou ao identificador Material. */
  function renderIconOptions(): void {
    const term = normalizeSearch(iconSearch.value);
    const options: HTMLButtonElement[] = [];
    // Percorre o catálogo local uma vez por busca e mantém o foco no campo de pesquisa.
    for (const [id, label] of Object.entries(NOTCH_PAGE_ICONS)) {
      if (!isNotchPageIcon(id) || !normalizeSearch(`${label} ${id}`).includes(term)) continue;
      const button = document.createElement("button");
      button.className = "settings-action";
      button.type = "button";
      button.dataset.notchPageIcon = id;
      button.setAttribute("aria-pressed", String(draft?.icon === id));
      button.append(createNotchPageIcon(id), label);
      options.push(button);
    }
    iconOptions.replaceChildren(...options);
    iconEmpty.hidden = options.length > 0;
  }

  /** Recolhe a lista de símbolos e devolve o foco a quem abriu o seletor quando necessário.
   * @param returnFocus Indica que a interação terminou com seleção ou Escape.
   */
  function closeIconPicker(returnFocus = false): void {
    iconPicker.hidden = true;
    iconTrigger.setAttribute("aria-expanded", "false");
    if (returnFocus) iconTrigger.focus();
  }

  // Abre a lista no rascunho atual e reinicia a busca para mostrar todas as opções.
  iconTrigger.addEventListener("click", () => {
    if (!iconPicker.hidden) {
      closeIconPicker();
      return;
    }
    iconPicker.hidden = false;
    iconTrigger.setAttribute("aria-expanded", "true");
    iconSearch.value = "";
    renderIconOptions();
    iconSearch.focus();
  });
  iconSearch.addEventListener("input", renderIconOptions);
  // Enter na busca deve manter a edição aberta, sem submeter o formulário da aba.
  iconSearch.addEventListener("keydown", (event) => {
    if (event.key === "Enter") event.preventDefault();
  });
  // A seleção altera somente o rascunho. Salvar confirma o ícone junto da composição.
  iconOptions.addEventListener("click", (event) => {
    if (!draft || !(event.target instanceof Element)) return;
    const icon = event.target.closest<HTMLButtonElement>("[data-notch-page-icon]")?.dataset.notchPageIcon;
    if (!isNotchPageIcon(icon)) return;
    draft.icon = icon;
    renderSelectedIcon();
    closeIconPicker(true);
  });
  // Escape recolhe a lista mesmo com texto na busca. Com a lista fechada, o diálogo trata o cancelamento.
  dialog.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || iconPicker.hidden) return;
    event.preventDefault();
    closeIconPicker(true);
  });

  /** Apresenta os grupos do catálogo filtrados pelo termo digitado no editor. */
  function renderCatalog(): void {
    const groups = new Map<string, HTMLElement>();
    const term = normalizeSearch(search.value);
    // Mantém a ordem do catálogo e oferece a inclusão de outra instância de qualquer cartão.
    for (const entry of entries) {
      if (!normalizeSearch(`${entry.name} ${entry.group}`).includes(term)) continue;
      let group = groups.get(entry.group);
      if (!group) {
        group = document.createElement("section");
        const heading = document.createElement("h4");
        heading.textContent = entry.group;
        group.append(heading);
        groups.set(entry.group, group);
      }
      const button = document.createElement("button");
      button.className = "settings-action";
      button.type = "button";
      button.dataset.notchPageAdd = entry.id;
      button.textContent = "+ " + entry.name;
      group.append(button);
    }
    catalog.replaceChildren(...groups.values());
    if (!groups.size) catalog.textContent = "Nenhum widget encontrado.";
  }

  /** Abandona somente o gesto atual, sem tocar na composição ou nas preferências. */
  function cancelDrag(): void {
    if (!drag) return;
    const { mark, pointerId } = drag;
    drag = undefined;
    mark.remove();
    if (grid.hasPointerCapture(pointerId)) grid.releasePointerCapture(pointerId);
  }

  // A seleção por teclado passa pelo clique sem depender do arraste por ponteiro.
  grid.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const tile = event.target.closest<HTMLElement>("[data-notch-page-widget]");
    if (!tile) return;
    selected = tile.dataset.notchPageWidget;
    syncSelection();
  });
  // Captura o gesto no editor e mantém a posição salva até o ponteiro ser solto.
  grid.addEventListener("pointerdown", (event) => {
    if (drag || !event.isPrimary || event.button !== 0 || !(event.target instanceof Element)) return;
    const tile = event.target.closest<HTMLButtonElement>("[data-notch-page-widget]");
    const widget = draft?.widgets.find(({ id }) => id === tile?.dataset.notchPageWidget);
    if (!tile || !widget) return;
    event.preventDefault();
    tile.focus();
    selected = widget.id;
    syncSelection();
    const mark = document.createElement("div");
    mark.className = "notch-page-drag-outline";
    mark.setAttribute("aria-hidden", "true");
    place(mark, widget);
    grid.append(mark);
    drag = {
      pointerId: event.pointerId, widget, resize: Boolean(event.target.closest("[data-notch-page-resize]")),
      startX: event.clientX, startY: event.clientY, mark, candidate: widget, blocked: false,
    };
    grid.setPointerCapture(event.pointerId);
  });
  // Calcula a área candidata em células. O indicador muda de estado ao encontrar uma colisão.
  grid.addEventListener("pointermove", (event) => {
    if (!draft || !drag || event.pointerId !== drag.pointerId) return;
    const { left, top, width, height } = grid.getBoundingClientRect();
    const cellW = width / GADGETS_GRID_COLS;
    const cellH = height / GADGETS_GRID_ROWS;
    const dx = Math.round((event.clientX - drag.startX) / cellW);
    const dy = Math.round((event.clientY - drag.startY) / cellH);
    const { widget } = drag;
    drag.swap = undefined;
    if (drag.resize) {
      drag.candidate = clampNotchWidget(widget.widget, {
        ...widget,
        w: Math.min(widget.w + dx, GADGETS_GRID_COLS - widget.col),
        h: Math.min(widget.h + dy, GADGETS_GRID_ROWS - widget.row),
      });
      drag.blocked = hasWidgetCollision(draft, drag.candidate, widget.id);
    } else {
      const page = { widgets: draft.widgets.map((item) => ({ ...item, title: notchWidgetLabel(item.widget) })) };
      const result = resolveWidgetDropOnGrid(page, widget.id, widget.col + dx, widget.row + dy, {
        col: Math.floor((event.clientX - left) / cellW),
        row: Math.floor((event.clientY - top) / cellH),
      });
      drag.candidate = result.rectA;
      drag.blocked = result.kind === "blocked";
      if (result.kind === "swap") drag.swap = { id: result.partnerId, rect: result.rectB };
    }
    place(drag.mark, drag.candidate);
    drag.mark.toggleAttribute("data-blocked", drag.blocked);
  });
  // Confirma no rascunho somente a soltura válida e preserva o foco por identificador.
  grid.addEventListener("pointerup", (event) => {
    if (!draft || !drag || event.pointerId !== drag.pointerId) return;
    const { widget, candidate, swap, blocked } = drag;
    cancelDrag();
    if (blocked) {
      status.value = "Esse espaço já está ocupado.";
      return;
    }
    const partner = draft.widgets.find(({ id }) => id === swap?.id);
    Object.assign(widget, candidate);
    if (partner && swap) Object.assign(partner, swap.rect);
    status.value = "";
    renderGrid(true);
  });
  grid.addEventListener("pointercancel", cancelDrag);
  grid.addEventListener("lostpointercapture", cancelDrag);

  // Os campos oferecem movimentação e redimensionamento por teclado com a mesma proteção da grade.
  fields.addEventListener("change", () => {
    if (!draft) return;
    const widget = draft.widgets.find(({ id }) => id === selected);
    if (!widget) return;
    const inputs = [geometryFields.col, geometryFields.row, geometryFields.w, geometryFields.h];
    if (inputs.some((input) => !Number.isInteger(input.valueAsNumber))) {
      status.value = "Informe medidas inteiras em células.";
      syncSelection();
      return;
    }
    const candidate = clampNotchWidget(widget.widget, {
      col: geometryFields.col.valueAsNumber - 1, row: geometryFields.row.valueAsNumber - 1,
      w: geometryFields.w.valueAsNumber, h: geometryFields.h.valueAsNumber,
    });
    if (hasWidgetCollision(draft, candidate, widget.id)) {
      status.value = "Esse espaço já está ocupado.";
      syncSelection();
      return;
    }
    Object.assign(widget, candidate);
    status.value = "";
    renderGrid();
  });
  search.addEventListener("input", renderCatalog);
  // Inclui o cartão no primeiro espaço livre que comporte os seus dados.
  catalog.addEventListener("click", (event) => {
    if (!draft || !(event.target instanceof Element)) return;
    const widget = event.target.closest<HTMLButtonElement>("[data-notch-page-add]")?.dataset.notchPageAdd;
    if (!isNotchWidget(widget)) return;
    const slot = findNotchWidgetSlot(draft, widget);
    const id = Array.from({ length: MAX_NOTCH_PAGE_WIDGETS }, (_, index) => `card-${index + 1}`)
      .find((candidate) => !draft?.widgets.some((placed) => placed.id === candidate));
    if (!slot || !id) {
      status.value = "Não há espaço para este widget. Redimensione ou remova outro cartão.";
      return;
    }
    draft.widgets.push({ id, widget, ...slot });
    selected = id;
    status.value = "";
    renderGrid();
  });
  dialog.querySelector("#notch-page-remove-widget")!.addEventListener("click", () => {
    if (!draft) return;
    draft.widgets = draft.widgets.filter(({ id }) => id !== selected);
    selected = undefined;
    status.value = "";
    renderGrid();
    search.focus();
  });
  // Cancelar fecha o rascunho. A remoção da composição salva exige o segundo comando visível.
  dialog.querySelectorAll("[data-notch-page-close]").forEach((button) => button.addEventListener("click", () => dialog.close()));
  askDelete.addEventListener("click", () => {
    confirm.hidden = false;
    keep.focus();
  });
  keep.addEventListener("click", () => {
    confirm.hidden = true;
    askDelete.focus();
  });
  remove.addEventListener("click", () => {
    const commit = edit?.remove;
    dialog.close();
    commit?.();
  });
  // Salva a aba inteira como uma única preferência depois de validar o título.
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!edit || !draft) return;
    const label = notchPageTitle(name.value);
    if (!label) {
      status.value = "Digite um nome para a aba.";
      name.focus();
      return;
    }
    const commit = edit.save;
    const page = { ...draft, title: label };
    dialog.close();
    commit(page);
  });
  dialog.addEventListener("close", () => {
    cancelDrag();
    edit = undefined;
    draft = undefined;
  });

  /** Preenche o editor com uma cópia para que a opção Cancelar preserve a composição salva.
   * @param next Página, destino e ações da janela principal para esta edição.
   */
  return function open(next: PageEdit): void {
    edit = next;
    draft = structuredClone(next.page);
    selected = undefined;
    delete cardOptions.dataset.card;
    title.textContent = next.remove ? "Editar aba" : "Nova aba";
    destination.textContent = next.destination;
    name.value = draft.title;
    closeIconPicker();
    renderSelectedIcon();
    search.value = "";
    status.value = "";
    askDelete.hidden = !next.remove;
    confirm.hidden = true;
    renderGrid();
    renderCatalog();
    dialog.showModal();
    name.focus();
    name.select();
  };
}
