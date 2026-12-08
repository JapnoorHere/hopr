<script lang="ts">
/** The open terminals, in the side menu: click to go there, drag to reorder, split or move out. */
import { tick } from "svelte";
import { flip } from "svelte/animate";
import { shell } from "$features/shell/shell.state.svelte";
import { Bell, X } from "$lib/icons";
import { expand } from "$lib/motion";
import { motion } from "$lib/platform";
import { closing } from "./closing.svelte";
import SessionAvatar from "./SessionAvatar.svelte";
import { sessions, type Tab } from "./session.svelte";
import TabCard from "./TabCard.svelte";
import TabDragLayer from "./TabDragLayer.svelte";
import TabMenu from "./TabMenu.svelte";
import TabRename from "./TabRename.svelte";
import { tabDrag } from "./tabdrag.svelte";
import { TabHover } from "./tabhover.svelte";
import { TabPress, takeTabs } from "./tabpress.svelte";

interface Props {
  /** The side menu: tabs from other windows can be dropped anywhere on it. */
  area: HTMLElement | undefined;
  /** Only the pictures. */
  folded: boolean;
  /** The menu is at the right edge of the window. */
  right: boolean;
}

let { area, folded, right }: Props = $props();

/** How long a new one takes to make room for itself. */
const OPEN_MS = 160;

const press = new TabPress({ area: () => area, vertical: true, tearOff: () => true });
$effect(() => () => press.stop());
$effect(() => {
  if (!area) return;
  // A window with one tab can be dragged onto another by its header.
  void sessions.tabs.length;
  return takeTabs(area, press);
});

const hover = new TabHover();
$effect(() => () => hover.dismiss());
let menu = $state<{ tab: Tab; x: number; y: number } | null>(null);
let list = $state<HTMLElement>();

// The one in front stays in view.
$effect(() => {
  const key = sessions.activeKey;
  const show = () =>
    list?.querySelector(`[data-tab="${key}"]`)?.scrollIntoView({ block: "nearest" });
  void tick().then(show);
  // Again once a new one has its full height.
  const later = setTimeout(show, motion(OPEN_MS) + 40);
  return () => clearTimeout(later);
});

const tabs = $derived(sessions.sessionTabs);
const coming = $derived(sessions.arrival);
/** The tab a new one from another window would land in front of. */
const before = $derived(
  coming ? (sessions.tabs.slice(coming.at).find((t) => !t.isHome)?.key ?? null) : null,
);

function onkeydown(e: KeyboardEvent) {
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  const all = [...(list?.querySelectorAll<HTMLElement>(".main") ?? [])];
  const next = all[all.indexOf(e.target as HTMLElement) + (e.key === "ArrowDown" ? 1 : -1)];
  if (!next) return;
  e.preventDefault();
  next.focus();
}
</script>

