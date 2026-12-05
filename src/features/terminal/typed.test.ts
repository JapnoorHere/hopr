import { describe, expect, it } from "vitest";
import { TypedLine } from "./typed";

const typed = (...keys: string[]) => {
  const line = new TypedLine();
  for (const k of keys) line.add(k);
  return line.text;
};

describe("TypedLine", () => {
  it("keeps what was typed and what was rubbed out", () => {
    expect(typed("r", "m", " -rf x", "\x7f", "y")).toBe("rm -rf y");
  });
  it("starts again after Enter, Ctrl+C and Ctrl+U", () => {
    expect(typed("ls\r")).toBe("");
    expect(typed("rm -rf x", "\r", "ls")).toBe("ls");
    expect(typed("rm -rf x", "\x03", "ls")).toBe("ls");
    expect(typed("rm -rf x", "\x15", "ls")).toBe("ls");
  });
  it("says nothing once a key was used that only the shell understands", () => {
    expect(typed("rm ", "\t")).toBe("");
    expect(typed("\x1b[A")).toBe("");
    expect(typed("\x1b[A", "\r", "ls")).toBe("ls");
  });
});
