/**
 * Selecting with the keyboard (mark mode): arrows move a cell cursor over the output, Shift
 * extends the selection, Enter copies, Esc leaves. The program sees none of these keys.
 */
import type { Terminal } from "@xterm/xterm";

interface Cell {
  x: number;
  y: number;
}

export class MarkMode {
  on = $state(false);
  #t: Terminal;
  #copy: () => void;
  /** Where the selection starts, and the cell the keys move. */
  #from: Cell = { x: 0, y: 0 };
  #at: Cell = { x: 0, y: 0 };

  constructor(t: Terminal, copy: () => void) {
    this.#t = t;
    this.#copy = copy;
  }

  start() {
    const b = this.#t.buffer.active;
    const y = Math.min(b.baseY + b.cursorY, b.viewportY + this.#t.rows - 1);
    this.#at = { x: Math.min(b.cursorX, this.#t.cols - 1), y };
    this.#from = { ...this.#at };
    this.on = true;
    this.#show();
  }

  stop() {
    this.on = false;
    this.#t.clearSelection();
  }

  /** The start of the word before, or after, a cell. */
  #word(at: Cell, dir: -1 | 1): Cell {
    const { cols } = this.#t;
    const text = this.#t.buffer.active.getLine(at.y)?.translateToString(false) ?? "";
    const blank = (i: number) => !text[i]?.trim();
    let x = at.x + dir;
    if (dir > 0) {
      while (x < cols && !blank(x)) x++;
      while (x < cols && blank(x)) x++;
      return { x: Math.min(x, cols - 1), y: at.y };
    }
    while (x > 0 && blank(x)) x--;
    while (x > 0 && !blank(x - 1)) x--;
    return { x: Math.max(0, x), y: at.y };
  }

  /** Handle a key; every key is taken while mark mode is on. */
  key(e: KeyboardEvent): void {
    if (e.type !== "keydown" || ["Shift", "Control", "Alt", "Meta"].includes(e.key)) return;
    e.preventDefault();
    const { cols, rows } = this.#t;
    const b = this.#t.buffer.active;
    const mod = e.ctrlKey || e.metaKey;
    let { x, y } = this.#at;
    switch (e.key) {
      case "Escape":
        this.stop();
        return;
      case "Enter":
        this.#copy();
        this.stop();
        return;
      case "ArrowLeft":
        if (mod || e.altKey) ({ x, y } = this.#word(this.#at, -1));
        else if (x > 0) x--;
        else if (y > 0) [x, y] = [cols - 1, y - 1];
        break;
      case "ArrowRight":
        if (mod || e.altKey) ({ x, y } = this.#word(this.#at, 1));
        else if (x < cols - 1) x++;
        else if (y < b.length - 1) [x, y] = [0, y + 1];
        break;
      case "ArrowUp":
        y--;
        break;
      case "ArrowDown":
        y++;
        break;
      case "PageUp":
        y -= rows - 1;
        break;
      case "PageDown":
        y += rows - 1;
        break;
      case "Home":
        x = 0;
        if (mod) y = 0;
        break;
      case "End":
        x = Math.max(0, (b.getLine(y)?.translateToString(true).length ?? 1) - 1);
        if (mod) y = b.baseY + b.cursorY;
        break;
      default:
        if (mod && e.key.toLowerCase() === "c") {
          this.#copy();
          this.stop();
        } else if (mod && e.key.toLowerCase() === "a") {
          this.#from = { x: 0, y: 0 };
          this.#at = { x: cols - 1, y: b.baseY + b.cursorY };
          this.#show();
        }
        return;
    }
    this.#at = { x, y: Math.max(0, Math.min(y, b.length - 1)) };
    if (!e.shiftKey) this.#from = { ...this.#at };
    this.#show();
  }

  #show() {
    const t = this.#t;
    const order = (c: Cell) => c.y * t.cols + c.x;
    const [a, z] =
      order(this.#from) <= order(this.#at) ? [this.#from, this.#at] : [this.#at, this.#from];
    t.select(a.x, a.y, order(z) - order(a) + 1);
    const top = t.buffer.active.viewportY;
    if (this.#at.y < top) t.scrollToLine(this.#at.y);
    else if (this.#at.y >= top + t.rows) t.scrollToLine(this.#at.y - t.rows + 1);
  }
}
