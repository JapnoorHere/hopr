import { describe, expect, it } from "vitest";
import {
  CommandTracker,
  parse133,
  parse633,
  parseOsc7,
  parseOsc9,
  SNIPPETS,
  unescape633,
} from "./shellint";

describe("shell integration parsing", () => {
  it("reads the folder Windows shells report (OSC 9;9)", () => {
    expect(parseOsc9("9;C:\\Users\\me")).toBe("C:/Users/me");
    expect(parseOsc9('9;"D:\\a b"')).toBe("D:/a b");
    expect(parseOsc9("4;1;50")).toBeNull();
  });
  it("reads OSC 133 marks", () => {
    expect(parse133("A")).toEqual({ kind: "prompt" });
    expect(parse133("A;cl=m;aid=3")).toEqual({ kind: "prompt" });
    expect(parse133("B")).toEqual({ kind: "input" });
    expect(parse133("C")).toEqual({ kind: "exec" });
    expect(parse133("D;0")).toEqual({ kind: "done", exit: 0 });
    expect(parse133("D;127")).toEqual({ kind: "done", exit: 127 });
    expect(parse133("D")).toEqual({ kind: "done", exit: null });
    expect(parse133("D;aid=3")).toEqual({ kind: "done", exit: null });
    expect(parse133("Z")).toBeNull();
  });

  it("reads OSC 633 command lines with VS Code escaping", () => {
    expect(unescape633(String.raw`echo a\x3bb \\ c`)).toBe("echo a;b \\ c");
    expect(parse633(String.raw`E;ls -la\x3b pwd;nonce123`)).toEqual({
      kind: "cmdline",
      command: "ls -la; pwd",
    });
    expect(parse633("P;Cwd=/srv/app")).toEqual({ kind: "cwd", path: "/srv/app" });
    expect(parse633("D;1")).toEqual({ kind: "done", exit: 1 });
  });

  it("reads OSC 7 working directories", () => {
    expect(parseOsc7("file://web-1/srv/my%20app")).toBe("/srv/my app");
    expect(parseOsc7("file:///home/me")).toBe("/home/me");
    expect(parseOsc7("file://localhost/C:/Users/me")).toBe("C:/Users/me");
    expect(parseOsc7("http://x/y")).toBeNull();
  });
});

describe("CommandTracker", () => {
  function tracker(typed = "ls -la") {
    let now = 1000;
    const t = new CommandTracker(
      () => typed,
      () => now,
    );
    return { t, tick: (ms: number) => (now += ms) };
  }

  it("turns A B C D into a finished command with exit code, cwd and duration", () => {
    const { t, tick } = tracker();
    t.mark({ kind: "cwd", path: "/srv" });
    expect(t.mark({ kind: "prompt" })).toBeNull();
    t.mark({ kind: "input" });
    t.mark({ kind: "exec" });
    expect(t.running).toBe(true);
    tick(1500);
    expect(t.mark({ kind: "done", exit: 2 })).toEqual({
      command: "ls -la",
      exit: 2,
      cwd: "/srv",
      durationMs: 1500,
    });
    expect(t.integrated).toBe(true);
  });

  it("prefers the shell's own command line and ignores repeated or early marks", () => {
    const { t } = tracker("garbled");
    // D before any command (the prompt drawn right after integration was installed).
    expect(t.mark({ kind: "done", exit: 0 })).toBeNull();
    t.mark({ kind: "prompt" });
    t.mark({ kind: "input" });
    t.mark({ kind: "cmdline", command: "make test" });
    t.mark({ kind: "exec" });
    t.mark({ kind: "exec" }); // bash's DEBUG trap fires per simple command
    t.mark({ kind: "prompt" }); // a mark printed by the command's own output
    const done = t.mark({ kind: "done", exit: 0 });
    expect(done?.command).toBe("make test");
    expect(t.mark({ kind: "done", exit: 0 })).toBeNull();
  });
});

describe("a shell in a shell", () => {
  it("ends the command that opened it, and starts over", () => {
    let now = 0;
    const t = new CommandTracker(
      () => "sudo su",
      () => now,
    );
    expect(t.opened()).toBeNull();
    t.mark({ kind: "prompt" });
    t.mark({ kind: "input" });
    t.mark({ kind: "exec" });
    now = 5000;
    expect(t.opened()).toEqual({ command: "sudo su", exit: null, cwd: null, durationMs: 0 });
    expect(t.running).toBe(false);
    expect(t.integrated).toBe(false);
    // Left with Ctrl+D: the outer shell's result for it isn't another command.
    expect(t.mark({ kind: "done", exit: 0 })).toBeNull();
    t.mark({ kind: "prompt" });
    expect(t.integrated).toBe(true);
  });
});

describe("snippets", () => {
  it("are single lines with every mark", () => {
    for (const [shell, s] of Object.entries(SNIPPETS)) {
      expect(s, shell).not.toContain("\n");
      expect(s, shell).toContain("133;D");
      expect(s, shell).toContain("133;C");
      expect(s, shell).toContain("]7;file://");
    }
    // The person's own PROMPT_COMMAND still runs.
    expect(SNIPPETS.bash).toContain("$" + "{PROMPT_COMMAND[*]-}");
  });
});
