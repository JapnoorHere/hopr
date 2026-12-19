<script lang="ts">
/** A host's environment: icon and full word, so it never depends on colour alone. */
import { Code, Flask, WarningOctagon } from "phosphor-svelte";
import type { Environment } from "$lib/ipc";
import { ENVIRONMENTS } from "./filter";

let { env }: { env: Environment } = $props();
</script>

{#if env !== "none"}
  <span class="env" data-env={env}>
    {#if env === "prod"}<WarningOctagon size={13} weight="fill" />{:else if env === "staging"}<Flask
        size={13}
        weight="fill"
      />{:else}<Code size={13} weight="bold" />{/if}
    {ENVIRONMENTS[env]}
  </span>
{/if}

<style>
  .env {
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    gap: 4px;
    height: 20px;
    padding: 0 7px 0 5px;
    font-size: 12px;
    color: var(--text-muted);
    background: var(--surface-3);
    border-radius: 5px;
  }
  .env[data-env="prod"] {
    color: var(--danger);
    background: color-mix(in oklab, var(--danger) 14%, transparent);
  }
  .env[data-env="staging"] {
    color: var(--warning);
    background: color-mix(in oklab, var(--warning) 14%, transparent);
  }
</style>
