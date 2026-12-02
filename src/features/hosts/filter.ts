import type { Environment, Group, Host, PingResult } from "$lib/ipc";

/**
 * Match hosts against a search query. Words are ANDed; each word matches label, hostname,
 * user or tag (case-insensitive). `tag:x`, `env:prod` and `user:x` narrow to one field.
 */
export function matchesQuery(host: Host, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return words.every((w) => {
    const [key = "", value = ""] = w.includes(":") ? w.split(":", 2) : ["", w];
    switch (key) {
      case "tag":
        return host.tags.some((t) => t.includes(value));
      case "env":
        return host.environment.startsWith(value);
      case "user":
        return host.username.toLowerCase().includes(value);
      default:
        return [host.label, `${host.username}@${host.hostname}:${host.port}`, ...host.tags].some(
          (f) => f.toLowerCase().includes(w),
        );
    }
  });
}

/**
 * Split `text` into pieces that do and don't match the plain words of a search query
 * (`tag:`, `env:` and `user:` words aren't about this text), for highlighting.
 */
export function highlight(text: string, query: string): { text: string; hit: boolean }[] {
  const words = query
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w && !w.includes(":"));
  const lower = text.toLowerCase();
  const marks: [number, number][] = [];
  for (const w of words) {
    for (let at = lower.indexOf(w); at >= 0; at = lower.indexOf(w, at + w.length)) {
      marks.push([at, at + w.length]);
    }
  }
  if (marks.length === 0) return [{ text, hit: false }];
  marks.sort((x, y) => x[0] - y[0]);
  const merged: [number, number][] = [];
  for (const m of marks) {
    const last = merged.at(-1);
    if (last && m[0] <= last[1]) last[1] = Math.max(last[1], m[1]);
    else merged.push([m[0], m[1]]);
  }
  const out: { text: string; hit: boolean }[] = [];
  let pos = 0;
  for (const [from, to] of merged) {
    if (from > pos) out.push({ text: text.slice(pos, from), hit: false });
    out.push({ text: text.slice(from, to), hit: true });
    pos = to;
  }
  if (pos < text.length) out.push({ text: text.slice(pos), hit: false });
  return out;
}

/** Filter chips: `fav`, `prod`, `online` and `tag:<name>`. Several narrow together. */
export type HostFilter = "fav" | "prod" | "online" | `tag:${string}`;

export type Reach = Record<string, PingResult>;

export function passes(h: Host, filters: Iterable<string>, reach: Reach): boolean {
  for (const f of filters) {
    if (f === "fav" && !h.favorite) return false;
    if (f === "prod" && h.environment !== "prod") return false;
    if (f === "online" && reach[h.id]?.status !== "reachable") return false;
    if (f.startsWith("tag:") && !h.tags.includes(f.slice(4))) return false;
  }
  return true;
}

export interface FilterChip {
  id: HostFilter;
  label: string;
  count: number;
}

/** The chips worth showing: only what some host has, tags by how often they are used. */
export function filterChips(hosts: Host[], reach: Reach): FilterChip[] {
  const tags = new Map<string, number>();
  for (const h of hosts) for (const t of h.tags) tags.set(t, (tags.get(t) ?? 0) + 1);
  const count = (f: HostFilter) => hosts.filter((h) => passes(h, [f], reach)).length;
  const chips: FilterChip[] = [
    { id: "fav", label: "Favourites", count: count("fav") },
    { id: "prod", label: "Production", count: count("prod") },
    { id: "online", label: "Online", count: count("online") },
    ...[...tags]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([t, n]): FilterChip => ({ id: `tag:${t}`, label: t, count: n })),
  ];
  return chips.filter((c) => c.count > 0);
}

export type HostSort = "name" | "recent" | "latency";

const byName = (a: Host, b: Host) =>
  a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: "base" });

export function sortHosts(hosts: Host[], sort: HostSort, reach: Reach): Host[] {
  const list = [...hosts];
  if (sort === "recent") {
    return list.sort(
      (a, b) => (b.lastConnectedAt ?? "").localeCompare(a.lastConnectedAt ?? "") || byName(a, b),
    );
  }
  if (sort === "latency") {
    const ms = (h: Host) => reach[h.id]?.ms ?? Number.POSITIVE_INFINITY;
    return list.sort((a, b) => (ms(a) === ms(b) ? byName(a, b) : ms(a) - ms(b)));
  }
  return list.sort(byName);
}

export const ENVIRONMENTS: Record<Environment, string> = {
  none: "None",
  dev: "Development",
  staging: "Staging",
  prod: "Production",
};

export interface HostSection {
  id: string;
  title: string;
  hosts: Host[];
}

const RECENT_COUNT = 5;

/**
 * Favourites, Recent, then one section per group, then ungrouped. Empty sections are dropped,
 * except a group with no hosts yet, which has to be there to be filled.
 */
export function sectionHosts(
  hosts: Host[],
  groups: Group[],
  query: string,
  showRecentHosts = false,
  /** Only some hosts are shown (filters): groups left empty by that aren't listed. */
  narrowed = false,
): HostSection[] {
  const visible = hosts.filter((h) => matchesQuery(h, query));
  if (query.trim()) {
    return visible.length ? [{ id: "results", title: "Results", hosts: visible }] : [];
  }

  const recent = showRecentHosts
    ? visible
        .filter((h) => h.lastConnectedAt)
        .sort((a, b) => (b.lastConnectedAt ?? "").localeCompare(a.lastConnectedAt ?? ""))
        .slice(0, RECENT_COUNT)
    : [];
  const sections: HostSection[] = [
    { id: "favorites", title: "Favourites", hosts: visible.filter((h) => h.favorite) },
    { id: "recent", title: "Recent", hosts: recent },
    ...groups.map((g) => ({
      id: g.id,
      title: g.name,
      hosts: visible.filter((h) => h.groupId === g.id),
    })),
    {
      id: "ungrouped",
      title: groups.length ? "Other servers" : "All servers",
      hosts: visible.filter((h) => !h.groupId || !groups.some((g) => g.id === h.groupId)),
    },
  ];
  const isGroup = (id: string) => groups.some((g) => g.id === id);
  return sections.filter((s) => s.hosts.length > 0 || (!narrowed && isGroup(s.id)));
}
