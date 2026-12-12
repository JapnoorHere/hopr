/**
 * Themes. A family names a tint and an accent; light and dark, and black, are made from it, and
 * every colour on screen is worked out in OKLCH so that it can always be read. A theme people
 * make themselves is a family of their own.
 */
import { type Ansi16, contrast, hexToOklch, oklchToHex, type TerminalColors } from "./palettes";
import { ANSI, FAMILIES, type Family, type Sheet, TERMINAL_SETS } from "./themes.data";

export { FAMILIES, TERMINAL_SETS } from "./themes.data";

export const TOKENS = [
  // The sheet people work on.
  "bg",
  // The frame around it: the side menu and the window's edge.
  "surface-1",
  // A quiet fill on the sheet: fields, code, the row under the pointer.
  "surface-2",
  // What floats: menus, dialogs, cards that open.
  "surface-3",
  // The item under the pointer on any of them.
  "surface-4",
  "border",
  "border-strong",
  "border-control",
  "text",
  "text-muted",
  "text-faint",
  // Large words that step back: the first line of a two-line title, idle numbers.
  "text-quiet",
  "accent",
  "accent-fg",
  // What is selected: a wash of the accent, and the text on it.
  "tonal",
  "tonal-fg",
  // The one main button of a screen: the theme's brightest colour.
  "primary",
  "primary-fg",
  // Small notes over everything (tips, toasts): the other way round from the page.
  "inverse",
  "inverse-fg",
  // Something is running, healthy or on: dots, lines, switches. Never words. The theme's own colour.
  "live",
  // The soft fill of what is active: a corner, the body, a light spot, the far corner.
  "mesh-1",
  "mesh-2",
  "mesh-3",
  "mesh-4",
  "mesh-fg",
  "glow",
  // The small label on something that just worked.
  "badge",
  "badge-fg",
  // Something worked: ticks and short words. The theme's own colour too.
  "success",
  // Lines that are new in a comparison of two files: green everywhere, next to the red ones.
  "added",
  "warning",
  "danger",
  "danger-soft",
  "scheme",
] as const;
export type Token = (typeof TOKENS)[number];
export type Tokens = Record<Token, string>;

export type Contrast = "normal" | "high";

/** Four soft colours: a corner, the body, a light spot, the far corner. */
export type Mesh = readonly [string, string, string, string];

/** Everything needed to colour the window or a terminal. */
export interface ThemeSpec {
  id: string;
  name: string;
  /** #rrggbb */
  bg: string;
  text: string;
  accent: string;
  /** The main buttons, when not the accent. */
  fill?: string;
  /** The soft fill of what is active; worked out from the main colour when there is none. */
  mesh?: Mesh;
  /** The small label on something that worked, when not the light corner of the fill. */
  badge?: string;
  /** Selected things are plain grey, so that colour only means "running". */
  calm?: boolean;
  /** Blue and orange say good and bad, for colour blindness, in every theme. */
  safe?: boolean;
  ansi: Ansi16;
  /** Chroma and hue of the surfaces around the page (the page itself can be plain white). */
  tint?: readonly [number, number];
  /** "high" pushes text and edges much further apart. */
  contrast?: Contrast;
}

/** A theme whose every colour was chosen by hand (made in an older Hopsh, or brought in). */
export interface FixedTheme {
  bg: string;
  text: string;
  accent: string;
  ansi: Ansi16;
}
/** A theme made in Settings: a tint, how strong it is (0 to 1), and an accent. */
export interface OwnTheme {
  hue: number;
  strength: number;
  accent: string;
}
export type CustomTheme = FixedTheme | OwnTheme;

export type FamilyId = (typeof FAMILIES)[number]["id"];
export type TerminalSetId = (typeof TERMINAL_SETS)[number]["id"];

export const isFamilyId = (v: unknown): v is FamilyId => FAMILIES.some((f) => f.id === v);
export const isTerminalSetId = (v: unknown): v is TerminalSetId =>
  TERMINAL_SETS.some((s) => s.id === v);

/** How a family is shown. */
export interface Shade {
  dark: boolean;
  /** Dark only: the page is true black. */
  black?: boolean;
  /** Blue and orange in place of green and red. */
  safe?: boolean;
}

const LIGHT_TINT = 0.02;
const DARK_TINT = 0.034;

