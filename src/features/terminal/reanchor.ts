/**
 * Finding command rows again after a resize. A Windows console (local or behind SSH) paints
 * its screen anew, so text lands on other rows than the marks xterm moved along with it.
 */

/** A command's row and how it read when the command ran. */
export interface Anchor {
  line: number;
  text: string;
}

/** The part of a row that names its command: a prompt on the right moves with the width. */
export const needle = (row: string): string => row.trimEnd().split(/\s{4,}/)[0] ?? "";

/** Whether `row` still shows `text`, which may have wrapped at `cols`. */
export const shows = (row: string, text: string, cols: number): boolean =>
  text !== "" && row.trimEnd().startsWith(text.slice(0, cols).trimEnd());

/**
 * Where each anchor's text is now, in the order given (oldest first): the same line when it
 * is still there, another one when it moved, null when it is gone. Only rows `from`..`to`
 * were painted again; anchors above them are left alone.
 */
export function reanchor(
  anchors: Anchor[],
  rowAt: (line: number) => string | null,
  from: number,
  to: number,
  cols: number,
): (number | null)[] {
  const out: (number | null)[] = anchors.map((a) => a.line);
  let limit = to;
  for (let i = anchors.length - 1; i >= 0; i--) {
    const a = anchors[i];
    if (!a || a.line < from) continue;
    // Two runs of the same command read the same: take them from the bottom up, in order.
    let at = limit;
    while (at >= from && !shows(rowAt(at) ?? "", a.text, cols)) at--;
    out[i] = at >= from ? at : null;
    if (at >= from) limit = at - 1;
  }
  return out;
}
