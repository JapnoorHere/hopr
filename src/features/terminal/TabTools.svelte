<script lang="ts">
/** Beside the tabs along the top: open a new one, on Home or straight on a shell or server. */
import type { Snippet } from "svelte";
import { shell } from "$features/shell/shell.state.svelte";
import { openTab } from "$features/workspace/commands";
import { CaretDown, House, Plus } from "$lib/icons";
import IconButton from "$lib/ui/IconButton.svelte";
import Kbd from "$lib/ui/Kbd.svelte";
import Menu from "$lib/ui/Menu.svelte";
import PlaceItems from "./PlaceItems.svelte";
import SplitMenu from "./SplitMenu.svelte";
import { sessions } from "./session.svelte";

/** `newTab` replaces the new-tab button (the quick terminal opens shells, not Home). */
let { newTab }: { newTab?: Snippet } = $props();
let opening = $state(false);

function home() {
  shell.leavePage();
  openTab();
}
</script>

<div class="flex shrink-0 items-center gap-0.5 pl-1">
  {#if newTab}
    {@render newTab()}
    {#if sessions.active && !shell.page}<SplitMenu />{/if}
  {:else}
    <IconButton label="New tab" shortcut="Ctrl+Shift+T" size={36} tip="bottom-start" onclick={home}><Plus size={18} /></IconButton>
    <Menu open={opening} onopenchange={(o) => (opening = o)} label="Open in a new tab" align="start" width="280px" floating>
      {#snippet trigger(props)}
        <button type="button" class="round more" aria-label="Open in a new tab" title="Shells and recent servers" {...props}><CaretDown size={16} /></button>
      {/snippet}
      <button type="button" role="menuitem" class="menu-item" onclick={home}>
        <House size={18} class="text-muted" /><span class="flex-1">Home</span><Kbd keys="Ctrl+Shift+T" />
      </button>
      <PlaceItems onpick={(p) => (shell.leavePage(), sessions.open(p.target, null, false))} />
    </Menu>
  {/if}
</div>

<style>
  .more {
    width: 28px;
    height: 36px;
  }
</style>
