/** Where a new tab or split can go besides Hosts: this computer's shells and recent hosts. */
import { library } from "$features/hosts/library.svelte";
import { localShells } from "$features/workspace/shells";
import type { TabTarget } from "./terminal-session.svelte";

export interface Place {
  id: string;
  label: string;
  group: "shell" | "host";
  target: TabTarget;
}

const RECENT = 6;

/** `hosts`: also hosts, last used first. */
export async function places(hosts: boolean): Promise<Place[]> {
  const shells = (await localShells()).map<Place>((s) => ({
    id: s.id,
    label: s.name,
    group: "shell",
    target: { kind: "local", shellId: s.id, label: s.name },
  }));
  if (!hosts) return shells;
  if (!library.loaded) await library.refresh();
  const recent = library.hosts
    .filter((h) => h.lastConnectedAt)
    .sort((a, b) => (b.lastConnectedAt ?? "").localeCompare(a.lastConnectedAt ?? ""))
    .slice(0, RECENT)
    .map<Place>((h) => ({ id: h.id, label: h.label, group: "host", target: library.targetOf(h) }));
  return [...shells, ...recent];
}
