<script lang="ts">
/** The snippet library with its editor beside it (or in its place, where there is no room). */

import { untrack } from "svelte";
import PagePanel from "$features/shell/PagePanel.svelte";
import { prefs } from "$features/terminal/prefs.svelte";
import { ArrowLeft, Plus } from "$lib/icons";
import Kbd from "$lib/ui/Kbd.svelte";
import Segmented from "$lib/ui/Segmented.svelte";
import { EXAMPLES } from "./examples";
import SecretsPane from "./SecretsPane.svelte";
import SnippetEditor from "./SnippetEditor.svelte";
import SnippetList from "./SnippetList.svelte";
import { snippets } from "./snippets.svelte";

let view = $state<"snippets" | "secrets">("snippets");
let width = $state(0);
const roomy = $derived(width >= 680);
const known = $derived(
  snippets.editing === "new"
    ? !!snippets.drafts.new
    : snippets.list.some((s) => s.id === snippets.editing),
);
/** Beside the list there is always one open: the chosen one, else the first. */
const current = $derived(known ? snippets.editing : roomy ? (snippets.shown[0]?.id ?? null) : null);

$effect(() => {
  untrack(() => void snippets.refresh());
});
// "Save as snippet" from somewhere else shows its editor.
$effect(() => {
  if (snippets.editing === "new") view = "snippets";
});
</script>

<PagePanel title="Saved commands" about="Commands you use often, with blanks to fill in." wide>
  {#snippet actions()}
    <Segmented label="Show" compact options={[{ id: "snippets", label: "Saved commands" }, { id: "secrets", label: "Secrets" }]} value={view} onchange={(v) => (view = v)} />
    <button type="button" class="btn-primary" onclick={() => snippets.newFrom("")}><Plus size={18} /> New command</button>
  {/snippet}

  <div class="snippets" bind:clientWidth={width}>
    {#if view === "secrets"}
      <div class="scrolls"><SecretsPane /></div>
    {:else if snippets.loaded && !snippets.list.length && !snippets.drafts.new}
      <div class="scrolls">
        <p>Save the commands you type often. Blanks such as <code>{"{{service}}"}</code> are asked for when you run them.</p>
        <ul class="examples">
          {#each EXAMPLES as x (x.name)}
            <li>
              <div><b>{x.name}</b><code>{x.body}</code></div>
              <button type="button" class="btn-ghost" onclick={() => snippets.add([x])}>Add</button>
            </li>
          {/each}
        </ul>
        <button type="button" class="btn-secondary" onclick={() => snippets.add(EXAMPLES)}>Add all {EXAMPLES.length}</button>
      </div>
    {:else}
      <div class="split" class:roomy>
        {#if roomy || !current}
          <div class="left">
            <SnippetList selected={current} onselect={(id) => (snippets.editing = id)} />
            {#if prefs.current.snippetKeys}<p class="tip">Type <Kbd keys=";;" /> on an empty line of a terminal to pick one.</p>{/if}
          </div>
        {/if}
        {#if current}
          <div class="scrolls right">
            {#if !roomy}
              <button type="button" class="back" onclick={() => (snippets.editing = null)}><ArrowLeft size={18} /> All saved commands</button>
            {/if}
            {#key current}<SnippetEditor id={current} onsecrets={() => (view = "secrets")} />{/key}
          </div>
        {/if}
      </div>
    {/if}
  </div>
</PagePanel>

<style>
  .snippets {
    height: 100%;
    min-height: 0;
    font-size: 14px;
    color: var(--text-muted);
  }
  .split {
    display: grid;
    grid-template-rows: minmax(0, 1fr);
    grid-template-columns: minmax(0, 1fr);
    height: 100%;
  }
  .split.roomy {
    grid-template-columns: clamp(240px, 32%, 340px) minmax(0, 1fr);
  }
  .left {
    display: flex;
    flex-direction: column;
    min-height: 0;
    padding-bottom: 12px;
  }
  .left :global(.library) {
    flex: 1;
  }
  .roomy .left {
    padding-right: 16px;
    border-right: 1px solid var(--border);
  }
  .tip {
    padding-top: 10px;
    font-size: 14px;
  }
  .scrolls {
    height: 100%;
    min-height: 0;
    padding: 2px 2px 20px;
    overflow-y: auto;
  }
  .roomy .right {
    padding-left: 24px;
  }
  .back {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    height: 36px;
    margin-bottom: 8px;
    color: var(--text-muted);
  }
  .back:hover {
    color: var(--text);
  }
  .examples {
    max-width: 680px;
    margin: 14px 0;
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  .examples li {
    display: flex;
    gap: 12px;
    align-items: center;
    padding: 10px 10px 10px 14px;
  }
  .examples li + li {
    border-top: 1px solid var(--border);
  }
  .examples div {
    flex: 1;
    min-width: 0;
  }
  .examples b {
    display: block;
    font-weight: 500;
    color: var(--text);
  }
  .examples code {
    display: block;
    overflow: hidden;
    font-size: 14px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
