/** Keys every file list understands. */
import type { Pane } from "./pane.svelte";
import type { FileRow } from "./rows";

/** True when the key was used. `page` is how many rows fit on screen. */
export function listKey(
  e: KeyboardEvent,
  pane: Pane,
  row: FileRow | undefined,
  page: number,
  open: (row: FileRow) => unknown,
): boolean {
  const keys = { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey };
  const letter = e.key.toLowerCase();
  if (e.altKey) {
    if (e.key === "ArrowLeft") void pane.back();
    else if (e.key === "ArrowRight") void pane.forward();
    else if (e.key === "ArrowUp") void pane.up();
    else return false;
  } else if (e.key === "ArrowDown") pane.move(1, keys);
  else if (e.key === "ArrowUp") pane.move(-1, keys);
  else if (e.key === "PageDown") pane.move(page, keys);
  else if (e.key === "PageUp") pane.move(-page, keys);
  else if (e.key === "Home") pane.move(-pane.shown.length, keys);
  else if (e.key === "End") pane.move(pane.shown.length, keys);
  else if (e.key === "Enter" && row) void open(row);
  else if (e.key === "Backspace") void pane.up();
  else if (e.key === "F5" || (keys.ctrl && letter === "r")) void pane.refresh();
  else if (keys.ctrl && !keys.shift && letter === "a") pane.selectAll();
  else if (e.key === " " && keys.ctrl && row) pane.click(row.path, { ctrl: true, shift: false });
  else if (e.key === "Escape" && pane.selected.length) pane.clearSelection();
  else if (e.key.length === 1 && e.key !== " " && !keys.ctrl) pane.jump(e.key);
  else return false;
  return true;
}
