<script lang="ts">
/** What a tab drag will do, drawn over the window: the half of a pane it would take, and
 *  a chip with the tab's name following the pointer once it leaves the strip. */

import { fade } from "svelte/transition";
import { TerminalWindow } from "$lib/icons";
import { motion } from "$lib/platform";
import { tabDrag } from "./tabdrag.svelte";

const fresh = $derived(tabDrag.target.kind === "new-window");
const zone = $derived("zone" in tabDrag.target ? tabDrag.target.zone : null);
const sides = {
  left: "Split left",
  right: "Split right",
  top: "Split above",
  bottom: "Split below",
};
const away = $derived(tabDrag.tab !== null && tabDrag.target.kind !== "strip");
</script>

{#if tabDrag.tab}
  {#if zone}
    <div
      class="zone"
      class:fresh
      style:left="{zone.left}px"
      style:top="{zone.top}px"
      style:width="{zone.width}px"
      style:height="{zone.height}px"
      transition:fade={{ duration: motion(120) }}
    >{#if fresh}<span class="bar"></span>{/if}</div>
  {/if}
  {#if away}
    <div
      class="chip"
      style:transform="translate({tabDrag.x + 14}px, {tabDrag.y + 10}px)"
      transition:fade={{ duration: motion(100) }}
    >
      <TerminalWindow size={17} />
      <span class="truncate">{tabDrag.label}</span>
      {#if tabDrag.target.kind === "pane"}<span class="hint">{sides[tabDrag.target.side]}</span>
      {:else if fresh || tabDrag.target.kind === "outside"}<span class="hint">New window</span>{/if}
    </div>
  {/if}
{/if}

<style>
  .zone {
    position: fixed;
    z-index: 60;
    pointer-events: none;
    border: 2px solid var(--accent);
    border-radius: var(--radius);
    background: color-mix(in oklab, var(--accent) 14%, transparent);
    /* Slides between halves and panes instead of jumping. */
    transition:
      left var(--dur) var(--ease-out),
      top var(--dur) var(--ease-out),
      width var(--dur) var(--ease-out),
      height var(--dur) var(--ease-out);
  }
  /* The outline of the window a drop here opens. */
  .zone.fresh {
    background: var(--surface-3);
    border: 1px solid var(--border-strong);
    box-shadow: var(--shadow-pop);
  }
  .bar {
    display: block;
    width: 26%;
    height: calc(100% - 16px);
    margin: 8px;
    background: var(--tonal);
    border-radius: var(--radius-sm);
  }
  .chip {
    position: fixed;
    top: 0;
    left: 0;
    z-index: 61;
    display: flex;
    max-width: 300px;
    align-items: center;
    gap: 9px;
    padding: 7px 8px 7px 14px;
    font-weight: 400;
    color: var(--text);
    pointer-events: none;
    background: var(--surface-3);
    border-radius: var(--round);
    box-shadow: var(--shadow-pop);
  }
  .hint {
    padding: 2px 11px;
    font-size: 14px;
    color: var(--tonal-fg);
    background: var(--tonal);
    border-radius: var(--round);
  }
  .chip:not(:has(.hint)) {
    padding-right: 14px;
  }
  :global(:root:not([data-motion="full"])) .zone {
    transition: none;
  }
</style>
