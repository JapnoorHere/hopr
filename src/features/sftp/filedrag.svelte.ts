/**
 * Dragging files between panes and into folders. Built on pointer events: Tauri's file drop
 * takes over the system's own drag and drop inside the window on Windows.
 *
 * A place that takes files has `data-drop="remote:/var/www"` (side, then folder).
 */
import { elementUnder } from "$lib/under";

export type Side = "local" | "remote";

export interface DropTarget {
  side: Side;
  dir: string;
}

const START = 6;

/** The folder under the pointer, if any. */
export function dropAt(x: number, y: number): DropTarget | null {
  const raw = elementUnder(x, y)?.closest<HTMLElement>("[data-drop]")?.dataset.drop;
  const i = raw?.indexOf(":") ?? -1;
  if (!raw || i < 0) return null;
  return { side: raw.slice(0, i) as Side, dir: raw.slice(i + 1) };
}

const outside = (x: number, y: number) =>
  x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight;

class FileDrag {
  paths = $state.raw<string[]>([]);
  from = $state<Side>("remote");
  x = $state(0);
  y = $state(0);
  over = $state.raw<DropTarget | null>(null);

  get active() {
    return this.paths.length > 0;
  }

  /** Whether dropping on `t` would do something. */
  #takes(t: DropTarget | null): t is DropTarget {
    if (!t) return false;
    if (t.side !== this.from) return true;
    // Moving on this computer is Explorer's job.
    if (t.side === "local") return false;
    const here = (p: string) => p.slice(0, p.lastIndexOf("/")) || "/";
    return this.paths.every((p) => p !== t.dir && here(p) !== t.dir && !t.dir.startsWith(`${p}/`));
  }

  /**
   * Watch a press on a row; it becomes a drag once the pointer has moved. When it leaves the
   * window, `leave` takes it over (Windows' own drag, which Explorer understands).
   */
  watch(
    e: PointerEvent,
    from: Side,
    paths: () => string[],
    drop: (t: DropTarget) => void,
    leave?: (paths: string[]) => void,
  ) {
    if (e.button !== 0 || e.pointerType === "touch") return;
    const start = { x: e.clientX, y: e.clientY };
    const move = (m: PointerEvent) => {
      if (!this.active) {
        if (Math.hypot(m.clientX - start.x, m.clientY - start.y) < START) return;
        this.from = from;
        this.paths = paths();
        document.documentElement.style.cursor = "grabbing";
      }
      m.preventDefault();
      if (leave && outside(m.clientX, m.clientY)) {
        const taken = this.paths;
        stop(false);
        leave(taken);
        return;
      }
      this.x = m.clientX;
      this.y = m.clientY;
      const t = dropAt(m.clientX, m.clientY);
      const next = this.#takes(t) ? t : null;
      if (next?.side !== this.over?.side || next?.dir !== this.over?.dir) this.over = next;
    };
    const stop = (dropped: boolean) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key, true);
      document.documentElement.style.cursor = "";
      if (!this.active) return;
      // The click that follows a drag isn't a click on the row.
      const eat = (c: MouseEvent) => {
        c.stopPropagation();
        c.preventDefault();
      };
      window.addEventListener("click", eat, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", eat, true), 0);
      const { over } = this;
      if (dropped && over) drop(over);
      this.paths = [];
      this.over = null;
    };
    const up = () => stop(true);
    const cancel = () => stop(false);
    const key = (k: KeyboardEvent) => {
      if (k.key !== "Escape" || !this.active) return;
      k.preventDefault();
      k.stopImmediatePropagation();
      stop(false);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key, true);
  }
}

export const filedrag = new FileDrag();
