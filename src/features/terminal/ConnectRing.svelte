<script lang="ts">
/** The server's picture in a ring that fills as the connection gets further. */
import { library } from "$features/hosts/library.svelte";
import { Check, TerminalWindow, Warning } from "$lib/icons";
import { pop } from "$lib/motion";
import Avatar from "$lib/ui/Avatar.svelte";
import { type Progress, ringPart } from "./connect";
import type { TerminalSession } from "./terminal-session.svelte";

let {
  session: s,
  progress,
  asking = false,
}: { session: TerminalSession; progress: Progress; asking?: boolean } = $props();

const AROUND = 302;
const host = $derived(s.target.kind === "host" ? library.host(s.target.hostId) : undefined);
const tone = $derived(
  progress.failed ? "failed" : progress.stage === "ready" ? "ready" : asking ? "asking" : "busy",
);
</script>

{#snippet here()}<TerminalWindow size={32} />{/snippet}

<div class="progress" data-tone={tone} aria-hidden="true">
  <svg viewBox="0 0 104 104">
    <circle cx="52" cy="52" r="48" />
    <circle class="arc" cx="52" cy="52" r="48" stroke-dasharray={AROUND} stroke-dashoffset={AROUND * (1 - ringPart(progress))} />
  </svg>
  <Avatar name={host?.label ?? s.label} seed={s.target.kind === "local" ? null : (host?.groupId ?? host?.id ?? s.label)} size={64} icon={s.target.kind === "local" ? here : undefined} />
  {#if tone === "failed"}<span class="mark" in:pop><Warning size={18} /></span>
  {:else if tone === "ready"}<span class="mark" in:pop><Check size={18} /></span>{/if}
</div>

<style>
  .progress {
    position: relative;
    display: grid;
    flex-shrink: 0;
    place-items: center;
    width: 104px;
    height: 104px;
  }
  svg {
    position: absolute;
    inset: 0;
    rotate: -90deg;
  }
  circle {
    fill: none;
    stroke: var(--surface-4);
    stroke-width: 3.5;
  }
  .arc {
    stroke: var(--accent);
    stroke-linecap: round;
    transition:
      stroke-dashoffset 600ms var(--ease-out),
      stroke var(--dur) var(--ease-out);
  }
  [data-tone="busy"] svg {
    animation: ring-turn 2.4s linear infinite;
  }
  [data-tone="failed"] .arc {
    stroke: var(--danger);
  }
  [data-tone="ready"] .arc {
    stroke: var(--success);
  }
  .progress :global(.avatar) {
    border-radius: 50%;
  }
  .mark {
    position: absolute;
    right: 2px;
    bottom: 2px;
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    color: var(--bg);
    background: var(--success);
    border: 3px solid var(--bg);
    border-radius: 50%;
  }
  [data-tone="failed"] .mark {
    background: var(--danger);
  }
  @keyframes ring-turn {
    to {
      transform: rotate(1turn);
    }
  }
  :global(:root:not([data-motion="full"])) [data-tone="busy"] svg {
    animation: none;
  }
</style>
