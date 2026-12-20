import { describe, expect, it } from "vitest";
import type { Host } from "$lib/ipc";
import { filterChips, highlight, matchesQuery, passes, sectionHosts, sortHosts } from "./filter";

function host(over: Partial<Host>): Host {
  return {
    id: "h",
    label: "prod-db",
    hostname: "10.0.0.4",
    port: 22,
    protocol: "ssh",
    serial: null,
    proxyCommand: null,
    username: "deploy",
    groupId: null,
    tags: ["db", "eu"],
    auth: "password",
    keyId: null,
    jumpHostId: null,
    agentForwarding: false,
    proxy: null,
    hasProxyPassword: false,
    hasPassword: false,
    hasTotp: false,
    favorite: false,
    environment: "prod",
    notes: "",
    options: {},
    lastConnectedAt: null,
    connectCount: 0,
    createdAt: "",
    updatedAt: "",
    ...over,
  };
}

describe("matchesQuery", () => {
  it("matches any field and ANDs words", () => {
    const h = host({});
    expect(matchesQuery(h, "")).toBe(true);
    expect(matchesQuery(h, "PROD")).toBe(true);
    expect(matchesQuery(h, "10.0")).toBe(true);
    expect(matchesQuery(h, "deploy eu")).toBe(true);
    expect(matchesQuery(h, "deploy us")).toBe(false);
  });

  it("supports field filters", () => {
    const h = host({});
    expect(matchesQuery(h, "tag:db")).toBe(true);
    expect(matchesQuery(h, "tag:web")).toBe(false);
    expect(matchesQuery(h, "env:prod")).toBe(true);
    expect(matchesQuery(h, "user:root")).toBe(false);
  });
});

describe("sectionHosts", () => {
  it("builds favorites, recent, groups and ungrouped", () => {
    const hosts = [
      host({ id: "a", favorite: true, groupId: "g1" }),
      host({ id: "b", lastConnectedAt: "2026-10-16T10:00:00Z" }),
      host({ id: "c", groupId: "missing" }),
    ];
    const s = sectionHosts(hosts, [{ id: "g1", name: "Prod", sortOrder: 1 }], "", true);
    expect(s.map((x) => [x.id, x.hosts.map((h) => h.id)])).toEqual([
      ["favorites", ["a"]],
      ["recent", ["b"]],
      ["g1", ["a"]],
      ["ungrouped", ["b", "c"]],
    ]);
  });

  it("hides Recent by default without removing recently used hosts from the library", () => {
    const h = host({ lastConnectedAt: "2026-10-16T10:00:00Z", favorite: true });
    expect(sectionHosts([h], [], "").map((section) => section.id)).toEqual([
      "favorites",
      "ungrouped",
    ]);
  });

  it("flattens to results when searching", () => {
    const s = sectionHosts([host({ id: "a" }), host({ id: "b", label: "web" })], [], "web", true);
    expect(s).toEqual([
      { id: "results", title: "Results", hosts: [expect.objectContaining({ id: "b" })] },
    ]);
  });
});

describe("filters and sorting", () => {
  const up = {
    a: { id: "a", ms: 20, status: "reachable" },
    b: { id: "b", ms: 5, status: "reachable" },
  };
  const hosts = [
    host({ id: "a", label: "web-10", favorite: true, tags: ["web"] }),
    host({ id: "b", label: "web-2", environment: "dev", tags: ["web", "eu"] }),
    host({ id: "c", label: "db", lastConnectedAt: "2026-10-16T10:00:00Z", tags: [] }),
  ];

  it("narrows with every chip that is on", () => {
    const left = (f: string[]) => hosts.filter((h) => passes(h, f, up)).map((h) => h.id);
    expect(left([])).toEqual(["a", "b", "c"]);
    expect(left(["prod", "online"])).toEqual(["a"]);
    expect(left(["tag:web", "tag:eu"])).toEqual(["b"]);
  });

  it("offers only chips that match something, common tags first", () => {
    expect(filterChips(hosts, up).map((c) => [c.id, c.count])).toEqual([
      ["fav", 1],
      ["prod", 2],
      ["online", 2],
      ["tag:web", 2],
      ["tag:eu", 1],
    ]);
    expect(filterChips(hosts, {}).some((c) => c.id === "online")).toBe(false);
  });

  it("sorts names with numbers in order, last used first, and fastest first", () => {
    const ids = (s: "name" | "recent" | "latency") => sortHosts(hosts, s, up).map((h) => h.id);
    expect(ids("name")).toEqual(["c", "b", "a"]);
    expect(ids("recent")).toEqual(["c", "b", "a"]);
    expect(ids("latency")).toEqual(["b", "a", "c"]);
  });

  it("keeps an empty group in the list until something narrows it", () => {
    const g = [{ id: "g1", name: "New", sortOrder: 1 }];
    expect(sectionHosts([host({})], g, "").map((s) => s.id)).toEqual(["g1", "ungrouped"]);
    expect(sectionHosts([host({})], g, "", false, true).map((s) => s.id)).toEqual(["ungrouped"]);
  });
});

describe("highlight", () => {
  it("marks every plain search word, merging overlaps", () => {
    expect(highlight("api-prod-1", "prod")).toEqual([
      { text: "api-", hit: false },
      { text: "prod", hit: true },
      { text: "-1", hit: false },
    ]);
    expect(highlight("Staging", "stag ging")).toEqual([{ text: "Staging", hit: true }]);
  });

  it("ignores field filters and leaves text without hits whole", () => {
    expect(highlight("db-1", "env:prod")).toEqual([{ text: "db-1", hit: false }]);
    expect(highlight("db-1", "")).toEqual([{ text: "db-1", hit: false }]);
  });
});
