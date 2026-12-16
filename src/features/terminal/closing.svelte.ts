/**
 * Closing a tab, pane or window that still runs something asks first. A shell waiting at its
 * prompt closes at once.
 */
import { commands, inTauri } from "$lib/ipc";
import { prefs } from "./prefs.svelte";
import { sessions, type Tab } from "./session.svelte";
import type { TerminalSession } from "./terminal-session.svelte";

export interface Busy {
  /** "vim" */
  program: string;
  /** "web-01" */
  where: string;
}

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

class Closing {
  /** The question on screen. */
  pending = $state<{ busy: Busy[]; answer: (go: boolean) => void } | null>(null);

  /** Whether these sessions may close: true at once if nothing runs, else what you answer. */
  async allowed(list: TerminalSession[]): Promise<boolean> {
    if (!prefs.current.confirmClose) return true;
    const busy = await busyIn(list);
    if (busy.length === 0) return true;
    this.pending?.answer(false);
    return new Promise((resolve) => {
      this.pending = {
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
