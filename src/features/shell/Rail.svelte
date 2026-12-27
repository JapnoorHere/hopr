<script lang="ts">
/**
 * The side menu: new connection, search, Hopsh's sections, the open terminals, then settings.
 * It folds to pictures (by itself in a narrow window, where it opens over the page), sits on
 * either side, and can hide until the pointer touches its edge of the window. Sections that
 * don't fit a low window wait under "More".
 */
import { type Component, tick } from "svelte";
import { grouprun } from "$features/grouprun/grouprun.svelte";
import { history } from "$features/history/history.svelte";
import { library } from "$features/hosts/library.svelte";
import { palette } from "$features/palette/palette-state.svelte";
import ProfileSwitcher from "$features/profiles/ProfileSwitcher.svelte";
import { profiles } from "$features/profiles/profiles.svelte";
import { updates } from "$features/settings/updates.svelte";
import OpenList from "$features/terminal/OpenList.svelte";
import PlaceItems from "$features/terminal/PlaceItems.svelte";
import { sessions } from "$features/terminal/session.svelte";
import { slidesWidth } from "$features/terminal/steady.svelte";
import { tunnels } from "$features/tunnels/tunnels.svelte";
import { vault } from "$features/vault/vault.svelte";
import type { MessageKey } from "$lib/i18n/en";
import { t } from "$lib/i18n/i18n.svelte";
import {
  ArrowsLeftRight,
  ClockCounterClockwise,
  Code,
  DotsThree,
  FolderSimple,
  GearSix,
  House,
  type IconProps,
  Key,
  LockSimple,
  MagnifyingGlass,
  Plus,
  PushPinSimple,
  SidebarSimple,
} from "$lib/icons";
import HopshMark from "$lib/icons/HopshMark.svelte";
import { shortcutText } from "$lib/platform";
import Kbd from "$lib/ui/Kbd.svelte";
import Menu, { type MenuTriggerProps } from "$lib/ui/Menu.svelte";
import { isTornOffWindow } from "$lib/window";
import { layout } from "./layout.svelte";
import { sectionsThatFit } from "./rail-room";
import { type DrawerId, shell } from "./shell.state.svelte";

/** How long the pointer may be away before a hiding menu slides out. */
const HIDE_DELAY_MS = 350;
/** Too narrow for names beside the pictures. */
const NARROW = "(max-width: 999px)";

const right = $derived(layout.current.railSide === "right");
const auto = $derived(layout.current.railAutoHide);
let narrow = $state(globalThis.matchMedia?.(NARROW).matches ?? false);
/** Unfolded over the page, in a window with no room for it beside one. */
let over = $state(false);
/** A window for one terminal starts folded. */
let tornFolded = $state(isTornOffWindow);
const folded = $derived(narrow ? !over : isTornOffWindow ? tornFolded : layout.current.railCompact);
$effect(() => {
  const q = globalThis.matchMedia?.(NARROW);
  const sync = () => {
    narrow = q.matches;
    over = false;
  };
  q?.addEventListener("change", sync);
  return () => q?.removeEventListener("change", sync);
});
function fold() {
  if (narrow) over = !over;
  else if (isTornOffWindow) tornFolded = !tornFolded;
  else layout.update({ railCompact: !folded });
}

type SectionId = "hosts" | DrawerId;
const SECTIONS: { id: SectionId; label: MessageKey; icon: Component<IconProps>; keys?: string }[] =
  [
    { id: "hosts", label: "rail.hosts", icon: House, keys: "Ctrl+Shift+N" },
    { id: "files", label: "rail.files", icon: FolderSimple, keys: "Ctrl+Shift+O" },
    { id: "tunnels", label: "rail.tunnels", icon: ArrowsLeftRight, keys: "Ctrl+Shift+U" },
    { id: "snippets", label: "rail.snippets", icon: Code, keys: "Ctrl+Shift+S" },
    { id: "history", label: "rail.history", icon: ClockCounterClockwise, keys: "Ctrl+Shift+Y" },
    { id: "keys", label: "rail.keys", icon: Key },
  ];
