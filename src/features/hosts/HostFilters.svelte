<script lang="ts">
/** Filter chips and how the list is laid out, in one row under the search box. */
import {
  ArrowsDownUp,
  Check,
  ListBullets,
  SquaresFour,
  Star,
  WarningOctagon,
} from "phosphor-svelte";
import Menu from "$lib/ui/Menu.svelte";
import Segmented from "$lib/ui/Segmented.svelte";
import { filterChips, type HostSort } from "./filter";
import { hostlist } from "./hostlist.svelte";
import { library } from "./library.svelte";

/** About how wide the fixed chips and the buttons on the right are, and one tag. */
const FIXED = 520;
const PER_TAG = 82;
const VIEWS = [
  { id: "list", label: "List", icon: ListBullets },
  { id: "grid", label: "Grid", icon: SquaresFour },
] as const;
const SORTS: Record<HostSort, string> = {
  name: "Name",
  recent: "Last used",
  latency: "Latency",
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
  <div class="chips" role="group" aria-label="Filter hosts">
    {#each shown as c (c.id)}
      <button
        type="button"
        class="chip"
        aria-pressed={hostlist.filters.has(c.id)}
        onclick={() => hostlist.toggleFilter(c.id)}
      >
        {#if hostlist.filters.has(c.id)}<Check size={12} weight="bold" />
        {:else if c.id === "fav"}<Star size={12} />
        {:else if c.id === "prod"}<WarningOctagon size={12} />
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
  <Menu label="Sort by" width="170px" open={sortMenu} onopenchange={(o) => (sortMenu = o)}>
    {#snippet trigger(props)}
      <button type="button" class="chip plain" title="Sort by" {...props}>
        <ArrowsDownUp size={13} />{SORTS[hostlist.sort]}
      </button>
    {/snippet}
    {#each Object.entries(SORTS) as [id, label] (id)}
      <button type="button" role="menuitem" class="menu-item" onclick={() => hostlist.setSort(id as HostSort)}>
        <span class="tick">{#if hostlist.sort === id}<Check size={13} weight="bold" />{/if}</span>{label}
      </button>
    {/each}
  </Menu>
  <Segmented label="Layout" compact options={VIEWS} value={hostlist.view} onchange={(v) => hostlist.setView(v)} />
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
    gap: 6px;
    min-width: 0;
  }
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 28px;
    padding: 0 10px;
    font-size: 12px;
    color: var(--text-muted);
    white-space: nowrap;
    border: 1px solid var(--border);
    border-radius: 999px;
    transition:
      background var(--dur-fast) var(--ease-out),
      color var(--dur-fast) var(--ease-out),
      border-color var(--dur-fast) var(--ease-out);
  }
  .chip:hover {
    color: var(--text);
    border-color: var(--border-control);
  }
  .chip[aria-pressed="true"] {
    color: var(--text);
    background: color-mix(in oklab, var(--accent) 20%, transparent);
    border-color: var(--accent);
  }
  .n {
    color: var(--text-faint);
    font-variant-numeric: tabular-nums;
  }
  .chip[aria-pressed="true"] .n {
    color: inherit;
  }
  .on {
    width: 7px;
    height: 7px;
    background: var(--success);
    border-radius: 999px;
  }
  .clear,
  .plain {
    border-color: transparent;
  }
  .tick {
    display: grid;
    width: 14px;
  }
</style>
