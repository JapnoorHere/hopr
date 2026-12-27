/** Which keys Hopsh takes in a terminal, and which go to the program. */
import type { Terminal } from "@xterm/xterm";
import { isMac, ownKeys } from "$lib/platform";
import { matches, shortcuts } from "$lib/shortcuts";
import type { Assist } from "./assist.svelte";
import { attachKittyKeys, encodeKey } from "./kittykeys";
import type { MarkMode } from "./markmode.svelte";
import { smartKey } from "./paste";
import { prefs } from "./prefs.svelte";
import type { Suggesting } from "./suggesting.svelte";
import type { TerminalSession } from "./terminal-session.svelte";

interface Deps {
  session: TerminalSession;
  marking: MarkMode;
  assist: () => Assist | null;
  /** The list of past and saved commands. */
  suggesting: Suggesting;
  copy: () => boolean;
  paste: () => void;
  /** Open the command history at the cursor. False when it can't be shown. */
  history: () => boolean;
}

/** Ctrl and this key, with nothing else held. */
const ctrl = (e: KeyboardEvent, ...keys: string[]) =>
  e.ctrlKey && !e.shiftKey && !e.altKey && keys.includes(e.key);

/** ⌃ with an arrow or Space belongs to macOS: there it is ⌘ with another key. */
const jumps = (e: KeyboardEvent) =>
  isMac
    ? e.metaKey && !e.shiftKey && !e.altKey && !e.ctrlKey
    : e.ctrlKey && !e.shiftKey && !e.altKey;

export function attachKeys(t: Terminal, d: Deps) {
  const kitty = attachKittyKeys(t);

  /** Hopsh's own keys. True when one was used. */
  const ours = (e: KeyboardEvent): boolean => {
    if (matches(e, ownKeys("Ctrl+Space")) && !e.repeat && d.suggesting.toggle()) return true;
    if (d.suggesting.key(e)) return true;
    // Jump between commands (with shell integration).
    if (jumps(e) && /^Arrow(Up|Down)$/.test(e.key) && d.session.hasPrompts) {
      d.session.jumpPrompt(e.key === "ArrowUp" ? -1 : 1);
      return true;
    }
    // xterm sends nothing for Ctrl+/ (undo in readline, comment in vim).
    if (ctrl(e, "/")) {
      t.input("\x1f");
      return true;
    }
    const atPrompt = !d.session.running && t.buffer.active.type === "normal";
    if (ctrl(e, "r", "R") && prefs.current.historySearch && atPrompt && d.history()) return true;
    if (d.assist()?.key(e)) return true;
    if (ctrl(e, ".") && d.session.fix) {
      d.session.useFix();
      return true;
    }
    // On a Mac ⌘C and ⌘V do that, and Ctrl+C always stops the program.
    if (isMac) return false;
    const smart = smartKey(e, prefs.current.smartCopyPaste, t.hasSelection());
    if (smart === "copy") d.copy();
    else if (smart) d.paste();
    return !!smart;
  };

  // A shortcut that moves focus (split, new tab) leaves its key-up to another element, and
  // xterm keeps thinking a key is held: it then drops text that arrives without key events
  // (IME, emoji panel, dictation, paste-as-typing). Release it on blur with a key-up the
  // handler below refuses: xterm clears the flag before asking, and a refused key-up doesn't
  // pull focus back to the terminal.
  let releasing = false;
  t.textarea?.addEventListener("blur", () => {
    releasing = true;
    t.textarea?.dispatchEvent(new KeyboardEvent("keyup"));
    releasing = false;
  });

  t.attachCustomKeyEventHandler((e) => {
    if (releasing && e.type === "keyup") return false;
    if (d.marking.on) {
      d.marking.key(e);
      return false;
    }
    if (e.type !== "keydown") return true;
    if (ours(e)) {
      e.preventDefault();
      return false;
    }
    // App shortcuts (registry) go to the app, not the shell.
    if (shortcuts.find(e)) return false;
    // AltGr is Ctrl+Alt to Windows, but it types a character.
    // So does a Mac's Option key, unless it is set to be Alt.
    const types = isMac && e.altKey && !e.ctrlKey && !prefs.current.optionIsAlt;
    const code =
      kitty.on && !types && !e.isComposing && !e.getModifierState("AltGraph") && encodeKey(e);
    if (!code) return true;
    e.preventDefault();
    t.input(code);
    return false;
  });
}
