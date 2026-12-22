/** Reading many answers at once: the last line of each, and which hosts said the same (pure, tested). */
import type { GroupRunEvent } from "$lib/ipc";

export const isDone = (r: GroupRunEvent) =>
  r.state === "ok" || r.state === "failed" || r.state === "skipped";

/** Everything the host said: why it couldn't run, its output, then its errors. */
export function answer(r: GroupRunEvent): string {
  return [r.error ?? "", r.stdout, r.stderr]
    .map((s) => s.replaceAll("\r\n", "\n").trimEnd())
    .filter(Boolean)
    .join("\n");
}

/** The line that says how it went: for a command, that is its last one. */
export function lastLine(r: GroupRunEvent): string {
  return (r.error ?? answer(r)).trim().split("\n").at(-1)?.trim() ?? "";
}

export interface Answer {
  text: string;
  state: GroupRunEvent["state"];
  exit: number | null;
  rows: GroupRunEvent[];
}

/** Finished hosts put together by answer, the most common first. */
export function sameAnswers(rows: GroupRunEvent[]): Answer[] {
  const by = new Map<string, Answer>();
  for (const r of rows) {
    if (r.state !== "ok" && r.state !== "failed") continue;
    const text = answer(r);
    const key = JSON.stringify([r.state, r.exitStatus, text]);
    const known = by.get(key);
    if (known) known.rows.push(r);
    else by.set(key, { text, state: r.state, exit: r.exitStatus, rows: [r] });
  }
  return [...by.values()].sort((a, b) => b.rows.length - a.rows.length);
}

/** "8 of 10 gave the same answer", or that they all did, or that none did. */
export function verdict(answers: Answer[]): string {
  const total = answers.reduce((n, a) => n + a.rows.length, 0);
  const most = answers[0]?.rows.length ?? 0;
  if (total < 2) return "";
  if (answers.length === 1) return `All ${total} gave the same answer`;
  if (most === 1) return `${total} different answers`;
  return `${most} of ${total} gave the same answer`;
}

/** Lines of `text`, marked when the most common answer doesn't have them. */
export function compared(text: string, common: string): { line: string; differs: boolean }[] {
  const known = new Set(common.split("\n"));
  const lines = text.split("\n").map((line) => ({ line, differs: !known.has(line) }));
  // Nothing in common: marking all of it would say nothing.
  return lines.some((l) => !l.differs && l.line.trim())
    ? lines
    : lines.map((l) => ({ ...l, differs: false }));
}

export function seconds(ms: number | null): string {
  if (ms === null) return "";
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  return `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`;
}
