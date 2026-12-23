/**
 * Shell integration on an xterm (OSC 133/633/7): prompt marks to jump between, command blocks
 * with exit chips and a pinned header, click-to-move on the line being typed, and commands
 * read back from typing when the shell sends no marks.
 */
import type { IMarker, Terminal } from "@xterm/xterm";
import { CommandBlocks, type Entry } from "./blocks";
import type { Rows } from "./fast-search";
import { findFix } from "./fixes";
import type { Typing } from "./ghosttext";
import { prefs } from "./prefs.svelte";
import { CommandTracker, type Mark, parse133, parse633, parseOsc7, parseOsc9 } from "./shellint";
import type { TerminalSession } from "./terminal-session.svelte";

const encoder = new TextEncoder();

export interface ShellIntegration {
  /** Scroll to the previous (-1) or next (1) prompt. */
  jumpPrompt(dir: -1 | 1): void;
  hasPrompts(): boolean;
  /** The rows of the command shown at the bottom of the view (or the last one). They follow
   *  the text as it scrolls. */
  commandRows(): (() => Rows | null) | null;
  /** What is typed at the prompt so far; null when no prompt is waiting. */
  typing(): Typing | null;
  /** The whole line at the cursor. `exact`: without its prompt. */
  line(): { text: string; exact: boolean };
  /** What the user typed, so commands can be read back when the shell sends no marks. */
  typed(s: string): void;
}

