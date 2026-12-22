import { describe, expect, it } from "vitest";
import {
  access,
  crumbs,
  fileTime,
  filterEntries,
  formatSize,
  localCrumbs,
  modeString,
  octal,
  parentPath,
  parseOctal,
  shellQuote,
  sortEntries,
  timeLeft,
} from "./format";
import { type FileRow, fileIcon } from "./rows";

const e = (name: string, kind: FileRow["kind"], size = 0, modified = 0): FileRow => ({
  name,
  path: `/x/${name}`,
  kind,
  size,
  modified,
  mode: 0o644,
  owner: null,
  group: null,
});

describe("sftp formatting", () => {
  it("formats sizes and modes", () => {
    expect(formatSize(512)).toBe("512 B");
    expect(formatSize(1536)).toBe("1.5 KB");
    expect(formatSize(5 * 1024 * 1024)).toBe("5.0 MB");
    expect(modeString(0o754)).toBe("rwxr-xr--");
    expect(octal(0o7)).toBe("007");
    expect(parseOctal("755")).toBe(0o755);
    expect(parseOctal("0644")).toBe(0o644);
    expect(parseOctal("999")).toBeNull();
  });

  it("splits paths", () => {
    expect(crumbs("/home/me").map((c) => c.path)).toEqual(["/", "/home", "/home/me"]);
    expect(parentPath("/home/me/")).toBe("/home");
    expect(parentPath("/etc")).toBe("/");
  });

  it("sorts folders first and filters hidden files", () => {
    const list = [
      e("b.txt", "file", 10),
      e("src", "dir"),
      e("a10.txt", "file", 5),
      e("a2.txt", "file", 7),
      e(".env", "file"),
    ];
    expect(sortEntries(list, "name", true).map((x) => x.name)).toEqual([
      "src",
      ".env",
      "a2.txt",
      "a10.txt",
      "b.txt",
    ]);
    expect(sortEntries(list, "size", false)[1]?.name).toBe("b.txt");
    expect(filterEntries(list, false, "").some((x) => x.name === ".env")).toBe(false);
    expect(filterEntries(list, true, "A1").map((x) => x.name)).toEqual(["a10.txt"]);
  });

  it("quotes paths for a shell", () => {
    expect(shellQuote("/home/me/a.txt")).toBe("/home/me/a.txt");
    expect(shellQuote("/tmp/it's here")).toBe(`'/tmp/it'\\''s here'`);
  });
});

describe("files in words", () => {
  const now = new Date(2026, 11, 24, 15, 0).getTime();
  const at = (y: number, m: number, d: number, h = 13) => new Date(y, m, d, h, 47).getTime() / 1000;

  it("says when a file changed", () => {
    expect(fileTime(null)).toBe("");
    expect(fileTime(at(2026, 11, 24), now)).toMatch(/^Today /);
    expect(fileTime(at(2026, 11, 23, 23), now)).toMatch(/^Yesterday /);
    expect(fileTime(at(2026, 2, 12), now)).not.toMatch(/2026/);
    expect(fileTime(at(2024, 2, 12), now)).toMatch(/2024/);
  });

  it("says who can get at it", () => {
    expect(access(0o600)).toBe("Private");
    expect(access(0o640)).toBe("Group can read");
    expect(access(0o644)).toBe("Everyone can read");
    expect(access(0o777)).toBe("Everyone can change");
  });

  it("says how long is left", () => {
    expect(timeLeft(800, 100)).toBe("8 s left");
    expect(timeLeft(18_000, 100)).toBe("3 min left");
    expect(timeLeft(800, 0)).toBe("");
  });

  it("splits Windows paths, drives and shares", () => {
    expect(localCrumbs("C:\\Users\\me").map((c) => c.path)).toEqual([
      "C:\\",
      "C:\\Users",
      "C:\\Users\\me",
    ]);
    expect(localCrumbs("\\\\nas\\media\\tv").map((c) => c.path)).toEqual([
      "\\\\nas\\media",
      "\\\\nas\\media\\tv",
    ]);
    expect(localCrumbs("/home/me").at(-1)?.path).toBe("/home/me");
  });

  it("picks an icon by name", () => {
    expect(fileIcon({ name: "x", kind: "dir" })).not.toBe(fileIcon({ name: "x", kind: "file" }));
    expect(fileIcon({ name: "a.zip", kind: "file" })).toBe(
      fileIcon({ name: "b.tar", kind: "file" }),
    );
  });
});
