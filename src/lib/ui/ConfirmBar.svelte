<script lang="ts">
/** "Are you sure?" in place: a message, Cancel, and the action. Danger for things that can't be undone. */
import type { Snippet } from "svelte";
import { appear } from "$lib/motion";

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
    <button type="button" class="btn-ghost btn-sm" onclick={oncancel}>Cancel</button>
    <button type="button" class={tone === "danger" ? "btn-danger solid btn-sm" : "btn-primary btn-sm"} onclick={onconfirm}>
      {confirmLabel}
    </button>
  </span>
</div>

<style>
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    padding: 10px 10px 10px 16px;
    font-size: 15px;
    background: var(--surface-2);
    border-radius: 18px;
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
    margin-left: auto;
  }
</style>
