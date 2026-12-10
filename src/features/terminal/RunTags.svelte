<script lang="ts">
/** Beside a terminal's name: that you are root, and what has been running for a while. */
import type { TerminalSession } from "./terminal-session.svelte";

let { session: s }: { session: TerminalSession } = $props();

/** Shorter commands come and go without a word. */
const AFTER_MS = 2000;
let now = $state(0);

const running = $derived(s.state.kind === "ready" && !s.fullScreen ? s.running : null);
$effect(() => {
  if (running === null) return;
  now = Date.now();
  const timer = setInterval(() => (now = Date.now()), 1000);
  return () => clearInterval(timer);
});
/** Read again with each command: `running` changes with it. */
const since = $derived(running === null ? 0 : s.runningSince);
const secs = $derived(Math.max(0, Math.floor((now - since) / 1000)));
const two = (n: number) => String(n).padStart(2, "0");
const time = $derived(
  secs < 3600
    ? `${Math.floor(secs / 60)}:${two(secs % 60)}`
    : `${Math.floor(secs / 3600)}:${two(Math.floor(secs / 60) % 60)}:${two(secs % 60)}`,
);
</script>

{#if s.root && s.state.kind === "ready"}<span class="tag root" title="You are root here">Root</span>{/if}
{#if running && now - since >= AFTER_MS}
  <span class="tag run" title="{running} (Ctrl+C stops it)"><i aria-hidden="true"></i><code>{running}</code><span class="tabular">{time}</span></span>
{/if}

<style>
  .root {
    flex-shrink: 0;
    font-weight: 600;
    color: var(--bg);
    background: var(--danger);
  }
  .run {
    display: flex;
    flex: 0 1 auto;
    gap: 9px;
    align-items: center;
    min-width: 0;
    color: var(--text);
    background: var(--surface-3);
  }
  code {
    min-width: 0;
    max-width: 260px;
    overflow: hidden;
    font: 14px var(--font-mono);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  i {
    flex-shrink: 0;
    width: 13px;
    height: 13px;
    border: 2px solid var(--surface-4);
    border-top-color: var(--accent);
    border-radius: 50%;
    animation: run-spin 900ms linear infinite;
  }
  @keyframes run-spin {
    to {
      rotate: 1turn;
    }
  }
  :global(:root:not([data-motion="full"])) i {
    animation: none;
  }
</style>
