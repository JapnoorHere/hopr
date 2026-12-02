<script lang="ts">
/** Files with no server chosen: pick one. Nothing is logged in to until you do. */

import { hostAddress } from "$features/hosts/describe";
import EnvTag from "$features/hosts/EnvTag.svelte";
import { library } from "$features/hosts/library.svelte";
import { HardDrives } from "$lib/icons";
import { ago } from "$lib/time";
import { files } from "./files.svelte";

const hosts = $derived(
  library.hosts
    .filter((h) => h.protocol === "ssh")
    .sort(
      (a, b) =>
        (b.lastConnectedAt ?? "").localeCompare(a.lastConnectedAt ?? "") ||
        a.label.localeCompare(b.label),
    ),
);
let query = $state("");
const shown = $derived(
  hosts.filter((h) =>
    `${h.label} ${h.hostname}`.toLowerCase().includes(query.trim().toLowerCase()),
  ),
);
</script>

<div class="choice">
  <h2>Whose files?</h2>
  {#if hosts.length}
    <p>Choose a server to open its files.</p>
    {#if hosts.length > 8}
      <input class="input" bind:value={query} placeholder="Search servers" aria-label="Search servers" spellcheck="false" />
    {/if}
    <ul>
      {#each shown.slice(0, 40) as h (h.id)}
        <li>
          <button type="button" onclick={() => files.open(h.id)}>
            <HardDrives size={20} class="shrink-0 text-muted" />
            <span class="min-w-0 flex-1"><span class="name">{h.label}</span><span class="sub">{hostAddress(h)}</span></span>
            <EnvTag env={h.environment} />
            <span class="when">{ago(h.lastConnectedAt)}</span>
          </button>
        </li>
      {:else}
        <li class="none">No server matches “{query}”.</li>
      {/each}
    </ul>
  {:else}
    <p>Save a server first, then its files open here.</p>
    <button type="button" class="btn-primary" onclick={() => library.newHost()}>New server</button>
  {/if}
</div>

<style>
  .choice {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 10px;
    width: min(100%, 520px);
    min-height: 0;
    padding: 24px 0;
    margin: 0 auto;
    font-size: 14px;
    color: var(--text-muted);
  }
  h2 {
    font-size: 16px;
    font-weight: 500;
    color: var(--text);
  }
  .btn-primary {
    align-self: flex-start;
  }
  ul {
    min-height: 0;
    overflow-y: auto;
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  li + li {
    border-top: 1px solid var(--border);
  }
  li button {
    display: flex;
    gap: 12px;
    align-items: center;
    width: 100%;
    min-height: 48px;
    padding: 6px 14px;
    text-align: left;
  }
  li button:hover {
    background: var(--surface-2);
  }
  .name,
  .sub {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .name {
    font-weight: 500;
    color: var(--text);
  }
  .sub,
  .when {
    font-size: 14px;
  }
  .none {
    padding: 14px;
  }
</style>
