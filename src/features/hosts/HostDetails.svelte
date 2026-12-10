<script lang="ts">
/** Everything about one saved host, beside the list: where it is, how Hopr gets there, its
 *  tunnels and last sessions. */

import { history } from "$features/history/history.svelte";
import { shell } from "$features/shell/shell.state.svelte";
import { describe } from "$features/tunnels/format";
import { tunnels } from "$features/tunnels/tunnels.svelte";
import {
  ArrowRight,
  Copy,
  DotsThree,
  FolderOpen,
  PencilSimple,
  Play,
  Plus,
  Star,
  Stop,
} from "$lib/icons";
import { type ConnectionRecord, commands, type Host, inTauri } from "$lib/ipc";
import { ago, fullTime, span } from "$lib/time";
import Avatar from "$lib/ui/Avatar.svelte";
import Drawer from "$lib/ui/Drawer.svelte";
import IconButton from "$lib/ui/IconButton.svelte";
import Menu from "$lib/ui/Menu.svelte";
import { jumpTrail } from "./chain";
import { address, latency, signIn } from "./describe";
import EnvTag from "./EnvTag.svelte";
import HostActions from "./HostActions.svelte";
import HostGlance from "./HostGlance.svelte";
import HostStatus from "./HostStatus.svelte";
import { hostlist } from "./hostlist.svelte";
import { library } from "./library.svelte";

let { host }: { host: Host | undefined } = $props();
// While the panel slides away there may be no host any more: the last one stays in it.
// svelte-ignore state_referenced_locally
let last = host as Host;
const h = $derived.by(() => {
  if (host) last = host;
  return last;
});
let menu = $state(false);
let sessions = $state<ConnectionRecord[]>([]);

const ping = $derived(library.reach[h.id]);
const trail = $derived(jumpTrail(h, library.hosts));
const group = $derived(library.groups.find((g) => g.id === h.groupId)?.name);
const mine = $derived(tunnels.list.filter((t) => t.hostId === h.id));
const says = $derived(
  ping?.status === "reachable"
    ? `Online · ${latency(ping.ms)}`
    : ping?.status === "unreachable"
      ? "Not reachable"
      : ping?.status === "skipped"
        ? "Not checked: reached another way"
        : "Not checked yet",
);

$effect(() => {
  const { id } = h;
  // A new session changes when the host was last used; look again then.
  void h.lastConnectedAt;
  if (!inTauri) return;
  void tunnels.refresh();
  void commands.connectionsList(id, 5).then((r) => {
    if (r.status === "ok" && id === h.id) sessions = r.data;
  });
});

function ended(c: ConnectionRecord): string {
  if (c.endReason === "failed") return "Couldn't connect";
  if (!c.endedAt) return "Open";
  const length = span(Date.parse(c.endedAt) - Date.parse(c.startedAt));
  return c.endReason === "connection_lost" ? `${length} · connection lost` : length;
}

async function copy(text: string, what: string) {
  await navigator.clipboard.writeText(text);
  library.flash(`${what} copied`);
}

function addTunnel() {
  shell.drawer = "tunnels";
  tunnels.edit(null, { hostId: h.id });
}

function allSessions() {
  history.tab = "connections";
  history.host = h.id;
  shell.openPage("history");
}
</script>

