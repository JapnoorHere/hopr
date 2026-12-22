import { beforeEach, describe, expect, it } from "vitest";
import { parentPath } from "./format";
import { Pane, type Read } from "./pane.svelte";
import type { FileRow } from "./rows";

const row = (dir: string, name: string, kind: FileRow["kind"] = "file"): FileRow => ({
  name,
  path: `${dir === "/" ? "" : dir}/${name}`,
  kind,
  size: name.length,
  modified: 0,
  mode: 0o644,
  owner: null,
  group: null,
});

const TREE: Record<string, FileRow[]> = {
  "/": [row("/", "www", "dir"), row("/", "etc", "dir")],
  "/www": [
    row("/www", "app.js"),
    row("/www", "assets", "dir"),
    row("/www", "about.html"),
    row("/www", "zeta.txt"),
    row("/www", ".env"),
  ],
};

class Fake extends Pane {
  readonly side = "remote";
  delay: Record<string, number> = {};
  protected async read(path: string): Promise<Read> {
    await new Promise((r) => setTimeout(r, this.delay[path] ?? 0));
    const rows = TREE[path];
    return rows ? { ok: true, rows } : { ok: false, message: `No ${path}` };
  }
  parent(path: string) {
    return path === "/" ? null : parentPath(path);
  }
}

const names = (p: Pane) => p.chosen.map((r) => r.name);
const plain = { ctrl: false, shift: false };

describe("a folder on screen", () => {
  let p: Fake;
  beforeEach(async () => {
    localStorage.clear();
    p = new Fake();
    await p.go("/www");
  });

  it("lists folders first and hides dot files", () => {
    expect(p.shown.map((r) => r.name)).toEqual(["assets", "about.html", "app.js", "zeta.txt"]);
  });

  it("a refresh doesn't call off a folder that is opening", async () => {
    p.delay["/"] = 5;
    const going = p.go("/");
    await p.refresh();
    expect(await going).toBe(true);
    expect(p.cwd).toBe("/");
  });

  it("selects one, adds with Ctrl and takes a range with Shift", () => {
    p.click("/www/about.html", plain);
    p.click("/www/zeta.txt", { ctrl: false, shift: true });
    expect(names(p)).toEqual(["about.html", "app.js", "zeta.txt"]);
    p.click("/www/app.js", { ctrl: true, shift: false });
    expect(names(p)).toEqual(["about.html", "zeta.txt"]);
    // The range follows the anchor, it doesn't grow from the last end.
    p.click("/www/about.html", plain);
    p.click("/www/zeta.txt", { ctrl: false, shift: true });
    p.click("/www/app.js", { ctrl: false, shift: true });
    expect(names(p)).toEqual(["about.html", "app.js"]);
  });

  it("moves with the keyboard and stops at the ends", () => {
    p.move(1, plain);
    expect(names(p)).toEqual(["assets"]);
    p.move(1, { ctrl: false, shift: true });
    expect(names(p)).toEqual(["assets", "about.html"]);
    p.move(99, plain);
    expect(names(p)).toEqual(["zeta.txt"]);
    p.move(-1, { ctrl: true, shift: false });
    expect(names(p)).toEqual(["zeta.txt"]);
    expect(p.cursor).toBe("/www/app.js");
  });

  it("jumps by typing, and goes round on the same letter", () => {
    p.jump("a", 1000);
    expect(names(p)).toEqual(["assets"]);
    p.jump("a", 1100);
    expect(names(p)).toEqual(["about.html"]);
    p.jump("a", 5000);
    p.jump("p", 5100);
    expect(names(p)).toEqual(["app.js"]);
  });

  it("goes back and forward, landing on the folder it came out of", async () => {
    await p.up();
    expect(p.cwd).toBe("/");
    expect(names(p)).toEqual(["www"]);
    await p.back();
    expect(p.cwd).toBe("/www");
    expect(p.canForward).toBe(true);
    await p.forward();
    expect(p.cwd).toBe("/");
  });

  it("stays where it is when a folder can't be opened", async () => {
    expect(await p.go("/root")).toBe(false);
    expect(p.error).toBe("No /root");
    expect(p.cwd).toBe("/www");
    p.dismiss();
    expect(p.shown).toHaveLength(4);
  });

  it("ignores a slow answer once another folder was asked for", async () => {
    p.delay["/"] = 20;
    const slow = p.go("/");
    await p.go("/www");
    await slow;
    expect(p.cwd).toBe("/www");
  });
});
