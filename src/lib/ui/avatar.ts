/** What an avatar shows for a name. */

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
