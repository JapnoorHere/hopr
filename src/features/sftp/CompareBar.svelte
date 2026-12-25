<script lang="ts">
/** What the two folders differ in, and the copies that would settle it. */
import { ArrowLeft, ArrowRight, Check, X } from "phosphor-svelte";
import { expand } from "$lib/motion";
import IconButton from "$lib/ui/IconButton.svelte";
import type { Comparison } from "./compare";
import { comparing } from "./comparing.svelte";
import { files } from "./files.svelte";
import { countOf } from "./format";
import { local } from "./local.svelte";

let { result }: { result: Comparison } = $props();
const same = $derived(result.local.size === 0 && result.remote.size === 0);
/** Same time, other size: neither is newer, so a person has to choose. */
const unclear = $derived([...result.local.values()].filter((m) => m === "differs").length);
</script>

<div class="compare" role="region" aria-label="Comparison" transition:expand={{ duration: 180 }}>
  {#if same}
    <Check size={15} weight="bold" class="shrink-0 text-success" />
    <span class="says" role="status">Both folders have the same files.</span>
  {:else}
    {#if result.upload.length}
      <button type="button" class="btn-secondary" onclick={() => files.upload(result.upload)}>
        <span class="what">Upload {countOf(result.upload)}</span> <ArrowRight size={13} />
      </button>
    {/if}
    {#if result.download.length}
      <button type="button" class="btn-secondary" onclick={() => files.download(result.download, local.cwd)}>
        <ArrowLeft size={13} /> <span class="what">Download {countOf(result.download)}</span>
      </button>
    {/if}
    <span class="says" role="status">
      {#if unclear}{unclear === 1 ? "1 file differs" : `${unclear} files differ`} in size only. Choose yourself.{/if}
    </span>
    <label class="check"><input type="checkbox" bind:checked={comparing.onlyDifferent} /> Only differences</label>
  {/if}
  <IconButton label="Stop comparing" size={28} tip="left" onclick={() => (comparing.on = false)}><X size={14} /></IconButton>
</div>

<style>
  .compare {
    display: flex;
    flex-shrink: 0;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    padding: 6px 6px 6px 8px;
    font-size: 13px;
    background: var(--surface-1);
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  .what {
    max-width: 200px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .says {
    flex: 1;
    min-width: 0;
    color: var(--text-muted);
  }
</style>
