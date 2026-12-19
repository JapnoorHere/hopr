import { describe, expect, it } from "vitest";
import { atPrompt, typedLine } from "./remoteint";

describe("typedLine", () => {
  it("stays out of history and wipes the rows it took", () => {
    const line = typedLine(10, 80);
    expect(line.startsWith(" ")).toBe(true);
    const rows = Number(/ (\d+)\r$/.exec(line)?.[1]);
    expect(rows).toBe(Math.ceil((10 + line.length - 1) / 80));
  });
});

describe("atPrompt", () => {
  it("knows a shell prompt from a question", () => {
    expect(atPrompt("Welcome\n\ndev@web-01:~$ ")).toBe(true);
    expect(atPrompt("root@db:/#")).toBe(true);
    expect(atPrompt("~/app ❯ ")).toBe(true);
    expect(atPrompt("Password: ")).toBe(false);
    expect(atPrompt("Loading modules...")).toBe(false);
  });
});
