import { describe, expect, it } from "vitest";
import type { Host } from "$lib/ipc";
import { offerFor } from "./offer";

const saved = [{ protocol: "ssh", username: "dev", hostname: "10.0.3.4", port: 22 } as Host];

describe("offerFor", () => {
  it("connects to a typed address or a plain ssh command", () => {
    expect(offerFor("dev@web:2222", [])).toMatchObject({ kind: "connect", text: "dev@web:2222" });
    expect(offerFor("ssh -p 2222 dev@web", [])).toMatchObject({
      kind: "connect",
      text: "dev@web:2222",
    });
  });

  it("leaves a saved host to the list", () => {
    expect(offerFor("dev@10.0.3.4", saved)).toBeNull();
    expect(offerFor("dev@10.0.3.4:2222", saved)?.kind).toBe("connect");
  });

  it("saves commands that need more than an address", () => {
    expect(offerFor("ssh -J bastion dev@web", [])?.kind).toBe("save");
  });

  it("asks for a user only when the text is an address", () => {
    expect(offerFor("10.0.0.9", [])).toMatchObject({ kind: "user", host: "10.0.0.9" });
    expect(offerFor("web", [])).toBeNull();
    expect(offerFor("env:prod", [])).toBeNull();
    expect(offerFor("two words", [])).toBeNull();
  });
});
