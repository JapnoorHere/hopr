/** The commands that fit what is typed, in a list at the cursor (Ctrl+Space). The keyboard stays
 *  in the terminal: typing goes on and the list follows. */
import type { Terminal } from "@xterm/xterm";
import { memory } from "$features/history/memory.svelte";
import type { ShellIntegration } from "./integration";
import type { Place } from "./LinePicker.svelte";
import { type Offer, offers } from "./offers";
import type { TerminalSession } from "./terminal-session.svelte";

interface Deps {
  term: () => Terminal | null;
  shell: () => ShellIntegration | null;
  session: () => TerminalSession;
  /** Where the cursor is in the pane. */
  spot: () => Place | null;
  /** Put a command on the line instead of what is typed. */
  take: (command: string) => void;
}

export class Suggesting {
  open = $state.raw<{ place: Place; list: Offer[]; typed: string } | null>(null);
  at = $state(0);
  readonly #d: Deps;

  constructor(d: Deps) {
    this.#d = d;
  }

  /** What is typed at the prompt; null when no shell waits, or it can't be told. */
  #typed(): string | null {
    const shell = this.#d.shell();
    if (!shell?.waiting()) return null;
    const typing = shell.typing();
    if (typing) return typing.text;
    // Several lines are being typed: nothing to list for those.
    return this.#d.session().integrated ? null : "";
  }

  /** False: nothing to list here, so the key is the program's. */
  toggle(): boolean {
    if (this.open) {
      this.close();
      return true;
    }
    const typed = this.#typed();
    const place = typed === null ? null : this.#d.spot();
    if (typed === null || !place) return false;
    this.at = 0;
    this.open = { place, typed, list: offers(typed, memory.known(this.#d.session())) };
    return true;
  }

  close = () => {
    if (this.open) this.open = null;
  };

  /** The line on screen changed, or a program took over. */
  follow() {
    const o = this.open;
    if (!o) return;
    const typed = this.#typed();
    if (typed === null) return this.close();
    if (typed === o.typed) return;
    const list = offers(typed, memory.known(this.#d.session()));
    // Typed past everything known: out of the way.
    if (!list.length) return this.close();
    this.at = 0;
    this.open = { ...o, typed, list };
  }

  take = (i: number) => {
    const command = this.open?.list[i]?.command;
    this.close();
    if (command) this.#d.take(command);
    this.#d.term()?.focus();
  };

  /** Keys while it is open. True when one was used. */
  key(e: KeyboardEvent): boolean {
    if (!this.open || e.ctrlKey || e.altKey || e.metaKey) return false;
    const n = this.open.list.length;
    if (e.key === "Escape") this.close();
    else if (e.key === "ArrowDown" && n) this.at = (this.at + 1) % n;
    else if (e.key === "ArrowUp" && n) this.at = (this.at + n - 1) % n;
    else if ((e.key === "Enter" || e.key === "Tab") && n && !e.shiftKey) this.take(this.at);
    else {
      // Moving along the line, or running it: the list is about something else now.
      if (e.key === "Enter" || e.key === "Tab" || /^(Arrow|Home|End|Page)/.test(e.key))
        this.close();
      return false;
    }
    return true;
  }
}
