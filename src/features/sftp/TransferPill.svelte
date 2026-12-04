<script lang="ts">
/** What is moving, in the corner of every page but Files, which has it in its own strip. */
import { shell } from "$features/shell/shell.state.svelte";
import { sessions } from "$features/terminal/session.svelte";
import { sink, springIn } from "$lib/motion";
import TransferStrip from "./TransferStrip.svelte";
import { transfers } from "./transfers.svelte";

/** A terminal is in front: stay clear of its command box. */
const terminal = $derived(!shell.page && !sessions.selectedTab?.isHome && !!sessions.active);
</script>

{#if shell.drawer !== "files" && transfers.shown}
  <aside class="float" class:terminal aria-label="Transfers" in:springIn={{ y: 12, scale: 0.97 }} out:sink={{ y: 8, scale: 0.98 }}>
    <TransferStrip floating />
  </aside>
{/if}

<style>
  .float {
    position: fixed;
    right: 24px;
    bottom: 24px;
    z-index: 35;
    width: min(400px, calc(100vw - 48px));
    overflow: hidden;
    background: var(--surface-3);
    border-radius: 24px;
    box-shadow: var(--shadow-pop);
    container: page / inline-size;
  }
  .terminal {
    bottom: 100px;
  }
</style>
