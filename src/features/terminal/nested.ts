/**
 * Shells opened inside a shell (`sudo su`, `docker exec … bash`, `ssh`). The outer one says
 * nothing until they end, so Hopsh has to see for itself that a new prompt is waiting.
 */
import { commandsOf } from "./danger";

const SHELL = /^(bash|zsh|fish|sh|dash|ash|ksh|pwsh|powershell)$/;
/** Shells whose prompt Hopsh can hook into (see `typedLine`). */
const HOOKED = /^(bash|zsh|pwsh|powershell)$/;
const RUNNERS = /^(docker|podman|nerdctl|docker-compose|kubectl|oc|lxc|incus|crictl)$/;
/** Options that take the next word as their value. */
const SUDO_VALUE = /^(-[a-zA-Z]*[ugpCTRDhrt]|--(user|group|prompt|host|chdir|chroot|role|type))$/;
const SSH_VALUE = /^-[a-zA-Z0-9]*[BbcDEeFIiJLlmOoPpQRSWw]$/;

export interface Opens {
  /** Hopsh knows how to have it report its commands. */
  hook: boolean;
}

const base = (word: string) => (word.split(/[\\/]/).at(-1) ?? word).replace(/\.exe$/i, "");
const MAYBE: Opens = { hook: true };

/** Words after the options, given which options take a value. */
function rest(args: string[], takesValue: RegExp): string[] {
  let i = 0;
  while (i < args.length && args[i]?.startsWith("-")) {
    if (args[i] === "--") return args.slice(i + 1);
    i += takesValue.test(args[i] ?? "") ? 2 : 1;
  }
  return args.slice(i);
}

function one(words: string[]): Opens | null {
  let i = 0;
  while (/^\w+=/.test(words[i] ?? "")) i++;
  const [first, ...args] = words.slice(i);
  if (!first) return null;
  const name = base(first);
  if (name === "exec" || name === "command" || name === "env") return one(args);
  if (name === "sudo" || name === "doas") {
    const inner = rest(args, SUDO_VALUE);
    if (inner.length) return one(inner);
    return args.some((a) => /^(-[a-zA-Z]*[is][a-zA-Z]*|--login|--shell)$/.test(a)) ? MAYBE : null;
  }
  if (name === "su") return args.some((a) => /^(-\w*c|--command.*)$/.test(a)) ? null : MAYBE;
  if (SHELL.test(name)) {
    const only = args.every((a) => /^[-+]/.test(a)) && !args.some((a) => /^-\w*c$/i.test(a));
    return only ? { hook: HOOKED.test(name) } : null;
  }
  if (name === "ssh") {
    if (args.some((a) => /^-[a-zA-Z0-9]*[NfT]/.test(a) && !SSH_VALUE.test(a))) return null;
    const after = rest(args, SSH_VALUE);
    // `ssh host -p 22`: options may follow the host too.
    return after.length > 0 && rest(after.slice(1), SSH_VALUE).length === 0 ? MAYBE : null;
  }
  if (RUNNERS.test(name)) {
    const last = base(args.at(-1) ?? "");
    return args.some((a) => a === "exec" || a === "run" || a === "shell") && SHELL.test(last)
      ? { hook: HOOKED.test(last) }
      : null;
  }
  if (name === "wsl" && !args.length) return MAYBE;
  if (name === "nix-shell" || name === "newgrp") return MAYBE;
  if (name === "machinectl" && args[0] === "shell") return MAYBE;
  if (name === "vagrant" && args[0] === "ssh") return MAYBE;
  if ((name === "poetry" || name === "pipenv") && args[0] === "shell") return MAYBE;
  return null;
}

/** Whether a command line ends in another shell to type in. */
export function opensShell(command: string): Opens | null {
  // Fed by a pipe or left in the background, it isn't one to type in.
  if (/(^|[^|])\|[^|][^;&|]*$|&\s*$/.test(command)) return null;
  const last = commandsOf(command).at(-1);
  return last ? one(last) : null;
}

/** A prompt that names who and where: nothing else looks like it. */
const FULL = /(^|[\s([])[\w.-]+@[\w.-]+[\s:\])~/].*[$#%❯➜]\s?$/;
const ANY = /[$#%❯➜]\s?$/;
const PWSH = /^(\(.+\) )?PS .*>\s?$/;

/**
 * The prompt in `line` (the cursor's line, up to the cursor), when it is one. `expected`: a
 * shell was just opened, so a short prompt will do. Percentages and bars aren't prompts.
 */
export function shellPrompt(line: string, expected: boolean): { root: boolean } | null {
  if (line.length > 200 || /password|passphrase/i.test(line)) return null;
  if (/\d%\s?$|##\s?$/.test(line)) return null;
  if (!FULL.test(line) && !(expected && (ANY.test(line) || PWSH.test(line)))) return null;
  return { root: isRoot(line) || (expected && /#\s?$/.test(line)) };
}

/** `root@db:~# `, `[root@db ~]# `, `/ # `, `# `. */
export function isRoot(line: string): boolean {
  return /#\s?$/.test(line) && (/\broot\b/.test(line) || /^(\S*[:/~]\S*)?\s*#\s?$/.test(line));
}
