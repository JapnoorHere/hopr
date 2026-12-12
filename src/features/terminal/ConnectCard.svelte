<script lang="ts">
/** While it connects: what is happening now, the steps left, and a way out. */
import { onDestroy } from "svelte";
import { Check, Warning } from "$lib/icons";
import { appear, pop } from "$lib/motion";
import { type Progress, STEPS, stageLabel, stepState } from "./connect";

let {
  progress,
  names,
  label,
  address,
  oncancel,
}: {
  progress: Progress;
  names: string[];
  label: string;
  address: string | null;
  oncancel: () => void;
} = $props();

const now = $derived(stageLabel(progress, names));

// Slow connections get a quiet timer, then a hint about what might be wrong.
const started = Date.now();
let elapsed = $state(0);
const tick = setInterval(() => (elapsed = Math.floor((Date.now() - started) / 1000)), 1000);
onDestroy(() => clearInterval(tick));
</script>

<div role="status" aria-live="polite">
  {#key progress.stage === "ready"}
    <h2>{progress.stage === "ready" ? "Connected" : `Connecting to ${label}`}</h2>
  {/key}
  {#if address}<p class="say tabular">{address}</p>{/if}
  <span class="sr-only">{now}</span>
</div>

<ol aria-label="Steps">
  {#each STEPS as s (s.label)}
    {@const part = stepState(progress, s.stages)}
    <li data-part={part}>
      <span class="dot"></span>
      <span class="flex-1 whitespace-nowrap">{s.label}</span>
      {#if part === "active" && progress.stage === "login" && progress.method}<span class="truncate text-muted" in:appear>{now.replace("Logging in ", "")}</span>{/if}
      {#if part === "done"}<span in:pop><Check size={18} /></span>
      {:else if part === "broken"}<Warning size={18} />{/if}
    </li>
  {/each}
</ol>

<p class="say wait tabular">
  {#if progress.waking && !progress.failed}
    <span in:appear>It didn't answer, so Hopsh woke it. Starting can take a minute or two. {elapsed} s</span>
  {:else if elapsed >= 8}
    <span in:appear>Still trying after {elapsed} s. The server may be busy, or a firewall may block it.</span>
  {:else if elapsed >= 3}
    <span in:appear>{elapsed} s</span>
  {/if}
</p>
<button type="button" class="btn-secondary" title="Cancel (Esc)" onclick={oncancel}>Cancel</button>

<style>
  ol {
    width: 100%;
    padding: 8px 20px;
    background: var(--surface-2);
    border-radius: var(--radius-lg);
  }
  li {
    display: flex;
    gap: 12px;
    align-items: center;
    min-height: 40px;
    color: var(--text-muted);
    transition: color var(--dur) var(--ease-out);
  }
  li[data-part="active"],
  li[data-part="done"] {
    color: var(--text);
  }
  li[data-part="broken"] {
    color: var(--danger);
  }
  li :global(svg) {
    color: var(--success);
  }
  li[data-part="broken"] :global(svg) {
    color: var(--danger);
  }
  .dot {
    flex-shrink: 0;
    width: 8px;
    height: 8px;
    background: color-mix(in oklab, var(--border-control) 60%, transparent);
    border-radius: 50%;
    transition: background-color var(--dur) var(--ease-out);
  }
  [data-part="active"] .dot {
    background: var(--text);
    animation: pulse 1s ease-in-out infinite alternate;
  }
  :global([data-still]) .dot {
    animation-play-state: paused;
  }
  [data-part="done"] .dot {
    background: var(--live);
  }
  [data-part="broken"] .dot {
    background: var(--danger);
  }
  .wait {
    min-height: 22px;
    margin-bottom: -8px;
  }
  @container stage (max-height: 460px) {
    ol {
      padding-block: 4px;
    }
    li {
      min-height: 32px;
    }
    .wait:empty {
      display: none;
    }
  }
  @keyframes pulse {
    to {
      opacity: 0.25;
    }
  }
</style>
