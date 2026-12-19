/** What you set for each shell on this computer: where it starts, what it runs first, its
 *  colours, whether menus list it, and which one opens by default. Kept on this device. */
import { isThemeId, type ThemeId } from "$lib/design/themes";
import type { ShellProfile } from "$lib/ipc";
import { readJson, writeJson } from "$lib/storage";

const KEY = "hopr.shells";

export interface ShellOptions {
  /** Folder new terminals start in ("" = your home folder). */
  cwd: string;
  /** Typed once when a new terminal opens. */
  command: string;
  /** Its own theme (null = the app's). */
  theme: ThemeId | null;
  /** Left out of menus. */
  hidden: boolean;
}

interface Saved {
  first: string | null;
  shells: Record<string, ShellOptions>;
}

const NONE: ShellOptions = { cwd: "", command: "", theme: null, hidden: false };

const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

export function parseShells(raw: unknown): Saved {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const list = (r.shells && typeof r.shells === "object" ? r.shells : {}) as Record<
    string,
    Partial<ShellOptions> | null
  >;
  return {
    first: typeof r.first === "string" ? r.first : null,
    shells: Object.fromEntries(
      Object.entries(list).map(([id, o]) => [
        id,
        {
          cwd: text(o?.cwd, 500),
          // One line: a line break would run the rest as a second command.
          command: text(o?.command, 1000).replace(/[\r\n]+/g, " "),
          theme: isThemeId(o?.theme) ? o.theme : null,
          hidden: o?.hidden === true,
        },
      ]),
    ),
  };
}

class ShellOptionsStore {
  #saved = $state<Saved>(readJson(KEY, parseShells, { first: null, shells: {} }));

  of(id: string): ShellOptions {
    return this.#saved.shells[id] ?? NONE;
  }

  /** The shell a new local terminal opens (null = the best one found). */
  get first(): string | null {
    return this.#saved.first;
  }

  update(id: string, patch: Partial<ShellOptions>) {
    this.#save({
      ...this.#saved,
      shells: { ...this.#saved.shells, [id]: { ...this.of(id), ...patch } },
    });
  }

  setFirst(id: string) {
    this.#save({ ...this.#saved, first: id });
  }

  /** The shells to offer, the default one first. If all are hidden, all are shown. */
  arrange(found: ShellProfile[]): ShellProfile[] {
    const visible = found.filter((s) => !this.of(s.id).hidden || s.id === this.first);
    const list = visible.length ? visible : found;
    const first = list.find((s) => s.id === this.first);
    return first ? [first, ...list.filter((s) => s !== first)] : list;
  }

  #save(next: Saved) {
    this.#saved = next;
    writeJson(KEY, next);
  }
}

export const shellOptions = new ShellOptionsStore();
