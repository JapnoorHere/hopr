<script lang="ts">
/** A part of the host editor that starts closed and says what is set in it. */

import type { Snippet } from "svelte";
import { CaretRight } from "$lib/icons";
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
    <span class="caret" class:open><CaretRight size={16} /></span>
    <span class="title">{title}</span>
    {#if !open}<span class="says" class:set={!!says}>{says || "Nothing set"}</span>{/if}
  </button>
  {#if open}<div class="body" transition:expand={{ duration: 180 }}>{@render children()}</div>{/if}
</section>

<style>
  section {
    border-top: 1px solid var(--row-line);
  }
  .head {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 50px;
    margin-block: 2px;
    text-align: left;
    border-radius: var(--radius-sm);
    outline-offset: -2px;
  }
  .caret {
    color: var(--text-muted);
    transition: rotate var(--dur) var(--ease-out);
  }
  .head:hover .caret {
    color: var(--text);
  }
  .caret.open {
    rotate: 90deg;
  }
  .title {
    font-weight: 400;
  }
  .says {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font-size: 14px;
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
    gap: 18px;
    padding: 4px 0 22px;
  }
</style>
