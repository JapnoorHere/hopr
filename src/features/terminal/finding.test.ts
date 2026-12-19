import { describe, expect, it } from "vitest";
import { countMatches, RecentWalk, rememberSearch } from "./finding";

describe("recent searches", () => {
  it("walks back and forward to what was typed, newest first, each once", () => {
    for (const q of ["error", "timeout", "error", "x"]) rememberSearch(q);
    const walk = new RecentWalk();
    expect(walk.step(1, "dra")).toBe("error");
    expect(walk.step(1, "error")).toBe("timeout");
    expect(walk.step(1, "timeout")).toBeNull();
    expect(walk.step(-1, "timeout")).toBe("error");
    expect(walk.step(-1, "error")).toBe("dra");
    expect(walk.step(-1, "dra")).toBeNull();
  });
});

describe("countMatches", () => {
  it("counts per line, with the bar's options", () => {
    const text = "Error one error\nerrors\nok";
    expect(countMatches(text, "error", {})).toBe(3);
    expect(countMatches(text, "error", { caseSensitive: true })).toBe(2);
    expect(countMatches(text, "error", { wholeWord: true })).toBe(2);
    expect(countMatches(text, "^o", { regex: true })).toBe(1);
    expect(countMatches(text, "x*", { regex: true })).toBe(0);
    expect(() => countMatches(text, "(", { regex: true })).toThrow();
  });
});
