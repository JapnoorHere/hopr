/**
 * Command blocks on an xterm: which rows belong to which command, how it ended, the command
 * pinned while its output scrolls by, and the one under the pointer. `BlockLayer` draws them.
 */
import type { IDecoration, IMarker, Terminal } from "@xterm/xterm";
import { BlockLayer, failed, type Shape, STOPPED } from "./blocklayer";
import { readLines } from "./buffer";
import type { Rows } from "./fast-search";
import { prefs } from "./prefs.svelte";
import { needle, reanchor, shows } from "./reanchor";
import type { TerminalSession } from "./terminal-session.svelte";

/** Prompts kept (older ones are dropped with their scrollback anyway). */
const MAX = 500;
/** Quiet time after a resize before looking where the rows went. */
const SETTLE_MS = 250;
/** How long after a resize new output still belongs to it. */
const REPAINT_MS = 1500;
/** Pixels the pinned command takes at the top. */
const STICKY = 44;

/** A finished command. */
export interface Done {
  command: string;
  exit: number | null;
  durationMs: number;
}

/** One prompt, and the command run at it once there is one. */
export interface Entry {
  prompt: IMarker;
  /** What its row says, to find it again after a resize. */
  text: string;
  /** Output without a line end stands before it. */
  midRow: boolean;
  /** Where the output starts, and the line after its end. */
  out: IMarker | null;
  end: IMarker | null;
  /** The output ended with a line break, so the end's line belongs to the next prompt. */
  endsAtStart: boolean;
  done: Done | null;
  /** The line above it: every prompt but the first has one. */
  line: boolean;
  /** Beside the scrollbar, for one that failed. */
  mark: IDecoration | null;
}

