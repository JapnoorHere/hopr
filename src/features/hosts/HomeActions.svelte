<script lang="ts">
/** The other things people come to Home for, one click away. What doesn't fit is under "More". */
import { grouprun } from "$features/grouprun/grouprun.svelte";
import { shell } from "$features/shell/shell.state.svelte";
import { openLocalShell } from "$features/workspace/commands";
import { ArrowsLeftRight, DotsThree, Play, TerminalWindow, UploadSimple } from "$lib/icons";
import ContextItem from "$lib/ui/ContextItem.svelte";
import Menu from "$lib/ui/Menu.svelte";

/** `at`: the narrowest list it still has a button in. */
const ACTIONS = [
  {
    label: "Terminal on this computer",
    icon: TerminalWindow,
    at: "",
    go: () => void openLocalShell(),
  },
  { label: "Send files", icon: UploadSimple, at: "at-440", go: () => shell.openPage("files") },
  { label: "Run on several servers", icon: Play, at: "at-660", go: () => grouprun.show() },
  {
    label: "Open a tunnel",
    icon: ArrowsLeftRight,
    at: "at-760",
    go: () => shell.openPage("tunnels"),
  },
];
let more = $state(false);
</script>

<div class="actions">
  {#each ACTIONS as a (a.label)}
    <button type="button" class="btn-secondary {a.at}" onclick={a.go}><a.icon size={18} />{a.label}</button>
  {/each}
  <div class="more">
    <Menu open={more} onopenchange={(o) => (more = o)} label="More to do" align="start" width="260px" floating>
      {#snippet trigger(props)}
        <button type="button" class="round" aria-label="More to do" title="More" {...props}><DotsThree size={20} /></button>
      {/snippet}
      {#each ACTIONS as a (a.label)}
        {#if a.at}<div class="also {a.at}"><ContextItem label={a.label} icon={a.icon} onselect={a.go} /></div>{/if}
      {/each}
    </Menu>
  </div>
</div>

<style>
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 16px;
  }
  .actions :global(svg) {
    color: var(--text-muted);
    transition: transform var(--dur) var(--ease-spring);
  }
  .actions button:hover :global(svg) {
    transform: translateY(-1px) scale(1.12);
  }
  /* One line, always: a button or its line in the menu, never both and never neither. */
  .also,
  .more {
    display: none;
  }
  @container hosts (max-width: 760px) {
    .more {
      display: block;
    }
    .also.at-760 {
      display: grid;
    }
    .btn-secondary.at-760 {
      display: none;
    }
  }
  @container hosts (max-width: 660px) {
    .also.at-660 {
      display: grid;
    }
    .btn-secondary.at-660 {
      display: none;
    }
  }
  @container hosts (max-width: 440px) {
    .also.at-440 {
      display: grid;
    }
    .btn-secondary.at-440 {
      display: none;
    }
  }
</style>
