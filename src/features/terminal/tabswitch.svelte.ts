/**
 * Ctrl+Tab. While Ctrl stays down, the open terminals are on screen with where you are and where
 * you are going; letting go goes there. A short press goes straight to the next one and only says
 * so. The keys are whatever the shortcut is set to: what counts is what is held with it.
 */
import { shell } from "$features/shell/shell.state.svelte";
import { shortcuts } from "$lib/shortcuts";
import { prefs } from "./prefs.svelte";
import { sessions, type Tab } from "./session.svelte";

/** Held this long, the list shows. Shorter is a press that knows where it goes. */
const SHOW_MS = 130;
/** How long a short press says where it went. */
const SAID_MS = 1100;

type Held = "ctrlKey" | "metaKey" | "altKey";
const HELD: Held[] = ["ctrlKey", "metaKey", "altKey"];

class TabSwitch {
  /** The terminals to choose from while the keys are held. */
  list = $state.raw<Tab[] | null>(null);
  index = $state(0);
  /** The list is on screen. */
  shown = $state(false);
  /** The terminal it started at; null from a page or the servers. */
  from = $state.raw<Tab | null>(null);
  /** What a short press did. */
  said = $state.raw<{ from: Tab | null; to: Tab; id: number } | null>(null);

  /** The keys held with the one pressed last. */
  #down: Held[] = [];
  #held: Held[] = [];
  #showing: ReturnType<typeof setTimeout> | undefined;
  #saying: ReturnType<typeof setTimeout> | undefined;
  #count = 0;

  get to(): Tab | null {
    return this.list?.[this.index] ?? null;
  }

  /** The shortcut was used (or picked from a list of commands, with nothing held). */
  step(by: 1 | -1) {
    if (this.list) {
      this.move(by);
      return;
    }
    const held = this.#down;
    // With nothing to let go of each press is a whole one: by use it would only swing between two.
    const order = prefs.current.tabOrder === "recent" && held.length > 0 ? "recent" : "list";
    const list = order === "recent" ? sessions.byUse : sessions.sessionTabs;
    // A page lies over the terminal: going to that one is a move too.
    const from = shell.page ? null : sessions.activeTab;
    if (list.length === 0 || (list.length === 1 && from)) return;
    const at = from ? list.indexOf(from) : -1;
    this.from = from;
    this.index = at === -1 ? (by > 0 ? 0 : list.length - 1) : wrap(at + by, list.length);
    this.list = list;
    this.#held = held;
    this.#hush();
    if (held.length === 0) this.go();
    else this.#showing = setTimeout(() => (this.shown = true), SHOW_MS);
  }

  move(by: number) {
    if (!this.list) return;
    this.index = wrap(this.index + by, this.list.length);
    // Going on is choosing: no reason to wait for the list.
    this.shown = true;
  }

  /** Go to the chosen one. */
  go() {
    const { to, from, shown } = this;
    this.cancel();
    if (!to || !sessions.tabs.includes(to)) return;
    shell.leavePage();
    sessions.activate(to.key);
    if (shown || to === from) return;
    this.said = { from, to, id: ++this.#count };
    this.#saying = setTimeout(() => (this.said = null), SAID_MS);
  }

  /** Stay where you were. */
  cancel() {
    clearTimeout(this.#showing);
    this.list = null;
    this.shown = false;
    this.#held = [];
  }

  #hush() {
    clearTimeout(this.#saying);
    this.said = null;
  }

  /** A terminal closed or moved away meanwhile. */
  #settle() {
    const to = this.to;
    const left = this.list?.filter((t) => sessions.tabs.includes(t)) ?? [];
    if (left.length === this.list?.length) return;
    if (left.length === 0) {
      this.cancel();
      return;
    }
    const at = to ? left.indexOf(to) : -1;
    this.list = left;
    this.index = at === -1 ? Math.min(this.index, left.length - 1) : at;
  }

  /** Every key, before anything else gets it. True when it was for the switcher. */
  key(e: KeyboardEvent): boolean {
    if (e.type === "keydown") this.#down = HELD.filter((k) => e[k]);
    if (!this.list) return false;
    this.#settle();
    if (!this.list) return false;
    // Let go: also when that was missed and only shows in the next key.
    if (!this.#holds(e)) {
      this.go();
      return e.type === "keyup";
    }
    if (e.type !== "keydown") return true;
    const command = shortcuts.find(e)?.id;
    if (command === "tab.next") this.move(1);
    else if (command === "tab.prev") this.move(-1);
    else if (e.key === "ArrowDown" || e.key === "ArrowRight") this.move(1);
    else if (e.key === "ArrowUp" || e.key === "ArrowLeft") this.move(-1);
    else if (e.key === "Home") this.move(-this.index);
    else if (e.key === "End") this.move(this.list.length - 1 - this.index);
    else if (e.key === "Enter") this.go();
    else if (e.key === "Escape") this.cancel();
    return true;
  }

  /** The pointer moved: shows too when the keys were let go of unseen. */
  pointer(e: MouseEvent) {
    if (this.list && !this.#holds(e)) this.go();
  }

  #holds(e: KeyboardEvent | MouseEvent): boolean {
    return this.#held.every((k) => e[k]);
  }
}

const wrap = (i: number, n: number) => ((i % n) + n) % n;

export const tabSwitch = new TabSwitch();
