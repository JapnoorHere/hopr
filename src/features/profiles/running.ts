/** What still runs in an open profile, in words. */
import type { OpenProfile } from "$lib/ipc";

const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

export const runs = (r: OpenProfile): number => r.terminals + r.tunnels + r.transfers + r.files;

/** ["3 terminals", "1 tunnel"] */
export function parts(r: OpenProfile): string[] {
  return [
    r.terminals && many(r.terminals, "terminal"),
    r.tunnels && many(r.tunnels, "tunnel"),
    r.transfers && many(r.transfers, "transfer"),
    r.files && many(r.files, "file being edited", "files being edited"),
  ].filter((p) => typeof p === "string");
}

const NAMED = 6;

/** "web-01 (2), db-01 and 3 more"; empty when they aren't to be named. */
export function named(names: string[]): string {
  const count = new Map<string, number>();
  for (const n of names) count.set(n, (count.get(n) ?? 0) + 1);
  const all = [...count].map(([n, c]) => (c > 1 ? `${n} (${c})` : n));
  const rest = all.length - NAMED;
  return rest > 0 ? `${all.slice(0, NAMED).join(", ")} and ${rest} more` : all.join(", ");
}
