/** The Files page: one server's folder, and everything you can do to the files in it. */
import { library } from "$features/hosts/library.svelte";
import { wrap } from "$features/vault/vault.svelte";
import {
  type AppError,
  type Clash,
  type ConflictPolicy,
  commands,
  events,
  inTauri,
  type Preview,
  type QueueResult,
} from "$lib/ipc";
import { readJson, readText, scoped, writeJson, writeText } from "$lib/storage";
import { toast } from "$lib/ui/toast.svelte";
import { baseName, countOf, parentPath } from "./format";
import { Pane, type Read } from "./pane.svelte";
import { type FileRow, fromRemote } from "./rows";

const BOOKMARKS_KEY = "hopsh.sftp.bookmarks";
const VIEW_KEY = "hopsh.files.view";

type Res<T> = { status: "ok"; data: T } | { status: "error"; error: AppError };
type Answers = Record<string, ConflictPolicy>;
type Bookmarks = Record<string, string[]>;

export type FilesView = "browse" | "transfer";

/** A server file open in an editor on this computer; every save goes back up. */
export interface Edit {
  id: string;
  hostId: string;
  name: string;
  remote: string;
  /** When it last went up, as a time of day. */
  saved: string | null;
  /** It changed on the server too: which one stays? */
  conflict: boolean;
}

/** Names that are taken where files are going, waiting for an answer to each. */
export interface ClashQuestion {
  clashes: Clash[];
  to: string;
  resolve: (answers: Answers | null) => void;
}

const loadBookmarks = (): Bookmarks =>
  readJson(
    scoped(BOOKMARKS_KEY),
    (raw) => (raw && typeof raw === "object" ? (raw as Bookmarks) : {}),
    {},
  );

const timeNow = () =>
  new Date().toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

/** Failures only a terminal can get past: it asks about the key or the login. */
const ASKS: string[] = ["host_key_mismatch", "needs_person", "auth_failed", "passphrase_required"];

class RemoteFiles extends Pane {
  /** Connecting needs an answer that only a terminal asks for. */
  asks = $state<"key" | "login" | null>(null);
  readonly side = "remote";
  hostId = $state<string | null>(null);
  /** Logging in to the host. */
  connecting = $state(false);
  view = $state<FilesView>(readText(VIEW_KEY) === "transfer" ? "transfer" : "browse");
  preview = $state.raw<{ row: FileRow; data: Preview | null } | null>(null);
  /** Files waiting for "delete these?". */
  deleting = $state.raw<string[] | null>(null);
  /** The file whose permissions are being changed. */
  permissions = $state.raw<FileRow | null>(null);
  notice = $state<string | null>(null);
  edits = $state<Edit[]>([]);
  bookmarks = $state<Bookmarks>(loadBookmarks());
  clash = $state.raw<ClashQuestion | null>(null);
  #noticeTimer: ReturnType<typeof setTimeout> | undefined;
  #listening = false;

  get host() {
    return this.hostId ? library.host(this.hostId) : undefined;
  }

  get hostBookmarks(): string[] {
    return this.hostId ? (this.bookmarks[this.hostId] ?? []) : [];
  }

  setView(v: FilesView) {
    this.view = v;
    writeText(VIEW_KEY, v);
  }

  /** A short confirmation or failure, shown as a toast. `notice` stays for tests. */
  flash(text: string, kind: "success" | "error" = "success") {
    toast.show(text, kind);
    this.notice = text;
    clearTimeout(this.#noticeTimer);
    this.#noticeTimer = setTimeout(() => (this.notice = null), 4000);
  }

  #patch(id: string, change: Partial<Edit>) {
    this.edits = this.edits.map((e) => (e.id === id ? { ...e, ...change } : e));
  }

  async #listen() {
    if (this.#listening || !inTauri) return;
    this.#listening = true;
    await events.editEvent.listen((e) => {
      const { editId, hostId, remote, status, message } = e.payload;
      // Still watched, but not known here: the window was reloaded meanwhile.
      if (status !== "opened" && !this.edits.some((x) => x.id === editId))
        this.edits = [
          ...this.edits,
          { id: editId, hostId, name: baseName(remote), remote, saved: null, conflict: false },
        ];
      if (status === "saved") {
        this.#patch(editId, { saved: timeNow(), conflict: false });
        this.flash(`Saved ${baseName(remote)} to the server`);
        if (parentPath(remote) === this.cwd) void this.refresh();
      } else if (status === "conflict") {
        this.#patch(editId, { conflict: true });
      } else if (status === "error") {
        this.flash(message ?? `Couldn't save ${baseName(remote)}`, "error");
      }
    });
  }

