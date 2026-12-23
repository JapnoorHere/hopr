import { expect, it } from "vitest";
import { firstWord, ghost, type Known, type Past } from "./ghost";

const past = (command: string, cwd: string | null = null, exit: number | null = 0): Past => ({
  command,
  cwd,
  exit,
});
const known = (k: Partial<Known>): Known => ({ here: [], elsewhere: [], snippets: [], ...k });

it("prefers this folder, then this host, then snippets, then other hosts", () => {
  const k = known({
    here: [
      past("git push origin main", "/a"),
      past("git pull", "/b"),
      past("systemctl status nginx"),
    ],
    snippets: ["journalctl -u nginx -f"],
    elsewhere: [past("journalctl -xe"), past("htop -d 5")],
  });
  expect(ghost("git p", "/b", k)).toBe("ull");
  expect(ghost("git p", "/c", k)).toBe("ush origin main");
  expect(ghost("jour", null, k)).toBe("nalctl -u nginx -f");
  expect(ghost("hto", null, k)).toBe("p -d 5");
  expect(ghost("xyz", null, k)).toBe("");
});

it("stays quiet when it should", () => {
  const k = known({
    here: [past("rm -rf /srv"), past("gti status", null, 127), past("a\nb"), past("ls")],
  });
  expect(ghost("rm ", null, k)).toBe("");
  expect(ghost("gti", null, k)).toBe("");
  expect(ghost("l", null, k)).toBe("");
  expect(ghost("ls", null, k)).toBe("");
  expect(ghost(" ls", null, known({ here: [past(" ls -la")] }))).toBe("");
});

it("knows folders you worked in", () => {
  const k = known({ here: [past("make", "/srv/shop/api"), past("ls", "/srv/my docs")] });
  expect(ghost("cd sh", "/srv", k)).toBe("op/api");
  expect(ghost("cd /srv/s", "/home", k)).toBe("hop/api");
  expect(ghost("cd m", "/srv", k)).toBe("");
});

it("takes one word at a time", () => {
  expect(firstWord("ush origin main")).toBe("ush");
  expect(firstWord(" origin main")).toBe(" origin");
  expect(firstWord("op/api")).toBe("op/");
});
