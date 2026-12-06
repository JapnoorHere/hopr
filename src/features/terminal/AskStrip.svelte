<script lang="ts">
/** A question across the top of a terminal (paste several lines? let the server copy?). */

import type { Snippet } from "svelte";
import { takeFocus } from "$lib/focus";

interface Props {
  label: string;
  /** Not asked for by the person at the keys (a server did it): Enter must not say yes. */
  unasked?: boolean;
  yes: string;
  no: string;
  onanswer: (ok: boolean) => void;
  children: Snippet;
}

let { label, unasked = false, yes, no, onanswer, children }: Props = $props();

function onkeydown(e: KeyboardEvent) {
  if (e.key !== "Escape") return;
  e.preventDefault();
  onanswer(false);
}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="strip" role="alertdialog" tabindex="-1" aria-label={label} {onkeydown}>
  <div class="words">{@render children()}</div>
  <span class="answers"><button type="button" class="btn-ghost" onclick={() => onanswer(false)}>{no}</button>
  <button type="button" class="btn-primary" {@attach !unasked && takeFocus} onclick={() => onanswer(true)}>{yes}</button></span>
</div>

<style>
  .strip {
    position: absolute;
    top: 8px;
    right: 12px;
    left: 4px;
    z-index: 5;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 9px 9px 9px 20px;
    background: var(--surface-3);


    border-radius: 28px;
    box-shadow: var(--shadow-pop);
  }
  .words {
    flex: 1 1 200px;
    min-width: 0;
  }
  .answers {
    display: flex;
    gap: 8px;
    margin-left: auto;
  }
</style>
