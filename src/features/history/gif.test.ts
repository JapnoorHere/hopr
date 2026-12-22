import { describe, expect, it } from "vitest";
import { frameTimes, paletteColor } from "./gif";

describe("recordings as pictures", () => {
  it("draws changes, not faster than the picture can show", () => {
    const times = frameTimes(
      [
        [0, "o", "a"],
        [0.01, "o", "b"],
        [5, "o", "c"],
        [6, "m", "marker"],
      ],
      1,
    );
    expect(times).toHaveLength(3);
    expect(times[1]).toBeCloseTo(1 / 12);
    expect(times[2]).toBe(5);
  });

  it("knows the 256 colours", () => {
    const theme = { red: "theme-red", foreground: "fg" };
    expect(paletteColor(1, theme)).toBe("theme-red");
    expect(paletteColor(16, theme)).toMatch(/0{6}$/);
    expect(paletteColor(231, theme)).toMatch(/f{6}$/);
    expect(paletteColor(244, theme)).toMatch(/(80){3}$/);
  });
});
