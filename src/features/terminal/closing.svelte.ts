/**
 * Closing a tab, pane or window that still runs something asks first. A shell waiting at its
 * prompt closes at once.
 */
import { profileName, profiles } from "$features/profiles/profiles.svelte";
import { named, parts, runs } from "$features/profiles/running";
import { vault } from "$features/vault/vault.svelte";
import { commands, inTauri, type OpenProfile } from "$lib/ipc";
import { toast } from "$lib/ui/toast.svelte";
import { prefs } from "./prefs.svelte";
import { sessions, type Tab } from "./session.svelte";
import type { TerminalSession } from "./terminal-session.svelte";

export interface Busy {
  /** "vim" */
  program: string;
  /** "web-01" */
  where: string;
}

/** What the question is about: terminals of this window, a whole profile, or all of Hopsh. */
export type About =
  | { kind: "terminals" | "quit" | "update" }
  | { kind: "profile" | "restore"; name: string };

/** The program in a command line: "sudo apt upgrade" is apt. */
export function programOf(command: string): string {
  const words = command.trim().split(/\s+/);
  const first = words.find((w) => w !== "sudo" && !/^\w+=/.test(w)) ?? words[0] ?? "";
  return (first.split(/[\\/]/).pop() ?? first).replace(/\.exe$/i, "");
}

async function busyIn(list: TerminalSession[]): Promise<Busy[]> {
  const live = list.filter((s) => s.id && s.state.kind === "ready");
  const out: Busy[] = [];
  const ask: TerminalSession[] = [];
  for (const s of live) {
    // Shell integration knows for sure; otherwise a local shell's processes tell.
    if (s.running !== null) out.push({ program: programOf(s.running), where: s.label });
    else if (s.fullScreen) out.push({ program: "A full-screen program", where: s.label });
    else if (!s.integrated && s.target.kind === "local") ask.push(s);
  }
  if (ask.length && inTauri) {
    const r = await commands.sessionsRunning(ask.map((s) => s.id as string));
    if (r.status === "ok") {
      for (const { id, program } of r.data) {
        out.push({ program, where: ask.find((s) => s.id === id)?.label ?? "" });
      }
    }
  }
  return out;
}

const STARTED: Busy = { program: "Commands on several servers", where: "" };

/** One line for all that runs in a profile. */
const inProfile = (r: OpenProfile): Busy => ({
  program: parts(r).join(", "),
  where: profileName(profiles.list.find((p) => p.id === r.id)),
});

/** A line for each kind of thing that runs in one profile. Behind a lock nothing is named. */
function stopping(r: OpenProfile): Busy[] {
  const where = vault.open && r.unlocked ? named(r.names) : "";
  return parts(r).map((program, i) => ({ program, where: i === 0 && r.terminals ? where : "" }));
}

class Closing {
  /** The question on screen. */
  pending = $state<{ about: About; busy: Busy[]; answer: (go: boolean) => void } | null>(null);

  /** Whether these sessions may close: true at once if nothing runs, else what you answer.
   *  `elsewhere`: what would stop outside this window, which is always asked about. */
  async allowed(list: TerminalSession[], elsewhere: OpenProfile[] = []): Promise<boolean> {
    const busy = prefs.current.confirmClose ? await busyIn(list) : [];
    const rows = [...busy, ...elsewhere.map(inProfile)];
    if (rows.length === 0) return true;
    return this.#ask({ kind: elsewhere.length ? "quit" : "terminals" }, rows);
  }

  /** Hopsh is to end: says what runs in every profile, and asks. */
  async end(kind: "quit" | "update"): Promise<boolean> {
    await profiles.refresh();
    const rows = profiles.running.filter((r) => runs(r) > 0).map(inProfile);
    return rows.length === 0 || this.#ask({ kind }, rows);
  }

  /** Close a profile, once it is clear what stops with it. */
  async profile(id: string) {
    await profiles.refresh();
    const open = profiles.openOf(id);
    if (!open) return;
    const name = profileName(profiles.list.find((p) => p.id === id));
    const rows = stopping(open);
    if (rows.length > 0 && !(await this.#ask({ kind: "profile", name }, rows))) return;
    let r = await profiles.close(id, rows.length > 0);
    // Something started meanwhile.
    if (!r.ok && rows.length === 0) {
      await profiles.refresh();
      const now = profiles.openOf(id);
      const later = now && stopping(now).length > 0 ? stopping(now) : [STARTED];
      if (await this.#ask({ kind: "profile", name }, later)) r = await profiles.close(id, true);
      else return;
    }
    if (!r.ok) toast.error(r.error.message);
  }

  /** Open this profile again to put a backup in: its terminals close. */
  async restore() {
    await profiles.refresh();
    const open = profiles.openOf(profiles.current);
    const rows = open ? stopping(open) : [];
    const name = profileName(profiles.active);
    if (rows.length === 0 || (await this.#ask({ kind: "restore", name }, rows)))
      await profiles.reopen();
  }

  #ask(about: About, busy: Busy[]): Promise<boolean> {
    this.pending?.answer(false);
    return new Promise((resolve) => {
      this.pending = {
        about,
        busy,
        answer: (go) => {
          this.pending = null;
          resolve(go);
        },
      };
    });
  }

  async pane(s: TerminalSession) {
    if (await this.allowed([s])) await sessions.close(s);
  }

  async tab(tab: Tab) {
    if (await this.allowed(sessions.panesOf(tab))) await sessions.closeTab(tab);
  }

  async others(tab: Tab) {
    const rest = sessions.tabs.filter((t) => t !== tab);
    if (await this.allowed(rest.flatMap((t) => sessions.panesOf(t))))
      await sessions.closeOthers(tab);
  }

  async right(tab: Tab) {
    const rest = sessions.tabs.slice(sessions.tabs.indexOf(tab) + 1);
    if (await this.allowed(rest.flatMap((t) => sessions.panesOf(t))))
      await sessions.closeRight(tab);
  }
}

export const closing = new Closing();