<Drawer title="Details" width="372px" widthKey="host-details" onclose={() => (hostlist.viewing = null)}>
  {#snippet tools()}
    <button type="button" class="round" aria-pressed={h.favorite} aria-label={h.favorite ? "Remove from Favourites" : "Add to Favourites"} title={h.favorite ? "Remove from Favourites" : "Add to Favourites"} onclick={() => library.toggleFavorite(h)}>
      <Star size={20} weight={h.favorite ? "fill" : "regular"} />
    </button>
    <Menu label="Actions for {h.label}" floating width="270px" open={menu} onopenchange={(o) => (menu = o)}>
      {#snippet trigger(props)}
        <button type="button" class="round" aria-label="More actions" {...props}><DotsThree size={20} /></button>
      {/snippet}
      <HostActions host={h} details={false} />
    </Menu>
  {/snippet}

  <div class="who">
    <Avatar name={h.label} seed={h.groupId ?? h.id} size={52} />
    <div class="min-w-0">
      <h2>{h.label}</h2>
      <p class="state"><HostStatus host={h} />{says}</p>
      <p class="state">{ago(h.lastConnectedAt) ? `Last used ${ago(h.lastConnectedAt).replace(/^[A-Z]/, (c) => c.toLowerCase())}` : "Never used"}{h.connectCount > 1 ? `, ${h.connectCount} times in all` : ""}</p>
    </div>
  </div>
  <button type="button" class="btn-primary wide" onclick={() => library.connect(h)}>Connect</button>
  <div class="buttons">
    {#if h.protocol === "ssh"}
      <button type="button" class="btn-secondary" onclick={() => library.browse(h)}><FolderOpen size={18} />Files</button>
    {/if}
    <button type="button" class="btn-secondary" onclick={() => (library.editing = h.id)}><PencilSimple size={18} />Edit</button>
  </div>

  <dl>
    <dt>Address</dt>
    <dd>
      <button type="button" class="copy" title="Copy the address" onclick={() => copy(h.hostname, "Address")}>
        <span>{address(h)}</span><Copy size={16} />
      </button>
    </dd>
    {#if h.username}<dt>User</dt><dd>{h.username}</dd>{/if}
    {#if h.protocol === "ssh"}
      <dt>Sign-in</dt><dd>{signIn(h, library.keys)}</dd>
      <dt>Route</dt>
      <dd class="trail">
        {#if h.proxyCommand}ProxyCommand: <code>{h.proxyCommand}</code>
        {:else}
          {#if h.proxy}<span>{h.proxy.protocol === "http" ? "HTTP" : "SOCKS5"} proxy {h.proxy.host}:{h.proxy.port}</span><ArrowRight size={16} />{/if}
          {#each trail.slice(0, -1) as j (j.id)}
            <button type="button" class="link" onclick={() => (hostlist.viewing = j.id)}>{j.label}</button><ArrowRight size={16} />
          {/each}
          <span>{trail.length > 1 || h.proxy ? h.label : "Direct"}</span>
        {/if}
      </dd>
    {/if}
    {#if group}<dt>Group</dt><dd>{group}</dd>{/if}
    {#if h.tags.length}
      <dt>Tags</dt>
      <dd class="tags">{#each h.tags as tag (tag)}<button type="button" class="tag" title="Show servers tagged {tag}" onclick={() => hostlist.filters.add(`tag:${tag}`)}>{tag}</button>{/each}</dd>
    {/if}
    {#if h.environment !== "none"}<dt>Stage</dt><dd><EnvTag env={h.environment} /></dd>{/if}
  </dl>

  {#if h.notes.trim()}
    <h3 class="notes-head">Notes</h3>
    <p class="notes">{h.notes.trim()}</p>
  {/if}

  {#if h.protocol === "ssh"}
    <HostGlance host={h} />
    <div class="sub">
      <h3>Tunnels</h3>
      <button type="button" class="link" onclick={addTunnel}><Plus size={16} />Add</button>
    </div>
    {#each mine as t (t.id)}
      {@const on = tunnels.running(t.id)}
      <div class="line item">
        <span class="on" class:live={on}></span>
        <span class="min-w-0 flex-1">
          <span class="block truncate">{t.label || describe(t, tunnels.statusOf(t.id).boundPort)}</span>
          {#if t.label}<span class="block truncate text-sm text-muted">{describe(t, tunnels.statusOf(t.id).boundPort)}</span>{/if}
        </span>
        <IconButton label="{on ? 'Stop' : 'Start'} {t.label || 'this tunnel'}" size={36} tip="left" onclick={() => void tunnels.toggle(t.id)}>
          {#if on}<Stop size={16} weight="fill" />{:else}<Play size={16} weight="fill" />{/if}
        </IconButton>
      </div>
    {:else}
      <p class="none">None through this server.</p>
    {/each}
  {/if}

  <div class="sub">
    <h3>Last sessions</h3>
    {#if sessions.length}<button type="button" class="link" onclick={allSessions}>Show all</button>{/if}
  </div>
  {#each sessions as c (c.id)}
    <div class="line item" title={fullTime(c.startedAt)}>
      <span class="flex-1">{ago(c.startedAt)}</span>
      <span class="text-sm text-muted">{ended(c)}</span>
    </div>
  {:else}
    <p class="none">You haven't connected to it yet.</p>
  {/each}
</Drawer>

<style>
  .who {
    display: flex;
    gap: 16px;
    align-items: flex-start;
    margin: 4px 0 20px;
  }
  h2 {
    font-size: 20px;
    overflow-wrap: anywhere;
  }
  .state,
  .sub,
  .trail {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .state {
    color: var(--text-muted);
  }
  .wide {
    width: 100%;
    min-height: 44px;
  }
  .buttons {
    display: flex;
    gap: 8px;
    margin: 8px 0 24px;
  }
  .buttons > button {
    flex: 1;
  }
  dl {
    display: grid;
    grid-template-columns: 84px minmax(0, 1fr);
    gap: 12px 14px;
    align-items: baseline;
    padding: 20px 0;
    border-block: 1px solid var(--border);
  }
  dt {
    color: var(--text-muted);
  }
  dd {
    overflow-wrap: anywhere;
  }
  .trail {
    flex-wrap: wrap;
    gap: 6px;
  }
  .copy {
    display: inline-flex;
    gap: 8px;
    align-items: center;
    max-width: 100%;
    font: inherit;
    text-align: left;
    border-radius: 6px;
  }
  .copy :global(svg) {
    flex-shrink: 0;
    color: var(--text-muted);
    opacity: 0;
    transition: opacity var(--dur-fast) var(--ease-out);
  }
  .copy:is(:hover, :focus-visible) :global(svg) {
    opacity: 1;
  }
  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .tag:hover {
    color: var(--text);
    background: var(--surface-4);
  }
  h3 {
    font-size: 15px;
  }
  .notes-head {
    margin-top: 20px;
  }
  .sub {
    justify-content: space-between;
    min-height: 36px;
    margin-top: 18px;
  }
  .link {
    display: inline-flex;
    gap: 5px;
    align-items: center;
    color: var(--accent);
  }
  .link:hover {
    text-decoration: underline;
  }
  .notes {
    margin-top: 6px;
    color: var(--text-muted);
    white-space: pre-wrap;
    user-select: text;
    overflow-wrap: anywhere;
  }
  .item {
    min-height: 46px;
    margin-inline: -12px;
    padding: 4px 12px;
  }
  .sub + .item::before {
    opacity: 0;
  }
  .on {
    width: 9px;
    height: 9px;
    border: 1.5px solid var(--text-faint);
    border-radius: 999px;
  }
  .on.live {
    background: var(--success);
    border-color: var(--success);
  }
  .none {
    color: var(--text-muted);
  }
</style>
