export type Point = { x: number; y: number };

const storageKey = "tokibi-desktop.preview.desktop-layout.v1";
export const groupTitleLimit = 48;

export function readDesktopLayout(iconIds: readonly string[]) {
  const positions = new Map<string, Point>();
  const titles = new Map<string, string>();
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return { positions, titles };
    const saved = JSON.parse(raw) as { positions?: Record<string, Point>; titles?: Record<string, unknown> };
    for (const id of iconIds) {
      const point = saved.positions?.[id];
      if (point && Number.isFinite(point.x) && Number.isFinite(point.y)
        && point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1) {
        positions.set(id, point);
      }
    }
    for (const [key, title] of Object.entries(saved.titles ?? {})) {
      // Only accept canonical sets of the known demo icons.
      const members = key.split("|");
      if (members.length < 2 || new Set(members).size !== members.length
        || members.some((id) => !iconIds.includes(id)) || members.sort().join("|") !== key) continue;
      if (typeof title === "string" && title.trim() && title.length <= groupTitleLimit) {
        titles.set(key, title.trim());
      }
    }
  } catch {
    // Missing or invalid local data leaves the example layout usable.
  }
  return { positions, titles };
}

export function saveDesktopLayout(positions: Map<string, Point>, titles: Map<string, string>): boolean {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify({
      positions: Object.fromEntries(positions),
      titles: Object.fromEntries(titles),
    }));
    return true;
  } catch {
    return false;
  }
}
