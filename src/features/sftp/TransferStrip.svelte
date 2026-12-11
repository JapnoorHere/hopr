<script lang="ts">
/** What is moving right now, at the bottom of Files. It opens to the whole list. */
import { ArrowDown, ArrowUp, CaretUp, Check, Pause, Play, WarningCircle, X } from "$lib/icons";
import { expand } from "$lib/motion";
import IconButton from "$lib/ui/IconButton.svelte";
import { formatSpeed, timeLeft } from "./format";
import TransferList from "./TransferList.svelte";
import { transfers } from "./transfers.svelte";

/** `floating`: in a card of its own, over another page. */
let { floating = false }: { floating?: boolean } = $props();

const sum = $derived(transfers.summary);
const now = $derived(transfers.active.find((t) => t.status === "running") ?? transfers.active[0]);
</script>

{#if transfers.shown}
  <div class="strip" data-foot={floating || transfers.open ? undefined : ""} class:floating transition:expand={{ duration: 180 }}>
    {#if transfers.open}
      <div class="list" transition:expand={{ duration: 180 }}><TransferList /></div>
    {:else}
      <div class="now">
        {#if now}
          {#if now.direction === "upload"}<ArrowUp size={18} class="shrink-0 text-accent" />{:else}<ArrowDown size={18} class="shrink-0 text-accent" />{/if}
          <span class="name">{now.name}{#if sum.count > 1}<span class="text-muted">{" "}and {sum.count - 1} more</span>{/if}</span>
          <span class="track" role="progressbar" aria-label="Transfers" aria-valuenow={sum.percent} aria-valuemin="0" aria-valuemax="100">
            <span class="fill" class:paused={sum.paused} style:transform="scaleX({sum.percent / 100})"></span>
          </span>
          <span class="facts tabular">{sum.percent}%</span>
          <span class="facts more tabular">{sum.paused ? "Paused" : [sum.speed ? formatSpeed(sum.speed) : "", timeLeft(sum.left, sum.speed)].filter(Boolean).join(" · ")}</span>
          <IconButton label={sum.paused ? "Resume" : "Pause"} size={32} tip="left" onclick={() => (sum.paused ? transfers.resumeAll() : transfers.pauseAll())}>
            {#if sum.paused}<Play size={16} />{:else}<Pause size={16} />{/if}
          </IconButton>
          <IconButton label="Cancel" size={32} tip="left" onclick={() => transfers.cancelAll()}><X size={16} /></IconButton>
        {:else if sum.failed}
          <WarningCircle size={18} weight="fill" class="shrink-0 text-danger" />
          <span class="name flex-1">{sum.failed === 1 ? `${transfers.failed[0]?.name} didn't make it` : `${sum.failed} files didn't make it`}</span>
          <button type="button" class="btn-ghost" onclick={() => transfers.retryFailed()}>Try again</button>
          <IconButton label="Dismiss" size={32} tip="left" onclick={() => transfers.clear()}><X size={16} /></IconButton>
        {:else}
          <Check size={18} class="shrink-0 text-success" />
          <span class="name flex-1" role="status">{transfers.fresh === 1 ? "1 file" : `${transfers.fresh} files`} transferred</span>
        {/if}
        <IconButton label="Show all transfers" size={32} tip="left" onclick={() => (transfers.open = true)}><CaretUp size={16} /></IconButton>
      </div>
    {/if}
  </div>
{/if}

<style>
  .strip {
    flex-shrink: 0;
    background: var(--surface-2);
    border-radius: var(--radius-lg);
  }
  .floating {
    background: none;
  }
  .list {
    display: flex;
    flex-direction: column;
    max-height: min(280px, 40vh);
  }
  .now {
    display: flex;
    gap: 10px;
    align-items: center;
    height: 48px;
    padding: 0 8px 0 18px;
    font-size: 14px;
  }
  .name {
    min-width: 0;
    overflow: hidden;
    color: var(--text);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .track {
    flex: 1;
    min-width: 40px;
    height: 4px;
    overflow: hidden;
    background: var(--surface-4);
    border-radius: 2px;
  }
  .fill {
    display: block;
    height: 100%;
    background: var(--live);
    transform-origin: left;
    transition: transform var(--dur) linear;
  }
  .fill.paused {
    background: var(--text-faint);
  }
  .facts {
    flex-shrink: 0;
    font-size: 14px;
    color: var(--text-muted);
  }
  @container page (max-width: 520px) {
    .more {
      display: none;
    }
  }
</style>
