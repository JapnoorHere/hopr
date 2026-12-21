/** Matching and grouping palette results. The best match is always first, whatever its section. */
import { fuzzy } from "$lib/fuzzy";

export interface Rankable {
  id: string;
  section: string;
  title: string;
  /** Shown on the right, and searched as a whole word or part of one. */
  detail?: string;
  /** Searched, not shown (tags, other names). */
  words?: string;
}

export interface Section<T> {
  name: string;
  items: T[];
}

const START = /[\s\-_./@:(]/;

/** How well `item` fits, or null. Titles match loosely ("spr" finds "Split pane right"). */
export function relevance(query: string, item: Rankable): number | null {
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  const title = item.title.toLowerCase();
  const at = title.indexOf(q);
  if (at === 0) return 60 - title.length * 0.05;
  if (at > 0) return (START.test(title[at - 1] ?? "") ? 45 : 30) - title.length * 0.05;
  const rest = `${item.detail ?? ""} ${item.words ?? ""}`.toLowerCase();
  // Every word somewhere: "web prod" finds web-01 tagged prod.
  const parts = q.split(/\s+/);
  if (parts.every((p) => title.includes(p) || rest.includes(p))) {
    return parts.some((p) => title.includes(p)) ? 28 : 18;
  }
  const loose = fuzzy(q, title);
  // Scattered letters are noise: ask for word starts or runs.
  return loose && loose.score >= q.length * 2.4 ? loose.score * 0.5 : null;
}

/** Sections ordered by their best item; each keeps its `limit` best. */
export function rank<T extends Rankable>(
  query: string,
  items: T[],
  bonus: (id: string) => number,
  limit = 8,
): Section<T>[] {
  const scored = items
    .flatMap((it) => {
      const s = relevance(query, it);
      return s === null ? [] : [{ it, s: s + Math.min(10, bonus(it.id) * 0.5) }];
    })
    .sort((a, b) => b.s - a.s);
  const out = new Map<string, T[]>();
  for (const { it } of scored) {
    const list = out.get(it.section) ?? [];
    if (list.length < limit) list.push(it);
    out.set(it.section, list);
  }
  return [...out].map(([name, list]) => ({ name, items: list }));
}
