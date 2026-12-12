import { describe, expect, it } from "vitest";
import { sectionsThatFit } from "./rail-room";

const base = { each: 40, sections: 6, terminal: 44, terminals: 0 };

describe("sections in the side menu", () => {
  it("shows all when they fit exactly", () => {
    expect(sectionsThatFit({ ...base, room: 240 })).toBe(6);
  });
  it("gives one place to More when one doesn't fit", () => {
    expect(sectionsThatFit({ ...base, room: 239 })).toBe(4);
  });
  it("keeps room for two open terminals, not for all", () => {
    expect(sectionsThatFit({ ...base, room: 240, terminals: 1 })).toBe(3);
    expect(sectionsThatFit({ ...base, room: 328, terminals: 2 })).toBe(6);
    expect(sectionsThatFit({ ...base, room: 328, terminals: 30 })).toBe(6);
  });
  it("always shows the first one", () => {
    expect(sectionsThatFit({ ...base, room: -50, terminals: 9 })).toBe(1);
  });
});
