import { describe, expect, it } from "vitest";
import { cleanTitle, folderName } from "./title";

describe("cleanTitle", () => {
  test("shows the folder of Git Bash without the name of its system", () => {
    expect(cleanTitle("MINGW64:/c/Users/dev")).toBe("/c/Users/dev");
    expect(cleanTitle("MINGW64 notes")).toBe("MINGW64 notes");
  });
  it("keeps what a program says", () => {
    expect(cleanTitle("vim notes.md")).toBe("vim notes.md");
    expect(cleanTitle("\x07 ✳ Claude Code ")).toBe("✳ Claude Code");
  });
  it("drops the shell's own path", () => {
    expect(cleanTitle("C:\\Program Files\\PowerShell\\7\\pwsh.exe")).toBeNull();
    expect(cleanTitle("Administrator: C:\\WINDOWS\\system32\\cmd.exe")).toBeNull();
    expect(cleanTitle("  ")).toBeNull();
  });
  it("shows the command cmd is running", () => {
    expect(cleanTitle("C:\\WINDOWS\\system32\\cmd.exe - ping  -n 5 host")).toBe("ping  -n 5 host");
  });
});

describe("folderName", () => {
  it("is the last part of a path", () => {
    expect(folderName("C:\\Users\\me\\shop")).toBe("shop");
    expect(folderName("/var/www/")).toBe("www");
    expect(folderName("/")).toBe("/");
    expect(folderName(null)).toBeNull();
  });
});
