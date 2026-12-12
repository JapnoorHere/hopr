<script lang="ts">
/** Behind the few words of a rare screen: Hopsh's hop, drawn in thin lines, and in the dark a
 *  soft glow that comes up after them. Only decoration, and it stands still once drawn. */
const HOPS = [0, 1, 2, 3, 4, 5, 6];
</script>

<div class="glow" aria-hidden="true">
  <svg viewBox="0 0 1200 420" preserveAspectRatio="xMidYMax slice">
    {#each HOPS as n (n)}
      <path class="draw" pathLength="1" style:animation-delay="{n * 60}ms" d="M{-60 + n * 26} 420 C {120 + n * 40} {40 + n * 34}, {470 + n * 12} {-20 + n * 40}, {620 - n * 8} 420 C {760 + n * 24} {150 + n * 26}, {1000 + n * 8} {120 + n * 30}, {1130 - n * 10} 420" />
    {/each}
  </svg>
</div>

<style>
  .glow {
    position: absolute;
    inset: 0;
    z-index: -1;
    overflow: hidden;
    pointer-events: none;
  }
  .glow::before {
    position: absolute;
    inset: 0;
    content: "";
    background: radial-gradient(60% 70% at 50% 62%, var(--glow), transparent);
    opacity: 0;
  }
  :global(:root[data-scheme="dark"]) .glow::before {
    opacity: 0.62;
    animation: up 1100ms 420ms var(--ease-in-out) backwards;
  }
  svg {
    position: absolute;
    bottom: 0;
    width: 100%;
    height: min(46%, 420px);
    /* The lines fade where the words and fields are. */
    mask: linear-gradient(90deg, black 12%, transparent calc(50% - 230px) calc(50% + 230px), black 88%);
  }
  path {
    fill: none;
    stroke: var(--live);
    stroke-width: 1;
    opacity: 0.3;
  }
  :global(:root[data-scheme="dark"]) path {
    opacity: 0.4;
  }
  @keyframes up {
    from {
      opacity: 0;
    }
  }
</style>
