import { describe, expect, it } from "vitest";
import { contrast, hexToOklch, oklchToHex, terminalTheme } from "./palettes";
import {
  type CustomTheme,
  customSpec,
  FAMILIES,
  family,
  familySpec,
  isDark,
  normalizeHex,
  parseCustom,
  strong,
  TERMINAL_SETS,
  type ThemeSpec,
  TOKENS,
  type Token,
  terminalBackground,
  terminalColors,
  terminalSpec,
  themeStyle,
  themeTokens,
} from "./themes";

const dark = familySpec(family("hopsh"), { dark: true });
const light = familySpec(family("hopsh"), { dark: false });

/** Every look the app itself can have, by a name for the test. */
const LOOKS: [string, ThemeSpec][] = FAMILIES.flatMap((f) =>
  [false, true].flatMap((safe) =>
    [
      { dark: false, safe },
      { dark: true, safe },
      { dark: true, black: true, safe },
    ].flatMap((shade) =>
      (["normal", "high"] as const).map((level): [string, ThemeSpec] => [
        [
          f.name,
          shade.dark ? (shade.black ? "black" : "dark") : "light",
          safe && "safe",
          level === "high" && "high contrast",
        ]
          .filter(Boolean)
          .join(", "),
        level === "high" ? strong(familySpec(f, shade)) : familySpec(f, shade),
      ]),
    ),
  ),
);

