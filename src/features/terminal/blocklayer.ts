/**
 * What Hopsh draws around commands: a faint red behind one that failed, how it ended at the
 * right, a mark beside the prompt that waits, or only a line between commands. A layer over the
 * text, placed at most once per frame and only for what is in view, so output stays fast.
 */
import type { Terminal } from "@xterm/xterm";
import type { TerminalPrefs } from "./prefs";

/** One command as the layer needs it, in buffer lines (`to` is included). */
export interface Shape {
  from: number;
  to: number;
  /** null: still being typed. */
  exit: number | null | undefined;
  label: string;
  /** Not the first one: a line can go above it. */
  line: boolean;
  /** Under the pointer. */
  hot: boolean;
}

/** Ctrl+C: stopped by the person, not failed. */
export const STOPPED = 130;
export const failed = (exit: number | null | undefined) => !!exit && exit !== STOPPED;

export class BlockLayer {
  readonly #t: Terminal;
  readonly #el = document.createElement("div");
  readonly #shapes: (top: number, bottom: number) => Shape[];
  readonly #mode: () => TerminalPrefs["blocks"];
  readonly #observer: ResizeObserver;
  #frame = 0;
  #drawn = "";

  constructor(
    t: Terminal,
    shapes: (top: number, bottom: number) => Shape[],
    mode: () => TerminalPrefs["blocks"],
  ) {
    this.#t = t;
    this.#shapes = shapes;
    this.#mode = mode;
    this.#el.className = "hopsh-blocks";
    this.#el.setAttribute("aria-hidden", "true");
    t.element?.appendChild(this.#el);
    this.#observer = new ResizeObserver(() => this.update());
    const screen = this.screen;
    if (screen) this.#observer.observe(screen);
    t.onScroll(this.update);
    t.onWriteParsed(this.update);
    t.onResize(this.update);
  }

  get screen(): HTMLElement | null {
    return this.#t.element?.querySelector<HTMLElement>(".xterm-screen") ?? null;
  }

  update = () => {
    this.#frame ||= requestAnimationFrame(() => {
      this.#frame = 0;
      this.#place();
    });
  };

  #place() {
    const t = this.#t;
    const screen = this.screen;
    if (!screen || screen.clientWidth === 0) return;
    const mode = this.#mode();
    const buf = t.buffer.active;
    const top = buf.viewportY;
    const on = mode !== "off" && buf.type === "normal";
    const shapes = on ? this.#shapes(top, top + t.rows - 1) : [];
    const h = screen.clientHeight / t.rows;
    const w = screen.clientWidth;
    const key = JSON.stringify([shapes, top, h, w, mode, screen.offsetLeft]);
    if (key === this.#drawn) return;
    this.#drawn = key;
    this.#el.style.cssText = `left:${screen.offsetLeft}px;top:${screen.offsetTop}px;width:${w}px;height:${screen.clientHeight}px;--ch:${h}px`;
    this.#el.replaceChildren(...shapes.map((s) => this.#block(s, top, h, mode)));
  }

  #block(s: Shape, top: number, h: number, mode: TerminalPrefs["blocks"]): HTMLElement {
    const el = document.createElement("div");
    const waits = s.exit === undefined;
    el.className = waits ? "hopsh-now" : "hopsh-block";
    el.style.top = `${(s.from - top) * h}px`;
    el.style.height = `${(s.to - s.from + 1) * h}px`;
    if (!waits) el.dataset.exit = String(s.exit ?? "");
    if (mode === "separators") el.classList.add("plain");
    if (mode === "separators" && s.line) el.classList.add("line");
    if (mode === "full" && failed(s.exit)) el.classList.add("bad");
    if (s.hot) el.classList.add("hot");
    if (mode === "full" && s.label) {
      const label = document.createElement("small");
      label.textContent = s.label;
      el.append(label);
    }
    return el;
  }

  dispose() {
    cancelAnimationFrame(this.#frame);
    this.#observer.disconnect();
    this.#el.remove();
  }
}
