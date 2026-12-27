<script lang="ts">
/** Minimize, maximize/restore and close, for Hopsh's frameless windows. */
import { getCurrentWindow } from "@tauri-apps/api/window";
import { fullscreen } from "$lib/fullscreen.svelte";
import { CopySimple, Minus, Square, X } from "$lib/icons";
import { commands, events, inTauri } from "$lib/ipc";
import { follow } from "$lib/ipc/listen";
import { isMac } from "$lib/platform";

const win = inTauri ? getCurrentWindow() : null;
let maximized = $state(false);
let maximizer = $state<HTMLButtonElement>();
/** Windows keeps the mouse over Maximize for its snap layouts, so it says when it's there. */
let over = $state(false);

$effect(() => {
  const el = maximizer;
  if (!el || !win) return;
  const place = () => {
    const { x, y, width, height } = el.getBoundingClientRect();
    void commands.windowSnapButton({ x, y, width, height }).catch(() => undefined);
  };
  const ro = new ResizeObserver(place);
  ro.observe(el);
  // The button moves when the group gets wider or narrower.
  if (el.parentElement) ro.observe(el.parentElement);
  window.addEventListener("resize", place);
  const unfollow = follow(events.snapHoverEvent(win), (e) => (over = e.over));
  return () => {
    ro.disconnect();
    window.removeEventListener("resize", place);
    unfollow();
    void commands.windowSnapButton(null).catch(() => undefined);
  };
});

$effect(() => {
  if (!win) return;
  let unlisten: (() => void) | undefined;
  let disposed = false;
  const sync = async () => {
    maximized = await win.isMaximized();
  };
  void sync();
  void win.onResized(sync).then((u) => {
    if (disposed) u();
    else unlisten = u;
  });
  return () => {
    disposed = true;
    unlisten?.();
  };
});
</script>

<!-- A Mac draws its own, at the top left. -->
{#if win && !fullscreen.on && !isMac}
  <div class="controls" class:maximized>
    <button type="button" class="wc" aria-label="Minimize" onclick={() => win.minimize()}>
      <Minus size={20} />
    </button>
    <button
      type="button"
      class="wc"
      class:over
      bind:this={maximizer}
      aria-label={maximized ? "Restore" : "Maximize"}
      onclick={() => win.toggleMaximize()}
    >
      {#if maximized}<CopySimple size={18} />{:else}<Square size={18} />{/if}
    </button>
    <button type="button" class="wc close" aria-label="Close" onclick={() => win.close()}>
      <X size={20} />
    </button>
  </div>
{/if}

<style>
  .controls {
    display: flex;
    flex-shrink: 0;
    gap: 2px;
    align-items: center;
  }
  .wc {
    position: relative;
    display: grid;
    place-items: center;
    width: 38px;
    height: 38px;
    color: var(--text-muted);
    border-radius: 50%;
    transition:
      background var(--dur-fast) var(--ease-out),
      color var(--dur-fast) var(--ease-out);
  }
  .wc:hover,
  .wc.over {
    color: var(--text);
    background: var(--surface-4);
  }
  .wc.close:hover {
    color: var(--bg);
    background: var(--danger);
  }
  /* Maximized, the very corner of the screen closes it, however far the button sits from it. */
  .maximized .close::after {
    position: absolute;
    inset: -24px -24px 0 0;
    content: "";
  }
</style>
