<script lang="ts">
/**
 * Hopr logo: an arc that hops and lands on a cursor, in the colours of the theme in use.
 * With a tile (the default from 28px) it is drawn like the main button: the arc on a solid
 * black (or, in dark themes, white) tile.
 * Without a tile it's the bare mark in `currentColor` with an accent cursor, for tight spots.
 * At 24px and below it uses the heavier small cut. `animated` plays it once: the arc draws,
 * the cursor lands and blinks. The app icon is drawn from the same shapes (src-tauri/icons/source/).
 */
let {
  size = 20,
  animated = false,
  tile = size >= 28,
}: { size?: number; animated?: boolean; tile?: boolean } = $props();

const small = $derived(size <= 24);
const arc = $derived(
  small ? "M200 790 C 270 250, 690 170, 770 610" : "M226 760 C 300 300, 650 210, 748 642",
);
const cursor = $derived(
  small ? { x: 600, y: 700, w: 300, h: 128 } : { x: 648, y: 708, w: 226, h: 88 },
);
</script>

<svg width={size} height={size} viewBox="0 0 1024 1024" aria-hidden="true" class="mark" class:animated class:tile>
  {#if tile}<rect class="back" width="1024" height="1024" rx="300" />{/if}
  <path class="arc" pathLength="1" d={arc} fill="none" stroke="currentColor" stroke-width={small ? 124 : 92} stroke-linecap="round" />
  <rect class="cursor" x={cursor.x} y={cursor.y} width={cursor.w} height={cursor.h} rx={cursor.h / 2} />
</svg>

<style>
  .mark {
    color: var(--accent);
    flex: none;
  }
  .cursor {
    fill: var(--accent);
  }
  .tile {
    color: var(--primary-fg);
  }
  .tile .back {
    fill: var(--primary);
  }
  .tile .cursor {
    fill: color-mix(in oklab, var(--accent) 55%, var(--primary-fg));
  }
  .animated .arc {
    stroke-dasharray: 1;
    stroke-dashoffset: 1;
    animation: mark-draw 520ms var(--ease-out) 120ms forwards;
  }
  .animated .cursor {
    transform-box: fill-box;
    transform-origin: center;
    animation:
      mark-land 340ms var(--ease-spring) 560ms backwards,
      mark-blink 1s steps(1) 1s 2;
  }
  @keyframes mark-draw {
    to {
      stroke-dashoffset: 0;
    }
  }
  @keyframes mark-land {
    from {
      transform: scaleX(0.4);
      opacity: 0;
    }
  }
  @keyframes mark-blink {
    50% {
      opacity: 0.2;
    }
  }
  :global(:root[data-motion="reduced"]) .animated .arc,
  :global(:root[data-motion="off"]) .animated .arc {
    animation: none;
    stroke-dashoffset: 0;
  }
  :global(:root[data-motion="reduced"]) .animated .cursor,
  :global(:root[data-motion="off"]) .animated .cursor {
    animation: none;
  }
</style>
