<script lang="ts">
import { flip } from "svelte/animate";
import { cubicOut } from "svelte/easing";
import type { TransitionConfig } from "svelte/transition";
import { shell } from "$features/shell/shell.state.svelte";
import { CaretLeft, CaretRight, House, X } from "$lib/icons";
import { wiggle } from "$lib/motion";
import { motion, motionLevel } from "$lib/platform";

/** A background tab wiggles when its bell rings. */
function ringing(node: HTMLElement, _at: number) {
  return {
    update(at: number) {
      if (at && !node.classList.contains("active")) wiggle(node);
    },
  };
}

import { type Snippet, tick } from "svelte";
import { closing } from "./closing.svelte";
import SessionAvatar from "./SessionAvatar.svelte";
import { sessions, type Tab } from "./session.svelte";
import { describeState } from "./state";
import TabCard from "./TabCard.svelte";
import TabDragLayer from "./TabDragLayer.svelte";
import TabList from "./TabList.svelte";
import TabMenu from "./TabMenu.svelte";
import TabRename from "./TabRename.svelte";
import TabTools from "./TabTools.svelte";
import { tabDrag } from "./tabdrag.svelte";
import { TabHover } from "./tabhover.svelte";
import { TabPress, takeTabs } from "./tabpress.svelte";

interface Props {
  /** Offer "Move to a new window" on each tab. */
  tearOff?: boolean;
  acceptDrop?: boolean;
  /** Replaces the new-tab button (the quick terminal opens shells, not the hosts screen). */
  newTab?: Snippet;
}

let { tearOff = true, acceptDrop = true, newTab }: Props = $props();

/** Middle-click closes a tab, as in a browser. */
function middleClose(e: MouseEvent, tab: (typeof sessions.tabs)[number]) {
  if (e.button !== 1) return;
  e.preventDefault();
  void closing.tab(tab);
}

let strip: HTMLDivElement | undefined = $state();
const press = new TabPress({ area: () => strip, vertical: false, tearOff: () => tearOff });
$effect(() => () => press.stop());
$effect(() => {
  const header = strip?.closest("header");
  if (!acceptDrop || !header) return;
  void sessions.tabs.length;
  return takeTabs(header, press);
});
function reveal(key: string | null) {
  strip
    ?.querySelector<HTMLElement>(`[data-tab="${key}"]`)
    ?.scrollIntoView({ block: "nearest", inline: "nearest" });
}
$effect(() => {
  const active = sessions.activeKey;
  if (active) void tick().then(() => reveal(active));
});

/** Tabs hidden past either end of the strip. */
let more = $state({ left: false, right: false });
function measure() {
  if (!strip) return;
  const { scrollLeft, clientWidth, scrollWidth } = strip;
  more = { left: scrollLeft > 1, right: scrollLeft + clientWidth < scrollWidth - 1 };
}
$effect(() => {
  void sessions.tabs.length;
  if (!strip) return;
  // Room taken by the scroll buttons, or a smaller window: the tab in front stays whole.
  const ro = new ResizeObserver(() => {
    measure();
    reveal(sessions.activeKey);
  });
  ro.observe(strip);
  void tick().then(measure);
  return () => ro.disconnect();
});
function scrollTabs(by: number) {
  strip?.scrollBy({ left: by, behavior: motionLevel() === "full" ? "smooth" : "auto" });
}
/** The wheel moves along the tabs. */
function onwheel(e: WheelEvent) {
  if (!strip || (!more.left && !more.right)) return;
  hover.dismiss();
  strip.scrollLeft += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
}

const hover = new TabHover();
$effect(() => () => hover.dismiss());

/** The tab right-clicked, and where. */
let menu = $state<{ tab: Tab; x: number; y: number } | null>(null);

