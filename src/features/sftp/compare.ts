/** What differs between a folder here and one on the server (pure, tested). */
import type { FileRow } from "./rows";

export type Mark = "only" | "newer" | "older" | "differs";

export interface Comparison {
  /** Paths that differ, on each side. What isn't in there is the same. */
  local: Map<string, Mark>;
  remote: Map<string, Mark>;
  /** Copying these would bring the other side up to date. */
  upload: string[];
  download: string[];
}

/** Some file systems keep time in steps of two seconds. */
const SLACK = 2;

/**
 * Files are compared by size and time; Hopsh's own copies keep both. A folder that is on both
 * sides says nothing about what is in it, so it isn't marked.
 */
export function compare(here: FileRow[], there: FileRow[]): Comparison {
  const out: Comparison = { local: new Map(), remote: new Map(), upload: [], download: [] };
  // An accent can be one letter or two: a Mac often has the second kind, servers the first.
  const key = (r: FileRow) => r.name.normalize("NFC");
  const others = new Map(there.map((r) => [key(r), r]));
  for (const a of here) {
    const b = others.get(key(a));
    if (!b) {
      out.local.set(a.path, "only");
      out.upload.push(a.path);
      continue;
    }
    others.delete(key(a));
    if (a.kind === "dir" && b.kind === "dir") continue;
    const apart = (a.modified ?? 0) - (b.modified ?? 0);
    const timed = a.modified !== null && b.modified !== null && Math.abs(apart) > SLACK;
    if (a.kind !== b.kind || !timed) {
      if (a.kind === b.kind && a.size === b.size) continue;
      out.local.set(a.path, "differs");
      out.remote.set(b.path, "differs");
    } else if (apart > 0) {
      out.local.set(a.path, "newer");
      out.remote.set(b.path, "older");
      out.upload.push(a.path);
    } else {
      out.local.set(a.path, "older");
      out.remote.set(b.path, "newer");
      out.download.push(b.path);
    }
  }
  for (const b of others.values()) {
    out.remote.set(b.path, "only");
    out.download.push(b.path);
  }
  return out;
}
