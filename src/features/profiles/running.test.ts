import { describe, expect, it } from "vitest";
import { named, parts, runs } from "./running";

const none = {
  id: "a",
  terminals: 0,
  tunnels: 0,
  transfers: 0,
  files: 0,
  names: [],
  unlocked: true,
};

describe("what runs in a profile", () => {
  it("says only what there is", () => {
    expect(parts(none)).toEqual([]);
    expect(runs(none)).toBe(0);
    const r = { ...none, terminals: 2, tunnels: 1, files: 1 };
    expect(parts(r)).toEqual(["2 terminals", "1 tunnel", "1 file being edited"]);
    expect(runs(r)).toBe(4);
  });

  it("names terminals once, and not too many", () => {
    expect(named([])).toBe("");
    expect(named(["db", "web", "web"])).toBe("db, web (2)");
    expect(named(["a", "b", "c", "d", "e", "f", "g", "h"])).toBe("a, b, c, d, e, f and 2 more");
  });
});
