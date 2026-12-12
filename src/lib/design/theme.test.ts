import { describe, expect, it } from "vitest";
import { setStorageScope } from "$lib/storage";
import {
  activeSpec,
  applyAppearance,
  DEFAULT_APPEARANCE,
  loadAppearance,
  parseAppearance,
  resolveMotion,
  saveAppearance,
} from "./theme";
import { family, familySpec } from "./themes";

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, v),
  };
}

describe("parseAppearance", () => {
  it("accepts valid input", () => {
    expect(
      parseAppearance({
        theme: "moss",
        mode: "system",
        density: "compact",
        motion: "off",
        backdrop: "mica",
      }),
    ).toEqual(
      parseAppearance({ theme: "moss", mode: "system", density: "compact", motion: "off" }),
    );
    expect(
      parseAppearance({ theme: "moss", mode: "system", density: "compact", motion: "off" }),
    ).toEqual({
      ...DEFAULT_APPEARANCE,
      theme: "moss",
      density: "compact",
      motion: "off",
    });
  });

  it("falls back per field on invalid input", () => {
    expect(
      parseAppearance({ theme: "neon", mode: "dusk", density: "spacious", motion: "wild" }),
    ).toEqual({
      ...DEFAULT_APPEARANCE,
      density: "spacious",
      motion: "system",
    });
    expect(parseAppearance(null)).toEqual(DEFAULT_APPEARANCE);
    expect(parseAppearance({ density: "toString" })).toEqual(DEFAULT_APPEARANCE);
  });

  it("keeps a custom theme only with valid colours", () => {
    const { bg, text, accent, ansi } = familySpec(family("hopsh"), { dark: true });
    const custom = { bg, text, accent, ansi };
    expect(parseAppearance({ theme: "custom", custom }).theme).toBe("custom");
    expect(parseAppearance({ theme: "custom", custom: { ...custom, bg: "red" } })).toMatchObject({
      theme: DEFAULT_APPEARANCE.theme,
      custom: null,
    });
  });
});

describe("storage round trip", () => {
  it("saves and loads", () => {
    const s = memoryStorage();
    const a = {
      ...DEFAULT_APPEARANCE,
      theme: "plum",
      density: "spacious",
      motion: "reduced",
    } as const;
    saveAppearance(a, s);
    expect(loadAppearance(s)).toEqual(a);
  });

  const custom = { hue: 20, strength: 0.5, accent: "#b04a00" };

  it("starts from the original profile's look, so nothing changes", () => {
    const s = memoryStorage();
    const a = { ...DEFAULT_APPEARANCE, theme: "plum", density: "compact", motion: "off" } as const;
    s.setItem("hopsh.appearance", JSON.stringify(a));
    expect(loadAppearance(s)).toEqual(a);
  });

  it("is one look for every profile, whatever they had of their own", () => {
    const s = memoryStorage();
    saveAppearance({ ...DEFAULT_APPEARANCE, theme: "moss" }, s);
    s.setItem("hopsh.appearance@work", JSON.stringify({ ...DEFAULT_APPEARANCE, theme: "plum" }));
    s.setItem("hopsh.appearance.own@work", "1");
    setStorageScope("work");
    expect(loadAppearance(s).theme).toBe("moss");
    setStorageScope("default");
  });

  it("offers a theme made in one profile to all, once", () => {
    const s = memoryStorage();
    saveAppearance({ ...DEFAULT_APPEARANCE }, s);
    s.setItem(
      "hopsh.appearance@work",
      JSON.stringify({ ...DEFAULT_APPEARANCE, theme: "custom", custom }),
    );
    setStorageScope("work");
    const got = loadAppearance(s);
    expect(got.theme).toBe("hopsh");
    expect(got.custom).toMatchObject({ accent: custom.accent });
    saveAppearance({ ...got, custom: null }, s);
    expect(loadAppearance(s).custom).toBeNull();
    setStorageScope("default");
  });

  it("survives corrupt or missing storage", () => {
    const s = memoryStorage();
    s.setItem("hopsh.appearance", "{not json");
    expect(loadAppearance(s)).toEqual(DEFAULT_APPEARANCE);
    expect(loadAppearance(null)).toEqual(DEFAULT_APPEARANCE);
  });
});

describe("applyAppearance", () => {
  it("sets theme attribute and density variable", () => {
    const el = document.createElement("div");
    applyAppearance(
      { ...DEFAULT_APPEARANCE, theme: "tide", density: "compact", motion: "off" },
      el,
    );
    expect(el.dataset.theme).toBe("tide");
    expect(el.style.getPropertyValue("--bg")).toMatch(/^oklch\(/);
    expect(el.style.getPropertyValue("--density")).toBe("0.8");
    expect(el.dataset.motion).toBe("off");
  });
});

describe("activeSpec", () => {
  const look = (patch: object, systemDark = true) =>
    activeSpec({ ...DEFAULT_APPEARANCE, ...patch }, systemDark);
  it("is light or dark as chosen, or as Windows is", () => {
    expect(look({ theme: "plum" }, true).id).toBe("plum-dark");
    expect(look({ theme: "plum" }, false).id).toBe("plum-light");
    expect(look({ theme: "plum", mode: "dark" }, false).id).toBe("plum-dark");
    expect(look({ mode: "dark", black: true }).bg).toBe("#000000");
  });
  it("raises contrast on any theme", () => {
    expect(look({ contrast: "high" }).contrast).toBe("high");
  });
});

describe("looks from an older Hopsh", () => {
  it.each([
    [{ theme: "catppuccin-latte" }, { theme: "catppuccin", mode: "light" }],
    [{ theme: "ember" }, { theme: "ember", mode: "dark" }],
    [
      { theme: "ocean", mode: "light" },
      { theme: "tide", mode: "light" },
    ],
    [{ theme: "solarized-dark" }, { theme: "hopsh", mode: "dark" }],
    [{ theme: "paper" }, { mode: "light" }],
    [{ theme: "nord" }, { theme: "nord", mode: "dark", black: false }],
    [{ theme: "midnight" }, { mode: "dark", black: true }],
    [{ theme: "hopsh-contrast-dark" }, { mode: "dark", contrast: "high" }],
    [{ theme: "nord", match: true }, { mode: "system" }],
    [{ theme: "hopsh-colorblind-dark" }, { mode: "dark", safe: true }],
  ])("%o", (old, now) => {
    expect(parseAppearance(old)).toMatchObject(now);
  });
});

describe("resolveMotion", () => {
  it("follows the system only when asked to", () => {
    expect(resolveMotion("system", true)).toBe("reduced");
    expect(resolveMotion("system", false)).toBe("full");
    expect(resolveMotion("full", true)).toBe("full");
    expect(resolveMotion("off", false)).toBe("off");
  });
});
