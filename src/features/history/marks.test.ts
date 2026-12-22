import { describe, expect, it } from "vitest";
import type { Cast, CastEvent } from "./cast";
import { commandMarks } from "./marks";

const cast = (events: CastEvent[]): Cast => ({
  header: { version: 2, width: 40, height: 10 },
  events,
  duration: events.at(-1)?.[0] ?? 0,
});

describe("commands in a recording", () => {
  it("reads them from the shell's marks, with how they ended", async () => {
    const marks = await commandMarks(
      cast([
        [0, "o", "\x1b]133;A\x07$ \x1b]133;B\x07"],
        [1, "o", "ls -l"],
        [2, "o", "\r\n\x1b]133;C\x07file\r\n\x1b]133;D;0\x07"],
        [3, "o", "\x1b]133;A\x07$ \x1b]133;B\x07"],
        [4, "o", "\x1b]633;E;false\\x3b x\x07\x1b]133;C\x07\x1b]133;D;1\x07"],
      ]),
    );
    expect(marks).toEqual([
      { event: 2, command: "ls -l", exit: 0 },
      { event: 4, command: "false; x", exit: 1 },
    ]);
  });

  it("finds none without marks", async () => {
    expect(await commandMarks(cast([[0, "o", "plain"]]))).toEqual([]);
  });
});
