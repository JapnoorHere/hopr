<script lang="ts">
import { untrack } from "svelte";
import { fade } from "svelte/transition";
import { broadcast } from "$features/broadcast/broadcast.svelte";
import { configs } from "$features/hosts/configs.svelte";
import { library } from "$features/hosts/library.svelte";
import { shell } from "$features/shell/shell.state.svelte";
import { snippets } from "$features/snippets/snippets.svelte";
import { appearance } from "$lib/design/appearance.svelte";
import { terminalBackground } from "$lib/design/themes";
import { appear, rise, sink } from "$lib/motion";
import { motion, motionLevel } from "$lib/platform";
import { toast } from "$lib/ui/toast.svelte";
import AuthPromptCard from "./AuthPromptCard.svelte";
import BlockBar from "./BlockBar.svelte";
import ConnectCard from "./ConnectCard.svelte";
import ConnectFailed from "./ConnectFailed.svelte";
import ConnectStage from "./ConnectStage.svelte";
import { sessionSpec } from "./colors";
import { advance, type Progress, START } from "./connect";
import { terminalEngine } from "./engine";
import HostKeyCard from "./HostKeyCard.svelte";
import IntegrateOffer from "./IntegrateOffer.svelte";
import { prefs } from "./prefs.svelte";
import SessionStrip from "./SessionStrip.svelte";
import { sessions } from "./session.svelte";
import { isBusy } from "./state";
import { type TerminalSession } from "./terminal-session.svelte";

let {
  session,
  active,
  shown = true,
}: { session: TerminalSession; active: boolean; shown?: boolean } = $props();

const phase = $derived(session.state);
const busy = $derived(isBusy(phase));
const ended = $derived(phase.kind === "closed");
let pane = $state<HTMLDivElement>();

// Esc cancels a connection in progress, in the focused pane, unless you're typing elsewhere
// (a drawer's search box, a dialog); those keep Esc for themselves.
function onWindowKey(e: KeyboardEvent) {
  if (e.key === "Escape" && session.blockMenu) {
    e.preventDefault();
    e.stopImmediatePropagation();
    return closeMenu();
  }
  if (e.key !== "Escape" || !active || !busy) return;
  const t = e.target;
  if (t instanceof Node && t !== document.body && !pane?.contains(t)) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  sessions.close(session);
}
// Where the connection is on its route; a new attempt (hop 1 again) starts over.
let progress = $state<Progress>(START);
// The card stays a moment after connecting to show the finished route, then the terminal
// is revealed. Connections faster than the card's entrance skip both.
let celebrating = $state(false);
let revealing = $state(false);
// When the card (the busy states) has been on screen without a break.
let cardSince = 0;
$effect(() => {
  const s = phase;
  untrack(() => {
    const restart = s.kind === "connecting" && s.hop === 1;
    progress = advance(restart ? START : progress, s);
    const overlaid = isBusy(s);
    if (overlaid && !cardSince) cardSince = performance.now();
    if (s.kind === "ready") {
      // Only a card that was really seen gets its finish; it enters after 300 ms.
      const shown = cardSince > 0 && performance.now() - cardSince > 650;
      cardSince = 0;
      if (shown && motionLevel() === "full") {
        celebrating = true;
        setTimeout(() => {
          celebrating = false;
          revealing = true;
          setTimeout(() => (revealing = false), 450);
        }, 520);
      }
    } else if (!overlaid) cardSince = 0;
  });
});
const names = $derived(session.hops);
// The terminal's background (maybe lifted, maybe its shell's own) also fills the space around it.
const background = $derived(terminalBackground(sessionSpec(session.target), prefs.current.bgLift));
$effect(() => {
  document.documentElement.style.setProperty(
    "--term-bg",
    terminalBackground(appearance.terminal, prefs.current.bgLift),
  );
});

// What to do with a command that ran, from the buttons on it.
/** The pointer left the buttons. Taking them away counts as leaving too, and that comes in the
 *  middle of an update: act after it. */
