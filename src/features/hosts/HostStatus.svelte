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

<span class="status" data-reach={state} {title} aria-label={title} role="img"></span>

<style>
  .status {
    display: grid;
    flex-shrink: 0;
    place-items: center;
    width: 14px;
    height: 14px;
  }
  .status::before {
    content: "";
    width: 8px;
    height: 8px;
    border-radius: 999px;
  }
  .status[data-reach="reachable"]::before {
    background: var(--success);
  }
  .status[data-reach="unreachable"]::before {
    border: 1.5px solid var(--danger);
  }
  .status[data-reach="checking"]::before {
    width: 10px;
    height: 10px;
    border: 1.5px solid var(--border-control);
    border-top-color: var(--accent);
    animation: status-spin 800ms linear infinite;
  }
  .status[data-reach="unknown"]::before,
  .status[data-reach="skipped"]::before {
    height: 2px;
    background: var(--text-faint);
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
