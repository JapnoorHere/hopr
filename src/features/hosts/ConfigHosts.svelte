<script lang="ts">
/** The servers of ~/.ssh/config that aren't saved in Hopsh, below the ones that are. */
import { CaretRight, Plus, TerminalWindow } from "$lib/icons";
import type { ConfigHost } from "$lib/ipc";
import { expand } from "$lib/motion";
import Avatar from "$lib/ui/Avatar.svelte";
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
    <button type="button" class="fold" aria-expanded={!folded} aria-label="{folded ? 'Show' : 'Hide'} the servers of your SSH config" onclick={() => hostlist.fold(ID)}>
      <span class="caret" class:down={!folded}><CaretRight size={16} /></span>
    </button>
    <h2>From your SSH config</h2>
    <span class="count">{hosts.length}</span>
    <span class="note">Always as in <code>~/.ssh/config</code></span>
  </div>
  {#if !folded}
    <div class="items" transition:expand={{ duration: 160 }}>
      {#each hosts as c (c.alias)}
        <div class="line row" data-config-host={c.alias}>
          <button type="button" class="main" data-host-row title="Connect to {c.alias}" onclick={() => configs.connect(c)}>
            <Avatar name={c.alias} size={34} />
            <span class="name">{@render marked(c.alias)}</span>
            <span class="address">{@render marked(configAddress(c))}</span>
            {#if c.keyExposed}<span class="exposed" title="Others on this computer can read this key: chmod 600 {c.identity}">Key not private</span>{/if}
          </button>
          <div class="actions">
            <IconButton label="Save in Hopsh" size={36} tip="top" onclick={() => configs.save(c)}><Plus size={18} /></IconButton>
            <IconButton label="Connect" size={36} tip="top" onclick={() => configs.connect(c)}><TerminalWindow size={18} /></IconButton>
          </div>
        </div>
      {/each}
    </div>
  {/if}
</section>

<style>
  .exposed {
    flex-shrink: 0;
    font-size: 14px;
    color: var(--warning);
  }
  section {
    margin-top: 24px;
  }
  .head {
    display: flex;
    gap: 8px;
    align-items: center;
    min-height: 40px;
  }
  .fold {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    margin-left: -6px;
    color: var(--text-muted);
    border-radius: 50%;
  }
  .fold:hover {
    color: var(--text);
    background: var(--surface-4);
  }
  .caret {
    display: grid;
    transition: rotate var(--dur) var(--ease-out);
  }
  .caret.down {
    rotate: 90deg;
  }
  h2 {
    font-size: 15px;
  }
  .count,
  .note {
    color: var(--text-muted);
  }
  .note {
    margin-left: auto;
    font-size: 14px;
  }
  .items {
    margin-inline: -14px;
  }
  .row {
    padding: 0 8px 0 0;
  }
  .main {
    display: flex;
    flex: 1;
    gap: 14px;
    align-items: center;
    align-self: stretch;
    min-width: 0;
    padding-left: 14px;
    text-align: left;
    border-radius: inherit;
  }
  .main:focus-visible {
    outline-offset: -2px;
  }
  .name {
    flex: 0 1 34%;
    min-width: 0;
    overflow: hidden;
    font-weight: 400;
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
    gap: 4px;
    opacity: 0;
    transition: opacity var(--dur-fast) var(--ease-out);
  }
  .row:hover .actions,
  .row:focus-within .actions {
    opacity: 1;
  }
  @container hosts (max-width: 640px) {
    .note {
      display: none;
    }
  }
</style>
