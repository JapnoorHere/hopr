<script lang="ts">
import {
  ArrowSquareOut,
  ListBullets,
  Plus,
  SquareSplitHorizontal,
  SquareSplitVertical,
  TerminalWindow,
  X,
} from "phosphor-svelte";
import { flip } from "svelte/animate";
import { cubicOut } from "svelte/easing";
import { fade, type TransitionConfig } from "svelte/transition";
import { crumbs } from "$features/hosts/chain";
import { shell } from "$features/shell/shell.state.svelte";
import { fullscreen } from "$lib/fullscreen.svelte";
import { commands, inTauri } from "$lib/ipc";
import { wiggle } from "$lib/motion";
import { motion, motionLevel } from "$lib/platform";
import { isTornOffWindow } from "$lib/window";

/** A background tab wiggles when its bell rings. */
function ringing(node: HTMLElement, _at: number) {
  return {
    update(at: number) {
      if (at && !node.classList.contains("active")) wiggle(node);
    },
  };
}

import { type Snippet, tick } from "svelte";
import IconButton from "$lib/ui/IconButton.svelte";
import { closing } from "./closing.svelte";
import { NativeTabDrag } from "./native-tab-drag";
import { sessions, type Tab } from "./session.svelte";
import { describeState } from "./state";
import TabDragLayer from "./TabDragLayer.svelte";
import TabMenu from "./TabMenu.svelte";
import { START_PX, stripIndex, tabDrag } from "./tabdrag.svelte";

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
    void commands.windowDragBar({ top, height }).catch(() => undefined);
  };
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
$effect(() => {
  const active = sessions.activeKey;
  if (!active) return;
  void tick().then(() => {
    const tab = strip?.querySelector<HTMLElement>(`[data-tab="${active}"]`);
    tab?.scrollIntoView({ block: "nearest", inline: "nearest" });
  });
});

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

/** A tab grows to its width when it opens and collapses when it closes. */
function grow(node: HTMLElement, { out = false } = {}): TransitionConfig {
  const level = motionLevel();
  if (level === "off") return { duration: 0 };
  const width = node.offsetWidth;
  if (level === "reduced") return { duration: 100, css: (t) => `opacity: ${t}` };
  return {
    duration: out ? 140 : 200,
    easing: cubicOut,
    css: (t) => `max-width: ${t * width}px; opacity: ${t}; overflow: hidden`,
  };
}
</script>

