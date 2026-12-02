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
  <h2>{progress.stage === "ready" ? "Connected" : `Connecting to ${label}`}</h2>
  {#if address}<p class="say tabular">{address}</p>{/if}
  <span class="sr-only">{now}</span>
</div>

<ol aria-label="Steps">
  {#each STEPS as s (s.label)}
    {@const part = stepState(progress, s.stages)}
    <li data-part={part}>
      <span class="at">
        {#if part === "done"}<span in:pop><Check size={18} /></span>
        {:else if part === "broken"}<Warning size={18} />
        {:else if part === "active"}<span class="spin"></span>
        {:else}<span class="dot"></span>{/if}
      </span>
      {s.label}
      {#if part === "active" && progress.stage === "login" && progress.method}<span class="text-muted" in:appear>{now.replace("Logging in ", "")}</span>{/if}
    </li>
  {/each}
</ol>

<p class="say wait tabular">
  {#if progress.waking && !progress.failed}
    <span in:appear>It didn't answer, so Hopr woke it. Starting can take a minute or two. {elapsed} s</span>
  {:else if elapsed >= 8}
    <span in:appear>Still trying after {elapsed} s. The server may be busy, or a firewall may block it.</span>
  {:else if elapsed >= 3}
    <span in:appear>{elapsed} s</span>
  {/if}
</p>
<button type="button" class="btn-secondary" title="Cancel (Esc)" onclick={oncancel}>Cancel</button>

<style>
  ol {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  li {
    display: flex;
    gap: 12px;
    align-items: center;
    color: var(--text-faint);
    transition: color var(--dur) var(--ease-out);
  }
  li[data-part="done"] {
    color: var(--text-muted);
  }
  li[data-part="active"] {
    font-weight: 500;
    color: var(--text);
  }
  li[data-part="active"] .text-muted {
    font-weight: 400;
  }
  li[data-part="broken"] {
    color: var(--danger);
  }
  .at {
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
  }
  [data-part="done"] .at {
    color: var(--success);
  }
  .dot {
    width: 8px;
    height: 8px;
    background: var(--border-control);
    border-radius: 50%;
  }
  .spin {
    width: 16px;
    height: 16px;
    border: 2px solid var(--surface-4);
    border-top-color: var(--accent);
    border-radius: 50%;
    animation: step-spin 800ms linear infinite;
  }
  .wait {
    min-height: 22px;
  }
  @keyframes step-spin {
    to {
      rotate: 1turn;
    }
  }
  :global(:root:not([data-motion="full"])) .spin {
    animation-duration: 2.4s;
  }
</style>
