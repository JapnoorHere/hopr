<script lang="ts">
/** Home when there is nothing to list: no servers yet, no match, or it failed to load. */
import { shell } from "$features/shell/shell.state.svelte";
import type { Tab } from "$features/terminal/session.svelte";
import { parseTarget } from "$features/terminal/target";
import HopshMark from "$lib/icons/HopshMark.svelte";
import Title from "$lib/ui/Title.svelte";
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
    <h2>Hopsh couldn't read your servers</h2>
    <p>{library.failed}</p>
    <div class="row"><button type="button" class="btn-primary" onclick={() => library.refresh()}>Try again</button></div>
  {:else if kind === "none"}
    <HopshMark size={48} animated />
    <Title level={2} text="No servers yet" />
    <p>Add your first one, or bring them from another app. To connect once without saving, type user@address above.</p>
    <div class="row">
      <button type="button" class="btn-primary" onclick={() => library.newHost()}>Add a server</button>
      <button type="button" class="btn-secondary" onclick={() => shell.toggle("import")}>Import</button>
    </div>
  {:else}
    <h2>{query ? `No server matches “${query}”` : "No server matches these filters"}</h2>
    <div class="row">
      <button type="button" class="btn-secondary" onclick={clear}>{query ? "Clear search" : "Clear filters"}</button>
      {#if query && !/\s/.test(query)}
        <button type="button" class="btn-primary" onclick={addAsHost}>Save it as a server</button>
      {/if}
    </div>
  {/if}
</div>

<style>
  .empty {
    display: flex;
    flex-direction: column;
    gap: 10px;
    align-items: center;
    max-width: 460px;
    margin: 9vh auto 0;
    text-align: center;
  }
  h2 {
    margin-top: 10px;
    font-size: 24px;
    font-weight: 400;
    overflow-wrap: anywhere;
  }
  p {
    color: var(--text-muted);
  }
  .row {
    display: flex;
    gap: 8px;
    margin-top: 12px;
  }
</style>