<div class="flex min-w-0 items-center gap-1 pl-1">
<div class="tab-scroll flex min-w-0 items-center gap-1" role="tablist" aria-label="Tabs" bind:this={strip}>
  {#each sessions.tabs as tab (tab.key)}
    {@const s = sessions.session(tab.focused)}
    {@const label = s?.title ?? s?.label ?? "New tab"}
    {@const count = sessions.panesOf(tab).length}
    {@const info = s ? describeState(s.state) : null}
    {@const parts = s && !s.title ? crumbs([s.origin, ...s.hops]) : [label]}
    {@const active = tab.key === sessions.activeKey && !shell.page}
    <div
      class="tab"
      class:active
      aria-busy={tab.moving}
      class:dragging={tabDrag.tab === tab}
      class:away={tabDrag.tab === tab && tabDrag.target.kind !== "strip"}
      class:prod={s?.environment === "prod"}
      data-tone={info?.tone}
      data-tab={tab.key}
      role="presentation"
      title={info?.label ?? label}
      onpointerdown={(e) => press(e, tab, label)}
      oncontextmenu={(e) => {
        e.preventDefault();
        if (tab.moving) return;
        menu = { tab, x: e.clientX, y: e.clientY };
      }}
      in:grow
      out:grow={{ out: true }}
      animate:flip={{ duration: motion(200) }}
      use:ringing={s?.bellAt ?? 0}
    >
      <button
        type="button"
        role="tab"
        aria-selected={active}
        class="flex min-w-0 items-center gap-1.5 py-1.5 pr-1 pl-3"
        onclick={(e) => {
          if (e.detail === 0 || suppressDragClick !== tab.key) {
            shell.leavePage();
            sessions.activate(tab.key);
          }
        }}
        onmousedown={(e) => e.button === 1 && e.preventDefault()}
        onauxclick={(e) => middleClose(e, tab)}
      >
        {#if s}
          <TerminalWindow size={14} weight="light" class="shrink-0 text-faint" />
        {:else}
          <ListBullets size={14} class="shrink-0 text-faint" />
        {/if}
        <span class="truncate text-xs">
          {#each parts as part, i (i)}
            {#if i > 0}<span class="mx-1 text-faint">›</span>{/if}
            {#if i === parts.length - 1}
              <span class={active ? "text-fg" : "text-muted"}>{part}</span>
            {:else}
              <span class="text-faint">{part}</span>
            {/if}
          {/each}
        </span>
        {#if count > 1}<span class="tabular shrink-0 rounded px-1 text-xs text-faint" title="{count} panes">{count}</span>{/if}
        {#if sessions.panesOf(tab).some((p) => p.recording)}
          <span class="rec" title="Recording (output only)" aria-label="Recording">REC</span>
        {/if}
      </button>
      {#if inTauri && tearOff}
        <button
          type="button"
          class="close"
          aria-label="Move {label} to a new window"
          title="Move to a new window (Ctrl+Shift+M)"
          disabled={tab.moving}
          onclick={() => sessions.tearOff(tab)}
        >
          <ArrowSquareOut size={12} />
        </button>
      {/if}
      <button type="button" class="close" aria-label="Close {label}" disabled={tab.moving} onclick={() => closing.tab(tab)}>
        <X size={12} />
      </button>
    </div>
  {/each}
</div>
  {#if newTab}
    {@render newTab()}
  {:else}
    <div class="mb-1 ml-1 shrink-0">
      <IconButton label="New tab" shortcut="Ctrl+Shift+T" size={26} tip="bottom-start" onclick={() => sessions.newTab()}>
        <Plus size={14} />
      </IconButton>
    </div>
  {/if}
  {#if sessions.active}
    <div class="mb-1 flex" transition:fade={{ duration: motion(120) }}>
      <IconButton label="Split right" shortcut="Ctrl+Shift+D" size={26} tip="bottom-start" onclick={() => sessions.split("row")}>
        <SquareSplitHorizontal size={14} />
      </IconButton>
      <IconButton label="Split down" shortcut="Ctrl+Shift+E" size={26} tip="bottom-start" onclick={() => sessions.split("column")}>
        <SquareSplitVertical size={14} />
      </IconButton>
    </div>
  {/if}
</div>
<TabDragLayer />
{#if menu && sessions.tabs.includes(menu.tab)}
  <TabMenu tab={menu.tab} x={menu.x} y={menu.y} canMove={tearOff} onclose={() => (menu = null)} />
{/if}

<style>
  .tab-scroll {
    overflow-x: auto;
    padding-block: 3px;
    scrollbar-width: none;
  }
  .rec {
    flex-shrink: 0;
    padding: 0 4px;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.04em;
    color: var(--danger);
    border: 1px solid currentColor;
    border-radius: 3px;
  }
  .tab {
    position: relative;
    display: flex;
    align-items: center;
    flex-shrink: 0;
    max-width: 240px;
    min-width: 0;
    /* Tabs are pills (terminal revamp T2). */
    border-radius: var(--radius);
    border: 1px solid transparent;
    touch-action: none;
    transition:
      background var(--dur-fast) var(--ease-out),
      border-color var(--dur-fast) var(--ease-out),
      opacity var(--dur-fast) var(--ease-out),
      scale var(--dur-fast) var(--ease-out);
  }
  .tab:hover {
    background: var(--surface-2);
  }
  /* Picked up: the tab lifts while the others slide around it. */
  .tab.dragging {
    z-index: 2;
    cursor: grabbing;
    scale: 1.04;
    background: var(--surface-3);
    border-color: color-mix(in oklab, var(--accent) 50%, var(--border));
    box-shadow: var(--shadow-pop);
  }
  /* Dragged off the strip: it waits, faded, for the drop. */
  .tab.away {
    opacity: 0.4;
    scale: 0.96;
  }
  .tab.active {
    background: var(--bg);
    border-color: var(--border);
  }
  .tab.prod {
    box-shadow: inset 2px 0 0 var(--danger);
  }
  /* Status as light (§8.4 #1): a glow on the bottom edge, never a badge dot. */
  .tab::after {
    content: "";
    position: absolute;
    left: 10px;
    right: 10px;
    bottom: 1px;
    height: 2px;
    border-radius: 2px;
    background: transparent;
  }
  /* Connected: the line sweeps in from the left once. */
  .tab[data-tone="live"]::after {
    background: var(--success);
    box-shadow: 0 0 8px color-mix(in oklab, var(--success) 60%, transparent);
    transform-origin: left;
    animation: tab-sweep var(--dur-story) var(--ease-out) 1;
  }
  /* Busy: a light runs along the line. */
  .tab[data-tone="busy"]::after {
    background: linear-gradient(90deg, transparent, var(--accent), transparent) 0 0 / 60% 100% no-repeat;
    animation: tab-run 1.1s var(--ease-in-out) infinite;
  }
  @keyframes tab-sweep {
    from {
      transform: scaleX(0);
    }
  }
  @keyframes tab-run {
    from {
      background-position: -150% 0;
    }
    to {
      background-position: 250% 0;
    }
  }
  .tab[data-tone="warn"]::after {
    background: var(--warning);
    animation: pulse 1.6s var(--ease-out) infinite;
  }
  .tab[data-tone="down"]::after {
    background: var(--danger);
  }
  @keyframes pulse {
    50% {
      opacity: 0.35;
    }
  }
  :global(:root[data-motion="reduced"]) .tab::after {
    animation: none !important;
  }
  :global(:root[data-motion="reduced"]) .tab[data-tone="busy"]::after {
    background: var(--accent);
  }
  .close {
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    margin-right: 6px;
    color: var(--text-faint);
    border-radius: 4px;
    opacity: 0;
  }
  .tab:hover .close,
  .tab.active .close,
  .close:focus-visible {
    opacity: 1;
  }
  .close:hover {
    color: var(--text);
    background: var(--surface-3);
  }
</style>
