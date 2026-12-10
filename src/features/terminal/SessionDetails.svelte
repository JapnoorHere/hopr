<script lang="ts">
/** Beside the terminal in front: where it is, how it is doing, and commands to run there. */

import { address, signIn } from "$features/hosts/describe";
import HostGlance from "$features/hosts/HostGlance.svelte";
import { library } from "$features/hosts/library.svelte";
import { shell } from "$features/shell/shell.state.svelte";
import { snippets } from "$features/snippets/snippets.svelte";
import { span } from "$lib/time";
import Drawer from "$lib/ui/Drawer.svelte";
import { ENCODINGS } from "./encoding";
import { describeState } from "./state";
import type { TerminalSession } from "./terminal-session.svelte";

let { session }: { session: TerminalSession | undefined } = $props();
// While the panel slides away the session may be closed: the last one stays in it.
// svelte-ignore state_referenced_locally
let last = session as TerminalSession;
const s = $derived.by(() => {
  if (session) last = session;
  return last;
});

const host = $derived(s.target.kind === "host" ? library.host(s.target.hostId) : undefined);
const group = $derived(library.groups.find((g) => g.id === host?.groupId)?.name);
const info = $derived(describeState(s.state));
const saved = $derived(snippets.list.slice(0, 6));

let now = $state(Date.now());
$effect(() => {
  const timer = setInterval(() => (now = Date.now()), 1000);
  return () => clearInterval(timer);
});
const lasted = $derived(s.readyAt ? span((s.endedAt ?? now) - s.readyAt) : "");
const facts = $derived(
  [
    ["State", info.label],
    ["Address", host ? address(host) : (s.address ?? "This computer")],
    ["User", host?.username],
    ["Group", group],
    ["Signs in with", host?.protocol === "ssh" ? signIn(host, library.keys) : null],
    ["Folder", s.cwd],
    ["Open for", lasted],
    ["Size", s.size ? `${s.size.cols} × ${s.size.rows}` : null],
  ].filter((f): f is [string, string] => !!f[1]),
);
</script>

<Drawer title="Details" widthKey="session" width="330px" onclose={() => (shell.details = false)}>
  <dl>
    {#each facts as [name, value] (name)}<dt>{name}</dt><dd title={value}>{value}</dd>{/each}
  </dl>
  {#if s.target.kind !== "local"}
    <label class="encoding">
      <span>Text encoding</span>
      <select class="input" value={s.encoding} title="Text looks wrong? Try another one" onchange={(e) => s.setEncoding(e.currentTarget.value)}>
        {#each ENCODINGS as e (e.id)}<option value={e.id}>{e.label}</option>{/each}
      </select>
    </label>
  {/if}
  {#if host?.protocol === "ssh"}<HostGlance {host} />{/if}
  {#if saved.length}
    <h3>Saved commands</h3>
    {#each saved as c (c.id)}
      <div class="command">
        <span class="min-w-0 flex-1 truncate" title={c.body}>{c.name}</span>
        <button type="button" class="btn-secondary btn-sm" aria-label="Run {c.name}" onclick={() => snippets.run(c, s)}>Run</button>
      </div>
    {/each}
    {#if snippets.list.length > saved.length}
      <button type="button" class="btn-ghost btn-sm all" onclick={() => (shell.drawer = "snippets")}>All {snippets.list.length} commands</button>
    {/if}
  {/if}
</Drawer>

<style>
  dl {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 10px 16px;
  }
  dt,
  .encoding span {
    color: var(--text-muted);
  }
  dd {
    overflow: hidden;
    text-align: right;
    text-overflow: ellipsis;
  }
  .encoding {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-top: 18px;
  }
  h3 {
    padding: 26px 0 6px;
  }
  .command {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
  }
  .all {
    margin: 6px 0 0 -12px;
  }
</style>
