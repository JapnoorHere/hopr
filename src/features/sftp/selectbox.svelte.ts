/** Dragging over a list's empty space draws a box; the rows it touches are selected. */
import type { Pane } from "./pane.svelte";

export class SelectBox {
  box = $state.raw<{ x: number; y: number; w: number; h: number } | null>(null);

  start(e: PointerEvent, el: HTMLElement, pane: Pane, row: number) {
    if (e.button !== 0) return;
    const keep = e.ctrlKey || e.metaKey ? pane.selected : [];
    const inside = (m: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return { x: m.clientX - r.left, y: m.clientY - r.top + el.scrollTop };
    };
    const from = inside(e);
    const move = (m: PointerEvent) => {
      const at = inside(m);
      if (!this.box && Math.hypot(at.x - from.x, at.y - from.y) < 5) return;
      // Near an edge the list scrolls along.
      const r = el.getBoundingClientRect();
      if (m.clientY > r.bottom - 16) el.scrollTop += 12;
      else if (m.clientY < r.top + 16) el.scrollTop -= 12;
      const y = Math.min(from.y, at.y);
      const h = Math.abs(at.y - from.y);
      this.box = { x: Math.min(from.x, at.x), y, w: Math.abs(at.x - from.x), h };
      const hit = pane.shown.slice(Math.max(0, Math.floor(y / row)), Math.ceil((y + h) / row));
      pane.selected = [...new Set([...keep, ...hit.map((x) => x.path)])];
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      if (!this.box && !keep.length) pane.clearSelection();
      this.box = null;
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  }
}
