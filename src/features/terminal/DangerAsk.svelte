<script lang="ts">
/** Before a command that is hard to take back runs on production. Enter alone never runs it. */

import { takeFocus } from "$lib/focus";
import { WarningOctagon } from "$lib/icons";
import { springIn } from "$lib/motion";
import type { Held } from "./assist.svelte";

let { held, onanswer }: { held: Held; onanswer: (run: boolean) => void } = $props();

const where = $derived(
  held.hosts.length === 1 ? held.hosts[0] : `${held.hosts.length} production servers`,
);

function onkeydown(e: KeyboardEvent) {
  if (e.key !== "Escape") return;
  e.preventDefault();
  e.stopPropagation();
  onanswer(false);
}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="ask" data-ask role="alertdialog" tabindex="-1" aria-label="Run this on production?" {onkeydown} in:springIn={{ y: 8, scale: 0.98 }}>
  <span class="icon"><WarningOctagon size={24} weight="fill" /></span>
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
    width: min(480px, calc(100% - 36px));
    padding: 24px;
    background: var(--surface-3);
    border-radius: var(--radius-xl);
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
    font-size: 18px;
    font-weight: 400;
  }
  .sub {
    margin-top: 2px;
    color: var(--text-muted);
  }
  .sub b {
    font-weight: 400;
    color: var(--text);
  }
  code {
    display: block;
    max-height: 84px;
    margin-top: 10px;
    padding: 12px 14px;
    overflow: auto;
    font: 14px / 1.55 var(--font-mono);
    background: var(--surface-2);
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
