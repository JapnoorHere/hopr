<script lang="ts">
/** Every transfer, newest first: what it is doing and what you can do about it. */
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import {
  ArrowClockwise,
  ArrowDown,
  ArrowUp,
  Check,
  FolderOpen,
  Pause,
  Play,
  WarningCircle,
  X,
} from "phosphor-svelte";
import type { Transfer } from "$lib/ipc";
import { pop } from "$lib/motion";
import IconButton from "$lib/ui/IconButton.svelte";
import { formatSize, formatSpeed, timeLeft } from "./format";
import { transfers } from "./transfers.svelte";

const percent = (t: Transfer) =>
  t.size > 0 ? Math.min(100, Math.round((t.done / t.size) * 100)) : t.status === "done" ? 100 : 0;

function says(t: Transfer): string {
  const to = t.direction === "upload" ? `to ${t.hostLabel}` : `from ${t.hostLabel}`;
  switch (t.status) {
    case "running":
      return [
        `${formatSize(t.done)} of ${formatSize(t.size)}`,
        formatSpeed(t.speed),
        timeLeft(t.size - t.done, t.speed),
      ]
        .filter(Boolean)
        .join(" · ");
    case "queued":
      return `Waiting · ${formatSize(t.size)} ${to}`;
    case "paused":
      return `Paused at ${percent(t)}% · ${to}`;
    case "failed":
      return t.error ?? "Failed";
    case "cancelled":
      return t.error ?? `Cancelled · ${to}`;
    default:
      return `${formatSize(t.size)} ${to}`;
  }
}

const finished = $derived(
  transfers.list.some((t) => t.status === "done" || t.status === "cancelled"),
);
const summary = $derived(transfers.summary);
</script>

<section class="transfers" aria-label="Transfers">
  <header>
    <h3>Transfers</h3>
    {#if summary.failed}<button type="button" class="btn-ghost" onclick={() => transfers.retryFailed()}>Retry {summary.failed} failed</button>{/if}
    {#if summary.count > 1}
      <button type="button" class="btn-ghost" onclick={() => (summary.paused ? transfers.resumeAll() : transfers.pauseAll())}>{summary.paused ? "Resume all" : "Pause all"}</button>
      <button type="button" class="btn-ghost" onclick={() => transfers.cancelAll()}>Cancel all</button>
    {/if}
    {#if finished || summary.failed}<button type="button" class="btn-ghost" onclick={() => transfers.clear()}>Clear finished</button>{/if}
    <IconButton label="Close" size={26} tip="bottom-end" onclick={() => (transfers.open = false)}><X size={14} /></IconButton>
  </header>
  <ul>
    {#each [...transfers.list].reverse() as t (t.id)}
      <li data-status={t.status} data-transfer={t.name}>
        <span class="icon">
          {#if t.status === "done"}<span class="grid text-success" in:pop><Check size={14} weight="bold" /></span>
          {:else if t.status === "failed"}<WarningCircle size={15} weight="fill" class="text-danger" />
          {:else if t.direction === "upload"}<ArrowUp size={14} />{:else}<ArrowDown size={14} />{/if}
        </span>
        <span class="min-w-0 flex-1">
          <span class="name" title={t.direction === "upload" ? t.remote : t.local}>{t.name}</span>
          <span class="says tabular" class:bad={t.status === "failed"} title={t.error ?? ""}>{says(t)}</span>
          {#if t.status === "running" || t.status === "paused"}
            <span class="track"><span class="fill" style:transform="scaleX({percent(t) / 100})"></span></span>
          {/if}
        </span>
        {#if t.status === "running" || t.status === "queued"}
          <IconButton label="Pause" size={28} tip="left" onclick={() => transfers.pause(t)}><Pause size={14} /></IconButton>
        {:else if t.status === "paused"}
          <IconButton label="Resume" size={28} tip="left" onclick={() => transfers.resume(t)}><Play size={14} /></IconButton>
        {:else if t.status === "failed" || t.status === "cancelled"}
          <IconButton label="Try again" size={28} tip="left" onclick={() => transfers.resume(t)}><ArrowClockwise size={14} /></IconButton>
        {:else if t.direction === "download"}
          <IconButton label="Show in folder" size={28} tip="left" onclick={() => void revealItemInDir(t.local)}><FolderOpen size={14} /></IconButton>
        {/if}
        {#if t.status === "running" || t.status === "queued" || t.status === "paused"}
          <IconButton label="Cancel" size={28} tip="left" onclick={() => transfers.cancel(t)}><X size={14} /></IconButton>
        {/if}
      </li>
    {:else}
      <li class="none">Nothing has been transferred yet.</li>
    {/each}
  </ul>
</section>

<style>
  .transfers {
    display: flex;
    flex-direction: column;
    max-height: inherit;
    overflow: hidden;
  }
  header {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
    padding: 8px 8px 8px 14px;
  }
  h3 {
    flex: 1;
    font-size: 13px;
    font-weight: 600;
    color: var(--text);
  }
  ul {
    min-height: 0;
    overflow-y: auto;
  }
  li {
    display: flex;
    gap: 10px;
    align-items: center;
    min-height: 48px;
    padding: 6px 8px 6px 14px;
    border-top: 1px solid var(--border);
  }
  .icon {
    display: grid;
    flex-shrink: 0;
    width: 16px;
    color: var(--text-muted);
    place-items: center;
  }
  .name,
  .says {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .name {
    font-size: 13px;
    color: var(--text);
  }
  .says {
    font-size: 12px;
    color: var(--text-muted);
  }
  .bad {
    color: var(--danger);
  }
  .track {
    display: block;
    height: 3px;
    margin-top: 5px;
    overflow: hidden;
    background: var(--surface-4);
    border-radius: 2px;
  }
  .fill {
    display: block;
    height: 100%;
    background: var(--accent);
    transform-origin: left;
    transition: transform var(--dur) linear;
  }
  li[data-status="paused"] .fill {
    background: var(--text-faint);
  }
  .none {
    font-size: 13px;
    color: var(--text-muted);
  }
</style>
