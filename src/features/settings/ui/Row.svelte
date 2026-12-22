<script lang="ts">
/** One setting: its name and a line of help on the left, the control on the right. */
import type { Snippet } from "svelte";

interface Props {
  label: string;
  help?: string;
  /** The control needs the whole width: it goes under the text. */
  stacked?: boolean;
  /** Belongs to the setting above it. */
  sub?: boolean;
  /** The whole row is the label of its one control (switches, menus, sliders). */
  whole?: boolean;
  children: Snippet;
}

let { label, help, stacked = false, sub = false, whole = false, children }: Props = $props();
</script>

<svelte:element this={whole ? "label" : "div"} class="set-row" class:stacked class:sub data-row>
  <span class="text">
    <span class="name">{label}</span>
    {#if help}<span class="help">{help}</span>{/if}
  </span>
  <span class="control">{@render children()}</span>
</svelte:element>

<style>
  .set-row {
    display: flex;
    gap: 24px;
    align-items: center;
    justify-content: space-between;
    min-height: var(--row, 52px);
    padding: var(--row-pad, 10px) 16px;
  }
  .set-row:not(:first-child) {
    border-top: 1px solid var(--border);
  }
  .text {
    flex: 1;
    min-width: 0;
  }
  .name,
  .help {
    display: block;
  }
  .name {
    font-size: 13px;
    color: var(--text);
  }
  .help {
    margin-top: 2px;
    font-size: 12.5px;
    line-height: 1.45;
    color: var(--text-muted);
  }
  .control {
    display: flex;
    flex-shrink: 0;
    gap: 8px;
    align-items: center;
    justify-content: flex-end;
    max-width: 60%;
  }
  .stacked {
    flex-direction: column;
    gap: 10px;
    align-items: stretch;
  }
  .stacked .control {
    display: block;
    max-width: none;
  }
  .sub {
    padding-left: 32px;
  }
  @container settings (max-width: 520px) {
    .set-row {
      gap: 12px;
      padding: 10px 12px;
    }
  }
</style>
