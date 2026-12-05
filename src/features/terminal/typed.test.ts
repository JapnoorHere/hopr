import { describe, expect, it } from "vitest";
import { TypedLine } from "./typed";

const after = (...keys: string[]) => {
  const line = new TypedLine();
  for (const k of keys) line.add(k);
  return line.text;
};

describe("TypedLine", () => {
  it("keeps what was typed and what was rubbed out", () => {
    expect(after("r", "m", " -rf x", "\x7f", "y")).toBe("rm -rf y");
  });
  it("starts again after Enter, Ctrl+C and Ctrl+U", () => {
    expect(after("ls\r")).toBe("");
    expect(after("rm -rf x", "\r", "ls")).toBe("ls");
    expect(after("rm -rf x", "\x03", "ls")).toBe("ls");
    expect(after("rm -rf x", "\x15", "ls")).toBe("ls");
  });
  it("says nothing once a key was used that only the shell understands", () => {
    expect(after("rm ", "\t")).toBe("");
    expect(after("\x1b[A")).toBe("");
    expect(after("\x1b[A", "\r", "ls")).toBe("ls");
  });
});
