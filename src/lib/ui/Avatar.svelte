<script lang="ts">
/** A name's picture, with room for a small mark in its corner. */
import type { Snippet } from "svelte";
import { hueOf, initials } from "./avatar";

interface Props {
  name: string;
  /** Things with the same seed share a colour. None: grey. */
  seed?: string | null;
  size?: number;
  /** In place of the initials. */
  icon?: Snippet;
  /** In the corner: how it is doing. */
  mark?: Snippet;
}

let { name, seed = null, size = 28, icon, mark }: Props = $props();
</script>

<span class="avatar" class:plain={!seed} style:--av-size="{size}px" style:--av-hue={seed ? hueOf(seed) : 0} aria-hidden={mark ? undefined : "true"}>
  {#if icon}{@render icon()}{:else}<span aria-hidden="true">{initials(name)}</span>{/if}
  {@render mark?.()}
</span>