{#snippet ghost()}<div class="ghost" transition:expand={{ duration: 140 }}><span>{coming?.title}</span></div>{/snippet}

<!-- svelte-ignore a11y_no_noninteractive_element_interactions (arrow keys move along the list) -->
<div class="list" class:folded role="tablist" aria-orientation="vertical" aria-label="Open terminals" tabindex="-1" bind:this={list} {onkeydown} onscroll={() => hover.dismiss()}>
  {#each tabs as tab (tab.key)}
    {@const s = sessions.session(tab.focused)}
    {@const label = sessions.nameOf(tab)}
    {@const count = sessions.panesOf(tab).length}
    {@const active = tab.key === sessions.activeKey && !shell.page}
    {@const rang = !active && !!s?.bellAt}
    <div animate:flip={{ duration: motion(180) }} transition:expand={{ duration: OPEN_MS }} data-slot>
    {#if before === tab.key}{@render ghost()}{/if}
    <div
      class="tab"
      class:active
      class:dragging={tabDrag.tab === tab}
      class:away={tabDrag.tab === tab && tabDrag.target.kind !== "strip"}
      class:prod={s?.environment === "prod"}
      aria-busy={tab.moving}
      data-tab={tab.key}
      role="presentation"
      onpointerenter={(e) => e.pointerType === "mouse" && !e.buttons && s && hover.enter(tab, e.currentTarget)}
      onpointerleave={() => hover.leave()}
      onpointerdown={(e) => {
        hover.dismiss();
        press.press(e, tab, label);
      }}
      ondblclick={(e) => {
        if (s && !folded && !(e.target as Element).closest(".close")) sessions.renaming = tab.key;
      }}
      oncontextmenu={(e) => {
        e.preventDefault();
        if (tab.moving) return;
        hover.dismiss();
        menu = { tab, x: e.clientX, y: e.clientY };
      }}
    >
      {#if sessions.renaming === tab.key && !folded}
        <TabRename {tab} {label} />
      {:else}
        <button
          type="button"
          role="tab"
          class="main"
          aria-selected={active}
          aria-label={label}
          onclick={(e) => {
            if (!press.clicked(tab, e)) return;
            shell.leavePage();
            sessions.activate(tab.key);
          }}
          onkeydown={(e) => {
            if (e.key === "F2" && s) sessions.renaming = tab.key;
            else if (e.key === "Delete") void closing.tab(tab);
          }}
          onmousedown={(e) => e.button === 1 && e.preventDefault()}
          onauxclick={(e) => {
            if (e.button !== 1) return;
            e.preventDefault();
            void closing.tab(tab);
          }}
        >
          {#if s}<SessionAvatar session={s} />{/if}
          <span class="name">{label}</span>
          {#if rang}<span class="side" title="It rang its bell"><Bell size={18} aria-label="Bell" /></span>{/if}
          {#if sessions.panesOf(tab).some((p) => p.recording)}<span class="rec" title="Recording (output only)">Rec</span>{/if}
          {#if count > 1}<span class="side tabular" title="{count} terminals side by side">{count}</span>{/if}
        </button>
        <button type="button" class="close" aria-label="Close {label}" title="Close" disabled={tab.moving} onclick={() => closing.tab(tab)}><X size={18} /></button>
      {/if}
    </div>
    </div>
  {/each}
  {#if coming && !before}{@render ghost()}{/if}
</div>
<TabDragLayer />
{#if hover.shown && sessions.tabs.includes(hover.shown.tab) && !menu && !tabDrag.tab && sessions.renaming !== hover.shown.tab.key}
  <TabCard tab={hover.shown.tab} anchor={hover.shown.anchor} beside={right ? "left" : "right"} />
{/if}
{#if menu && sessions.tabs.includes(menu.tab)}
  <TabMenu tab={menu.tab} x={menu.x} y={menu.y} canMove onclose={() => (menu = null)} />
{/if}

<style>
  .list {
    --under: var(--surface-1);

    flex: 1;
    min-height: 40px;
    /* Room above the first, and never cut through the last. */
    padding-block: 2px;
    scroll-padding-block: 2px;
    overflow: hidden auto;
    scrollbar-gutter: auto;
    outline: none;
  }
  .list::-webkit-scrollbar {
    width: 0;
  }
  .tab {
    position: relative;
    display: flex;
    align-items: center;
    height: calc(44px * var(--density));
    min-height: 38px;
    border-radius: var(--round);
    touch-action: none;
    transition:
      background var(--dur-fast) var(--ease-out),
      opacity var(--dur-fast) var(--ease-out);
  }
  [data-slot] + [data-slot] {
    padding-top: 3px;
  }
  .tab:hover {
    background: var(--surface-4);
  }
  .tab.active {
    --under: var(--tonal);

    font-weight: 500;
    color: var(--tonal-fg);
    background: var(--tonal);
  }
  .tab.dragging {
    z-index: 2;
    cursor: grabbing;
    background: var(--surface-3);
    box-shadow: var(--shadow-pop);
  }
  /* Dragged out of the menu: it waits, faded, for the drop. */
  .tab.away {
    opacity: 0.35;
    box-shadow: none;
  }
  .main {
    display: flex;
    flex: 1;
    align-items: center;
    gap: 12px;
    min-width: 0;
    height: 100%;
    padding: 0 10px;
    text-align: left;
    border-radius: inherit;
  }
  .main:focus-visible {
    outline-offset: -2px;
  }
  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .side,
  .rec {
    flex-shrink: 0;
    font-size: 14px;
    font-weight: 500;
    color: var(--text-muted);
  }
  .active .side {
    color: inherit;
  }
  .rec {
    color: var(--danger);
  }
  /* Production is marked here too, before anything is typed there. */
  .prod .name::after {
    display: inline-block;
    width: 7px;
    height: 7px;
    margin-left: 8px;
    vertical-align: 2px;
    content: "";
    background: var(--danger);
    border-radius: 2px;
  }
  .close {
    position: absolute;
    right: 6px;
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    color: var(--text-muted);
    border-radius: 50%;
    opacity: 0;
  }
  .tab:hover .close,
  .close:focus-visible {
    opacity: 1;
  }
  .tab:hover .main {
    padding-right: 40px;
  }
  .tab:hover :is(.side, .rec) {
    display: none;
  }
  .close:hover {
    color: var(--text);
    background: color-mix(in oklab, var(--text) 12%, transparent);
  }
  .folded .tab {
    width: 48px;
  }
  .folded :is(.name, .side, .rec, .close) {
    display: none;
  }
  .folded .tab .main {
    justify-content: center;
    padding: 0;
  }
  /* A tab arriving from another window. */
  .ghost {
    display: flex;
    align-items: center;
    height: 52px;
    padding: 0 14px;
    overflow: hidden;
    color: var(--tonal-fg);
    white-space: nowrap;
    background: var(--tonal);
    border-radius: var(--round);
  }
</style>
