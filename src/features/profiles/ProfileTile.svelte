<script lang="ts">
/** One profile, drawn in its own theme: who, how much is in it, when it was last open. */

import { appearance } from "$lib/design/appearance.svelte";
import { lookSpec, themeStyle } from "$lib/design/themes";
import { AppWindow, DotsThree, PencilSimple, PushPin, Trash } from "$lib/icons";
import type { Profile } from "$lib/ipc";
import { ago } from "$lib/time";
import ContextItem from "$lib/ui/ContextItem.svelte";
import Menu from "$lib/ui/Menu.svelte";
import ProfileAvatar from "./ProfileAvatar.svelte";
import { profileName, profiles } from "./profiles.svelte";

interface Props {
  profile: Profile;
  /** The number key that opens it. */
  key?: number;
  /** One choice of a list (the picker), rather than a button. */
  option?: boolean;
  menuOpen: boolean;
  onmenu: (open: boolean) => void;
  onpick: () => void;
  onedit: () => void;
  ondelete: () => void;
}

let {
  profile: p,
  key,
  option = false,
  menuOpen,
  onmenu,
  onpick,
  onedit,
  ondelete,
}: Props = $props();

const open = $derived(p.id === profiles.current);
/** Not at a start: nothing is open yet, whatever was used last. */
const shows = $derived(!option || profiles.fromMenu);
const always = $derived(profiles.always === p.id);
const facts = $derived(
  [
    p.hosts ? `${p.hosts} server${p.hosts === 1 ? "" : "s"}` : p.hosts === 0 ? "No servers" : "",
    open && shows ? "Open now" : p.lastUsed ? ago(new Date(p.lastUsed * 1000).toISOString()) : "",
  ].filter(Boolean),
);
</script>

<div class="wrap">
  <button
    type="button"
    role={option ? "option" : undefined}
    aria-selected={option ? open : undefined}
    class="tile"
    class:opening={profiles.switching === p.id}
    data-tile
    data-id={p.id}
    style={themeStyle(p.look ? lookSpec(p.look) : appearance.appSpec)}
    title={key ? `Open (${key})` : undefined}
    onclick={onpick}
  >
    <ProfileAvatar profile={p} size={56} />
    <span class="name" title={profileName(p)}>{profileName(p)}</span>
    {#if profiles.switching === p.id}<span class="meta">Opening…</span>
    {:else}{#each facts.length ? facts : ["New"] as fact (fact)}<span class="meta" class:now={fact === "Open now"}>{fact}</span>{/each}{/if}
    {#if always}<span class="always"><PushPin size={16} weight="fill" /> Always opens</span>{/if}
  </button>
  <div class="more" class:shown={menuOpen}>
    <Menu label="{profileName(p)} options" floating width="250px" open={menuOpen} onopenchange={onmenu}>
      {#snippet trigger(props)}
        <button type="button" aria-label="Options for {profileName(p)}" {...props}><DotsThree size={18} /></button>
      {/snippet}
      {#if !open}<ContextItem label="Open in a new window" icon={AppWindow} onselect={() => void profiles.openWindow(p.id)} />{/if}
      <ContextItem label="Edit…" icon={PencilSimple} onselect={onedit} />
      <ContextItem label={always ? "Don't always open this one" : "Always open this one"} icon={PushPin} onselect={() => profiles.setStart(always, always ? null : p.id)} />
      {#if !open}<ContextItem label="Delete…" icon={Trash} danger onselect={ondelete} />{/if}
    </Menu>
  </div>
</div>

<style>
  .wrap {
    position: relative;
  }
  .tile {
    display: flex;
    flex-direction: column;
    gap: 2px;
    align-items: center;
    width: 168px;
    height: 188px;
    padding: 24px 12px 12px;
    overflow: hidden;
    color: var(--text);
    background: var(--bg);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-xl);
    outline: none;
    transition:
      translate var(--dur) var(--ease-spring),
      border-color var(--dur-fast) var(--ease-out),
      box-shadow var(--dur) var(--ease-out);
  }
  .tile:hover,
  .tile:focus-visible {
    border-color: var(--accent);
    box-shadow:
      0 0 0 1px var(--accent),
      var(--shadow-pop);
    translate: 0 -2px;
  }
  .tile:active {
    translate: 0;
  }
  .tile.opening {
    animation: pulse 900ms var(--ease-in-out) infinite;
  }
  @keyframes pulse {
    50% {
      box-shadow: 0 0 0 4px color-mix(in oklab, var(--accent) 35%, transparent);
    }
  }
  .name,
  .meta {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  /* A long name takes a second line. */
  .name {
    display: -webkit-box;
    margin-top: 12px;
    font-size: 16px;
    font-weight: 500;
    line-height: 1.3;
    overflow-wrap: anywhere;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }
  .meta {
    white-space: nowrap;
    font-size: 14px;
    color: var(--text-muted);
  }
  .now {
    font-weight: 500;
    color: var(--accent);
  }
  .always {
    display: flex;
    gap: 5px;
    align-items: center;
    margin-top: 2px;
    font-size: 14px;
    color: var(--accent);
  }
  .more {
    position: absolute;
    top: 8px;
    right: 8px;
    opacity: 0;
    transition: opacity var(--dur-fast) var(--ease-out);
  }
  .wrap:hover .more,
  .more.shown,
  .more:focus-within {
    opacity: 1;
  }
  .more button {
    display: grid;
    width: 34px;
    height: 34px;
    color: var(--text-muted);
    background: var(--surface-2);
    border-radius: 50%;
    place-items: center;
  }
  .more button:hover {
    color: var(--text);
  }
</style>
