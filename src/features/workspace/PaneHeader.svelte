<script lang="ts">
/** The bar on top of a pane in a split: what runs there, and what you can do with the pane.
 *  Drag it onto another pane to swap or move, or onto the tabs to give it its own tab. */
import { ArrowLineUpRight, ArrowsIn, ArrowsOut, Broadcast, X } from "phosphor-svelte";
import { broadcast } from "$features/broadcast/broadcast.svelte";
import { closing } from "$features/terminal/closing.svelte";
import StateDot from "$features/terminal/StateDot.svelte";
import { sessions, type Tab } from "$features/terminal/session.svelte";
import { describeState } from "$features/terminal/state";
import type { TerminalSession } from "$features/terminal/terminal-session.svelte";
import IconButton from "$lib/ui/IconButton.svelte";

interface Props {
  tab: Tab;
  session: TerminalSession;
  focused: boolean;
  onpointerdown: (e: PointerEvent) => void;
}

let { tab, session, focused, onpointerdown }: Props = $props();

const info = $derived(describeState(session.state));
const all = $derived(sessions.panesOf(tab));
const zoomed = $derived(tab.zoomed === session.key);
</script>

<!-- svelte-ignore a11y_no_static_element_interactions (the buttons and shortcuts do the same) -->
<div
  class="pane-head"
  class:focused
  {onpointerdown}
  ondblclick={(e) => {
    if (!(e.target as Element).closest("button")) sessions.zoom(session);
  }}
>
  <StateDot tone={info.tone} label={info.label} />
  <span class="name truncate">{session.title ?? session.label}</span>
  {#if session.title && session.title !== session.label}
    <span class="truncate text-faint">{session.label}</span>
  {/if}
  {#if session.environment === "prod"}<span class="prod">Production</span>{/if}
  <span class="flex-1"></span>
  {#if zoomed}<span class="tabular shrink-0 text-faint">{all.indexOf(session) + 1} of {all.length}</span>{/if}
  {#if broadcast.offers(session.key)}
    <button type="button" class="gets" class:on={broadcast.includes(session.key)} role="switch" aria-checked={broadcast.includes(session.key)} aria-label="Gets what you type: {session.label}" onpointerdown={(e) => e.stopPropagation()} onclick={() => broadcast.toggle(session.key)}>
      <Broadcast size={12} weight={broadcast.includes(session.key) ? "fill" : "regular"} />{broadcast.includes(session.key) ? "Gets typing" : "Left out"}
    </button>
  {/if}
  <div class="actions">
    <IconButton label="Move to its own tab" size={24} tip="bottom-end" onclick={() => sessions.paneToTab(session)}>
      <ArrowLineUpRight size={13} />
    </IconButton>
    <IconButton label={zoomed ? "Show all panes" : "Zoom this pane"} shortcut="Ctrl+Shift+Enter" size={24} tip="bottom-end" onclick={() => sessions.zoom(session)}>
      {#if zoomed}<ArrowsIn size={13} />{:else}<ArrowsOut size={13} />{/if}
    </IconButton>
    <IconButton label="Close pane" shortcut="Ctrl+Shift+W" size={24} tip="bottom-end" onclick={() => void closing.pane(session)}>
      <X size={13} />
    </IconButton>
  </div>
</div>

<style>
  .pane-head {
    position: relative;
    z-index: 12;
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: 6px;
    height: 28px;
    padding: 0 4px 0 10px;
    font-size: 12px;
    color: var(--text-muted);
    background: var(--surface-1);
    border-bottom: 1px solid var(--border);
    cursor: grab;
    touch-action: none;
    user-select: none;
  }
  .pane-head.focused .name {
    color: var(--text);
    font-weight: 500;
  }
  .prod {
    flex-shrink: 0;
    padding: 0 6px;
    font-weight: 500;
    line-height: 18px;
    color: var(--danger);
    background: color-mix(in oklab, var(--danger) 14%, transparent);
    border-radius: 4px;
  }
  .gets {
    display: flex;
    flex-shrink: 0;
    gap: 5px;
    align-items: center;
    height: 20px;
    padding: 0 8px;
    border: 1px solid var(--border-strong);
    border-radius: 999px;
  }
  .gets:hover {
    color: var(--text);
    background: var(--surface-3);
  }
  .gets.on {
    color: var(--accent);
    background: color-mix(in oklab, var(--accent) 14%, transparent);
    border-color: transparent;
  }
  .actions {
    display: flex;
    flex-shrink: 0;
    opacity: 0;
    transition: opacity var(--dur-fast) var(--ease-out);
  }
  .focused .actions,
  .pane-head:hover .actions,
  .actions:focus-within {
    opacity: 1;
  }
</style>
