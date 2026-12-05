<script lang="ts">
/** What is moving, in the corner of every page but Files, which has it in its own strip. */
import { shell } from "$features/shell/shell.state.svelte";
import { sessions } from "$features/terminal/session.svelte";
import { sink, springIn } from "$lib/motion";
import TransferStrip from "./TransferStrip.svelte";
import { transfers } from "./transfers.svelte";

/** A terminal is in front: stay clear of its command box. */
const terminal = $derived(!shell.page && !sessions.selectedTab?.isHome && !!sessions.active);
let height = $state(0);
const here = $derived(shell.drawer !== "files" && transfers.shown);
/** Messages in the same corner keep clear of both. */
$effect(() => {
  const root = document.documentElement.style;
  root.setProperty("--dock-room", terminal ? "76px" : "0px");
  root.setProperty("--card-room", here ? `${height + 12}px` : "0px");
});
</script>

{#if here}
  <aside class="float" bind:offsetHeight={height} aria-label="Transfers" in:springIn={{ y: 12, scale: 0.97 }} out:sink={{ y: 8, scale: 0.98 }}>
    <TransferStrip floating />
  </aside>
{/if}

<style>
  .float {
    position: fixed;
    right: 24px;
    bottom: calc(24px + var(--dock-room, 0px));
    z-index: 35;
    width: min(400px, calc(100vw - 48px));
    overflow: hidden;
    background: var(--surface-3);
    border-radius: 24px;
    box-shadow: var(--shadow-pop);
    container: page / inline-size;
  }
</style>
