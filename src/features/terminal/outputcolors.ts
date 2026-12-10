/**
 * Puts `paint` on the screen: colours words in output that the program left plain. Only what is
 * in view, a moment after output stops moving, and only as a coat over the text: copying,
 * searching and the program itself never see it.
 */
import type { IBufferLine, IDecoration, IDisposable, IMarker, Terminal } from "@xterm/xterm";
import { type Kind, paint } from "./paint";

const QUIET_MS = 70;
/** While output keeps coming, look this often at most. */
const LATEST_MS = 400;

interface Coat {
  marker: IMarker;
  text: string;
  spots: IDecoration[];
}

export class OutputColors {
  readonly #t: Terminal;
  readonly #subs: IDisposable[];
  readonly #colors: () => Record<Kind, string>;
  /** Rows that aren't output: prompts and what was typed there. */
  readonly #skip: (line: number) => boolean;
  #coats: Coat[] = [];
  #timer: ReturnType<typeof setTimeout> | undefined;
  #since = 0;

  constructor(t: Terminal, colors: () => Record<Kind, string>, skip: (line: number) => boolean) {
    this.#t = t;
    this.#colors = colors;
    this.#skip = skip;
    this.#subs = [
      t.onWriteParsed(this.update),
      t.onScroll(this.update),
      t.onResize(() => this.redo()),
      t.buffer.onBufferChange(() => this.redo()),
    ];
    this.update();
  }

  update = () => {
    const now = performance.now();
    if (this.#timer === undefined) this.#since = now;
    else if (now - this.#since > LATEST_MS) return;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => {
      this.#timer = undefined;
      this.#look();
    }, QUIET_MS);
  };

  /** Start over: the rows or the colours are others now. */
  redo() {
    for (const c of this.#coats.splice(0)) this.#strip(c);
    this.update();
  }

  #strip(c: Coat) {
    for (const d of c.spots) d.dispose();
    c.marker.dispose();
  }

  #look() {
    const t = this.#t;
    const buf = t.buffer.active;
    if (buf.type !== "normal") return;
    const top = buf.viewportY;
    const bottom = Math.min(top + t.rows, buf.length) - 1;
    const known = new Map<number, Coat>();
    for (const c of this.#coats) {
      const { line } = c.marker;
      // Out of view, or dropped with the scrollback.
      if (c.marker.isDisposed || line < top - t.rows || line > bottom + t.rows) this.#strip(c);
      else known.set(line, c);
    }
    let from = top;
    while (from > 0 && buf.getLine(from)?.isWrapped) from--;
    while (from <= bottom) {
      let to = from;
      while (buf.getLine(to + 1)?.isWrapped) to++;
      this.#coat(from, to, known);
      from = to + 1;
    }
    this.#coats = [...known.values()];
  }

  /** One line of output, which may wrap over several rows. */
  #coat(from: number, to: number, known: Map<number, Coat>) {
    const t = this.#t;
    const buf = t.buffer.active;
    const cursor = buf.baseY + buf.cursorY;
    const old = known.get(from);
    let text = "";
    // Too many rows to be read by anyone.
    if (to - from < 20 && !this.#skip(from))
      for (let i = from; i <= to; i++) text += buf.getLine(i)?.translateToString(i === to) ?? "";
    if (old && old.text === text) return;
    if (old) {
      this.#strip(old);
      known.delete(from);
    }
    const spans = text ? paint(text) : [];
    if (!spans.length) return;
    const marker = t.registerMarker(from - cursor);
    if (!marker) return;
    const cells: { row: number; x: number; width: number; plain: boolean }[] = [];
    for (let i = from; i <= to; i++) this.#cells(buf.getLine(i), i, cells);
    const colors = this.#colors();
    const coat: Coat = { marker, text, spots: [] };
    for (const s of spans) {
      const part = cells.slice(s.from, s.to);
      // The program chose colours here itself.
      if (part.length === 0 || part.some((c) => !c.plain)) continue;
      for (let i = from; i <= to; i++) {
        const row = part.filter((c) => c.row === i);
        const [first, end] = [row[0], row.at(-1)];
        const at = first && end && (i === from ? marker : t.registerMarker(i - cursor));
        if (!at) continue;
        const d = t.registerDecoration({
          marker: at,
          x: first.x,
          width: end.x + end.width - first.x,
          foregroundColor: colors[s.kind],
        });
        if (d) coat.spots.push(d);
        if (at !== marker) d?.onDispose(() => at.dispose());
      }
    }
    known.set(from, coat);
  }

  /** One entry per character of the row's text, so an index in the text finds its cell. */
  #cells(
    line: IBufferLine | undefined,
    row: number,
    out: { row: number; x: number; width: number; plain: boolean }[],
  ) {
    if (!line) return;
    for (let x = 0; x < Math.min(line.length, this.#t.cols); x++) {
      const c = line.getCell(x);
      const width = c?.getWidth() ?? 1;
      if (!c || width === 0) continue;
      const plain = c.isFgDefault() && c.isBgDefault() && !c.isInverse();
      for (let n = Math.max(1, c.getChars().length); n > 0; n--) out.push({ row, x, width, plain });
    }
  }

  dispose() {
    clearTimeout(this.#timer);
    for (const s of this.#subs) s.dispose();
    for (const c of this.#coats.splice(0)) this.#strip(c);
  }
}
