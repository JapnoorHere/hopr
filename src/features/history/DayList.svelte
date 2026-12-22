<script lang="ts" generics="T">
/** Rows under a heading for each day. */
import type { Snippet } from "svelte";
import { byDay } from "$lib/time";

interface Props {
  items: T[];
  at: (item: T) => string;
  key: (item: T) => string;
  /** Accessible name of the list. */
  label: string;
  row: Snippet<[T]>;
}

let { items, at, key, label, row }: Props = $props();
</script>

<div class="days" role="group" aria-label={label}>
  {#each byDay(items, at) as g (g.day)}
    <section>
      <h2>{g.day}</h2>
      <ul>
        {#each g.items as it (key(it))}<li>{@render row(it)}</li>{/each}
      </ul>
    </section>
  {/each}
</div>

<style>
  .days {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  h2 {
    position: sticky;
    top: 0;
    z-index: 1;
    padding: 4px 0 6px;
    font-size: 12px;
    font-weight: 600;
    color: var(--text-muted);
    background: var(--page-bg, var(--bg));
  }
  ul {
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  li {
    display: flex;
    gap: 10px;
    align-items: center;
    min-height: 48px;
    padding: 6px 8px 6px 12px;
    /* Long lists stay quick to scroll: rows out of view aren't laid out. */
    content-visibility: auto;
    contain-intrinsic-size: auto 48px;
  }
  li + li {
    border-top: 1px solid var(--border);
  }
  li:hover {
    background: color-mix(in oklab, var(--text) 4%, transparent);
  }
</style>
