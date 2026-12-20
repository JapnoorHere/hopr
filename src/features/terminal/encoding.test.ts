import { describe, expect, it } from "vitest";
import { ENCODINGS, transcoder } from "./encoding";

const utf8 = (s: string) => new TextEncoder().encode(s);
const text = (b: Uint8Array) => new TextDecoder().decode(b);

describe("transcoder", () => {
  it("does nothing for UTF-8 and unknown names", () => {
    expect(transcoder("")).toBeNull();
    expect(transcoder("utf-8")).toBeNull();
    expect(transcoder("klingon")).toBeNull();
  });

  it("knows every encoding on offer", () => {
    for (const e of ENCODINGS.filter((x) => x.id)) expect(transcoder(e.id), e.id).not.toBeNull();
  });

  it("goes both ways for one-byte and two-byte encodings", () => {
    const latin = transcoder("windows-1252");
    expect([...(latin?.input(utf8("é€\r")) ?? [])]).toEqual([0xe9, 0x80, 13]);
    expect(text(latin?.output(Uint8Array.of(0xe9)) ?? utf8(""))).toBe("é");
    for (const [name, s] of [
      ["shift_jis", "漢字"],
      ["gb18030", "你好"],
      ["euc-kr", "한국"],
      ["big5", "繁體"],
      ["koi8-r", "Привет"],
    ] as const) {
      const t = transcoder(name);
      expect(text(t?.output(t.input(utf8(s))) ?? utf8("")), name).toBe(s);
    }
  });

  it("joins a character split over two chunks, and marks what it can't write", () => {
    const t = transcoder("shift_jis");
    const bytes = t?.input(utf8("漢")) ?? utf8("");
    const first = text(t?.output(bytes.slice(0, 1)) ?? utf8(""));
    expect(first + text(t?.output(bytes.slice(1)) ?? utf8(""))).toBe("漢");
    expect([...(transcoder("koi8-r")?.input(utf8("漢")) ?? [])]).toEqual([63]);
  });
});
