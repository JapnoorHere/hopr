import { beforeEach, describe, expect, it } from "vitest";
import { shell } from "./shell.state.svelte";

describe("shell state", () => {
  beforeEach(() => {
    shell.close();
  });

  it("toggles a drawer open and closed", () => {
    shell.toggle("settings");
    expect(shell.drawer).toBe("settings");
    shell.toggle("settings");
    expect(shell.drawer).toBeNull();
  });

  it("Esc closes the open drawer", () => {
    shell.toggle("settings");
    expect(shell.closeTop()).toBe(true);
    expect(shell.drawer).toBeNull();
    expect(shell.closeTop()).toBe(false);
  });

  it("opens a section as a page, or beside a terminal", () => {
    shell.toggle("tunnels");
    expect(shell.page).toBe("tunnels");
    shell.leavePage();
    expect(shell.drawer).toBeNull();
    shell.beside = true;
    shell.toggle("snippets");
    expect(shell.page).toBeNull();
    shell.leavePage();
    expect(shell.drawer).toBe("snippets");
    // The sidebar asks for the page, whatever is on screen.
    shell.openPage("snippets");
    expect(shell.page).toBe("snippets");
  });

  it("never makes a page of a dialog", () => {
    shell.openPage("settings");
    expect(shell.page).toBeNull();
  });
});
