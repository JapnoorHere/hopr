import { describe, expect, it } from "vitest";
import { promptKind, typedLine } from "./remoteint";

describe("typedLine", () => {
  it("stays out of history and wipes the rows it took", () => {
    const line = typedLine("unix", 10, 80);
    expect(line.startsWith(" ")).toBe(true);
    const rows = Number(/ (\d+)\r$/.exec(line)?.[1]);
    expect(rows).toBe(Math.ceil((10 + line.length - 1) / 80));
  });
});

describe("promptKind", () => {
  it("knows a shell prompt from a question", () => {
    expect(promptKind("Welcome\n\ndev@web-01:~$ ")).toBe("unix");
    expect(promptKind("root@db:/#")).toBe("unix");
    expect(promptKind("~/app ❯ ")).toBe("unix");
    expect(promptKind("PS C:\\Users\\dev> ")).toBe("pwsh");
    expect(promptKind("C:\\Users\\dev>")).toBeNull();
    expect(promptKind("Password: ")).toBeNull();
    expect(promptKind("Loading modules...")).toBeNull();
  });
});
