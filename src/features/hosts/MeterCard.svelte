<script lang="ts">
/** One measure of a server: the fill rises to where it is, and the number counts along with it. */
import { cubicOut } from "svelte/easing";
import { Tween } from "svelte/motion";
import { motion } from "$lib/platform";
import type { Meter } from "./glance";

let { meter: m, index }: { meter: Meter; index: number } = $props();

const MS = 700;
const part = new Tween(0, { easing: cubicOut });
let first = true;
$effect(() => {
  // The cards start one after another, the first time only.
  void part.set(m.part ?? 0, { duration: motion(MS), delay: first ? motion(index * 160) : 0 });
  first = false;
});
/** The percentage is the big number already. */
const more = $derived(m.value.replace(/^\d+% ?·? ?/, ""));
const word = $derived(m.level === "full" ? "Almost full" : m.level === "high" ? "Busy" : "");
</script>

<div class="meter" data-level={m.level}>
  {#if m.part !== null}
    <span class="fill mesh" style:transform="translateY({100 - part.current * 100}%)" aria-hidden="true"></span>
  {/if}
  <span class="name" title={m.name}>{m.name}</span>
  {#if m.part !== null}
    <span class="big tabular" role="meter" aria-label={m.name} aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(m.part * 100)} aria-valuetext={m.value}>{Math.round(part.current * 100)}<small>%</small></span>
    <span class="more tabular">{#if word}<b>{word}</b>{/if}{more}</span>
  {:else}
    <span class="more tabular">{m.value}</span>
  {/if}
</div>

<style>
  .meter {
    position: relative;
    isolation: isolate;
    display: flex;
    flex-direction: column;
    min-height: 138px;
    padding: 14px 16px;
    overflow: hidden;
    background: var(--surface-2);
    border-radius: var(--radius-lg);
  }
  .fill {
    position: absolute;
    inset: 0;
    z-index: -1;
    mask:
      var(--wave) 0 0 / 160px 12px repeat-x,
      linear-gradient(black 0 0) 0 11px / 100% 100% no-repeat;
  }
  [data-level="high"] .fill {
    background: color-mix(in oklab, var(--warning) 34%, var(--surface-2));
  }
  [data-level="full"] .fill {
    background: color-mix(in oklab, var(--danger) 30%, var(--surface-2));
  }
  .name {
    overflow: hidden;
    font-size: 14px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .big {
    margin-top: auto;
    font-size: 40px;
    line-height: 1.05;
    letter-spacing: -0.04em;
  }
  small {
    margin-left: 2px;
    font-size: 18px;
    opacity: 0.65;
  }
  .more {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 8px;
    font-size: 14px;
    line-height: 1.3;
  }
  b {
    padding: 0 9px;
    font-weight: 400;
    color: var(--badge-fg);
    background: var(--badge);
    border-radius: var(--round);
  }
  [data-level="full"] b {
    color: var(--bg);
    background: var(--danger);
  }
</style>
