<script lang="ts">
/** One saved host in the list (a 44 px row) or the grid (a card). */
import { DotsThree, FolderOpen, Star, TerminalWindow } from "phosphor-svelte";
import type { Host } from "$lib/ipc";
import { ago, fullTime } from "$lib/time";
import IconButton from "$lib/ui/IconButton.svelte";
import Menu from "$lib/ui/Menu.svelte";
import { hostAddress, latency } from "./describe";
import EnvTag from "./EnvTag.svelte";
import { highlight } from "./filter";
import HostActions from "./HostActions.svelte";
import HostStatus from "./HostStatus.svelte";
import { library } from "./library.svelte";

interface Props {
  host: Host;
  query: string;
  /** Ticked for the bar at the bottom. */
  picked: boolean;
  /** Its details are open. */
  open: boolean;
  menuOpen: boolean;
  onmenu: (open: boolean) => void;
  onpick: () => void;
  onpress: (e: MouseEvent) => void;
  onconnect: () => void;
  onpointerdown: (e: PointerEvent) => void;
}

let {
  host: h,
  query,
  picked,
  open,
  menuOpen,
  onmenu,
  onpick,
  onpress,
  onconnect,
  onpointerdown,
}: Props = $props();

const TAGS = 2;
const address = $derived(
  hostAddress(h, h.jumpHostId ? library.host(h.jumpHostId)?.label : undefined),
);
const ms = $derived(
  library.reach[h.id]?.status === "reachable" ? library.reach[h.id]?.ms : undefined,
);
</script>

