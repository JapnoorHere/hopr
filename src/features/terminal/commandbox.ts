/** What the command box offers while you type, and how it hands a line to the shell. */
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

/** The keys that empty a line someone began in the terminal itself, before another is sent. */
export function clearKeys(shell: string | null): string {
  // PowerShell: Esc. Everything readline-like: to the end, then cut back to the start.
  return shell && /^(pwsh|powershell|cmd)/.test(shell) ? "\x1b" : "\x05\x15";
}
