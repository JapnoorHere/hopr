<script lang="ts">
/** Scrolled back: how much is new below, and a way down. */
import type { IMarker, Terminal } from "@xterm/xterm";
import { ArrowDown } from "phosphor-svelte";
import { appear, sink } from "$lib/motion";

let { term, host }: { term: Terminal; host: HTMLElement } = $props();

let away = $state(false);
let fresh = $state(0);

$effect(() => {
  /** The last line when the view left it: it moves with its text as old lines drop out. */
  let left: IMarker | undefined;
  let frame = 0;
  const check = () => {
    frame = 0;
    const b = term.buffer.active;
    // A line or two up is still "at the bottom" to the eye.
    const up = b.type === "normal" && b.baseY - b.viewportY > 2;
    if (up && !left) left = term.registerMarker(0);
    if (!up && left) {
      left.dispose();
      left = undefined;
    }
    away = up;
    fresh = left && !left.isDisposed ? Math.max(0, b.baseY + b.cursorY - left.line) : 0;
  };
  const soon = () => {
    frame ||= requestAnimationFrame(check);
  };
  const subs = [term.onScroll(soon), term.onWriteParsed(soon), term.buffer.onBufferChange(soon)];
  host.addEventListener("wheel", soon, { passive: true });
  host.addEventListener("pointermove", soon, { passive: true });
  host.addEventListener("keyup", soon);
  return () => {
    for (const s of subs) s.dispose();
    host.removeEventListener("wheel", soon);
    host.removeEventListener("pointermove", soon);
    host.removeEventListener("keyup", soon);
    cancelAnimationFrame(frame);
    left?.dispose();
  };
});
</script>

{#if away}
  <button
    type="button"
    class="latest"
    aria-label="Go to the latest output"
    onclick={() => {
      term.scrollToBottom();
      term.focus();
    }}
    in:appear={{ y: 6, duration: 140 }}
    out:sink={{ y: 6, duration: 100 }}
  >
    <ArrowDown size={13} />
    {#if fresh > 0}<span class="tabular">{fresh.toLocaleString()} new line{fresh === 1 ? "" : "s"}</span>{:else}Latest{/if}
  </button>
{/if}

<style>
  .latest {
    position: absolute;
    right: 22px;
    bottom: 10px;
    z-index: 6;
    display: flex;
    align-items: center;
    gap: 6px;
    height: 28px;
    padding: 0 10px;
    font-size: 12px;
    font-weight: 500;
    color: var(--text);
    background: var(--surface-3);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
    box-shadow: var(--shadow-pop);
  }
  .latest:hover {
    background: var(--surface-4);
  }
</style>