{#snippet marked(text: string)}{#each highlight(text, query) as part, i (i)}{#if part.hit}<mark class="hit">{part.text}</mark>{:else}{part.text}{/if}{/each}{/snippet}

<div
  class="row"
  class:prod={h.environment === "prod"}
  class:picked
  class:open
  class:fresh={library.fresh === h.id}
  class:busy={menuOpen}
  data-host-id={h.id}
>
  <input type="checkbox" class="pick" checked={picked} onchange={onpick} aria-label="Select {h.label}" />
  <button
    type="button"
    class="main"
    data-host-row
    aria-current={open ? "true" : undefined}
    onclick={onpress}
    {onpointerdown}
  >
    <HostStatus host={h} />
    <span class="name">
      <span class="truncate">{@render marked(h.label)}</span>
      {#if h.favorite}<Star size={12} weight="fill" class="shrink-0 text-faint" aria-label="Favourite" />{/if}
    </span>
    <span class="address" title={address}>{@render marked(address)}</span>
    <span class="tags">
      <EnvTag env={h.environment} />
      {#each h.tags.slice(0, TAGS) as tag (tag)}<span class="tag">{tag}</span>{/each}
      {#if h.tags.length > TAGS}
        <span class="tag more" title={h.tags.slice(TAGS).join(", ")}>+{h.tags.length - TAGS}</span>
      {/if}
    </span>
    <span class="ms tabular">{latency(ms)}</span>
    <span class="last" title={fullTime(h.lastConnectedAt)}>{ago(h.lastConnectedAt) || "Never"}</span>
  </button>
  <div class="actions">
    <IconButton label="Connect" size={28} tip="top" onclick={onconnect}><TerminalWindow size={15} /></IconButton>
    {#if h.protocol === "ssh"}
      <IconButton label="Files" size={28} tip="top" onclick={() => library.browse(h)}><FolderOpen size={15} /></IconButton>
    {/if}
    <Menu label="Actions for {h.label}" floating width="230px" open={menuOpen} onopenchange={onmenu}>
      {#snippet trigger(props)}
        <button type="button" class="more-btn" class:on={menuOpen} aria-label="More actions for {h.label}" {...props}>
          <DotsThree size={17} weight="bold" />
        </button>
      {/snippet}
      <HostActions host={h} />
    </Menu>
  </div>
</div>

<style>
  .row {
    position: relative;
    z-index: 1;
    display: flex;
    align-items: center;
    height: 44px;
    padding: 0 8px;
    transition: background var(--dur-fast) var(--ease-out);
  }
  .row:hover,
  .row.busy {
    background: color-mix(in oklab, var(--text) 4%, transparent);
  }
  .row.picked {
    background: color-mix(in oklab, var(--accent) 12%, transparent);
  }
  :global(.grid-view) .row.open {
    border-color: var(--accent);
  }
  .row.fresh {
    animation: fresh 1.6s var(--ease-out);
  }
  @keyframes fresh {
    from {
      background: color-mix(in oklab, var(--accent) 26%, transparent);
      opacity: 0;
    }
    20% {
      opacity: 1;
    }
  }
  /* Production has a red edge as well as its tag. */
  .row.prod::before {
    content: "";
    position: absolute;
    inset: 8px auto 8px 0;
    width: 2px;
    background: var(--danger);
    border-radius: 2px;
  }
  .pick {
    position: relative;
    z-index: 2;
    flex-shrink: 0;
    margin: 0 4px;
    opacity: 0;
  }
  .row:hover .pick,
  .row:focus-within .pick,
  :global(.selecting) .pick {
    opacity: 1;
  }
  .main {
    display: grid;
    flex: 1;
    grid-template-columns: 14px minmax(0, 1.1fr) minmax(0, 1.3fr) minmax(0, 1.2fr) 56px 88px;
    gap: 12px;
    align-items: center;
    align-self: stretch;
    min-width: 0;
    padding: 0 8px;
    text-align: left;
    border-radius: var(--radius-sm);
    outline-offset: -2px;
  }
  .name {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    font-size: 14px;
    font-weight: 500;
    color: var(--text);
  }
  .address,
  .ms,
  .last {
    overflow: hidden;
    font-size: 13px;
    color: var(--text-muted);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .ms,
  .last {
    font-size: 12px;
    text-align: right;
  }
  .tags {
    display: flex;
    gap: 6px;
    min-width: 0;
    overflow: hidden;
  }
  .tag {
    max-width: 110px;
    height: 20px;
    padding: 0 7px;
    overflow: hidden;
    font-size: 12px;
    line-height: 20px;
    color: var(--text-muted);
    text-overflow: ellipsis;
    white-space: nowrap;
    background: var(--surface-3);
    border-radius: 5px;
  }
  .more {
    flex-shrink: 0;
  }
  .hit {
    color: var(--text);
    background: color-mix(in oklab, var(--accent) 30%, transparent);
    border-radius: 2px;
  }
  /* The buttons take the place of latency and last used, so nothing moves. */
  .actions {
    position: absolute;
    right: 8px;
    display: flex;
    gap: 2px;
    align-items: center;
    padding-left: 8px;
    opacity: 0;
    pointer-events: none;
  }
  .row:hover .actions,
  .row:focus-within .actions,
  .row.busy .actions {
    opacity: 1;
    pointer-events: auto;
  }
  .row:hover :is(.ms, .last),
  .row:focus-within :is(.ms, .last),
  .row.busy :is(.ms, .last) {
    opacity: 0;
  }
  .more-btn {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    color: var(--text-muted);
    border-radius: var(--radius-sm);
  }
  .more-btn:hover,
  .more-btn.on {
    color: var(--text);
    background: var(--surface-3);
  }

  /* Narrower: drop what the details panel also says. */
  @container hosts (max-width: 860px) {
    .main {
      grid-template-columns: 14px minmax(0, 1fr) minmax(0, 1.2fr) minmax(0, 1fr) 76px;
    }
    .ms {
      display: none;
    }
  }
  @container hosts (max-width: 640px) {
    .main {
      grid-template-columns: 14px minmax(0, 1fr) auto;
      grid-template-rows: auto auto;
      gap: 0 12px;
      align-content: center;
    }
    .main > :global(:first-child) {
      grid-row: 1 / 3;
    }
    .address {
      grid-row: 2;
      grid-column: 2;
      font-size: 12px;
    }
    .tags {
      grid-row: 1 / 3;
      grid-column: 3;
    }
    .tag,
    .last {
      display: none;
    }
    .row:hover .tags,
    .row:focus-within .tags {
      opacity: 0;
    }
  }

  /* Grid: every host is a card. */
  :global(.grid-view) .row {
    align-items: stretch;
    height: 112px;
    padding: 0;
    background: var(--surface-1);
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  :global(.grid-view) .row:hover {
    border-color: var(--border-strong);
  }
  :global(.grid-view) .row.picked {
    background: color-mix(in oklab, var(--accent) 12%, var(--surface-1));
    border-color: var(--accent);
  }
  :global(.grid-view) .main {
    grid-template-columns: 14px minmax(0, 1fr) auto;
    grid-template-rows: 20px 18px 1fr;
    gap: 2px 8px;
    padding: 12px;
  }
  :global(.grid-view) .main > :global(:first-child) {
    grid-row: 1;
  }
  :global(.grid-view) .address {
    grid-row: 2;
    grid-column: 2 / 4;
    font-size: 12px;
  }
  :global(.grid-view) .tags {
    grid-row: 3;
    grid-column: 1 / 3;
    align-self: end;
  }
  :global(.grid-view) .last {
    display: block;
    grid-row: 3;
    grid-column: 3;
    align-self: end;
  }
  :global(.grid-view) .ms {
    display: block;
    grid-row: 1;
    grid-column: 3;
  }
  :global(.grid-view) .tag {
    display: block;
    max-width: 70px;
  }
  :global(.grid-view) .row:is(:hover, :focus-within) :is(.last, .tags) {
    opacity: 1;
  }
  :global(.grid-view) .pick {
    position: absolute;
    top: 11px;
    left: 11px;
    margin: 0;
  }
  :global(.grid-view) .row:is(:hover, :focus-within, .picked) .main > :global(:first-child),
  :global(.grid-view.selecting) .main > :global(:first-child) {
    opacity: 0;
  }
  :global(.grid-view) .actions {
    top: 6px;
    right: 6px;
    background: var(--surface-1);
    border-radius: var(--radius-sm);
  }
</style>
