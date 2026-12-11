<script lang="ts">
/** Home's one box: it filters the list, and connects to an address typed in it. */

import { sessions, type Tab } from "$features/terminal/session.svelte";
import { ArrowRight, MagnifyingGlass, Plus, X } from "$lib/icons";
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
    enter();
  }
}

function enter() {
  if (!tab.query.trim()) return input?.focus();
  if (offer && offer.kind !== "user") take();
  else onfirst();
}
</script>

<div class="search">
  <MagnifyingGlass size={20} class="glass" />
  <!-- svelte-ignore a11y_autofocus -->
  <input
    bind:this={input}
    bind:value={tab.query}
    placeholder="Search servers or type an address"
    spellcheck="false"
    autocomplete="off"
    aria-label="Search or connect"
    aria-describedby={offer ? "host-offer" : undefined}
    {autofocus}
    {onkeydown}
  />
  {#if tab.query}
    <button type="button" class="round" aria-label="Clear search" onclick={() => ((tab.query = ""), input?.focus())}><X size={18} /></button>
  {/if}
  <button type="button" class="go" aria-label="Connect" title="Connect (Enter)" disabled={!tab.query.trim()} onclick={enter}><ArrowRight size={20} /></button>
</div>
{#if offer}
  <button type="button" id="host-offer" class="offer" class:quiet={offer.kind === "user"} onclick={take} transition:expand={{ duration: 140 }}>
    {#if offer.kind === "connect"}
      <ArrowRight size={18} /><span class="grow">Connect to <strong>{offer.text}</strong></span>
      <span class="key">Enter</span>
    {:else if offer.kind === "save"}
      <Plus size={18} /><span class="grow">Save <strong>{offer.text}</strong> as a server, with its options</span>
      <span class="key">Enter</span>
    {:else}
      <ArrowRight size={18} /><span class="grow">Connect to <strong>{offer.host}</strong>: add a user, like deploy@{offer.host}</span>
    {/if}
  </button>
{/if}

<style>
  .search {
    display: flex;
    align-items: center;
    gap: 4px;
    height: 64px;
    padding: 0 11px 0 22px;
    background: var(--surface-2);
    border-radius: 32px;
    box-shadow: inset 0 0 0 1px var(--field-line);
    transition:
      background var(--dur) var(--ease-out),
      box-shadow var(--dur) var(--ease-out);
  }
  .search:focus-within {
    background: var(--bg);
    box-shadow: 0 0 0 1px var(--border-control);
  }
  .search :global(.glass) {
    flex-shrink: 0;
    color: var(--text-muted);
  }
  input {
    flex: 1;
    min-width: 0;
    height: 100%;
    padding: 0 10px;
    font-size: 17px;
    color: var(--text);
    background: none;
    outline: none;
    user-select: text;
  }
  input::placeholder {
    color: var(--text-muted);
  }
  .go {
    display: grid;
    flex-shrink: 0;
    place-items: center;
    width: 42px;
    height: 42px;
    color: var(--primary-fg);
    background: var(--primary);
    border-radius: 50%;
    transition:
      background var(--dur) var(--ease-out),
      color var(--dur) var(--ease-out),
      transform var(--dur-instant) var(--ease-out);
  }
  .go:hover {
    color: var(--primary-over-fg);
    background: var(--primary-over);
  }
  .go:not(:disabled) :global(svg) {
    transition: transform var(--dur) var(--ease-spring);
  }
  .go:not(:disabled):hover :global(svg) {
    transform: translateX(2px);
  }
  .go:active {
    transform: scale(0.93);
  }
  .go:disabled {
    color: var(--text-muted);
    background: var(--surface-4);
    box-shadow: none;
  }
  .offer {
    display: flex;
    align-items: center;
    gap: 14px;
    width: 100%;
    min-height: 52px;
    padding: 0 20px 0 22px;
    margin-top: 12px;
    color: var(--tonal-fg);
    text-align: left;
    background: var(--tonal);
    border-radius: 26px;
  }
  .offer:hover {
    background: color-mix(in oklab, var(--accent) 12%, var(--tonal));
  }
  .offer :global(svg) {
    flex-shrink: 0;
  }
  .quiet,
  .quiet:hover {
    color: var(--text-muted);
    background: var(--surface-2);
  }
  .grow {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  strong {
    font-weight: 500;
  }
  .key {
    font-size: 14px;
    opacity: 0.8;
  }
  @container hosts (max-width: 560px) {
    .search {
      height: 54px;
      padding: 0 6px 0 16px;
    }
  }
</style>
