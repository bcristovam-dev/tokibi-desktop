import { readDesktopLayout, saveDesktopLayout, type Point } from "./desktop-preview-state";
import { createGroupTitleEditor } from "./group-title-editor";
import { createReactiveTerrain } from "./reactive-terrain.js";
import type { PaintedScene } from "./scene-motion.js";

type SurfaceSize = { width: number; height: number };
type Bounds = { left: number; top: number; right: number; bottom: number };
type IconZone = Bounds & { iconId: string; rect: Bounds };
type GroupView = { shape: SVGPathElement; marker?: HTMLButtonElement };

const svgNamespace = "http://www.w3.org/2000/svg";
const iconGap = 10;
const edgeInset = 6;
const titleInset = 22;

function distance(a: Point, b: Point): number {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
}

function makeGrid(size: SurfaceSize, icon: SurfaceSize): Point[] {
  const width = Math.max(0, size.width - edgeInset * 2);
  const height = Math.max(0, size.height - titleInset - edgeInset);
  const columns = Math.floor(width / (icon.width + iconGap));
  const rows = Math.floor(height / (icon.height + iconGap));
  const cells: Point[] = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      cells.push({
        x: edgeInset + (column + 0.5) * width / columns,
        y: titleInset + (row + 0.5) * height / rows,
      });
    }
  }
  return cells;
}

function overlaps(a: Bounds, b: Bounds): boolean {
  return a.left <= b.right && b.left <= a.right && a.top <= b.bottom && b.top <= a.bottom;
}

function groupZones(zones: IconZone[]): IconZone[][] {
  const groups: IconZone[][] = [];
  for (const zone of zones) {
    const joined = [zone];
    for (let index = groups.length - 1; index >= 0; index--) {
      if (groups[index].some((member) => overlaps(zone, member))) {
        joined.push(...groups[index]);
        groups.splice(index, 1);
      }
    }
    groups.push(joined);
  }
  return groups;
}

function zoneCorners(zone: Bounds, clearance: number): Point[] {
  const { left, top, right, bottom } = zone;
  const bevel = Math.min((right - left) * 0.38, (bottom - top) * 0.38, clearance + 12);
  return [
    { x: left + bevel, y: top }, { x: right - bevel, y: top },
    { x: right, y: top + bevel }, { x: right, y: bottom - bevel },
    { x: right - bevel, y: bottom }, { x: left + bevel, y: bottom },
    { x: left, y: bottom - bevel }, { x: left, y: top + bevel },
  ];
}

function convexHull(points: Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);

  function halfHull(input: Point[]): Point[] {
    const result: Point[] = [];
    for (const point of input) {
      while (result.length >= 2) {
        const a = result[result.length - 2];
        const b = result[result.length - 1];
        const turn = (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x);
        if (turn > 0) break;
        result.pop();
      }
      result.push(point);
    }
    return result;
  }

  const lower = halfHull(sorted);
  const upper = halfHull(sorted.reverse());
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

function roundedPath(corners: Point[]): string {
  function toward(a: Point, b: Point): string {
    const fraction = Math.min(0.45, 14 / Math.sqrt(distance(a, b)));
    return (a.x + (b.x - a.x) * fraction) + " " + (a.y + (b.y - a.y) * fraction);
  }

  return corners.map((corner, index) => {
    const previous = corners[(index + corners.length - 1) % corners.length];
    const next = corners[(index + 1) % corners.length];
    return (index === 0 ? "M" : "L") + toward(corner, previous)
      + " Q" + corner.x + " " + corner.y + " " + toward(corner, next);
  }).join(" ") + " Z";
}

