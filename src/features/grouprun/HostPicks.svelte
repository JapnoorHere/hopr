<script lang="ts">
/** The hosts a command runs on: search, tick one, a group, or everything shown. */

import EnvTag from "$features/hosts/EnvTag.svelte";
import { matchesQuery } from "$features/hosts/filter";
import { library } from "$features/hosts/library.svelte";
import { MagnifyingGlass } from "$lib/icons";
import type { Host } from "$lib/ipc";
import { grouprun } from "./grouprun.svelte";

let { invalid = false }: { invalid?: boolean } = $props();

let query = $state("");
let last = $state<string | null>(null);

const all = $derived(library.hosts.filter((h) => h.protocol === "ssh"));
const shown = $derived(all.filter((h) => matchesQuery(h, query)));
const sections = $derived(
  [
    ...library.groups.map((g) => ({
      id: g.id,
      name: g.name,
      hosts: shown.filter((h) => h.groupId === g.id),
    })),
    {
      id: "",
      name: library.groups.length ? "No group" : "All servers",
      hosts: shown.filter((h) => !library.groups.some((g) => g.id === h.groupId)),
    },
  ].filter((s) => s.hosts.length),
);
/** In the order they are drawn, for Shift+click. */
const order = $derived(sections.flatMap((s) => s.hosts.map((h) => h.id)));
const picked = $derived(new Set(grouprun.selected));

function set(ids: string[], on: boolean) {
  const next = new Set(grouprun.selected);
  for (const id of ids) on ? next.add(id) : next.delete(id);
  grouprun.selected = [...next];
}

function click(e: MouseEvent & { currentTarget: HTMLInputElement }, id: string) {
  const from = last ? order.indexOf(last) : -1;
  const to = order.indexOf(id);
  const ids =
    e.shiftKey && from >= 0 ? order.slice(Math.min(from, to), Math.max(from, to) + 1) : [id];
  set(ids, e.currentTarget.checked);
  last = id;
}

const count = (hosts: Host[]) => hosts.filter((h) => picked.has(h.id)).length;
</script>

<aside aria-label="Choose servers" class:invalid>
  <label class="find">
    <MagnifyingGlass size={18} />
    <input type="search" class="input" bind:value={query} placeholder="Search {all.length} servers" aria-label="Filter servers" />
  </label>
  <div class="list">
    {#each sections as s (s.id)}
      {@const n = count(s.hosts)}
      <section aria-label={s.name}>
        <label class="head">
          <input type="checkbox" checked={n === s.hosts.length} indeterminate={n > 0 && n < s.hosts.length} onchange={(e) => set(s.hosts.map((h) => h.id), e.currentTarget.checked)} aria-label="All in {s.name}" />
          <span class="truncate">{s.name}</span>
          <span class="tabular">{n ? `${n} of ${s.hosts.length}` : s.hosts.length}</span>
        </label>
        {#each s.hosts as h (h.id)}
          <label class="pick" class:on={picked.has(h.id)}>
            <input type="checkbox" checked={picked.has(h.id)} onclick={(e) => click(e, h.id)} aria-label="Run on {h.label}" />
            <span class="truncate" title="{h.username}@{h.hostname}">{h.label}</span>
            {#if h.environment === "prod"}<EnvTag env={h.environment} />{/if}
          </label>
        {/each}
      </section>
    {:else}
      <p>{all.length ? "No server matches." : "Save an SSH server first."}</p>
    {/each}
  </div>
  <footer>
    <span class="tabular" role="status">{grouprun.selected.length} chosen</span>
    {#if grouprun.selected.length}<button type="button" onclick={() => (grouprun.selected = [])}>Clear</button>{/if}
  </footer>
</aside>

<style>
  aside {
    display: flex;
    flex-direction: column;
    min-height: 0;
    overflow: hidden;
    font-size: 14px;
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  aside.invalid {
    border-color: var(--danger);
  }
  .find {
    position: relative;
    padding: 8px;
    color: var(--text-muted);
    border-bottom: 1px solid var(--border);
  }
  .find :global(svg) {
    position: absolute;
    top: 50%;
    left: 18px;
    translate: 0 -50%;
  }
  .find input {
    width: 100%;
    padding-left: 30px;
  }
  .list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding-bottom: 6px;
  }
  .head,
  .pick {
    display: flex;
    gap: 10px;
    align-items: center;
    height: 36px;
    padding: 0 12px;
    cursor: pointer;
  }
  .head {
    position: sticky;
    top: 0;
    z-index: 1;
    font-size: 14px;
    font-weight: 500;
    color: var(--text-muted);
    background: var(--bg);
  }
  .head span:nth-of-type(1),
  .pick span:nth-of-type(1) {
    flex: 1;
    min-width: 0;
  }
  .pick {
    padding-left: 22px;
    color: var(--text);
    content-visibility: auto;
    contain-intrinsic-size: auto 30px;
  }
  .pick:hover {
    background: var(--surface-2);
  }
  .pick.on {
    background: color-mix(in oklab, var(--accent) 10%, transparent);
  }
  input[type="checkbox"] {
    accent-color: var(--accent);
  }
  .list p {
    padding: 24px 12px;
    color: var(--text-muted);
    text-align: center;
  }
  footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 34px;
    padding: 0 12px;
    font-size: 14px;
    color: var(--text-muted);
    border-top: 1px solid var(--border);
  }
  footer button {
    color: var(--accent);
  }
  footer button:hover {
    text-decoration: underline;
  }
</style>
