<script lang="ts">
/**
 * The menu a right-click opens, at the pointer and kept on screen. Closes on an outside click,
 * Esc or the window losing focus; arrow keys move between items. Items are
 * `<button role="menuitem" class="menu-item">` (or ContextItem), and choosing one closes it.
 */
import { type Snippet, tick } from "svelte";
import { appear, sink } from "$lib/motion";

interface Props {
  x: number;
  y: number;
  /** Accessible name of the menu. */
  label: string;
  width?: number;
  onclose: () => void;
  children: Snippet;
}

let { x, y, label, width = 280, onclose, children }: Props = $props();

let panel = $state<HTMLElement>();
let left = $state(0);
let top = $state(0);
/** What had focus before, which gets it back. */
const before = document.activeElement as HTMLElement | null;

// Kept inside the window, flipped left/up near the right/bottom edge.
$effect(() => {
  void x;
  void y;
  void tick().then(() => {
    if (!panel) return;
    const { offsetWidth: w, offsetHeight: h } = panel;
    left = Math.max(4, Math.min(x, innerWidth - w - 4));
    top = y + h > innerHeight - 4 ? Math.max(4, y - h) : y;
    panel.focus({ preventScroll: true });
  });
});

function close(refocus: boolean) {
  onclose();
  if (refocus) before?.focus?.({ preventScroll: true });
}

$effect(() => {
  const down = (e: PointerEvent) => {
    if (!panel?.contains(e.target as Node)) close(false);
  };
  const key = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopImmediatePropagation();
    close(true);
  };
  const blur = (e: FocusEvent) => {
    if (e.target === window) close(false);
  };
  window.addEventListener("pointerdown", down, true);
  window.addEventListener("keydown", key, true);
  window.addEventListener("blur", blur);
  return () => {
    window.removeEventListener("pointerdown", down, true);
    window.removeEventListener("keydown", key, true);
    window.removeEventListener("blur", blur);
  };
});

function onkeydown(e: KeyboardEvent) {
  const list = [
    ...(panel?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not(:disabled)') ?? []),
  ];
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
            : e.key.length === 1 && e.key !== " "
              ? [...list.slice(i + 1), ...list].find((el) =>
                  el.textContent?.trim().toLowerCase().startsWith(e.key.toLowerCase()),
                )
              : undefined;
  if (e.key === "Tab") e.preventDefault();
  if (!next) return;
  e.preventDefault();
  e.stopPropagation();
  next.focus();
}

function onclick(e: MouseEvent) {
  if ((e.target as Element).closest('[role="menuitem"]')) close(true);
}
</script>

<!-- svelte-ignore a11y_click_events_have_key_events (items are buttons; keys are handled on the menu) -->
<div
  class="context-menu"
  role="menu"
  tabindex="-1"
  aria-label={label}
  style:left="{left}px"
  style:top="{top}px"
  style:width="{width}px"
  bind:this={panel}
  {onkeydown}
  {onclick}
  oncontextmenu={(e) => e.preventDefault()}
  in:appear={{ y: -4, scale: 0.98, duration: 120 }}
  out:sink={{ y: -2, scale: 0.99, duration: 80 }}
>
  {@render children()}
</div>

<style>
  .context-menu {
    position: fixed;
    z-index: 80;
    display: flex;
    flex-direction: column;
    max-height: calc(100vh - 8px);
    padding: 8px;
    overflow-y: auto;
    outline: none;
    background: var(--surface-3);
    border-radius: 20px;
    box-shadow: var(--shadow-pop);
    transform-origin: top left;
  }
  .context-menu :global(.menu-item) {
    flex-shrink: 0;
    min-height: 36px;
  }
</style>
