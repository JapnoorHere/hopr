<script lang="ts">
import type { Snippet } from "svelte";
import Kbd from "./Kbd.svelte";

interface Props {
  label: string;
  shortcut?: string;
  active?: boolean;
  /** A toggle: whether it is on (announced to screen readers). */
  pressed?: boolean;
  disabled?: boolean;
  tip?: "right" | "left" | "bottom" | "bottom-start" | "bottom-end" | "top";
  size?: number;
  onclick?: () => void;
  children: Snippet;
}

let {
  label,
  shortcut,
  active = false,
  pressed,
  disabled = false,
  tip = "bottom",
  size = 40,
  onclick,
  children,
}: Props = $props();
</script>

<button
  type="button"
  class="btn"
  class:active
  aria-label={label}
  aria-pressed={pressed}
  {disabled}
  {onclick}
  onpointerup={(e) => e.currentTarget.blur()}
  data-tip={tip}
  style:width="{size}px"
  style:height="{size}px"
>
  {@render children()}
  <span class="tip" role="tooltip">
    {label}
    {#if shortcut}<Kbd keys={shortcut} />{/if}
  </span>
</button>

<style>
  .btn {
    position: relative;
    display: grid;
    flex-shrink: 0;
    place-items: center;
    color: var(--text-muted);
    border-radius: 50%;
    transition:
      background var(--dur-fast) var(--ease-out),
      color var(--dur-fast) var(--ease-out),
      transform var(--dur-instant) var(--ease-out);
  }
  /* Press feedback: a quick dip, so every click is felt. */
  .btn:active:not(:disabled) {
    transform: scale(0.92);
  }
  .btn:hover:not(:disabled),
  .btn[aria-expanded="true"] {
    color: var(--text);
    background: var(--surface-4);
  }
  .btn.active {
    color: var(--tonal-fg);
    background: var(--tonal);
  }
  .btn:disabled {
    opacity: 0.4;
  }
  /* A mouse click drops focus (pointerup), so this ring only shows for the keyboard. */
  .btn:focus-visible {
    color: var(--text);
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  /* The name, after a moment: light on dark in light themes, and the other way round. */
  .tip {
    position: absolute;
    z-index: 90;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 5px 11px;
    font-size: 14px;
    font-weight: 500;
    white-space: nowrap;
    color: var(--primary-fg);
    pointer-events: none;
    background: var(--primary);
    border-radius: 10px;
    opacity: 0;
    translate: var(--tip-from, 0 3px);
    transition:
      opacity var(--dur-fast) var(--ease-out),
      translate var(--dur) var(--ease-out);
  }
  .tip :global(kbd) {
    color: inherit;
    background: none;
    opacity: 0.7;
  }
  .btn:hover .tip,
  .btn:focus-visible .tip {
    opacity: 1;
    translate: 0 0;
    transition-delay: 400ms;
  }
  .btn[aria-expanded="true"] .tip {
    opacity: 0;
  }
  [data-tip="right"] {
    --tip-from: -4px 0;
  }
  [data-tip="left"] {
    --tip-from: 4px 0;
  }
  [data-tip="top"] {
    --tip-from: 0 -3px;
  }
  [data-tip="left"] .tip {
    top: 50%;
    right: calc(100% + 8px);
    transform: translateY(-50%);
  }
  [data-tip="right"] .tip {
    top: 50%;
    left: calc(100% + 8px);
    transform: translateY(-50%);
  }
  [data-tip="bottom"] .tip {
    top: calc(100% + 6px);
    left: 50%;
    transform: translateX(-50%);
  }
  [data-tip="bottom-start"] .tip {
    top: calc(100% + 6px);
    left: 0;
  }
  [data-tip="bottom-end"] .tip {
    top: calc(100% + 6px);
    right: 0;
  }
  [data-tip="top"] .tip {
    bottom: calc(100% + 6px);
    left: 50%;
    transform: translateX(-50%);
  }
</style>
