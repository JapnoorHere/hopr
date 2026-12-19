/** What was searched for, newest first. Kept in memory for this window only: what people look
 *  for in server output (tokens, names) shouldn't end up on disk. */
import { type FindOptions, patternFor } from "./fast-search";

const MAX_RECENT = 30;
let recent: string[] = [];

export function rememberSearch(query: string) {
  const q = query.trim();
  if (q.length < 2) return;
  recent = [q, ...recent.filter((r) => r !== q)].slice(0, MAX_RECENT);
}

/** Steps through the recent searches as Up and Down are pressed, back to what was typed. */
export class RecentWalk {
  #at = -1;
  #typed = "";

  /** The text to show, or null when there is nothing further that way. */
  step(dir: 1 | -1, current: string): string | null {
    if (this.#at < 0) this.#typed = current;
    const list = recent.filter((r) => r !== this.#typed);
    const next = this.#at + dir;
    if (next < -1 || next >= list.length) return null;
    this.#at = next;
    return next < 0 ? this.#typed : (list[next] ?? null);
  }

  /** Typing starts over. */
  reset() {
    this.#at = -1;
  }
}

/** Matches in plain text. Throws on an unfinished regular expression. */
export function countMatches(text: string, query: string, opts: FindOptions): number {
  if (!query) return 0;
  const pattern = patternFor(query, opts);
  let n = 0;
  for (const line of text.split("\n")) {
    pattern.lastIndex = 0;
    for (let m = pattern.exec(line); m; m = pattern.exec(line)) {
      if (m[0].length === 0) pattern.lastIndex++;
      else n++;
    }
  }
  return n;
}
