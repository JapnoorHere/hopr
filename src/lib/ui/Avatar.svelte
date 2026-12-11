<script lang="ts">
/** A name's picture, with room for a small mark in its corner. */
import type { Snippet } from "svelte";
import { initials } from "./avatar";

interface Props {
  name: string;
  size?: number;
  /** In place of the initials. */
  icon?: Snippet;
  /** In the corner: how it is doing. */
  mark?: Snippet;
}

let { name, size = 28, icon, mark }: Props = $props();
</script>

<span class="avatar" style:--av-size="{size}px" aria-hidden={mark ? undefined : "true"}>
  {#if icon}{@render icon()}{:else}<span aria-hidden="true">{initials(name)}</span>{/if}
  {@render mark?.()}
</span>
