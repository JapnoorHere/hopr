<script module lang="ts">
/** Titles that have had their entrance. Each has it once while Hopsh runs. */
const seen = new Set<string>();
</script>

<script lang="ts">
/**
 * The big words of a screen you see once in a while (first run, unlock, the profiles, an empty
 * page). They sharpen from left to right, then a bright edge passes and leaves them dark.
 * `before`: a quieter first line. Screen readers get plain text.
 */
import { untrack } from "svelte";
import { motionLevel } from "$lib/platform";

interface Props {
  text: string;
  before?: string;
  level?: 1 | 2;
}
let { text, before = "", level = 1 }: Props = $props();

const STEP_MS = 17;
const letters = (s: string) => [...new Intl.Segmenter().segment(s)].map((x) => x.segment);
/** Letters and the time each starts; none when it was seen before or nothing should move. */
const parts = $derived.by(() => {
  const key = `${before}|${text}`;
  if (untrack(() => seen.has(key)) || motionLevel() !== "full") return null;
  seen.add(key);
  const a = letters(before);
  return { a, b: letters(text), sweep: (a.length + text.length) * STEP_MS + 260 };
});
</script>

{#snippet run(list: string[], from: number, key: boolean)}{#each list as c, i (i)}<span class:key style:--at="{(from + i) * STEP_MS}ms" style:--turn="{(parts?.sweep ?? 0) + i * 26}ms">{c}</span>{/each}{/snippet}

<svelte:element this={`h${level}`} class="title" aria-label={before ? `${before} ${text}` : text}>
  {#if before}<span class="before" aria-hidden="true">{#if parts}{@render run(parts.a, 0, false)}{:else}{before}{/if}</span>{/if}
  <span aria-hidden="true">{#if parts}{@render run(parts.b, parts.a.length, true)}{:else}{text}{/if}</span>
</svelte:element>

<style>
  .title {
    font-size: 34px;
    line-height: 1.16;
    letter-spacing: -0.03em;
    color: var(--text);
    text-wrap: balance;
  }
  h2.title {
    font-size: 26px;
  }
  .title > span {
    display: block;
  }
  .before {
    color: var(--text-quiet);
  }
  .title span span {
    animation: sharpen 420ms var(--at) var(--ease-out) backwards;
  }
  .title .key {
    animation:
      sharpen 420ms var(--at) var(--ease-out) backwards,
      turn 420ms var(--turn) var(--ease-in-out) backwards;
  }
  @keyframes sharpen {
    from {
      opacity: 0;
      filter: blur(8px);
    }
  }
  @keyframes turn {
    from {
      color: var(--text-quiet);
    }
    55% {
      color: var(--live);
    }
  }
</style>
