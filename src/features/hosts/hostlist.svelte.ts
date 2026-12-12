/** How the Hosts page is showing its list: layout, order, filters, folded groups, details. */
import { SvelteSet } from "svelte/reactivity";
import { readJson, readText, scoped, writeJson, writeText } from "$lib/storage";
import type { HostFilter, HostSort } from "./filter";

export type HostView = "list" | "grid";

const VIEW = "hopsh.hosts.view";
const SORT = "hopsh.hosts.sort";
const FOLDED = "hopsh.hosts.folded";
const SORTS: readonly string[] = ["name", "recent", "latency"];

const strings = (raw: unknown): string[] =>
  Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];

class HostList {
  view = $state<HostView>(readText(scoped(VIEW)) === "grid" ? "grid" : "list");
  sort = $state<HostSort>("name");
  /** Chips that are on. Kept while Hopsh runs, not across restarts. */
  readonly filters = new SvelteSet<HostFilter>();
  readonly folded = new SvelteSet<string>(readJson(scoped(FOLDED), strings, []));
  /** The host whose details are open. */
  viewing = $state<string | null>(null);
  /** The host last clicked: highlighted at once, its details follow. */
  current = $state<string | null>(null);
  #opening: ReturnType<typeof setTimeout> | undefined;
  /** A group just made, whose name is being typed. */
  naming = $state<string | null>(null);

  constructor() {
    const saved = readText(scoped(SORT)) ?? "";
    if (SORTS.includes(saved)) this.sort = saved as HostSort;
  }

  /**
   * Highlight a host and show its details. The panel waits out a double-click before it first
   * opens: it would slide under the pointer and take the second click.
   */
  select(id: string, wait: boolean) {
    this.current = id;
    clearTimeout(this.#opening);
    if (this.viewing || !wait) this.viewing = id;
    else this.#opening = setTimeout(() => (this.viewing = id), 260);
  }

  /** A double-click connected instead. */
  cancelOpen() {
    clearTimeout(this.#opening);
  }

  setView(v: HostView) {
    this.view = v;
    writeText(scoped(VIEW), v);
  }

  setSort(s: HostSort) {
    this.sort = s;
    writeText(scoped(SORT), s);
  }

  toggleFilter(f: HostFilter) {
    if (!this.filters.delete(f)) this.filters.add(f);
  }

  fold(id: string) {
    if (!this.folded.delete(id)) this.folded.add(id);
    writeJson(scoped(FOLDED), [...this.folded]);
  }
}

export const hostlist = new HostList();