/** A family in light or dark. */
export function familySpec(f: Family, { dark, black = false, safe = false }: Shade): ThemeSpec {
  const [aL, aC, aH] = hexToOklch(f.accent);
  const about = {
    id: `${f.id}-${dark ? "dark" : "light"}`,
    name: f.name,
    mesh: f.mesh?.[dark ? "dark" : "light"],
    badge: f.badge,
    calm: f.calm,
    safe,
  };
  if (!dark) {
    const c = f.light * LIGHT_TINT;
    return {
      ...about,
      bg: f.paper?.bg ?? "#ffffff",
      text: f.paper?.text ?? oklchToHex(0.225, Math.min(c, 0.012), f.hue),
      accent: oklchToHex(Math.min(aL, 0.56), aC, aH),
      fill: f.fill,
      ansi: safe ? ANSI.lightSafe : (f.paper?.ansi ?? ANSI.light),
      tint: f.calm ? [c, f.hue] : tintOf(f.paper, c, f.hue),
    };
  }
  const c = f.dark * DARK_TINT;
  // A dark fill would vanish on a dark page: the accent takes its place.
  const fill = f.nightFill ?? (f.fill && hexToOklch(f.fill)[0] > 0.5 ? f.fill : undefined);
  const tint: [number, number] = f.calm ? [c, 145] : tintOf(f.night, c, f.hue);
  return {
    ...about,
    bg: black ? "#000000" : (f.night?.bg ?? oklchToHex(0.223, c, f.hue)),
    text: f.night?.text ?? oklchToHex(0.94, Math.min(c, 0.008), f.hue),
    accent: f.glow ?? oklchToHex(Math.max(aL, 0.8), Math.min(aC, 0.13), aH),
    fill,
    ansi: safe ? ANSI.darkSafe : (f.night?.ansi ?? ANSI.dark),
    tint: black ? [tint[0] * 0.7, tint[1]] : tint,
  };
}

/** Any theme with text and edges that stand out more. A mid-grey page gets darker for it. */
export function strong(spec: ThemeSpec): ThemeSpec {
  const [L, C, H] = hexToOklch(spec.bg);
  const bg = L > 0.2 && L < 0.6 ? oklchToHex(0.2, C, H) : spec.bg;
  return { ...spec, bg, contrast: "high" };
}

/** The frame around a page with published colours takes their tint, so they stay together. */
function tintOf(sheet: Sheet | undefined, c: number, hue: number): [number, number] {
  if (!sheet?.text) return [c, hue];
  const [, C, H] = hexToOklch(sheet.bg);
  return [Math.min(C, 0.05), H];
}

export const family = (id: FamilyId): Family =>
  FAMILIES.find((f) => f.id === id) ?? (FAMILIES[0] as Family);

export const OWN_NAME = "Your theme";

/** Someone's own theme. A fixed one looks the same in light and dark. */
export function customSpec(c: CustomTheme, shade: Shade): ThemeSpec {
  if ("bg" in c) return { id: "custom", name: OWN_NAME, ...c };
  const own = { ...c, id: "custom", name: OWN_NAME, feel: "", light: c.strength, dark: c.strength };
  return { ...familySpec(own, shade), id: "custom" };
}

/** What a server or shell can have as its own terminal colours. */
export const TERMINAL_CHOICES: readonly { id: string; name: string }[] = [
  ...FAMILIES.filter((f) => !("known" in f)),
  ...TERMINAL_SETS,
];
/** Hopsh's own theme had the app's old name; a server can still have that saved. */
const today = (id: unknown) => (id === "hopr" ? "hopsh" : id);
export const terminalChoice = (id: unknown) => TERMINAL_CHOICES.find((c) => c.id === today(id));

/** The colours a terminal can have to itself: a set, or a family in the shade the app is in. */
export function terminalSpec(saved: string | null | undefined, app: ThemeSpec): ThemeSpec {
  const id = today(saved);
  const set = TERMINAL_SETS.find((s) => s.id === id);
  if (set) return set;
  return isFamilyId(id) ? familySpec(family(id), { dark: isDark(app) }) : app;
}

export function isDark(spec: ThemeSpec): boolean {
  return hexToOklch(spec.bg)[0] < 0.6;
}

const n = (v: number) => Number(v.toFixed(4));
const lch = (L: number, C: number, H: number, alpha?: number) =>
  `oklch(${n(L)} ${n(C)} ${n(H)}${alpha === undefined ? "" : ` / ${alpha}`})`;
const css = (hex: string) => lch(...hexToOklch(hex));

/** Minimum contrast against the layers text sits on (WCAG 2 ratios). */
const FLOORS = {
  normal: { text: 7, muted: 5, faint: 4.5, status: 4.5, accent: 4.5, onAccent: 4.5, control: 3 },
  high: { text: 14, muted: 10, faint: 7.5, status: 7, accent: 7, onAccent: 7, control: 4.5 },
} as const;
const MIN = FLOORS.normal;

