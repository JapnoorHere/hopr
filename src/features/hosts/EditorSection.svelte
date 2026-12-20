<script lang="ts">
/** A part of the host editor that starts closed and says what is set in it. */
import { CaretRight } from "phosphor-svelte";
import type { Snippet } from "svelte";
import { expand } from "$lib/motion";

interface Props {
  title: string;
  /** What is set inside ("via bastion-1"); "" = nothing. */
  says: string;
  open: boolean;
  onopenchange: (open: boolean) => void;
  children: Snippet;
}

let { title, says, open, onopenchange, children }: Props = $props();
</script>

<section>
  <button type="button" class="head" aria-expanded={open} onclick={() => onopenchange(!open)}>
    <span class="caret" class:open><CaretRight size={12} weight="bold" /></span>
    <span class="title">{title}</span>
    {#if !open}<span class="says" class:set={!!says}>{says || "Nothing set"}</span>{/if}
  </button>
  {#if open}<div class="body" transition:expand={{ duration: 180 }}>{@render children()}</div>{/if}
</section>

<style>
  section {
    border-top: 1px solid var(--border);
  }
  .head {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    min-height: 44px;
    text-align: left;
    border-radius: var(--radius-sm);
    outline-offset: -2px;
  }
  .head:hover .title {
    color: var(--accent);
  }
  .caret {
    color: var(--text-muted);
    transition: rotate var(--dur) var(--ease-out);
  }
  .caret.open {
    rotate: 90deg;
  }
  .title {
    font-size: 13px;
    font-weight: 600;
    color: var(--text);
  }
  .says {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font-size: 12px;
    color: var(--text-faint);
    text-align: right;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .says.set {
    color: var(--text-muted);
  }
  .body {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 4px 0 16px;
  }
</style>
