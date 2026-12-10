import { describe, expect, it } from "vitest";
import type { Known, Past } from "./ghost";
import { clearKeys, offers } from "./offers";

const past = (command: string, exit: number | null = 0): Past => ({ command, cwd: null, exit });
const known: Known = {
  here: [past("docker ps"), past("git status"), past("docker ps"), past("dokcer ps", 127)],
  elsewhere: [past("docker logs -f web"), past("ls")],
  snippets: ["docker compose up -d"],
};

describe("offers", () => {
  it("shows the last commands of this place when nothing is typed, each once", () => {
    expect(offers("", known).map((o) => o.command)).toEqual(["docker ps", "git status"]);
  });

  it("puts what starts with the text first, from here, saved, then elsewhere", () => {
    expect(offers("docker ", known)).toEqual([
      { command: "docker ps", from: "history" },
      { command: "docker compose up -d", from: "saved" },
      { command: "docker logs -f web", from: "history" },
    ]);
  });

  it("finds commands by words in any place", () => {
    expect(offers("web logs", known).map((o) => o.command)).toEqual(["docker logs -f web"]);
  });

  it("leaves out typos, the line itself, and stops at the most", () => {
    expect(offers("dok", known)).toEqual([]);
    expect(offers("git status", known)).toEqual([]);
    expect(offers("d", known, 1)).toHaveLength(1);
  });
});

describe("clearKeys", () => {
  it("rubs out both sides of the cursor", () => {
    expect(clearKeys(0, 0)).toBe("");
    expect(clearKeys(2, 1)).toBe("\x7f\x7f\x1b[3~");
  });
});
