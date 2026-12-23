/** The rest of the line, guessed from what was run, saved or visited before (fish style). */
import { danger } from "./danger";

export interface Past {
  command: string;
  cwd: string | null;
  exit: number | null;
}

export interface Known {
  /** Newest first: this host, then everywhere else. */
  here: readonly Past[];
  elsewhere: readonly Past[];
  /** One-line snippets without blanks to fill in. */
  snippets: readonly string[];
}

/** "Command not found": it was a typo. */
const NOT_FOUND = 127;

const fits = (line: string, command: string) =>
  command.length > line.length &&
  command.startsWith(line) &&
  !command.includes("\n") &&
  command.length <= 400;

/** Folders below the current one (or by full path) that were worked in before. */
function folder(line: string, cwd: string | null, k: Known): string | null {
  const m = /^cd (\S*)$/.exec(line);
  if (!m) return null;
  const typed = m[1] ?? "";
  const under = cwd ? `${cwd.replace(/\/$/, "")}/` : null;
  for (const p of k.here) {
    if (!p.cwd || /[\s'"\\$&;]/.test(p.cwd)) continue;
    const way =
      typed.startsWith("/") || !under
        ? p.cwd
        : p.cwd.startsWith(under)
          ? p.cwd.slice(under.length)
          : "";
    if (typed && fits(typed, way)) return `cd ${way}`;
  }
  return null;
}

/** What would come after `line`, or "" when nothing fits. */
export function ghost(line: string, cwd: string | null, k: Known): string {
  const start = line.trimStart();
  if (start.length < 2) return "";
  const lead = line.length - start.length;
  // A leading space keeps a command out of history: don't bring history in either.
  if (lead > 0) return "";
  const good = (p: Past) => p.exit !== NOT_FOUND && fits(line, p.command) && !danger(p.command);
  const found =
    (cwd && k.here.find((p) => p.cwd === cwd && good(p))?.command) ||
    k.here.find(good)?.command ||
    folder(line, cwd, k) ||
    k.snippets.find((s) => fits(line, s) && !danger(s)) ||
    k.elsewhere.find(good)?.command;
  return found ? found.slice(line.length) : "";
}

/** The next word of a suggestion, with the space or slash after it. */
export function firstWord(rest: string): string {
  return /^\s*[^\s/]*\/?/.exec(rest)?.[0] || rest;
}
