export interface DesktopGroup {
  id: string;
  x: number;
  y: number;
  count: number;
}

export interface GroupTitle {
  /** Chave da composição. Ausente só em títulos legados usados como sugestão. */
  id?: string;
  x: number;
  y: number;
  title: string;
}

/** Mudança de nome feita na área de trabalho e já conferida pelo Core. */
interface DesktopTitleChange {
  id: string;
  x: number;
  y: number;
  /** Nome novo; vazio remove o atual. */
  title: string;
  /** Composição anterior, quando o nome só acompanhou o grupo que ganhou ou perdeu ícones. */
  from: string | null;
}

const STORAGE_KEY = "tokibi-desktop.wallpaper-group-titles.v2";
const LEGACY_KEY = "tokibi-desktop.wallpaper-group-titles.v1";
const MAX_TITLES = 32;

/** @param id Chave do conjunto de ícones derivada no renderizador do wallpaper. */
const isGroupIdentity = (id: unknown): id is string => typeof id === "string" && /^m-[a-f0-9]{32}$/.test(id);

export function setupWallpaperGroups(announce: (message: string) => void) {
  const list = document.querySelector<HTMLUListElement>("#wallpaper-groups-list")!;
  const trigger = document.querySelector<HTMLButtonElement>("#wallpaper-groups-open")!;
  const groupList = document.querySelector<HTMLDialogElement>("#wallpaper-groups")!;
  const closeList = document.querySelector<HTMLButtonElement>("#wallpaper-groups-close")!;
  const empty = document.querySelector<HTMLElement>("#wallpaper-groups-empty")!;
  const count = document.querySelector<HTMLElement>("#wallpaper-groups-count")!;
  const dialog = document.querySelector<HTMLDialogElement>("#wallpaper-group-editor")!;
  const form = document.querySelector<HTMLFormElement>("#wallpaper-group-editor-form")!;
  const heading = document.querySelector<HTMLElement>("#wallpaper-group-editor-heading")!;
  const input = document.querySelector<HTMLInputElement>("#wallpaper-group-title-input")!;
  const remove = document.querySelector<HTMLButtonElement>("#wallpaper-group-editor-remove")!;
  const cancel = document.querySelector<HTMLButtonElement>("#wallpaper-group-editor-cancel")!;

  let groups: DesktopGroup[] = [];
  let hasLayout = false;
  let titles = Array.from(new Map(readTitles(STORAGE_KEY)
    .filter(({ id }) => isGroupIdentity(id)).map(title => [title.id, title])).values());
  let legacyTitles = readTitles(LEGACY_KEY);
  let displaySize = { width: window.screen.width, height: window.screen.height };
  let assigned = new Map<string, GroupTitle>();
  let editingGroup: DesktopGroup | undefined;
  let changed: () => void = () => {};

  function getDistance(a: Pick<GroupTitle, "x" | "y">, b: Pick<DesktopGroup, "x" | "y">): number {
    const screenWidth = Math.max(1, displaySize.width);
    const screenHeight = Math.max(1, displaySize.height);
    return Math.hypot((a.x - b.x) * screenWidth, (a.y - b.y) * screenHeight);
  }

  function matchRadius(): number {
    return Math.max(112, Math.min(displaySize.width, displaySize.height) * 0.14);
  }

  /** Indexa os títulos pela composição, independentemente de onde o grupo apareça. */
  function matchTitles(): void {
    assigned = new Map(titles.flatMap(title => title.id ? [[title.id, title]] : []));
  }

  /**
   * Atualiza a lista a partir da captura confirmada do monitor.
   * @param running Indica que o wallpaper desse monitor está ativo.
   * @param next Grupos confirmados pelo host, ou nulo enquanto aguarda a primeira leitura.
   */
  function setGroups(running: boolean, next: DesktopGroup[] | null): void {
    trigger.hidden = !running;
    hasLayout = running && next !== null;
    if (!running) {
      dialog.close();
      groupList.close();
    }
    const detected = running && next ? next.filter(isDesktopGroup).slice(0, MAX_TITLES) : [];
    if (JSON.stringify(detected) === JSON.stringify(groups) && empty.textContent === emptyMessage()) return;
    groups = detected;
    matchTitles();
    render();
  }

  function emptyMessage(): string {
    if (groups.length) return "";
    return hasLayout
      ? "Nenhum grupo detectado. Aproxime dois ou mais ícones no desktop."
      : "Buscando grupos no monitor selecionado…";
  }

  /** Atualiza as linhas e limita a edição aos grupos com composição identificável. */
  function render(): void {
    count.textContent = String(groups.length);
    count.hidden = !hasLayout;
    empty.textContent = emptyMessage();
    empty.hidden = groups.length > 0;
    const focused = list.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.groupId : undefined;
    const rows = document.createDocumentFragment();
    groups.forEach((group, index) => {
      const title = assigned.get(group.id);
      const row = document.createElement("li");
      row.className = "wallpaper-group-row";

      const copy = document.createElement("span");
      copy.className = "wallpaper-group-copy";
      const name = document.createElement("strong");
      name.textContent = title?.title ?? "Grupo " + (index + 1);
      const detail = document.createElement("small");
      const vertical = group.y < 1 / 3 ? "Superior" : group.y > 2 / 3 ? "Inferior" : "Meio";
      const horizontal = group.x < 1 / 3 ? "esquerda" : group.x > 2 / 3 ? "direita" : "centro";
      detail.textContent = `${group.count} ícones · ${vertical}, ${horizontal}`;
      copy.append(name, detail);

      const edit = document.createElement("button");
      edit.className = "wallpaper-group-action";
      edit.type = "button";
      edit.dataset.groupId = group.id;
      edit.setAttribute("aria-label", title ? "Editar título de " + title.title : "Adicionar título ao Grupo " + (index + 1));
      edit.title = title ? "Editar título" : "Adicionar título";
      if (!isGroupIdentity(group.id)) {
        edit.disabled = true;
        edit.title = "O Explorer não identificou de forma única os ícones deste grupo.";
      }
      if (!title) {
        const plus = document.createElement("span");
        plus.setAttribute("aria-hidden", "true");
        plus.textContent = "+";
        edit.append(plus);
      }
      edit.append(title ? "Editar" : "Dar título");
      edit.addEventListener("click", () => openEditor(group, title));

      row.append(copy, edit);
      rows.append(row);
    });
    list.replaceChildren(rows);
    if (focused) focusGroup(focused);
  }

  function focusGroup(id: string): void {
    const rowAction = Array.from(list.querySelectorAll("button")).find((button) => button.dataset.groupId === id);
    (rowAction ?? closeList).focus();
  }

  /**
   * Abre o editor da composição atual, com o título antigo próximo apenas como sugestão.
   * @param group Grupo confirmado que será associado ao título.
   * @param current Título que já pertence à composição, se houver.
   */
  function openEditor(group: DesktopGroup, current?: GroupTitle): void {
    if (!isGroupIdentity(group.id)) return;
    editingGroup = group;
    heading.textContent = current ? "Editar título do grupo" : "Adicionar título ao grupo";
    const suggestion = current ? undefined : legacyTitles
      .map(title => ({ title, distance: getDistance(title, group) }))
      .filter(candidate => candidate.distance < matchRadius())
      .sort((a, b) => a.distance - b.distance)[0]?.title;
    input.value = current?.title ?? suggestion?.title ?? "";
    input.setCustomValidity("");
    remove.hidden = !current;
    dialog.showModal();
    input.focus();
    input.select();
  }

  /**
   * Salva ou remove o nome da composição aberta no editor.
   * @param value Nome digitado ou string vazia para remover a associação.
   */
  function saveTitle(value: string): void {
    if (!editingGroup || !groups.some(group => group.id === editingGroup?.id)) {
      dialog.close();
      announce("O grupo mudou. Abra o grupo atual para dar um título.");
      return;
    }
    const existing = assigned.get(editingGroup.id);
    const title = value.trim().slice(0, 32);
    const previous = titles;
    if (existing) {
      if (title) titles = titles.map(entry => entry === existing ? { ...entry, title } : entry);
      else titles = titles.filter((entry) => entry !== existing);
    } else if (title && titles.length < MAX_TITLES) {
      titles = [...titles, { id: editingGroup.id, x: editingGroup.x, y: editingGroup.y, title }];
    } else if (title) {
      announce("Você já tem 32 títulos de grupo salvos.");
      return;
    }
    if (!persistTitles()) {
      titles = previous;
      return;
    }
    matchTitles();
    const groupId = editingGroup.id;
    dialog.close();
    render();
    focusGroup(groupId);
    announce(title ? "Título do grupo salvo." : "Título do grupo removido.");
  }

  /**
   * Guarda o nome dado (ou levado) pela própria área de trabalho, sem abrir os diálogos de Ambientes.
   * @param payload Conteúdo do evento `wallpaper-group-title`.
   */
  function applyDesktopTitle(payload: unknown): void {
    const change = parseDesktopTitle(payload);
    if (!change) return;
    const { id, x, y, title, from } = change;
    const previous = titles;
    const existing = titles.find(entry => entry.id === id);
    const carried = from ? titles.find(entry => entry.id === from) : undefined;
    // O grupo mudou, mas o nome já tinha sido removido ou trocado aqui: não há o que levar.
    if (from && (!carried || existing)) {
      changed();
      return;
    }
    if (carried) titles = titles.map(entry => entry === carried ? { ...entry, id, x, y } : entry);
    else if (!title) titles = titles.filter(entry => entry !== existing);
    else if (existing) titles = titles.map(entry => entry === existing ? { ...entry, x, y, title } : entry);
    else if (titles.length < MAX_TITLES) titles = [...titles, { id, x, y, title }];
    else {
      announce("Você já tem 32 títulos de grupo salvos.");
      return;
    }
    if (!persistTitles()) {
      titles = previous;
      return;
    }
    matchTitles();
    render();
    if (!from) announce(title ? "Título do grupo salvo." : "Título do grupo removido.");
  }

  /** Grava as composições em armazenamento local e só propaga ao wallpaper após a gravação. */
  function persistTitles(): boolean {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(titles));
      changed();
      return true;
    } catch {
      announce("Não foi possível salvar os títulos dos grupos neste dispositivo.");
      return false;
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const value = input.value.trim();
    if (!value) {
      input.setCustomValidity("Digite um título para o grupo.");
      input.reportValidity();
      return;
    }
    saveTitle(value);
  });
  input.addEventListener("input", () => input.setCustomValidity(""));
  remove.addEventListener("click", () => saveTitle(""));
  cancel.addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => { editingGroup = undefined; });

  trigger.addEventListener("click", () => groupList.showModal());

  render();
  return {
    /** @param display Monitor cujas capturas e sugestões legadas devem aparecer no painel. */
    selectMonitor(display: { id: string; primary: boolean; width: number; height: number } | undefined) {
      setGroups(false, null);
      assigned = new Map();
      displaySize = display ?? window.screen;
      legacyTitles = readTitles(display ? LEGACY_KEY + "." + display.id : LEGACY_KEY, display?.primary === true);
    },
    getTitles: () => titles.map((title) => ({ ...title })),
    setGroups,
    applyDesktopTitle,
    onTitlesChanged: (callback: () => void) => { changed = callback; },
  };
}

