/** One folder on screen: where it is, its files, what is selected, and where you have been. */
import { readText, writeText } from "$lib/storage";
import { filterEntries, type SortKey, sortEntries } from "./format";
import type { FileRow } from "./rows";

export type Read = { ok: true; rows: FileRow[] } | { ok: false; message: string };

/** A name being typed in the list: for something new, or for a file that has one. */
export type Naming = { kind: "folder" | "file" } | { kind: "rename"; path: string };

const HIDDEN = "hopsh.files.hidden";
/** How long typed letters add up while jumping to a file. */
const TYPING = 700;

export abstract class Pane {
  abstract readonly side: "local" | "remote";
  cwd = $state("");
  rows = $state.raw<FileRow[]>([]);
  loading = $state(false);
  error = $state<string | null>(null);
  selected = $state.raw<string[]>([]);
  /** Where the keyboard is. */
  cursor = $state<string | null>(null);
  filter = $state("");
  showHidden = $state(readText(HIDDEN) === "1");
  sortKey = $state<SortKey>("name");
  sortAsc = $state(true);
  naming = $state<Naming | null>(null);
  #back = $state.raw<string[]>([]);
  #forward = $state.raw<string[]>([]);
  /** The other end of a Shift selection. */
  #anchor: string | null = null;
  #typed = { text: "", at: 0 };
  /** Only the last folder asked for is shown. */
  #ask = 0;
  /** Another folder is being opened. */
  #going = false;

  /** Show just these (what differs from the other pane). */
  only = $state.raw<ReadonlySet<string> | null>(null);

  readonly shown = $derived(
    sortEntries(
      filterEntries(this.rows, this.showHidden, this.filter).filter(
        (r) => !this.only || this.only.has(r.path),
      ),
      this.sortKey,
      this.sortAsc,
    ),
  );
  readonly chosen = $derived(this.shown.filter((r) => this.selected.includes(r.path)));

  protected abstract read(path: string): Promise<Read>;
  abstract parent(path: string): string | null;

  get canBack() {
    return this.#back.length > 0;
  }
  get canForward() {
    return this.#forward.length > 0;
  }

  /** Forget everything: another host. */
  protected reset() {
    this.#ask++;
    this.cwd = "";
    this.#going = false;
    this.loading = false;
    this.rows = [];
    this.#back = [];
    this.#forward = [];
    this.#clear();
  }

  #clear() {
    this.selected = [];
    this.cursor = null;
    this.#anchor = null;
    this.filter = "";
    this.naming = null;
  }

  async #load(path: string): Promise<boolean> {
    const ask = ++this.#ask;
    this.loading = true;
    this.#going = path !== this.cwd;
    const res = await this.read(path);
    if (ask !== this.#ask) return false;
    this.loading = false;
    this.#going = false;
    if (!res.ok) {
      this.error = res.message;
      return false;
    }
    this.error = null;
    const moved = path !== this.cwd;
    this.rows = res.rows;
    if (moved) {
      this.cwd = path;
      this.#clear();
    } else {
      const there = new Set(res.rows.map((r) => r.path));
      this.selected = this.selected.filter((p) => there.has(p));
      if (this.cursor && !there.has(this.cursor)) this.cursor = null;
    }
    return true;
  }

  async go(path: string): Promise<boolean> {
    const from = this.cwd;
    if (!(await this.#load(path))) return false;
    if (from && from !== path) {
      this.#back = [...this.#back, from].slice(-50);
      this.#forward = [];
      // Going up: the folder you came out of is where you are.
      if (this.parent(from) === path) this.#at(from);
    }
    return true;
  }

  /** Read this folder again, unless another one is on its way. */
  async refresh(): Promise<boolean> {
    if (this.#going) return false;
    return this.#load(this.cwd);
  }

  async up() {
    const to = this.parent(this.cwd);
    if (to) await this.go(to);
  }

  async back() {
    const to = this.#back.at(-1);
    const from = this.cwd;
    if (to === undefined || !(await this.#load(to))) return;
    this.#back = this.#back.slice(0, -1);
    this.#forward = [...this.#forward, from];
    this.#at(from);
  }

  async forward() {
    const to = this.#forward.at(-1);
    const from = this.cwd;
    if (to === undefined || !(await this.#load(to))) return;
    this.#forward = this.#forward.slice(0, -1);
    this.#back = [...this.#back, from];
  }

  /** Put an error away: the folder before it is still there. */
  dismiss() {
    this.error = null;
  }

  setHidden(on: boolean) {
    this.showHidden = on;
    writeText(HIDDEN, on ? "1" : "0");
  }

  sortBy(key: SortKey) {
    if (this.sortKey === key) this.sortAsc = !this.sortAsc;
    else {
      this.sortKey = key;
      // Newest and largest are what people look for.
      this.sortAsc = key === "name" || key === "access";
    }
  }

  #at(path: string) {
    if (!this.rows.some((r) => r.path === path)) return;
    this.cursor = path;
    this.#anchor = path;
    this.selected = [path];
  }

  /** Everything from the anchor to `path`. */
  #range(path: string): string[] {
    const list = this.shown;
    const a = list.findIndex((r) => r.path === this.#anchor);
    const b = list.findIndex((r) => r.path === path);
    if (a < 0 || b < 0) return [path];
    return list.slice(Math.min(a, b), Math.max(a, b) + 1).map((r) => r.path);
  }

  /** A click, with the keys held: Ctrl adds or removes one, Shift takes the range. */
  click(path: string, keys: { ctrl: boolean; shift: boolean }) {
    this.cursor = path;
    if (keys.shift && this.#anchor) {
      const range = this.#range(path);
      this.selected = keys.ctrl ? [...new Set([...this.selected, ...range])] : range;
      return;
    }
    this.#anchor = path;
    if (!keys.ctrl) this.selected = [path];
    else if (this.selected.includes(path)) this.selected = this.selected.filter((p) => p !== path);
    else this.selected = [...this.selected, path];
  }

  /** Move the cursor by `step` rows (or to either end); Shift selects along the way, Ctrl only moves. */
  move(step: number, keys: { ctrl: boolean; shift: boolean }) {
    const list = this.shown;
    if (!list.length) return;
    const i = list.findIndex((r) => r.path === this.cursor);
    const at = i < 0 ? (step > 0 ? 0 : list.length - 1) : i + step;
    const next = list[Math.max(0, Math.min(list.length - 1, at))];
    if (!next) return;
    if (keys.ctrl && !keys.shift) this.cursor = next.path;
    else this.click(next.path, { ctrl: false, shift: keys.shift });
  }

  selectAll() {
    this.selected = this.shown.map((r) => r.path);
  }

  clearSelection() {
    this.selected = [];
  }

  /** Letters typed in the list jump to the first name that starts with them. */
  jump(letter: string, now = Date.now()) {
    const fresh = now - this.#typed.at > TYPING;
    const text = (fresh ? "" : this.#typed.text) + letter.toLowerCase();
    this.#typed = { text, at: now };
    const list = this.shown;
    const from = list.findIndex((r) => r.path === this.cursor);
    // The same letter again goes to the next one that starts with it.
    const same = [...text].every((c) => c === text[0]);
    const want = same ? (text[0] ?? "") : text;
    const start = same ? from + 1 : Math.max(0, from);
    const order = [...list.slice(start), ...list.slice(0, start)];
    const hit = order.find((r) => r.name.toLowerCase().startsWith(want));
    if (hit) this.click(hit.path, { ctrl: false, shift: false });
  }
}
