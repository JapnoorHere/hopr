import { expect, it } from "vitest";
import type { ConfigHost, Host } from "$lib/ipc";
import { configAddress, configMatches, unsaved } from "./configs.svelte";

const config = (alias: string, over: Partial<ConfigHost> = {}): ConfigHost => ({
  alias,
  hostname: `${alias}.example.com`,
  port: 22,
  username: "ann",
  identity: null,
  keyExposed: false,
  jump: null,
  proxyCommand: null,
  ...over,
});
const host = (label: string, hostname: string) =>
  ({ label, hostname, username: "ann", port: 22 }) as Host;

it("leaves out hosts that are saved, by name or address", () => {
  const all = [config("web"), config("db"), config("cache")];
  const saved = [host("Web", "10.0.0.1"), host("Main database", "DB.example.com")];
  expect(unsaved(all, saved).map((c) => c.alias)).toEqual(["cache"]);
});

it("searches name and address", () => {
  expect(configMatches(config("web"), "")).toBe(true);
  expect(configMatches(config("web"), "ann WEB")).toBe(true);
  expect(configMatches(config("web"), "db")).toBe(false);
});

it("says where it leads", () => {
  expect(configAddress(config("web"))).toBe("ann@web.example.com");
  expect(configAddress(config("web", { port: 2222, jump: "bastion" }))).toBe(
    "ann@web.example.com:2222 via bastion",
  );
});
