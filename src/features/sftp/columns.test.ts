import { beforeEach, expect, test } from "vitest";
import { columns, MAX_COLUMN, MIN_COLUMN } from "./columns.svelte";

beforeEach(() => columns.local.reset("size"));

test("a column keeps its width between sensible ends and goes back when reset", () => {
  columns.local.set("size", 100.4);
  expect(columns.local.style).toBe("--w-size: 100px");
  columns.local.set("size", 5);
  expect(columns.local.widths.size).toBe(MIN_COLUMN);
  columns.local.set("size", 5000);
  expect(columns.local.widths.size).toBe(MAX_COLUMN);
  columns.local.reset("size");
  expect(columns.local.style).toBe("");
});

test("the two lists don't share widths", () => {
  columns.local.set("size", 90);
  expect(columns.remote.widths.size).toBeUndefined();
});
