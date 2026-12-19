<script lang="ts">
/** What can be done with the ticked hosts: a bar that floats over the bottom of the list. */
import { Check, DotsThree, FolderSimple, Tag, TerminalWindow, Trash, X } from "phosphor-svelte";
import type { SvelteSet } from "svelte/reactivity";
import { grouprun } from "$features/grouprun/grouprun.svelte";
import type { BulkEdit, Environment, Host } from "$lib/ipc";
import { rise, sink } from "$lib/motion";
import IconButton from "$lib/ui/IconButton.svelte";
import Menu from "$lib/ui/Menu.svelte";
import { toast } from "$lib/ui/toast.svelte";
import { ENVIRONMENTS } from "./filter";
import { library, NO_CHANGE } from "./library.svelte";

interface Props {
  selected: SvelteSet<string>;
  onexport: (ids: string[]) => void;
}

/** Past this many, "Connect all" asks once more. */
const MANY = 8;

let { selected, onexport }: Props = $props();
let menu = $state<"move" | "tag" | "more" | null>(null);
let tag = $state("");
let sure = $state(false);
const hosts = $derived([...selected].map((id) => library.host(id)).filter((h): h is Host => !!h));
const tags = $derived([...new Set(library.hosts.flatMap((h) => h.tags))].sort());
const everyHas = (t: string) => hosts.length > 0 && hosts.every((h) => h.tags.includes(t));

const toggle = (id: typeof menu) => (open: boolean) => (menu = open ? id : null);

async function bulk(edit: Partial<BulkEdit>, done: string) {
  const res = await library.bulkEdit({ ...NO_CHANGE, ids: [...selected], ...edit });
  if (!res.ok) toast.error(res.error.message);
  else toast.success(`${done} on ${res.data} host${res.data === 1 ? "" : "s"}`);
}

function connectAll() {
  if (hosts.length > MANY && !sure) {
    sure = true;
    setTimeout(() => (sure = false), 4000);
    return;
  }
  const list = hosts;
  selected.clear();
  for (const h of list) library.connect(h);
}

function addTag(e: SubmitEvent) {
  e.preventDefault();
  const add = tag
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  if (!add.length) return;
  tag = "";
  menu = null;
  void bulk({ addTags: add }, `Added ${add.join(", ")}`);
}

async function remove() {
  const ids = [...selected];
  selected.clear();
  const res = await library.remove(ids);
  if (!res.ok) toast.error(res.error.message);
}
</script>

<div class="bulk" role="toolbar" aria-label="Selected hosts" in:rise={{ y: 12 }} out:sink={{ y: 12 }}>
  <span class="n">{selected.size} selected</span>
  <button type="button" class="btn-primary" onclick={connectAll}>
    <TerminalWindow size={14} />{sure ? `Open ${hosts.length} tabs?` : "Connect all"}
  </button>
  <button type="button" class="btn-ghost wide" onclick={() => grouprun.show(hosts.filter((h) => h.protocol === "ssh").map((h) => h.id))}>
    Run a command
  </button>
  <Menu label="Move to group" floating align="start" open={menu === "move"} onopenchange={toggle("move")}>
    {#snippet trigger(props)}
      <button type="button" class="btn-ghost" {...props}><FolderSimple size={14} />Move</button>
    {/snippet}
    {#each library.groups as g (g.id)}
      <button type="button" role="menuitem" class="menu-item" onclick={() => library.moveTo([...selected], g.id)}>{g.name}</button>
    {/each}
    {#if library.groups.length}<hr class="menu-sep" />{/if}
    <button type="button" role="menuitem" class="menu-item" onclick={() => library.moveTo([...selected], null)}>No group</button>
  </Menu>
  <Menu label="Tags" floating align="start" width="220px" open={menu === "tag"} onopenchange={toggle("tag")}>
    {#snippet trigger(props)}
      <button type="button" class="btn-ghost" {...props}><Tag size={14} />Tag</button>
    {/snippet}
    <form class="p-1" onsubmit={addTag}>
      <input
        class="input"
        bind:value={tag}
        placeholder="New tag, then Enter"
        aria-label="New tag"
        spellcheck="false"
        data-first
        onkeydown={(e) => {
          if (e.key !== "ArrowDown") e.stopPropagation();
        }}
      />
    </form>
    <div class="tag-list">
      {#each tags as t (t)}
        {@const on = everyHas(t)}
        <button
          type="button"
          role="menuitem"
          class="menu-item w-full"
          onclick={() => bulk(on ? { removeTags: [t] } : { addTags: [t] }, on ? `Removed ${t}` : `Added ${t}`)}
        >
          <span class="tick">{#if on}<Check size={13} weight="bold" />{/if}</span>{t}
        </button>
      {/each}
    </div>
  </Menu>
  <Menu label="More" floating open={menu === "more"} onopenchange={toggle("more")}>
    {#snippet trigger(props)}
      <button type="button" class="btn-ghost dots" aria-label="More for the selected hosts" {...props}>
        <DotsThree size={17} weight="bold" />
      </button>
    {/snippet}
    <p class="menu-head">Environment</p>
    {#each Object.entries(ENVIRONMENTS) as [id, label] (id)}
      <button type="button" role="menuitem" class="menu-item" onclick={() => bulk({ environment: id as Environment }, `Set ${label}`)}>{label}</button>
    {/each}
    <hr class="menu-sep" />
    <button type="button" role="menuitem" class="menu-item" onclick={() => bulk({ favorite: true }, "Added to Favourites")}>Add to Favourites</button>
    <button type="button" role="menuitem" class="menu-item" onclick={() => bulk({ favorite: false }, "Removed from Favourites")}>Remove from Favourites</button>
    <button type="button" role="menuitem" class="menu-item" onclick={() => onexport([...selected])}>Export as SSH config</button>
  </Menu>
  <button type="button" class="btn-danger" onclick={remove}><Trash size={14} />Delete</button>
  <IconButton label="Clear selection" shortcut="Esc" tip="top" onclick={() => selected.clear()}><X size={15} /></IconButton>
</div>

<style>
  .bulk {
    position: absolute;
    bottom: 16px;
    left: 50%;
    z-index: 20;
    display: flex;
    align-items: center;
    gap: 6px;
    max-width: calc(100% - 24px);
    padding: 8px;
    background: var(--surface-3);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-pop);
    translate: -50% 0;
  }
  .n {
    padding: 0 8px;
    font-size: 13px;
    font-weight: 500;
    color: var(--text);
    white-space: nowrap;
  }
  .dots {
    width: 32px;
    padding: 0;
  }
  .tag-list {
    max-height: 220px;
    overflow-y: auto;
  }
  .tick {
    display: grid;
    width: 14px;
  }
  @container hosts (max-width: 680px) {
    .wide {
      display: none;
    }
  }
</style>
