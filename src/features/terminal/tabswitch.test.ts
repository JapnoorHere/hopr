import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { shortcuts } from "$lib/shortcuts";
import { prefs } from "./prefs.svelte";
import { sessions } from "./session.svelte";
import { tabSwitch } from "./tabswitch.svelte";

const key = (type: "keydown" | "keyup", k: string, o: Partial<KeyboardEvent> = {}) =>
  ({
    type,
    key: k,
    code: k,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    ...o,
  }) as KeyboardEvent;
const ctrl = { ctrlKey: true };

/** As the app does it: the switcher sees a key first, then the shortcuts do. */
function press(k: string, o: Partial<KeyboardEvent> = ctrl): boolean {
  const e = key("keydown", k, o);
  const taken = tabSwitch.key(e);
  if (!taken) shortcuts.find(e)?.run();
  return taken;
}
const letGo = () => tabSwitch.key(key("keyup", "Control"));
const front = () => sessions.active?.label;

let forget = () => {};

describe("Ctrl+Tab", () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    forget = shortcuts.register([
      { id: "tab.next", title: "", group: "", keys: ["Ctrl+Tab"], run: () => tabSwitch.step(1) },
      {
        id: "tab.prev",
        title: "",
        group: "",
        keys: ["Ctrl+Shift+Tab"],
        run: () => tabSwitch.step(-1),
      },
    ]);
    tabSwitch.cancel();
    prefs.update({ tabOrder: "recent" });
    for (const t of [...sessions.tabs]) await sessions.closeTab(t);
    for (const label of ["a", "b", "c"]) sessions.open({ kind: "local", shellId: "cmd", label });
  });
  afterEach(() => {
    forget();
    vi.useRealTimers();
  });

  it("swings between the last two with short presses, and says so", () => {
    press("Tab");
    expect(front()).toBe("c");
    letGo();
    expect(front()).toBe("b");
    expect(tabSwitch.shown).toBe(false);
    expect(tabSwitch.said && sessions.nameOf(tabSwitch.said.to)).toBe("b");
    press("Tab");
    expect(tabSwitch.said).toBeNull();
    letGo();
    expect(front()).toBe("c");
    vi.advanceTimersByTime(5000);
    expect(tabSwitch.said).toBeNull();
  });

  it("shows the list while held, and goes where it was let go", () => {
    press("Tab");
    expect(tabSwitch.shown).toBe(false);
    vi.advanceTimersByTime(300);
    expect(tabSwitch.shown).toBe(true);
    expect(press("Tab")).toBe(true);
    expect(tabSwitch.list?.map((t) => sessions.nameOf(t))).toEqual(["c", "b", "a"]);
    expect(front()).toBe("c");
    letGo();
    expect(front()).toBe("a");
    expect(tabSwitch.said).toBeNull();
    // What you left is next.
    expect(sessions.byUse.map((t) => sessions.nameOf(t))).toEqual(["a", "c", "b"]);
  });

  it("goes back, wraps, takes arrows, and keeps every key from the terminal", () => {
    press("Tab", { ctrlKey: true, shiftKey: true });
    expect(tabSwitch.index).toBe(2);
    press("Tab");
    expect(tabSwitch.index).toBe(0);
    press("ArrowDown");
    expect(tabSwitch.index).toBe(1);
    expect(press("x")).toBe(true);
    expect(press("End")).toBe(true);
    expect(press("Enter")).toBe(true);
    expect(front()).toBe("a");
    expect(letGo()).toBe(false);
  });

  it("stays on Escape", () => {
    press("Tab");
    press("Escape");
    letGo();
    expect(front()).toBe("c");
    expect(tabSwitch.list).toBeNull();
  });

  it("follows the list when that is set, or when nothing is held", () => {
    prefs.update({ tabOrder: "list" });
    press("Tab");
    letGo();
    expect(front()).toBe("a");
    prefs.update({ tabOrder: "recent" });
    // From the command list: nothing is down.
    press("Enter", {});
    tabSwitch.step(1);
    expect(front()).toBe("b");
    tabSwitch.step(1);
    expect(front()).toBe("c");
  });

  it("does nothing with one terminal, and leaves out one that closed", async () => {
    press("Tab");
    press("Tab");
    const a = tabSwitch.to;
    if (!a) throw new Error("nothing chosen");
    await sessions.closeTab(a);
    press("Shift");
    expect(tabSwitch.list).toHaveLength(2);
    letGo();
    expect(front()).toBe("b");
    for (const t of sessions.tabs.slice(1)) await sessions.closeTab(t);
    press("Tab");
    expect(tabSwitch.list).toBeNull();
  });

  it("notices keys that were let go of unseen", () => {
    press("Tab");
    tabSwitch.pointer({ ctrlKey: true } as MouseEvent);
    expect(front()).toBe("c");
    tabSwitch.pointer({ ctrlKey: false } as MouseEvent);
    expect(front()).toBe("b");
  });
});
