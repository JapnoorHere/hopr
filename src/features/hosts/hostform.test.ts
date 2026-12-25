import { describe, expect, it } from "vitest";
import type { Host } from "$lib/ipc";
import { fieldOf, HostForm } from "./hostform.svelte";
import { parseSshLine } from "./sshline";

const bastion = { id: "b", label: "bastion", hostname: "10.0.0.1" } as Host;

function filled(line: string, hosts: Host[] = [bastion], keys = [{ id: "k", label: "id_work" }]) {
  const f = new HostForm();
  const parsed = parseSshLine(line);
  if (!parsed) throw new Error("not an ssh line");
  return { f, missing: f.fill(parsed, hosts, keys) };
}

describe("HostForm", () => {
  it("fills every field from a pasted ssh command", () => {
    const { f, missing } = filled("ssh -A -p 2222 -J bastion -i ~/.ssh/id_work dev@10.0.3.4 htop");
    expect(missing).toEqual([]);
    expect(f.toInput(null)).toMatchObject({
      hostname: "10.0.3.4",
      port: 2222,
      username: "dev",
      jumpHostId: "b",
      auth: "key",
      keyId: "k",
      agentForwarding: true,
      options: { startCommand: "htop", theme: null },
    });
  });

  it("says which jump host or key it doesn't have", () => {
    const { missing } = filled("ssh -J ops@edge:22 -i work.pem dev@web");
    expect(missing).toHaveLength(2);
    expect(missing[0]).toContain("ops@edge:22");
  });

  it("knows when something changed", () => {
    const f = new HostForm();
    expect(f.changed).toBe(false);
    f.password = "x";
    expect(f.changed).toBe(true);
    f.settle();
    expect(f.changed).toBe(false);
  });

  it("opens the section an error is in, and waits with empty fields until Save", () => {
    const f = new HostForm();
    f.leave("hostname", false);
    expect(f.errors.hostname).toBeUndefined();
    f.hostname = "two words";
    f.leave("hostname", false);
    expect(f.errors.hostname).toBeTruthy();
    f.proxyProtocol = "http";
    f.errors = f.validate(false);
    expect([...f.broken]).toEqual(["route"]);
  });

  it("places backend errors", () => {
    expect(fieldOf("Keep-alive must be at most 3600 seconds")).toBe("keepAlive");
    expect(fieldOf("Port must be between 1 and 65535")).toBe("port");
    expect(fieldOf("The disk is full")).toBeNull();
  });
});

describe("before connecting", () => {
  it("checks knocking ports and the wake address, and keeps them for direct hosts only", () => {
    const f = new HostForm();
    f.hostname = "nas";
    f.username = "me";
    f.knock = "7000, 8000/icmp";
    f.wakeMac = "00:11:22";
    let e = f.validate(true);
    expect(e.knock).toContain("8000/icmp");
    expect(e.wakeMac).toContain("00:11");
    f.knock = "7000 8000/udp;9000:TCP";
    f.wakeMac = "00-11-22-aa-bb-cc";
    e = f.validate(true);
    expect([e.knock, e.wakeMac]).toEqual([undefined, undefined]);
    expect(f.toInput(null).options).toMatchObject({ knock: "7000 8000/udp;9000:TCP" });
    f.jumpHostId = "bastion";
    expect(f.toInput(null).options).toMatchObject({ knock: null, wakeMac: null });
  });
});
