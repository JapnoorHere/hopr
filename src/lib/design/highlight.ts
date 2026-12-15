/**
 * Find-in-terminal highlight colours, worked out per theme so every theme gets the same
 * quality: every match is a solid block of the theme's yellow, the current match a much
 * brighter (dark themes) or deeper (light ones) block of a second hue with a ring. Each fill
 * brings its own text colour, so a match reads the same whatever colour the program printed
 * it in. Colours are opaque #rrggbb (xterm needs that).
 */
import { contrast, hexToOklch, oklchToHex, type TerminalColors } from "./palettes";

export interface SearchHighlight {
  matchBackground: string;
  matchForeground: string;
  matchBorder: string;
  matchOverviewRuler: string;
  activeMatchBackground: string;
  activeMatchForeground: string;
  activeMatchBorder: string;
  activeMatchColorOverviewRuler: string;
}

/** Text on a highlight keeps at least this contrast (WCAG AA for body text). */
export const MIN_TEXT_ON_HIGHLIGHT = 4.5;
/** Outlines stand out from the background at least this much (WCAG non-text contrast). */
export const MIN_OUTLINE = 3;
/** Text on a highlight. */
const INK = "#14120f";
const PAPER = "#ffffff";

/** Fallback hues when a theme's colour is too grey to carry one. */
const AMBER = 85;
const ORANGE = 45;

const hueOf = (hex: string, fallback: number) => {
  const [, C, H] = hexToOklch(hex);
  return C < 0.04 ? fallback : H;
};
const hueGap = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

/** A vivid version of hue `H` that stands out from the background by `min`. */
function outline(bg: string, H: number, C: number, dark: boolean, min: number): string {
  let L = dark ? 0.72 : 0.55;
  for (let i = 0; i < 100 && contrast(oklchToHex(L, C, H), bg) < min; i++) {
    L = dark ? Math.min(1, L + 0.01) : Math.max(0, L - 0.01);
  }
  return oklchToHex(L, C, H);
}

/** Near-black or near-white, whichever reads better on a fill. */
function inkOn(fill: string): string {
  return contrast(fill, INK) >= contrast(fill, PAPER) ? INK : PAPER;
}

/** A solid fill of hue `H` near lightness `L`, moved by `step` until its ink reads on it. */
function solid(L: number, C: number, H: number, step: number): string {
  let l = L;
  let hex = oklchToHex(l, C, H);
  for (let i = 0; i < 60 && contrast(hex, inkOn(hex)) < MIN_TEXT_ON_HIGHLIGHT; i++) {
    l += step;
    hex = oklchToHex(l, C, H);
  }
  return hex;
}

/** Highlight colours for a terminal's colours and the theme's accent. */
export function searchHighlight(c: TerminalColors, accent: string): SearchHighlight {
  const bg = c.background.slice(0, 7);
  const dark = hexToOklch(bg)[0] < 0.6;
  const matchH = hueOf(c.ansi.yellow, AMBER);
  // The current match uses the accent's hue unless it is too close to the matches' yellow.
  const accentH = hueOf(accent, ORANGE);
  const activeH = hueGap(accentH, matchH) >= 35 ? accentH : ORANGE;

  // Dark themes: amber blocks, the current one much brighter. Light themes: marker-pen
  // yellow, the current one much deeper. Either way they differ in lightness, not only hue.
  const matchBackground = dark ? solid(0.66, 0.12, matchH, 0.01) : solid(0.86, 0.15, matchH, 0.01);
  const activeMatchBackground = dark
    ? solid(0.86, 0.13, activeH, 0.01)
    : solid(0.52, 0.17, activeH, -0.01);
  return {
    matchBackground,
    matchForeground: inkOn(matchBackground),
    matchBorder: outline(bg, matchH, 0.13, dark, MIN_OUTLINE),
    matchOverviewRuler: outline(bg, matchH, 0.13, dark, MIN_OUTLINE),
    activeMatchBackground,
    activeMatchForeground: inkOn(activeMatchBackground),
    // The current match's ring is the strongest mark on screen.
    activeMatchBorder: outline(bg, activeH, 0.16, dark, 4.5),
    activeMatchColorOverviewRuler: outline(bg, activeH, 0.16, dark, 4.5),
  };
}
