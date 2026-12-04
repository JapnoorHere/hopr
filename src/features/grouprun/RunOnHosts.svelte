<script lang="ts">
/** One command on many servers: hosts on the left, the command and what they answered beside it. */

import { library } from "$features/hosts/library.svelte";
import CommandText from "$features/snippets/CommandText.svelte";
import { secretsIn } from "$features/snippets/template";
import { X } from "$lib/icons";
import { appear } from "$lib/motion";
import ConfirmBar from "$lib/ui/ConfirmBar.svelte";
import FieldError from "$lib/ui/FieldError.svelte";
import IconButton from "$lib/ui/IconButton.svelte";
import Kbd from "$lib/ui/Kbd.svelte";
import { grouprun } from "./grouprun.svelte";
import HostPicks from "./HostPicks.svelte";
import Results from "./Results.svelte";

let errors = $state<{ command?: string; hosts?: string }>({});
/** Production is in the list: these hosts wait for a yes. */
let asking = $state<string[] | null>(null);
let area = $state<HTMLTextAreaElement>();
let back = $state<HTMLElement>();
$effect(() => area?.focus());

const count = $derived(grouprun.selected.length);
const production = (ids: string[]) =>
  library.hosts.filter((h) => ids.includes(h.id) && h.environment === "prod").map((h) => h.label);
const secrets = $derived(secretsIn(grouprun.command));

/** Changing the hosts or the command takes back the question about production. */
$effect(() => {
  void [grouprun.selected, grouprun.command];
  asking = null;
});

function start(ids: string[] = grouprun.selected) {
  errors = {};
  if (!grouprun.command.trim()) errors.command = "Type the command to run";
  if (!ids.length) errors.hosts = "Tick at least one server on the left";
  if (errors.command) area?.focus();
  if (errors.command || errors.hosts || grouprun.running) return;
  if (production(ids).length) asking = [...ids];
  else void grouprun.run(ids);
}

function confirm() {
  const ids = asking;
  asking = null;
  if (ids) void grouprun.run(ids);
}

function onkeydown(e: KeyboardEvent) {
  if (e.key !== "Enter" || !e.ctrlKey) return;
  e.preventDefault();
  if (asking) confirm();
  else start();
}

const some = (names: string[]) =>
  names.length > 4
    ? `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`
    : names.join(", ");
</script>

