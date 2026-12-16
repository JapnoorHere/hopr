import { describe, expect, it } from "vitest";
import { contrast, hexToOklch, oklchToHex, terminalTheme } from "./palettes";
import {
  customFrom,
  isDark,
  normalizeHex,
  parseCustom,
  THEMES,
  TOKENS,
  type Token,
  terminalBackground,
  terminalColors,
  themeSpec,
  themeStyle,
  themeTokens,
} from "./themes";

describe("built-in themes", () => {
  for (const th of THEMES) {
    it(`${th.name} reads well`, () => {
      expect(contrast(th.text, th.bg)).toBeGreaterThanOrEqual(4.5);
      expect(themeTokens(th)["accent-fg"]).toMatch(/^oklch\(/);
    });
  }

  it("keeps the original hand-tuned tokens", () => {
    const ember = themeTokens(themeSpec("ember", null));
    expect(ember.bg).toBe("oklch(0.165 0.006 60)");
    expect(ember.accent).toBe("oklch(0.78 0.15 70)");
  });

  it("splits into dark and light by background", () => {
    expect(isDark(themeSpec("nord", null))).toBe(true);
    expect(isDark(themeSpec("solarized-light", null))).toBe(false);
    expect(themeTokens(themeSpec("catppuccin-latte", null)).scheme).toBe("light");
  });
});

describe("computed tokens", () => {
  it("defines every token", () => {
    const tokens = themeTokens(themeSpec("tokyo-night", null));
    for (const k of TOKENS) expect(tokens[k], k).toBeTruthy();
    expect(themeStyle(themeSpec("tokyo-night", null))).toContain("--surface-2: oklch(");
  });

  it("steps dark surfaces up and light surfaces down", () => {
    const L = (css: string) => Number(css.slice(6).split(" ")[0]);
    const dark = themeTokens(themeSpec("dracula", null));
    expect(L(dark["surface-2"])).toBeGreaterThan(L(dark.bg));
    const light = themeTokens(themeSpec("rose-pine-dawn", null));
    expect(L(light["surface-2"])).toBeLessThan(L(light.bg));
  });

  it("takes status colours from the terminal palette", () => {
    const spec = themeSpec("gruvbox-material", null);
    // The same hue; its lightness may move to stay readable.
    const [, , H] = hexToOklch(spec.ansi.red);
    expect(themeTokens(spec).danger.endsWith(` ${Number(H.toFixed(4))})`)).toBe(true);
  });
});

describe("terminal colours", () => {
  it("use the theme's background, text and accent", () => {
    const spec = themeSpec("nord", null);
    const c = terminalColors(spec);
    expect(c.background).toBe("#2e3440");
    expect(c.foreground).toBe("#d8dee9");
    expect(c.cursor).toBe("#88c0d0");
    expect(c.ansi.red).toMatch(/^#[0-9a-f]{6}$/);
    expect(c.faint).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe("the interface reads in every theme", () => {
  const hex = (css: string) => {
    const [, L, C, H] = /^oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)$/.exec(css) ?? [];
    return oklchToHex(Number(L), Number(C), Number(H));
  };
  for (const base of THEMES) {
    for (const th of [base, { ...base, contrast: "high" as const }]) {
      it(`${th.name}${th === base ? "" : ", high contrast"}`, () => {
        const t = themeTokens(th);
        const on = (a: Token, b: Token) => contrast(hex(t[a]), hex(t[b]));
        const high = "contrast" in th && th.contrast === "high";
        // Navigation is clearly a different layer from the page.
        expect(on("surface-1", "bg")).toBeGreaterThan(1.09);
        for (const layer of ["bg", "surface-1", "surface-2", "surface-3"] as const) {
          expect(on("text", layer), `text on ${layer}`).toBeGreaterThan(high ? 8 : 5.5);
          expect(on("text-muted", layer), `muted on ${layer}`).toBeGreaterThan(high ? 8 : 4.9);
          expect(on("text-faint", layer), `faint on ${layer}`).toBeGreaterThan(high ? 6.5 : 4.4);
          expect(on("danger", layer), `danger on ${layer}`).toBeGreaterThan(high ? 6 : 3.6);
          expect(on("border-control", layer), `control on ${layer}`).toBeGreaterThan(
            high ? 4 : 1.9,
          );
        }
        expect(on("accent-fg", "accent")).toBeGreaterThanOrEqual(4.45);
      });
    }
  }
});

describe("terminal text reads in every theme", () => {
  for (const th of THEMES) {
    it(th.name, () => {
      const c = terminalColors(th);
      const x = terminalTheme(c);
      const min = isDark(th) ? 3 : 4.5;
      const skip = isDark(th) ? ["black"] : ["white", "brightWhite"];
      for (const [name, hex] of Object.entries(c.ansi)) {
        if (!skip.includes(name)) {
          expect(contrast(hex, c.background), name).toBeGreaterThanOrEqual(min - 0.05);
        }
      }
      // Selected text can be found, in this pane or another one, and read.
      expect(contrast(x.selectionBackground as string, c.background)).toBeGreaterThan(1.6);
      expect(contrast(x.selectionInactiveBackground as string, c.background)).toBeGreaterThan(1.5);
      expect(contrast(x.selectionBackground as string, c.foreground)).toBeGreaterThan(3.4);
    });
  }
});

describe("custom themes", () => {
  it("start from a built-in theme and apply", () => {
    const custom = { ...customFrom("kanagawa"), accent: "#ff0080" };
    const spec = themeSpec("custom", custom);
    expect(spec.id).toBe("custom");
    expect(terminalColors(spec).cursor).toBe("#ff0080");
  });

  it("fall back to Hopr Dark when the custom colours are missing", () => {
    expect(themeSpec("custom", null).id).toBe("hopr-dark");
  });

  it("parse only complete, valid colours", () => {
    const good = customFrom("dracula");
    expect(parseCustom(JSON.parse(JSON.stringify(good)))).toEqual(good);
    expect(parseCustom({ ...good, text: "#12" })).toBeNull();
    expect(parseCustom({ ...good, ansi: { ...good.ansi, red: undefined } })).toBeNull();
    expect(parseCustom("nope")).toBeNull();
    expect(parseCustom({ ...good, bg: "#ABCDEF" })?.bg).toBe("#abcdef");
  });

  it("normalise typed hex", () => {
    expect(normalizeHex("ABC123")).toBe("#abc123");
    expect(normalizeHex(" #abc123 ")).toBe("#abc123");
    expect(normalizeHex("#abc")).toBeNull();
  });
});

describe("terminal background", () => {
  it("is the theme's own by default", () => {
    expect(terminalBackground(themeSpec("nord", null))).toBe("#2e3440");
  });

  it("lifts a dark background and deepens a light one", () => {
    const dark = themeSpec("midnight", null);
    expect(hexToOklch(terminalBackground(dark, 100))[0]).toBeGreaterThan(0.12);
    const light = themeSpec("paper", null);
    expect(hexToOklch(terminalBackground(light, 100))[0]).toBeLessThan(hexToOklch(light.bg)[0]);
  });
});

/** "oklch(L C H)" or "oklch(L C H / a)" as #rrggbb (alpha ignored). */
function hexOf(token: string): string {
  const [L, C, H] = (token.slice(6, -1).split("/")[0] ?? "").trim().split(/\s+/).map(Number) as [
    number,
    number,
    number,
  ];
  return oklchToHex(L, C, H);
}

describe("every theme is readable", () => {
  for (const th of THEMES) {
    it(`${th.name}: text, muted, faint, status and accent stand out`, () => {
      const t = themeTokens(th);
      const panel = hexOf(t["surface-2"]);
      const on = (k: keyof typeof t) => contrast(hexOf(t[k]), panel);
      expect(on("text"), "text").toBeGreaterThanOrEqual(7);
      expect(on("text-muted"), "muted").toBeGreaterThanOrEqual(6);
      expect(on("text-faint"), "faint").toBeGreaterThanOrEqual(4.5);
      // Cards and menus must be visible against the page, even on true black.
      expect(contrast(hexOf(t["surface-1"]), hexOf(t.bg)), "card vs page").toBeGreaterThanOrEqual(
        1.05,
      );
      for (const k of ["success", "warning", "danger"] as const) {
        expect(on(k), k).toBeGreaterThanOrEqual(3);
      }
      expect(contrast(hexOf(t.accent), hexOf(t.bg)), "accent").toBeGreaterThanOrEqual(3);
      expect(
        contrast(hexOf(t.accent), hexOf(t["accent-fg"])),
        "text on accent",
      ).toBeGreaterThanOrEqual(4.5);
    });
  }
});
