/** The import dialog's state: where the sessions come from, which are chosen, and Undo. */
import { wrap } from "$features/vault/vault.svelte";
import {
  commands,
  type ForeignSource,
  type FoundSource,
  type Host,
  type ImportPreview,
  type ImportSummary,
  inTauri,
} from "$lib/ipc";
import { toast } from "$lib/ui/toast.svelte";
import { HostForm } from "./hostform.svelte";
import { library } from "./library.svelte";

/** What to do with a session that is saved already. */
export type Twin = "skip" | "replace" | "both";

export interface SourceInfo {
  id: ForeignSource;
  name: string;
  /** What to pick when it isn't found on this computer. */
  file: string;
  /** Its sessions are a folder of files. */
  folder?: boolean;
}

export const SOURCES: SourceInfo[] = [
  { id: "openssh", name: "OpenSSH", file: "~/.ssh/config" },
  { id: "putty", name: "PuTTY and KiTTY", file: "a .reg export" },
  { id: "mobaxterm", name: "MobaXterm", file: "a .mxtsessions export or MobaXterm.ini" },
  { id: "securecrt", name: "SecureCRT", file: "its Sessions folder", folder: true },
  { id: "csv", name: "Termius or any CSV", file: "a file with a server or address column" },
];

export const sourceName = (id: ForeignSource) =>
  id === "csv" ? "the CSV file" : (SOURCES.find((s) => s.id === id)?.name ?? id);

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** "Added 12 hosts, updated 2." */
export function outcome(s: ImportSummary): string {
  const parts = [
    s.hosts ? `added ${plural(s.hosts, "host")}` : "",
    s.replaced ? `updated ${plural(s.replaced, "host")}` : "",
    s.keys ? `stored ${plural(s.keys, "key")}` : "",
    s.knownHosts ? `trusted ${plural(s.knownHosts, "server key")}` : "",
  ].filter(Boolean);
  const text = parts.join(", ") || "nothing new to add";
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

export class Importing {
  step = $state<"choose" | "review" | "done">("choose");
  /** Null while looking. */
  found = $state<FoundSource[] | null>(null);
  source = $state<ForeignSource>("openssh");
  path = $state<string | null>(null);
  preview = $state<ImportPreview | null>(null);
  /** Ticked rows, by position. */
  chosen = $state<boolean[]>([]);
  /** For rows that are saved already. */
  twin = $state<Twin>("skip");
  /** Also trust the servers OpenSSH knows. */
  trust = $state(true);
  busy = $state(false);
  error = $state<string | null>(null);
  summary = $state<ImportSummary | null>(null);
  #replaced: Host[] = [];

  async look() {
    if (!inTauri) {
      this.found = [];
      return;
    }
    const res = wrap(await commands.importFound());
    this.found = res.ok ? res.data : [];
  }

  async open(source: ForeignSource, path: string | null) {
    this.error = null;
    this.busy = true;
    const res = wrap(await commands.importPreview(source, path));
    this.busy = false;
    if (!res.ok) {
      this.error = res.error.message;
      return;
    }
    if (!res.data.rows.length) {
      this.error = `No sessions in there. ${res.data.warnings[0] ?? ""}`.trim();
      return;
    }
    this.source = source;
    this.path = path;
    this.preview = res.data;
    this.chosen = res.data.rows.map(() => true);
    this.step = "review";
  }

  /** What each ticked row will do; rows that are saved already follow `twin`. */
  get picks() {
    return (this.preview?.rows ?? []).flatMap((r, index) => {
      if (!this.chosen[index] || (r.existing && this.twin === "skip")) return [];
      const action = r.existing && this.twin === "replace" ? "replace" : "add";
      return [{ index, label: r.host.label, action } as const];
    });
  }

  get twins(): number {
    return this.preview?.rows.filter((r) => r.existing).length ?? 0;
  }

  async apply() {
    this.error = null;
    this.busy = true;
    const picks = this.picks;
    this.#replaced = picks.flatMap((p) => {
      const id = p.action === "replace" ? this.preview?.rows[p.index]?.existing : null;
      const h = id ? library.host(id) : undefined;
      return h ? [$state.snapshot(h) as Host] : [];
    });
    const res = wrap(await commands.importApply(this.source, this.path, picks));
    if (!res.ok) {
      this.busy = false;
      this.error = res.error.message;
      return;
    }
    const summary = res.data;
    if (this.source === "openssh" && this.trust) {
      const known = wrap(await commands.importKnownHosts());
      if (known.ok) summary.knownHosts = known.data.knownHosts;
    }
    await library.refresh();
    this.busy = false;
    this.summary = summary;
    this.step = "done";
  }

  /** Only trust the servers in ~/.ssh/known_hosts. */
  async trustKnown() {
    this.error = null;
    this.busy = true;
    const res = wrap(await commands.importKnownHosts());
    this.busy = false;
    if (!res.ok) {
      this.error = res.error.message;
      return;
    }
    this.summary = res.data;
    this.step = "done";
  }

  /** Take the added hosts and groups away again and put updated ones back as they were. */
  async undo() {
    const s = this.summary;
    if (!s) return;
    this.busy = true;
    this.error = null;
    const failed: string[] = [];
    if (s.created.length) {
      const res = wrap(await commands.hostsDelete(s.created));
      if (!res.ok) failed.push(res.error.message);
    }
    for (const h of this.#replaced) {
      const res = wrap(await commands.hostUpdate(h.id, new HostForm(h).toInput(h.groupId)));
      if (!res.ok) failed.push(`${h.label}: ${res.error.message}`);
    }
    for (const g of s.groups) {
      const res = wrap(await commands.groupDelete(g));
      if (!res.ok) failed.push(res.error.message);
    }
    await library.refresh();
    this.busy = false;
    if (failed.length) {
      this.error = `Couldn't undo everything. ${failed.join(" ")}`;
      return;
    }
    toast.info("Took the import back");
    this.summary = null;
    this.preview = null;
    this.step = "choose";
  }
}
