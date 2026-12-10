import { describe, expect, it } from "vitest";
import { DEFAULT_PREFS, decodeOsc52, movedPrefs, parsePrefs } from "./prefs";

describe("terminal prefs", () => {
  it("fills defaults and clamps values", () => {
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS);
    const p = parsePrefs({
      fontSize: 99,
      lineHeight: 0.5,
      scrollback: 5,
      cursorStyle: "x",
      bell: "sound",
    });
    expect(p.fontSize).toBe(32);
    expect(p.lineHeight).toBe(1);
    expect(p.scrollback).toBe(1000);
    expect(p.cursorStyle).toBe("bar");
    expect(p.bell).toBe("sound");
  });

  it("decodes OSC 52 writes and refuses reads", () => {
    expect(decodeOsc52(`c;${btoa("héllo".replace("é", "e"))}`)).toBe("hello");
    expect(decodeOsc52("c;?")).toBeNull();
    expect(decodeOsc52("c;%%%")).toBeNull();
  });
});

describe("movedPrefs", () => {
  it("lets go of old defaults and keeps choices", () => {
    expect(movedPrefs({ fontFamily: "Commit Mono", lineHeight: 1.2, fontSize: 14 }, 1)).toEqual({});
    expect(movedPrefs({ fontSize: 14, lineHeight: 1.35, suggest: false }, 2)).toEqual({
      suggest: false,
    });
    const chosen = { fontFamily: "Commit Mono", fontSize: 16, lineHeight: 1.2 };
    expect(movedPrefs(chosen, 2)).toEqual(chosen);
  });
});
