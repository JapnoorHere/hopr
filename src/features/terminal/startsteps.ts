/** What a saved host does right after login: go to its start folder, run its start command. */
import type { HostOptions } from "$lib/ipc";
import { hostOptions } from "./hostoptions";
import { prefs } from "./prefs.svelte";
import { wanted } from "./remoteint";
import type { TerminalSession } from "./terminal-session.svelte";

const TICK_MS = 250;
/** Quiet this many ticks: the shell has printed its greeting and waits. */
const QUIET = 3;
/** Give up waiting for quiet (a server that never stops printing) after this many. */
const LIMIT = 60;
/** Ticks to leave for the shell-integration line, which goes first. */
const INTEGRATE = 16;

/** The line to type, or "" when the host has no start steps. */
export function startLine(o: HostOptions | undefined): string {
  if (!o) return "";
  const folder = o.startFolder?.trim();
  // Quotes only when needed: `~` and `%VAR%` still work in plain paths.
  const cd = folder ? `cd ${/\s/.test(folder) ? `"${folder}"` : folder}` : "";
  return [cd, o.startCommand?.trim()].filter(Boolean).join("\r");
}

export function runStart(session: TerminalSession) {
  const line = startLine(hostOptions(session.target));
  if (!line || session.target.kind !== "host") return;
  const first = prefs.current.shellIntegration && wanted(session.target.hostId) === true;
  let seen = -1;
  let quiet = 0;
  let ticks = 0;
  const timer = setInterval(() => {
    ticks++;
    if (session.state.kind !== "ready") return clearInterval(timer);
    quiet = session.bytesIn === seen ? quiet + 1 : 0;
    seen = session.bytesIn;
    const integrating = first && !session.integrated && ticks < INTEGRATE;
    if (ticks < LIMIT && (integrating || quiet < QUIET || seen === 0)) return;
    clearInterval(timer);
    session.write(new TextEncoder().encode(`${line}\r`));
  }, TICK_MS);
}
