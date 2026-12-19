<script lang="ts">
import { getCurrentWindow } from "@tauri-apps/api/window";
import { ArrowsIn } from "phosphor-svelte";
import type { Snippet } from "svelte";
import { sessions } from "$features/terminal/session.svelte";
import { stripIndex, tabDrag } from "$features/terminal/tabdrag.svelte";
import { fullscreen } from "$lib/fullscreen.svelte";
import { events, inTauri } from "$lib/ipc";

let {
  tucked = false,
  protectedView = false,
  broadcasting = false,
  children,
}: {
  tucked?: boolean;
  protectedView?: boolean;
  broadcasting?: boolean;
  children: Snippet;
} = $props();

let frame = $state<HTMLDivElement>();
/** Which place among this window's tabs a point is at. */
function placeAt(x: number): number {
  const tabs = [...(frame?.querySelectorAll("[data-tab]") ?? [])];
  return stripIndex(
    x,
    tabs.map((el) => {
      const r = el.getBoundingClientRect();
      return r.left + r.width / 2;
    }),
  );
}
let incoming = $state<{ source: string; title: string } | null>(null);
$effect(() => {
  if (!inTauri) return;
  let stopped = false;
  let unlisten: (() => void) | undefined;
  void events
    .tabAttachPreviewEvent(getCurrentWindow())
    .listen(({ payload }) => {
      const { source, title, x } = payload;
      if (title !== null) {
        incoming = { source, title };
        sessions.hold({ at: placeAt(x ?? 0), title });
      } else if (incoming?.source === source) {
        incoming = null;
        sessions.hold(null);
      }
    })
    .then((stop) => {
      if (stopped) stop();
      else unlisten = stop;
    });
  return () => {
    stopped = true;
    unlisten?.();
  };
});

const focusMode = $derived(fullscreen.on && tucked && !protectedView);
const recording = $derived(focusMode && sessions.list.some((session) => session.recording));
</script>

<div bind:this={frame} class="header-frame" class:focus-mode={focusMode} class:dragging={tabDrag.tab !== null} class:receiving={incoming !== null && sessions.tabs.length > 0} class:fullscreen={fullscreen.on}>
  {#if fullscreen.on}
    <div class="fullscreen-actions">
      {#if focusMode && sessions.active?.environment === "prod"}
        <span class="production">Production</span>
      {/if}
      {#if focusMode && broadcasting}<span class="broadcasting">Broadcasting</span>{/if}
      {#if recording}<span class="recording">Recording</span>{/if}
      <button
        type="button"
        class="exit-fullscreen"
        aria-label="Exit fullscreen"
        title="Exit fullscreen"
        onclick={() => fullscreen.toggle()}
      ><ArrowsIn size={15} /></button>
    </div>
  {/if}
  {#if !fullscreen.on || !protectedView}
    <div class="header-content">
      {@render children()}
      {#if incoming && sessions.tabs.length > 0 && !protectedView}
        <!-- The tab strip opens a gap with the tab's name; this says it aloud. -->
        <div class="attach-preview" role="status" data-tab-attach-preview>
          <span class="sr-only">Release to attach {incoming.title}</span>
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .header-frame {
    position: relative;
    display: flex;
    flex: 0 0 auto;
    min-width: 0;
  }
  .header-frame.fullscreen {
    background: var(--surface-1);
  }
  .header-content {
    position: relative;
    flex: 1;
    min-width: 0;
  }
  .fullscreen-actions {
    order: 1;
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: flex-end;
    gap: 10px;
    margin-inline-start: auto;
    padding-inline: 8px;
    font-size: 12px;
  }
  .exit-fullscreen {
    display: grid;
    width: 28px;
    height: 24px;
    place-items: center;
    border-radius: var(--radius);
    color: var(--text-muted);
  }
  .exit-fullscreen:hover,
  .exit-fullscreen:focus-visible {
    background: var(--surface-3);
    color: var(--text);
  }
  .production,
  .recording {
    color: var(--danger);
  }
  .broadcasting {
    color: var(--accent);
  }
  .focus-mode {
    z-index: 30;
  }
  .focus-mode .fullscreen-actions {
    width: 100%;
  }
  .focus-mode .header-content {
    position: absolute;
    inset: 100% 0 auto;
    visibility: hidden;
    background: var(--surface-1);
    box-shadow: var(--shadow-pop);
  }
  .attach-preview {
    position: absolute;
    z-index: 4;
    inset: 0;
    pointer-events: none;
    box-shadow: inset 0 -2px 0 var(--accent);
  }
  .focus-mode.receiving .header-content,
  .focus-mode.dragging .header-content,
  .focus-mode:hover .header-content,
  .focus-mode:focus-within .header-content,
  .focus-mode:has(:global([aria-expanded="true"])) .header-content,
  .focus-mode:has(:global([role="menu"])) .header-content {
    visibility: visible;
  }
</style>
