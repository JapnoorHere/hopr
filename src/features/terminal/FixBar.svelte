<script lang="ts">
/** The last command failed in a way Hopsh knows: the one that helps, put on the line on request. */
import { Lightbulb, X } from "$lib/icons";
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
  <div class="fix" class:above data-foot={above ? undefined : ""} role="status" in:rise={{ y: 8 }} out:sink={{ y: 6, duration: 120 }}>
    <span class="icon"><Lightbulb size={18} weight="fill" /></span>
    <span class="why">{fix.why}</span>
    <button type="button" class="use" title="Put it on the line" onclick={use}>
      <code>{fix.command}</code>
      <Kbd keys="Ctrl+." />
    </button>
    <IconButton label="Close" size={32} onclick={dismiss}><X size={16} /></IconButton>
  </div>
{/if}

<style>
  .fix {
    position: absolute;
    right: 22px;
    bottom: 12px;
    z-index: 6;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    max-width: calc(100% - 36px);
    padding: 7px 8px 7px 18px;
    background: var(--surface-3);
    border-radius: 26px;
    box-shadow: var(--shadow-pop);
  }
  .fix.above {
    top: 12px;
    bottom: auto;
  }
  .icon {
    flex: none;
    color: var(--text-muted);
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
    height: 36px;
    padding: 0 10px 0 14px;
    background: var(--surface-2);
    border-radius: var(--radius-lg);
  }
  .use:hover {
    background: var(--surface-4);
  }
  code {
    overflow: hidden;
    font: 14px var(--font-mono);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
