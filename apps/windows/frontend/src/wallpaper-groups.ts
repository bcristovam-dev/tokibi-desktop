export interface DesktopGroup {
  id: string;
  x: number;
  y: number;
  count: number;
}

export interface GroupTitle {
  x: number;
  y: number;
  title: string;
}

const STORAGE_KEY = "tokibi-desktop.wallpaper-group-titles.v1";
const MAX_TITLES = 32;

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
  let storageKey = STORAGE_KEY;
  let titles = readTitles(storageKey);
  let displaySize = { width: window.screen.width, height: window.screen.height };
  let assigned = new Map<string, GroupTitle>();
  let editingGroup: DesktopGroup | undefined;
  let changed: () => void = () => {};
  let saveTimer = 0;

  function getDistance(a: Pick<GroupTitle, "x" | "y">, b: Pick<DesktopGroup, "x" | "y">): number {
    const screenWidth = Math.max(1, displaySize.width);
    const screenHeight = Math.max(1, displaySize.height);
    return Math.hypot((a.x - b.x) * screenWidth, (a.y - b.y) * screenHeight);
  }

  function matchRadius(): number {
    return Math.max(112, Math.min(displaySize.width, displaySize.height) * 0.14);
  }

  function matchTitles(): boolean {
    const next = new Map<string, GroupTitle>();
    const used = new Set<GroupTitle>();
    let moved = false;
    for (const group of groups) {
      let nearest: GroupTitle | undefined;
      let nearestDistance = matchRadius();
      for (const title of titles) {
        if (used.has(title)) continue;
        const distance = getDistance(title, group);
        if (distance < nearestDistance) {
          nearest = title;
          nearestDistance = distance;
        }
      }
      if (!nearest) continue;
      used.add(nearest);
      next.set(group.id, nearest);
      if (getDistance(nearest, group) >= 18) {
        nearest.x = group.x;
        nearest.y = group.y;
        moved = true;
      }
    }
    assigned = next;
    return moved;
  }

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
    if (matchTitles()) {
      window.clearTimeout(saveTimer);
      saveTimer = window.setTimeout(() => {
        saveTimer = 0;
        persistTitles();
      }, 180);
    }
    render();
  }

  function emptyMessage(): string {
    if (groups.length) return "";
    return hasLayout
      ? "Nenhum grupo detectado. Aproxime dois ou mais ícones no desktop."
      : "Buscando grupos no monitor selecionado…";
  }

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

  function openEditor(group: DesktopGroup, current?: GroupTitle): void {
    editingGroup = group;
    heading.textContent = current ? "Editar título do grupo" : "Adicionar título ao grupo";
    input.value = current?.title ?? "";
    input.setCustomValidity("");
    remove.hidden = !current;
    dialog.showModal();
    input.focus();
    input.select();
  }

  function saveTitle(value: string): void {
    if (!editingGroup) return;
    const existing = assigned.get(editingGroup.id);
    const title = value.trim().slice(0, 32);
    if (existing) {
      if (title) existing.title = title;
      else titles = titles.filter((entry) => entry !== existing);
    } else if (title && titles.length < MAX_TITLES) {
      titles.push({ x: editingGroup.x, y: editingGroup.y, title });
    } else if (title) {
      announce("Você já tem 32 títulos de grupo salvos.");
      return;
    }
    assigned = new Map();
    matchTitles();
    window.clearTimeout(saveTimer);
    const saved = persistTitles();
    const groupId = editingGroup.id;
    dialog.close();
    render();
    focusGroup(groupId);
    if (saved) announce(title ? "Título do grupo salvo." : "Título do grupo removido.");
  }

  function persistTitles(notify = true): boolean {
    if (notify) changed();
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(titles));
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
    selectMonitor(display: { id: string; primary: boolean; width: number; height: number } | undefined) {
      if (saveTimer) {
        window.clearTimeout(saveTimer);
        saveTimer = 0;
        persistTitles(false);
      }
      setGroups(false, null);
      assigned = new Map();
      displaySize = display ?? window.screen;
      storageKey = display ? STORAGE_KEY + "." + display.id : STORAGE_KEY;
      titles = readTitles(storageKey, display?.primary === true);
    },
    getTitles: (display?: { id: string; primary: boolean }) => {
      const source = display ? readTitles(STORAGE_KEY + "." + display.id, display.primary) : titles;
      return source.map((title) => ({ ...title }));
    },
    setGroups,
    onTitlesChanged: (callback: () => void) => { changed = callback; },
  };
}

function isDesktopGroup(value: unknown): value is DesktopGroup {
  if (!value || typeof value !== "object") return false;
  const group = value as Partial<DesktopGroup>;
  return typeof group.id === "string" && group.id.length > 0 && group.id.length <= 64
    && typeof group.x === "number" && Number.isFinite(group.x) && group.x >= 0 && group.x <= 1
    && typeof group.y === "number" && Number.isFinite(group.y) && group.y >= 0 && group.y <= 1
    && Number.isInteger(group.count) && group.count! >= 2 && group.count! <= 512;
}

function readTitles(key: string, useLegacy = false): GroupTitle[] {
  try {
    const raw = window.localStorage.getItem(key) ?? (useLegacy ? window.localStorage.getItem(STORAGE_KEY) : null);
    if (!raw) return [];
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value.slice(0, MAX_TITLES).filter((entry): entry is GroupTitle => !!entry &&
      typeof entry === "object" && Number.isFinite(entry.x) && entry.x >= 0 && entry.x <= 1 &&
      Number.isFinite(entry.y) && entry.y >= 0 && entry.y <= 1 &&
      typeof entry.title === "string" && entry.title.trim().length > 0 && entry.title.trim().length <= 32)
      .map((entry) => ({ x: entry.x, y: entry.y, title: entry.title.trim() }));
  } catch {
    return [];
  }
}
