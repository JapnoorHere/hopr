<script lang="ts">
/** The headings over a file list: click to sort, drag the line before one to resize it. */
import { CaretDown, CaretUp } from "phosphor-svelte";
import { type Column, columns, MAX_COLUMN, MIN_COLUMN } from "./columns.svelte";
import type { SortKey } from "./format";
import type { Pane } from "./pane.svelte";

let { pane }: { pane: Pane } = $props();

const remote = $derived(pane.side === "remote");
const sizes = $derived(columns[pane.side]);

const sorted = (key: SortKey) =>
  pane.sortKey === key ? (pane.sortAsc ? "ascending" : "descending") : "none";

const widthOf = (grip: HTMLElement) => grip.parentElement?.getBoundingClientRect().width ?? 0;

function drag(e: PointerEvent, column: Column) {
  if (e.button !== 0) return;
  e.preventDefault();
  const grip = e.currentTarget as HTMLElement;
  const from = { x: e.clientX, width: widthOf(grip) };
  const mine = sizes;
  grip.setPointerCapture(e.pointerId);
  const move = (m: PointerEvent) => mine.set(column, from.width + from.x - m.clientX);
  grip.addEventListener("pointermove", move);
  grip.addEventListener(
    "lostpointercapture",
    () => {
      grip.removeEventListener("pointermove", move);
      mine.save();
    },
    { once: true },
  );
}

function nudge(e: KeyboardEvent, column: Column) {
  const by = e.key === "ArrowLeft" ? 8 : e.key === "ArrowRight" ? -8 : 0;
  if (e.key === "Home") sizes.reset(column);
  else if (by) {
    sizes.set(column, widthOf(e.currentTarget as HTMLElement) + by);
    sizes.save();
  } else return;
  e.preventDefault();
  e.stopPropagation();
}
</script>

{#snippet heading(key: SortKey, text: string)}
  <button type="button" class="col" aria-label="Sort by {text}{sorted(key) === 'none' ? '' : `, ${sorted(key)}`}" onclick={() => pane.sortBy(key)}>
    {text}{#if pane.sortKey === key}{#if pane.sortAsc}<CaretUp size={10} weight="bold" />{:else}<CaretDown size={10} weight="bold" />{/if}{/if}
  </button>
{/snippet}

{#snippet column(key: Column, text: string)}
  <span class="cell {key}">
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
    <span
      class="grip"
      role="separator"
      aria-orientation="vertical"
      aria-label="Width of {text}"
      aria-valuemin={MIN_COLUMN}
      aria-valuemax={MAX_COLUMN}
      aria-valuenow={sizes.widths[key]}
      tabindex="0"
      title="Drag to resize · double-click to reset"
      onpointerdown={(e) => drag(e, key)}
      ondblclick={() => sizes.reset(key)}
      onkeydown={(e) => nudge(e, key)}
    ></span>
    {@render heading(key, text)}
  </span>
{/snippet}

<div class="file-grid head">
  <span class="cell">{@render heading("name", "Name")}</span>
  {@render column("size", "Size")}
  {@render column("modified", "Modified")}
  {#if remote}{@render column("access", "Access")}{/if}
</div>

<style>
  .head {
    flex-shrink: 0;
    height: 30px;
    border-bottom: 1px solid var(--border);
  }
  .cell {
    position: relative;
    display: flex;
    min-width: 0;
  }
  .col {
    display: flex;
    gap: 4px;
    align-items: center;
    height: 22px;
    min-width: 0;
    overflow: hidden;
    font-size: 12px;
    color: var(--text-muted);
    border-radius: var(--radius-sm);
  }
  .col:hover {
    color: var(--text);
  }
  .cell.size {
    justify-content: flex-end;
  }
  /* A wide target around a thin line that shows when it is wanted. */
  .grip {
    position: absolute;
    top: -4px;
    bottom: -4px;
    left: -12px;
    width: 12px;
    cursor: col-resize;
    outline: none;
    touch-action: none;
  }
  .grip::after {
    position: absolute;
    top: 6px;
    bottom: 6px;
    left: 5px;
    width: 2px;
    content: "";
    background: var(--border-strong);
    border-radius: 1px;
    opacity: 0;
    transition: opacity var(--dur-fast) var(--ease-out);
  }
  .head:hover .grip::after {
    opacity: 0.6;
  }
  .grip:hover::after,
  .grip:active::after,
  .grip:focus-visible::after {
    background: var(--accent);
    opacity: 1;
  }
  @container files (max-width: 600px) {
    .cell.access {
      display: none;
    }
  }
  @container files (max-width: 380px) {
    .cell.modified {
      display: none;
    }
  }
</style>
