import { beforeEach, describe, expect, it } from "vitest";
import { panes } from "$features/workspace/layout";
import { sessions } from "./session.svelte";
import { contains, newWindowZone, splitSide } from "./tabdrag.svelte";
import type { TabTarget } from "./terminal-session.svelte";

const local = (label: string): TabTarget => ({ kind: "local", shellId: "cmd", label });

async function reset() {
  for (const t of [...sessions.tabs]) await sessions.closeTab(t);
}

describe("sessions store (tabs + panes)", () => {
  beforeEach(reset);

  it("opens separate blank tabs and replaces only the selected one when connecting", () => {
    const first = sessions.newTab();
    first.query = "first";
    first.quickConnect = "user@example.test";
    const second = sessions.newTab();
    expect(second.query).toBe("");
    expect(second.quickConnect).toBe("");
    expect(sessions.activeTab).toBeNull();
    sessions.activate(first.key);
    sessions.open(local("one"));
    expect(sessions.activeTab?.key).toBe(first.key);
    expect(sessions.tabs).toHaveLength(2);
    expect(second.isHome).toBe(true);
    expect(sessions.snapshot().tabs).toHaveLength(1);
  });

  it("accepts a detached blank tab and keeps its draft", () => {
    expect(
      sessions.adopt(
        JSON.stringify({ home: { query: "filter", quickConnect: "user@draft.test" }, adopted: [] }),
      ),
    ).toBe(true);
    expect(sessions.selectedTab?.isHome).toBe(true);
    expect(sessions.selectedTab?.query).toBe("filter");
    expect(sessions.selectedTab?.quickConnect).toBe("user@draft.test");
    expect(sessions.list).toHaveLength(0);
  });

  it("uses visible pane edges for split and a separate target for detach", () => {
    const pane = { left: 20, top: 60, width: 800, height: 500 };
    expect(splitSide(pane, 30, 250)).toBe("left");
    expect(splitSide(pane, 810, 250)).toBe("right");
    expect(splitSide(pane, 400, 70)).toBe("top");
    expect(splitSide(pane, 400, 550)).toBe("bottom");
    expect(splitSide(pane, 400, 300)).toBeNull();
    expect(splitSide(pane, 15, 250)).toBeNull();
    // The middle, which splits nothing, offers a new window.
    const zone = newWindowZone(pane);
    expect(contains(zone, 420, 310)).toBe(true);
    expect(contains(zone, 30, 250)).toBe(false);
  });

  it("opens tabs, cycles and jumps to them", () => {
    sessions.open(local("a"));
    sessions.open(local("b"));
    sessions.open(local("c"));
    expect(sessions.active?.label).toBe("c");
    sessions.cycle(1);
    expect(sessions.active?.label).toBe("a");
    sessions.cycle(-1);
    expect(sessions.active?.label).toBe("c");
    sessions.goto(2);
    expect(sessions.active?.label).toBe("b");
    sessions.goto(9);
    expect(sessions.active?.label).toBe("c");
  });

  it("names tabs, splits to another place, swaps and moves panes", () => {
    const a = sessions.open(local("a"));
    const tab = sessions.activeTab;
    if (!tab) throw new Error("no tab");
    expect(sessions.nameOf(tab)).toBe("a");
    tab.name = "Build";
    expect(sessions.nameOf(tab)).toBe("Build");
    expect(sessions.snapshot().tabs.at(-1)?.name).toBe("Build");
    sessions.split("row", local("b"));
    const b = sessions.active;
    if (!b) throw new Error("no pane");
    expect(b.label).toBe("b");
    sessions.swapPanes(a, b);
    expect(sessions.panesOf(tab).map((s) => s.label)).toEqual(["b", "a"]);
    sessions.movePane(b, a, "bottom");
    expect(sessions.panesOf(tab).map((s) => s.label)).toEqual(["a", "b"]);
    expect(tab.layout).toMatchObject({ kind: "split", dir: "column" });
  });

  it("splits, moves focus, zooms and closes panes", async () => {
    const first = sessions.open(local("a"));
    sessions.split("row");
    const tab = sessions.activeTab;
    if (!tab) throw new Error("no tab");
    expect(panes(tab.layout)).toHaveLength(2);
    const second = sessions.active;
    expect(second?.key).not.toBe(first.key);
    expect(second?.label).toBe("a"); // same target as the split pane

    sessions.move("left");
    expect(sessions.active?.key).toBe(first.key);
    sessions.toggleZoom();
    expect(tab.zoomed).toBe(first.key);
    sessions.toggleZoom();
    expect(tab.zoomed).toBeNull();

    await sessions.close(first);
    expect(panes(tab.layout)).toEqual([second?.key]);
    expect(sessions.active?.key).toBe(second?.key);
    expect(sessions.tabs).toHaveLength(1);
  });

  it("closing the last pane closes the tab; reopen brings it back", async () => {
    const s = sessions.open(local("x"));
    await sessions.close(s);
    expect(sessions.tabs).toHaveLength(0);
    expect(sessions.activeKey).toBeNull();
    expect(sessions.canReopen).toBe(true);
    sessions.reopenClosed();
    expect(sessions.active?.label).toBe("x");
  });

  it("retry replaces the pane in place", () => {
    sessions.open(local("a"));
    sessions.split("column");
    const tab = sessions.activeTab;
    const old = sessions.active;
    if (!tab || !old) throw new Error("setup");
    sessions.retry(old);
    const ids = panes(tab.layout);
    expect(ids).toHaveLength(2);
    expect(ids).not.toContain(old.key);
    expect(sessions.active?.key).toBe(ids[1]);
  });
});
