/** The lists that open at the cursor: snippets (typed `;;`) and past commands (Ctrl+R). */
import type { Terminal } from "@xterm/xterm";
import { broadcast } from "$features/broadcast/broadcast.svelte";
import { snippets } from "$features/snippets/snippets.svelte";
import { SnippetTrigger } from "$features/snippets/trigger";
import type { Snippet } from "$lib/ipc";
import type { Place } from "./LinePicker.svelte";
import { prefs } from "./prefs.svelte";
import type { TerminalSession } from "./terminal-session.svelte";

export class Picking {
  open = $state.raw<{ list: "snippets" | "history"; place: Place } | null>(null);
  readonly #trigger = new SnippetTrigger();
  readonly #term: () => Terminal | null;
  readonly #host: () => HTMLElement | undefined;
  readonly #session: () => TerminalSession;

  constructor(
    term: () => Terminal | null,
    host: () => HTMLElement | undefined,
    session: () => TerminalSession,
  ) {
    this.#term = term;
    this.#host = host;
    this.#session = session;
  }

  /** Where the cursor is in the pane. */
  spot = (): Place | null => {
    const t = this.#term();
    const host = this.#host();
    const screen = host?.querySelector<HTMLElement>(".xterm-screen");
    const pane = host?.offsetParent;
    if (!t || !screen || !pane) return null;
    const [s, box] = [screen.getBoundingClientRect(), pane.getBoundingClientRect()];
    const line = s.height / t.rows;
    const { cursorX, cursorY } = t.buffer.active;
    return {
      at: {
        x: s.left - box.left + (cursorX * s.width) / t.cols,
        y: s.top - box.top + cursorY * line,
        line,
      },
      box: { width: box.width, height: box.height },
    };
  };

  /** Open a list at the cursor, after the key that asked is done with: the browser would put
   *  the focus back into the terminal otherwise. */
  #ask(list: "snippets" | "history"): boolean {
    const place = this.spot();
    if (!place) return false;
    setTimeout(() => {
      this.open = { list, place };
    });
    return true;
  }

  history = () => this.#ask("history");

  /** What is typed on its way to the shell. True when it opened the snippets, and isn't sent. */
  typed(s: string): boolean {
    const asked = this.#trigger.typed(s);
    if (!asked || !prefs.current.snippetKeys) return false;
    return this.#term()?.buffer.active.type === "normal" && this.#ask("snippets");
  }

  /** Closed: run the choice instead of the `;` already typed, or type the other `;`. */
  snippet = (choice: Snippet | null) => {
    if (!this.open) return;
    this.open = null;
    const bytes = new TextEncoder().encode(choice ? "\x7f" : ";");
    this.#session().write(bytes);
    broadcast.mirror(this.#session(), bytes);
    this.#term()?.focus();
    if (!choice) return;
    this.#trigger.cleared();
    void snippets.run(choice, this.#session());
  };

  /** A command chosen from history goes on the line; Shift+Enter runs it too. */
  command = (command: string | null, run = false) => {
    if (!this.open) return;
    this.open = null;
    this.#term()?.focus();
    if (!command) return;
    this.#term()?.input(command);
    if (run) setTimeout(() => this.#term()?.input("\r"), 60);
  };
}
