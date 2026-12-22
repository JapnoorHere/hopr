import { describe, expect, it } from "vitest";
import { ago, byDay, clockTime, day, fullTime, span } from "./time";

const now = new Date(2026, 11, 24, 15, 0, 0).getTime();
const at = (...d: [number, number, number, number, number]) => new Date(...d).toISOString();

describe("ago", () => {
  it("counts minutes, hours, days, then gives the date", () => {
    expect(ago(at(2026, 11, 24, 15, 0), now)).toBe("Just now");
    expect(ago(at(2026, 11, 24, 14, 55), now)).toBe("5 min ago");
    expect(ago(at(2026, 11, 24, 12, 0), now)).toBe("3 h ago");
    expect(ago(at(2026, 11, 23, 23, 0), now)).toBe("Yesterday");
    expect(ago(at(2026, 11, 20, 23, 0), now)).toBe("4 days ago");
    expect(ago(at(2026, 9, 1, 9, 0), now)).toMatch(/1/);
    expect(ago(at(2025, 9, 1, 9, 0), now)).toMatch(/2025/);
  });

  it("says nothing about a missing or broken date", () => {
    expect(ago(null, now)).toBe("");
    expect(ago("nope", now)).toBe("");
    expect(fullTime("nope")).toBe("");
  });
});

describe("span", () => {
  it("uses the two largest useful units", () => {
    expect(span(45_000)).toBe("45 s");
    expect(span(12 * 60_000)).toBe("12 min");
    expect(span(185 * 60_000)).toBe("3 h 5 min");
    expect(span(2 * 3_600_000)).toBe("2 h");
  });
});

describe("days", () => {
  const now = new Date(2026, 11, 24, 15, 0).getTime();
  const at = (d: number, h: number) => new Date(2026, 11, d, h).toISOString();

  it("groups by calendar day", () => {
    const list = [at(24, 9), at(24, 1), at(23, 23), at(20, 8)];
    const groups = byDay(list, (x) => x, now);
    expect(groups.map((g) => g.items.length)).toEqual([2, 1, 1]);
    expect(groups.slice(0, 2).map((g) => g.day)).toEqual(["Today", "Yesterday"]);
  });

  it("has nothing to say about a bad date", () => {
    expect(day("nope", now)).toBe("");
    expect(clockTime("nope")).toBe("");
  });
});
