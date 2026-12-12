<script module lang="ts">
export interface MenuTriggerProps {
  "aria-haspopup": "menu";
  "aria-expanded": boolean;
  onclick: (e: MouseEvent) => void;
}
</script>

<script lang="ts">
/**
 * A button that opens a list of actions. Owns what every menu needs: closing on an outside
 * click or Esc (focus goes back to the button), arrow keys between items, and the panel.
 * Items are `<button role="menuitem" class="menu-item">` (styles in app.css).
 */
import type { Snippet } from "svelte";
import { appear, sink } from "$lib/motion";

interface Props {
  open: boolean;
  onopenchange: (open: boolean) => void;
  /** Accessible name of the menu. */
  label: string;
  /** Which edge of the button the panel lines up with. */
  align?: "start" | "end";
  width?: string;
  /** Place the menu above scrollable or transformed content. */
  floating?: boolean;
  /** Close after an item is chosen (off when an item asks to confirm inside the menu). */
  closeOnSelect?: boolean;
  trigger: Snippet<[MenuTriggerProps]>;
  children: Snippet;
}

let {
  open,
  onopenchange,
  label,
  align = "end",
  width = "240px",
  floating = false,
  closeOnSelect = true,
  trigger,
  children,
}: Props = $props();

let root = $state<HTMLElement>();
let panel = $state<HTMLElement>();

/** Those in sight: some are only there in a narrow window. */
const items = () =>
  [
    ...(panel?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? []),
  ].filter((i) => i.checkVisibility?.() ?? true);

const triggerElement = () => root?.querySelector<HTMLElement>('[aria-haspopup="menu"]');

function close(refocus = false) {
  onopenchange(false);
  if (refocus) triggerElement()?.focus({ preventScroll: true });
}

function placeFloating(anchor: HTMLElement, menu: HTMLElement) {
  const edge = 8;
  const gap = 6;
  const rect = anchor.getBoundingClientRect();
  const below = window.innerHeight - rect.bottom - gap - edge;
  const above = rect.top - gap - edge;
  const height = menu.scrollHeight + (menu.offsetHeight - menu.clientHeight);
  const opensAbove = height > below && above > below;
  menu.style.maxHeight = Math.max(0, opensAbove ? above : below) + "px";
  const left = align === "start" ? rect.left : rect.right - menu.offsetWidth;
  menu.style.left = Math.max(edge, Math.min(left, window.innerWidth - menu.offsetWidth - edge)) + "px";
  menu.style.top = (opensAbove ? rect.top - gap - menu.offsetHeight : rect.bottom + gap) + "px";
}

$effect(() => {
  const menu = panel;
  const anchor = triggerElement();
  if (!floating || !open || !menu || !anchor) return;

  // The top layer escapes clipping and stacking contexts while preserving DOM event bubbling.
  menu.showPopover();
  const place = () => placeFloating(anchor, menu);
  place();
  for (const item of items()) item.tabIndex = -1;
  (menu.querySelector<HTMLElement>("[data-first]") ?? items()[0] ?? menu).focus({
    preventScroll: true,
  });

  const scroll = (e: Event) => {
    if (!(e.target instanceof Node) || !menu.contains(e.target)) close();
  };
  const focus = (e: FocusEvent) => {
    if (e.target instanceof Node && !root?.contains(e.target)) close();
  };
  window.addEventListener("scroll", scroll, true);
  window.addEventListener("resize", place);
  window.addEventListener("focusin", focus);
  return () => {
    window.removeEventListener("scroll", scroll, true);
    window.removeEventListener("resize", place);
    window.removeEventListener("focusin", focus);
    if (menu.matches(":popover-open")) menu.hidePopover();
  };
});

const triggerProps = $derived<MenuTriggerProps>({
  "aria-haspopup": "menu",
  "aria-expanded": open,
  onclick: (e) => {
    e.stopPropagation();
    if (open) close();
    else onopenchange(true);
  },
});

// While open, the whole window is watched: a click elsewhere or Esc closes this menu first.
$effect(() => {
  if (!open) return;
  const down = (e: PointerEvent) => {
    if (!root?.contains(e.target as Node)) close();
  };
  const key = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    e.stopImmediatePropagation();
    close(true);
  };
  window.addEventListener("pointerdown", down, true);
  window.addEventListener("keydown", key, true);
  return () => {
    window.removeEventListener("pointerdown", down, true);
    window.removeEventListener("keydown", key, true);
  };
});

function onkeydown(e: KeyboardEvent) {
  const list = items();
  const i = list.indexOf(document.activeElement as HTMLElement);
  const next =
    e.key === "ArrowDown"
      ? list[(i + 1) % list.length]
      : e.key === "ArrowUp"
        ? list.at(i <= 0 ? -1 : i - 1)
        : e.key === "Home"
          ? list[0]
          : e.key === "End"
            ? list.at(-1)
            : undefined;
  if (!next) return;
  // Handled here: a list around the menu (the hosts) must not move its own focus too.
  e.preventDefault();
  e.stopPropagation();
  next.focus();
}

function onclick(e: MouseEvent) {
  if (closeOnSelect && (e.target as Element).closest('[role="menuitem"]')) {
    close(floating && panel?.contains(document.activeElement));
  }
}
</script>

<div class="relative" bind:this={root}>
  {@render trigger(triggerProps)}
  {#if open}
    <!-- svelte-ignore a11y_click_events_have_key_events (items are buttons; keys are handled on the menu) -->
    <div
      class="menu"
      class:start={align === "start"}
      class:floating
      popover={floating ? "manual" : undefined}
      style:width
      role="menu"
      tabindex="-1"
      aria-label={label}
      bind:this={panel}
      {onkeydown}
      {onclick}
      in:appear={{ y: -4, scale: 0.97, duration: floating ? 0 : 160 }}
      out:sink={{ y: -4, scale: 0.97, duration: floating ? 0 : 100 }}
    >
      {@render children()}
    </div>
  {/if}
</div>

<style>
  .menu {
    position: absolute;
    top: calc(100% + 6px);
    right: 0;
    z-index: 70;
    display: flex;
    flex-direction: column;
    padding: 8px;
    color: var(--text);
    background: var(--surface-3);
    border: 0;
    border-radius: 20px;
    outline: none;
    box-shadow: var(--shadow-pop);
    transform-origin: top right;
  }
  .menu.floating {
    position: fixed;
    inset: auto;
    max-width: calc(100vw - 16px);
    margin: 0;
    overflow-y: auto;
  }
  .menu.floating:not(:popover-open) {
    display: none;
  }
  .menu.floating:popover-open {
    animation: menu-in var(--dur) var(--ease-out);
  }
  .menu.start {
    right: auto;
    left: 0;
    transform-origin: top left;
  }
  @keyframes menu-in {
    from {
      opacity: 0;
      transform: translateY(-5px) scale(0.98);
    }
  }
  :global(:root[data-motion="reduced"]) .menu.floating:popover-open {
    animation-name: hopsh-fade-in;
  }
</style>
