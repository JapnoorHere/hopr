<script lang="ts">
/** How a server is doing: processor, memory and disks. Asked for once, then kept fresh while
 *  these details are open. */

import { formatSize } from "$features/sftp/format";
import { wrap } from "$features/vault/vault.svelte";
import { ArrowClockwise, Gauge } from "$lib/icons";
import { commands, type Glance, type Host } from "$lib/ipc";
import { expand } from "$lib/motion";
import { type Meter, meters, since } from "./glance";

let { host: h }: { host: Host } = $props();

const EVERY_MS = 5000;
let on = $state(false);
let now = $state<Glance | null>(null);
let error = $state<string | null>(null);

async function look() {
  const id = h.id;
  const res = wrap(await commands.hostGlance(id));
  if (id !== h.id || !on) return;
  if (res.ok) {
    now = res.data;
    error = null;
  } else {
    error = res.error.message;
    on = false;
  }
}

$effect(() => {
  // Another host starts over.
  void h.id;
  on = false;
  now = null;
  error = null;
});

$effect(() => {
  if (!on) return;
  const { id } = h;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  const next = async () => {
    if (!document.hidden) await look();
    if (!stopped) timer = setTimeout(next, EVERY_MS);
  };
  void next();
  return () => {
    stopped = true;
    clearTimeout(timer);
    void commands.hostGlanceEnd(id);
  };
});

const shown = $derived<Meter[]>(now ? meters(now, formatSize) : []);
</script>

<div class="head">
  <h3>Right now</h3>
  {#if on && now}<span class="live" title="Checked every 5 seconds">Live</span>{/if}
</div>
{#if now}
  <div class="meters" class:old={!on} transition:expand={{ duration: 180 }}>
    {#each shown as m (m.id)}
      <div class="meter" data-level={m.level}>
        <span class="name" title={m.name}>{m.name}</span>
        <span class="value tabular">{m.value}</span>
        {#if m.part !== null}
          <span class="track" role="meter" aria-label={m.name} aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(m.part * 100)}>
            <span class="fill" style:transform="scaleX({m.part})"></span>
          </span>
        {/if}
      </div>
    {/each}
    <p class="facts">{[now.os, now.uptime ? `up ${since(now.uptime)}` : ""].filter(Boolean).join(" · ")}</p>
  </div>
{:else if on}
  <div class="meters" role="status" aria-label="Asking {h.label}">
    {#each [0, 1, 2] as n (n)}<span class="skeleton h-3" style:opacity={1 - n * 0.25}></span>{/each}
  </div>
{/if}
{#if error}
  <p class="error" role="alert">{error}</p>
{/if}
{#if !on}
  <button type="button" class="btn-secondary w-full" onclick={() => ((error = null), (on = true))}>
    {#if now || error}<ArrowClockwise size={18} />Try again{:else}<Gauge size={18} />See processor, memory and disks{/if}
  </button>
{/if}

<style>
  .head {
    display: flex;
    gap: 10px;
    align-items: center;
    margin: 20px 0 10px;
  }
  h3 {
    font-size: 15px;
  }
  .live {
    padding: 1px 10px;
    font-size: 14px;
    font-weight: 500;
    color: var(--success);
    background: color-mix(in oklab, var(--success) 12%, transparent);
    border-radius: 999px;
  }
  .meters {
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: 18px;
    margin-bottom: 10px;
    background: var(--surface-2);
    border-radius: var(--radius-lg);
  }
  .meters.old {
    opacity: 0.6;
  }
  .meter {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 7px 10px;
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .value {
    color: var(--text-muted);
  }
  .track {
    grid-column: 1 / -1;
    height: 6px;
    overflow: hidden;
    background: var(--surface-4);
    border-radius: 3px;
  }
  .fill {
    display: block;
    height: 100%;
    background: var(--accent);
    border-radius: 3px;
    transform-origin: left;
    transition: transform var(--dur-slow) var(--ease-out);
  }
  [data-level="high"] .fill {
    background: var(--warning);
  }
  [data-level="full"] .fill {
    background: var(--danger);
  }
  [data-level="full"] .value {
    font-weight: 500;
    color: var(--danger);
  }
  .facts,
  .error {
    font-size: 14px;
    color: var(--text-muted);
  }
  .error {
    margin-bottom: 10px;
  }
</style>
