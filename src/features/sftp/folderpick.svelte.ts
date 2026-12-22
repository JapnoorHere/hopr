/** The folders of a server, for choosing where to move something. */
import { wrap } from "$features/vault/vault.svelte";
import { commands } from "$lib/ipc";
import { parentPath } from "./format";
import { Pane, type Read } from "./pane.svelte";
import { fromRemote } from "./rows";

export class FolderPick extends Pane {
  readonly side = "remote";
  readonly #host: string;
  readonly #moving: ReadonlySet<string>;

  constructor(host: string, moving: string[]) {
    super();
    this.#host = host;
    this.#moving = new Set(moving);
  }

  protected async read(path: string): Promise<Read> {
    const res = wrap(await commands.sftpList(this.#host, path));
    if (!res.ok) return { ok: false, message: res.error.message };
    // A folder can't go into itself.
    const rows = res.data.filter((e) => e.kind === "dir" && !this.#moving.has(e.path));
    return { ok: true, rows: rows.map(fromRemote) };
  }

  parent(path: string): string | null {
    return path === "/" || !path ? null : parentPath(path);
  }

  async goTyped(text: string) {
    const t = text.trim();
    const full = t.startsWith("/") || t.startsWith("~") ? t : `${this.cwd}/${t}`;
    const res = wrap(await commands.sftpResolve(this.#host, full));
    if (res.ok) await this.go(res.data);
    else this.error = res.error.message;
  }
}
