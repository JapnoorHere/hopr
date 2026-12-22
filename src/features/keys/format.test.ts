import { describe, expect, it } from "vitest";
import type { Host, KnownHost } from "$lib/ipc";
import { hostsFor, keyType, serverName } from "./format";

const known = (hostPattern: string, port = 22) => ({ hostPattern, port }) as KnownHost;

describe("keys and servers", () => {
  it("names key types", () => {
    expect(keyType("ssh-ed25519")).toBe("Ed25519");
    expect(keyType("ecdsa-sha2-nistp256")).toBe("ECDSA P-256");
    expect(keyType("ssh-rsa")).toBe("RSA");
    expect(keyType("sk-ssh-ed25519@openssh.com")).toBe("Security key, Ed25519");
    expect(keyType("ssh-new")).toBe("ssh-new");
  });

  it("names servers and finds their hosts", () => {
    expect(serverName(known("db.test"))).toBe("db.test");
    expect(serverName(known("db.test", 2222))).toBe("db.test:2222");
    expect(serverName(known("|1|abc|def"))).toBe("Hidden name");
    const hosts = [
      { hostname: "DB.test", port: 2222 },
      { hostname: "db.test", port: 22 },
    ] as Host[];
    expect(hostsFor(known("db.test", 2222), hosts)).toEqual([hosts[0]]);
  });
});
