import { describe, expect, it } from "vitest";
import { diffLines } from "./diff";

const show = (a: string, b: string) =>
  diffLines(a, b).map((l) => `${{ same: " ", mine: "+", theirs: "-", gap: "~" }[l.kind]}${l.text}`);

describe("comparing two versions", () => {
  it("marks changed lines and folds the rest", () => {
    const a = "1\n2\n3\n4\n5\n6\n7";
    expect(show(a, a.replace("6", "six"))).toEqual([
      "~3 lines the same",
      " 4",
      " 5",
      "-6",
      "+six",
      " 7",
    ]);
  });

  it("finds lines added in the middle", () => {
    expect(show("a\nb", "a\nnew\nb")).toEqual([" a", "+new", " b"]);
  });

  it("ignores line endings and handles equal files", () => {
    expect(show("a\r\nb", "a\nb")).toEqual(["~2 lines the same"]);
  });
});
