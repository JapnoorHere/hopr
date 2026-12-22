import { describe, expect, it } from "vitest";
import { SnippetTrigger } from "./trigger";

const type = (t: SnippetTrigger, ...keys: string[]) => keys.map((k) => t.typed(k)).at(-1);

describe("the ;; trigger", () => {
  it("fires at the start of a line only", () => {
    expect(type(new SnippetTrigger(), ";", ";")).toBe(true);
    expect(type(new SnippetTrigger(), "a", ";", ";")).toBe(false);
    expect(type(new SnippetTrigger(), "l", "s", "\r", ";", ";")).toBe(true);
    expect(type(new SnippetTrigger(), "x", "\x03", ";", ";")).toBe(true);
  });

  it("is not fooled by history, pastes or a key in between", () => {
    expect(type(new SnippetTrigger(), "\x1b[A", ";", ";")).toBe(false);
    expect(type(new SnippetTrigger(), ";;")).toBe(false);
    expect(type(new SnippetTrigger(), ";", " ", ";")).toBe(false);
  });

  it("ignores what the terminal answers by itself", () => {
    expect(type(new SnippetTrigger(), "\x1b[2;1R", ";", "\x1b[I", ";")).toBe(true);
  });

  it("starts over when the first ; is taken back", () => {
    const t = new SnippetTrigger();
    expect(type(t, ";", "\x7f", ";", ";")).toBe(true);
    t.cleared();
    expect(type(t, ";", ";")).toBe(true);
  });
});
