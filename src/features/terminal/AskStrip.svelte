<script lang="ts">
/** A question across the top of a terminal (paste several lines? let the server copy?). */
import type { Snippet } from "svelte";

interface Props {
  label: string;
  yes: string;
  no: string;
  onanswer: (ok: boolean) => void;
  children: Snippet;
}

let { label, yes, no, onanswer, children }: Props = $props();

function onkeydown(e: KeyboardEvent) {
  if (e.key !== "Escape") return;
  e.preventDefault();
  onanswer(false);
}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="strip" role="alertdialog" tabindex="-1" aria-label={label} {onkeydown}>
  <div class="min-w-0 flex-1 text-sm text-fg">{@render children()}</div>
  <button type="button" class="btn-ghost" onclick={() => onanswer(false)}>{no}</button>
  <!-- svelte-ignore a11y_autofocus -->
  <button type="button" class="btn-primary" autofocus onclick={() => onanswer(true)}>{yes}</button>
</div>

<style>
  .strip {
    position: absolute;
    top: 4px;
    right: 12px;
    left: 0;
    z-index: 5;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 8px 8px 14px;
    background: var(--surface-3);
    border: 1px solid var(--border-strong);
    border-left: 2px solid var(--warning);
    border-radius: var(--radius);
    box-shadow: var(--shadow-pop);
  }
</style>
