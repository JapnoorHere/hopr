<script lang="ts">
/** The look the password dialogs share. */
import type { Snippet } from "svelte";
import { sink, springIn } from "$lib/motion";
import Modal from "$lib/ui/Modal.svelte";

interface Props {
  title: string;
  onclose: () => void;
  onsubmit: () => void;
  form?: HTMLFormElement;
  children: Snippet;
  footer: Snippet;
}
let { title, onclose, onsubmit, form = $bindable(), children, footer }: Props = $props();
</script>

<Modal label={title} {onclose} layer={95}>
  <form
    class="dialog"
    novalidate
    autocomplete="off"
    bind:this={form}
    onsubmit={(e) => {
      e.preventDefault();
      onsubmit();
    }}
    in:springIn={{ y: 10, scale: 0.97 }}
    out:sink={{ y: 6, scale: 0.98, duration: 120 }}
  >
    <h2>{title}</h2>
    {@render children()}
    <footer>{@render footer()}</footer>
  </form>
</Modal>

<style>
  .dialog {
    display: flex;
    flex-direction: column;
    gap: 18px;
    width: min(520px, calc(100vw - 32px));
    max-height: var(--room);
    padding: 28px;
    overflow-y: auto;
    font-size: 14px;
    line-height: 1.5;
    color: var(--text-muted);
    background: var(--surface-3);
    border-radius: var(--radius-xl);
    box-shadow: var(--shadow-pop);
  }
  h2 {
    font-size: 22px;
    font-weight: 400;
    line-height: 1.3;
    color: var(--text);
  }
  .dialog :global(label:not(.check)) {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .dialog :global(label:not(.check) > span) {
    color: var(--text);
  }
  .dialog :global(b) {
    font-weight: 400;
    color: var(--text);
  }
  footer {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
  }
</style>
