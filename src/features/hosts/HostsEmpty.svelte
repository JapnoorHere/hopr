<script lang="ts">
/** The Hosts page when there is nothing to list: no hosts yet, no match, or it failed to load. */
import { shell } from "$features/shell/shell.state.svelte";
import type { Tab } from "$features/terminal/session.svelte";
import { parseTarget } from "$features/terminal/target";
import HoprMark from "$lib/icons/HoprMark.svelte";
import { hostlist } from "./hostlist.svelte";
import { library } from "./library.svelte";

let { tab, kind }: { tab: Tab; kind: "none" | "nomatch" | "failed" } = $props();
const query = $derived(tab.query.trim());

function clear() {
  tab.query = "";
  hostlist.filters.clear();
}

function addAsHost() {
  const t = parseTarget(query);
  library.newHost(t ?? { host: query });
}
</script>

<div class="empty">
  {#if kind === "failed"}
    <h2>Hopr couldn't read your hosts</h2>
    <p>{library.failed}</p>
    <div class="row"><button type="button" class="btn-primary" onclick={() => library.refresh()}>Try again</button></div>
  {:else if kind === "none"}
    <span class="text-faint"><HoprMark size={40} animated /></span>
    <h2>No hosts yet</h2>
    <p>Add your first server, or bring them from another app. To connect once without saving, type user@host above.</p>
    <div class="row">
      <button type="button" class="btn-primary" onclick={() => library.newHost()}>Add host</button>
      <button type="button" class="btn-secondary" onclick={() => shell.toggle("import")}>Import</button>
    </div>
  {:else}
    <h2>{query ? `No hosts match “${query}”` : "No hosts match these filters"}</h2>
    <div class="row">
      <button type="button" class="btn-secondary" onclick={clear}>{query ? "Clear search" : "Clear filters"}</button>
      {#if query && !/\s/.test(query)}
        <button type="button" class="btn-primary" onclick={addAsHost}>Add as host</button>
      {/if}
    </div>
  {/if}
</div>

<style>
  .empty {
    display: flex;
    flex-direction: column;
    gap: 8px;
    align-items: center;
    max-width: 420px;
    margin: 12vh auto 0;
    text-align: center;
  }
  h2 {
    font-size: 16px;
    font-weight: 600;
    color: var(--text);
    overflow-wrap: anywhere;
  }
  p {
    font-size: 14px;
    color: var(--text-muted);
  }
  .row {
    display: flex;
    gap: 8px;
    margin-top: 8px;
  }
</style>
