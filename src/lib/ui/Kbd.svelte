<script lang="ts">
import { formatShortcut, ownKeys } from "$lib/platform";

interface Props {
  /** A built-in shortcut in its Windows form; shown the way this system has it. */
  keys: string;
  /** `keys` is what is really set (someone may have chosen it): only spell it. */
  exact?: boolean;
}

let { keys, exact = false }: Props = $props();
</script>

<kbd>{formatShortcut(exact ? keys : ownKeys(keys))}</kbd>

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
