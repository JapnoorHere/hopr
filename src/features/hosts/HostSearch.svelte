<script lang="ts">
/** The Hosts page's one box: it filters the list, and connects to an address typed in it. */
import { ArrowElbowDownLeft, ArrowRight, MagnifyingGlass, Plus, X } from "phosphor-svelte";
import { sessions, type Tab } from "$features/terminal/session.svelte";
import { expand } from "$lib/motion";
import { library } from "./library.svelte";
import { offerFor } from "./offer";

interface Props {
  tab: Tab;
  autofocus: boolean;
  /** Enter with nothing to connect to in the text: the first match. */
  onfirst: () => void;
  /** Arrow down: into the list. */
  ondown: () => void;
}

let { tab, autofocus, onfirst, ondown }: Props = $props();
let input = $state<HTMLInputElement>();
const offer = $derived(offerFor(tab.query, library.hosts));

function take() {
  if (offer?.kind === "connect") {
    const { host, port, username } = offer.line;
    sessions.open({ kind: "quick", host, port: port ?? 22, username });
  } else if (offer?.kind === "save") {
    library.newHost(offer.line);
  } else if (offer?.kind === "user") {
    // Put the cursor where the user name goes.
    tab.query = `@${offer.host}`;
    input?.focus();
    requestAnimationFrame(() => input?.setSelectionRange(0, 0));
  }
}

function onkeydown(e: KeyboardEvent) {
  if (e.key === "Escape" && tab.query) {
    e.preventDefault();
    e.stopPropagation();
    tab.query = "";
  } else if (e.key === "ArrowDown") {
    e.preventDefault();
    ondown();
  } else if (e.key === "Enter" && tab.query.trim()) {
    e.preventDefault();
    if (offer && offer.kind !== "user") take();
    else onfirst();
  }
}
</script>

<div class="search">
  <MagnifyingGlass size={16} class="glass" />
  <!-- svelte-ignore a11y_autofocus -->
  <input
    bind:this={input}
    bind:value={tab.query}
    class="input box"
    placeholder="Search or connect: name, tag, or user@host"
    spellcheck="false"
    autocomplete="off"
    aria-label="Search or connect"
    aria-describedby={offer ? "host-offer" : undefined}
    {autofocus}
    {onkeydown}
  />
  {#if tab.query}
    <button type="button" class="clear" aria-label="Clear search" onclick={() => ((tab.query = ""), input?.focus())}>
      <X size={14} />
    </button>
  {/if}
</div>
{#if offer}
  <button type="button" id="host-offer" class="offer" class:quiet={offer.kind === "user"} onclick={take} transition:expand={{ duration: 140 }}>
    {#if offer.kind === "connect"}
      <ArrowRight size={16} /><span class="grow">Connect to <strong>{offer.text}</strong></span>
      <span class="key">Enter <ArrowElbowDownLeft size={13} /></span>
    {:else if offer.kind === "save"}
      <Plus size={16} /><span class="grow">Save <strong>{offer.text}</strong> as a host, with its options</span>
      <span class="key">Enter <ArrowElbowDownLeft size={13} /></span>
    {:else}
      <ArrowRight size={16} /><span class="grow">Connect to <strong>{offer.host}</strong>: add a user, like deploy@{offer.host}</span>
    {/if}
  </button>
{/if}

<style>
  .search {
    position: relative;
  }
  .search :global(.glass) {
    position: absolute;
    top: 50%;
    left: 12px;
    color: var(--text-muted);
    pointer-events: none;
    transform: translateY(-50%);
  }
  .box {
    height: 40px;
    padding: 0 40px 0 38px;
    font-size: 14px;
    border-radius: var(--radius);
  }
  .clear {
    position: absolute;
    top: 6px;
    right: 6px;
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    color: var(--text-muted);
    border-radius: var(--radius-sm);
  }
  .clear:hover {
    color: var(--text);
    background: var(--surface-3);
  }
  .offer {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    min-height: 44px;
    margin-top: 8px;
    padding: 0 14px 0 12px;
    font-size: 14px;
    color: var(--text);
    text-align: left;
    background: color-mix(in oklab, var(--accent) 12%, var(--surface-1));
    border: 1px solid color-mix(in oklab, var(--accent) 45%, transparent);
    border-radius: var(--radius);
  }
  .offer:hover {
    background: color-mix(in oklab, var(--accent) 20%, var(--surface-1));
  }
  .offer :global(svg) {
    flex-shrink: 0;
    color: var(--accent);
  }
  .quiet {
    color: var(--text-muted);
    background: var(--surface-1);
    border-color: var(--border);
  }
  .grow {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  strong {
    font-weight: 600;
    color: var(--text);
  }
  .key {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 12px;
    color: var(--text-muted);
  }
</style>
