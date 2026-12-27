<script lang="ts">
/** What Hopsh remembers of terminals, how to keep things out of it, and forgetting it all. */
import { history } from "$features/history/history.svelte";
import { historyPrefs } from "$features/history/prefs.svelte";
import { prefs } from "$features/terminal/prefs.svelte";
import { sessions } from "$features/terminal/session.svelte";
import { SHELL_NAMES, type ShellKind, SNIPPETS, STARTUP_FILES } from "$features/terminal/shellint";
import type { HistorySettings } from "$lib/ipc";
import { shortcutText } from "$lib/platform";
import ConfirmBar from "$lib/ui/ConfirmBar.svelte";
import FieldError from "$lib/ui/FieldError.svelte";
import { toast } from "$lib/ui/toast.svelte";
import Choice from "./ui/Choice.svelte";
import Group from "./ui/Group.svelte";
import Row from "./ui/Row.svelte";
import Switch from "./ui/Switch.svelte";

const NOTIFY = [
  { value: 0, label: "Never" },
  { value: 10, label: "After 10 seconds" },
  { value: 30, label: "After 30 seconds" },
  { value: 60, label: "After 1 minute" },
  { value: 300, label: "After 5 minutes" },
];
const KINDS = Object.keys(SNIPPETS) as ShellKind[];

const h = $derived(historyPrefs.current);
let error = $state<string | null>(null);
let kind = $state<ShellKind>("bash");
let clearing = $state(false);
let patterns = $state("");
$effect(() => {
  patterns = h.exclude.join("\n");
});

/** Saves a change. A bad pattern is shown under its box; anything else in a toast. */
async function save(patch: Partial<HistorySettings>) {
  const failed = await historyPrefs.save({ ...h, ...patch });
  error = failed && patch.exclude ? failed : null;
  if (failed && !patch.exclude) toast.error(failed);
}

function savePatterns() {
  const exclude = patterns
    .split("\n")
    .map((p) => p.trim())
    .filter(Boolean);
  if (exclude.join("\n") !== h.exclude.join("\n")) void save({ exclude });
}

async function copySnippet() {
  await navigator.clipboard.writeText(SNIPPETS[kind]);
  toast.success("Setup line copied");
}

function enableHere() {
  // A leading space keeps the line out of the shell's own history.
  sessions.active?.write(new TextEncoder().encode(` ${SNIPPETS[kind]}\r`));
}
const canType = $derived(sessions.active?.state.kind === "ready");

async function clear() {
  clearing = false;
  await history.clear();
  toast.success("History cleared. Recordings are kept.");
}
</script>

<Group title="What Hopsh remembers">
  <Switch label="Commands you run" help="With the server, folder and result, so you can find them again. Kept in your vault's database on this computer." checked={h.enabled} onchange={(enabled) => save({ enabled })} />
  <Switch label="Record every session" help="Each one can be played back. A recording stops at 63 MB; past 1 GB in all, the oldest go." checked={h.recordAll} onchange={(recordAll) => save({ recordAll })} />
  <Switch label="Skip commands that start with a space" checked={h.ignoreSpace} onchange={(ignoreSpace) => save({ ignoreSpace })} />
  <Row label="Never remember" help="One pattern per line, * stands for anything. Commands with passwords, tokens or keys in them are never kept, whatever is here." stacked>
    <textarea class="input font-mono" rows="3" bind:value={patterns} onblur={savePatterns} placeholder="mysql *" aria-label="Exclude patterns" spellcheck="false" aria-invalid={!!error} oninput={() => (error = null)}></textarea>
    <FieldError message={error} />
  </Row>
  {#if clearing}
    <div class="ask" data-row>
      <ConfirmBar tone="danger" label="Clear history" confirmLabel="Clear" onconfirm={clear} oncancel={() => (clearing = false)}>Forget every command and connection of this profile?</ConfirmBar>
    </div>
  {:else}
    <Row label="Forget it all"><button type="button" class="btn-secondary" onclick={() => (clearing = true)}>Clear history…</button></Row>
  {/if}
</Group>

<Group title="Using it">
  <Switch label="{shortcutText('Ctrl+R')} searches every server" help="Instead of the shell's own search. Press {shortcutText('Ctrl+R')} again for the shell's." checked={prefs.current.historySearch} onchange={(historySearch) => prefs.update({ historySearch })} />
  <Choice label="Tell me when a long command is done" help="If you are looking at something else by then." name="Notify after" value={h.notifyAfterSecs} options={NOTIFY} onchange={(notifyAfterSecs) => save({ notifyAfterSecs })} />
</Group>

<Group title="Shell integration on servers" help="A server's shell can tell Hopsh where each command starts and how it ended. Local shells do it already.">
  <Row label="Shell">
    <select class="input" bind:value={kind} aria-label="Shell">
      {#each KINDS as k (k)}<option value={k}>{SHELL_NAMES[k]}</option>{/each}
    </select>
    <button type="button" class="btn-secondary" disabled={!canType} title="Type it into the terminal in front, for this session only" onclick={enableHere}>Enable here</button>
  </Row>
  <Row label="To keep it on" help="Add this line to {STARTUP_FILES[kind]} on the server." stacked>
    <div class="together">
      <textarea class="input font-mono" rows="2" readonly value={SNIPPETS[kind]} aria-label="Setup command"></textarea>
      <button type="button" class="btn-ghost" onclick={copySnippet}>Copy</button>
    </div>
  </Row>
</Group>

<style>
  textarea {
    font-size: 14px;
  }
  .ask {
    padding: 12px 0;
    border-top: 1px solid var(--row-line);
  }
  .together {
    display: flex;
    gap: 8px;
    align-items: flex-start;
  }
</style>
