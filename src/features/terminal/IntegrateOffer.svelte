<script lang="ts">
/** One quiet line offering results and folders for commands: after the first connection to a
 *  saved server, and once for each way into another shell there (`sudo su`). */

import { library } from "$features/hosts/library.svelte";
import { Sparkle } from "$lib/icons";
import { rise, sink } from "$lib/motion";
import { toast } from "$lib/ui/toast.svelte";
import { prefs } from "./prefs.svelte";
import { nestedKey, type PromptKind, promptKind, remember, typedLine, wanted } from "./remoteint";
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
/** What the answer is remembered under, and the command that opened the shell, if one did. */
let key = "";
let inside = $state("");

/** Where an answer about a shell inside this one belongs; "" for connections not saved. */
const place = $derived(
  session.target.kind === "local" ? `local:${session.target.shellId}` : (hostId ?? ""),
);
/** Shells opened here that were dealt with. */
const seenInside = new WeakSet<object>();

function turnOn() {
  // Asked a while ago: only at a prompt with nothing typed is it safe to type.
  if (inside && !session.waiting) return;
  const { col, cols } = session.cursor ?? { col: 0, cols: 80 };
  const about = key;
  session.hideUntilPrompt();
  session.write(
    new TextEncoder().encode(typedLine(kind, col, cols, prefs.current.blocks === "full")),
  );
  setTimeout(() => {
    if (session.integrated || session.state.kind !== "ready") return;
    // Don't type it again next time: it only leaves errors behind.
    remember(about, false);
    toast.info(
      "This shell didn't answer. Command blocks work with bash, zsh and PowerShell. For fish, see Settings, History.",
    );
  }, 4000);
}

function answer(on: boolean) {
  offering = false;
  remember(key, on);
  if (on) turnOn();
}

// Once the server's shell sits at a prompt: turn it on, or ask the first time.
$effect(() => {
  if (!hostId || session.state.kind !== "ready" || session.integrated || !enabled) return;
  if (session.nested) return;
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
    key = hostId;
    inside = "";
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

// The same for a shell opened inside this one, once it waits with nothing typed.
$effect(() => {
  const nested = session.nested;
  if (!nested?.hook || !place || !enabled || session.state.kind !== "ready") return;
  if (seenInside.has(nested)) return;
  const about = nestedKey(place, nested.command);
  const answered = wanted(about);
  if (answered === false) return;
  let quiet = 0;
  let seen = -1;
  const timer = setInterval(() => {
    quiet = session.bytesIn === seen ? quiet + 1 : 0;
    seen = session.bytesIn;
    if (quiet < 2 || session.fullScreen || !session.waiting) return;
    const found = promptKind(session.snapshot(3));
    if (!found) return;
    clearInterval(timer);
    seenInside.add(nested);
    kind = found;
    key = about;
    inside = nested.command;
    if (answered) turnOn();
    else {
      above = session.promptIsLow;
      offering = true;
    }
  }, 200);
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
      {#if inside}
        See results, times and folders after <code>{inside}</code> too?
        <span class="more">Hopsh types one line into that shell each time you open it. Nothing is installed.</span>
      {:else}
        See results, times and folders for each command on {session.label}?
        <span class="more">Hopsh types one line into the shell each time you connect. Nothing is installed.</span>
      {/if}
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
  code {
    font: 15px var(--font-mono);
    overflow-wrap: anywhere;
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
