<script lang="ts">
/** One tunnel as a sentence, with its switch, what passes through it and what to do with it. */

import { openUrl } from "@tauri-apps/plugin-opener";
import { library } from "$features/hosts/library.svelte";
import {
  ArrowSquareOut,
  Copy,
  CopySimple,
  Desktop,
  DotsThree,
  Globe,
  PencilSimple,
  ShareNetwork,
  Trash,
} from "$lib/icons";
import type { Tunnel } from "$lib/ipc";
import ContextItem from "$lib/ui/ContextItem.svelte";
import IconButton from "$lib/ui/IconButton.svelte";
import Menu from "$lib/ui/Menu.svelte";
import { toast } from "$lib/ui/toast.svelte";
import { entrance, rate, sparkline } from "./format";
import { isWeb, webUrl } from "./presets";
import { tunnels } from "./tunnels.svelte";

let { tunnel: t }: { tunnel: Tunnel } = $props();

const s = $derived(tunnels.statusOf(t.id));
const on = $derived(tunnels.running(t.id));
const host = $derived(library.host(t.hostId)?.label ?? "a deleted server");
const at = $derived(entrance(t, s.boundPort));
const known = $derived((s.boundPort ?? t.bindPort) > 0);
const web = $derived(t.kind === "local" && isWeb(t.destPort) && s.state === "running");
const past = $derived(tunnels.history[t.id] ?? []);
const line = $derived(past.some((n) => n > 0) ? sparkline(past, 72, 20) : "");
let menu = $state(false);

async function copy() {
  await navigator.clipboard.writeText(t.kind === "dynamic" ? `socks5://${at}` : at);
  toast.success(t.kind === "dynamic" ? "Proxy address copied" : "Address copied");
}

function duplicate() {
  const { id: _, ...rest } = t;
  tunnels.edit(null, { ...rest, bindPort: 0, label: t.label && `${t.label} (copy)` });
}
</script>

