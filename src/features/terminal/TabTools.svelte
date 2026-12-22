<script lang="ts">
/** Beside the tabs: open a new one (Hosts, or straight to a shell or recent host), and split
 *  the terminal in front. */
import {
  CaretDown,
  HardDrives,
  Plus,
  SquareSplitHorizontal,
  SquareSplitVertical,
} from "phosphor-svelte";
import type { Snippet } from "svelte";
import { shell } from "$features/shell/shell.state.svelte";
import { openTab } from "$features/workspace/commands";
import IconButton from "$lib/ui/IconButton.svelte";
import Kbd from "$lib/ui/Kbd.svelte";
import Menu from "$lib/ui/Menu.svelte";
import PlaceItems from "./PlaceItems.svelte";
import { sessions } from "./session.svelte";

/** `newTab` replaces the new-tab button (the quick terminal opens shells, not Hosts). */
let { newTab }: { newTab?: Snippet } = $props();
let opening = $state(false);
let splitting = $state(false);
let dir = $state<"row" | "column">("row");

function home() {
  shell.leavePage();
  openTab();
}
</script>

<div class="flex shrink-0 items-center pl-1">
  {#if newTab}
    {@render newTab()}
  {:else}
    <IconButton label="New tab" shortcut="Ctrl+Shift+T" size={28} tip="bottom-start" onclick={home}>
      <Plus size={15} />
    </IconButton>
    <Menu open={opening} onopenchange={(o) => (opening = o)} label="Open in a new tab" align="start" width="240px" floating>
      {#snippet trigger(props)}
        <button type="button" class="caret" aria-label="Open in a new tab" title="Shells and recent hosts" {...props}>
          <CaretDown size={11} />
        </button>
      {/snippet}
      <button type="button" role="menuitem" class="menu-item" onclick={home}>
        <HardDrives size={15} class="text-muted" /><span class="flex-1">All hosts</span><Kbd keys="Ctrl+Shift+T" />
      </button>
      <PlaceItems onpick={(p) => (shell.leavePage(), sessions.open(p.target, null, false))} />
    </Menu>
  {/if}
  {#if sessions.active && !shell.page}
    <Menu open={splitting} onopenchange={(o) => (splitting = o)} label="Split" align="start" width="240px" floating>
      {#snippet trigger(props)}
        <button type="button" class="split" aria-label="Split" title="Split this terminal" {...props}>
          <SquareSplitHorizontal size={15} /><CaretDown size={10} />
        </button>
      {/snippet}
      <button type="button" role="menuitem" class="menu-item" onpointerenter={() => (dir = "row")} onfocus={() => (dir = "row")} onclick={() => sessions.split("row")}>
        <SquareSplitHorizontal size={15} class="text-muted" /><span class="flex-1">Split right</span><Kbd keys="Ctrl+Shift+D" />
      </button>
      <button type="button" role="menuitem" class="menu-item" onpointerenter={() => (dir = "column")} onfocus={() => (dir = "column")} onclick={() => sessions.split("column")}>
        <SquareSplitVertical size={15} class="text-muted" /><span class="flex-1">Split down</span><Kbd keys="Ctrl+Shift+E" />
      </button>
      <hr class="menu-sep" />
      <p class="menu-note">Or open beside this one ({dir === "row" ? "right" : "down"}):</p>
      <PlaceItems onpick={(p) => sessions.split(dir, p.target)} />
    </Menu>
  {/if}
</div>

<style>
  .caret,
  .split {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 3px;
    height: 28px;
    color: var(--text-muted);
    border-radius: var(--radius-sm);
  }
  .caret {
    width: 18px;
  }
  .split {
    margin-left: 4px;
    padding: 0 6px;
  }
  .caret:hover,
  .split:hover,
  .caret[aria-expanded="true"],
  .split[aria-expanded="true"] {
    color: var(--text);
    background: var(--surface-3);
  }
</style>
