<script lang="ts">
/** What a server is for, in a full word: only production has a colour of its own. */
import type { Environment } from "$lib/ipc";
import { ENVIRONMENTS } from "./filter";

let { env }: { env: Environment } = $props();
</script>

{#if env !== "none"}
  <span class="tag" class:prod={env === "prod"} class:staging={env === "staging"} data-env={env}>{ENVIRONMENTS[env]}</span>
{/if}

<style>
  .staging {
    color: var(--warning);
  }
</style>
