<script lang="ts">
/** Split the terminal in front: the same place again, or another one beside it. */
import { SquareSplitHorizontal, SquareSplitVertical } from "$lib/icons";
import Kbd from "$lib/ui/Kbd.svelte";
import Menu from "$lib/ui/Menu.svelte";
import PlaceItems from "./PlaceItems.svelte";
import { sessions } from "./session.svelte";

let open = $state(false);
let dir = $state<"row" | "column">("row");
</script>

<Menu {open} onopenchange={(o) => (open = o)} label="Split" width="280px" floating>
  {#snippet trigger(props)}
    <button type="button" class="round" aria-label="Split" title="Split this terminal" {...props}><SquareSplitHorizontal size={19} /></button>
  {/snippet}
  <button type="button" role="menuitem" class="menu-item" onpointerenter={() => (dir = "row")} onfocus={() => (dir = "row")} onclick={() => sessions.split("row")}>
    <SquareSplitHorizontal size={18} class="text-muted" /><span class="flex-1">Split right</span><Kbd keys="Ctrl+Shift+D" />
  </button>
  <button type="button" role="menuitem" class="menu-item" onpointerenter={() => (dir = "column")} onfocus={() => (dir = "column")} onclick={() => sessions.split("column")}>
    <SquareSplitVertical size={18} class="text-muted" /><span class="flex-1">Split down</span><Kbd keys="Ctrl+Shift+E" />
  </button>
  <hr class="menu-sep" />
  <p class="menu-note">Or open one {dir === "row" ? "to the right" : "below"}:</p>
  <PlaceItems onpick={(p) => sessions.split(dir, p.target)} />
</Menu>
