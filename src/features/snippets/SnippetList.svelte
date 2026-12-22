<script lang="ts">
/** The library: search, tags, folders that fold, and a way to run each snippet at once. */
import { CaretDown, MagnifyingGlass, Play } from "phosphor-svelte";
import type { Snippet } from "$lib/ipc";
import { expand } from "$lib/motion";
import CommandText from "./CommandText.svelte";
import { snippets } from "./snippets.svelte";

interface Props {
  selected: string | null;
  onselect: (id: string) => void;
}

let { selected, onselect }: Props = $props();

let tag = $state<string | null>(null);
let folded = $state<string[]>([]);

const tags = $derived([...new Set(snippets.list.flatMap((s) => s.tags))].sort().slice(0, 12));
const groups = $derived.by(() => {
  const by = new Map<string, Snippet[]>();
  for (const s of snippets.shown) {
    if (tag && tags.includes(tag) && !s.tags.includes(tag)) continue;
    by.set(s.folder, [...(by.get(s.folder) ?? []), s]);
  }
  return [...by.entries()].sort(([a], [b]) => a.localeCompare(b));
});

function onkeydown(e: KeyboardEvent) {
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  const rows = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>(".pick")];
  const at = rows.indexOf(document.activeElement as HTMLElement);
  const next = rows[at === -1 ? 0 : at + (e.key === "ArrowDown" ? 1 : -1)];
  if (!next) return;
  e.preventDefault();
  next.focus();
}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="library" {onkeydown}>
  <label class="search">
    <MagnifyingGlass size={15} />
    <input type="search" class="input" bind:value={snippets.query} placeholder="Search snippets" aria-label="Search snippets" />
  </label>
  {#if tags.length}
    <div class="tags" role="group" aria-label="Tags">
      {#each tags as t (t)}
        <button type="button" aria-pressed={tag === t} onclick={() => (tag = tag === t ? null : t)}>{t}</button>
      {/each}
    </div>
  {/if}
  <div class="scroll">
    {#if snippets.drafts.new}
      <button type="button" class="pick fresh" class:on={selected === "new"} onclick={() => onselect("new")}>
        <span class="name">{snippets.drafts.new.name || "New snippet"}</span>
        <span class="unsaved">Not saved</span>
      </button>
    {/if}
    {#each groups as [dir, list] (dir)}
      <section aria-label={dir || "No folder"}>
        {#if dir}
          <button type="button" class="folder" aria-expanded={!folded.includes(dir)} onclick={() => (folded = folded.includes(dir) ? folded.filter((f) => f !== dir) : [...folded, dir])}>
            <span class="caret" class:shut={folded.includes(dir)}><CaretDown size={11} weight="bold" /></span>
            {dir.replaceAll("/", " / ")} <span class="count tabular">{list.length}</span>
          </button>
        {/if}
        {#if !folded.includes(dir)}
          <div transition:expand={{ duration: 140 }}>
            {#each list as s (s.id)}
              <div class="row" class:on={selected === s.id} data-snippet={s.name}>
                <button type="button" class="pick" aria-current={selected === s.id} onclick={() => onselect(s.id)}>
                  <span class="name">{s.name}{#if snippets.drafts[s.id]}<span class="unsaved">Not saved</span>{/if}</span>
                  <code><CommandText body={s.body.split("\n")[0] ?? ""} /></code>
                </button>
                <button type="button" class="go" aria-label="Run {s.name}" title="Run in the terminal" onclick={() => snippets.run(s)}><Play size={13} weight="fill" /></button>
              </div>
            {/each}
          </div>
        {/if}
      </section>
    {:else}
      {#if snippets.list.length}
        <p class="none">No snippet matches.
          <button type="button" class="link" onclick={() => ((snippets.query = ""), (tag = null))}>Show all</button>
        </p>
      {/if}
    {/each}
  </div>
</div>

<style>
  .library {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
    min-height: 0;
  }
  .search {
    position: relative;
    display: block;
    color: var(--text-muted);
  }
  .search :global(svg) {
    position: absolute;
    top: 50%;
    left: 10px;
    translate: 0 -50%;
  }
  .search input {
    width: 100%;
    padding-left: 32px;
  }
  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }
  .tags button {
    height: 24px;
    padding: 0 9px;
    font-size: 12px;
    color: var(--text-muted);
    border: 1px solid var(--border);
    border-radius: 999px;
  }
  .tags button:hover {
    color: var(--text);
    background: var(--surface-2);
  }
  .tags button[aria-pressed="true"] {
    color: var(--text);
    background: color-mix(in oklab, var(--accent) 14%, transparent);
    border-color: var(--accent);
  }
  .scroll {
    flex: 1;
    min-height: 0;
    padding: 2px;
    margin: -2px;
    overflow-y: auto;
  }
  .folder {
    display: flex;
    gap: 6px;
    align-items: center;
    width: 100%;
    height: 30px;
    padding: 0 6px;
    margin-top: 4px;
    font-size: 12px;
    font-weight: 500;
    color: var(--text-muted);
    border-radius: var(--radius-sm);
  }
  .folder:hover {
    color: var(--text);
  }
  .caret {
    transition: rotate var(--dur-fast) var(--ease-out);
  }
  .caret.shut {
    rotate: -90deg;
  }
  .count {
    font-weight: 400;
  }
  .row {
    position: relative;
    border-radius: var(--radius-sm);
  }
  .pick {
    display: block;
    width: 100%;
    min-height: 48px;
    padding: 6px 44px 6px 10px;
    text-align: left;
    border-radius: var(--radius-sm);
  }
  .row:hover,
  .fresh:hover {
    background: var(--surface-2);
  }
  .row.on,
  .fresh.on {
    background: color-mix(in oklab, var(--accent) 13%, transparent);
  }
  .name,
  code {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .name {
    font-size: 13px;
    color: var(--text);
  }
  code {
    font-size: 11.5px;
    color: var(--text-muted);
  }
  .unsaved {
    margin-left: 8px;
    font-size: 11px;
    color: var(--warning);
  }
  .fresh .unsaved {
    margin: 0;
  }
  .go {
    position: absolute;
    top: 50%;
    right: 8px;
    display: grid;
    width: 28px;
    height: 28px;
    color: var(--accent);
    border-radius: 50%;
    opacity: 0;
    translate: 0 -50%;
    place-items: center;
  }
  .row:hover .go,
  .row.on .go,
  .go:focus-visible {
    opacity: 1;
  }
  .go:hover {
    background: color-mix(in oklab, var(--accent) 18%, transparent);
  }
  .none {
    padding: 12px 10px;
  }
  .link {
    color: var(--accent);
  }
</style>
