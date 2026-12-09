/** What an avatar shows for a name, and in which hue. */

/** "Yelo Beta" is YB, "web-01" is W1, "production" is PR, an address its first number. */
export function initials(name: string): string {
  const words = name.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  const first = words[0];
  if (!first) return "?";
  if (/^\d+(\.\d+)+/.test(name.trim())) return first.slice(0, 2);
  const last = words.length > 1 ? (words.at(-1) ?? "") : "";
  if (!last) return [...first].slice(0, 2).join("").toUpperCase();
  const end = /^\d+$/.test(last) ? last.replace(/^0+(?=\d)/, "") : last;
  return ([...first][0] + ([...end][0] ?? "")).toUpperCase();
}

/** Far enough apart to tell neighbours by, and none of them red: that means trouble. */
const HUES = [85, 255, 300, 155, 205, 340, 55, 125];

export function hueOf(seed: string): number {
  let n = 0;
  for (const c of seed) n = (n * 31 + (c.codePointAt(0) ?? 0)) >>> 0;
  // `^` gives a signed number: without `>>> 0` half of all seeds would have no hue.
  return HUES[((n ^ (n >>> 7)) >>> 0) % HUES.length] as number;
}