const hexOf = (css: string) => {
  const [, L, C, H] = /^oklch\(([\d.]+) ([\d.]+) ([\d.]+)/.exec(css) ?? [];
  return oklchToHex(Number(L), Number(C), Number(H));
};

describe("every theme can be read", () => {
  it.each(LOOKS)("%s", (_, spec) => {
    const t = themeTokens(spec);
    const on = (a: Token, b: Token) => contrast(hexOf(t[a]), hexOf(t[b]));
    const high = spec.contrast === "high";
    for (const layer of ["bg", "surface-1", "surface-2", "surface-3", "surface-4"] as const) {
      expect(on("text", layer), `text on ${layer}`).toBeGreaterThan(high ? 12 : 6.9);
      expect(on("text-muted", layer), `muted on ${layer}`).toBeGreaterThan(high ? 9.5 : 4.9);
      expect(on("text-faint", layer), `faint on ${layer}`).toBeGreaterThan(high ? 7 : 4.4);
      expect(on("accent", layer), `accent on ${layer}`).toBeGreaterThan(high ? 6.5 : 4.4);
      for (const k of ["success", "warning", "danger"] as const)
        expect(on(k, layer), `${k} on ${layer}`).toBeGreaterThan(high ? 6 : 4.2);
      expect(on("border-control", layer), `control on ${layer}`).toBeGreaterThan(high ? 4 : 2.9);
    }
    expect(on("tonal-fg", "tonal"), "selected").toBeGreaterThan(6.5);
    expect(on("primary-fg", "primary"), "main button").toBeGreaterThan(high ? 6.5 : 4.4);
    expect(on("inverse-fg", "inverse"), "small notes").toBeGreaterThan(12);
    expect(on("accent-fg", "accent"), "on the accent").toBeGreaterThan(4.4);
    expect(on("danger", "danger-soft"), "danger, soft").toBeGreaterThan(4.2);
    // The sheet stands apart from the frame around it.
    expect(on("surface-1", "bg"), "frame").toBeGreaterThan(1.06);
  });
});

describe("a theme is coloured by itself", () => {
  const hueOf = (css: string) => {
    const [, , C, H] = /^oklch\(([\d.]+) ([\d.]+) ([\d.]+)/.exec(css) ?? [];
    return { C: Number(C), H: Number(H) };
  };
  const apart = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
  const own = LOOKS.filter(([name]) => !name.includes("safe"));

  it.each(own)("%s", (_, spec) => {
    const t = themeTokens(spec);
    const mine = [spec.accent, spec.fill ?? spec.accent, ...(spec.mesh ?? [])].map(hexToOklch);
    for (const k of ["live", "success", "accent", "primary"] as const) {
      const { C, H } = hueOf(t[k]);
      // Grey, or plain text where the theme's own colour looks like an error.
      if (C < 0.03 || t[k] === t.text) continue;
      expect(Math.min(...mine.map(([, , h]) => apart(h, H))), k).toBeLessThan(4);
    }
  });

  it("is green only where the theme is", () => {
    const green = (dark: boolean) =>
      FAMILIES.filter((f) => {
        const { C, H } = hueOf(themeTokens(familySpec(f, { dark })).live);
        return C > 0.03 && H > 115 && H < 165;
      }).map((f) => f.id);
    for (const id of [...green(true), ...green(false)])
      expect(["hopsh", "moss", "everforest"]).toContain(id);
  });

  it("never says it worked in the colour of an error", () => {
    for (const [name, spec] of own) {
      const t = themeTokens(spec);
      const [a, b] = [hueOf(t.success), hueOf(t.danger)];
      if (a.C > 0.03 && t.success !== t.text) expect(apart(a.H, b.H), name).toBeGreaterThan(24);
    }
  });

  it("keeps blue for good where colours have to be safe", () => {
    for (const f of FAMILIES)
      for (const dark of [true, false]) {
        const { H } = hueOf(themeTokens(familySpec(f, { dark, safe: true })).success);
        expect(H, f.name).toBeGreaterThan(200);
      }
  });
});

const COLOURS: [string, ThemeSpec][] = [
  ...LOOKS.filter(([name]) => !name.includes("contrast")),
  ...TERMINAL_SETS.map((s): [string, ThemeSpec] => [s.name, s]),
];

describe("terminal text can be read", () => {
  it.each(COLOURS)("%s", (_, spec) => {
    const c = terminalColors(spec);
    const x = terminalTheme(c);
    const min = isDark(spec) ? 3 : 4.5;
    const skip = isDark(spec) ? ["black"] : ["white", "brightWhite"];
    for (const [name, hex] of Object.entries(c.ansi))
      if (!skip.includes(name))
        expect(contrast(hex, c.background), name).toBeGreaterThanOrEqual(min - 0.05);
    // Selected text can be found, in this pane or another one, and read.
    expect(contrast(x.selectionBackground as string, c.background)).toBeGreaterThan(1.6);
    expect(contrast(x.selectionInactiveBackground as string, c.background)).toBeGreaterThan(1.5);
    expect(contrast(x.selectionBackground as string, c.foreground)).toBeGreaterThan(3.4);
  });
});

describe("tokens", () => {
  it("has every one, as CSS", () => {
    const t = themeTokens(dark);
    for (const k of TOKENS) expect(t[k], k).toBeTruthy();
    expect(themeStyle(dark)).toContain("--surface-2: oklch(");
    expect(t.scheme).toBe("dark");
    expect(themeTokens(light).scheme).toBe("light");
  });

  it("makes light white and black black", () => {
    expect(light.bg).toBe("#ffffff");
    expect(familySpec(family("tide"), { dark: true, black: true }).bg).toBe("#000000");
  });

  it("does the same for a terminal", () => {
    const c = terminalColors(dark);
    expect(c.background).toBe(dark.bg);
    expect(c.cursor).toBe(dark.accent);
  });
});

describe("a terminal's own colours", () => {
  it("are a set, a family in the app's shade, or the app's", () => {
    expect(terminalSpec("dracula", light).id).toBe("dracula");
    expect(terminalSpec("tide", light).id).toBe("tide-light");
    expect(terminalSpec("tide", dark).id).toBe("tide-dark");
    expect(terminalSpec(null, dark)).toBe(dark);
    expect(terminalSpec("gone", dark)).toBe(dark);
  });
});

describe("your own theme", () => {
  const { bg, text, accent, ansi } = dark;
  const fixed: CustomTheme = { bg, text, accent, ansi };

  it("is worked out for light and dark", () => {
    const own = { hue: 150, strength: 0.8, accent: "#ff0080" };
    expect(isDark(customSpec(own, { dark: true }))).toBe(true);
    expect(customSpec(own, { dark: false }).bg).toBe("#ffffff");
  });

  it("can have every colour chosen", () => {
    const spec = customSpec({ ...fixed, accent: "#ff0080" }, { dark: false });
    expect(terminalColors(spec).cursor).toBe("#ff0080");
    expect(spec.bg).toBe(bg);
  });

  it("is only taken when it is complete", () => {
    expect(parseCustom(JSON.parse(JSON.stringify(fixed)))).toEqual(fixed);
    expect(parseCustom({ ...fixed, text: "#12" })).toBeNull();
    expect(parseCustom({ ...fixed, ansi: { ...ansi, red: undefined } })).toBeNull();
    expect(parseCustom("nope")).toBeNull();
    expect(parseCustom({ ...fixed, bg: "#ABCDEF" })).toMatchObject({ bg: "#abcdef" });
    expect(parseCustom({ hue: 400, strength: 3, accent: "#123456" })).toEqual({
      hue: 40,
      strength: 1,
      accent: "#123456",
    });
    expect(parseCustom({ hue: Number.NaN, strength: 1, accent: "#123456" })).toBeNull();
  });

  it("takes typed hex with or without the hash", () => {
    expect(normalizeHex("ABC123")).toBe("#abc123");
    expect(normalizeHex(" #abc123 ")).toBe("#abc123");
    expect(normalizeHex("#abc")).toBeNull();
  });
});

describe("terminal background", () => {
  it("is the theme's own until it is lifted", () => {
    expect(terminalBackground(dark)).toBe(dark.bg);
    const L = (hex: string) => hexToOklch(hex)[0];
    expect(L(terminalBackground(dark, 100))).toBeGreaterThan(L(dark.bg));
    expect(L(terminalBackground(light, 100))).toBeLessThan(L(light.bg));
  });
});
