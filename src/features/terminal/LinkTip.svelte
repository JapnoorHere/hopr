<script lang="ts">
/** Where the link under the pointer goes, and how to open it. */
import { isMac } from "$lib/platform";

let { uri, x, y }: { uri: string; x: number; y: number } = $props();
</script>

<div class="link-tip" style:left="{x}px" style:top="{y}px" role="tooltip">
  <span class="truncate font-mono text-xs text-fg">{uri}</span>
  <span class="shrink-0 text-xs text-muted">{isMac ? "⌘" : "Ctrl"}+click to open</span>
</div>

<style>
  .link-tip {
    position: absolute;
    z-index: 8;
    display: flex;
    gap: 10px;
    max-width: min(560px, 90%);
    padding: 5px 10px;
    pointer-events: none;
    background: var(--surface-3);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-sm);
    box-shadow: var(--shadow-pop);
    transform: translate(min(0px, -8px), 18px);
  }
</style>
