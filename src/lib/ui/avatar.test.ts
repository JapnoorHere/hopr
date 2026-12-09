import { describe, expect, it } from "vitest";
import { hueOf, initials } from "./avatar";

describe("initials", () => {
  it.each([
    ["Yelo Beta", "YB"],
    ["Yelo Beta 2", "Y2"],
    ["web-01", "W1"],
    ["production", "PR"],
    ["52.56.57.137", "52"],
    ["सर्वर", "सर"],
    ["  ", "?"],
    ["x", "X"],
  ])("%s is %s", (name, short) => {
    expect(initials(name)).toBe(short);
  });
});

describe("hue", () => {
  it("is always the same for the same place", () => {
    expect(hueOf("group-1")).toBe(hueOf("group-1"));
    expect(new Set(["a", "b", "c", "d", "e", "f"].map(hueOf)).size).toBeGreaterThan(3);
  });

  it("is there for every place, and uses all the colours", () => {
    const hues = Array.from({ length: 500 }, (_, i) => hueOf(`0983b701-af98-${i * 7919}`));
    expect(hues.every((h) => Number.isFinite(h))).toBe(true);
    expect(new Set(hues).size).toBe(8);
  });
});
