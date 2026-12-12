/** The last values typed into a snippet's blanks, offered again next time. */
import { readText, scoped, writeText } from "$lib/storage";

const KEY = "hopsh.snippet.values";
const MOST = 100;
/** Blanks that sound like a credential are never kept. */
const PRIVATE = /pass|secret|token|key|pin\b|pwd|otp/i;

type Saved = Record<string, Record<string, string>>;

function read(): Saved {
  try {
    const v: unknown = JSON.parse(readText(scoped(KEY)) ?? "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Saved) : {};
  } catch {
    return {};
  }
}

export function recall(snippetId: string): Record<string, string> {
  const v = read()[snippetId];
  return v && typeof v === "object" ? v : {};
}

export function remember(snippetId: string, values: Record<string, string>) {
  const { [snippetId]: _, ...rest } = read();
  const kept = Object.entries(values).filter(([k, v]) => v && !PRIVATE.test(k));
  const all = [...Object.entries(rest), [snippetId, Object.fromEntries(kept)] as const];
  writeText(scoped(KEY), JSON.stringify(Object.fromEntries(all.slice(-MOST))));
}
