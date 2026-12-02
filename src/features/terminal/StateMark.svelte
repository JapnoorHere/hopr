<script lang="ts">
/** A connection's state in the corner of its picture: a shape each, never colour alone. */
import { Warning } from "$lib/icons";
import type { Tone } from "./state";

/** `inline`: beside words, not in a corner. */
let { tone, label, inline = false }: { tone: Tone; label: string; inline?: boolean } = $props();
</script>

<span class="mark" class:inline data-tone={tone} role={label ? "img" : undefined} aria-label={label || undefined} aria-hidden={label ? undefined : "true"}>
  {#if tone === "down" || tone === "warn"}<Warning size={16} />{/if}
</span>

<style>
  .mark {
    position: absolute;
    right: -4px;
    bottom: -4px;
    display: grid;
    place-items: center;
    width: 13px;
    height: 13px;
    border-radius: 50%;
    box-shadow: 0 0 0 2px var(--under, var(--bg));
    background: var(--under, var(--bg));
  }
  .mark[data-tone="live"] {
    width: 9px;
    height: 9px;
    right: -3px;
    bottom: -3px;
    background: var(--success);
  }
  /* Ended: an empty ring. */
  .mark[data-tone="idle"] {
    width: 10px;
    height: 10px;
    right: -3px;
    bottom: -3px;
    border: 2px solid var(--text-faint);
  }
  .mark[data-tone="busy"] {
    border: 2px solid var(--border-control);
    border-top-color: var(--accent);
    animation: mark-spin 800ms linear infinite;
  }
  .mark[data-tone="warn"] {
    color: var(--warning);
  }
  .mark[data-tone="down"] {
    color: var(--danger);
  }
  .mark.inline {
    position: static;
    flex-shrink: 0;
    background: none;
    box-shadow: none;
  }
  .mark.inline[data-tone="live"] {
    background: var(--success);
  }
  @keyframes mark-spin {
    to {
      rotate: 1turn;
    }
  }
  :global(:root:not([data-motion="full"])) .mark[data-tone="busy"] {
    animation-duration: 2.4s;
  }
</style>
