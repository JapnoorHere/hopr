<script lang="ts">
/** The last command failed in a way Hopr knows: the one that helps, put on the line on request. */
import { Lightbulb, X } from "phosphor-svelte";
import { rise, sink } from "$lib/motion";
import IconButton from "$lib/ui/IconButton.svelte";
import Kbd from "$lib/ui/Kbd.svelte";
import type { TerminalSession } from "./terminal-session.svelte";

let { session, ondone }: { session: TerminalSession; ondone: () => void } = $props();

const fix = $derived(session.fix);
// Never over the line you type on.
const above = $derived(fix !== null && session.promptIsLow);

function use() {
  session.useFix();
  ondone();
}
function dismiss() {
  session.fix = null;
  ondone();
}
</script>

{#if fix}
  <div class="fix" class:above role="status" in:rise={{ y: 8 }} out:sink={{ y: 6, duration: 120 }}>
    <span class="icon"><Lightbulb size={16} weight="fill" /></span>
    <span class="why">{fix.why}</span>
    <button type="button" class="use" title="Put it on the line" onclick={use}>
      <code>{fix.command}</code>
      <Kbd keys="Ctrl+." />
    </button>
    <IconButton label="Close" size={24} onclick={dismiss}><X size={12} /></IconButton>
  </div>
{/if}

<style>
  .fix {
    position: absolute;
    right: 22px;
    bottom: 12px;
    z-index: 6;
    display: flex;
    gap: 8px;
    align-items: center;
    max-width: calc(100% - 36px);
    padding: 5px 6px 5px 12px;
    font-size: 13px;
    background: var(--surface-3);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
    box-shadow: var(--shadow-pop);
  }
  .fix.above {
    top: 12px;
    bottom: auto;
  }
  .icon {
    flex: none;
    color: var(--warning);
  }
  .why {
    flex: 0 1 auto;
    min-width: 0;
    color: var(--text-muted);
  }
  .use {
    display: flex;
    flex: 0 1 auto;
    gap: 8px;
    align-items: center;
    min-width: 0;
    height: 28px;
    padding: 0 6px 0 10px;
    background: var(--surface-2);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-sm);
  }
  .use:hover {
    border-color: var(--accent);
  }
  code {
    overflow: hidden;
    font: 12.5px var(--font-mono);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
