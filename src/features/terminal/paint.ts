/**
 * Quiet colour for output that has none: what people look for in a wall of text. Only the text
 * here; `outputcolors.ts` puts it on the screen.
 */
export type Kind = "link" | "address" | "path" | "error" | "warning" | "good";

export interface Span {
  from: number;
  to: number;
  kind: Kind;
}

const KINDS: readonly Kind[] = ["link", "address", "error", "warning", "good", "path"];
const RULES = new RegExp(
  [
    String.raw`(\bhttps?:\/\/[^\s"'<>)\]]+)`,
    // A whole IPv4 address, not a piece of a longer version number.
    String.raw`((?<![\w.])(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?::\d{1,5}|\/\d{1,2})?(?![\w.]*\d))`,
    String.raw`(\b(?:errors?|failed|failure|fatal|denied|refused|cannot|critical|panic|not found)\b:?)`,
    String.raw`(\b(?:warnings?|warn|deprecated)\b:?)`,
    String.raw`(\b(?:active(?!:)|successful|successfully|succeeded|success|passed|enabled|healthy)\b)`,
    String.raw`((?<=^|[\s"'(=:\[])(?:~|\.{1,2})?\/[\w.@+-]+(?:\/[\w.@+-]*)*)`,
  ].join("|"),
  "gi",
);
/** Longer lines are data, not something to read. */
const LONGEST = 2000;

/** "0 errors" and "no warnings" are good news: they stay plain. */
const NONE = /(?:^|[^\d.])(?:0|no|without)\s+$/i;

export function paint(line: string): Span[] {
  if (line.length > LONGEST) return [];
  const out: Span[] = [];
  for (const m of line.matchAll(RULES)) {
    const at = m.slice(1).findIndex((g) => g !== undefined);
    const kind = KINDS[at];
    if (!kind) continue;
    if ((kind === "error" || kind === "warning") && NONE.test(line.slice(0, m.index))) continue;
    // A full stop or comma after a link ends the sentence.
    const text = kind === "link" ? m[0].replace(/[.,;:!?]+$/, "") : m[0];
    out.push({ from: m.index, to: m.index + text.length, kind });
  }
  return out;
}
