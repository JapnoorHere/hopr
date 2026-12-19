<script lang="ts">
/** Copy, find or keep what was just selected (a setting, off to begin with). */
import type { Terminal } from "@xterm/xterm";
import { CodeSimple, CopySimple, MagnifyingGlass } from "phosphor-svelte";
import { rise } from "$lib/motion";

interface Props {
  term: Terminal;
  host: HTMLElement;
  oncopy: () => void;
  onfind: () => void;
  onsave: (text: string) => void;
}

let { term, host, oncopy, onfind, onsave }: Props = $props();

/** Room the bar needs, to keep it inside the pane. */
const WIDTH = 270;
const ROOM_ABOVE = 56;

let at = $state<{ x: number; y: number; below: boolean } | null>(null);

$effect(() => {
  const place = (e: MouseEvent) => {
    // xterm settles the selection in its own mouseup handler first.
    setTimeout(() => {
      if (e.button !== 0 || !term.getSelection().trim()) {
        at = null;
        return;
      }
      const box = host.getBoundingClientRect();
      const y = e.clientY - box.top;
      const below = y < ROOM_ABOVE;
      at = {
        x: Math.max(8, Math.min(e.clientX - box.left - 60, box.width - WIDTH)),
        y: below ? y + 18 : y - 48,
        below,
      };
    });
  };
  const hide = () => {
    at = null;
  };
  const changed = term.onSelectionChange(() => {
    if (!term.hasSelection()) hide();
  });
  const scrolled = term.onScroll(hide);
  // Capture: xterm stops the event in programs that use the mouse.
  host.addEventListener("mouseup", place, true);
  return () => {
    host.removeEventListener("mouseup", place, true);
    changed.dispose();
    scrolled.dispose();
  };
});

function act(run: () => void) {
  run();
  at = null;
}
</script>

{#if at}
  <div
    class="bar"
    role="toolbar"
    aria-label="Selected text"
    style:left="{at.x}px"
    style:top="{at.y}px"
    in:rise={{ y: at.below ? -4 : 4, duration: 100 }}
  >
    <button type="button" onclick={() => act(oncopy)}><CopySimple size={14} /> Copy</button>
    <button type="button" onclick={() => act(onfind)}><MagnifyingGlass size={14} /> Find</button>
    <button type="button" onclick={() => act(() => onsave(term.getSelection().trim()))}><CodeSimple size={14} /> Save as snippet</button>
  </div>
{/if}

<style>
  .bar {
    position: absolute;
    z-index: 7;
    display: flex;
    gap: 2px;
    padding: 3px;
    background: var(--surface-3);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
    box-shadow: var(--shadow-pop);
  }
  button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 26px;
    padding: 0 8px;
    font-size: 12px;
    white-space: nowrap;
    color: var(--text);
    border-radius: var(--radius-sm);
  }
  button:hover {
    background: var(--surface-4);
  }
</style>
