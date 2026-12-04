// Local favourites: starred tools, stored in the browser only (no
// account, no server). Used by the homepage "Most used" / favourites rows.
import type { ToolSlug } from "./site";

const KEY = "pth-favourites-v1";

export function loadFavourites(): ToolSlug[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed.filter((s) => typeof s === "string") as ToolSlug[]) : [];
  } catch {
    return [];
  }
}

export function toggleFavourite(slug: ToolSlug): ToolSlug[] {
  const cur = loadFavourites();
  const next = cur.includes(slug) ? cur.filter((s) => s !== slug) : [...cur, slug];
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage full/blocked — favourites just don't persist */
  }
  return next;
}
