import { expect, it } from "vitest";
import { findFix } from "./fixes";

const fix = (command: string, output: string, windows = false) =>
  findFix({ command, output, windows })?.command;

it("git", () => {
  expect(
    fix(
      "git push",
      "fatal: The current branch new has no upstream branch.\nTo push, use\n\n    git push --set-upstream origin new\n",
    ),
  ).toBe("git push --set-upstream origin new");
  expect(fix("git push", " ! [rejected]        main -> main (fetch first)")).toBe(
    "git pull --rebase",
  );
  expect(
    fix(
      "git stauts -s",
      "git: 'stauts' is not a git command. See 'git --help'.\n\nThe most similar command is\n\tstatus",
    ),
  ).toBe("git status -s");
  expect(fix("git commit -amend", "error: did you mean `--amend` (with two dashes)?")).toBe(
    "git commit --amend",
  );
});

it("a busy port", () => {
  const node = "Error: listen EADDRINUSE: address already in use :::3000";
  expect(fix("npm start", node)).toBe("sudo ss -ltnp 'sport = :3000'");
  expect(fix("npm start", node, true)).toBe("netstat -ano | findstr :3000");
  expect(fix("vite", "Error: Port 5173 is already in use")).toContain(":5173");
  expect(fix("x", "bind: address already in use")).toBeUndefined();
});

it("packages, folders and rights", () => {
  expect(
    fix("htop", "Command 'htop' not found, but can be installed with:\nsudo apt install htop"),
  ).toBe("sudo apt install htop");
  expect(fix("mkdir a/b", "mkdir: cannot create directory ‘a/b’: No such file or directory")).toBe(
    "mkdir -p a/b",
  );
  expect(fix("rm old", "rm: cannot remove 'old': Is a directory")).toBe("rm -r old");
  expect(fix("cat /etc/shadow", "cat: /etc/shadow: Permission denied")).toBe(
    "sudo cat /etc/shadow",
  );
  expect(fix("ssh a", "a: Permission denied (publickey).")).toBeUndefined();
  expect(fix("sudo cat x", "Permission denied")).toBeUndefined();
});

it("what a server prints can't smuggle a command in", () => {
  expect(fix("git push", "git push --set-upstream origin x;reboot")).toBeUndefined();
  expect(fix("ls", "all good")).toBeUndefined();
});
