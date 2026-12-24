import type { Component } from "svelte";
import { describe, expect, it, vi } from "vitest";
import { Lazy } from "./lazy.svelte";

const Page = (() => ({})) as unknown as Component;

describe("Lazy", () => {
  it("loads once, when first read", async () => {
    const load = vi.fn(async () => ({ default: Page }));
    const lazy = new Lazy(load);
    expect(load).not.toHaveBeenCalled();
    expect(lazy.view).toBeUndefined();
    void lazy.view;
    await lazy.fetch();
    expect(lazy.view).toBe(Page);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("tries again after a failure", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let broken = true;
    const lazy = new Lazy(async () => {
      if (broken) throw new Error("gone");
      return { default: Page };
    });
    await lazy.fetch();
    expect(quiet).toHaveBeenCalled();
    broken = false;
    await lazy.fetch();
    expect(lazy.view).toBe(Page);
    quiet.mockRestore();
  });
});