export function attachShellIntegration(
  t: Terminal,
  host: HTMLElement,
  session: TerminalSession,
): ShellIntegration {
  // Shell integration (OSC 133/633/7): commands with exit codes, cwd, prompt marks.
  type Spot = { marker: IMarker; col: number };
  let inputAt: Spot | null = null;
  /** The prompt being typed at, or whose command runs. */
  let current: Entry | null = null;
  /** Where the running command's output starts (OSC 133;C). */
  let outAt: IMarker | null = null;
  const spot = (): Spot | null => {
    const marker = t.registerMarker(0);
    return marker ? { marker, col: t.buffer.active.cursorX } : null;
  };
  /** Text from a spot to the cursor: what was typed at the prompt. */
  const readFrom = (s: Spot): string => {
    const buf = t.buffer.active;
    if (s.marker.isDisposed || s.marker.line < 0) return "";
    const end = buf.baseY + buf.cursorY;
    let out = "";
    for (let i = s.marker.line; i <= end; i++) {
      const line = buf.getLine(i);
      if (!line) break;
      const text = line.translateToString(true, i === s.marker.line ? s.col : 0);
      out += (i > s.marker.line && !line.isWrapped ? "\n" : "") + text;
    }
    return out.trim();
  };
  const typing = (at: Spot | null): Typing | null => {
    const buf = t.buffer.active;
    if (!at || at.marker.isDisposed || buf.type === "alternate") return null;
    const from = at.marker.line;
    const to = buf.baseY + buf.cursorY;
    if (from < 0 || to < from || to - from > 20) return null;
    let text = "";
    for (let i = from; i <= to; i++) {
      const line = buf.getLine(i);
      // A second line of input (a loop, a quote left open): nothing to guess.
      if (!line || (i > from && !line.isWrapped)) return null;
      const start = i === from ? at.col : 0;
      text += line.translateToString(false, start, i === to ? buf.cursorX : undefined);
    }
    const after = buf.getLine(to)?.translateToString(false, buf.cursorX) ?? "";
    if (buf.getLine(to + 1)?.isWrapped) return null;
    // Text further right (a prompt on the right side) leaves the room up to it. Text right
    // here is the middle of the line, or the shell's own suggestion.
    const free = after.length - after.trimStart().length;
    return { text, room: free === after.length ? free : free - 1 };
  };
  /** The line the cursor is on, with the rows it wraps over. */
  const screenLine = (): string => {
    const buf = t.buffer.active;
    let from = buf.baseY + buf.cursorY;
    while (from > 0 && buf.getLine(from)?.isWrapped) from--;
    let text = "";
    for (let i = from; i === from || buf.getLine(i)?.isWrapped; i++)
      text += buf.getLine(i)?.translateToString(!buf.getLine(i + 1)?.isWrapped) ?? "";
    return text;
  };
  const blocks = new CommandBlocks(t, session, (rows) => {
    // The line being typed moved along with its prompt.
    if (!inputAt || inputAt.marker.isDisposed) return;
    const buf = t.buffer.active;
    const marker = t.registerMarker(inputAt.marker.line + rows - buf.baseY - buf.cursorY);
    inputAt = marker ? { marker, col: inputAt.col } : null;
  });

  // Click on the line being typed to move the cursor there (arrow keys are sent). Only
  // at a prompt that shell integration recognised, never in full-screen programs.
  host.addEventListener("mouseup", (e) => {
    if (e.button !== 0 || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
    if (!inputAt || t.hasSelection() || t.modes.mouseTrackingMode !== "none") return;
    const buf = t.buffer.active;
    if (buf.type === "alternate" || buf.viewportY !== buf.baseY) return;
    const screen = t.element?.querySelector<HTMLElement>(".xterm-screen");
    if (!screen) return;
    const r = screen.getBoundingClientRect();
    const col = Math.floor(((e.clientX - r.left) / r.width) * t.cols);
    const row = Math.floor(((e.clientY - r.top) / r.height) * t.rows);
    if (row !== buf.cursorY) return;
    const start = inputAt.marker.line === buf.baseY + buf.cursorY ? inputAt.col : 0;
    const target = Math.max(start, Math.min(col, t.cols - 1));
    const dx = target - buf.cursorX;
    if (dx === 0) return;
    session.write(encoder.encode((dx > 0 ? "\x1b[C" : "\x1b[D").repeat(Math.abs(dx))));
  });
  const tracker = new CommandTracker(() => (inputAt ? readFrom(inputAt) : ""));
  const onMark = (m: Mark | null): boolean => {
    if (!m) return true;
    if (m.kind === "prompt" && !tracker.running) {
      const marker = t.registerMarker(0);
      current = marker ? blocks.prompt(marker) : null;
    } else if (m.kind === "input" && !tracker.running) {
      inputAt = spot();
      // Shells that send only B still get a prompt mark.
      if (!current && inputAt) current = blocks.prompt(inputAt.marker);
      if (current) blocks.read(current);
    } else if (m.kind === "cwd") {
      session.cwd = m.path;
    }
    const done = tracker.mark(m);
    session.integrated = tracker.integrated;
    if (m.kind === "exec") {
      session.running = tracker.command;
      session.fix = null;
      inputAt = null;
      outAt = t.registerMarker(0) ?? null;
      if (current) {
        blocks.read(current);
        current.out = outAt;
      }
    }
    if (done || m.kind === "prompt") session.running = null;
    if (done) {
      if (current) blocks.finish(current, done);
      if (done.exit && current && prefs.current.quickFixes) {
        const windows =
          session.target.kind === "local" && /^(pwsh|powershell|cmd)$/.test(session.target.shellId);
        const output = session.lastOutput?.() ?? "";
        session.fix = findFix({ command: done.command, output, windows });
      }
      outAt = null;
      current = null;
      session.commandFinished(done, true);
    }
    return true;
  };
  t.parser.registerOscHandler(133, (data) => onMark(parse133(data)));
  t.parser.registerOscHandler(633, (data) => onMark(parse633(data)));
  t.parser.registerOscHandler(7, (data) => {
    const path = parseOsc7(data);
    return onMark(path ? { kind: "cwd", path } : null);
  });
  t.parser.registerOscHandler(9, (data) => {
    const path = parseOsc9(data);
    // Other OSC 9 uses (progress, notifications) aren't ours.
    return path ? onMark({ kind: "cwd", path }) : false;
  });
  t.buffer.onBufferChange((b) => {
    session.fullScreen = b.type === "alternate";
  });

  // Without shell integration, commands are read back from what was typed: from the
  // first key after a prompt to Enter (approximate: no exit code, no full-screen apps).
  let typedAt: Spot | null = null;
  const forgetTyped = () => {
    typedAt?.marker.dispose();
    typedAt = null;
  };
  const watchTyped = (s: string) => {
    if (tracker.integrated || t.buffer.active.type === "alternate") return forgetTyped();
    if (s === "\r") {
      const command = typedAt ? readFrom(typedAt) : "";
      forgetTyped();
      // A masked password prompt echoes only marks: nothing worth keeping.
      if (command && !/^[*•]+$/.test(command))
        session.commandFinished({ command, exit: null, cwd: session.cwd, durationMs: 0 }, false);
    } else if (s.includes("\r") || s === "\x03" || s === "\x04") {
      forgetTyped(); // pasted lines, Ctrl+C, Ctrl+D
    } else if (!typedAt && s.charCodeAt(0) >= 0x20) {
      typedAt = spot();
    }
  };

  return {
    jumpPrompt: (dir) => {
      const top = t.buffer.active.viewportY;
      const lines = blocks.prompts.map((m) => m.line).filter((l) => l >= 0);
      const target = dir < 0 ? lines.filter((l) => l < top).at(-1) : lines.find((l) => l > top);
      if (target !== undefined) t.scrollToLine(target);
      else if (dir > 0) t.scrollToBottom();
    },
    commandRows: () => {
      const bottom = t.buffer.active.viewportY + t.rows - 1;
      // Nothing running: the last command that finished above the bottom of the view.
      if (!outAt || !current) return blocks.rowsAbove(bottom);
      const running = current;
      return () =>
        running.prompt.isDisposed
          ? null
          : { from: running.prompt.line, to: t.buffer.active.length - 1 };
    },
    hasPrompts: () => blocks.prompts.length > 0,
    // Without shell integration: from the first key typed. A password shows nothing, so
    // nothing is guessed for it.
    typing: () => typing(tracker.integrated ? inputAt : typedAt),
    line: () => {
      const at = typing(inputAt);
      return at && inputAt
        ? { text: readFrom(inputAt), exact: true }
        : { text: screenLine(), exact: false };
    },
    typed: watchTyped,
  };
}
