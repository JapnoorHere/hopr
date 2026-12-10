/** The letters on a profile's avatar. All avatars have one colour, so the letters tell them apart. */
import type { Profile } from "$lib/ipc";

type Named = Pick<Profile, "id" | "name">;

/** What to show for a profile's name (the original data starts unnamed: "Personal"). */
export function profileName(p: Named | null | undefined): string {
  return p?.name || "Personal";
}

/** Characters as people see them: an emoji of several parts is one. */
const letters = (s: string): string[] =>
  [...new Intl.Segmenter().segment(s.trim())].map((x) => x.segment);
const first = (p: Named): string => (letters(profileName(p))[0] ?? "?").toUpperCase();

/**
 * One letter, or two when another profile starts with the same one: of its first two words, else
 * the first and the next one that differs (Work and Web: "Wo" and "We").
 */
export function initials(p: Named, all: readonly Named[]): string {
  const one = first(p);
  const same = all.filter((o) => o.id !== p.id && first(o) === one);
  if (!same.length) return one;
  const words = profileName(p).trim().split(/\s+/);
  const second = words[1] && letters(words[1])[0];
  if (second) return one + second.toUpperCase();
  const mine = letters(profileName(p).toLowerCase());
  const others = same.map((o) => letters(profileName(o).toLowerCase()));
  const at = mine.findIndex((c, i) => i > 0 && others.every((o) => o[i] !== c));
  return one + (mine[at > 0 ? at : 1] ?? "");
}
