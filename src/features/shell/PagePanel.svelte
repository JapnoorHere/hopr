<script lang="ts">
/**
 * One of Hopr's sections (Files, Tunnels, Snippets, History, Keys). It is a full page when
 * opened from the sidebar, and a panel beside the terminal when it is there to help with it;
 * a button switches between the two.
 */
import { ArrowsOutSimple, SidebarSimple, X } from "phosphor-svelte";
import type { Snippet } from "svelte";
import { sessions } from "$features/terminal/session.svelte";
import { appear } from "$lib/motion";
import Drawer from "$lib/ui/Drawer.svelte";
import IconButton from "$lib/ui/IconButton.svelte";
import { shell } from "./shell.state.svelte";

interface Props {
  title: string;
  /** One line under the title of the page: what this section is for. */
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
  <section class="page" class:wide aria-label={title} in:appear={{ duration: 160 }}>
    <header class="head">
      <div class="min-w-0 flex-1">
        <h1 class="text-lg font-semibold text-fg">{title}</h1>
        <p class="truncate text-sm text-muted">{about}</p>
      </div>
      {#if actions}<div class="flex shrink-0 items-center gap-2">{@render actions()}</div>{/if}
      {#if sessions.active}
        <IconButton label="Show beside the terminal" tip="bottom-end" onclick={() => (shell.wide = false)}>
          <SidebarSimple size={17} mirrored />
        </IconButton>
        <IconButton label="Back to the terminal" shortcut="Esc" tip="bottom-end" onclick={() => shell.close()}>
          <X size={16} />
        </IconButton>
      {/if}
    </header>
    <div class="body">{@render children()}</div>
  </section>
{:else}
  <Drawer {title} onclose={() => shell.close()}>
    {#snippet tools()}
      <IconButton label="Open as a page" size={28} tip="bottom-end" onclick={() => (shell.wide = true)}>
        <ArrowsOutSimple size={15} />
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
  }
  .head,
  .body {
    width: 100%;
    max-width: 960px;
    margin-inline: auto;
    padding-inline: 24px;
  }
  .wide .head,
  .wide .body {
    max-width: none;
  }
  .head {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: 8px;
    padding-block: 20px 16px;
  }
  .body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding-bottom: 24px;
  }
</style>
