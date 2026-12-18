<script lang="ts">
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { ArrowDown, ArrowUp, Check } from "phosphor-svelte";
import { flip } from "svelte/animate";
import type { Transfer } from "$lib/ipc";
import { appear, pop, sink, springIn } from "$lib/motion";
import { motion } from "$lib/platform";
import { formatSize, formatSpeed } from "./format";
import { transfers } from "./transfers.svelte";

function label(t: Transfer): string {
  if (t.status === "running") {
    return `${formatSize(t.done)} of ${formatSize(t.size)} · ${formatSpeed(t.speed)}`;
  }
  if (t.status === "failed") return t.error ?? "Failed";
  return `${t.status[0]?.toUpperCase()}${t.status.slice(1)}`;
}

function pct(t: Transfer): number {
  if (t.size > 0) return Math.min(100, Math.round((t.done / t.size) * 100));
  return t.status === "done" ? 100 : 0;
}
</script>

<div class="wrap">
  {#if transfers.open}
    <section class="panel" aria-label="Transfers" in:springIn={{ y: 12, scale: 0.97 }} out:sink={{ y: 8, scale: 0.98 }}>
      <header class="flex items-center gap-2 px-3 py-2">
        <h3 class="flex-1 text-sm font-medium text-fg">Transfers</h3>
        <button type="button" class="btn-ghost" onclick={() => transfers.clear()}>Clear finished</button>
        <button type="button" class="btn-ghost" onclick={() => (transfers.open = false)}>Close</button>
      </header>
      <ul class="list">
        {#each [...transfers.list].reverse() as t (t.id)}
          <li
            class="item"
            data-status={t.status}
            data-transfer={t.name}
            in:appear={{ y: 6, duration: 180 }}
            animate:flip={{ duration: motion(200) }}
          >
            <span class="text-faint">
              {#if t.status === "done"}
                <span class="grid text-success" in:pop><Check size={13} weight="bold" /></span>
              {:else if t.direction === "upload"}<ArrowUp size={13} />{:else}<ArrowDown size={13} />{/if}
            </span>
            <span class="min-w-0 flex-1">
              <span class="block truncate text-sm text-fg">{t.name}</span>
              <span class="block truncate text-xs text-muted">{t.hostLabel} · {label(t)}</span>
              <span class="bar"><span class="fill" style:transform="scaleX({pct(t) / 100})"></span></span>
            </span>
            {#if t.status === "running" || t.status === "queued"}
              <button type="button" class="btn-ghost" onclick={() => transfers.pause(t)}>Pause</button>
              <button type="button" class="btn-ghost" onclick={() => transfers.cancel(t)}>Cancel</button>
            {:else if t.status === "paused"}
              <button type="button" class="btn-ghost" onclick={() => transfers.resume(t)}>Resume</button>
              <button type="button" class="btn-ghost" onclick={() => transfers.cancel(t)}>Cancel</button>
            {:else if t.status === "failed" || t.status === "cancelled"}
              <button type="button" class="btn-ghost" onclick={() => transfers.resume(t)}>Retry</button>
            {:else if t.status === "done" && t.direction === "download"}
              <button type="button" class="btn-ghost" onclick={() => revealItemInDir(t.local)}>Show</button>
            {/if}
          </li>
        {:else}
          <li class="p-3 text-sm text-muted">No transfers yet.</li>
        {/each}
      </ul>
    </section>
  {/if}
</div>

<style>
  .wrap {
    position: fixed;
    right: 16px;
    bottom: 36px;
    z-index: 35;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 8px;
  }
  .panel {
    width: 420px;
    max-height: 50vh;
    display: flex;
    flex-direction: column;
    background: var(--surface-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
  }
  .list {
    overflow-y: auto;
    padding: 0 8px 8px;
  }
  .item {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 4px;
    border-top: 1px solid var(--border);
  }
  .bar {
    display: block;
    height: 3px;
    margin-top: 4px;
    background: var(--surface-4);
    border-radius: 2px;
  }
  .fill {
    display: block;
    height: 100%;
    background: var(--accent);
    border-radius: 2px;
    transform-origin: left;
    transition:
      transform var(--dur-slow) var(--ease-out),
      background var(--dur) var(--ease-out);
  }
  /* A light runs along a transfer that is moving. */
  .item[data-status="running"] .fill {
    background:
      linear-gradient(90deg, transparent, color-mix(in oklab, white 35%, transparent), transparent) 0 0 / 40% 100% no-repeat,
      var(--accent);
    animation: fill-run 1.2s linear infinite;
  }
  .item[data-status="done"] .fill {
    background: var(--success);
  }
  @keyframes fill-run {
    from {
      background-position: -60% 0, 0 0;
    }
    to {
      background-position: 160% 0, 0 0;
    }
  }
  :global(:root[data-motion="reduced"]) .item[data-status="running"] .fill {
    animation: none;
  }
  .item[data-status="failed"] .fill {
    background: var(--danger);
  }
</style>
