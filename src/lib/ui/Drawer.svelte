<script lang="ts">
import type { Snippet } from "svelte";
import { X } from "$lib/icons";
import { appear, sink, springIn } from "$lib/motion";
import { readText, removeKey, writeText } from "$lib/storage";
import IconButton from "./IconButton.svelte";

interface Props {
  title: string;
  onclose: () => void;
  /** Starting width; people can drag the left edge, and their width is remembered. */
  width?: string;
  /** What the remembered width belongs to, when the title changes with the content. */
  widthKey?: string;
  /** Extra buttons before Close. */
  tools?: Snippet;
  /** Stays at the bottom while the content scrolls (Save, Cancel). */
  footer?: Snippet;
  children: Snippet;
}

let { title, onclose, width = "440px", widthKey, tools, footer, children }: Props = $props();

// Resizable: drag the left edge. The width is kept per drawer (by title) on this device.
// svelte-ignore state_referenced_locally
const KEY = `hopr.drawer.width.${widthKey ?? title}`;
const MIN = 340;
const saved = Number(readText(KEY));
let stored = $state<number | null>(saved >= MIN ? saved : null);
const maxWidth = () => Math.max(MIN, Math.min(820, window.innerWidth * 0.7));
let resizing = $state(false);

function startResize(e: PointerEvent) {
  e.preventDefault();
  const handle = e.currentTarget as HTMLElement;
  const aside = handle.parentElement;
  if (!aside) return;
  handle.setPointerCapture(e.pointerId);
  resizing = true;
  const right = aside.getBoundingClientRect().right;
  const move = (m: PointerEvent) => {
    stored = Math.round(Math.min(maxWidth(), Math.max(MIN, right - m.clientX)));
  };
  const up = () => {
    resizing = false;
    handle.removeEventListener("pointermove", move);
    handle.removeEventListener("pointerup", up);
    if (stored) writeText(KEY, String(stored));
  };
  handle.addEventListener("pointermove", move);
  handle.addEventListener("pointerup", up);
}

/** Another drawer is in the DOM besides this one: the drawers are being swapped. */
const swapping = (node: Element) =>
  [...document.querySelectorAll("aside.drawer")].some((a) => a !== node);

/**
 * Switching from one drawer to another swaps in place: the panel stays, the old one goes at
 * once and only the new content fades in. Opening or closing on its own still slides.
 * (Returning a function defers the choice until both drawers are in the DOM.)
 */
function enter(node: Element, o: Parameters<typeof springIn>[1]) {
  return () => (swapping(node) ? { duration: 0 } : springIn(node, o));
}

function leave(node: Element, o: Parameters<typeof sink>[1]) {
  const el = node as HTMLElement;
  // Out of the layout where it stands, so nothing beside it moves while it fades.
  const r = el.getBoundingClientRect();
  Object.assign(el.style, {
    position: "fixed",
    top: `${r.top}px`,
    left: `${r.left}px`,
    width: `${r.width}px`,
    height: `${r.height}px`,
    zIndex: "30",
    pointerEvents: "none",
  });
  return () => {
    if (!swapping(node)) return sink(node, o);
    el.style.visibility = "hidden";
    return { duration: 0 };
  };
}

function resetWidth() {
  stored = null;
  removeKey(KEY);
}
</script>

<aside
  class="drawer"
  class:resizing
  aria-label={title}
  style:width={stored ? `${stored}px` : width}
  in:enter|global={{ x: 28 }}
  out:leave|global={{ x: 20, duration: 140 }}
>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="grip" title="Drag to resize · double-click to reset" onpointerdown={startResize} ondblclick={resetWidth}></div>
  <header data-tauri-drag-region>
    <h2 class="min-w-0 flex-1 truncate" data-tauri-drag-region>{title}</h2>
    {@render tools?.()}
    <IconButton label="Close" shortcut="Esc" size={36} tip="bottom-end" onclick={onclose}>
      <X size={18} />
    </IconButton>
  </header>
  <div class="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-6 pb-6" in:appear={{ delay: 70, y: 6, duration: 220 }}>
    {@render children()}
  </div>
  {#if footer}<div class="foot">{@render footer()}</div>{/if}
</aside>

<style>
  /* Beside the page, on the same sheet: full height, a thin line between them. */
  .drawer {
    position: relative;
    display: flex;
    flex-shrink: 0;
    flex-direction: column;
    max-width: 70vw;
    background: var(--bg);
    border-left: 1px solid var(--border);
  }
  header {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: 2px;
    height: var(--head);
    padding: 0 calc(var(--wc, 0px) + 10px) 0 24px;
  }
  h2 {
    font-size: 18px;
  }
  .foot {
    padding: 14px 24px;
    border-top: 1px solid var(--border);
  }
  /* A narrow window: over the content instead of squeezing it. */
  @media (max-width: 1000px) {
    .drawer {
      position: absolute;
      inset: 0 0 0 auto;
      z-index: 30;
      max-width: calc(100vw - 84px);
      background: var(--surface-3);
      border-left: 0;
      box-shadow: var(--shadow-drawer);
    }
  }
  /* The left edge: drag to resize. */
  .grip {
    position: absolute;
    top: 0;
    bottom: 0;
    left: -4px;
    z-index: 2;
    width: 9px;
    cursor: col-resize;
  }
  .grip::after {
    position: absolute;
    top: 50%;
    left: 3px;
    width: 4px;
    height: 44px;
    content: "";
    background: var(--border-control);
    border-radius: 999px;
    opacity: 0;
    transform: translateY(-50%) scaleY(0.6);
    transition:
      opacity var(--dur) var(--ease-out),
      transform var(--dur) var(--ease-out);
  }
  .grip:hover::after,
  .resizing .grip::after {
    opacity: 1;
    transform: translateY(-50%);
  }
  .resizing {
    user-select: none;
  }
</style>
