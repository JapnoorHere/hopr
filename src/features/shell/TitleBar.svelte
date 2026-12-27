<script lang="ts">
/** The bar on top of the page when the tabs are there, and in full screen. */
import { sessions } from "$features/terminal/session.svelte";
import TabStrip from "$features/terminal/TabStrip.svelte";
import { fullscreen } from "$lib/fullscreen.svelte";
import WindowControls from "./WindowControls.svelte";

let { tabs, acceptDrop = true }: { tabs: boolean; acceptDrop?: boolean } = $props();
const drag = $derived(fullscreen.on ? undefined : "");
</script>

<header data-tauri-drag-region={drag}>
  {#if tabs}<TabStrip {acceptDrop} />{/if}
  <!-- The empty room beside the tabs moves the window. -->
  <div class="min-w-16 flex-1" data-tauri-drag-region={drag}></div>
  {#if fullscreen.on && sessions.active}
    <span class="my-auto max-w-[22vw] shrink-0 truncate px-3 text-muted" title={sessions.active.label}>{sessions.active.label}</span>
  {/if}
  <WindowControls />
</header>

<style>
  header {
    display: flex;
    flex-shrink: 0;
    align-items: stretch;
    height: 52px;
    padding: 4px 10px 0 calc(4px + var(--wl, 0px));
    background: var(--surface-1);
  }
  /* In line with the window's own buttons. */
  :global([data-system="mac"]) header {
    height: 60px;
    padding-top: 16px;
  }
</style>
