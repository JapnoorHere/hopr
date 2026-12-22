/**
 * Command blocks on an xterm: a hairline above each prompt, a mark beside each finished
 * command, a chip with how it ended, and the command pinned while its output scrolls by.
 */
import type { IDecoration, IMarker, Terminal } from "@xterm/xterm";
import { readLines } from "./buffer";
import type { Rows } from "./fast-search";
import { prefs } from "./prefs.svelte";
import { needle, reanchor } from "./reanchor";
import type { TerminalSession } from "./terminal-session.svelte";

/** Prompts kept (older ones are dropped with their scrollback anyway). */
const MAX = 500;
/** Quiet time after a resize before looking where the rows went. */
const SETTLE_MS = 250;
/** How long after a resize new output still belongs to it. */
const REPAINT_MS = 1500;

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
  /** Where the output starts, and the line after its end. */
  out: IMarker | null;
  end: IMarker | null;
  /** The output ended with a line break, so the end's line belongs to the next prompt. */
  endsAtStart: boolean;
  done: Done | null;
  /** The line above it: every prompt but the first has one. */
  line: boolean;
  decorations: IDecoration[];
}

const took = (ms: number) =>
  ms >= 60_000 ? `${Math.round(ms / 60_000)}m` : `${(ms / 1000).toFixed(1)}s`;

export class CommandBlocks {
  readonly #t: Terminal;
  readonly #session: TerminalSession;
  #entries: Entry[] = [];

  /** `moved` hears how many rows the prompt being typed at went down (negative: up). */
  constructor(t: Terminal, session: TerminalSession, moved: (rows: number) => void) {
    this.#t = t;
    this.#session = session;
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
    let until = 0;
    const settle = () => {
      clearTimeout(timer);
      timer = setTimeout(() => this.#repair(moved), SETTLE_MS);
    };
    t.onResize(() => {
      until = Date.now() + REPAINT_MS;
      settle();
    });
    t.onWriteParsed(() => {
      if (Date.now() < until) settle();
    });
  }

  #row(line: number): string {
    return this.#t.buffer.active.getLine(line)?.translateToString(true) ?? "";
  }

  /** A new prompt starts at `marker`. */
  prompt(marker: IMarker): Entry {
    const e: Entry = {
      prompt: marker,
      text: "",
      out: null,
      end: null,
      endsAtStart: true,
      done: null,
      line: this.#entries.length > 0,
      decorations: [],
    };
    this.#entries.push(e);
    if (this.#entries.length > MAX) this.#entries.shift()?.prompt.dispose();
    this.#dress(e);
    return e;
  }

  /** Remember how the row of a prompt reads now. */
  read(e: Entry) {
    if (!e.prompt.isDisposed) e.text = needle(this.#row(e.prompt.line));
  }

  /** What was run at `e` ended. */
  finish(e: Entry, done: Done) {
    e.done = done;
    e.end = this.#t.registerMarker(0) ?? null;
    e.endsAtStart = this.#t.buffer.active.cursorX === 0;
    if (done.command) this.#session.lastOutput = () => this.#output(e);
    this.#dress(e);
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

  #menu(e: Entry, at: MouseEvent) {
    if (!e.done) return;
    this.#session.blockMenu = {
      command: e.done.command,
      output: this.#output(e),
      x: at.clientX,
      y: at.clientY,
    };
  }

  #add(e: Entry, x: number, width: number, layer: "top" | "bottom", failed = false) {
    const d = this.#t.registerDecoration({
      marker: e.prompt,
      x,
      width,
      layer,
      // Failed commands show beside the scrollbar, to find them again.
      overviewRulerOptions: failed
        ? { color: this.#t.options.theme?.red ?? "", position: "right" }
        : undefined,
    });
    if (d) e.decorations.push(d);
    return d;
  }

  /** Draw what belongs to `e` (again). */
  #dress(e: Entry) {
    for (const d of e.decorations.splice(0)) d.dispose();
    if (e.prompt.isDisposed) return;
    const t = this.#t;
    const { blocks } = prefs.current;
    if (e.line && blocks !== "off") {
      this.#add(e, 0, t.cols, "bottom")?.onRender((el) => {
        el.classList.add("hopr-sep");
        // As wide as the terminal is now, not as it was when the line was added.
        el.style.width = "100%";
      });
    }
    const done = e.done;
    if (!done) return;
    const { exit, command, durationMs } = done;
    const ended = exit === null ? "Finished" : `Exit code ${exit}`;
    this.#add(e, 0, 1, "top", exit !== null && exit !== 0)?.onRender((el) => {
      el.classList.add("hopr-exit");
      el.dataset.exit = String(exit ?? "");
      el.title = ended;
    });
    if (blocks !== "full" || !command) return;
    const time = durationMs >= 1000 ? ` ${took(durationMs)}` : "";
    const label = exit === null ? `done${time}` : exit === 0 ? `✓${time}` : `exit ${exit}${time}`;
    const width = label.length + 2;
    this.#add(e, Math.max(0, t.cols - width - 1), width, "top")?.onRender((el) => {
      // Stays at the right edge when the terminal is resized, and never over the command.
      el.style.left = "auto";
      el.style.right = "8px";
      const covers = this.#row(e.prompt.line).trimEnd().length > t.cols - width - 1;
      el.style.visibility = covers ? "hidden" : "";
      if (el.dataset.ready) return;
      el.dataset.ready = "1";
      el.classList.add("hopr-chip");
      el.dataset.exit = String(exit ?? "");
      el.textContent = label;
      el.title = `${command} · click for actions`;
      el.addEventListener("mousedown", (ev) => ev.stopPropagation());
      el.addEventListener("click", (ev) => this.#menu(e, ev));
    });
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
      for (const d of e.decorations.splice(0)) d.dispose();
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
      this.#dress(e);
    });
    this.#entries = this.#entries.filter((e) => !e.prompt.isDisposed);
  }
}
