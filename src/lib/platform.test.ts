import { describe, expect, it } from "vitest";
import { formatShortcut, ownKeys } from "./platform";

describe("formatShortcut", () => {
  it("keeps canonical form off macOS", () => {
    expect(formatShortcut("Ctrl+Shift+K", false)).toBe("Ctrl+Shift+K");
  });

  it("uses macOS glyphs in Apple's order", () => {
    expect(formatShortcut("Ctrl+Shift+K", true)).toBe("⇧⌘K");
    expect(formatShortcut("Ctrl+,", true)).toBe("⌘,");
    expect(formatShortcut("Control+Ctrl+F", true)).toBe("⌃⌘F");
    expect(formatShortcut("Ctrl+Alt+ArrowLeft", true)).toBe("⌥⌘←");
  });
});

describe("ownKeys", () => {
  it("gives a Mac the keys its people know", () => {
    expect(ownKeys("Ctrl+Shift+T", "mac")).toBe("Ctrl+T");
    expect(ownKeys("Ctrl+Tab", "mac")).toBe("Control+Tab");
    expect(ownKeys("Ctrl+Shift+T", "windows")).toBe("Ctrl+Shift+T");
  });

  it("stays off the workspace keys of Linux desktops", () => {
    expect(ownKeys("Ctrl+Alt+ArrowUp", "linux")).toBe("Alt+Shift+ArrowUp");
  });
});