<li class="card" class:lit={s.state === "running"} class:on={s.state === "running"} data-tunnel={t.label || at} data-state={s.state}>
  <span class="fill mesh" aria-hidden="true"></span>
  <span class="mark" title={t.kind === "local" ? "Reaches something" : t.kind === "remote" ? "Shares something" : "Browses through"}>
    {#if t.kind === "local"}<Desktop size={20} />{:else if t.kind === "remote"}<ShareNetwork size={20} />{:else}<Globe size={20} />{/if}
  </span>
  <div class="text">
    {#if t.label}<p class="label">{t.label}</p>{/if}
    <p class="route" class:lead={!t.label}>
      {#if t.kind === "local"}
        <b>{at}</b> on this computer <span class="to">→</span> <b>{t.destHost}:{t.destPort}</b> through <i>{host}</i>
      {:else if t.kind === "remote"}
        <b>{at}</b> on <i>{host}</i> <span class="to">→</span> <b>{t.destHost}:{t.destPort}</b> on this computer
      {:else}
        <b>{at}</b> on this computer <span class="to">→</span> any website, through <i>{host}</i>
      {/if}
    </p>
    <p class="state" role="status">
      {#if s.state === "starting"}<span class="shimmer-text">Connecting…</span>
      {:else if s.state === "reconnecting"}<span class="wait">Connection lost. Trying again…</span>{#if s.error}<span>{` ${s.error}`}</span>{/if}
      {:else if s.state === "failed"}<span class="bad">{s.error}</span>
      {:else if s.state === "running"}<span class="ok">On</span> <span class="tabular">{s.active} connection{s.active === 1 ? "" : "s"} · ↑ {rate(s.upRate)} · ↓ {rate(s.downRate)}</span>
      {:else}Off{t.autoStart ? " · starts when Hopsh opens" : ""}{/if}
    </p>
  </div>
  {#if s.state === "running" && line}
    <svg class="spark" viewBox="0 0 72 20" aria-hidden="true"><polyline points={line} /></svg>
  {/if}
  <div class="acts">
    {#if web}
      <button type="button" class="btn-ghost" onclick={() => void openUrl(webUrl(at, t.destPort))}><ArrowSquareOut size={18} /> <span class="word">Open</span></button>
    {/if}
    {#if s.state === "failed"}
      <button type="button" class="btn-ghost" onclick={() => tunnels.edit(t.id)}>Edit</button>
    {/if}
    <IconButton label={t.kind === "dynamic" ? "Copy proxy address" : "Copy address"} size={36} disabled={!known} onclick={copy}><Copy size={18} /></IconButton>
    <Menu label="More for this tunnel" open={menu} onopenchange={(o) => (menu = o)} floating>
      {#snippet trigger(props)}
        <button type="button" class="more" aria-label="More for {t.label || at}" {...props}><DotsThree size={20} /></button>
      {/snippet}
      {#if t.kind === "local" && s.state === "running" && !web}
        <ContextItem label="Open in browser" icon={ArrowSquareOut} onselect={() => openUrl(webUrl(at, t.destPort))} />
      {/if}
      <ContextItem label="Edit" icon={PencilSimple} onselect={() => tunnels.edit(t.id)} />
      <ContextItem label="Duplicate" icon={CopySimple} onselect={duplicate} />
      <hr class="menu-sep" />
      <ContextItem label="Delete" icon={Trash} danger onselect={() => tunnels.remove(t.id)} />
    </Menu>
    <input type="checkbox" role="switch" checked={on} aria-label={t.label || at} onclick={(e) => { e.preventDefault(); void tunnels.toggle(t.id); }} />
  </div>
</li>

<style>
  .card {
    position: relative;
    isolation: isolate;
    display: flex;
    gap: 16px;
    align-items: center;
    min-height: 84px;
    padding: 16px 14px 16px 18px;
    overflow: hidden;
    background: var(--surface-2);
    border-radius: var(--radius-lg);
  }
  /* Grey while it is off. Running, the fill comes in from the left, and the words turn with it. */
  .fill {
    position: absolute;
    inset: 0;
    z-index: -1;
    transform: translateX(-101%);
    transition: transform var(--dur-story) var(--ease-in-out);
  }
  .lit .fill {
    transform: none;
  }
  .lit {
    --text: var(--mesh-fg);
    --text-muted: color-mix(in oklab, var(--mesh-fg) 82%, transparent);
    --surface-4: color-mix(in oklab, var(--mesh-fg) 12%, transparent);

    color: var(--text);
  }
  .mark {
    display: grid;
    flex-shrink: 0;
    width: 40px;
    height: 40px;
    color: var(--text);
    background: var(--bg);
    border-radius: 50%;
    transition: color var(--dur) var(--ease-out), background var(--dur) var(--ease-out);
    place-items: center;
  }
  .on .mark {
    color: var(--inverse-fg);
    background: var(--inverse);
  }
  .text {
    flex: 1;
    min-width: 0;
    font-size: 14px;
    color: var(--text-muted);
  }
  .label {
    overflow: hidden;
    font-weight: 400;
    color: var(--text);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .route {
    overflow-wrap: anywhere;
  }
  .route b,
  .route i {
    font-style: normal;
    font-weight: 400;
    color: var(--text);
  }
  .route:not(.lead) b,
  .route:not(.lead) i {
    font-weight: 400;
  }
  .to {
    padding: 0 2px;
    color: var(--text-muted);
  }
  .state {
    margin-top: 2px;
    font-size: 14px;
  }
  .ok {
    padding: 1px 10px;
    margin-right: 6px;
    color: var(--badge-fg);
    background: var(--badge);
    border-radius: var(--round);
  }
  .wait {
    color: var(--warning);
  }
  .bad {
    color: var(--danger);
  }
  .spark {
    flex-shrink: 0;
    width: 72px;
    height: 20px;
  }
  .spark polyline {
    fill: none;
    stroke: var(--mesh-fg);
    stroke-width: 1.3;
    stroke-linejoin: round;
  }
  .acts {
    display: flex;
    flex-shrink: 0;
    gap: 6px;
    align-items: center;
  }
  .acts input {
    margin-left: 6px;
  }
  .more {
    display: grid;
    width: 36px;
    height: 36px;
    color: var(--text-muted);
    border-radius: var(--round);
    place-items: center;
  }
  .more:hover {
    color: var(--text);
    background: var(--surface-4);
  }
  @container tunnels (max-width: 560px) {
    .spark,
    .word {
      display: none;
    }
    .card {
      flex-wrap: wrap;
    }
    .acts {
      justify-content: flex-end;
      width: 100%;
    }
  }
  .shimmer-text {
    color: var(--text-muted);
    animation: hopsh-breathe 0.9s var(--ease-in-out) infinite alternate;
  }
  :global(:root[data-motion="reduced"]) .shimmer-text {
    animation: none;
  }
</style>
