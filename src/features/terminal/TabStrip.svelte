<script lang="ts">
import { CaretLeft, CaretRight, HardDrives, X } from "phosphor-svelte";
import { flip } from "svelte/animate";
import { cubicOut } from "svelte/easing";
import type { TransitionConfig } from "svelte/transition";
import { shell } from "$features/shell/shell.state.svelte";
import { fullscreen } from "$lib/fullscreen.svelte";
import { commands, inTauri } from "$lib/ipc";
import { wiggle } from "$lib/motion";
import { motion, motionLevel } from "$lib/platform";
import { isQuickWindow, isTornOffWindow } from "$lib/window";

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
import { NativeTabDrag } from "./native-tab-drag";
import StateDot from "./StateDot.svelte";
import { sessions, type Tab } from "./session.svelte";
import { describeState } from "./state";
import TabCard from "./TabCard.svelte";
import TabDragLayer from "./TabDragLayer.svelte";
import TabList from "./TabList.svelte";
import TabMenu from "./TabMenu.svelte";
import TabRename from "./TabRename.svelte";
import TabTools from "./TabTools.svelte";
import { START_PX, stripIndex, tabDrag } from "./tabdrag.svelte";
import { TabHover } from "./tabhover.svelte";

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
$effect(() => {
  if (!inTauri || !acceptDrop) return;
  const header = strip?.closest("header");
  if (!header) return;
  const register = () => {
    const { top, height } = header.getBoundingClientRect();
    void commands
      .windowDragBar({ top, height, single: isTornOffWindow && sessions.tabs.length === 1 })
      .catch(() => undefined);
  };
  void sessions.tabs.length;
  const observer = new ResizeObserver(register);
  observer.observe(header);
  const frame = header.closest(".header-frame");
  if (frame) observer.observe(frame);
  register();
  return () => {
    observer.disconnect();
    void commands.windowDragBar(null).catch(() => undefined);
  };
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

let suppressDragClick: string | null = null;
let abandonPress: (() => void) | null = null;
let settling = false;
$effect(() => () => abandonPress?.());

/** Press on a tab: past a few pixels it becomes a drag (reorder, split, or move out). */
function press(e: PointerEvent, tab: Tab, label: string) {
  if (
    settling ||
    abandonPress ||
    tab.moving ||
    e.button !== 0 ||
    (e.target as HTMLElement).closest(".close") ||
    !strip
  )
    return;
  const el = ((e.target as HTMLElement).closest("button") ?? e.currentTarget) as HTMLElement;
  el.setPointerCapture(e.pointerId);
  const start = { x: e.clientX, y: e.clientY };
  const floating = isTornOffWindow && sessions.tabs.length === 1 && !fullscreen.on;
  const native = inTauri && tearOff ? new NativeTabDrag(start, label, floating) : null;
  let tracking = false;
  let dragging = false;
  let prepared = false;
  const move = (m: PointerEvent) => {
    if (m.pointerId !== e.pointerId) return;
    if (!dragging) {
      if (Math.hypot(m.clientX - start.x, m.clientY - start.y) < START_PX || !strip) return;
      dragging = true;
      if (!native?.floating) tabDrag.begin(tab, label);
    }
    if (!strip) return;
    if (!native?.floating) {
      tabDrag.update(m, strip.getBoundingClientRect(), inTauri && tearOff);
      if (tabDrag.target.kind === "strip") reorder(tab, m.clientX);
    }
    if (native && !floating && !prepared && !isQuickWindow && tabDrag.target.kind !== "strip") {
      prepared = true;
      void commands.windowPrepare().catch(() => undefined);
    }
    const nextTracking = floating || tabDrag.target.kind === "outside";
    if (nextTracking || tracking) native?.update(m, nextTracking);
    tracking = nextTracking;
  };
  const stop = () => {
    abandonPress = null;
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", end);
    window.removeEventListener("keydown", onEscape, true);
    window.removeEventListener("blur", windowBlur);
    el.removeEventListener("lostpointercapture", abandon);
    const was = dragging;
    dragging = false;
    return was;
  };
  const end = (u: PointerEvent) => {
    if (u.pointerId !== e.pointerId || !stop()) return;
    suppressDragClick = tab.key;
    setTimeout(() => {
      suppressDragClick = null;
    }, 0);
    if (u.type === "pointercancel" || !strip) {
      tabDrag.cancel();
      void native?.cancel().catch(() => undefined);
      return;
    }
    if (!native?.floating) tabDrag.update(u, strip.getBoundingClientRect(), inTauri && tearOff);
    const outside = floating || tabDrag.target.kind === "outside";
    if (native && (outside || tracking)) {
      settling = true;
      void native
        .finish(u, outside)
        .then(async (target) => {
          if (target) {
            tabDrag.cancel();
            await sessions.sendTo(tab, target);
            return;
          }
          if (!native.floating) await tabDrag.drop({ x: u.clientX, y: u.clientY });
        })
        .catch(() => tabDrag.cancel())
        .finally(() => {
          settling = false;
        });
    } else {
      void tabDrag.drop({ x: u.clientX, y: u.clientY });
    }
  };
  // Windows took the mouse away (focus moved, Alt+Tab) without a release: put the tab back
  // rather than leave the drag hanging. A normal release reaches `end` first.
  const abandon = () => {
    if (stop()) {
      tabDrag.cancel();
      void native?.cancel().catch(() => undefined);
    }
  };
  const windowBlur = (b: FocusEvent) => {
    if (b.target === window) abandon();
  };
  const onEscape = (k: KeyboardEvent) => {
    if (k.key !== "Escape" || !dragging) return;
    k.preventDefault();
    k.stopPropagation();
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    abandon();
  };
  abandonPress = abandon;
  // On the window: a quick real-mouse flick leaves the tab before the drag starts.
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
  window.addEventListener("keydown", onEscape, true);
  window.addEventListener("blur", windowBlur);
  el.addEventListener("lostpointercapture", abandon);
}

/** Move the dragged tab to where the pointer is among the others. */
function reorder(tab: Tab, x: number) {
  const others = [...(strip?.querySelectorAll<HTMLElement>("[data-tab]") ?? [])].filter(
    (el) => el.dataset.tab !== tab.key,
  );
  const centres = others.map((el) => {
    const r = el.getBoundingClientRect();
    return r.left + r.width / 2;
  });
  sessions.moveTab(tab, stripIndex(x, centres));
}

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
  <button type="button" class="nudge" aria-label="Earlier tabs" onclick={() => scrollTabs(-240)}><CaretLeft size={12} /></button>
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
        press(e, tab, label);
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
        class="flex h-full min-w-0 flex-1 items-center gap-1.5 pl-2.5"
        onclick={(e) => {
          if (e.detail === 0 || suppressDragClick !== tab.key) {
            shell.leavePage();
            sessions.activate(tab.key);
          }
        }}
        onkeydown={(e) => {
          if (e.key === "F2" && s) sessions.renaming = tab.key;
        }}
        onmousedown={(e) => e.button === 1 && e.preventDefault()}
        onauxclick={(e) => middleClose(e, tab)}
      >
        {#if info}
          <StateDot tone={info.tone} label={info.label} />
        {:else}
          <HardDrives size={14} class="shrink-0" />
        {/if}
        <span class="truncate text-xs">
          {#each parts as part, p (p)}
            {#if p > 0}<span class="mx-1 text-faint">›</span>{/if}
            <span class={p < parts.length - 1 ? "text-faint" : ""}>{part}</span>
          {/each}
        </span>
        {#if count > 1}<span class="panes tabular">{count}</span>{/if}
        {#if sessions.panesOf(tab).some((p) => p.recording)}
          <span class="rec" title="Recording (output only)" aria-label="Recording">REC</span>
        {/if}
      </button>
      {/if}
      <button type="button" class="close" aria-label="Close {label}" disabled={tab.moving} onclick={() => closing.tab(tab)}>
        <X size={12} />
      </button>
    </div>
  {/each}
  {#if sessions.arrival && sessions.arrival.at >= sessions.tabs.length}<span class="ghost" class:own={sessions.tabs.length === 0} aria-hidden="true">{sessions.arrival.title}</span>{/if}
</div>
{#if more.right}
  <button type="button" class="nudge" aria-label="Later tabs" onclick={() => scrollTabs(240)}><CaretRight size={12} /></button>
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
    display: flex;
    min-width: 0;
    height: 100%;
    align-items: flex-end;
    gap: 2px;
    padding: 6px 4px 0;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .nudge {
    display: grid;
    flex-shrink: 0;
    place-items: center;
    width: 20px;
    height: 28px;
    color: var(--text-muted);
    border-radius: var(--radius-sm);
  }
  .nudge:hover {
    color: var(--text);
    background: var(--surface-3);
  }
  .rec {
    flex-shrink: 0;
    padding: 0 4px;
    font-size: 11px;
    font-weight: 600;
    color: var(--danger);
    border: 1px solid currentColor;
    border-radius: 3px;
  }
  .panes {
    flex-shrink: 0;
    min-width: 16px;
    padding: 0 4px;
    font-size: 11px;
    line-height: 16px;
    text-align: center;
    background: color-mix(in oklab, var(--text) 12%, transparent);
    border-radius: 4px;
  }
  /* Tabs share the room down to 120 px each; then the strip scrolls. */
  .tab {
    position: relative;
    display: flex;
    flex: 0 1 auto;
    width: 200px;
    align-items: center;
    min-width: 120px;
    height: 36px;
    color: var(--text-muted);
    border-radius: 8px 8px 0 0;
    touch-action: none;
    transition:
      background var(--dur-fast) var(--ease-out),
      color var(--dur-fast) var(--ease-out),
      opacity var(--dur-fast) var(--ease-out),
      margin var(--dur) var(--ease-out);
  }
  .tab:not(.active):hover {
    color: var(--text);
    background: color-mix(in oklab, var(--text) 7%, transparent);
  }
  /* The tab in front is one piece with the page below it. */
  .tab.active {
    color: var(--text);
    background: var(--bg);
  }
  /* A hairline between two quiet tabs. */
  .tab:not(.active):not(:hover) + .tab:not(.active):not(:hover)::before {
    position: absolute;
    left: -1px;
    width: 1px;
    height: 16px;
    content: "";
    background: var(--border-strong);
  }
  /* Picked up: the tab lifts while the others slide around it. */
  .tab.dragging {
    z-index: 2;
    color: var(--text);
    cursor: grabbing;
    background: var(--surface-4);
    border-radius: 8px;
    box-shadow: var(--shadow-pop);
  }
  /* Dragged off the strip: it waits, faded, for the drop. */
  .tab.away {
    opacity: 0.35;
    box-shadow: none;
  }
  .tab.prod {
    background: color-mix(in oklab, var(--danger) 10%, transparent);
  }
  .tab.prod.active {
    background: color-mix(in oklab, var(--danger) 12%, var(--bg));
    box-shadow: inset 0 2px 0 var(--danger);
  }
  /* Room for a tab arriving from another window. */
  .tab.lead {
    margin-left: 162px;
  }
  .ghost,
  .tab.lead::after {
    flex-shrink: 0;
    width: 160px;
    height: 34px;
    padding: 0 12px;
    overflow: hidden;
    font-size: 12px;
    line-height: 32px;
    color: var(--text);
    text-overflow: ellipsis;
    white-space: nowrap;
    background: color-mix(in oklab, var(--accent) 18%, transparent);
    border: 1px dashed var(--accent);
    border-radius: 8px;
  }
  /* The only tab this window will have: it already looks like it. */
  .ghost.own {
    width: 200px;
    height: 36px;
    line-height: 36px;
    background: var(--bg);
    border: 0;
    border-radius: 8px 8px 0 0;
  }
  .tab.lead::after {
    position: absolute;
    right: calc(100% + 2px);
    content: attr(data-arriving);
  }
  .close {
    display: grid;
    flex-shrink: 0;
    place-items: center;
    width: 24px;
    height: 24px;
    margin: 0 5px 0 2px;
    border-radius: 5px;
    opacity: 0;
  }
  .tab:hover .close,
  .tab.active .close,
  .close:focus-visible {
    opacity: 1;
  }
  .close:hover {
    color: var(--text);
    background: color-mix(in oklab, var(--text) 14%, transparent);
  }
</style>
