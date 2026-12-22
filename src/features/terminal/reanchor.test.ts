import { describe, expect, it } from "vitest";
import { needle, reanchor, shows } from "./reanchor";

const rows = (list: string[]) => (i: number) => list[i] ?? null;

describe("finding command rows after a resize", () => {
  it("follows rows that moved and drops the ones that are gone", () => {
    const now = ["$ ls", "a b", "$ pwd", "/home", "$ ", ""];
    const anchors = [
      { line: 0, text: "$ ls" },
      { line: 5, text: "$ pwd" },
      { line: 5, text: "$ gone" },
    ];
    expect(reanchor(anchors, rows(now), 0, 5, 80)).toEqual([0, 2, null]);
  });

  it("keeps the order of equal commands", () => {
    const now = ["$ ls", "x", "$ ls", "x", "$ "];
    const anchors = [
      { line: 2, text: "$ ls" },
      { line: 4, text: "$ ls" },
    ];
    expect(reanchor(anchors, rows(now), 0, 4, 80)).toEqual([0, 2]);
  });

  it("leaves the scrollback alone", () => {
    expect(reanchor([{ line: 1, text: "$ old" }], rows(["", ""]), 10, 20, 80)).toEqual([1]);
  });

  it("knows a wrapped row, and ignores a prompt on the right", () => {
    expect(shows("PS C:\\> echo ask", "PS C:\\> echo asked-ok", 16)).toBe(true);
    expect(needle("~/src > ls          12:30")).toBe("~/src > ls");
    expect(shows("anything", "", 80)).toBe(false);
  });
});
