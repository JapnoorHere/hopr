<script lang="ts">
import { WarningCircle } from "phosphor-svelte";
import { untrack } from "svelte";
import { fade } from "svelte/transition";
import { broadcast } from "$features/broadcast/broadcast.svelte";
import { configs } from "$features/hosts/configs.svelte";
import { library } from "$features/hosts/library.svelte";
import { shell } from "$features/shell/shell.state.svelte";
import { snippets } from "$features/snippets/snippets.svelte";
import { appearance } from "$lib/design/appearance.svelte";
import { terminalBackground } from "$lib/design/themes";
import { appear, rise, shake, sink, springIn } from "$lib/motion";
import { motion, motionLevel } from "$lib/platform";
import { toast } from "$lib/ui/toast.svelte";
import AuthPromptCard from "./AuthPromptCard.svelte";
import ConnectCard from "./ConnectCard.svelte";
import ConnectRoute from "./ConnectRoute.svelte";
import { sessionSpec } from "./colors";
import { advance, type Progress, START } from "./connect";
import { terminalEngine } from "./engine";
import HostKeyCard from "./HostKeyCard.svelte";
import IntegrateOffer from "./IntegrateOffer.svelte";
import { prefs } from "./prefs.svelte";
import SessionStrip from "./SessionStrip.svelte";
import { sessions } from "./session.svelte";
import { describeState, isBusy, nextStep } from "./state";
import { type TerminalSession } from "./terminal-session.svelte";

let {
  session,
  active,
  shown = true,
}: { session: TerminalSession; active: boolean; shown?: boolean } = $props();

const phase = $derived(session.state);
const info = $derived(describeState(phase));
const busy = $derived(isBusy(phase));
const ended = $derived(phase.kind === "closed");
let pane = $state<HTMLDivElement>();

