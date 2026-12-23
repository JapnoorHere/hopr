<script lang="ts">
/**
 * The sidebar. It sits on the left or the right, and can auto-hide: then it slides in when
 * the pointer touches that edge of the window (or keyboard focus moves into it) and slides
 * away again shortly after the pointer leaves.
 */
import {
  ArrowsLeftRight,
  ClockCounterClockwise,
  Code,
  FolderSimple,
  GearSix,
  HardDrives,
  Key,
  LockSimple,
  MagnifyingGlass,
  PushPinSimple,
  SidebarSimple,
} from "phosphor-svelte";
import { type Component, tick } from "svelte";
import { palette } from "$features/palette/palette-state.svelte";
import { updates } from "$features/settings/updates.svelte";
import { sessions } from "$features/terminal/session.svelte";
import { tunnels } from "$features/tunnels/tunnels.svelte";
import { vault } from "$features/vault/vault.svelte";
import type { MessageKey } from "$lib/i18n/en";
import { t } from "$lib/i18n/i18n.svelte";
import Kbd from "$lib/ui/Kbd.svelte";
import { isTornOffWindow } from "$lib/window";
import { layout } from "./layout.svelte";
import { type DrawerId, shell } from "./shell.state.svelte";

/** How long the pointer may be away before an auto-hiding sidebar slides out. */
const HIDE_DELAY_MS = 350;

const side = $derived(layout.current.railSide);
const auto = $derived(layout.current.railAutoHide);
/** Too narrow for names beside the icons. */
const NARROW = "(max-width: 1099px)";
let narrow = $state(globalThis.matchMedia?.(NARROW).matches ?? false);
$effect(() => {
  const q = globalThis.matchMedia?.(NARROW);
  const sync = () => {
    narrow = q.matches;
  };
  q?.addEventListener("change", sync);
  return () => q?.removeEventListener("change", sync);
});
const compact = $derived(narrow || layout.current.railCompact);

type SectionId = "hosts" | DrawerId;
const SECTIONS: { id: SectionId; label: MessageKey; icon: Component; keys?: string }[] = [
  { id: "hosts", label: "rail.hosts", icon: HardDrives, keys: "Ctrl+Shift+N" },
  { id: "files", label: "rail.files", icon: FolderSimple, keys: "Ctrl+Shift+O" },
  { id: "tunnels", label: "rail.tunnels", icon: ArrowsLeftRight, keys: "Ctrl+Shift+U" },
  { id: "snippets", label: "rail.snippets", icon: Code, keys: "Ctrl+Shift+S" },
  { id: "history", label: "rail.history", icon: ClockCounterClockwise, keys: "Ctrl+Shift+Y" },
  { id: "keys", label: "rail.keys", icon: Key },
];
/** Where you are. A terminal in front is not a section, so then nothing is marked. */
const current = $derived<SectionId | null>(
  shell.page ?? ((sessions.selectedTab?.isHome ?? !isTornOffWindow) ? "hosts" : null),
);
const live = $derived(Object.values(tunnels.status).filter((s) => s.state === "running").length);

function open(id: SectionId) {
  if (id !== "hosts") return shell.openPage(id);
  shell.leavePage();
  sessions.showHome();
}

// One highlight that slides between items instead of jumping (motion plan, M3).
let nav = $state<HTMLElement>();
let pill = $state<{ x: number; y: number; w: number; h: number } | null>(null);
/** Auto-hide: shown while the pointer or focus is on it. */
let peek = $state(false);
let hideTimer: ReturnType<typeof setTimeout> | undefined;

/** Measure the active button: the pill matches its box exactly, whatever the density. */
function measure() {
  // An open drawer wins over the Hosts view behind it.
  const on = [...(nav?.querySelectorAll<HTMLElement>(".item.active") ?? [])].at(-1);
  pill = on ? { x: on.offsetLeft, y: on.offsetTop, w: on.offsetWidth, h: on.offsetHeight } : null;
}

$effect(() => {
  void shell.drawer;
  void current;
  void compact;
  void tick().then(measure);
});

// Anything that re-lays out the rail (density, window size, fonts loading) moves the
// buttons, so the pill follows instead of drifting out of line.
$effect(() => {
  if (!nav) return;
  const ro = new ResizeObserver(() => measure());
  ro.observe(nav);
  return () => ro.disconnect();
});

function show() {
  clearTimeout(hideTimer);
  peek = true;
}

function hideSoon() {
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    // Keyboard focus inside keeps it out.
    if (!nav?.contains(document.activeElement)) peek = false;
  }, HIDE_DELAY_MS);
}

// Turning auto-hide off (or on) starts from a settled state.
$effect(() => {
  void auto;
  peek = false;
  return () => clearTimeout(hideTimer);
});
</script>

