<script lang="ts">
/** Back, forward, up, and the folder: crumbs to click or drop on, or a path to type. */
import { ArrowUp, CaretLeft, CaretRight } from "phosphor-svelte";
import { tick } from "svelte";
import { fileDrop } from "$lib/filedrop.svelte";
import IconButton from "$lib/ui/IconButton.svelte";
import { dropAt, filedrag } from "./filedrag.svelte";
import type { Crumb } from "./format";
import type { Pane } from "./pane.svelte";

interface Props {
  pane: Pane;
  crumbs: Crumb[];
  ontyped: (path: string) => unknown;
  /** Accessible name of the path ("Path", "Path on this computer"). */
  label: string;
}

let { pane, crumbs, ontyped, label }: Props = $props();
let typing = $state(false);
let text = $state("");
let trail = $state<HTMLElement>();

function type() {
  if (!pane.cwd) return;
  text = pane.cwd;
  typing = true;
}

function leave() {
  typing = false;
}

function focus(node: HTMLInputElement) {
  node.focus();
  node.select();
}

// A long path shows its end: that is where you are.
$effect(() => {
  void crumbs;
  void tick().then(() => trail?.scrollTo({ left: trail.scrollWidth }));
});

const lit = $derived(filedrag.over ?? (fileDrop.over ? dropAt(fileDrop.x, fileDrop.y) : null));
</script>

<div class="bar">
  <IconButton label="Back" shortcut="Alt+ArrowLeft" size={28} tip="bottom-start" disabled={!pane.canBack} onclick={() => pane.back()}><CaretLeft size={15} /></IconButton>
  <IconButton label="Forward" shortcut="Alt+ArrowRight" size={28} disabled={!pane.canForward} onclick={() => pane.forward()}><CaretRight size={15} /></IconButton>
  <IconButton label="Up one folder" shortcut="Alt+ArrowUp" size={28} disabled={!pane.parent(pane.cwd)} onclick={() => pane.up()}><ArrowUp size={15} /></IconButton>
  {#if typing}
    <form
      class="flex min-w-0 flex-1"
      onsubmit={(e) => {
        e.preventDefault();
        leave();
        void ontyped(text);
      }}
    >
      <input
        use:focus
        class="input path"
        bind:value={text}
        aria-label={label}
        spellcheck="false"
        autocomplete="off"
        onblur={leave}
        onkeydown={(e) => {
          if (e.key !== "Escape") return;
          e.stopPropagation();
          leave();
        }}
      />
    </form>
  {:else}
    <nav class="trail" aria-label={label} bind:this={trail}>
      {#each crumbs as c, i (c.path)}
        {#if i > 0 && !(i === 1 && crumbs[0]?.name === "/")}<CaretRight size={10} class="shrink-0 text-faint" />{/if}
        <button
          type="button"
          class="crumb"
          class:here={i === crumbs.length - 1}
          class:lit={lit?.side === pane.side && lit.dir === c.path && i < crumbs.length - 1}
          data-drop="{pane.side}:{c.path}"
          aria-current={i === crumbs.length - 1 ? "location" : undefined}
          onclick={() => (i === crumbs.length - 1 ? type() : pane.go(c.path))}>{c.name}</button>
      {/each}
      <button type="button" class="rest" tabindex="-1" aria-label="Type a path" title="Type a path" onclick={type}></button>
    </nav>
  {/if}
</div>

<style>
  .bar {
    display: flex;
    flex: 1;
    gap: 2px;
    align-items: center;
    min-width: 0;
  }
  .trail {
    display: flex;
    flex: 1;
    gap: 2px;
    align-items: center;
    min-width: 0;
    height: 32px;
    padding: 0 4px;
    margin-left: 4px;
    overflow-x: auto;
    scrollbar-width: none;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    transition: border-color var(--dur-fast) var(--ease-out);
  }
  .trail:hover {
    border-color: var(--border-control);
  }
  .path {
    height: 32px;
    margin-left: 4px;
    font-family: var(--font-mono);
    font-size: 12px;
  }
  .crumb {
    flex-shrink: 0;
    max-width: 220px;
    height: 22px;
    padding: 0 6px;
    overflow: hidden;
    font-size: 13px;
    color: var(--text-muted);
    text-overflow: ellipsis;
    white-space: nowrap;
    border-radius: var(--radius-sm);
  }
  .crumb:hover {
    color: var(--text);
    background: var(--surface-3);
  }
  .crumb.here {
    font-weight: 500;
    color: var(--text);
  }
  .crumb.lit {
    color: var(--text);
    background: color-mix(in oklab, var(--accent) 30%, transparent);
    outline: 1px solid var(--accent);
  }
  .rest {
    flex: 1;
    min-width: 24px;
    height: 100%;
    cursor: text;
  }
</style>