/**
 * Move a colour's lightness away from `against` (towards light on dark themes, towards dark on
 * light ones) just far enough to reach `min` contrast. Hue and chroma stay, so the theme's feel
 * does too; colours that already read well don't move.
 */
function readable(L: number, C: number, H: number, against: string, min: number, lighter: boolean) {
  let l = L;
  for (let i = 0; i < 200 && contrast(oklchToHex(l, C, H), against) < min; i++) {
    l = lighter ? Math.min(1, l + 0.005) : Math.max(0, l - 0.005);
    if (l === 0 || l === 1) break;
  }
  return l;
}

/** The lightness of the frame, a quiet fill, what floats, and what is highlighted. */
function layers(L: number, dark: boolean): [number, number, number, number] {
  if (!dark) return [L - 0.037, L - 0.037, L, L - 0.078];
  // On (almost) black there is nothing darker, so the frame is the lighter one.
  return L < 0.16
    ? [L + 0.165 - L * 0.6, L + 0.17, L + 0.2, L + 0.255]
    : [L - (L < 0.2 ? 0.05 : 0.036), L + 0.036, L + 0.05, L + 0.082];
}

/** The soft fill for a theme that doesn't name one: its main colour, light enough (or, in the
 *  dark, deep enough) for the words on it. The lit corner leans towards yellow. */
function meshOf(c: number, h: number, dark: boolean): Mesh {
  const k = Math.min(c, 0.15);
  const lean = h > 110 && h < 290 ? h - 34 : h + 34;
  return dark
    ? [
        oklchToHex(0.44, k * 0.55, lean),
        oklchToHex(0.38, k * 0.6, h),
        oklchToHex(0.45, k * 0.6, h),
        oklchToHex(0.31, k * 0.45, h),
      ]
    : [
        oklchToHex(0.92, k * 0.75, lean),
        oklchToHex(0.85, k * 0.8, h),
        oklchToHex(0.93, k * 0.4, h),
        oklchToHex(0.76, k, h),
      ];
}

