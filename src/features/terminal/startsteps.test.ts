import { describe, expect, it } from "vitest";
import type { HostOptions } from "$lib/ipc";
import { startLine } from "./startsteps";

const o = (over: Partial<HostOptions>) => ({ ...over }) as HostOptions;

describe("startLine", () => {
  it("goes to the folder, then runs the command", () => {
    expect(startLine(o({ startFolder: "/var/www", startCommand: "ls" }))).toBe("cd /var/www\rls");
    expect(startLine(o({ startFolder: "/my files" }))).toBe('cd "/my files"');
    expect(startLine(o({ startCommand: " htop " }))).toBe("htop");
  });

  it("types nothing without start steps", () => {
    expect(startLine(undefined)).toBe("");
    expect(startLine(o({ startFolder: null, startCommand: " " }))).toBe("");
  });
});
