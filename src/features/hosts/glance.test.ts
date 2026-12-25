import { expect, it } from "vitest";
import type { Glance } from "$lib/ipc";
import { levelOf, meters, since } from "./glance";

const GB = 1024 ** 3;
const size = (b: number) => `${Math.round(b / GB)} GB`;
const glance = (over: Partial<Glance>): Glance => ({
  os: null,
  uptime: null,
  cores: null,
  load: null,
  cpu: null,
  memory: null,
  memoryUsed: null,
  disks: [],
  ...over,
});

it("turns a glance into meters", () => {
  const list = meters(
    glance({
      cores: 4,
      cpu: 40,
      load: 0.5,
      memory: 8 * GB,
      memoryUsed: 7 * GB,
      disks: [{ mount: "/", total: 100 * GB, used: 96 * GB }],
    }),
    size,
  );
  expect(list.map((m) => [m.name, m.value, m.level])).toEqual([
    ["Processor · 4 cores", "40% · load 0.50", "ok"],
    ["Memory", "7 GB of 8 GB", "high"],
    ["Disk", "96 GB of 100 GB", "full"],
  ]);
});

it("leaves out what the server doesn't tell", () => {
  expect(meters(glance({}), size)).toEqual([]);
  const mac = meters(glance({ cores: 10, load: 20, memory: 16 * GB }), size);
  expect(mac.map((m) => [m.id, m.part, m.level])).toEqual([
    ["cpu", 1, "high"],
    ["memory", null, "ok"],
  ]);
});

it("says how long and how full", () => {
  expect(since(30)).toBe("1 minute");
  expect(since(3 * 3600)).toBe("3 hours");
  expect(since(9 * 86_400)).toBe("9 days");
  expect([0.5, 0.85, 0.95].map(levelOf)).toEqual(["ok", "high", "full"]);
});
