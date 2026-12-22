<script lang="ts" module>
export interface Line {
  id: string;
  /** The command, or the name of what it is. */
  title: string;
  /** Second line: the command itself, or where it ran. */
  detail: string;
  /** The title is a command. */
  code?: boolean;
}

/** Where the cursor is inside a pane, and how large the pane is. */
export interface Place {
  at: { x: number; y: number; line: number };
  box: { width: number; height: number };
}
</script>

<script lang="ts">
/** A short list at the cursor of a terminal: type to find a line, Enter to use it. */
import type { Snippet as Render } from "svelte";
import { rise } from "$lib/motion";

interface Props {
  label: string;
  placeholder: string;
  place: Place;
  lines: Line[];
  /** Shown when there is nothing to pick. */
  empty: string;
  query: string;
  onquery: (q: string) => void;
  /** `strong`: chosen with Shift+Enter. */
  onpick: (id: string, strong: boolean) => void;
  oncancel: () => void;
  detail?: Render<[Line]>;
  footer?: Render;
}

let { label, placeholder, place, lines, empty, query, onquery, onpick, oncancel, detail, footer }: Props =
  $props();

const HEIGHT = 300;
const uid = $props.id();

let index = $state(0);
let input = $state<HTMLInputElement>();
let list = $state<HTMLElement>();

const { at, box } = $derived(place);
const chosen = $derived(lines[Math.min(index, lines.length - 1)]);
const width = $derived(Math.min(420, box.width - 16));
const above = $derived(at.y + at.line + HEIGHT > box.height && at.y > box.height / 2);

$effect(() => input?.focus());
$effect(() => {
  list?.children[index]?.scrollIntoView({ block: "nearest" });
});

function onkeydown(e: KeyboardEvent) {
  const n = lines.length;
  if (e.key === "ArrowDown" && n) index = (index + 1) % n;
  else if (e.key === "ArrowUp" && n) index = (index + n - 1) % n;
  else if (e.key === "Enter" || e.key === "Tab") {
    if (chosen) onpick(chosen.id, e.shiftKey && e.key === "Enter");
  } else if (e.key === "Escape" || (e.key === "Backspace" && !query)) oncancel();
  else return;
  e.preventDefault();
  e.stopPropagation();
}
</script>

<div
  class="picker"
  role="dialog"
  aria-label={label}
  style:width="{width}px"
  style:left="{Math.max(8, Math.min(at.x, box.width - width - 8))}px"
  style:top={above ? undefined : `${at.y + at.line + 4}px`}
  style:bottom={above ? `${box.height - at.y + 4}px` : undefined}
  in:rise={{ y: above ? 4 : -4, duration: 100 }}
>
  <input
    bind:this={input}
    value={query}
    {placeholder}
    role="combobox"
    aria-label={placeholder}
    aria-expanded="true"
    aria-controls="{uid}-list"
    aria-activedescendant={chosen && `${uid}-${chosen.id}`}
    spellcheck="false"
    oninput={(e) => {
      index = 0;
      onquery(e.currentTarget.value);
    }}
    onblur={oncancel}
    {onkeydown}
  />
  <ul id="{uid}-list" role="listbox" aria-label={label} bind:this={list}>
    {#each lines as l, i (l.id)}
      <!-- svelte-ignore a11y_click_events_have_key_events -->
      <li
        id="{uid}-{l.id}"
        role="option"
        aria-selected={l === chosen}
        onpointermove={() => (index = i)}
        onpointerdown={(e) => e.preventDefault()}
        onclick={() => onpick(l.id, false)}
      >
        <span class:code={l.code}>{l.title}</span>
        <small class:code={!l.code}>{#if detail}{@render detail(l)}{:else}{l.detail}{/if}</small>
      </li>
    {:else}
      <li class="none">{empty}</li>
    {/each}
  </ul>
  {#if footer}<footer>{@render footer()}</footer>{/if}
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
  li small {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  li span {
    color: var(--text);
  }
  li small {
    font-size: 11.5px;
    color: var(--text-muted);
  }
  .code {
    font-family: var(--font-mono);
  }
  .none {
    color: var(--text-muted);
    cursor: default;
  }
  footer {
    display: flex;
    gap: 14px;
    padding: 6px 12px;
    font-size: 11.5px;
    color: var(--text-muted);
    border-top: 1px solid var(--border);
  }
</style>
