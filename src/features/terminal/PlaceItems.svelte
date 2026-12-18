<script lang="ts">
/** Menu items for this computer's shells and recent hosts ("New tab" and "Split" menus). */
import { HardDrives, TerminalWindow } from "phosphor-svelte";
import { vault } from "$features/vault/vault.svelte";
import { isQuickWindow } from "$lib/window";
import { type Place, places } from "./targets";

let { onpick }: { onpick: (p: Place) => void } = $props();
let list = $state<Place[]>([]);
$effect(() => {
  void places(!isQuickWindow && vault.unlocked).then((l) => {
    list = l;
  });
});
</script>

{#each ["shell", "host"] as const as group (group)}
  {@const items = list.filter((p) => p.group === group)}
  {#if items.length}
    <p class="menu-head">{group === "shell" ? "This computer" : "Recent hosts"}</p>
    {#each items as p (p.id)}
      <button type="button" role="menuitem" class="menu-item" onclick={() => onpick(p)}>
        {#if group === "shell"}<TerminalWindow size={15} class="text-muted" />{:else}<HardDrives size={15} class="text-muted" />{/if}
        <span class="min-w-0 flex-1 truncate">{p.label}</span>
      </button>
    {/each}
  {/if}
{/each}
