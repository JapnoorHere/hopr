<script lang="ts">
/** "vim is still running": asked before closing tabs, panes or a window with work in them. */
import { takeFocus } from "$lib/focus";
import { springIn } from "$lib/motion";
import Modal from "$lib/ui/Modal.svelte";
import { closing } from "./closing.svelte";
import { prefs } from "./prefs.svelte";

let never = $state(false);

const busy = $derived(closing.pending?.busy ?? []);
const one = $derived(busy.length === 1 ? busy[0] : null);

function answer(go: boolean) {
  if (go && never) prefs.update({ confirmClose: false });
  never = false;
  closing.pending?.answer(go);
}
</script>

{#if closing.pending}
  <Modal label="Something is still running" layer={70} onclose={() => answer(false)}>
    <div class="panel w-[400px]" in:springIn={{ y: 8, scale: 0.98 }}>
      <div>
        <h2 class="text-base font-semibold text-fg">
          {one ? `Close ${one.where}?` : `Close ${busy.length} sessions?`}
        </h2>
        <p class="mt-1 text-sm text-muted">
          {#if one}
            <b class="font-medium text-fg">{one.program}</b> is still running and will be stopped.
          {:else}
            These are still running and will be stopped:
          {/if}
        </p>
      </div>
      {#if !one}
        <ul class="flex max-h-40 flex-col gap-1 overflow-y-auto text-sm">
          {#each busy as b, i (i)}
            <li class="flex justify-between gap-3">
              <span class="truncate text-fg">{b.program}</span>
              <span class="truncate text-faint">{b.where}</span>
            </li>
          {/each}
        </ul>
      {/if}
      <label class="check">
        <input type="checkbox" bind:checked={never} /> Don't ask again
      </label>
      <div class="flex justify-end gap-2">
        <button type="button" class="btn-secondary" onclick={() => answer(false)}>Keep open</button>
        <button type="button" class="btn-primary" {@attach takeFocus} onclick={() => answer(true)}>
          {one ? "Close" : "Close all"}
        </button>
      </div>
    </div>
  </Modal>
{/if}
