<script lang="ts">
/** The transfers list over any page but Files, which has it in its own strip. */
import { shell } from "$features/shell/shell.state.svelte";
import { sink, springIn } from "$lib/motion";
import TransferList from "./TransferList.svelte";
import { transfers } from "./transfers.svelte";
</script>

{#if transfers.open && shell.drawer !== "files"}
  <div class="float" in:springIn={{ y: 12, scale: 0.97 }} out:sink={{ y: 8, scale: 0.98 }}>
    <TransferList />
  </div>
{/if}

<style>
  .float {
    position: fixed;
    right: 20px;
    bottom: 20px;
    z-index: 35;
    display: flex;
    flex-direction: column;
    width: min(420px, calc(100vw - 40px));
    max-height: min(460px, 60vh);
    overflow: hidden;
    background: var(--surface-3);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-pop);
  }
</style>
