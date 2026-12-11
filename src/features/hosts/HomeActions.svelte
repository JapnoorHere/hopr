<script lang="ts">
/** The other things people come to Home for, one click away. */
import { grouprun } from "$features/grouprun/grouprun.svelte";
import { shell } from "$features/shell/shell.state.svelte";
import { openLocalShell } from "$features/workspace/commands";
import { ArrowsLeftRight, Play, TerminalWindow, UploadSimple } from "$lib/icons";
</script>

<div class="actions">
  <button type="button" class="btn-secondary" onclick={() => void openLocalShell()}><TerminalWindow size={18} />Terminal on this computer</button>
  <button type="button" class="btn-secondary" onclick={() => shell.openPage("files")}><UploadSimple size={18} />Send files</button>
  <button type="button" class="btn-secondary" onclick={() => grouprun.show()}><Play size={18} />Run on several servers</button>
  <button type="button" class="btn-secondary last" onclick={() => shell.openPage("tunnels")}><ArrowsLeftRight size={18} />Open a tunnel</button>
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
  @container hosts (max-width: 700px) {
    .last {
      display: none;
    }
  }
  @container hosts (max-width: 560px) {
    .actions {
      display: none;
    }
  }
</style>