/** A tab fades in where it opens; the others slide over (flip). */
function grow(_: HTMLElement, { out = false } = {}): TransitionConfig {
  const level = motionLevel();
  if (level === "off") return { duration: 0 };
  if (level === "reduced") return { duration: 100, css: (t) => `opacity: ${t}` };
  return {
    duration: out ? 90 : 160,
    easing: cubicOut,
    css: (t, u) => `opacity: ${t}; transform: translateY(${u * 6}px)`,
  };
}
</script>

<div class="flex min-w-0 items-center">
{#if more.left}
  <button type="button" class="nudge" aria-label="Earlier tabs" onclick={() => scrollTabs(-240)}><CaretLeft size={18} /></button>
{/if}
<div class="tab-scroll" role="tablist" aria-label="Tabs" bind:this={strip} onscroll={measure} {onwheel}>
  {#each sessions.tabs as tab, i (tab.key)}
    {@const s = sessions.session(tab.focused)}
    {@const label = sessions.nameOf(tab)}
    {@const count = sessions.panesOf(tab).length}
    {@const info = s ? describeState(s.state) : null}
    {@const parts = s && !s.title && !tab.name && s.hops.length > 1 ? s.hops : [label]}
    {@const active = tab.key === sessions.activeKey && !shell.page}
    <div
      class="tab"
      class:active
      class:lead={sessions.arrival?.at === i}
      data-arriving={sessions.arrival?.title}
      aria-busy={tab.moving}
      class:dragging={tabDrag.tab === tab}
      class:away={tabDrag.tab === tab && tabDrag.target.kind !== "strip"}
      class:prod={s?.environment === "prod"}
      data-tone={info?.tone}
      data-tab={tab.key}
      role="presentation"
      onpointerenter={(e) => e.pointerType === "mouse" && !e.buttons && s && hover.enter(tab, e.currentTarget)}
      onpointerleave={() => hover.leave()}
      onpointerdown={(e) => {
        hover.dismiss();
        press.press(e, tab, label);
      }}
      ondblclick={(e) => {
        if (s && !(e.target as Element).closest(".close")) sessions.renaming = tab.key;
      }}
      oncontextmenu={(e) => {
        e.preventDefault();
        if (tab.moving) return;
        hover.dismiss();
        menu = { tab, x: e.clientX, y: e.clientY };
      }}
      in:grow
      out:grow={{ out: true }}
      animate:flip={{ duration: motion(180) }}
      use:ringing={s?.bellAt ?? 0}
    >
      {#if sessions.renaming === tab.key}
        <TabRename {tab} {label} />
      {:else}
      <button
        type="button"
        role="tab"
        aria-selected={active}
        class="main"
        onclick={(e) => {
          if (!press.clicked(tab, e)) return;
          shell.leavePage();
          sessions.activate(tab.key);
        }}
        onkeydown={(e) => {
          if (e.key === "F2" && s) sessions.renaming = tab.key;
        }}
        onmousedown={(e) => e.button === 1 && e.preventDefault()}
        onauxclick={(e) => middleClose(e, tab)}
      >
        {#if s}
          <SessionAvatar session={s} size={22} />
        {:else}
          <House size={20} class="shrink-0" />
        {/if}
        <span class="min-w-0 flex-1 truncate text-left">
          {#each parts as part, p (p)}
            {#if p > 0}<span class="mx-1 text-faint">›</span>{/if}
            <span class={p < parts.length - 1 ? "text-faint" : ""}>{part}</span>
          {/each}
        </span>
        {#if count > 1}<span class="panes tabular">{count}</span>{/if}
        {#if sessions.panesOf(tab).some((p) => p.recording)}
          <span class="rec" title="Recording (output only)" aria-label="Recording">Rec</span>
        {/if}
      </button>
      {/if}
      <button type="button" class="close" aria-label="Close {label}" disabled={tab.moving} onclick={() => closing.tab(tab)}>
        <X size={18} />
      </button>
    </div>
  {/each}
  {#if sessions.arrival && sessions.arrival.at >= sessions.tabs.length}<span class="ghost" aria-hidden="true">{sessions.arrival.title}</span>{/if}
</div>
{#if more.right}
  <button type="button" class="nudge" aria-label="Later tabs" onclick={() => scrollTabs(240)}><CaretRight size={18} /></button>
{/if}
{#if more.left || more.right}<TabList />{/if}
<TabTools {newTab} />
</div>
<TabDragLayer />
{#if hover.shown && sessions.tabs.includes(hover.shown.tab) && !menu && !tabDrag.tab && sessions.renaming !== hover.shown.tab.key}
  <TabCard tab={hover.shown.tab} anchor={hover.shown.anchor} />
{/if}
{#if menu && sessions.tabs.includes(menu.tab)}
  <TabMenu tab={menu.tab} x={menu.x} y={menu.y} canMove={tearOff} onclose={() => (menu = null)} />
{/if}

<style>
  .tab-scroll {
    --under: var(--surface-1);

    display: flex;
    min-width: 0;
    height: 100%;
    align-items: center;
    gap: 4px;
    padding: 0 4px;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .nudge {
    display: grid;
    flex-shrink: 0;
    place-items: center;
    width: 28px;
    height: 36px;
    color: var(--text-muted);
    border-radius: var(--round);
  }
  .nudge:hover {
    color: var(--text);
    background: var(--surface-4);
  }
  .rec,
  .panes {
    flex-shrink: 0;
    font-size: 14px;
    color: var(--text-muted);
  }
  .rec {
    color: var(--danger);
  }
  /* Tabs share the room down to 130 px each; then the strip scrolls. */
  .tab {
    position: relative;
    display: flex;
    flex: 0 1 auto;
    align-items: center;
    width: 220px;
    min-width: 130px;
    height: 38px;
    color: var(--text-muted);
    border-radius: var(--round);
    touch-action: none;
    transition:
      background var(--dur-fast) var(--ease-out),
      color var(--dur-fast) var(--ease-out),
      opacity var(--dur-fast) var(--ease-out),
      margin var(--dur) var(--ease-out);
  }
  .main {
    display: flex;
    flex: 1;
    align-items: center;
    gap: 10px;
    min-width: 0;
    height: 100%;
    padding-left: 11px;
    border-radius: inherit;
  }
  .main:focus-visible {
    outline-offset: -2px;
  }
  .tab:not(.active):hover {
    color: var(--text);
    background: var(--surface-4);
  }
  .tab.active {
    --under: var(--tonal);

    font-weight: 500;
    color: var(--tonal-fg);
    background: var(--tonal);
  }
  /* Picked up: the tab lifts while the others slide around it. */
  .tab.dragging {
    z-index: 2;
    color: var(--text);
    cursor: grabbing;
    background: var(--surface-3);
    box-shadow: var(--shadow-pop);
  }
  /* Dragged off the strip: it waits, faded, for the drop. */
  .tab.away {
    opacity: 0.35;
    box-shadow: none;
  }
  .tab.prod .main::after {
    flex-shrink: 0;
    width: 7px;
    height: 7px;
    content: "";
    background: var(--danger);
    border-radius: 2px;
  }
  /* Room for a tab arriving from another window. */
  .tab.lead {
    margin-left: 184px;
  }
  .ghost,
  .tab.lead::after {
    flex-shrink: 0;
    width: 180px;
    height: 38px;
    padding: 0 16px;
    overflow: hidden;
    line-height: 38px;
    color: var(--tonal-fg);
    text-overflow: ellipsis;
    white-space: nowrap;
    background: var(--tonal);
    border-radius: var(--round);
  }
  .tab.lead::after {
    position: absolute;
    right: calc(100% + 4px);
    content: attr(data-arriving);
  }
  .close {
    display: grid;
    flex-shrink: 0;
    place-items: center;
    width: 36px;
    height: 36px;
    margin: 0 5px 0 4px;
    border-radius: 50%;
    opacity: 0;
  }
  .tab:hover .close,
  .tab.active .close,
  .close:focus-visible {
    opacity: 1;
  }
  .close:hover {
    background: color-mix(in oklab, currentcolor 14%, transparent);
  }
</style>