/** Where you are. A terminal in front is marked in the list instead. */
const current = $derived<SectionId | null>(
  shell.page ?? ((sessions.selectedTab?.isHome ?? !isTornOffWindow) ? "hosts" : null),
);
const live = $derived(Object.values(tunnels.status).filter((s) => s.state === "running").length);

function go(id: SectionId) {
  over = false;
  grouprun.open = false;
  history.replaying = null;
  if (id !== "hosts") return shell.openPage(id);
  shell.leavePage();
  sessions.showHome();
}

let nav = $state<HTMLElement>();

/** How many sections there is room for; the rest go under "More". */
let fits = $state(SECTIONS.length);
const inSight = $derived(SECTIONS.slice(0, fits));
const rest = $derived(SECTIONS.slice(fits));
const restHasCurrent = $derived(rest.some((s) => s.id === current));
let moreOpen = $state(false);
$effect(() => {
  if (rest.length === 0) moreOpen = false;
});
const waiting = $derived(layout.current.tabsOnTop ? 0 : sessions.sessionTabs.length);
function makeRoom() {
  const item = nav?.querySelector<HTMLElement>(".item");
  if (!nav || !item) return;
  const outer = (el: Element) => {
    const style = getComputedStyle(el);
    if (style.position === "absolute") return 0;
    return (
      (el as HTMLElement).offsetHeight +
      Number.parseFloat(style.marginTop) +
      Number.parseFloat(style.marginBottom)
    );
  };
  const style = getComputedStyle(nav);
  let room =
    nav.clientHeight - Number.parseFloat(style.paddingTop) - Number.parseFloat(style.paddingBottom);
  for (const el of nav.children) {
    if (!el.matches("[data-section], [role=tablist], .drag")) room -= outer(el);
  }
  const tab = nav.querySelector<HTMLElement>("[data-tab]");
  fits = sectionsThatFit({
    room,
    each: item.offsetHeight + 3,
    sections: SECTIONS.length,
    terminals: waiting,
    terminal: (tab?.offsetHeight ?? 44) + 3,
  });
}
$effect(() => {
  void [waiting, folded, right, vault.unlocked, profiles.list.length, profiles.picking];
  void tick().then(makeRoom);
});

// One pill that slides from item to item instead of jumping.
let pill = $state<{ y: number; w: number; h: number } | null>(null);
function measure() {
  const on = nav?.querySelector<HTMLElement>(".item.active");
  // Not offsetTop: "More" sits in a box of its own.
  const y = on && nav ? on.getBoundingClientRect().top - nav.getBoundingClientRect().top : 0;
  pill = on ? { y, w: on.offsetWidth, h: on.offsetHeight } : null;
}
$effect(() => {
  void [current, folded, right, fits];
  void tick().then(measure);
});
$effect(() => {
  if (!nav) return;
  const ro = new ResizeObserver(() => {
    makeRoom();
    void tick().then(measure);
  });
  ro.observe(nav);
  // Its items change their height with the density.
  const item = nav.querySelector(".item");
  if (item) ro.observe(item);
  return () => ro.disconnect();
});

/** Hiding: shown while the pointer or focus is on it, or a tab is dragged in. */
let peek = $state(false);
let hideTimer: ReturnType<typeof setTimeout> | undefined;
const shown = $derived(peek || sessions.arrival !== null);
function show() {
  clearTimeout(hideTimer);
  peek = true;
}
function hideSoon() {
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    if (!nav?.contains(document.activeElement)) peek = false;
  }, HIDE_DELAY_MS);
}
$effect(() => {
  void auto;
  peek = false;
  return () => clearTimeout(hideTimer);
});

let opening = $state(false);
const news = $derived(updates.available ? `Hopsh ${updates.available.version} is out` : "");
</script>