  protected async read(path: string): Promise<Read> {
    if (!this.hostId) return { ok: false, message: "Choose a server first" };
    const res = wrap(await commands.sftpList(this.hostId, path));
    return res.ok
      ? { ok: true, rows: res.data.map(fromRemote) }
      : { ok: false, message: res.error.message };
  }

  parent(path: string): string | null {
    return path === "/" || !path ? null : parentPath(path);
  }

  /** Browse a host, starting in `at` (the terminal's folder, from shell integration) or,
   *  if that can't be listed, its home folder. */
  async open(hostId: string, at: string | null = null) {
    void this.#listen();
    if (this.hostId === hostId && this.cwd) {
      if (at && at !== this.cwd && !(await this.go(at))) this.dismiss();
      return;
    }
    // Another host: the previous one's connection is no longer needed here.
    if (this.hostId && this.hostId !== hostId) void commands.sftpClose(this.hostId);
    this.hostId = hostId;
    this.reset();
    this.preview = null;
    this.error = null;
    this.asks = null;
    this.connecting = true;
    const res = wrap(await commands.sftpOpen(hostId));
    // Another host was picked while this one was answering.
    if (this.hostId !== hostId) return;
    this.connecting = false;
    if (!res.ok) {
      this.error = res.error.message;
      const { code } = res.error;
      this.asks = code === "host_key_mismatch" ? "key" : ASKS.includes(code) ? "login" : null;
      return;
    }
    if (!at || !(await this.go(at))) await this.go(res.data);
  }

  /** A typed path: `~`, relative and `..` parts are resolved by the server. */
  async goTyped(text: string) {
    if (!this.hostId) return;
    const t = text.trim();
    const full = t.startsWith("/") || t.startsWith("~") ? t : `${this.cwd}/${t}`;
    const res = wrap(await commands.sftpResolve(this.hostId, full));
    if (res.ok) await this.go(res.data);
    else this.error = res.error.message;
  }

  /** Double-click or Enter: into a folder, or a look at a file. */
  async activate(row: FileRow) {
    if (row.kind === "dir") return void (await this.go(row.path));
    if (row.kind === "link") {
      // A link can lead to either.
      if (await this.go(row.path)) return;
      this.dismiss();
    }
    await this.showPreview(row);
  }

