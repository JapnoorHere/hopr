/**
 * A saved host's own terminal settings, for the terminal code. The library hands them over, so
 * sessions don't have to import it (it imports them).
 */
import type { HostOptions } from "$lib/ipc";
import type { TabTarget } from "./terminal-session.svelte";

let find: (hostId: string) => HostOptions | undefined = () => undefined;

export function provideHostOptions(look: typeof find) {
  find = look;
}

export const hostOptions = (t: TabTarget): HostOptions | undefined =>
  t.kind === "host" ? find(t.hostId) : undefined;
