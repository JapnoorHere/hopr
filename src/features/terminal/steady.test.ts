import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { steady } from "./steady.svelte";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.runAllTimers();
  vi.useRealTimers();
});

test("terminals hold still until every slide is over", () => {
  expect(steady.on).toBe(false);
  steady.start("menu");
  steady.start("bar");
  steady.end("menu");
  expect(steady.on).toBe(true);
  steady.end("bar");
  expect(steady.on).toBe(false);
});

test("a slide turned back halfway is one slide", () => {
  steady.start("menu");
  steady.start("menu");
  steady.end("menu");
  expect(steady.on).toBe(false);
});

test("a slide whose end never comes doesn't hold the terminals for good", () => {
  steady.start("menu");
  vi.advanceTimersByTime(900);
  steady.start("menu");
  vi.advanceTimersByTime(900);
  expect(steady.on).toBe(true);
  vi.advanceTimersByTime(200);
  expect(steady.on).toBe(false);
});
