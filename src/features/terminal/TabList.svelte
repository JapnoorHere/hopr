<script lang="ts">
/** Every tab by name, for when they no longer all fit in the strip. */
import { CaretDown, ListBullets } from "phosphor-svelte";
import { shell } from "$features/shell/shell.state.svelte";
import Menu from "$lib/ui/Menu.svelte";
import StateDot from "./StateDot.svelte";
import { sessions } from "./session.svelte";
import { describeState } from "./state";

let open = $state(false);
</script>

<Menu {open} onopenchange={(o) => (open = o)} label="All tabs" align="start" width="280px" floating>
  {#snippet trigger(props)}
    <button type="button" class="all" aria-label="All tabs ({sessions.tabs.length})" title="All tabs" {...props}>
      <span class="tabular">{sessions.tabs.length}</span><CaretDown size={10} />
    </button>
  {/snippet}
  {#each sessions.tabs as tab (tab.key)}
    {@const s = sessions.session(tab.focused)}
    {@const info = s ? describeState(s.state) : null}
    <button
      type="button"
      role="menuitem"
      class="menu-item"
      aria-current={tab.key === sessions.activeKey ? "true" : undefined}
      onclick={() => (shell.leavePage(), sessions.activate(tab.key))}
    >
      {#if info}<StateDot tone={info.tone} label={info.label} />{:else}<ListBullets size={14} class="text-muted" />{/if}
      <span class="min-w-0 flex-1 truncate" class:font-semibold={tab.key === sessions.activeKey}>{sessions.nameOf(tab)}</span>
    </button>
  {/each}
</Menu>

<style>
  .all {
    display: flex;
    align-items: center;
    gap: 3px;
    height: 28px;
    padding: 0 7px;
    font-size: 12px;
    color: var(--text-muted);
    border-radius: var(--radius-sm);
  }
  .all:hover,
  .all[aria-expanded="true"] {
    color: var(--text);
    background: var(--surface-3);
  }
</style>
