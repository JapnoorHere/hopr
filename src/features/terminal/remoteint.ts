/**
 * Shell integration on servers. Nothing is installed there: with your permission, Hopsh types
 * one line into the shell after connecting (kept out of its history) and wipes it from the
 * screen. The answer is remembered per saved host on this device.
 */
import { readJson, writeJson } from "$lib/storage";
import { SNIPPETS } from "./shellint";

const KEY = "hopsh.integrate.hosts";

const parse = (raw: unknown): Record<string, boolean> =>
  raw && typeof raw === "object"
    ? Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === "boolean"))
    : {};

/** What was said about a host: yes, no, or not asked yet. */
export function wanted(hostId: string): boolean | null {
  return readJson(KEY, parse, {})[hostId] ?? null;
}

/** What to remember an answer under for a shell opened inside a session (`sudo su`). Only a
 *  fingerprint of the command is kept: it may hold a secret. */
export function nestedKey(place: string, command: string): string {
  let h = 5381;
  for (const c of command) h = (Math.imul(h, 33) ^ (c.codePointAt(0) ?? 0)) >>> 0;
  return `${place}>${h.toString(36)}`;
}

export function remember(hostId: string, on: boolean) {
  writeJson(KEY, { ...readJson(KEY, parse, {}), [hostId]: on });
}

/** What seems to be waiting at the prompt: a Unix shell, PowerShell, or something else. */
export type PromptKind = "unix" | "pwsh";

/** The shell waiting for a command on the last line of the screen, if one is. */
export function promptKind(screen: string): PromptKind | null {
  const last = screen.trimEnd().split("\n").at(-1) ?? "";
  if (last.length >= 160 || /password|passphrase/i.test(last)) return null;
  if (/^(\(.+\) )?PS .*>$/.test(last)) return "pwsh";
  if (/^[A-Z]:\\.*>$/i.test(last)) return null; // cmd has nothing to hook into
  return /[$#%❯➜>]$/.test(last) ? "unix" : null;
}

/** The line to type (bash or zsh, whichever answers, or PowerShell), which then wipes itself
 *  from the screen. `col` is where the prompt left the cursor and `cols` the width, to know how
 *  many rows it took. `gap`: leave a line empty between commands. */
export function typedLine(kind: PromptKind, col: number, cols: number, gap = false): string {
  const rowsOf = (length: number) => Math.ceil((col + length) / Math.max(1, cols));
  if (kind === "pwsh") {
    const wipe = (rows: number) => `; [Console]::Write("$([char]27)[${rows}A\`r$([char]27)[J")`;
    const body = ` ${gap ? "$env:HOPSH_GAP=1; " : ""}${SNIPPETS.pwsh}`;
    return `${body}${wipe(rowsOf(body.length + wipe(10).length))}\r`;
  }
  const body = ` ${gap ? "HOPSH_GAP=1; " : ""}if [ -n "$ZSH_VERSION" ]; then ${SNIPPETS.zsh}; elif [ -n "$BASH_VERSION" ]; then ${SNIPPETS.bash}; fi; printf '\\r\\e[%dA\\e[J' `;
  return `${body}${rowsOf(body.length + 2)}\r`;
}