/** Every design token for a theme, as CSS colours. */
export function themeTokens(spec: ThemeSpec): Tokens {
  const [L, bgC, bgH] = hexToOklch(spec.bg);
  const [C, H] = spec.tint ?? [bgC, bgH];
  const [tL0, tC, tH] = hexToOklch(spec.text);
  const [aL0, aC, aH] = hexToOklch(spec.accent);
  const dark = isDark(spec);
  const surfaceL = layers(L, dark);
  const surface = surfaceL.map((l) => (l >= 0.999 ? "oklch(1 0 0)" : lch(l, C, H)));
  // Text is checked against the least helpful layer it can sit on.
  const panel = oklchToHex(surfaceL[3], C, H);
  const min = FLOORS[spec.contrast ?? "normal"];
  const high = spec.contrast === "high";
  const legible = (l: number, c: number, h: number, floor: number, against = panel) =>
    lch(readable(l, c, h, against, floor, dark), c, h);
  const tL = readable(tL0, tC, tH, panel, min.text, dark);
  const status = (hex: string) => {
    const [l, c, h] = hexToOklch(hex);
    return legible(l, c, h, min.status);
  };
  // The accent shows as text and as a fill; it must stand out from the page and carry text.
  const aL = readable(aL0, aC, aH, panel, min.accent, dark);
  const ink = { l: 0.2, c: aC * 0.15 };
  const paper = { l: 0.99, c: 0 };
  const inkFor = (l: number, c: number, h: number) => {
    const a = oklchToHex(l, c, h);
    return contrast(a, oklchToHex(ink.l, ink.c, h)) >= contrast(a, oklchToHex(paper.l, 0, h))
      ? ink
      : paper;
  };
  const over = (l: number, c: number, h: number) => {
    const best = inkFor(l, c, h);
    return lch(best.l, best.c, h);
  };
  // The main button moves away from the words on it until they can be read.
  const [fL0, fC, fH] = spec.fill ? hexToOklch(spec.fill) : [aL, aC, aH];
  const fInk = inkFor(fL0, fC, fH);
  const fL = readable(fL0, fC, fH, oklchToHex(fInk.l, fInk.c, fH), min.onAccent, fInk === ink);
  // What is selected is a wash of the brightest colour, or plain grey.
  const wash = spec.calm
    ? { l: surfaceL[3], c: C, h: H }
    : { l: dark ? 0.335 : 0.905, c: Math.min(dark ? 0.062 : 0.065, fC * 0.55), h: fH };
  const washHex = oklchToHex(wash.l, wash.c, wash.h);
  const mesh = (spec.mesh ?? meshOf(fC, fH, dark)).map(hexToOklch);
  const m = (i: number) => lch(...(mesh[i] as [number, number, number]));
  const badge = hexToOklch(spec.badge ?? meshOf(fC, fH, false)[0]);
  const [gL, gC, gH] = hexToOklch(spec.ansi.green);
  // "Running" is the theme's main colour, as bright as a small dot needs it.
  const [liveL, liveC, liveH] = spec.safe ? [gL, gC, gH] : [fL0, fC, fH];
  const [, dC, dH] = hexToOklch(spec.ansi.red);
  const soft = { l: dark ? 0.3 : 0.945, c: Math.min(dC, dark ? 0.06 : 0.025) };
  const [rL, rC] = hexToOklch(spec.ansi.red);
  // Where the theme's own colour looks like the one for errors, what worked is plain text.
  const apart = Math.abs(((aH - dH + 540) % 360) - 180);
  const worked = aC > 0.02 && apart < 25 ? lch(tL, tC, tH) : lch(aL, aC, aH);
  return {
    bg: css(spec.bg),
    "surface-1": surface[0] as string,
    "surface-2": surface[1] as string,
    "surface-3": surface[2] as string,
    "surface-4": surface[3] as string,
    border: dark ? `oklch(1 0 0 / ${high ? 0.4 : 0.1})` : lch(0.25, 0.03, H, high ? 0.55 : 0.12),
    "border-strong": dark
      ? `oklch(1 0 0 / ${high ? 0.6 : 0.18})`
      : lch(0.25, 0.03, H, high ? 0.7 : 0.2),
    // Edges you need to see to use something: fields, boxes, switches.
    "border-control": legible(L, Math.min(tC, 0.02), tH, min.control),
    text: lch(tL, tC, tH),
    "text-muted": legible(L + (tL - L) * 0.68, tC, tH, min.muted),
    "text-faint": legible(L + (tL - L) * 0.5, tC, tH, min.faint),
    "text-quiet": lch(
      readable(L + (tL - L) * 0.45, tC, tH, spec.bg, high ? 7 : 3.05, dark),
      tC,
      tH,
    ),
    accent: lch(aL, aC, aH),
    "accent-fg": over(aL, aC, aH),
    tonal: lch(wash.l, wash.c, wash.h),
    "tonal-fg": spec.calm
      ? lch(tL, tC, tH)
      : legible(dark ? 0.9 : 0.36, aC * (dark ? 0.5 : 0.85), aH, min.text, washHex),
    primary: lch(fL, fC, fH),
    "primary-fg": lch(fInk.l, fInk.c, fH),
    inverse: lch(dark ? Math.max(tL, 0.95) : Math.min(tL, 0.18), Math.min(tC, 0.006), tH),
    "inverse-fg": lch(dark ? 0.18 : 0.99, 0, 0),
    live: spec.calm
      ? dark
        ? lch(aL, aC, aH)
        : m(3)
      : lch(dark ? Math.max(liveL, 0.78) : 0.7, Math.min(liveC, 0.16), liveH),
    "mesh-1": m(0),
    "mesh-2": m(1),
    "mesh-3": m(2),
    "mesh-4": m(3),
    "mesh-fg": dark ? "oklch(0.98 0 0)" : "oklch(0.18 0 0)",
    glow: m(dark ? 1 : 2),
    badge: lch(...badge),
    "badge-fg": "oklch(0.18 0 0)",
    success: spec.safe ? status(spec.ansi.green) : worked,
    added: status(spec.ansi.green),
    warning: status(spec.ansi.yellow),
    danger: lch(
      Math[dark ? "max" : "min"](
        readable(rL, rC, dH, panel, min.status, dark),
        readable(rL, rC, dH, oklchToHex(soft.l, soft.c, dH), min.status, dark),
      ),
      rC,
      dH,
    ),
    "danger-soft": lch(soft.l, soft.c, dH),
    scheme: dark ? "dark" : "light",
  };
}

/** Inline CSS variables for a theme: the window root, or a preview card. */
export function themeStyle(spec: ThemeSpec): string {
  const t = themeTokens(spec);
  return TOKENS.map((k) => `--${k}: ${t[k]}`).join("; ");
}

/**
 * The terminal's background as #rrggbb: the theme's, lifted by Settings > Terminal >
 * Background brightness (0..100: lighter on a dark theme, a touch deeper on a light one).
 */
