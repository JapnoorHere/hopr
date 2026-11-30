<script lang="ts">
/** The text encoding of the terminal in front, to change when a server's text comes out garbled. */
import { Check } from "phosphor-svelte";
import { ENCODINGS } from "$features/terminal/encoding";
import type { TerminalSession } from "$features/terminal/terminal-session.svelte";
import Menu from "$lib/ui/Menu.svelte";

let { session }: { session: TerminalSession } = $props();

let open = $state(false);
/** "Western (Windows-1252)" is "Windows-1252" down here. */
const short = $derived.by(() => {
  const label = ENCODINGS.find((e) => e.id === session.encoding)?.label ?? session.encoding;
  return /\((.+)\)$/.exec(label)?.[1] ?? label;
});
</script>

<Menu label="Text encoding" {open} onopenchange={(o) => (open = o)} width="270px" floating>
  {#snippet trigger(props)}
    <button type="button" class="part" {...props} aria-label="Text encoding: {short}" title="Text looks wrong? Try another encoding">{short}</button>
  {/snippet}
  <p class="menu-note">For text that arrives from now on. To keep it, set it on the host under Advanced.</p>
  {#each ENCODINGS as e (e.id)}
    {@const on = e.id === session.encoding}
    <button type="button" role="menuitem" class="menu-item" data-first={on || undefined} onclick={() => session.setEncoding(e.id)}>
      <span class="tick">{#if on}<Check size={13} weight="bold" aria-label="In use" />{/if}</span>{e.label}
    </button>
  {/each}
</Menu>

<style>
  .part {
    height: 20px;
    padding: 0 6px;
    white-space: nowrap;
    border-radius: 4px;
  }
  .part:hover,
  .part[aria-expanded="true"] {
    color: var(--text);
    background: color-mix(in oklab, var(--text) 9%, transparent);
  }
  .tick {
    display: grid;
    flex-shrink: 0;
    place-items: center;
    width: 14px;
    color: var(--accent);
  }
</style>
