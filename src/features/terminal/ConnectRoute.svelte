<script lang="ts">
/** The way to a server that is reached through others: this computer, the jump servers, the server. */
import { CaretRight, Check, Warning } from "$lib/icons";
import { pop } from "$lib/motion";
import { linkState, nodeState, type Progress } from "./connect";

let { progress, names }: { progress: Progress; names: string[] } = $props();
</script>

{#if names.length > 1}
  <p class="route" aria-label="The way there">
    <span class="hop" data-part="done">This computer</span>
    {#each names as name, i (i)}
      {@const link = linkState(progress, i + 1)}
      {@const node = nodeState(progress, i + 1)}
      {@const rtt = progress.rtts.at(i)}
      <CaretRight size={16} class="shrink-0 text-faint" />
      <span class="hop" data-part={link === "broken" || node === "broken" ? "broken" : node === "done" ? "done" : link === "active" || node === "active" ? "active" : "idle"}>
        <span class="truncate" title={name}>{name}</span>
        {#if node === "done"}<span in:pop><Check size={16} /></span>
        {:else if link === "broken" || node === "broken"}<span in:pop><Warning size={16} /></span>{/if}
        {#if rtt !== null && rtt !== undefined}<span class="tabular text-faint">{Math.round(rtt)} ms</span>{/if}
      </span>
    {/each}
  </p>
{/if}

<style>
  .route {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 8px;
    align-items: center;
    justify-content: center;
    max-width: 100%;
    font-size: 14px;
    color: var(--text-muted);
  }
  .hop {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    min-width: 0;
    max-width: 220px;
    transition: color var(--dur) var(--ease-out);
  }
  .hop :global(svg) {
    color: var(--success);
  }
  [data-part="active"] {
    font-weight: 400;
    color: var(--text);
  }
  [data-part="broken"],
  [data-part="broken"] :global(svg) {
    color: var(--danger);
  }
</style>
