<script lang="ts">
import {
  BookmarkSimple,
  Check,
  Copy,
  DotsThree,
  FolderSimple,
  HardDrives,
  Play,
  Trash,
  X,
} from "phosphor-svelte";
import { shell } from "$features/shell/shell.state.svelte";
import { snippets } from "$features/snippets/snippets.svelte";
import type { CommandRecord } from "$lib/ipc";
import { clockTime, fullTime, span } from "$lib/time";
import ContextItem from "$lib/ui/ContextItem.svelte";
import IconButton from "$lib/ui/IconButton.svelte";
import Menu from "$lib/ui/Menu.svelte";
import DayList from "./DayList.svelte";
import { history } from "./history.svelte";

let menu = $state<string | null>(null);
const narrowed = $derived(
  !!history.query || history.host !== null || history.failed || !!history.folder,
);

function keep(c: CommandRecord) {
  snippets.newFrom(c.command);
  shell.drawer = "snippets";
}

const took = (ms: number) => (ms < 10_000 ? `${(ms / 1000).toFixed(1)} s` : span(ms));
</script>

{#if history.commands.length === 0}
  <div class="none">
    {#if narrowed}
      <p>No command matches.</p>
      <button type="button" class="btn-ghost" onclick={() => history.filter({ query: "", host: null, failed: false, folder: null })}>Show all commands</button>
    {:else}
      <p>Commands you run show up here, on every host.</p>
    {/if}
  </div>
{/if}

<DayList label="Commands" items={history.commands} at={(c) => c.startedAt} key={(c) => c.id}>
  {#snippet row(c)}
    <span class="mark" class:bad={!!c.exitCode} class:ok={c.exitCode === 0} title={c.exitCode === null ? "How it ended isn't known" : c.exitCode === 0 ? "Worked" : `Exit code ${c.exitCode}`}>
      {#if c.exitCode === 0}<Check size={13} weight="bold" />{:else if c.exitCode}<X size={13} weight="bold" />{:else}·{/if}
    </span>
    <div class="text" data-command={c.command}>
      <code title={c.command}>{c.command}</code>
      <span class="meta">
        {c.hostLabel}{#if c.cwd}{` · ${c.cwd}`}{/if}{#if c.exitCode}<span class="exit">{` · exit ${c.exitCode}`}</span>{/if}{#if c.durationMs !== null && c.durationMs >= 1000}{` · took ${took(c.durationMs)}`}{/if}
      </span>
    </div>
    <time title={fullTime(c.startedAt)} class="tabular">{clockTime(c.startedAt)}</time>
    <div class="acts">
      <IconButton label="Run again" size={28} onclick={() => history.runAgain(c)}><Play size={14} /></IconButton>
      <IconButton label="Copy command" size={28} onclick={() => history.copy(c)}><Copy size={14} /></IconButton>
      <Menu label="More for this command" open={menu === c.id} onopenchange={(o) => (menu = o ? c.id : null)} width="230px" floating>
        {#snippet trigger(props)}
          <button type="button" class="more" aria-label="More for this command" {...props}><DotsThree size={17} weight="bold" /></button>
        {/snippet}
        <ContextItem label="Save as snippet" icon={BookmarkSimple} onselect={() => keep(c)} />
        <hr class="menu-sep" />
        <ContextItem label="Only {c.hostLabel}" icon={HardDrives} onselect={() => history.filter({ host: c.hostId ?? "" })} />
        {#if c.cwd}<ContextItem label="Only this folder" icon={FolderSimple} onselect={() => history.filter({ folder: c.cwd })} />{/if}
        <hr class="menu-sep" />
        <ContextItem label="Forget" icon={Trash} danger onselect={() => history.remove(c)} />
      </Menu>
    </div>
  {/snippet}
</DayList>

<style>
  .none {
    display: flex;
    flex-direction: column;
    gap: 10px;
    align-items: center;
    padding: 32px 0;
  }
  .mark {
    display: grid;
    flex-shrink: 0;
    width: 18px;
    place-items: center;
  }
  .mark.ok {
    color: var(--success);
  }
  .mark.bad,
  .exit {
    color: var(--danger);
  }
  .text {
    flex: 1;
    min-width: 0;
  }
  code,
  .meta {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  code {
    font-size: 13px;
    color: var(--text);
  }
  .meta,
  time {
    font-size: 12px;
  }
  .acts {
    display: flex;
    flex-shrink: 0;
    gap: 2px;
  }
  .more {
    display: grid;
    width: 28px;
    height: 28px;
    color: var(--text-muted);
    border-radius: var(--radius-sm);
    place-items: center;
  }
  .more:hover {
    color: var(--text);
    background: var(--surface-3);
  }
</style>
