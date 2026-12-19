<script lang="ts">
/** Right-click in a terminal. */
import {
  ArrowSquareOut,
  ArrowsOut,
  ClipboardText,
  Copy,
  CopySimple,
  Eraser,
  LinkSimple,
  MagnifyingGlass,
  Rows,
  SelectionAll,
  SquareSplitHorizontal,
  SquareSplitVertical,
  X,
} from "phosphor-svelte";
import ContextItem from "$lib/ui/ContextItem.svelte";
import ContextMenu from "$lib/ui/ContextMenu.svelte";
import { closing } from "./closing.svelte";
import { sessions } from "./session.svelte";
import type { TerminalSession } from "./terminal-session.svelte";

interface Props {
  session: TerminalSession;
  x: number;
  y: number;
  hasSelection: boolean;
  /** The web address under the pointer. */
  link: string | null;
  onlink: (uri: string) => void;
  oncopy: () => void;
  onclose: () => void;
}

let { session, x, y, hasSelection, link, onlink, oncopy, onclose }: Props = $props();

const tab = $derived(sessions.tabOf(session));
const split = $derived(!!tab && sessions.panesOf(tab).length > 1);
</script>

<ContextMenu {x} {y} label="Terminal actions" {onclose}>
  {#if link}
    <ContextItem label="Open link" icon={ArrowSquareOut} onselect={() => onlink(link)} />
    <ContextItem label="Copy link address" icon={LinkSimple} onselect={() => navigator.clipboard.writeText(link)} />
    <hr class="menu-sep" />
  {/if}
  <ContextItem label="Copy" icon={Copy} keys="Ctrl+Shift+C" disabled={!hasSelection} onselect={oncopy} />
  <ContextItem label="Paste" icon={ClipboardText} keys="Ctrl+Shift+V" onselect={() => session.paste()} />
  <ContextItem label="Select all" icon={SelectionAll} keys="Ctrl+Shift+A" onselect={() => session.selectAll()} />
  {#if session.lastOutput}
    <ContextItem label="Copy output of last command" icon={CopySimple} onselect={() => navigator.clipboard.writeText(session.lastOutput?.() ?? "")} />
  {/if}
  <hr class="menu-sep" />
  <ContextItem label="Find…" icon={MagnifyingGlass} keys="Ctrl+Shift+F" onselect={() => session.find()} />
  <ContextItem label="Clear" icon={Eraser} keys="Ctrl+Shift+K" onselect={() => session.clearBuffer()} />
  <hr class="menu-sep" />
  <ContextItem label="Split right" icon={SquareSplitHorizontal} keys="Ctrl+Shift+D" onselect={() => sessions.split("row")} />
  <ContextItem label="Split down" icon={SquareSplitVertical} keys="Ctrl+Shift+E" onselect={() => sessions.split("column")} />
  {#if split}
    <ContextItem label={tab?.zoomed ? "Show all panes" : "Zoom this pane"} icon={ArrowsOut} keys="Ctrl+Shift+Enter" onselect={() => sessions.zoom(session)} />
    <ContextItem label="Move to its own tab" icon={Rows} onselect={() => sessions.paneToTab(session)} />
  {/if}
  <hr class="menu-sep" />
  <ContextItem label={split ? "Close pane" : "Close tab"} icon={X} keys="Ctrl+Shift+W" onselect={() => closing.pane(session)} />
</ContextMenu>
