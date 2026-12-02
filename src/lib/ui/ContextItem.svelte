<script lang="ts">
/** One line of a ContextMenu: icon, words, shortcut. */
import type { Component } from "svelte";
import type { IconProps } from "$lib/icons";
import { formatShortcut } from "$lib/platform";

interface Props {
  label: string;
  icon?: Component<IconProps>;
  /** "Ctrl+Shift+C" form. */
  keys?: string;
  danger?: boolean;
  disabled?: boolean;
  onselect: () => unknown;
}

let { label, icon: Icon, keys = "", danger = false, disabled = false, onselect }: Props = $props();
</script>

<button type="button" role="menuitem" class="menu-item" class:danger {disabled} onclick={() => void onselect()}>
  <span class="icon">{#if Icon}<Icon size={20} />{/if}</span>
  <span class="min-w-0 flex-1 truncate">{label}</span>
  {#if keys}<span class="shrink-0 text-sm text-muted">{formatShortcut(keys)}</span>{/if}
</button>

<style>
  .icon {
    display: grid;
    flex-shrink: 0;
    width: 18px;
    place-items: center;
    color: var(--text-muted);
  }
  .danger .icon {
    color: inherit;
  }
</style>
