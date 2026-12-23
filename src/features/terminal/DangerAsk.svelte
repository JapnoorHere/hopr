<script lang="ts">
/** Before a command that is hard to take back runs on production. Enter alone never runs it. */
import { WarningOctagon } from "phosphor-svelte";
import { takeFocus } from "$lib/focus";
import { springIn } from "$lib/motion";
import type { Held } from "./assist.svelte";

let { held, onanswer }: { held: Held; onanswer: (run: boolean) => void } = $props();

const where = $derived(
  held.hosts.length === 1 ? held.hosts[0] : `${held.hosts.length} production hosts`,
);

function onkeydown(e: KeyboardEvent) {
  if (e.key !== "Escape") return;
  e.preventDefault();
  e.stopPropagation();
  onanswer(false);
}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="ask" role="alertdialog" tabindex="-1" aria-label="Run this on production?" {onkeydown} in:springIn={{ y: 8, scale: 0.98 }}>
  <span class="icon"><WarningOctagon size={20} weight="fill" /></span>
  <div class="body">
    <p class="title">This {held.what}</p>
    <p class="sub"><b>{where}</b> is production.</p>
    <code>{held.command}</code>
    <div class="actions">
      <button type="button" class="btn-secondary" onclick={() => onanswer(true)}>Run it</button>
      <button type="button" class="btn-primary" {@attach takeFocus} onclick={() => onanswer(false)}>Don’t run</button>
    </div>
  </div>
</div>

<style>
  .ask {
    position: absolute;
    right: 22px;
    bottom: 14px;
    z-index: 9;
    display: flex;
    gap: 12px;
    width: min(440px, calc(100% - 36px));
    padding: 16px;
    background: var(--surface-3);
    border: 1px solid color-mix(in oklab, var(--danger) 55%, var(--border));
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-pop);
  }
  .icon {
    flex: none;
    color: var(--danger);
  }
  .body {
    flex: 1;
    min-width: 0;
  }
  .title {
    font-size: 14px;
    font-weight: 600;
  }
  .sub {
    margin-top: 2px;
    font-size: 13px;
    color: var(--text-muted);
  }
  .sub b {
    font-weight: 500;
    color: var(--text);
  }
  code {
    display: block;
    max-height: 84px;
    margin-top: 10px;
    padding: 8px 10px;
    overflow: auto;
    font: 12.5px/1.5 var(--font-mono);
    background: var(--bg);
    border-radius: var(--radius-sm);
    overflow-wrap: anywhere;
  }
  .actions {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
    margin-top: 14px;
  }
</style>
