<script lang="ts">
/** Settings that belong together: a small heading over one card of rows. */
import type { Snippet } from "svelte";

interface Props {
  title?: string;
  /** One line under the heading. */
  help?: string;
  /** Next to the heading, on the right. */
  tools?: Snippet;
  /** No card around it (galleries, lists with their own look). */
  plain?: boolean;
  children: Snippet;
}

let { title, help, tools, plain = false, children }: Props = $props();
</script>

<section class="set-group" data-group aria-label={title}>
  {#if title || tools}
    <header>
      <div>
        {#if title}<h3>{title}</h3>{/if}
        {#if help}<p>{help}</p>{/if}
      </div>
      {@render tools?.()}
    </header>
  {/if}
  <div class={plain ? "" : "card"}>{@render children()}</div>
</section>

<style>
  .set-group + :global(.set-group) {
    margin-top: 28px;
  }
  header {
    display: flex;
    gap: 12px;
    align-items: flex-end;
    justify-content: space-between;
    margin-bottom: 8px;
  }
  h3 {
    font-size: 13px;
    font-weight: 600;
    color: var(--text);
  }
  header p {
    margin-top: 2px;
    font-size: 12.5px;
    color: var(--text-muted);
  }
  .card {
    background: var(--surface-1);
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
</style>
