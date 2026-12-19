/** Local shells on this machine (asked for once), in the order and selection you set. */
import { shellOptions } from "$features/terminal/shelloptions.svelte";
import { commands, inTauri, type ShellProfile } from "$lib/ipc";

let cache: ShellProfile[] | null = null;

/** Every shell found, best first. */
export async function allShells(): Promise<ShellProfile[]> {
  if (!inTauri) return [];
  if (!cache) {
    const r = await commands.shellsList();
    cache = r.status === "ok" ? r.data : [];
  }
  return cache;
}

/** The shells to offer: your default first, hidden ones left out. */
export async function localShells(): Promise<ShellProfile[]> {
  return shellOptions.arrange(await allShells());
}
