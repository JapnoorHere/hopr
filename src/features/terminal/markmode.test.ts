import { Terminal } from "@xterm/xterm";
import { describe, expect, it, vi } from "vitest";
import { MarkMode } from "./markmode.svelte";

const press = (m: MarkMode, key: string, mods: KeyboardEventInit = {}) =>
  m.key(new KeyboardEvent("keydown", { key, ...mods }));

describe("MarkMode", () => {
  it("moves by cell and word, extends with Shift and copies with Enter", async () => {
    const t = new Terminal({ cols: 20, rows: 4, allowProposedApi: true });
    await new Promise<void>((r) => t.write("one two three\r\n$ ", r));
    const picked = vi.spyOn(t, "select").mockImplementation(() => undefined);
    vi.spyOn(t, "clearSelection").mockImplementation(() => undefined);
    const copy = vi.fn();
    const m = new MarkMode(t, copy);
    m.start();
    expect(picked).toHaveBeenLastCalledWith(2, 1, 1);
    press(m, "ArrowUp");
    press(m, "Home");
    press(m, "ArrowRight", { ctrlKey: true });
    expect(picked).toHaveBeenLastCalledWith(4, 0, 1);
    press(m, "ArrowRight", { shiftKey: true });
    press(m, "ArrowRight", { shiftKey: true });
    expect(picked).toHaveBeenLastCalledWith(4, 0, 3);
    press(m, "Enter");
    expect(copy).toHaveBeenCalledOnce();
    expect(m.on).toBe(false);
    t.dispose();
  });
});
