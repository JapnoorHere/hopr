/** A line diff for two versions of a file, with the unchanged parts folded away. */

export interface DiffLine {
  kind: "same" | "mine" | "theirs" | "gap";
  text: string;
}

/** Unchanged lines shown around a change. */
const CONTEXT = 2;
/** Beyond this many cells the middle is shown as replaced, rather than freezing the window. */
const LIMIT = 4_000_000;

export function diffLines(theirs: string, mine: string): DiffLine[] {
  const a = theirs.split(/\r?\n/);
  const b = mine.split(/\r?\n/);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (
    end < a.length - start &&
    end < b.length - start &&
    a[a.length - 1 - end] === b[b.length - 1 - end]
  )
    end++;
  const x = a.slice(start, a.length - end);
  const y = b.slice(start, b.length - end);
  const same = (t: string): DiffLine => ({ kind: "same", text: t });
  return fold([
    ...a.slice(0, start).map(same),
    ...middle(x, y),
    ...a.slice(a.length - end).map(same),
  ]);
}

function middle(x: string[], y: string[]): DiffLine[] {
  const out: DiffLine[] = [];
  const theirs = (text = "") => out.push({ kind: "theirs", text });
  const mine = (text = "") => out.push({ kind: "mine", text });
  if (x.length * y.length > LIMIT) {
    for (const t of x) theirs(t);
    for (const t of y) mine(t);
    return out;
  }
  // Longest common subsequence, from the end.
  const w = y.length + 1;
  const len = new Uint32Array((x.length + 1) * w);
  for (let i = x.length - 1; i >= 0; i--)
    for (let j = y.length - 1; j >= 0; j--)
      len[i * w + j] =
        x[i] === y[j]
          ? (len[(i + 1) * w + j + 1] ?? 0) + 1
          : Math.max(len[(i + 1) * w + j] ?? 0, len[i * w + j + 1] ?? 0);
  let i = 0;
  let j = 0;
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) {
      out.push({ kind: "same", text: x[i] ?? "" });
      i++;
      j++;
    } else if (
      i < x.length &&
      (j >= y.length || (len[(i + 1) * w + j] ?? 0) >= (len[i * w + j + 1] ?? 0))
    )
      theirs(x[i++]);
    else mine(y[j++]);
  }
  return out;
}

function fold(lines: DiffLine[]): DiffLine[] {
  const near = new Set<number>();
  lines.forEach((l, i) => {
    if (l.kind === "same") return;
    for (let k = i - CONTEXT; k <= i + CONTEXT; k++) near.add(k);
  });
  const out: DiffLine[] = [];
  let hidden = 0;
  const gap = () => {
    if (hidden)
      out.push({ kind: "gap", text: `${hidden} line${hidden === 1 ? "" : "s"} the same` });
    hidden = 0;
  };
  lines.forEach((l, i) => {
    if (near.has(i)) {
      gap();
      out.push(l);
    } else hidden++;
  });
  gap();
  return out;
}
