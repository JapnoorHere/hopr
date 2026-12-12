<script lang="ts">
/** Stays on top of the terminals for as long as typing goes to several of them. */

import EnvTag from "$features/hosts/EnvTag.svelte";
import { sessions } from "$features/terminal/session.svelte";
import { steady } from "$features/terminal/steady.svelte";
import { Broadcast, CaretDown } from "$lib/icons";
import { expand } from "$lib/motion";
import Menu from "$lib/ui/Menu.svelte";
import { broadcast } from "./broadcast.svelte";

let open = $state(false);

const members = $derived(broadcast.members);
const count = $derived(broadcast.targets.length);
const left = $derived(
  members.filter((s) => s.environment === "prod" && !broadcast.includes(s.key)).length,
);
const asked = $derived(broadcast.pending ? sessions.session(broadcast.pending) : null);

// One terminal alone is no broadcast.
$effect(() => {
  if (broadcast.active && members.length < 2) broadcast.stop();
});
</script>

{#if broadcast.active}
  <div
    class="wrap"
    transition:expand={{ duration: 160 }}
    onintrostart={() => steady.start("broadcast")}
    onintroend={() => steady.end("broadcast")}
    onoutrostart={() => steady.start("broadcast")}
    onoutroend={() => steady.end("broadcast")}
  >
    {#if asked}
      <div class="banner warn" role="alertdialog" aria-label="Confirm broadcast">
        <Broadcast size={18} weight="fill" />
        <span class="text">Add {asked.label}? It is production, and gets everything you type.</span>
        <button type="button" class="btn-ghost" onclick={() => broadcast.confirm(false)}>Leave it out</button>
        <button type="button" class="btn-danger" onclick={() => broadcast.confirm(true)}>Add it</button>
      </div>
    {:else}
      <div class="banner" role="status" aria-label="Broadcasting">
        <Broadcast size={18} weight="fill" />
        <span class="text">
          {#if count > 1}Typing goes to <b class="tabular">{count} terminals</b>
          {:else}No other terminal gets what you type yet{/if}{#if left}<em>, {left} on production left out</em>{/if}
        </span>
        <Menu label="Terminals that get what you type" {open} onopenchange={(o) => (open = o)} floating width="260px" closeOnSelect={false}>
          {#snippet trigger(props)}
            <button type="button" class="btn-ghost" {...props}>Choose <CaretDown size={16} /></button>
          {/snippet}
          {#each members as s (s.key)}
            <button type="button" role="menuitem" class="menu-item" aria-label="{broadcast.includes(s.key) ? 'Leave out' : 'Add'} {s.label}" onclick={() => broadcast.toggle(s.key)}>
              <input type="checkbox" tabindex="-1" aria-hidden="true" checked={broadcast.includes(s.key)} />
              <span class="truncate">{s.title ?? s.label}</span>
              {#if s.environment === "prod"}<EnvTag env="prod" />{/if}
            </button>
          {/each}
        </Menu>
        <button type="button" class="btn-secondary" onclick={() => broadcast.stop()}>Stop</button>
      </div>
    {/if}
  </div>
{/if}

<style>
  .wrap {
    position: relative;
    z-index: 14;
    flex-shrink: 0;
  }
  .banner {
    --tone: var(--accent);
    display: flex;
    gap: 8px;
    align-items: center;
    height: 48px;
    padding: 0 8px 0 20px;
    margin: 0 12px 6px;
    font-size: 14px;
    color: var(--text);
    background: color-mix(in oklab, var(--tone) 14%, var(--bg));
    border-radius: 999px;
  }
  .banner > :global(svg) {
    flex-shrink: 0;
    color: var(--tone);
  }
  .warn {
    --tone: var(--danger);
  }
  .text {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  b {
    font-weight: 400;
  }
  em {
    font-style: normal;
    color: var(--text-muted);
  }
  .menu-item input {
    pointer-events: none;
    accent-color: var(--inverse);
  }
  .menu-item span {
    flex: 1;
    min-width: 0;
    text-align: left;
  }
</style>
