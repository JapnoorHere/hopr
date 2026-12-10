/** Enter, Ctrl+C, Ctrl+D, Ctrl+U: the line is gone. */
const ENDS = new Set(["\r", "\n", "\u0003", "\u0004", "\u0015"]);
const RUBOUT = new Set(["\u007f", "\b"]);

const isControl = (c: string) => c < " " || c === "\u007f";

/**
 * The line as it was typed since the last Enter. On a slow connection Enter can come before the
 * server has echoed the line, so the screen alone doesn't tell what is about to run.
 */
export class TypedLine {
  #text = "";
  /** False once a key was used that only the shell understands (arrows, Tab, Ctrl+R). */
  #known = true;

  /** Take in what goes to the shell. */
  add(data: string) {
    if (ENDS.has(data.at(-1) ?? "")) this.clear();
    else if ([...data].every((c) => RUBOUT.has(c)))
      this.#text = [...this.#text].slice(0, -data.length).join("");
    else if ([...data].some(isControl)) this.#known = false;
    else this.#text += data;
  }

  clear() {
    this.#text = "";
    this.#known = true;
  }

  /** What was typed, or "" when it can't be told. */
  get text(): string {
    return this.#known ? this.#text.trim() : "";
  }
}
