<script lang="ts">
/** Minimize, maximize/restore and close, for Hopr's frameless windows. */
import { getCurrentWindow } from "@tauri-apps/api/window";
import { CopySimple, Minus, Square, X } from "phosphor-svelte";
import { fullscreen } from "$lib/fullscreen.svelte";
import { commands, events, inTauri } from "$lib/ipc";
import { follow } from "$lib/ipc/listen";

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

{#if win && !fullscreen.on}
  <div class="flex shrink-0">
    <button type="button" class="wc" aria-label="Minimize" onclick={() => win.minimize()}>
      <Minus size={14} />
    </button>
    <button
      type="button"
      class="wc"
      class:over
      bind:this={maximizer}
      aria-label={maximized ? "Restore" : "Maximize"}
      onclick={() => win.toggleMaximize()}
    >
      {#if maximized}<CopySimple size={13} />{:else}<Square size={12} />{/if}
    </button>
    <button type="button" class="wc close" aria-label="Close" onclick={() => win.close()}>
      <X size={14} />
    </button>
  </div>
{/if}

<style>
  .wc {
    display: grid;
    place-items: center;
    width: 46px;
    color: var(--text-muted);
    transition:
      background var(--dur-fast) var(--ease-out),
      color var(--dur-fast) var(--ease-out);
  }
  .wc:hover,
  .wc.over {
    background: var(--surface-3);
    color: var(--text);
  }
  .wc.close:hover {
    background: var(--danger);
    color: var(--accent-fg);
  }
</style>
