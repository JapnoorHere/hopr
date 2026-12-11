<script lang="ts">
/** The list of `Suggesting`, at the cursor of the terminal. */
import { BookmarkSimple, ClockCounterClockwise } from "$lib/icons";
import { rise } from "$lib/motion";
import Kbd from "$lib/ui/Kbd.svelte";
import type { Suggesting } from "./suggesting.svelte";

let { suggesting }: { suggesting: Suggesting } = $props();

const ROW = 38;
const open = $derived(suggesting.open);
const typed = $derived(open?.typed.trim().toLowerCase() ?? "");
const box = $derived(open?.place.box ?? { width: 0, height: 0 });
const at = $derived(open?.place.at ?? { x: 0, y: 0, line: 0 });
const width = $derived(Math.min(540, box.width - 16));
/** Its own height, or the most a list can have, so it doesn't jump while you type. */
const height = $derived(Math.max(1, open?.list.length ?? 0) * ROW + 56);
const above = $derived(at.y + at.line + height > box.height && at.y > box.height / 2);

/** The part that was typed, to show it apart. */
function parts(command: string): [string, string, string] {
  const i = typed ? command.toLowerCase().indexOf(typed) : -1;
  return i < 0
    ? [command, "", ""]
    : [command.slice(0, i), command.slice(i, i + typed.length), command.slice(i + typed.length)];
}
</script>

{#if open}
  <!-- The keyboard stays in the terminal, so the choice is said aloud from here. -->
  <div
    class="list"
    style:width="{width}px"
    style:left="{Math.max(8, Math.min(at.x - 12, box.width - width - 8))}px"
    style:top={above ? undefined : `${at.y + at.line + 6}px`}
    style:bottom={above ? `${box.height - at.y + 6}px` : undefined}
    in:rise={{ y: above ? 4 : -4, duration: 100 }}
  >
    <ul role="listbox" aria-label="Commands you ran or saved">
      {#each open.list as o, i (o.command)}
        {@const [before, hit, after] = parts(o.command)}
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <li role="option" aria-selected={i === suggesting.at} onpointermove={() => (suggesting.at = i)} onmousedown={(e) => e.preventDefault()} onclick={() => suggesting.take(i)}>
          {#if o.from === "saved"}<BookmarkSimple size={17} />{:else}<ClockCounterClockwise size={17} />{/if}
          <code title={o.command}>{before}<b>{hit}</b>{after}</code>
          {#if o.from === "saved"}<small>Saved</small>{/if}
        </li>
      {:else}
        <li class="none">{open.typed.trim() ? "No command matches" : "No commands yet"}</li>
      {/each}
    </ul>
    <p aria-hidden="true"><span><Kbd keys="↑" /> <Kbd keys="↓" /> choose</span><span><Kbd keys="Enter" /> take</span><span><Kbd keys="Esc" /> close</span></p>
    <span class="sr-only" role="status">{open.list[suggesting.at]?.command ?? ""}</span>
  </div>
{/if}

<style>
  .list {
    position: absolute;
    z-index: 9;
    padding: 6px;
    background: var(--surface-3);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-pop);
  }
  li {
    display: flex;
    gap: 12px;
    align-items: center;
    height: 38px;
    padding: 0 12px;
    color: var(--text-muted);
    cursor: default;
    border-radius: 12px;
  }
  li[aria-selected="true"] {
    color: var(--tonal-fg);
    background: var(--tonal);
  }
  li :global(svg) {
    flex-shrink: 0;
  }
  code {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font: 15px var(--font-mono);
    color: var(--text);
    text-overflow: ellipsis;
    white-space: pre;
  }
  li[aria-selected="true"] code {
    color: inherit;
  }
  b {
    font-weight: 700;
  }
  small {
    font-size: 14px;
  }
  p {
    display: flex;
    gap: 16px;
    padding: 9px 12px 5px;
    overflow: hidden;
    font-size: 14px;
    white-space: nowrap;
    color: var(--text-muted);
  }
</style>
