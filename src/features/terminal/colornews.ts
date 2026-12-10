/**
 * Tells programs that the terminal's colours changed, when they ask to hear it (mode 2031).
 * Claude Code, Neovim and fish pick colours for a dark or a light screen when they start, and
 * draw again in the right ones on this word. They can also ask at any time (`CSI ? 996 n`).
 * Whoever asks to hear it is told the colours of the moment too: their own question for the
 * background never gets past the console layer of Windows.
 * https://contour-terminal.org/vt-extensions/color-palette-update-notifications/
 */
import type { Terminal } from "@xterm/xterm";

const MODE = 2031;
const QUERY = 996;
/** Dragging in the theme maker changes the colours all the time: one word when it rests. */
const REST_MS = 120;

export interface ColorNews {
  /** The colours are these now. */
  colors(key: string, dark: boolean): void;
  /** What another terminal has to be told to go on where this one was. */
  carry(): string;
  dispose(): void;
}

export function attachColorNews(t: Terminal, send: (text: string) => void): ColorNews {
  let on = false;
  /** The shell asked for itself, before the running command did. */
  let shellAsked = false;
  let dark = true;
  let last: string | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const say = () => send(`\x1b[?997;${dark ? 1 : 2}n`);

  const mode = (value: boolean) => (params: (number | number[])[]) => {
    if (params.includes(MODE)) {
      if (value && !on) say();
      on = value;
    }
    // The other modes in the same sequence are xterm's.
    return false;
  };
  t.parser.registerCsiHandler({ prefix: "?", final: "h" }, mode(true));
  t.parser.registerCsiHandler({ prefix: "?", final: "l" }, mode(false));
  t.parser.registerCsiHandler({ prefix: "?", final: "n" }, (params) => {
    if (params[0] !== QUERY) return false;
    say();
    return true;
  });
  t.parser.registerCsiHandler({ prefix: "?", intermediates: "$", final: "p" }, (params) => {
    if (params[0] !== MODE) return false;
    send(`\x1b[?${MODE};${on ? 1 : 2}$y`);
    return true;
  });
  t.parser.registerEscHandler({ final: "c" }, () => {
    on = false;
    return false;
  });
  // A program that was stopped can't switch it off: the word would be typed at the prompt.
  const command = (data: string) => {
    if (/^C(;|$)/.test(data)) shellAsked = on;
    else if (/^D(;|$)/.test(data)) {
      on = shellAsked;
      if (!on) clearTimeout(timer);
    }
    return false;
  };
  t.parser.registerOscHandler(133, command);
  t.parser.registerOscHandler(633, command);

  return {
    colors(key, isDark) {
      dark = isDark;
      if (key === last) return;
      const first = last === null;
      last = key;
      if (first) return;
      clearTimeout(timer);
      timer = setTimeout(() => on && say(), REST_MS);
    },
    carry: () => (on ? `\x1b[?${MODE}h` : ""),
    dispose: () => clearTimeout(timer),
  };
}