{#snippet item(label: string, Icon: Component<IconProps>, onclick: () => void, o: { keys?: string; active?: boolean; count?: number; news?: string; section?: boolean; menu?: MenuTriggerProps } = {})}
  <button
    type="button"
    class="item"
    class:active={o.active}
    aria-label={label}
    aria-current={o.active ? "page" : undefined}
    data-section={o.section || undefined}
    {onclick}
    onpointerup={(e) => e.currentTarget.blur()}
    {...o.menu}
  >
    <Icon size={20} />
    <span class="name">{label}</span>
    {#if o.news}<i class="news" title={o.news}></i>{/if}
    {#if o.count}<span class="count tabular" title="{o.count} running">{o.count}</span>{/if}
    <span class="tip" role="tooltip"><span class="words">{label}</span>{#if o.keys}<Kbd keys={o.keys} />{/if}</span>
  </button>
{/snippet}

{#if auto}
  <!-- The edge the pointer touches to bring the menu in. -->
  <div class="hot" class:right aria-hidden="true" onpointerenter={show}></div>
{/if}
{#if over}<button type="button" class="behind" aria-label="Close the menu" onclick={() => (over = false)}></button>{/if}
{#if narrow}<div class="room" class:right aria-hidden="true"></div>{/if}
<!-- svelte-ignore a11y_no_noninteractive_element_interactions (Esc closes it, the pointer brings it in) -->
<nav
  class="rail"
  class:folded
  class:right
  class:auto
  class:peek={shown}
  class:floats={narrow}
  class:over
  class:ontop={layout.current.tabsOnTop}
  aria-label={t("rail.primary")}
  bind:this={nav}
  use:slidesWidth={"rail"}
  onpointerenter={auto ? show : undefined}
  onpointerleave={auto ? hideSoon : undefined}
  onfocusin={auto ? show : undefined}
  onfocusout={auto ? hideSoon : undefined}
  onkeydown={(e) => {
    if (e.key !== "Escape" || !over) return;
    e.stopPropagation();
    over = false;
  }}
>
  <div class="top" data-tauri-drag-region>
    {#if !folded}<span class="logo" data-tauri-drag-region><HopshMark size={24} />Hopsh</span>{/if}
    {#if auto}
      <button type="button" class="round" aria-label={t("rail.keepShown")} title={t("rail.keepShown")} onclick={() => layout.update({ railAutoHide: false })}><PushPinSimple size={19} /></button>
    {:else}
      <button type="button" class="round fold" aria-label={folded ? t("rail.expand") : t("rail.collapse")} title={folded ? t("rail.expand") : t("rail.collapse")} aria-expanded={!folded} onclick={fold}><SidebarSimple size={20} mirrored={right} /></button>
    {/if}
  </div>
  {#if pill}<span class="pill" style:transform="translateY({pill.y}px)" style:width="{pill.w}px" style:height="{pill.h}px" aria-hidden="true"></span>{/if}
  {#if vault.unlocked}{@render item(t("rail.new"), Plus, () => ((over = false), library.newHost()))}{/if}
  {@render item(t("rail.palette"), MagnifyingGlass, () => ((over = false), palette.show()), { keys: "Ctrl+Shift+P" })}
  <div class="gap"></div>
  {#each inSight as s (s.id)}
    {@render item(t(s.label), s.icon, () => go(s.id), { keys: s.keys, active: current === s.id, count: s.id === "tunnels" ? live : 0, section: true })}
  {/each}
  {#if rest.length > 0}
    <div class="more" data-section>
      <Menu open={moreOpen} onopenchange={(o) => (moreOpen = o)} label={t("rail.more")} align={right ? "end" : "start"} width="260px" floating>
        {#snippet trigger(props)}
          {@render item(t("rail.more"), DotsThree, () => {}, { active: restHasCurrent, count: rest.some((s) => s.id === "tunnels") ? live : 0, menu: props })}
        {/snippet}
        {#each rest as s (s.id)}
          <button type="button" role="menuitem" class="menu-item" class:here={current === s.id} aria-current={current === s.id ? "page" : undefined} onclick={() => go(s.id)}>
            <s.icon size={20} />
            <span class="flex-1">{t(s.label)}</span>
            {#if s.id === "tunnels" && live}<span class="count tabular">{live}</span>{/if}
            {#if s.keys}<span class="text-sm text-muted">{shortcutText(s.keys)}</span>{/if}
          </button>
        {/each}
      </Menu>
    </div>
  {/if}
  {#if layout.current.tabsOnTop}
    <div class="drag flex-1" data-tauri-drag-region></div>
  {:else}
    <div class="heading">
      <h2>{t("rail.open")}</h2>
      <Menu open={opening} onopenchange={(o) => (opening = o)} label={t("rail.openMore")} align="start" width="280px" floating>
        {#snippet trigger(props)}
          <button type="button" class="round small" aria-label={t("rail.openMore")} title={t("rail.openMore")} {...props}><Plus size={18} /></button>
        {/snippet}
        <PlaceItems onpick={(p) => (shell.leavePage(), sessions.open(p.target, null, false))} />
      </Menu>
    </div>
    <OpenList area={nav} {folded} {right} />
  {/if}
  <div class="bottom">
    {@render item(t("rail.settings"), GearSix, () => ((over = false), shell.toggle("settings")), { keys: "Ctrl+,", active: shell.page === "settings", news })}
    {#if vault.unlocked}{@render item(t("rail.lock"), LockSimple, () => void vault.lock(), { keys: "Ctrl+Shift+L" })}{/if}
    {#if profiles.list.length > 1 && !profiles.picking}<ProfileSwitcher {folded} />{/if}
  </div>
</nav>

<style>
  .rail {
    position: relative;
    z-index: 40;
    display: flex;
    flex-shrink: 0;
    flex-direction: column;
    width: 264px;
    padding: 0 12px 12px;
    color: var(--text);
    background: var(--surface-1);
    transition:
      transform var(--dur-slow) var(--ease-out),
      width var(--dur-slow) var(--ease-out);
  }
  .rail.folded {
    width: 72px;
  }
  .rail.right {
    order: 99;
  }
  .top {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    height: calc(var(--head) + 8px);
    padding: 8px 2px 0 12px;
  }
  /* The window's own buttons are up there. */
  .fold[aria-expanded="true"]:not(:hover) {
    background: none;
  }
  .right .top {
    height: calc(var(--head) + 52px);
    padding-top: 52px;
  }
  /* The name in line with the tabs. */
  .ontop:not(.right) .top {
    height: 52px;
    padding-top: 0;
  }
  /* A Mac's own buttons are at the top left: beside the name, or over it when folded. */
  :global([data-system="mac"]) .rail:not(.right) .top {
    height: calc(var(--head) + 8px);
    padding: 8px 2px 0 74px;
  }
  :global([data-system="mac"]) .rail.right .top {
    height: calc(var(--head) + 8px);
    padding-top: 8px;
  }
  :global([data-system="mac"]) .rail.folded:not(.right) .top {
    height: calc(var(--head) + 44px);
    padding: 52px 0 0;
  }
  .folded .top {
    justify-content: center;
    padding-inline: 0;
  }
  .logo {
    display: flex;
    flex: 1;
    align-items: center;
    gap: 9px;
    font-size: 22px;
    letter-spacing: -0.03em;
  }
  .logo :global(*) {
    pointer-events: none;
  }
  .item {
    position: relative;
    z-index: 1;
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: 14px;
    height: calc(41px * var(--density));
    min-height: 34px;
    padding: 0 14px;
    text-align: left;
    white-space: nowrap;
    border-radius: var(--round);
    transition:
      background var(--dur-fast) var(--ease-out),
      color var(--dur-fast) var(--ease-out);
  }
  /* Neighbours never touch: the one under the pointer beside the one you are on. */
  .item + .item,
  .pill + .item,
  .item + .more {
    margin-top: 3px;
  }
  .rail:not(.folded) .more .item {
    width: 100%;
  }
  .here {
    color: var(--tonal-fg);
    background: var(--tonal);
  }
  .item :global(svg) {
    flex-shrink: 0;
    transition: transform var(--dur) var(--ease-spring);
  }
  .item:hover {
    background: color-mix(in oklab, var(--tonal) 50%, transparent);
  }
  .item:active :global(svg) {
    transform: scale(0.9);
  }
  .item.active {
    font-weight: 400;
    color: var(--tonal-fg);
    background: none;
  }
  .item:focus-visible {
    outline-offset: -2px;
  }
  .folded .item {
    width: 48px;
  }
  .pill {
    position: absolute;
    top: 0;
    left: 12px;
    background: var(--tonal);
    border-radius: var(--round);
    transition:
      transform var(--dur-slow) var(--ease-spring),
      height var(--dur) var(--ease-out);
    pointer-events: none;
  }
  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .folded .name {
    display: none;
  }
  .gap {
    height: 8px;
    flex-shrink: 0;
  }
  .heading {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: space-between;
    height: 48px;
    padding: 10px 4px 0 14px;
  }
  .heading h2 {
    font-size: 14px;
    letter-spacing: 0;
    color: var(--text-muted);
  }
  .folded .heading {
    justify-content: center;
    padding-inline: 0;
  }
  .folded .heading h2 {
    display: none;
  }
  .small {
    width: 32px;
    height: 32px;
  }
  .bottom {
    display: flex;
    flex-shrink: 0;
    flex-direction: column;
    padding-top: 8px;
  }
  .news {
    width: 8px;
    height: 8px;
    background: var(--live);
    border-radius: 50%;
  }
  .count {
    min-width: 22px;
    padding: 0 7px;
    font-size: 14px;
    line-height: 22px;
    text-align: center;
    color: var(--tonal-fg);
    background: var(--tonal);
    border-radius: var(--round);
  }
  .active .count {
    background: var(--bg);
  }
  .folded :is(.news, .count) {
    position: absolute;
    top: -1px;
    right: -1px;
  }
  .folded .news {
    top: 9px;
    right: 9px;
  }
  /* The name (when only the picture shows) and its shortcut, after a moment. */
  .tip {
    position: absolute;
    top: 50%;
    left: calc(100% + 10px);
    z-index: 50;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 5px 11px;
    font-size: 14px;
    font-weight: 400;
    color: var(--inverse-fg);
    pointer-events: none;
    background: var(--inverse);
    border-radius: 10px;
    opacity: 0;
    transform: translateY(-50%);
    transition: opacity var(--dur-fast) var(--ease-out);
  }
  .tip :global(kbd) {
    color: inherit;
    background: none;
    opacity: 0.75;
  }
  .right .tip {
    right: calc(100% + 10px);
    left: auto;
  }
  .rail:not(.folded) .words,
  .rail:not(.folded) .tip:not(:has(:global(kbd))) {
    display: none;
  }
  .item:is(:hover, :focus-visible):not([aria-expanded="true"]) .tip {
    opacity: 1;
    transition-delay: 500ms;
  }
  /* Hiding: it floats over the page, tucked out of sight until it peeks in. */
  .auto,
  .floats {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
  }
  .auto.right,
  .floats.right {
    right: 0;
    left: auto;
  }
  .auto {
    transform: translateX(-100%);
  }
  .auto.right {
    transform: translateX(100%);
  }
  .auto.peek {
    transform: none;
  }
  .auto.peek,
  .over {
    box-shadow: var(--shadow-drawer);
  }
  .room {
    flex-shrink: 0;
    width: 72px;
  }
  .room.right {
    order: 99;
  }
  .room:has(+ .auto) {
    display: none;
  }
  .behind {
    position: absolute;
    inset: 0;
    z-index: 39;
    background: var(--scrim);
    opacity: 0.6;
  }
  .hot {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    z-index: 38;
    width: 6px;
  }
  .hot.right {
    right: 0;
    left: auto;
  }
  /* A low window: closer together, so the list of terminals keeps its room. */
  @media (max-height: 640px) {
    .item {
      height: 34px;
    }
    .heading {
      height: 38px;
      padding-top: 2px;
    }
    .gap {
      height: 4px;
    }
  }
  /* The smallest windows: Settings and Lock share a line where there is room for names. */
  @media (max-height: 540px) {
    .rail {
      padding-bottom: 8px;
    }
    .right .top {
      height: calc(var(--head) + 44px);
      padding-top: 44px;
    }
    .heading {
      height: 34px;
      padding-top: 0;
    }
    .bottom {
      padding-top: 4px;
    }
    .bottom :global(.chip) {
      height: 36px;
    }
    .rail:not(.folded) .bottom {
      flex-flow: row wrap;
    }
  }
  :global(:root:not([data-motion="full"])) .rail {
    transition: none;
  }
</style>
