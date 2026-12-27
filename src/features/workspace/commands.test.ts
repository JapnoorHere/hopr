import { describe, expect, it } from "vitest";
import { ownKeys, type System } from "$lib/platform";
import source from "./commands.ts?raw";

/** Every default shortcut, as written. */
const defaults = [...source.matchAll(/keys: \[([^\]]+)\]/g)]
  .flatMap((m) => [...(m[1] ?? "").matchAll(/"([^"]+)"/g)].map((k) => k[1] ?? ""))
  .concat(["Left", "Right", "Up", "Down"].map((d) => `Ctrl+Shift+Alt+Arrow${d}`));

describe("default shortcuts", () => {
  it.each<System>(["windows", "mac", "linux"])("never clash on %s", (on) => {
    // Broadcasting has two commands on its key, of which one is there at a time.
    const unique = [...new Set(defaults)];
    expect(unique.length).toBeGreaterThan(30);
    const mine = unique.map((k) => ownKeys(k, on));
    expect(mine.filter((k, i) => mine.indexOf(k) !== i)).toEqual([]);
  });
});
