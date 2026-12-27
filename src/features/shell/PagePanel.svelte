<script lang="ts">
/**
 * One of Hopsh's sections (Files, Tunnels, Snippets, History, Keys). It is a full page when
 * opened from the sidebar, and a panel beside the terminal when it is there to help with it;
 * a button switches between the two.
 */

import type { Snippet } from "svelte";
import { sessions } from "$features/terminal/session.svelte";
import { ArrowsOutSimple, SidebarSimple } from "$lib/icons";
import { appear } from "$lib/motion";
import Drawer from "$lib/ui/Drawer.svelte";
import IconButton from "$lib/ui/IconButton.svelte";
import Leave from "$lib/ui/Leave.svelte";
import { shell } from "./shell.state.svelte";

interface Props {
  title: string;
  /** What this section is for, when the pointer rests on its title. */
  about: string;
  /** The content uses the whole width (file lists); else it keeps a comfortable measure. */
  wide?: boolean;
  /** The section's main buttons. */
  actions?: Snippet;
  children: Snippet;
}

let { title, about, wide = false, actions, children }: Props = $props();
</script>

{#if shell.wide}
  <section class="page" class:wide aria-label={title} in:appear={{ duration: 160, y: 8 }}>
    <header class:back={sessions.active} data-tauri-drag-region>
      {#if sessions.active}<Leave label="Back to the terminal" onclick={() => shell.close()} />{/if}
      <h1 title={about} data-tauri-drag-region>{title}</h1>
      <span class="flex-1 self-stretch" data-tauri-drag-region></span>
      {#if actions}{@render actions()}{/if}
      {#if sessions.active}
        <IconButton label="Show beside the terminal" tip="bottom" onclick={() => (shell.wide = false)}><SidebarSimple size={19} mirrored /></IconButton>
      {/if}
    </header>
    <div class="body"><div class="measure">{@render children()}</div></div>
  </section>
{:else}
  <Drawer {title} onclose={() => shell.close()}>
    {#snippet tools()}
      <IconButton label="Open as a page" size={36} tip="bottom-end" onclick={() => (shell.wide = true)}>
        <ArrowsOutSimple size={18} />
      </IconButton>
    {/snippet}
    <div class="docked">
      {#if actions}<div class="flex flex-wrap gap-2 pt-1 pb-3">{@render actions()}</div>{/if}
      <div class="rest" class:fills={wide}>{@render children()}</div>
    </div>
  </Drawer>
{/if}

<style>
  .docked {
    display: flex;
    flex-direction: column;
    height: 100%;
  }
  .rest {
    flex: 1;
  }
  .rest.fills {
    min-height: 0;
  }
  .page {
    position: absolute;
    inset: 0;
    z-index: 25;
    display: flex;
    flex-direction: column;
    background: var(--bg);
    /* The sheet clips it already, but not always while a list inside is scrolling. */
    border-radius: inherit;
  }
  header {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: 8px;
    height: var(--head);
    padding: 0 calc(var(--wc, 0px) + 12px) 0 calc(var(--wl, 0px) + 28px);
  }
  header.back {
    padding-left: calc(var(--wl, 0px) + 16px);
  }
  h1 {
    min-width: 0;
    overflow: hidden;
    font-size: 20px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }
  .measure {
    width: min(880px, calc(100% - 56px));
    margin-inline: auto;
    padding: 10px 0 36px;
  }
  .wide .body {
    overflow: visible;
  }
  .wide .measure {
    width: auto;
    height: 100%;
    padding: 4px 20px 16px 28px;
  }
  @media (max-width: 760px) {
    header {
      padding-left: 18px;
    }
    /* The pickers beside it give way first. */
    h1 {
      flex-shrink: 0;
    }
    .measure {
      width: calc(100% - 36px);
    }
    .wide .measure {
      padding-inline: 18px;
    }
  }
</style>
