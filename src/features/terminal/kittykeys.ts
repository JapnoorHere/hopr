/**
 * The "disambiguate" part of the kitty keyboard protocol: programs that ask for it can tell
 * Shift+Enter from Enter, Ctrl+I from Tab and Esc from the start of a sequence. xterm.js 6.0
 * doesn't speak it. Only the first level is offered; asking which levels are on says so.
 * https://sw.kovidgoyal.net/kitty/keyboard-protocol/
 */
import type { Terminal } from "@xterm/xterm";

/** The only level supported: escape codes that can't be confused. */
const DISAMBIGUATE = 1;
/** Programs push and pop their wishes; more than this many is a program gone wrong. */
const MAX_DEPTH = 32;

export interface Key {
  key: string;
  code: string;
  shiftKey: boolean;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
}

const NAMED: Record<string, number> = { Escape: 27, Enter: 13, Tab: 9, Backspace: 127 };

/** The key's own character, as if no modifier were held. */
function base(e: Key): string | null {
  if (/^Key[A-Z]$/.test(e.code)) return e.code.slice(3).toLowerCase();
  if (/^Digit\d$/.test(e.code)) return e.code.slice(5);
  const plain: Record<string, string> = {
    Minus: "-",
    Equal: "=",
    BracketLeft: "[",
    BracketRight: "]",
    Backslash: "\\",
    Semicolon: ";",
    Quote: "'",
    Backquote: "`",
    Comma: ",",
    Period: ".",
    Slash: "/",
    Space: " ",
  };
  return plain[e.code] ?? ([...e.key].length === 1 ? e.key.toLowerCase() : null);
}

/** What to send for a key press, or null when it is the same as always. */
export function encodeKey(e: Key): string | null {
  const mods =
    (e.shiftKey ? 1 : 0) + (e.altKey ? 2 : 0) + (e.ctrlKey ? 4 : 0) + (e.metaKey ? 8 : 0);
  const named = NAMED[e.key];
  if (named !== undefined) {
    if (mods === 0) return named === 27 ? "\x1b[27u" : null;
    return `\x1b[${named};${mods + 1}u`;
  }
  // Text, with or without Shift, is still just text.
  if (!e.ctrlKey && !e.altKey) return null;
  const c = base(e);
  return c ? `\x1b[${c.codePointAt(0)};${mods + 1}u` : null;
}

export interface KittyKeys {
  /** The program asked for clear key codes. */
  readonly on: boolean;
}

/** Listen for programs asking for (or giving up) the protocol. */
export function attachKittyKeys(t: Terminal): KittyKeys {
  // The main and the full-screen buffer keep their own wishes, so quitting vim restores the shell's.
  const stacks = { normal: [0], alternate: [0] };
  const stack = () => stacks[t.buffer.active.type];
  const set = (flags: number) => {
    const s = stack();
    s[s.length - 1] = flags & DISAMBIGUATE;
  };
  const now = () => stack().at(-1) ?? 0;
  const num = (p: number | number[] | undefined, or: number) =>
    typeof p === "number" && p > 0 ? p : or;

  t.parser.registerCsiHandler({ prefix: ">", final: "u" }, (p) => {
    const s = stack();
    s.push(num(p[0], 0) & DISAMBIGUATE);
    if (s.length > MAX_DEPTH) s.shift();
    return true;
  });
  t.parser.registerCsiHandler({ prefix: "<", final: "u" }, (p) => {
    const s = stack();
    s.splice(Math.max(0, s.length - num(p[0], 1)));
    if (s.length === 0) s.push(0);
    return true;
  });
  t.parser.registerCsiHandler({ prefix: "=", final: "u" }, (p) => {
    const flags = num(p[0], 0);
    const mode = num(p[1], 1);
    set(mode === 1 ? flags : mode === 2 ? now() | flags : now() & ~flags);
    return true;
  });
  t.parser.registerCsiHandler({ prefix: "?", final: "u" }, () => {
    t.input(`\x1b[?${now()}u`, false);
    return true;
  });
  // A full reset (`reset`, a new login) starts over.
  t.parser.registerEscHandler({ final: "c" }, () => {
    stacks.normal = [0];
    stacks.alternate = [0];
    return false;
  });
  return {
    get on() {
      return now() !== 0;
    },
  };
}
