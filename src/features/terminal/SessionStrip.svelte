<script lang="ts">
/** The line at the bottom of a terminal that lost its connection or ended. The text above
 *  stays readable. */
import { ArrowClockwise } from "phosphor-svelte";
import { rise, sink } from "$lib/motion";
import Kbd from "$lib/ui/Kbd.svelte";
import { sessions } from "./session.svelte";
import { describeState } from "./state";
import type { TerminalSession } from "./terminal-session.svelte";

let { session, active }: { session: TerminalSession; active: boolean } = $props();

const phase = $derived(session.state);
const waiting = $derived(phase.kind === "reconnecting" ? phase : null);
const info = $derived(describeState(phase));

/** Seconds until the next attempt. */
let left = $state(0);
$effect(() => {
  if (!waiting) return;
  const until = Date.now() + waiting.retryInSecs * 1000;
  const tick = () => {
    left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
  };
  tick();
  const timer = setInterval(tick, 250);
  // The network came back: no need to wait out the pause.
  const online = () => session.retryNow();
  window.addEventListener("online", online);
  return () => {
    clearInterval(timer);
    window.removeEventListener("online", online);
  };
});

const lasted = $derived.by(() => {
  if (!session.readyAt) return "";
  const s = Math.round(((session.endedAt ?? Date.now()) - session.readyAt) / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
});
const exit = $derived(
  phase.kind === "closed" && phase.reason === "remote_exited" && session.lastCommand?.exit
    ? `last command exit ${session.lastCommand.exit}`
    : "",
);

// Enter reconnects and Esc closes, in the pane in front, unless you're typing elsewhere.
function onkeydown(e: KeyboardEvent) {
  if (!active || (e.key !== "Enter" && e.key !== "Escape")) return;
  const t = e.target;
  if (t instanceof Element && t !== document.body && !t.closest(".xterm, .session-strip")) return;
  if (t instanceof Element && t.closest("button")) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (e.key === "Escape") void (waiting ? session.close() : sessions.close(session));
  else if (waiting) session.retryNow();
  else sessions.retry(session);
}
</script>

<svelte:window onkeydowncapture={onkeydown} />

<div class="session-strip" data-tone={waiting ? "warn" : info.tone} role="status" in:rise out:sink={{ y: 8 }}>
  {#if waiting}
    <ArrowClockwise size={15} class={left === 0 ? "animate-spin shrink-0" : "shrink-0"} />
    <span class="min-w-0 flex-1 text-sm text-fg">
      Connection lost. {left > 0 ? `Trying again in ${left} s` : "Trying again now"}
      <span class="tabular text-muted">({waiting.attempt} of {waiting.maxAttempts})</span>
    </span>
    <button type="button" class="btn-ghost" onclick={() => session.close()}>Stop</button>
    <button type="button" class="btn-primary" disabled={left === 0} onclick={() => session.retryNow()}>Try now</button>
  {:else}
    <span class="min-w-0 flex-1 truncate text-sm text-fg">
      {info.label}<span class="text-muted">{[exit, lasted].filter(Boolean).map((t) => ` · ${t}`).join("")}</span>
    </span>
    <button type="button" class="btn-ghost inline-flex items-center gap-2" onclick={() => sessions.close(session)}>Close <Kbd keys="Esc" /></button>
    <button type="button" class="btn-primary inline-flex items-center gap-2" onclick={() => sessions.retry(session)}>
      {session.target.kind === "local" ? "Start again" : "Reconnect"} <Kbd keys="Enter" />
    </button>
  {/if}
</div>

<style>
  .session-strip {
    position: absolute;
    right: 12px;
    bottom: 12px;
    left: 12px;
    z-index: 10;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 8px 8px 14px;
    background: var(--surface-3);
    border: 1px solid var(--border-strong);
    border-left: 2px solid var(--text-faint);
    border-radius: var(--radius);
    box-shadow: var(--shadow-pop);
  }
  .session-strip[data-tone="down"] {
    border-left-color: var(--danger);
  }
  .session-strip[data-tone="warn"] {
    border-left-color: var(--warning);
  }
</style>
