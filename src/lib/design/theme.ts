/** Appearance model: theme, density and motion. Pure functions so they test without a DOM framework. */

import { readJson, readText, safeStorage, scoped, writeJson, writeText } from "$lib/storage";
import {
  type Contrast,
  type CustomTheme,
  customSpec,
  type FamilyId,
  family,
  familySpec,
  isFamilyId,
  isTerminalSetId,
  parseCustom,
  strong,
  type TerminalSetId,
  type ThemeSpec,
  TOKENS,
  themeTokens,
} from "./themes";

export { FAMILIES, type FamilyId } from "./themes";

export const DENSITIES = { compact: 0.8, comfortable: 1, spacious: 1.25 } as const;
export type Density = keyof typeof DENSITIES;

/** How much the interface moves. `system` follows Windows' "Animation effects" setting. */
export const MOTIONS = ["system", "full", "reduced", "off"] as const;
export type MotionPref = (typeof MOTIONS)[number];
/** What the page actually uses: `reduced` keeps fades and colour changes, drops movement and loops. */
export type MotionLevel = Exclude<MotionPref, "system">;

/** Light, dark, or whichever Windows is in. */
export const MODES = ["system", "light", "dark"] as const;
export type Mode = (typeof MODES)[number];

export interface Appearance {
  /** A built-in theme, or "custom". */
  theme: FamilyId | "custom";
  mode: Mode;
  /** Dark is true black. */
  black: boolean;
  /** Blue and orange in place of green and red. */
  safe: boolean;
  /** "high" makes any theme's text and edges stand out more. */
  contrast: Contrast;
  /** Someone's own theme, kept even while a built-in one is in use. */
  custom: CustomTheme | null;
  /** Colours for terminals alone; null follows the theme. */
  terminal: TerminalSetId | null;
  density: Density;
  motion: MotionPref;
}

export const DEFAULT_APPEARANCE: Appearance = {
  theme: "hopsh",
  mode: "system",
  black: false,
  safe: false,
  contrast: "normal",
  custom: null,
  terminal: null,
  density: "comfortable",
  motion: "system",
};

/** Hopsh's look (device-wide): one for every profile, the profile picker and the quick terminal. */
const APP_KEY = "hopsh.appearance.app";
/** Where each profile kept a look of its own, before Hopsh had one for all of them. */
const OLD_KEY = "hopsh.appearance";
/** Per profile: a theme its owner made there was looked for. */
const MOVED_KEY = "hopsh.appearance.moved";

function isDensity(v: unknown): v is Density {
  return typeof v === "string" && Object.hasOwn(DENSITIES, v);
}

function isMotion(v: unknown): v is MotionPref {
  return MOTIONS.some((m) => m === v);
}

/** The system's reduced-motion setting, when it can be read. */
export function systemPrefersReduced(): boolean {
  try {
    return globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  } catch {
    return false;
  }
}

/** The system's dark mode. (While Hopsh picks light or dark itself, its web view reports that.) */
export function systemPrefersDark(): boolean {
  try {
    return globalThis.matchMedia?.("(prefers-color-scheme: dark)").matches ?? true;
  } catch {
    return true;
  }
}

/** The theme an appearance shows, in light or dark. */
export function activeSpec(a: Appearance, systemDark: boolean): ThemeSpec {
  const shade = {
    dark: a.mode === "system" ? systemDark : a.mode === "dark",
    black: a.black,
    safe: a.safe,
  };
  const spec =
    a.theme === "custom" && a.custom
      ? customSpec(a.custom, shade)
      : familySpec(family(isFamilyId(a.theme) ? a.theme : "hopsh"), shade);
  return a.contrast === "high" ? strong(spec) : spec;
}

/** The light themes of Hopsh before it had one theme in two shades. */
const OLD_LIGHT = /(light|latte|dawn|day)$|^paper$/;

