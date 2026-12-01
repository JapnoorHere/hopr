<script lang="ts">
/** A new version, said once and quietly. Settings keeps a dot after this is closed. */
import { X } from "phosphor-svelte";
import { shell } from "$features/shell/shell.state.svelte";
import { rise } from "$lib/motion";
import IconButton from "$lib/ui/IconButton.svelte";
import { updates } from "./updates.svelte";

const busy = $derived(updates.phase === "downloading" || updates.phase === "installing");
const version = $derived(updates.available?.version);

function news() {
  updates.dismissed = true;
  shell.openSettings("about");
}
</script>

<div class="update" role="status" aria-label="Update available" in:rise={{ y: 8 }}>
  <span class="text">
    {#if updates.phase === "downloading"}Downloading Hopr {version}…
    {:else if updates.phase === "installing"}Installing. Hopr restarts by itself.
    {:else}Hopr {version} is out{/if}
    {#if updates.message}<span class="wrong">{updates.message}</span>{/if}
  </span>
  {#if !busy}
    <button type="button" class="btn-ghost" onclick={news}>What’s new</button>
    <button type="button" class="btn-secondary" onclick={() => updates.install()}>{updates.message ? "Try again" : "Update and restart"}</button>
    <IconButton label="Later" size={26} onclick={() => (updates.dismissed = true)}><X size={13} /></IconButton>
  {/if}
</div>

<style>
  .update {
    position: fixed;
    right: 16px;
    bottom: 40px;
    z-index: 40;
    display: flex;
    gap: 6px;
    align-items: center;
    max-width: min(540px, calc(100vw - 88px));
    min-height: 40px;
    padding: 5px 6px 5px 14px;
    font-size: 13px;
    background: var(--surface-3);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    box-shadow: var(--shadow-pop);
  }
  .text {
    flex: 1;
    min-width: 0;
    margin-right: 6px;
  }
  .update :global(button) {
    flex-shrink: 0;
  }
  .wrong {
    display: block;
    font-size: 12px;
    color: var(--danger);
  }
</style>
