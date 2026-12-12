<script lang="ts">
/** This computer, the server, and the line between them that is covered as the connection gets
 *  further. Only a picture: the words below it say the same. */
import { ArrowRight, Check, HardDrives, Laptop, TerminalWindow } from "$lib/icons";
import { pop } from "$lib/motion";
import { type Progress, pathPart, stopsOf } from "./connect";

interface Props {
  progress: Progress;
  /** Hopsh waits for an answer. */
  asking?: boolean;
  /** What it asks is a warning: the server isn't who it was. */
  alarm?: boolean;
  /** A shell on this computer: there is no server. */
  local?: boolean;
  /** Nobody can see it now. */
  paused?: boolean;
}

let { progress, asking = false, alarm = false, local = false, paused = false }: Props = $props();

const tone = $derived(
  progress.failed ? "failed" : progress.stage === "ready" ? "ready" : asking ? "asking" : "busy",
);
/** Small things on their way: when each starts, and whether it comes back. */
const PACKETS = [
  { at: 0, back: false },
  { at: 470, back: false },
  { at: 930, back: false },
  { at: 250, back: true },
  { at: 950, back: true },
];
const Server = $derived(local ? TerminalWindow : HardDrives);
</script>

<div class="path" class:paused class:alarm data-tone={tone} style:--part={pathPart(progress)} aria-hidden="true">
  <span class="tile"><span class="glass"></span><Laptop /></span>
  <span class="way">
    <span class="rail"><span class="covered"></span></span>
    {#each stopsOf(progress) as stop (stop.at)}
      <span class="stop" class:passed={stop.passed} style:left="{stop.at * 100}%"></span>
    {/each}
    <span class="lane">
      {#if tone === "busy"}
        {#each PACKETS as p (p.at)}
          <span class="packet" class:back={p.back} style:animation-delay="{p.at}ms"></span>
        {/each}
      {/if}
      <span class="run">
        <span class="knob">
          {#key tone}
            <span class="sign" in:pop>
              {#if tone === "busy"}<ArrowRight />{:else if tone === "ready"}<Check />{:else}{tone === "asking" && !alarm ? "?" : "!"}{/if}
            </span>
          {/key}
        </span>
      </span>
    </span>
  </span>
  <span class="tile server" data-server>
    <span class="glass"><span class="fill"><span class="water mesh"></span></span></span>
    <Server />
  </span>
</div>

<style>
  .path {
    /* The end of the soft fill; in the dark that is too dim for a line. */
    --tint: var(--mesh-4);
    --knob-size: calc(14px + var(--tile) * 0.18);
    position: relative;
    isolation: isolate;
    display: flex;
    gap: calc(4px + var(--tile) * 0.07);
    align-items: center;
    width: 100%;
  }
  :global(:root[data-scheme="dark"]) .path {
    --tint: var(--accent);
  }
  .tile {
    position: relative;
    isolation: isolate;
    display: grid;
    flex-shrink: 0;
    place-items: center;
    width: var(--tile);
    height: var(--tile);
    color: var(--text);
    border-radius: calc(var(--tile) * 0.24);
  }
  .tile > :global(svg) {
    position: relative;
    width: 38%;
    height: 38%;
  }

  /* The server fills up as the connection gets further. */
  .glass {
    position: absolute;
    inset: 0;
    overflow: hidden;
    background: var(--surface-2);
    border-radius: inherit;
  }
  .fill {
    position: absolute;
    inset: -12px 0 0;
    translate: 0 calc((1 - var(--part)) * 100%);
    transition: translate 900ms var(--ease-out);
  }
  .water {
    position: absolute;
    inset: 0 -80px 0 0;
    /* Without it the edge of the wave shows as a hairline. */
    clip-path: inset(1px 0 0);
    mask:
      var(--wave) 0 0 / 80px 12px repeat-x,
      linear-gradient(black 0 0) 0 11px / 100% 100% no-repeat;
    transition: background-color var(--dur) var(--ease-out);
  }
  [data-tone="ready"] {
    & .server {
      color: var(--mesh-fg);
    }
    & :is(.fill, .covered, .run) {
      transition-duration: 420ms;
    }
  }

  .way {
    position: relative;
    z-index: 1;
    flex: 1;
    min-width: 0;
    height: calc(var(--tile) * 0.12);
  }
  .rail {
    position: absolute;
    inset: 0;
    overflow: hidden;
    background: var(--surface-2);
    border-radius: var(--round);
  }
  .covered {
    position: absolute;
    inset: 0;
    background: linear-gradient(90deg, var(--mesh-1), var(--tint));
    border-radius: inherit;
    translate: calc((var(--part) - 1) * 100%);
    transition: translate 700ms var(--ease-in-out);
  }
  /* A server on the way. */
  .stop {
    position: absolute;
    top: 50%;
    width: 8px;
    height: 8px;
    background: var(--border-control);
    border-radius: 50%;
    translate: -50% -50%;
    transition: background-color var(--dur) var(--ease-out);
  }
  .stop.passed {
    background: var(--text);
  }
  /* Keeps what moves from making the page wider. */
  .lane {
    position: absolute;
    inset: calc(var(--knob-size) * -1);
    overflow: clip;
    pointer-events: none;
  }
  /* As wide as the line, so that moving by a part of itself is moving by a part of the line. */
  .run,
  .packet {
    position: absolute;
    inset: var(--knob-size);
  }
  .run {
    translate: calc(var(--part) * 100%);
    transition: translate 700ms var(--ease-in-out);
  }
  .knob {
    position: absolute;
    top: 50%;
    left: 0;
    display: grid;
    place-items: center;
    width: var(--knob-size);
    height: var(--knob-size);
    font-size: calc(var(--knob-size) * 0.52);
    line-height: 1;
    color: var(--inverse-fg);
    background: var(--inverse);
    border-radius: 50%;
    translate: -50% -50%;
    transition: background-color var(--dur) var(--ease-out);
  }
  .sign {
    display: grid;
    place-items: center;
    font-weight: 500;
  }
  .packet {
    opacity: 0;
  }
  .packet::before {
    position: absolute;
    top: 50%;
    left: 0;
    width: 6px;
    height: 6px;
    content: "";
    background: var(--text);
    border-radius: 50%;
    translate: -50% -50%;
  }
  .packet.back::before {
    background: var(--tint);
  }

  .alarm.path {
    --tint: var(--danger);
  }
  [data-tone="failed"],
  .alarm {
    & .covered,
    & .knob {
      background: var(--danger);
    }
    & .knob {
      color: var(--bg);
    }
    & .water {
      background: color-mix(in oklab, var(--danger) 42%, var(--surface-2));
    }
  }

  /* A light that spreads from a tile: under it, and only ever moved and faded. */
  .tile::before {
    position: absolute;
    inset: 0;
    z-index: -1;
    content: "";
    background: var(--tint);
    border-radius: inherit;
    opacity: 0;
  }
  .path::before {
    position: absolute;
    top: 50%;
    right: calc(var(--tile) * -0.75);
    z-index: -2;
    width: calc(var(--tile) * 2.5);
    height: calc(var(--tile) * 2.5);
    content: "";
    background: radial-gradient(closest-side, var(--tint), transparent);
    opacity: 0;
    translate: 0 -50%;
    transition: opacity 600ms var(--ease-out);
  }
  .path[data-tone="ready"]::before {
    opacity: 0.32;
  }

  :global(:root[data-contrast="high"]) .glass,
  :global(:root[data-contrast="high"]) .rail {
    outline: 1px solid var(--border-control);
  }

  :global(:root[data-motion="full"]) {
    & [data-tone="busy"] {
      & .packet {
        animation: go 1400ms var(--ease-in-out) infinite;
      }
      & .packet.back {
        animation-direction: reverse;
      }
      & .tile {
        animation: bump 1400ms ease-out infinite;
      }
      & .tile::before {
        animation: spread 1400ms ease-out infinite;
      }
      & .server,
      & .server::before {
        animation-delay: 700ms;
      }
      & .server > :global(svg line) {
        animation: lamp 500ms steps(2) infinite;
      }
    }
    & [data-tone="busy"] .water,
    & [data-tone="asking"] .water {
      animation: wave 1600ms linear infinite;
    }
    & [data-tone="asking"] .server::before {
      animation: spread 2400ms ease-out infinite;
    }
    & [data-tone="ready"] .server {
      animation: arrive 600ms var(--ease-out);
    }
    & [data-tone="ready"] .server::before {
      background: none;
      border: 2px solid var(--tint);
      animation: ring 900ms ease-out;
    }
    & [data-tone="failed"] .server {
      animation: refuse 400ms ease-in-out;
    }
    & .paused :is(.packet, .tile, .water),
    & .paused .tile::before,
    & .paused .tile > :global(svg line) {
      animation-play-state: paused;
    }
  }
  :global(:root:not([data-motion="full"])) :is(.fill, .covered, .run) {
    transition: none;
  }

  @keyframes go {
    0% {
      opacity: 0;
      translate: 0;
    }
    15%,
    85% {
      opacity: 1;
    }
    100% {
      opacity: 0;
      translate: 100%;
    }
  }
  @keyframes bump {
    8% {
      scale: 1.04;
    }
    30% {
      scale: 1;
    }
  }
  @keyframes spread {
    0% {
      opacity: 0.45;
    }
    60%,
    100% {
      opacity: 0;
      scale: 1.3;
    }
  }
  @keyframes ring {
    from {
      opacity: 1;
    }
    to {
      opacity: 0;
      scale: 1.9;
    }
  }
  @keyframes arrive {
    40% {
      scale: 1.08;
    }
  }
  @keyframes refuse {
    25%,
    75% {
      translate: -6px;
    }
    50% {
      translate: 6px;
    }
  }
  @keyframes wave {
    to {
      translate: -80px;
    }
  }
  @keyframes lamp {
    50% {
      opacity: 0.15;
    }
  }
</style>
