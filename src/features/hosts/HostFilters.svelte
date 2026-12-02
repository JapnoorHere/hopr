<script lang="ts">
/** Filter chips, and one menu for the order and the layout, in one row over the list. */
import {
  Check,
  ListBullets,
  SlidersHorizontal,
  SquaresFour,
  Star,
  WarningOctagon,
} from "$lib/icons";
import Menu from "$lib/ui/Menu.svelte";
import { filterChips, type HostSort } from "./filter";
import { hostlist } from "./hostlist.svelte";
import { library } from "./library.svelte";

/** About how wide the fixed chips and the buttons on the right are, and one tag. */
const FIXED = 480;
const PER_TAG = 96;
const VIEWS = [
  { id: "list", label: "List", icon: ListBullets },
  { id: "grid", label: "Grid", icon: SquaresFour },
] as const;
const SORTS: Record<HostSort, string> = {
  name: "Name",
  recent: "Last used",
  latency: "Fastest to answer",
};

let sortMenu = $state(false);
let allTags = $state(false);
let width = $state(0);
const room = $derived(Math.max(0, Math.min(10, Math.floor((width - FIXED) / PER_TAG))));
const chips = $derived(filterChips(library.hosts, library.reach));
// A chip that is on stays, even when nothing has it any more, so it can be turned off.
const lost = $derived(
  [...hostlist.filters]
    .filter((f) => !chips.some((c) => c.id === f))
    .map((id) => ({ id, label: id.replace(/^tag:/, ""), count: 0 })),
);
const fixed = $derived(chips.filter((c) => !c.id.startsWith("tag:")));
const tags = $derived(chips.filter((c) => c.id.startsWith("tag:")));
const shown = $derived([
  ...fixed,
  ...tags.filter((c, i) => allTags || i < room || hostlist.filters.has(c.id)),
  ...lost,
]);
const hidden = $derived(fixed.length + tags.length + lost.length - shown.length);
</script>

<div class="bar" bind:clientWidth={width}>
  <div class="chips" role="group" aria-label="Filter servers">
    {#each shown as c (c.id)}
      <button
        type="button"
        class="chip"
        aria-pressed={hostlist.filters.has(c.id)}
        onclick={() => hostlist.toggleFilter(c.id)}
      >
        {#if hostlist.filters.has(c.id)}<Check size={16} weight="bold" />
        {:else if c.id === "fav"}<Star size={16} />
        {:else if c.id === "prod"}<WarningOctagon size={16} />
        {:else if c.id === "online"}<span class="on" aria-hidden="true"></span>{/if}
        {c.label}
        <span class="n">{c.count}</span>
      </button>
    {/each}
    {#if hidden > 0 || allTags}
      <button type="button" class="chip" onclick={() => (allTags = !allTags)}>
        {allTags ? "Fewer tags" : `${hidden} more`}
      </button>
    {/if}
    {#if hostlist.filters.size}
      <button type="button" class="chip clear" onclick={() => hostlist.filters.clear()}>Clear</button>
    {/if}
  </div>
  <Menu label="How the list looks" width="230px" open={sortMenu} onopenchange={(o) => (sortMenu = o)} floating>
    {#snippet trigger(props)}
      <button type="button" class="round" aria-label="Order and layout" title="Order and layout" {...props}><SlidersHorizontal size={19} /></button>
    {/snippet}
    <p class="menu-head">Order</p>
    {#each Object.entries(SORTS) as [id, label] (id)}
      <button type="button" role="menuitem" class="menu-item" onclick={() => hostlist.setSort(id as HostSort)}>
        <span class="tick">{#if hostlist.sort === id}<Check size={17} aria-label="In use" />{/if}</span>{label}
      </button>
    {/each}
    <p class="menu-head">Layout</p>
    {#each VIEWS as v (v.id)}
      <button type="button" role="menuitem" class="menu-item" onclick={() => hostlist.setView(v.id)}>
        <span class="tick">{#if hostlist.view === v.id}<Check size={17} aria-label="In use" />{:else}<v.icon size={17} />{/if}</span>{v.label}
      </button>
    {/each}
  </Menu>
</div>

<style>
  .bar {
    display: flex;
    align-items: flex-start;
    gap: 8px;
  }
  .chips {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    gap: 8px;
    min-width: 0;
    padding-top: 2px;
  }
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    height: 34px;
    padding: 0 13px;
    font-size: 14px;
    font-weight: 500;
    color: var(--text-muted);
    white-space: nowrap;
    border-radius: var(--round);
    box-shadow: inset 0 0 0 1px var(--border-strong);
    transition:
      background var(--dur-fast) var(--ease-out),
      color var(--dur-fast) var(--ease-out),
      box-shadow var(--dur-fast) var(--ease-out);
  }
  .chip:hover {
    color: var(--text);
    background: var(--surface-2);
  }
  .chip[aria-pressed="true"] {
    color: var(--tonal-fg);
    background: var(--tonal);
    box-shadow: none;
  }
  .n {
    font-weight: 400;
    font-variant-numeric: tabular-nums;
  }
  .on {
    width: 8px;
    height: 8px;
    background: var(--success);
    border-radius: 999px;
  }
  .clear {
    box-shadow: none;
  }
  .tick {
    display: grid;
    width: 18px;
    color: var(--text-muted);
  }
</style>
