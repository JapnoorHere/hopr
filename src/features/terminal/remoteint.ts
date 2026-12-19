/**
 * Shell integration on servers. Nothing is installed there: with your permission, Hopr types
 * one line into the shell after connecting (kept out of its history) and wipes it from the
 * screen. The answer is remembered per saved host on this device.
 */
import { readJson, writeJson } from "$lib/storage";
import { SNIPPETS } from "./shellint";

const KEY = "hopr.integrate.hosts";

const parse = (raw: unknown): Record<string, boolean> =>
  raw && typeof raw === "object"
    ? Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === "boolean"))
    : {};

/** What was said about a host: yes, no, or not asked yet. */
export function wanted(hostId: string): boolean | null {
  return readJson(KEY, parse, {})[hostId] ?? null;
}

export function remember(hostId: string, on: boolean) {
  writeJson(KEY, { ...readJson(KEY, parse, {}), [hostId]: on });
}

/** The line to type: bash or zsh, whichever answers, then wipe what was typed. `col` is where
 *  the prompt left the cursor and `cols` the width, to know how many rows it took. */
export function typedLine(col: number, cols: number): string {
  const body = ` if [ -n "$ZSH_VERSION" ]; then ${SNIPPETS.zsh}; elif [ -n "$BASH_VERSION" ]; then ${SNIPPETS.bash}; fi; printf '\\r\\e[%dA\\e[J' `;
  // The row count is part of the line, so allow for its own digits.
  const rows = Math.ceil((col + body.length + 2) / Math.max(1, cols));
  return `${body}${rows}\r`;
}

/** Whether the last line on screen looks like a shell waiting for a command. */
export function atPrompt(screen: string): boolean {
  const last = screen.trimEnd().split("\n").at(-1) ?? "";
  return last.length < 160 && /[$#%❯➜>]\s*$/.test(last) && !/password|passphrase/i.test(last);
}