/** The theme an older Hopsh called something else, by how its name starts. */
const RENAMED: [RegExp, FamilyId][] = [
  [/^hopr$/, "hopsh"],
  [/^amber$/, "ember"],
  [/^forest$/, "moss"],
  [/^ocean$/, "tide"],
  [/^rose-pine/, "rose-pine"],
  [/^catppuccin/, "catppuccin"],
  [/^tokyo-night/, "tokyo-night"],
  [/^gruvbox/, "gruvbox"],
  [/^everforest/, "everforest"],
];
const renamed = (id: unknown): unknown =>
  RENAMED.find(([was]) => typeof id === "string" && was.test(id))?.[1] ?? id;

/** Looks saved by an older Hopsh: its light themes become light, the others dark. */
function fromOld(r: Record<string, unknown>): Partial<Record<keyof Appearance, unknown>> {
  if (r.mode !== undefined || (r.theme === undefined && r.match === undefined)) return r;
  const id = typeof r.theme === "string" ? r.theme : "";
  return {
    ...r,
    theme: r.match === true && id === "custom" ? "hopsh" : id,
    mode: r.match === true ? "system" : OLD_LIGHT.test(id) ? "light" : "dark",
    black: id === "midnight" || id === "hopsh-contrast-dark",
    safe: id.includes("colorblind"),
    contrast: id.includes("contrast") ? "high" : r.contrast,
  };
}

export function resolveMotion(pref: MotionPref, systemReduced: boolean): MotionLevel {
  if (pref !== "system") return pref;
  return systemReduced ? "reduced" : "full";
}

/** Validate untrusted input (storage, imports); invalid fields fall back to defaults. */
export function parseAppearance(raw: unknown): Appearance {
  if (typeof raw !== "object" || raw === null) return { ...DEFAULT_APPEARANCE };
  const r = fromOld(raw as Record<string, unknown>);
  const custom = parseCustom(r.custom);
  const saved = renamed(r.theme);
  const theme = isFamilyId(saved) || (saved === "custom" && custom) ? saved : null;
  return {
    theme: (theme as FamilyId | "custom" | null) ?? DEFAULT_APPEARANCE.theme,
    mode: MODES.find((m) => m === r.mode) ?? DEFAULT_APPEARANCE.mode,
    black: r.black === true,
    safe: r.safe === true,
    contrast: r.contrast === "high" ? "high" : "normal",
    custom,
    terminal: isTerminalSetId(r.terminal) ? r.terminal : null,
    density: isDensity(r.density) ? r.density : DEFAULT_APPEARANCE.density,
    motion: isMotion(r.motion) ? r.motion : DEFAULT_APPEARANCE.motion,
  };
}

export function applyAppearance(a: Appearance, root: HTMLElement = document.documentElement) {
  root.dataset.theme = a.theme;
  const tokens = themeTokens(activeSpec(a, systemPrefersDark()));
  for (const k of TOKENS) root.style.setProperty(`--${k}`, tokens[k]);
  root.dataset.scheme = tokens.scheme;
  root.dataset.contrast = a.contrast;
  root.style.setProperty("--density", String(DENSITIES[a.density]));
  root.dataset.motion = resolveMotion(a.motion, systemPrefersReduced());
}

/** Hopsh's look. The first time, it starts as the original profile's, so nothing changes. */
export function loadAppearance(storage = safeStorage()): Appearance {
  const fresh = { ...DEFAULT_APPEARANCE };
  const saved = readText(APP_KEY, storage) !== null;
  const look = readJson(saved ? APP_KEY : OLD_KEY, parseAppearance, fresh, storage);
  // A theme made in one profile is offered to all of them, once, unless there is one already.
  const key = scoped(MOVED_KEY);
  const looked = readText(key, storage) !== null;
  const made = looked ? null : readJson(scoped(OLD_KEY), parseAppearance, fresh, storage).custom;
  const moves = !look.custom && !!made;
  if (moves) look.custom = made;
  if (!saved || moves) saveAppearance(look, storage);
  if (!looked) writeText(key, "1", storage);
  return look;
}

export function saveAppearance(a: Appearance, storage = safeStorage()) {
  writeJson(APP_KEY, a, storage);
}
