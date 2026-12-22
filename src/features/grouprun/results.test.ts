import { describe, expect, it } from "vitest";
import type { GroupRunEvent } from "$lib/ipc";
import { answer, compared, lastLine, sameAnswers, seconds, verdict } from "./results";

const row = (label: string, over: Partial<GroupRunEvent> = {}): GroupRunEvent => ({
  runId: "r",
  hostId: label,
  label,
  state: "ok",
  exitStatus: 0,
  durationMs: 10,
  stdout: "",
  stderr: "",
  error: null,
  ...over,
});

describe("answers of many hosts", () => {
  it("shows the last line that says something", () => {
    expect(lastLine(row("a", { stdout: "one\r\ntwo\r\n\r\n" }))).toBe("two");
    expect(lastLine(row("a", { error: "Can't reach it", state: "failed" }))).toBe("Can't reach it");
    expect(lastLine(row("a"))).toBe("");
    expect(answer(row("a", { stdout: "out\n", stderr: "err\n" }))).toBe("out\nerr");
  });

  it("puts equal answers together, whatever the line endings", () => {
    const rows = [
      row("a", { stdout: "v1\n" }),
      row("b", { stdout: "v2\n" }),
      row("c", { stdout: "v2\r\n" }),
      row("d", { stdout: "v2\n", exitStatus: 1, state: "failed" }),
      row("e", { state: "skipped" }),
    ];
    const got = sameAnswers(rows);
    expect(got.map((a) => a.rows.map((r) => r.label))).toEqual([["b", "c"], ["a"], ["d"]]);
    expect(verdict(got)).toBe("2 of 4 gave the same answer");
  });

  it("says when all or none agree", () => {
    expect(verdict(sameAnswers([row("a"), row("b")]))).toBe("All 2 gave the same answer");
    expect(verdict(sameAnswers([row("a"), row("b", { stdout: "x" })]))).toBe("2 different answers");
    expect(verdict(sameAnswers([row("a")]))).toBe("");
  });

  it("marks what differs from the common answer", () => {
    expect(compared("a\nx", "a\nb").map((l) => l.differs)).toEqual([false, true]);
    expect(compared("x", "a").map((l) => l.differs)).toEqual([false]);
  });

  it("writes times", () => {
    expect(seconds(1234)).toBe("1.2 s");
    expect(seconds(61_000)).toBe("1 min 1 s");
    expect(seconds(null)).toBe("");
  });
});
