/**
 * Snippets (§9.12): the library, named secrets, and running a snippet: ask for its blanks
 * and where it should run, confirm when its run mode says so or the host is production,
 * then type it (the backend fills in `{{secret:…}}`).
 */

import { broadcast } from "$features/broadcast/broadcast.svelte";
import { grouprun } from "$features/grouprun/grouprun.svelte";
import { configs } from "$features/hosts/configs.svelte";
import { library } from "$features/hosts/library.svelte";
import { shell } from "$features/shell/shell.state.svelte";
import { sessions } from "$features/terminal/session.svelte";
import type { TerminalSession } from "$features/terminal/terminal-session.svelte";
import { wrap } from "$features/vault/vault.svelte";
import { readClipboard } from "$lib/clipboard";
import { commands, inTauri, type Snippet, type SnippetInput } from "$lib/ipc";
import { flash } from "$lib/motion";
import { toast } from "$lib/ui/toast.svelte";
import { recall, remember } from "./remembered";
import {
  type Builtins,
  type Field,
  fields,
  render,
  renderForHosts,
  today,
  usesClipboard,
} from "./template";

/** Where a snippet runs: the focused pane, every pane of its tab, or hosts picked next. */
export type Place = "pane" | "tab" | "hosts";

/** A run waiting for the user: blanks to fill, a place to choose or a confirmation. */
export interface PendingRun {
  snippet: Snippet;
  session: TerminalSession | null;
  fields: Field[];
  values: Record<string, string>;
  place: Place;
  clipboard: string;
}

export function builtinsFor(s: TerminalSession, clipboard: string): Builtins {
  const t = s.target;
  if (t.kind === "quick") return { host: t.host, user: t.username, date: today(), clipboard };
  if (t.kind === "host") {
    const h = library.host(t.hostId);
    return { host: h?.hostname ?? t.label, user: h?.username ?? "", date: today(), clipboard };
  }
  if (t.kind === "config") {
    const c = configs.find(t.alias);
    return { host: c?.hostname ?? t.alias, user: c?.username ?? "", date: today(), clipboard };
  }
  return { host: "localhost", user: "", date: today(), clipboard };
}

const blank = (body = ""): SnippetInput => ({
  name: "",
  folder: "",
  tags: [],
  description: "",
  body,
  runMode: "paste_enter",
});

class SnippetsStore {
  list = $state<Snippet[]>([]);
  secrets = $state<string[]>([]);
  loaded = $state(false);
  query = $state("");
  /** Snippet open in the editor: "new", an id, or null. */
  editing = $state<string | null>(null);
  /** Edits not saved yet, by snippet id ("new" for a new one). Kept while you look elsewhere. */
  drafts = $state<Record<string, SnippetInput>>({});
  pending = $state<PendingRun | null>(null);
  error = $state<string | null>(null);
  notice = $state<string | null>(null);

  get shown(): Snippet[] {
    const words = this.query.trim().toLowerCase().split(/\s+/);
    return this.list.filter((s) => {
      const text = [s.name, s.folder, s.description, s.body, ...s.tags].join("\n").toLowerCase();
      return words.every((w) => text.includes(w));
    });
  }