const took = (ms: number) => {
  const s = ms / 1000;
  if (s < 1) return "";
  if (s < 60) return `${s.toFixed(1)} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min ${Math.floor(s % 60)} s`;
  return `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
};

/** How a command ended, for the right of its line: nothing when it was quick and fine. */
export function ending({ exit, durationMs }: Done): string {
  const how = exit === STOPPED ? "Stopped" : failed(exit) ? `Exit ${exit}` : "";
  return [how, took(durationMs)].filter(Boolean).join(" · ");
}

export class CommandBlocks {
  readonly #t: Terminal;
  readonly #session: TerminalSession;
  readonly #layer: BlockLayer;
  #entries: Entry[] = [];
  /** The one under the pointer. */
  #hot: Entry | null = null;

  /** Look again, a little later, where the rows of the commands are. */
  #settle = () => {};
  /** Output belongs to a resize until then. */
  #until = 0;

  /** `moved` hears how many rows the prompt being typed at went down (negative: up), and
   *  `settled` that every mark is where its text is. */
  constructor(
    t: Terminal,
    session: TerminalSession,
    moved: (rows: number) => void,
    settled: () => void,
  ) {
    this.#t = t;
    this.#session = session;
    this.#layer = new BlockLayer(
      t,
      (top, bottom) => this.#shapes(top, bottom),
      () => prefs.current.blocks,
    );
    this.#watchPointer();
    // Output scrolls the buffer once per line: work out the pinned command once per frame.
    let frame = 0;
    t.onScroll(() => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          this.#pin();
        });
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    this.#settle = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        timer = undefined;
        this.#repair(moved);
        settled();
      }, SETTLE_MS);
    };
    t.onResize(() => {
      this.#until = Date.now() + REPAINT_MS;
      this.#settle();
    });
    t.onWriteParsed(() => {
      if (Date.now() < this.#until || timer !== undefined) this.#settle();
    });
  }

  #row(line: number): string {
    return this.#t.buffer.active.getLine(line)?.translateToString(true) ?? "";
  }

  /** Whether the row of a command still shows it: programs clear and draw over rows without a
   *  word. Rows that scrolled off the screen don't change any more. */
  #intact(e: Entry): boolean {
    const { line } = e.prompt;
    if (e.prompt.isDisposed) return false;
    if (line < this.#t.buffer.active.baseY) return true;
    return shows(this.#row(line), e.text, this.#t.cols);
  }

  /** Let go of the commands that don't pass, with everything drawn for them. */
  #keep(fits: (e: Entry) => boolean) {
    const gone = this.#entries.filter((e) => !fits(e));
    if (!gone.length) return;
    this.#entries = this.#entries.filter(fits);
    for (const e of gone) {
      e.mark?.dispose();
      e.prompt.dispose();
      if (this.#hot === e) {
        this.#hot = null;
        this.#session.block = null;
      }
    }
    this.#pin();
  }

  /** A new prompt starts at `marker`. */
  prompt(marker: IMarker): Entry {
    // Prompts only go down: whatever is here or further down is from before the screen was
    // cleared. After a resize a console may draw its rows elsewhere first (see `#repair`).
    if (Date.now() >= this.#until)
      this.#keep((e) => !e.prompt.isDisposed && e.prompt.line < marker.line);
    const e: Entry = {
      prompt: marker,
      midRow: this.#t.buffer.active.cursorX > 0,
      text: "",
      out: null,
      end: null,
      endsAtStart: true,
      done: null,
      line: this.#entries.length > 0,
      mark: null,
    };
    this.#entries.push(e);
    if (this.#entries.length > MAX) this.#entries.shift()?.prompt.dispose();
    this.redraw();
    return e;
  }

  /** Whether a buffer line belongs to a prompt: it, and the command typed there. */
  isPrompt(line: number): boolean {
    const e = this.#last((x) => !x.prompt.isDisposed && x.prompt.line <= line);
    if (!e) return false;
    if (e.out && !e.out.isDisposed) return line < Math.max(e.out.line, e.prompt.line + 1);
    return e.done ? line === e.prompt.line : true;
  }

  redraw() {
    this.#layer.update();
  }

  /** Remember how the row of a prompt reads now, or that it reads `text` with more after it. */
  read(e: Entry, text?: string) {
    if (e.prompt.isDisposed) return;
    // Some prompts begin with an empty line (Git Bash): the command starts below it.
    const buf = this.#t.buffer.active;
    const cursor = buf.baseY + buf.cursorY;
    let line = e.prompt.line;
    if (e.midRow && line < cursor) line++;
    e.midRow = false;
    while (line < cursor && !this.#row(line)) line++;
    if (line !== e.prompt.line) {
      const marker = this.#t.registerMarker(line - cursor);
      if (marker) {
        e.prompt.dispose();
        e.prompt = marker;
      }
    }
    e.text = needle(text ?? this.#row(e.prompt.line));
  }

  /** What was run at `e` ended. */
  finish(e: Entry, done: Done) {
    // Nothing ran (Enter on an empty line, Ctrl+C): the result is an older command's.
    e.done = done.command ? done : { ...done, exit: null };
    e.end = this.#t.registerMarker(0) ?? null;
    e.endsAtStart = this.#t.buffer.active.cursorX === 0;
    if (done.command) this.#session.lastOutput = () => this.#output(e);
    this.#flag(e);
    this.redraw();
  }

  get prompts(): IMarker[] {
    return this.#entries.map((e) => e.prompt).filter((m) => !m.isDisposed);
  }

  #last(fits: (e: Entry) => boolean): Entry | undefined {
    for (let i = this.#entries.length - 1; i >= 0; i--) {
      const e = this.#entries[i];
      if (e && fits(e)) return e;
    }
    return undefined;
  }

  /** The rows of the finished command nearest above `bottom`. */
  rowsAbove(bottom: number): (() => Rows | null) | null {
    const e = this.#last(
      (x) => !!x.done?.command && !x.prompt.isDisposed && x.prompt.line <= bottom,
    );
    if (!e?.end || e.end.isDisposed) return null;
    return () =>
      e.prompt.isDisposed
        ? null
        : { from: e.prompt.line, to: e.end?.line ?? this.#t.buffer.active.length - 1 };
  }

  #output(e: Entry): string {
    return !e.out || e.out.isDisposed || !e.end || e.end.isDisposed
      ? ""
      : readLines(this.#t, e.out.line, e.end.line - (e.endsAtStart ? 1 : 0));
  }

  /** Failed commands show beside the scrollbar, to find them again. */
  #flag(e: Entry) {
    e.mark?.dispose();
    e.mark = null;
    if (!failed(e.done?.exit) || e.prompt.isDisposed) return;
    const color = this.#t.options.theme?.red ?? "";
    e.mark =
      this.#t.registerDecoration({
        marker: e.prompt,
        width: 1,
        overviewRulerOptions: { color, position: "right" },
      }) ?? null;
    e.mark?.onRender((el) => {
      el.style.display = "none";
    });
  }

  #red = "";
  /** The theme changed: the marks beside the scrollbar keep the colour they were made with. */
  recolor() {
    const red = this.#t.options.theme?.red ?? "";
    if (red === this.#red) return;
    this.#red = red;
    for (const e of this.#entries) if (e.mark) this.#flag(e);
  }

  /** The last row of a finished command (its prompt's row when it printed nothing). */
  #end(e: Entry): number {
    const end = e.end && !e.end.isDisposed ? e.end.line - (e.endsAtStart ? 1 : 0) : e.prompt.line;
    return Math.max(e.prompt.line, end);
  }

  /** The commands between two buffer lines, for the layer. */
  #shapes(top: number, bottom: number): Shape[] {
    const t = this.#t;
    const buf = t.buffer.active;
    const out: Shape[] = [];
    // Where the next one begins: a command never reaches into it.
    let next = Number.POSITIVE_INFINITY;
    for (let i = this.#entries.length - 1; i >= 0; i--) {
      const e = this.#entries[i];
      if (!e || e.prompt.isDisposed) continue;
      const from = e.prompt.line;
      if (!this.#intact(e)) {
        if (e.text) this.#settle();
        continue;
      }
      const limit = next - 1;
      next = Math.min(next, from);
      if (from > bottom) continue;
      if (e.done) {
        let to = Math.max(from, Math.min(this.#end(e), limit));
        // Blank rows at the end aren't part of it, unless more was cut off than fits here.
        while (to > from && to <= bottom && !this.#row(to)) to--;
        if (to >= top) {
          const label = e.done.command ? ending(e.done) : "";
          // Never over the command itself, or a prompt at the right.
          const covers = this.#row(from).trimEnd().length > t.cols - label.length - 2;
          out.push({
            from,
            to,
            exit: e.done.exit,
            label: covers ? "" : label,
            line: e.line,
            hot: e === this.#hot,
          });
        } else if (from < top) break;
      } else if (i === this.#entries.length - 1 && this.#session.running === null && e.text) {
        const to = buf.baseY + buf.cursorY;
        out.push({
          from,
          to: Math.max(from, to),
          exit: undefined,
          label: "",
          line: e.line,
          hot: false,
        });
      }
    }
    return out.reverse();
  }

  /** Which finished command the pointer is on. Never in the way of a selection. */
  #watchPointer() {
    const t = this.#t;
    const root = t.element;
    if (!root) return;
    let y: number | null = null;
    let pressed = false;
    let frame = 0;
    const find = () => {
      frame = 0;
      const screen = this.#layer.screen;
      const buf = t.buffer.active;
      // It may have left by way of the buttons, which this element doesn't hear about.
      const here = root.matches(":hover") || !!document.querySelector(".block-bar:hover");
      if (!here) y = null;
      const quiet =
        y !== null &&
        !pressed &&
        prefs.current.blocks === "full" &&
        buf.type === "normal" &&
        t.modes.mouseTrackingMode === "none" &&
        !t.hasSelection();
      let next: Entry | undefined;
      let top = 0;
      if (quiet && screen && y !== null) {
        const box = screen.getBoundingClientRect();
        const h = box.height / t.rows;
        const line = buf.viewportY + Math.floor((y - box.top) / h);
        next = this.#last((e) => e.prompt.line <= line && this.#intact(e));
        if (!next?.done?.command || this.#end(next) < line) next = undefined;
        // With its command pinned above, the buttons go below that.
        if (next)
          top = Math.max(this.#session.sticky ? STICKY : 0, (next.prompt.line - buf.viewportY) * h);
      }
      const was = this.#session.block;
      if (this.#hot !== (next ?? null)) {
        this.#hot = next ?? null;
        this.redraw();
      }
      if (!next?.done) {
        if (was) this.#session.block = null;
        return;
      }
      const e = next;
      const { line } = e.prompt;
      if (was?.top === top && was.line === line) return;
      this.#session.block = {
        command: next.done.command,
        line,
        output: () => this.#output(e),
        top,
      };
    };
    const look = () => {
      if (!frame) frame = requestAnimationFrame(find);
    };
    root.addEventListener("mousemove", (e) => {
      y = e.clientY;
      pressed = e.buttons !== 0;
      look();
    });
    root.addEventListener("mousedown", () => {
      pressed = true;
      look();
    });
    // Leaving for the buttons themselves keeps them.
    root.addEventListener("mouseleave", (e) => {
      if (e.relatedTarget instanceof Element && e.relatedTarget.closest(".block-bar")) return;
      y = null;
      look();
    });
    t.onScroll(look);
    t.onWriteParsed(() => {
      if (this.#session.block) look();
    });
    t.onSelectionChange(look);
  }

  /** Scrolled back into the output of a command: pin that command at the top of the pane. */
  #pin() {
    const buf = this.#t.buffer.active;
    const top = buf.viewportY;
    let next: TerminalSession["sticky"] = null;
    if (prefs.current.blocks === "full" && top < buf.baseY) {
      const e = this.#last((x) => !!x.done?.command && !x.prompt.isDisposed && x.prompt.line < top);
      if (e?.done && (e.end?.line ?? Number.POSITIVE_INFINITY) > top)
        next = { command: e.done.command, exit: e.done.exit, line: e.prompt.line };
    }
    if (next?.line !== this.#session.sticky?.line) this.#session.sticky = next;
  }

  /** After a resize: put every mark back on the row that shows its command. */
  #repair(moved: (rows: number) => void) {
    const t = this.#t;
    const buf = t.buffer.active;
    if (buf.type !== "normal") return;
    const cursor = buf.baseY + buf.cursorY;
    // Rows whose text was never seen can't be looked for.
    const live = this.#entries.filter((e) => !e.prompt.isDisposed && e.text);
    const lines = reanchor(
      live.map((e) => ({ line: e.prompt.line, text: e.text })),
      (i) => this.#row(i),
      buf.baseY,
      cursor,
      t.cols,
    );
    const at = (line: number) => t.registerMarker(line - cursor) ?? null;
    live.forEach((e, i) => {
      const was = e.prompt.line;
      const line = lines[i] ?? null;
      if (line === was) return;
      const marker = line === null ? null : at(line);
      const outBy = e.out && !e.out.isDisposed ? e.out.line - was : null;
      if (marker && line !== null && !e.done) moved(line - was);
      e.prompt.dispose();
      if (line === null || !marker) return;
      e.prompt = marker;
      e.out = outBy === null ? null : at(line + outBy);
      if (e.done) {
        const next = lines.slice(i + 1).find((l) => l !== null);
        e.end = at(next ?? cursor);
        e.endsAtStart = true;
      }
      this.#flag(e);
    });
    const last = this.#entries.at(-1);
    this.#keep((e) => !e.prompt.isDisposed && (e.text ? this.#intact(e) : e === last));
    this.redraw();
  }
}
