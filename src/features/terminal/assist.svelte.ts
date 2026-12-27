/**
 * Help at the prompt: the rest of the command as dim text (→ takes it), a question before a
 * dangerous command runs on production, and the command that helps after one failed.
 */
import type { Terminal } from "@xterm/xterm";
import { broadcast } from "$features/broadcast/broadcast.svelte";
import { memory } from "$features/history/memory.svelte";
import { ownKeys } from "$lib/platform";
import { matches } from "$lib/shortcuts";
import { readText, writeText } from "$lib/storage";
import { afterPrompt, danger } from "./danger";
import { firstWord, ghost } from "./ghost";
import { GhostText } from "./ghosttext";
import type { ShellIntegration } from "./integration";
import { prefs } from "./prefs.svelte";
import type { TerminalSession } from "./terminal-session.svelte";
import { TypedLine } from "./typed";

/** How often a suggestion was taken: the key is shown until it is known. */
const TAKEN_KEY = "hopsh.suggest.taken";
const LEARNED = 3;

export interface Held {
  command: string;
  /** What it would do ("deletes files for good"). */
  what: string;
  /** Where: the production hosts it would reach. */
  hosts: string[];
}

export class Assist {
  /** Enter was pressed on something hard to take back; it waits for an answer. */
  held = $state<Held | null>(null);
  readonly #t: Terminal;
  readonly #shell: ShellIntegration;
  readonly #session: TerminalSession;
  readonly #ghost: GhostText;
  #taken = Number(readText(TAKEN_KEY)) || 0;
  #sure = false;
  readonly #typed = new TypedLine();
  #run: (() => void) | null = null;

  constructor(t: Terminal, shell: ShellIntegration, session: TerminalSession) {
    this.#t = t;
    this.#shell = shell;
    this.#session = session;
    this.#ghost = new GhostText(
      t,
      () => (prefs.current.suggest ? shell.typing() : null),
      (line) => ghost(line, session.cwd, memory.known(session)),
      () => (this.#taken < LEARNED ? "→" : ""),
    );
  }

  /** The setting changed. */
  refresh() {
    this.#ghost.update();
  }

  /** → or End takes the suggestion, Ctrl+→ (⌥→ on a Mac) its next word. At the end of a line these keys do
   *  nothing in a shell, so nothing is lost. True: the key is used up. */
  key(e: KeyboardEvent): boolean {
    if (!this.#ghost.rest || e.type !== "keydown" || e.shiftKey || e.metaKey) return false;
    const word = matches(e, ownKeys("Ctrl+ArrowRight"));
    if (!word && (e.ctrlKey || e.altKey || (e.key !== "ArrowRight" && e.key !== "End")))
      return false;
    const text = word ? firstWord(this.#ghost.rest) : this.#ghost.rest;
    this.#ghost.hide();
    if (this.#taken < LEARNED) writeText(TAKEN_KEY, String(++this.#taken));
    this.#t.input(text);
    return true;
  }

  /** Before `typed` is sent. True: it is held back until `answer`. */
  holds(typed: string): boolean {
    const early = this.#typed.text;
    if (typed !== "\r" || this.#sure || this.#t.buffer.active.type === "alternate") {
      this.#typed.add(typed);
      return false;
    }
    const line = this.#shell.line();
    const shown = line.exact ? line.text.trim() : afterPrompt(line.text);
    const go = () => {
      this.#sure = true;
      this.#t.input("\r");
      this.#sure = false;
    };
    // The screen first; then what was typed but isn't echoed yet.
    if (this.asks(shown, go) || (early !== shown && this.asks(early, go))) return true;
    this.#typed.clear();
    return false;
  }

  /** Before `command` runs. True: production is in reach and it is hard to take back, so
   *  `run` waits for the answer. */
  asks(command: string, run: () => void): boolean {
    if (!prefs.current.guardProduction) return false;
    const hosts = broadcast.reaches(this.#session).filter((s) => s.environment === "prod");
    const what = hosts.length ? danger(command) : null;
    if (!what) return false;
    this.#run = run;
    this.held = { command, what, hosts: hosts.map((s) => s.label) };
    return true;
  }

  /** Run it after all, or leave it on the line to change. */
  answer(run: boolean) {
    this.held = null;
    if (run) this.#run?.();
    this.#run = null;
  }

  dispose() {
    this.#ghost.dispose();
  }
}
