<script lang="ts">
import { flip } from "svelte/animate";
import { CheckCircle, Info, WarningCircle, X } from "$lib/icons";
import { pop, sink, springIn } from "$lib/motion";
import { motion } from "$lib/platform";
import { toast } from "./toast.svelte";
</script>

<div class="toaster" aria-live="polite">
  {#each toast.list as t (t.id)}
    <div
      class="toast"
      data-kind={t.kind}
      role={t.kind === "error" ? "alert" : "status"}
      onpointerenter={() => toast.hold(t.id)}
      onpointerleave={() => toast.release(t.id)}
      in:springIn={{ y: 18, scale: 0.97 }}
      out:sink={{ y: 8, scale: 0.98 }}
      animate:flip={{ duration: motion(220) }}
    >
      <span class="icon" in:pop={{ delay: 90 }}>
        {#if t.kind === "success"}<CheckCircle size={20} />
        {:else if t.kind === "error"}<WarningCircle size={20} />
        {:else}<Info size={20} />{/if}
      </span>
      <span class="min-w-0 flex-1 words">{t.text}</span>
      {#if t.action}
        <button
          type="button"
          class="act"
          onclick={() => {
            t.action?.run();
            toast.dismiss(t.id);
          }}>{t.action.label}</button
        >
      {/if}
      <button type="button" class="close" aria-label="Dismiss" onclick={() => toast.dismiss(t.id)}>
        <X size={16} />
      </button>
    </div>
  {/each}
</div>

<style>
  .toaster {
    position: fixed;
    right: 24px;
    /* Clear of the command box and of the transfers card. */
    bottom: calc(24px + var(--dock-room, 0px) + var(--card-room, 0px));
    z-index: 60;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 8px;
    max-width: min(460px, calc(100vw - 48px));
    pointer-events: none;
    transition: bottom var(--dur) var(--ease-out);
  }
  /* Save buttons, a transfer or a new version are in the same corner: messages go above. */
  :global(body:has([data-foot])) .toaster {
    margin-bottom: 60px;
  }
  /* A question before a dangerous command is there too: nothing may cover what it says. */
  :global(body:has([data-ask])) .toaster {
    top: calc(var(--head) + 12px);
    bottom: auto;
  }
  /* Light on dark in light themes, and the other way round: it is about now, not the page. */
  .toast {
    position: relative;
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 52px;
    padding: 7px 8px 7px 16px;
    color: var(--inverse-fg);
    pointer-events: auto;
    background: var(--inverse);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-pop);
  }
  .words {
    font-size: 15px;
    overflow-wrap: anywhere;
  }
  .icon {
    display: flex;
    opacity: 0.8;
  }
  .act {
    flex-shrink: 0;
    height: 36px;
    padding: 0 14px;
    font-weight: 400;
    background: color-mix(in oklab, var(--inverse-fg) 14%, transparent);
    border-radius: var(--round);
  }
  .act:hover {
    background: color-mix(in oklab, var(--inverse-fg) 24%, transparent);
  }
  .close {
    display: grid;
    flex-shrink: 0;
    place-items: center;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    opacity: 0.7;
  }
  .close:hover {
    background: color-mix(in oklab, var(--inverse-fg) 14%, transparent);
    opacity: 1;
  }
  :is(.act, .close):focus-visible {
    outline-color: var(--inverse-fg);
  }
</style>
