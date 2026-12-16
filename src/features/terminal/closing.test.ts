import { describe, expect, it } from "vitest";
import { programOf } from "./closing.svelte";

describe("programOf", () => {
  it("names the program, not how it was started", () => {
    expect(programOf("vim notes.md")).toBe("vim");
    expect(programOf("sudo apt upgrade")).toBe("apt");
    expect(programOf("NODE_ENV=dev /usr/bin/node app.js")).toBe("node");
    expect(programOf("C:\\tools\\Ping.exe -n 5 host")).toBe("Ping");
  });
});
