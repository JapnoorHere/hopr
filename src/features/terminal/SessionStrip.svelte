<script lang="ts">
/** The line at the bottom of a terminal that lost its connection or ended. The text above
 *  stays readable. */
import { ArrowClockwise } from "$lib/icons";
import { rise, sink } from "$lib/motion";
import { span } from "$lib/time";
import StateMark from "./StateMark.svelte";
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
  return span((session.endedAt ?? Date.now()) - session.readyAt);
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
    <ArrowClockwise size={18} class={left === 0 ? "animate-spin shrink-0" : "shrink-0"} />
    <span class="min-w-0 flex-1">
      Connection lost. {left > 0 ? `Trying again in ${left} s` : "Trying again now"}
      <span class="tabular text-muted">({waiting.attempt} of {waiting.maxAttempts})</span>
    </span>
    <button type="button" class="btn-ghost" onclick={() => session.close()}>Stop</button>
    <button type="button" class="btn-primary" disabled={left === 0} onclick={() => session.retryNow()}>Try now</button>
  {:else}
    <StateMark tone={info.tone} label="" inline />
    <span class="min-w-0 flex-1 truncate">
      {info.label}<span class="text-muted">{[exit, lasted].filter(Boolean).map((t) => ` · ${t}`).join("")}</span>
    </span>
    <button type="button" class="btn-ghost" title="Esc" onclick={() => sessions.close(session)}>Close</button>
    <button type="button" class="btn-primary" title="Enter" onclick={() => sessions.retry(session)}>
      {session.target.kind === "local" ? "Start again" : "Reconnect"}
    </button>
  {/if}
</div>

<style>
  .session-strip {
    position: absolute;
    right: 20px;
    bottom: 20px;
    left: 20px;
    z-index: 10;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 9px 9px 9px 20px;
    background: var(--surface-3);
    border-radius: 28px;
    box-shadow: var(--shadow-pop);
  }
</style>
