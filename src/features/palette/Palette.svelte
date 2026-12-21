<script lang="ts">
/** Ctrl+Shift+P: go to a tab or host, or run a command. → on a host shows what else it can do. */
import { CaretRight, MagnifyingGlass, X } from "phosphor-svelte";
import { tick, untrack } from "svelte";
import EnvTag from "$features/hosts/EnvTag.svelte";
import { highlight } from "$features/hosts/filter";
import { library } from "$features/hosts/library.svelte";
import type { Host } from "$lib/ipc";
import { appear, sink } from "$lib/motion";
import Kbd from "$lib/ui/Kbd.svelte";
import Modal from "$lib/ui/Modal.svelte";
import { load, record, save, score } from "./frecency";
import {
  commandItems,
  everything,
  historyItem,
  hostActions,
  hostItems,
  type Item,
  offerItem,
  opening,
} from "./items";
import { palette } from "./palette-state.svelte";
import { rank, type Section } from "./rank";

let query = $state(palette.initial);
let index = $state(0);
let input: HTMLInputElement | undefined = $state();
let uses = load();
let list: HTMLDivElement | undefined = $state();
/** The host whose actions are showing, and what was typed before. */
let acting = $state<{ host: Host; query: string; index: number } | null>(null);
// The selection is one highlight that glides between rows.
let hi = $state<{ y: number; h: number } | null>(null);

const mode = $derived(query.startsWith(">") ? "commands" : query.startsWith("@") ? "hosts" : "all");
const text = $derived((mode === "all" || acting ? query : query.slice(1)).trim());

const sections = $derived.by((): Section<Item>[] => {
  const use = (id: string) => score(uses[id]);
  if (acting) return rank(text, hostActions(acting.host), () => 0);
  if (mode === "commands") return rank(text, commandItems(), use, 60);
  if (mode === "hosts") return rank(text, hostItems(), use, 60);
  if (!text) return opening();
  const found = rank(text, everything(), use);
  const offer = offerItem(text);
  // A whole address is meant for connecting; anything else comes after what matched.
  const offered = offer ? [{ name: offer.section, items: [offer] }] : [];
  const elsewhere = { name: "Elsewhere", items: [historyItem(text)] };
  return text.includes("@") ? [...offered, ...found, elsewhere] : [...found, ...offered, elsewhere];
});
const rows = $derived(sections.flatMap((s) => s.items));
const current = $derived(rows[index]);
const nothing = $derived(text !== "" && !acting && rows.every((r) => r.id === "history"));

$effect(() => {
  void index;
  void sections;
  void tick().then(() => {
    const row = list?.querySelector<HTMLElement>(`[data-index="${index}"]`);
    hi = row ? { y: row.offsetTop, h: row.offsetHeight } : null;
  });
});

$effect(() => {
  input?.focus();
  untrack(() => void library.refresh());
});

function choose(item: Item | undefined) {
  if (!item) return;
  if (/^(cmd|host|tab):/.test(item.id)) {
    uses = record(uses, item.id);
    save(uses);
  }
  palette.close();
  item.run();
}

function act(host: Host) {
  acting = { host, query, index };
  query = "";
  index = 0;
  input?.focus();
}

function back() {
  if (!acting) return;
  query = acting.query;
  index = acting.index;
  acting = null;
  input?.focus();
}

function move(to: number) {
  index = Math.max(0, Math.min(rows.length - 1, to));
  void tick().then(() => {
    // The first row brings its heading along.
    if (index === 0) list?.scrollTo({ top: 0 });
    else list?.querySelector(`[data-index="${index}"]`)?.scrollIntoView({ block: "nearest" });
  });
}

