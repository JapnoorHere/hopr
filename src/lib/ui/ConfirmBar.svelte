<script lang="ts">
/** "Are you sure?" in place: a message, the action, and Cancel. Things that can't be undone are
 *  slid, not clicked. */
import type { Snippet } from "svelte";
import { appear } from "$lib/motion";
import Slide from "./Slide.svelte";

interface Props {
  tone?: "warning" | "danger";
  /** Accessible name of the question ("Confirm delete"). */
  label?: string;
  confirmLabel: string;
  onconfirm: () => void;
  oncancel: () => void;
  /** The question. */
  children: Snippet;
}

let { tone = "warning", label, confirmLabel, onconfirm, oncancel, children }: Props = $props();
</script>

<div class="bar" class:danger={tone === "danger"} role="alertdialog" aria-label={label} in:appear={{ y: -2, duration: 140 }}>
  <span class="msg">{@render children()}</span>
  <span class="actions">
    {#if tone === "danger"}
      <Slide label={confirmLabel} danger {onconfirm} />
      <button type="button" class="btn-ghost" onclick={oncancel}>Cancel</button>
    {:else}
      <button type="button" class="btn-ghost" onclick={oncancel}>Cancel</button>
      <button type="button" class="btn-primary" onclick={onconfirm}>{confirmLabel}</button>
    {/if}
  </span>
</div>

<style>
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px 16px;
    padding: 12px 12px 12px 20px;
    font-size: 15px;
    background: var(--surface-2);
    border-radius: var(--radius-lg);
  }
  .bar.danger {
    background: var(--danger-soft);
  }
  .msg {
    flex: 1 1 200px;
    min-width: 0;
  }
  .actions {
    display: flex;
    gap: 6px;
    align-items: center;
    margin-left: auto;
  }
  .danger .actions {
    flex: 1 1 340px;
  }
</style>
