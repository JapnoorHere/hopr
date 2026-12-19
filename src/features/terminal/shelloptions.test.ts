import { beforeEach, describe, expect, it } from "vitest";
import { parseShells, shellOptions } from "./shelloptions.svelte";

const shell = (id: string) => ({ id, name: id, program: id, args: [] });

describe("shell options", () => {
  beforeEach(() => localStorage.clear());

  it("drops what it doesn't know and keeps a start command on one line", () => {
    const s = parseShells({
      first: 3,
      shells: { pwsh: { cwd: "C:\\w", command: "a\r\nb", theme: "nope" }, cmd: null },
    });
    expect(s.first).toBeNull();
    expect(s.shells.pwsh).toEqual({ cwd: "C:\\w", command: "a b", theme: null, hidden: false });
    expect(s.shells.cmd?.hidden).toBe(false);
    expect(parseShells(null)).toEqual({ first: null, shells: {} });
  });

  it("puts the default first and leaves hidden ones out", () => {
    const found = ["pwsh", "cmd", "git-bash"].map(shell);
    shellOptions.setFirst("git-bash");
    shellOptions.update("cmd", { hidden: true });
    expect(shellOptions.arrange(found).map((s) => s.id)).toEqual(["git-bash", "pwsh"]);
    shellOptions.update("cmd", { hidden: false });
    expect(shellOptions.arrange(found)).toHaveLength(3);
  });
});