function leaveBlock(e: MouseEvent) {
  // Back over the text: the terminal follows the pointer itself.
  if (e.relatedTarget instanceof Element && e.relatedTarget.closest(".xterm")) return;
  setTimeout(() => (session.block = null));
}
function closeMenu() {
  session.blockMenu = null;
  pane?.querySelector<HTMLElement>(".xterm-helper-textarea")?.focus();
}
async function copyText(text: string, what: string) {
  await navigator.clipboard.writeText(text);
  toast.success(`${what} copied`);
  if (session.blockMenu) closeMenu();
}
function rerun(command: string) {
  closeMenu();
  // On production it is typed, and yours to run.
  const prod = session.environment === "prod";
  if (!session.place(command, !prod)) toast.info("Something is still running here");
  else if (prod) toast.info("This is production: press Enter to run it");
}
function saveSnippet(command: string) {
  snippets.newFrom(command);
  shell.drawer = "snippets";
  session.blockMenu = null;
}

// Changing the font size (Ctrl+= / Ctrl+-) shows the new size for a moment.
let sizeBadge = $state<number | null>(null);
let sizeTimer: ReturnType<typeof setTimeout> | undefined;
let lastSize = prefs.current.fontSize;
$effect(() => {
  const size = prefs.current.fontSize;
  untrack(() => {
    if (size === lastSize || !active) {
      lastSize = size;
      return;
    }
    lastSize = size;
    sizeBadge = size;
    clearTimeout(sizeTimer);
    sizeTimer = setTimeout(() => (sizeBadge = null), 900);
  });
});

function editConnection() {
  const t = session.target;
  if (t.kind === "host") library.editing = t.hostId;
  else if (t.kind === "config") configs.saveNamed(t.alias);
  else if (t.kind === "quick")
    sessions.showHome({ host: t.host, port: t.port, username: t.username });
}

/** The server let us in but its shell says nothing: say so, rather than show a black pane. */
let waiting = $state(false);
$effect(() => {
  if (phase.kind !== "ready" || session.bytesIn > 0) return;
  const since = Date.now();
  const timer = setInterval(() => {
    if (session.bytesIn > 0) {
      waiting = false;
      clearInterval(timer);
    } else if (Date.now() - since > 2000) waiting = true;
  }, 200);
  return () => {
    waiting = false;
    clearInterval(timer);
  };
});
</script>

<svelte:window onkeydowncapture={onWindowKey} />

<div
  bind:this={pane}
  style:background
  class="relative h-full w-full pt-4 pb-3 pl-5"
  class:revealing
  class:ended={ended}
  class:beam-border={broadcast.includes(session.key)}
  class:broadcasting={broadcast.includes(session.key)}
  data-broadcasting={broadcast.includes(session.key) ? "" : undefined}
