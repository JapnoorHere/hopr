/**
 * Drag hosts onto a group. Built on pointer events: Tauri's file drop takes over the
 * system's own drag and drop inside the window on Windows.
 */
import { elementUnder } from "$lib/under";
import { library } from "./library.svelte";

const START = 6;

class HostDrag {
  ids = $state<string[]>([]);
  x = $state(0);
  y = $state(0);
  /** Group section under the pointer ("" = no group). */
  over = $state<string | null>(null);

  get active() {
    return this.ids.length > 0;
  }

  /** Start watching a press on a row; it becomes a drag once the pointer has moved. */
  watch(e: PointerEvent, ids: () => string[]) {
    if (e.button !== 0 || e.pointerType === "touch") return;
    const from = { x: e.clientX, y: e.clientY };
    const move = (m: PointerEvent) => {
      if (!this.active) {
        if (Math.hypot(m.clientX - from.x, m.clientY - from.y) < START) return;
        this.ids = ids();
        document.documentElement.style.cursor = "grabbing";
      }
      m.preventDefault();
      this.x = m.clientX;
      this.y = m.clientY;
      const zone = elementUnder(m.clientX, m.clientY)?.closest<HTMLElement>("[data-group-drop]");
      this.over = zone?.dataset.groupDrop ?? null;
    };
    const stop = (drop: boolean) => {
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
      const { ids: moved, over } = this;
      this.ids = [];
      this.over = null;
      if (drop && over !== null) void library.moveTo(moved, over || null);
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

export const hostdrag = new HostDrag();
