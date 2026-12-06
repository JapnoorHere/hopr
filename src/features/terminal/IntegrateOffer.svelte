<script lang="ts">
/** After the first connection to a saved host: one quiet line offering exit codes and folders. */

import { library } from "$features/hosts/library.svelte";
import { Sparkle } from "$lib/icons";
import { rise, sink } from "$lib/motion";
import { toast } from "$lib/ui/toast.svelte";
import { prefs } from "./prefs.svelte";
import { type PromptKind, promptKind, remember, typedLine, wanted } from "./remoteint";
import type { TerminalSession } from "./terminal-session.svelte";

let { session }: { session: TerminalSession } = $props();

// SSH only: at the other end of Telnet or a serial line there is often no shell at all.
const hostId = $derived(
  session.target.kind === "host" && library.host(session.target.hostId)?.protocol === "ssh"
    ? session.target.hostId
    : null,
);
const enabled = $derived(prefs.current.shellIntegration);
let offering = $state(false);
/** At the top, because the prompt is at the bottom. */
let above = $state(false);
/** This much new output means people are working: the offer waits for the next connection. */
const BUSY_BYTES = 2000;
let kind: PromptKind = "unix";

function turnOn() {
  const { col, cols } = session.cursor ?? { col: 0, cols: 80 };
  session.hideUntilPrompt();
  session.write(new TextEncoder().encode(typedLine(kind, col, cols)));
  setTimeout(() => {
    if (session.integrated || session.state.kind !== "ready") return;
    // Don't type it again next time: it only leaves errors behind.
    if (hostId) remember(hostId, false);
    toast.info(
      "This shell didn't answer. Command blocks work with bash, zsh and PowerShell. For fish, see Settings, History.",
    );
  }, 4000);
}

function answer(on: boolean) {
  offering = false;
  if (!hostId) return;
  remember(hostId, on);
  if (on) turnOn();
}

// Once the server's shell sits at a prompt: turn it on, or ask the first time.
$effect(() => {
  if (!hostId || session.state.kind !== "ready" || session.integrated || !enabled) return;
  // Once per connection, whatever else changes meanwhile.
  if (session.integrationTried) return;
  const answered = wanted(hostId);
  if (answered === false) return;
  let quiet = 0;
  let seen = session.bytesIn;
  const timer = setInterval(() => {
    if (session.bytesIn !== seen) {
      seen = session.bytesIn;
      quiet = 0;
      return;
    }
    quiet++;
    const found = quiet >= 3 && !session.fullScreen ? promptKind(session.snapshot(3)) : null;
    if (!found) return;
    kind = found;
    clearInterval(timer);
    session.integrationTried = true;
    if (answered) turnOn();
    else {
      above = session.promptIsLow;
      offering = true;
    }
  }, 250);
  return () => {
    clearInterval(timer);
    offering = false;
  };
});

$effect(() => {
  if (!offering) return;
  const from = session.bytesIn;
  const timer = setInterval(() => {
    const covered = !above && session.promptIsLow;
    if (covered || session.bytesIn - from > BUSY_BYTES || session.fullScreen) offering = false;
  }, 100);
  return () => clearInterval(timer);
});
</script>

{#if offering}
  <div class="offer" class:above role="status" in:rise={{ y: 8 }} out:sink={{ y: 8, duration: 120 }}>
    <span class="spark"><Sparkle size={20} /></span>
    <span class="words">
      See results, times and folders for each command on {session.label}?
      <span class="more">Hopr types one line into the shell each time you connect. Nothing is installed.</span>
    </span>
    <span class="answers">
      <button type="button" class="btn-ghost" onclick={() => answer(false)}>Not here</button>
      <button type="button" class="btn-primary" onclick={() => answer(true)}>Turn on</button>
    </span>
  </div>
{/if}

<style>
  .offer {
    position: absolute;
    right: 22px;
    bottom: 12px;
    left: 14px;
    z-index: 6;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    padding: 9px 9px 9px 20px;
    background: var(--surface-3);
    border: 1px solid var(--border-strong);
    border-radius: 28px;
    box-shadow: var(--shadow-pop);
    container: offer / inline-size;
  }
  .spark {
    flex: none;
    color: var(--text-muted);
  }
  .words {
    flex: 1;
    min-width: 0;
  }
  .more {
    color: var(--text-muted);
  }
  .answers {
    display: flex;
    flex-shrink: 0;
    gap: 8px;
    margin-left: auto;
  }
  /* In a narrow pane: the question, then the answers below it. */
  @container offer (max-width: 520px) {
    .spark,
    .more {
      display: none;
    }
  }
  @container offer (max-width: 400px) {
    .words {
      flex: 1 1 100%;
      padding: 4px 8px 0 0;
    }
  }
  .offer.above {
    top: 12px;
    bottom: auto;
  }
  /* A question about a command comes first. */
  :global(div:has(.ask)) > .offer {
    visibility: hidden;
  }
</style>
