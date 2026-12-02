/** Saved hosts, groups and keys, kept in sync with the backend after every change. */
import { files } from "$features/sftp/files.svelte";
import { shell } from "$features/shell/shell.state.svelte";
import { provideHostOptions } from "$features/terminal/hostoptions";
import { sessions } from "$features/terminal/session.svelte";
import type { TabTarget } from "$features/terminal/terminal-session.svelte";
import { wrap } from "$features/vault/vault.svelte";
import {
  type BulkEdit,
  commands,
  type ExportFormat,
  type Group,
  type Host,
  type HostInput,
  inTauri,
  type PingResult,
  type SshKeyInfo,
} from "$lib/ipc";
import { toast } from "$lib/ui/toast.svelte";
import { jumpTrail } from "./chain";
import type { SshLine } from "./sshline";

/** Hosts are probed at most this often while the list is visible (H9). */
export const PING_INTERVAL_MS = 60_000;

/** A bulk edit that changes nothing; callers set the parts they mean. */
export const NO_CHANGE: BulkEdit = {
  ids: [],
  moveGroup: false,
  groupId: null,
  addTags: [],
  removeTags: [],
  environment: null,
  favorite: null,
};

class LibraryStore {
  hosts = $state<Host[]>([]);
  groups = $state<Group[]>([]);
  keys = $state<SshKeyInfo[]>([]);
  loaded = $state(false);
  /** Why the library couldn't be read, until it can. */
  failed = $state<string | null>(null);
  /** Host that was just added, so its row can show itself. */
  fresh = $state<string | null>(null);
  /** Hosts are being probed right now. */
  checking = $state(false);
  #editing = $state<string | null>(null);
  /** The open editor asks before unsaved changes are lost: returns true to stay. */
  guard: ((next: string | null) => boolean) | null = null;
  /** What a new host starts with (typed in the search box, or a pasted ssh command). */
  draft: SshLine | null = null;
  /** Host the deploy-key dialog is open for, with an optional preselected key. */
  deploying = $state<{ hostId: string | null; keyId: string | null } | null>(null);
  /** Key just generated or imported, so an open host editor can select it. */
  addedKeyId = $state<string | null>(null);
  /** Last deleted hosts, for Undo. */
  undo = $state<{ ids: string[]; label: string } | null>(null);
  /** Latest ping result per host id. */
  reach = $state<Record<string, PingResult>>({});
  /** Short-lived confirmation ("Password copied…"). */
  notice = $state<string | null>(null);

  #undoTimer: ReturnType<typeof setTimeout> | undefined;
  #undoToast = 0;
  #noticeTimer: ReturnType<typeof setTimeout> | undefined;

  async refresh() {
    if (!inTauri) {
      this.loaded = true;
      return;
    }
    const res = await commands.libraryGet();
    if (res.status === "ok") {
      this.hosts = res.data.hosts;
      this.groups = res.data.groups;
      this.keys = res.data.keys;
      this.loaded = true;
      this.failed = null;
    } else this.failed = res.error.message;
  }

  /** Host the editor is open for (`"new"` = creating). */
  get editing(): string | null {
    return this.#editing;
  }

  set editing(next: string | null) {
    if (next === this.#editing || this.guard?.(next)) return;
    this.guard = null;
    this.#editing = next;
  }

  host(id: string): Host | undefined {
    return this.hosts.find((h) => h.id === id);
  }

  /** What a tab on this host connects to. */
  targetOf(h: Host): TabTarget {
    return {
      kind: "host",
      hostId: h.id,
      label: h.label,
      environment: h.environment,
      trail: jumpTrail(h, this.hosts).map((x) => x.label),
    };
  }

  /** Open a terminal tab to a saved host (its jump trail labels the tab). */
  connect(h: Host) {
    sessions.open(this.targetOf(h));
  }

  /** Open the editor for a new host, filled in with what is already known. */
  newHost(draft: SshLine | null = null) {
    this.draft = draft;
    this.editing = "new";
  }

  /** Open a host's files. */
  async browse(h: Host) {
    shell.drawer = "files";
    await files.open(h.id);
  }

  async save(id: string | null, input: HostInput) {
    const res = wrap(id ? await commands.hostUpdate(id, input) : await commands.hostCreate(input));
    if (res.ok) {
      if (!id) this.fresh = res.data.id;
      await this.refresh();
    }
    return res;
  }

  async remove(ids: string[]) {
    const first = ids[0] ? this.host(ids[0]) : undefined;
    const res = wrap(await commands.hostsDelete(ids));
    if (res.ok) {
      const label = ids.length === 1 ? (first?.label ?? "host") : `${ids.length} servers`;
      this.undo = { ids, label };
      clearTimeout(this.#undoTimer);
      this.#undoTimer = setTimeout(() => (this.undo = null), 8000);
      this.#undoToast = toast.info(`Deleted “${label}”`, {
        label: "Undo",
        run: () => void this.restore(),
      });
      await this.refresh();
    }
    return res;
  }

