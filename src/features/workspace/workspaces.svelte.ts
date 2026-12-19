/**
 * Workspaces (R6): save and reopen layouts, autosave the last session, and an optional
 * startup workspace. The backend combines the layouts from all full Hopr windows.
 */
import { jumpTrail } from "$features/hosts/chain";
import { library } from "$features/hosts/library.svelte";
import { sessions } from "$features/terminal/session.svelte";
import type { TabTarget } from "$features/terminal/terminal-session.svelte";
import { wrap } from "$features/vault/vault.svelte";
import { commands, inTauri, type Workspace } from "$lib/ipc";
import { dropText, keptText } from "./keeptext";
import { parseWorkspace, type SavedWorkspace } from "./snapshot";

const AUTOSAVE_MS = 250;

/** Refresh a saved target against the library; a deleted host drops its pane. */
export function resolveTarget(t: TabTarget): TabTarget | null {
  if (t.kind !== "host") return t;
  const h = library.host(t.hostId);
  if (!h) return null;
  return {
    kind: "host",
    hostId: h.id,
    label: h.label,
    environment: h.environment,
    trail: jumpTrail(h, library.hosts).map((x) => x.label),
  };
}

class WorkspacesStore {
  list = $state<Workspace[]>([]);
  /** The last session, offered for restore after the first unlock. */
  offer = $state<SavedWorkspace | null>(null);
  /** False until the startup decision is made (restore, offer or nothing). */
  ready = $state(false);

  /** What the terminals of the last session showed, until it is restored or dismissed. */
  #texts: Map<string, string> | undefined;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #last = JSON.stringify({ version: 1, tabs: [], active: 0 });
  #starting = false;
  #saving = Promise.resolve();

  async refresh() {
    if (!inTauri) return;
    const r = await commands.workspacesList();
    if (r.status === "ok") this.list = r.data;
  }

  /** After the first unlock in the main window: open the startup workspace, or offer the
   *  last session. */
  async startup() {
    if (this.ready || this.#starting) return;
    this.#starting = true;
    await Promise.all([this.refresh(), library.refresh()]);
    const start = this.list.find((w) => w.startup);
    const last = this.list.find((w) => w.autosave);
    if (start && sessions.sessionTabs.length === 0) {
      this.open(start);
    } else if (last && sessions.sessionTabs.length === 0) {
      const ws = parseWorkspace(last.layoutJson);
      if (ws && ws.tabs.length > 0) {
        this.#texts = await keptText(ws);
        this.offer = ws;
      }
    }
    if (!this.offer) await dropText();
    this.ready = true;
    this.#starting = false;
  }

  open(w: Workspace): number {
    const ws = parseWorkspace(w.layoutJson);
    if (!ws) return 0;
    this.#withdraw();
    return sessions.restore(ws, resolveTarget);
  }

  restoreLast(): number {
    const ws = this.offer ?? parseWorkspace(this.list.find((w) => w.autosave)?.layoutJson ?? "");
    const texts = this.#texts;
    this.#withdraw();
    return ws ? sessions.restore(ws, resolveTarget, texts) : 0;
  }

  /** The last session is restored or not wanted: its text goes. */
  #withdraw() {
    if (!this.offer) return;
    this.offer = null;
    this.#texts = undefined;
    void dropText();
  }

  dismissOffer() {
    this.#withdraw();
  }

  async save(name: string) {
    const res = wrap(await commands.workspaceSave(name, JSON.stringify(sessions.snapshot())));
    if (res.ok) await this.refresh();
    return res;
  }

  async remove(id: string) {
    await commands.workspaceDelete(id);
    await this.refresh();
  }

  async setStartup(id: string | null) {
    const res = wrap(await commands.workspaceSetStartup(id));
    if (res.ok) await this.refresh();
    return res;
  }

  /** The layout changed: autosave it shortly (only real changes are written). While the
   *  last session is still on offer, nothing is written, so it can't be overwritten by
   *  an empty layout. Opening a tab yourself withdraws the offer. */
  changed(json: string, primary: boolean) {
    if ((primary && !this.ready) || !inTauri) return;
    if (this.offer) {
      if (sessions.sessionTabs.length === 0) return;
      this.#withdraw();
    }
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => void this.flush(json), AUTOSAVE_MS);
  }

  flush(json: string) {
    clearTimeout(this.#timer);
    if (this.offer) return this.#saving;
    this.#saving = this.#saving
      .then(async () => {
        if (json === this.#last) return;
        const result = await commands.workspaceAutosave(json);
        if (result.status === "ok") this.#last = json;
      })
      .catch(() => {
        // Keep the last confirmed snapshot so a later save can retry.
      });
    return this.#saving;
  }
}

export const workspaces = new WorkspacesStore();
