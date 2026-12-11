<script lang="ts">
/** It didn't work: why, what to try, and the ways on. */
import type { AppError } from "$lib/ipc";
import { shake } from "$lib/motion";
import { nextStep } from "./state";

interface Props {
  error: AppError;
  where: string;
  local: boolean;
  onclose: () => void;
  onedit: () => void;
  onretry: () => void;
  oncopy: (text: string) => void;
}

let { error, where, local, onclose, onedit, onretry, oncopy }: Props = $props();

function shaken(node: HTMLElement) {
  requestAnimationFrame(() => shake(node, 8));
}
</script>

<div class="failed" role="alert" use:shaken>
  <h2>{error.message}</h2>
  <p class="say tabular">{where}</p>
  {#if nextStep(error.code)}<p class="say">{nextStep(error.code)}</p>{/if}
</div>
{#if error.detail}
  <details>
    <summary>Technical details</summary>
    <pre>{error.detail}</pre>
    <button type="button" class="btn-ghost btn-sm" onclick={() => oncopy(`${error.message}\n${error.detail}`)}>Copy details</button>
  </details>
{/if}
<div class="do">
  <button type="button" class="btn-ghost" onclick={onclose}>Close</button>
  {#if !local}<button type="button" class="btn-secondary" onclick={onedit}>Edit connection</button>{/if}
  <button type="button" class="btn-primary" onclick={onretry}>Try again</button>
</div>

<style>
  .failed {
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  details {
    width: 100%;
    color: var(--text-muted);
    text-align: center;
  }
  summary {
    margin-inline: auto;
  }
  summary:hover {
    color: var(--text);
  }
  pre {
    padding: 14px 16px;
    margin: 12px 0 6px;
    font: 14px / 1.55 var(--font-mono);
    text-align: left;
    white-space: pre-wrap;
    background: var(--surface-2);
    border-radius: 16px;
    user-select: text;
    overflow-wrap: anywhere;
  }
</style>