  async restore() {
    const u = this.undo;
    if (!u) return;
    this.undo = null;
    toast.dismiss(this.#undoToast);
    const r = wrap(await commands.hostsRestore(u.ids));
    if (r.ok) toast.success(`Restored “${u.label}”`);
    else toast.error(r.error.message);
    await this.refresh();
  }

  async duplicate(h: Host) {
    const res = wrap(await commands.hostDuplicate(h.id));
    if (res.ok) await this.refresh();
    return res;
  }

  async bulkEdit(edit: BulkEdit) {
    const res = wrap(await commands.hostsBulkEdit(edit));
    if (res.ok) await this.refresh();
    return res;
  }

  /** Move hosts to a group (null = none), with Undo back to where each one was. */
  async moveTo(ids: string[], groupId: string | null) {
    const moved = ids.filter((id) => (this.host(id)?.groupId ?? null) !== groupId);
    if (!moved.length) return;
    const before = new Map(moved.map((id) => [id, this.host(id)?.groupId ?? null]));
    const res = await this.bulkEdit({ ...NO_CHANGE, ids: moved, moveGroup: true, groupId });
    if (!res.ok) {
      toast.error(res.error.message);
      return;
    }
    const what =
      moved.length === 1
        ? (this.host(moved[0] ?? "")?.label ?? "Server")
        : `${moved.length} servers`;
    const where = this.groups.find((g) => g.id === groupId)?.name;
    toast.success(where ? `Moved ${what} to ${where}` : `Took ${what} out of its group`, {
      label: "Undo",
      run: () => void this.#moveBack(before),
    });
  }

  async #moveBack(before: Map<string, string | null>) {
    for (const group of new Set(before.values())) {
      const ids = [...before].filter(([, g]) => g === group).map(([id]) => id);
      await this.bulkEdit({ ...NO_CHANGE, ids, moveGroup: true, groupId: group });
    }
  }

  async exportHosts(format: ExportFormat, ids: string[]) {
    return wrap(await commands.hostsExport(format, ids));
  }

  /** Probe hosts and merge the results into `reach`. */
  async ping(ids: string[]) {
    if (!inTauri || ids.length === 0) return;
    this.checking = true;
    const res = await commands.hostsPing(ids);
    this.checking = false;
    if (res.status !== "ok") return;
    const next = { ...this.reach };
    for (const r of res.data) next[r.id] = r;
    this.reach = next;
  }

  async copyPassword(h: Host) {
    const res = wrap(await commands.hostCopyPassword(h.id));
    if (res.ok) {
      this.flash(
        res.data > 0
          ? `Password for ${h.label} copied · clears in ${res.data} s`
          : `Password for ${h.label} copied`,
      );
    } else {
      this.flash(res.error.message, "error");
    }
    return res;
  }

  /** Show a short confirmation (or failure) as a toast. `notice` stays for tests. */
  flash(text: string, kind: "success" | "error" | "info" = "success") {
    toast.show(text, kind);
    this.notice = text;
    clearTimeout(this.#noticeTimer);
    this.#noticeTimer = setTimeout(() => (this.notice = null), 4000);
  }

  async toggleFavorite(h: Host) {
    h.favorite = !h.favorite; // optimistic
    await commands.hostSetFavorite(h.id, h.favorite);
  }

  async createGroup(name: string) {
    const res = wrap(await commands.groupCreate(name));
    if (res.ok) await this.refresh();
    return res;
  }

  /** Rename a group or key; resolves to an error message, or null when it worked. */
  async renameGroup(id: string, name: string): Promise<string | null> {
    const res = wrap(await commands.groupRename(id, name));
    if (res.ok) await this.refresh();
    return res.ok ? null : res.error.message;
  }

  async renameKey(id: string, label: string): Promise<string | null> {
    const res = wrap(await commands.keyRename(id, label));
    if (res.ok) await this.refresh();
    return res.ok ? null : res.error.message;
  }

  /** Delete a group. Its hosts stay; Undo makes it again with the same hosts in it. */
  async deleteGroup(id: string) {
    const name = this.groups.find((g) => g.id === id)?.name ?? "group";
    const ids = this.hosts.filter((h) => h.groupId === id).map((h) => h.id);
    const res = wrap(await commands.groupDelete(id));
    if (!res.ok) {
      toast.error(res.error.message);
      return res;
    }
    await this.refresh();
    toast.info(
      ids.length ? `Deleted the group “${name}”. Its servers are kept.` : `Deleted “${name}”`,
      {
        label: "Undo",
        run: async () => {
          const g = await this.createGroup(name);
          if (g.ok && ids.length)
            await this.bulkEdit({ ...NO_CHANGE, ids, moveGroup: true, groupId: g.data.id });
        },
      },
    );
    return res;
  }

  /** A new, empty group with a free name; returns its id. */
  async newGroup(): Promise<string | null> {
    const taken = new Set(this.groups.map((g) => g.name.toLowerCase()));
    let name = "New group";
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `New group ${n}`;
    const res = await this.createGroup(name);
    if (!res.ok) toast.error(res.error.message);
    return res.ok ? res.data.id : null;
  }
}

export const library = new LibraryStore();
provideHostOptions((id) => library.host(id)?.options);
