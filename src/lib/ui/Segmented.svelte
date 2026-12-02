<script module lang="ts">
import type { Component } from "svelte";

export interface SegmentOption<V extends string = string> {
  id: V;
  label: string;
  icon?: Component<{ size?: number }>;
  /** Shown in the danger colour when chosen (e.g. a production environment). */
  danger?: boolean;
}
</script>

<script lang="ts" generics="T extends string">
import { slidingPill } from "$lib/motion";

interface Props {
  /** Accessible name of the group. */
  label: string;
  options: readonly SegmentOption<T>[];
  value: T;
  onchange: (value: T) => void;
  /** Sized to its content (toolbars) instead of filling the row (forms, settings). */
  compact?: boolean;
}

let { label, options, value, onchange, compact = false }: Props = $props();
</script>

<!-- One choice from a few: a radio group with a pill that slides to the chosen option. -->
<div class="segmented" class:compact role="radiogroup" aria-label={label} use:slidingPill>
  {#each options as o (o.id)}
    <button
      type="button"
      role="radio"
      aria-checked={value === o.id}
      class:on={value === o.id}
      class:danger={o.danger}
      title={compact ? o.label : undefined}
      onclick={() => onchange(o.id)}
    >
      {#if o.icon}<o.icon size={17} />{/if}
      {o.label}
    </button>
  {/each}
</div>

<style>
  .segmented {
    display: flex;
    padding: 3px;
    background: var(--surface-1);
    border-radius: var(--round);
  }
  :global(:root[data-scheme="light"]) .segmented {
    background: var(--surface-4);
  }
  button {
    display: inline-flex;
    flex: 1;
    align-items: center;
    justify-content: center;
    gap: 7px;
    height: 34px;
    padding: 0 12px;
    font-size: 15px;
    font-weight: 500;
    white-space: nowrap;
    color: var(--text-muted);
    border-radius: var(--round);
  }
  button:hover,
  button.on {
    color: var(--text);
  }
  button.on.danger {
    color: var(--danger);
  }
  .compact {
    display: inline-flex;
  }
  .compact button {
    flex: none;
    padding: 0 15px;
  }
</style>
