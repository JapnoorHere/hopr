<script lang="ts">
/** Every saved tunnel, and the way to make one. */

import { untrack } from "svelte";
import { library } from "$features/hosts/library.svelte";
import PagePanel from "$features/shell/PagePanel.svelte";
import { Plus } from "$lib/icons";
import type { TunnelKind } from "$lib/ipc";
import TunnelCard from "./TunnelCard.svelte";
import TunnelEditor from "./TunnelEditor.svelte";
import { tunnels } from "./tunnels.svelte";

const STARTS: { kind: TunnelKind; title: string; text: string }[] = [
  {
    kind: "local",
    title: "Reach something",
    text: "Open a server's database or private page as if it ran on this computer.",
  },
  {
    kind: "remote",
    title: "Share something",
    text: "Let a server use the site or tool you are running here.",
  },
  {
    kind: "dynamic",
    title: "Browse through a server",
    text: "Your browser goes out from the server's network.",
  },
];

const ssh = $derived(library.hosts.some((h) => h.protocol === "ssh"));
const on = $derived(tunnels.list.filter((t) => tunnels.statusOf(t.id).state === "running").length);
const about = $derived(
  tunnels.list.length
    ? `${on} of ${tunnels.list.length} on. They keep running when you lock Hopsh.`
    : "Use a port on the other side of a server as if it were yours.",
);

$effect(() => {
  untrack(() => void tunnels.refresh());
});
</script>

<PagePanel title="Tunnels" {about}>
  {#snippet actions()}
    <button type="button" class="btn-primary" disabled={!ssh} onclick={() => tunnels.edit(null)}><Plus size={18} /> New tunnel</button>
  {/snippet}

  <div class="tunnels">
    {#if tunnels.list.length}
      <ul>
        {#each tunnels.list as t (t.id)}<TunnelCard tunnel={t} />{/each}
      </ul>
    {:else if !ssh}
      <p>A tunnel goes through a saved SSH server. Add one in Servers first.</p>
    {:else}
      <div class="starts">
        {#each STARTS as s (s.kind)}
          <button type="button" onclick={() => tunnels.edit(null, { kind: s.kind })}><b>{s.title}</b><span>{s.text}</span></button>
        {/each}
      </div>
    {/if}
  </div>
</PagePanel>

{#if tunnels.editing !== null}
  {#key tunnels.editing}<TunnelEditor />{/key}
{/if}

<style>
  .tunnels {
    font-size: 14px;
    color: var(--text-muted);
    container: tunnels / inline-size;
  }
  ul {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .starts {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: 10px;
  }
  .starts button {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 20px;
    line-height: 1.45;
    text-align: left;
    background: var(--surface-2);
    border-radius: var(--radius-lg);
    transition: background var(--dur-fast) var(--ease-out);
  }
  .starts button:hover {
    background: var(--surface-4);
  }
  .starts b {
    font-size: 16px;
    font-weight: 400;
    color: var(--text);
  }
</style>
