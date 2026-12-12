/**
 * What suggestions know: the commands of the history, held in memory so a guess is there with
 * the next frame. Read once, kept up to date as commands finish, dropped when Hopsh locks.
 */
import { snippets } from "$features/snippets/snippets.svelte";
import { fields, usesClipboard } from "$features/snippets/template";
import type { Known, Past } from "$features/terminal/ghost";
import type { TerminalSession } from "$features/terminal/terminal-session.svelte";
import { type CommandRecord, commands, inTauri } from "$lib/ipc";

const MOST = 5000;
/** Locked or failed: try again no sooner than this. */
const AGAIN_MS = 20_000;

type Kept = Past & { hostId: string | null; label: string };

const kept = (r: CommandRecord): Kept => ({
  command: r.command,
  cwd: r.cwd,
  exit: r.exitCode,
  hostId: r.hostId,
  label: r.hostLabel,
});

class CommandMemory {
  #all: Kept[] = [];
  #loaded = false;
  #next = 0;
  /** Split per place, until something changes. */
  #split = new Map<string, Pick<Known, "here" | "elsewhere">>();

  async #load() {
    if (!inTauri || this.#loaded || Date.now() < this.#next) return;
    this.#next = Date.now() + AGAIN_MS;
    const r = await commands.historyList("", null, null, false, MOST);
    if (r.status !== "ok") return;
    this.#all = r.data.map(kept);
    this.#loaded = true;
    this.#split.clear();
  }

  /** A command was saved (one kept out of history never gets here). */
  add(r: CommandRecord) {
    this.#all.unshift(kept(r));
    if (this.#all.length > MOST) this.#all.pop();
    this.#split.clear();
  }

  /** Locked, cleared, or something was deleted: read it again when it is next needed. */
  forget() {
    this.#all = [];
    this.#loaded = false;
    this.#next = 0;
    this.#split.clear();
  }

  known(s: TerminalSession): Known {
    void this.#load();
    const id = s.target.kind === "host" ? s.target.hostId : null;
    const place = id ?? `:${s.label}`;
    let split = this.#split.get(place);
    if (!split) {
      const here = (k: Kept) => (id ? k.hostId === id : !k.hostId && k.label === s.label);
      split = { here: this.#all.filter(here), elsewhere: this.#all.filter((k) => !here(k)) };
      this.#split.set(place, split);
    }
    return { ...split, snippets: this.#snippets() };
  }

  #snippets(): string[] {
    return snippets.list
      .map((s) => s.body.trim())
      .filter(
        (b) =>
          !b.includes("\n") && !b.includes("{{") && fields(b).length === 0 && !usesClipboard(b),
      );
  }
}

export const memory = new CommandMemory();
