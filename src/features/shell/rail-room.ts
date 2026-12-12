/** How the side menu shares its height. */

/** Open terminals that keep their place in the menu before a section does. */
const TERMINALS_KEPT = 2;

/**
 * How many sections to show. When not all fit, one place goes to "More", which holds the
 * rest; the first section and "More" always stay.
 */
export function sectionsThatFit(o: {
  /** Height left for sections and terminals. */
  room: number;
  /** Height of a section. */
  each: number;
  sections: number;
  terminals: number;
  /** Height of an open terminal. */
  terminal: number;
}): number {
  const left = o.room - Math.min(o.terminals, TERMINALS_KEPT) * o.terminal;
  const places = Math.floor(left / o.each);
  if (places >= o.sections) return o.sections;
  return Math.max(1, places - 1);
}
