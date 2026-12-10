<script lang="ts">
/** Buttons for the command under the pointer. */
import { ArrowClockwise, BookmarkSimple, CopySimple, DotsThree } from "$lib/icons";
import { appear } from "$lib/motion";
import type { BlockAt } from "./terminal-session.svelte";

interface Props {
  block: BlockAt;
  onleave: (e: MouseEvent) => void;
  oncopy: () => void;
  onagain: () => void;
  onsave: () => void;
  onmore: (e: MouseEvent) => void;
}

let { block, onleave, oncopy, onagain, onsave, onmore }: Props = $props();
</script>

<!-- A press here must not take the keyboard from the terminal. -->
<div class="room" style:top="{block.top + 13}px">
<div class="block-bar" role="toolbar" tabindex="-1" aria-label="Actions for {block.command}" onmousedown={(e) => e.preventDefault()} onmouseleave={onleave} in:appear={{ y: 0, scale: 0.97, duration: 110, delay: 60 }}>
  <button type="button" title="Copy the command and its output" onclick={oncopy}><CopySimple size={16} /><span>Copy</span></button>
  <button type="button" title="Run it again" onclick={onagain}><ArrowClockwise size={16} /><span>Run again</span></button>
  <button type="button" title="Save as a command" onclick={onsave}><BookmarkSimple size={16} /><span>Save</span></button>
  <button type="button" aria-label="More" title="More" onclick={onmore}><DotsThree size={16} /></button>
</div>
</div>

<style>
  .room {
    position: absolute;
    right: 24px;
    left: 0;
    z-index: 6;
    height: 0;
    pointer-events: none;
    container-type: inline-size;
  }
  .block-bar {
    position: absolute;
    right: 0;
    display: flex;
    pointer-events: auto;
    gap: 1px;
    padding: 3px;
    background: var(--surface-4);
    border-radius: 999px;
    box-shadow: var(--shadow-pop);
  }
  button {
    display: flex;
    gap: 7px;
    align-items: center;
    height: 26px;
    padding: 0 11px;
    font-size: 14px;
    white-space: nowrap;
    border-radius: 999px;
  }
  button:hover {
    color: var(--tonal-fg);
    background: var(--tonal);
  }
  /* In a narrow pane the icons say enough. */
  @container (max-width: 520px) {
    span {
      display: none;
    }
  }
</style>
