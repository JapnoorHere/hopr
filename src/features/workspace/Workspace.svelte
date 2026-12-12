<script lang="ts">
import { untrack } from "svelte";
import { sessions, type Tab } from "$features/terminal/session.svelte";
import TerminalPane from "$features/terminal/TerminalPane.svelte";
import { appear } from "$lib/motion";
import { motionLevel } from "$lib/platform";
import { type Divider, dividers, equal, ratioFor, rects, snapped } from "./layout";
import PaneHeader from "./PaneHeader.svelte";
import { paneDrag } from "./panedrag.svelte";

let {
  tab,
  visible,
  immersive = false,
}: { tab: Tab; visible: boolean; immersive?: boolean } = $props();

let host: HTMLDivElement | undefined = $state();
const boxes = $derived(rects(tab.layout));
const lines = $derived(dividers(tab.layout));
const multi = $derived(boxes.size > 1);
/** One pane fills the page; several sit apart. */
const edgeToEdge = $derived(!multi || (immersive && tab.zoomed !== null));

// Zooming a pane in or out grows it from where it was (FLIP: the layout jumps once, a
// transform covers the difference), so the terminal resizes once instead of every frame.
const paneEls = new Map<string, HTMLElement>();
let before = new Map<string, DOMRect>();
function track(node: HTMLElement, key: string) {
  paneEls.set(key, node);
  return { destroy: () => paneEls.delete(key) };
}
$effect.pre(() => {
  void tab.zoomed;
  untrack(() => {
    before = new Map([...paneEls].map(([k, el]) => [k, el.getBoundingClientRect()]));
  });
});
$effect(() => {
  void tab.zoomed;
  untrack(() => {
    if (motionLevel() !== "full" || !visible) return;
    for (const [k, el] of paneEls) {
      const a = before.get(k);
      const b = el.getBoundingClientRect();
      if (!a || !b.width || !b.height || !a.width) continue;
      if (
        Math.abs(a.width - b.width) < 1 &&
        Math.abs(a.left - b.left) < 1 &&
        Math.abs(a.top - b.top) < 1
      )
        continue;
      el.animate(
        [
          {
            transformOrigin: "0 0",
            transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width}, ${a.height / b.height})`,
          },
          { transformOrigin: "0 0", transform: "none" },
        ],
        { duration: 260, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
      );
    }
  });
});

function style(id: string): string {
  const r = tab.zoomed === id ? { x: 0, y: 0, w: 1, h: 1 } : boxes.get(id);
  if (!r) return "display:none";
  return `left:${r.x * 100}%;top:${r.y * 100}%;width:${r.w * 100}%;height:${r.h * 100}%`;
}

function lineStyle(d: Divider): string {
  const a = d.area;
  return d.node.dir === "row"
    ? `left:calc(${d.at * 100}% - 3px);top:${a.y * 100}%;height:${a.h * 100}%`
    : `top:calc(${d.at * 100}% - 3px);left:${a.x * 100}%;width:${a.w * 100}%`;
}

function drag(e: PointerEvent, d: Divider) {
  if (!host) return;
  e.preventDefault();
  const box = host.getBoundingClientRect();
  const el = e.currentTarget as HTMLElement;
  el.setPointerCapture(e.pointerId);
  const onMove = (m: PointerEvent) => {
    const pos =
      d.node.dir === "row"
        ? (m.clientX - box.left) / box.width
        : (m.clientY - box.top) / box.height;
    // Settles on a half or a third; Alt moves freely.
    d.node.ratio = m.altKey ? ratioFor(d, pos) : snapped(ratioFor(d, pos));
  };
  const onUp = () => {
    el.removeEventListener("pointermove", onMove);
    el.removeEventListener("pointerup", onUp);
  };
  el.addEventListener("pointermove", onMove);
  el.addEventListener("pointerup", onUp);
}
</script>

<!-- The desk: panes sit on it as cards with a 6 px gutter (terminal revamp T2). -->
<div data-tab-workspace={tab.key} class="desk frame absolute inset-0" class:invisible={!visible} class:edge-to-edge={edgeToEdge}>
<div class="workspace-area absolute inset-[3px]" bind:this={host}>
  {#each sessions.panesOf(tab) as s (s.key)}
    {@const hidden = tab.zoomed !== null && tab.zoomed !== s.key}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="pane"
      class:focused={multi && tab.focused === s.key && !tab.zoomed}
      class:resting={multi && tab.focused !== s.key && !tab.zoomed}
      class:invisible={hidden}
      class:lifted={paneDrag.session === s}
      style={style(s.key)}
      onfocusin={() => sessions.focus(s)}
      onpointerdown={() => sessions.focus(s)}
      data-pane-key={s.key}
      in:appear={{ scale: 0.98, y: 0, duration: 220 }}
      use:track={s.key}
    >
      <div class="card">
        {#if multi}
          <PaneHeader {tab} session={s} focused={tab.focused === s.key} onpointerdown={(e) => paneDrag.start(e, s)} />
        {/if}
        <div class="relative min-h-0 flex-1">
          <TerminalPane session={s} active={visible && tab.focused === s.key} shown={visible && !hidden} />
        </div>
      </div>
    </div>
  {/each}
  {#if !tab.zoomed}
    {#each lines as d, i (i)}
      <div
        class="divider"
        class:row={d.node.dir === "row"}
        style={lineStyle(d)}
        role="separator"
        aria-orientation={d.node.dir === "row" ? "vertical" : "horizontal"}
        title="Drag to resize, double-click to make equal"
        onpointerdown={(e) => drag(e, d)}
        ondblclick={() => (tab.layout = equal(tab.layout))}
      ></div>
    {/each}
  {/if}
</div>
</div>
{#if visible && paneDrag.drop}
  {@const z = paneDrag.drop.zone}
  <div class="drop" style:left="{z.left}px" style:top="{z.top}px" style:width="{z.width}px" style:height="{z.height}px">
    {paneDrag.drop.kind === "tab" ? "Own tab" : paneDrag.drop.kind === "swap" ? "Swap" : "Move here"}
  </div>
{/if}

<style>
  .desk {
    background: var(--bg);
  }
  .pane {
    position: absolute;
  }
  /* Each pane is a card: rounded, a hairline edge, its own background. */
  .card {
    position: absolute;
    inset: 3px;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border-radius: var(--radius-lg);
    background: var(--term-bg, var(--bg));
    transition:
      box-shadow var(--dur-slow) var(--ease-out),
      filter var(--dur-slow) var(--ease-out);
  }
  /* The panes you aren't in step back, unless they get your typing too. */
  .pane.resting:not(:has(:global([data-broadcasting]))) :global(.xterm) {
    opacity: 0.72;
  }
  .pane.lifted .card {
    opacity: 0.45;
  }
  .drop {
    position: fixed;
    z-index: 60;
    display: grid;
    place-items: center;
    font-size: 14px;
    font-weight: 400;
    color: var(--text);
    pointer-events: none;
    color: var(--tonal-fg);
    background: color-mix(in oklab, var(--tonal) 86%, transparent);
    border-radius: var(--radius-lg);
    box-shadow: inset 0 0 0 2px var(--accent);
  }
  .edge-to-edge .workspace-area,
  .edge-to-edge .card {
    inset: 0;
  }
  .edge-to-edge .card {
    border: 0;
    border-radius: 0;
  }
  /* In a split every pane has an edge; the one in use has a clear one. */
  .pane:is(.focused, .resting, :has(:global([data-broadcasting]))) .card::after {
    position: absolute;
    inset: 0;
    z-index: 13;
    pointer-events: none;
    content: "";
    border-radius: inherit;
    box-shadow: inset 0 0 0 1px var(--border-strong);
    transition: box-shadow var(--dur) var(--ease-out);
  }
  .pane.focused .card::after {
    box-shadow: inset 0 0 0 2px var(--accent);
  }
  /* What you type goes here too. */
  .pane:has(:global([data-broadcasting])) .card::after {
    box-shadow: inset 0 0 0 2px var(--accent);
    animation: hopsh-breathe 1.1s var(--ease-in-out) infinite alternate;
  }
  :global(:root[data-motion="reduced"]) .pane .card::after {
    animation: none;
  }
  .divider {
    position: absolute;
    z-index: 15;
    height: 6px;
    cursor: row-resize;
  }
  .divider.row {
    width: 6px;
    height: auto;
    cursor: col-resize;
  }
  /* The gutter is the divider: a pill handle shows on hover. */
  .divider::before {
    content: "";
    position: absolute;
    inset: 0;
    margin: auto;
    width: 36px;
    height: 4px;
    border-radius: 999px;
    background: var(--accent);
    opacity: 0;
    transform: scale(0.6);
    transition:
      opacity var(--dur) var(--ease-out),
      transform var(--dur) var(--ease-spring);
  }
  .divider.row::before {
    width: 4px;
    height: 36px;
  }
  .divider:hover::before,
  .divider:active::before {
    opacity: 1;
    transform: scale(1);
  }
</style>
