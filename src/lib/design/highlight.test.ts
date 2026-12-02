import { describe, expect, it } from "vitest";
import { MIN_OUTLINE, MIN_TEXT_ON_HIGHLIGHT, searchHighlight } from "./highlight";
import { contrast } from "./palettes";
import { FAMILIES, familySpec, TERMINAL_SETS, terminalColors } from "./themes";

const THEMES = [
  ...FAMILIES.flatMap((f) => [familySpec(f, { dark: true }), familySpec(f, { dark: false })]),
  ...TERMINAL_SETS,
];

const HEX = /^#[0-9a-f]{6}$/;

describe("search highlight", () => {
  for (const theme of THEMES) {
    for (const lift of [0, 60]) {
      const c = terminalColors(theme, lift);
      const h = searchHighlight(c, theme.accent);
      const bg = c.background.slice(0, 7);

      it(`${theme.id} (lift ${lift}): every colour is opaque #rrggbb`, () => {
        for (const v of Object.values(h)) expect(v).toMatch(HEX);
      });

      it(`${theme.id} (lift ${lift}): text on a match stays readable`, () => {
        // Each fill has its own text colour, so this holds whatever colour the text had.
        expect(contrast(h.matchBackground, h.matchForeground)).toBeGreaterThanOrEqual(
          MIN_TEXT_ON_HIGHLIGHT,
        );
        expect(contrast(h.activeMatchBackground, h.activeMatchForeground)).toBeGreaterThanOrEqual(
          MIN_TEXT_ON_HIGHLIGHT,
        );
      });

      it(`${theme.id} (lift ${lift}): matches stand out from the page and from each other`, () => {
        expect(contrast(h.matchBorder, bg)).toBeGreaterThanOrEqual(MIN_OUTLINE);
        expect(contrast(h.activeMatchBorder, bg)).toBeGreaterThanOrEqual(4.5);
        // The current match is the stronger block, and differs in lightness, not only hue.
        expect(contrast(h.activeMatchBackground, bg)).toBeGreaterThan(MIN_OUTLINE);
        expect(contrast(h.activeMatchBackground, h.matchBackground)).toBeGreaterThan(1.7);
      });
    }
  }
});
