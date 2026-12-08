<script lang="ts">
/** One saved server in the list (a row) or the grid (a card). */

import StateMark from "$features/terminal/StateMark.svelte";
import { sessions } from "$features/terminal/session.svelte";
import { DotsThree, FolderOpen, Star, TerminalWindow } from "$lib/icons";
import type { Host } from "$lib/ipc";
import { ago, fullTime } from "$lib/time";
import Avatar from "$lib/ui/Avatar.svelte";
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
const ping = $derived(library.reach[h.id]);
/** Terminals that are open on it. */
const live = $derived(
  sessions.list.filter(
    (s) => s.target.kind === "host" && s.target.hostId === h.id && s.state.kind === "ready",
  ).length,
);
const says = $derived(
  live
    ? "Connected"
    : ping?.status === "unreachable"
      ? "Not reachable"
      : ago(h.lastConnectedAt) || "Never used",
);
const about = $derived(
  [
    ping?.status === "reachable" ? `Answers in ${latency(ping.ms)}` : "",
    fullTime(h.lastConnectedAt),
  ]
    .filter(Boolean)
    .join(" · "),
);
</script>

{#snippet marked(text: string)}{#each highlight(text, query) as part, i (i)}{#if part.hit}<mark class="hit">{part.text}</mark>{:else}{part.text}{/if}{/each}{/snippet}

{#snippet mark()}<StateMark tone="live" label="Connected" />{/snippet}

<div
  class="line row"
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
    <Avatar name={h.label} seed={h.groupId ?? h.id} size={34} mark={live ? mark : undefined} />
    <span class="name">
      <span class="truncate">{@render marked(h.label)}</span>
      {#if h.favorite}<Star size={15} weight="fill" class="shrink-0 text-muted" aria-label="Favourite" />{/if}
    </span>
    <span class="address" title={address}>{@render marked(address)}</span>
    <span class="tags">
      <EnvTag env={h.environment} />
      {#each h.tags.slice(0, TAGS) as tag (tag)}<span class="tag">{tag}</span>{/each}
      {#if h.tags.length > TAGS}<span class="tag" title={h.tags.slice(TAGS).join(", ")}>+{h.tags.length - TAGS}</span>{/if}
    </span>
    <span class="says" class:live title={about}><HostStatus host={h} /><span class="truncate">{says}</span></span>
  </button>
  <div class="actions">
    <IconButton label="Connect" size={36} tip="top" onclick={onconnect}><TerminalWindow size={18} /></IconButton>
    {#if h.protocol === "ssh"}
      <IconButton label="Files" size={36} tip="top" onclick={() => library.browse(h)}><FolderOpen size={18} /></IconButton>
    {/if}
    <Menu label="Actions for {h.label}" floating width="270px" open={menuOpen} onopenchange={onmenu}>
      {#snippet trigger(props)}
        <button type="button" class="round more-btn" aria-label="More actions for {h.label}" {...props}>
          <DotsThree size={20} />
        </button>
      {/snippet}
      <HostActions host={h} />
    </Menu>
  </div>
</div>

<style>
  .row {
    z-index: 1;
    gap: 0;
    height: calc(60px * var(--density));
    min-height: 48px;
    padding: 0 8px 0 0;
  }
  .row.busy {
    background: var(--surface-2);
  }
  .row.picked {
    color: var(--tonal-fg);
    background: var(--tonal);
  }
  .row.fresh {
    animation: fresh 1.6s var(--ease-out);
  }
  @keyframes fresh {
    from {
      background: var(--tonal);
      opacity: 0;
    }
    20% {
      opacity: 1;
    }
  }
  /* The tick box takes the picture's place. */
  .pick {
    position: absolute;
    left: 22px;
    z-index: 2;
    opacity: 0;
  }
  .row:hover .pick,
  .row:focus-within .pick,
  :global(.selecting) .pick {
    opacity: 1;
  }
  .row:hover :global(.avatar),
  .row:focus-within :global(.avatar),
  :global(.selecting) .row :global(.avatar) {
    opacity: 0;
  }
  .main {
    display: grid;
    flex: 1;
    grid-template-columns: 34px minmax(0, 1.1fr) minmax(0, 1fr) minmax(0, 1.25fr) 136px;
    gap: 14px;
    align-items: center;
    align-self: stretch;
    min-width: 0;
    padding: 0 6px 0 14px;
    text-align: left;
    border-radius: inherit;
    outline-offset: -2px;
  }
  .name {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    font-weight: 500;
  }
  .address {
    overflow: hidden;
    color: var(--text-muted);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .says {
    display: flex;
    gap: 6px;
    align-items: center;
    min-width: 0;
    font-size: 14px;
    color: var(--text-muted);
  }
  .says.live {
    font-weight: 500;
    color: var(--success);
  }
  .picked :is(.address, .says) {
    color: inherit;
  }
  .tags {
    display: flex;
    gap: 6px;
    min-width: 0;
    overflow: hidden;
  }
  .tags > :global(.tag) {
    flex-shrink: 1;
    min-width: 34px;
    max-width: 130px;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  /* A block, or a long tag is cut without the dots. */
  .tags > :global(.tag:not([data-env])) {
    display: block;
  }
  /* Only the last one gives way. */
  .tags > :global(.tag:not(:last-child)) {
    flex-shrink: 0;
  }
  .tags > :global([data-env]) {
    flex-shrink: 0;
  }
  .row:is(:hover, .busy, .picked) .tag:not(.prod) {
    background: var(--surface-4);
  }
  .hit {
    color: var(--tonal-fg);
    background: var(--tonal);
    border-radius: 3px;
  }
  /* The buttons take the place of the last column, so nothing moves. */
  .actions {
    position: absolute;
    right: 8px;
    display: flex;
    gap: 2px;
    align-items: center;
    opacity: 0;
    pointer-events: none;
  }
  .row:hover .actions,
  .row:focus-within .actions,
  .row.busy .actions {
    opacity: 1;
    pointer-events: auto;
  }
  .row:hover .says,
  .row:focus-within .says,
  .row.busy .says {
    opacity: 0;
  }
  .more-btn {
    width: 36px;
    height: 36px;
  }

  /* Narrower: drop what the details panel also says. */
  @container hosts (max-width: 820px) {
    :global(.hosts:not(.grid-view)) .main {
      grid-template-columns: 34px minmax(0, 1fr) auto 136px;
      grid-template-rows: auto auto;
      row-gap: 0;
      align-content: center;
    }
    :global(.hosts:not(.grid-view)) .main > :global(:is(.avatar, .tags, .says)) {
      grid-row: 1 / 3;
    }
    :global(.hosts:not(.grid-view)) .main > :global(.tags) {
      grid-column: 3;
    }
    :global(.hosts:not(.grid-view)) .main > :global(.says) {
      grid-column: 4;
    }
    :global(.hosts:not(.grid-view)) .main > .address {
      grid-row: 2;
      grid-column: 2;
      font-size: 14px;
    }
    .row .tag {
      display: none;
    }
  }
  @container hosts (max-width: 560px) {
    :global(.hosts:not(.grid-view)) .main {
      grid-template-columns: 34px minmax(0, 1fr) auto;
    }
    :global(.hosts:not(.grid-view)) .main > .says {
      display: none;
    }
  }

  /* Grid: every server is a card. */
  :global(.grid-view) .row {
    align-items: stretch;
    height: 148px;
    padding: 0;
    border-radius: var(--radius-lg);
    box-shadow: inset 0 0 0 1px var(--border-strong);
  }
  :global(.grid-view) .row::before {
    display: none;
  }
  :global(.grid-view) .row.open {
    box-shadow: inset 0 0 0 2px var(--accent);
  }
  :global(.grid-view) .main {
    grid-template-columns: 34px minmax(0, 1fr);
    grid-template-rows: 22px 20px 1fr;
    gap: 0 14px;
    padding: 18px;
  }
  :global(.grid-view) .main > :global(.avatar) {
    grid-row: 1 / 3;
  }
  :global(.grid-view) .address {
    grid-row: 2;
    grid-column: 2;
    font-size: 14px;
  }
  :global(.grid-view) .tags {
    grid-row: 3;
    grid-column: 1 / 3;
    align-self: end;
    padding-right: 96px;
  }
  :global(.grid-view) .says {
    position: absolute;
    right: 18px;
    bottom: 19px;
    max-width: 120px;
  }
  :global(.grid-view) .pick {
    top: 26px;
    left: 26px;
  }
  :global(.grid-view) .actions {
    right: 12px;
    bottom: 12px;
  }
</style>
