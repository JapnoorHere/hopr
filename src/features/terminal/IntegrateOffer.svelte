<script lang="ts">
/** After the first connection to a saved host: one quiet line offering exit codes and folders. */
import { Sparkle } from "phosphor-svelte";
import { rise, sink } from "$lib/motion";
import { toast } from "$lib/ui/toast.svelte";
import { prefs } from "./prefs.svelte";
import { atPrompt, remember, typedLine, wanted } from "./remoteint";
import type { TerminalSession } from "./terminal-session.svelte";

let { session }: { session: TerminalSession } = $props();

const hostId = $derived(session.target.kind === "host" ? session.target.hostId : null);
let offering = $state(false);

function turnOn() {
  const { col, cols } = session.cursor ?? { col: 0, cols: 80 };
  session.write(new TextEncoder().encode(typedLine(col, cols)));
  setTimeout(() => {
    if (session.integrated || session.state.kind !== "ready") return;
    toast.info(
      "This shell didn't answer. Command blocks work with bash and zsh; for fish and PowerShell, search “shell integration” in the command palette.",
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
  if (!hostId || session.state.kind !== "ready" || session.integrated) return;
  if (!prefs.current.shellIntegration) return;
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
    if (quiet < 3 || session.fullScreen || !atPrompt(session.snapshot(3))) return;
    clearInterval(timer);
    if (answered) turnOn();
    else offering = true;
  }, 250);
  return () => {
    clearInterval(timer);
    offering = false;
  };
});
</script>

{#if offering}
  <div class="offer" role="status" in:rise={{ y: 8 }} out:sink={{ y: 8, duration: 120 }}>
    <Sparkle size={16} class="shrink-0 text-accent" />
    <span class="min-w-0 flex-1 text-sm text-fg">
      See results, times and folders for each command on {session.label}?
      <span class="text-muted">Hopr types one line into the shell each time you connect. Nothing is installed.</span>
    </span>
    <button type="button" class="btn-ghost" onclick={() => answer(false)}>Not here</button>
    <button type="button" class="btn-primary" onclick={() => answer(true)}>Turn on</button>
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
    align-items: center;
    gap: 10px;
    padding: 8px 8px 8px 14px;
    background: var(--surface-3);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
    box-shadow: var(--shadow-pop);
  }
</style>