>
  {#if terminalEngine.view}
    {@const Terminal = terminalEngine.view}
    <Terminal {session} {active} {shown} />
  {/if}
  <IntegrateOffer {session} />
  {#if waiting}
    <p class="absolute top-4 left-5 text-sm text-muted" role="status" in:fade={{ duration: motion(160) }}>
      Waiting for the {session.target.kind === "local" ? "shell" : "server's shell"}…
    </p>
  {/if}
  {#if session.sticky}
    {@const st = session.sticky}
    <!-- Scrolled back into the output of a command: the command stays pinned on top. -->
    <button
      type="button"
      class="sticky"
      title="Back to this command"
      onclick={() => session.scrollToLine(st.line)}
      in:rise={{ y: -8 }}
      out:sink={{ y: -8, duration: 120 }}
    >
      <span class="text-faint">❯</span>
      <span class="min-w-0 flex-1 truncate font-mono text-sm text-fg">{st.command}</span>
      {#if st.exit !== null}
        <span class="exit" class:bad={st.exit !== 0}>{st.exit === 0 ? "✓" : `✗ ${st.exit}`}</span>
      {/if}
    </button>
  {/if}
  {#if session.block && !session.blockMenu}
    {@const b = session.block}
    <BlockBar
      block={b}
      onleave={leaveBlock}
      oncopy={() => copyText([b.command, b.output()].filter(Boolean).join("\n"), "Command and output")}
      onagain={() => rerun(b.command)}
      onsave={() => saveSnippet(b.command)}
      onmore={(e) => (session.blockMenu = { command: b.command, output: b.output(), x: e.clientX - 200, y: e.clientY })}
    />
  {/if}
  {#if session.blockMenu}
    {@const bm = session.blockMenu}
    <button type="button" class="menu-scrim" aria-label="Close menu" onclick={closeMenu}></button>
    <div
      class="block-menu"
      role="menu"
      aria-label="Command actions"
      style:left="{Math.min(bm.x, window.innerWidth - 220)}px"
      style:top="{Math.min(bm.y + 6, window.innerHeight - 180)}px"
      in:appear={{ y: -4, scale: 0.97, duration: 150 }}
    >
      <p class="truncate px-2 pt-1 pb-1.5 font-mono text-sm text-faint">{bm.command}</p>
      <button type="button" role="menuitem" onclick={() => copyText(bm.command, "Command")}>Copy command</button>
      <button type="button" role="menuitem" disabled={!bm.output} onclick={() => copyText(bm.output, "Output")}>
        Copy output
      </button>
      <button type="button" role="menuitem" onclick={() => rerun(bm.command)}>Run again</button>
      <button type="button" role="menuitem" onclick={() => saveSnippet(bm.command)}>Save as command</button>
    </div>
  {/if}
  {#if sizeBadge !== null}
    <span class="size-badge" in:appear={{ y: 0, scale: 0.9, duration: 160 }} out:sink={{ duration: 160 }}>
      {sizeBadge} px
    </span>
  {/if}

  {#if busy || celebrating}
    <!-- Very fast connections are through before this page shows. -->
    <ConnectStage {session} {progress} delay={300}>
      <ConnectCard {progress} {names} label={session.label} address={session.address} oncancel={() => sessions.close(session)} />
    </ConnectStage>
  {:else if phase.kind === "reconnecting" || ended}
    <SessionStrip {session} {active} />
  {:else if phase.kind === "verifying_host_key"}
    <ConnectStage {session} {progress} asking>
      <HostKeyCard front={sessions.active === session} prompt={phase.prompt} production={session.environment === "prod"} onanswer={(d) => session.answerHostKey(d)} />
    </ConnectStage>
  {:else if phase.kind === "prompting"}
    <ConnectStage {session} {progress} asking>
      {#key phase.prompt}
        <AuthPromptCard front={sessions.active === session} prompt={phase.prompt} onanswer={(r, remember) => session.answerPrompt(r, remember)} />
      {/key}
    </ConnectStage>
  {:else if phase.kind === "failed"}
    <ConnectStage {session} {progress}>
      <ConnectFailed
        error={phase.error}
        where={session.address ?? session.label}
        local={session.target.kind === "local"}
        onclose={() => sessions.close(session)}
        onedit={editConnection}
        onretry={() => sessions.retry(session)}
        oncopy={(text) => copyText(text, "Details")}
      />
    </ConnectStage>
  {/if}
</div>

<style>
  /* Typing into several at once shows as a line along the edge. */
  .broadcasting {
    box-shadow: inset 3px 0 0 var(--accent);
  }
  /* A finished session fades back so it doesn't read as live; scrollback stays readable. */
  .relative :global(.xterm) {
    transition: opacity 300ms var(--ease-out);
  }
  .ended :global(.xterm) {
    opacity: 0.62;
  }
  .sticky {
    position: absolute;
    top: 6px;
    left: 10px;
    right: 18px;
    z-index: 7;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 9px 16px;
    text-align: left;
    background: var(--surface-3);
    border-radius: 18px;
    box-shadow: var(--shadow-pop);
  }
  .sticky .exit {
    font-size: 14px;
    color: var(--success);
  }
  .sticky .exit.bad {
    color: var(--danger);
  }
  .menu-scrim {
    position: fixed;
    inset: 0;
    z-index: 44;
    cursor: default;
  }
  .block-menu {
    position: fixed;
    z-index: 45;
    display: flex;
    flex-direction: column;
    width: 230px;
    padding: 8px;
    background: var(--surface-3);
    border-radius: 18px;
    box-shadow: var(--shadow-pop);
  }
  .block-menu button {
    padding: 9px 12px;
    text-align: left;
    color: var(--text);
    border-radius: var(--radius-sm);
  }
  .block-menu button:hover:not(:disabled) {
    background: var(--surface-4);
  }
  .block-menu button:disabled {
    opacity: 0.45;
  }
  .size-badge {
    position: absolute;
    top: 50%;
    left: 50%;
    z-index: 6;
    padding: 6px 14px;
    font-size: 15px;
    font-weight: 500;
    color: var(--text);
    background: var(--surface-3);
    border-radius: 18px;
    box-shadow: var(--shadow-pop);
    translate: -50% -50%;
    pointer-events: none;
  }
  /* After connecting, the terminal fades in, once. */
  .revealing :global(.xterm) {
    animation: hopr-reveal 200ms var(--ease-out) 1;
  }
  @keyframes hopr-reveal {
    from {
      opacity: 0.35;
    }
  }
</style>
