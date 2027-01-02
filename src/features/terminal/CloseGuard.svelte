<script lang="ts">
/** "vim is still running": asked before anything that runs is stopped, by closing terminals, a
 *  profile or all of Hopsh. */
import { takeFocus } from "$lib/focus";
import { springIn } from "$lib/motion";
import Modal from "$lib/ui/Modal.svelte";
import { closing } from "./closing.svelte";
import { prefs } from "./prefs.svelte";

let never = $state(false);

const busy = $derived(closing.pending?.busy ?? []);
const about = $derived(closing.pending?.about ?? { kind: "terminals" as const });
const terminals = $derived(about.kind === "terminals");
const one = $derived(terminals && busy.length === 1 ? busy[0] : null);

const words = $derived.by(() => {
  const all = "These are still running and will stop:";
  switch (about.kind) {
    case "profile":
      return {
        title: `Close ${about.name}?`,
        text: "This stops, in all its windows. Everything saved in it stays.",
        go: "Close profile",
      };
    case "restore":
      return {
        title: `Open ${about.name} again?`,
        text: "The backup goes in while it is closed. Until then this stops:",
        go: "Open it again",
      };
    case "quit":
      return { title: "Quit Hopsh?", text: all, go: "Quit" };
    case "update":
      return { title: "Update and restart?", text: all, go: "Update" };
    default:
      return {
        title: `Close ${busy.length} sessions?`,
        text: "These are still running and will be stopped:",
        go: "Close all",
      };
  }
});

function answer(go: boolean) {
  if (go && never && terminals) prefs.update({ confirmClose: false });
  never = false;
  closing.pending?.answer(go);
}
</script>

{#if closing.pending}
  <Modal label="Something is still running" layer={95} onclose={() => answer(false)}>
    <div class="panel w-[min(440px,calc(100vw-32px))]" in:springIn={{ y: 8, scale: 0.98 }}>
      <div>
        <h2>
          {one ? `Close ${one.where}?` : words.title}
        </h2>
        <p class="mt-2 text-muted">
          {#if one}
            <b class="font-normal text-fg">{one.program}</b> is still running and will be stopped.
          {:else}
            {words.text}
          {/if}
        </p>
      </div>
      {#if !one}
        <ul class="flex max-h-40 flex-col gap-1 overflow-y-auto">
          {#each busy as b, i (i)}
            <li class="flex justify-between gap-3">
              <span class="truncate text-fg" class:shrink-0={!terminals}>{b.program}</span>
              <span class="truncate text-faint" title={b.where}>{b.where}</span>
            </li>
          {/each}
        </ul>
      {/if}
      {#if terminals}
        <label class="check">
          <input type="checkbox" bind:checked={never} /> Don't ask again
        </label>
      {/if}
      <div class="flex justify-end gap-2">
        <button type="button" class="btn-secondary" onclick={() => answer(false)}>Keep open</button>
        <button type="button" class="btn-primary" {@attach takeFocus} onclick={() => answer(true)}>
          {one ? "Close" : words.go}
        </button>
      </div>
    </div>
  </Modal>
{/if}
