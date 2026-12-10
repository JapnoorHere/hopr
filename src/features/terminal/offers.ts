/** The list of commands at the cursor: what it offers, and how a line is replaced. */
import type { Known } from "./ghost";

export interface Offer {
  command: string;
  from: "history" | "saved";
}

const MOST = 6;
/** "Command not found": it was a typo. */
const NOT_FOUND = 127;

/** Past and saved commands that fit: ones that start with the text first, then ones that have
 *  all its words. Nothing typed: the last ones used here. */
export function offers(text: string, known: Known, most = MOST): Offer[] {
  const line = text.trimStart();
  const words = line.toLowerCase().split(/\s+/).filter(Boolean);
  const seen = new Set<string>([line.trim()]);
  const starts: Offer[] = [];
  const holds: Offer[] = [];
  const look = (command: string, from: Offer["from"]) => {
    if (seen.has(command) || command.includes("\n") || command.length > 400) return;
    if (command.startsWith(line)) starts.push({ command, from });
    else if (words.every((w) => command.toLowerCase().includes(w))) holds.push({ command, from });
    else return;
    seen.add(command);
  };
  const past = (list: Known["here"]) => {
    for (const p of list) {
      if (starts.length >= most) return;
      if (p.exit !== NOT_FOUND) look(p.command, "history");
    }
  };
  past(known.here);
  if (words.length) {
    for (const s of known.snippets) look(s, "saved");
    past(known.elsewhere);
  }
  return [...starts, ...holds].slice(0, most);
}

/** The keys that empty a line with `before` characters left of the cursor and `after` right of
 *  it. Every shell knows Backspace and Delete, unlike its own shortcuts for this. */
export function clearKeys(before: number, after: number): string {
  return "\x7f".repeat(before) + "\x1b[3~".repeat(after);
}
