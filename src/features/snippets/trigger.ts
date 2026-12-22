/**
 * Notices `;;` typed at the start of a command line, which opens the snippet picker. Only
 * there: in the middle of a line `;;` is shell syntax (`case`).
 */

/** Sent by the terminal itself, not typed: cursor and focus reports, answers to queries. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: these are escape sequences
const REPLY = /^\x1b(?:\[[?>]?[\d;]*[Rcn]|\[[IO]|\]|P)/;

export class SnippetTrigger {
  /** Nothing has been typed on this line yet. */
  #empty = true;
  /** The line is a single `;` so far. */
  #first = false;

  /** Takes what was typed; true when it is the second `;`, which then waits for the picker. */
  typed(data: string): boolean {
    if (REPLY.test(data)) return false;
    if (data === ";" && this.#first) {
      this.#first = false;
      return true;
    }
    const undone = this.#first && data === "\x7f";
    this.#first = data === ";" && this.#empty;
    // Enter, Ctrl+C and Ctrl+U all leave an empty line.
    // biome-ignore lint/suspicious/noControlCharactersInRegex: control keys
    this.#empty = undone || /[\r\n\x03\x15]$/.test(data);
    return false;
  }

  /** The `;` was taken back: the line is empty again. */
  cleared() {
    this.#empty = true;
    this.#first = false;
  }
}