/**
 * Valida a mudança recebida da área de trabalho.
 * @param value Conteúdo bruto do evento.
 */
function parseDesktopTitle(value: unknown): DesktopTitleChange | undefined {
  if (!value || typeof value !== "object") return undefined;
  const { id, x, y, title, from } = value as Record<string, unknown>;
  const unit = (part: unknown): part is number => typeof part === "number" && part >= 0 && part <= 1;
  if (!isGroupIdentity(id) || !unit(x) || !unit(y) || typeof title !== "string" || title.length > 32) return undefined;
  if (from !== null && from !== undefined && !isGroupIdentity(from)) return undefined;
  return { id, x, y, title: title.trim(), from: isGroupIdentity(from) ? from : null };
}

function isDesktopGroup(value: unknown): value is DesktopGroup {
  if (!value || typeof value !== "object") return false;
  const group = value as Partial<DesktopGroup>;
  return typeof group.id === "string" && group.id.length > 0 && group.id.length <= 64
    && typeof group.x === "number" && Number.isFinite(group.x) && group.x >= 0 && group.x <= 1
    && typeof group.y === "number" && Number.isFinite(group.y) && group.y >= 0 && group.y <= 1
    && Number.isInteger(group.count) && group.count! >= 2 && group.count! <= 512;
}

/**
 * Lê os títulos locais e ignora entradas malformadas.
 * @param key Chave de armazenamento atual ou do monitor legado.
 * @param useLegacy Permite consultar a chave antiga sem monitor no monitor principal.
 */
function readTitles(key: string, useLegacy = false): GroupTitle[] {
  try {
    const raw = window.localStorage.getItem(key) ?? (useLegacy ? window.localStorage.getItem(LEGACY_KEY) : null);
    if (!raw) return [];
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value.slice(0, MAX_TITLES).filter((entry): entry is GroupTitle => !!entry &&
      typeof entry === "object" && Number.isFinite(entry.x) && entry.x >= 0 && entry.x <= 1 &&
      Number.isFinite(entry.y) && entry.y >= 0 && entry.y <= 1 &&
      typeof entry.title === "string" && entry.title.trim().length > 0 && entry.title.trim().length <= 32)
      .map((entry) => ({ id: isGroupIdentity(entry.id) ? entry.id : undefined, x: entry.x, y: entry.y, title: entry.title.trim() }));
  } catch {
    return [];
  }
}
