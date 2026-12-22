/** This computer's files, for the Transfer view. */
import { wrap } from "$features/vault/vault.svelte";
import { commands, inTauri, type LocalPlace } from "$lib/ipc";
import { localCrumbs } from "./format";
import { Pane, type Read } from "./pane.svelte";
import { fromLocal } from "./rows";

class LocalFiles extends Pane {
  readonly side = "local";
  places = $state.raw<LocalPlace[]>([]);

  /** Start at home, unless a folder is already open. */
  async start() {
    if (!inTauri) return;
    if (!this.places.length) {
      const res = wrap(await commands.localPlaces());
      if (res.ok) this.places = res.data;
    }
    if (this.cwd) {
      await this.refresh();
      return;
    }
    const home = await commands.localHome();
    // A folder may have been typed or picked in the meantime.
    if (!this.cwd && !this.loading) await this.go(home);
  }

  protected async read(path: string): Promise<Read> {
    const res = wrap(await commands.localList(path));
    return res.ok
      ? { ok: true, rows: res.data.map(fromLocal) }
      : { ok: false, message: res.error.message };
  }

  parent(path: string): string | null {
    return localCrumbs(path).at(-2)?.path ?? null;
  }

  goTyped(text: string) {
    const t = text.trim();
    // "C:" alone means the folder last used on that drive.
    return this.go(/^[A-Za-z]:$/.test(t) ? `${t}\\` : t);
  }
}

export const local = new LocalFiles();
