<script lang="ts">
/** The hosts of ~/.ssh/config that aren't saved in Hopr, below the ones that are. */
import { CaretRight, FileText, Plus, TerminalWindow } from "phosphor-svelte";
import type { ConfigHost } from "$lib/ipc";
import { expand } from "$lib/motion";
import IconButton from "$lib/ui/IconButton.svelte";
import { configAddress, configs } from "./configs.svelte";
import { highlight } from "./filter";
import { hostlist } from "./hostlist.svelte";

let { hosts, query }: { hosts: ConfigHost[]; query: string } = $props();
const ID = "ssh-config";
const folded = $derived(hostlist.folded.has(ID) && !query.trim());
</script>

{#snippet marked(text: string)}{#each highlight(text, query) as part, i (i)}{#if part.hit}<mark class="hit">{part.text}</mark>{:else}{part.text}{/if}{/each}{/snippet}

<section aria-label="From your SSH config">
  <div class="head">
    <button type="button" class="fold" aria-expanded={!folded} aria-label="{folded ? 'Show' : 'Hide'} the hosts of your SSH config" onclick={() => hostlist.fold(ID)}>
      <span class="caret" class:down={!folded}><CaretRight size={11} weight="bold" /></span>
    </button>
    <h2>From your SSH config</h2>
    <span class="count">{hosts.length}</span>
    <span class="note">Always as in <code>~/.ssh/config</code></span>
  </div>
  {#if !folded}
    <div class="items" transition:expand={{ duration: 160 }}>
      {#each hosts as c (c.alias)}
        <div class="row" data-config-host={c.alias}>
          <button type="button" class="main" data-host-row title="Connect to {c.alias}" onclick={() => configs.connect(c)}>
            <FileText size={15} class="shrink-0 text-faint" />
            <span class="name">{@render marked(c.alias)}</span>
            <span class="address">{@render marked(configAddress(c))}</span>
          </button>
          <div class="actions">
            <IconButton label="Save in Hopr" size={28} tip="top" onclick={() => configs.save(c)}><Plus size={15} /></IconButton>
            <IconButton label="Connect" size={28} tip="top" onclick={() => configs.connect(c)}><TerminalWindow size={15} /></IconButton>
          </div>
        </div>
      {/each}
    </div>
  {/if}
</section>

<style>
  section {
    margin-top: 20px;
  }
  .head {
    display: flex;
    gap: 6px;
    align-items: center;
    min-height: 28px;
    margin-bottom: 6px;
  }
  .fold {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    margin-left: -6px;
    color: var(--text-muted);
    border-radius: var(--radius-sm);
  }
  .fold:hover {
    color: var(--text);
  }
  .caret {
    display: grid;
    transition: rotate var(--dur) var(--ease-out);
  }
  .caret.down {
    rotate: 90deg;
  }
  h2 {
    font-size: 13px;
    font-weight: 600;
    color: var(--text);
  }
  .count,
  .note {
    font-size: 12px;
    color: var(--text-muted);
  }
  .note {
    margin-left: auto;
  }
  .items {
    overflow: hidden;
    background: var(--surface-1);
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  .row {
    position: relative;
    display: flex;
    align-items: center;
    height: 44px;
    padding: 0 8px;
    transition: background var(--dur-fast) var(--ease-out);
  }
  .row + .row {
    border-top: 1px solid var(--border);
  }
  .row:hover,
  .row:focus-within {
    background: color-mix(in oklab, var(--text) 4%, transparent);
  }
  .main {
    display: flex;
    flex: 1;
    gap: 10px;
    align-items: center;
    min-width: 0;
    height: 100%;
    padding-left: 8px;
    font-size: 13px;
    text-align: left;
    border-radius: var(--radius-sm);
  }
  .name {
    flex: 0 1 34%;
    min-width: 0;
    overflow: hidden;
    font-size: 14px;
    font-weight: 500;
    color: var(--text);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .address {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    color: var(--text-muted);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .actions {
    display: flex;
    gap: 2px;
    opacity: 0;
    transition: opacity var(--dur-fast) var(--ease-out);
  }
  .row:hover .actions,
  .row:focus-within .actions {
    opacity: 1;
  }
  @container hosts (max-width: 560px) {
    .note {
      display: none;
    }
  }
</style>
