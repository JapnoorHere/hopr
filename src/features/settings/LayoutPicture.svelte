<script lang="ts">
/** A saved tab as a tiny picture of its splits. */
import type { Layout } from "$features/workspace/layout";
import Self from "./LayoutPicture.svelte";

let { layout }: { layout: Layout<number> } = $props();
</script>

{#if layout.kind === "pane"}
  <i></i>
{:else}
  <span class={layout.dir}>
    <span style:flex={layout.ratio}><Self layout={layout.a} /></span>
    <span style:flex={1 - layout.ratio}><Self layout={layout.b} /></span>
  </span>
{/if}

<style>
  i,
  span {
    display: flex;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
  }
  .row,
  .column {
    gap: 2px;
  }
  .column {
    flex-direction: column;
  }
  i {
    background: color-mix(in oklab, var(--text-faint) 40%, var(--surface-3));
    border-radius: 2px;
  }
</style>