// Esc cancels a connection in progress, in the focused pane, unless you're typing elsewhere
// (a drawer's search box, a dialog); those keep Esc for themselves.
function onWindowKey(e: KeyboardEvent) {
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
const background = $derived(
  terminalBackground(sessionSpec(session.target, appearance.spec), prefs.current.bgLift),
);
$effect(() => {
  document.documentElement.style.setProperty(
    "--term-bg",
    terminalBackground(appearance.spec, prefs.current.bgLift),
  );
});

// Command block actions (terminal revamp T4), from an exit chip or the pinned header.
async function copyText(text: string, what: string) {
  await navigator.clipboard.writeText(text);
  toast.success(`${what} copied`);
  session.blockMenu = null;
}
function rerun(command: string) {
  // On production it is typed, and yours to run.
  const prod = session.environment === "prod";
  session.write(new TextEncoder().encode(prod ? command : `${command}\r`));
  if (prod) toast.info("This is production: press Enter to run it");
  session.blockMenu = null;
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

/** Shake the failure card once when it appears. */
function shaken(node: HTMLElement) {
  requestAnimationFrame(() => shake(node, 8));
}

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
  class="relative h-full w-full pt-3 pb-2 pl-3.5"
  class:revealing
  class:ended={ended}
  class:beam-border={broadcast.includes(session.key)}
  class:prod={session.environment === "prod"}
  class:broadcasting={broadcast.includes(session.key)}
  data-broadcasting={broadcast.includes(session.key) ? "" : undefined}
>
  {#if terminalEngine.view}
    {@const Terminal = terminalEngine.view}
    <Terminal {session} {active} {shown} />
  {/if}
  {#if session.target.kind === "host"}<IntegrateOffer {session} />{/if}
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
      <span class="min-w-0 flex-1 truncate font-mono text-xs text-fg">{st.command}</span>
      {#if st.exit !== null}
        <span class="exit" class:bad={st.exit !== 0}>{st.exit === 0 ? "✓" : `✗ ${st.exit}`}</span>
      {/if}
    </button>
  {/if}
  {#if session.blockMenu}
    {@const bm = session.blockMenu}
    <button type="button" class="menu-scrim" aria-label="Close menu" onclick={() => (session.blockMenu = null)}></button>
    <div
      class="block-menu"
      role="menu"
      aria-label="Command actions"
      style:left="{Math.min(bm.x, window.innerWidth - 220)}px"
      style:top="{Math.min(bm.y + 6, window.innerHeight - 180)}px"
      in:appear={{ y: -4, scale: 0.97, duration: 150 }}
    >
      <p class="truncate px-2 pt-1 pb-1.5 font-mono text-xs text-faint">{bm.command}</p>
      <button type="button" role="menuitem" onclick={() => copyText(bm.command, "Command")}>Copy command</button>
      <button type="button" role="menuitem" disabled={!bm.output} onclick={() => copyText(bm.output, "Output")}>
        Copy output
      </button>
      <button type="button" role="menuitem" onclick={() => rerun(bm.command)}>Run again</button>
      <button type="button" role="menuitem" onclick={() => saveSnippet(bm.command)}>Save as snippet</button>
    </div>
  {/if}
  {#if sizeBadge !== null}
    <span class="size-badge" in:appear={{ y: 0, scale: 0.9, duration: 160 }} out:sink={{ duration: 160 }}>
      {sizeBadge} px
    </span>
  {/if}

  {#if busy || celebrating}
    <!-- The route lights up stage by stage (motion plan, M2). A short delay keeps very
         fast connections from flashing the card. -->
    <div class="overlay" in:fade={{ duration: motion(160), delay: motion(300) }} out:fade={{ duration: motion(200) }}>
      <div
        class="flex w-full justify-center"
        in:springIn={{ scale: 0.96, y: 8, delay: 300 }}
        out:sink={{ scale: 0.92, y: -10, duration: 200 }}
      >
        <ConnectCard
          {progress}
          {names}
          address={session.address}
          oncancel={() => sessions.close(session)}
        />
      </div>
    </div>
  {:else if phase.kind === "reconnecting" || ended}
    <SessionStrip {session} {active} />
  {:else if phase.kind === "verifying_host_key"}
    <div class="overlay" transition:fade={{ duration: motion(140) }}>
      <div class="flex flex-col items-center gap-4" in:springIn={{ scale: 0.97, y: 6 }}>
        <div class="w-72"><ConnectRoute {progress} {names} compact /></div>
        <HostKeyCard front={sessions.active === session} prompt={phase.prompt} production={session.environment === "prod"} onanswer={(d) => session.answerHostKey(d)} />
      </div>
    </div>
  {:else if phase.kind === "prompting"}
    <div class="overlay" transition:fade={{ duration: motion(140) }}>
      <div class="flex flex-col items-center gap-4">
        <div class="w-72"><ConnectRoute {progress} {names} compact /></div>
        {#key phase.prompt}
          <div in:springIn={{ scale: 0.97, y: 10 }}>
            <AuthPromptCard front={sessions.active === session} prompt={phase.prompt} onanswer={(r, remember) => session.answerPrompt(r, remember)} />
          </div>
        {/key}
      </div>
    </div>
  {:else if phase.kind === "failed"}
    {@const failed = phase.error}
    <div class="overlay" transition:fade={{ duration: motion(120) }}>
      <div class="panel w-96" role="alert" use:shaken>
        {#if session.target.kind !== "local"}
          <div class="mb-1"><ConnectRoute {progress} {names} /></div>
        {/if}
        <div class="flex items-start gap-3">
          <span class="mt-0.5 text-danger"><WarningCircle size={20} /></span>
          <div class="min-w-0 flex-1">
            <p class="text-sm font-medium text-fg">{failed.message}</p>
            <p class="tabular mt-0.5 text-xs text-muted">{session.address ?? session.label}</p>
            {#if nextStep(failed.code)}<p class="mt-2 text-sm text-muted">{nextStep(failed.code)}</p>{/if}
          </div>
        </div>
        {#if failed.detail}
          <details class="text-xs text-muted">
            <summary class="cursor-default select-none">Technical details</summary>
            <pre class="mt-2 font-mono break-all whitespace-pre-wrap select-text text-muted">{failed.detail}</pre>
            <button type="button" class="mt-1.5 text-accent hover:underline" onclick={() => copyText(`${failed.message}\n${failed.detail}`, "Details")}>Copy details</button>
          </details>
        {/if}
        <div class="flex justify-end gap-2">
          <button type="button" class="btn-ghost" onclick={() => sessions.close(session)}>Close</button>
          {#if session.target.kind !== "local"}
            <button type="button" class="btn-ghost" onclick={editConnection}>Edit connection</button>
          {/if}
          <button type="button" class="btn-primary" onclick={() => sessions.retry(session)}>Retry</button>
        </div>
      </div>
    </div>
  {/if}
</div>

<style>
  .broadcasting {
    box-shadow: inset 3px 0 0 var(--accent);
  }
  /* Production hosts get a red left edge (§9.5). */
  .prod {
    box-shadow: inset 2px 0 0 var(--danger);
  }
  .overlay {
    position: absolute;
    inset: 0;
    z-index: 10;
    display: grid;
    place-items: center;
    background: color-mix(in oklab, var(--bg) 70%, transparent);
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
    padding: 5px 10px;
    text-align: left;
    background: var(--surface-3);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    box-shadow: var(--shadow-pop);
  }
  .sticky .exit {
    font-size: 12px;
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
    width: 210px;
    padding: 4px;
    background: var(--surface-3);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    box-shadow: var(--shadow-pop);
  }
  .block-menu button {
    padding: 6px 8px;
    font-size: 13px;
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
    font-weight: 600;
    color: var(--text);
    background: var(--surface-3);
    border: 1px solid var(--border);
    border-radius: var(--radius);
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
