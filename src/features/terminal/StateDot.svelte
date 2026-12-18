<script lang="ts">
/** A session's state as a small shape, so it never depends on colour alone. */
import { Warning } from "phosphor-svelte";
import type { Tone } from "./state";

let { tone, label }: { tone: Tone; label: string } = $props();
</script>

<span class="state" data-tone={tone} role="img" aria-label={label}>
  {#if tone === "down" || tone === "warn"}<Warning size={13} weight="fill" />{/if}
</span>

<style>
  .state {
    display: grid;
    flex-shrink: 0;
    place-items: center;
    width: 14px;
    height: 14px;
  }
  .state::before {
    width: 7px;
    height: 7px;
    border-radius: 999px;
  }
  .state[data-tone="live"]::before {
    content: "";
    background: var(--success);
  }
  /* Ended: an empty ring. */
  .state[data-tone="idle"]::before {
    content: "";
    border: 1.5px solid var(--text-faint);
  }
  .state[data-tone="busy"]::before {
    content: "";
    width: 11px;
    height: 11px;
    border: 1.5px solid var(--border-control);
    border-top-color: var(--accent);
    animation: state-spin 800ms linear infinite;
  }
  .state[data-tone="warn"] {
    color: var(--warning);
  }
  .state[data-tone="down"] {
    color: var(--danger);
  }
  @keyframes state-spin {
    to {
      rotate: 1turn;
    }
  }
  :global(:root:not([data-motion="full"])) .state[data-tone="busy"]::before {
    animation-duration: 2.4s;
  }
</style>