  async #run(p: Promise<Res<null>>, done?: string): Promise<boolean> {
    const res = wrap(await p);
    if (!res.ok) {
      this.flash(res.error.message, "error");
      return false;
    }
    if (done) this.flash(done);
    await this.refresh();
    return true;
  }

  /** Save the name being typed. An error message keeps the field open. */
  async saveName(name: string): Promise<string | null> {
    const n = this.naming;
    const host = this.hostId;
    if (!n || !host) return null;
    const res = wrap(
      await (n.kind === "rename"
        ? commands.sftpRename(host, n.path, name)
        : n.kind === "folder"
          ? commands.sftpMkdir(host, this.cwd, name)
          : commands.sftpTouch(host, this.cwd, name)),
    );
    if (!res.ok) return res.error.message;
    this.naming = null;
    await this.refresh();
    const made = this.rows.find((r) => r.name === name);
    if (made) this.click(made.path, { ctrl: false, shift: false });
    return null;
  }

  async remove(paths: string[]) {
    if (!this.hostId || paths.length === 0) return false;
    return this.#run(commands.sftpRemove(this.hostId, paths), `Deleted ${countOf(paths)}`);
  }

  async chmod(path: string, mode: number, recursive: boolean) {
    if (!this.hostId) return false;
    return this.#run(commands.sftpChmod(this.hostId, path, mode, recursive), "Permissions changed");
  }

  /** Move into a folder on the same server, with a way back. */
  async moveTo(paths: string[], dir: string) {
    const host = this.hostId;
    if (!host || !paths.length) return;
    const from = parentPath(paths[0] ?? "/");
    const res = wrap(await commands.sftpMove(host, paths, dir));
    if (!res.ok) {
      this.flash(res.error.message, "error");
      return;
    }
    await this.refresh();
    const moved = paths.map((p) => `${dir === "/" ? "" : dir}/${baseName(p)}`);
    toast.success(`Moved ${countOf(paths)} to ${dir}`, {
      label: "Undo",
      run: async () => {
        const back = wrap(await commands.sftpMove(host, moved, from));
        if (!back.ok) this.flash(back.error.message, "error");
        else if (host === this.hostId) await this.refresh();
      },
    });
  }

  /** Queue transfers. Names that are taken are asked about first, all at once. */
  async #queue(to: string, run: (answers: Answers) => Promise<Res<QueueResult>>) {
    let res = await run({});
    if (res.status === "ok" && res.data.conflicts.length) {
      const clashes = res.data.conflicts;
      const answers = await new Promise<Answers | null>((resolve) => {
        this.clash = { clashes, to, resolve };
      });
      this.clash = null;
      if (!answers) return;
      res = await run(answers);
    }
    if (res.status === "error") this.flash(res.error.message, "error");
  }

  /** Answer the pending "already exists" question (null cancels). */
  answerClash(answers: Answers | null) {
    this.clash?.resolve(answers);
  }

  async download(paths: string[], localDir: string | null = null) {
    const host = this.hostId;
    if (!host || paths.length === 0) return;
    await this.#queue(localDir ?? "Downloads", (a) =>
      commands.transfersDownload(host, paths, localDir, a),
    );
  }

  /** A drag left the window: Windows carries it on, to Explorer or another program. */
  async dragOut(paths: string[]) {
    const host = this.hostId;
    if (!host || paths.length === 0) return;
    const res = wrap(await commands.sftpDragOut(host, paths));
    if (!res.ok) this.flash(res.error.message, "error");
  }

  async upload(localPaths: string[], remoteDir: string = this.cwd) {
    const host = this.hostId;
    if (!host || localPaths.length === 0) return;
    await this.#queue(remoteDir, (a) => commands.transfersUpload(host, localPaths, remoteDir, a));
  }

  /** Upload to a host that may not be the one shown: `dir`, or its home folder. */
  async sendTo(host: string, localPaths: string[], dir: string | null) {
    const open = wrap(await commands.sftpOpen(host));
    if (!open.ok) {
      this.flash(open.error.message, "error");
      return;
    }
    const to = dir ?? open.data;
    await this.#queue(to, (a) => commands.transfersUpload(host, localPaths, to, a));
  }

  async showPreview(row: FileRow) {
    const host = this.hostId;
    if (!host) return;
    this.preview = { row, data: null };
    const res = wrap(await commands.sftpPreview(host, row.path));
    // Closed, or already on another file.
    if (this.preview?.row.path !== row.path) return;
    if (res.ok) this.preview = { row, data: res.data };
    else {
      this.preview = null;
      this.flash(res.error.message, "error");
    }
  }

  editOf(path: string): Edit | undefined {
    return this.edits.find((e) => e.hostId === this.hostId && e.remote === path);
  }

  async edit(row: FileRow) {
    const hostId = this.hostId;
    if (!hostId) return;
    if (this.editOf(row.path)) {
      this.flash(`${row.name} is open in your editor already`);
      return;
    }
    void this.#listen();
    const res = wrap(await commands.sftpEdit(hostId, row.path, true));
    if (!res.ok) {
      this.flash(res.error.message, "error");
      return;
    }
    this.edits = [
      ...this.edits,
      { id: res.data, hostId, name: row.name, remote: row.path, saved: null, conflict: false },
    ];
    this.flash(`Editing ${row.name}. It uploads each time you save.`);
  }

  /** Stop uploading a locally edited file and delete its local copy. */
  async stopEdit(id: string) {
    this.edits = this.edits.filter((e) => e.id !== id);
    await commands.sftpEditStop(id);
  }

  /** After both changed: upload mine, or take the server's into the local copy. */
  async resolveConflict(id: string, mine: boolean) {
    const res = wrap(await commands.sftpEditResolve(id, mine));
    if (!res.ok) {
      this.flash(res.error.message, "error");
      return;
    }
    this.#patch(id, { conflict: false });
    if (!mine) this.flash("Your copy now has the server's version. Reload it in your editor.");
  }

  /**
   * Nothing shows files any more: let the host's SFTP connection go. Running transfers keep it
   * until they finish; browsing again reconnects.
   */
  release() {
    if (this.hostId) void commands.sftpClose(this.hostId);
  }

  toggleBookmark(path: string) {
    if (!this.hostId) return;
    const list = this.hostBookmarks;
    const next = list.includes(path) ? list.filter((p) => p !== path) : [...list, path];
    this.bookmarks = { ...this.bookmarks, [this.hostId]: next };
    writeJson(scoped(BOOKMARKS_KEY), this.bookmarks);
  }
}

export const files = new RemoteFiles();
