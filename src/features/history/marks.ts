/** The commands in a recording, for the player's timeline. */
import { type IMarker, Terminal } from "@xterm/xterm";
import { type Mark, parse133, parse633 } from "$features/terminal/shellint";
import type { Cast } from "./cast";

export interface CommandMark {
  /** Which event it ran in: its time depends on whether pauses are skipped. */
  event: number;
  command: string;
  exit: number | null;
}

const MOST = 500;
const RESIZE = /^(\d+)x(\d+)$/;

/** Play the recording into a terminal nobody sees, and read the shell's marks. */
export function commandMarks(cast: Cast): Promise<CommandMark[]> {
  const marks: CommandMark[] = [];
  if (!cast.events.some((e) => e[1] === "o" && e[2].includes("\x1b]")))
    return Promise.resolve(marks);
  const t = new Terminal({
    cols: cast.header.width,
    rows: cast.header.height,
    scrollback: 1000,
    allowProposedApi: true,
  });
  let event = 0;
  let input: { marker: IMarker; col: number } | null = null;
  let typed: string | null = null;
  let running: CommandMark | null = null;
  /** The line at the prompt, when the shell doesn't send it. */
  const read = (): string => {
    if (!input || input.marker.isDisposed) return "";
    const buf = t.buffer.active;
    const end = buf.baseY + buf.cursorY;
    let out = "";
    for (let i = input.marker.line; i <= end; i++)
      out += buf.getLine(i)?.translateToString(true, i === input.marker.line ? input.col : 0) ?? "";
    return out.trim();
  };
  const hear = (m: Mark | null): boolean => {
    if (m?.kind === "input") {
      const marker = t.registerMarker(0);
      input = marker ? { marker, col: t.buffer.active.cursorX } : null;
    } else if (m?.kind === "cmdline") typed = m.command;
    else if (m?.kind === "exec") {
      const command = (typed ?? read()).trim();
      typed = null;
      running = command && marks.length < MOST ? { event, command, exit: null } : null;
      if (running) marks.push(running);
    } else if (m?.kind === "done" && running) {
      running.exit = m.exit;
      running = null;
    }
    return true;
  };
  t.parser.registerOscHandler(133, (d) => hear(parse133(d)));
  t.parser.registerOscHandler(633, (d) => hear(parse633(d)));
  return new Promise((resolve) => {
    cast.events.forEach(([, kind, data], i) => {
      // Runs after the event before was read, so what comes next is this one.
      t.write("", () => {
        event = i;
        const m = kind === "r" ? RESIZE.exec(data) : null;
        if (m) t.resize(Number(m[1]), Number(m[2]));
      });
      if (kind === "o") t.write(data);
    });
    t.write("", () => {
      t.dispose();
      resolve(marks);
    });
  });
}
