/**
 * Live broadcast (§9.13 mode A, R2): what is typed in one of the chosen terminals is typed
 * into all of them. Production is left out until it is added by hand, one at a time.
 */
import { sessions } from "$features/terminal/session.svelte";
import type { TerminalSession } from "$features/terminal/terminal-session.svelte";

class Broadcast {
  /** Session keys that receive each other's keystrokes. */
  #joined = $state<string[]>([]);
  /** Where it was started: only that tab's panes are offered, or every session. */
  #scope = $state<{ tab: string | null } | null>(null);
  /** A production session waiting for a yes. */
  pending = $state<string | null>(null);

  /** The sessions that can take part, in the order they are shown. */
  get members(): TerminalSession[] {
    const scope = this.#scope;
    if (!scope) return [];
    if (!scope.tab) return sessions.list;
    const tab = sessions.sessionTabs.find((t) => t.key === scope.tab);
    return tab ? sessions.panesOf(tab) : [];
  }

  get targets(): string[] {
    return this.#joined.filter((k) => this.members.some((s) => s.key === k));
  }

  get active(): boolean {
    return this.#scope !== null;
  }

  includes(key: string): boolean {
    return this.targets.includes(key);
  }

  offers(key: string): boolean {
    return this.members.some((s) => s.key === key);
  }

  #start(tab: string | null): boolean {
    this.#scope = { tab };
    const live = this.members.filter((s) => s.state.kind === "ready");
    if (live.length < 2) {
      this.stop();
      return false;
    }
    this.#joined = live.filter((s) => s.environment !== "prod").map((s) => s.key);
    this.pending = null;
    return true;
  }

  /** The panes of the active tab. */
  startTab(): boolean {
    const tab = sessions.activeTab;
    return tab ? this.#start(tab.key) : false;
  }

  /** Every open session. */
  startAll(): boolean {
    return this.#start(null);
  }

  /** Let a session take part, or leave. Production asks first. */
  toggle(key: string) {
    if (this.#joined.includes(key)) this.#joined = this.#joined.filter((k) => k !== key);
    else if (sessions.session(key)?.environment === "prod") this.pending = key;
    else this.#joined = [...this.#joined, key];
  }

  confirm(ok: boolean) {
    if (ok && this.pending) this.#joined = [...this.#joined, this.pending];
    this.pending = null;
  }

  stop() {
    this.#scope = null;
    this.#joined = [];
    this.pending = null;
  }

  /** Every session that gets what is typed into `from`, itself first. */
  reaches(from: TerminalSession): TerminalSession[] {
    if (!this.includes(from.key)) return [from];
    const others = this.targets.filter((k) => k !== from.key).map((k) => sessions.session(k));
    return [from, ...others.filter((s) => s !== undefined)];
  }

  /** Typed into `from`: type it into the other targets too. */
  mirror(from: TerminalSession, data: Uint8Array) {
    if (!this.includes(from.key)) return;
    for (const key of this.targets) {
      if (key === from.key) continue;
      const s = sessions.session(key);
      if (s?.state.kind === "ready") s.write(data);
    }
  }
}

export const broadcast = new Broadcast();
