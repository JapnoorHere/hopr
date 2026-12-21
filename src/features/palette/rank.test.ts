import { describe, expect, it } from "vitest";
import { type Rankable, rank, relevance } from "./rank";

const item = (id: string, section: string, title: string, more: Partial<Rankable> = {}) => ({
  id,
  section,
  title,
  ...more,
});

const items = [
  item("web", "Hosts", "web-01", { detail: "dev@10.0.0.4", words: "nginx prod" }),
  item("db", "Hosts", "db-primary", { detail: "dev@10.0.0.5" }),
  item("split", "Commands", "Split pane right"),
  item("settings", "Commands", "Settings"),
];
const none = () => 0;

describe("palette ranking", () => {
  it("puts the section with the best match first", () => {
    expect(rank("set", items, none)[0]?.items[0]?.id).toBe("settings");
    expect(rank("web", items, none)[0]?.name).toBe("Hosts");
  });

  it("finds hosts by address, tag, and words in any order", () => {
    expect(rank("10.0.0.5", items, none)[0]?.items[0]?.id).toBe("db");
    expect(rank("prod web", items, none)[0]?.items[0]?.id).toBe("web");
  });

  it("matches initials and drops scattered letters", () => {
    expect(relevance("spr", items[2] as Rankable)).not.toBeNull();
    expect(relevance("tns", items[2] as Rankable)).toBeNull();
  });

  it("lets use break ties, not beat a better match", () => {
    const two = [item("a", "Hosts", "web-a"), item("b", "Hosts", "web-b")];
    expect(rank("web", two, (id) => (id === "b" ? 4 : 0))[0]?.items[0]?.id).toBe("b");
    expect(rank("settings", items, (id) => (id === "web" ? 999 : 0))[0]?.items[0]?.id).toBe(
      "settings",
    );
  });
});