  /** Failures and confirmations also go to a toast; the fields stay for tests. */
  #fail(message: string) {
    this.error = message;
    toast.error(message);
  }

  #done(message: string) {
    this.notice = message;
    toast.success(message);
  }

  async refresh() {
    if (!inTauri) return;
    const [l, s] = await Promise.all([commands.snippetsList(), commands.secretsList()]);
    const lr = wrap(l);
    if (lr.ok) this.list = lr.data;
    else this.#fail(lr.error.message);
    const sr = wrap(s);
    if (sr.ok) this.secrets = sr.data;
    this.loaded = true;
  }

  /** Save; the message when it can't be. */
  async save(id: string | null, input: SnippetInput): Promise<string | null> {
    const r = wrap(await commands.snippetSave(id, input));
    if (!r.ok) return r.error.message;
    await this.refresh();
    delete this.drafts[id ?? "new"];
    if (this.editing === (id ?? "new")) this.editing = r.data.id;
    toast.success(id ? `Saved “${r.data.name}”` : `Added “${r.data.name}”`);
    return null;
  }

  async add(inputs: SnippetInput[]) {
    for (const input of inputs) {
      const r = wrap(await commands.snippetSave(null, input));
      if (!r.ok) return this.#fail(r.error.message);
    }
    await this.refresh();
  }

  /** Delete, with Undo. */
  async remove(id: string) {
    const old = this.list.find((s) => s.id === id);
    const r = wrap(await commands.snippetDelete(id));
    if (!r.ok) return this.#fail(r.error.message);
    delete this.drafts[id];
    if (this.editing === id) this.editing = null;
    await this.refresh();
    if (!old) return;
    const { id: _, updatedAt: __, ...input } = old;
    toast.success(`“${old.name}” deleted`, { label: "Undo", run: () => void this.add([input]) });
  }

  async setSecret(name: string, value: string): Promise<string | null> {
    const r = wrap(await commands.secretSet(name, value));
    if (!r.ok) return r.error.message;
    toast.success(`Secret “${name}” saved`);
    await this.refresh();
    return null;
  }

  async removeSecret(name: string) {
    const r = wrap(await commands.secretDelete(name));
    if (!r.ok) return this.#fail(r.error.message);
    toast.success(`Secret “${name}” deleted`);
    await this.refresh();
  }

  /** Start a new snippet from some text (history's "Save as snippet"). */
  newFrom(body: string, like: Partial<SnippetInput> = {}) {
    this.drafts.new = { ...blank(body), ...like };
    this.editing = "new";
  }

  /** Why a run asks first, or null when it needn't. */
  reason(p: PendingRun): string | null {
    const prod = this.panes(p).filter((s) => s.environment === "prod");
    if (prod.length) {
      const names = [...new Set(prod.map((s) => s.label))].join(", ");
      return `${names} ${prod.length === 1 ? "is a production host" : "are production hosts"}.`;
    }
    return p.snippet.runMode === "confirm" ? "This snippet asks before it runs." : null;
  }

  /** The terminals a run types into (none when it runs on hosts). */
  panes(p: PendingRun): TerminalSession[] {
    const s = p.session;
    if (!s || p.place === "hosts") return [];
    const tab = sessions.tabOf(s);
    const all =
      p.place === "tab" && tab
        ? sessions.panesOf(tab)
        : broadcast.includes(s.key)
          ? broadcast.targets.flatMap((k) => sessions.session(k) ?? [])
          : [s];
    return all.filter((x) => x.state.kind === "ready");
  }

  /** Run a snippet in the focused terminal (or `session`); `ask` where first when wanted. */
  async run(snippet: Snippet, session: TerminalSession | null = sessions.active, ask = false) {
    this.error = null;
    this.notice = null;
    const live = session?.state.kind === "ready" ? session : null;
    const f = fields(snippet.body);
    const last = recall(snippet.id);
    const p: PendingRun = {
      snippet,
      session: live,
      fields: f,
      values: Object.fromEntries(
        f.map((x) => {
          const v = last[x.key];
          const fits = v !== undefined && (x.kind === "text" || x.options.includes(v));
          return [x.key, fits ? v : x.default];
        }),
      ),
      // Without a terminal the only place left is a host picked now.
      place: live ? "pane" : "hosts",
      clipboard: usesClipboard(snippet.body) ? await readClipboard() : "",
    };
    if (live && !ask && f.length === 0 && !this.reason(p)) return this.send(p);
    this.pending = p;
  }

  /** What `s` gets typed. */
  textFor(p: PendingRun, s: TerminalSession | null): string {
    return s
      ? render(p.snippet.body, p.values, builtinsFor(s, p.clipboard))
      : renderForHosts(p.snippet.body, p.values, p.clipboard);
  }

  async send(p: PendingRun) {
    this.pending = null;
    if (p.fields.length) remember(p.snippet.id, p.values);
    if (p.place === "hosts") {
      grouprun.command = this.textFor(p, null);
      shell.close();
      grouprun.show();
      return;
    }
    // "Paste" types without Enter; the others run it.
    const enter = p.snippet.runMode !== "paste";
    const panes = this.panes(p);
    for (const s of panes) {
      if (!s.id) continue;
      const r = wrap(await commands.sessionType(s.id, this.textFor(p, s), enter));
      if (!r.ok) return this.#fail(r.error.message);
    }
    if (!panes.length) return this.#fail("That terminal isn't connected any more");
    // The full page covers the terminal: go and see it run.
    if (shell.page) shell.close();
    const where = panes.length > 1 ? `${panes.length} panes` : (panes[0]?.label ?? "");
    this.#done(`${enter ? "Ran" : "Typed"} “${p.snippet.name}” in ${where}`);
    // The tab it went to lights up once, so you see where it ran.
    flash(document.querySelector(".tab.active"));
  }
}

export const snippets = new SnippetsStore();
