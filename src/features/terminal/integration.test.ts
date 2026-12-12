import { Terminal } from "@xterm/xterm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { attachShellIntegration, type ShellIntegration } from "./integration";
import type { CommandDone, TerminalSession } from "./terminal-session.svelte";

const E = "\x1b";
const A = `${E}]133;A\x07`;
const B = `${E}]133;B\x07`;
const C = `${E}]133;C\x07`;
const D = (exit: number) => `${E}]133;D;${exit}\x07`;
const PROMPT = "PS C:\\Users\\dev> ";

let t: Terminal;
let shell: ShellIntegration;
let done: CommandDone[];
const write = (s: string) => new Promise<void>((r) => t.write(s, r));
/** Everything after the last output: marks settle on their rows. */
const settle = () => new Promise((r) => setTimeout(r, 420));
const prompt = () => write(`${A}${PROMPT}${B}`);
const run = async (command: string, output: string, exit = 0) => {
  await write(`${command}\r\n${C}${output}${D(exit)}`);
  await prompt();
};
/** The rows with text that are known as prompts. */
const rows = () => {
  const out: string[] = [];
  for (let i = 0; i < t.buffer.active.length; i++) {
    const text = t.buffer.active.getLine(i)?.translateToString(true).trimEnd();
    if (text && shell.isPrompt(i)) out.push(text);
  }
  return out;
};

beforeEach(async () => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  t = new Terminal({ cols: 60, rows: 20, allowProposedApi: true });
  done = [];
  const session = {
    target: { kind: "local", shellId: "pwsh" },
    environment: null,
    running: null,
    commandFinished: (d: CommandDone) => done.push(d),
  } as unknown as TerminalSession;
  shell = attachShellIntegration(t, document.createElement("div"), session);
  await prompt();
});

/** The ways a screen is cleared: erased at once, or row by row as Windows consoles do. */
const CLEARS: Record<string, string> = {
  "erase the screen": `${E}[H${E}[2J`,
  "and the scrollback": `${E}[H${E}[2J${E}[3J`,
  "erase from the top": `${E}[H${E}[J`,
  "row by row": `${E}[H${Array.from({ length: 20 }, (_, i) => `${E}[${i + 1};1H${E}[K`).join("")}${E}[H`,
  "a full reset": `${E}c`,
};

describe("clearing the screen", () => {
  for (const [name, clear] of Object.entries(CLEARS))
    it(`forgets what was on it (${name})`, async () => {
      await run("nope", "not found\r\n", 1);
      await run("nope", "not found\r\n", 1);
      expect(shell.hasPrompts()).toBe(true);
      await write(`clear\r\n${C}${clear}${D(0)}`);
      await prompt();
      await settle();
      expect(rows()).toEqual([PROMPT.trimEnd()]);
      // No finished command is left on the empty rows below it.
      expect(shell.commandRows()).toBeNull();
      await run("echo hi", "hi\r\n");
      expect(done.at(-1)?.command).toBe("echo hi");
    });

  it("finds the prompt again when the shell draws it anew without a word (Ctrl+L)", async () => {
    await run("nope", "not found\r\n", 1);
    await write(`${CLEARS["row by row"]}${PROMPT}echo hi`);
    await settle();
    expect(shell.typing()?.text).toBe("echo hi");
    expect(shell.waiting()).toBe(true);
    await write(`\r\n${C}hi\r\n${D(0)}`);
    expect(done.at(-1)?.command).toBe("echo hi");
  });

  it("follows a prompt announced before the clearing and drawn after it (PowerShell)", async () => {
    await run("nope", "not found\r\n", 1);
    await write(`${A}${CLEARS["row by row"]}${PROMPT}${B}`);
    expect(rows()).toEqual([PROMPT.trimEnd()]);
    await run("echo hi", "hi\r\n");
    await settle();
    expect(rows()).toEqual([`${PROMPT}echo hi`, PROMPT.trimEnd()]);
  });

  it("calls only a real command failed", async () => {
    await run("nope", "not found\r\n", 1);
    await write(`\r\n${D(1)}`);
    await prompt();
    expect(done.at(-1)?.command).toBe("nope");
  });

  it("finds the prompt again after Hopsh's own Clear", async () => {
    await run("nope", "not found\r\n", 1);
    await write("echo typed");
    t.clear();
    shell.cleared();
    expect(shell.typing()?.text).toBe("echo typed");
    expect(shell.isPrompt(0)).toBe(true);
    await write(`\r\n${C}typed\r\n${D(0)}`);
    expect(done.at(-1)?.command).toBe("echo typed");
  });

  it("keeps the commands above what a program erased", async () => {
    await run("one", "1\r\n");
    await run("two", `2\r\n${E}[2A${E}[J`);
    await settle();
    expect(rows()[0]).toBe(`${PROMPT}one`);
    expect(rows().join()).not.toContain("two");
  });
});
