/** Local shells on this machine, best first (asked for once). */
import { commands, inTauri, type ShellProfile } from "$lib/ipc";

let cache: ShellProfile[] | null = null;

export async function localShells(): Promise<ShellProfile[]> {
  if (!inTauri) return [];
  if (!cache) {
    const r = await commands.shellsList();
    cache = r.status === "ok" ? r.data : [];
  }
  return cache;
}
