import { describe, expect, it } from "vitest";
import { initials } from "./initials";

const all = (...names: string[]) => names.map((name, i) => ({ id: String(i), name }));
const of = (...names: string[]) => {
  const list = all(...names);
  return list.map((p) => initials(p, list));
};

describe("initials", () => {
  it("is one letter while that is enough", () => {
    expect(of("", "work", "Home lab")).toEqual(["P", "W", "H"]);
  });
  it("adds a letter when two start the same", () => {
    expect(of("Work", "Web", "Home")).toEqual(["Wo", "We", "H"]);
    expect(of("Home lab", "Home")).toEqual(["HL", "Ho"]);
    expect(of("Client A", "Client B")).toEqual(["CA", "CB"]);
    expect(of("", "Private")).toEqual(["Pe", "Pr"]);
    expect(of("Team", "Test")).toEqual(["Ta", "Ts"]);
  });
  it("copes with short names and emoji", () => {
    expect(of("W", "Web")).toEqual(["W", "We"]);
    expect(of("👩‍💻 dev", "Ops")).toEqual(["👩‍💻", "O"]);
  });
});
