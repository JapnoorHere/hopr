<script lang="ts">
/** Everything about one saved host, beside the list: where it is, how Hopr gets there, its
 *  tunnels and last sessions. */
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
  TerminalWindow,
} from "phosphor-svelte";
import { history } from "$features/history/history.svelte";
import { shell } from "$features/shell/shell.state.svelte";
import { describe } from "$features/tunnels/format";
import { tunnels } from "$features/tunnels/tunnels.svelte";
import { type ConnectionRecord, commands, type Host, inTauri } from "$lib/ipc";
import { ago, fullTime, span } from "$lib/time";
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

let { host: h }: { host: Host } = $props();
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

<Drawer title={h.label} widthKey="host" onclose={() => (hostlist.viewing = null)}>
  {#snippet tools()}
    <IconButton
      label={h.favorite ? "Remove from Favourites" : "Add to Favourites"}
      pressed={h.favorite}
      size={28}
      tip="bottom-end"
      onclick={() => library.toggleFavorite(h)}
    >
      <Star size={15} weight={h.favorite ? "fill" : "regular"} />
    </IconButton>
    <Menu label="Actions for {h.label}" floating width="230px" open={menu} onopenchange={(o) => (menu = o)}>
      {#snippet trigger(props)}
        <button type="button" class="dots" aria-label="More actions" {...props}><DotsThree size={17} weight="bold" /></button>
      {/snippet}
      <HostActions host={h} details={false} />
    </Menu>
  {/snippet}

  <div class="state">
    <HostStatus host={h} /><span>{says}</span>
    <EnvTag env={h.environment} />
  </div>
  <div class="buttons">
    <button type="button" class="btn-primary grow" onclick={() => library.connect(h)}><TerminalWindow size={15} />Connect</button>
    {#if h.protocol === "ssh"}
      <button type="button" class="btn-secondary" onclick={() => library.browse(h)}><FolderOpen size={15} />Files</button>
    {/if}
    <button type="button" class="btn-secondary" onclick={() => (library.editing = h.id)}><PencilSimple size={15} />Edit</button>
  </div>

  <dl>
    <dt>Address</dt>
    <dd>
      <button type="button" class="copy" title="Copy the address" onclick={() => copy(h.hostname, "Address")}>
        <span>{address(h)}</span><Copy size={12} />
      </button>
    </dd>
    {#if h.username}<dt>User</dt><dd>{h.username}</dd>{/if}
    {#if h.protocol === "ssh"}
      <dt>Sign-in</dt><dd>{signIn(h, library.keys)}</dd>
      <dt>Route</dt>
      <dd class="trail">
        {#if h.proxyCommand}ProxyCommand: <code>{h.proxyCommand}</code>
        {:else}
          {#if h.proxy}<span>{h.proxy.protocol === "http" ? "HTTP" : "SOCKS5"} proxy {h.proxy.host}:{h.proxy.port}</span><ArrowRight size={11} />{/if}
          {#each trail.slice(0, -1) as j (j.id)}
            <button type="button" class="link" onclick={() => (hostlist.viewing = j.id)}>{j.label}</button><ArrowRight size={11} />
          {/each}
          <span>{trail.length > 1 || h.proxy ? h.label : "Direct"}</span>
        {/if}
      </dd>
    {/if}
    {#if group}<dt>Group</dt><dd>{group}</dd>{/if}
    {#if h.tags.length}
      <dt>Tags</dt>
      <dd class="tags">{#each h.tags as tag (tag)}<button type="button" class="tag" title="Show hosts tagged {tag}" onclick={() => hostlist.filters.add(`tag:${tag}`)}>{tag}</button>{/each}</dd>
    {/if}
    <dt>Last used</dt>
    <dd title={fullTime(h.lastConnectedAt)}>
      {ago(h.lastConnectedAt) || "Never"}{h.connectCount ? ` · ${h.connectCount} time${h.connectCount === 1 ? "" : "s"}` : ""}
    </dd>
  </dl>

  {#if h.notes.trim()}
    <h3 class="notes-head">Notes</h3>
    <p class="notes">{h.notes.trim()}</p>
  {/if}

  {#if h.protocol === "ssh"}
    <HostGlance host={h} />
    <div class="sub">
      <h3>Tunnels</h3>
      <button type="button" class="link" onclick={addTunnel}><Plus size={12} />Add</button>
    </div>
    {#each mine as t (t.id)}
      {@const on = tunnels.running(t.id)}
      <div class="line">
        <span class="on" class:live={on}></span>
        <span class="min-w-0 flex-1">
          <span class="block truncate text-fg">{t.label || describe(t, tunnels.statusOf(t.id).boundPort)}</span>
          {#if t.label}<span class="block truncate text-xs text-muted">{describe(t, tunnels.statusOf(t.id).boundPort)}</span>{/if}
        </span>
        <IconButton label="{on ? 'Stop' : 'Start'} {t.label || 'this tunnel'}" size={28} tip="left" onclick={() => void tunnels.toggle(t.id)}>
          {#if on}<Stop size={13} weight="fill" />{:else}<Play size={13} weight="fill" />{/if}
        </IconButton>
      </div>
    {:else}
      <p class="none">None through this host.</p>
    {/each}
  {/if}

  <div class="sub">
    <h3>Last sessions</h3>
    {#if sessions.length}<button type="button" class="link" onclick={allSessions}>Show all</button>{/if}
  </div>
  {#each sessions as c (c.id)}
    <div class="line" title={fullTime(c.startedAt)}>
      <span class="flex-1 text-fg">{ago(c.startedAt)}</span>
      <span class="text-xs text-muted">{ended(c)}</span>
    </div>
  {:else}
    <p class="none">You haven't connected to it yet.</p>
  {/each}
</Drawer>

<style>
  .state,
  .buttons,
  .sub,
  .line,
  .trail {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .state {
    font-size: 13px;
    color: var(--text-muted);
  }
  .state > span {
    flex: 1;
  }
  .state > :global(*:not(:nth-child(2))) {
    flex: none;
  }
  .buttons {
    margin: 12px 0 16px;
  }
  .grow {
    flex: 1;
  }
  dl {
    display: grid;
    grid-template-columns: 84px minmax(0, 1fr);
    gap: 8px 12px;
    align-items: baseline;
    padding: 12px 0;
    font-size: 13px;
    border-block: 1px solid var(--border);
  }
  dt {
    color: var(--text-muted);
  }
  dd {
    color: var(--text);
    overflow-wrap: anywhere;
  }
  .trail {
    flex-wrap: wrap;
    gap: 6px;
  }
  .copy {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    max-width: 100%;
    font: inherit;
    text-align: left;
  }
  .copy :global(svg) {
    flex-shrink: 0;
    color: var(--text-muted);
    opacity: 0;
  }
  .copy:is(:hover, :focus-visible) :global(svg) {
    opacity: 1;
  }
  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .tag {
    height: 20px;
    padding: 0 7px;
    font-size: 12px;
    color: var(--text-muted);
    background: var(--surface-3);
    border-radius: 5px;
  }
  .tag:hover {
    color: var(--text);
  }
  h3 {
    font-size: 13px;
    font-weight: 600;
    color: var(--text);
  }
  .notes-head {
    margin-top: 16px;
  }
  .sub {
    justify-content: space-between;
    margin-top: 16px;
    min-height: 24px;
  }
  .link {
    display: inline-flex;
    gap: 4px;
    align-items: center;
    font-size: 13px;
    color: var(--accent);
  }
  .link:hover {
    text-decoration: underline;
  }
  .notes {
    margin-top: 4px;
    font-size: 13px;
    color: var(--text-muted);
    white-space: pre-wrap;
    user-select: text;
    overflow-wrap: anywhere;
  }
  .line {
    min-height: 32px;
    font-size: 13px;
  }
  .on {
    width: 8px;
    height: 8px;
    border: 1.5px solid var(--text-faint);
    border-radius: 999px;
  }
  .on.live {
    background: var(--success);
    border-color: var(--success);
  }
  .none {
    font-size: 13px;
    color: var(--text-muted);
  }
  .dots {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    color: var(--text-muted);
    border-radius: var(--radius-sm);
  }
  .dots:hover {
    color: var(--text);
    background: var(--surface-3);
  }
</style>
