import { Terminal } from "@xterm/xterm";
import { describe, expect, it } from "vitest";
import { attachKittyKeys, encodeKey, type Key } from "./kittykeys";

const key = (k: string, code: string, mods: Partial<Key> = {}): Key => ({
  key: k,
  code,
  shiftKey: false,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  ...mods,
});

describe("encodeKey", () => {
  it("tells Shift+Enter and Ctrl+Enter from Enter", () => {
    expect(encodeKey(key("Enter", "Enter"))).toBeNull();
    expect(encodeKey(key("Enter", "Enter", { shiftKey: true }))).toBe("\x1b[13;2u");
    expect(encodeKey(key("Enter", "Enter", { ctrlKey: true }))).toBe("\x1b[13;5u");
  });
  it("leaves text and arrows alone, and spells out Esc and control keys", () => {
    expect(encodeKey(key("a", "KeyA"))).toBeNull();
    expect(encodeKey(key("A", "KeyA", { shiftKey: true }))).toBeNull();
    expect(encodeKey(key("ArrowUp", "ArrowUp", { ctrlKey: true }))).toBeNull();
    expect(encodeKey(key("Escape", "Escape"))).toBe("\x1b[27u");
    expect(encodeKey(key("i", "KeyI", { ctrlKey: true }))).toBe("\x1b[105;5u");
    expect(encodeKey(key("?", "Slash", { ctrlKey: true, shiftKey: true }))).toBe("\x1b[47;6u");
  });
});

describe("attachKittyKeys", () => {
  const write = (t: Terminal, s: string) => new Promise<void>((r) => t.write(s, r));
  it("follows push, pop, set and query, per screen", async () => {
    const t = new Terminal({ allowProposedApi: true });
    const said: string[] = [];
    t.onData((s) => said.push(s));
    const k = attachKittyKeys(t);
    expect(k.on).toBe(false);
    await write(t, "\x1b[>1u\x1b[?u");
    expect(k.on).toBe(true);
    expect(said).toEqual(["\x1b[?1u"]);
    await write(t, "\x1b[?1049h");
    expect(k.on).toBe(false);
    await write(t, "\x1b[=5;1u");
    expect(k.on).toBe(true);
    await write(t, "\x1b[?1049l\x1b[<u");
    expect(k.on).toBe(false);
    t.dispose();
  });
});
