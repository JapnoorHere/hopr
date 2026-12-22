/**
 * Windows consoles. When a terminal grows, xterm brings lines back from the scrollback, but a
 * Windows console adds empty rows below instead; without telling xterm, what is typed next
 * lands on another row than its prompt. Every such console, here or behind SSH, starts by
 * asking for its own key format (mode 9001), which nothing else uses.
 */
import type { Terminal } from "@xterm/xterm";
import type { TerminalSession } from "./terminal-session.svelte";

const WIN32_INPUT = 9001;
/** Any build that wraps lines again by itself (Windows 11, Server 2022 and later). */
const BUILD = 22_621;

export function watchWindowsConsole(t: Terminal, session: TerminalSession) {
  const tell = () => {
    session.windowsConsole = true;
    t.options.windowsPty = { backend: "conpty", buildNumber: BUILD };
  };
  // A session shown again (moved to another window) said it long ago.
  if (session.windowsConsole || /^[A-Za-z]:/.test(session.cwd ?? "")) tell();
  t.parser.registerCsiHandler({ prefix: "?", final: "h" }, (params) => {
    if (params.includes(WIN32_INPUT)) tell();
    return false; // the mode itself is xterm's to handle
  });
}