{#snippet item(
  label: string,
  Icon: Component,
  keys: string | undefined,
  active: boolean,
  onclick: () => void,
  count = 0,
  news = "",
)}
  <button
    type="button"
    class="item"
    class:active
    aria-label={label}
    aria-current={active ? "page" : undefined}
    {onclick}
    onpointerup={(e) => e.currentTarget.blur()}
  >
    <Icon size={18} weight={active ? "fill" : "regular"} class="shrink-0" />
    <span class="name">{label}</span>
    {#if news}<i class="news" title={news}></i>{/if}
    {#if count}<span class="count tabular" title="{count} running">{count}</span>{/if}
    <span class="tip" role="tooltip">
      {#if compact}{label}{/if}
      {#if keys}<Kbd {keys} />{/if}
    </span>
  </button>
{/snippet}

{#if auto}
  <!-- The edge the pointer touches to bring the sidebar in. -->
  <div
    class="hot"
    class:right={side === "right"}
    aria-hidden="true"
    onpointerenter={show}
  ></div>
{/if}
<nav
  class="rail frame relative flex shrink-0 flex-col gap-0.5 bg-surface-1 p-2"
  class:compact
  class:right={side === "right"}
  class:auto
  class:peek
  aria-label={t("rail.primary")}
  bind:this={nav}
  onpointerenter={auto ? show : undefined}
  onpointerleave={auto ? hideSoon : undefined}
  onfocusin={auto ? show : undefined}
  onfocusout={auto ? hideSoon : undefined}
>
  {#if pill}
    <span
      class="pill"
      style:transform="translate({pill.x}px, {pill.y}px)"
      style:width="{pill.w}px"
      style:height="{pill.h}px"
      aria-hidden="true"
    ></span>
  {/if}
  {#each SECTIONS as s (s.id)}
    {@render item(t(s.label), s.icon, s.keys, current === s.id, () => open(s.id), s.id === "tunnels" ? live : 0)}
  {/each}
  <div class="flex-1"></div>
  {@render item(t("rail.palette"), MagnifyingGlass, "Ctrl+Shift+P", palette.open, () => palette.show())}
  {#if vault.unlocked}{@render item(t("rail.lock"), LockSimple, "Ctrl+Shift+L", false, () => void vault.lock())}{/if}
  {@render item(t("rail.settings"), GearSix, "Ctrl+,", shell.drawer === "settings", () => shell.toggle("settings"), 0, updates.available ? `Hopr ${updates.available.version} is out` : "")}
  {#if auto}
    {@render item(t("rail.keepShown"), PushPinSimple, undefined, false, () => layout.update({ railAutoHide: false }))}
  {:else if !narrow}
    {@render item(compact ? t("rail.expand") : t("rail.collapse"), SidebarSimple, undefined, false, () => layout.update({ railCompact: !compact }))}
  {/if}
</nav>

<style>
  .rail {
    width: 208px;
    border-right: 1px solid var(--border);
    transition:
      transform var(--dur) var(--ease-out),
      box-shadow var(--dur) var(--ease-out);
  }
  /* On the right: after the content and the side panels. */
  .rail.right {
    order: 99;
    border-right: 0;
    border-left: 1px solid var(--border);
  }
  /* Auto-hide: it floats over the content, tucked out of sight until it peeks in. */
  .rail.auto {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    z-index: 40;
    transform: translateX(-100%);
  }
  .rail.auto.right {
    left: auto;
    right: 0;
    transform: translateX(100%);
  }
  .rail.auto.peek {
    transform: none;
    box-shadow: var(--shadow-pop);
  }
  .hot {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    z-index: 39;
    width: 6px;
  }
  .hot.right {
    left: auto;
    right: 0;
  }
  .pill {
    position: absolute;
    top: 0;
    left: 0;
    border-radius: var(--radius-sm);
    background: color-mix(in oklab, var(--accent) 13%, transparent);
    box-shadow: inset 2px 0 0 var(--accent);
    transition:
      transform var(--dur-spring) var(--ease-spring),
      height var(--dur) var(--ease-out);
    pointer-events: none;
  }
  /* The accent edge faces the content. */
  .rail.right .pill {
    box-shadow: inset -2px 0 0 var(--accent);
  }
  .rail.compact {
    width: 56px;
  }
  .item {
    position: relative;
    z-index: 1;
    display: flex;
    align-items: center;
    gap: 12px;
    height: 36px;
    padding: 0 11px;
    font-size: 13px;
    font-weight: 500;
    text-align: left;
    color: var(--text-muted);
    border-radius: var(--radius-sm);
    transition:
      background var(--dur-fast) var(--ease-out),
      color var(--dur-fast) var(--ease-out);
  }
  .item:hover {
    color: var(--text);
    background: color-mix(in oklab, var(--text) 7%, transparent);
  }
  .item.active {
    color: var(--text);
    background: none;
  }
  .item.active :global(svg) {
    color: var(--accent);
  }
  .item:focus-visible {
    outline-offset: -2px;
  }
  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .compact .name {
    display: none;
  }
  .news {
    width: 7px;
    height: 7px;
    background: var(--accent);
    border-radius: 50%;
  }
  .compact .news {
    position: absolute;
    top: 7px;
    right: 8px;
  }
  .count {
    min-width: 18px;
    padding: 0 5px;
    font-size: 11px;
    line-height: 18px;
    text-align: center;
    color: var(--text);
    background: color-mix(in oklab, var(--success) 26%, transparent);
    border-radius: 999px;
  }
  .compact .count {
    position: absolute;
    top: 1px;
    right: 1px;
    min-width: 15px;
    padding: 0 4px;
    line-height: 15px;
  }
  /* Names (when only icons show) and shortcuts, after a moment. */
  .tip {
    position: absolute;
    top: 50%;
    left: calc(100% + 12px);
    z-index: 50;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 4px 8px;
    font-size: 12px;
    white-space: nowrap;
    pointer-events: none;
    color: var(--text);
    background: var(--surface-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    opacity: 0;
    transform: translateY(-50%);
    transition: opacity var(--dur-fast) var(--ease-out);
  }
  .rail.right .tip {
    right: calc(100% + 12px);
    left: auto;
  }
  .rail:not(.compact) .tip:not(:has(kbd)) {
    display: none;
  }
  .item:hover .tip,
  .item:focus-visible .tip {
    opacity: 1;
    transition-delay: 500ms;
  }
  :global(:root[data-motion="reduced"]) .rail {
    transition: none;
  }
</style>
