import { expect, it } from "vitest";
import { compare } from "./compare";
import type { FileRow } from "./rows";

const row = (
  side: string,
  name: string,
  size = 10,
  modified: number | null = 1000,
  kind: FileRow["kind"] = "file",
): FileRow => ({
  name,
  path: `${side}/${name}`,
  kind,
  size,
  modified,
  mode: null,
  owner: null,
  group: null,
});

it("finds what is missing, newer and unclear", () => {
  const c = compare(
    [
      row("l", "same", 10, 1001),
      row("l", "edited", 12, 5000),
      row("l", "stale", 10, 1000),
      row("l", "mine"),
      row("l", "odd", 11),
      row("l", "dir", 0, 9000, "dir"),
    ],
    [
      row("r", "same"),
      row("r", "edited"),
      row("r", "stale", 10, 4000),
      row("r", "theirs"),
      row("r", "odd", 99),
      row("r", "dir", 0, 1, "dir"),
    ],
  );
  expect(Object.fromEntries(c.local)).toEqual({
    "l/edited": "newer",
    "l/stale": "older",
    "l/mine": "only",
    "l/odd": "differs",
  });
  expect(Object.fromEntries(c.remote)).toEqual({
    "r/edited": "older",
    "r/stale": "newer",
    "r/odd": "differs",
    "r/theirs": "only",
  });
  expect(c.upload).toEqual(["l/edited", "l/mine"]);
  expect(c.download).toEqual(["r/stale", "r/theirs"]);
});

it("goes by size where a side has no time, and marks a file that is a folder there", () => {
  expect(compare([row("l", "a", 10, null)], [row("r", "a")]).local.size).toBe(0);
  const c = compare([row("l", "x")], [row("r", "x", 0, 9999, "dir")]);
  expect(c.local.get("l/x")).toBe("differs");
  expect(c.upload).toEqual([]);
});

it("knows an accent written either way, and keeps two spellings of a name apart", () => {
  expect(compare([row("l", "cafe\u0301")], [row("r", "caf\u00e9")]).local.size).toBe(0);
  const c = compare([row("l", "Readme")], [row("r", "README")]);
  expect(c.upload).toEqual(["l/Readme"]);
  expect(c.download).toEqual(["r/README"]);
});
