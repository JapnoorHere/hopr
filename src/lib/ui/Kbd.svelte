<script lang="ts">
import { formatShortcut } from "$lib/platform";

let { keys }: { keys: string } = $props();
</script>

<kbd>{formatShortcut(keys)}</kbd>

<style>
  kbd {
    flex-shrink: 0;
    padding: 0 6px;
    font-family: var(--font-ui);
    font-size: 14px;
    line-height: 22px;
    white-space: nowrap;
    color: var(--text-muted);
    background: var(--surface-2);
    border-radius: 7px;
  }
  /* In menus the words are enough. */
  :global(.menu-item) > kbd {
    padding: 0;
    background: none;
  }
</style>
