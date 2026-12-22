<script lang="ts">
/** A snippet's command with its placeholders coloured. */
import { parts } from "./template";

let { body }: { body: string } = $props();
</script>

{#each parts(body) as p, i (i)}{#if p.kind === "text"}{p.text}{:else}<span class={p.kind}>{p.text}</span>{/if}{/each}

<style>
  span {
    border-radius: 3px;
  }
  .blank {
    color: var(--accent);
    background: color-mix(in oklab, var(--accent) 14%, transparent);
  }
  .builtin {
    color: var(--success);
    background: color-mix(in oklab, var(--success) 12%, transparent);
  }
  .secret {
    color: var(--warning);
    background: color-mix(in oklab, var(--warning) 12%, transparent);
  }
</style>