<section class="runner" aria-label="Run on servers" in:appear={{ duration: 160 }}>
  <header>
    <div>
      <h1 class="text-xl text-fg">Run on servers</h1>
      <p class="text-sm text-muted">One command on many servers, and what each of them answered.</p>
    </div>
    <IconButton label="Close run on servers" shortcut="Esc" tip="bottom-end" onclick={() => (grouprun.open = false)}><X size={18} /></IconButton>
  </header>
  <div class="body">
    <HostPicks invalid={!!errors.hosts && !count} />
    <div class="main">
      <div class="editor" class:invalid={!!errors.command}>
        <div class="code" bind:this={back} aria-hidden="true"><CommandText body={grouprun.command} />{"\n"}</div>
        <textarea bind:this={area} bind:value={grouprun.command} {onkeydown} rows="3" placeholder="df -h /" aria-label="Command to run" spellcheck="false" aria-invalid={!!errors.command} oninput={() => (errors.command = undefined)} onscroll={(e) => back && (back.scrollTop = e.currentTarget.scrollTop)}></textarea>
      </div>
      <FieldError message={errors.command} />
      <FieldError message={count ? null : errors.hosts} />
      <div class="bar">
        <label>
          At once
          <select class="input" bind:value={grouprun.parallel} aria-label="Parallel">
            {#each [1, 2, 4, 8, 16, 32] as n (n)}<option value={n}>{n}</option>{/each}
          </select>
        </label>
        <label class="check"><input type="checkbox" bind:checked={grouprun.stopOnFail} /> Stop at the first failure</label>
        <span></span>
        {#if grouprun.running}
          <button type="button" class="btn-secondary" disabled={grouprun.cancelling || grouprun.starting} onclick={() => grouprun.cancel()}>{grouprun.cancelling ? "Finishing the ones that run…" : "Cancel the rest"}</button>
        {:else}
          <button type="button" class="btn-primary" onclick={() => start()}>{count ? `Run on ${count} server${count === 1 ? "" : "s"}` : "Run"} <Kbd keys="Ctrl+Enter" /></button>
        {/if}
      </div>
      {#if asking}
        {@const names = production(asking)}
        <ConfirmBar tone="danger" label="Confirm production run" confirmLabel={names.length === 1 ? "Run on production" : `Run on all ${asking.length}`} onconfirm={confirm} oncancel={() => (asking = null)}>
          {names.length === 1 ? `${names[0]} is a production server.` : `${names.length} of these are production: ${some(names)}.`}
        </ConfirmBar>
      {/if}
      {#if grouprun.error}<p class="text-sm text-danger" role="alert">{grouprun.error}</p>{/if}
      {#if grouprun.ranOn.length && !grouprun.error}
        <Results onrerun={start} />
      {:else}
        <p class="tip">
          <code>{"{{host}}"}</code> and <code>{"{{user}}"}</code> become each server's own.
          {#if secrets.length}Secrets are filled in from the vault and never shown.{/if}
          Commands that ask something while they run get no answer here, so use their <code>-y</code> option.
        </p>
      {/if}
    </div>
  </div>
</section>

<style>
  .runner {
    position: absolute;
    inset: 0;
    z-index: 26;
    display: flex;
    flex-direction: column;
    background: var(--bg);
    container: runner / inline-size;
  }
  header {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: space-between;
    min-height: calc(var(--head) + 4px);
    padding: 10px calc(var(--wc, 0px) + 12px) 12px 28px;
  }
  .body {
    display: grid;
    flex: 1;
    grid-template-columns: minmax(200px, 280px) minmax(0, 1fr);
    gap: 28px;
    min-height: 0;
    padding: 0 28px 24px;
  }
  .main {
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-height: 0;
    padding: 0 4px 0 0;
    overflow: hidden auto;
  }
  .editor {
    position: relative;
    flex-shrink: 0;
    overflow: hidden;
    background: var(--surface-2);
    border: 1px solid transparent;
    border-radius: var(--radius-lg);
  }
  .editor:focus-within {
    border-color: var(--accent);
    box-shadow: 0 0 0 1px var(--accent);
  }
  .editor.invalid {
    border-color: var(--danger);
  }
  .code,
  textarea {
    width: 100%;
    padding: 16px 20px;
    font-family: var(--font-mono);
    font-size: 14px;
    line-height: 1.55;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .code {
    position: absolute;
    inset: 0;
    overflow: hidden;
    color: var(--text);
    pointer-events: none;
  }
  textarea {
    position: relative;
    display: block;
    max-height: 40vh;
    color: transparent;
    resize: vertical;
    background: none;
    outline: none;
    caret-color: var(--text);
    field-sizing: content;
    min-height: 100px;
  }
  textarea::placeholder {
    color: var(--text-faint);
  }
  .bar {
    display: flex;
    flex-wrap: wrap;
    gap: 14px;
    align-items: center;
    font-size: 14px;
    color: var(--text-muted);
  }
  .bar label:first-child {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .bar select {
    width: 68px;
  }
  .bar > span {
    flex: 1;
  }
  .tip {
    max-width: 62ch;
    font-size: 14px;
    line-height: 1.55;
    color: var(--text-muted);
  }
  .tip code {
    color: var(--text);
  }
  @container runner (max-width: 760px) {
    .body {
      grid-template-columns: 180px minmax(0, 1fr);
      gap: 12px;
      padding: 0 12px 12px;
    }
    header {
      padding-left: 18px;
    }
    .bar {
      gap: 8px 12px;
    }
    .bar :global(kbd) {
      display: none;
    }
  }
</style>
