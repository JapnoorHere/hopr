<script lang="ts">
/** The line under everything: the session in front, and what runs in the background. */
import { ArrowsDownUp, ArrowsLeftRight, Broadcast } from "phosphor-svelte";
import { broadcast } from "$features/broadcast/broadcast.svelte";
import { hostAddress } from "$features/hosts/describe";
import { library } from "$features/hosts/library.svelte";
import { formatSpeed } from "$features/sftp/format";
import { transfers } from "$features/sftp/transfers.svelte";
import StateDot from "$features/terminal/StateDot.svelte";
import { sessions } from "$features/terminal/session.svelte";
import { describeState } from "$features/terminal/state";
import { tunnels } from "$features/tunnels/tunnels.svelte";
import { toast } from "$lib/ui/toast.svelte";
import EncodingMenu from "./EncodingMenu.svelte";
import { shell } from "./shell.state.svelte";

/** How long "Transfers done" stays. */
const DONE_MS = 6000;

const active = $derived(shell.page ? null : sessions.active);
const status = $derived(active ? describeState(active.state) : null);
/** Where the terminal in front is: typed in by hand, or from the saved host. */
const where = $derived.by(() => {
  if (!active) return null;
  const host = active.target.kind === "host" ? library.host(active.target.hostId) : undefined;
  return host
    ? hostAddress({ ...host, jumpHostId: null, proxy: null, proxyCommand: null })
    : active.address;
});
const live = $derived(Object.values(tunnels.status).filter((s) => s.state === "running").length);
const moving = $derived(transfers.summary);

let justDone = $state(false);
let wasMoving = 0;
$effect(() => {
  const count = moving.count;
  const ended = wasMoving > 0 && count === 0;
  wasMoving = count;
  if (!ended) return;
  justDone = true;
  const timer = setTimeout(() => (justDone = false), DONE_MS);
  return () => clearTimeout(timer);
});

async function copyAddress(address: string) {
  await navigator.clipboard.writeText(address);
  toast.success("Address copied");
}
</script>

<footer class="frame flex h-7 shrink-0 items-center gap-1 border-t border-border bg-surface-1 px-2 text-xs text-muted">
  {#if active && status}
    {#if active.environment === "prod"}
      <span class="prod">Production</span>
    {/if}
    <span class="flex min-w-0 items-center gap-1.5 px-1" role="status">
      <StateDot tone={status.tone} label={status.label} />
      <span class="truncate">{status.label}</span>
    </span>
    {#if where}
      {@const address = where}
      <button type="button" class="part tabular truncate" title="Copy the address" onclick={() => copyAddress(address)}>{address}</button>
    {:else}
      <span class="truncate px-1">{active.label}</span>
    {/if}
  {/if}
  <span class="flex-1"></span>
  {#if broadcast.active}
    <span class="part text-accent"><Broadcast size={13} /> Typing in several terminals</span>
  {/if}
  {#if live}
    <button type="button" class="part tabular" onclick={() => shell.toggle("tunnels")}>
      <ArrowsLeftRight size={13} /> {live} tunnel{live === 1 ? "" : "s"}
    </button>
  {/if}
  {#if moving.count || moving.failed || justDone}
    <button
      type="button"
      class="part tabular"
      class:text-danger={!moving.count && moving.failed > 0}
      aria-expanded={transfers.open}
      aria-label="Transfers"
      onclick={() => (transfers.open = !transfers.open)}
    >
      <ArrowsDownUp size={13} />
      {#if moving.count}
        <span class="track"><span class="fill" style:transform="scaleX({moving.percent / 100})"></span></span>
        {moving.count} transfer{moving.count === 1 ? "" : "s"} · {moving.percent}%{moving.speed ? ` · ${formatSpeed(moving.speed)}` : ""}
      {:else if moving.failed}
        {moving.failed} failed
      {:else}
        Transfers done
      {/if}
    </button>
  {/if}
  {#if active && active.target.kind !== "local" && active.state.kind === "ready"}
    <EncodingMenu session={active} />
  {/if}
  {#if active?.size}
    <span class="part tabular" title="Columns × rows">{active.size.cols}×{active.size.rows}</span>
  {/if}
</footer>

<style>
  .prod {
    padding: 1px 7px;
    margin-left: 2px;
    font-weight: 600;
    color: var(--danger);
    background: color-mix(in oklab, var(--danger) 16%, transparent);
    border-radius: 4px;
  }
  .part {
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    gap: 5px;
    height: 20px;
    padding: 0 6px;
    white-space: nowrap;
    border-radius: 4px;
  }
  button.part:hover {
    color: var(--text);
    background: color-mix(in oklab, var(--text) 9%, transparent);
  }
  .track {
    width: 48px;
    height: 4px;
    overflow: hidden;
    background: var(--surface-4);
    border-radius: 2px;
  }
  .fill {
    display: block;
    height: 100%;
    background: var(--accent);
    transform-origin: left;
    transition: transform var(--dur-slow) linear;
  }
</style>
