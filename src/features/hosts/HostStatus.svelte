<script lang="ts">
/**
 * Whether a host answers, as a shape: filled = online, an empty ring = not reachable, a
 * spinning ring = checking, a short line = not checked (it is reached some other way).
 */
import type { Host } from "$lib/ipc";
import { reachTitle } from "./describe";
import { library } from "./library.svelte";

let { host }: { host: Host } = $props();
const ping = $derived(library.reach[host.id]);
const state = $derived(ping?.status ?? (library.checking ? "checking" : "unknown"));
const title = $derived(state === "checking" ? "Checking…" : reachTitle(host, ping));
</script>

<span class="status" data-reach={state} {title} aria-label={title} role="img">
  {#if state === "reachable" || state === "unreachable"}
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r={state === "reachable" ? 4 : 3.4} /></svg>
  {/if}
</span>

<style>
  .status {
    display: grid;
    flex-shrink: 0;
    place-items: center;
    width: 14px;
    height: 14px;
  }
  .status[data-reach="reachable"] circle {
    fill: var(--success);
  }
  .status[data-reach="unreachable"] circle {
    fill: none;
    stroke: var(--danger);
    stroke-width: 1.5;
  }
  .status[data-reach="checking"]::before {
    content: "";
    width: 10px;
    height: 10px;
    border: 1.5px solid var(--border-control);
    border-top-color: var(--accent);
    border-radius: 999px;
    animation: status-spin 800ms linear infinite;
  }
  .status[data-reach="unknown"]::before,
  .status[data-reach="skipped"]::before {
    content: "";
    width: 8px;
    height: 2px;
    background: var(--text-faint);
    border-radius: 2px;
  }
  @keyframes status-spin {
    to {
      rotate: 1turn;
    }
  }
  :global(:root:not([data-motion="full"])) .status[data-reach="checking"]::before {
    animation-duration: 2.4s;
  }
</style>