function onkeydown(e: KeyboardEvent) {
  const el = e.currentTarget as HTMLInputElement;
  const atEnd = el.selectionStart === el.value.length && el.selectionEnd === el.value.length;
  if (e.isComposing) return;
  if (e.key === "ArrowDown") move(index === rows.length - 1 ? 0 : index + 1);
  else if (e.key === "ArrowUp") move(index === 0 ? rows.length - 1 : index - 1);
  else if (e.key === "PageDown") move(index + 8);
  else if (e.key === "PageUp") move(index - 8);
  else if (e.key === "Enter") choose(current);
  else if ((e.key === "ArrowRight" && atEnd) || (e.key === "Tab" && !e.shiftKey)) {
    if (current?.host) act(current.host);
    else if (e.key === "ArrowRight") return;
  } else if (acting && !query && (e.key === "Backspace" || e.key === "ArrowLeft")) back();
  else return;
  e.preventDefault();
  e.stopPropagation();
}

const hostText = $derived(acting ? "" : text);
</script>

{#snippet marked(title: string)}{#each highlight(title, hostText) as part, i (i)}{#if part.hit}<mark class="hit">{part.text}</mark>{:else}{part.text}{/if}{/each}{/snippet}

<Modal
  label="Command palette"
  onclose={() => palette.close()}
  onescape={() => {
    if (!acting) return false;
    back();
    return true;
  }}
  place="top"
  layer={40}
>
  <div class="box" in:appear={{ y: -8, scale: 0.985, duration: 160 }} out:sink={{ y: -6, scale: 0.985, duration: 110 }}>
    <div class="ask">
      {#if acting}
        <button type="button" class="chip" onclick={back} aria-label="Back to all results">{acting.host.label}<X size={11} /></button>
      {:else}
        <MagnifyingGlass size={17} class="shrink-0 text-muted" />
      {/if}
      <input
        bind:this={input}
        bind:value={query}
        oninput={() => {
          index = 0;
          list?.scrollTo({ top: 0 });
        }}
        {onkeydown}
        placeholder={acting ? "What to do with it" : "Search hosts, tabs and commands, or type user@host"}
        spellcheck="false"
        autocomplete="off"
        role="combobox"
        aria-label="Command palette"
        aria-expanded="true"
        aria-autocomplete="list"
        aria-controls="palette-results"
        aria-activedescendant={current ? `palette-${index}` : undefined}
      />
    </div>
    <div id="palette-results" class="results" role="listbox" aria-label="Results" bind:this={list}>
      {#if hi && rows.length}
        <span class="hi" style:transform="translateY({hi.y}px)" style:height="{hi.h}px" aria-hidden="true"></span>
      {/if}
      {#if nothing}<p class="none">Nothing here matches “{text}”.</p>{/if}
      {#each sections as s (s.name)}
        <div role="group" aria-label={s.name}>
          {#if !nothing && !acting}<div class="head" aria-hidden="true">{s.name}</div>{/if}
          {#each s.items as item (item.id)}
            {@const i = rows.indexOf(item)}
            <!-- The keyboard stays in the box: aria-activedescendant points at the row. -->
            <!-- svelte-ignore a11y_click_events_have_key_events -->
            <div
              id="palette-{i}"
              data-index={i}
              role="option"
              tabindex="-1"
              aria-selected={i === index}
              class="row"
              onmousemove={() => (index = i)}
              onmousedown={(e) => e.preventDefault()}
              onclick={() => choose(item)}
            >
              <item.icon size={16} class="shrink-0 text-muted" />
              <span class="title">{#if item.id === "history" || item.id === "offer"}{item.title}{:else}{@render marked(item.title)}{/if}</span>
              {#if item.detail}<span class="detail">{item.detail}</span>{/if}
              <span class="end">
                {#if item.host?.environment === "prod"}<EnvTag env="prod" />{/if}
                {#if item.keys}<Kbd keys={item.keys} />{/if}
                {#if item.host}
                  <button
                    type="button"
                    class="more"
                    class:on={i === index}
                    tabindex="-1"
                    aria-label="More for {item.title}"
                    onclick={(e) => {
                      e.stopPropagation();
                      if (item.host) act(item.host);
                    }}><CaretRight size={13} /></button>
                {/if}
              </span>
            </div>
          {/each}
        </div>
      {:else}
        <p class="none">Nothing matches “{text}”.</p>
      {/each}
    </div>
    <footer>
      <span><kbd>↑↓</kbd> Move</span>
      <span><kbd>Enter</kbd> {current?.host ? "Connect" : "Open"}</span>
      {#if current?.host}<span><kbd>→</kbd> More</span>{/if}
      {#if acting}<span><kbd>Esc</kbd> Back</span>{:else}
        <span class="push"><kbd>&gt;</kbd> Commands</span><span><kbd>@</kbd> Hosts</span>
      {/if}
    </footer>
  </div>
</Modal>

<style>
  .box {
    display: flex;
    flex-direction: column;
    width: min(640px, calc(100vw - 32px));
    height: fit-content;
    overflow: hidden;
    background: var(--surface-1);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-pop);
  }
  .ask {
    display: flex;
    gap: 10px;
    align-items: center;
    height: 52px;
    padding: 0 16px;
  }
  .ask input {
    flex: 1;
    min-width: 0;
    font-size: 15px;
    color: var(--text);
    background: transparent;
    outline: none;
  }
  .ask input::placeholder {
    color: var(--text-faint);
  }
  .chip {
    display: inline-flex;
    flex-shrink: 0;
    gap: 6px;
    align-items: center;
    max-width: 220px;
    height: 26px;
    padding: 0 8px;
    overflow: hidden;
    font-size: 13px;
    color: var(--text);
    white-space: nowrap;
    background: var(--surface-3);
    border-radius: var(--radius-sm);
  }
  .results {
    position: relative;
    max-height: min(420px, calc(100vh - 220px));
    padding: 4px 6px 6px;
    overflow-y: auto;
    border-top: 1px solid var(--border);
  }
  .head {
    padding: 10px 10px 4px;
    font-size: 12px;
    font-weight: 500;
    color: var(--text-muted);
  }
  .row {
    position: relative;
    z-index: 1;
    display: flex;
    gap: 10px;
    align-items: center;
    height: 36px;
    padding: 0 6px 0 10px;
    font-size: 13px;
    cursor: default;
    border-radius: var(--radius-sm);
  }
  .title {
    flex-shrink: 0;
    max-width: 60%;
    overflow: hidden;
    color: var(--text);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .hit {
    color: inherit;
    background: color-mix(in oklab, var(--accent) 30%, transparent);
    border-radius: 2px;
  }
  .detail {
    min-width: 0;
    overflow: hidden;
    font-size: 12px;
    color: var(--text-muted);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .end {
    display: flex;
    flex-shrink: 0;
    gap: 6px;
    align-items: center;
    margin-left: auto;
    padding-right: 4px;
  }
  .more {
    display: grid;
    width: 24px;
    height: 24px;
    place-items: center;
    color: var(--text-muted);
    border-radius: var(--radius-sm);
    opacity: 0;
  }
  .more.on {
    opacity: 1;
  }
  .more:hover {
    color: var(--text);
    background: var(--surface-4);
  }
  .none {
    padding: 18px 10px 10px;
    font-size: 13px;
    color: var(--text-muted);
  }
  .hi {
    position: absolute;
    top: 0;
    right: 6px;
    left: 6px;
    pointer-events: none;
    background: var(--surface-3);
    border-radius: var(--radius-sm);
    box-shadow: inset 2px 0 0 var(--accent);
    transition: transform var(--dur-fast) var(--ease-out);
  }
  footer {
    display: flex;
    gap: 16px;
    padding: 8px 16px;
    font-size: 12px;
    color: var(--text-muted);
    border-top: 1px solid var(--border);
  }
  footer kbd {
    margin-right: 3px;
    font-family: inherit;
    font-weight: 600;
    color: var(--text);
  }
  .push {
    margin-left: auto;
  }
</style>