export function terminalBackground(spec: ThemeSpec, lift = 0): string {
  if (!lift) return spec.bg;
  const [L, C, H] = hexToOklch(spec.bg);
  // Blend the lightness toward a soft charcoal (dark themes) or a deeper paper (light ones).
  const target = isDark(spec) ? Math.max(L, 0.4) : Math.min(L, 0.82);
  return oklchToHex(L + (target - L) * (lift / 100), C, H);
}

/** Least contrast of the 16 colours on the theme's background. */
const MIN_ANSI = { dark: 3, light: 4.5 } as const;

/** The theme's 16 colours, each moved just enough to be read. The darkest colour of a dark
 *  theme and the whites of a light one are backgrounds by design and stay as they are. */
export function readableAnsi(spec: ThemeSpec): Ansi16 {
  const dark = isDark(spec);
  const keep: (keyof Ansi16)[] = dark ? ["black"] : ["white", "brightWhite"];
  const out = { ...spec.ansi };
  for (const k of ANSI_KEYS) {
    if (keep.includes(k)) continue;
    const [L, C, H] = hexToOklch(spec.ansi[k]);
    const l = readable(L, C, H, spec.bg, MIN_ANSI[dark ? "dark" : "light"], dark);
    if (l !== L) out[k] = oklchToHex(l, C, H);
  }
  return out;
}

/** The terminal's colours for a theme. */
export function terminalColors(spec: ThemeSpec, lift = 0): TerminalColors {
  const [L] = hexToOklch(spec.bg);
  const [tL0, tC, tH] = hexToOklch(spec.text);
  // Terminal text gets the same floor as the app's text, against the terminal background.
  const tL = readable(tL0, tC, tH, spec.bg, MIN.text, isDark(spec));
  return {
    background: terminalBackground(spec, lift),
    foreground: tL === tL0 ? spec.text : oklchToHex(tL, tC, tH),
    cursor: spec.accent,
    faint: oklchToHex(
      readable(L + (tL - L) * 0.55, tC, tH, spec.bg, MIN.faint, isDark(spec)),
      tC,
      tH,
    ),
    ansi: readableAnsi(spec),
  };
}

const HEX = /^#[0-9a-f]{6}$/i;

/** A typed colour ("ABC123", "#abc123") as #rrggbb, or null when it isn't one. */
export function normalizeHex(v: string): string | null {
  const h = v.trim().replace(/^#?/, "#").toLowerCase();
  return HEX.test(h) ? h : null;
}
export const ANSI_KEYS = [
  "black",
  "red",
  "green",
  "yellow",
  "blue",
  "magenta",
  "cyan",
  "white",
  "brightBlack",
  "brightRed",
  "brightGreen",
  "brightYellow",
  "brightBlue",
  "brightMagenta",
  "brightCyan",
  "brightWhite",
] as const satisfies readonly (keyof Ansi16)[];

/** Validate an untrusted custom theme (storage, a file someone sent). Null when it isn't one. */
export function parseCustom(raw: unknown): CustomTheme | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const hex = (v: unknown) => (typeof v === "string" && HEX.test(v) ? v.toLowerCase() : null);
  const accent = hex(r.accent);
  if (!accent) return null;
  if (typeof r.hue === "number" && typeof r.strength === "number") {
    if (!Number.isFinite(r.hue) || !Number.isFinite(r.strength)) return null;
    const hue = ((Math.round(r.hue) % 360) + 360) % 360;
    return { hue, strength: Math.min(1, Math.max(0, r.strength)), accent };
  }
  const a = r.ansi;
  const bg = hex(r.bg);
  const text = hex(r.text);
  if (!bg || !text || typeof a !== "object" || a === null) return null;
  const out: Partial<Ansi16> = {};
  for (const k of ANSI_KEYS) {
    const v = hex((a as Record<string, unknown>)[k]);
    if (!v) return null;
    out[k] = v;
  }
  return { bg, text, accent, ansi: out as Ansi16 };
}

/** Accents to start your own theme with. */
export const ACCENTS = [
  "#0b57d0",
  "#00697c",
  "#146c43",
  "#5b6b00",
  "#8a5000",
  "#b3401d",
  "#b3265e",
  "#7b3fa0",
  "#3d4146",
] as const;

/** Ink for text on a colour: dark on light colours, white on dark ones. */
export function inkOn(hex: string): string {
  return hexToOklch(hex)[0] > 0.62 ? "#16161d" : "#ffffff";
}
