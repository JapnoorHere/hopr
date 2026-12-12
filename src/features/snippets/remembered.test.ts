import { beforeEach, describe, expect, it, vi } from "vitest";
import { recall, remember } from "./remembered";

describe("remembered snippet values", () => {
  beforeEach(() => {
    const m = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => m.set(k, v),
    });
  });

  it("gives back the last values, without credentials", () => {
    remember("a", { service: "nginx", db_password: "hunter2", empty: "" });
    expect(recall("a")).toEqual({ service: "nginx" });
    remember("a", { service: "caddy" });
    expect(recall("a")).toEqual({ service: "caddy" });
    expect(recall("b")).toEqual({});
  });

  it("survives damaged storage", () => {
    localStorage.setItem("hopsh.snippet.values", "{oops");
    expect(recall("a")).toEqual({});
  });
});
