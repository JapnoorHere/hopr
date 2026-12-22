<script lang="ts">
/** Opened by `;;` in a terminal: find a snippet and run it without leaving the keyboard. */
import { rank } from "$features/palette/rank";
import type { Snippet } from "$lib/ipc";
import { rise } from "$lib/motion";
import CommandText from "./CommandText.svelte";
import { snippets } from "./snippets.svelte";

interface Props {
  /** Where the cursor is, inside the pane. */
  at: { x: number; y: number; line: number };
  /** Size of the pane. */
  box: { width: number; height: number };
  onpick: (s: Snippet) => void;
  oncancel: () => void;
}

let { at, box, onpick, oncancel }: Props = $props();

const WIDTH = 380;
const HEIGHT = 300;

let query = $state("");
let index = $state(0);
let input = $state<HTMLInputElement>();
let list = $state<HTMLElement>();

const items = $derived.by(() => {
  const all = snippets.list.map((s) => ({
    id: s.id,
    section: "",
    title: s.name,
    detail: s.body,
    words: `${s.folder} ${s.tags.join(" ")}`,
    snippet: s,
  }));
  return rank(query, all, () => 0, 50).flatMap((g) => g.items);
});
const chosen = $derived(items[index]);
const width = $derived(Math.min(WIDTH, box.width - 16));
const above = $derived(at.y + at.line + HEIGHT > box.height && at.y > box.height / 2);

$effect(() => {
  input?.focus();
  void snippets.refresh();
});
$effect(() => {
  list?.children[index]?.scrollIntoView({ block: "nearest" });
});

function onkeydown(e: KeyboardEvent) {
  const n = items.length;
  if (e.key === "ArrowDown" && n) index = (index + 1) % n;
  else if (e.key === "ArrowUp" && n) index = (index + n - 1) % n;
  else if (e.key === "Enter" || e.key === "Tab") {
    const it = items[index];
    if (it) onpick(it.snippet);
  } else if (e.key === "Escape" || (e.key === "Backspace" && !query)) oncancel();
  else return;
  e.preventDefault();
  e.stopPropagation();
}
</script>

<div
  class="picker"
  role="dialog"
  aria-label="Pick a snippet"
  style:width="{width}px"
  style:left="{Math.max(8, Math.min(at.x, box.width - width - 8))}px"
  style:top={above ? undefined : `${at.y + at.line + 4}px`}
  style:bottom={above ? `${box.height - at.y + 4}px` : undefined}
  in:rise={{ y: above ? 4 : -4, duration: 100 }}
>
  <input
    bind:this={input}
    bind:value={query}
    placeholder="Find a snippet"
    role="combobox"
    aria-label="Find a snippet"
    aria-expanded="true"
    aria-controls="hopr-snippet-options"
    aria-activedescendant={chosen && `hopr-snip-${chosen.id}`}
    spellcheck="false"
    oninput={() => (index = 0)}
    onblur={oncancel}
    {onkeydown}
  />
  <ul id="hopr-snippet-options" role="listbox" aria-label="Snippets" bind:this={list}>
    {#each items as it, i (it.id)}
      <!-- svelte-ignore a11y_click_events_have_key_events -->
      <li
        id="hopr-snip-{it.id}"
        role="option"
        aria-selected={i === index}
        onpointermove={() => (index = i)}
        onpointerdown={(e) => e.preventDefault()}
        onclick={() => onpick(it.snippet)}
      >
        <span>{it.title}</span>
        <code><CommandText body={it.snippet.body.split("\n")[0] ?? ""} /></code>
      </li>
    {:else}
      <li class="none">{snippets.list.length ? "No snippet matches" : "No snippets saved yet"}</li>
    {/each}
  </ul>
</div>

<style>
  .picker {
    position: absolute;
    z-index: 9;
    display: flex;
    flex-direction: column;
    max-height: 300px;
    overflow: hidden;
    font-size: 13px;
    background: var(--surface-2);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
    box-shadow: var(--shadow-pop);
  }
  input {
    flex-shrink: 0;
    height: 36px;
    padding: 0 12px;
    color: var(--text);
    background: transparent;
    border: 0;
    border-bottom: 1px solid var(--border);
    outline: none;
  }
  input::placeholder {
    color: var(--text-muted);
  }
  ul {
    padding: 4px;
    overflow-y: auto;
  }
  li {
    padding: 5px 9px;
    cursor: pointer;
    border-radius: var(--radius-sm);
  }
  li[aria-selected="true"] {
    background: color-mix(in oklab, var(--accent) 16%, transparent);
  }
  li span,
  li > code {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  li > span {
    color: var(--text);
  }
  li > code {
    font-size: 11.5px;
    color: var(--text-muted);
  }
  .none {
    color: var(--text-muted);
    cursor: default;
  }
</style>
