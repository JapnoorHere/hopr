<script lang="ts">
/** Every saved tunnel, and the way to make one. */
import { Plus } from "phosphor-svelte";
import { untrack } from "svelte";
import { library } from "$features/hosts/library.svelte";
import PagePanel from "$features/shell/PagePanel.svelte";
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
    ? `${on} of ${tunnels.list.length} on. They keep running when you lock Hopr.`
    : "Use a port on the other side of a server as if it were yours.",
);

$effect(() => {
  untrack(() => void tunnels.refresh());
});
</script>

<PagePanel title="Tunnels" {about}>
  {#snippet actions()}
    <button type="button" class="btn-primary" disabled={!ssh} onclick={() => tunnels.edit(null)}><Plus size={15} /> New tunnel</button>
  {/snippet}

  <div class="tunnels">
    {#if tunnels.list.length}
      <ul>
        {#each tunnels.list as t (t.id)}<TunnelCard tunnel={t} />{/each}
      </ul>
    {:else if !ssh}
      <p>A tunnel goes through a saved SSH server. Add one in Hosts first.</p>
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
    font-size: 13px;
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
    padding: 16px;
    line-height: 1.45;
    text-align: left;
    background: var(--surface-1);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    transition: border-color var(--dur-fast) var(--ease-out);
  }
  .starts button:hover {
    border-color: var(--accent);
  }
  .starts b {
    font-size: 14px;
    font-weight: 500;
    color: var(--text);
  }
</style>
