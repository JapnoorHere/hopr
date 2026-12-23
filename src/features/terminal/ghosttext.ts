/**
 * Suggested text after the cursor, drawn over the terminal and never part of it: the shell
 * sees it only once it is taken. Drawn at most once per frame, and only at a prompt.
 */
import type { IDisposable, Terminal } from "@xterm/xterm";

/** What is being typed, and the free columns after the cursor. */
export interface Typing {
  text: string;
  room: number;
}

/** Characters that take two columns, or none: they would shift the rest. */
const ODD = /[\p{Cc}\p{M}\u1100-\uffff]|[\u{10000}-\u{10ffff}]/u;

export class GhostText {
  /** The suggestion on screen, in full. */
  rest = "";
  readonly #el = document.createElement("div");
  readonly #subs: IDisposable[];
  readonly #t: Terminal;
  readonly #typing: () => Typing | null;
  readonly #guess: (line: string) => string;
  readonly #hint: () => string;
  #frame = 0;
  #drawn = "";

  /** `hint`: the key that takes it, shown until people know it. */
  constructor(
    t: Terminal,
    typing: () => Typing | null,
    guess: (line: string) => string,
    hint: () => string,
  ) {
    this.#t = t;
    this.#typing = typing;
    this.#guess = guess;
    this.#hint = hint;
    this.#el.className = "ghost-text";
    this.#el.setAttribute("aria-hidden", "true");
    t.element?.appendChild(this.#el);
    this.#subs = [
      t.onWriteParsed(this.update),
      t.onCursorMove(this.update),
      t.onScroll(this.update),
      t.onResize(this.update),
    ];
  }

  update = () => {
    this.#frame ||= requestAnimationFrame(() => {
      this.#frame = 0;
      this.#place();
    });
  };

  hide() {
    this.rest = "";
    this.#draw("", "", "");
  }

  #place() {
    const t = this.#t;
    const buf = t.buffer.active;
    const at = buf.viewportY === buf.baseY && !t.hasSelection() ? this.#typing() : null;
    const rest = at && at.room > 1 ? this.#guess(at.text) : "";
    if (!at || !rest || ODD.test(rest)) return this.hide();
    this.rest = rest;
    const shown = rest.length > at.room ? `${rest.slice(0, at.room - 1)}…` : rest;
    const screen = t.element?.querySelector<HTMLElement>(".xterm-screen");
    if (!screen) return;
    const w = screen.clientWidth / t.cols;
    const h = screen.clientHeight / t.rows;
    const x = screen.offsetLeft + buf.cursorX * w;
    const y = screen.offsetTop + buf.cursorY * h;
    this.#el.style.setProperty("--cw", `${w}px`);
    this.#el.style.setProperty("--ch", `${h}px`);
    const hint = shown.length + 4 < at.room ? this.#hint() : "";
    this.#draw(shown, `translate(${x}px, ${y}px)`, hint);
  }

  #draw(text: string, transform: string, hint: string) {
    const key = `${text}\n${transform}\n${hint}\n${this.#t.options.fontSize}`;
    if (key === this.#drawn) return;
    this.#drawn = key;
    const { fontFamily, fontSize, theme } = this.#t.options;
    Object.assign(this.#el.style, {
      transform,
      fontFamily,
      fontSize: `${fontSize}px`,
      color: theme?.foreground ?? "",
    });
    // One box per column: the terminal's grid is not the font's own spacing.
    this.#el.replaceChildren(
      ...[...text].map((c) => {
        const s = document.createElement("span");
        s.textContent = c;
        return s;
      }),
    );
    if (!hint) return;
    const k = document.createElement("kbd");
    k.textContent = hint;
    this.#el.append(k);
  }

  dispose() {
    cancelAnimationFrame(this.#frame);
    for (const s of this.#subs) s.dispose();
    this.#el.remove();
  }
}