export function createDesktopPreview(
  surface: HTMLElement,
  terrain: SVGSVGElement,
  terrainCanvas: HTMLCanvasElement,
  dialog: HTMLDialogElement,
  announce: (message: string) => void,
) {
  const buttons = Array.from(surface.querySelectorAll<HTMLButtonElement>(".demo-icon[data-icon-id]"));
  const layout = readDesktopLayout(buttons.map((button) => button.dataset.iconId!));
  const items = buttons.map((button) => {
    const id = button.dataset.iconId!;
    const home: Point = { x: Number(button.dataset.x), y: Number(button.dataset.y) };
    const position = { ...(layout.positions.get(id) ?? home) };
    layout.positions.set(id, position);
    return { id, button, home, position, cell: undefined as Point | undefined };
  });
  type Item = (typeof items)[number];

  let clearance = 16;
  let frame = 0;
  let size: SurfaceSize = { width: 0, height: 0 };
  let iconSize: SurfaceSize = { width: 0, height: 0 };
  let grid: Point[] = [];
  let hoveredGroup: string | undefined;
  let terrainTheme: PaintedScene | null = null;
  let animateStone = true;
  const artwork = surface.closest(".desktop-scene")?.querySelector(".scene-art") ?? terrainCanvas;
  const stone = createReactiveTerrain(terrainCanvas, artwork);
  const groupViews = new Map<string, GroupView>();
  const itemsById = new Map(items.map((item) => [item.id, item]));

  function saveLayout(): boolean {
    const saved = saveDesktopLayout(layout.positions, layout.titles);
    if (!saved) announce("Não foi possível salvar a organização da prévia.");
    return saved;
  }

  const editor = createGroupTitleEditor(dialog, (key, title) => {
    if (title) layout.titles.set(key, title);
    else layout.titles.delete(key);
    queueRender();
    if (saveLayout()) announce(title ? "Título do grupo salvo." : "Título do grupo removido.");
  });

  function setHoveredGroup(key: string | undefined): void {
    if (hoveredGroup === key) return;
    if (hoveredGroup) groupViews.get(hoveredGroup)?.marker?.removeAttribute("data-hovered");
    hoveredGroup = key;
    if (key) groupViews.get(key)?.marker?.setAttribute("data-hovered", "");
  }

  function groupAt(target: EventTarget | null): string | undefined {
    if (!(target instanceof Element) || !surface.contains(target)) return undefined;
    return target.closest<HTMLElement | SVGElement>("[data-preview-group]")?.dataset.previewGroup;
  }

  surface.addEventListener("pointerover", (event) => setHoveredGroup(groupAt(event.target)));
  surface.addEventListener("pointerout", (event) => setHoveredGroup(groupAt(event.relatedTarget)));

  function createGroup(key: string, namedGroup: boolean): GroupView {
    const shape = document.createElementNS(svgNamespace, "path");
    terrain.append(shape);
    if (!namedGroup) return { shape };

    shape.dataset.previewGroup = key;
    const marker = document.createElement("button");
    marker.className = "demo-group-marker";
    marker.type = "button";
    marker.dataset.previewGroup = key;
    marker.toggleAttribute("data-hovered", hoveredGroup === key);
    marker.addEventListener("click", () => editor.open(key, layout.titles.get(key) ?? ""));
    surface.append(marker);
    return { shape, marker };
  }

  function renderGroupMarker(marker: HTMLButtonElement, group: IconZone[], key: string): void {
    const title = layout.titles.get(key);
    marker.textContent = title ?? "+";
    marker.setAttribute("aria-label", title ? "Editar título do grupo: " + title : "Dar título ao grupo");
    marker.title = title ?? "Dar título ao grupo";
    marker.toggleAttribute("data-titled", Boolean(title));

    // Keep the title tethered to the top row, including diagonal arrangements.
    const top = Math.min(...group.map((zone) => zone.top));
    const topRow = group.filter((zone) => zone.top === top);
    const left = Math.min(...topRow.map((zone) => zone.left));
    const right = Math.max(...topRow.map((zone) => zone.right));
    const width = Math.min(250, Math.max(130, right - left + 44), size.width - 12);
    const center = Math.max(width / 2 + 6, Math.min(size.width - width / 2 - 6, (left + right) / 2));
    marker.style.left = center + "px";
    marker.style.top = Math.max(13, top + 2) + "px";
    marker.style.maxWidth = width + "px";
  }

  function closestFreeCell(item: Item, target: Point, candidates = grid): Point | undefined {
    let closest: Point | undefined;
    let bestDistance = Infinity;
    for (const cell of candidates) {
      if (items.some((other) => other !== item && other.cell === cell)) continue;
      const currentDistance = distance(cell, target);
      if (currentDistance >= bestDistance) continue;
      closest = cell;
      bestDistance = currentDistance;
    }
    return closest;
  }

  function placeIcons(): void {
    for (const item of items) item.cell = undefined;
    for (const item of items) {
      item.cell = closestFreeCell(item, {
        x: item.position.x * size.width,
        y: item.position.y * size.height,
      });
    }
  }

  function updateGrid(): void {
    const width = surface.clientWidth;
    const height = surface.clientHeight;
    if (!width || !height) return;
    // Width and height are fixed by the same CSS rule for every icon.
    const example = items.find(({ button }) => !button.hidden)?.button ?? items[0]?.button;
    if (!example) return;
    example.hidden = false;
    const nextIcon = { width: example.offsetWidth, height: example.offsetHeight };
    if (width === size.width && height === size.height
      && nextIcon.width === iconSize.width && nextIcon.height === iconSize.height) return;
    size = { width, height };
    iconSize = nextIcon;
    grid = makeGrid(size, iconSize);
    placeIcons();
  }

  function render(): void {
    frame = 0;
    if (!surface.clientWidth || !surface.clientHeight) return;
    updateGrid();
    const { width, height } = size;
    const zones: IconZone[] = [];
    for (const { id, button, cell } of items) {
      button.hidden = !cell;
      delete button.dataset.previewGroup;
      if (!cell) continue;

      button.style.left = cell.x + "px";
      button.style.top = cell.y + "px";
      const horizontal = iconSize.width / 2 + clearance;
      const vertical = iconSize.height / 2 + clearance;
      zones.push({
        iconId: id,
        rect: {
          left: cell.x - iconSize.width / 2, right: cell.x + iconSize.width / 2,
          top: cell.y - iconSize.height / 2, bottom: cell.y + iconSize.height / 2,
        },
        left: Math.max(2, cell.x - horizontal),
        top: Math.max(2, cell.y - vertical),
        right: Math.min(width - 2, cell.x + horizontal),
        bottom: Math.min(height - 2, cell.y + vertical),
      });
    }

    terrain.setAttribute("viewBox", "0 0 " + width + " " + height);
    const activeGroups = new Set<string>();
    const groups = groupZones(zones);
    if (terrainTheme) stone.update(terrainTheme, groups.map(group => group.map(zone => zone.rect)), width, height, clearance, animateStone, Boolean(surface.querySelector(".is-dragging")));
    for (const group of groups) {
      const key = group.map((zone) => zone.iconId).sort().join("|");
      activeGroups.add(key);
      const view = groupViews.get(key) ?? createGroup(key, group.length > 1);
      groupViews.set(key, view);
      view.shape.setAttribute("d", roundedPath(convexHull(group.flatMap((zone) => zoneCorners(zone, clearance)))));
      if (!view.marker) continue;
      renderGroupMarker(view.marker, group, key);
      for (const { iconId } of group) itemsById.get(iconId)!.button.dataset.previewGroup = key;
    }
    for (const [key, view] of groupViews) {
      if (activeGroups.has(key)) continue;
      view.shape.remove();
      view.marker?.remove();
      groupViews.delete(key);
    }
    if (hoveredGroup && !activeGroups.has(hoveredGroup)) setHoveredGroup(undefined);
  }

  function queueRender(): void {
    if (!frame) frame = window.requestAnimationFrame(render);
  }

  function move(item: Item, cell: Point | undefined): boolean {
    if (!cell || cell === item.cell) return false;
    item.cell = cell;
    item.position.x = cell.x / size.width;
    item.position.y = cell.y / size.height;
    queueRender();
    return true;
  }

  for (const item of items) {
    const { button } = item;
    let drag: { id: number; offsetX: number; offsetY: number; moved: boolean } | undefined;

    button.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || drag) return;
      const rect = button.getBoundingClientRect();
      drag = { id: event.pointerId, offsetX: event.clientX - (rect.left + rect.width / 2), offsetY: event.clientY - (rect.top + rect.height / 2), moved: false };
      button.setPointerCapture(event.pointerId);
      button.classList.add("is-dragging");
    });

    button.addEventListener("pointermove", (event) => {
      if (!drag || drag.id !== event.pointerId) return;
      const rect = surface.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      updateGrid();
      const pointer = {
        x: (event.clientX - rect.left - drag.offsetX) * size.width / rect.width,
        y: (event.clientY - rect.top - drag.offsetY) * size.height / rect.height,
      };
      if (move(item, closestFreeCell(item, pointer))) drag.moved = true;
    });

    button.addEventListener("lostpointercapture", () => {
      if (drag?.moved) saveLayout();
      drag = undefined;
      button.classList.remove("is-dragging");
    });

    button.addEventListener("keydown", (event) => {
      updateGrid();
      if (!item.cell) return;
      const { x, y } = item.cell;
      let candidates: Point[];
      switch (event.key) {
        case "ArrowLeft": candidates = grid.filter((cell) => cell.y === y && cell.x < x); break;
        case "ArrowRight": candidates = grid.filter((cell) => cell.y === y && cell.x > x); break;
        case "ArrowUp": candidates = grid.filter((cell) => cell.x === x && cell.y < y); break;
        case "ArrowDown": candidates = grid.filter((cell) => cell.x === x && cell.y > y); break;
        default: return;
      }
      event.preventDefault();
      if (move(item, closestFreeCell(item, item.cell, candidates))) saveLayout();
    });
  }

  const resize = new ResizeObserver(queueRender);
  resize.observe(surface);
  queueRender();

  return {
    setTerrainTheme(theme: PaintedScene | null, animate: boolean): void {
      if (theme === terrainTheme && animate === animateStone) return;
      terrainTheme = theme;
      animateStone = animate;
      if (!theme) stone.clear();
      else queueRender();
    },
    setClearance(value: number): void {
      clearance = value;
      queueRender();
    },
    reset(): boolean {
      for (const { position, home } of items) Object.assign(position, home);
      placeIcons();
      queueRender();
      return saveLayout();
    },
  };
}
