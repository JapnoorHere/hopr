import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Tab } from "./session.svelte";
import { TabHover } from "./tabhover.svelte";

const tab = (key: string) => ({ key }) as Tab;
const el = {} as HTMLElement;

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

test("waits for a rest on the tab, then follows to neighbours at once", () => {
  const h = new TabHover();
  h.enter(tab("a"), el);
  vi.advanceTimersByTime(400);
  expect(h.shown).toBeNull();
  vi.advanceTimersByTime(200);
  expect(h.shown?.tab.key).toBe("a");
  h.leave();
  h.enter(tab("b"), el);
  expect(h.shown?.tab.key).toBe("b");
});

test("passing over or pressing a tab shows nothing", () => {
  const h = new TabHover();
  h.enter(tab("a"), el);
  h.dismiss();
  vi.advanceTimersByTime(1000);
  expect(h.shown).toBeNull();
});
