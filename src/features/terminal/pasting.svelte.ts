/**
 * What goes between the clipboard and a terminal, and what waits for a yes first: several lines
 * about to be pasted, or a server that wants to fill the clipboard.
 */
import type { Terminal } from "@xterm/xterm";
import { readClipboard } from "$lib/clipboard";
import { checkPaste } from "./paste";
import { decodeOsc52 } from "./prefs";
import { prefs } from "./prefs.svelte";
import type { TerminalSession } from "./terminal-session.svelte";

export class Pasting {
  /** Lines waiting to be pasted. */
  text = $state.raw<{ text: string; lines: number } | null>(null);
  /** Text a server wants on the clipboard. */
  offered = $state<string | null>(null);
  readonly #term: () => Terminal | null;
  readonly #session: () => TerminalSession;

  constructor(term: () => Terminal | null, session: () => TerminalSession) {
    this.#term = term;
    this.#session = session;
  }

  /** Whether pasting this needs a yes: several lines would each run, unless the program said
   *  it tells pasted text from typed text (bracketed paste). */
  #asks(text: string): boolean {
    const check = checkPaste(text);
    const safe = this.#term()?.modes.bracketedPasteMode && this.#session().environment !== "prod";
    if (!check.confirm || !prefs.current.confirmPaste || safe) return false;
    this.text = { text, lines: check.lines };
    return true;
  }

  /** Paste event on the way to xterm, which has its own handler. */
  guard = (e: ClipboardEvent) => {
    if (!this.#asks(e.clipboardData?.getData("text/plain") ?? "")) return;
    e.preventDefault();
    e.stopPropagation();
  };

  async fromClipboard() {
    const text = await readClipboard();
    if (text && !this.#asks(text)) this.#term()?.paste(text);
  }

  answer = (yes: boolean) => {
    const waiting = this.text;
    this.text = null;
    if (yes && waiting) this.#term()?.paste(waiting.text);
    this.#term()?.focus();
  };

  /** OSC 52: a program on the server asks to set the clipboard (T16). */
  offer(data: string) {
    const text = decodeOsc52(data);
    const policy = prefs.current.osc52;
    if (text === null || policy === "deny") return;
    if (policy === "allow") void navigator.clipboard.writeText(text);
    else this.offered = text;
  }

  answerOffer = (yes: boolean) => {
    const text = this.offered;
    this.offered = null;
    if (yes && text) void navigator.clipboard.writeText(text);
    this.#term()?.focus();
  };
}
